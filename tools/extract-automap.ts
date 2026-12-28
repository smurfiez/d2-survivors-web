// D2's automap art (HOR-357) → public/d2/automap.json + automap/act<n>.png
//
// What D2 draws on its automap for the ground this game lays: each area's floor tiles (tiles.json) and the preset
// rooms' tiles (scenery.json's DS1s) looked up in AutoMap.txt as D2 looks them up (automap-table.ts), the cels
// (MaxiMap.dc6 frames) that gives, and the symbols objects.txt's AutoMap column gives shrines, waypoints and portals.
// Only the cels the game can draw are kept, in one atlas page per act palette. src/game/automapD2.ts draws them.
//
// Written in the cloud without MaxiMap.dc6 to look at: what it assumes is named below and checked on the Mac
// (docs/design/2026-10-15-d2-automap-handover.md).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDc6, type Dc6Frame } from '../src/d2/dc6.ts';
import type { AutomapManifest, CelInfo } from '../src/game/automapD2.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { actStretches, FARM_AREA } from '../src/game/terrain.ts';
import { AUTOMAP_LEVEL_NAMES, areaCels, automapTable, levelNames, parseAutomapRows, presetCels, symbolCels, type AutomapTable } from './automap-table.ts';
import type { SceneryManifest } from './extract-scenery.ts';
import type { TilesManifest } from './extract-tiles.ts';
import { decodedOrSkip, writePng, type Context, type Palette } from './lib.ts';

const MAXIMAP = 'data\\global\\ui\\AUTOMAP\\MaxiMap.dc6';
/** The mini map's cels: MaxiMap.dc6's, numbered alike, at half the size (8 × 16 frames in 1.14d). */
const MAXIMAP_MINI = 'data\\global\\ui\\AUTOMAP\\MaxiMapS.dc6';
const AUTOMAP_TXT = 'data\\global\\excel\\AutoMap.txt';

/**
 * The palette each act's page is drawn in: D2 draws everything, its automap too, through the act's palette
 * (data\global\palette\ACTn\pal.dat), so the same cel can come out a little differently from act to act. Checked on
 * the Mac: Act I's walls come out D2's greys, Act II's ruins its red-browns. MaxiMap.dc6 in 1.14d is one direction of
 * 1499 frames, so its cels are numbered as AutoMap.txt numbers them (cel 307 is the waypoint's, 310 the shrine's).
 */
const AUTOMAP_PALETTES = ['act1', 'act2', 'act3', 'act4', 'act5'];

/** Transparent pixels between cels in the pages, so a cel drawn at a fractional zoom never samples its neighbour. */
const GUTTER = 2;
const PAGE_WIDTH = 512;

export async function extractAutomap(ctx: Context) {
  rmSync(join(ctx.out, 'automap'), { recursive: true, force: true });
  // One that doesn't decode is left out, as one the install lacks (HOR-2747).
  const maximap = decodedOrSkip(MAXIMAP, () => {
    const data = ctx.archives.read(MAXIMAP);
    return data && decodeDc6(data);
  });
  const automapTxt = ctx.readTable(AUTOMAP_TXT);
  if (!maximap || automapTxt.length === 0) {
    // A manifest the game reads as no art (automapD2.ts), so the desktop app sees the part as done.
    console.warn(`automap: skip: ${maximap ? 'AutoMap.txt' : 'MaxiMap.dc6'} not found`);
    writeManifest(ctx, { missing: maximap ? 'AutoMap.txt' : 'MaxiMap.dc6' });
    return;
  }
  const tiles = await ctx.input<TilesManifest>('tiles');
  const scenery = await ctx.input<SceneryManifest>('scenery');
  const table = automapTable(parseAutomapRows(automapTxt));
  const levelOf = levelNames(ctx.readTable('data\\global\\excel\\lvltypes.txt'));
  console.log(`automap: ${table.rows.length} AutoMap.txt rows for ${table.ranges.size} level types`);

  const areas = areaCels(tiles, table, levelOf);
  const rooms = roomCels(ctx, scenery, tiles, table, levelOf);
  const symbols = symbolCels(ctx.readTable('data\\global\\excel\\objects.txt'));

  const sheet = maximap;
  const frames = sheet.frames.flat();
  console.log(`automap: MaxiMap.dc6: ${frames.length} cels (${sheet.directions} direction${sheet.directions === 1 ? '' : 's'} of ${sheet.framesPerDirection})`);
  const used = new Set<number>();
  const note = (lists: number[][]) => lists.forEach((cels) => cels.forEach((c) => used.add(c)));
  for (const area of Object.values(areas)) note(area.tiles);
  for (const room of Object.values(rooms)) for (const cell of room.cells) note([...cell.floors, ...cell.walls]);
  for (const cel of Object.values(symbols)) if (cel !== null) used.add(cel);
  const missing = [...used].filter((c) => !frames[c] || frames[c].width === 0 || frames[c].height === 0);
  if (missing.length) console.warn(`automap: ${missing.length} cels named but not in MaxiMap.dc6 (or empty): ${missing.sort((a, b) => a - b).join(' ')}`);

  const kept = [...used].filter((c) => !missing.includes(c));
  mkdirSync(join(ctx.out, 'automap'), { recursive: true });
  const full = writePages(ctx, kept, frames, '');
  // The corner map's (HOR-356): MaxiMapS.dc6, the same cels at half the size, for D2's half-scale mini map.
  const small = decodedOrSkip(MAXIMAP_MINI, () => {
    const data = ctx.archives.read(MAXIMAP_MINI);
    return data && decodeDc6(data);
  });
  const miniFrames = small ? small.frames.flat() : [];
  const miniKept = kept.filter((c) => miniFrames[c] && miniFrames[c].width > 0 && miniFrames[c].height > 0);
  if (!small) console.warn('automap: MaxiMapS.dc6 not found: no corner map cels');
  else if (miniKept.length < kept.length) console.warn(`automap: ${kept.length - miniKept.length} cels not in MaxiMapS.dc6`);
  const mini = miniKept.length ? writePages(ctx, miniKept, miniFrames, '-mini') : undefined;

  const manifest: AutomapManifest = { pages: full.pages, cels: full.cels, areas, rooms, symbols, ...(mini ? { mini } : {}) };
  writeManifest(ctx, manifest);
  report(manifest, frames);
}

/** One atlas of `cels` from `frames`, laid out once and painted in each act's palette: automap/act<n><suffix>.png. */
function writePages(ctx: Context, cels: number[], frames: Dc6Frame[], suffix: string) {
  const packed = pack(cels.map((c) => ({ cel: c, frame: frames[c] })));
  const pages: Record<string, string> = {};
  AUTOMAP_PALETTES.forEach((name, i) => {
    const file = `automap/act${i + 1}${suffix}.png`;
    writePng(join(ctx.out, file), packed.width, packed.height, paint(packed.width, packed.height, packed.place, ctx.palette(name)));
    pages[i + 1] = file;
  });
  return { pages, cels: packed.cels };
}

/**
 * automap.json, compact (it's only read by the game: `jq . public/d2/automap.json` reads it). Pretty-printed, the
 * rooms' cel lists would be most of the file.
 */
function writeManifest(ctx: Context, data: unknown) {
  writeFileSync(join(ctx.out, 'automap.json'), JSON.stringify(data));
  ctx.share('automap', undefined);
}

/**
 * Each preset room's cels: every tile of every cell (its floor layers, its wall layers, a north corner's two halves),
 * looked up by the level type of the areas whose scenery set lays the room. Hidden tiles are left out, as D2 doesn't
 * draw them.
 */
function roomCels(ctx: Context, scenery: SceneryManifest | null, tiles: TilesManifest | null, table: AutomapTable, levelOf: (name: string) => number) {
  const out: AutomapManifest['rooms'] = {};
  if (!scenery) {
    console.warn('automap: no scenery.json: no preset room cels');
    return out;
  }
  const setLevels = setLevelTypes(tiles);
  for (const [set, def] of Object.entries(scenery.sets)) {
    if (!def.presets) continue;
    const levelTypes = setLevels.get(set) ?? [];
    if (levelTypes.length !== 1) console.warn(`automap: set ${set} is laid in ${levelTypes.length ? levelTypes.join(', ') : 'no area'}: its rooms take ${levelTypes[0] ?? 'none'}`);
    const level = levelTypes[0] ? levelOf(levelTypes[0]) : -1;
    for (const room of def.presets.rooms) {
      if (out[room.file]) continue;
      const data = ctx.archives.read(`data\\global\\tiles\\${room.file.replace(/\//g, '\\')}`);
      if (!data) {
        console.warn(`automap: preset ${room.file} missing`);
        continue;
      }
      out[room.file] = { level: AUTOMAP_LEVEL_NAMES[level] ?? '', ...presetCels(data, table, level) };
    }
  }
  // The camp's map (HOR-2726): D2's town automap, by "1 Town"'s rows, where its walls alone stood outlined.
  const town = ctx.readTable('data\\global\\excel\\lvlprest.txt').find((r) => r.Name === TOWN_PRESET)?.[`File${TOWN_FILE}`] || undefined;
  const data = town && !out[town] ? ctx.archives.read(`data\\global\\tiles\\${town.replace(/\//g, '\\')}`) : null;
  if (town && data) {
    const level = levelOf(TOWN_LEVEL);
    out[town] = { level: AUTOMAP_LEVEL_NAMES[level] ?? '', ...presetCels(data, table, level) };
  } else if (!town || !out[town]) console.warn(`automap: the town's map ${town ?? ''} missing`);
  return out;
}

/** The camp's map as extract-town.ts reads it (its PRESET and FILE: TownE1.ds1), and its level type, "1 Town". */
const TOWN_PRESET = 'Act 1 - Town 1';
const TOWN_FILE = 2;
const TOWN_LEVEL = 'Act 1 - Town';

/** The level types (lvltypes.txt names, via tiles.json) of the areas each scenery set is laid in (terrain.ts). */
function setLevelTypes(tiles: TilesManifest | null) {
  const out = new Map<string, string[]>();
  const areas = [...ACTS.flatMap((_, act) => actStretches(act).map((s) => s.area)), FARM_AREA];
  for (const area of areas) {
    const levelType = tiles?.areas[area.floor]?.levelType;
    if (!area.scenery || !levelType) continue;
    const list = out.get(area.scenery) ?? [];
    if (!list.includes(levelType)) list.push(levelType);
    out.set(area.scenery, list);
  }
  return out;
}

/** Shelves the cels into one page, tallest first; each cel's place and its box from D2's anchor (its DC6 offsets). */
function pack(list: { cel: number; frame: Dc6Frame }[]) {
  const cels: Record<string, CelInfo> = {};
  const place: { info: CelInfo; frame: Dc6Frame }[] = [];
  let x = GUTTER;
  let y = GUTTER;
  let shelf = 0;
  for (const { cel, frame } of [...list].sort((a, b) => b.frame.height - a.frame.height || a.cel - b.cel)) {
    if (x + frame.width + GUTTER > PAGE_WIDTH) {
      x = GUTTER;
      y += shelf + GUTTER;
      shelf = 0;
    }
    const info: CelInfo = { x, y, w: frame.width, h: frame.height, left: frame.box.left, top: frame.box.top };
    cels[cel] = info;
    place.push({ info, frame });
    x += frame.width + GUTTER;
    shelf = Math.max(shelf, frame.height);
  }
  return { cels, width: PAGE_WIDTH, height: Math.max(1, y + shelf + GUTTER), place };
}

function paint(width: number, height: number, place: { info: CelInfo; frame: Dc6Frame }[], palette: Palette) {
  const rgba = new Uint8Array(width * height * 4);
  for (const { info, frame } of place) {
    for (let j = 0; j < frame.pixels.length; j++) {
      const index = frame.pixels[j];
      if (!index) continue;
      const px = info.x + (j % frame.width);
      const py = info.y + Math.floor(j / frame.width);
      rgba.set(palette[index], (py * width + px) * 4);
    }
  }
  return rgba;
}

/** What the Mac checks first: how many tiles get cels, and the cels' sizes and offsets (the scale and anchor). */
function report(manifest: AutomapManifest, frames: Dc6Frame[]) {
  for (const [id, area] of Object.entries(manifest.areas)) {
    const with_ = area.tiles.filter((t) => t.length).length;
    console.log(`automap: ${id} (${area.level || 'no level'}): ${with_} of ${area.tiles.length} tiles have cels${with_ ? `: ${[...new Set(area.tiles.flat())].join(' ')}` : ''}`);
  }
  const rooms = Object.entries(manifest.rooms);
  const celled = rooms.filter(([, r]) => r.cells.length);
  console.log(`automap: ${celled.length} of ${rooms.length} preset rooms have cels (${celled.reduce((n, [, r]) => n + r.cells.length, 0)} cells)`);
  console.log(`automap: symbols: ${JSON.stringify(manifest.symbols)}`);
  const sizes = Object.entries(manifest.cels).map(([cel, c]) => `${cel}:${c.w}x${c.h}@${c.left},${c.top}`);
  console.log(`automap: ${sizes.length} cels kept of ${frames.length} (cel:WxH@left,top): ${sizes.slice(0, 40).join(' ')}${sizes.length > 40 ? ' …' : ''}`);
}
