// HOR-3552: gear's procs and charges were a second build. A proc rolled again 0.35 s after it cast, so Stormlash's
// Static Field went off three times a second on a fast weapon, and charges never ran out: Blood Raven's Charge raised
// its Revives all run. Then each proc rested 5 s after it cast, a charge cast at most every 5 s, and an item's charges
// ran out for the run, refilled the next (a new run is a new world). HOR-3711 kept that only on the skills whose power
// isn't the hero's own (gearHooks.ts RESTED): every other proc rests 0.35 s again and its charges never run out, cast
// on the skill's own cooldown, which Faster Cast Rate shortens. And a gear skill's level stops at the skill's maximum.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
// castWorld first: it loads skills.ts as the game does, before the class modules.
import { castWorld, dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { describeItem, type Item, type Mod } from '../src/game/items.ts';
import { actAs, bringMerc, castMercGear, updateMerc } from '../src/game/merc.ts';
import { takeHit } from '../src/game/combat.ts';
import { newPlayer } from '../src/game/player.ts';
import { runTimers } from '../src/game/effects.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { GEAR_REST, PROC_REST, RESTED, gameLevel, gearLevel, rollProcs } from '../src/game/gearHooks.ts';
import { describeStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import type { World } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const DT = 1 / 60;

/** Plays the gear's skills for `seconds`, rolling its procs every frame as if each frame's blow landed. */
function play(world: World, seconds: number, o: { strike?: boolean } = {}) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    if (o.strike) rollProcs(world, 'hit');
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

/** A skill's casts that found something to hit, counted. Static Field is RESTED; Frost Nova isn't. */
function casts(id: 'staticField' | 'frostNova') {
  const cast = SKILLS[id].cast;
  let n = 0;
  vi.spyOn(SKILLS[id], 'cast').mockImplementation((world, level) => {
    const fired = cast(world, level);
    if (fired) n++;
    return fired;
  });
  return () => n;
}

describe("gear's procs and charges rest and run out (gearSkills.ts, HOR-3552)", () => {
  // His blows land on rolls (HOR-3659): his to-hit, and Bash's knockback, which now and then pushed the dummy past his
  // leash from the hero, where he left it to come back to her, so his second proc, due at 5.35 s, never came in the
  // fight's 6 s (one run in four). From a seed, the same blows land each run: this one's second at 5.87 s.
  beforeEach(() => seedRandom(2));
  afterEach(() => {
    vi.restoreAllMocks();
    useItemStats(null);
  });

  test('the skills that rest are the ones whose power is not her own (HOR-3711)', () => {
    expect([...RESTED].sort()).toEqual(['corpseExplosion', 'ironGolem', 'ironMaiden', 'revive', 'spiritOfBarbs', 'staticField']);
    for (const id of RESTED) expect(Object.hasOwn(SKILLS, id)).toBe(true);
  });

  test(`a RESTED proc that always rolls casts once every ${GEAR_REST} s, however often the hero strikes`, () => {
    const world = beside();
    world.player.gearSkills = { 'proc:hit:staticField:8': 100 };
    const count = casts('staticField');
    play(world, 4 * GEAR_REST - 0.5, { strike: true });
    expect(count()).toBe(4);
  });

  test(`any other proc rests ${PROC_REST} s, as before HOR-3552`, () => {
    const world = beside();
    world.player.gearSkills = { 'proc:hit:frostNova:8': 100 };
    const count = casts('frostNova');
    play(world, 4 * GEAR_REST - 0.5, { strike: true });
    // A cast every 0.35 s, a frame more where the rest ends between two.
    expect(count()).toBeGreaterThanOrEqual(Math.floor((4 * GEAR_REST - 0.5) / (PROC_REST + DT)));
    expect(count()).toBeLessThanOrEqual(Math.ceil((4 * GEAR_REST - 0.5) / PROC_REST));
  });

  test("any other charge casts on its skill's cooldown, Faster Cast Rate shortening it, and never runs out", () => {
    const count = casts('frostNova');
    const world = beside();
    world.player.gearSkills = { 'charge:frostNova:8': 3 };
    const cooldown = SKILLS.frostNova.cooldown(gearLevel(8, SKILLS.frostNova.maxLevel));
    play(world, 60);
    // A cast each cooldown, a frame more where it ends between two.
    expect(count()).toBeGreaterThanOrEqual(Math.floor(60 / (cooldown + DT)));
    expect(count()).toBeLessThanOrEqual(Math.ceil(60 / cooldown));
    const slow = count();
    const quick = beside();
    quick.player.gearSkills = { 'charge:frostNova:8': 3 };
    quick.player.castSpeed = 0.5;
    play(quick, 60);
    expect(count() - slow).toBeGreaterThan(1.8 * slow);
  });

  test(`a RESTED charge casts at most every ${GEAR_REST} s and runs out for the run; a new run starts it full`, () => {
    const count = casts('staticField');
    const world = beside();
    world.player.gearSkills = { 'charge:staticField:8': 3 };
    play(world, 2 * GEAR_REST - 0.5);
    expect(count()).toBe(2);
    play(world, 60);
    expect(count()).toBe(3);
    // Gear swapped off and on keeps what it spent.
    world.player.gearSkills = { ...world.player.gearSkills };
    play(world, 10);
    expect(count()).toBe(3);
    const next = beside();
    next.player.gearSkills = { 'charge:staticField:8': 3 };
    play(next, 1);
    expect(count()).toBe(4);
  });

  test('a charge with nothing to cast at spends none', () => {
    const count = casts('staticField');
    const world = castWorld('barbarian', []);
    world.player.gearSkills = { 'charge:staticField:8': 1 };
    play(world, 30);
    expect(count()).toBe(0);
    const e = dummy(40, 0);
    world.enemies.push(e);
    world.grid.insert(e);
    play(world, 1);
    expect(count()).toBe(1);
  });

  /**
   * A Barbarian mercenary wearing a weapon with `mods`, by a Sorceress who wears a gear skill (her queue is cast each
   * frame); `id` is the skill whose casts are counted.
   */
  function mercWith(mods: Mod[], id: 'staticField' | 'frostNova' = 'staticField') {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 60;
    hero.gearSkills = { 'aura:might:1': 1 };
    const world = castWorld('sorceress', [], hero);
    const weapon: Item = { id: 'w', base: 'Phase Blade', type: 'weapon', rarity: 'magic', name: 'w', level: 1, mods };
    const merc = bringMerc(world, { type: 'barbarian', name: 0, worn: { weapon }, onDeath: () => {} })!;
    // Every cast of it that goes off, and who cast it: the meter counts what's cast as him his (damageMeter.ts).
    const by: string[] = [];
    vi.spyOn(SKILLS[id], 'cast').mockImplementation((w) => (by.push(w.player === merc.player ? 'merc' : 'hero'), true));
    return { world, hero, merc, by };
  }

  /** The game's frame as Game.ts runs it: his, then the gear's, hers and his. */
  function frame(world: World) {
    updateMerc(world, DT);
    world.time += DT;
    runTimers(world);
    updateGearSkills(world, DT);
    castMercGear(world);
  }

  test(`the mercenary's procs cast from him as his, on his own ${GEAR_REST} s rest; his charges cast nothing`, () => {
    const { world, merc, by } = mercWith([
      { stat: 'proc:hit:staticField:8', value: 100 },
      { stat: 'charge:staticField:8', value: 3 },
    ]);
    // His blows landing every frame, as a fast one's would.
    for (let t = 0; t < 4 * GEAR_REST - 0.5; t += DT) {
      frame(world);
      actAs(world, merc.player, () => rollProcs(world, 'hit'));
    }
    castMercGear(world);
    expect(by).toEqual(['merc', 'merc', 'merc', 'merc']);
  });

  test(`his proc of a skill not RESTED rests ${PROC_REST} s, as hers does`, () => {
    const { world, merc, by } = mercWith([{ stat: 'proc:hit:frostNova:8', value: 100 }], 'frostNova');
    for (let t = 0; t < 2; t += DT) {
      frame(world);
      actAs(world, merc.player, () => rollProcs(world, 'hit'));
    }
    castMercGear(world);
    expect(by.length).toBeGreaterThanOrEqual(5);
    expect(new Set(by)).toEqual(new Set(['merc']));
  });

  test('his blows landing roll his procs, in a fight of his own', () => {
    const { world, merc, by } = mercWith([{ stat: 'proc:hit:staticField:8', value: 100 }]);
    const e = dummy(merc.player.x + 30, merc.player.y);
    world.enemies.push(e);
    world.grid.insert(e);
    for (let t = 0; t < 6; t += DT) frame(world);
    expect(e.life).toBeLessThan(e.maxLife);
    expect(by).toEqual(['merc', 'merc']);
  });

  test('a hit he takes rolls his procs when struck', () => {
    const { world, merc, by } = mercWith([{ stat: 'proc:struck:staticField:8', value: 100 }]);
    frame(world);
    actAs(world, merc.player, () => takeHit(world, 10));
    castMercGear(world);
    expect(by).toEqual(['merc']);
  });

  test('a RESTED proc says its cooldown, in Korean too, one on death too (HOR-180); any other does not', () => {
    const [STATIC_FIELD, FROST_NOVA] = [42, 44];
    const tables: ItemStatData = {
      ...ITEM_STATS,
      stats: {
        ...ITEM_STATS.stats,
        item_skillonhit: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s on striking', neg: '', str2: '' },
        item_skillondeath: { priority: 160, func: 15, val: 0, pos: '%d%% Chance to cast level %d %s when you Die', neg: '', str2: '' },
      },
      skills: {
        ...ITEM_STATS.skills,
        [STATIC_FIELD]: { name: 'Static Field', skill: 'Static Field', cls: 'sor', reqlevel: 6, maxlvl: 20 },
        [FROST_NOVA]: { name: 'Frost Nova', skill: 'Frost Nova', cls: 'sor', reqlevel: 6, maxlvl: 20 },
      },
    };
    useItemStats(tables);
    const [rested, onHit, onDeath] = describeStats(
      [
        { stat: 'item_skillonhit', value: 15, param: STATIC_FIELD, level: 10 },
        { stat: 'item_skillonhit', value: 10, param: FROST_NOVA, level: 8 },
        { stat: 'item_skillondeath', value: 10, param: STATIC_FIELD, level: 8 },
      ],
      60,
    ).map((l) => l.text);
    expect(rested).toBe(`15% Chance to cast level 10 Static Field on striking (${GEAR_REST}s cooldown)`);
    expect(onHit).toBe('10% Chance to cast level 8 Frost Nova on striking');
    expect(onDeath).toBe(`10% Chance to cast level 8 Static Field when you Die (${GEAR_REST}s cooldown)`);
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate(rested)).toBe(`적중 시 15% 확률로 10레벨 전자기장 시전 (재사용 대기시간 ${GEAR_REST}초)`);
    // A magic item's line (items.ts statText) the same.
    const item = (stat: string): Item => ({ id: 'w', base: 'Phase Blade', type: 'weapon', rarity: 'magic', name: 'w', level: 1, mods: [{ stat: stat as never, value: 10 }] });
    expect(describeItem(item('proc:hit:staticField:10'), 'barbarian').lines.at(-1)!.text).toBe(`10% Chance to cast level 10 Static Field on striking (${GEAR_REST}s cooldown)`);
    expect(describeItem(item('proc:hit:frostNova:8'), 'barbarian').lines.at(-1)!.text).toBe('10% Chance to cast level 8 Frost Nova on striking');
  });

  test("a gear skill casts at no more than its maximum level (HOR-3711): Marrowwalk's level 33 Bone Prison at 8 of 8", () => {
    expect(gearLevel(33, 8)).toBe(8);
    expect(gearLevel(10, 8)).toBe(4);
    // A hireling's skills keep D2's share past 20 (merc.ts).
    expect(gameLevel(33, 8)).toBe(13);
    const levels: number[] = [];
    vi.spyOn(SKILLS.bonePrison, 'cast').mockImplementation((_, level) => (levels.push(level), true));
    const world = beside();
    world.player.gearSkills = { 'proc:hit:bonePrison:33': 100, 'charge:bonePrison:33': 10 };
    play(world, 1, { strike: true });
    expect(levels.length).toBeGreaterThanOrEqual(2);
    expect(new Set(levels)).toEqual(new Set([SKILLS.bonePrison.maxLevel]));
  });
});
