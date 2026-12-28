// The simulation's math (HOR-1651, src/game/simMath.ts): engines' own Math.sin and the rest differ by an ulp, and a
// lockstep party can mix engines, so nothing that plays may call them. Only the files below may, each for a reason: what
// they work out is drawn, heard or read from the player's own input, never kept by the simulation. Math's exact ones
// (sqrt, abs, floor, round, min, max, sign, trunc) are the same in every engine and stay.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SimMath } from '../src/game/simMath.ts';
import { found } from './simCode.ts';

const GAME = fileURLToPath(new URL('../src/game', import.meta.url));

/** Math's functions an engine may round its own way. */
const ENGINE = /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|pow|hypot|cbrt)\b/;

/** Paths under src/game (a folder ends in /) that may call them, and why. */
const ALLOWED: Record<string, string> = {
  'simMath.ts': "the simulation's own, built on none of them",
  'frontend/': 'the menus and screens around a run',
  'gallery.ts': "the art gallery, a dev page that plays nothing",
  'webFont.ts': "a font's tables, read for drawing text",
  'lighting.ts': "lights' flicker and falloff",
  'shadows.ts': "units' shadows, drawn",
  'cowTier.ts': "the Cow tier's hue and sway, in look and sound only",
  'monsterBar.ts': "the monster's life bar over the HUD",
  'textureOrigins.ts': "a texture's retries after a failed upload",
  'blowSounds.ts': 'which blows are heard',
  'campAnimals.ts': "the camp's animals, wandering for the eye",
  'campView.ts': "the camp's view and its voices",
  'campHeroes.ts': "the camp's idle heroes turning to her",
  'input.ts': "the player's keys, mouse and touch stick, resolved on their machine and sent as intents",
  'gamepad.ts': "the pad's sticks, resolved on the player's machine as input.ts's",
  'padControl.ts': "the pad's control of the screens and the hero, as input.ts's",
  'padNav.ts': "the pad's focus moving over the screens",
  'critters.ts': "D2's critters, the client's show alone",
  'steerWatch.ts': "what the player's steering did, for COPY DIAGNOSTICS and the REPORT",
  'campCue.ts': "the camp's way out, shown",
  'wings.ts': "Tyrael's wings on a hero, drawn",
  'weather.ts': 'the rain and snow, cosmetic',
  'weatherView.ts': 'the rain and snow, drawn and heard',
  'character.ts': 'the character screen',
  'automap.ts': 'the automap, drawn',
  'cull.ts': "what's off the screen isn't drawn",
  'soundSpace.ts': 'where a sound is heard from',
  'd2hud.ts': "D2's control panel, drawn from the world",
};

describe("the simulation's math is its own (HOR-1651)", () => {
  test("no engine Math function in simulation code: it calls SimMath's", () => {
    expect(found(GAME, ENGINE, ALLOWED)).toEqual([]);
  });

  test('every path the allowlist names is there', () => {
    for (const path of Object.keys(ALLOWED)) expect(existsSync(`${GAME}/${path}`), path).toBe(true);
  });

  test("SimMath's hypot of two takes the general one's steps, to the bit", () => {
    const general = (...v: number[]) => SimMath.hypot(...v, 0);
    for (const [a, b] of [[3, 4], [-0.1, 1e-160], [1e200, 1e200], [1e-200, 3e-200], [0, -0], [5e-324, 0], [Infinity, NaN], [NaN, 1], [-7.25, 1e5]]) {
      expect(Object.is(SimMath.hypot(a, b), general(a, b)), `${a}, ${b}`).toBe(true);
    }
    for (let i = 0; i < 2000; i++) {
      const a = (i * 7.31) % 900 - 450;
      const b = (i * 3.17) % 700 - 350;
      expect(SimMath.hypot(a, b)).toBe(general(a, b));
    }
  });
});
