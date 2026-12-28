// HOR-8715: at high Faster Cast Rate several Grim Wards stand at once, and each one's half-second scare sent the same
// monster a new way, so it zigzagged between the totems and fled on and on. The owner (28 Nov): overlapping totems
// don't stack their scare; a monster fleeing one ward isn't sent off by another until its flight ends, and one ward
// works as before.
import { describe, expect, test } from 'vitest';
// castWorld first: it loads skills.ts before the class modules, as the game does.
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { wardsOf } from '../src/game/classes/barbarian.ts';
import type { World } from '../src/game/types.ts';

/** Two wards a little apart, from two casts at a pack moved between them, and a monster standing within both. */
function twoWards() {
  const pack = Array.from({ length: 4 }, (_, i) => dummy(170 + (i % 2) * 14, -7 + Math.floor(i / 2) * 14));
  const world = castWorld('barbarian', pack);
  castOnce(world, build({ grimWard: 8 }), 'grimWard', 0.1);
  for (const e of pack) e.y += 90;
  castOnce(world, build({ grimWard: 8 }), 'grimWard', 0.1);
  // The pack gone, so only the probe stands among the totems.
  for (const e of pack) e.dead = true;
  const wards = wardsOf(world);
  expect(wards.length).toBe(2);
  const probe = dummy((wards[0].x + wards[1].x) / 2 + 30, (wards[0].y + wards[1].y) / 2);
  world.enemies.push(probe);
  return { world, wards, probe };
}

/** The probe's headings, a frame at a time, for `seconds` of the wards standing (no skill cast meanwhile). */
function headings(world: World, probe: Dummy, seconds: number) {
  const seen: { x: number; y: number }[] = [];
  castOnce(world, build({}), 'grimWard', seconds, () => {
    if (probe.heading) seen.push({ ...probe.heading });
  });
  return seen;
}

describe('overlapping Grim Wards act as one (HOR-8715)', () => {
  test('a monster within two wards flees one way, never sent off anew by the other while it runs', () => {
    const { world, probe } = twoWards();
    const seen = headings(world, probe, 3);
    expect(seen.length).toBeGreaterThan(100);
    // One way all along: every heading within a hair of the first.
    for (const h of seen) expect(h.x * seen[0].x + h.y * seen[0].y).toBeGreaterThan(0.999);
  });

  test("one ward's scare is as before: a monster in its reach stays frightened, away from it, while it stands", () => {
    const pack = Array.from({ length: 4 }, (_, i) => dummy(170 + (i % 2) * 14, -7 + Math.floor(i / 2) * 14));
    const world = castWorld('barbarian', pack);
    castOnce(world, build({ grimWard: 8 }), 'grimWard', 0.1);
    const [ward] = wardsOf(world);
    for (const e of pack) e.dead = true;
    const probe = dummy(ward.x + 40, ward.y);
    world.enemies.push(probe);
    // From the ward's next pulse (within half a second) to the end, every frame frightened, and away from the totem.
    const seen: boolean[] = [];
    castOnce(world, build({}), 'grimWard', 4, () => seen.push(!!probe.heading && probe.heading.x > 0.999));
    const from = seen.indexOf(true);
    expect(from).toBeGreaterThanOrEqual(0);
    expect(from).toBeLessThanOrEqual(31);
    expect(seen.slice(from).every(Boolean)).toBe(true);
  });

  test('once its flight from one ward ends, another ward standing can scare it again', () => {
    const { world, wards, probe } = twoWards();
    headings(world, probe, 0.6);
    const first = { ...probe.heading! };
    // The first ward falls; the probe's flight from it runs out, and the second, still standing, takes it up.
    const fromWard = (w: { x: number; y: number }) => {
      const away = { x: probe.x - w.x, y: probe.y - w.y };
      return (first.x * away.x + first.y * away.y) / Math.hypot(away.x, away.y) > 0.999;
    };
    const [a, b] = wards as { until: number; x: number; y: number }[];
    const fled = fromWard(a) ? a : b;
    const other = fled === a ? b : a;
    expect(fromWard(fled)).toBe(true);
    expect(fromWard(other)).toBe(false);
    fled.until = world.time;
    other.until = world.time + 10;
    const seen = headings(world, probe, 3);
    const last = seen[seen.length - 1];
    const away = { x: probe.x - other.x, y: probe.y - other.y };
    expect((last.x * away.x + last.y * away.y) / Math.hypot(away.x, away.y)).toBeGreaterThan(0.999);
  });
});
