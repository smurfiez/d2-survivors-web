// Moderation on the online boards (HOR-7091; the design, sections 7 and 8), all of it reversible: a run hidden and shown
// again, an account hidden (shadow hiding) or banned and given back, each with its reason in D1's moderation log, and
// the ban waves a refused replay marks (replays.ts, boardRows.ts markWave) applied once due. The moderator's way in is
// /v1/admin/..., behind the ADMIN_KEY secret the deploy tooling holds (online/secrets.ts, tools/online-mod.ts reads it
// from .env.deploy); without the key every call is 404, as if there were none.
//
// - **A hidden run** stays on the boards for its own player alone (boards.ts): the account object holds the mark
//   (runs.hidden) and writes the row again.
// - **A hidden account** (state 'hidden', as a refused replay leaves it) shows to no one but itself; it still plays.
// - **A banned account** (state 'banned') can't sign in to play (accounts.ts mayPlay), and its runs leave every board.
//   An unban gives back the state it had before the ban (accounts.before_ban).
// - **A ban wave** bans every account marked for a wave that's due, in one go, each logged with the replay's reason.
//   Run by the owner's tool, or by the hourly cron where BAN_WAVES is 'auto' (the owner's call: off by default).
// - **The replays' dials** (replayCost.ts, HOR-7090): the day's Containers use against its ceiling, the jobs waiting,
//   and each dial; the owner's number for a dial at once, with no deploy, logged as `replays`.
// - **Flagged accounts** (`flagged`, HOR-7468): every account the replays flagged (replays.ts flag: tier 2's flags,
//   replays that errored on every try, silent Hardcore ends, refusals), newest first, with its counts, its last flag's
//   reason and whether a moderator acted on it since. An account a replay can't check (HOR-7464) has its errored jobs
//   asked for again once the cause is fixed (`replay-again`), and a run held "being checked" by them may be settled
//   (`run/settle`): looked at and found honest, it ranks. A run whose page played another build than the replays'
//   simulation (`other-build`, HOR-7802), or whose start no replay plays (`unplayable`, HOR-7600's re-draft), is held
//   "being checked" the same way, listed apart with what it claims and counted as no flag; nothing proves it, so it's
//   settled only with `--unplayable` (HOR-7772's red team, round 5b).
// - **A locked Hardcore hero freed** (`run/free-locked`, HOR-8446): her tail known lost, her run's tail job asked for
//   without it, which settles her as any tail does instead of LAY TO REST's burial; logged as `free-locked`.
// - **Repairs with no deploy** (repair.ts; the owner's 28 Nov): a run's state whole (`run/state`, read-only); a run's
//   fields from a whitelist (`run/repair`: today the tail rule's lock, lifted as she stood or put back), logged as
//   `repair-run` with the values it replaced; one hero put back from a backup, the rest of the save as it stands
//   (`account/restore-hero`), logged as `restore-hero` with the save it replaced kept to undo it; the board places
//   HOR-8921 lost given back (`account/restore-records`, restoreRecords.ts, HOR-8934), logged as `restore-records`, and
//   undone with `undo`. Each a dry run unless `apply`, done inside the account object as one of its calls.
// - **Online play shut, and its line** (shut.ts, HOR-7092): the switch, logged as `shut` and `open`, and the owner's
//   line in English and Korean, logged as `shut-line`, each at once and with no deploy; and an online update's notice
//   (HOR-7716: when it starts and when online is back), logged as `update` and `update-clear`; and the beta's page
//   minimum (HOR-8106: the commit /next/ serves, older beta pages refused), logged as `page-min`.
// - **A name reset** (HOR-7092, the owner's answers of 9 Nov: no insulting, hateful or impersonating names): the
//   account given a generic name, unique as every name is (names.ts genericName), logged as `reset-name` with the old
//   name; the game asks its player for a name while `accounts.name_reset` is set, saying why.
// - **Junk loot** (HOR-8420, junkLoot.ts): an account marked by a moderator's hand, never anything automatic, keeps
//   nothing better than magic from its runs, nor their gold, and its sales in the camp pay 1 gold; logged as `junk-loot`
//   and `junk-loot-off`. Nothing tells the player.
// - **Integrity notes** (`integrity`, integrity.ts): the accounts whose runs carried a note that says something (the
//   desktop app's app.asar patched, a page script), read from their run facts. A signal for a moderator to read, never
//   acted on by itself: nothing here or anywhere refuses, flags or hides by it.
// - **The log's two years** (the same answers): the hourly cron deletes its lines older than that (`sweepModeration`).
// - **The alerts** (alerts.ts, opsCheck.ts, HOR-7538): what the check would find now, the alerts firing and clearing,
//   where they go and the dials; the owner's number for a dial, logged as `alerts`; and the check run at once, sent
//   where ALERT_TO says (the players-blocked ones where ALERT_BLOCKED_TO says, HOR-7874), logged as `alerts-check` (the
//   staging drill's); and a test email through each Worker's players-blocked path, logged as `alerts-test`, staging's
//   alone.
// - **The beta's invite codes** (invites.ts, HOR-7814): made (`invites-new`), listed with who used each, and revoked
//   (`invite-revoke`), which takes the admission of the account that used it back. The log names a code by its number;
//   the codes are in the owner's command output alone.
// - **Old builds' replay jobs retired at a release** (retire.ts, the owner's 28 Nov: "keep what matters"): a dry run of
//   the queue a page at a time, then one account object at a time by the tool (tools/online-retire.ts), each logged as
//   `retire-jobs`; never destructive, and `unretire` asks them again (`unretire-jobs`).
import { askAccount, askAccountWithin } from './account.ts';
import { waitsOf } from './waits.ts';
import { accountExport, type ObjectExport } from './accountExport.ts';
import type { ObjectDump } from './selfhostMove.ts';
import { tellAdmitted, tellState } from './session.ts';
import { addressHash, cleanAddress, foldAddress, identityHash } from './addresses.ts';
import type { Account } from './accounts.ts';
import { sameText } from './crypto.ts';
import { hasSimulation, packKey, simulationNow } from './replayer.ts';
import { betaCopyEnv, MODES, type Env, type Mode } from './env.ts';
import { ApiError, BETA_COPY_BODY_MOST, json, readJson } from './http.ts';
import { seedSave } from './beta.ts';
import { askGate, type GateCount } from './gate.ts';
import { DAY } from './limits.ts';
import { claimName, genericName, nameKey } from './names.ts';
import { cleanName } from '../../src/leaderboard/name.ts';
import { adminView, readLine, readPageMin, readUpdate, setNotice, shutState, UPDATE_MOST_MS } from './shut.ts';
import { ALERT_DIALS, alertDialNamed, alertDials, alertFits, alertPlaces, askTest, BLOCKING, CHECKED_KEY, clearingNow, firingNow, lastTest, setAlertDial, type AlertDials, type Sent } from './alerts.ts';
import { checkAlerts, measure } from './opsCheck.ts';
import { INVITES_MOST, invitesOn, listInvites, makeInvites, revokeInvite } from './invites.ts';
import { kitsServed } from './playerKits.ts';
import { playersBack, playersNow } from './playerReplays.ts';
import { CONTAINER_DOLLARS_A_SECOND, containerDay, DIALS, dialNamed, fits, replayDials, setDial, waitingNow, type ReplayDials } from './replayCost.ts';
import { enginesNow } from './engines.ts';
import { applyReset, applySiegeReset, planReset, planSiegeReset, undoReset } from './boardReset.ts';
import { buildsOf, keepOf, PAGE_MOST, retireAccount, retiredSince, retirePage, shareOf, unretireAccount } from './retire.ts';
import { repairLine } from './repair.ts';
import { logKey, type RedraftReleased } from './replays.ts';
import { logJson } from './logStore.ts';
import { keptKinds, LISTED_ACTIONS, runningPageName, scanArchive, scanArchiveRunning, scanArchiveScripted, scriptedPageName, shapesOfLogs, unpressedPageName } from './unpressed.ts';
import { appealFiled, appealsList } from './standing.ts';

/** Who did it, as the log names them: the owner's tool sends its own, the cron is 'wave'. */
const ACTOR = /^[A-Za-z0-9 ._@-]{1,40}$/;
/** A reason is required, and short. */
const REASON_MOST = 500;

/** The call carries the admin key; a 404 otherwise (no key set, none sent, a wrong one), as for a call that isn't. */
/** The gate, where this environment has one. */
function gate(env: Env): DurableObjectNamespace {
  if (!env.GATE) throw new ApiError(404, 'no_gate', 'This environment has no cap.');
  return env.GATE;
}

function admitted(request: Request, env: Env) {
  const key = env.ADMIN_KEY;
  const sent = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!key || key.length < 32 || !sent || !sameText(sent, key)) throw new ApiError(404, 'not_found', 'No such call.');
}

interface Asked {
  actor: string;
  reason: string;
}

function asked(body: Record<string, unknown>): Asked {
  const actor = typeof body.actor === 'string' && ACTOR.test(body.actor) ? body.actor : 'owner';
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > REASON_MOST) throw new ApiError(400, 'reason', `Every action takes a reason, ${REASON_MOST} characters at most.`);
  return { actor, reason };
}

/** One line in the log. */
export async function logged(env: Env, now: number, entry: { actor: string; action: string; account?: string | null; mode?: string | null; run?: string | null; reason: string }) {
  await env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(now, entry.actor, entry.action, entry.account ?? null, entry.mode ?? null, entry.run ?? null, entry.reason)
    .run();
}

async function account(env: Env, id: unknown): Promise<Account & { before_ban: string | null }> {
  if (typeof id !== 'string' || !/^a[A-Za-z0-9_-]{8,40}$/.test(id)) throw new ApiError(400, 'account', 'account is an account id.');
  const found = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?1').bind(id).first<Account & { before_ban: string | null }>();
  if (!found) throw new ApiError(404, 'no_account', 'No such account.');
  return found;
}

/** An account by its id, or else by its name (any case, names.ts nameKey): the beta's seed names it either way (HOR-8709). */
async function accountByIdOrName(env: Env, given: unknown): Promise<Account> {
  if (typeof given !== 'string' || !given.trim() || given.length > 64) throw new ApiError(400, 'account', 'account is an account id or a name.');
  const byId = /^a[A-Za-z0-9_-]{8,40}$/.test(given) ? await env.DB.prepare('SELECT * FROM accounts WHERE id = ?1').bind(given).first<Account>() : null;
  if (byId) return byId;
  const named = await env.DB.prepare('SELECT a.* FROM names n JOIN accounts a ON a.id = n.account WHERE n.key = ?1').bind(nameKey(given.trim())).first<Account>();
  if (!named) throw new ApiError(404, 'no_account', 'No account has that id or name.');
  return named;
}

/** A run's account and mode, from its board row, or as the call names them. */
async function runOwner(env: Env, body: Record<string, unknown>): Promise<{ run: string; account: Account; mode: Mode }> {
  const run = body.run;
  if (typeof run !== 'string' || !/^r[A-Za-z0-9]{16}$/.test(run)) throw new ApiError(400, 'run', 'run is a run id.');
  // A clear a reset took off the boards is found in their archive (boardReset.ts): a case past the tier stays workable.
  // The Siege's runs (HOR-8155) are found on its board and its archive alike.
  const row = await env.DB.prepare(
    'SELECT account, mode FROM board_runs WHERE id = ?1 UNION ALL SELECT account, mode FROM board_runs_reset WHERE id = ?1 UNION ALL SELECT account, mode FROM siege_runs WHERE id = ?1 UNION ALL SELECT account, mode FROM siege_runs_reset WHERE id = ?1 LIMIT 1',
  )
    .bind(run)
    .first<{ account: string; mode: Mode }>();
  const mode = (row?.mode ?? body.mode) as Mode;
  if (!MODES.includes(mode)) throw new ApiError(404, 'no_run', 'No such run on the boards: name its account and mode.');
  return { run, account: await account(env, row?.account ?? body.account), mode };
}

/**
 * A run as its account object holds it (HOR-8460, GET /v1/admin/run?run=[&account=&mode=]): the object's whole proof of
 * it (replays.ts proofOf, `why` among it), read-only. 92 runs the server refused at a batch in a day (22 Nov) kept their
 * reason in the object alone, which live's export can't read.
 */
async function runLook(env: Env, url: URL, now: number) {
  const { run, owner, mode } = await runFound(env, url.searchParams.get('run'), url.searchParams.get('account'), url.searchParams.get('mode'));
  const answer = await askAccount(env, { op: 'runProof', run, whole: true, mode, account: { id: owner.id, created: owner.created }, now });
  if (!answer.ok) throw new ApiError(404, 'no_run', 'No such run in that account and mode.');
  return { account: owner.id, name: owner.name, mode, ...((await answer.json()) as Record<string, unknown>) };
}

/**
 * A run's account and mode: from its facts (run_facts, every ended run's) or its board row, else as the call names them
 * (a run open, or one whose facts never reached D1).
 */
async function runFound(env: Env, run: unknown, named: unknown, namedMode: unknown): Promise<{ run: string; owner: Account; mode: Mode }> {
  if (typeof run !== 'string' || !/^r[A-Za-z0-9]{16}$/.test(run)) throw new ApiError(400, 'run', 'run is a run id.');
  const row = await env.DB.prepare(
    'SELECT account, mode FROM run_facts WHERE run = ?1 UNION ALL SELECT account, mode FROM board_runs WHERE id = ?1 UNION ALL SELECT account, mode FROM board_runs_reset WHERE id = ?1 LIMIT 1',
  )
    .bind(run)
    .first<{ account: string; mode: Mode }>();
  const mode = (row?.mode ?? namedMode) as Mode;
  if (!MODES.includes(mode)) throw new ApiError(404, 'no_run', 'No such run in the facts or on the boards: name its account and mode.');
  return { run, owner: await account(env, row?.account ?? named), mode };
}

/**
 * A run's state whole as its account object holds it (`run/state`, repair.ts runStateOf): its end, lock, replay and
 * proof, its jobs, its tail, its batches, what it waits on, and the repairs `run/repair` would take. Read-only.
 */
async function runStateLook(env: Env, url: URL, now: number) {
  const { run, owner, mode } = await runFound(env, url.searchParams.get('run'), url.searchParams.get('account'), url.searchParams.get('mode'));
  const answer = await askAccount(env, { op: 'runRepairState', run, mode, account: { id: owner.id, created: owner.created }, now });
  const read = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
  if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'no_run'), String(read.message ?? 'No such run in that account and mode.'));
  return { account: owner.id, name: owner.name, mode, ...read };
}

/**
 * The most lock lines the look at live's locked heroes reads (lockedNow). Every Hardcore end by silence, a reload or a
 * refusal writes one, most freed by their tail minutes later, so it's the lock events of the days read, not the heroes
 * locked at once (10 in 18,626 accounts, 7 Dec); past it the answer says `truncated`.
 */
export const LOCKED_LINES_MOST = 2000;
/** The most accounts it asks: each an account object's call, given LOCKED_ASK_MS at most (a busy object is counted unread). */
export const LOCKED_ASKED_MOST = 200;
export const LOCKED_ASK_MS = 5_000;

/**
 * Live's Hardcore heroes locked by the tail rule (HOR-9443, `GET /locked`, `online-mod locked`): each lock is its own
 * account object's, with no list of them all, so a lock writes a line in the moderation log (actor `runs`, action
 * `locked`: replays.ts locked), and this reads those of the last `days` (7; 30 at most) by the actor index, newest
 * first, then asks each account's object which of its heroes are locked now. Each still locked: her account and name,
 * mode, class, run, how her run ended (`reason`), whether her tail came (`replay`: `waiting` for none, `tail` for one
 * whose replay is asked), since when, how many minutes, and when her player may lay her to rest. `freed`: lines of runs
 * locked no longer; `truncated` where the window held more lines than it reads (the oldest left out). A lock from
 * before the line was written (this update) isn't seen. It changes nothing; asking an object its run state lets it
 * finish what it had left (a run's end cut short, a replay unasked), as any call of it does.
 */
async function lockedNow(env: Env, url: URL, now: number) {
  const asked = Number(url.searchParams.get('days') ?? 7);
  const days = Number.isFinite(asked) ? Math.min(30, Math.max(1, asked)) : 7;
  // By the actor index's order (actor, action, at), newest first: a window of time, no sort.
  const { results } = await env.DB.prepare(
    "SELECT account, mode, run, at FROM moderation INDEXED BY moderation_actor WHERE actor = 'runs' AND action = 'locked' AND at >= ?1 ORDER BY at DESC LIMIT ?2",
  )
    .bind(now - days * DAY, LOCKED_LINES_MOST)
    .all<{ account: string | null; mode: string | null; run: string | null; at: number }>();
  const objects = new Map<string, { account: string; mode: Mode; runs: Set<string> }>();
  for (const line of results) {
    if (!line.account || !MODES.includes(line.mode as Mode) || !line.run) continue;
    const key = `${line.account}:${line.mode}`;
    if (!objects.has(key)) objects.set(key, { account: line.account, mode: line.mode as Mode, runs: new Set() });
    objects.get(key)!.runs.add(line.run);
  }
  const heroes: Record<string, unknown>[] = [];
  let freed = 0;
  let unread = 0;
  for (const { account: id, mode, runs } of [...objects.values()].slice(0, LOCKED_ASKED_MOST)) {
    try {
      const owner = await account(env, id);
      const answer = await askAccountWithin(env, { op: 'runState', mode, account: { id: owner.id, created: owner.created }, now }, LOCKED_ASK_MS);
      if (!answer) throw new Error(`no answer in ${LOCKED_ASK_MS / 1000} s`);
      if (!answer.ok) throw new Error(`answered ${answer.status}`);
      const state = (await answer.json()) as { locked?: { cls: string; run: string; reason: string | null; replay: string | null; lockedSince: number; restAt: number }[] };
      const locked = state.locked ?? [];
      freed += [...runs].filter((run) => !locked.some((l) => l.run === run)).length;
      for (const l of locked) heroes.push({ account: owner.id, name: owner.name ?? null, mode, ...l, minutes: Math.floor((now - l.lockedSince) / 60_000) });
    } catch (error) {
      unread++;
      console.warn(`[moderation] ${id}:${mode}'s locks unread: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  heroes.sort((a, b) => (a.lockedSince as number) - (b.lockedSince as number));
  return { days, lines: results.length, truncated: results.length >= LOCKED_LINES_MOST, accounts: objects.size, asked: Math.min(objects.size, LOCKED_ASKED_MOST), unread, freed, heroes };
}

/** The account's state set, and logged. A ban keeps the state it had, which its unban gives back. */
async function setState(env: Env, now: number, id: unknown, action: 'hide-account' | 'unhide-account' | 'ban' | 'unban', who: Asked) {
  const found = await account(env, id);
  let state = found.state;
  let before: string | null = found.before_ban;
  if (action === 'ban') {
    if (found.state !== 'banned') [state, before] = ['banned', found.state];
  } else if (action === 'unban') {
    if (found.state === 'banned') [state, before] = [(found.before_ban === 'hidden' ? 'hidden' : 'active') as Account['state'], null];
  } else if (found.state !== 'banned') state = action === 'hide-account' ? 'hidden' : 'active';
  else before = action === 'hide-account' ? 'hidden' : 'active';
  // Its version bumped in the same write (`auth_v`, HOR-7592): what its objects order the change by.
  const written = await env.DB.prepare('UPDATE accounts SET state = ?1, before_ban = ?2, auth_v = auth_v + 1 WHERE id = ?3 RETURNING auth_v').bind(state, before, found.id).first<{ auth_v: number }>();
  // A ban taken back takes its wave's mark with it; a ban by a wave marks it applied (applyWaves). An account shown again
  // takes back a wave's mark not yet applied (HOR-7484): a moderator who looked at a refusal and found it honest saw the
  // next wave ban it all the same.
  if (action === 'unban') await env.DB.prepare('DELETE FROM ban_waves WHERE account = ?1').bind(found.id).run();
  if (action === 'unhide-account') await env.DB.prepare('DELETE FROM ban_waves WHERE account = ?1 AND applied IS NULL').bind(found.id).run();
  // Logged as D1 holds it, before the objects are told: telling them may fail, and the call is tried again then.
  await logged(env, now, { actor: who.actor, action, account: found.id, reason: who.reason });
  // Both of its objects told, with D1's version (HOR-7592): they check its playing calls' sessions, and a ban acts on the
  // next. Told whether or not D1's changed, so a call that failed here does it when tried again.
  await tellState(env, found, state, written?.auth_v ?? (found.auth_v ?? 0) + 1, now);
  // Shown again, its refused runs' faulted items and the essences taken back are its own again, in both modes (HOR-8171):
  // the moderator found it honest, and most refusals so far were our own bugs.
  const lifted: Record<string, number> = {};
  if (action === 'unhide-account') {
    for (const mode of MODES) {
      const answer = await askAccount(env, { op: 'liftFaults', why: `the account shown again by ${who.actor}: ${who.reason}`, mode, account: { id: found.id, created: found.created }, now });
      lifted[mode] = answer.ok ? (((await answer.json()) as { lifted?: number }).lifted ?? 0) : 0;
    }
  }
  return { account: found.id, name: found.name, state, was: found.state, ...(action === 'unhide-account' && { lifted }) };
}

/**
 * Junk loot (HOR-8420, junkLoot.ts): the mark set on an account (`on`), or lifted, by a moderator's hand alone. Both of
 * its objects told first, which hold it (read as each run ends and at each sale in the camp), then logged as
 * `junk-loot` or `junk-loot-off`. An object that fails to take it fails the call, nothing logged, and the call is made
 * again: the same mark set twice changes nothing. Lifted, it stops from the next run's end; what runs before took stays
 * taken.
 */
async function setJunkLoot(env: Env, now: number, id: unknown, on: boolean, who: Asked) {
  const found = await account(env, id);
  const was: Record<string, boolean> = {};
  for (const mode of MODES) {
    const answer = await askAccount(env, { op: 'junkLoot', on, at: now, mode, account: { id: found.id, created: found.created }, now });
    if (!answer.ok) throw new ApiError(503, 'not_told', `The account's ${mode} object didn't take it: nothing logged, try again.`);
    was[mode] = ((await answer.json()) as { was?: boolean }).was === true;
  }
  await logged(env, now, { actor: who.actor, action: on ? 'junk-loot' : 'junk-loot-off', account: found.id, reason: who.reason });
  return { account: found.id, name: found.name, junkLoot: on, was };
}

/** How long the moderation log keeps a line: two years (the owner's answers of 9 Nov, HOR-7092). */
export const MODERATION_KEPT_MS = 730 * DAY;

/** The log's lines older than two years deleted (the hourly cron's). */
export async function sweepModeration(env: Env, now: number) {
  const gone = await env.DB.prepare('DELETE FROM moderation WHERE at < ?1').bind(now - MODERATION_KEPT_MS).run();
  return gone.meta.changes ?? 0;
}

/** Generic names tried before giving up: 145,800 of them, so a second try is already rare. */
const NAME_TRIES = 20;

/**
 * The account's name reset to a generic one (an insulting, hateful or impersonating name), claimed as any name is so it
 * stays unique, its old name freed. `name_reset` marks it for the game, which asks the player for a name and says why.
 * Logged with the old name and the new.
 */
async function resetName(env: Env, now: number, id: unknown, who: Asked) {
  const found = await account(env, id);
  if (found.name === null) throw new ApiError(409, 'no_name', 'That account has no name yet.');
  for (let i = 0; i < NAME_TRIES; i++) {
    const name = genericName();
    if (cleanName(name) !== name || !(await claimName(env, found.id, name))) continue;
    await env.DB.prepare('UPDATE accounts SET name = ?1, name_reset = ?2 WHERE id = ?3').bind(name, now, found.id).run();
    await logged(env, now, { actor: who.actor, action: 'reset-name', account: found.id, reason: `"${found.name}" to "${name}": ${who.reason}` });
    return { account: found.id, was: found.name, name };
  }
  throw new ApiError(503, 'no_generic_name', 'No free generic name was found: try again.');
}

/** The waves due by `now` (YYYY-MM-DD on or before today): each account marked, once. */
export async function dueWaves(env: Env, now: number) {
  const today = new Date(now).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(
    `SELECT w.account, w.mode, w.wave, w.why, a.name, a.state FROM ban_waves w JOIN accounts a ON a.id = w.account
     WHERE w.applied IS NULL AND w.wave <= ?1 ORDER BY w.wave, w.account`,
  )
    .bind(today)
    .all<{ account: string; mode: string; wave: string; why: string; name: string | null; state: string }>();
  return results;
}

/** Every due wave applied: each account marked banned, with the replay's reason in the log. */
export async function applyWaves(env: Env, now: number, actor = 'wave') {
  const due = await dueWaves(env, now);
  const banned: string[] = [];
  for (const w of due) {
    // Each account on its own (HOR-7484): one gone meanwhile (deleted) threw, and the rest of the wave waited.
    try {
      if (w.state !== 'banned' && !banned.includes(w.account)) {
        await setState(env, now, w.account, 'ban', { actor, reason: `ban wave ${w.wave} (${w.mode}): ${w.why}` });
        banned.push(w.account);
      } else if (w.state === 'banned' && !banned.includes(w.account)) {
        // Banned in D1 already, its mark not applied: a wave whose objects' write failed (HOR-7592), told again here, at
        // D1's version, and logged as the wave's ban was.
        const held = await env.DB.prepare('SELECT created, auth_v FROM accounts WHERE id = ?1').bind(w.account).first<{ created: number; auth_v: number }>();
        if (!held) throw new Error('the account is gone');
        await logged(env, now, { actor, action: 'ban', account: w.account, reason: `ban wave ${w.wave} (${w.mode}): ${w.why} (its objects told again)` });
        await tellState(env, { id: w.account, created: held.created }, 'banned', held.auth_v, now);
        banned.push(w.account);
      }
      await env.DB.prepare('UPDATE ban_waves SET applied = ?1 WHERE account = ?2 AND mode = ?3').bind(now, w.account, w.mode).run();
    } catch (error) {
      console.error(`[waves] ${w.account}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { due: due.length, banned };
}

/** One account as a moderator looks it up: its state, its runs on the boards with their proof and hiding, its wave, its runs' guard failures (HOR-8129). */
async function lookUp(env: Env, url: URL) {
  const id = url.searchParams.get('id');
  const name = url.searchParams.get('name');
  const run = url.searchParams.get('run');
  let ids: string[] = [];
  if (id) ids = [id];
  // A run on no board is found by its guard failures, where it had any (HOR-8129).
  else if (run) ids = (await env.DB.prepare('SELECT account FROM board_runs WHERE id = ?1 UNION SELECT account FROM board_runs_reset WHERE id = ?1 UNION SELECT account FROM siege_runs WHERE id = ?1 UNION SELECT account FROM siege_runs_reset WHERE id = ?1 UNION SELECT account FROM guard_fails WHERE run = ?1').bind(run).all<{ account: string }>()).results.map((r) => r.account);
  else if (name) ids = (await env.DB.prepare('SELECT id FROM accounts WHERE lower(name) = lower(?1) LIMIT 20').bind(name).all<{ id: string }>()).results.map((r) => r.id);
  else throw new ApiError(400, 'which', 'Look up by id=, name= or run=.');
  const out = [];
  for (const a of ids) {
    const found = await env.DB.prepare('SELECT id, name, created, state, before_ban, admitted FROM accounts WHERE id = ?1').bind(a).first();
    if (!found) continue;
    const runs = await env.DB.prepare('SELECT id, mode, tier, class, level, time, ended, proof, hidden FROM board_runs WHERE account = ?1 ORDER BY ended DESC LIMIT 50').bind(a).all<{ id: string; mode: Mode; proof: string } & Record<string, unknown>>();
    // A place "being checked" says what it waits behind (HOR-8110): "rAa1 waits behind refused rAa2".
    for (const r of runs.results) if (r.proof === 'checking') (r as Record<string, unknown>).waits = await waitsOf(env, { id: String(found.id), created: Number(found.created) }, r.mode, r.id, Date.now());
    const waves = await env.DB.prepare('SELECT mode, wave, why, marked, applied FROM ban_waves WHERE account = ?1').bind(a).all();
    const log = await env.DB.prepare('SELECT at, actor, action, mode, run, reason FROM moderation WHERE account = ?1 ORDER BY id DESC LIMIT 20').bind(a).all();
    // What failed on the player's page in the account's latest runs (HOR-8129): the count, and the first's system and moment.
    const guard = await env.DB.prepare('SELECT run, mode, count, first_where, first_act, first_tick, at FROM guard_fails WHERE account = ?1 ORDER BY at DESC LIMIT 20').bind(a).all();
    // Its clears a reset took off the boards (boardReset.ts), with the reset's time.
    const reset = await env.DB.prepare('SELECT id, mode, tier, class, level, time, ended, proof, hidden, reset_at FROM board_runs_reset WHERE account = ?1 ORDER BY ended DESC LIMIT 50').bind(a).all();
    // Junk loot (HOR-8420): the mark as the log's latest junk-loot or junk-loot-off line has it; null where none was ever set.
    const junk = await env.DB.prepare("SELECT at, actor, action, reason FROM moderation WHERE account = ?1 AND action IN ('junk-loot', 'junk-loot-off') ORDER BY id DESC LIMIT 1").bind(a).first<{ at: number; actor: string; action: string; reason: string }>();
    const junkLoot = junk ? { on: junk.action === 'junk-loot', at: junk.at, actor: junk.actor, reason: junk.reason } : null;
    // Its runs on The Siege's board (HOR-8155), with their proof and hiding.
    const siege = await env.DB.prepare('SELECT id, mode, class, infernal, tier, kills, time, level, ended, proof, hidden FROM siege_runs WHERE account = ?1 ORDER BY ended DESC LIMIT 50').bind(a).all();
    out.push({ account: found, junkLoot, runs: runs.results, waves: waves.results, log: log.results, guardFails: guard.results, ...(reset.results.length && { reset: reset.results }), ...(siege.results.length && { siege: siege.results }) });
  }
  return { accounts: out };
}

/**
 * The refusals held for review (HOR-7725), the latest first: each `held` line the replays logged whose run no moderator
 * has applied or dropped since, with its account's name and state.
 */
async function heldNow(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT m.at, m.account, m.mode, m.run, m.reason, a.name, a.state FROM moderation m LEFT JOIN accounts a ON a.id = m.account
     WHERE m.actor = 'replays' AND m.action = 'held'
       AND NOT EXISTS (SELECT 1 FROM moderation x WHERE x.run = m.run AND x.action IN ('apply-held', 'drop-held') AND x.at >= m.at)
     ORDER BY m.at DESC LIMIT 500`,
  ).all<{ at: number; account: string; mode: string; run: string; reason: string; name: string | null; state: string | null }>();
  return { held: results };
}

/**
 * The runs whose page played another build than the replays' simulation (HOR-7802, replays.ts `other-build`), and those
 * whose start no replay plays (`unplayable`: HOR-7600's re-draft, HOR-7772's red team round 5), the latest first, each
 * with its `action`: held "being checked", along with every later place of the account's (chain.ts), none counted
 * against it, till a moderator asks the account's errored jobs again (`replay-again`, once its build's simulation is
 * served) or settles the run (`run/settle`).
 */
async function otherBuildNow(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT m.at, m.action, m.account, m.mode, m.run, m.reason, a.name, a.state FROM moderation m LEFT JOIN accounts a ON a.id = m.account
     WHERE m.actor = 'replays' AND m.action IN ('other-build', 'unplayable')
       AND NOT EXISTS (SELECT 1 FROM moderation x WHERE x.at >= m.at AND ((x.run = m.run AND x.action = 'settle-run') OR (x.account = m.account AND x.action = 'replay-again')))
     ORDER BY m.at DESC LIMIT 500`,
  ).all<{ at: number; action: string; account: string; mode: string; run: string; reason: string; name: string | null; state: string | null }>();
  return { runs: results };
}

/**
 * The actions replays.ts logs as flags (its `flag`), which the flagged list counts; and playerReplays.ts's (HOR-8447), an
 * app leased no more or (`apps-against`, HOR-8533) a run two apps agreed against at a held-back checksum; and a run
 * players' apps refused alike, the box's audit to say (`players-refused`, HOR-9052: nothing done till it does).
 */
export const FLAGS = ['flag', 'replay-error', 'silent-end', 'refused', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused', 'foreign-app'] as const;
/** The server's own lines that are no moderator's acting (replays.ts `flag`; `runs`, a speed stop: HOR-8171). */
const SERVER_ACTORS = "('replays', 'runs')";

/**
 * The accounts flagged (HOR-7468), the latest flagged first: each with its name and state, its flags by kind since
 * `since` (ms), its last flag's time, mode, run and reason, and when a moderator last acted on it (any action in the
 * log not by the replays: an unhide, a ban, a run hidden...). A run the clock ended (`speed`, by the actor `runs`,
 * HOR-8171) counts too: sped-up runs were once found only by reading their rows.
 */
export async function flaggedNow(env: Env, url: URL, now: number) {
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 50));
  const days = Number(url.searchParams.get('days'));
  const since = Number.isFinite(days) && days > 0 ? now - days * 86_400_000 : 0;
  const kinds = FLAGS.map((_, i) => `?${i + 3}`).join(', ');
  // All time: the tallies the log's triggers keep (migration 0051_moderation_flags.sql), the latest flagged first by their
  // own index (13-14 Dec, live: the count read every flag's line, ~1.6M rows and up to 1.2 s of shard 0 a look). A
  // window: its lines alone, by the log's actor index.
  const all = since === 0;
  const { results } = await (all
    ? env.DB.prepare(
        `SELECT f.account, a.name, a.state, f.total, f.flags, f.errors, f.silent, f.refused, f.speed, f.modified, f.canaries, f.last
         FROM moderation_flags f INDEXED BY moderation_flags_last JOIN accounts a ON a.id = f.account ORDER BY f.last DESC LIMIT ?1`,
      ).bind(limit)
    : env.DB.prepare(
        `SELECT m.account, a.name, a.state, COUNT(*) AS total,
       SUM(m.action = 'flag') AS flags, SUM(m.action = 'replay-error') AS errors, SUM(m.action = 'silent-end') AS silent, SUM(m.action = 'refused') AS refused,
       SUM(m.action = 'speed') AS speed, SUM(m.action = 'modified') AS modified, SUM(m.action IN ('canary', 'player-apart', 'player-audit')) AS canaries, MAX(m.id) AS last
     FROM moderation m JOIN accounts a ON a.id = m.account
     WHERE m.at >= ?1 AND ((m.actor = 'replays' AND m.action IN (${kinds})) OR (m.actor = 'runs' AND m.action = 'speed'))
     GROUP BY m.account ORDER BY last DESC LIMIT ?2`,
      ).bind(since, limit, ...FLAGS)
  ).all<{ account: string; name: string | null; state: string; total: number; flags: number; errors: number; silent: number; refused: number; speed: number; modified: number; canaries: number; last: number }>();
  const accounts = [];
  for (const r of results) {
    const last = await env.DB.prepare('SELECT at, action, mode, run, reason FROM moderation WHERE id = ?1').bind(r.last).first<{ at: number; action: string; mode: string; run: string | null; reason: string }>();
    const looked = await env.DB.prepare(`SELECT MAX(at) AS at FROM moderation WHERE account = ?1 AND actor NOT IN ${SERVER_ACTORS}`).bind(r.account).first<{ at: number | null }>();
    const { last: _id, ...counts } = r;
    accounts.push({ ...counts, lastFlag: last, moderatorLast: looked?.at ?? null });
  }
  return { since: since || null, accounts };
}

/**
 * The accounts whose runs carried an integrity note that says something (integrity.ts: a patched app.asar, a page script),
 * from their facts (run_facts.integrity, migration 0032; its partial index holds those runs alone), since `since` (ms) or
 * `days`, 7 days unset: each with its name and state, how many such runs, and its latest one's time, run, mode and note.
 * A signal for a moderator to read, nothing more: nothing is refused, flagged or hidden by it.
 */
export async function integrityNow(env: Env, url: URL, now: number) {
  const days = Number(url.searchParams.get('days'));
  const at = Number(url.searchParams.get('since'));
  const since = Number.isSafeInteger(at) && at > 0 ? at : now - (Number.isFinite(days) && days > 0 ? days : 7) * DAY;
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 200));
  // SQLite's bare columns beside MAX() are the latest run's. The flagged runs' own index (`run_facts_integrity`), named:
  // with no statistics SQLite would walk every run by its account index (run_facts_account, migration 0050) to group them.
  const { results } = await env.DB.prepare(
    `SELECT f.account, a.name, a.state, COUNT(*) AS runs, MAX(f.ended) AS last, f.run, f.mode, f.integrity
     FROM run_facts f INDEXED BY run_facts_integrity LEFT JOIN accounts a ON a.id = f.account
     WHERE f.integrity IS NOT NULL AND f.ended >= ?1
     GROUP BY f.account ORDER BY last DESC LIMIT ?2`,
  )
    .bind(since, limit)
    .all<{ account: string; name: string | null; state: string | null; runs: number; last: number; run: string; mode: string; integrity: string }>();
  return {
    since,
    accounts: results.map(({ integrity, ...r }) => {
      let note: unknown = integrity;
      try {
        note = JSON.parse(integrity);
      } catch {
        // Kept as written.
      }
      return { ...r, note };
    }),
  };
}

/**
 * The accounts whose runs showed an outside script (HOR-8849, unpressed.ts), from the moderation log's `unpressed` and
 * `pressed-running` and `quick-screens` lines (one a run and sign, by the actor `server`, written as the run's first such
 * batch arrives) and its `scripted-walk` and `window-unreached` ones (HOR-9748, written as the run ends),
 * since `since` (ms) or `days`, a day unset: each account with its name and state, its runs (the latest first: run,
 * sign, mode, time, reason) and the
 * latest's time. A note to read: nothing hides, holds or junk-loots by it. Read-only.
 */
export async function unpressedNow(env: Env, url: URL, now: number) {
  const days = Number(url.searchParams.get('days'));
  const at = Number(url.searchParams.get('since'));
  const since = Number.isSafeInteger(at) && at > 0 ? at : now - (Number.isFinite(days) && days > 0 ? days : 1) * DAY;
  const limit = Math.min(2000, Math.max(1, Number(url.searchParams.get('limit')) || 500));
  const { results } = await env.DB.prepare(
    `SELECT m.at, m.account, a.name, a.state, m.action, m.mode, m.run, m.reason FROM moderation m LEFT JOIN accounts a ON a.id = m.account
     WHERE m.action IN (${LISTED_ACTIONS.map((_, i) => `?${i + 3}`).join(', ')}) AND m.at >= ?1 ORDER BY m.at DESC LIMIT ?2`,
  )
    .bind(since, limit, ...LISTED_ACTIONS)
    .all<{ at: number; account: string; name: string | null; state: string | null; action: string; mode: string; run: string; reason: string }>();
  const accounts = new Map<string, { account: string; name: string | null; state: string | null; last: number; runs: { run: string; action: string; mode: string; at: number; reason: string }[] }>();
  for (const r of results) {
    const seen = accounts.get(r.account) ?? { account: r.account, name: r.name, state: r.state, last: r.at, runs: [] };
    seen.runs.push({ run: r.run, action: r.action, mode: r.mode, at: r.at, reason: r.reason });
    accounts.set(r.account, seen);
  }
  return { since, accounts: [...accounts.values()] };
}

/** The runs a back-scan call reads at most (each an R2 GET of its archive). */
// Each archive is parsed and its turns decoded on the server's thread: 25 a call keeps a page short beside live's play
// (the review of 9 Dec: 100 could stall the shard that holds D1 for a second or more).
export const UNPRESSED_SCAN_MOST = 25;

/**
 * The back-scan (HOR-8849): runs ended since `since` (ms) or `days` (7 unset), by their facts (run_facts), oldest first
 * from the cursor `after` (`<ended>:<run>`), `limit` a call (25 unset, UNPRESSED_SCAN_MOST at most), each one's archive
 * read from R2 (`runs/<account>/<mode>/<run>.json`; a proven run's is gone with its settling, a run's still in its
 * object has none yet) and its batches checked as they are as they arrive (unpressed.ts: `diag.unpressed`, and gear
 * presses with the world running), and its signs of a script's steering (HOR-9748). What it
 * finds, and `next` for the next call (null at the end). Read-only: it writes nothing, not even the moderation log.
 */
export async function unpressedScan(env: Env, url: URL, now: number) {
  const days = Number(url.searchParams.get('days'));
  const at = Number(url.searchParams.get('since'));
  const since = Number.isSafeInteger(at) && at > 0 ? at : now - (Number.isFinite(days) && days > 0 ? days : 7) * DAY;
  const limit = Math.min(UNPRESSED_SCAN_MOST, Math.max(1, Number(url.searchParams.get('limit')) || 25));
  const after = /^(\d{1,15}):([A-Za-z0-9_-]{1,40})$/.exec(url.searchParams.get('after') ?? '');
  const { results } = await env.DB.prepare(
    `SELECT run, account, mode, tier, ended FROM run_facts WHERE ended >= ?1 AND (ended > ?2 OR (ended = ?2 AND run > ?3)) ORDER BY ended, run LIMIT ?4`,
  )
    .bind(since, after ? Number(after[1]) : 0, after ? after[2] : '', limit)
    .all<{ run: string; account: string; mode: Mode; tier: number | null; ended: number }>();
  let archived = 0;
  const found: { account: string; mode: string; run: string; ended: number; kinds: Record<string, number>; first: string[][]; running: Record<string, number> | null; note: string }[] = [];
  for (const r of results) {
    const object = await env.RUNS?.get(logKey(r.account, r.mode, r.run)).catch(() => null);
    if (!object) continue;
    archived++;
    let archive: unknown = null;
    try {
      // Gzipped since HOR-9552, plain before it (logStore.ts).
      archive = await logJson<unknown>(object);
    } catch {
      continue;
    }
    const logs = ((archive as { batches?: unknown } | null)?.batches ?? []) as { log?: unknown }[];
    const kept = scanArchive(archive, now, await shapesOfLogs(env, Array.isArray(logs) ? logs.map((b) => b?.log) : [], now));
    const running = scanArchiveRunning(archive, now);
    const scripted = scanArchiveScripted(archive, r.tier);
    if (kept || running || scripted) {
      const note = [kept && unpressedPageName(kept), running && runningPageName(running), scripted && scriptedPageName(scripted)].filter(Boolean).join('; ');
      found.push({ account: r.account, mode: r.mode, run: r.run, ended: r.ended, kinds: kept ? keptKinds(kept) : {}, first: kept?.first ?? [], running: running?.calls ?? null, note });
    }
  }
  const last = results.at(-1);
  return { since, scanned: results.length, archived, found, next: results.length === limit && last ? `${last.ended}:${last.run}` : null };
}

/** The replays' day as the owner reads it: Containers' use against its ceiling, in seconds and dollars, the jobs waiting, the dials. */
async function replaysNow(env: Env, now: number, since: number | null = null) {
  const [day, dials, waiting, players] = await Promise.all([containerDay(env, now), replayDials(env, now), waitingNow(env, now, since), playersNow(env, now)]);
  const dollars = (seconds: number) => Math.round(seconds * CONTAINER_DOLLARS_A_SECOND * 100) / 100;
  return {
    day: day.day,
    containers: {
      seconds: Math.round(day.seconds),
      ceiling: dials.containerSeconds,
      dollars: dollars(day.seconds),
      dollarsCeiling: dollars(dials.containerSeconds),
      dollarsASecond: CONTAINER_DOLLARS_A_SECOND,
      jobs: day.jobs,
      held: day.held,
      spent: day.seconds >= dials.containerSeconds,
    },
    waiting,
    // Players' apps replaying (HOR-8447, playerReplays.ts): leases out, the day's proofs and jobs left to the box.
    players,
    dials: Object.fromEntries((Object.keys(DIALS) as (keyof ReplayDials)[]).map((k) => [DIALS[k].name, { value: dials[k], from: dials.from[k], default: DIALS[k].fallback, setting: DIALS[k].env }])),
  };
}

/**
 * The alerts as the owner reads them: where they go (the players-blocked ones apart, HOR-7874), what the check finds now
 * (nothing sent), those firing and those clearing, its last run, the dials.
 */
async function alertsNow(env: Env, now: number) {
  const dials = await alertDials(env);
  const checked = await env.DB.prepare('SELECT at FROM notices WHERE key = ?1').bind(CHECKED_KEY).first<{ at: number }>();
  const { to, blockedTo } = alertPlaces(env);
  return {
    to,
    blockedTo,
    blocking: [...BLOCKING],
    checked: checked?.at ?? null,
    now: await measure(env, now, dials),
    firing: await firingNow(env),
    clearing: await clearingNow(env),
    test: await lastTest(env),
    dials: Object.fromEntries((Object.keys(ALERT_DIALS) as (keyof AlertDials)[]).map((k) => [ALERT_DIALS[k].name, { value: dials[k], from: dials.from[k], default: ALERT_DIALS[k].fallback, setting: ALERT_DIALS[k].env }])),
  };
}

/** /v1/admin/...: the moderator's calls. */
export async function admin(request: Request, env: Env, now: number, rest: string): Promise<Response> {
  admitted(request, env);
  const url = new URL(request.url);
  if (request.method === 'GET') {
    // How a build's runs are replayed now (replayer.ts simulationNow, HOR-7718): R2's simulation, the name a service is
    // handed it under, the box holding it or not. Read by `bundle.ts put` after each put.
    if (rest === '/simulation') {
      const build = url.searchParams.get('build') ?? 'dev';
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(build)) throw new ApiError(400, 'bad_build', 'build is a build id.');
      // A commit's own simulation (HOR-7841, `?commit=`): staging's kept for its runs, which put checks it kept.
      const commit = url.searchParams.get('commit');
      if (commit !== null && !/^[0-9a-f]{7,40}$/.test(commit)) throw new ApiError(400, 'bad_commit', 'commit is a commit (7 to 40 hex).');
      // A page's game data (HOR-7863, `?data=`): whether a run on it would start, as runStart asks (hasSimulation).
      const data = url.searchParams.get('data');
      if (data !== null && !/^[0-9a-f]{1,64}$/.test(data)) throw new ApiError(400, 'bad_data', 'data is a game data hash (hex).');
      const served = await simulationNow(env, build, commit);
      if (data === null) return json(200, served);
      const pack = !!env.TABLES && (await env.TABLES.head(packKey(data)).catch(() => null)) !== null;
      return json(200, { ...served, data, pack, playable: await hasSimulation(env, build, data, now) });
    }
    if (rest === '/log') {
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      const { results } = await env.DB.prepare('SELECT * FROM moderation ORDER BY id DESC LIMIT ?1').bind(limit).all();
      return json(200, { log: results });
    }
    if (rest === '/account') return json(200, await lookUp(env, url));
    // The players' appeals (HOR-9453, standing.ts): the newest, or `?unfiled` those Linear doesn't have yet.
    if (rest === '/appeals') return json(200, { appeals: await appealsList(env, url.searchParams.has('unfiled'), Number(url.searchParams.get('limit')) || 50) });
    // A run as its account object holds it (HOR-8460): why it ended as it did (`why`: a refusal by the server at a
    // batch is written there alone), its truth, acts, jobs and claims. Its account and mode from its facts (run_facts,
    // every ended run's) or its board row, else as the call names them.
    if (rest === '/run') return json(200, await runLook(env, url, now));
    // A run's state whole, what decides what happens to it next, and the repairs `run/repair` would take (repair.ts).
    if (rest === '/run/state') return json(200, await runStateLook(env, url, now));
    // Live's Hardcore heroes locked by the tail rule now, and since when (HOR-9443).
    if (rest === '/locked') return json(200, await lockedNow(env, url, now));
    // An account's records as they are, for the stage (accountExport.ts, HOR-7871): staging's; live's on the owner's word.
    if (rest === '/account/export') {
      return json(200, await accountExport(env, url, now, async (id, created, mode, call) => {
        const answer = await askAccount(env, { op: 'export', mode, account: { id, created }, now, ...call });
        const body = (await answer.json()) as ObjectExport & { error?: string; message?: string };
        if (!answer.ok) throw new ApiError(answer.status, body.error ?? 'export', body.message ?? 'The account object refused the export.');
        return body;
      }));
    }
    if (rest === '/waves') return json(200, { today: new Date(now).toISOString().slice(0, 10), due: await dueWaves(env, now) });
    // The cap (gate.ts, HOR-7092): how many are online and waiting, and the cap.
    if (rest === '/players') return json(200, await askGate<GateCount>(gate(env), { op: 'count', now }));
    // The replays (replayCost.ts, HOR-7090): the day's Containers use, the jobs waiting, the dials.
    // `since` (ms): the background jobs asked since then apart (an update's baseline, maintenance.ts watch and verify).
    if (rest === '/replays') {
      const since = Number(url.searchParams.get('since'));
      return json(200, await replaysNow(env, now, Number.isSafeInteger(since) && since > 0 ? since : null));
    }
    // The replay kits players' apps fetch to replay other builds' runs (playerKits.ts), read fresh: checked by kitPack.ts put.
    if (rest === '/kits') return json(200, { kits: [...(await kitsServed(env, now, true)).values()] });
    // The accounts the replays flagged (HOR-7468).
    if (rest === '/flagged') return json(200, await flaggedNow(env, url, now));
    // The accounts whose runs' integrity notes say something (integrity.ts): a signal to read, never acted on by itself.
    if (rest === '/integrity') return json(200, await integrityNow(env, url, now));
    // The accounts whose runs showed an outside script (HOR-8849, unpressed.ts): a note to read, never acted on by itself.
    if (rest === '/unpressed') return json(200, await unpressedNow(env, url, now));
    // Their back-scan over the runs' R2 archives, a page a call: read-only.
    if (rest === '/unpressed/scan') return json(200, await unpressedScan(env, url, now));
    // Runs proven and refused by the page's engine family, a day at a time (HOR-8091, engines.ts).
    if (rest === '/engines') return json(200, await enginesNow(env, url, now));
    // The refusals held for review (HOR-7725): many players refused at once, or replays erring, held the punishment.
    if (rest === '/held') return json(200, await heldNow(env));
    // The runs played on another build than the replays' (HOR-7802): held "being checked", never refused.
    if (rest === '/other-build') return json(200, await otherBuildNow(env));
    // HOR-9072: an account's places held behind a refusal, and what the soft refusals' pass would release (a dry run,
    // nothing written); the watch's read of the latest refusals and the places behind them; and the account-modes with
    // places "being checked" past `hours`, which the one-off pass asks one by one.
    if (rest === '/chain/soft') return json(200, await chainSoft(env, url.searchParams.get('id'), url.searchParams.get('mode'), false, now));
    if (rest === '/stuck') return json(200, await stuckNow(env, url, now));
    if (rest === '/stuck/accounts') return json(200, await stuckAccounts(env, url, now));
    // HOR-9399: an account and mode's jobs left as an error for a start's re-draft that places still hold (a dry run,
    // nothing written), and the account-modes the replays flagged so, which the one-off pass asks one by one.
    if (rest === '/redraft') return json(200, await redraftPass(env, url.searchParams.get('id'), url.searchParams.get('mode'), false, now));
    if (rest === '/redraft/accounts') return json(200, await redraftAccounts(env));
    // An account's save backups (HOR-7725), both modes, newest first.
    if (rest === '/backups') {
      const found = await account(env, url.searchParams.get('id'));
      const backups: Record<string, unknown> = {};
      for (const mode of MODES) backups[mode] = ((await (await askAccount(env, { op: 'backups', mode, account: { id: found.id, created: found.created }, now })).json()) as { backups?: unknown }).backups ?? [];
      return json(200, { account: found.id, backups });
    }
    // Online play shut or open, the owner's line (shut.ts, HOR-7092), and an update's notice where one is set (HOR-7716).
    if (rest === '/shut' || rest === '/update') return json(200, adminView(await shutState(env, now)));
    // The beta's page minimum (shut.ts PageMin, HOR-8106): the commit /next/ serves and its time, or null.
    if (rest === '/page-min') return json(200, { pageMin: (await shutState(env, now)).pageMin ?? null });
    // The alerts (HOR-7538): what the check finds now, those firing, the dials.
    if (rest === '/alerts') return json(200, await alertsNow(env, now));
    // The beta's invite codes (invites.ts, HOR-7814): each with who used it and when; the codes for the owner's eyes alone.
    if (rest === '/invites') return json(200, { on: invitesOn(env), ...(await listInvites(env)) });
    // The self-host move (selfhostMove.ts, HOR-8536 spike): an object's storage whole, where SELFHOST_MOVE is "on".
    if (rest === '/selfhost/dump') return selfhostCall(env, url.searchParams.get('id') ?? '', url.searchParams.get('mode') ?? '', now, { op: 'selfhostDump' });
    throw new ApiError(404, 'not_found', 'No such call.');
  }
  // A file into the box's own bucket (HOR-8536, deploy/selfhost.md): the release's simulations and the players' kits,
  // which wrangler puts into Cloudflare's R2 elsewhere (tools/selfhost/r2Put.ts). Only where SELFHOST is "1" (the
  // box's config): on Cloudflare the call doesn't exist.
  if (rest === '/selfhost/r2' && request.method === 'PUT') return selfhostPut(env, url, request);
  if (request.method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'The admin calls take GET or POST.');
  // An object's dump whole, up to 512 MB (a save in pieces and its runs' rows; live's biggest was 94 MB on 25 Nov): past
  // the admin calls' own limit.
  if (rest === '/selfhost/import') {
    const sent = await readJson(request, 512 * 1024 * 1024);
    return selfhostCall(env, String(sent.id ?? ''), String(sent.mode ?? ''), now, { op: 'selfhostImport', dump: sent.dump as ObjectDump, replace: sent.replace === true });
  }
  // A beta account's save seeded whole (HOR-8709, beta.ts seedSave, tools/beta-seed.ts): the beta server's alone, 404
  // anywhere else before the body is read; a save's body, as COPY MY LIVE SAVE takes one. `account`: its id or its name.
  // Logged.
  if (rest === '/beta-seed') {
    if (!betaCopyEnv(env)) throw new ApiError(404, 'not_found', 'No such call.');
    const sent = await readJson(request, BETA_COPY_BODY_MOST);
    const who = asked(sent);
    const found = await accountByIdOrName(env, sent.account);
    const seeded = await seedSave(env, found, sent, now);
    await logged(env, now, { actor: who.actor, action: 'beta-seed', account: found.id, mode: String(seeded.mode), reason: who.reason });
    return json(200, seeded);
  }
  const body = await readJson(request);
  switch (rest) {
    case '/run/hide':
    case '/run/unhide': {
      const who = asked(body);
      const { run, account: owner, mode } = await runOwner(env, body);
      const hidden = rest === '/run/hide';
      const answer = await askAccount(env, { op: 'moderateRun', run, hidden, mode, account: { id: owner.id, created: owner.created }, now });
      if (!answer.ok) throw new ApiError(answer.status, 'no_run', 'No such run in that account and mode.');
      await logged(env, now, { actor: who.actor, action: hidden ? 'hide-run' : 'unhide-run', account: owner.id, mode, run, reason: who.reason });
      return json(200, await answer.json());
    }
    case '/replay-again': {
      // Every job of the account left as an error asked for again (HOR-7464), once its cause is fixed. Logged.
      const who = asked(body);
      const found = await account(env, body.account);
      const jobs: Record<string, number> = {};
      for (const mode of MODES) {
        const answer = await askAccount(env, { op: 'replayAgain', mode, account: { id: found.id, created: found.created }, now });
        jobs[mode] = ((await answer.json()) as { jobs?: number }).jobs ?? 0;
      }
      await logged(env, now, { actor: who.actor, action: 'replay-again', account: found.id, reason: who.reason });
      return json(200, { account: found.id, jobs });
    }
    case '/run/replay-again': {
      // A run refused by a replay that erred (a stale simulation, a bug since fixed), replayed again (HOR-7725): its
      // refusal taken back while it's checked; proven, it ranks. Logged as `replay-run`.
      const who = asked(body);
      const { run, account: owner, mode } = await runOwner(env, body);
      const answer = await askAccount(env, { op: 'replayRun', run, mode, account: { id: owner.id, created: owner.created }, now });
      if (!answer.ok) throw new ApiError(answer.status, 'no_run', 'No such run in that account and mode.');
      await logged(env, now, { actor: who.actor, action: 'replay-run', account: owner.id, mode, run, reason: who.reason });
      return json(200, await answer.json());
    }
    case '/replays/retire': {
      // Old builds' replay jobs retired at a release (retire.ts; the owner's 28 Nov: "keep what matters"). Without an
      // account, a dry run's page of the queue (`after`, `page`): each job on `builds` with the rule that keeps it, or
      // `retire`; nothing changes. With `account` and `mode`, that object's jobs and their rules, and with `apply` those
      // to retire retired by the object itself, one line `retire-jobs` in the log where any went.
      const who = asked(body);
      const builds = buildsOf(body.builds);
      const keep = keepOf(body.keep);
      const share = shareOf(body.share);
      if (body.account === undefined) {
        if (body.apply === true) throw new ApiError(400, 'account', 'Retiring goes one account object at a time: name its account and mode (tools/online-retire.ts does).');
        return json(200, await retirePage(env, builds, typeof body.after === 'string' ? body.after : '', Number(body.page) || PAGE_MOST, keep, share));
      }
      const found = await account(env, body.account);
      if (body.mode !== 'softcore' && body.mode !== 'hardcore') throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
      return json(200, await retireAccount(env, who, { id: found.id, created: found.created }, body.mode, builds, body.apply === true, keep, share, now));
    }
    case '/replays/unretire': {
      // The way back (retire.ts): an account object's retired jobs (on `builds`, or every build) asked again as they were,
      // logged as `unretire-jobs`. Without an account, the accounts and modes a `retire-jobs` line names since `since`
      // (ms; 30 days unset), for the tool to go through; nothing changes.
      const who = asked(body);
      const builds = body.builds === undefined || body.builds === null ? null : buildsOf(body.builds);
      if (body.account === undefined) {
        const since = Number(body.since);
        return json(200, { retired: await retiredSince(env, Number.isSafeInteger(since) && since > 0 ? since : now - 30 * DAY) });
      }
      const found = await account(env, body.account);
      const modes: readonly Mode[] | null = body.mode === undefined ? MODES : body.mode === 'softcore' || body.mode === 'hardcore' ? [body.mode] : null;
      if (!modes) throw new ApiError(400, 'mode', 'mode is softcore or hardcore, or none for both.');
      const answers = [];
      for (const mode of modes) answers.push(await unretireAccount(env, who, { id: found.id, created: found.created }, mode, builds, now));
      return json(200, { account: found.id, modes: answers });
    }
    case '/run/free-locked': {
      // A Hardcore hero locked for a tail known lost (a crash, a PC shut off: HOR-8446), freed without LAY TO REST's
      // burial: her run's tail job asked for with no tail, which replays the batches the server holds and settles her as
      // any tail does (replays.ts freeLocked). 409 `not_locked` for a run that locks no one. Logged as `free-locked`.
      const who = asked(body);
      const { run, account: owner, mode } = await runOwner(env, body);
      const answer = await askAccount(env, { op: 'freeLocked', run, mode, account: { id: owner.id, created: owner.created }, now });
      const read = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
      if (answer.status === 409) throw new ApiError(409, 'not_locked', String(read.message ?? 'That run locks no hero.'), read);
      if (!answer.ok) throw new ApiError(answer.status, 'no_run', 'No such run in that account and mode.');
      await logged(env, now, { actor: who.actor, action: 'free-locked', account: owner.id, mode, run, reason: who.reason });
      return json(200, read);
    }
    case '/run/repair': {
      // A run's fields set from repair.ts's whitelist (planRepair): a dry run unless `apply`, answering each field before
      // and after; applied, logged as `repair-run` with the values it replaced, so it can be undone. A field or value
      // outside the whitelist 400, a combination the run's state refuses 409: neither changes or logs anything.
      const who = asked(body);
      const { run, owner, mode } = await runFound(env, body.run, body.account, body.mode);
      const apply = body.apply === true;
      const set = body.set && typeof body.set === 'object' && !Array.isArray(body.set) ? (body.set as Record<string, unknown>) : {};
      const answer = await askAccount(env, { op: 'repairRun', run, set, apply, mode, account: { id: owner.id, created: owner.created }, now });
      const read = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
      if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'repair'), String(read.message ?? 'The run was not repaired.'), read);
      if (apply) await logged(env, now, { actor: who.actor, action: 'repair-run', account: owner.id, mode, run, reason: `${repairLine(read.from as Record<string, unknown>, read.to as Record<string, unknown>)}: ${who.reason}` });
      return json(200, read);
    }
    case '/account/restore-hero': {
      // One hero put back from a backup, the rest of the save as it stands (repair.ts restoreHeroPlan): a dry run unless
      // `apply`, with what it would change and what refuses it (`blockers`); applied, logged as `restore-hero`, the save
      // it replaced kept as `before-restore-<ms>` to undo it.
      const who = asked(body);
      const found = await account(env, body.account);
      const mode = body.mode;
      if (mode !== 'softcore' && mode !== 'hardcore') throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
      const apply = body.apply === true;
      const answer = await askAccount(env, { op: 'restoreHero', cls: String(body.hero ?? ''), from: String(body.from ?? ''), apply, leaveElsewhere: body.leaveElsewhere === true, mode, account: { id: found.id, created: found.created }, now });
      const read = (await answer.json()) as Record<string, unknown>;
      if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'restore'), String(read.message ?? 'The hero could not be put back.'), read);
      if (apply) await logged(env, now, { actor: who.actor, action: 'restore-hero', account: found.id, mode, reason: `${String(read.hero)} from ${String(body.from)} (undo: --from ${String(read.undo)}): ${who.reason}` });
      return json(200, read);
    }
    case '/account/restore-records': {
      // The board places HOR-8921 lost given back (restoreRecords.ts, HOR-8934): a dry run unless `apply`, each lost win it
      // would give back (tier, time, act, proof, the sheet it borrows) and those it leaves with why; applied, logged as
      // `restore-records` with the count. `undo` takes away what it gave, logged as `restore-records-undo`.
      const who = asked(body);
      const found = await account(env, body.account);
      const mode = body.mode;
      if (mode !== 'softcore' && mode !== 'hardcore') throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
      const apply = body.apply === true;
      const undo = body.undo === true;
      const answer = await askAccount(env, { op: 'restoreRecords', apply, undo, mode, account: { id: found.id, created: found.created }, now });
      const read = (await answer.json()) as Record<string, unknown>;
      if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'restore'), String(read.message ?? 'The records could not be given back.'), read);
      if (apply && undo) await logged(env, now, { actor: who.actor, action: 'restore-records-undo', account: found.id, mode, reason: `${(read.undo as unknown[]).length} restored records taken away: ${who.reason}` });
      else if (apply) await logged(env, now, { actor: who.actor, action: 'restore-records', account: found.id, mode, reason: `${String(read.written)} records given back (HOR-8934), best ${JSON.stringify(read.best)}: ${who.reason}` });
      return json(200, read);
    }
    case '/run/apply-held':
    case '/run/drop-held': {
      // A refusal held for review (HOR-7725): its punishment applied to the account (hidden, marked for the ban wave, her
      // other runs replayed whole), or dropped (nothing done to the account; the run stays refused). Logged.
      const who = asked(body);
      const apply = rest === '/run/apply-held';
      const { run, account: owner, mode } = await runOwner(env, body);
      const answer = await askAccount(env, { op: 'settleHeld', run, apply, mode, account: { id: owner.id, created: owner.created }, now });
      if (!answer.ok) throw new ApiError(answer.status, 'no_hold', 'No refusal held for that run in that account and mode.');
      await logged(env, now, { actor: who.actor, action: apply ? 'apply-held' : 'drop-held', account: owner.id, mode, run, reason: who.reason });
      return json(200, await answer.json());
    }
    case '/account/restore-save': {
      // A save put back from its backup (HOR-7725): what it would change, and with `apply` done. Logged when applied.
      const who = asked(body);
      const found = await account(env, body.account);
      const mode = body.mode;
      if (mode !== 'softcore' && mode !== 'hardcore') throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
      const apply = body.apply === true;
      const answer = await askAccount(env, { op: 'restoreSave', from: String(body.from ?? ''), apply, mode, account: { id: found.id, created: found.created }, now });
      const read = (await answer.json()) as Record<string, unknown>;
      if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'restore'), String(read.message ?? 'The save could not be put back.'), read);
      if (apply) await logged(env, now, { actor: who.actor, action: 'restore-save', account: found.id, mode, reason: `from ${String(body.from)}: ${who.reason}` });
      return json(200, read);
    }
    case '/chain/release': {
      // The one-off pass for an account and mode (HOR-9072): its soft refusals decided, logged, and her places settled
      // again. Logged as `chain-release`, with what it released.
      const who = asked(body);
      const answer = await chainSoft(env, body.account, body.mode, true, now);
      await logged(env, now, { actor: who.actor, action: 'chain-release', account: answer.account, mode: answer.mode, reason: `${answer.release} place(s) to release (settling a few a call, the alarm the rest), ${answer.passes.length} soft refusal(s) passed, ${answer.stuck} still held: ${who.reason}` });
      return json(200, answer);
    }
    case '/redraft/release': {
      // The one-off pass for an account and mode (HOR-9399): every errored re-draft job places hold released again, each
      // place reading it as HOR-9367 does. Logged as `redraft-release`, with what it released.
      const who = asked(body);
      const answer = await redraftPass(env, body.account, body.mode, true, now);
      await logged(env, now, { actor: who.actor, action: 'redraft-release', account: answer.account, mode: answer.mode, reason: `${answer.applied ? `${answer.jobs} re-draft job(s) released, ${answer.checking} place(s) being checked and ${answer.accepted} on the board before their replay read again (a few a call, the alarm the rest)` : `nothing released: the account is hidden or banned (${answer.jobs} re-draft job(s) wait; run the pass again once it is shown)`}: ${who.reason}` });
      return json(200, answer);
    }
    case '/run/settle': {
      // A run "being checked" whose replay can't run, looked at and found honest: it ranks (HOR-7464). Never past a refused
      // or unproven run before it in the account's chain (HOR-7772) unless `pastChain` (`--past-refused`): 409 `chain`.
      // One no replay plays (another build's, a re-draft's) only with `unplayable` (`--unplayable`): 409 `unplayable`,
      // with what it would accept unchecked (round 5b), and the answer says what it accepted. Logged. A run not being
      // checked (refused, proven, not checked yet) is refused 409 `not_checking`, saying why and what to do, and one the
      // account hasn't is 404 `no_run` ("not found"): neither changes or logs anything (HOR-8035).
      const who = asked(body);
      const { run, account: owner, mode } = await runOwner(env, body);
      const pastChain = body.pastChain === true;
      const unplayable = body.unplayable === true;
      const answer = await askAccount(env, { op: 'settleRun', run, mode, account: { id: owner.id, created: owner.created }, pastChain, unplayable, now });
      if (answer.status === 409) {
        const held = (await answer.json()) as Record<string, unknown>;
        throw new ApiError(409, held.error === 'unplayable' || held.error === 'not_checking' ? held.error : 'chain', String(held.message ?? 'Runs before it are unproven.'), held);
      }
      if (!answer.ok) {
        // Not found (HOR-8035): the account's own words, naming the run and the mode; nothing logged.
        const missing = (await answer.json().catch(() => ({}))) as Record<string, unknown>;
        throw new ApiError(answer.status, 'no_run', String(missing.message ?? `not found: no run ${run} in that account's ${mode}.`));
      }
      const settled = (await answer.json()) as { accepts?: { kind: string; gold: number; xp: number; items: number; commit: string | null } };
      const accepted = settled.accepts ? `unplayable (${settled.accepts.kind}) accepted unchecked: ${settled.accepts.gold} gold, ${settled.accepts.xp} experience, ${settled.accepts.items} item(s): ` : '';
      await logged(env, now, { actor: who.actor, action: 'settle-run', account: owner.id, mode, run, reason: `${accepted}${pastChain ? `past its chain: ${who.reason}` : who.reason}` });
      return json(200, settled);
    }
    case '/account/hide':
      return json(200, await setState(env, now, body.account, 'hide-account', asked(body)));
    case '/account/unhide':
      return json(200, await setState(env, now, body.account, 'unhide-account', asked(body)));
    case '/account/ban':
      return json(200, await setState(env, now, body.account, 'ban', asked(body)));
    case '/account/unban':
      return json(200, await setState(env, now, body.account, 'unban', asked(body)));
    case '/account/reset-name':
      return json(200, await resetName(env, now, body.account, asked(body)));
    case '/appeal/filed': {
      // An appeal filed in Linear by hand (HOR-9453): its issue noted, so `appeals --unfiled` drops it. Logged.
      const who = asked(body);
      const filed = await appealFiled(env, body.id, body.issue, now);
      await logged(env, now, { actor: who.actor, action: 'appeal-filed', reason: `appeal #${filed.id} as ${filed.issue}: ${who.reason}` });
      return json(200, filed);
    }
    case '/account/junk-loot':
    case '/account/junk-loot-off':
      return json(200, await setJunkLoot(env, now, body.account, rest === '/account/junk-loot', asked(body)));
    case '/players-most': {
      // The cap on players online at once, at once and with no deploy; null goes back to PLAYERS_MOST. Logged.
      const who = asked(body);
      const most = body.most;
      if (most !== null && (!Number.isInteger(most) || (most as number) < 0 || (most as number) > 1_000_000)) throw new ApiError(400, 'bad_most', 'most is a whole number from 0, or null.');
      const count = await askGate<GateCount>(gate(env), { op: 'most', most: most as number | null, now });
      await logged(env, now, { actor: who.actor, action: 'players-most', reason: `${most === null ? 'default' : most}: ${who.reason}` });
      return json(200, count);
    }
    case '/replays': {
      // A replays dial, at once and with no deploy; null goes back to its setting. Logged.
      const who = asked(body);
      const key = dialNamed(body.dial);
      if (!key) throw new ApiError(400, 'bad_dial', `dial is one of ${Object.values(DIALS).map((d) => d.name).join(', ')}.`);
      const value = body.value;
      if (value !== null && !fits(key, value)) throw new ApiError(400, 'bad_value', DIALS[key].most === 1 ? 'value is a share from 0 to 1, or null.' : `value is a whole number from 0 to ${DIALS[key].most}, or null.`);
      await setDial(env, key, value as number | null, now);
      await logged(env, now, { actor: who.actor, action: 'replays', reason: `${DIALS[key].name} ${value === null ? 'default' : value}: ${who.reason}` });
      return json(200, await replaysNow(env, now));
    }
    case '/alerts': {
      // An alert's dial, at once and with no deploy; null goes back to its setting. Logged.
      const who = asked(body);
      const key = alertDialNamed(body.dial);
      if (!key) throw new ApiError(400, 'bad_dial', `dial is one of ${Object.values(ALERT_DIALS).map((d) => d.name).join(', ')}.`);
      const value = body.value;
      if (value !== null && !alertFits(key, value)) throw new ApiError(400, 'bad_value', `value is a number from 0 to ${ALERT_DIALS[key].most}, or null.`);
      await setAlertDial(env, key, value as number | null, now);
      await logged(env, now, { actor: who.actor, action: 'alerts', reason: `${ALERT_DIALS[key].name} ${value === null ? 'default' : value}: ${who.reason}` });
      return json(200, await alertsNow(env, now));
    }
    case '/alerts/check': {
      // The check, at once: measured, raised and sent where ALERT_TO says (staging: the log), the players-blocked ones
      // where ALERT_BLOCKED_TO says (staging: the owner's email; a dial at 0, the drill's, the log). Logged.
      const who = asked(body);
      const { findings, notes } = await checkAlerts(env, now);
      await logged(env, now, { actor: who.actor, action: 'alerts-check', reason: `${notes.map((n) => `${n.name} ${n.state}`).join(', ') || 'nothing sent'}: ${who.reason}`.slice(0, 1000) });
      return json(200, { findings, sent: notes.map((n) => ({ name: n.name, state: n.state, line: n.line, ...(n.blocked && { blocked: true }) })), ...alertPlaces(env) });
    }
    case '/alerts/test-email': {
      // A test email through the players-blocked path (HOR-7874): the server's, at once, its outcome kept for `alerts`.
      // Staging's alone. Logged.
      const who = asked(body);
      if (env.ENVIRONMENT !== 'staging') throw new ApiError(400, 'staging_only', "The alerts' test email is staging's alone.");
      const test = await askTest(env, who.reason, now);
      const said = (sent: Sent) => (sent.to === 'log' ? `not sent${sent.error ? ` (${sent.error})` : ''}` : `${sent.to}${sent.via ? ` by ${sent.via}` : ''}`);
      await logged(env, now, { actor: who.actor, action: 'alerts-test', reason: `the server's ${said(test.server)}: ${who.reason}`.slice(0, 1000) });
      return json(200, { ...alertPlaces(env), test });
    }
    case '/shut': {
      // Online play shut (true) or open again (false), at once and with no deploy. Logged.
      const who = asked(body);
      if (typeof body.shut !== 'boolean') throw new ApiError(400, 'bad_shut', 'shut is true or false.');
      await setNotice(env, 'shut', body.shut ? '1' : null, now);
      // When it opened (HOR-7716): a run's silence counts from then at the earliest (runs.ts silence).
      if (!body.shut) await setNotice(env, 'opened', String(now), now);
      await logged(env, now, { actor: who.actor, action: body.shut ? 'shut' : 'open', reason: who.reason });
      return json(200, adminView(await shutState(env, now)));
    }
    case '/shut-line': {
      // The line a shut server says, in English and Korean ({ en, ko }), or null for none. Logged with the line.
      const who = asked(body);
      const line = body.line === null ? null : readLine(body.line);
      if (body.line !== null && !line) throw new ApiError(400, 'bad_line', 'line is { en, ko }, each one line of 1 to 200 characters, or null.');
      await setNotice(env, 'shut.line', line && JSON.stringify(line), now);
      await logged(env, now, { actor: who.actor, action: 'shut-line', reason: `${line ? `${line.en} / ${line.ko}` : 'cleared'}: ${who.reason}`.slice(0, 1000) });
      return json(200, adminView(await shutState(env, now)));
    }
    case '/page-min': {
      // The beta's page minimum (shut.ts PageMin, HOR-8106): { commit, at } (the commit /next/ serves, its time in unix
      // seconds), every beta page from an older commit refused as an old build is; or null, none. Set by the beta update
      // as it publishes the page and put back to the build before by its rollback (online/maintenance.ts page-min).
      // Logged with the commit.
      const who = asked(body);
      const pageMin = body.pageMin === null ? null : readPageMin(body.pageMin);
      if (body.pageMin !== null && !pageMin) throw new ApiError(400, 'bad_page_min', 'pageMin is { commit, at } (7 to 40 hex, unix seconds), or null.');
      await setNotice(env, 'page.min', pageMin && JSON.stringify(pageMin), now);
      const when = pageMin && new Date(pageMin.at * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      await logged(env, now, { actor: who.actor, action: 'page-min', reason: `${pageMin ? `${pageMin.commit} (${when})` : 'cleared'}: ${who.reason}`.slice(0, 1000) });
      return json(200, { pageMin });
    }
    case '/update': {
      // An online update's notice (HOR-7716): { at, back } (epoch ms: when it starts, when online is expected back, or
      // back null), the game warning every player ahead and refusing new runs in its last 2 minutes; or null, cleared.
      // Logged with its times.
      const who = asked(body);
      const update = body.update === null ? null : readUpdate(body.update);
      if (body.update !== null && (!update || update.at > now + UPDATE_MOST_MS)) throw new ApiError(400, 'bad_update', 'update is { at, back } in epoch ms (back null, or after at by a day at most; at a day ahead at most), or null.');
      await setNotice(env, 'update', update && JSON.stringify(update), now);
      const when = (ms: number | null) => (ms === null ? 'not said' : new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
      await logged(env, now, { actor: who.actor, action: update ? 'update' : 'update-clear', reason: `${update ? `at ${when(update.at)}, back ${when(update.back)}` : 'cleared'}: ${who.reason}`.slice(0, 1000) });
      return json(200, adminView(await shutState(env, now)));
    }
    case '/undeny': {
      // A sign-in id off the deny list (HOR-7484): an account marked for a wave by a refusal a moderator found honest,
      // which deleted itself meanwhile, can sign up again. By its address (folded as the deny list keeps it) or a
      // Google or Discord user's subject id. Logged, with the kind of id, never the id.
      const who = asked(body);
      const hashes: string[] = [];
      const address = body.address === undefined ? null : cleanAddress(body.address);
      if (body.address !== undefined && !address) throw new ApiError(400, 'bad_address', "That isn't an email address.");
      if (address) hashes.push(await addressHash(env, address), await addressHash(env, foldAddress(address)));
      if (body.provider !== undefined || body.subject !== undefined) {
        if ((body.provider !== 'google' && body.provider !== 'discord') || typeof body.subject !== 'string' || !body.subject || body.subject.length > 200) throw new ApiError(400, 'bad_id', 'provider is google or discord, subject its user id.');
        hashes.push(await identityHash(env, body.provider, body.subject));
      }
      if (!hashes.length) throw new ApiError(400, 'which', 'Name an address, or a provider and subject.');
      const gone = await env.DB.prepare(`DELETE FROM denied WHERE hash IN (${hashes.map((_, i) => `?${i + 1}`).join(', ')})`).bind(...hashes).run();
      await logged(env, now, { actor: who.actor, action: 'undeny', reason: `${address ? 'an address' : `a ${body.provider} user`}: ${who.reason}` });
      return json(200, { undenied: gone.meta.changes ?? 0 });
    }
    case '/invites/new': {
      // Beta invite codes made (HOR-7814), each for one tester: the codes in the answer alone, the log their numbers.
      const who = asked(body);
      const count = body.count === undefined ? 1 : body.count;
      if (!Number.isInteger(count) || (count as number) < 1 || (count as number) > INVITES_MOST) throw new ApiError(400, 'bad_count', `count is a whole number from 1 to ${INVITES_MOST}.`);
      const made = await makeInvites(env, now, count as number, who.actor, who.reason);
      const numbers = made.length === 1 ? `#${made[0].n}` : `#${made[0].n} to #${made.at(-1)!.n}`;
      await logged(env, now, { actor: who.actor, action: 'invites-new', reason: `${made.length} invite${made.length === 1 ? '' : 's'}, ${numbers}: ${who.reason}`.slice(0, 1000) });
      return json(200, { on: invitesOn(env), made });
    }
    case '/invites/revoke': {
      // A code revoked (HOR-7814), by the code or its number: the account that used it is no longer admitted. Logged
      // with the code's number and that account.
      const who = asked(body);
      const revoked = await revokeInvite(env, now, body.invite);
      if (revoked.was !== 'revoked') await logged(env, now, { actor: who.actor, action: 'invite-revoke', account: revoked.usedBy?.account ?? null, reason: `invite #${revoked.n}${revoked.usedBy ? ', its account no longer admitted' : ''}: ${who.reason}`.slice(0, 1000) });
      // Its account's objects told what D1 now holds of its admission (HOR-7592): they check an `s2` session's play
      // against it. Told on a code revoked already too, so a call whose telling failed does it when tried again.
      if (revoked.usedBy) {
        const held = await env.DB.prepare('SELECT created, admitted, auth_v FROM accounts WHERE id = ?1').bind(revoked.usedBy.account).first<{ created: number; admitted: number | null; auth_v: number }>();
        if (held) await tellAdmitted(env, { id: revoked.usedBy.account, created: held.created }, held.admitted, held.auth_v, now);
      }
      return json(200, revoked);
    }
    case '/waves/apply': {
      const who = asked(body);
      return json(200, await applyWaves(env, now, who.actor));
    }
    case '/board-reset': {
      // The Terror boards started over past a tier (boardReset.ts, the owner's 17 Nov): what it would change, and with
      // `apply` done, in one batch logged as one line. Run during a beta update with the server shut.
      const who = asked(body);
      // The reset made at `undo` (its `at`, ms) undone (deploy/rollback-update.sh): its rows, heroes and the reset back.
      if (body.undo !== undefined) {
        const at = Number(body.undo);
        if (!Number.isSafeInteger(at) || at <= 0) throw new ApiError(400, 'undo', "undo is a reset's time (ms), as its answer said it.");
        const undone = await undoReset(env, at, now, who);
        if (!undone) throw new ApiError(404, 'no_reset', 'No board reset was made at that time.');
        return json(200, { undone: true, ...undone });
      }
      const above = Number(body.above ?? (body.board === 'siege' ? 0 : NaN));
      // The Siege's board on its own (HOR-8155): past a tier, or the whole board (0).
      if (body.board === 'siege') {
        if (!Number.isInteger(above) || above < 0) throw new ApiError(400, 'above', 'above is the last tier kept, a whole number (0: the whole board).');
        if (body.apply !== true) return json(200, { apply: false, ...(await planSiegeReset(env, above, now)) });
        return json(200, { apply: true, ...(await applySiegeReset(env, above, now, who)) });
      }
      if (body.board !== undefined && body.board !== 'terror') throw new ApiError(400, 'board', "board is 'terror' or 'siege'.");
      if (!Number.isInteger(above) || above < 1) throw new ApiError(400, 'above', 'above is the last tier kept, a whole number.');
      if (body.apply !== true) return json(200, { apply: false, ...(await planReset(env, above, now)) });
      return json(200, { apply: true, ...(await applyReset(env, above, now, who)) });
    }
    case '/players-back': {
      // HOR-9128's one-off repair (playerReplays.ts `playersBack`): the jobs the box holds for a lost lease or with no
      // player asked go back to players' apps. What it would change, and with `apply` done, logged as one line.
      const who = asked(body);
      const back = await playersBack(env, now, body.apply === true);
      if (body.apply === true)
        await logged(env, now, { actor: who.actor, action: 'players-back', reason: `${who.reason} (opened ${back.open}, offered again ${back.again}, the box's marked ${back.marked} + ${back.markedTop})`.slice(0, 2000) });
      return json(200, { apply: body.apply === true, at: now, ...back });
    }
    case '/republish': {
      // The account's rows written again from its objects, the truth (a repair; logged, though it changes nothing).
      const who = asked(body);
      const found = await account(env, body.account);
      const runs: Record<string, number> = {};
      for (const mode of MODES) {
        const answer = await askAccount(env, { op: 'republish', mode, account: { id: found.id, created: found.created }, now });
        runs[mode] = ((await answer.json()) as { runs?: number }).runs ?? 0;
      }
      await logged(env, now, { actor: who.actor, action: 'republish', account: found.id, reason: who.reason });
      return json(200, { account: found.id, runs });
    }
  }
  throw new ApiError(404, 'not_found', 'No such call.');
}

/** An account object's dump or import (selfhostMove.ts), where SELFHOST_MOVE is "on"; the account must be in D1. */
async function selfhostCall(env: Env, id: string, mode: string, now: number, call: { op: 'selfhostDump' } | { op: 'selfhostImport'; dump: ObjectDump; replace: boolean }): Promise<Response> {
  if (env.SELFHOST_MOVE !== 'on') throw new ApiError(403, 'move_off', 'The self-host move is off here (SELFHOST_MOVE).');
  if (!MODES.includes(mode as Mode)) throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
  const found = await env.DB.prepare('SELECT id, created FROM accounts WHERE id = ?1').bind(id).first<{ id: string; created: number }>();
  if (!found) throw new ApiError(404, 'no_account', 'No such account.');
  const answer = await askAccount(env, { ...call, mode: mode as Mode, account: { id: found.id, created: found.created }, now });
  if (!answer.ok) throw new ApiError(answer.status >= 500 ? 500 : answer.status, 'move', await answer.text());
  return new Response(answer.body, { status: 200, headers: { 'content-type': 'application/json' } });
}

/** The keys the box's put takes: the simulations, the sim packs, the kits, the shipped chunks' shapes, D2's tables; never an account's runs. */
export const SELFHOST_PUT_KEY = /^(builds\/[\w.-]{1,80}\.sim\.gz|sim\/[\w.-]{1,80}\.pack\.gz|kits\/[\w.-]{1,40}\.json(\.gz)?|chunks\/[\w$.~-]{1,120}\.m?js\.json|[a-z]+\.json)$/;

async function selfhostPut(env: Env, url: URL, request: Request): Promise<Response> {
  if (env.SELFHOST !== '1') throw new ApiError(404, 'not_found', 'No such call.');
  const binding = url.searchParams.get('binding');
  const key = url.searchParams.get('key') ?? '';
  const bucket = binding === 'RUNS' ? env.RUNS : binding === 'TABLES' ? env.TABLES : undefined;
  if (!bucket) throw new ApiError(400, 'binding', 'binding is RUNS or TABLES.');
  if (!SELFHOST_PUT_KEY.test(key) || key.includes('..')) throw new ApiError(400, 'key', 'key is a simulation, a sim pack, a kit, a chunk\'s shape or a table.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 256 * 1024 * 1024) throw new ApiError(400, 'size', 'A body of 1 byte to 256 MB.');
  const contentType = request.headers.get('content-type') ?? 'application/octet-stream';
  await bucket.put(key, bytes, { httpMetadata: { contentType } });
  return json(200, { put: key, binding, bytes: bytes.byteLength });
}

/** What `rechain` answers (replays.ts): an account and mode's places behind a refusal, and what passing frees. */
interface Rechained {
  account: string;
  mode: Mode;
  applied: boolean;
  places: number;
  release: number;
  wait: number;
  stuck: number;
  /** The account hidden or banned: its places settle once it's shown again, none by the pass. */
  shut: boolean;
  /** Refused runs left unread this call (replays.ts RECHAIN_READS_MOST): the next call reads them. */
  unread: number;
  passes: { run: string; why: string; refusal: string }[];
  holds: { run: string; why: string; refusal: string }[];
}

/** The soft refusals' pass for an account and mode (HOR-9072): a dry run, or `apply`. The account object's own tables alone. */
async function chainSoft(env: Env, id: unknown, given: unknown, apply: boolean, now: number): Promise<Rechained> {
  const found = await account(env, id);
  if (typeof given !== 'string' || !MODES.includes(given as Mode)) throw new ApiError(400, 'bad_mode', `Name its mode: ${MODES.join(' or ')}.`);
  const mode = given as Mode;
  const answer = await askAccount(env, { op: 'rechain', apply, mode, account: { id: found.id, created: found.created }, now });
  const body = (await answer.json()) as Omit<Rechained, 'account' | 'mode' | 'applied'> & { error?: string; message?: string };
  if (!answer.ok) throw new ApiError(answer.status, body.error ?? 'rechain', body.message ?? 'The account object refused the pass.');
  return { account: found.id, mode, applied: apply, places: body.places, release: body.release, wait: body.wait, stuck: body.stuck, shut: body.shut === true, unread: body.unread ?? 0, passes: body.passes, holds: body.holds };
}

/** What `redraftRelease` answers (replays.ts), with its account and mode. */
type RedraftPass = RedraftReleased & { account: string; mode: Mode };

/** The re-draft pass for an account and mode (HOR-9399): a dry run, or `apply`. The account object's own tables alone. */
async function redraftPass(env: Env, id: unknown, given: unknown, apply: boolean, now: number): Promise<RedraftPass> {
  const found = await account(env, id);
  if (typeof given !== 'string' || !MODES.includes(given as Mode)) throw new ApiError(400, 'bad_mode', `Name its mode: ${MODES.join(' or ')}.`);
  const mode = given as Mode;
  const answer = await askAccount(env, { op: 'redraftRelease', apply, mode, account: { id: found.id, created: found.created }, now });
  const body = (await answer.json()) as RedraftReleased & { error?: string; message?: string };
  if (!answer.ok) throw new ApiError(answer.status, body.error ?? 'redraft', body.message ?? 'The account object refused the pass.');
  const { error: _error, message: _message, ...counts } = body;
  return { ...counts, account: found.id, mode };
}

/**
 * The account-modes whose replays said a run's start re-drafts (HOR-9399): the moderation log's `unplayable` lines by the
 * replays (every one a re-draft's: another build's is `other-build`), all time, by its actor index, each with its runs.
 * What `online:mod -- redraft-release-all` asks one by one.
 */
export async function redraftAccounts(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT account, mode, COUNT(DISTINCT run) AS runs, MAX(at) AS last FROM moderation INDEXED BY moderation_actor WHERE actor = 'replays' AND action = 'unplayable' AND account IS NOT NULL AND mode IS NOT NULL GROUP BY account, mode ORDER BY last DESC",
  ).all<{ account: string; mode: string; runs: number; last: number }>();
  return { accounts: results ?? [] };
}

/**
 * The watch's read (HOR-9072): the refusals of the last `minutes` (30 by default, a day at most) by account and mode,
 * each with the places being checked that ended after its earliest refused run (Terror's boards and The Siege's), and
 * its ladder heroes being checked. One read, by the moderation log's time index, the run's facts by key, the boards by
 * account (named: without it SQLite scans the boards' proofs) and the heroes by their key. A line for the alert: what
 * the watch posts.
 */
export async function stuckNow(env: Env, url: URL, now: number) {
  const asked = Number(url.searchParams.get('minutes'));
  const minutes = Number.isFinite(asked) && asked > 0 ? Math.min(Math.round(asked), 1440) : 30;
  const { results } = await env.DB.prepare(
    `SELECT m.account, m.mode, COUNT(*) AS refusals, MIN(f.ended) AS first,
       (SELECT COUNT(*) FROM board_runs b INDEXED BY board_runs_account WHERE b.account = m.account AND b.mode = m.mode AND b.proof = 'checking' AND b.ended > MIN(f.ended))
       + (SELECT COUNT(*) FROM siege_runs s INDEXED BY siege_runs_account WHERE s.account = m.account AND s.mode = m.mode AND s.proof = 'checking' AND s.ended > MIN(f.ended))
       + (SELECT COUNT(*) FROM board_heroes h WHERE h.account = m.account AND h.mode = m.mode AND h.checking = 1) AS held
     FROM moderation m INDEXED BY moderation_at JOIN run_facts f ON f.run = m.run
     WHERE m.action = 'refused' AND m.at > ?1 AND f.proof = 'refused'
     GROUP BY m.account, m.mode ORDER BY held DESC, refusals DESC`,
  )
    .bind(now - minutes * 60_000)
    .all<{ account: string; mode: string; refusals: number; first: number; held: number }>();
  const accounts = results ?? [];
  const refusals = accounts.reduce((n, a) => n + a.refusals, 0);
  const held = accounts.reduce((n, a) => n + a.held, 0);
  const top = accounts[0];
  const line = `stuck: ${refusals} new refusals on ${accounts.length} account-modes, ${held} places behind them${top ? ` (largest: ${top.account} ${top.mode}, ${top.held})` : ''}`;
  return { minutes, refusals, held, accounts, line };
}

/**
 * The account-modes with a place "being checked" that ended more than `hours` ago (24 by default): what the one-off pass
 * (HOR-9072, `online:mod -- rechain-all`) asks one by one. Terror's boards, The Siege's board and Hardcore's ladder
 * (a hero being checked, by when her row was last written), each by its own index of the rows being checked (the
 * boards' proof index, migration 0042's), in one read.
 */
export async function stuckAccounts(env: Env, url: URL, now: number) {
  // Not given, a day: Number(null) is 0, every place being checked.
  const given = url.searchParams.get('hours');
  const asked = given === null || given === '' ? NaN : Number(given);
  const hours = Number.isFinite(asked) && asked >= 0 ? asked : 24;
  const { results } = await env.DB.prepare(
    `SELECT account, mode, SUM(places) AS places, MIN(oldest) AS oldest FROM (
       SELECT account, mode, COUNT(*) AS places, MIN(ended) AS oldest FROM board_runs INDEXED BY board_runs_proof
       WHERE proof = 'checking' AND hidden = 0 AND ended < ?1 GROUP BY account, mode
       UNION ALL
       SELECT account, mode, COUNT(*), MIN(ended) FROM siege_runs INDEXED BY siege_runs_checking
       WHERE proof = 'checking' AND hidden = 0 AND ended < ?1 GROUP BY account, mode
       UNION ALL
       SELECT account, mode, COUNT(*), MIN(updated) FROM board_heroes INDEXED BY board_heroes_checking
       WHERE checking = 1 AND updated < ?1 GROUP BY account, mode
     ) GROUP BY account, mode ORDER BY places DESC`,
  )
    .bind(now - hours * 3_600_000)
    .all<{ account: string; mode: string; places: number; oldest: number }>();
  return { hours, accounts: results ?? [] };
}
