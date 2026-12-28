// The beta's players' own sim packs and the moderator's seed (HOR-8709, beta.ts). A beta tester's extraction (batch/next's
// extractor) has a game data hash no pack on the server had, so every run start was refused `no_simulation`: the game
// sends its own pack, which the server keeps under that hash once its files hash so, never over another, a few a day an
// account; and the start passes. The owner's test save, with no live save behind it, is seeded by the admin key. Both on
// the beta server alone: anywhere else no such call, before the body is read.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PACKS_A_DAY } from '../src/beta.ts';
import { fakeBucket, itemStats, signIn, testServer } from './fakes.ts';

type Pack = { format: string; kind: string; id: string; files: Record<string, string>; sizes: Record<string, [number, number]> };
// The game's own pack builder, by a path the type-check doesn't follow (fakes.ts says why).
const simPack = '../../src/game/simPack.ts';
const { packOf } = (await import(simPack)) as { packOf(files: { path: string; bytes(): Promise<Uint8Array> }[]): Promise<Pack> };

const HERO = JSON.parse(readFileSync(new URL('../../tools/harness/heroes/sorceress-terror.json', import.meta.url).pathname, 'utf8')).checkpoint as Record<string, any>;
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
const text = (s: string) => new TextEncoder().encode(s);

/** A small extraction's pack: two data files, a manifest and a picture; `extra` adds a file outside the data hash. */
async function pack(monsters = '{"zombie":1}', extra?: string): Promise<Pack> {
  return packOf([
    { path: 'monsters.json', bytes: async () => text(monsters) },
    { path: 'items.json', bytes: async () => text('{"sword":2}') },
    { path: 'sprites/zombie.json', bytes: async () => text('{"frames":8}') },
    ...(extra ? [{ path: 'extra.json', bytes: async () => text(extra) }] : []),
    { path: 'sprites/zombie/0.png', bytes: async () => png(96, 80) },
  ]);
}
const gz = (bundle: unknown) => new Uint8Array(gzipSync(JSON.stringify(bundle)));

async function tester(env: Parameters<typeof testServer>[0] = {}) {
  const tables = fakeBucket({ 'itemstats.json': JSON.stringify(itemStats()) });
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ BETA_COPY: 'on', TABLES: tables, RUNS: runs, ADMIN_KEY: ADMIN, ...env });
  const { body } = await signIn(server, 'tester@example.com', { session: 'bearer', name: 'Tester' });
  const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' };
  const send = (data: string, bytes: Uint8Array, type = 'application/gzip') => server.call('POST', `/v1/beta/pack?data=${data}`, { headers: { ...auth, 'content-type': type }, body: bytes });
  const start = async (data: string, key = 'k0123456789abcde') => {
    const { version, hash } = (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; hash: string };
    return server.call('POST', '/v1/run/softcore/start', { headers: auth, body: { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data, version, hash, key } });
  };
  return { server, tables, auth, send, start, account: body.account as { id: string; name: string } };
}

describe("the beta's players' own sim packs (HOR-8709)", () => {
  it("keeps a pack whose files are the start's game data, and the start passes then", async () => {
    const t = await tester();
    const p = await pack();
    const refused = await t.start(p.id);
    expect(refused.status).toBe(426);
    expect(((await refused.json()) as { why: string }).why).toBe('no_simulation');
    const bytes = gz(p);
    const answer = await t.send(p.id, bytes);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ data: p.id, stored: true });
    expect(t.tables.objects.get(`sim/${p.id}.pack.gz`)).toEqual(bytes);
    const started = await t.start(p.id, 'k0123456789abcdf');
    expect(started.status, await started.clone().text()).toBe(200);
  });

  it('never replaces a pack it holds: answered as held, unread, its bytes as they were', async () => {
    const t = await tester();
    const first = await pack('{"zombie":1}');
    const before = gz(first);
    expect((await t.send(first.id, before)).status).toBe(200);
    // Another extraction of the same data (a file outside the hash differs): the first stays.
    const other = await pack('{"zombie":1}', '{"other":true}');
    expect(other.id).toBe(first.id);
    const again = await t.send(other.id, gz(other));
    expect(await again.json()).toEqual({ data: first.id, stored: false, held: true });
    expect(t.tables.objects.get(`sim/${first.id}.pack.gz`)).toEqual(before);
    // Nor one put by a beta update.
    t.tables.objects.set('sim/00000000000000aa.pack.gz', text('the update put it'));
    const held = await t.send('00000000000000aa', text('not even gzip'));
    expect(held.status).toBe(200);
    expect(new TextDecoder().decode(t.tables.objects.get('sim/00000000000000aa.pack.gz'))).toBe('the update put it');
  });

  it("refuses a pack whose files aren't the game data it names, keeping nothing", async () => {
    const t = await tester();
    const p = await pack();
    const elsewhere = (await pack('{"zombie":2}')).id;
    // The call names other data than its files.
    const named = await t.send(elsewhere, gz(p));
    expect(named.status).toBe(400);
    expect(((await named.json()) as { error: string; hash: string })).toMatchObject({ error: 'wrong_hash', hash: p.id });
    // The pack's own id lies about its files.
    const lying = await t.send(elsewhere, gz({ ...p, id: elsewhere }));
    expect(((await lying.json()) as { error: string }).error).toBe('wrong_hash');
    expect([...t.tables.objects.keys()].filter((key) => key.startsWith('sim/'))).toEqual([]);
  });

  it("refuses what isn't a sim pack the replay box could take", async () => {
    const t = await tester();
    const p = await pack();
    const cases: [Uint8Array, string][] = [
      [text('not gzip'), 'bad_pack'],
      [gz([1, 2]), 'bad_pack'],
      [gz({ ...p, kind: 'build' }), 'bad_pack'],
      [gz({ ...p, files: { ...p.files, 'd2/../../etc/x.json': 'e30=' } }), 'bad_pack'],
      [gz({ ...p, sizes: { 'd2/a.png': [1, 'x'] } }), 'bad_pack'],
    ];
    for (const [bytes, error] of cases.slice(0, PACKS_A_DAY)) {
      const answer = await t.send(p.id, bytes);
      expect(answer.status).toBe(400);
      expect(((await answer.json()) as { error: string }).error).toBe(error);
    }
  });

  it(`takes ${PACKS_A_DAY} a day an account, and wants gzip, a session and a body inside its most`, async () => {
    const t = await tester();
    for (let i = 0; i < PACKS_A_DAY; i++) expect((await t.send((await pack(`{"n":${i}}`)).id, gz(await pack(`{"n":${i}}`)))).status).toBe(200);
    const more = await pack('{"n":99}');
    const limited = await t.send(more.id, gz(more));
    expect(limited.status).toBe(429);
    t.server.advance(24 * 3_600_000);
    expect((await t.send(more.id, gz(more), 'application/json')).status).toBe(415);
    expect((await t.server.call('POST', `/v1/beta/pack?data=${more.id}`, { headers: { 'x-d2s-build': 'dev', 'content-type': 'application/gzip' }, body: gz(more) })).status).toBe(401);
    expect((await t.send(more.id, new Uint8Array(7 * 1024 * 1024))).status).toBe(413);
    expect((await t.send('nothex', gz(more))).status).toBe(400);
  });

  it('is no call at all on live, on the candidate, or with BETA_COPY off, whatever the body', async () => {
    const p = await pack();
    for (const env of [{ ENVIRONMENT: 'live' }, { ENVIRONMENT: 'candidate' }, { BETA_COPY: undefined }, { BETA_COPY: 'off' }]) {
      const t = await tester(env);
      const answer = await t.send(p.id, gz(p));
      expect(answer.status, JSON.stringify(env)).toBe(404);
      expect(((await answer.json()) as { error: string }).error).toBe('not_found');
      expect((await t.send(p.id, text('not even a pack'))).status).toBe(404);
      expect(t.tables.objects.has(`sim/${p.id}.pack.gz`)).toBe(false);
    }
  });
});

describe("the beta's seed of a save by the moderator (HOR-8709)", () => {
  const seed = (t: Awaited<ReturnType<typeof tester>>, body: Record<string, unknown>, key = ADMIN) =>
    t.server.call('POST', '/v1/admin/beta-seed', { headers: { authorization: `Bearer ${key}` }, body: { reason: 'the owner\'s test save', mode: 'softcore', save: HERO, ...body } });
  const load = async (t: Awaited<ReturnType<typeof tester>>) => (await (await t.server.call('GET', '/v1/save/softcore', { headers: t.auth })).json()) as { version: number; save: Record<string, any> };

  it('replaces the account\'s save, named by its name or its id, and logs it', async () => {
    const t = await tester();
    await t.server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...t.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: 777 } });
    const byName = await seed(t, { account: t.account.name.toUpperCase() });
    expect(byName.status, await byName.clone().text()).toBe(200);
    expect(await byName.json()).toMatchObject({ account: t.account.id, mode: 'softcore', copied: true, replaced: { gold: 777 } });
    const loaded = await load(t);
    expect(loaded.save.terror).toEqual(HERO.terror);
    expect(loaded.save.gold).toBe(HERO.gold);
    expect((await seed(t, { account: t.account.id })).status).toBe(200);
    const log = t.server.db.prepare("SELECT account, mode, reason FROM moderation WHERE action = 'beta-seed'").all();
    expect(log).toEqual([
      { account: t.account.id, mode: 'softcore', reason: "the owner's test save" },
      { account: t.account.id, mode: 'softcore', reason: "the owner's test save" },
    ]);
  });

  it("brings an older save up to the beta's version", async () => {
    const t = await tester();
    const fresh = (await load(t)).save;
    expect((await seed(t, { account: t.account.id, save: { ...HERO, version: fresh.version - 2 } })).status).toBe(200);
    expect((await load(t)).save.version).toBe(fresh.version);
  });

  it("refuses an account it can't find, the other mode's save, no reason, or a newer save", async () => {
    const t = await tester();
    expect((await seed(t, { account: 'Nobody' })).status).toBe(404);
    expect((await seed(t, { account: t.account.id, mode: 'hardcore' })).status).toBe(400);
    expect((await seed(t, { account: t.account.id, reason: '' })).status).toBe(400);
    expect((await seed(t, { account: t.account.id, save: { ...HERO, version: 9999 } })).status).toBe(400);
  });

  it('is no call at all without the admin key, on live, the candidate, or with BETA_COPY off', async () => {
    const t = await tester();
    expect((await seed(t, { account: t.account.id }, 'wrong-key-wrong-key-wrong-key-wrong-key')).status).toBe(404);
    for (const env of [{ ENVIRONMENT: 'live' }, { ENVIRONMENT: 'candidate' }, { BETA_COPY: 'off' }]) {
      const off = await tester(env);
      const answer = await seed(off, { account: off.account.id });
      expect(answer.status, JSON.stringify(env)).toBe(404);
      expect(((await answer.json()) as { error: string }).error).toBe('not_found');
    }
  });
});
