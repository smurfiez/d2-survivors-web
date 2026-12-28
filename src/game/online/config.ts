// Where PLAY ONLINE's server is, and whether this build may use it (HOR-7088, docs/reference/online.md). A dev build and
// the preview at /next/ use staging (api-staging.d2survivors.example); a live build uses nothing until the owner says online
// opens: the release's switch, opening.ts ONLINE_OPEN (HOR-7540), turns live's server on. VITE_ONLINE=1 does the same
// for one build alone, a rehearsal's, which deploy/deploy.sh refuses for a release. While a build has none, the main
// menu is as it was, PLAY alone. A dev build may point at wrangler dev with VITE_ONLINE_API.
import { BUILD_ID, COMMIT_AT, runtimeBuildId } from '../build.ts';
import { ONLINE_OPEN } from './opening.ts';

export const STAGING_API = 'https://api-staging.d2survivors.example';
export const LIVE_API = 'https://api.d2survivors.example';

interface BuildEnv {
  DEV?: boolean;
  MODE?: string;
  VITE_PREVIEW?: string;
  VITE_ONLINE?: string;
  VITE_ONLINE_API?: string;
  /** '1': the Windows beta app's page (HOR-8709, desktop/build.ts --beta): it plays the beta's server, as /next/ does. */
  VITE_BETA_APP?: string;
  /** A dev build's stand-in for live's server, for COPY MY LIVE SAVE (HOR-8709): a second local server. */
  VITE_LIVE_API?: string;
}

/** The fork's runtime API base (`window.__d2ApiBase`), trimmed and without a trailing slash; null where unset or blank. */
function runtimeApiBase(): string | null {
  const value = (globalThis as { __d2ApiBase?: unknown }).__d2ApiBase;
  if (typeof value !== 'string') return null;
  const base = value.trim().replace(/\/+$/, '');
  return base || null;
}

/** The server this build plays online with, or null: online is off in it. `open`: the release's switch. */
export function onlineApi(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv, open: boolean = ONLINE_OPEN): string | null {
  // The fork's --api-base runtime config overrides live/staging on any page it is injected into.
  const runtime = runtimeApiBase();
  if (runtime) return runtime;
  if (env.DEV && env.MODE === 'warlock') return null;
  if (env.DEV) return env.VITE_ONLINE_API || STAGING_API;
  // The beta app (HOR-8709) plays the beta's server; a local one where its build names one (deploy/beta-app.md, the
  // app's own D2S_ONLINE_URL letting it through).
  if (env.VITE_BETA_APP === '1') return env.VITE_ONLINE_API || STAGING_API;
  if (env.VITE_PREVIEW) return STAGING_API;
  return open || env.VITE_ONLINE === '1' ? LIVE_API : null;
}

/** The build every call carries (X-D2S-Build): a release's id (20261107.2) with any fork suffix normalized to its base
 *  simulation build, else "dev". Replay kits and server verification key on the base build (20261224.1). */
export function onlineBuild(id: string = runtimeBuildId() ?? BUILD_ID): string {
  const first = id.split(/\s/)[0];
  const match = /^(\d{8}\.\d{1,4})(?:-fork\.\d+)?$/.exec(first);
  return match ? match[1] : 'dev';
}

/** Whether this is the beta's page at /next/ (a preview on staging's server; never a dev build's or a release's). */
export function betaPage(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv): boolean {
  return !env.DEV && !!env.VITE_PREVIEW;
}

/** Whether this is the Windows beta app's page (HOR-8709: desktop/build.ts --beta, its own app beside the live one). */
export function betaApp(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv): boolean {
  return !env.DEV && env.VITE_BETA_APP === '1';
}

/**
 * Where COPY MY LIVE SAVE is offered (HOR-8709): the beta, at /next/ and in the beta app, whose online saves are the beta
 * server's; and a dev build that names a stand-in for live (VITE_LIVE_API). Never a release, which is live itself.
 */
export function liveCopyHere(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv): boolean {
  return betaPage(env) || betaApp(env) || (!!env.DEV && !!env.VITE_LIVE_API);
}

/** The server COPY MY LIVE SAVE reads the live save from: live's, or a dev build's stand-in. */
export function liveCopyApi(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv): string {
  return (env.DEV && env.VITE_LIVE_API) || LIVE_API;
}

// The newest release in the build's changelog (public/changelog.json's first entry), stamped in by vite.config.ts;
// undefined where a loader defines none.
declare const __LIVE_RELEASE__: string | undefined;

/**
 * The build COPY MY LIVE SAVE's calls to live carry (HOR-8709): live serves no `dev` build (ALLOW_DEV_BUILD 0), and a
 * beta page is one, so its reads of live name the newest release it knows of, the one batch/next was cut after. Live's
 * MIN_BUILD may be past it one day: then live's own answer names the oldest it serves (426 `minBuild`), and the copy's
 * client asks again with that (liveCopy.ts). The read is the player's own save, read-only (`?copy=1`).
 */
export function liveCopyBuild(release: string | undefined = typeof __LIVE_RELEASE__ === 'string' ? __LIVE_RELEASE__ : undefined): string {
  return release && /^\d{8}\.\d{1,4}$/.test(release) ? release : FALLBACK_RELEASE;
}
/** A release live served when COPY MY LIVE SAVE was made: where the build knows of none (a test's loader). */
export const FALLBACK_RELEASE = '20261125.1';

/**
 * Whether a beta page sends X-D2S-Page (HOR-8106): off in the update that ships the Worker accepting it, on in the
 * update after. A browser sends a header only where the server's CORS preflight allows it, and today's Worker doesn't:
 * were the first update carrying both rolled back, its Worker before would refuse the preflight, and every call from a
 * page left on the new build would fail, a run's batches too. So step 1 ships the Worker (it allows x-d2s-page, keeps
 * the page minimum, and the update raises it) with this off, and the at-rest reload alone moves old pages; step 2 turns
 * this on once every Worker a rollback could put back allows it (deploy/beta-update.md, "Pages left on the old build").
 */
export const SEND_PAGE_HEADER = false;

/**
 * What a beta page says of itself beside its build (X-D2S-Page, HOR-8106): its commit and the commit's time,
 * `<commit>@<unix seconds>`. Every beta page calls as "dev", which the server's MIN_BUILD never orders, so the beta update
 * raises a page minimum to the commit it publishes and the server refuses an older page as an old build (426
 * `build_old`: A NEW BUILD IS OUT, RELOAD), but for its open run's batches, tail, end and own save actions (online/src/shut.ts PageMin).
 * Null for every other page, a beta page built with uncommitted changes or no commit time, and every page while `send`
 * (SEND_PAGE_HEADER) is off.
 */
export function onlinePage(env: BuildEnv = (import.meta.env ?? {}) as BuildEnv, id: string = runtimeBuildId() ?? BUILD_ID, at: number = COMMIT_AT, send: boolean = SEND_PAGE_HEADER): string | null {
  const commit = /·([0-9a-f]{7,40})$/.exec(id.trim())?.[1];
  return send && betaPage(env) && commit && at > 0 ? `${commit}@${at}` : null;
}
