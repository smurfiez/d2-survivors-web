// HOR-3607: on a browser with no WebGL the game draws with Pixi's Canvas2D renderer, which skips filters, and the
// hero's shadow, faded by an AlphaFilter, drew solid black there (HOR-3530's player). There it fades by its own alpha.
import { readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { expect, test } from 'vitest';
import type { Art } from '../src/game/art.ts';
import { Shadows } from '../src/game/shadows.ts';
import type { World } from '../src/game/types.ts';

test("on the Canvas2D renderer the hero's shadow is half-transparent by its alpha, with no filter", () => {
  const art = { player: Texture.WHITE, enemies: {}, pickups: { chest: Texture.WHITE } } as unknown as Art;
  const shadows = new Shadows(art, true);
  const hero = Object.assign(new Container(), { shadow: new Container() });
  const world = { player: { x: 0, y: 0, sprite: hero }, view: { halfW: 400, halfH: 300 }, corpses: [], pickups: [], enemies: [] } as unknown as World;
  shadows.render(world, new Container());
  expect(hero.shadow.parent).toBe(shadows.view);
  expect(hero.shadow.alpha).toBe(0.5);
  expect(hero.shadow.filters ?? []).toHaveLength(0);
  expect(hero.shadow.tint).toBe(0x000000);
});

test('the game tells the shadows which renderer draws them', () => {
  const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
  expect(game).toContain("new Shadows(this.art, app.renderer.name === 'canvas')");
});
