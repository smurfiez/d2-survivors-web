// HOR-448: difficultylevels.txt's MonsterColdDivisor, MonsterFreezeDivisor and AiCurseDivisor (1, 2, 4) shorten what
// the hero does to monsters, as D2MOO applies them (SUnitDmg.cpp SUNITDMG_ApplyColdState and ApplyFreezeState, for a
// UNIT_MONSTER defender; SkillNec.cpp for Terror, Dim Vision, Confuse and Attract). What monsters do to her lasts in
// full on every difficulty. They ran the other way round: a Hell curse on her lasted a quarter of D2's.
import { describe, expect, test } from 'vitest';
import { isCursed } from '../src/game/afflictions.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { aiCurseLength, chillLength, DIFFICULTIES, DIFFICULTY, freezeLength, type Difficulty } from '../src/game/difficulty.ts';
import { afflict, chillSlow, cursedResist, cursePlayer, freezePlayer, newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { World } from '../src/game/types.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';

const SHARE: Record<Difficulty, number> = { normal: 1, nightmare: 1 / 2, hell: 1 / 4 };

/** A hero on `difficulty` with the afflictions monsters leave on her, and nothing else. */
const hero = (difficulty: Difficulty) => ({ difficulty, afflictions: newPlayerAfflictions(), player: {}, missiles: [], art: { missiles: {} } }) as unknown as World;

/** A castWorld on `difficulty`. */
function on(difficulty: Difficulty, ...args: Parameters<typeof castWorld>) {
  const world = castWorld(...args);
  world.difficulty = difficulty;
  return world;
}

describe("difficultylevels.txt's divisors (1.14: MonsterFreezeDivisor, MonsterColdDivisor, AiCurseDivisor 1, 2, 4)", () => {
  test('each is 1, 2 and 4, and the lengths are a whole, a half and a quarter', () => {
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].coldDivisor)).toEqual([1, 2, 4]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].freezeDivisor)).toEqual([1, 2, 4]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].curseDivisor)).toEqual([1, 2, 4]);
    for (const d of DIFFICULTIES) {
      expect(chillLength(d, 4)).toBe(4 * SHARE[d]);
      expect(freezeLength(d, 4)).toBe(4 * SHARE[d]);
      expect(aiCurseLength(d, 4)).toBe(4 * SHARE[d]);
    }
  });
});

// No divisor on her: a chill's and a freeze's length on her is set by her cold resistance alone, with the difficulty's
// ResistPenalty in it (HOR-1057): with none, 1, 1.4 and 2 times the length.
const BARE: Record<Difficulty, number> = { normal: 1, nightmare: 1.4, hell: 2 };

describe("monsters' chills, freezes and curses on the hero take no divisor on any difficulty", () => {
  test.each(DIFFICULTIES)('a cold hit chills a hero with no cold resistance by her penalty alone on %s', (d) => {
    const w = hero(d);
    afflict(w, { type: 'cold', damage: 10, duration: 4 });
    expect(w.afflictions.chill).toBeCloseTo(4 * BARE[d], 10);
    expect(chillSlow(w)).toBe(0.5);
  });

  test.each(DIFFICULTIES)("Diablo's Cold Touch chills her by her penalty alone on %s, and never freezes her (HOR-8238)", (d) => {
    const w = hero(d);
    freezePlayer(w, 2);
    expect(w.afflictions.frozen).toBe(0);
    expect(w.afflictions.chill).toBeCloseTo(2 * BARE[d], 10);
  });

  test.each(DIFFICULTIES)("a Cursed monster's Amplify Damage and an Oblivion Knight's Decrepify hold her in full on %s", (d) => {
    const w = hero(d);
    cursePlayer(w, 'amplify');
    expect(w.afflictions.amplify).toBe(6);
    expect(cursedResist(w)).toBe(100);
    cursePlayer(w, 'decrepify');
    expect(w.afflictions.amplify).toBe(0);
    expect(w.afflictions.decrepify).toBe(5);
    expect(cursedResist(w)).toBe(50);
  });
});

describe("the hero's chills and freezes on monsters: a half on Nightmare, a quarter in Hell", () => {
  test.each(DIFFICULTIES)("a cold hit's chill on a monster, %s", (d) => {
    const e = dummy(120, 0);
    damageEnemy(on(d, 'sorceress', [e]), e, 1, 4);
    expect(e.chilledFor).toBe(4 * SHARE[d]);
  });

  test.each(DIFFICULTIES)("Ice Bolt's chill, %s", (d) => {
    const e = dummy(120, 0);
    expect(castOnce(on(d, 'sorceress', [e]), build({ iceBolt: 1 }), 'iceBolt', 1)).toBe(true);
    expect(e.hits.length).toBeGreaterThan(0);
    expect(e.chilledFor).toBeCloseTo(1.2 * SHARE[d], 10);
  });

  test("Ice Blast's freeze and the chill it thaws into", () => {
    const chilled = DIFFICULTIES.map((d) => {
      const e = dummy(120, 0);
      castOnce(on(d, 'sorceress', [e]), build({ iceBlast: 1 }), 'iceBlast', 1);
      return e.chilledFor;
    });
    // Its level-1 hold of 1 s and the second of chill after it: 2 s, 1 s, 0.5 s.
    expect(chilled[0]).toBeCloseTo(2, 10);
    expect(chilled[1]).toBeCloseTo(1, 10);
    expect(chilled[2]).toBeCloseTo(0.5, 10);
  });
});

describe("the hero's curses: AiCurseDivisor shortens Terror, Dim Vision, Confuse and Attract, not her others", () => {
  /** Whether the curse a Necromancer's one cast of `id` lays on a monster still holds `seconds` after. */
  function holds(d: Difficulty, id: 'terror' | 'amplifyDamage', seconds: number) {
    const e = dummy(120, 0);
    const world = on(d, 'necromancer', [e]);
    expect(castOnce(world, build({ [id]: 1 }), id, seconds)).toBe(true);
    return isCursed(world, e);
  }

  test("Terror's 3 s at level 1 hold 3 s on Normal, 1.5 s on Nightmare and 0.75 s in Hell", () => {
    expect([holds('normal', 'terror', 1), holds('nightmare', 'terror', 1), holds('hell', 'terror', 1)]).toEqual([true, true, false]);
    expect([holds('normal', 'terror', 2), holds('nightmare', 'terror', 2)]).toEqual([true, false]);
  });

  test("Amplify Damage, no AI curse, holds its 4 s on every difficulty", () => {
    for (const d of DIFFICULTIES) expect(holds(d, 'amplifyDamage', 3)).toBe(true);
  });
});
