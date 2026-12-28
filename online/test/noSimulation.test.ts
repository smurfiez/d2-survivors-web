// A start refused for want of a simulation for the page's game data (HOR-7941): the server's 426 `build_old` says why,
// `no_simulation`, and the page keeps it. On the player's own files the camp then says the way out is the site's hosted
// files (Game.ts onlineTicketRefused, CAMP_OWN_FILES), not the reload an old build gets, which brings the same files back:
// on 14 Nov beta players on D2R's files were told "A new build is out" and reloaded into it again.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Answer = { status: number | null; body: Record<string, any> };
type Transport = { call(method: string, path: string, body?: unknown, keepalive?: boolean): Promise<Answer> };

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', lines: '../../src/game/online/lines.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient, webTransport } = (await import(paths.api)) as {
  OnlineClient: new (transport: Transport) => { load(mode: string): Promise<Answer> };
  webTransport(base: string, build?: string, page?: string): Transport;
};
const { OnlineRun } = (await import(paths.run)) as { OnlineRun: { ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>> } };
const { CAMP_OWN_FILES } = (await import(paths.lines)) as { CAMP_OWN_FILES: { title: string; text: string } };

const BASE = 'https://api-staging.d2survivors.example';

afterEach(() => vi.unstubAllGlobals());

/** A signed-in page on the website's own transport, its fetch a test server's that holds a simulation for abc123 alone. */
async function page() {
  const server = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']) });
  const { body } = await signIn(server, 'own@example.com', { session: 'bearer' });
  const token = body.session.token!;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const headers = { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` };
    return server.call(init.method ?? 'GET', url.slice(BASE.length), { headers, ...(typeof init.body === 'string' && { body: JSON.parse(init.body) }) });
  });
  const client = new OnlineClient(webTransport(BASE, 'dev', 'd2survivors.example'));
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = (data: string) => OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data });
  return { ticket };
}

describe('a start refused for want of its simulation (HOR-7941)', () => {
  it("keeps the server's why, which tells it from an old build's refusal", async () => {
    const { ticket } = await page();
    expect(await ticket('deadbeef')).toEqual({ refused: 'build_old', why: 'no_simulation' });
    expect(await ticket('abc123')).not.toHaveProperty('refused');
  });

  it('names the way out, the hosted files, and says nothing is lost', () => {
    expect(CAMP_OWN_FILES.text).toMatch(/hosted files/);
    expect(CAMP_OWN_FILES.text).not.toMatch(/reload/i);
    expect(CAMP_OWN_FILES.text).toMatch(/heroes are kept/);
  });
});
