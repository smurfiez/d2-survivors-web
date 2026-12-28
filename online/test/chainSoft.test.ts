// A refused run in the proven chain, hard or soft (HOR-9072; the owner's 3 Dec, "yes do C"): a refusal with a cheat
// signal holds every later place as it always did; only a replay that parted from the run may pass, and only where what
// it claimed past the replay's is within honest play. Read alone (chain.ts softRefusal, runLimits.ts honestAfter): the
// account object's part is in boards.test.ts.
import { describe, expect, it } from 'vitest';
import { LOGS_SWEPT, softRefusal, type RefusedFacts } from '../src/chain.ts';
import { ACT_XP_MARGIN } from '../../src/leaderboard/life.ts';
import { actXpMost, GOLD_AN_HOUR_BY_TIER, gainsMost, GOLD_OVER_P99, HONEST_ACT_MINUTES, honestAfter, QUESTS_A_TIER, QUESTS_AN_ACT, reachMostAfter, SOFT_TAIL_LEAST_MINUTES } from '../src/runLimits.ts';

const parted = { kind: 'parted' as const, why: "the world's checksum differs from batch 3's" };
const mismatch: RefusedFacts = { archived: 1, reason: 'quit', why: null, faulted: 0, modified: false, refuted: [parted], before: null, flags: [], past: [] };

describe('a refused run in the chain (HOR-9072)', () => {
  it('passes a replay that parted, nothing past honest play after it and no flag', () => {
    expect(softRefusal(mismatch)).toEqual({ pass: true, why: expect.stringContaining('within honest play') });
    expect(softRefusal(mismatch).why).toContain(parted.why);
    // A session past 16 hours is an AFK player's, no evidence (replayRules.ts SOFT_FLAGS): it passes too.
    expect(softRefusal({ ...mismatch, flags: ['session length'] }).pass).toBe(true);
  });

  it.each([
    ['an item never made as claimed', 'item i7 was never made as claimed'],
    ['gold past the replay, however little', '1000 gold claimed, 0 replayed'],
    ['experience past the replay', '5000 experience claimed, 10 replayed'],
    ['reach (her level, Skill Modifier points, quests, shards, unlocks)', 'modPoints 3 claimed, 1 replayed'],
    ['a key, an organ, the Clone or the Moo Moo Farm', 'key:terror claimed, never replayed'],
    ['a death', 'a death the replay never had'],
    ["a last boss's fall", "a last boss's fall the replay never had"],
    ['a Codex', 'a Horadric Codex the replay never dropped'],
    ['a Siege tier', 'Siege tier 40 claimed, 12 replayed'],
  ])('holds for good a claim its replay played past and refuted: %s', (_, why) => {
    const held = softRefusal({ ...mismatch, refuted: [{ kind: 'claim', why }] });
    expect(held).toEqual({ pass: false, why: `its replay refuted a claim (${why})` });
    // Beside a parting (another job's verdict): the claim still holds it.
    expect(softRefusal({ ...mismatch, refuted: [parted, { kind: 'claim', why }] }).pass).toBe(false);
  });

  it.each([
    ['its logs swept', { archived: LOGS_SWEPT }, 'logs'],
    ['a batch the server refused (Pit loot, a write no run makes, an item no run makes, gains past its minutes)', { reason: 'refused', why: "3 items found before the tier's boss fell" }, 'boss fell'],
    ['a game clock behind real time (speed)', { reason: 'speed', why: 'game time 600 s behind 700 s real' }, 'behind'],
    ['an item outside its rolls or a build no play makes', { faulted: 1 }, 'outside its rolls'],
    ['a modified client', { modified: true }, 'modified'],
    ['no verdict to read', { refuted: [] }, 'no verdict'],
    ['a claim before its replay parted', { before: "a last boss's fall the replay never had" }, 'before its replay parted'],
    ['no statistics', { flags: null }, 'no statistics'],
    ['gains past honest play after the part', { past: ['900000 gold past the replay\'s in the 1.2 minutes since its replay agreed, honest play 116667'] }, 'past honest play'],
  ] as const)('holds: %s', (_, change, word) => {
    const held = softRefusal({ ...mismatch, ...(change as Partial<RefusedFacts>) });
    expect(held.pass).toBe(false);
    expect(held.why).toContain(word);
  });

  it.each([['items near the cap'], ['luck'], ['regular inputs'], ['actions faster than hands']])('holds a parting whose statistics flag a cheat: %s', (flag) => {
    expect(softRefusal({ ...mismatch, flags: ['session length', flag] })).toEqual({ pass: false, why: expect.stringContaining(flag) });
  });

  it('reads a hard signal before the rest: a swept or speed run holds whatever its replay or statistics say', () => {
    expect(softRefusal({ ...mismatch, reason: 'speed', why: 'game time behind', refuted: [{ kind: 'claim', why: 'x' }] }).why).toContain('behind');
    expect(softRefusal({ ...mismatch, archived: LOGS_SWEPT, flags: ['luck'] }).why).toContain('logs');
    expect(softRefusal({ ...mismatch, refuted: [{ kind: 'claim', why: 'a death the replay never had' }], past: ['x'] }).why).toContain('a death');
  });
});

describe('honest play after a replay parted (HOR-9072, runLimits.ts honestAfter)', () => {
  it("gold at real players' 99th percentile an hour, a sixth of the batches' flood bound", () => {
    // Six times since HOR-9217; honest play after a part stays at the 99th percentile itself.
    expect(GOLD_OVER_P99).toBe(6);
    const minutes = 10;
    for (const [top, gold] of GOLD_AN_HOUR_BY_TIER.slice(0, 3)) {
      expect(honestAfter('hell', top, minutes, 1).gold).toBe(Math.round((gold / 6) * (minutes / 60)));
    }
    expect(honestAfter('hell', 30, 60, 1).gold).toBe(6_000_000);
    // The batches' flood bound over the same minutes, past the first minute's floor: six times it.
    expect(gainsMost('normal', null, minutes, 1).gold - 50_000).toBe(honestAfter('normal', null, minutes, 1).gold * 6);
  });

  it("experience at the harness's richest act over the shortest honest act, a quarter of the batches' bound, as gold", () => {
    const act = actXpMost('hell', null);
    const honestAMinute = act / ACT_XP_MARGIN / HONEST_ACT_MINUTES;
    expect(HONEST_ACT_MINUTES).toBe(2);
    expect(honestAfter('hell', null, 2 / 60, 1).xp).toBeCloseTo(honestAMinute * SOFT_TAIL_LEAST_MINUTES);
    expect(honestAfter('hell', null, 0.5, 1).xp).toBeCloseTo(honestAMinute * 0.5);
    expect(honestAfter('hell', null, 10, 3).xp).toBeCloseTo(honestAMinute * 10);
    // A quarter of the batches' bound a minute (actXpMost a begun act a minute)...
    expect(honestAMinute * 4).toBeCloseTo(act);
    // ...and never past what its begun acts give with the ladder's margin.
    expect(honestAfter('hell', null, 600, 2).xp).toBeCloseTo(act * 2);
    // The batches give a begun act's whole from its first tick.
    expect(gainsMost('hell', null, 2 / 60, 1).xp).toBe(act);
  });

  it("its depth is the caller's: Normal's acts are Normal's, whatever bosses a run claims", () => {
    expect(honestAfter('normal', null, 1, 1).xp).toBeCloseTo(actXpMost('normal', null) / ACT_XP_MARGIN / HONEST_ACT_MINUTES);
    expect(honestAfter('nightmare', null, 1, 1).xp).toBeGreaterThan(honestAfter('normal', null, 1, 1).xp * 2);
  });

  it('the last bosses it can have felled: one a begun act played a minute, no more than its acts', () => {
    expect(honestAfter('normal', null, 0, 3).bosses).toBe(1);
    expect(honestAfter('normal', null, 2.5, 5).bosses).toBe(3);
    expect(honestAfter('normal', null, 60, 2).bosses).toBe(2);
  });
});

describe("what she reaches after a replay parted (HOR-9072, runLimits.ts reachMostAfter)", () => {
  const at = (difficulty: string, acts: number, bosses = 1, terror = false) => ({ bosses, acts, difficulty, terror });
  it('the Terror ladder as a clear moves it, a boss a time; a difficulty, Baal, the wings or a Codex one a boss', () => {
    expect(reachMostAfter('open', at('hell', 1, 1, true))).toBe(3);
    expect(reachMostAfter('best', at('hell', 2, 2, true))).toBe(4);
    for (const k of ['unlocked', 'baalSlain', 'wings', 'modPoints']) expect(reachMostAfter(k, at('normal', 3, 2))).toBe(2);
  });

  it('a Worldstone Shard an act: two acts after the part may find two, whatever bosses fell', () => {
    expect(reachMostAfter('shards', at('nightmare', 2, 1))).toBe(2);
    expect(reachMostAfter('shards', at('nightmare', 1, 1))).toBe(1);
  });

  it("Cain's quests: an act's on each tier's table the ticket counts on, never past those tables", () => {
    expect(QUESTS_AN_ACT).toBe(4);
    expect(reachMostAfter('quests', at('normal', 1))).toBe(4);
    // A Hell quest is Normal's, Nightmare's and Hell's at once.
    expect(reachMostAfter('quests', at('hell', 1))).toBe(12);
    expect(reachMostAfter('quests', at('normal', 3))).toBe(QUESTS_A_TIER);
    expect(reachMostAfter('quests', at('hell', 1, 1, true))).toBe(16);
    expect(reachMostAfter('quests', at('hell', 2, 1, true))).toBe(QUESTS_A_TIER * 4);
  });

  it("Lam Esen's Tomes: one a boss, and one for an act past Act II", () => {
    expect(reachMostAfter('tomes', at('normal', 1, 1))).toBe(2);
  });
});
