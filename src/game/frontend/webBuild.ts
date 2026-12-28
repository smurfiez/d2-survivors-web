// The website's new-build check (HOR-2079). An open tab never heard of a deploy: on 21 Oct a hotfix went live at 14:26
// and tabs open since the morning kept sending its crash for three hours. The build writes build.json beside the pages
// (vite.config.ts) with the label it was built under, and Caddy never lets it be cached. The page asks for it every few
// minutes and whenever it comes back to the menus or the camp; once it names another build than the page's own, the
// corner says "A new build is ready: click to reload" where the desktop app says its update is ready (updateStatus.ts),
// on the menus and in the camp, never in a run. Only a click reloads, except on a page that has just opened: it was
// served an old shell from the browser's cache (a restored tab) and goes to the new build before anyone plays; and on
// the beta at /next/ (HOR-8106), whose page reloads by itself at rest, once per build: after a beta update the server
// refuses an older page's new runs and camp actions.
// Pure, so tests can read it; updates.ts runs it.

/**
 * The file the build writes beside the pages, as `{ "build": "20261021.3 ·09c0e861", "balance": "20261021.1",
 * "checks": "20261103.1" }`: its label, the latest balance release (HOR-3851), before which a tab's Terror runs no
 * longer count on the leaderboard, and the release from which they need its build to rank (HOR-5971).
 */
export const BUILD_FILE = 'build.json';
/** How often an open page asks. */
export const POLL_MS = 3 * 60_000;
/** Asks no more often than this, however often the menus open. */
export const MIN_GAP_MS = 20_000;
/** A page this young that finds itself old reloads by itself, if nothing has started yet. */
export const FRESH_MS = 30_000;

/** The build build.json names, or null for anything else (a 404's page, a half-written file). */
export function servedBuild(json: unknown): string | null {
  const build = (json as { build?: unknown } | null)?.build;
  return typeof build === 'string' && build.trim() ? build.trim() : null;
}

/** The latest balance release build.json names (20261027.1), or null. */
export function servedBalance(json: unknown): string | null {
  const balance = (json as { balance?: unknown } | null)?.balance;
  return typeof balance === 'string' && /^\d{8}\.\d+$/.test(balance) ? balance : null;
}

/** The release build.json names as the one Terror runs need to rank (HOR-5971, `checks`: 20261103.1), or null. */
export function servedChecks(json: unknown): string | null {
  const checks = (json as { checks?: unknown } | null)?.checks;
  return typeof checks === 'string' && /^\d{8}\.\d+$/.test(checks) ? checks : null;
}

/** A build id's order, from a label or an id: "20261027.1 ·e934673d" → [20261027, 1]; null for a dev build's. */
function order(build: string): [number, number] | null {
  const m = /^(\d{8})\.(\d+)/.exec(build.trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Whether a page built as `mine` is older than the balance release `balance` (HOR-3851): its Terror runs stop counting
 * on the leaderboard a little after that release went live (src/leaderboard/legit.ts terrorBuildFits).
 */
export function behindBalance(mine: string, balance: string | null): boolean {
  const a = order(mine);
  const b = balance ? order(balance) : null;
  return !!a && !!b && (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]));
}

/** Whether a page built as `mine` asks at all: not a dev build ("dev ·commit", an untagged commit's). */
export function asksForBuild(mine: string): boolean {
  return mine !== 'dev' && !mine.startsWith('dev ');
}

/**
 * Whether the site serves another build than this page's (`mine`, build.ts BUILD_ID). Another, not only a newer one: a
 * rollback (deploy/rollback.sh) puts an older build live, and a tab on the build it took down should go too. A dev
 * build never asks.
 */
export function isNewBuild(mine: string, served: string | null): boolean {
  return !!served && asksForBuild(mine) && served !== mine;
}

/**
 * Whether the page is at rest, where a reload loses nothing: the menus (but not the pause menu over a run), the
 * campfire, the camp between runs. By the body's classes (surface.ts, Game.ts).
 */
export function atRest(body: { contains(name: string): boolean }): boolean {
  if (body.contains('frontend-over-run')) return false;
  return body.contains('frontend-open') || body.contains('no-run') || body.contains('in-camp');
}

/**
 * What a check that found another build does: 'reload' at once on a page at rest that hasn't reloaded for this build
 * before (`tried`, so a server that keeps answering the same can't loop it) and has just opened, or is the beta's
 * (`beta`, HOR-8106: after an update its server refuses an older page's new runs, so the beta goes to the new build
 * by itself in the menus or the camp, never in a run or the pause menu over one); else 'offer' the line.
 */
export function onNewBuild({ uptime, rest, tried, beta = false }: { uptime: number; rest: boolean; tried: boolean; beta?: boolean }): 'reload' | 'offer' {
  return (uptime < FRESH_MS || beta) && rest && !tried ? 'reload' : 'offer';
}
