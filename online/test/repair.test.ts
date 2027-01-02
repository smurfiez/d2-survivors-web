// A moderator's repairs with no deploy (repair.ts; the owner's 28 Nov: restarting the server for three or four players
// is not good): a run's state whole (`run/state`), a run's fields from a whitelist (`run/repair`), and one hero put back
// from a backup with the rest of the save as it stands (`account/restore-hero`). Each a dry run unless told to apply,
// done inside the account object, logged with what it replaced. Through the Worker's handler on fakes.ts, with the
// game's own run client playing as in replays.test.ts, and the endgame's real save (tests/fixtures/rollback).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { rules } from '../src/rules.ts';
import { stableJson } from '../src/saveHash.ts';
import { HERO_FIELDS, heroParts, LEFT_BY_CLASS, planRepair, restoreHeroPlan, unkept, withoutHero } from '../src/repair.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const OTHER = 'necromancer';
const STILL = { move: { x: 0, y: 0 } };
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const DAY = 24 * 3600_000;
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };
/** The endgame's save, as its own code wrote it (tests/rollbackFixture.test.ts): a Hell sorceress, her gear, mercenary, Terror, The Siege, a craft. */
const ENDGAME = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'tests', 'fixtures', 'rollback', 'endgame-save.json'), 'utf8')) as Save;
/** A real necromancer hero for the other class (tools/harness/heroes/necromancer-hell.json), migrated by the game itself. */
const NECRO = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'tools', 'harness', 'heroes', 'necromancer-hell.json'), 'utf8')).checkpoint as Save;
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const item = (id: string, at?: { x: number; y: number }) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [], ...(at && { at }) });

let service: (job: ReplayJob) => Partial<ReplayVerdict> = () => ({});

/** A server whose logs go to a bucket and whose replays go to a stood-in service (replays.test.ts's). */
function server() {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN });
  const before = globalThis.fetch;
  const held = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...held] });
    if (init.method === 'PUT' && path.startsWith('/builds/')) {
      held.add(path.slice('/builds/'.length));
      return Response.json({ ok: true });
    }
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      return Response.json({ v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...service(job) } satisfies ReplayVerdict);
    }
    return new Response('no', { status: 404 });
  });
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      const { batch } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  return { ...s, runs, queue, deliver };
}

async function player(mode: 'softcore' | 'hardcore' = 'hardcore') {
  const s = server();
  const { body } = await signIn(s, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  const id = body.account.id;
  const line = { up: true };
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      if (!line.up) return { status: null, body: {} };
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const rows = (sql: string, ...args: (string | number | null)[]) => object().storage.db.prepare(sql).all(...args) as Record<string, any>[];
  const call = async (method: string, path: string, sent?: unknown, headers: Record<string, string> = {}) => {
    const answer = await s.call(method, path, { headers: { ...auth, ...headers }, ...(sent !== undefined && { body: sent }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const admin = async (method: 'GET' | 'POST', path: string, sent?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(sent && { body: { actor: 'test', reason: 'the test', ...sent } }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const logged = (action: string) => s.db.prepare('SELECT action, account, mode, run, reason FROM moderation WHERE action = ?').all(action) as Record<string, unknown>[];
  const locked = async () => (await call('GET', `/v1/run/${mode}`)).body.locked as unknown[];
  const saveNow = async () => (await call('GET', `/v1/save/${mode}`)).body as { version: number; save: Save };
  return { server: s, id, client, sync, line, mode, rows, call, admin, logged, locked, saveNow };
}
type Player = Awaited<ReturnType<typeof player>>;

async function startRun(p: Player) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  return run;
}

function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

function gain(save: Save, { xp = 0, items = [] as Save[] } = {}) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += xp;
  save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), ...items];
}

/** A Hardcore hero whose PC died mid-run: one batch kept, then silence, so the tail rule locks her and no tail ever comes. */
async function lockedHero(p: Player) {
  const run = await startRun(p);
  play(p, run, 30);
  gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
  await run.send();
  p.line.up = false;
  play(p, run, 70);
  await p.server.fireAlarms({ silence: true });
  p.line.up = true;
  expect(await p.locked()).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
  return run.ticket.run as string;
}

describe("a run's state (run-state)", () => {
  it('says everything that decides what happens next, and the repairs it takes: a locked hero waiting for a tail that never comes', async () => {
    const p = await player();
    const run = await lockedHero(p);
    const state = await p.admin('GET', `/run/state?run=${run}&account=${p.id}&mode=hardcore`);
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({
      account: p.id,
      mode: 'hardcore',
      run,
      cls: CLS,
      state: 'ended',
      reason: 'silence',
      locked: true,
      replay: 'waiting',
      proof: null,
      tail: { stored: null },
      logs: 'r2',
      batches: { count: 1, kept: 0, held: 0 },
      jobs: [],
      classLocked: [],
      laterRuns: 0,
      open: null,
      repairs: ['locked=0,replay=alive'],
    });
    expect(state.body.restAt - state.body.lockedSince).toBe(24 * 3600_000);
    // Read-only: nothing logged but the lock's own line (HOR-9443, as the run ended), nothing changed.
    expect(p.server.db.prepare("SELECT actor, action FROM moderation").all()).toEqual([{ actor: 'runs', action: 'locked' }]);
    expect(await p.locked()).toHaveLength(1);
    expect((await p.admin('GET', `/run/state?run=rNOSUCHRUN0000000&account=${p.id}&mode=hardcore`)).status).toBe(404);
  });
});

describe("a run's fields repaired (repair-run)", () => {
  const repair = (p: Player, run: string, set: Record<string, unknown>, apply = false) => p.admin('POST', '/run/repair', { run, account: p.id, mode: p.mode, set, apply, reason: 'her PC died, the box down' });
  const row = (p: Player, run: string) => p.rows('SELECT * FROM runs WHERE id = ?', run)[0];

  it('a dry run changes nothing; applied, it unlocks her as she stood, logs the old values, and she plays again', async () => {
    const p = await player();
    const run = await lockedHero(p);
    const before = row(p, run);
    const saveBefore = await p.saveNow();
    const dry = await repair(p, run, { locked: 0, replay: 'alive' });
    expect(dry).toEqual({ status: 200, body: { run, cls: CLS, applied: false, from: { locked: 1, replay: 'waiting' }, to: { locked: 0, replay: 'alive' } } });
    expect(row(p, run)).toEqual(before);
    expect(p.logged('repair-run')).toEqual([]);
    expect(await p.locked()).toHaveLength(1);
    const done = await repair(p, run, { locked: '0', replay: 'alive' }, true);
    expect(done.body).toMatchObject({ applied: true, from: { locked: 1, replay: 'waiting' }, to: { locked: 0, replay: 'alive' } });
    // Exactly the named fields.
    expect(row(p, run)).toEqual({ ...before, locked: 0, replay: 'alive' });
    expect(p.logged('repair-run')).toEqual([{ action: 'repair-run', account: p.id, mode: 'hardcore', run, reason: 'locked 1->0, replay waiting->alive: her PC died, the box down' }]);
    // Her save as it stood: the batch kept, nothing more; no silent end counted.
    const saveAfter = await p.saveNow();
    expect(saveAfter.save).toEqual(saveBefore.save);
    expect(p.rows('SELECT run FROM silent_ends')).toEqual([]);
    expect(await p.locked()).toEqual([]);
    // She starts a new run.
    p.sync.save = saveAfter.save;
    const next = await startRun(p);
    expect(next.ticket.run).toEqual(expect.any(String));
  });

  it('is undone by locking her again, as the run left her, until her class plays on', async () => {
    const p = await player();
    const run = await lockedHero(p);
    const before = row(p, run);
    await repair(p, run, { locked: 0, replay: 'alive' }, true);
    const state = await p.admin('GET', `/run/state?run=${run}&account=${p.id}&mode=hardcore`);
    expect(state.body.repairs).toEqual(['locked=1,replay=waiting']);
    // Her tail isn't stored: `tail` refused.
    expect((await repair(p, run, { locked: 1, replay: 'tail' }, true)).body.error).toBe('no_tail');
    expect((await repair(p, run, { locked: 1, replay: 'waiting' }, true)).body).toMatchObject({ applied: true, from: { locked: 0, replay: 'alive' }, to: { locked: 1, replay: 'waiting' } });
    expect(row(p, run)).toEqual(before);
    expect(await p.locked()).toEqual([expect.objectContaining({ run, replay: 'waiting' })]);
    // Unlocked again and a run played since: locking her now would freeze a hero who moved on.
    await repair(p, run, { locked: 0, replay: 'alive' }, true);
    p.sync.save = (await p.saveNow()).save;
    const next = await startRun(p);
    play(p, next, 5);
    await next.send();
    await next.finish('quit');
    expect(await repair(p, run, { locked: 1, replay: 'waiting' })).toMatchObject({ status: 409, body: { error: 'played_since' } });
    expect(p.logged('repair-run')).toHaveLength(3);
  });

  it('refuses any other field, value or combination, and a run its state refuses: nothing changed or logged', async () => {
    const p = await player();
    const run = await lockedHero(p);
    const before = row(p, run);
    const refused = async (set: Record<string, unknown>, status: number, error: string, says?: RegExp) => {
      const answer = await repair(p, run, set, true);
      expect(answer).toMatchObject({ status, body: { error } });
      if (says) expect(answer.body.message).toMatch(says);
    };
    await refused({ proof: 'checking' }, 400, 'field', /replay-run/);
    await refused({ proof: null, locked: 0 }, 400, 'field');
    await refused({ hidden: 0 }, 400, 'field', /unhide-run/);
    await refused({ gold: 1e6 }, 400, 'field', /grants progress/);
    await refused({ state: 'ended' }, 400, 'field');
    await refused({ locked: 0, replay: 'died' }, 400, 'value', /LAY TO REST/);
    await refused({ locked: 2, replay: 'alive' }, 400, 'value');
    await refused({ locked: 0 }, 400, 'combination');
    await refused({ replay: 'alive' }, 400, 'combination');
    await refused({ locked: 0, replay: 'waiting' }, 400, 'combination');
    await refused({}, 400, 'no_fields');
    await refused({ locked: 1, replay: 'waiting' }, 409, 'locked');
    expect(row(p, run)).toEqual(before);
    expect(p.logged('repair-run')).toEqual([]);
    // A run that locks no one, and Softcore's.
    await repair(p, run, { locked: 0, replay: 'alive' }, true);
    await refused({ locked: 0, replay: 'alive' }, 409, 'not_locked');
    const soft = await player('softcore');
    const sr = await startRun(soft);
    play(soft, sr, 5);
    await sr.send();
    await sr.finish('quit');
    expect(await repair(soft, sr.ticket.run, { locked: 0, replay: 'alive' }, true)).toMatchObject({ status: 409, body: { error: 'not_hardcore' } });
  });

  it("never locks again a hero whose tail's replay settled her", async () => {
    const p = await player();
    const run = await lockedHero(p);
    p.server.env.ADMIN_KEY = ADMIN;
    expect((await p.admin('POST', '/run/free-locked', { run, account: p.id, mode: 'hardcore' })).status).toBe(200);
    service = () => ({ died: null, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(row(p, run)).toMatchObject({ locked: 0, replay: 'alive' });
    expect(await repair(p, run, { locked: 1, replay: 'waiting' })).toMatchObject({ status: 409, body: { error: 'replayed' } });
  });
});

describe('the whitelist, against the code that reads it', () => {
  it('takes only the combinations runs.ts and replays.ts write', () => {
    const sql = { exec: () => ({ toArray: () => [], one: () => ({ n: 0 }) }) } as unknown as SqlStorage;
    const run = { id: 'rAAAAAAAAAAAAAAAA', cls: CLS, state: 'ended', reason: 'silence', started: 1, ended: 2, last: 2, locked: 1, replay: 'tail' };
    expect(planRepair(sql, 'hardcore', run, { locked: '0', replay: 'alive' }, true)).toEqual({ from: { locked: 1, replay: 'tail' }, to: { locked: 0, replay: 'alive' } });
    // A run the tail rule never locked (a death, a quit) is never locked by hand.
    for (const reason of ['death', 'quit', 'won']) expect(() => planRepair(sql, 'hardcore', { ...run, locked: 0, replay: 'alive', reason }, { locked: '1', replay: 'tail' }, true)).toThrow(/never locked/);
    // A buried hero is never locked again.
    expect(() => planRepair(sql, 'hardcore', { ...run, locked: 0, replay: 'died' }, { locked: '1', replay: 'tail' }, true)).toThrow(/unlocked alive/);
  });
});

// ——— restore-hero ———

/** Every item id under `v`, rewritten by `f` (a second hero's copy of the sorceress's, ids of their own). */
function reId(v: unknown, f: (id: string) => string): unknown {
  if (Array.isArray(v)) return v.map((x) => reId(x, f));
  if (!v || typeof v !== 'object') return v;
  const out: Save = {};
  for (const [k, x] of Object.entries(v)) out[k] = k === 'id' && typeof x === 'string' && typeof (v as Save).base === 'string' ? f(x) : reId(x, f);
  return out;
}

/**
 * The endgame's real save with two heroes: the sorceress as its code wrote her, and a necromancer her copy (every item
 * id its own), each with things in her bag and her own stash tab, and a shared tab. `mode` 'hc' for Hardcore's.
 */
function twoHeroes(hc = false): Save {
  const save = structuredClone(ENDGAME);
  const flip = (id: string) => `n${id.slice(1)}`;
  for (const field of HERO_FIELDS) if (save[field]?.[CLS] !== undefined) save[field][OTHER] = reId(structuredClone(save[field][CLS]), flip);
  save.inventoryByClass[CLS] = [...save.inventoryByClass[CLS], item('sorcbag0000000aa', { x: 3, y: 0 })];
  save.inventoryByClass[OTHER] = [...save.inventoryByClass[OTHER], item('necrbag0000000aa', { x: 3, y: 0 })];
  save.stashTabs = { [CLS]: [item('sorctab0000000aa', { x: 0, y: 0 })], [OTHER]: [item('necrtab0000000aa', { x: 0, y: 0 })], shared1: [item('shared00000000aa', { x: 0, y: 0 })] };
  // Her hero copy has the sorceress's build, which the game's own reader refuses for a necromancer: give the other class a real one.
  const necro = rules().upgrade(structuredClone(NECRO), new Map()) as Save;
  if (necro.heroes?.[OTHER]) save.heroes[OTHER] = necro.heroes[OTHER];
  else delete save.heroes[OTHER];
  if (hc) save.mode = 'hc';
  return save;
}

/** The sorceress damaged (a bug's): her level and gear gone, her bag emptied, and the save's other changes since. */
function damaged(save: Save): Save {
  const s = structuredClone(save);
  s.heroes[CLS].kept.build.level = 1;
  if (s.heroes[CLS].kept.run) s.heroes[CLS].kept.run.level = 1;
  delete s.heroes[CLS].run;
  s.equippedByClass[CLS] = {};
  s.inventoryByClass[CLS] = [item('sorcnew0000000aa', { x: 0, y: 0 })];
  // Since the backup: the other hero found something, the save's gold moved, a shared tab changed.
  s.inventoryByClass[OTHER] = [...s.inventoryByClass[OTHER], item('necrnew0000000aa', { x: 5, y: 0 })];
  s.gold = 123_456;
  s.stashTabs.shared1 = [...s.stashTabs.shared1, item('shared11111111aa', { x: 2, y: 0 })];
  return s;
}

describe('one hero put back from a backup (restore-hero)', () => {
  it("round-trips the endgame's real save through the game's own reader: her fields as written, the rest as it stood", async () => {
    const backup = twoHeroes();
    const current = damaged(backup);
    const plan = restoreHeroPlan(current, backup, CLS, rules().classes);
    expect(heroParts(plan.save, CLS)).toEqual(heroParts(backup, CLS));
    expect(stableJson(withoutHero(plan.save, CLS))).toBe(stableJson(withoutHero(current, CLS)));
    expect(unkept(plan.save, current, backup, CLS, (s) => rules().upgrade(s, new Map()))).toEqual([]);
    // Both saves untouched.
    expect(current.equippedByClass[CLS]).toEqual({});
  });

  it('holds its lists against the save: every field by class is put back or left, by name', () => {
    const text = readFileSync(join(import.meta.dirname, '..', '..', 'src', 'game', 'meta.ts'), 'utf8');
    const body = /export interface Save \{([\s\S]*?)\n\}/.exec(text)![1];
    const byClass = [...body.matchAll(/^ {2}(\w+)\??: Partial<Record<ClassName,/gm)].map((m) => m[1]).sort();
    expect([...HERO_FIELDS, ...LEFT_BY_CLASS].sort()).toEqual(byClass);
  });

  async function restoring(mode: 'softcore' | 'hardcore' = 'softcore', save = twoHeroes(mode === 'hardcore')) {
    const p = await player(mode);
    await p.call('POST', `/v1/save/${mode}/smoke-save`, { save }, SMOKE);
    p.server.advance(DAY);
    // The day's first call backs the save up as it stands.
    await p.call('GET', `/v1/save/${mode}`);
    return { p, day: await backupDay(p) };
  }
  /** The day of the save's latest backup, as the server lists it. */
  const backupDay = async (p: Player) => {
    const listed = (await p.admin('GET', `/backups?id=${p.id}`)).body.backups[p.mode] as { day: string }[];
    expect(listed.length).toBeGreaterThan(0);
    return listed[0].day;
  };
  const restore = (p: Player, from: string, extra: Record<string, unknown> = {}) => p.admin('POST', '/account/restore-hero', { account: p.id, mode: p.mode, hero: CLS, from, reason: 'a bug took her gear', ...extra });

  it('a dry run says what it would change and changes nothing; applied, she is the backup\'s and every other byte as it stood', async () => {
    const { p, day } = await restoring();
    const now = damaged((await p.saveNow()).save);
    await p.call('POST', '/v1/save/softcore/smoke-save', { save: now }, SMOKE);
    const before = await p.saveNow();
    const dry = await restore(p, day);
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({
      applied: false,
      hero: CLS,
      level: { now: 1, backup: ENDGAME.heroes[CLS].kept.run?.level ?? ENDGAME.heroes[CLS].kept.build.level },
      gear: { now: {}, backup: expect.objectContaining({ weapon: 'The Oculus' }) },
      items: { lost: [{ id: 'sorcnew0000000aa', name: 'Short Sword' }], elsewhere: [] },
      shared: { gold: 123_456 },
      others: [OTHER],
      blockers: [],
    });
    expect(dry.body.items.back).toEqual(expect.arrayContaining([{ id: 'sorcbag0000000aa', name: 'Short Sword' }, expect.objectContaining({ name: 'The Oculus' })]));
    expect(dry.body.changed).toEqual(expect.arrayContaining(['equippedByClass', 'heroes', 'inventoryByClass']));
    expect(await p.saveNow()).toEqual(before);
    expect(p.logged('restore-hero')).toEqual([]);
    const done = await restore(p, day, { apply: true });
    expect(done.body).toMatchObject({ applied: true, version: before.version + 1, undo: expect.stringMatching(/^before-restore-\d{13}$/) });
    const after = await p.saveNow();
    const backup = twoHeroes();
    expect(heroParts(after.save, CLS)).toEqual(heroParts(backup, CLS));
    // The other hero and everything shared, byte for byte as they stood (her damage's new item gone with it).
    expect(heroParts(after.save, OTHER)).toEqual(heroParts(before.save, OTHER));
    expect(stableJson(withoutHero(after.save, CLS))).toBe(stableJson(withoutHero(before.save, CLS)));
    expect(after.save.gold).toBe(123_456);
    expect(p.logged('restore-hero')).toEqual([{ action: 'restore-hero', account: p.id, mode: 'softcore', run: null, reason: `${CLS} from ${day} (undo: --from ${done.body.undo}): a bug took her gear` }]);
    // A page on the old version is told its copy is stale.
    const stale = await p.call('POST', '/v1/save/softcore/actions', { base: before.version, actions: [{ kind: 'putBack' }] });
    expect(stale.body.refused).toEqual({ at: 0, error: 'stale' });
    // Undone from the save it replaced: she's as she was before it.
    expect((await restore(p, done.body.undo, { apply: true })).status).toBe(200);
    expect(heroParts((await p.saveNow()).save, CLS)).toEqual(heroParts(before.save, CLS));
  });

  it('never puts an item back twice: one moved to a shared tab since is listed, refused, and left there with --leave-elsewhere', async () => {
    const { p, day } = await restoring();
    const now = damaged((await p.saveNow()).save);
    now.stashTabs.shared1 = [...now.stashTabs.shared1, { ...item('sorcbag0000000aa'), at: { x: 6, y: 0 } }];
    await p.call('POST', '/v1/save/softcore/smoke-save', { save: now }, SMOKE);
    const before = await p.saveNow();
    const dry = await restore(p, day);
    expect(dry.body.items.elsewhere).toEqual([{ id: 'sorcbag0000000aa', name: 'Short Sword', where: 'stashTabs.shared1' }]);
    expect(dry.body.blockers).toEqual([expect.objectContaining({ error: 'items_elsewhere' })]);
    expect(await restore(p, day, { apply: true })).toMatchObject({ status: 409, body: { error: 'items_elsewhere' } });
    expect(await p.saveNow()).toEqual(before);
    expect((await restore(p, day, { apply: true, leaveElsewhere: true })).status).toBe(200);
    const after = (await p.saveNow()).save;
    const count = JSON.stringify(after).split('"sorcbag0000000aa"').length - 1;
    expect(count).toBe(1);
    expect(after.stashTabs.shared1.map((i: Save) => i.id)).toContain('sorcbag0000000aa');
  });

  it('refuses while a run is open, a hero the backup lacks, and an unknown class or day', async () => {
    const { p, day } = await restoring();
    expect(await p.admin('POST', '/account/restore-hero', { account: p.id, mode: 'softcore', hero: 'barbarian', from: day, reason: 'r' })).toMatchObject({ status: 404, body: { error: 'no_hero' } });
    expect(await p.admin('POST', '/account/restore-hero', { account: p.id, mode: 'softcore', hero: 'wizard', from: day, reason: 'r' })).toMatchObject({ status: 400, body: { error: 'hero' } });
    expect(await restore(p, '2020-01-01')).toMatchObject({ status: 404, body: { error: 'no_backup', backups: [day] } });
    p.sync.save = (await p.saveNow()).save;
    p.sync.version = (await p.saveNow()).version;
    await startRun(p);
    const dry = await restore(p, day);
    expect(dry.body.blockers).toEqual([expect.objectContaining({ error: 'run_open' })]);
    expect(await restore(p, day, { apply: true })).toMatchObject({ status: 409, body: { error: 'run_open' } });
    expect(p.logged('restore-hero')).toEqual([]);
  });

  it('never undoes a Hardcore death: a hero whose class died since the backup is refused', async () => {
    const p = await player('hardcore');
    // Her first run kept, a day on (the save backed up with her in it), then a run of hers that dies.
    const first = await startRun(p);
    play(p, first, 10);
    gain(p.sync.save, { xp: 50, items: [item('hcfirst00000000a')] });
    await first.send();
    await first.finish('quit');
    p.server.advance(DAY);
    await p.call('GET', '/v1/save/hardcore');
    const day = await backupDay(p);
    p.sync.save = (await p.saveNow()).save;
    p.sync.version = (await p.saveNow()).version;
    const dies = await startRun(p);
    play(p, dies, 10);
    await dies.send();
    await dies.finish('death');
    expect((await p.saveNow()).save.heroes?.[CLS]).toBeUndefined();
    const dry = await restore(p, day);
    expect(dry.body.blockers).toEqual([expect.objectContaining({ error: 'died_since' })]);
    expect(await restore(p, day, { apply: true })).toMatchObject({ status: 409, body: { error: 'died_since' } });
    expect((await p.saveNow()).save.heroes?.[CLS]).toBeUndefined();
  });

  it("brings a backup from an older save version up first, through the game's own migration", () => {
    const live = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'tests', 'fixtures', 'live-20261105.3-saves.json'), 'utf8')) as { saves: Record<string, { stored: string }> };
    const old = JSON.parse(Object.values(live.saves).at(-1)!.stored) as Save;
    expect(old.version).toBeLessThan(rules().version);
    const backup = rules().upgrade(old, new Map());
    const current = rules().upgrade(structuredClone(old), new Map()) as Save;
    delete current.heroes[CLS];
    current.equippedByClass = {};
    const plan = restoreHeroPlan(current, backup, CLS, rules().classes);
    expect(heroParts(plan.save, CLS)).toEqual(heroParts(backup, CLS));
    expect(unkept(plan.save, current, backup, CLS, (s) => rules().upgrade(s, new Map()))).toEqual([]);
  });
});
