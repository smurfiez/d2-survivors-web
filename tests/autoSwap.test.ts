// HOR-6746 (the owner, 8 Dec: "go with B", then "All lasting casts"): GAME OPTIONS' AUTO SWAP. The hero swaps to set II
// when one of its gear's lasting casts is wanted and ready (a buff running low, a curse missing on a monster in reach,
// fewer minions than her swaps kept up), and back once it has cast, or after LAND_WAIT, the missed one resting
// MISS_REST. A set II she put on herself is left alone. Off by default, kept in this browser. Which casts last:
// tests/lastingCasts.test.ts. Its replay: tests/autoSwapReplay.test.ts.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { autoSwap, autoSwapLeftOut, carriedSwapState, freshSwapState, LAND_WAIT, lastingSources, MISS_REST, nextSwap, reloadAutoSwap, RENEW_LEFT, setAutoSwap, setAutoSwapLeftOut, SWAP_REST, type CastView, type SwapView } from '../src/game/autoSwap.ts';
import { AUTO_SWAP_HINT, optionRows } from '../src/game/frontend/optionRows.ts';

const view = (over: Partial<SwapView> = {}): SwapView => ({ time: 100, free: true, set: 1, casts: [], ...over });

describe("GAME OPTIONS' AUTO SWAP (HOR-6746)", () => {
  beforeEach(() => {
    localStorage.removeItem('d2s:auto-swap');
    reloadAutoSwap();
  });
  afterEach(() => {
    localStorage.removeItem('d2s:auto-swap');
    reloadAutoSwap();
  });

  test('off by default, kept on in this browser once turned on, and off again', () => {
    expect(autoSwap()).toBe(false);
    setAutoSwap(true);
    expect(localStorage.getItem('d2s:auto-swap')).toBe('1');
    reloadAutoSwap();
    expect(autoSwap()).toBe(true);
    setAutoSwap(false);
    expect(localStorage.getItem('d2s:auto-swap')).toBeNull();
    reloadAutoSwap();
    expect(autoSwap()).toBe(false);
  });

  test('GAME OPTIONS has its line under PULL LOOT and AUTO OPEN CHESTS, in a run too, with a short hint', () => {
    for (const where of [
      { inGame: false, updates: false, files: true },
      { inGame: false, updates: true, files: false },
      { inGame: true, updates: false, files: true },
    ]) {
      const rows = optionRows('game', where);
      const at = rows.findIndex((row) => row.toggle === 'swap');
      expect(rows[at]).toEqual({ label: 'AUTO SWAP', toggle: 'swap', hint: AUTO_SWAP_HINT });
      expect(rows[at - 1].label).toBe('AUTO OPEN CHESTS');
      expect(rows[at - 2].label).toBe('PULL LOOT');
    }
    expect(AUTO_SWAP_HINT.length).toBeLessThanOrEqual(30);
  });
});

const buff = (over: Partial<CastView & { kind: 'buff' }> = {}): CastView => ({ id: 'battleOrders', kind: 'buff', readyAt: 0, castMark: 0, left: 60, ...over });
const curse = (over: Partial<CastView & { kind: 'curse' }> = {}): CastView => ({ id: 'battleCry', kind: 'curse', readyAt: 0, castMark: 0, missing: false, ...over });
const summon = (over: Partial<CastView & { kind: 'summon' }> = {}): CastView => ({ id: 'raiseSkeleton', kind: 'summon', readyAt: 0, castMark: 0, up: 0, ...over });

describe('when AUTO SWAP swaps', () => {
  test('nothing while every buff has time left and no monster wants the curse', () => {
    expect(nextSwap(view({ casts: [buff(), curse()] }), freshSwapState())).toBeNull();
  });

  test('out for a buff running low, back once it has cast', () => {
    const state = freshSwapState();
    expect(nextSwap(view({ casts: [buff({ left: RENEW_LEFT - 1 })] }), state)).toBe('out');
    expect(state.out?.wanted).toEqual(['battleOrders']);
    // On set II, not cast yet: she waits.
    expect(nextSwap(view({ set: 2, time: 100.5, casts: [buff({ left: RENEW_LEFT - 1 })] }), state)).toBeNull();
    // Cast: its recharge moved on.
    expect(nextSwap(view({ set: 2, time: 100.6, casts: [buff({ castMark: 105 })] }), state)).toBe('back');
    expect(state.out).toBeNull();
    expect(state.rest).toEqual({});
  });

  test('back on set I, she swaps out again no sooner than SWAP_REST, whatever comes ready (HOR-9293)', () => {
    const state = freshSwapState();
    expect(nextSwap(view({ casts: [curse({ missing: true })] }), state)).toBe('out');
    expect(nextSwap(view({ set: 2, time: 100.1, casts: [curse({ castMark: 103 })] }), state)).toBe('back');
    // A new monster walks into reach and another cast comes ready at once: she waits out the rest.
    const wanted = [curse({ missing: true, castMark: 103 }), buff({ left: RENEW_LEFT - 1 })];
    expect(nextSwap(view({ time: 100.1, casts: wanted }), state)).toBeNull();
    expect(nextSwap(view({ time: 100.1 + SWAP_REST - 0.05, casts: wanted }), state)).toBeNull();
    expect(nextSwap(view({ time: 100.1 + SWAP_REST, casts: wanted }), state)).toBe('out');
    expect(state.out?.wanted).toEqual(['battleCry', 'battleOrders']);
    // At least a second between swaps back, held at once in a run: never more than one out a second.
    expect(SWAP_REST).toBeGreaterThanOrEqual(1);
  });

  test('out for a buff that is not on her at all', () => {
    expect(nextSwap(view({ casts: [buff({ id: 'enchant', left: -Infinity })] }), freshSwapState())).toBe('out');
  });

  test('out for a curse when a monster in reach is not under it, never before its cast is ready', () => {
    expect(nextSwap(view({ casts: [curse({ missing: true })] }), freshSwapState())).toBe('out');
    expect(nextSwap(view({ casts: [curse({ missing: true, readyAt: 101 })] }), freshSwapState())).toBeNull();
  });

  test('summons: out while each swap raised one more, then only once one falls', () => {
    const state = freshSwapState();
    let mark = 0;
    // None standing: out; the cast raises one.
    const round = (up: number, raised: boolean, time: number) => {
      expect(nextSwap(view({ time, casts: [summon({ up, castMark: mark })] }), state)).toBe('out');
      if (raised) mark += 10;
      return nextSwap(view({ set: 2, time: time + (raised ? 0.5 : LAND_WAIT), casts: [summon({ up: raised ? up + 1 : up, castMark: mark })] }), state);
    };
    expect(round(0, true, 100)).toBe('back');
    expect(state.full.raiseSkeleton).toBe(1);
    expect(state.growing.raiseSkeleton).toBe(true);
    // One more while the last raised one.
    expect(round(1, true, 110)).toBe('back');
    expect(state.full.raiseSkeleton).toBe(2);
    // Her most: the cast raises none, and it rests.
    expect(round(2, false, 120)).toBe('back');
    expect(state.growing.raiseSkeleton).toBe(false);
    expect(state.rest.raiseSkeleton).toBe(120 + LAND_WAIT + MISS_REST);
    // Both standing: nothing, rested or not.
    expect(nextSwap(view({ time: 200, casts: [summon({ up: 2, castMark: mark })] }), state)).toBeNull();
    // One fell: out again.
    expect(nextSwap(view({ time: 200, casts: [summon({ up: 1, castMark: mark })] }), state)).toBe('out');
  });

  test('never while she is not free to swap (a hand full, a screen open, dead)', () => {
    expect(nextSwap(view({ free: false, casts: [curse({ missing: true })] }), freshSwapState())).toBeNull();
  });

  test('back after LAND_WAIT when the cast never came, and that cast rests MISS_REST', () => {
    const state = freshSwapState();
    const c = [curse({ missing: true })];
    expect(nextSwap(view({ casts: c }), state)).toBe('out');
    expect(nextSwap(view({ set: 2, time: 100 + LAND_WAIT - 0.1, casts: c }), state)).toBeNull();
    expect(nextSwap(view({ set: 2, time: 100 + LAND_WAIT, casts: c }), state)).toBe('back');
    expect(state.rest.battleCry).toBe(100 + LAND_WAIT + MISS_REST);
    expect(nextSwap(view({ time: 100 + LAND_WAIT + 1, casts: c }), state)).toBeNull();
    expect(nextSwap(view({ time: 100 + LAND_WAIT + MISS_REST, casts: c }), state)).toBe('out');
  });

  test('one swap for every cast wanted at once, back once all have cast', () => {
    const state = freshSwapState();
    expect(nextSwap(view({ casts: [buff({ left: 1 }), curse({ missing: true })] }), state)).toBe('out');
    expect(state.out?.wanted).toEqual(['battleOrders', 'battleCry']);
    expect(nextSwap(view({ set: 2, time: 100.5, casts: [buff({ castMark: 105 }), curse({ missing: true })] }), state)).toBeNull();
    expect(nextSwap(view({ set: 2, time: 100.6, casts: [buff({ castMark: 105 }), curse({ castMark: 106 })] }), state)).toBe('back');
  });

  test('waits to swap back while she is not free', () => {
    const state = freshSwapState();
    nextSwap(view({ casts: [curse({ missing: true })] }), state);
    const cast = [curse({ castMark: 106 })];
    expect(nextSwap(view({ set: 2, free: false, casts: cast }), state)).toBeNull();
    expect(nextSwap(view({ set: 2, casts: cast }), state)).toBe('back');
  });

  test('a set II she put on herself is hers: nothing swaps her back', () => {
    expect(nextSwap(view({ set: 2, casts: [curse({ missing: true }), buff({ left: -Infinity })] }), freshSwapState())).toBeNull();
  });

  test('her own W back to set I while it waits ends the wait', () => {
    const state = freshSwapState();
    nextSwap(view({ casts: [curse({ missing: true })] }), state);
    expect(nextSwap(view({ set: 1, time: 101, casts: [curse()] }), state)).toBeNull();
    expect(state.out).toBeNull();
  });
});

// HOR-9418: a run that ended while AUTO SWAP had her on set II for a cast left the save on set II; the next run, starting
// AUTO SWAP afresh, read it as her choice and never swapped back.
describe('a swap AUTO SWAP left waiting as a run ended (HOR-9418)', () => {
  const softcore = 'd2-survivors/save/v1';
  const hardcore = 'd2-survivors/hc/v1';
  afterEach(() => {
    for (const save of [undefined, softcore, hardcore]) for (const cls of ['sorceress', 'amazon']) setAutoSwapLeftOut(cls, false, save);
  });

  test('the next run on set II swaps back on her first free tick, waiting for no cast', () => {
    setAutoSwapLeftOut('sorceress', true);
    const state = carriedSwapState(2, 'sorceress');
    expect(nextSwap(view({ set: 2, free: false, time: 0, casts: [curse({ missing: true })] }), state)).toBeNull();
    expect(nextSwap(view({ set: 2, time: 0.1, casts: [curse({ missing: true })] }), state)).toBe('back');
    expect(state.out).toBeNull();
    expect(state.rest).toEqual({});
    // Back on set I, AUTO SWAP goes on as ever.
    expect(nextSwap(view({ time: 0.1 + SWAP_REST, casts: [curse({ missing: true })] }), state)).toBe('out');
  });

  test('a run that starts on set I has nothing waiting, and the mark is forgotten', () => {
    setAutoSwapLeftOut('sorceress', true);
    const state = carriedSwapState(1, 'sorceress');
    expect(state.out).toBeNull();
    expect(autoSwapLeftOut('sorceress')).toBe(false);
    expect(nextSwap(view({ casts: [curse()] }), state)).toBeNull();
  });

  test('a set II she put on herself stays across runs', () => {
    const state = carriedSwapState(2, 'sorceress');
    expect(nextSwap(view({ set: 2, casts: [curse({ missing: true })] }), state)).toBeNull();
  });

  test('this browser keeps which heroes AUTO SWAP left on set II', () => {
    expect(autoSwapLeftOut('sorceress')).toBe(false);
    setAutoSwapLeftOut('sorceress', true);
    expect(autoSwapLeftOut('sorceress')).toBe(true);
    expect(autoSwapLeftOut('amazon')).toBe(false);
    setAutoSwapLeftOut('sorceress', false);
    expect(autoSwapLeftOut('sorceress')).toBe(false);
  });

  test("each save keeps its own: a mark in one never swaps back the other's hero, nor does a W there forget it", () => {
    setAutoSwapLeftOut('sorceress', true, softcore);
    expect(autoSwapLeftOut('sorceress', hardcore)).toBe(false);
    expect(carriedSwapState(2, 'sorceress', hardcore).out).toBeNull();
    // Her own W in the other save, and a run there on set I, leave the first save's mark alone.
    setAutoSwapLeftOut('sorceress', false, hardcore);
    carriedSwapState(1, 'sorceress', hardcore);
    expect(autoSwapLeftOut('sorceress', softcore)).toBe(true);
    expect(carriedSwapState(2, 'sorceress', softcore).out).not.toBeNull();
  });
});

describe("set II's lasting casts", () => {
  test("another class's line is an oskill, her own class's reads as hers, charges keep their stat; procs, a passive's line and what doesn't last are none", () => {
    const stats = { 'oskill:battleOrders': 5, 'oskill:battleCry': 1, 'charge:battleCry:4': 20, 'proc:battleCry:5:10': 1, 'oskill:teleport': 1, 'charge:teleport:3': 10, 'charge:enchant:23': 30, 'oskill:enchant': 2, enhancedDamage: 200 };
    const passive = (id: string) => id === 'enchant';
    const lasting = (id: string) => ['battleOrders', 'battleCry', 'enchant'].includes(id);
    expect(lastingSources(stats, lasting, () => false, passive)).toEqual({ battleOrders: ['oskill:battleOrders'], battleCry: ['oskill:battleCry', 'charge:battleCry:4'], enchant: ['charge:enchant:23'] });
    expect(lastingSources(stats, lasting, () => true, passive)).toEqual({ battleOrders: ['own:battleOrders'], battleCry: ['own:battleCry', 'charge:battleCry:4'], enchant: ['charge:enchant:23'] });
    expect(lastingSources({ 'skill:battleOrders': 3 }, lasting, () => true, passive)).toEqual({ battleOrders: ['own:battleOrders'] });
    expect(lastingSources({ 'skill:battleOrders': 3 }, lasting, () => false, passive)).toEqual({});
  });
});
