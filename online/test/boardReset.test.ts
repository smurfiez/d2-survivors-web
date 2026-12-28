// The Terror boards started over past a tier (online/src/boardReset.ts, the owner's 17 Nov): on fixture rows in D1,
// the clears past it archived whole and off the boards, every mode, class and proof; Hardcore's heroes past it moved to
// their deepest kept clear of their life, nothing else of them touched; the clears up to it as they were; one line in
// the log; a dry run that changes nothing. And the account objects, which stay the truth, never put an archived clear
// back (a proof come in late, a moderator's repair) nor count it for a hero's deepest, while a clear past the tier
// played after the reset places as any.
import { describe, expect, it } from 'vitest';
import { applyReset, planReset, resetDrops, tierBand, undoReset } from '../src/boardReset.ts';
import { publishHero, publishRun, ensureBoardTables, type BoardHost } from '../src/boardRows.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureReplayTables } from '../src/replays.ts';
import { ensureChainTables } from '../src/chain.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const T0 = Date.UTC(2026, 10, 10);
const DAY = 86_400_000;
const RESET = Date.UTC(2026, 10, 18);

type Db = ReturnType<typeof testServer>['db'];

function account(db: Db, id: string, state = 'active') {
  db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(id, `n${id.slice(1, 6)}`, T0, state);
}

let made = 0;
/** A board row: a clear of `tier`, ended `day` days after T0. */
function clear(db: Db, a: { account: string; mode?: string; cls?: string; tier: number; day: number; proof?: string; hidden?: number; id?: string }) {
  const id = a.id ?? `r${String(++made).padStart(16, '0')}`;
  db.prepare('INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, ?, ?, ?, ?, 90, 1000, ?, ?, ?, ?, ?, ?, 0)').run(
    id,
    a.account,
    `p${a.account}`,
    a.mode ?? 'softcore',
    a.tier,
    a.cls ?? 'sorceress',
    300 + a.tier,
    T0 + a.day * DAY,
    a.proof ?? 'proven',
    a.hidden ?? 0,
    JSON.stringify({ build: 'b' }),
    JSON.stringify({ tier: a.tier }),
  );
  return id;
}

/** A Hardcore hero on the ladder: `dead` the day she fell, null while she lives. */
function hero(db: Db, a: { account: string; cls: string; life: number; deep: number; run: string | null; dead?: number }) {
  db.prepare("INSERT INTO board_heroes (account, player, mode, class, life, level, xp, deep, run, dead, hidden, updated, checking) VALUES (?, ?, 'hardcore', ?, ?, 88, 12345, ?, ?, ?, 0, ?, 0)").run(
    a.account,
    `p${a.account}`,
    a.cls,
    a.life,
    a.deep,
    a.run,
    a.dead === undefined ? null : JSON.stringify({ tier: a.deep, act: 5, at: Math.floor((T0 + a.dead * DAY) / 1000) }),
    T0,
  );
}

const all = (db: Db, sql: string, ...v: (string | number)[]) => db.prepare(sql).all(...v) as Record<string, any>[];

/** Three accounts' boards: softcore and Hardcore clears either side of 100, every proof, and Hardcore heroes. */
function fixture(db: Db) {
  account(db, 'aAAAAAAAAAAAA');
  account(db, 'aBBBBBBBBBBBB');
  account(db, 'aCCCCCCCCCCCC', 'hidden');
  const kept = [
    clear(db, { account: 'aAAAAAAAAAAAA', tier: 99, day: 1 }),
    clear(db, { account: 'aAAAAAAAAAAAA', tier: 100, day: 2 }),
    clear(db, { account: 'aBBBBBBBBBBBB', tier: 100, day: 2, proof: 'checking' }),
  ];
  const gone = [
    clear(db, { account: 'aAAAAAAAAAAAA', tier: 101, day: 3 }),
    clear(db, { account: 'aAAAAAAAAAAAA', tier: 250, day: 4, proof: 'checking' }),
    clear(db, { account: 'aBBBBBBBBBBBB', tier: 180, day: 3, proof: 'refused', hidden: 1 }),
    clear(db, { account: 'aCCCCCCCCCCCC', tier: 600, day: 3, proof: 'unchecked' }),
  ];
  // Hardcore: a living hero with clears 90 and 100 then 150 and 250; her earlier life (fell on day 3) had cleared 120 and 95.
  const old95 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 95, day: 1 });
  const old120 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 120, day: 2 });
  const hc90 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 90, day: 4 });
  const hc100 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 100, day: 5 });
  const hc150 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 150, day: 6 });
  const hc250 = clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 250, day: 7 });
  // A hidden clear at 98 is no board's: never her kept deepest.
  clear(db, { account: 'aBBBBBBBBBBBB', mode: 'hardcore', cls: 'paladin', tier: 98, day: 6, hidden: 1 });
  hero(db, { account: 'aBBBBBBBBBBBB', cls: 'paladin', life: 0, deep: 120, run: old120, dead: 3 });
  hero(db, { account: 'aBBBBBBBBBBBB', cls: 'paladin', life: 1, deep: 250, run: hc250 });
  // A hero whose every clear is past 100, and one never past it.
  const only = clear(db, { account: 'aAAAAAAAAAAAA', mode: 'hardcore', cls: 'necromancer', tier: 130, day: 2 });
  hero(db, { account: 'aAAAAAAAAAAAA', cls: 'necromancer', life: 0, deep: 130, run: only });
  hero(db, { account: 'aAAAAAAAAAAAA', cls: 'druid', life: 0, deep: 40, run: kept[0] });
  return { kept: [...kept, old95, hc90, hc100], gone: [...gone, old120, hc150, hc250, only], old95, hc100 };
}

describe('the boards started over past a tier', () => {
  it('counts tiers in bands', () => {
    expect([101, 150, 151, 200, 201, 300, 450, 500, 501, 9000].map(tierBand)).toEqual(['101-150', '101-150', '151-200', '151-200', '201-300', '201-300', '401-500', '401-500', '501+', '501+']);
  });

  it('a dry run says what it would change and changes nothing', async () => {
    const s = testServer();
    const f = fixture(s.db);
    const before = all(s.db, 'SELECT * FROM board_runs ORDER BY id');
    const heroes = all(s.db, 'SELECT * FROM board_heroes ORDER BY account, class, life');
    const plan = await planReset(s.env, 100, RESET);
    expect(plan.runs.total).toBe(f.gone.length);
    expect(plan.runs.byMode).toEqual({ softcore: { '101-150': 1, '151-200': 1, '201-300': 1, '501+': 1 }, hardcore: { '101-150': 3, '201-300': 1 } });
    expect(plan.runs.byProof).toEqual({ proven: 5, checking: 1, refused: 1, unchecked: 1 });
    expect(plan.heroes.map((h) => [h.class, h.life, h.deep, h.toDeep, h.toRun])).toEqual([
      ['paladin', 1, 250, 100, f.hc100],
      ['necromancer', 0, 130, 0, null],
      ['paladin', 0, 120, 95, f.old95],
    ]);
    expect(all(s.db, 'SELECT * FROM board_runs ORDER BY id')).toEqual(before);
    expect(all(s.db, 'SELECT * FROM board_heroes ORDER BY account, class, life')).toEqual(heroes);
    expect(all(s.db, 'SELECT * FROM board_resets')).toEqual([]);
    expect(all(s.db, 'SELECT * FROM moderation')).toEqual([]);
  });

  it('archives every row past the tier whole, deletes it, moves the heroes past it and leaves the rest as they were', async () => {
    const s = testServer();
    const f = fixture(s.db);
    const keptBefore = all(s.db, 'SELECT * FROM board_runs WHERE tier <= 100 ORDER BY id');
    const goneBefore = all(s.db, 'SELECT * FROM board_runs WHERE tier > 100 ORDER BY id');
    const druid = all(s.db, "SELECT * FROM board_heroes WHERE class = 'druid'");
    await applyReset(s.env, 100, RESET, { actor: 'test', reason: 'the owner, 17 Nov' });
    expect(all(s.db, 'SELECT * FROM board_runs ORDER BY id')).toEqual(keptBefore);
    expect(all(s.db, 'SELECT * FROM board_runs_reset ORDER BY id')).toEqual(goneBefore.map((r) => ({ ...r, reset_at: RESET })));
    expect(new Set(f.gone)).toEqual(new Set(goneBefore.map((r) => r.id)));
    const heroes = all(s.db, "SELECT class, life, deep, run, level, xp, dead, updated FROM board_heroes WHERE mode = 'hardcore' AND class != 'druid' ORDER BY class, life");
    expect(heroes.map((h) => [h.class, h.life, h.deep, h.run])).toEqual([
      ['necromancer', 0, 0, null],
      ['paladin', 0, 95, f.old95],
      ['paladin', 1, 100, f.hc100],
    ]);
    // Her level, experience, death and its time stand.
    for (const h of heroes) expect([h.level, h.xp, h.updated]).toEqual([88, 12345, T0]);
    expect(JSON.parse(heroes[1].dead).tier).toBe(120);
    expect(all(s.db, "SELECT * FROM board_heroes WHERE class = 'druid'")).toEqual(druid);
    expect(all(s.db, 'SELECT at, above, actor, runs, heroes, reason FROM board_resets')).toEqual([{ at: RESET, above: 100, actor: 'test', runs: 8, heroes: 3, reason: 'the owner, 17 Nov' }]);
    const log = all(s.db, 'SELECT at, actor, action, account, mode, run, reason FROM moderation');
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ at: RESET, actor: 'test', action: 'board-reset', account: null, run: null });
    expect(log[0].reason).toBe("past tier 100: 8 clears off the boards, 3 Hardcore heroes' deepest moved: the owner, 17 Nov");
  });

  it('through the admin call: a dry run by default, applied with apply, the boards then showing nothing past it', async () => {
    const s = testServer({ ADMIN_KEY: ADMIN });
    const f = fixture(s.db);
    const call = (body: Record<string, unknown>) => s.call('POST', '/v1/admin/board-reset', { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', reason: 'the owner, 17 Nov', ...body } });
    expect((await call({ above: 'x' })).status).toBe(400);
    expect((await call({ above: 100, reason: '' })).status).toBe(400);
    const dry = (await (await call({ above: 100 })).json()) as Record<string, any>;
    expect([dry.apply, dry.runs.total, dry.heroes.length]).toEqual([false, 8, 3]);
    expect(all(s.db, 'SELECT COUNT(*) AS n FROM board_runs WHERE tier > 100')[0].n).toBe(8);
    const done = (await (await call({ above: 100, apply: true })).json()) as Record<string, any>;
    expect([done.apply, done.runs.total]).toEqual([true, 8]);
    // The boards' own reads: the tiers past 100 hold nothing, those up to it what they held, the ladder's deepest 100.
    const read = async (path: string) => (await (await s.call('GET', `/v1/lb${path}`)).json()) as Record<string, any>;
    expect((await read('/boards/tier-101')).rows).toEqual([]);
    expect((await read('/boards/hc-tier-250')).rows).toEqual([]);
    expect((await read('/boards/tier-100')).rows.map((r: { id: string }) => r.id)).toEqual([f.kept[1]]);
    const ladder = await read('/hc/ladder');
    expect(Math.max(...ladder.rows.map((r: { deep: number }) => r.deep))).toBe(100);
    // A clear it archived is still found by a moderator, and a second reset finds nothing more to do.
    const look = (await (await s.call('GET', `/v1/admin/account?run=${f.gone[2]}`, { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as Record<string, any>;
    expect(look.accounts[0].reset.map((r: { id: string }) => r.id)).toContain(f.gone[2]);
    const again = (await (await call({ above: 100 })).json()) as Record<string, any>;
    expect([again.runs.total, again.heroes.length]).toEqual([0, 0]);
  });
});

describe('a board reset undone (the rollback, the owner\'s 17 Nov)', () => {
  const boards = (db: Db) => ({
    runs: all(db, 'SELECT * FROM board_runs ORDER BY id'),
    heroes: all(db, 'SELECT * FROM board_heroes ORDER BY account, mode, class, life'),
  });

  it('puts back every row and hero byte for byte, the reset gone, one line in the log', async () => {
    const s = testServer();
    fixture(s.db);
    const before = boards(s.db);
    await applyReset(s.env, 100, RESET, { actor: 'test', reason: 'the update' });
    expect(boards(s.db)).not.toEqual(before);
    expect(all(s.db, 'SELECT COUNT(*) AS n FROM board_heroes_reset')[0].n).toBe(3);
    const undone = await undoReset(s.env, RESET, RESET + 60_000, { actor: 'test', reason: 'rolled back' });
    expect(undone).toEqual({ at: RESET, above: 100, runs: 8, heroes: 3 });
    expect(boards(s.db)).toEqual(before);
    for (const table of ['board_resets', 'board_runs_reset', 'board_heroes_reset']) expect(all(s.db, `SELECT COUNT(*) AS n FROM ${table}`)[0].n).toBe(0);
    const log = all(s.db, "SELECT at, action, reason FROM moderation WHERE action = 'board-reset-undo'");
    expect(log).toHaveLength(1);
    expect(log[0].at).toBe(RESET + 60_000);
    expect(log[0].reason).toMatch(/past tier 100\) undone: 8 clears back on the boards, 3 Hardcore heroes' deepest given back: rolled back$/);
    // Undone, it's gone: another undo of it finds nothing.
    expect(await undoReset(s.env, RESET, RESET + 120_000, { actor: 'test', reason: 'again' })).toBeNull();
  });

  it('through the admin call, and online-mod board-reset --undo <at>: a reset not made is a 404', async () => {
    const s = testServer({ ADMIN_KEY: ADMIN });
    fixture(s.db);
    const before = boards(s.db);
    const call = (body: Record<string, unknown>) => s.call('POST', '/v1/admin/board-reset', { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', reason: 'the update', ...body } });
    const done = (await (await call({ above: 100, apply: true })).json()) as { at: number };
    expect((await call({ undo: done.at + 1 })).status).toBe(404);
    expect((await call({ undo: 'x' })).status).toBe(400);
    const undone = (await (await call({ undo: done.at })).json()) as Record<string, unknown>;
    expect(undone).toMatchObject({ undone: true, at: done.at, above: 100, runs: 8, heroes: 3 });
    expect(boards(s.db)).toEqual(before);
  });
});

describe('the account objects after a reset', () => {
  /** An account object's runs and records, standing for its storage, writing its rows to the test server's D1. */
  function objectOf(s: ReturnType<typeof testServer>, id: string, mode: 'softcore' | 'hardcore') {
    const storage = new FakeStorage();
    const sql = storage.sql as unknown as SqlStorage;
    ensureRunTables(sql);
    ensureReplayTables(sql);
    ensureChainTables(sql);
    ensureBoardTables(sql);
    const host: BoardHost = { sql, env: s.env, account: { id, created: T0 }, mode, load: () => ({ save: {} as never }) };
    const won = (run: string, tier: number, day: number, proof: string | null = 'proven', began = T0 + day * DAY - 3_600_000) => {
      sql.exec(
        `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
         VALUES (?, 'paladin', 'terror', 'hell', ?, 'dev', 'd', 1, ?, 'ended', ?, 'won', 1, NULL, 1, 'c', 900, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', ?, 0)`,
        run,
        tier,
        began,
        T0 + day * DAY,
        T0 + day * DAY,
        proof,
      );
      const record = { v: 1, hero: { class: 'paladin', level: 90, xp: 1000, glow: false, skills: [] }, continued: false, board: { kind: 'tier', tier }, time: 300 };
      sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, NULL, ?)', run, JSON.stringify(record), T0 + day * DAY);
    };
    return { host, won, sql };
  }

  it('never writes an archived clear back, never counts it for her deepest, and places a clear past the tier played after', async () => {
    const s = testServer();
    account(s.db, 'aDDDDDDDDDDDD');
    const { host, won, sql } = objectOf(s, 'aDDDDDDDDDDDD', 'hardcore');
    won('r0000000000000090', 90, 1);
    won('r0000000000000250', 250, 2, null);
    for (const id of ['r0000000000000090', 'r0000000000000250']) await publishRun(host, id, T0 + 3 * DAY);
    await publishHero(host, { id: 'r0000000000000250', cls: 'paladin', started: T0 + 2 * DAY - 3_600_000 }, null, T0 + 3 * DAY, false);
    expect(all(s.db, 'SELECT id, proof FROM board_runs ORDER BY id')).toEqual([
      { id: 'r0000000000000090', proof: 'proven' },
      { id: 'r0000000000000250', proof: 'unchecked' },
    ]);
    expect(all(s.db, 'SELECT deep FROM board_heroes')[0].deep).toBe(250);
    await applyReset(s.env, 100, RESET, { actor: 'test', reason: 'reset' });
    // Its replay comes in after the reset (proven), and a moderator's repair writes every row again: it stays off.
    sql.exec("UPDATE runs SET proof = 'proven' WHERE id = 'r0000000000000250'");
    await publishRun(host, 'r0000000000000250', RESET + DAY);
    await publishHero(host, { id: 'r0000000000000250', cls: 'paladin', started: T0 + 2 * DAY - 3_600_000 }, null, RESET + DAY, false);
    expect(all(s.db, 'SELECT id FROM board_runs ORDER BY id')).toEqual([{ id: 'r0000000000000090' }]);
    expect(all(s.db, 'SELECT deep, run FROM board_heroes')).toEqual([{ deep: 90, run: 'r0000000000000090' }]);
    // She plays 250 again the day after and clears it: it places, and it's her deepest.
    won('r0000000000000251', 250, 9);
    await publishRun(host, 'r0000000000000251', T0 + 9 * DAY);
    await publishHero(host, { id: 'r0000000000000251', cls: 'paladin', started: T0 + 9 * DAY - 3_600_000 }, null, T0 + 9 * DAY, false);
    expect(all(s.db, 'SELECT id FROM board_runs ORDER BY id')).toEqual([{ id: 'r0000000000000090' }, { id: 'r0000000000000251' }]);
    expect(all(s.db, 'SELECT deep, run FROM board_heroes')).toEqual([{ deep: 250, run: 'r0000000000000251' }]);
  });

  it("never places a clear past the tier whose run began before the reset and ended after it: the build before's, under way across the update", async () => {
    // The release of 28 Nov: the boards start over past 249 as the tier boxes move every hero back, and runs of the
    // build before (the tiers' old curve) under way across the update play on to their end (decision 10). A clear of
    // one past 249 ending after the reset was the old curve's, and stood on the new boards above every hero's box.
    const s = testServer();
    account(s.db, 'aEEEEEEEEEEEE');
    const { host, won } = objectOf(s, 'aEEEEEEEEEEEE', 'hardcore');
    await applyReset(s.env, 249, RESET, { actor: 'test', reason: 'reset' });
    // Begun two minutes before the reset, won ten minutes after it.
    won('r0000000000000600', 600, 8, 'proven', RESET - 120_000);
    host.sql.exec('UPDATE runs SET ended = ? WHERE id = ?', RESET + 600_000, 'r0000000000000600');
    await publishRun(host, 'r0000000000000600', RESET + 600_000);
    await publishHero(host, { id: 'r0000000000000600', cls: 'paladin', started: RESET - 120_000 }, null, RESET + 600_000, false);
    expect(all(s.db, 'SELECT id FROM board_runs')).toEqual([]);
    expect(all(s.db, 'SELECT deep, run FROM board_heroes')).toEqual([{ deep: 0, run: null }]);
    // One begun after the reset, at the same tier, places.
    won('r0000000000000601', 600, 9, 'proven', RESET + 60_000);
    await publishRun(host, 'r0000000000000601', T0 + 9 * DAY);
    expect(all(s.db, 'SELECT id FROM board_runs')).toEqual([{ id: 'r0000000000000601' }]);
  });

  it('drops a clear past the tier only where its run began before the reset', () => {
    const resets = [{ at: RESET, above: 100 }];
    expect(resetDrops(resets, 101, RESET - 1)).toBe(true);
    expect(resetDrops(resets, 101, RESET)).toBe(false);
    expect(resetDrops(resets, 100, RESET - 1)).toBe(false);
    expect(resetDrops(resets, null, 0)).toBe(false);
    expect(resetDrops([], 500, 0)).toBe(false);
  });
});
