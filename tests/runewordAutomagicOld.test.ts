// HOR-4921, for runewords already owned: one on a class base saved before the fix, without its base's automagic mod,
// gets the one its own seed rolls as it loads (items.ts upgradeRuneword: the mod a drop with that seed rolls now, last,
// after its stats and defense). Loading the same save again gives the same mod, a write keeps it, a save code carries
// it, and every other item reads back as it was stored. A runeword with an automagic mod already, one with no stamp
// (a leaderboard record's packed items) and one on a base with no automagic group are left as they are. The
// leaderboard's checks (rolls.ts, pack.ts) take the upgraded runeword and still refuse an out-of-range mod.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { makeRuneword, readItem, rollMatches, ROLL_VERSION, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { heroOf, bankHero, loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { sealState } from '../src/game/saveSeal.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { openGraves, useGraveStores } from '../src/game/graves.ts';
import { RUNES, RUNEWORDS } from '../src/game/runewordList.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';
import { rollProblem, type ItemTables } from '../src/leaderboard/rolls.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
// runes.txt's Spirit and Melody (part of their rows), a shield's Tal (gems.txt), and the bases' sockets.
const TABLES: ItemStatData = {
  ...ITEM_STATS,
  runewords: {
    Spirit: { name: 'Spirit', props: [one('item_allskills', 2), one('vitality', 22), one('item_fastercastrate', 25, 35)] },
    Melody: { name: 'Melody', props: [one('item_allskills', 3), one('dexterity', 10, 20)] },
  },
  runes: { ...Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])), Tal: { weapon: [], helm: [], shield: [one('poisonresist', 35)] } },
  bases: { ...ITEM_STATS.bases, 'Sacred Targe': { sockets: [3, 4, 4] }, Monarch: { defense: [133, 148], sockets: [3, 4, 4] }, 'Stag Bow': { sockets: [3, 4, 5] } },
};
const LB_TABLES: ItemTables = { uniques: TABLES.uniques, runewords: TABLES.runewords, runes: TABLES.runes };
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const autoOf = (item: Item) => item.mods.filter((m) => m.auto);
/** A runeword as a build before HOR-4921 saved it: the same seed's stats and defense, no automagic mod. */
const old = (item: Item): Item => ({ ...copy(item), mods: copy(item.mods.filter((m) => !m.auto)) });
const seeds = (on: boolean) => ((globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = on);

/**
 * Each gained mod set is one automagic.txt row's, in its range: an Amazon bow's +1 to +3 to a tree, a voodoo head's
 * poison, an auric shield's all resistances (5-45) or Attack Rating (15-121) with Enhanced Damage (10-65). The
 * leaderboard's ceilings hold it too.
 */
function inRange(base: string, item: Item) {
  const auto = autoOf(item);
  const stats = auto.map((m) => m.stat);
  const within = (value: number, low: number, high: number) => {
    expect(value).toBeGreaterThanOrEqual(low);
    expect(value).toBeLessThanOrEqual(high);
  };
  if (base === 'Stag Bow') {
    expect(stats).toEqual(['skilltab0']);
    within(auto[0].value, 1, 3);
  } else if (base === 'Preserved Head') {
    expect(stats).toEqual(['poisonMinDamage', 'poisonMaxDamage']);
    expect(auto[0].length).toBeGreaterThan(0);
    within(auto[0].value, 1, auto[1].value);
  } else if (stats.includes('fireResist')) {
    expect(stats).toEqual(['fireResist', 'coldResist', 'lightningResist', 'poisonResist']);
    expect(new Set(auto.map((m) => m.value)).size).toBe(1);
    within(auto[0].value, 5, 45);
  } else {
    expect(stats).toEqual(['attackRatingPoints', 'enhancedDamage']);
    within(auto[0].value, 15, 121);
    within(auto[1].value, 10, 65);
  }
  expect(rollProblem(packItem(item)!, LB_TABLES)).toBeNull();
}

beforeEach(() => {
  useItemStats(TABLES);
  seeds(true);
});
afterEach(() => seeds(false));
afterAll(() => useItemStats(null));

describe('a runeword owned before HOR-4921 gains its class base its automagic mod as it loads', () => {
  test('it gains the mods its seed rolls, the ones a drop with that seed has now, in range, and no others', () => {
    seedRandom(4921);
    for (const [name, base] of [['Spirit', 'Sacred Targe'], ['Spirit', 'Preserved Head'], ['Melody', 'Stag Bow']] as const) {
      for (let i = 0; i < 25; i++) {
        const drop = makeRuneword(def(name), base, i % 5 === 0, 30, 60 + i);
        const loaded = readItem(old(drop))!;
        expect(autoOf(loaded), `${name} on ${base}`).toEqual(autoOf(drop));
        // Every other field is the drop's: its stats, defense, stamp, its mods from its stats.
        expect(loaded).toEqual(drop);
        if (autoOf(drop).length) inRange(base, loaded);
        expect(rollMatches(loaded)).toBe(true);
        // Loaded again, as it was stored: the same.
        expect(readItem(old(drop))).toEqual(loaded);
        // Written and loaded: kept, never rolled again.
        expect(readItem(copy(loaded))).toEqual(loaded);
      }
    }
    // A class base's runewords gained some (an auric shield's rows reach every item level here).
    const targe = makeRuneword(def('Spirit'), 'Sacred Targe', false, 30, 85);
    expect(autoOf(readItem(old(targe))!).length).toBeGreaterThan(0);
  });

  test('one with an automagic mod already, one on a base without a group, and one its seed cannot roll again stay as they are', () => {
    seedRandom(5);
    const fresh = makeRuneword(def('Spirit'), 'Sacred Targe', false, 30, 85);
    expect(readItem(copy(fresh))).toEqual(fresh);
    // An edited automagic value isn't rolled over: the leaderboard's and the save's checks judge it.
    const edited = copy(fresh);
    edited.mods = edited.mods.map((m) => (m.auto ? { ...m, value: 5 } : m));
    expect(autoOf(readItem(copy(edited))!)).toEqual(autoOf(edited));
    const monarch = makeRuneword(def('Spirit'), 'Monarch', false, 30, 85);
    expect(readItem(copy(monarch))).toEqual(monarch);
    const unstamped = old(fresh);
    delete unstamped.roll;
    expect(autoOf(readItem(copy(unstamped))!)).toEqual([]);
    const otherVersion = { ...old(fresh), roll: [ROLL_VERSION + 1, fresh.roll![1], fresh.roll![2]] };
    expect(autoOf(readItem(copy(otherVersion))!)).toEqual([]);
    // A leaderboard record's packed item has no stamp: read back for the board, it's as the run had it.
    expect(autoOf(readItem(unpackItem(packItem(old(fresh))!))!)).toEqual([]);
    // Without the tables its seed rolls no stats, so nothing yet: the next load with them gives the mods.
    useItemStats(null);
    expect(autoOf(readItem(old(fresh))!)).toEqual([]);
    useItemStats(TABLES);
    expect(autoOf(readItem(old(fresh))!)).toEqual(autoOf(fresh));
  });

  test("the leaderboard's checks take the upgraded runeword and still refuse an out-of-range mod", () => {
    seedRandom(77);
    const drop = makeRuneword(def('Spirit'), 'Sacred Targe', false, 30, 85);
    const loaded = readItem(old(drop))!;
    expect(autoOf(loaded).length).toBeGreaterThan(0);
    const packed = packItem(loaded)!;
    expect(packed.m!.every(([, , flags]) => flags === 2)).toBe(true);
    expect(rollProblem(packed, LB_TABLES)).toBeNull();
    expect(rollProblem(packed, null)).toBeNull();
    expect(itemFault(loaded)).toBeNull();
    const [stat] = packed.m![0];
    expect(rollProblem({ ...packed, m: [[stat, 500, 2]] }, LB_TABLES)).toMatch(/past its most/);
    expect(rollProblem({ ...packed, m: [[stat, packed.m![0][1]]] }, LB_TABLES)).toMatch(/no automagic row/);
  });
});

describe('a save with one, stored and carried', () => {
  const KEY = 'd2-survivors/save/v1';
  const HC_KEY = 'd2-survivors/hc/v1';
  const page = (mode: 'softcore' | 'hardcore') => {
    resetSaveMode();
    resetModeSwitch();
    settleMode(true, `?mode=${mode}`, true);
  };
  /** Every item the save holds, by id, as JSON. */
  const items = (save: Save) =>
    Object.fromEntries(
      [...Object.values(save.stashTabs).flat(), ...Object.values(save.inventoryByClass).flat(), ...Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {}))]
        .filter((item): item is Item => !!item)
        .map((item) => [item.id, JSON.stringify(item)]),
    );

  beforeEach(() => {
    localStorage.clear();
    useGraveStores({ desktop: null, far: null, now: () => 0 });
    page('softcore');
  });
  afterEach(() => {
    useGraveStores({});
    page('softcore');
  });

  /** A save as a build before HOR-4921 left it: an old Spirit worn, another in the stash, and other runewords and items. */
  function stored(mode: 'softcore' | 'hardcore') {
    page(mode);
    seedRandom(4921);
    const worn = makeRuneword(def('Spirit'), 'Sacred Targe', false, 30, 85);
    const stashed = makeRuneword(def('Melody'), 'Stag Bow', false, 30, 70);
    const fresh = makeRuneword(def('Spirit'), 'Sacred Targe', false, 30, 85);
    const monarch = makeRuneword(def('Spirit'), 'Monarch', true, 30, 85);
    const first = loadSave('paladin');
    if (mode === 'hardcore') bankHero(first, freshTierHero('paladin'));
    first.equippedByClass.paladin = { shield: old(worn) };
    first.stashTabs.shared1 = [old(stashed), fresh, monarch];
    expect(writeSave(first)).toBe(true);
    // Settled as a load leaves it, then stored again without the mods, as the older build kept it.
    const settled = loadSave('paladin');
    settled.equippedByClass.paladin!.shield = old(settled.equippedByClass.paladin!.shield!);
    settled.stashTabs.shared1 = settled.stashTabs.shared1!.map((item) => (item.id === stashed.id ? old(item) : item));
    expect(writeSave(settled)).toBe(true);
    return { worn, stashed, fresh, monarch, oldSave: settled, text: localStorage.getItem(mode === 'hardcore' ? HC_KEY : KEY)! };
  }

  test('it loads with the mods, the same from the same stored save, written back once; every other item as stored', () => {
    const { worn, stashed, fresh, monarch, text } = stored('softcore');
    const before = items(JSON.parse(text) as Save);
    const loaded = loadSave('paladin');
    expect(loaded.leaderboard?.edited).toBeFalsy();
    const shield = loaded.equippedByClass.paladin!.shield!;
    expect(autoOf(shield)).toEqual(autoOf(worn));
    expect(autoOf(shield).length).toBeGreaterThan(0);
    const bow = loaded.stashTabs.shared1!.find((item) => item.id === stashed.id)!;
    expect(autoOf(bow)).toEqual(autoOf(stashed));
    expect(autoOf(bow).length).toBeGreaterThan(0);
    // Every other item is byte for byte as stored; the upgraded ones differ by their automagic mods alone.
    const after = items(loaded);
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
    for (const id of Object.keys(before)) if (id !== worn.id && id !== stashed.id) expect(after[id], id).toBe(before[id]);
    expect(after[monarch.id]).toBe(before[monarch.id]);
    expect(autoOf(JSON.parse(after[fresh.id]))).toEqual(autoOf(fresh));
    for (const id of [worn.id, stashed.id]) {
      const now = JSON.parse(after[id]) as Item;
      expect({ ...now, mods: now.mods.filter((m) => !m.auto) }, id).toEqual(JSON.parse(before[id]));
    }
    // The load wrote it back with them, sealed: the next load reads them stored and writes nothing.
    const written = localStorage.getItem(KEY)!;
    expect(autoOf((JSON.parse(written) as Save).equippedByClass.paladin!.shield!)).toEqual(autoOf(worn));
    expect(sealState(JSON.parse(written))).toBe('sealed');
    expect(items(loadSave('paladin'))).toEqual(after);
    expect(localStorage.getItem(KEY)).toBe(written);
    // The old save stored again, as a copy kept from before: the same mods again.
    localStorage.setItem(KEY, text);
    expect(items(loadSave('paladin'))).toEqual(after);
    expect(localStorage.getItem(KEY)).toBe(written);
  });

  test("Transfer Save's code carries them, from the old save and from the upgraded one alike", async () => {
    const { worn, oldSave } = stored('softcore');
    const loaded = loadSave('paladin');
    const parsed = (save: Save) => Object.fromEntries(Object.entries(items(save)).map(([id, json]) => [id, JSON.parse(json)]));
    for (const save of [oldSave, loaded]) {
      const read = await readSaveCode(await saveCode(save));
      if (!('save' in read)) throw new Error(read.error);
      expect(autoOf(read.save.equippedByClass.paladin!.shield!)).toEqual(autoOf(worn));
      expect(read.save.leaderboard?.edited).toBeFalsy();
      expect(parsed(read.save)).toEqual(parsed(loaded));
    }
  });

  test("Hardcore's save loads them sealed, its heroes unmarked, written back once as any write", async () => {
    const { worn, text } = stored('hardcore');
    const raw = JSON.parse(text) as Save & { gen?: number };
    expect(sealState(JSON.parse(text))).toBe('sealed');
    page('hardcore');
    await openGraves(20);
    const loaded = loadSave('paladin') as Save & { gen?: number };
    expect(loaded.mode).toBe('hc');
    expect(autoOf(loaded.equippedByClass.paladin!.shield!)).toEqual(autoOf(worn));
    // Written back as every Hardcore write is: sealed under its key, its generation raised by that write alone.
    const written = localStorage.getItem(HC_KEY)!;
    expect(sealState(JSON.parse(written))).toBe('sealed');
    expect((JSON.parse(written) as { gen: number }).gen).toBe(raw.gen! + 1);
    expect(heroOf(loaded, 'paladin')?.unranked).toBeUndefined();
    expect(heroOf(loaded, 'paladin')?.kept).toBeDefined();
    // The next page reads it as written: nothing more written, no hero marked edited or restored.
    page('hardcore');
    await openGraves(20);
    const again = loadSave('paladin');
    expect(localStorage.getItem(HC_KEY)).toBe(written);
    expect(autoOf(again.equippedByClass.paladin!.shield!)).toEqual(autoOf(worn));
    expect(heroOf(again, 'paladin')?.unranked).toBeUndefined();
  });
});
