import { describe, expect, test, vi } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import { suitsClass, type Item } from '../src/game/items.ts';
import {
  loadSave,
  MAX_CODE_LENGTH,
  MAX_SAVE_BYTES,
  POWER_UPS,
  readSaveCode,
  restock,
  saveCode,
  saveSummary,
  stockFor,
  unlockAfter,
  unlockedDifficulties,
  type Save,
} from '../src/game/meta.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';
import { sealedJson } from '../src/game/saveSeal.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
// As the game writes a save: sealed (HOR-2866), so a current one isn't taken for edited.
const store = (raw: unknown) => localStorage.setItem(KEY, sealedJson(raw as object));

let ids = 0;
const item = (base: string, type: string, extra: Partial<Item> = {}) =>
  ({ id: `item${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 3, mods: [{ stat: 'fireResist', value: 10 }], ...extra }) as Item;
const ring = (extra: Partial<Item> = {}) => item('Ring', 'ring', { name: 'Ring of the Fox', ...extra });
const orb = () => item('Eagle Orb', 'weapon');
const bow = () => item('Short Bow', 'weapon');
const sword = () => item('Two-Handed Sword', 'weapon');
const shield = () => item('Buckler', 'shield');

/** A save as this version writes it. */
const current = (changes: Partial<Save> = {}): Save => ({
  version: 27,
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

describe('loadSave', () => {
  test('no save is an empty one, and nothing is written', () => {
    expect(loadSave('sorceress')).toEqual(current({ freshStartOffered: true, born: expect.any(Number) }));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  test("an unreadable save is set aside before it's replaced", () => {
    localStorage.setItem(KEY, '{"gold": 12');
    expect(loadSave('sorceress')).toEqual(current({ freshStartOffered: true, born: expect.any(Number) }));
    expect(localStorage.getItem(`${KEY}/unreadable`)).toBe('{"gold": 12');
  });

  test('blocked storage plays without a save', () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(localStorage, 'getItem').mockImplementation(blocked);
    vi.spyOn(localStorage, 'setItem').mockImplementation(blocked);
    expect(loadSave('sorceress')).toEqual(current({ freshStartOffered: true, born: expect.any(Number) }));
  });

  test('a current save reads as it was and is not rewritten', () => {
    const save = current({ gold: 120, ranks: { strength: 2 }, stashTabs: { shared1: [ring({ at: { x: 2, y: 5 } })], amazon: [ring({ at: { x: 9, y: 9 } })] }, equippedByClass: { amazon: { weapon: bow() } } });
    store(save);
    const write = vi.spyOn(localStorage, 'setItem');
    expect(loadSave('amazon')).toEqual(save);
    expect(write).not.toHaveBeenCalled();
  });

  // A ware this build doesn't sell (a newer build's, `flying`) stays as it is for that build (HOR-2820); one that makes no
  // sense (`swimming: 2.5`) goes.
  test("Charsi's ranks are whole and within each upgrade's range; a newer build's are kept as they are", () => {
    store({ ...current(), ranks: { strength: 99, dexterity: 2.7, energy: 0, banishes: -1, rerolls: 'x', flying: 3, swimming: 2.5 } });
    expect(loadSave('amazon').ranks).toEqual({ strength: POWER_UPS.strength.maxRank, dexterity: 2, flying: 3 });
  });

  test('best times and unlocked difficulties keep only what makes sense', () => {
    store({
      ...current(),
      bestTimes: { normal: 600, nightmare: -5, hell: 'long' },
      unlocked: { amazon: 'hell', paladin: 'normal', druid: 'inferno', tyrael: 'hell' },
    });
    const save = loadSave('amazon');
    expect(save.bestTimes).toEqual({ normal: 600, nightmare: 0, hell: 0 });
    expect(save.unlocked).toEqual({ amazon: 'hell' });
  });

  test("version 1's shared gear goes on the class played last, and what it can't wear on a class that can", () => {
    const [weapon, shieldItem, ringItem] = [orb(), shield(), ring()];
    store({ gold: 50, equipped: { weapon, shield: shieldItem, ring1: ringItem } });
    const save = loadSave('amazon');
    expect(save.equippedByClass).toEqual({ amazon: { shield: shieldItem, ring1: ringItem }, sorceress: { weapon } });
    expect(save.gold).toBe(50);
    // Written back as version 9, without the old field.
    expect(stored().version).toBe(27);
    expect(stored().equipped).toBeUndefined();
  });

  test('a piece no class has room for goes into the stash rather than be lost', () => {
    const [kept, shared] = [orb(), orb()];
    store({ version: 1, equipped: { weapon: shared }, equippedByClass: { sorceress: { weapon: kept } } });
    const save = loadSave('amazon');
    expect(save.equippedByClass.sorceress).toEqual({ weapon: kept });
    expect(save.stashTabs).toEqual({ shared1: [{ ...shared, at: { x: 0, y: 0 } }] });
  });

  test("version 2's one best time is Normal's", () => {
    store({ version: 2, gold: 5, bestTime: 1234, equippedByClass: {} });
    expect(loadSave('druid').bestTimes).toEqual({ normal: 1234, nightmare: 0, hell: 0 });
  });

  test("version 3's shared inventory is the shared stash now; what doesn't fit goes in the last class's bag", () => {
    const rings = Array.from({ length: 130 }, () => ring());
    store({ version: 3, inventory: rings, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, equippedByClass: {} });
    const save = loadSave('necromancer');
    // A shared tab is 10×12 (HOR-405, HOR-6177), filled a column at a time as D2 auto-places, and the cells are kept
    // (HOR-181); what a tab has no room for goes on to the next.
    expect(save.stashTabs.shared1!.map((item) => item.id)).toEqual(rings.slice(0, 120).map((item) => item.id));
    expect(save.stashTabs.shared1![14].at).toEqual({ x: 1, y: 2 });
    expect(save.stashTabs.shared2!.map((item) => item.id)).toEqual(rings.slice(120).map((item) => item.id));
    expect(save.inventoryByClass.necromancer).toBeUndefined();
    expect(stored().stashTabs.shared1[14].at).toEqual({ x: 1, y: 2 });
    expect(stored().inventory).toBeUndefined();
  });

  test('anything in a list that is no item is dropped', () => {
    const good = ring();
    store({ ...current(), stashTabs: { shared1: [good, null, 'Ring', { base: 'Ring' }] } });
    expect(loadSave('amazon').stashTabs).toEqual({ shared1: [{ ...good, at: { x: 0, y: 0 } }] });
  });

  test('a save from before HOR-260 loads; its best levels, which held gear to a Required Level, are dropped', () => {
    const equippedByClass = { amazon: { weapon: bow() } };
    store({ ...current({ gold: 50, equippedByClass }), bestLevels: { amazon: 42, sorceress: 7 } });
    const save = loadSave('amazon');
    expect(save).toEqual(current({ gold: 50, equippedByClass }));
    expect('bestLevels' in save).toBe(false);
    // Whatever shape it had: a stored save is read as kindly as ever.
    store({ ...current({ gold: 50 }), bestLevels: 'junk' });
    expect(loadSave('amazon')).toEqual(current({ gold: 50 }));
  });

  test('fields this version does not know are kept for a newer one', () => {
    store({ ...current(), runes: ['El', 'Eld'] });
    expect(loadSave('amazon')).toMatchObject({ runes: ['El', 'Eld'] });
  });

  test("old-format uniques: an old name takes D2's, and the D2 properties roll once the tables are in", () => {
    const soj = () => ({ ...ring({ rarity: 'unique', name: 'Stone of Jordan', mods: [{ stat: 'allSkills', value: 1 }], at: { x: 0, y: 0 } }), id: 'soj' });
    store({ ...current(), stash: [soj()] });
    // Without the tables: renamed, mods kept, nothing rolled; the old stash is the first shared tab now (HOR-405).
    expect(loadSave('sorceress').stashTabs.shared1).toEqual([{ ...soj(), name: 'The Stone of Jordan' }]);
    expect(stored().stashTabs.shared1[0].stats).toBeUndefined();
    useItemStats(ITEM_STATS);
    try {
      seedRandom(2);
      const [rolled] = loadSave('sorceress').stashTabs.shared1!;
      expect(rolled.name).toBe('The Stone of Jordan');
      expect(rolled.stats?.length).toBeGreaterThan(0);
      expect(rolled.mods).toContainEqual({ stat: 'allSkills', value: 1 });
      // Kept, so it doesn't roll anew next time.
      expect(stored().stashTabs.shared1[0].stats).toEqual(rolled.stats);
      expect(loadSave('sorceress').stashTabs.shared1![0].stats).toEqual(rolled.stats);
    } finally {
      useItemStats(null);
    }
  });

  test("poison saved before HOR-235 takes its mods of now: a voodoo head's flat damage, HOR-230's poisonDamage", () => {
    // A Preserved Head's first automagic row (automagic.txt group 305: 8-24 a frame over 75 frames) as it was saved.
    const head = item('Preserved Head', 'shield', {
      name: 'Preserved Head',
      mods: [
        { stat: 'flatDamage', value: 1.171875, auto: true },
        { stat: 'flatDamage', value: 3.515625, auto: true },
      ],
    });
    const hor230 = { stat: 'poisonDamage', value: 31, length: 50 } as unknown as Item['mods'][number];
    const sword = item('Short Sword', 'weapon', { name: 'Septic Short Sword', mods: [hor230], at: { x: 0, y: 0 } });
    store(current({ stashTabs: { shared1: [sword] }, equippedByClass: { necromancer: { shield: head } } }));
    const save = loadSave('necromancer');
    expect(save.equippedByClass.necromancer?.shield?.mods).toEqual([
      { stat: 'poisonMinDamage', value: 8, length: 75, auto: true },
      { stat: 'poisonMaxDamage', value: 24, auto: true },
    ]);
    expect(save.stashTabs.shared1![0].mods).toEqual([
      { stat: 'poisonMinDamage', value: 31, length: 50 },
      { stat: 'poisonMaxDamage', value: 31 },
    ]);
    // Written back as it is now, so it reads the same next time with nothing left to change.
    expect(stored().stashTabs.shared1[0].mods).toEqual(save.stashTabs.shared1![0].mods);
    const write = vi.spyOn(localStorage, 'setItem');
    expect(loadSave('necromancer')).toEqual(save);
    expect(write).not.toHaveBeenCalled();
  });

  test("Charsi's stock is six items at most, each read as a save code's gear is", () => {
    const stock = Array.from({ length: 8 }, () => ring());
    store({ ...current(), stockByClass: { amazon: [{ base: 'Excalibur' }, ...stock] } });
    expect(loadSave('amazon').stockByClass.amazon).toEqual(stock.slice(0, 5));
  });
});

describe('difficulties a class has opened', () => {
  test('Baal on Normal opens Nightmare, on Nightmare Hell; an easier kill never takes one back', () => {
    const save = current();
    expect(unlockedDifficulties(save, 'paladin')).toEqual(['normal']);
    expect(unlockAfter(save, 'paladin', 'normal')).toBe('nightmare');
    expect(unlockAfter(save, 'paladin', 'normal')).toBeNull();
    expect(unlockAfter(save, 'paladin', 'nightmare')).toBe('hell');
    expect(unlockAfter(save, 'paladin', 'normal')).toBeNull();
    expect(unlockAfter(save, 'paladin', 'hell')).toBeNull();
    expect(unlockedDifficulties(save, 'paladin')).toEqual(['normal', 'nightmare', 'hell']);
    expect(unlockedDifficulties(save, 'amazon')).toEqual(['normal']);
  });
});

describe("Charsi's stock", () => {
  test('six items for the class, the first two rare, no uniques, rolled once and saved', () => {
    seedRandom(8);
    const save = current();
    const stock = stockFor(save, 'barbarian');
    expect(stock.map((ware) => ware.rarity).slice(0, 2)).toEqual(['rare', 'rare']);
    expect(stock).toHaveLength(6);
    for (const ware of stock) {
      expect(['magic', 'rare']).toContain(ware.rarity);
      expect(suitsClass(ware, 'barbarian'), ware.name).toBe(true);
    }
    expect(stockFor(save, 'barbarian')).toBe(stock);
    expect(stored().stockByClass.barbarian).toEqual(stock);
    restock(save, 'barbarian', 'normal', 12);
    expect(save.stockByClass.barbarian).not.toEqual(stock);
  });
});

describe('save codes', () => {
  const full = () =>
    current({
      gold: 4321,
      ranks: { vitality: 3, resurrect: 1 },
      bestTimes: { normal: 1800, nightmare: 900, hell: 0 },
      unlocked: { barbarian: 'hell' },
      stashTabs: { shared1: [ring({ at: { x: 0, y: 0 } }), { ...orb(), at: { x: 1, y: 0 } }] },
      inventoryByClass: { barbarian: [ring()] },
      equippedByClass: { barbarian: { weapon: sword(), shield: shield() }, amazon: { weapon: bow() } },
      stockByClass: { amazon: [ring()] },
    });

  /** A code holding `raw` as it is: saveCode only serialises. */
  const code = (raw: unknown) => saveCode(raw as Save);
  /** Why a code of `raw` is refused, or null if it reads. */
  const error = async (raw: unknown) => {
    const result = await readSaveCode(await code(raw));
    return 'error' in result ? result.error : null;
  };
  const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
  const UNKNOWN_GEAR = "That code holds gear this version of D2 Survivors doesn't know. Reload this page to update, then try again.";

  /** URL-safe base64, as codes are written. */
  const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  /** zlib data of `bytes`, as a code: to build codes saveCode never would. */
  async function codeOf(bytes: Uint8Array<ArrayBuffer>) {
    const deflated = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    return `D2S1:${base64(new Uint8Array(deflated))}`;
  }

  test("a code carries the save to another browser, all but Charsi's stock", async () => {
    const save = full();
    const text = await code(save);
    expect(text).toMatch(/^D2S1:[\w-]+$/);
    expect(await readSaveCode(text)).toEqual({ save: { ...save, stockByClass: {} } });
  });

  test('a code wrapped by a mail or chat app still reads', async () => {
    const text = await code(full());
    const wrapped = `  ${text.match(/.{1,40}/g)!.join('\n')}\n`;
    expect('save' in (await readSaveCode(wrapped))).toBe(true);
  });

  test("refused before it's read: nothing, too long, not a code, or a newer code's format", async () => {
    expect(await readSaveCode('  \n')).toEqual({ error: 'Paste a save code first.' });
    expect(await readSaveCode(`D2S1:${'A'.repeat(MAX_CODE_LENGTH)}`)).toEqual({ error: "That's too long to be a save code." });
    for (const text of ['hello', 'D2S:abc', 'D2Sx:abc', 'D2S1:', 'D2S1:ab!c', 'XD2S1:abc', 'D2S0:abc']) {
      expect(await readSaveCode(text), text).toEqual({ error: "That isn't a D2 Survivors save code." });
    }
    expect(await readSaveCode('D2S2:abc')).toEqual({
      error: 'That code comes from a newer version of D2 Survivors. Reload this page to update, then try again.',
    });
  });

  test("a save near localStorage's ceiling reads, and every save within MAX_SAVE_BYTES has a code import takes (HOR-8877)", async () => {
    // The save page's export of a ~6 MB website save made a code past the old 1,000,000 characters, refused as too long.
    // Text that compresses as badly as base64 does, in a field this build doesn't know (the reader leaves it out).
    let seed = 8877;
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const noise = Array.from({ length: 1_100_000 }, () => letters[(seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0) >>> 26]).join('');
    const save = full();
    const big = await code({ ...save, notes: noise });
    expect(big.length).toBeGreaterThan(1_000_000);
    expect(await readSaveCode(big)).toEqual({ save: { ...save, stockByClass: {} } });
    // At worst deflate stores a save as it is: blocks of at least 16 KB with 5 bytes each, zlib's 6, base64's 4 for 3.
    const most = (bytes: number) => 'D2S1:'.length + 4 * Math.ceil((bytes + 5 * Math.ceil(bytes / 16_384) + 6) / 3);
    const random = new Uint8Array(1_000_000);
    for (let i = 0; i < random.length; i += 65_536) crypto.getRandomValues(random.subarray(i, i + 65_536));
    const stored = await new Response(new Blob([random]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    expect('D2S1:'.length + Math.ceil((stored.byteLength * 4) / 3)).toBeLessThanOrEqual(most(random.length));
    expect(most(MAX_SAVE_BYTES)).toBeLessThanOrEqual(MAX_CODE_LENGTH);
  });

  test('a code copied short, mistyped or not zlib at all is damaged', async () => {
    const text = await code(full());
    const damaged = { error: 'That code is damaged. Copy all of it again and paste it here.' };
    expect(await readSaveCode(text.slice(0, -6))).toEqual(damaged);
    const i = text.length - 10;
    expect(await readSaveCode(text.slice(0, i) + (text[i] === 'A' ? 'B' : 'A') + text.slice(i + 1))).toEqual(damaged);
    expect(await readSaveCode(`D2S1:${base64(new TextEncoder().encode('{"version":4}'))}`)).toEqual(damaged);
    expect(await readSaveCode('D2S1:A')).toEqual(damaged);
  });

  test("a zip bomb is stopped, and text that isn't UTF-8 or JSON is damaged", async () => {
    const damaged = { error: 'That code is damaged. Copy all of it again and paste it here.' };
    const bomb = await codeOf(new TextEncoder().encode(JSON.stringify({ ...full(), pad: 'x'.repeat(MAX_SAVE_BYTES + 100_000) })));
    expect(bomb.length).toBeLessThan(MAX_CODE_LENGTH);
    expect(await readSaveCode(bomb)).toEqual(damaged);
    // A save but for one byte that isn't UTF-8, which a lenient decoder would read as \ufffd.
    const bytes = new TextEncoder().encode(JSON.stringify({ ...full(), note: '~' }));
    bytes[bytes.lastIndexOf(0x7e)] = 0xff;
    expect(await readSaveCode(await codeOf(bytes))).toEqual(damaged);
    expect(await readSaveCode(await codeOf(new TextEncoder().encode('{"version": 4,')))).toEqual(damaged);
  });

  test('refused: what is no save, or a newer version of one', async () => {
    for (const raw of [null, 42, 'save', [], {}, { version: '4' }, { ...full(), version: undefined }]) {
      expect(await error(raw), JSON.stringify(raw)).toBe(NOT_A_SAVE);
    }
    expect(await error({ ...full(), version: 15 })).toBe(
      'That code comes from a newer version of D2 Survivors. Reload this page to update, then try again.',
    );
  });

  test("refused: a save's fields of the wrong kind", async () => {
    for (const changes of [
      { gold: -1 },
      { gold: '100' },
      { ranks: [] },
      { ranks: null },
      { equippedByClass: [] },
      { stashTabs: undefined },
      { stashTabs: [] },
      { version: 5, stash: undefined },
      { version: 5, stash: {} },
      { version: 5, stash: Array.from({ length: 59 }, () => ring()) },
      { inventoryByClass: [] },
      { inventoryByClass: { amazon: {} } },
      { inventoryByClass: { amazon: Array.from({ length: 51 }, () => ring()) } },
      { bestTimes: undefined },
      { bestTimes: { normal: -1 } },
      { bestTimes: { hell: '10' } },
      { unlocked: undefined },
      { unlocked: { amazon: 'inferno' } },
      { equippedByClass: { amazon: [] } },
    ]) {
      expect(await error({ ...full(), ...changes }), JSON.stringify(changes).slice(0, 60)).toBe(NOT_A_SAVE);
    }
  });

  test('refused: gear readItem refuses, wherever it is', async () => {
    const bad = ring({ name: '<img src=x onerror=alert(1)>' });
    expect(await error({ ...full(), stashTabs: { shared3: [bad] } })).toBe(UNKNOWN_GEAR);
    expect(await error({ ...full(), inventoryByClass: { amazon: [{ ...ring(), mods: [{ stat: '__proto__', value: 1 }] }] } })).toBe(UNKNOWN_GEAR);
    expect(await error({ ...full(), equippedByClass: { amazon: { ring1: { ...ring(), base: 'Ring of Power' } } } })).toBe(UNKNOWN_GEAR);
  });

  test("refused: gear worn where it can't be", async () => {
    // A ring in the weapon's slot, the Sorceress's orb on the Amazon, a shield beside a bow.
    expect(await error({ ...full(), equippedByClass: { amazon: { weapon: ring() } } })).toBe(NOT_A_SAVE);
    expect(await error({ ...full(), equippedByClass: { amazon: { weapon: orb() } } })).toBe(NOT_A_SAVE);
    expect(await error({ ...full(), equippedByClass: { amazon: { weapon: bow(), shield: shield() } } })).toBe(NOT_A_SAVE);
    // The Barbarian swings a two-handed sword in one hand.
    expect(await error({ ...full(), equippedByClass: { barbarian: { weapon: sword(), shield: shield() } } })).toBeNull();
    expect(await error({ ...full(), equippedByClass: { paladin: { weapon: sword(), shield: shield() } } })).toBe(NOT_A_SAVE);
  });

  test('only the fields a save has reach the game: nothing else, and no prototype', async () => {
    const raw = JSON.parse(
      JSON.stringify({ ...full(), extra: '<script>', stockByClass: { amazon: [ring()] } }).replace(
        '"gold"',
        '"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"gold"',
      ),
    );
    raw.ranks = JSON.parse('{"__proto__":{"polluted":true},"vitality":3}');
    const result = await readSaveCode(await code(raw));
    expect('save' in result).toBe(true);
    const save = (result as { save: Save }).save;
    expect(Object.keys(save).sort()).toEqual(Object.keys(current()).sort());
    expect(save.ranks).toEqual({ vitality: 3 });
    expect(save.stockByClass).toEqual({});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(save)).toBe(Object.prototype);
  });

  test("codes from before HOR-260: best levels of the shape they wrote are checked and left out; others refused", async () => {
    const save = full();
    const read = (await readSaveCode(await code({ ...save, bestLevels: { barbarian: 42, amazon: 99, sorceress: 2 } }))) as { save: Save };
    expect(read.save).toEqual(((await readSaveCode(await code(save))) as { save: Save }).save);
    expect('bestLevels' in read.save).toBe(false);
    for (const bestLevels of [null, [], 'x', 7, { amazon: 'high' }, { amazon: 0 }, { amazon: 100 }, { amazon: 4.5 }, { amazon: {} }]) {
      expect(await error({ ...full(), bestLevels }), JSON.stringify(bestLevels)).toBe(NOT_A_SAVE);
    }
  });

  test("older codes: version 3's shared inventory is the stash, version 2's one best time Normal's", async () => {
    const { stashTabs, ...v6 } = full();
    const stash = stashTabs.shared1!;
    const v3 = { ...v6, version: 3, inventory: stash, inventoryByClass: undefined };
    const read3 = (await readSaveCode(await code(v3))) as { save: Save };
    expect(read3.save.stashTabs).toEqual({ shared1: stash });
    expect(read3.save.inventoryByClass).toEqual({});
    const v2 = { version: 2, gold: 7, ranks: {}, bestTime: 1500, inventory: stash, equippedByClass: {} };
    const read2 = (await readSaveCode(await code(v2))) as { save: Save };
    expect(read2.save).toEqual(current({ gold: 7, bestTimes: { normal: 1500, nightmare: 0, hell: 0 }, stashTabs: { shared1: stash } }));
    expect(await error({ ...v2, bestTime: -1 })).toBe(NOT_A_SAVE);
  });

  test('an old-format unique in a code comes back under its D2 name', async () => {
    const soj = ring({ rarity: 'unique', name: 'Stone of Jordan', mods: [{ stat: 'allSkills', value: 1 }] });
    const read = (await readSaveCode(await code({ ...full(), stashTabs: { sorceress: [soj] } }))) as { save: Save };
    expect(read.save.stashTabs.sorceress![0].name).toBe('The Stone of Jordan');
  });

  test('a summary to compare two saves by', () => {
    expect(saveSummary(full())).toEqual({ gold: 4321, upgrades: 4, gear: 6, bestTime: 1800 });
  });
});
