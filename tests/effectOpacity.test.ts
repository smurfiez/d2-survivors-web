// HOR-842: VIDEO OPTIONS' SKILL EFFECTS fades the hero's own skills (what her side casts), never what monsters do, and
// the slider is kept for next time.
import { Texture } from 'pixi.js';
import { beforeEach, describe, expect, test } from 'vitest';
import { build, castOnce, castWorld } from './castWorld.ts';
import { effectOpacity, effectSlider, MIN_EFFECT_OPACITY, reloadEffectSetting, setEffectSlider } from '../src/game/effectOpacity.ts';
import { effectAlpha, flash, shoot, spawnMissile, spawnZone, updateFlashes, updateZones } from '../src/game/effects.ts';
import type { MissileAnim } from '../src/game/missiles.ts';
import type { World } from '../src/game/types.ts';

beforeEach(() => reloadEffectSetting());

/** A one-frame D2 missile, as the extract would give. */
const anim = { frames: [[Texture.EMPTY]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5, fps: 25, blend: 'add', loop: null, explosion: null, overlay: null, light: null } as unknown as MissileAnim;

const world = () => {
  const w = castWorld('sorceress');
  w.art.missiles.burst = anim;
  return w;
};

describe('the SKILL EFFECTS setting', () => {
  test('starts full, and is kept for next time', () => {
    expect(effectSlider()).toBe(1);
    expect(effectOpacity()).toBe(1);
    setEffectSlider(0.5);
    reloadEffectSetting();
    expect(effectSlider()).toBe(0.5);
    expect(effectOpacity()).toBeCloseTo(MIN_EFFECT_OPACITY + (1 - MIN_EFFECT_OPACITY) / 2);
    // Back to full leaves nothing behind.
    setEffectSlider(1);
    expect(localStorage.getItem('d2s:skill-effects')).toBeNull();
  });

  test('never fades them away entirely, and reads a broken value as full', () => {
    setEffectSlider(-3);
    expect(effectOpacity()).toBe(MIN_EFFECT_OPACITY);
    localStorage.setItem('d2s:skill-effects', 'faint');
    reloadEffectSetting();
    expect(effectSlider()).toBe(1);
  });
});

describe("the hero's effects fade, monsters' don't", () => {
  test("what the hero's side casts draws at the setting; what runs with no source, or a monster's, in full", () => {
    setEffectSlider(0);
    const w = world();
    w.source = 'frozenOrb';
    expect(effectAlpha(w)).toBe(MIN_EFFECT_OPACITY);
    expect(effectAlpha(w, 'foe')).toBe(1);
    // A shrine's fireballs are no skill of hers.
    w.source = 'shrine';
    expect(effectAlpha(w)).toBe(1);
    w.source = null;
    expect(effectAlpha(w)).toBe(1);
    expect(effectAlpha(w, 'hero')).toBe(MIN_EFFECT_OPACITY);
  });

  test('missiles, overlays, fires and flashes take it as they are made, and keep it through their fades', () => {
    setEffectSlider(0);
    const w = world();
    w.source = 'meteor';
    const shot = shoot(w, 'fireBolt', 0, 0, 0, 100, { damage: 0, life: 1, radius: 6 });
    spawnMissile(w, 'burst', 0, 0);
    spawnZone(w, 0, 0, 20, 0, 2);
    flash(w, 1, 0, 0, () => {});
    // A monster dying of her blow bursts in full: its danger must read.
    spawnMissile(w, 'burst', 0, 0, { side: 'foe' });
    w.source = null;
    // A monster's own, while it acts.
    spawnMissile(w, 'burst', 0, 0);
    expect(shot.sprite.alpha).toBeCloseTo(MIN_EFFECT_OPACITY);
    expect(w.missiles.map((m) => m.sprite.alpha)).toEqual([MIN_EFFECT_OPACITY, 1, 1]);
    updateZones(w, 0.01);
    updateFlashes(w, 0.5);
    // A placeholder fire flickers between 0.8 and 1 of its opacity.
    expect(w.zones[0].gfx.alpha).toBeLessThanOrEqual(MIN_EFFECT_OPACITY + 1e-9);
    expect(w.zones[0].gfx.alpha).toBeGreaterThanOrEqual(0.8 * MIN_EFFECT_OPACITY - 1e-9);
    expect(w.flashes[0].gfx.alpha).toBeCloseTo(0.5 * MIN_EFFECT_OPACITY);
  });

  test('a real cast flies faded, and in full at the default', () => {
    const cast = (w: World) => {
      castOnce(w, build({ fireBolt: 1 }), 'fireBolt', 0.05);
      return w.projectiles.map((p) => p.sprite.alpha);
    };
    expect(cast(world())).toEqual([1]);
    setEffectSlider(0.5);
    const faded = cast(world());
    expect(faded.length).toBeGreaterThan(0);
    for (const a of faded) expect(a).toBeCloseTo(effectOpacity());
  });
});
