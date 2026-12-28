// Tristram (HOR-2032) → public/d2/tristram.json + tristram/*.png: the Search for Cain's side area as D2's own fixed map,
// laid as the Rogue Encampment's is (tools/extract-town.ts), not as preset pieces over the Blood Moor's grass.
//
// D2's tables: levels.txt "Act 1 - Tristram" (Id 38, LevelType 11, DrlgType 2: a preset level) is lvlprest.txt's row of
// the same LevelId, "Act 1 - Tristram": Files 1, File1 Act1/Tristram/Tri_Town4.ds1, a 43 × 48 cell map (the DS1 has a
// row and column more, as every preset does). D2's DRLG rolls among a preset's Files when there's more than one; it
// has one, so every Tristram is that map. Each of the row's files is written here all the same, and the game rolls
// among them as D2 does (tristramMap.ts pickMap).
//
// The map is the level's size, levels.txt's SizeX × SizeY: the DS1's last column and row (its hidden walls, a marker's
// blue floor, a strip of road) lie past the level's edge, which D2 never lays.
//
// From the DS1, as the camp's: every floor, shadow, wall and roof tile it names, from the DT1s it was built with
// (lvltypes.txt's "Act 1 - Tristram": Town/Floor, Tristram/town, Outdoors/stonewall, River, Objects, TreeGroups), in Act
// I's palette; what blocks walking from the same tiles' subtile flags, with the objects that stand in the way; its
// objects by D2's Act I preset table (objpreset.txt in D2R; a classic install keeps it in the game's code): the
// Gibbet's spot (Cain's cage, the quest's own object: scenery.json `quest`), the town's fires and burning bodies with
// objects.txt's light, the dead, the cow and Wirt's body; and the hero's way in, its special tile (orientation 10,
// style 30), where D2 puts a player who comes into the level.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDs1 } from '../src/d2/ds1.ts';
import { decodeDt1, type Dt1Tile } from '../src/d2/dt1.ts';
import { Atlas, objectArt, PAD, type ObjectMode, type PropSheet } from './extract-scenery.ts';
import { blockedSubtiles } from './extract-town.ts';
import { decodedOrSkip, type Context } from './lib.ts';
import { presetRoom, type PresetLayer } from './presets.ts';

/** levels.txt's Tristram, by its Name (Id 38). */
export const LEVEL = 'Act 1 - Tristram';
/** Its palette: Act I's. */
const PALETTE = 'act1';

/** What the map's objects are, as the game lays them. */
export type TristramObjectKind = 'fire' | 'body' | 'corpse' | 'cow' | 'wirt';

/**
 * D2's Act I preset table (objpreset.txt Act 1: its Index → ObjectClass) for what Tri_Town4.ds1 places, each by its
 * objects.txt Id and the mode it stands in: the fires light up in ON (InitFn 22, Start2 10), the burning body has its
 * NU alone; the rest stand in NU. GoldProxy (104, a gold pile's dummy, Draw 0) draws nothing.
 */
export const OBJECTS: Record<number, { kind: TristramObjectKind; id: number; mode: ObjectMode }> = {
  // FireSmall, FireMedium, FireLarge.
  43: { kind: 'fire', id: 160, mode: 'ON' },
  44: { kind: 'fire', id: 161, mode: 'ON' },
  45: { kind: 'fire', id: 162, mode: 'ON' },
  // RogueStakedCorpse1.
  70: { kind: 'corpse', id: 57, mode: 'NU' },
  // BurnedBody1Act1, BurningBody2Act1.
  74: { kind: 'body', id: 239, mode: 'NU' },
  75: { kind: 'body', id: 245, mode: 'NU' },
  // ExplodingCow.
  76: { kind: 'cow', id: 250, mode: 'NU' },
  // WIRT: Wirt's body.
  103: { kind: 'wirt', id: 268, mode: 'NU' },
};
/** objpreset.txt Act 1's Gibbet: Cain's cage, at its preset spot. */
export const GIBBET = 26;
/** A special tile (orientation 10) of style 30: where D2 puts a player who comes into the level (OpenDiablo2's start). */
const SPECIAL = 10;
const ENTRY_STYLE = 30;

export interface TristramManifest {
  /** Pixels between neighbouring frames in the pages. */
  gap: number;
  pages: string[];
  /** Every look on the pages, once: the maps' pieces and objects name theirs by index. */
  sheets: PropSheet[];
  /** lvlprest.txt's files for Tristram (one in 1.14), D2 rolling among them as a game makes the level. */
  maps: TristramMap[];
}

export interface TristramMap {
  /** The DS1, under data\global\tiles. */
  file: string;
  /**
   * In cells, levels.txt's SizeX × SizeY (the DS1 has a column and a row more); cell (0, 0) has its centre at the map's
   * (0, 0), cell (x, y) at ((x - y) * 80, (x + y) * 40).
   */
  width: number;
  height: number;
  /** Its tiles, by cell centre (world units from the map's), on the layer they're drawn in. */
  pieces: { layer: PresetLayer; x: number; y: number; sheet: number }[];
  /** What blocks walking, by subtile (town.json's form): width * 5 by height * 5, a bitset in base64. */
  blocked: string;
  /** Its objects at their feet (world units from the map's), with objects.txt's light where they give it. */
  objects: { kind: TristramObjectKind; x: number; y: number; sheet: number; light?: { radius: number; color: number } }[];
  /** The Gibbet's preset spot (objpreset 26), its feet: null in a map without one. */
  gibbet: { x: number; y: number } | null;
  /** The hero's way in (its style-30 special tile's cell centre): null in a map without one. */
  entry: { x: number; y: number } | null;
}

/** A subtile bitset (town.json's form) `stride` wide, cut to its first `width` × `height`. */
function crop(base64: string, stride: number, width: number, height: number) {
  const bits = Buffer.from(base64, 'base64');
  const out = Buffer.alloc(Math.ceil((width * height) / 8));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * stride + x;
      const j = y * width + x;
      if ((bits[i >> 3] >> (i & 7)) & 1) out[j >> 3] |= 1 << (j & 7);
    }
  }
  return out.toString('base64');
}

/** Subtile (sx, sy)'s middle, from cell (0, 0)'s centre (extract-town.ts's `at`). */
const at = (sx: number, sy: number) => ({ x: (sx - sy) * 16, y: (sx + sy + 1) * 8 - 40 });

export function extractTristram(ctx: Context) {
  rmSync(join(ctx.out, 'tristram'), { recursive: true, force: true });
  const palette = ctx.palette(PALETTE);
  const level = ctx.readTable('data\\global\\excel\\levels.txt').find((r) => r.Name === LEVEL);
  const preset = level && ctx.readTable('data\\global\\excel\\lvlprest.txt').find((r) => r.LevelId === level.Id);
  const files = preset ? Array.from({ length: Number(preset.Files) || 0 }, (_, i) => preset[`File${i + 1}`]).filter((f) => f && f !== '0') : [];
  const dt1s = new Map<string, Dt1Tile[]>();
  const readDt1 = (path: string) => {
    if (!dt1s.has(path)) {
      const file = `data\\global\\tiles\\${path.replace(/\//g, '\\')}`;
      // One that doesn't decode is left out, as one the install lacks (HOR-2747).
      const tiles = decodedOrSkip(file, () => {
        const bytes = ctx.archives.read(file);
        return bytes ? decodeDt1(bytes) : [];
      });
      dt1s.set(path, tiles ?? []);
    }
    return dt1s.get(path)!;
  };
  const objectRows = ctx.readTable('data\\global\\excel\\objects.txt');
  const atlas = new Atlas();
  const sheets: PropSheet[] = [];
  const add = (art: Parameters<Atlas['add']>[0]) => sheets.push(atlas.add(art)) - 1;
  const drawn = new Map<string, number | null>();
  const maps: TristramMap[] = [];
  for (const file of files) {
    const data = ctx.archives.read(`data\\global\\tiles\\${file.replace(/\//g, '\\')}`);
    if (!data) {
      console.warn(`tristram: no ${file}`);
      continue;
    }
    const ds1 = decodeDs1(data);
    // The level's size: its DS1's, less the column and row past its edge.
    const width = Math.min(ds1.width, Number(level?.SizeX) || ds1.width - 1);
    const height = Math.min(ds1.height, Number(level?.SizeY) || ds1.height - 1);
    const inside = (x: number, y: number) => {
      const cx = Math.round((x / 80 + y / 40) / 2);
      const cy = Math.round((y / 40 - x / 80) / 2);
      return cx < width && cy < height;
    };
    // All of the floor too: Tristram is the whole map, not a room over an area's ground.
    const room = presetRoom(data, readDt1, palette, []);
    room.pieces = room.pieces.filter((p) => inside(p.x, p.y));
    const looks = new Map(room.pieces.map((p) => [p.key, p.art]));
    // Each look once, tallest first, so the shelves waste little.
    for (const [key, art] of [...looks].sort((a, b) => b[1].box.height - a[1].box.height)) if (!drawn.has(key)) drawn.set(key, add(art));
    const pieces = room.pieces.map(({ layer, x, y, key }) => ({ layer, x, y, sheet: drawn.get(key)! }));
    const blocked = blockedSubtiles(ds1, readDt1);
    const objects: TristramMap['objects'] = [];
    let gibbet: TristramMap['gibbet'] = null;
    for (const o of ds1.objects) {
      if (o.type !== 2) continue;
      if (o.id === GIBBET) {
        // The quest's own object, standing at this spot in the run (cainSearchView.ts): the hero walks into it to free
        // Cain, so it's left out of what blocks walking.
        gibbet ??= at(o.x, o.y);
        continue;
      }
      const def = OBJECTS[o.id];
      if (!def) continue;
      const row = objectRows.find((r) => r.Id === String(def.id));
      const key = `object ${def.id}/${def.mode}`;
      if (!drawn.has(key)) {
        const art = row ? objectArt(ctx, row, row.Token, def.mode) : null;
        if (!art) console.warn(`tristram: no ${def.kind} (${row?.Token ?? def.id} ${def.mode})`);
        drawn.set(key, art ? add(art) : null);
      }
      const sheet = drawn.get(key);
      const mode = ['NU', 'OP', 'ON', 'S1', 'S2', 'S3', 'S4', 'S5'].indexOf(def.mode);
      const radius = Number(row?.[`Lit${mode}`]) || 0;
      const light = row && radius > 0 ? { radius, color: (Number(row.Red) << 16) | (Number(row.Green) << 8) | Number(row.Blue) } : undefined;
      if (sheet !== null && sheet !== undefined) objects.push({ kind: def.kind, ...at(o.x, o.y), sheet, ...(light && { light }) });
      // What stands in the way (objects.txt HasCollision in its mode): its SizeX × SizeY subtiles round its spot.
      if (row && row[`HasCollision${mode}`] === '1') {
        const w = Number(row.SizeX) || 0;
        const h = Number(row.SizeY) || 0;
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) blocked.set(o.x - Math.floor(w / 2) + dx, o.y - Math.floor(h / 2) + dy);
      }
    }
    const special = ds1.walls.map((layer) => layer.findIndex((c) => !!c && c.orientation === SPECIAL && c.main === ENTRY_STYLE)).find((i) => i >= 0);
    const entry = special === undefined ? null : { x: ((special % ds1.width) - Math.floor(special / ds1.width)) * 80, y: ((special % ds1.width) + Math.floor(special / ds1.width)) * 40 };
    if (!gibbet) console.warn(`tristram: ${file} places no gibbet`);
    maps.push({ file, width, height, pieces, blocked: crop(blocked.encode(), ds1.width * 5, width * 5, height * 5), objects, gibbet, entry });
  }
  if (!maps.length) {
    console.warn(`tristram: no ${LEVEL} map`);
    return;
  }
  const pages = atlas.write(ctx.out, 'tristram/map', palette);
  const manifest: TristramManifest = { gap: PAD, pages, sheets, maps };
  ctx.writeManifest('tristram', manifest);
  console.log(`tristram: ${maps.map((m) => `${m.file} ${m.width}×${m.height}, ${m.pieces.length} pieces, ${m.objects.length} objects`).join('; ')}; ${pages.length} pages`);
}
