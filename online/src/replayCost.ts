// What replays cost, and the owner's dials (HOR-7090; the design, section 6's cost): the sample rates and Containers'
// spending ceiling as server settings, each day's Containers use, and the jobs waiting for a verdict: parked there till a
// pull sends them as the places have room (HOR-8473, replayer.ts pullReplays), and parked by the hourly sweep where
// their queue message was lost (replayer.ts sweepReplays).
//
// - **A dial** is wrangler.toml's var (REPLAY_SAMPLE_LEAST...), or the default here where it's unset; the owner's number
//   by the admin call (moderation.ts, `online:mod -- replays <dial> <n|default>`) wins, kept in D1's `settings`, with no
//   release and no deploy. Each isolate reads them again a minute after it last did, so a change lands within a minute.
// - **Containers' ceiling** is in container-seconds a day (UTC), counted as the Worker waits on each Containers call: its
//   cold start, the job and any wait inside the container, so a little over what's billed, never under. Past it, a job
//   the VPS can't take waits for it (replayer.ts play). Seconds rather than dollars: they're what's measured, and the
//   price per second is Cloudflare's to change (CONTAINER_DOLLARS_A_SECOND, which the owner's view shows beside it).
import { d1Of } from './d1Retry.ts';
import type { Env, Mode } from './env.ts';
import type { ReplayMessage } from './replays.ts';
import { CHAIN_LATER, PLACING_FRESH_MS, REASONS, SPARE_HOLD_MOST, SPARE_PLACE, SPARE_WAIT_MOST_MS } from './replayRules.ts';

/** The owner's dials. */
export interface ReplayDials {
  /** The random sample's share of runs for an account with many acts proven (the design §6.4's 0.5% is the mean). */
  sampleLeast: number;
  /** The random sample's share for an account with no act proven (every account on opening day). */
  sampleNew: number;
  /** The random sample's share for an account flagged by tier 2 or refused by a replay. */
  sampleFlagged: number;
  /**
   * A new placing hero's sample of her other acts (§6.3), halving every 30 of hers proven. The design's "about 30" is
   * 10 here: thousands of heroes reach Terror's boards in launch week, and at 30 even a settled month needs more than the
   * VPS and the ceiling play (docs/reference/replay.md, What replays cost).
   */
  heroActs: number;
  /** Cloudflare Containers' seconds a day (UTC), past which jobs wait for the VPS. */
  containerSeconds: number;
  /**
   * A new placing hero's runs since her last proven one replayed before her first placing run ranks (HOR-7467), at
   * most this many, picked at random among them.
   */
  backlogRuns: number;
  /** A Hardcore hero's silent ends counted (HOR-7465) that hide her account for a moderator; 0: none ever does. */
  silentEnds: number;
  /** The days (UTC) tier 2 flagged an account's runs (HOR-7468) that hide it for a moderator; 0: none ever does. */
  flagDays: number;
  /**
   * How deep Hardcore's ladder is kept proven (HOR-7528): a Hardcore run whose end would put her this high among her
   * class's heroes is replayed as a placing run is; 0: none is, the ladder's rows waiting for the sample.
   */
  ladderPlaces: number;
  /**
   * The proven chain (HOR-7772): a place that would improve on any board counts only once each of the account's runs in
   * that mode since its last proven point is proven (every class and life), at most this many replayed at once, oldest
   * first (the rest as they're proven);
   * 0: off, today's backlog before her first place alone.
   */
  chainRuns: number;
  /**
   * The background (HOR-7772): 1 proves each account's unproven runs after its proven point, oldest first, one at a time,
   * with the replay box's spare room alone; 0 stops it (their logs stay, unproven, till something proves them).
   */
  background: number;
  /**
   * A refused run's claimed items faulted and its forged essences taken back (HOR-8171): 1 on, 0 off. The owner, 17 Nov:
   * off until refusals from bugs of ours are near zero for a week or two (today most are ours, and the server can't
   * tell them from a cheat). The batches' essence bound and the speed stops' log don't hang on it.
   */
  refusedItems: number;
  /**
   * The headline targeting (HOR-8399; the owner's 21 Nov, launch day): 1 on, 0 off (every place replayed before its row
   * shows, as before). On, only a headline place (each board's first, each class's 10 deepest heroes, Hardcore's ladder
   * top 10) waits for its replay; every other place is on its board as its run ends, audited by chance (`auditShare`).
   */
  headline: number;
  /** With `headline` on, the share of the other places audited by a replay after their row shows (all, where the account's evidence is hard: replays.ts alwaysAudit). */
  auditShare: number;
  /**
   * With `headline` on, a headline place's reach (boards.ts headlineClear; the owner's 29 Nov: "top 25, if at some point
   * we see that clients can take more, we increase top X"): a clear in its board's top N, or a hero among her class's N
   * deepest, waits for its replay before its row shows. Each board's top, at most BOARD_MOST.
   */
  headlinePlaces: number;
  /**
   * Players' desktop apps replaying other players' runs (HOR-8447, playerReplays.ts): the share of accounts whose app is
   * leased jobs (each account in or out by its id, so a share raised keeps those already in); 0, none: every job the
   * box's alone, as before.
   */
  playerReplays: number;
  /**
   * The share of jobs two apps agreed on that are left for the box all the same, unseen by the apps (HOR-8447's review,
   * playerReplays.ts `auditSettled`): the box refusing one at a checksum stops both apps.
   */
  playerAudit: number;
  /**
   * Audits that stop blocking places (HOR-9052, decision 1 of the plan; the owner's 3 Dec: "server should never be the
   * bottleneck"): 1, a job two apps agree on and `player-audit` picks is proven at once, its place counted, and the box
   * audits it after in its spare room (replayRules.ts PLAYER_AUDIT_AFTER), a refusal then taking the place back as any
   * refusal does and counting against both apps; 0, it waits for the box's audit before it counts, as before.
   */
  playerAuditAsync: number;
  /**
   * Canaries made from jobs waiting (HOR-9052, the plan's synthetic canaries; on 3 Dec live handed none, its build having
   * no refused run of a hidden or banned account): 1, where a lease's canary turn finds none, a job waiting is handed as
   * one with a checksum changed, which only an app that never replays calls proven (playerReplays.ts `madeCanary`); 0,
   * none, as before.
   */
  playerCanaryMade: number;
  /**
   * Apps' reputation (HOR-9052): 1, an app is established after ESTABLISHED_AGREED agreements, an audit the box agreed
   * with and three days (playerReplays.ts `established`); two apps that aren't are never paired on a job, and the box
   * refusing at a checksum a job an app called proven counts against it as an audit's refusal does. 0, as before.
   */
  playerReputation: number;
  /**
   * Top 10 places to players' apps, three apps a job (HOR-9052, decision 2 of the plan; it changes the owner's 25 Nov
   * rule, HOR-8633, that each board's and the ladder's top 10 stay the box's and the PC's): 3, every top 10 place's work
   * is leased first to established apps alone (playerReplays.ts `established`), proven where all three agree, its row on
   * its board at once and audited by the box after at `top-audit`; 0, as before (`player-top-places` aside).
   */
  playerTopApps: number;
  /** With `player-top-apps` at 3, the share of top 10 places three apps proved that the box audits after (HOR-9052). */
  topAudit: number;
  /**
   * An account refused this many times in a day has its jobs proven by three established apps and audited by the box
   * before they count (HOR-9052; the plan's escalation: each failed try at a cheated place is a refusal): 0, off.
   */
  refusedEscalate: number;
  /**
   * Players' apps refusing a run (HOR-9052, decision 3 of the plan): 2 or 3, the fewest apps that, all parting at one
   * act, tick and reason, refuse it through its account object, the refusal held for review (never hidden or marked for
   * a ban wave by it); at 3, a two apps' job that parted alike is drawn a third established app first. 0, as before: the
   * box replays every job apps part on.
   */
  playerRefuse: number;
  /** With `player-refuse` on, the share of players' refusals the box audits after (HOR-9052): 1, all of them. */
  playerRefuseAudit: number;
  /**
   * The times a job goes back to players' apps after a lease lost for nothing the run did (playerReplays.ts `lose`,
   * HOR-8829), the next loss leaving it to the box: 8 since HOR-9430 (the owner's 14 Dec: "replays should be on the
   * clients as much as possible"), 3 before. 0: the first loss leaves it to the box.
   */
  playerRetries: number;
  /**
   * The fewest apps that must have asked lately (on the job's build and data, other accounts and networks than its first
   * lease's) before a job's second lease is drawn among them at random (HOR-8447's re-audit): two friends alone in a quiet
   * hour never get paired.
   */
  playerPool: number;
  /**
   * Players' apps may replay a Terror board's or The Siege's top 10 place (HOR-8811, the owner's 30 Nov: the release's
   * reset boards made nearly every clear a top 10 place, which only the box and the PC could check): 1 on, 0 off.
   */
  playerTopPlaces: number;
  /**
   * With `player-top-places` on, the minutes a Terror board's or The Siege's top 10 place's work waits for players' apps
   * before the box may take it (HOR-9102, the owner's 4 Dec: "let players take top-10 too"): its first message parks it
   * for their leases, ready for the box's pull only this long after, and a job the box took but hasn't started goes back
   * to them (replayer.ts `replayOne`, `forPlayersFirst`). 0: the box takes it as it comes, as before.
   */
  playerTopWait: number;
  /**
   * The Siege's board (HOR-8821, the owner's 30 Nov: "i specifically asked you to have lb only for TZ", then "Yes, remove
   * it"): 0, off, The Siege and The Infernal Siege unranked (its board answers no rows, a run of it writes none and asks
   * no place's replay, a place's job already waiting dropped as it's asked for); 1, ranked as before (HOR-8155).
   */
  siegeBoard: number;
  /**
   * A refused account's new places checked after ordinary players' (HOR-8977, the owner's 2 Dec: "Yes, for now", till the
   * next release's diagnostics name HOR-8849's refusals): 1 on, 0 off. On, an account with a refusal in the last
   * REFUSED_LATER_MS has each new place it asks go in spare room (replayRules.ts refusedLater), never at a place's
   * priority. Still checked, nobody hidden, nothing about its state, boards or items changed, and nothing tells it.
   */
  refusedLater: number;
  /**
   * Crafted items taken back after their run's refusal (HOR-9100, the owner's 4 Dec: "give [the player] the items back and pause
   * take-back", while HOR-9034's refusals are our replay's): 1, a refused craft run's item comes off the save as HOR-8811
   * built it; 0, paused: none is taken, one still waiting for a run to end is let go, each logged for a moderator. An
   * item taken before stays taken till its faults are lifted (`unhide-account`).
   */
  craftTakes: number;
  /**
   * Won runs' records kept against base records (HOR-9281, recordStore.ts): 2, each record written against a base, and
   * the records from before kept so a share at a time, the account objects' as they rest between runs
   * (storeSweep.ts) and D1's board rows by the five-minute cron. 1, a dry run: everything written as JSON as before, and
   * the sweeps read the records from before and log, a pass at a time, the bytes each form would keep (JSON, packed
   * alone, against bases: `ratio`, packed alone over against bases), writing only their cursors and counts. 0, off.
   * The Worker reads every form either way; off by default, so a rollback to the Worker before it reads every row. A
   * verdict's marks are slimmed whatever it says (replays.ts slimVerdict, HOR-9297: before, only at 2).
   */
  packStored: number;
  /**
   * A proven run's verdict detail pruned 30 days on (HOR-9281, verdictPrune.ts): 0 off, 1 a dry run (nothing written,
   * what a pass would free logged), 2 applied. Off by default.
   */
  pruneVerdicts: number;
  /**
   * A proven run's item claims kept as each item's id, run and act alone, 30 days on, once its logs are gone (HOR-9281,
   * claimCompact.ts): 0 off, 1 a dry run (nothing written but the schedule, what a pass would compact logged), 2 applied.
   * Off by default.
   */
  pruneClaims: number;
  /**
   * A board run's verdict detail pruned too, 30 days on, once its logs are gone (HOR-9281, claimCompact.ts): 0 off (a run on
   * a board keeps its verdicts whole, as `prune-verdicts` leaves them), 1 a dry run, 2 applied. Off by default.
   */
  pruneBoards: number;
}

/**
 * Each dial: the name the owner's tool and the admin call use, its wrangler.toml var, its default, and its most. The
 * defaults put opening day near the design's 15-60 CPU-hours a day (docs/reference/replay.md, What replays cost).
 */
export const DIALS: Record<keyof ReplayDials, { name: string; env: keyof Env; fallback: number; most: number }> = {
  sampleLeast: { name: 'sample-least', env: 'REPLAY_SAMPLE_LEAST', fallback: 0.002, most: 1 },
  sampleNew: { name: 'sample-new', env: 'REPLAY_SAMPLE_NEW', fallback: 0.006, most: 1 },
  sampleFlagged: { name: 'sample-flagged', env: 'REPLAY_SAMPLE_FLAGGED', fallback: 0.05, most: 1 },
  heroActs: { name: 'hero-acts', env: 'REPLAY_HERO_ACTS', fallback: 10, most: 1000 },
  // About $4.65 a day busy, plus the idle minutes a container waits before it stops: about $5 a day, $150 a month.
  containerSeconds: { name: 'container-seconds', env: 'REPLAY_CONTAINER_SECONDS_A_DAY', fallback: 130_000, most: 10_000_000 },
  // HOR-7467: about 2 CPU-minutes a new placing hero (docs/reference/replay.md, What replays cost).
  backlogRuns: { name: 'backlog-runs', env: 'REPLAY_BACKLOG_RUNS', fallback: 10, most: 1000 },
  // HOR-7465 and HOR-7468: the owner's first settings, to tune after opening (8 Nov: thresholds stay server dials).
  silentEnds: { name: 'silent-ends', env: 'REPLAY_SILENT_ENDS', fallback: 3, most: 1000 },
  flagDays: { name: 'flag-days', env: 'REPLAY_FLAG_DAYS', fallback: 5, most: 1000 },
  // HOR-7528, the owner's 9 Nov: the ladder's top 100 (its most rows, boards.ts BOARD_MOST) proven and current.
  ladderPlaces: { name: 'ladder-places', env: 'REPLAY_LADDER_PLACES', fallback: 100, most: 100 },
  // HOR-7772, the owner's 12 Nov: on by default. 10 at once: a backlog's, and a hero's chain never crowds the others'
  // placing runs out of the queue (docs/reference/replay.md, What replays cost).
  chainRuns: { name: 'chain-runs', env: 'REPLAY_CHAIN_RUNS', fallback: 10, most: 1000 },
  // HOR-7772, the owner's 12 Nov: a run's logs go only once it's proven, so the background proves them as there's room.
  background: { name: 'background', env: 'REPLAY_BACKGROUND', fallback: 1, most: 1 },
  // HOR-8171, the owner's 17 Nov: off till our own refusals are near zero.
  refusedItems: { name: 'refused-items', env: 'REPLAY_REFUSED_ITEMS', fallback: 0, most: 1 },
  // HOR-8399, the owner's 21 Nov: off by default, so switching it is a dial, never a deploy.
  headline: { name: 'headline', env: 'REPLAY_HEADLINE', fallback: 0, most: 1 },
  auditShare: { name: 'audit-share', env: 'REPLAY_AUDIT_SHARE', fallback: 0.1, most: 1 },
  headlinePlaces: { name: 'headline-places', env: 'REPLAY_HEADLINE_PLACES', fallback: 25, most: 100 },
  // HOR-8447: off by default, so the Worker that carries it changes nothing till the owner turns it on.
  playerReplays: { name: 'player-replays', env: 'REPLAY_PLAYER_REPLAYS', fallback: 0, most: 1 },
  // 0.03: at 2,200 jobs an hour about 60 audits an hour for the box, a lying pair still found within a few tries.
  playerAudit: { name: 'player-audit', env: 'REPLAY_PLAYER_AUDIT', fallback: 0.03, most: 1 },
  // HOR-9052: off by default, so the Worker that carries it changes nothing till the owner turns it on.
  playerAuditAsync: { name: 'player-audit-async', env: 'REPLAY_PLAYER_AUDIT_ASYNC', fallback: 0, most: 1 },
  playerCanaryMade: { name: 'player-canary-made', env: 'REPLAY_PLAYER_CANARY_MADE', fallback: 0, most: 1 },
  playerReputation: { name: 'player-reputation', env: 'REPLAY_PLAYER_REPUTATION', fallback: 0, most: 1 },
  // HOR-9052: off by default; at 3 the owner's 25 Nov rule for the top 10 gives way to three apps and the box's audit.
  playerTopApps: { name: 'player-top-apps', env: 'REPLAY_PLAYER_TOP_APPS', fallback: 0, most: 3 },
  topAudit: { name: 'top-audit', env: 'REPLAY_TOP_AUDIT', fallback: 1, most: 1 },
  refusedEscalate: { name: 'refused-escalate', env: 'REPLAY_REFUSED_ESCALATE', fallback: 0, most: 1000 },
  playerRefuse: { name: 'player-refuse', env: 'REPLAY_PLAYER_REFUSE', fallback: 0, most: 3 },
  // The plan's start: the box audits every players' refusal till it agrees with at least 99.5% of them.
  playerRefuseAudit: { name: 'player-refuse-audit', env: 'REPLAY_PLAYER_REFUSE_AUDIT', fallback: 1, most: 1 },
  // HOR-9430: 3 before (HOR-8829); at 3, 7,055 jobs a day went to the box for lost leases on 14 Dec, which it proved 94%
  // of the times it played one. Its fallback is playerReplays.ts RETRIES_MOST (not imported: that module imports this).
  playerRetries: { name: 'player-retries', env: 'REPLAY_PLAYER_RETRIES', fallback: 8, most: 20 },
  playerPool: { name: 'player-pool', env: 'REPLAY_PLAYER_POOL', fallback: 4, most: 1000 },
  // HOR-8811, the owner's 30 Nov: off by default, so switching it is a dial, never a deploy.
  playerTopPlaces: { name: 'player-top-places', env: 'REPLAY_PLAYER_TOP_PLACES', fallback: 0, most: 1 },
  // HOR-9102, the owner's 4 Dec: with player-top-places on, the box took 4,300 of the top 10 places'
  // jobs as they came and parked about 100 for players. Ten minutes: 897 apps asked at 14:50, each every 30 s to 10 minutes.
  playerTopWait: { name: 'player-top-wait', env: 'REPLAY_PLAYER_TOP_WAIT', fallback: 10, most: 1440 },
  // HOR-8821, the owner's 30 Nov: the boards are the Terror tiers' and Hardcore's ladder alone. Off by default, so the
  // Worker that carries it takes The Siege's board away, and 1 brings it back with no deploy.
  siegeBoard: { name: 'siege-board', env: 'REPLAY_SIEGE_BOARD', fallback: 0, most: 1 },
  // HOR-8977, the owner's 2 Dec: on by default, for now; 0 puts a refused account's places back at a place's priority.
  refusedLater: { name: 'refused-later', env: 'REPLAY_REFUSED_LATER', fallback: 1, most: 1 },
  // HOR-9100, the owner's 4 Dec: paused by default, so the Worker that carries it stops taking crafted items back, and 1
  // starts again with no deploy.
  craftTakes: { name: 'craft-takes', env: 'REPLAY_CRAFT_TAKES', fallback: 0, most: 1 },
  // HOR-9281: off by default, so the Worker that carries it writes as before till it's turned on once the release
  // stands: a Worker from before reads no packed row.
  packStored: { name: 'pack-stored', env: 'REPLAY_PACK_STORED', fallback: 0, most: 2 },
  pruneVerdicts: { name: 'prune-verdicts', env: 'REPLAY_PRUNE_VERDICTS', fallback: 0, most: 2 },
  // HOR-9281: both off by default, so the Worker that carries them keeps every claim and board verdict whole till each
  // is turned on.
  pruneClaims: { name: 'prune-claims', env: 'REPLAY_PRUNE_CLAIMS', fallback: 0, most: 2 },
  pruneBoards: { name: 'prune-boards', env: 'REPLAY_PRUNE_BOARDS', fallback: 0, most: 2 },
};

/** The `pack-stored` dial's settings (HOR-9281): off, a dry run that writes as before and reports, on. */
export const STORE_OFF = 0;
export const STORE_DRY = 1;
export const STORE_ON = 2;

/** Whether records are written against bases (HOR-9281, the `pack-stored` dial at 2). */
export const packStoredOn = async (env: Env, now: number) => (await replayDials(env, now)).packStored >= STORE_ON;

/** Whether The Siege's board is on (HOR-8821, the `siege-board` dial): off, The Siege is unranked. */
export const siegeBoardOn = async (env: Env, now: number) => (await replayDials(env, now)).siegeBoard > 0;

/**
 * Cloudflare Containers' list price for `standard-2` (1 vCPU at $0.000020 a second, 6 GiB at $0.0000025 a GiB-second,
 * its disk a little more), while it runs: about $0.13 an hour. For the owner's view, never for a decision.
 */
export const CONTAINER_DOLLARS_A_SECOND = 0.0000358;

/** The dial a name names (the admin call's), or null. */
export function dialNamed(name: unknown): keyof ReplayDials | null {
  return (Object.keys(DIALS) as (keyof ReplayDials)[]).find((k) => DIALS[k].name === name) ?? null;
}

/** Whether `value` fits dial `key`: a share from 0 to 1, a count from 0 to its most (a whole number). */
export function fits(key: keyof ReplayDials, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > DIALS[key].most) return false;
  return DIALS[key].most === 1 || Number.isInteger(value);
}

const settingKey = (key: keyof ReplayDials) => `replays.${DIALS[key].name}`;
/** The owner's numbers as last read, by D1 binding (one isolate may hold several, in the tests): kept a minute. */
const owners = new WeakMap<object, { at: number; values: Partial<ReplayDials> }>();
const KEEP_MS = 60_000;

async function ownerDials(env: Env, now: number): Promise<Partial<ReplayDials>> {
  const held = owners.get(d1Of(env.DB));
  if (held && now - held.at < KEEP_MS && now >= held.at) return held.values;
  const { results } = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'replays.%'").all<{ key: string; value: number }>();
  const values: Partial<ReplayDials> = {};
  for (const key of Object.keys(DIALS) as (keyof ReplayDials)[]) {
    const found = results.find((r) => r.key === settingKey(key));
    if (found && fits(key, found.value)) values[key] = found.value;
  }
  owners.set(d1Of(env.DB), { at: now, values });
  return values;
}

/** Where each dial's number comes from: the owner's, wrangler.toml's, or the default here. */
export type DialSource = 'owner' | 'setting' | 'default';

/** The dials now, and where each comes from. */
export async function replayDials(env: Env, now: number): Promise<ReplayDials & { from: Record<keyof ReplayDials, DialSource> }> {
  const owner = await ownerDials(env, now);
  const dials = {} as ReplayDials;
  const from = {} as Record<keyof ReplayDials, DialSource>;
  for (const key of Object.keys(DIALS) as (keyof ReplayDials)[]) {
    const raw = env[DIALS[key].env];
    const set = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (owner[key] !== undefined) [dials[key], from[key]] = [owner[key]!, 'owner'];
    else if (fits(key, set)) [dials[key], from[key]] = [set, 'setting'];
    else [dials[key], from[key]] = [DIALS[key].fallback, 'default'];
  }
  return { ...dials, from };
}

/** The owner's number for a dial, or null to go back to its setting (the admin call; logged there). */
export async function setDial(env: Env, key: keyof ReplayDials, value: number | null, now: number) {
  if (value === null) await env.DB.prepare('DELETE FROM settings WHERE key = ?1').bind(settingKey(key)).run();
  else await env.DB.prepare('INSERT INTO settings (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(settingKey(key), value, now).run();
  // This isolate takes it at once; the others within a minute.
  owners.delete(d1Of(env.DB));
}

// ——— Containers' day ———

/** The day (UTC) `now` falls in: the ceiling's, which starts again at midnight. */
export const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

/** A day's Containers use. */
export interface ContainerDay {
  day: string;
  seconds: number;
  jobs: number;
  held: number;
}

export async function containerDay(env: Env, now: number): Promise<ContainerDay> {
  const day = dayOf(now);
  const row = await env.DB.prepare('SELECT seconds, jobs, held FROM replay_days WHERE day = ?1').bind(day).first<{ seconds: number; jobs: number; held: number }>();
  return { day, seconds: row?.seconds ?? 0, jobs: row?.jobs ?? 0, held: row?.held ?? 0 };
}

/**
 * The share of Containers' day a job below a placing run's priority may use (replayer.ts): the rest is kept for placing
 * runs and locked Hardcore heroes, so a backlog of samples never spends the day before the boards' runs come.
 */
export const LOW_SHARE = 0.5;

/** Whether today's Containers seconds are spent for a job of `priority`: it then waits for the VPS. */
export async function containersSpent(env: Env, now: number, priority: number): Promise<boolean> {
  // The background never spends Containers (HOR-7772): the replay box's spare room alone.
  if (priority < REASONS.sample) return true;
  const [day, dials] = await Promise.all([containerDay(env, now), replayDials(env, now)]);
  return day.seconds >= dials.containerSeconds * (priority >= REASONS.place ? 1 : LOW_SHARE);
}

/** A job played on Containers, its call `seconds` long; or one held for the VPS (`held`). */
export async function countContainers(env: Env, now: number, use: { seconds: number } | 'held') {
  const seconds = use === 'held' ? 0 : Math.max(0, use.seconds);
  const [jobs, held] = use === 'held' ? [0, 1] : [1, 0];
  await env.DB.prepare(
    `INSERT INTO replay_days (day, seconds, jobs, held) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (day) DO UPDATE SET seconds = seconds + excluded.seconds, jobs = jobs + excluded.jobs, held = held + excluded.held`,
  )
    .bind(dayOf(now), seconds, jobs, held)
    .run();
}

// ——— The jobs waiting ———

/**
 * A job's message sent (by its object, by a wait, or by the sweep), `message.sent` its time: the job waits from then,
 * and that message is the one that plays it (`superseded`).
 */
export async function noteSent(env: Env, message: ReplayMessage, now: number) {
  try {
    await noteSentWith(env, message, now);
  } catch (error) {
    // A Worker on a database before migration 0026 (HOR-8447's review: deployed out of order, it would have stopped every
    // replay's note, and so every replay): noted as before it, without the run's build, data and ticks.
    if (!/no such column|has no column/i.test(error instanceof Error ? error.message : String(error))) throw error;
    console.warn(`[replays] replay_waiting has no build column (migration 0026 not applied): ${message.job} noted without it`);
    await env.DB.prepare(
      `INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, behind) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7, ?8)
       ON CONFLICT (job) DO UPDATE SET priority = excluded.priority, sent = excluded.sent, taken = NULL, reason = COALESCE(excluded.reason, reason), behind = COALESCE(excluded.behind, behind)`,
    )
      .bind(message.job, message.account, message.created, message.mode, message.priority, message.sent ?? now, message.reason ?? null, message.behind ?? null)
      .run();
  }
  // A placing job sent (or sent again) is waiting work this isolate knows of at once; a job below a place changes nothing.
  if ((message.priority ?? 0) >= REASONS.place) forgetWaits(env);
}

async function noteSentWith(env: Env, message: ReplayMessage, now: number) {
  await env.DB.prepare(
    `INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, behind, build, data, ticks, kind) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
     ON CONFLICT (job) DO UPDATE SET priority = excluded.priority, sent = excluded.sent, taken = NULL, ready = NULL, pulled = NULL, reason = COALESCE(excluded.reason, reason), behind = COALESCE(excluded.behind, behind),
       build = COALESCE(excluded.build, build), data = COALESCE(excluded.data, data), ticks = COALESCE(excluded.ticks, ticks), kind = COALESCE(excluded.kind, kind)`,
  )
    .bind(message.job, message.account, message.created, message.mode, message.priority, message.sent ?? now, message.reason ?? null, message.behind ?? null, message.build ?? null, message.data ?? null, message.ticks ?? null, message.kind ?? null)
    .run();
}

/**
 * Whether a message was sent again since this one (a pull's, the object's at a higher priority): then the later one plays
 * the job and this one is dropped, so a message thought lost and found again never plays its job twice. A job parked
 * since (HOR-8473) is played by a pull's message alone: this one, delivered again, is dropped too.
 */
export async function superseded(env: Env, message: ReplayMessage): Promise<boolean> {
  if (message.sent === undefined) return false;
  const row = await env.DB.prepare('SELECT sent, ready FROM replay_waiting WHERE job = ?1').bind(message.job).first<{ sent: number; ready: number | null }>();
  return !!row && (message.sent < row.sent || (row.ready !== null && message.sent <= row.sent));
}

// ——— Parked and pulled (HOR-8473) ———

/**
 * A job that can't play now parked in D1 (HOR-8473): its message done, nothing sent again; a pull sends it from `ready`
 * on, where a place has room (replayer.ts pullReplays). Before, every such job was sent again on the queue every 30 s
 * to 5 minutes, and on 22 Nov 38,000 of those messages stood ahead of a locked Hardcore hero's tail for 1.5 h. A job
 * whose newer message went meanwhile (its object asked it again, higher) isn't parked: that message plays it.
 */
export async function park(env: Env, message: ReplayMessage, ready: number, now: number): Promise<boolean> {
  // A job with no note waits no more (judged, given up, no longer wanted; its object notes it before its message goes):
  // a message for it found late parks nothing. Whether it parked.
  const parked = await env.DB.prepare('UPDATE replay_waiting SET ready = ?2, taken = NULL, pulled = NULL, long = COALESCE(?3, long) WHERE job = ?1 AND sent <= ?4')
    .bind(message.job, ready, message.long ? 1 : null, message.sent ?? now)
    .run();
  if ((message.priority ?? 0) >= REASONS.place) forgetWaits(env);
  return parked.meta.changes > 0;
}

/**
 * The messages on their way that no consumer has taken yet (HOR-8473), at a place's priority or above and below it: a
 * pull counts them against the room, so it never sends more than the places can take. Below a place, a pull's alone: a
 * job's first message there parks it. `long`: the places among `high` marked long, which the box alone plays (22 Nov,
 * live: counted against the box's room, never the owner's PC's). Within `since`, by `sent`'s index.
 */
export async function inFlight(env: Env, since: number): Promise<{ high: number; long: number; low: number }> {
  const row = await env.DB.prepare(
    'SELECT SUM(priority >= ?2) AS high, SUM(priority >= ?2 AND long IS NOT NULL) AS long, SUM(priority < ?2 AND pulled IS NOT NULL) AS low FROM replay_waiting WHERE sent >= ?1 AND ready IS NULL AND taken IS NULL',
  )
    .bind(since, REASONS.place)
    .first<{ high: number | null; long: number | null; low: number | null }>();
  return { high: row?.high ?? 0, long: row?.long ?? 0, low: row?.low ?? 0 };
}

/**
 * SQL true where a job waiting (`w`, its alias) is no players' apps' now: none of its leases standing (`open`, HOR-8447)
 * and not back with them within AGAIN_PLAYERS_FIRST_MS (`again`, `since` the parameter holding now less it: HOR-9430).
 * One read of its row by key. The box's pull and `waitsAbove` both pass over what it's false for.
 */
const notPlayers = (w: string, since: string) =>
  `NOT EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = ${w}.job AND (p.state = 'open' OR (p.state = 'again' AND p.settled > ${since})))`;

/**
 * How long a job back with players' apps (`again`: a lease lost for nothing the run did, playerReplays.ts `lose`) is
 * theirs alone, the box's pull passing it over (HOR-9430, the owner's 14 Dec: "replays should be on the clients as much
 * as possible"): past it the box's in its turn, as before, so one no app asks for (its build's apps gone) never waits for
 * good. Half an hour: apps ask every 30 s to 10 minutes, and a first lease takes the oldest third of the time.
 */
export const AGAIN_PLAYERS_FIRST_MS = 30 * 60_000;

/**
 * The most jobs ready in a place's band a pull looks through for those apps didn't part alike on (HOR-9430, `pullable`):
 * live's band held 999 jobs at its worst on 14 Dec, most of them leased or on their way.
 */
export const PARTED_LOOK = 500;

/**
 * How long a job apps parted alike on goes after the rest in a place's band (HOR-9430, `pullable`), from when they left
 * it to the box (`player_jobs.settled`): past it, in the band's order as any, so a box full for days still comes to it.
 */
export const PARTED_LAST_MOST_MS = 6 * 3600_000;

/** The reasons a job was left to the box that mean its apps parted alike (playerReplays.ts `settle`). */
export const PARTED_ALIKE: readonly string[] = ['both parted alike', 'all parted alike'];

/**
 * The parked jobs ready now in a band of priority (from `least` to under `under`), highest first then oldest, `most` at
 * most, but those players' apps hold leases on (HOR-8447: `player_jobs` open, so the box never plays what two apps are
 * replaying; back to the box, playerReplays.ts toBox, it's pulled in its turn), and those back with players for a lost
 * lease within AGAIN_PLAYERS_FIRST_MS (HOR-9430: `again`, theirs first), taken off the shelf for a pull: each marked sent
 * now, so a second pull at the same moment never takes it too.
 * In a place's band (`least` at REASONS.place or over) the jobs the box was left because two or three apps parted alike
 * on them (PARTED_ALIKE: the box refused 236 of the 237 it played on 14 Dec, live) come after every other, highest then
 * oldest among each (HOR-9430): honest places first while the box is full, and those at once where nothing else waits;
 * one left so more than PARTED_LAST_MOST_MS ago in the band's order as any, so none waits behind the rest for good.
 * Two walks of the parked index in its own order, never a sort of the band (the shard that holds D1 stalls on heavy
 * reads): the rest among the first PARTED_LOOK ready, then the band in its order as before where room is left (the
 * parted ones, or past PARTED_LOOK). Below a place, one walk as before.
 * `long` false leaves out the jobs marked long, which the box alone plays (a pull for the PC's room: its spare room
 * below a place, its room to queue a place). Their messages.
 */
export async function pullable(env: Env, now: number, least: number, under: number, most: number, long = true): Promise<ReplayMessage[]> {
  if (most <= 0) return [];
  // Left to the box by apps parting alike within PARTED_LAST_MOST_MS (bound ?7).
  const parted = `EXISTS (SELECT 1 FROM player_jobs p WHERE p.job = top.job AND p.state = 'box' AND p.why IN (${PARTED_ALIKE.map((w) => `'${w}'`).join(', ')}) AND p.settled > ?7)`;
  // A walk of the parked index (replay_waiting_ready) in its order, priority then age, never a sort of the band: `look`
  // rows of it at most that no players hold, then `also` keeps those it wants, `n` at most, in that order again (the
  // walk's own rows sorted, `look` at most: SQLite keeps a subquery's order, but nothing promises it).
  const walk = async (also: string, n: number, look: number | null) =>
    (
      await env.DB.prepare(
        `SELECT job FROM (SELECT w.job, w.priority, w.asked FROM replay_waiting w WHERE ready IS NOT NULL AND ready <= ?1 AND priority >= ?2 AND priority < ?3${long ? '' : ' AND long IS NULL'}
           AND ${notPlayers('w', '?5')} ORDER BY priority DESC, asked LIMIT ?6) top WHERE 1${also} ORDER BY priority DESC, asked LIMIT ?4`,
      )
        .bind(now, least, under, n, now - AGAIN_PLAYERS_FIRST_MS, look ?? n, ...(also.includes('?7') ? [now - PARTED_LAST_MOST_MS] : []))
        .all<{ job: string }>()
    ).results;
  // In a place's band (HOR-9430): the jobs apps parted alike on lately only where the rest left room, the rest looked
  // for among the first PARTED_LOOK ready that no players hold (past them, or with room left, the band's order as
  // before), so how many parted ones lead the band never lengthens a pull's walk past PARTED_LOOK.
  const band = least >= REASONS.place;
  const results = band ? await walk(` AND NOT ${parted}`, most, Math.max(most, PARTED_LOOK)) : await walk('', most, null);
  if (band && results.length < most) {
    const have = new Set(results.map((r) => r.job));
    for (const r of await walk('', most, null)) if (results.length < most && !have.has(r.job)) results.push(r);
  }
  if (!results.length) return [];
  const marks = results.map((_, i) => `?${i + 3}`).join(', ');
  // Its players' lease read again as it's taken (HOR-9102): one written since the select stays the players' alone.
  const taken = await env.DB.prepare(
    `UPDATE replay_waiting SET ready = NULL, taken = NULL, sent = ?1, pulled = ?1 WHERE ready IS NOT NULL AND job IN (${marks})
       AND ${notPlayers('replay_waiting', '?2')} RETURNING job, account, created, mode, priority, reason, behind, long`,
  )
    .bind(now, now - AGAIN_PLAYERS_FIRST_MS, ...results.map((r) => r.job))
    .all<{ job: string; account: string; created: number; mode: Mode; priority: number; reason: string | null; behind: number | null; long: number | null }>();
  if (taken.results.some((r) => r.priority >= REASONS.place)) forgetWaits(env);
  // In the walks' order (RETURNING's is the table's): in a place's band the parted ones after the rest.
  const at = new Map(results.map((r, i) => [r.job, i]));
  return taken.results
    .sort((a, b) => at.get(a.job)! - at.get(b.job)!)
    .map((r) => ({ account: r.account, created: r.created, mode: r.mode, job: r.job, priority: r.priority, sent: now, pulled: true as const, ...(r.reason && { reason: r.reason }), ...(r.behind !== null && { behind: r.behind }), ...(r.long && { long: true as const }) }));
}

/** A pulled job whose message couldn't go (the queue failing): back on the shelf, ready at once. */
export async function unpull(env: Env, job: string, now: number) {
  await env.DB.prepare('UPDATE replay_waiting SET ready = ?2, pulled = NULL WHERE job = ?1 AND ready IS NULL').bind(job, now).run();
}

/**
 * Whether placing work waits (HOR-7856): a job at a place's priority or above (a place, a locked hero's tail, the jobs a
 * place is held on, just under it) whose message went within PLACING_FRESH_MS and no consumer has taken yet (HOR-7983),
 * or parked in D1 and ready for the next pull (HOR-8473).
 * One playing doesn't: with steady play a place is nearly always playing somewhere, and on 15 Nov every job below one
 * stepped aside 5 minutes again and again, a player's chain waiting hours. One taken that waits for the box again was
 * sent again, so it waits.
 */
export async function placingWaits(env: Env, now: number): Promise<boolean> {
  return waitsAbove(env, REASONS.place, now);
}

/**
 * Whether a locked Hardcore hero's tail waits (HOR-8399): its message went within TAIL_FRESH_MS and no consumer has
 * taken it yet. Every placing job steps aside for it (replayer.ts replayOne), so the tail meets the next free slot.
 */
export async function tailWaits(env: Env, now: number): Promise<boolean> {
  return waitsAbove(env, REASONS.tail, now, TAIL_FRESH_MS);
}

/**
 * How long a tail's message holds the places back (22 Nov, live): a minute, not PLACING_FRESH_MS's 15. With 30,000 jobs
 * cycling through the queue, a tail's message sent at 12:17 UTC sat behind them unread; every place stepped aside for it,
 * and the box and the PC stood empty from 12:20 till the lead marked it taken at 12:31. A tail whose message comes in
 * time still goes first; one buried in the queue no longer stops the rest, and when it comes it plays, or waits for the
 * box again (sent again, fresh, so the places step aside a minute once more).
 */
export const TAIL_FRESH_MS = 60_000;

/**
 * How long an isolate keeps what `placingWaits` and `tailWaits` read (22 Nov): asked by every job below a place each
 * time it steps aside, half a minute apart, and with 26,000 jobs waiting on live it was D1's heaviest query by far, 1.9
 * million a day reading 3.1 billion rows, while D1 refused 3% of the players' run calls as overloaded. Its answer barely
 * moves in seconds: kept this long, a job steps aside once more for a place just taken, or plays a few seconds before a
 * place just sent. Never across databases (each environment's, each test's).
 */
export const WAITS_FRESH_MS = 5_000;
const waitsRead = new WeakMap<D1Database, Map<number, { at: number; waits: boolean }>>();

/** What this isolate read of the waiting work, forgotten where it changed it itself (a place sent or taken, a job done). */
function forgetWaits(env: Env) {
  waitsRead.delete(d1Of(env.DB));
}

/** Whether a job at `priority` or above waits untaken, sent within `freshMs`: read from D1 at most once in WAITS_FRESH_MS. */
async function waitsAbove(env: Env, priority: number, now: number, freshMs = PLACING_FRESH_MS): Promise<boolean> {
  const db = d1Of(env.DB);
  let byPriority = waitsRead.get(db);
  if (!byPriority) waitsRead.set(db, (byPriority = new Map()));
  const known = byPriority.get(priority);
  if (known && now >= known.at && now - known.at < WAITS_FRESH_MS) return known.waits;
  // On its way and untaken, or parked and ready for the next pull (HOR-8473: one waiting for room no longer goes round
  // the queue to stay fresh). One parked till a retry's time doesn't wait yet, as a message tried again didn't.
  // Parked and ready, never one players' apps hold or have first (HOR-9430, `notPlayers`: no pull sends it the box, so it
  // held the box's spare room aside for nothing; 13 Dec 22:37, live, the box idle with 188 placing and 150,000 parked).
  const waits = !!(await env.DB.prepare(
    `SELECT 1 AS x WHERE EXISTS (SELECT 1 FROM replay_waiting w WHERE ready IS NOT NULL AND ready <= ?3 AND priority >= ?1 AND ${notPlayers('w', '?4')})
       OR EXISTS (SELECT 1 FROM replay_waiting WHERE priority >= ?1 AND sent >= ?2 AND taken IS NULL AND ready IS NULL)`,
  )
    .bind(priority, now - freshMs, now, now - AGAIN_PLAYERS_FIRST_MS)
    .first());
  byPriority.set(priority, { at: now, waits });
  return waits;
}

/** A placing job's message taken by a consumer to play (HOR-7983): it no longer waits, till its message goes again. */
export async function noteTaken(env: Env, job: string, now: number, placing = true) {
  await env.DB.prepare('UPDATE replay_waiting SET taken = ?2 WHERE job = ?1').bind(job, now).run();
  // A job below a place taken (HOR-8473: counted against the pull's room no more) changes no placing work's wait.
  if (placing) forgetWaits(env);
}

/** A background job's backlog as it stands now (HOR-7772): the account's unproven runs, for the owner's view. */
export async function noteBehind(env: Env, job: string, behind: number) {
  await env.DB.prepare("UPDATE replay_waiting SET behind = ?1 WHERE job = ?2 AND reason = 'background'").bind(behind, job).run();
}

/** The notices key the queue's consumer stamps as a verdict is judged (not an error's): the `queue-stuck` alert's. */
export const JUDGED_KEY = 'replays.judged';

/**
 * How often an isolate stamps the verdicts judged (HOR-8536: once a queue batch was 1,700 D1 rows written an hour on
 * live, 24 Nov): the `queue-stuck` alert waits `stuck-minutes` (30) without one, so a minute late says the same.
 */
export const JUDGED_EVERY_MS = 60_000;
/** When this isolate last stamped them, by its D1 (each test's server its own). */
const judgedAt = new WeakMap<object, number>();

/** A verdict judged now (replayer.ts consume, once a batch): the replays are moving (HOR-7874). At most once a JUDGED_EVERY_MS an isolate. */
export async function noteJudged(env: Env, now: number) {
  const last = judgedAt.get(d1Of(env.DB));
  if (last !== undefined && now - last < JUDGED_EVERY_MS && now >= last) return;
  judgedAt.set(d1Of(env.DB), now);
  await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(JUDGED_KEY, now).run();
}

/** A job no longer waiting: judged, given up, or no longer wanted by its object. */
export async function forgetJob(env: Env, job: string) {
  await env.DB.prepare('DELETE FROM replay_waiting WHERE job = ?1').bind(job).run();
  forgetWaits(env);
}

/**
 * The hourly sweep's (HOR-8473): a job whose message last went before `before` and that no place plays is lost (its
 * retries used up, past the queue's retention), parked, ready at once, so a pull sends it in its turn; `most` at most,
 * highest first. A place 11 to 100 (HOR-8305), or a job its row waits for in spare room with it (its chain, backlog or
 * gear's acts, SPARE_PLACE up to under SPARE_HOLD_MOST: under the row, at a flag's or a climb's where the row went at
 * one, HOR-9367), parked or lost and asked SPARE_WAIT_MOST_MS before `now` or longer, goes up to the foot of a place's
 * priority: its wait in spare room is over. A chain's later rounds (CHAIN_LATER, its share) and its jobs past the
 * account's day share (CHAIN_PAST_SHARE) stay where they are. How many were lost.
 *
 * Before HOR-9367 the band ended under CHAIN_LATER: a place lifted at a flag's or a climb's priority had its own job
 * lifted and not its gear's (149.5, 249.5), which waited on live under 54,000 climbs that never drained, the place proven
 * by its own replay and "being checked" for good.
 */
export async function shelveLost(env: Env, before: number, most: number, now: number): Promise<number> {
  const lost = await env.DB.prepare(
    `UPDATE replay_waiting SET ready = ?2, taken = NULL, resent = resent + 1
     WHERE job IN (SELECT job FROM replay_waiting WHERE ready IS NULL AND sent < ?1 ORDER BY priority DESC, sent LIMIT ?3) RETURNING job`,
  )
    .bind(before, now, most)
    .all<{ job: string }>();
  await env.DB.prepare(
    `UPDATE replay_waiting SET priority = ?1
     WHERE ready IS NOT NULL AND asked <= ?2 AND priority < ?1 AND (reason = 'place' OR (reason IN ('chain', 'backlog', 'item') AND priority >= ?3 AND priority < ?4 AND priority != ?5))`,
  )
    .bind(REASONS.place, now - SPARE_WAIT_MOST_MS, SPARE_PLACE - 1, SPARE_HOLD_MOST, CHAIN_LATER)
    .run();
  forgetWaits(env);
  return lost.results.length;
}

/**
 * What the owner's view shows of the jobs waiting: how many, how many placing runs, sent again, and the oldest's age;
 * the proven chains' (HOR-7772): their runs waiting, and the accounts whose place waits on them; and the background's:
 * the accounts proving a backlog, and the unproven runs in those backlogs.
 */
export async function waitingNow(env: Env, now: number, since: number | null = null) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS jobs, MIN(asked) AS oldest, SUM(priority >= 500) AS placing, SUM(reason = 'place' AND priority < 500) AS spare, SUM(resent > 0) AS resent, SUM(ready IS NOT NULL) AS parked,
       SUM(reason = 'chain') AS chain, COUNT(DISTINCT CASE WHEN reason = 'chain' THEN account || ':' || mode END) AS heroes,
       SUM(reason = 'background') AS background, SUM(CASE WHEN reason = 'background' THEN behind END) AS backlog,
       MIN(CASE WHEN reason = 'background' THEN asked END) AS backgroundOldest FROM replay_waiting`,
  ).first<{ jobs: number; oldest: number | null; placing: number | null; spare: number | null; resent: number | null; parked: number | null; chain: number | null; heroes: number | null; background: number | null; backlog: number | null; backgroundOldest: number | null }>();
  return {
    jobs: row?.jobs ?? 0,
    placing: row?.placing ?? 0,
    // Places 11 to 100 waiting in spare room (HOR-8305): under a place's priority till the sweep lifts them.
    spare: row?.spare ?? 0,
    resent: row?.resent ?? 0,
    // Parked in D1 for a pull (HOR-8473); the rest have a message on the queue or a place playing them.
    parked: row?.parked ?? 0,
    oldestMinutes: row?.oldest ? Math.round((now - row.oldest) / 60_000) : null,
    chain: row?.chain ?? 0,
    chainHeroes: row?.heroes ?? 0,
    // The background (HOR-7772): the accounts proving their backlog (a job each), and those backlogs' unproven runs.
    background: row?.background ?? 0,
    backlog: row?.backlog ?? 0,
    // The oldest background job's wait (HOR-7849): deploy/beta.sh's last gate calls one waiting 15 minutes parked.
    backgroundOldestMinutes: row?.backgroundOldest ? Math.round((now - row.backgroundOldest) / 60_000) : null,
    // The background jobs asked since a moment (`since`: an update's baseline, maintenance.ts): how many and the oldest's
    // wait, so a job parked by the update is told from one already parked before it.
    ...(since !== null && { backgroundSince: await backgroundSince(env, now, since) }),
  };
}

/** The background jobs asked at or after `since`: how many, and the oldest's wait in minutes (null with none). */
async function backgroundSince(env: Env, now: number, since: number) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS jobs, MIN(asked) AS oldest FROM replay_waiting WHERE reason = 'background' AND asked >= ?1").bind(since).first<{ jobs: number; oldest: number | null }>();
  return { since, jobs: row?.jobs ?? 0, oldestMinutes: row?.oldest ? Math.round((now - row.oldest) / 60_000) : null };
}
