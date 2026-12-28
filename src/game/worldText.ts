// Text drawn in the world (item names on the floor, shrine names, a shrine's message over the hero) in D2's own
// font16, like the HUD, as a sprite. Before D2's fonts load, or without them, it falls back to Cinzel, the HTML's stand-in for Exocet.
import { Sprite, Texture, type DestroyOptions } from 'pixi.js';
import { RARITY_COLORS, type TextColor, type UiArt } from './ui.ts';
import { tr, trItem } from './lang/index.ts';
import { rememberOrigin } from './textureOrigins.ts';
import type { Rarity } from './upgrades.ts';

let ui: UiArt | null = null;

/** Hands over D2's fonts once they're loaded. */
export function useWorldFonts(art: UiArt | null) {
  ui = art;
}

/**
 * World units per font pixel: 1 where the world is drawn at least as large as the screen's CSS pixels; more where
 * it's drawn smaller (a portrait phone shows D2's 600 units across ~390 px), so a label reads at the HUD's size there,
 * as D2 prints its labels at the screen's own pixels whatever it shows of the world (HOR-214).
 */
let textScale = 1;
const live = new Set<WorldLabel>();

/** Sets the labels' scale from the world's (CSS pixels per world unit), for those up and those to come. */
export function setWorldTextScale(worldScale: number) {
  const next = Math.max(1, 1 / worldScale);
  if (next === textScale) return;
  textScale = next;
  for (const label of live) label.scale.set(textScale);
}

/** World units per font pixel now (setWorldTextScale). */
export function worldTextScale() {
  return textScale;
}

/** A label that frees its texture with it. */
export class WorldLabel extends Sprite {
  override destroy(options?: DestroyOptions) {
    live.delete(this);
    super.destroy(typeof options === 'object' ? { ...options, texture: true, textureSource: true } : { texture: true, textureSource: true });
  }
}

/**
 * `text` in font16 over the world. `marked`: D2's font8 star raised after it, in its colour, the marker on a floor
 * name the stash's Uniques tab lacks (HOR-3143).
 */
export function worldLabel(text: string, color: TextColor = 'white', maxWidth?: number, marked = false): WorldLabel {
  const font = ui?.fonts.font16;
  const draw = () =>
    font
      ? text.includes(TRADEMARK) || marked
        ? raised(text, color, marked)
        : font.canvas(text, { color: ui!.colors[color], shadow: true, ...(maxWidth && { maxWidth, balance: true }) })
      : fallback(marked ? `${text} ${MARK}` : text, color);
  const label = new WorldLabel(Texture.from(draw()));
  // Drawn again after a lost display (textureOrigins.ts).
  rememberOrigin(label.texture.source, { draw });
  label.texture.source.scaleMode = 'nearest';
  label.anchor.set(0.5, 1);
  label.scale.set(textScale);
  live.add(label);
  return label;
}

/**
 * An item's name in its rarity colour, as D2 labels gear on the ground; a magic one's built on its `base` (trItem).
 * `missing`: a unique or a set item the stash's Uniques tab lacks, its name marked (HOR-3143). `color`: another than
 * its rarity's (a magic charm's orange, pickups.ts floorColor).
 */
export function itemLabel(text: string, rarity: Rarity, base?: string, missing = false, color: TextColor = RARITY_COLORS[rarity]) {
  return worldLabel(trItem(text, rarity, base), color, undefined, missing);
}

/** D2's fonts have no ™ (Kashya's "Mercenaries: Soon™", HOR-1130): it's drawn as a small raised TM in font8. */
const TRADEMARK = '™';

/**
 * The floor's marker on a unique or a set item the Uniques tab lacks (HOR-3143): a star in font8, raised after the name
 * as the TM is, in the name's colour. D2 marks no name, and the community's filters mark one with a star.
 */
export const MARK = '*';

/**
 * `text` (in the game's language) in font16 with each ™ in it a raised TM in font8, on one canvas; `marked`, a raised
 * font8 star after it, a space apart.
 */
function raised(text: string, color: TextColor, marked: boolean) {
  const big = ui!.fonts.font16!;
  const small = ui!.fonts.font8 ?? big;
  const rgb = ui!.colors[color];
  const parts = tr(text).split(TRADEMARK);
  const pieces = parts.flatMap((part, i) => [
    ...(part ? [{ canvas: big.canvas(part, { color: rgb, shadow: true }), raised: false }] : []),
    ...(i < parts.length - 1 ? [{ canvas: small.canvas('TM', { color: rgb, shadow: true }), raised: true }] : []),
  ]);
  if (marked) pieces.push({ canvas: spaced(small.canvas(MARK, { color: rgb, shadow: true }), MARK_GAP), raised: true });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, pieces.reduce((sum, p) => sum + p.canvas.width, 0));
  canvas.height = Math.max(1, ...pieces.map((p) => p.canvas.height));
  const g = canvas.getContext('2d')!;
  let x = 0;
  for (const p of pieces) {
    g.drawImage(p.canvas, x, p.raised ? 0 : canvas.height - p.canvas.height);
    x += p.canvas.width;
  }
  return canvas;
}

/** Font pixels between a marked name and its star (HOR-3143). */
const MARK_GAP = 2;

/** `canvas` with `gap` clear pixels on its left. */
function spaced(canvas: HTMLCanvasElement, gap: number) {
  const out = document.createElement('canvas');
  out.width = canvas.width + gap;
  out.height = canvas.height;
  out.getContext('2d')!.drawImage(canvas, gap, 0);
  return out;
}

const FALLBACK: Partial<Record<TextColor, string>> = { white: '#fff', blue: '#6969ff', yellow: '#ffff64', gold: '#c7b377' };

function fallback(text: string, color: TextColor) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = "11px Cinzel, 'Palatino Linotype', serif";
  g.font = font;
  canvas.width = Math.ceil(g.measureText(text).width) + 2;
  canvas.height = 14;
  g.font = font;
  g.textBaseline = 'top';
  g.fillStyle = '#000';
  g.fillText(text, 1, 2);
  g.fillStyle = FALLBACK[color] ?? '#fff';
  g.fillText(text, 0, 1);
  return canvas;
}
