/**
 * The site as Caddy serves it (deploy/Caddyfile.d2survivors), for the perf report (HOR-196): HTTP/2 over TLS (a
 * throwaway self-signed certificate Chrome is told to trust by its key), the built game from `dist`, /d2/ from
 * public/d2 (the build leaves it out: copying 650 MB a run is slow) and what the build writes there itself (dist/d2:
 * files.json, the recolours), the Caddyfile's own Cache-Control lines, file_server's validators and 304s, and zstd
 * for the types Caddy's `encode` compresses. Bytes on the wire then match the server's, and every one is logged,
 * Pixi's worker fetches included.
 *
 * `shape` slows the whole site down to a network's speed: each response waits a round trip, then its body shares one
 * pipe of `bytesPerSecond` with every other. Done here rather than by DevTools, whose page-level throttle misses the
 * requests Pixi's loader makes from its web workers.
 */
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createSecureServer, type Http2SecureServer, type ServerHttp2Stream } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { constants, zstdCompressSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
};

/** What Caddy's encode compresses by default (its content-type list), at its default minimum of 512 bytes. */
const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml|font\/(ttf|otf))/;

/** One `header <matcher> Cache-Control "<value>"` line of the Caddyfile, a path's or a named matcher's. */
interface CacheRule {
  path: RegExp;
  /** The query parameter the request must carry (true) or lack (false), when the matcher names one. */
  query?: { name: string; present: boolean };
  value: string;
}

/**
 * The Cache-Control rules in `caddyfile`, in order: a path (glob) or a named matcher of `path` (one glob or more) and
 * `query name=*` (or `not query`) lines, as a block or on the matcher's own line.
 */
export function cacheRules(caddyfile: string): CacheRule[] {
  const glob = (patterns: string) =>
    new RegExp(`^(${patterns.trim().split(/\s+/).map((p) => p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')).join('|')})$`);
  const matchers = new Map<string, Omit<CacheRule, 'value'>>();
  for (const [, name, body] of caddyfile.matchAll(/@(\w+)\s*\{([^}]*)\}/g)) {
    const query = /^\s*(not\s+)?query\s+(\w+)=\*/m.exec(body);
    matchers.set(name, { path: glob(/^\s*path\s+(.+)$/m.exec(body)?.[1] ?? '*'), query: query ? { name: query[2], present: !query[1] } : undefined });
  }
  for (const [, name, paths] of caddyfile.matchAll(/^\s*@(\w+)\s+path\s+([^{\n]+)$/gm)) matchers.set(name, { path: glob(paths) });
  const rules: CacheRule[] = [];
  for (const [, matcher, value] of caddyfile.matchAll(/^\s*header\s+(\S+)\s+Cache-Control\s+"([^"]+)"/gm)) {
    const named = matcher.startsWith('@') ? matchers.get(matcher.slice(1)) : { path: glob(matcher) };
    if (named) rules.push({ ...named, value });
  }
  return rules;
}

function cacheControl(rules: CacheRule[], url: URL) {
  let value: string | undefined;
  for (const rule of rules) {
    if (!rule.path.test(url.pathname)) continue;
    if (rule.query && url.searchParams.has(rule.query.name) !== rule.query.present) continue;
    // Caddy's header directive sets the field as each matching line runs: the last one wins.
    value = rule.value;
  }
  return value;
}

/** One response the site sent. */
export interface Served {
  /** ms on the server's clock (performance.now()) the request came in. */
  at: number;
  path: string;
  status: number;
  /** Body bytes sent (compressed, when it was). */
  bytes: number;
  /** Sent in full, or given up on. */
  done: boolean;
}

/** A network to slow the site to: a round trip a response waits, and the download speed all of them share. */
export interface Shape {
  latencyMs: number;
  bytesPerSecond: number;
}

/** DevTools' "Fast 4G": 165 ms round trips, 9 Mbit/s down (at its 90% efficiency). */
export const FAST_4G: Shape = { latencyMs: 165, bytesPerSecond: (9e6 / 8) * 0.9 };

export interface Site {
  url: string;
  /** The game's page, play/ under url (HOR-730: the landing has the root). */
  game: string;
  /** Every response so far. */
  log: Served[];
  /** The network the site is slowed to, or null for loopback speed. */
  shape: Shape | null;
  /** Chrome flags that trust this site's certificate. */
  chromeArgs: string[];
  close(): Promise<void>;
}

/** A self-signed certificate for 127.0.0.1, and its key's SPKI hash for --ignore-certificate-errors-spki-list. */
function certificate() {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-perf-cert-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'), '-days', '2', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
    const cert = readFileSync(join(dir, 'cert.pem'));
    const spki = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
    return { cert, key: readFileSync(join(dir, 'key.pem')), spki: createHash('sha256').update(spki).digest('base64') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Serves `dist` with /d2/ from `d2` on `port`, under the Cache-Control lines of `caddyfile`. */
export function serveSite({ dist, d2, port, caddyfile }: { dist: string; d2: string; port: number; caddyfile: string }): Promise<Site> {
  const rules = cacheRules(readFileSync(caddyfile, 'utf8'));
  const { cert, key, spki } = certificate();
  const log: Served[] = [];
  // Compressed bodies by file: a run asks for the same JSON more than once.
  const encoded = new Map<string, Buffer>();
  // When the shared pipe is next free (performance.now() ms).
  let pipeFree = 0;
  const site: Site = {
    url: `https://127.0.0.1:${port}/`,
    game: `https://127.0.0.1:${port}/play/`,
    log,
    shape: null,
    chromeArgs: [`--ignore-certificate-errors-spki-list=${spki}`],
    close: () => new Promise<void>((done) => server.close(() => done())),
  };

  async function send(stream: ServerHttp2Stream, status: number, headers: Record<string, string>, body: Buffer | null, entry: Served) {
    const shape = site.shape;
    if (shape) await sleep(shape.latencyMs);
    if (stream.destroyed) return;
    stream.respond({ ':status': status, ...headers });
    if (!body) {
      stream.end();
      return;
    }
    const CHUNK = 16384;
    for (let at = 0; at < body.length; at += CHUNK) {
      const part = body.subarray(at, at + CHUNK);
      if (shape) {
        const now = performance.now();
        pipeFree = Math.max(pipeFree, now) + (part.length / shape.bytesPerSecond) * 1000;
        if (pipeFree - now > 1) await sleep(pipeFree - now);
      }
      if (stream.destroyed) return;
      if (!stream.write(part)) await new Promise((resolve) => stream.once('drain', resolve));
      entry.bytes += part.length;
    }
    stream.end();
  }

  const server: Http2SecureServer = createSecureServer({ cert, key });
  server.on('stream', (stream, requestHeaders) => {
    stream.on('error', () => {});
    const url = new URL(String(requestHeaders[':path'] ?? '/'), 'https://localhost');
    let path = decodeURIComponent(url.pathname);
    if (path.endsWith('/')) path += 'index.html';
    const entry: Served = { at: performance.now(), path: url.pathname + url.search, status: 404, bytes: 0, done: false };
    log.push(entry);
    stream.on('close', () => (entry.done = true));
    const inD2 = path.startsWith('/d2/');
    let file = join(inD2 ? d2 : dist, normalize(inD2 ? path.slice(4) : path.slice(1)));
    // What the build writes under d2/ itself (files.json, the recolours: vite.config.ts) is in dist's d2/.
    if (inD2 && !existsSync(file)) file = join(dist, normalize(path.slice(1)));
    let stat;
    try {
      stat = statSync(file);
      if (!stat.isFile()) throw new Error('not a file');
    } catch {
      void send(stream, 404, {}, null, entry);
      return;
    }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
    // file_server's validators: an ETag of the modification time and size, and Last-Modified.
    const etag = `"${Math.floor(stat.mtimeMs).toString(36)}${stat.size.toString(36)}"`;
    const headers: Record<string, string> = { 'content-type': type, etag, 'last-modified': stat.mtime.toUTCString(), vary: 'Accept-Encoding' };
    const cache = cacheControl(rules, url);
    if (cache) headers['cache-control'] = cache;
    if (requestHeaders['if-none-match'] === etag) {
      entry.status = 304;
      void send(stream, 304, headers, null, entry);
      return;
    }
    let body: Buffer = readFileSync(file);
    if (COMPRESSIBLE.test(type) && body.length >= 512 && String(requestHeaders['accept-encoding'] ?? '').includes('zstd')) {
      let packed = encoded.get(file + etag);
      if (!packed) {
        packed = zstdCompressSync(body, { params: { [constants.ZSTD_c_compressionLevel]: 3 } });
        encoded.set(file + etag, packed);
      }
      body = packed;
      headers['content-encoding'] = 'zstd';
    }
    headers['content-length'] = String(body.length);
    entry.status = 200;
    void send(stream, 200, headers, requestHeaders[':method'] === 'HEAD' ? null : body, entry);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(site)));
}
