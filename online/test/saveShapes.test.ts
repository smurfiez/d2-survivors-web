// Saves across releases (HOR-7725, area 2): as a release goes out, a page on the build before (N) and one on the new
// build (N+1) act on one online account, and the server runs whichever build was deployed last. A save written in a
// shape this build doesn't know (a version past SAVE_VERSION, fields it has never heard of) must come through what
// this build does to it, a camp's actions and a run's batches, with nothing of it lost; and the reverse: a save this
// build writes, acted on by a build that knows less of it. Through the Worker's handler and the game's own client.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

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
  send(): Promise<void>;
  finish(end: string): Promise<void>;
  over: Record<string, unknown> | null;
}
interface Sync {
  version: number;
  newer: boolean;
  save: Save;
  act(body: { kind: string } & Record<string, unknown>, env?: unknown): { ok: boolean; error?: string };
  flush(): Promise<void>;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', meta: '../../src/game/meta.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { freshSave, keepRun, loadSave, useSaveStore } = (await import(paths.meta)) as {
  freshSave(hardcore: boolean, born: number): Save;
  keepRun(save: Save, run: Save): void;
  loadSave(lastClass: string): Save;
  useSaveStore(store: null): void;
};
const { saveKeys } = (await import('../../src/game/saveMode.ts' as string)) as { saveKeys(): { save: string } };
const { rules } = await import('../src/rules.ts');
const { readSavedRun } = (await import('../../src/game/resume.ts' as string)) as { readSavedRun(raw: unknown, cls: string): Save | null };

const CLS = 'sorceress';
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const STILL = { move: { x: 0, y: 0 } };
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** The save version this build writes. */
const TODAY = freshSave(false, 0).version as number;
/** What a later build knows and this one doesn't, put everywhere a save holds records. */
const FUTURE = { shape: 'from a later build', n: 7 };
const ring = (id: string, at: { x: number; y: number }) => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 20, mods: [{ stat: 'life', value: 15 }], at, future: FUTURE });

/** A saved run of hers in Act II as this build writes one (resume.ts SavedRun), the smallest its strict read takes. */
const savedRun = (): Save => ({
  version: 1, cls: CLS, difficulty: 'normal', act: 2, time: 10,
  run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
  build: { level: 1, rerolls: 0, skips: 0, banishes: 0, skills: [], history: [], passives: {}, attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, banished: [], trees: [0, 0, 0] },
  hero: { revives: 0 },
  world: { kills: 0, belt: null },
});

/** A player whose online save is `dress`'d, put in the object as its save, and her page: its hooks, and the calls it made. */
async function player(dress: (save: Save) => void) {
  const server = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), ADMIN_KEY: ADMIN });
  const { body } = await signIn(server, 'shapes@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const calls: string[] = [];
  const call = async (method: string, path: string, b?: unknown) => {
    calls.push(`${method} ${path}`);
    const answer = await server.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const first = (await call('GET', '/v1/save/softcore')).body.save as Save;
  dress(first);
  const object = server.accounts.objects.get(`${body.account.id}:softcore`)!;
  /** The save as it was put in the object, before any call read it. */
  const stored = JSON.stringify(first);
  object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(stored);
  const client = new OnlineClient({ call });
  const loaded = await client.load('softcore');
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks);
  const held = () => JSON.parse((object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
  /** A later build writes the save meanwhile (its own page's action, or its server bringing the save up): one version on. */
  const laterWrites = (change: (save: Save) => void) => {
    const save = held();
    change(save);
    object.storage.db.prepare('UPDATE save SET data = ?, version = version + 1 WHERE one = 1').run(JSON.stringify(save));
  };
  calls.length = 0;
  return { server, client, sync, call, calls, hooks, held, laterWrites, stored, object, loaded };
}

/** A run's ticket for her, and the run on this page's sync. */
async function startRun(p: Awaited<ReturnType<typeof player>>, start = 'run') {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  if ('refused' in ticket) return ticket as { refused: string };
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: start === 'run' ? 0 : 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: start } });
  const play = (seconds: number) => {
    for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
    p.server.advance(seconds * 1000);
  };
  return { run, play };
}

/**
 * A later build's fields in a save of this build's version (a release that added them without a SAVE_VERSION bump): in
 * the save, a hero's worn and carried items and a stash.
 */
const fields = (save: Save) => {
  save.future = FUTURE;
  save.gold = 5000;
  save.equippedByClass = { ...save.equippedByClass, [CLS]: { ring1: { ...ring('worn-ring', { x: 0, y: 0 }), at: undefined } } };
  save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [ring('bag-ring', { x: 0, y: 0 }), ring('bag-ring-2', { x: 2, y: 0 })] };
  save.stashTabs = { ...save.stashTabs, shared1: [ring('stash-ring', { x: 0, y: 0 })] };
};

/** A later build's save: its version past this build's, with its fields. */
const later = (save: Save) => {
  fields(save);
  save.version = TODAY + 1;
};

/** Every place `fields` put a later build's field, as `save` holds it now. */
function futureLeft(save: Save) {
  const all = [...(save.inventoryByClass?.[CLS] ?? []), ...Object.values(save.stashTabs ?? {}).flat(), ...Object.values(save.equippedByClass?.[CLS] ?? {})] as Save[];
  return { version: save.version, top: save.future, items: Object.fromEntries(all.filter((i) => i?.id).map((i) => [i.id, i.future ?? null])) };
}

describe("a later build's fields in a save of this build's version", () => {
  it('are kept through the camp\'s actions', async () => {
    const p = await player(fields);
    expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'bag-ring', page: 'shared1' }).ok).toBe(true);
    expect(p.sync.act({ kind: 'fromStash', cls: CLS, item: 'stash-ring' }).ok).toBe(true);
    expect(p.sync.act({ kind: 'unequip', cls: CLS, owner: 'hero', slot: 'ring1' }).ok).toBe(true);
    await p.sync.flush();
    expect(futureLeft(p.held())).toEqual({ version: TODAY, top: FUTURE, items: { 'bag-ring': FUTURE, 'bag-ring-2': FUTURE, 'stash-ring': FUTURE, 'worn-ring': FUTURE } });
  });

  it("are kept through a run's batches and its end", async () => {
    const p = await player(fields);
    const { run, play } = (await startRun(p)) as Exclude<Awaited<ReturnType<typeof startRun>>, { refused: string }>;
    play(30);
    // What a run writes on the copy: gold banked, and an item of hers moved in her bag.
    p.sync.save.gold += 50;
    p.sync.save.inventoryByClass[CLS][1].at = { x: 4, y: 0 };
    await run.send();
    expect(run.over).toBeNull();
    play(10);
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    const held = p.held();
    expect(held.gold).toBe(5050);
    expect(futureLeft(held)).toEqual({ version: TODAY, top: FUTURE, items: { 'bag-ring': FUTURE, 'bag-ring-2': FUTURE, 'stash-ring': FUTURE, 'worn-ring': FUTURE } });
  });

  // HOR-7765: a record this build reads strictly and writes anew (resume.ts readSavedRun: "nothing else in `raw`
  // survives") loses a later build's fields, and its run's next batch takes them out of the server's save: here her
  // saved run, CONTINUE'd and checkpointed (meta.ts keepRun). Left so, decided: a real checkpoint writes the run as the
  // game captures it (runSave.ts capture), never the record read, so keeping them means carrying a later build's fields
  // through the run and writing them back unchanged around what this build changed, where its strict reader may refuse
  // the run whole. A release that adds one raises MIN_BUILD with it (docs/release.md), so no older page plays on; a
  // SAVE_VERSION bump is stopped by HOR-7766, and an old build's open run plays out on its own shape (decision 10).
  it.fails("in her saved run are kept when this build plays it on", async () => {
    const p = await player((save) => {
      fields(save);
      save.heroes = { ...save.heroes, [CLS]: { ...save.heroes?.[CLS], run: { ...savedRun(), future: FUTURE, build: { ...savedRun().build, future: FUTURE } } } };
    });
    const { run, play } = (await startRun(p, 'continue')) as Exclude<Awaited<ReturnType<typeof startRun>>, { refused: string }>;
    const read = readSavedRun(p.sync.save.heroes[CLS].run, CLS);
    expect(read).not.toBeNull();
    keepRun(p.sync.save, read!);
    play(30);
    await run.send();
    expect(run.over).toBeNull();
    const held = p.held().heroes[CLS].run;
    expect([held.future, held.build.future]).toEqual([FUTURE, FUTURE]);
  });
});

describe('a save newer than this build (HOR-7766, online HOR-1252)', () => {
  const sends = (calls: string[]) => calls.filter((c) => c.startsWith('POST'));

  it('loaded as the page opens: nothing goes from it, no action, no run, and the page says a new build is out', async () => {
    const p = await player(later);
    const before = p.held();
    expect(p.sync.newer).toBe(true);
    expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'bag-ring', page: 'shared1' })).toMatchObject({ ok: false, error: 'pending' });
    await p.sync.flush();
    expect(await startRun(p)).toEqual({ refused: 'build_old' });
    expect(sends(p.calls)).toEqual([]);
    expect(p.held()).toEqual(before);
  });

  it('met on a reset (an action answered stale with a later build\'s save): never adopted, nothing more goes', async () => {
    const p = await player(fields);
    p.laterWrites((save) => {
      save.version = TODAY + 1;
      save.gold = 9999;
    });
    expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'bag-ring', page: 'shared1' }).ok).toBe(true);
    await p.sync.flush();
    expect(p.sync.newer).toBe(true);
    expect(p.hooks.trouble).toHaveBeenCalledWith('build');
    // The copy stays the one this build made; the server's save is the later build's, untouched.
    expect(p.sync.save.version).toBe(TODAY);
    const sent = sends(p.calls).length;
    expect(p.sync.act({ kind: 'fromStash', cls: CLS, item: 'stash-ring' })).toMatchObject({ ok: false, error: 'pending' });
    await p.sync.flush();
    expect(sends(p.calls).length).toBe(sent);
    expect(p.held()).toMatchObject({ version: TODAY + 1, gold: 9999 });
  });

  it("met in a run's batch answer: no batch goes after it, and the later build's save stays as it was", async () => {
    const p = await player(fields);
    const { run, play } = (await startRun(p)) as Exclude<Awaited<ReturnType<typeof startRun>>, { refused: string }>;
    play(30);
    await run.send();
    p.laterWrites((save) => {
      save.version = TODAY + 1;
    });
    play(30);
    p.sync.save.gold += 50;
    await run.send();
    expect(p.sync.newer).toBe(true);
    const sent = sends(p.calls).length;
    play(30);
    await run.send();
    await run.finish('quit');
    expect(sends(p.calls).length).toBe(sent);
    expect(p.held()).toMatchObject({ version: TODAY + 1, gold: 5000 });
  });
});

describe('an online save at an older version (HOR-7765: the online migration)', () => {
  /**
   * An older version's save: this build's at the version before, with a version 5 stash (its one stash, which the
   * migration lays out in the first shared tab).
   */
  const older = (save: Save) => {
    fields(save);
    save.version = TODAY - 1;
    save.stash = [ring('old-stash-ring', { x: 0, y: 0 })];
  };
  type Player = Awaited<ReturnType<typeof player>>;
  const rows = (p: Player, table: string, query: string) => (p.object.storage.tables().includes(table) ? p.object.storage.db.prepare(query).all() : []);
  const kept = (p: Player) => rows(p, 'save_before', 'SELECT from_version AS "from", version, data FROM save_before') as { from: number; version: number; data: string }[];
  const asides = (p: Player) => rows(p, 'asides', 'SELECT name, data FROM asides ORDER BY name') as { name: string; data: string }[];
  /**
   * What offline's loadSave makes of `stored` on a device: the migration as a new build first loads a device's save. But
   * the device's own mark (meta.ts markOnDevice): a save with no seal holding what no play gives (the made-up rings) is
   * marked edited there, and the server keeps no seal.
   */
  const offline = (stored: string) => {
    useSaveStore(null);
    store.clear();
    localStorage.setItem(saveKeys().save, stored);
    const { leaderboard, ...save } = JSON.parse(JSON.stringify(loadSave(CLS))) as Save;
    expect(leaderboard).toEqual({ edited: true, rechecked: true });
    return save;
  };

  it("is brought up as it loads, by offline's own migration: its version raised, every field as offline makes it, the old one kept", async () => {
    const p = await player(older);
    const held = p.held();
    // The migration on the server touched no device storage: the Worker's localStorage is every account's at once.
    expect([...store.keys()]).toEqual([]);
    expect(held.version).toBe(TODAY);
    expect(held.stash).toBeUndefined();
    expect(held.stashTabs.shared1.map((item: Save) => item.id)).toEqual(['stash-ring', 'old-stash-ring']);
    expect(held.future).toEqual(FUTURE);
    expect(held).toEqual(offline(p.stored));
    // The page loaded it brought up, its version count one on, so a page that held the old save starts again from it.
    expect(p.sync.save.version).toBe(TODAY);
    expect(p.sync.version).toBe(1);
    // The save as it was, kept: listed with the day's backups, and a moderator's restore-save puts it back.
    expect(kept(p)).toEqual([{ from: TODAY - 1, version: 0, data: p.stored }]);
    const admin = async (method: 'GET' | 'POST', path: string, sent?: Record<string, unknown>) => {
      const answer = await p.server.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(sent && { body: { actor: 'test', reason: 'the test', ...sent } }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    };
    const id = p.object.storage.db.prepare('SELECT id FROM account').get() as { id: string };
    const listed = await admin('GET', `/backups?id=${id.id}`);
    expect(listed.body.backups.softcore.map((b: Save) => b.day)).toContain(`before-v${TODAY - 1}`);
    const back = await admin('POST', '/account/restore-save', { account: id.id, mode: 'softcore', from: `before-v${TODAY - 1}`, apply: true });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ applied: true, from: { version: 0 } });
    expect(p.held()).toEqual(JSON.parse(p.stored));
    // Put back, it's an older version's save again, and the next load brings it up again.
    await p.call('GET', '/v1/save/softcore');
    expect(p.held()).toEqual(offline(p.stored));
  });

  it("boxes a deep Terror ladder as it's brought up (HOR-8337, meta.ts boxTiers): the server's save and the page's copy at T800, once", async () => {
    const { rollOffers } = (await import('../../src/game/terror.ts' as string)) as { rollOffers(tier: number): unknown[] };
    const p = await player((save) => {
      save.version = 21;
      save.unlocked = { [CLS]: 'hell' };
      save.terror = { [CLS]: { open: 2180, best: 2179, cleared: 2179, offers: rollOffers(2180), waves: true } };
      save.wavesRestart = { deep: 0 };
    });
    const held = p.held();
    expect(held.version).toBe(TODAY);
    expect(held.terror[CLS]).toMatchObject({ open: 800, best: 799, cleared: 799 });
    expect(held.tierBoxes).toEqual({ deep: 2179, moved: { [CLS]: 800 } });
    expect(p.sync.save.terror[CLS]).toMatchObject({ open: 800, best: 799 });
    expect(kept(p).map((k) => k.from)).toEqual([21]);
    // The next load at this version moves nothing.
    expect((await p.call('GET', '/v1/save/softcore')).body.save.terror[CLS]).toMatchObject({ open: 800, best: 799 });
    expect(kept(p).map((k) => k.from)).toEqual([21]);
  });

  it('is never brought up while a run is open: the call after its end does it', async () => {
    const p = await player(fields);
    const { run, play } = (await startRun(p)) as Exclude<Awaited<ReturnType<typeof startRun>>, { refused: string }>;
    play(30);
    await run.send();
    // The deploy mid-run: an old build's run, its page's copy and the server's save at the version before.
    const was = p.held();
    p.object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify({ ...was, version: TODAY - 1 }));
    p.sync.save.version = TODAY - 1;
    expect((await p.call('GET', '/v1/save/softcore')).body.save.version).toBe(TODAY - 1);
    play(30);
    await run.send();
    expect(run.over).toBeNull();
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    expect(p.held().version).toBe(TODAY - 1);
    expect(kept(p)).toEqual([]);
    // Its end settled, the next load brings the save up.
    expect((await p.call('GET', '/v1/save/softcore')).body.save.version).toBe(TODAY);
    expect(kept(p).map((k) => k.from)).toEqual([TODAY - 1]);
  });

  it("brings the save up before a new build's run starts where it ended another device's run on the save before", async () => {
    // The release of 28 Nov: device A's run under way on the build before across the update (its save left at the
    // version before, as the server never brings a save up while a run is open), and device B on the new build, whose
    // load finds that run open and so the save as it was. B's start ends A's run (`reload`), then must start from the
    // save brought up, never the old one: its replay and the server's checks (the Pit, runs.ts PIT_VERSION) read the
    // run's start save as the build that played it. It holds: the end writes the save, and the ask after it brings it up.
    const p = await player(fields);
    const a = (await startRun(p)) as Exclude<Awaited<ReturnType<typeof startRun>>, { refused: string }>;
    a.play(30);
    await a.run.send();
    const was = p.held();
    p.object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify({ ...was, version: TODAY - 1 }));
    // Device B's page opens: its load finds A's run open, so the save at the version before.
    const loaded = await p.client.load('softcore');
    expect(loaded.body.save.version).toBe(TODAY - 1);
    const b = new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    p.calls.length = 0;
    const ticket = await OnlineRun.ticket(p.client, b, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(ticket.run).toMatch(/^r/);
    // Its first ask ends A's run, whose end writes the save (differs); its second is a call with no run open, which
    // brings the save up first (differs again); its third starts from it.
    expect(p.calls).toEqual(Array(3).fill('POST /v1/run/softcore/start'));
    const runs = p.object.storage.db.prepare('SELECT id, state, reason, start_save FROM runs ORDER BY started').all() as Save[];
    expect(runs.map((r) => [r.state, r.reason])).toEqual([['ended', 'reload'], ['open', null]]);
    expect(JSON.parse(runs[1].start_save).version).toBe(TODAY);
    expect(b.save.version).toBe(TODAY);
    expect(kept(p).map((k) => k.from)).toEqual([TODAY - 1]);
  });

  it("that fails leaves the save as it was, logged, and plays on: never a lockout, tried again once the save changes", async () => {
    const upgrade = vi.spyOn(rules(), 'upgrade').mockImplementation(() => {
      throw new Error('a step that breaks');
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const p = await player(older);
      expect(p.loaded.status).toBe(200);
      expect(p.held()).toEqual(JSON.parse(p.stored));
      expect(p.sync.save.version).toBe(TODAY - 1);
      expect(kept(p)).toEqual([]);
      expect(errors.mock.calls.some(([line]) => String(line).startsWith('[migrate]') && String(line).includes('a step that breaks'))).toBe(true);
      // Its camp's actions go on, on the save as it was, and the migration isn't run again for them.
      expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'bag-ring', page: 'shared1' }).ok).toBe(true);
      await p.sync.flush();
      expect(p.held().version).toBe(TODAY - 1);
      expect(p.held().stashTabs.shared1.map((item: Save) => item.id)).toContain('bag-ring');
      expect(upgrade).toHaveBeenCalledTimes(1);
      // Fixed (a deploy): the save has changed since, so the next call tries again, and brings it up.
      upgrade.mockRestore();
      await p.call('GET', '/v1/save/softcore');
      expect(p.held().version).toBe(TODAY);
      expect(kept(p).map((k) => k.from)).toEqual([TODAY - 1]);
    } finally {
      upgrade.mockRestore();
      errors.mockRestore();
    }
  });

  it("keeps aside on the account what it can't read, never in the Worker's memory, and puts back what it reads", async () => {
    const broken = { version: 1, cls: CLS, broken: true };
    const p = await player((save) => {
      older(save);
      save.heroes = { ...save.heroes, [CLS]: { run: broken } };
    });
    expect(p.held().heroes?.[CLS]?.run).toBeUndefined();
    expect(asides(p)).toEqual([{ name: `unreadable/run/${CLS}`, data: JSON.stringify(broken) }]);
    expect([...store.keys()]).toEqual([]);
    // An aside a version reads again goes back in the save at the next migration, as offline's does (recoverAside).
    p.object.storage.db.prepare('UPDATE asides SET data = ?').run(JSON.stringify(savedRun()));
    p.laterWrites((save) => {
      save.version = TODAY - 1;
    });
    await p.call('GET', '/v1/save/softcore');
    expect(p.held().heroes[CLS].run).toEqual(savedRun());
    expect(asides(p)).toEqual([]);
  });
});
