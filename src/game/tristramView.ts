// Tristram drawn (HOR-2032, tristramMap.ts): tristram.json's map (tools/extract-tristram.ts, D2's Tri_Town4.ds1) laid
// in the run's world layer as the camp lays town.json (campView.ts): the floor and its shadows flat under everything,
// the walls standing by their cells and drawn over the hero or under her by which side of them she's on, the roofs over
// all; the town's fires and burning bodies playing their loops, with objects.txt's light; its dead, its cow and Wirt's
// body where the DS1 puts them. Its art loads as the hero takes the stones' portal, and goes as she leaves.
import { simRandom } from './simRandom.ts';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { LaidRoom, Landmark } from './automap.ts';
import { blockedAt, decodeBlocked, subtileAt, subtileCentre, type CampGrid } from './camp.ts';
import { GROUND_Z } from './config.ts';
import { d2Url } from './d2url.ts';
import { within } from './diagnostics.ts';
import { loadPage, unloadPages } from './ground.ts';
import type { MissileLight } from './missiles.ts';
import { MapWalls, pickMap, placeMap, type TristramMapDef } from './tristramMap.ts';
import type { World } from './types.ts';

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

/** tristram.json (tools/extract-tristram.ts TristramManifest). */
interface TristramManifest {
  gap: number;
  pages: string[];
  sheets: PropSheet[];
  maps: TristramMapDef[];
}

/** One look ready to draw: its frames, anchored at its feet (or its cell's centre), and its additive glow. */
interface Look {
  frames: Texture[];
  anchorX: number;
  anchorY: number;
  fps: number;
  glow: Look | null;
}

/**
 * Tristram's art, loaded as the hero goes there: tristram.json's numbers, and its looks, whose frames are empty till its
 * pages land (`ready`, which rejects where one won't) and are then cut in place (HOR-8071).
 */
export interface TristramArt {
  manifest: TristramManifest;
  looks: Look[];
  textures: Texture[];
  /** Its pages landed and cut in; absent where they were in before its looks were made. */
  ready?: Promise<void>;
}

/** D2 darkens the floor under a shadow tile by about half (campView.ts SHADOW_ALPHA). */
const SHADOW_ALPHA = 0.5;
/** A roof covers whoever is under it (campView.ts ROOF_LIFT). */
const ROOF_LIFT = 160;
/** The hero's reach on screen (world units round her feet), for the walls she stands against (campView.ts HERO_BOX). */
const HERO_BOX = { left: 30, right: 30, up: 100, down: 10 };
/** A wall's blocked subtiles this near the hero across the screen say which side of it she's on. */
const WALL_SIDE_REACH = 24;

let loading: Promise<TristramArt | null> | null = null;

/**
 * tristram.json's numbers and its pages' pictures as they land, once until let go (unloadTristram); null where it
 * wasn't extracted (before HOR-2032).
 */
function loadNumbers(): Promise<TristramArt | null> {
  loading ??= readTristram().catch(() => null);
  return loading;
}

/** tristram.json and its pages, pictures and all; null where it wasn't extracted (before HOR-2032) or a page won't load. */
export function loadTristram(): Promise<TristramArt | null> {
  return loadNumbers().then((art) => (art ? (art.ready ?? Promise.resolve()).then(() => art, () => null) : null));
}

async function readTristram(): Promise<TristramArt | null> {
  const response = await fetch(d2Url('tristram.json'));
  if (!response.ok) return null;
  const manifest = (await response.json()) as TristramManifest;
  if (!manifest.maps?.length) return null;
  const textures: Texture[] = [];
  // Each look's frames, empty till the pages land, then cut in place (scenery.ts sheets): its numbers come at once.
  const cuts: [Texture[], PropSheet][] = [];
  const ready = Promise.all(manifest.pages.map((file) => loadPage(d2Url(file)))).then((pages) => {
    for (const [frames, sheet] of cuts) {
      const { frameWidth: w, frameHeight: h, columns } = sheet;
      for (let f = 0; f < frames.length; f++) {
        const frame = new Rectangle(sheet.x + (f % columns) * (w + manifest.gap), sheet.y + Math.floor(f / columns) * (h + manifest.gap), w, h);
        const texture = new Texture({ source: pages[sheet.page].source, frame });
        textures.push(texture);
        frames[f] = texture;
      }
    }
  });
  // A page that won't load leaves its frames empty where nothing awaits them (an online run's map stands).
  ready.catch(() => undefined);
  const cut = (sheet: PropSheet): Look => {
    const frames: Texture[] = Array.from({ length: sheet.frames }, () => Texture.EMPTY);
    cuts.push([frames, sheet]);
    return { frames, anchorX: sheet.originX / sheet.frameWidth, anchorY: sheet.originY / sheet.frameHeight, fps: sheet.fps, glow: sheet.glow ? cut(sheet.glow) : null };
  };
  return { manifest, looks: manifest.sheets.map(cut), textures, ready };
}

/**
 * Tristram's art for a travel into it (Game.ts travel), within `ms` at most. Offline, with its pictures, else none (Act
 * I's grass, as an extraction from before HOR-2032 has). In a lockstep run (an online one, HOR-8071) its numbers alone,
 * its pictures as they land, as the scenery's are (scenery.ts SceneryAssets.lockstep): its map is what plays (its walls,
 * the hero's way in, the map a visit picks with the run's numbers), and its replay always lays it from tristram.json.
 * Waited on for its pictures, a phone's page late with them (or one failed) laid none, and a player's honest run parted
 * from its replay at Tristram's first checkpoint (16 Nov).
 */
export async function tristramForTravel(lockstep: boolean, ms: number): Promise<TristramArt | null> {
  let art: TristramArt | null = null;
  await within((lockstep ? loadNumbers() : loadTristram()).then((a) => (art = a)), ms);
  return art;
}

/** Lets go of Tristram's art (the hero has left it): the next visit loads it again. */
export function unloadTristram() {
  const was = loading;
  loading = null;
  void was?.then((art) => {
    if (!art) return;
    // Once its pages have landed or failed: a page still on its way is cut into textures when it lands.
    const free = () => {
      for (const texture of art.textures) texture.destroy(false);
      void unloadPages(art.manifest.pages.map((file) => d2Url(file)));
    };
    void (art.ready ?? Promise.resolve()).then(free, free);
  });
}

/** A wall standing in its cell: its sprite, its own draw order, its picture's reach and the subtiles it blocks. */
interface Wall {
  sprite: Sprite;
  z: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  footing: { x: number; y: number }[];
}

/** One of the map's objects, playing its loop. */
interface Placed {
  look: Look;
  sprite: Sprite;
  glow: Sprite | null;
  phase: number;
}

/** A light the map gives off (its fires), for the lighting (Lighting.fixed). */
export interface MapLight {
  x: number;
  y: number;
  light: MissileLight;
}

/** Tristram laid out in a world's layer, for one visit. */
export class TristramView {
  /** What blocks walking, where the map lies (World.walls). */
  readonly walls: MapWalls;
  /** The DS1 this visit lays, of lvlprest.txt's (one in 1.14). */
  readonly file: string;
  /** Where the hero comes in, as D2 puts her: the map's way in, on the street. */
  readonly arrival: { x: number; y: number };
  /** The Gibbet's preset spot, world units: null in a map without one. */
  readonly gibbet: { x: number; y: number } | null;
  /** Its fires' lights. */
  readonly lights: MapLight[] = [];
  /** The tile the map's cell (0, 0) is on, and its size in cells: the automap draws D2's cels for it (LaidRoom). */
  readonly room: LaidRoom;
  private readonly floor = new Container();
  private readonly shade = new Container();
  private readonly pieces: Sprite[] = [];
  private readonly walled: Wall[] = [];
  private readonly placed: Placed[] = [];
  /** Each sprite laid and the look it shows: one laid before its pictures landed takes them as they do (pictures). */
  private readonly drawn: [Sprite, Look][] = [];
  private time = 0;

  /**
   * Lays one of `art`'s maps (picked as D2 picks: pickMap) round the hero, its way in on her tile (placeMap). `random`
   * picks the map.
   */
  constructor(art: TristramArt, world: World, random: () => number = simRandom) {
    const map = pickMap(art.manifest.maps, random)!;
    this.file = map.file;
    const at = placeMap(map, world.player);
    const origin = { x: at.x, y: at.y };
    this.room = { file: map.file, tx: at.tx, ty: at.ty, width: map.width, height: map.height };
    this.walls = MapWalls.of(map, origin);
    const entry = map.entry ?? { x: 0, y: 0 };
    this.arrival = this.walls.nearestOpen(entry.x + origin.x, entry.y + origin.y);
    this.gibbet = map.gibbet && { x: map.gibbet.x + origin.x, y: map.gibbet.y + origin.y };
    const { layer } = world;
    const { looks } = art;
    this.floor.zIndex = GROUND_Z;
    this.shade.zIndex = GROUND_Z + 1;
    this.shade.alpha = SHADOW_ALPHA;
    layer.addChild(this.floor, this.shade);
    // A wall's footing is what its own tiles block, the map's bits as it has them.
    const grid = { width: map.width, height: map.height, blocked: decodeBlocked(map.blocked) };
    for (const piece of map.pieces) {
      const look = looks[piece.sheet];
      const sprite = new Sprite(look.frames[0]);
      this.drawn.push([sprite, look]);
      sprite.anchor.set(look.anchorX, look.anchorY);
      sprite.position.set(piece.x + origin.x, piece.y + origin.y);
      if (piece.layer === 'floor') this.floor.addChild(sprite);
      else if (piece.layer === 'shadow') this.shade.addChild(sprite);
      else {
        sprite.zIndex = piece.layer === 'roof' ? sprite.y + ROOF_LIFT : sprite.y;
        layer.addChild(sprite);
        this.pieces.push(sprite);
        if (piece.layer === 'wall') this.walled.push(wallOf(sprite, piece.x, piece.y, origin, grid));
      }
    }
    for (const o of map.objects) {
      const look = looks[o.sheet];
      const x = o.x + origin.x;
      const y = o.y + origin.y;
      const sprite = new Sprite(look.frames[0]);
      this.drawn.push([sprite, look]);
      sprite.anchor.set(look.anchorX, look.anchorY);
      sprite.position.set(x, y);
      // Wirt's body lies on the floor, under whoever walks over it (objects.txt DrawUnder).
      sprite.zIndex = o.kind === 'wirt' ? GROUND_Z + 2 : y;
      layer.addChild(sprite);
      let glow: Sprite | null = null;
      if (look.glow) {
        glow = new Sprite(look.glow.frames[0]);
        this.drawn.push([glow, look.glow]);
        glow.anchor.set(look.glow.anchorX, look.glow.anchorY);
        glow.position.set(x, y);
        glow.zIndex = sprite.zIndex + 0.5;
        glow.blendMode = 'add';
        layer.addChild(glow);
      }
      this.placed.push({ look, sprite, glow, phase: ((o.x * 3 + o.y * 5) % 101) / 10 });
      if (o.light) this.lights.push({ x, y, light: { radius: o.light.radius, color: o.light.color } });
    }
    // Laid from its numbers before its pictures landed (an online run's, HOR-8071): they come in as they do.
    void art.ready?.then(() => this.pictures(), () => undefined);
  }

  /**
   * Its pictures landed under the map laid before them (an online run's, HOR-8071, tristramForTravel): what was drawn
   * empty takes its frames, and each wall its picture's reach.
   */
  private pictures() {
    for (const [sprite, look] of this.drawn) if (!sprite.destroyed && sprite.texture === Texture.EMPTY) sprite.texture = look.frames[0];
    for (const wall of this.walled) {
      const { sprite } = wall;
      if (sprite.destroyed) continue;
      const { width, height } = sprite.texture;
      wall.left = sprite.x - sprite.anchor.x * width;
      wall.top = sprite.y - sprite.anchor.y * height;
      wall.right = wall.left + width;
      wall.bottom = wall.top + height;
    }
  }

  /** The map's walls as the automap draws them where it has no D2 cel (automap.ts Landmark). */
  landmarks(): Landmark[] {
    return this.walled.map((w) => ({ x: w.sprite.x, y: w.sprite.y, block: 0, wall: true }));
  }

  /** The loops play on, and the walls stand over the hero or under her by which side of them she's on. */
  update(hero: { x: number; y: number }, dt: number) {
    this.time += dt;
    for (const p of this.placed) {
      const { look } = p;
      if (look.frames.length > 1 && look.fps > 0) p.sprite.texture = look.frames[Math.floor((this.time + p.phase) * look.fps) % look.frames.length];
      const glow = look.glow;
      if (p.glow && glow && glow.frames.length > 1 && glow.fps > 0) p.glow.texture = glow.frames[Math.floor((this.time + p.phase) * glow.fps) % glow.frames.length];
    }
    // D2 draws a wall over a hero behind it; its cell's middle alone can't say which side she's on (campView.ts
    // stackWalls): its footing across from her does.
    for (const wall of this.walled) {
      let z = wall.z;
      const against = wall.footing.length > 0 && wall.left <= hero.x + HERO_BOX.right && wall.right >= hero.x - HERO_BOX.left && wall.top <= hero.y + HERO_BOX.down && wall.bottom >= hero.y - HERO_BOX.up;
      if (against) {
        const across = wall.footing.filter((f) => Math.abs(f.x - hero.x) <= WALL_SIDE_REACH);
        if (across.length) z = across.some((f) => f.y > hero.y) ? hero.y + 0.5 : hero.y - 0.5;
      }
      if (wall.sprite.zIndex !== z) wall.sprite.zIndex = z;
    }
  }

  /** Takes it all off the layer (a run's reset clears the layer too; whatever it destroyed already stays so). */
  remove() {
    for (const flat of [this.floor, this.shade]) if (!flat.destroyed) flat.destroy({ children: true });
    for (const sprite of [...this.pieces, ...this.placed.flatMap((p) => (p.glow ? [p.sprite, p.glow] : [p.sprite]))]) if (!sprite.destroyed) sprite.destroy();
  }
}

/** A wall piece at its cell's middle (x, y, from the map's), placed at `origin`: its picture's reach and its cell's blocked subtiles. */
function wallOf(sprite: Sprite, x: number, y: number, origin: { x: number; y: number }, grid: CampGrid): Wall {
  const { width, height } = sprite.texture;
  const left = sprite.x - sprite.anchor.x * width;
  const top = sprite.y - sprite.anchor.y * height;
  const { sx, sy } = subtileAt(x, y);
  const cx = Math.floor(sx / 5) * 5;
  const cy = Math.floor(sy / 5) * 5;
  const footing: { x: number; y: number }[] = [];
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 5; i++) {
      const at = subtileCentre(cx + i, cy + j);
      if (blockedAt(grid, at.x, at.y)) footing.push({ x: at.x + origin.x, y: at.y + origin.y });
    }
  }
  return { sprite, z: sprite.zIndex, left, right: left + width, top, bottom: top + height, footing };
}
