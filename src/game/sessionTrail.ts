// What a page that died leaves for the next one (HOR-1244). COPY DIAGNOSTICS and REPORT read a log kept in memory
// (diagnostics.ts), which goes with the page: a tab iOS killed at an act boss's death, the desktop app's page that
// crashed, came back as a new page whose report said "uptime 0:41, No errors or warnings" (HOR-1214, HOR-1120, HOR-1206,
// HOR-1215). So the page that plays keeps a small trail in localStorage: when it began and last beat, whether it was on
// screen, where the run was, the monster art and memory it held, and its last errors. Every BEAT_SECONDS, on each error,
// and as the page is hidden or shown again. pagehide closes it: a page that leaves (a closed tab, a reload, the app
// quitting) gets one, and one that is killed or crashes doesn't. The next page reads it, and if the last session never
// closed, says so in its log and in a `last session` line of the diagnostics, which every REPORT carries.

import { PHONE } from './config.ts';
import { diagnostics, type DiagEntry } from './diagnostics.ts';

/** Where the trail is kept (a preview build's namespace keeps its own apart, previewStorage.ts). */
export const TRAIL_KEY = 'd2s:session-trail';
/** Seconds between the trail's beats: at most this much of the page's last moments is missing from it. */
export const BEAT_SECONDS = 5;
/** The last errors the trail keeps. */
const ERRORS_KEPT = 3;

/** A page's trail, as stored. */
export interface Trail {
  build: string;
  /** When the page began and last beat (ms since the epoch). */
  started: number;
  beat: number;
  /** The page's uptime at the last beat, in seconds. */
  uptime: number;
  /** Whether the page was on screen at the last beat. */
  visible: boolean;
  /** Whether the page left by pagehide: true for a page that closed, false for one killed or crashed. */
  closed: boolean;
  /** The diagnostics' `run`, `monster art`, `memory` and `textures` lines at the last beat (null without one). */
  run: string | null;
  art: string | null;
  memory: string | null;
  /** The GPU's textures (HOR-1249): an iPhone has no `memory` line. Missing from a trail an older build left. */
  textures?: string | null;
  /** The last errors the page noted, oldest first. */
  errors: string[];
  /** Whether the page started lighter, after one that ended on screen in a run (HOR-1249, startsLighter). */
  lighter: boolean;
}

/** A stored trail, or null for none or one that isn't a trail. */
export function readTrail(text: string | null): Trail | null {
  if (!text) return null;
  try {
    const t = JSON.parse(text) as Partial<Trail> | null;
    if (!t || typeof t !== 'object') return null;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 400) : null);
    const started = num(t.started);
    const beat = num(t.beat);
    const uptime = num(t.uptime);
    if (started === null || beat === null || uptime === null || typeof t.closed !== 'boolean') return null;
    return {
      build: str(t.build) ?? '?',
      started,
      beat,
      uptime,
      visible: t.visible !== false,
      closed: t.closed,
      run: str(t.run),
      art: str(t.art),
      memory: str(t.memory),
      textures: str(t.textures),
      errors: Array.isArray(t.errors) ? t.errors.flatMap((e) => str(e) ?? []).slice(-ERRORS_KEPT) : [],
      lighter: t.lighter === true,
    };
  } catch {
    return null;
  }
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`;
};

/** How long ago `ms` was, in words: "40 s", "12 min", "3 h", "2 days". */
function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 120) return `${s} s`;
  if (s < 2 * 3600) return `${Math.round(s / 60)} min`;
  if (s < 2 * 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

/**
 * The diagnostics' line for a session that never closed: whether it ended on screen (a crash, or the browser or the
 * system killing the page as it played) or in the background (often a phone reclaiming a hidden tab), when, how long it
 * had been up, where the run was, what it held, and its last errors.
 */
export function describeLastSession(t: Trail, now: number): string {
  const how = t.visible ? 'ended on screen without closing (a crash, or the page killed as it played)' : 'ended in the background without closing (the page killed while hidden)';
  const parts = [`${how}, ${ago(now - t.beat)} ago, ${clock(t.uptime)} after it opened (build ${t.build}${t.lighter ? ', started lighter' : ''})`];
  if (t.run) parts.push(`run: ${t.run}`);
  if (t.art) parts.push(`monster art: ${t.art}`);
  if (t.memory) parts.push(`memory: ${t.memory}`);
  if (t.textures) parts.push(`textures: ${t.textures}`);
  parts.push(t.errors.length ? `last errors: ${t.errors.join(' | ')}` : 'no errors');
  return parts.join('; ');
}

/**
 * Whether a trail's `run` line (Game.ts's `run` fact) names a run in play: not "none (title)" before one, nor a hero in
 * the Rogue Encampment between runs.
 */
export function inRun(run: string | null) {
  return !!run && !run.startsWith('none') && !run.includes('in the Rogue Encampment');
}

/**
 * Whether the last session ended on screen in a run without closing: a crash, or on an iPhone the tab killed at an act
 * boss's memory peak (HOR-1249). CONTINUE puts the hero back at the act's start, before the same peak, and three iPhone
 * players met it again and again.
 */
export function endedInRun(t: Trail | null) {
  return !!t && !t.closed && t.visible && inRun(t.run);
}

/** The monster art a phone's bank fits its extras to on a lighter start (monsterBank.ts lookBudget), against 150 MB. */
export const LIGHTER_BUDGET = 100e6;
/** What the HUD says as the first act of a lighter start begins (Game.ts introduceAct). */
export const LIGHTER_LINE = 'The game closed unexpectedly last time: lighter graphics for now';

let lighter = false;
let lighterTold = false;

/**
 * Whether this page starts lighter (installSessionTrail): on a phone, after a session that ended on screen in a run.
 * The world is drawn at one pixel per CSS pixel (main.ts, as after a display loop, HOR-790) and the monster art kept
 * to LIGHTER_BUDGET, so the act boss that killed the tab meets a smaller page. Until the page closes or a session ends
 * well: a lighter page that's killed too starts the next lighter again.
 */
export function startsLighter() {
  return lighter;
}

/** LIGHTER_LINE the first time it's asked for on a lighter start, else null. */
export function takeLighterLine(): string | null {
  if (!lighter || lighterTold) return null;
  lighterTold = true;
  return LIGHTER_LINE;
}

export interface TrailHost {
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** ms since the epoch. */
  now(): number;
  /** Seconds since the page opened. */
  uptime(): number;
  doc: Pick<Document, 'visibilityState' | 'addEventListener'>;
  win: Pick<Window, 'addEventListener'>;
  every(run: () => void, ms: number): void;
}

const browserHost = (): TrailHost => ({
  storage: localStorage,
  now: () => Date.now(),
  uptime: () => performance.now() / 1000,
  doc: document,
  win: window,
  every: (run, ms) => void setInterval(run, ms),
});

/** A fact's line as the diagnostics would print it, or null. */
function factOf(key: string): string | null {
  try {
    return diagnostics.facts.get(key)?.() ?? null;
  } catch {
    return null;
  }
}

const lastErrors = (entries: readonly DiagEntry[]) =>
  entries
    .filter((e) => e.level === 'error')
    .slice(-ERRORS_KEPT)
    .map((e) => `[${clock(e.at)}] ${e.text}${e.count > 1 ? ` (x${e.count})` : ''}`);

/**
 * Reads the last session's trail and starts this page's (main.ts, once the page holds the save alone: oneTab.ts).
 * Returns the last session's line when it never closed, else null. On a `phone`, one that ended on screen in a run
 * starts this page lighter (startsLighter).
 */
export function installSessionTrail(build: string, host: TrailHost = browserHost(), phone = PHONE): string | null {
  let previous: Trail | null = null;
  try {
    previous = readTrail(host.storage.getItem(TRAIL_KEY));
  } catch {
    // No storage: no trail, before or after.
  }
  const last = previous && !previous.closed ? describeLastSession(previous, host.now()) : null;
  if (last && previous) {
    diagnostics.note(previous.visible ? 'error' : 'note', `last session ${last}`);
    diagnostics.fact('last session', () => last);
  }
  lighter = phone && endedInRun(previous);
  lighterTold = false;
  if (lighter) {
    diagnostics.note('warn', 'started lighter: the last session ended on screen in a run (resolution 1, smaller monster art budget)');
    diagnostics.fact('lighter start', () => `resolution 1, monster art budget ${Math.round(LIGHTER_BUDGET / 1e6)} MB, after the last session ended on screen in a run`);
  }
  const trail: Trail = { build, started: host.now(), beat: host.now(), uptime: 0, visible: true, closed: false, run: null, art: null, memory: null, errors: [], lighter };
  let refused = false;
  const keep = () => {
    trail.beat = host.now();
    trail.uptime = host.uptime();
    trail.visible = host.doc.visibilityState !== 'hidden';
    trail.run = factOf('run');
    trail.art = factOf('monster art');
    trail.memory = factOf('memory');
    trail.textures = factOf('textures');
    trail.errors = lastErrors(diagnostics.log.entries);
    try {
      host.storage.setItem(TRAIL_KEY, JSON.stringify(trail));
    } catch {
      // Full or blocked: the save comes first (saveTrouble.ts says so); the trail just stops.
      refused = true;
    }
  };
  keep();
  host.every(() => {
    if (!refused) keep();
  }, BEAT_SECONDS * 1000);
  host.doc.addEventListener('visibilitychange', keep);
  host.win.addEventListener('pagehide', () => {
    trail.closed = true;
    keep();
  });
  // Back from the back/forward cache: the same page plays on, so its trail is open again.
  host.win.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) {
      trail.closed = false;
      keep();
    }
  });
  // A new error within the second, so a crash right after one still has it.
  let seen = '';
  host.every(() => {
    const now = lastErrors(diagnostics.log.entries).join('\n');
    if (now !== seen && !refused) keep();
    seen = now;
  }, 1000);
  return last;
}
