// HOR-358: Nightmare's and Hell's extra MonU packs as D2's random uniques. HOR-359: Hell's opening for the classes that
// start with fire (skills aim past what's immune to them; a second skill in Hell, since HOR-420 a second first pick).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { kitFor, type Kit } from '../src/game/classes/index.ts';
import { nearestEnemies } from '../src/game/combat.ts';
import { coldArrowShot, fireArrowShot } from '../src/game/classes/amazon.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { keepsPace } from '../src/game/enemies.ts';
import { DIFFICULTIES } from '../src/game/difficulty.ts';
import { CHAMPION_CHANCE, RANDOM_MODS, RANDOM_UNIQUE_MINIONS, randomUniqueMods, randomUniqueName, rollsUnique } from '../src/game/randomUniques.ts';
import { SKILLS } from '../src/game/skills.ts';
import { applyChoice, newBuild, rollChoices, wantsSecondPick, type Build } from '../src/game/upgrades.ts';
import type { SkillId, World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

describe("D2's random uniques (HOR-358)", () => {
  test('one MonU placement in five is a champion pack (monumod.txt), the rest uniques with 3-6 minions', () => {
    seedRandom(358);
    expect(CHAMPION_CHANCE).toBe(0.2);
    expect(RANDOM_UNIQUE_MINIONS).toEqual([3, 6]);
    let uniques = 0;
    for (let i = 0; i < 2000; i++) if (rollsUnique()) uniques++;
    expect(uniques / 2000).toBeGreaterThan(0.77);
    expect(uniques / 2000).toBeLessThan(0.83);
  });

  test('a name from each of the prefix, suffix and appellation tables', () => {
    seedRandom(1);
    for (let i = 0; i < 50; i++) expect(randomUniqueName()).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ the [A-Z][a-z]+$/);
  });

  test('a random unique walks at its own pace; a named one keeps the hero\'s', () => {
    const e = (rank: string, randomUnique?: boolean) => ({ ...dummy(0, 0), rank, randomUnique }) as unknown as Parameters<typeof keepsPace>[0];
    expect(keepsPace(e('boss', true))).toBe(false);
    expect(keepsPace(e('boss'))).toBe(true);
    expect(keepsPace(e('actBoss'))).toBe(true);
    expect(keepsPace(e('champion'))).toBe(false);
  });

  test('one random mod on Normal, two on Nightmare, three in Hell, none twice', () => {
    seedRandom(2);
    for (let i = 0; i < 50; i++) {
      DIFFICULTIES.forEach((difficulty, n) => {
        const mods = randomUniqueMods(difficulty);
        expect(mods).toHaveLength(n + 1);
        expect(new Set(mods).size).toBe(n + 1);
        for (const mod of mods) expect(RANDOM_MODS).toContain(mod);
      });
    }
  });
});

describe("Hell's opening (HOR-359)", () => {
  const kit = (cls: string) => kitFor(cls as Kit['id'])!;

  test('a skill aims past monsters immune to its element, not at them', () => {
    // A dummy itself, its type changed in place: a copy ({ ...dummy() }) would take its life as a plain number and log
    // no hit at all, so the check below could never fail.
    const immune = dummy(0, 40);
    immune.type = { ...immune.type, immune: ['fire'] } as typeof immune.type;
    const other = dummy(150, 0);
    const world = castWorld('sorceress', [immune, other]);
    expect(nearestEnemies(world, 1, 450)).toEqual([immune]);
    (world as World).element = 'fire';
    expect(nearestEnemies(world, 2, 450)).toEqual([other]);
    (world as World).element = 'cold';
    expect(nearestEnemies(world, 1, 450)).toEqual([immune]);
    // Fire Bolt flies at the one it can burn.
    expect(castOnce(world, build({ fireBolt: 1 }), 'fireBolt')).toBe(true);
    expect(other.hits.length).toBe(1);
    expect(immune.hits).toEqual([]);
  });

  // HOR-555: D2's Fire Arrow and Cold Arrow are the bow's physical shot with fire or cold added (skills.txt SrcDam 128),
  // so a Hell Fallen (monstats ResFi(H) 100, ResDm(H) 15) still takes the shot, and the arrows aim at it.
  test("Fire Arrow's bow shot is physical: a fire-immune Hell Fallen is aimed at, and takes the shot (HOR-555)", () => {
    const fallen = dummy(120, 0);
    fallen.resists = { fire: 100, physical: 15 };
    const player = newPlayer('amazon', {} as HeroView);
    const learned = build({ fireArrow: 2 });
    const shown = shownDamage(player, learned, { id: 'fireArrow', level: 2 })!;
    expect(castOnce(castWorld('amazon', [fallen], player), learned, 'fireArrow')).toBe(true);
    expect(fallen.hits).toHaveLength(1);
    expect(fallen.hits[0]).toBeCloseTo(shown.min * fireArrowShot(2) * 0.85, 6);
    expect(fireArrowShot(2)).toBeGreaterThan(0.2);
  });

  test("Cold Arrow's shot hurts a cold immune, but never chills it (HOR-555)", () => {
    const zombie = dummy(120, 0);
    zombie.resists = { cold: 120, physical: 50 };
    const player = newPlayer('amazon', {} as HeroView);
    const learned = build({ coldArrow: 1 });
    const shown = shownDamage(player, learned, { id: 'coldArrow', level: 1 })!;
    expect(castOnce(castWorld('amazon', [zombie], player), learned, 'coldArrow')).toBe(true);
    expect(zombie.hits).toHaveLength(1);
    expect(zombie.hits[0]).toBeCloseTo(shown.min * coldArrowShot(1) * 0.5, 6);
    expect(zombie.chilledFor).toBe(0);
  });

  // HOR-420 re-decides it: a run starts with no skill and picks its first, so the second skill is a second pick, and only
  // after a first one of fire.
  test('in Hell a first pick of fire is followed by a second, from her other trees; nowhere else', () => {
    const pick = (b: Build, id: string) => applyChoice(b, castWorld(b.kit.id), { type: 'skill', id: id as SkillId, level: 1 });
    for (const [cls, fire] of [['sorceress', 'fireBolt'], ['assassin', 'fireTrauma'], ['druid', 'firestorm'], ['amazon', 'fireArrow']] as const) {
      const hell = newBuild(kit(cls), 'hell');
      expect(hell.skills).toEqual([]);
      expect(wantsSecondPick(hell, 'hell')).toBe(false);
      pick(hell, fire);
      expect(SKILLS[fire].element).toBe('fire');
      expect(wantsSecondPick(hell, 'hell'), cls).toBe(true);
      // The second card: one of each other tree, none of fire's.
      const second = rollChoices(hell, 3, 'first');
      expect(second.length).toBe(2);
      for (const c of second) {
        const tree = c.type === 'skill' ? SKILLS[c.id].tree : null;
        if (tree) expect(tree).not.toBe(SKILLS[fire].tree);
        if (c.type === 'skill') expect(SKILLS[c.id].element).not.toBe('fire');
      }
      const other = second.find((c) => c.type === 'skill');
      if (other?.type === 'skill') pick(hell, other.id);
      expect(hell.skills.length).toBe(2);
      expect(wantsSecondPick(hell, 'hell')).toBe(false);
      // Nightmare's and Normal's openings aren't immune: one pick.
      for (const difficulty of ['normal', 'nightmare'] as const) {
        const b = newBuild(kit(cls), difficulty);
        pick(b, fire);
        expect(wantsSecondPick(b, difficulty)).toBe(false);
      }
    }
    // A first pick of another element is all a Hell run needs.
    const cold = newBuild(kit('sorceress'), 'hell');
    pick(cold, 'iceBolt');
    expect(wantsSecondPick(cold, 'hell')).toBe(false);
  });
});
