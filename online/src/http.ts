// The API's plumbing (HOR-7087): one shape for every error, JSON bodies read under a cap, the game's build on every
// call, and CORS for the website.

import { compareBuilds } from './builds.ts';
import type { Env } from './env.ts';

/** The most a request's body may hold: sign-in's calls are a few short fields. */
export const BODY_MOST = 4096;
/** The most a batch of save actions may hold (account.ts ACTIONS_MOST of them; the LOOT FILTER's is the longest). */
export const ACTIONS_BODY_MOST = 65_536;
/**
 * The most the beta's COPY MY LIVE SAVE may hold (HOR-8709, index.ts `/beta-copy`): a whole save, as live sent it. COPY
 * TO OFFLINE keeps one of up to 1,500,000 characters on a device (src/game/online/keptCopy.ts KEPT_MOST_CHARS).
 */
export const BETA_COPY_BODY_MOST = 2 * 1024 * 1024;
/**
 * The most a sim pack the beta's game sends may hold (HOR-8709, online/src/beta.ts): gzipped, as bundle.ts makes it. A
 * real one (27 Nov, a classic 1.14d extraction): 2.4 MB, 27.7 MB unzipped.
 */
export const BETA_PACK_BODY_MOST = 6 * 1024 * 1024;

/**
 * An error as the API answers it: `{ "error": code, "message": sentence, ...extra }` with its status, and a
 * Retry-After header when `retryAfter` (seconds) is set.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function json(status: number, body: unknown, headers: HeadersInit = {}): Response {
  const out = new Headers(headers);
  out.set('content-type', 'application/json; charset=utf-8');
  out.set('cache-control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: out });
}

export function errorResponse(error: ApiError): Response {
  const headers: Record<string, string> = {};
  if (typeof error.extra.retryAfter === 'number') headers['retry-after'] = String(error.extra.retryAfter);
  return json(error.status, { error: error.code, message: error.message, ...error.extra }, headers);
}

const tooLarge = (most: number) => new ApiError(413, 'too_large', `This call's body holds ${most} bytes at most.`);
/**
 * A body cut off on its way in (HOR-8536): the caller, or Cloudflare's connection to the box, gone mid-upload
 * ("Network connection lost"). Nginx's 499, client closed: nobody reads the answer, the page tries again, and the error
 * rate's alert (opsCheck.ts countAnswer) counts it as an answer, not a server error.
 */
const clientClosed = () => new ApiError(499, 'client_closed', 'The request was cut off before its body arrived.');

/** The request's body, refused past `most` bytes (its Content-Length first, then as it comes). */
export async function readBytes(request: Request, most: number): Promise<Uint8Array> {
  if (Number(request.headers.get('content-length') ?? 0) > most) throw tooLarge(most);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    let part: ReadableStreamReadResult<Uint8Array>;
    try {
      part = await reader.read();
    } catch {
      throw clientClosed();
    }
    const { done, value } = part;
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel();
      throw tooLarge(most);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

/** The request's JSON object, refused past `most` bytes, when it isn't JSON, or when it isn't an object. */
export async function readJson(request: Request, most = BODY_MOST): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
    throw new ApiError(415, 'unsupported_media_type', 'Send JSON, with content-type: application/json.');
  }
  const bytes = await readBytes(request, most);
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiError(400, 'bad_json', "The body isn't valid JSON.");
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'bad_json', 'The body is a JSON object.');
  return body as Record<string, unknown>;
}

/** A build as the game names it: tools/build-id.ts's day and count (20261107.2), or "dev". */
const BUILD = /^(?:(\d{8})\.(\d{1,4})|dev)$/;

export { compareBuilds };

/** An old build's refusal: 426 `build_old`, with the oldest build served (and the beta's page minimum's commit, where that's why). */
export const buildOld = (env: Env, minPage?: string) => new ApiError(426, 'build_old', 'A newer build of the game is out. Reload it to play online.', { minBuild: env.MIN_BUILD || null, ...(minPage && { minPage }) });

/** A beta page's commit and that commit's time in unix seconds, as X-D2S-Page says them: `<commit>@<seconds>`. */
const PAGE = /^([0-9a-f]{7,40})@(\d{9,11})$/;

/**
 * What a beta page says of itself beside its build (X-D2S-Page, HOR-8106; src/game/online/config.ts onlinePage): its
 * commit and the commit's time. Null where it says none or nothing readable: every other page (a release's, a dev
 * build's, a tool's), and a beta page from before HOR-8106, which no page minimum counts as old.
 */
export function readPage(request: Request): { commit: string; at: number } | null {
  const m = PAGE.exec(request.headers.get('x-d2s-page') ?? '');
  return m ? { commit: m[1], at: Number(m[2]) } : null;
}

/**
 * Whether a beta page is older than the page minimum (shut.ts PageMin): built from a commit before the one /next/
 * serves. The served page's own commit is never old, nor any newer, so the update's own clears (gates 5 and 5b, played
 * before the minimum moves) and a rollback's page pass.
 */
export function pageOld(page: { at: number } | null, min: { at: number } | null | undefined): boolean {
  return !!page && !!min && page.at < min.at;
}

/**
 * The game's build the call carries (X-D2S-Build), refused when missing or malformed, and a dev build where none may
 * call; `old` where it's older than MIN_BUILD, which the caller refuses (buildOld) unless the call is an open run's own
 * (index.ts: a run finishes on the build it started on, the owner's decision 10).
 */
export function readBuild(request: Request, env: Env): { build: string; old: boolean } {
  const build = request.headers.get('x-d2s-build');
  if (!build) throw new ApiError(400, 'build_missing', "Every call carries the game's build, in X-D2S-Build.");
  if (!BUILD.test(build)) throw new ApiError(400, 'build_invalid', `"${build.slice(0, 40)}" isn't a build.`);
  if (build === 'dev') {
    if (env.ALLOW_DEV_BUILD !== '1') throw new ApiError(426, 'build_old', 'A dev build cannot play online here. Reload the game.', { minBuild: env.MIN_BUILD || null });
    return { build, old: false };
  }
  return { build, old: !!env.MIN_BUILD && compareBuilds(build, env.MIN_BUILD) < 0 };
}

/** The game's build the call carries, refused when missing, malformed or older than MIN_BUILD. */
export function checkBuild(request: Request, env: Env): string {
  const { build, old } = readBuild(request, env);
  if (old) throw buildOld(env);
  return build;
}

/** The request's Origin when it's one of ALLOWED_ORIGINS, else null. */
export function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  return env.ALLOWED_ORIGINS.split(',').some((allowed) => allowed.trim() === origin) ? origin : null;
}

/** The response with CORS headers for an allowed origin: credentials allowed, so the cookie goes with the call. */
export function withCors(response: Response, origin: string | null): Response {
  if (!origin) return response;
  const out = new Response(response.body, response);
  out.headers.set('access-control-allow-origin', origin);
  out.headers.set('access-control-allow-credentials', 'true');
  out.headers.set('access-control-expose-headers', 'retry-after');
  out.headers.append('vary', 'Origin');
  return out;
}

/** A preflight's answer: allowed for the website's origins, refused for any other. */
export function preflight(origin: string | null): Response {
  if (!origin) return errorResponse(new ApiError(403, 'forbidden_origin', "This origin can't call the API from a browser."));
  return withCors(
    new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-methods': 'GET, POST, DELETE',
        'access-control-allow-headers': 'content-type, authorization, x-d2s-build, x-d2s-page',
        'access-control-max-age': '86400',
      },
    }),
    origin,
  );
}
