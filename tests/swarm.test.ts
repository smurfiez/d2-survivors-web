// The swarm closes in (HOR-458): monsters whose D2 AI runs at its target chase at monstats Run within CHASE_RANGE and
// walk at Velocity farther off; the Director brings each pack in on the emptiest side of the ring round her; and Faster
// Run/Walk, gear's and the card's in one total, gives D2's diminishing returns, 150 × FRW / (150 + FRW).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { MonsterType } from '../src/game/bestiary.ts';
import { CHASE_RANGE, runShare } from '../src/game/enemies.ts';
import { addFrw, effectiveFrw } from '../src/game/frw.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type Item } from '../src/game/items.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import { fieldAngle, ringAngle } from '../src/game/stage.ts';
import type { World } from '../src/game/types.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

const boots = (frw: number): Item => ({ id: 'boots', base: 'Boots', type: 'boots', rarity: 'magic', name: 'Test Boots', level: 1, mods: [{ stat: 'frw', value: frw }] });

describe('Faster Run/Walk by D2 diminishing returns (D2MOO UNITS_GetAnimStatBasePercentage, base 150)', () => {
  test('150 × FRW / (150 + FRW), in whole points cut toward zero', () => {
    expect(effectiveFrw(0)).toBe(0);
    expect(effectiveFrw(20)).toBe(17);
    expect(effectiveFrw(40)).toBe(31);
    expect(effectiveFrw(100)).toBe(60);
    expect(effectiveFrw(200)).toBe(85);
    expect(effectiveFrw(10_000)).toBeLessThan(150);
  });

  test("gear's FRW goes on through them, and comes off again", () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const gear = gearTotals({ boots: boots(40) });
    applyGear(p, gear, 1);
    expect(p.speed).toBeCloseTo(BASE_SPEED * 1.31);
    applyGear(p, gear, -1);
    expect(p.speed).toBeCloseTo(BASE_SPEED);
    expect(p.frw).toBe(0);
  });

  test("the Faster Run/Walk card's +10 a rank adds to gear's before the returns, whatever the order", () => {
    const card = PASSIVES.frw;
    const first = newPlayer('amazon', {} as HeroView);
    card.apply(first, 5, 0);
    applyGear(first, gearTotals({ boots: boots(40) }), 1);
    const second = newPlayer('amazon', {} as HeroView);
    applyGear(second, gearTotals({ boots: boots(40) }), 1);
    card.apply(second, 5, 0);
    // 40 + 50 = 90: 56%, where the card's ×1.1 a rank on gear's ×1.4 made it 125%.
    expect(first.speed).toBeCloseTo(BASE_SPEED * 1.56);
    expect(second.speed).toBeCloseTo(first.speed);
  });

  test("speed from elsewhere (a skill's) stays a multiplier on top", () => {
    const p = newPlayer('assassin', {} as HeroView);
    p.speed *= 1.2;
    addFrw(p, 20);
    expect(p.speed).toBeCloseTo(BASE_SPEED * 1.2 * 1.17);
  });
});

describe('monsters run at her once she is near (D2 AITACTICS_RunToTarget at monstats Run)', () => {
  const zealot = { speed: 104, chaseSpeed: 174 } as MonsterType;
  test('within CHASE_RANGE at Run over Velocity, farther off at Velocity', () => {
    expect(runShare({ type: zealot, heading: null }, CHASE_RANGE - 1)).toBeCloseTo(174 / 104);
    expect(runShare({ type: zealot, heading: null }, CHASE_RANGE + 1)).toBe(1);
  });

  test("a swarm on its heading, and what doesn't move, keep their pace", () => {
    expect(runShare({ type: zealot, heading: { x: 1, y: 0 } }, 10)).toBe(1);
    expect(runShare({ type: { speed: 0, chaseSpeed: 0 } as MonsterType, heading: null }, 10)).toBe(1);
  });
});

describe('the Director spawns all round her (ringAngle)', () => {
  const at = (angle: number, r = 300, o: { dead?: boolean; retiring?: boolean; rank?: 'normal' | 'breakable' } = {}) => ({
    x: Math.cos(angle) * r,
    y: Math.sin(angle) * r,
    dead: o.dead ?? false,
    retiring: o.retiring ?? false,
    rank: o.rank ?? 'normal',
  });
  const sector = (angle: number) => Math.floor(angle / (Math.PI / 4));

  test('the next pack comes in on the emptiest side', () => {
    // The crowd at her back (west, everything but the east sector): walking east walks into the next pack.
    const crowd = [1, 2, 3, 4, 5, 6, 7].flatMap((s) => [at((s + 0.5) * (Math.PI / 4)), at((s + 0.5) * (Math.PI / 4), 200)]);
    for (const roll of [0, 0.3, 0.6, 0.99]) expect(sector(ringAngle(0, 0, crowd, 1000, () => roll))).toBe(0);
  });

  test('the dead, props, those backing off and those out of reach count for nothing', () => {
    const crowd = [at(0.2, 300, { dead: true }), at(0.2, 300, { retiring: true }), at(0.2, 300, { rank: 'breakable' }), at(0.2, 2000)];
    const others = [1, 2, 3, 4, 5, 6, 7].map((s) => at((s + 0.5) * (Math.PI / 4)));
    expect(sector(ringAngle(0, 0, [...crowd, ...others], 1000, () => 0.5))).toBe(0);
  });

  test('an empty field: anywhere on the ring', () => {
    const seen = new Set([0, 0.2, 0.45, 0.7, 0.95].map((roll) => sector(ringAngle(0, 0, [], 1000, () => roll))));
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('a hero standing her ground (fieldAngle)', () => {
  // Her summons have cleared the east (sector 0); the field stands everywhere else.
  const crowd = [1, 2, 3, 4, 5, 6, 7].flatMap((s) => [0, 1].map(() => ({ x: Math.cos((s + 0.5) * (Math.PI / 4)) * 300, y: Math.sin((s + 0.5) * (Math.PI / 4)) * 300, dead: false, retiring: false, rank: 'normal' })));
  const world = (stillFor: number) => ({ player: { x: 0, y: 0, stillFor }, enemies: crowd, view: { halfW: 400, halfH: 300 } }) as unknown as World;
  const sectors = (stillFor: number) => new Set(Array.from({ length: 200 }, () => Math.floor(fieldAngle(world(stillFor)) / (Math.PI / 4))));

  test('moving, the packs come in from anywhere too: Nightmare and Hell aim no more than Normal (RING_AIM, phase-2 with HOR-530)', () => {
    expect(sectors(0).size).toBeGreaterThan(4);
  });

  test('standing still, from anywhere: the emptiest side is where her summons and traps hold the field', () => {
    expect(sectors(5).size).toBeGreaterThan(4);
  });
});
