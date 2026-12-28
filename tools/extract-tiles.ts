// Each D2 area's floor tiles → public/d2/tiles.json + tiles/<area>.png
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDt1, drawTile, FLOOR, type Dt1Tile } from '../src/d2/dt1.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { PATH_RUNS, PATH_SUBS } from '../src/game/paths.ts';
import { actStretches } from '../src/game/terrain.ts';
import { borderPieces, cornersOf, groundSides, meanOf, sidesOf, type BorderPiece, type Sides } from './border-tiles.ts';
import { decodedOrSkip, writePng, type Context } from './lib.ts';

const TILE_WIDTH = 160;
const TILE_HEIGHT = 80;
// Transparent space between atlas cells, so a scaled-down tile never samples its neighbour.
const GUTTER = 2;
const COLUMNS = 8;
// Variants kept of each slot sprinkled over the base ground.
const SPRINKLED_VARIANTS = 2;
/** A DT1 tile's material bit for water (src/d2/dt1.ts), which a storm splashes on. */
const WATER = 0x2;

/** A DT1 main/sub index slot and how much of the ground it covers. */
interface Slot {
  /** Under data/global/tiles, as lvltypes.txt lists it. */
  file: string;
  main: number;
  sub: number;
  share: number;
  /** One of Act I's dirt-edge shapes (`paths`): no share of the ground, laid only where paths.ts lays a path. */
  path?: true;
}

interface AreaDef {
  /** The lvltypes.txt level type the area's levels.txt row names; its DT1 list must hold every slot's file. */
  levelType: string;
  palette: string;
  /** The first slot carpets the ground (and fills any holes the others leave); the rest are sprinkled over it. */
  slots: Slot[];
  /** Keeps sprinkled tiles whose edges stray further than SEAM_LIMIT: a patterned floor meant to be a patchwork. */
  patchwork?: boolean;
  /** Lays Act I's dirt-edge shapes for its paths (src/game/paths.ts, HOR-4918) into the atlas, from the base slot's file. */
  paths?: boolean;
}

/** A slot, or one share split evenly over several sub indexes of a main index (variants D2 picks among at random). */
const slot = (file: string, main: number, sub: number, share: number): Slot[] => [{ file, main, sub, share }];
const spread = (file: string, main: number, subs: number[], share: number): Slot[] =>
  subs.map((sub) => ({ file, main, sub, share: share / subs.length }));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const A1_FLOOR = 'Act1/Town/Floor.dt1';
const A2_GROUND = 'Act2/Town/Ground.dt1';
const A4_MESA = 'Act4/Mesa/Floor.dt1';
const A5_SNOW = 'Expansion/Siege/snow.dt1';
const A5_ICE = 'Expansion/IceCave/interior.dt1';

/**
 * Per D2 area the game walks through (src/game/terrain.ts names them by area id): the level type levels.txt gives
 * its levels, and the floor slots that carpet it. Only one material carpets an area: other materials (dirt among
 * grass, cobbles among sand) meet only through transition tiles that a random fill can't line up. What's sprinkled
 * over it are D2's own random-fill variants of that ground (stones in grass, cracks in sand), whose edges match it.
 *
 * The areas with lvlsub.txt's stamps (Acts I, II and V's wilds: tools/extract-scenery.ts, HOR-4917) lie on their one
 * base slot alone, as D2's do: its own variants by rarity, and everything else (puddles, stones, dunes, snow patches)
 * comes as the stamps D2 drew to fit it.
 */
const A1_WILDS: AreaDef = { levelType: 'Act 1 - Wilderness', palette: 'act1', slots: slot(A1_FLOOR, 0, 0, 1), paths: true };
const A2_SAND: AreaDef = { levelType: 'Act 2 - Desert', palette: 'act2', slots: slot(A2_GROUND, 0, 1, 1) };
const A5_SNOWFIELD: AreaDef = { levelType: 'Act 5 - Barricade', palette: 'act5', slots: slot(A5_SNOW, 6, 0, 1) };

const AREAS: Record<string, AreaDef> = {
  // Act I. The wilderness is one grass throughout, as in D2; what changes is the stamps D2 lays on it (the Blood
  // Moor's puddles, the Stony Field's stones, the Dark Wood's trees, the Black Marsh's bog) and its preset rooms.
  'blood-moor': A1_WILDS,
  'cold-plains': A1_WILDS,
  'stony-field': A1_WILDS,
  'dark-wood': A1_WILDS,
  'black-marsh': A1_WILDS,
  'tamoe-highland': A1_WILDS,
  // The Moo Moo Farm (HOR-215): levels.txt LevelType 2, the wilderness's own tile sets. The farm is trodden grass, its
  // ground worn by the herd: the Cold Plains' grass with more of its trodden variants, and nothing of the Blood Moor's
  // bones and corpses. The game shows the Cold Plains' floor in its place until an extraction has this one
  // (src/game/terrain.ts FARM_AREA).
  'moo-moo-farm': {
    levelType: 'Act 1 - Wilderness',
    palette: 'act1',
    slots: [...slot(A1_FLOOR, 0, 0, 0.7), ...slot(A1_FLOOR, 0, 7, 0.12), ...slot(A1_FLOOR, 0, 8, 0.12), ...slot(A1_FLOOR, 0, 56, 0.06)],
    paths: true,
  },
  monastery: {
    levelType: 'Act 1 - Monestary',
    palette: 'act1',
    // The courtyard flagstones, worn by D2's own rarities.
    slots: slot('Act1/Court/Floor.dt1', 1, 0, 1),
  },
  catacombs: {
    levelType: 'Act 1 - Catacombs',
    palette: 'act1',
    // Tiled crypt floor, its blood stains by D2's rarities.
    slots: slot('Act1/Catacomb/floor.dt1', 0, 0, 1),
  },
  // Matron's Den (HOR-6176, src/game/acts/pandemonium.ts): levels.txt Pandemonium 1's LevelType 4, the crypts' own
  // flagstones, their variants by D2's rarities.
  'matrons-den': {
    levelType: 'Act 1 - Crypt',
    palette: 'act1',
    slots: slot('Act1/Crypt/Floor.dt1', 0, 0, 1),
  },

  // Act II.
  // The desert's sand, its dunes, rocks and bones the stamps'.
  'rocky-waste': A2_SAND,
  desert: A2_SAND,
  'lost-city': {
    levelType: 'Act 2 - Desert',
    palette: 'act2',
    // The buried city's cobbles, sand drifting over them, rubble and a sewer grate.
    slots: [...slot(A2_GROUND, 0, 2, 0.7), ...spread(A2_GROUND, 1, [3, 4, 5, 7, 8, 9, 33, 34, 35, 36], 0.3)],
  },
  tomb: {
    levelType: 'Act 2 - Tomb',
    palette: 'act2',
    // Sandstone flags.
    slots: slot('Act2/Tomb/Tomb.dt1', 0, 0, 1),
  },
  arcane: {
    levelType: 'Act 2 - Arcane',
    palette: 'act2',
    // The Sanctuary's grey floating floor.
    slots: slot('Act2/Arcane/Sanctuary.dt1', 0, 0, 1),
  },

  // Act III.
  'spider-forest': {
    levelType: 'Act 3 - Jungle',
    palette: 'act3',
    // Dark undergrowth.
    slots: [...slot('Act3/Ground/DarkGrass.dt1', 1, 0, 0.85), ...spread('Act3/Ground/DarkGrass.dt1', 1, range(3, 27), 0.15)],
  },
  'great-marsh': {
    levelType: 'Act 3 - Jungle',
    palette: 'act3',
    // Green mud.
    slots: [...slot('Act3/Ground/GreenMud.dt1', 3, 0, 0.8), ...spread('Act3/Ground/GreenMud.dt1', 3, range(3, 18), 0.2)],
  },
  'flayer-jungle': {
    levelType: 'Act 3 - Jungle',
    palette: 'act3',
    // Dark jungle mud.
    slots: [...slot('Act3/Ground/DarkMud.dt1', 0, 0, 0.7), ...slot('Act3/Ground/DarkMud.dt1', 0, 1, 0.15), ...spread('Act3/Ground/DarkMud.dt1', 0, range(3, 26), 0.15)],
  },
  'lower-kurast': {
    levelType: 'Act 3 - Kurast',
    palette: 'act3',
    // The dry mud the city's huts stand on.
    slots: [...slot('Act3/Ground/DryMud.dt1', 2, 0, 0.7), ...spread('Act3/Ground/DryMud.dt1', 2, [1, 2], 0.2), ...spread('Act3/Ground/DryMud.dt1', 2, range(3, 18), 0.1)],
  },
  kurast: {
    levelType: 'Act 3 - Kurast',
    palette: 'act3',
    // Mossy flagstones.
    slots: [...slot('Act3/Kurast/Floors.dt1', 21, 0, 0.7), ...spread('Act3/Kurast/Floors.dt1', 20, [0, 1, 2], 0.2), ...slot('Act3/Kurast/Floors.dt1', 22, 0, 0.1)],
  },
  causeway: {
    levelType: 'Act 3 - Kurast',
    palette: 'act3',
    // The causeway's cleaner paving.
    slots: [...spread('Act3/Kurast/Floors.dt1', 20, [0, 1, 2], 0.8), ...slot('Act3/Kurast/Floors.dt1', 22, 0, 0.2)],
  },
  durance: {
    levelType: 'Act 3 - Kurast',
    palette: 'act3',
    // Blood-dark stone, now and then bones.
    slots: [
      ...slot('Act3/Travincal/Floors.dt1', 46, 0, 0.7),
      ...slot('Act3/Travincal/Floors.dt1', 46, 16, 0.15),
      ...slot('Act3/Travincal/Floors.dt1', 46, 1, 0.1),
      ...spread('Act3/Travincal/Floors.dt1', 46, [18, 19, 20, 21, 30, 31], 0.05),
    ],
  },

  // Act IV.
  'outer-steppes': {
    levelType: 'Act 4 - Mesa',
    palette: 'act4',
    // Hell's bare rock, the odd bones.
    slots: [...spread(A4_MESA, 10, [0, 1, 2], 0.97), ...slot(A4_MESA, 10, 12, 0.03)],
  },
  'plains-of-despair': {
    levelType: 'Act 4 - Mesa',
    palette: 'act4',
    // Rock with fallen slabs.
    slots: [...spread(A4_MESA, 10, [0, 1, 2], 0.78), ...slot(A4_MESA, 10, 12, 0.02), ...spread(A4_MESA, 17, range(15, 27).concat(29), 0.2)],
  },
  'city-of-the-damned': {
    levelType: 'Act 4 - Mesa',
    palette: 'act4',
    // Cracked paving.
    slots: [...spread(A4_MESA, 16, [17, 20, 22, 24], 0.6), ...spread(A4_MESA, 16, [18, 19, 21, 23], 0.25), ...spread(A4_MESA, 17, range(15, 27).concat(29), 0.15)],
  },
  'river-of-flame': {
    levelType: 'Act 4 - Lava',
    palette: 'act4',
    // Lava-veined flagstones, then rubble and molten pools.
    slots: [...slot('Act4/Lava/Floornew.dt1', 38, 25, 0.92), ...slot('Act4/Lava/Floornew.dt1', 38, 0, 0.05), ...slot('Act4/Lava/Floornew.dt1', 37, 29, 0.03)],
  },
  'chaos-sanctuary': {
    levelType: 'Act 4 - Lava',
    palette: 'act4',
    // Diablo's black slabs.
    slots: [...slot('Act4/Diab/Floor.dt1', 40, 0, 0.45), ...slot('Act4/Diab/Floor.dt1', 40, 1, 0.45), ...spread('Act4/Diab/Floor.dt1', 30, [3, 5, 6, 7, 9, 14, 15], 0.1)],
  },

  // Act V.
  'bloody-foothills': {
    levelType: 'Act 5 - Siege',
    palette: 'act5',
    // Churned, frozen earth below the siege lines, its snow patches, trees and rocks the stamps'.
    slots: slot('Expansion/Siege/ground.dt1', 0, 0, 1),
  },
  // The snowfields: snow, their dirt patches, snowy trees and rocks the stamps'.
  'frigid-highlands': A5_SNOWFIELD,
  'arreat-plateau': A5_SNOWFIELD,
  'glacial-trail': A5_SNOWFIELD,
  'crystalline-passage': {
    levelType: 'Act 5 - Ice Caves',
    palette: 'act5',
    // Blue-green ice, here and there bloodied. (Its other variants shade into the darker ice of cave edges.)
    slots: [...slot(A5_ICE, 5, 0, 0.95), ...spread(A5_ICE, 5, [13, 14], 0.05)],
  },
  'frozen-river': {
    levelType: 'Act 5 - Ice Caves',
    palette: 'act5',
    // The river frozen over, cracked.
    slots: [...slot(A5_ICE, 2, 20, 0.4), ...spread(A5_ICE, 2, [18, 19], 0.2), ...spread(A5_ICE, 2, range(0, 8), 0.4)],
  },
  'nihlathak-temple': {
    levelType: 'Act 5 - Temple',
    palette: 'act5',
    // The temple's rough red rock.
    slots: [...slot('Expansion/wildtemple/interior.dt1', 1, 0, 0.6), ...spread('Expansion/wildtemple/interior.dt1', 1, [1, 2], 0.4)],
  },
  'arreat-summit': {
    levelType: 'Act 5 - Barricade',
    palette: 'act5',
    // The Ancients' patterned brick under drifted snow, a patchwork by design.
    slots: spread('Expansion/MountainTop/floor.dt1', 20, range(0, 23), 1),
    patchwork: true,
  },
  'worldstone-keep': {
    levelType: 'Act 5 - Baal',
    palette: 'act5',
    // The Keep's patterned stone, here and there rubble and blood.
    slots: [...slot('Expansion/baallair/floor.dt1', 0, 0, 0.9), ...spread('Expansion/baallair/floor.dt1', 3, [10, 11, 12], 0.1)],
  },
};

export interface TileInfo {
  /** Top-left of the tile's 160×80 cell in the atlas. */
  x: number;
  y: number;
  /** Index of its slot in the area's slots. */
  slot: number;
  /** D2's weight among the slot's variants. */
  rarity: number;
  /** Its DT1 marks it as water (material 0x2): a storm splashes on it (src/game/weather.ts, HOR-4916). */
  water?: true;
  /** Its DT1 material bits, where it has any: what the hero's footsteps sound of (src/game/footsteps.ts, HOR-4950). */
  material?: number;
}

/** A piece a border into this area is laid with (HOR-263, border-tiles.ts): its cell in the atlas and its corners. */
export interface BorderTileInfo {
  x: number;
  y: number;
  /** Which of its corners (N 1, E 2, S 4, W 8) are in this area's ground; the rest in the last area's. */
  corners: number;
  kind: BorderPiece['kind'];
}

export interface FloorInfo {
  file: string;
  levelType: string;
  /**
   * Each slot's share of the ground, and the DT1 slot its tiles are (their file, main and sub index): the automap looks
   * a tile's cel up by them (tools/extract-automap.ts, HOR-357). An extraction from before that has the share alone.
   */
  slots: { share: number; file?: string; main?: number; sub?: number }[];
  tiles: TileInfo[];
  /**
   * Act I's dirt-edge shapes (HOR-4918): by DT1 sub index (src/game/paths.ts), the slot holding its variants. Those
   * slots have no share: ground.ts lays them only where paths.ts lays a path.
   */
  paths?: Record<number, number>;
  /** The pieces for the border into this area from another (by its area id), where their grounds look different. */
  borders?: Record<string, BorderTileInfo[]>;
}

export interface TilesManifest {
  /** Each area's floor, by the area ids src/game/terrain.ts uses. */
  areas: Record<string, FloorInfo>;
}

/** An area's floor as picked: its slots' tiles drawn (holes filled from the base ground), and how much each covers. */
interface Built {
  levelType: string;
  palette: number[][];
  slots: { share: number; file: string; main: number; sub: number; path?: true; tiles: { pixels: Uint8Array; rarity: number; water: boolean; material: number }[] }[];
  /** The DT1s its slots come from. */
  files: string[];
  missing: string[];
}

export function extractTiles(ctx: Context) {
  rmSync(join(ctx.out, 'tiles'), { recursive: true, force: true });
  const levelTypes = ctx.readTable('data\\global\\excel\\lvltypes.txt');
  const floorsOf = new Map<string, Dt1Tile[]>();
  const readFloors = (file: string) => {
    if (!floorsOf.has(file)) {
      const path = `data\\global\\tiles\\${file.replace(/\//g, '\\')}`;
      // One that doesn't decode is left out, as one the install lacks (HOR-2747).
      const tiles = decodedOrSkip(path, () => {
        const data = ctx.archives.read(path);
        return data ? decodeDt1(data) : [];
      });
      floorsOf.set(file, (tiles ?? []).filter((t) => t.orientation === FLOOR));
    }
    return floorsOf.get(file)!;
  };
  const built = new Map<string, Built>();

  for (const [id, { levelType, palette: paletteName, slots: own, patchwork, paths }] of Object.entries(AREAS)) {
    // The dirt-edge shapes come after the area's own slots, of the base slot's grass (main index 0 of Act I's).
    const slots: Slot[] = [...own, ...(paths ? PATH_SUBS.map((sub) => ({ file: own[0].file, main: own[0].main, sub, share: 0, path: true as const })) : [])];
    const row = levelTypes.find((r) => r.Name === levelType);
    if (!row) {
      console.warn(`tiles: skip ${id}: no ${levelType} in lvltypes.txt`);
      continue;
    }
    const listed = Object.entries(row).flatMap(([column, file]) => (column.startsWith('File ') ? [file.toLowerCase()] : []));
    const picked = slots.map((s, i) => {
      if (!listed.includes(s.file.toLowerCase())) {
        console.warn(`tiles: ${id}: ${s.file} isn't one of ${levelType}'s tile sets`);
        return [];
      }
      const variants = readFloors(s.file).filter((t) => t.mainIndex === s.main && t.subIndex === s.sub);
      // Keep the most common few of a sprinkled slot's variants: they cover little ground, and every tile is download.
      // A path keeps every variant of a straight run's two sides (most of its length), one of each other shape.
      const keep = s.path ? (PATH_RUNS.includes(s.sub) ? variants.length : 1) : SPRINKLED_VARIANTS;
      return i === 0 ? variants : variants.sort((a, b) => b.rarity - a.rarity).slice(0, keep);
    });
    if (picked[0].length === 0) {
      console.warn(`tiles: skip ${id}: no base tiles`);
      continue;
    }
    const palette = ctx.palette(paletteName);
    // Some detail tiles leave holes for a floor layer underneath; fill those from the base ground.
    const under = drawTile(picked[0][0], TILE_WIDTH, TILE_HEIGHT);
    const draw = (tile: Dt1Tile) => drawTile(tile, TILE_WIDTH, TILE_HEIGHT).map((index, p) => index || under[p]);
    // A sprinkled tile whose edges don't run on into the base ground is one of D2's transition pieces (snow with a
    // muddy corner, dirt with a grassy side), which D2 only lays beside its matching neighbours: on its own it shows
    // as a hard-edged diamond, so it's left out (HOR-221). Borders lay them where they belong (HOR-263).
    const reference = groundSides(
      picked[0].map((t) => ({ pixels: draw(t), weight: Math.max(1, t.rarity) })),
      palette,
    );
    // (Not the dirt-edge shapes: they're transitions by design, laid only beside their matching neighbours.)
    for (let i = 1; i < (patchwork ? 0 : own.length); i++) {
      const before = picked[i].length;
      picked[i] = picked[i].filter((tile) => {
        const seam = seamOf(draw(tile), palette, reference);
        if (process.env.D2_SEAM_LOG) console.log(`  seam ${id} ${slots[i].main}/${slots[i].sub} r${tile.rarity}: ${seam.toFixed(1)}`);
        return seam <= SEAM_LIMIT;
      });
      if (picked[i].length < before) console.log(`tiles: ${id}: ${slots[i].main}/${slots[i].sub}: ${before - picked[i].length} of ${before} left out, their edges don't meet the ground`);
    }
    built.set(id, {
      levelType,
      palette,
      slots: slots.flatMap((s, i) => (picked[i].length ? [{ share: s.share, file: s.file, main: s.main, sub: s.sub, path: s.path, tiles: picked[i].map((t) => ({ pixels: draw(t), rarity: t.rarity, water: (t.material & WATER) !== 0, material: t.material })) }] : [])),
      files: [...new Set(slots.map((s) => s.file))],
      missing: slots.filter((_, i) => picked[i].length === 0).map((s) => `${s.main}/${s.sub}`),
    });
  }

  // The borders between neighbouring areas whose grounds differ (HOR-263), each laid into the next area's atlas.
  const borders = new Map<string, Map<string, BorderPiece[]>>();
  for (const [from, to] of borderPairs()) {
    const a = built.get(from);
    const b = built.get(to);
    if (!a || !b) continue;
    const pieces = piecesBetween(a, b, readFloors);
    const kinds = new Map<string, number>();
    for (const p of pieces ?? []) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);
    console.log(`tiles: border ${from} → ${to}: ${pieces ? [...kinds].map(([k, n]) => `${n} ${k}`).join(', ') : 'grounds alike, no pieces'}`);
    if (!pieces) continue;
    if (!borders.has(to)) borders.set(to, new Map());
    borders.get(to)!.set(from, pieces);
  }

  const manifest: TilesManifest = { areas: {} };
  for (const [id, area] of built) {
    const into = borders.get(id) ?? new Map<string, BorderPiece[]>();
    const own = area.slots.reduce((n, s) => n + s.tiles.length, 0);
    const count = own + [...into.values()].reduce((n, list) => n + list.length, 0);
    const cellW = TILE_WIDTH + GUTTER;
    const cellH = TILE_HEIGHT + GUTTER;
    const columns = Math.min(COLUMNS, count);
    const width = columns * cellW;
    const height = Math.ceil(count / columns) * cellH;
    const rgba = new Uint8Array(width * height * 4);
    let cell = 0;
    const put = (pixels: Uint8Array) => {
      const x = (cell % columns) * cellW;
      const y = Math.floor(cell / columns) * cellH;
      cell++;
      const bled = bleed(pixels);
      for (let py = 0; py < TILE_HEIGHT; py++) {
        for (let px = 0; px < TILE_WIDTH; px++) {
          const index = bled[px + py * TILE_WIDTH];
          if (index) rgba.set(area.palette[index], ((y + py) * width + x + px) * 4);
        }
      }
      return { x, y };
    };
    const tiles: TileInfo[] = [];
    area.slots.forEach(({ tiles: variants }, s) => {
      for (const tile of variants) tiles.push({ ...put(tile.pixels), slot: s, rarity: tile.rarity, ...(tile.water && { water: true as const }), ...(tile.material && { material: tile.material }) });
    });
    const info: FloorInfo = { file: `tiles/${id}.png`, levelType: area.levelType, slots: area.slots.map((s) => ({ share: s.share, file: s.file, main: s.main, sub: s.sub })), tiles };
    area.slots.forEach((s, i) => {
      if (s.path) (info.paths ??= {})[s.sub] = i;
    });
    for (const [from, pieces] of into) {
      (info.borders ??= {})[from] = pieces.map((piece) => ({ ...put(piece.pixels), corners: piece.corners, kind: piece.kind }));
    }
    writePng(join(ctx.out, info.file), width, height, rgba);
    manifest.areas[id] = info;
    const edges = into.size ? `, ${count - own} border pieces` : '';
    const pathed = info.paths ? `, ${Object.keys(info.paths).length} path shapes` : '';
    console.log(`tiles: ${id}: ${own} tiles in ${area.slots.length} slots${pathed}${edges}${area.missing.length ? `; none for ${area.missing.join(' ')}` : ''}`);
  }

  ctx.writeManifest('tiles', manifest);
}

/**
 * Each pair of neighbouring areas in an act (src/game/terrain.ts) whose floors differ: a border closes in from one to
 * the other there. (Between acts the floor cuts, behind the loading screen.) A border back the other way (the Lost City
 * to the desert, after the desert to the Lost City) is laid with the same pieces, their corners the other way round
 * (ground.ts), so each pair of floors is here once.
 */
function borderPairs() {
  const pairs = new Map<string, [string, string]>();
  for (let act = 0; act < ACTS.length; act++) {
    const stretches = actStretches(act);
    for (let i = 1; i < stretches.length; i++) {
      const from = stretches[i - 1].area.floor;
      const to = stretches[i].area.floor;
      if (from !== to && !pairs.has(`${to} ${from}`)) pairs.set(`${from} ${to}`, [from, to]);
    }
  }
  return [...pairs.values()];
}

/**
 * The pieces for a border from area `a`'s ground to `b`'s: D2's transition pieces among the floors of every tile set
 * either area's slots come from (border-tiles.ts finds them by colour), and the grounds cut to their corners where
 * there are none. Null where the grounds look alike.
 */
function piecesBetween(a: Built, b: Built, readFloors: (file: string) => Dt1Tile[]) {
  const palette = b.palette;
  const ground = (area: Built) => {
    const base = area.slots[0].tiles.map((t) => ({ pixels: t.pixels, weight: Math.max(1, t.rarity) }));
    const total = base.reduce((n, t) => n + t.weight, 0);
    const mean: [number, number, number] = [0, 0, 0];
    for (const t of base) meanOf(t.pixels, palette).forEach((c, k) => (mean[k] += (c * t.weight) / total));
    return { mean, sides: groundSides(base, palette) };
  };
  const grounds = { a: ground(a), b: ground(b) };
  const commonest = (area: Built) => area.slots[0].tiles.reduce((best, t) => (t.rarity > best.rarity ? t : best)).pixels;
  const under = commonest(b);
  const candidates = [...new Set([...a.files, ...b.files])].flatMap((file) =>
    readFloors(file).map((tile) => ({ pixels: drawTile(tile, TILE_WIDTH, TILE_HEIGHT).map((index, p) => index || under[p]), rarity: tile.rarity, set: `${file} ${tile.mainIndex}`, tile })),
  );
  if (process.env.D2_BORDER_LOG) {
    const gap = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]).toFixed(0);
    console.log(`  grounds: colours ${gap(grounds.a.mean, grounds.b.mean)} apart, sides ${grounds.a.sides.map((s, i) => gap(s, grounds.b.sides[i])).join(' ')}`);
    for (const c of candidates) {
      const corners = cornersOf(c.pixels, palette, grounds);
      if (corners !== null) console.log(`  border piece ${c.set}/${c.tile.subIndex} r${c.rarity}: corners ${corners}`);
    }
  }
  return borderPieces(grounds, commonest(a), under, candidates, palette, SPRINKLED_VARIANTS);
}

/**
 * How far (RGB distance) a sprinkled tile's edge may stray from the base ground's for it to blend in. Measured over
 * the strip just inside each side of the diamond: D2's random-fill variants of a ground sit within about 12 of its
 * base; transition pieces (a side of snow, a side of mud) are 25 and more off.
 */
const SEAM_LIMIT = Number(process.env.D2_SEAM_LIMIT ?? 12);

/** How far the tile's most different side is from the base ground's. */
export function seamOf(pixels: Uint8Array, palette: number[][], reference: Sides) {
  return Math.max(...sidesOf(pixels, palette).map((side, i) => Math.hypot(...side.map((c, k) => c - reference[i][k]))));
}

/**
 * Grows a tile's diamond by a pixel into its transparent corners. Neighbouring tiles cover that pixel
 * anyway, but at fractional zoom it hides the hairline gaps where four diamonds meet.
 */
function bleed(pixels: Uint8Array) {
  const out = pixels.slice();
  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      const i = x + y * TILE_WIDTH;
      if (pixels[i]) continue;
      out[i] =
        (x > 0 ? pixels[i - 1] : 0) ||
        (x < TILE_WIDTH - 1 ? pixels[i + 1] : 0) ||
        (y > 0 ? pixels[i - TILE_WIDTH] : 0) ||
        (y < TILE_HEIGHT - 1 ? pixels[i + TILE_WIDTH] : 0);
    }
  }
  return out;
}
