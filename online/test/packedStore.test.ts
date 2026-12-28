// Records and verdicts kept packed (HOR-9281, packed.ts, storeSweep.ts, replays.ts slimVerdict): a packed value reads
// back exactly as the JSON it was made from, a slimmed verdict judges every claim of its run as the whole one did, the
// sweeps pack the rows from before without changing what they read as, and the bytes a run saves.
import { describe, expect, it } from 'vitest';
import { DELTA, deltaJson, deltaKey, isPacked, PACK_FROM, PACKED, packJson, readPacked, unpackJson } from '../src/packed.ts';
import { JOB_VERSION, judge, type ReplayVerdict, type RunClaims } from '../src/replayJob.ts';
import { ensureReplayTables, Replays, slimmable, slimVerdict } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureChainTables } from '../src/chain.ts';
import { ensureBoardTables } from '../src/boardRows.ts';
import { BOARD_STOPPED, BOARD_SWEEP_PART, SWEPT, sweepBoards, sweepObject, sweepObjectRows } from '../src/storeSweep.ts';
import { baseKey, d1Bases, readRecord, REBASE, storeRecord } from '../src/recordStore.ts';
import { setDial, STORE_DRY, STORE_ON } from '../src/replayCost.ts';
import { FakeStorage, testServer } from './fakes.ts';
import { testRecord } from './record.ts';

/** A deterministic stream of numbers in [0, 1): the same "random" record and keys every run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/** A Pandemonium key's mark as runPatch.ts marksOf writes one: its code and the item's id (8 random, 8 of its time). */
function keyMarks(n: number, seed = 1): string[] {
  const r = seeded(seed);
  const b36 = (len: number) => Array.from({ length: len }, () => Math.floor(r() * 36).toString(36)).join('');
  const times = Array.from({ length: 12 }, () => b36(8));
  return Array.from({ length: n }, (_, i) => `pk${1 + (i % 3)}:${b36(8)}${times[i % times.length]}`);
}

/**
 * A won run's record about the size and shape of live's (8 Dec: ~12.7 KB; its hero's gear, charms and swap the most):
 * testRecord's hero with worn and carried items, skills, passives and a merc, each item's mods as the game writes them.
 */
function heavyRecord(run: string) {
  const r = seeded(7);
  const pick = <T>(list: T[]) => list[Math.floor(r() * list.length)];
  const mods = ['+%d to Strength', '+%d to Dexterity', '+%d to Life', '+%d%% Enhanced Damage', '+%d%% Faster Cast Rate', 'All Resistances +%d', '+%d to All Skills', '%d%% Better Chance of Getting Magic Items', 'Adds %d-%d Fire Damage', '+%d Defense'];
  const item = (slot: string, i: number) => ({
    id: `i${i}${Math.floor(r() * 1e9).toString(36)}`,
    slot,
    base: pick(['Grand Charm', 'Small Charm', 'Ring', 'Amulet', 'Monarch', 'Archon Plate', 'Phase Blade', 'War Boots', 'Vampirebone Gloves', 'Spired Helm']),
    type: pick(['charm', 'ring', 'amulet', 'shield', 'armor', 'weapon', 'boots', 'gloves', 'helm']),
    rarity: pick(['magic', 'rare', 'unique', 'set', 'runeword']),
    name: pick(["Harlequin Crest", "Stormshield", "Spirit", "Enigma", "Gheed's Fortune", "Annihilus", "Skin of the Vipermagi", "Arachnid Mesh"]),
    level: 40 + Math.floor(r() * 60),
    mods: Array.from({ length: 3 + Math.floor(r() * 5) }, () => pick(mods).replace('%d', String(1 + Math.floor(r() * 40))).replace('%d', String(1 + Math.floor(r() * 40)))),
  });
  const base = testRecord('sorceress', 120, run, 92);
  return {
    ...base,
    affixes: ['Extra Strong', 'Fire Enchanted', 'Cursed'],
    hero: {
      ...base.hero,
      skills: Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, name: `Skill ${i}`, level: Math.floor(r() * 20), mod: i % 5 === 0 ? 'Mastery' : null })),
      passives: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Passive ${i}`, level: Math.floor(r() * 10) })),
      stats: Array.from({ length: 40 }, (_, i) => ({ label: `Stat ${i}`, value: String(Math.floor(r() * 500)) })),
      gear: Array.from({ length: 12 }, (_, i) => item(`slot${i}`, i)),
      swap: Array.from({ length: 3 }, (_, i) => item(`swap${i}`, 100 + i)),
      charms: Array.from({ length: 8 }, (_, i) => item('charm', 200 + i)),
      charsiRanks: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`c${i}`, Math.floor(r() * 5)])),
    },
    merc: { class: 'act2', level: 90, gear: Array.from({ length: 4 }, (_, i) => item(`merc${i}`, 300 + i)) },
    pace: { damage: 123456.789, kills: 4321, seconds: [12.5, 40.25, 88] },
  };
}

describe('a packed value (packed.ts)', () => {
  it('reads back exactly as the JSON it was made from, and JSON from before reads as it is', () => {
    for (const value of [heavyRecord('rPacked1'), { text: 'ünï ✓ 한국어 🜂'.repeat(80), n: 421.6451055021376, z: -0, list: keyMarks(200) }]) {
      const json = JSON.stringify(value);
      const stored = packJson(json);
      expect(isPacked(stored)).toBe(true);
      expect(stored.length).toBeLessThan(json.length);
      expect(unpackJson(stored)).toBe(json);
      expect(readPacked(stored)).toEqual(JSON.parse(json));
      // A row from before, JSON: as it is.
      expect(unpackJson(json)).toBe(json);
      expect(readPacked(json)).toEqual(readPacked(stored));
      // Packed once: packing it again changes nothing.
      expect(packJson(stored)).toBe(stored);
    }
  });

  it("keeps short JSON, and what wouldn't read back the same, as it is", () => {
    const short = JSON.stringify({ judged: { kind: 'proven' } });
    expect(short.length).toBeLessThan(PACK_FROM);
    expect(packJson(short)).toBe(short);
    // A lone surrogate (JSON text no UTF-8 round trip keeps whole): never packed.
    const lone = `"${'\ud800'.repeat(1)}${'x'.repeat(PACK_FROM * 2)}"`;
    expect(packJson(lone)).toBe(lone);
    // The mark never starts JSON: every value JSON.stringify writes starts otherwise.
    for (const v of [{}, [], 'x', 1, -1, true, false, null]) expect(JSON.stringify(v).startsWith(PACKED)).toBe(false);
    expect(readPacked(null)).toBeNull();
    expect(readPacked('not json')).toBeNull();
  });
});

describe("a verdict's marks slimmed (replays.ts slimVerdict)", () => {
  const held = keyMarks(558);
  const base: ReplayVerdict = { v: 1, id: 'a:softcore:r1:5', parted: null, agreed: [1, 2, 3, 4, 5], died: null, items: { a: ['h1'] }, gold: 500, xp: 900, ticks: 3000, seconds: 3, bootSeconds: 1, maxRssMB: 600, reach: { level: 90 }, marks: held, life: 1 };
  const claims = (marks: string[] | undefined): RunClaims => ({ upTo: 5, items: [{ id: 'a', act: 1, hash: 'h1' }], gold: 500, xp: 900, died: null, tail: false, reach: { level: 90 }, ...(marks && { marks }) });

  it('judges every claim of its run as the whole verdict did: held ones proven, any other refused', () => {
    // What the run's batches claimed: two the replay held, one it never did (a forged key), one held before the run.
    const forged = 'pk2:forgedforgedforge';
    const claimed = [held[3], held[400], forged, held[0]];
    const slim = slimVerdict(base, claimed);
    expect(slim.marks).toEqual([held[0], held[3], held[400]]);
    // Every set of its claims a judge may read (a job's to its act, a refused run's before its part): the same answer.
    const sets: (string[] | undefined)[] = [undefined, [], [held[3]], [held[3], held[400]], [forged], [held[0], forged], claimed];
    for (const set of sets) {
      expect(judge(slim, claims(set))).toEqual(judge(base, claims(set)));
      expect((set ?? []).filter((m) => !(slim.marks ?? []).includes(m))).toEqual((set ?? []).filter((m) => !(base.marks ?? []).includes(m)));
    }
    expect(judge(slim, claims([forged]))).toMatchObject({ kind: 'refused', why: `${forged} claimed, never replayed` });
    // Every other field whole, the keys in their order.
    expect(Object.keys(slim)).toEqual(Object.keys(base));
    expect({ ...slim, marks: undefined }).toEqual({ ...base, marks: undefined });
  });

  it('keeps a verdict as it is where its run may claim more, or it has no marks', () => {
    expect(slimVerdict(base, null)).toBe(base);
    const none = { ...base, marks: undefined };
    expect(slimVerdict(none, [held[1]])).toBe(none);
    // An empty list stays a list (a build that reads marks), never "no marks" (a build before HOR-7598).
    expect(slimVerdict(base, []).marks).toEqual([]);
    const ended = { ended: 5, acts: 5 };
    expect(slimmable(ended, { up_to: 5, tail: 0 }, { batches: [] })).toBe(true);
    expect(slimmable({ ended: null, acts: 5 }, { up_to: 5, tail: 0 }, { batches: [] })).toBe(false);
    expect(slimmable(ended, { up_to: 4, tail: 0 }, { batches: [] })).toBe(false);
    expect(slimmable(ended, { up_to: 5, tail: 1 }, { batches: [] })).toBe(false);
    expect(slimmable(ended, { up_to: 5, tail: 0 }, null)).toBe(false);
    expect(slimmable({ ended: 5, acts: 0 }, { up_to: 1, tail: 0 }, { batches: [] })).toBe(true);
  });
});

describe("a hero's whole key hoard in a verdict (HOR-9297)", () => {
  // A live hoarder's (3 Dec): 377 Keys of Terror, 146 of Hate, 8 of Destruction, each mark ~24 bytes.
  const hoard = [...keyMarks(531, 7)];
  const base: ReplayVerdict = { v: 1, id: 'a:softcore:r1:1', parted: null, agreed: [1], died: null, items: { a: ['h1'] }, gold: 500, xp: 900, ticks: 3000, seconds: 3, bootSeconds: 1, maxRssMB: 600, reach: { level: 90 }, marks: hoard, life: 1 };

  it('keeps it small: only the marks its run claimed, whatever the hero holds', () => {
    const found = 'pk1:foundfoundfound1';
    const whole = { ...base, marks: [...hoard, found] };
    const slim = slimVerdict(whole, [found]);
    const empty = JSON.stringify({ ...whole, marks: [] }).length;
    expect(JSON.stringify(whole).length - empty).toBeGreaterThan(12_000);
    expect(JSON.stringify(slim).length - empty).toBeLessThan(40);
    // A run that only spends a key claims nothing: no marks kept.
    expect(slimVerdict({ ...base, marks: hoard.slice(1) }, []).marks).toEqual([]);
  });

  /**
   * A refused run on an account object built row by row: one act whose replay parted at tick 900 (the two worlds agreed
   * to 600), its first batch (ticks 0-300) claiming `early` and its second (300-1800) `late`.
   */
  async function refusedFacts(marks: string[], early: string, late: string) {
    const s = testServer({ REPLAY_SAMPLE: 'none' });
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    ensureRunTables(sql);
    ensureReplayTables(sql);
    ensureChainTables(sql);
    ensureBoardTables(sql);
    const id = 'rkeys0000000000000';
    sql.exec(
      `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
       VALUES (?, 'paladin', 'terror', 'hell', 2, 'dev', 'd', 1, 1000, 'ended', 61000, 'quit', 1, NULL, 2, 'c', 1800, 61000, 1, 0, 0, 0, 0, 0, 0, NULL, '', 'refused', 0)`,
      id,
    );
    const batch = (n: number, from: number, ticks: number, mark: string) =>
      sql.exec("INSERT INTO run_turns (run, n, tail, act, from_tick, ticks, sum, log, turns, at, gold, xp, reach, marks, checked) VALUES (?, ?, 0, 1, ?, ?, NULL, NULL, '[]', 1, 0, 0, NULL, ?, NULL)", id, n, from, ticks, JSON.stringify([mark]));
    batch(1, 0, 300, early);
    batch(2, 300, 1500, late);
    const why = "the world's checksum differs";
    const job = `aKEYS:softcore:${id}:1`;
    // As kept: the whole list, as every build before HOR-9297 kept it with the `pack-stored` dial off, or slimmed.
    const verdict = { v: JOB_VERSION, id: job, parted: { act: 1, tick: 900, why, window: [600, 900] }, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 900, seconds: 1, bootSeconds: 1, maxRssMB: 600, marks, judged: { kind: 'refused', act: 1, tick: 900, why } };
    const facts = async (kept: object) => {
      sql.exec('DELETE FROM replay_jobs');
      sql.exec("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict, applied) VALUES (?, ?, 1, 0, 'climb', 400, 'done', 1, 1, 2, ?, 1)", job, id, JSON.stringify(kept));
      const replays = new Replays({ sql, env: s.env, account: { id: 'aKEYS', created: 0 }, mode: 'softcore', load: () => ({ version: 1, save: {} as never }), write: () => undefined, state: () => 'active', retryAt: () => undefined } as never) as unknown as {
        run(id: string): unknown;
        refusingVerdicts(id: string): unknown[];
        refusedFacts(run: unknown, verdicts: unknown[]): Promise<{ before: string | null; past: string[] }>;
      };
      return replays.refusedFacts(replays.run(id), replays.refusingVerdicts(id));
    };
    return { whole: await facts(verdict), slim: await facts(slimVerdict(verdict, [early, late])) };
  }

  it("reads an old verdict with the whole list as before, and a slimmed one the same: what a refused run's facts say", async () => {
    // Its replay held the hoard and the first batch's key, never the second's: past the part, a key never replayed.
    const after = await refusedFacts([...hoard, 'pk1:earlyearlyearly1'], 'pk1:earlyearlyearly1', 'pk2:latelatelatela1');
    expect(after.whole.before).toBeNull();
    expect(after.whole.past).toContain('pk2:latelatelatela1 claimed, never replayed');
    expect(after.slim).toEqual(after.whole);
    // Its replay never held the first batch's key: refused before the part, either way.
    const before = await refusedFacts(hoard, 'pk1:earlyearlyearly1', 'pk2:latelatelatela1');
    expect(before.whole.before).toBe('pk1:earlyearlyearly1 claimed, never replayed');
    expect(before.slim).toEqual(before.whole);
    // A hoard key the run claimed again (dropped and picked up: a claim, though held at its start): held, either way.
    const again = await refusedFacts(hoard, hoard[5], hoard[9]);
    expect(again.whole).toMatchObject({ before: null });
    expect(again.whole.past.some((p) => p.includes('never replayed'))).toBe(false);
    expect(again.slim).toEqual(again.whole);
  });
});

describe('the bytes a won run saves (HOR-9281)', () => {
  it('packs its record (kept twice) and its verdict to well under half', () => {
    const record = JSON.stringify(heavyRecord('rSize0001'));
    const page = JSON.stringify({ ...heavyRecord('rSize0001'), player: 'onlinexxxxxxxxxxxxxx', receivedAt: '2026-12-08T12:00:00.000Z' });
    const verdict = JSON.stringify({ ...{ v: 1, id: 'a:softcore:rSize0001:5', parted: null, agreed: [1, 2, 3, 4, 5], died: null, items: { a: ['h1'] }, gold: 500, xp: 900 }, marks: keyMarks(558), judged: { kind: 'proven', acts: [1, 2, 3, 4, 5], died: null } });
    const slim = JSON.stringify(slimVerdict(JSON.parse(verdict) as ReplayVerdict, []));
    const before = record.length + page.length + verdict.length;
    const after = packJson(record).length + packJson(page).length + packJson(slim).length;
    console.log(`HOR-9281: a won run's record, its board row's and its verdict: ${before} bytes as JSON, ${after} packed (${Math.round((1 - after / before) * 100)}% less)`);
    expect(record.length).toBeGreaterThan(8000);
    expect(packJson(record).length).toBeLessThan(record.length * 0.5);
    expect(packJson(slim).length).toBeLessThan(verdict.length * 0.1);
    expect(after).toBeLessThan(before * 0.45);
  });
});

describe("an account object's records from before kept against bases (storeSweep.ts sweepObjectRows)", () => {
  function objectWith(records: number) {
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    sql.exec('CREATE TABLE run_records (run TEXT PRIMARY KEY, record TEXT NOT NULL, fault TEXT, at INTEGER NOT NULL)');
    sql.exec('CREATE TABLE runs (id TEXT PRIMARY KEY, cls TEXT NOT NULL, started INTEGER NOT NULL)');
    sql.exec('CREATE TABLE replay_jobs (id TEXT PRIMARY KEY, run TEXT NOT NULL, up_to INTEGER NOT NULL, tail INTEGER NOT NULL, verdict TEXT)');
    for (let i = 0; i < records; i++) {
      const run = `r${String(i).padStart(4, '0')}`;
      // Her runs, run after run: the same gear, her pace and time each its own.
      const json = JSON.stringify({ ...heavyRecord(run), pace: { damage: i * 1000.5, kills: i, seconds: [i] }, time: 100 + i });
      sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, 0)', run, json);
      sql.exec("INSERT INTO runs (id, cls, started) VALUES (?, 'sorceress', ?)", run, 1000 + i);
    }
    // A verdict: left as it is (packed alone, it'd cost the nightly archive more than it saves).
    sql.exec('INSERT INTO replay_jobs (id, run, up_to, tail, verdict) VALUES (?, ?, 1, 0, ?)', 'j0', 'r0000', JSON.stringify({ v: 1, marks: keyMarks(100) }));
    return { storage, sql };
  }

  it('keeps each record against a base exactly as its JSON, a share a pass, the verdicts as they are, and is done', () => {
    const { storage, sql } = objectWith(5);
    const rows = () => new Map([...storage.db.prepare('SELECT run AS k, record AS v FROM run_records UNION ALL SELECT id, verdict FROM replay_jobs').all()].map((r: any) => [r.k, r.v as string]));
    const before = rows();
    expect(sweepObjectRows(sql, 2)?.written).toBe(2);
    expect(storage.db.prepare('SELECT tbl, after, done FROM store_sweep ORDER BY tbl').all()).toEqual([{ tbl: 'run_records:at', after: '1001|r0001', done: 0 }]);
    expect(sweepObjectRows(sql, 2)?.written).toBe(2);
    const last = sweepObjectRows(sql, 2)!;
    expect(last.written).toBe(1);
    // Its totals: five rows, one base (its JSON counted whole: the ratio climbs as the base serves more), no mismatch.
    expect(last.total).toMatchObject({ rows: 5, bases: 1, mismatches: 0 });
    expect(last.total.ratio).toBeGreaterThan(1.2);
    expect(storage.db.prepare('SELECT done FROM store_sweep').get()).toEqual({ done: 1 });
    const after = rows();
    expect(after.get('j0')).toBe(before.get('j0'));
    for (const [k, v] of before) {
      if (k === 'j0') continue;
      expect(deltaKey(after.get(k))).toBe(baseKey(before.get('r0000')!));
      expect(readRecord(sql, after.get(k)!)).toBe(v);
      // Each against her first record, its base: a fraction of packing it alone.
      if (k !== 'r0000') expect(after.get(k)!.length).toBeLessThan(packJson(v).length / 5);
    }
    expect(storage.db.prepare('SELECT key, grp FROM record_bases').all()).toEqual([{ key: baseKey(before.get('r0000')!), grp: 'sorceress' }]);
    // Done: a pass after reads its cursor alone and writes nothing.
    expect(sweepObjectRows(sql, 2)).toBeNull();
  });

  it('a dry run writes no record and no base, and reports what the sweep then writes', () => {
    const { storage, sql } = objectWith(5);
    const rows = () => storage.db.prepare('SELECT run, record FROM run_records ORDER BY run').all();
    const before = rows();
    const a = sweepObjectRows(sql, 3, 1, true)!;
    const b = sweepObjectRows(sql, 3, 1, true)!;
    expect(sweepObjectRows(sql, 3, 1, true)).toBeNull();
    expect(rows()).toEqual(before);
    expect(storage.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'record_bases'").get()).toEqual({ n: 0 });
    expect([a.dry, a.written, a.rows, b.rows]).toEqual([true, 0, 3, 2]);
    // The bases the sweep makes (one), and its bytes.
    expect(b.total).toMatchObject({ rows: 5, bases: 1, mismatches: 0 });
    expect(b.total.ratio).toBeGreaterThan(1.2);
    // The sweep after it starts from the first row: its own cursor.
    const real = sweepObjectRows(sql, 10, 1)!;
    expect([real.dry, real.written, real.total.bases]).toEqual([false, 5, 1]);
    expect(real.total.dict).toBe(b.total.dict);
  });

  it("reads the records in time order, never by run id, and starts again past a cursor by id (HOR-9281, 10 Dec)", () => {
    // Her gear grows run after run: each record near the one before it, far from her first. Run ids are random, so
    // by id each met a base from any time of her play, and on live (9 Dec's dry run) most became bases of their own.
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    sql.exec('CREATE TABLE run_records (run TEXT PRIMARY KEY, record TEXT NOT NULL, fault TEXT, at INTEGER NOT NULL)');
    sql.exec('CREATE TABLE runs (id TEXT PRIMARY KEY, cls TEXT NOT NULL, started INTEGER NOT NULL)');
    const ids = ['rQ', 'rC', 'rX', 'rA', 'rM', 'rF', 'rZ', 'rB'];
    let gear = keyMarks(300, 1);
    const json = new Map<string, string>();
    ids.forEach((run, i) => {
      gear = [...gear.slice(8), ...keyMarks(8, 100 + i)];
      json.set(run, JSON.stringify({ runId: run, gear, time: i }));
      sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, ?)', run, json.get(run)!, i);
      sql.exec("INSERT INTO runs (id, cls, started) VALUES (?, 'sorceress', ?)", run, 1000 + i);
    });
    // A cursor and bases by id from before (9 Dec's dry run): read past, never on.
    sql.exec("CREATE TABLE store_sweep (tbl TEXT PRIMARY KEY, after TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, stopped TEXT, rows INTEGER NOT NULL DEFAULT 0, json INTEGER NOT NULL DEFAULT 0, packed INTEGER NOT NULL DEFAULT 0, dict INTEGER NOT NULL DEFAULT 0, bases INTEGER NOT NULL DEFAULT 0, mismatches INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID");
    sql.exec("INSERT INTO store_sweep (tbl, after) VALUES ('run_records:dry', 'rM')");
    sql.exec('CREATE TABLE store_dry_bases (grp TEXT PRIMARY KEY, run TEXT NOT NULL) WITHOUT ROWID');
    sql.exec("INSERT INTO store_dry_bases (grp, run) VALUES ('sorceress', 'rZ')");
    const dry = sweepObjectRows(sql, 3, 1, true)!;
    expect(storage.db.prepare("SELECT after FROM store_sweep WHERE tbl = 'run_records:at:dry'").get()).toEqual({ after: '1002|rX' });
    // Its base one of this pass's three, never the base by id from before.
    expect(['rQ', 'rC', 'rX']).toContain((storage.db.prepare('SELECT run FROM store_dry_bases').get() as { run: string }).run);
    expect(dry.rows).toBe(3);
    // Applied, in time order: each read back as its JSON, and fewer bases than by id.
    const real = sweepObjectRows(sql, 20, 1)!;
    expect(real).toMatchObject({ written: 8, mismatches: 0 });
    for (const [run, text] of json) expect(readRecord(sql, (storage.db.prepare('SELECT record FROM run_records WHERE run = ?').get(run) as { record: string }).record)).toBe(text);
    const byTime = real.total.bases;
    const sorted = [...ids].sort();
    let byId = 0;
    let base: { key: string; json: string } | null = null;
    for (const run of sorted) {
      const text = json.get(run)!;
      const d = base ? deltaJson(text, base) : null;
      if (!d || d.length > REBASE * text.length) {
        byId++;
        base = { key: baseKey(text), json: text };
      }
    }
    expect(byTime).toBeLessThan(byId);
  });

  it('a row that reads back otherwise once written is written back as its JSON, and the sweep stops for good', () => {
    const { storage, sql } = objectWith(3);
    const before = storage.db.prepare('SELECT run, record FROM run_records ORDER BY run').all();
    // Its base changed under it once written (as a broken write would): the read back isn't its JSON.
    const real = sql.exec.bind(sql);
    let broke = false;
    (sql as { exec: SqlStorage['exec'] }).exec = ((q: string, ...a: SqlStorageValue[]) => {
      if (!broke && q.startsWith('SELECT record FROM run_records WHERE run = ?')) {
        broke = true;
        real("UPDATE record_bases SET json = json || ' '");
      }
      return real(q, ...a);
    }) as SqlStorage['exec'];
    const r = sweepObjectRows(sql, 10, 1)!;
    expect(r).toMatchObject({ written: 0, mismatches: 1 });
    expect(r.stopped).toMatch(/r0000 read back otherwise/);
    expect(storage.db.prepare('SELECT run, record FROM run_records ORDER BY run').all()).toEqual(before);
    expect(sweepObjectRows(sql, 10, 1)).toBeNull();
  });

  it('runs only while the account rests between runs, and with the dial at 1 or 2', async () => {
    const s = testServer();
    const { storage, sql } = objectWith(2);
    const before = storage.db.prepare('SELECT record FROM run_records').all();
    sql.exec("ALTER TABLE runs ADD COLUMN ended INTEGER");
    expect(await sweepObject(sql, s.env, s.now)).toBeNull();
    await setDial(s.env, 'packStored', STORE_ON, s.now);
    sql.exec("UPDATE runs SET ended = NULL WHERE id = 'r0001'");
    expect(await sweepObject(sql, s.env, s.now)).toBeNull();
    expect(storage.db.prepare('SELECT record FROM run_records').all()).toEqual(before);
    sql.exec("UPDATE runs SET ended = 1");
    expect((await sweepObject(sql, s.env, s.now))?.written).toBe(2);
  });

  it('writes no cursor on an account whose records are all kept so already (one made since)', () => {
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    sql.exec('CREATE TABLE run_records (run TEXT PRIMARY KEY, record TEXT NOT NULL, fault TEXT, at INTEGER NOT NULL)');
    sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, 0)', 'r1', storeRecord(sql, 'sorceress', 'r1', JSON.stringify(heavyRecord('r1')), 0));
    expect(sweepObjectRows(sql)).toBeNull();
    expect(storage.db.prepare('SELECT tbl, done FROM store_sweep').all()).toEqual([{ tbl: 'run_records:at', done: 1 }]);
  });

  it('a record unlike its base becomes a base of its own; a record written again keeps reading as itself', () => {
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    const a = JSON.stringify(heavyRecord('rA'));
    const b = JSON.stringify({ runId: 'rB', marks: keyMarks(400, 9) });
    const sa = storeRecord(sql, 'sorceress', 'rA', a, 1);
    const sb = storeRecord(sql, 'sorceress', 'rB', b, 2);
    expect([deltaKey(sa), deltaKey(sb)]).toEqual([baseKey(a), baseKey(b)]);
    // rA written again, changed: a key of its own, and both its texts read as written.
    const a2 = JSON.stringify({ ...heavyRecord('rA'), time: 999 });
    const sa2 = storeRecord(sql, 'amazon', 'rA', a2, 3);
    expect(deltaKey(sa2)).toBe(baseKey(a2));
    expect([readRecord(sql, sa), readRecord(sql, sb), readRecord(sql, sa2)]).toEqual([a, b, a2]);
    // A key names the same JSON whatever object makes it (an object restored from a backup makes the same keys).
    const other = new FakeStorage().sql as unknown as SqlStorage;
    expect(deltaKey(storeRecord(other, 'sorceress', 'rZ', a, 9))).toBe(baseKey(a));
    expect(baseKey(a)).toMatch(/^h[0-9a-z]{22}$/);
    expect(baseKey(a)).not.toBe(baseKey(`${a} `));
  });
});

describe("D1's board rows from before kept against bases (storeSweep.ts sweepBoards)", () => {
  const insert = (s: ReturnType<typeof testServer>, table: string, id: string, record: string) =>
    s.db.prepare(`INSERT INTO ${table} (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record${table === 'board_runs_reset' ? ', reset_at, logs_gone' : ''}) VALUES (?, 'a1', 'p1', 'softcore', 3, 'sorceress', 1, 0, 100, 1, 'proven', 0, '{}', ?${table === 'board_runs_reset' ? ', 1, 0' : ''})`).run(id, record);

  it('does nothing while the dial is off, then keeps every row against a base exactly, a row its run wrote since kept as written', async () => {
    const s = testServer();
    s.db.prepare("INSERT INTO accounts (id, address, name, created, state) VALUES ('a1', NULL, 'Gheed', 1, 'active')").run();
    const texts = new Map<string, string>();
    for (let i = 0; i < BOARD_SWEEP_PART + 7; i++) {
      const json = JSON.stringify({ ...heavyRecord(`rB${i}`), time: 100 + i });
      texts.set(`rB${i}`, json);
      insert(s, 'board_runs', `rB${i}`, json);
    }
    const reset = JSON.stringify(heavyRecord('rR0'));
    insert(s, 'board_runs_reset', 'rR0', reset);
    expect(await sweepBoards(s.env, s.now)).toBeNull();
    // The dry run: no row and no base written, its own cursors and totals, then the sweep from the first row.
    await setDial(s.env, 'packStored', STORE_DRY, s.now);
    const dry = (await sweepBoards(s.env, s.now))!;
    expect(dry).toMatchObject({ dry: true, written: 0, rows: BOARD_SWEEP_PART + 8, bases: 1, mismatches: 0 });
    expect(dry.ratio).toBeGreaterThan(3);
    expect(await sweepBoards(s.env, s.now)).toBeNull();
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM board_runs WHERE substr(record, 1, 1) = '~'").get()).toEqual({ n: 0 });
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM record_bases').get()).toEqual({ n: 0 });
    expect(s.db.prepare("SELECT value FROM settings WHERE key = 'store.dry.rows'").get()).toEqual({ value: BOARD_SWEEP_PART + 8 });
    await setDial(s.env, 'packStored', STORE_ON, s.now);
    // The first part read, then its run writes one of them anew (as its row is written again): that one is kept.
    const db = s.env.DB;
    let raced = false;
    const racing = {
      ...db,
      prepare: db.prepare.bind(db),
      async batch(statements: D1PreparedStatement[]) {
        if (!raced) {
          raced = true;
          s.db.prepare('UPDATE board_runs SET record = ? WHERE id = ?').run('{"written":"since"}', 'rB1');
        }
        return db.batch(statements);
      },
    } as unknown as D1Database;
    expect((await sweepBoards({ ...s.env, DB: racing }, s.now))?.written).toBe(BOARD_SWEEP_PART - 1 + 7 + 1);
    const all = s.db.prepare('SELECT id, account, record FROM board_runs UNION ALL SELECT id, account, record FROM board_runs_reset').all() as { id: string; account: string; record: string }[];
    const bases = await d1Bases(s.env, all);
    for (const [id, json] of texts) {
      const stored = all.find((r) => r.id === id)!.record;
      if (id === 'rB1') expect(stored).toBe('{"written":"since"}');
      else {
        expect(deltaKey(stored)).toBe('.rB0');
        expect(unpackJson(stored, bases('a1'))).toBe(json);
        if (id !== 'rB0') expect(stored.length).toBeLessThan(packJson(json).length / 5);
      }
    }
    expect(unpackJson(all.find((r) => r.id === 'rR0')!.record, bases('a1'))).toBe(reset);
    // One base, made from the first row: the rest kept against it.
    expect(s.db.prepare('SELECT account, key, grp FROM record_bases').all()).toEqual([{ account: 'a1', key: '.rB0', grp: 'softcore:sorceress' }]);
    // Swept to their ends: the next cron reads no row of either.
    expect(s.db.prepare("SELECT key, value FROM settings WHERE key LIKE 'store.board-%' ORDER BY key").all()).toEqual([
      { key: 'store.board-runs-after', value: SWEPT },
      { key: 'store.board-runs-reset-after', value: SWEPT },
    ]);
    expect(await sweepBoards(s.env, s.now)).toBeNull();
  });

  it('a row that reads back otherwise once written is written back as its JSON, and the sweep stops for good', async () => {
    const s = testServer();
    s.db.prepare("INSERT INTO accounts (id, address, name, created, state) VALUES ('a1', NULL, 'Gheed', 1, 'active')").run();
    for (let i = 0; i < 3; i++) insert(s, 'board_runs', `rB${i}`, JSON.stringify({ ...heavyRecord(`rB${i}`), time: i }));
    const before = s.db.prepare('SELECT id, record FROM board_runs ORDER BY id').all();
    await setDial(s.env, 'packStored', STORE_ON, s.now);
    // Its base changed once written, before the read back (as a broken write would).
    const db = s.env.DB;
    const broken = {
      ...db,
      prepare: (q: string) => {
        if (q.startsWith('SELECT rowid AS k, account, record FROM board_runs WHERE rowid IN')) s.db.prepare("UPDATE record_bases SET json = json || ' '").run();
        return db.prepare(q);
      },
      batch: db.batch.bind(db),
    } as unknown as D1Database;
    const r = (await sweepBoards({ ...s.env, DB: broken }, s.now))!;
    expect(r.written).toBe(0);
    expect(r.stopped).toMatch(/read back otherwise/);
    expect(s.db.prepare('SELECT id, record FROM board_runs ORDER BY id').all()).toEqual(before);
    expect(s.db.prepare(`SELECT value FROM settings WHERE key = '${BOARD_STOPPED}'`).get()).toEqual({ value: 1 });
    expect(await sweepBoards(s.env, s.now)).toBeNull();
  });

  it('stops a pass where a read took BOARD_BUSY_MS, and goes on from there at the next cron', async () => {
    const s = testServer();
    s.db.prepare("INSERT INTO accounts (id, address, name, created, state) VALUES ('a1', NULL, 'Gheed', 1, 'active')").run();
    for (let i = 0; i < BOARD_SWEEP_PART * 2; i++) insert(s, 'board_runs', `rB${i}`, JSON.stringify({ ...heavyRecord(`rB${i}`), time: i }));
    await setDial(s.env, 'packStored', STORE_ON, s.now);
    let t = 0;
    // Every call to the clock 300 ms on: each part's read "took" BOARD_BUSY_MS.
    const slow = () => (t += 300);
    expect((await sweepBoards(s.env, s.now, slow))?.rows).toBe(BOARD_SWEEP_PART);
    expect((await sweepBoards(s.env, s.now))?.rows).toBe(BOARD_SWEEP_PART);
  });
});

describe('a value kept against a base (packed.ts deltaJson, HOR-9281)', () => {
  it('reads back exactly, costs a fraction of its packing where it shares its base, and never reads without its base', () => {
    const base = JSON.stringify(heavyRecord('rA'));
    const next = JSON.stringify({ ...heavyRecord('rB'), pace: { damage: 1, kills: 2, seconds: [3] }, time: 77 });
    const stored = deltaJson(next, { key: 'rA', json: base })!;
    expect(stored.startsWith(`${DELTA}rA:`)).toBe(true);
    expect(deltaKey(stored)).toBe('rA');
    expect(isPacked(stored)).toBe(true);
    expect(unpackJson(stored, (k) => (k === 'rA' ? base : null))).toBe(next);
    expect(stored.length).toBeLessThan(packJson(next).length / 4);
    // Its base unknown, or another base given under its key: an error, never a wrong value.
    expect(() => unpackJson(stored)).toThrow(/base rA unknown/);
    expect(() => unpackJson(stored, () => JSON.stringify(heavyRecord('rZ')).replace(/i\d/g, 'x'))).toThrow();
    expect(readPacked(stored)).toBeNull();
    expect(readPacked(stored, () => base)).toEqual(JSON.parse(next));
    // A value its own base: a few bytes.
    expect(deltaJson(base, { key: 'rA', json: base })!.length).toBeLessThan(200);
    // Unicode, and a key that would read wrong.
    const text = JSON.stringify({ name: 'Ñandú 鬼 🗡️', n: -0 });
    expect(unpackJson(deltaJson(text, { key: 'k', json: base })!, () => base)).toBe(text);
    expect(deltaJson(text, { key: 'a:b', json: base })).toBeNull();
    expect(deltaJson(text, { key: '', json: base })).toBeNull();
    expect(deltaJson('"\uD800"', { key: 'k', json: base })).toBeNull();
  });
});

it('a value read against a wrong base is an error, however alike the bases (zlib checks the dictionary)', () => {
  const base = JSON.stringify(heavyRecord('rA'));
  const stored = deltaJson(JSON.stringify(heavyRecord('rB')), { key: 'rA', json: base })!;
  expect(() => unpackJson(stored, () => `[${base.slice(1)}`)).toThrow();
  expect(() => unpackJson(stored, () => `${base} `)).toThrow();
});
