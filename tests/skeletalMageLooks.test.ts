// HOR-879: each of the Necromancer's skeletal mages wears its element on its hands, as in D2 (monstats2 necromage
// S4v/S5v: pos, cld, fir, lht), where they all looked like plain skeletons: classes.json has a look an element
// (tools/extract-classes.ts SUMMON_ELEMENTS), and a mage raised with an element wears its look.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld } from './castWorld.ts';
import { MAGE_LOOKS } from '../src/game/classes/necromancer.ts';
import { CLASS_ART } from '../src/game/classes/skillArt.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { AnimSet } from '../src/game/sprites.ts';
import { drawFrom } from './random.ts';

/** A one-frame look of its own, to tell which a mage wears. */
const look = (): AnimSet => ({ NU: { frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 0.5 } });

/** The look the mage raised with the game's draw at `roll` wears (MAGE_BOLTS picks its element by it). */
function raisedWith(roll: number, summons: Record<string, AnimSet>) {
  drawFrom(() => roll);
  const world = castWorld('necromancer');
  world.art.summons = summons;
  castOnce(world, build({ raiseSkeletalMage: 1 }), 'raiseSkeletalMage', 0.1);
  const [mage] = minionsOf(world, 'mage');
  return mage.def.anims;
}

afterEach(() => vi.restoreAllMocks());

describe("a skeletal mage wears its element's look", () => {
  test("the game's four looks, one each of fire, cold, lightning and poison, named as the extraction names them", () => {
    // tools/extract-classes.ts elementLook: the summon's name and the element's.
    expect(MAGE_LOOKS).toEqual(['skeletalMageFire', 'skeletalMageCold', 'skeletalMageLightning', 'skeletalMagePoison']);
  });

  test('Raise Skeletal Mage loads all four, and the plain look an older extraction has', () => {
    expect(CLASS_ART.necromancer.skills.raiseSkeletalMage?.units).toEqual(['skeletalMage', ...MAGE_LOOKS]);
  });

  test('each element raises a mage in its own look', () => {
    const summons = Object.fromEntries(['skeletalMage', ...MAGE_LOOKS].map((name) => [name, look()]));
    // MAGE_BOLTS: fire, cold, lightning, poison, a quarter of the roll each.
    expect(raisedWith(0.1, summons)).toBe(summons.skeletalMageFire);
    expect(raisedWith(0.3, summons)).toBe(summons.skeletalMageCold);
    expect(raisedWith(0.6, summons)).toBe(summons.skeletalMageLightning);
    expect(raisedWith(0.9, summons)).toBe(summons.skeletalMagePoison);
  });

  test('an extraction from before HOR-879, with the one look, still draws every mage in it', () => {
    const summons = { skeletalMage: look() };
    for (const roll of [0.1, 0.3, 0.6, 0.9]) expect(raisedWith(roll, summons)).toBe(summons.skeletalMage);
  });
});

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const classes = existsSync(`${D2}classes.json`) ? JSON.parse(readFileSync(`${D2}classes.json`, 'utf8')) : null;
const extracted = classes?.skeletalMageFire !== undefined;

describe.skipIf(!extracted)('the extracted skeletal mages', () => {
  const file = (unit: string, mode: string) => classes[unit][mode].file as string;

  test('the extraction writes every look the game asks for', () => {
    for (const unit of ['skeletalMage', ...MAGE_LOOKS]) expect(classes[unit]?.NU, unit).toBeDefined();
  });

  test('each element has its own hands: the modes that draw them differ, the rest are shared', () => {
    for (const mode of ['NU', 'WL', 'A1', 'GH', 'S1']) {
      expect(new Set(MAGE_LOOKS.map((unit) => file(unit, mode))).size, mode).toBe(4);
    }
    // The second attack and the death draw no element parts (their COFs have no S4 or S5): one sheet for all four.
    for (const mode of ['A2', 'DT']) expect(new Set(MAGE_LOOKS.map((unit) => file(unit, mode))).size, mode).toBe(1);
  });

  test('the plain look is the poison one, the first monstats2 lists, so it adds no sheets', () => {
    for (const mode of ['NU', 'A1']) expect(file('skeletalMage', mode)).toBe(file('skeletalMagePoison', mode));
  });
});
