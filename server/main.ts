// The report service (HOR-510): report.ts's handler behind node:http, on 127.0.0.1 only, for Caddy's
// `handle /api/report` to proxy to (deploy/report.md). Run it with Node 22.18 or later, which strips the types itself:
//   GITHUB_REPORT_TOKEN=… node server/main.ts
// It reads the token from the environment and nowhere else (systemd's EnvironmentFile on the VPS), and logs one line per
// report without the token, the address or what the player wrote.
import { createServer, type IncomingMessage } from 'node:http';
import { readConfig, reportHandler } from './report.ts';

const PORT = Number(process.env.REPORT_PORT ?? 8787);
const HOST = '127.0.0.1';

let config;
try {
  config = readConfig(process.env);
} catch (error) {
  // Our own message (which variable), never a value.
  console.error(`report: ${(error as Error).message}`);
  process.exit(1);
}

const handle = reportHandler(config, { fetch, now: () => Date.now(), log: (line) => console.log(line) });

/**
 * The client's address, only ever hashed for the rate limit. Behind Cloudflare (since 18 Oct) Caddy's X-Forwarded-For
 * ends with a Cloudflare edge, shared by many players, so Cloudflare's CF-Connecting-IP comes first. A request sent to
 * the server's IP directly can forge it, which only buys that sender a fresh per-address count; once Authenticated
 * Origin Pulls is on for the site (HOR-9409, deploy/site-aop.sh, off until then) none reaches here past Cloudflare.
 * Without it: X-Forwarded-For's last entry, which Caddy itself wrote, when the request came from loopback
 * (Caddy); the socket's otherwise.
 */
function address(request: IncomingMessage) {
  const peer = request.socket.remoteAddress ?? '';
  const forwarded = request.headers['x-forwarded-for'];
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const cloudflare = request.headers['cf-connecting-ip'];
  if (loopback && typeof cloudflare === 'string' && cloudflare.trim()) return cloudflare.trim();
  if (loopback && typeof forwarded === 'string') return forwarded.split(',').at(-1)!.trim();
  return peer;
}

const header = (request: IncomingMessage, name: string) => {
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
};

const server = createServer(async (request, response) => {
  try {
    const result = await handle({
      method: request.method ?? '',
      path: (request.url ?? '').split('?')[0],
      address: address(request),
      headers: {
        contentType: header(request, 'content-type'),
        contentLength: header(request, 'content-length'),
        origin: header(request, 'origin'),
        fetchSite: header(request, 'sec-fetch-site'),
      },
      body: request,
    });
    // A refusal may leave the body unread: the connection ends with the answer, which Node sends whole first.
    response.writeHead(result.status, request.complete ? result.headers : { ...result.headers, Connection: 'close' });
    response.end(result.body);
  } catch (error) {
    console.error(`report: ${(error as Error).name}`);
    if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end('{"error":"internal"}');
  }
});
// A slow client gets 10 seconds for its headers and 20 for its body; small headers only.
server.headersTimeout = 10_000;
server.requestTimeout = 20_000;
server.maxHeadersCount = 50;
server.listen(PORT, HOST, () => console.log(`report: listening on ${HOST}:${PORT}`));
