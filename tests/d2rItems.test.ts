// HOR-9458. D2R's other new drops: those that need nothing of the Warlock's drop on either install from the repo's rows
// (tools/d2r-items.ts), as D2R's runewords do; the stats they carry play; the Sunder Charms break immunities as D2R
// 2.5's do (combat.ts sundered); the uniques with his skills stay his, and a save holding one is held on a game without
// him (warlockSave.ts), where a save with a shared one is not.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { D2R_UNIQUES } from '../src/game/classes/warlockItems.ts';
import { D2R_SET_ITEMS, D2R_SHARED_UNIQUES, SUNDER_CHARMS } from '../src/game/d2rItems.ts';
import { canHurt, isImmune, resistance } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { applyGear, describeItem, gearTotals, makeSetItem, makeUnique, uniqueList, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import { hasWarlock } from '../src/game/warlockSave.ts';
import type { Enemy } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';
import { UNIQUES as CLASSIC_UNIQUES } from '../tools/item-codes.ts';
import { D2R_ITEM_PROPERTIES, D2R_ITEM_SKILLS, D2R_ITEM_STATS, D2R_SET_ITEM_ROWS, D2R_SET_ROWS, D2R_UNIQUE_ROWS } from '../tools/d2r-items.ts';

const REAL = 'public/d2/itemstats.json';
/** The checkout's extraction, where it has the repo's rows: one from before HOR-9458 has none, until Items is extracted again. */
const FRESH = existsSync(REAL) && Object.hasOwn((JSON.parse(readFileSync(REAL, 'utf8')) as ItemStatData).uniques ?? {}, 'Cold Rupture');

afterEach(() => useItemStats(null));

const charm = (mods: Mod[]): Item => ({ id: 'test', base: 'Grand Charm', type: 'charm', rarity: 'unique', name: 'Cold Rupture', level: 75, mods });

/** A monster with its own resistances. */
function resisting(resists: Partial<Record<'cold' | 'fire' | 'physical' | 'magic', number>>): Enemy {
  const e = dummy(80, 0) as unknown as Enemy;
  e.resists = resists;
  return e;
}

describe("D2R's other new items (HOR-9458)", () => {
  test("their names are D2R's own, none a classic unique's or set item's", () => {
    const classic = new Set([...Object.keys(CLASSIC_UNIQUES), ...SET_ITEMS.filter((s) => s.set !== "Bane's Garments").map((s) => s.name)]);
    for (const item of [...D2R_SHARED_UNIQUES, ...D2R_UNIQUES, ...D2R_SET_ITEMS]) expect(classic.has(item.name), item.name).toBe(false);
  });

  test("the shared ones are every game's, the Warlock's skill uniques only his game's", () => {
    const names = new Set(uniqueList().map((u) => u.name));
    for (const { name } of D2R_SHARED_UNIQUES) expect(names.has(name), name).toBe(true);
    for (const { name } of D2R_UNIQUES) expect(names.has(name), name).toBe(false);
    expect(SET_ITEMS.filter((s) => s.set === "Bane's Garments").map((s) => s.name)).toEqual(D2R_SET_ITEMS.map((s) => s.name));
    expect(SUNDER_CHARMS).toHaveLength(6);
  });

  test("the repo's rows: one for each shared item, 1.14 lacking their properties, stats and skill alone", () => {
    expect(Object.keys(D2R_UNIQUE_ROWS).sort()).toEqual(D2R_SHARED_UNIQUES.map((u) => u.name).sort());
    expect(Object.keys(D2R_SET_ITEM_ROWS)).toEqual(D2R_SET_ITEMS.map((s) => s.name));
    expect(Object.keys(D2R_SET_ROWS)).toEqual(["Bane's Garments"]);
    const rows = [...Object.values(D2R_UNIQUE_ROWS).map((r) => r.props), ...Object.values(D2R_SET_ITEM_ROWS).flatMap((r) => [r.props, ...r.bonus])].flat();
    const codes = new Set(rows.map(([code]) => code));
    for (const code of Object.keys(D2R_ITEM_PROPERTIES)) expect(codes.has(code), code).toBe(true);
    expect(Object.keys(D2R_ITEM_STATS).sort()).toEqual(Object.values(D2R_ITEM_PROPERTIES).map((p) => p.stat1).sort());
    const named = new Set(rows.map(([, par]) => par));
    for (const { skill } of Object.values(D2R_ITEM_SKILLS)) expect(named.has(skill)).toBe(true);
  });

  test('the stats D2R adds play: magic pierce and mastery, Magic Resist, the six Sunders', () => {
    const mods = statMods([
      { stat: 'passive_mag_pierce', value: 7 },
      { stat: 'passive_mag_mastery', value: 15 },
      { stat: 'magicresist', value: -50 },
      { stat: 'item_pierce_cold_immunity', value: 300 },
      { stat: 'item_pierce_damage_immunity', value: 300 },
    ]);
    expect(mods).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stat: 'magicPierce', value: 7 }),
        expect.objectContaining({ stat: 'magicMastery', value: 15 }),
        expect.objectContaining({ stat: 'magicResist', value: -50 }),
        expect.objectContaining({ stat: 'coldSunder', value: 1 }),
        expect.objectContaining({ stat: 'physicalSunder', value: 1 }),
      ]),
    );
  });

  test("a carried Sunder Charm, its cost to her own resistance and her magic pierce go on the hero, and off again", () => {
    const p = newPlayer('sorceress', {} as HeroView);
    const t = gearTotals({}, [charm([{ stat: 'coldSunder', value: 1 }, { stat: 'coldResist', value: -80 }, { stat: 'magicResist', value: -50 }, { stat: 'magicPierce', value: 5 }])]);
    applyGear(p, t, 1);
    expect(p.sunder?.cold).toBe(1);
    expect(p.resist?.cold).toBe(-80);
    expect(p.resist?.magic).toBe(-50);
    expect(p.pierce?.magic).toBe(5);
    applyGear(p, t, -1);
    expect(p.sunder?.cold).toBe(0);
    expect(p.resist?.magic).toBe(0);
  });

  test('a Sunder breaks its immunity to 95%, and her pierce after lands in full (HOR-9508)', () => {
    const e = resisting({ cold: 120, fire: 120 });
    const world = castWorld('sorceress', [e]);
    expect(resistance(world, e, 'cold')).toBe(120);
    expect(isImmune(world, e, 'cold')).toBe(true);
    world.player.sunder = { cold: 1 };
    expect(resistance(world, e, 'cold')).toBe(95);
    expect(isImmune(world, e, 'cold')).toBe(false);
    // Her -20% to Enemy Cold Resistance: in full after the Sunder, the monster no longer immune (HOR-9508).
    world.player.pierce = { cold: 20 };
    expect(resistance(world, e, 'cold')).toBe(75);
    // Its element alone: fire stays immune.
    expect(resistance(world, e, 'fire')).toBe(120);
    // A monster that isn't immune is as it was.
    const plain = resisting({ cold: 40 });
    expect(resistance(world, plain, 'cold')).toBe(20);
  });

  test('a Sunder never leaves an immune more resistant than it would be without it: a curse that broke it first keeps her full pierce (HOR-9498)', () => {
    // HOR-9498's Amazon: Amplify Damage from her amulet and -95% to Enemy Physical Resistance on a 110% physical immune.
    const e = resisting({ physical: 110, fire: 110 });
    e.lowered = { curse: { by: { physical: 100 }, until: Infinity } };
    const world = castWorld('amazon', [e]);
    world.player.pierce = { physical: 95, fire: 75 };
    // Amplify takes a fifth (110 → 90), and under 100 her -95% lands in full: floored at -100.
    const without = resistance(world, e, 'physical');
    expect(without).toBe(-5);
    world.player.sunder = { physical: 1, fire: 1 };
    // Before HOR-9498 the Sunder's 95 less the curse's 20 and a fifth of her pierce: 56, the charm halving her damage.
    // Now (HOR-9508) Amplify lands in full on the sundered 95, and her pierce after: floored at -100.
    expect(resistance(world, e, 'physical')).toBe(-100);
    expect(resistance(world, e, 'physical')).toBeLessThanOrEqual(without);
    // Fire, with nothing breaking it first: the Sunder's 95 less her full -75%, where 95 without it.
    expect(resistance(world, e, 'fire')).toBe(20);
  });

  test('after a Sunder, Amplify Damage and Decrepify land in full on physical, Conviction at a fifth then her pierce in full (HOR-9508)', () => {
    // The player's Bone Break on a 110% physical immune: the Sunder takes it to 95, then the curse lands in full.
    const e = resisting({ physical: 110, fire: 120 });
    const world = castWorld('necromancer', [e]);
    const amplify = { curse: { by: { physical: 100 }, until: Infinity } };
    const decrepify = { curse: { by: { physical: 50 }, until: Infinity } };
    // Without the charm, nothing changes: a fifth of each on the immune.
    e.lowered = amplify;
    expect(resistance(world, e, 'physical')).toBe(90);
    e.lowered = decrepify;
    expect(resistance(world, e, 'physical')).toBe(100);
    world.player.sunder = { physical: 1, fire: 1 };
    // 95 less Amplify's 100: -5 (was 75). 95 less Decrepify's 50: 45 (was 85).
    e.lowered = amplify;
    expect(resistance(world, e, 'physical')).toBe(-5);
    e.lowered = decrepify;
    expect(resistance(world, e, 'physical')).toBe(45);
    // And her -% to Enemy Physical Resistance after, in full on what's left.
    world.player.pierce = { physical: 30 };
    expect(resistance(world, e, 'physical')).toBe(15);
    // Fire: Conviction's -100 at a fifth (D2R 2.5), 95 → 75, then her -50% in full: 25 (was 65).
    e.lowered = { aura: { by: { fire: 100 }, until: Infinity } };
    world.player.pierce = { fire: 50 };
    expect(resistance(world, e, 'fire')).toBe(25);
    // Without the charm, as D2: 120 less a fifth of Conviction is 100, still immune, and a fifth of her pierce: 90.
    world.player.sunder = {};
    expect(resistance(world, e, 'fire')).toBe(90);
  });

  test("a mercenary's hits take the Sunder of the hero he fights for, and canHurt knows a sundered immune can be hurt", () => {
    const e = resisting({ physical: 110 });
    const world = castWorld('sorceress', [e]);
    const hero = world.player;
    hero.sunder = { physical: 1 };
    const merc = newPlayer('barbarian', {} as HeroView);
    merc.owner = hero;
    world.player = merc;
    expect(resistance(world, e, 'physical')).toBe(95);
    world.player = hero;
    world.dealt = { elements: { physical: [{ lowerResist: 0, pierce: 0 }] }, curse: {}, aura: {} };
    expect(canHurt(world, e)).toBe(true);
    hero.sunder = {};
    expect(canHurt(world, e)).toBe(false);
  });

  test("a save holding a Warlock skill unique is held on a game without him, one holding a shared one isn't", () => {
    expect(hasWarlock({ stash: [{ id: 'x', base: 'Legend Sword', rarity: 'unique', name: 'Dreadfang' }] })).toBe(true);
    expect(hasWarlock({ worn: { amulet: { id: 'x', base: 'Amulet', rarity: 'unique', name: 'Entropy Locket' } } })).toBe(true);
    expect(hasWarlock({ charms: [{ id: 'x', base: 'Grand Charm', rarity: 'unique', name: 'Black Cleft' }] })).toBe(false);
    expect(hasWarlock({ worn: { weapon: { id: 'x', base: 'Kris', rarity: 'set', name: "Bane's Oathmaker" } } })).toBe(false);
    // A hero named after one is the player's own text.
    expect(hasWarlock({ leaderboard: { name: 'Dreadfang' } })).toBe(false);
  });

  test("a classic game's Wraithstep rolls its row alone: the Warlock's tree is his game's (HOR-9495)", () => {
    const row = { level: 67, props: [{ stats: [{ stat: 'dexterity', func: 1 }], min: 10, max: 15 }] };
    useItemStats({ ...ITEM_STATS, uniques: { ...ITEM_STATS.uniques, Wraithstep: row } });
    for (let i = 0; i < 20; i++) {
      const stats = makeUnique({ name: 'Wraithstep', base: 'Mirrored Boots' }, 80, 85).stats!;
      expect(stats.map((s) => s.stat)).toEqual(['dexterity']);
    }
  });
});

describe.skipIf(!FRESH)('with the real tables, extracted since HOR-9458', () => {
  test('each shared item drops with every one of its properties, and every line works but Town Portal', () => {
    const tables = JSON.parse(readFileSync(REAL, 'utf8')) as ItemStatData;
    useItemStats(tables);
    const inert = (item: Item) =>
      describeItem(item)
        .lines.filter((line) => line.inert)
        .map((line) => line.text);
    for (const def of D2R_SHARED_UNIQUES) {
      expect(tables.uniques[def.name]?.props.length, def.name).toBe(D2R_UNIQUE_ROWS[def.name].props.length);
      // Sling's oskill: the game has no town to open a portal to.
      expect([def.name, inert(makeUnique(def, def.lvl, 85))]).toEqual([def.name, def.name === 'Sling' ? ['+1 to Town Portal'] : []]);
    }
    for (const def of D2R_SET_ITEMS) {
      expect(tables.setItems?.[def.name]?.props.length, def.name).toBe(D2R_SET_ITEM_ROWS[def.name].props.length);
      // Its green bonuses read inert until the set is worn, as any set item's: its own and its bonuses' stats each play.
      const item = makeSetItem(def, def.lvl, 30);
      const dead = [...(item.stats ?? []), ...(item.bonus ?? []).flat()].filter((stat) => statMods([stat]).length === 0).map((stat) => stat.stat);
      expect([def.name, dead]).toEqual([def.name, []]);
    }
    const cleft = describeItem(makeUnique(D2R_SHARED_UNIQUES.find((u) => u.name === 'Black Cleft')!, 75, 85)).lines.map((line) => line.text);
    expect(cleft).toContain('Monster Magic Immunity is Sundered');
    expect(cleft.some((text) => /^Magic Resist -\d+%$/.test(text))).toBe(true);
  });
});
