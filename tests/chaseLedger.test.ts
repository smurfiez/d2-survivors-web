// The chase ledger (HOR-6135, src/leaderboard/chase.ts, server/leaderboardChase.ts, src/game/chase.ts): the owner's of
// 3 Nov on HOR-2136. Its rules alone; a record's `chase`; the service holding clears to it on both stores (a worn
// charm it never saw found, a spend it can't vouch for, a charm swapped out before the boss), always unverified, never
// refused, and an uber fought again spending its key, organ or Stone again no fault (HOR-6641); and the save's side:
// what a stored clear confirms leaves it, an edit drops it, an id is spent once ever.
import { beforeEach, describe, expect, test } from 'vitest';
import { CHASE_ID, chaseFaults, chaseNotes, readChaseRecord, wornChase, type ChaseRecord, type ChaseRow } from '../src/leaderboard/chase.ts';
import { ITEM_ID_SHAPE, type Release } from '../src/leaderboard/legit.ts';
import { publicId, RUN_ID, validateRecord, type CharmRecord, type RunRecord } from '../src/leaderboard/record.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { leaderboardHandler, type LbRequest } from '../server/leaderboard.ts';
import { chaseKey } from '../server/leaderboardChase.ts';
import { Checks } from '../server/leaderboardChecks.ts';
import type { RunStore } from '../server/leaderboardStore.ts';
import { chaseConfirmed, chaseFound, chaseRecord, chaseSpent, readChaseSpent } from '../src/game/chase.ts';
import { loadSave, markEdited } from '../src/game/meta.ts';
import { fresh, storeKind, STORES } from './leaderboardStores.ts';
import { tierRun } from './leaderboardFixture.ts';

const RUN_A = 'r_chase_run_a_00000001';
const RUN_B = 'r_chase_run_b_00000002';
const TORCH = 'aaaa0001mhj2k000';
const ANNI = 'aaaa0002mhj2k000';
const KEY = 'aaaa0003mhj2k000';

describe('its rules', () => {
  test("an item id is the game's (legit.ts ITEM_ID_SHAPE)", () => {
    expect(CHASE_ID.source).toBe(ITEM_ID_SHAPE.source);
  });

  test("a record's chase: known kinds, spends of what is spent, each in its shape; an empty one is none", () => {
    expect(readChaseRecord(undefined, RUN_ID)).toBeUndefined();
    expect(readChaseRecord({}, RUN_ID)).toBeUndefined();
    expect(readChaseRecord({ f: [[TORCH, 'torch']], s: [[KEY, 'pk1', RUN_A]] }, RUN_ID)).toEqual({ f: [[TORCH, 'torch']], s: [[KEY, 'pk1', RUN_A]] });
    // A kind it doesn't follow, a charm spent, a bad id or run, another key, too many: none.
    expect(readChaseRecord({ f: [[TORCH, 'shako']] }, RUN_ID)).toBeNull();
    expect(readChaseRecord({ s: [[TORCH, 'torch', RUN_A]] }, RUN_ID)).toBeNull();
    expect(readChaseRecord({ f: [['edit-torch', 'torch']] }, RUN_ID)).toBeNull();
    expect(readChaseRecord({ s: [[KEY, 'pk1', 'run']] }, RUN_ID)).toBeNull();
    expect(readChaseRecord({ f: [], x: 1 }, RUN_ID)).toBeNull();
    expect(readChaseRecord({ f: Array.from({ length: 257 }, () => [TORCH, 'torch']) }, RUN_ID)).toBeNull();
  });

  test('a worn charm holds when found in this record or logged vouched before; a spend when its find holds', () => {
    const rows = new Map<string, ChaseRow>();
    const row = (id: string) => rows.get(id);
    expect(chaseFaults(undefined, [[TORCH, 'torch']], row).worn).toEqual(['torch worn unvouched']);
    expect(chaseFaults({ f: [[TORCH, 'torch']] }, [[TORCH, 'torch']], row)).toEqual({ worn: [], spent: [] });
    rows.set(TORCH, { k: 'torch', f: { at: 1, v: true } });
    expect(chaseFaults(undefined, [[TORCH, 'torch']], row)).toEqual({ worn: [], spent: [] });
    // Logged, but unvouched (a record whose spends failed carried it): still unvouched.
    rows.set(ANNI, { k: 'annihilus', f: { at: 1, v: false } });
    expect(chaseFaults(undefined, [[ANNI, 'annihilus']], row).worn).toEqual(['annihilus worn unvouched']);
    // A key spent that was never found; found in this record; the same spend carried again; spent again by a later run
    // (HOR-6641: the uber fought again, as builds before the fix sent it), no fault.
    expect(chaseFaults({ s: [[KEY, 'pk1', RUN_A]] }, [], row).spent).toEqual(['pk1 spent unvouched']);
    expect(chaseFaults({ f: [[KEY, 'pk1']], s: [[KEY, 'pk1', RUN_A]] }, [], row)).toEqual({ worn: [], spent: [] });
    rows.set(KEY, { k: 'pk1', f: { at: 1, v: true }, s: { run: RUN_A, at: 2 } });
    expect(chaseFaults({ s: [[KEY, 'pk1', RUN_A]] }, [], row)).toEqual({ worn: [], spent: [] });
    expect(chaseFaults({ s: [[KEY, 'pk1', RUN_B]] }, [], row)).toEqual({ worn: [], spent: [] });
    // An id logged as one kind and carried as another.
    expect(chaseFaults({ f: [[KEY, 'pk2']] }, [], row).spent).toEqual(['pk2 found as another kind']);
  });

  test('a stored clear logs each find once, vouched or not, and each spend with its first run', () => {
    const rows = new Map<string, ChaseRow>();
    const row = (id: string) => rows.get(id);
    const write = (chase: ChaseRecord, vouch: boolean, now: number) => {
      for (const [id, r] of chaseNotes(chase, row, vouch, now)) rows.set(id, r);
    };
    write({ f: [[TORCH, 'torch'], [KEY, 'pk1']] }, true, 10);
    expect(rows.get(TORCH)).toEqual({ k: 'torch', f: { at: 10, v: true } });
    // The first sighting stays: neither a later one nor an unvouched one moves it.
    write({ f: [[TORCH, 'torch']] }, false, 20);
    expect(rows.get(TORCH)).toEqual({ k: 'torch', f: { at: 10, v: true } });
    write({ s: [[KEY, 'pk1', RUN_A]] }, true, 30);
    write({ s: [[KEY, 'pk1', RUN_B]] }, true, 40);
    expect(rows.get(KEY)).toEqual({ k: 'pk1', f: { at: 10, v: true }, s: { run: RUN_A, at: 30 } });
    write({ f: [[ANNI, 'annihilus']] }, false, 50);
    expect(rows.get(ANNI)).toEqual({ k: 'annihilus', f: { at: 50, v: false } });
  });

  test("the charms a hero wears in her Charms window, by id: the ubers' two, never Gheed's Fortune", () => {
    const charms = [charm(TORCH, 'Hellfire Torch'), charm(ANNI, 'Annihilus'), { at: [4, 0], item: { i: 'c0gheed1mvjy7w6m', b: 'Grand Charm', t: 'charm', r: 'u', n: "Gheed's Fortune", l: 80 } }] as CharmRecord[];
    expect(wornChase({ hero: { charms } })).toEqual([[TORCH, 'torch'], [ANNI, 'annihilus']]);
  });

  test("validateRecord reads it from version 6 on, refuses a bad one, and an older version's", () => {
    const run = tierRun(3, 444, { v: 6, chase: { f: [[TORCH, 'torch']] } });
    expect(validateRecord(JSON.parse(JSON.stringify(run)))).toMatchObject({ chase: { f: [[TORCH, 'torch']] } });
    expect(validateRecord(JSON.parse(JSON.stringify({ ...run, chase: { f: [[TORCH, 'shako']] } })))).toEqual({ error: 'chase' });
    expect(validateRecord(JSON.parse(JSON.stringify({ ...run, v: 5 })))).toEqual({ error: 'chase' });
  });
});

/** A unique chase charm on the Charms window's cell `x`, as a record packs it. */
function charm(id: string, name: 'Hellfire Torch' | 'Annihilus', x = 0): CharmRecord {
  const s: [string, number, number?][] = name === 'Annihilus' ? [['item_allskills', 1]] : [['item_addclassskills', 3, 0]];
  return { at: [x, 0], item: { i: id, b: name === 'Annihilus' ? 'Small Charm' : 'Large Charm', t: 'charm', r: 'u', n: name, l: 99, s } } as CharmRecord;
}

function body(text: string): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield new TextEncoder().encode(text);
  })();
}

const BUILD = '20261103.1 · abcdef0';
const START = Date.parse('2026-11-03T06:00:00Z');
const RELEASES: Release[] = [{ id: '20261103.1', date: '2026-11-03', at: '2026-11-03T00:00:00Z' }];
const TABLES = {
  uniques: {
    'Peasant Crown': { props: [{ stats: [{ stat: 'item_allskills' }], min: 1, max: 1 }] },
    'Hellfire Torch': { props: [{ stats: [{ stat: 'item_addclassskills', func: 36 }], min: 0, max: 6 }] },
    Annihilus: { props: [{ stats: [{ stat: 'item_allskills', func: 1 }], min: 1, max: 1 }] },
  },
} as unknown as ItemTables;

/** The service on the suite's store, its clock at START. */
function service() {
  const store: RunStore = fresh();
  const logs: string[] = [];
  const checks = new Checks(store.checks);
  let now = START;
  const handle = leaderboardHandler({ origins: ['https://d2survivors.example'], acceptDev: false }, { store, now: () => now, log: (l) => logs.push(l), site: () => ({ releases: RELEASES, tables: TABLES }), checks });
  const post = async (path: string, payload: unknown) => {
    const r = await handle({
      method: 'POST',
      url: `/api/leaderboard${path}`,
      address: '203.0.113.7',
      headers: { contentType: 'application/json', origin: 'https://d2survivors.example', fetchSite: 'same-origin' },
      body: body(JSON.stringify(payload)),
    } satisfies LbRequest);
    return { status: r.status, json: JSON.parse(r.body) as Record<string, unknown> };
  };
  return { store, logs, post, now: () => now, tick: (ms: number) => (now += ms) };
}

let ids = 0;
const runId = () => `r_chase_${String(++ids).padStart(14, '0')}`;

/** A tier run's record `time` seconds in, version 6, wearing `charms` and carrying `chase`. */
function record(s: ReturnType<typeof service>, id: string, time: number, charms: CharmRecord[], chase?: ChaseRecord, extra: Partial<RunRecord> = {}) {
  const run = tierRun(3, time, { v: 6, runId: id, build: BUILD, endedAt: new Date(s.now()).toISOString(), pace: { kills: Math.round(time * 4), seconds: time, damage: time * 1e6, damageSeconds: time }, ...(chase && { chase }), ...extra });
  run.hero.charms = charms;
  return run;
}

/** A 444 s tier played on the service's clock, a checkpoint every 30 s (each wearing `during(t)`), then its clear. */
async function play(s: ReturnType<typeof service>, at: { charms: CharmRecord[]; chase?: ChaseRecord; during?: (t: number) => CharmRecord[]; id?: string }) {
  const id = at.id ?? runId();
  const times = Array.from({ length: 14 }, (_, i) => 30 * (i + 1));
  let clock = 0;
  for (const [k, t] of times.entries()) {
    s.tick((t - clock) * 1000);
    clock = t;
    await s.post('/checks', { v: 1, record: record(s, id, t, at.during?.(t) ?? at.charms, at.chase), k });
  }
  s.tick((444 - clock) * 1000);
  const clear = await s.post('/runs', record(s, id, 444, at.charms, at.chase, { checks: { n: times.length, h: id } }));
  return { id, clear };
}

/** Its unverified reasons, the fixture's own `chain` aside. */
const reasons = (clear: { json: Record<string, unknown> }) => ((clear.json.unverified as string[] | undefined) ?? []).filter((w) => w !== 'chain');

describe.each(STORES)('on %s', (_, make) => {
  beforeEach(() => storeKind(make));

  test('a worn Torch it never saw found is kept unverified as chase, never refused; once a clear carried its find, it counts', async () => {
    const s = service();
    const unseen = await play(s, { charms: [charm(TORCH, 'Hellfire Torch')] });
    expect(unseen.clear.status).toBe(201);
    expect(reasons(unseen.clear)).toEqual(['chase']);
    expect(s.logs).toContain("leaderboard: a tier 3 run's chase doesn't hold (amazon, level 93): torch worn unvouched");
    // Its find in the clear's record (the run it dropped in): it counts, and later clears wearing it without it count.
    const found = await play(s, { charms: [charm(ANNI, 'Annihilus')], chase: { f: [[ANNI, 'annihilus']] } });
    expect([found.clear.status, reasons(found.clear)]).toEqual([201, []]);
    const later = await play(s, { charms: [charm(ANNI, 'Annihilus')] });
    expect(reasons(later.clear)).toEqual([]);
  });

  test('an uber fought again spends its key again in a later run (builds before HOR-6641): no fault, and what it found there counts', async () => {
    const s = service();
    // Found in one clear, spent in the next (a Pandemonium run): both hold.
    await play(s, { charms: [], chase: { f: [[KEY, 'pk1']] } });
    const first = await play(s, { charms: [], chase: { s: [[KEY, 'pk1', 'r_chase_spend_a_000001']] } });
    expect(reasons(first.clear)).toEqual([]);
    // The same spend carried again by a later clear (its answer not heard yet): no second spend.
    const again = await play(s, { charms: [], chase: { s: [[KEY, 'pk1', 'r_chase_spend_a_000001']] } });
    expect(reasons(again.clear)).toEqual([]);
    // The level fought again in a run of its own, its key spent there too, and a Torch found: it holds, and counts worn.
    const retry = await play(s, { charms: [], chase: { f: [[TORCH, 'torch']], s: [[KEY, 'pk1', 'r_chase_spend_b_000002']] } });
    expect([retry.clear.status, reasons(retry.clear)]).toEqual([201, []]);
    expect(s.logs.some((l) => l.includes("chase doesn't hold"))).toBe(false);
    const worn = await play(s, { charms: [charm(TORCH, 'Hellfire Torch')] });
    expect(reasons(worn.clear)).toEqual([]);
    const player = await publicId(tierRun(3, 444).player);
    expect(s.store.chase.get(chaseKey(player, false), TORCH)).toMatchObject({ k: 'torch', f: { v: true } });
    // The first run it was spent in stays the one logged.
    expect(s.store.chase.get(chaseKey(player, false), KEY)?.s?.run).toBe('r_chase_spend_a_000001');
  });

  test('a Torch it never saw found, worn in the run and swapped out before the boss, is held against the clear', async () => {
    const s = service();
    const swapped = await play(s, { charms: [], during: (t) => (t < 300 ? [charm(TORCH, 'Hellfire Torch')] : []) });
    expect([swapped.clear.status, reasons(swapped.clear)]).toEqual([201, ['chase']]);
    // Without it, a run is as it was.
    const clean = await play(s, { charms: [] });
    expect(reasons(clean.clear)).toEqual([]);
  });

  test("a save's rows go with its player on a removal on request, Hardcore's apart", async () => {
    const s = service();
    s.store.chase.set(chaseKey('p1', false), TORCH, { k: 'torch', f: { at: 1, v: true } });
    s.store.chase.set(chaseKey('p1', true), ANNI, { k: 'annihilus', f: { at: 1, v: true } });
    s.store.chase.set(chaseKey('p2', false), KEY, { k: 'pk1', f: { at: 1, v: true } });
    expect(s.store.chase.get(chaseKey('p1', true), TORCH)).toBeUndefined();
    expect(s.store.chase.count(['p1'])).toBe(2);
    expect(s.store.chase.forget(['p1'])).toBe(2);
    expect(s.store.chase.size).toBe(1);
    expect(s.store.chase.get(chaseKey('p2', false), KEY)).toEqual({ k: 'pk1', f: { at: 1, v: true } });
  });
});

describe('the save', () => {
  test('finds and spends wait on it till a stored clear confirms them; none with SEND MY RUNS off; an edit drops them', () => {
    const save = loadSave('amazon');
    chaseFound(save, TORCH, 'torch');
    chaseFound(save, TORCH, 'torch');
    chaseSpent(save, KEY, 'pk1', RUN_A);
    expect(chaseRecord(save)).toEqual({ f: [[TORCH, 'torch']], s: [[KEY, 'pk1', RUN_A]] });
    // The record carried them; the next find came after it was made.
    const sent = chaseRecord(save)!;
    chaseFound(save, ANNI, 'annihilus');
    expect(chaseConfirmed(save, sent)).toBe(true);
    expect(save.chase).toEqual({ f: [[ANNI, 'annihilus']] });
    expect(chaseConfirmed(save, sent)).toBe(false);
    // SEND MY RUNS off: what's found then never ranks (the owner's ledger).
    save.leaderboard = { ...save.leaderboard, off: true } as typeof save.leaderboard;
    chaseFound(save, KEY, 'pk1');
    expect(save.chase).toEqual({ f: [[ANNI, 'annihilus']] });
    // Found edited: an editor could have written finds in.
    markEdited(save, ['its seal']);
    expect(save.chase).toBeUndefined();
  });

  test('an id is spent once ever (HOR-6641): the uber fought again after a clear confirmed the spend spends nothing more', () => {
    const save = loadSave('amazon');
    chaseSpent(save, KEY, 'pk1', RUN_A);
    expect(chaseConfirmed(save, chaseRecord(save)!)).toBe(true);
    expect(save.chase).toBeUndefined();
    // A Clone who outlived the tier, or the level fought again: a new run, the same id.
    chaseSpent(save, KEY, 'pk1', RUN_B);
    expect(chaseRecord(save)).toBeUndefined();
    expect(save.chaseSpent).toEqual([KEY]);
    // Not an id in the game's shape: none.
    chaseSpent(save, 'edit-key', 'pk1', RUN_A);
    expect(save.chaseSpent).toEqual([KEY]);
  });

  test('a stored save or a code keeps the ids spent, as far as they make sense', () => {
    expect(readChaseSpent([KEY, KEY, 7, 'edit-key', TORCH])).toEqual([KEY, TORCH]);
    expect(readChaseSpent([])).toBeUndefined();
    expect(readChaseSpent('x')).toBeUndefined();
  });
});
