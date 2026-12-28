// HOR-1244: COPY DIAGNOSTICS and REPORT read a log kept in memory, which dies with the page. Every recent crash report
// came from the page after the one that died and said nothing of it: HOR-1214 (Safari, "Act 2 keeps crashing")
// "uptime 0:41 ... No run (from the menus) ... No errors or warnings", HOR-1120 (stopped at Act IV's end) uptime
// 1:09 on an 84-minute run, HOR-1206 uptime 0:22, HOR-1215 (desktop, a black screen) uptime 0:09. The page now keeps a
// trail in localStorage that pagehide closes; the next page says when the last one never closed, and where it was.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { BEAT_SECONDS, describeLastSession, inRun, installSessionTrail, readTrail, startsLighter, takeLighterLine, TRAIL_KEY, type Trail, type TrailHost } from '../src/game/sessionTrail.ts';
import { LOOK_BUDGET, lookBudget } from '../src/game/monsterBank.ts';

/** A page as the trail sees it: its clock, its visibility, and its events and timers, fired by hand. */
function page(start = Date.UTC(2026, 9, 20, 4, 50)) {
  const listeners = new Map<string, ((e: Event) => void)[]>();
  const timers: { run: () => void; ms: number }[] = [];
  const state = { now: start, uptime: 0, visibility: 'visible' as DocumentVisibilityState };
  const on = (type: string, fn: (e: Event) => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]);
  const host: TrailHost = {
    storage: localStorage,
    now: () => state.now,
    uptime: () => state.uptime,
    doc: { get visibilityState() { return state.visibility; }, addEventListener: on } as never,
    win: { addEventListener: on } as never,
    every: (run, ms) => void timers.push({ run, ms }),
  };
  const fire = (type: string, e: object = {}) => listeners.get(type)?.forEach((fn) => fn(e as Event));
  /** `seconds` pass: the clock moves and every timer runs as often as it would have. */
  const pass = (seconds: number) => {
    for (let t = 0; t < seconds; t++) {
      state.now += 1000;
      state.uptime += 1;
      for (const timer of timers) if ((t + 1) % (timer.ms / 1000) === 0) timer.run();
    }
  };
  return { host, state, fire, pass };
}

const stored = () => readTrail(localStorage.getItem(TRAIL_KEY));

beforeEach(() => {
  diagnostics.log.clear();
  diagnostics.facts.delete('last session');
  diagnostics.fact('run', () => 'paladin, hell, Act IV Outer Steppes, 5064 s, level 86, playing, 33 monsters');
  diagnostics.fact('monster art', () => '155 MB held, peak 155 MB');
});
afterEach(() => {
  diagnostics.facts.delete('run');
  diagnostics.facts.delete('monster art');
  diagnostics.facts.delete('last session');
  diagnostics.facts.delete('lighter start');
});

test("a killed session's report carries the GPU's textures (HOR-1249)", () => {
  const t: Trail = { build: 'B', started: 0, beat: 0, uptime: 60, visible: true, closed: false, run: 'r', art: null, memory: null, textures: '210 MB on the GPU, peak 240 MB', errors: [], lighter: false };
  expect(describeLastSession(t, 60_000)).toContain('textures: 210 MB on the GPU, peak 240 MB');
});

describe('the session trail (HOR-1244)', () => {
  test('a page killed as it played: the next page says so, with where the run was', () => {
    const first = page();
    installSessionTrail('20261020.1 ·103a6089', first.host);
    first.pass(41 * 60 + 12);
    diagnostics.note('error', 'frame: TypeError: x is undefined');
    first.pass(1);
    // The browser kills the tab: no pagehide. The player opens the game again.
    diagnostics.log.clear();
    const next = page(first.state.now + 30_000);
    const line = installSessionTrail('20261020.1 ·103a6089', next.host);
    expect(line).toContain('ended on screen without closing');
    expect(line).toContain('41:1');
    expect(line).toContain('Act IV Outer Steppes');
    expect(line).toContain('155 MB held');
    expect(line).toContain('frame: TypeError: x is undefined');
    const report = diagnostics.report();
    expect(report).toContain('last session: ended on screen without closing');
    expect(report).toContain('Last errors and warnings:');
    expect(report).not.toContain('No errors or warnings.');
  });

  test('a page that closed (a closed tab, a reload, the app quitting) leaves nothing to say', () => {
    const first = page();
    installSessionTrail('b', first.host);
    first.pass(600);
    first.fire('pagehide');
    expect(stored()?.closed).toBe(true);
    const line = installSessionTrail('b', page(first.state.now + 5000).host);
    expect(line).toBeNull();
    expect(diagnostics.report()).not.toContain('last session');
  });

  test('a page killed while hidden is told apart from one that ended on screen', () => {
    const first = page();
    installSessionTrail('b', first.host);
    first.pass(120);
    first.state.visibility = 'hidden';
    first.fire('visibilitychange');
    expect(stored()?.visible).toBe(false);
    const line = installSessionTrail('b', page(first.state.now + 3_600_000).host);
    expect(line).toContain('ended in the background');
    expect(line).toContain('60 min ago');
  });

  test(`the trail beats every ${BEAT_SECONDS} s, and a page back from the back/forward cache is open again`, () => {
    const first = page();
    installSessionTrail('b', first.host);
    first.pass(BEAT_SECONDS * 3);
    expect(stored()?.uptime).toBe(BEAT_SECONDS * 3);
    expect(stored()?.run).toContain('Act IV');
    first.fire('pagehide');
    first.fire('pageshow', { persisted: true });
    expect(stored()?.closed).toBe(false);
  });

  test('a trail that is not one is ignored, and blocked storage plays on', () => {
    localStorage.setItem(TRAIL_KEY, '{"started":"x"}');
    expect(installSessionTrail('b', page().host)).toBeNull();
    const blocked = page();
    blocked.host.storage = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    };
    expect(() => {
      installSessionTrail('b', blocked.host);
      blocked.pass(30);
    }).not.toThrow();
  });

  test('the line for a session that never closed', () => {
    const t: Trail = { build: 'B', started: 0, beat: 0, uptime: 3725, visible: true, closed: false, run: 'r', art: null, memory: 'heap 1 MB', errors: [], lighter: false };
    expect(describeLastSession(t, 90_000)).toBe(
      'ended on screen without closing (a crash, or the page killed as it played), 90 s ago, 1:02:05 after it opened (build B); run: r; memory: heap 1 MB; no errors',
    );
  });

  test('the page starts its trail once it holds the save alone (main.ts, after holdPlay)', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main.indexOf('installSessionTrail(BUILD)')).toBeGreaterThan(main.indexOf('await holdPlay()'));
  });
});

// HOR-1249: after a session that ended on screen in a run, the next page on a desktop starts at full weight.
describe('the next page after a session that ended in a run (HOR-1249)', () => {
  test('a desktop page killed on screen in a run never starts lighter', () => {
    diagnostics.fact('run', () => 'sorceress, normal, Act II Duriel’s Lair, 1080 s, level 30, playing, 12 monsters');
    const first = page();
    installSessionTrail('b', first.host, false);
    first.pass(60);
    installSessionTrail('b', page(first.state.now + 20_000).host, false);
    expect(startsLighter()).toBe(false);
    expect(lookBudget()).toBe(LOOK_BUDGET);
    expect(takeLighterLine()).toBeNull();
  });

  test('the main menu and a run paused, dead or levelling are in a run; the title and the camp are not', () => {
    expect(inRun('none (title)')).toBe(false);
    expect(inRun(null)).toBe(false);
    expect(inRun('paladin in the Rogue Encampment, camp')).toBe(false);
    for (const state of ['playing', 'paused', 'levelUp', 'dead']) expect(inRun(`paladin, hell, Act IV Outer Steppes, 5064 s, level 86, ${state}, 33 monsters`)).toBe(true);
  });

  test("the trail's run line is the format Game.ts's run fact writes", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("if (!world) return `none (${this.state})`;");
    expect(game).toContain('in the Rogue Encampment, ${this.state}`');
  });
});
