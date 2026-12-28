// The board places HOR-8921 lost, given back (HOR-8934, restoreRecords.ts): a Terror win of HOR-8921's window that kept
// no record gets one made of what its object kept (its tier, its time to its boss's fall, that fall's act, its proof)
// and its class's nearest kept sheet, and places on its board as any run does; an uber's clear, a run outside the window
// and a run already holding a record are left as they are; and `undo` takes back exactly what it gave.
import { describe, expect, it } from 'vitest';
import { ensureBoardTables, type BoardHost } from '../src/boardRows.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureChainTables } from '../src/chain.ts';
import { applyRestore, LOST_FROM, LOST_UNTIL, planAnswer, RESTORED, restoredRuns, restorePlan, undoRestore } from '../src/restoreRecords.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

const ID = 'aEEEEEEEEEEEE';
const MIN = 60_000;

function objectOf() {
  const s = testServer();
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(ID, 'nEEEEE', LOST_FROM - 30 * 86_400_000, 'active');
  const storage = new FakeStorage();
  const sql = storage.sql as unknown as SqlStorage;
  ensureRunTables(sql);
  ensureReplayTables(sql);
  ensureChainTables(sql);
  ensureBoardTables(sql);
  const host: BoardHost = { sql, env: s.env, account: { id: ID, created: LOST_FROM - 30 * 86_400_000 }, mode: 'softcore', load: () => ({ save: {} as never }) };
  let n = 0;
  /** A ranked Terror win ended `ended`, its last boss fallen at `fall` naming `fallTier` (the run's tier by default). */
  const win = (o: { cls?: string; kind?: string; tier: number; ended: number; ticks?: number; fall?: { tick: number; act: number; tier?: number } | null; proof?: string | null; hidden?: number; level?: number }) => {
    const id = `r${String(++n).padStart(16, '0')}`;
    sql.exec(
      `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden, archived)
       VALUES (?, ?, ?, 'hell', ?, '20261130.2', 'd', 1, ?, 'ended', ?, 'won', 1, NULL, 3, 'c', ?, ?, 2, 0, 0, 0, 0, 0, 0, NULL, '', ?, ?, 2)`,
      id, o.cls ?? 'assassin', o.kind ?? 'terror', o.tier, o.ended - 5 * MIN, o.ended, o.ticks ?? 5000, o.ended, o.proof === undefined ? 'proven' : o.proof, o.hidden ?? 0,
    );
    if (o.fall !== null) {
      const fall = o.fall ?? { tick: 4221, act: 2 };
      sql.exec("INSERT INTO run_events (run, n, kind, tick, data, at) VALUES (?, 2, 'boss', ?, ?, ?)", id, fall.tick, JSON.stringify({ act: fall.act, last: true, tier: fall.tier ?? o.tier }), o.ended);
    }
    if (o.level !== undefined) {
      sql.exec(
        "INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict) VALUES (?, ?, 2, 0, 'climb', 250, 'done', 0, ?, ?, ?)",
        `${ID}:softcore:${id}:2`, id, o.ended, o.ended + MIN, JSON.stringify({ v: 1, agreed: [1, 2], reach: { level: o.level, cleared: o.tier } }),
      );
    }
    return id;
  };
  /** The record the game sent and the server kept for run `id`: her sheet. */
  const kept = (id: string, tier: number, sheet = 'the Desert Mercenary without jewels') =>
    sql.exec(
      'INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, 1)',
      id,
      JSON.stringify({
        v: 6, runId: 'client', player: 'p', name: 'n', build: '20261130.1 · abc', platform: 'desktop', lang: 'ko', endedAt: 'x',
        board: { kind: 'tier', tier }, time: 125.2, continued: true, act: 2, replay: false, affixes: ['Extra Fast'],
        hero: { class: 'assassin', level: 99, xp: 5865600, glow: false, skills: [{ id: 'bladesOfIce', name: 'Blades of Ice', level: 40, tree: 1 }], gear: [] },
        merc: { type: 'desert', name: sheet, picks: [] }, pace: { kills: 8667, seconds: 133.1 }, flags: [], notes: [],
      }),
    );
  const row = (id: string) => s.db.prepare('SELECT tier, class, time, proof, hidden, level, row, record FROM board_runs WHERE id = ?').get(id) as { tier: number; class: string; time: number; proof: string; hidden: number; level: number; row: string; record: string } | undefined;
  return { s, sql, host, win, kept, row };
}

describe("HOR-8921's lost board places given back (HOR-8934)", () => {
  it("gives a lost win its place: the server's tier, time and act, her class's nearest sheet, her replay's level", async () => {
    const o = objectOf();
    const before = o.win({ tier: 585, ended: LOST_FROM + 80 * MIN, fall: { tick: 3755, act: 2 } });
    o.kept(before, 585);
    const lost = o.win({ tier: 1115, ended: LOST_FROM + 20 * 3_600_000, ticks: 4618, fall: { tick: 4221, act: 2 }, level: 99 });
    const plan = restorePlan(o.sql);
    expect(planAnswer(plan)).toMatchObject({ restore: [{ id: lost, cls: 'assassin', tier: 1115, time: 140.7, act: 2, proof: 'proven', sheet: before, fault: null }], best: { assassin: 1115 }, skipped: {} });
    // A dry run writes nothing.
    expect(o.sql.exec('SELECT run FROM run_records WHERE run = ?', lost).toArray()).toEqual([]);
    expect(o.row(lost)).toBeUndefined();

    expect(await applyRestore(o.host, plan, LOST_UNTIL + 3_600_000)).toBe(1);
    const shown = o.row(lost)!;
    expect(shown).toMatchObject({ tier: 1115, class: 'assassin', time: 140.7, proof: 'proven', hidden: 0, level: 99 });
    expect(JSON.parse(shown.row)).toMatchObject({ continued: true, glow: false, act: 2 });
    const record = JSON.parse(shown.record);
    expect(record).toMatchObject({ runId: lost, build: '20261130.2', board: { kind: 'tier', tier: 1115 }, time: 140.7, act: 2, replay: false, restored: { ticket: RESTORED, sheet: before } });
    expect(record.hero.skills).toEqual([{ id: 'bladesOfIce', name: 'Blades of Ice', level: 40, tree: 1 }]);
    expect(record.endedAt).toBe(new Date(LOST_FROM + 20 * 3_600_000).toISOString());
    // Her pace and the tier's affixes were that other run's own.
    expect(record.pace).toBeUndefined();
    expect(record.affixes).toBeUndefined();
    // Given once: a second apply finds nothing left.
    expect(restorePlan(o.sql).restore).toEqual([]);
  });

  it('borrows the sheet nearest in time, and takes the level her replay proved', () => {
    const o = objectOf();
    const early = o.win({ tier: 300, ended: LOST_FROM + 10 * MIN });
    o.kept(early, 300, 'early');
    const late = o.win({ tier: 420, ended: LOST_UNTIL + 10 * MIN });
    o.kept(late, 420, 'late');
    const lost = o.win({ tier: 410, ended: LOST_UNTIL - 30 * MIN, level: 98 });
    const [r] = restorePlan(o.sql).restore;
    expect(r).toMatchObject({ id: lost, sheet: late });
    expect(r.record).toMatchObject({ merc: { name: 'late' }, hero: { level: 98, xp: 0 } });
  });

  it("leaves an uber's clear, a run outside the window, a hidden or refused one, and a class with no sheet", () => {
    const o = objectOf();
    const sheet = o.win({ tier: 200, ended: LOST_FROM + MIN });
    o.kept(sheet, 200);
    // A Pandemonium level offered at 130 is fought at 100 (terror.ts UBER_TIER_CAP): its fall says so.
    const uber = o.win({ tier: 130, ended: LOST_FROM + 2 * MIN, fall: { tick: 900, act: 4, tier: 100 } });
    // At tier 100 and below an uber is told from a tier's run only in Acts III and V, where none fights.
    const lowUberAct = o.win({ tier: 90, ended: LOST_FROM + 3 * MIN, fall: { tick: 900, act: 1 } });
    const lowAct3 = o.win({ tier: 90, ended: LOST_FROM + 4 * MIN, fall: { tick: 900, act: 3 } });
    const otherTier = o.win({ tier: 556, ended: LOST_FROM + 5 * MIN, fall: { tick: 900, act: 1, tier: 555 } });
    const noFall = o.win({ tier: 210, ended: LOST_FROM + 6 * MIN, fall: null });
    const noSheet = o.win({ cls: 'druid', tier: 220, ended: LOST_FROM + 7 * MIN });
    o.win({ tier: 230, ended: LOST_FROM - MIN });
    o.win({ tier: 240, ended: LOST_UNTIL + MIN });
    o.win({ tier: 250, ended: LOST_FROM + 8 * MIN, hidden: 1 });
    o.win({ tier: 260, ended: LOST_FROM + 9 * MIN, proof: 'refused' });
    const plan = restorePlan(o.sql);
    expect(plan.restore.map((r) => r.id)).toEqual([lowAct3]);
    expect(plan.skipped).toEqual([
      { id: uber, tier: 130, why: 'uber' },
      { id: lowUberAct, tier: 90, why: 'uber act' },
      { id: otherTier, tier: 556, why: 'other tier' },
      { id: noFall, tier: 210, why: 'no fall' },
      { id: noSheet, tier: 220, why: 'no sheet' },
    ]);
  });

  it('keeps a REPLAY TERROR N clear as one, an unchecked clear unranked, and a fall past the limit at fault', async () => {
    const o = objectOf();
    const sheet = o.win({ tier: 500, ended: LOST_FROM + MIN });
    o.kept(sheet, 500);
    const replay = o.win({ kind: 'replay', tier: 450, ended: LOST_FROM + 2 * MIN });
    const unchecked = o.win({ tier: 510, ended: LOST_FROM + 3 * MIN, proof: null });
    const slow = o.win({ tier: 520, ended: LOST_FROM + 4 * MIN, ticks: 30 * 700, fall: { tick: 30 * 650, act: 5 } });
    const plan = restorePlan(o.sql);
    expect(plan.restore.find((r) => r.id === slow)).toMatchObject({ time: 650, fault: "time (past the tier's limit)" });
    await applyRestore(o.host, plan, LOST_UNTIL);
    expect(JSON.parse(o.row(replay)!.row)).toMatchObject({ replay: true });
    expect(o.row(unchecked)).toMatchObject({ proof: 'unchecked', hidden: 0 });
    expect(o.row(slow)).toMatchObject({ hidden: 1 });
  });

  it('never replaces a record, and undo takes back exactly what it gave', async () => {
    const o = objectOf();
    const sheet = o.win({ tier: 600, ended: LOST_FROM + MIN });
    o.kept(sheet, 600);
    const a = o.win({ tier: 700, ended: LOST_FROM + 2 * MIN });
    const b = o.win({ tier: 703, ended: LOST_FROM + 3 * MIN });
    const plan = restorePlan(o.sql);
    // A record kept for b since the plan was made (another apply's) stands.
    o.kept(b, 703, 'kept since');
    expect(await applyRestore(o.host, plan, LOST_UNTIL)).toBe(1);
    expect(restoredRuns(o.sql)).toEqual([a]);
    expect(o.row(a)).toBeDefined();
    expect(await undoRestore(o.host, LOST_UNTIL + MIN)).toEqual([a]);
    expect(o.row(a)).toBeUndefined();
    expect(o.sql.exec('SELECT run FROM run_records ORDER BY run').toArray().map((r) => r.run)).toEqual([sheet, b].sort());
    // And it can be given again.
    expect(restorePlan(o.sql).restore.map((r) => r.id)).toEqual([a]);
  });
});
