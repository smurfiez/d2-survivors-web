// The box without the owner's PC (HOR-9430, the owner's 14 Dec: "we cannot rely on my pc being on to fix the queue";
// "ax42 should be focus on keeping the online running. replays should be on the clients as much as possible"). The
// box's pull, `replayCost.ts` `pullable`: within a place's work the jobs two or more apps parted alike on (which the box
// refused 236 of 237 times on 14 Dec) go after every other, and a job back with players after a lease lost
// (`again`, playerReplays.ts `lose`) is theirs alone for AGAIN_PLAYERS_FIRST_MS. Nothing here changes a verdict.
import { describe, expect, it } from 'vitest';
import { AGAIN_PLAYERS_FIRST_MS, DIALS, PARTED_LAST_MOST_MS, PARTED_LOOK, placingWaits, pullable, replayDials, setDial, WAITS_FRESH_MS } from '../src/replayCost.ts';
import { RETRIES_MOST } from '../src/playerReplays.ts';
import { REASONS } from '../src/replayRules.ts';
import { testServer } from './fakes.ts';

type S = ReturnType<typeof testServer>;

function waiting(s: S, job: string, priority: number, asked: number) {
  s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, ready) VALUES (?, 'acc', 0, 'softcore', ?, ?, ?, 'place', ?)").run(job, priority, asked, asked, asked);
}

function playerRow(s: S, job: string, state: string, why: string | null, settled: number) {
  s.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, why, at, settled) VALUES (?, 'acc', 0, 'softcore', 'dev', 'abc', 0, '[]', 0, ?, ?, ?, ?)").run(job, state, why, settled, settled);
}

describe('the box takes what players parted alike on last (HOR-9430)', () => {
  it('within a place\'s work: a job two or three apps parted alike on goes after every other, the highest first among each', async () => {
    const s = testServer();
    const t = s.now;
    waiting(s, 'parted-top', REASONS.place + 400, t - 5_000);
    playerRow(s, 'parted-top', 'box', 'both parted alike', t - 5_000);
    waiting(s, 'parted-three', REASONS.place + 300, t - 6_000);
    playerRow(s, 'parted-three', 'box', 'all parted alike', t - 6_000);
    waiting(s, 'lost-lease', REASONS.place + 10, t - 4_000);
    playerRow(s, 'lost-lease', 'box', 'a lease lapsed', t - 4_000);
    waiting(s, 'place', REASONS.place, t - 3_000);
    const first = await pullable(s.env, t, REASONS.place, Number.MAX_SAFE_INTEGER, 2);
    expect(first.map((m) => m.job)).toEqual(['lost-lease', 'place']);
    const next = await pullable(s.env, t, REASONS.place, Number.MAX_SAFE_INTEGER, 5);
    expect(next.map((m) => m.job)).toEqual(['parted-top', 'parted-three']);
  });

  it('each pull walks the parked index in its order: no scan of replay_waiting and no sort, in a place\'s band or below (D1\'s shard stalls on heavy reads)', async () => {
    const s = testServer();
    for (let i = 0; i < 30; i++) {
      waiting(s, `parted${i}`, REASONS.place + 300 - i, s.now - 10_000);
      playerRow(s, `parted${i}`, 'box', 'both parted alike', s.now - 10_000);
    }
    waiting(s, 'place', REASONS.place, s.now - 1_000);
    waiting(s, 'flag', 150, s.now - 1_000);
    const seen = new Set<string>();
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => (seen.add(sql), prepare(sql))) as typeof s.env.DB.prepare;
    try {
      // Room for two: the one honest place, then the highest parted one.
      expect((await pullable(s.env, s.now, REASONS.place, Number.MAX_SAFE_INTEGER, 2)).map((m) => m.job)).toEqual(['place', 'parted0']);
      expect((await pullable(s.env, s.now, Number.MIN_SAFE_INTEGER, REASONS.place, 5, false)).map((m) => m.job)).toEqual(['flag']);
    } finally {
      s.env.DB.prepare = prepare;
    }
    const selects = [...seen].filter((q) => /^\s*SELECT/i.test(q) && /replay_waiting/.test(q));
    expect(selects.length).toBe(3);
    for (const sql of selects) {
      const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
      // The index searched, never the table scanned nor sorted; `top`, the walk's own rows (PARTED_LOOK at most), may be.
      expect(plan.some((p) => /^SEARCH w USING INDEX replay_waiting_ready/.test(p)), sql).toBe(true);
      expect(plan.filter((p) => (/^SCAN /.test(p) && !/^SCAN top\b/.test(p)) || /TEMP B-TREE/.test(p)), sql).toEqual([]);
    }
  });

  it(`more than PARTED_LOOK (${PARTED_LOOK}) parted ones leading the band: the pull reads no further and goes in the band's order, as before`, async () => {
    const s = testServer();
    for (let i = 0; i < PARTED_LOOK; i++) {
      waiting(s, `parted${i}`, REASONS.place + 400, s.now - 100_000 + i);
      playerRow(s, `parted${i}`, 'box', 'both parted alike', s.now);
    }
    waiting(s, 'place', REASONS.place, s.now - 1_000);
    expect((await pullable(s.env, s.now, REASONS.place, Number.MAX_SAFE_INTEGER, 2)).map((m) => m.job)).toEqual(['parted0', 'parted1']);
  });

  it(`one apps parted alike on more than PARTED_LAST_MOST_MS ago goes in the band's order again: a box full for days still comes to it`, async () => {
    const s = testServer();
    const t = s.now;
    waiting(s, 'old-parted', REASONS.place + 400, t - PARTED_LAST_MOST_MS - 60_000);
    playerRow(s, 'old-parted', 'box', 'both parted alike', t - PARTED_LAST_MOST_MS - 1_000);
    waiting(s, 'new-parted', REASONS.place + 300, t - 60_000);
    playerRow(s, 'new-parted', 'box', 'both parted alike', t - 60_000);
    waiting(s, 'place', REASONS.place, t - 1_000);
    expect((await pullable(s.env, t, REASONS.place, Number.MAX_SAFE_INTEGER, 3)).map((m) => m.job)).toEqual(['old-parted', 'place', 'new-parted']);
  });

  it('nothing else waiting: the parted ones are pulled at once, never held back', async () => {
    const s = testServer();
    waiting(s, 'parted', REASONS.place + 100, s.now - 1_000);
    playerRow(s, 'parted', 'box', 'both parted alike', s.now - 1_000);
    expect((await pullable(s.env, s.now, REASONS.place, Number.MAX_SAFE_INTEGER, 5)).map((m) => m.job)).toEqual(['parted']);
  });

  it('below a place (the box\'s spare room): the order is priority then age, as before, so its index alone is read', async () => {
    const s = testServer();
    waiting(s, 'parted', 50, s.now - 2_000);
    playerRow(s, 'parted', 'box', 'both parted alike', s.now - 2_000);
    waiting(s, 'flag', 20, s.now - 1_000);
    expect((await pullable(s.env, s.now, Number.MIN_SAFE_INTEGER, REASONS.place, 1)).map((m) => m.job)).toEqual(['parted']);
  });
});

describe('a job back with players is theirs first (HOR-9430)', () => {
  it(`an \`again\` job is passed over by the box's pull for AGAIN_PLAYERS_FIRST_MS after its lease was lost, then pulled in its turn`, async () => {
    const s = testServer();
    const t = s.now;
    waiting(s, 'again', REASONS.place + 50, t - 60_000);
    playerRow(s, 'again', 'again', 'a lease given up', t);
    waiting(s, 'other', REASONS.place, t - 30_000);
    expect((await pullable(s.env, t, REASONS.place, Number.MAX_SAFE_INTEGER, 5)).map((m) => m.job)).toEqual(['other']);
    const later = t + AGAIN_PLAYERS_FIRST_MS;
    expect((await pullable(s.env, later, REASONS.place, Number.MAX_SAFE_INTEGER, 5)).map((m) => m.job)).toEqual(['again']);
  });

  it('below a place too: the box\'s spare room leaves an `again` job to players for the same while', async () => {
    const s = testServer();
    waiting(s, 'again', 50, s.now - 60_000);
    playerRow(s, 'again', 'again', 'a lease lapsed', s.now);
    expect(await pullable(s.env, s.now, Number.MIN_SAFE_INTEGER, REASONS.place, 5)).toEqual([]);
    expect((await pullable(s.env, s.now + AGAIN_PLAYERS_FIRST_MS, Number.MIN_SAFE_INTEGER, REASONS.place, 5)).map((m) => m.job)).toEqual(['again']);
  });
});

describe('the `player-retries` dial (HOR-9430)', () => {
  it(`defaults to RETRIES_MOST (${RETRIES_MOST}), more than HOR-8829's 3, and the owner may set it from 0 to 20`, async () => {
    const s = testServer();
    expect(RETRIES_MOST).toBe(8);
    expect(DIALS.playerRetries).toMatchObject({ name: 'player-retries', fallback: RETRIES_MOST, most: 20 });
    expect((await replayDials(s.env, s.now)).playerRetries).toBe(RETRIES_MOST);
    await setDial(s.env, 'playerRetries', 3, s.now);
    expect((await replayDials(s.env, s.now)).playerRetries).toBe(3);
  });
});

describe('placing work players hold never makes the box\'s spare room step aside (HOR-9430)', () => {
  // 13 Dec 22:37, live: the box 0 of 16 slots busy with placing at 188 and 150,000 jobs parked below a place. A job
  // players' apps hold (`open`) or have first (`again`, AGAIN_PLAYERS_FIRST_MS) is no place the box could play.
  it('a place leased to players, or back with them lately, is no placing work waiting; one the box may pull is', async () => {
    const s = testServer();
    let t = s.now;
    waiting(s, 'leased', REASONS.place + 100, t - 60_000);
    playerRow(s, 'leased', 'open', null, t - 60_000);
    waiting(s, 'again', REASONS.place + 50, t - 60_000);
    playerRow(s, 'again', 'again', 'a lease lapsed', t);
    expect(await placingWaits(s.env, t)).toBe(false);
    // The `again` one the box's past its while.
    t += AGAIN_PLAYERS_FIRST_MS + WAITS_FRESH_MS;
    expect(await placingWaits(s.env, t)).toBe(true);
    // And a place no player has: waiting, as ever.
    const s2 = testServer();
    waiting(s2, 'place', REASONS.place, s2.now - 1_000);
    expect(await placingWaits(s2.env, s2.now)).toBe(true);
  });
});
