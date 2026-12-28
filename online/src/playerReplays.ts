// Players' desktop apps replay other players' runs (HOR-8447): the box and the owner's PC play about one job in eight
// of what comes in, and every player has the game, its data and a spare core. Behind the `player-replays` dial
// (replayCost.ts), 0 by default: off, nothing here runs and every job is the box's, as before.
//
// - **A lease** (`lease`, POST /v1/replays/lease): a signed-in app asks with its build and game data hash, and is handed
//   a job parked in D1 (replay_waiting, `ready` set: HOR-8473's pull model; never one on its way to the box) of that
//   build and data, or where it fetches kits (`kits`) of any build with a replay kit served (playerKits.ts: the owner's
//   23 Nov, the backlog was the old build's), the endgame's first after the places and the oldest share (Terror and the
//   Pit, The Siege, Tools of the Trade: the owner's 22 and 28 Nov, ENDGAME_FIRST), never its own account's, never a Hardcore tail or a top 10
//   place's work (replayRules.ts playersMay; HOR-8633, the owner's 25 Nov: each board's and the ladder's top 10 stay the
//   box's and the PC's, a place 11 to 100 is the players' too, also once the hourly sweep lifted it to a place's foot),
//   and nothing to a hidden or banned account or one stopped here. The job it gets is the account object's own (replays.ts playerJob), with its id, its run's and its account's
//   swapped for the lease's (playerJob.ts forPlayer). As many leases an app at once as the cores it says it uses
//   (`slots`, 3 at most): asking past them hands it its oldest again (HOR-9127: a lease whose answer never reached its
//   app; given up only where it can't be handed; an app that names the leases it's playing, `held`, HOR-9129, is
//   handed back each lease out it doesn't name, never one it holds), and an ask past LEASE_ANSWER_MS writes no lease. An app that gives up or lets lapse DROPS_AN_HOUR leases in
//   an hour is told to come back in an hour, one leased LEASES_AN_HOUR as the first leaves the hour: leases can't be
//   churned to fish for one run.
// - **Two apps a job.** The server picks a run's tick no batch sent a checksum for (`hidden`, in the last quarter of the
//   job's batches) and up to BLINDS batches whose checksums the job holds back (`blinds`), the same for both leases, so
//   neither lease carries what the other must name (HOR-8447's review). A job's second lease waits a random 1 to 10
//   minutes (`ready`), then goes to an app drawn at random from those asking lately on its build and data, on other
//   accounts and networks than its first (`net`), only where `player-pool` or more are (player_askers), so a pair can't
//   choose itself, even alone in a quiet hour. Every lease asks for the ticks the job's row keeps, and is written only
//   where the row holds them and the job has none (its first) or one (its second): never a third, never two to one
//   account (HOR-8498: two apps asking at once each wrote a first lease, the second asked ticks the row never kept).
//   The one beaten to it gets the row's ticks only as the app drawn for its second lease, else nothing of it.
// - **Settling** (`settle`): both verdicts in, the job is proven only where both say every act agreed, both name each
//   held-back batch's checksum as the run sent it, both name the same checksum at the hidden tick, and the rest of the
//   two verdicts are the same; then the account object judges it as the box's (replays.ts `verdict`, `players`) and takes
//   it only if it proves the job. Anything else (a parting, an error, two that differ) leaves the job to the box: it
//   stayed parked in D1, kept from the box's pull only while its leases stood (HOR-8473, replayCost.ts pullable), and is
//   ready for the next pull at once. So players can only speed a proof up: a player's verdict never refuses anyone.
// - **A lease lost for nothing the run did** (`lose`, HOR-8829, the owner's 30 Nov: "we need to rely on user client
//   replay"): given up (the player's frames slowed, a run began), lapsed, given up by its app asking again, or a first
//   lease not written: the job goes back to players' apps, `player-retries` times at most (RETRIES_MOST, 8, by default:
//   HOR-9430), then it's the box's. Where one
//   of its leases stands, a new partner is drawn for it as any second lease is; where none does, it's `again`: offered
//   as a first lease with the hidden tick and held-back batches its row keeps (never new ones, so no app sees a job with
//   two sets held back), and the box's to pull once it's been back AGAIN_PLAYERS_FIRST_MS (HOR-9430). An app that had a lease of it never gets it again, nor (as
//   its partner) one on a network a lease of it was on. A job two apps disagreed on or both parted from never goes back.
// - **Audits** (the `player-audit` dial, a share): an agreeing pair's job is left for the box all the same, unseen by the
//   apps (`audit`). The box agreeing counts for both; the box refusing it at a checksum is a moderator's row for each
//   (`player-audit`), and an app with AUDIT_APART_MOST of them gets no more jobs (`auditSettled`): one may be the box's
//   own fault, so it stops no honest app.
// - **Canaries** (`CANARY_SHARE` of leases): a run the box refused at a checksum (a parting: never a claim, which no app
//   can see) of an account a moderator has hidden or banned, on the app's build and data, shaped as any job. An honest
//   app parts from it as the box did; one that calls it proven gets no more jobs, a line in the Worker's log and a row in
//   the moderation log (`canary`, which `online:mod -- flagged` lists).
// - **Liars:** a proven verdict that names a held-back batch's tick with a checksum the run never sent there is counted
//   (`apart`); at APART_MOST the app gets no more jobs, with a moderator's row (`player-apart`). One that leaves such a
//   tick out was asked others than the row keeps: ours (HOR-8498), the job the box's and nothing counted. Where both
//   apps, each proving it, name the same checksum there, the run's own is the odd one (HOR-8533): nothing is counted
//   against either, the job is the box's, and the run's owner gets a moderator's row (`apps-against`).
// Stopping an app's leases is all that's ever done to it here. Nothing hides, marks or bans anyone by itself.
import { askAccount, askAccountWithin } from './account.ts';
import type { Account } from './accounts.ts';
import type { Env, Mode } from './env.ts';
import { kitsServed, leaseBuilds, type LeaseKit } from './playerKits.ts';
import { forgetJob, replayDials } from './replayCost.ts';
import { JOB_VERSION, type ReplayJob, type ReplayVerdict } from './replayJob.ts';
import { blindSums, endOf, forPlayer, pickBlinds, pickHidden, saysProven, shareOf, verdictsApart } from './playerJob.ts';
import { PLAYER_PLACE_BANDS, PLAYER_TOP_APPS_BAND, PLAYER_TOP_BAND, TOP_PLACE_LEAST } from './replayRules.ts';

export { forPlayer, pickBlinds, pickHidden, readVerdict, shareOf, verdictsApart } from './playerJob.ts';

/**
 * A lease's least time to come back, and its most: a job of a long run gets 30 s a replayed minute more. Generous: an app
 * replays on one core during the player's runs and holds its replay while the player's frames slow.
 */
export const LEASE_LEAST_MS = 20 * 60_000;
export const LEASE_MOST_MS = 90 * 60_000;
/** The most leases one app holds at once: the cores it says it uses (the owner's 22 Nov: 3 at most). */
export const SLOTS_MOST = 3;
/** The most lease ids an ask may name as held (HOR-9129): an app plays SLOTS_MOST at once; a longer list is no list. */
export const HELD_MOST = 16;
/**
 * The longest run a player is leased: three hours of play (30 ticks a second), so long Terror and campaign runs leave the
 * box too (a three-hour run is minutes of one core). Longer ones stay the box's.
 */
export const PLAYER_TICKS_MOST = 3 * 60 * 60 * 30;
/** The share of leases that are canaries, where one waits on the app's build and data. */
export const CANARY_SHARE = 0.05;
/** An app's leases given up or lapsed in an hour, past which it waits AGAIN_OFF_S; and all its leases in an hour, past which it waits for the first to leave the hour. */
export const DROPS_AN_HOUR = 6;
export const LEASES_AN_HOUR = 60;
/** A job's second lease waits this long at least after its first, and this much more at random. */
export const SECOND_LEAST_MS = 60_000;
/** HOR-8811, the owner's 30 Nov: 9 minutes made a job wait up to 10 for its second app; the pool's draw keeps pairs apart. */
export const SECOND_SPREAD_MS = 60_000;
/** Proven verdicts that missed a checksum the run sent, past which an app gets no more jobs. */
export const APART_MOST = 3;
/**
 * Agreements the box's audit refused at a checksum, past which an app gets no more jobs: one may be the box's own fault
 * (a stale simulation, nondeterminism) and stops no honest app; each is a moderator's row (HOR-8447's re-audit).
 */
export const AUDIT_APART_MOST = 2;
/**
 * An established app (HOR-9052, the `player-reputation` dial): this many agreements, this many audits the box agreed
 * with, and its first lease this long ago. Two apps that aren't are never paired on a job, so a ring of new accounts
 * must replay honestly for days, and meet audits, before any of it is drawn beside another of it.
 */
export const ESTABLISHED_AGREED = 50;
export const ESTABLISHED_AUDITS = 1;
export const ESTABLISHED_MS = 3 * 24 * 3600_000;
/** An app's record as `established` reads it: none for one never leased. */
type Record_ = { agreed: number | null; audits: number | null; since: number | null };
/** Whether an app's record makes it established (HOR-9052). */
export const established = (r: Record_ | null | undefined, now: number) =>
  !!r && (r.agreed ?? 0) >= ESTABLISHED_AGREED && (r.audits ?? 0) >= ESTABLISHED_AUDITS && r.since !== null && r.since <= now - ESTABLISHED_MS;
/** The apps that asked this lately are a job's pool for its second lease, and the one drawn keeps it this long. */
export const POOL_WINDOW_MS = 10 * 60_000;
export const CLAIM_MS = 10 * 60_000;
/** How old an app's time among those asking (player_askers.at) is let grow before an ask writes it again (HOR-8536): half the pool's window. */
export const ASKER_STALE_MS = 5 * 60_000;
/** How long an app waits before it asks again: off (the dial, its account, online shut), nothing to lease, after a verdict. */
export const AGAIN_OFF_S = 3600;
export const AGAIN_NONE_S = 600;
export const AGAIN_NEXT_S = 30;
/** Rows of jobs and leases settled this long ago go (the hourly sweep). */
export const PLAYER_ROWS_KEPT_MS = 2 * 24 * 3600_000;
/** The rows each of the hourly sweep's deletes takes a round (`sweepPlayerReplays`). */
export const PRUNE_PART = 2000;
/**
 * The rounds an hourly sweep takes at most: 6k rows a statement an hour, where ~2,500 leases an hour come (28 Nov), so a
 * backlog of 85k (8 Dec) clears in about a day. Few and short (the review, 9 Dec): the shard that holds D1 already
 * stalls at the hourly job, and each round's deletes lengthen that window.
 */
export const PRUNE_ROUNDS = 3;
/** The wall time after which no further round starts. */
export const PRUNE_MS = 1500;
/** The most a verdict's body may be. */
export const VERDICT_BODY_MOST = 512 * 1024;
/** The jobs waiting looked at for a new lease, the highest first: one is picked at random among them. */
const PICK_AMONG = 20;
/**
 * The share of first leases taken from the oldest jobs waiting of any kind and priority, past a place 11 to 100's (the
 * owner's 28 Nov: nothing starves; the rest the endgame's first, ENDGAME_FIRST).
 */
export const OLDEST_SHARE = 1 / 3;
/**
 * The run kinds handed out first after the places 11 to 100 and the oldest share (the owner's 22 Nov: Terror before
 * Normal-to-Hell leveling; 28 Nov, HOR-8727: every endgame mode, players' apps carrying as much of its proving as they
 * can): Terror's (the Pit's), The Siege's and Tools of the Trade's, the highest priority first among them; the campaign's
 * after.
 */
export const ENDGAME_FIRST = ['terror', 'siege', 'craft'] as const;
/**
 * The times a job goes back to players' apps after a lease lost for nothing the run did (`BACK_TO_PLAYERS`), the next
 * loss leaving it to the box (HOR-8829): the `player-retries` dial's default (replayCost.ts), 3 before HOR-9430.
 */
export const RETRIES_MOST = 8;
/** The leases lost for nothing the run did (`lose`): the job goes back to players. Anything else leaves it to the box. */
const FIRST_NOT_WRITTEN = 'its first lease not written';
export const BACK_TO_PLAYERS: ReadonlySet<string> = new Set(['a lease given up', 'a lease lapsed', 'its app asked again', FIRST_NOT_WRITTEN]);
/** A made canary's lease names its job so (HOR-9052, `madeCanary`): `<job>#made`, never a real job's id. */
export const MADE = '#made';
/** The jobs one ask tries for a first lease, where another app's came first to each (HOR-8498) or one is passed by. */
const FIRST_TRIES = 3;
const HOUR = 3600_000;

/**
 * What an app is answered: a job to replay, or when to ask again. A job of another build than the app's names that
 * build's kit (`kit`, playerKits.ts), which the app fetches and checks against it before it replays.
 */
export type LeaseAnswer = { lease: string; job: ReplayJob; due: number; kit?: LeaseKit } | { none: true; again: number };

/** A job waiting, as the lease reads it from D1 (replay_waiting). */
type WaitingRow = { job: string; account: string; created: number; mode: string; build: string; data: string; priority: number; asked: number };

/** A lease's id: 24 random lowercase letters and digits, nothing of the job's. */
function leaseId(rng: () => number): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 24; i++) id += abc[Math.floor(rng() * abc.length)];
  return id;
}

/** An IPv6 address's eight groups written out whole (`2001:db8::1` is 2001:db8:0:0:0:0:0:1), or null. */
function ipv6Groups(a: string): number[] | null {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);
  if (mapped) return null;
  const [head, tail, ...more] = a.split('::');
  if (more.length) return null;
  const part = (s: string | undefined) => (s ? s.split(':') : []);
  const h = part(head);
  const t = part(tail);
  const fill = tail === undefined ? 0 : 8 - h.length - t.length;
  if (fill < 0) return null;
  const groups = [...h, ...Array(fill).fill('0'), ...t].map((g) => parseInt(g || '0', 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

/**
 * An app's network, as a job's two leases must differ by it: its address's /24 (IPv4, an IPv4-mapped IPv6 too) or /48
 * (IPv6, read whole whichever way it's written: HOR-8447's re-audit), hashed.
 */
export function netOf(address: string | null): string {
  const a = (address ?? '').trim().toLowerCase();
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  const v6 = a.includes(':') && !v4 ? ipv6Groups(a) : null;
  const prefix = v6 ? `6:${v6.slice(0, 3).join(':')}` : v4 ? `4:${v4[1]}.${v4[2]}.${v4[3]}` : `?:${a}`;
  return shareOf(`net:${prefix}`).toString(36).slice(2, 12) || 'none';
}

/** A refused run's job noted as a canary (replays.ts followVerdict): handed out once its account is hidden or banned. */
export async function noteCanary(env: Env, c: { job: string; account: { id: string; created: number }; mode: Mode; build: string; data: string }, now: number) {
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO replay_canaries (job, account, created, mode, build, data, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(c.job, c.account.id, c.account.created, c.mode, c.build, c.data, now).run();
  } catch (error) {
    // Never in a verdict's way: a canary less.
    console.warn(`[players] ${c.job} not kept as a canary: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** A job id's parts: `<account>:<mode>:<run>:<upTo>`. */
const runOf = (job: string) => job.split(':')[2] ?? null;

/**
 * What a job is as it's first leased (HOR-9052, migration 0041): a top 10 place's work with `player-top-apps` at 3 (the
 * ladder's and every board's, `PLAYER_TOP_APPS_BAND`), and an account its object escalated (`strict`: `refused-escalate`
 * refusals in a day). Kept on its row, and read through the dials as they are now (`needNow`).
 */
export function kindOf(priority: number, job: { strict?: true }, dials: { playerTopApps: number }): { top: number; strict: number } {
  return { top: dials.playerTopApps >= 3 && priority >= PLAYER_TOP_APPS_BAND[0] && priority < PLAYER_TOP_APPS_BAND[1] ? 1 : 0, strict: job.strict ? 1 : 0 };
}
/** A players' job's row as `needNow` reads it (migration 0041). */
export type NeedRow = { need: number | null; top: number | null; strict: number | null };
type NeedDials = { refusedEscalate: number; playerTopApps: number; playerRefuse: number };
/**
 * How many apps a job needs now (HOR-9052): three while the dial that asked for it is on (its account escalated, a top
 * 10 place's, or its players' refusal: `need` raised by `player-refuse` at 3), two for any other, as before. Read again
 * each time, so a dial set back to its default lets go of every job it raised (the review of 3 Dec).
 */
export function needNow(r: NeedRow, d: NeedDials): number {
  return (r.strict && d.refusedEscalate > 0) || (r.top && d.playerTopApps >= 3) || ((r.need ?? 2) >= 3 && d.playerRefuse >= 3) ? 3 : 2;
}
/** `needNow` in SQL, of the row `j` (the dials whole numbers, written in). */
const needSql = (j: string, d: NeedDials) =>
  `(CASE WHEN (${j}.strict = 1 AND ${d.refusedEscalate > 0 ? 1 : 0}) OR (${j}.top = 1 AND ${d.playerTopApps >= 3 ? 1 : 0}) OR (${j}.need >= 3 AND ${d.playerRefuse >= 3 ? 1 : 0}) THEN 3 ELSE 2 END)`;
/**
 * How long past its wait a job whose partner must be established waits for one (HOR-9052, the review of 3 Dec): then the
 * box's, so jobs no established app can partner never stall the draw's first few (nobody is established for three days
 * after migration 0040) or wait for good, as an open job is never the box's to pull.
 */
export const ESTABLISHED_WAIT_MS = 30 * 60_000;
/**
 * How long an open job with fewer leases standing than the apps it needs, none of them out, waits for its next app, from
 * its wait or its last lease or verdict, whichever is later (HOR-9096): then the hourly sweep hands it to the box. A
 * partner is drawn within minutes wherever enough apps ask (SECOND_LEAST_MS, SECOND_SPREAD_MS); this is for a job no
 * lease will ever come for, an old build's no app asks on now or a pool too thin for hours, which before waited for good
 * (an open job is never the box's to pull), its place "being checked". Longer than a lease's longest time (LEASE_MOST_MS),
 * so a partner drawn has its whole lease first.
 */
export const PARTNER_WAIT_MS = 2 * 3600_000;
/** The most open jobs the hourly sweep hands to the box at once (`strandedToBox`): live's 1,744 of 4 Dec in four sweeps. */
const STRANDED_MOST = 500;

/** Leases past their time lapsed, their jobs back to players or the box's (`lose`; the hourly sweep and every lease). */
async function lapse(env: Env, now: number) {
  const { results } = await env.DB.prepare("SELECT lease, job, canary FROM player_leases WHERE state = 'out' AND due < ?1 LIMIT 200").bind(now).all<{ lease: string; job: string; canary: number }>();
  for (const l of results) await env.DB.prepare("UPDATE player_leases SET state = 'lapsed' WHERE lease = ?1 AND state = 'out'").bind(l.lease).run();
  // Each job once, its leases all lapsed first: a pair lapsing together is one time back, not two.
  for (const job of new Set(results.filter((l) => !l.canary).map((l) => l.job))) await lose(env, job, 'a lease lapsed', now);
}

/**
 * A player job left to the box: never handed to players again. It waited parked in D1 all along (HOR-8473), kept from
 * the box's pull while its leases stood (replayCost.ts pullable); ready now, the next pull sends it in its turn.
 */
async function toBox(env: Env, job: string, why: string, now: number): Promise<boolean> {
  const left = await env.DB.prepare("UPDATE player_jobs SET state = 'box', why = ?2, settled = ?3 WHERE job = ?1 AND state = 'open'").bind(job, why, now).run();
  if (left.meta.changes) await env.DB.prepare('UPDATE replay_waiting SET ready = ?2 WHERE job = ?1 AND ready > ?2').bind(job, now).run();
  return !!left.meta.changes;
}

/**
 * A job that lost a lease (the module's header, HOR-8829): for nothing the run did (`BACK_TO_PLAYERS`) and fewer than
 * `player-retries` times back (HOR-9430), the players' again: where one of its leases stands, open with no partner
 * drawn, so the next ask draws one from the pool (its leases' accounts and networks left out); where none does, `again`,
 * unmarked from the players' waiting indexes, theirs alone for AGAIN_PLAYERS_FIRST_MS and the box's to pull after
 * (replayCost.ts pullable). Else the box's, as before.
 */
async function lose(env: Env, job: string, why: string, now: number): Promise<void> {
  if (BACK_TO_PLAYERS.has(why)) {
    try {
      const retries = (await replayDials(env, now)).playerRetries;
      const live = (await env.DB.prepare("SELECT COUNT(*) AS n FROM player_leases WHERE job = ?1 AND canary = 0 AND state IN ('out', 'back')").bind(job).first<{ n: number }>())?.n ?? 0;
      // A first lease not written beside one standing: that one was asked other ticks than the row keeps (a row deleted
      // and written again), never a pair's half.
      // (Or two, of a job of three apps: HOR-9052.)
      if (live >= 1 && why !== FIRST_NOT_WRITTEN) {
        const back = await env.DB.prepare("UPDATE player_jobs SET tries = tries + 1, second_for = NULL, second_by = NULL WHERE job = ?1 AND state = 'open' AND tries < ?2").bind(job, retries).run();
        if (back.meta.changes) return;
      } else if (live === 0) {
        const [back] = await env.DB.batch([
          env.DB.prepare("UPDATE player_jobs SET state = 'again', why = ?2, settled = ?3, tries = tries + 1, second_for = NULL, second_by = NULL WHERE job = ?1 AND state = 'open' AND tries < ?4").bind(job, why, now, retries),
          env.DB.prepare("UPDATE replay_waiting SET players = NULL, ready = CASE WHEN ready > ?2 THEN ?2 ELSE ready END WHERE job = ?1 AND EXISTS (SELECT 1 FROM player_jobs WHERE job = ?1 AND state = 'again')").bind(job, now),
        ]);
        if (back.meta.changes) return;
      }
    } catch (error) {
      // A database ahead of migration 0038 (no `tries`): the box's, as before.
      console.warn(`[players] ${job} not handed back to players: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  await toBox(env, job, why, now);
}

/**
 * Why a job the box holds goes back to players' apps in HOR-9128's one-off repair (migration 0043): a lease lost for
 * nothing the run did, or no second app in time. Never a disagreement, a parting or a job its object no longer hands out.
 */
export const BACK_FROM_BOX: readonly string[] = [...BACK_TO_PLAYERS, 'no partner in time'];

/**
 * A job the box held and no longer does (HOR-9128, replayer.ts `markedBack`: marked `back` by migration 0043, let go
 * and dropped unplayed) handed back to players' apps, as that migration hands back the parked ones: its row left to the
 * box for a lost lease or no partner (`BACK_FROM_BOX`) is the players' again with its tries cleared, open for a new
 * partner where one of its leases stands (its wait for one counted from now; never a first lease's not written, asked
 * other ticks than the row keeps), else `again`, offered as a first lease with the ticks it keeps. One with no row was
 * never the players': offered as any job waiting. Its mark cleared either way; the caller parks it.
 */
export async function backToPlayers(env: Env, job: string, now: number): Promise<void> {
  const whys = BACK_FROM_BOX.map((w) => `'${w}'`).join(', ');
  const standing = "(SELECT COUNT(*) FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 AND l.state IN ('out', 'back'))";
  await env.DB.batch([
    env.DB.prepare(`UPDATE player_jobs SET state = 'open', tries = 0, second_for = NULL, second_by = NULL, why = NULL, settled = NULL, ready = ?2 WHERE job = ?1 AND state = 'box' AND why IN (${whys}) AND why != ?3 AND ${standing} = 1`).bind(job, now, FIRST_NOT_WRITTEN),
    env.DB.prepare(`UPDATE player_jobs SET state = 'again', tries = 0, second_for = NULL, second_by = NULL WHERE job = ?1 AND state = 'box' AND why IN (${whys}) AND ${standing} = 0`).bind(job),
    // Offered to players where it has no row or an `again` one; an open row's job stays marked theirs.
    env.DB.prepare("UPDATE replay_waiting SET back = NULL, players = CASE WHEN EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = ?1 AND p.state != 'again') THEN players ELSE NULL END WHERE job = ?1").bind(job),
  ]);
}

/** What `playersBack` hands back, by group: parked jobs opened for a partner or offered again, and the box's marked. */
export type PlayersBack = { open: number; again: number; marked: number; markedTop: number };

/** How long the box's pull waits on a job `playersBack` offers players again (`player-top-wait`'s default). */
export const BACK_HEAD_START_MS = 10 * 60_000;

/**
 * The one-off repair of HOR-9128 (moderation.ts `/players-back`, `online-mod players-back`): every job the box holds for
 * nothing a replay said goes back to players' apps. Counted without `apply` (nothing changed), done with it, in one
 * batch; each statement finds only rows still as the repair wants to change them, so a second run changes nothing but
 * what came since. Run once HOR-9127 is live and leases come back as before, or the jobs lose their leases again.
 * - **Parked** (never one the box took): a row left to the box for a lost lease or no partner (`BACK_FROM_BOX`) is open
 *   for a new partner where one lease stands (never its first lease's not written), else offered again as a first
 *   lease, the box's pull `BACK_HEAD_START_MS` on so players are asked first; tries cleared, as `backToPlayers` has it.
 * - **Taken by the box**: marked (`replay_waiting.back`) for the Worker to let go (replayer.ts `markedBack`): one players
 *   left to it that way, under a craft's priority and never a Hardcore tail; and a Terror board's or The Siege's top
 *   10 place's job no player was ever asked (PLAYER_TOP_BAND), of a known build and within PLAYER_TICKS_MOST.
 */
export async function playersBack(env: Env, now: number, apply: boolean): Promise<PlayersBack> {
  const whys = BACK_FROM_BOX.map((w) => `'${w}'`).join(', ');
  // The jobs taken that no verdict came back for, by their own index (migration 0052): never the queue.
  const TAKEN = 'replay_waiting INDEXED BY replay_waiting_taken';
  const standing = "(SELECT COUNT(*) FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 AND l.state IN ('out', 'back'))";
  const parked = 'job IN (SELECT w.job FROM replay_waiting w WHERE w.ready IS NOT NULL AND w.taken IS NULL)';
  const open = `state = 'box' AND why IN (${whys}) AND why != '${FIRST_NOT_WRITTEN}' AND ${parked} AND ${standing} = 1`;
  const again = `state = 'box' AND why IN (${whys}) AND ${parked} AND ${standing} = 0`;
  const lost = `taken IS NOT NULL AND back IS NULL AND priority < ${PLAYER_TOP_BAND[1]} AND job NOT LIKE '%:tail' AND EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = replay_waiting.job AND p.state = 'box' AND p.why IN (${whys}))`;
  const top = `taken IS NOT NULL AND back IS NULL AND priority >= ${PLAYER_TOP_BAND[0]} AND priority < ${PLAYER_TOP_BAND[1]} AND job NOT LIKE '%:tail' AND build IS NOT NULL AND (ticks IS NULL OR ticks <= ${PLAYER_TICKS_MOST}) AND NOT EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = replay_waiting.job)`;
  if (!apply) {
    const count = async (table: string, where: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).first<{ n: number }>())?.n ?? 0;
    return { open: await count('player_jobs', open), again: await count('player_jobs', again), marked: await count(TAKEN, lost), markedTop: await count(TAKEN, top) };
  }
  const done = await env.DB.batch([
    // The waiting row first, while its player row still says `box`: offered to players, the box's pull a while on.
    env.DB.prepare(`UPDATE replay_waiting SET players = NULL, ready = MAX(ready, ?1) WHERE ready IS NOT NULL AND taken IS NULL AND job IN (SELECT job FROM player_jobs WHERE ${again})`).bind(now + BACK_HEAD_START_MS),
    env.DB.prepare(`UPDATE player_jobs SET state = 'open', tries = 0, second_for = NULL, second_by = NULL, why = NULL, settled = NULL, ready = ?1 WHERE ${open}`).bind(now),
    env.DB.prepare(`UPDATE player_jobs SET state = 'again', tries = 0, second_for = NULL, second_by = NULL WHERE ${again}`),
    env.DB.prepare(`UPDATE ${TAKEN} SET back = 1 WHERE ${lost}`),
    env.DB.prepare(`UPDATE ${TAKEN} SET back = 1 WHERE ${top}`),
  ]);
  const n = (i: number) => done[i].meta.changes ?? 0;
  return { open: n(1), again: n(2), marked: n(3), markedTop: n(4) };
}

/** An app stopped: no more jobs, a line in the log and a row in the moderation log a moderator lists (`flagged`). */
async function stopApp(env: Env, account: string, action: 'canary' | 'player-apart' | 'player-audit', run: string | null, why: string, now: number) {
  console.warn(`[players] ${account}: ${why}: no more jobs`);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO player_replayers (account, stopped, why) VALUES (?1, ?2, ?3) ON CONFLICT (account) DO UPDATE SET stopped = excluded.stopped, why = excluded.why').bind(account, now, why),
    env.DB.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, 'replays', ?2, ?3, NULL, ?4, ?5)").bind(now, action, account, run, why),
  ]);
}

/**
 * How long a lease waits on a job's account object for the job (23 Nov, live: leases piled into a few objects busy for
 * minutes, and the apps gave up on them at 20 s). Past it the job is passed by for now, still the players'.
 */
export const PLAYER_JOB_MS = 8_000;
/**
 * How long a lease ask may take before it writes no lease (HOR-9127; 5 Dec, live: the app gives up on its ask at 20 s,
 * desktop/online.ts, and a lease written after that was one no app had: two in three leases ended "its app asked
 * again" or lapsed, and their jobs fell to the box). Past it the app is told to ask again soon, and nothing is written.
 */
export const LEASE_ANSWER_MS = 12_000;
/** The least time left on a lease for it to be handed to its app again (`lease`, HOR-9127): under it, given up as before. */
export const AGAIN_LEAST_MS = 2 * 60_000;

/**
 * The job a lease is for, from its account object (replays.ts playerJob): null where it's no longer one to hand out,
 * 'busy' where the object didn't answer within PLAYER_JOB_MS or answered an error (passed by, nothing changed).
 */
async function jobFrom(env: Env, row: { job: string; account: string; created: number; mode: string }, canary: boolean, now: number, within = PLAYER_JOB_MS): Promise<(ReplayJob & { strict?: true }) | null | 'busy'> {
  // Unanswered in time, unreachable or an error (never its word that the job is none): passed by for now, as busy (a
  // job it says none of is passed by for good: `lease`, so an object's error must never say it).
  // `until`: the object reads nothing for an ask it reaches after this one stopped waiting (HOR-9299).
  const asked = await askAccountWithin(env, { op: 'playerJob', job: row.job, ...(canary && { canary: true as const }), until: Date.now() + within, account: { id: row.account, created: row.created }, mode: row.mode as Mode, now }, within).catch(() => null);
  if (!asked || !asked.ok) return 'busy';
  // `strict` (HOR-9052, `refused-escalate`): the object asks three established apps and an audit for its account's jobs.
  const told = (await asked.json()) as { job: ReplayJob | null; strict?: true };
  return told.job && told.strict ? { ...told.job, strict: true } : told.job;
}

/** The held-back batches as a job's row keeps them ([tick, sum]), back to their indexes in `job`; null where one's gone. */
function blindIndexes(job: ReplayJob, kept: [number, number][]): number[] | null {
  const out: number[] = [];
  for (const [tick, sum] of kept) {
    const i = job.batches.findIndex((b) => endOf(b) === tick && (b.sum ?? -1) >>> 0 === sum);
    if (i < 0) return null;
    out.push(i);
  }
  return out;
}

/**
 * A lease for `account`'s app on `build` and `data` (the module's header), or when to ask again. `slots`: the cores it
 * says it replays on; `net`: its network (`netOf`); `kits`: it fetches other builds' kits, so a job of any build with
 * a kit served is its too (playerKits.ts leaseBuilds). `rng`: the tests'. `clock`: the wall's time, which the ask is
 * held to (LEASE_ANSWER_MS: past it no lease is written, and the app asks again soon); the tests'.
 */
export async function lease(
  env: Env,
  account: Account,
  build: string,
  data: string,
  now: number,
  rng: () => number = Math.random,
  slots = 1,
  net = 'none',
  kits = false,
  clock: () => number = Date.now,
  held: readonly string[] | null = null,
): Promise<LeaseAnswer> {
  const off = { none: true as const, again: AGAIN_OFF_S };
  const began = clock();
  /** Whether the ask is past its time (LEASE_ANSWER_MS): the app may have given up on it, so no lease is written. */
  const late = () => clock() - began >= LEASE_ANSWER_MS;
  const soon = { none: true as const, again: AGAIN_NEXT_S };
  /** A job from its account object (`jobFrom`), waited for no longer than the ask has left. */
  const jobOf = (row: { job: string; account: string; created: number; mode: string }, canary: boolean) => jobFrom(env, row, canary, now, Math.max(1_000, Math.min(PLAYER_JOB_MS, LEASE_ANSWER_MS - (clock() - began))));
  const dials = await replayDials(env, now);
  if (dials.playerReplays <= 0 || shareOf(account.id) >= dials.playerReplays) return off;
  // A hidden or banned account is leased nothing, and told only to ask later, as any account outside the share is.
  if (account.state !== 'active') return off;
  const replayer = await env.DB.prepare('SELECT stopped FROM player_replayers WHERE account = ?1').bind(account.id).first<{ stopped: number | null }>();
  if (replayer?.stopped) return off;
  // Churning leases to fish for one run (HOR-8447's review): an app that gives up or lets lapse too many, or asks too
  // often, in the last hour waits.
  const hour = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(state IN ('dropped', 'lapsed')) AS gone, MIN(leased) AS first FROM player_leases WHERE player = ?1 AND leased >= ?2")
    .bind(account.id, now - HOUR)
    .first<{ n: number; gone: number | null; first: number | null }>();
  if ((hour?.gone ?? 0) >= DROPS_AN_HOUR) return off;
  // An app that replayed LEASES_AN_HOUR in the hour (each ~20 s, 28 Nov, live) asks again as its first leaves the hour,
  // not an hour on: the cap holds as it did, without an hour's idle after it.
  if ((hour?.n ?? 0) >= LEASES_AN_HOUR) return { none: true, again: Math.min(AGAIN_OFF_S, Math.max(AGAIN_NEXT_S, Math.ceil(((hour?.first ?? now) + HOUR - now) / 1000) + 1)) };
  await lapse(env, now);
  // The builds it may be leased: its own, and where it fetches kits each build with one served (the kit named with the job).
  const builds = await leaseBuilds(env, build, kits, now);
  // As many leases an app as the cores it says it uses (`slots`, SLOTS_MOST at most). An app asks only with a core free
  // (desktop/replays.ts), so one asking with that many out holds fewer than the server wrote: its app restarted, or the
  // lease's answer never reached it (HOR-9127: the app gave up on the ask and the server wrote the lease all the same,
  // 9,049 of 15,897 leases in three hours of 5 Dec). Its oldest is handed to it again, the same lease, hidden tick and
  // held-back batches, and the job loses nothing. Given up as before (HOR-8829) only where it can't be: a canary's, one
  // nearly lapsed, a job no longer open or no longer one this app may play.
  const most = Math.max(1, Math.min(SLOTS_MOST, Math.floor(slots) || 1));
  const { results: mine } = await env.DB.prepare("SELECT lease, job, canary, due FROM player_leases WHERE player = ?1 AND state = 'out' ORDER BY leased, rowid").bind(account.id).all<{ lease: string; job: string; canary: number; due: number }>();
  // An app that names the leases it's playing (`held`, HOR-9129): those out it doesn't name are the ones it never got,
  // each handed again in turn whatever its slots, and none it holds is ever handed again or given up. Holding all its
  // slots, it's told to ask again soon. An older app's ask names none: its oldest past its slots, as above.
  const kept = held ? new Set(held) : null;
  if (kept && mine.filter((l) => kept.has(l.lease)).length >= most) return soon;
  const orphans = kept ? mine.filter((l) => !kept.has(l.lease)) : mine.slice(0, Math.max(0, mine.length - most + 1));
  for (const l of orphans) {
    let why = 'its app asked again';
    if (!l.canary && l.due - now >= AGAIN_LEAST_MS) {
      const row = await env.DB.prepare("SELECT job, account, created, mode, hidden, blinds FROM player_jobs WHERE job = ?1 AND state = 'open'").bind(l.job).first<{ job: string; account: string; created: number; mode: string; hidden: number; blinds: string }>();
      if (row) {
        if (late()) return soon;
        const job = await jobOf(row, false);
        // Its object busy, or the ask out of time: the lease stands, and the app asks again soon.
        if (job === 'busy' || late()) return soon;
        const blinds = job && builds.has(job.build) && job.data === data ? blindIndexes(job, JSON.parse(row.blinds) as [number, number][]) : null;
        if (job && blinds?.length) {
          // Its time set to now (past its own, where they're the same), so the app's next ask past its cores hands it
          // the next oldest, never this one twice running. Only while it's still out: a verdict or a sweep that came in
          // the meantime stands.
          const again = await env.DB.prepare("UPDATE player_leases SET leased = MAX(?2, leased + 1) WHERE lease = ?1 AND state = 'out'").bind(l.lease, now).run();
          if (!again.meta.changes) continue;
          const kit = builds.get(job.build);
          return { lease: l.lease, job: forPlayer(job, l.lease, row.hidden, blinds), due: l.due, ...(kit && { kit }) };
        }
        // No longer a job its object hands out, or its ticks gone: the box's. Another build or data than this app plays
        // now: given up as before.
        if (!job || (builds.has(job.build) && job.data === data)) why = 'no longer a job to hand out';
      }
    }
    // Only a lease still out (a verdict that came in the meantime is kept: 10 such leases in three hours of 5 Dec).
    const gone = await env.DB.prepare("UPDATE player_leases SET state = 'dropped' WHERE lease = ?1 AND state = 'out'").bind(l.lease).run();
    if (gone.meta.changes && !l.canary) await (why === 'its app asked again' ? lose(env, l.job, why, now) : toBox(env, l.job, why, now));
  }
  // Those builds as a query's IN list, its placeholders from ?`first` on (bound by `...buildIds`): a list of values its
  // index searches as it does one, where json_each's rows would be scanned (HOR-8519 holds each query to its index).
  const buildIds = [...builds.keys()];
  const inBuilds = (first: number) => buildIds.map((_, i) => `?${first + i}`).join(', ');
  // This app among those asking lately: a job's second lease is drawn from them (`draw`), on the job's build or, where it
  // fetches kits (`kits`, migration 0030), any build with a kit. Written again only where its network, build, data or
  // kits changed, or its time is ASKER_STALE_MS old (HOR-8536: each ask wrote 3 rows), so it stays in the pool's window
  // (POOL_WINDOW_MS) while it asks.
  await env.DB.prepare(
    `INSERT INTO player_askers (account, net, build, data, at, kits) VALUES (?1, ?2, ?3, ?4, ?5, ?7)
     ON CONFLICT (account) DO UPDATE SET net = excluded.net, build = excluded.build, data = excluded.data, at = excluded.at, kits = excluded.kits
     WHERE player_askers.net != excluded.net OR player_askers.build != excluded.build OR player_askers.data != excluded.data OR player_askers.kits IS NOT excluded.kits OR player_askers.at <= excluded.at - ?6`,
  )
    .bind(account.id, net, build, data, now, ASKER_STALE_MS, kits ? 1 : 0)
    .run();
  /**
   * The lease written and the job as the app gets it, or null where it wasn't written. The app is asked for `hidden` and
   * the held-back batches `blinds` exactly as the job's row keeps them (`kept`, the row's `blinds`; a canary's row for a
   * canary), and the lease is written only where the row holds those very ticks (HOR-8498: two apps asking at once each
   * wrote a first lease, the second with ticks its row never kept, and the server held its honest checksums against the
   * row's). A real job's lease only as its first (`second` false: none of its leases stands) or its second (one does):
   * never a third standing, never two to one account, a lease it lost before counted too (HOR-8829). `claim`: a first
   * lease's row of the job, written in the same batch (INSERT OR IGNORE: an existing row is kept as it is; an `again`
   * row opened, its ticks kept); `claimed` says whether it was. A canary's leases are counted by its own row (`leases`),
   * claimed before this is called.
   */
  /** A second lease's wait: 1 to 2 minutes from the first (a third's from the second, HOR-9052). */
  const readyAt = () => now + SECOND_LEAST_MS + Math.floor(rng() * SECOND_SPREAD_MS);
  const give = async (jobId: string, job: ReplayJob, hidden: number, blinds: number[], kept: string, canary: boolean, standing: number, claim?: D1PreparedStatement): Promise<{ answer: LeaseAnswer | null; claimed: boolean }> => {
    const second = standing > 0;
    const id = leaseId(rng);
    const minutes = job.batches.reduce((n, b) => n + b.count, 0) / 1800;
    const due = now + Math.min(LEASE_MOST_MS, LEASE_LEAST_MS + minutes * 30_000);
    const holds = canary
      ? 'SELECT 1 FROM replay_canaries k WHERE k.job = ?2 AND k.hidden = ?8 AND k.blinds = ?9'
      : `SELECT 1 FROM player_jobs k WHERE k.job = ?2 AND k.state = 'open' AND k.hidden = ?8 AND k.blinds = ?9
           AND (SELECT COUNT(*) FROM player_leases l WHERE l.job = ?2 AND l.canary = 0 AND l.state IN ('out', 'back')) = ?10`;
    const statements = [
      // A first lease's: the leases of the job's row before this one (the hourly sweep deletes a settled row two days on
      // and offers its job again, its leases going as they age: 28 Nov, live, every first lease of such a job was refused
      // for them, ~2,000 a day "its first lease not written"). Only where it has no row: never an open one's.
      ...(claim ? [env.DB.prepare("DELETE FROM player_leases WHERE job = ?1 AND state != 'out' AND NOT EXISTS (SELECT 1 FROM player_jobs WHERE job = ?1)").bind(jobId), claim] : []),
      env.DB.prepare(
        `INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state, build) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'out', ?${canary ? 10 : 11}
         WHERE EXISTS (${holds}) AND NOT EXISTS (SELECT 1 FROM player_leases l WHERE l.job IN (?2, ?2 || '${MADE}') AND l.player = ?3)`,
      ).bind(id, jobId, account.id, canary ? 1 : 0, net, now, due, hidden, kept, ...(canary ? [] : [standing]), job.build),
      env.DB.prepare('INSERT INTO player_replayers (account, leases, since) SELECT ?1, 1, ?3 WHERE EXISTS (SELECT 1 FROM player_leases WHERE lease = ?2) ON CONFLICT (account) DO UPDATE SET leases = leases + 1, since = COALESCE(since, excluded.since)').bind(account.id, id, now),
      // Its second lease out: `second_for` the app that has it, `second_by` null, so no draw reads the job again (HOR-8519).
      // A job of three apps (HOR-9052, `need`) with its third still to come: drawable again after a second wait.
      ...(second && !canary
        ? [
            env.DB.prepare(`UPDATE player_jobs SET second_for = CASE WHEN ?4 + 1 < ${needSql('player_jobs', dials)} THEN NULL ELSE ?3 END, second_by = NULL, ready = CASE WHEN ?4 + 1 < ${needSql('player_jobs', dials)} THEN ?5 ELSE ready END WHERE job = ?1 AND EXISTS (SELECT 1 FROM player_leases WHERE lease = ?2)`).bind(
              jobId,
              id,
              account.id,
              standing,
              readyAt(),
            ),
          ]
        : []),
      // A job with a row here is no longer one waiting for players: marked so their waiting index leaves it out (HOR-8519).
      ...(claim ? [env.DB.prepare('UPDATE replay_waiting SET players = 1 WHERE job = ?1').bind(jobId)] : []),
    ];
    const done = await env.DB.batch(statements);
    const claimed = !!claim && (done[1].meta.changes ?? 0) > 0;
    if (!(done[claim ? 2 : 0].meta.changes ?? 0)) return { answer: null, claimed };
    const kit = builds.get(job.build);
    return { answer: { lease: id, job: forPlayer(job, id, hidden, blinds), due, ...(kit && { kit }) }, claimed };
  };
  // Each job past its wait for a second lease, none drawn for it yet (or the one drawn never came for it): one drawn at
  // random from the apps asking lately on its build and data, other accounts and other networks than its first lease's,
  // only where at least `player-pool` are (HOR-8447's re-audit: the next to ask was anyone's, and two friends alone in a
  // quiet hour were paired on the run they chose).
  const pool = Math.max(1, dials.playerPool);
  // Never drawn (`second_for` null), or drawn for an app that never came for it (`second_by` past), each read from its
  // own index in `ready` order, so only those are read (HOR-8519: every open job of the build was, 2,500 rows a lease);
  // each build it may be leased on its own, as the index starts with its build and data. The first 5 of them all.
  // With a dial that asks established partners on (HOR-9052), the jobs whose partner must be established (three apps,
  // or a new app's standing lease with `player-reputation`) are read apart, their own first 5, so those none can partner
  // never keep the others out of the draw (the second review of 3 Dec: every job behind them waited half an hour).
  type Drawable = { job: string; account: string; build: string; ready: number; need: number };
  const reputation = dials.playerReputation > 0;
  const asksEstablished = reputation || dials.playerTopApps >= 3 || dials.refusedEscalate > 0 || dials.playerRefuse >= 3;
  const wantsEstablished = `(${needSql('j', dials)} >= 3 OR (${reputation ? 1 : 0} = 1 AND EXISTS (SELECT 1 FROM player_leases l LEFT JOIN player_replayers r ON r.account = l.player
       WHERE l.job = j.job AND l.canary = 0 AND l.state IN ('out', 'back')
         AND NOT (COALESCE(r.agreed, 0) >= ${ESTABLISHED_AGREED} AND COALESCE(r.audits, 0) >= ${ESTABLISHED_AUDITS} AND r.since IS NOT NULL AND r.since <= ${Math.floor(now - ESTABLISHED_MS)}))))`;
  const drawableOf = (never: boolean, which: string) => `SELECT j.job, j.account, j.build, j.ready, ${needSql('j', dials)} AS need FROM player_jobs j
     WHERE j.state = 'open' AND j.build = ?1 AND j.data = ?2 AND ${never ? 'j.second_for IS NULL' : 'j.second_for IS NOT NULL AND j.second_by < ?3'} AND j.ready <= ?3
       AND (SELECT COUNT(*) FROM player_leases l WHERE l.job = j.job AND l.state IN ('out', 'back')) BETWEEN 1 AND ${needSql('j', dials)} - 1 ${which}`;
  const groups = asksEstablished ? [`AND NOT ${wantsEstablished}`, `AND ${wantsEstablished}`] : [''];
  const drawable: Drawable[] = [];
  for (const which of groups) {
    const ofGroup: Drawable[] = [];
    for (const b of buildIds) {
      const { results } = await env.DB.prepare(`${drawableOf(true, which)} UNION ALL ${drawableOf(false, which)} ORDER BY ready LIMIT 5`)
        .bind(b, data, now)
        .all<Drawable>();
      ofGroup.push(...results);
    }
    drawable.push(...ofGroup.sort((x, y) => x.ready - y.ready).slice(0, 5));
  }
  drawable.sort((x, y) => x.ready - y.ready);
  // The apps asking lately on each build it may be leased and this data, none stopped, read once for every job drawn for
  // (HOR-8519: once a job, 2,400 rows each), each build by its index. A job's draw takes those on its build and, where its
  // build has a kit served (playerKits.ts), those that fetch kits; less its account and its leases' accounts and networks.
  // (An app on its own build alone reads its own build's: the kit apps on other builds are drawn as they ask themselves.)
  // With `player-reputation` on (HOR-9052), each app's record read with it (its primary key, a row each), so a job whose
  // standing lease is a new app's is drawn an established partner alone.
  /** A job of three apps (HOR-9052: a top 10 place's with `player-top-apps`, an escalated account's): established ones alone. */
  const records = reputation || dials.playerTopApps >= 3 || dials.refusedEscalate > 0 || dials.playerRefuse > 0;
  let asking: ({ account: string; net: string; build: string; kits: number | null } & Partial<Record_>)[] | null = null;
  const served = drawable.length ? await kitsServed(env, now) : new Map();
  for (const j of drawable) {
    if (late()) return soon;
    if (!asking) {
      const { results: stopped } = await env.DB.prepare('SELECT account FROM player_replayers WHERE stopped IS NOT NULL').all<{ account: string }>();
      const out = new Set(stopped.map((r) => r.account));
      asking = [];
      for (const b of buildIds) {
        const { results } = await env.DB.prepare(
          records
            ? 'SELECT a.account, a.net, a.build, a.kits, r.agreed, r.audits, r.since FROM player_askers a LEFT JOIN player_replayers r ON r.account = a.account WHERE a.build = ?1 AND a.data = ?2 AND a.at >= ?3'
            : 'SELECT a.account, a.net, a.build, a.kits FROM player_askers a WHERE a.build = ?1 AND a.data = ?2 AND a.at >= ?3',
        )
          .bind(b, data, now - POOL_WINDOW_MS)
          .all<{ account: string; net: string; build: string; kits: number | null } & Partial<Record_>>();
        asking.push(...results.filter((a) => !out.has(a.account)));
      }
    }
    const { results: had } = await env.DB.prepare(
      records
        ? 'SELECT l.player, l.net, l.canary, l.state, l.back, r.agreed, r.audits, r.since FROM player_leases l LEFT JOIN player_replayers r ON r.account = l.player WHERE l.job = ?1'
        : 'SELECT player, net FROM player_leases WHERE job = ?1',
    )
      .bind(j.job)
      .all<{ player: string; net: string; canary?: number; state?: string; back?: number | null } & Partial<Record_>>();
    const kitOk = served.has(j.build);
    // Its standing lease a new app's (HOR-9052): an established partner alone.
    const newBeside = reputation && had.some((l) => !l.canary && (l.state === 'out' || l.state === 'back') && !established(l as Record_, now));
    const askers = asking.filter((a) => (a.build === j.build || (kitOk && a.kits === 1)) && a.account !== j.account && !had.some((l) => l.player === a.account || l.net === a.net) && ((!newBeside && j.need < 3) || established(a as Record_, now)));
    if (askers.length < pool) {
      // Its partner must be established (HOR-9052) and none came in time: the box's, so it never waits for good. Its time
      // counted from its wait or its last verdict in, whichever is later, and never while an app still replays it (the
      // second review of 3 Dec: a lease runs up to LEASE_MOST_MS, and the box took a job its first app was playing).
      const since = Math.max(j.ready, ...had.filter((l) => l.state === 'back').map((l) => l.back ?? 0));
      if ((newBeside || j.need >= 3) && !had.some((l) => l.state === 'out') && now - since >= ESTABLISHED_WAIT_MS) await toBox(env, j.job, 'no established partner in time', now);
      continue;
    }
    const drawn = askers[Math.floor(rng() * askers.length)].account;
    await env.DB.prepare('UPDATE player_jobs SET second_for = ?2, second_by = ?3 WHERE job = ?1').bind(j.job, drawn, now + CLAIM_MS).run();
  }
  // A job drawn for this app: its second lease, the first written of those drawn for it (by their index, HOR-8519: as
  // the build's open jobs were read before).
  const second = await env.DB.prepare(
    `SELECT j.job, j.account, j.created, j.mode, j.hidden, j.blinds, (SELECT COUNT(*) FROM player_leases l WHERE l.job = j.job AND l.state IN ('out', 'back')) AS standing FROM player_jobs j
     WHERE j.state = 'open' AND j.second_for = ?1 AND j.second_by >= ?2 AND j.data = ?3 AND j.build IN (${inBuilds(4)})
       AND (SELECT COUNT(*) FROM player_leases l WHERE l.job = j.job AND l.state IN ('out', 'back')) BETWEEN 1 AND ${needSql('j', dials)} - 1
     ORDER BY j.rowid LIMIT 1`,
  )
    .bind(account.id, now, data, ...buildIds)
    .first<{ job: string; account: string; created: number; mode: string; hidden: number; blinds: string; standing: number }>();
  // Its object busy ('busy'): the job left as it is, drawn for this app till its claim lapses.
  if (late()) return soon;
  const secondJob = second ? await jobOf(second, false) : null;
  if (late()) return soon;
  if (second && secondJob !== 'busy') {
    const job = secondJob;
    const blinds = job && builds.has(job.build) && job.data === data ? blindIndexes(job, JSON.parse(second.blinds) as [number, number][]) : null;
    if (job && blinds?.length) {
      // Not written where its second lease is out already (this app asking twice at once): it looks on.
      const given = await give(second.job, job, second.hidden, blinds, second.blinds, false, second.standing);
      if (given.answer) return given.answer;
    } else await toBox(env, second.job, 'no longer a job to hand out', now);
  }

  // Now and then a canary, where one waits on this build and data, handed out as a real job is (HOR-8447's re-audit: to
  // any number of apps, each asked other ticks, a ring told it from a real job): to two apps at most, the second past its
  // wait and on another network, both asked the same ticks. Where none is handed, with `player-canary-made` on, one made
  // from a job waiting (HOR-9052, `madeCanary` below: on 3 Dec live handed none, the build having no refused run of a
  // hidden or banned account).
  let madeTurn = false;
  if (rng() < CANARY_SHARE) {
    madeTurn = dials.playerCanaryMade > 0;
    const canary = await env.DB.prepare(
      `SELECT c.job, c.account, c.created, c.mode, c.hidden, c.blinds, c.leases FROM replay_canaries c JOIN accounts a ON a.id = c.account
       WHERE c.data = ?1 AND c.account != ?2 AND a.state IN ('hidden', 'banned') AND c.build IN (${inBuilds(5)})
         AND (c.leases = 0 OR (c.leases = 1 AND c.ready <= ?3))
         AND NOT EXISTS (SELECT 1 FROM player_leases l WHERE l.job = c.job AND (l.player = ?2 OR l.net = ?4))
       ORDER BY RANDOM() LIMIT 1`,
    )
      .bind(data, account.id, now, net, ...buildIds)
      .first<{ job: string; account: string; created: number; mode: string; hidden: number | null; blinds: string | null; leases: number }>();
    const asked = canary && (await jobOf(canary, true));
    if (late()) return soon;
    const job = asked === 'busy' ? null : asked;
    if (canary && job && builds.has(job.build) && job.data === data) {
      if (canary.leases === 0) {
        const hidden = pickHidden(job, rng);
        const blinds = pickBlinds(job, rng);
        if (hidden !== null && blinds.length) {
          // Its ticks kept only where no other app's first lease of it kept theirs first (HOR-8498: two at once each wrote
          // theirs, and the first was asked ticks no longer kept); else this app is handed nothing of it.
          const kept = JSON.stringify(blindSums(job, blinds));
          const claimed = await env.DB.prepare('UPDATE replay_canaries SET hidden = ?2, blinds = ?3, ready = ?4, leases = 1 WHERE job = ?1 AND leases = 0').bind(canary.job, hidden, kept, readyAt()).run();
          const given = claimed.meta.changes ? await give(canary.job, job, hidden, blinds, kept, true, 0) : null;
          if (given?.answer) return given.answer;
        }
      } else if (canary.hidden !== null && canary.blinds) {
        const blinds = blindIndexes(job, JSON.parse(canary.blinds) as [number, number][]);
        // Its second lease, the ticks its first was asked: only where no other app took it in the meantime.
        const claimed = blinds?.length ? await env.DB.prepare('UPDATE replay_canaries SET leases = 2 WHERE job = ?1 AND leases = 1').bind(canary.job).run() : null;
        const given = blinds && claimed?.meta.changes ? await give(canary.job, job, canary.hidden, blinds, canary.blinds, true, 1) : null;
        if (given?.answer) return given.answer;
      }
    }
  }
  // A job waiting no player has had, under a top 10 place's work (TOP_PLACE_LEAST, HOR-8633: its priority says its place,
  // so the players' index reads the range as it reads any). A place 11 to 100's first (PLAYER_PLACE_BANDS, the owner's
  // 28 Nov: the players check every board's top 100). Then, at OLDEST_SHARE, one of the oldest of any kind and priority
  // (the owner's 28 Nov: nothing starves; migration 0034's index), else the endgame's first (ENDGAME_FIRST: the owner,
  // 22 Nov, Terror matters more than Normal-to-Hell leveling; 28 Nov, HOR-8727, The Siege's and Tools of the Trade's
  // too, each kind read by its own index, migration 0028's replay_waiting_players_kind), then any; the highest first, the oldest first among equals. One at random among the first PICK_AMONG of
  // every build it may be leased. Each build read on its own, by its index's order (migration 0026; the players' own
  // since 0028). Those players have had are marked (`players`), so the index never reads them (HOR-8519: thousands of rows
  // a lease read past them, each a job open or left to the box); the NOT EXISTS still holds for one waiting since before
  // its mark. A job back to players with none of its leases standing (`again`, HOR-8829) is unmarked, and read again.
  // (The oldest's priority is read with `+`, so its order's index, not the priority's, is the one searched.)
  const waitingOf = async (which: { least?: number; under: number; kind?: string; oldest?: boolean }) => {
    const rows: WaitingRow[] = [];
    for (const b of buildIds) {
      const { results } = await env.DB.prepare(
        `SELECT w.job, w.account, w.created, w.mode, w.build, w.data, w.priority, w.asked FROM replay_waiting w
         WHERE w.build = ?1 AND w.data = ?2 ${which.kind ? 'AND w.kind = ?8' : ''} AND w.account != ?3 AND ${which.oldest ? '+w.priority < ?4' : 'w.priority < ?4 AND w.priority >= ?7'} AND w.taken IS NULL AND w.ready IS NOT NULL AND w.players IS NULL
           AND w.job NOT LIKE '%:tail' AND (w.ticks IS NULL OR w.ticks <= ?5) AND NOT EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = w.job AND p.state != 'again')
         ORDER BY ${which.oldest ? 'w.asked' : 'w.priority DESC, w.asked'} LIMIT ?6`,
      )
        .bind(b, data, account.id, which.under, PLAYER_TICKS_MOST, PICK_AMONG, ...(which.oldest ? [] : [which.least ?? -1e9, ...(which.kind ? [which.kind] : [])]))
        .all<WaitingRow>();
      rows.push(...results);
    }
    return rows.sort((x, y) => (which.oldest ? 0 : y.priority - x.priority) || x.asked - y.asked).slice(0, PICK_AMONG);
  };
  /**
   * A canary made from a job waiting (HOR-9052, the `player-canary-made` dial; the plan's synthetic canaries): the job
   * as any lease of it would be, a hidden tick and its held-back batches picked, and one other batch's checksum changed
   * by a bit (`MADE`), so an honest replay parts there and only an app that never replays it calls it proven. Its lease
   * is a canary's (`canary` 1, its job `<job>#made`): never settled, never back to players, and the app never gets the
   * real job after (`give`), nor a made one of a job it had. Leased to this app alone; nothing of the real job changes.
   */
  const madeCanary = async (): Promise<LeaseAnswer | null> => {
    const rows = await waitingOf({ under: TOP_PLACE_LEAST });
    if (!rows.length) return null;
    const row = rows[Math.floor(rng() * rows.length)];
    if (await env.DB.prepare('SELECT 1 AS had FROM player_leases WHERE job IN (?1, ?2) AND player = ?3').bind(row.job, `${row.job}${MADE}`, account.id).first()) return null;
    const asked = await jobOf(row, false);
    if (!asked || asked === 'busy' || late() || !builds.has(asked.build) || asked.data !== data) return null;
    if (asked.batches.reduce((n, b) => n + b.count, 0) > PLAYER_TICKS_MOST) return null;
    const hidden = pickHidden(asked, rng);
    const blinds = pickBlinds(asked, rng);
    const others = asked.batches.map((b, i) => (b.sum !== null && !blinds.includes(i) ? i : -1)).filter((i) => i >= 0);
    if (hidden === null || !blinds.length || !others.length) return null;
    const changed = others[Math.floor(rng() * others.length)];
    const job: ReplayJob = { ...asked, batches: asked.batches.map((b, i) => (i === changed ? { ...b, sum: ((b.sum ?? 0) ^ (1 << Math.floor(rng() * 32))) >>> 0 } : b)) };
    const id = leaseId(rng);
    const minutes = job.batches.reduce((n, b) => n + b.count, 0) / 1800;
    const due = now + Math.min(LEASE_MOST_MS, LEASE_LEAST_MS + minutes * 30_000);
    const [written] = await env.DB.batch([
      env.DB.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state, build) SELECT ?1, ?2, ?3, 1, ?4, ?5, ?6, 'out', ?7 WHERE NOT EXISTS (SELECT 1 FROM player_leases l WHERE l.job = ?2 AND l.player = ?3)").bind(id, `${row.job}${MADE}`, account.id, net, now, due, job.build),
      env.DB.prepare('INSERT INTO player_replayers (account, leases, since) SELECT ?1, 1, ?3 WHERE EXISTS (SELECT 1 FROM player_leases WHERE lease = ?2) ON CONFLICT (account) DO UPDATE SET leases = leases + 1, since = COALESCE(since, excluded.since)').bind(account.id, id, now),
    ]);
    if (!written.meta.changes) return null;
    const kit = builds.get(job.build);
    return { lease: id, job: forPlayer(job, id, hidden, blinds), due, ...(kit && { kit }) };
  };
  if (madeTurn) {
    const made = await madeCanary();
    if (made) return made;
  }
  if (late()) return soon;
  /** Whether this app is established (HOR-9052), read once an ask. */
  let me: boolean | null = null;
  const amEstablished = async () => (me ??= established(await env.DB.prepare('SELECT agreed, audits, since FROM player_replayers WHERE account = ?1').bind(account.id).first<Record_>(), now));
  let waiting: WaitingRow[] = [];
  // With `player-top-apps` at 3 (HOR-9052), every top 10 place's work first, the ladder's too, to an established app
  // alone (three of them a job: `needNow`); else, with the `player-top-places` dial on (HOR-8811), a Terror board's or
  // The Siege's top 10 place first, two apps a job as any.
  if (dials.playerTopApps >= 3) {
    if (await amEstablished()) waiting = await waitingOf({ least: PLAYER_TOP_APPS_BAND[0], under: PLAYER_TOP_APPS_BAND[1] });
  } else if (dials.playerTopPlaces > 0) waiting = await waitingOf({ least: PLAYER_TOP_BAND[0], under: PLAYER_TOP_BAND[1] });
  for (const [least, under] of PLAYER_PLACE_BANDS) if (!waiting.length) waiting = await waitingOf({ least, under });
  if (!waiting.length && rng() < OLDEST_SHARE) waiting = await waitingOf({ under: TOP_PLACE_LEAST, oldest: true });
  if (!waiting.length) {
    const endgame: WaitingRow[] = [];
    for (const kind of ENDGAME_FIRST) endgame.push(...(await waitingOf({ under: TOP_PLACE_LEAST, kind })));
    waiting = endgame.sort((x, y) => y.priority - x.priority || x.asked - y.asked).slice(0, PICK_AMONG);
  }
  if (!waiting.length) waiting = await waitingOf({ under: TOP_PLACE_LEAST });
  /** Jobs were waiting: an app handed none of them asks again soon (AGAIN_NEXT_S), never in AGAIN_NONE_S. */
  const some = waiting.length > 0;
  /**
   * A job its account object no longer hands players (played or dropped since, proven, its account hidden: replays.ts
   * playerJob), or too short to hold a checksum back: never offered again, the box's (28 Nov, live: such rows, the
   * oldest, sat at the head of the players' order for days, and every app that drew one was told to ask again in ten
   * minutes). Its row as the box's (`why`), so the hourly sweep offers it again in two days as any; the next one tried.
   */
  const passBy = async (row: WaitingRow, build: string, why: string) => {
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, why, at, settled) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, '[]', 0, 'box', ?8, ?7, ?7)").bind(row.job, row.account, row.created, row.mode, build, data, now, why),
      // A job back to players (`again`, HOR-8829) passed by for good: its row the box's.
      env.DB.prepare("UPDATE player_jobs SET state = 'box', why = ?2, settled = ?3 WHERE job = ?1 AND state = 'again'").bind(row.job, why, now),
      // A top 10 place's job parked for players first (HOR-9102, replayer.ts forPlayersFirst): the box's pull at once, as
      // any job players hand back, never after the rest of its wait.
      env.DB.prepare('UPDATE replay_waiting SET players = 1, ready = CASE WHEN ?2 = 1 AND ready > ?3 AND priority >= ?4 AND priority < ?5 THEN ?3 ELSE ready END WHERE job = ?1').bind(
        row.job,
        dials.playerTopPlaces > 0 && dials.playerTopWait > 0 ? 1 : 0,
        now,
        PLAYER_TOP_BAND[0],
        PLAYER_TOP_BAND[1],
      ),
    ]);
  };
  // Another app's first lease of the job picked came first (HOR-8498: both read it waiting before either wrote): the next
  // one, FIRST_TRIES at most.
  let lost = false;
  for (let tries = 0; tries < FIRST_TRIES && waiting.length; tries++) {
    // Out of time (LEASE_ANSWER_MS): nothing more written, and the app asks again soon.
    if (late()) return soon;
    const [row] = waiting.splice(Math.floor(rng() * waiting.length), 1);
    // A job back to players (`again`, HOR-8829): its row's ticks, and never to an app that had a lease of it (passed
    // over, no try spent).
    const again = await env.DB.prepare("SELECT hidden, blinds, need, top, strict FROM player_jobs WHERE job = ?1 AND state = 'again'").bind(row.job).first<{ hidden: number; blinds: string } & NeedRow>();
    if (again && (await env.DB.prepare('SELECT 1 AS had FROM player_leases WHERE job = ?1 AND player = ?2').bind(row.job, account.id).first())) {
      tries--;
      continue;
    }
    const asked = await jobOf(row, false);
    // An object that answered past the ask's time: its job untouched, and the app asks again soon.
    if (late()) {
      lost = true;
      break;
    }
    // Its object busy: passed by for now (never to the box: it's still the players'), and every row of its account with
    // it for the rest of this ask, the next one tried in the time left (HOR-9167, 6 Dec, live: one account's object hung
    // for hours with its jobs at the head of the order, and ending the ask there left ~85% of asks with nothing).
    if (asked === 'busy') {
      lost = true;
      waiting = waiting.filter((w) => w.account !== row.account);
      continue;
    }
    const job = asked;
    if (!job) {
      await passBy(row, row.build, 'not a job for players now');
      continue;
    }
    // Its row says another build or data than the job's own (a row parked before migration 0026 noted them, filled by
    // deploy/online.md's backfill with the old build's usual data), or no ticks of a run past what players take: the row
    // set to the job's own, and the next one tried.
    const ticks = job.batches.reduce((n, b) => n + b.count, 0);
    if (job.build !== row.build || job.data !== row.data || ticks > PLAYER_TICKS_MOST) {
      await env.DB.prepare('UPDATE replay_waiting SET build = ?2, data = ?3, kind = ?4, ticks = ?5 WHERE job = ?1').bind(row.job, job.build, job.data, job.kind, ticks).run();
      continue;
    }
    const hidden = again ? again.hidden : pickHidden(job, rng);
    const blinds = again ? blindIndexes(job, JSON.parse(again.blinds) as [number, number][]) : pickBlinds(job, rng);
    if (again && !blinds?.length) {
      // Its ticks no longer in its job (never seen): the box's.
      await env.DB.prepare("UPDATE player_jobs SET state = 'box', why = 'no longer a job to hand out', settled = ?2 WHERE job = ?1 AND state = 'again'").bind(row.job, now).run();
      await env.DB.prepare('UPDATE replay_waiting SET players = 1 WHERE job = ?1').bind(row.job).run();
      continue;
    }
    if (hidden === null || !blinds?.length) {
      // Too short to hold a checksum back (one batch an act).
      await passBy(row, job.build, 'too short for players');
      continue;
    }
    // The job's row with this lease's ticks, kept where it has none yet (an `again` row opened with its own); the lease
    // written only where the row holds them.
    const kept = again ? again.blinds : JSON.stringify(blindSums(job, blinds));
    // Three apps, established all (HOR-9052): a top 10 place's work with `player-top-apps` at 3, or an escalated
    // account's (`refused-escalate`, the account object's `strict`). Never this app's where it isn't established.
    const kind = again ? { top: again.top ?? 0, strict: again.strict ?? 0 } : kindOf(row.priority, job, dials);
    const need = needNow(again ?? { need: 2, ...kind }, dials);
    if (need >= 3 && !(await amEstablished())) continue;
    const claim = again
      ? env.DB.prepare("UPDATE player_jobs SET state = 'open', why = NULL, settled = NULL, ready = ?2, second_for = NULL, second_by = NULL WHERE job = ?1 AND state = 'again'").bind(row.job, readyAt())
      : env.DB.prepare("INSERT OR IGNORE INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, at, top, strict) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'open', ?10, ?11, ?12)").bind(row.job, row.account, row.created, row.mode, job.build, data, hidden, kept, readyAt(), now, kind.top, kind.strict);
    const given = await give(row.job, job, hidden, blinds, kept, false, 0, claim);
    if (given.answer) return given.answer;
    if (given.claimed) {
      // Its row written and no lease (never seen): an open row with none would keep it from the box's pull for good.
      await lose(env, row.job, FIRST_NOT_WRITTEN, now);
      continue;
    }
    // The row was there: another app's first lease of it, with its own ticks. This app is handed the row's ticks only as
    // the job's second lease, where it's the app drawn for it (never at once: the wait and the draw are what keep a pair
    // from choosing itself); else nothing of it.
    const stored = await env.DB.prepare(
      "SELECT hidden, blinds, (SELECT COUNT(*) FROM player_leases l WHERE l.job = ?1 AND l.state IN ('out', 'back')) AS standing FROM player_jobs WHERE job = ?1 AND state = 'open' AND ready <= ?2 AND second_for = ?3 AND second_by >= ?2",
    )
      .bind(row.job, now, account.id)
      .first<{ hidden: number; blinds: string; standing: number }>();
    const storedBlinds = stored ? blindIndexes(job, JSON.parse(stored.blinds) as [number, number][]) : null;
    if (stored && storedBlinds?.length && stored.standing > 0) {
      const again = await give(row.job, job, stored.hidden, storedBlinds, stored.blinds, false, stored.standing);
      if (again.answer) return again.answer;
    }
    lost = true;
  }
  // Beaten to a job, or handed none of those waiting, it asks again soon: there are jobs.
  return { none: true, again: lost || some ? AGAIN_NEXT_S : AGAIN_NONE_S };
}

/**
 * Whether every app's replay parted at one act, tick and reason (HOR-8634), and at one world checksum there where any
 * says it (HOR-9052's phase 2: `parted.sum`, none from today's apps).
 */
export function partedAll(vs: readonly ReplayVerdict[]): boolean {
  const [p] = vs.map((v) => v.parted);
  if (!p || vs.some((v) => !v.parted)) return false;
  const sumOf = (v: ReplayVerdict) => (v.parted as { sum?: number } | null)?.sum;
  return vs.every((v) => v.parted!.act === p.act && v.parted!.tick === p.tick && v.parted!.why === p.why && sumOf(v) === sumOf(vs[0]));
}

/** What an app's verdict did: kept, or why not. */
export type ReportAnswer = { ok: true; again: number } | { error: 'unknown' | 'lapsed' };

/** An app's verdict on its lease (POST /v1/replays/lease/<id>), then the job settled where both are in. */
export async function report(env: Env, account: Account, id: string, verdict: ReplayVerdict, now: number, rng: () => number = Math.random): Promise<ReportAnswer> {
  const row = await env.DB.prepare('SELECT lease, job, player, canary, due, state FROM player_leases WHERE lease = ?1').bind(id).first<{ lease: string; job: string; player: string; canary: number; due: number; state: string }>();
  if (!row || row.player !== account.id) return { error: 'unknown' };
  if (row.state !== 'out' || now > row.due) return { error: 'lapsed' };
  // Only a lease still out (HOR-9127): one given up or lapsed in the meantime stays so, and the app is told.
  const kept = await env.DB.prepare("UPDATE player_leases SET state = 'back', verdict = ?2, back = ?3 WHERE lease = ?1 AND state = 'out'").bind(id, JSON.stringify(verdict), now).run();
  if (!kept.meta.changes) return { error: 'lapsed' };
  if (row.canary) {
    // A run the box refused at a checksum, of a hidden or banned account, called proven: this app's verdicts aren't the
    // box's (a modified client replaying with its mod, or one that never replays).
    // A made one (HOR-9052): a waiting run with a checksum changed, which no replay of it meets.
    const made = row.job.endsWith(MADE);
    if (saysProven(verdict)) await stopApp(env, account.id, 'canary', runOf(row.job), made ? `its app called a run made to part proven (made canary ${runOf(row.job)}, lease ${id})` : `its app called a refused run proven (canary ${runOf(row.job)}, lease ${id})`, now);
    return { ok: true, again: AGAIN_NEXT_S };
  }
  await settle(env, row.job, now, rng);
  return { ok: true, again: AGAIN_NEXT_S };
}

/** An app gives its lease up (a run began, the player's frames slowed, the app's closing): the job back to players or the box's (`lose`). */
export async function drop(env: Env, account: Account, id: string, now: number): Promise<void> {
  const row = await env.DB.prepare("SELECT job, player, canary FROM player_leases WHERE lease = ?1 AND state = 'out'").bind(id).first<{ job: string; player: string; canary: number }>();
  if (!row || row.player !== account.id) return;
  // Only a lease still out (HOR-9127): a verdict that came in the meantime is kept.
  const gone = await env.DB.prepare("UPDATE player_leases SET state = 'dropped' WHERE lease = ?1 AND state = 'out'").bind(id).run();
  if (gone.meta.changes && !row.canary) await lose(env, row.job, 'a lease given up', now);
}

/**
 * Job `job` settled once both its apps' verdicts are in (the module's header): proven through its account object, left
 * for the box's audit, or the box's. What it came to, or null while it waits for the second.
 */
export async function settle(env: Env, job: string, now: number, rng: () => number = Math.random): Promise<string | null> {
  const pj = await env.DB.prepare("SELECT job, account, created, mode, hidden, blinds, need, top, strict FROM player_jobs WHERE job = ?1 AND state = 'open'")
    .bind(job)
    .first<{ job: string; account: string; created: number; mode: string; hidden: number; blinds: string } & NeedRow>();
  if (!pj) return null;
  // Read before its need: a dial set back to its default lets go of the jobs it raised (`needNow`).
  const dials = await replayDials(env, now);
  // Every app's verdict in: two, or three for a job that needs them (HOR-9052, `need`), each set against the first.
  const { results: back } = await env.DB.prepare("SELECT player, verdict FROM player_leases WHERE job = ?1 AND canary = 0 AND state = 'back' ORDER BY back").bind(job).all<{ player: string; verdict: string }>();
  const need = needNow(pj, dials);
  if (back.length < need) return null;
  const apps = back.slice(0, need);
  const vs = apps.map((l) => JSON.parse(l.verdict) as ReplayVerdict);
  const [va] = vs;
  const blinds = JSON.parse(pj.blinds) as [number, number][];
  const blindsOk = (v: ReplayVerdict) => blinds.length > 0 && blinds.every(([tick, sum]) => (v.sums?.[String(tick)] ?? null) === sum);
  /** A held-back batch's tick named with a checksum the run never sent there: what no honest replay asked for it says. */
  const blindsWrong = (v: ReplayVerdict) => blinds.some(([tick, sum]) => v.sums?.[String(tick)] !== undefined && v.sums[String(tick)] !== sum);
  /**
   * Held-back batches both apps, each proving the run, name with one checksum the run never sent there (HOR-8533, live
   * 23 Nov): two replays apart from each other agreeing say the run's own client (or our checksum) is off, not the apps.
   */
  const agreedAgainst = vs.every(saysProven)
    ? blinds.filter(([tick, sum]) => {
        const named = va.sums?.[String(tick)];
        return named !== undefined && named !== sum && vs.every((v) => v.sums?.[String(tick)] === named);
      })
    : [];
  /** A held-back tick named with a checksum not the run's that the other app doesn't name with it: this app's alone. */
  const wrongAlone = (v: ReplayVerdict) => blinds.some(([tick, sum]) => v.sums?.[String(tick)] !== undefined && v.sums[String(tick)] !== sum && !agreedAgainst.some(([t]) => t === tick));
  const hiddenA = va.sums?.[String(pj.hidden)];
  /**
   * Both replays parted at one act, tick and reason (HOR-8634: 6,762 of 6,771 "not both proven" jobs on 24-25 Nov, the
   * box refusing them as well): the apps agree, the run doesn't replay. Kept apart from a split, the job's why says which.
   */
  const partedAlike = partedAll(vs);
  const apart = [...new Set(vs.slice(1).flatMap((v) => verdictsApart(va, v)))];
  const why = !vs.every(saysProven)
    ? partedAlike
      ? need > 2 ? 'all parted alike' : 'both parted alike'
      : need > 2 ? 'not all proven' : 'not both proven'
    : !vs.every(blindsOk)
      ? vs.some(blindsWrong)
        ? 'a held-back checksum not the run’s'
        : 'a held-back checksum not named'
      : hiddenA === undefined || vs.some((v) => v.sums?.[String(pj.hidden)] !== hiddenA)
        ? 'the hidden checksums differ'
        : apart.length
          ? `the verdicts differ (${apart.join(', ')})`
          : null;
  if (why && partedAlike && dials.playerRefuse > 0) {
    const refused = await refuseByPlayers(env, pj, apps, va, need, dials, now, rng);
    if (refused) return refused;
  }
  if (why) {
    // A proven verdict that names a held-back batch's tick with a checksum the run never sent there is no honest
    // replay's (an honest run's batch meets its own tick): counted, and an app that does it APART_MOST times gets no more
    // jobs. One that leaves a held-back tick out, naming right those it names, was asked other ticks than the job's row
    // keeps: a fault of ours (HOR-8498), never counted against its app. A liar gains nothing by leaving them out: the job
    // is the box's all the same, as with a parting. Nor is one counted where the other app, proving it too, names the same
    // checksum there (`agreedAgainst`, HOR-8533): only an app apart from the other's verdict is.
    for (const [l, v] of apps.map((app, i) => [app, vs[i]] as const)) {
      if (!saysProven(v) || blindsOk(v)) continue;
      if (!blindsWrong(v)) {
        console.warn(`[players] ${l.player}: called ${runOf(job)} proven without the held-back ticks its row keeps (asked others: ours, not counted)`);
        continue;
      }
      if (!wrongAlone(v)) {
        console.warn(`[players] ${l.player}: called ${runOf(job)} proven with a held-back checksum not the run's, as the other app did (not counted)`);
        continue;
      }
      console.warn(`[players] ${l.player}: called ${runOf(job)} proven with a checksum not the run's`);
      await env.DB.prepare('UPDATE player_replayers SET apart = apart + 1 WHERE account = ?1').bind(l.player).run();
      const apart = await env.DB.prepare('SELECT apart, stopped FROM player_replayers WHERE account = ?1').bind(l.player).first<{ apart: number; stopped: number | null }>();
      if (apart && !apart.stopped && apart.apart >= APART_MOST) await stopApp(env, l.player, 'player-apart', runOf(job), `its app called ${apart.apart} runs proven with checksums they never sent (the last ${runOf(job)})`, now);
    }
    const left = await toBox(env, job, why, now);
    // Two apps agreeing against the run's own held-back checksum: a row for a moderator on the run's owner, once a job,
    // who looks (the box's verdict on the job is the run's answer). Nothing refuses, hides or marks anyone here.
    if (left && agreedAgainst.length) {
      const at = agreedAgainst.map(([tick, sum]) => `tick ${tick}: the run sent ${sum}, both apps ${va.sums?.[String(tick)]}`).join('; ');
      const reason = `two apps agreed against the run’s own held-back checksum (${at}), for a moderator`;
      console.warn(`[players] ${pj.account}: ${runOf(job)}: ${reason}`);
      await env.DB.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, 'replays', 'apps-against', ?2, ?3, ?4, ?5)").bind(now, pj.account, pj.mode, runOf(job), reason).run();
    }
    return 'box';
  }
  // Agreeing: now and then left for the box all the same, unseen by the apps (`auditSettled` reads what it says). With
  // `player-audit-async` on (HOR-9052), proven now and audited by the box after: the place counts at once.
  // A job of three apps (HOR-9052): a top 10 place's audited at `top-audit`, after (its place counts at once, its audit
  // over the samples: TOP_AUDIT_AFTER); an escalated account's always, and before it counts, as the box's alone was, a
  // top 10 place's too (the review of 3 Dec: its priority alone let an escalated account's top 10 place count first).
  // Each as its row says and its dial is now.
  const strict = !!pj.strict && dials.refusedEscalate > 0;
  const top = !strict && !!pj.top && dials.playerTopApps >= 3;
  const audited = strict || (top ? rng() < dials.topAudit : rng() < dials.playerAudit);
  if (audited && (strict || (!top && dials.playerAuditAsync <= 0))) {
    await env.DB.prepare("UPDATE player_jobs SET state = 'audit', settled = ?2 WHERE job = ?1").bind(job, now).run();
    return 'audit';
  }
  // The account object judges it as the box's verdict, taken only where it proves the job.
  const { sums: _sums, cpuSeconds: _cpu, processJob: _pj, heapMB: _heap, parts: _parts, ...played } = va;
  const verdict: ReplayVerdict = { ...played, v: JOB_VERSION, id: job, place: 'players' };
  const told = await askAccount(env, { op: 'replayVerdict', verdict, players: true, ...(audited && { audit: top ? ('top' as const) : (true as const) }), account: { id: pj.account, created: pj.created }, mode: pj.mode as Mode, now });
  const judged = told.ok ? ((await told.json()) as { judged?: string }).judged : null;
  if (judged === 'proven' && audited) {
    // Proven and counted; its job sent again as the box's audit by its object (replays.ts auditLater), so its note in D1
    // stays. The apps' agreements count once the box agrees (`auditSettled`), as an audit's always did.
    await env.DB.prepare("UPDATE player_jobs SET state = 'audit-after', settled = ?2 WHERE job = ?1").bind(job, now).run();
    console.log(JSON.stringify({ replay: job, place: 'players', judged, audit: 'after' }));
    return 'audit-after';
  }
  if (judged === 'proven') {
    await env.DB.batch([
      env.DB.prepare("UPDATE player_jobs SET state = 'proven', settled = ?2 WHERE job = ?1").bind(job, now),
      env.DB.prepare(`UPDATE player_replayers SET agreed = agreed + 1 WHERE account IN (${apps.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...apps.map((l) => l.player)),
    ]);
    // No longer waiting: its note in D1 forgotten, so no pull sends it to the box (HOR-8473); a message for it found late
    // parks nothing and plays nothing (replayCost.ts park, replays.ts job).
    await forgetJob(env, job);
    console.log(JSON.stringify({ replay: job, place: 'players', judged }));
    return 'proven';
  }
  await toBox(env, job, `the account object answered ${judged ?? told.status}`, now);
  return 'box';
}

/**
 * Every app of a job parting alike, with the `player-refuse` dial on (HOR-9052, decision 3 of the plan; HOR-8634: the
 * box refused 6,762 of 6,771 such jobs): fewer apps than the dial asks, the job is drawn another established one (its
 * `need` raised, its standing leases kept: `lease` draws the next as it draws a third); as many, and drawn for the box's
 * audit at `player-refuse-audit`, its account object notes their refusal and sends the job to the box first
 * (replays.ts `verdict`: nothing refused, hidden or counted till the box's audit says so, the review of 3 Dec), and the
 * box's verdict on it is the run's (`auditSettled`: the box proving it counts against every app). Null where it isn't
 * drawn for the audit or the object didn't note it: the box's, as before. Today's apps say the numbers and parts where
 * they parted, not the world's checksum there (`parted.sum`, phase 2).
 */
async function refuseByPlayers(
  env: Env,
  pj: { job: string; account: string; created: number; mode: string },
  apps: { player: string }[],
  va: ReplayVerdict,
  need: number,
  dials: { playerRefuse: number; playerRefuseAudit: number },
  now: number,
  rng: () => number,
): Promise<string | null> {
  const job = pj.job;
  if (need < dials.playerRefuse) {
    const raised = await env.DB.prepare("UPDATE player_jobs SET need = ?2, ready = ?3, second_for = NULL, second_by = NULL WHERE job = ?1 AND state = 'open' AND need < ?2")
      .bind(job, dials.playerRefuse, now + SECOND_LEAST_MS + Math.floor(rng() * SECOND_SPREAD_MS))
      .run();
    return raised.meta.changes ? 'another' : null;
  }
  // Not drawn for the audit: the box's as any job two apps parted alike on (a refusal needs the box's word, so a share
  // under 1 leaves the rest to it as before).
  if (!(rng() < dials.playerRefuseAudit)) return null;
  const { sums: _sums, cpuSeconds: _cpu, processJob: _pj, heapMB: _heap, parts: _parts, ...played } = va;
  const verdict: ReplayVerdict = { ...played, v: JOB_VERSION, id: job, place: 'players' };
  const told = await askAccount(env, { op: 'replayVerdict', verdict, players: true, refuse: apps.length, audit: true, account: { id: pj.account, created: pj.created }, mode: pj.mode as Mode, now });
  const judged = told.ok ? ((await told.json()) as { judged?: string }).judged : null;
  if (judged !== 'refused') return null;
  // Its object sent it again as the box's audit: its row stays, as an audited proof's does.
  const kept = await env.DB.prepare("UPDATE player_jobs SET state = 'refuse-after', why = ?2, settled = ?3 WHERE job = ?1 AND state = 'open'").bind(job, `${apps.length} apps parted alike`, now).run();
  console.log(JSON.stringify({ replay: job, place: 'players', judged, audit: 'after' }));
  return kept.meta.changes ? 'refuse-after' : null;
}

/**
 * The box's verdict on a job two apps agreed on and left for its audit (replayer.ts tell, each judged verdict): the box
 * agreeing counts for both; the box refusing it at a checksum stops both apps (two honest replays can't both meet every
 * checksum the run sent and its hidden one where the box parts), with a moderator's row; a refusal on its claims alone,
 * which no app can see, changes nothing of theirs.
 */
export async function auditSettled(env: Env, job: string, verdict: ReplayVerdict, judged: string | undefined, now: number): Promise<void> {
  // Its place waiting on the audit (`audit`), or counted already and audited after (`audit-after`, HOR-9052): the box's
  // refusal takes that place back in the account object, as any refusal does.
  const pj = await env.DB.prepare("SELECT job, state FROM player_jobs WHERE job = ?1 AND state IN ('audit', 'audit-after', 'refuse-after')").bind(job).first<{ job: string; state: string }>();
  if (!pj || (judged !== 'proven' && judged !== 'refused')) return;
  const { results } = await env.DB.prepare("SELECT player FROM player_leases WHERE job = ?1 AND canary = 0 AND state = 'back'").bind(job).all<{ player: string }>();
  const players = results.map((r) => r.player);
  // A run players' apps refused (HOR-9052, `player-refuse`): the box refusing it too counts for every app; the box
  // proving it (their refusal taken back in its object) counts against each, stopped at AUDIT_APART_MOST.
  if (pj.state === 'refuse-after') {
    if (judged === 'refused') {
      await env.DB.prepare("UPDATE player_jobs SET state = 'audited', settled = ?2 WHERE job = ?1").bind(job, now).run();
      for (const p of players) await env.DB.prepare('UPDATE player_replayers SET agreed = agreed + 1, audits = audits + 1 WHERE account = ?1').bind(p).run();
      return;
    }
    await env.DB.prepare("UPDATE player_jobs SET state = 'box', why = 'the box proved what the apps refused', settled = ?2 WHERE job = ?1").bind(job, now).run();
    await auditApart(env, players, job, (n) => `its app and ${players.length - 1} others refused ${runOf(job)} alike, which the box proved; ${n} such`, now);
    return;
  }
  if (judged === 'proven') {
    await env.DB.prepare("UPDATE player_jobs SET state = 'audited', settled = ?2 WHERE job = ?1").bind(job, now).run();
    for (const p of players) await env.DB.prepare('UPDATE player_replayers SET agreed = agreed + 1, audits = audits + 1 WHERE account = ?1').bind(p).run();
    return;
  }
  await env.DB.prepare("UPDATE player_jobs SET state = 'box', why = ?2, settled = ?3 WHERE job = ?1").bind(job, verdict.parted ? 'the box refused what both apps proved' : 'the box refused it on its claims', now).run();
  if (!verdict.parted) return;
  const parted = verdict.parted.why;
  await auditApart(env, players, job, (n) => `its app and another agreed on ${runOf(job)} proven, which the box refused at a checksum (${parted}); ${n} such`, now);
}

/**
 * Apps that called a run proven which the box refused at a checksum (`auditSettled`; with `player-reputation` on,
 * `boxJudged` too): each counted (`audit_apart`) with a moderator's row, stopped only at AUDIT_APART_MOST, since one may
 * be the box's own fault.
 */
async function auditApart(env: Env, players: string[], job: string, says: (n: number) => string, now: number) {
  for (const p of players) {
    await env.DB.prepare('INSERT INTO player_replayers (account, audit_apart) VALUES (?1, 1) ON CONFLICT (account) DO UPDATE SET audit_apart = audit_apart + 1').bind(p).run();
    const n = (await env.DB.prepare('SELECT audit_apart, stopped FROM player_replayers WHERE account = ?1').bind(p).first<{ audit_apart: number; stopped: number | null }>()) ?? { audit_apart: 1, stopped: null };
    const why = says(n.audit_apart);
    if (n.audit_apart >= AUDIT_APART_MOST && !n.stopped) await stopApp(env, p, 'player-audit', runOf(job), why, now);
    else {
      console.warn(`[players] ${p}: ${why}`);
      await env.DB.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, 'replays', 'player-audit', ?2, NULL, ?3, ?4)").bind(now, p, runOf(job), why).run();
    }
  }
}

/**
 * What the box found of a job players left to it (HOR-9052 phase 0, replayer.ts tell, each judged verdict): kept on its
 * row, once, so `playersNow` reads the box's agreement with each reason players gave it up for (above all two apps that
 * both parted alike, HOR-8634). Nothing decides anything by it.
 */
export async function boxJudged(env: Env, job: string, judged: string | undefined, verdict?: ReplayVerdict, now = Date.now()): Promise<void> {
  if (judged !== 'proven' && judged !== 'refused') return;
  const kept = await env.DB.prepare("UPDATE player_jobs SET box_judged = ?2 WHERE job = ?1 AND state = 'box' AND box_judged IS NULL").bind(job, judged).run();
  // With `player-reputation` on (HOR-9052): the box refusing at a checksum a job an app called proven counts against
  // that app as an audit's refusal does (an app that parted where the box proved isn't: honest engines differ).
  if (!kept.meta.changes || judged !== 'refused' || !verdict?.parted || (await replayDials(env, now)).playerReputation <= 0) return;
  const { results } = await env.DB.prepare("SELECT player, verdict FROM player_leases WHERE job = ?1 AND canary = 0 AND state = 'back'").bind(job).all<{ player: string; verdict: string | null }>();
  const said = results.filter((l) => l.verdict && saysProven(JSON.parse(l.verdict) as ReplayVerdict)).map((l) => l.player);
  const parted = verdict.parted.why;
  if (said.length) await auditApart(env, said, job, (n) => `its app called ${runOf(job)} proven, which the box refused at a checksum (${parted}); ${n} such`, now);
}

/** How long the hourly counts of the apps asking are kept (HOR-9052 phase 0). */
export const PLAYER_HOURS_KEPT_MS = 30 * 24 * HOUR;

/**
 * The apps asking for jobs now (within POOL_WINDOW_MS), a count a build, kept for the hour (HOR-9052 phase 0, the hourly
 * sweep): a job's pool, the N of the plan's collusion odds, read over days to find the quietest hour.
 */
async function noteHour(env: Env, now: number): Promise<void> {
  const hour = Math.floor(now / HOUR) * HOUR;
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO player_hours (hour, build, askers, kits) SELECT ?1, build, COUNT(*), COALESCE(SUM(kits = 1), 0) FROM player_askers WHERE at >= ?2 GROUP BY build').bind(hour, now - POOL_WINDOW_MS),
    env.DB.prepare('DELETE FROM player_hours WHERE hour < ?1').bind(now - PLAYER_HOURS_KEPT_MS),
  ]);
}

/**
 * The open jobs no lease will come for, handed to the box as `toBox` does (HOR-9096, the hourly sweep): one with no lease
 * standing (`no lease standing`: live's 1,744 of 4 Dec, whose one lease the sweep deleted, and any `lose` left so), and
 * one with fewer leases standing than the apps it needs, none out and no partner drawn waiting to come, whose last lease
 * or verdict is PARTNER_WAIT_MS old (`no partner in time`). Neither is any app's (a first lease needs the job unmarked, a
 * partner a lease standing on a build apps ask on) nor the box's to pull while open. Read in one pass of the open jobs'
 * index, each job's leases by theirs (player_leases_job_state), STRANDED_MOST at most; each row written only where it's
 * still so (a lease written since keeps it the players').
 */
async function strandedToBox(env: Env, now: number): Promise<void> {
  const dials = await replayDials(env, now);
  const { results } = await env.DB.prepare(
    `SELECT job, standing FROM (SELECT j.job, j.ready, j.second_by, ${needSql('j', dials)} AS need,
         (SELECT COUNT(*) FROM player_leases l WHERE l.job = j.job AND l.canary = 0 AND l.state IN ('out', 'back')) AS standing,
         (SELECT COUNT(*) FROM player_leases l WHERE l.job = j.job AND l.canary = 0 AND l.state = 'out') AS out,
         (SELECT MAX(MAX(l.leased, COALESCE(l.back, 0))) FROM player_leases l WHERE l.job = j.job AND l.canary = 0) AS last
       FROM player_jobs j WHERE j.state = 'open')
     WHERE (standing = 0 AND MAX(ready, COALESCE(last, 0)) < ?1)
        OR (standing < need AND out = 0 AND (second_by IS NULL OR second_by < ?3) AND MAX(ready, COALESCE(last, 0)) < ?2)
     LIMIT ?4`,
  )
    .bind(now - CLAIM_MS, now - PARTNER_WAIT_MS, now, STRANDED_MOST)
    .all<{ job: string; standing: number }>();
  const kinds = [
    { why: 'no lease standing', jobs: results.filter((r) => r.standing === 0), still: "state IN ('out', 'back')" },
    { why: 'no partner in time', jobs: results.filter((r) => r.standing > 0), still: "state = 'out'" },
  ];
  for (const { why, jobs } of kinds) if (jobs.length) console.warn(`[players] ${jobs.length} open jobs to the box: ${why}`);
  const statements = kinds
    .filter((k) => k.jobs.length)
    .flatMap(({ why, jobs, still }) => {
      const list = JSON.stringify(jobs.map((r) => r.job));
      return [
        env.DB.prepare(
          `UPDATE player_jobs SET state = 'box', why = ?2, settled = ?3 WHERE job IN (SELECT value FROM json_each(?1)) AND state = 'open'
             AND NOT EXISTS (SELECT 1 FROM player_leases l WHERE l.job = player_jobs.job AND l.canary = 0 AND l.${still})`,
        ).bind(list, why, now),
        // Ready now, as `toBox` sets it: the next pull sends it in its turn.
        env.DB.prepare(
          "UPDATE replay_waiting SET ready = ?2 WHERE job IN (SELECT value FROM json_each(?1)) AND ready > ?2 AND EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = replay_waiting.job AND p.state = 'box' AND p.why = ?3 AND p.settled = ?2)",
        ).bind(list, now, why),
      ];
    });
  if (statements.length) await env.DB.batch(statements);
}

/**
 * The hourly sweep's: leases past their time lapsed, settled rows of more than two days gone (never an open job's leases:
 * HOR-9096), the open jobs no lease will come for the box's (`strandedToBox`), and the hour's apps asking counted.
 */
export async function sweepPlayerReplays(env: Env, now: number, part = PRUNE_PART, clock: () => number = Date.now): Promise<void> {
  await lapse(env, now);
  // A job a dial raised to three apps (HOR-9052) settled again as the dials are now: one set back to its default lets go
  // of it, and the verdicts it had are enough (the review of 3 Dec: they waited for a third app for good). Few rows: none
  // but while such a dial is on, read by the open jobs' index.
  try {
    const { results: raised } = await env.DB.prepare("SELECT job FROM player_jobs WHERE state = 'open' AND (need > 2 OR top = 1 OR strict = 1) LIMIT 200").all<{ job: string }>();
    for (const r of raised) await settle(env, r.job, now);
  } catch (error) {
    console.warn(`[players] the raised jobs not settled again: ${error instanceof Error ? error.message : String(error)}`);
  }
  // Never in the sweep's way: a Worker ahead of migration 0039 counts nothing.
  await noteHour(env, now).catch((error: unknown) => console.warn(`[players] the hour's apps asking not counted: ${error instanceof Error ? error.message : String(error)}`));
  const before = now - PLAYER_ROWS_KEPT_MS;
  // Rounds of PRUNE_PART rows a statement, while a round took a whole part and PRUNE_MS haven't gone (HOR-9281, 8 Dec,
  // live: 85k leases past their two days, ~1 GB, one round an hour falling behind): each round its own batch, so the
  // players' writes go between them.
  const began = clock();
  for (let round = 0; round < PRUNE_ROUNDS && (round === 0 || clock() - began < PRUNE_MS); round++) {
    const done = await env.DB.batch([
      // Never the leases of a job still open or waiting on the box's audit, as the rows below (HOR-9096, 4 Dec, live: an
      // open job whose one lease went was no app's and never the box's, 1,744 of them). Each a row by its key; a canary's
      // job has none.
      env.DB.prepare(
        "DELETE FROM player_leases WHERE lease IN (SELECT l.lease FROM player_leases l WHERE l.state != 'out' AND l.leased < ?1 AND NOT EXISTS (SELECT 1 FROM player_jobs j WHERE j.job = l.job AND j.state IN ('open', 'audit', 'audit-after', 'refuse-after')) LIMIT ?2)",
      ).bind(before, part),
      // The leases of the rows that go below, whenever they were leased (a second lease minutes after its row; and 2,000
      // an hour fell behind ~2,500 leases an hour, 28 Nov, live): their job is offered again with no lease of its own.
      env.DB.prepare("DELETE FROM player_leases WHERE state != 'out' AND job IN (SELECT job FROM player_jobs WHERE state NOT IN ('open', 'audit', 'audit-after', 'refuse-after') AND at < ?1 LIMIT ?2)").bind(before, part),
      // A job whose row goes is one players may have again, as before its mark (HOR-8519): the same rows, unmarked first.
      env.DB.prepare("UPDATE replay_waiting SET players = NULL WHERE job IN (SELECT job FROM player_jobs WHERE state NOT IN ('open', 'audit', 'audit-after', 'refuse-after') AND at < ?1 LIMIT ?2)").bind(before, part),
      env.DB.prepare("DELETE FROM player_jobs WHERE job IN (SELECT job FROM player_jobs WHERE state NOT IN ('open', 'audit', 'audit-after', 'refuse-after') AND at < ?1 LIMIT ?2)").bind(before, part),
    ]);
    // Another round only where a statement took a whole part: the rows due may not all be gone.
    if (!done.some((r) => (r.meta?.changes ?? 0) >= part)) break;
  }
  await env.DB.prepare('DELETE FROM replay_canaries WHERE at < ?1').bind(now - 90 * 24 * 3600_000).run();
  // After the rows above: a job handed to the box here keeps its row for the hour, marked out of the players' index, so
  // the box's next pull has it, not a player's first lease.
  await strandedToBox(env, now).catch((error: unknown) => console.warn(`[players] the open jobs no lease will come for not handed to the box: ${error instanceof Error ? error.message : String(error)}`));
}

/** The owner's view (`online:mod -- replays`): leases out, jobs open, back to players (HOR-8829), the day's proofs, audits and jobs left to the box, replayers stopped. */
export async function playersNow(env: Env, now: number) {
  const day = now - 24 * 3600_000;
  // Each count its state's alone (the open jobs' partial indexes, and 0052's for the rest), the day's by when they settled (`player_jobs_settled`, migration
  // 0052): one statement summing every job's state read all ~1.06M jobs on live (14 Dec), on shard 0's one thread.
  const n = (where: string) => `(SELECT COUNT(*) FROM player_jobs${/settled/.test(where) ? ' INDEXED BY player_jobs_settled' : ''} WHERE ${where})`;
  const jobs = await env.DB.prepare(
    `SELECT ${n("state = 'open'")} AS open, ${n("state = 'again'")} AS again, ${n("state = 'open' AND tries > 0")} AS partner, ${n("state = 'proven' AND settled >= ?1")} AS proven,
       ${n("state = 'audit'")} AS audit, ${n("state = 'audit-after'")} AS after, ${n("state = 'refuse-after'")} AS refuseAfter,
       ${n("state = 'refused' AND settled >= ?1")} + ${n("state = 'refuse-after' AND settled >= ?1")} AS refused, ${n("state = 'audited' AND settled >= ?1")} AS audited, ${n("state = 'box' AND settled >= ?1")} AS box`,
  )
    .bind(day)
    .first<{ open: number | null; again: number | null; partner: number | null; proven: number | null; audit: number | null; after: number | null; refuseAfter: number | null; refused: number | null; audited: number | null; box: number | null }>();
  // The leases out by their state's index, the day's by when they were leased (`player_leases_prune`, which holds every
  // column these read): one statement over every lease held shard 0's one thread 3-6 s at a time (13 Dec, live, ~290,000
  // leases: its four longest stalls each came right after this view).
  const out = await env.DB.prepare("SELECT COUNT(*) AS out FROM player_leases WHERE state = 'out'").first<{ out: number }>();
  const today = await env.DB.prepare('SELECT COUNT(DISTINCT player) AS players, SUM(canary = 1) AS canaries, SUM(canary = 1 AND job LIKE ?2) AS made FROM player_leases WHERE leased >= ?1')
    .bind(day, `%${MADE}`)
    .first<{ players: number | null; canaries: number | null; made: number | null }>();
  const leases = { out: out?.out ?? null, ...today };
  const { results: why } = await env.DB.prepare("SELECT why, COUNT(*) AS n FROM player_jobs INDEXED BY player_jobs_settled WHERE state = 'box' AND settled >= ?1 GROUP BY why ORDER BY n DESC LIMIT 8").bind(day).all<{ why: string; n: number }>();
  const stopped = await env.DB.prepare('SELECT COUNT(*) AS n FROM player_replayers WHERE stopped IS NOT NULL').first<{ n: number }>();
  // A database ahead of migration 0039 (or a read that failed): the rest of the view all the same, and why not these.
  const phase0: Partial<Awaited<ReturnType<typeof phaseZero>>> & { phase0Unread?: string } = await phaseZero(env, now).catch((error: unknown) => ({ phase0Unread: error instanceof Error ? error.message : String(error) }));
  return {
    leasesOut: leases?.out ?? 0,
    playersToday: leases?.players ?? 0,
    canariesToday: leases?.canaries ?? 0,
    // Of them, made from a job waiting (HOR-9052, `player-canary-made`).
    madeCanariesToday: leases?.made ?? 0,
    jobsOpen: jobs?.open ?? 0,
    // Back to players after a lease lost for nothing the run did (HOR-8829): waiting for a first lease, and open again
    // with a new partner drawn or out.
    jobsAgain: jobs?.again ?? 0,
    jobsPartnerAgain: jobs?.partner ?? 0,
    provenToday: jobs?.proven ?? 0,
    auditWaiting: jobs?.audit ?? 0,
    // Counted already, the box's audit to come (HOR-9052, `player-audit-async`): none holds a place.
    auditAfter: jobs?.after ?? 0,
    /** Runs players' apps refused in the last day (HOR-9052, `player-refuse`), and those still waiting for the box's audit. */
    refusedByPlayersToday: jobs?.refused ?? 0,
    refuseAfter: jobs?.refuseAfter ?? 0,
    auditedToday: jobs?.audited ?? 0,
    boxToday: jobs?.box ?? 0,
    boxWhy: Object.fromEntries(why.map((w) => [w.why, w.n])),
    stopped: stopped?.n ?? 0,
    ...phase0,
  };
}

/**
 * HOR-9052 phase 0's numbers (the owner's view, `online:mod -- replays`): the oldest audit waiting on the box, what the
 * box found of the jobs players left to it in the last day by why (`box_judged`), the apps asking now a build, and the
 * apps asking at each of the last 48 hourly sweeps (all builds, and the largest build's alone), and the established apps,
 * in all and asking now a build. Light reads: the jobs of the day, the apps of the last 10 minutes, 48 hours' rows, one
 * count of the apps' rows.
 */
async function phaseZero(env: Env, now: number) {
  const day = now - 24 * 3600_000;
  const oldest = await env.DB.prepare("SELECT (SELECT MIN(settled) FROM player_jobs WHERE state = 'audit') AS at, (SELECT MIN(settled) FROM player_jobs WHERE state = 'audit-after') AS after").first<{ at: number | null; after: number | null }>();
  const { results: judged } = await env.DB.prepare("SELECT why, box_judged AS judged, COUNT(*) AS n FROM player_jobs INDEXED BY player_jobs_settled WHERE state = 'box' AND settled >= ?1 AND box_judged IS NOT NULL GROUP BY why, box_judged").bind(day).all<{ why: string; judged: string; n: number }>();
  const boxJudged: Record<string, { proven: number; refused: number }> = {};
  for (const r of judged) (boxJudged[r.why] ??= { proven: 0, refused: 0 })[r.judged === 'proven' ? 'proven' : 'refused'] += r.n;
  const { results: askers } = await env.DB.prepare('SELECT build, COUNT(*) AS n FROM player_askers WHERE at >= ?1 GROUP BY build ORDER BY n DESC').bind(now - POOL_WINDOW_MS).all<{ build: string; n: number }>();
  const { results: hours } = await env.DB.prepare('SELECT hour, SUM(askers) AS askers, MAX(askers) AS most FROM player_hours WHERE hour >= ?1 GROUP BY hour ORDER BY hour').bind(now - 48 * HOUR).all<{ hour: number; askers: number; most: number }>();
  // The apps `established` counts (the `player-reputation` and `player-top-apps` dials), none stopped: in all, and those
  // asking now a build, the pool a job of three apps is drawn from. One count over the apps' rows, and a join of the
  // last 10 minutes' askers.
  const est = 'r.stopped IS NULL AND r.agreed >= ?1 AND r.audits >= ?2 AND r.since IS NOT NULL AND r.since <= ?3';
  const estBind = [ESTABLISHED_AGREED, ESTABLISHED_AUDITS, now - ESTABLISHED_MS] as const;
  const estAll = await env.DB.prepare(`SELECT COUNT(*) AS n FROM player_replayers r WHERE ${est}`).bind(...estBind).first<{ n: number }>();
  const { results: estNow } = await env.DB.prepare(`SELECT a.build, COUNT(*) AS n FROM player_askers a JOIN player_replayers r ON r.account = a.account WHERE a.at >= ?4 AND ${est} GROUP BY a.build ORDER BY n DESC`).bind(...estBind, now - POOL_WINDOW_MS).all<{ build: string; n: number }>();
  return {
    auditOldestMinutes: oldest?.at ? Math.floor((now - oldest.at) / 60_000) : null,
    // The oldest proof the box audits after (HOR-9052, `player-audit-async`): its lag, while its place already counts.
    auditAfterOldestMinutes: oldest?.after ? Math.floor((now - oldest.after) / 60_000) : null,
    boxJudged,
    askersNow: Object.fromEntries(askers.map((a) => [a.build, a.n])),
    askersHours: hours.map((h) => ({ hour: new Date(h.hour).toISOString().slice(0, 13), askers: h.askers, oneBuild: h.most })),
    establishedApps: estAll?.n ?? 0,
    establishedNow: Object.fromEntries(estNow.map((a) => [a.build, a.n])),
  };
}
