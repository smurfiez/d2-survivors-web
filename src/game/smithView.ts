// The act's smith standing by its portal (HOR-489, smith.ts): her D2 sheet (tools/extract-units.ts, npcs.json) in her
// neutral mode, the idle D2's town NPCs stand in, turned to the hero as D2's turn to whoever comes up, her name over
// her head. Without the extracted art, a plain shape in her place.
import { Graphics, Sprite } from 'pixi.js';
import { d2Url } from './d2url.ts';
import { litFilter } from './monsterBar.ts';
import { SMITHS, type SmithId } from './smith.ts';
import { animFrame, d2Direction, loadAnim, type Anim, type SheetInfo } from './sprites.ts';
import type { World } from './types.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/** Above the floor's item names, as D2 prints a unit's name over the field (pickups.ts LABEL_Z is 100000). */
const NAME_Z = 100_001;
/** Her name this far over her feet when her art isn't in (the sheet's own height is used once it is). */
const NAME_HEIGHT = 76;

let manifest: Promise<Record<string, Record<string, SheetInfo>> | null> | null = null;
const anims = new Map<string, Promise<Anim | null>>();

/** Her neutral mode's frames, fetched once and kept (each smith's is a few tens of KB); null without the extraction. */
export function smithArt(id: SmithId): Promise<Anim | null> {
  return npcArt(id);
}

/** npcs.json, fetched once and kept: every look's sheets by its monstats.txt Id; null without the extraction. */
export function npcSheets(): Promise<Record<string, Record<string, SheetInfo>> | null> {
  manifest ??= fetch(d2Url('npcs.json'))
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  return manifest;
}

/**
 * Anyone's idle in npcs.json by monstats.txt Id, or another of its sheets (`mode`): the act smiths', Deckard Cain's
 * (cain2, HOR-1635), and Tyrael's and his wings (tyrael3, HOR-3194). Fetched once and kept; null without the extraction
 * or without that one (an extraction from before HOR-1632 has no Cain, one from before HOR-3194 no Tyrael).
 */
export function npcArt(id: string, mode = 'NU'): Promise<Anim | null> {
  const key = `${id}/${mode}`;
  let anim = anims.get(key);
  if (!anim) {
    anim = npcSheets().then((sheets) => {
      const info = sheets?.[id]?.[mode];
      return info ? loadAnim(info).catch(() => null) : null;
    });
    anims.set(key, anim);
  }
  return anim;
}

export class SmithView {
  readonly id: SmithId;
  readonly x: number;
  readonly y: number;
  /** Her frame, which the shadows cast (shadows.ts) once her art is in. */
  readonly sprite = new Sprite();
  private anim: Anim | null = null;
  private placeholder: Graphics | null = null;
  private label: WorldLabel;
  private time = 0;
  private gone = false;
  private lit = false;

  constructor(world: World, id: SmithId, x: number, y: number) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    this.sprite.visible = false;
    world.layer.addChild(this.sprite);
    this.label = worldLabel(SMITHS[id].name);
    this.label.position.set(x, y - NAME_HEIGHT);
    this.label.zIndex = NAME_Z;
    world.layer.addChild(this.label);
    const shape = new Graphics().ellipse(0, -30, 10, 28).fill({ color: 0x8a6a40, alpha: 0.9 }).circle(0, -62, 8).fill({ color: 0xc8a070 });
    shape.position.set(x, y);
    shape.zIndex = y;
    world.layer.addChild(shape);
    this.placeholder = shape;
    void smithArt(id).then((anim) => {
      if (!anim || this.gone) return;
      this.anim = anim;
      this.placeholder?.destroy();
      this.placeholder = null;
      if (this.lit) this.sprite.filters = [litFilter()];
      this.sprite.anchor.set(anim.anchorX, anim.anchorY);
      this.sprite.visible = true;
      const height = anim.frames[0][0].height * anim.anchorY;
      this.label.position.set(this.x, this.y - height - 4);
      this.update(world, 0);
    });
  }

  /** Her idle plays on at D2's rate, and she turns to face the hero. */
  update(world: World, dt: number) {
    const anim = this.anim;
    if (!anim || this.gone) return;
    this.time += dt;
    const { player } = world;
    const direction = d2Direction(player.x - this.x, player.y - this.y, anim.directions);
    this.sprite.texture = animFrame(anim, direction, this.time, anim.fps ?? 12.5);
  }

  /**
   * Lit, as D2 lights the NPC under the cursor (HOR-1046, as HOR-804 lights a monster), so a click on her reads as one
   * on her and not a walk past her. Her name stays over her either way (HOR-489): a finger or a pad has no hover.
   */
  light(on: boolean) {
    if (on === this.lit || this.gone) return;
    this.lit = on;
    for (const piece of [this.sprite, this.placeholder]) if (piece && !piece.destroyed) piece.filters = on ? [litFilter()] : null;
  }

  /** She's left with the field: through the portal, or a new run. Her art stays fetched for the next act's turn. */
  remove() {
    this.gone = true;
    // A new run's clear of the world's layer may have destroyed them already.
    for (const piece of [this.sprite, this.label, this.placeholder]) if (piece && !piece.destroyed) piece.destroy();
    this.placeholder = null;
  }
}
