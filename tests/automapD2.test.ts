// D2's own automap (HOR-357): AutoMap.txt looked up as D2 looks it up (tools/automap-table.ts), the cels each area's
// floor tiles and each preset room's tiles get (tools/extract-automap.ts), and how the automap draws them, its
// symbols and the outline where a tile has none (src/game/automap.ts, automapD2.ts). Every table row here is
// hand-written in AutoMap.txt's shape; none is D2's own.
import { Graphics, Rectangle, Texture } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { Automap, MAP_SCALE, type AutomapScene, type LaidRoom } from '../src/game/automap.ts';
import { AutomapArt, D2_MAP_SCALE, pickCel, tileCelAt, objectCelAt, UNIT_SHIFT, type AutomapManifest, type CelInfo } from '../src/game/automapD2.ts';
import type { World } from '../src/game/types.ts';
import {
  areaCels,
  AUTOMAP_LEVEL_NAMES,
  AUTOMAP_TILE_NAMES,
  automapTable,
  celsOf,
  levelNames,
  lookupCels,
  parseAutomapRows,
  presetCels,
  symbolCels,
  tileNameOf,
} from '../tools/automap-table.ts';

/** tiles.json as tools/extract-tiles.ts writes it (its TilesManifest). */
interface TilesJson {
  areas: Record<
    string,
    { file: string; levelType: string; slots: { share: number; file?: string; main?: number; sub?: number }[]; tiles: { x: number; y: number; slot: number; rarity: number }[] }
  >;
}

/** An AutoMap.txt row as Context.readTable reads it. */
function row(level: string, tile: string, style: number, start: number, end: number, ...cels: number[]): Record<string, string> {
  const [c1 = -1, c2 = -1, c3 = -1, c4 = -1] = cels;
  return {
    LevelName: level,
    TileName: tile,
    Style: String(style),
    StartSequence: String(start),
    EndSequence: String(end),
    Cel1: String(c1),
    Cel2: String(c2),
    Cel3: String(c3),
    Cel4: String(c4),
  };
}

const WILD = AUTOMAP_LEVEL_NAMES.indexOf('1 Wilderness');
const SIEGE = AUTOMAP_LEVEL_NAMES.indexOf('5 Siege');

/** A made-up table: a wilderness with a trodden path and a wall, a siege with a cliff edge and any-sequence walls. */
const ROWS = [
  row('1 Wilderness', 'fl', 0, 7, 8, 10, 11, 12, 13),
  row('1 Wilderness', 'fl', 0, 20, 29, 14),
  // Shadowed by the row above for 20-29: D2 takes the first match.
  row('1 Wilderness', 'fl', 0, 25, 40, 99),
  row('1 Wilderness', 'wl', 3, -1, -1, 30, 31),
  row('1 Wilderness', 'wtlr', 3, 0, 5, 32),
  row('1 Wilderness', 'wtll', 3, 0, 5, 33),
  row('5 Siege', 'fl', 4, 0, 3, 40, -1, 41),
  row('5 Siege', 'wr', 2, 0, 63, 50),
];

describe('AutoMap.txt, as D2 reads it', () => {
  const table = automapTable(parseAutomapRows(ROWS));

  test('DT1 orientations are TileNames by D2CMP tile type', () => {
    expect(AUTOMAP_TILE_NAMES.length).toBe(20);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(tileNameOf)).toEqual(['fl', 'wl', 'wr', 'wtlr', 'wtll', 'wtr', 'wbl', 'wbr']);
    expect([8, 9, 10, 11, 12, 13, 14, 15].map(tileNameOf)).toEqual(['wld', 'wrd', 'wle', 'wre', 'co', 'sh', 'tr', 'rf']);
    expect([16, 17, 18, 19].map(tileNameOf)).toEqual(['ld', 'rd', 'fd', 'fi']);
    expect(tileNameOf(20)).toBeNull();
  });

  test("a level's lvltypes.txt Id is its AutoMap.txt LevelName", () => {
    const levelOf = levelNames([
      { Name: 'None', Id: '0' },
      { Name: 'Act 1 - Wilderness', Id: '2' },
      { Name: 'Act 5 - Ice Caves', Id: '33' },
      { Name: 'Act 2 - Desert', Id: '' },
    ]);
    expect(AUTOMAP_LEVEL_NAMES[levelOf('Act 1 - Wilderness')]).toBe('1 Wilderness');
    expect(AUTOMAP_LEVEL_NAMES[levelOf('Act 5 - Ice Caves')]).toBe('5 Ice');
    // No Id: "Act N - X" read as "N X".
    expect(AUTOMAP_LEVEL_NAMES[levelOf('Act 2 - Desert')]).toBe('2 Desert');
    expect(levelOf('Act 9 - Nowhere')).toBe(-1);
  });

  test('a floor by its main index and its sub index within StartSequence..EndSequence', () => {
    expect(lookupCels(table, WILD, 0, 0, 7)).toEqual([10, 11, 12, 13]);
    expect(lookupCels(table, WILD, 0, 0, 8)).toEqual([10, 11, 12, 13]);
    // The bare grass (sub 0) has no row: D2 draws nothing for it.
    expect(lookupCels(table, WILD, 0, 0, 0)).toEqual([]);
    expect(lookupCels(table, WILD, 0, 0, 6)).toEqual([]);
    expect(lookupCels(table, WILD, 0, 0, 9)).toEqual([]);
    // The ranges are inclusive at both ends; the first row that matches wins.
    expect(lookupCels(table, WILD, 0, 0, 20)).toEqual([14]);
    expect(lookupCels(table, WILD, 0, 0, 29)).toEqual([14]);
    expect(lookupCels(table, WILD, 0, 0, 30)).toEqual([99]);
    // Another main index, another level type: nothing.
    expect(lookupCels(table, WILD, 0, 1, 7)).toEqual([]);
    expect(lookupCels(table, SIEGE, 0, 0, 7)).toEqual([]);
  });

  test('walls by orientation; a StartSequence of -1 takes any sub index', () => {
    expect(lookupCels(table, WILD, 1, 3, 0)).toEqual([30, 31]);
    expect(lookupCels(table, WILD, 1, 3, 63)).toEqual([30, 31]);
    // The right wall (2) isn't the left (1).
    expect(lookupCels(table, WILD, 2, 3, 0)).toEqual([]);
    expect(lookupCels(table, WILD, 3, 3, 5)).toEqual([32]);
    expect(lookupCels(table, WILD, 4, 3, 5)).toEqual([33]);
    expect(lookupCels(table, SIEGE, 2, 2, 40)).toEqual([50]);
  });

  test('D2 picks among the cels before the first -1', () => {
    expect(celsOf([1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
    expect(celsOf([5, -1, -1, -1])).toEqual([5]);
    // A cel after a -1 is never picked (D2 counts up to the first -1).
    expect(celsOf([40, -1, 41, -1])).toEqual([40]);
    expect(lookupCels(table, SIEGE, 0, 4, 2)).toEqual([40]);
    expect(celsOf([-1, -1, -1, -1])).toEqual([]);
  });

  test("rows of unknown levels or tiles are left out; a level type is looked up in its rows' last run, as D2 does", () => {
    const rows = parseAutomapRows([row('9 Nowhere', 'fl', 0, 0, 0, 1), row('1 Wilderness', 'zz', 0, 0, 0, 2), ...ROWS]);
    expect(rows.length).toBe(ROWS.length);
    const split = automapTable(parseAutomapRows([row('1 Wilderness', 'fl', 0, 0, 0, 1), row('5 Siege', 'fl', 0, 0, 0, 2), row('1 Wilderness', 'fl', 1, 0, 0, 3)]));
    expect(lookupCels(split, WILD, 0, 1, 0)).toEqual([3]);
    expect(lookupCels(split, WILD, 0, 0, 0)).toEqual([]);
    expect(lookupCels(split, 0, 0, 0, 0)).toEqual([]);
  });
});

describe('the cels the extraction gives the game', () => {
  const table = automapTable(parseAutomapRows(ROWS));
  const levelOf = levelNames([
    { Name: 'Act 1 - Wilderness', Id: '2' },
    { Name: 'Act 5 - Siege', Id: '30' },
  ]);

  test("each area's floor tiles, in tiles.json's order, by their slot's main and sub index", () => {
    // As tools/extract-tiles.ts writes them: slots (the base ground first), then each slot's variants.
    const tiles: TilesJson = {
      areas: {
        'cold-plains': {
          file: 'tiles/cold-plains.png',
          levelType: 'Act 1 - Wilderness',
          slots: [
            { share: 0.82, file: 'Act1/Town/Floor.dt1', main: 0, sub: 0 },
            { share: 0.05, file: 'Act1/Town/Floor.dt1', main: 0, sub: 7 },
            { share: 0.05, file: 'Act1/Town/Floor.dt1', main: 0, sub: 8 },
          ],
          tiles: [
            { x: 0, y: 0, slot: 0, rarity: 10 },
            { x: 162, y: 0, slot: 0, rarity: 5 },
            { x: 324, y: 0, slot: 1, rarity: 2 },
            { x: 486, y: 0, slot: 2, rarity: 2 },
            { x: 648, y: 0, slot: 2, rarity: 1 },
          ],
        },
        'bloody-foothills': {
          file: 'tiles/bloody-foothills.png',
          levelType: 'Act 5 - Siege',
          slots: [{ share: 1, file: 'Expansion/Siege/ground.dt1', main: 4, sub: 1 }],
          tiles: [{ x: 0, y: 0, slot: 0, rarity: 1 }],
        },
        // An extraction from before HOR-357: no main or sub index, so no cels.
        old: { file: 'tiles/old.png', levelType: 'Act 1 - Wilderness', slots: [{ share: 1 }], tiles: [{ x: 0, y: 0, slot: 0, rarity: 1 }] },
      },
    };
    const areas = areaCels(tiles, table, levelOf);
    expect(areas['cold-plains']).toEqual({ level: '1 Wilderness', tiles: [[], [], [10, 11, 12, 13], [10, 11, 12, 13], [10, 11, 12, 13]] });
    expect(areas['bloody-foothills']).toEqual({ level: '5 Siege', tiles: [[40]] });
    expect(areas.old.tiles).toEqual([[]]);
  });

  test("a preset room's cells: its floors, its walls, a north corner's two halves; hidden tiles left out", () => {
    const room = ds1(3, 2, {
      floor: [word(0, 7), word(0, 0), word(0, 25), word(0, 7, true), 0, word(0, 8)],
      wall: [0, word(3, 9), word(3, 2), 0, 0, word(3, 4, true)],
      orientation: [0, 1, 3, 0, 0, 1],
    });
    const { width, height, cells } = presetCels(room, table, WILD);
    expect([width, height]).toEqual([3, 2]);
    expect(cells).toEqual([
      { x: 0, y: 0, floors: [[10, 11, 12, 13]], walls: [] },
      // Bare grass under a left wall: the wall's cels alone.
      { x: 1, y: 0, floors: [], walls: [[30, 31]] },
      { x: 2, y: 0, floors: [[14]], walls: [[32], [33]] },
      { x: 2, y: 1, floors: [[10, 11, 12, 13]], walls: [] },
    ]);
  });

  test("objects.txt's AutoMap column gives the symbols; 0 is none", () => {
    const objects = [
      { Name: 'Shrine', Token: 'SF', AutoMap: '310' },
      { Name: 'shrine', Token: 'zv', AutoMap: '310' },
      { Name: 'Shrine', Token: 'ia', AutoMap: '311' },
      { Name: 'Waypoint', Token: 'yi', AutoMap: '307' },
      { Name: 'Portal', Token: 'PP', AutoMap: '0' },
      { Name: 'Portal', Token: 'TP', AutoMap: '0' },
      { Name: 'Barrel', Token: 'B1', AutoMap: '0' },
    ];
    expect(symbolCels(objects)).toEqual({ shrine: 310, waypoint: 307, portal: null, townPortal: null });
  });
});

/** A version 18 DS1 of `w`×`h` cells: one wall layer (with its orientations), one floor layer, a shadow. */
function ds1(w: number, h: number, cells: { wall?: number[]; orientation?: number[]; floor?: number[] }) {
  const name = '\\d2\\data\\global\\tiles\\act1\\town\\floor.tg1\0';
  const n = w * h;
  const words = [18, w - 1, h - 1, 0, 0, 1];
  const layers = [cells.wall ?? [], cells.orientation ?? [], cells.floor ?? [], []].flatMap((l) => Array.from({ length: n }, (_, i) => l[i] ?? 0));
  const bytes = new Uint8Array(words.length * 4 + name.length + 8 + layers.length * 4 + 4);
  const view = new DataView(bytes.buffer);
  let p = 0;
  for (const v of words) (view.setInt32(p, v, true), (p += 4));
  for (const c of name) bytes[p++] = c.charCodeAt(0);
  view.setInt32(p, 1, true);
  view.setInt32(p + 4, 1, true);
  p += 8;
  for (const v of layers) (view.setUint32(p, v >>> 0, true), (p += 4));
  return bytes;
}

/** A cell's tile word: drawn, sub index, main index, hidden bit. */
const word = (main: number, sub: number, hidden = false) => (0x81 | (sub << 8) | (main << 20) | (hidden ? 0x80000000 : 0)) >>> 0;

describe("D2's pick among a tile's cels", () => {
  test('one of them, the same each time for the same tile', () => {
    const cels = [0, 1, 2, 3];
    expect(pickCel(cels, 4, -7)).toBe(pickCel(cels, 4, -7));
    expect(cels).toContain(pickCel(cels, 4, -7));
    expect(pickCel([5], 1, 1)).toBe(5);
    expect(pickCel([], 1, 1)).toBeNull();
  });

  test('every cel comes up, about as often as the others (D2 rolls each tile at random)', () => {
    const counts = [0, 0, 0, 0];
    for (let tx = 0; tx < 40; tx++) for (let ty = 0; ty < 40; ty++) counts[pickCel([0, 1, 2, 3], tx, ty)!]++;
    for (const n of counts) expect(n).toBeGreaterThan(400 * 0.8);
    // A room cell's layers roll apart.
    let differ = 0;
    for (let tx = 0; tx < 50; tx++) if (pickCel([0, 1, 2, 3], tx, 3, 0) !== pickCel([0, 1, 2, 3], tx, 3, 1)) differ++;
    expect(differ).toBeGreaterThan(20);
  });
});

const CEL: CelInfo = { x: 0, y: 0, w: 16, h: 8, left: -8, top: 0 };

describe("where D2's cels go", () => {
  test('a tile hangs from its top corner at a tenth of the world, by the frame offsets', () => {
    expect(D2_MAP_SCALE).toBe(1 / 10);
    // Tile (0, 0)'s middle is world (0, 0); its top corner (0, -40) is automap (0, -4).
    expect(tileCelAt(0, 0, CEL)).toEqual({ x: -8, y: -4 });
    // A tile down and right is 8 across and 4 down on the map: a 160 × 80 diamond is 16 × 8.
    expect(tileCelAt(1, 0, CEL)).toEqual({ x: 0, y: 0 });
    expect(tileCelAt(0, 1, CEL)).toEqual({ x: -16, y: 0 });
  });

  test("an object's symbol hangs from its point, shifted as BH's object cells are", () => {
    expect(objectCelAt(100, 50, { ...CEL, left: -5, top: -10 })).toEqual({ x: 10 + 1 - 5, y: 5 - 3 - 10 });
  });
});

/** Cels 10-13 (paths), 30-31 (walls) and 310 (the shrine), each a 4×2 cut of a white texture. */
function testArt(manifest: Partial<AutomapManifest> = {}) {
  const cels: Record<string, CelInfo> = {};
  for (const cel of [10, 11, 12, 13, 30, 31, 310]) cels[cel] = { x: 0, y: 0, w: 4, h: 2, left: -2, top: 0 };
  const art = new AutomapArt({
    pages: { 1: 'automap/act1.png' },
    cels,
    areas: { plains: { level: '1 Wilderness', tiles: [[], [10, 11, 12, 13]] } },
    rooms: { 'Act1/Outdoors/Cott1.ds1': { level: '1 Wilderness', width: 2, height: 1, cells: [{ x: 1, y: 0, floors: [], walls: [[30, 31]] }] } },
    symbols: { shrine: 310, waypoint: 307, portal: null, townPortal: null },
    ...manifest,
  });
  const textures = new Map<number, Texture>();
  for (const cel of Object.keys(cels)) textures.set(Number(cel), new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, 1, 1) }));
  let ready = false;
  // The page as Assets would bring it: not in on the first ask, in after.
  art.textures = (_act: number, then?: () => void) => {
    if (ready) return textures;
    ready = true;
    queueMicrotask(() => then?.());
    return undefined;
  };
  return art;
}

describe("the automap art's cels for a tile", () => {
  const art = testArt();

  test("a floor tile's by its area and index; nothing where the extractions don't match", () => {
    expect(art.cels(3, 4, { area: 'plains', tile: 0, count: 2 }, null)).toEqual({ floors: [], walls: [] });
    const { floors } = art.cels(3, 4, { area: 'plains', tile: 1, count: 2 }, null)!;
    expect(floors.length).toBe(1);
    expect([10, 11, 12, 13]).toContain(floors[0]);
    // tiles.json has three tiles for the area, automap.json two: from different extractions.
    expect(art.cels(3, 4, { area: 'plains', tile: 1, count: 3 }, null)).toBeNull();
    expect(art.cels(3, 4, { area: 'desert', tile: 0, count: 1 }, null)).toBeNull();
    expect(art.cels(3, 4, null, null)).toBeNull();
  });

  test("a preset room's tile by the room's DS1, over the floor under it", () => {
    const floor = { area: 'plains', tile: 1, count: 2 };
    const wall = art.cels(3, 4, floor, { file: 'Act1/Outdoors/Cott1.ds1', cx: 1, cy: 0 })!;
    expect(wall.floors).toEqual([]);
    expect([30, 31]).toContain(wall.walls[0]);
    // A cell of the room with no cels: nothing, not the floor's.
    expect(art.cels(3, 4, floor, { file: 'Act1/Outdoors/Cott1.ds1', cx: 0, cy: 0 })).toEqual({ floors: [], walls: [] });
    // A room the extraction doesn't know: the floor's.
    expect(art.cels(3, 4, floor, { file: 'Act1/Outdoors/Other.ds1', cx: 0, cy: 0 })!.floors.length).toBe(1);
  });
});

/** A world of open ground round the start, its floor alternating the plains' bare tile and its path tile. */
function testWorld(): World {
  return { act: 0, player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, pickups: [], enemies: [] } as unknown as World;
}
const pathAt = (tx: number, ty: number) => (tx + ty) % 2 === 0;
const floorAt = (tx: number, ty: number) => ({ area: 'plains', tile: pathAt(tx, ty) ? 1 : 0, count: 2 });

/** The textured quads a Graphics draws: [x, y]. */
const quads = (g: Graphics) => g.context.instructions.filter((i) => i.action === 'texture').map((i) => [(i.data as { dx: number }).dx, (i.data as { dy: number }).dy]);

describe('the overlay with D2’s art', () => {
  test('without it, HOR-336’s scale and nothing of D2’s', () => {
    const map = new Automap(null);
    expect(map.scale).toBe(MAP_SCALE);
    map.useArt(null);
    expect(map.scale).toBe(MAP_SCALE);
  });

  test("tiles with cels draw them, in D2's scale and blend; the outline is left to the tiles without", async () => {
    const map = new Automap(null);
    map.useArt(testArt());
    expect(map.scale).toBe(D2_MAP_SCALE);
    const world = testWorld();
    const scene: AutomapScene = { world, shrines: [{ x: 160, y: 0 }], portals: [{ x: -160, y: 0 }], floorAt };
    map.toggle();
    map.render(scene, 1280, 800, 1.6, true, 0);
    const [ground] = map.view.children;
    const [celLayer, lineLayer, marks] = ground.children as [Graphics, Graphics, Graphics];
    // The page isn't in yet: nothing drawn, the chunks wait for it.
    expect(lineLayer.children.length).toBe(0);
    await Promise.resolve();
    map.render(scene, 1280, 800, 1.6, true, 1);
    expect(celLayer.alpha).toBe(0.5);
    expect(celLayer.position).toMatchObject({ x: -UNIT_SHIFT.x, y: -UNIT_SHIFT.y });
    const chunks = celLayer.children as Graphics[];
    const drawn = chunks.flatMap(quads);
    expect(drawn.length).toBeGreaterThan(20);
    // Each path tile's cel at its place on the map: path tile (1, 1)'s, for one.
    expect(drawn).toContainEqual([tileCelAt(1, 1, { x: 0, y: 0, w: 4, h: 2, left: -2, top: 0 }).x, tileCelAt(1, 1, { x: 0, y: 0, w: 4, h: 2, left: -2, top: 0 }).y]);
    // The outline's lines: only the sides of bare tiles (no cel) facing unseen ground.
    const lines = (lineLayer.children as Graphics[]).flatMap((g) => g.context.instructions);
    expect(lines.length).toBeGreaterThan(0);
    // The shrine and the red portal are the game's own marks (HOR-7273: a tower and a tall oval), not D2's symbol.
    const markPaths = marks.context.instructions.length;
    expect(markPaths).toBe(2);
  });

  test("a preset room's walls draw their cels where the room is laid", async () => {
    const map = new Automap(null);
    map.useArt(testArt());
    const world = testWorld();
    const rooms: LaidRoom[] = [{ file: 'Act1/Outdoors/Cott1.ds1', tx: 2, ty: -2, width: 2, height: 1 }];
    const scene: AutomapScene = { world, shrines: [], portals: [], floorAt: () => ({ area: 'plains', tile: 0, count: 2 }), scenery: { laidOut: 1, landmarks: () => [], rooms: () => rooms } };
    map.toggle();
    map.render(scene, 1280, 800, 1.6, true, 0);
    await Promise.resolve();
    map.render(scene, 1280, 800, 1.6, true, 1);
    const [ground] = map.view.children;
    const celLayer = ground.children[0];
    const drawn = (celLayer.children as Graphics[]).flatMap(quads);
    // The bare ground has no cels; the room's cell (1, 0), tile (3, -2), has its wall's.
    const cel = { x: 0, y: 0, w: 4, h: 2, left: -2, top: 0 };
    expect(drawn).toEqual([[tileCelAt(3, -2, cel).x, tileCelAt(3, -2, cel).y]]);
  });
});
