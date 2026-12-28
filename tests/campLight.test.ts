// HOR-3672: the camp keeps the lighting on, where it was turned off since HOR-1129. It's lit as Act I's by day, its
// bonfire and torches cast D2's lights (objects.txt 37 and 39 in ON) as Tristram's fires do, the hero carries her glow,
// and the glow goes over the camp's own floor. Leaving it gives a run its lighting back (docs/reference/camp.md).
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { campLight } from '../src/game/lighting.ts';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const { CampView } = await import('../src/game/campView.ts');

const game = new TextDecoder().decode((await import('node:fs')).readFileSync('src/game/Game.ts'));

describe("the camp's lights (HOR-3672)", () => {
  const frame = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 32, 32) });
  const look = { frames: [frame], anchorX: 0.5, anchorY: 1, fps: 0, glow: null };
  const size = 40;
  const map = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const lay = (objects: object[]) =>
    new CampView(
      { manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [{}], pieces: [], blocked: '', objects, npcs: [] }, map, grid: map, looks: [look], npcs: new Map(), animals: new Map(), cain: null } as never,
      { layer: new Container() } as unknown as World,
    );

  test("the bonfire and each torch cast D2's light; the waypoint, the stash and the banners none", () => {
    const view = lay([
      { kind: 'torch', x: 100, y: 200, sheet: 0 },
      { kind: 'bonfire', x: 300, y: 400, sheet: 0 },
      { kind: 'banner', x: 500, y: 600, sheet: 0 },
      { kind: 'waypoint', x: 700, y: 800, sheet: 0 },
      { kind: 'stash', x: 900, y: 1000, sheet: 0 },
    ]);
    expect(view.lights).toEqual([
      { x: 100, y: 200, light: { radius: 19, color: 0xffecb0 } },
      { x: 300, y: 400, light: { radius: 19, color: 0xffecb0, flicker: 4 } },
    ]);
  });

  test("Act I's light by day, its ambient a parameter for Hardcore's grim camp (HOR-3538)", () => {
    expect(campLight()).toEqual({ ambient: 0xd6d6d6, glow: 0.3, player: 0.15 });
    expect(campLight(0x404040)).toEqual({ ambient: 0x404040, glow: 0.3, player: 0.15 });
  });

  test('the camp no longer turns the lighting off, and leaving it gives a run its own back', () => {
    expect(game).not.toContain('this.lighting.enabled = false');
    expect(game).toContain('this.lighting.setting = campLight();');
    expect(game).toContain('this.lighting.fixed = view.lights;');
    const leave = game.slice(game.indexOf('  private leaveCamp() {'), game.indexOf('  private leaveCamp() {') + 2000);
    expect(leave).toContain('this.lighting.setting = null;');
    expect(leave).toContain('this.lighting.fixed = [];');
    // A run's glow lies in the world layer too, over the rooms' and stamps' floor pieces (RUN_GLOW_Z), kept as the layer
    // is emptied (clearLayer).
    expect(leave).toContain('this.lighting.glow.zIndex = RUN_GLOW_Z;');
    expect(game).toContain('this.layer.removeChild(this.lighting.glow);');
  });
});
