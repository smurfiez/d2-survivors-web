// A hero sent onto something that blocks walking in the camp stops at its edge (HOR-1393). Sent onto a campfire's logs
// or a torch, she slid along their edge one way and back the next frame: moving every frame, she never counted as
// stuck, and jiggled there until a key moved her. Getting nearer is what counts (camp.ts Headway).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { closeWaysOut, decodeBlocked, Headway, slide, subtileCentre, walkable, type CampGrid } from '../src/game/camp.ts';

const town = 'public/d2/town.json';
const DT = 1 / 60;
const SPEED = 150;

/** A map `cells` wide and tall whose blocked subtiles are `blocked` ([sx, sy]). */
function grid(cells: number, blocked: [number, number][]): CampGrid {
  const w = cells * 5;
  const bits = new Uint8Array(Math.ceil((w * w) / 8));
  for (const [sx, sy] of blocked) {
    const i = sy * w + sx;
    bits[i >> 3] |= 1 << (i & 7);
  }
  return { width: cells, height: cells, blocked: bits };
}

/** A click from `from` to `to`, walked as Game.updateCamp walks it: 'arrived', 'stopped', or still 'walking' after 10 s. */
function walk(g: CampGrid, from: { x: number; y: number }, to: { x: number; y: number }) {
  let { x, y } = from;
  const headway = new Headway();
  for (let frame = 0; frame < 600; frame++) {
    const dx = to.x - x;
    const dy = to.y - y;
    const d = Math.hypot(dx, dy);
    if (d < 6) return 'arrived';
    const steps = Math.max(1, Math.ceil((SPEED * DT) / 4));
    for (let i = 0; i < steps; i++) ({ x, y } = slide(g, x, y, (dx / d) * SPEED * DT / steps, (dy / d) * SPEED * DT / steps));
    if (!headway.step(to, x, y, DT)) return 'stopped';
  }
  return 'walking';
}

// A block of blocked subtiles, the logs, in the middle of an open map.
const logs: [number, number][] = [];
for (let sx = 20; sx < 24; sx++) for (let sy = 20; sy < 24; sy++) logs.push([sx, sy]);
const map = grid(9, logs);
const onLogs = subtileCentre(21, 21);

describe('a click onto the logs', () => {
  test('stops her at their edge, from any side', () => {
    for (let a = 0; a < 16; a++) {
      const angle = (a / 16) * Math.PI * 2;
      const from = { x: onLogs.x + Math.cos(angle) * 200, y: onLogs.y + Math.sin(angle) * 100 };
      expect(walkable(map, from.x, from.y)).toBe(true);
      expect(walk(map, from, onLogs)).toBe('stopped');
    }
  });

  test('a click past them still gets there, sliding round', () => {
    const from = subtileCentre(16, 22);
    expect(walk(map, from, subtileCentre(28, 22))).toBe('arrived');
    expect(walk(map, from, subtileCentre(16, 30))).toBe('arrived');
  });

  test('a new click starts over', () => {
    const headway = new Headway();
    const to = { x: 100, y: 0 };
    expect(headway.step(to, 0, 0, DT)).toBe(true);
    for (let i = 0; i < 20; i++) headway.step(to, 0, 0, DT);
    expect(headway.step(to, 0, 0, DT)).toBe(false);
    expect(headway.step({ x: 0, y: 100 }, 0, 0, DT)).toBe(true);
  });
});

test.skipIf(!existsSync(town))("the camp's bottom-left campfire: she stops at its logs, as at every torch", () => {
  const manifest = JSON.parse(new TextDecoder().decode(readFileSync(town))) as { file: string; width: number; height: number; blocked: string; objects: { kind: string; x: number; y: number }[] };
  const camp = closeWaysOut({ width: manifest.width, height: manifest.height, blocked: decodeBlocked(manifest.blocked) }, manifest.file);
  for (const fire of manifest.objects.filter((o) => o.kind === 'torch' || o.kind === 'bonfire')) {
    for (let a = 0; a < 16; a++) {
      const angle = (a / 16) * Math.PI * 2;
      const from = { x: fire.x + Math.cos(angle) * 200, y: fire.y + Math.sin(angle) * 100 };
      if (!walkable(camp, from.x, from.y)) continue;
      expect(walk(camp, from, fire)).not.toBe('walking');
    }
  }
});
