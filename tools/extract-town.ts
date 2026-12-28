// The Rogue Encampment (HOR-1128) → public/d2/town.json + town/*.png: the camp the hero walks between runs (HOR-843).
// D2's Act I town is one fixed DS1 map (lvlprest.txt's "Act 1 - Town 1": four of them, one for each side its gate to
// the Blood Moor opens on), drawn as tools/presets.ts draws the acts' preset rooms: every floor, shadow, wall and roof
// tile it names, from the DT1s it was built with, in Act I's palette. What blocks walking comes from the same tiles'
// subtile flags (5 × 5 to a cell), with the objects that stand in the way.
//
// Its people and things are the DS1's own: the monsters it places (type 1, by monpreset.txt's Act 1 rows) are the
// camp's NPCs (Akara, Kashya, Gheed, Warriv, Charsi and the rogues on guard), each in her neutral mode (NU) as
// tools/extract-units.ts draws the smiths; its objects (type 2, by D2's own table for Act I, which a classic install
// keeps in the game's code and D2R in objpreset.txt) are the waypoint, the stash, the bonfire, the torches and the
// banners, in the modes a town shows them. Its music and ambience are audio.json's already (town, town_1); its people's
// voices as they're talked to (HOR-1130: Gheed's, Kashya's, Akara's, Warriv's greetings and "Good day") are its own,
// sounds.txt's as tools/extract-audio.ts writes Charsi's, under town/voices; and its waypoint's panel (HOR-1131), D2's
// waygate art (its background, act tabs and icons), the way a run starts from the camp. Its chickens and cows
// (HOR-1295) are the DS1's monsters too: their looks in the modes the camp plays, and their monsounds.txt sounds. The
// Search for Cain (HOR-1632) adds Cain's and Akara's lines to the voices, and D2's Quest Log panel beside the waypoint's;
// HOR-2027 the yellow "!" D2 shows over a quest giver with something new to say (overlay.txt npcalert); HOR-2716 the
// leaderboard's book, the Forgotten Tower's Moldy Tome (BOARD_OBJECT), and its window, D2's ladder screen (extractLadder);
// HOR-3538 the torches' and the bonfire's light (objects.txt's), for Hardcore's camp at night, and the Burial Grounds'
// gravestones (GRAVES), for the graves of its fallen, and the yard their graveyard clears (yard).
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { decodeDc6, type Dc6Frame } from '../src/d2/dc6.ts';
import { decodeDcc } from '../src/d2/dcc.ts';
import { decodeDs1, SHADOW, type Ds1Cell } from '../src/d2/ds1.ts';
import { decodeDt1, FLOOR, type Dt1Tile } from '../src/d2/dt1.ts';
import { Atlas, objectArt, PAD, type PropSheet } from './extract-scenery.ts';
import { animFps, column, composite, dc6Sheet, dccSheet, decodedOrSkip, readAnimData, writePng, writeSheet, type Context, type Palette, type Sheet, type SheetInfo } from './lib.ts';
import { presetRoom, standingTile, type PresetLayer } from './presets.ts';
import { readStrings } from './tbl.ts';
import { writeAudio } from './encode.ts';
import { decodeWav } from './wav.ts';
import { extractTristram } from './extract-tristram.ts';

/** lvlprest.txt's row for the camp, and which of its files: TownE1, the gate to the east. */
const PRESET = 'Act 1 - Town 1';
const FILE = 2;
/** Its palette: Act I's. */
const PALETTE = 'act1';

/** The objects D2's Act I table places (its Index → what the town shows), by objects.txt Id and the mode it's in. */
const OBJECTS: Record<number, { kind: TownObjectKind; id: number; mode: 'NU' | 'ON' }> = {
  1: { kind: 'torch', id: 37, mode: 'ON' },
  2: { kind: 'bonfire', id: 39, mode: 'ON' },
  3: { kind: 'banner', id: 35, mode: 'NU' },
  4: { kind: 'banner', id: 36, mode: 'NU' },
  // WaypointOutsideAct1: a town's waypoint is lit from the start.
  52: { kind: 'waypoint', id: 119, mode: 'ON' },
  102: { kind: 'stash', id: 267, mode: 'NU' },
};

/**
 * The leaderboard's book in the camp (HOR-2716): objects.txt's TowerTome (Id 8), the Moldy Tome on its stand in Act I's
 * Forgotten Tower, which the Countess's tale is read from, in its neutral mode. TownE1.ds1 places none: the camp sets
 * its spot by hand (camp.ts BOARD), as it sets Cain's.
 */
const BOARD_OBJECT = 8;

/**
 * The graves of Hardcore's fallen (HOR-3538, camp.ts GRAVES): the Burial Grounds' headstones, Blood Raven's graveyard's
 * own tiles (lvlprest.txt "Act 1 - Graveyard", gravey.ds1, built from graveyrd.dt1), each a standing tile of its own
 * (orientation 12) in main index 10. These sub indices are its plain headstones, one grave each; the others are tombs,
 * crosses and the slabs between them.
 */
export const GRAVES = { file: 'Act1/Graveyard/graveyrd.dt1', orientation: 12, main: 10, subs: [18, 21, 26, 30, 34, 35] } as const;
/**
 * The graveyard's yard (HOR-3538, camp.ts GRAVES), cleared in Hardcore's camp (the owner, 27 Oct: "clearing the existing
 * items there … but keeping the stone fence"): the TownE1 cells of its clutter, its barrel cart, hand cart, stump, log
 * piles, firewood and loose logs. The stone walls, the palisade and the yard's torch stay.
 */
export const GRAVEYARD_CLUTTER: readonly (readonly [number, number])[] = [
  [44, 23],
  [41, 24],
  [42, 24],
  [43, 25],
  [45, 25],
  [41, 26],
  [43, 26],
  [45, 26],
];

/** The NPCs the camp keeps (monpreset.txt Place = monstats.txt Id); its chickens and cows are its ANIMALS. */
const NPCS = ['akara', 'kashya', 'gheed', 'warriv1', 'charsi', 'rogue1'];

/**
 * The camp's animals (HOR-1295, monpreset.txt Place = monstats.txt Id), in the modes the camp plays them. The cow is the
 * server's, with monstats.txt's AI Idle: D2MOO's AITHINK_Fn001_100_Idle_Buffy stands her in her neutral mode and thinks
 * again 200 frames later, for good, so she never walks or turns. She faces the way D2 spawns a monster, its path's
 * direction 0 (PATH_AllocDynamicPath leaves it zeroed), facing the camera: her NU's south (DCC direction 4) alone. The
 * chicken is a critter (monstats2.txt), which the server never spawns (D2MOO MonsterRegion.cpp: a preset critter is
 * left to the client): it pecks (NU), walks (WL) and flaps away (S1, a mode it moves in, monstats2.txt S1mv).
 */
const ANIMALS: Record<string, { modes: string[]; facing?: number }> = {
  chicken: { modes: ['NU', 'WL', 'S1'] },
  cow: { modes: ['NU'], facing: 4 },
};
/**
 * Their sounds by monsounds.txt column (its row is monstats.txt MonSound): the chicken's cluck is its Skill1, as it
 * flaps; the cow's moo her Neutral (which sounds.txt has at volume 0: D2 never lets her be heard).
 */
const ANIMAL_SOUNDS: Record<string, string> = { chicken: 'Skill1', cow: 'Neutral' };

/** Orientations that mark warps and the like for D2's editor: never drawn, never in the way. */
const SPECIAL = new Set([10, 11]);
/** A subtile flag: blocks walking. */
const BLOCK_WALK = 0x1;

/**
 * The camp's people's voices (HOR-1130) by the game's key, each a sounds.txt entry and the rest of its group: a greeting
 * as one is talked to, and "Good day" as her window closes, as Charsi's are (extract-audio.ts NAMED). Warriv has no
 * greeting of his own: his "Yes?" group ("Your presence honors me", "Where can I take you?") is what he says.
 */
export const VOICES: Record<string, string> = {
  'gheed.greeting': 'gheed_greeting_1',
  'gheed.farewell': 'gheed_greeting_time_2',
  'kashya.greeting': 'kashya_greeting_1',
  'akara.greeting': 'akara_greeting_1',
  'warriv.greeting': 'warriv_greeting_inactive_1',
  // The Search for Cain's (HOR-1632). Cain's greeting group is his three ("Greetings", "Hello", "Good to see you"), and
  // "Stay a while and listen" his second inactive line alone; then his thanks in Tristram and his line once he's in
  // the camp. Akara's are the quest's start, her translating the Scroll of Inifuss, and its end.
  'cain.greeting': 'cain_greeting_1',
  'cain.listen': 'cain_greeting_inactive_2',
  'cain.rescued': 'cain_act1_q4_rescued_hero',
  'cain.success': 'cain_act1_q4_success',
  'akara.q4Init': 'akara_act1_q4_init',
  'akara.q4Instructions': 'akara_act1_q4_instructions',
  'akara.q4Success': 'akara_act1_q4_success',
};

/**
 * D2's Quest Log panel (HOR-1632), under data\global\ui\MENU as the archive's listfile names it: its background (four
 * pieces), its five act tabs (lit and dark pairs, the expansion's), each quest's icon and the socket drawn round one.
 */
export const QUEST_LOG = {
  background: 'questbackground',
  tabs: 'expquesttabs',
  sockets: 'questsockets',
  /** a<act>q<n>: six an act, three in Act IV. */
  icons: [1, 2, 3, 4, 5].flatMap((act) => Array.from({ length: act === 4 ? 3 : 6 }, (_, q) => `a${act}q${q + 1}`)),
};
/**
 * The "!" over a quest giver's head (HOR-2027): overlay.txt's row for it, whose Filename is under data\global\overlays
 * (NPCSpeechBalloon.dcc: D2's gold speech balloon round a "!", 16 frames of one pulse), and the monstats2.txt row whose
 * OverlayHeight places it over the camp's people (all of them 2, Deckard Cain's too).
 */
export const QUEST_ALERT = { overlay: 'npcalert', height: 'akara' };
/** D2 plays an overlay at 25 frames a second, scaled by its AnimRate over 16 (extract-missiles.ts). */
const OVERLAY_FPS = 25;

/** sounds.txt FileName is under one of these (extract-audio.ts SOUND_ROOTS): speech is in d2speech.mpq, which may be missing. */
const SOUND_ROOTS = ['data\\global\\sfx\\', 'data\\local\\sfx\\'];

export type TownObjectKind = 'waypoint' | 'stash' | 'bonfire' | 'torch' | 'banner';

export interface TownManifest {
  /** Pixels between neighbouring frames in the pages. */
  gap: number;
  /** The DS1, under data\global\tiles. */
  file: string;
  /** In cells (tiles); the map's cell (0, 0) has its centre at world (0, 0), cell (x, y) at ((x - y) * 80, (x + y) * 40). */
  width: number;
  height: number;
  pages: string[];
  /** Every look on the pages, once: the pieces and objects name theirs by its index. */
  sheets: PropSheet[];
  /** Its tiles, by cell centre (world units), on the layer they're drawn in, as tools/presets.ts cuts them. */
  pieces: { layer: PresetLayer; x: number; y: number; sheet: number }[];
  /**
   * What blocks walking, by subtile (five to a cell each way, width * 5 by height * 5, row by row): a bitset, bit i
   * in byte i >> 3 (lowest bit first), in base64.
   */
  blocked: string;
  /**
   * Its objects, at their feet (world units), with objects.txt's light where they give it in their mode (the torches'
   * and the bonfire's, HOR-3538): Lit<mode> subtiles, its Red, Green and Blue. Absent before HOR-3538.
   */
  objects: { kind: TownObjectKind; x: number; y: number; sheet: number; light?: { radius: number; color: number } }[];
  /** Its NPCs at their spots (world units), by monstats.txt Id, with their names as D2 writes them ('' for the rogues). */
  npcs: { id: string; name: string; x: number; y: number; NU: SheetInfo }[];
  /**
   * Its people's voices (VOICES), as audio.json's sounds: the game key → its files to pick from and sounds.txt's volume.
   * Absent from a Town part before HOR-1130, and a line the install lacks (no d2speech.mpq) is left out.
   */
  voices?: Record<string, { volume: number; variants: { file: string }[] }>;
  /**
   * D2's waypoint panel (HOR-1131), the way out of the camp: its 320×432 background, its five act tabs (each lit, then
   * dark: expwaygatetabs.dc6's pairs) and its icons (waygateicons.dc6: lit, lit and pressed, the one stood at, and two
   * crossed out). Absent from a Town part before it, or an install without the art.
   */
  waypoint?: { background: string; tabs: [lit: string, dark: string][]; icons: string[] };
  /**
   * Its chickens and cows (HOR-1295) at their spots (world units), by monstats.txt Id, each in the modes the camp plays
   * (ANIMALS) at Act I's palette and its animdata.d2 rate; a mode it moves in has its monstats.txt Velocity (subtiles
   * a second). Absent from a Town part before HOR-1295.
   */
  animals?: AnimalSpot[];
  /** Their sounds (ANIMAL_SOUNDS), as voices: `<id>.<monsounds.txt column, lower case>` (chicken.skill1, cow.neutral). */
  animalSounds?: Record<string, { volume: number; variants: { file: string }[] }>;
  /**
   * D2's Quest Log panel (HOR-1632, QUEST_LOG): its 320×432 background, its five act tabs (lit, then dark), each quest's
   * icon by its file (a1q4: all 27 of D2's frames in a row: 0-23 its completing, from lit through fire to done; 24 done,
   * 25 under way, 26 not begun) and the socket round an icon (plain, then picked). Absent from a Town part before it,
   * or an install without the art.
   */
  questLog?: { background: string; tabs: [lit: string, dark: string][]; icons: Record<string, SheetInfo>; sockets: string[] };
  /**
   * D2's "!" over a quest giver with something new to say (HOR-2027, QUEST_ALERT): the overlay's sheet, anchored where
   * D2 anchors it, the unit's feet; its overlay.txt rate (AnimRate, as frames a second) and the rest after each pulse
   * (LoopWaitTime, in seconds), drawn blended (Trans); and its offset from her feet (Xoffset, and Yoffset with the
   * Height her monstats2.txt OverlayHeight picks). Absent from a Town part before it, or an install without the art.
   */
  questAlert?: QuestAlertArt;
  /**
   * The leaderboard's book (HOR-2716, BOARD_OBJECT): its look among the sheets, still. Absent from a Town part before
   * it, or an install without the art.
   */
  board?: { sheet: number };
  /**
   * Its window (HOR-2716, extractLadder): D2's own ladder screen, Battle.net's (BIGMENU\HardcoreLadderBckg.dc6, 373×373: a
   * table with its heading bar and scroll trough on the stone), which the game widens by repeating its middle
   * (leaderboardArt.ts); and its tab (overalltab.dc6, 85×29: open, then shut). Absent from a Town part before it.
   */
  ladder?: { background: string; tab: [open: string, shut: string] };
  /**
   * The gravestones of Hardcore's fallen (HOR-3538, GRAVES): their looks among the sheets, each standing on its feet.
   * Absent from a Town part before it, or an install without the Burial Grounds' tiles.
   */
  graves?: number[];
  /**
   * Hardcore's graveyard (HOR-3538, GRAVEYARD_CLUTTER): the cells of the yard's clutter, whose walls Hardcore's camp
   * doesn't draw, and the subtiles only they block, by index (sy * width * 5 + sx), which it opens. Absent from a Town
   * part before it.
   */
  yard?: { cells: [number, number][]; open: number[] };
}

/** The quest giver's "!" (TownManifest questAlert). */
export interface QuestAlertArt extends SheetInfo {
  fps: number;
  /** Seconds it rests on its first frame after each pulse. */
  wait: number;
  blend: 'add' | 'normal';
  x: number;
  y: number;
}

/** One of the camp's animals at its spot, in the modes the camp plays (ANIMALS). */
export interface AnimalSpot {
  id: string;
  x: number;
  y: number;
  NU: SheetInfo;
  WL?: SheetInfo;
  S1?: SheetInfo;
}

export function extractTown(ctx: Context) {
  rmSync(join(ctx.out, 'town'), { recursive: true, force: true });
  const palette = ctx.palette(PALETTE);
  const preset = ctx.readTable('data\\global\\excel\\lvlprest.txt').find((r) => r.Name === PRESET);
  const file = preset?.[`File${FILE}`];
  const data = file && ctx.archives.read(`data\\global\\tiles\\${file.replace(/\//g, '\\')}`);
  if (!file || !data) {
    console.warn(`town: no ${PRESET} map`);
    return;
  }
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

  // The tiles, all of the floor too: the camp is the whole map, not a room over the area's own ground.
  const room = presetRoom(data, readDt1, palette, []);
  const atlas = new Atlas();
  const sheets: PropSheet[] = [];
  const add = (art: Parameters<Atlas['add']>[0]) => sheets.push(atlas.add(art)) - 1;
  const byKey = new Map<string, number>();
  const looks = new Map(room.pieces.map((p) => [p.key, p.art]));
  // Each look once, tallest first, so the shelves waste little.
  for (const [key, art] of [...looks].sort((a, b) => b[1].box.height - a[1].box.height)) byKey.set(key, add(art));
  const pieces = room.pieces.map(({ layer, x, y, key }) => ({ layer, x, y, sheet: byKey.get(key)! }));

  const ds1 = decodeDs1(data);
  const blocked = blockedSubtiles(ds1, readDt1);
  // What the objects hold (below), apart, so Hardcore's graveyard never opens one (yard).
  const held = new Subtiles(ds1.width * 5, ds1.height * 5);

  // Subtile (sx, sy)'s middle, from cell (0, 0)'s centre.
  const at = (sx: number, sy: number) => ({ x: (sx - sy) * 16, y: (sx + sy + 1) * 8 - 40 });
  const objectRows = ctx.readTable('data\\global\\excel\\objects.txt');
  const objects: TownManifest['objects'] = [];
  const drawn = new Map<string, number | null>();
  for (const o of ds1.objects) {
    const def = o.type === 2 ? OBJECTS[o.id] : undefined;
    if (!def) continue;
    const row = objectRows.find((r) => r.Id === String(def.id));
    const key = `${def.id}/${def.mode}`;
    if (!drawn.has(key)) {
      const art = row ? objectArt(ctx, row, row.Token, def.mode) : null;
      if (!art) console.warn(`town: no ${def.kind} (${row?.Token ?? def.id} ${def.mode})`);
      drawn.set(key, art ? add(art) : null);
    }
    const sheet = drawn.get(key);
    const mode = ['NU', 'OP', 'ON'].indexOf(def.mode);
    // Its light in its mode (HOR-3538), as Tristram's fires have theirs (extract-tristram.ts).
    const radius = Number(row?.[`Lit${mode}`]) || 0;
    const light = row && radius > 0 ? { radius, color: (Number(row.Red) << 16) | (Number(row.Green) << 8) | Number(row.Blue) } : undefined;
    if (sheet !== null && sheet !== undefined) objects.push({ kind: def.kind, ...at(o.x, o.y), sheet, ...(light && { light }) });
    // What stands in the way (objects.txt HasCollision in its mode): its SizeX × SizeY subtiles round its spot.
    if (row && row[`HasCollision${mode}`] === '1') {
      const w = Number(row.SizeX) || 0;
      const h = Number(row.SizeY) || 0;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          blocked.set(o.x - Math.floor(w / 2) + dx, o.y - Math.floor(h / 2) + dy);
          held.set(o.x - Math.floor(w / 2) + dx, o.y - Math.floor(h / 2) + dy);
        }
      }
    }
  }
  // Hardcore's graveyard (HOR-3538): the subtiles only the yard's clutter blocks, which its camp opens as it clears it.
  const clutter = new Set(GRAVEYARD_CLUTTER.map(([cx, cy]) => `${cx},${cy}`));
  const without = blockedSubtiles(ds1, readDt1, (cx, cy) => clutter.has(`${cx},${cy}`));
  const open = blocked.indices().filter((i) => !without.has(i) && !held.has(i));

  // The leaderboard's book (HOR-2716), last among the sheets so the others keep their indices.
  const tomeRow = objectRows.find((r) => r.Id === String(BOARD_OBJECT));
  const tome = tomeRow ? objectArt(ctx, tomeRow, tomeRow.Token, 'NU', true) : null;
  if (!tome) console.warn(`town: no leaderboard book (${tomeRow?.Token ?? BOARD_OBJECT} NU)`);
  const board = tome ? { sheet: add(tome) } : null;
  // The graves of Hardcore's fallen (HOR-3538), after it.
  const graves = extractGraves(readDt1, add);

  const npcs = extractNpcs(ctx, ds1.objects, at);
  const pages = atlas.write(ctx.out, 'town/camp', palette);
  const voices = extractVoices(ctx);
  const waypoint = extractWaypointPanel(ctx, palette);
  // After everything else, so the rest of the part is as it was: its own sheets and sounds, the manifest's last keys.
  const animals = extractAnimals(ctx, ds1.objects, at);
  const animalSounds = animals.length ? extractAnimalSounds(ctx, new Set(animals.map((a) => a.id))) : {};
  const questLog = extractQuestLog(ctx, palette);
  const questAlert = extractQuestAlert(ctx, palette);
  const ladder = extractLadder(ctx, palette);
  const manifest: TownManifest = {
    gap: PAD,
    file,
    width: room.width,
    height: room.height,
    pages,
    sheets,
    pieces,
    blocked: blocked.encode(),
    objects,
    npcs,
    voices,
    ...(waypoint && { waypoint }),
    ...(animals.length ? { animals, animalSounds } : {}),
    ...(questLog && { questLog }),
    ...(questAlert && { questAlert }),
    ...(board && { board }),
    ...(ladder && { ladder }),
    ...(graves.length && { graves }),
    ...(open.length && { yard: { cells: GRAVEYARD_CLUTTER.map(([cx, cy]) => [cx, cy] as [number, number]), open } }),
  };
  ctx.writeManifest('town', manifest);
  // Tristram's map (HOR-2032), the Search for Cain's side area, beside the camp's: its own manifest.
  extractTristram(ctx);
  console.log(
    `town: ${file} ${room.width}×${room.height}, ${pieces.length} pieces, ${objects.length} objects, ${npcs.length} NPCs, ${graves.length} gravestones, ${animals.length} animals, ${Object.keys(voices).length} voices, ${Object.keys(animalSounds).length} animal sounds; ${pages.length} pages`,
  );
}

/**
 * The Burial Grounds' headstones (GRAVES), each standing on its feet as the camp's walls stand on their cells, onto the
 * camp's sheets (`add`): their indices, in GRAVES's order. Those the install lacks are left out.
 */
function extractGraves(readDt1: (path: string) => Dt1Tile[], add: (art: NonNullable<ReturnType<typeof standingTile>>) => number): number[] {
  const tiles = readDt1(GRAVES.file);
  const out: number[] = [];
  for (const sub of GRAVES.subs) {
    // A slot's commonest variant, as a preset shows it (presets.ts presetRoom).
    const tile = tiles
      .filter((t) => t.orientation === GRAVES.orientation && t.mainIndex === GRAVES.main && t.subIndex === sub)
      .sort((a, b) => b.rarity - a.rarity)[0];
    const art = tile && standingTile(tile);
    if (art) out.push(add(art));
  }
  if (!out.length) console.warn(`town: no gravestones (${GRAVES.file})`);
  return out;
}

/**
 * The animals the DS1 places (ANIMALS, HOR-1295): its monster presets (type 1) whose monpreset.txt Act 1 Place is one of
 * them, at their subtiles' middles (`at`), in the DS1's order.
 */
export function placedAnimals(placed: readonly { type: number; id: number; x: number; y: number }[], places: readonly string[], at: (sx: number, sy: number) => { x: number; y: number }) {
  return placed.flatMap((o) => {
    const id = o.type === 1 ? places[o.id] : undefined;
    return id && Object.hasOwn(ANIMALS, id) ? [{ id, ...at(o.x, o.y) }] : [];
  });
}

/** The DS1's chickens and cows (placedAnimals), each look in its modes (ANIMALS) at Act I's palette and animdata.d2 rate. */
function extractAnimals(ctx: Context, placed: { type: number; id: number; x: number; y: number }[], at: (sx: number, sy: number) => { x: number; y: number }): AnimalSpot[] {
  const places = ctx
    .readTable('data\\global\\excel\\monpreset.txt')
    .filter((r) => r.Act === '1')
    .map((r) => r.Place);
  const spots = placedAnimals(placed, places, at);
  if (!spots.length) return [];
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  const animData = readAnimData(ctx.archives);
  const palette = ctx.palette(PALETTE);
  const looks = new Map<string, Omit<AnimalSpot, 'id' | 'x' | 'y'> | null>();
  const out: AnimalSpot[] = [];
  for (const { id, x, y } of spots) {
    if (!looks.has(id)) {
      const stats = monstats.find((r) => r.Id === id);
      const row = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
      const modes: Partial<Record<string, SheetInfo>> = {};
      if (stats && row) {
        const token = stats.Code;
        const variant = (component: string) => {
          if (column(row, component) !== '1') return null;
          const first = column(row, `${component}v`).replace(/"/g, '').split(',')[0];
          return first && first !== 'nil' ? first : null;
        };
        const { facing } = ANIMALS[id];
        for (const mode of ANIMALS[id].modes) {
          // Only the modes monstats2.txt gives it.
          if (column(row, `m${mode}`) !== '1') continue;
          const sheet = composite(ctx.archives, `data\\global\\monsters\\${token}`, token, mode, row.BaseW, variant);
          if (!sheet) continue;
          const record = animData.get(`${token}${mode}${row.BaseW}`.toUpperCase());
          // A mode it moves in walks at its Velocity: the walk, and the chicken's flap (S1mv).
          const moves = mode === 'WL' || column(row, `${mode}mv`) === '1';
          const velocity = moves ? Number(stats.Velocity) || 0 : 0;
          const drawn = facing === undefined ? sheet : oneDirection(sheet, facing);
          modes[mode] = { ...writeSheet(ctx.out, `town/${id}-${mode}.png`, drawn, palette), fps: animFps(record), ...(velocity && { velocity }) };
        }
      }
      if (!modes.NU) console.warn(`town: no ${id} NU`);
      looks.set(id, modes.NU ? { ...modes, NU: modes.NU } : null);
    }
    const look = looks.get(id);
    if (look) out.push({ id, x, y, ...look });
  }
  return out;
}

/** A sheet's frames facing `direction` alone (DCC order), for a unit that never turns. */
function oneDirection(sheet: Sheet, direction: number): Sheet {
  return {
    ...sheet,
    directions: 1,
    frames: [sheet.frames[direction]],
    ...(sheet.shadow && { shadow: [sheet.shadow[direction]] }),
    ...(sheet.rgba && { rgba: [sheet.rgba[direction]] }),
  };
}

/**
 * The animals' sounds (ANIMAL_SOUNDS): each one's monsounds.txt entry (by monstats.txt MonSound) and the rest of its
 * sounds.txt group, written under town/sounds as the people's voices are, at sounds.txt's volume.
 */
function extractAnimalSounds(ctx: Context, ids: ReadonlySet<string>) {
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monsounds = ctx.readTable('data\\global\\excel\\monsounds.txt');
  const sounds = ctx.readTable('data\\global\\excel\\sounds.txt');
  const byName = new Map(sounds.map((row, i) => [row.Sound, i]));
  const out: NonNullable<TownManifest['animalSounds']> = {};
  for (const [id, event] of Object.entries(ANIMAL_SOUNDS)) {
    if (!ids.has(id)) continue;
    const set = monstats.find((r) => r.Id === id)?.MonSound;
    const name = set ? monsounds.find((r) => r.Id === set)?.[event] : undefined;
    const sound = name ? writeSoundGroup(ctx, sounds, byName.get(name), 'town/sounds') : null;
    if (sound) out[`${id}.${event.toLowerCase()}`] = sound;
  }
  return out;
}

/** D2's waypoint panel (TownManifest waypoint), as tools/extract-ui.ts writes the store's: in Act I's palette. */
function extractWaypointPanel(ctx: Context, palette: Palette): TownManifest['waypoint'] | null {
  const dc6 = (name: string) => {
    const path = `data\\global\\ui\\MENU\\${name}.dc6`;
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data).frames[0] : null;
    });
  };
  const background = dc6('waygatebackground');
  const tabs = dc6('expwaygatetabs');
  const icons = dc6('waygateicons');
  if (!background || background.length < 4 || !tabs || tabs.length < 10 || !icons) {
    console.warn('town: no waypoint panel art');
    return null;
  }
  const save = (file: string, image: Image) => {
    writePng(join(ctx.out, 'town', file), image.width, image.height, image.rgba);
    return `town/${file}`;
  };
  const [topLeft, topRight, bottomLeft, bottomRight] = background;
  const panel = blank(topLeft.width + topRight.width, topLeft.height + bottomLeft.height);
  blit(panel, topLeft, 0, 0, palette);
  blit(panel, topRight, topLeft.width, 0, palette);
  blit(panel, bottomLeft, 0, topLeft.height, palette);
  blit(panel, bottomRight, bottomLeft.width, topLeft.height, palette);
  const frame = (f: Dc6Frame) => {
    const image = blank(f.width, f.height);
    blit(image, f, 0, 0, palette);
    return image;
  };
  return {
    background: save('waypoint.png', panel),
    tabs: [0, 1, 2, 3, 4].map((act) => [save(`waypoint-tab-${act}.png`, frame(tabs[act * 2])), save(`waypoint-tab-${act}-dark.png`, frame(tabs[act * 2 + 1]))]),
    icons: icons.map((f, i) => save(`waypoint-icon-${i}.png`, frame(f))),
  };
}

/**
 * D2's ladder screen (TownManifest ladder, HOR-2716): Battle.net's ladder window, its four quarters stitched, and its
 * Overall tab, both in Act I's palette as the camp's other panels.
 */
function extractLadder(ctx: Context, palette: Palette): TownManifest['ladder'] | null {
  const dc6 = (name: string) => {
    const path = `data\\global\\ui\\BIGMENU\\${name}.dc6`;
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data).frames[0] : null;
    });
  };
  const background = dc6('HardcoreLadderBckg');
  const tab = dc6('overalltab');
  if (!background || background.length < 4 || !tab || tab.length < 2) {
    console.warn('town: no ladder art');
    return null;
  }
  const save = (file: string, image: Image) => {
    writePng(join(ctx.out, 'town', file), image.width, image.height, image.rgba);
    return `town/${file}`;
  };
  const [topLeft, topRight, bottomLeft, bottomRight] = background;
  const panel = blank(topLeft.width + topRight.width, topLeft.height + bottomLeft.height);
  blit(panel, topLeft, 0, 0, palette);
  blit(panel, topRight, topLeft.width, 0, palette);
  blit(panel, bottomLeft, 0, topLeft.height, palette);
  blit(panel, bottomRight, bottomLeft.width, topLeft.height, palette);
  const frame = (f: Dc6Frame) => {
    const image = blank(f.width, f.height);
    blit(image, f, 0, 0, palette);
    return image;
  };
  // overalltab.dc6: shut first (the table's line along its foot), then open (none: it opens into the table).
  return { background: save('ladder.png', panel), tab: [save('ladder-tab-open.png', frame(tab[1])), save('ladder-tab.png', frame(tab[0]))] };
}

/** D2's Quest Log panel (TownManifest questLog), as the waypoint's: in Act I's palette. */
function extractQuestLog(ctx: Context, palette: Palette): TownManifest['questLog'] | null {
  const read = (name: string) => {
    const path = `data\\global\\ui\\MENU\\${name}.dc6`;
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data) : null;
    });
  };
  const background = read(QUEST_LOG.background)?.frames[0];
  const tabs = read(QUEST_LOG.tabs)?.frames[0];
  const sockets = read(QUEST_LOG.sockets)?.frames[0];
  if (!background || background.length < 4 || !tabs || tabs.length < 10 || !sockets) {
    console.warn('town: no Quest Log panel art');
    return null;
  }
  const save = (file: string, image: Image) => {
    writePng(join(ctx.out, 'town', file), image.width, image.height, image.rgba);
    return `town/${file}`;
  };
  const [topLeft, topRight, bottomLeft, bottomRight] = background;
  const panel = blank(topLeft.width + topRight.width, topLeft.height + bottomLeft.height);
  blit(panel, topLeft, 0, 0, palette);
  blit(panel, topRight, topLeft.width, 0, palette);
  blit(panel, bottomLeft, 0, topLeft.height, palette);
  blit(panel, bottomRight, bottomLeft.width, topLeft.height, palette);
  const frame = (f: Dc6Frame) => {
    const image = blank(f.width, f.height);
    blit(image, f, 0, 0, palette);
    return image;
  };
  const icons: Record<string, SheetInfo> = {};
  for (const name of QUEST_LOG.icons) {
    const dc6 = read(name);
    if (dc6) icons[name] = writeSheet(ctx.out, `town/quest-${name}.png`, dc6Sheet(dc6), palette);
    else console.warn(`town: no quest icon ${name}`);
  }
  return {
    background: save('quest.png', panel),
    tabs: [0, 1, 2, 3, 4].map((act) => [save(`quest-tab-${act}.png`, frame(tabs[act * 2])), save(`quest-tab-${act}-dark.png`, frame(tabs[act * 2 + 1]))]),
    icons,
    sockets: sockets.map((f, i) => save(`quest-socket-${i}.png`, frame(f))),
  };
}

/** D2's "!" over a quest giver (TownManifest questAlert), from overlay.txt's npcalert, in Act I's palette. */
function extractQuestAlert(ctx: Context, palette: Palette): QuestAlertArt | null {
  const row = ctx.readTable('data\\global\\excel\\overlay.txt').find((r) => r.overlay === QUEST_ALERT.overlay);
  const data = row?.Filename && ctx.archives.read(`data\\global\\overlays\\${row.Filename}.dcc`);
  if (!row || !data) {
    console.warn(`town: no quest alert (${QUEST_ALERT.overlay})`);
    return null;
  }
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt').find((r) => r.Id === QUEST_ALERT.height);
  const looks = monstats && ctx.readTable('data\\global\\excel\\monstats2.txt').find((r) => r.Id === monstats.MonStatsEx);
  // OverlayHeight picks one of the row's Height1-4 (0: none).
  const height = Number(looks && row[`Height${looks.OverlayHeight}`]) || 0;
  // One that doesn't decode is left out, as one the install lacks (HOR-2747).
  const sheet = decodedOrSkip(`data\\global\\overlays\\${row.Filename}.dcc`, () => dccSheet(decodeDcc(data)));
  if (!sheet) return null;
  return {
    ...writeSheet(ctx.out, `town/${QUEST_ALERT.overlay}.png`, sheet, palette),
    fps: (OVERLAY_FPS * (Number(row.AnimRate) || 16)) / 16,
    wait: (Number(row.LoopWaitTime) || 0) / 1000,
    blend: row.Trans && row.Trans !== '0' ? 'add' : 'normal',
    x: Number(row.Xoffset) || 0,
    y: (Number(row.Yoffset) || 0) + height,
  };
}

interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function blank(width: number, height: number): Image {
  return { width, height, rgba: new Uint8Array(width * height * 4) };
}

/** A DC6 frame's pixels onto `image` at (x, y), its top-left corner. */
function blit(image: Image, frame: Dc6Frame, x: number, y: number, palette: Palette) {
  for (let j = 0; j < frame.pixels.length; j++) {
    const index = frame.pixels[j];
    if (!index) continue;
    const px = x + (j % frame.width);
    const py = y + Math.floor(j / frame.width);
    if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
    image.rgba.set(palette[index], (py * image.width + px) * 4);
  }
}

/** The people's voices (VOICES), each entry's group written under town/voices as extract-audio.ts writes a sound. */
function extractVoices(ctx: Context) {
  const sounds = ctx.readTable('data\\global\\excel\\sounds.txt');
  const byName = new Map(sounds.map((row, i) => [row.Sound, i]));
  const out: NonNullable<TownManifest['voices']> = {};
  for (const [key, name] of Object.entries(VOICES)) {
    const sound = writeSoundGroup(ctx, sounds, byName.get(name), 'town/voices');
    if (sound) out[key] = sound;
  }
  return out;
}

/**
 * sounds.txt's row `at` and the rest of its group (Group Size, the none.wav placeholders left out), each file the
 * install has written under `folder` as extract-audio.ts writes a sound; null with none.
 */
export function writeSoundGroup(ctx: Context, sounds: Record<string, string>[], at: number | undefined, folder: string) {
  if (at === undefined) return null;
  const size = Math.max(1, Number(sounds[at]['Group Size']) || 1);
  const rows = sounds.slice(at, at + size).filter((row) => row.FileName && row.FileName !== 'none.wav');
  const variants: { file: string }[] = [];
  for (const row of rows) {
    // D2R's are FLAC, decoded as they're read: one that doesn't decode is left out (HOR-3089).
    const data = decodedOrSkip(row.FileName, () => SOUND_ROOTS.map((root) => ctx.archives.read(root + row.FileName)).find(Boolean));
    if (!data) continue;
    try {
      const base = `${folder}/${row.FileName.toLowerCase().replace(/\\/g, '/').replace(/\.wav$/, '')}`;
      mkdirSync(dirname(join(ctx.out, base)), { recursive: true });
      variants.push({ file: `${base}.${writeAudio(decodeWav(data), join(ctx.out, base), 'sound')}` });
    } catch (e) {
      console.warn(`town: skip ${row.FileName}: ${(e as Error).message}`);
    }
  }
  // sounds.txt volume is 0–255; a group shares its first entry's.
  return variants.length ? { volume: Number(rows[0].Volume) / 255, variants } : null;
}

/** The NPCs the DS1 places (NPCS), each in her NU at her act's palette and animdata.d2 rate. */
function extractNpcs(ctx: Context, placed: { type: number; id: number; x: number; y: number }[], at: (sx: number, sy: number) => { x: number; y: number }) {
  const places = ctx
    .readTable('data\\global\\excel\\monpreset.txt')
    .filter((r) => r.Act === '1')
    .map((r) => r.Place);
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  const strings = readStrings(ctx.archives);
  const animData = readAnimData(ctx.archives);
  const sheets = new Map<string, SheetInfo | null>();
  const out: TownManifest['npcs'] = [];
  for (const o of placed) {
    const id = o.type === 1 ? places[o.id] : undefined;
    if (!id || !NPCS.includes(id)) continue;
    const stats = monstats.find((r) => r.Id === id);
    const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
    if (!stats || !looks) {
      console.warn(`town: no ${id} in monstats`);
      continue;
    }
    if (!sheets.has(id)) {
      const token = stats.Code;
      const variant = (component: string) => {
        if (column(looks, component) !== '1') return null;
        const first = column(looks, `${component}v`).replace(/"/g, '').split(',')[0];
        return first && first !== 'nil' ? first : null;
      };
      const sheet = composite(ctx.archives, `data\\global\\monsters\\${token}`, token, 'NU', looks.BaseW, variant);
      if (!sheet) console.warn(`town: no ${id} NU (${token})`);
      const record = animData.get(`${token}NU${looks.BaseW}`.toUpperCase());
      sheets.set(id, sheet && { ...writeSheet(ctx.out, `town/${id}-NU.png`, sheet, ctx.palette(PALETTE)), fps: animFps(record) });
    }
    const NU = sheets.get(id);
    // The rogues on guard are D2's "Dummy": no name over them.
    const name = stats.NameStr === 'Dummy' ? '' : (strings.get(stats.NameStr) ?? stats.NameStr);
    if (NU) out.push({ id, name, ...at(o.x, o.y), NU });
  }
  return out;
}

/**
 * The subtiles a DS1's tiles block walking on (their DT1 subtile flags), editor-only tiles among them; with `skip`, but
 * the walls of the cells it names (their floors still count).
 */
export function blockedSubtiles(ds1: ReturnType<typeof decodeDs1>, readDt1: (file: string) => Dt1Tile[], skip?: (cx: number, cy: number) => boolean) {
  const bySlot = new Map<string, Dt1Tile>();
  for (const file of ds1.files) {
    for (const tile of readDt1(file)) {
      const key = `${tile.orientation}/${tile.mainIndex}/${tile.subIndex}`;
      const best = bySlot.get(key);
      if (!best || tile.rarity > best.rarity) bySlot.set(key, tile);
    }
  }
  const grid = new Subtiles(ds1.width * 5, ds1.height * 5);
  const mark = (cx: number, cy: number, tile: Dt1Tile | undefined) => {
    if (!tile) return;
    // D2 keeps a tile's 25 flags from its bottom row up (OpenDiablo2's subtile lookup): flag (4 - y) * 5 + x.
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (tile.subtileFlags[(4 - y) * 5 + x] & BLOCK_WALK) grid.set(cx * 5 + x, cy * 5 + y);
  };
  const tileFor = (orientation: number, c: Ds1Cell) => bySlot.get(`${orientation}/${c.main}/${c.sub}`);
  for (let cy = 0; cy < ds1.height; cy++) {
    for (let cx = 0; cx < ds1.width; cx++) {
      const i = cy * ds1.width + cx;
      for (const layer of ds1.floors) if (layer[i]) mark(cx, cy, tileFor(FLOOR, layer[i]!));
      if (skip?.(cx, cy)) continue;
      for (const layer of ds1.walls) {
        const c = layer[i];
        if (!c || SPECIAL.has(c.orientation) || c.orientation === SHADOW) continue;
        mark(cx, cy, tileFor(c.orientation, c));
        if (c.orientation === 3) mark(cx, cy, tileFor(4, c));
      }
    }
  }
  return grid;
}

/** A grid of subtiles, each blocked or not. */
class Subtiles {
  readonly width: number;
  readonly height: number;
  private bits: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.bits = new Uint8Array(Math.ceil((width * height) / 8));
  }

  set(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = y * this.width + x;
    this.bits[i >> 3] |= 1 << (i & 7);
  }

  has(i: number) {
    return (this.bits[i >> 3] & (1 << (i & 7))) !== 0;
  }

  /** The blocked subtiles' indices (y * width + x), in order. */
  indices() {
    const out: number[] = [];
    for (let i = 0; i < this.width * this.height; i++) if (this.has(i)) out.push(i);
    return out;
  }

  encode() {
    return Buffer.from(this.bits).toString('base64');
  }
}
