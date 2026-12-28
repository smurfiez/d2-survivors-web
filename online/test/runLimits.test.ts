// A run's gains bounds (runLimits.ts gainsMost, HOR-7457): what honest play picks up passes them. The soak's fixed
// Barbarian (tools/harness/heroes/) picked up 169 items in 6.2 minutes and 130 in 4.4 at Terror tier 1, and 20 a minute
// refused both; a live Barbarian kills about 1 / 0.37 times as fast as the bot.
import { describe, expect, it } from 'vitest';
import { gainsMost, goldAnHour, goldP99AnHour, goldTier, tierCountShare } from '../src/runLimits.ts';
import { tierMonsterCount } from '../../src/leaderboard/rules.ts';

describe("a run's gains bounds", () => {
  it("hold what an honest Terror tier picks up, at a live player's pace", () => {
    for (const [items, minutes] of [
      [169, 6.2],
      [130, 4.4],
    ]) {
      expect(gainsMost('hell', 1, minutes, 2).items).toBeGreaterThanOrEqual(Math.ceil(items / 0.37));
    }
  });
  // HOR-9721: two honest Barbarians' runs like those the bound refused at 100 a minute. The
  // minutes are rounded (at them the old bound gave 182 and 239), so a quarter's room is asked past each. The most a
  // proven run found was 176 a minute, and a refused run is cut at the bound, so honest play's top is higher.
  it.each([
    ['a short run, Terror 200', 200, 1.3, 181],
    ['a longer one, Terror 180', 180, 1.85, 239],
    ['the most a proven run found a minute, over ten', 1, 10, 1760],
  ])("hold a fast Barbarian's items with a quarter's room: %s (HOR-9721)", (_run, tier, minutes, items) => {
    expect(gainsMost('hell', tier, minutes, 1).items).toBeGreaterThanOrEqual(items * 1.25);
  });
  it('are under a flood of 1,000 items a minute at those depths (HOR-9721)', () => {
    for (const [tier, minutes] of [
      [200, 1.3],
      [180, 1.85],
    ]) {
      expect(gainsMost('hell', tier, minutes, 1).items).toBeLessThan(1000 * minutes);
    }
  });

  // HOR-7771: real players' gold an hour of play, by the deepest tier reached, the live leaderboard's wealth record of 12
  // Nov 2026 (35,446 saves): the 99th percentile of each band. The bot-set cap was under even the median from tier 61.
  const REAL_99: readonly [tier: number, goldAnHour: number][] = [
    [30, 6_018_653],
    [60, 7_832_733],
    [90, 10_382_500],
    [120, 27_199_471],
    [150, 27_545_402],
    [200, 62_655_915],
    [300, 109_831_345],
    [400, 215_863_324],
  ];

  it("hold a real top-1% player's gold an hour at every depth, with room (HOR-7771)", () => {
    for (const [tier, perHour] of REAL_99) {
      for (const minutes of [5, 15, 60]) {
        const real = (perHour * minutes) / 60;
        expect(gainsMost('hell', tier, minutes, 3).gold, `tier ${tier}, ${minutes} min`).toBeGreaterThanOrEqual(real * 1.5);
      }
    }
    // Normal to Hell (no tier) as the first band.
    expect(goldAnHour(null)).toBe(goldAnHour(1));
  });

  it("give a run of a few seconds a few seconds' gold, not a whole minute's (HOR-7771)", () => {
    const seconds = gainsMost('hell', 200, 5 / 60, 1).gold;
    const minute = gainsMost('hell', 200, 1, 1).gold;
    // Before, a run of 5 s banked a quarter of a minute's whole cap (a full minute's, at its first-minute share).
    expect(seconds).toBeLessThan(minute / 8);
    expect(seconds).toBeGreaterThan(0);
  });
});

// HOR-8136: past tier 100 a tier holds more monsters (rules.ts tierMonsterCount), each a kill's experience, so an act's
// most climbs with the count; up to 100, and on Normal to Hell, as it was.
describe("an act's experience follows the tier's count", () => {
  it('is the same to tier 100 and 1.5 times by tier 700', () => {
    const xp = (tier: number | null) => gainsMost('hell', tier, 5, 1).xp;
    expect(xp(100)).toBe(xp(19));
    expect(xp(50)).toBe(xp(19));
    expect(xp(null)).toBe(gainsMost('hell', null, 5, 1).xp);
    expect(xp(700) / xp(100)).toBeCloseTo(tierMonsterCount(700) / tierMonsterCount(700, false), 9);
    expect(xp(700) / xp(100)).toBeCloseTo(1.5, 2);
    expect(xp(300)).toBeGreaterThan(xp(200));
  });
});

// HOR-8136: the gold and items a batch is refused past (runs.ts) follow the count too: a run killing as fast as the waves
// come finds that many more of each a minute. Up to tier 100 as they were.
describe("a run's gold and items follow the tier's count", () => {
  it('are the same to tier 100 and grow by the count past it', () => {
    const at = (tier: number) => gainsMost('hell', tier, 10, 1);
    expect(tierCountShare(100)).toBe(1);
    expect(tierCountShare(null)).toBe(1);
    expect(tierCountShare(700)).toBeCloseTo(1.5, 2);
    // The same band of GOLD_AN_HOUR_BY_TIER (past 300), so the share alone tells them apart.
    const gold = (tier: number) => at(tier).gold - gainsMost('hell', tier, 0.0001, 1).gold;
    expect(gold(700) / gold(301)).toBeCloseTo(tierCountShare(700) / tierCountShare(301), 3);
    expect(at(700).items).toBeGreaterThan(at(100).items * 1.45);
    expect(at(100).items).toBe(at(50).items);
  });
});

// HOR-8474, live 22 Nov: a player's honest T90 run, a heavy seller's, was refused by the server for 1,309,237 gold in 3.4
// minutes, past T90's band of twice the 99th percentile. The bands were four times it from then, six since HOR-9217;
// save edits, at 10 to 60 times, stay past them.
describe("the gold bound lets an honest seller's short run through", () => {
  it("a player's T90 run fits; ten times the old band in the same minutes still doesn't", () => {
    expect(gainsMost('hell', 90, 3.4, 5).gold).toBeGreaterThan(1_309_237);
    expect(gainsMost('hell', 90, 3.4, 5).gold).toBeLessThan(10 * 21_000_000 * (3.4 / 60));
  });
});

// HOR-9217, 7 Dec: four honest Barbarians' runs the bound refused, each replay-proven: a player's Replay T100 and Terror T67,
// a Nightmare run on a Terror 1200 hero, a player's Replay T10. Each at its ticket's tier and its hero's deepest
// (goldTier), with the minutes and gold it was refused for (online/test/goldBound.test.ts plays them through a batch).
describe("the gold bound lets honest Barbarians' runs through (HOR-9217)", () => {
  const RUNS: readonly [name: string, difficulty: string, tier: number | null, best: number, minutes: number, gold: number][] = [
    ['a player, Replay T100', 'hell', 100, 102, 2.6, 5_030_693],
    ['a player, Terror T67', 'hell', 67, 69, 2.3, 1_955_507],
    ['a player, Nightmare', 'nightmare', null, 1200, 6.2, 3_120_000],
    ['a player, Replay T10', 'hell', 10, 15, 3.3, 1_370_520],
  ];
  it.each(RUNS)('%s fits', (_name, difficulty, tier, best, minutes, gold) => {
    expect(gainsMost(difficulty, tier, minutes, 2, goldTier(tier, best)).gold).toBeGreaterThanOrEqual(gold);
  });
  it.each(RUNS)('%s: ten times the 99th percentile at the same depth still does not', (_name, difficulty, tier, best, minutes) => {
    const at = goldTier(tier, best);
    expect(gainsMost(difficulty, tier, minutes, 2, at).gold).toBeLessThan(10 * goldP99AnHour(at) * tierCountShare(at) * (minutes / 60));
  });
  it("holds a run to its ticket's tier where the hero has been no deeper", () => {
    expect(goldTier(100, 50)).toBe(100);
    expect(goldTier(null, 0)).toBeNull();
    expect(goldTier(null, 1175)).toBe(1175);
  });
});
