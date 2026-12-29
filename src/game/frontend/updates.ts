// The desktop app's updates (HOR-186), as the game sees them: desktop/updates.ts looks for and downloads a newer build
// in the background and says what it's doing through the preload's window.d2update. The screen's bottom-left corner
// says so as it happens (updateStatus.ts, HOR-396); once a build is in, the main menu shows "Build … is ready" with
// RESTART TO UPDATE, a run hears it in its notices column, and GAME OPTIONS has the AUTO UPDATE line. On the website there's no
// bridge, and none of it shows: there the page asks the site's build.json instead (webBuild.ts, HOR-2079), and the
// corner's line offers a reload once another build is live; the beta's page at /next/ reloads by itself at rest (HOR-8106).
import { BUILD_ID } from '../build.ts';
import { leaveOnPurpose } from '../leaveGuard.ts';
import { betaPage } from '../online/config.ts';
import type { UpdateStatus } from './updateLine.ts';
import { asksForBuild, atRest, behindBalance, BUILD_FILE, isNewBuild, MIN_GAP_MS, onNewBuild, POLL_MS, servedBalance, servedBuild, servedChecks } from './webBuild.ts';

/** desktop/api.ts's UpdateApi, as far as the game uses it. */
interface Bridge {
  state(): Promise<{ active: boolean; check: boolean; ready: string | null; status: UpdateStatus }>;
  setCheck(on: boolean): Promise<void>;
  restart(): Promise<void>;
  onStatus(listener: (status: UpdateStatus) => void): void;
}

const bridge = (window as { d2update?: Bridge }).d2update ?? null;

let active = false;
let check = true;
let ready: string | null = null;
let status: UpdateStatus = { kind: 'idle' };
let watching = false;
const listeners: ((build: string) => void)[] = [];
const statusListeners: ((status: UpdateStatus) => void)[] = [];

function arrived(build: string) {
  if (ready === build) return;
  ready = build;
  for (const listener of listeners) listener(build);
}

function heard(next: UpdateStatus) {
  status = next;
  if (next.kind === 'ready') arrived(next.build);
  for (const listener of statusListeners) listener(next);
}

if (bridge) {
  void bridge.state().then((state) => {
    active = state.active;
    check = state.check;
    if (state.ready) arrived(state.ready);
    // A status heard meanwhile is newer than the answer.
    if (status.kind === 'idle') heard(state.status);
  });
  bridge.onStatus(heard);
}

/**
 * The website's page, which asks the site for its build: never the desktop app (its updater does), a dev server, a
 * browser a tool drives (the smoke gate, the harness) or a dev build.
 */
const web = !bridge && /^https?:$/.test(location.protocol) && !import.meta.env.DEV && !navigator.webdriver && asksForBuild(BUILD_ID);
/** The beta's page at /next/ (HOR-8106): at rest, it reloads into a new build by itself. */
const beta = web && betaPage();
/** sessionStorage: the build this tab last reloaded for by itself, so it does so once. */
const RELOADED_FOR = 'd2s-reloaded-for';
let asked = -Infinity;

function reload() {
  // Through the bridge when present: it releases a waiting service worker before
  // reloading, so the new shell cache is the one the reloaded page gets.
  leaveOnPurpose(() => {
    if (bridge) void bridge.restart();
    else location.reload();
  });
}

/** Asks build.json which build the site serves (`soon`: unless it asked moments ago), and acts on the answer. */
async function askSite(soon = true) {
  const at = performance.now();
  if (soon && at - asked < MIN_GAP_MS) return;
  asked = at;
  let served: string | null = null;
  let balance: string | null = null;
  let checks: string | null = null;
  try {
    // Beside the site's pages: play/'s ../, the preview's /next/ as the live site's root.
    const response = await fetch(new URL(`../${BUILD_FILE}`, document.baseURI), { cache: 'no-store' });
    if (response.ok) {
      const json: unknown = await response.json();
      served = servedBuild(json);
      balance = servedBalance(json);
      checks = servedChecks(json);
    }
  } catch {
    return;
  }
  if (!isNewBuild(BUILD_ID, served) || !served) return;
  let tried = false;
  try {
    tried = sessionStorage.getItem(RELOADED_FOR) === served;
  } catch {
    // No sessionStorage (blocked site data): as if it had, so it never loops.
    tried = true;
  }
  if (onNewBuild({ uptime: performance.now(), rest: atRest(document.body.classList), tried, beta }) === 'reload') {
    try {
      sessionStorage.setItem(RELOADED_FOR, served);
    } catch {
      // The check above found it unusable already.
    }
    reload();
    return;
  }
  // Older than a balance release: its Terror runs no longer count, and the line says so (HOR-3851).
  const stale = behindBalance(BUILD_ID, balance);
  // Older than the release Terror runs need to rank (HOR-5971): its runs are kept, never ranked, and the line says so.
  const unranked = !stale && behindBalance(BUILD_ID, checks);
  if (status.kind !== 'reload' || status.build !== served || !!status.stale !== stale || !!status.unranked !== unranked) heard({ kind: 'reload', build: served, at: Date.now(), ...(stale && { stale }), ...(unranked && { unranked }) });
}

export const updates = {
  /** Whether this is the desktop app, which updates itself (a packaged one; a dev run has the line all the same). */
  get available() {
    return bridge !== null;
  },
  /** Whether a packaged app is running, which actually looks for builds. */
  get active() {
    return active;
  },
  /** The build downloaded and waiting for a restart (20261015.1), or null. */
  get ready() {
    return ready;
  },
  /** What the updater is doing now, for the corner's line. */
  get status() {
    return status;
  },
  /** GAME OPTIONS' AUTO UPDATE line (UPDATES until HOR-1221): on by default. */
  get check() {
    return check;
  },
  setCheck(on: boolean) {
    check = on;
    void bridge?.setCheck(on);
  },
  /** Whether this is the website's page, which hears of a new build from the site (HOR-2079). */
  get web() {
    return web;
  },
  /** Quits, puts the new build in place and opens it again; on the website, reloads into the new build. */
  restart() {
    if (status.kind === 'reload') reload();
    else void bridge?.restart();
  },
  /**
   * The website: asks for the site's build now, every POLL_MS, whenever the page comes back to the menus or the camp
   * and whenever the tab is shown again. Once.
   */
  watchSite() {
    if (!web || watching) return;
    watching = true;
    void askSite(false);
    setInterval(() => void askSite(false), POLL_MS);
    let rest = atRest(document.body.classList);
    new MutationObserver(() => {
      const now = atRest(document.body.classList);
      // Back at rest with a new build heard of: the beta asks again at once, to reload (HOR-8106).
      if (now && !rest) void askSite(!(beta && status.kind === 'reload'));
      rest = now;
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void askSite());
    // A bundle this page names that the site no longer serves (a deploy took it away; the preview at /next/ keeps the
    // last builds' a while, deploy/deploy.sh): the site is asked at once, and the corner offers the reload.
    window.addEventListener('vite:preloadError', () => void askSite(false));
  },
  /** Calls `listener` when a build has downloaded. */
  onReady(listener: (build: string) => void) {
    listeners.push(listener);
  },
  /** Calls `listener` with each change in what the updater is doing. */
  onStatus(listener: (status: UpdateStatus) => void) {
    statusListeners.push(listener);
  },
  /** Dev builds: plays a status as if the app's updater had sent it, to see the corner's line on the website. */
  play(next: UpdateStatus) {
    if (import.meta.env.DEV) heard(next);
  },
};
