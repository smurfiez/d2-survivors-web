// Tyrael's wings on a hero (HOR-3194, the Shattered Light's reward; quests.ts wingsWorn): D2's TY LA and RA idle layers
// (npcs.json tyrael3's `wings`, tools/extract-tyrael.ts), light added over what's behind, one view of them turned to
// her facing. Cosmetic only: no stat, nothing the leaderboard sees.
//
// D2 draws the wings from one direction, so they're turned by draw order and a squash, as the prototype the owner saw
// had them (proto/tyrael-wings, 25 Oct: "good enough as POC"): behind her facing the camera, over her back facing away
// up the screen, narrowed side-on and mirrored facing left. The turn is eased, so they swing round with her rather
// than snap between facings. Not drawn in a Druid's wereform, whose four-legged body has no shoulders for them, nor as
// she falls.
import { Sprite, type Container, type Texture } from 'pixi.js';
import { d2Url } from './d2url.ts';
import { npcArt, npcSheets } from './smithView.ts';

/** npcs.json's look and sheet. */
export const WINGS_ART = { id: 'tyrael3', mode: 'wings' } as const;

/**
 * How they sit on a hero, the prototype's as the owner saw them: 0.44 of Tyrael's size, 10 px up her back, 0.42 of their
 * width side-on, at 15 frames a second (D2's 25 for Tyrael himself is a hurried flutter on a hero half his size).
 */
export const WINGS_TUNE = { scale: 0.44, lift: 10, side: 0.42, fps: 15 };
/** Seconds the turn takes to come most of the way round to a new facing (a time constant). */
export const WINGS_EASE = 0.09;
/** Facing at least this far up the screen (of the facing's length), she faces away: the wings are over her back. */
const AWAY = -0.25;

/** The wings' frames in order: their sheet lays them in rows of ten (extract-tyrael.ts WINGS_ROW). */
let frames: Texture[] | null = null;
let anchor = { x: 0.5, y: 0.5 };
let loading: Promise<void> | null = null;

/** Starts fetching their frames, once; nothing comes of it without the extraction (an older one: no wings drawn). */
export function loadWings(): Promise<void> {
  loading ??= npcArt(WINGS_ART.id, WINGS_ART.mode)
    .then((anim) => {
      if (!anim) return;
      frames = anim.frames.flat();
      anchor = { x: anim.anchorX, y: anim.anchorY };
    })
    .catch(() => {});
  return loading;
}

/** Their frames once in (Tyrael wears them too, tyrael.ts), or null. */
export const wingFrames = () => frames;
export const wingAnchor = () => anchor;

/**
 * Their sheet's picture and the first frame's place on it, for the character screen's button (character.ts): the URL,
 * the frame's size and the sheet's columns and rows. Null without the extraction.
 */
export async function wingsPicture(): Promise<{ url: string; width: number; height: number; columns: number; rows: number } | null> {
  const info = (await npcSheets())?.[WINGS_ART.id]?.[WINGS_ART.mode];
  if (!info) return null;
  return { url: d2Url(info.file), width: info.frameWidth, height: info.frameHeight, columns: info.framesPerDirection, rows: info.directions };
}

/** The shortest turn from angle `from` to `to`, in radians (-π to π). */
export function turnBetween(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * How they're drawn for a facing at screen angle `angle`: the scale across (negative mirrored, facing left) and up,
 * and whether they're over her back (facing away up the screen) or behind her.
 */
export function wingsPose(angle: number, tune = WINGS_TUNE) {
  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  const side = Math.abs(fx);
  const across = tune.scale * (1 - (1 - tune.side) * side) * (fx < 0 ? -1 : 1);
  return { across, up: tune.scale, away: fy < AWAY };
}

/** One hero's wings: a sprite in her HeroView, kept turned and stacked each frame. */
export class HeroWings {
  private sprite: Sprite | null = null;
  private view: Container | null = null;
  private angle: number | null = null;
  private time = 0;

  /**
   * Draws them on `view` (her HeroView) for her facing (`fx`, `fy`) this frame, `dt` seconds on, or takes them off
   * while `on` is false. Fetches their art the first time they're on.
   */
  update(view: Container, fx: number, fy: number, dt: number, on: boolean) {
    if (view !== this.view) {
      this.remove();
      this.view = view;
    }
    if (!on) {
      if (this.sprite) this.sprite.visible = false;
      return;
    }
    if (!frames) {
      void loadWings();
      return;
    }
    let sprite = this.sprite;
    if (!sprite || sprite.destroyed) {
      sprite = new Sprite(frames[0]);
      sprite.blendMode = 'add';
      sprite.anchor.set(anchor.x, anchor.y);
      sprite.position.set(0, -WINGS_TUNE.lift);
      view.addChild(sprite);
      this.sprite = sprite;
    }
    sprite.visible = true;
    this.time += dt;
    sprite.texture = frames[Math.floor(this.time * WINGS_TUNE.fps) % frames.length];
    // Her facing, eased round from the last.
    const target = fx || fy ? Math.atan2(fy, fx) : (this.angle ?? Math.PI / 2);
    this.angle = this.angle === null ? target : this.angle + turnBetween(this.angle, target) * (1 - Math.exp(-dt / WINGS_EASE));
    const pose = wingsPose(this.angle);
    sprite.scale.set(pose.across, pose.up);
    // Over her back facing away, else behind her: the HeroView's first child or its last.
    const at = pose.away ? view.children.length - 1 : 0;
    if (view.getChildIndex(sprite) !== at) view.setChildIndex(sprite, at);
  }

  /** Off her for good: her view is gone (a new run) or the game is. */
  remove() {
    if (this.sprite && !this.sprite.destroyed) this.sprite.destroy();
    this.sprite = null;
    this.view = null;
    this.angle = null;
  }
}
