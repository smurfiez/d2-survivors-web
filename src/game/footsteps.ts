/**
 * The hero's footsteps, as D2 1.14d plays a player's (HOR-4950): her class's set (light, medium or heavy) on the ground
 * under her, two steps a run cycle on its frames, the first after a pause softer. Monsters' steps would be noise in a
 * horde, so only hers. Pure: Game.ts plays what `HeroSteps.tread` says.
 */
import type { ClassName } from './classes/kit.ts';

/**
 * The grounds sounds.txt has footsteps for, in soundenviron.txt Material's order (1-6): dirt, indoor stone, outdoor
 * stone, sand, snow, wood.
 */
export const STEP_GROUNDS = ['dirt', 'istone', 'ostone', 'sand', 'snow', 'wood'] as const;
export type StepGround = (typeof STEP_GROUNDS)[number];
export type StepWeight = 'light' | 'medium' | 'heavy';

/** Each class's footsteps, as 1.14d's Game.exe gives each its set: the Barbarian heavy, the Amazon and Paladin medium. */
export const CLASS_STEPS: Record<Exclude<ClassName, 'warlock'>, StepWeight> = {
  amazon: 'medium',
  assassin: 'light',
  barbarian: 'heavy',
  druid: 'light',
  necromancer: 'light',
  paladin: 'medium',
  sorceress: 'light',
};

/** The audio.json key of a set's running step on a ground (sounds.txt `<weight>_run_<ground>_1` and its group of four). */
export const stepKey = (weight: StepWeight, ground: StepGround) => `step.${weight}.${ground}`;

/**
 * A floor tile's ground by its DT1 material bits, in D2's order of asking: dirt (0x20), indoor stone (0x08), outdoor
 * stone (0x10), sand (0x40), wood (0x80), snow (0x400); null where it says none of them.
 */
export function tileGround(material: number): StepGround | null {
  if (material & 0x20) return 'dirt';
  if (material & 0x08) return 'istone';
  if (material & 0x10) return 'ostone';
  if (material & 0x40) return 'sand';
  if (material & 0x80) return 'wood';
  if (material & 0x400) return 'snow';
  return null;
}

/**
 * The ground under her: her floor tile's (`material`, tiles.json), else her area's sound environment's Material 1
 * (`zone`, 1-6, audio.json's environs' `material`), else dirt, as D2 falls back.
 */
export function groundOf(material: number | undefined, zone: number | undefined): StepGround {
  return (material ? tileGround(material) : null) ?? STEP_GROUNDS[(zone ?? 1) - 1] ?? 'dirt';
}

/** Steps a run cycle: D2 steps on a player's cycle's first frame and its half. */
export const STEPS_PER_CYCLE = 2;
/** The first step after a pause (longer than half again a step's time) plays at 160 of 255, as D2's does. */
export const FIRST_STEP = 160 / 255;
const PAUSE = 1.5;

/** How many of a cycle's steps fall in (`from`, `to`] of her stride, in frames of a `frames`-frame cycle. */
export function stepsBetween(from: number, to: number, frames: number) {
  if (frames <= 0 || to <= from) return 0;
  const every = frames / STEPS_PER_CYCLE;
  return Math.floor(to / every) - Math.floor(from / every);
}

/** Her steps from frame to frame: where her stride was, and when and how far apart her last steps fell. */
export class HeroSteps {
  private stride: number | null = null;
  private last = -Infinity;
  private interval = 0;

  /**
   * A frame she runs: her stride (heroView.ts, frames into her run cycle) and her cycle's length, at game time `now` in
   * seconds. The volume of the step that falls this frame (1, or FIRST_STEP after a pause), or null for none.
   */
  tread(stride: number, frames: number, now: number): number | null {
    const from = this.stride ?? stride;
    this.stride = stride;
    if (stepsBetween(from, stride, frames) === 0) return null;
    const since = now - this.last;
    const volume = since > this.interval * PAUSE ? FIRST_STEP : 1;
    this.interval = since;
    this.last = now;
    return volume;
  }

  /** She stopped: her stride takes up again from wherever it is next. */
  stop() {
    this.stride = null;
  }
}

/** tiles.json's floor tiles' material bits, by area and tile index (none where a tile has none): Game.ts reads her tile's. */
export function tileMaterials(areas: Record<string, { tiles: readonly object[] }> | undefined) {
  return new Map(Object.entries(areas ?? {}).map(([area, info]) => [area, info.tiles.map((tile) => (tile as { material?: number }).material)]));
}
