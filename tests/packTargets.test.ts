// HOR-3411 (Discord, a Paladin): Charge often picks a lone monster over a large pack. Standing, the
// skills that carry the hero to a monster went for the nearest (Charge, Herald of Zakarum), the toughest (Leap Attack,
// Whirlwind, Dragon Flight) or the middle of the nearest eight (Leap). Now each goes for the thickest pack in reach
// (kit.ts thickest), a boss first where the skill went for one.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { nearestEnemies } from '../src/game/combat.ts';
import { thickest } from '../src/game/classes/kit.ts';
import type { ClassName, SkillId } from '../src/game/classes/index.ts';

/** Eight monsters round (x, y), within 30 of it. */
const pack = (x: number, y: number) => Array.from({ length: 8 }, (_, i) => dummy(x + Math.cos((i / 8) * Math.PI * 2) * (i % 2 ? 30 : 15), y + Math.sin((i / 8) * Math.PI * 2) * (i % 2 ? 30 : 15), 10));

/**
 * A lone monster 80 to his right, nearer than a pack of eight 150 to his left; casts `skill` for `seconds` as he stands.
 * The leftmost he got, the hits each side took, and where he ended.
 */
function standAndCast(cls: ClassName, skill: SkillId, level: number, seconds = 0.6, extra: Dummy[] = []) {
  const lone = dummy(80, 0, 10);
  const eight = pack(-150, 0);
  const w = castWorld(cls, [lone, ...eight, ...extra]);
  let left = 0;
  castFor(w, build({ [skill]: level }), seconds, (at) => {
    left = Math.min(left, at.player.x);
  });
  return { left, lone: lone.hits.length, pack: eight.reduce((n, e) => n + e.hits.length, 0), end: { x: w.player.x, y: w.player.y }, extra };
}

describe('the thickest pack in reach (HOR-3411)', () => {
  test('a pack of eight beats a lone monster nearer', () => {
    const lone = dummy(80, 0, 10);
    const eight = pack(-150, 0);
    const w = castWorld('paladin', [lone, ...eight]);
    for (const e of w.enemies) w.grid.insert(e);
    const picked = thickest(w, nearestEnemies(w, 40, 450));
    expect(eight).toContain(picked);
  });

  test('among packs as thick, the nearer', () => {
    const near = pack(-150, 0);
    const far = pack(300, 0);
    const w = castWorld('paladin', [...far, ...near]);
    for (const e of w.enemies) w.grid.insert(e);
    expect(near).toContain(thickest(w, nearestEnemies(w, 40, 450)));
  });

  test("a standing Paladin's Charge runs at the pack, not the lone one, and comes back (HOR-1234)", () => {
    const r = standAndCast('paladin', 'charge', 8, 1.5);
    expect(r.left).toBeLessThan(-100);
    expect(r.pack).toBeGreaterThan(0);
    expect(r.lone).toBe(0);
    // Out and back: he ends where he stood.
    expect(Math.hypot(r.end.x, r.end.y)).toBeLessThan(10);
  });

  test("Charge still goes for a boss in reach before a pack", () => {
    const boss = Object.assign(dummy(0, 120, 16), { rank: 'boss' as const });
    const r = standAndCast('paladin', 'charge', 8, 0.4, [boss]);
    expect(boss.hits.length).toBeGreaterThan(0);
    expect(r.pack).toBe(0);
  });

  test('Herald of Zakarum charges at the pack', () => {
    const r = standAndCast('paladin', 'holyCharge', 1, 0.4);
    expect(r.left).toBeLessThan(-100);
    expect(r.lone).toBe(0);
  });

  test('Dragon Flight flies to the pack', () => {
    const r = standAndCast('assassin', 'dragonFlight', 8, 0.3);
    expect(r.left).toBeLessThan(-100);
    expect(r.lone).toBe(0);
  });

  test('Leap comes down in the pack', () => {
    const r = standAndCast('barbarian', 'leap', 8, 0.8);
    // The pack's middle, 150 off: the middle of the nearest eight, the lone one among them, came down 121 off.
    expect(r.left).toBeLessThan(-140);
    expect(r.pack).toBeGreaterThan(0);
  });

  test('Leap Attack comes down by the pack', () => {
    const r = standAndCast('barbarian', 'leapAttack', 1, 0.8);
    expect(r.left).toBeLessThan(-100);
    expect(r.lone).toBe(0);
  });

  test('Whirlwind whirls into the pack', () => {
    const r = standAndCast('barbarian', 'whirlwind', 8, 0.8);
    expect(r.left).toBeLessThan(-100);
    expect(r.pack).toBeGreaterThan(0);
  });
});
