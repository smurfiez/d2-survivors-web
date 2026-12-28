// The cap on players online at once (HOR-7092, gate.ts): players let in up to the cap, the queue's order, a place
// freeing, a player in a run never cut off, and a waiting page that goes away losing its place; only play renews a
// place, never a load or the door (HOR-7469). Through the Worker's handler on fakes.ts, a run played by the game's own
// run client.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { AccountObject } from '../src/account.ts';
import { checkAfter, Gate, PLACE_MS, RENEW_MS, WAIT_LOST_MS } from '../src/gate.ts';
import { FULL_KEPT_MS } from '../src/account.ts';
import { MINUTE } from '../src/limits.ts';
import { signIn, testServer } from './fakes.ts';
import { FakeStorage } from './bindings.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => { save: Save; version: number } };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => Record<string, any> };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): {
      over: { reason: string } | null;
      ranked: boolean;
      sum: () => number;
      turn(intent: unknown): void;
      actHeader(header: unknown): void;
      stop(kind: 'pause' | null): void;
      send(): Promise<void>;
      finish(end: string): Promise<void>;
    };
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** A server whose cap is `most`, and a way to sign players in by name. */
async function server(most: number) {
  const s = testServer({ PLAYERS_MOST: String(most), ADMIN_KEY });
  const tokens = new Map<string, string>();
  const auth = (who: string) => ({ authorization: `Bearer ${tokens.get(who)}`, 'x-d2s-build': 'dev' });
  const call = async (who: string, method: string, path: string, body?: unknown): Promise<Answer> => {
    const answer = await s.call(method, path, { headers: auth(who), ...(body !== undefined && { body }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  return {
    s,
    tokens,
    call,
    async players(...names: string[]) {
      for (const name of names) tokens.set(name, (await signIn(s, `${name}@example.com`, { session: 'bearer' })).body.session.token!);
    },
    /** The door: in, or the place in the queue. */
    door: async (who: string) => (await call(who, 'POST', '/v1/place')).body,
    /** A camp call, the save loaded: its status. A load gets a place, but renews none. */
    camp: async (who: string) => (await call(who, 'GET', '/v1/save/softcore')).status,
    /** Play in the camp, the save loaded and an action taken (the loot filter set): its status. Play renews a place. */
    async play(who: string) {
      const loaded = await call(who, 'GET', '/v1/save/softcore');
      if (loaded.status !== 200) return loaded.status;
      return (await call(who, 'POST', '/v1/save/softcore/actions', { base: loaded.body.version, actions: [{ kind: 'lootFilter', filter: {} }] })).status;
    },
    count: async () => (await (await s.call('GET', '/v1/admin/players', { headers: { authorization: `Bearer ${ADMIN_KEY}` } })).json()) as Record<string, number | null>,
    setMost: (most: number | null) => s.call('POST', '/v1/admin/players-most', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { most, reason: 'the test' } }),
    /** Every account object started again on its own storage, its memory gone (a deploy). */
    restartAccounts() {
      for (const [name, held] of s.accounts.objects) held.object = new AccountObject({ storage: held.storage, id: { name } } as unknown as DurableObjectState, s.env);
    },
  };
}

describe('the cap on players online at once', () => {
  it('lets players in up to the cap, then queues the rest: the door and the camp alike', async () => {
    const g = await server(2);
    await g.players('ann', 'ben', 'cal', 'dee');
    expect(await g.door('ann')).toEqual({ in: true });
    // The camp's first call takes a place too, without the door.
    expect(await g.camp('ben')).toBe(200);
    expect(await g.door('cal')).toEqual({ in: false, place: 1, retryAfter: checkAfter(1) });
    const refused = await g.call('dee', 'GET', '/v1/save/softcore');
    expect(refused.status).toBe(503);
    expect(refused.body).toMatchObject({ error: 'full', place: 2, retryAfter: 30 });
    // Those let in play on: their calls are answered, and the door lets them in again.
    expect(await g.camp('ann')).toBe(200);
    expect(await g.door('ben')).toEqual({ in: true });
    expect(await g.count()).toEqual({ online: 2, waiting: 2, most: 2, set: null });
  });

  it('keeps a place while its player plays, renewing it no more than every five minutes', async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    const asked = vi.spyOn(g.s.env.GATE!, 'get');
    expect(await g.play('ann')).toBe(200);
    // Half an hour in the camp, an action every four minutes: the place holds, and the gate is asked for the first load
    // and then only once the place is five minutes old (minutes 8, 16, 24 and 32), loads and all.
    for (let minute = 4; minute <= 32; minute += 4) {
      g.s.advance(4 * MINUTE);
      expect(await g.play('ann')).toBe(200);
    }
    expect(RENEW_MS).toBe(5 * MINUTE);
    expect(asked.mock.calls.length).toBe(5);
    expect((await g.door('ben')).in).toBe(false);
  });

  it('asks the gate once every five minutes of play though the account object is evicted after every call (HOR-8536)', async () => {
    // Its storage read as it stands: the tests' read otherwise writes the open row whole first (bindings.ts heldObject).
    FakeStorage.readsHeld = false;
    onTestFinished(() => void (FakeStorage.readsHeld = true));
    const g = await server(1);
    await g.players('ann', 'ben');
    const asked = vi.spyOn(g.s.env.GATE!, 'get');
    const transport = { call: async (method: string, path: string, body?: unknown) => g.call('ann', method, path, body) };
    const client = new OnlineClient(transport);
    const loaded = (await client.load('softcore')) as Answer;
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => g.s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    const start = asked.mock.calls.length;
    // Twenty minutes of batches 30 s apart, the object hibernated after each (Cloudflare: 10 s after its last call).
    for (let batch = 1; batch <= 40; batch++) {
      for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
      g.s.advance(30_000);
      g.restartAccounts();
      await run.send();
      expect(run.over).toBeNull();
    }
    // Once each five minutes (it was each batch): four, give or take the start's.
    expect(asked.mock.calls.length - start).toBeLessThanOrEqual(5);
    expect(asked.mock.calls.length - start).toBeGreaterThanOrEqual(3);
    // Her place held all along: Ben waits.
    expect((await g.door('ben')).in).toBe(false);
    await run.finish('quit');
    // In the camp, an action every four minutes and evicted after each: the same.
    const camp = asked.mock.calls.length;
    for (let minute = 4; minute <= 32; minute += 4) {
      g.s.advance(4 * MINUTE);
      g.restartAccounts();
      expect(await g.play('ann')).toBe(200);
    }
    expect(asked.mock.calls.length - camp).toBeLessThanOrEqual(5);
    expect((await g.door('ben')).in).toBe(false);
    // Quiet past her place: Ben goes in, and she waits.
    g.s.advance(PLACE_MS);
    g.restartAccounts();
    expect((await g.door('ben')).in).toBe(true);
    expect((await g.call('ann', 'GET', '/v1/save/softcore')).body).toMatchObject({ error: 'full' });
  });

  it('renews no place for a load or a knock at the door: bots that only do that lose theirs to a waiting player (HOR-7469)', async () => {
    const g = await server(3);
    await g.players('bot1', 'bot2', 'bot3', 'ann');
    expect(await g.camp('bot1')).toBe(200);
    expect(await g.camp('bot2')).toBe(200);
    expect(await g.door('bot3')).toEqual({ in: true });
    expect((await g.door('ann')).place).toBe(1);
    // Every five minutes the bots load their saves and knock; Ann's page checks the door every minute.
    let inAt = 0;
    for (let minute = 1; minute <= 15 && !inAt; minute++) {
      g.s.advance(MINUTE);
      if (minute % 5 === 0) {
        await g.camp('bot1');
        await g.camp('bot2');
        await g.door('bot3');
      }
      if ((await g.door('ann')).in) inAt = minute;
    }
    // The places the bots took lapsed ten minutes on, and Ann, first in the queue, had one.
    expect(inAt * MINUTE).toBe(PLACE_MS);
    // She plays, and keeps it; the bots, loading and knocking, never hold more than the places she leaves.
    for (let minute = 1; minute <= 30; minute++) {
      g.s.advance(MINUTE);
      if (minute % 4 === 0) expect(await g.play('ann')).toBe(200);
      if (minute % 5 === 0) {
        await g.camp('bot1');
        await g.camp('bot2');
        await g.door('bot3');
      }
      expect(await g.door('ann')).toEqual({ in: true });
    }
    expect(await g.count()).toMatchObject({ online: 3, most: 3 });
  });

  it('lets the queue in in its order, first come first served, as places free', async () => {
    const g = await server(2);
    await g.players('ann', 'ben', 'cal', 'dee', 'eve');
    expect(await g.door('ann')).toEqual({ in: true });
    expect(await g.door('ben')).toEqual({ in: true });
    expect((await g.door('cal')).place).toBe(1);
    expect((await g.door('dee')).place).toBe(2);
    expect((await g.door('eve')).place).toBe(3);
    // Asking again keeps a page's place; it never moves it up.
    expect((await g.door('eve')).place).toBe(3);
    // Ann goes on playing; Ben stops. The queue checks each minute meanwhile.
    for (let minute = 1; minute <= 11; minute++) {
      g.s.advance(MINUTE);
      if (minute % 4 === 0) expect(await g.play('ann')).toBe(200);
      // Eve and Dee check before Cal: a place free goes to the head all the same.
      expect((await g.door('eve')).in).toBe(false);
      const dee = await g.door('dee');
      expect(dee.in).toBe(false);
      const cal = await g.door('cal');
      if (minute * MINUTE < PLACE_MS) expect(cal).toMatchObject({ in: false, place: 1 });
      else expect(cal).toEqual({ in: true });
    }
    // Ben's place lapsed and Cal has it; Dee and Eve each moved up one.
    expect((await g.door('dee')).place).toBe(1);
    expect((await g.door('eve')).place).toBe(2);
    // Ben, back after his place lapsed, waits at the end.
    expect((await g.door('ben')).place).toBe(3);
    expect(await g.camp('ben')).toBe(503);
  });

  it('frees a place as its player goes quiet, and the one waiting goes in at their next check', async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    expect(await g.camp('ann')).toBe(200);
    expect((await g.door('ben')).place).toBe(1);
    g.s.advance(PLACE_MS - 1000);
    expect((await g.door('ben')).in).toBe(false);
    g.s.advance(1000);
    expect(await g.door('ben')).toEqual({ in: true });
    expect(await g.camp('ben')).toBe(200);
    // Ann, back, waits now.
    expect((await g.call('ann', 'GET', '/v1/save/softcore')).body).toMatchObject({ error: 'full', place: 1 });
  });

  it('drops a waiting page that goes away, after a while, and the ones behind it move up', async () => {
    const g = await server(1);
    await g.players('ann', 'ben', 'cal');
    expect(await g.camp('ann')).toBe(200);
    expect((await g.door('ben')).place).toBe(1);
    expect((await g.door('cal')).place).toBe(2);
    // Ben's page closes; Cal's checks every minute; Ann plays on.
    for (let minute = 1; minute <= WAIT_LOST_MS / MINUTE; minute++) {
      g.s.advance(MINUTE);
      if (minute % 4 === 0) expect(await g.camp('ann')).toBe(200);
      expect((await g.door('cal')).place).toBe(minute * MINUTE < WAIT_LOST_MS ? 2 : 1);
    }
    expect((await g.door('ben')).place).toBe(2);
  });

  it('keeps the places and the queue across a restart of the gate', async () => {
    const g = await server(1);
    await g.players('ann', 'ben', 'cal');
    expect(await g.camp('ann')).toBe(200);
    expect((await g.door('ben')).place).toBe(1);
    expect((await g.door('cal')).place).toBe(2);
    // A deploy starts every object again: the gate reads back its snapshot, written with Ann's place.
    g.s.advance(MINUTE);
    g.s.gate.restart();
    g.restartAccounts();
    expect(await g.camp('ann')).toBe(200);
    expect((await g.door('cal')).place).toBe(2);
    expect((await g.door('ben')).place).toBe(1);
    expect(await g.count()).toMatchObject({ online: 1, waiting: 2 });
  });

  it("lets everyone play while the gate itself fails (overloaded, restarting): the cap is the bill's, not a lock (HOR-7725)", async () => {
    const g = await server(2);
    await g.players('ann', 'ben');
    expect(await g.play('ann')).toBe(200);
    // The one gate object fails every call: the door, a load, the camp's play and a run's ticket still go.
    const gate = g.s.env.GATE as unknown as { get: unknown };
    const get = gate.get;
    gate.get = () => ({
      fetch: async () => {
        throw new Error('Durable Object is overloaded. Too many requests queued.');
      },
    });
    expect(await g.door('ben')).toEqual({ in: true });
    expect(await g.camp('ben')).toBe(200);
    expect(await g.play('ben')).toBe(200);
    // ann's place lapses meanwhile: she's let in as well.
    g.s.advance(PLACE_MS + MINUTE);
    expect(await g.play('ann')).toBe(200);
    const loaded = await g.call('ben', 'GET', '/v1/save/softcore');
    const start = await g.call('ben', 'POST', '/v1/run/softcore/start', { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: loaded.body.version, hash: loaded.body.hash });
    expect(start.status).toBe(200);
    gate.get = get;
    // Back: the cap counts again.
    expect(await g.count()).toMatchObject({ most: 2 });
  });

  it('never cuts off a player in a run, whatever the cap and a deploy do', async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    const transport = { call: async (method: string, path: string, body?: unknown) => g.call('ann', method, path, body) };
    const client = new OnlineClient(transport);
    const loaded = (await client.load('softcore')) as Answer;
    expect(loaded.status).toBe(200);
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => g.s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    // The owner shuts the door mid-run, and Ben waits.
    expect((await g.setMost(0)).status).toBe(200);
    expect((await g.door('ben')).place).toBe(1);
    // Twenty minutes of batches, every object started again half-way and the gate with them: the run plays on. Ben's
    // page checks each minute.
    for (let batch = 1; batch <= 40; batch++) {
      for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
      g.s.advance(30_000);
      if (batch % 2 === 0) expect((await g.door('ben')).place).toBe(1);
      if (batch === 20) {
        g.s.gate.restart();
        g.restartAccounts();
      }
      await run.send();
      expect(run.over).toBeNull();
    }
    expect(run.ranked).toBe(true);
    await run.finish('quit');
    expect(run.over?.reason).toBe('quit');
    // Back in the camp she still has her place; ten quiet minutes later the cap holds her at the door too, behind Ben.
    expect(await g.camp('ann')).toBe(200);
    g.s.advance(PLACE_MS);
    expect((await g.door('ben')).place).toBe(1);
    expect((await g.call('ann', 'GET', '/v1/save/softcore')).body).toMatchObject({ error: 'full', place: 2 });
  });

  it('never refuses or cuts off a paused run, which holds no place till it plays again (HOR-7469)', async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    const transport = { call: async (method: string, path: string, body?: unknown) => g.call('ann', method, path, body) };
    const client = new OnlineClient(transport);
    const loaded = (await client.load('softcore')) as Answer;
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => g.s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    const play = async () => {
      for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
      g.s.advance(30_000);
      await run.send();
      expect(run.over).toBeNull();
    };
    await play();
    expect((await g.door('ben')).place).toBe(1);
    // Twenty minutes on the Esc menu: batches of no ticks, which hold no place. Ten minutes on, Ben has hers.
    run.stop('pause');
    for (let batch = 1; batch <= 40; batch++) {
      g.s.advance(30_000);
      await run.send();
      expect(run.over).toBeNull();
      // Her page reads the save meanwhile: let through, the run never cut off, and no place taken.
      if (batch % 10 === 0) expect((await g.call('ann', 'GET', '/v1/save/softcore')).status).toBe(200);
      if (batch % 2 === 0) await g.door('ben');
    }
    expect(await g.door('ben')).toEqual({ in: true });
    expect(await g.count()).toMatchObject({ online: 1, most: 1 });
    // She plays again: let in past the cap, her run whole.
    run.stop(null);
    await play();
    await play();
    expect(await g.count()).toMatchObject({ online: 2, most: 1 });
    await run.finish('quit');
    expect(run.over?.reason).toBe('quit');
  });

  it("takes the owner's cap at once, logged, and goes back to PLAYERS_MOST's", async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    expect(await g.door('ann')).toEqual({ in: true });
    expect((await g.door('ben')).in).toBe(false);
    expect(await (await g.setMost(2)).json()).toEqual({ online: 1, waiting: 1, most: 2, set: 2 });
    expect(await g.door('ben')).toEqual({ in: true });
    expect(await (await g.setMost(null)).json()).toMatchObject({ most: 1, set: null });
    const log = g.s.db.prepare("SELECT action, reason FROM moderation WHERE action = 'players-most'").all();
    expect(log).toEqual([
      { action: 'players-most', reason: '2: the test' },
      { action: 'players-most', reason: 'default: the test' },
    ]);
    expect((await g.s.call('POST', '/v1/admin/players-most', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { most: -1, reason: 'x' } })).status).toBe(400);
    // Without the admin key there's no such call.
    expect((await g.s.call('GET', '/v1/admin/players')).status).toBe(404);
  });

  it("tells the game's page whose place lapsed that the server is full", async () => {
    const g = await server(1);
    await g.players('ann', 'ben');
    const client = new OnlineClient({ call: async (method: string, path: string, body?: unknown) => g.call('ann', method, path, body) });
    const loaded = (await client.load('softcore')) as Answer;
    const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks) as unknown as { reload(why: string): Promise<void> };
    g.s.advance(PLACE_MS);
    expect(await g.door('ben')).toEqual({ in: true });
    await sync.reload('differs');
    expect(hooks.trouble).toHaveBeenCalledWith('full');
    expect(hooks.reset).not.toHaveBeenCalled();
  });

  it('asks a signed-in player at the door', async () => {
    const g = await server(1);
    expect((await g.s.call('POST', '/v1/place')).status).toBe(401);
  });

  it('limits the knocks at the door by the account, and keeps a full answer a few seconds (HOR-7484)', async () => {
    const g = await server(1);
    await g.players('ann', 'ben', 'cal');
    expect(await g.door('ann')).toEqual({ in: true });
    // The waiting page asks every 30 to 120 s: twenty a minute leaves it room; past it, wait.
    for (let i = 0; i < 20; i++) expect((await g.door('ben')).in).toBe(false);
    const limited = await g.call('ben', 'POST', '/v1/place');
    expect(limited).toMatchObject({ status: 429, body: { error: 'rate_limited', retryAfter: 60 } });
    // Another account knocks as ever.
    expect((await g.door('cal')).in).toBe(false);
    // Loads without a place ask the one gate once in FULL_KEPT_MS, each answered full as it said.
    const asked = vi.spyOn(Gate.prototype, 'fetch');
    expect(await g.camp('cal')).toBe(503);
    expect(await g.camp('cal')).toBe(503);
    expect(await g.camp('cal')).toBe(503);
    expect(asked).toHaveBeenCalledTimes(1);
    g.s.advance(FULL_KEPT_MS);
    expect(await g.camp('cal')).toBe(503);
    expect(asked).toHaveBeenCalledTimes(2);
    asked.mockRestore();
  });
});
