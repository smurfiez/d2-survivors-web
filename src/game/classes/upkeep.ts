// Effects that outlast a cast: a per-frame hook on game time (auras, dashes, buffs), and the looping D2 overlays
// that ride on a unit (the aura and state overlays of states.txt, drawn behind or in front of it).
// Both sit on effects.ts's schedule(), so the game loop doesn't need to know about them: a class starts its upkeep
// from any skill's cast() and it runs, paused with the game, until the run's world is thrown away.
import { sumState } from '../checksum.ts';
import { Sprite } from 'pixi.js';
import { effectOpacity } from '../effectOpacity.ts';
import { dealAs } from '../combat.ts';
import { schedule } from '../effects.ts';
import type { World } from '../types.ts';
import { missileOpacity } from '../missiles.ts';

export type Upkeep = (world: World, dt: number) => void;

const upkeeps = new WeakMap<World, Map<string, Upkeep>>();
// The checksum's (HOR-7090): which effects that outlast a cast are kept up.
sumState('upkeep', (world) => { const runs = upkeeps.get(world); return runs && [...runs.keys()]; });

/**
 * Runs `run` once a frame of game time from the next frame on, after the frame's skills, projectiles and effects.
 * Each `key` registers once per world (one run), so calling this from every cast is cheap.
 */
export function everyFrame(world: World, key: string, run: Upkeep) {
  let runs = upkeeps.get(world);
  if (!runs) {
    const list = new Map<string, Upkeep>();
    runs = list;
    upkeeps.set(world, list);
    let last = world.time;
    const tick = () => {
      const dt = world.time - last;
      last = world.time;
      for (const [name, fn] of list) {
        // What it deals is the class's upkeep's for the balance probe, not the skill's whose cast started it.
        world.source = `${name} upkeep`;
        fn(world, dt);
      }
      again();
    };
    // Its tick is scheduled under no element, so the element of the cast that started it (a Holy Bolt's magic) isn't
    // replayed every frame: each upkeep deals its own (HOR-1029).
    const again = () => dealAs(world, null, () => schedule(world, 0, tick));
    again();
  }
  if (!runs.has(key)) runs.set(key, run);
}

/**
 * A slot for one looping D2 overlay on a unit, like an aura under the hero. Its sprite lives in the world's layer, so
 * it goes when the run ends. `fades` false keeps it whole under VIDEO OPTIONS' SKILL EFFECTS: the restart glow is no
 * skill's (HOR-3938).
 */
export class RidingOverlay {
  private sprite: Sprite | null = null;
  private name: string | null = null;
  private time = 0;
  private world: World;
  private fades: boolean;

  constructor(world: World, { fades = true }: { fades?: boolean } = {}) {
    this.world = world;
    this.fades = fades;
  }

  /**
   * Plays overlay `name` on (x, y), looping; null (or art that isn't extracted) hides it. overlay.txt's PreDraw
   * overlays (`behind`) sort just behind the unit, the rest just in front. `scale` sizes it about its anchor (1: D2's).
   */
  update(name: string | null, x: number, y: number, dt: number, behind: boolean, alpha = 1, scale = 1) {
    const anim = name ? this.world.art.missiles[name] : undefined;
    if (!name || !anim) {
      if (this.sprite) this.sprite.visible = false;
      this.name = null;
      return;
    }
    if (!this.sprite || this.sprite.destroyed) {
      this.sprite = new Sprite(anim.frames[0][0]);
      this.world.layer.addChild(this.sprite);
    }
    const sprite = this.sprite;
    if (name !== this.name) {
      this.name = name;
      this.time = 0;
      sprite.anchor.set(anim.anchorX, anim.anchorY);
      sprite.blendMode = anim.blend;
    }
    this.time += dt;
    sprite.texture = anim.frames[0][Math.floor(this.time * anim.fps) % anim.framesPerDirection];
    sprite.position.set(x, y);
    sprite.scale.set(scale);
    sprite.zIndex = y + (behind ? -0.5 : 0.5);
    // The hero's auras and states draw at VIDEO OPTIONS' SKILL EFFECTS (HOR-842), read live: an aura lasts the run.
    // An overlay D2 draws see-through shows as much (HOR-3606: Whirlwind's rings, a quarter).
    sprite.alpha = alpha * (this.fades ? effectOpacity() : 1) * missileOpacity(name);
    sprite.visible = true;
  }

  /** Its sprite gone, for a unit that goes before its world does (the camp's standing heroes, HOR-4646). */
  remove() {
    if (this.sprite && !this.sprite.destroyed) this.sprite.destroy();
    this.sprite = null;
    this.name = null;
  }
}
