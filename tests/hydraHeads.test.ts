// HOR-1284: a Hydra cast is D2's three heads. D2's cast (skills.txt Hydra, srvdofunc 144: D2MOO SkillSor.cpp
// SKILLS_SrvDo144_Hydra) raises three monsters, hcIdx summon + 0, 1, 2 (monstats hydra1, hydra2, hydra3), each with its
// own art (Code HX, 21, HZ) and its own HydraMissile, at (-1, -1), (0, 0) and (1, -1) subtiles from its target. Ours drew
// one: hydra1 alone, its three heads only the points its bolts left from. Each head now stands where D2's does, in its
// own art and modes, and they spit in turn, so a cast deals what the one hydra did.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Graphics, Sprite, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, SKILLS } from './castWorld.ts';
import { HYDRA_FADE, HYDRA_HEADS, HYDRA_MOUTH, HYDRA_SPIT, hydraHeads, MAX_HYDRAS, sorceress } from '../src/game/classes/sorceress.ts';
import { CLASS_ART } from '../src/game/classes/skillArt.ts';
import type { AnimSet } from '../src/game/sprites.ts';
import { SUMMONED_ALONGSIDE, SUMMONS } from '../tools/extract-classes.ts';

const frame = () => ({ frames: [[new Texture({ source: Texture.WHITE.source })]], directions: 1, framesPerDirection: 1, anchorX: 0.5, anchorY: 1 });
/** A head's look of its own: a frame of its own in each mode it plays, to tell which it wears. */
const look = (): AnimSet => ({ NU: frame(), A1: frame(), DT: frame() });
const allThree = () => ({ hydra: look(), hydra2: look(), hydra3: look() });
/** `n` frames in one direction, each a texture of its own, at D2's 25 a second: to tell which frame is drawn. */
const sheet = (n: number) => ({
  frames: [Array.from({ length: n }, () => new Texture({ source: Texture.WHITE.source }))],
  directions: 1,
  framesPerDirection: n,
  anchorX: 0.5,
  anchorY: 1,
  fps: 25,
});
/** The heads' rise, S2, as classes.json has each head's: 12 frames at 25 a second (checked below on the extraction). */
const RISE = 12 / 25;
/** A head's look with its rise. */
const rising = (): AnimSet => ({ ...look(), S2: sheet(12) });
const allThreeRising = () => ({ hydra: rising(), hydra2: rising(), hydra3: rising() });

/**
 * One cast of Hydra at `level` before a monster in its reach, played `seconds` (castOnce: its 1.6 s recharge, D2's since
 * HOR-5258, would cast again).
 * Each bolt as it left (where, when, how long the cast had been up, and the heads' modes then), and the casts standing
 * at the end.
 */
function oneCast(level: number, summons: Record<string, AnimSet> = {}, seconds = 4) {
  const world = castWorld('sorceress', [dummy(200, 0)]);
  world.art.summons = summons;
  const bolts: { x: number; y: number; at: number; age: number; modes: string[]; textures: (Texture | null)[] }[] = [];
  const seen = new Set<object>();
  // A frame's spits are shot in the class's upkeep, after the projectiles moved: at the next frame's start, unmoved.
  castOnce(world, build({ hydra: level }), 'hydra', seconds, (w) => {
    for (const p of w.projectiles) {
      if (seen.has(p)) continue;
      seen.add(p);
      const [cast] = hydraHeads(w);
      bolts.push({ x: p.x, y: p.y, at: w.time, age: cast.age, modes: cast.heads.map((h) => h.mode), textures: cast.heads.map((h) => (h.view instanceof Sprite ? h.view.texture : null)) });
    }
  });
  return { world, bolts, casts: hydraHeads(world) };
}

/** A cast's first second, frame by frame: how long it's been up, and each head's mode, frame and alpha. */
function rise(summons: Record<string, AnimSet>) {
  const world = castWorld('sorceress', [dummy(200, 0)]);
  world.art.summons = summons;
  const frames: { age: number; modes: string[]; textures: (Texture | null)[]; alphas: number[] }[] = [];
  castFor(world, build({ hydra: 1 }), 1, (w) => {
    const [cast] = hydraHeads(w);
    if (!cast) return;
    const { heads } = cast;
    frames.push({ age: cast.age, modes: heads.map((h) => h.mode), textures: heads.map((h) => (h.view instanceof Sprite ? h.view.texture : null)), alphas: heads.map((h) => h.view!.alpha) });
  });
  return frames;
}

/** Which head a bolt left from: the one whose mouth it left. */
const spitter = (casts: ReturnType<typeof hydraHeads>, bolt: { x: number; y: number }) =>
  casts[0].heads.findIndex((h) => Math.abs(bolt.x - h.x) < 1e-9 && Math.abs(bolt.y - (h.y - HYDRA_MOUTH)) < 1e-9);

describe("a Hydra cast is D2's three heads (HOR-1284)", () => {
  test("each cast raises three heads, at D2's offsets round its spot", () => {
    const { casts } = oneCast(1);
    expect(casts).toHaveLength(1);
    const [{ x, y, heads }] = casts;
    // nXOffsets { -1, 0, 1 }, nYOffsets { -1, 0, -1 } subtiles; a subtile is 16 across the screen and 8 down each floor
    // axis (bonePrison.ts): one behind the spot, one on it, one to its right.
    expect(HYDRA_HEADS.map((h) => h.at)).toEqual([
      [-1, -1],
      [0, 0],
      [1, -1],
    ]);
    // Rounded: the spot is wherever the pack stands, and (x + 32) - x needn't come back to 32 exactly in floats.
    expect(heads.map((h) => [h.x - x, h.y - y].map((d) => Math.round(d * 1e6) / 1e6))).toEqual([
      [0, -16],
      [0, 0],
      [32, 0],
    ]);
  });

  test('each head wears its own D2 art: hydra1, hydra2 and hydra3', () => {
    const summons = allThree();
    const { world, casts } = oneCast(1, summons);
    const [{ heads }] = casts;
    expect(heads[0].anims).toBe(summons.hydra);
    expect(heads[1].anims).toBe(summons.hydra2);
    expect(heads[2].anims).toBe(summons.hydra3);
    for (const h of heads) {
      expect(h.view).toBeInstanceOf(Sprite);
      expect(world.layer.children).toContain(h.view);
    }
  });

  test('an extraction from before HOR-1284, with the first head alone, draws all three in it', () => {
    const summons = { hydra: look() };
    const [{ heads }] = oneCast(1, summons).casts;
    for (const h of heads) {
      expect(h.anims).toBe(summons.hydra);
      expect(h.view).toBeInstanceOf(Sprite);
    }
  });

  test('without the art, the drawn fallback draws the three heads, a shape each', () => {
    const { world, casts } = oneCast(1);
    const views = casts[0].heads.map((h) => h.view);
    expect(new Set(views).size).toBe(3);
    for (const view of views) {
      expect(view).toBeInstanceOf(Graphics);
      expect(world.layer.children).toContain(view);
    }
  });

  test('the heads spit in turn, each from its own mouth in its own spit (A1), each every three of the cast’s spits', () => {
    const summons = allThree();
    const { bolts, casts } = oneCast(1, summons);
    const units = HYDRA_HEADS.map((h) => h.unit);
    expect(bolts.length).toBeGreaterThanOrEqual(9);
    bolts.forEach((bolt, i) => {
      const head = spitter(casts, bolt);
      expect(head, `bolt ${i}`).toBe(i % 3);
      // The head that spat is in its spit, in its own art; the others stand.
      expect(bolt.modes, `bolt ${i}`).toEqual(units.map((_, j) => (j === head ? 'A1' : 'NU')));
      expect(bolt.textures[head]).toBe(summons[units[head]].A1!.frames[0][0]);
    });
    // A cast spits every HYDRA_SPIT, give or take the frame its timer runs out on; each head every three of them.
    for (let i = 3; i < bolts.length; i++) expect(Math.abs(bolts[i].at - bolts[i - 3].at - 3 * HYDRA_SPIT)).toBeLessThanOrEqual(3 / 60 + 1e-9);
  });

  test('they sink together, each in its own death (DT), and the cast is let go', () => {
    const summons = allThree();
    const world = castWorld('sorceress', [dummy(200, 0)]);
    world.art.summons = summons;
    const dying: { modes: string[]; textures: (Texture | null)[] }[] = [];
    let first = null as ReturnType<typeof hydraHeads>[number] | null;
    // A hydra stands D2's 10 s (HOR-5258): one cast played 11 s has sunk and is gone.
    castOnce(world, build({ hydra: 1 }), 'hydra', 11, (w) => {
      first ??= hydraHeads(w)[0] ?? null;
      const sinking = hydraHeads(w).find((c) => c.dying);
      if (sinking) dying.push({ modes: sinking.heads.map((h) => h.mode), textures: sinking.heads.map((h) => (h.view instanceof Sprite ? h.view.texture : null)) });
    });
    expect(dying.length).toBeGreaterThan(1);
    const units = HYDRA_HEADS.map((h) => h.unit);
    for (const { modes } of dying) expect(modes).toEqual(['DT', 'DT', 'DT']);
    // Past the frame it sinks on, each head draws its own death.
    expect(dying[1].textures).toEqual(units.map((unit) => summons[unit].DT!.frames[0][0]));
    // Gone: its heads are let go, and nothing sinks on.
    for (const h of first!.heads) expect(h.view!.destroyed).toBe(true);
    expect(hydraHeads(world).every((c) => !c.dying)).toBe(true);
  });

  test('a cast deals what the one hydra did: as many spits, of the same bolt, rising in its S2 or not', () => {
    // Measured on the code before HOR-1284 (one sprite, a spit every HYDRA_SPIT): one cast's 14, 18 and 23 spits of
    // 10, 22 and 38 at levels 1, 4 and 8, wherever the monster stands in its reach. HOR-1299's rise (S2) keeps them.
    // HOR-5258: D2's 10 s at every level, 24 spits.
    for (const [art, summons] of [
      ['drawn', () => ({})],
      ['rising', allThreeRising],
    ] as const) {
      for (const [level, spits, each] of [
        [1, 24, 10],
        [4, 24, 22],
        [8, 24, 38],
      ]) {
        for (const at of [
          [200, 0],
          [150, 120],
          [-220, -40],
        ] as [number, number][]) {
          const target = dummy(...at);
          const world = castWorld('sorceress', [target]);
          world.art.summons = summons();
          castOnce(world, build({ hydra: level }), 'hydra', 14);
          expect(target.hits, `${art}, level ${level} at ${at}`).toEqual(Array(spits).fill(each));
        }
      }
    }
  });

  test("the character screen's numbers are the one hydra's: a spit every 0.4 s, six casts' 15 a second at most", () => {
    const world = castWorld('sorceress');
    const shown = sorceress.skills.hydra.damage!(world, 1);
    expect(shown).toMatchObject({ min: 10, hits: 25, per: 'a bolt', most: 15 });
    expect(HYDRA_SPIT).toBe(0.4);
  });

  test('six casts stand at most: eighteen heads, a seventh cast sinking the oldest three', () => {
    const world = castWorld('sorceress', [dummy(200, 0)]);
    world.grid.insert(world.enemies[0]);
    for (let i = 0; i < MAX_HYDRAS + 1; i++) expect(SKILLS.hydra.cast!(world, 8)).toBe(true);
    const casts = hydraHeads(world);
    const standing = casts.filter((c) => !c.dying);
    expect(standing).toHaveLength(MAX_HYDRAS);
    expect(standing.flatMap((c) => c.heads)).toHaveLength(3 * MAX_HYDRAS);
    // The first cast's three heads sink.
    expect(casts[0].dying).toBe(true);
    expect(casts[0].heads.map((h) => h.mode)).toEqual(['DT', 'DT', 'DT']);
  });

  test('the extraction, the class and the art plan all have the three heads', () => {
    const extracted = { ...SUMMONS, ...SUMMONED_ALONGSIDE };
    expect(HYDRA_HEADS.map((h) => extracted[h.unit])).toEqual(['hydra1', 'hydra2', 'hydra3']);
    expect(sorceress.units).toEqual(HYDRA_HEADS.map((h) => h.unit));
    expect(CLASS_ART.sorceress.skills.hydra?.units).toEqual(HYDRA_HEADS.map((h) => h.unit));
  });
});

// HOR-1299: D2 raises each head in its S2, skills.txt Hydra's summode (the mode a skill's summon comes up in), and the
// heads' S2 sheets are their rise out of the ground. Ours stood them in NU at once and faded them in over 0.3 s, never
// drawing the S2 it loaded with them.
describe('the heads rise in their S2, as D2 raises them (HOR-1299)', () => {
  test('each head rises in its own S2, whole from its first frame, and stands in NU once it has played', () => {
    const summons = allThreeRising();
    const units = HYDRA_HEADS.map((h) => h.unit);
    const frames = rise(summons);
    const during = frames.filter((f) => f.age < RISE - 1e-9);
    // About 28 frames at 60 a second, the first showing the start of the rise.
    expect(during.length).toBeGreaterThan(25);
    for (const { age, modes, textures, alphas } of during) {
      expect(modes, `at ${age}`).toEqual(['S2', 'S2', 'S2']);
      // Each its own rise's frame for how long it has been up, at D2's 25 a second, and no fade.
      expect(textures, `at ${age}`).toEqual(units.map((u) => summons[u].S2!.frames[0][Math.floor(age * 25)]));
      expect(alphas, `at ${age}`).toEqual([1, 1, 1]);
    }
    expect(during[0].textures).toEqual(units.map((u) => summons[u].S2!.frames[0][0]));
    // Up: each stands in its NU, but the one spitting.
    const up = frames.filter((f) => f.age >= RISE + 1 / 60);
    expect(up.length).toBeGreaterThan(25);
    for (const { age, modes, textures, alphas } of up) {
      modes.forEach((mode, i) => {
        expect(['NU', 'A1'], `head ${i} at ${age}`).toContain(mode);
        if (mode === 'NU') expect(textures[i], `head ${i} at ${age}`).toBe(summons[units[i]].NU!.frames[0][0]);
      });
      expect(alphas, `at ${age}`).toEqual([1, 1, 1]);
    }
  });

  test('the first spit waits for the rise, and then they spit in turn as before', () => {
    const { bolts, casts } = oneCast(1, allThreeRising());
    expect(bolts.length).toBeGreaterThanOrEqual(8);
    // The frame the heads are up (rather than at 0.3 s): none before.
    expect(bolts[0].age).toBeGreaterThanOrEqual(RISE);
    expect(bolts[0].age).toBeLessThan(RISE + 2 / 60);
    bolts.forEach((bolt, i) => {
      expect(spitter(casts, bolt), `bolt ${i}`).toBe(i % 3);
      expect(bolt.modes.filter((m) => m === 'A1'), `bolt ${i}`).toHaveLength(1);
      expect(bolt.modes, `bolt ${i}`).not.toContain('S2');
    });
    for (let i = 1; i < bolts.length; i++) expect(Math.abs(bolts[i].at - bolts[i - 1].at - HYDRA_SPIT)).toBeLessThanOrEqual(1 / 60 + 1e-9);
  });

  test('without the rise (S2), the heads stand at once and fade in as before, spitting once they have', () => {
    // The heads' art without S2, and the drawn fallback with none.
    for (const [art, summons] of [
      ['no S2', allThree],
      ['drawn', () => ({})],
    ] as const) {
      const frames = rise(summons());
      expect(frames[0].modes, art).toEqual(['NU', 'NU', 'NU']);
      const fading = frames.filter((f) => f.age < HYDRA_FADE - 1e-9);
      expect(fading.length, art).toBeGreaterThan(15);
      for (const { age, alphas } of fading) for (const alpha of alphas) expect(alpha, `${art} at ${age}`).toBeCloseTo(age / HYDRA_FADE, 9);
      for (const { alphas } of frames.filter((f) => f.age >= HYDRA_FADE)) expect(alphas, art).toEqual([1, 1, 1]);
      const [first] = oneCast(1, summons(), 1).bolts;
      expect(first.age, art).toBeGreaterThanOrEqual(HYDRA_FADE);
      expect(first.age, art).toBeLessThan(HYDRA_FADE + 2 / 60);
    }
  });
});

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const classes = existsSync(`${D2}classes.json`) ? JSON.parse(readFileSync(`${D2}classes.json`, 'utf8')) : null;
const extracted = classes?.hydra2 !== undefined;

describe.skipIf(!extracted)('the extracted heads', () => {
  test('each has its own sheets in the modes the game plays: rising, standing, spitting and sinking', () => {
    for (const mode of ['S2', 'NU', 'A1', 'DT']) {
      const files = HYDRA_HEADS.map((h) => classes[h.unit]?.[mode]?.file);
      for (const file of files) expect(file, mode).toBeDefined();
      expect(new Set(files).size, mode).toBe(3);
    }
  });

  test("each head's rise (S2) is the tests': 12 frames at 25 a second", () => {
    for (const { unit } of HYDRA_HEADS) expect(classes[unit].S2.framesPerDirection / classes[unit].S2.fps, unit).toBe(RISE);
  });
});
