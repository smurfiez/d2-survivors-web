// HOR-1642: a hero on the dirt by Akara's tent sent Akara behind it. A wall is drawn over the hero
// when she stands behind it (campView.ts stackWalls): its depth goes just past hers. Akara stands in front of her
// tent's wall, nearer than it but not as near as a hero just behind it, so the wall lifted over the hero went over Akara
// too. Now one of the camp's people in front of a wall lifted over the hero is lifted over it as well, as D2 draws her
// in front of her tent whoever stands behind it.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
// A map cell is 5 subtiles a side (camp.ts SUBTILES).
const SUBTILES = 5;
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => ({ lit: true }),
}));
const { CampView } = await import('../src/game/campView.ts');

describe("Akara stays in front of her tent's wall (HOR-1642)", () => {
  const figure = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 26, 73) });
  const anim: Anim = { frames: Array.from({ length: 8 }, () => [figure]), directions: 8, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.9, fps: 10 };
  const size = 200;
  const width = size * SUBTILES;
  const blocked = new Uint8Array(Math.ceil((width * width) / 8));
  // The wall's footing: the subtile (209, 49) of its cell, its middle at (2560, 2032), the cell's southmost.
  const i = 49 * width + 209;
  blocked[i >> 3] |= 1 << (i & 7);
  const map = { width: size, height: size, blocked };
  const wall = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 160, 120) });
  const art = {
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [], pieces: [{ sheet: 0, x: 2560, y: 2000, layer: 'wall' }], blocked: '', objects: [], npcs: [{ id: 'akara', name: 'Akara', x: 2600, y: 2020, NU: {} }] },
    map,
    grid: map,
    looks: [{ frames: [wall], anchorX: 0.5, anchorY: 1, fps: 0 }],
    npcs: new Map([['akara', anim]]),
    animals: new Map(),
    cain: null,
    alert: null,
  };

  test('the hero just behind the wall: it goes over her, and Akara over it', () => {
    const layer = new Container();
    const view = new CampView(art as never, { layer } as unknown as World);
    const wallSprite = layer.children.find((c) => c instanceof Sprite && c.texture === wall)!;
    const akara = view.npc('akara')!.sprite;
    // Away from it: the wall at its own depth, Akara in front of it.
    view.update({ x: 2200, y: 2400 }, 0, null);
    expect(wallSprite.zIndex).toBe(2000);
    expect(akara.zIndex).toBeGreaterThan(wallSprite.zIndex);
    // On the dirt behind it, nearer than Akara is: the wall over the hero, and Akara still over the wall.
    const hero = { x: 2560, y: 2030 };
    view.update(hero, 0, null);
    expect(wallSprite.zIndex).toBeGreaterThan(hero.y);
    expect(akara.zIndex).toBeGreaterThan(wallSprite.zIndex);
    // Off it again: back to her own depth.
    view.update({ x: 2200, y: 2400 }, 0, null);
    expect(akara.zIndex).toBe(2020);
  });
});
