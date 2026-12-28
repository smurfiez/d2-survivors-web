// The Shattered Light's end (HOR-3194): with all ten Worldstone Shards found, Baal falls in the Worldstone Chamber and
// Tyrael stands there, where D2's Tyrael opens his portal after Baal: beside the red portal, on the hero's side, with
// Larzuk on its other (tyraelSpot, HOR-3375). D2's yellow "!" is over his head (overlay.txt npcalert, the
// Town part's). Walking up to him, or a click on him, and he says his line; the shards rise from the hero and fade,
// and his wings are the save's (quests.ts grantWings), worn at once by the hero who brought them. Once only: his "!"
// goes as he speaks, and later Baals bring him no more.
//
// His look is D2's tyrael3 in his idle (npcs.json, tools/extract-tyrael.ts): his body and, behind it, his wings as
// light. Without that extraction (an older one), a pale stand-in in his place; without the Town part's "!", none.
import { SimMath } from './simMath.ts';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { lastBoss, type Spot, type ViewAround } from './actPortal.ts';
import { alertFrame, loadTownAlert, type QuestAlert } from './campView.ts';
import { litFilter } from './monsterBar.ts';
import type { MissileLight } from './missiles.ts';
import type { Save } from './meta.ts';
import { shardsFound, wingsGranted } from './quests.ts';
import { SHARD_COUNT } from './shards.ts';
import { npcArt } from './smithView.ts';
import { animFrame, type Anim } from './sprites.ts';
import type { World } from './types.ts';
import { loadWings, wingAnchor, wingFrames } from './wings.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/** His name over him, and his line as he grants the wings. */
export const TYRAEL_NAME = 'Tyrael';
export const TYRAEL_LINE = "You have gathered what was scattered, nephalem. This light was mine before it was the world's. Wear it, and let the darkness see you coming.";

/** Where a last boss fell (actPortal.ts lastBoss's). */
interface Fell {
  act: number;
  farm?: boolean;
  terror?: object | null;
  tristram?: boolean;
}

/**
 * Whether Tyrael waits by the portal: Baal has fallen (Act V's last boss, on any difficulty, or a Terror tier of Act V,
 * whose boss is Baal; not the Cow tier's King) and the save has all ten shards and not yet the wings.
 */
export function tyraelDue(save: Save, fell: Fell): boolean {
  return shardsFound(save) >= SHARD_COUNT && !wingsGranted(save) && fell.act === 4 && !fell.farm && !fell.tristram && lastBoss(fell);
}

/** A click or tap on him: his hit box over his feet (monstats2.txt tyrael3's: 60 wide, 100 up), and a little slack. */
export const onTyrael = (dx: number, dy: number) => Math.abs(dx) <= 30 && dy <= 10 && dy >= -112;

/**
 * Where he stands by Baal's portal: `apart` across from it toward the hero and `lower` down the screen, clear of its
 * gate; and how far inside the screen's edges round her (actPortal.ts keeps a smith in sight by less), since his wings
 * spread 190 px either side and his head, name and "!" stand some 170 px over his feet.
 */
export const TYRAEL_ROOM = { apart: 120, lower: 16, above: 200, below: 50, side: 110 };

/**
 * Where he stands by Baal's portal: beside it, as D2's Tyrael stands by his, on the side toward the hero (`view`'s
 * centre), kept TYRAEL_ROOM inside the screen so he's seen whole. The smith takes the portal's other side (HOR-3375,
 * actPortal.ts smithSpotBeside).
 */
export function tyraelSpot(portal: Spot, view: ViewAround): Spot {
  const room = TYRAEL_ROOM;
  const beside = { x: portal.x + (portal.x > view.x ? -room.apart : room.apart), y: portal.y + room.lower };
  return {
    x: Math.min(view.x + view.halfW - room.side, Math.max(view.x - view.halfW + room.side, beside.x)),
    y: Math.min(view.y + view.halfH - room.below, Math.max(view.y - view.halfH + room.above, beside.y)),
  };
}

/**
 * Where he stands by a Terror tier's portals after its Baal (HOR-8944; the row a Pit tier's end opens, HOR-8286,
 * exitPortals.ts): beside the blue portal, the way home as Baal's portal leads to Harrogath, on the side away from the
 * tier's smith and as far off as she, so Larzuk keeps her side of it as by Baal's one portal; kept TYRAEL_ROOM inside the
 * screen. With no smith, beside it as by Baal's portal (tyraelSpot).
 */
export function tyraelByExits(blue: Spot, smith: Spot | null, view: ViewAround): Spot {
  if (!smith) return tyraelSpot(blue, view);
  const room = TYRAEL_ROOM;
  const x = blue.x - (smith.x - blue.x);
  return {
    x: Math.min(view.x + view.halfW - room.side, Math.max(view.x - view.halfW + room.side, x)),
    y: Math.min(view.y + view.halfH - room.below, Math.max(view.y - view.halfH + room.above, blue.y)),
  };
}

/** His light (monstats2.txt tyrael3: Light 11, white). */
export const TYRAEL_LIGHT: MissileLight = { radius: 11, color: 0xffffff };
/** Over the floor's item names, as a unit's name (smithView.ts NAME_Z). */
const NAME_Z = 100_001;
/** His height when his art isn't in, and where his name and the "!" stand over him. */
const STAND_IN_HEIGHT = 104;
/** His line, wrapped as D2 wraps overhead text (campView.ts SAY_WIDTH), and how long it stays. */
const SAY_WIDTH = 300;
const SAY_FOR = 10;
/** The shards rising off the hero as he speaks: how many, how high, how long. */
const RISE = { count: 10, height: 90, seconds: 2.6, ring: 26 };

/** Tyrael by Baal's portal: his body and wings, his name, the "!", and once he's spoken, the shards rising. */
export class TyraelView {
  readonly x: number;
  readonly y: number;
  /** His body, which the shadows cast (shadows.ts) once his art is in. */
  readonly sprite = new Sprite();
  private readonly world: World;
  private body: Anim | null = null;
  private wings: Sprite | null = null;
  private placeholder: Graphics | null = null;
  private label: WorldLabel;
  private alert: { art: QuestAlert; sprite: Sprite; time: number } | null = null;
  private line: { label: WorldLabel; left: number } | null = null;
  private rising: { sprites: Sprite[]; time: number; at: Spot } | null = null;
  private time = 0;
  private lit = false;
  private gone = false;
  /** He has spoken: his "!" is gone and the wings given. */
  spoke = false;

  constructor(world: World, x: number, y: number) {
    this.world = world;
    this.x = x;
    this.y = y;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    this.sprite.visible = false;
    world.layer.addChild(this.sprite);
    this.label = worldLabel(TYRAEL_NAME);
    this.label.position.set(x, y - STAND_IN_HEIGHT - 4);
    this.label.zIndex = NAME_Z;
    world.layer.addChild(this.label);
    const shape = new Graphics().ellipse(0, -44, 12, 40).fill({ color: 0xd8dcff, alpha: 0.85 }).circle(0, -92, 9).fill({ color: 0xf0f0ff });
    shape.position.set(x, y);
    shape.zIndex = y;
    world.layer.addChild(shape);
    this.placeholder = shape;
    void npcArt('tyrael3').then((anim) => {
      if (!anim || this.gone) return;
      this.body = anim;
      this.placeholder?.destroy();
      this.placeholder = null;
      this.sprite.anchor.set(anim.anchorX, anim.anchorY);
      this.sprite.visible = true;
      if (this.lit) this.sprite.filters = [litFilter()];
      this.update(0);
    });
    void loadWings().then(() => {
      const frames = wingFrames();
      if (!frames || this.gone) return;
      const wings = new Sprite(frames[0]);
      const anchor = wingAnchor();
      wings.anchor.set(anchor.x, anchor.y);
      wings.blendMode = 'add';
      wings.position.set(x, y);
      // Behind him, as his COF draws them.
      wings.zIndex = y - 0.5;
      world.layer.addChild(wings);
      this.wings = wings;
    });
    void loadTownAlert().then((art) => {
      if (!art || this.gone || this.spoke) return;
      const sprite = new Sprite(art.anim.frames[0][0]);
      sprite.anchor.set(0.5, 1);
      if (art.blend === 'add') sprite.blendMode = 'add';
      sprite.zIndex = NAME_Z;
      world.layer.addChild(sprite);
      this.alert = { art, sprite, time: 0 };
      this.placeAbove();
    });
  }

  /** His height over his feet: his body's frame, or the stand-in's. */
  private get height() {
    const anim = this.body;
    return anim ? anim.frames[0][0].height * anim.anchorY : STAND_IN_HEIGHT;
  }

  /** His name, and the "!" over it, over his head. */
  private placeAbove() {
    const top = this.y - this.height - 4;
    this.label.position.set(this.x, top);
    if (this.alert) this.alert.sprite.position.set(this.x, top - this.label.height - 2);
  }

  /** His idle and his wings at D2's rate, the "!" pulsing, his line and the shards' rise running out. */
  update(dt: number) {
    if (this.gone) return;
    this.time += dt;
    const anim = this.body;
    if (anim) this.sprite.texture = animFrame(anim, 0, this.time, anim.fps ?? 25);
    const frames = wingFrames();
    if (this.wings && frames) this.wings.texture = frames[Math.floor(this.time * (anim?.fps ?? 25)) % frames.length];
    this.placeAbove();
    const alert = this.alert;
    if (alert && !alert.sprite.destroyed) {
      alert.time += dt;
      alert.sprite.texture = alert.art.anim.frames[0][alertFrame(alert.time, alert.art.anim.framesPerDirection, alert.art.fps, alert.art.wait)];
    }
    if (this.line) {
      this.line.left -= dt;
      if (this.line.left <= 0) {
        if (!this.line.label.destroyed) this.line.label.destroy();
        this.line = null;
        this.label.visible = true;
      }
    }
    this.rise(dt);
  }

  /** Lit under the pointer, as D2 lights an NPC (smithView.ts). */
  light(on: boolean) {
    if (on === this.lit || this.gone) return;
    this.lit = on;
    for (const piece of [this.sprite, this.placeholder]) if (piece && !piece.destroyed) piece.filters = on ? [litFilter()] : null;
  }

  /** His light on the floor (lighting.ts beacons). */
  glow(): { x: number; y: number; light: MissileLight } {
    return { x: this.x, y: this.y, light: TYRAEL_LIGHT };
  }

  /**
   * He speaks (once): his line over his head in place of his name, his "!" gone, and the shards rising off the hero at
   * `hero` and fading in `shard`'s look.
   */
  speak(hero: Spot, shard: Texture) {
    if (this.spoke || this.gone) return;
    this.spoke = true;
    if (this.alert && !this.alert.sprite.destroyed) this.alert.sprite.destroy();
    this.alert = null;
    const label = worldLabel(TYRAEL_LINE, 'white', SAY_WIDTH);
    label.position.set(this.x, this.y - this.height - 4);
    label.zIndex = NAME_Z;
    this.world.layer.addChild(label);
    this.label.visible = false;
    this.line = { label, left: SAY_FOR };
    const sprites = Array.from({ length: RISE.count }, (_, i) => {
      const angle = (i / RISE.count) * Math.PI * 2;
      const sprite = new Sprite(shard);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.tint = 0xe4ecff;
      sprite.position.set(hero.x + SimMath.cos(angle) * RISE.ring, hero.y + SimMath.sin(angle) * RISE.ring * 0.5);
      sprite.zIndex = hero.y + 1;
      this.world.layer.addChild(sprite);
      return sprite;
    });
    this.rising = { sprites, time: 0, at: { ...hero } };
  }

  /** The shards rise off her, circling in as they go up, and fade; then they're gone. */
  private rise(dt: number) {
    const rising = this.rising;
    if (!rising) return;
    rising.time += dt;
    const t = Math.min(1, rising.time / RISE.seconds);
    const ring = RISE.ring * (1 - t * 0.7);
    rising.sprites.forEach((sprite, i) => {
      if (sprite.destroyed) return;
      const angle = (i / rising.sprites.length) * Math.PI * 2 + t * 2.5;
      sprite.position.set(rising.at.x + SimMath.cos(angle) * ring, rising.at.y + SimMath.sin(angle) * ring * 0.5 - 30 - t * RISE.height);
      sprite.alpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      sprite.scale.set(1 + t * 0.4);
    });
    if (t < 1) return;
    for (const sprite of rising.sprites) if (!sprite.destroyed) sprite.destroy();
    this.rising = null;
  }

  /** He goes with the field: through the portal, or a new run. */
  remove() {
    this.gone = true;
    const pieces: (Container | null | undefined)[] = [this.sprite, this.wings, this.label, this.placeholder, this.alert?.sprite, this.line?.label, ...(this.rising?.sprites ?? [])];
    for (const piece of pieces) if (piece && !piece.destroyed) piece.destroy();
    this.alert = null;
    this.line = null;
    this.rising = null;
  }
}
