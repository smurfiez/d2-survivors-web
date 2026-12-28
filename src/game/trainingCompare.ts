// The training ground's kept result (HOR-9432, the 13 Dec gameplay audit's C5, the owner's go of 14 Dec): Larzuk's
// menu keeps what the meter read (A: its DPS over its seconds, the dummies' setup, its leading skills) and starts the
// meter over; the hero changes gear as she likes, and B, the meter since, is read over as many seconds as A had. A
// percentage only when the two are comparable: A dealt something and the dummies stand as they did. What else differs
// between the two windows (her summons, her active effects) is marked, not weighed; each opens SETTLE past its first hit.
//
// For the page's visit only: Game.ts holds it beside the world, never in it, so nothing reaches the sim, a save or a
// replay, and it copies or restores no item: it is numbers and names. Leaving the training ground drops it.
import { shortNumber } from './numberText.ts';
import type { DummyCount } from './trainingGround.ts';
import type { TextColor } from './ui.ts';

/** Seconds a window must have run before Larzuk keeps its result: a full window of the HUD's DPS (damageMeter.ts). */
export const KEEP_MIN = 5;

/**
 * Seconds from a meter's first hit to its window's start. A meter that starts cold (her first casts, a fight walked
 * into) ramps up, and one started by a change of gear has the old gear's missiles still landing; both windows skip
 * them, so A kept from a cold start and B begun mid-fight read alike (without it, one build's A/A runs read +8% and
 * +14%).
 */
export const SETTLE = 3;

/** The leading skills A keeps, the most damage first. */
export const KEPT_LEADING = 3;

/** The dummies as they stood (trainingGround.ts Training, its tier the world's). */
export interface TrainingSetup {
  kind: string;
  count: DummyCount;
  tier: number;
  undying: boolean;
}

/** What a window showed besides its damage, sampled as it ran (Game.ts, once a second; the first hit each frame). */
export interface WindowSample {
  /** Seconds from the meter's start to its first damage; null before any. */
  firstHit: number | null;
  /** The most of the hero's summons standing at once. */
  summons: number;
  /** Every effect on her the buff row showed (heroBuffs.ts ids). */
  effects: Set<string>;
}

/** A window of the meter, from SETTLE past its first hit: its seconds and damage, the dummies' setup and what it showed. */
export interface Measure {
  seconds: number;
  damage: number;
  setup: TrainingSetup;
  sample: WindowSample;
}

/** A kept: frozen numbers and names, nothing live. */
export interface KeptResult {
  seconds: number;
  damage: number;
  dps: number;
  setup: TrainingSetup;
  summons: number;
  effects: string[];
  /** Its leading skills' names, the most damage first (KEPT_LEADING). */
  leading: string[];
}

export type Comparison =
  /** No percentage: why, in a few words. */
  | { state: 'off'; reason: string }
  /** B has run fewer seconds than A: how far, no number till it's done. */
  | { state: 'running'; seconds: number }
  /** B over A's seconds: its DPS, its change on A's (0.1 for 10% more) and what else differed. */
  | { state: 'done'; dps: number; change: number; marks: string[] };

export const newSample = (): WindowSample => ({ firstHit: null, summons: 0, effects: new Set() });

/** The window's first damage `seconds` in: kept only the first time. */
export function noteHit(sample: WindowSample, seconds: number) {
  if (sample.firstHit === null) sample.firstHit = seconds;
}

/**
 * Whether a window opens `seconds` into its meter: SETTLE seconds past its first hit. B's (`kept`, A's seconds) opens
 * too once that many seconds have gone by with no hit at all, so gear that deals nothing ends as a 0 result, not a wait.
 */
export const windowOpens = (sample: WindowSample, seconds: number, kept?: number) =>
  sample.firstHit !== null ? seconds >= sample.firstHit + SETTLE : kept !== undefined && seconds >= kept;

/** What stands now: `summons` of hers, `effects` on her. */
export function noteSetup(sample: WindowSample, summons: number, effects: Iterable<string>) {
  if (summons > sample.summons) sample.summons = summons;
  for (const id of effects) sample.effects.add(id);
}

/** A, frozen: copies of its setup and sample, so the live ones run on without it. */
export function keepResult(m: Measure, leading: readonly string[]): KeptResult {
  return {
    seconds: m.seconds,
    damage: m.damage,
    dps: m.seconds > 0 ? m.damage / m.seconds : 0,
    setup: { ...m.setup },
    summons: m.sample.summons,
    effects: [...m.sample.effects].sort(),
    leading: leading.slice(0, KEPT_LEADING),
  };
}

/** Why A and a window against `setup` have no percentage, or null when they have one. */
export function notComparable(a: KeptResult, setup: TrainingSetup): string | null {
  if (!(a.dps > 0)) return 'no damage kept';
  if (setup.kind !== a.setup.kind) return 'other target';
  if ((setup.count === 'boss') !== (a.setup.count === 'boss')) return 'boss or not';
  if (setup.count !== a.setup.count) return 'other count';
  if (setup.tier !== a.setup.tier) return 'other tier';
  if (setup.undying !== a.setup.undying) return 'unkillable or not';
  return null;
}

/**
 * What differed between A and B's window, beside its gear: summons, effects. Not warm-up: both windows open SETTLE past
 * their first hit, so neither holds one.
 */
export function differences(a: KeptResult, b: WindowSample): string[] {
  const marks: string[] = [];
  if (a.summons !== b.summons) marks.push('summons');
  if (a.effects.length !== b.effects.size || a.effects.some((id) => !b.effects.has(id))) marks.push('effects');
  return marks;
}

/** Whether the live window has run A's seconds: Game.ts freezes it then, as it stands, B's measure. */
export const windowDone = (a: KeptResult, seconds: number) => seconds >= a.seconds;

/** A against the live window, or B frozen at A's seconds (`frozen`) once it got there. */
export function compare(a: KeptResult, live: Measure, frozen: Measure | null): Comparison {
  const reason = notComparable(a, live.setup);
  if (reason) return { state: 'off', reason };
  if (!frozen) return { state: 'running', seconds: live.seconds };
  const dps = frozen.seconds > 0 ? frozen.damage / frozen.seconds : 0;
  return { state: 'done', dps, change: dps / a.dps - 1, marks: differences(a, frozen.sample) };
}

/** One of the HUD's rows: its name at the left, its value at the right. */
export interface CompareRow {
  name: string;
  value: string;
  color: TextColor;
}

const percent = (change: number) => {
  const whole = Math.round(change * 100);
  return `${whole < 0 ? '-' : '+'}${Math.abs(whole)}%`;
};

/**
 * The HUD's rows under "Since reset" (d2hud.ts damageRows): A in gold; then B's progress in grey as it runs (its damage
 * so far is "Since reset" above, less its first seconds), or its change once it
 * has run A's seconds, green higher and red lower, and what else differed; or why there's no percentage.
 */
export function compareRows(a: KeptResult, c: Comparison): CompareRow[] {
  const rows: CompareRow[] = [{ name: `Kept (${Math.round(a.seconds)}s)`, value: shortNumber(a.dps), color: 'gold' }];
  if (c.state === 'off') rows.push({ name: 'Not comparable', value: c.reason, color: 'grey' });
  else if (c.state === 'running') rows.push({ name: `Now (${Math.floor(c.seconds)}/${Math.round(a.seconds)}s)`, value: '', color: 'grey' });
  else {
    const whole = Math.round(c.change * 100);
    rows.push({ name: `Now (${Math.round(a.seconds)}s)`, value: `${shortNumber(c.dps)} ${percent(c.change)}`, color: whole > 0 ? 'green' : whole < 0 ? 'red' : 'white' });
    if (c.marks.length) rows.push({ name: 'Differs', value: c.marks.join(' · '), color: 'grey' });
  }
  return rows;
}

/** Larzuk's row's note while A is kept: "12.3k over 30s · Blizzard · Frozen Orb". */
export function keptResultNote(a: KeptResult) {
  const head = `${shortNumber(a.dps)} over ${Math.round(a.seconds)}s`;
  return a.leading.length ? `${head} · ${a.leading.join(' · ')}` : head;
}
