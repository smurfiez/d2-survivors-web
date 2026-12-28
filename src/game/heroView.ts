// The in-world hero: a container of layer sprites (head, torso, arms, weapon, shield...) that D2 re-stacks every frame
// in the order the animation's COF gives for that direction and frame. classes/gear.ts says what's worn.
import { warlockInstalled } from './classes/warlockInstalled.ts';
import { Container, Sprite, Texture, type BLEND_MODES } from 'pixi.js';
import type { HeroAnim, HeroLook } from './classes/gear.ts';
import { floorSpeed } from './sprites.ts';

/** D2's game ticks a second: most of a hero's modes play a frame a tick. */
const D2_FPS = 25;
/** What D2 plays a hero's idle at (animdata.d2 speed 128 of 256: SONUHTH), for an extract that didn't keep the rates. */
const IDLE_FPS = 12.5;
/** A subtile of D2's floor is 16√2 px across the screen (sprites.ts floorSpeed). */
const SUBTILE_ACROSS = 16 * Math.SQRT2;
/**
 * How far a planted foot slides back in a frame of each run (RN), in px sideways: measured on the sheets in the
 * gallery (window.gallery.feet, facing E and W; HOR-195, HOR-199), the same in every weapon class. The wereforms' are
 * their own. D2's animdata.d2 RN rates don't keep feet to the floor (at D2's 9 subtiles a second, ~204 px across, a
 * Necromancer's 25 fps feet run at 375 px a second, a Druid's 16.4 at 172, a Werewolf's 10.2 at 130), so the run follows
 * each sheet's stride instead, as HOR-195 chose for the Sorceress.
 */
export const RUN_STRIDE: Record<string, number> = {
  amazon: 14,
  assassin: 12.5,
  barbarian: 10.5,
  druid: 11,
  necromancer: 14.5,
  paladin: 16,
  sorceress: 12.7,
  // Baked RN, E/W planted feet across frames 1–3 and 8–10 (HOR-4429).
  ...(warlockInstalled && { warlock: 12 }),
  werewolf: 13,
  werebear: 13,
};
/** A sheet that wasn't measured: the Sorceress's (16 fps at D2's run velocity). */
const STRIDE = 12.7;

/** The rate D2 plays a hero's mode at, in frames a second: its animdata.d2 speed (the idle about half the rest's). */
export function heroFps(anim: HeroAnim, idle = false) {
  return anim.fps ?? (idle ? IDLE_FPS : D2_FPS);
}

/**
 * Frames of the run a step at screen velocity (vx, vy) px a second for `dt` seconds covers, on a sheet whose planted
 * foot slides `stride` px a frame sideways (RUN_STRIDE): at D2's run velocity a Sorceress's 16 fps, a Barbarian's 19,
 * a Paladin's 13; faster or slower with the hero's speed (Faster Run/Walk, a chill), so her feet keep to the floor. Down
 * the screen a pixel is twice the floor it is sideways (sprites.ts floorSpeed), so her stride quickens running toward
 * or away from the camera.
 */
export function runFrames(vx: number, vy: number, dt: number, stride = STRIDE) {
  return (dt * floorSpeed(vx, vy) * SUBTILE_ACROSS) / stride;
}

/** D2's draw effects for transparent layers (COF byte 4), as Pixi alpha and blend modes. */
const EFFECTS: Record<number, { alpha?: number; blendMode?: BLEND_MODES }> = {
  0: { alpha: 0.75 }, // 25% transparent
  1: { alpha: 0.5 },
  2: { alpha: 0.25 }, // 75% transparent
  3: { blendMode: 'add' }, // modulate: lights up what's behind
  4: { blendMode: 'multiply' }, // burn
  6: { blendMode: 'multiply' }, // mod2x, approximated
  7: { blendMode: 'multiply' },
};

export class HeroView extends Container {
  /**
   * The layers D2 casts the hero's shadow from (the COF's shadow flags), drawn the same way and kept in step with the
   * hero while it has a parent. A lighting pass can add it to its own layer and skew, squash and darken it.
   */
  readonly shadow = new Container();
  /**
   * A look worn instead of the hero's own while it's set: the Druid's wereforms, from their composite sheets
   * (classes/gear.ts compositeLook). The game draws the hero from it mode for mode (the form's own NU, RN, A1, SC...,
   * its idle where it has no such mode) until it's cleared; a fallen hero is drawn as himself. Each run's HeroView
   * starts without one.
   */
  form: HeroLook | null = null;
  /**
   * The look she's drawn in now, her equipped gear's layers (Game.ts animateHero keeps it): what a double of her wears,
   * the Amazon's Decoy (HOR-6149). Null until the game has drawn her.
   */
  worn: HeroLook | null = null;
  private slots: Sprite[] = [];
  private shadowSlots: Sprite[] = [];

  /** Shows `frame` of `anim` facing `direction` (D2 numbering): each worn layer's sprite, back to front. */
  show(anim: HeroAnim, direction: number, frame: number) {
    const index = direction * anim.framesPerDirection + frame;
    stack(this.slots, this, anim, index, false);
    if (this.shadow.parent) stack(this.shadowSlots, this.shadow, anim, index, true);
  }

  /** A single picture centred on the hero's feet: the placeholder when no D2 art was extracted. */
  showStill(texture: Texture) {
    const sprite = slot(this.slots, this, 0);
    sprite.texture = texture;
    sprite.anchor.set(0.5);
    sprite.position.set(0, 0);
    hide(this.slots, 1);
  }

  /** Takes the shadow with it, wherever it was added; the layer textures stay (classes/gear.ts owns them). */
  override destroy(options?: Parameters<Container['destroy']>[0]) {
    this.shadow.destroy({ children: true });
    super.destroy(options);
  }
}

/** Points the first sprites of `slots` at the frame's layers in draw order, so their order is the COF's; hides the rest. */
function stack(slots: Sprite[], parent: Container, anim: HeroAnim, index: number, shadowOnly: boolean) {
  let n = 0;
  for (const i of anim.order[index]) {
    const layer = anim.layers[i];
    const frame = layer.frames[index];
    if (!frame || (shadowOnly && !layer.shadow)) continue;
    const sprite = slot(slots, parent, n++);
    sprite.texture = frame.texture;
    sprite.position.set(frame.x, frame.y);
    const effect = layer.blend === undefined ? undefined : EFFECTS[layer.blend];
    const alpha = effect?.alpha ?? 1;
    const blendMode = effect?.blendMode ?? 'normal';
    if (sprite.alpha !== alpha) sprite.alpha = alpha;
    if (sprite.blendMode !== blendMode) sprite.blendMode = blendMode;
  }
  hide(slots, n);
}

/** Hides the slots from `from` on, letting go of their textures (gear taken off is freed once the new look is in). */
function hide(slots: Sprite[], from: number) {
  for (let i = from; i < slots.length; i++) {
    if (!slots[i].visible) continue;
    slots[i].visible = false;
    slots[i].texture = Texture.EMPTY;
  }
}

function slot(slots: Sprite[], parent: Container, i: number) {
  let sprite = slots[i];
  if (!sprite) {
    sprite = new Sprite();
    slots.push(sprite);
    parent.addChild(sprite);
  }
  sprite.visible = true;
  if (sprite.anchor.x !== 0 || sprite.anchor.y !== 0) sprite.anchor.set(0);
  return sprite;
}
