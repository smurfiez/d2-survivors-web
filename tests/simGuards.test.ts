import { describe, expect, test } from 'vitest';
import { clampMoveVector, isIllegalMoveVector, createScreenGuard, stripDebugHandles } from '../src/game/anticheatGuards.ts';

describe('anticheat guards', () => {
  test('clampMoveVector maps non-finite to zero and normalizes over-length vectors', () => {
    expect(clampMoveVector({ x: NaN, y: 1 })).toEqual({ x: 0, y: 0 });
    expect(clampMoveVector({ x: Infinity, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(clampMoveVector({ x: 3, y: 4 })).toEqual({ x: 0.6, y: 0.8 });
    expect(clampMoveVector({ x: 0.5, y: 0 })).toEqual({ x: 0.5, y: 0 });
  });
  test('isIllegalMoveVector detects adaptivehack values', () => {
    expect(isIllegalMoveVector({ x: 2, y: 0 })).toBe(true);
    expect(isIllegalMoveVector({ x: NaN, y: 0 })).toBe(true);
    expect(isIllegalMoveVector({ x: 0.6, y: 0.8 })).toBe(false);
    expect(isIllegalMoveVector({ x: 1.005, y: 0 })).toBe(false);
  });
  test('createScreenGuard rejects stale pick after modal close', () => {
    const g = createScreenGuard();
    expect(g.consume('levelUp', () => 42)).toEqual({ ok: false, fault: 'stale_screen_cmd' });
    g.open('levelUp', 2);
    expect(g.consume('levelUp', () => 42)).toEqual({ ok: true, value: 42 });
    g.close();
    expect(g.consume('levelUp')).toEqual({ ok: false, fault: 'stale_screen_cmd' });
    expect(g.activeModal).toBeNull();
    expect(g.pendingPicks).toBe(0);
  });
  test('stripDebugHandles removes __d2game only in prod', () => {
    const dev = { __d2game: {} };
    stripDebugHandles(dev, false);
    expect('__d2game' in dev).toBe(true);
    const prod = { __d2game: {} };
    stripDebugHandles(prod, true);
    expect('__d2game' in prod).toBe(false);
  });
});
