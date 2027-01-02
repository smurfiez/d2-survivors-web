// The website's setup screen (setup.html, HOR-491): the player's own Diablo II or D2R files, extracted once in this
// browser. While the site's hosted-files switch is on (site.ts, HOR-497's transition) it offers the hosted files too,
// with a warning that they're going away very soon. Once it's off (the cut-off) the website plays only from the
// player's own files: no HOSTED FILES, the first page has USE MY OWN FILES… and the desktop app (the website's
// download section), and a player who played with the hosted files before is told once, first, that the game runs
// on their own now (moved.ts). It draws as the setup screen does (src/setup): the ember look on our own art, then,
// once the front end is read from the player's install (seconds), the D2 look on D2's.
//
// The steps: pick the folder (picker.ts), which names the MPQs it needs; read its front end (FRONT_END_STEPS) and wear
// it; extract the rest in the import worker (tools/web/import-worker.ts), steps side by side, with progress; then
// play, the service worker (tools/web/sw.ts) serving the stored files at d2/. A build that extracts some parts
// differently brings the player back here to extract only those again, and stored files that lost some, to extract
// them all again: from the folder picked last time, with no question where the browser lets the page read it still,
// one click where it asks first, else that folder picked again (refresh.ts, HOR-867); then the game starts.
import { addAudio } from '../audio.ts';
import { padSettings } from '../gamepad.ts';
import { startLanguage, tr } from '../lang/index.ts';
import { progressFraction, runningCaption, type StepState } from '../../../tools/schedule.ts';
import { loadD2Look } from '../../../src/setup/d2look.ts';
import { EmberLook } from '../../../src/setup/ember.ts';
import { GAME_DATA_PROBLEM } from '../../../src/setup/failure.ts';
import type { Action, Line, Look, Page } from '../../../src/setup/page.ts';
import '../../../src/setup/setup.css';
import './setup.css';
import { CLASSIC_MPQS } from '../../../tools/install-check.ts';
import { readSite } from '../site.ts';
import { isHandheld } from '../device.ts';
import { filesChoice, setFilesChoice } from './choice.ts';
import { DOWNLOAD_PAGE, MOVED, movedNoticeDue, movedNoticeShown } from './moved.ts';
import { Importer, refreshServiceWorker, serveOwnFiles, type FromImport, type Status } from './importer.ts';
import { keepsHandle, keptAccess, keptFolder, onPicked, pickFolder, prepareInput, type PickedFolder } from './picker.ts';
import { refreshPlan } from './refresh.ts';

/**
 * About what the extraction stores, measured on a classic 1.14 install (HOR-491: 1.07 GB in Chrome, fast-compressed
 * PNGs and WAV audio). Shown before it starts.
 */
const NEEDED_BYTES = 1.1e9;
const FRONT_END = ['Interface', 'Title and menus'];
/**
 * How much longer a step takes here than its weight (schedule.ts: seconds on an Apple Silicon Mac under Node, in
 * fast mode): the bar's pace, measured on the same Mac in Chrome (HOR-491).
 */
const BROWSER_PACE = 3;

type Phase =
  | { name: 'welcome' }
  /** Once, for a player who played with the hosted files: the game runs on their own now (moved.ts). */
  | { name: 'moved' }
  | { name: 'wrong'; folder: PickedFolder }
  | { name: 'reading'; folder: PickedFolder }
  | { name: 'ready'; folder: PickedFolder }
  | { name: 'extracting'; folder: PickedFolder; steps: StepState[]; started: number; since: Map<string, number> }
  | { name: 'done'; seconds: number; bytes: number }
  | { name: 'failed'; folder: PickedFolder | null; message: string }
  /**
   * The stored files to bring up to date from the folder picked last time: `steps` alone, or every part when
   * undefined. `how`: one click for the browser's prompt, or that folder picked again (refresh.ts).
   */
  | { name: 'update'; steps?: string[]; how: 'click' | 'pick' }
  | { name: 'have'; status: Status }
  /** How it works, over the page it was opened from. */
  | { name: 'how'; from: Phase };

const params = new URLSearchParams(location.search);
const importer = new Importer();
const ember = new EmberLook();
let look: Look = ember;
let phase: Phase = { name: 'welcome' };
let status: Status | null = null;
let free: number | null = null;
/** Whether the site still offers its hosted files (site.ts): only while the emergency lever is on. */
let hostedAllowed = false;
/** The folder whose front end was just read, for the screen to wear: the rest of it extracts over that. */
let frontEndFrom: PickedFolder | null = null;

/** On a phone, the injected sync link can only receive from a desktop installation. */
function prepareSyncLink() {
  if (!isHandheld()) return;
  if (typeof document === 'undefined') return;
  const link = document.querySelector?.('#d2s-sync-link a');
  if (!link) return;
  link.setAttribute('href', '/shim/sync.html?mode=receive');
  link.textContent = 'Receive files from a computer';
}

async function start() {
  prepareSyncLink();
  onPicked((folder) => void (updating ? extractUpdate(folder, updating) : choose(folder)));
  prepareInput();
  addEventListener('keydown', onKey);
  requestAnimationFrame(pollPad);
  const site = readSite();
  await startLanguage();
  addAudio({ sounds: {}, music: {} });
  // The screen draws whatever the service worker does: one that failed to register (a dev server's hiccup, a browser
  // that refuses it) leaves the game unable to play the stored files, not the setup without its stones.
  await serveOwnFiles().catch((error) => console.warn('The service worker didn’t register', error));
  hostedAllowed = (await site).hostedFiles;
  // The import worker's answer, or none in time (its script failed to load): the first page all the same.
  status = await Promise.race([importer.status(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))]).catch(() => null);
  // Sent here to play the hosted files (HOR-7941: online play refused the player's own, Game.ts onlineTicketRefused):
  // HOSTED FILES pressed for them, while the site offers them.
  if (hostedAllowed && new URLSearchParams(location.search).get('use') === 'hosted') return void (await useHosted());
  void navigator.storage.estimate?.().then(({ quota, usage }) => {
    if (quota !== undefined) free = quota - (usage ?? 0);
    render();
  });
  if (status?.frontEnd) await wearD2();
  const check = status?.check;
  const plan = check ? refreshPlan(check, filesChoice() === 'own', await keptAccess()) : null;
  if (status && plan?.action === 'play') go({ name: 'have', status });
  else if (plan?.action === 'refresh') {
    if (plan.how !== 'silent') go({ name: 'update', steps: plan.steps, how: plan.how });
    // The browser lets the page read the folder still: no question asked. Gone or moved since, it's picked again.
    else await refresh(plan.steps, false);
  } else if (!hostedAllowed && movedNoticeDue(filesChoice())) {
    movedNoticeShown();
    go({ name: 'moved' });
  } else go({ name: 'welcome' });
}

/** Switches to the D2 look once its art loads (from the stored front end); stays in the ember look if it doesn't. */
async function wearD2() {
  if (look !== ember) return;
  const d2 = await loadD2Look().catch((error) => {
    console.warn('The D2 look didn’t load', error);
    return null;
  });
  if (!d2) return;
  look = d2;
  ember.stop();
}

/** Asks for the folder; then, a good one, reads its front end first, so everything after looks like Diablo II. */
async function choose(found?: PickedFolder | null) {
  const folder = found ?? (await pickFolder().catch(() => null));
  if (!folder) return;
  if (!folder.check.ok) return go({ name: 'wrong', folder });
  void navigator.storage.persist?.();
  if (look === ember) {
    go({ name: 'reading', folder });
    const ended = await run(folder, FRONT_END, true);
    if (ended.type !== 'done') return go({ name: 'failed', folder, message: ended.type === 'error' ? ended.message : '' });
    frontEndFrom = folder;
    await refreshServiceWorker();
    await wearD2();
  }
  go({ name: 'ready', folder });
}

/**
 * Extracts the folder: `steps` alone over what's stored (a new build's outdated parts), or everything else when its
 * front end was read from it just now (the screen wears it), or everything afresh.
 */
async function extract(folder: PickedFolder, steps?: string[]) {
  const rest = frontEndFrom === folder ? (status?.parts ?? []).filter((name) => !FRONT_END.includes(name)) : undefined;
  const fresh = !steps && !rest;
  const started = Date.now();
  go({ name: 'extracting', folder, steps: [], started, since: new Map() });
  const ended = await run(folder, steps ?? rest, fresh);
  if (ended.type === 'done') {
    setFilesChoice('own');
    await refreshServiceWorker();
    status = await importer.status();
    if (playWhenDone) return play();
    go({ name: 'done', seconds: (Date.now() - started) / 1000, bytes: status.bytes || ended.bytes });
  } else if (ended.type === 'cancelled') go({ name: 'ready', folder });
  else go({ name: 'failed', folder, message: ended.message });
}

/** Runs one extraction in the import worker till it ends. */
function run(folder: PickedFolder, steps: string[] | undefined, fresh: boolean) {
  return new Promise<Extract<FromImport, { type: 'done' | 'cancelled' | 'error' }>>((resolve) => {
    const off = importer.onMessage((message) => {
      if (message.type === 'progress' && phase.name === 'extracting') {
        for (const step of message.steps) if (step.state === 'running' && !phase.since.has(step.name)) phase.since.set(step.name, Date.now());
        go({ ...phase, steps: message.steps });
      } else if (message.type === 'done' || message.type === 'cancelled' || message.type === 'error') {
        off();
        resolve(message);
      }
    });
    // ?lanes= caps the extraction's workers (a test on a busy machine).
    const lanes = Number(params.get('lanes')) || undefined;
    importer.extract({ files: folder.files, folder: folder.name, kind: folder.check.kind ?? 'classic', steps, fresh, lanes });
  });
}

/** While the folder is picked again for an update: its steps (undefined for all of them). */
let updating: { steps?: string[] } | null = null;
/** Whether the game starts once the extraction is done (an update's), rather than the page saying Ready. */
let playWhenDone = false;

/**
 * Brings the stored files up to date (`steps` alone, or all of them) from the folder kept from last time; `ask`, from
 * a click, lets the browser ask the player first. When it can't be read (refused, moved, deleted) the page asks for it
 * again.
 */
async function refresh(steps: string[] | undefined, ask: boolean) {
  const folder = await keptFolder(ask).catch(() => null);
  if (folder) return extractUpdate(folder, { steps });
  go({ name: 'update', steps, how: 'pick' });
}

/** The update page's stone: the browser's prompt for the kept folder, or the folder picked again. */
async function update(steps: string[] | undefined, how: 'click' | 'pick') {
  if (how === 'click') return refresh(steps, true);
  const pending = (updating = { steps });
  const folder = await pickFolder().catch(() => null);
  // Through the <input> (Firefox, Safari) the folder comes later, to onPicked().
  if (folder) await extractUpdate(folder, pending);
}

async function extractUpdate(folder: PickedFolder, { steps }: { steps?: string[] }) {
  updating = null;
  if (!folder.check.ok) return go({ name: 'wrong', folder });
  playWhenDone = true;
  await extract(folder, steps);
}

async function useHosted() {
  setFilesChoice('hosted');
  if (status?.stamp) await importer.enable(false).catch(() => {});
  await refreshServiceWorker();
  play();
}

async function useOwn() {
  setFilesChoice('own');
  await importer.enable(true);
  await refreshServiceWorker();
  play();
}

async function remove() {
  await importer.clear();
  setFilesChoice(null);
  await refreshServiceWorker();
  status = await importer.status();
  location.reload();
}

function play() {
  location.href = new URL('./', location.href).href;
}

/** SAVES, on the game's page with no game files (plain.ts), which comes back here. */
function saves() {
  location.href = new URL('./?saves', location.href).href;
}

/** The desktop app's download, on the website (moved.ts DOWNLOAD_PAGE). */
function desktopApp() {
  location.href = DOWNLOAD_PAGE;
}

/** How it works, over the page showing; closed with its BACK, Esc or the pad's B. */
function openHow() {
  if (phase.name !== 'how') go({ name: 'how', from: phase });
}

function closeHow() {
  if (phase.name === 'how') go(phase.from);
}

/**
 * The ember look's keys (the D2 look has D2's own): Esc closes How it works, the arrows move between the stones and
 * the link, Enter presses the one chosen (the browser's own for a focused button).
 */
function onKey(e: KeyboardEvent) {
  if (e.code === 'Escape' && phase.name === 'how') {
    e.preventDefault();
    closeHow();
    return;
  }
  if (look !== ember) return;
  const step = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  const stops = [...document.querySelectorAll<HTMLButtonElement>('#actions button, #link')].filter((b) => !b.hidden && !b.disabled);
  if (!stops.length) return;
  e.preventDefault();
  const at = stops.indexOf(document.activeElement as HTMLButtonElement);
  stops[(at + step + stops.length) % stops.length].focus();
}

/** The pad's D-pad, A and B, as the arrows, Enter and Esc (the standard mapping, as the game reads it). */
const PAD_KEYS: [button: number, code: string][] = [
  [12, 'ArrowUp'],
  [13, 'ArrowDown'],
  [14, 'ArrowLeft'],
  [15, 'ArrowRight'],
  [0, 'Enter'],
  [1, 'Escape'],
];
const held = new Set<number>();

function pollPad() {
  // None with Options' CONTROLLER OFF (HOR-7156, gamepad.ts).
  const pad = padSettings().enabled ? [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard') : undefined;
  for (const [button, code] of PAD_KEYS) {
    const down = !!pad?.buttons[button]?.pressed;
    if (down && !held.has(button)) padKey(code);
    if (down) held.add(button);
    else held.delete(button);
  }
  requestAnimationFrame(pollPad);
}

function padKey(code: string) {
  // The ember look's stones are the page's buttons: A presses the one chosen, or the first.
  if (look === ember && code === 'Enter') {
    const chosen = document.activeElement instanceof HTMLButtonElement ? document.activeElement : document.querySelector<HTMLButtonElement>('#actions button');
    chosen?.click();
    return;
  }
  dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Escape' ? 'Escape' : code === 'Enter' ? 'Enter' : code, bubbles: true }));
  dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }));
}

// The extraction's clock.
setInterval(() => phase.name === 'extracting' && render(), 1000);

function go(next: Phase) {
  phase = next;
  render();
}

function render() {
  look.show(translated(page()));
}

/** The page in the game's language: the D2 look's fonts translate as they draw, the ember look's HTML doesn't. */
function translated(page: Page): Page {
  return {
    ...page,
    heading: tr(page.heading),
    lines: page.lines.map((line) => (line.tone === 'path' ? line : { ...line, text: tr(line.text) })),
    progress: page.progress && { ...page.progress, caption: page.progress.caption },
    actions: page.actions.map((action): Action => ({ ...action, label: tr(action.label) })),
  };
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;

function minutes(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What the folder needs, as the setup screen words it: the MPQs by name, the optional ones apart. */
const NEEDS = `Pick the folder that holds Diablo II’s .mpq files: ${[...CLASSIC_MPQS.base, ...CLASSIC_MPQS.expansion, ...CLASSIC_MPQS.patch].join(', ')}.`;
const OPTIONAL = `Music and speech are optional: ${CLASSIC_MPQS.optional.join(', ')}.`;

/** A warning when the browser hasn't the space the files take (How it works says how much that is). */
function spaceLines(): Line[] {
  return free !== null && free < NEEDED_BYTES ? [{ text: `This browser has only ${gb(free)} free for the site.`, tone: 'warning' }] : [];
}

/** Everything a first screen keeps out of the way, behind its How it works. */
function howLines(): Line[] {
  return [
    { text: 'D2 Survivors reads the art and sound of your Diablo II and Lord of Destruction (1.14) once, in this browser, and keeps them here. Nothing is uploaded.' },
    { text: NEEDS, tone: 'dim' },
    { text: OPTIONAL, tone: 'dim' },
    { text: `It keeps about ${gb(NEEDED_BYTES)} in this browser, and asks the browser to keep it for good.`, tone: 'dim' },
    { text: 'It works in desktop Chrome, Edge, Firefox and Safari.', tone: 'dim' },
    { text: 'A Diablo II: Resurrected install works too, from Battle.net or Steam: pick its folder, or the Steam library it’s in. Its sounds and music are D2R’s own.', tone: 'dim' },
    { text: 'Your heroes stay in this browser, with or without game files: SAVES exports them. The desktop app plays from your install too.', tone: 'dim' },
    ...(hostedAllowed
      ? [{ text: 'With the hosted files, the game downloads its art and sound from this site as you play, as before. Switch any time in Options, GAME OPTIONS, GAME FILES.', tone: 'dim' } as Line]
      : []),
  ];
}

/** Why a folder won't do, in the desktop app's words. */
function problem(folder: PickedFolder): string {
  const { check } = folder;
  switch (check.problem) {
    case 'base':
      return check.missing.length > 1 ? `Diablo II’s ${check.missing.join(', ')} are missing from that folder.` : `Diablo II’s ${check.missing[0]} is missing from that folder.`;
    case 'expansion':
      return 'Lord of Destruction isn’t installed there (d2exp.mpq is missing). D2 Survivors needs Diablo II and its expansion.';
    case 'patch':
      return 'patch_d2.mpq is missing: update Diablo II to patch 1.14 first.';
    default:
      return 'That folder isn’t a Diablo II install, and none was found inside it: no d2data.mpq, nor Diablo II: Resurrected’s Data folder. Pick the folder that holds Diablo II’s .mpq files, or Diablo II: Resurrected’s (from Steam, in steamapps/common).';
  }
}

function warning(folder: PickedFolder): Line[] {
  const missing = folder.check.optional;
  if (!missing.length) return [];
  const text = missing.length > 1 ? `${missing.join(', ')} are missing: the game plays without that music or speech.` : `${missing[0]} is missing: the game plays without that music or speech.`;
  return [{ text, tone: 'warning' }];
}

// D2's wide stones fit about fifteen capitals.
const hostedAction: Action = { label: 'Hosted files', run: () => void useHosted() };
/** HOSTED FILES, only while the site's switch is on; otherwise none. */
const hosted = (): Action[] => (hostedAllowed ? [hostedAction] : []);
const savesAction: Action = { label: 'Saves', run: saves };
const desktopAction: Action = { label: 'Desktop app', run: desktopApp };
/** Beside HOSTED FILES while it's there (HOR-497's transition): it won't be for long. */
const HOSTED_GOING = 'Hosted files are going away very soon: D2 Survivors will only run on your own Diablo II or D2R files.';
const hostedWarning = (): Line[] => (hostedAllowed ? [{ text: HOSTED_GOING, tone: 'warning' }] : []);
const how: Action = { label: 'How it works', run: openHow };

function page(): Page {
  switch (phase.name) {
    case 'welcome':
      // The transition: the own files recommended, the hosted ones still there, and the warning that they're going.
      if (hostedAllowed)
        return {
          heading: '',
          lines: [{ text: 'Play with your own Diablo II files: faster, no download.' }, ...spaceLines(), ...hostedWarning()],
          actions: [{ label: 'Use my own files…', run: () => void choose() }, hostedAction],
          link: how,
        };
      // The cut-off: the player's own files, or the desktop app.
      return {
        heading: '',
        lines: [{ text: 'Plays from your own Diablo II or Diablo II: Resurrected files.' }, ...spaceLines()],
        actions: [{ label: 'Use my own files…', run: () => void choose() }, desktopAction],
        link: how,
      };
    case 'moved':
      return {
        heading: MOVED.heading,
        lines: [{ text: MOVED.lines[0] }, { text: MOVED.lines[1], tone: 'dim' }, ...spaceLines()],
        actions: [{ label: 'Use my own files…', run: () => void choose() }, desktopAction, savesAction],
        link: how,
      };
    case 'how':
      return { heading: 'How it works', lines: howLines(), actions: [{ label: 'Back', run: closeHow }, savesAction], panel: true };
    case 'wrong':
      return {
        heading: 'That folder won’t do',
        lines: [{ text: phase.folder.name, tone: 'path' }, { text: problem(phase.folder), tone: 'problem' }, { text: NEEDS, tone: 'dim' }, { text: OPTIONAL, tone: 'dim' }],
        actions: [{ label: 'Choose another folder…', run: () => void choose() }, ...hosted()],
        link: how,
      };
    case 'reading':
      return {
        heading: 'Reading Diablo II…',
        lines: [{ text: phase.folder.name, tone: 'path' }],
        progress: { fraction: 'busy', caption: tr('A few seconds') },
        actions: [],
      };
    case 'ready': {
      const { folder } = phase;
      return {
        heading: folder.check.kind === 'd2r' ? 'Diablo II: Resurrected found' : 'Diablo II found',
        lines: [
          { text: folder.name, tone: 'path' },
          ...(folder.check.kind === 'd2r' ? [{ text: 'Sounds and music from Diablo II: Resurrected.', tone: 'dim' } as Line] : []),
          ...warning(folder),
          ...spaceLines(),
        ],
        actions: [{ label: 'Extract', run: () => void extract(folder) }, { label: 'Change folder', run: () => void choose() }, ...hosted()],
        link: how,
      };
    }
    case 'extracting': {
      const { steps, since } = phase;
      const now = Date.now();
      const fraction = progressFraction(steps, (name) => (now - (since.get(name) ?? now)) / 1000 / BROWSER_PACE);
      const running = runningCaption(steps.map((step) => ({ ...step, name: tr(step.name) }))) || tr('Opening the archives');
      const finished = steps.filter((step) => step.state === 'done').length;
      const count = steps.length ? `  ·  ${tr(`${finished} of ${steps.length}`)}` : '';
      return {
        heading: 'Extracting',
        lines: [{ text: 'Copying your game files into this browser. This takes a few minutes, once.', tone: 'dim' }],
        progress: { fraction, caption: `${running}${count}  ·  ${minutes((now - phase.started) / 1000)}` },
        actions: [{ label: 'Cancel', run: () => importer.cancel() }],
      };
    }
    case 'done':
      return {
        heading: 'Ready',
        lines: [{ text: 'Your game files are in this browser, and stay here.', tone: 'dim' }],
        progress: { fraction: 1, caption: tr(`Done in ${minutes(phase.seconds)} · ${gb(phase.bytes)}`) },
        actions: [{ label: 'Play', run: play }],
      };
    case 'failed': {
      const { folder } = phase;
      const [first, ...rest] = (phase.message || tr('The extraction stopped')).trim().split('\n');
      // The install's tables won't do (HOR-845, tools/game-tables.ts): what to do, then the lane's words naming the file.
      const gameData = /GameDataError: ([^\n]*)/.exec(phase.message);
      return {
        heading: 'The extraction stopped',
        lines: gameData
          ? [{ text: GAME_DATA_PROBLEM, tone: 'problem' }, { text: gameData[1], tone: 'dim' }]
          : [{ text: first, tone: 'problem' }, ...rest.slice(0, 4).map((text): Line => ({ text: text.trim(), tone: 'dim' }))],
        actions: [...(folder ? [{ label: 'Try again', run: () => void extract(folder) }] : []), { label: 'Change folder', run: () => void choose() }, ...hosted()],
      };
    }
    case 'update': {
      const { steps, how: way } = phase;
      // The folder picked last time, by name: the one to pick again, where it must be.
      const last = status?.stamp?.install?.name;
      return {
        heading: 'Update your game files',
        lines: [
          ...(last ? [{ text: last, tone: 'path' } as Line] : []),
          steps
            ? { text: 'This version of D2 Survivors reads some of your game files differently. Extract them again to play with them.', tone: 'warning' }
            : { text: 'Some of your game files are missing. Copy them again to play.', tone: 'warning' },
          way === 'click'
            ? { text: steps ? 'Only those are copied again, from your Diablo II folder.' : 'They’re copied again from your Diablo II folder.', tone: 'dim' }
            : keepsHandle()
              ? { text: 'Pick your Diablo II folder again.', tone: 'dim' }
              : { text: 'This browser can’t remember folders: pick yours again.', tone: 'dim' },
        ],
        actions: [{ label: 'Update game files', run: () => void update(steps, way) }, ...hosted(), savesAction],
        link: how,
      };
    }
    case 'have': {
      const { stamp } = phase.status;
      const when = stamp?.at ? new Date(stamp.at).toLocaleDateString() : '';
      const enabled = stamp?.enabled !== false;
      return {
        heading: 'Your game files',
        lines: [
          ...(stamp?.install?.name ? [{ text: stamp.install.name, tone: 'path' } as Line] : []),
          { text: `Extracted on ${when} · ${gb(phase.status.bytes)}`, tone: 'dim' },
          ...(enabled || hostedAllowed ? [{ text: enabled ? 'The game plays with them.' : 'The game plays with the hosted files.', tone: 'dim' } as Line] : []),
        ],
        actions: [
          // Switched off by an earlier HOSTED FILES: without the lever, PLAY switches them back on.
          enabled ? { label: 'Play', run: play } : hostedAllowed ? { label: 'Play with my files', run: () => void useOwn() } : { label: 'Play', run: () => void useOwn() },
          { label: 'Extract again…', run: () => void choose() },
          ...(enabled ? hosted() : hostedAllowed ? [{ label: 'Play', run: play }] : []),
          { label: 'Remove from this browser', run: () => void remove() },
        ],
      };
    }
  }
}

if (params.has('debug')) Object.assign(window, { ownFiles: { importer, phase: () => phase } });

void start();
