// HOR-7670: D2R's sixteen runewords, 2.4's and 2.6's, whose rows the repo carries (tools/d2r-runewords.ts) for either
// install alike. What they need beyond their properties: Mania's Burst of Speed on striking (gearHooks.ts GEAR_PASSIVES),
// Mosaic's chance for finishing moves to keep their charges (classes/assassin.ts keepsCharges) and Metamorphosis's
// two marks (gearHooks.ts MARKS).
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { GEAR_PASSIVES, MARK_SECONDS } from '../src/game/gearHooks.ts';
import { temperedItem } from '../src/game/forge.ts';
import { baseCap, describeItem, makeRuneword, runewordBaseNames, type Item } from '../src/game/items.ts';
import { statMods, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { D2R_RUNEWORD_NAMES, RUNEWORDS } from '../src/game/runewordList.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';
import { D2R_PROPERTIES, D2R_RUNEWORD_ROWS, D2R_SKILLS, D2R_STATS } from '../tools/d2r-runewords.ts';
import { ITEM_STATS } from './fixtures.ts';

const DT = 1 / 60;
const REAL = 'public/d2/itemstats.json';
/** The checkout's extraction, where it has D2R's rows: one from before HOR-7670 has none, until Items is extracted again. */
const FRESH = existsSync(REAL) && Object.hasOwn((JSON.parse(readFileSync(REAL, 'utf8')) as ItemStatData).runewords ?? {}, 'Mosaic');

afterEach(() => useItemStats(null));

/** Plays `skill` at level 5 for `seconds` beside a dummy, the gear's skills and passives as the run runs them. */
function swing(cls: ClassName, skills: Partial<Record<SkillId, number>>, gear: Record<string, number>, seconds = 4, keep = 0) {
  const target = dummy(40, 0);
  const world = castWorld(cls, [target]);
  world.player.gearSkills = gear;
  if (keep) world.player.chargeKeep = keep;
  castFor(world, build(skills), seconds, (w) => {
    // Never knocked out of reach: Tiger Strike's release knocks back what it strikes.
    [target.x, target.y] = [40, 0];
    updateGearSkills(w, DT);
    syncPassives(w.player, {});
  });
  return { world, dealt: target.hits.reduce((a, b) => a + b, 0), blows: target.hits.length };
}

/** Moves the world's clock on without a blow, the gear's skills running. */
function wait(world: World, seconds: number) {
  world.time += seconds;
  updateGearSkills(world, DT);
}

describe("the repo's rows", () => {
  test('one for each of the sixteen, 1.14d lacking their property, stat and skills alone', () => {
    expect(Object.keys(D2R_RUNEWORD_ROWS).sort()).toEqual([...D2R_RUNEWORD_NAMES].sort());
    const codes = new Set(Object.values(D2R_RUNEWORD_ROWS).flatMap(({ props }) => props.map(([code]) => code)));
    expect(Object.keys(D2R_PROPERTIES).every((code) => codes.has(code))).toBe(true);
    expect(Object.keys(D2R_STATS)).toEqual([D2R_PROPERTIES['charge-noconsume'].stat1]);
    const named = new Set(Object.values(D2R_RUNEWORD_ROWS).flatMap(({ props }) => props.map(([, par]) => par)));
    for (const { skill } of Object.values(D2R_SKILLS)) expect(named.has(skill)).toBe(true);
  });

  test("Hustle's two rows are D2R 3.4's two names, on the same runes", () => {
    const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
    expect(def('Hysteria').runes).toEqual(def('Mania').runes);
    expect([D2R_RUNEWORD_ROWS.Hysteria.key, D2R_RUNEWORD_ROWS.Mania.key]).toEqual(['Runeword171', 'Runeword172']);
  });
});

describe.skipIf(!FRESH)('with the real tables, extracted since HOR-7670', () => {
  test('each of the sixteen drops with every one of its properties, and every line works but stamina', () => {
    const tables = JSON.parse(readFileSync(REAL, 'utf8')) as ItemStatData;
    useItemStats(tables);
    for (const name of D2R_RUNEWORD_NAMES) {
      expect(tables.runewords?.[name]?.props.length, name).toBe(D2R_RUNEWORD_ROWS[name].props.length);
      const def = RUNEWORDS.find((d) => d.name === name)!;
      const base = runewordBaseNames(name, 99, baseCap(99))[0];
      const grey = describeItem(makeRuneword(def, base, false, 30, 99))
        .lines.filter((line) => line.inert)
        .map((line) => line.text)
        .filter((text) => !/Stamina/.test(text));
      expect([name, grey]).toEqual([name, []]);
    }
  });
});

describe("Mania's Burst of Speed on striking", () => {
  test('gives any class Burst of Speed at the proc\'s level for D2\'s length, as Fade from gear', () => {
    expect(GEAR_PASSIVES.quickness(1)).toBe(GEAR_PASSIVES.fade(1));
    const { world } = swing('barbarian', { bash: 5 }, { 'proc:hit:quickness:1': 100 }, 2);
    expect(world.player.gearPassives?.quickness).toBeGreaterThan(0);
  });
});

describe("Mosaic's chance for finishing moves to keep their charges", () => {
  test('is a mod of its own, on the hero as the gear sums it', () => {
    useItemStats(ITEM_STATS);
    const mods = statMods([{ stat: 'item_charge_noconsume', value: 50 }]);
    expect(mods).toEqual([{ stat: 'chargeKeep', value: 50 }]);
  });

  test("an Assassin whose releases keep their charges lets them go blow after blow: Tiger Strike deals more", () => {
    const spend = swing('assassin', { tigerStrike: 5 }, {}, 6);
    const keep = swing('assassin', { tigerStrike: 5 }, {}, 6, 100);
    expect(keep.blows).toBeGreaterThan(4);
    expect(keep.dealt).toBeGreaterThan(spend.dealt * 1.3);
  });
});

describe("Metamorphosis's marks", () => {
  const MARKS = { 'proc:hit:markOfTheWolf:1': 100, 'proc:hit:markOfTheBear:1': 100 };

  test("a Druid striking as the wolf takes the wolf's mark, +40% life and Attack Rating, for 180 s; not the bear's", () => {
    const bare = swing('druid', { wearwolf: 5 }, {}, 2).world.player;
    const { world } = swing('druid', { wearwolf: 5 }, MARKS, 2);
    expect(world.player.lifePercent ?? 0).toBe((bare.lifePercent ?? 0) + 40);
    expect(world.player.maxLife).toBeGreaterThan(bare.maxLife);
    expect(world.player.damageReduced).toBe(bare.damageReduced);
    wait(world, MARK_SECONDS + 1);
    expect(world.player.lifePercent ?? 0).toBe(bare.lifePercent ?? 0);
  });

  test("as the bear, the bear's: Increased Attack Speed and Damage Reduced", () => {
    const bare = swing('druid', { wearbear: 5 }, {}, 2).world.player;
    const { world } = swing('druid', { wearbear: 5 }, MARKS, 2);
    expect(world.player.lifePercent ?? 0).toBe(bare.lifePercent ?? 0);
    expect(world.player.damageReduced).toBeGreaterThan(bare.damageReduced ?? 0);
  });

  test('a hero with no form takes neither', () => {
    const bare = swing('barbarian', { bash: 5 }, {}, 2).world.player;
    const { world } = swing('barbarian', { bash: 5 }, MARKS, 2);
    expect([world.player.lifePercent ?? 0, world.player.damageReduced]).toEqual([bare.lifePercent ?? 0, bare.damageReduced]);
  });

  // HOR-8992: a temper on a mark's line raised its level, which did nothing, so a tempered mark was the plain one.
  test("a temper at Charsi's Forge raises the mark's line a level, and each level adds 40% of the mark's stats", () => {
    useItemStats({ ...ITEM_STATS, skills: { ...ITEM_STATS.skills, ...D2R_SKILLS } });
    const helm: Item = {
      id: 'meta',
      base: 'Bone Helm',
      type: 'head',
      rarity: 'runeword',
      name: 'Metamorphosis',
      level: 67,
      mods: [],
      stats: [{ stat: 'item_skillonhit', value: 100, param: 371, level: 1 }],
      forge: { t: { s0: 2 } },
    };
    expect(temperedItem(helm).mods).toEqual([{ stat: 'proc:hit:markOfTheBear:3', value: 100 }]);
    const bare = swing('druid', { wearbear: 5 }, {}, 2).world.player;
    const plain = swing('druid', { wearbear: 5 }, { 'proc:hit:markOfTheBear:1': 100 }, 2).world.player;
    const tempered = swing('druid', { wearbear: 5 }, { 'proc:hit:markOfTheBear:3': 100 }, 2).world.player;
    expect([(plain.ias ?? 0) - (bare.ias ?? 0), (plain.damageReduced ?? 0) - (bare.damageReduced ?? 0)]).toEqual([25, 20]);
    expect([(tempered.ias ?? 0) - (bare.ias ?? 0), (tempered.damageReduced ?? 0) - (bare.damageReduced ?? 0)]).toEqual([25 + 2 * 10, 20 + 2 * 8]);
    const wolf = swing('druid', { wearwolf: 5 }, { 'proc:hit:markOfTheWolf:2': 100 }, 2).world.player;
    expect(wolf.lifePercent ?? 0).toBe(40 + 16);
  });

  test('struck at another level, the mark takes that level alone, and runs out leaving nothing behind', () => {
    const bare = swing('druid', { wearbear: 5 }, {}, 2).world.player;
    const { world } = swing('druid', { wearbear: 5 }, { 'proc:hit:markOfTheBear:3': 100 }, 2);
    world.player.gearSkills = { 'proc:hit:markOfTheBear:1': 100 };
    castFor(world, build({ wearbear: 5 }), 2, (w) => {
      [w.enemies[0].x, w.enemies[0].y] = [40, 0];
      updateGearSkills(w, DT);
      syncPassives(w.player, {});
    });
    expect((world.player.ias ?? 0) - (bare.ias ?? 0)).toBe(25);
    world.player.gearSkills = {};
    wait(world, MARK_SECONDS + 1);
    expect([world.player.ias ?? 0, world.player.damageReduced ?? 0]).toEqual([bare.ias ?? 0, bare.damageReduced ?? 0]);
  });

  test('worn by nothing, a mark still runs out on its own clock', () => {
    const { world } = swing('druid', { wearwolf: 5 }, MARKS, 2);
    world.player.gearSkills = {};
    wait(world, MARK_SECONDS + 1);
    expect(world.player.lifePercent ?? 0).toBe(0);
  });
});
