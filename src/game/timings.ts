// Monsters' animation timings, from the player's own files (HOR-1650, the co-op design's §1.3; the owner, 25 Oct): each
// look's modes, their frames a direction, their rate and their animdata.d2 events, which time a monster's blows, shots
// and casts. The Units part writes them (tools/extract-units.ts extractTimings) and the game reads them whole before a
// run starts, so in a lockstep run (a replay's) a monster's blow lands on the same tick whatever art this machine has
// loaded. A look's own sheet always plays as its timings say, so the bank's own animation is the one in play whenever
// it's in (timedAnim); without the file (an older extraction), or outside lockstep, the monster times by the art it
// wears, as on main.

/** One mode's timing. */
export interface ModeTiming {
  framesPerDirection: number;
  fps: number;
  events?: Record<number, number>;
}

/** timings.json. */
export interface MonsterTimings {
  version: 1;
  looks: Record<string, Record<string, ModeTiming>>;
}

let timings: MonsterTimings | null = null;

/** The extraction's timings, read once as the game loads (assets.ts); null takes them away (tests). */
export function useTimings(read: unknown) {
  timings = readTimings(read);
}

/** `raw` as timings, or null unless it is one: the version, then each mode's numbers. */
export function readTimings(raw: unknown): MonsterTimings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { version, looks } = raw as Partial<MonsterTimings>;
  if (version !== 1 || typeof looks !== 'object' || looks === null) return null;
  return { version, looks };
}

/** Whether the game has the timings (an extraction from before HOR-1650 doesn't). */
export const haveTimings = () => timings !== null;

/** `look`'s `mode` timing (NU, WL, A1, S1...), or null: no such mode, or no timings at all. */
export function timingOf(look: string | null | undefined, mode: string): ModeTiming | null {
  if (!timings || !look) return null;
  return timings.looks[look]?.[mode] ?? null;
}

/** Every mode `look` has by the timings, each its timing; null when they don't know the look (or there are none). */
export function modesOf(look: string | null | undefined): Readonly<Record<string, ModeTiming>> | null {
  if (!timings || !look) return null;
  return timings.looks[look] ?? null;
}

/** Whether `look` has `mode` by the timings; undefined when the timings don't know the look. */
export function hasMode(look: string | null | undefined, mode: string): boolean | undefined {
  if (!timings || !look) return undefined;
  const modes = timings.looks[look];
  return modes ? !!modes[mode] : undefined;
}

/** Whether the run never waits on this machine's art (monsterBank.ts MonsterBank.lockstep), set as each run starts. */
let lockstepRun = false;
export function timeLockstep(on: boolean) {
  lockstepRun = on;
}
/** Whether the run under way is in lockstep (timeLockstep): what plays times by the extraction's data, never its art. */
export const lockstepTimed = () => lockstepRun;

/** Whether `anim` plays as `timing` says: its frames a direction, its rate and its events. */
function plays(anim: { framesPerDirection: number; fps?: number; events?: Record<number, number> }, timing: ModeTiming) {
  if (anim.framesPerDirection !== timing.framesPerDirection || anim.fps !== timing.fps) return false;
  const a = Object.entries(anim.events ?? {});
  const b = timing.events ?? {};
  return a.length === Object.keys(b).length && a.every(([frame, kind]) => b[Number(frame)] === kind);
}

/** Lockstep's timed stand-ins, made once: by the frames they draw with, or by the monster with none. */
const timed = new WeakMap<object, Map<string, TimedAnim>>();

/** What timedAnim needs of an animation (sprites.ts Anim). */
export interface TimedAnim {
  frames: unknown[][];
  directions: number;
  framesPerDirection: number;
  anchorX: number;
  anchorY: number;
  fps?: number;
  events?: Record<number, number>;
}

/**
 * The animation a monster plays a mode (`code`) of `look` by (HOR-1650): `drawn` itself, the bank's own object,
 * whenever it already plays as the timings say (a look's own sheet always does) or the run waits on art as on main (no
 * timings, or not lockstep: a mode with no art then isn't played, as on main). Only in lockstep, where `drawn` is a
 * stand-in's or missing, one timed by the timings over its frames, or over `bare` (the frame the monster shows), made
 * once and kept beside `key`; and none where the timings say the look has no such mode.
 */
export function timedAnim<A extends TimedAnim>(look: string | null | undefined, code: string, drawn: A | undefined | null, key: object, bare: () => A): A | undefined {
  const timing = timingOf(look, code);
  if (!lockstepRun) return drawn ?? undefined;
  if (!timing) return hasMode(look, code) === false ? undefined : (drawn ?? undefined);
  if (drawn && plays(drawn, timing)) return drawn;
  const base = drawn ?? bare();
  const at = drawn ?? key;
  let cache = timed.get(at);
  if (!cache) timed.set(at, (cache = new Map()));
  const name = `${look}/${code}`;
  let anim = cache.get(name) as A | undefined;
  // Made again only when the frames it draws with change (its stand-in's came, or another frame shows).
  if (!anim || (anim.frames !== base.frames && anim.frames[0]?.[0] !== base.frames[0]?.[0])) {
    anim = { ...base, framesPerDirection: timing.framesPerDirection, fps: timing.fps, events: timing.events };
    cache.set(name, anim);
  }
  return anim;
}

/** Whether a monster of `look` keeps its mode as its art comes in: in lockstep it played by the look's timings all along. */
export const timedAlong = (look: string | null | undefined) => lockstepRun && hasMode(look, 'WL') !== undefined;
