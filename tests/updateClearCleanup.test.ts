// The beta update's honest clear leaves nothing behind (HOR-7849, 13 Nov's red team): every call has a timeout and the
// safe ones are tried again (tools/replay/net.ts), and the clear's account is deleted on every way out past its sign-in,
// and deleted and signed into again where a clear before it left a save. A run such a clear left unproven made the next
// update's clear wait on its chain. The page is stood in for: each path here ends before a run would start.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Loader } from '../tools/harness/headless/boot.ts';
import { call, retried } from '../tools/replay/net.ts';
import { updateClear } from '../tools/replay/updateClear.ts';

beforeAll(() => {
  process.env.D2S_NET_GAP_MS = '5';
});

let server: Server | null = null;
afterEach(() => void server?.close());

async function serve(handle: (req: IncomingMessage, res: ServerResponse, body: string) => void): Promise<string> {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c)).on('end', () => handle(req, res, Buffer.concat(chunks).toString('utf8')));
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server!.address() as { port: number }).port}`;
}

const send = (res: ServerResponse, status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

describe('net.ts: a timeout on every call, and retries for the safe ones (HOR-7849)', () => {
  it('a call that never answers is given up after its silence', async () => {
    const base = await serve(() => undefined);
    await expect(call(`${base}/hangs`, { timeoutMs: 200 })).rejects.toThrow('no answer in 0 s');
  });

  it('5xx and lost answers are tried again, a 4xx is not', async () => {
    let n = 0;
    const base = await serve((req, res) => {
      n++;
      if (req.url === '/flaky' && n === 1) return void req.socket.destroy();
      if (req.url === '/flaky' && n === 2) return send(res, 503, { error: 'busy' });
      send(res, req.url === '/gone' ? 404 : 200, { n });
    });
    expect((await retried(`${base}/flaky`, {}, { gapMs: 5 })).status).toBe(200);
    expect(n).toBe(3);
    n = 0;
    expect((await retried(`${base}/gone`, {}, { gapMs: 5 })).status).toBe(404);
    expect(n).toBe(1);
  });
});

describe("the honest clear's account goes on every way out (updateClear.ts, HOR-7849)", () => {
  const page = { load: async (path: string) => (path.endsWith('build.ts') ? { BUILD_ID: 'preview batch/next ·abc1234' } : { onlineBuild: () => 'dev' }) } as unknown as Loader;

  /** A server for the clear's account: its sign-in, its save (`used`), its deletion; smoke-save as `hero` says. */
  async function clearServer(o: { used?: boolean; hero: 'refused' | 'hangs' }) {
    const calls: string[] = [];
    let used = !!o.used;
    let token = 0;
    const base = await serve((req, res, body) => {
      calls.push(`${req.method} ${req.url} ${req.headers.authorization ?? ''}`.trim());
      if (req.url === '/v1/auth/email/code') return send(res, 202, { code: '123456', attempt: 'a' });
      if (req.url === '/v1/auth/email/verify') return send(res, 200, { session: { token: `t${++token}` } });
      if (req.url === '/v1/me' && req.method === 'GET') return send(res, 200, { modes: { softcore: { save: { empty: !used } }, hardcore: { save: { empty: true } } } });
      if (req.url === '/v1/me' && req.method === 'DELETE') {
        used = false;
        return send(res, 200, { deleted: true });
      }
      if (req.url === '/v1/save/softcore/smoke-save') {
        if (o.hero === 'hangs') return void req.socket.destroy();
        return send(res, 404, { error: 'not_found', body: body.length });
      }
      send(res, 404, { error: 'not_found' });
    });
    return { base, calls };
  }

  it("the hero's save refused: failed at hero, its account deleted", async () => {
    const { base, calls } = await clearServer({ hero: 'refused' });
    const cleared = await updateClear(page, process.cwd(), { base, smokeKey: 'k' });
    expect(cleared).toMatchObject({ ok: false, failed: 'hero' });
    expect(calls.filter((c) => c.startsWith('DELETE /v1/me'))).toEqual(['DELETE /v1/me Bearer t1']);
  });

  it('every call to put the hero lost (the server gone mid-clear): failed, said, its account deleted', async () => {
    const { base, calls } = await clearServer({ hero: 'hangs' });
    const cleared = await updateClear(page, process.cwd(), { base, smokeKey: 'k' });
    expect(cleared).toMatchObject({ ok: false, failed: 'network' });
    expect(calls.filter((c) => c.startsWith('POST /v1/save/softcore/smoke-save'))).toHaveLength(4);
    expect(calls.filter((c) => c.startsWith('DELETE /v1/me'))).toEqual(['DELETE /v1/me Bearer t1']);
  });

  it('an account a clear before left (a save in it): deleted and signed into again, fresh, before anything is played', async () => {
    const { base, calls } = await clearServer({ used: true, hero: 'refused' });
    const cleared = await updateClear(page, process.cwd(), { base, smokeKey: 'k' });
    expect(cleared.lines.join('\n')).toContain('has a save already');
    const order = calls.filter((c) => /verify|DELETE|smoke-save/.test(c)).map((c) => c.replace(/^POST \/v1\/auth\/email\/verify$/, 'sign-in'));
    expect(order).toEqual(['sign-in', 'DELETE /v1/me Bearer t1', 'sign-in', 'POST /v1/save/softcore/smoke-save Bearer t2', 'DELETE /v1/me Bearer t2']);
  });
});
