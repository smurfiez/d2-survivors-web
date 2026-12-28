// HOR-4952: monsters bleed as D2's do, by monstats2 Bleed (small sprays, or large ones too) and localBlood (green), a
// spray on about a quarter of the hits that take their life, away from the blow, none of poison, at most 30 at once.
import { Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { BLEED_CHANCE, BLOOD, bleed, COSMETIC_CAP, COSMETIC_SHEETS, playing, updateCosmetics } from '../src/game/cosmetics.ts';
import { missileDirection, type MissileAnim } from '../src/game/missiles.ts';
import type { Enemy, World } from '../src/game/types.ts';

/** An 8-direction spray of 9 frames, each direction's frames its own. */
const spray = () =>
  ({
    frames: Array.from({ length: 8 }, () => Array.from({ length: 9 }, () => new Texture({ source: Texture.EMPTY.source }))),
    directions: 8,
    framesPerDirection: 9,
    anchorX: 0.5,
    anchorY: 0.5,
    fps: 25,
    blend: 'normal',
    loop: null,
    explosion: null,
    overlay: null,
    light: null,
  }) as unknown as MissileAnim;

function world(e: Enemy) {
  const w = castWorld('barbarian', [e]);
  for (const name of COSMETIC_SHEETS) w.art.missiles[name] = spray();
  return w;
}

const bleeder = (bleed?: 1 | 2, greenBlood?: true) => {
  const e = dummy(120, 0);
  Object.assign(e.type, { bleed, greenBlood });
  return e;
};

/** Which sheet each spray playing is drawn from, and its direction. */
const sprays = (w: World) =>
  w.layer.children.map((s) => {
    const texture = (s as unknown as { texture: Texture }).texture;
    const [name, anim] = Object.entries(w.art.missiles).find(([, a]) => a.frames.some((d) => d.includes(texture)))!;
    return { name, direction: anim.frames.findIndex((d) => d.includes(texture)) };
  });

/** Hits `e` until it has sprayed `n` times (each spray played out before the next), from the hero at the origin. */
function sprayed(w: World, e: Enemy, n: number) {
  const names = new Set<string>();
  for (let i = 0; i < n * 40 && names.size < 99; i++) {
    if (bleed(w, e, 0, 0)) names.add(sprays(w)[0].name);
    updateCosmetics(w, 1);
  }
  return names;
}

describe('who bleeds', () => {
  test("Bleed 1 sprays BloodSmall's two, Bleed 2 BloodLarge's too, none without it", () => {
    expect(sprayed(world(bleeder(1)), bleeder(1), 50)).toEqual(new Set(['blood1', 'blood2']));
    const big = bleeder(2);
    expect(sprayed(world(big), big, 80)).toEqual(new Set(BLOOD[2]));
    const dry = bleeder();
    expect(sprayed(world(dry), dry, 20).size).toBe(0);
  });

  test('localBlood 2 bleeds green', () => {
    const e = bleeder(1, true);
    expect(sprayed(world(e), e, 50)).toEqual(new Set(['blood1-green', 'blood2-green']));
  });
});

describe('how often', () => {
  test('about a quarter of the hits spray', () => {
    const e = bleeder(1);
    const w = world(e);
    let hits = 0;
    for (let i = 0; i < 4000; i++) {
      if (bleed(w, e, 0, 0)) hits++;
      updateCosmetics(w, 1);
    }
    expect(hits / 4000).toBeGreaterThan(BLEED_CHANCE - 0.04);
    expect(hits / 4000).toBeLessThan(BLEED_CHANCE + 0.04);
  });

  test('every hit that takes its life may spray, away from the hero; poison never does', () => {
    const e = bleeder(1);
    const w = world(e);
    for (let i = 0; i < 200 && !playing(w, 'blood'); i++) damageEnemy(w, e, 1);
    expect(playing(w, 'blood')).toBe(1);
    // The hero stands at the origin, the monster to her right: the spray flies on to the right.
    expect(sprays(w)[0].direction).toBe(missileDirection(1, 0, 8));
    updateCosmetics(w, 1);
    w.element = 'poison';
    for (let i = 0; i < 200; i++) damageEnemy(w, e, 1);
    expect(playing(w, 'blood')).toBe(0);
  });

  test('at most COSMETIC_CAP.blood at once', () => {
    const e = bleeder(2);
    const w = world(e);
    for (let i = 0; i < 1000; i++) bleed(w, e, 0, 0);
    expect(playing(w, 'blood')).toBe(COSMETIC_CAP.blood);
    expect(w.missiles).toHaveLength(0);
  });
});
