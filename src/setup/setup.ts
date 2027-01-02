// The first-launch screen: find (or pick) the player's Diablo II, then extract everything with a progress bar. It
// also comes up for Re-extract (the app menu) and when the game files are missing or were written by an older
// extractor and the install they came from is gone. Otherwise it only shows them being extracted again from that
// install (reason 'update': the parts an update changed, or all of them, HOR-867), then the game starts.
//
// Each step of the way is a Page (page.ts), always drawn by our own ember look (ember.ts); no Diablo II assets are
// loaded here before or after the files are imported.
import { startLanguage } from '../game/lang/index.ts';
import { markOrigin } from '../provenance.ts';
import { progressFraction, runningCaption } from '../../tools/schedule.ts';
import type { DesktopApi, ErrorDetail, InstallCheck, SetupReason, SetupState, StepState } from './types.ts';
import { EmberLook } from './ember.ts';
import { failureDetails, failureLines, failureReport, ownReportKey, REPORT_LABELS, reportsOnItsOwn, SENT_ON_ITS_OWN } from './failure.ts';
import { language } from '../game/lang/index.ts';
import { extractingView, type Line, type Page } from './page.ts';
import './setup.css';

const api = (window as unknown as { d2desktop: DesktopApi }).d2desktop;

const INTRO = 'D2 Survivors plays with the art and sound of your own Diablo II and Lord of Destruction, or Diablo II: Resurrected. It copies them once, into its own folder on this computer. Nothing is sent anywhere; it only asks d2s.smurfiez.com for newer builds.';
/** What a D2R install gives that a classic one doesn't (HOR-494): its own sounds and music, remastered. */
const RESURRECTED = 'Sounds and music from Diablo II: Resurrected.';
/** Where to look on Linux (HOR-1602), where the folder dialog hides dot folders until Ctrl+H. */
const LINUX_HINT = 'On Linux it’s inside a Wine or Proton prefix: pick the prefix, its drive_c or the game’s folder. Ctrl+H shows hidden folders.';

/** Why setup is up, when it isn't the first time. */
const REASONS: Record<SetupReason, Line | null> = {
  first: null,
  missing: { text: 'Some of the game files are missing. Extract them again to play.', tone: 'warning' },
  outdated: { text: 'This version of D2 Survivors reads the game files differently. Extract them again to play.', tone: 'warning' },
  reextract: { text: 'The art and sound are copied again, from this install or another, over the ones the game has now.' },
  update: { text: 'This version of D2 Survivors reads some of the game files differently. Extract them again to play.', tone: 'warning' },
};

/** Where setup is. */
type Phase =
  | { name: 'locate' }
  | { name: 'ready' }
  /**
   * Every step's state as last heard (none yet while the archives open), and when each running one started; `update`
   * when it's an update's few parts, which the main process started on its own.
   */
  | { name: 'extracting'; steps: StepState[]; started: number; since: Map<string, number>; update?: boolean; finalizing?: boolean }
  | { name: 'done'; seconds: number }
  /**
   * The error as the extractor gave it, its code and file with it (HOR-820), and every step's state as last heard
   * (HOR-1569); `copied` once COPY DETAILS has, `report` how SEND REPORT is getting on, `automatic` when the setup
   * sent it on its own (HOR-2547).
   */
  | { name: 'failed'; error: ErrorDetail; steps: StepState[]; copied?: boolean; report?: keyof typeof REPORT_LABELS; automatic?: boolean };

let state: SetupState;
let phase: Phase = { name: 'locate' };
/** The install setup works from: found on its own or picked, good or not. */
let install: InstallCheck | null = null;
const ember = new EmberLook();

async function start() {
  markOrigin(); // the original's record (HOR-9404, src/provenance.ts)
  // Korean for a Korean system, as the website is for a Korean browser: the words go through ko.json where they're
  // drawn, and the Hangul fonts load first.
  await startLanguage().catch((error) => console.warn('Korean didn’t load', error));
  state = await api.state();
  install = state.install;
  const backToGame = document.getElementById('back-to-game');
  if (backToGame && state.canReturn) backToGame.hidden = false;
  if (state.reason === 'update') {
    // Under way already: the progress comes as it does for an extraction started here.
    go({ name: 'extracting', steps: [], started: Date.now(), since: new Map(), update: true });
    return;
  }
  if (install?.ok) useInstall(install);
  else go({ name: 'locate' });
}

/** A good install is ready to extract. */
function useInstall(check: InstallCheck) {
  install = check;
  go({ name: 'ready' });
}

async function pickFolder() {
  const check = await api.pickFolder();
  if (!check) return; // cancelled
  if (check.ok) useInstall(check);
  else {
    install = check;
    go({ name: 'locate' });
  }
}

async function extract() {
  if (!install?.ok) return;
  go({ name: 'extracting', steps: [], started: Date.now(), since: new Map() });
  try {
    await api.extract(install.dir);
  } catch (error) {
    fail({ message: String(error) });
  }
}

/** The failure screen; a failure in D2R's storage sends its report on its own, once per build and error (HOR-2547). */
function fail(error: ErrorDetail) {
  const steps = stepsSoFar();
  go({ name: 'failed', error, steps });
  if (reportsOnItsOwn(error) && !ownReports().includes(ownReportKey(error, state.version))) void sendReport(error, steps, true);
}

/** The reports the setup sent on its own, by ownReportKey, kept in the page's storage: none when it can't be read. */
const OWN_REPORTS = 'd2s:setupOwnReports';
function ownReports(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OWN_REPORTS) ?? '[]');
    return Array.isArray(kept) ? kept.filter((key) => typeof key === 'string') : [];
  } catch {
    return [];
  }
}
function rememberOwnReport(key: string) {
  try {
    localStorage.setItem(OWN_REPORTS, JSON.stringify([...ownReports().filter((k) => k !== key), key].slice(-20)));
  } catch {
    // Not kept: a retry that stops the same way sends it again.
  }
}

/** Every step's state as last heard, while extracting. */
function stepsSoFar() {
  return phase.name === 'extracting' ? phase.steps : [];
}

/**
 * SEND REPORT (HOR-1569): the failure through the game's REPORT, with no name in it (failure.ts failureReport). The
 * player can't reach the game's REPORT from here, and a report without the code says little.
 */
async function sendReport(error: ErrorDetail, steps: StepState[], automatic = false) {
  if (phase.name !== 'failed' || phase.report === 'sending' || phase.report === 'sent') return;
  go({ ...phase, report: 'sending', automatic });
  const payload = failureReport(error, { version: state.version, platform: state.platform, install, steps, home: state.home, lang: language(), agent: navigator.userAgent, automatic });
  let sent = false;
  try {
    const { status } = await api.report(JSON.stringify(payload));
    sent = status !== null && status >= 200 && status < 300;
  } catch {
    // The main process refused it: not sent.
  }
  if (sent && automatic) rememberOwnReport(ownReportKey(error, state.version));
  if (phase.name === 'failed' && phase.error === error) go({ ...phase, report: sent ? 'sent' : 'failed' });
}

/** COPY DETAILS: the whole error, its file and its stack, for a report. */
async function copyDetails(error: ErrorDetail) {
  const text = failureDetails(error, { version: state.version, platform: state.platform, install: install?.dir });
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // No clipboard permission: the old way, through a selected textarea.
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  if (phase.name === 'failed' && phase.error === error) go({ ...phase, copied: true });
}

api.onProgress((progress) => {
  if (progress.type === 'progress' && phase.name === 'extracting') {
    for (const step of progress.steps) if (step.state === 'running' && !phase.since.has(step.name)) phase.since.set(step.name, Date.now());
    go({ ...phase, steps: progress.steps });
  } else if (progress.type === 'finalizing' && phase.name === 'extracting') {
    go({ ...phase, finalizing: true });
  } else if (progress.type === 'done') go({ name: 'done', seconds: progress.seconds });
  else if (progress.type === 'cancelled') go({ name: 'ready' });
  else if (progress.type === 'error') {
    const { type: _, ...error } = progress;
    fail(error);
  }
});

// The extraction's clock.
setInterval(() => phase.name === 'extracting' && render(), 1000);

function go(next: Phase) {
  phase = next;
  render();
}

function render() {
  ember.show(page());
}

/** What the screen says now. */
function page(): Page {
  const back = state.canReturn ? [{ label: 'Back to game', run: () => void api.play() }] : [];
  const reason = REASONS[state.reason] ? [REASONS[state.reason]!] : [];
  switch (phase.name) {
    case 'locate': {
      // No install yet, or one that won't do: then only what's wrong with it.
      const wrong = install && !install.ok;
      return {
        heading: wrong ? 'That folder won’t do' : 'Where is Diablo II?',
        lines: wrong
          ? [{ text: install!.dir, tone: 'path' }, { text: install!.message ?? 'It isn’t a Diablo II install.', tone: 'problem' }]
          : [
              { text: INTRO },
              ...reason,
              { text: 'Point D2 Survivors at the folder that holds Diablo II’s .mpq files, or Diablo II: Resurrected’s.', tone: 'dim' },
              // Linux and the Steam Deck (HOR-1602): the game is in a prefix, often under a hidden folder (~/.wine, ~/.steam).
              ...(state.platform === 'linux' ? [{ text: LINUX_HINT, tone: 'dim' as const }] : []),
            ],
        actions: [{ label: 'Locate Diablo II…', run: () => void pickFolder() }, ...back],
      };
    }
    case 'ready': {
      // The why and how only the first time; a player back here knows it.
      const lines: Line[] = [{ text: install?.dir ?? '', tone: 'path' }, ...reason, ...(state.reason === 'first' ? [{ text: INTRO }] : [])];
      if (install?.kind === 'd2r') lines.push({ text: RESURRECTED, tone: 'dim' });
      if (install?.warning) lines.push({ text: install.warning, tone: 'warning' });
      return {
        heading: state.reason === 'reextract' ? 'Extract the game files again' : install?.kind === 'd2r' ? 'Diablo II: Resurrected found' : 'Diablo II found',
        lines,
        actions: [
          { label: 'Extract', run: () => void extract() },
          { label: 'Change folder', run: () => void pickFolder() },
          ...back,
        ],
      };
    }
    case 'extracting': {
      // One bar for all the steps, several running at once: the finished ones' shares, and each running one's by its
      // clock (schedule.ts). The caption names what's running.
      const { steps, since } = phase;
      const now = Date.now();
      const fraction = progressFraction(steps, (name) => (now - (since.get(name) ?? now)) / 1000);
      const runningText = runningCaption(steps);
      const finished = steps.filter((step) => step.state === 'done').length;
      const count = steps.length ? `  ·  ${finished} of ${steps.length}` : '';
      if (phase.update) {
        const view = extractingView(steps, Boolean(phase.finalizing), runningText, 'Getting ready');
        return {
          heading: 'Updating game files…',
          // Every part, whichever this version reads differently (HOR-8391).
          lines: [{ text: 'Copying your game files again, from your Diablo II folder. The game starts once they’re in place.', tone: 'dim' }],
          progress: { fraction, caption: `${view.caption}${count}  ·  ${minutes((now - phase.started) / 1000)}` },
          actions: [],
        };
      }
      const view = extractingView(steps, Boolean(phase.finalizing), runningText);
      return {
        heading: 'Extracting',
        lines: [{ text: 'Copying your game files. This takes a minute or so, once.', tone: 'dim' }],
        progress: { fraction, caption: `${view.caption}${count}  ·  ${minutes((now - phase.started) / 1000)}` },
        actions: view.canCancel ? [{ label: 'Cancel', run: () => void api.cancel(), autoFocus: false }] : [],
      };
    }
    case 'done':
      return {
        heading: 'Ready',
        lines: [{ text: 'Your game files are in place, and stay on this computer.', tone: 'dim' }],
        progress: { fraction: 1, caption: `Done in ${minutes(phase.seconds)}` },
        actions: [{ label: 'Play', run: () => void api.play() }],
      };
    case 'failed': {
      // What went wrong, where and what to try, by its code (failure.ts); the stack only in COPY DETAILS and the report.
      const { error, steps, copied, report, automatic } = phase;
      return {
        heading: 'The extraction stopped',
        lines: [...failureLines(error, steps), ...(automatic && report === 'sent' ? [{ text: SENT_ON_ITS_OWN, tone: 'dim' as const }] : [])],
        actions: [
          { label: 'Try again', run: () => void extract() },
          { label: 'Change folder', run: () => void pickFolder() },
          { label: REPORT_LABELS[report ?? 'send'], run: () => void sendReport(error, steps), disabled: report === 'sending' || report === 'sent' },
          { label: copied ? 'Copied' : 'Copy details', run: () => void copyDetails(error) },
          ...back,
        ],
      };
    }
  }
}

function minutes(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

void start();
