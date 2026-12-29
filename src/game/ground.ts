import { Assets, Container, Rectangle, Sprite, Texture, TilingSprite, type PointData } from 'pixi.js';
import { ALL, hash, tileCorners, wholeTileInNext, type Border } from './borderEdge.ts';
import { d2Url } from './d2url.ts';
import type { PathNet } from './paths.ts';
import { rebatch } from './rebatch.ts';

export { BLEND_BAND, BORDER_SLACK, borderDistance, type Border } from './borderEdge.ts';

// D2 floor tiles are 160×80 diamonds on an isometric grid: tile (tx, ty) is centred on screen at
// ((tx - ty) * 80, (tx + ty) * 40). Lattice column c = tx - ty and row r = tx + ty always share parity.
const TILE_WIDTH = 160;
const TILE_HEIGHT = 80;
const HALF_W = TILE_WIDTH / 2;
const HALF_H = TILE_HEIGHT / 2;
/** A closing border lays the tiles out again each time it has moved this far, not every frame. */
const BORDER_STEP = 6;

interface FloorInfo {
  file: string;
  slots: { share: number }[];
  tiles: { x: number; y: number; slot: number; rarity: number }[];
  /** The pieces a border into this area from another is laid with, by that area's id (tools/extract-tiles.ts). */
  borders?: Record<string, { x: number; y: number; corners: number }[]>;
  /** Act I's dirt-edge shapes (HOR-4918): by DT1 sub index (paths.ts), the slot of their tiles, which has no share. */
  paths?: Record<string, number>;
}

/** One area's floor tiles and how often each one is picked. */
export interface Floor {
  textures: Texture[];
  /** Running total of the tiles' pick weights, ending at 1. */
  cumulative: number[];
  /** The pieces for a border into it from another area (by its id): by their corners (borderEdge.ts), the variants. */
  borders: Map<string, Texture[][]>;
  /** Its dirt-edge shapes' tiles (indexes into `textures`) by DT1 sub index, where its paths run; null without them. */
  paths: number[][] | null;
}

/** The floors tools/extract-tiles.ts wrote, by area id; each area's atlas loads when it's asked for. */
export interface Floors {
  manifest: Record<string, FloorInfo>;
  loaded: Map<string, Promise<Floor | null>>;
  /** What's landed of those: an area's floor, or null if its tiles failed to load. */
  ready: Map<string, Floor | null>;
}

const unloading = new Map<string, Promise<void>>();

/**
 * Loads an atlas page, waiting first for an unload of the same page still under way: an area that comes round again
 * (the desert after the Lost City) would otherwise get the page Assets is about to destroy.
 */
export async function loadPage(url: string) {
  await unloading.get(url);
  return Assets.load<Texture>(url);
}

/**
 * Frees atlas pages once `first` (destroying the textures cut from them) has run; a loadPage of them meanwhile waits,
 * then loads them afresh.
 */
export function unloadPages(urls: string[], first: Promise<unknown> = Promise.resolve()) {
  // Off every batch as they go (rebatch.ts, HOR-2167): a tile turned to the new floor in place leaves the old page on one.
  const done = first
    .then(() => {
      rebatch();
      return Assets.unload(urls);
    })
    .catch(() => undefined);
  for (const url of urls) unloading.set(url, done);
  return done.then(() => {
    for (const url of urls) if (unloading.get(url) === done) unloading.delete(url);
  });
}

/**
 * Loads the floor manifest written by tools/extract.ts (e.g. './d2/tiles.json') and the first area's tiles, or null
 * if it hasn't been extracted.
 */
export async function loadFloors(url: string, first?: string): Promise<Floors | null> {
  let manifest: { areas?: Record<string, FloorInfo> } | null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    manifest = await response.json();
  } catch {
    return null;
  }
  if (!manifest?.areas) return null;
  const floors: Floors = { manifest: manifest.areas, loaded: new Map(), ready: new Map() };
  if (first) await loadFloor(floors, first);
  return floors;
}

function loadFloor(floors: Floors, id: string) {
  let loading = floors.loaded.get(id);
  if (!loading) {
    const info = floors.manifest[id];
    const promise: Promise<Floor | null> = info
      ? loadPage(d2Url(info.file))
          .then((atlas): Floor => {
            const cutOut = (t: { x: number; y: number }) => new Texture({ source: atlas.source, frame: new Rectangle(t.x, t.y, TILE_WIDTH, TILE_HEIGHT) });
            const borders = new Map<string, Texture[][]>();
            for (const [from, pieces] of Object.entries(info.borders ?? {})) {
              const byCorners: Texture[][] = Array.from({ length: ALL + 1 }, () => []);
              for (const piece of pieces) byCorners[piece.corners]?.push(cutOut(piece));
              borders.set(from, byCorners);
            }
            return { textures: info.tiles.map(cutOut), cumulative: cumulativeWeights(info), borders, paths: pathTiles(info) };
          })
          .catch(() => null)
      : Promise.resolve(null);
    loading = promise.then((floor) => {
      // Unless it was let go while loading (Ground.release frees it then).
      if (floors.loaded.get(id) === loading) floors.ready.set(id, floor);
      return floor;
    });
    floors.loaded.set(id, loading);
  }
  return loading;
}

/** Each slot gets its share of the ground; its variants split that share by D2 rarity. */
function cumulativeWeights({ slots, tiles }: FloorInfo) {
  const weights = tiles.map((tile) => {
    const variants = tiles.filter((t) => t.slot === tile.slot);
    const rarity = variants.reduce((sum, t) => sum + t.rarity, 0);
    // A slot whose variants are all rarity 0 is one D2 only places by hand: treat them as equals.
    return (slots[tile.slot]?.share ?? 0) * (rarity > 0 ? tile.rarity / rarity : 1 / variants.length);
  });
  const total = weights.reduce((sum, w) => sum + w, 0);
  let running = 0;
  const cumulative = weights.map((w) => (running += w / total));
  // The last tile with a share ends at exactly 1, so a roll never lands past it on a slot with none (a path's shapes).
  const last = weights.findLastIndex((w) => w > 0);
  if (last >= 0) cumulative[last] = 1;
  return cumulative;
}

/** A floor's dirt-edge shapes' tiles by sub index (FloorInfo.paths), or null if it has none. */
function pathTiles({ paths, tiles }: FloorInfo) {
  if (!paths) return null;
  const out: number[][] = [];
  for (const [sub, slot] of Object.entries(paths)) out[Number(sub)] = tiles.flatMap((t, i) => (t.slot === slot ? [i] : []));
  return out;
}

/**
 * The floor under the world: the current area's D2 tiles laid on their isometric grid around the camera, or the
 * placeholder diamond when they haven't been extracted. Every cell picks its tile from a hash of its grid position,
 * so the floor stays put as the camera moves; sprites are recycled across visible cells.
 *
 * Each area's tiles load when it's coming up (preload) and are let go once the floor has moved on from them, so only
 * two or three areas' atlases are ever in memory (HOR-146). Moving to the next area either cuts (setArea, behind the
 * loading screen between acts) or blends: the next area's tiles lie beyond a Border (HOR-163), meeting the last one's
 * along the grid's corners through D2's own transition pieces where its tile sets have them, or the next ground cut to
 * the corners it has reached (HOR-263, borderEdge.ts).
 */
export class Ground {
  /** Goes under the world layer, unscaled; it follows the camera itself. */
  readonly view = new Container();
  private floors: Floors | null;
  /** The area on the floor, and the one blending in over it. */
  private area: string | null = null;
  private floor: Floor | null = null;
  /** The area whose tiles `floor` holds: while the next act's load, still the last one's. */
  private shown: string | null = null;
  /**
   * The paths an area's floor shows (HOR-4918, paths.ts), by its id: Act I's wilds and the farm. Its dirt-edge shapes lie
   * where they run.
   */
  pathsOf: ((area: string) => PathNet | null) | null = null;
  /** The next area and its border; `pieces` are its floor's pieces for a border from the shown one, if it has any. */
  private next: { id: string; floor: Floor; border: Border; pieces: Texture[][] | null } | null = null;
  /** The border's radius the tiles were last laid out for. */
  private laidRadius = 0;
  /** An area that's coming up: kept loaded alongside. */
  private upcoming: string | null = null;
  private placeholder: TilingSprite;
  private tiles = new Container();
  private sprites: Sprite[] = [];
  private used = 0;
  /**
   * Set when the tiles must be laid out again (a cut, a blend), moving off an area's tiles: the next render lays them out
   * and only then lets go of what they no longer use.
   */
  private stale = false;
  // The lattice columns and rows laid out last; tiles only move when the view reaches new ones (or a blend moves on).
  private left = 0;
  private right = -1;
  private top = 0;
  private bottom = -1;

  constructor(placeholder: Texture, floors: Floors | null) {
    this.floors = floors;
    this.placeholder = new TilingSprite({ texture: placeholder });
    this.view.addChild(this.placeholder, this.tiles);
    this.showFloor();
  }

  /** The area whose floor shows (or is on its way), and the one blending in. */
  get current() {
    return { area: this.area, next: this.next?.id ?? null };
  }

  /** Starts loading an area's tiles ahead of time, and keeps them until the floor has moved on past them. */
  preload(id: string) {
    this.upcoming = id;
    if (this.floors) void loadFloor(this.floors, id);
  }

  /** Whether the extraction has an area's tiles (or has none at all: placeholders either way). */
  has(id: string) {
    return !this.floors || !!this.floors.manifest[id];
  }

  /** Whether an area's tiles are in (or never will be), so a blend to it can start. */
  isReady(id: string) {
    return !this.floors || !this.floors.manifest[id] || this.floors.ready.has(id);
  }

  /**
   * Cuts straight to an area's floor (between acts, or a new run): resolves once it's in. Until then the floor already
   * down stays (or the placeholder, at the very start).
   */
  async setArea(id: string): Promise<void> {
    this.area = id;
    this.next = null;
    if (!this.floors) return;
    const floor = await loadFloor(this.floors, id);
    if (this.area !== id || this.next) return;
    if (floor) {
      this.floor = floor;
      this.shown = id;
    }
    this.showFloor();
    this.relayout();
  }

  /** Blends to an area whose tiles are in (isReady), beyond `border` as Game closes it in. */
  blendTo(id: string, border: Border) {
    if (id === this.area) return;
    const floor = this.floors?.ready.get(id) ?? null;
    if (!floor) {
      // Nothing to blend in (not extracted, or failed): the floor stays as it is.
      this.area = id;
      this.next = null;
      return;
    }
    this.next = { id, floor, border, pieces: this.piecesTo(id, floor) };
    this.relayout();
  }

  /**
   * The pieces for a border from the floor shown to area `id`'s, by their corners: from its floor's atlas, or else
   * the ones for a border the other way from the shown floor's (tools/extract-tiles.ts keeps each pair's once), each
   * corner the other way round. Null if neither has any (grounds that look alike, or an extraction from before them).
   */
  private piecesTo(id: string, floor: Floor): Texture[][] | null {
    const shown = this.shown;
    if (!shown) return null;
    const own = floor.borders.get(shown);
    if (own) return own;
    const back = this.floor?.borders.get(id);
    return back ? back.map((_, corners) => back[ALL ^ corners]) : null;
  }

  /** The border has closed in past the screen: the next area is the floor now, and the last one's tiles can go. */
  finishBlend() {
    const next = this.next;
    if (!next) return;
    this.next = null;
    this.area = next.id;
    this.floor = next.floor;
    this.shown = next.id;
    this.showFloor();
    this.relayout();
  }

  /** Follows the camera: `origin` is where world (0, 0) is on screen and `scale` the world's zoom. */
  render(origin: PointData, scale: number, width: number, height: number) {
    if (!this.floor) {
      this.placeholder.width = width;
      this.placeholder.height = height;
      this.placeholder.tileScale.set(scale);
      this.placeholder.tilePosition.copyFrom(origin);
      return;
    }
    this.tiles.position.copyFrom(origin);
    this.tiles.scale.set(scale);
    // Every diamond overlapping the screen has its centre within one lattice step of it.
    const left = Math.floor(-origin.x / scale / HALF_W) - 1;
    const right = Math.ceil((width - origin.x) / scale / HALF_W) + 1;
    const top = Math.floor(-origin.y / scale / HALF_H) - 1;
    const bottom = Math.ceil((height - origin.y) / scale / HALF_H) + 1;
    const moved = left !== this.left || right !== this.right || top !== this.top || bottom !== this.bottom;
    const next = this.next;
    // A forced layout (stale) as well as a moved one. It used to be forced by setting `right` to -1, and a view whose
    // right column really was -1 then kept the last area's tiles on the floor while release freed them (HOR-522).
    if (moved || this.stale || (next && Math.abs(next.border.radius - this.laidRadius) >= BORDER_STEP)) {
      this.left = left;
      this.right = right;
      this.top = top;
      this.bottom = bottom;
      this.layout(this.floor);
    }
    if (this.stale) this.release();
  }

  /**
   * The floor tile layout() lays on tile (tx, ty), by its area and its index in that area's tiles (tiles.json's order),
   * for the automap (automap.ts, HOR-357): the shown area's, or the next one's past a closing border. Null with no
   * floor, or where a border piece joins the two (it's gone once the border has passed).
   */
  tileAt(tx: number, ty: number): { area: string; tile: number; count: number } | null {
    const floor = this.floor;
    if (!floor || !this.shown) return null;
    const roll = hash(tx, ty);
    const next = this.next;
    if (next) {
      const corners = tileCorners(tx, ty, next.border);
      const own = { area: next.id, tile: this.tileOn(next.floor, this.netOf(next.id, next.floor), tx, ty, roll), count: next.floor.textures.length };
      if (corners === ALL) return own;
      if (corners) return !next.pieces?.[corners]?.length && wholeTileInNext(corners, tx, ty, next.border) ? own : null;
    }
    return { area: this.shown, tile: this.tileOn(floor, this.netOf(this.shown, floor), tx, ty, roll), count: floor.textures.length };
  }

  /** The paths a floor shows, if it has their shapes. */
  private netOf(area: string, floor: Floor) {
    return floor.paths ? (this.pathsOf?.(area) ?? null) : null;
  }

  /** A floor's tile on (tx, ty): the dirt-edge shape its paths give the tile, or else its ground's pick by `roll`. */
  private tileOn(floor: Floor, paths: PathNet | null, tx: number, ty: number, roll: number) {
    const sub = paths?.subAt(tx, ty);
    const variants = sub ? floor.paths?.[sub] : undefined;
    if (variants?.length) return variants[Math.floor(hash(ty + 41, tx - 13) * variants.length)];
    return pick(floor.cumulative, roll);
  }

  private layout(floor: Floor) {
    const next = this.next;
    if (next) this.laidRadius = next.border.radius;
    const paths = this.shown ? this.netOf(this.shown, floor) : null;
    const nextPaths = next ? this.netOf(next.id, next.floor) : null;
    let n = 0;
    for (let row = this.top; row <= this.bottom; row++) {
      for (let col = this.left + ((this.left + row) & 1); col <= this.right; col += 2) {
        const tx = (col + row) / 2;
        const ty = (row - col) / 2;
        const roll = hash(tx, ty);
        let texture: Texture | undefined;
        if (next) {
          // Which of its corners the next area has reached: none, all, or some, for a piece that joins the two.
          const corners = tileCorners(tx, ty, next.border);
          if (corners === ALL) texture = next.floor.textures[this.tileOn(next.floor, nextPaths, tx, ty, roll)];
          else if (corners) {
            const pieces = next.pieces?.[corners];
            if (pieces?.length) texture = pieces[Math.floor(hash(ty - 17, tx + 29) * pieces.length)];
            else if (wholeTileInNext(corners, tx, ty, next.border)) texture = next.floor.textures[this.tileOn(next.floor, nextPaths, tx, ty, roll)];
          }
        }
        const sprite = this.sprites[n] ?? this.addSprite();
        sprite.texture = texture ?? floor.textures[this.tileOn(floor, paths, tx, ty, roll)];
        sprite.position.set(col * HALF_W - HALF_W, row * HALF_H - HALF_H);
        sprite.visible = true;
        n++;
      }
    }
    for (let i = n; i < this.used; i++) hide(this.sprites[i]);
    this.used = n;
  }

  private addSprite() {
    const sprite = new Sprite();
    this.sprites.push(sprite);
    this.tiles.addChild(sprite);
    return sprite;
  }

  private showFloor() {
    this.placeholder.visible = !this.floor;
    this.tiles.visible = !!this.floor;
  }

  /** Forces the next render to lay the tiles out again, and then to let go of what they no longer use. */
  private relayout() {
    this.stale = true;
  }

  /** Frees the atlases of areas the floor has moved on from (laid out just now without them). */
  private release() {
    this.stale = false;
    const floors = this.floors;
    if (!floors) return;
    const keep = new Set([this.area, this.shown, this.next?.id, this.upcoming]);
    for (const [id, loading] of floors.loaded) {
      if (keep.has(id)) continue;
      floors.loaded.delete(id);
      floors.ready.delete(id);
      const destroyed = loading.then((floor) => {
        for (const texture of [...(floor?.textures ?? []), ...[...(floor?.borders.values() ?? [])].flat(2)]) texture.destroy(false);
      });
      void unloadPages([d2Url(floors.manifest[id].file)], destroyed);
    }
  }
}

/** Takes a recycled tile off the floor, letting go of its texture (its area's tiles may be freed). */
function hide(sprite: Sprite) {
  sprite.visible = false;
  sprite.texture = Texture.EMPTY;
}

function pick(cumulative: number[], roll: number) {
  let i = 0;
  while (i < cumulative.length - 1 && roll >= cumulative[i]) i++;
  return i;
}
