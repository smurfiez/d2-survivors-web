// HOR-8666: VIDEO OPTIONS' SUMMONS and MERCENARY fade the hero's summons and her mercenary for a crowded screen, as
// SKILL EFFECTS fades her skills (HOR-842); full by default, kept for next time, and never what the world holds.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { Texture } from 'pixi.js';
import { beforeEach, describe, expect, test } from 'vitest';
import { MIN_EFFECT_OPACITY } from '../src/game/effectOpacity.ts';
import { spawnLure } from '../src/game/companions.ts';
import { runTimers } from '../src/game/effects.ts';
import { bringMerc, updateMerc } from '../src/game/merc.ts';
import { spawnMinion, updateMinions, type MinionDef } from '../src/game/minions.ts';
import type { Anim } from '../src/game/sprites.ts';
import { mercOpacity, reloadUnitFades, setUnitSlider, summonOpacity, unitOpacity, unitSlider } from '../src/game/unitFade.ts';
import { castWorld, dummy } from './castWorld.ts';

void SKILLS;
const DT = 1 / 60;

beforeEach(() => {
  localStorage.clear();
  reloadUnitFades();
});

const skeleton: MinionDef = { group: 'skeleton', anims: null, life: 10, speed: 0, radius: 8, damage: 0, attackRate: 1, reach: 10 };

/** A one-frame look, for a lure drawn as a plain sprite. */
const look = { frames: [[Texture.EMPTY]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5, fps: 25 } as unknown as Anim;

describe('the SUMMONS and MERCENARY settings', () => {
  test('start full, each kept for next time on its own, and back to full leaves nothing behind', () => {
    expect(unitSlider('summons')).toBe(1);
    expect(summonOpacity()).toBe(1);
    expect(mercOpacity()).toBe(1);
    setUnitSlider('summons', 0.5);
    setUnitSlider('merc', 0);
    reloadUnitFades();
    expect(unitSlider('summons')).toBe(0.5);
    expect(summonOpacity()).toBeCloseTo(MIN_EFFECT_OPACITY + (1 - MIN_EFFECT_OPACITY) / 2);
    expect(mercOpacity()).toBe(MIN_EFFECT_OPACITY);
    setUnitSlider('summons', 1);
    setUnitSlider('merc', 1);
    expect(localStorage.getItem('d2s:summons-fade')).toBeNull();
    expect(localStorage.getItem('d2s:merc-fade')).toBeNull();
  });

  test('never fade away entirely, and read a broken value as full', () => {
    setUnitSlider('merc', -3);
    expect(unitOpacity('merc')).toBe(MIN_EFFECT_OPACITY);
    localStorage.setItem('d2s:summons-fade', 'faint');
    reloadUnitFades();
    expect(unitSlider('summons')).toBe(1);
  });
});

describe('what each fades', () => {
  test("a summon draws at SUMMONS' opacity, in full by default", () => {
    const e = dummy(400, 0);
    const world = castWorld('necromancer', [e]);
    const m = spawnMinion(world, skeleton, 20, 0);
    world.time += DT;
    updateMinions(world, DT);
    expect(m.sprite.alpha).toBe(1);
    setUnitSlider('summons', 0);
    world.time += DT;
    updateMinions(world, DT);
    expect(m.sprite.alpha).toBeCloseTo(MIN_EFFECT_OPACITY);
    // The merc's own slider doesn't touch it.
    setUnitSlider('merc', 1);
    expect(m.sprite.alpha).toBeCloseTo(MIN_EFFECT_OPACITY);
  });

  test("a summon's own see-through (the Shadows' 0.85) holds at full and fades on top of it", () => {
    const world = castWorld('assassin', [dummy(400, 0)]);
    const m = spawnMinion(world, { ...skeleton, group: 'shadow', alpha: 0.85 }, 20, 0);
    for (let i = 0; i < 3; i++) {
      world.time += DT;
      updateMinions(world, DT);
    }
    expect(m.sprite.alpha).toBeCloseTo(0.85);
    setUnitSlider('summons', 0);
    world.time += DT;
    updateMinions(world, DT);
    expect(m.sprite.alpha).toBeCloseTo(0.85 * MIN_EFFECT_OPACITY);
  });

  test("the Decoy fades with her summons, on top of its own flicker", () => {
    const world = castWorld('amazon');
    setUnitSlider('summons', 0);
    const before = world.layer.children.length;
    spawnLure(world, 60, 0, { look, duration: 30, radius: 200 });
    for (let t = 0; t < 1; t += DT) {
      world.time += DT;
      runTimers(world);
    }
    const sprite = world.layer.children[before];
    expect(sprite.alpha).toBeCloseTo(MIN_EFFECT_OPACITY);
  });

  test("the mercenary draws at MERCENARY's opacity, his summons' slider aside", () => {
    const world = castWorld('sorceress');
    world.player.level = 60;
    const merc = bringMerc(world, { type: 'rogue', name: 0, worn: {}, onDeath: () => {} })!;
    world.time += DT;
    updateMerc(world, DT);
    expect(merc.sprite?.alpha).toBe(1);
    setUnitSlider('summons', 0);
    world.time += DT;
    updateMerc(world, DT);
    expect(merc.sprite?.alpha).toBe(1);
    setUnitSlider('merc', 0.5);
    world.time += DT;
    updateMerc(world, DT);
    expect(merc.sprite?.alpha).toBeCloseTo(mercOpacity());
    expect(mercOpacity()).toBeLessThan(1);
  });
});
