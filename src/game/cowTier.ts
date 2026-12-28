// The Cow tier (HOR-551, HOR-531's spec §2.5): the Moo Moo Farm as a Terror tier's run, "an endless cow level that
// gets trippier with time", as a player asked.
//
// - Where it's found: behind The Siege's red portals since HOR-8155 (siege/siege.ts rollDoors: one in 12, or one of the
//   three for a hero carrying Wirt's Leg (HOR-8702: a random one, never always the last), as in D2, the leg used up as she goes in). The Pit's offers no longer roll it (a
//   farm in a push, the design's open question 7); one a save already holds stays until taken or rerolled
//   (terror.ts farmOffer).
// - The run is a tier's: its monster level, waves and affixes. Hell Bovines in a tier's nine waves, then the Cow King
//   and his 6 as the tenth (acts/index.ts COW_TIER, terrorWaves.ts), whose death clears the tier. It pays its affixes, the Cow King's
//   treasure class and a tier boss's Burning Essence of Terror (HOR-7013); no more, as Griswold gives a leg in any run and a bonus would make cows the ladder.
// - Trippier with time, in three steps of two minutes of its clock (cowStep), which follows the tier's waves (HOR-3067):
//   1. the hue drifts and the moos come oftener;
//   2. the music wobbles;
//   3. the moos come oftener still.
//   The colours cycled at step 3 (a whole turn of the colour wheel every 9 s) until HOR-3794: players
//   found it made them sick. The owner's call, 8 Nov: no Options row, the gentle drift for everyone.
//   Only the look and the sound: the herd is as hard as any tier's act all through (HOR-872, terrorBalance.ts). It was
//   Extra Fast from step 2 and doubled at step 3, and the user found the Cow tier the hardest.
//   The colours drift smoothly, never flashing (WCAG 2.3.1's three flashes a second are never near), and hold still
//   under reduced motion (prefers-reduced-motion).
import { play } from './audio.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import type { World } from './types.ts';

/** Each step's length, in seconds of the farm. */
export const COW_STEP = 120;

/** The farm's step at `seconds` into it: 1, 2 or 3. */
export function cowStep(seconds: number): 1 | 2 | 3 {
  return seconds < COW_STEP ? 1 : seconds < 2 * COW_STEP ? 2 : 3;
}

/** Whether the run is the Cow tier: a Terror tier's farm, not Tristram on its machinery from a tier's Act I (HOR-2230). */
export const cowTier = (world: Pick<World, 'farm' | 'terror' | 'tristram'>) => !!world.farm && !!world.terror && !world.tristram;

/** The Cow tier's step now, or 0 in any other run. */
export function stepOf(world: Pick<World, 'farm' | 'terror' | 'tristram' | 'time' | 'actStart'>): 0 | 1 | 2 | 3 {
  return cowTier(world) ? cowStep(world.time - world.actStart) : 0;
}

/**
 * The Game states that are no run's field: the menus, the loading screen and the camp. The trip ends on entering any of
 * them (HOR-2596), whichever way the run was left: the camp draws into the field's own scene and the music goes on.
 */
export const outOfRun = (state: string) => state === 'select' || state === 'loading' || state === 'camp';

/** Whether a Hell Bovine stands on the field, the herd the moos are the voice of (HOR-6675). */
export const herdStands = (world: Pick<World, 'enemies'>) => world.enemies.some((e) => !e.dead && e.kind === 'hellbovine');

/** Seconds between the herd's moos at `step` (D2's Hell Bovine neutral sound): oftener each step. */
export const mooEvery = (step: number) => (step >= 3 ? 1.5 : step === 2 ? 2.5 : 4);

/** The hue's drift: its period and its swing either way, in seconds and degrees. */
const DRIFT = { period: 16, swing: 25 };

/**
 * The hue the farm is turned by at `seconds` into it (a hue rotation, degrees): a slow swing of DRIFT.swing either way
 * all through, never a whole turn of the colour wheel (HOR-3794). 0 under reduced motion. Smooth: from one frame to
 * the next it moves a fraction of a degree, never a flash.
 */
export function cowHue(seconds: number, reduced: boolean): number {
  if (reduced) return 0;
  return DRIFT.swing * Math.sin((2 * Math.PI * seconds) / DRIFT.period);
}

/** The music's rate at `seconds` from step 2: a slow wobble of ±4% (its pitch with it). 1 before. */
export function musicRate(seconds: number): number {
  return cowStep(seconds) >= 2 ? 1 + 0.04 * Math.sin((2 * Math.PI * seconds) / 3) : 1;
}

/** Whether the player asked for less motion (the browser's prefers-reduced-motion). */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** How often the field's hue and the music's rate are set: often enough to look smooth, rarely enough to cost nothing. */
const REFRESH = 0.1;

/**
 * The trip as the run plays it (Game): the farm's hue on the field, the music's wobble and the moos. Set back the
 * moment the run isn't the Cow tier. The hue turns the field alone (Game.paintHue), never the floor's item names or the
 * HUD: on the whole page it read a rare's yellow name green and a magic one's blue purple (HOR-968).
 */
export class CowTrip {
  private next = 0;
  private moo = 0;
  private on = false;

  private readonly paint: (hue: number) => void;
  private readonly wobble: (rate: number) => void;

  constructor(paint: (hue: number) => void, wobble: (rate: number) => void) {
    this.paint = paint;
    this.wobble = wobble;
  }

  update(world: World, dt: number) {
    const step = stepOf(world);
    if (!step) return this.stop();
    const seconds = world.time - world.actStart;
    this.on = true;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = REFRESH;
      this.paint(cowHue(seconds, reducedMotion()));
      this.wobble(musicRate(seconds));
    }
    this.moo -= dt;
    // Only while a cow stands (HOR-6675): once the Cow King falls the field empties, and the herd's moo went on alone.
    if (this.moo <= 0 && herdStands(world)) {
      // A cosmetic draw: the run's own numbers (a harness seed's) don't move for it.
      this.moo = mooEvery(step) * (0.75 + cosmeticRandom() * 0.5);
      play('mon.hellbovine.neutral');
    }
  }

  /** Back to the plain colours and the music's own rate. */
  stop() {
    if (!this.on) return;
    this.on = false;
    this.paint(0);
    this.wobble(1);
  }
}
