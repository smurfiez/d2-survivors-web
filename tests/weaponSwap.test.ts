// HOR-5670: weapon swap. Each hero has D2's two weapon sets; the one worn is Save.equippedByClass's weapon and shield,
// the gear that counts, and the other lies in Save.weaponSets, which counts for nothing (the owner, 1 Nov: "the inactive
// set is wholly inactive"). These hold the swap itself, every path that reads her gear to the active set alone, and the
// save: old saves load unchanged with set II empty, and saves, codes, the website's backup copies and the desktop app's
// copy carry set II.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { activeGear, applyGear, gearProperties, gearTotals, rollBase, type Item } from '../src/game/items.ts';
import { makeRecord, type RecordInput } from '../src/game/leaderboard.ts';
import { buryHero, hasProgress, loadSave, readSaveCode, restoreWebCopy, saveCode, saveSummary, vendorDiscount, writeSave, type Equipped as Worn, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { gearContext } from '../src/game/reportContext.ts';
import { saveItems, wornFaults } from '../src/game/saveCheck.ts';
import { sealedJson } from '../src/game/saveSeal.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { useCopyStore, type CopyStore, type SaveCopy } from '../src/game/webCopy.ts';
import { activeSet, fillsSet, holdsSetTwo, putAway, putAwayItems, readCodeSets, readStoredSets, swapEmptiesHands, swapper, swapRefused, swapWeapons, weaponSet } from '../src/game/weaponSwap.ts';
import { breaches } from '../src/leaderboard/legit.ts';
import { validateRecord } from '../src/leaderboard/record.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const CLS = 'sorceress';

/** A magic item of `base` as the game rolls one (seeded): it reads back through a code's strict readItem. */
function rolled(base: string, seed: number): Item {
  seedRandom(seed);
  return rollBase(base, 'magic', 30, 30, CLS);
}

/**
 * A Call to Arms of sorts: a staff whose Battle Orders, Teleport charges, Might aura and Life would all count if worn.
 * Built by hand: its mods are each path's, not a roll's.
 */
const callToArms = (): Item => ({
  id: 'cta-test-0001',
  base: 'Short Staff',
  type: 'weapon',
  rarity: 'magic',
  name: 'Staff of Orders',
  level: 30,
  mods: [
    { stat: 'oskill:battleOrders', value: 3 },
    { stat: 'charge:teleport:9', value: 20 },
    { stat: 'aura:might', value: 4 },
    { stat: 'life', value: 45 },
    { stat: 'reducedPrices', value: 10 },
  ],
});

/** A save whose Sorceress wears a wand and a buckler (set I), with `two` put away as set II. */
function withSets(two: Partial<Record<'weapon' | 'shield', Item>> | null): Save {
  const save = loadSave(CLS);
  save.equippedByClass[CLS] = { weapon: rolled('Wand', 1), shield: rolled('Buckler', 2), head: rolled('Cap', 3) };
  if (two) save.weaponSets = { [CLS]: { active: 1, ...two } };
  return save;
}

/** What her worn gear gives a fresh Sorceress, as the game's makePlayer applies it. */
function dressed(worn: Worn) {
  const player = newPlayer(CLS, {} as HeroView);
  applyGear(player, gearTotals(activeGear(worn, 30, CLS)), 1);
  return player;
}

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
  // An item's id ends in Date.now(): two saves rolled a millisecond apart would differ in it alone.
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 10, 2));
});

afterEach(() => vi.restoreAllMocks());

describe('the swap (weaponSwap.ts)', () => {
  test('set I is worn and set II empty until a swap: a save with no weapon sets has nothing to swap to', () => {
    const save = withSets(null);
    expect(activeSet(save, CLS)).toBe(1);
    expect(holdsSetTwo(save, CLS)).toBe(false);
    expect(putAway(save, CLS)).toEqual({});
  });

  test('a swap trades the weapon and shield with the set put away, every other slot as it was, and back', () => {
    const save = withSets({ weapon: callToArms() });
    const [wand, buckler, cap] = [save.equippedByClass[CLS]!.weapon, save.equippedByClass[CLS]!.shield, save.equippedByClass[CLS]!.head];
    swapWeapons(save, CLS);
    expect(activeSet(save, CLS)).toBe(2);
    expect(save.equippedByClass[CLS]).toEqual({ weapon: callToArms(), head: cap });
    expect(putAway(save, CLS)).toEqual({ weapon: wand, shield: buckler });
    expect(weaponSet(save, CLS, 1)).toEqual({ weapon: wand, shield: buckler });
    expect(weaponSet(save, CLS, 2)).toEqual({ weapon: callToArms() });
    swapWeapons(save, CLS);
    expect(activeSet(save, CLS)).toBe(1);
    expect(save.equippedByClass[CLS]).toEqual({ weapon: wand, shield: buckler, head: cap });
    expect(putAway(save, CLS)).toEqual({ weapon: callToArms() });
  });

  test('swapping to an empty set II leaves her hands empty, and set II holds nothing until she puts something on', () => {
    const save = withSets(null);
    swapWeapons(save, CLS);
    expect(activeSet(save, CLS)).toBe(2);
    expect(save.equippedByClass[CLS]?.weapon).toBeUndefined();
    expect(holdsSetTwo(save, CLS)).toBe(false);
    save.equippedByClass[CLS]!.weapon = callToArms();
    expect(holdsSetTwo(save, CLS)).toBe(true);
    swapWeapons(save, CLS);
    expect(holdsSetTwo(save, CLS)).toBe(true);
  });

  test('a swap that would empty her hands is known before it happens, so W in a run or the camp refuses it (HOR-6025)', () => {
    const save = withSets(null);
    expect(swapEmptiesHands(save, CLS)).toBe(true);
    save.weaponSets = { [CLS]: { active: 1, weapon: callToArms() } };
    expect(swapEmptiesHands(save, CLS)).toBe(false);
    swapWeapons(save, CLS);
    expect(swapEmptiesHands(save, CLS)).toBe(false);
    // Empty-handed already, she has nothing to lose: the swap goes ahead.
    const bare = withSets(null);
    bare.equippedByClass[CLS] = {};
    expect(swapEmptiesHands(bare, CLS)).toBe(false);
    // On set II with set I empty, the swap back would empty her hands too.
    bare.weaponSets = { [CLS]: { active: 2 } };
    bare.equippedByClass[CLS] = { weapon: callToArms() };
    expect(swapEmptiesHands(bare, CLS)).toBe(true);
  });

  test('that swap is refused in a run, the camp and beside the stash, and goes ahead on her own character screen (HOR-6025)', () => {
    const save = withSets(null);
    expect(swapRefused(save, CLS, 'world')).toBe(true);
    // A vendor's Inventory button: the stash and its Collect beside her inventory, the reporter's screen.
    expect(swapRefused(save, CLS, 'stash')).toBe(true);
    // Where set II is filled, D2's way: swap to it and put on what it should hold.
    expect(swapRefused(save, CLS, 'character')).toBe(false);
    save.weaponSets = { [CLS]: { active: 1, weapon: callToArms() } };
    for (const from of ['world', 'stash', 'character'] as const) expect(swapRefused(save, CLS, from)).toBe(false);
  });

  test('Game asks swapRefused where she stands: a trade window (HOR-5851) and the stash screen a vendor opens count as the stash (HOR-6025)', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const body = game.slice(game.indexOf('private swapWeaponSet(button = false): boolean'), game.indexOf('this.changeGear(cls, () => swapWeapons'));
    // A trade window's 'town' is the stash's; the camp's waypoint or a person's menu (HOR-8180) is the camp's.
    expect(body).toContain("const from = this.state === 'character' ? (this.characterReturn === 'town' ? 'stash' : 'character') : this.state === 'town' && this.trade ? 'stash' : 'world';");
    expect(body).toMatch(/if \(swapRefused\(this\.save, cls, from, button && fillsSet\(held\?\.item, cls\)\)\) \{\s*this\.hud\.banner\(EMPTY_SET_NOTE/);
    // The I / II tabs and the touch toggle ask as a button (HOR-7428), through the logged command door so a replay
    // swaps as the run did; W doesn't.
    expect(game).toContain("this.hud.bindSwap(\n      () => void this.command('swap', true),");
    expect(game).toContain("case 'swap':\n        return this.swapWeaponSet(a === true);");
  });

  test('a click on the I or II tab beside the stash, a weapon in hand, swaps to the empty set it fills; W still refuses (HOR-7428)', () => {
    const save = withSets(null);
    expect(swapRefused(save, CLS, 'stash', true)).toBe(false);
    expect(swapRefused(save, CLS, 'stash', false)).toBe(true);
    // In a run or the camp nothing is in her hand to fill it.
    expect(swapRefused(save, CLS, 'world', true)).toBe(true);
    expect(fillsSet(callToArms(), CLS)).toBe(true);
    expect(fillsSet(undefined, CLS)).toBe(false);
    // An item in her hand keeps W out, not the tab.
    const at = { state: 'town', hero: CLS, trade: CLS, character: null, campSwapping: false, holding: true } as const;
    expect(swapper(at)).toBeNull();
    expect(swapper({ ...at, button: true })).toBe(CLS);
  });

  test("no swap while a run's ticket is asked, by W or a tab, in the camp or over its waypoint (HOR-8532)", () => {
    const camp = { state: 'camp', hero: CLS, trade: null, character: null, campSwapping: false, holding: false } as const;
    expect(swapper(camp)).toBe(CLS);
    expect(swapper({ ...camp, starting: true })).toBeNull();
    expect(swapper({ ...camp, starting: true, button: true })).toBeNull();
    expect(swapper({ ...camp, state: 'town', panel: true, starting: true })).toBeNull();
  });

  test('back on set I with set II empty, the save holds no weapon sets at all', () => {
    const save = withSets(null);
    swapWeapons(save, CLS);
    swapWeapons(save, CLS);
    expect(save.weaponSets).toBeUndefined();
  });
});

// The owner (1 Nov): "make one source of truth for the gear that counts, and a test per path: an item in the inactive
// set changes none of them".
describe('the inactive set counts for nothing, on every path that reads her gear', () => {
  const without = () => withSets(null);
  const withCta = () => withSets({ weapon: callToArms() });

  test('gearTotals: the totals of what she wears, the same with set II holding a Call to Arms; the staff\'s once swapped', () => {
    const plain = gearTotals(without().equippedByClass[CLS]!);
    const save = withCta();
    expect(gearTotals(save.equippedByClass[CLS]!)).toEqual(plain);
    swapWeapons(save, CLS);
    const swapped = gearTotals(save.equippedByClass[CLS]!);
    expect(swapped.life).toBe(45);
    expect(swapped).not.toEqual(plain);
  });

  test("her gear's skills, charges and auras: none of set II's while it's put away, all of them once worn, none again after", () => {
    const save = withCta();
    const held = (s: Save) => Object.keys(dressed(s.equippedByClass[CLS]!).gearSkills ?? {}).sort();
    expect(held(save)).toEqual([]);
    swapWeapons(save, CLS);
    expect(held(save)).toEqual(['aura:might', 'charge:teleport:9', 'oskill:battleOrders']);
    swapWeapons(save, CLS);
    expect(held(save)).toEqual([]);
  });

  test("the requirements: what of her gear works at her level is the worn set's (activeGear), set II's never weighed", () => {
    const save = withCta();
    const worn = save.equippedByClass[CLS]!;
    expect(activeGear(worn, 30, CLS)).toEqual(activeGear(without().equippedByClass[CLS]!, 30, CLS));
    expect(Object.values(activeGear(worn, 30, CLS))).not.toContain(putAway(save, CLS).weapon);
  });

  test("the character screen: her rows the same with set II full, the staff's Life on them once it's worn", () => {
    const rows = (s: Save) => {
      const p = dressed(s.equippedByClass[CLS]!);
      const start = CLASS_ATTRIBUTES[CLS];
      return heroStats(p, { attributes: start, start, gear: gearProperties(gearTotals(s.equippedByClass[CLS]!), 30), gold: 0 });
    };
    const save = withCta();
    expect(json(rows(save))).toEqual(json(rows(without())));
    swapWeapons(save, CLS);
    expect(json(rows(save))).not.toEqual(json(rows(without())));
  });

  test("Charsi's and Gheed's prices: the staff's Reduces all Vendor Prices only while it's worn", () => {
    const save = withCta();
    expect(vendorDiscount(save, CLS)).toBe(0);
    swapWeapons(save, CLS);
    expect(vendorDiscount(save, CLS)).toBe(10);
  });

  test("the diagnostics' worn gear (a REPORT's lines): set II's staff isn't among them until it's worn", () => {
    const save = withCta();
    const lines = gearContext(save.equippedByClass[CLS]!, 30, CLS);
    expect(lines).toBe(gearContext(without().equippedByClass[CLS]!, 30, CLS));
    expect(lines).not.toContain('Short Staff');
    swapWeapons(save, CLS);
    expect(gearContext(save.equippedByClass[CLS]!, 30, CLS)).toContain('Short Staff');
  });

  test("the leaderboard's record: `gear` is the worn set alone; set II rides in `swap` for the item checks", () => {
    const save = withCta();
    const record = makeRecord(recordInput(save));
    expect(record.hero.gear.map((g) => g.item.b).sort()).toEqual(['Buckler', 'Cap', 'Wand']);
    expect(record.hero.swap?.map((g) => [g.slot, g.item.b])).toEqual([['weapon', 'Short Staff']]);
    swapWeapons(save, CLS);
    const swapped = makeRecord(recordInput(save));
    expect(swapped.hero.gear.map((g) => g.item.b).sort()).toEqual(['Cap', 'Short Staff']);
    expect(swapped.hero.swap?.map((g) => g.item.b).sort()).toEqual(['Buckler', 'Wand']);
    // With set II empty, no `swap` at all: a record as before weapon swap.
    expect(makeRecord(recordInput(without())).hero).not.toHaveProperty('swap');
  });

  test("Game.ts reads her gear through equippedOf alone, and nothing that counts reads Save.weaponSets", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).not.toMatch(/weaponSets/);
    expect(game.match(/save\.equippedByClass\[/g)).toHaveLength(2);
    for (const path of ['src/game/items.ts', 'src/game/gearSkills.ts', 'src/game/heroStats.ts', 'src/game/reportContext.ts', 'src/game/leaderboard.ts', 'src/game/classes/paladin.ts']) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(/weaponSets|putAway\(/);
    }
  });
});

/** A run's record input for `save`'s Sorceress, as Game.ts bossFell makes it. */
function recordInput(save: Save): RecordInput {
  return {
    runId: 'r_swap_test_000000001',
    player: 'p_swap_test_000000001',
    name: null,
    build: '20261101.1 · abcdef0',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-11-01T00:00:00.000Z',
    board: { kind: 'difficulty', difficulty: 'hell' },
    time: 2400,
    continued: true,
    cls: CLS,
    level: 30,
    xp: 0,
    glow: false,
    hero: { skills: [], passives: {}, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], slots: 10, history: [], unspent: 0 },
    equipped: save.equippedByClass[CLS]!,
    putAway: putAway(save, CLS),
    ranks: {} as never,
    tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    stats: [],
    numbers: { life: 1, strength: 0, dexterity: 0, vitality: 0, energy: 0, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
    imported: false,
  };
}

describe("the leaderboard service takes set II (record.ts, legit.ts)", () => {
  const sets = () => {
    const save = withSets({ weapon: rolled('Short Staff', 4) });
    return makeRecord(recordInput(save));
  };

  test('a record with `swap` validates, and keeps it', () => {
    const valid = validateRecord(json(sets()));
    expect('error' in valid ? valid.error : null).toBeNull();
    if (!('error' in valid)) expect(valid.hero.swap?.map((g) => g.slot)).toEqual(['weapon']);
  });

  test('a `swap` past a weapon set refuses the record: a slot not a hand\'s, a slot twice, more than two', () => {
    const record = json(sets());
    const staff = record.hero.swap![0];
    for (const swap of [[{ ...staff, slot: 'head' }], [staff, staff], [staff, { ...staff, slot: 'shield' }, staff], 'staff']) {
      expect(validateRecord({ ...record, hero: { ...record.hero, swap } }), JSON.stringify(swap).slice(0, 40)).toEqual({ error: 'gear' });
    }
  });

  test('an item in `swap` outside its rolls is the `gear` reason, as a worn one is', () => {
    const record = json(sets());
    const ctx = { releases: null, tables: null, now: Date.parse('2026-11-01T00:00:00Z'), acceptDev: false };
    expect(breaches(record, ctx).map((b) => b.reason)).not.toContain('gear');
    const staff = record.hero.swap![0];
    const forged = { ...record, hero: { ...record.hero, swap: [{ ...staff, item: { ...staff.item, m: [['life', 9999]] } }] } } as typeof record;
    expect(breaches(forged, ctx).map((b) => b.reason)).toContain('gear');
  });
});

describe('the save (docs/reference/saves.md)', () => {
  /** The stored JSON of `save`, as writeSave leaves it. */
  const stored = (save: Save) => {
    expect(writeSave(save)).toBe(true);
    return JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown>;
  };

  test('a save from before weapon swap loads unchanged: set I on, set II empty, and is written back with no new field', () => {
    const before = stored(withSets(null));
    expect(before).not.toHaveProperty('weaponSets');
    // As builds before HOR-5670 wrote it, version and all: the same JSON, read here.
    localStorage.setItem(KEY, JSON.stringify(before));
    const read = loadSave(CLS);
    expect(json(read.equippedByClass)).toEqual(before.equippedByClass);
    expect(activeSet(read, CLS)).toBe(1);
    expect(holdsSetTwo(read, CLS)).toBe(false);
    expect(read.weaponSets).toBeUndefined();
    expect(stored(read)).not.toHaveProperty('weaponSets');
  });

  test('an older version\'s save (version 13, no runewords, no weapon sets) reads with set II empty', () => {
    const before = { ...stored(withSets(null)), version: 13 };
    delete (before as { seal?: string }).seal;
    localStorage.setItem(KEY, JSON.stringify(before));
    const read = loadSave(CLS);
    expect(read.equippedByClass[CLS]?.weapon?.base).toBe('Wand');
    expect(read.weaponSets).toBeUndefined();
  });

  test('set II, put away or worn, comes back from a reload as it was', () => {
    for (const swapped of [false, true]) {
      const save = withSets({ weapon: rolled('Short Staff', 4) });
      if (swapped) swapWeapons(save, CLS);
      const raw = stored(save);
      expect(raw.weaponSets).toEqual(json(save.weaponSets));
      const read = loadSave(CLS);
      expect(json(read.weaponSets)).toEqual(json(save.weaponSets));
      expect(json(read.equippedByClass)).toEqual(json(save.equippedByClass));
      expect(activeSet(read, CLS)).toBe(swapped ? 2 : 1);
    }
  });

  test('a stored weapon set that makes no sense is dropped, never the save', () => {
    const raw = stored(withSets(null));
    localStorage.setItem(KEY, JSON.stringify({ ...raw, gold: 77, weaponSets: { sorceress: { active: 'II', weapon: 5 }, cow: { active: 2 } } }));
    const read = loadSave(CLS);
    expect(read.gold).toBe(77);
    expect(read.weaponSets).toBeUndefined();
    expect(readStoredSets({ sorceress: { active: 2 } }, [CLS])).toEqual({ sorceress: { active: 2 } });
  });

  test('a save code carries set II, worn or put away, and a code from before it reads with set II empty', async () => {
    for (const swapped of [false, true]) {
      const save = withSets({ weapon: rolled('Short Staff', 4) });
      if (swapped) swapWeapons(save, CLS);
      const read = await readSaveCode(await saveCode(save));
      if (!('save' in read)) throw new Error(read.error);
      expect(json(read.save.weaponSets)).toEqual(json(save.weaponSets));
      expect(json(read.save.equippedByClass)).toEqual(json(save.equippedByClass));
    }
    const old = await readSaveCode(await saveCode(withSets(null)));
    if (!('save' in old)) throw new Error(old.error);
    expect(old.save.weaponSets).toBeUndefined();
  });

  describe('a code with a set put away, on a build before weapon swap', () => {
    // Every build before HOR-5670 (build/20261101.1, live; 20261030.2 and .1, desktop apps behind it) is SAVE_VERSION
    // 14, and its readImported refuses a code past that as a newer version's ("update first"), and otherwise leaves
    // `weaponSets` behind as a key it doesn't know: set II lost without a word.
    const BEFORE_SWAP = 14;
    const previousReads = (raw: Record<string, unknown>) => typeof raw.version === 'number' && raw.version <= BEFORE_SWAP;
    /** A code's JSON, as saveCode deflated it. */
    const codeJson = async (code: string): Promise<Record<string, unknown>> => {
      const bytes = Uint8Array.from(atob(code.slice('D2S1:'.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
      return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text());
    };
    /** A code holding `raw`, sealed as the game seals one: what a build that wrote `raw` would have made. */
    const codeOf = async (raw: Record<string, unknown>): Promise<string> => {
      const { seal: _, ...rest } = raw;
      const bytes = new Uint8Array(await new Response(new Blob([sealedJson(rest)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
      return `D2S1:${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
    };

    test('is refused there, set II or set I put away (exported while swapped), and read whole here', async () => {
      for (const swapped of [false, true]) {
        const save = withSets({ weapon: rolled('Short Staff', 4) });
        if (swapped) swapWeapons(save, CLS);
        const code = await saveCode(save);
        const raw = await codeJson(code);
        // Since HOR-6177 every code says this build's 16, past the 15 a set put away said before it.
        expect(raw.version).toBe(26);
        expect(previousReads(raw)).toBe(false);
        const read = await readSaveCode(code);
        if (!('save' in read)) throw new Error(read.error);
        expect(json(read.save.weaponSets)).toEqual(json(save.weaponSets));
        expect(json(read.save.equippedByClass)).toEqual(json(save.equippedByClass));
        expect(read.save.version).toBe(26);
        expect(read.save.leaderboard?.edited).toBeFalsy();
      }
    });

    test("a code with nothing put away says this build's version, which those builds refuse too since HOR-6177", async () => {
      // Set II worn with set I empty puts nothing away: nothing an older build would lose.
      const swappedEmpty = withSets(null);
      delete swappedEmpty.equippedByClass[CLS]!.weapon;
      delete swappedEmpty.equippedByClass[CLS]!.shield;
      swappedEmpty.weaponSets = { [CLS]: { active: 1, weapon: rolled('Short Staff', 4) } };
      swapWeapons(swappedEmpty, CLS);
      expect(putAwayItems(swappedEmpty)).toEqual([]);
      for (const save of [withSets(null), swappedEmpty]) {
        const code = await saveCode(save);
        const raw = await codeJson(code);
        expect(raw.version).toBe(26);
        expect(previousReads(raw)).toBe(false);
        const read = await readSaveCode(code);
        if (!('save' in read)) throw new Error(read.error);
        expect(json(read.save.equippedByClass)).toEqual(json(save.equippedByClass));
      }
    });

    test('a version 15 code with nothing put away is no code this build made: refused as newer', async () => {
      const raw = await codeJson(await saveCode(withSets({ weapon: rolled('Short Staff', 4) })));
      delete raw.weaponSets;
      raw.version = 15;
      const read = await readSaveCode(await codeOf(raw));
      expect('error' in read && read.error).toMatch(/newer version/);
    });

    test('old codes still import, and Hardcore still makes none', async () => {
      const before = await codeJson(await saveCode(withSets(null)));
      for (const version of [13, 14]) {
        const read = await readSaveCode(await codeOf({ ...before, version }));
        if (!('save' in read)) throw new Error(read.error);
        expect(read.save.equippedByClass[CLS]?.weapon?.base).toBe('Wand');
        expect(read.save.weaponSets).toBeUndefined();
      }
      const hardcore = withSets({ weapon: rolled('Short Staff', 4) });
      hardcore.mode = 'hc';
      await expect(saveCode(hardcore)).rejects.toThrow(/Hardcore/);
    });
  });

  test("a code's weapon sets are held as its worn gear is: anything else refuses the code", () => {
    const staff = json(rolled('Short Staff', 4));
    const buckler = json(rolled('Buckler', 2));
    expect(readCodeSets({ sorceress: { active: 2, weapon: staff } }, [CLS])).toEqual({ sets: { sorceress: { active: 2, weapon: staff } } });
    expect(readCodeSets({ sorceress: { active: 1, weapon: staff, shield: buckler } }, [CLS])).toEqual({ bad: 'shape' });
    expect(readCodeSets({ sorceress: { active: 3 } }, [CLS])).toEqual({ bad: 'shape' });
    expect(readCodeSets({ sorceress: { active: 1, head: staff } }, [CLS])).toEqual({ bad: 'shape' });
    expect(readCodeSets({ sorceress: { active: 1, shield: staff } }, [CLS])).toEqual({ bad: 'shape' });
    expect(readCodeSets({ cow: { active: 1 } }, [CLS])).toEqual({ bad: 'shape' });
    expect(readCodeSets({ sorceress: { active: 1, weapon: { base: 'Nonsense' } } }, [CLS])).toEqual({ bad: 'gear' });
  });

  test("the desktop app's copy plays set II back whole", () => {
    const text = JSON.stringify(stored(withSets({ weapon: rolled('Short Staff', 4) })));
    localStorage.clear();
    vi.stubGlobal('d2app', { saveCopy: () => text, persist: () => {} });
    try {
      const read = loadSave(CLS);
      expect(putAway(read, CLS).weapon?.base).toBe('Short Staff');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe("the website's backup copies", () => {
    afterEach(() => useCopyStore(null));

    test('a copy holds set II, and played back it comes back whole', async () => {
      const copies = new Map<number, SaveCopy>();
      const store: CopyStore = { all: async () => [...copies.values()], put: async (copy) => void copies.set(copy.at, copy), drop: async (at) => void copies.delete(at) };
      useCopyStore(store);
      const save = withSets({ weapon: rolled('Short Staff', 4) });
      save.gold = 500;
      writeSave(save, true);
      await vi.waitFor(() => expect(copies.size).toBe(1));
      expect(JSON.parse([...copies.values()][0].text).weaponSets).toEqual(json(save.weaponSets));
      localStorage.removeItem(KEY);
      expect(await restoreWebCopy()).toBe(true);
      expect(putAway(loadSave(CLS), CLS).weapon?.base).toBe('Short Staff');
    });
  });

  test("every walk of the save's items takes set II in: the legit checks, a code's summary, whether it holds progress", () => {
    const empty = loadSave(CLS);
    const save = loadSave(CLS);
    save.weaponSets = { [CLS]: { active: 1, weapon: rolled('Short Staff', 4) } };
    expect(putAwayItems(save)).toHaveLength(1);
    expect(saveItems(save)).toContain(save.weaponSets[CLS]!.weapon);
    expect(saveSummary(save).gear).toBe(saveSummary(empty).gear + 1);
    expect(hasProgress(empty)).toBe(false);
    expect(hasProgress(save)).toBe(true);
    expect(wornFaults(save)).toEqual([]);
    save.weaponSets[CLS]!.weapon!.mods.push({ stat: 'life', value: 9999 });
    expect(wornFaults(save).map((f) => f.item.base)).toEqual(['Short Staff']);
  });

  test("a Hardcore death takes set II with her, as everything on her (buryHero)", () => {
    const save = withSets({ weapon: rolled('Short Staff', 4) });
    buryHero(save, CLS);
    expect(save.weaponSets).toBeUndefined();
    expect(save.equippedByClass[CLS]).toBeUndefined();
  });
});
