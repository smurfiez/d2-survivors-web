// HOR-3180 (Discord, Terror 41): Charge started its recharge and the hero didn't move, a standing Paladin deep in a pack.
// Standing, Charge ran at the nearest monster (chargeCourse), d + 24 long: with one touching him, a lunge of a few dozen
// px, and the way home skipped under CHARGE_MIN. Cast, its recharge spent, and he'd hardly moved. Now, standing, it
// runs at the nearest monster past CHARGE_MIN when there is one in reach.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';

/** Casts Charge once as he stands in `pack`; how far it took him from where he stood, at the most. */
function charge(pack: Dummy[]) {
  const w = castWorld('paladin', pack);
  const start = { x: w.player.x, y: w.player.y };
  let farthest = 0;
  let cast = false;
  castFor(w, build({ charge: 1 }), 0.8, (at) => {
    farthest = Math.max(farthest, Math.hypot(at.player.x - start.x, at.player.y - start.y));
    cast ||= pack.some((e) => e.hits.length > 0);
  });
  return { farthest, cast };
}

/** A ring of `n` monsters `r` from him. */
const ring = (n: number, r: number) => Array.from({ length: n }, (_, i) => dummy(Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, 10));

describe("a standing Paladin's Charge (HOR-3180)", () => {
  test('with monsters touching him and more further out, he charges at one past CHARGE_MIN', () => {
    const r = charge([...ring(8, 22), ...ring(12, 110)]);
    expect(r.cast).toBe(true);
    // At least CHARGE_MIN out: a charge, not a lunge.
    expect(r.farthest).toBeGreaterThanOrEqual(60);
  });

  test('with only monsters touching him, he still lunges at the nearest', () => {
    const r = charge(ring(8, 22));
    expect(r.cast).toBe(true);
    expect(r.farthest).toBeGreaterThan(0);
  });
});
