import { SimMath } from './simMath.ts';
import { Assets, Rectangle, Sprite, Texture } from 'pixi.js';
import { play, type AudioManifest } from './audio.ts';
import type { Landmark, LaidRoom } from './automap.ts';
import { Critters, type CritterLook } from './critters.ts';
import { Wells, type WellArt } from './wells.ts';
import { GROUND_Z } from './config.ts';
import type { AreaLights, PlacedLight } from './lighting.ts';
import { spawnEnemy } from './enemies.ts';
import { schedule } from './effects.ts';
import { BLEND_BAND, borderDistance, loadPage, unloadPages, type Border } from './ground.ts';
import type { MissileAnim } from './missiles.ts';
import { knowPortalSheets } from './portal.ts';
import { onRoom, PLOT as PLOT_TILES, plotsIn, siteOf, toTile, toWorld, type RoomPlan } from './presets.ts';
import { CELL as STAMP_CELL, cellMeets, cellOf, cellsIn, stampsIn, type StampPlan } from './stamps.ts';
import { liftedRoofs } from './roofs.ts';
import { coversHero, seeStep } from './seeThrough.ts';
import { Shrines, type ShrineArt, type ShrineTypes } from './shrines.ts';
import type { Enemy, World } from './types.ts';
import { d2Url } from './d2url.ts';
import { isDrawless } from './drawless.ts';

/**
 * D2 scenery (public/d2/scenery.json, from tools/extract-scenery.ts): each area's trees, rocks, graves and the like
 * scattered around the player from a hash of the world cell, so the land stays put as you walk (terrain.ts says which
 * set each area has); in the areas D2 lays lvlsub.txt's stamps in (HOR-4917, stamps.ts), its puddles, tree stands,
 * stones and dunes instead of the scattered tiles, with only D2's objects scattered; each act's braziers and torches,
 * its shrines (shrines.ts), and barrels and urns to kick open on the way. D2's braziers and torches can't be attacked
 * or clicked (objects.txt IsAttackable0 and Selectable0 off): they only burn. What breaks for loot is D2's own breakables, the barrels and urns (HOR-688), and the scattered pieces D2 opens
 * for loot (HOR-1117): its caskets, corpses, stashes, logs, jars, baskets and the like, kicked open as barrels are
 * (updateContainers). The rest of the scenery is only scenery.
 *
 * A set's art loads as its area comes up and goes once it's behind (HOR-146). Moving on to the next area either cuts
 * (between acts) or blends: as Game's Border closes in on the hero (HOR-163), the cells it passes trade their pieces for
 * the next area's, the old fading out as the new fade in.
 */

// Scenery cells: each holds at most one piece (or one little cluster), placed from its hash.
// Seconds of game time before art that's been left behind is freed: longer than any remains take to fade.
const UNLOAD_DELAY = 6;
const CELL = 160;
// How far past the screen edges cells are laid out: wide props reach sideways, tall ones reach up from below.
const MARGIN_X = 360;
const MARGIN_TOP = 160;
const MARGIN_BOTTOM = 480;
// Light-source cells: a brazier or torch in some of them. Breakable cells, a barrel or an urn in some, are the same size
// and as many, with a seed of their own.
const LIGHT_CELL = 720;
const LIGHT_CHANCE = 0.35;
// Lights and breakables appear this far past the screen edge and go past LIGHT_DROP.
const LIGHT_SPAWN = 120;
const LIGHT_DROP = 280;
// Floor room a light needs from standing scenery.
const LIGHT_ROOM = 40;
// The lights' cells' own seed, beside the breakables' (which keep the one the lights had when they broke, HOR-688).
const LIGHT_SEED = 7919;
// Groves and clearings: density swings with a coarse noise over this many cells.
const NOISE_SCALE = 5;
// Clumps of like scenery, CLUMP cells square; this share of a clump's cells take its kind.
const CLUMP = 3;
const CLUMPING = 0.6;
// Blocking scenery stays this far from where the run starts.
const START_CLEARING = 320;
// Seconds a piece takes to fade in or out as a blend between areas passes over it.
const SWAP_FADE = 0.6;
// Monsters that bump into a blocking prop slide around it at this share of their speed.
const SLIDE = 0.9;
// D2's floor is isometric: a circle on the ground is twice as wide as it is tall on screen.
const FLOOR_Y = 2;
/**
 * reachableSpot (HOR-858): a spot with a prop this near (past its footprint and the body) may be walled in; she's looked
 * for a way to it in steps this long on the floor, going round as far as this farther from it than she is (round a clump
 * of rocks), at most this many steps.
 */
const REACH_POCKET = 40;
const REACH_STEP = 6;
const REACH_AROUND = 240;
const REACH_CELLS = 6_000;
/** The most newly laid blocking pieces kept for takeLaidBlocks: far more than a whole laid window holds. */
const MAX_LAID_BLOCKS = 2_000;
const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
// Flying monsters go over everything.
const FLIERS = new Set<Enemy['kind']>(['bloodHawk']);
/**
 * Who the blocking props hold and slide round (collide) and who walks round them (aroundProps): not the dead, the
 * breakables, the act bosses (who shove through), a swarm on its heading, one backing off out of sight (its look being
 * let go: walking straight away, one behind a prop would slide back into it and stay in view, its art in memory, for the
 * rest of the act), nor a flier.
 */
const heldByProps = (e: Enemy) => !(e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || e.heading || e.retiring || FLIERS.has(e.kind));
/**
 * aroundProps (HOR-8154): a monster looks this far (on the floor) along its way for a prop in it, and keeps this much
 * more than its body clear of one as it goes round.
 */
const DETOUR_LOOK = 160;
const DETOUR_MARGIN = 4;
/** Short of her by its radius and this much (on the floor), it's in her reach and stops looking ahead (aroundProps). */
const DETOUR_REACH = 24;
/** The widest it turns from its way to go round (aroundProps): 135°, past which the props all but ring it. */
const DETOUR_MOST = Math.PI * 0.75;
/** How far round it looks for the props joined to the one in its way (aroundProps). */
const DETOUR_GROUP = DETOUR_LOOK * 3;

type Mode = 'NU' | 'OP' | 'ON';

interface PropSheet {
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
  light?: { radius: number; color: number };
  glow?: PropSheet;
  /**
   * A container D2 opens (tools/extract-scenery.ts opensInD2, HOR-1117): objects.txt's OperateFn, and its opening; and
   * the critters it lets loose as that ends (HOR-4957), by monstats.txt Id.
   */
  opens?: { fn: number; sheet: PropSheet; critters?: string };
  /** The sound it loops as it stands (tools/scenery-sounds.ts OBJECT_LOOPS, HOR-4948): an audio.json key. */
  loop?: string;
}

interface MissileSheet {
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
  /** The red portal's light (HOR-132); the shrines' effects have none. */
  light?: { radius: number; color: number };
}

interface Manifest {
  gap: number;
  /** Tile sets and preset rooms the player's MPQs held damaged, left out by the extraction (HOR-2702). */
  skipped?: string[];
  /** Each act's lights and shrines, and the critters its containers let loose (HOR-4957), absent from older extractions. */
  acts: Record<string, { pages: string[]; lights: PropSheet[]; shrines: Record<Mode, PropSheet>[]; critters?: Record<string, CritterLook> }>;
  sets: Record<
    string,
    {
      act: number;
      pages: string[];
      density: number;
      kinds: { name: string; weight: number; block: number; flat: boolean; cluster?: Cluster; props: PropSheet[] }[];
      presets?: { chance: number; rooms: RoomDef[] };
      stamps?: StampsDef;
      /** Its chests (HOR-4958): each one's look, and the chance an 8×8-tile room has it. Walked through, as most scenery. */
      chests?: { prop: PropSheet; chance: number }[];
      /** Its well (HOR-4959): its looks full, half and dry, its floor circle, and the chance an 8×8-tile room has one. */
      well?: { modes: Record<Mode, PropSheet>; block: number; chance: number };
    }
  >;
  shrineTypes: ShrineTypes;
  /** levels.txt's light by act and area (HOR-4915, lighting.ts areaAmbient); absent from an extraction before it. */
  areaLights?: AreaLights;
  missiles: Record<string, MissileSheet>;
  /** The shrines' and lights' sounds, from an extraction before HOR-310's: audio.json has them now. */
  sounds?: AudioManifest['sounds'];
  /**
   * The Search for Cain's objects (HOR-1632: the Cairn Stones, the Gibbet, the Tree of Inifuss and the cain portal), by
   * name and D2 mode, on pages of their own. Missing from an extraction before it.
   */
  quest?: {
    pages: string[];
    objects: Record<string, Record<string, PropSheet>>;
    /** The Cairn Stones' room (HOR-4956), from the middle of its five lighting stones; missing from an extraction before it. */
    room?: { pieces: { layer: RoomLayer; x: number; y: number; prop: PropSheet }[]; stones: { x: number; y: number }[] };
  };
}

/** The Search for Cain's objects as art (questArt), by name and D2 mode (NU, OP, ON, S1...). */
export type QuestArt = Record<string, Partial<Record<string, PropArt>>>;

/**
 * D2's Cairn Stones room (HOR-4956, Scenery.questRoom): its floor and walls, and where its six stones stand (cairnStone1-6),
 * all from the middle of the five that light.
 */
export interface QuestRoom {
  pieces: { layer: RoomLayer; x: number; y: number; prop: PropArt }[];
  stones: { x: number; y: number }[];
}

type RoomLayer = 'floor' | 'shadow' | 'wall' | 'roof';

/** A preset room as the manifest has it: its size in cells, how often it's chosen, its own pages and its pieces. */
interface RoomDef {
  /** Its DS1, under data\global\tiles: the automap's cels for it are by this (automapD2.ts, HOR-357). */
  file?: string;
  width: number;
  height: number;
  weight: number;
  pages: string[];
  pieces: { layer: RoomLayer; x: number; y: number; prop: PropSheet }[];
  /** Its objects (HOR-4956: fires, torches, chests, the swinging heads), absent from an extraction before them. */
  objects?: { x: number; y: number; prop: PropSheet; block: number; flat: boolean }[];
  /** Its objects' lights, each or past four as one, in objects.txt's Lit (twice D2's radius) as a PropSheet's. */
  lights?: { x: number; y: number; radius: number; color: number }[];
}

/** A set's lvlsub.txt stamps as the manifest has them (tools/extract-scenery.ts StampsSheet): rows, stamps, pieces. */
interface StampsDef {
  lane: boolean;
  rows: {
    chance: number;
    trials: number;
    max: number;
    stamps: {
      width: number;
      height: number;
      covers: number[];
      takes: number[];
      blocks: { cell: number; radius: number }[];
      pieces: { layer: RoomLayer; x: number; y: number; prop: PropSheet }[];
    }[];
  }[];
}

/** A stamp's piece: where it lies from the stamp's first cell, on which layer, and the floor circle it blocks, if any. */
interface StampPiece extends RoomPiece {
  block: number;
}

/** A set's stamps, ready to lay: where they go (stamps.ts), their pieces, and each cell's laid out once. */
interface StampArt {
  plan: StampPlan;
  /** By row, by stamp: its pieces. */
  pieces: StampPiece[][][];
  /** Each stamp cell's placements, by cellKey, once worked out (bounded: STAMP_CACHE). */
  cells: Map<number, Placement[]>;
}

/**
 * A room's art, which loads as one comes near (its pages are its own, a few hundred KB to a few MB) and goes once
 * none is in view.
 */
interface RoomArt {
  def: RoomDef;
  pieces: RoomPiece[] | null;
  /** Its objects (HOR-4956), sliced with its pieces. */
  objects?: RoomObject[];
  textures: Texture[];
  loading: Promise<void> | null;
  /** Let go of (its set went, or none was near): what's still loading is freed as it lands. */
  dropped: boolean;
  /** When a plot last held it (world time). */
  used: number;
}

/** A preset room's piece: where it lies from the room's first cell, and on which layer. */
interface RoomPiece {
  layer: RoomLayer;
  x: number;
  y: number;
  prop: PropArt;
}

/** A preset room's object (HOR-4956): where it stands from the room's first cell, and how it blocks and lies. */
interface RoomObject {
  x: number;
  y: number;
  prop: PropArt;
  kind: KindArt;
}

interface Cluster {
  count: [number, number];
  radius: number;
  centre?: boolean;
}

/** One D2 animation ready to draw: its frames anchored at the prop's feet, plus its additive glow. */
export interface PropArt {
  frames: Texture[];
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  fps: number;
  glow: PropArt | null;
  /** The light it gives off (HOR-4915): objects.txt's for its mode, as D2 lights it (half Lit, in subtiles), and colour. */
  light: { radius: number; color: number } | null;
  /** A container D2 opens for loot (HOR-1117): objects.txt's OperateFn, the opening it plays once, its critters (HOR-4957). */
  opens?: { fn: number; art: PropArt; critters?: string };
  /** The sound it loops as it stands (HOR-4948, worldSounds.ts): a fire's crackle, flies. */
  loop?: string;
}

interface KindArt {
  name: string;
  block: number;
  flat: boolean;
  cluster: Cluster | null;
  props: PropArt[];
}

/** An act's lights and shrines. */
interface ActArt {
  lights: PropArt[];
  shrines: ShrineArt[];
  textures: Texture[];
}

/** An area's scattered scenery. */
interface SetArt {
  /** Its name in the manifest (terrain.ts's `scenery`). */
  name: string;
  /** Its own hash salt, so the next area doesn't put its pieces in the very same cells. */
  seed: number;
  density: number;
  kinds: KindArt[];
  /** Running total of the kinds' weights, ending at 1. */
  cumulative: number[];
  /** Its preset rooms (presets.ts), and where they lie; null with none. */
  plan: RoomPlan | null;
  rooms: RoomArt[];
  /** Its lvlsub.txt stamps (HOR-4917), on its own pages; null with none (an extraction before them too). */
  stamps: StampArt | null;
  /**
   * Its chests (HOR-4958): the chance a scenery cell holds one (D2's a room, spread over a room's cells), and which, by
   * running total of their shares. Null with none.
   */
  chests: { chance: number; cumulative: number[]; props: PropArt[] } | null;
  /** Its well (HOR-4959), null where its level lays none. */
  well: WellArt | null;
  textures: Texture[];
}

/** What the scenery manifest brings; acts' and sets' atlas pages load when they come up. */
export interface SceneryAssets {
  manifest: Manifest;
  /** Shrine and light sounds an older scenery.json brings for audio.json's sounds (audio.ts addScenerySounds). */
  sounds: AudioManifest['sounds'];
  /** Art of acts already loaded or loading, by act number (1-5). */
  acts: Map<number, Promise<ActArt | null>>;
  /** Art of sets already loaded or loading, by name; `ready` holds what's landed. */
  sets: Map<string, Promise<SetArt | null>>;
  ready: Map<string, SetArt | null>;
  /**
   * A lockstep run's (HOR-7086, monsterBank.ts lockstep): an act's, a set's and a room's numbers come from the manifest at
   * once, their pictures after, so where the field's obstacles, rooms, shrines and wells lie never waits on a load. Else
   * they come with their pictures, as before.
   */
  lockstep: boolean;
  /** The acts' art built at once in a lockstep run, by act number. */
  actsNow: Map<number, ActArt | null>;
  /** Called as pictures land under numbers laid before them: the sprites already drawn take them. */
  onPictures?: () => void;
}

/** Loads public/d2/scenery.json and the starting act's and area's art, or null if it hasn't been extracted. */
export async function loadScenery(url: string, firstAct: number, firstSet: string | null): Promise<SceneryAssets | null> {
  let manifest: Manifest;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    manifest = await response.json();
  } catch {
    return null;
  }
  if (!manifest.sets) return null;
  // The red portal's numbers, read at once in a lockstep run whatever its picture does (portal.ts, HOR-8157).
  knowPortalSheets(manifest.missiles ?? {});
  const assets: SceneryAssets = { manifest, sounds: manifest.sounds ?? {}, acts: new Map(), sets: new Map(), ready: new Map(), lockstep: false, actsNow: new Map() };
  await Promise.all([loadAct(assets, firstAct), firstSet && loadSet(assets, firstSet)]);
  return assets;
}

/**
 * The shrine effects, state overlays and the portals (red and blue), in missiles.json's form, into world.art.missiles. Nothing in a
 * run's first frame draws them, so they load after its opening (assets.ts). A missile the class has put there already
 * (the Sorceress's own Fire Ball) stays.
 */
export function loadSceneryMissiles(assets: SceneryAssets, out: Record<string, MissileAnim>) {
  return loadMissileSheets(assets.manifest.missiles ?? {}, out);
}

function loadAct(assets: SceneryAssets, act: number) {
  let loading = assets.acts.get(act);
  // A lockstep run takes the act's numbers whatever an earlier load did (HOR-8181): the page loads Act I's as it boots,
  // outside lockstep, waiting on their pictures, and one that never came left none, where the replay's page had them.
  if (loading && assets.lockstep && !assets.actsNow?.get(act)) loading = undefined;
  if (!loading) {
    if (assets.lockstep) {
      // Its numbers now, its pictures as they land (SceneryAssets.lockstep).
      const built = buildAct(assets.manifest, act);
      (assets.actsNow ??= new Map()).set(act, built?.art ?? null);
      void built?.ready.then(() => assets.onPictures?.(), () => undefined);
      loading = Promise.resolve(built?.art ?? null);
    } else {
      loading = readAct(assets.manifest, act).catch(() => null);
      // Never over what a lockstep run built meanwhile (above).
      void loading.then((art) => {
        const now = (assets.actsNow ??= new Map());
        if (!now.get(act)) now.set(act, art);
      });
    }
    assets.acts.set(act, loading);
  }
  return loading;
}

function loadSet(assets: SceneryAssets, name: string) {
  let loading = assets.sets.get(name);
  // A lockstep run takes the set's numbers whatever an earlier load did (HOR-8181): the page loads its first area's set
  // as it boots, outside lockstep, waiting on its pictures; one that never came left it null (or one still coming left
  // it out), and the run laid the area with no scenery, where the replay's page, which had every picture, laid it all.
  if (loading && assets.lockstep && !assets.ready.get(name)) loading = undefined;
  if (!loading && assets.lockstep) {
    // Its numbers now, its pictures as they land (SceneryAssets.lockstep).
    const built = buildSet(assets.manifest, name);
    const set = built?.set ?? null;
    loading = Promise.resolve(set);
    assets.sets.set(name, loading);
    assets.ready.set(name, set);
    void built?.ready.then(() => assets.onPictures?.(), () => undefined);
    return loading;
  }
  if (!loading) {
    const promise = readSet(assets.manifest, name).catch(() => null);
    loading = promise.then((set) => {
      // Unless it was let go while loading (Scenery.unloadSet frees it then).
      if (assets.sets.get(name) === loading) assets.ready.set(name, set);
      return set;
    });
    assets.sets.set(name, loading);
  }
  return loading;
}

/**
 * Atlas pages' sheets as props, keeping every texture made so it can be freed. A prop's numbers (its size, anchor,
 * frame count, light, opening) are the manifest's and come at once; its frames are empty till the pages land (`ready`),
 * then sliced in place. Awaiting `ready` before using any prop gives both at once, as the scenery always had them.
 */
function sheets(manifest: Manifest, files: string[]) {
  const textures: Texture[] = [];
  const cuts: [Texture[], PropSheet][] = [];
  let pages: Awaited<ReturnType<typeof loadPage>>[] | null = null;
  const cut = (frames: Texture[], sheet: PropSheet) => {
    const { frameWidth: w, frameHeight: h, columns } = sheet;
    for (let f = 0; f < frames.length; f++) {
      const frame = new Rectangle(sheet.x + (f % columns) * (w + manifest.gap), sheet.y + Math.floor(f / columns) * (h + manifest.gap), w, h);
      const texture = new Texture({ source: pages![sheet.page].source, frame });
      textures.push(texture);
      frames[f] = texture;
    }
  };
  const ready = Promise.all(files.map((file) => loadPage(d2Url(file)))).then((loaded) => {
    pages = loaded;
    for (const [frames, sheet] of cuts) cut(frames, sheet);
  });
  const art = (sheet: PropSheet): PropArt => {
    const { frameWidth: w, frameHeight: h } = sheet;
    const frames: Texture[] = Array.from({ length: sheet.frames }, () => Texture.EMPTY);
    if (pages) cut(frames, sheet);
    else cuts.push([frames, sheet]);
    return {
      frames,
      anchorX: sheet.originX / w,
      anchorY: sheet.originY / h,
      width: w,
      height: h,
      fps: sheet.fps,
      glow: sheet.glow ? art(sheet.glow) : null,
      // objects.txt's Lit is twice the radius D2 lights the floor to (HOR-4915).
      light: sheet.light ? { radius: sheet.light.radius / 2, color: sheet.light.color } : null,
      ...(sheet.opens && { opens: { fn: sheet.opens.fn, art: art(sheet.opens.sheet), ...(sheet.opens.critters && { critters: sheet.opens.critters }) } }),
      ...(sheet.loop && { loop: sheet.loop }),
    };
  };
  // A page that won't load leaves its frames empty where nothing awaits them (a lockstep run's numbers stand).
  ready.catch(() => undefined);
  return { art, textures, ready };
}

/** An act's lights and shrines from the manifest, their pictures as `ready` lands (sheets). */
function buildAct(manifest: Manifest, act: number): { art: ActArt; ready: Promise<void> } | null {
  const def = manifest.acts[act];
  if (!def) return null;
  const { art, textures, ready } = sheets(manifest, def.pages);
  return {
    art: {
      lights: def.lights.map(art),
      shrines: def.shrines.map((s) => ({ NU: art(s.NU), OP: art(s.OP), ON: art(s.ON) })),
      textures,
    },
    ready,
  };
}

async function readAct(manifest: Manifest, act: number): Promise<ActArt | null> {
  const built = buildAct(manifest, act);
  if (!built) return null;
  await built.ready;
  return built.art;
}

async function readSet(manifest: Manifest, name: string): Promise<SetArt | null> {
  const built = buildSet(manifest, name);
  if (!built) return null;
  await built.ready;
  return built.set;
}

/** An area's set from the manifest, its pictures as `ready` lands (sheets). */
function buildSet(manifest: Manifest, name: string): { set: SetArt; ready: Promise<void> } | null {
  const def = manifest.sets[name];
  if (!def) return null;
  const { art, textures, ready } = sheets(manifest, def.pages);
  const kinds = def.kinds.filter((k) => k.props.length > 0);
  const total = kinds.reduce((sum, k) => sum + k.weight, 0);
  let running = 0;
  const seed = setSeed(name);
  const set: SetArt = {
    name,
    seed,
    plan: roomPlanOf(def, seed),
    rooms: def.presets?.rooms.map((room) => ({ def: room, pieces: null, objects: [], textures: [], loading: null, dropped: false, used: 0 })) ?? [],
    stamps: def.stamps?.rows.length ? stampArt(def.stamps, seed, art) : null,
    chests: chestArt(def.chests ?? [], art),
    well: def.well ? { modes: { NU: art(def.well.modes.NU), OP: art(def.well.modes.OP), ON: art(def.well.modes.ON) }, block: def.well.block, chance: def.well.chance } : null,
    density: kinds.length ? def.density : 0,
    kinds: kinds.map((k) => ({ name: k.name, block: k.block, flat: k.flat, cluster: k.cluster ?? null, props: k.props.map(art) })),
    cumulative: kinds.map((k) => (running += k.weight / total)),
    textures,
  };
  return { set, ready };
}

/** A set's hash salt, from its name. */
function setSeed(name: string) {
  let seed = 0;
  for (const c of name) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
  return seed;
}

/** Where a set's preset rooms lie (presets.ts), or null if it has none. */
function roomPlanOf(def: Manifest['sets'][string], seed: number): RoomPlan | null {
  const presets = def.presets?.rooms.length ? def.presets : null;
  return presets && { chance: presets.chance, seed: seed ^ 0x5bd1e995, rooms: presets.rooms };
}

/** A set's chests from the manifest (SetArt chests): D2's chance a room, over the scenery cells a room covers. */
function chestArt(chests: { prop: PropSheet; chance: number }[], art: (sheet: PropSheet) => PropArt): SetArt['chests'] {
  const total = chests.reduce((n, c) => n + c.chance, 0);
  if (total <= 0) return null;
  let running = 0;
  return {
    chance: total / ROOM_CELLS,
    cumulative: chests.map((c) => (running += c.chance / total)),
    props: chests.map((c) => art(c.prop)),
  };
}

/** A set's stamps from the manifest, their pieces sliced from the set's pages (each sheet once). */
function stampArt(def: StampsDef, seed: number, art: (sheet: PropSheet) => PropArt): StampArt {
  const sliced = new Map<string, PropArt>();
  const shared = (sheet: PropSheet) => {
    const key = `${sheet.page}:${sheet.x}:${sheet.y}`;
    let prop = sliced.get(key);
    if (!prop) sliced.set(key, (prop = art(sheet)));
    return prop;
  };
  return {
    plan: {
      seed: seed ^ 0x2c1b3c6d,
      lane: def.lane,
      rows: def.rows.map((row) => ({
        chance: row.chance,
        trials: row.trials,
        max: row.max,
        stamps: row.stamps.map((s) => ({ width: s.width, height: s.height, covers: s.covers, takes: s.takes, blocks: s.blocks.map((b) => b.cell) })),
      })),
    },
    pieces: def.rows.map((row) =>
      row.stamps.map((stamp) => {
        // A blocking cell's circle goes with the first of its walls (a cell may stand two, one over the other).
        const blocks = new Map(stamp.blocks.map((b) => [b.cell, b.radius]));
        return stamp.pieces.map((p) => {
          // The piece's cell, back from its centre ((x - y) * 80, (x + y) * 40 from the first cell's).
          const cell = Math.round((p.y / 40 - p.x / 80) / 2) * stamp.width + Math.round((p.x / 80 + p.y / 40) / 2);
          const block = p.layer === 'wall' ? (blocks.get(cell) ?? 0) : 0;
          if (block) blocks.delete(cell);
          return { layer: p.layer, x: p.x, y: p.y, prop: shared(p.prop), block };
        });
      }),
    ),
    cells: new Map(),
  };
}

/** Frees a room's art (its pieces must be off the field: ROOM_KEEP is longer than any fade). */
function freeRoom(room: RoomArt) {
  if (!room.pieces) return;
  const textures = room.textures;
  room.pieces = null;
  room.objects = [];
  room.textures = [];
  room.loading = null;
  void unloadPages(
    room.def.pages.map((file) => d2Url(file)),
    Promise.resolve().then(() => destroyTextures({ textures })),
  );
}

/** Loads a room's pages and slices its pieces (the manifest repeats a sheet for each piece drawn alike: once each). */
async function readRoom(manifest: Manifest, room: RoomArt) {
  const built = buildRoom(manifest);
  await built(room, true);
}

/**
 * A room's pieces and objects from the manifest (each sheet once), into `room`: at once without `wait` (a lockstep
 * run), their pictures as they land; with it, only once they have. Resolves as the pictures land.
 */
function buildRoom(manifest: Manifest) {
  return async (room: RoomArt, wait: boolean) => {
    const { art, textures, ready } = sheets(manifest, room.def.pages);
    if (wait) await ready;
    fillRoom(room, art, textures);
    if (!wait) await ready;
  };
}

function fillRoom(room: RoomArt, art: (sheet: PropSheet) => PropArt, textures: Texture[]) {
  const sliced = new Map<string, PropArt>();
  const shared = (sheet: PropSheet) => {
    const key = `${sheet.page}:${sheet.x}:${sheet.y}`;
    let prop = sliced.get(key);
    if (!prop) sliced.set(key, (prop = art(sheet)));
    return prop;
  };
  room.pieces = room.def.pieces.map((p) => ({ layer: p.layer, x: p.x, y: p.y, prop: shared(p.prop) }));
  room.objects = (room.def.objects ?? []).map((o) => ({ x: o.x, y: o.y, prop: shared(o.prop), kind: roomObjectKind(o.block, o.flat) }));
  room.textures = textures;
}

/** Same as missiles.ts does for missiles.json: slice each sheet into frames per direction. */
async function loadMissileSheets(sheets: Record<string, MissileSheet>, out: Record<string, MissileAnim>) {
  await Promise.all(
    Object.entries(sheets).map(async ([name, info]) => {
      const sheet = await Assets.load<Texture>(d2Url(info.file)).catch(() => null);
      if (!sheet || out[name]) return;
      const { frameWidth: w, frameHeight: h } = info;
      out[name] = {
        frames: Array.from({ length: info.directions }, (_, d) =>
          Array.from({ length: info.framesPerDirection }, (_, f) => new Texture({ source: sheet.source, frame: new Rectangle(f * w, d * h, w, h) })),
        ),
        directions: info.directions,
        framesPerDirection: info.framesPerDirection,
        anchorX: info.originX / w,
        anchorY: info.originY / h,
        fps: info.fps,
        blend: info.blend,
        loop: info.loopStart !== undefined && info.loopEnd !== undefined ? [info.loopStart, info.loopEnd] : null,
        explosion: info.explosion ?? null,
        overlay: null,
        // Shrine and brazier effects light nothing yet (props carry their own light, PropArt.light); the red portal does.
        light: info.light ?? null,
      };
    }),
  );
}

/** Where a cell puts a piece of scenery; a pure function of the cell and the set. */
interface Placement {
  x: number;
  y: number;
  kind: KindArt;
  prop: PropArt;
  /** Its draw order, when not its feet's height (a room's floor, shadows and roofs). */
  z?: number;
  /** Drawn see-through (a room's shadows). */
  alpha?: number;
  /** The preset room it's a piece of, whose art it draws. */
  room?: RoomArt;
  /** A roof piece's building: the room laid where (roofs.ts), whose whole roof is lifted while she's inside (HOR-1311). */
  roof?: string;
  /** A tile of a stamp's (HOR-4917): goes see-through as a room's tiles do. */
  tiled?: boolean;
  /** The lights its room's objects give (HOR-4956), carried by the room's first piece: where each is, and its reach. */
  lights?: PlacedLight[];
}

/** A preset room's pieces: flat on the floor, or standing (walls, doodads, roofs). None of them blocks the way. */
const ROOM_FLAT: KindArt = { name: 'room', block: 0, flat: true, cluster: null, props: [] };
const ROOM_STANDING: KindArt = { name: 'room', block: 0, flat: false, cluster: null, props: [] };
/** A preset room's objects (HOR-4956), by the floor circle each blocks and whether it lies flat. */
const roomObjectKinds = new Map<string, KindArt>();
const roomObjectKind = (block: number, flat: boolean) => {
  const key = `${block}:${flat}`;
  let kind = roomObjectKinds.get(key);
  if (!kind) roomObjectKinds.set(key, (kind = { name: 'object', block, flat, cluster: null, props: [] }));
  return kind;
};
/** D2 darkens the floor under a shadow tile by about half. */
const SHADOW_ALPHA = 0.5;
/** Seconds a room's art is kept once no plot near holds it (longer than anything takes to fade). */
const ROOM_KEEP = 8;
/** A roof covers whoever is under it: drawn over the walls and units of the room's cells around. */
const ROOF_LIFT = 160;
/** A D2 room is 8×8 tiles, 16 scenery cells (a tile's diamond is 160 × 80, a cell 160 square): its chests' share each. */
const ROOM_CELLS = 16;
/** A chest's salt, apart from the scattered pieces', and the floor it keeps from them. */
const CHEST_SEED = 7717;
const CHEST_ROOM = 30;
/** The spots in its cell a chest is tried at before it isn't laid, and how near a stamp's floor tile it may lie. */
const CHEST_TRIES = 6;
const CHEST_FLOOR = 60;
/** A chest stands, and is walked through as most scenery is: she kicks it open walking into it (HOR-4958). */
const CHEST: KindArt = { name: 'chest', block: 0, flat: false, cluster: null, props: [] };
/** Floor a critter needs from what blocks walking, where it's let loose (HOR-4957). */
const CRITTER_ROOM = 4;
/** Scattered scenery keeps this many tiles off a room, so no tree grows out of a cottage; stamps too. */
const ROOM_PAD = 1;
/** A stamp's pieces: flat on the floor, or standing and blocking nothing; a blocking wall's kind is by its circle. */
const STAMP_FLAT: KindArt = { name: 'stamp', block: 0, flat: true, cluster: null, props: [] };
const STAMP_STANDING: KindArt = { name: 'stamp', block: 0, flat: false, cluster: null, props: [] };
const stampBlocks = new Map<number, KindArt>();
const stampBlock = (block: number) => {
  let kind = stampBlocks.get(block);
  if (!kind) stampBlocks.set(block, (kind = { name: 'stamp', block, flat: false, cluster: null, props: [] }));
  return kind;
};
/** Scattered objects keep this far (on the floor) from a stamp's pieces' cells: about a tile. */
const STAMP_PAD = 110;
/** Stamp cells' placements kept per set before the oldest are let go: far more than a screen's dozen or so. */
const STAMP_CACHE = 256;
/** Stamp cells are keyed from here up (scatter cells below it, plots below zero). */
const STAMP_KEYS = 2 ** 33;

interface Placed extends Placement {
  /** The set whose art it draws (a room's piece draws its room's too): neither is freed while it's on the field. */
  set: SetArt | null;
  sprite: Sprite;
  glow: Sprite | null;
  /** Seconds its animation is shifted by, so neighbours don't flicker in step. */
  phase: number;
  /** How far in a blend has faded it (0-1): 1 once in, down to 0 as a blend takes it away. */
  shown: number;
  /** Its see-through while it covers the hero (seeThrough.ts), else 1. */
  see: number;
  /** A roof lifted while the hero is inside its building (roofs.ts, HOR-1311): not drawn. */
  lifted?: boolean;
  /** A container's (PropArt.opens): when it was kicked open (world time), or -Infinity laid already open. */
  openedAt?: number;
}

/** A cell's pieces, and the set they're from. */
interface Cell {
  set: SetArt | null;
  placed: Placed[];
}

interface Light {
  sprite: Sprite;
  prop: PropArt;
  glow: Sprite | null;
  phase: number;
  /** Its see-through while it covers the hero (seeThrough.ts), else 1. */
  see: number;
}

export class Scenery {
  readonly shrines: Shrines;
  /** The rats and small spiders the containers let loose (HOR-4957). */
  readonly critters = new Critters();
  /** D2's wells, laid as the area's rooms come near (HOR-4959). */
  readonly wells: Wells;
  /**
   * Preset rooms whose art is on its way (loadRoom). Each is laid once it's in, by the real clock, so the balance
   * harness waits for them as for a set (driver.ts loading, HOR-632): its rooms came a different second in Chrome than
   * in Node.
   */
  roomsLoading = 0;
  private assets: SceneryAssets | null;
  private world!: World;
  /** 0-based like world.act; the act's lights and shrines show once its art has loaded. */
  private act = -1;
  /** Whether the area in play is the Moo Moo Farm, which keeps world.act (Director.enterFarm). */
  private farm = false;
  /**
   * Bumped as each act comes in: only the latest act's unload of the others' art runs (setAct). One scheduled as an
   * earlier act came in keeps that act's art, and would free the art of the act in play.
   */
  private actComings = 0;
  private art: ActArt | null = null;
  /** The set on the ground (by name, and its art once in), and the one a blend is bringing in. */
  private setName: string | null = null;
  private set: SetArt | null = null;
  private next: { name: string | null; set: SetArt | null; border: Border } | null = null;
  /** A set that's coming up: kept loaded alongside. */
  private upcoming: string | null = null;
  private cells = new Map<number, Cell>();
  private animated: Placed[] = [];
  private obstacles: Placed[] = [];
  /** The side each monster goes round the props in its way by (aroundProps, HOR-8154), while one is: 1 left, -1 right. */
  private detours = new WeakMap<Enemy, number>();
  /**
   * Blocking pieces laid since takeLaidBlocks last asked (HOR-1070): a cell come into the laid window, or the next
   * area's as its border passes. What lies on the floor near them is moved clear again (pickups.ts resettleFloor).
   */
  private laidBlocks: { x: number; y: number; block: number }[] = [];
  /** What stands up from the floor, which goes see-through while it covers the hero (seeThrough.ts). */
  private standing: Placed[] = [];
  /** Pieces fading in as a blend lays them, and the ones it took away fading out. */
  private appearing: Placed[] = [];
  private vanishing: Placed[] = [];
  private lights = new Map<number, Light>();
  /** fieldLights' list, kept from frame to frame. */
  private lit: PlacedLight[] = [];
  /** The laid rooms' pieces that carry their objects' light (HOR-4956). */
  private roomLights: Placed[] = [];
  /** Light cells with no room for a light this act (too near standing scenery): they stay dark. */
  private dark = new Set<number>();
  /** The barrels and urns laid from their cells (updateBreakables), by cell. */
  private breakables = new Map<number, Enemy>();
  /** Breakable cells whose barrel or urn was kicked open this act, or with no room for one: they stay empty. */
  private broken = new Set<number>();
  /** The containers laid out (PropArt.opens) not yet opened, and the kickable prop each has while near (updateContainers). */
  private closed: Placed[] = [];
  private containers = new Map<Placed, Enemy>();
  /** Containers opened this act, by where they lie in their set (containerKey): laid again, they lie open. */
  private opened = new Set<string>();
  /** Containers playing their opening. */
  private opening: Placed[] = [];
  private window = { x0: 0, x1: -1, y0: 0, y1: -1 };
  /**
   * Tiles of set `set`'s ground no stamp or scattered piece lands on (stamps.ts), beside the rooms': Act I's paths
   * (HOR-4918, paths.ts), marked before stamps so nothing grows on one. Set before the field is laid: stamp cells already
   * worked out keep their stamps.
   */
  reserved: ((tx: number, ty: number, set: string) => boolean) | null = null;
  /** Bumped whenever what's laid out changes, so the automap (automap.ts) reads it only then. */
  laidOut = 0;

  /** The Search for Cain's objects (HOR-1634) and the stones' room, loaded the first time they're asked for and kept. */
  private quest: Promise<{ objects: QuestArt; room: QuestRoom | null } | null> | null = null;

  constructor(assets: SceneryAssets | null) {
    this.assets = assets;
    this.shrines = new Shrines(
      assets?.manifest.shrineTypes ?? {},
      (x, y, r) => this.blocked(x, y, r, true),
      // Where she can walk to it, as a chest (HOR-2814).
      (x, y, from, body) => this.reachableSpot(x, y, from, body),
    );
    this.wells = new Wells(
      (x, y, from, body) => this.reachableSpot(x, y, from, body),
      (x, y, r) => this.blocked(x, y, r, true),
    );
  }

  /**
   * A lockstep run (HOR-7086, SceneryAssets.lockstep), set as each run starts (Game.newWorld): the field's numbers come
   * from the manifest at once, so nothing that plays waits on a picture.
   */
  set lockstep(on: boolean) {
    if (!this.assets) return;
    this.assets.lockstep = on;
    this.assets.onPictures = () => this.pictures();
  }

  /** Pictures landed under numbers laid before them (a lockstep run): what was drawn empty takes its frames. */
  private pictures() {
    const fill = (sprite: Sprite | null, prop: PropArt | null | undefined) => {
      if (sprite && prop && !sprite.destroyed && sprite.texture === Texture.EMPTY) sprite.texture = prop.frames[0];
    };
    for (const cell of this.cells.values()) {
      for (const p of cell.placed) {
        fill(p.sprite, p.prop);
        fill(p.glow, p.prop.glow);
      }
    }
    for (const light of this.lights.values()) {
      fill(light.sprite, light.prop);
      fill(light.glow, light.prop.glow);
    }
  }

  /** A new run, in area set `set`: the old world's sprites are already gone with its layer. */
  reset(world: World, set: string | null) {
    this.world = world;
    this.cells.clear();
    this.animated = [];
    this.obstacles = [];
    this.laidBlocks = [];
    this.standing = [];
    this.appearing = [];
    this.vanishing = [];
    this.lights.clear();
    this.breakables.clear();
    this.closed = [];
    this.roomLights = [];
    this.containers.clear();
    this.opening = [];
    this.act = -1;
    this.farm = false;
    this.critters.clear();
    this.wells.clear();
    this.shrines.reset(world);
    void this.setAct(world, set);
  }

  /**
   * Switches to world.act's lights and shrines and to the area set `set` (Game.travel, HOR-132). Resolves once their
   * art is in (or isn't coming), for the loading screen between acts.
   */
  setAct(world: World, set: string | null): Promise<void> {
    this.world = world;
    const changed = world.act !== this.act;
    // Into or out of the farm keeps the act, but the shrines left behind go all the same (HOR-967).
    const farm = !!world.farm;
    if (!changed && farm !== this.farm) this.shrines.clearAct();
    this.farm = farm;
    this.clear();
    this.next = null;
    this.setName = set;
    this.set = null;
    if (changed) {
      this.dark.clear();
      this.broken.clear();
      this.opened.clear();
      this.shrines.clearAct();
      this.act = world.act;
      this.art = null;
    }
    if (!this.assets) return Promise.resolve();
    const act = world.act + 1;
    const assets = this.assets;
    // A lockstep run's act and set are in at once (SceneryAssets.lockstep): taken now, not a tick or a frame later.
    if (changed && assets.lockstep) {
      void loadAct(assets, act);
      this.art = assets.actsNow?.get(act) ?? null;
    }
    if (set && assets.lockstep) {
      void loadSet(assets, set);
      this.set = assets.ready.get(set) ?? null;
      this.window = { x0: 0, x1: -1, y0: 0, y1: -1 };
    }
    const actLoaded = changed
      ? loadAct(assets, act).then((art) => {
          // Only while this act is still the one in play (HOR-523): the run's reset brings Act I's art in, and CONTINUE
          // puts the world in the saved act straight after (resume.ts). Act I's landing later, read against world.act
          // it passed for that act's own, and that act's unload then freed it under its lights and shrines.
          if (this.act === act - 1 && this.world === world) this.art = art;
        })
      : Promise.resolve();
    const setLoaded = set
      ? loadSet(assets, set).then((art) => {
          if (this.setName !== set || this.world !== world) return;
          this.set = art;
          this.window = { x0: 0, x1: -1, y0: 0, y1: -1 };
        })
      : Promise.resolve();
    if (changed) {
      // Let go of the other acts' lights once nothing from them is left on screen, in game time so pauses don't cut it
      // short. The next act's come once this one's boss has
      // fallen (nextAct), not before (HOR-706).
      // Only if no act has come in since (HOR-522): an act left within UNLOAD_DELAY (Act V, as Baal falls at once and
      // the run goes on into the next difficulty's Act I) would otherwise free the art of the act in play, its lights
      // and shrines still drawing it. The latest act's own unload frees what this one would have.
      const coming = ++this.actComings;
      schedule(world, UNLOAD_DELAY, () => {
        if (coming !== this.actComings || this.world !== world) return;
        for (const loaded of assets.acts.keys()) if (loaded !== act && loaded !== act + 1) this.unloadAct(loaded);
      });
    }
    this.scheduleUnload(world);
    return Promise.all([actLoaded, setLoaded]).then(() => undefined);
  }

  /**
   * The next act's lights and shrines, once this act's boss has fallen (Game.actCleared): in by the time the portal
   * takes the hero, or under the loading screen. Not earlier: a hero who falls to the boss, or leaves, never needs them
   * (HOR-706).
   */
  nextAct() {
    if (this.assets?.manifest.acts[this.act + 2]) void loadAct(this.assets, this.act + 2);
  }

  /** Starts loading an area's set ahead of time and keeps it. */
  preload(set: string | null) {
    this.upcoming = set;
    if (set && this.assets) void loadSet(this.assets, set);
  }

  /**
   * The Search for Cain's objects (HOR-1634, cainSearchView.ts): scenery.json's `quest` pages, sliced once and kept for
   * the page's life (a few hundred KB). Null in an extraction from before HOR-1632.
   */
  questArt(): Promise<QuestArt | null> {
    return this.questPages().then((quest) => quest?.objects ?? null);
  }

  /** The Cairn Stones' room (HOR-4956) on the same pages: null in an extraction from before it. */
  questRoom(): Promise<QuestRoom | null> {
    return this.questPages().then((quest) => quest?.room ?? null);
  }

  private questPages() {
    const quest = this.assets?.manifest.quest;
    if (!quest) return Promise.resolve(null);
    if (this.quest) return this.quest;
    const pages = sheets(this.assets!.manifest, quest.pages);
    // A lockstep run's at once, their pictures as they land; else once they have (SceneryAssets.lockstep).
    this.quest = (this.assets!.lockstep ? Promise.resolve(pages) : pages.ready.then(() => pages))
      .then(({ art }) => ({
        objects: Object.fromEntries(Object.entries(quest.objects).map(([name, modes]) => [name, Object.fromEntries(Object.entries(modes).map(([mode, sheet]) => [mode, art(sheet)]))])),
        room: quest.room ? { pieces: quest.room.pieces.map((p) => ({ layer: p.layer, x: p.x, y: p.y, prop: art(p.prop) })), stones: quest.room.stones } : null,
      }))
      .catch(() => null);
    return this.quest;
  }

  /**
   * How many standing pieces (trees, rocks, a room's walls and roofs) have their feet within `r` of (x, y), across the
   * screen with the floor's depth doubled: what would hide something put there (HOR-1634, Cain's gibbet).
   */
  standingNear(x: number, y: number, r: number) {
    return this.standing.filter((p) => SimMath.hypot(p.x - x, (p.y - y) * 2) < r).length;
  }

  /**
   * Where a set's preset rooms lie (presets.ts), from the manifest whether its art is in or not: a set with none has a
   * plan with none. Null for a set the manifest hasn't.
   */
  roomPlan(set: string): RoomPlan | null {
    const def = this.assets?.manifest.sets[set];
    if (!def) return null;
    const seed = setSeed(set);
    return roomPlanOf(def, seed) ?? { chance: 0, seed: seed ^ 0x5bd1e995, rooms: [] };
  }

  /** Whether a set's art is in (or never will be), so a blend to it can start. */
  isReady(set: string | null) {
    // A lockstep run's set is in as soon as it's asked for (SceneryAssets.lockstep).
    if (set && this.assets?.lockstep && this.assets.manifest.sets[set] && !this.assets.ready.get(set)) void loadSet(this.assets, set);
    return !set || !this.assets || !this.assets.manifest.sets[set] || this.assets.ready.has(set);
  }

  /** Blends to a set whose art is in (isReady): cells beyond `border` (Game closes it in) trade their pieces for its. */
  blendTo(set: string | null, border: Border) {
    if (set === this.setName) return;
    this.next = { name: set, set: set ? (this.assets?.ready.get(set) ?? null) : null, border };
  }

  /** The border has closed in past the screen: the next set is the one on the ground now. */
  finishBlend() {
    const next = this.next;
    if (!next) return;
    // Lay out what's past the border now first, so the cells it has reached fade over rather than cut.
    this.layout(this.world, true);
    this.next = null;
    this.setName = next.name;
    this.set = next.set;
    this.window = { x0: 0, x1: -1, y0: 0, y1: -1 };
    this.scheduleUnload(this.world);
  }

  /** Lays scenery around the camera, animates it, keeps bodies out of blocking props, and runs lights and shrines. */
  update(world: World, dt: number) {
    if (world !== this.world) return;
    // Even with no set to lay (a bare area, or one still loading), so the last area's pieces are taken up.
    this.layout(world, !!this.next);
    this.animate(world);
    this.collide(world, dt);
    this.fade(dt);
    // Tristram laid as D2's map (HOR-2032) has none of the act's braziers, barrels or shrines, as D2's hasn't: its own
    // fires are its lights (tristramView.ts).
    const art = world.walls ? null : this.art;
    if (art) {
      this.updateLights(world, art);
      // The training ground (HOR-3185) has its braziers but nothing to break, kick open or use: no loot, no shrine's
      // boost to throw a measure off.
      if (!world.training) this.updateBreakables(world);
    }
    this.critters.update(dt, world.time, world.player, world.screen ?? world.view);
    if (world.training) return;
    this.updateContainers(world);
    this.shrines.update(world, dt, art?.shrines ?? []);
    // Tristram, a map of its own, has none.
    if (!world.walls) this.wells.update(world, this.set?.well ?? null, this.setName, this.set?.seed ?? 0);
  }

  /** The blocking pieces laid since the last call (laidBlocks), handed over once. */
  takeLaidBlocks() {
    const blocks = this.laidBlocks;
    this.laidBlocks = [];
    return blocks;
  }

  /**
   * The field's objects that loop a sound as they stand (HOR-4948, worldSounds.ts): its braziers' and torches' fires,
   * each where it stands, for audio.ts holdLoops to play at the nearest.
   */
  loopingProps(): { x: number; y: number; loop: string }[] {
    const out: { x: number; y: number; loop: string }[] = [];
    for (const { sprite, prop } of this.lights.values()) if (prop.loop && !sprite.destroyed) out.push({ x: sprite.x, y: sprite.y, loop: prop.loop });
    return out;
  }

  /** levels.txt's light by act and area (lighting.ts areaAmbient), if the extraction has it. */
  get areaLights(): AreaLights | undefined {
    return this.assets?.manifest.areaLights;
  }

  /**
   * The field's lights this frame (HOR-4915, Lighting.objects): its braziers and torches, the preset rooms' objects
   * (HOR-4956), and its shrines in their mode.
   */
  fieldLights(): readonly PlacedLight[] {
    const out = this.lit;
    out.length = 0;
    for (const { sprite, prop } of this.lights.values()) if (prop.light && !sprite.destroyed) out.push({ x: sprite.x, y: sprite.y, light: prop.light });
    // The preset rooms' fires and torches (HOR-4956), a room's many as one; while a blend fades one in or out, none.
    for (const p of this.roomLights) if (p.lights && !p.sprite.destroyed && p.shown >= 1) out.push(...p.lights);
    this.shrines.addLights(out);
    return out;
  }

  /** Experience Shrine's bonus, for the XP the player picks up. */
  get xpMultiplier() {
    return this.shrines.xpMultiplier;
  }

  /**
   * Whether a circle on the floor overlaps blocking scenery of this area (laid out or not), or with `standing`
   * any scenery that stands up from the floor, so shrines and lights don't spawn inside a bush or a palm.
   */
  blocked(x: number, y: number, r: number, standing = false) {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    // Shrines and braziers don't stand inside a room.
    const here = this.setAt(cx, cy);
    if (standing && here?.plan && onRoom(here.plan, x, y)) return true;
    const hit = (p: Placement) => (p.kind.block > 0 || (standing && !p.kind.flat)) && (p.x - x) ** 2 + ((p.y - y) * FLOOR_Y) ** 2 < (p.kind.block + r) ** 2;
    for (let i = cx - 2; i <= cx + 2; i++) {
      for (let j = cy - 2; j <= cy + 2; j++) {
        const set = this.setAt(i, j);
        if (set && this.placements(set, i, j).some(hit)) return true;
      }
    }
    // The stamps of the cell it's in and its neighbours (a stamp ends inside its cell, a cell is 8 tiles across).
    const { tx, ty } = toTile(x, y);
    const { cx: sx, cy: sy } = cellOf(tx, ty);
    for (let i = sx - 1; i <= sx + 1; i++) {
      for (let j = sy - 1; j <= sy + 1; j++) {
        const set = this.stampSetAt(i, j);
        if (set && this.stampPlacements(set, i, j).some(hit)) return true;
      }
    }
    return false;
  }

  /** The set a cell holds: the next area's once a closing border's edge has passed its middle (halfway across its band). */
  private setAt(cx: number, cy: number) {
    return this.setAtPoint((cx + 0.5) * CELL, (cy + 0.5) * CELL);
  }

  /** The set a stamp cell holds: as a room's plot, the one on the ground at its middle (it comes and goes whole). */
  private stampSetAt(sx: number, sy: number) {
    const middle = toWorld((sx + 0.5) * STAMP_CELL, (sy + 0.5) * STAMP_CELL);
    return this.setAtPoint(middle.x, middle.y);
  }

  private setAtPoint(x: number, y: number) {
    const next = this.next;
    if (next && borderDistance(x, y, next.border) > next.border.radius + BLEND_BAND / 2) return next.set;
    return this.set;
  }

  /** Lays out the cells around the player; `swap` also re-lays cells a blend has reached since. */
  private layout(world: World, swap: boolean) {
    const { player, view } = world;
    const x0 = Math.floor((player.x - view.halfW - MARGIN_X) / CELL);
    const x1 = Math.floor((player.x + view.halfW + MARGIN_X) / CELL);
    const y0 = Math.floor((player.y - view.halfH - MARGIN_TOP) / CELL);
    const y1 = Math.floor((player.y + view.halfH + MARGIN_BOTTOM) / CELL);
    const w = this.window;
    const moved = x0 !== w.x0 || x1 !== w.x1 || y0 !== w.y0 || y1 !== w.y1;
    if (!moved && !swap) return;
    this.window = { x0, x1, y0, y1 };
    let changed = moved;
    // The plots whose rooms reach into the window (presets.ts): a room lies inside its plot. The stamp cells likewise
    // (stamps.ts): a stamp ends inside its cell.
    const plots = plotsIn(x0 * CELL, y0 * CELL, (x1 + 1) * CELL, (y1 + 1) * CELL);
    const stamped = cellsIn(x0 * CELL, y0 * CELL, (x1 + 1) * CELL, (y1 + 1) * CELL);
    // Of those, the cells whose diamonds meet the window: the corners of the box round it are off the screen.
    const meets = (sx: number, sy: number) => cellMeets(sx, sy, x0 * CELL, y0 * CELL, (x1 + 1) * CELL, (y1 + 1) * CELL);
    if (moved) {
      for (const [key, cell] of this.cells) {
        // Plots are keyed below zero, cells from zero up, stamp cells from STAMP_KEYS up.
        const plot = key < 0;
        const stamp = key >= STAMP_KEYS;
        const k = plot ? -1 - key : stamp ? key - STAMP_KEYS : key;
        const cx = Math.floor(k / 0x10000) - 0x8000;
        const cy = (k % 0x10000) - 0x8000;
        const keep = plot
          ? cx >= plots.px0 && cx <= plots.px1 && cy >= plots.py0 && cy <= plots.py1
          : stamp
            ? meets(cx, cy)
            : cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
        if (keep) continue;
        for (const p of cell.placed) destroy(p);
        this.cells.delete(key);
      }
    }
    const spots: { key: number; set: () => SetArt | null; placements: (set: SetArt) => Placement[] | null; plot?: [number, number] }[] = [];
    for (let px = plots.px0; px <= plots.px1; px++) {
      for (let py = plots.py0; py <= plots.py1; py++) {
        spots.push({ key: -1 - cellKey(px, py), set: () => this.roomSetAt(px, py), placements: (set) => this.roomPlacements(set, px, py), plot: [px, py] });
      }
    }
    for (let sx = stamped.cx0; sx <= stamped.cx1; sx++) {
      for (let sy = stamped.cy0; sy <= stamped.cy1; sy++) {
        if (!meets(sx, sy)) continue;
        spots.push({ key: STAMP_KEYS + cellKey(sx, sy), set: () => this.stampSetAt(sx, sy), placements: (set) => this.stampPlacements(set, sx, sy) });
      }
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) spots.push({ key: cellKey(cx, cy), set: () => this.setAt(cx, cy), placements: (set) => this.placements(set, cx, cy) });
    }
    for (const { key, set: setOf, placements, plot } of spots) {
      const cell = this.cells.get(key);
      const set = setOf();
      if (cell && cell.set === set) {
        // A room still in view keeps its art.
        const room = plot && set && this.roomAt(set, plot[0], plot[1]);
        if (room) room.used = world.time;
        continue;
      }
      const laid = set ? placements(set) : [];
      // A room still loading: tried again once it's in.
      if (!laid) continue;
      if (cell) {
        // A blend reached it: the old pieces fade out as the new fade in.
        for (const p of cell.placed) this.vanishing.push(p);
      }
      const placed = laid.map((p) => this.place(world, p, set));
      for (const p of placed) if (p.kind.block > 0) this.laidBlocks.push({ x: p.x, y: p.y, block: p.kind.block });
      // Unasked for (a tool without the floor), they'd only pile up: a screen's worth is all that's ever wanted.
      if (this.laidBlocks.length > MAX_LAID_BLOCKS) this.laidBlocks.splice(0, this.laidBlocks.length - MAX_LAID_BLOCKS);
      if (cell) {
        for (const p of placed) {
          p.shown = 0;
          showAlpha(p);
          this.appearing.push(p);
        }
      }
      this.cells.set(key, { set, placed });
      changed = true;
    }
    if (changed) this.index();
    if (moved) this.dropFarRooms(world);
  }

  /** The scenery a cell holds in a set: its scattered pieces (scattered), and now and then a chest (HOR-4958). */
  private placements(art: SetArt, cx: number, cy: number): Placement[] {
    const laid = this.scattered(art, cx, cy);
    const chest = this.chestAt(art, cx, cy, laid);
    return chest ? [...laid, chest] : laid;
  }

  /**
   * The chest a cell holds in a set, if any (HOR-4958): D2's chests at D2's chance a room (SetArt chests), kicked open
   * as the other containers are (updateContainers) for D2's chests' treasure class. Never on a room, a stamp, the cell's
   * other pieces (`laid`) or the run's start (nearStamp): as D2 tries spots in a room till one is free, CHEST_TRIES spots.
   */
  private chestAt(art: SetArt, cx: number, cy: number, laid: readonly Placement[]): Placement | null {
    const chests = art.chests;
    if (!chests) return null;
    const seed = art.seed + CHEST_SEED;
    if (hash(cx, cy, seed) >= chests.chance) return null;
    for (let i = 0; i < CHEST_TRIES; i++) {
      const x = (cx + 0.2 + 0.6 * hash(cx, cy, seed + 10 + i * 2)) * CELL;
      const y = (cy + 0.2 + 0.6 * hash(cx, cy, seed + 11 + i * 2)) * CELL;
      if (SimMath.hypot(x, y) < START_CLEARING) continue;
      if (art.plan && onRoom(art.plan, x, y, ROOM_PAD)) continue;
      if (art.stamps && this.nearStamp(art, x, y)) continue;
      if (laid.some((p) => floorDistance(p, x, y) < p.kind.block + CHEST_ROOM)) continue;
      return { x, y, kind: CHEST, prop: chests.props[pick(chests.cumulative, hash(cx, cy, seed + 3))] };
    }
    return null;
  }

  /**
   * Whether a chest at (x, y) would stand in a set's stamps: within STAMP_PAD of what stands (a tree, a stone), or
   * CHEST_FLOOR of a stamp's floor (a puddle's middle): D2 lays one wherever nothing blocks it.
   */
  private nearStamp(art: SetArt, x: number, y: number) {
    const { tx, ty } = toTile(x, y);
    const { cx, cy } = cellOf(Math.round(tx), Math.round(ty));
    return this.stampPlacements(art, cx, cy).some((p) => floorDistance(p, x, y) < (p.kind.flat ? CHEST_FLOOR : STAMP_PAD));
  }

  /** The scenery scattered in a cell in a set: nothing, one piece, or a cluster around its middle. */
  private scattered(art: SetArt, cx: number, cy: number): Placement[] {
    if (art.kinds.length === 0) return [];
    const seed = art.seed;
    const roll = hash(cx, cy, seed);
    const density = art.density * (0.3 + 1.4 * noise(cx / NOISE_SCALE, cy / NOISE_SCALE, seed));
    if (roll >= density) return [];
    // Like kinds keep together (HOR-221), as D2's fills lay a stand of trees here and a field of stones there: a cell
    // mostly takes its clump's kind, now and then one of its own.
    const clump = hash(cx, cy, seed + 6) < CLUMPING ? hash(Math.floor(cx / CLUMP), Math.floor(cy / CLUMP), seed + 7) : hash(cx, cy, seed + 1);
    const kind = art.kinds[pick(art.cumulative, clump)];
    const x = (cx + 0.15 + 0.7 * hash(cx, cy, seed + 2)) * CELL;
    const y = (cy + 0.15 + 0.7 * hash(cx, cy, seed + 3)) * CELL;
    if (kind.block > 0 && SimMath.hypot(x, y) < START_CLEARING) return [];
    if (art.plan && onRoom(art.plan, x, y, ROOM_PAD)) return [];
    // Nor on a stamp: a corpse under a tree, a stake in a puddle. Nor on a path (HOR-4918).
    if (art.stamps && this.onStamp(art, x, y)) return [];
    if (this.onPath(art, x, y)) return [];
    const variant = (salt: number, from = 0) => {
      const first = from < kind.props.length ? from : 0;
      return kind.props[first + Math.floor(hash(cx, cy, seed + salt) * (kind.props.length - first))];
    };
    // A cluster of one look is one piece (HOR-5052): stamped wilds keep a kind's D2 objects alone, and Act I's graves
    // there kept only the stone cross, which clustered into crosses standing one over another.
    if (!kind.cluster || kind.props.length < 2) return [{ x, y, kind, prop: variant(4) }];
    const { count: [min, max], radius, centre } = kind.cluster;
    const count = min + Math.floor(hash(cx, cy, seed + 5) * (max - min + 1));
    const out: Placement[] = [];
    for (let i = 0; i < count; i++) {
      if (centre && i === 0) {
        out.push({ x, y, kind, prop: kind.props[0] });
        continue;
      }
      const angle = hash(cx, cy, seed + 10 + i) * Math.PI * 2;
      const r = radius * (0.35 + 0.65 * hash(cx, cy, seed + 30 + i));
      // The isometric floor: a circle on the ground is twice as wide as it is tall on screen.
      const at = { x: x + SimMath.cos(angle) * r, y: y + SimMath.sin(angle) * r * 0.6 };
      if (!this.onPath(art, at.x, at.y)) out.push({ ...at, kind, prop: variant(50 + i, centre ? 1 : 0) });
    }
    return out;
  }

  /** Whether a world point lies on a tile `reserved` keeps in a set (a path's). */
  private onPath(art: SetArt, x: number, y: number) {
    const { tx, ty } = toTile(x, y);
    return this.reserved?.(Math.round(tx), Math.round(ty), art.name) ?? false;
  }

  /**
   * The set whose room a plot holds: the one on the ground at the plot's middle, as a closing border has reached it
   * or not (a room comes and goes whole, never cut in two by the border).
   */
  private roomSetAt(px: number, py: number) {
    const middle = toWorld((px + 0.5) * PLOT_TILES, (py + 0.5) * PLOT_TILES);
    return this.setAtPoint(middle.x, middle.y);
  }

  /**
   * The pieces of the room a plot holds in a set, if any: floors and shadows on the ground, walls standing, roofs over
   * all. Null while the room's art is loading (it's laid once it's in).
   */
  private roomPlacements(art: SetArt, px: number, py: number): Placement[] | null {
    const site = art.plan && siteOf(art.plan, px, py);
    if (!site) return [];
    const room = art.rooms[site.room];
    room.used = this.world.time;
    if (!room.pieces) this.loadRoom(room);
    // In a lockstep run the room's pieces are in at once (SceneryAssets.lockstep); else it's laid once they land.
    if (!room.pieces) return null;
    const origin = toWorld(site.tx, site.ty);
    const out: Placement[] = room.pieces.map(({ layer, x, y, prop }) => {
      const at = { x: origin.x + x, y: origin.y + y, room };
      switch (layer) {
        case 'floor':
          return { ...at, kind: ROOM_FLAT, prop, z: GROUND_Z + 1 };
        case 'shadow':
          return { ...at, kind: ROOM_FLAT, prop, z: GROUND_Z + 1.5, alpha: SHADOW_ALPHA };
        case 'roof':
          return { ...at, kind: ROOM_STANDING, prop, z: at.y + ROOF_LIFT, roof: `${site.room}@${site.tx},${site.ty}` };
        default:
          return { ...at, kind: ROOM_STANDING, prop };
      }
    });
    // Its objects stand among its walls; a container among them is kicked open as a scattered one is.
    for (const { x, y, prop, kind } of room.objects ?? []) out.push({ x: origin.x + x, y: origin.y + y, room, kind, prop });
    const lights = room.def.lights ?? [];
    // objects.txt's Lit is twice the radius D2 lights the floor to (HOR-4915), as sheets() halves a prop's.
    if (lights.length && out.length) out[0].lights = lights.map((l) => ({ x: origin.x + l.x, y: origin.y + l.y, light: { radius: l.radius / 2, color: l.color } }));
    return out;
  }

  /**
   * The pieces of the stamps a stamp cell holds in a set (stamps.ts), off its rooms and whatever `reserved` keeps:
   * floors and shadows on the ground, walls standing, the blocking ones with their circles. Worked out once a cell.
   */
  private stampPlacements(art: SetArt, sx: number, sy: number): Placement[] {
    const stamps = art.stamps;
    if (!stamps) return [];
    const key = cellKey(sx, sy);
    const known = stamps.cells.get(key);
    if (known) return known;
    const plan = art.plan;
    const reserved = this.reserved;
    const taken = (tx: number, ty: number) => {
      if (reserved?.(tx, ty, art.name)) return true;
      if (!plan) return false;
      const { x, y } = toWorld(tx, ty);
      return onRoom(plan, x, y, ROOM_PAD);
    };
    const out: Placement[] = [];
    for (const laid of stampsIn(stamps.plan, sx, sy, taken)) {
      const origin = toWorld(laid.tx, laid.ty);
      for (const { layer, x, y, prop, block } of stamps.pieces[laid.row][laid.stamp]) {
        const at = { x: origin.x + x, y: origin.y + y, prop, tiled: true };
        if (layer === 'floor') out.push({ ...at, kind: STAMP_FLAT, z: GROUND_Z + 1 });
        else if (layer === 'shadow') out.push({ ...at, kind: STAMP_FLAT, z: GROUND_Z + 1.5, alpha: SHADOW_ALPHA });
        else out.push({ ...at, kind: block ? stampBlock(block) : STAMP_STANDING });
      }
    }
    if (stamps.cells.size >= STAMP_CACHE) stamps.cells.delete(stamps.cells.keys().next().value!);
    stamps.cells.set(key, out);
    return out;
  }

  /** Whether a world point lies on a piece of a set's stamps (within STAMP_PAD on the floor). */
  private onStamp(art: SetArt, x: number, y: number) {
    const { tx, ty } = toTile(x, y);
    const { cx, cy } = cellOf(Math.round(tx), Math.round(ty));
    return this.stampPlacements(art, cx, cy).some((p) => floorDistance(p, x, y) < STAMP_PAD);
  }

  /** The room a plot holds in a set, if any. */
  private roomAt(art: SetArt, px: number, py: number) {
    const site = art.plan && siteOf(art.plan, px, py);
    return site ? art.rooms[site.room] : null;
  }

  /** Starts loading a room's art; the scenery is laid out again once it's in. */
  private loadRoom(room: RoomArt) {
    const assets = this.assets;
    // A lockstep run lays a room from its numbers whatever an earlier load did (HOR-8181): one outside lockstep whose
    // pages never came leaves it unlaid for good.
    if (!assets || (room.loading && (room.pieces || !assets.lockstep))) return;
    room.dropped = false;
    this.roomsLoading++;
    if (assets.lockstep) {
      // Its pieces now, their pictures as they land (SceneryAssets.lockstep).
      room.loading = buildRoom(assets.manifest)(room, false)
        .then(
          () => (room.dropped ? freeRoom(room) : this.pictures()),
          () => undefined,
        )
        .finally(() => this.roomsLoading--);
      return;
    }
    room.loading = readRoom(assets.manifest, room)
      .then(
        () => {
          if (room.dropped) freeRoom(room);
          else this.window = { x0: 0, x1: -1, y0: 0, y1: -1 };
        },
        // Missing pages: the room stays unlaid (and isn't asked for again).
        () => undefined,
      )
      .finally(() => this.roomsLoading--);
  }

  /**
   * Lets go of the art of rooms on the ground that haven't been near for ROOM_KEEP seconds, unless pieces of one are still
   * on the field (HOR-523): a plot a blend has reached keeps its old room's pieces, unmarked as near, until the next
   * set's room is in to take their place, and they fade out after. Freed under them, they drew as black boxes.
   */
  private dropFarRooms(world: World) {
    const { rooms } = this.drawn();
    for (const set of [this.set, this.next?.set]) {
      for (const room of set?.rooms ?? []) if (room.pieces && world.time - room.used > ROOM_KEEP && !rooms.has(room)) freeRoom(room);
    }
  }

  /** The sets and rooms whose art the pieces on the field draw: laid in the cells, or fading out, and the wells standing. */
  private drawn() {
    const sets = new Set<SetArt>();
    const rooms = new Set<RoomArt>();
    const note = (p: Placed) => {
      if (p.set) sets.add(p.set);
      if (p.room) rooms.add(p.room);
    };
    for (const cell of this.cells.values()) cell.placed.forEach(note);
    this.vanishing.forEach(note);
    // A well left behind in the last area (HOR-5051) holds its set.
    const wells = this.wells.drawing;
    if (wells.size) for (const set of this.assets?.ready.values() ?? []) if (set?.well && wells.has(set.well)) sets.add(set);
    return { sets, rooms };
  }

  private place(world: World, p: Placement, set: SetArt | null): Placed {
    const { prop, kind } = p;
    const z = p.z ?? (kind.flat ? GROUND_Z + 2 : p.y);
    const sprite = new Sprite(prop.frames[0]);
    sprite.anchor.set(prop.anchorX, prop.anchorY);
    sprite.position.set(p.x, p.y);
    sprite.zIndex = z;
    if (p.alpha !== undefined) sprite.alpha = p.alpha;
    world.layer.addChild(sprite);
    const glow = prop.glow ? glowSprite(world, prop.glow, p.x, p.y, z) : null;
    const placed: Placed = { ...p, set, sprite, glow, phase: hash(Math.round(p.x), Math.round(p.y), 17) * 10, shown: 1, see: 1 };
    // Opened before, it lies open: the last frame of its opening.
    if (prop.opens && set && this.opened.has(containerKey(set, p))) showOpening(placed, -Infinity, 0);
    return placed;
  }

  /** What the automap draws of the scenery laid out (automap.ts): what blocks the way, and the preset rooms' walls. */
  landmarks(): Landmark[] {
    const out: Landmark[] = [];
    for (const cell of this.cells.values()) {
      for (const p of cell.placed) {
        if (p.kind.block > 0) out.push({ x: p.x, y: p.y, block: p.kind.block, wall: false });
        // A room's walls stand on its tiles' middles (tools/presets.ts); its roofs lie over them (z set).
        else if (p.kind === ROOM_STANDING && p.z === undefined) out.push({ x: p.x, y: p.y, block: 0, wall: true });
      }
    }
    return out;
  }

  /** The preset rooms laid out (automap.ts draws their D2 cels): each one's DS1, the tile its first cell is on, its size. */
  rooms(): LaidRoom[] {
    const out: LaidRoom[] = [];
    for (const [key, cell] of this.cells) {
      // Plots are keyed below zero (layout()).
      if (key >= 0 || !cell.set?.plan || cell.placed.length === 0) continue;
      const k = -1 - key;
      const site = siteOf(cell.set.plan, Math.floor(k / 0x10000) - 0x8000, (k % 0x10000) - 0x8000);
      const def = site && cell.set.rooms[site.room]?.def;
      if (site && def?.file) out.push({ file: def.file, tx: site.tx, ty: site.ty, width: def.width, height: def.height });
    }
    return out;
  }

  /** Re-lists what's laid out by what it needs each frame. */
  private index() {
    this.laidOut++;
    this.animated = [];
    this.obstacles = [];
    this.standing = [];
    this.closed = [];
    this.roomLights = [];
    for (const cell of this.cells.values()) {
      for (const p of cell.placed) {
        if (p.lights) this.roomLights.push(p);
        if (p.prop.opens && p.openedAt === undefined) this.closed.push(p);
        if (p.prop.frames.length > 1 && p.openedAt === undefined) this.animated.push(p);
        if (p.kind.block > 0) this.obstacles.push(p);
        if (!p.kind.flat) this.standing.push(p);
      }
    }
  }

  /** Fades in what a blend laid and out what it took away (destroyed once gone). */
  private fade(dt: number) {
    const step = dt / SWAP_FADE;
    if (this.appearing.length) {
      this.appearing = this.appearing.filter((p) => {
        if (p.sprite.destroyed) return false;
        p.shown = Math.min(1, p.shown + step);
        showAlpha(p);
        return p.shown < 1;
      });
    }
    if (this.vanishing.length) {
      this.vanishing = this.vanishing.filter((p) => {
        if (p.sprite.destroyed) return false;
        p.shown = Math.max(0, p.shown - step);
        showAlpha(p);
        if (p.shown > 0) return true;
        destroy(p);
        return false;
      });
    }
  }

  private animate(world: World) {
    if (this.opening.length) this.opening = this.opening.filter((p) => !p.sprite.destroyed && showOpening(p, p.openedAt!, world.time));
    // A page never drawn (a replay's, drawless.ts): the props' frames and see-through are only what's drawn of them, and
    // nothing that plays reads them (HOR-8382; each piece's `see` and `lifted` feed its alpha alone).
    if (isDrawless()) return;
    for (const p of this.animated) {
      if (p.openedAt !== undefined) continue;
      const frame = frameAt(p.prop, world.time + p.phase);
      p.sprite.texture = p.prop.frames[frame];
      if (p.glow && p.prop.glow) p.glow.texture = p.prop.glow.frames[frame % p.prop.glow.frames.length];
    }
    // What she walks behind goes see-through (seeThrough.ts), a preset room's walls and roofs as the tiles they are; the
    // roof of a building she's inside isn't drawn at all, as D2 lifts it (roofs.ts, HOR-1311).
    const { player } = world;
    const lifted = liftedRoofs(this.standing, player, (p) => p.roof);
    for (const p of this.standing) {
      // A room's objects are sprites, as the scattered ones are; its walls and roofs are tiles.
      const see = seeStep(p.see, coversHero(p.prop, p.x, p.y, p.sprite.zIndex, player, (!!p.room && p.kind.name === 'room') || !!p.tiled));
      const lift = p.roof !== undefined && lifted.has(p.roof);
      if (see === p.see && lift === !!p.lifted) continue;
      p.see = see;
      p.lifted = lift;
      showAlpha(p);
    }
  }

  /**
   * (x, y), or the nearest spot `room` clear of every blocking prop's footprint (HOR-721, HOR-733): where a drop, a
   * portal or a smith goes, so nothing lands inside a statue or a tree the hero is pushed out of and can't reach.
   */
  openSpot(x: number, y: number, room = 0) {
    const spot = { x, y };
    // The standing wells' floor circles (HOR-5776), read once for the passes and the ring search.
    const wells = this.wells.footprints;
    // A spot pushed out of one footprint can land in its neighbour's: a few passes settle it.
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const o of this.obstacles) if (pushOut(spot, o, o.kind.block + room)) moved = true;
      // And a standing well's floor circle (HOR-5776), which pushes her out as she walks: gear that fell inside it lay
      // out of her reach for good.
      for (const w of wells) if (pushOut(spot, w, w.block + room)) moved = true;
      if (!moved) return spot;
    }
    // Wedged between props too close for it to fit: the nearest clear spot on rings out from where it was asked for.
    const open = (p: { x: number; y: number }) =>
      this.obstacles.every((o) => SimMath.hypot(p.x - o.x, (p.y - o.y) * FLOOR_Y) >= o.kind.block + room) &&
      wells.every((w) => SimMath.hypot(p.x - w.x, (p.y - w.y) * FLOOR_Y) >= w.block + room);
    for (let r = 8; r <= 400; r += 8) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const p = { x: x + SimMath.cos(a) * r, y: y + (SimMath.sin(a) * r) / FLOOR_Y };
        if (open(p)) return p;
      }
    }
    return spot;
  }

  /**
   * Where something the hero must walk onto goes (a chest, gear: HOR-858, HOR-897): (x, y) or the nearest spot a body
   * of `body` can stand on, and one she can walk to from `from`. openSpot alone keeps it out of every footprint, but a
   * pocket ringed by rocks too close for her to pass between (a clump of Stony Field's or the Dark Wood's) is clear of
   * all of them and still out of reach: from there it moves to the nearest spot she can get to.
   */
  reachableSpot(x: number, y: number, from: { x: number; y: number }, body: number) {
    const spot = this.openSpot(x, y, body);
    // Nothing near enough to wall it in.
    if (!this.obstacles.some((o) => floorDistance(o, spot.x, spot.y) < o.kind.block + body + REACH_POCKET)) return spot;
    const near = this.obstacles.filter((o) => floorDistance(o, spot.x, spot.y) < floorDistance(from, spot.x, spot.y) + REACH_AROUND * 2 + o.kind.block + body);
    const open = (p: { x: number; y: number }) => near.every((o) => floorDistance(o, p.x, p.y) >= o.kind.block + body);
    const start = this.openSpot(from.x, from.y, body);
    // From the spot toward her: a pocket is soon walked through, an open floor soon crossed.
    const pocket = walkToward(spot, start, open, REACH_AROUND);
    if (pocket.way !== 'walledIn') return spot;
    // Walled in: on rings out from it past the pocket (as openSpot looks), the nearest open spot she can walk to.
    for (let r = pocket.reach + REACH_STEP; r <= pocket.reach + REACH_AROUND; r += REACH_STEP) {
      const around = Math.max(8, Math.round((Math.PI * 2 * r) / REACH_STEP));
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        const p = { x: spot.x + SimMath.cos(a) * r, y: spot.y + (SimMath.sin(a) * r) / FLOOR_Y };
        if (open(p) && walkToward(p, start, open, REACH_AROUND).way !== 'walledIn') return p;
      }
    }
    return spot;
  }

  /**
   * Which way `e` walks to `to` round the blocking props (HOR-8154), a unit step on screen: straight while no prop lies
   * within DETOUR_LOOK of it on the straight way; else toward the nearer edge of the group of props joined to the first
   * in its way (those too close for its body to pass between), as it sees them, and past it by DETOUR_MARGIN. The side it
   * takes it keeps while a prop is in its way (`detours`), so it doesn't turn back as the nearer edge changes on the way,
   * and collide slides it round that side too. A group it would turn past DETOUR_MOST to go round (a field of rocks all
   * but ringing it) it walks at as before, sliding. Collide's slide alone, toward the hero round the one prop it touched,
   * wedged it for good between two side by side with her behind them: a wall's pieces, a clump of rocks (the Crush
   * Beasts of the beta's report: held 33 s against Act V's rocks by a hero standing past them).
   */
  aroundProps(e: Enemy, to: { x: number; y: number }): { x: number; y: number } {
    const fx = to.x - e.x;
    const fy = (to.y - e.y) * FLOOR_Y;
    // A unit step on screen, as enemies.ts walks it: straight at her, at its full pace whichever way it goes.
    const d = SimMath.hypot(to.x - e.x, to.y - e.y) || 1;
    const straight = { x: (to.x - e.x) / d, y: (to.y - e.y) / d };
    if (this.obstacles.length === 0 || !heldByProps(e)) return straight;
    // Worked out only past the way straight at her (HOR-8382: most monsters, every tick).
    const far = SimMath.hypot(fx, fy) || 1;
    const body = e.radius * 0.7;
    const room = (o: Placed) => o.kind.block + body + DETOUR_MARGIN;
    // Its way ends where it's in reach of her, not on her: a prop she stands beside is in the way only of one coming at
    // her from its far side. Counted to her middle, every monster coming at a hero standing by a rock went round it,
    // from whatever side, and a tier's waves fell a fifth slower.
    const look = Math.min(far - (e.radius + DETOUR_REACH), DETOUR_LOOK);
    if (look <= 0) return straight;
    // The first prop on the way within its look, by where the way enters its footprint.
    let first: Placed | null = null;
    let firstAt = Infinity;
    for (const o of this.obstacles) {
      const r = room(o);
      const ox = o.x - e.x;
      const oy = (o.y - e.y) * FLOOR_Y;
      if (Math.abs(ox) > look + r || Math.abs(oy) > look + r) continue;
      const along = (ox * fx + oy * fy) / far;
      const across = (ox * fy - oy * fx) / far;
      if (Math.abs(across) >= r) continue;
      const half = Math.sqrt(r * r - across * across);
      if (along + half < 0 || along - half > look) continue;
      if (along - half < firstAt) {
        firstAt = along - half;
        first = o;
      }
    }
    if (!first) {
      this.detours.delete(e);
      return straight;
    }
    // The group joined to it: props too close for its body to pass between (as collide holds it), within DETOUR_GROUP.
    const near = this.obstacles.filter((o) => floorDistance(o, e.x, e.y) < DETOUR_GROUP + room(o));
    const group = [first];
    const joined = new Set([first]);
    for (let i = 0; i < group.length; i++) {
      const g = group[i];
      for (const o of near) {
        if (joined.has(o) || floorDistance(o, g.x, g.y) >= o.kind.block + g.kind.block + 2 * body) continue;
        joined.add(o);
        group.push(o);
      }
    }
    // The group's edges as it sees them, as turns from its way: the most to its left and to its right.
    let left = -Infinity;
    let right = Infinity;
    for (const o of group) {
      const ox = o.x - e.x;
      const oy = (o.y - e.y) * FLOOR_Y;
      const apart = SimMath.hypot(ox, oy);
      const r = room(o);
      const turn = SimMath.atan2((fx * oy - fy * ox) / far, (fx * ox + fy * oy) / far);
      const wide = apart > r ? SimMath.atan2(r, Math.sqrt(apart * apart - r * r)) : Math.PI / 2;
      left = Math.max(left, turn + wide);
      right = Math.min(right, turn - wide);
    }
    const side = this.detours.get(e) ?? (left < -right ? 1 : -1);
    const turn = side > 0 ? left : right;
    if (Math.abs(turn) > DETOUR_MOST) {
      this.detours.delete(e);
      return straight;
    }
    this.detours.set(e, side);
    const a = SimMath.atan2(fy, fx) + turn;
    const ux = SimMath.cos(a);
    const uy = SimMath.sin(a) / FLOOR_Y;
    const n = SimMath.hypot(ux, uy) || 1;
    return { x: ux / n, y: uy / n };
  }

  /**
   * Pushes the player and walking monsters out of blocking props, whose footprints are circles on the isometric
   * floor (ellipses twice as wide as tall on screen); monsters slide round toward the player instead of sticking.
   */
  private collide(world: World, dt: number) {
    if (this.obstacles.length === 0) return;
    const { player } = world;
    for (const o of this.obstacles) pushOut(player, o, o.kind.block + player.radius);
    for (const e of world.enemies) {
      if (!heldByProps(e)) continue;
      for (const o of this.obstacles) {
        const n = pushOut(e, o, o.kind.block + e.radius * 0.7);
        if (!n) continue;
        // Slide along the edge (on the floor): round the side it's going round the props by (aroundProps: one it passes
        // on its left it circles clockwise), else whichever way round is shorter to the player.
        const detour = this.detours.get(e);
        const side = detour ? -detour : Math.sign(-n.y * (player.x - e.x) + n.x * (player.y - e.y) * FLOOR_Y) || 1;
        const step = e.speed * SLIDE * dt;
        e.x += -n.y * side * step;
        e.y += (n.x * side * step) / FLOOR_Y;
        e.sprite.position.set(e.x, e.y);
        e.sprite.zIndex = e.y;
      }
    }
  }

  /**
   * Lays the act's braziers and torches from their cells as they come near the player, and takes them away again once
   * well off-screen. They're scenery: nothing hits them, and they drop nothing (HOR-688).
   */
  private updateLights(world: World, art: ActArt) {
    if (art.lights.length === 0) return;
    const { player } = world;
    // Laid just past the screen's edge (its own, HOR-1650: lights are only seen); taken away a bit farther out.
    const view = world.screen ?? world.view;
    const inX = view.halfW + LIGHT_SPAWN;
    const inY = view.halfH + LIGHT_SPAWN;
    const outX = view.halfW + LIGHT_DROP;
    const outY = view.halfH + LIGHT_DROP;
    for (const [key, light] of this.lights) {
      const { sprite } = light;
      if (Math.abs(sprite.x - player.x) > outX || Math.abs(sprite.y - player.y) > outY) {
        removeLight(light);
        this.lights.delete(key);
      } else {
        const frame = frameAt(light.prop, world.time + light.phase);
        sprite.texture = light.prop.frames[frame];
        if (light.glow && light.prop.glow) light.glow.texture = light.prop.glow.frames[frame % light.prop.glow.frames.length];
        // A brazier she walks behind goes see-through too (seeThrough.ts).
        const see = seeStep(light.see, coversHero(light.prop, sprite.x, sprite.y, sprite.zIndex, player));
        if (see !== light.see) {
          light.see = see;
          sprite.alpha = see;
          if (light.glow) light.glow.alpha = see;
        }
      }
    }
    const seed = (this.act + 1) * 104729 + LIGHT_SEED;
    const lx0 = Math.floor((player.x - inX) / LIGHT_CELL);
    const lx1 = Math.floor((player.x + inX) / LIGHT_CELL);
    const ly0 = Math.floor((player.y - inY) / LIGHT_CELL);
    const ly1 = Math.floor((player.y + inY) / LIGHT_CELL);
    for (let lx = lx0; lx <= lx1; lx++) {
      for (let ly = ly0; ly <= ly1; ly++) {
        const key = cellKey(lx, ly);
        if (this.lights.has(key) || this.dark.has(key) || hash(lx, ly, seed) >= LIGHT_CHANCE) continue;
        const x = (lx + 0.2 + 0.6 * hash(lx, ly, seed + 1)) * LIGHT_CELL;
        const y = (ly + 0.2 + 0.6 * hash(lx, ly, seed + 2)) * LIGHT_CELL;
        if (Math.abs(x - player.x) > inX || Math.abs(y - player.y) > inY) continue;
        if (this.blocked(x, y, LIGHT_ROOM, true)) {
          this.dark.add(key);
          continue;
        }
        const prop = art.lights[Math.floor(hash(lx, ly, seed + 3) * art.lights.length)];
        const sprite = new Sprite(prop.frames[0]);
        sprite.anchor.set(prop.anchorX, prop.anchorY);
        sprite.position.set(x, y);
        sprite.zIndex = y;
        world.layer.addChild(sprite);
        const glow = prop.glow ? glowSprite(world, prop.glow, x, y, y) : null;
        this.lights.set(key, { sprite, prop, glow, phase: hash(lx, ly, seed + 4) * 10, see: 1 });
      }
    }
  }

  /**
   * Lays barrels and urns from their cells as they come near the player, and takes them away again (unbroken, no loot)
   * once well off-screen; kicked open, a cell stays empty for the rest of the act. These were the braziers' and torches'
   * cells, at the same spots, when those broke for loot (HOR-688): the stream of breakables on her way, and its potions,
   * gold and gem-pulling scrolls, is as it was.
   */
  private updateBreakables(world: World) {
    const { player, view } = world;
    const inX = view.halfW + LIGHT_SPAWN;
    const inY = view.halfH + LIGHT_SPAWN;
    const outX = view.halfW + LIGHT_DROP;
    const outY = view.halfH + LIGHT_DROP;
    for (const [key, enemy] of this.breakables) {
      if (enemy.dead) {
        // Kicked open by the hero (kick.ts; combat.ts drops its loot), or taken by the monster recycler.
        if (enemy.life <= 0) this.broken.add(key);
        this.breakables.delete(key);
      } else if (Math.abs(enemy.x - player.x) > outX || Math.abs(enemy.y - player.y) > outY) {
        removeBreakable(enemy);
        this.breakables.delete(key);
      }
    }
    const seed = (this.act + 1) * 104729;
    const lx0 = Math.floor((player.x - inX) / LIGHT_CELL);
    const lx1 = Math.floor((player.x + inX) / LIGHT_CELL);
    const ly0 = Math.floor((player.y - inY) / LIGHT_CELL);
    const ly1 = Math.floor((player.y + inY) / LIGHT_CELL);
    for (let lx = lx0; lx <= lx1; lx++) {
      for (let ly = ly0; ly <= ly1; ly++) {
        const key = cellKey(lx, ly);
        if (this.breakables.has(key) || this.broken.has(key) || hash(lx, ly, seed) >= LIGHT_CHANCE) continue;
        const x = (lx + 0.2 + 0.6 * hash(lx, ly, seed + 1)) * LIGHT_CELL;
        const y = (ly + 0.2 + 0.6 * hash(lx, ly, seed + 2)) * LIGHT_CELL;
        if (Math.abs(x - player.x) > inX || Math.abs(y - player.y) > inY) continue;
        if (this.blocked(x, y, LIGHT_ROOM, true)) {
          this.broken.add(key);
          continue;
        }
        this.breakables.set(key, spawnEnemy(world, hash(lx, ly, seed + 3) < 0.5 ? 'barrel' : 'urn', x, y));
      }
    }
  }

  /**
   * D2's containers among the scenery laid out (PropArt.opens, HOR-1117): each not yet opened gets a kickable prop at its
   * feet while it's as near as a barrel would be (kick.ts kicks it as she walks into it), drawn by the piece itself. Kicked
   * open (combat.ts drops its loot: pickups.ts dropContainerLoot), the piece plays D2's opening and lies open for the rest
   * of the act. Off the field, or its cell gone, its prop goes unopened. They come on top of the barrels and urns the
   * Director keeps near (stage.ts placeProps counts only those).
   */
  private updateContainers(world: World) {
    const { player, view } = world;
    for (const [p, enemy] of this.containers) {
      if (enemy.dead) {
        this.containers.delete(p);
        if (enemy.life <= 0 && !p.sprite.destroyed && p.set) this.open(world, p, p.set);
      } else if (p.sprite.destroyed || p.shown < 1 || Math.abs(enemy.x - player.x) > view.halfW + LIGHT_DROP || Math.abs(enemy.y - player.y) > view.halfH + LIGHT_DROP) {
        removeBreakable(enemy);
        this.containers.delete(p);
      }
    }
    // Tristram laid as D2's map (HOR-2032) has no scattered scenery.
    if (world.walls) return;
    const inX = view.halfW + LIGHT_SPAWN;
    const inY = view.halfH + LIGHT_SPAWN;
    for (const p of this.closed) {
      if (p.openedAt !== undefined || p.shown < 1 || p.sprite.destroyed || this.containers.has(p)) continue;
      if (Math.abs(p.x - player.x) > inX || Math.abs(p.y - player.y) > inY) continue;
      const enemy = spawnEnemy(world, 'container', p.x, p.y);
      // The piece draws it; the prop is only what the kick finds, as wide as what the piece keeps her out of.
      enemy.sprite.visible = false;
      enemy.anims = {};
      enemy.radius = Math.max(enemy.radius, p.kind.block);
      enemy.opens = p.prop.opens!.fn;
      this.containers.set(p, enemy);
    }
  }

  /** Plays a container's opening, with D2's sound for its kind, and keeps it open for the act. */
  private open(world: World, p: Placed, set: SetArt) {
    this.opened.add(containerKey(set, p));
    showOpening(p, world.time, world.time);
    this.opening.push(p);
    this.closed = this.closed.filter((c) => c !== p);
    const sound = OPEN_SOUNDS[p.prop.opens!.fn];
    if (sound) play(sound, { at: p });
    // A rat nest, a cocoon or an evil urn lets its critters loose as its opening ends, as D2's client does (HOR-4957).
    const kind = p.prop.opens!.critters;
    const look = kind ? this.assets?.manifest.acts[this.act + 1]?.critters?.[kind] : undefined;
    if (look) {
      const { art } = p.prop.opens!;
      schedule(world, art.fps > 0 ? art.frames.length / art.fps : 0, () => {
        if (this.world === world) this.critters.release(world.layer, look, p.x, p.y, (x, y) => !this.blocked(x, y, CRITTER_ROOM));
      });
    }
  }

  /** Takes the area's scenery and the act's lights off the field (a new act, or the run restarted). */
  private clear() {
    for (const cell of this.cells.values()) for (const p of cell.placed) destroy(p);
    for (const p of this.vanishing) destroy(p);
    this.cells.clear();
    this.animated = [];
    this.obstacles = [];
    this.laidBlocks = [];
    this.standing = [];
    this.appearing = [];
    this.vanishing = [];
    for (const light of this.lights.values()) removeLight(light);
    this.lights.clear();
    for (const enemy of this.breakables.values()) removeBreakable(enemy);
    this.breakables.clear();
    for (const enemy of this.containers.values()) removeBreakable(enemy);
    this.containers.clear();
    this.critters.clear();
    this.wells.clear();
    this.closed = [];
    this.roomLights = [];
    this.opening = [];
    this.window = { x0: 0, x1: -1, y0: 0, y1: -1 };
  }

  /** Once whatever faded out of the sets left behind is gone, frees their art (all but the current, next and upcoming). */
  private scheduleUnload(world: World) {
    const assets = this.assets;
    if (!assets) return;
    schedule(world, UNLOAD_DELAY, () => {
      if (this.world !== world) return;
      const keep = new Set([this.setName, this.next?.name, this.upcoming]);
      // A set whose pieces are still on the field (HOR-523: a plot whose next room is still loading keeps the last set's
      // room) waits for another look.
      const { sets } = this.drawn();
      let held = false;
      for (const name of [...assets.sets.keys()]) {
        if (keep.has(name)) continue;
        const art = assets.ready.get(name);
        if (art && sets.has(art)) held = true;
        else this.unloadSet(name);
      }
      if (held) this.scheduleUnload(world);
    });
  }

  /** Frees an act's atlas pages once nothing draws them. */
  private unloadAct(act: number) {
    const assets = this.assets;
    const loading = assets?.acts.get(act);
    if (!assets || !loading) return;
    assets.acts.delete(act);
    void unloadPages(assets.manifest.acts[act]?.pages.map((file) => d2Url(file)) ?? [], loading.then(destroyTextures));
  }

  /** Frees a set's atlas pages once nothing draws them. */
  private unloadSet(name: string) {
    const assets = this.assets;
    const loading = assets?.sets.get(name);
    if (!assets || !loading) return;
    assets.sets.delete(name);
    assets.ready.delete(name);
    void unloadPages(assets.manifest.sets[name]?.pages.map((file) => d2Url(file)) ?? [], loading.then(destroyTextures));
    // Its rooms go with it, and any still loading as they land.
    void loading.then((set) => {
      for (const room of set?.rooms ?? []) {
        room.dropped = true;
        freeRoom(room);
      }
    });
  }
}

function destroyTextures(art: { textures: Texture[] } | null) {
  for (const texture of art?.textures ?? []) texture.destroy(false);
}

function glowSprite(world: World, glow: PropArt, x: number, y: number, z: number) {
  const sprite = new Sprite(glow.frames[0]);
  sprite.anchor.set(glow.anchorX, glow.anchorY);
  sprite.position.set(x, y);
  sprite.zIndex = z + 0.5;
  sprite.blendMode = 'add';
  world.layer.addChild(sprite);
  return sprite;
}

function destroy(p: Placed) {
  p.sprite.destroy();
  p.glow?.destroy();
}

/** Draws a piece at its own alpha (a room's shadow's), as far in as a blend has it, and see-through over the hero. */
function showAlpha(p: Placed) {
  p.sprite.alpha = p.lifted ? 0 : (p.alpha ?? 1) * p.shown * p.see;
  if (p.glow) p.glow.alpha = p.sprite.alpha;
}

/**
 * The sounds D2 plays as a container opens, by objects.txt OperateFn (HOR-1117): a casket's, sarcophagus's or tomb's lid
 * as a chest's, an urn's, jar's or basket's breaking as an urn's, a barrel's. A corpse, a stash or a log only has the
 * kick's.
 */
const OPEN_SOUNDS: Record<number, string> = { 1: 'pickup.chest', 3: 'urn.death', 4: 'pickup.chest', 5: 'barrel.death' };

/** Where a container lies in its set, which keeps it the same container as its cell is laid again. */
function containerKey(set: SetArt, p: { x: number; y: number }) {
  return `${set.seed}:${Math.round(p.x)}:${Math.round(p.y)}`;
}

/**
 * Draws a container's opening as far as it has played since `from` (once over, or opened before, its last frame), its
 * glow put out. Returns whether it's still playing.
 */
function showOpening(p: Placed, from: number, time: number) {
  const art = p.prop.opens!.art;
  const last = art.frames.length - 1;
  const frame = Math.min(last, Math.max(0, Math.floor((time - from) * (art.fps || 1))));
  p.openedAt = from;
  p.sprite.texture = art.frames[frame];
  p.sprite.anchor.set(art.anchorX, art.anchorY);
  if (p.glow) p.glow.visible = false;
  return frame < last && art.fps > 0;
}

/** Takes a light off the field without breaking it (no loot). */
function removeBreakable(enemy: Enemy) {
  if (enemy.dead) return;
  enemy.dead = true;
  enemy.sprite.destroy();
}

function removeLight(light: Light) {
  light.sprite.destroy();
  light.glow?.destroy();
}

/** Moves a body out to `min` from a prop's feet, measured on the floor; returns the floor normal if it had to. */
function pushOut(body: { x: number; y: number }, o: { x: number; y: number }, min: number) {
  const dx = body.x - o.x;
  const dy = (body.y - o.y) * FLOOR_Y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return null;
  const d = Math.sqrt(d2) || 1;
  const n = { x: d2 ? dx / d : 1, y: d2 ? dy / d : 0 };
  body.x = o.x + n.x * min;
  body.y = o.y + (n.y * min) / FLOOR_Y;
  return n;
}

/** A spot's distance from `a` on the floor (the isometric circle's). */
const floorDistance = (a: { x: number; y: number }, x: number, y: number) => SimMath.hypot(a.x - x, (a.y - y) * FLOOR_Y);

/**
 * Walks the floor best first from `start` toward `goal` in steps of REACH_STEP, on spots `open` allows and no farther
 * round than `around` past the straight way (reachableSpot): 'reached', 'walledIn' when every way is shut, or 'unsure'
 * past REACH_CELLS steps; and how far from `start` it got.
 */
function walkToward(start: { x: number; y: number }, goal: { x: number; y: number }, open: (p: { x: number; y: number }) => boolean, around: number) {
  const bound = floorDistance(goal, start.x, start.y) + around;
  const heap: { i: number; j: number; d: number }[] = [{ i: 0, j: 0, d: floorDistance(goal, start.x, start.y) }];
  const seen = new Set<number>([cellKey(0, 0)]);
  let reach = 0;
  for (let steps = 0; heap.length; steps++) {
    if (steps >= REACH_CELLS) return { way: 'unsure', reach };
    const { i, j, d } = popNearest(heap);
    if (d <= REACH_STEP * 1.5) return { way: 'reached', reach };
    reach = Math.max(reach, SimMath.hypot(i, j) * REACH_STEP);
    for (const [di, dj] of STEPS) {
      const ni = i + di;
      const nj = j + dj;
      const key = cellKey(ni, nj);
      if (seen.has(key)) continue;
      seen.add(key);
      const p = { x: start.x + ni * REACH_STEP, y: start.y + (nj * REACH_STEP) / FLOOR_Y };
      if (floorDistance(start, p.x, p.y) > bound) continue;
      if (open(p)) pushNearest(heap, { i: ni, j: nj, d: floorDistance(goal, p.x, p.y) });
    }
  }
  return { way: 'walledIn', reach };
}

/** A min-heap of steps by their distance to the spot (reachableSpot). */
function pushNearest(heap: { i: number; j: number; d: number }[], item: { i: number; j: number; d: number }) {
  heap.push(item);
  let k = heap.length - 1;
  while (k > 0) {
    const up = (k - 1) >> 1;
    if (heap[up].d <= heap[k].d) break;
    [heap[up], heap[k]] = [heap[k], heap[up]];
    k = up;
  }
}

function popNearest(heap: { i: number; j: number; d: number }[]) {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length) {
    heap[0] = last;
    let k = 0;
    for (;;) {
      const l = k * 2 + 1;
      const r = l + 1;
      let m = k;
      if (l < heap.length && heap[l].d < heap[m].d) m = l;
      if (r < heap.length && heap[r].d < heap[m].d) m = r;
      if (m === k) break;
      [heap[m], heap[k]] = [heap[k], heap[m]];
      k = m;
    }
  }
  return top;
}

function frameAt(prop: PropArt, time: number) {
  return prop.fps > 0 ? Math.floor(time * prop.fps) % prop.frames.length : 0;
}

// Packs a cell coordinate pair into one number; fine for |cx|, |cy| < 32768.
function cellKey(cx: number, cy: number) {
  return (cx + 0x8000) * 0x10000 + (cy + 0x8000);
}

/** A well-mixed value in [0, 1) for a cell and salt. */
function hash(x: number, y: number, salt: number) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Smooth value noise in [0, 1): groves where it's high, clearings where it's low. */
function noise(x: number, y: number, salt: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, salt + 99);
  const b = hash(ix + 1, iy, salt + 99);
  const c = hash(ix, iy + 1, salt + 99);
  const d = hash(ix + 1, iy + 1, salt + 99);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function pick(cumulative: number[], roll: number) {
  let i = 0;
  while (i < cumulative.length - 1 && roll >= cumulative[i]) i++;
  return i;
}
