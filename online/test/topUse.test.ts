// What each class's top 20 players use (HOR-8750, topUse.ts): each player's best clear by tier then time, the top 20 a
// class; only what the public boards rank, and the same answer for a hidden player; kept by the five-minute cron and
// read as one row; each class's ranked runs walked from its head by their own index, and the records of the runs new to
// the top alone.
import { describe, expect, it } from 'vitest';
import type { TopResponse } from '../../src/leaderboard/api.ts';
import { computeTop, refreshTop, TOP_EVERY_MS, TOP_MOST, topRuns } from '../src/topUse.ts';
import { fiveMinutes } from '../src/index.ts';
import { s1Token, testServer } from './fakes.ts';

type Server = ReturnType<typeof testServer>;

interface Hero {
  skills?: [id: string, level: number, mod?: string][];
  passives?: [id: string, level: number, mod?: string][];
  gear?: [name: string, rarity: string][];
}

const title = (id: string) => id.replace(/^./, (c) => c.toUpperCase());

/** A stored record with only what the summary reads. */
function record(cls: string, h: Hero) {
  return JSON.stringify({
    hero: {
      class: cls,
      skills: (h.skills ?? []).map(([id, level, mod]) => ({ id, name: title(id), level, tree: 1, ...(mod && { mod }) })),
      passives: (h.passives ?? []).map(([id, level, mod]) => ({ id, name: title(id), level, ...(mod && { mod }) })),
      gear: (h.gear ?? []).map(([n, r], i) => ({ slot: ['weapon', 'head', 'body', 'ring1', 'ring2'][i] ?? 'belt', item: { i: `i${i}`, b: 'Base', t: 'x', r, n, l: 1 } })),
    },
  });
}

let n = 0;
function account(s: Server, id: string, state = 'active') {
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)').run(id, id.slice(1), state);
}
function run(s: Server, o: { account: string; cls?: string; tier: number; time: number; mode?: string; proof?: string; hidden?: number; hero?: Hero }) {
  const id = `r${String(++n).padStart(16, '0')}`;
  const cls = o.cls ?? 'amazon';
  s.db
    .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, ?, ?, ?, 50, 0, ?, ?, ?, ?, '{}', ?)")
    .run(id, o.account, `p${o.account}`, o.mode ?? 'softcore', o.tier, cls, o.time, n, o.proof ?? 'proven', o.hidden ?? 0, record(cls, o.hero ?? {}));
  return id;
}
const read = async (s: Server, query = '', headers: Record<string, string> = {}) => (await (await s.call('GET', `/v1/lb/top${query}`, { headers: { 'x-d2s-build': '', ...headers } })).json()) as TopResponse;

describe("what each class's top 20 use (HOR-8750)", () => {
  it("ranks each player's best clear, deepest tier then fastest, the top 20 a class; a class with fewer has its own", async () => {
    const s = testServer();
    for (let i = 0; i < 25; i++) {
      account(s, `aP${i}`);
      // Each player climbed: her deepest tier is her best, a faster run on a shallower tier is not.
      run(s, { account: `aP${i}`, tier: 100 + i, time: 500 });
      run(s, { account: `aP${i}`, tier: 50, time: 10 });
    }
    // Two on the deepest tier: the faster first. And a second class with three players.
    account(s, 'aFast');
    const fast = run(s, { account: 'aFast', tier: 124, time: 400 });
    for (const id of ['aS1', 'aS2', 'aS3']) {
      account(s, id);
      run(s, { account: id, cls: 'sorceress', tier: 10, time: 100 });
    }
    await refreshTop(s.env, s.now);
    const top = await read(s);
    expect(top.most).toBe(TOP_MOST);
    const amazon = top.classes.amazon!;
    expect(amazon.runs.length).toBe(20);
    expect(amazon.runs.slice(0, 3).map((r) => [r.name, r.tier, r.time])).toEqual([
      ['Fast', 124, 400],
      ['P24', 124, 500],
      ['P23', 123, 500],
    ]);
    expect(amazon.runs[0].id).toBe(fast);
    // One run a player.
    expect(new Set(amazon.runs.map((r) => r.player)).size).toBe(20);
    expect(top.classes.sorceress!.runs.length).toBe(3);
    expect(top.classes.necromancer).toBeUndefined();
  });

  it('counts each skill with its evolutions, each passive and each named item once a run, the most used first, with the runs that use them', async () => {
    const s = testServer();
    for (const id of ['aA', 'aB', 'aC']) account(s, id);
    const a = run(s, { account: 'aA', tier: 30, time: 100, hero: { skills: [['freezingArrow', 20, 'split'], ['multipleShot', 5], ['jab', 0]], passives: [['dodge', 3]], gear: [['Faith', 'w'], ['Raven Frost', 'u'], ['Raven Frost', 'u'], ['Rare Ring', 'r']] } });
    const b = run(s, { account: 'aB', tier: 20, time: 100, hero: { skills: [['freezingArrow', 18, 'frostLance']], gear: [['Faith', 'w']] } });
    run(s, { account: 'aC', tier: 10, time: 100, hero: { skills: [['freezingArrow', 1]], passives: [['dodge', 1]] } });
    await refreshTop(s.env, s.now);
    const amazon = (await read(s)).classes.amazon!;
    expect(amazon.runs.map((r) => r.id).slice(0, 2)).toEqual([a, b]);
    expect(amazon.skills.map((l) => [l.id, l.runs])).toEqual([
      ['freezingArrow', [0, 1, 2]],
      ['multipleShot', [0]],
    ]);
    expect(amazon.skills[0].mods.map((m) => [m.id, m.runs])).toEqual([
      ['frostLance', [1]],
      ['split', [0]],
    ]);
    expect(amazon.passives.map((l) => [l.id, l.runs])).toEqual([['dodge', [0, 2]]]);
    // Uniques, sets and runewords by name, two of a ring once; a rare isn't a named item.
    expect(amazon.items.map((l) => [l.name, l.r, l.runs])).toEqual([
      ['Faith', 'w', [0, 1]],
      ['Raven Frost', 'u', [0]],
    ]);
  });

  it('counts what the public boards rank alone, and a hidden or banned player reads the same answer as anyone', async () => {
    const s = testServer();
    account(s, 'aOk');
    account(s, 'aHid', 'hidden');
    account(s, 'aBan', 'banned');
    account(s, 'aRef');
    const ok = run(s, { account: 'aOk', tier: 5, time: 100, hero: { skills: [['jab', 1]] } });
    run(s, { account: 'aHid', tier: 9, time: 100, hero: { skills: [['hidden', 1]] } });
    run(s, { account: 'aBan', tier: 9, time: 100, hero: { skills: [['banned', 1]] } });
    // Her refused (hidden) run deeper than her shown one: neither it nor anything of hers there counts.
    run(s, { account: 'aRef', tier: 9, time: 100, proof: 'refused', hidden: 1, hero: { skills: [['refused', 1]] } });
    run(s, { account: 'aOk', tier: 9, time: 100, proof: 'checking', hero: { skills: [['checking', 1]] } });
    run(s, { account: 'aOk', tier: 8, time: 100, proof: 'unchecked', hero: { skills: [['unchecked', 1]] } });
    run(s, { account: 'aOk', tier: 7, time: 100, hidden: 1, hero: { skills: [['hiddenRun', 1]] } });
    await refreshTop(s.env, s.now);
    const anyone = await read(s);
    expect(anyone.classes.amazon!.runs.map((r) => r.id)).toEqual([ok]);
    expect(anyone.classes.amazon!.skills.map((l) => l.id)).toEqual(['jab']);
    for (const id of ['aHid', 'aBan', 'aRef']) expect(await read(s, '', { authorization: `Bearer ${await s1Token(s, id)}` })).toEqual(anyone);
  });

  it('keeps Softcore and Hardcore apart', async () => {
    const s = testServer();
    account(s, 'aSoft');
    account(s, 'aHard');
    run(s, { account: 'aSoft', tier: 5, time: 100 });
    run(s, { account: 'aHard', tier: 3, time: 100, mode: 'hardcore' });
    await refreshTop(s.env, s.now);
    expect((await read(s)).classes.amazon!.runs.map((r) => r.name)).toEqual(['Soft']);
    expect((await read(s, '?mode=hc')).classes.amazon!.runs.map((r) => r.name)).toEqual(['Hard']);
    expect((await read(s, '?mode=hc')).mode).toBe('hardcore');
  });

  it('is computed by the five-minute cron at most every five minutes, never on a read, and reads the records of runs new to the top alone', async () => {
    const s = testServer();
    account(s, 'aOne');
    account(s, 'aTwo');
    run(s, { account: 'aOne', tier: 5, time: 100, hero: { skills: [['jab', 1]] } });
    // Before the cron: nothing, and the read computes nothing.
    const none = await read(s);
    expect(none).toEqual({ mode: 'softcore', computed: null, most: TOP_MOST, classes: {} });
    const records: string[][] = [];
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => {
      const statement = prepare(sql);
      if (sql.includes('SELECT id, account, record')) {
        const bind = statement.bind.bind(statement);
        statement.bind = (...args: unknown[]) => (records.push(JSON.parse(String(args[0])) as string[]), bind(...args));
      }
      return statement;
    }) as typeof s.env.DB.prepare;
    await fiveMinutes(s.env, s.now);
    expect((await read(s)).classes.amazon!.runs.length).toBe(1);
    expect(records.flat().length).toBe(1);
    // A new clear: not there till the next refresh, five minutes on; then its record alone is read.
    const two = run(s, { account: 'aTwo', tier: 6, time: 100, hero: { skills: [['jab', 2, 'pierce']] } });
    await refreshTop(s.env, s.now + TOP_EVERY_MS / 2);
    expect((await read(s)).classes.amazon!.runs.length).toBe(1);
    await refreshTop(s.env, s.now + TOP_EVERY_MS);
    const after = (await read(s)).classes.amazon!;
    expect(after.runs.map((r) => r.id)[0]).toBe(two);
    expect(records.at(-1)).toEqual([two]);
    // The run kept from before counts as it did, read back from the lines.
    expect(after.skills).toEqual([{ id: 'jab', name: 'Jab', runs: [0, 1], mods: [{ id: 'pierce', name: 'pierce', runs: [0] }] }]);
    expect(await computeTop(s.env, 'softcore', {})).toEqual((await read(s)).classes);
  });

  it("walks each class's ranked runs by their own index, never a scan of the runs or their records", async () => {
    const s = testServer();
    account(s, 'aOne');
    run(s, { account: 'aOne', tier: 3, time: 100 });
    const plan = (sql: string, ...args: unknown[]) => (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])) as { detail: string }[]).map((r) => r.detail);
    const seen: { sql: string; args: unknown[] }[] = [];
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => {
      const statement = prepare(sql);
      const bind = statement.bind.bind(statement);
      statement.bind = (...args: unknown[]) => (seen.push({ sql, args }), bind(...args));
      return statement;
    }) as typeof s.env.DB.prepare;
    // A page of one row: the walk, and the tier a full page ended in, both read.
    await topRuns(s.env, 'softcore', TOP_MOST, 1);
    const board = seen.filter((x) => /FROM board_runs b/.test(x.sql));
    const steps = board.flatMap((x) => plan(x.sql, ...x.args)).filter((d) => /^(SCAN|SEARCH) b\b/.test(d));
    expect(new Set(steps)).toEqual(
      new Set([
        'SEARCH b USING COVERING INDEX board_runs_top (mode=? AND class=? AND tier<?)',
        'SEARCH b USING COVERING INDEX board_runs_top (mode=? AND class=? AND tier=?)',
        // The top runs' ids read by their row alone.
        'SEARCH b USING INTEGER PRIMARY KEY (rowid=?)',
      ]),
    );
    expect(board.flatMap((x) => plan(x.sql, ...x.args)).some((d) => /TEMP B-TREE/.test(d))).toBe(false);
  });
});
