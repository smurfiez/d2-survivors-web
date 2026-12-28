// The update's checks in online/maintenance.ts (HOR-7810, HOR-7873; deploy/beta-update.md): the baseline before it and
// the watch after, the server's answers to every call the update makes, and the owner's Discord messages. (deploy/beta.sh,
// whose gates this file also played, went with the Cloudflare staging Worker on 19 Dec 2026, HOR-9552.)
import { describe, expect, it } from 'vitest';
import { discordBack, discordWarning, parkedJudged, PARKED_MINUTES, readyForUpdate, takeBaseline, UPDATE_READS, watchOnce } from '../maintenance.ts';
import { testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };

/** The test server, its admin calls, and its clock moved past each isolate's 30 s look. */
function server() {
  const s = testServer({ ADMIN_KEY });
  const call = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: admin, ...(body && { body }) });
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return (await answer.json()) as { shut: boolean; line: unknown };
  };
  const state = async () => (await (await s.call('GET', '/v1/admin/shut', { headers: admin })).json()) as { shut: boolean; line: unknown };
  return { s, call, state, later: () => s.advance(31_000) };
}

/** Staging's state before tonight's update (17 Nov): Terror clears "being checked" for hours, the `checking` alert firing. */
function stuckClears(s: ReturnType<typeof testServer>, n = 2, hoursAgo = 5) {
  s.db.prepare("INSERT OR IGNORE INTO accounts (id, name, created, state) VALUES ('aExampleHero00101', 'Stuck', 1, 'active')").run();
  for (let i = 0; i < n; i++)
    s.db
      .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, 'aExampleHero00101', 'p', 'softcore', 30, 'barbarian', 90, 1, 300, ?, 'checking', 0, '{}', '{}', 0)")
      .run(`rStuckClear${String(i).padStart(6, '0')}`, s.now - hoursAgo * 3_600_000 - i);
}

/** Background replays waiting since `askedAgo` minutes (HOR-8142's parking, fixed in the update that finds them). */
function parkedJobs(s: ReturnType<typeof testServer>, n = 2, askedAgo = 240, tag = 'old') {
  for (let i = 0; i < n; i++)
    s.db
      .prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, resent, reason, behind) VALUES (?, 'aExampleHero00102', 1, 'softcore', 5, ?, ?, 0, 'background', 1)")
      .run(`${tag}-job-${i}`, s.now - askedAgo * 60_000, s.now - askedAgo * 60_000);
}

describe("what's wrong before an update warns after it, never rolls it back (maintenance.ts baseline, watch; the owner's 17 Nov)", () => {
  const get = (s: ReturnType<typeof testServer>) => async (path: string, isAdmin: boolean) => {
    const answer = await s.call('GET', path, { headers: isAdmin ? admin : {} });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };

  it('a `checking` alert and background jobs parked before the update are warnings after it; with no baseline, each fails as before', async () => {
    const { s } = server();
    stuckClears(s);
    parkedJobs(s);
    const { baseline, lines } = await takeBaseline(get(s), s.now);
    expect(baseline.firing).toContain('checking');
    expect(baseline.parked.background).toBe(2);
    expect(lines.join('\n')).toMatch(/already firing before the update.*checking/);
    s.advance(10 * 60_000);
    const judged = await watchOnce(get(s), 'staging', baseline);
    expect(judged.ok, judged.lines.join('\n')).toBe(true);
    expect(judged.lines.filter((l) => l.startsWith('warn'))).toHaveLength(2);
    expect(judged.lines.some((l) => /^warn firing before the update too.*checking/.test(l))).toBe(true);
    expect(judged.lines.some((l) => /^warn background replays parked from before the update/.test(l))).toBe(true);
    // Judged with no baseline (an update from before it): both fail.
    const blind = await watchOnce(get(s), 'staging', null);
    expect(blind.ok).toBe(false);
    expect(blind.lines.filter((l) => l.startsWith('FAIL'))).toHaveLength(2);
  });

  it('an alert that fires only after the update fails, and so does a background job asked since and parked', async () => {
    const { s } = server();
    const { baseline } = await takeBaseline(get(s), s.now);
    expect(baseline).toMatchObject({ firing: [], parked: { background: 0 } });
    // Clears that ended after the baseline (the update's own), stuck past checking-hours by the watch.
    s.advance(40 * 60_000);
    stuckClears(s, 2, 35 / 60);
    const alert = await watchOnce(get(s), 'staging', baseline);
    expect(alert.ok).toBe(false);
    expect(alert.lines.some((l) => /^FAIL players blocked: checking/.test(l))).toBe(true);
    // Parked before, plus one asked after the baseline that has waited past PARKED_MINUTES: the new one fails.
    const s2 = server().s;
    parkedJobs(s2);
    const { baseline: b2 } = await takeBaseline(get(s2), s2.now);
    s2.advance(60_000);
    parkedJobs(s2, 1, 0, 'new');
    s2.advance(PARKED_MINUTES * 60_000 + 60_000);
    const parked = await watchOnce(get(s2), 'staging', b2);
    expect(parked.ok).toBe(false);
    expect(parked.lines.some((l) => /^FAIL no background replay asked since the update parked \(1 asked since/.test(l))).toBe(true);
  });

  it("a clear that ended before the baseline and crosses checking-hours during the watch warns, never rolls back (15 Nov's rollback, HOR-8035)", async () => {
    const { s } = server();
    // A player's clear: ended a few minutes before the warning, waiting behind an old refusal; the alert not firing yet.
    stuckClears(s, 2, 5 / 60);
    const { baseline } = await takeBaseline(get(s), s.now);
    expect(baseline.firing).not.toContain('checking');
    s.advance(30 * 60_000);
    const judged = await watchOnce(get(s), 'staging', baseline);
    expect(judged.ok, judged.lines.join('\n')).toBe(true);
    expect(judged.lines.some((l) => /^warn firing before the update too, or stuck from before it.*checking/.test(l))).toBe(true);
    // One more that ended after the baseline and stuck as long: the update's, a rollback.
    s.advance(40 * 60_000);
    s.db
      .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES ('rExampleRun000103', 'aExampleHero00101', 'p', 'softcore', 30, 'barbarian', 90, 1, 300, ?, 'checking', 0, '{}', '{}', 0)")
      .run(s.now - 35 * 60_000);
    const after = await watchOnce(get(s), 'staging', baseline);
    expect(after.ok).toBe(false);
    expect(after.lines.some((l) => /^FAIL players blocked: checking/.test(l))).toBe(true);
  });

  it('judges parking by the jobs asked since the baseline, and by the baseline alone on a server that can\'t say', () => {
    const base = { at: 1_000, firing: [], parked: { background: 2, oldestMinutes: 240 } };
    expect(parkedJudged({ background: 2, backgroundOldestMinutes: 3 }, base).verdict).toBe('ok');
    expect(parkedJudged({ background: 3, backgroundOldestMinutes: 250, backgroundSince: { since: 1_000, jobs: 1, oldestMinutes: 2 } }, base).verdict).toBe('warn');
    expect(parkedJudged({ background: 3, backgroundOldestMinutes: 250, backgroundSince: { since: 1_000, jobs: 1, oldestMinutes: 20 } }, base).verdict).toBe('fail');
    expect(parkedJudged({ background: 3, backgroundOldestMinutes: 250 }, base).verdict).toBe('warn');
    expect(parkedJudged({ background: 3, backgroundOldestMinutes: 250 }, { ...base, parked: { background: 0, oldestMinutes: null } }).verdict).toBe('fail');
    expect(parkedJudged({ background: 3, backgroundOldestMinutes: 250 }, null).verdict).toBe('fail');
  });
});

describe('the server answers every call the update makes (maintenance.ts ready)', () => {
  const get = (s: ReturnType<typeof testServer>, gone: string[] = []) => async (path: string, isAdmin: boolean) => {
    if (gone.some((g) => path.startsWith(g))) return { status: 404, body: { error: 'not_found' } };
    const answer = await s.call('GET', path, { headers: isAdmin ? admin : {} });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };

  it('reads each, changing nothing: ok on a server with them all', async () => {
    const { s, state } = server();
    const { ok, lines } = await readyForUpdate(get(s));
    expect(ok, lines.join('\n')).toBe(true);
    expect(lines).toHaveLength(UPDATE_READS.length);
    expect(await state()).toEqual({ shut: false, line: null });
  });

  it("stops on a server with no update notice (12 Nov's: it couldn't warn anyone), or a wrong admin key", async () => {
    const { s } = server();
    const old = await readyForUpdate(get(s, ['/v1/admin/update']));
    expect(old.ok).toBe(false);
    expect(old.lines.find((l) => l.includes('/v1/admin/update'))).toMatch(/^FAIL.*404/);
    const wrong = await readyForUpdate(async (path, isAdmin) => {
      const answer = await s.call('GET', path, { headers: isAdmin ? { authorization: 'Bearer wrong' } : {} });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    });
    expect(wrong.ok).toBe(false);
    expect(wrong.lines.filter((l) => l.startsWith('FAIL')).length).toBe(UPDATE_READS.filter((r) => r.admin).length);
  });
});

describe("the owner's Discord message (maintenance.ts warn and release)", () => {
  it('says the times in UTC and Korea, in English and Korean, in his words, "your hero", nothing of the checks', () => {
    const at = Date.UTC(2026, 10, 12, 21, 10);
    const m = discordWarning({ at, back: at + 30 * 60_000 });
    expect(m.en).toContain('21:10 UTC (06:10 KST)');
    expect(m.en).toContain('21:40 UTC (06:40 KST)');
    expect(m.ko).toContain('21:10 UTC (한국 시간 06:10)');
    expect(m.en).toMatch(/\bI'm\b/);
    expect(m.en).toContain('your hero');
    for (const text of [m.en, discordBack().en]) expect(text).not.toMatch(/\b(her|she|replay|cheat|check|proof|proven|anti)\b/i);
    expect(m.ko).toContain('영웅');
  });
});
