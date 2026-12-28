// HOR-3183 (Discord): Lacerator's Return modifier seemed not to work: the axe went out and didn't come back. Its six axes
// fly out through everything (comeBack), turn at RETURN_AT, about 144 px out, and come back along their way. On the way
// back they had the pierce they were thrown with, 3: thrown into a pack, the way back was spent on the first three
// monsters it met, inside the pack, and no axe came home. Now the way back passes through all it meets, as Multiple
// Shot's Return does.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { Projectile, World } from '../src/game/types.ts';

/** Casts Lacerator once with Return in a Barbarian's world of `pack`, stepping it; what its axes did. */
function throwInto(pack: Dummy[]) {
  const w: World = castWorld('barbarian', pack);
  w.player.skillMods = { whirlingAxes: 'return' };
  const seen = new Set<Projectile>();
  const home = new Set<Projectile>();
  // One cast's axes: its first six, out and (with Return) back in about 0.6 s.
  castFor(w, build({ whirlingAxes: 1 }), 1.2, (at) => {
    for (const p of at.projectiles) {
      if (seen.size < 6) seen.add(p);
      // Back by the hero: within 40 px of him, on its way home.
      if (seen.has(p) && p.age > 0.35 && Math.hypot(p.x - at.player.x, p.y - at.player.y) < 40) home.add(p);
    }
  });
  return { axes: seen.size, home: home.size, hitsBack: pack.map((e) => e.hits.length) };
}

describe("Lacerator's Return (HOR-3183)", () => {
  test('against a thin line, every axe comes home', () => {
    const line = Array.from({ length: 6 }, (_, i) => dummy(100, -75 + i * 30, 10));
    const r = throwInto(line);
    expect(r.axes).toBe(6);
    expect(r.home).toBe(6);
  });

  test('thrown into a dense pack, the axes come back out through it to him', () => {
    const pack = Array.from({ length: 30 }, (_, i) => dummy(70 + (i % 6) * 14, -35 + Math.floor(i / 6) * 14, 10));
    const r = throwInto(pack);
    expect(r.axes).toBe(6);
    expect(r.home).toBe(6);
  });
});
