// node tools/site/serve.ts [port] (HOR-8691): the plain website's local preview, dist-site/ (tools/site/build.ts) at
// http://127.0.0.1:<port>/ (5190 by default). Live's boards answer d2survivors.example's origin alone, so the leaderboard's
// calls (/v1/lb/...) and the download feeds (/download/...) are passed on to the live servers, read-only: GET alone.
// For looking at a build before the owner deploys it; never a server for players.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { ROOT } from '../wiki/load.ts';

const DIR = `${ROOT}dist-site`;
const port = Number(process.argv[2] ?? 5190);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const upstream = url.pathname.startsWith('/v1/lb/') ? `https://api.d2survivors.example${url.pathname}${url.search}` : url.pathname.startsWith('/download/') ? `https://d2survivors.example${url.pathname}` : null;
  if (upstream) {
    if (req.method !== 'GET' || (url.pathname.startsWith('/download/') && !url.pathname.endsWith('.yml'))) {
      res.writeHead(405).end();
      return;
    }
    const answer = await fetch(upstream).catch(() => null);
    res.writeHead(answer?.status ?? 502, { 'content-type': answer?.headers.get('content-type') ?? 'text/plain' });
    res.end(answer ? Buffer.from(await answer.arrayBuffer()) : 'upstream down');
    return;
  }
  let path = normalize(join(DIR, decodeURIComponent(url.pathname)));
  if (!path.startsWith(DIR)) return void res.writeHead(403).end();
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('404 Not Found');
  res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
  createReadStream(path).pipe(res);
}).listen(port, process.env.SITE_HOST ?? '127.0.0.1', () => console.log(`site preview: http://${process.env.SITE_HOST ?? '127.0.0.1'}:${port}/ (${DIR})`));
