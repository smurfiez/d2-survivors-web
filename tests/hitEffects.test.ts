// HOR-4951: D2's hit overlays (the element of the blow that makes a monster flinch, knocks it back or kills it) and its
// burning, from a pool of their own with their own caps, apart from the skills' missiles.
import { readFileSync } from 'node:fs';
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { damageEnemy, groundTick } from '../src/game/combat.ts';
import { BURN_LINGER, BURNING, burn, COSMETIC_CAP, COSMETIC_SHEETS, cosmeticCount, HIT_OVERLAY, hitClassOf, playing, spawnCosmetic, updateCosmetics } from '../src/game/cosmetics.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** A D2 overlay of `frames` frames at 25 a second, as the extract would give, its frames its own. */
const sheet = (frames: number) =>
  ({ frames: [Array.from({ length: frames }, () => new Texture({ source: Texture.EMPTY.source }))], directions: 1, framesPerDirection: frames, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: null, explosion: null, overlay: null, light: null }) as unknown as MissileAnim;

function world(enemies: Enemy[] = [dummy(120, 0)]) {
  const w = castWorld('sorceress', enemies);
  for (const name of COSMETIC_SHEETS) w.art.missiles[name] = sheet(8);
  return w;
}

/** The overlays playing, by name. */
const shown = (w: World) =>
  w.layer.children.map((s) => Object.entries(w.art.missiles).find(([, a]) => a.frames[0].includes((s as unknown as { texture: Texture }).texture))?.[0]);

describe('the hit class', () => {
  test("is the blow's element, then thorns, then a Crushing Blow's; poison, magic and a plain blow draw none", () => {
    expect(hitClassOf('fire', 'fireBall', false)).toBe('fire');
    expect(hitClassOf('cold', null, true)).toBe('cold');
    expect(hitClassOf('lightning', 'thorns (gear)', false)).toBe('lightning');
    expect(hitClassOf('physical', 'thorns', false)).toBe('thorns');
    expect(hitClassOf('physical', 'thorns (gear)', true)).toBe('thorns');
    expect(hitClassOf('physical', 'bash', true)).toBe('crush');
    expect(hitClassOf(null, null, true)).toBe('crush');
    expect(hitClassOf(null, 'jab', false)).toBeNull();
    expect(hitClassOf('poison', null, true)).toBeNull();
    expect(hitClassOf('magic', 'boneSpear', true)).toBeNull();
  });

  test("draws D2's overlay for each", () => {
    expect(HIT_OVERLAY).toEqual({ fire: 'fire_hit', cold: 'ice_explode', lightning: 'lightning', crush: 'doubledamage1', thorns: 'hit_thorns' });
    expect(COSMETIC_SHEETS).toContain(BURNING);
  });
});

describe('on a monster that flinches or dies', () => {
  test('a killing blow of fire plays fire_hit where it fell, once through', () => {
    // A summoned one: its kill rolls no drop, whose label wants a canvas.
    const e = Object.assign(dummy(120, 0), { summoned: true });
    const w = world([e]);
    e.life = 50;
    w.element = 'fire';
    damageEnemy(w, e, 100);
    expect(e.dead).toBe(true);
    expect(playing(w, 'hit')).toBe(1);
    // Eight frames at 25 a second.
    updateCosmetics(w, 0.3);
    expect(playing(w, 'hit')).toBe(1);
    updateCosmetics(w, 0.05);
    expect(playing(w, 'hit')).toBe(0);
    expect(w.layer.children).toHaveLength(0);
  });

  test("a blow that makes it flinch plays its element's; one too small to, or a plain one, plays none", () => {
    const e = dummy(120, 0);
    e.anims = { GH: sheet(4) } as unknown as Enemy['anims'];
    const w = world([e]);
    w.element = 'cold';
    damageEnemy(w, e, 10);
    expect(playing(w, 'hit')).toBe(0);
    damageEnemy(w, e, e.maxLife / 4);
    expect(e.mode).toBe('hit');
    expect(playing(w, 'hit')).toBe(1);
    // Already flinching: no new one.
    damageEnemy(w, e, e.maxLife / 4);
    expect(playing(w, 'hit')).toBe(1);
    expect(shown(w)).toEqual(['ice_explode']);
  });

  test('are capped, apart from the skills', () => {
    const w = world();
    for (let i = 0; i < COSMETIC_CAP.hit + 10; i++) spawnCosmetic(w, 'hit', 'fire_hit', i, 0);
    expect(playing(w, 'hit')).toBe(COSMETIC_CAP.hit);
    expect(w.missiles).toHaveLength(0);
    // The cap is the kind's own: burning still has room.
    expect(spawnCosmetic(w, 'burning', BURNING, 0, 0, { until: 1 })).not.toBeNull();
  });

  test('play nothing without their art', () => {
    const w = castWorld('sorceress');
    expect(spawnCosmetic(w, 'hit', 'fire_hit', 0, 0)).toBeNull();
    expect(cosmeticCount(w)).toBe(0);
  });

  test("used sprites are taken again rather than made anew", () => {
    const w = world();
    const first = spawnCosmetic(w, 'hit', 'fire_hit', 0, 0)!;
    updateCosmetics(w, 1);
    const again = spawnCosmetic(w, 'hit', 'fire_hit', 0, 0)!;
    expect(again.sprite).toBe(first.sprite);
  });
});

describe('burning', () => {
  test('a fire burning under a monster sets it alight while it stands in it, and a moment after', () => {
    const e = dummy(120, 0);
    const w = world([e]);
    w.element = 'fire';
    groundTick(() => damageEnemy(w, e, 1));
    expect(playing(w, 'burning')).toBe(1);
    // Each tick keeps the same flames going.
    w.time += 0.25;
    groundTick(() => damageEnemy(w, e, 1));
    expect(playing(w, 'burning')).toBe(1);
    w.time += BURN_LINGER - 0.01;
    updateCosmetics(w, BURN_LINGER - 0.01);
    expect(playing(w, 'burning')).toBe(1);
    w.time += 0.02;
    updateCosmetics(w, 0.02);
    expect(playing(w, 'burning')).toBe(0);
  });

  test("a fire's blow, a cold ground or a dead monster burns nothing", () => {
    const e = dummy(120, 0);
    const w = world([e]);
    w.element = 'fire';
    damageEnemy(w, e, 1);
    w.element = 'cold';
    groundTick(() => damageEnemy(w, e, 1));
    expect(playing(w, 'burning')).toBe(0);
    burn(w, e);
    e.dead = true;
    updateCosmetics(w, 0.01);
    expect(playing(w, 'burning')).toBe(0);
  });

  test('at most COSMETIC_CAP.burning monsters burn at once', () => {
    const w = world();
    for (let i = 0; i < COSMETIC_CAP.burning + 5; i++) burn(w, dummy(i * 10, 0));
    expect(playing(w, 'burning')).toBe(COSMETIC_CAP.burning);
  });
});

test('the extraction packs every sheet the world draws, the blood green too', () => {
  // Read as text: the extractor's imports reach StormLib.
  const source = readFileSync('tools/extract-missiles.ts', 'utf8');
  const list = (name: string) => new RegExp(`export const ${name} = \\[(.*)\\];`).exec(source)![1].split(', ').map((n) => n.slice(1, -1));
  const blood = list('WORLD_BLOOD');
  expect([...list('WORLD_OVERLAYS'), ...blood, ...blood.map((n) => `${n}-green`), ...list('WORLD_ICE')].sort()).toEqual([...COSMETIC_SHEETS].sort());
});
