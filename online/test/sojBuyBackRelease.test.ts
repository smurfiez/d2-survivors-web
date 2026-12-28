// HOR-9205 across a release: a Stone of Jordan spent on the Diablo Clone is never on Charsi's Buy Back page (meta.ts
// soldItems), and the server refuses its buyBack. But a run opened on the build before keeps playing across the
// release's hold, which raises MIN_BUILD to the new build (deploy/live-release.md): its own save actions still reach the
// new server (the owner's decision 10, HOR-9153), its page still offers the Stone, and its replay, on its own build,
// buys it back. So the new server takes that run's buy back (saveActions.ts ActionEnv `oldBuild`), and refuses every
// other: the new build's, in its run or the camp. Run in Node on fakes.ts, the game's rules put in as the Worker's
// entry puts them.
import { describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = {
  items: '../../src/game/items.ts',
  grid: '../../src/game/itemGrid.ts',
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  run: '../../src/game/online/run.ts',
};
const { rollBase } = (await import(game.items)) as { rollBase(base: string, rarity: string, level: number, ilvl: number, playing?: string): Save };
const { INVENTORY, stow } = (await import(game.grid)) as { INVENTORY: unknown; stow(grid: Save[], items: Save[], size: unknown): unknown };
const { OnlineSync } = (await import(game.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(game.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save } }> } };
const { OnlineRun } = (await import(game.run)) as { OnlineRun: { ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>> } };

const CLS = 'sorceress';
const OLD = '20261205.3';
const NEW = '20261208.1';

/** Her hero with Terror open, a Stone of Jordan in her bag, a run open on `build`, and the Stone sold in it (counted). */
async function soldInRun(build: string) {
  const server = testServer();
  const { body } = await signIn(server, 'soj@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const call = async (method: string, path: string, as: string, payload?: unknown) => {
    const answer = await server.call(method, path, { headers: { ...auth, 'x-d2s-build': as }, ...(payload !== undefined && { body: payload }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const saved = async () => (await call('GET', '/v1/save/softcore', NEW)).body as { version: number; save: Save };
  const fresh = (await call('GET', '/v1/save/softcore', build)).body.save as Save;
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { ...fresh.terror, [CLS]: { open: 5, best: 4, cleared: 4, offers: [], waves: true } };
  fresh.gold = 3_000_000;
  const soj: Save = { ...rollBase('Ring', 'magic', 30, 30, CLS), rarity: 'unique', name: 'The Stone of Jordan' };
  fresh.inventoryByClass = { ...fresh.inventoryByClass, [CLS]: [] };
  stow(fresh.inventoryByClass[CLS], [soj], INVENTORY);
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  // The run, opened by the game's own client on `build`.
  const transport = { call: async (method: string, path: string, payload?: unknown) => call(method, path, build, payload) };
  const client = new OnlineClient(transport);
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  expect(ticket.refused).toBeUndefined();
  const run = ticket.run as string;
  const act = async (as: string, actions: Body[], inRun = true) => call('POST', '/v1/save/softcore/actions', as, { base: (await saved()).version, actions, ...(inRun && { run }) });
  // Sold at an act smith's window mid-run, as the page sends it: counted, the Clone called.
  const sold = await act(build, [{ kind: 'sell', cls: CLS, item: soj.id }]);
  expect(sold.status).toBe(200);
  expect(sold.body.refused).toBeUndefined();
  expect((await saved()).save.sojSold).toEqual([soj.id]);
  return { server, soj, run, act, call, saved };
}

const buy = (id: string): Body => ({ kind: 'buyBack', buyer: CLS, item: id });

describe('a counted Stone bought back across a release (HOR-9205)', () => {
  it("a run open on the build before, past the release's raised MIN_BUILD: its buy back taken, as its page and replay play it", async () => {
    const { server, soj, act, saved } = await soldInRun(OLD);
    server.env.MIN_BUILD = NEW;
    const back = await act(OLD, [buy(soj.id)]);
    expect(back.status).toBe(200);
    expect(back.body.refused).toBeUndefined();
    expect(((await saved()).save.inventoryByClass[CLS] as Save[]).some((i) => i.id === soj.id)).toBe(true);
  });

  it("the new build's run: refused, gone from her page", async () => {
    const { server, soj, act, saved } = await soldInRun(NEW);
    server.env.MIN_BUILD = NEW;
    const back = await act(NEW, [buy(soj.id)]);
    expect(back.body.refused).toEqual({ at: 0, error: 'gone' });
    expect(((await saved()).save.inventoryByClass[CLS] as Save[]).some((i) => i.id === soj.id)).toBe(false);
  });

  it("the old build outside its run, or after it: 426 as ever; the new build's camp: refused", async () => {
    const { server, soj, run, act, call } = await soldInRun(OLD);
    server.env.MIN_BUILD = NEW;
    expect(await act(OLD, [buy(soj.id)], false)).toMatchObject({ status: 426, body: { error: 'build_old' } });
    expect((await call('POST', '/v1/run/softcore/end', OLD, { run })).status).toBe(200);
    expect(await act(OLD, [buy(soj.id)])).toMatchObject({ status: 426, body: { error: 'build_old' } });
    expect((await act(NEW, [buy(soj.id)], false)).body.refused).toEqual({ at: 0, error: 'gone' });
  });
});
