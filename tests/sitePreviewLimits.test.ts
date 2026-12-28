// The run previews' limits (HOR-9409, server/sitePreview.ts): each address PER_ADDRESS a minute, the boards asked at
// most LOOKUPS_A_MINUTE a minute in all, a kept run asked again of no one; the address trusted from Caddy alone.
import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addressOf, LOOKUPS_A_MINUTE, PER_ADDRESS, previewHandler } from '../server/sitePreview.ts';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `r${String(i).padStart(16, '0').replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)])}`);

let servers: Server[] = [];
afterEach(() => {
  for (const s of servers) s.close();
  servers = [];
});

/** The handler on a local port, with the boards stood in for and its clock set by the test. */
async function serve() {
  let now = Date.UTC(2026, 11, 14, 12, 0, 0);
  const asked: string[] = [];
  const handler = previewHandler({
    now: () => now,
    api: 'https://boards.test/v1/lb',
    fetch: (async (url: string) => {
      asked.push(String(url));
      return new Response('null', { status: 404 });
    }) as unknown as typeof fetch,
  });
  const server = createServer((req, res) => void handler(req, res));
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = (server.address() as AddressInfo).port;
  const get = (id: string, ip = '198.51.100.1') => fetch(`http://127.0.0.1:${port}/run/${id}`, { headers: { 'cf-connecting-ip': ip } });
  return { get, asked, advance: (ms: number) => void (now += ms) };
}

describe('the run previews (HOR-9409)', () => {
  it('answer an address PER_ADDRESS a minute, then 429 with Retry-After, asking the boards nothing more', async () => {
    const s = await serve();
    for (const id of ids(PER_ADDRESS)) expect((await s.get(id)).status).toBe(200);
    const over = await s.get(ids(PER_ADDRESS + 1).at(-1)!);
    expect(over.status).toBe(429);
    expect(over.headers.get('retry-after')).toBe('60');
    expect(s.asked).toHaveLength(PER_ADDRESS);
    // Another address, and the next minute, as ever.
    expect((await s.get(ids(1)[0], '198.51.100.2')).status).toBe(200);
    s.advance(60_000);
    expect((await s.get(ids(PER_ADDRESS + 1).at(-1)!)).status).toBe(200);
  });

  it('ask the boards at most LOOKUPS_A_MINUTE a minute in all, then 503; a kept run still answers', async () => {
    const s = await serve();
    const all = ids(LOOKUPS_A_MINUTE + 1);
    for (let i = 0; i < LOOKUPS_A_MINUTE; i++) expect((await s.get(all[i], `203.0.113.${Math.floor(i / PER_ADDRESS)}`)).status).toBe(200);
    const busy = await s.get(all.at(-1)!, '203.0.113.200');
    expect(busy.status).toBe(503);
    expect(s.asked).toHaveLength(LOOKUPS_A_MINUTE);
    expect((await s.get(all[0], '203.0.113.201')).status).toBe(200);
    expect(s.asked).toHaveLength(LOOKUPS_A_MINUTE);
  });

  it("trusts CF-Connecting-IP and X-Forwarded-For only from loopback (Caddy); the socket's otherwise", () => {
    const req = (peer: string, headers: Record<string, string>) => ({ socket: { remoteAddress: peer }, headers }) as never;
    expect(addressOf(req('127.0.0.1', { 'cf-connecting-ip': '198.51.100.9' }))).toBe('198.51.100.9');
    expect(addressOf(req('127.0.0.1', { 'x-forwarded-for': '1.1.1.1, 198.51.100.8' }))).toBe('198.51.100.8');
    expect(addressOf(req('192.0.2.5', { 'cf-connecting-ip': '198.51.100.9' }))).toBe('192.0.2.5');
  });

  it('still starts as its own process (node server/sitePreview.ts), and a test importing it starts nothing', async () => {
    const child = spawn(process.execPath, [join('server', 'sitePreview.ts')], { cwd: join(import.meta.dirname, '..'), env: { ...process.env, SITE_PREVIEW_PORT: '0' } });
    const said = await new Promise<string>((done) => {
      let out = '';
      child.stdout.on('data', (b) => {
        out += String(b);
        if (out.includes('listening')) done(out);
      });
      setTimeout(() => done(out), 8000);
    });
    child.kill();
    expect(said).toMatch(/site-preview: listening on 127\.0\.0\.1:0/);
  }, 15_000);
});
