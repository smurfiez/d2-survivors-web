// Junk loot and Tools of the Trade (HOR-8926, HOR-8420's rule): the crafted item isn't a run's find. Charsi makes it in
// the camp (saveActions.ts craftClaim) once the craft's run ended won, after that run's end took what it brought, so a
// marked account's Collect kept a crafted item every time The Smith fell. Its claim now keeps nothing better than magic
// (junkLoot.ts junkRun, as a run's end), still counts as claimed, and an account not marked gets its item as made.
// Run in Node on fakes.ts, as craft.test.ts and junkLoot.test.ts.
import { describe, expect, it, vi } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Item = Record<string, any>;

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = { craft: '../../src/game/craft.ts', itemStats: '../../src/game/itemStats.ts', rules: '../../src/game/online/serverRules.ts', sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts' };
const { CRAFT_PICKS } = (await import(game.craft)) as { CRAFT_PICKS: number };
const { hasItemStats } = (await import(game.itemStats)) as { hasItemStats(): boolean };
const { serverRules } = (await import(game.rules)) as {
  serverRules: { endRun(save: unknown, cls: string, difficulty: string, minutes: number, seed: number, stamp: number, run?: { kind: string; won: boolean; started: number }): Save };
};
type SyncResult = { ok: true; done: { item?: Item } } | { ok: false; error: string };
const { OnlineSync } = (await import(game.sync)) as {
  OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => { act(body: Body, env?: unknown, again?: () => void): SyncResult; flush(): Promise<void>; save: Save };
};
const { OnlineClient } = (await import(game.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save } }> } };

const CLS = 'sorceress';
const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const claim: Body = { kind: 'craftClaim', cls: CLS };

/**
 * A player whose hero has cleared Terror 100 and won a craft (its picks taken, The Smith fallen as the server's end of
 * its run marks it, the run's row ended won and proven), marked for junk loot by the admin call where `marked`.
 */
async function crafter(marked: boolean) {
  const server = testServer({ ADMIN_KEY });
  const { body } = await signIn(server, 'crafter@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const fresh = (await load()).save;
  fresh.terror = { ...fresh.terror, [CLS]: { open: 101, best: 100, cleared: 100, offers: [], waves: true } };
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  const object = server.accounts.objects.get(`${body.account.id}:softcore`)!;
  const db = object.storage.db;
  db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  const act = async (actions: Body[]) => {
    const { version } = await load();
    return (await (await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version, actions } })).json()) as Record<string, any>;
  };
  if (marked) {
    const answer = await server.call('POST', '/v1/admin/account/junk-loot', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { actor: 'test', account: body.account.id, reason: 'proven by replay' } });
    expect(answer.status).toBe(200);
  }
  const opened = await act([{ kind: 'craftOpen', cls: CLS }]);
  expect(opened.refused).toBeUndefined();
  expect((await act(Array.from({ length: CRAFT_PICKS }, () => ({ kind: 'craftStep', cls: CLS, step: { kind: 'pick', card: 0 } })))).refused).toBeUndefined();
  // The server's end of the won craft run (runs.ts end, serverRules.ts endRun), and its row, proven.
  const started = opened.applied[0].stamp - 1000;
  const { save, version } = await load();
  db.prepare('UPDATE save SET data = ?, version = ? WHERE one = 1').run(JSON.stringify(serverRules.endRun(save, CLS, 'hell', 5, 99, started + 600_000, { kind: 'craft', won: true, started })), version + 1);
  const at = (await load()).save.crafts[CLS].at as number;
  db.prepare(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof)
     VALUES ('r-won', ?, 'craft', 'hell', 100, 'dev', 'd', 1, ?, 'ended', ?, 'won', 1, NULL, 1, 'c', 900, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', 'proven')`,
  ).run(CLS, at - 600_000, at + 1, at + 1);
  /** A tab of the game on her account, following the server through the game's own sync. */
  const tab = async () => {
    const client = new OnlineClient({
      async call(method: string, path: string, b?: unknown) {
        const answer = await server.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
      },
    });
    const loaded = await client.load('softcore');
    const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
    return { sync: new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks), hooks };
  };
  const rows = (sql: string) => db.prepare(sql).all() as Record<string, any>[];
  return { load, act, tab, rows };
}

/** Every item in a save's player places better than magic (junkLoot.ts betterThanMagic's rarities). */
const pastMagic = (save: Save): Item[] => {
  const out: Item[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const r = v as Item;
    if (typeof r.id === 'string' && typeof r.base === 'string' && Array.isArray(r.mods) && r.rarity !== 'normal' && r.rarity !== 'magic' && r.type !== 'quest') out.push(r);
    Object.values(r).forEach(walk);
  };
  walk([save.inventoryByClass, save.stashTabs, save.equippedByClass, save.charmsByClass, save.uniques, save.cursor]);
  return out;
};

describe("a marked account's Tools of the Trade item (HOR-8926)", () => {
  it('is made and kept for an account not marked', async () => {
    const p = await crafter(false);
    // The item is made where the item tables are in (the Worker's entry reads public/d2's on the first call, or none:
    // craft.test.ts).
    if (!hasItemStats()) return;
    expect((await p.act([claim])).refused).toBeUndefined();
    const { save } = await p.load();
    const made = pastMagic(save);
    expect(made.map((i) => i.rarity)).toEqual(['crafted']);
    expect(save.crafts[CLS].claimed).toBe(made[0].id);
    expect(p.rows('SELECT item FROM craft_claims').map((r) => r.item)).toEqual([made[0].id]);
  });

  it('keeps nothing better than magic for a marked one; the claim counts, once, and the page takes the server\'s save', async () => {
    const p = await crafter(true);
    if (!hasItemStats()) return;
    const before = (await p.load()).save;
    const claimed = await p.act([claim]);
    expect(claimed.refused).toBeUndefined();
    const { save } = await p.load();
    expect(pastMagic(save)).toEqual([]);
    // Claimed, so Charsi offers it no more and a new craft opens (no claim waits forever, craft:waiting).
    expect(typeof save.crafts[CLS].claimed).toBe('string');
    expect((await p.act([claim])).refused?.error).toBe('craft:claimed');
    // Nothing else of hers changed: her gold and essences as they were.
    expect(save.gold).toBe(before.gold);
    expect(save.essences ?? []).toEqual(before.essences ?? []);
    // Nothing handed over, so nothing a refusal of its run takes back or gives back (replays.ts takeCraftBack).
    expect(p.rows('SELECT item FROM craft_claims')).toEqual([]);
    expect((await p.act([{ kind: 'craftOpen', cls: CLS }])).refused).toBeUndefined();

    // Through the game's own sync: the copy made the item, its hash differs, and it takes the server's save, said nothing.
    const q = await crafter(true);
    const t = await q.tab();
    const press = () => void t.sync.act(claim, {}, press);
    press();
    await t.sync.flush();
    await vi.waitFor(async () => expect(await saveHash(t.sync.save)).toBe((await q.load()).hash));
    expect(pastMagic(t.sync.save)).toEqual([]);
    expect(t.hooks.trouble).not.toHaveBeenCalled();
  });
});
