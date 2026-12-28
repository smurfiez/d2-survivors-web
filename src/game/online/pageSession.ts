// The page's session (HOR-8849): how long this page has been open and what it went through, on the header an online
// run's batch carries (Game.ts beginActLog, beside `platform`), for the owner to set refusals against. No replay reads
// it, no player sees it, and nothing here touches the game: it counts.
//
// Why: on 1 Dec a group of deep Terror players had their runs refused in whole sessions, flipping at a break, and each
// refused session began with a freshly loaded page; every page our code builds (the dev page, Electron, the installed
// app, fresh and restarted) played the same runs as the replay did. What a page went through between loading and a run
// is what no log said.
//
// - `up`: seconds since the page loaded (performance.now, from its navigation), as the act began.
// - `runs`: online runs begun on this page so far, this one counted (OnlineRun.begin).
// - `reloads`: the save loaded again by sync since the page loaded (sync.ts reload: the server's copy differed, or a
//   batch of actions was refused).
// - `hidden`: times the page was hidden (the tab or the window put away), counted as it hides.
//
// And the act as this page plays it, on every batch's log as `diag` (run.ts post, Game.ts sets OnlineRun.diag), kept by
// the server with the batch and read by no replay. On 2 Dec refusals came in streaks a page's session long, and the lead
// suspect is the hero's gear timings (classes/gear.ts playTimings): null on the page till gear.json and her class's
// manifest are in, a load that failed or came back null settling for the page all the same (holdsPlay), where the
// replay has them from tick 0. What `actDiag` says, the act so far as the batch is taken:
// - `ticks`: the act's ticks stepped on the page (its log's, ActRecorder.ticks).
// - `timed`: whether playTimings read real numbers (true) or null (false) for her class at the act's first tick; null
//   before it. `flip`: the act's first tick at which that changed, or null.
// - `catchUp`: the act's catch-up ticks, those a frame stepped past its first (Game.ts tick, config.ts frameTicks).
// - `gear`, `cls`: this page's loads of gear.json and of her class's manifest so far, each `[asks, fails, nulls]`
//   (gear.ts gearLoadsOf: a second ask is a retry; a class's fail may be gear.json's).
// - `up`, `runs`: as the session's, now.
// - `unpressed` (HOR-9108), only once there is one: the save actions the act took on the page outside every one of the
//   game's own doors (Game.ts `through`: a logged screen press, a game command, the frame, a roll's answer, the sync's
//   hooks), as `kinds` (each action's kind, counted) and `first` (the stack frames of the first few, file names and
//   lines alone). On 4 Dec two accounts' craft runs reached the server with picks and gear changes their logs never got,
//   though every way the game makes them goes through a door that logs it (HOR-9034). A sign for a moderator alone: our
//   own code with a way around its doors shows here as much as anything else does.

export interface PageSession {
  up: number;
  runs: number;
  reloads: number;
  hidden: number;
}

let runs = 0;
let reloads = 0;
let hidden = 0;
let listening = false;

/** Counts each time the page hides, from the first read on (the page's load: Game.ts imports this at once). */
function listen() {
  if (listening) return;
  listening = true;
  const doc = (globalThis as { document?: { hidden?: boolean; addEventListener?: (type: string, fn: () => void) => void } }).document;
  doc?.addEventListener?.('visibilitychange', () => {
    if (doc.hidden) hidden++;
  });
}
listen();

/** An online run began on this page (OnlineRun.begin). */
export function noteRunBegan() {
  runs++;
}

/** The save was loaded again by sync (sync.ts reload). */
export function noteSaveReloaded() {
  reloads++;
}

/** The page's session as it stands: what an act's header carries. */
export function pageSession(): PageSession {
  const now = (globalThis as { performance?: { now?: () => number } }).performance?.now?.() ?? 0;
  return { up: Math.round(now / 1000), runs, reloads, hidden };
}

/** Back to a fresh page's: the tests' alone. */
export function resetPageSession() {
  runs = 0;
  reloads = 0;
  hidden = 0;
  noteActBegan();
}

/** A load's counts, as gear.ts keeps them: requests, those failed or stalled, those come back null. */
export type LoadCounts = [asks: number, fails: number, nulls: number];

/** The act as this page plays it (HOR-8849): what each online batch's log carries as `diag`. */
export interface ActDiag {
  ticks: number;
  timed: boolean | null;
  flip: number | null;
  catchUp: number;
  gear: LoadCounts;
  cls: LoadCounts;
  up: number;
  runs: number;
  unpressed?: Unpressed;
}

/** Save actions taken outside the game's doors (HOR-9108): by kind, and the stack frames of the first few. */
export interface Unpressed {
  kinds: Record<string, number>;
  first: string[][];
}

/** The kinds counted at most, the actions whose frames are kept, the frames kept of each and a frame's length. */
export const UNPRESSED_KINDS_MOST = 12;
export const UNPRESSED_FIRST_KEPT = 3;
export const UNPRESSED_FRAMES = 5;
export const UNPRESSED_FRAME_MOST = 120;

let unpressed: Unpressed | null = null;

let act = { ticks: 0, timed: null as boolean | null, flip: null as number | null, catchUp: 0 };

/** An act's log began (Game.ts beginActLog): its counts start afresh. */
export function noteActBegan() {
  act = { ticks: 0, timed: null, flip: null, catchUp: 0 };
  unpressed = null;
}

/**
 * A save action of `kind` the act took outside the game's doors (HOR-9108, Game.ts act): counted, and the first few's
 * frames kept from `stack` (an Error's, its own line and the act's frame left out), each without its folders.
 */
export function noteUnpressed(kind: string, stack: string | undefined) {
  const seen = (unpressed ??= { kinds: {}, first: [] });
  const name = kind.slice(0, 32);
  if (name in seen.kinds) seen.kinds[name] = Math.min(seen.kinds[name] + 1, 1_000_000);
  else if (Object.keys(seen.kinds).length < UNPRESSED_KINDS_MOST) seen.kinds[name] = 1;
  if (seen.first.length < UNPRESSED_FIRST_KEPT) seen.first.push(stackFrames(stack));
}

/**
 * An Error's stack as its callers' frames: past its own line (Chrome's and Electron's `Error`; Firefox and Safari have
 * none) and the frame that made it, folders off, each kept short.
 */
export function stackFrames(stack: string | undefined): string[] {
  const lines = (stack ?? '').split('\n');
  return lines
    .slice(/^\w*Error\b/.test(lines[0] ?? '') ? 2 : 1)
    .map((line) => line.trim().replace(/^at /, '').replace(/[a-z-]+:\/\/[^\s()]*\//gi, '').slice(0, UNPRESSED_FRAME_MOST))
    .filter(Boolean)
    .slice(0, UNPRESSED_FRAMES);
}

/**
 * The act's tick `tick` (its log's ticks before it) is about to step: whether playTimings is real for her class
 * (`timed`, gear.ts timingsIn), and whether the frame steps it past its first (`catchUp`).
 */
export function noteActTick(tick: number, timed: boolean, catchUp: boolean) {
  if (act.timed === null) act.timed = timed;
  else if (act.flip === null && timed !== act.timed) act.flip = tick;
  act.ticks = tick + 1;
  if (catchUp) act.catchUp++;
}

/** The act so far with the page's loads of her gear (gear.ts gearLoadsOf): what a batch's log carries. */
export function actDiag(loads: { gear: LoadCounts; cls: LoadCounts }): ActDiag {
  const { up, runs } = pageSession();
  return { ...act, gear: loads.gear, cls: loads.cls, up, runs, ...(unpressed && { unpressed: { kinds: { ...unpressed.kinds }, first: unpressed.first.map((f) => [...f]) } }) };
}
