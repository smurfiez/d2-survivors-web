// The endgame's rollback (HOR-8155, HOR-8179, HOR-8111; the design's "Rollback safety", HOR-8106's lesson): a save the
// endgame wrote (tests/fixtures/rollback/endgame-save.json, made by its own code in tests/rollbackFixture.test.ts:
// Save.siege, Save.crafts, a saved run of The Siege with boons) read by a page and a Worker of the build before, through
// what that build does to it: the page's load, the camp's actions, a run's batches and its end. A test per field.
//
// It uses only what every build since HOR-7765 has (the Worker's handler, the game's online client, sync and run,
// loadSave, readSavedRun), so the same file runs on the build before: copied onto a checkout of it with the fixture,
// `npx vitest run online/test/rollbackEndgame.test.ts` says what that build keeps. On batch/next before the endgame
// (18 Nov, d98458be) Save.siege and Save.crafts came through everything; the saved Siege run's own counters didn't: an
// offline load, and an online CONTINUE's first checkpoint, wrote the run back without them (the three tests said so
// below fail there): HOR-8244. The fix (the ticket's option 2): the endgame raises SAVE_VERSION to 20, so the build before
// meets its save as a newer build's. Online its page stops (A NEW BUILD IS OUT, HOR-7766) and acts on nothing, the
// server's save whole; offline its page keeps the newer save aside whole before it reads it (HOR-1252), and the
// endgame's next load brings the saved run's Siege back from there (meta.ts bringNewerBack, siegeRunBack). Each test
// below says what a page of either build does: the endgame's own, which reads it as its own, or an older one (`older`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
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

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', meta: '../../src/game/meta.ts', resume: '../../src/game/resume.ts', mode: '../../src/game/saveMode.ts', trouble: '../../src/game/saveTrouble.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { keepRun, loadSave, useSaveStore, SAVE_VERSION } = (await import(paths.meta)) as { keepRun(save: Save, run: Save): void; loadSave(lastClass: string): Save; useSaveStore(store: null): void; SAVE_VERSION: number };
const { readAside } = (await import(paths.trouble)) as { readAside(name: string): string | null };
const { readSavedRun } = (await import(paths.resume)) as { readSavedRun(raw: unknown, cls: string): Save | null };
const { saveKeys } = (await import(paths.mode)) as { saveKeys(): { save: string } };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
/** The save the endgame wrote. */
const ENDGAME = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'tests', 'fixtures', 'rollback', 'endgame-save.json'), 'utf8')) as Save;
/** The build before the endgame's SAVE_VERSION (batch/next, 18 Nov). */
const BEFORE = 19;
/** This page is older than the endgame's save: the build before, run with this file copied onto it. */
const older = ENDGAME.version > SAVE_VERSION;
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A ring in her bag, for the camp's actions to move. */
const ring = (id: string, at: { x: number; y: number }) => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 20, mods: [{ stat: 'life', value: 15 }], at });

/** The endgame's save, as the online account's: with `bare`, her saved Siege run left out (a new run would replace it). */
function endgame(bare = false): Save {
  const save = structuredClone(ENDGAME);
  save.inventoryByClass = { ...save.inventoryByClass, [CLS]: [ring('bag-ring', { x: 0, y: 0 }), ring('bag-ring-2', { x: 2, y: 0 })] };
  save.stashTabs = { ...save.stashTabs, shared1: [] };
  if (bare) delete save.heroes[CLS].run;
  return save;
}

/** A player whose online save is the endgame's, put in the object as it is, and the page on this build. */
async function player(save: Save, mode: 'softcore' | 'hardcore' = 'softcore') {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), ADMIN_KEY: 'admin-key-for-the-tests-0123456789abcdef' });
  const { body } = await signIn(server, 'rollback@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const call = async (method: string, path: string, b?: unknown) => {
    const answer = await server.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  await call('GET', `/v1/save/${mode}`);
  const object = server.accounts.objects.get(`${body.account.id}:${mode}`)!;
  object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(save));
  const client = new OnlineClient({ call });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const held = () => JSON.parse((object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
  const db = object.storage.db as { prepare(sql: string): { get(...args: unknown[]): unknown } };
  return { server, client, sync, held, loaded, db, runs };
}

/** A run of hers on this page (a new one, or CONTINUE), played `seconds` standing still, sent, and quit. */
async function playRun(p: Awaited<ReturnType<typeof player>>, kind: 'run' | 'continue', during: (sync: Sync) => void = () => {}) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind, difficulty: kind === 'run' ? 'normal' : 'hell', tier: null, data: 'abc123' });
  // An older page starts no run on a newer build's save (HOR-7766): nothing it plays touches the server's save.
  if (older) return void expect(ticket).toEqual({ refused: 'build_old' });
  expect(ticket).not.toHaveProperty('refused');
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: kind === 'run' ? 0 : 2, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind } });
  const play = (seconds: number) => {
    for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
    p.server.advance(seconds * 1000);
  };
  play(30);
  during(p.sync);
  await run.send();
  expect(run.over).toBeNull();
  play(10);
  await run.finish('quit');
  expect(run.over).toMatchObject({ reason: 'quit' });
}

/** What offline's loadSave makes of `save` on a device of this build. */
function offline(save: Save): Save {
  useSaveStore(null);
  store.clear();
  localStorage.setItem(saveKeys().save, JSON.stringify(save));
  return JSON.parse(JSON.stringify(loadSave(CLS))) as Save;
}

/** The camp's actions on her bag and the stash, flushed: refused on an older page, which acts on nothing (HOR-7766). */
async function campActions(p: Awaited<ReturnType<typeof player>>) {
  expect(p.sync.act({ kind: 'toStash', cls: CLS, item: 'bag-ring', page: 'shared1' }).ok).toBe(!older);
  expect(p.sync.act({ kind: 'fromStash', cls: CLS, item: 'bag-ring' }).ok).toBe(!older);
  await p.sync.flush();
  expect(p.held().inventoryByClass[CLS].map((i: Save) => i.id).sort()).toEqual(['bag-ring', 'bag-ring-2']);
}

describe("the endgame's save on the build before (HOR-8244)", () => {
  it("is a newer build's save to it: SAVE_VERSION raised with the endgame", () => {
    expect(ENDGAME.version).toBeGreaterThan(BEFORE);
  });

  it('stops an older page online (A NEW BUILD IS OUT) and lets the endgame play it', async () => {
    const p = await player(endgame());
    expect(p.sync.newer).toBe(older);
  });
});

describe("Save.siege, The Siege's record (HOR-8155), on the build before", () => {
  it('is kept by the page as it loads, offline and online', async () => {
    expect(offline(endgame()).siege).toEqual(ENDGAME.siege);
    const p = await player(endgame());
    expect(p.loaded.body.save.siege).toEqual(ENDGAME.siege);
  });

  it("is kept through the camp's actions", async () => {
    const p = await player(endgame());
    await campActions(p);
    expect(p.held().siege).toEqual(ENDGAME.siege);
  });

  it("is kept through a run's batches and its end", async () => {
    const p = await player(endgame(true));
    await playRun(p, 'run', (sync) => {
      sync.save.gold += 50;
    });
    expect(p.held().gold).toBe(ENDGAME.gold + (older ? 0 : 50));
    expect(p.held().siege).toEqual(ENDGAME.siege);
  });
});

describe("Save.crafts, Tools of the Trade's craft under way (HOR-8111), on the build before", () => {
  it('is kept by the page as it loads, offline and online', async () => {
    expect(offline(endgame()).crafts).toEqual(ENDGAME.crafts);
    const p = await player(endgame());
    expect(p.loaded.body.save.crafts).toEqual(ENDGAME.crafts);
  });

  it("is kept through the camp's actions", async () => {
    const p = await player(endgame());
    await campActions(p);
    expect(p.held().crafts).toEqual(ENDGAME.crafts);
  });

  it("is kept through a run's batches and its end", async () => {
    const p = await player(endgame(true));
    await playRun(p, 'run', (sync) => {
      sync.save.gold += 50;
    });
    expect(p.held().crafts).toEqual(ENDGAME.crafts);
  });
});

describe('a saved run of The Siege with its boons (HOR-8155, RunCounters.siege), on the build before', () => {
  const saved = () => ENDGAME.heroes[CLS].run as Save;

  // On the build before, offline's load reads her saved run through readSavedRun and writes back what it read, which
  // knows no `siege`: the run stays, as a plain continued Hell run, its Siege's clock, acts, depth and boons gone. A
  // newer build's save is kept aside whole first (HOR-1252), which the endgame's next load brings the Siege back from
  // (tests/newerSave.test.ts).
  it('is kept whole by an offline page as it loads, or aside whole by an older one', () => {
    const loaded = offline(endgame());
    if (!older) return void expect(loaded.heroes[CLS].run).toEqual(saved());
    expect(JSON.parse(readAside('newer')!).heroes[CLS].run).toEqual(saved());
  });

  it('is kept whole by an online page as it loads, and by the Worker', async () => {
    const p = await player(endgame());
    expect(p.loaded.body.save.heroes[CLS].run).toEqual(saved());
    expect(p.held().heroes[CLS].run).toEqual(saved());
  });

  it("is kept whole through the camp's actions", async () => {
    const p = await player(endgame());
    await campActions(p);
    expect(p.held().heroes[CLS].run).toEqual(saved());
  });

  // On the build before, CONTINUE is offered and plays it as a plain continued Hell run (readSavedRun knows no `siege`),
  // and its first checkpoint takes the Siege out of the server's save: the next two.
  it("reads as a saved run (CONTINUE is offered), its tier's counters and boons with it; an older page offers none", async () => {
    if (older) {
      const p = await player(endgame());
      return void expect(await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'continue', difficulty: 'hell', tier: null, data: 'abc123' })).toEqual({ refused: 'build_old' });
    }
    const read = readSavedRun(saved(), CLS);
    expect(read).not.toBeNull();
    expect(read!.run.siege).toEqual(saved().run.siege);
  });

  it("keeps its Siege through CONTINUE's first checkpoint (the run's next batch)", async () => {
    const p = await player(endgame());
    await playRun(p, 'continue', (sync) => {
      const read = readSavedRun(sync.save.heroes[CLS].run, CLS);
      expect(read).not.toBeNull();
      keepRun(sync.save, read!);
    });
    expect(p.held().heroes[CLS].run.run.siege).toEqual(saved().run.siege);
  });
});

// A run of The Siege still open as the Worker is rolled back (HOR-8255). The endgame's page plays it on and sends its
// batches to whichever Worker answers: its page is newer than the page minimum, so nothing stops it. The build before
// knows no Siege (its runPatch.ts `forbidden` names `siege`, its runFault no keys there, its gains no Siege depth): it
// must neither take what it can't check (a forged best, a craft, an Infernal Siege opened early) nor refuse the run as
// a fault. It ends it at its next batch as an update ends a run (`reload`): the hero keeps everything confirmed before,
// and the batch's turns are kept as the run's tail for its replay (on its own build's simulation, kept under its
// commit), which settles a Hardcore hero's lock with no device needed. The endgame's own Worker takes the batch.
// The page here stands in for the endgame's: on the build before, its copy is told it holds the save (`newer` off).
describe('a run of The Siege still open as the Worker is rolled back (HOR-8255)', () => {
  for (const mode of ['softcore', 'hardcore'] as const) {
    it(`ends at its next batch on the build before, kept and not refused, its record untouched (${mode})`, async () => {
      const p = await player(endgame(), mode);
      p.sync.newer = false;
      const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'continue', difficulty: 'hell', tier: null, data: 'abc123' });
      expect(ticket).not.toHaveProperty('refused');
      const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 2, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'continue' } });
      for (let i = 0; i < 30 * 30; i++) run.turn(STILL);
      p.server.advance(30_000);
      // The batch writes her new best of The Siege (one tier past the record's, within the saved run's clock) and gold.
      const best = { tier: ENDGAME.siege[CLS].best.tier + 1, time: 1240, kills: ENDGAME.siege[CLS].best.kills + 90 };
      p.sync.save.siege[CLS].best = best;
      p.sync.save.gold += 50;
      await run.send();
      const id = (ticket as { run: string }).run;
      const row = p.db.prepare('SELECT reason, locked, replay FROM runs WHERE id = ?').get(id) as { reason: string | null; locked: number; replay: string | null };
      if (!older) {
        // The endgame's Worker: the batch is a Siege run's, checked by its own rules, and taken.
        expect(run.over).toBeNull();
        expect(p.held().siege[CLS].best).toEqual(best);
        expect(p.held().gold).toBe(ENDGAME.gold + 50);
        return;
      }
      expect(run.over).toMatchObject({ reason: 'reload', ranked: false });
      expect(row.reason).toBe('reload');
      // Nothing of the batch taken: the record and the gold as they were confirmed.
      expect(p.held().siege).toEqual(ENDGAME.siege);
      expect(p.held().gold).toBe(ENDGAME.gold);
      // Its turns kept as the run's tail (gone out to R2 beside its logs, replays.ts tailStored), for the replay that frees
      // a Hardcore hero.
      const tail = p.runs.objects.get([...p.runs.objects.keys()].find((k) => k.endsWith(`/${mode}/${id}.tail.json`)) ?? '');
      expect(tail && (JSON.parse(new TextDecoder().decode(tail)) as { tail: number; ticks: number }).ticks).toBe(30 * 30);
      if (mode === 'hardcore') expect(row).toMatchObject({ locked: 1, replay: 'tail' });
      else expect(row.locked).toBe(0);
    });
  }
});
