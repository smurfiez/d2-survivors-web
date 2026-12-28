// Online play warned, held and opened around an online update, through the admin key's calls (src/moderation.ts
// `/shut`, `/shut-line`, `/update`), each logged in the moderation log as the update's. <env> is staging or live.
// (The deploy's own shut, `shut`/`open`/`again` around deploy/online.sh's Cloudflare deploys, went with that script on
// 19 Dec 2026, HOR-9552: the server runs on our own box, deploy/selfhost.md.)
//
// An online update (HOR-7716; the owner, 11 Nov: one update, one warned and announced interruption, no run lost), what
// tools/selfhost/update-live.sh runs around the box's image swap, for live and (--env staging) the beta:
//   node online/maintenance.ts <env> warn    <state file> [--in <min>] [--for <min>]
//                                             the update's notice: at --in minutes from now (10), online back --for
//                                             minutes after it (15); every player warned at 10, 5 and 1 minutes, and
//                                             no new run in its last 2
//   node online/maintenance.ts <env> wait    <state file>   till the update's time, a line a minute
//   node online/maintenance.ts <env> hold    <state file>   shut for it, once (the owner's line as it is: the game says
//                                                            the update's own words), till `release`
//   node online/maintenance.ts <env> release <state file>   the notice cleared and online open again, once, at the end
//   node online/maintenance.ts <env> extend  <state file>   the notice's `back` moved later where the update has run
//                                                            past it or nearly (EXTEND_WHEN), and the owner's Discord
//                                                            message saying so printed (HOR-7849: gates that overran
//                                                            left players reading a time already gone)
// Shut already by the owner, it's the owner's: no notice, nothing shut or opened. Shut already by an update (a run of
// the update that failed, run again), it's this one's: no new warning or wait, opened at the end, and its notice says a new
// `back` (--for from now), with the owner's message saying so.
//
// The beta update's gates (HOR-7810, first run by the beta's update script, retired 19 Dec 2026; the owner, 12 Nov):
//   node online/maintenance.ts <env> ready  <state file>   before anyone is warned: the server answers every call the
//                                                            update makes (health, the notice, the admin key's shut,
//                                                            update, simulation, log and replays), each read, nothing
//                                                            changed; any that doesn't answer stops the update
//   node online/maintenance.ts <env> verify <state file>   after the open: the notice says open with no update, how
//                                                            many players are online, and no background replay waits
//                                                            PARKED_MINUTES or more (HOR-7849)
// Before the hold (the owner's 17 Nov: "rollback should only be an option if the update breaks the game/new runs"):
//   node online/maintenance.ts <env> baseline <state file>   what's already wrong before the update, kept beside the state
//                                                            (<state file>.baseline): the players-blocked alerts firing and the
//                                                            background replays parked. `verify` and `watch` judge against it:
//                                                            what was there before is a warning line, never a failure; only
//                                                            what's new since fails (an alert not firing then, a background
//                                                            job asked since and parked). A run again while held keeps the first's.
// The Terror boards started over past a tier (online/src/boardReset.ts; the owner's 17 Nov), deploy/beta.sh's gate 5d and
// tools/selfhost/update-live.sh --board-reset-above (live's, held, before the open):
//   node online/maintenance.ts <env> board-reset <state file> <above>   its dry run said, then done (`apply`), its time
//                                                            kept beside the state (<state file>.reset) for the rollback
//   node online/maintenance.ts <env> board-reset-undo <state file>       the reset kept there undone (deploy/rollback-update.sh,
//                                                            before the Worker goes back: the Worker before has no undo);
//                                                            none kept, nothing to undo
// After the open (HOR-7873, the release pipeline's part 3: rollback first):
//   node online/maintenance.ts <env> watch   <state file>   one look at what players meet now: the server's health as
//                                                            this environment, online open with no notice, no players-blocked
//                                                            alert firing (alerts.ts BLOCKING), no background replay parked;
//                                                            deploy/beta.sh's watch asks it every minute for 30 minutes
//   node online/maintenance.ts <env> relapse <state file>   online held again with the update's notice (back in
//                                                            ROLLBACK_FOR), for deploy/rollback-update.sh, and the owner's
//                                                            Discord message that the update is being undone
//   node online/maintenance.ts <env> release <state file> --rolled-back   open again after the rollback, the message saying
//                                                            players are back on the version they had
// The beta's page minimum (HOR-8106; online/src/shut.ts PageMin), so a page left on the build before is told to reload:
//   node online/maintenance.ts <env> page-min <state file> <commit>   the minimum set to <commit> and its time (git's,
//                                                            from this checkout): every beta page built from an older
//                                                            commit refused as an old build is, but for its open run's
//                                                            batches, tail and end. deploy/beta.sh sets it to the
//                                                            commit it published (gate 6), deploy/rollback-update.sh
//                                                            back to the build before's. A server from before HOR-8106
//                                                            keeps none: said, and nothing set.
//   node online/maintenance.ts <env> page-min <state file> clear     none: no beta page refused for its commit
// `warn` prints the message for the owner to post on Discord (English and Korean, in his words, the update's times), and
// `release` the one saying online is back. On live they speak of the desktop app (since the 20 Nov takedown live's players
// play only in it: it updates itself, RESTART TO UPDATE puts the new version in), on staging of the beta's page (RELOAD).
// The moderation log's reasons name the script running the update: D2S_UPDATE_BY (tools/selfhost/update-live.sh,
// deploy/live-release.sh), else maintenance.ts itself (run by hand).
// The admin key is ONLINE_<ENV>_ADMIN_KEY from the environment (.env.deploy); D2S_ONLINE_BASE and
// D2S_MAINTENANCE_WAIT_MS stand in for the server and the waits in its test (online/test/maintenance.test.ts).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

export const SERVERS = { staging: 'https://api-staging.d2survivors.example', live: 'https://api.d2survivors.example' } as const;
/** How long an isolate trusts the switch it read (src/shut.ts NOTICE_MS), and a second more. */
const WAIT_MS = 31_000;
const ACTOR = 'deploy';

type Line = { en: string; ko: string } | null;
/**
 * What the deploy found: open with the owner's line (put back at the end), shut already (left as it is), or no server
 * to ask (`none`: no admin key yet, or no Worker answering, as before an environment's first deploy: nobody plays).
 */

type Update = { at: number; back: number | null } | null;
type Call = (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => Promise<{ shut: boolean; line: Line; update?: Update }>;

/**
 * What an update found (HOR-7716): open (`line` the owner's, `update` the notice it set), shut by an update already
 * (`held`: a run that failed, run again: this one's to open), shut by the owner (left as it is), or no server to ask.
 */
export type UpdateFound = { found: 'open' | 'held'; line: Line; update: NonNullable<Update>; extended?: true } | { found: 'shut' } | { found: 'none'; why: string };
/** How far ahead an update is warned, and how long it says it lasts, by default (minutes). */
export const WARN_IN = 10;
export const UPDATE_FOR = 15;
/** `extend`: the notice's `back` moved when it's this near (or past), to this far from now (HOR-7849). */
export const EXTEND_WHEN = 5 * 60_000;
export const EXTEND_BY = 15 * 60_000;
/** How long the notice says a rollback holds online (deploy/rollback-update.sh, HOR-7873). */
export const ROLLBACK_FOR = 20 * 60_000;
/** How long `verify` lets a background replay wait before it calls it parked (HOR-7849, 13 Nov: 3 hours behind an idle box). */
export const PARKED_MINUTES = 15;

/** What was already wrong before the update (`baseline`): the time, the players-blocked alerts firing, the parked jobs. */
export interface Baseline {
  at: number;
  firing: string[];
  parked: { background: number; oldestMinutes: number | null };
}

/** A state file's baseline, or null where none was taken (an update from before it: judged as before, every finding a FAIL). */
export function readBaseline(file: string): Baseline | null {
  try {
    const read = JSON.parse(readFileSync(`${file}.baseline`, 'utf8')) as Baseline;
    return typeof read.at === 'number' && Array.isArray(read.firing) ? read : null;
  } catch {
    return null;
  }
}

type Waiting = { background?: number; backgroundOldestMinutes?: number | null; backgroundSince?: { since: number; jobs: number; oldestMinutes: number | null } };

/**
 * Background replays parked (one waiting PARKED_MINUTES or more), as `verify` and `watch` judge them: `fail` where one asked
 * since the baseline is parked (the update's: the box isn't taking them), `warn` where only jobs parked before the update
 * are (HOR-8142's parking, already there), `ok` otherwise. With no baseline, any parked job fails, as before.
 */
export function parkedJudged(waiting: Waiting, baseline: Baseline | null): { verdict: 'ok' | 'warn' | 'fail'; line: string } {
  const background = waiting.background ?? 0;
  const oldest = waiting.backgroundOldestMinutes ?? 0;
  const all = `${background} waiting${background ? `, the oldest ${oldest} min` : ''}`;
  const parked = background > 0 && oldest >= PARKED_MINUTES;
  if (!parked) return { verdict: 'ok', line: `no background replay parked (${all})` };
  if (!baseline) return { verdict: 'fail', line: `no background replay parked (${all})` };
  const since = waiting.backgroundSince;
  // A server that can't say what was asked since (one from before the baseline): judged by the baseline's own parking.
  if (!since) return baseline.parked.background > 0 ? { verdict: 'warn', line: `background replays parked, as before the update (${all})` } : { verdict: 'fail', line: `no background replay parked since the update (${all})` };
  if (since.jobs > 0 && (since.oldestMinutes ?? 0) >= PARKED_MINUTES) return { verdict: 'fail', line: `no background replay asked since the update parked (${since.jobs} asked since, the oldest ${since.oldestMinutes} min; ${all})` };
  return { verdict: 'warn', line: `background replays parked from before the update (${all}; ${since.jobs} asked since, none parked)` };
}

/** The players-blocked alerts firing now (alerts.ts BLOCKING, `/v1/admin/alerts`), or null where they weren't read. */
async function blockingFiring(get: Get): Promise<{ status: number; firing: { name: string; line?: string; latestEnded?: number | null }[] | null }> {
  const alerts = await get('/v1/admin/alerts', true).catch((error: Error) => ({ status: 0, body: { error: error.message } as Record<string, any> }));
  const blocking = new Set<string>(Array.isArray(alerts.body?.blocking) ? (alerts.body!.blocking as string[]) : []);
  const findings = Array.isArray(alerts.body?.now) ? (alerts.body!.now as { name: string; firing: boolean; line?: string; latestEnded?: number | null }[]) : null;
  return { status: alerts.status, firing: alerts.status === 200 && findings ? findings.filter((f) => f.firing && blocking.has(f.name)) : null };
}

/** What's already wrong before the update (the module's header): taken before the hold, kept beside the state file. */
export async function takeBaseline(get: Get, now: number): Promise<{ baseline: Baseline; lines: string[] }> {
  const { status, firing } = await blockingFiring(get);
  if (!firing) throw new Error(`the alerts weren't read (/v1/admin/alerts: ${status}): no baseline, so nothing goes up`);
  const replays = await get('/v1/admin/replays', true);
  const waiting = replays.body?.waiting as Waiting | undefined;
  if (replays.status !== 200 || !waiting || typeof waiting.background !== 'number') throw new Error(`the replays' queue wasn't read (/v1/admin/replays: ${replays.status}): no baseline, so nothing goes up`);
  const parked = waiting.background > 0 && (waiting.backgroundOldestMinutes ?? 0) >= PARKED_MINUTES;
  const baseline: Baseline = { at: now, firing: firing.map((f) => f.name), parked: { background: parked ? waiting.background : 0, oldestMinutes: parked ? (waiting.backgroundOldestMinutes ?? null) : null } };
  const lines = [
    firing.length ? `already firing before the update (a warning after it, never a rollback): ${firing.map((f) => `${f.name} (${f.line ?? 'firing'})`).join('; ')}` : 'no players-blocked alert firing before the update',
    parked ? `background replays already parked before the update (a warning after it): ${waiting.background} waiting, the oldest ${waiting.backgroundOldestMinutes} min` : `no background replay parked before the update (${waiting.background} waiting)`,
  ];
  return { baseline, lines };
}
/** How long any admin call is waited for (HOR-7849: a call that never answered hung the update with players held). */
const CALL_MS = 30_000;
/** An update's `back` at most this long after its `at` (the server's UPDATE_MOST_MS is a day). */
const BACK_MOST = 23 * 3_600_000;

function caller(base: string, key: string): Call {
  return async (method, path, body) => {
    const response = await fetch(`${base}/v1/admin${path}`, {
      method,
      headers: { authorization: `Bearer ${key}`, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(CALL_MS),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`);
    const read = JSON.parse(text) as { shut?: unknown; line?: unknown; update?: unknown };
    return { shut: read.shut === true, line: (read.line as Line) ?? null, update: (read.update as Update) ?? null };
  };
}

/** The update's notice set, `inMs` from `now`, back `forMs` after it; unless online play is shut by the owner. */
export async function warnUpdate(call: Call, inMs: number, forMs: number, now: number, reason: string): Promise<UpdateFound> {
  let before: Awaited<ReturnType<Call>>;
  try {
    before = await call('GET', '/shut');
  } catch (error) {
    return { found: 'none', why: error instanceof Error ? error.message : String(error) };
  }
  if (before.shut && before.update) {
    // Held by a run before this one (HOR-7849): its `back` is that run's, often gone by now. Players read a new one, --for
    // from now, and the owner's Discord message says so.
    const update = backFrom(before.update, now + forMs);
    const set = await call('POST', '/update', { actor: ACTOR, reason: `${reason}: run again, held already`, update });
    if (set.update?.back !== update.back) throw new Error('the server did not keep the update');
    return { found: 'held', line: before.line, update, extended: true };
  }
  if (before.shut) return { found: 'shut' };
  const update = { at: now + inMs, back: now + inMs + forMs };
  let set: Awaited<ReturnType<Call>>;
  try {
    set = await call('POST', '/update', { actor: ACTOR, reason, update });
  } catch (error) {
    // A server older than the update's notice (12 Nov: the beta's, before HOR-7716 reached it) has no such call: no
    // warning, and the update goes on. 
    const why = error instanceof Error ? error.message : String(error);
    if (/\b404\b/.test(why)) return { found: 'none', why: `the server has no update notice yet (older than HOR-7716): no warning; the server's deploy shuts and opens online itself` };
    throw error;
  }
  if (set.update?.at !== update.at) throw new Error('the server did not keep the update');
  return { found: 'open', line: before.line, update };
}

/** The update with a new `back`, its `at` kept unless that would put them more than BACK_MOST apart (then now's). */
function backFrom(update: NonNullable<Update>, back: number): NonNullable<Update> {
  const at = Math.min(update.at, back);
  return { at: back - at > BACK_MOST ? back : at, back };
}

/**
 * The update's `back` moved to EXTEND_BY from now where it's within EXTEND_WHEN of now or past (HOR-7849: gates that
 * overran left players told a time already gone). Nothing where online wasn't set for the update by this run or one
 * before it, or `back` is far enough. The update as it is now, and whether it moved.
 */
export async function extendUpdate(call: Call, found: UpdateFound, now: number, reason: string): Promise<{ update: NonNullable<Update> | null; moved: boolean }> {
  if (found.found !== 'open' && found.found !== 'held') return { update: null, moved: false };
  if (found.update.back !== null && found.update.back - now > EXTEND_WHEN) return { update: found.update, moved: false };
  const update = backFrom(found.update, now + EXTEND_BY);
  const set = await call('POST', '/update', { actor: ACTOR, reason, update });
  if (set.update?.back !== update.back) throw new Error('the server did not keep the update');
  return { update, moved: true };
}

/** Shut for the update, once: the owner's line left as it is. Nothing where it's held already, the owner's, or no server. */
export async function holdForUpdate(call: Call, found: UpdateFound, reason: string): Promise<boolean> {
  if (found.found !== 'open') return false;
  const now = await call('POST', '/shut', { actor: ACTOR, reason, shut: true });
  if (!now.shut) throw new Error('the server still says online play is open');
  return true;
}

/** The update's notice cleared and online open again, once, where the update shut it (or found it held). */
export async function releaseAfterUpdate(call: Call, found: UpdateFound, reason: string): Promise<boolean> {
  if (found.found !== 'open' && found.found !== 'held') return false;
  await call('POST', '/update', { actor: ACTOR, reason, update: null });
  const now = await call('POST', '/shut', { actor: ACTOR, reason, shut: false });
  if (now.shut) throw new Error('the server still says online play is shut');
  return true;
}

/** One read the update makes of the server, and what makes its answer right. */
type Read = { path: string; admin: boolean; what: string; right: (body: Record<string, any>) => boolean };
/** Every call the update makes, read before anyone is warned (HOR-7810): the dry run asked none of them. */
export const UPDATE_READS: readonly Read[] = [
  { path: '/health', admin: false, what: 'the server answers its health as staging or live', right: (b) => b.ok === true && (b.environment === 'staging' || b.environment === 'live') },
  { path: '/v1/notice', admin: false, what: "the players' notice (what the camp and the menus ask)", right: (b) => typeof b.shut === 'boolean' && 'update' in b },
  { path: '/v1/admin/shut', admin: true, what: 'the admin key reads the shut switch', right: (b) => typeof b.shut === 'boolean' },
  // A server older than HOR-7716 has no such call (404): it can't warn anyone, so the update can't go as the runbook says.
  { path: '/v1/admin/update', admin: true, what: "the update's notice (the warning players get)", right: (b) => typeof b.shut === 'boolean' },
  { path: '/v1/admin/simulation?build=dev', admin: true, what: 'how it replays the beta (the simulation check)', right: (b) => typeof b.served === 'string' && Array.isArray(b.places) },
  { path: '/v1/admin/log', admin: true, what: 'the moderation log (where the update is logged)', right: (b) => Array.isArray(b.log) },
  { path: '/v1/admin/replays', admin: true, what: "the replays' day (the queue the update's clear waits in)", right: (b) => typeof b === 'object' && b !== null },
];

/** Each of UPDATE_READS asked through `get` (status and body): ok only where every one answered right. */
export async function readyForUpdate(get: (path: string, admin: boolean) => Promise<{ status: number; body: Record<string, any> | null }>): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  let ok = true;
  for (const read of UPDATE_READS) {
    let answer: { status: number; body: Record<string, any> | null };
    try {
      answer = await get(read.path, read.admin);
    } catch (error) {
      answer = { status: 0, body: { error: error instanceof Error ? error.message : String(error) } };
    }
    const right = answer.status === 200 && !!answer.body && read.right(answer.body);
    if (!right) ok = false;
    lines.push(`${right ? 'ok  ' : 'FAIL'} GET ${read.path}: ${read.what}${right ? '' : ` (${answer.status || 'no answer'}${answer.body ? `: ${JSON.stringify(answer.body).slice(0, 160)}` : ''})`}`);
  }
  return { ok, lines };
}

/** HH:MM in UTC and in Korea (UTC+9, no summer time), for the players' message. */
const clockOf = (ms: number) => {
  const utc = new Date(ms).toISOString().slice(11, 16);
  const kst = new Date(ms + 9 * 3_600_000).toISOString().slice(11, 16);
  return { utc, kst };
};

/**
 * The message the owner posts on Discord as the update is warned (HOR-7810): in his own words (first person), English and
 * Korean, the update's times in UTC and Korea's, "your hero" (the player text rule), and nothing of how runs are checked.
 */
export function discordWarning(update: { at: number; back: number | null }, app = false): { en: string; ko: string } {
  const at = clockOf(update.at);
  const back = update.back === null ? null : clockOf(update.back);
  return {
    en: `Online update at ${at.utc} UTC (${at.kst} KST). I'm pausing online play then${back ? ` until about ${back.utc} UTC (${back.kst} KST)` : ' for a few minutes'}. Finish your run or SAVE AND EXIT before then: your hero is kept. No new runs start in the last 2 minutes. ${app ? APP_UPDATE.en : "When it's back, RELOAD the page to play the new version."} I'll post here when it's open.`,
    ko: `온라인 업데이트가 ${at.utc} UTC (한국 시간 ${at.kst})에 시작됩니다. 그때부터${back ? ` ${back.utc} UTC (한국 시간 ${back.kst}) 무렵까지` : ' 몇 분 동안'} 온라인 플레이를 잠시 멈춥니다. 그 전에 런을 끝내거나 SAVE AND EXIT 하세요. 영웅은 그대로 남습니다. 마지막 2분 동안은 새 런을 시작할 수 없습니다. ${app ? APP_UPDATE.ko : '다시 열리면 페이지를 새로고침(RELOAD)해서 새 버전으로 플레이하세요.'} 열리면 여기에 다시 알릴게요.`,
  };
}

/**
 * The message the owner posts when the update runs past the time it said (HOR-7849), or a run of it again finds online
 * held: the new time, in his words, English and Korean, "your hero", nothing of how runs are checked.
 */
export function discordLater(update: { at: number; back: number | null }, app = false): { en: string; ko: string } {
  const back = update.back === null ? null : clockOf(update.back);
  return {
    en: `The online update is taking longer than I said. Online play is back${back ? ` at about ${back.utc} UTC (${back.kst} KST)` : ' as soon as it is ready'}. Your hero is kept. ${app ? APP_UPDATE.en : "When it's back, RELOAD the page to play the new version."} I'll post here when it's open.`,
    ko: `온라인 업데이트가 말씀드린 것보다 오래 걸리고 있습니다. 온라인 플레이는${back ? ` ${back.utc} UTC (한국 시간 ${back.kst}) 무렵에` : ' 준비되는 대로'} 돌아옵니다. 영웅은 그대로 남습니다. ${app ? APP_UPDATE.ko : '다시 열리면 페이지를 새로고침(RELOAD)해서 새 버전으로 플레이하세요.'} 열리면 여기에 다시 알릴게요.`,
  };
}

/**
 * The message the owner posts as an update is undone (HOR-7873: a check failed after online opened, and the update rolls
 * back on its own): in his words, English and Korean, "your hero", nothing of what failed or how runs are checked.
 */
export function discordRollback(update: { back: number | null }): { en: string; ko: string } {
  const back = update.back === null ? null : clockOf(update.back);
  return {
    en: `Something went wrong with the online update, so I'm putting the version you had back. Online play is back${back ? ` at about ${back.utc} UTC (${back.kst} KST)` : ' in a few minutes'}. Your hero is kept. I'll post here when it's open.`,
    ko: `온라인 업데이트에 문제가 생겨서 이전 버전으로 되돌리고 있습니다. 온라인 플레이는${back ? ` ${back.utc} UTC (한국 시간 ${back.kst}) 무렵에` : ' 몇 분 뒤에'} 돌아옵니다. 영웅은 그대로 남습니다. 열리면 여기에 다시 알릴게요.`,
  };
}

/** The message once online is open again after a rollback (HOR-7873): the version players had, no new one. */
export function discordRolledBack(app = false): { en: string; ko: string } {
  if (app)
    return {
      en: 'Online is back, as it was before the update. The update comes another day. Thanks for waiting!',
      ko: '온라인이 업데이트 전 상태로 돌아왔습니다. 업데이트는 다른 날에 진행할게요. 기다려 주셔서 감사합니다!',
    };
  return {
    en: "Online is back, on the version you had before the update. RELOAD the page to play. The update comes another day. Thanks for waiting!",
    ko: '온라인이 업데이트 전 버전으로 돌아왔습니다. 페이지를 새로고침(RELOAD)해서 플레이하세요. 업데이트는 다른 날에 진행할게요. 기다려 주셔서 감사합니다!',
  };
}

/** The message the owner posts once online is open again (HOR-7810). */
export function discordBack(app = false): { en: string; ko: string } {
  if (app)
    return {
      en: `Online is back. ${APP_UPDATE.en} Thanks for waiting!`,
      ko: `온라인이 돌아왔습니다. ${APP_UPDATE.ko} 기다려 주셔서 감사합니다!`,
    };
  return {
    en: 'Online is back, with a new version. RELOAD the page to play it. Thanks for waiting!',
    ko: '온라인이 새 버전으로 돌아왔습니다. 페이지를 새로고침(RELOAD)해서 플레이하세요. 기다려 주셔서 감사합니다!',
  };
}

/**
 * Live's players play in the desktop app alone since the 20 Nov takedown: it downloads a new version by itself and its
 * main menu offers RESTART TO UPDATE (ko.json's "업데이트를 위해 재시작"), so the messages say that, never RELOAD.
 */
export const APP_UPDATE = {
  en: 'The app updates itself: when its main menu offers RESTART TO UPDATE, press it to play the new version.',
  ko: '앱은 스스로 업데이트됩니다. 메인 메뉴에 "업데이트를 위해 재시작"이 보이면 눌러서 새 버전으로 플레이하세요.',
} as const;

/** Whether the update is live's, whose players play in the desktop app: the messages say the app's words. */
let app = false;
/** The script the moderation log's reasons name (D2S_UPDATE_BY: tools/selfhost/update-live.sh, deploy/live-release.sh), maintenance.ts by hand by default. */
const by = () => process.env.D2S_UPDATE_BY || 'online/maintenance.ts';
const printDiscord = (title: string, message: { en: string; ko: string }) =>
  console.log(`\n== ${title} (for the owner to post on Discord${app ? '' : ', #beta'}):\n\n${message.en}\n\n${message.ko}\n`);

/** A local time and UTC, for the deploy's lines. */
const when = (ms: number) => `${new Date(ms).toTimeString().slice(0, 5)} here (${new Date(ms).toISOString().slice(11, 16)} UTC)`;

/** The update's steps (warn, wait, hold, release): HOR-7716. */
async function updateStep(step: string, call: Call, file: string, wait: (ms: number) => Promise<unknown>, args: string[]) {
  const minutes = (name: string, fallback: number) => {
    const at = args.indexOf(name);
    const value = at >= 0 ? Number(args[at + 1]) : fallback;
    if (!Number.isFinite(value) || value < 0 || value > 24 * 60) throw new Error(`${name} is minutes, 0 to a day`);
    return value * 60_000;
  };
  if (step === 'warn') {
    // An emergency override (the beta update's --emergency until 19 Dec 2026, HOR-7810) is logged with the notice, in the moderation log.
    const note = process.env.D2S_UPDATE_NOTE ? `: ${process.env.D2S_UPDATE_NOTE}` : '';
    const found = await warnUpdate(call, minutes('--in', WARN_IN), minutes('--for', UPDATE_FOR), Date.now(), `${by()}: an online update${note}`.slice(0, 500));
    writeFileSync(file, JSON.stringify(found));
    if (found.found === 'shut') return console.log("== online play is shut already (the owner's): no notice; it stays shut and the update opens nothing");
    if (found.found === 'none') return console.log(`== no update notice: no server to ask (${found.why})`);
    if (found.found === 'held') {
      console.log(`== online play is shut for an update already (a run before this one): no new warning; it opens at the end. The notice now says online back about ${found.update.back === null ? '(not said)' : when(found.update.back)}.`);
      return printDiscord('The update runs again: post this now', discordLater(found.update, app));
    }
    console.log(`== update notice set: at ${when(found.update.at)}, online back about ${found.update.back === null ? "(not said)" : when(found.update.back)}. Every player is warned at 10, 5 and 1 minutes; no new run in the last 2.`);
    return printDiscord('The update is warned: post this now', discordWarning(found.update, app));
  }
  if (!existsSync(file)) throw new Error(`no ${file}: the update was never warned`);
  const found = JSON.parse(readFileSync(file, 'utf8')) as UpdateFound;
  if (step === 'wait') {
    if (found.found !== 'open') return;
    // The tests' stand-in waits nothing.
    if (process.env.D2S_MAINTENANCE_WAIT_MS !== undefined) return void (await wait(0));
    for (let left = found.update.at - Date.now(); left > 0; left = found.update.at - Date.now()) {
      console.log(`== the update starts in ${Math.ceil(left / 60_000)} min (${when(found.update.at)})`);
      await new Promise((done) => setTimeout(done, Math.min(left, 60_000)));
    }
    return;
  }
  if (step === 'extend') {
    const { update, moved } = await extendUpdate(call, found, Date.now(), `${by()}: the update runs longer`);
    if (!moved || !update) return;
    writeFileSync(file, JSON.stringify({ ...found, update, extended: true }));
    console.log(`== the update runs past the time players were told: the notice now says online back about ${when(update.back!)}`);
    return printDiscord('The update runs longer: post this now', discordLater(update, app));
  }
  if (step === 'relapse') {
    // Held again to roll back (HOR-7873): only an update's own open or hold, never the owner's shut.
    if (found.found !== 'open' && found.found !== 'held') return console.log('== online play not held for the rollback: the update never held it (as found)');
    const update = { at: Date.now(), back: Date.now() + ROLLBACK_FOR };
    const undoing = by();
    await call('POST', '/update', { actor: ACTOR, reason: `${undoing}: a check failed after online opened; the update is undone`, update });
    const now = await call('POST', '/shut', { actor: ACTOR, reason: `${undoing}: held to roll back`, shut: true });
    if (!now.shut) throw new Error('the server still says online play is open');
    writeFileSync(file, JSON.stringify({ found: 'held', line: found.line, update } satisfies UpdateFound));
    console.log(`== online play HELD again to roll back; the notice says online back about ${when(update.back)}`);
    printDiscord('The update is being undone: post this now', discordRollback(update));
    return void (await wait(WAIT_MS));
  }
  if (step === 'hold') {
    if (!(await holdForUpdate(call, found, `${by()}: the update goes up`))) return console.log('== online play not shut by the update: as found');
    console.log('== online play SHUT for the update; waiting for every isolate to read it');
    return void (await wait(WAIT_MS));
  }
  const rolledBack = args.includes('--rolled-back');
  if (!(await releaseAfterUpdate(call, found, rolledBack ? `${by()}: rolled back, open again` : `${by()}: the update is done`))) return console.log('== online play left as the update found it');
  console.log(`== online play OPEN again${rolledBack ? ', on the version before the update' : ''}, the update notice cleared: every player hears it within a minute`);
  printDiscord('Online is open: post this now', rolledBack ? discordRolledBack(app) : discordBack(app));
}

/**
 * The beta's page minimum set to `commit` and its time, or cleared (`clear`), through the admin call (HOR-8106).
 * `post` answers the call's status and body. False where the server keeps none (404: a Worker from before HOR-8106).
 */
export async function setPageMin(post: (body: Record<string, unknown>) => Promise<{ status: number; body: Record<string, any> | null }>, commit: string, reason: string, timeOf: (commit: string) => number): Promise<{ commit: string; at: number } | null | false> {
  const pageMin = commit === 'clear' ? null : { commit, at: timeOf(commit) };
  const answer = await post({ actor: ACTOR, reason, pageMin });
  if (answer.status === 404) return false;
  if (answer.status !== 200) throw new Error(`POST /page-min: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}`);
  return pageMin;
}

/** A commit's time in unix seconds (its committer's), from this checkout's git. */
export function commitTime(commit: string): number {
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error(`${commit} isn't a commit (7 to 40 hex)`);
  const at = Number(execFileSync('git', ['show', '-s', '--format=%ct', commit], { encoding: 'utf8' }).trim());
  if (!Number.isSafeInteger(at) || at <= 0) throw new Error(`git has no time for ${commit}`);
  return at;
}

/** A POST to an admin call: its status and body. */
type Post = (path: string, body: Record<string, unknown>) => Promise<{ status: number; body: Record<string, any> | null }>;

/** A reset this update made, as kept beside the state for its rollback. */
export interface ResetKept {
  at: number;
  above: number;
  runs: number;
  heroes: number;
}

/**
 * The boards started over past `above` (gate 5d): its dry run's counts said, then applied. What it did, kept by the caller
 * for the rollback. Throws on any answer but 200: a server from before the reset (404) stops the gate, nothing changed.
 */
export async function boardResetStep(post: Post, above: number, reason: string): Promise<{ kept: ResetKept; lines: string[] }> {
  const ask = async (apply: boolean) => {
    const answer = await post('/board-reset', { actor: ACTOR, reason, above, apply });
    if (answer.status !== 200 || !answer.body) throw new Error(`POST /board-reset: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}`);
    return answer.body as { at: number; above: number; runs: { total: number; byMode: Record<string, Record<string, number>>; byProof: Record<string, number> }; heroes: unknown[] };
  };
  const counts = (b: Awaited<ReturnType<typeof ask>>) =>
    `${b.runs.total} clears past tier ${b.above} (${Object.entries(b.runs.byMode).map(([mode, bands]) => `${mode} ${Object.entries(bands).map(([band, n]) => `${band}: ${n}`).join(', ')}`).join('; ') || 'none'}; by proof ${Object.entries(b.runs.byProof).map(([p, n]) => `${p} ${n}`).join(', ') || 'none'}), ${b.heroes.length} Hardcore heroes' deepest`;
  const dry = await ask(false);
  const lines = [`dry run: ${counts(dry)}`];
  const done = await ask(true);
  lines.push(`done at ${new Date(done.at).toISOString()}: ${counts(done)} (one board-reset line in the moderation log)`);
  return { kept: { at: done.at, above: done.above, runs: done.runs.total, heroes: done.heroes.length }, lines };
}

/** The reset kept beside the state undone (the rollback): what it put back, or null where none was kept. */
export async function boardResetUndo(post: Post, kept: ResetKept | null, reason: string): Promise<{ runs: number; heroes: number } | null> {
  if (!kept) return null;
  const answer = await post('/board-reset', { actor: ACTOR, reason, undo: kept.at });
  if (answer.status !== 200 || !answer.body) throw new Error(`POST /board-reset (undo ${kept.at}): ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}`);
  return { runs: Number(answer.body.runs ?? 0), heroes: Number(answer.body.heroes ?? 0) };
}

/** A server read: its status and body (main's `get`). */
type Get = (path: string, admin: boolean) => Promise<{ status: number; body: Record<string, any> | null }>;

/**
 * One look at what players meet after the open (HOR-7873, the watch): each line said, ok only where every one holds. The
 * players-blocked alerts are alerts.ts BLOCKING's, as the check measures them now (`/v1/admin/alerts` `now`): a start
 * refused for want of its simulation, a clear waiting or stuck being checked, the replays not moving, the box down.
 */
export async function watchOnce(get: Get, env: string, baseline: Baseline | null = null): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  let ok = true;
  const say = (good: boolean, line: string) => {
    ok &&= good;
    lines.push(`${good ? 'ok  ' : 'FAIL'} ${line}`);
  };
  const warn = (line: string) => lines.push(`warn ${line}`);
  const read = async (path: string, admin: boolean) => get(path, admin).catch((error: Error) => ({ status: 0, body: { error: error.message } as Record<string, any> }));
  const health = await read('/health', false);
  say(health.status === 200 && health.body?.ok === true && health.body?.environment === env, `the server's health (${health.status}${health.body?.environment ? `, ${String(health.body.environment)}` : ''})`);
  const notice = await read('/v1/notice', false);
  say(notice.status === 200 && notice.body?.shut === false && !notice.body?.update, `online open with no notice (${notice.status === 200 ? (notice.body?.shut ? 'shut' : notice.body?.update ? 'an update notice' : 'open') : notice.status})`);
  // The players-blocked alerts: one already firing before the update (the baseline's) is a warning, a new one a FAIL.
  const { status, firing } = await blockingFiring(read);
  if (!firing) say(false, `the alerts weren't read (/v1/admin/alerts: ${status})`);
  else {
    const before = new Set(baseline?.firing ?? []);
    // The checking alert counts clears stuck past `checking-hours`: one that crosses it during the watch but ended before
    // the baseline was already stuck, not the update's (15 Nov's rollback, HOR-8035): a warning, as if it had fired before.
    const already = (f: { name: string; latestEnded?: number | null }) =>
      before.has(f.name) || (!!baseline && f.name === 'checking' && typeof f.latestEnded === 'number' && f.latestEnded <= baseline.at);
    const old = firing.filter(already);
    const fresh = firing.filter((f) => !already(f));
    if (old.length) warn(`firing before the update too, or stuck from before it (not the update's): ${old.map((f) => `${f.name} (${f.line ?? 'firing'})`).join('; ')}`);
    say(fresh.length === 0, fresh.length ? `players blocked: ${fresh.map((f) => `${f.name} (${f.line ?? 'firing'})`).join('; ')}` : 'no players-blocked alert firing that wasn\'t before the update');
  }
  const replays = await read(`/v1/admin/replays${baseline ? `?since=${baseline.at}` : ''}`, true);
  const waiting = replays.body?.waiting as Waiting | undefined;
  if (replays.status !== 200 || !waiting || typeof waiting.background !== 'number') say(false, `the replays' queue wasn't read (/v1/admin/replays: ${replays.status})`);
  else {
    const judged = parkedJudged(waiting, baseline);
    if (judged.verdict === 'warn') warn(judged.line);
    else say(judged.verdict === 'ok', judged.line);
  }
  return { ok, lines };
}

async function main() {
  const [env, step, file, ...rest] = process.argv.slice(2);
  if (!(env in SERVERS) || !['warn', 'wait', 'hold', 'release', 'extend', 'ready', 'baseline', 'verify', 'watch', 'relapse', 'page-min', 'board-reset', 'board-reset-undo'].includes(step) || !file || ((step === 'page-min' || step === 'board-reset') && !rest[0])) {
    console.error('usage: node online/maintenance.ts <staging|live> <warn|wait|hold|release|extend|ready|baseline|verify|watch|relapse> <state file> [--in <min>] [--for <min>]');
    console.error('       node online/maintenance.ts <staging|live> page-min <state file> <commit>|clear');
    console.error('       node online/maintenance.ts <staging|live> board-reset <state file> <above> | board-reset-undo <state file>');
    process.exit(2);
  }
  const key = process.env[`ONLINE_${env.toUpperCase()}_ADMIN_KEY`];
  const call: Call = key
    ? caller((process.env.D2S_ONLINE_BASE ?? SERVERS[env as keyof typeof SERVERS]).replace(/\/$/, ''), key)
    : () => Promise.reject(new Error(`no ONLINE_${env.toUpperCase()}_ADMIN_KEY in .env.deploy yet`));
  const wait = () => new Promise((done) => setTimeout(done, Number(process.env.D2S_MAINTENANCE_WAIT_MS ?? WAIT_MS)));
  const base = (process.env.D2S_ONLINE_BASE ?? SERVERS[env as keyof typeof SERVERS]).replace(/\/$/, '');
  const get = async (path: string, admin: boolean) => {
    if (admin && !key) throw new Error(`no ONLINE_${env.toUpperCase()}_ADMIN_KEY in .env.deploy`);
    const response = await fetch(`${base}${path}`, { headers: admin ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(30_000) });
    const text = await response.text();
    let body: Record<string, any> | null = null;
    try {
      body = JSON.parse(text) as Record<string, any>;
    } catch {
      body = { text: text.slice(0, 160) };
    }
    return { status: response.status, body };
  };
  app = env === 'live';
  if (step === 'ready') {
    const { ok, lines } = await readyForUpdate(get);
    for (const line of lines) console.log(`   ${line}`);
    if (!ok) throw new Error(`${env}'s server doesn't answer every call the update makes (above): nobody warned, nothing changed`);
    // The server asked is the environment named (HOR-7872): staging's update must never reach live's.
    const health = await get('/health', false);
    if (health.body?.environment !== env) throw new Error(`${base} says it's ${String(health.body?.environment)}, not ${env}: nothing warned or changed`);
    return console.log(`== ${env}'s server answers every call the update makes`);
  }
  if (step === 'baseline') {
    // A run again while held keeps the first run's: what was wrong before the update, not what the held server shows.
    const kept = readBaseline(file);
    if (kept && existsSync(file) && (JSON.parse(readFileSync(file, 'utf8') || '{}') as Partial<UpdateFound>).found === 'held') return console.log(`== the baseline kept from the first run (${new Date(kept.at).toISOString().slice(11, 16)} UTC): ${kept.firing.length ? `firing then: ${kept.firing.join(', ')}` : 'nothing firing then'}${kept.parked.background ? `; ${kept.parked.background} background replays parked then` : ''}`);
    const { baseline, lines } = await takeBaseline(get, Date.now());
    writeFileSync(`${file}.baseline`, JSON.stringify(baseline));
    for (const line of lines) console.log(`   ${line}`);
    return console.log(`== the baseline before the update kept (${file}.baseline): what was wrong already warns after the open, it never rolls back`);
  }
  if (step === 'verify') {
    // Shut by the owner as the update found it: it stays shut, as the owner left it (warnUpdate `shut`).
    if (existsSync(file) && (JSON.parse(readFileSync(file, 'utf8') || '{}') as Partial<UpdateFound>).found === 'shut') return console.log("== online play stays shut, as the owner left it: players see the owner's shut");
    const notice = await get('/v1/notice', false);
    const players = await get('/v1/admin/players', true).catch(() => ({ status: 0, body: null }));
    const online = players.status === 200 ? `${players.body?.online ?? '?'} online, ${players.body?.waiting ?? 0} waiting` : 'not read';
    if (notice.status !== 200 || notice.body?.shut !== false || notice.body?.update) throw new Error(`players don't see online open: /v1/notice says ${JSON.stringify(notice.body).slice(0, 200)}`);
    console.log(`== players see online open, no update notice (/v1/notice); players: ${online}`);
    // No background replay parked (HOR-7849): on 13 Nov a box from before the spare room parked every background job, a
    // placing hero's chain among them, for 3 hours, and nothing the update ran looked.
    // Judged against the baseline (the owner's 17 Nov): jobs parked before the update warn, one asked since and parked fails.
    const baseline = readBaseline(file);
    const replays = await get(`/v1/admin/replays${baseline ? `?since=${baseline.at}` : ''}`, true);
    const waiting = replays.body?.waiting as Waiting | undefined;
    if (replays.status !== 200 || !waiting || typeof waiting.background !== 'number') throw new Error(`the replays' queue wasn't read (/v1/admin/replays: ${replays.status} ${JSON.stringify(replays.body).slice(0, 160)})`);
    const judged = parkedJudged(waiting, baseline);
    if (judged.verdict === 'fail') throw new Error(`${judged.line}: the replay box isn't taking them (deploy/online.md, "Replays on their own box")`);
    return console.log(`== ${judged.verdict === 'warn' ? 'warn: ' : ''}${judged.line}`);
  }
  if (step === 'board-reset' || step === 'board-reset-undo') {
    const post: Post = async (path, body) => {
      if (!key) throw new Error(`no ONLINE_${env.toUpperCase()}_ADMIN_KEY in .env.deploy`);
      const response = await fetch(`${base}/v1/admin${path}`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(CALL_MS) });
      const text = await response.text();
      let read: Record<string, any> | null = null;
      try {
        read = JSON.parse(text) as Record<string, any>;
      } catch {
        read = { text: text.slice(0, 160) };
      }
      return { status: response.status, body: read };
    };
    const keptFile = `${file}.reset`;
    if (step === 'board-reset') {
      const above = Number(rest[0]);
      if (!Number.isInteger(above) || above < 1) throw new Error('board-reset takes the last tier kept, a whole number');
      const { kept, lines } = await boardResetStep(post, above, `${by()} gate 5d: the boards start over past T${above} (the owner's word for this update)`);
      writeFileSync(keptFile, JSON.stringify(kept));
      for (const line of lines) console.log(`   ${line}`);
      return console.log(`== the boards start over past T${above}: ${kept.runs} clears archived and off them, ${kept.heroes} heroes moved; the rollback undoes it (${keptFile})`);
    }
    const kept = existsSync(keptFile) ? (JSON.parse(readFileSync(keptFile, 'utf8')) as ResetKept) : null;
    const undone = await boardResetUndo(post, kept, `${by()}: the update rolled back, its board reset with it`);
    if (!undone) return console.log('== no board reset by this update: nothing to undo');
    rmSync(keptFile);
    return console.log(`== the update's board reset undone: ${undone.runs} clears back on the boards, ${undone.heroes} heroes' deepest given back`);
  }
  if (step === 'page-min') {
    // The beta's page minimum (HOR-8106): the reason names the script that sets it (D2S_PAGE_MIN_BY), else this.
    const post = async (body: Record<string, unknown>) => {
      if (!key) throw new Error(`no ONLINE_${env.toUpperCase()}_ADMIN_KEY in .env.deploy`);
      const response = await fetch(`${base}/v1/admin/page-min`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(CALL_MS) });
      const text = await response.text();
      let read: Record<string, any> | null = null;
      try {
        read = JSON.parse(text) as Record<string, any>;
      } catch {
        read = { text: text.slice(0, 160) };
      }
      return { status: response.status, body: read };
    };
    const by = process.env.D2S_PAGE_MIN_BY ?? 'online/maintenance.ts page-min';
    const set = await setPageMin(post, rest[0], rest[0] === 'clear' ? `${by}: cleared` : `${by}: the page served is ${rest[0]}`, commitTime);
    if (set === false) return console.log(`== ${env}'s server keeps no page minimum (a Worker from before HOR-8106): nothing set`);
    if (set === null) return console.log(`== ${env}'s page minimum cleared: no beta page is refused for its commit`);
    return console.log(`== ${env}'s page minimum is ${set.commit} (${new Date(set.at * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC): a beta page from an older commit is told to reload, but for its run under way, within ${Math.round(WAIT_MS / 1000)} s`);
  }
  if (step === 'watch') {
    const { ok, lines } = await watchOnce(get, env, readBaseline(file));
    for (const line of lines) console.log(`   ${line}`);
    if (!ok) throw new Error(`what players meet on ${env} isn't right (above): the update rolls back`);
    return console.log(`== ${env}: players meet it as they should (${new Date().toISOString().slice(11, 19)} UTC)`);
  }
  if (['warn', 'wait', 'hold', 'release', 'extend', 'relapse'].includes(step)) return updateStep(step, call, file, wait, rest);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((error) => {
    console.error(`online/maintenance.ts: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
