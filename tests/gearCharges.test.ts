// HOR-3570, after HOR-3552's charges that run out for the run: what a run spent was kept only on its world, so Save and
// Exit then CONTINUE started every charge full again; an item's box always read "(n/n Charges)"; and a proc the
// mercenary rolled in the frame he fell stayed queued, to cast when he was revived. Now the saved run keeps the charges
// spent (resume.test.ts holds its checkpoint), the box reads what's left as D2's "(12/30 Charges)", and a fallen
// mercenary's queued procs are dropped.
import { afterEach, describe, expect, test, vi } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { describeItem, type Item } from '../src/game/items.ts';
import { actAs, bringMerc, castMercGear, reviveMerc, updateMerc } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import { chargesLeft, restoreCharges, spentCharges, updateGearSkills } from '../src/game/gearSkills.ts';
import { GEAR_REST, rollProcs } from '../src/game/gearHooks.ts';
import { describeStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import type { World } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';

const DT = 1 / 60;
// Static Field's: one of the skills whose charges run out (gearHooks.ts RESTED, HOR-3711).
const STAT = 'charge:staticField:8';

function play(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    updateGearSkills(world, DT);
  }
}

/** A Barbarian's world with a dummy beside her, in the grid where Static Field looks for monsters. */
function beside() {
  const e = dummy(40, 0);
  const world = castWorld('barbarian', [e]);
  world.grid.insert(e);
  return world;
}

/** Static Field's casts that found something, counted. */
function staticFields() {
  let n = 0;
  vi.spyOn(SKILLS.staticField, 'cast').mockImplementation(() => (n++, true));
  return () => n;
}

const ring = (id: string, charges: number): Item => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: id, level: 1, mods: [{ stat: STAT as never, value: charges }] });

describe('gear charges kept through CONTINUE, shown as left, and a fallen mercenary (HOR-3570)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    useItemStats(null);
  });

  test("a resumed run's spent charges stay spent", () => {
    const count = staticFields();
    const world = beside();
    world.player.gearSkills = { [STAT]: 3 };
    play(world, 2 * GEAR_REST - 0.5);
    expect(count()).toBe(2);
    const kept = JSON.parse(JSON.stringify(spentCharges(world)));
    expect(kept).toEqual({ [STAT]: 2 });
    // CONTINUE: a new world, the saved run's spent charges put back.
    const resumed = beside();
    resumed.player.gearSkills = { [STAT]: 3 };
    restoreCharges(resumed, kept);
    play(resumed, 60);
    expect(count()).toBe(3);
    // A run with none spent keeps none.
    expect(spentCharges(castWorld('barbarian', []))).toEqual({});
  });

  test("the box reads the charges left: the worn gear's first, in its order, and the rest's after", () => {
    const world = castWorld('barbarian', []);
    restoreCharges(world, { [STAT]: 14 });
    const [first, second, carried] = [ring('a', 10), ring('b', 30), ring('c', 30)];
    const worn = [first, second];
    expect(chargesLeft(world, first, worn, STAT, 10)).toBe(0);
    expect(chargesLeft(world, second, worn, STAT, 30)).toBe(26);
    // Not worn, it has what the worn gear didn't cover: none spent past them, all of it.
    expect(chargesLeft(world, carried, worn, STAT, 30)).toBe(30);
    expect(chargesLeft(world, carried, [], STAT, 30)).toBe(16);
    expect(chargesLeft(world, first, worn, 'charge:venom:3', 10)).toBe(10);
    // Its line, a magic item's (items.ts statText), in English and Korean.
    const line = describeItem(second, 'barbarian', 1, undefined, {}, (stat, charges) => chargesLeft(world, second, worn, stat, charges)).lines.at(-1)!.text;
    expect(line).toBe('Level 8 Static Field (26/30 Charges)');
    expect(describeItem(second, 'barbarian').lines.at(-1)!.text).toBe('Level 8 Static Field (30/30 Charges)');
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate(line)).toBe('레벨 8 전자기장 (26/30 충전)');
  });

  test("a skill's charges that no longer run out (HOR-3711) come back full from a run saved before, and stay so", () => {
    const world = beside();
    restoreCharges(world, { 'charge:frostNova:8': 14, [STAT]: 2 });
    expect(spentCharges(world)).toEqual({ [STAT]: 2 });
    const nova: Item = { ...ring('n', 30), mods: [{ stat: 'charge:frostNova:8' as never, value: 30 }] };
    expect(chargesLeft(world, nova, [nova], 'charge:frostNova:8', 30)).toBe(30);
    world.player.gearSkills = { 'charge:frostNova:8': 30 };
    play(world, 30);
    expect(spentCharges(world)).toEqual({ [STAT]: 2 });
  });

  test("a unique's charge line, from D2's stats, reads what's left", () => {
    const STATIC_FIELD = 42;
    const tables: ItemStatData = {
      ...ITEM_STATS,
      stats: { ...ITEM_STATS.stats, item_charged_skill: { priority: 1, func: 24, val: 0, pos: '(%d/%d Charges)', neg: '', str2: '' } },
      skills: { ...ITEM_STATS.skills, [STATIC_FIELD]: { name: 'Static Field', skill: 'Static Field', cls: 'sor', reqlevel: 6, maxlvl: 20 } },
      strings: { ...ITEM_STATS.strings, strchrlvl: 'Level' },
    };
    useItemStats(tables);
    const stats = [{ stat: 'item_charged_skill', value: 30, param: STATIC_FIELD, level: 8 }];
    const asked: string[] = [];
    const [line] = describeStats(stats, 60, undefined, (stat, charges) => (asked.push(stat), charges - 18));
    expect(asked).toEqual([STAT]);
    expect(line.text).toBe('Level 8 Static Field (12/30 Charges)');
    expect(describeStats(stats, 60)[0].text).toBe('Level 8 Static Field (30/30 Charges)');
  });

  test('a proc the mercenary rolled as he fell is dropped, not cast when he is revived', () => {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    const world = castWorld('sorceress', [], hero);
    const weapon: Item = { id: 'w', base: 'Phase Blade', type: 'weapon', rarity: 'magic', name: 'w', level: 1, mods: [{ stat: 'proc:struck:staticField:8' as never, value: 100 }] };
    const merc = bringMerc(world, { type: 'barbarian', name: 0, worn: { weapon }, onDeath: () => {} })!;
    const count = staticFields();
    updateMerc(world, DT);
    expect(merc.body.standing).toBe(true);
    // The hit that rolls his proc takes him to none: he falls on his next frame, before the gear's procs are cast.
    actAs(world, merc.player, () => rollProcs(world, 'struck'));
    merc.player.life = 0;
    updateMerc(world, DT);
    expect(merc.dead).toBe(true);
    castMercGear(world);
    // Resurrected, he stands again and casts nothing of before.
    expect(reviveMerc(world)).toBe(true);
    updateMerc(world, DT);
    expect(merc.body.standing).toBe(true);
    castMercGear(world);
    expect(count()).toBe(0);
  });
});
