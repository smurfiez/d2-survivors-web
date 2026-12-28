// What a run's end reads to find where its hero's gear came from (HOR-9265, `logItems.ts` claimsOf). On 8 Dec live's
// batch saves went from 415 to 686 ms on average through the day, and those over 2 s from 21 to 164 an hour: the
// biggest reader was this query, which ran json_each over the items of every run_log row of the account (about 6,900
// rows read a run's end), so it cost more the more the account had played. Here an account with a long log is asked
// for a hero's gear: what it reads stays in proportion to the ids asked, whatever the log's length, and the claims are
// those the one-pass query of HOR-8536 gave, kept here as the reference, through the fill of an account from before.
import { afterEach, describe, expect, it } from 'vitest';
import * as logItems from '../src/logItems.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureRunTables, unpackLog } from '../src/runs.ts';
import { FakeStorage } from './bindings.ts';

afterEach(() => void (FakeStorage.listen = null));

/** HOR-8536's one pass, as it was: the reference every answer is held to. */
const BEFORE = `SELECT i.id, i.run, i.act, r.proof, r.gapped FROM (
    SELECT id, run, act FROM run_items WHERE id IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT json_extract(x.value, '$.id'), l.run, json_extract(x.value, '$.act') FROM run_log l, json_each(l.data, '$.items') x
      WHERE json_extract(x.value, '$.id') IN (SELECT value FROM json_each(?1))
  ) i JOIN runs r ON r.id = i.run`;

function reference(sql: SqlStorage, ids: string[]) {
  const out = new Map<string, logItems.Claim[]>();
  for (const row of sql.exec<{ id: string; run: string; act: number; proof: string | null; gapped: number }>(BEFORE, JSON.stringify([...new Set(ids)])).toArray()) {
    const at = out.get(row.id) ?? [];
    out.set(row.id, at);
    at.push({ run: row.run, act: Number(row.act), proof: row.proof, gapped: Number(row.gapped) });
  }
  return out;
}

/** Each id's claims in the order they came: the same as the one pass's, ids and claims alike. */
const inOrder = (claims: Map<string, logItems.Claim[]>) => [...claims];

const ITEMS_A_ROW = 8;
const runId = (i: number) => `r${String(i).padStart(16, '0')}`;

/**
 * An account object's storage that has played `runs` runs, each with two run_log rows of ITEMS_A_ROW claims as its
 * archive left them (no turns), every tenth run from before HOR-8536 (its claims in run_items), and the odd ones:
 * - an id claimed by three runs (`shared`: a sold piece brought back, or a forged one under its id), one before HOR-8536;
 * - an id twice in one row (`dup`: an item changed in the batch, two hashes), and a claim with no id;
 * - claims whose run is gone (`orphan`), in run_log and in run_items;
 * - a gap (`gapped`), a refused run and runs not yet proven;
 * - the open run, with a plain row and its open row (`open: 1`, its batches' turns still in it).
 * Made as an object from before HOR-9265 holds it: its tables, then run_log's item tables taken away, then the rows.
 */
function account(runs: number) {
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  for (const name of ['run_log_in', 'run_log_out']) sql.exec(`DROP TRIGGER IF EXISTS ${name}`);
  for (const name of ['log_items', 'log_items_due']) sql.exec(`DROP TABLE IF EXISTS ${name}`);
  const cols = ['id', ...(storage.db.prepare('PRAGMA table_info(runs)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull && c.dflt_value === null && !['id', 'state'].includes(c.name)).map((c) => c.name)];
  const run = (id: string, state: string, proof: string | null, gapped = 0) => {
    const values = cols.map((c) => (c === 'id' ? id : ['cls', 'kind', 'difficulty', 'build', 'data', 'chain', 'start_save'].includes(c) ? 'x' : 1));
    sql.exec(`INSERT INTO runs (${cols.join(', ')}, state, proof, gapped) VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?)`, ...values, state, proof, gapped);
  };
  const log = (id: string, n: number, items: unknown[], open = false) =>
    sql.exec('INSERT INTO run_log (run, n, data) VALUES (?, ?, ?)', id, n, JSON.stringify({ batches: open ? [{ n: 0, turns: 'x'.repeat(2_000) }] : [], items, events: [], stacks: [], acts: [{ act: 1, seed: 1, at: 1 }], ...(open && { open: 1 }) }));
  const items = (i: number, n: number) => Array.from({ length: ITEMS_A_ROW }, (_, k) => ({ act: (k % 3) + 1, id: `i${i}_${n}_${k}`, hash: `h${k}`, rarity: 'magic' }));
  for (let i = 0; i < runs; i++) {
    const id = runId(i);
    run(id, 'ended', i % 7 === 0 ? null : i % 13 === 0 ? 'refused' : 'proven', i === 5 ? 1 : 0);
    if (i % 10 === 9) {
      for (const it of items(i, 0)) sql.exec('INSERT INTO run_items (run, act, id, hash, rarity) VALUES (?, ?, ?, ?, ?)', id, it.act, it.id, it.hash, it.rarity);
      continue;
    }
    const first = items(i, 0);
    if (i === 3) first.push({ act: 2, id: 'shared', hash: 'hs1', rarity: 'unique' }, { act: 1, id: 'dup', hash: 'hd1', rarity: 'rare' }, { act: 3, id: 'dup', hash: 'hd2', rarity: 'rare' });
    if (i === 4) first.push({ act: 1, hash: 'no-id', rarity: 'magic' } as never);
    const second = items(i, 1);
    if (i === 7) second.push({ act: 3, id: 'shared', hash: 'hs2', rarity: 'unique' });
    log(id, 0, first);
    log(id, 1, second);
  }
  sql.exec("INSERT INTO run_items (run, act, id, hash, rarity) VALUES (?, 1, 'shared', 'hs0', 'unique')", runId(9));
  sql.exec("INSERT INTO run_items (run, act, id, hash, rarity) VALUES ('rgone000000000001', 2, 'orphan', 'ho1', 'rare')");
  log('rgone000000000002', 0, [{ act: 1, id: 'orphan', hash: 'ho2', rarity: 'rare' }]);
  const open = 'ropen00000000000';
  run(open, 'open', null);
  log(open, 0, [{ act: 1, id: 'mid', hash: 'hm', rarity: 'set' }]);
  log(open, 1, [{ act: 2, id: 'fresh', hash: 'hf', rarity: 'unique' }, { act: 2, id: 'i3_0_1', hash: 'hx', rarity: 'magic' }], true);
  // The deploy: the object makes sure of its tables again.
  ensureRunTables(sql);
  ensureReplayTables(sql);
  return { storage, sql };
}

/** A hero's gear as a run's end asks for it: pieces from runs early and late, the odd ones and an id never claimed. */
const gear = (runs: number) => ['shared', 'dup', 'orphan', 'mid', 'fresh', 'i3_0_1', 'i5_1_4', `i${runs - 2}_1_7`, 'i19_0_2', `i${Math.floor(runs / 2)}_0_0`, 'never'];

/** claimsOf's answer, with the rows it wrote and SQLite's steps for it (NaN where node:sqlite can't say). */
function ask(storage: FakeStorage, ids: string[]) {
  let written = 0;
  let steps = 0;
  FakeStorage.listen = (s, _query, _bindings, w, n) => {
    if (s !== storage) return;
    written += w;
    steps += n;
  };
  const claims = logItems.claimsOf(storage.sql as unknown as SqlStorage, ids);
  FakeStorage.listen = null;
  return { claims, written, steps };
}

/** Asked until nothing more is written: the fill of an account from before done, a bounded share each time. */
function filled(storage: FakeStorage, ids: string[]) {
  const sql = storage.sql as unknown as SqlStorage;
  let calls = 0;
  for (;;) {
    const { claims, written } = ask(storage, ids);
    expect(inOrder(claims)).toEqual(inOrder(reference(sql, ids)));
    calls++;
    if (!written) return calls;
    expect(calls).toBeLessThan(1_000);
  }
}

describe("a run's end reads its hero's gear in proportion to the gear (HOR-9265)", () => {
  it('gives every claim the one pass gave, the odd ones too, before the fill, through it and after', () => {
    const { storage, sql } = account(60);
    const ids = gear(60);
    const first = ask(storage, ids).claims;
    expect(inOrder(first)).toEqual(inOrder(reference(sql, ids)));
    // The odd ones as the one pass gave them: three runs for `shared`, both of `dup`'s hashes, no run gone, the open run's.
    expect(first.get('shared')?.map((c) => c.run).sort()).toEqual([runId(3), runId(7), runId(9)]);
    expect(first.get('dup')?.map((c) => c.act)).toEqual([1, 3]);
    expect(first.has('orphan')).toBe(false);
    expect(first.get('fresh')).toEqual([{ run: 'ropen00000000000', act: 2, proof: null, gapped: 0 }]);
    expect(first.get('i3_0_1')?.length).toBe(2);
    expect(first.get('i5_1_4')).toEqual([{ run: runId(5), act: 2, proof: 'proven', gapped: 1 }]);
    expect(first.has('never')).toBe(false);
    filled(storage, ids);
    // The open run's open row made a plain one (its end), then another row and a claim of the gear more.
    sql.exec(`UPDATE run_log SET data = json_remove(data, '$.open', '$.batches') WHERE run = 'ropen00000000000' AND n = 1`);
    sql.exec("UPDATE runs SET state = 'ended' WHERE id = 'ropen00000000000'");
    sql.exec(`INSERT INTO run_log (run, n, data) VALUES (?, 2, '{"items":[{"act":1,"id":"dup","hash":"hd9"}]}')`, runId(40));
    expect(inOrder(ask(storage, ids).claims)).toEqual(inOrder(reference(sql, ids)));
    filled(storage, ids);
    // A run's archive (its rows lose their turns, keep their claims), a run gone, and a rollback's unpacking (HOR-8536:
    // run_log into run_items).
    sql.exec(`DELETE FROM runs WHERE id = ?`, runId(7));
    unpackLog(sql, (write) => storage.transactionSync(write), 30);
    expect(inOrder(ask(storage, ids).claims)).toEqual(inOrder(reference(sql, ids)));
    unpackLog(sql, (write) => storage.transactionSync(write), 1_000);
    expect(inOrder(ask(storage, ids).claims)).toEqual(inOrder(reference(sql, ids)));
  });

  it('reads no more on an account ten times as long, once its log is filled, and writes nothing', () => {
    const short = account(60);
    const long = account(600);
    filled(short.storage, gear(60));
    filled(long.storage, gear(600));
    const a = ask(short.storage, gear(60));
    const b = ask(long.storage, gear(600));
    expect(inOrder(b.claims)).toEqual(inOrder(reference(long.sql, gear(600))));
    expect([a.written, b.written]).toEqual([0, 0]);
    // SQLite's own count of the steps it took (live's rows read follow it): the same, 723 on each, where the one pass took
    // 11,129 and 105,737, ten times as many on the long one (every claim of the account read).
    if (!Number.isNaN(b.steps)) {
      expect(b.steps).toBeLessThan(a.steps * 1.5 + 200);
      expect(b.steps).toBeLessThan(2_000);
    }
    // The plan: run_log and its items read by their keys alone, never a scan of either.
    const plan = (long.sql.exec(`EXPLAIN QUERY PLAN ${logItems.CLAIMS}`, '[]').toArray() as { detail: string }[]).map((r) => r.detail).join('; ');
    expect(plan).not.toMatch(/\bSCAN (l|run_log|log_items|run_items)\b/);
  });

  it("fills an account from before in bounded shares, each a run's end, its claims right all along", () => {
    const { storage, sql } = account(600);
    const ids = gear(600);
    let most = 0;
    let calls = 0;
    for (;;) {
      const { claims, written } = ask(storage, ids);
      expect(inOrder(claims)).toEqual(inOrder(reference(sql, ids)));
      most = Math.max(most, written);
      calls++;
      if (!written) break;
    }
    // 541 runs of two rows of 8 claims: LOG_INDEX_MOST runs a share, each a row a claim and the run's mark gone.
    expect(most).toBeLessThanOrEqual(logItems.LOG_INDEX_MOST * (2 * ITEMS_A_ROW + 4));
    expect(calls).toBeGreaterThanOrEqual(Math.ceil(541 / logItems.LOG_INDEX_MOST));
  });
});
