// Where replays run (HOR-7090; the design, section 6 and its decision 3): the queue's consumer hands each job to the
// replay service (tools/replay/service.ts, a container image) and the verdict back to the account object.
//
// - **The place is a setting** (REPLAY_PLACE): 'containers', Cloudflare Containers through the Replayer object below
//   (staging's); 'url', the same image on any Docker host at REPLAY_URL with REPLAY_KEY (the VPS); 'off', nothing
//   played, the jobs waiting (live, until the owner decides where its replays run). Or places in the order they're
//   tried, comma-separated: 'url,containers' is the VPS first and Containers its overflow (the owner's decision 3,
//   8 Nov; HOR-7092).
// - **The overflow:** a place is passed for the next when it's down (its health unanswered within HEALTH_TIMEOUT_MS,
//   or a file it was handed not taken) or full: the service, asked by a caller with somewhere else to go
//   (`x-d2s-overflow`), answers 503 at once past its slots and the jobs it lets wait (service.ts REPLAY_QUEUE). The
//   last place is never asked so, and takes the job. A job a place took and then failed (no answer, a broken one, past
//   its time) is an error verdict, an outage's (`infra`, HOR-7484: tried again later by the account object without
//   spending one of its REPLAY_TRIES), never sent on elsewhere at once: so it's never lost, and never played to two
//   verdicts.
// - **What the service needs** comes from R2 the first time it's asked for: D2's tables and timings for the game data
//   the run was played on (TABLES `sim/<data hash>.pack.gz`, tools/replay/bundle.ts) and the run's own build's
//   simulation (RUNS `builds/<build>.sim.gz`). So every live build stays replayable by its id, the image apart. A run
//   ticket on a build or game data with neither is refused (`hasSimulation`, HOR-7464): the release puts them first.
// - **Highest first:** a batch's messages go by their priority (replayRules.ts REASONS); a job the object no longer
//   wants (proven meanwhile, the account gone) is dropped; a replay that couldn't run is tried again later.
// - **Containers' ceiling** (replayCost.ts): Containers' seconds each day, past which Containers is passed as `spent` and
//   a job no place took waits for the VPS, parked: a placing run's (and a locked Hardcore hero's) a minute, so the
//   boards' "being checked" clears first; any other till a pull finds room (replayRules.ts waitSeconds). Jobs below a
//   placing run's use half the day at most (LOW_SHARE). The day starts again at midnight UTC.
// - **Parked and pulled** (HOR-8473; 22 Nov, live: 37,000 waiting jobs went round the queue every 30 s to 5 minutes, and
//   a locked Hardcore hero's tail sat 1.5 h behind 38,000 messages): a job that can't play now waits in D1
//   (replay_waiting.ready), its message done, and `pullReplays` sends the highest ready as the places have room, as a
//   verdict frees a slot and by the five-minute cron. A job below a place parks on its first message, so each goes in
//   D1's order. The queue carries new jobs, the collects and the pull's messages: about the room, never the backlog.
// - **Lost messages** (`sweepReplays`, the hourly cron): every job asked for and not yet judged is noted in D1
//   (replay_waiting); one not parked whose message last went STALE_MS ago is parked for the pull. The latest message for
//   a job plays it and an earlier one found later is dropped (replayCost.ts superseded), and the object judges a job
//   once whatever comes.
// - **Staging's simulation by what was put** (HOR-7718): every staging run calls as build "dev", put again under that
//   one key with each beta update, and a service keeps a build it already holds. So a job of "dev" goes to a service as
//   "dev.<its R2 etag>" (`servedBuild`): a new name for each put, which the service hasn't got and is handed. Under the
//   one name, the box played 10 Nov's simulation through 11 Nov and refused every honest Terror run of the night.
// - **A staging run on its own commit's simulation** (HOR-7841): each put keeps the build's simulation under its commit
//   too (`commitKey`, `builds/dev-<its first 7 hex>.sim.gz`, never replaced), and a "dev" job is handed the one its act header's
//   commit names (tools/replay/start.ts playedCommit, what the replay's own other-build check reads), where R2 has it.
//   Before, every beta update replaced the one simulation, so every run not yet proven as it landed came back
//   unplayable 'build' (HOR-7802) and held its account's later places (HOR-7772): both testers' boards empty on 13 Nov.
//   A header naming a commit never put is handed the latest, and its replay says it unplayable as before: held "being
//   checked", never counted as done. A release's run is replayed on its own release's simulation, put once by its id.
// - **A long run by collect** (HOR-8168): a job whose time is past what the Worker can wait on (replayRules.ts
//   `longJob`: a run past about 3.6 hours at the slowest, 1.5 at the box's measured pace) goes to the replay box alone,
//   which takes it and answers at once (`x-d2s-async`, tools/replay/service.ts); a message every COLLECT_EVERY_S then
//   asks the box for its verdict (`collect`) till it's played, and that verdict is judged as any other. Before, every
//   job was one call the Worker waited on, under the queue consumer's 15 minutes, and a run past about 1.5 hours of play
//   could never be proven: a player's 17-act run of 172,563 ticks erred 5 times, four later clears held behind it.
// - **The owner's PC** (HOR-8299): place `pc`, the same image on his Windows PC while it's on, at REPLAY_URL_PC with
//   REPLAY_KEY_PC behind a Cloudflare Tunnel: 'url,pc,containers' is the box first, the PC its overflow, Containers the
//   PC's. The PC off or asleep is normal: its health unanswered within PC_HEALTH_TIMEOUT_MS is it passed as down, never
//   an error verdict and never an alert (opsCheck.ts watches the box alone). It's never asked as the last place: a job
//   it passes with nothing after it goes back to the box, asked as the last place, which queues it as with 'url' alone.
//   Cloudflare cuts a proxied request whose answer takes 100 s, so no request to the PC waits near that: a job the
//   Worker would wait on past PC_WAIT_MOST_MS (every job today: none is given under REPLAY_TIMEOUT_LEAST_MS) is handed
//   to it by collect (`x-d2s-async` with `x-d2s-overflow`, 503 where it's full) and its verdict asked for as a long
//   job's on the box is. A job it took and then lost (turned off, restarted) is an outage's error after
//   PC_COLLECT_LOST_MS unheard, or at once where it no longer holds it: tried again by the account object, one verdict.
// - **The box's own queue** (HOR-8399; 21 Nov, launch day: 496 long campaign runs waited on the box first come first
//   served, each 41 to 74 minutes, and nothing else got in): a locked Hardcore hero's tail goes first (`x-d2s-first`,
//   to a box whose /health says `firstJobs`), never told full, played as the box's next slot frees; and a long job
//   below a place's priority takes only the box's spare room (`play`), so the box's queue holds a top 10 place's work
//   and the tails alone.
// - **A top 10 place's work for players first** (HOR-9102, the owner's 4 Dec: "let players take top-10 too"): with the
//   `player-top-places` and `player-top-wait` dials on, a Terror board's or The Siege's top 10 place's job is parked for
//   players' apps as its first message comes, the box's pull taking it only once the wait passes with no lease or players
//   hand it back (`forPlayersFirst`). One the box took by collect before and hasn't started is let go: the Worker stops
//   asking for it, the box drops it unplayed once unasked past its REPLAY_UNASKED_MS, and asked once more after that
//   (LET_GO_S), it's parked for players only where the box no longer holds it; one it started meanwhile stays its own.
import { askAccountWithin } from './account.ts';
import { backToPlayers } from './playerReplays.ts';
import type { Env, Mode } from './env.ts';
import { JOB_VERSION, simulationOf, type ReplayJob, type ReplayVerdict } from './replayJob.ts';
import type { Collect, ReplayMessage } from './replays.ts';
import { containersSpent, countContainers, forgetJob, inFlight, noteJudged, noteSent, noteTaken, park, placingWaits, pullable, replayDials, shelveLost, superseded, tailWaits, unpull } from './replayCost.ts';
import { d1Of } from './d1Retry.ts';
import { BOX_TRIES, COLLECT_EVERY_S, COLLECT_LOST_MS, longJob, PLAYER_TOP_BAND, REASONS, waitedTimeout, waitSeconds, YIELD_SECONDS } from './replayRules.ts';
import { headlineAccepted, placingUnchecked } from './boards.ts';
import { playedCommit } from '../../tools/replay/start.ts';
import { auditSettled, boxJudged, PLAYER_TICKS_MOST } from './playerReplays.ts';

/** The service's port in its image. */
export const SERVICE_PORT = 8080;
/** How long an idle container is kept before it's stopped (its time is billed while it runs). */
const IDLE_MS = 5 * 60_000;
/** Where a game data hash's sim pack and a build's simulation are in R2. */
export const packKey = (data: string) => `sim/${data}.pack.gz`;
export const buildKey = (build: string) => `builds/${build}.sim.gz`;
/**
 * Where staging's simulation of one commit is kept (HOR-7841): `bundle.ts put staging` puts it there beside "dev", the
 * same bytes, and nothing replaces it. A run is replayed on the one its act header's commit names (`servedBuild`). By
 * the commit's first 7 hex: a page's label carries git's short hash, which grows longer as the repo does, so a later
 * put and an older header may name one commit at two lengths. Two commits sharing 7 hex are told apart by the
 * simulation's own stamp (play.ts otherBuild): held, never counted.
 */
export const commitKey = (commit: string) => `builds/dev-${commit.slice(0, 7)}.sim.gz`;
const COMMIT = /^[0-9a-f]{7,40}$/;

/** The 12 hex of an etag a served name carries (replayJob.ts SERVED_DEV), or null where it has none. */
const etagHex = (etag: string | undefined | null) => {
  const hex = (etag ?? '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 12);
  return hex.length === 12 ? hex : null;
};

/** The commit a job's page played (tools/replay/start.ts playedCommit), null where its acts or batches say none. */
const commitOfJob = (job: Pick<ReplayJob, 'acts' | 'batches'>) => playedCommit({ acts: job.acts ?? [], batches: job.batches ?? [] });

/** R2's keys a "dev" job's simulation may be under, the commit its page played first (HOR-7841), the latest put last. */
export function devKeys(commit: string | null): string[] {
  return commit && COMMIT.test(commit) ? [commitKey(commit), buildKey('dev')] : [buildKey('dev')];
}

/**
 * The name a service holds `build`'s simulation under (HOR-7718): staging's "dev" as "dev." and its R2 object's etag's
 * first 12 hex (replayJob.ts SERVED_DEV), so each `bundle.ts put staging` reaches every service as a build it hasn't
 * got; a release's own id as it is (put once). A "dev" run's own commit's simulation where R2 keeps it (`commit`, its
 * act header's: HOR-7841), else the latest put. "dev" as it was where R2 doesn't say (no bucket, no such object, an etag
 * of no 12 hex): the job's own error or the service's old copy, as before.
 */
export async function servedBuild(env: Env, build: string, commit: string | null = null): Promise<string> {
  return (await servedSimulation(env, build, commit)).served;
}

/**
 * `servedBuild`'s name and the R2 key it's of (HOR-7979): a release's `builds/<id>.sim.gz`; staging's the key whose etag
 * names it; null where R2 didn't say.
 */
export async function servedSimulation(env: Env, build: string, commit: string | null = null): Promise<{ served: string; key: string | null }> {
  if (build !== 'dev' || !env.RUNS) return { served: build, key: build === 'dev' ? null : buildKey(build) };
  for (const key of devKeys(commit)) {
    let etag: string | undefined;
    try {
      etag = (await env.RUNS.head(key))?.etag;
    } catch {
      return { served: build, key: null };
    }
    const hex = etagHex(etag);
    if (hex) return { served: `dev.${hex}`, key };
  }
  return { served: build, key: null };
}

/**
 * The name staging's simulation under `key` is served under now (HOR-7979): `dev.<its etag>`, a new one each time it's
 * put again; null for a release's (put once, never replaced) or where R2 doesn't say.
 */
export async function simulationAt(env: Env, key: string): Promise<string | null> {
  if (!env.RUNS || !key.startsWith('builds/dev')) return null;
  try {
    const hex = etagHex((await env.RUNS.head(key))?.etag);
    return hex ? `dev.${hex}` : null;
  } catch {
    return null;
  }
}

/** What the server has learned is in R2, by bucket: kept SIMULATION_KEEP_MS (a simulation put stays). */
const held = new WeakMap<object, Map<string, number>>();
const SIMULATION_KEEP_MS = 10 * 60_000;

async function inBucket(bucket: R2Bucket, key: string, now: number): Promise<boolean> {
  let known = held.get(bucket);
  if (!known) held.set(bucket, (known = new Map()));
  const until = known.get(key);
  if (until !== undefined && now < until) return true;
  let found: boolean;
  try {
    found = (await bucket.head(key)) !== null;
  } catch {
    // R2 not answering is ours, never the player's: the run plays, and a replay that then can't run is flagged for a
    // moderator as any error is, never held against her (HOR-7464).
    return true;
  }
  if (found) known.set(key, now + SIMULATION_KEEP_MS);
  return found;
}

/**
 * Whether the server holds what a run of `build` on game data `data` is replayed with (HOR-7464): the build's
 * simulation in RUNS and the data's sim pack in TABLES. A run ticket on anything else is refused (account.ts), since its
 * every replay would be an error, never held against it: a build never released, made-up game data. Where there's no
 * RUNS bucket (live before its launch) nothing here is replayed, and nothing is refused for it.
 */
export async function hasSimulation(env: Env, build: string, data: string, now: number): Promise<boolean> {
  if (!env.RUNS) return true;
  if (!env.TABLES || !/^[0-9a-f]{1,64}$/.test(data)) return false;
  return (await inBucket(env.RUNS, buildKey(build), now)) && (await inBucket(env.TABLES, packKey(data), now));
}

/**
 * Whether game data `data` is a D2R extraction that has the Warlock (HOR-4429): the release puts `sim/<data>.d2r` beside
 * the sim pack of each such extraction (tools/replay/bundle.ts), its pack's warlock.json installing him.
 */
export const d2rKey = (data: string) => `sim/${data}.d2r`;
export async function isD2rData(env: Env, data: string, now: number): Promise<boolean> {
  if (!env.TABLES || !/^[0-9a-f]{1,64}$/.test(data)) return false;
  return inBucket(env.TABLES, d2rKey(data), now);
}

type Call = (path: string, init?: RequestInit) => Promise<Response>;

/** A place replays run (REPLAY_PLACE): the box at REPLAY_URL, the owner's PC at REPLAY_URL_PC (HOR-8299), Containers. */
export type Place = 'url' | 'pc' | 'containers';
/** The places a replay service runs at an address of its own, with its own key. */
type ServicePlace = Exclude<Place, 'containers'>;

/** A job that couldn't be played: `infra` where the places failed, not the job (HOR-7484), which spends no try. */
const failed = (job: Pick<ReplayJob, 'id'>, error: string, infra = false): ReplayVerdict => ({
  v: JOB_VERSION,
  id: job.id,
  error,
  ...(infra && { infra: true }),
  parted: null,
  agreed: [],
  died: null,
  items: {},
  gold: 0,
  xp: 0,
  ticks: 0,
  seconds: 0,
  bootSeconds: 0,
  maxRssMB: 0,
});

/** A place's health answer is waited for this long before it's passed as down. */
export const HEALTH_TIMEOUT_MS = 5_000;
/** A job's play is waited for its own time and this much more (the service gives up at its time and a minute). */
const PLAY_SLACK_MS = 90_000;
/**
 * The owner's PC's health is waited for this long (HOR-8299): off or asleep, its tunnel answers an error at once or not
 * at all, and a job never waits long on a place that may be off.
 */
export const PC_HEALTH_TIMEOUT_MS = 3_000;
/**
 * No request to the PC waits on its answer longer than this (HOR-8299): Cloudflare's proxy ends one whose answer takes
 * 100 s, and the PC is reached through a Cloudflare Tunnel. A job the Worker would wait on longer goes by collect.
 */
export const PC_WAIT_MOST_MS = 90_000;
/** Whether a job is handed to the PC by collect: its waited time past PC_WAIT_MOST_MS (every job's today). */
export const pcByCollect = (job: { timeout?: number }) => waitedTimeout(job.timeout) > PC_WAIT_MOST_MS;
/**
 * A PC that hasn't answered about a job it took for this long has lost it (turned off, asleep): the job's error there,
 * an outage's, tried again by the account object without spending a try. Shorter than the box's COLLECT_LOST_MS: the
 * PC going off is ordinary, and its jobs shouldn't wait half an hour for it.
 */
export const PC_COLLECT_LOST_MS = 10 * 60_000;

/** The service's health: the sim packs and builds it holds, and whether it's full for a caller that may go elsewhere. */
interface Health {
  packs: string[];
  builds: string[];
  full?: boolean;
  /** It takes background jobs into spare room alone (`x-d2s-spare`, HOR-7772's red team, round 3); a box before doesn't say. */
  spareJobs?: boolean;
  /** Its replays playing, its jobs waiting for a slot, and its slots: every service's since HOR-7092 says them. */
  running?: number;
  waiting?: number;
  workers?: number;
  /** It takes a long job to play by collect (`x-d2s-async`, HOR-8168); a box before doesn't say. */
  asyncJobs?: boolean;
  /** A job by collect asked with `x-d2s-overflow` is 503 where it's full (HOR-8299): the PC's needs it. */
  asyncOverflow?: boolean;
  /** It takes a job that goes first (`x-d2s-first`, HOR-8399: a locked Hardcore hero's tail); a box before doesn't say. */
  firstJobs?: boolean;
  /** The jobs it lets wait for a slot past its slots (REPLAY_QUEUE), null where every job waits (HOR-8473: a pull's room). */
  queue?: number | null;
  /**
   * The most jobs it lets wait for a slot whoever asks, a last place's caller too (HOR-8946: REPLAY_WAITING_MOST); past
   * them every job but a first one is answered 503 `full`. A box before doesn't say, and takes every job as the last place.
   */
  waitingMost?: number;
}

/** Room under a service's cap on the jobs waiting (HOR-8946), null where it has none. */
export function capRoom(have: Health | null): number | null {
  if (!have || typeof have.waitingMost !== 'number' || !Number.isInteger(have.waiting)) return null;
  return Math.max(0, have.waitingMost - have.waiting!);
}

/**
 * A 503 that says the service's cap is reached (HOR-8946: `full` with its `waitingMost`), told apart from a proxy's or
 * an overloaded service's 503: the job was never taken, so it waits in D1 for room, no verdict and no try spent.
 */
function capFull(text: string): boolean {
  try {
    const said = JSON.parse(text) as { error?: unknown; waitingMost?: unknown };
    return said.error === 'full' && typeof said.waitingMost === 'number';
  } catch {
    return false;
  }
}

async function health(call: Call, timeout = HEALTH_TIMEOUT_MS): Promise<Health | null> {
  try {
    const answer = await call('/health', { signal: AbortSignal.timeout(timeout) });
    if (!answer.ok) return null;
    // Only the service's own answer counts: anything else answering there (another process on a reused port, a proxy's
    // page) is the place down, never a job's error (it threw reading `packs` and erred an honest run's replay).
    const body = (await answer.json()) as Partial<Health> | null;
    return body && Array.isArray(body.packs) && Array.isArray(body.builds) ? (body as Health) : null;
  } catch {
    return null;
  }
}

/**
 * What a place did with a job: played it (its verdict, a failure included), took it by collect (the PC, HOR-8299), or
 * passed it on as down or full.
 */
type Tried = Played | { taken: Collect };
/** What a place a job is waited on at did with it: played it, or passed it on. */
type Played = { verdict: ReplayVerdict } | { passed: 'down' | 'full' };

/**
 * The job's sim pack and build put into the service where it hasn't them: null once it has, a verdict where R2 hasn't
 * them either (no place could play it), 'down' where the service didn't take one.
 */
async function supply(call: Call, have: Health, env: Env, job: ReplayJob): Promise<ReplayVerdict | 'down' | null> {
  const files = [
    { has: have.packs.includes(job.data), get: () => env.TABLES?.get(packKey(job.data)), path: `/packs/${job.data}`, none: `no sim pack for the game data ${job.data}`, etag: null },
    { has: have.builds.includes(job.build), get: () => simulationObject(env, job), path: `/builds/${job.build}`, none: `no simulation for build ${simulationOf(job.build)}`, etag: job.build === simulationOf(job.build) ? null : job.build.slice(4) },
  ];
  for (const file of files) {
    if (file.has) continue;
    const object = await file.get();
    if (!object) return failed(job, file.none);
    // Put again since its name was taken (HOR-7718): never handed over under the name of what it no longer is; the
    // place is passed as down, so the job's tried again under the new name, no try spent.
    if (file.etag && etagHex(object.etag) !== file.etag) return 'down';
    try {
      const put = await call(file.path, { method: 'PUT', body: await object.arrayBuffer() });
      if (!put.ok) return 'down';
    } catch {
      return 'down';
    }
  }
  return null;
}

/**
 * The R2 object a job's build is handed over from: a release's by its id; a served "dev" name's (dev.<12 hex>) the one
 * of the run's commit or the latest whose etag it carries (HOR-7841), else the latest (the caller finds it put again
 * since, and passes the place as down).
 */
async function simulationObject(env: Env, job: ReplayJob): Promise<R2ObjectBody | null | undefined> {
  if (!env.RUNS) return undefined;
  if (job.build === simulationOf(job.build)) return env.RUNS.get(buildKey(job.build));
  const want = job.build.slice(4);
  for (const key of devKeys(commitOfJob(job))) {
    if (etagHex((await env.RUNS.head(key))?.etag) === want) return env.RUNS.get(key);
  }
  return env.RUNS.get(buildKey('dev'));
}

/**
 * One job on the service `call` reaches: its files supplied, then played. `elsewhere`: a place comes after this one,
 * so a full service may say so (503) rather than make the job wait. `first` (HOR-8399): it goes ahead of every job
 * waiting there, never full.
 */
async function onService(call: Call, env: Env, job: ReplayJob, have: Health | null, elsewhere: boolean, spare = false, first = false): Promise<Played> {
  if (!have) return elsewhere ? { passed: 'down' } : { verdict: failed(job, 'the replay service never answered', true) };
  if (elsewhere && have.full) return { passed: 'full' };
  const supplied = await supply(call, have, env, job);
  if (supplied === 'down') return elsewhere ? { passed: 'down' } : { verdict: failed(job, "the replay service didn't take the job's files", true) };
  if (supplied) return { verdict: supplied };
  // Taken from here on: a failure is the job's error verdict, tried again by the account object's rules.
  let answer: Response;
  try {
    answer = await call('/replay', {
      method: 'POST',
      body: JSON.stringify(job),
      headers: { 'content-type': 'application/json', ...(elsewhere && { 'x-d2s-overflow': '1' }), ...(spare && { 'x-d2s-spare': '1' }), ...(first && { 'x-d2s-first': '1' }) },
      signal: AbortSignal.timeout(waitedTimeout(job.timeout) + PLAY_SLACK_MS),
    });
  } catch (error) {
    return { verdict: failed(job, `the replay service failed partway: ${(error as Error).message}`, true) };
  }
  if (answer.status === 503 && elsewhere) return { passed: 'full' };
  // A 5xx or a 429 is the place's (a proxy's bad gateway, the service overloaded); any other refusal the job's. Its cap
  // reached (HOR-8946) is passed as full even as the last place: the job waits in D1.
  if (!answer.ok) {
    const said = await answer.text();
    if (answer.status === 503 && capFull(said)) return { passed: 'full' };
    return { verdict: failed(job, `the replay service answered ${answer.status}: ${said.slice(0, 200)}`, answer.status >= 500 || answer.status === 429) };
  }
  try {
    // The service answers at once and keeps the line open with a newline every 15 s till the verdict (a proxy's idle
    // timeout never ends a long replay), so the body is read to its end.
    return { verdict: JSON.parse(await answer.text()) as ReplayVerdict };
  } catch (error) {
    return { verdict: failed(job, `the replay service's answer broke off partway: ${(error as Error).message}`, true) };
  }
}

/** A long job's handing to the box (its body, up to 64 MB) is waited for this long before the box is taken as down. */
const TAKE_TIMEOUT_MS = 120_000;
/** A collect's answer from the box is waited for this long (it answers from memory at once). */
const COLLECT_TIMEOUT_MS = 30_000;

/**
 * A long job on the replay box by collect (HOR-8168): its files supplied, then handed over with `x-d2s-async`, which
 * the box takes and answers at once (202), playing it in a slot of its own as any job; a background job's with
 * `x-d2s-spare` too, into spare room alone. `taken` once it has it; 'sync' for a box from before collect, which plays
 * it as ever, within what the Worker can wait on; 'wait' for a background job the box has no room for; else a verdict:
 * the box down or a file not taken is an outage's (`infra`, no try spent), since no other place can play a long run.
 */
async function playLong(env: Env, job: ReplayJob, spare: boolean, simulation: { served: string; key: string | null }, now: number, first = false): Promise<{ taken: Collect } | ReplayVerdict | 'wait' | 'sync'> {
  const call = boxCall(env);
  const have = await health(call);
  // A tail goes first where the box says it takes such a job (HOR-8399); one from before waits its turn as before.
  const front = first && !spare && !!have?.firstJobs;
  if (have && !have.asyncJobs) return 'sync';
  if (spare && !backgroundRoom(have)) return 'wait';
  if (!have) return failed(job, 'the replay box, the one place a long run plays, never answered', true);
  const supplied = await supply(call, have, env, job);
  if (supplied === 'down') return spare ? 'wait' : failed(job, "the replay service didn't take the job's files", true);
  if (supplied) return supplied;
  let answer: Response;
  try {
    answer = await call('/replay', {
      method: 'POST',
      body: JSON.stringify(job),
      headers: { 'content-type': 'application/json', 'x-d2s-async': '1', ...(spare && { 'x-d2s-spare': '1' }), ...(front && { 'x-d2s-first': '1' }) },
      signal: AbortSignal.timeout(TAKE_TIMEOUT_MS),
    });
  } catch (error) {
    return spare ? 'wait' : failed(job, `the replay box never took the long job: ${(error as Error).message}`, true);
  }
  if (answer.status === 503 && spare) return 'wait';
  if (answer.status !== 202) {
    const said = await answer.text();
    // The box's cap reached (HOR-8946): never taken, so it waits in D1 for room, no error verdict, no try spent.
    if (answer.status === 503 && capFull(said)) return 'wait';
    return failed(job, `the replay box answered ${answer.status} to a long job: ${said.slice(0, 200)}`, answer.status >= 500 || answer.status === 429 || answer.ok);
  }
  return { taken: { served: simulation.served, key: simulation.key, taken: now, heard: now, ...(spare && { spare: true as const }) } };
}

/**
 * A long job's verdict asked of the box that took it (HOR-8168), or any job's of the owner's PC (HOR-8299, the place
 * the collect names): the verdict once played; 'playing' while it plays, 'waiting' while it waits for a slot (HOR-9102:
 * its /replay/<id> says which; 'playing' where it doesn't); 'gone' for one the Worker let go (`letGo`) that the box no
 * longer holds, dropped unplayed as it waited unasked or never there since a restart; 'unheard' where the place
 * didn't answer (asked again, till COLLECT_LOST_MS since it last did, the PC's PC_COLLECT_LOST_MS: then the job's error
 * there, an outage's); 'wait' for a background job the box stopped for another (asked again as the background is). A
 * place that no longer holds it (its service restarted, the PC turned off and on) is an outage's error too: asked again
 * by the account object's rules, no try spent.
 */
export async function collect(env: Env, message: ReplayMessage, now: number): Promise<ReplayVerdict | 'playing' | 'waiting' | 'gone' | 'unheard' | 'wait'> {
  const c = message.collect!;
  const job = { id: message.job };
  const place: ServicePlace = c.place ?? 'url';
  const name = place === 'pc' ? "the owner's PC" : 'the replay box';
  const lostAfter = place === 'pc' ? PC_COLLECT_LOST_MS : COLLECT_LOST_MS;
  const unheard = () => (now - c.heard >= lostAfter ? failed(job, `${name} went unanswered ${Math.round((now - c.heard) / 60_000)} minutes while it held the job`, true) : 'unheard');
  if (!places(env).includes(place)) return failed(job, `${name} is no longer a place replays run`, true);
  let answer: Response;
  try {
    answer = await serviceCall(env, place)(`/replay/${encodeURIComponent(message.job)}`, { signal: AbortSignal.timeout(COLLECT_TIMEOUT_MS) });
  } catch {
    return unheard();
  }
  if (answer.status === 202) return ((await answer.json().catch(() => null)) as { state?: unknown } | null)?.state === 'waiting' ? 'waiting' : 'playing';
  if (answer.status === 404) return c.letGo ? 'gone' : failed(job, `${name} no longer holds the job it took (its service restarted)`, true);
  if (!answer.ok) return unheard();
  let verdict: ReplayVerdict;
  try {
    verdict = (await answer.json()) as ReplayVerdict;
  } catch {
    return unheard();
  }
  if (c.spare && (verdict.preempted || verdict.infra)) return 'wait';
  return { ...verdict, place, ...(c.passed && { passed: c.passed }), simulation: c.served, ...(c.key && { simulationKey: c.key }) };
}

/**
 * The replay service on Cloudflare Containers: one object, one container, started as a job comes and stopped after
 * IDLE_MS idle. Its calls reach the container's port alone; the container has no internet.
 */
export class Replayer implements DurableObject {
  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    const job = (await request.json()) as ReplayJob;
    const elsewhere = request.headers.get('x-d2s-overflow') === '1';
    if (!container) return Response.json(elsewhere ? { passed: 'down' } : { verdict: failed(job, 'no container here', true) });
    if (!container.running) {
      // No internet and no key: the service runs open where only this object reaches it (REPLAY_NO_KEY, HOR-7484).
      container.start({ enableInternet: false, env: { PORT: String(SERVICE_PORT), REPLAY_NO_KEY: '1' } });
      await container.setInactivityTimeout(IDLE_MS);
    }
    const port = container.getTcpPort(SERVICE_PORT);
    const call: Call = (path, init) => port.fetch(`http://replayer${path}`, init);
    // A cold start: the image's Node, then the service; a minute at most.
    let have: Health | null = null;
    for (let i = 0; i < 120 && !have; i++) {
      have = await health(call);
      if (!have) await new Promise((done) => setTimeout(done, 500));
    }
    return Response.json(await onService(call, this.env, job, have, elsewhere));
  }
}

/** How a run of `build` is replayed now (`simulationNow`): what the admin call `GET /v1/admin/simulation` answers. */
export interface SimulationNow {
  build: string;
  /** The commit asked of (`?commit=`, HOR-7841): its own simulation's (`builds/dev-<commit>.sim.gz`); absent: the latest put. */
  commit?: string;
  /** R2's simulation of it (`builds/<build>.sim.gz`): its etag, null where there's none. */
  etag: string | null;
  /** The name a service is handed it under (`servedBuild`). */
  served: string;
  /** Each place REPLAY_PLACE names: the box's and the PC's whether it answers and holds `served` yet; Containers' unasked (null). */
  places: { place: Place; answers: boolean | null; holds: boolean | null }[];
  /**
   * A page's game data asked of (`?data=`, HOR-7863): whether TABLES holds its sim pack, and whether a run of the build
   * on it would start (`hasSimulation`, runStart's own check). The beta update asks it of the page it publishes.
   */
  data?: string;
  pack?: boolean;
  playable?: boolean;
}

/**
 * How a run of `build` would be replayed now (HOR-7718), read-only: R2's simulation of it, the name a service is handed
 * it under, and whether the replay box answers and holds it yet (it's handed it at its next job where it doesn't).
 * `bundle.ts put` reads it after each put and fails where the server would serve anything but what it put.
 */
export async function simulationNow(env: Env, build: string, commit: string | null = null): Promise<SimulationNow> {
  const own = build === 'dev' && commit !== null && COMMIT.test(commit);
  let etag: string | null = null;
  try {
    etag = (await env.RUNS?.head(own ? commitKey(commit) : buildKey(build)))?.etag ?? null;
  } catch {
    etag = null;
  }
  // A commit's own name, or none where R2 hasn't it: never the latest's in its stead, which would pass a put unkept.
  const served = own ? (etag && etagHex(etag) ? `dev.${etagHex(etag)}` : build) : await servedBuild(env, build);
  const answer: SimulationNow['places'] = [];
  for (const place of places(env)) {
    if (place === 'containers') {
      // A container starts empty and is handed what a job needs (supply): never asked here, so it's never started.
      answer.push({ place, answers: null, holds: null });
      continue;
    }
    // The PC off is no failure (HOR-8299): it answers false, and the put's check says it's handed the build later.
    const have = await health(serviceCall(env, place), place === 'pc' ? PC_HEALTH_TIMEOUT_MS : HEALTH_TIMEOUT_MS);
    answer.push({ place, answers: !!have, holds: have ? have.builds.includes(served) : null });
  }
  return { build, ...(own && { commit }), etag, served, places: answer };
}

/** The places REPLAY_PLACE names, in the order they're tried, each with what it needs bound; empty where it's off. */
export function places(env: Env): Place[] {
  const named = (env.REPLAY_PLACE ?? 'off').split(',').map((p) => p.trim());
  return named.filter((p): p is Place => (p === 'url' && !!env.REPLAY_URL) || (p === 'pc' && !!env.REPLAY_URL_PC) || (p === 'containers' && !!env.REPLAYER));
}

/** One of the REPLAY_CONTAINERS container objects (1 unset), at random: the first is staging's own 'replayer'. */
function container(env: Env): DurableObjectStub {
  const count = Math.max(1, Math.floor(Number(env.REPLAY_CONTAINERS) || 1));
  const n = Math.floor(Math.random() * count);
  return env.REPLAYER!.get(env.REPLAYER!.idFromName(n ? `replayer-${n}` : 'replayer'));
}

/**
 * A replay service's call: the box's (REPLAY_URL, REPLAY_KEY) or the owner's PC's (REPLAY_URL_PC, REPLAY_KEY_PC,
 * HOR-8299). Every call to the PC is cut at PC_WAIT_MOST_MS where it says no sooner: never near Cloudflare's 100 s.
 */
function serviceCall(env: Env, place: ServicePlace): Call {
  const base = (place === 'pc' ? env.REPLAY_URL_PC : env.REPLAY_URL)!.replace(/\/$/, '');
  const key = place === 'pc' ? env.REPLAY_KEY_PC : env.REPLAY_KEY;
  const auth: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {};
  return (path, init = {}) =>
    fetch(`${base}${path}`, { ...init, headers: { ...auth, ...(init.headers as Record<string, string> | undefined) }, ...(place === 'pc' && !init.signal && { signal: AbortSignal.timeout(PC_WAIT_MOST_MS) }) });
}

/** The replay box's call (REPLAY_URL, its key). */
const boxCall = (env: Env): Call => serviceCall(env, 'url');

/**
 * Whether a box from before `spareJobs` has room a background job may take (HOR-7845): a slot idle and nothing waiting,
 * as its own /health says. On 13 Nov the beta update left the box on 12 Nov's service, and every background job, a
 * placing hero's chain past its day's share among them, was parked for the 3-hour sweep while the box sat idle.
 */
export function oldBoxIdle(have: Health): boolean {
  return !have.spareJobs && backgroundRoom(have);
}

/**
 * Whether the box has room a background job may take (HOR-8142): it answers, isn't full, and has a slot idle with
 * nothing waiting, as its own /health says (service.ts spareRoom). Asked before a background job is built, so a box
 * with none costs a /health call, never the job's log read from R2.
 */
export function backgroundRoom(have: Health | null): boolean {
  return !!have && !have.full && Number.isInteger(have.workers) && Number.isInteger(have.running) && have.waiting === 0 && have.running! < have.workers!;
}

/**
 * A background job (HOR-7772's red team, round 3): played on the replay box in its spare room alone, a slot idle and
 * nothing waiting (`x-d2s-spare`, tools/replay/service.ts), so it never sends another job to Containers; stopped there
 * for any job that would wait. Never on Containers. A box from before `spareJobs` (one the update didn't rebuild,
 * HOR-7845) takes it only where its /health shows a slot idle and nothing waiting, as an ordinary job that may go
 * elsewhere (so a box filled meanwhile answers `full`, never queues it), which it can't stop for a later job: one slot
 * at most a job's time, never a chain parked for hours behind an idle box. Anything but its verdict (the box busy, down,
 * or the job stopped) is 'wait': parked in D1 till a pull finds room (HOR-8473; sent again every BACKGROUND_WAIT_S
 * before, HOR-8142, and parked for the hourly sweep before that).
 */
async function spareOnly(env: Env, job: ReplayJob): Promise<ReplayVerdict | 'wait'> {
  if (!places(env).includes('url')) return 'wait';
  const call = boxCall(env);
  const have = await health(call);
  if (!have || have.full) return 'wait';
  const old = !have.spareJobs;
  if (old && !oldBoxIdle(have)) return 'wait';
  if (old) console.log(JSON.stringify({ replay: job.id, background: 'on a box from before spareJobs: rebuild its service (deploy/online.md)' }));
  const tried = await onService(call, env, job, have, true, !old);
  if ('passed' in tried || tried.verdict.infra || tried.verdict.preempted) return 'wait';
  return { ...tried.verdict, place: 'url' };
}

/** Whether a service's /health counts its slots (every service's since HOR-7092). */
const counted = (have: Health) => Number.isInteger(have.workers) && Number.isInteger(have.running) && Number.isInteger(have.waiting);

/**
 * Whether a service has spare room for a job at `priority`, below a place's (HOR-8473): a slot idle with nothing waiting
 * (backgroundRoom). One that doesn't count its slots (from before HOR-7092) is taken to have it for any but the
 * background, as it played every such job before.
 */
const spareFor = (have: Health | null, priority: number) => backgroundRoom(have) || (!!have && !have.full && !counted(have) && priority >= REASONS.sample);

/** Whether the owner's PC is a place here and has a slot idle with nothing waiting (backgroundRoom). */
async function pcHasRoom(env: Env): Promise<boolean> {
  return places(env).includes('pc') && !!env.REPLAY_URL_PC && backgroundRoom(await health(serviceCall(env, 'pc'), PC_HEALTH_TIMEOUT_MS));
}

/**
 * A background job on the owner's PC (HOR-8299; 21 Nov, the launch: the box full all day, its background waiting while
 * the PC sat idle): only into a slot idle with nothing waiting (backgroundRoom), as on the box, so it never holds a
 * place's job from the PC; by collect, its verdict asked for as any PC job's. Anything else is 'wait'. It costs nothing.
 */
async function spareOnPc(env: Env, job: ReplayJob, simulation: { served: string; key: string | null }, now: number): Promise<ReplayVerdict | 'wait' | { taken: Collect }> {
  if (!env.REPLAY_URL_PC || !backgroundRoom(await health(serviceCall(env, 'pc'), PC_HEALTH_TIMEOUT_MS))) return 'wait';
  const tried = await onPc(env, job, simulation, now);
  if ('taken' in tried) return { taken: tried.taken };
  if ('verdict' in tried && !tried.verdict.infra && !tried.verdict.preempted) return { ...tried.verdict, place: 'pc' };
  return 'wait';
}

/**
 * One job on the owner's PC (HOR-8299), always as a place with somewhere else to go: down (its health unanswered in
 * PC_HEALTH_TIMEOUT_MS, a service that can't refuse a job by collect when full, a file or the job not taken) or full,
 * it's passed, never an error verdict, for a job it never took. A job the Worker would wait on past PC_WAIT_MOST_MS goes
 * by collect: taken (202), its verdict asked for every COLLECT_EVERY_S; a job it didn't answer for is passed as down
 * (were it taken all the same, its verdict is never asked for: one verdict).
 */
async function onPc(env: Env, job: ReplayJob, simulation: { served: string; key: string | null }, now: number): Promise<Tried> {
  const call = serviceCall(env, 'pc');
  const have = await health(call, PC_HEALTH_TIMEOUT_MS);
  if (!have) return { passed: 'down' };
  if (have.full) return { passed: 'full' };
  if (!pcByCollect(job)) return onService(call, env, job, have, true);
  if (!have.asyncJobs || !have.asyncOverflow) return { passed: 'down' };
  const supplied = await supply(call, have, env, job);
  if (supplied === 'down') return { passed: 'down' };
  if (supplied) return { verdict: supplied };
  let answer: Response;
  try {
    answer = await call('/replay', { method: 'POST', body: JSON.stringify(job), headers: { 'content-type': 'application/json', 'x-d2s-async': '1', 'x-d2s-overflow': '1' } });
  } catch {
    return { passed: 'down' };
  }
  if (answer.status === 503) return { passed: 'full' };
  if (answer.status !== 202) {
    console.log(JSON.stringify({ replay: job.id, pc: `answered ${answer.status}: passed as down`, body: (await answer.text()).slice(0, 200) }));
    return { passed: 'down' };
  }
  return { taken: { place: 'pc', served: simulation.served, key: simulation.key, taken: now, heard: now } };
}

async function at(place: Place, env: Env, job: ReplayJob, elsewhere: boolean, simulation: { served: string; key: string | null }, now: number, first = false): Promise<Tried> {
  if (place === 'pc') return onPc(env, job, simulation, now);
  if (place === 'containers') {
    try {
      const answer = await container(env).fetch('https://replayer.internal/', { method: 'POST', body: JSON.stringify(job), headers: elsewhere ? { 'x-d2s-overflow': '1' } : {} });
      return (await answer.json()) as Tried;
    } catch (error) {
      return elsewhere ? { passed: 'down' } : { verdict: failed(job, `the container failed: ${(error as Error).message}`, true) };
    }
  }
  const call = boxCall(env);
  const have = await health(call);
  // A tail on a box that takes it first (HOR-8399): never passed as full, so it waits at the head of the box's queue
  // rather than ask again each minute behind every job there. The box down, it's passed as ever.
  const front = first && !!have?.firstJobs;
  if (env.SELFHOST === '1' && have?.asyncJobs && (have.asyncOverflow || !(elsewhere && !front))) return onBoxByCollect(call, env, job, have, elsewhere && !front, front, simulation, now);
  return onService(call, env, job, have, elsewhere && !front, false, front);
}

/**
 * On our box (SELFHOST, HOR-8536) every job the replay box plays goes by collect, as the owner's PC's do: taken (202),
 * its verdict asked for every COLLECT_EVERY_S. Miniflare's queue hands the Worker one batch at a time, the next once
 * the last is done, so a job waited on held every message behind it (25 Nov, live: batches as long as their slowest
 * replay, 60 to 166 s, 18 to 20 places queued behind each, counted as on their way, and the PC idle). `elsewhere`: full
 * (503) or down, it's passed to the next place, never an error for a job it never took.
 */
async function onBoxByCollect(call: Call, env: Env, job: ReplayJob, have: Health, elsewhere: boolean, first: boolean, simulation: { served: string; key: string | null }, now: number): Promise<Tried> {
  if (elsewhere && have.full) return { passed: 'full' };
  const supplied = await supply(call, have, env, job);
  if (supplied === 'down') return elsewhere ? { passed: 'down' } : { verdict: failed(job, "the replay service didn't take the job's files", true) };
  if (supplied) return { verdict: supplied };
  let answer: Response;
  try {
    answer = await call('/replay', {
      method: 'POST',
      body: JSON.stringify(job),
      headers: { 'content-type': 'application/json', 'x-d2s-async': '1', ...(elsewhere && { 'x-d2s-overflow': '1' }), ...(first && { 'x-d2s-first': '1' }) },
      signal: AbortSignal.timeout(TAKE_TIMEOUT_MS),
    });
  } catch (error) {
    return elsewhere ? { passed: 'down' } : { verdict: failed(job, `the replay box never took the job: ${(error as Error).message}`, true) };
  }
  if (answer.status === 503 && elsewhere) return { passed: 'full' };
  if (answer.status !== 202) {
    const said = await answer.text();
    // Its cap reached (HOR-8946), as the last place too: never taken, so it waits in D1 (`play`'s 'wait'). Before, it was
    // an outage's error, its object's retry in 5 minutes and a pull of 20 more at once, each built and refused in turn.
    if (answer.status === 503 && capFull(said)) return { passed: 'full' };
    return { verdict: failed(job, `the replay box answered ${answer.status} to a job by collect: ${said.slice(0, 200)}`, answer.status >= 500 || answer.status === 429 || answer.ok) };
  }
  return { taken: { served: simulation.served, key: simulation.key, taken: now, heard: now } };
}

/**
 * Plays `job` at the first place REPLAY_PLACE names that takes it, the verdict saying where (`place`) and which places
 * it passed and why (`passed`); 'wait' where no place took it and Containers' day is spent (it waits for the VPS); null
 * where replays are off here. A job played on Containers counts its call's seconds toward the day.
 */
export async function play(env: Env, played: ReplayJob, now = Date.now(), priority: number = REASONS.tail, tries = 0, pcOnly = false): Promise<ReplayVerdict | 'wait' | null | { taken: Collect }> {
  const listed = places(env);
  // A job past its tries on the box (HOR-7769, BOX_TRIES) goes to Containers first, the box after it: one the box can't
  // play (too slow for it, a broken process) is proven there within the day's ceiling, never left for a moderator.
  const list = tries >= BOX_TRIES && listed.includes('containers') ? ['containers' as const, ...listed.filter((p) => p !== 'containers')] : listed;
  // Staging's simulation by what was put (HOR-7718): the service is handed it under a name of its own.
  // Staging's run on its own commit's simulation (HOR-7841), the one its act header names, where R2 keeps it.
  const { served, key } = list.length ? await servedSimulation(env, played.build, commitOfJob(played)) : { served: played.build, key: null };
  const named = served === played.build ? played : { ...played, build: served };
  // Each verdict says which simulation played it (HOR-7979): a refusal is asked again once that key holds another.
  const on = (v: ReplayVerdict): ReplayVerdict => ({ ...v, simulation: served, ...(key && { simulationKey: key }) });
  // A long job (HOR-8168): the box's by collect, never waited on. A box from before collect, or no box (Containers
  // alone), plays it as ever, within what the Worker can wait on.
  // A job let through for the PC alone (replayOne's pcOnly) never takes the box or Containers: a long one waits.
  if (pcOnly && longJob(named)) return 'wait';
  // A locked Hardcore hero's tail goes first on the box (HOR-8399).
  const first = priority >= REASONS.tail;
  // Below a place's priority, the box's spare room alone (21 Nov, launch day: long campaign runs a chain or a climb
  // asked filled the box's queue, and no place or tail got in for hours); the background's as ever.
  if (longJob(named) && list.includes('url')) {
    const long = await playLong(env, named, priority < REASONS.place, { served, key }, now, first);
    if (long === 'wait') return long;
    if (long !== 'sync') return 'taken' in long ? long : on({ ...long, place: 'url' });
  }
  const job = longJob(named) ? { ...named, timeout: waitedTimeout(named.timeout) } : named;
  // The background: the box's spare room (HOR-7772's red team, round 3), else the owner's PC's (HOR-8299, 21 Nov), by
  // collect; never Containers. A job let through for the PC alone, at any priority, the PC's spare room alone.
  if (pcOnly || priority < REASONS.sample) {
    if (!list.length) return null;
    // On our box, the box's spare room by collect too (onBoxByCollect: a job waited on holds the queue's next batch);
    // anything but taken or a job's own verdict waits, as spareOnly's.
    let spare: ReplayVerdict | 'wait' = 'wait';
    if (!pcOnly) {
      const taken = env.SELFHOST === '1' && list.includes('url') ? await playLong(env, job, true, { served, key }, now) : 'sync';
      if (taken === 'sync') spare = await spareOnly(env, job);
      else if (taken !== 'wait' && 'taken' in taken) return taken;
      else if (taken !== 'wait' && !taken.infra && !taken.preempted) spare = { ...taken, place: 'url' };
    }
    if (spare !== 'wait') return on(spare);
    if (!list.includes('pc')) return spare;
    const pc = await spareOnPc(env, job, { served, key }, now);
    return pc === 'wait' ? pc : 'taken' in pc ? pc : on(pc);
  }
  const passed: string[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] === 'containers' && (await containersSpent(env, now, priority))) {
      passed.push('containers spent');
      continue;
    }
    const began = Date.now();
    const tried = await at(list[i], env, job, i < list.length - 1, { served, key }, now, first);
    // Taken by the owner's PC by collect (HOR-8299): its verdict asked for as a long job's is.
    if ('taken' in tried) return { taken: { ...tried.taken, ...(passed.length && { passed }) } };
    if ('verdict' in tried) {
      // The call's own time (a cold start and any wait inside included), or the replay's where it says more.
      // Counted as best it can be (HOR-7725): a D1 that fails here threw the verdict away, and every try played the job
      // again on Containers, each paid for.
      if (list[i] === 'containers') {
        await countContainers(env, now, { seconds: Math.max((Date.now() - began) / 1000, (tried.verdict.seconds ?? 0) + (tried.verdict.bootSeconds ?? 0)) }).catch((error: unknown) =>
          console.error(`[replays] Containers' seconds uncounted: ${error instanceof Error ? error.message : String(error)}`),
        );
      }
      return on({ ...tried.verdict, place: list[i], ...(passed.length && { passed }) });
    }
    passed.push(`${list[i]} ${tried.passed}`);
  }
  if (passed.includes('containers spent')) {
    await countContainers(env, now, 'held');
    console.log(JSON.stringify({ replay: job.id, waits: passed }));
    return 'wait';
  }
  // Every place passed it and none was Containers' spent day: the PC came after the box, off or full (HOR-8299). The box
  // is asked again as the last place, so it takes the job (or is down, an outage's error), as with 'url' alone; one past
  // its cap (HOR-8946) passes it as full, and the job waits in D1. Where the box was the last place, it was asked so.
  // On our box it takes it by collect (HOR-8977): its verdict asked for as the loop's is. Before, the `{ taken }` was
  // logged as "waits" and the job parked while the box kept a copy nobody asked for (20,804 dropped in 24 h, 2 Dec).
  if (list.includes('url') && list[list.length - 1] !== 'url') {
    const tried = await at('url', env, job, false, { served, key }, now);
    if ('taken' in tried) return { taken: { ...tried.taken, passed } };
    if ('verdict' in tried) return on({ ...tried.verdict, place: 'url', passed });
  }
  if (!passed.length) return null;
  console.log(JSON.stringify({ replay: job.id, waits: passed }));
  return 'wait';
}

/**
 * What became of a message (HOR-8473): done (acked; `judged` where its verdict was judged, not an error's; `freed` where
 * a place played it, so a slot is free for the next), tried again in `retry` s (the same message: the account object
 * unreached, a throw), a collect's next ask in `wait` s (`next`), or parked in D1 till `park` s from now (0: whenever a
 * place has room for it), its message done and nothing sent again (`room`: a place may have room now, so a pull looks).
 */
export type Outcome =
  | { done: true; judged?: true; freed?: true }
  | { retry: number }
  | { wait: number; next: ReplayMessage }
  | { park: number; room?: true; long?: true; freed?: true };

/** A collect message's job asked to play again (HOR-8168): the plain message, which hands it to a place anew. */
const plain = ({ collect: _collect, ...message }: ReplayMessage): ReplayMessage => message;

/**
 * Whether a long job at `priority` plays in the box's spare room alone (HOR-8399): below a place's, above the
 * background's (the background's long jobs were spare already, HOR-7772's round 3).
 */
const spareLong = (priority: number) => priority >= REASONS.sample && priority < REASONS.place;

/**
 * Whether a job below a place's priority has room to play now (HOR-8473): the box's spare room (a slot idle, nothing
 * waiting) or the owner's PC's, or, for a job the samples' priority or above, Containers within its share of the day. A
 * long one the box's alone (HOR-8399). The background never Containers (HOR-7772).
 */
async function roomBelowPlace(env: Env, priority: number, long: boolean, now: number): Promise<boolean> {
  const list = places(env);
  if (list.includes('url') && spareFor(await health(boxCall(env)), priority)) return true;
  if (long) return false;
  if (await pcHasRoom(env)) return true;
  return priority >= REASONS.sample && list.includes('containers') && !(await containersSpent(env, now, priority));
}

/**
 * How long after it stops asking for a job the box holds unstarted the Worker asks once more (HOR-9102): past the box's
 * REPLAY_UNASKED_MS (30 minutes unset, live's; the Worker's COLLECT_LOST_MS), when a job by collect waiting unasked is
 * dropped unplayed, with five minutes for the box's once-a-minute look and the queue's delay. Only a box that no longer
 * holds it then (404) lets it go to players; one that started it meanwhile plays it, its verdict collected.
 */
export const LET_GO_S = 35 * 60;

/** How long this process keeps the jobs marked to go back to players before it reads them again (`markedBack`). */
export const BACK_READ_MS = 60_000;
const backMarks = new WeakMap<object, { at: number; jobs: Set<string> }>();

/**
 * Whether a job the box took is marked to go back to players' apps (HOR-9128, migration 0043's `replay_waiting.back`):
 * the jobs left to the box for a lost lease or no partner, and the top 10 places' a box pull took with no player asked.
 * Every collect asks, once a minute a job, so the marks are read once in BACK_READ_MS a process, by their own index
 * (a few thousand at most, none once the repair is through). A database ahead of the migration has none.
 */
async function markedBack(env: Env, job: string, now: number): Promise<boolean> {
  const db = d1Of(env.DB);
  let marks = backMarks.get(db);
  if (!marks || now - marks.at >= BACK_READ_MS || now < marks.at) {
    const jobs = new Set<string>();
    try {
      const { results } = await env.DB.prepare('SELECT job FROM replay_waiting WHERE back = 1').all<{ job: string }>();
      for (const r of results) jobs.add(r.job);
    } catch (error) {
      if (!/no such column/i.test(error instanceof Error ? error.message : String(error))) throw error;
    }
    marks = { at: now, jobs };
    backMarks.set(db, marks);
  }
  return marks.jobs.has(job);
}

/** A mark cleared in D1 forgotten here too, so the next collect never reads it as standing. */
function forgetBack(env: Env, job: string) {
  backMarks.get(d1Of(env.DB))?.jobs.delete(job);
}

/** How long a top 10 place's job waits for players' apps before the box may take it (HOR-9102), in seconds: 0 with the dials off. */
async function topWaitSeconds(env: Env, now: number): Promise<number> {
  const dials = await replayDials(env, now);
  return dials.playerReplays > 0 && dials.playerTopPlaces > 0 ? dials.playerTopWait * 60 : 0;
}

/**
 * Whether a job is players' apps' first (HOR-9102, the owner's 4 Dec): with `player-top-places` and `player-top-wait`
 * on, a Terror board's or The Siege's top 10 place's work (PLAYER_TOP_BAND, which players may take: replayRules.ts
 * playersMay) that a lease could be handed: a run's job of known build (never a Hardcore tail), within what players take
 * (PLAYER_TICKS_MOST), never one a pull sent (its wait over, or players handed it back), nor one players had and left to
 * the box (any row of it in `player_jobs` but `again`, offered to them again). How long it waits for them, in seconds; 0:
 * the box's as it comes, as before. A craft, the ladder's top 10, a tail and every job below the band never.
 */
export async function forPlayersFirst(env: Env, message: ReplayMessage, now: number): Promise<number> {
  const priority = message.priority ?? 0;
  if (message.pulled || priority < PLAYER_TOP_BAND[0] || priority >= PLAYER_TOP_BAND[1]) return 0;
  if (!message.build || message.job.endsWith(':tail') || (message.ticks ?? 0) > PLAYER_TICKS_MOST) return 0;
  const wait = await topWaitSeconds(env, now);
  if (!wait) return 0;
  const had = await env.DB.prepare("SELECT 1 AS had FROM player_jobs WHERE job = ?1 AND state != 'again'").bind(message.job).first();
  return had ? 0 : wait;
}

/**
 * How long the consumer waits on a job's account object for the job, and for its verdict to be judged (23 Nov, live:
 * a few objects busy for minutes with hides, shows and junk-loot held all 40 consumers in their lines, and the box sat
 * idle with 370 places waiting). Past it the job is parked ASK_JOB_PARK_S, or its verdict told again in a minute.
 */
export const ASK_JOB_MS = 25_000;
export const ASK_JOB_PARK_S = 120;
export const ASK_VERDICT_MS = 60_000;

/**
 * One message: the job from its account object, played, and the verdict back (HOR-8473: a job that can't play now parks
 * in D1 and a pull sends it when a place has room, rather than its message going round the queue again).
 */
export async function replayOne(env: Env, message: ReplayMessage, now: () => number = Date.now): Promise<Outcome> {
  // A message sent again since (a pull's, the object's), or one for a job parked since, plays nothing: the latest does.
  if (await superseded(env, message)) return { done: true };
  // A long job the box took (HOR-8168): its verdict asked for, never stepping aside (it plays already, and asking costs
  // the box a lookup), judged once it's played. Its message comes back every minute while it plays: one a job a place
  // holds, so the queue's collects stay as few as the places' slots.
  if (message.collect) {
    const got = await collect(env, message, now());
    // One let go (HOR-9102) that the box dropped unplayed: on the players' shelf, the box's pull after the wait. One
    // marked to go back (HOR-9128): its row the players' again first (playerReplays.ts backToPlayers).
    if (got === 'gone') {
      if (await markedBack(env, message.job, now())) {
        await backToPlayers(env, message.job, now());
        forgetBack(env, message.job);
      }
      const wait = await topWaitSeconds(env, now());
      return wait ? { park: wait } : { park: 0, room: true };
    }
    const { letGo: _letGo, ...asking } = message.collect;
    // One the box took and hasn't started, players' first now (HOR-9102) or marked to go back to them (HOR-9128, with
    // the same dials on): let go, asked once more past the box's drop.
    if (got === 'waiting' && !message.collect.letGo && !message.collect.place && !message.collect.spare && ((await forPlayersFirst(env, message, now())) || ((await markedBack(env, message.job, now())) && (await topWaitSeconds(env, now()))))) {
      return { wait: LET_GO_S, next: { ...message, collect: { ...asking, heard: now(), letGo: now() } } };
    }
    // One marked to go back that the box started, or still holds past its drop: the box's for good, its mark cleared.
    if (message.collect.letGo && (await markedBack(env, message.job, now()))) {
      await env.DB.prepare('UPDATE replay_waiting SET back = NULL WHERE job = ?1').bind(message.job).run();
      forgetBack(env, message.job);
    }
    // Still the box's (one let go too, where the box started it meanwhile or never drops a job unasked): its verdict
    // asked for every minute, as ever.
    if (got === 'playing' || got === 'waiting') return { wait: COLLECT_EVERY_S, next: { ...message, collect: { ...asking, heard: now() } } };
    if (got === 'unheard') return { wait: COLLECT_EVERY_S, next: message };
    // A background job the box stopped for another: parked, its slot the other's.
    if (got === 'wait') return { park: 0 };
    return tell(env, message, message.job, got, now);
  }
  const priority = message.priority ?? 0;
  const below = priority < REASONS.place;
  // A top 10 place's work players may take (HOR-9102): its first message parks it for their leases, the box's pull taking
  // it only past the wait (`ready` then: a lease reads any job parked, the pull one whose `ready` has come).
  if (!below) {
    const wait = await forPlayersFirst(env, message, now());
    if (wait) return { park: wait };
  }
  // Below a place, D1's order (HOR-8473): a job's first message parks it, and a pull sends the highest ready where a
  // place has room. A place and a tail play as they come.
  if (below && !message.pulled) return { park: 0, room: true, ...(message.long && { long: true as const }) };
  // Below a place, it steps aside while placing work waits (HOR-7856): parked half a minute, so a place just sent meets
  // the free slot first. A place taken to play no longer waits (HOR-7983). One that isn't long may still play in the
  // owner's PC's spare room, a slot idle with nothing waiting, on the PC alone (the background since 21 Nov, when the PC
  // sat idle while the box was full; any job below a place since 22 Nov, when long places, the box's alone, always
  // waited and every such job stepped aside while the PC sat idle): a place waits there for nothing. A long one steps aside.
  let pcOnly = false;
  if (below && (await placingWaits(env, now()))) {
    if (message.long || !(await pcHasRoom(env))) return { park: YIELD_SECONDS };
    pcOnly = true;
  }
  // A place steps aside for a locked Hardcore hero's tail (HOR-8399): the tail meets a free slot first, on the owner's PC
  // and on a box from before `firstJobs` as on the box.
  if (!below && priority < REASONS.tail && (await tailWaits(env, now()))) return { park: YIELD_SECONDS };
  // Below a place, spare room alone (HOR-8473; the background since HOR-7772, a long job since HOR-8399): with none it
  // parks unbuilt, its log unread, for the next pull.
  if (below && !pcOnly) {
    if (!places(env).length) return { park: 0 };
    if (!(await roomBelowPlace(env, priority, !!message.long, now()))) return { park: 0, ...(message.long && { long: true as const }) };
  }
  await noteTaken(env, message.job, now(), !below);
  const who = { account: { id: message.account, created: message.created }, mode: message.mode };
  // Where Containers is the only place and its day is spent, the job waits before it's built (HOR-7484): building it
  // reads the run's whole log from R2.
  const list = places(env);
  if (list.length && list.every((p) => p === 'containers') && (await containersSpent(env, now(), priority))) {
    if (priority >= REASONS.sample) await countContainers(env, now(), 'held');
    return { park: waitSeconds(priority) ?? 0 };
  }
  // An object busy past ASK_JOB_MS (its line long, 23 Nov): the job parked a while, this consumer's slot the next job's.
  const asked = await askAccountWithin(env, { op: 'replayJob', job: message.job, ...who, now: now() }, ASK_JOB_MS);
  if (!asked) {
    console.warn(`[replays] ${message.job}: its account object didn't hand the job over in ${ASK_JOB_MS / 1000} s: parked ${ASK_JOB_PARK_S} s`);
    return { park: ASK_JOB_PARK_S };
  }
  if (!asked.ok) return { retry: 60 };
  const { job, tries, moved } = (await asked.json()) as { job: ReplayJob | null; tries?: number; moved?: boolean };
  if (!job) {
    // Sent again as an audit (HOR-8399): its new message and its note in D1 stand. The room it was sent for is free, as
    // a verdict's: the pull looks again (a hidden account's backlog dropped job by job never waits on the cron).
    if (!moved) await forgetJob(env, message.job);
    return { done: true, freed: true };
  }
  const played = await play(env, job, now(), priority, tries ?? 0, pcOnly);
  // Replays off here: parked till a place is set.
  if (played === null) return { park: 0 };
  // A long job below a place the box had no spare room for (HOR-8399): parked, marked so a pull for the PC's room alone
  // never sends it, and its next turn reads the box's room before it's built.
  if (played === 'wait' && longJob(job) && spareLong(priority)) return { park: 0, long: true };
  // A place no place took (the box and the PC full, Containers spent): parked a minute, then pulled while a place has room.
  if (played === 'wait') return { park: waitSeconds(priority) ?? 0 };
  // A long job the box took (HOR-8168), or any the owner's PC took (HOR-8299): its verdict asked for in a minute, and
  // every minute till it's played.
  if ('taken' in played) {
    console.log(JSON.stringify({ replay: job.id, place: played.taken.place ?? 'url', taken: 'by collect', timeout: job.timeout }));
    return { wait: COLLECT_EVERY_S, next: { ...message, collect: played.taken } };
  }
  return tell(env, message, job.id, played, now);
}

/**
 * A job's verdict told to its account object and judged (`replayOne`, `collect`): done, or parked till the object says
 * to try again (HOR-8473; a collect's then plays as its plain message, so the job is handed to a place anew rather than
 * its old verdict asked for). Either way a place played it, and its slot is free.
 */
export async function tell(env: Env, message: ReplayMessage, id: string, played: ReplayVerdict, now: () => number): Promise<Outcome> {
  const who = { account: { id: message.account, created: message.created }, mode: message.mode };
  // Another job's verdict (HOR-7484): never judged as this one's; this one's an error, tried again.
  const verdict = played.id === id ? played : { ...failed({ id }, `the service answered job ${String(played.id).slice(0, 80)}'s verdict`), place: played.place };
  // An object busy past ASK_VERDICT_MS: told again in a minute, as an error's answer is. Its calls run in turn, so the
  // verdict still on its way there is applied before the job is asked of it again.
  const told = await askAccountWithin(env, { op: 'replayVerdict', verdict, ...who, now: now() }, ASK_VERDICT_MS);
  if (!told) {
    console.warn(`[replays] ${id}: its verdict unanswered by its account object in ${ASK_VERDICT_MS / 1000} s: told again in 60 s`);
    return { retry: 60 };
  }
  if (!told.ok) {
    // Never silent (HOR-8442): the verdict is told again in a minute.
    console.warn(`[replays] ${id}: its verdict${message.collect ? ' collected' : ''} unapplied, the account object answered ${told.status}: told again in 60 s`);
    return { retry: 60 };
  }
  const { judged, retry } = (await told.json()) as { judged?: string; retry?: number };
  // A job two players' apps agreed on, left for the box's audit (HOR-8447, playerReplays.ts): what the box found of it.
  if (!retry) await auditSettled(env, id, verdict, judged, now()).catch((error: unknown) => console.error(`[replays] ${id}'s audit unread: ${error instanceof Error ? error.message : String(error)}`));
  // A job players left to the box (HOR-9052 phase 0): what the box found of it, kept on its row for the owner's view.
  if (!retry) await boxJudged(env, id, judged, verdict, now()).catch((error: unknown) => console.warn(`[replays] ${id}'s verdict not kept for players: ${error instanceof Error ? error.message : String(error)}`));
  // A line a replay in the Worker's log: where it ran, what it passed, and how it was judged ('unknown': a verdict the
  // object no longer waited for, so nothing changed).
  console.log(JSON.stringify({ replay: id, place: verdict.place, passed: verdict.passed, judged, seconds: verdict.seconds, error: verdict.error, ...(message.collect && { collected: true }) }));
  // A collect that ends in its job played again, said in words too (HOR-8442): the JSON line's fields sit apart from the
  // log's message, and a search of the messages for the job found nothing while the box lost every long job's verdict.
  if (message.collect && retry) console.warn(`[replays] ${id}: collected from ${message.collect.place ?? 'url'} unjudged (${verdict.error ?? judged}): played again in ${retry} s`);
  if (retry) return { park: retry, freed: true };
  await forgetJob(env, message.job);
  return judged && judged !== 'error' ? { done: true, judged: true, freed: true } : { done: true, freed: true };
}

/** A collect's message sent again in `seconds`, noted in D1 as its job's latest, the job taken (a place plays it). */
async function sendAgain(env: Env, message: ReplayMessage, seconds: number, now: number) {
  const again: ReplayMessage = { ...message, sent: now };
  await env.REPLAYS!.send(again, { contentType: 'json', delaySeconds: Math.min(seconds, 43_200) });
  await noteSent(env, again, now);
  // A long job the box plays (HOR-8168) is taken, not waiting: a placing one's collect never has every job below a
  // place step aside for as long as it plays.
  if (again.collect) await noteTaken(env, again.job, now);
}

/**
 * The queue's consumer: highest priority first, each acked, tried again later, parked, or its collect asked again. On the
 * box (SELFHOST, HOR-8536) a batch's messages at once, each as a batch of its own: Miniflare's queue ignores
 * max_concurrency and hands the Worker one batch at a time, and a message for a short job holds its batch till the
 * replay ends (25 Nov, live: the box played one job at a time, 26 s apart, while 64 places waited). Its batches of up to
 * 20 (online/selfhost.wrangler.toml) play as Cloudflare's 20 consumers of one message each do.
 */
export async function consume(batch: MessageBatch<ReplayMessage>, env: Env, now: () => number = Date.now) {
  const messages = [...batch.messages].sort((a, b) => (b.body.priority ?? 0) - (a.body.priority ?? 0));
  if (env.SELFHOST === '1' && messages.length > 1) {
    await Promise.all(messages.map((message) => consumeInTurn([message], env, now)));
    return;
  }
  await consumeInTurn(messages, env, now);
}

/** A batch's messages one after another, then its verdicts' stamp and one pull for every slot they freed. */
async function consumeInTurn(messages: Message<ReplayMessage>[], env: Env, now: () => number) {
  let judged = false;
  let freed = false;
  let room = false;
  for (const message of messages) {
    // A pull put off past its isolate's throttle (`retryPull`): run at its time, as one more look for room.
    if (typeof message.body.pull === 'number') {
      await pullReplays(env, Math.max(now(), message.body.pull)).catch((error: unknown) => console.error(`[replays] the put-off pull failed: ${error instanceof Error ? error.message : String(error)}`));
      message.ack();
      continue;
    }
    try {
      const outcome = await replayOne(env, message.body, now);
      if ('retry' in outcome) message.retry({ delaySeconds: Math.min(outcome.retry, 43_200) });
      else {
        if ('wait' in outcome) await sendAgain(env, outcome.next, outcome.wait, now());
        if ('park' in outcome) {
          const body = message.body.collect ? plain(message.body) : message.body;
          // A job parked that may have room now looks for it; a message for a job judged since parks nothing and asks nothing.
          if ((await park(env, { ...body, ...(outcome.long && { long: true as const }) }, now() + outcome.park * 1000, now())) && outcome.room) room = true;
        }
        if ('judged' in outcome) judged = true;
        if ('freed' in outcome) freed = true;
        message.ack();
      }
    } catch (error) {
      console.error('replay', message.body.job, error);
      message.retry({ delaySeconds: 60 });
    }
  }
  // The replays moving (opsCheck.ts queue-stuck, HOR-7874): stamped once a batch with a verdict judged. Never thrown:
  // the verdicts are kept already.
  if (judged) await noteJudged(env, now()).catch((error: unknown) => console.error(`[replays] the verdict's stamp unwritten: ${error instanceof Error ? error.message : String(error)}`));
  // A slot freed (a verdict, a job dropped unplayed), or a job parked that may have room now: the next highest ready
  // jobs sent (HOR-8473).
  if (freed || room) {
    const pulled = await pullReplays(env, now(), freed).catch((error: unknown) => {
      console.error(`[replays] the pull failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    // A job parked within PULL_GAP_MS of this isolate's last pull, which ran before it parked and never saw it: the pull
    // put off to that window's end, once, rather than left to the next verdict or the five-minute cron.
    if (pulled?.throttled !== undefined) await retryPull(env, pulled.throttled);
  }
}

/** The end of the window a put-off pull is already sent for, by isolate (one a window: a burst of parks shares it). */
const pullRetries = new WeakMap<object, number>();

/**
 * A pull put off to `at` (HOR-8473), sent once per window an isolate as a message of its own on the queue (`pull`), so
 * the consumer never sleeps: at its time it runs as any pull a job's park asks, under the throttle of the isolate that
 * takes it. Throttled there, that isolate pulled since `at` less PULL_GAP_MS, after the park, so it saw the job.
 */
async function retryPull(env: Env, at: number) {
  const db = env.DB as unknown as object;
  if ((pullRetries.get(db) ?? -Infinity) >= at || !env.REPLAYS) return;
  pullRetries.set(db, at);
  await env.REPLAYS.send({ pull: at }, { contentType: 'json', delaySeconds: Math.max(1, Math.ceil(PULL_GAP_MS / 1000)) }).catch((error: unknown) =>
    console.error(`[replays] the put-off pull unsent: ${error instanceof Error ? error.message : String(error)}`),
  );
}

/** The most messages one pull sends in each band (a place's and above, below it). */
export const PULL_MOST = 20;
/** A pull's messages count against the room while untaken this long: past it, one is late or lost, and not counted. */
export const PULL_FLIGHT_MS = 2 * 60_000;
/**
 * A pull no slot freed for (a job parked, a pulled job dropped) runs at most once in this long in an isolate: a burst of
 * jobs parking (the 38,000 messages the Worker before this one left on live's queue, each parking once as it comes)
 * costs no more than a pull in this long. A pull as a verdict frees a slot, and the crons', always runs.
 */
export const PULL_GAP_MS = 2_000;
const lastPull = new WeakMap<object, number>();

/** A service's free room as its /health says it (HOR-8473): its slots idle with nothing waiting, and its room to wait. */
function roomOf(have: Health | null): { spare: number; queue: number } {
  if (!have || have.full) return { spare: 0, queue: 0 };
  // A service from before it said its slots takes as many as are sent, as it did.
  if (!counted(have)) return { spare: PULL_MOST, queue: PULL_MOST };
  const spare = backgroundRoom(have) ? have.workers! - have.running! : 0;
  // A service that lets every job wait (no `queue`) takes as many places as are sent.
  const queue = typeof have.queue === 'number' ? Math.max(0, have.workers! + have.queue - have.running! - have.waiting!) : PULL_MOST;
  return { spare, queue };
}

/**
 * The pull (HOR-8473): the jobs parked in D1 sent in their order, as many as the places have room for. A place's and a
 * tail's (and the jobs a place waits on, at its priority) wherever Containers' day allows, else into the box's room to
 * queue them, any, and the PC's, any but a long one (22 Nov, live: the long ones, the box's alone, took the PC's room
 * too, and the PC sat idle while the short places waited); a job below a place's into spare room alone (a slot idle with
 * nothing waiting), the owner's PC's for a job that isn't long, Containers' within its share. The messages already on
 * their way and untaken count against that room (`inFlight`). Run as a verdict frees a slot (`force`), as a job parks
 * where a place may have room (at most once in PULL_GAP_MS an isolate), and by the five-minute cron and the hourly
 * sweep. How many it sent.
 */
export async function pullReplays(env: Env, now: number, force = false): Promise<{ high: number; low: number; throttled?: number }> {
  const none = { high: 0, low: 0 };
  const list = places(env);
  if (!env.REPLAYS || !list.length) return none;
  const db = env.DB as unknown as object;
  const last = lastPull.get(db);
  // Put off: when it may run again, for the caller to look then (`retryPull`).
  if (!force && last !== undefined && now >= last && now - last < PULL_GAP_MS) return { ...none, throttled: last + PULL_GAP_MS };
  lastPull.set(db, now);
  const [box, pc] = await Promise.all([list.includes('url') ? health(boxCall(env)) : null, list.includes('pc') && env.REPLAY_URL_PC ? health(serviceCall(env, 'pc'), PC_HEALTH_TIMEOUT_MS) : null]);
  const [boxRoom, pcRoom] = [roomOf(box), roomOf(pc)];
  const containers = list.includes('containers') ? Math.max(1, Math.floor(Number(env.REPLAY_CONTAINERS) || 1)) : 0;
  const containersLow = containers && !(await containersSpent(env, now, REASONS.sample)) ? containers : 0;
  // A place always has somewhere to go where its last place takes whatever it's handed (`play`): Containers within its
  // day, or the box answering, asked last when nothing else took it. Else (live's: Containers' day spent) the box's and
  // the PC's room to queue it.
  // The box takes what it's handed only under its cap on the jobs waiting (HOR-8946): at it, its room and the PC's alone,
  // and short of it no more than fits (1 Dec, live: with no cap and no crash, 8,812 places waited on its disk).
  const boxCap = capRoom(box);
  const lastResort = containers ? !(await containersSpent(env, now, REASONS.place)) : list.includes('url') && box !== null && boxCap !== 0;
  const high = !lastResort ? boxRoom.queue + pcRoom.queue : containers || boxCap === null ? PULL_MOST : Math.min(PULL_MOST, boxCap + pcRoom.queue);
  const low = boxRoom.spare + pcRoom.spare + containersLow;
  if (!high && !low) return none;
  const flying = await inFlight(env, now - PULL_FLIGHT_MS);
  // The places' pull. Where the last place takes whatever it's handed, any place, as many as that allows. Else each room
  // for the places it plays (22 Nov, live: 38 long places, the box's alone, took the PC's room too, and the PC sat idle
  // while the short places waited): the box's any, a long one too; the PC's any but a long one; each highest then
  // oldest. The places on their way count where they'd play: a long one on the box, any other on the box while it has
  // room (`play` asks it first), the rest on the PC.
  const messages = await pullable(env, now, REASONS.place, Number.MAX_SAFE_INTEGER, Math.min(PULL_MOST, (lastResort ? high : boxRoom.queue) - flying.high));
  let pcSpare = pcRoom.spare;
  if (!lastResort) {
    const onPc = Math.max(0, flying.high - flying.long - Math.max(0, boxRoom.queue - flying.long));
    const toPc = await pullable(env, now, REASONS.place, Number.MAX_SAFE_INTEGER, Math.min(PULL_MOST - messages.length, pcRoom.queue - onPc), false);
    messages.push(...toPc);
    // The places the PC is sent take its idle slots first: a job below a place has what's left.
    pcSpare = Math.max(0, pcSpare - onPc - toPc.length);
  }
  // Below a place, each room for the jobs it takes, the messages on their way spoken for first: the box's spare room any
  // (a long one's alone, HOR-8399), the PC's any but a long one, Containers' none of the background's (HOR-7772).
  let left = Math.min(PULL_MOST, low - flying.low);
  for (const [room, least, long] of [
    [boxRoom.spare, Number.MIN_SAFE_INTEGER, true],
    [pcSpare, Number.MIN_SAFE_INTEGER, false],
    [containersLow, REASONS.sample, false],
  ] as const) {
    const pulled = await pullable(env, now, least, REASONS.place, Math.min(room, left), long);
    messages.push(...pulled);
    left -= pulled.length;
  }
  let sent = 0;
  for (const message of messages) {
    try {
      await env.REPLAYS.send(message, { contentType: 'json' });
      sent++;
    } catch (error) {
      await unpull(env, message.job, now);
      console.warn(`[replays] ${message.job} pulled but unsent, back on the shelf: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const counts = { high: messages.filter((m) => m.priority >= REASONS.place).length, low: messages.filter((m) => m.priority < REASONS.place).length };
  if (sent) console.log(JSON.stringify({ pull: 'replays', ...counts, room: { high, low }, flying }));
  return counts;
}

/** When this process's first event came (noteBoot): on our box, every message on its queue before it is gone. */
let bootedAt: number | null = null;
/** The databases whose lost messages this process has shelved since it started (shelveLostAtBoot). */
const shelvedAtBoot = new WeakSet<object>();

/** This process's first event (index.ts, each handler): the first call's time stands. */
export function noteBoot(now: number) {
  bootedAt ??= now;
}

/**
 * On our box (SELFHOST, HOR-8536), once a process: every job whose message went before the process started and that
 * isn't parked is lost, Miniflare's queue holding its messages in memory alone, so parked ready now for the pull
 * (shelveLost), not left for the hourly sweep's STALE_MS (25 Nov, live: 71 jobs, 63 of them places, lost in the 13:08
 * restart, would have waited till about 15:17 UTC). A message that did survive plays nothing: the pull's is the latest
 * (`superseded`). How many it shelved, null where it doesn't run.
 */
export async function shelveLostAtBoot(env: Env, now: number, boot: number | null = bootedAt): Promise<number | null> {
  const db = d1Of(env.DB) as unknown as object;
  if (env.SELFHOST !== '1' || boot === null || !env.REPLAYS || shelvedAtBoot.has(db)) return null;
  const lost = await shelveLost(env, boot, SWEEP_MOST, now);
  shelvedAtBoot.add(db);
  console.log(JSON.stringify({ shelved: 'replays', lost, before: new Date(boot).toISOString() }));
  return lost;
}

/** What a look's statements held D1 for (HOR-8778): the longest one, ms, and how many it sent. */
interface Held {
  slowest: number;
  statements: number;
}

/**
 * `env` with each statement on its D1 timed into `held` (HOR-8778), as the hourly sweep's looks read it: their longest
 * statement is how long shard 0's other calls waited at once (29 Nov, live: 0.3 s a statement, 2.5 minutes each hour).
 */
function timedLook(env: Env, held: Held, clock: () => number): Env {
  const timed = (real: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(real, {
      get(target, key) {
        if (key === 'bind') return (...values: unknown[]) => timed(target.bind(...values));
        if (key === 'first' || key === 'all' || key === 'run' || key === 'raw') {
          return async (...args: unknown[]) => {
            const began = clock();
            try {
              return await (target[key] as (...a: unknown[]) => Promise<unknown>).apply(target, args);
            } finally {
              held.slowest = Math.max(held.slowest, clock() - began);
              held.statements++;
            }
          };
        }
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  const DB = new Proxy(env.DB, {
    get(target, key) {
      if (key === 'prepare') return (query: string) => timed(target.prepare(query));
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return new Proxy(env, { get: (target, key) => (key === 'DB' ? DB : Reflect.get(target, key)) });
}

/**
 * A job whose message last went this long ago, and that isn't parked, is taken as lost: a message's own retries are used
 * up within the hour or so they take, and a collect goes again every minute.
 */
export const STALE_MS = 3 * 3600_000;
/**
 * The sweep's most messages sent again, and unchecked clears looked at again, an hour: about what the VPS's two slots
 * and Containers' share can take, so a backlog drains highest first without churning.
 */
export const SWEEP_MOST = 500;
/**
 * What the sweep's looks along the boards wait between two of their slices (HOR-8468, boards.ts Slices): D1 answers one
 * query at a time, so the players' calls queued behind a slice go first, and the look's statements never come back to
 * back for long.
 */
export const SLICE_PAUSE_MS = 500;

/**
 * The hourly cron's (index.ts scheduled): every job waiting whose message is lost parked for the pull, highest first
 * (HOR-8473; sent again on the queue before), the places 11 to 100 that waited their most lifted (HOR-8305), and the
 * unchecked clears and runs of The Siege (HOR-8155) that would place now asked of their objects, which queue them as
 * placing (replays.ts placeLater). Then a pull. Logged each hour with each part's time (HOR-8468), what it reached where
 * a part threw, and each look's longest statement and how many it sent (`slowest`, `statements`, HOR-8778): on our own
 * box D1 runs in shard 0's process, and a statement holds every save, run end and login there till it's done.
 */
export async function sweepReplays(env: Env, now: number, clock: () => number = Date.now): Promise<{ resent: number; placed: number }> {
  if (!env.REPLAYS) return { resent: 0, placed: 0 };
  const began = clock();
  const ms: Record<string, number> = {};
  const headline: Held = { slowest: 0, statements: 0 };
  const unchecked: Held = { slowest: 0, statements: 0 };
  let at = began;
  const lap = (part: string) => {
    const t = clock();
    ms[part] = t - at;
    at = t;
  };
  let resent = 0;
  let placed = 0;
  try {
    resent = await shelveLost(env, now - STALE_MS, SWEEP_MOST, now);
    lap('shelve');
    // A row on its board before its replay that is a headline place now (HOR-8399, the `headline` dial): replayed whole.
    // Each look a slice a statement, a pause between (HOR-8468: each read every row of the boards in one, and D1 refused
    // the players' calls for a minute after them).
    const slices = { pause: () => new Promise<void>((resolve) => setTimeout(resolve, SLICE_PAUSE_MS)) };
    // At the reach a place waits for its replay as its run ends (`headline-places`, the owner's 29 Nov: top 25).
    const dials = await replayDials(env, now);
    const promoted = dials.headline ? await headlineAccepted(timedLook(env, headline, clock), SWEEP_MOST, slices, dials.headlinePlaces) : [];
    lap('headline');
    const placing = await placingUnchecked(timedLook(env, unchecked, clock), SWEEP_MOST, slices);
    lap('placing');
    for (const run of [...placing, ...promoted]) {
      // Within its share of the hour's run (21 Nov: the sweep ran past the cron's 15 minutes and was ended mid-way).
      if (clock() - began > SWEEP_REPLAYS_MS) break;
      const answer = await askAccountWithin(env, { op: 'placeLater', run: run.id, mode: run.mode, account: { id: run.account, created: run.created }, now }, SWEEP_ASK_MS);
      if (answer?.ok && ((await answer.json()) as { queued?: boolean }).queued) placed++;
    }
    lap('asks');
    await pullReplays(env, now, true);
    lap('pull');
  } finally {
    const slowest = { headline: headline.slowest, placing: unchecked.slowest };
    const statements = { headline: headline.statements, placing: unchecked.statements };
    console.log(JSON.stringify({ sweep: 'replays', resent, placed, ms, slowest, statements }));
  }
  return { resent, placed };
}

/**
 * The most of the hourly cron's 15 minutes of wall time the sweeps' asks of the account objects may take (21 Nov, launch
 * day: 500 places' objects asked one after another, each busy with its players, took past them at 16:17 UTC, the cron
 * was ended mid-way and the checking sweep's cursor never moved, so it asked the same 500 again the next hour and the
 * steps after it never ran). Past it, each stops where it is and the next hour goes on from there.
 */
export const SWEEP_REPLAYS_MS = 3 * 60_000;
/**
 * The most a sweep waits on one account object (23 Nov, live: one object busy for minutes ate the hourly's 15). Past it
 * that object is passed by for this hour, as one that answered an error is.
 */
export const SWEEP_ASK_MS = 20_000;
export const SWEEP_CHECKING_MS = 6 * 60_000;
/** The checking sweep's cursor is written every this many places, so a cron ended mid-way keeps what it did. */
const CURSOR_EVERY = 25;

/** How long a place stands "being checked" before the hourly sweep asks its object again (HOR-7858). */
export const RECHECK_AFTER_MS = 30 * 60_000;
/** Where the sweep left off among them (D1's `settings`), so the same stuck places never crowd out the rest. */
const RECHECK_CURSOR = 'sweep.checking-after';

/**
 * The hourly cron's safety net (HOR-7858; the owner, 13 Nov: "this for a single player, imagine having the order of
 * thousands"): the places D1's boards show "being checked" RECHECK_AFTER_MS after they ended, each asked of its account
 * object, which settles it where its chain is whole and writes its row again (replays.ts recheck). SWEEP_MOST an hour,
 * taken in turn from where the last sweep left off (by end), so places that wait on their chain for good never keep
 * the others from being looked at. On 13 Nov a player's 11 places stood "being checked" with their chains whole till a
 * moderator settled each.
 */
export async function sweepChecking(env: Env, now: number, clock: () => number = Date.now): Promise<{ looked: number; proven: number }> {
  const began = clock();
  const after = (await env.DB.prepare('SELECT value FROM settings WHERE key = ?1').bind(RECHECK_CURSOR).first<{ value: number }>())?.value ?? 0;
  type Row = { id: string; account: string; mode: Mode; ended: number; created: number };
  const pick = (where: string, most: number) =>
    env.DB.prepare(`SELECT b.id, b.account, b.mode, b.ended, a.created FROM board_runs b JOIN accounts a ON a.id = b.account WHERE b.proof = 'checking' AND b.ended <= ?1 AND ${where} ORDER BY b.ended, b.id LIMIT ?3`)
      .bind(now - RECHECK_AFTER_MS, after, most)
      .all<Row>();
  const rows = (await pick('b.ended > ?2', SWEEP_MOST)).results;
  // Past the last one, round again from the oldest.
  if (rows.length < SWEEP_MOST && after > 0) rows.push(...(await pick('b.ended <= ?2', SWEEP_MOST - rows.length)).results);
  let proven = 0;
  let looked = 0;
  const cursor = (at: number) => env.DB.prepare('INSERT INTO settings (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(RECHECK_CURSOR, at, now).run();
  for (const row of rows) {
    // Within its share of the hour's run, the cursor where it stopped (SWEEP_CHECKING_MS).
    if (clock() - began > SWEEP_CHECKING_MS) break;
    const answer = await askAccountWithin(env, { op: 'recheck', run: row.id, mode: row.mode, account: { id: row.account, created: row.created }, now }, SWEEP_ASK_MS);
    if (answer?.ok && ((await answer.json()) as { proven?: boolean }).proven) proven++;
    looked++;
    if (looked % CURSOR_EVERY === 0) await cursor(row.ended);
  }
  // Where it stopped: the last place it asked (none asked, where it was), or past them all.
  await cursor(looked ? rows[looked - 1].ended : rows.length ? after : 0);
  if (looked) console.log(JSON.stringify({ sweep: 'checking', looked, proven, of: rows.length }));
  return { looked, proven };
}

/** The refused runs the hourly sweep asks again by itself, at most, an hour and a day (HOR-7979): inside the Containers ceiling. */
export const RECHECK_REFUSED_MOST = 50;
export const RECHECK_REFUSED_A_DAY = 200;
/** How far back it looks for refusals: a run's logs are kept 90 days unproven (replays.ts LOGS_KEPT_MS). */
const REFUSED_LOOK_MS = 90 * 24 * 3600_000;
/** Where the sweep left off among the refusals, and the day its daily round last ran (D1's `settings`). */
const REFUSED_CURSOR = 'sweep.refused-after';
const REFUSED_DAY = 'sweep.refused-day';

/**
 * The hourly cron's self-healing (HOR-7979; the owner, 15 Nov: "some kind of system with self healing that doesn't
 * require me sending you mail screenshots to fix"): every run the replays refused (D1's moderation log, `refused`, the
 * last 90 days) asked of its account object, which asks it again, as a moderator's `replay-run` does and behind every
 * player's place, where the simulation it was refused on has been put again since (a fix put on staging), and, the
 * day's first sweep (`daily`), a refusal from before the verdicts said their simulation where a later run waits behind
 * it (replays.ts recheckRefused). Each run once a simulation version; refused again, it stays refused and its chain held.
 * SWEEP_MOST asked an hour from where the last left off, RECHECK_REFUSED_MOST asked again an hour and
 * RECHECK_REFUSED_A_DAY a day, each logged in the moderation log by the actor `system` as `replay-run`, with why.
 * On 14-15 Nov 60 clears of five players stood "being checked" eight hours behind refusals a replay bug made, till the
 * fix was put and each run was replayed by hand.
 */
export async function sweepRefused(env: Env, now: number): Promise<{ looked: number; asked: number }> {
  const setting = async (key: string) => (await env.DB.prepare('SELECT value FROM settings WHERE key = ?1').bind(key).first<{ value: number }>())?.value ?? 0;
  const set = (key: string, value: number) =>
    env.DB.prepare('INSERT INTO settings (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(key, value, now).run();
  const dayStart = Math.floor(now / 86_400_000) * 86_400_000;
  const today = (await env.DB.prepare("SELECT COUNT(*) AS n FROM moderation WHERE actor = 'system' AND action = 'replay-run' AND at >= ?1").bind(dayStart).first<{ n: number }>())?.n ?? 0;
  let left = Math.min(RECHECK_REFUSED_MOST, RECHECK_REFUSED_A_DAY - today);
  if (left <= 0) return { looked: 0, asked: 0 };
  const daily = (await setting(REFUSED_DAY)) < dayStart;
  const after = await setting(REFUSED_CURSOR);
  type Row = { run: string; account: string; mode: Mode; created: number; at: number };
  const pick = (where: string, most: number) =>
    env.DB.prepare(
      `SELECT m.run, m.account, m.mode, a.created, MIN(m.at) AS at FROM moderation m JOIN accounts a ON a.id = m.account WHERE m.actor = 'replays' AND m.action = 'refused' AND m.run IS NOT NULL AND m.at >= ?1 GROUP BY m.run HAVING ${where} ORDER BY at, m.run LIMIT ?3`,
    )
      .bind(now - REFUSED_LOOK_MS, after, most)
      .all<Row>();
  const rows = (await pick('MIN(m.at) > ?2', SWEEP_MOST)).results;
  if (rows.length < SWEEP_MOST && after > 0) rows.push(...(await pick('MIN(m.at) <= ?2', SWEEP_MOST - rows.length)).results);
  let looked = 0;
  let asked = 0;
  for (const row of rows) {
    if (left <= 0) break;
    looked++;
    const answer = await askAccountWithin(env, { op: 'recheckRefused', run: row.run, daily, mode: row.mode, account: { id: row.account, created: row.created }, now }, SWEEP_ASK_MS);
    const body = answer?.ok ? ((await answer.json()) as { queued?: boolean; why?: string }) : null;
    if (!body?.queued) continue;
    await env.DB.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, 'system', 'replay-run', ?2, ?3, ?4, ?5)")
      .bind(now, row.account, row.mode, row.run, `asked again by itself (HOR-7979): ${body.why ?? ''}`.slice(0, 500))
      .run();
    asked++;
    left--;
  }
  await set(REFUSED_CURSOR, rows.slice(0, looked).at(-1)?.at ?? 0);
  if (daily) await set(REFUSED_DAY, dayStart);
  if (looked) console.log(JSON.stringify({ sweep: 'refused', looked, asked, daily }));
  return { looked, asked };
}

/**
 * The objects the hourly cron asks to sweep their old logs, an hour at most (HOR-7469): those whose oldest refused or
 * unproven logs came due and that weren't used since (an object sweeps its own as its runs end, replays.ts sweepLogs).
 * Each comes due at most once a day, or each hour while a backlog past replays.ts EXPIRE_MOST is left (HOR-9552), so a
 * backlog drains in due order; the logs it waits on are deleted late, never early.
 */
export const LOG_SWEEP_MOST = 500;

/** The hourly cron's (index.ts hourly): the account objects whose old logs are due, oldest first, asked to sweep them. */
export async function sweepOldLogs(env: Env, now: number): Promise<{ asked: number; swept: number }> {
  if (!env.RUNS) return { asked: 0, swept: 0 };
  const { results } = await env.DB.prepare(
    'SELECT s.account, s.mode, a.created FROM log_sweeps s JOIN accounts a ON a.id = s.account WHERE s.due <= ?1 ORDER BY s.due LIMIT ?2',
  )
    .bind(now, LOG_SWEEP_MOST)
    .all<{ account: string; mode: Mode; created: number }>();
  let swept = 0;
  for (const row of results) {
    const answer = await askAccountWithin(env, { op: 'sweepLogs', mode: row.mode, account: { id: row.account, created: row.created }, now }, SWEEP_ASK_MS);
    const body = answer?.ok ? ((await answer.json()) as { swept?: number; held?: boolean }) : null;
    swept += body?.swept ?? 0;
    // An object that holds no runs (never played in the mode) has nothing to sweep: its row goes.
    if (body?.held === false) await env.DB.prepare('DELETE FROM log_sweeps WHERE account = ?1 AND mode = ?2').bind(row.account, row.mode).run();
  }
  if (results.length) console.log(JSON.stringify({ sweep: 'logs', asked: results.length, swept }));
  return { asked: results.length, swept };
}
