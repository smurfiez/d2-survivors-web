// The Worker's own alert check (HOR-7538; alerts.ts says what an alert is and where it goes): every five minutes, by
// the cron CHECK_CRON, it measures a dozen things and raises their alerts, then stamps the time it ran for the watcher
// (retired with its Worker, HOR-9552; the admin view still reads it):
//
// - **errors:** the API's server errors (a 5xx the owner didn't choose: not `closed`, `full` or `tables_missing`) as a
//   share of its answers over the last ERROR_MINUTES. Each isolate counts its answers in memory (`countAnswer`, from
//   handle) and adds them to D1's `answer_minutes` (`flushAnswers`, after the answer): about once a minute once it has
//   counted an error, every five minutes while it has none (HOR-8536: one write an isolate a minute was ~13k D1 rows an
//   hour at ~480 online). An isolate that goes loses what it hadn't added: at most a minute of errors and five of
//   answers, which can only raise the share measured, never hide an outage. Steady, the window sums as many minutes of
//   answers as before, just added later.
// - **queue-jobs** and **queue-oldest:** the replays waiting for a verdict (D1's `replay_waiting`), and how long the
//   oldest has.
// - **checking:** Terror clears and runs of The Siege standing "being checked" (D1's `board_runs` and `siege_runs`,
//   HOR-8155), counted together: past `checking-hours` in their board's top 10, or past SPARE_WAIT_MOST_MS below it
//   (HOR-8305: places 11 to 100 wait in spare room); never a clear whose account its object holds hidden or banned
//   (HOR-8434, the row's `shut`: it waits for no replay till it's shown again).
// - **place-waiting:** a placing clear's replay (or a locked Hardcore hero's) waiting past `place-minutes`
//   (`replay_waiting`, by its reason) at a place's priority: a fresh top 10 clear stuck (HOR-7874), or a place 11 to
//   100 the sweep lifted after its wait in spare room (HOR-8305).
// - **queue-stuck:** replays waiting past `stuck-minutes` and no verdict for as long (`notices` `replays.judged`, which
//   the queue's consumer stamps, replayer.ts consume): the queue stopped, or every replay erring.
// - **box-down:** the replay box's /health failing, as the Worker reaches it, for `box-minutes` (`notices`
//   `alerts.box-down` keeps since when), where replays go to it (REPLAY_PLACE has `url`).
// - **starts-refused:** run starts refused for want of their simulation over ERROR_MINUTES (`answer_minutes.refused`,
//   counted as each is refused: `countRefusedStart`, from index.ts): 13 Nov's "new build" loop for hosted-files players.
// - **containers:** today's Cloudflare Containers seconds against its ceiling (replayCost.ts).
// - **door:** players waiting at the cap's door (gate.ts). A gate that doesn't answer fires it too.
// - **refusals:** runs the replays refused in the last hour, and the accounts they refused or hid (D1's `moderation`,
//   actor `replays`): honest players refused in bulk is a stale or broken replay's mark (HOR-7718).
// - **outside-script:** runs the server noted showing an outside script in the last hour (D1's `moderation`, actor
//   `server`, unpressed.ts OUTSIDE_ACTIONS; HOR-8849): one fires it, its line naming account ids alone. The lead's.
// - **save-missing:** saves an account object found missing in the last hour where R2 holds their backups (D1's
//   `moderation`, actor `server`, account.ts SAVE_MISSING_ACTION; HOR-9413): each player refused 503, never reset. One
//   fires it, its line naming account ids and modes alone. The owner's: a player blocked.
//
// The six that mean players are blocked (and the watcher's health) reach the owner (alerts.ts BLOCKING). A measure
// that fails is logged, and its alert left as it was.

import type { Outcome, RouteClass } from './costGuard.ts';
import { d1Of } from './d1Retry.ts';
import { CHECKED_KEY, alertDials, raise, type AlertDials, type Finding, type Note } from './alerts.ts';
import type { Env, Mode } from './env.ts';
import { askGate, type GateCount } from './gate.ts';
import { containerDay, JUDGED_KEY, replayDials, siegeBoardOn, waitingNow } from './replayCost.ts';
import { places } from './replayer.ts';
import { REASONS, SPARE_WAIT_MOST_MS, TOP_PLACES } from './replayRules.ts';
import { waitsOf } from './waits.ts';
import { OUTSIDE_ACTIONS, UNPRESSED_ACTOR } from './unpressed.ts';
import { SAVE_MISSING_ACTION } from './account.ts';

/** The cron that runs the check (wrangler.toml's triggers, beside the hourly sweep's). */
/**
 * Whether a clear "being checked" (`b`) would stand in its board's top TOP_PLACES (?2) now (HOR-8305): fewer accounts
 * than that with a ranked run faster on its class's board, as boards.ts placeOf counts them.
 */
const TOP_NOW = `(SELECT COUNT(*) FROM (SELECT DISTINCT r.account FROM board_runs r JOIN accounts q ON q.id = r.account
  WHERE r.mode = b.mode AND r.tier = b.tier AND r.class = b.class AND r.account != b.account AND r.time < b.time AND q.state = 'active' AND r.proof = 'proven' AND r.hidden = 0
  LIMIT ?2)) < ?2`;
/**
 * The same for a run of The Siege "being checked" (HOR-8155 with HOR-8305): fewer accounts than TOP_PLACES (?2) with a
 * ranked run above it on its class's Siege board (deeper, then more kills, then faster), as boards.ts siegePlaceOf
 * counts them.
 */
const SIEGE_TOP_NOW = `(SELECT COUNT(*) FROM (SELECT DISTINCT r.account FROM siege_runs r JOIN accounts q ON q.id = r.account
  WHERE r.mode = b.mode AND r.class = b.class AND r.account != b.account AND q.state = 'active' AND r.proof = 'proven' AND r.hidden = 0
  AND (r.tier > b.tier OR (r.tier = b.tier AND (r.kills > b.kills OR (r.kills = b.kills AND r.time < b.time))))
  LIMIT ?2)) < ?2`;
/** How many of the oldest places "being checked" the checking alert names what they wait behind (HOR-8110). */
const WAITS_NAMED = 3;

export const CHECK_CRON = '*/5 * * * *';
/** The window the error rate is measured over. */
export const ERROR_MINUTES = 15;
/** The answers' minutes kept. */
const KEEP_MINUTES = 2 * 24 * 60;
/** How long the counts by route class are kept (HOR-9409): the week counting before a switch refuses, and as long again. */
export const ROUTE_KEEP_MINUTES = 30 * 24 * 60;
/** How often an isolate adds what it counted once it has counted an error (HOR-8536). */
const FLUSH_MS = 60_000;
/** How often an isolate that has counted no error adds its answers (HOR-8536): a fifth of the writes. */
const QUIET_FLUSH_MS = 5 * 60_000;
/** The 5xx answers that are the owner's choice, not a fault: shut, the cap full, live without its tables. */
export const CHOSEN = new Set(['closed', 'full', 'tables_missing']);
/** How long the replay box's /health is waited for: the overflow's own ask waits 5 s (replayer.ts), a check more. */
export const BOX_TIMEOUT_MS = 10_000;
/** The notices key holding since when the replay box has failed its /health (deleted as it answers). */
export const BOX_DOWN_KEY = 'alerts.box-down';

const minuteOf = (now: number) => Math.floor(now / 60_000);

/** What each D1 (each environment's, each test's) has counted in this isolate since it last added them. */
const counted = new WeakMap<D1Database, { answers: number; errors: number; since: number }>();

/**
 * The calls by route class and outcome each D1 has counted in this isolate (HOR-9409), keyed `minute|class|outcome`:
 * each call's own minute, so a flush every QUIET_FLUSH_MS spreads them over the minutes they came in, never all on the
 * flush's (HOR-9409's review). Apart from `counted`, so nothing of them can cost the error rate's counts.
 */
const routed = new WeakMap<D1Database, Map<string, { n: number; bytes: number; sized: number }>>();
/**
 * The most keys an isolate holds between flushes: ~13 classes × ~10 outcomes × QUIET_FLUSH_MS's 5 minutes is ~650 at
 * worst, so this is never met but by a fault; past it a call's count is dropped (`routesDropped`), never memory grown.
 */
export const ROUTE_KEYS_MOST = 2000;
/** Rows a statement of `route_minutes` writes: 6 values each under D1's 100 bound parameters a statement. */
const ROUTE_ROWS_A_STATEMENT = 16;
/** Counts dropped at ROUTE_KEYS_MOST since the isolate started, logged with the next flush. */
let routesDropped = 0;

/** One answer of the API counted: its status, and its error's code where it's one. */
export function countAnswer(env: Env, status: number, code: string | null, now: number) {
  let tally = counted.get(d1Of(env.DB));
  if (!tally) counted.set(d1Of(env.DB), (tally = { answers: 0, errors: 0, since: now }));
  tally.answers++;
  if (status >= 500 && !(code && CHOSEN.has(code))) tally.errors++;
}

/**
 * One call counted by its route class and outcome (HOR-9409, costGuard.ts), in its own minute, with the bytes of its
 * answer where it says its length (`bytes` null where it doesn't: `sized` counts the calls whose bytes are known, so an
 * unknown size is never read as zero). A call can count more than once (its answer, and what a switch at `count` would
 * have refused). Added to D1's `route_minutes` after the answers (`flushAnswers`). Nothing of who called: no account,
 * address, User-Agent or build.
 */
export function countRoute(env: Env, cls: RouteClass, outcome: Outcome, bytes: number | null, now: number) {
  const db = d1Of(env.DB);
  let routes = routed.get(db);
  if (!routes) routed.set(db, (routes = new Map()));
  const key = `${minuteOf(now)}|${cls}|${outcome}`;
  let row = routes.get(key);
  if (!row) {
    if (routes.size >= ROUTE_KEYS_MOST) return void routesDropped++;
    routes.set(key, (row = { n: 0, bytes: 0, sized: 0 }));
  }
  row.n++;
  if (bytes !== null && Number.isFinite(bytes) && bytes >= 0) {
    row.bytes += Math.floor(bytes);
    row.sized++;
  }
}

/**
 * What this isolate counted, added to D1 once FLUSH_MS have passed since it last did where it counted an error, and
 * QUIET_FLUSH_MS where it counted none (at once with `force`). The answers first, as before HOR-9409 and on their own;
 * then the route counts, on their own: their failure (a write refused, `route_minutes` not there yet during an update)
 * is logged and they're let go, never tried again (so never counted twice) and never kept (so never grown).
 */
export async function flushAnswers(env: Env, now: number, force = false) {
  const db = d1Of(env.DB);
  const tally = counted.get(db);
  const routes = routed.get(db);
  const answers = !!tally && tally.answers > 0;
  if (!answers && !routes?.size) return;
  const since = tally?.since ?? now;
  if (!force && now - since < (tally?.errors ? FLUSH_MS : QUIET_FLUSH_MS)) return;
  counted.set(db, { answers: 0, errors: 0, since: now });
  routed.delete(db);
  if (answers) {
    try {
      await env.DB.prepare(
        `INSERT INTO answer_minutes (minute, answers, errors) VALUES (?1, ?2, ?3)
         ON CONFLICT (minute) DO UPDATE SET answers = answers + excluded.answers, errors = errors + excluded.errors`,
      )
        .bind(minuteOf(now), tally!.answers, tally!.errors)
        .run();
    } catch (error) {
      console.error(`[alerts] answers uncounted: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (!routes?.size) return;
  try {
    const rows = [...routes].map(([key, { n, bytes, sized }]) => {
      const [minute, cls, outcome] = key.split('|');
      return [Number(minute), cls, outcome, n, bytes, sized] as const;
    });
    // On D1 itself, not through overloadRetrying (d1Retry.ts): optional counts take no share of an overloaded D1's
    // retries, which the answers' write above still has. One try; failed, they're let go.
    const db = d1Of(env.DB);
    const statements = [];
    for (let i = 0; i < rows.length; i += ROUTE_ROWS_A_STATEMENT) {
      const part = rows.slice(i, i + ROUTE_ROWS_A_STATEMENT);
      statements.push(
        db
          .prepare(
            `INSERT INTO route_minutes (minute, class, outcome, n, bytes, sized) VALUES ${part.map((_, j) => `(${[1, 2, 3, 4, 5, 6].map((k) => `?${j * 6 + k}`).join(', ')})`).join(', ')}
             ON CONFLICT (minute, class, outcome) DO UPDATE SET n = n + excluded.n, bytes = bytes + excluded.bytes, sized = sized + excluded.sized`,
          )
          .bind(...part.flat()),
      );
    }
    await db.batch(statements);
    if (routesDropped) console.error(`[alerts] route counts dropped at ${ROUTE_KEYS_MOST} keys: ${routesDropped}`);
    routesDropped = 0;
  } catch (error) {
    console.error(`[alerts] route counts let go: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * A run start refused for want of its simulation (account.ts, 426 `build_old` with `why: 'no_simulation'`), counted
 * at once (HOR-7874): one write each, normally none, as a reload can't get past it. Never thrown.
 */
export async function countRefusedStart(env: Env, now: number) {
  try {
    await env.DB.prepare('INSERT INTO answer_minutes (minute, refused) VALUES (?1, 1) ON CONFLICT (minute) DO UPDATE SET refused = refused + 1').bind(minuteOf(now)).run();
  } catch (error) {
    console.error(`[alerts] a refused start uncounted: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** The replay box's /health as the Worker reaches it: null when it answers as the service does, else why not. */
async function askBox(env: Env, fetcher: typeof fetch): Promise<string | null> {
  try {
    const answer = await fetcher(`${env.REPLAY_URL!.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(BOX_TIMEOUT_MS), headers: env.REPLAY_KEY ? { authorization: `Bearer ${env.REPLAY_KEY}` } : {} });
    if (!answer.ok) return `it answered ${answer.status}`;
    const body = (await answer.json().catch(() => null)) as { packs?: unknown; builds?: unknown } | null;
    // Only the service's own answer counts (replayer.ts health): a proxy's page there is the box down.
    return body && Array.isArray(body.packs) && Array.isArray(body.builds) ? null : "its answer isn't the replay service's";
  } catch (error) {
    return error instanceof Error && error.name === 'TimeoutError' ? `no answer in ${BOX_TIMEOUT_MS / 1000} s` : `it couldn't be reached (${error instanceof Error ? error.message : String(error)})`;
  }
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
const whole = (n: number) => Math.round(n).toLocaleString('en-US');

/** Each alert's finding now, against the dials; a measure that failed is left out. `fetcher` asks the replay box. */
export async function measure(env: Env, now: number, dials?: AlertDials, fetcher: typeof fetch = fetch): Promise<Finding[]> {
  const d = dials ?? (await alertDials(env));
  const findings: Finding[] = [];
  const take = async (what: string, work: () => Promise<Finding | Finding[]>) => {
    try {
      findings.push(...[await work()].flat());
    } catch (error) {
      console.error(`[alerts] ${what} unmeasured: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  await take('errors', async () => {
    const row = await env.DB.prepare('SELECT COALESCE(SUM(answers), 0) AS answers, COALESCE(SUM(errors), 0) AS errors FROM answer_minutes WHERE minute > ?1')
      .bind(minuteOf(now) - ERROR_MINUTES)
      .first<{ answers: number; errors: number }>();
    const answers = row?.answers ?? 0;
    const errors = row?.errors ?? 0;
    const share = answers ? errors / answers : 0;
    return {
      name: 'errors',
      firing: answers >= d.errorLeast && share >= d.errorShare,
      value: share,
      threshold: d.errorShare,
      line: `server errors ${percent(share)} of ${whole(answers)} answers in the last ${ERROR_MINUTES} min (${whole(errors)}; alert at ${percent(d.errorShare)} of ${whole(d.errorLeast)} or more).`,
    };
  });
  await take('the replay queue', async () => {
    const waiting = await waitingNow(env, now);
    const hours = (waiting.oldestMinutes ?? 0) / 60;
    return [
      { name: 'queue-jobs', firing: waiting.jobs >= d.queueJobs, value: waiting.jobs, threshold: d.queueJobs, line: `${whole(waiting.jobs)} replays waiting for a verdict, ${whole(waiting.placing)} of them placing runs${waiting.spare ? ` and ${whole(waiting.spare)} places 11 to 100 in spare room` : ''} (alert at ${whole(d.queueJobs)}).` },
      { name: 'queue-oldest', firing: hours >= d.queueHours, value: hours, threshold: d.queueHours, line: `the oldest replay waiting has waited ${hours.toFixed(1)} h (alert at ${d.queueHours} h).` },
    ];
  });
  await take('the runs being checked', async () => {
    const rows = await checkingRows(env, now, d.checkingHours, WAITS_NAMED);
    const runs = rows.terror + rows.siege;
    const oldest = rows.oldest ? `, the oldest ${((now - rows.oldest) / 3_600_000).toFixed(1)} h` : '';
    // What the oldest few wait behind (HOR-8110), so the alert says what to settle: "rAa1 waits behind refused rAa2".
    const waits = (await Promise.all(rows.stuck.map((r) => waitsOf(env, { id: r.account, created: r.created }, r.mode, r.id, now)))).filter((w): w is string => !!w);
    const named = waits.length ? `; ${waits.join('; ')}` : '';
    const siege = rows.siege ? ` and ${whole(rows.siege)} Siege ${rows.siege === 1 ? 'run' : 'runs'}` : '';
    return { name: 'checking', firing: runs >= d.checkingRuns, value: runs, threshold: d.checkingRuns, latestEnded: rows.latest, line: `${whole(rows.terror)} Terror clears${siege} "being checked" over ${d.checkingHours} h in a top 10, or ${Math.max(SPARE_WAIT_MOST_MS / 3_600_000, d.checkingHours)} h below it${oldest} (alert at ${whole(d.checkingRuns)})${named}.` };
  });
  await take('the placing clears waiting', async () => {
    // A placing clear's job, or a locked Hardcore hero's (her player waits on it), by the reason it was asked for: one
    // asked first for another and lifted to a place's priority later keeps that reason and its first ask, so it's left
    // to `checking` rather than taken for a fresh clear with an old wait. A place 11 to 100 waits in spare room (HOR-8305)
    // and counts here once the sweep lifts it to a place's priority (SPARE_WAIT_MOST_MS).
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS jobs, MIN(asked) AS oldest FROM replay_waiting WHERE (reason = 'tail' OR (reason = 'place' AND priority >= ?2) OR (reason IS NULL AND priority >= ?2)) AND asked <= ?1",
    )
      .bind(now - d.placeMinutes * 60_000, REASONS.place)
      .first<{ jobs: number; oldest: number | null }>();
    const jobs = row?.jobs ?? 0;
    const minutes = row?.oldest ? (now - row.oldest) / 60_000 : 0;
    return {
      name: 'place-waiting',
      firing: jobs > 0 || d.placeMinutes === 0,
      value: minutes,
      threshold: d.placeMinutes,
      line: jobs
        ? `placing clears (or locked Hardcore heroes) waiting over ${d.placeMinutes} min for their replay: ${whole(jobs)}, the oldest ${whole(minutes)} min (alert at ${d.placeMinutes} min).`
        : `no placing clear waiting over ${d.placeMinutes} min for its replay.`,
    };
  });
  await take('the replays moving', async () => {
    // Since this check first looked, where no verdict was stamped yet (a new environment, or before HOR-7874).
    await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?2) ON CONFLICT (key) DO NOTHING').bind(JUDGED_KEY, now).run();
    const last = (await env.DB.prepare('SELECT at FROM notices WHERE key = ?1').bind(JUDGED_KEY).first<{ at: number }>())?.at ?? now;
    // The background is played in the box's spare room alone, parked by design while it's busy (HOR-7772).
    const row = await env.DB.prepare("SELECT COUNT(*) AS jobs FROM replay_waiting WHERE COALESCE(reason, '') <> 'background' AND asked <= ?1")
      .bind(now - d.stuckMinutes * 60_000)
      .first<{ jobs: number }>();
    const jobs = row?.jobs ?? 0;
    const quiet = Math.max(0, (now - last) / 60_000);
    return {
      name: 'queue-stuck',
      firing: d.stuckMinutes === 0 || (jobs > 0 && quiet >= d.stuckMinutes),
      value: quiet,
      threshold: d.stuckMinutes,
      line: `replays waiting over ${d.stuckMinutes} min: ${whole(jobs)}, and no verdict for ${whole(quiet)} min (alert at ${d.stuckMinutes} min of both).`,
    };
  });
  if (places(env).includes('url')) {
    await take('the replay box', async () => {
      const why = await askBox(env, fetcher);
      if (why) await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(BOX_DOWN_KEY, why, now).run();
      else await env.DB.prepare('DELETE FROM notices WHERE key = ?1').bind(BOX_DOWN_KEY).run();
      const since = why ? ((await env.DB.prepare('SELECT at FROM notices WHERE key = ?1').bind(BOX_DOWN_KEY).first<{ at: number }>())?.at ?? now) : now;
      const minutes = (now - since) / 60_000;
      const overflow = places(env).includes('containers') ? ", Cloudflare's Containers taking its jobs meanwhile" : '';
      return {
        name: 'box-down',
        firing: why ? minutes >= d.boxMinutes : d.boxMinutes === 0,
        value: minutes,
        threshold: d.boxMinutes,
        line: why
          ? `the replay box has failed its health check for ${whole(minutes)} min: ${why}${overflow} (alert at ${d.boxMinutes} min).`
          : `the replay box answers its health check (alert at ${d.boxMinutes} min without).`,
      };
    });
  }
  await take('the refused starts', async () => {
    const row = await env.DB.prepare('SELECT COALESCE(SUM(refused), 0) AS refused FROM answer_minutes WHERE minute > ?1')
      .bind(minuteOf(now) - ERROR_MINUTES)
      .first<{ refused: number }>();
    const refused = row?.refused ?? 0;
    return {
      name: 'starts-refused',
      firing: refused >= d.startsRefused,
      value: refused,
      threshold: d.startsRefused,
      line: `run starts refused in the last ${ERROR_MINUTES} min: ${whole(refused)}, for a build or game data the server holds no simulation for (alert at ${whole(d.startsRefused)}).`,
    };
  });
  await take("Containers' day", async () => {
    const [day, replay] = await Promise.all([containerDay(env, now), replayDials(env, now)]);
    const ceiling = replay.containerSeconds;
    const share = ceiling > 0 ? day.seconds / ceiling : 0;
    // A ceiling of 0 is Containers turned off by the owner: nothing to be near, but for the drill's 0.
    const firing = share >= d.containersShare && (ceiling > 0 || d.containersShare === 0);
    return { name: 'containers', firing, value: share, threshold: d.containersShare, line: `Containers today ${whole(day.seconds)} of its ${whole(ceiling)} seconds (${percent(share)}; ${whole(day.held)} jobs held for the VPS; alert at ${percent(d.containersShare)}).` };
  });
  await take('the refusals', async () => {
    const row = await env.DB.prepare(
      "SELECT COALESCE(SUM(action = 'refused'), 0) AS runs, COUNT(DISTINCT account) AS accounts FROM moderation WHERE actor = 'replays' AND action IN ('refused', 'hide-account') AND at > ?1",
    )
      .bind(now - 3_600_000)
      .first<{ runs: number; accounts: number }>();
    const runs = row?.runs ?? 0;
    const accounts = row?.accounts ?? 0;
    return {
      name: 'refusals',
      firing: runs >= d.refusedRuns || accounts >= d.refusedAccounts,
      value: runs,
      threshold: d.refusedRuns,
      line: `${whole(runs)} runs refused by their replays in the last hour, ${whole(accounts)} accounts refused or hidden (alert at ${whole(d.refusedRuns)} runs or ${whole(d.refusedAccounts)} accounts). Many players refused at once usually means the replays are wrong, not the players: look before any ban wave (npm run online:mod -- flagged).`,
    };
  });
  await take('the gapped runs', async () => {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation WHERE actor = 'runs' AND action = 'gapped' AND at > ?1").bind(now - 3_600_000).first<{ n: number }>();
    const n = row?.n ?? 0;
    return {
      name: 'gapped-runs',
      firing: n >= d.gappedRuns,
      value: n,
      threshold: d.gappedRuns,
      line: `${whole(n)} runs in the last hour lost batches their account object held in memory (an eviction or an unwarned deploy: HOR-8536; each ended there, unranked and never refused) (alert at ${whole(d.gappedRuns)}). Many at once: a deploy without its update's warning, or Cloudflare restarting objects.`,
    };
  });
  await take('the outside scripts', async () => {
    // The server's notes of the last hour (unpressed.ts, one a run and sign), by account id alone: an alert's line may
    // reach a webhook, and a player's name is the player's text.
    const { results } = await env.DB.prepare(`SELECT account, COUNT(*) AS runs FROM moderation WHERE actor = ?1 AND action IN (${OUTSIDE_ACTIONS.map((_, i) => `?${i + 3}`).join(', ')}) AND at > ?2 GROUP BY account ORDER BY MAX(at) DESC`)
      .bind(UNPRESSED_ACTOR, now - 3_600_000, ...OUTSIDE_ACTIONS)
      .all<{ account: string; runs: number }>();
    const runs = results.reduce((n, r) => n + r.runs, 0);
    const named = results.slice(0, 5).map((r) => `${r.account} (${whole(r.runs)})`).join(', ');
    return {
      name: 'outside-script',
      firing: runs >= d.outsideScript,
      value: runs,
      threshold: d.outsideScript,
      line: `${whole(runs)} runs of ${whole(results.length)} accounts showed an outside script in the last hour (alert at ${whole(d.outsideScript)})${named ? `: ${named}${results.length > 5 ? ', ...' : ''}` : ''}. A note, nothing done to anyone: npm run online:mod -- unpressed --env live --since 1h.`,
    };
  });
  await take('the missing saves', async () => {
    // By account id and mode alone, as the outside scripts' line: it may reach a webhook.
    const { results } = await env.DB.prepare('SELECT DISTINCT account, mode FROM moderation WHERE actor = ?1 AND action = ?2 AND at > ?3 ORDER BY account, mode')
      .bind(UNPRESSED_ACTOR, SAVE_MISSING_ACTION, now - 3_600_000)
      .all<{ account: string; mode: string }>();
    const named = results.slice(0, 5).map((r) => `${r.account} (${r.mode})`).join(', ');
    return {
      name: 'save-missing',
      firing: results.length >= d.saveMissing,
      value: results.length,
      threshold: d.saveMissing,
      line: `${whole(results.length)} saves missing in the last hour: an account object holding none where R2 holds its backups, each refused, none reset (alert at ${whole(d.saveMissing)})${named ? `: ${named}${results.length > 5 ? ', ...' : ''}` : ''}. Many at once is the box's storage come back partly restored: stop and look before anyone plays on; one is put back with npm run online:mod -- restore-save.`,
    };
  });
  if (env.GATE) {
    const gate = env.GATE;
    await take("the cap's door", async () => {
      try {
        const count = await askGate<GateCount>(gate, { op: 'count', now });
        return { name: 'door', firing: count.waiting >= d.doorWaiting, value: count.waiting, threshold: d.doorWaiting, line: `${whole(count.waiting)} players waiting at the door, ${whole(count.online)} online of the cap's ${whole(count.most)} (alert at ${whole(d.doorWaiting)} waiting).` };
      } catch (error) {
        return { name: 'door', firing: true, value: -1, threshold: d.doorWaiting, line: `the cap's gate didn't answer: ${error instanceof Error ? error.message : String(error)}.` };
      }
    });
  }
  return findings;
}

/** The check: measured, raised, its run stamped for the watcher, old minutes dropped. Answers what it found and sent. */
export async function checkAlerts(env: Env, now: number, fetcher: typeof fetch = fetch): Promise<{ findings: Finding[]; notes: Note[] }> {
  const findings = await measure(env, now, undefined, fetcher);
  const notes = await raise(env, findings, now, fetcher);
  try {
    await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(CHECKED_KEY, now).run();
    await env.DB.prepare('DELETE FROM answer_minutes WHERE minute < ?1').bind(minuteOf(now) - KEEP_MINUTES).run();
  } catch (error) {
    console.error(`[alerts] the check's stamp unwritten: ${error instanceof Error ? error.message : String(error)}`);
  }
  // The route counts' (HOR-9409) apart: their table missing during an update costs the check nothing.
  try {
    await env.DB.prepare('DELETE FROM route_minutes WHERE minute < ?1').bind(minuteOf(now) - ROUTE_KEEP_MINUTES).run();
  } catch (error) {
    console.error(`[alerts] old route counts kept: ${error instanceof Error ? error.message : String(error)}`);
  }
  return { findings, notes };
}

/**
 * The rows standing "being checked" too long (the checking alert): Terror clears (`board_runs`) and runs of The Siege
 * (`siege_runs`, HOR-8155), counted apart, the oldest and the latest of all (`latest`: when the newest one ended,
 * HOR-8035's watch), and the oldest `most` of them to name what they wait behind. Too long is `hours` for a row in its
 * board's top 10 now, SPARE_WAIT_MOST_MS (or `hours`, the longer) for one below it, which waits in spare room
 * (HOR-8305): both boards alike. A D1 without The Siege's table yet (before migration 0033_siege_board.sql) counts its
 * Terror clears alone, and so does The Siege's board off (HOR-8821, the `siege-board` dial): nothing replays its places.
 */
export async function checkingRows(env: Env, now: number, hours: number, most: number): Promise<{ terror: number; siege: number; oldest: number | null; latest: number | null; stuck: { id: string; mode: Mode; account: string; created: number }[] }> {
  const since = now - hours * 3_600_000;
  const spareSince = now - Math.max(SPARE_WAIT_MOST_MS, hours * 3_600_000);
  // A clear whose account its object holds hidden or banned isn't counted (HOR-8434, its row's `shut`): it waits for no
  // replay till it's shown again. The Siege's rows have no such mark: a shut account's run there is on its board, hidden
  // from everyone else, never "being checked" (replays.ts acceptShut).
  const late = (top: string, shut = '') => `b.proof = 'checking' AND (b.ended <= ?3 OR (b.ended <= ?1 AND ${top}))${shut}`;
  const tables = [
    { table: 'board_runs', top: TOP_NOW, shut: " AND json_extract(b.row, '$.shut') IS NULL" },
    { table: 'siege_runs', top: SIEGE_TOP_NOW, shut: '' },
  ];
  const count = ({ table, top, shut }: (typeof tables)[number]) =>
    env.DB.prepare(`SELECT COUNT(*) AS runs, MIN(b.ended) AS oldest, MAX(b.ended) AS latest FROM ${table} b WHERE ${late(top, shut)}`)
      .bind(since, TOP_PLACES, spareSince)
      .first<{ runs: number; oldest: number | null; latest: number | null }>();
  const terror = await count(tables[0]);
  const siege = (await siegeBoardOn(env, now)) ? await count(tables[1]).catch(() => null) : null;
  const runs = (terror?.runs ?? 0) + (siege?.runs ?? 0);
  const oldest = [terror?.oldest, siege?.oldest].filter((t): t is number => typeof t === 'number');
  const latest = [terror?.latest, siege?.latest].filter((t): t is number => typeof t === 'number');
  const oldestOf = ({ table, top, shut }: (typeof tables)[number]) =>
    env.DB.prepare(`SELECT b.id, b.mode, b.account, a.created, b.ended FROM ${table} b JOIN accounts a ON a.id = b.account WHERE ${late(top, shut)} ORDER BY b.ended LIMIT ?4`)
      .bind(since, TOP_PLACES, spareSince, most)
      .all<{ id: string; mode: Mode; account: string; created: number; ended: number }>()
      .then((r) => r.results);
  const stuck = runs
    ? [...(terror?.runs ? await oldestOf(tables[0]) : []), ...(siege?.runs ? await oldestOf(tables[1]).catch(() => []) : [])]
        .sort((a, b) => a.ended - b.ended)
        .slice(0, most)
        .map(({ ended: _ended, ...r }) => r)
    : [];
  return { terror: terror?.runs ?? 0, siege: siege?.runs ?? 0, oldest: oldest.length ? Math.min(...oldest) : null, latest: latest.length ? Math.max(...latest) : null, stuck };
}
