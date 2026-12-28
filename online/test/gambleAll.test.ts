// HOR-8452: Gheed's gamble in bulk (Game.ts gambleAll), a Shift- or Ctrl-click or a finger's hold that gambles one of her
// offer's places again and again till the bag is full or the gold runs out. Each is an ordinary `gamble` action whose roll
// the server makes online (HOR-7088): the next is asked only from the handler of the one before, once its seed is in, so
// the copy never rolls on its own, a press made while a roll waits goes behind it (HOR-8018), and a replay that commits
// the server's seeds in its order (Game.ts replayMarked) ends on the server's save. Run on fakes.ts, as sync.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { saveHash, stableJson } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
interface Sync {
  busy: boolean;
  act(body: Body, env?: unknown, again?: () => void): Result;
  flush(): Promise<void>;
}
type Act = (body: Body, again?: () => void) => Result;

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', actions: '../../src/game/saveActions.ts', items: '../../src/game/items.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> } };
const { commit } = (await import(paths.actions)) as { commit(save: Save, action: Body & { seed: number; stamp?: number }): Result };
const { itemSize } = (await import(paths.items)) as { itemSize(item: Save): [number, number] };

const CLS = 'sorceress';

/** A player with gold and a tab whose calls to the server are kept: each action sent, and the seed and stamp it was applied with. */
async function player(gold = 1_000_000) {
  const server = testServer();
  const { body } = await signIn(server, 'gamble@example.com', { session: 'bearer' });
  const token = body.session.token!;
  await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { authorization: `Bearer ${token}`, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold } });
  const applied: { key: string; seed: number; stamp: number }[] = [];
  const transport = {
    async call(method: string, path: string, sent?: { actions?: Body[] }) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(sent !== undefined && { body: sent }) });
      const got = (await answer.json()) as Record<string, any>;
      if (path.endsWith('/actions') && Array.isArray(got.applied)) sent!.actions!.slice(0, got.applied.length).forEach((action, i) => applied.push({ key: stableJson(action), ...got.applied[i] }));
      return { status: answer.status, body: got };
    },
  };
  const client = new OnlineClient(transport);
  const loaded = (await client.load('softcore')).body;
  const sync = new OnlineSync(client, 'softcore', loaded.save, loaded.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  return { sync, save: loaded.save, client, applied };
}

/** Flushed till nothing waits. */
async function settle(sync: Sync) {
  for (let i = 0; i < 100 && sync.busy; i++) await sync.flush();
  expect(sync.busy).toBe(false);
}

/** Game.ts gambleAll's steps: place `i` read from the save each time (a new id after each), till a gamble is refused. */
function gambleAll(save: Save, act: Act, i: number, got: Save[]) {
  for (;;) {
    const offered = save.gambleByClass[CLS]?.[i];
    if (!offered) return;
    const r = act({ kind: 'gamble', cls: CLS, item: offered.id }, () => gambleAll(save, act, i, got));
    if (!r.ok) return;
    got.push(r.done.item);
  }
}

/** The offer's place whose base takes the most cells, so the bag fills in a few gambles. */
const biggest = (save: Save) => {
  const sizes = save.gambleByClass[CLS].map((item: Save) => itemSize(item)[0] * itemSize(item)[1]);
  return sizes.indexOf(Math.max(...sizes));
};

describe("Gheed's gamble in bulk online (HOR-8452)", () => {
  it('gambles one at a time by the server\'s rolls till the bag is full; the copy, the server and a replay end on one save', async () => {
    const { sync, save, client, applied } = await player();
    const act: Act = (body, again) => sync.act(body, {}, again);
    // Her window opened: her offer rolled by the server.
    const shown = () => act({ kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: true, akara: false }, shown);
    shown();
    await settle(sync);
    const before = structuredClone(save);
    const from = applied.length;
    const i = biggest(save);

    const got: Save[] = [];
    gambleAll(save, act, i, got);
    // The first roll waits for its seed: nothing is gambled on the copy's own.
    expect(got).toHaveLength(0);
    // A press while it waits is kept behind it and taken once it's in, the chain going on after it.
    const behind = vi.fn();
    sync.act({ kind: 'collectAll', cls: CLS }, {}, behind);
    await settle(sync);
    expect(behind).toHaveBeenCalled();

    // Gambled till the next wouldn't fit, gold to spare: every one the server's, in order.
    expect(got.length).toBeGreaterThan(1);
    const gambles = applied.slice(from).filter((a) => JSON.parse(a.key).kind === 'gamble');
    expect(gambles).toHaveLength(got.length);
    expect(commit(structuredClone(save), { kind: 'gamble', cls: CLS, item: save.gambleByClass[CLS][i].id, seed: 1 })).toMatchObject({ ok: false, error: 'room' });
    expect(save.gold).toBeGreaterThan(0);
    const held = await client.load('softcore');
    expect(await saveHash(save)).toBe(held.body.hash);

    // The replay: the same steps on the save as the window opened, each roll committed with the seed the server applied
    // it with (Game.ts replayMarked), ends on the server's save with the same items.
    const replay = structuredClone(before);
    const seeds = applied.slice(from);
    const replayAct: Act = (body) => {
      const at = seeds.findIndex((a) => a.key === stableJson(body));
      if (at < 0) return commit(replay, { ...body, seed: 0 });
      const [{ seed, stamp }] = seeds.splice(at, 1);
      return commit(replay, { ...body, seed, stamp });
    };
    const replayed: Save[] = [];
    gambleAll(replay, replayAct, i, replayed);
    expect(replayed.map((item) => item.id)).toEqual(got.map((item) => item.id));
    expect(await saveHash(replay)).toBe(held.body.hash);
  });

  it('stops where the gold runs out, the bag not full', async () => {
    const { sync, save } = await player();
    const shown = () => sync.act({ kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: true, akara: false }, {}, shown);
    shown();
    await settle(sync);
    // Offline's commit on a copy with gold for two and a half of the smallest base's gambles.
    const copy = structuredClone(save);
    const sizes = copy.gambleByClass[CLS].map((item: Save) => itemSize(item)[0] * itemSize(item)[1]);
    const i = sizes.indexOf(Math.min(...sizes));
    const probe = commit(structuredClone(copy), { kind: 'gamble', cls: CLS, item: copy.gambleByClass[CLS][i].id, seed: 1 });
    expect(probe.ok).toBe(true);
    copy.gold = Math.floor((probe.ok ? probe.done.price : 0) * 2.5);
    let seed = 1;
    const got: Save[] = [];
    gambleAll(copy, (body) => commit(copy, { ...body, seed: seed++ }), i, got);
    expect(got.length).toBeGreaterThanOrEqual(1);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(commit(structuredClone(copy), { kind: 'gamble', cls: CLS, item: copy.gambleByClass[CLS][i].id, seed: 1 })).toMatchObject({ ok: false, error: 'gold' });
  });
});
