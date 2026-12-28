// Damage by source (HOR-2583): what each skill, gear proc, summon and the mercenary has dealt this run, and over the
// last few seconds, for the HUD's DPS panel (dpsPanel.ts) and the run's table on the Esc menu and the end screens.
// Every build counts it, where the balance probe (balanceProbe.ts) only counts in a dev build with ?probe; both credit
// a hit to World.source as combat sets it (a skill while it casts, what it leaves flying, burning or scheduled; a
// summon by its group, poison by what laid it, gear's procs by their skill), and the mercenary to himself.
//
// A hit costs a few adds: its source's tally is the last one's or a Map lookup, and its window is a ring of one-second
// buckets advanced as the second turns, so nothing is allocated per hit.
import type { Enemy, World } from './types.ts';

/** Seconds a bucket of the live window holds. */
export const METER_BUCKET = 1;
/** Buckets in the live window: the HUD panel's DPS is the last METER_WINDOW seconds' (the one under way among them). */
export const METER_WINDOW = 5;

/** What one source dealt: the run's in all, and by the window's buckets. */
export interface MeterSource {
  /** The line's key (meterKey): a skill's id, `gear <id>`, a summon's group, `merc`, `attack`... */
  key: string;
  damage: number;
  /** Damage by bucket, at index `bucket % METER_WINDOW`. */
  window: Float64Array;
}

export interface DamageMeter {
  /** World time it began counting at: the run's start. */
  start: number;
  /** The bucket hits go to now: floor(world time / METER_BUCKET). */
  bucket: number;
  sources: Map<string, MeterSource>;
  /** The same tallies in the order they first dealt damage, for reading without the Map's iterator. */
  list: MeterSource[];
  /** The last hit's World.source and the tally it went to: most hits in a row are one skill's. */
  lastSource: string | null | undefined;
  lastMerc: boolean;
  last: MeterSource | null;
  /**
   * The run's peak DPS (HOR-9422): the highest a full window's DPS read as each second turned, as the HUD reads it then
   * (its last METER_WINDOW - 1 whole seconds); none from a meter's first seconds, shorter than that. Display only, sampled from the tallies; meterPeak adds the second under way.
   */
  peak: number;
}

export function newMeter(time: number): DamageMeter {
  return { start: time, bucket: Math.floor(time / METER_BUCKET), sources: new Map(), list: [], lastSource: undefined, lastMerc: false, last: null, peak: 0 };
}

/** The run's meter, begun with its world. */
export function meterOf(world: Pick<World, 'meter' | 'time'>): DamageMeter {
  return (world.meter ??= newMeter(world.time));
}

/**
 * The line a hit goes to: the mercenary's for anything he deals (his own skills' `merc.*`, and whatever runs as him:
 * World.player is his while he acts, merc.ts actAs, and while what he left flies, effects.ts), else World.source, a
 * hit of none `other`.
 */
export function meterKey(source: string | null | undefined, merc: boolean) {
  if (merc || source?.startsWith('merc.')) return 'merc';
  return source ?? 'other';
}

/**
 * Moves the window on to `time`'s bucket, emptying the buckets it passes, and keeps the DPS it read as the first of
 * them turned in the run's peak (HOR-9422): a later turn passed in the same step reads less, a bucket emptier.
 */
export function advanceMeter(m: DamageMeter, time: number) {
  const bucket = Math.floor(time / METER_BUCKET);
  if (bucket <= m.bucket) return;
  notePeak(m);
  const steps = Math.min(METER_WINDOW, bucket - m.bucket);
  for (const s of m.list) for (let i = 1; i <= steps; i++) s.window[(m.bucket + i) % METER_WINDOW] = 0;
  m.bucket = bucket;
}

/** A full window's seconds (HOR-9422): the peak reads none shorter, as one opening hit over a moment isn't a run's pace. */
const FULL_WINDOW = (METER_WINDOW - 1) * METER_BUCKET;

/**
 * The window's DPS the moment the bucket under way turns, before it moves: its whole buckets but the one the turn empties,
 * over their seconds, as windowSeconds and the HUD read them then. Only a full window's: in a meter's first seconds (a
 * run's start, one begun mid-second) the window is shorter, and one hit over it would set a peak no real window reaches.
 */
function notePeak(m: DamageMeter) {
  const turn = (m.bucket + 1) * METER_BUCKET;
  if (turn - m.start < FULL_WINDOW) return;
  const seconds = FULL_WINDOW;
  const emptied = (m.bucket + 1) % METER_WINDOW;
  let sum = 0;
  for (const s of m.list) for (let i = 0; i < METER_WINDOW; i++) if (i !== emptied) sum += s.window[i];
  if (sum / seconds > m.peak) m.peak = sum / seconds;
}

function tallyOf(m: DamageMeter, world: World): MeterSource {
  const source = world.source;
  const merc = isMerc(world);
  if (m.last && source === m.lastSource && merc === m.lastMerc) return m.last;
  const s = tallyByKey(m, meterKey(source, merc));
  m.lastSource = source;
  m.lastMerc = merc;
  m.last = s;
  return s;
}

const isMerc = (world: World) => !!world.merc && world.player === world.merc.player;

function tallyByKey(m: DamageMeter, key: string): MeterSource {
  let s = m.sources.get(key);
  if (!s) {
    s = { key, damage: 0, window: new Float64Array(METER_WINDOW) };
    m.sources.set(key, s);
    m.list.push(s);
  }
  return s;
}

/** Crushing Blow's line (HOR-3152): the life a hero's crushes take, apart from the blow that carried them (strikes.ts). */
export const CRUSH_KEY = 'crushing blow';

/** The share of the next hit meterDealt counts that is Crushing Blow's (meterCrush). */
let crushShare = 0;

/**
 * Says the next hit's `share` (0-1) of what damageEnemy is sent is Crushing Blow's (strikes.ts strike), and 0 once it's
 * through: the blow takes its part first, and the crush the rest of the life the hit took, on its own line.
 */
export function meterCrush(share: number) {
  crushShare = share;
}

/** Whether the hit damageEnemy is dealing now carries a Crushing Blow (meterCrush): its overlay's (cosmetics.ts). */
export const crushing = () => crushShare > 0;

/**
 * Damage a monster took from the hero's side, past its resistances (combat.ts damageEnemy, and poison's and bleeding's
 * ticks): the life it had, not the overkill, as the probe counts it; an act boss's to Cain's quests too. A prop's
 * break and an act boss's doom (an Infinity, stage.ts: the stage's blow, not hers) count nothing. An unkillable
 * dummy's hit counts whole (HOR-8670): what it took past its last life goes on into its life filled again.
 */
export function meterDealt(world: World, e: Enemy, amount: number) {
  // Only the hit strike() marked carries a crush: what its kill sets off is counted as itself.
  const crush = crushShare;
  crushShare = 0;
  if (!(amount > 0) || amount === Infinity || e.rank === 'breakable') return;
  const dealt = amount < e.life || e.undying ? amount : e.life;
  if (!(dealt > 0)) return;
  const m = (world.meter ??= newMeter(world.time));
  if (world.time >= (m.bucket + 1) * METER_BUCKET) advanceMeter(m, world.time);
  const s = tallyOf(m, world);
  // A crush's part is its own line, but the mercenary's stays his (HOR-3152). D2 runs Crushing Blow after the blow's
  // damage, so the blow's part comes first and the overkill is the crush's.
  const blow = crush > 0 && !isMerc(world) ? Math.min(dealt, amount * (1 - crush)) : dealt;
  s.damage += blow;
  s.window[m.bucket % METER_WINDOW] += blow;
  if (blow < dealt) {
    const c = tallyByKey(m, CRUSH_KEY);
    c.damage += dealt - blow;
    c.window[m.bucket % METER_WINDOW] += dealt - blow;
  }
  // Cain's One Tree quests weigh the act boss's damage by its line (quests.ts QuestRun.bossDealt, HOR-2543); a crush
  // by the skill whose blow carried it, as it counted before it had a line of its own.
  if (e.rank === 'actBoss') world.quests?.bossDealt(s.key, dealt);
}

/** One source's line: its damage over the run, its share of the run's, its DPS over the run and over the window. */
export interface MeterLine {
  key: string;
  damage: number;
  share: number;
  /** Over the run: its damage by the seconds since the meter began. */
  dps: number;
  /** Over the live window: the last METER_WINDOW seconds', the bucket under way among them. */
  recent: number;
}

/** Seconds of the window behind `time`: its full buckets and the part of this one gone, less any before the start. */
export function windowSeconds(m: DamageMeter, time: number) {
  const into = time - m.bucket * METER_BUCKET;
  return Math.max(0, Math.min((METER_WINDOW - 1) * METER_BUCKET + into, time - m.start));
}

/** The window's DPS at `time` in all: every source's over the live window, the HUD panel's total. */
export function windowDps(m: DamageMeter, time: number) {
  advanceMeter(m, time);
  const seconds = windowSeconds(m, time);
  if (!(seconds > 0)) return 0;
  let sum = 0;
  for (const s of m.list) for (let i = 0; i < METER_WINDOW; i++) sum += s.window[i];
  return sum / seconds;
}

/**
 * The run's peak DPS at `time` (HOR-9422): the highest a full window's DPS read as a second turned, or now's if higher
 * and its window full, so past a meter's first seconds it never reads under the DPS beside it. 0 with no meter or
 * before its first full window; a new run's meter, or the training ground's reset, starts at 0.
 */
export function meterPeak(m: DamageMeter | undefined, time: number) {
  if (!m) return 0;
  const now = windowDps(m, time);
  return windowSeconds(m, time) >= FULL_WINDOW ? Math.max(m.peak, now) : m.peak;
}

/** The run's lines at `time`, the most damage first; a source that dealt none isn't one. */
export function meterLines(m: DamageMeter | undefined, time: number): MeterLine[] {
  if (!m) return [];
  advanceMeter(m, time);
  const total = m.list.reduce((sum, s) => sum + s.damage, 0);
  const seconds = time - m.start;
  const recent = windowSeconds(m, time);
  return m.list
    .filter((s) => s.damage > 0)
    .map((s) => {
      let windowed = 0;
      for (let i = 0; i < METER_WINDOW; i++) windowed += s.window[i];
      return {
        key: s.key,
        damage: s.damage,
        share: total > 0 ? s.damage / total : 0,
        dps: seconds > 0 ? s.damage / seconds : 0,
        recent: recent > 0 ? windowed / recent : 0,
      };
    })
    .sort((a, b) => b.damage - a.damage);
}
