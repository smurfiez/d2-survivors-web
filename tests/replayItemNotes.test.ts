// HOR-8449: a stack used and filled back to its start, as its replay notes it. Three honest Terror clears on 22 Nov
// (live, build 20261120.1) were refused "act 2: item … was never made as claimed": each hero right-clicked Larzuk's
// Essence on her character screen mid-run and socketed what she wore (her stack of five, four), then the tier's boss
// dropped one, which joined the stack (five again). The batch that picked it up claimed the stack of five, the server's
// four before it (runPatch.ts gainsOf); the replay noted only what differed from the start save (play.ts), so the five,
// her start's own, was never noted and the claim was never made. The replay now notes each version against how she
// last held it (play.ts ItemNotes). A stale copy's five (HOR-8125: the use undone by a batch built before it) is still
// refused: the replay never held five again.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { fillStacks, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { heroGear, loadSave, type Save } from '../src/game/meta.ts';
import { gainsOf, itemsOf } from '../src/game/online/runPatch.ts';
import { commit } from '../src/game/saveActions.ts';

// The replay's side and the Worker's judge by a path the type-check doesn't follow (as replayHideBank.test.ts does).
type Verdict = Record<string, unknown> & { items: Record<string, string[]> };
type Claims = Record<string, unknown> & { items: { id: string; act: number; hash: string }[] };
const { ItemNotes } = (await import('../tools/replay/play.ts' as string)) as {
  ItemNotes: new (start: Iterable<[string, unknown]>) => { note(now: Iterable<[string, unknown]>, items: Record<string, string[]>): Promise<void> };
};
const { judge, itemHash, JOB_VERSION } = (await import('../online/src/replayJob.ts' as string)) as {
  judge(verdict: Verdict, claims: Claims): { kind: string; why?: string };
  itemHash(item: unknown): Promise<string>;
  JOB_VERSION: number;
};

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'necromancer';
const STACK = 'larzukstackaaaaa';
const ENV = { gear: (save: Save) => heroGear(save) };

beforeAll(() => useItemStats(TABLES));
afterAll(() => useItemStats(null));

const essence = (id: string, count: number) => ({ id, base: "Larzuk's Essence", type: 'essence', rarity: 'normal', name: "Larzuk's Essence", level: 401, mods: [], ...(count > 1 && { count }) }) as unknown as Item;
const stackOf = (save: Save) => (save.inventoryByClass[CLS] ?? []).find((i) => i.id === STACK);
const socketsOf = (save: Save) => (save.equippedByClass[CLS]?.weapon as { sockets?: number } | undefined)?.sockets ?? 0;
const pairs = (save: Save) => [...itemsOf(save)].map(([id, { item }]) => [id, item] as [string, unknown]);

/** Her save as the run starts: a stack of five Larzuk's Essence, and a plain sword worn with no sockets. */
function startSave(): Save {
  const save = loadSave(CLS);
  save.inventoryByClass[CLS] = [{ ...essence(STACK, 5), at: { x: 0, y: 3 } }];
  save.equippedByClass[CLS] = { ...save.equippedByClass[CLS], weapon: { id: 'swordtosocketaaa', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] } as unknown as Item };
  return save;
}

/** One essence lifted off her stack and spent on the sword's sockets, as the server applies her two clicks. */
function useOne(save: Save) {
  expect(commit(save, { kind: 'liftToUse', cls: CLS, item: STACK, stash: false, seed: 4449, stamp: 1_795_320_591_234 }, ENV).ok).toBe(true);
  expect(commit(save, { kind: 'wear', cls: CLS, owner: 'hero', slot: 'weapon', seed: 0, stamp: 1_795_320_595_434 }, ENV).ok).toBe(true);
}

/** What each batch's copy brought against the save before it (runs.ts noteItems: gainsOf's added and changed), act 2's. */
async function claimsOf(saves: Save[]): Promise<Claims['items']> {
  const out: Claims['items'] = [];
  for (let i = 1; i < saves.length; i++) {
    const gains = gainsOf(saves[i - 1], saves[i], CLS);
    for (const item of [...gains.added, ...gains.changed]) out.push({ id: item.id, act: 2, hash: await itemHash(item) });
  }
  return out;
}

/** A verdict as this build's replay makes it (`lastHeld`), or as a build before HOR-8449's made it (`lastHeld: false`). */
const verdictOf = (items: Record<string, string[]>, lastHeld = true): Verdict => ({ v: JOB_VERSION, id: 'j', parted: null, agreed: [1, 2], died: null, items, ...(lastHeld && { lastHeld: true }), gold: 0, xp: 0, ticks: 900, seconds: 0, bootSeconds: 0, maxRssMB: 0 });
const claims = (items: Claims['items'], startStacks?: Record<string, string>): Claims => ({ upTo: 2, items, ...(startStacks && { startStacks }), gold: 0, xp: 0, died: null, tail: false });

/** The three saves of the live runs' shape, the batches' claims, and the replay's notes as a build before the fix took them. */
async function oldBuildCase(refilled: boolean) {
  const start = startSave();
  const used = structuredClone(start);
  useOne(used);
  const after = structuredClone(used);
  // Refilled by the boss's drop (honest), or written back to its start count with nothing found (a stale or forged copy).
  if (refilled) fillStacks(after.inventoryByClass[CLS] ?? [], essence('bossdropaaaaaaaa', 1));
  else after.inventoryByClass[CLS] = structuredClone(start.inventoryByClass[CLS]);
  const claimed = await claimsOf([start, used, after]);
  // The old replay: only what differs from the start save, at each checkpoint (its used stack, never its start's).
  const items: Record<string, string[]> = {};
  const startJson = new Map(pairs(start).map(([id, item]) => [id, JSON.stringify(item)]));
  for (const save of [used, refilled ? after : used]) {
    for (const [id, item] of pairs(save)) {
      if (startJson.get(id) === JSON.stringify(item)) continue;
      const h = await itemHash(item);
      if (!(items[id] ??= []).includes(h)) items[id].push(h);
    }
  }
  return { claimed, items, startStacks: { [STACK]: await itemHash(stackOf(start)) } };
}

describe.skipIf(!TABLES)('a stack used and filled back to its start (HOR-8449)', () => {
  test("the batch's claim of her start's stack is the replay's, and the run proves", async () => {
    const start = startSave();
    // Her character screen mid-run: one used (four), the sword socketed; a batch's copy then.
    const used = structuredClone(start);
    useOne(used);
    expect(stackOf(used)?.count).toBe(4);
    expect(socketsOf(used)).toBeGreaterThan(0);
    // The tier's boss drops one, and it joins her stack as a pickup does (Game.ts carry): five again, as she started.
    const filled = structuredClone(used);
    expect(fillStacks(filled.inventoryByClass[CLS] ?? [], essence('bossdropaaaaaaaa', 1))).toBe(0);
    expect(JSON.stringify(stackOf(filled))).toBe(JSON.stringify(stackOf(start)));
    // The server claims the four, then the five; the replay notes her items at the same two checkpoints.
    const claimed = await claimsOf([start, used, filled]);
    expect(claimed.filter((c) => c.id === STACK).map((c) => c.hash)).toEqual([await itemHash(stackOf(used)), await itemHash(stackOf(start))]);
    const items: Record<string, string[]> = {};
    const notes = new ItemNotes(pairs(start));
    await notes.note(pairs(used), items);
    await notes.note(pairs(filled), items);
    expect(judge(verdictOf(items), claims(claimed))).toMatchObject({ kind: 'proven' });
  });

  test("a stale copy's start stack, the use undone with no essence found, is still never made", async () => {
    const start = startSave();
    const used = structuredClone(start);
    useOne(used);
    // A batch whose copy holds her stack of five as it began, the use and its socket the server's (HOR-8125's shape).
    const stale = structuredClone(used);
    stale.inventoryByClass[CLS] = structuredClone(start.inventoryByClass[CLS]);
    const claimed = await claimsOf([start, used, stale]);
    const items: Record<string, string[]> = {};
    const notes = new ItemNotes(pairs(start));
    await notes.note(pairs(used), items);
    await notes.note(pairs(used), items);
    expect(judge(verdictOf(items), claims(claimed))).toMatchObject({ kind: 'refused', why: `item ${STACK} was never made as claimed` });
  });

  test('an item she never changed is never noted', async () => {
    const start = startSave();
    const items: Record<string, string[]> = {};
    const notes = new ItemNotes(pairs(start));
    await notes.note(pairs(structuredClone(start)), items);
    expect(items).toEqual({});
  });
});

// The Worker's side for the builds already out (replayJob.ts judge, `backAsItBegan`): their replays play on their own
// build's play.ts, which notes against the start save alone, so the live runs of build 20261120.1 are judged by the
// run's start stack (`startStacks`, replays.ts claims) where the verdict doesn't say `lastHeld`.
describe.skipIf(!TABLES)("a build before the fix: its verdict judged by the run's start stack (HOR-8449)", () => {
  test('her start stack claimed after a use, the replay having used from it: proven', async () => {
    const { claimed, items, startStacks } = await oldBuildCase(true);
    expect(judge(verdictOf(items, false), claims(claimed))).toMatchObject({ kind: 'refused', why: `item ${STACK} was never made as claimed` });
    expect(judge(verdictOf(items, false), claims(claimed, startStacks))).toMatchObject({ kind: 'proven' });
  });

  test("a newer build's verdict is judged by its own notes alone", async () => {
    const { claimed, items, startStacks } = await oldBuildCase(true);
    expect(judge(verdictOf(items, true), claims(claimed, startStacks))).toMatchObject({ kind: 'refused' });
  });

  test('a stack the replay never changed, claimed as it began, is still never made', async () => {
    const { claimed, startStacks } = await oldBuildCase(true);
    expect(judge(verdictOf({}, false), claims(claimed, startStacks))).toMatchObject({ kind: 'refused', why: `item ${STACK} was never made as claimed` });
  });

  test('a stack claimed past its start count is still never made', async () => {
    const { claimed, items, startStacks } = await oldBuildCase(true);
    const more = claimed.map((c) => (c.id === STACK && c.hash === startStacks[STACK] ? { ...c, hash: 'f'.repeat(32) } : c));
    expect(judge(verdictOf(items, false), claims(more, startStacks))).toMatchObject({ kind: 'refused' });
  });
});
