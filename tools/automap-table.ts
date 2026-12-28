// D2's automap table (data\global\excel\AutoMap.txt), how D2 looks a tile's automap cel up in it, and the lookups the
// extraction makes with it (HOR-357). Pure, so tests can walk it with hand-written rows; tools/extract-automap.ts
// reads the real tables with it.
//
// Source for everything here: D2MOO's D2Common (source/D2Common/src/DataTbls/LevelsTbls.cpp, DATATBLS_LoadAutomapTxt
// and DATATBLS_GetAutomapCellId, D2Common.0x6FD628C0 and 0x6FD62D30), and D2MOO's D2CMP.h for the tile types.

import { decodeDs1 } from '../src/d2/ds1.ts';
import { FLOOR } from '../src/d2/dt1.ts';
import type { AutomapManifest, RoomCell } from '../src/game/automapD2.ts';

/**
 * AutoMap.txt's LevelName by D2's automap level type, which is the level type's lvltypes.txt Id (levels.txt's
 * LevelType): "Act 1 - Wilderness" is Id 2, "1 Wilderness". D2 matches the names exactly (strcmp). D2MOO,
 * LevelsTbls.cpp gszAutomapLevelNames. Checked on the Mac: every area and preset room finds its level in 1.14d.
 */
export const AUTOMAP_LEVEL_NAMES = [
  'None',
  '1 Town',
  '1 Wilderness',
  '1 Cave',
  '1 Crypt',
  '1 Monestary',
  '1 Courtyard',
  '1 Barracks',
  '1 Jail',
  '1 Cathedral',
  '1 Catacombs',
  '1 Tristram',
  '2 Town',
  '2 Sewer',
  '2 Harem',
  '2 Basement',
  '2 Desert',
  '2 Tomb',
  '2 Lair',
  '2 Arcane',
  '3 Town',
  '3 Jungle',
  '3 Kurast',
  '3 Spider',
  '3 Dungeon',
  '3 Sewer',
  '4 Town',
  '4 Mesa',
  '4 Lava',
  '5 Town',
  '5 Siege',
  '5 Barricade',
  '5 Temple',
  '5 Ice',
  '5 Baal',
  '5 Lava',
] as const;

/**
 * AutoMap.txt's TileName by DT1 orientation (src/d2/dt1.ts Dt1Tile.orientation): D2 keeps a tile's orientation as its
 * tile type and looks it up as the index into this list. 0 floor, 1 left wall, 2 right wall, 3 and 4 the north
 * corner's right and left halves, 5 and 6 the end walls, 7 the south corner, 8 and 9 doors, 10 and 11 exits (the
 * "special" tiles), 12 columns, 13 shadows, 14 trees, 15 roofs, 16-19 the lower walls. D2MOO, LevelsTbls.cpp
 * gszAutomapTileNames, and D2CMP.h's TILETYPE_* (which name each "automap code"). Checked on the Mac: the wl and wr
 * cels (WL A, WR A) are drawn along a tile's upper-left and upper-right edges, and rooms' walls close up.
 */
export const AUTOMAP_TILE_NAMES = ['fl', 'wl', 'wr', 'wtlr', 'wtll', 'wtr', 'wbl', 'wbr', 'wld', 'wrd', 'wle', 'wre', 'co', 'sh', 'tr', 'rf', 'ld', 'rd', 'fd', 'fi'] as const;

/** The TileName AutoMap.txt files a DT1 orientation under, or null for one D2 has no name for. */
export function tileNameOf(orientation: number): string | null {
  return AUTOMAP_TILE_NAMES[orientation] ?? null;
}

/** The automap level type (an index into AUTOMAP_LEVEL_NAMES) a LevelName is, or -1. */
export function automapLevelType(levelName: string): number {
  return (AUTOMAP_LEVEL_NAMES as readonly string[]).indexOf(levelName);
}

/** One AutoMap.txt row as D2 keeps it (D2AutomapShortStrc). */
export interface AutomapRow {
  /** Index into AUTOMAP_LEVEL_NAMES. */
  level: number;
  /** Index into AUTOMAP_TILE_NAMES: the DT1 orientation. */
  tile: number;
  /** The DT1 main index, or -1 for any. */
  style: number;
  /** The DT1 sub indexes it covers, inclusive; a start of -1 covers any. */
  start: number;
  end: number;
  /** The cels (MaxiMap.dc6 frames) D2 picks among: Cel1 to Cel4 up to the first -1. */
  cels: number[];
}

/** AutoMap.txt rows (as Context.readTable reads them) as D2 keeps them; rows naming an unknown level or tile are left out. */
export function parseAutomapRows(rows: Record<string, string>[]): AutomapRow[] {
  const out: AutomapRow[] = [];
  for (const row of rows) {
    const level = automapLevelType(row.LevelName ?? '');
    const tile = (AUTOMAP_TILE_NAMES as readonly string[]).indexOf(row.TileName ?? '');
    // D2 asserts on these (a mod's typo); the extraction skips them.
    if (level <= 0 || tile < 0) continue;
    out.push({
      level,
      tile,
      style: num(row.Style),
      start: num(row.StartSequence),
      end: num(row.EndSequence),
      cels: celsOf([row.Cel1, row.Cel2, row.Cel3, row.Cel4].map(num)),
    });
  }
  return out;
}

/** A blank field reads as 0, as D2's txt compiler reads it. */
const num = (value: string | undefined) => (value === undefined || value.trim() === '' ? 0 : Number(value));

/**
 * The cels D2 picks among of a row's Cel1-Cel4: the ones before the first -1 (DATATBLS_LoadAutomapTxt counts nCels
 * up to the first -1, so a cel after a -1 is never picked).
 */
export function celsOf(cels: number[]): number[] {
  const out: number[] = [];
  for (const cel of cels) {
    if (cel === -1) break;
    out.push(cel);
  }
  return out;
}

/**
 * The table, indexed as D2 indexes it: each level type's run of rows. D2 notes where each run of a level type's rows
 * starts and ends, so a level type whose rows aren't together is only looked up in its last run (D2's own table keeps
 * them together).
 */
export interface AutomapTable {
  rows: AutomapRow[];
  /** Per level type: [start, end) into rows. */
  ranges: Map<number, [number, number]>;
}

export function automapTable(rows: AutomapRow[]): AutomapTable {
  const ranges = new Map<number, [number, number]>();
  let i = 0;
  while (i < rows.length) {
    const level = rows[i].level;
    const start = i;
    while (i + 1 < rows.length && rows[i + 1].level === level) i++;
    i++;
    ranges.set(level, [start, i]);
  }
  return { rows, ranges };
}

/**
 * The cels D2 picks among for a tile: the first row of the level type's run whose tile type matches, whose style is
 * the tile's main index (or -1), and whose sequence range holds its sub index (or starts at -1). An empty list where
 * no row matches: D2 draws nothing there. DATATBLS_GetAutomapCellId, which then rolls one of the cels at random
 * (pickCel in src/game/automapD2.ts).
 */
export function lookupCels(table: AutomapTable, level: number, orientation: number, main: number, sub: number): number[] {
  const range = table.ranges.get(level);
  if (!level || !range) return [];
  for (let i = range[0]; i < range[1]; i++) {
    const row = table.rows[i];
    if (row.level !== level || row.tile !== orientation) continue;
    if (row.style !== -1 && row.style !== main) continue;
    if (row.start !== -1 && (row.start > sub || row.end < sub)) continue;
    return row.cels;
  }
  return [];
}

/**
 * The objects.txt rows whose AutoMap cel is each symbol. Shrines: the shrine tokens the game's acts use
 * (tools/extract-scenery.ts ACTS); waypoints: every row named Waypoint (the game has none yet); the red portal (the
 * Cow Level's and each act's end, extract-scenery.ts PORTALS) and the town portal. In 1.14d's objects.txt the shrines
 * are 310 and waypoints 307 (D2MOO D2Constants.h MAPIMGCELL_SHRINE, MAPIMGCELL_WAYPOINT), and the portals 0: D2 shows
 * no symbol for them, so the game keeps its own red mark.
 */
const SHRINE_TOKENS = ['SF', 'HS', 'AF', 'zv', 'ze', 'SG', 'js', 'jr', 'jq', 'ia', 'ht', 'hq', '8z', '5b', 'yq'];
const WAYPOINT_NAME = /^waypoint/i;
const RED_PORTAL_TOKEN = 'PP';
const TOWN_PORTAL_TOKEN = 'TP';

/** A corner piece (orientation 3, the north corner's right half) comes with its left half (4) in the same cell. */
const CORNER_RIGHT = 3;
const CORNER_LEFT = 4;

/**
 * The AutoMap.txt LevelName of each lvltypes.txt level type (by its Name, as tiles.json and levels.txt name it): its
 * Id indexes AUTOMAP_LEVEL_NAMES ("Act 1 - Wilderness" is 2, "1 Wilderness"). Without an Id column, "Act N - X" is
 * taken as "N X".
 */
export function levelNames(levelTypes: Record<string, string>[]) {
  return (name: string): number => {
    const row = levelTypes.find((r) => r.Name === name);
    const id = row && row.Id !== undefined && row.Id !== '' ? Number(row.Id) : NaN;
    if (Number.isInteger(id) && id > 0 && id < AUTOMAP_LEVEL_NAMES.length) return id;
    const match = /^Act (\d) - (\w+)/.exec(name);
    return match ? automapLevelType(`${match[1]} ${match[2]}`) : -1;
  };
}

/** What the automap reads of tiles.json (tools/extract-tiles.ts TilesManifest). */
export interface FloorsManifest {
  areas: Record<string, { levelType: string; slots: { main?: number; sub?: number }[]; tiles: { slot: number }[] }>;
}

/** Each area's floor tiles' cels, in tiles.json's order (a slot's tiles all share their main and sub index's). */
export function areaCels(tiles: FloorsManifest | null, table: AutomapTable, levelOf: (name: string) => number) {
  const out: AutomapManifest['areas'] = {};
  if (!tiles) {
    console.warn('automap: no tiles.json: no floor cels');
    return out;
  }
  for (const [id, area] of Object.entries(tiles.areas)) {
    const level = levelOf(area.levelType);
    if (level <= 0) console.warn(`automap: ${id}: no AutoMap.txt level for ${area.levelType}`);
    if (area.slots.some((s) => s.main === undefined)) console.warn(`automap: ${id}: tiles.json from before HOR-357 (no main/sub index per slot): extract tiles again`);
    out[id] = {
      level: AUTOMAP_LEVEL_NAMES[level] ?? '',
      tiles: area.tiles.map((t) => {
        const slot = area.slots[t.slot];
        return slot?.main === undefined || slot.sub === undefined ? [] : lookupCels(table, level, FLOOR, slot.main, slot.sub);
      }),
    };
  }
  return out;
}

/** A DS1 room's cells that have cels, by AutoMap.txt at automap level type `level`. */
export function presetCels(data: Uint8Array, table: AutomapTable, level: number) {
  const ds1 = decodeDs1(data);
  const cells: RoomCell[] = [];
  for (let y = 0; y < ds1.height; y++) {
    for (let x = 0; x < ds1.width; x++) {
      const i = y * ds1.width + x;
      const floors = ds1.floors.flatMap((layer) => {
        const c = layer[i];
        return c && !c.hidden ? [lookupCels(table, level, FLOOR, c.main, c.sub)] : [];
      });
      const walls = ds1.walls.flatMap((layer) => {
        const c = layer[i];
        if (!c || c.hidden) return [];
        const own = lookupCels(table, level, c.orientation, c.main, c.sub);
        return c.orientation === CORNER_RIGHT ? [own, lookupCels(table, level, CORNER_LEFT, c.main, c.sub)] : [own];
      });
      const cell = { x, y, floors: floors.filter((l) => l.length), walls: walls.filter((l) => l.length) };
      if (cell.floors.length || cell.walls.length) cells.push(cell);
    }
  }
  return { width: ds1.width, height: ds1.height, cells };
}

/** objects.txt's AutoMap cel of each symbol: the commonest non-zero one among its rows, or null (D2 shows none). */
export function symbolCels(objects: Record<string, string>[]): AutomapManifest['symbols'] {
  const cel = (rows: Record<string, string>[]) => {
    const counts = new Map<number, number>();
    for (const row of rows) {
      const n = Number(row.AutoMap);
      if (n > 0) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const byToken = (tokens: string[]) => objects.filter((r) => tokens.includes(r.Token));
  return {
    shrine: cel(byToken(SHRINE_TOKENS)),
    waypoint: cel(objects.filter((r) => WAYPOINT_NAME.test(r.Name ?? ''))),
    portal: cel(byToken([RED_PORTAL_TOKEN])),
    townPortal: cel(byToken([TOWN_PORTAL_TOKEN])),
  };
}
