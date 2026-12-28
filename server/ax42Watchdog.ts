// The AX42's power-on watchdog (HOR-9386, deploy/watchdog.md): live's box (the AX42: live's server, its replays and
// staging) lost power on 13 Dec 2026 at 03:18 CET and stayed off 5 h 45 min, till the owner pressed the power button in
// Hetzner Robot. This runs on the VPS (the website's box, independent of the AX42) as d2s-ax42-watchdog.service, and
// does that itself within about 10 minutes:
//   - every CHECK_MS it asks the AX42 from outside: api's /health, the replays' /health and a TCP connect to its ssh
//     port. Any one answering is up. All three failing for DOWN_AFTER_MS without a break is down: a blip, a slow answer or
//     a restart of one service never is (the ssh port stays open through every deploy).
//   - it judges nothing while the VPS itself is cut off (REFERENCES: none of them answers either).
//   - down, it calls the Hetzner Robot webservice: the server found by GET /server (by the AX42's address, never a
//     number written here), its reset options read (GET /reset/<n>), then the power button (`power`), or a hardware
//     reset (`hw`) where Robot says the box is running (the button would shut a running box down) or has no button;
//     still down SECOND_AFTER_MS later, a hardware reset; still down GIVE_UP_AFTER_MS after that, it stops and says so.
//     Never more than CAP_ACTIONS in CAP_WINDOW_MS, counted in the state file on disk, so it can never loop.
//   - never during a planned hold: online's update notice (GET /v1/notice's `update`, the one tools/selfhost/update-live.sh
//     sets through online/maintenance.ts warn) seen before the box went quiet, from HOLD_BEFORE_MS before its time till
//     HOLD_AFTER_MS past its `back`; nor while the pause file is there (PAUSE_FILE: till the time written in it, else
//     PAUSE_DEFAULT_MS from when it was made).
//   - every down and up, and every Robot call and its answer, posted to Discord (WATCHDOG_WEBHOOK) in a short line.
//   node server/ax42Watchdog.ts                   the service: a check every CHECK_MS
//   node server/ax42Watchdog.ts --once            one check, then exit
//   node server/ax42Watchdog.ts --dry-run         real checks; Robot's POST and Discord only logged, its own state file
//   node server/ax42Watchdog.ts --dry-run --simulate-down   as if every check failed: walks the whole chain, logged
//   node server/ax42Watchdog.ts --check-robot     Robot's read-only calls: the server found, its reset options
//   node server/ax42Watchdog.ts --test-alert      one test line posted to Discord
// Its env (systemd's EnvironmentFile, /etc/d2s-ax42-watchdog.env, root-only; deploy/watchdog.sh writes it):
// WATCHDOG_TARGET_IP (the AX42's IPv4), WATCHDOG_SSH_PORT (22), HETZNER_ROBOT_USER, HETZNER_ROBOT_PASS, WATCHDOG_WEBHOOK,
// WATCHDOG_STATE_DIR (/var/lib/d2s-watchdog). The credentials and the webhook are never printed, and every address
// printed is masked (`maskIps`).
import { readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN = 60_000;
/** How often the AX42 is asked. */
export const CHECK_MS = 30_000;
/** All checks failing this long without a break is down. */
export const DOWN_AFTER_MS = 5 * MIN;
/** Still down this long after the first Robot call: the second (a hardware reset). */
export const SECOND_AFTER_MS = 6 * MIN;
/** Still down this long after the second: the watchdog stops and says so. */
export const GIVE_UP_AFTER_MS = 6 * MIN;
/** At most this many Robot calls in CAP_WINDOW_MS, whatever happens. */
export const CAP_ACTIONS = 2;
export const CAP_WINDOW_MS = 120 * MIN;
/** A planned hold covers from this long before the update's time... */
export const HOLD_BEFORE_MS = 15 * MIN;
/** ...till this long past its `back` (its time plus HOLD_NO_BACK_MS where it says none). */
export const HOLD_AFTER_MS = 30 * MIN;
export const HOLD_NO_BACK_MS = 120 * MIN;
/** The notice counts only if it was read this close to when the checks started failing. */
export const NOTICE_FRESH_MS = 15 * MIN;
/** A pause file with no time in it pauses this long from when it was made. */
export const PAUSE_DEFAULT_MS = 24 * 60 * MIN;
/** Each check's own limit: a slower answer is a failed check, never down on its own. */
export const CHECK_TIMEOUT_MS = 10_000;

export const API_HEALTH = 'https://api.d2survivors.example/health';
export const API_NOTICE = 'https://api.d2survivors.example/v1/notice';
export const REPLAY_HEALTH = 'https://replay.d2survivors.example/health';
export const ROBOT = 'https://robot-ws.your-server.de';
/** Outside the AX42 and Hetzner: none answering means the VPS is the one cut off. */
export const REFERENCES: [string, number][] = [['1.1.1.1', 443], ['8.8.8.8', 443], ['9.9.9.9', 443]];
export const PAUSE_FILE = 'pause';

/** An update's notice as online's /v1/notice says it (online/src/shut.ts `UpdateNotice`), unix ms. */
export interface UpdateSeen {
  at: number;
  back: number | null;
}

/** One round of checks. */
export interface Observation {
  api: boolean;
  replay: boolean;
  ssh: boolean;
  /** Any of REFERENCES answered: the VPS itself is online. */
  reference: boolean;
  /** /v1/notice read this round (only when api answered): its update, or null for none. Undefined: not read. */
  update?: UpdateSeen | null;
}

export interface Action {
  at: number;
  stage: 1 | 2;
  /** The reset Robot was sent, once known (none where the call failed or nothing fit). */
  type?: 'power' | 'hw';
}

export interface WatchState {
  v: 1;
  /** Declared down (all failing DOWN_AFTER_MS). */
  down: boolean;
  /** When the checks all started failing, while they still do. */
  failingSince: number | null;
  /** The VPS's own references failing: nothing judged. */
  cutOff: boolean;
  /** This outage's Robot calls, and whether it stopped (gave up, or the cap). */
  episode: { actions: Action[]; stopped: boolean; holdSaid: boolean; pauseSaid: boolean } | null;
  /** Every Robot call, for the cap (only the last CAP_WINDOW_MS kept). */
  actions: Action[];
  /** The last notice read, and when. */
  notice: { at: number; update: UpdateSeen | null } | null;
}

export type Step = { kind: 'say'; text: string } | { kind: 'reset'; stage: 1 | 2 };

export function freshState(): WatchState {
  return { v: 1, down: false, failingSince: null, cutOff: false, episode: null, actions: [], notice: null };
}

/** A clock time for the messages, UTC. */
export function hhmm(ms: number): string {
  return `${new Date(ms).toISOString().slice(11, 16)} UTC`;
}

function minutes(ms: number): number {
  return Math.max(0, Math.round(ms / MIN));
}

/** The planned hold covering `now`, from the notice read before the checks started failing: its end, or null for none. */
export function holdUntil(state: WatchState, now: number): number | null {
  const n = state.notice;
  if (!n?.update) return null;
  const since = state.failingSince ?? now;
  if (n.at < since - NOTICE_FRESH_MS) return null;
  const from = n.update.at - HOLD_BEFORE_MS;
  const to = (n.update.back ?? n.update.at + HOLD_NO_BACK_MS) + HOLD_AFTER_MS;
  return now >= from && now < to ? to : null;
}

/** Robot calls in the cap's window ending now. */
export function recentActions(state: WatchState, now: number): number {
  return state.actions.filter((a) => now - a.at < CAP_WINDOW_MS).length;
}

/**
 * One round judged: the state after it and what to do (lines to post, Robot calls to make), no network. `pausedUntil`:
 * the pause file's end, or null. A Robot call is counted the moment it's asked for, whether or not it then succeeds.
 */
export function decide(prev: WatchState, obs: Observation, now: number, pausedUntil: number | null = null): { state: WatchState; steps: Step[] } {
  const state: WatchState = structuredClone(prev);
  const steps: Step[] = [];
  const say = (text: string) => steps.push({ kind: 'say', text });
  state.actions = state.actions.filter((a) => now - a.at < CAP_WINDOW_MS);
  if (obs.update !== undefined) state.notice = { at: now, update: obs.update };

  // The VPS cut off: no judging the AX42 from here. A count under way starts over once it's back.
  if (!obs.reference) {
    if (!state.cutOff) say(`The watchdog's own box (the VPS) can't reach the internet since ${hhmm(now)}: not judging the AX42 till it can.`);
    state.cutOff = true;
    if (!state.down) state.failingSince = null;
    return { state, steps };
  }
  if (state.cutOff) {
    state.cutOff = false;
    say(`The VPS reaches the internet again (${hhmm(now)}): watching the AX42 again.`);
  }

  const mark = (ok: boolean) => (ok ? 'up' : 'down');
  if (obs.api || obs.replay || obs.ssh) {
    if (state.down) {
      const since = state.failingSince ?? now;
      const calls = state.episode?.actions.length ?? 0;
      say(`Live's box (AX42) answers again at ${hhmm(now)}, after ${minutes(now - since)} min down (api ${mark(obs.api)}, replays ${mark(obs.replay)}, ssh ${mark(obs.ssh)})${calls ? `; ${calls} Robot call${calls > 1 ? 's' : ''} made` : ''}. The server may take a few minutes to serve normally.`);
    }
    state.down = false;
    state.failingSince = null;
    state.episode = null;
    return { state, steps };
  }

  state.failingSince ??= now;
  if (!state.down) {
    if (now - state.failingSince < DOWN_AFTER_MS) return { state, steps };
    state.down = true;
    state.episode = { actions: [], stopped: false, holdSaid: false, pauseSaid: false };
    say(`Live's box (AX42) isn't answering: api, replays and ssh all down since ${hhmm(state.failingSince)} (${minutes(now - state.failingSince)} min).`);
  }
  const ep = (state.episode ??= { actions: [], stopped: false, holdSaid: false, pauseSaid: false });
  if (ep.stopped) return { state, steps };

  const hold = holdUntil(state, now);
  if (hold !== null) {
    if (!ep.holdSaid) say(`A planned update hold is on: the watchdog does nothing till ${hhmm(hold)}.`);
    ep.holdSaid = true;
    return { state, steps };
  }
  if (pausedUntil !== null && now < pausedUntil) {
    if (!ep.pauseSaid) say(`The watchdog is paused till ${hhmm(pausedUntil)}: it does nothing.`);
    ep.pauseSaid = true;
    return { state, steps };
  }

  const last = ep.actions.at(-1);
  const stage: 1 | 2 | null = !last ? 1 : ep.actions.length === 1 && now - last.at >= SECOND_AFTER_MS ? 2 : null;
  if (ep.actions.length >= 2 && last && now - last.at >= GIVE_UP_AFTER_MS) {
    ep.stopped = true;
    say(`Still down after the power button and a hardware reset. The watchdog stops here: look in Robot (robot.hetzner.com) and press it by hand.`);
    return { state, steps };
  }
  if (stage === null) return { state, steps };
  if (recentActions(state, now) >= CAP_ACTIONS) {
    ep.stopped = true;
    say(`Still down, but the watchdog already made ${CAP_ACTIONS} Robot calls in the last ${CAP_WINDOW_MS / MIN / 60} h: it does nothing more. Look in Robot (robot.hetzner.com).`);
    return { state, steps };
  }
  const action = { at: now, stage };
  ep.actions.push(action);
  state.actions.push(action);
  steps.push({ kind: 'reset', stage });
  return { state, steps };
}

/**
 * Which Robot reset a stage sends, from the options GET /reset/<n> lists and its operating status: the power button
 * first, unless Robot says the box is running (the button would shut it down) or offers none, then a hardware reset.
 * The second is the power button only where the first was a hardware reset and Robot no longer says running (a reset
 * button does nothing to a box that's off). Null: nothing fitting is offered.
 */
export function resetType(stage: 1 | 2, types: string[], operatingStatus: string | undefined, first?: 'power' | 'hw'): 'power' | 'hw' | null {
  const button = types.includes('power') && operatingStatus !== 'running';
  if (button && (stage === 1 || first === 'hw')) return 'power';
  return types.includes('hw') ? 'hw' : null;
}

/** The pause file's end: the time written in it, else PAUSE_DEFAULT_MS from its making; null when there's none. */
export function pauseEnd(text: string | null, madeAt: number): number | null {
  if (text === null) return null;
  const t = Date.parse(text.trim());
  return Number.isFinite(t) ? t : madeAt + PAUSE_DEFAULT_MS;
}

/** Every IPv4 and IPv6 address in a line masked (1.2.x.x, 2a01:4f8:x), so no log or post carries one whole. */
export function maskIps(line: string): string {
  return line
    .replace(/\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}\b/g, '$1.$2.x.x')
    .replace(/\b([0-9a-f]{1,4}):([0-9a-f]{1,4}):[0-9a-f:]*[0-9a-f]+(\/\d+)?/gi, '$1:$2:x');
}

// What follows touches the network and the disk; decide() above is all the judging.

interface Config {
  targetIp: string;
  sshPort: number;
  robotUser: string;
  robotPass: string;
  webhook: string;
  stateDir: string;
  dryRun: boolean;
  simulateDown: boolean;
}

function log(line: string) {
  console.log(maskIps(line));
}

async function httpOk(url: string): Promise<boolean> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    await answer.body?.cancel();
    return answer.ok;
  } catch {
    return false;
  }
}

function tcpOk(host: string, port: number): Promise<boolean> {
  return new Promise((done) => {
    const socket = connect({ host, port, timeout: CHECK_TIMEOUT_MS });
    const end = (ok: boolean) => {
      socket.destroy();
      done(ok);
    };
    socket.once('connect', () => end(true));
    socket.once('timeout', () => end(false));
    socket.once('error', () => end(false));
  });
}

async function readUpdate(): Promise<UpdateSeen | null | undefined> {
  try {
    const answer = await fetch(API_NOTICE, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!answer.ok) return undefined;
    const body = (await answer.json()) as { update?: { at?: unknown; back?: unknown } | null };
    const u = body.update;
    if (!u || typeof u.at !== 'number') return null;
    return { at: u.at, back: typeof u.back === 'number' ? u.back : null };
  } catch {
    return undefined;
  }
}

export async function observe(cfg: Pick<Config, 'targetIp' | 'sshPort' | 'simulateDown'>): Promise<Observation> {
  const [api, replay, ssh, ...refs] = await Promise.all([
    httpOk(API_HEALTH),
    httpOk(REPLAY_HEALTH),
    tcpOk(cfg.targetIp, cfg.sshPort),
    ...REFERENCES.map(([h, p]) => tcpOk(h, p)),
  ]);
  const reference = refs.some(Boolean);
  if (cfg.simulateDown) return { api: false, replay: false, ssh: false, reference };
  return { api, replay, ssh, reference, ...(api && { update: await readUpdate() }) };
}

class RobotError extends Error {}

async function robot(cfg: Config, method: 'GET' | 'POST', path: string, form?: Record<string, string>): Promise<unknown> {
  if (!cfg.robotUser || !cfg.robotPass) throw new RobotError('HETZNER_ROBOT_USER / HETZNER_ROBOT_PASS are not set');
  const auth = Buffer.from(`${cfg.robotUser}:${cfg.robotPass}`).toString('base64');
  const answer = await fetch(`${ROBOT}${path}`, {
    method,
    headers: { authorization: `Basic ${auth}`, ...(form && { 'content-type': 'application/x-www-form-urlencoded' }) },
    ...(form && { body: new URLSearchParams(form).toString() }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await answer.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: said by its status alone.
  }
  if (!answer.ok) {
    const code = (body as { error?: { code?: string } } | null)?.error?.code ?? '';
    throw new RobotError(`${method} ${path.replace(/\/\d+$/, '/<n>')}: ${answer.status} ${code}`.trim());
  }
  return body;
}

interface RobotServer {
  server_number: number;
  server_ip?: string;
  server_name?: string;
  product?: string;
  ip?: string[];
}

/** The AX42 among the account's servers, by its address: exactly one, never guessed. */
export function pickServer(list: unknown, ip: string): RobotServer {
  const servers = (Array.isArray(list) ? list : []).map((e) => (e as { server?: RobotServer }).server).filter((s): s is RobotServer => !!s && typeof s.server_number === 'number');
  const hits = servers.filter((s) => s.server_ip === ip || (s.ip ?? []).includes(ip));
  if (hits.length !== 1) throw new RobotError(`Robot lists ${servers.length} server(s), ${hits.length} with the AX42's address: not acting on a guess`);
  return hits[0];
}

async function findServer(cfg: Config): Promise<RobotServer> {
  return pickServer(await robot(cfg, 'GET', '/server'), cfg.targetIp);
}

async function resetOptions(cfg: Config, n: number): Promise<{ types: string[]; operatingStatus?: string }> {
  const body = (await robot(cfg, 'GET', `/reset/${n}`)) as { reset?: { type?: unknown; operating_status?: unknown } };
  const types = Array.isArray(body?.reset?.type) ? (body.reset.type as unknown[]).filter((t): t is string => typeof t === 'string') : [];
  const status = body?.reset?.operating_status;
  return { types, operatingStatus: typeof status === 'string' ? status : undefined };
}

async function post(cfg: Config, text: string) {
  const line = maskIps(`[watchdog${cfg.dryRun ? ', dry run' : ''}] ${text}`);
  log(`say: ${line}`);
  if (cfg.dryRun || !cfg.webhook) return;
  try {
    const answer = await fetch(cfg.webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: line.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!answer.ok) log(`discord: not posted (${answer.status})`);
  } catch (e) {
    log(`discord: not posted (${(e as Error).name})`);
  }
}

async function doReset(cfg: Config, stage: 1 | 2, first?: 'power' | 'hw'): Promise<'power' | 'hw' | undefined> {
  const what = stage === 1 ? 'the first Robot call' : 'the second Robot call';
  try {
    const server = await findServer(cfg);
    const { types, operatingStatus } = await resetOptions(cfg, server.server_number);
    const type = resetType(stage, types, operatingStatus, first);
    const status = operatingStatus ? ` (Robot says: ${operatingStatus})` : '';
    if (!type) {
      await post(cfg, `Can't make ${what}: Robot offers no power or hardware reset for the AX42 (${types.join(', ') || 'none'})${status}. Look in Robot.`);
      return undefined;
    }
    const name = type === 'power' ? 'the power button' : 'a hardware reset';
    if (cfg.dryRun) {
      log(`would POST /reset/<n> type=${type} (server #${server.server_number}, offered: ${types.join(', ')}${status})`);
      await post(cfg, `Would send ${name} to the AX42 through Robot${status}.`);
      return type;
    }
    await robot(cfg, 'POST', `/reset/${server.server_number}`, { type });
    const next = stage === 1 ? `Checking again in ${SECOND_AFTER_MS / MIN} min.` : `Last try: checking again in ${GIVE_UP_AFTER_MS / MIN} min.`;
    await post(cfg, `Sent ${name} to the AX42 through Robot${status}. ${next}`);
    return type;
  } catch (e) {
    const why = e instanceof RobotError ? e.message : (e as Error).name;
    await post(cfg, `Tried ${what} for the AX42, it failed: ${why}.`);
    return undefined;
  }
}

function statePath(cfg: Config) {
  return join(cfg.stateDir, cfg.dryRun ? 'state.dry-run.json' : 'state.json');
}

export function loadState(path: string): WatchState {
  try {
    const s = JSON.parse(readFileSync(path, 'utf8')) as WatchState;
    return s?.v === 1 ? { ...freshState(), ...s } : freshState();
  } catch {
    return freshState();
  }
}

function saveState(path: string, s: WatchState) {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(s)}\n`, { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

function readPause(cfg: Config): number | null {
  const file = join(cfg.stateDir, PAUSE_FILE);
  try {
    return pauseEnd(readFileSync(file, 'utf8'), statSync(file).mtimeMs);
  } catch {
    return null;
  }
}

export async function tick(cfg: Config) {
  const path = statePath(cfg);
  const before = loadState(path);
  const obs = await observe(cfg);
  const now = Date.now();
  const { state, steps } = decide(before, obs, now, readPause(cfg));
  // Saved before any call: a crash mid-call never lets the same call be made again.
  saveState(path, state);
  const failing = state.failingSince ? `, failing ${minutes(now - state.failingSince)} min` : '';
  if (!obs.api || !obs.replay || !obs.ssh || state.down || cfg.dryRun) {
    log(`check: api ${obs.api ? 'ok' : 'FAIL'}, replays ${obs.replay ? 'ok' : 'FAIL'}, ssh ${obs.ssh ? 'ok' : 'FAIL'}, references ${obs.reference ? 'ok' : 'FAIL'}${state.down ? ', DOWN' : ''}${failing}`);
  }
  for (const step of steps) {
    if (step.kind === 'say') {
      await post(cfg, step.text);
      continue;
    }
    const type = await doReset(cfg, step.stage, state.episode?.actions[0]?.type);
    // What was sent, kept for the second call's choice.
    const mine = state.episode?.actions.find((a) => a.stage === step.stage);
    if (mine && type) {
      mine.type = type;
      const counted = state.actions.find((a) => a.at === mine.at && a.stage === mine.stage);
      if (counted) counted.type = type;
      saveState(path, state);
    }
  }
}

async function checkRobot(cfg: Config) {
  const server = await findServer(cfg);
  log(`robot: the AX42 is server #${server.server_number} (${server.product ?? '?'}, ${server.server_name || 'unnamed'}, ${server.server_ip ?? '?'})`);
  const { types, operatingStatus } = await resetOptions(cfg, server.server_number);
  log(`robot: reset options ${types.join(', ') || 'none'}; operating status ${operatingStatus ?? 'not given'}`);
  const first = resetType(1, types, operatingStatus);
  log(`robot: down, the first call would be ${first ?? 'none'}, the second ${resetType(2, types, operatingStatus, first ?? undefined) ?? 'none'} (with Robot's status as it is now)`);
}

function configFrom(env: NodeJS.ProcessEnv, args: string[]): Config {
  return {
    targetIp: env.WATCHDOG_TARGET_IP ?? '',
    sshPort: Number(env.WATCHDOG_SSH_PORT || 22),
    robotUser: env.HETZNER_ROBOT_USER ?? '',
    robotPass: env.HETZNER_ROBOT_PASS ?? '',
    webhook: env.WATCHDOG_WEBHOOK ?? '',
    stateDir: env.WATCHDOG_STATE_DIR || env.STATE_DIRECTORY || '/var/lib/d2s-watchdog',
    dryRun: args.includes('--dry-run'),
    simulateDown: args.includes('--simulate-down'),
  };
}

async function main(args: string[]) {
  const cfg = configFrom(process.env, args);
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(cfg.targetIp)) throw new Error('WATCHDOG_TARGET_IP must be the AX42\'s IPv4');
  if (cfg.simulateDown && !cfg.dryRun) throw new Error('--simulate-down only with --dry-run');
  if (args.includes('--check-robot')) return checkRobot(cfg);
  if (args.includes('--test-alert')) return post(cfg, `Test line: the watchdog can post here (${hhmm(Date.now())}).`);
  log(`watchdog: watching the AX42 (${cfg.targetIp}) every ${CHECK_MS / 1000} s${cfg.dryRun ? ', dry run' : ''}${cfg.simulateDown ? ', every check pretended down' : ''}${cfg.webhook ? '' : ', no webhook: lines logged only'}`);
  if (args.includes('--once')) return tick(cfg);
  for (;;) {
    const started = Date.now();
    try {
      await tick(cfg);
    } catch (e) {
      log(`watchdog: the round failed: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, Math.max(1000, CHECK_MS - (Date.now() - started))));
  }
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch((e: Error) => {
    log(`watchdog: ${e.message}`);
    process.exit(1);
  });
}
