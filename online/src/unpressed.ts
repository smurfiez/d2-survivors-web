// A batch's save actions taken from an outside script (HOR-8849, HOR-9108): the page's own `diag.unpressed`
// (src/game/online/pageSession.ts noteUnpressed) read as batches arrive, so a moderator sees a suspect within minutes
// instead of reading R2's run logs days late.
//
// The page counts each save action it takes mid-run outside every one of the game's doors (Game.ts act: no logged
// press, command, frame, roll's answer or sync hook under it), by kind, and keeps the caller frames of the first few.
// Our own code's frames always name a chunk of ours (`Game-CI8Pmyl-.js` on a build, a `.ts` file on the dev page), or a
// built-in of the engine's with no place of its own (`Array.forEach (<anonymous>)`, `new Promise (<anonymous>)`): the
// shipped page has no eval, no `new Function`, no string timer (the 9 Dec survey). A script injected into the desktop
// app has frames placed in no file at all: `<anonymous>:1:36`,
// `move (<anonymous>:9:30)`. A frame like that is what's noted: on the run's facts as it ends (run_facts.integrity's
// page names, `unpressed sell×9 from <anonymous>:1:36`, which `online-mod integrity` lists) and as one `unpressed` line
// a run in the moderation log by the actor `server`, its kinds, counts and first frames (`online-mod unpressed`).
//
// An edited copy of our own chunk (HOR-9710: a function added to a Game chunk that kept its name) has frames that all
// read as ours. So each is also set against that file as it shipped (shippedChunks.ts): one at a place the shipped file
// doesn't have is noted too, and named `edited`. A chunk whose shape isn't kept is taken by its name, as before.
//
// The second sign (for a script that presses through the page's own code and leaves no `unpressed`): presses on a gear screen
// made with the world running (turnStats.ts pressesRunning). A gear screen holds the run while it's open and the run
// logs a `stop` for every stretch it stood, so an honest press shares its turn with one; a script's `equip` and `sell`
// presses come at a steady pace with no screen opened all run. Noted the same way: `runs.running`, one
// `pressed-running` line a run by the actor `server`, a page name in its facts (`gear pressed running equip×698`).
//
// The third, ahead of the dodge the second invites: a script that opens the character screen for each press (its open
// a logged `character`, its presses then held) stands the run for a blink each time. A person's look at her gear takes a
// second or more. A batch with QUICK_SESSIONS_LEAST such turns or more, its stopped time (the page's claims, every stop of
// the batch in them: the Esc menu, a hidden page, the level-up's cards, a load) under QUICK_MS_MOST a turn, is noted as
// `quick-screens` (`runs.quick`).
//
// Two more, read once as the run ends off all its turns (HOR-9748; `scriptedSigns`), for a script that sends its own
// commands (HOR-9300). `scripted-walk`: a logged `walk`, the harness's steering call: no shipped page sends it (every release from
// 20261029.1 to 20261222.1 searched), so only a script, or our own release gate's bot, does. `window-unreached`: presses
// in a trade window at a tier's end with nothing in the act that could have brought the hero there. A tier's exits open
// a pause after the fall with the smith at least six subtiles from the hero, her reach three, and The Siege's chest opens
// only when called. Not in a campaign act: its smith stands by the fall, where an idle hero can be in reach. Nor on a
// build before 20261203.1, whose windows could open by themselves (HOR-8710, HOR-8953).
//
// A note for a person alone: nothing hides, holds, refuses, flags or junk-loots a run or an account by it, and a batch
// is never refused for what its diag says. What the page says of itself is the sender's to write: read bounded, its
// text cut short and bound as a value wherever it's written.

import { editedFrame, OUR_CHUNK, shapesFor, type Shapes } from './shippedChunks.ts';
import type { Env } from './env.ts';
import { compareBuilds } from './builds.ts';
import { gearTurns, handsOf, pressesRunning, type RunningPresses } from './turnStats.ts';

/** The moderation log's actions and actor for a run noted (one line a run and sign, `online-mod unpressed` lists them). */
export const UNPRESSED_ACTION = 'unpressed';
export const RUNNING_ACTION = 'pressed-running';
export const QUICK_ACTION = 'quick-screens';
export const WALK_ACTION = 'scripted-walk';
export const WINDOW_ACTION = 'window-unreached';
/** The signs the `outside-script` alert counts (opsCheck.ts). */
export const OUTSIDE_ACTIONS = [UNPRESSED_ACTION, RUNNING_ACTION, QUICK_ACTION] as const;
/** Every sign's: what `online-mod unpressed` lists. The last two (HOR-9748) stay out of the alert till they're measured. */
export const LISTED_ACTIONS = [...OUTSIDE_ACTIONS, WALK_ACTION, WINDOW_ACTION] as const;
export const UNPRESSED_ACTOR = 'server';

/** What's read of a page's record: as pageSession.ts writes it (12 kinds, 3 actions' frames, 5 frames, 120 characters), a margin kept. */
const KINDS_MOST = 16;
const FIRST_MOST = 4;
const FRAMES_MOST = 6;
const FRAME_LONGEST = 160;
const KIND_LONGEST = 32;
const COUNT_MOST = 1_000_000;

/** A page's record of save actions taken outside the game's doors, as read: kinds counted, the first few's frames. */
export interface Unpressed {
  kinds: Record<string, number>;
  first: string[][];
  /** The first frame at a place its shipped chunk doesn't have (outsideOf). */
  edited?: string;
}

/** Where a frame was: in a chunk of ours, an engine built-in with no place, or somewhere that names no chunk of ours. */
export type FrameSource = 'ours' | 'native' | 'outside';

/** A source file the dev page serves. */
const OUR_SOURCE = /^[\w$.~-]+\.(?:ts|tsx|mts)$/;
/** A place that is no place: an engine built-in's (Chrome's `<anonymous>` with no line, Safari's `[native code]`, Promise.all's `index 0`). */
const NATIVE = /^(?:<anonymous>|native|\[native code\]|index \d+)$/;

/**
 * A frame's place: Chrome's `fn (place)` or a bare `place`, an eval's `eval (eval at f (p), place)`, Firefox's and
 * Safari's `fn@place`. Null where it has none (cut short past its opening parenthesis: `truncated`).
 */
function placeOf(frame: string): { place: string; truncated: boolean } {
  const text = frame.trim();
  if (text.endsWith(')')) {
    // The last top-level parenthesised group: walk back to its opening.
    let depth = 0;
    for (let i = text.length - 1; i >= 0; i--) {
      if (text[i] === ')') depth++;
      else if (text[i] === '(' && --depth === 0) {
        const inner = text.slice(i + 1, -1);
        // An eval's place is after its origin: `eval at f (p), <anonymous>:1:1`.
        const comma = inner.lastIndexOf(', ');
        return { place: (comma >= 0 && /^eval at /.test(inner) ? inner.slice(comma + 2) : inner).trim(), truncated: false };
      }
    }
  }
  const open = text.lastIndexOf('(');
  if (open >= 0) return { place: text.slice(open + 1).trim(), truncated: true };
  const at = text.lastIndexOf('@');
  if (at >= 0) return { place: text.slice(at + 1).trim(), truncated: false };
  return { place: text, truncated: false };
}

/**
 * Where a caller frame of the page's record was (HOR-8849): `ours` where it names a chunk of ours, `native` for an engine
 * built-in with no place (our own code calling through `Array.forEach` shows one), else `outside`: a place in no file
 * (`<anonymous>:1:36`, an empty one, Chrome's `VM12:3:4`, an eval's) or a file that is no chunk of ours. A frame
 * cut short at the page's 120 characters before its place could be read is `outside` only where what's left of its place
 * begins `<anonymous>` or is empty: never a guess against our own.
 */
export function frameSource(frame: string): FrameSource {
  // Code made from text (eval, `new Function`), which the shipped page has none of: whatever its place, cut short or not.
  if (/\(eval at /.test(frame)) return 'outside';
  const { place, truncated } = placeOf(frame);
  if (truncated) return place === '' || place.startsWith('<anonymous>') ? 'outside' : 'native';
  if (NATIVE.test(place)) return 'native';
  // Firefox's eval and `new Function`: `file line 2 > eval:1:5`; Safari's eval code has no file.
  if (/ > (?:eval|Function)\b/.test(place)) return 'outside';
  const file = place.replace(/:\d+(?::\d+)?$/, '').replace(/[?#].*$/, '');
  const base = file.slice(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1);
  return OUR_CHUNK.test(base) || OUR_SOURCE.test(base) ? 'ours' : 'outside';
}

/** A page's `diag.unpressed` as read, or null for none: what isn't one as the page writes it is none, never a refusal. */
export function readUnpressed(raw: unknown): Unpressed | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { kinds, first } = raw as { kinds?: unknown; first?: unknown };
  if (!kinds || typeof kinds !== 'object' || Array.isArray(kinds)) return null;
  const read: Record<string, number> = {};
  for (const [kind, n] of Object.entries(kinds).slice(0, KINDS_MOST)) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) continue;
    read[kind.slice(0, KIND_LONGEST)] = Math.min(n, COUNT_MOST);
  }
  const frames: string[][] = [];
  if (Array.isArray(first)) {
    for (const f of first.slice(0, FIRST_MOST)) {
      if (!Array.isArray(f)) continue;
      frames.push(f.slice(0, FRAMES_MOST).filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, FRAME_LONGEST)));
    }
  }
  return Object.keys(read).length || frames.length ? { kinds: read, first: frames } : null;
}

/** A batch log's `diag.unpressed` (its JSON, as runs.ts keeps it), or null: a log that doesn't read says nothing. */
export function unpressedOfLog(log: string | null | undefined): Unpressed | null {
  if (!log || !log.includes('"unpressed"')) return null;
  try {
    return readUnpressed((JSON.parse(log) as { diag?: { unpressed?: unknown } } | null)?.diag?.unpressed);
  } catch {
    return null;
  }
}

/**
 * The record where it shows an outside script, or null: some caller frame names no chunk of ours. Its kinds as they
 * are, and the frame lists that hold an outside frame. A record whose frames are all ours or built-ins is quiet, as is
 * one with no frames at all (the page drops them where its log is full, `run.ts` fitDiag): nothing to tell it by.
 * With `shapes` (shapesOfLogs), a frame list the shipped chunks can't have made counts too, its frame named `edited`.
 */
export function outsideOf(u: Unpressed | null, shapes: Shapes = new Map()): Unpressed | null {
  if (!u) return null;
  const first = u.first.filter((frames) => editedFrame(frames, shapes) || frames.some((f) => frameSource(f) === 'outside'));
  const edited = first.map((frames) => editedFrame(frames, shapes)).find((f) => f !== null);
  return first.length ? { kinds: u.kinds, first, ...(edited && { edited }) } : null;
}

/** The shipped shapes of the chunks these batch logs' records name: none read where no log has a record. */
export async function shapesOfLogs(env: Pick<Env, 'RUNS'>, logs: readonly unknown[], now: number): Promise<Shapes> {
  const frames = logs.flatMap((log) => (typeof log === 'string' ? (unpressedOfLog(log)?.first.flat() ?? []) : []));
  return frames.length ? shapesFor(env, frames, now) : new Map();
}

/**
 * What a run keeps of it (`runs.unpressed`, its account object's): each act's kinds as its latest flagged batch said
 * them (the page counts an act's so far: pageSession.ts noteActBegan), the first outside frame lists, when first seen.
 */
export interface UnpressedKept {
  acts: Record<string, Record<string, number>>;
  first: string[][];
  at: number;
  edited?: string;
}

/** A run's kept record, or null for none or one that doesn't read. */
export function readKept(text: string | null | undefined): UnpressedKept | null {
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as UnpressedKept;
    return kept && typeof kept === 'object' && kept.acts && Array.isArray(kept.first) ? kept : null;
  } catch {
    return null;
  }
}

/** `kept` with batch's record `found` of act `act` in it: the act's counts each kind's most, frames up to FIRST_MOST. */
export function mergeKept(kept: UnpressedKept | null, act: number, found: Unpressed, now: number): UnpressedKept {
  const acts = { ...(kept?.acts ?? {}) };
  const was = acts[String(act)] ?? {};
  const counts = { ...was };
  for (const [kind, n] of Object.entries(found.kinds)) counts[kind] = Math.max(counts[kind] ?? 0, n);
  acts[String(act)] = counts;
  const first = [...(kept?.first ?? [])];
  for (const frames of found.first) {
    if (first.length >= FIRST_MOST) break;
    if (!first.some((f) => f.join('\n') === frames.join('\n'))) first.push(frames);
  }
  const edited = kept?.edited ?? found.edited;
  return { acts, first, at: kept?.at ?? now, ...(edited && { edited }) };
}

/** A kept record's kinds summed over its acts. */
export function keptKinds(kept: UnpressedKept): Record<string, number> {
  const total: Record<string, number> = {};
  for (const counts of Object.values(kept.acts)) for (const [kind, n] of Object.entries(counts)) total[kind] = (total[kind] ?? 0) + n;
  return total;
}

/** Kinds as words, the most first: `sell×9 equip×15` reads `equip×15 sell×9`. */
export const kindsText = (kinds: Record<string, number>) =>
  Object.entries(kinds)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([kind, n]) => `${kind}×${n}`)
    .join(' ');

/** The first outside frame of a record's frame lists, or `?` where none reads. */
export const firstOutside = (first: string[][]) => first.flat().find((f) => frameSource(f) === 'outside') ?? '?';

/** The run facts' page name for it (run_facts.integrity's `page`, which `online-mod integrity` prints): `unpressed equip×15 sell×7 from <anonymous>:1:48`, or `... from an edited chunk, g.act (Game-DFolb0HZ.js:299:56)`. */
export const unpressedPageName = (kept: UnpressedKept) => `unpressed ${kindsText(keptKinds(kept))} from ${kept.edited ? `an edited chunk, ${kept.edited}` : firstOutside(kept.first)}`.slice(0, 200);

/** The moderation log's reason for a run's first flagged batch: its act, kinds, counts and first frames. */
export const unpressedReason = (act: number, found: Unpressed) =>
  `${found.edited ? `edited chunk, ${found.edited} is a place the file we shipped doesn't have` : 'outside script'} (a note, nothing done): act ${act} saved ${kindsText(found.kinds)} with no press, from ${JSON.stringify(found.first.slice(0, 2))}`.slice(0, 500);

/** A run's integrity note (integrity.ts, runs.integrity's JSON or null) with its unpressed record's page name added. */
export const integrityWithUnpressed = (integrity: string | null | undefined, kept: UnpressedKept | null) => integrityWithSigns(integrity, kept, null);

/** A run archive's (replays.ts `archive`, R2's `runs/<account>/<mode>/<run>.json`) record of outside scripts, as a run keeps it, or null; `shapes`, as outsideOf's. */
export function scanArchive(archive: unknown, now: number, shapes: Shapes = new Map()): UnpressedKept | null {
  const batches = (archive as { batches?: unknown } | null)?.batches;
  if (!Array.isArray(batches)) return null;
  let kept: UnpressedKept | null = null;
  for (const b of batches) {
    const { act, log } = (b ?? {}) as { act?: unknown; log?: unknown };
    const found = outsideOf(unpressedOfLog(typeof log === 'string' ? log : null), shapes);
    if (found && typeof act === 'number') kept = mergeKept(kept, act, found, now);
  }
  return kept;
}

/** A run's gear presses made with the world running (`runs.running`): by call, the first's act and tick, the batches counted, when first seen. */
export interface RunningKept {
  calls: Record<string, number>;
  first: { act: number; tick: number; call: string };
  batches: number[];
  at: number;
}

/** A run's kept presses, or null for none or what doesn't read. */
export function readRunning(text: string | null | undefined): RunningKept | null {
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as RunningKept;
    return kept && typeof kept === 'object' && kept.calls && kept.first && Array.isArray(kept.batches) ? kept : null;
  } catch {
    return null;
  }
}

/** The most batches a run's record names, a batch sent twice counted once among them. */
const BATCHES_KEPT = 200;

/** `kept` with batch `n` of act `act`'s presses in it (its turns' ticks from `from`), or kept as it was for a batch counted already. */
export function mergeRunning(kept: RunningKept | null, n: number, act: number, from: number, found: RunningPresses, now: number): RunningKept {
  if (kept?.batches.includes(n)) return kept;
  const calls = { ...(kept?.calls ?? {}) };
  for (const [call, count] of Object.entries(found.calls)) calls[call] = Math.min((calls[call] ?? 0) + count, COUNT_MOST);
  return { calls, first: kept?.first ?? { act, tick: from + found.first.tick, call: found.first.call }, batches: [...(kept?.batches ?? []), n].slice(-BATCHES_KEPT), at: kept?.at ?? now };
}

/** The run facts' page name for it: `gear pressed running equip×698 sell×180`. */
export const runningPageName = (kept: RunningKept) => `gear pressed running ${kindsText(kept.calls)}`.slice(0, 200);

/** The moderation log's reason for a run's first batch with such presses. */
export const runningReason = (act: number, from: number, found: RunningPresses) =>
  `gear screen pressed with the world running (a note, nothing done): act ${act} ${kindsText(found.calls)}, the first (${found.first.call}) at tick ${from + found.first.tick}, with no screen holding the run`.slice(0, 500);

/** A run's facts' integrity note with both signs' page names added (replays.ts recordFacts). */
export function integrityWithSigns(integrity: string | null | undefined, unpressed: UnpressedKept | null, running: RunningKept | null, quick: QuickKept | null = null): string | null {
  const names = [unpressed && unpressedPageName(unpressed), running && runningPageName(running), quick && quickPageName(quick)].filter((n): n is string => !!n);
  if (!names.length) return integrity ?? null;
  let note: { asar: string; page: string[] } = { asar: 'unknown', page: [] };
  try {
    const read = JSON.parse(integrity ?? 'null') as { asar?: unknown; page?: unknown } | null;
    if (read && typeof read === 'object') note = { asar: typeof read.asar === 'string' ? read.asar : 'unknown', page: Array.isArray(read.page) ? read.page.filter((p): p is string => typeof p === 'string') : [] };
  } catch {
    // As none.
  }
  return JSON.stringify({ ...note, page: [...note.page, ...names] });
}

/** A run archive's gear presses made with the world running (the back-scan's second look), or null. */
export function scanArchiveRunning(archive: unknown, now: number): RunningKept | null {
  const batches = (archive as { batches?: unknown } | null)?.batches;
  if (!Array.isArray(batches)) return null;
  let kept: RunningKept | null = null;
  for (const b of batches) {
    const { n, act, from_tick: from, ticks, turns } = (b ?? {}) as Record<string, unknown>;
    if (typeof turns !== 'string' || !turns) continue;
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(turns), (c) => c.charCodeAt(0));
    } catch {
      continue;
    }
    const found = pressesRunning(bytes, Number(ticks) || 0);
    if (found) kept = mergeRunning(kept, Number(n) || 0, Number(act) || 0, Number(from) || 0, found, now);
  }
  return kept;
}

/** The fewest gear screens a batch holds before their quickness is read, and the most paused milliseconds a screen that's a blink. */
export const QUICK_SESSIONS_LEAST = 5;
export const QUICK_MS_MOST = 250;

/** A batch's gear screens opened for a blink (HOR-8849): how many, and their paused milliseconds a screen. */
export interface QuickScreens {
  screens: number;
  msEach: number;
}

/**
 * A batch's gear screens opened for a blink, or null: at least QUICK_SESSIONS_LEAST turns that held gear presses, and the
 * batch's stopped time (`paused`, ms: every stop in it, so an Esc menu only makes them look slower) under QUICK_MS_MOST
 * each. Turns that don't read show none.
 */
export function quickScreens(bytes: Uint8Array, count: number, paused: number): QuickScreens | null {
  return quickOf(gearTurns(bytes, count).held, paused);
}

/** quickScreens from turns already read (turnStats.ts gearTurns `held`): the batch path reads them once for both signs. */
export function quickOf(held: number, paused: number): QuickScreens | null {
  if (held < QUICK_SESSIONS_LEAST) return null;
  const msEach = Math.round(Math.max(0, paused) / held);
  return msEach < QUICK_MS_MOST ? { screens: held, msEach } : null;
}

/** A run's blink screens (`runs.quick`): screens counted, the paused milliseconds over them, the batches counted, the first's act, when first seen. */
export interface QuickKept {
  screens: number;
  ms: number;
  batches: number[];
  act: number;
  at: number;
}

/** A run's kept blink screens, or null. */
export function readQuick(text: string | null | undefined): QuickKept | null {
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as QuickKept;
    return kept && typeof kept === 'object' && typeof kept.screens === 'number' && Array.isArray(kept.batches) ? kept : null;
  } catch {
    return null;
  }
}

/** `kept` with batch `n`'s blink screens in it, a batch counted once. */
export function mergeQuick(kept: QuickKept | null, n: number, act: number, found: QuickScreens, now: number): QuickKept {
  if (kept?.batches.includes(n)) return kept;
  return { screens: Math.min((kept?.screens ?? 0) + found.screens, COUNT_MOST), ms: (kept?.ms ?? 0) + found.screens * found.msEach, batches: [...(kept?.batches ?? []), n].slice(-BATCHES_KEPT), act: kept?.act ?? act, at: kept?.at ?? now };
}

/** The run facts' page name for it: `gear screen opened 40 times, 3 ms each`. */
export const quickPageName = (kept: QuickKept) => `gear screen opened ${kept.screens} times, ${Math.round(kept.ms / Math.max(1, kept.screens))} ms each`;

/** The moderation log's reason for a run's first batch of blink screens. */
export const quickReason = (act: number, found: QuickScreens) =>
  `gear screen opened for a blink again and again (a note, nothing done): act ${act}, ${found.screens} screens with presses in one batch, ${found.msEach} ms paused each`;

/** The first release whose trade windows open only as the hero comes to one (HOR-8953). */
const WINDOWS_CALLED_FROM = '20261203.1';

/** A run's batch as its signs are read: its turns' bytes, or null where they don't read. */
export interface HandsBatch {
  act: number;
  from: number;
  count: number;
  bytes: Uint8Array | null;
}

/** A run's signs of a script's steering (HOR-9748): its `walk` commands, and the first trade window nothing brought her to. */
export interface ScriptedSigns {
  walk: { count: number; act: number; tick: number } | null;
  window: { act: number; tick: number; calls: Record<string, number> } | null;
}

/**
 * A run's signs of a script's steering, off its batches in order (the header above). The window's is read on a tier's
 * run alone, of a build from WINDOWS_CALLED_FROM (`dev` for the tests), and only in an act whose log is whole up to it:
 * a batch missing, or one that doesn't read, may hold what brought her.
 */
export function scriptedSigns(batches: readonly HandsBatch[], run: { tier: number | null; build: string }): ScriptedSigns {
  const signs: ScriptedSigns = { walk: null, window: null };
  const read = run.tier !== null && (run.build === 'dev' || compareBuilds(run.build, WINDOWS_CALLED_FROM) >= 0);
  let act: number | null = null;
  let end = 0;
  // Whether something in the act so far could have moved her, or isn't known.
  let moved = false;
  for (const b of batches) {
    const gap = b.from !== end;
    // A gap before an act's first batch may be that act's own.
    moved = (b.act === act && moved) || gap;
    act = b.act;
    end = b.from + b.count;
    const hands = b.bytes && handsOf(b.bytes, b.count);
    if (hands?.walks) signs.walk = { count: (signs.walk?.count ?? 0) + hands.walks, act: signs.walk?.act ?? b.act, tick: signs.walk?.tick ?? b.from + hands.walkAt! };
    if (!hands?.read) {
      moved = true;
      continue;
    }
    const window = hands.window;
    if (read && !signs.window && !moved && window && (hands.steeredAt === null || hands.steeredAt > window.tick)) signs.window = { act: b.act, tick: b.from + window.tick, calls: window.calls };
    if (hands.steeredAt !== null) moved = true;
  }
  return signs;
}

/** The moderation log's reasons for each. */
export const walkReason = (walk: NonNullable<ScriptedSigns['walk']>) =>
  `steered by a script (a note, nothing done): ${walk.count} walk command${walk.count === 1 ? '' : 's'}, which no page of ours sends, the first in act ${walk.act} at tick ${walk.tick}`;
export const windowReason = (window: NonNullable<ScriptedSigns['window']>) =>
  `a trade window nothing brought the hero to (a note, nothing done): act ${window.act} ${kindsText(window.calls)} at tick ${window.tick}, with no move, click or pad's interact before it in the act (read its log first: Uber Tristram's streets can set the smith beside a still hero)`.slice(0, 500);

/** The back-scan's note of them. */
export const scriptedPageName = ({ walk, window }: ScriptedSigns) => [walk && `walk×${walk.count}`, window && `a trade window not walked to, ${kindsText(window.calls)}`].filter(Boolean).join('; ').slice(0, 200);

/** A run archive's signs (the back-scan's third look), by its run's tier and the build its first act header names, or null for none. */
export function scanArchiveScripted(archive: unknown, tier: number | null): ScriptedSigns | null {
  const batches = (archive as { batches?: unknown } | null)?.batches;
  if (!Array.isArray(batches)) return null;
  let build = '';
  const read: HandsBatch[] = [];
  for (const b of batches) {
    const { act, from_tick: from, ticks, turns, log } = (b ?? {}) as Record<string, unknown>;
    if (!build && typeof log === 'string') build = /"build":"(\d{8}\.\d{1,4})\b/.exec(log)?.[1] ?? '';
    let bytes: Uint8Array | null = null;
    try {
      if (typeof turns === 'string') bytes = Uint8Array.from(atob(turns), (c) => c.charCodeAt(0));
    } catch {
      // Not known, as scriptedSigns takes it.
    }
    read.push({ act: Number(act) || 0, from: Number(from) || 0, count: Number(ticks) || 0, bytes });
  }
  const signs = scriptedSigns(read, { tier, build });
  return signs.walk || signs.window ? signs : null;
}
