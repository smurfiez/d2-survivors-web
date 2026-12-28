// Each area's scenery and each act's light sources and shrines → public/d2/scenery.json + scenery/*.png (their
// sounds are audio.json's: scenery-sounds.ts). Each scenery set (src/game/terrain.ts gives every area one) gets its
// own atlas pages, so its art loads as its area comes up and goes once it's behind (HOR-146). Scenery comes from the
// act's own DT1 doodads (trees, rocks, graves, totems: wall-layer tiles that stand up from the floor) and objects.txt
// objects (corpses on stakes, bonfires, bone pillars, the urns and tombs levels.txt's object groups scatter), drawn with
// the act's palette. Lights are D2's braziers and torches; shrines are D2's shrine objects with shrines.txt's types.
// The Search for Cain's objects (the Cairn Stones, the Gibbet, the Tree of Inifuss, Cain's portal) come on pages of
// their own, and Tristram is a set laid by no area yet (HOR-1632). A scattered object D2 opens for loot (CONTAINER_FNS)
// brings its opening too (HOR-1117). Each area's light comes from levels.txt (HOR-4915). A preset room brings the objects
// its DS1 places (room-objects.ts, HOR-4956), and the Cairn Stones stand on their own room.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENTS } from '../src/d2/cof.ts';
import { decodeDcc, unionBox } from '../src/d2/dcc.ts';
import { decodeDt1, drawTile, type Dt1Tile } from '../src/d2/dt1.ts';
import { areaKey } from '../src/game/areas.ts';
import { animFps, column, composite, dccSheet, decodedOrSkip, leftOutFiles, readAnimData, readOrSkip, writePng, writeSheet, type Context, type Palette, type Sheet, type SheetInfo } from './lib.ts';
import { decodeDs1 } from '../src/d2/ds1.ts';
import { presetRoom, presetStamps, type PresetLayer } from './presets.ts';
import { placedObjects, roomObject } from './room-objects.ts';
import { OBJECT_LOOPS, SHRINE_TYPES } from './scenery-sounds.ts';
import { readStrings } from './tbl.ts';

type Row = Record<string, string>;

/**
 * objects.txt OperateFns that open a container for its loot (HOR-1117): 1 the caskets and sarcophagi, 3 the urns, jars,
 * baskets and the souls that break, 4 Act V's tombs and dead, 5 the barrels, 14 the corpses, stashes, hollow logs, loose
 * rocks and skull piles, 68 the evil urn. A scattered piece with one of these that D2 lets the hero click (Selectable0)
 * opens as D2's does; every other piece (the dummies, the pile of skulls D2 can't click, the fires) is only scenery.
 */
export const CONTAINER_FNS = new Set([1, 3, 4, 5, 14, 68]);

/** Whether D2 opens the object for loot (CONTAINER_FNS): its OperateFn, if it can be clicked at all. */
export const opensInD2 = (row: Row | undefined) => !!row && row.Selectable0 === '1' && CONTAINER_FNS.has(Number(row.OperateFn));

/**
 * The critters an object lets loose as its opening ends (HOR-4957), by objects.txt Parm7, as D2 1.14d's client does:
 * 255 four small spiders (monstats.txt minispider: the cocoons, the evil urn), any other but 0 four rats (rat: the rat
 * nests), 0 none.
 */
export function critterOf(parm7: number): string | null {
  if (!parm7) return null;
  return parm7 === 255 ? 'minispider' : 'rat';
}

/**
 * An objects.txt row's Parm7. D2R's table keeps Parm0-4 alone, and its Parm4 is 1.14's Parm7 in every row (HOR-7941:
 * read as Parm7, a D2R install's cocoons let nothing loose). Read here, not renamed in tools/casc/tables.ts, which every
 * part runs: a change there would have every player extract everything again.
 */
export const parm7Of = (row: Row) => row.Parm7 ?? row.Parm4;

/**
 * An objgroup.txt row's key, which levels.txt's ObjGrp0-7 name: 1.14's Offset, D2R's *ID (HOR-7941: a D2R install's
 * levels found no group, and its scenery had no chests or well).
 */
export const groupKey = (group: Row) => group.Offset ?? group['*ID'];

/** A container's opening (PropSheet opens) with the critters it lets loose, if any. */
const opening = (row: Row, sheet: PropSheet) => {
  const critters = critterOf(Number(parm7Of(row)) || 0);
  return { fn: Number(row.OperateFn), sheet, ...(critters && { critters }) };
};

/** A DT1 tile by orientation, main and sub index; `variant` picks among tiles sharing that slot (file order). */
type TileRef = [orientation: number, main: number, sub: number, variant?: number];

/** Doodads wider than a tile are cut into 160 px slices that D2 lays side by side in one screen row. */
interface TilePiece {
  dt1: string;
  slices: TileRef[];
}

/** An objects.txt object (by Token) in one of its modes, trimmed to the frames objects.txt plays. */
interface ObjectPiece {
  token: string;
  mode: Mode;
  /** Only its first frame: for objects that D2 animates only once operated. */
  still?: boolean;
}

type Piece = TilePiece | ObjectPiece;
type Mode = 'NU' | 'OP' | 'ON';
const MODES: Mode[] = ['NU', 'OP', 'ON'];
/** objects.txt's eight modes, Mode0-7 (and FrameCnt, Start, FrameDelta, Lit 0-7): the quest objects use the S ones. */
export type ObjectMode = Mode | 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
const OBJECT_MODES: ObjectMode[] = [...MODES, 'S1', 'S2', 'S3', 'S4', 'S5'];

interface KindDef {
  name: string;
  /** Share of the scattered scenery. */
  weight: number;
  pieces: Piece[];
  /** Radius of the floor circle around its feet that nothing walks through (an ellipse twice as wide as tall on screen); most scenery is walk-through. */
  block?: number;
  /** Lies on the floor and is drawn under units (corpses, fire pits), like objects.txt DrawUnder. */
  flat?: boolean;
  /** Placed as a little group of `count` pieces within `radius`, the first piece in the middle if `centre`. */
  cluster?: { count: [number, number]; radius: number; centre?: boolean };
}

/** An act's light sources and shrines, drawn in its palette; they turn up in every area of the act. */
interface ActDef {
  palette: string;
  /** Breakable braziers and torches. */
  lights: ObjectPiece[];
  /** objects.txt shrine tokens; each needs NU, OP and ON. */
  shrines: string[];
}

/** One area's scattered scenery (src/game/terrain.ts says which areas use which set), in its act's palette. */
interface SetDef {
  act: number;
  /** Chance that a scenery cell holds something. */
  density: number;
  kinds: KindDef[];
  /** D2's own preset rooms laid now and then as landmarks (HOR-221, presets.ts). */
  presets?: PresetsDef;
  /** lvlsub.txt's stamps (HOR-4917, src/game/stamps.ts), which take the place of the scattered tiles. */
  stamps?: StampsDef;
}

/**
 * An area's lvlsub.txt stamps: the levels.txt level (by Id) whose SubType and SubTheme pick its rows, the floor slots
 * that are its ground (as a preset's `skip`), and whether its blocking stamps keep a lane along every cell's edge.
 * A set with stamps scatters only D2's objects (the corpses, stakes, camps and containers its objgroups scatter): its
 * trees, rocks and bushes are the stamps', as D2 lays tiles only in stamps and rooms.
 */
interface StampsDef {
  level: number;
  skip: [number, number][];
  lane?: boolean;
}

/**
 * An area's preset rooms: the DS1 files (under data\global\tiles; each one a room of its own, chosen among by
 * `weight`), the floor slots (main, sub) that are the area's own ground (left to the floor), and the chance a plot of
 * ground (src/game/presets.ts) holds one.
 */
interface PresetsDef {
  chance: number;
  skip: [number, number][];
  rooms: { files: string[]; weight?: number }[];
}

const rooms = (weight: number, ...files: string[]) => ({ files, weight });

const tiles = (dt1: string, ...refs: TileRef[]): TilePiece[] => refs.map((ref) => ({ dt1, slices: [ref] }));
/** Multi-slice doodads: each entry is its slices from left to right. */
const wide = (dt1: string, ...pieces: TileRef[][]): TilePiece[] => pieces.map((slices) => ({ dt1, slices }));
const objects = (mode: Mode, ...tokens: string[]): ObjectPiece[] => tokens.map((token) => ({ token, mode }));
const stills = (...tokens: string[]): ObjectPiece[] => tokens.map((token) => ({ token, mode: 'NU', still: true }));
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
/** Tree pairs: sub n and n+1 of a main index, side by side. */
const pairs = (orientation: number, main: number, subs: number[]): TileRef[][] =>
  subs.map((sub) => [
    [orientation, main, sub],
    [orientation, main, sub + 1],
  ]);
/** A set's kinds out of an act's: each named kind at the weight given. */
const mix = (kinds: Record<string, Omit<KindDef, 'name' | 'weight'>>, weights: Record<string, number>): KindDef[] =>
  Object.entries(weights).map(([name, weight]) => {
    if (!kinds[name]) throw new Error(`scenery: no kind ${name}`);
    return { name, weight, ...kinds[name] };
  });

type Kinds = Record<string, Omit<KindDef, 'name' | 'weight'>>;

// Act I: the wilderness's DT1 doodads, and the objects levels.txt's object groups scatter there (rogue corpses,
// staked rogues, loose rocks), and the Catacombs' caskets.
const A1: Kinds = {
  tree: { pieces: wide('Act1/Town/Trees.dt1', ...pairs(14, 1, range(0, 14, 2)), ...pairs(14, 2, range(0, 8, 2))) },
  grove: {
    block: 22,
    pieces: wide(
      'Act1/Outdoors/TreeGroups.dt1',
      ...[0, 4, 8, 12, 16, 20, 24].map((s): TileRef[] => [
        [14, 0, s],
        [14, 0, s + 1],
        [14, 0, s + 2],
      ]),
    ),
  },
  'dead tree': {
    pieces: wide('Act1/Graveyard/graveyrd.dt1', [
      [14, 10, 0],
      [14, 10, 1],
      [14, 10, 2],
    ]),
  },
  bush: { pieces: tiles('Act1/Outdoors/Objects.dt1', [12, 6, 2], [2, 6, 1], [2, 6, 2]) },
  boulder: { block: 90, pieces: wide('Act1/Outdoors/Objects.dt1', [[12, 5, 0], [12, 5, 1]]) },
  rocks: { pieces: [...tiles('Act1/Outdoors/Stones.dt1', [7, 26, 1], [7, 26, 2]), ...stills('cq', 'RY', 'RZ', 'c7')] },
  log: { pieces: stills('cz') },
  graves: {
    cluster: { count: [4, 7], radius: 110 },
    pieces: [...stills('CL'), ...tiles('Act1/Graveyard/graveyrd.dt1', ...range(16, 41).map((sub): TileRef => [12, 10, sub]))],
  },
  'rogue stakes': { cluster: { count: [2, 4], radius: 80 }, pieces: stills('Z3', 'Z4', 'Z3', 'Z4', 'Z1', 'Z2') },
  'rogue corpses': { pieces: stills('Z1', 'Z2', 'Z5') },
  'fallen camp': {
    cluster: { count: [3, 5], radius: 90, centre: true },
    pieces: tiles('Act1/Outdoors/Fallen.dt1', [12, 14, 0], [1, 14, 0], [2, 14, 0], [2, 14, 2], [1, 14, 1]),
  },
  bonfire: { pieces: objects('ON', 'RB') },
  caskets: { block: 14, pieces: stills('C3', 'C4', 'C5') },
};

const A2: Kinds = {
  palm: { pieces: tiles('Act2/Outdoors/Palm.dt1', [14, 0, 0], [14, 0, 1], [14, 0, 2], [14, 0, 4]) },
  scrub: { pieces: tiles('Act2/Outdoors/Prickly.dt1', [14, 1, 3], [14, 1, 4], [14, 1, 5], ...range(0, 7).map((sub): TileRef => [14, 3, sub])) },
  'dead tree': { pieces: tiles('Act2/Outdoors/Scrub.dt1', [14, 1, 0], [14, 1, 1], [14, 1, 2]) },
  rocks: { pieces: tiles('Act2/Outdoors/Prickly.dt1', [7, 3, 0], [7, 3, 1]) },
  ruins: {
    block: 16,
    cluster: { count: [2, 4], radius: 100 },
    pieces: tiles('Act2/Ruin/Column.dt1', [12, 36, 0], [12, 36, 1], [12, 36, 2], [12, 36, 3], [12, 36, 4]),
  },
  obelisk: { block: 20, pieces: stills('DO') },
  bones: { flat: true, pieces: stills('cp', 'sx') },
  impaled: { pieces: stills('GS') },
  // The desert's and tombs' object groups: jugs and urns, the dead guards, Tal Rasha's sarcophagi.
  urns: { pieces: stills('U1', 'q4', 'q5') },
  'dead guards': { pieces: stills('GC', 'GF') },
  sarcophagus: { block: 20, pieces: stills('MC') },
};

const A3: Kinds = {
  'jungle tree': {
    pieces: [
      ...wide('Act3/Jungle/Trees.dt1', [
        [14, 0, 0],
        [14, 0, 1],
      ]),
      ...tiles('Act3/Jungle/Trees.dt1', [14, 0, 4], [14, 0, 6], [14, 0, 8], [14, 0, 10], [14, 0, 18], [14, 1, 0], [14, 1, 2], [14, 1, 4], [14, 1, 6]),
    ],
  },
  'great tree': {
    block: 18,
    pieces: wide(
      'Act3/Jungle/Trees.dt1',
      [
        [14, 0, 20],
        [14, 0, 19],
      ],
      [
        [14, 0, 23],
        [14, 0, 22],
      ],
    ),
  },
  fern: { pieces: tiles('Act3/Jungle/Trees.dt1', [14, 0, 12], [14, 0, 14], [14, 0, 15], [14, 0, 16], [14, 1, 8], [14, 1, 10]) },
  totem: { pieces: [...tiles('Act3/Jungle/TreeGrp.dt1', ...range(0, 3).map((sub): TileRef => [12, 20, sub])), ...objects('NU', '70')] },
  idol: { block: 24, pieces: tiles('Act3/Jungle/Ruin.dt1', [12, 16, 3], [12, 16, 4]) },
  'web tree': { pieces: stills('w3', 'w5') },
  remains: { flat: true, pieces: [...stills('dg', 'ib'), ...objects('NU', 'CN')] },
  // The jungle's and Kurast's object groups: hollow logs, baskets, the dead.
  'hollow log': { pieces: stills('cz') },
  basket: { pieces: stills('bd') },
  corpses: { pieces: stills('df', 'qo') },
};

const A4: Kinds = {
  'lava rocks': {
    pieces: tiles(
      'Act4/Lava/Rocks.dt1',
      [12, 23, 0, 0],
      [12, 23, 0, 1],
      [12, 23, 1, 0],
      [12, 23, 1, 1],
      [12, 23, 1, 2],
      [12, 23, 1, 3],
      [1, 23, 1],
      [1, 23, 3],
      [1, 23, 5],
      [2, 23, 2],
      [2, 23, 3],
      [2, 23, 4],
    ),
  },
  spire: {
    block: 40,
    pieces: [
      ...tiles('Act4/Lava/Specials.dt1', [12, 22, 3], [12, 22, 7], [12, 23, 5], [12, 23, 9], [12, 24, 0], [12, 25, 0]),
      ...tiles('Act4/Mesa/Surf_Struct.dt1', [12, 11, 6], [7, 11, 8]),
      ...tiles('Act4/Lava/Walls.dt1', [12, 20, 2]),
    ],
  },
  // The Outer Steppes' stone, from its own structures only (the River's lava spires would glow on bare rock).
  crag: { block: 40, pieces: tiles('Act4/Mesa/Surf_Struct.dt1', [12, 11, 6], [7, 11, 8]) },
  'bone pillar': { block: 40, pieces: objects('NU', 'hv') },
  bones: { flat: true, pieces: stills('is', 'y1', 'hg') },
  damned: { pieces: objects('NU', 'uy', '18') },
  hellfire: { pieces: objects('NU', 'E1') },
  // Outer and inner Hell's object groups: skull piles and trapped souls.
  'skull pile': { pieces: stills('ib', 'is') },
  'trapped souls': { pieces: objects('NU', 'uy', '18', '19') },
};

const A5: Kinds = {
  'snowy tree': {
    pieces: [
      ...wide(
        'Expansion/Siege/trees.dt1',
        ...[1, 4, 7].map((s): TileRef[] => [
          [14, 0, s],
          [14, 0, s + 1],
          [14, 0, s + 2],
        ]),
      ),
      ...tiles('Expansion/Siege/trees.dt1', [14, 0, 12]),
      ...tiles('Expansion/Town/trees.dt1', [14, 15, 0], [14, 15, 3]),
    ],
  },
  pine: { pieces: tiles('Expansion/Siege/pinetree.dt1', [14, 2, 0], [14, 2, 1]) },
  shrub: { pieces: tiles('Expansion/Siege/shrub.dt1', ...range(0, 7).map((sub): TileRef => [14, 30, sub])) },
  rocks: {
    pieces: [
      ...tiles('Expansion/Siege/snow.dt1', ...range(17, 21).map((sub): TileRef => [12, 38, sub])),
      ...tiles('Expansion/Siege/rocks.dt1', ...range(0, 7).map((sub): TileRef => [12, 30, sub])),
    ],
  },
  crag: { block: 28, pieces: tiles('Expansion/Siege/snow.dt1', [12, 32, 0]) },
  barricade: {
    cluster: { count: [2, 3], radius: 70 },
    pieces: tiles('Expansion/Siege/pens.dt1', [1, 26, 0], [1, 26, 1], [2, 26, 0], [2, 26, 1]),
  },
  'siege debris': { pieces: [...objects('NU', '5l', '6o'), ...tiles('Expansion/Siege/snow.dt1', [2, 38, 6], [1, 38, 15], [2, 38, 15])] },
  burning: { pieces: objects('NU', '6f', '6g', '9h', '9i', '2w') },
  'death pole': { pieces: objects('NU', '6v', '6w', '6h', 'ao') },
  'fallen barbarian': { flat: true, pieces: stills('8j') },
  // objgroup.txt's "oddobject" (HOR-4956): the swinging heads and the pole, animated. D2's Siege and Barricades roll the
  // group in 25% of their 8×8-tile rooms and lay one of its five there: never the flag (its PopulateFn is 0), and the
  // skull piles are a kind of their own. One of these two about every ten rooms (16 scenery cells each): weight 2.2.
  'odd objects': { block: 40, pieces: objects('NU', '6L', '6m') },
  // The highlands', caves', temple's and Keep's object groups: skull piles, the dead, jars and urns, tombs.
  'skull piles': { pieces: objects('NU', '6n', '6o') },
  dead: { pieces: stills('3q', '3u', '3v') },
  'ice jars': { pieces: stills('8c', '8d', '8e', '8f', '8g', '8h') },
  jars: { pieces: stills('6i', '6j', '6k') },
  'ground tombs': { pieces: stills('3s', '3t') },
  tombs: { block: 20, pieces: stills('8p', '8q', '8r', '3b', '3c', '3d') },
};

/** D2's Tristram, lvlprest.txt's "Act 1 - Tristram" (levels.txt Tristram, Id 38): the tristram set's one room. */
export const TRISTRAM_ROOM = 'Act1/Tristram/Tri_Town4.ds1';

// The preset rooms' floors that are each act's open ground, left to the area's own floor.
const A1_GRASS: [number, number][] = [[0, 0]];
const A2_SAND: [number, number][] = [
  [0, 0],
  [0, 1],
];
const A1_OUT = (name: string) => `Act1/Outdoors/${name}.ds1`;
const A2_OUT = (name: string) => `Act2/Outdoors/${name}.ds1`;

const ACTS: ActDef[] = [
  { palette: 'act1', lights: objects('ON', 'BR', 'TO'), shrines: ['SF', 'HS', 'AF'] },
  { palette: 'act2', lights: objects('NU', 'bo', 'bq', 'bm', 'bi'), shrines: ['zv', 'ze', 'SG'] },
  { palette: 'act3', lights: [...objects('ON', 'JT'), ...objects('NU', 'V2', 'VG')], shrines: ['js', 'jr', 'jq'] },
  { palette: 'act4', lights: objects('NU', 'he', '9f', '98'), shrines: ['ia', 'ht', 'hq'] },
  { palette: 'act5', lights: objects('NU', '6d', '6e', 'px', '2p'), shrines: ['8z', '5b', 'yq'] },
];

const MOOR_KINDS = mix(A1, { tree: 30, grove: 5, 'dead tree': 3, bush: 16, boulder: 3, rocks: 9, log: 2, graves: 4, 'rogue stakes': 3, 'fallen camp': 2, bonfire: 1.5 });
const MOOR_PRESETS: PresetsDef = {
  chance: 0.45,
  skip: A1_GRASS,
  rooms: [rooms(3, ...['FallCmp', 'FallCmp2', 'FallCmp5', 'FallCmp6'].map(A1_OUT)), rooms(3, ...['Cott1', 'Cott2', 'Cott1A', 'Cott2A', 'Cott7'].map(A1_OUT)), rooms(1, A1_OUT('Camp'))],
};
const DESERT_KINDS = mix(A2, { palm: 14, scrub: 16, 'dead tree': 6, rocks: 6, ruins: 4, obelisk: 1, bones: 6, impaled: 2 });
// The desert's fills: berms, rock, bones, the great head, a wrecked wagon, the odd ruin.
const DESERT_PRESETS: PresetsDef = {
  chance: 0.5,
  skip: A2_SAND,
  rooms: [
    rooms(3, ...['Burm1', 'Burm2', 'Desert1', 'Desert2'].map(A2_OUT)),
    rooms(2, ...['Bone1', 'Bone2', 'Wagon2', 'mesarm'].map(A2_OUT)),
    rooms(1, A2_OUT('Head1'), A2_OUT('Head2')),
    rooms(2, A2_OUT('Ruin4'), A2_OUT('Ruin5')),
  ],
};

/** The scenery sets, by the names src/game/terrain.ts gives each area's. An area with no set (or no kinds) stands bare. */
export const SETS: Record<string, SetDef> = {
  // The Blood Moor (and the Moo Moo Farm), its puddles, tree stands and stones (levels.txt Id 2).
  moor: {
    act: 1,
    density: 0.24,
    kinds: MOOR_KINDS,
    // The Fallen's camps, the burnt-out and standing cottages, a rogue camp's stones.
    presets: MOOR_PRESETS,
    stamps: { level: 2, skip: A1_GRASS },
  },
  // The Cold Plains: the Blood Moor's scenery with fewer stamps (Id 3, D2's next theme).
  plains: { act: 1, density: 0.24, kinds: MOOR_KINDS, presets: MOOR_PRESETS, stamps: { level: 3, skip: A1_GRASS } },
  stony: {
    act: 1,
    density: 0.2,
    kinds: mix(A1, { boulder: 10, rocks: 22, bush: 10, tree: 8, 'dead tree': 3, 'rogue stakes': 4, 'rogue corpses': 3, 'fallen camp': 3 }),
    // The fenced ruin, Fallen camps and a burnt cottage.
    presets: {
      chance: 0.45,
      skip: A1_GRASS,
      rooms: [rooms(2, A1_OUT('Ruin2')), rooms(3, ...['FallCmp3', 'FallCmp4', 'FallCmp7'].map(A1_OUT)), rooms(1, A1_OUT('Cott3')), rooms(1, A1_OUT('Camp'))],
    },
    stamps: { level: 4, skip: A1_GRASS },
  },
  wood: {
    act: 1,
    density: 0.36,
    kinds: mix(A1, { tree: 40, grove: 14, 'dead tree': 4, bush: 18, log: 4, 'rogue stakes': 2, 'rogue corpses': 2 }),
    // Stands of trees, a fenced grove, a cottage among them.
    presets: {
      chance: 0.4,
      skip: A1_GRASS,
      rooms: [rooms(2, A1_OUT('Trees2'), A1_OUT('Trees3')), rooms(2, A1_OUT('Wild5')), rooms(1, A1_OUT('Cott4'))],
    },
    // Its tree stands, every room up to 12 of them: a lane along every cell's edge keeps the way through.
    stamps: { level: 5, skip: A1_GRASS, lane: true },
  },
  marsh: {
    act: 1,
    density: 0.2,
    kinds: mix(A1, { 'dead tree': 14, bush: 16, log: 5, tree: 6, rocks: 4, 'rogue corpses': 2 }),
    // Bog pools.
    presets: { chance: 0.75, skip: A1_GRASS, rooms: [rooms(2, A1_OUT('Swamp3'), A1_OUT('Swamp4')), rooms(1, A1_OUT('Swamp5'))] },
    stamps: { level: 6, skip: A1_GRASS },
  },
  highland: {
    act: 1,
    density: 0.22,
    kinds: mix(A1, { tree: 20, boulder: 5, rocks: 12, bush: 12, 'rogue stakes': 3, 'fallen camp': 3, bonfire: 1 }),
    presets: {
      chance: 0.45,
      skip: A1_GRASS,
      rooms: [rooms(2, ...['FallCmp7', 'FallCmp8'].map(A1_OUT)), rooms(2, ...['Cott3', 'Cott4', 'Cott3A', 'Cott4A'].map(A1_OUT)), rooms(1, A1_OUT('Ruin2'))],
    },
    stamps: { level: 7, skip: A1_GRASS },
  },
  monastery: { act: 1, density: 0.08, kinds: mix(A1, { 'rogue corpses': 6, 'dead tree': 3, bush: 4, rocks: 3 }) },
  catacombs: { act: 1, density: 0.07, kinds: mix(A1, { caskets: 8, 'rogue corpses': 3 }) },

  // The Rocky Waste and the Valley of Snakes: dunes, rocks and bones (Id 41; D2's valley has no stamps of its own).
  desert: { act: 2, density: 0.16, kinds: DESERT_KINDS, presets: DESERT_PRESETS, stamps: { level: 41, skip: A2_SAND } },
  // The Dry Hills: its palms and rocks (Id 42).
  hills: { act: 2, density: 0.16, kinds: DESERT_KINDS, presets: DESERT_PRESETS, stamps: { level: 42, skip: A2_SAND } },
  oasis: {
    act: 2,
    density: 0.22,
    kinds: mix(A2, { palm: 30, scrub: 18, 'dead tree': 3, rocks: 4, bones: 3 }),
    presets: { chance: 0.55, skip: A2_SAND, rooms: [rooms(3, A2_OUT('Oasis1'), A2_OUT('Oasis2')), rooms(1, A2_OUT('Desert6'), A2_OUT('Desert7'))] },
    stamps: { level: 43, skip: A2_SAND },
  },
  'lost-city': {
    act: 2,
    density: 0.18,
    kinds: mix(A2, { ruins: 18, obelisk: 3, rocks: 6, bones: 6, impaled: 2, urns: 6, 'dead guards': 3, scrub: 4 }),
    // The buried city's walls and floors.
    presets: {
      chance: 0.6,
      skip: [...A2_SAND, [0, 2]],
      rooms: [rooms(3, ...['Ruin3', 'Ruin4', 'Ruin5'].map(A2_OUT)), rooms(2, A2_OUT('Ruin1')), rooms(2, ...['Ruin1', 'Ruin2', 'Ruin7', 'Ruin8'].map((n) => `Act2/Ruin/${n}.ds1`))],
    },
  },
  tomb: { act: 2, density: 0.09, kinds: mix(A2, { urns: 10, sarcophagus: 4, bones: 6, 'dead guards': 3 }) },

  // Spider Forest and Flayer Jungle.
  jungle: {
    act: 3,
    density: 0.26,
    kinds: mix(A3, { 'jungle tree': 24, 'great tree': 4, fern: 18, totem: 5, idol: 2, 'web tree': 3, remains: 3 }),
  },
  'great-marsh': {
    act: 3,
    density: 0.2,
    kinds: mix(A3, { fern: 24, 'jungle tree': 10, remains: 4, 'hollow log': 4, totem: 2, 'web tree': 1 }),
  },
  kurast: {
    act: 3,
    density: 0.14,
    kinds: mix(A3, { 'jungle tree': 8, fern: 8, idol: 6, totem: 6, basket: 4, corpses: 3, remains: 2 }),
    // Kurast's huts and temples, slums to the city proper.
    presets: {
      chance: 0.55,
      // Their lots' grass and mud (any of the ground's variants) are left to the floor: a hut stands on the flagstones.
      skip: [
        [1, -1],
        [2, -1],
        [21, 0],
      ],
      rooms: ['Slums', 'Burbs', 'Metro'].map((part) => rooms(1, `Act3/Kurast/${part}08x08_0.ds1`, `Act3/Kurast/${part}08x08_1.ds1`)),
    },
  },
  durance: { act: 3, density: 0.04, kinds: mix(A3, { remains: 4, corpses: 2 }) },

  // The Outer Steppes, Plains of Despair and City of the Damned.
  steppes: {
    act: 4,
    density: 0.14,
    kinds: mix(A4, { crag: 8, 'bone pillar': 6, 'trapped souls': 6, 'skull pile': 6, bones: 6 }),
    // The mesa's ruined halls and arches.
    presets: {
      chance: 0.5,
      skip: [
        [10, 0],
        [10, 1],
        [10, 2],
      ],
      rooms: ['Outer', 'Mid', 'Chaos'].map((part) => rooms(1, `Act4/Mesa/${part}08X08_0.ds1`, `Act4/Mesa/${part}08X08_1.ds1`)),
    },
  },
  // The River of Flame.
  lava: {
    act: 4,
    density: 0.18,
    kinds: mix(A4, { 'lava rocks': 20, spire: 8, 'bone pillar': 5, bones: 6, damned: 3, hellfire: 1.5 }),
  },
  chaos: { act: 4, density: 0.08, kinds: mix(A4, { 'skull pile': 6, bones: 6, hellfire: 3, spire: 4 }) },

  // The Bloody Foothills' siege lines.
  siege: {
    act: 5,
    density: 0.18,
    kinds: mix(A5, {
      'snowy tree': 14,
      pine: 8,
      shrub: 10,
      rocks: 12,
      crag: 2,
      barricade: 4,
      'siege debris': 5,
      burning: 3,
      'death pole': 3,
      'fallen barbarian': 2,
      'odd objects': 2.2,
    }),
    // The Harrogath farmsteads and ruined houses below the siege.
    presets: {
      chance: 0.45,
      skip: [
        [0, 0],
        [0, 1],
      ],
      rooms: [rooms(2, ...['farm1', 'farm2'].map((n) => `Expansion/Siege/${n}.ds1`)), rooms(2, ...['NorthHouse1', 'NorthHouse2', 'WestHouse1', 'WestHouse2'].map((n) => `Expansion/Ruins/${n}.ds1`))],
    },
    // The Barricade's trees and rocks, drawn on its dirt (levels.txt gives them to the Frigid Highlands, Id 111, whose
    // ground here is snow; D2's Bloody Foothills have none).
    stamps: { level: 111, skip: [[0, 0]] },
  },
  // The Frigid Highlands, Arreat Plateau and the snowfields beyond.
  snowfield: {
    act: 5,
    density: 0.2,
    kinds: mix(A5, { 'snowy tree': 18, pine: 14, shrub: 10, rocks: 12, crag: 3, 'death pole': 3, 'skull piles': 3, 'fallen barbarian': 2, 'odd objects': 2.2 }),
    // Frozen lakes, and ruined houses standing in the snow.
    presets: {
      chance: 0.45,
      // The snow and its sprinkles (snow.dt1 6/0-12) are the area's own floor. The houses' floors are left to it too
      // (HOR-921): a yard of the Barricade's dirt (0/x: Act 5 - Barricade's lvltypes.txt lists Siege/Ground.dt1 first)
      // with patches of snow on it (6/5-8), its ramp (ascendors.dt1 4/x, 5/x) and floorboards (ruins/furnish.dt1 22/x),
      // each a hard-edged diamond on the snow. Their walls, fences and brush stand in it; the lakes keep their ice (42/x).
      skip: [...range(0, 12).map((sub): [number, number] => [6, sub]), [0, -1], [4, -1], [5, -1], [22, -1]],
      rooms: [rooms(2, ...['lake1', 'lake2', 'lake5', 'lake6'].map((n) => `Expansion/Siege/${n}.ds1`)), rooms(2, ...['NorthHouse6', 'NorthHouse7', 'WestHouse5', 'WestHouse6'].map((n) => `Expansion/Ruins/${n}.ds1`))],
    },
    // The snowy Barricade's dirt patches and snowy trees and rocks, drawn on its snow (the Frozen Tundra, Id 117).
    stamps: { level: 117, skip: [[6, 0]] },
  },
  ice: { act: 5, density: 0.06, kinds: mix(A5, { 'ice jars': 6, dead: 4 }) },
  temple: { act: 5, density: 0.07, kinds: mix(A5, { jars: 6, 'ground tombs': 4, dead: 3 }) },
  summit: { act: 5, density: 0.08, kinds: mix(A5, { rocks: 10, crag: 4, 'snowy tree': 2 }) },
  keep: { act: 5, density: 0.07, kinds: mix(A5, { tombs: 8, jars: 3, dead: 3 }) },

  // Tristram (HOR-1632), the Search for Cain's side area, laid by no area yet: D2's town (lvlprest.txt's "Act 1 -
  // Tristram", one DS1 of 43 × 48 cells), its burnt houses, walls and river, cut into pieces over Act I's grass, among
  // the wilderness's trees, graves and dead.
  tristram: {
    act: 1,
    density: 0.12,
    kinds: mix(A1, { tree: 10, 'dead tree': 6, bush: 8, graves: 3, 'rogue corpses': 3, rocks: 4 }),
    presets: { chance: 1, skip: A1_GRASS, rooms: [rooms(1, TRISTRAM_ROOM)] },
  },
};

/**
 * The levels.txt level whose object groups give each outdoor set its chests (HOR-4958), as its stamps' level where it
 * has one: D2 rolls each of a level's ObjGrp in each of its 8×8-tile rooms at ObjPrb + 1 in 100, picks one of the
 * group's objects by PROB, and a chest (PopulateFn 3) comes once in the room. Act IV's levels lay none.
 */
export const FIELD_LEVELS: Record<string, number> = {
  moor: 2,
  plains: 3,
  stony: 4,
  wood: 5,
  marsh: 6,
  highland: 7,
  desert: 41,
  hills: 42,
  oasis: 43,
  'lost-city': 44,
  jungle: 76,
  'great-marsh': 77,
  kurast: 79,
  siege: 110,
  snowfield: 117,
};

/** objects.txt's wells: OperateFn 22, which heals and cures (HOR-4959). */
export const isWell = (row: Row) => row.OperateFn === '22';

/**
 * The well a level's object groups lay (FIELD_LEVELS, HOR-4959): the likeliest of its wells, with the chance an 8×8-tile
 * room has one of them (each group's roll times its wells' share, summed). Null where its groups lay none.
 */
export function levelWell(level: Row, groups: Row[], objectRows: Row[]) {
  let best: { row: Row; chance: number } | null = null;
  let chance = 0;
  for (let i = 0; i < 8; i++) {
    const group = groups.find((g) => groupKey(g) === level[`ObjGrp${i}`] && level[`ObjGrp${i}`] !== '0');
    if (!group) continue;
    const roll = (Number(level[`ObjPrb${i}`]) + 1) / 100;
    for (let k = 0; k < 8; k++) {
      const row = objectRows.find((r) => r.Id === group[`ID${k}`]);
      const share = (Number(group[`PROB${k}`]) || 0) / 100;
      if (!row || !isWell(row) || share <= 0) continue;
      chance += roll * share;
      if (!best || roll * share > best.chance) best = { row, chance: roll * share };
    }
  }
  return best && { row: best.row, chance };
}

/** objects.txt's chests: D2 opens one for loot as a chest (OperateFn 4), and names it one. */
export const isChest = (row: Row) => row.OperateFn === '4' && /chest/i.test(row.Name);

/**
 * The chests a level's object groups lay (FIELD_LEVELS), each with the chance an 8×8-tile room has it: its group's
 * roll (ObjPrb + 1 in 100) times its share of the group (PROB in 100), summed over the groups it's in. A chest whose
 * Token another object's row shares is left out: D2 draws a row by its Token, so it looks like the other.
 */
export function levelChests(level: Row, groups: Row[], objectRows: Row[]) {
  const out = new Map<string, { row: Row; chance: number }>();
  for (let i = 0; i < 8; i++) {
    const group = groups.find((g) => groupKey(g) === level[`ObjGrp${i}`] && level[`ObjGrp${i}`] !== '0');
    if (!group) continue;
    const roll = (Number(level[`ObjPrb${i}`]) + 1) / 100;
    for (let k = 0; k < 8; k++) {
      const row = objectRows.find((r) => r.Id === group[`ID${k}`]);
      const share = (Number(group[`PROB${k}`]) || 0) / 100;
      if (!row || !isChest(row) || share <= 0) continue;
      if (objectRows.some((r) => r.Token === row.Token && r !== row && !isChest(r) && r.Name !== 'Dummy' && r.Name !== 'not used')) continue;
      const known = out.get(row.Id);
      out.set(row.Id, { row, chance: (known?.chance ?? 0) + roll * share });
    }
  }
  return [...out.values()];
}

/**
 * The Search for Cain's objects (HOR-1632), by objects.txt Id, each in every mode objects.txt gives it (its Mode0-7):
 * the Cairn Stones, StoneAlpha to StoneLambda (S1-S5: unlit NU, lighting OP, lit ON) round StoneTheta (S6, NU alone);
 * the Gibbet (GI: Cain hanging NU, its fall OP, then open ON and S1); the Tree of Inifuss (IT); and "cain portal"
 * (row 189, tP, the blue portal he leaves Tristram by: opening OP, open ON, closing S1, gone S2).
 */
export const QUEST_OBJECTS: Record<string, number> = {
  cairnStone1: 17,
  cairnStone2: 18,
  cairnStone3: 19,
  cairnStone4: 20,
  cairnStone5: 21,
  cairnStone6: 22,
  gibbet: 26,
  inifuss: 30,
  cainPortal: 189,
};

/**
 * The portals, each its opening (OP) then its loop (ON): the red one that opens where an act boss falls (HOR-132),
 * objects.txt's Permanent Town Portal (PP, the red one to Tristram and the Cow Level); and the blue Town Portal a scroll
 * opens (TP, row 59, the object SKILLITEM_TownPortalScrollSpell spawns), the endgame's way home (HOR-8286).
 */
const PORTALS = [
  { token: 'PP', name: 'redportal' },
  { token: 'TP', name: 'blueportal' },
] as const;

// Missiles and overlays the shrines play: their effects' fire and the state icons D2 shows over the head.
const MISSILES = ['fireball', 'explodingarrowexp', 'explosivepotionexp'];
const OVERLAYS = ['shrine_armor', 'shrine_combat', 'shrine_skill', 'shrine_experience'];

const D2_FPS = 25;
const PAGE = 2048;
/** A preset room's pages are this wide. */
const ROOM_PAGE = 1024;
export const PAD = 2;

/** One extracted animation: palette indices per frame over `box`, which is relative to its feet. */
interface Art {
  box: Sheet['box'];
  frames: Uint8Array[];
  fps: number;
  /** Layers D2 blends by brightness, frame for frame with the rest. */
  glow?: Art;
}

/** Where one animation's frames sit in an act's atlas pages, as the game reads them. */
export interface PropSheet {
  page: number;
  x: number;
  y: number;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  columns: number;
  originX: number;
  originY: number;
  fps: number;
  /** objects.txt light radius (in tiles) and colour for things that glow, for lighting. */
  light?: { radius: number; color: number };
  /** Its flames and glows, to draw additively over it. */
  glow?: PropSheet;
  /**
   * A container D2 opens (opensInD2, HOR-1117): objects.txt's OperateFn and its OP mode, the opening it plays once; and
   * the critters it lets loose as that ends (critterOf, HOR-4957), by monstats.txt Id.
   */
  opens?: { fn: number; sheet: PropSheet; critters?: string };
  /** The sound it loops as it stands, an audio.json key (scenery-sounds.ts OBJECT_LOOPS, HOR-4948): a fire's, flies'. */
  loop?: string;
}

/** A critter's walk (HOR-4957) in an act's palette, at animdata.d2's rate, and its monstats.txt Run (subtiles a second). */
export type CritterSheet = SheetInfo & { fps: number; run: number };

/** A preset room as the game lays it: its size in cells, how often it's chosen, and its pieces by cell. */
export interface PresetSheet {
  file: string;
  width: number;
  height: number;
  weight: number;
  /** Its own atlas pages: its pieces' sheets are on these. */
  pages: string[];
  pieces: { layer: PresetLayer; x: number; y: number; prop: PropSheet }[];
  /**
   * The objects it places (HOR-4956, room-objects.ts), at their feet from its first cell's centre: each in its mode, the
   * floor circle it keeps walkers out of (objects.txt HasCollision at its SizeX × SizeY), and a container's opening as a
   * scattered one's (opensInD2). Absent from a Scenery part before it.
   */
  objects?: { x: number; y: number; prop: PropSheet; block: number; flat: boolean }[];
  /**
   * Its objects' lights (HOR-4956), in objects.txt's Lit as a PropSheet's light is: each its own, or, past ROOM_LIGHTS,
   * all as one (oneLight). The burning cottage's fifteen fires would take a quarter of the lights a screen draws.
   */
  lights?: { x: number; y: number; radius: number; color: number }[];
}

/** A set's stamps as the game lays them (src/game/stamps.ts): its lvlsub.txt rows at its level's theme. */
export interface StampsSheet {
  lane: boolean;
  rows: {
    /** lvlsub.txt's Name ("Puddles"), for the logs. */
    name: string;
    chance: number;
    trials: number;
    max: number;
    stamps: {
      width: number;
      height: number;
      covers: number[];
      takes: number[];
      /** The cells that block walking, each with its floor circle's radius (a wall's blocking subtiles' area). */
      blocks: { cell: number; radius: number }[];
      pieces: { layer: PresetLayer; x: number; y: number; prop: PropSheet }[];
    }[];
  }[];
}

export interface SceneryManifest {
  /** Pixels between neighbouring frames in the atlas pages. */
  gap: number;
  /** The tile sets and preset rooms the install's MPQs held damaged, left out (HOR-2702), each with its MPQ. */
  skipped?: string[];
  /**
   * Each act's light sources and shrines, on pages of their own; and the critters its containers let loose (HOR-4957),
   * by monstats.txt Id, absent from a Scenery part before them and from an act none lets loose.
   */
  acts: Record<string, { pages: string[]; lights: PropSheet[]; shrines: Record<Mode, PropSheet>[]; critters?: Record<string, CritterSheet> }>;
  /** Each scenery set's scattered pieces, on pages of their own, so an area's art comes and goes with it. */
  sets: Record<
    string,
    {
      act: number;
      pages: string[];
      density: number;
      kinds: { name: string; weight: number; block: number; flat: boolean; cluster?: KindDef['cluster']; props: PropSheet[] }[];
      /** D2's preset rooms laid as landmarks, and the chance a plot of ground holds one (src/game/presets.ts). */
      presets?: { chance: number; rooms: PresetSheet[] };
      /** lvlsub.txt's stamps (src/game/stamps.ts), their pieces on the set's own pages. */
      stamps?: StampsSheet;
      /**
       * Its chests (HOR-4958, FIELD_LEVELS): each one's look with its opening, and the chance an 8×8-tile room has it;
       * absent from a set whose level lays none, and from a Scenery part before them. D2's block walking; these don't,
       * as most of the scattered scenery doesn't: at Act I's one in two or three rooms they hemmed the kiting hero in
       * (the pacing check's fresh deaths went from 3 to 6 of 14 runs), and she kicks one open walking into it.
       */
      chests?: { prop: PropSheet; chance: number }[];
      /**
       * Its well (HOR-4959, levelWell): its looks full (NU), half (OP) and dry (ON), the floor circle it blocks, and the
       * chance an 8×8-tile room has one; absent from a set whose level lays none.
       */
      well?: { modes: Record<Mode, PropSheet>; block: number; chance: number };
    }
  >;
  /**
   * The Search for Cain's objects (QUEST_OBJECTS, HOR-1632) on pages of their own in Act I's palette, each in its modes,
   * with objects.txt's light in a mode it glows in. Absent from a Scenery part before it.
   */
  quest?: {
    pages: string[];
    objects: Record<string, Partial<Record<ObjectMode, PropSheet>>>;
    /**
     * The Cairn Stones' own room (HOR-4956, CAIRN_ROOM): its floor and walls from the middle of its five lighting stones,
     * and where its six stones stand from there (cairnStone1-6). Absent from a Scenery part before it.
     */
    room?: { pieces: { layer: PresetLayer; x: number; y: number; prop: PropSheet }[]; stones: { x: number; y: number }[] };
  };
  shrineTypes: Record<string, { name: string; message: string; sound: string; duration: number; arg: number; rarity: number }>;
  /**
   * Each area's own light (HOR-4915), by act (levels.txt Act, 0-4) and areaKey(name): levels.txt Intensity and its
   * Red/Green/Blue, 0-255. An area whose three colours are all 0 isn't here: D2 lights it by its act's day. Absent from a
   * Scenery part before it.
   */
  areaLights?: Record<string, { intensity: number; red: number; green: number; blue: number }>[];
  /** Missile and overlay sheets in tools/extract-missiles.ts's format. */
  missiles: Record<
    string,
    {
      file: string;
      directions: number;
      framesPerDirection: number;
      frameWidth: number;
      frameHeight: number;
      originX: number;
      originY: number;
      fps: number;
      blend: 'add' | 'normal';
      loopStart?: number;
      loopEnd?: number;
      explosion?: string;
      /** The light it casts, in missiles.json's terms (the red portal's, from objects.txt). */
      light?: { radius: number; color: number };
    }
  >;
}

export function extractScenery(ctx: Context) {
  rmSync(join(ctx.out, 'scenery'), { recursive: true, force: true });
  const objectRows = ctx.readTable('data\\global\\excel\\objects.txt');
  const dt1s = new Map<string, Dt1Tile[]>();
  /** Tile sets and preset rooms an MPQ holds damaged, left out (HOR-2702). */
  const skipped: string[] = [];
  const readDt1 = (file: string) => {
    if (!dt1s.has(file)) {
      const path = `data\\global\\tiles\\${file.replace(/\//g, '\\')}`;
      const data = readOrSkip(ctx.archives, path, skipped);
      // One that doesn't decode is left out, as one the install lacks (HOR-2747).
      dt1s.set(file, (data && decodedOrSkip(path, () => decodeDt1(data))) || []);
    }
    return dt1s.get(file)!;
  };
  const objectRow = (token: string) => objectRows.find((r) => r.Token === token && r.Name !== 'Dummy' && r.Name !== 'not used') ?? objectRows.find((r) => r.Token === token);

  const manifest: SceneryManifest = { gap: PAD, acts: {}, sets: {}, shrineTypes: {}, missiles: {} };
  let props = 0;
  /** Draws pieces into an atlas, skipping (and reporting) the ones the install lacks. */
  const drawer =
    (atlas: Atlas, what: string) =>
    (piece: Piece): PropSheet | null => {
      const drawn = 'dt1' in piece ? tileArt(readDt1(piece.dt1), piece) : objectArt(ctx, objectRow(piece.token), piece.token, piece.mode, piece.still);
      if (!drawn) {
        console.warn(`scenery: ${what} missing`, JSON.stringify(piece));
        return null;
      }
      props++;
      const sheet: PropSheet = atlas.add(drawn);
      const row = 'token' in piece ? objectRow(piece.token) : undefined;
      const light = row && 'token' in piece ? lightOf(row, piece.mode) : undefined;
      if (light) sheet.light = light;
      if ('token' in piece && OBJECT_LOOPS[piece.token]) sheet.loop = OBJECT_LOOPS[piece.token];
      // A container's opening, as objects.txt plays its OP mode; without it, it stays scenery.
      const opens = row && 'token' in piece && opensInD2(row) ? objectArt(ctx, row, piece.token, 'OP') : null;
      if (opens) sheet.opens = opening(row!, atlas.add(opens));
      return sheet;
    };
  ACTS.forEach((def, i) => {
    const act = i + 1;
    const atlas = new Atlas();
    const art = drawer(atlas, `act ${act}`);
    const lights = def.lights.flatMap((p) => art(p) ?? []);
    const shrines = def.shrines.flatMap((token) => {
      const modes = MODES.map((mode) => art({ token, mode }));
      return modes.every(Boolean) ? [Object.fromEntries(MODES.map((m, k) => [m, modes[k]!])) as Record<Mode, PropSheet>] : [];
    });
    const pages = atlas.write(ctx.out, `scenery/act${act}`, ctx.palette(def.palette));
    manifest.acts[act] = { pages, lights, shrines };
    console.log(`scenery: act ${act}: ${lights.length} lights, ${shrines.length} shrines; ${pages.length} pages`);
  });
  const lvlsub = ctx.readTable('data\\global\\excel\\lvlsub.txt');
  /** The critters each act's containers let loose (HOR-4957), by act. */
  const critters = new Map<number, Set<string>>();
  const levels = ctx.readTable('data\\global\\excel\\levels.txt');
  const objectGroups = ctx.readTable('data\\global\\excel\\objgroup.txt');
  for (const [name, def] of Object.entries(SETS)) {
    const atlas = new Atlas();
    const art = drawer(atlas, name);
    const palette = ctx.palette(ACTS[def.act - 1].palette);
    const stamps = def.stamps && stampSheets(ctx, name, def.stamps, { lvlsub, levels }, atlas, palette, readDt1, skipped);
    // With stamps, the scatter keeps D2's objects alone: the stamps are its tiles.
    const scattered = stamps ? def.kinds.map((k) => ({ ...k, pieces: k.pieces.filter((p) => 'token' in p) })).filter((k) => k.pieces.length) : def.kinds;
    const kinds = scattered
      .map((kind) => ({
        name: kind.name,
        weight: kind.weight,
        block: kind.block ?? 0,
        flat: kind.flat ?? kind.pieces.some((p) => 'token' in p && objectRow(p.token)?.DrawUnder === '2'),
        cluster: kind.cluster,
        props: kind.pieces.flatMap((p) => art(p) ?? []),
      }))
      .filter((k) => k.props.length > 0);
    // The objects keep the rate they had among the tiles.
    const share = kinds.reduce((n, k) => n + k.weight, 0) / def.kinds.reduce((n, k) => n + k.weight, 0);
    const density = stamps ? def.density * share : def.density;
    const presets = def.presets && presetSheets(ctx, name, def.act, def.presets, objectRows, palette, readDt1, skipped);
    const chests = chestSheets(ctx, name, levels, objectGroups, objectRows, atlas);
    const well = wellSheets(ctx, name, levels, objectGroups, objectRows, atlas);
    const pages = atlas.write(ctx.out, `scenery/${name}`, palette);
    manifest.sets[name] = { act: def.act, pages, density, kinds, ...(presets && { presets }), ...(stamps && { stamps }), ...(chests.length > 0 && { chests }), ...(well && { well }) };
    if (well) console.log(`scenery: ${name}: a well ${(well.chance * 100).toFixed(1)}% a room`);
    if (chests.length) console.log(`scenery: ${name}: chests ${chests.map((c) => `${(c.chance * 100).toFixed(1)}%`).join(', ')} a room`);
    const roomObjectProps = presets?.rooms.flatMap((r) => (r.objects ?? []).map((o) => o.prop)) ?? [];
    for (const prop of [...kinds.flatMap((k) => k.props), ...roomObjectProps]) {
      if (prop.opens?.critters) critters.set(def.act, (critters.get(def.act) ?? new Set()).add(prop.opens.critters));
    }
    if (stamps) console.log(`scenery: ${name}: stamps ${stamps.rows.map((r) => `${r.name} ${r.chance}%×${r.max} (${r.stamps.length})`).join(', ')}`);
    const roomsSaid = presets ? `; ${presets.rooms.length} preset rooms (${presets.rooms.reduce((n, r) => n + r.pages.length, 0)} pages)` : '';
    const opening = kinds.reduce((n, k) => n + k.props.filter((p) => p.opens).length, 0);
    console.log(`scenery: ${name}: ${kinds.map((k) => `${k.props.length} ${k.name}`).join(', ')} (${opening} open)${roomsSaid}; ${pages.length} pages`);
  }

  for (const [act, ids] of critters) manifest.acts[act].critters = critterLooks(ctx, act, [...ids].sort());

  const strings = readStrings(ctx.archives);
  const shrineRows = ctx.readTable('data\\global\\excel\\shrines.txt');
  for (const [code, { id }] of Object.entries(SHRINE_TYPES)) {
    const row = shrineRows.find((r) => r.Code === code);
    if (!row) continue;
    manifest.shrineTypes[id] = {
      name: strings.get(`ShrId${code}`) ?? row['Shrine name'],
      message: strings.get(`ShrMsg${code}`) ?? '',
      sound: `shrine.${id}`,
      duration: Number(row['Duration in frames']) / D2_FPS,
      arg: Number(row.Arg0),
      rarity: Number(row.rarity) || 1,
    };
  }

  manifest.areaLights = areaLights(ctx.readTable('data\\global\\excel\\levels.txt'), strings);
  extractEffects(ctx, manifest);
  for (const portal of PORTALS) extractPortal(ctx, manifest, portal, objectRow(portal.token));
  manifest.quest = questObjects(ctx, objectRows, readDt1);
  // With the files left out for not decoding (HOR-2747), for COPY DIAGNOSTICS and REPORT.
  const left = [...skipped, ...leftOutFiles()];
  if (left.length) manifest.skipped = [...new Set(left)];
  ctx.writeManifest('scenery', manifest);
  console.log(`scenery: ${props} sheets, ${Object.keys(manifest.shrineTypes).length} shrine types`);
}

/**
 * The critters an act's containers let loose (HOR-4957): each one's walk (monstats.txt's Code in WL, with its
 * monstats2.txt BaseW and first variants, as the camp's chickens are drawn) in the act's palette, at animdata.d2's rate,
 * with its monstats.txt Run.
 */
function critterLooks(ctx: Context, act: number, ids: string[]) {
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  const animData = readAnimData(ctx.archives);
  const palette = ctx.palette(ACTS[act - 1].palette);
  const out: Record<string, CritterSheet> = {};
  for (const id of ids) {
    const stats = monstats.find((r) => r.Id === id);
    const row = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
    const token = stats?.Code ?? '';
    const variant = (component: string) => {
      if (!row || column(row, component) !== '1') return null;
      const first = column(row, `${component}v`).replace(/"/g, '').split(',')[0];
      return first && first !== 'nil' ? first : null;
    };
    const sheet = stats && row ? composite(ctx.archives, `data\\global\\monsters\\${token}`, token, 'WL', row.BaseW, variant) : null;
    if (!stats || !row || !sheet) {
      console.warn(`scenery: act ${act}: no critter ${id}`);
      continue;
    }
    const info = writeSheet(ctx.out, `scenery/critters/${id}-act${act}.png`, sheet, palette);
    out[id] = { ...info, fps: animFps(animData.get(`${token}WL${row.BaseW}`.toUpperCase())), run: Number(stats.Run) || Number(stats.Velocity) || 1 };
  }
  console.log(`scenery: act ${act}: critters ${Object.keys(out).join(', ')}`);
  return out;
}

/**
 * levels.txt's light by act and area (SceneryManifest areaLights), each area filed as extract-audio.ts files its
 * ambience: under its English name and its internal one, and a multi-level area also without " level 1".
 */
function areaLights(levels: Row[], strings: Map<string, string>) {
  const acts: NonNullable<SceneryManifest['areaLights']> = [];
  for (const level of levels) {
    const act = Number(level.Act);
    const [red, green, blue, intensity] = [level.Red, level.Green, level.Blue, level.Intensity].map((v) => Number(v) || 0);
    if (!level.Id || !(act >= 0) || red + green + blue === 0) continue;
    const areas = (acts[act] ??= {});
    const names = [strings.get(level.LevelName), level.LevelName].filter((n): n is string => !!n).map(areaKey);
    for (const name of [...names, ...names.map((n) => n.replace(/ level 1$/, ''))]) areas[name] ??= { intensity, red, green, blue };
  }
  return acts;
}

/**
 * lvlprest.txt's "Act 1 - Cairn Stones" (Def 160), the Stony Field's room D2 sets its stones in: its one DS1. Left out of
 * the Stony Field's rooms till its stones came (the 15 Oct terrain record), it lies under the quest's (HOR-4956).
 */
export const CAIRN_ROOM = 'Act1/Outdoors/cairn2.ds1';

/** The quest objects (SceneryManifest quest): every mode objects.txt gives each, on pages of their own; the stones' room. */
function questObjects(ctx: Context, objectRows: Row[], readDt1: (file: string) => Dt1Tile[]): SceneryManifest['quest'] {
  const atlas = new Atlas();
  const objects: NonNullable<SceneryManifest['quest']>['objects'] = {};
  for (const [name, id] of Object.entries(QUEST_OBJECTS)) {
    const row = objectRows.find((r) => r.Id === String(id));
    const modes: Partial<Record<ObjectMode, PropSheet>> = {};
    OBJECT_MODES.forEach((mode, i) => {
      if (row?.[`Mode${i}`] !== '1') return;
      const art = objectArt(ctx, row, row.Token, mode);
      if (!art) return console.warn(`scenery: quest object ${name} (${row.Token} ${mode}) missing`);
      const light = lightOf(row, mode);
      modes[mode] = { ...atlas.add(art), ...(light && { light }) };
    });
    if (Object.keys(modes).length) objects[name] = modes;
    else console.warn(`scenery: no quest object ${name} (objects.txt ${id})`);
  }
  const room = cairnRoom(ctx, readDt1, atlas);
  const pages = atlas.write(ctx.out, 'scenery/quest', ctx.palette('act1'));
  console.log(`scenery: quest: ${Object.entries(objects).map(([name, modes]) => `${name} ${Object.keys(modes).join('/')}`).join(', ')}${room ? `; its room, ${room.pieces.length} pieces` : ''}; ${pages.length} pages`);
  return { pages, objects, ...(room && { room }) };
}

/**
 * The Cairn Stones' room (CAIRN_ROOM) for the quest's pages: its floor and walls over Act I's grass, and its stones'
 * spots (by D2's Act I preset table, room-objects.ts: StoneAlpha to StoneTheta, objects.txt 17-22), all from the middle
 * of the five that light.
 */
function cairnRoom(ctx: Context, readDt1: (file: string) => Dt1Tile[], atlas: Atlas) {
  const data = ctx.archives.read(`data\\global\\tiles\\${CAIRN_ROOM.replace(/\//g, '\\')}`);
  const room = data && decodedOrSkip(CAIRN_ROOM, () => ({ ...presetRoom(data, readDt1, ctx.palette('act1'), [[0, 0]]), objects: placedObjects(decodeDs1(data).objects) }));
  if (!room) {
    console.warn(`scenery: no ${CAIRN_ROOM}`);
    return undefined;
  }
  const stones: { x: number; y: number }[] = [];
  for (const o of room.objects) {
    const stone = (roomObject(1, o.id)?.id ?? 0) - QUEST_OBJECTS.cairnStone1;
    if (stone >= 0 && stone < 6) stones[stone] = { x: o.x, y: o.y };
  }
  if (stones.filter(Boolean).length < 6) {
    console.warn(`scenery: ${CAIRN_ROOM} places ${stones.filter(Boolean).length} of the six stones`);
    return undefined;
  }
  const mid = { x: stones.slice(0, 5).reduce((n, s) => n + s.x, 0) / 5, y: stones.slice(0, 5).reduce((n, s) => n + s.y, 0) / 5 };
  const from = (p: { x: number; y: number }) => ({ x: Math.round(p.x - mid.x), y: Math.round(p.y - mid.y) });
  const sheets = new Map<string, PropSheet>();
  for (const p of [...room.pieces].sort((a, b) => b.art.box.height - a.art.box.height)) if (!sheets.has(p.key)) sheets.set(p.key, atlas.add(p.art));
  return { pieces: room.pieces.map((p) => ({ layer: p.layer, ...from(p), prop: sheets.get(p.key)! })), stones: stones.map(from) };
}

/**
 * A set's preset rooms, each drawn into pages of its own (the game loads a room's as it comes near, and lets them go
 * once it's behind): pieces that look alike (the same tile drawn the same) share a sheet.
 */
function presetSheets(ctx: Context, set: string, act: number, def: PresetsDef, objectRows: Row[], palette: Palette, readDt1: (file: string) => Dt1Tile[], skipped: string[]) {
  const out: PresetSheet[] = [];
  for (const { files, weight = 1 } of def.rooms) {
    for (const file of files) {
      // Narrow pages: a room's pieces are a tile wide or so, and a page is only as tall as it's filled.
      const atlas = new Atlas(ROOM_PAGE);
      const sheets = new Map<string, PropSheet>();
      const data = readOrSkip(ctx.archives, `data\\global\\tiles\\${file.replace(/\//g, '\\')}`, skipped);
      if (!data) {
        console.warn(`scenery: preset ${file} missing`);
        continue;
      }
      // One that doesn't decode is left out, as one the install lacks (HOR-2747).
      const room = decodedOrSkip(file, () => presetRoom(data, readDt1, palette, def.skip));
      if (!room) continue;
      // Each look once, tallest first, so the shelves waste little.
      const looks = new Map(room.pieces.map((p) => [p.key, p.art]));
      for (const [key, art] of [...looks].sort((a, b) => b[1].box.height - a[1].box.height)) sheets.set(key, atlas.add(art));
      const pieces = room.pieces.map(({ layer, x, y, key }) => ({ layer, x, y, prop: sheets.get(key)! }));
      // Tristram's objects are its map's (extract-tristram.ts): the set laid by no area keeps its tiles alone.
      const { objects, lights } = file === TRISTRAM_ROOM ? { objects: [], lights: [] } : roomObjects(ctx, file, act, placedObjects(decodeDs1(data).objects), objectRows, atlas);
      const pages = atlas.write(ctx.out, `scenery/${set}-room${out.length}`, palette);
      out.push({ file, width: room.width, height: room.height, weight: weight / files.length, pages, pieces, ...(objects.length > 0 && { objects }), ...(lights.length > 0 && { lights }) });
    }
  }
  return { chance: def.chance, rooms: out };
}

/**
 * A preset room's objects (HOR-4956), each look drawn once into its atlas, and their lights (PresetSheet lights,
 * roomLights). An object objects.txt doesn't draw (Draw 0: the gold's place holder, the Chaos halls' glows) still lights.
 */
export function roomObjects(ctx: Context, file: string, act: number, placed: { id: number; x: number; y: number }[], objectRows: Row[], atlas: Atlas) {
  const drawn = new Map<string, PropSheet | null>();
  const objects: NonNullable<PresetSheet['objects']> = [];
  const lit: { x: number; y: number; radius: number; color: number }[] = [];
  const unknown = new Set<number>();
  for (const o of placed) {
    const def = roomObject(act, o.id);
    // One D2's own table lays nothing for.
    if (def === null) continue;
    const row = def && objectRows.find((r) => r.Id === String(def.id));
    if (!def || !row) {
      unknown.add(o.id);
      continue;
    }
    const at = { x: o.x, y: o.y };
    const light = lightOf(row, def.mode);
    if (light) lit.push({ ...at, ...light });
    if (row.Draw === '0') continue;
    const key = `${def.id}/${def.mode}`;
    if (!drawn.has(key)) {
      const art = objectArt(ctx, row, row.Token, def.mode);
      if (!art) console.warn(`scenery: ${file}: no ${row.Token} ${def.mode}`);
      const sheet = art ? atlas.add(art) : null;
      // A container's opening, as a scattered one's; without it, it stays scenery.
      const opens = sheet && opensInD2(row) ? objectArt(ctx, row, row.Token, 'OP') : null;
      if (sheet && opens) sheet.opens = opening(row, atlas.add(opens));
      drawn.set(key, sheet);
    }
    const prop = drawn.get(key);
    if (!prop) continue;
    const mode = OBJECT_MODES.indexOf(def.mode);
    const block = row[`HasCollision${mode}`] === '1' ? blockRadius((Number(row.SizeX) || 0) * (Number(row.SizeY) || 0)) : 0;
    objects.push({ ...at, prop, block, flat: row.DrawUnder === '2' });
  }
  if (unknown.size) console.warn(`scenery: ${file}: no preset object for act ${act}'s ${[...unknown].join(', ')}`);
  return { objects, lights: roomLights(lit) };
}

/** A room lights with each of its objects' lights up to this many; past it, with them all as one. */
export const ROOM_LIGHTS = 4;

/** A room's lights (PresetSheet lights): each its own up to ROOM_LIGHTS, else one (oneLight). */
export function roomLights(lit: { x: number; y: number; radius: number; color: number }[]) {
  if (lit.length > ROOM_LIGHTS) return [oneLight(lit)!];
  return lit.map((l) => ({ ...l, x: Math.round(l.x), y: Math.round(l.y) }));
}

/** A floor subtile's reach in world units (lighting.ts's SUBTILE): a light's radius is in subtiles. */
const SUBTILE = 16 * Math.SQRT2;

/**
 * Lights as one (PresetSheet light): at their middle, its reach the brightest one's plus the farthest one's distance
 * from there (twice it, in Lit, which the game halves), in the brightest one's colour.
 */
export function oneLight(lit: { x: number; y: number; radius: number; color: number }[]) {
  if (lit.length === 0) return undefined;
  const x = lit.reduce((n, l) => n + l.x, 0) / lit.length;
  const y = lit.reduce((n, l) => n + l.y, 0) / lit.length;
  const spread = Math.max(...lit.map((l) => Math.hypot(l.x - x, (l.y - y) * 2))) / SUBTILE;
  const brightest = lit.reduce((a, b) => (b.radius > a.radius ? b : a));
  return { x: Math.round(x), y: Math.round(y), radius: Math.round(brightest.radius + 2 * spread), color: brightest.color };
}

/** A set's well (levelWell at its FIELD_LEVELS level), its three looks drawn into the set's atlas. */
function wellSheets(ctx: Context, set: string, levels: Row[], groups: Row[], objectRows: Row[], atlas: Atlas) {
  const level = levels.find((r) => r.Id === String(FIELD_LEVELS[set]));
  const found = level && levelWell(level, groups, objectRows);
  if (!found) return undefined;
  const { row, chance } = found;
  const looks = MODES.map((mode) => objectArt(ctx, row, row.Token, mode));
  if (looks.some((l) => !l)) {
    console.warn(`scenery: ${set}: no well ${row.Token} (${row.Id})`);
    return undefined;
  }
  const modes = Object.fromEntries(MODES.map((mode, i) => [mode, atlas.add(looks[i]!)])) as Record<Mode, PropSheet>;
  return { modes, block: blockRadius((Number(row.SizeX) || 0) * (Number(row.SizeY) || 0)), chance };
}

/** A set's chests (levelChests at its FIELD_LEVELS level), each drawn shut with its opening into the set's atlas. */
function chestSheets(ctx: Context, set: string, levels: Row[], groups: Row[], objectRows: Row[], atlas: Atlas) {
  const level = levels.find((r) => r.Id === String(FIELD_LEVELS[set]));
  if (!level) return [];
  return levelChests(level, groups, objectRows).flatMap(({ row, chance }) => {
    const shut = objectArt(ctx, row, row.Token, 'NU', true);
    const opens = objectArt(ctx, row, row.Token, 'OP');
    if (!shut || !opens) {
      console.warn(`scenery: ${set}: no chest ${row.Token} (${row.Id})`);
      return [];
    }
    const prop = atlas.add(shut);
    prop.opens = opening(row, atlas.add(opens));
    return [{ prop, chance }];
  });
}

/**
 * A set's lvlsub.txt stamps: the rows of its level's SubType that its SubTheme turns on at all, each sub-DS1's groups
 * cut into stamps (presets.ts presetStamps) and drawn into the set's atlas, pieces that look alike sharing a sheet.
 */
function stampSheets(ctx: Context, set: string, def: StampsDef, tables: { lvlsub: Row[]; levels: Row[] }, atlas: Atlas, palette: Palette, readDt1: (file: string) => Dt1Tile[], skipped: string[]): StampsSheet | undefined {
  const level = tables.levels.find((r) => r.Id === String(def.level));
  const type = level?.SubType;
  const theme = Number(level?.SubTheme);
  if (!level || !type || type === '-1' || !(theme >= 0)) {
    console.warn(`scenery: ${set}: levels.txt ${def.level} has no stamps`);
    return undefined;
  }
  const sheets = new Map<string, PropSheet>();
  const rows: StampsSheet['rows'] = [];
  for (const row of tables.lvlsub.filter((r) => r.Type === type)) {
    const chance = Number(row[`Prob${theme}`]);
    const max = Number(row[`Max${theme}`]);
    if (!(chance > 0 && max > 0)) continue;
    const path = `data\\global\\tiles\\${row.File.replace(/\//g, '\\')}`;
    const data = readOrSkip(ctx.archives, path, skipped);
    const cut = data && decodedOrSkip(row.File, () => presetStamps(data, readDt1, palette, def.skip));
    if (!cut?.length) {
      console.warn(`scenery: ${set}: stamps ${row.File} missing`);
      continue;
    }
    const stamps = cut.map((stamp) => {
      // Each look once: a stamp's pieces are a set's dozens of puddle, tree and shadow tiles over and over.
      for (const p of stamp.pieces) if (!sheets.has(p.key)) sheets.set(p.key, atlas.add(p.art));
      return {
        width: stamp.width,
        height: stamp.height,
        covers: stamp.covers,
        takes: stamp.takes,
        blocks: stamp.blocks.map(({ cell, subtiles }) => ({ cell, radius: blockRadius(subtiles) })),
        pieces: stamp.pieces.map(({ layer, x, y, key }) => ({ layer, x, y, prop: sheets.get(key)! })),
      };
    });
    rows.push({ name: row.Name, chance, trials: Number(row[`Trials${theme}`]), max, stamps });
  }
  return rows.length ? { lane: !!def.lane, rows } : undefined;
}

/**
 * A blocking wall's floor circle (the radius the scattered pieces' `block` is in): as much floor as its blocked subtiles
 * cover, each a diamond 32 px across on the floor, held inside its tile.
 */
const blockRadius = (subtiles: number) => Math.min(56, Math.round(Math.sqrt((subtiles * 512) / Math.PI)));

/** A doodad's slices drawn side by side, cropped, with its feet at the bottom of its base. */
function tileArt(all: Dt1Tile[], { slices }: TilePiece): Art | null {
  const picked = slices.map(([orientation, main, sub, variant = 0]) => all.filter((t) => t.orientation === orientation && t.mainIndex === main && t.subIndex === sub)[variant]);
  if (picked.some((t) => !t)) return null;
  let top = Infinity;
  let bottom = -Infinity;
  for (const tile of picked) {
    for (const b of tile.blocks) {
      top = Math.min(top, b.y);
      bottom = Math.max(bottom, b.y + 32);
    }
  }
  const width = 160 * picked.length;
  const height = bottom - top;
  const pixels = new Uint8Array(width * height);
  picked.forEach((tile, k) => {
    const drawn = drawTile(tile, 160, height, top);
    for (let y = 0; y < height; y++) pixels.set(drawn.subarray(y * 160, y * 160 + 160), y * width + k * 160);
  });
  const crop = opaqueBox([pixels], width);
  if (!crop) return null;
  // Its feet: the middle of its lowest few rows of pixels, a little above the very bottom.
  let sum = 0;
  let count = 0;
  for (let y = Math.max(crop.top, crop.bottom - 8); y <= crop.bottom; y++) {
    for (let x = crop.left; x <= crop.right; x++) {
      if (pixels[x + y * width]) {
        sum += x;
        count++;
      }
    }
  }
  const footX = Math.round(sum / count);
  const footY = crop.bottom - 2;
  return cropArt({ box: { left: -footX, top: -footY, width, height }, frames: [pixels], fps: 0 }, crop);
}

/**
 * An object's mode as objects.txt plays it (FrameCnt frames from Start, at FrameDelta), cropped. D2 blends the
 * COF's transparent layers (flames, glows) by brightness, so those come apart as a `glow` drawn additively on top.
 */
export function objectArt(ctx: Context, row: Row | undefined, token: string, mode: ObjectMode, still = false): Art | null {
  if (!row) return null;
  const m = OBJECT_MODES.indexOf(mode);
  const folder = `data\\global\\objects\\${token}`;
  const cof = ctx.archives.read(`${folder}\\COF\\${token}${mode}HTH.cof`);
  if (!cof) return null;
  const blended = blendedLayers(cof);
  const start = Number(row[`Start${m}`]) || 0;
  const count = still ? 1 : Math.max(1, Number(row[`FrameCnt${m}`]) || 1);
  const delta = Number(row[`FrameDelta${m}`]) || 0;
  const draw = (layers: (component: string) => boolean): Art | null => {
    const sheet = composite(ctx.archives, folder, token, mode, 'HTH', (c) => (layers(c) ? 'LIT' : null));
    const frames = sheet?.frames[0].slice(start, start + count) ?? [];
    const crop = sheet && opaqueBox(frames, sheet.box.width);
    if (!sheet || !crop) return null;
    // Some objects "play" the same picture over and over; one frame does.
    const moving = frames.some((f) => f.some((index, i) => index !== frames[0][i]));
    const kept = moving ? frames : frames.slice(0, 1);
    return cropArt({ box: sheet.box, frames: kept, fps: kept.length > 1 ? (D2_FPS * (delta || 256)) / 256 : 0 }, crop);
  };
  const base = draw((c) => !blended.has(c));
  const glow = blended.size > 0 ? draw((c) => blended.has(c)) : null;
  if (!base || !glow) return base ?? glow;
  // Keep the two in step: a still body under moving flames holds its one frame throughout, and vice versa.
  const frames = Math.max(base.frames.length, glow.frames.length);
  const fps = Math.max(base.fps, glow.fps);
  for (const art of [base, glow]) {
    if (art.frames.length < frames) art.frames = Array.from({ length: frames }, () => art.frames[0]);
    art.fps = fps;
  }
  return { ...base, glow };
}

/** The COF layers D2 draws blended (its per-layer "transparent" byte). */
function blendedLayers(cof: Uint8Array) {
  const blended = new Set<string>();
  for (let i = 0; i < cof[0]; i++) if (cof[28 + i * 9 + 3]) blended.add(COMPONENTS[cof[28 + i * 9]]);
  return blended;
}

/** objects.txt's light for a mode (Lit0-2 in tiles, Red/Green/Blue), if it glows. */
function lightOf(row: Row | undefined, mode: ObjectMode) {
  const radius = Number(row?.[`Lit${OBJECT_MODES.indexOf(mode)}`]) || 0;
  if (!row || radius <= 0) return undefined;
  return { radius, color: (Number(row.Red) << 16) | (Number(row.Green) << 8) | Number(row.Blue) };
}

interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function opaqueBox(frames: Uint8Array[], width: number): Crop | null {
  let left = Infinity;
  let top = Infinity;
  let right = -1;
  let bottom = -1;
  for (const pixels of frames) {
    for (let i = 0; i < pixels.length; i++) {
      if (!pixels[i]) continue;
      const x = i % width;
      const y = (i - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { left, top, right, bottom };
}

export function cropArt(art: Art, crop: Crop): Art {
  const width = crop.right - crop.left + 1;
  const height = crop.bottom - crop.top + 1;
  const frames = art.frames.map((pixels) => {
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const from = (crop.top + y) * art.box.width + crop.left;
      out.set(pixels.subarray(from, from + width), y * width);
    }
    return out;
  });
  return { box: { left: art.box.left + crop.left, top: art.box.top + crop.top, width, height }, frames, fps: art.fps };
}

/** Shelf-packs each animation's frames as one block (a grid of frames) into pages `width` wide and up to 2048 tall. */
export class Atlas {
  private readonly width: number;

  constructor(width = PAGE) {
    this.width = width;
  }

  private pages: { blocks: { x: number; y: number; art: Art; columns: number }[]; shelfY: number; shelfH: number; x: number }[] = [];

  add(art: Art): PropSheet {
    const { width, height } = art.box;
    const columns = Math.max(1, Math.min(art.frames.length, Math.floor(this.width / (width + PAD))));
    const rows = Math.ceil(art.frames.length / columns);
    const w = columns * (width + PAD);
    const h = rows * (height + PAD);
    if (w > this.width || h > PAGE) throw new Error(`scenery: ${width}×${height}×${art.frames.length} doesn't fit a page`);
    let index = this.pages.findIndex((p) => fits(p, w, h, this.width));
    if (index < 0) {
      this.pages.push({ blocks: [], shelfY: 0, shelfH: 0, x: 0 });
      index = this.pages.length - 1;
    }
    const page = this.pages[index];
    if (page.x + w > this.width) {
      page.shelfY += page.shelfH;
      page.shelfH = 0;
      page.x = 0;
    }
    const block = { x: page.x, y: page.shelfY, art, columns };
    page.blocks.push(block);
    page.x += w;
    page.shelfH = Math.max(page.shelfH, h);
    return {
      page: index,
      x: block.x,
      y: block.y,
      frameWidth: width,
      frameHeight: height,
      frames: art.frames.length,
      columns,
      originX: -art.box.left,
      originY: -art.box.top,
      fps: Math.round(art.fps * 100) / 100,
      ...(art.glow && { glow: this.add(art.glow) }),
    };
  }

  /** Writes the pages as <name>-<n>.png, each only as tall as it's filled. */
  write(out: string, name: string, palette: Palette) {
    return this.pages.map((page, n) => {
      const height = page.shelfY + page.shelfH;
      const rgba = new Uint8Array(this.width * height * 4);
      for (const { x, y, art, columns } of page.blocks) {
        const { width: w, height: h } = art.box;
        art.frames.forEach((pixels, f) => {
          const fx = x + (f % columns) * (w + PAD);
          const fy = y + Math.floor(f / columns) * (h + PAD);
          for (let py = 0; py < h; py++) {
            for (let px = 0; px < w; px++) {
              const index = pixels[px + py * w];
              if (index) rgba.set(palette[index], ((fy + py) * this.width + fx + px) * 4);
            }
          }
        });
      }
      const file = `${name}-${n}.png`;
      writePng(join(out, file), this.width, height, rgba);
      return file;
    });
  }
}

function fits(page: { shelfY: number; shelfH: number; x: number }, w: number, h: number, width: number) {
  if (page.x + w <= width && page.shelfY + Math.max(page.shelfH, h) <= PAGE) return true;
  return page.shelfY + page.shelfH + h <= PAGE;
}

/** The shrine effects' missiles and state overlays, in extract-missiles.ts's sheet format (act 1 palette, like it). */
function extractEffects(ctx: Context, manifest: SceneryManifest) {
  const palette = ctx.palette('act1');
  const missiles = new Map(ctx.readTable('data\\global\\excel\\missiles.txt').map((r) => [r.Missile, r]));
  const overlays = new Map(ctx.readTable('data\\global\\excel\\overlay.txt').map((r) => [r.overlay, r]));
  const sheet = (folder: string, cel: string, length: number) => {
    const path = `data\\global\\${folder}\\${cel}.dcc`;
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    const full = decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data && dccSheet(decodeDcc(data));
    });
    if (!full) return null;
    const frames = Math.min(length || full.framesPerDirection, full.framesPerDirection);
    const trimmed: Sheet = { ...full, framesPerDirection: frames, frames: full.frames.map((row) => row.slice(0, frames)) };
    const file = `scenery/fx/${cel.toLowerCase()}.png`;
    return writeSheetFile(ctx.out, file, trimmed, palette);
  };
  for (const name of MISSILES) {
    const row = missiles.get(name);
    const info = row && sheet('missiles', row.CelFile, Number(row.AnimLen));
    if (!row || !info) continue;
    manifest.missiles[name] = {
      ...info,
      fps: (D2_FPS * (Number(row.AnimSpeed) || 16)) / 16,
      blend: row.Trans && row.Trans !== '0' ? 'add' : 'normal',
      ...(row.LoopAnim === '1' && { loopStart: 0, loopEnd: info.framesPerDirection - 1 }),
      ...(row.ExplosionMissile && { explosion: row.ExplosionMissile }),
    };
  }
  for (const name of OVERLAYS) {
    const row = overlays.get(name);
    const info = row && sheet('overlays', row.Filename, Number(row.Frames));
    if (!row || !info) continue;
    // A state's overlay cycles over the head for as long as the state lasts.
    manifest.missiles[name] = {
      ...info,
      fps: (D2_FPS * (Number(row.AnimRate) || 16)) / 16,
      blend: row.Trans && row.Trans !== '0' ? 'add' : 'normal',
      loopStart: 0,
      loopEnd: info.framesPerDirection - 1,
    };
  }
}

/**
 * A portal (PORTALS) in extract-missiles.ts's sheet format: OP's frames then ON's, looping on ON's as D2 does once it's
 * open, with objects.txt's light (Lit2, Red/Green/Blue: the red one's red, the blue one's blue). Its COF draws the gate
 * solid and its swirl as additive light, so the swirl comes apart as `<name>.glow`, drawn additively over it frame for
 * frame.
 */
function extractPortal(ctx: Context, manifest: SceneryManifest, { token, name }: (typeof PORTALS)[number], row: Row | undefined) {
  if (!row) return;
  const folder = `data\\global\\objects\\${token}`;
  const palette = ctx.palette('act1');
  const modes: Mode[] = ['OP', 'ON'];
  const cof = ctx.archives.read(`${folder}\\COF\\${token}ONHTH.cof`);
  if (!cof) return;
  const blended = blendedLayers(cof);
  const light = lightOf(row, 'ON');
  const sheetOf = (glow: boolean) => {
    const parts = modes.map((mode) => {
      const m = MODES.indexOf(mode);
      const sheet = composite(ctx.archives, folder, token, mode, 'HTH', (c) => (blended.has(c) === glow ? 'LIT' : null));
      const start = Number(row[`Start${m}`]) || 0;
      const count = Math.max(1, Number(row[`FrameCnt${m}`]) || 1);
      return sheet && { box: sheet.box, frames: sheet.frames[0].slice(start, start + count), fps: (D2_FPS * (Number(row[`FrameDelta${m}`]) || 256)) / 256 };
    });
    if (parts.some((p) => !p || !p.frames.length)) return null;
    const box = unionBox(parts.map((p) => p!.box));
    // Each mode's frames placed in the box both share.
    const frames = parts.flatMap((p) =>
      p!.frames.map((pixels) => {
        const out = new Uint8Array(box.width * box.height);
        const dx = p!.box.left - box.left;
        const dy = p!.box.top - box.top;
        for (let y = 0; y < p!.box.height; y++) out.set(pixels.subarray(y * p!.box.width, (y + 1) * p!.box.width), (y + dy) * box.width + dx);
        return out;
      }),
    );
    const sheet: Sheet = { directions: 1, framesPerDirection: frames.length, box, frames: [frames] };
    const info = writeSheetFile(ctx.out, `scenery/fx/${name}${glow ? '-glow' : ''}.png`, sheet, palette);
    const opening = parts[0]!.frames.length;
    return {
      ...info,
      fps: parts[0]!.fps,
      blend: glow ? ('add' as const) : ('normal' as const),
      loopStart: opening,
      loopEnd: frames.length - 1,
      ...(light && !glow && { light: { radius: light.radius, color: light.color } }),
    };
  };
  const base = sheetOf(false);
  const glow = blended.size ? sheetOf(true) : null;
  if (base) manifest.missiles[name] = base;
  if (glow) manifest.missiles[`${name}.glow`] = glow;
  console.log(`scenery: ${name}: ${base ? 'gate' : 'no gate'}${glow ? ' and swirl' : ''}`);
}

function writeSheetFile(out: string, file: string, sheet: Sheet, palette: Palette) {
  const { box, directions, framesPerDirection } = sheet;
  const width = box.width * framesPerDirection;
  const height = box.height * directions;
  const rgba = new Uint8Array(width * height * 4);
  sheet.frames.forEach((row, d) =>
    row.forEach((pixels, f) => {
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) {
          const index = pixels[x + y * box.width];
          if (index) rgba.set(palette[index], ((d * box.height + y) * width + f * box.width + x) * 4);
        }
      }
    }),
  );
  writePng(join(out, file), width, height, rgba);
  return { file, directions, framesPerDirection, frameWidth: box.width, frameHeight: box.height, originX: -box.left, originY: -box.top };
}

