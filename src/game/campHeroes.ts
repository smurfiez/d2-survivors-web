// The heroes standing round the camp's bonfire (HOR-1132): every class but the one played, each in her own gear in her
// idle (classes/gear.ts loadIdleLook, a fraction of a played hero's art), at her place in the ring (camp.ts heroSpots),
// facing the fire, turned to the hero as she comes near, lit and named under the pointer with her D2 title and level
// (HOR-687), her name in D2's Hardcore red in Hardcore's camp (HOR-3538). A click on one plays as her (Game.ts swapHero).
import type { Container } from 'pixi.js';
import type { ClassName } from './classes/kit.ts';
import type { TextColor } from './ui.ts';
import type { HeroLook } from './classes/gear.ts';
import { heroFps, HeroView } from './heroView.ts';
import { litFilter } from './monsterBar.ts';
import { d2Direction } from './sprites.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/**
 * The diagnostics' line for the heroes the camp leaves from the bonfire (HOR-5682), by their names: those whose idle
 * didn't load (classes/gear.ts loadIdleLook: the class missing from gear.json, its gear/<class>.json not loading, or
 * an idle that draws nothing). The camp shows nothing for them; null for none.
 */
export function heroesLeftOutNote(names: readonly string[]): string | null {
  return names.length ? `camp: ${names.join(', ')} not by the bonfire, their idle art didn't load from gear.json` : null;
}

/** Over the floor's names, as the camp's people's (campView.ts NAME_Z). */
const NAME_Z = 100_001;
/** A hero's height on screen over her feet, for the pointer and her name. */
const HEIGHT = 84;
/** She turns to the hero once she's this near, as the camp's people do (campView.ts TURN_NEAR). */
const TURN_NEAR = 160;

export class CampHero {
  readonly cls: ClassName;
  readonly x: number;
  readonly y: number;
  readonly view = new HeroView();
  private look: HeroLook;
  private idle: string;
  private labels: WorldLabel[];
  private time: number;
  private lit = false;
  private fire: { x: number; y: number };

  /**
   * `lines`: her name, then her title and level where she has them, over her head on hover, into `names` (over the
   * light's shade, campView.ts's names); her name in `nameColor`: white, or Hardcore's red (HOR-3538).
   */
  constructor(
    layer: Container,
    cls: ClassName,
    lines: string[],
    at: { x: number; y: number },
    look: HeroLook,
    idle: string,
    fire: { x: number; y: number },
    { names = layer, nameColor = 'white' }: { names?: Container; nameColor?: TextColor } = {},
  ) {
    this.cls = cls;
    this.x = at.x;
    this.y = at.y;
    this.look = look;
    this.idle = idle;
    this.fire = fire;
    this.time = ((at.x * 7 + at.y * 13) % 997) / 100;
    this.view.position.set(at.x, at.y);
    this.view.zIndex = at.y;
    layer.addChild(this.view);
    // Her name on top, white (Hardcore's red); under it her title and level in D2's gold, as the campfire's.
    this.labels = lines.map((text, i) => {
      const label = worldLabel(text, i === 0 ? nameColor : 'gold');
      label.position.set(at.x, at.y - HEIGHT - 4 - (lines.length - 1 - i) * 16);
      label.zIndex = NAME_Z;
      label.visible = false;
      names.addChild(label);
      return label;
    });
    this.update({ x: fire.x, y: fire.y + 1000 }, 0);
  }

  /** Her idle at D2's rate, facing the fire, or the hero once she's near. */
  update(hero: { x: number; y: number }, dt: number) {
    const anim = this.look.anims[this.idle as keyof HeroLook['anims']];
    if (!anim || this.view.destroyed) return;
    this.time += dt;
    const near = Math.hypot(hero.x - this.x, hero.y - this.y) < TURN_NEAR;
    const to = near ? hero : this.fire;
    const frame = Math.floor(this.time * heroFps(anim, true)) % anim.framesPerDirection;
    this.view.show(anim, d2Direction(to.x - this.x, to.y - this.y, anim.directions), frame);
  }

  /** Whether a world point is on her: her body over her feet. */
  under(x: number, y: number) {
    return Math.abs(x - this.x) <= 20 && y <= this.y + 8 && y >= this.y - HEIGHT;
  }

  /** Lit and named under the pointer, as the camp's people are. */
  light(on: boolean) {
    if (on === this.lit || this.view.destroyed) return;
    this.lit = on;
    this.view.filters = on ? [litFilter()] : null;
    for (const label of this.labels) label.visible = on;
  }

  /** Her pieces, for the camp's going (a new run's clear of the layer may have taken them already). */
  remove() {
    for (const piece of [this.view, ...this.labels]) if (!piece.destroyed) piece.destroy();
  }
}
