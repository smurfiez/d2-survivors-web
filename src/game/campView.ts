// The Rogue Encampment drawn (HOR-1129, camp.ts): town.json's tiles (tools/extract-town.ts) laid as the acts' preset
// rooms are (scenery.ts): the floor and its shadows flat under everything, the walls standing by their cells, the roofs
// over whoever is under them; its objects (the waypoint, the stash, the bonfire, the torches, the banners) playing their
// loops, its people standing at their spots in their idle, turned to the hero as she comes near, and its chickens and
// cows (HOR-1295, campAnimals.ts) about theirs. The Dark Wanderer stands by its bonfire, the way between the two saves
// (HOR-3538), and in Hardcore's camp the graves of its fallen stand near him (campGraves.ts). Its art loads once and
// stays: a few MB, for the screen a player comes back to after every run.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { addAudio, addSoundRules, play, type AudioManifest } from './audio.ts';
import { blockedAt, BOARD, BOARD_ROOM, CAIN, CAMP_ROLES, closeWaysOut, DARK_WANDERER, decodeBlocked, GRAVE_ROOM, graveSpot, inGraveyardClutter, mirroredWalk, NPC_ROOM, openGraveyard, subtileAt, subtileCentre, walkable, type CampGrid, type Obstacle } from './camp.ts';
import type { Grave } from './campGraves.ts';
import type { MissileLight } from './missiles.ts';
import type { LadderArt } from './leaderboardPanel.ts';
import { Chicken, Cow, heard, MOO_VOLUME, type ChickenMode } from './campAnimals.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { WaypointCue } from './campCue.ts';
import { GROUND_Z, TOUCH } from './config.ts';
import { d2Url } from './d2url.ts';
import { describe, noteError } from './diagnostics.ts';
import { loadPage } from './ground.ts';
import { litFilter } from './monsterBar.ts';
import { preloadQuestLog, type QuestLogArt } from './questLogPanel.ts';
import { hardcore } from './saveMode.ts';
import { npcArt } from './smithView.ts';
import { animFrame, d2Direction, loadAnim, type Anim, type SheetInfo } from './sprites.ts';
import type { World } from './types.ts';
import { asset } from './ui.ts';
import type { WaypointArt } from './waypointPanel.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';
import type { LaidRoom, Landmark } from './automap.ts';
import type { MapLight } from './tristramView.ts';
import { liftedRoofs, roofBuildings } from './roofs.ts';

/** Where one look sits on the pages (tools/extract-scenery.ts PropSheet). */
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
  glow?: PropSheet;
}

type Layer = 'floor' | 'shadow' | 'wall' | 'roof';
export type CampObjectKind = 'waypoint' | 'stash' | 'bonfire' | 'torch' | 'banner' | 'board';

/** town.json (tools/extract-town.ts TownManifest). */
interface TownManifest {
  gap: number;
  file: string;
  width: number;
  height: number;
  pages: string[];
  sheets: PropSheet[];
  pieces: { layer: Layer; x: number; y: number; sheet: number }[];
  blocked: string;
  /** Its objects, with objects.txt's light where they give it (HOR-3538); none from a Town part before it. */
  objects: { kind: CampObjectKind; x: number; y: number; sheet: number; light?: MissileLight }[];
  npcs: { id: string; name: string; x: number; y: number; NU: SheetInfo }[];
  /** Its people's voices (HOR-1130), audio.json's way; absent from a Town part before it. */
  voices?: Record<string, { volume: number; variants: { file: string }[] }>;
  /** D2's waypoint panel (HOR-1131, waypointPanel.ts); absent from a Town part before it. */
  waypoint?: WaypointArt;
  /** Its chickens and cows at their spots, in the modes they play (HOR-1295); absent from a Town part before it. */
  animals?: ({ id: string; x: number; y: number; NU: SheetInfo } & Partial<Record<ChickenMode, SheetInfo>>)[];
  /** Their sounds (chicken.skill1, its cluck; cow.neutral, her moo), the voices' way. */
  animalSounds?: AudioManifest['sounds'];
  /** D2's Quest Log panel (HOR-1632, questLogPanel.ts); absent from a Town part before it. */
  questLog?: QuestLogArt;
  /** D2's "!" over a quest giver (HOR-2027, overlay.txt npcalert); absent from a Town part before it. */
  questAlert?: SheetInfo & QuestAlertPlay;
  /** The leaderboard's book (HOR-2716, camp.ts BOARD): its look among the sheets; absent from a Town part before it. */
  board?: { sheet: number };
  /** The leaderboard's window (HOR-2716, leaderboardPanel.ts): D2's ladder art; absent from a Town part before it. */
  ladder?: LadderArt;
  /** The Burial Grounds' gravestones (HOR-3538): their looks among the sheets; absent from a Town part before it. */
  graves?: number[];
  /** The graveyard's yard (HOR-3538): its clutter's cells and the subtiles only they block; absent before it. */
  yard?: { cells: [number, number][]; open: number[] };
}

/**
 * How D2 plays the quest giver's "!" (overlay.txt npcalert): a pulse at `fps`, then `wait` seconds on its first frame;
 * blended over the scene; `x`, `y` off her feet.
 */
interface QuestAlertPlay {
  fps: number;
  wait: number;
  blend: 'add' | 'normal';
  x: number;
  y: number;
}

/** The "!" loaded (CampArt alert). */
export interface QuestAlert extends QuestAlertPlay {
  anim: Anim;
}

/** An animal's modes, loaded: its neutral (NU) always, and the chicken's walk (WL) and flap (S1). */
type AnimalLooks = { NU: Anim } & Partial<Record<ChickenMode, Anim>>;

/**
 * The animals' sounds' volumes where D2's is none: sounds.txt has the cow's moo at 0, so D2 never lets her be heard
 * (campAnimals.ts MOO_VOLUME).
 */
const HEARD_HERE: Record<string, number> = { 'cow.neutral': MOO_VOLUME };
/** How near the hero (world units across and down) a walking chicken's place in the drawing order shows. */
const NEAR = { x: 96, y: 128 };
/** A moo at a time, as sounds.txt's Defer Inst drops one asked for while it plays; two chickens may cluck together. */
const ANIMAL_RULES = { 'chicken.skill1': { max: 2, gap: 0.2, jitter: 0.08 }, 'cow.neutral': { max: 1, gap: 1, jitter: 0.04 } };

/** One look ready to draw: its frames, anchored at its feet (or its cell's centre), and its additive glow. */
interface Look {
  frames: Texture[];
  anchorX: number;
  anchorY: number;
  fps: number;
  glow: Look | null;
}

/** The camp's art, loaded once. */
export interface CampArt {
  manifest: TownManifest;
  /** What blocks walking as the map has it: what its walls stand on. */
  map: CampGrid;
  /** Where the hero walks: the map's, with its ways out closed (camp.ts closeWaysOut, HOR-1222). */
  grid: CampGrid;
  looks: Look[];
  /** Each NPC's idle by id, or null where it didn't load. */
  npcs: Map<string, Anim | null>;
  /** Each animal's modes by id (chicken, cow), or null where they didn't load (HOR-1295). */
  animals: Map<string, AnimalLooks | null>;
  /** Deckard Cain's idle (HOR-1635, npcs.json cain2), or null where it didn't load. */
  cain: Anim | null;
  /**
   * The Dark Wanderer's idle and his one walk (HOR-3538, npcs.json darkwanderer), or null where his idle didn't load (a
   * Units part from before him): he doesn't stand then.
   */
  wanderer?: { NU: Anim; WL: Anim | null } | null;
  /** D2's "!" over a quest giver (HOR-2027), or null: a Town part from before it, or it didn't load. */
  alert?: QuestAlert | null;
}

/** D2 darkens the floor under a shadow tile by about half (scenery.ts SHADOW_ALPHA). */
const SHADOW_ALPHA = 0.5;
/** A roof covers whoever is under it (scenery.ts ROOF_LIFT). */
const ROOF_LIFT = 160;
/**
 * The height D2's "!" frames are drawn for (HOR-2097): monstats2.txt pixHeight, 80 for every person in the camp. The
 * "!" goes down by what her own figure stands short of it, so it sits as close over Akara's head (67) as over Cain's (79).
 */
export const ALERT_HEIGHT = 80;
/** Over the floor's names, as D2 prints a unit's name (smithView.ts NAME_Z). */
const NAME_Z = 100_001;
/** An NPC turns to the hero once she's this many world units off, as D2's turn to whoever comes up. */
const TURN_NEAR = 220;
/** The way the rogues on guard face: south, down the screen. */
const GUARD_FACING = { x: 0, y: 1 };
/**
 * The Dark Wanderer's stroll round his spot (CampNpc.wander, HOR-3538): at most this many subtiles out along each of the
 * floor's axes, standing between STROLL_WAIT's seconds each time (glancing about, GLANCE_FOR), and still while the hero
 * is within STROLL_HALT world units of him.
 */
export const STROLL_REACH = 2;
export const STROLL_WAIT = [3, 7] as const;
export const STROLL_HALT = 90;
/** Standing between strolls, she holds each glance (a turn of her idle to one side, or her rest) this many seconds. */
export const GLANCE_FOR = [1.5, 4] as const;
/** The hero's reach on screen (world units round her feet), for the walls she stands against. */
const HERO_BOX = { left: 30, right: 30, up: 100, down: 10 };
/** A wall's blocked subtiles this near the hero across the screen say which side of it she's on. */
const WALL_SIDE_REACH = 24;
/** How long a line one of the camp's people says stays over her head (HOR-1130), seconds: D2's overhead text's few. */
const SAY_FOR = 4;
/** The widest a line over a person's head runs, in font pixels: inside an upright phone's 360 px (HOR-2446). */
const SAY_WIDTH = 300;
/** A fingertip's slack round a person on touch, in world units (HOR-2442): her 40-unit body took taps on 25×38 px. */
const TAP_SLACK = 16;

let loading: Promise<CampArt | null> | null = null;
/** Why the camp's art last failed to load (HOR-8196); null when it loaded, or the town simply isn't extracted. */
let failed: string | null = null;

/**
 * town.json and its pages, once; null where the town wasn't extracted (an extraction from before HOR-1128), or where
 * its art failed to load (a picture that never came: HOR-8196), which is noted and tried again on the next call.
 */
export function loadCamp(): Promise<CampArt | null> {
  loading ??= readCamp().then(
    (art) => {
      failed = null;
      return art;
    },
    (error: unknown) => {
      failed = describe(error);
      noteError("the camp's art", error);
      loading = null;
      return null;
    },
  );
  return loading;
}

/** Why the camp's art failed to load last time it was asked (loadCamp), or null. */
export const campArtFailed = () => failed;

async function readCamp(): Promise<CampArt | null> {
  const response = await fetch(d2Url('town.json'));
  if (!response.ok) return null;
  const manifest = (await response.json()) as TownManifest;
  // Its people's voices join the game's sounds (HOR-1130), loaded as the camp lays out, and so do its animals' (HOR-1295).
  if (manifest.voices) addAudio({ sounds: manifest.voices, music: {} });
  if (manifest.animalSounds) {
    const sounds = Object.fromEntries(Object.entries(manifest.animalSounds).map(([key, sound]) => [key, sound.volume ? sound : { ...sound, volume: HEARD_HERE[key] ?? 0 }]));
    addAudio({ sounds, music: {} });
    addSoundRules(ANIMAL_RULES);
  }
  // The waypoint panel's few small pictures, ahead of its first opening (HOR-1131).
  const panel = manifest.waypoint;
  if (panel) for (const file of [panel.background, ...panel.tabs.flat(), ...panel.icons]) new Image().src = asset(file);
  // And the Quest Log's, which Cain opens (HOR-1637).
  if (manifest.questLog) preloadQuestLog(manifest.questLog);
  const pages = await Promise.all(manifest.pages.map((file) => loadPage(d2Url(file))));
  const cut = (sheet: PropSheet): Look => {
    const { frameWidth: w, frameHeight: h, columns } = sheet;
    const frames = Array.from({ length: sheet.frames }, (_, f) => {
      const frame = new Rectangle(sheet.x + (f % columns) * (w + manifest.gap), sheet.y + Math.floor(f / columns) * (h + manifest.gap), w, h);
      return new Texture({ source: pages[sheet.page].source, frame });
    });
    return { frames, anchorX: sheet.originX / w, anchorY: sheet.originY / h, fps: sheet.fps, glow: sheet.glow ? cut(sheet.glow) : null };
  };
  const looks = manifest.sheets.map(cut);
  const ids = [...new Set(manifest.npcs.map((n) => n.id))];
  const anims = await Promise.all(ids.map((id) => loadAnim(manifest.npcs.find((n) => n.id === id)!.NU).catch(() => null)));
  const animals = await loadAnimals(manifest.animals ?? []);
  const cain = await npcArt(CAIN.id);
  const [wandererIdle, wandererWalk] = await Promise.all([npcArt(DARK_WANDERER.id), npcArt(DARK_WANDERER.id, 'WL')]);
  const alert = manifest.questAlert ? await loadQuestAlert(manifest.questAlert) : null;
  const map = { width: manifest.width, height: manifest.height, blocked: decodeBlocked(manifest.blocked) };
  return {
    manifest,
    map,
    // Hardcore's camp clears the yard of the south corner for its graveyard (HOR-3538): its ground there is walkable.
    grid: hardcore() ? openGraveyard(closeWaysOut(map, manifest.file), manifest.yard?.open) : closeWaysOut(map, manifest.file),
    looks,
    npcs: new Map(ids.map((id, i) => [id, anims[i]])),
    animals,
    cain,
    wanderer: wandererIdle ? { NU: wandererIdle, WL: wandererWalk } : null,
    alert,
  };
}

let alertLoading: Promise<QuestAlert | null> | null = null;

/**
 * The "!" alone, out of the camp (HOR-3194: over Tyrael after Baal): town.json's questAlert, once, without the camp's
 * pages. Null where the Town part or its "!" isn't extracted.
 */
export function loadTownAlert(): Promise<QuestAlert | null> {
  alertLoading ??= fetch(d2Url('town.json'))
    .then((response) => (response.ok ? (response.json() as Promise<TownManifest>) : null))
    .then((manifest) => (manifest?.questAlert ? loadQuestAlert(manifest.questAlert) : null))
    .catch(() => null);
  return alertLoading;
}

/** The quest giver's "!" (HOR-2027), or null where it doesn't load: the camp goes on without it. */
async function loadQuestAlert({ fps, wait, blend, x, y, ...sheet }: SheetInfo & QuestAlertPlay): Promise<QuestAlert | null> {
  try {
    return { anim: await loadAnim(sheet), fps, wait, blend, x, y };
  } catch {
    return null;
  }
}

/**
 * The "!"'s frame `time` seconds after it came up (HOR-2027): its pulse at `fps`, then `wait` seconds on the first
 * frame, over and over, as D2 plays an overlay with a LoopWaitTime.
 */
export function alertFrame(time: number, frames: number, fps: number, wait: number) {
  const pulse = frames / fps;
  const t = time % (pulse + wait);
  return t < pulse ? Math.min(frames - 1, Math.floor(t * fps)) : 0;
}

/** Each animal's modes (HOR-1295), once an id: all of them, or null where one didn't load. */
async function loadAnimals(spots: NonNullable<TownManifest['animals']>) {
  const ids = [...new Set(spots.map((a) => a.id))];
  const sets = await Promise.all(
    ids.map(async (id): Promise<AnimalLooks | null> => {
      const spot = spots.find((a) => a.id === id)!;
      const modes = (['NU', 'WL', 'S1'] as const).filter((mode) => spot[mode]);
      try {
        const loaded = await Promise.all(modes.map((mode) => loadAnim(spot[mode]!)));
        return Object.fromEntries(modes.map((mode, i) => [mode, loaded[i]])) as AnimalLooks;
      } catch {
        return null;
      }
    }),
  );
  return new Map(ids.map((id, i) => [id, sets[i]]));
}

/** One of the camp's people at her spot. */
export class CampNpc {
  readonly id: string;
  readonly name: string;
  /** Her feet: where she stands, or where she has got to walking off (walkOff). */
  x: number;
  y: number;
  readonly sprite = new Sprite();
  /** Her name over her head, shown while the pointer is on her. */
  readonly label: WorldLabel | null;
  private anim: Anim | null;
  private time: number;
  /** Her height on screen, for the pointer. */
  readonly height: number;
  private lit = false;
  /** A line she says over her head (say), and how long it has left. */
  private line: { label: WorldLabel; left: number } | null = null;
  /** Where her name and her lines go (CampView's `names`): over the light's shade, as D2 prints names unlit. */
  private names: Container;
  /** The way she faces with nobody near: a guard's south, or her own (the Dark Wanderer's, to the fire). */
  private rest: { x: number; y: number };
  /** Her walk off, once she has set off (walkOff): its look, her way, and her speed in world units a second. */
  private walking: { anim: Anim; dx: number; dy: number; speed: number } | null = null;
  /**
   * Her stroll round her spot (wander): her walk and its speed, her spot, where she may stand, the obstacle she is, where
   * she's walking to (null standing), and how long she stands yet.
   */
  private stroll: {
    walk: Anim;
    speed: number;
    home: { x: number; y: number };
    canStand: (x: number, y: number) => boolean;
    random: () => number;
    obstacle: Obstacle | null;
    to: { x: number; y: number } | null;
    wait: number;
    /** Her glance standing: a turn of her idle's to the left (-1) or right (1) of her rest, or none, and for how long yet. */
    glance: number;
    glanceFor: number;
  } | null = null;

  constructor(layer: Container, id: string, name: string, x: number, y: number, anim: Anim | null, { names = layer, rest = GUARD_FACING }: { names?: Container; rest?: { x: number; y: number } } = {}) {
    this.names = names;
    this.rest = rest;
    this.id = id;
    this.name = name;
    this.x = x;
    this.y = y;
    this.anim = anim;
    // Neighbours out of step with each other.
    this.time = ((x * 7 + y * 13) % 997) / 100;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    layer.addChild(this.sprite);
    this.height = anim ? anim.frames[0][0].height * anim.anchorY : 76;
    if (anim) this.sprite.anchor.set(anim.anchorX, anim.anchorY);
    this.label = name ? worldLabel(name) : null;
    if (this.label) {
      this.label.position.set(x, y - this.height - 4);
      this.label.zIndex = NAME_Z;
      this.label.visible = false;
      names.addChild(this.label);
    }
  }

  /**
   * Her idle at D2's rate; near the hero she turns to her, a guard keeps her watch. Walking off, she walks; strolling
   * (wander), she walks a few steps now and then.
   */
  update(hero: { x: number; y: number }, dt: number) {
    const walk = this.walking;
    if (walk) {
      this.time += dt;
      this.moveTo(this.x + walk.dx * walk.speed * dt, this.y + walk.dy * walk.speed * dt);
      this.walkFrame(walk.anim, walk.dx, walk.dy);
      return;
    }
    if (this.strolls(hero, dt)) return;
    const anim = this.anim;
    if (!anim) return;
    this.sprite.anchor.set(anim.anchorX, anim.anchorY);
    this.sprite.scale.x = 1;
    this.time += dt;
    const near = this.name && Math.hypot(hero.x - this.x, hero.y - this.y) < TURN_NEAR;
    // Strolling's standing, she glances a turn of her idle's to one side or the other now and then (glance).
    const turn = ((this.stroll?.glance ?? 0) * 2 * Math.PI) / anim.directions;
    const rest = turn ? { x: this.rest.x * Math.cos(turn) - this.rest.y * Math.sin(turn), y: this.rest.x * Math.sin(turn) + this.rest.y * Math.cos(turn) } : this.rest;
    const facing = near ? { x: hero.x - this.x, y: hero.y - this.y } : rest;
    this.sprite.texture = animFrame(anim, d2Direction(facing.x, facing.y, anim.directions), this.time, anim.fps ?? 12.5);
  }

  /**
   * She walks off `way` (on the screen; the way she rests facing unless given), in `anim` (the Dark Wanderer's one walk, HOR-3538), at `speed` world units a
   * second, through whatever stands there: nobody talks to her again, and her name goes.
   */
  walkOff(anim: Anim, speed: number, way: { x: number; y: number } = this.rest) {
    const length = Math.hypot(way.x, way.y) || 1;
    this.walking = { anim, dx: way.x / length, dy: way.y / length, speed };
    this.time = 0;
    this.sprite.anchor.set(anim.anchorX, anim.anchorY);
    if (this.label) this.label.visible = false;
    this.light(false);
  }

  /**
   * She strolls round where she stands (the Dark Wanderer, HOR-3538; the owner, 27 Oct: "wanders a bit"), as D2's
   * townsfolk do: she stands a while (STROLL_WAIT), then walks in `walk` at `speed` world units a second to a spot at
   * most STROLL_REACH subtiles off her own along each of the floor's axes that `canStand` allows, and stands again. She
   * keeps still while the hero is near (STROLL_HALT) or the pointer is on her, so she's there to talk to, and `obstacle`
   * (hers in the camp's obstacles) goes where she goes.
   */
  wander(walk: Anim, speed: number, canStand: (x: number, y: number) => boolean, random: () => number, obstacle: Obstacle | null = null) {
    this.stroll = { walk, speed, home: { x: this.x, y: this.y }, canStand, random, obstacle, to: null, wait: this.standFor(random), glance: 0, glanceFor: GLANCE_FOR[0] };
  }

  /** Whether she's strolling there now (wander). */
  get strolling() {
    return !!this.stroll?.to;
  }

  /** How long she stands before her next few steps. */
  private standFor(random: () => number) {
    return STROLL_WAIT[0] + random() * (STROLL_WAIT[1] - STROLL_WAIT[0]);
  }

  /** A step of her stroll; true while she's walking, so her idle waits. */
  private strolls(hero: { x: number; y: number }, dt: number) {
    const stroll = this.stroll;
    if (!stroll) return false;
    const halt = this.lit || Math.hypot(hero.x - this.x, hero.y - this.y) < STROLL_HALT;
    if (halt) {
      // Stopped, she stands her whole wait again once she's left be.
      if (stroll.to) stroll.wait = this.standFor(stroll.random);
      stroll.to = null;
      return false;
    }
    if (!stroll.to) {
      stroll.glanceFor -= dt;
      if (stroll.glanceFor <= 0) {
        // From her rest a turn to one side or the other, and from a turn back to her rest.
        stroll.glance = stroll.glance ? 0 : stroll.random() < 0.5 ? -1 : 1;
        stroll.glanceFor = GLANCE_FOR[0] + stroll.random() * (GLANCE_FOR[1] - GLANCE_FOR[0]);
      }
      stroll.wait -= dt;
      if (stroll.wait > 0) return false;
      stroll.glance = 0;
      stroll.wait = this.standFor(stroll.random);
      stroll.to = this.strollTo(stroll);
      if (!stroll.to) return false;
    }
    const dx = stroll.to.x - this.x;
    const dy = stroll.to.y - this.y;
    const left = Math.hypot(dx, dy);
    const step = stroll.speed * dt;
    this.time += dt;
    if (step >= left) {
      this.moveTo(stroll.to.x, stroll.to.y);
      stroll.to = null;
      return false;
    }
    this.moveTo(this.x + (dx / left) * step, this.y + (dy / left) * step);
    this.walkFrame(stroll.walk, dx, dy);
    return true;
  }

  /** Where her next few steps go: a spot within STROLL_REACH of her own that she may stand on, or null (she stays). */
  private strollTo(stroll: NonNullable<CampNpc['stroll']>) {
    const reach = (r: number) => Math.round((r * 2 - 1) * STROLL_REACH);
    for (let tries = 0; tries < 6; tries++) {
      const ox = reach(stroll.random());
      const oy = reach(stroll.random());
      // A subtile along the floor's down-right axis is (16, 8) on the screen, down its down-left one (-16, 8).
      const to = { x: stroll.home.x + 16 * (ox - oy), y: stroll.home.y + 8 * (ox + oy) };
      if (Math.hypot(to.x - this.x, to.y - this.y) >= 16 && stroll.canStand(to.x, to.y)) return to;
    }
    return null;
  }

  /** She's at (x, y): her sprite, her name, her line and the obstacle she is go with her. */
  private moveTo(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    if (this.label) this.label.position.set(x, y - this.height - 4);
    if (this.line) this.line.label.position.set(x, y - this.height - 4);
    const obstacle = this.stroll?.obstacle;
    if (obstacle) {
      obstacle.x = x;
      obstacle.y = y;
    }
  }

  /**
   * A frame of `anim` walking (dx, dy) on the screen. A walk drawn facing one way (the Dark Wanderer's, north-east:
   * DARK_WANDERER `walk`) is mirrored when the step heads the other way across the screen (HOR-3821).
   */
  private walkFrame(anim: Anim, dx: number, dy: number) {
    const one = anim.directions === 1;
    this.sprite.anchor.set(anim.anchorX, anim.anchorY);
    this.sprite.scale.x = one && mirroredWalk(DARK_WANDERER.walk, dx) ? -1 : 1;
    this.sprite.texture = animFrame(anim, d2Direction(dx, dy, anim.directions), this.time, anim.fps ?? 25);
  }

  /** Whether she's walking off (walkOff). */
  get leaving() {
    return !!this.walking;
  }

  /**
   * Whether a world point is on her: her body over her feet, and with `touch` a fingertip's slack round it (HOR-2442),
   * for the camp's people, who stand apart (the heroes round the bonfire stand too close for it).
   */
  under(x: number, y: number, touch = false) {
    if (this.walking) return false;
    const slack = touch ? TAP_SLACK : 0;
    return Math.abs(x - this.x) <= 20 + slack && y <= this.y + 8 + slack && y >= this.y - this.height - slack;
  }

  /** Lit, as D2 lights the person under the cursor (HOR-1046's smith, HOR-1130): where a click would talk to her. */
  light(on: boolean) {
    if (on === this.lit || this.sprite.destroyed) return;
    this.lit = on;
    this.sprite.filters = on ? [litFilter()] : null;
  }

  /**
   * A line over her head for a few seconds, in D2's overhead white (Kashya's Soon™, HOR-1130); her name gives way. Wrapped
   * into even lines SAY_WIDTH wide, as D2 wraps its overhead text: on one line Akara's ran off both edges of an upright
   * phone (HOR-2446).
   */
  say(text: string) {
    this.line?.label.destroy();
    const label = worldLabel(text, 'white', SAY_WIDTH);
    label.position.set(this.x, this.y - this.height - 4);
    label.zIndex = NAME_Z;
    this.names.addChild(label);
    this.line = { label, left: SAY_FOR };
  }

  /** What she's saying, if anything (for the tests and the tools). */
  get saying() {
    return this.line ? this.line.label : null;
  }

  /** Her line runs out. */
  tick(dt: number) {
    const line = this.line;
    if (!line) return;
    line.left -= dt;
    if (line.left > 0 && !line.label.destroyed) return;
    if (!line.label.destroyed) line.label.destroy();
    this.line = null;
  }

  /** Her pieces, for the camp's going. */
  pieces() {
    return [this.sprite, ...(this.label ? [this.label] : []), ...(this.line ? [this.line.label] : [])];
  }
}

/**
 * A grave of Hardcore's fallen (HOR-3538, campGraves.ts): a Burial Grounds headstone at its spot (camp.ts graveSpot),
 * lit and named under the pointer as the camp's people are: her lines over it, the first (her level and class) in
 * D2's Hardcore red. Nothing to talk to.
 */
export class CampGrave {
  readonly x: number;
  readonly y: number;
  readonly sprite: Sprite;
  readonly labels: WorldLabel[];
  private lit = false;

  constructor(layer: Container, names: Container, grave: Grave, at: { x: number; y: number }, look: Look) {
    this.x = at.x;
    this.y = at.y;
    this.sprite = new Sprite(look.frames[0]);
    this.sprite.anchor.set(look.anchorX, look.anchorY);
    this.sprite.position.set(at.x, at.y);
    this.sprite.zIndex = at.y;
    layer.addChild(this.sprite);
    const top = at.y - this.sprite.texture.height * look.anchorY - 4;
    this.labels = grave.lines.map((text, i) => {
      const label = worldLabel(text, i === 0 ? 'red' : 'white');
      label.position.set(at.x, top - (grave.lines.length - 1 - i) * 16);
      label.zIndex = NAME_Z;
      label.visible = false;
      names.addChild(label);
      return label;
    });
  }

  /** Whether a world point is on its headstone's picture, or a fingertip's slack round it on a touch screen. */
  under(x: number, y: number, touch = TOUCH) {
    return onPicture(this.sprite, x, y, touch ? TAP_SLACK : 2);
  }

  /** Lit and named while the pointer is on it, as D2 lights what's under the cursor. */
  point(on: boolean) {
    if (on === this.lit || this.sprite.destroyed) return;
    this.lit = on;
    this.sprite.filters = on ? [litFilter()] : null;
    for (const label of this.labels) label.visible = on;
  }

  /** Whether it's lit and named now (for the tests and the tools). */
  get pointed() {
    return this.lit;
  }

  /** Its pieces, for the camp's going. */
  pieces() {
    return [this.sprite, ...this.labels];
  }
}

/**
 * One of the camp's chickens or cows (HOR-1295) on the layer: a chicken pecking, walking and flapping round its spot
 * (campAnimals.ts Chicken), clucking as it flaps; a cow standing in her idle, mooing now and then. D2 lets nobody
 * select either (monstats2.txt noSel): no light or name under the pointer, and nothing to talk to.
 */
export class CampAnimal {
  readonly id: string;
  readonly sprite = new Sprite();
  readonly chicken: Chicken | null;
  readonly cow: Cow | null;
  /** Where it stands as the camp lays out: its DS1 spot. */
  private readonly home: { x: number; y: number };
  private looks: AnimalLooks;
  /** The idle's own clock, neighbours out of step with each other. */
  private time: number;
  /** The look on the sprite, for its anchor. */
  private shown: Anim | null = null;
  /** The way it stands facing until it moves: the camera, as D2 spawns a monster (the cow's sheet has that way alone). */
  private readonly standing: number;

  constructor(layer: Container, id: string, x: number, y: number, looks: AnimalLooks, random: () => number = cosmeticRandom) {
    this.id = id;
    this.looks = looks;
    this.time = ((x * 7 + y * 13) % 997) / 100;
    this.standing = d2Direction(0, 1, looks.NU.directions);
    const flap = looks.S1 ? looks.S1.framesPerDirection / (looks.S1.fps ?? 25) : 0;
    // The chicken gets about, on its walk; the cow stands for good, as D2's Idle AI has her, and moos.
    this.chicken = id === 'chicken' && looks.WL ? new Chicken(x, y, { flap, velocity: looks.WL.velocity, random }) : null;
    this.cow = id === 'cow' ? new Cow(x, y, random) : null;
    this.home = { x, y };
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    layer.addChild(this.sprite);
    this.draw(looks.NU, this.standing, 0, true);
  }

  get x() {
    return this.chicken?.x ?? this.home.x;
  }

  get y() {
    return this.chicken?.y ?? this.home.y;
  }

  /**
   * A frame: it goes about its business round the hero, its sounds as loud as they reach her (campAnimals.ts heard).
   * `restack`: the layer's order changes this frame anyway (the hero's own did), so a chicken may take its new place in
   * it for nothing.
   */
  update(hero: { x: number; y: number }, dt: number, canWalk: (x: number, y: number) => boolean, restack = true) {
    if (this.sprite.destroyed) return;
    this.time += dt;
    const { chicken, cow } = this;
    if (!chicken) {
      const moo = cow?.step(dt, hero) ?? null;
      if (moo !== null) play('cow.neutral', { volume: moo });
      return this.draw(this.looks.NU, this.standing, this.time, true);
    }
    if (chicken.step(dt, hero, canWalk)) play('chicken.skill1', { volume: heard(Math.hypot(hero.x - chicken.x, hero.y - chicken.y)) });
    this.sprite.position.set(chicken.x, chicken.y);
    // Stacked by its subtile, as D2 sorts its units, not by the pixel, and while it walks only when that's free or
    // shows: any change of place in the layer's order has Pixi build the whole camp's draw list again, which a phone
    // felt every frame a chicken walked (HOR-1295). Near the hero, where the order shows, and once it stops, it takes it.
    const { sx, sy } = subtileAt(chicken.x, chicken.y);
    const z = subtileCentre(sx, sy).y;
    const near = Math.abs(hero.x - chicken.x) < NEAR.x && Math.abs(hero.y - chicken.y) < NEAR.y;
    if (z !== this.sprite.zIndex && (restack || near || chicken.mode === 'NU')) this.sprite.zIndex = z;
    const anim = this.looks[chicken.mode] ?? this.looks.NU;
    const direction = d2Direction(chicken.facing.x, chicken.facing.y, anim.directions);
    // Its flap plays once; its idle and its walk loop.
    if (chicken.mode === 'S1') this.draw(anim, direction, chicken.modeTime, false);
    else this.draw(anim, direction, chicken.mode === 'WL' ? chicken.modeTime : this.time, true);
  }

  private draw(anim: Anim, direction: number, time: number, loop: boolean) {
    if (anim !== this.shown) {
      this.shown = anim;
      this.sprite.anchor.set(anim.anchorX, anim.anchorY);
    }
    // Off the screen (cull.ts), its frames wait for it to come back into view.
    else if (!this.sprite.renderable) return;
    this.sprite.texture = animFrame(anim, direction, time, anim.fps ?? 12.5, loop);
  }

  /** A cow's moo now, a click on her: how loud it reaches the hero, or null (no cow, or out of earshot). */
  moo(hero: { x: number; y: number }) {
    const level = this.cow?.moo(hero) ?? null;
    if (level !== null) play('cow.neutral', { volume: level });
    return level;
  }

  /** Whether a world point is on her body, over her feet (her idle's height). */
  under(x: number, y: number) {
    const height = this.looks.NU.frames[0][0].height * this.looks.NU.anchorY;
    return Math.abs(x - this.x) <= 20 && y <= this.y + 8 && y >= this.y - height;
  }
}

/** The Christmas tree as the camp sees it (christmasTree.ts ChristmasTree): its feet, its height, a hit test, its picture. */
export interface CampTree {
  x: number;
  y: number;
  height: number;
  on(x: number, y: number): boolean;
  picture(): Sprite | null;
}
/** The tree's spot id, and its name over it. */
export const CHRISTMAS_TREE_SPOT = 'tree';
export const CHRISTMAS_TREE_NAME = 'Christmas Tree';

/** Someone or something in the camp a click talks to or opens (HOR-1130): a person by her id, the stash, the waypoint. */
export interface CampSpot {
  id: string;
  x: number;
  y: number;
}

/**
 * A wall or doodad standing in its cell: its sprite, its own draw order (its cell's middle), how far its picture reaches,
 * and the subtiles of its cell that block walking, where it stands on the floor.
 */
interface Wall {
  sprite: Sprite;
  z: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  footing: { x: number; y: number }[];
}

/** An object of the camp's, playing its loop. */
interface Placed {
  kind: CampObjectKind;
  x: number;
  y: number;
  look: Look;
  sprite: Sprite;
  glow: Sprite | null;
  phase: number;
}

/** The camp laid out in a world's layer, for one stay. */
/**
 * The torch's and the bonfire's light (HOR-3672): objects.txt 37 and 39 in ON, Lit2 19 in Red 255, Green 236, Blue 176,
 * the bonfire's Flicker on, flickering as a fire's zone does (lighting.ts). Kept here, not in town.json, so no player
 * extracts the Town part again for two rows' numbers.
 */
const CAMP_FIRE: Partial<Record<CampObjectKind, MissileLight>> = {
  torch: { radius: 19, color: 0xffecb0 },
  bonfire: { radius: 19, color: 0xffecb0, flicker: 4 },
};

export class CampView {
  readonly grid: CampGrid;
  readonly npcs: CampNpc[] = [];
  /** Its chickens and cows (HOR-1295): never in anyone's way, so none of the obstacles. */
  readonly animals: CampAnimal[] = [];
  /** The graves of Hardcore's fallen (HOR-3538), the newest first; none in Softcore's camp. */
  readonly graves: CampGrave[] = [];
  /** Where the camp's names and lines go: over the light's shade (Game.ts's labels), else the layer. */
  private readonly names: Container;
  /** The waypoint's middle, or null without one (the hero then can't leave but by the menu). */
  readonly waypoint: { x: number; y: number } | null;
  /** Where the NPCs stand in the way. */
  readonly obstacles: Obstacle[];
  /** Its bonfire's and torches' lights (HOR-3672), D2's, for the lighting as Tristram's fires (Lighting.fixed). */
  readonly lights: MapLight[] = [];
  private readonly floor = new Container();
  private readonly shade = new Container();
  private placed: Placed[] = [];
  private pieces: Sprite[] = [];
  private walls: Wall[] = [];
  private time = 0;
  private waypointLabel: WorldLabel | null = null;
  /** The waypoint's name stays up over it, not only under the pointer: till a player first takes it (HOR-1290). */
  nameWaypoint = false;
  /** The way out shown without a word till it's first taken (HOR-3760, campCue.ts): Game.ts updates it; null without a waypoint. */
  readonly cue: WaypointCue | null = null;
  /** The stash chest (HOR-1130): its spot, its name on hover; null where the map has none. */
  readonly stash: { x: number; y: number; placed: Placed; label: WorldLabel } | null = null;
  /** The leaderboard's book (HOR-2716, camp.ts BOARD): its spot, its name on hover; null with a Town part from before it. */
  readonly board: { x: number; y: number; placed: Placed; label: WorldLabel } | null = null;
  private waypointPlaced: Placed | null = null;
  /** The sprites lit under the pointer last frame. */
  private litNow: Sprite | null = null;
  /**
   * The Christmas tree (HOR-9089, christmasTree.ts), while it stands: a click brings it the stolen presents (Game.ts
   * talkToTree), its name over it on hover, as the stash's.
   */
  private tree: { x: number; y: number; at: CampTree; label: WorldLabel } | null = null;
  /** Where a chicken may go: where a hero may (camp.ts walkable, its people aside). */
  private readonly canWalk = (x: number, y: number) => walkable(this.grid, x, y);
  /** The hero's height on the screen last frame, NaN before the first. */
  private heroY = NaN;
  private readonly layer: Container;
  /** Its roof pieces, each with its building (roofs.ts): a tent's or a hut's roof is lifted while she's inside (HOR-1311). */
  private readonly roofs: { sprite: Sprite; x: number; y: number; building: string }[] = [];
  /** town.json's DS1 and its size in cells, for the automap (room). */
  private readonly file: string;
  private readonly size: { width: number; height: number };
  private readonly alertArt: QuestAlert | null;
  /** The "!" over each quest giver wearing it (HOR-2027), by her id, and how long it's been up. */
  private readonly bangs = new Map<string, { sprite: Sprite; time: number }>();

  /**
   * The camp's map as the automap lays it (HOR-2726): its DS1, its cell (0, 0) centred on world (0, 0) (extract-town.ts),
   * whose D2 town cels the automap draws, as Tristram's (tristramView.ts room).
   */
  get room(): LaidRoom {
    return { file: this.file, tx: 0, ty: 0, width: this.size.width, height: this.size.height };
  }

  /** The town's walls as the automap draws them, as Tristram's (tristramView.ts landmarks): Tab in the camp (HOR-2435). */
  landmarks(): Landmark[] {
    return this.walls.map((w) => ({ x: w.sprite.x, y: w.sprite.y, block: 0, wall: true }));
  }

  /**
   * `random`: the animals' (cosmetic: their walks and moos are seen and heard, nothing else). `cain`: Deckard Cain stands
   * at his spot (camp.ts CAIN), once the save says he's free (HOR-1635). `graves`: Hardcore's fallen, the newest first
   * (campGraves.ts graves, HOR-3538), each at its spot (camp.ts graveSpot). `names`: where the names over its people and
   * things go, which the light's shade doesn't darken (Game.ts's labels); the layer without one.
   */
  constructor(
    art: CampArt,
    world: World,
    random: () => number = cosmeticRandom,
    { cain = false, graves = [], graveyard = false, names: nameLayer, board = true }: { cain?: boolean; graves?: readonly Grave[]; graveyard?: boolean; names?: Container; board?: boolean } = {},
  ) {
    const { manifest, looks } = art;
    const { layer } = world;
    this.layer = layer;
    this.file = manifest.file;
    this.size = { width: manifest.width, height: manifest.height };
    this.names = nameLayer ?? layer;
    this.alertArt = art.alert ?? null;
    this.grid = art.grid;
    this.floor.zIndex = GROUND_Z;
    this.shade.zIndex = GROUND_Z + 1;
    this.shade.alpha = SHADOW_ALPHA;
    layer.addChild(this.floor, this.shade);
    for (const piece of manifest.pieces) {
      // Hardcore's camp clears the yard's clutter for its graveyard (HOR-3538, town.json's yard).
      if (graveyard && piece.layer !== 'floor' && inGraveyardClutter(piece.x, piece.y, manifest.yard?.cells)) continue;
      const look = looks[piece.sheet];
      const sprite = new Sprite(look.frames[0]);
      sprite.anchor.set(look.anchorX, look.anchorY);
      sprite.position.set(piece.x, piece.y);
      if (piece.layer === 'floor') this.floor.addChild(sprite);
      else if (piece.layer === 'shadow') this.shade.addChild(sprite);
      else {
        sprite.zIndex = piece.layer === 'roof' ? piece.y + ROOF_LIFT : piece.y;
        layer.addChild(sprite);
        this.pieces.push(sprite);
        if (piece.layer === 'wall') this.walls.push(wallOf(sprite, piece.x, piece.y, art.map));
        if (piece.layer === 'roof') this.roofs.push({ sprite, x: piece.x, y: piece.y, building: '' });
      }
    }
    roofBuildings(this.roofs).forEach((building, i) => (this.roofs[i].building = building));
    for (const o of manifest.objects) {
      const look = looks[o.sheet];
      const sprite = new Sprite(look.frames[0]);
      sprite.anchor.set(look.anchorX, look.anchorY);
      sprite.position.set(o.x, o.y);
      sprite.zIndex = o.y;
      layer.addChild(sprite);
      let glow: Sprite | null = null;
      if (look.glow) {
        glow = new Sprite(look.glow.frames[0]);
        glow.anchor.set(look.glow.anchorX, look.glow.anchorY);
        glow.position.set(o.x, o.y);
        glow.zIndex = o.y + 0.5;
        glow.blendMode = 'add';
        layer.addChild(glow);
      }
      this.placed.push({ kind: o.kind, x: o.x, y: o.y, look, sprite, glow, phase: ((o.x * 3 + o.y * 5) % 101) / 10 });
      const fire = CAMP_FIRE[o.kind];
      if (fire) this.lights.push({ x: o.x, y: o.y, light: fire });
    }
    const waypoint = manifest.objects.find((o) => o.kind === 'waypoint');
    this.waypoint = waypoint ? { x: waypoint.x, y: waypoint.y } : null;
    if (this.waypoint) {
      this.waypointLabel = worldLabel('Waypoint');
      this.waypointLabel.position.set(this.waypoint.x, this.waypoint.y - 60);
      this.waypointLabel.zIndex = NAME_Z;
      this.waypointLabel.visible = false;
      this.names.addChild(this.waypointLabel);
    }
    this.waypointPlaced = this.placed.find((p) => p.kind === 'waypoint') ?? null;
    if (this.waypoint) this.cue = new WaypointCue(layer, this.names, this.waypoint, this.waypointPlaced?.glow ?? null);
    const chest = this.placed.find((p) => p.kind === 'stash');
    if (chest) {
      const label = worldLabel('Stash');
      label.position.set(chest.x, chest.y - chest.sprite.texture.height * chest.sprite.anchor.y - 4);
      label.zIndex = NAME_Z;
      label.visible = false;
      this.names.addChild(label);
      this.stash = { x: chest.x, y: chest.y, placed: chest, label };
    }
    // The leaderboard's book (HOR-2716), at its spot set by hand, named on hover as the stash is.
    // Online's alone (HOR-7493: offline play has no leaderboard, and its book read the old one's boards).
    const tome = board && manifest.board ? looks[manifest.board.sheet] : undefined;
    if (tome) {
      const sprite = new Sprite(tome.frames[0]);
      sprite.anchor.set(tome.anchorX, tome.anchorY);
      sprite.position.set(BOARD.x, BOARD.y);
      sprite.zIndex = BOARD.y;
      layer.addChild(sprite);
      const placed: Placed = { kind: 'board', x: BOARD.x, y: BOARD.y, look: tome, sprite, glow: null, phase: 0 };
      this.placed.push(placed);
      const label = worldLabel('Ladder');
      label.position.set(BOARD.x, BOARD.y - sprite.texture.height * sprite.anchor.y - 4);
      label.zIndex = NAME_Z;
      label.visible = false;
      this.names.addChild(label);
      this.board = { x: BOARD.x, y: BOARD.y, placed, label };
    }
    const names = this.names;
    for (const n of manifest.npcs) this.npcs.push(new CampNpc(layer, n.id, n.name, n.x, n.y, art.npcs.get(n.id) ?? null, { names }));
    if (cain) this.npcs.push(new CampNpc(layer, CAIN.id, CAIN.name, CAIN.x, CAIN.y, art.cain, { names }));
    // The Dark Wanderer by the bonfire (HOR-3538), in both camps, facing the fire; not without his art.
    const wanderer = art.wanderer;
    if (wanderer) this.npcs.push(new CampNpc(layer, DARK_WANDERER.id, DARK_WANDERER.name, DARK_WANDERER.x, DARK_WANDERER.y, wanderer.NU, { names, rest: DARK_WANDERER.facing }));
    // The graves of Hardcore's fallen (HOR-3538), each its headstone at its spot.
    const stones = (manifest.graves ?? []).map((sheet) => looks[sheet]).filter((look): look is Look => !!look);
    if (stones.length) graves.forEach((grave, i) => this.graves.push(new CampGrave(layer, names, grave, graveSpot(i), stones[grave.stone % stones.length])));
    this.obstacles = [
      ...this.npcs.map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM })),
      ...(this.board ? [{ x: BOARD.x, y: BOARD.y, room: BOARD_ROOM }] : []),
      ...this.graves.map((g) => ({ x: g.x, y: g.y, room: GRAVE_ROOM })),
    ];
    // He strolls round his spot and glances about (CampNpc.wander), clear of the rest of what stands in the way, at
    // monstats.txt's Velocity in his walk (subtiles a second along the floor's axis, (16, 8) on the screen a subtile).
    const him = this.npc(DARK_WANDERER.id);
    if (him && wanderer?.WL) {
      const own = this.obstacles[this.npcs.indexOf(him)];
      const canStand = (x: number, y: number) => walkable(this.grid, x, y, this.obstacles.filter((o) => o !== own));
      him.wander(wanderer.WL, (wanderer.WL.velocity ?? 2) * Math.hypot(16, 8), canStand, random, own);
    }
    for (const a of manifest.animals ?? []) {
      const looks = art.animals.get(a.id);
      if (looks) this.animals.push(new CampAnimal(layer, a.id, a.x, a.y, looks, random));
    }
  }

  /**
   * Who wears D2's "!" over her head (HOR-2027, cainSearch.ts questGivers): each of `ids` standing here has it, the rest
   * lose theirs. Nothing without the art.
   */
  alerts(ids: readonly string[]) {
    const art = this.alertArt;
    if (!art) return;
    for (const [id, bang] of this.bangs) {
      if (ids.includes(id)) continue;
      if (!bang.sprite.destroyed) bang.sprite.destroy();
      this.bangs.delete(id);
    }
    for (const id of ids) {
      const npc = this.bangs.has(id) ? null : this.npc(id);
      if (!npc) continue;
      const sprite = new Sprite(art.anim.frames[0][0]);
      sprite.anchor.set(art.anim.anchorX, art.anim.anchorY);
      // At her feet with overlay.txt's offset, down by what her figure stands short of the height its frames are for.
      sprite.position.set(npc.x + art.x, npc.y + art.y + ALERT_HEIGHT - npc.height);
      // Drawn with her, as D2 draws a unit's overlay, at her head's height: over her and the roofs behind her (her own
      // tent's, Akara's), as a roof is lifted over who's under it, and under what stands in front of that.
      sprite.zIndex = npc.y + ROOF_LIFT + 0.5;
      if (art.blend === 'add') sprite.blendMode = 'add';
      this.layer.addChild(sprite);
      this.bangs.set(id, { sprite, time: 0 });
    }
  }

  /** The ids wearing the "!" now (for the tests and the tools). */
  get alerted() {
    return [...this.bangs.keys()];
  }

  /** A cow under a world point, if any (HOR-1295): a click there moos her. */
  cowAt(x: number, y: number) {
    return this.animals.find((a) => a.cow && a.under(x, y)) ?? null;
  }

  /** The person named `id` (charsi, akara…), if she stands here. */
  npc(id: string) {
    return this.npcs.find((n) => n.id === id) ?? null;
  }

  /** The named person under a world point, if any (the rogues on guard aren't anyone's to talk to). */
  npcAt(x: number, y: number, touch = TOUCH) {
    let best: (typeof this.npcs)[number] | null = null;
    for (const n of this.npcs) if (n.name && n.under(x, y, touch) && (!best || Math.hypot(x - n.x, y - n.y) < Math.hypot(x - best.x, y - best.y))) best = n;
    return best;
  }

  /** The Christmas tree stood in the camp (HOR-9089), or taken away (null). */
  setTree(tree: CampTree | null) {
    this.tree?.label.destroy();
    this.tree = null;
    if (!tree) return;
    const label = worldLabel(CHRISTMAS_TREE_NAME);
    label.position.set(tree.x, tree.y - tree.height - 4);
    label.zIndex = NAME_Z;
    label.visible = false;
    this.names.addChild(label);
    this.tree = { x: tree.x, y: tree.y, at: tree, label };
  }

  /** Whether a world point is on the stash chest's picture. */
  onStash(x: number, y: number) {
    return onPicture(this.stash?.placed.sprite, x, y);
  }

  /** Whether a world point is on the leaderboard's book (HOR-2716), or a finger's width round it on a touch screen. */
  onBoard(x: number, y: number, touch = TOUCH) {
    return onPicture(this.board?.placed.sprite, x, y, touch ? 10 : 2);
  }

  /**
   * What a click at a world point talks to or opens (HOR-1130): one of the camp's people with something to say or sell
   * (camp.ts CAMP_ROLES), the stash chest, the leaderboard's book, or the waypoint; null for the floor.
   */
  spotAt(x: number, y: number): CampSpot | null {
    const npc = this.npcAt(x, y);
    if (npc && CAMP_ROLES[npc.id]) return npc;
    if (this.stash && this.onStash(x, y)) return { id: 'stash', x: this.stash.x, y: this.stash.y };
    if (this.board && this.onBoard(x, y)) return { id: 'board', x: this.board.x, y: this.board.y };
    if (this.tree?.at.on(x, y)) return { id: CHRISTMAS_TREE_SPOT, x: this.tree.x, y: this.tree.y };
    if (this.waypoint && this.onWaypoint(x, y)) return { id: 'waypoint', ...this.waypoint };
    return null;
  }

  /** Everyone and everything the pad's interact can go to (HOR-1130): the people with a role, the stash, the waypoint. */
  spots(): CampSpot[] {
    return [
      ...this.npcs.filter((n) => CAMP_ROLES[n.id] && !n.leaving),
      ...(this.stash ? [{ id: 'stash', x: this.stash.x, y: this.stash.y }] : []),
      ...(this.board ? [{ id: 'board', x: this.board.x, y: this.board.y }] : []),
      ...(this.tree ? [{ id: CHRISTMAS_TREE_SPOT, x: this.tree.x, y: this.tree.y }] : []),
      ...(this.waypoint ? [{ id: 'waypoint', ...this.waypoint }] : []),
    ];
  }

  /** Whether a world point is on the waypoint's stone circle. */
  onWaypoint(x: number, y: number) {
    const w = this.waypoint;
    return !!w && Math.abs(x - w.x) <= 80 && Math.abs(y - w.y) <= 40 && Math.abs(x - w.x) / 80 + Math.abs(y - w.y) / 40 <= 1;
  }

  /** The loops play on, the people turn, and what the pointer is on (`hover`, world units) is named. */
  update(hero: { x: number; y: number }, dt: number, hover: { x: number; y: number } | null) {
    this.time += dt;
    for (const p of this.placed) {
      const { look } = p;
      if (look.frames.length > 1 && look.fps > 0) p.sprite.texture = look.frames[Math.floor((this.time + p.phase) * look.fps) % look.frames.length];
      const glow = look.glow;
      if (p.glow && glow && glow.frames.length > 1 && glow.fps > 0) p.glow.texture = glow.frames[Math.floor((this.time + p.phase) * glow.fps) % glow.frames.length];
    }
    this.stackWalls(hero);
    // The roof of the tent or hut she's in isn't drawn, as D2 lifts it (HOR-1311).
    const lifted = liftedRoofs(this.roofs, hero, (r) => r.building);
    for (const r of this.roofs) r.sprite.visible = !lifted.has(r.building);
    // What the pointer is on is lit and named, as D2 lights the unit or object under the cursor (HOR-1130).
    const spot = hover ? this.spotAt(hover.x, hover.y) : null;
    const named = hover ? this.npcAt(hover.x, hover.y) : null;
    for (const n of this.npcs) {
      n.update(hero, dt);
      n.tick(dt);
      n.light(n === named && !!CAMP_ROLES[n.id]);
      // Her name gives way to a line she's saying.
      if (n.label) n.label.visible = n === named && !n.saying;
    }
    // A grave of the fallen under the pointer (HOR-3538), where nobody and nothing else is.
    const grave = hover && !named && !spot ? this.graves.find((g) => g.under(hover.x, hover.y)) : undefined;
    for (const g of this.graves) g.point(g === grave);
    const art = this.alertArt;
    if (art) {
      for (const bang of this.bangs.values()) {
        bang.time += dt;
        if (!bang.sprite.destroyed) bang.sprite.texture = art.anim.frames[0][alertFrame(bang.time, art.anim.framesPerDirection, art.fps, art.wait)];
      }
    }
    // The chickens keep to where the hero can walk (its ways out closed), clear of the walls. The layer is stacked again
    // anyway in a frame the hero's height on the screen changes (her zIndex is her y).
    const restack = hero.y !== this.heroY;
    this.heroY = hero.y;
    for (const a of this.animals) a.update(hero, dt, this.canWalk, restack);
    const onStash = spot?.id === 'stash';
    const onBoard = spot?.id === 'board';
    const onWaypoint = spot?.id === 'waypoint';
    if (this.stash) this.stash.label.visible = onStash;
    if (this.board) this.board.label.visible = onBoard;
    if (this.waypointLabel) this.waypointLabel.visible = onWaypoint || this.nameWaypoint;
    const onTree = spot?.id === CHRISTMAS_TREE_SPOT;
    if (this.tree) this.tree.label.visible = onTree;
    const lit = onStash ? this.stash!.placed.sprite : onBoard ? this.board!.placed.sprite : onTree ? this.tree!.at.picture() : onWaypoint ? (this.waypointPlaced?.sprite ?? null) : null;
    if (lit !== this.litNow) {
      if (this.litNow && !this.litNow.destroyed) this.litNow.filters = null;
      if (lit) lit.filters = [litFilter()];
      this.litNow = lit;
    }
  }

  /**
   * A wall drawn over the hero or under her by which side of it she stands, where she's against it: D2 draws a wall
   * over a hero behind it, and its cell's middle alone can't say (a wall runs along its cell's edge, across the cell's
   * middle as the screen goes). Its footing (the subtiles it blocks) across from her says: south of her, she's behind it.
   * One of the camp's people in front of a wall lifted over her stays in front of it (HOR-1642: Akara went behind her
   * tent's wall while the hero stood on the dirt behind it, nearer the screen than Akara but behind the wall).
   */
  private stackWalls(hero: { x: number; y: number }) {
    const lifted = new Map<CampNpc, number>();
    for (const wall of this.walls) {
      let z = wall.z;
      const against = wall.footing.length > 0 && wall.left <= hero.x + HERO_BOX.right && wall.right >= hero.x - HERO_BOX.left && wall.top <= hero.y + HERO_BOX.down && wall.bottom >= hero.y - HERO_BOX.up;
      if (against) {
        const across = wall.footing.filter((f) => Math.abs(f.x - hero.x) <= WALL_SIDE_REACH);
        if (across.length) z = across.some((f) => f.y > hero.y) ? hero.y + 0.5 : hero.y - 0.5;
      }
      if (wall.sprite.zIndex !== z) wall.sprite.zIndex = z;
      if (z <= wall.z) continue;
      for (const n of this.npcs) {
        if (n.y > wall.z && n.y <= z && n.x >= wall.left && n.x <= wall.right) lifted.set(n, Math.max(lifted.get(n) ?? 0, z + 0.25));
      }
    }
    for (const n of this.npcs) {
      const z = lifted.get(n) ?? n.y;
      if (n.sprite.zIndex !== z) n.sprite.zIndex = z;
    }
  }

  /** Takes it all off the layer (a run's reset clears the layer too; whatever it destroyed already stays so). */
  remove() {
    for (const flat of [this.floor, this.shade]) if (!flat.destroyed) flat.destroy({ children: true });
    const all: { destroyed: boolean; destroy(): void }[] = [...this.pieces, ...this.placed.flatMap((p) => (p.glow ? [p.sprite, p.glow] : [p.sprite]))];
    for (const n of this.npcs) all.push(...n.pieces());
    for (const a of this.animals) all.push(a.sprite);
    for (const g of this.graves) all.push(...g.pieces());
    for (const bang of this.bangs.values()) all.push(bang.sprite);
    this.bangs.clear();
    if (this.waypointLabel) all.push(this.waypointLabel);
    if (this.stash) all.push(this.stash.label);
    this.cue?.remove();
    if (this.board) all.push(this.board.label);
    if (this.tree) all.push(this.tree.label);
    this.tree = null;
    for (const piece of all) if (!piece.destroyed) piece.destroy();
  }
}

/** Whether a world point is on `sprite`'s picture, or within `slack` world units of it. */
function onPicture(sprite: Sprite | undefined, x: number, y: number, slack = 0) {
  if (!sprite) return false;
  const { width, height } = sprite.texture;
  const left = sprite.x - sprite.anchor.x * width - slack;
  const top = sprite.y - sprite.anchor.y * height - slack;
  return x >= left && x <= left + width + 2 * slack && y >= top && y <= top + height + 2 * slack;
}

/** A wall piece at its cell's middle (x, y): its picture's reach and its cell's blocked subtiles. */
function wallOf(sprite: Sprite, x: number, y: number, grid: CampGrid): Wall {
  const { width, height } = sprite.texture;
  const left = x - sprite.anchor.x * width;
  const top = y - sprite.anchor.y * height;
  const { sx, sy } = subtileAt(x, y);
  const cx = Math.floor(sx / 5) * 5;
  const cy = Math.floor(sy / 5) * 5;
  const footing: { x: number; y: number }[] = [];
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const at = subtileCentre(cx + i, cy + j);
      if (blockedAt(grid, at.x, at.y)) footing.push(at);
    }
  }
  return { sprite, z: sprite.zIndex, left, right: left + width, top, bottom: top + height, footing };
}
