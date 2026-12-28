// The Rogue Encampment's Christmas tree (HOR-9087): D2's own pine from the Frigid Highlands (Expansion/Siege/
// pinetree.dt1, the tallest piece of scenery.json's snowfield stamps), stood by the waypoint while the event runs
// (christmas.ts), with small coloured lights twinkling on its boughs, a gold one at its top, and the Blood Moor's chests
// under it as presents, tinted red, green and gold. Only seen: its twinkle draws from cosmeticRandom's phases, never the run's.
// Without the snowfield's art (an extraction before its stamps), no tree.
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { SimMath } from './simMath.ts';
import { d2Url } from './d2url.ts';
import { loadPage } from './ground.ts';
import { PRESENTS_WANTED } from './quests.ts';

/** An atlas frame as scenery.json lays it. */
export interface TreeSheet {
  page: number;
  x: number;
  y: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
}

/** What the tree needs of scenery.json: the snowfield set's pages and stamps, the Blood Moor's chests. */
export interface TreeManifest {
  sets: Record<string, { pages: string[]; stamps?: { rows: { stamps: { pieces: { layer: string; prop: TreeSheet }[] }[] }[] }; chests?: { prop: TreeSheet }[] }>;
}

/** The set whose stamps hold D2's pine, and the one whose chests are the presents: the camp's own act's, loaded with it. */
const SNOWFIELD = 'snowfield';
const MOOR = 'moor';

/** A frame and the page it's on. */
export interface TreePiece {
  page: string;
  sheet: TreeSheet;
}

/**
 * D2's pine from the snowfield set (the tallest wall piece of its stamps is the big pine, 334 px high, pinetree.dt1's
 * second) and the Blood Moor's chests for presents (none without them); null without the snowfield's stamps.
 */
export function christmasArt(manifest: TreeManifest | null | undefined): { pine: TreePiece; chests: TreePiece[] } | null {
  const set = manifest?.sets[SNOWFIELD];
  if (!set?.stamps) return null;
  let pine: TreeSheet | null = null;
  for (const row of set.stamps.rows) for (const stamp of row.stamps) for (const piece of stamp.pieces) if (piece.layer === 'wall' && (!pine || piece.prop.frameHeight > pine.frameHeight)) pine = piece.prop;
  if (!pine) return null;
  const moor = manifest?.sets[MOOR];
  const chests = (moor?.chests ?? []).map((c) => ({ page: moor!.pages[c.prop.page], sheet: c.prop }));
  return { pine: { page: set.pages[pine.page], sheet: pine }, chests };
}

/**
 * Where the tree stands in the camp: on the open grass below the waypoint (town.json's at 2080, 1792), which every run
 * starts from, in full view. By the bonfire it stood half behind the heroes' ring and the wagon (the owner, 4 Dec: "not
 * sure if this is the best place for it").
 */
export const TREE_SPOT = { x: 1936, y: 1960 } as const;

/** What a click on it says (HOR-9089, Game.ts talkToTree): once the presents are brought, and while some are still Krampus's. */
export const TREE_THANKS = 'The Rogues thank you for their presents. Merry Christmas!';
export const treeWaits = (found: number) => `The Rogues' stolen presents: ${found} of ${PRESENTS_WANTED} taken back from Krampus. Bring all of them here.`;
/** The twelve more for Krampus's Mask (HOR-9177): while some are still his, and the line as the tree gives the Mask. */
export const maskWaits = (found: number) => `Krampus still holds presents: ${found} of ${PRESENTS_WANTED} more taken back, for Krampus's Mask.`;
export const MASK_GIVEN = 'Krampus still holds more presents. Take them back for his Lash!';
/** The twelve more for Krampus's Lash (HOR-9184): while some are still his, and the line as the tree gives it. */
export const lashWaits = (found: number) => `Krampus still holds presents: ${found} of ${PRESENTS_WANTED} more taken back, for Krampus's Lash.`;
export const LASH_GIVEN = 'Krampus still holds more presents. Take them back for his Hide!';
/** The twelve more for Krampus's Hide (HOR-9188), the last: while some are still his, and the line as the tree gives it. */
export const hideWaits = (found: number) => `Krampus still holds presents: ${found} of ${PRESENTS_WANTED} more taken back, for Krampus's Hide.`;
export const HIDE_GIVEN = 'Every stolen present is back with the Rogues!';

/** The lights' colours: D2's red, gold, blue and green. */
const BULBS = [0xff3030, 0xffd040, 0x4080ff, 0x40e060];
/** The lights on the boughs, and the star's colour. */
const BULB_COUNT = 26;
const STAR = 0xfff0a0;
/** The cone the lights hang in, from the tree's feet (px): its top and bottom, and its half width at the bottom. */
const CONE = { top: -296, bottom: -70, half: 62 };
/** The presents at its feet: offsets from the tree's feet and their tints. */
const PRESENTS = [
  { dx: -40, dy: 8, tint: 0xff4a4a, chest: 0 },
  { dx: 34, dy: 12, tint: 0x5adc6a, chest: 3 },
  { dx: -2, dy: 24, tint: 0xffc850, chest: 1 },
];

/**
 * The lights' spots on the cone, pure: spread top to bottom, each at a side of the cone that widens downward, from
 * `random` (cosmetic). Offsets from the tree's feet.
 */
export function bulbSpots(count: number, random: () => number = cosmeticRandom) {
  const spots: { x: number; y: number; color: number; phase: number; rate: number }[] = [];
  for (let i = 0; i < count; i++) {
    const down = (i + 0.5 + (random() - 0.5) * 0.8) / count;
    const y = CONE.top + (CONE.bottom - CONE.top) * down;
    const half = 6 + CONE.half * down;
    spots.push({ x: (random() * 2 - 1) * half, y, color: BULBS[i % BULBS.length], phase: random() * Math.PI * 2, rate: 1.5 + random() * 2 });
  }
  return spots;
}

/** A soft round glow, drawn once, that every light takes. */
let glowTexture: Texture | null = null;
function glow() {
  if (glowTexture) return glowTexture;
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fill.addColorStop(0, 'rgba(255,255,255,1)');
  fill.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  fill.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  glowTexture = Texture.from(canvas);
  return glowTexture;
}

export class ChristmasTree {
  readonly x: number;
  readonly y: number;
  private readonly layer: Container;
  private readonly bulbs: { sprite: Sprite; phase: number; rate: number }[] = [];
  /** Everything it put in the layer, taken out as the camp goes (leave). */
  private readonly sprites: Sprite[] = [];
  private time = 0;
  /** Gone with its camp: a tree still loading never lands. */
  private gone = false;

  constructor(layer: Container, art: NonNullable<ReturnType<typeof christmasArt>>, spot: { x: number; y: number } = TREE_SPOT) {
    this.layer = layer;
    this.x = spot.x;
    this.y = spot.y;
    void this.lay(art);
  }

  private async lay(art: NonNullable<ReturnType<typeof christmasArt>>) {
    const piece = async ({ page, sheet }: TreePiece) => this.sprite(await loadPage(d2Url(page)), sheet);
    let tree: Sprite;
    const chests: Sprite[] = [];
    try {
      tree = await piece(art.pine);
      for (const present of PRESENTS) {
        const box = art.chests[present.chest] ?? art.chests[0];
        if (!box) break;
        const chest = await piece(box);
        chest.position.set(this.x + present.dx, this.y + present.dy);
        chest.zIndex = this.y + present.dy;
        chest.tint = present.tint;
        chests.push(chest);
      }
    } catch {
      return;
    }
    if (this.gone || this.layer.destroyed) return;
    tree.position.set(this.x, this.y);
    tree.zIndex = this.y;
    this.layer.addChild(tree, ...chests);
    this.sprites.push(tree, ...chests);
    const texture = glow();
    for (const spot of bulbSpots(BULB_COUNT)) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.tint = spot.color;
      sprite.scale.set(0.65);
      sprite.position.set(this.x + spot.x, this.y + spot.y);
      // Over the tree's boughs, under whoever walks in front of it.
      sprite.zIndex = this.y + 0.1;
      this.layer.addChild(sprite);
      this.sprites.push(sprite);
      this.bulbs.push({ sprite, phase: spot.phase, rate: spot.rate });
    }
    const star = new Sprite(texture);
    star.anchor.set(0.5);
    star.blendMode = 'add';
    star.tint = STAR;
    star.scale.set(1.8);
    star.position.set(this.x + 2, this.y + CONE.top - 14);
    star.zIndex = this.y + 0.1;
    this.layer.addChild(star);
    this.sprites.push(star);
    this.bulbs.push({ sprite: star, phase: 0, rate: 0.8 });
  }

  private sprite(page: Texture, sheet: TreeSheet) {
    const sprite = new Sprite(new Texture({ source: page.source, frame: new Rectangle(sheet.x, sheet.y, sheet.frameWidth, sheet.frameHeight) }));
    sprite.anchor.set(sheet.originX / sheet.frameWidth, sheet.originY / sheet.frameHeight);
    return sprite;
  }

  /** How tall it stands over its feet (the pine's), for its name on hover. */
  get height() {
    return -CONE.top;
  }

  /** The pine's picture once laid, or null (for the camp's hover light). */
  picture(): Sprite | null {
    const pine = this.sprites[0];
    return pine && !pine.destroyed ? pine : null;
  }

  /** Whether a world point is on the tree: its cone of boughs or the presents at its feet, not the picture's empty corners. */
  on(x: number, y: number) {
    const dx = x - this.x;
    const dy = y - this.y;
    if (dy > 32 || dy < CONE.top - 20) return false;
    const down = Math.max(0, Math.min(1, (dy - CONE.top) / (CONE.bottom - CONE.top)));
    return Math.abs(dx) <= 14 + (CONE.half + 10) * down || (dy > -20 && Math.abs(dx) <= 56);
  }

  /** The lights twinkle, each on its own beat. */
  update(dt: number) {
    this.time += dt;
    for (const bulb of this.bulbs) {
      if (bulb.sprite.destroyed) continue;
      bulb.sprite.alpha = 0.55 + 0.45 * SimMath.sin(this.time * bulb.rate + bulb.phase);
    }
  }

  /** Its camp is going: out of the layer, and a tree still loading never lands. The pages stay Assets' (loadPage). */
  leave() {
    this.gone = true;
    for (const sprite of this.sprites) if (!sprite.destroyed) sprite.destroy();
    this.sprites.length = 0;
    this.bulbs.length = 0;
  }
}
