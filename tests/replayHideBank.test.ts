// HOR-7881: past a run's last boss, a hidden page banks the hero as she stands (Game.bankHidden, win.ts winAtPortal), a
// moment no log holds, and the batch the hide sends claims that bank. The replay read her experience from her bank alone,
// which past the fall moves only at his portal: where a level came between the hide and the portal, her experience
// within the new level was below the hide's bank, and the replay never saw what the hide banked. A player's honest Terror
// clear was refused so, "act 2: 1163306.2770406802 experience claimed, 1153469.7914387297 replayed": his tab
// hid 40 ticks after the boss fell, 9,836.49 experience later, and he reached level 96 before the portal. The replay
// now counts, past the fall, what a bank would hold at each moment too (Game.bankableXp, play.ts ExperienceCount):
// never more than she gained in the replay, and a claim past that is still refused.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import type { Difficulty } from '../src/game/difficulty.ts';
import { xpForLevel } from '../src/game/experience.ts';
import { bankHero, dropRun, keepRun, loadSave, type Save, type Whose } from '../src/game/meta.ts';
import { gainsOf, heroGrowth } from '../src/game/online/runPatch.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { openTerror, terrorOf } from '../src/game/terror.ts';
import { winAtFall, winAtPortal, type WinRun, type Won } from '../src/game/win.ts';

// The replay's side and the Worker's judge by a path the type-check doesn't follow (as online/test/replayActs.test.ts
// does): the Worker's types aren't the page's.
type Growth = { xp: number; level: number };
const { ExperienceCount } = (await import('../tools/replay/play.ts' as string)) as {
  ExperienceCount: new (start: Growth) => { gained: number; see(bank: Growth, standing: number | null): void };
};
type ReplayVerdict = Record<string, unknown> & { xp: number };
type RunClaims = Record<string, unknown> & { xp: number };
const { judge, JOB_VERSION } = (await import('../online/src/replayJob.ts' as string)) as {
  judge(verdict: ReplayVerdict, claims: RunClaims): { kind: string; why?: string };
  JOB_VERSION: number;
};

const CLS = 'sorceress';
const TIER = 10;

/** The hero as she stands: all a bank's snapshot here needs. */
const snapshot = (at: Growth, difficulty: Difficulty = 'hell') => ({ cls: CLS, difficulty, act: 5, run: { level: at.level, xp: at.xp, pendingChests: [] } }) as unknown as SavedRun;
const winRun = (at: Growth): WinRun => ({ cls: CLS, difficulty: 'hell', time: 1800, continuedAt: null, tier: TIER, counts: true, snapshot: () => snapshot(at) });

/** A save whose hero, banked at `at` by her last tier, plays tier 10, her run saved at its act's start. */
function tierSave(at: Growth): Save {
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, bestTimes: { normal: 0, nightmare: 0, hell: 0 } };
  bankHero(save, snapshot(at));
  openTerror(save, CLS, () => 0.5);
  const record = terrorOf(save, CLS)!;
  record.open = TIER;
  record.best = TIER - 1;
  record.playing = 0;
  keepRun(save, snapshot(at));
  return save;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A Terror tier's last stretch: her experience after each tick, the tick its boss fell at, her tab hidden after, the portal. */
interface Play {
  start: Growth;
  path: Growth[];
  fall: number;
  hide: number;
  portal: number;
}

/**
 * The live game: her bank at the fall (Game.bossFell: winAtFall, the saved run ended), again as the page hides
 * (bankHidden: winAtPortal past the fall) and through the portal (tierVictory: winAtPortal), a batch at each, each
 * batch's experience its save's rise over the batch before, never a fall, summed (runs.ts). `forge` rewrites the bank
 * the hide's batch sends, as a save editor would.
 */
function claimed(play: Play, forge?: (save: Save) => void): number {
  const save = tierSave(play.start);
  let before = clone(save);
  let won: Won | null = null;
  let xp = 0;
  const batch = () => {
    xp += Math.max(0, gainsOf(before, save, CLS).xp);
    before = clone(save);
  };
  play.path.forEach((at, t) => {
    if (t === play.fall) {
      won = winAtFall(save, winRun(at));
      dropRun(save, CLS);
      batch();
    }
    if (t === play.hide) {
      winAtPortal(save, winRun(at), won!);
      forge?.(save);
      batch();
    }
    if (t === play.portal) {
      winAtPortal(save, winRun(at), won!);
      batch();
    }
  });
  return xp;
}

type Bare = { won: Won | null; xp: number; level: number; purse: { running: boolean }; training: boolean; whose: Whose; winRun: () => { counts: boolean }; bankableXp(): number | null };
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

/** A bare Game in a tier run: what Game.bankableXp reads. */
function bare(over: Partial<Bare> = {}): Bare {
  const game = Object.create(Game.prototype) as Bare;
  return Object.assign(game, { won: null, xp: 0, level: 1, purse: { running: true }, training: false, whose: 'hero' as Whose, winRun: () => ({ counts: true }) }, over);
}

/**
 * The replay: the same ticks with no hide (its `stop pause` moves nothing of the world), her experience counted after
 * each as play.ts tally counts it, from her bank and what a bank would hold then (Game.bankableXp).
 */
function replayed(play: Play): number {
  const save = tierSave(play.start);
  const game = bare({ xp: play.start.xp, level: play.start.level });
  const count = new ExperienceCount(heroGrowth(save, CLS));
  play.path.forEach((at, t) => {
    game.xp = at.xp;
    game.level = at.level;
    if (t === play.fall) {
      game.won = winAtFall(save, winRun(at));
      dropRun(save, CLS);
    }
    if (t === play.portal) {
      winAtPortal(save, winRun(at), game.won!);
      // The tier's end banks the run's gold: its purse runs no more (tierVictory, bankGold).
      game.purse.running = false;
    }
    count.see(heroGrowth(save, CLS), game.bankableXp());
  });
  return count.gained;
}

/** `n` steps from `from` to `to`, `to` the last. */
const steps = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 1)) / n);

/** A player's clear: his bank, the fall's, the hide's and the portal's, as the server and his replay had them. */
const START = 1352827.6106513224;
const FALL = 2506297.402090052;
const HIDE = 2516133.8876920026;
const PORTAL = 73022.92622165939;
const NEED = xpForLevel(95);
const desk: Play = {
  start: { level: 95, xp: START },
  path: [
    ...steps(START, FALL, 10).map((xp) => ({ level: 95, xp })),
    ...steps(FALL, HIDE, 4).map((xp) => ({ level: 95, xp })),
    ...steps(HIDE, NEED - 1, 3).map((xp) => ({ level: 95, xp })),
    { level: 96, xp: 3367.0207 },
    ...steps(3367.0207, PORTAL, 3).map((xp) => ({ level: 96, xp })),
  ],
  fall: 9,
  hide: 13,
  portal: 20,
};
/** What she gained in all: up to level 96, and within it to the portal. */
const GAINED = NEED - START + PORTAL;

function verdict(xp: number): ReplayVerdict {
  return { v: JOB_VERSION, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp, ticks: desk.path.length, seconds: 0, bootSeconds: 0, maxRssMB: 0 };
}
const claims = (xp: number): RunClaims => ({ upTo: 1, items: [], gold: 0, xp, died: null, tail: false });

describe("a page hidden past the last boss's fall, then a level before his portal (HOR-7881)", () => {
  test("a player's clear: the hide's bank is claimed, and the replay counts it, so the run is proven", () => {
    const xp = claimed(desk);
    expect(xp).toBeCloseTo(1163306.2770406802, 6);
    const replay = replayed(desk);
    // Before, the bank alone: the fall's, and the portal's below it within level 96, "1153469.79 replayed".
    expect(replay).toBeGreaterThan(FALL - START + 1);
    expect(replay).toBeGreaterThanOrEqual(xp);
    expect(judge(verdict(replay), claims(xp))).toEqual({ kind: 'proven', acts: [1], died: null });
  });

  test('the replay never counts more than she gained in it', () => {
    expect(replayed(desk)).toBeLessThanOrEqual(GAINED);
    // With no hide and no level, exactly her bank's rises: the fall's, then the portal's.
    const flat: Play = { start: { level: 95, xp: 1000 }, path: steps(1000, 5000, 8).map((xp) => ({ level: 95, xp })), fall: 3, hide: -1, portal: 7 };
    expect(replayed(flat)).toBe(4000);
    expect(claimed(flat)).toBe(4000);
  });

  test("a bank claimed past what she stood at is still refused: the hide's, or one more than the replay could bank", () => {
    // The hide's batch sends her bank 100,000 past what level 95 holds, as a save editor would.
    const forged = claimed(desk, (save) => {
      save.heroes![CLS]!.kept!.run.xp = NEED + 100_000;
    });
    const replay = replayed(desk);
    expect(judge(verdict(replay), claims(forged))).toMatchObject({ kind: 'refused', why: expect.stringMatching(/experience claimed/) });
    // And any claim past what the replay counted, by more than the sums' rounding.
    expect(judge(verdict(replay), claims(replay + 0.01))).toMatchObject({ kind: 'refused', why: expect.stringMatching(/experience claimed/) });
  });
});

describe('Game.bankableXp: what a bank would hold now', () => {
  const won = { kind: 'tier', at: 1800, tier: TIER, best: TIER, open: TIER + 1 } as Won;

  test('past the last boss, her experience as she stands, which a hidden page banks', () => {
    expect(bare({ won, xp: 1234.5, level: 95 }).bankableXp()).toBe(1234.5);
  });

  test('nothing where no hidden page banks her as she stands', () => {
    // Before his fall a hidden page keeps her saved run at its act's start, never her experience since.
    expect(bare({ xp: 1234.5 }).bankableXp()).toBeNull();
    // Out of a run, or once it has ended; the training ground; a run that counts for nothing; a retired copy's run.
    expect(bare({ won, xp: 1234.5, purse: { running: false } }).bankableXp()).toBeNull();
    expect(bare({ won, xp: 1234.5, training: true }).bankableXp()).toBeNull();
    expect(bare({ won, xp: 1234.5, winRun: () => ({ counts: false }) }).bankableXp()).toBeNull();
    expect(bare({ won, xp: 1234.5, whose: 0 }).bankableXp()).toBeNull();
  });

  test('the hidden page still banks her past the fall (Game.bankHidden), what the replay counts in its place', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/if \(this\.won\) attempt\('won: the kept hero', \(\) => winAtPortal\(this\.save, this\.winRun\(\), this\.won!\)\);/);
    expect(game).toMatch(/if \(!this\.purse\.running \|\| this\.training\) return;\n(\s*\/\/.*\n)*\s*this\.checkpointRun\(\);/);
    const play = readFileSync('tools/replay/play.ts', 'utf8');
    expect(play).toContain("xp.see(heroGrowth(save, job.cls), typeof game.bankableXp === 'function' ? game.bankableXp() : null);");
  });
});

describe('ExperienceCount', () => {
  test("a bank that stands still under her experience is read once: the gap isn't counted at every tick", () => {
    const count = new ExperienceCount({ level: 95, xp: 100 });
    // The fall: her bank moves to 500, she stands there; then she gains and her bank stays.
    count.see({ level: 95, xp: 500 }, 500);
    for (const xp of [600, 700, 800]) count.see({ level: 95, xp: 500 }, xp);
    expect(count.gained).toBe(700);
    // A level: her experience within the new one is below; it rises from there.
    for (const xp of [10, 60]) count.see({ level: 95, xp: 500 }, xp);
    expect(count.gained).toBe(750);
    // The portal banks her as she stands: nothing more.
    count.see({ level: 96, xp: 60 }, null);
    expect(count.gained).toBe(750);
  });

  test('before the fall, her bank alone, as ever', () => {
    const count = new ExperienceCount({ level: 50, xp: 100 });
    count.see({ level: 50, xp: 100 }, null);
    count.see({ level: 50, xp: 300 }, null);
    count.see({ level: 51, xp: 20 }, null);
    count.see({ level: 51, xp: 50 }, null);
    expect(count.gained).toBe(230);
  });
});
