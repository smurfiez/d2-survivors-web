// Junk loot for proven cheaters (HOR-8420; the owner, 21 Nov: "only blue items that sell for 1 gold ... but be 99% sure
// of flagged cheaters are cheaters"). Here:
// - what a marked account's run keeps as it ends, whatever ends it (junkLoot.ts junkRun, runs.ts end), and its sales;
// - that the game's copy takes the server's save and the next run starts from it, Hardcore too, with no refused batch;
// - that an account not marked, hidden or not, plays exactly as before, and that `junk-loot-off` stops it;
// - that the mark is a person's alone: the admin call is the one way it's set, and no player's answer says it.
// The game's own run client plays against fakes.ts, as in runs.test.ts and refusedItems.test.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { betterThanMagic, JUNK_SALE_GOLD, junkRun, junkSale } from '../src/junkLoot.ts';
import { saveHash } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  over: Record<string, unknown> | null;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
  act(body: Record<string, unknown>): { ok: boolean; error?: string };
  flush(): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', items: '../../src/game/items.ts', mod: '../../tools/online-mod.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { TERROR_ESSENCE, ESSENCE } = (await import(paths.items)) as { TERROR_ESSENCE: string; ESSENCE: string };
const { callFor } = (await import(paths.mod)) as { callFor(command: string, target: string | null, options: Record<string, string | true>, actor: string): { method: string; path: string; body?: Record<string, unknown> } | null };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const ROOT = join(import.meta.dirname, '../..');

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

type At = { x: number; y: number };
/** A ring of `rarity` (one cell), at a cell. */
const ring = (id: string, rarity: string, at?: At) => ({ id, base: 'Ring', type: 'ring', rarity, name: rarity === 'unique' ? 'Stone of Jordan' : 'Ring of the Fox', level: 20, mods: [{ stat: 'life', value: 15 }], ...(at && { at }) });
/** An amulet of `rarity`. */
const amulet = (id: string, rarity: string, at?: At) => ({ id, base: 'Amulet', type: 'amulet', rarity, name: 'Amulet', level: 20, mods: [{ stat: 'life', value: 10 }], ...(at && { at }) });
/** A Small Charm of `rarity`. */
const charm = (id: string, rarity: string, at?: At) => ({ id, base: 'Small Charm', type: 'charm', rarity, name: 'Small Charm', level: 20, mods: [{ stat: 'life', value: 5 }], ...(at && { at }) });
/** A magic jewel. */
const jewel = (id: string, at?: At) => ({ id, base: 'Jewel', type: 'jewel', rarity: 'magic', name: 'Ruby Jewel', level: 30, mods: [{ stat: 'strength', value: 5 }], ...(at && { at }) });
/** A Burning Essence stack (or Larzuk's: `base`). */
const essence = (id: string, count: number, at?: At, base: string = TERROR_ESSENCE) => ({ id, base, type: 'essence', rarity: 'normal', name: base, level: 40, mods: [], ...(count > 1 && { count }), ...(at && { at }) });
/** A Horadric Codex, a quest item. */
const codex = (id: string, at?: At) => ({ id, base: 'ass', type: 'quest', rarity: 'unique', name: 'Horadric Codex', level: 0, mods: [], ...(at && { at }) });

/** Every id a save holds, wherever it lies. */
function ids(save: unknown): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const r = v as Record<string, unknown>;
    if (typeof r.id === 'string' && typeof r.base === 'string' && Array.isArray(r.mods)) out.add(r.id);
    Object.values(r).forEach(walk);
  };
  walk(save);
  return out;
}

/** The essences of `base` in a save, all stacks. */
function essences(save: Save, base = TERROR_ESSENCE): number {
  let n = 0;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const r = v as Record<string, unknown>;
    if (r.type === 'essence' && r.base === base) n += typeof r.count === 'number' ? r.count : 1;
    Object.values(r).forEach(walk);
  };
  walk([save.inventoryByClass, save.stashTabs, save.essences]);
  return n;
}

/**
 * A player whose save `dress` sets up first (put in its object, as no call does), her Terror ladder open at tier 1, and a
 * page on it. Every answer the page hears is kept (`heard`), to see no batch was refused or made again.
 */
async function player(dress?: (save: Save) => void, mode: 'softcore' | 'hardcore' = 'softcore') {
  const s = testServer({ ADMIN_KEY });
  const { body } = await signIn(s, 'junk@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const load = async (m: string = mode) => (await (await s.call('GET', `/v1/save/${m}`, { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const object = (m: string = mode) => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${m}`))![1];
  const fresh = (await load()).save;
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { [CLS]: { open: TIER, best: TIER - 1, cleared: TIER - 1, offers: [], waves: true } };
  dress?.(fresh);
  object().storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(fresh));
  const heard: { path: string; status: number | null; error?: string }[] = [];
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      const read = { status: answer.status, body: (await answer.json()) as Record<string, any> };
      heard.push({ path, status: read.status, ...(typeof read.body.error === 'string' && { error: read.body.error }) });
      return read;
    },
  });
  const loaded = await client.load(mode);
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, hooks);
  /** Camp actions on the server's save as it stands. */
  const act = async (actions: Record<string, unknown>[], m: string = mode) => {
    const { version } = await load(m);
    return (await (await s.call('POST', `/v1/save/${m}/actions`, { headers: auth, body: { base: version, actions } })).json()) as Record<string, any>;
  };
  const id = (s.db.prepare('SELECT id FROM accounts').get() as { id: string }).id;
  const admin = async (path: string, b: Record<string, unknown> = {}, key = ADMIN_KEY) => {
    const answer = await s.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${key}` }, body: { actor: 'test', account: id, ...b } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const mark = (reason = 'proven by replay: a modified client') => admin('/account/junk-loot', { reason });
  const look = async () => (await (await s.call('GET', `/v1/admin/account?id=${id}`, { headers: { authorization: `Bearer ${ADMIN_KEY}` } })).json()) as Record<string, any>;
  const rows = (sql: string, m: string = mode) => object(m).storage.db.prepare(sql).all() as Record<string, any>[];
  /** The mark as an object holds it: 0 where it has none (no marks yet, as an account that never played). */
  const junk = (m: string = mode) => (rows("SELECT name FROM sqlite_master WHERE name = 'marks'", m).length ? (rows('SELECT junk_loot FROM marks', m)[0]?.junk_loot ?? 0) : 0);
  return { server: s, client, sync, hooks, load, act, admin, mark, look, rows, junk, heard, id, mode, auth };
}
type Player = Awaited<ReturnType<typeof player>>;

/** `seconds` of still play, the server's clock moving with them. */
function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 30); i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

/**
 * The Terror tier the runs play: as the Pit (HOR-8179) a tier pays only at its boss, within what he pays there
 * (pitItemsMost 7, 12 essences, about 7,300 gold at T400), so `finds` fits.
 */
const TIER = 400;

/** A run's ticket and its client: a Terror tier run by default (TIER), where essences drop. */
async function start(p: Player, ask: Record<string, unknown> = { kind: 'terror', difficulty: 'hell', tier: TIER }) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, data: 'abc123', ...ask });
  expect(ticket.refused, 'the run starts').toBeUndefined();
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  return { run, id: ticket.run as string };
}

/** A run that plays a minute, `change` made on the game's copy (what it found), a batch sent, and ended by `end`. */
async function runWith(p: Player, change: (save: Save) => void, end = 'quit', ask?: Record<string, unknown>) {
  const { run, id } = await start(p, ask);
  play(p, run, 60);
  // A Terror tier pays only as its boss falls (HOR-8179, the Pit): he falls first.
  if ((ask?.kind ?? 'terror') === 'terror') run.event('boss', { act: 1, last: true, tier: TIER });
  change(p.sync.save);
  await run.send();
  expect(run.over, 'the batch is kept').toBeNull();
  play(p, run, 5);
  await run.finish(end);
  return { run, id };
}

/** What the run finds: a ring of each rarity, a jewel, a charm, essences onto her stack and a new one, and gold. */
function finds(save: Save) {
  save.inventoryByClass[CLS] = [
    ...(save.inventoryByClass[CLS] ?? []),
    ring('newnormaaaaaaaaa', 'normal', { x: 2, y: 0 }),
    ring('newmagicaaaaaaaa', 'magic', { x: 3, y: 0 }),
    ring('newrareaaaaaaaaa', 'rare', { x: 4, y: 0 }),
    ring('newsetaaaaaaaaaa', 'set', { x: 5, y: 0 }),
    ring('newuniqueaaaaaaa', 'unique', { x: 6, y: 0 }),
    jewel('newjewelaaaaaaaa', { x: 7, y: 0 }),
    charm('newcharmaaaaaaaa', 'magic', { x: 8, y: 0 }),
  ];
  // Five more essences onto her stack in the essences' count (HOR-8315), where a run's pickups go.
  save.essences = [essence('oldessaaaaaaaaaa', 10)];
  save.gold += 5000;
}

/** Her start: 1,000 gold, a rare ring and a magic amulet she found before, a charm in her stash, five essences. */
function before(save: Save) {
  save.gold = 1000;
  save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [ring('oldrareaaaaaaaaa', 'rare', { x: 0, y: 0 }), amulet('oldmagicaaaaaaaa', 'magic', { x: 1, y: 0 })] };
  save.essences = [essence('oldessaaaaaaaaaa', 5)];
  save.stashTabs = { ...save.stashTabs, [CLS]: [charm('oldcharmaaaaaaaa', 'magic', { x: 0, y: 0 })] };
}

const OLD = ['oldrareaaaaaaaaa', 'oldmagicaaaaaaaa', 'oldcharmaaaaaaaa', 'oldessaaaaaaaaaa'];
const KEPT = ['newnormaaaaaaaaa', 'newmagicaaaaaaaa'];
const TAKEN = ['newrareaaaaaaaaa', 'newsetaaaaaaaaaa', 'newuniqueaaaaaaa', 'newjewelaaaaaaaa', 'newcharmaaaaaaaa'];

describe('a marked account\'s run (HOR-8420)', () => {
  it('ends with its rare-or-better finds, its essences and its gold gain gone; normal and magic kept; the copy the server\'s', async () => {
    const p = await player(before);
    expect((await p.mark()).status).toBe(200);
    const { id } = await runWith(p, finds);
    const { save, hash } = await p.load();
    const held = ids(save);
    for (const it of [...OLD, ...KEPT]) expect(held.has(it), it).toBe(true);
    for (const it of TAKEN) expect(held.has(it), it).toBe(false);
    // Five essences at the start, ten found in all: back to five.
    expect(essences(save)).toBe(5);
    expect(save.gold).toBe(1000);
    // What it took, counted on the run (the items themselves are gone for good).
    expect(JSON.parse(p.rows(`SELECT junked FROM runs WHERE id = '${id}'`)[0].junked)).toEqual({ items: { rare: 1, set: 1, unique: 1, jewel: 1, charm: 1 }, essences: { [TERROR_ESSENCE]: 5 }, gold: 5000 });
    // The game's copy is the server's save: the run's end answer carried it.
    expect(await saveHash(p.sync.save)).toBe(hash);
    // No batch was refused, made again or behind.
    expect(p.heard.filter((h) => h.error)).toEqual([]);
  });

  it('starts its next run cleanly from the server\'s save, and that run plays and ends', async () => {
    const p = await player(before);
    await p.mark();
    await runWith(p, finds);
    const { run } = await start(p);
    play(p, run, 20);
    p.sync.save.gold += 300;
    await run.send();
    expect(run.over).toBeNull();
    play(p, run, 5);
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    // That run's gold gain went too, and nothing was refused or made again on the way.
    expect((await p.load()).save.gold).toBe(1000);
    expect(p.heard.filter((h) => h.error)).toEqual([]);
  });

  it('takes the same whatever ends the run: a death, a win, the page closed, the server\'s silence', async () => {
    for (const end of ['death', 'won', 'left'] as const) {
      const p = await player(before);
      await p.mark();
      await runWith(p, finds, end);
      const { save } = await p.load();
      for (const it of TAKEN) expect(ids(save).has(it), `${end}: ${it}`).toBe(false);
      for (const it of KEPT) expect(ids(save).has(it), `${end}: ${it}`).toBe(true);
      expect(save.gold, end).toBe(1000);
    }
    // Silence: the batch kept, then nothing more; the alarm ends it.
    const p = await player(before);
    await p.mark();
    const { run } = await start(p);
    play(p, run, 60);
    finds(p.sync.save);
    await run.send();
    play(p, run, 90);
    // The alarm set at the start finds it quiet less than its silence and comes again for it: then it ends.
    await p.server.fireAlarms({ silence: true });
    await p.server.fireAlarms({ silence: true });
    expect(p.rows('SELECT reason FROM runs')[0].reason).toBe('silence');
    const { save } = await p.load();
    for (const it of TAKEN) expect(ids(save).has(it), `silence: ${it}`).toBe(false);
    expect(save.gold).toBe(1000);
    // Its next run starts: the page takes the server's save first.
    const next = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: TIER, data: 'abc123' });
    expect(next.refused).toBeUndefined();
  });

  it('in Hardcore: a death buries her, takes what the stash got, locks no one, and a new hero starts', async () => {
    const p = await player((save) => {
      save.gold = 1000;
      save.stashTabs = { ...save.stashTabs, [CLS]: [ring('oldrareaaaaaaaaa', 'rare', { x: 0, y: 0 })] };
    }, 'hardcore');
    await p.mark();
    await runWith(
      p,
      (save) => {
        save.stashTabs[CLS] = [...save.stashTabs[CLS], ring('newrareaaaaaaaaa', 'rare', { x: 1, y: 0 }), ring('newmagicaaaaaaaa', 'magic', { x: 2, y: 0 })];
        save.gold += 2000;
      },
      'death',
      { kind: 'run', difficulty: 'normal', tier: null },
    );
    const { save } = await p.load();
    expect(ids(save).has('oldrareaaaaaaaaa')).toBe(true);
    expect(ids(save).has('newmagicaaaaaaaa')).toBe(true);
    expect(ids(save).has('newrareaaaaaaaaa')).toBe(false);
    expect(save.gold).toBe(1000);
    expect(p.rows('SELECT reason, locked FROM runs')[0]).toMatchObject({ reason: 'death', locked: 0 });
    // A Save and Exit in Hardcore locks no one either, and the next run starts.
    await runWith(p, (s) => (s.gold += 10), 'quit', { kind: 'run', difficulty: 'normal', tier: null });
    expect(p.rows('SELECT locked FROM runs').every((r) => r.locked === 0)).toBe(true);
    await start(p, { kind: 'run', difficulty: 'normal', tier: null });
  });

  it('pays 1 gold a sale in the camp, a shift-click or the hand put down; the page loads the server\'s save, said nothing', async () => {
    const p = await player(before);
    await p.mark();
    expect((await p.act([{ kind: 'sell', cls: CLS, item: 'oldmagicaaaaaaaa' }])).refused).toBeUndefined();
    expect((await p.load()).save.gold).toBe(1000 + JUNK_SALE_GOLD);
    const held = await p.act([
      { kind: 'pickUp', cls: CLS, item: 'oldrareaaaaaaaaa', from: { grid: 'inventory', x: 0, y: 0 } },
      { kind: 'sellHeld' },
    ]);
    expect(held.refused).toBeUndefined();
    const { save } = await p.load();
    expect(save.gold).toBe(1000 + 2 * JUNK_SALE_GOLD);
    // Onto Charsi's Buy Back page as any sale, which sells it back at her own price.
    expect(save.sold.map((s: Save) => s.item.id)).toEqual(['oldrareaaaaaaaaa', 'oldmagicaaaaaaaa']);
    // Through the game's own sync: the copy paid Charsi's price, its hash differs, and it takes the server's save.
    const q = await player(before);
    await q.mark();
    expect(q.sync.act({ kind: 'sell', cls: CLS, item: 'oldmagicaaaaaaaa' }).ok).toBe(true);
    expect(q.sync.save.gold).toBeGreaterThan(1000 + JUNK_SALE_GOLD);
    await q.sync.flush();
    await vi.waitFor(async () => expect(await saveHash(q.sync.save)).toBe((await q.load()).hash));
    expect(q.sync.save.gold).toBe(1000 + JUNK_SALE_GOLD);
    expect(q.hooks.reset).toHaveBeenCalledWith('differs');
    expect(q.hooks.trouble).not.toHaveBeenCalled();
  });

  it('prices a sale mid-run as the game does (no batch differs), and the run\'s end drops the gold it brought', async () => {
    const p = await player(before);
    await p.mark();
    const { run } = await start(p);
    play(p, run, 20);
    await run.send();
    expect(p.sync.act({ kind: 'sell', cls: CLS, item: 'oldmagicaaaaaaaa' }).ok).toBe(true);
    await p.sync.flush();
    const paid = (await p.load()).save.gold - 1000;
    expect(paid).toBeGreaterThan(JUNK_SALE_GOLD);
    play(p, run, 20);
    await run.send();
    expect(run.over).toBeNull();
    play(p, run, 5);
    await run.finish('quit');
    expect(p.heard.filter((h) => h.error)).toEqual([]);
    const { save } = await p.load();
    expect(save.gold).toBe(1000);
    // The amulet was hers before: sold, it stays on Charsi's page.
    expect(save.sold.map((s: Save) => s.item.id)).toEqual(['oldmagicaaaaaaaa']);
  });
});

describe('an account not marked (HOR-8420)', () => {
  it('keeps every find, essence and gold its run brings, and its sales pay Charsi\'s price; hidden alike', async () => {
    for (const hidden of [false, true]) {
      const p = await player(before);
      if (hidden) expect((await p.admin('/account/hide', { reason: 'looked at' })).status).toBe(200);
      const { id } = await runWith(p, finds);
      const { save } = await p.load();
      for (const it of [...OLD, ...KEPT, ...TAKEN]) expect(ids(save).has(it), `${hidden ? 'hidden' : 'active'}: ${it}`).toBe(true);
      expect(essences(save)).toBe(10);
      expect(save.gold).toBe(6000);
      expect(p.rows(`SELECT junked FROM runs WHERE id = '${id}'`)[0].junked).toBeNull();
      expect((await p.act([{ kind: 'sell', cls: CLS, item: 'oldmagicaaaaaaaa' }])).refused).toBeUndefined();
      expect((await p.load()).save.gold).toBeGreaterThan(6000 + JUNK_SALE_GOLD);
    }
  });

  // HOR-8538 (players: items and essences are lost on leaving a tier): a tier's win, the boss's pile picked up
  // after its last batch so it goes only with the end, and one of those finds put in the stash at the smith by the
  // portals meanwhile (a move naming an item the server hasn't seen yet). All of it kept; what vanished was junk loot.
  it('keeps a Terror win\'s finds, the pile picked up after its last batch and one stashed at the smith (HOR-8538)', async () => {
    const p = await player(before);
    const { run, id } = await start(p);
    play(p, run, 60);
    run.event('boss', { act: 1, last: true, tier: TIER });
    p.sync.save.inventoryByClass[CLS].push(ring('newrareaaaaaaaaa', 'rare', { x: 4, y: 0 }));
    await run.send();
    expect(run.over).toBeNull();
    play(p, run, 5);
    // The pile, on the copy alone: the stash move's base, which a batch brings the server to before the move goes.
    p.sync.save.inventoryByClass[CLS].push(ring('newuniqueaaaaaaa', 'unique', { x: 6, y: 0 }));
    expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'newuniqueaaaaaaa', page: 'personal' }).ok).toBe(true);
    play(p, run, 2);
    await p.sync.flush();
    // Then what she picked up last, the essences flown to her and the gold, which go with the end alone.
    p.sync.save.inventoryByClass[CLS].push(charm('newcharmaaaaaaaa', 'magic', { x: 8, y: 0 }));
    p.sync.save.essences = [essence('oldessaaaaaaaaaa', 10)];
    p.sync.save.gold += 5000;
    play(p, run, 1);
    await run.finish('won');
    await p.sync.flush();
    expect(run.over).toMatchObject({ reason: 'won' });
    const { save, hash } = await p.load();
    for (const it of [...OLD, 'newrareaaaaaaaaa', 'newuniqueaaaaaaa', 'newcharmaaaaaaaa']) expect(ids(save).has(it), it).toBe(true);
    expect(ids(save.stashTabs).has('newuniqueaaaaaaa')).toBe(true);
    expect(essences(save)).toBe(10);
    expect(save.gold).toBe(6000);
    expect(p.rows(`SELECT junked FROM runs WHERE id = '${id}'`)[0].junked).toBeNull();
    // The page's copy is the server's save, nothing refused, made again or behind on the way.
    expect(await saveHash(p.sync.save)).toBe(hash);
    expect(p.heard.filter((h) => h.error)).toEqual([]);
  });

  it('plays as before once junk-loot-off lifts the mark, from the next run\'s end; what it took stays taken', async () => {
    const p = await player(before);
    await p.mark();
    await runWith(p, finds);
    expect((await p.look()).accounts[0].junkLoot).toMatchObject({ on: true, actor: 'test' });
    const off = await p.admin('/account/junk-loot-off', { reason: 'lifted: found honest' });
    expect(off).toMatchObject({ status: 200, body: { junkLoot: false, was: { softcore: true, hardcore: true } } });
    expect((await p.look()).accounts[0].junkLoot).toMatchObject({ on: false, reason: 'lifted: found honest' });
    await runWith(p, (save) => {
      save.inventoryByClass[CLS] = [...save.inventoryByClass[CLS], ring('laterareaaaaaaaa', 'rare', { x: 5, y: 1 })];
      save.gold += 700;
    });
    const { save } = await p.load();
    expect(ids(save).has('laterareaaaaaaaa')).toBe(true);
    expect(ids(save).has('newrareaaaaaaaaa')).toBe(false);
    expect(save.gold).toBe(1700);
    expect((await p.act([{ kind: 'sell', cls: CLS, item: 'oldmagicaaaaaaaa' }])).refused).toBeUndefined();
    expect((await p.load()).save.gold).toBeGreaterThan(1700 + JUNK_SALE_GOLD);
  });
});

describe('the mark is a person\'s alone (HOR-8420)', () => {
  it('is set and lifted by the admin call alone: the admin key and a reason, both modes, in the log', async () => {
    const p = await player();
    expect((await p.admin('/account/junk-loot', { reason: 'x' }, 'not-the-key-0123456789abcdef0123456789')).status).toBe(404);
    expect((await p.admin('/account/junk-loot', {})).status).toBe(400);
    const marked = await p.mark('replay r1 sold gear our code picks up');
    expect(marked).toMatchObject({ status: 200, body: { account: p.id, junkLoot: true, was: { softcore: false, hardcore: false } } });
    // Both of its objects hold it, Hardcore's though it never played there.
    for (const mode of ['softcore', 'hardcore']) expect(p.junk(mode), mode).toBe(1);
    const lines = p.server.db.prepare("SELECT actor, action, account, reason FROM moderation WHERE action LIKE 'junk%'").all();
    expect(lines).toEqual([{ actor: 'test', action: 'junk-loot', account: p.id, reason: 'replay r1 sold gear our code picks up' }]);
    // A moderator's other calls leave it as it is: hiding, showing, banning and unbanning.
    const fresh = await player();
    for (const path of ['/account/hide', '/account/unhide', '/account/ban', '/account/unban']) expect((await fresh.admin(path, { reason: 'looked at' })).status, path).toBe(200);
    for (const mode of ['softcore', 'hardcore']) expect(fresh.junk(mode), mode).toBe(0);
    // The owner's tool sends it as hide-account is sent.
    expect(callFor('junk-loot', 'aABCDEFGHIJ', { reason: 'proven' }, 'owner')).toEqual({ method: 'POST', path: '/account/junk-loot', body: { actor: 'owner', reason: 'proven', account: 'aABCDEFGHIJ' } });
    expect(callFor('junk-loot-off', 'aABCDEFGHIJ', { reason: 'lifted' }, 'owner')).toEqual({ method: 'POST', path: '/account/junk-loot-off', body: { actor: 'owner', reason: 'lifted', account: 'aABCDEFGHIJ' } });
  });

  it('is written in one place, which only the moderator\'s admin route reaches; nothing automatic, nothing the game sends', () => {
    const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');
    const server = readdirSync(join(ROOT, 'online/src')).filter((f) => f.endsWith('.ts'));
    // The column is replays.ts's alone, and one statement there writes it: setJunkLoot's.
    for (const file of server) if (file !== 'replays.ts') expect(read(`online/src/${file}`), file).not.toMatch(/junk_loot/);
    const replays = read('online/src/replays.ts');
    expect(replays.match(/(UPDATE|INSERT)[^;\n]*junk_loot/g)).toHaveLength(1);
    const writer = replays.indexOf('UPDATE marks SET junk_loot');
    expect(replays.lastIndexOf('setJunkLoot(on: boolean', writer)).toBeGreaterThan(replays.lastIndexOf('\n  }\n', writer));
    // setJunkLoot is called once, by the object's `junkLoot` call; that call is asked once, by the admin route's
    // setJunkLoot, which only the /account/junk-loot routes call.
    const calls = (pattern: RegExp) => server.flatMap((file) => [...read(`online/src/${file}`).matchAll(pattern)].map(() => file));
    expect(calls(/\.setJunkLoot\(/g)).toEqual(['account.ts']);
    const account = read('online/src/account.ts');
    const call = account.indexOf('.setJunkLoot(');
    expect(account.slice(account.lastIndexOf("case '", call)).startsWith("case 'junkLoot':")).toBe(true);
    expect(calls(/op: 'junkLoot'/g).sort()).toEqual(['account.ts', 'moderation.ts']);
    const moderation = read('online/src/moderation.ts');
    expect([...moderation.matchAll(/await setJunkLoot\(/g)]).toHaveLength(1);
    expect(moderation).toMatch(/case '\/account\/junk-loot':\s*case '\/account\/junk-loot-off':\s*return json\(200, await setJunkLoot\(env/);
    // In moderation.ts the object's call is asked from inside setJunkLoot alone.
    const asked = moderation.indexOf("op: 'junkLoot'");
    expect(moderation.lastIndexOf('async function setJunkLoot(', asked)).toBeGreaterThan(moderation.lastIndexOf('\n}\n', asked));
    // The replays, the refusals, the flags, the waves, the dials and the alerts never name it, nor does the game.
    for (const file of ['replayRules.ts', 'replayCost.ts', 'alerts.ts', 'opsCheck.ts', 'boardRows.ts', 'chain.ts', 'index.ts']) expect(read(`online/src/${file}`), file).not.toMatch(/junk/i);
    // The game names it in the player's own standing alone (HOR-9453): its type in api.ts, its line in lines.ts; it sends
    // nothing that sets it.
    const naming = readdirSync(join(ROOT, 'src/game/online')).filter((file) => /junk/i.test(read(`src/game/online/${file}`)));
    expect(naming.sort()).toEqual(['api.ts', 'lines.ts']);
    const said = read('src/game/online/api.ts').match(/.*junk.*/gi)!.map((line) => line.trim());
    expect(said.every((line) => line.startsWith('*') || /^junk(Since|Why)?: /.test(line)), said.join('\n')).toBe(true);
  });

  it('is in no answer its player gets', async () => {
    const p = await player(before);
    await p.mark();
    const said: string[] = [];
    for (const path of ['/v1/save/softcore', '/v1/save/hardcore', '/v1/me', '/v1/run/softcore']) said.push(await (await p.server.call('GET', path, { headers: p.auth })).text());
    const { id } = await runWith(p, finds);
    said.push(await (await p.server.call('GET', `/v1/run/softcore/${id}`, { headers: p.auth })).text());
    for (const text of said) expect(text).not.toMatch(/junk/i);
  });
});

describe('junkRun, on the save alone (HOR-8420)', () => {
  /** A start save and an end save from it, `found` the end's changes. */
  const pair = (start: Save, found: (end: Save) => void) => {
    const end = structuredClone(start);
    found(end);
    return { start, end };
  };
  const base = (): Save => ({ gold: 500, inventoryByClass: { [CLS]: [] }, stashTabs: {}, stockByClass: {}, gambleByClass: {} });

  it('takes rare, set, unique and runeword gear, jewels and charms of any rarity; keeps normal, magic and quest items', () => {
    for (const [item, taken] of [
      [ring('r', 'normal'), false],
      [ring('r', 'magic'), false],
      [ring('r', 'rare'), true],
      [ring('r', 'set'), true],
      [ring('r', 'unique'), true],
      [{ ...ring('r', 'runeword'), type: 'weapon', base: 'Short Sword' }, true],
      [{ ...ring('r', 'crafted') }, true],
      [jewel('j'), true],
      [charm('c', 'magic'), true],
      [charm('c', 'unique'), true],
      [codex('q'), false],
      [essence('e', 3), false],
    ] as const) expect(betterThanMagic(item), `${item.type} ${item.rarity}`).toBe(taken);
  });

  it('looks wherever she holds an item: worn, put away, her hireling\'s, the hand, Charsi\'s page, a socket; never the shops', () => {
    const { start, end } = pair(
      { ...base(), inventoryByClass: { [CLS]: [{ ...ring('oldsocketed', 'magic'), sockets: 2, socketed: [jewel('oldjewel')] }] }, sold: [{ item: ring('oldsold', 'rare'), cls: CLS }] },
      (s) => {
        s.inventoryByClass[CLS][0].socketed.push(jewel('newsocketjewel'));
        s.inventoryByClass[CLS].push({ ...ring('newholder', 'rare'), socketed: [jewel('newinholder')] });
        s.equippedByClass = { [CLS]: { ring1: ring('newworn', 'unique'), ring2: ring('newwornmagic', 'magic') } };
        s.weaponSets = { [CLS]: { active: 1, weapon: { ...ring('newaway', 'set'), type: 'weapon' } } };
        s.mercs = { [CLS]: { active: 'rogue', hired: { rogue: { name: 1, picks: [], worn: { head: { ...ring('newmerc', 'rare'), type: 'head' } } } } } };
        s.cursor = { item: charm('newheld', 'magic'), cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
        s.sold.unshift({ item: ring('newsold', 'unique'), cls: CLS });
        s.uniques = [ring('newcollected', 'unique')];
        s.stockByClass = { [CLS]: [ring('shoprare', 'rare')] };
        s.gambleByClass = { [CLS]: [ring('gamblerare', 'rare')] };
        s.imbueByClass = { [CLS]: ring('imbuebase', 'normal') };
        s.inventoryByClass[CLS].push(codex('newcodex'));
      },
    );
    const out = junkRun(start, end) as { save: Save; items: Save[] };
    const left = ids(out.save);
    for (const it of ['oldsocketed', 'oldjewel', 'oldsold', 'newwornmagic', 'shoprare', 'gamblerare', 'imbuebase', 'newcodex']) expect(left.has(it), it).toBe(true);
    for (const it of ['newsocketjewel', 'newholder', 'newinholder', 'newworn', 'newaway', 'newmerc', 'newheld', 'newsold', 'newcollected']) expect(left.has(it), it).toBe(false);
    // An item taken counts once, what's socketed in it going with it.
    expect(out.items.map((it) => it.id).sort()).toEqual(['newaway', 'newcollected', 'newheld', 'newholder', 'newmerc', 'newsocketjewel', 'newsold', 'newworn']);
    // The hand and the page's entry go whole; the slots are emptied, the old item's socket too.
    expect(out.save.cursor).toBeUndefined();
    expect(out.save.sold).toEqual([{ item: ring('oldsold', 'rare'), cls: CLS }]);
    expect(out.save.equippedByClass[CLS]).toEqual({ ring2: ring('newwornmagic', 'magic') });
    expect(out.save.weaponSets[CLS]).toEqual({ active: 1 });
    expect(out.save.mercs[CLS].hired.rogue.worn).toEqual({});
    expect(out.save.inventoryByClass[CLS][0].socketed).toEqual([jewel('oldjewel')]);
    // `end` itself is never changed.
    expect(ids(end).has('newworn')).toBe(true);
  });

  it('brings her essences back to the start\'s, by kind: a new stack first, then what one grew by, then any', () => {
    // Split: her stack of 10 split into 6 and a new 4, and 5 found onto the 6: 15 in all, 5 past the start.
    let { start, end } = pair({ ...base(), inventoryByClass: { [CLS]: [essence('a', 10)] } }, (s) => {
      s.inventoryByClass[CLS] = [essence('a', 11), essence('b', 4)];
    });
    let out = junkRun(start, end) as { save: Save; essences: Record<string, number> };
    expect(out.save.inventoryByClass[CLS]).toEqual([essence('a', 10)]);
    expect(out.essences).toEqual({ [TERROR_ESSENCE]: 5 });
    // Larzuk's apart from the Burning ones; a stack of hers that fell is never made up for.
    ({ start, end } = pair({ ...base(), stashTabs: { [CLS]: [essence('l', 2, undefined, ESSENCE), essence('t', 7)] } }, (s) => {
      s.stashTabs[CLS] = [essence('l', 3, undefined, ESSENCE), essence('t', 3)];
      s.inventoryByClass[CLS] = [essence('n', 2)];
    }));
    out = junkRun(start, end);
    expect(out.essences).toEqual({ [ESSENCE]: 1 });
    expect(out.save.stashTabs[CLS]).toEqual([essence('l', 2, undefined, ESSENCE), essence('t', 3)]);
    expect(out.save.inventoryByClass[CLS]).toEqual([essence('n', 2)]);
  });

  it('holds gold to the start\'s, never raising it, and changes nothing where the run brought nothing', () => {
    const { start, end } = pair(base(), (s) => (s.gold = 200));
    expect(junkRun(start, end)).toMatchObject({ items: [], essences: {}, gold: 0 });
    expect(junkRun(start, end).save.gold).toBe(200);
    const more = pair(base(), (s) => (s.gold = 900));
    expect(junkRun(more.start, more.end)).toMatchObject({ gold: 400, save: { gold: 500 } });
    const sale = { gold: 900 };
    junkSale({ gold: 500 }, sale);
    expect(sale.gold).toBe(500 + JUNK_SALE_GOLD);
    const none = { gold: 500 };
    junkSale({ gold: 500 }, none);
    expect(none.gold).toBe(500);
  });
});
