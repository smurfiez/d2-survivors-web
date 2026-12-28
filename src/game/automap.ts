import { Container, Graphics, Texture } from 'pixi.js';
import { isCharm, isEssence, isJewel } from './items.ts';
import { glyphCanvas, glyphSize, type GlyphName } from './mapGlyphs.ts';
import { pandemoniumCode } from './pandemonium.ts';
import { isCodex } from './questItems.ts';
import { QUEST_NAMED } from './quests.ts';
import {
  AUTOMAP_BLEND,
  D2_MAP_SCALE,
  OUTLINE_FALLBACK,
  tileCelAt,
  UNIT_SHIFT,
  type AutomapArt,
  type FloorTile,
  type RoomTile,
} from './automapD2.ts';
import type { Enemy, Pickup, World } from './types.ts';
import { safeArea } from './safeArea.ts';
import { rememberOrigin } from './textureOrigins.ts';

/**
 * D2's automap (HOR-336): Tab lays a see-through map of the area over the game, which plays on underneath. It's drawn
 * the way D2 draws its own, in thin lines on the isometric grid round the hero at the screen's middle, and only what
 * the hero has seen: the edge of the ground explored so far, the preset rooms' walls and the scenery that stands in
 * the way. On it, small marks in D2's colours, as D2 marks its party members: the hero, shrines, the red portals, and
 * (this game's addition, since a survivors run leaves loot behind as it kites) chests, rare and unique gear on the
 * floor (unique gear a breathing gold star, HOR-2530), champion and unique packs, the named ones the quests and keys
 * hang on (HOR-8316), bosses, the treasure thief and his
 * portal (HOR-2552), and Cain's gibbet in Tristram while he hangs in it.
 * docs/design/2026-10-15-automap.md has the choices.
 *
 * It costs next to nothing (HOR-286): what's explored is noted, and the marks redrawn, a few times a second, not every
 * frame; the explored ground is drawn in chunks of tiles, each a Graphics rebuilt only when its ground changed, and
 * chunks and marks outside the screen aren't drawn. Closed, it only keeps noting what the hero sees.
 *
 * With the extraction's automap art (HOR-357, automapD2.ts) each seen tile draws D2's own cel for it instead, at D2's
 * scale and blend, and shrines D2's symbol; the outline stays only where a tile has no cel (most of Acts II-V's open
 * ground). Without it, it draws just as HOR-336 did.
 *
 * As LoD's Tab does (HOR-356), Tab cycles the full-screen overlay, the corner map and off. The corner map is the same
 * map at half the scale with D2's half-size cels (MaxiMapS.dc6), clipped to a box beside the HUD and centred on the
 * hero (cornerBox).
 */

/**
 * The automap's size of the world without D2's art: a floor tile 160 across is about 27 across on it. With it, D2's
 * own, D2_MAP_SCALE (a tenth).
 */
export const MAP_SCALE = 1 / 6;
/** Seconds between the automap's updates (explored ground, marks): about 4.5 a second. */
export const MAP_EVERY = 0.22;
/** A chunk of the explored ground, in tiles a side: one Graphics each, rebuilt only when its ground changed. */
export const CHUNK = 16;

/** What Tab shows, in the order it cycles them, as LoD's does (HOR-356): the overlay, the corner map, nothing. */
export type AutomapMode = 'off' | 'overlay' | 'corner';
/** Where the mode is kept from page to page (HOR-2407): Game's is this browser's (automapMemory); none in the tests. */
export interface AutomapMemory {
  read(): AutomapMode | null;
  write(mode: AutomapMode): void;
}
const AUTOMAP_KEY = 'd2s:automap';
/**
 * The mode as the player last left it, across runs and pages, as D2R keeps its minimap's (HOR-2407): "always on" is
 * leaving it on. A setting of this browser's, kept in localStorage as the volumes are; for this page only where the
 * browser keeps none.
 */
export const automapMemory: AutomapMemory = {
  read() {
    try {
      const mode = localStorage.getItem(AUTOMAP_KEY);
      return mode === 'overlay' || mode === 'corner' || mode === 'off' ? mode : null;
    } catch {
      return null;
    }
  },
  write(mode) {
    try {
      if (mode === 'off') localStorage.removeItem(AUTOMAP_KEY);
      else localStorage.setItem(AUTOMAP_KEY, mode);
    } catch {
      // No storage (a private window's, blocked).
    }
  },
};
/** The corner map's scale against the overlay's: D2's mini map draws at half (its cels are MaxiMapS.dc6's, half-size). */
export const CORNER_SCALE = 0.5;
/**
 * The widest a centre-screen notice runs, in D2's 800 × 600 frame (d2hud.ts NOTICE_WIDTH): the corner map keeps to the
 * side of it.
 */
const NOTICE_WIDTH = 560;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the HUD lies on the screen, for the corner map to keep clear of it (readHud). */
export interface HudLayout {
  portrait: boolean;
  /** D2's 800 × 600 frame the HUD is laid out in (#hud), on a wide screen. */
  frame: Rect;
  gold: Rect | null;
  /** The run's rows at the top right (#run-info), the gold among them; for a box laid before the gold line is drawn. */
  rows?: Rect | null;
  /** The touch buttons (#touch), on a touch screen. */
  touch: Rect | null;
  /** The screen's right inset (safeArea.ts): a sideways phone's notch or camera (HOR-2445). */
  safeRight?: number;
}

/**
 * The corner map's box on a `width` × `height` screen (CSS pixels), clear of the HUD (style.css):
 * - wide: at the top right, under the gold and the run's rows (the damage a second among them, HOR-2583; and under the
 *   touch buttons' column on a touch screen), right of the widest notice in the centre column, and above the life and
 *   experience lines; in a window taller than 4:3 the gold and the run's rows are at the window's top, over the frame
 *   (HOR-2520), so the box runs from there;
 * - portrait: everything up top is in the middle (the counters, the gold, the elite's bar, the notices under them,
 *   the touch buttons across), so it goes at the right of the hero, between the notices that hang down to just above
 *   the hero's head and those that open under the hero's feet.
 * At most 4:3 and D2's 240 × 180 of the 800 × 600 frame.
 */
export function cornerBox(width: number, height: number, hud: HudLayout | null): Rect {
  const margin = 8;
  if (hud?.portrait) {
    // style.css: html.portrait .d2ui #notices ends 64 px above the middle; #notices.under-hero starts 40 below it.
    const top = height / 2 - 64 + margin;
    const bottom = height / 2 + 40 - margin;
    // The hero stands in the middle, some 50 wide.
    const left = width / 2 + 40;
    const right = width - margin - (hud.safeRight ?? 0);
    const h = bottom - top;
    const w = Math.min(right - left, (h * 4) / 3);
    return { x: Math.round(right - w), y: Math.round(top), w: Math.round(w), h: Math.round(h) };
  }
  const fit = Math.min(width / 800, height / 600);
  const frame = hud?.frame ?? { x: (width - 800 * fit) / 2, y: (height - 600 * fit) / 2, w: 800 * fit, h: 600 * fit };
  const s = frame.w / 800;
  const left = frame.x + frame.w / 2 + (NOTICE_WIDTH / 2) * s + margin;
  // Clear of a sideways phone's notch on the right (HOR-2445): the box ran 39 px under it at 812 wide.
  const right = width - margin - (hud?.safeRight ?? 0);
  // Under the gold and the run's rows, the damage a second among them (HOR-2583), else their room at the frame's top.
  // A window taller than 4:3 lifts them over the frame to its own top (HOR-2520, style.css --ui-tall).
  const under = [hud?.gold, hud?.rows].filter((r): r is Rect => !!r);
  let top = (under.length ? Math.max(...under.map((r) => r.y + r.h)) : frame.y + 30 * s) + margin;
  if (hud?.touch) top = Math.max(top, hud.touch.y + hud.touch.h + margin);
  // Above the life and experience lines over the control panel (D2's 484-499).
  const bottom = frame.y + 470 * s;
  const w = Math.max(64, Math.min(right - left, ((bottom - top) * 4) / 3, 240 * s));
  const h = (w * 3) / 4;
  return { x: Math.round(right - w), y: Math.round(top), w: Math.round(w), h: Math.round(h) };
}

/** The HUD's layout from the page (null without one: the tests). */
export function readHud(): HudLayout | null {
  if (typeof document === 'undefined') return null;
  const rect = (id: string): Rect | null => {
    const b = document.getElementById(id)?.getBoundingClientRect();
    return b && b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
  };
  const frame = rect('hud');
  return frame ? { portrait: document.documentElement.classList.contains('portrait'), frame, gold: rect('gold'), rows: rect('run-info'), touch: rect('touch'), safeRight: safeArea().right } : null;
}

// D2's floor tiles: tile (tx, ty) is a 160×80 diamond centred at ((tx - ty) * 80, (tx + ty) * 40) (ground.ts).
const HALF_W = 80;
const HALF_H = 40;

/**
 * D2's colours (its palette's text colours, as ui.json's textColors and style.css have them). The lines' pale grey is
 * the automap's own, by eye: the automap's cells (MaxiMap.dc6) and their palette aren't extracted.
 */
export const COLORS = {
  line: 0xd8d4c4,
  /** Under each line and mark, faint, so they read on Act V's snow as well as on Act IV's lava. */
  under: 0x000000,
  white: 0xffffff,
  unique: 0xc7b377,
  rare: 0xffff64,
  magic: 0x6969ff,
  set: 0x00ff00,
  red: 0xff4d4d,
  orange: 0xffa800,
  purple: 0xae00ff,
} as const;

/** What a mark stands for. */
export type MarkKind = 'chest' | 'boonChest' | 'codexItem' | 'uniqueItem' | 'newUniqueItem' | 'keptItem' | 'setItem' | 'charmItem' | 'jewelItem' | 'essenceItem' | 'rareItem' | 'champion' | 'unique' | 'named' | 'boss' | 'thief' | 'shrine' | 'portal' | 'quest';
/**
 * How each mark is drawn (HOR-7273, the owner, 9 Nov: "shapes should mean something"): its picture (mapGlyphs.ts) says
 * what it is, its colour which kind, in D2's colours. Monsters are skulls in the colour D2 names them in, a quest's or
 * a key's named one a crowned skull in D2's yellow (HOR-8316), the act's boss the one bigger horned skull, in red; gear on the floor a glint in its rarity's colour, large for unique, set and
 * uncollected gear, small for rares and what a loot filter line keeps; a charm, a jewel, an essence, the Codex and the
 * uber keys and organs, a chest, a shrine, a portal and a quest's goal each look like what they are. A `pulse` mark
 * breathes (PULSE) so it reads among the rest: unique and uncollected gear (HOR-2530, HOR-6408) and the boss.
 */
export const MARK_STYLE: Record<MarkKind, { color: number; glyph: GlyphName; pulse?: boolean }> = {
  champion: { color: COLORS.magic, glyph: 'skull' },
  // A unique (a pack's leader, a super unique).
  unique: { color: COLORS.unique, glyph: 'skull' },
  // A named one a quest or a key hangs on (HOR-8316, a suggestion on Discord): a crowned skull, in the bright yellow of D2's palette, so it
  // stands out from the pack leaders' gold skulls and is neither the act boss's red horns nor the thief's bag.
  named: { color: COLORS.rare, glyph: 'crownSkull' },
  // The act's boss (HOR-7273, HOR-4975: the gold cross a size up was lost among the packs'), and Baal's clone.
  boss: { color: COLORS.red, glyph: 'bossSkull', pulse: true },
  // The treasure thief (HOR-2552), to chase him by; his portal is a red one.
  thief: { color: COLORS.unique, glyph: 'lootBag' },
  // Unique gear and runewords (HOR-2530).
  uniqueItem: { color: COLORS.unique, glyph: 'glint', pulse: true },
  // A unique, set item or runeword the stash's Uniques tab lacks (HOR-6408, Pickup.missing): the purple its box says
  // "Not in your collection" in (HOR-5904).
  newUniqueItem: { color: COLORS.purple, glyph: 'glint', pulse: true },
  // A set item (HOR-174).
  setItem: { color: COLORS.set, glyph: 'glint' },
  rareItem: { color: COLORS.rare, glyph: 'smallGlint' },
  // Gear a LOOT FILTER line at KEEP names (HOR-6408, Pickup.keep) and no other mark has.
  keptItem: { color: COLORS.magic, glyph: 'smallGlint' },
  // A charm of any rarity but unique (HOR-3189; its uniques keep the unique glint), in the orange its name has on the
  // floor (HOR-3574): a carved tablet, as D2's small charm (the owner's pick of three).
  charmItem: { color: COLORS.orange, glyph: 'charm' },
  // A jewel, magic or rare (HOR-6174), in D2's magic blue: a cut gem.
  jewelItem: { color: COLORS.magic, glyph: 'jewel' },
  // An essence, Charsi's Burning Essence of Terror or Larzuk's (HOR-6656): a flame, in red.
  essenceItem: { color: COLORS.red, glyph: 'flame' },
  // The Horadric Codex (HOR-2581) and the uber keys and organs (HOR-6538), in the red their names have on the floor.
  codexItem: { color: COLORS.red, glyph: 'key' },
  // A chest, in the orange D2 names crafted items in, warm like its wood.
  chest: { color: COLORS.orange, glyph: 'chest' },
  // The Siege's golden boon chest (HOR-8746): the chest in gold, as D2 names its gold-bound sparkly chest's finds.
  boonChest: { color: COLORS.unique, glyph: 'chest' },
  // A shrine: a tower, in the blue the shrines' blessings are named in here.
  shrine: { color: COLORS.magic, glyph: 'tower' },
  // A red portal: a tall oval.
  portal: { color: COLORS.red, glyph: 'portal' },
  // What the Search for Cain sends her to (HOR-2329): his gibbet, two screens off where Tristram's portal lets her in.
  quest: { color: COLORS.unique, glyph: 'exclaim' },
};

/**
 * Each glyph's texture (mapGlyphs.ts glyphCanvas), made once as it's first drawn and shared by both maps. Drawn again
 * after a lost display (textureOrigins.ts): a GPU process crash empties the page's 2D canvases, and uploaded again as
 * it came back, the shrines', elites', champions' and gear's marks were blank for the rest of the session (HOR-8422).
 */
const glyphTextures = new Map<GlyphName, Texture>();
export function glyphTexture(name: GlyphName) {
  let texture = glyphTextures.get(name);
  if (texture) return texture;
  // Without a page (the tests in Node) there's no canvas to draw one on: a plain white square stands in.
  if (typeof document === 'undefined') texture = Texture.WHITE;
  else {
    const draw = () => glyphCanvas(name);
    texture = Texture.from(draw());
    rememberOrigin(texture.source, { draw });
  }
  glyphTextures.set(name, texture);
  return texture;
}

/** How dark the shadow under the lines and marks is. */
const UNDER_ALPHA = 0.45;

/** A `pulse` mark's breath: seconds from bright to dim and back, and how dim it gets. */
export const PULSE = { period: 1.6, low: 0.55 };

/** A `pulse` mark's alpha at `now` (performance.now ms): between PULSE.low and 1, slowly. */
export function pulseAlpha(now: number) {
  const wave = (1 + Math.cos((now / 1000 / PULSE.period) * Math.PI * 2)) / 2;
  return PULSE.low + (1 - PULSE.low) * wave;
}

/** The hero's mark: a white cross, larger than a monster's. */
export const HERO_MARK = { color: COLORS.white, size: 4 };

export interface Mark {
  kind: MarkKind;
  x: number;
  y: number;
}

/**
 * The mark a pickup gets: chests, the Codex and the uber keys and organs (HOR-6538: the Codex's red key, as their
 * names are the Codex's red on the floor, pickups.ts redOnFloor), rare, set and unique gear, charms, jewels and
 * essences; a unique or set item the Uniques tab lacks in purple, and gear a LOOT FILTER line at KEEP names (HOR-6408).
 * Not other plain or magic gear, gold, potions or gems,
 * nor what the LOOT FILTER hides (HOR-3335) or hides and sells (HOR-6683), whose name the floor never shows either: a twin of a kept unique among them.
 */
export function pickupMark(p: Pickup): MarkKind | null {
  if (p.dead) return null;
  if (p.kind === 'chest') return p.value === 2 ? 'boonChest' : 'chest';
  if (p.kind !== 'item' || !p.item || p.loot === 'hide' || p.loot === 'hidesell') return null;
  if (isCodex(p.item) || pandemoniumCode(p.item) !== null) return 'codexItem';
  // A runeword on a kind of base the tab lacks too (HOR-6356), as its floor name is marked.
  if (p.missing && (p.item.rarity === 'unique' || p.item.rarity === 'set' || p.item.rarity === 'runeword')) return 'newUniqueItem';
  if (p.item.rarity === 'unique' || p.item.rarity === 'runeword') return 'uniqueItem';
  if (p.item.rarity === 'set') return 'setItem';
  if (isCharm(p.item)) return 'charmItem';
  if (isJewel(p.item)) return 'jewelItem';
  if (isEssence(p.item)) return 'essenceItem';
  if (p.item.rarity === 'rare') return 'rareItem';
  if (p.keep) return 'keptItem';
  return null;
}

/**
 * Whether `e` is one of the named the quests and keys hang on (HOR-8316): a monster a quest asks her to slay
 * (quests.ts QUEST_NAMED: Act I's ten, Rakanishu and the Countess among them, the High Council, the seal bosses, the
 * Ancients, Pindleskin), a key's holder (pandemonium.ts KEY_HOLDERS: the Countess, the Summoner, Nihlathak, whose key
 * stage.ts gives him) and the Cow King (the Secret Cow Level's and the Cow tier's). Read from the game's own lists, so a
 * quest or key moved moves the mark with it; a pack's leader, whose name is random, never is one.
 */
export function namedOne(e: Enemy, world?: Pick<World, 'cowKing'>) {
  return e.rank === 'boss' && (!!e.key || (!!e.name && QUEST_NAMED.has(e.name)) || (!!world?.cowKing && e === world.cowKing));
}

/**
 * The mark a monster gets: champions, uniques (a unique pack's leader and super uniques are 'boss' rank), the named
 * ones the quests and keys hang on (namedOne) and the act's boss. Not ordinary monsters, a unique's minions, props, or what a boss's skill brought (Baal's tentacles).
 * Baal's clone (Vile Effigy, the summon that vanishes when struck down) gets the act boss's mark (HOR-1116): marked
 * apart, or not at all, the map would say which Baal is the real one. So do Uber Tristram's three Prime Evils
 * (HOR-8410): super uniques by rank, they'd carry a unique's mark while Uber Baal's clones carried the act boss's.
 */
export function enemyMark(e: Enemy, world?: Pick<World, 'cowKing'>): MarkKind | null {
  if (e.dead) return null;
  if (e.summoned) return e.vanish ? 'boss' : null;
  if (e.thief) return 'thief';
  if (e.prime) return 'boss';
  if (e.rank === 'champion') return 'champion';
  if (e.rank === 'boss') return namedOne(e, world) ? 'named' : 'unique';
  if (e.rank === 'actBoss') return 'boss';
  return null;
}

/**
 * What the automap is drawn from: the world, the act's shrines, its open red portals and its quest's goal, and the
 * scenery laid out.
 */
export interface AutomapScene {
  world: World;
  shrines: readonly { x: number; y: number }[];
  portals: readonly { x: number; y: number }[];
  /** What a quest sends her to: Cain's gibbet in Tristram while it hangs shut (cainSearchView.ts gibbetSpot). */
  quests?: readonly { x: number; y: number }[];
  scenery?: AutomapScenery | null;
  /** The floor tile laid on a tile (Ground.tileAt): which of D2's cels it draws, with the automap art (HOR-357). */
  floorAt?: ((tx: number, ty: number) => FloorTile | null) | null;
}

/** The scenery as the automap reads it (scenery.ts): a count bumped whenever its layout changes, and what's laid. */
export interface AutomapScenery {
  readonly laidOut: number;
  landmarks(): Landmark[];
  /** The preset rooms laid, whose tiles draw D2's cels by the room's own DS1 (HOR-357). */
  rooms?(): LaidRoom[];
}

/** A preset room laid on the ground: its DS1, the tile its first cell is on, and its size in cells. */
export interface LaidRoom {
  file: string;
  tx: number;
  ty: number;
  width: number;
  height: number;
}

/** Scenery the automap draws: something blocking the way (a tree, a rock: its reach), or a preset room's wall. */
export interface Landmark {
  x: number;
  y: number;
  block: number;
  wall: boolean;
}

/** Every mark inside a rectangle of the world (the part of the automap on the screen). */
export function marksIn(scene: AutomapScene, x0: number, y0: number, x1: number, y1: number): Mark[] {
  const marks: Mark[] = [];
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  for (const p of scene.world.pickups) {
    const kind = inside(p.x, p.y) && pickupMark(p);
    if (kind) marks.push({ kind, x: p.x, y: p.y });
  }
  for (const e of scene.world.enemies) {
    const kind = inside(e.x, e.y) && enemyMark(e, scene.world);
    if (kind) marks.push({ kind, x: e.x, y: e.y });
  }
  for (const s of scene.shrines) if (inside(s.x, s.y)) marks.push({ kind: 'shrine', x: s.x, y: s.y });
  for (const p of scene.portals) if (inside(p.x, p.y)) marks.push({ kind: 'portal', x: p.x, y: p.y });
  for (const q of scene.quests ?? []) if (inside(q.x, q.y)) marks.push({ kind: 'quest', x: q.x, y: q.y });
  return marks;
}

/** The floor tile a world point lies on. */
export function tileOf(x: number, y: number) {
  return { tx: Math.round((x / HALF_W + y / HALF_H) / 2), ty: Math.round((y / HALF_H - x / HALF_W) / 2) };
}

// Packs a tile or chunk pair into one number; fine for |tx|, |ty| < 32768 (over two and a half million world units).
const key = (a: number, b: number) => (a + 0x8000) * 0x10000 + (b + 0x8000);
const unkey = (k: number): [number, number] => [Math.floor(k / 0x10000) - 0x8000, (k % 0x10000) - 0x8000];

// A tile's four neighbours (tx, ty offsets) and the side of its diamond each lies across, by its corners: top (0, -40),
// right (80, 0), bottom (0, 40), left (-80, 0).
const SIDES: [number, number, number, number, number, number][] = [
  [0, -1, 0, -HALF_H, HALF_W, 0], // up and right: the top-right side
  [1, 0, HALF_W, 0, 0, HALF_H], // down and right: the bottom-right side
  [0, 1, 0, HALF_H, -HALF_W, 0], // down and left: the bottom-left side
  [-1, 0, -HALF_W, 0, 0, -HALF_H], // up and left: the top-left side
];

/**
 * The ground the hero has seen, by floor tile, and the scenery laid on it: which chunks changed since they were last
 * drawn, and the lines to draw each with. Pure, so tests can walk it.
 */
export class Explored {
  private tiles = new Set<number>();
  private walls = new Set<number>();
  /** Blocking scenery by its tile: where it stands and how far it reaches. */
  private props = new Map<number, { x: number; y: number; r: number }[]>();
  private propAt = new Set<string>();
  private dirty = new Set<number>();
  /** What floor tile lay on each seen tile, when the automap was told (HOR-357): its area (in `areas`) and index. */
  private floors = new Map<number, { area: number; tile: number }>();
  private areas: { area: string; count: number }[] = [];
  /** The preset rooms laid (by where), and which of them each of their tiles is in. */
  private rooms: LaidRoom[] = [];
  private roomAt = new Set<string>();
  private roomTiles = new Map<number, number>();

  get size() {
    return this.tiles.size;
  }

  has(tx: number, ty: number) {
    return this.tiles.has(key(tx, ty));
  }

  /**
   * Notes every tile whose middle lies in a rectangle of the world as seen; returns how many are new. `floorAt` tells
   * what floor tile lay on each as it was first seen (for D2's cels, HOR-357).
   */
  see(x0: number, y0: number, x1: number, y1: number, floorAt?: ((tx: number, ty: number) => FloorTile | null) | null) {
    let added = 0;
    const c0 = Math.ceil(x0 / HALF_W);
    const c1 = Math.floor(x1 / HALF_W);
    const r0 = Math.ceil(y0 / HALF_H);
    const r1 = Math.floor(y1 / HALF_H);
    // Lattice column c = tx - ty and row r = tx + ty share parity.
    for (let r = r0; r <= r1; r++) {
      for (let c = c0 + (((c0 + r) % 2) + 2) % 2; c <= c1; c += 2) {
        const tx = (c + r) / 2;
        const ty = (r - c) / 2;
        const k = key(tx, ty);
        if (this.tiles.has(k)) continue;
        this.tiles.add(k);
        added++;
        const floor = floorAt?.(tx, ty);
        if (floor) this.floors.set(k, { area: this.areaIndex(floor), tile: floor.tile });
        this.touch(tx, ty);
      }
    }
    return added;
  }

  /** Notes scenery laid out (seen or not: it's drawn once its tile is). */
  addLandmarks(landmarks: Landmark[]) {
    for (const l of landmarks) {
      const { tx, ty } = tileOf(l.x, l.y);
      if (l.wall) {
        const k = key(tx, ty);
        if (this.walls.has(k)) continue;
        this.walls.add(k);
        this.touch(tx, ty);
      } else if (l.block > 0) {
        const at = `${Math.round(l.x)},${Math.round(l.y)}`;
        if (this.propAt.has(at)) continue;
        this.propAt.add(at);
        const k = key(tx, ty);
        let list = this.props.get(k);
        if (!list) this.props.set(k, (list = []));
        list.push({ x: l.x, y: l.y, r: l.block });
        this.touch(tx, ty);
      }
    }
  }

  /** Notes preset rooms laid out (seen or not: their tiles draw by the room's DS1 once seen). */
  addRooms(rooms: LaidRoom[]) {
    for (const room of rooms) {
      const at = `${room.file} ${room.tx},${room.ty}`;
      if (this.roomAt.has(at)) continue;
      this.roomAt.add(at);
      const index = this.rooms.push(room) - 1;
      for (let cx = 0; cx < room.width; cx++) {
        for (let cy = 0; cy < room.height; cy++) {
          this.roomTiles.set(key(room.tx + cx, room.ty + cy), index);
          this.touch(room.tx + cx, room.ty + cy);
        }
      }
    }
  }

  /** What lay on a seen tile, for its D2 cels: its floor tile, and the preset room's cell it's in, if it's in one. */
  ground(tx: number, ty: number): { floor: FloorTile | null; room: RoomTile | null } {
    const k = key(tx, ty);
    const f = this.floors.get(k);
    const r = this.roomTiles.get(k);
    const room = r === undefined ? null : this.rooms[r];
    return {
      floor: f ? { area: this.areas[f.area].area, tile: f.tile, count: this.areas[f.area].count } : null,
      room: room ? { file: room.file, cx: tx - room.tx, cy: ty - room.ty } : null,
    };
  }

  /** Each seen tile of a chunk. */
  each(cx: number, cy: number, fn: (tx: number, ty: number) => void) {
    for (let tx = cx * CHUNK; tx < (cx + 1) * CHUNK; tx++) {
      for (let ty = cy * CHUNK; ty < (cy + 1) * CHUNK; ty++) if (this.tiles.has(key(tx, ty))) fn(tx, ty);
    }
  }

  /** Every chunk with a seen tile is to be drawn again (D2's cels have come in). */
  touchAll() {
    for (const k of this.tiles) {
      const [tx, ty] = unkey(k);
      this.dirty.add(key(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)));
    }
  }

  /** The chunks whose drawing changed since the last call, as [cx, cy]. */
  takeDirty(): [number, number][] {
    const out = [...this.dirty].map(unkey);
    this.dirty.clear();
    return out;
  }

  /**
   * A chunk's lines, in world units, as x1, y1, x2, y2 runs: `ground`, each explored tile's sides that face ground not
   * yet seen; `walls`, the outline of the room walls on explored tiles; `props`, the blocking scenery standing there.
   * Tiles `drawn` says D2's cels cover are left to them (HOR-357).
   */
  lines(cx: number, cy: number, drawn?: (tx: number, ty: number) => boolean) {
    const ground: number[] = [];
    const walls: number[] = [];
    const props: { x: number; y: number; r: number }[] = [];
    for (let tx = cx * CHUNK; tx < (cx + 1) * CHUNK; tx++) {
      for (let ty = cy * CHUNK; ty < (cy + 1) * CHUNK; ty++) {
        const k = key(tx, ty);
        if (!this.tiles.has(k) || drawn?.(tx, ty)) continue;
        const x = (tx - ty) * HALF_W;
        const y = (tx + ty) * HALF_H;
        const wall = this.walls.has(k);
        for (const [dx, dy, ax, ay, bx, by] of SIDES) {
          const next = key(tx + dx, ty + dy);
          if (!this.tiles.has(next)) ground.push(x + ax, y + ay, x + bx, y + by);
          else if (wall && !this.walls.has(next)) walls.push(x + ax, y + ay, x + bx, y + by);
        }
        const standing = this.props.get(k);
        if (standing) props.push(...standing);
      }
    }
    return { ground, walls, props };
  }

  private areaIndex(floor: FloorTile) {
    let i = this.areas.findIndex((a) => a.area === floor.area && a.count === floor.count);
    if (i < 0) i = this.areas.push({ area: floor.area, count: floor.count }) - 1;
    return i;
  }

  /** A tile changed: its chunk's drawing, and its neighbours' (a side between them may come or go). */
  private touch(tx: number, ty: number) {
    this.dirty.add(key(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK)));
    for (const [dx, dy] of SIDES) this.dirty.add(key(Math.floor((tx + dx) / CHUNK), Math.floor((ty + dy) / CHUNK)));
  }
}

/** A chunk's extent in the world: the tiles' diamonds from its four corner tiles. */
export function chunkBounds(cx: number, cy: number) {
  const t0x = cx * CHUNK;
  const t0y = cy * CHUNK;
  const t1x = t0x + CHUNK - 1;
  const t1y = t0y + CHUNK - 1;
  return {
    x0: (t0x - t1y) * HALF_W - HALF_W,
    x1: (t1x - t0y) * HALF_W + HALF_W,
    y0: (t0x + t0y) * HALF_H - HALF_H,
    y1: (t1x + t1y) * HALF_H + HALF_H,
  };
}

/** Where the run is: a new run, a new act or the Cow Level each get a map of their own, as D2's levels do. */
const placeOf = (world: World) => `${world.act}${world.tristram ? ' tristram' : world.farm ? ' farm' : ''}`;
/** Whether a place (placeOf) is a side area the act is left for and come back to: Tristram or the Cow Level. */
const isSide = (place: string) => place.endsWith(' tristram') || place.endsWith(' farm');

/** The automap: Tab, the mini panel's Automap and the touch button toggle it (Game.ts). */
export class Automap {
  /** Over the world, in screen pixels; Game puts it on the stage. */
  readonly view = new Container();
  private map = new Container();
  /** D2's cels (HOR-357), in D2's blend, moved by UNIT_SHIFT against the hero and marks; then the outline's chunks. */
  private celLayer = new Container();
  private lineLayer = new Container();
  private marks = new Graphics();
  /** The `pulse` marks (unique gear), over the rest, their alpha breathing every frame (pulseAlpha). */
  private glints = new Graphics();
  private hero = new Graphics();
  /** The corner map's box, as the map's mask (HOR-356); empty in the overlay. */
  private clip = new Graphics();
  private box: Rect | null = null;
  private boxFor = '';
  /** The box was laid before the run's rows were drawn (a run's first frame): it's laid again once they are. */
  private boxBlind = false;
  /** Whether the chunks are drawn at the corner map's scale. */
  private drawnSmall = false;
  private readonly hud: () => HudLayout | null;
  private chunks = new Map<number, { g: Graphics; cels: Graphics | null; cx: number; cy: number }>();
  private explored = new Explored();
  private world: World | null = null;
  private place = '';
  /** The act's map put aside while she's in Tristram or the Cow Level, to have again as she comes back (HOR-7971). */
  private parked: { world: World; place: string; explored: Explored } | null = null;
  private laidOut = -1;
  /** When it last updated (performance.now ms). */
  private last = -Infinity;
  private button: HTMLElement | null;
  private shown = false;
  /** The extraction's automap art (automapD2.ts), or null: HOR-336's look. */
  private art: AutomapArt | null = null;
  mode: AutomapMode = 'off';

  private readonly memory: AutomapMemory | null;

  constructor(
    button: HTMLElement | null = typeof document === 'undefined' ? null : document.getElementById('touch-automap'),
    hud: () => HudLayout | null = readHud,
    memory: AutomapMemory | null = null,
  ) {
    this.hud = hud;
    this.memory = memory;
    this.mode = memory?.read() ?? 'off';
    this.view.visible = false;
    this.view.eventMode = 'none';
    this.view.addChild(this.map, this.hero, this.clip);
    this.map.addChild(this.celLayer, this.lineLayer, this.marks, this.glints);
    this.celLayer.alpha = AUTOMAP_BLEND.alpha;
    this.celLayer.blendMode = AUTOMAP_BLEND.mode;
    this.celLayer.position.set(-UNIT_SHIFT.x, -UNIT_SHIFT.y);
    const { size, color } = HERO_MARK;
    const cross = () => this.hero.moveTo(-size, 0).lineTo(size, 0).moveTo(0, -size).lineTo(0, size);
    cross().stroke({ width: 3, color: COLORS.under, alpha: UNDER_ALPHA });
    cross().stroke({ width: 1, color });
    this.button = button;
    if (button) {
      button.onclick = () => this.toggle();
      button.setAttribute('aria-pressed', String(this.open));
      button.classList.toggle('on', this.open);
    }
  }

  /**
   * Draws with D2's own automap art from the extraction (HOR-357), or as HOR-336 did with none. Game sets it once, as
   * the assets come in; a map already begun starts over at D2's scale.
   */
  useArt(art: AutomapArt | null) {
    if (art === this.art) return;
    this.art = art;
    if (this.world) this.reset(this.world);
  }

  /** The automap's size of the world: D2's with its art, else HOR-336's. */
  get scale() {
    return this.art ? D2_MAP_SCALE : MAP_SCALE;
  }

  /** Whether it shows, as the overlay or the corner map. */
  get open() {
    return this.mode !== 'off';
  }

  /** The next of the overlay, the corner map and off, as LoD's Tab cycles them (HOR-356); returns what's up now. */
  toggle(): AutomapMode {
    this.mode = this.mode === 'off' ? 'overlay' : this.mode === 'overlay' ? 'corner' : 'off';
    this.memory?.write(this.mode);
    // Brought up to date on the next frame, not a quarter of a second later.
    this.last = -Infinity;
    this.button?.setAttribute('aria-pressed', String(this.open));
    this.button?.classList.toggle('on', this.open);
    return this.mode;
  }

  /** The size of the world the map is drawn at now: the corner map's is half the overlay's. */
  private get drawScale() {
    return this.drawnSmall ? this.scale * CORNER_SCALE : this.scale;
  }

  /** How many tiles the hero has seen on this map. */
  get seen() {
    return this.explored.size;
  }

  /**
   * Each frame, after the camera (Game.render): notes what the hero sees and redraws the marks a few times a second,
   * and keeps the map under the hero. `scale` is the world's on the screen; `inRun` false hides it (the menus, town).
   */
  render(scene: AutomapScene, width: number, height: number, scale: number, inRun = true, now = performance.now()) {
    const { world } = scene;
    if (world !== this.world || placeOf(world) !== this.place) this.reset(world);
    const due = now - this.last >= MAP_EVERY * 1000;
    if (due) {
      this.last = now;
      const { player } = world;
      // What she has seen: the screen's own view (HOR-1650), not the run's.
      const view = world.screen ?? world.view;
      const art = this.art;
      this.explored.see(player.x - view.halfW, player.y - view.halfH, player.x + view.halfW, player.y + view.halfH, art ? scene.floorAt : null);
      const scenery = scene.scenery;
      if (scenery && scenery.laidOut !== this.laidOut) {
        this.laidOut = scenery.laidOut;
        this.explored.addLandmarks(scenery.landmarks());
        // D2's cels for the preset rooms' tiles, by their own DS1s (HOR-357).
        if (art) this.explored.addRooms(scenery.rooms?.() ?? []);
      }
    }
    const show = this.open && inRun;
    if (show !== this.shown) this.view.visible = this.shown = show;
    if (!show) return;

    // The corner map draws its chunks at half the scale with the half-size cels: all of them again on a switch.
    const corner = this.mode === 'corner';
    if (corner !== this.drawnSmall) {
      this.drawnSmall = corner;
      this.redrawAll();
      this.celLayer.position.set(-UNIT_SHIFT.x * (corner ? CORNER_SCALE : 1), -UNIT_SHIFT.y * (corner ? CORNER_SCALE : 1));
    }
    const box = corner ? this.cornerBox(width, height) : { x: 0, y: 0, w: width, h: height };
    const { player } = world;
    // The map is drawn in automap units (this.drawScale of the world's), scaled to the screen as the world is; the
    // corner map no smaller than D2's own pixels, so on a phone (the world at 0.65) its cels, lines and marks still read.
    const screen = corner ? Math.max(scale, 1) : scale;
    const zoom = screen * this.drawScale;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    this.map.scale.set(screen);
    this.map.position.set(Math.round(cx - player.x * zoom), Math.round(cy - player.y * zoom));
    this.hero.position.set(Math.round(cx), Math.round(cy));
    this.hero.scale.set(screen);
    this.glints.alpha = pulseAlpha(now);
    if (!due) return;
    // The part of the world the map shows, a little over so the edge never waits for the next update.
    const halfW = box.w / zoom / 2 + CHUNK * HALF_W;
    const halfH = box.h / zoom / 2 + CHUNK * HALF_H;
    const x0 = player.x - halfW;
    const x1 = player.x + halfW;
    const y0 = player.y - halfH;
    const y1 = player.y + halfH;
    // D2's cels wait for their act's page (a few KB): the chunks are drawn once it's in.
    const textures = this.textures();
    if (textures !== undefined) for (const [cx, cy] of this.explored.takeDirty()) this.drawChunk(cx, cy, textures);
    for (const { g, cels, cx, cy } of this.chunks.values()) {
      const b = chunkBounds(cx, cy);
      g.renderable = b.x1 >= x0 && b.x0 <= x1 && b.y1 >= y0 && b.y0 <= y1;
      if (cels) cels.renderable = g.renderable;
    }
    this.drawMarks(marksIn(scene, x0, y0, x1, y1));
  }

  /**
   * The cel textures of this act's page (the half-size one for the corner map): null without D2's art (or if the page
   * failed to load), undefined while it loads. Once it's in, every chunk is drawn again.
   */
  private textures(): Map<number, Texture> | null | undefined {
    if (!this.art || !this.world) return null;
    const world = this.world;
    const place = this.place;
    const small = this.drawnSmall;
    return this.art.textures(
      world.act,
      () => {
        if (this.world !== world || this.place !== place || this.drawnSmall !== small) return;
        this.explored.touchAll();
        this.last = -Infinity;
      },
      small,
    );
  }

  /**
   * The corner map's box, worked out again only when the screen's size changes, or till the run's rows are drawn to keep
   * under (HOR-2520: laid in a run's first frame, it took the frame's top in a window taller than 4:3, halfway down it);
   * the mask clips the map to it.
   */
  private cornerBox(width: number, height: number) {
    // The rows' bottom too (d2hud.ts --info-bottom): the damage a second under them comes and goes (HOR-2583).
    const size = `${width}x${height}|${this.rowsBottom()}`;
    if (!this.box || this.boxFor !== size || this.boxBlind) {
      this.boxFor = size;
      const hud = this.hud();
      this.boxBlind = !!hud && !hud.portrait && !hud.rows;
      this.box = cornerBox(width, height, hud);
      this.clip.clear().rect(this.box.x, this.box.y, this.box.w, this.box.h).fill(0xffffff);
    }
    if (this.map.mask !== this.clip) this.map.mask = this.clip;
    return this.box;
  }

  /** The run's rows' bottom as the HUD last measured it, an inline style: reading it lays nothing out. */
  private rowsBottom() {
    return typeof document === 'undefined' ? '' : (document.getElementById('hud')?.style.getPropertyValue('--info-bottom') ?? '');
  }

  /** Every chunk drawn again (at the scale switched to); the overlay unclipped. */
  private redrawAll() {
    for (const { g, cels } of this.chunks.values()) {
      g.destroy();
      cels?.destroy();
    }
    this.chunks.clear();
    this.explored.touchAll();
    this.last = -Infinity;
    if (!this.drawnSmall) {
      this.map.mask = null;
      this.clip.clear();
      this.box = null;
    }
  }

  /**
   * A new map: a new run, act or the Cow Level. Into Tristram or the Cow Level the act's map is put aside, and back
   * from it the act's map is hers again, as D2 keeps a level's automap (HOR-7971): it came back blank, while the act's
   * floor loot lies where it fell again (pickups.ts unparkFloor, HOR-4733), outside what the map showed seen. The act's
   * ground and scenery are laid by where they lie (scenery.ts hashes each cell), so the same map fits it again.
   */
  private reset(world: World) {
    const place = placeOf(world);
    const back = this.parked?.world === world && this.parked.place === place ? this.parked.explored : null;
    this.parked = this.world === world && !isSide(this.place) && isSide(place) ? { world, place: this.place, explored: this.explored } : null;
    this.world = world;
    this.place = place;
    this.explored = back ?? new Explored();
    // Its chunks drawn again, its scenery noted again (Explored keeps each once).
    if (back) back.touchAll();
    this.laidOut = -1;
    this.last = -Infinity;
    for (const { g, cels } of this.chunks.values()) {
      g.destroy();
      cels?.destroy();
    }
    this.chunks.clear();
    this.marks.clear();
    this.glints.clear();
  }

  /**
   * A chunk: D2's cels for its tiles where the art has them (floors, then walls over them), and HOR-336's lines for
   * the rest (all of it without the art).
   */
  private drawChunk(cx: number, cy: number, textures: Map<number, Texture> | null) {
    const k = key(cx, cy);
    let chunk = this.chunks.get(k);
    const { floors, walls, celled } = this.cels(cx, cy, textures);
    const { ground, walls: wallLines, props } =
      !this.art || OUTLINE_FALLBACK ? this.explored.lines(cx, cy, celled.size ? (tx, ty) => celled.has(key(tx, ty)) : undefined) : { ground: [], walls: [], props: [] };
    if (!ground.length && !wallLines.length && !props.length && !floors.length && !walls.length) {
      if (chunk) {
        chunk.g.destroy();
        chunk.cels?.destroy();
        this.chunks.delete(k);
      }
      return;
    }
    if (!chunk) {
      chunk = { g: new Graphics(), cels: null, cx, cy };
      this.chunks.set(k, chunk);
      this.lineLayer.addChildAt(chunk.g, 0);
    }
    if (floors.length || walls.length) {
      if (!chunk.cels) this.celLayer.addChildAt((chunk.cels = new Graphics()), 0);
      const c = chunk.cels.clear();
      for (const [texture, x, y] of [...floors, ...walls]) c.texture(texture, 0xffffff, x, y, texture.frame.width, texture.frame.height);
    } else if (chunk.cels) {
      chunk.cels.destroy();
      chunk.cels = null;
    }
    const g = chunk.g.clear();
    const s = this.drawScale;
    const stroke = (runs: number[], alpha: number) => {
      if (!runs.length) return;
      const path = () => {
        for (let i = 0; i < runs.length; i += 4) g.moveTo(runs[i] * s, runs[i + 1] * s).lineTo(runs[i + 2] * s, runs[i + 3] * s);
      };
      path();
      g.stroke({ width: 3, color: COLORS.under, alpha: UNDER_ALPHA * alpha });
      path();
      g.stroke({ width: 1, color: COLORS.line, alpha });
    };
    stroke(ground, 0.9);
    stroke(wallLines, 1);
    // Blocking scenery as small diamonds as wide as it reaches, fainter than the ground's edge.
    for (const p of props) {
      const r = Math.max(1.2, p.r * s);
      g.poly([p.x * s, p.y * s - r / 2, p.x * s + r, p.y * s, p.x * s, p.y * s + r / 2, p.x * s - r, p.y * s]);
    }
    if (props.length) g.stroke({ width: 1, color: COLORS.line, alpha: 0.45 });
  }

  /** A chunk's D2 cels, placed (automapD2.ts tileCelAt): its tiles' floors' and walls', and which tiles have any. */
  private cels(cx: number, cy: number, textures: Map<number, Texture> | null) {
    const floors: [Texture, number, number][] = [];
    const walls: [Texture, number, number][] = [];
    const celled = new Set<number>();
    const art = this.art;
    if (!art || !textures) return { floors, walls, celled };
    this.explored.each(cx, cy, (tx, ty) => {
      const { floor, room } = this.explored.ground(tx, ty);
      const cels = art.cels(tx, ty, floor, room);
      if (!cels) return;
      const put = (list: [Texture, number, number][], cel: number) => {
        const info = art.cel(cel, this.drawnSmall);
        const texture = textures.get(cel);
        if (!info || !texture) return;
        const at = tileCelAt(tx, ty, info, this.drawScale);
        list.push([texture, at.x, at.y]);
        celled.add(key(tx, ty));
      };
      for (const cel of cels.floors) put(floors, cel);
      for (const cel of cels.walls) put(walls, cel);
    });
    return { floors, walls, celled };
  }

  /** The marks, each its glyph tinted its colour (MARK_STYLE), centred on its spot; the pulsing ones on `glints`. */
  private drawMarks(marks: Mark[]) {
    this.marks.clear();
    this.glints.clear();
    const s = this.drawScale;
    for (const kind of Object.keys(MARK_STYLE) as MarkKind[]) {
      const { color, glyph, pulse } = MARK_STYLE[kind];
      const mine = marks.filter((m) => m.kind === kind);
      if (!mine.length) continue;
      const g = pulse ? this.glints : this.marks;
      const texture = glyphTexture(glyph);
      // A pixel of edge each side (glyphCanvas), one screen pixel a glyph pixel.
      const { w, h } = glyphSize(glyph);
      for (const m of mine) g.texture(texture, color, Math.round(m.x * s - (w + 2) / 2), Math.round(m.y * s - (h + 2) / 2), w + 2, h + 2);
    }
  }
}

