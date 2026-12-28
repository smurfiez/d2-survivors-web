// HOR-6161: Wisp Projector's Heart of Wolverine on a hero of another class gave her blows its +% damage, but none to her
// summons. In D2 1.14 the Wolverine Aura reaches allied monsters, her minions included (skills.txt aurafilter 65795, as
// Might's 73731), so a Necromancer's skeletons hit that much harder with the ring on. Physical blows only: its
// damagepercent is Enhanced Damage, which a skeletal mage's elemental bolt doesn't take.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { drawFrom } from './random.ts';
import { gearSpiritBoon } from '../src/game/classes/druid.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { dealAs, damageEnemy } from '../src/game/combat.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { minionsOf, spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import { strike, strikeStats } from '../src/game/strikes.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';
import { build, castFor, castWorld, dummy } from './castWorld.ts';

void SKILLS;
const DT = 1 / 60;
const HEART_5 = gearSpiritBoon('heartOfWolverine', 5).damage;

const HEART = { 'charge:heartOfWolverine:5': 13 };

/** A hero of `cls` wearing `gear`, his gear's spirits raised, and one summon (`def` over a plain melee one) beside a monster. */
function hero(cls: ClassName, gear: Record<string, number> | undefined, def: Partial<MinionDef> = {}) {
  const target = dummy(30, 0);
  const world = castWorld(cls, [target]);
  world.player.gearSkills = gear && { ...gear };
  castFor(world, build({}), 1, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  spawnMinion(world, { group: 'test', anims: null, life: 1000, speed: 0, radius: 10, damage: 100, attackRate: 1, reach: 40, ...def }, 10, 0);
  return { world, target };
}

const necro = (gear: Record<string, number> | undefined, element?: 'fire') => hero('necromancer', gear, { element });

/** What `target` takes from the summons over `seconds`, with and without `gear`, as a ratio. */
function ratio(cls: ClassName, def: Partial<MinionDef> = {}, gear: Record<string, number> = HEART, seconds = 3) {
  const bare = hero(cls, undefined, def);
  const worn = hero(cls, gear, def);
  const without = dealt(bare.world, bare.target, seconds);
  expect(without).toBeGreaterThan(0);
  return dealt(worn.world, worn.target, seconds) / without;
}

/** What `target` takes from the summons over `seconds`. */
function dealt(world: World, target: ReturnType<typeof dummy>, seconds: number) {
  const before = target.hits.length;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateMinions(world, DT);
    world.time += DT;
  }
  return target.hits.slice(before).reduce((a, b) => a + b, 0);
}

describe("gear's Heart of Wolverine reaches the summons of a hero of any class (HOR-6161)", () => {
  test("a Necromancer's summon's physical blow rises by the ring's +% damage", () => {
    const bare = necro(undefined);
    const worn = necro(HEART);
    expect(minionsOf(worn.world)).toHaveLength(1);
    const without = dealt(bare.world, bare.target, 3);
    const withRing = dealt(worn.world, worn.target, 3);
    expect(without).toBeGreaterThan(0);
    expect(HEART_5).toBeGreaterThan(0.4);
    expect(withRing / without).toBeCloseTo(1 + HEART_5, 6);
  });

  test("an elemental summon's blow takes none of it", () => {
    const bare = necro(undefined, 'fire');
    const worn = necro(HEART, 'fire');
    const without = dealt(bare.world, bare.target, 3);
    expect(without).toBeGreaterThan(0);
    expect(dealt(worn.world, worn.target, 3)).toBeCloseTo(without, 6);
  });

  test("a Druid's summon that isn't his beast takes it too, every class's alike", () => {
    expect(ratio('druid')).toBeCloseTo(1 + HEART_5, 6);
    expect(ratio('paladin')).toBeCloseTo(1 + HEART_5, 6);
  });

  test("a beast whose damage holds it already (druid.ts beastHit) takes none again", () => {
    expect(ratio('necromancer', { wolverine: true })).toBeCloseTo(1, 6);
  });

  test("a physical summon's blow with a fire half: the physical half rises, the fire half not", () => {
    const strike: MinionDef['strike'] = (w, _m, t) => {
      damageEnemy(w, t, 60);
      dealAs(w, 'fire', () => damageEnemy(w, t, 40));
    };
    expect(ratio('necromancer', { strike })).toBeCloseTo((60 * (1 + HEART_5) + 40) / 100, 6);
  });

  test("a gear-raised wolf (Wolfhowl's Dire Wolf) takes the ring's once, a Druid's and a Necromancer's alike", () => {
    const wolf = { 'charge:summonFenris:15': 15 };
    for (const cls of ['druid', 'necromancer'] as const) {
      expect(raisedDealt(cls, { ...wolf, ...HEART }) / raisedDealt(cls, wolf), cls).toBeCloseTo(1 + HEART_5, 6);
    }
  });

  test("a blow through strike() (the Shadow Warrior's) takes it before Crushing Blow's share, which it doesn't raise", () => {
    drawFrom(Math.random).mockReturnValue(0.5);
    const strikes: Partial<MinionDef> = { strike: (w, m, t) => strike(w, t, m.damage) };
    const firstHit = (gear: Record<string, number> | undefined, crush: boolean) => {
      const { world, target } = hero('necromancer', gear, strikes);
      strikeStats(world.player).crushingBlow = crush ? 1 : 0;
      dealt(world, target, 1.5);
      return target.hits[0];
    };
    const [plain, lifted] = [firstHit(undefined, false), firstHit(HEART, false)];
    const crush = firstHit(undefined, true) - plain;
    expect(crush).toBeGreaterThan(0);
    expect(lifted / plain).toBeCloseTo(1 + HEART_5, 6);
    expect((firstHit(HEART, true) - lifted) / crush).toBeCloseTo(1, 9);
  });
});

/**
 * What the summons a hero of `cls`'s gear raises deal a monster over 4 s, once 20 s of casting wearing `gear` has
 * raised them: their hits on it, measured, the ring's share wherever the game puts it.
 */
function raisedDealt(cls: ClassName, gear: Record<string, number>) {
  const learned = build({});
  drawFrom(Math.random).mockReturnValue(0.5);
  const target = dummy(40, 0);
  const world = castWorld(cls, [target]);
  world.player.gearSkills = { ...gear };
  castFor(world, learned, 20, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  const before = target.hits.length;
  castFor(world, learned, 4, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  const total = target.hits.slice(before).reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThan(0);
  return total;
}

afterEach(() => vi.restoreAllMocks());
