import { Rectangle, Texture } from 'pixi.js';
import { d2Url } from './d2url.ts';
import { loadPage } from './ground.ts';

/**
 * D2's own automap art (HOR-357): the cels of data\global\ui\AUTOMAP\MaxiMap.dc6 that D2 draws for each tile the hero
 * has seen, by AutoMap.txt, and the symbols objects.txt gives shrines and waypoints. tools/extract-automap.ts writes
 * them as automap.json and an atlas page per act. Without them (the website's extraction, an older desktop one) the
 * automap draws as HOR-336 left it (automap.ts).
 *
 * The cloud wrote this without seeing MaxiMap.dc6: every guess about how D2 places and blends the cels is one of the
 * constants or functions below, each with its source and what the check on the Mac found (HOR-357,
 * docs/design/2026-10-15-d2-automap-handover.md).
 */

/** automap.json, as tools/extract-automap.ts writes it. */
export interface AutomapManifest {
  /** Each act's atlas page by act number (1-5): the same cels in the same places, each in its act's palette. */
  pages: Record<string, string>;
  /**
   * Each cel the game draws, by its MaxiMap.dc6 frame: where it is in the pages (x, y, w, h), and its box from the
   * point D2 hangs it from (the DC6 frame's offsets: left = offsetX, top = offsetY - height).
   */
  cels: Record<string, CelInfo>;
  /** Each area's floor (tiles.json area ids): per tile, in tiles.json's order, the cels D2 picks among ([]: none). */
  areas: Record<string, { level: string; tiles: number[][] }>;
  /**
   * Each preset room (scenery.json's, by DS1 file): its cells that have cels, and per tile there (its floors, then its
   * walls) the cels D2 picks among.
   */
  rooms: Record<string, { level: string; width: number; height: number; cells: RoomCell[] }>;
  /** objects.txt's AutoMap cel of each kind of object the game has, or null where D2 shows none (AutoMap 0). */
  symbols: { shrine: number | null; waypoint: number | null; portal: number | null; townPortal: number | null };
  /**
   * The corner map's cels (HOR-356): MaxiMapS.dc6's, the same cels at half the size, as D2 draws its half-scale mini
   * map; laid out in their own pages. Missing from an extraction before HOR-356 (the corner map then has no cels).
   */
  mini?: { pages: Record<string, string>; cels: Record<string, CelInfo> };
}

export interface CelInfo {
  x: number;
  y: number;
  w: number;
  h: number;
  left: number;
  top: number;
}

export interface RoomCell {
  x: number;
  y: number;
  floors: number[][];
  walls: number[][];
}

// ---------------------------------------------------------------------------------------------------------------------
// D2's automap: how D2 places and blends the cels. Each was a guess from the cloud, checked on the Mac against
// MaxiMap.dc6 and in the game (HOR-357, docs/design/2026-10-15-d2-automap-handover.md); what was found is in each.
// ---------------------------------------------------------------------------------------------------------------------

/**
 * The automap's size of the world with D2's cels: D2 stores an automap cell at ((x - y) * 16 / 10, (x + y) * 8 / 10)
 * for subtile (x, y), a tenth of the world's pixels (a floor tile 160 × 80 is 16 × 8 on the map), and the cels are
 * drawn at their own pixel size on that grid. Source: slashdiablo-maphack BH/Modules/Maphack/Maphack.cpp and d2bs
 * Room.cpp (cell->xPixel), and their ScreenToAutomap (p_D2CLIENT_Divisor, 10 on the full-screen automap).
 * Checked: every MaxiMap.dc6 cel is a 16 × 32 frame, and a floor cel's diamond (Floor Path A, cel 0) is 16 × 8 in its
 * bottom rows: one tile at a tenth. In the game a cel's diamond fills its tile's exactly.
 */
export const D2_MAP_SCALE = 1 / 10;

/**
 * Where D2 hangs a tile's cel from, in world units from the middle of the tile's diamond: its subtile origin, the
 * diamond's top corner. Checked: every cel's DC6 offsets are (0, 0), so D2 draws a cel with its frame's bottom-left
 * corner on that point, and the art puts the tile's diamond in the frame's bottom 8 rows, its left corner on the
 * frame's left edge. With UNIT_SHIFT that lays the diamond on its tile: a Fallen camp's floor dots fill the tiles'
 * own diamonds tile by tile, and cottage, ruin, Kurast hut and Act V house walls trace their buildings.
 */
export const CEL_ANCHOR = { x: 0, y: -40 };

/**
 * How a cel's box is placed: 'dc6' hangs it from CEL_ANCHOR by its DC6 frame's offsets, as D2 draws a DC6 cel;
 * 'centre' ignores the offsets and centres the cel on the tile's middle. Checked: 'dc6' (see CEL_ANCHOR).
 */
export const CEL_PLACEMENT: 'dc6' | 'centre' = 'dc6';

/**
 * An object's symbol (shrine, waypoint) is hung from its position plus this, in automap pixels: BH's and d2bs's
 * object cells, ((x - y) * 16 / 10 + 1, (x + y) * 8 / 10 - 3). Checked: with the hero on a shrine, D2's shrine symbol
 * (cel 310) stands on the hero's cross, its foot at the shrine, as D2 draws it.
 */
export const OBJECT_SHIFT = { x: 1, y: -3 };

/**
 * D2 draws its units (the hero's cross) this far from the cells of the same spot, in automap pixels: ScreenToAutomap
 * adds 8 across and takes 8 up (BH Drawing/Hook.cpp, d2bs D2Helpers.cpp). The game keeps its hero and marks where they
 * are and moves the cels the other way. Checked: it's the half-width and the frame-bottom of the cels' diamonds, so
 * the hero's cross sits in the middle of the tile it stands on.
 */
export const UNIT_SHIFT = { x: 8, y: -8 };

/**
 * How the cels are blended over the game: D2's automap with Fade on (its default) is see-through, at D2's middle
 * transparency (its draw modes are 25, 50 and 75%). Checked against 75%, 100% and additive: kept. The cels are drawn
 * in the act's palette as MaxiMap.dc6 has them (dark greys and browns in Act I, red-browns in Act II), so they're
 * faint over lit ground at any strength (D2's floor-path dots most of all); 'add' glows on the snow and the sand.
 */
export const AUTOMAP_BLEND: { alpha: number; mode: 'normal' | 'add' } = { alpha: 0.5, mode: 'normal' };

/**
 * How the cels are scaled to the screen: they're pixel art drawn at the world's zoom (1.33 at 1280 × 800). Checked:
 * 'nearest', as D2 draws them at 1:1. Most cels are checkerboard dithers (every other pixel), which 'linear' smears
 * into a flat band of the ground's colour; 'nearest' keeps them D2's dotted lines.
 */
export const CEL_SCALE_MODE: 'linear' | 'nearest' = 'nearest';

/**
 * Where a tile has no D2 cel, HOR-336's thin outline of the explored ground's edge (and the rooms' walls and blocking
 * scenery) stays, so Acts II-V, whose open ground D2 draws as nothing, still show where the hero has been. False is
 * pure D2. The user's call (HOR-357): kept. On the Mac: none of the game's open floors has a cel (Act I's are grass,
 * which D2 draws as nothing; its trodden-path tiles are left out as transition pieces, HOR-221), only the Arcane
 * Sanctuary's, the Ice Caves' and Nihlathak's Temple's; the preset rooms have theirs (61 of 73).
 */
export const OUTLINE_FALLBACK = true;

/**
 * Which of a tile's cels D2 draws: one of them at random (DATATBLS_GetAutomapCellId rolls the automap seed for each
 * tile as its room is revealed, D2MOO LevelsTbls.cpp). Here a hash of the tile, so it stays put; `layer` tells a
 * room cell's tiles apart. Checked: a Fallen camp's floor dots (cels 0-3) show no pattern.
 */
export function pickCel(cels: readonly number[], tx: number, ty: number, layer = 0): number | null {
  if (cels.length === 0) return null;
  if (cels.length === 1) return cels[0];
  return cels[Math.floor(hash(tx, ty, layer) * cels.length)];
}

/**
 * Where a tile's cel's top-left goes on the automap, in automap pixels (the world's units times D2_MAP_SCALE), before
 * the cel layer's UNIT_SHIFT: by CEL_PLACEMENT, from the tile's middle.
 */
export function tileCelAt(tx: number, ty: number, cel: CelInfo, scale = D2_MAP_SCALE) {
  const x = (tx - ty) * 80 * scale;
  const y = (tx + ty) * 40 * scale;
  if (CEL_PLACEMENT === 'centre') return { x: Math.round(x - cel.w / 2), y: Math.round(y - cel.h / 2) };
  return { x: Math.round(x + CEL_ANCHOR.x * scale) + cel.left, y: Math.round(y + CEL_ANCHOR.y * scale) + cel.top };
}

/** Where an object's symbol's top-left goes on the automap, in automap pixels, before the cel layer's UNIT_SHIFT. */
export function objectCelAt(x: number, y: number, cel: CelInfo, scale = D2_MAP_SCALE) {
  if (CEL_PLACEMENT === 'centre') return { x: Math.round(x * scale) - Math.round(cel.w / 2), y: Math.round(y * scale) - Math.round(cel.h / 2) };
  // The corner map's half-size cels (HOR-356) hang half as far off.
  const k = scale / D2_MAP_SCALE;
  return { x: Math.round(x * scale + OBJECT_SHIFT.x * k) + cel.left, y: Math.round(y * scale + OBJECT_SHIFT.y * k) + cel.top };
}

// ---------------------------------------------------------------------------------------------------------------------

/** What lay on a seen tile: its area's floor tile (tiles.json's order; `count` the area's tiles, to catch a mismatch). */
export interface FloorTile {
  area: string;
  tile: number;
  count: number;
}

/** A tile of a preset room: the room's DS1 and the tile's cell in it. */
export interface RoomTile {
  file: string;
  cx: number;
  cy: number;
}

/** A tile's cels to draw, picked: its floors' and its walls'. Empty lists where D2 draws nothing there. */
export interface TileCels {
  floors: number[];
  walls: number[];
}

/** The extraction's automap art: the manifest, and the cel textures of each act's page as they come in. */
export class AutomapArt {
  readonly manifest: AutomapManifest;
  private roomCells = new Map<string, Map<string, RoomCell>>();
  private pages = new Map<number, Map<number, Texture> | null>();
  private loading = new Map<number, Promise<unknown>>();

  constructor(manifest: AutomapManifest) {
    this.manifest = manifest;
    for (const [file, room] of Object.entries(manifest.rooms ?? {})) {
      this.roomCells.set(file, new Map(room.cells.map((cell) => [`${cell.x},${cell.y}`, cell])));
    }
  }

  /**
   * The cels a seen tile shows: a preset room's tile by the room's own DS1 (which also names the ground it's laid on),
   * else its area's floor tile. Null where nothing's known of it (no ground, a border piece, an area the extraction
   * hasn't, or tiles.json and automap.json from different extractions).
   */
  cels(tx: number, ty: number, floor: FloorTile | null, room: RoomTile | null): TileCels | null {
    if (room) {
      const cells = this.roomCells.get(room.file);
      if (cells) {
        const cell = cells.get(`${room.cx},${room.cy}`);
        if (!cell) return { floors: [], walls: [] };
        const picked = (list: number[][], from: number) => list.flatMap((cels, i) => pickCel(cels, tx, ty, from + i) ?? []);
        return { floors: picked(cell.floors, 0), walls: picked(cell.walls, cell.floors.length) };
      }
    }
    if (!floor) return null;
    const area = this.manifest.areas[floor.area];
    if (!area || area.tiles.length !== floor.count) return null;
    const cel = pickCel(area.tiles[floor.tile] ?? [], tx, ty);
    return { floors: cel === null ? [] : [cel], walls: [] };
  }

  /** A cel's place in the pages (the corner map's half-size pages with `mini`), or null if the extraction left it out. */
  cel(cel: number, mini = false): CelInfo | null {
    return (mini ? this.manifest.mini?.cels : this.manifest.cels)?.[cel] ?? null;
  }

  /**
   * An act's cel textures (0-based act), the corner map's half-size ones with `mini`; undefined while its page loads
   * (it's asked for now, and `then` runs once it's in), null if it failed or the extraction has none.
   */
  textures(act: number, then?: () => void, mini = false): Map<number, Texture> | null | undefined {
    const key = mini ? -1 - act : act;
    const ready = this.pages.get(key);
    if (ready !== undefined) return ready;
    if (!this.loading.has(key)) {
      const set = mini ? this.manifest.mini : this.manifest;
      const file = set ? (set.pages[act + 1] ?? set.pages[1]) : undefined;
      const loading = file
        ? loadPage(d2Url(file)).then(
            (page) => {
              page.source.scaleMode = CEL_SCALE_MODE;
              const textures = new Map<number, Texture>();
              for (const [cel, c] of Object.entries(set!.cels)) {
                textures.set(Number(cel), new Texture({ source: page.source, frame: new Rectangle(c.x, c.y, c.w, c.h) }));
              }
              this.pages.set(key, textures);
            },
            () => this.pages.set(key, null),
          )
        : Promise.resolve(this.pages.set(key, null));
      this.loading.set(key, loading);
    }
    void this.loading.get(key)!.then(() => then?.());
    return undefined;
  }
}

/** Reads automap.json, or null without one (the website's extraction, an older desktop one): HOR-336's automap. */
export async function loadAutomapArt(url: string): Promise<AutomapArt | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const manifest = (await response.json()) as AutomapManifest;
    return manifest && manifest.cels && manifest.areas ? new AutomapArt(manifest) : null;
  } catch {
    return null;
  }
}

/** A tile's own random number in [0, 1), as D2's automap seed would give it. */
function hash(x: number, y: number, salt: number) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt + 0x3c6ef372, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}
