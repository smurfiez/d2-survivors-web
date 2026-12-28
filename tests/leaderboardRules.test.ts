// The leaderboard's copy of the game's rules (HOR-2716, src/leaderboard/rules.ts) is the game's: the server checks runs
// with it and has no game to import, so a change to the game's that isn't made there fails here.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
// The server takes every class, the Warlock's too wherever a player's D2R has him (HOR-4429): the game's rules are
// read here with him installed, so his skills, passives and options are checked as the rest.
vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));
import { ROSTER } from '../src/game/classes/index.ts';
import { ACT_LENGTH as GAME_ACT_LENGTH } from '../src/game/acts/index.ts';
import { MAX_LEVEL as GAME_MAX_LEVEL } from '../src/game/config.ts';
import { expRatio as gameRatio, gainExperience, xpForLevel as gameXp } from '../src/game/experience.ts';
import { MAX_TIER as GAME_MAX_TIER, TERROR_FROM, tierLevel, tierScale } from '../src/game/terror.ts';
import { playersLife, tierPlayersTop } from '../src/game/difficulty.ts';
import { monLvl } from '../src/game/monlvl.ts';
import { ACTS, COW_TIER } from '../src/game/acts/index.ts';
import { tierBalance } from '../src/game/terrorBalance.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import { DAMAGE_A_KILL } from '../src/leaderboard/legit.ts';
import { ATTRIBUTE_POINTS as GAME_POINTS, ATTRIBUTES, d2StatPoints, difficultySlots, MAX_TREE_PICKS as GAME_TREE_PICKS, PASSIVES, TOME_POINTS as GAME_TOME } from '../src/game/upgrades.ts';
import { HARD_MAX_RESIST } from '../src/game/combat.ts';
import { TERROR_CAPS } from '../src/game/terrorCaps.ts';
import { SKILLS } from '../src/game/skills.ts';
import { BUILT, HIRE_LEVEL } from '../src/game/hire.ts';
import { hasLeftHand, MERC_SLOTS as GAME_MERC_SLOTS } from '../src/game/mercGear.ts';
import { MAX_MERC_LEVEL as GAME_MAX_MERC, MERC_AURAS as GAME_AURAS, MERC_POOL as GAME_POOL, MERC_TEMPLATE } from '../src/game/mercView.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import { MAX_MOD_POINTS as GAME_MOD_POINTS } from '../src/game/skillModSave.ts';
import {
  ACT_LENGTH,
  ATTRIBUTE_POINTS,
  CLASS_PASSIVES,
  CLASS_SKILLS,
  ATTRS,
  CLASSES,
  d2StatPointsAtClear,
  DIFFICULTIES,
  MAX_LEVEL,
  MAX_MOD_POINTS,
  MAX_MERC_LEVEL,
  MAX_RESIST,
  MAX_SLOTS,
  TERROR_MAX_RESIST,
  MAX_TIER,
  MAX_TREE_PICKS,
  MERC_AURAS,
  MERC_HIRE_LEVEL,
  MERC_LEFT_HAND,
  MERC_PICKS,
  MERC_POOL,
  MERC_SLOTS,
  MERC_TYPES,
  mercPickClass,
  SHARED_PASSIVES,
  SKILL_MOD_NAMES,
  TOME_POINTS,
  xpForLevel,
  expRatio,
  gainLevels,
  priceLevelMost,
  TERROR_LEVEL_FROM,
  TIER_HELL_HP,
  tierLifeScale,
  tierLifeD2,
  tierLifeCurve,
  TIER_LIFE_FROM,
  TIER_LIFE_STEP,
  tierPlayersLife,
} from '../src/leaderboard/rules.ts';
import { priceLevel } from '../src/game/items.ts';

describe("the leaderboard's rules are the game's", () => {
  test('constants', () => {
    expect(MAX_LEVEL).toBe(GAME_MAX_LEVEL);
    expect(MAX_TIER).toBe(GAME_MAX_TIER);
    expect(ATTRIBUTE_POINTS).toBe(GAME_POINTS);
    expect(TOME_POINTS).toBe(GAME_TOME);
    expect(ACT_LENGTH).toBe(GAME_ACT_LENGTH);
    expect(MAX_SLOTS).toBe(difficultySlots('hell'));
    expect([...ATTRS]).toEqual(ATTRIBUTES);
    expect([...CLASSES].sort()).toEqual(ROSTER.map((c) => c.id).sort());
    expect(MAX_TREE_PICKS).toBe(GAME_TREE_PICKS);
    expect(MAX_RESIST).toBe(HARD_MAX_RESIST);
    expect(TERROR_MAX_RESIST).toBe(TERROR_CAPS.hardMaxResist);
  });

  test("each class's skills and passives, and their maximum levels (HOR-2866)", () => {
    const max = (table: Record<string, { maxLevel: number }>, ids: string[]) => Object.fromEntries(ids.sort().map((id) => [id, table[id].maxLevel]));
    for (const cls of CLASSES) {
      const kit = kitFor(cls)!;
      expect(CLASS_SKILLS[cls]).toEqual(max(SKILLS, Object.keys(kit.skills)));
      expect(CLASS_PASSIVES[cls]).toEqual(max(PASSIVES, Object.keys(kit.passives ?? {})));
    }
    const shared = Object.keys(PASSIVES).filter((id) => !CLASSES.some((cls) => id in (kitFor(cls)!.passives ?? {})));
    expect(SHARED_PASSIVES).toEqual(max(PASSIVES, shared));
  });

  test("an item's most price level where it dropped: Hell's at item level 99, and each Terror tier's (HOR-3051, HOR-3060)", () => {
    expect(priceLevelMost(0)).toBe(priceLevel('hell', 99));
    for (const tier of [1, 2, 50, 100]) expect(priceLevelMost(tier)).toBe(Math.max(priceLevel('hell', 99), priceLevel('hell', 99, tier)));
    // The game's stops rising past tier 100 (HOR-5676); an item dropped deeper before then keeps its level, so the most goes on.
    for (const tier of [101, 300, 1000, 9999]) {
      expect(priceLevelMost(tier)).toBe(105 + 8 * tier);
      expect(priceLevelMost(tier)).toBeGreaterThan(priceLevel('hell', 99, tier));
    }
  });

  test('the experience curve, every level', () => {
    for (let level = 1; level <= 99; level++) expect(xpForLevel(level)).toBe(gameXp(level));
    for (let level = 1; level <= 99; level++) expect(expRatio(level)).toBe(gameRatio(level));
    // The Hardcore ladder's ceiling (HOR-3706) gains experience as the game does.
    for (const [level, xp, raw] of [[1, 0, 50], [24, 100, 9000], [68, 5000, 3e6], [89, 0, 4e8], [98, 10, 1e12]]) {
      expect(gainLevels(level, xp, raw)).toEqual(gainExperience(level, xp, raw, () => {}));
    }
  });

  test("D2's stat points at a clear: Hell's Baal's (Act V) and a tier's, the most any hero holds (HOR-2926)", () => {
    for (let level = 1; level <= 99; level++) {
      expect(d2StatPointsAtClear(level)).toBe(d2StatPoints(level, 'hell', 4));
      expect(d2StatPointsAtClear(level)).toBe(d2StatPoints(level, 'hell', 1, true));
      for (const d of DIFFICULTIES) expect(d2StatPointsAtClear(level)).toBeGreaterThanOrEqual(d2StatPoints(level, d, 4));
    }
    expect(d2StatPointsAtClear(99)).toBe(505);
  });

  test("her mercenary's: his types, slots, hire levels, pools and auras, and whose skills he casts", () => {
    expect([...MERC_TYPES]).toEqual([...BUILT]);
    expect([...MERC_SLOTS]).toEqual([...GAME_MERC_SLOTS]);
    expect(MAX_MERC_LEVEL).toBe(GAME_MAX_MERC);
    expect(MERC_HIRE_LEVEL).toEqual(HIRE_LEVEL);
    expect(MERC_TYPES.filter(hasLeftHand)).toEqual([...MERC_LEFT_HAND]);
    for (const type of MERC_TYPES) {
      expect([...MERC_POOL[type]]).toEqual([...GAME_POOL[type]]);
      expect(MERC_TEMPLATE[type].length).toBe(MERC_PICKS);
      for (const id of MERC_POOL[type]) {
        const kit = kitFor(mercPickClass(type, id))!;
        expect(id in kit.skills || id in kit.passives ? id : `${id} not ${mercPickClass(type, id)}'s`).toBe(id);
      }
    }
    expect([...MERC_AURAS].sort()).toEqual([...GAME_AURAS].sort());
  });

  test("every skill's modifier options, their ids and names in the game's order, and a class's most points (HOR-3048)", () => {
    expect(MAX_MOD_POINTS).toBe(GAME_MOD_POINTS);
    const game = Object.fromEntries(Object.entries(SKILL_MODS).map(([skill, options]) => [skill, Object.fromEntries(options!.map((o) => [o.id, o.name]))]));
    expect(SKILL_MOD_NAMES).toEqual(game);
    for (const [skill, options] of Object.entries(SKILL_MOD_NAMES)) expect(Object.keys(options), skill).toEqual(SKILL_MODS[skill]!.map((o) => o.id));
  });

  test("a Terror tier's monsters' life, as it climbs with the tier (HOR-3906): their level's Hell life by /players", () => {
    expect(TERROR_LEVEL_FROM).toBe(TERROR_FROM);
    for (const tier of [1, 2, 10, 24, 25, 50, 100, 219, 1000, 9999]) {
      expect(TIER_HELL_HP.from + TIER_HELL_HP.step * tier).toBe(monLvl('hell', 'hp', tierLevel(tier)));
      expect(tierPlayersLife(tier)).toBe(playersLife(tierPlayersTop(tier)));
      const game = (monLvl('hell', 'hp', tierLevel(tier)) * playersLife(tierPlayersTop(tier))) / (monLvl('hell', 'hp', tierLevel(1)) * playersLife(tierPlayersTop(1)));
      expect(tierLifeD2(tier)).toBeCloseTo(game, 9);
      // And a monster's own: its life at the tier's level over its life at tier 1's.
      expect(tierScale(70, tierLevel(tier)).life / tierScale(70, tierLevel(1)).life).toBeCloseTo(tierLifeD2(tier) / (tierPlayersLife(tier) / tierPlayersLife(1)), 9);
      // The game's tiers: D2's tables up to tier 100, the curve past it (HOR-8337).
      expect(tierLifeScale(tier)).toBeCloseTo(tierLifeD2(tier) * tierLifeCurve(tier), 6);
      if (tier <= TIER_LIFE_FROM) expect(tierLifeScale(tier)).toBe(tierLifeD2(tier));
    }
  });

  test("past TIER_LIFE_FROM a tier's monsters have TIER_LIFE_STEP times the tier before's life, where D2's tables' own step falls to it (HOR-8337)", () => {
    // Where the tables' step falls to TIER_LIFE_STEP: the curve's step doesn't jump, and past it never climbs slower.
    expect(tierLifeD2(TIER_LIFE_FROM + 1) / tierLifeD2(TIER_LIFE_FROM)).toBeCloseTo(TIER_LIFE_STEP, 4);
    for (let tier = TIER_LIFE_FROM; tier < 9999; tier += 11) expect(tierLifeD2(tier + 1) / tierLifeD2(tier)).toBeLessThanOrEqual(TIER_LIFE_STEP);
    for (const tier of [267, 500, 859, 1000, 9998]) expect(tierLifeScale(tier + 1) / tierLifeScale(tier)).toBeCloseTo(TIER_LIFE_STEP, 9);
    // Never easier than the tables, and the tables themselves up to TIER_LIFE_FROM: the ladder, Tools of the Trade's waves.
    for (let tier = 1; tier < 9999; tier += 7) expect(tierLifeScale(tier)).toBeGreaterThanOrEqual(tierLifeD2(tier));
    for (const tier of [1, 30, 100, 250, 266]) expect(tierLifeCurve(tier)).toBe(1);
    // D2's tables' step shrinks with the tier: what let the online board's best pass tier 2,000 in six days.
    expect(tierLifeD2(1001) / tierLifeD2(1000)).toBeLessThan(1.002);
    // Over the tables: 1.52 times at tier 500, 3.11 at 700, 11.93 at 1,000; today's tier 2,179 stands at tier 859.
    expect([500, 700, 1000].map((t) => +tierLifeCurve(t).toFixed(2))).toEqual([1.52, 3.11, 11.93]);
    expect(tierLifeScale(859) / tierLifeD2(2179)).toBeCloseTo(1, 1);
    // Twice the damage climbs about 102 tiers.
    expect(Math.round(Math.log(2) / Math.log(TIER_LIFE_STEP))).toBe(102);
    for (let tier = 1; tier < 3000; tier += 3) expect(tierLifeScale(tier + 1)).toBeGreaterThan(tierLifeScale(tier));
  });
});

// The floor on a Terror tier's damage a kill (HOR-3906, legit.ts DAMAGE_A_KILL) stays a fifth of the least life any of
// tier 1's ordinary monsters has, in any act or the Cow tier, with its act's balance: a kill costs at least its life.
// Read from the extracted catalog (skipped without it, as in CI).
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));
test.skipIf(!extracted)("the Terror floor on damage a kill: a fifth of tier 1's least monster life at most", () => {
  const read = (file: string) => JSON.parse(readFileSync(`${D2}${file}`, 'utf8'));
  useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  useDifficulty('hell', true);
  try {
    let least = Infinity;
    [...ACTS, COW_TIER].forEach((stage, i) => {
      const balance = tierBalance(i === ACTS.length ? 0 : i, i === ACTS.length);
      for (const phase of stage.phases) {
        for (const pick of phase.monsters) {
          const type = monsterType(typeof pick === 'string' ? pick : pick.id);
          if (!(type.hardLevel > 0) || type.behaviour === 'prop') continue;
          least = Math.min(least, type.life * playersLife(tierPlayersTop(1)) * tierScale(type.hardLevel, tierLevel(1)).life * balance.life);
        }
      }
    });
    expect(DAMAGE_A_KILL).toBeLessThanOrEqual(least / 5);
  } finally {
    useMonsterData(null);
    useDifficulty('normal');
  }
});
