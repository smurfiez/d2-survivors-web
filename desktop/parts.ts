// The game files come in parts, one per step of the extraction (tools/extract-all.ts STEPS). The build
// (desktop/build.ts) fingerprints each part from the code that extracts it, and ships the fingerprints in
// desktop/dist/extract-parts.json; the data folder's stamp records each part's fingerprint as it was extracted, and
// main.ts compares the two at launch (HOR-219). An app update that outdates any part extracts every part again,
// beside the old folder, and swaps it in (HOR-8391); the website's own-files import still re-extracts only the
// outdated parts (canUpdateParts). The pure part of that, kept apart from Electron so it can be tested; and where an
// extractor that died starts again (HOR-1897).
import { createHash } from 'node:crypto';
import type { StepState } from '../tools/schedule.ts';

/** A part as the build describes it to the app. */
export interface PartInfo {
  /**
   * Its extractor's fingerprint: its code, with the MPQ reader, decoders and helpers it runs through, and the
   * fingerprints of the parts whose manifests it reads (partFingerprints()).
   */
  fingerprint: string;
  /** The manifests it writes (units.json, …): a data folder missing one of an up-to-date part isn't whole. */
  manifests: string[];
}

/** desktop/dist/extract-parts.json. */
export interface PartsFile {
  /** Every part by its step's name, in STEPS order. */
  parts: Record<string, PartInfo>;
  /** The parts the setup screen wears (FRONT_END_STEPS): D2's fonts, title and buttons. */
  frontEnd: string[];
}

/** What desktop-stamp.json says of the extraction in its folder. */
export interface Stamp {
  /** Each part's fingerprint when it was extracted. */
  parts?: Record<string, string>;
  /** Before HOR-219, one fingerprint for the whole extractor; a stamp with only that counts every part outdated. */
  extractor?: string;
  installDir?: string;
  [detail: string]: unknown;
}

/** Why the data folder won't do as it is, or that it will. */
export type DataState = 'ok' | 'first' | 'missing' | 'outdated';

export interface DataCheck {
  state: DataState;
  /** The parts to extract again: every one unless the state is outdated (or ok: none). */
  outdated: string[];
}

/**
 * Each part's fingerprint from a hash of its own code (`code`, by part) and the fingerprints of the parts it reads
 * (`reads`), so a part whose input changes is outdated with it: Missiles and Sounds read the monster catalog.
 */
export function partFingerprints(code: Record<string, string>, reads: Record<string, readonly string[] | undefined>): Record<string, string> {
  const done = new Map<string, string>();
  const visiting = new Set<string>();
  const of = (name: string): string => {
    const known = done.get(name);
    if (known) return known;
    if (!(name in code)) throw new Error(`No code for the part "${name}"`);
    if (visiting.has(name)) throw new Error(`The parts read each other in a circle, through "${name}"`);
    visiting.add(name);
    const hash = createHash('sha256').update(code[name]);
    for (const read of [...(reads[name] ?? [])].sort()) hash.update(`\0${read}\0${of(read)}`);
    visiting.delete(name);
    const fingerprint = hash.digest('hex').slice(0, 16);
    done.set(name, fingerprint);
    return fingerprint;
  };
  return Object.fromEntries(Object.keys(code).map((name) => [name, of(name)]));
}

/** Each part's fingerprint, by name. */
export function fingerprintsOf(parts: Record<string, PartInfo>): Record<string, string> {
  return Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, part.fingerprint]));
}

/**
 * The parts of a folder stamped `stamp` that `current` (fingerprints by part) would extract differently, in
 * current's order: every one for a stamp from before parts. A part the stamp doesn't know is outdated; one it knows
 * that's gone from current doesn't matter.
 */
export function outdatedParts(stamp: Stamp, current: Record<string, string>): string[] {
  const names = Object.keys(current);
  const stamped = stamp.parts;
  if (!stamped || typeof stamped !== 'object') return names;
  return names.filter((name) => stamped[name] !== current[name]);
}

/**
 * Manifests that, smaller than this many bytes, are a part written from tables the install didn't have (HOR-845): a
 * monster index with no monster in it, `{}`. Such a folder isn't whole (checkData's `has` says it lacks the file), so
 * it's extracted again, and an install without the tables now says so (tools/game-tables.ts).
 */
export const HOLLOW_BELOW: Record<string, number> = { 'monsters.json': 64 };

/** Whether a manifest of `size` bytes holds what its part extracts, rather than being one written from no tables. */
export function wholeManifest(file: string, size: number) {
  return size >= (HOLLOW_BELOW[file] ?? 0);
}

/**
 * What a data folder holds: nothing yet ('first'), an extraction that never finished or lost files ('missing'),
 * parts an older extractor wrote ('outdated', with which), or all this version needs ('ok'). `exists` says whether
 * the folder is there at all and `has` whether it has a file. A manifest missing from an outdated part comes back
 * when it's extracted again; one missing from an up-to-date part means the folder isn't whole.
 */
export function checkData(stamp: Stamp | null, exists: boolean, parts: Record<string, PartInfo>, has: (file: string) => boolean): DataCheck {
  const all = Object.keys(parts);
  if (!stamp) return { state: exists ? 'missing' : 'first', outdated: all };
  const outdated = outdatedParts(stamp, fingerprintsOf(parts));
  const broken = all.some((name) => !outdated.includes(name) && parts[name].manifests.some((file) => !has(file)));
  if (broken) return { state: 'missing', outdated: all };
  return { state: outdated.length ? 'outdated' : 'ok', outdated };
}

/**
 * Whether an update can re-extract only the outdated parts, over the rest: some, not all, are outdated. The website's
 * own-files import does (src/game/ownFiles/refresh.ts); the desktop app no longer does (launchPlan, HOR-8391).
 */
export function canUpdateParts(check: DataCheck, parts: Record<string, PartInfo>) {
  return check.state === 'outdated' && check.outdated.length > 0 && check.outdated.length < Object.keys(parts).length;
}

/**
 * The stamp of a folder once `extracted` (every part, for a whole extraction) has been extracted into it, over what
 * `previous` stamped: those parts get their current fingerprint, the rest keep theirs, and the stamp from before
 * parts goes. `details` (when, how long, from where) replace the previous ones.
 */
export function stampAfter(previous: Stamp | null, current: Record<string, string>, extracted: readonly string[], details: Record<string, unknown>): Stamp {
  const parts: Record<string, string> = {};
  for (const name of Object.keys(current)) {
    const fingerprint = extracted.includes(name) ? current[name] : previous?.parts?.[name];
    if (fingerprint) parts[name] = fingerprint;
  }
  return { ...details, parts };
}

/**
 * The stamp of a folder whose parts `names` are about to be extracted again in place: without them, so that if it
 * stops halfway they're still outdated, whatever their files are by then.
 */
export function forgetParts(stamp: Stamp | null, names: readonly string[]): Stamp {
  const parts = Object.fromEntries(Object.entries(stamp?.parts ?? {}).filter(([name]) => !names.includes(name)));
  return { ...stamp, parts };
}

/** Whether a folder stamped `stamp` holds this version's front end (`frontEnd`, the parts the setup screen wears). */
export function frontEndCurrent(stamp: Stamp | null, parts: Record<string, PartInfo>, frontEnd: readonly string[]) {
  return !!stamp && frontEnd.every((name) => !!parts[name] && stamp.parts?.[name] === parts[name].fingerprint);
}

/**
 * What the app does with its data folder as it opens (HOR-867): play; extract every part again (`all`) from the install
 * it remembers, on the small "Updating game files" page with no question asked; or show the setup screen, when it knows
 * no install or the one it knows is gone or no longer one.
 *
 * Every part, not only the outdated ones (HOR-8391). The fingerprints cover only this app's code: a part kept from an
 * earlier extraction is only as current as the install was then (a D2R that Battle.net has patched since, its
 * languages changed). A whole extraction reads it all from the install as it is now, beside the folder, and is swapped
 * in (main.ts), so the folder is always one extraction by one build, or the old one as it was.
 */
export type LaunchPlan = { action: 'play' } | { action: 'all' } | { action: 'setup' };

/** `installOk`: the install the folder was last extracted from is remembered, there, and still an install. */
export function launchPlan(check: DataCheck, installOk: boolean): LaunchPlan {
  if (check.state === 'ok') return { action: 'play' };
  return installOk ? { action: 'all' } : { action: 'setup' };
}

/**
 * Where a whole extraction is written, and how (HOR-8391): beside the data folder (`staging`), swapped in once it's
 * done, when the disk has the room for a second copy (`room`). Else over the data folder itself (`data`), every part by
 * name as extract-worker's `parts` run (the files no part writes any more left as they are), its stamp first written
 * with every part forgotten (`stampBefore`): one that stops leaves every part outdated, extracted again at the next
 * launch, never a mix that passes for current. Null with neither the room nor a data folder to write over: the setup
 * says how much to free.
 */
export interface ExtractionPlan {
  into: 'staging' | 'data';
  names?: string[];
  stampBefore?: Stamp;
}

export function extractionPlan(room: boolean, dataExists: boolean, stamp: Stamp | null, parts: Record<string, PartInfo>): ExtractionPlan | null {
  if (room) return { into: 'staging' };
  if (!dataExists) return null;
  const names = Object.keys(parts);
  return { into: 'data', names, stampBefore: forgetParts(stamp, names) };
}

/** How long a step took, and the files it left out, as the extractor's done says (tools/extract-all.ts Timing). */
export interface StepTiming {
  name: string;
  seconds: number;
  leftOut?: string[];
}

/**
 * Where an extractor that died without a word starts again (HOR-1897: a native crash, or out of memory): on the steps
 * it hadn't finished, as `parts` over what it wrote; on every one it was asked for (`only`, else all) when it had
 * finished none, or all.
 */
export function resumePlan(states: readonly StepState[], only?: readonly string[]): { mode: 'all' | 'parts'; names?: string[] } {
  const left = states.filter((step) => step.state !== 'done').map((step) => step.name);
  if (left.length > 0 && left.length < states.length) return { mode: 'parts', names: left };
  return only ? { mode: 'parts', names: [...only] } : { mode: 'all' };
}

/** Every step's state once resumed: those `before` had finished as they were, the rest as `heard` now. */
export function resumedStates(before: readonly StepState[], heard: readonly StepState[]): StepState[] {
  if (!before.length) return [...heard];
  return before.map((step) => (step.state === 'done' ? step : (heard.find((s) => s.name === step.name) ?? step)));
}

/** Each step's timing for the stamp: those `before` had finished (with what they reported), then those run since. */
export function resumedTimings(before: readonly StepState[], ran: readonly StepTiming[]): StepTiming[] {
  const earlier = before.filter((step) => step.state === 'done' && !ran.some((s) => s.name === step.name));
  return [...earlier.map(({ name, seconds, leftOut }) => ({ name, seconds: seconds ?? 0, ...(leftOut && { leftOut }) })), ...ran];
}
