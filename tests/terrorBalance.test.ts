// Every Terror tier as hard as the next (HOR-872, terrorBalance.ts): each act's monsters, and the Cow tier's, at the
// same mean life and damage at a tier's level; the act bosses at the same mean among themselves.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ACTS, COW_TIER, UBER_TIERS } from '../src/game/acts/index.ts';
import { UBER_LEVELS, UBERS } from '../src/game/acts/pandemonium.ts';
import { monLvl } from '../src/game/monlvl.ts';

// Hand-made monsters (no D2 data here): each act's are `act + 1` times as tough and hard-hitting as Act I's at one
// level, the herd 4 times, and each act boss's `act + 1` times Andariel's.
const strengthOf = (id: string) => {
  const act = ACTS.findIndex((a) => a.boss?.monster === id || a.phases.some((p) => p.monsters.some((m) => (typeof m === 'string' ? m : m.id) === id)));
  if (COW_TIER.phases.some((p) => p.monsters.some((m) => (typeof m === 'string' ? m : m.id) === id))) return 4;
  return act >= 0 ? act + 1 : 1;
};
vi.mock('../src/game/bestiary.ts', () => ({
  monsterType: (id: string) => {
    const level = 70;
    const s = strengthOf(id);
    return { hardLevel: level, behaviour: 'melee', life: s * monLvl('hell', 'hp', level), damageGain: 1, melee: [{ damage: s * monLvl('hell', 'damage', level) }], ranged: [] };
  },
}));

const balance = await import('../src/game/terrorBalance.ts');

describe('the Terror tiers balanced across the acts and the Cow tier', () => {
  beforeEach(() => balance.resetTierBalance());

  test('each act and the Cow tier end at the same mean monster life and damage, before what play measured', () => {
    const after = [0, 1, 2, 3, 4, 5].map((i) => {
      const farm = i === 5;
      const raw = balance.rosterStrength(farm ? COW_TIER : ACTS[i])!;
      const f = balance.tierBalance(farm ? 0 : i, farm);
      const played = balance.TIER_PLAYED[i];
      return { life: (raw.life * f.life) / played.life, damage: (raw.damage * f.damage) / played.damage };
    });
    for (const a of after) {
      expect(a.life).toBeCloseTo(after[0].life, 6);
      expect(a.damage).toBeCloseTo(after[0].damage, 6);
    }
    // The weakest act is raised, the herd lowered.
    expect(balance.tierBalance(0, false).life / balance.TIER_PLAYED[0].life).toBeGreaterThan(1);
    expect(balance.tierBalance(0, true).life).toBeLessThan(1);
  });

  // HOR-8320, the owner (19 Nov): "act 1 in TZ N should be as hard as act 5 in same TZ tier". Played on the depth
  // test's heroes at tiers 50 and 150, Act I's monsters fell 2-4 times as fast as Act V's and killed her a quarter as
  // often: its evened monster stood at under half Act V's life and its blows at a third. Act V's is the mark now.
  test("Act I's and II's monsters are no softer than Act V's at a tier, and Act IV's no deadlier than three times (HOR-8320)", () => {
    const v = balance.TIER_PLAYED[4];
    for (const act of [0, 1]) {
      expect(balance.TIER_PLAYED[act].life, `act ${act + 1} life`).toBeGreaterThanOrEqual(v.life);
      expect(balance.TIER_PLAYED[act].damage, `act ${act + 1} damage`).toBeGreaterThanOrEqual(v.damage);
    }
    for (const act of [0, 1, 2, 3]) {
      expect(balance.TIER_PLAYED[act].life / v.life, `act ${act + 1} life`).toBeLessThan(1.5);
      expect(balance.TIER_PLAYED[act].damage / v.damage, `act ${act + 1} damage`).toBeLessThan(3);
    }
  });

  test('the Pandemonium levels and Uber Tristram\'s crowd end at that mean too, which they leave as it was (HOR-6202)', () => {
    const acts = [0, 1, 2, 3, 4].map((i) => balance.tierBalance(i, false));
    const mean = (() => {
      const raw = balance.rosterStrength(ACTS[0])!;
      const f = balance.tierBalance(0, false);
      return { life: (raw.life * f.life) / balance.TIER_PLAYED[0].life, damage: (raw.damage * f.damage) / balance.TIER_PLAYED[0].damage };
    })();
    for (const level of UBER_LEVELS) {
      const raw = balance.rosterStrength(UBER_TIERS[level])!;
      const f = balance.tierBalance(UBERS[level].act, false, level);
      const played = balance.LEVELS_PLAYED[level];
      expect((raw.life * f.life) / played.life, level).toBeCloseTo(mean.life, 6);
      expect((raw.damage * f.damage) / played.damage, level).toBeCloseTo(mean.damage, 6);
    }
    const raw = balance.rosterStrength(balance.FINALE_ROSTER)!;
    const f = balance.tierBalance(0, false, undefined, true);
    expect((raw.life * f.life) / balance.LEVELS_PLAYED.finale.life).toBeCloseTo(mean.life, 6);
    // The acts' own factors are as they were: the levels aren't in their mean.
    expect([0, 1, 2, 3, 4].map((i) => balance.tierBalance(i, false))).toEqual(acts);
  });

  test("the act bosses' damage at the mean of the five; their life by their fight's length, not evened", () => {
    const damage = [0, 1, 2, 3, 4].map((act) => (act + 1) * balance.tierBossBalance(act).damage);
    for (const d of damage) expect(d).toBeCloseTo(damage[0], 6);
    // Measured, not evened (HOR-1119: by fights on 21 Oct's heroes, at /players' life): Duriel, who outlasted his doom,
    // the least; Diablo the most; none past ×3 or under ×0.1.
    const life = [0, 1, 2, 3, 4].map((act) => balance.tierBossBalance(act).life);
    expect(Math.min(...life)).toBe(life[1]);
    expect(Math.max(...life)).toBe(life[3]);
    for (const l of life) expect(l).toBeGreaterThan(0.1), expect(l).toBeLessThan(3);
  });
});
