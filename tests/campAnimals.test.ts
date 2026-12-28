// The Rogue Encampment's chickens and cows (HOR-1295, src/game/campAnimals.ts, tools/extract-town.ts): where D2's camp
// map puts them, a chicken's walks and its flight from a hero, always within its range, the cow's moos, and that none of
// them ever stands in a hero's way.
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { floorDistance } from '../src/game/actPortal.ts';
import { closeWaysOut, decodeBlocked, HERO_RING, slide, subtileAt, subtileCentre, walkable, type CampGrid } from '../src/game/camp.ts';
import { Chicken, Cow, heard, MOO_EVERY, MOO_VOLUME, PECK, SHY, STROLL, WANDER } from '../src/game/campAnimals.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';
import { placedAnimals } from '../tools/extract-town.ts';

const played: { key: string; volume?: number }[] = [];
vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  play: (key: string, options?: { volume?: number }) => played.push({ key, volume: options?.volume }),
}));
// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const { CampView } = await import('../src/game/campView.ts');

/** Math.random's stand-in, the same numbers every run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A map `cells` wide and tall whose blocked subtiles are `blocked` ([sx, sy]). */
function grid(cells: number, blocked: [number, number][] = []): CampGrid {
  const w = cells * 5;
  const bits = new Uint8Array(Math.ceil((w * w) / 8));
  for (const [sx, sy] of blocked) {
    const i = sy * w + sx;
    bits[i >> 3] |= 1 << (i & 7);
  }
  return { width: cells, height: cells, blocked: bits };
}

/** Subtiles along both of the floor's axes from a chicken's spot (WANDER's measure). */
function off(chicken: Chicken) {
  const { sx, sy } = subtileAt(chicken.x, chicken.y);
  return Math.max(Math.abs(sx - chicken.home.sx), Math.abs(sy - chicken.home.sy));
}

/** D2's chicken's flap: S1, 9 frames at 25 a second. */
const FLAP = 9 / 25;
const DT = 1 / 60;

// TownE1.ds1's monsters (type 1: monpreset.txt's Act 1 row, at its subtile), in the DS1's order, and an object there
// (type 2) whose number is a chicken's row: monsters alone count.
const PRESETS = [
  [5, 171, 66],
  [7, 146, 75],
  [4, 115, 81],
  [4, 225, 84],
  [2, 212, 46],
  [13, 232, 43],
  [13, 193, 131],
  [8, 114, 57],
  [4, 196, 66],
  [4, 200, 100],
  [4, 233, 107],
  [3, 257, 83],
  [4, 147, 116],
  [3, 202, 118],
  [3, 234, 59],
  [3, 138, 48],
  [3, 97, 93],
  [0, 116, 118],
].map(([id, x, y]) => ({ type: 1, id, x, y }));
const OBJECT = { type: 2, id: 3, x: 150, y: 80 };
/** monpreset.txt's first Act 1 rows: their Place, monstats.txt's Id. */
const PLACES = ['gheed', 'cain1', 'akara', 'chicken', 'rogue1', 'kashya', 'cow', 'warriv1', 'charsi', 'andariel', 'place_fallen', 'place_fallenshaman', 'place_bloodraven', 'cow'];
/** Where the ticket has them (HOR-1295): two cows, one beside Akara, and five chickens. */
const COWS = [
  [232, 43],
  [193, 131],
];
const CHICKENS = [
  [257, 83],
  [202, 118],
  [234, 59],
  [138, 48],
  [97, 93],
];

describe('where the camp’s map puts them', () => {
  test('the extraction takes the DS1’s chickens and cows, at their subtiles, and none of its people', () => {
    const animals = placedAnimals([...PRESETS, OBJECT], PLACES, subtileCentre);
    expect(animals.map((a) => [a.id, ...Object.values(subtileAt(a.x, a.y))])).toEqual([
      ['cow', 232, 43],
      ['cow', 193, 131],
      ['chicken', 257, 83],
      ['chicken', 202, 118],
      ['chicken', 234, 59],
      ['chicken', 138, 48],
      ['chicken', 97, 93],
    ]);
    // At their subtiles' middles, as the people stand at theirs.
    for (const a of animals) expect(subtileCentre(subtileAt(a.x, a.y).sx, subtileAt(a.x, a.y).sy)).toEqual({ x: a.x, y: a.y });
    // One cow 20 subtiles from Akara, beside her tent.
    const akara = subtileCentre(212, 46);
    expect(floorDistance(animals[0].x - akara.x, animals[0].y - akara.y)).toBeCloseTo(20.2, 1);
  });

  // The extracted camp, where the checkout has it (not a cloud session's).
  const town = 'public/d2/town.json';
  test.skipIf(!existsSync(town))('the extracted camp has the seven at their DS1 spots, in their modes, with their sounds', () => {
    const manifest = JSON.parse(new TextDecoder().decode(readFileSync(town))) as {
      file: string;
      width: number;
      height: number;
      blocked: string;
      objects: { kind: string; x: number; y: number }[];
      animals?: { id: string; x: number; y: number; NU: { directions: number; fps?: number }; WL?: { velocity?: number }; S1?: { framesPerDirection: number; fps?: number } }[];
      animalSounds?: Record<string, { volume: number; variants: unknown[] }>;
    };
    const animals = manifest.animals ?? [];
    const at = (id: string) =>
      animals
        .filter((a) => a.id === id)
        .map((a) => Object.values(subtileAt(a.x, a.y)))
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const sorted = (spots: number[][]) => [...spots].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(at('cow')).toEqual(sorted(COWS));
    expect(at('chicken')).toEqual(sorted(CHICKENS));
    expect(animals).toHaveLength(7);
    for (const a of animals) {
      if (a.id === 'cow') {
        // She never turns (D2's Idle AI): her idle's one way, and no walk.
        expect(a.NU.directions).toBe(1);
        expect(a.WL).toBeUndefined();
      } else {
        expect(a.NU.directions).toBe(8);
        // D2's walk (monstats.txt Velocity 2) and its flap, 9 frames at 25 a second.
        expect(a.WL?.velocity).toBe(2);
        expect(a.S1 && a.S1.framesPerDirection / (a.S1.fps ?? 0)).toBeCloseTo(FLAP);
      }
    }
    // The cluck at sounds.txt's 160 of 255, the moo at its 0 (the game's own level for her, MOO_VOLUME).
    expect(manifest.animalSounds?.['chicken.skill1']?.volume).toBeCloseTo(160 / 255);
    expect(manifest.animalSounds?.['cow.neutral']?.volume).toBe(0);
    expect(manifest.animalSounds?.['chicken.skill1']?.variants).toHaveLength(4);
    // Each stands where a hero could, and well clear of the heroes round the bonfire (HOR-1132): a chicken's whole range.
    const grid = closeWaysOut({ width: manifest.width, height: manifest.height, blocked: decodeBlocked(manifest.blocked) }, manifest.file);
    const fire = manifest.objects.find((o) => o.kind === 'bonfire')!;
    for (const a of animals) {
      expect(walkable(grid, a.x, a.y)).toBe(true);
      expect(floorDistance(a.x - fire.x, a.y - fire.y)).toBeGreaterThan(HERO_RING + WANDER + 10);
    }
  });
});

describe('a chicken', () => {
  const open = grid(20);
  const walk = (x: number, y: number) => walkable(open, x, y);
  const spot = subtileCentre(50, 50);
  const away = { x: spot.x + 2000, y: spot.y };

  test('pecks at its spot a while, then walks a few steps round it, D2’s random walk', () => {
    const chicken = new Chicken(spot.x, spot.y, { flap: FLAP, random: seeded(7) });
    expect(chicken.mode).toBe('NU');
    let t = 0;
    while (chicken.mode === 'NU' && t < PECK[1] + 1) {
      chicken.step(DT, away, walk);
      t += DT;
    }
    expect(t).toBeGreaterThanOrEqual(PECK[0] - DT);
    expect(chicken.mode).toBe('WL');
    // STROLL subtiles along one of the floor's axes, fewer along the other.
    const to = subtileAt(chicken.heading!.x, chicken.heading!.y);
    const steps = [Math.abs(to.sx - chicken.home.sx), Math.abs(to.sy - chicken.home.sy)].sort();
    expect(steps[1]).toBe(STROLL);
    expect(steps[0]).toBeLessThan(STROLL);
    // At D2's Velocity, 2 subtiles a second, and then it pecks again.
    let walked = 0;
    while (chicken.mode === 'WL') {
      chicken.step(DT, away, walk);
      walked += DT;
    }
    expect(walked).toBeGreaterThan(STROLL / 2 - 0.1);
    expect(walked).toBeLessThan(Math.hypot(STROLL, STROLL - 1) / 2 + 0.1);
    expect(chicken.mode).toBe('NU');
  });

  test('flaps away clucking from a hero who walks over it, then runs on a few steps', () => {
    const chicken = new Chicken(spot.x, spot.y, { flap: FLAP, random: seeded(3) });
    const hero = { x: spot.x - 16, y: spot.y - 8 };
    expect(floorDistance(hero.x - chicken.x, hero.y - chicken.y)).toBeLessThan(SHY);
    expect(chicken.step(DT, hero, walk)).toBe(true);
    expect(chicken.mode).toBe('S1');
    // Away from her along both of the floor's axes, as D2's escape: she's up-left, so down-right on the floor.
    const to = subtileAt(chicken.heading!.x, chicken.heading!.y);
    expect(to.sx).toBeGreaterThan(chicken.home.sx);
    expect(to.sy).toBeGreaterThan(chicken.home.sy);
    // One cluck a flap: the next frames don't cluck again.
    let clucks = 0;
    for (let t = 0; t < FLAP; t += DT) if (chicken.step(DT, hero, walk)) clucks++;
    expect(clucks).toBe(0);
    expect(chicken.mode).toBe('WL');
    while (chicken.mode === 'WL') chicken.step(DT, hero, walk);
    expect(floorDistance(hero.x - chicken.x, hero.y - chicken.y)).toBeGreaterThan(SHY);
  });

  test('stays within its range, however a hero chases it and wherever walls stand', () => {
    // Walls about: a row of blocked subtiles near its spot and scattered ones.
    const random = seeded(11);
    const blocked: [number, number][] = [];
    for (let sx = 44; sx < 56; sx++) blocked.push([sx, 47]);
    for (let i = 0; i < 40; i++) blocked.push([40 + Math.floor(random() * 20), 40 + Math.floor(random() * 20)]);
    const walls = grid(20, blocked.filter(([sx, sy]) => sx !== 50 || sy !== 50));
    const canWalk = (x: number, y: number) => walkable(walls, x, y);
    for (const seed of [1, 2, 3, 4, 5]) {
      const chicken = new Chicken(spot.x, spot.y, { flap: FLAP, random: seeded(seed) });
      const hero = { x: spot.x + 300, y: spot.y };
      let farthest = 0;
      let flaps = 0;
      for (let frame = 0; frame < 60 * 600; frame++) {
        // Ten minutes: she walks at the chicken, sometimes past it, sometimes off and back.
        const chasing = Math.floor(frame / 600) % 3 !== 2;
        const goal = chasing ? { x: chicken.x + 40 * Math.sin(frame / 90), y: chicken.y + 20 * Math.cos(frame / 70) } : { x: spot.x + 400, y: spot.y + 200 };
        const dx = goal.x - hero.x;
        const dy = goal.y - hero.y;
        const d = Math.hypot(dx, dy);
        if (d > 1) {
          hero.x += (dx / d) * Math.min(d, 150 * DT);
          hero.y += (dy / d) * Math.min(d, 150 * DT);
        }
        if (chicken.step(DT, hero, canWalk)) flaps++;
        farthest = Math.max(farthest, off(chicken));
        expect(canWalk(chicken.x, chicken.y)).toBe(true);
      }
      expect(farthest).toBeLessThanOrEqual(WANDER);
      // It did get chased about, and walked on its own.
      expect(flaps).toBeGreaterThan(50);
      expect(farthest).toBeGreaterThan(1);
    }
  });

  test('at the edge of its range it runs along it, not past it; walled in, it flaps where it stands', () => {
    const chicken = new Chicken(spot.x, spot.y, { flap: FLAP, random: seeded(5) });
    // At its range's edge, WANDER down-right of its spot, a hero coming up behind it from its spot's side.
    Object.assign(chicken, subtileCentre(50 + WANDER, 50));
    const hero = subtileCentre(50 + WANDER - 1, 50);
    expect(chicken.step(DT, hero, walk)).toBe(true);
    while (chicken.mode !== 'NU') chicken.step(DT, { x: 0, y: 0 }, walk);
    expect(off(chicken)).toBe(WANDER);
    expect(floorDistance(chicken.x - hero.x, chicken.y - hero.y)).toBeGreaterThan(SHY);
    // Every way out of its subtile walled.
    const ring: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) ring.push([50 + dx, 50 + dy]);
    const pen = (x: number, y: number) => walkable(grid(20, ring), x, y);
    const penned = new Chicken(spot.x, spot.y, { flap: FLAP, random: seeded(5) });
    expect(penned.step(DT, spot, pen)).toBe(true);
    expect(penned.heading).toBeNull();
    for (let t = 0; t < 1; t += DT) penned.step(DT, spot, pen);
    expect([penned.x, penned.y]).toEqual([spot.x, spot.y]);
  });
});

describe('a cow', () => {
  test('moos now and then, as loud as it reaches the hero, and not at all out of earshot', () => {
    const cow = new Cow(0, 0, seeded(9));
    const near = { x: 100, y: 0 };
    const moos: number[] = [];
    for (let t = 0; t < 600; t += 0.1) {
      const level = cow.step(0.1, near);
      if (level !== null) moos.push(t);
    }
    // Ten minutes: every 20 to 40 seconds.
    expect(moos.length).toBeGreaterThanOrEqual(600 / MOO_EVERY[1] - 1);
    expect(moos.length).toBeLessThanOrEqual(600 / MOO_EVERY[0]);
    for (let i = 1; i < moos.length; i++) expect(moos[i] - moos[i - 1]).toBeGreaterThanOrEqual(MOO_EVERY[0] - 0.11);
    const far = new Cow(0, 0, seeded(9));
    for (let t = 0; t < 600; t += 0.1) expect(far.step(0.1, { x: 800, y: 0 })).toBeNull();
  });

  test('is heard by D2’s medium falloff: whole within 60 px, nothing past 700', () => {
    expect(heard(0)).toBe(1);
    expect(heard(60)).toBe(1);
    expect(heard(380)).toBeCloseTo(0.5);
    expect(heard(700)).toBe(0);
    expect(heard(900)).toBe(0);
    // Her moo's own level, a cluck's: D2's sounds.txt gives her none.
    expect(MOO_VOLUME).toBeGreaterThan(0);
    expect(MOO_VOLUME).toBeLessThan(160 / 255);
  });
});

describe('in the camp (campView.ts)', () => {
  /** An animation of blank frames as big as the cow's, as campView.ts loads a sheet. */
  const frame = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 123, 93) });
  const anim = (directions: number, frames: number, extra: Partial<Anim> = {}): Anim => ({
    frames: Array.from({ length: directions }, () => Array.from({ length: frames }, () => frame)),
    directions,
    framesPerDirection: frames,
    anchorX: 0.5,
    anchorY: 0.8,
    fps: 25,
    ...extra,
  });
  const sheet = { file: '', directions: 8, framesPerDirection: 6, frameWidth: 32, frameHeight: 25, originX: 16, originY: 18 };
  const chickenAt = subtileCentre(40, 40);
  const cowAt = subtileCentre(60, 40);
  const map = grid(20);
  const art = {
    manifest: {
      gap: 2,
      file: 'test.ds1',
      width: 20,
      height: 20,
      pages: [],
      sheets: [],
      pieces: [],
      blocked: '',
      objects: [],
      npcs: [],
      animals: [
        { id: 'chicken', ...chickenAt, NU: sheet, WL: sheet, S1: sheet },
        { id: 'cow', ...cowAt, NU: { ...sheet, directions: 1 } },
      ],
    },
    map,
    grid: map,
    looks: [],
    npcs: new Map(),
    animals: new Map([
      ['chicken', { NU: anim(8, 6), WL: anim(8, 8, { fps: 12.5, velocity: 2 }), S1: anim(8, 9) }],
      ['cow', { NU: anim(1, 10, { fps: 12.5 }) }],
    ]),
  };
  const lay = () => new CampView(art as never, { layer: new Container() } as unknown as World, seeded(4));

  test('they never stand in a hero’s way: none is an obstacle, and she walks straight over each', () => {
    const view = lay();
    expect(view.animals.map((a) => a.id)).toEqual(['chicken', 'cow']);
    expect(view.obstacles).toEqual([]);
    for (const at of [chickenAt, cowAt]) {
      let hero = { x: at.x - 64, y: at.y };
      for (let i = 0; i < 40; i++) hero = slide(view.grid, hero.x, hero.y, 4, 0, view.obstacles);
      expect(hero.x).toBeCloseTo(at.x + 96);
      expect(hero.y).toBe(at.y);
    }
    // Nothing to talk to, light or pick with the pad: D2 lets nobody select them (monstats2.txt noSel).
    expect(view.spotAt(chickenAt.x, chickenAt.y - 10)).toBeNull();
    expect(view.spotAt(cowAt.x, cowAt.y - 30)).toBeNull();
    expect(view.spots()).toEqual([]);
  });

  test('a chicken walked over flaps off clucking, the cow moos at a click on her, and both stay', () => {
    played.length = 0;
    const view = lay();
    const chicken = view.animals[0];
    const hero = { x: chickenAt.x + 8, y: chickenAt.y };
    for (let t = 0; t < 2; t += DT) view.update(hero, DT, null);
    expect(played.filter((p) => p.key === 'chicken.skill1')).toHaveLength(1);
    expect(played[0].volume).toBeCloseTo(1);
    expect(floorDistance(chicken.x - hero.x, chicken.y - hero.y)).toBeGreaterThan(SHY);
    expect(chicken.sprite.position.x).toBe(chicken.x);
    // A click on her body, beside her: a moo, as loud as it reaches the hero.
    const cow = view.cowAt(cowAt.x, cowAt.y - 30);
    expect(cow?.id).toBe('cow');
    expect(view.cowAt(chickenAt.x, chickenAt.y - 10)).toBeNull();
    expect(cow!.moo({ x: cowAt.x + 380, y: cowAt.y })).toBeCloseTo(0.5);
    expect(played.at(-1)).toEqual({ key: 'cow.neutral', volume: cow!.moo({ x: cowAt.x + 380, y: cowAt.y }) });
    // She never moves.
    for (let t = 0; t < 5; t += DT) view.update({ x: cowAt.x, y: cowAt.y }, DT, null);
    expect([cow!.x, cow!.y]).toEqual([cowAt.x, cowAt.y]);
    view.remove();
    expect(chicken.sprite.destroyed).toBe(true);
  });
});
