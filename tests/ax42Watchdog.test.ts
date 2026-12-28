// The AX42 power-on watchdog's judging (HOR-9386, server/ax42Watchdog.ts): when it calls Robot, the cap, the hold and the
// pause, with no network.
import { describe, expect, it } from 'vitest';
import {
  CAP_WINDOW_MS,
  CHECK_MS,
  DOWN_AFTER_MS,
  GIVE_UP_AFTER_MS,
  HOLD_AFTER_MS,
  PAUSE_DEFAULT_MS,
  SECOND_AFTER_MS,
  decide,
  freshState,
  maskIps,
  pauseEnd,
  pickServer,
  resetType,
  type Observation,
  type Step,
  type WatchState,
} from '../server/ax42Watchdog.ts';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 13, 2, 18, 30);
const DOWN: Observation = { api: false, replay: false, ssh: false, reference: true };
const UP: Observation = { api: true, replay: true, ssh: true, reference: true, update: null };

/** Rounds every CHECK_MS from `from` to `to` (inclusive) with one observation: the last state and every step. */
function run(state: WatchState, obs: Observation, from: number, to: number, paused: number | null = null) {
  const steps: { at: number; step: Step }[] = [];
  for (let t = from; t <= to; t += CHECK_MS) {
    const r = decide(state, obs, t, paused);
    state = r.state;
    for (const step of r.steps) steps.push({ at: t, step });
  }
  return { state, steps };
}

const resets = (steps: { at: number; step: Step }[]) => steps.filter((s) => s.step.kind === 'reset').map((s) => ({ at: s.at, stage: (s.step as { stage: number }).stage }));
const lines = (steps: { at: number; step: Step }[]) => steps.filter((s) => s.step.kind === 'say').map((s) => (s.step as { text: string }).text);

describe('decide', () => {
  it('does nothing on a blip, or on one check failing for long', () => {
    let { state, steps } = run(freshState(), DOWN, T0, T0 + DOWN_AFTER_MS - CHECK_MS);
    ({ state, steps } = run(state, UP, T0 + DOWN_AFTER_MS, T0 + DOWN_AFTER_MS + MIN));
    expect(steps).toEqual([]);
    expect(state.down).toBe(false);
    // The ssh port open while both services fail (a deploy): never down.
    expect(run(freshState(), { ...DOWN, ssh: true }, T0, T0 + 60 * MIN).steps).toEqual([]);
  });

  it('a blip restarts the count', () => {
    let { state } = run(freshState(), DOWN, T0, T0 + 4 * MIN);
    state = decide(state, { ...DOWN, replay: true }, T0 + 4.5 * MIN).state;
    const r = run(state, DOWN, T0 + 5 * MIN, T0 + 9 * MIN);
    expect(r.steps).toEqual([]);
  });

  it('down 5 min: the first call, the second 6 min later, then stops and says so, never more', () => {
    const { state, steps } = run(freshState(), DOWN, T0, T0 + 60 * MIN);
    expect(resets(steps)).toEqual([
      { at: T0 + DOWN_AFTER_MS, stage: 1 },
      { at: T0 + DOWN_AFTER_MS + SECOND_AFTER_MS, stage: 2 },
    ]);
    const said = lines(steps);
    expect(said[0]).toMatch(/isn't answering.*since 02:18 UTC \(5 min\)/);
    expect(said.filter((l) => /stops here/.test(l))).toHaveLength(1);
    expect(steps.find((s) => /stops here/.test(lines([s])[0] ?? ''))?.at).toBe(T0 + DOWN_AFTER_MS + SECOND_AFTER_MS + GIVE_UP_AFTER_MS);
    expect(state.episode?.stopped).toBe(true);
  });

  it('back up after the first call: says so, and no second call', () => {
    let { state, steps } = run(freshState(), DOWN, T0, T0 + DOWN_AFTER_MS + 2 * MIN);
    expect(resets(steps)).toHaveLength(1);
    ({ state, steps } = run(state, { ...DOWN, ssh: true }, T0 + 8 * MIN, T0 + 30 * MIN));
    expect(resets(steps)).toEqual([]);
    expect(lines(steps)[0]).toMatch(/answers again at 02:26 UTC, after 8 min down.*1 Robot call made/);
    expect(state.down).toBe(false);
    expect(state.episode).toBeNull();
  });

  it('the cap: at most 2 Robot calls in 2 h across outages', () => {
    // First outage: one call, then up.
    let { state, steps } = run(freshState(), DOWN, T0, T0 + DOWN_AFTER_MS);
    ({ state } = run(state, UP, T0 + 6 * MIN, T0 + 10 * MIN));
    // Second: one call (two in the window), then up.
    ({ state, steps } = run(state, DOWN, T0 + 20 * MIN, T0 + 25 * MIN));
    expect(resets(steps)).toHaveLength(1);
    ({ state } = run(state, UP, T0 + 26 * MIN, T0 + 30 * MIN));
    // Third, inside 2 h: nothing, and one line saying so.
    ({ state, steps } = run(state, DOWN, T0 + 40 * MIN, T0 + 100 * MIN));
    expect(resets(steps)).toEqual([]);
    expect(lines(steps).filter((l) => /already made 2 Robot calls/.test(l))).toHaveLength(1);
    // Past the window, a new outage may act again.
    ({ state } = run(state, UP, T0 + 101 * MIN, T0 + 102 * MIN));
    ({ steps } = run(state, DOWN, T0 + CAP_WINDOW_MS + 10 * MIN, T0 + CAP_WINDOW_MS + 16 * MIN));
    expect(resets(steps)).toHaveLength(1);
  });

  it('the cap holds across a restart: the state on disk carries the calls', () => {
    const { state } = run(freshState(), DOWN, T0, T0 + DOWN_AFTER_MS + SECOND_AFTER_MS);
    expect(state.actions).toHaveLength(2);
    // A fresh episode in a reloaded state (JSON round trip), still within 2 h.
    const reloaded: WatchState = { ...JSON.parse(JSON.stringify(state)), down: false, failingSince: null, episode: null };
    expect(resets(run(reloaded, DOWN, T0 + 30 * MIN, T0 + 60 * MIN).steps)).toEqual([]);
  });

  it('skips while a planned update hold covers it, and acts once it has run out', () => {
    const at = T0 + 3 * MIN;
    const back = at + 15 * MIN;
    // The notice read while the box answered.
    let { state } = run(freshState(), { ...UP, update: { at, back } }, T0 - 2 * MIN, T0 - CHECK_MS);
    const r = run(state, DOWN, T0, back + HOLD_AFTER_MS - CHECK_MS);
    expect(resets(r.steps)).toEqual([]);
    expect(lines(r.steps).filter((l) => /planned update hold/.test(l))).toHaveLength(1);
    state = r.state;
    const after = run(state, DOWN, back + HOLD_AFTER_MS, back + HOLD_AFTER_MS + MIN);
    expect(resets(after.steps)).toEqual([{ at: back + HOLD_AFTER_MS, stage: 1 }]);
  });

  it('an old notice or one cleared is no hold', () => {
    const at = T0 + 3 * MIN;
    const old = run(freshState(), { ...UP, update: { at, back: at + 60 * MIN } }, T0 - 40 * MIN, T0 - 39 * MIN).state;
    expect(resets(run(old, DOWN, T0, T0 + DOWN_AFTER_MS).steps)).toHaveLength(1);
    let cleared = run(freshState(), { ...UP, update: { at, back: at + 60 * MIN } }, T0 - 5 * MIN, T0 - 4 * MIN).state;
    cleared = run(cleared, UP, T0 - 2 * MIN, T0 - MIN).state;
    expect(resets(run(cleared, DOWN, T0, T0 + DOWN_AFTER_MS).steps)).toHaveLength(1);
  });

  it('the pause file stops it till its end', () => {
    const until = T0 + 30 * MIN;
    const r = run(freshState(), DOWN, T0, until - CHECK_MS, until);
    expect(resets(r.steps)).toEqual([]);
    expect(lines(r.steps).filter((l) => /paused till 02:48 UTC/.test(l))).toHaveLength(1);
    expect(resets(run(r.state, DOWN, until, until + MIN, until).steps)).toHaveLength(1);
  });

  it('judges nothing while the VPS itself is cut off, and counts again from when it is back', () => {
    const off = { ...DOWN, reference: false };
    let { state, steps } = run(freshState(), off, T0, T0 + 30 * MIN);
    expect(resets(steps)).toEqual([]);
    expect(lines(steps)).toHaveLength(1);
    ({ state, steps } = run(state, DOWN, T0 + 31 * MIN, T0 + 31 * MIN + DOWN_AFTER_MS - CHECK_MS));
    expect(resets(steps)).toEqual([]);
    expect(resets(run(state, DOWN, T0 + 31 * MIN + DOWN_AFTER_MS, T0 + 31 * MIN + DOWN_AFTER_MS).steps)).toHaveLength(1);
  });
});

describe('resetType', () => {
  it('the power button first, a hardware reset where the box runs or has no button, and second', () => {
    expect(resetType(1, ['power', 'power_long', 'hw', 'man'], undefined)).toBe('power');
    expect(resetType(1, ['power', 'power_long', 'hw', 'man'], 'not supported')).toBe('power');
    expect(resetType(1, ['power', 'hw'], 'running')).toBe('hw');
    expect(resetType(1, ['sw', 'hw', 'man'], undefined)).toBe('hw');
    expect(resetType(2, ['power', 'hw'], undefined)).toBe('hw');
    expect(resetType(2, ['man'], undefined)).toBeNull();
    // The first a hardware reset (Robot said running), the box off now: the button.
    expect(resetType(2, ['power', 'hw'], 'shut off', 'hw')).toBe('power');
    expect(resetType(2, ['power', 'hw'], 'running', 'hw')).toBe('hw');
    expect(resetType(2, ['power', 'hw'], 'shut off', 'power')).toBe('hw');
  });
});

describe('pickServer', () => {
  const list = [{ server: { server_number: 111, server_ip: '10.0.0.1', ip: ['10.0.0.1'] } }, { server: { server_number: 222, server_ip: '10.0.0.2', ip: ['10.0.0.2', '10.0.0.3'] } }];
  it('finds the server by its address, never a guess', () => {
    expect(pickServer(list, '10.0.0.2').server_number).toBe(222);
    expect(pickServer(list, '10.0.0.3').server_number).toBe(222);
    expect(() => pickServer(list, '10.0.0.9')).toThrow(/not acting on a guess/);
    expect(() => pickServer([{ server: { server_number: 1, server_ip: '10.0.0.9' } }, { server: { server_number: 2, server_ip: '10.0.0.9' } }], '10.0.0.9')).toThrow();
  });
});

describe('pauseEnd and maskIps', () => {
  it('a pause file: its time, else a day from its making', () => {
    expect(pauseEnd(null, T0)).toBeNull();
    expect(pauseEnd('2026-12-13T05:00:00Z\n', T0)).toBe(Date.UTC(2026, 11, 13, 5));
    expect(pauseEnd('', T0)).toBe(T0 + PAUSE_DEFAULT_MS);
  });
  it('masks addresses, leaves clock times', () => {
    expect(maskIps('box 203.0.113.45 and 2a01:4f8:c17:1234::1/64, at 02:18 UTC')).toBe('box 203.0.x.x and 2a01:4f8:x, at 02:18 UTC');
  });
});
