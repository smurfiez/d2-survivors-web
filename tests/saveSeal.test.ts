// The save's tamper seal (HOR-2866, src/game/saveSeal.ts): SHA-256 and HMAC as the standard has them; every save the
// game writes and every code it makes carries its seal; one changed outside the game is marked edited and still plays;
// a save from before the seal (version 10) gets the rule checks and is sealed as it's next written.
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { hmac, SEAL_VERSION, sealBroken, sealedJson, sealState, sha256 } from '../src/game/saveSeal.ts';
import type { Item } from '../src/game/items.ts';

const KEY = 'd2-survivors/save/v1';
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const empty = (changes: Partial<Save> = {}): Save => ({
  version: 26,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});
const ring = (strength: number): Item => ({ id: 'r1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of Strength', level: 7, mods: [{ stat: 'strength', value: strength }] });

/** A code of `text` as saveCode packs one. */
async function codeOf(text: string) {
  const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  let binary = '';
  for (const byte of new Uint8Array(deflated)) binary += String.fromCharCode(byte);
  return `D2S1:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

describe('SHA-256 and HMAC-SHA256', () => {
  test("as node:crypto's: empty, a block's edge, many blocks, Korean", () => {
    for (const text of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1000), '원소술사 피해 생명력'.repeat(300)]) {
      expect(hex(sha256(new TextEncoder().encode(text)))).toBe(createHash('sha256').update(text).digest('hex'));
      expect(hmac('key', text)).toBe(createHmac('sha256', 'key').update(text).digest('hex'));
    }
    expect(hmac('k'.repeat(100), 'a long key')).toBe(createHmac('sha256', 'k'.repeat(100)).update('a long key').digest('hex'));
  });
});

describe('the seal', () => {
  test("a save's JSON with its seal last; read back, it's its own", () => {
    const text = sealedJson(empty({ gold: 120 }));
    expect(text).toMatch(/,"seal":"[0-9a-f]{64}"}$/);
    expect(sealState(JSON.parse(text))).toBe('sealed');
    // A save read with its old seal is sealed anew, never twice.
    expect(sealedJson(JSON.parse(text))).toBe(text);
  });

  test('a number changed, a field added or the seal taken off is told', () => {
    const raw = JSON.parse(sealedJson(empty({ gold: 120 })));
    expect(sealState({ ...raw, gold: 999_999 })).toBe('broken');
    expect(sealState({ ...raw, extra: 1 })).toBe('broken');
    const { seal: _, ...bare } = raw;
    expect(sealState(bare)).toBe('none');
    expect(sealBroken(bare)).toBe(true);
  });

  test('a save from before the seal has none and is no broken one; one with a wrong seal is', () => {
    expect(sealBroken({ ...empty(), version: 10 })).toBe(false);
    expect(sealBroken({ ...empty(), version: 10, seal: 'f'.repeat(64) })).toBe(true);
  });

  test("the seal came with meta.ts SAVE_VERSION 11's bump, and every version since carries it (HOR-174's 12, HOR-1367's 13, HOR-180's 14)", () => {
    const version = Number(/const SAVE_VERSION = (\d+);/.exec(readFileSync('src/game/meta.ts', 'utf8'))![1]);
    expect(SEAL_VERSION).toBe(11);
    expect(version).toBeGreaterThanOrEqual(SEAL_VERSION);
  });
});

describe('a stored save', () => {
  test('the game writes it sealed, and reads it back as it was, not edited and not rewritten', () => {
    writeSave(empty({ gold: 120 }));
    const text = localStorage.getItem(KEY)!;
    expect(sealState(JSON.parse(text))).toBe('sealed');
    const save = loadSave('sorceress');
    expect(save.gold).toBe(120);
    expect(save.leaderboard?.edited).toBeUndefined();
    expect(localStorage.getItem(KEY)).toBe(text);
  });

  test("changed outside the game: it still plays, marked edited for good, and it's sealed again with the mark", () => {
    writeSave(empty({ gold: 120 }));
    localStorage.setItem(KEY, localStorage.getItem(KEY)!.replace('"gold":120', '"gold":999999'));
    const save = loadSave('sorceress');
    expect(save.gold).toBe(999_999);
    expect(save.leaderboard?.edited).toBe(true);
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect([sealState(stored), stored.leaderboard]).toEqual(['sealed', { edited: true, rechecked: true }]);
    expect(loadSave('sorceress').leaderboard?.edited).toBe(true);
  });

  test('a version 16 save with its seal taken off is edited', () => {
    const { seal: _, ...bare } = JSON.parse(sealedJson(empty({ gold: 5 })));
    localStorage.setItem(KEY, JSON.stringify(bare));
    expect(loadSave('sorceress').leaderboard?.edited).toBe(true);
  });

  test('a version 10 save (before the seal) is held to the rules, then written back as this version, sealed', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...empty({ gold: 40, stashTabs: { shared1: [ring(10)] } }), version: 10 }));
    const save = loadSave('sorceress');
    expect(save.leaderboard?.edited).toBeUndefined();
    const stored = JSON.parse(localStorage.getItem(KEY)!);
    expect([stored.version, sealState(stored), stored.gold]).toEqual([26, "sealed", 40]);
    // One holding what no play gives is marked.
    localStorage.setItem(KEY, JSON.stringify({ ...empty({ stashTabs: { shared1: [ring(999)] } }), version: 10 }));
    expect(loadSave('sorceress').leaderboard?.edited).toBe(true);
  });
});

describe('a save code', () => {
  test("the game's own code reads back sealed and not edited", async () => {
    const read = await readSaveCode(await saveCode(empty({ gold: 77 })));
    expect('save' in read && [read.save.gold, read.save.leaderboard?.edited]).toEqual([77, undefined]);
  });

  test('one edited, or with its seal taken off, comes in edited; it still reads', async () => {
    const text = sealedJson(empty({ gold: 77 }));
    const edited = await readSaveCode(await codeOf(text.replace('"gold":77', '"gold":7777777')));
    expect('save' in edited && [edited.save.gold, edited.save.leaderboard?.edited]).toEqual([7_777_777, true]);
    const { seal: _, ...bare } = JSON.parse(text);
    const unsealed = await readSaveCode(await codeOf(JSON.stringify(bare)));
    expect('save' in unsealed && unsealed.save.leaderboard?.edited).toBe(true);
  });

  test('a code from before the seal comes in held to the rules', async () => {
    const legit = await readSaveCode(await codeOf(JSON.stringify({ ...empty({ stashTabs: { shared1: [ring(10)] } }), version: 10 })));
    expect('save' in legit && legit.save.leaderboard?.edited).toBeUndefined();
    const forged = await readSaveCode(await codeOf(JSON.stringify({ ...empty({ stashTabs: { shared1: [ring(999)] } }), version: 10 })));
    expect('save' in forged && forged.save.leaderboard?.edited).toBe(true);
  });
});
