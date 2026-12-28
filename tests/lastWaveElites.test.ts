// HOR-9420 (a Necromancer at about Terror 1200, two threads 12-13 Dec): after a tier's ninth wave the elites didn't come
// to him, so he walked over to kill them by hand. His own steering curses held them off: Dim Vision's blinded mill
// about where they were cursed (HOR-8995), Terror's run, Confuse's wander. The owner, 14 Dec, chose (a): "Yes, (a) for
// both". In a tier's last wave the steering effects don't hold or scatter a champion or a unique: it walks up to the hero
// as ever, and the curse keeps its other effects. Every source of those effects that reaches an elite follows the rule:
// the Necromancer's Terror, Dim Vision and Confuse, the Barbarian's Howl (and Grim Ward, the same flight) and the
// Assassin's Cloak of Shadows, from his own kit or an item's. Gear's Hit Blinds Target and Hit Causes Monster to Flee
// take only normal monsters already (strikes.ts hitEffects). Before the last wave, and for normal monsters, all is as it was.
import { beforeEach, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { cursedWith, updateAfflictions } from '../src/game/afflictions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers } from '../src/game/effects.ts';
import { updateEnemies } from '../src/game/enemies.ts';
import { lastWaveElite } from '../src/game/field.ts';
import { SKILLS } from '../src/game/skills.ts';
import { lastWaveOn, startWaves, WAVES } from '../src/game/terrorWaves.ts';
import { seedRandom } from './random.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Enemy, EnemyRank, World } from '../src/game/types.ts';

const DT = 1 / 60;

beforeEach(() => seedRandom(9420));

/** A melee walker at (x, y) of rank `rank`, its walk 120 px/s. */
function walker(x: number, y: number, rank: EnemyRank = 'normal'): Enemy {
  const e = dummy(x, y);
  Object.assign(e, { rank, speed: 120, type: { ...e.type, behaviour: 'melee', speed: 120, chaseSpeed: 120 } });
  return e;
}

/** Plays `seconds` as a run does (the class's upkeep, the afflictions, the monsters' walk), the hero standing at (0, 0). */
function play(world: World, seconds: number) {
  const update = kitFor(world.player.cls)?.update;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    update?.(world, DT);
    updateAfflictions(world, DT);
    updateEnemies(world, DT);
    world.time += DT;
    runTimers(world);
  }
}

const dist = (e: Enemy) => Math.hypot(e.x, e.y);

/**
 * A pack (one champion, the rest normal), `cast` laid on it in the last wave or not;
 * each monster's distance from the hero when it started and after `seconds`.
 */
function packAfter(cls: ClassName, cast: (w: World) => boolean, last: boolean, seconds: number, ring?: { at: number; normals: number }, setUp?: (w: World) => void) {
  // A pack 250 px off by default, the champion between two normal monsters; or a ring round the hero.
  const at = ring?.at ?? 250;
  const elite = walker(at, 0, 'champion');
  const rest = ring
    ? Array.from({ length: ring.normals }, (_, i) => {
        const a = ((i + 1) * 2 * Math.PI) / (ring.normals + 1);
        return walker(Math.cos(a) * at, Math.sin(a) * at);
      })
    : [walker(at + 20, 30), walker(at + 20, -30)];
  const world = castWorld(cls, [elite, ...rest]);
  world.lastWave = last;
  setUp?.(world);
  for (const e of world.enemies) world.grid.insert(e);
  expect(cast(world)).toBe(true);
  play(world, seconds);
  return { world, elite, rest };
}

describe('in a tier\'s last wave, steering effects leave elites walking up to the hero (HOR-9420)', () => {
  test("lastWaveOn (World.lastWave): a tier's ninth wave till it's done; not its first eight, nor a Tools of the Trade wave", () => {
    const tier = startWaves(100, 0, 0);
    expect(lastWaveOn({ ...tier, wave: WAVES - 2 })).toBe(false);
    expect(lastWaveOn({ ...tier, wave: WAVES - 1 })).toBe(true);
    expect(lastWaveOn({ ...tier, wave: WAVES - 1, done: true })).toBe(false);
    // Tools of the Trade's (craftRun.ts craftWaves): one wave each, moving on as a tier's first eight do.
    expect(lastWaveOn({ ...tier, of: 1, overlap: true })).toBe(false);
  });

  test('lastWaveElite: a champion or a unique in the last wave; never a normal monster, nor any monster before it', () => {
    const w = { lastWave: true };
    expect(lastWaveElite(w, { rank: 'champion' })).toBe(true);
    expect(lastWaveElite(w, { rank: 'boss' })).toBe(true);
    expect(lastWaveElite(w, { rank: 'normal' })).toBe(false);
    expect(lastWaveElite({ lastWave: false }, { rank: 'champion' })).toBe(false);
    expect(lastWaveElite({}, { rank: 'boss' })).toBe(false);
  });

  // The Necromancer's three: each at level 8, played 3 s (within each curse's hold on a champion).
  const NECRO: [string, keyof typeof SKILLS, string][] = [
    ['Terror', 'terror', 'curseterror'],
    ['Dim Vision', 'dimVision', 'cursedimvision'],
    ['Confuse', 'confuse', 'curseconfuse'],
  ];
  for (const [name, skill, overlay] of NECRO) {
    test(`the Necromancer's ${name}: the cursed champion walks up in the last wave, still cursed`, () => {
      const { world, elite } = packAfter('necromancer', (w) => SKILLS[skill].cast(w, 8), true, 3);
      expect(cursedWith(world, elite, overlay)).toBe(true);
      // 250 px off at 120 px/s: it's at his side well within 3 s.
      expect(dist(elite)).toBeLessThan(60);
    });

    test(`the Necromancer's ${name}: before the last wave it holds the champion off as ever`, () => {
      const { elite } = packAfter('necromancer', (w) => SKILLS[skill].cast(w, 8), false, 3);
      expect(dist(elite)).toBeGreaterThan(150);
    });

    test(`the Necromancer's ${name}: in the last wave it still holds normal monsters off`, () => {
      const { rest } = packAfter('necromancer', (w) => SKILLS[skill].cast(w, 8), true, 3);
      for (const e of rest) expect(dist(e)).toBeGreaterThan(150);
    });
  }

  /** The Barbarian hurt, crowded by eight round him and the champion: his Howl at level 8. */
  const howl = (last: boolean) =>
    packAfter('barbarian', (w) => SKILLS.howl.cast(w, 8), last, 1.5, { at: 90, normals: 8 }, (w) => {
      w.player.life = w.player.maxLife * 0.3;
    });

  test("the Barbarian's Howl: in the last wave the champion keeps coming; normal monsters flee", () => {
    const { elite, rest } = howl(true);
    expect(dist(elite)).toBeLessThan(60);
    for (const e of rest) expect(dist(e)).toBeGreaterThan(120);
  });

  test("the Barbarian's Howl: before the last wave the champion flees too", () => {
    const { elite } = howl(false);
    expect(dist(elite)).toBeGreaterThan(120);
  });

  /** The Assassin crowded by six round her: her Cloak of Shadows at level 8, the champion 110 px off. */
  const cloak = (last: boolean) => packAfter('assassin', (w) => SKILLS.cloakOfShadows.cast(w, 8), last, 2.5, { at: 110, normals: 5 });

  test("the Assassin's Cloak of Shadows: in the last wave the champion walks up, its Defense still cut", () => {
    const { world, elite } = cloak(true);
    expect(cursedWith(world, elite, 'cloakOfShadows')).toBe(true);
    expect(dist(elite)).toBeLessThan(60);
  });

  test("the Assassin's Cloak of Shadows: before the last wave the blinded champion mills about where it was", () => {
    const { elite } = cloak(false);
    expect(dist(elite)).toBeGreaterThan(80);
  });
});
