// keepOutOfPools' skip of a monster too far from a pool to be pushed out of it or turned at its edge (HOR-9403): every
// body where the loop as it was would leave it, to the last bit, over fields of monsters round the pools, near their
// edges and at the reach where the skip begins.
import { describe, expect, test } from 'vitest';
import { keepOutOfPools, poolsNear } from '../src/game/craftRun.ts';
import { SimMath } from '../src/game/simMath.ts';
import type { World } from '../src/game/types.ts';

const FLOOR_Y = 2;
const SLIDE = 1;

/** pushOut as craftRun.ts keeps it. */
function pushOut(body: { x: number; y: number }, pool: { x: number; y: number; r: number }, min: number) {
  const dx = body.x - pool.x;
  const dy = (body.y - pool.y) * FLOOR_Y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return null;
  const d = Math.sqrt(d2) || 1;
  const n = d2 ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
  body.x = pool.x + n.x * min;
  body.y = pool.y + (n.y * min) / FLOOR_Y;
  return n;
}

/** keepOutOfPools before HOR-9403: every monster worked out against every pool near her. */
function reference(world: any, dt: number) {
  const craft = world.craft;
  const { player } = world;
  if (!craft.placed) {
    craft.origin = { x: player.x, y: player.y };
    craft.placed = true;
  }
  const near = poolsNear(craft, player.x, player.y, 1800);
  if (!near.length) return;
  for (const p of near) pushOut(player, p, p.r + player.radius);
  for (const e of world.enemies) {
    if (e.dead || e.rank === 'breakable' || e.retiring || e.heading) continue;
    for (const p of near) {
      const dx = player.x - e.x;
      const dy = (player.y - e.y) * FLOOR_Y;
      const along = ((p.x - e.x) * dx + (p.y - e.y) * FLOOR_Y * dy) / (dx * dx + dy * dy || 1);
      const cx = e.x + dx * along - p.x;
      const cy = (e.y - p.y) * FLOOR_Y + dy * along;
      const ahead = along > 0 && along < 1 && cx * cx + cy * cy < (p.r + e.radius) ** 2;
      const edge = SimMath.hypot(e.x - p.x, (e.y - p.y) * FLOOR_Y) - p.r - e.radius;
      const n = pushOut(e, p, p.r + e.radius * 0.7) ?? (ahead && edge < 40 ? { x: (e.x - p.x) / (p.r + edge + e.radius), y: ((e.y - p.y) * FLOOR_Y) / (p.r + edge + e.radius) } : null);
      if (!n) continue;
      const side = Math.sign(-n.y * dx + n.x * dy) || 1;
      const step = e.speed * SLIDE * dt;
      e.x += -n.y * side * step;
      e.y += (n.x * side * step) / FLOOR_Y;
      e.sprite.position.set(e.x, e.y);
      e.sprite.zIndex = e.y;
    }
  }
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

/** A field round her: monsters anywhere, many of them on a pool's edge or at the skip's reach from it. */
function field(seed: number) {
  const r = rng(seed);
  const craft = { state: { seed: Math.floor(r() * 2 ** 31) }, origin: { x: 0, y: 0 }, placed: true };
  const player = { x: (r() - 0.5) * 3000, y: (r() - 0.5) * 1500, radius: 16 };
  const pools = poolsNear(craft as never, player.x, player.y, 1800);
  const enemies = [];
  for (let i = 0; i < 200; i++) {
    const radius = 8 + r() * 32;
    let x = player.x + (r() - 0.5) * 3000;
    let y = player.y + (r() - 0.5) * 1500;
    const p = pools.length && r() < 0.7 ? pools[Math.floor(r() * pools.length)] : null;
    if (p) {
      // From inside it to past the skip's reach, the reach itself (p.r + radius + 41) and its neighbours among them.
      const a = r() * Math.PI * 2;
      const at = r() < 0.3 ? p.r + radius + 41 + (r() - 0.5) * 1e-9 : p.r * 0.5 + r() * (radius + 120);
      x = p.x + Math.cos(a) * at;
      y = p.y + (Math.sin(a) * at) / FLOOR_Y;
    }
    const sprite = { position: { set() {} }, zIndex: 0 };
    enemies.push({ x, y, radius, speed: 40 + r() * 200, dead: r() < 0.05, rank: 'normal', retiring: false, heading: null, sprite });
  }
  return { craft, player, enemies, merc: null };
}

describe('keepOutOfPools (HOR-9403): the far skip leaves every body where the full loop would', () => {
  test('fields round the pools, frame after frame, to the last bit', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const a = field(seed);
      const b = field(seed);
      for (let frame = 0; frame < 30; frame++) {
        keepOutOfPools(a as unknown as World, 1 / 30);
        reference(b, 1 / 30);
        // Each monster walks a little toward her between frames, as the game moves them.
        for (const w of [a, b]) for (const e of w.enemies) {
          e.x += (w.player.x - e.x) * 0.01;
          e.y += (w.player.y - e.y) * 0.01;
        }
      }
      expect(a.enemies.map((e) => [e.x, e.y])).toEqual(b.enemies.map((e) => [e.x, e.y]));
      expect([a.player.x, a.player.y]).toEqual([b.player.x, b.player.y]);
    }
  });
});
