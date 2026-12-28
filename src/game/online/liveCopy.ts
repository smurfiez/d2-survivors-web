// The beta and live (HOR-8709, the owner, 27 Nov). On the beta (the Windows beta app and /next/), PLAY ONLINE's one
// sign-in is live's: email, Google or Discord against live's server with this client, then the beta server checks that
// session with live itself and signs in to the beta account keyed on the live one (`POST /v1/auth/live`,
// online/src/liveSignIn.ts: `enterWithLive`). The first time (a beta account that holds nothing, `fresh`) each mode's
// live save is copied over at once (`copyLiveSaves`). COPY MY LIVE SAVE copies again from the account's panel: the beta
// reads the live save read-only, as COPY TO OFFLINE does (`GET /v1/save/<mode>?copy=1`, HOR-8632 and HOR-8637), and
// hands it to the beta server as this beta account's save in that mode (`POST /v1/save/<mode>/beta-copy`, which only the
// beta server answers). Live is only read: nothing on it changes, and it needs no change of its own.
//
// Live serves no `dev` build, which every beta page is, so the client names the newest release the build knows
// (config.ts liveCopyBuild), and the one live says it serves where that's too old. Live's session is held in memory
// alone, one client a page (`liveClient`), so COPY MY LIVE SAVE needs no second sign-in while the page or app runs: the
// desktop beta app's main process holds the token (desktop/online.ts), a page at /next/ holds it itself (api.ts
// webTransport `memory`), never stored and with no cookie, so the live game's own session in that browser is untouched.
// Signing out of the beta drops it.
import { desktopTransport, OnlineClient, webTransport, type Answer, type OnlineAccount, type Transport } from './api.ts';
import { liveCopyApi, liveCopyBuild } from './config.ts';
import { hasProgress, type Save } from '../meta.ts';
import type { SaveMode } from '../saveMode.ts';

/** A release's build id, as live's MIN_BUILD names one. */
const RELEASE = /^\d{8}\.\d{1,4}$/;

/**
 * A transport to live carrying `build` (a release's id), made by `make`: where live answers 426 with the oldest build it
 * serves (`minBuild`, a newer release), it's made again with that one and the call asked once more, and every call after
 * carries it too.
 */
export function liveTransport(make: (build: string) => Transport, build = liveCopyBuild()): Transport {
  let name = build;
  let current = make(name);
  const again = async (run: (t: Transport) => ReturnType<Transport['call']>) => {
    const answer = await run(current);
    const min = (answer.body as { minBuild?: unknown }).minBuild;
    if (answer.status !== 426 || typeof min !== 'string' || !RELEASE.test(min) || min === name) return answer;
    name = min;
    current = make(name);
    return run(current);
  };
  const first = current;
  return {
    call: (method, path, body, keepalive) => again((t) => t.call(method, path, body, keepalive)),
    // One token whatever build: each transport made holds its own, so a sign-in's carries over once a 426 makes another.
    ...(first.held && { held: () => current.held?.() ?? null }),
    build: () => name,
    ...(first.signInWith && {
      signInWith: (provider, lang) => again((t) => t.signInWith!(provider, lang)),
      cancelSignIn: () => current.cancelSignIn?.(),
    }),
  };
}

/**
 * A client to live: the desktop app's way (its main process), or the website's with live's session in this page's
 * memory alone, one store for every transport a 426 makes (`held`).
 */
export function liveCopyClient(api = liveCopyApi()): OnlineClient {
  const memory = { token: null as string | null };
  return new OnlineClient(liveTransport((build) => desktopTransport(api, build) ?? webTransport(api, build, globalThis.location?.hostname ?? '', null, memory)));
}

/** The page's one client to live (`liveCopyClient`): its session in memory, for the sign-in and every copy after. */
let shared: OnlineClient | null = null;
export function liveClient(): OnlineClient {
  return (shared ??= liveCopyClient());
}

/**
 * The beta's one sign-in (HOR-8709): `live`'s session, signed in just now, handed to `beta`'s server, which checks it
 * with live and signs in to the beta account keyed on the live one. The website's page sends live's token itself; the
 * desktop app's main process puts it in (desktop/online.ts bodyToSend).
 */
export function enterWithLive(live: OnlineClient, beta: OnlineClient): Promise<Answer<{ account: OnlineAccount; created: boolean; fresh?: boolean }>> {
  return beta.liveSignIn(live.transport.held?.() ?? null, live.transport.build?.() ?? liveCopyBuild());
}

/** What the first entry's copy did, each mode: copied, nothing on live to copy, or failed (and why, the server's error). */
export interface LiveCopied {
  copied: SaveMode[];
  nothing: SaveMode[];
  failed: { mode: SaveMode; error: string }[];
}

/**
 * The first entry's copy (HOR-8709): each mode's live save read read-only and, where it holds progress, handed to the
 * beta server as this beta account's save there. A beta save that already holds progress (409 `beta_held`) is never
 * replaced here: COPY MY LIVE SAVE asks first.
 */
export async function copyLiveSaves(live: OnlineClient, beta: OnlineClient): Promise<LiveCopied> {
  const out: LiveCopied = { copied: [], nothing: [], failed: [] };
  for (const mode of ['softcore', 'hardcore'] as const) {
    const read = await live.load(mode, true);
    if (read.status !== 200 || !read.body.save) {
      out.failed.push({ mode, error: read.status === null ? 'unreachable' : (read.body.error ?? 'other') });
      continue;
    }
    let holds = false;
    try {
      holds = hasProgress(read.body.save as unknown as Save);
    } catch {
      holds = false;
    }
    if (!holds) {
      out.nothing.push(mode);
      continue;
    }
    const given = await beta.betaCopy(mode, read.body.save, false);
    if (given.status === 200) out.copied.push(mode);
    else if (given.status === 409 && given.body.error === 'beta_held') out.nothing.push(mode);
    else out.failed.push({ mode, error: given.status === null ? 'unreachable' : (given.body.error ?? 'other') });
  }
  return out;
}

/** The tab's word that a Google or Discord sign-in away from the page was live's: the beta's sign-in, or a copy's. */
const LIVE_RETURN = 'd2s:live-copy-signin';
/** Whose live sign-in it was: PLAY ONLINE's one sign-in, or COPY MY LIVE SAVE's (later, its session gone with a reload). */
export type LiveReturn = 'signin' | 'copy';

/** Before the page goes to Google or Discord for live: its way back is traded with live, then `kind`'s screen opens. */
export function markLiveReturn(kind: LiveReturn): boolean {
  try {
    sessionStorage.setItem(LIVE_RETURN, kind);
    return true;
  } catch {
    return false;
  }
}

/** Whose live sign-in this page came back from, or null: said once, the word taken. */
export function takeLiveReturn(): LiveReturn | null {
  try {
    const marked = sessionStorage.getItem(LIVE_RETURN);
    sessionStorage.removeItem(LIVE_RETURN);
    // '1': a page left by the build before, COPY MY LIVE SAVE's.
    return marked === 'signin' ? 'signin' : marked === 'copy' || marked === '1' ? 'copy' : null;
  } catch {
    return null;
  }
}
