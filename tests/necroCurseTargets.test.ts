// Whom the Necromancer's curses land on. HOR-3040: a cast went for the nearest pack whether or not it held the curse,
// so one farther off whose curse had run out waited until it was the nearest. HOR-3061: Attract's mark drew in only
// normal monsters and champions, where D2's turns uniques too, act bosses aside.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { lureTime } from '../src/game/classes/lure.ts';

/** A monster that hits for 10, so Weaken's cut shows on it. */
const hitter = (x: number, y: number) => Object.assign(dummy(x, y), { damage: 10 });

describe('a curse goes for the nearest monster without it (HOR-3040)', () => {
  test("Weaken's second cast lands on the farther monster, the nearer still weakened", () => {
    const near = hitter(60, 0);
    const far = hitter(300, 0);
    const world = castWorld('necromancer', [near, far]);
    const learned = build({ weaken: 1 });
    castOnce(world, learned, 'weaken', 0.1);
    expect(near.damage).toBeLessThan(10);
    expect(far.damage).toBe(10);
    castOnce(world, learned, 'weaken', 0.1);
    expect(far.damage).toBeLessThan(10);
  });

  test('with every monster cursed, it renews the nearest as before', () => {
    const near = hitter(60, 0);
    const world = castWorld('necromancer', [near]);
    const learned = build({ weaken: 1 });
    castOnce(world, learned, 'weaken', 0.1);
    const weakened = near.damage;
    expect(castOnce(world, learned, 'weaken', 0.1)).toBeTruthy();
    expect(near.damage).toBe(weakened);
  });
});

describe("Attract's mark draws in uniques, not act bosses (HOR-3061)", () => {
  const turned = (rank: Dummy['rank']) => {
    // The mark: the pack's toughest. Beside it a monster of `rank`, which should go for it.
    const mark = Object.assign(dummy(150, 0), { rank: 'champion' as const, maxLife: 2e7 });
    const other = Object.assign(dummy(150, 60), { rank });
    const world = castWorld('necromancer', [mark, other]);
    castOnce(world, build({ attract: 1 }), 'attract', 0.5);
    return other.heading ? other.heading.y < -0.9 : false;
  };

  test('a unique (and a super unique) turns on the mark, as a champion does', () => {
    expect(turned('champion')).toBe(true);
    expect(turned('boss')).toBe(true);
  });

  test('an act boss does not', () => {
    expect(turned('actBoss')).toBe(false);
  });
});

// HOR-3551: Lure laid its totem at the monster nearest him, so it drew the pack in onto him. It goes to the nearest
// monster at least LURE_FROM off now, in his curse range, and with none there it marks as plain Attract does.
describe("Attract's Lure lays its totem away from him (HOR-3551)", () => {
  /** Where Lure's totem (lure.ts lureTime long) stands after one cast among `enemies`, or null with none raised. */
  const totem = (enemies: Dummy[]) => {
    const world = castWorld('necromancer', enemies);
    world.player.skillMods = { attract: 'lure' };
    castOnce(world, build({ attract: 1 }), 'attract', 0.5);
    const f = world.flashes.find((flash) => flash.maxLife === lureTime(1));
    return { world, at: f ? { x: f.gfx.position.x, y: f.gfx.position.y } : null };
  };

  test('at the nearest monster 200 px off or more, not the one beside him', () => {
    const { at } = totem([dummy(60, 0), dummy(-120, 0), dummy(0, 230), dummy(280, 0)]);
    expect(at).toEqual({ x: 0, y: 230 });
  });

  test('with every monster near him, it marks the toughest as plain Attract, no totem', () => {
    const mark = Object.assign(dummy(80, 0), { rank: 'champion' as const, maxLife: 2e7 });
    const other = dummy(80, 60);
    const { at } = totem([mark, other]);
    expect(at).toBeNull();
    expect(other.heading && other.heading.y < -0.9).toBe(true);
  });
});

// HOR-9165 (three reports, 5-13 Dec: the Necromancer's lure doesn't work on elites): Attract's Lure drew only normal monsters and
// champions, so a unique and its minions held their ground. The owner, 14 Dec, approved it drawing every monster as the
// Barbarian's Grim Ward Lure does (barbarian.ts), an act boss aside (combat.ts pull).
describe("Attract's Lure draws uniques too, as Grim Ward's does (HOR-9165)", () => {
  test('a unique, its minion and a champion in reach are drawn to the totem; an act boss holds its ground', () => {
    const anchor = dummy(0, 250);
    const unique = Object.assign(dummy(120, 250), { rank: 'boss' as const });
    const minion = Object.assign(dummy(-120, 250), { leader: unique });
    const champion = Object.assign(dummy(0, 370), { rank: 'champion' as const });
    const actBoss = Object.assign(dummy(0, 130), { rank: 'actBoss' as const });
    const world = castWorld('necromancer', [anchor, unique, minion, champion, actBoss]);
    world.player.skillMods = { attract: 'lure' };
    castOnce(world, build({ attract: 1 }), 'attract', 2.5);
    const f = world.flashes.find((flash) => flash.maxLife === lureTime(1));
    expect(f && { x: f.gfx.position.x, y: f.gfx.position.y }).toEqual({ x: 0, y: 250 });
    const to = (e: Dummy) => Math.hypot(e.x, e.y - 250);
    expect(to(unique)).toBeLessThan(100);
    expect(to(minion)).toBeLessThan(100);
    expect(to(champion)).toBeLessThan(100);
    expect([actBoss.x, actBoss.y]).toEqual([0, 130]);
  });
});
