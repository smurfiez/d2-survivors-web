// The website's run previews (HOR-8691, deploy/site.md "Run links"): GET /run/<id>[?hc=1] answers the page a chat app
// reads for a pasted run link (src/site/preview.ts), from live's public run record, and sends a person on to the run on
// the leaderboard. On 127.0.0.1 only, behind Caddy's `handle /run/*`. No secret, no write, no address kept; live's
// answers kept five minutes so a link pasted in a busy channel asks the boards once. Run with Node 22.18 or later:
//   node server/sitePreview.ts
//
// What a call costs (HOR-9409, read from this file): a run id it hasn't kept is one GET to live's boards, from this
// box's one address, which the boards limit like any network's (600 a minute, online/src/boards.ts). Ids made up by the
// thousand would spend live's reads and use up that minute's allowance, so real links pasted meanwhile would preview
// nothing. So: each address (CF-Connecting-IP from Caddy, hashed under a salt made at start, never kept) asks at most
// PER_ADDRESS a minute, and the boards are asked at most LOOKUPS_A_MINUTE times a minute in all; past either, 429 or
// 503 with Retry-After, and nothing asked of the boards.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StoredRun } from '../src/leaderboard/api.ts';
import { previewPage, RUN_ID } from '../src/site/preview.ts';

const KEEP_MS = 5 * 60_000;
const KEEP_MOST = 2000;
/** Previews one address may ask a minute: a busy channel's pastes come from the chat app's few fetchers, each kept. */
export const PER_ADDRESS = 30;
/** Run lookups on live's boards a minute, all addresses together: a fifth of the box's 600 there. */
export const LOOKUPS_A_MINUTE = 120;
const MINUTE = 60_000;

export interface PreviewDeps {
  fetch: typeof fetch;
  now: () => number;
  api: string;
}

/** A minute's counts by key, forgotten as the minute passes. */
class MinuteCounts {
  private minute = -1;
  private counts = new Map<string, number>();
  take(key: string, most: number, now: number): boolean {
    const m = Math.floor(now / MINUTE);
    if (m !== this.minute) {
      this.minute = m;
      this.counts.clear();
    }
    const n = (this.counts.get(key) ?? 0) + 1;
    if (n > most) return false;
    this.counts.set(key, n);
    return true;
  }
}

/** The caller's address as Caddy passed it (CF-Connecting-IP, then X-Forwarded-For's last) from loopback; the socket's otherwise. */
export function addressOf(request: Pick<IncomingMessage, 'socket' | 'headers'>): string {
  const peer = request.socket.remoteAddress ?? '';
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const cloudflare = request.headers['cf-connecting-ip'];
  const forwarded = request.headers['x-forwarded-for'];
  if (loopback && typeof cloudflare === 'string' && cloudflare.trim()) return cloudflare.trim();
  if (loopback && typeof forwarded === 'string') return forwarded.split(',').at(-1)!.trim();
  return peer;
}

/** The previews' handler: what the service answers, with its own keep and limits. */
export function previewHandler(deps: PreviewDeps) {
  const kept = new Map<string, { at: number; run: StoredRun | null }>();
  const perAddress = new MinuteCounts();
  const lookups = new MinuteCounts();
  const salt = randomBytes(16);
  const hashed = (address: string) => createHash('sha256').update(salt).update(address).digest('hex');

  /** The run, kept or asked of the boards; 'busy' where the minute's lookups are spent. */
  async function runOf(id: string): Promise<StoredRun | null | 'busy'> {
    const hit = kept.get(id);
    if (hit && deps.now() - hit.at < KEEP_MS) return hit.run;
    if (!lookups.take('all', LOOKUPS_A_MINUTE, deps.now())) return 'busy';
    let run: StoredRun | null = null;
    try {
      const answer = await deps.fetch(`${deps.api}/runs/${encodeURIComponent(id)}`, { headers: { 'User-Agent': 'd2survivors-site-preview' }, signal: AbortSignal.timeout(4000) });
      run = answer.ok ? ((await answer.json()) as StoredRun) : null;
    } catch {
      run = null;
    }
    if (kept.size >= KEEP_MOST) kept.delete(kept.keys().next().value!);
    kept.set(id, { at: deps.now(), run });
    return run;
  }

  const plain = (response: ServerResponse, status: number, text: string, headers: Record<string, string> = {}) => {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
    response.end(text);
  };

  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const id = /^\/run\/([^/]+)$/.exec(url.pathname)?.[1];
      if (request.method !== 'GET' || !id || !RUN_ID.test(id)) return plain(response, 404, '404 Not Found');
      if (!perAddress.take(hashed(addressOf(request)), PER_ADDRESS, deps.now())) return plain(response, 429, 'Too many previews; try again in a minute.', { 'Retry-After': '60' });
      const run = await runOf(id);
      if (run === 'busy') return plain(response, 503, 'Previews are busy; try again in a minute.', { 'Retry-After': '60' });
      const html = previewPage(id, run, url.searchParams.get('hc') === '1');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
      response.end(html);
    } catch (error) {
      console.error(`site-preview: ${(error as Error).name}`);
      if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('500');
    }
  };
}

/** Whether this file is the process's own (node server/sitePreview.ts), through any link to it, not one a test imports. */
const isMain = () => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isMain()) {
  const PORT = Number(process.env.SITE_PREVIEW_PORT ?? 8792);
  const HOST = '127.0.0.1';
  const server = createServer(previewHandler({ fetch, now: () => Date.now(), api: process.env.SITE_PREVIEW_API ?? 'https://api.d2survivors.example/v1/lb' }));
  server.headersTimeout = 10_000;
  server.requestTimeout = 10_000;
  server.maxHeadersCount = 50;
  server.listen(PORT, HOST, () => console.log(`site-preview: listening on ${HOST}:${PORT}`));
}
