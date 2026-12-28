// HOR-357: without the extraction's automap art (the website's mirror, an older desktop install) the automap draws
// exactly what HOR-336 drew. tests/automap-hor336.json is what HOR-336's automap.ts drew for this walk, every Graphics
// in the order drawn with its place on the screen, written by HOR-336's own code; this walk must draw the same today,
// but for unique gear's mark, a breathing gold star in a layer of its own since HOR-2530.
import { Container, Graphics } from 'pixi.js';
import { expect, test } from 'vitest';
import { Automap, type AutomapScene, type Landmark } from '../src/game/automap.ts';
import type { Enemy, Pickup, World } from '../src/game/types.ts';

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Every Graphics under `root` that draws something, in drawing order, with where it lands and what it draws. */
function drawn(root: Container) {
  const out: unknown[] = [];
  const walk = (node: Container, x: number, y: number, sx: number, sy: number, alpha: number, shown: boolean) => {
    const nx = x + node.position.x * sx;
    const ny = y + node.position.y * sy;
    const nsx = sx * node.scale.x;
    const nsy = sy * node.scale.y;
    const visible = shown && node.visible && node.renderable;
    const a = alpha * node.alpha;
    if (node instanceof Graphics) {
      const instructions = node.context.instructions.map((ins) => {
        const data = ins.data as { style?: { color?: number; alpha?: number; width?: number }; path?: { instructions: { action: string; data: unknown[] }[] } };
        return [
          ins.action,
          data.style?.color,
          data.style?.alpha,
          data.style?.width,
          (data.path?.instructions ?? []).map((p) => [p.action, ...p.data.map((v) => (typeof v === 'number' ? round(v) : v))].join(' ')).join(', '),
        ];
      });
      if (instructions.length) out.push({ at: [round(nx), round(ny), round(nsx), round(nsy)], alpha: round(a), visible, blend: node.groupBlendMode, instructions });
    }
    for (const child of node.children) walk(child as Container, nx, ny, nsx, nsy, a, visible);
  };
  walk(root, 0, 0, 1, 1, 1, true);
  return out;
}

function walkScene() {
  const pickups = [
    { kind: 'chest', x: 120, y: 60, dead: false, item: null },
    { kind: 'item', x: -200, y: 100, dead: false, item: { rarity: 'unique' } },
    { kind: 'item', x: 300, y: -90, dead: false, item: { rarity: 'rare' } },
    { kind: 'gold', x: 10, y: 10, dead: false, item: null },
  ] as unknown as Pickup[];
  const enemies = [
    { rank: 'champion', x: -150, y: -60, dead: false },
    { rank: 'boss', x: 400, y: 200, dead: false },
    { rank: 'actBoss', x: 900, y: 0, dead: false },
    { rank: 'normal', x: 50, y: 50, dead: false },
  ] as unknown as Enemy[];
  const world = { act: 0, player: { x: 0, y: 0 }, view: { halfW: 640, halfH: 400 }, pickups, enemies } as unknown as World;
  const landmarks: Landmark[] = [
    { x: 500, y: 100, block: 30, wall: false },
    { x: -420, y: 240, block: 12, wall: false },
    { x: 960, y: 80, block: 0, wall: true },
    { x: 1040, y: 120, block: 0, wall: true },
    { x: 1120, y: 80, block: 0, wall: true },
  ];
  const scenery = { laidOut: 1, landmarks: () => landmarks };
  const scene: AutomapScene = { world, shrines: [{ x: -300, y: -150 }], portals: [{ x: 700, y: 300 }], scenery };
  return { world, scene, scenery };
}

test("with no automap art it draws what HOR-336's automap drew", async () => {
  const map = new Automap(null);
  const { world, scene, scenery } = walkScene();
  map.toggle();
  const frames: unknown[] = [];
  // A walk east and south, the scenery laid out again on the way, at the automap's update rate.
  for (let step = 0; step < 6; step++) {
    world.player.x = step * 700;
    world.player.y = step * 260;
    if (step === 3) scenery.laidOut = 2;
    map.render(scene, 1280, 800, 1.6, true, step * 500);
    frames.push(drawn(map.view));
  }
  await expect(JSON.stringify(frames, null, 1)).toMatchFileSnapshot('./automap-hor336.json');
});
