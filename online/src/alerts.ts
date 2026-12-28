// The online server's alerts (HOR-7538): what each alert is, its dials, the alerts firing kept in D1, and where they
// go. Two checks raise them, every five minutes: the Worker's own cron (opsCheck.ts: the error rate, the replays'
// queue, runs being checked too long, placing clears waiting, the queue not moving, the replay box, run starts refused,
// Containers' day, the cap's queue, runs refused in bulk), and the watcher, a Worker of its own on Cloudflare (/health
// from outside, and the Worker's check gone quiet), deleted with the rest of Cloudflare's Workers on 19 Dec 2026
// (HOR-9552): its two alerts, `health` and `check-late`, are kept by name for the rows D1 holds, and nothing raises
// them now. This file imports nothing of the game's.
//
// - **A dial** is wrangler.toml's var (ALERT_ERROR_SHARE...), or the default here where it's unset; the owner's number
//   by the admin call (`online:mod -- alerts <dial> <n|default>`) wins, kept in D1's `settings` as `alerts.<dial>`, read
//   afresh by each check. An alert fires when what it measures reaches its dial: 0 fires it always (the staging drill's).
// - **Sent** as it starts, again every `remind-hours` while it lasts, and once as it clears (D1's `alerts`). Where D1
//   can't be read, what fires is sent anyway, every check.
// - **Players blocked** (BLOCKING, HOR-7874; the owner's decision of 13 Nov): the alerts that mean players can't play or
//   their clears don't count go to ALERT_BLOCKED_TO (staging's: the owner's email), the rest to ALERT_TO (the lead's
//   log). One that reached the owner reminds him with every other still firing, in one email, and clears once it has
//   stayed fine for `clear-minutes`, so one flapping is one incident. A dial at 0 is the drill's: it goes to ALERT_TO.
// - **Where it goes** is `log` (the default: a JSON line in the Worker's log, firing ones as errors, and every note goes
//   there whatever else), `webhook` (also POSTed as `{ content }` to the secret ALERT_WEBHOOK, Discord's shape), or
//   `email` (also sent to the secret ALERT_EMAIL as the sign-in codes go: Resend first, Email Service where it didn't).
//   Which, on live, is the owner's call: deploy/online.md, Alerts. A test email (`askTest`, staging's) proves the
//   server's path without an incident.

import { FROM, RESEND_FROM, viaResend } from './mail.ts';

/** What the checks need of an environment: D1, its name, where alerts go, and the dials' vars. */
export interface AlertEnv {
  DB: D1Database;
  ENVIRONMENT: string;
  /** 'log' (unset too), 'webhook' or 'email'. */
  ALERT_TO?: string;
  /** Where the players-blocked alerts go (BLOCKING): as ALERT_TO, and ALERT_TO's own where unset. */
  ALERT_BLOCKED_TO?: string;
  /** Secret: the webhook's URL, where either is 'webhook' (a Discord channel's, for one). */
  ALERT_WEBHOOK?: string;
  /** Secret: the address alerts are emailed to, where either is 'email' (the owner's: never in wrangler.toml). */
  ALERT_EMAIL?: string;
  EMAIL?: SendEmail;
  /** Secret: Resend's key, which sends an alert's email first, Email Service where it didn't (mail.ts). */
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  ALERT_ERROR_SHARE?: string;
  ALERT_ERROR_LEAST?: string;
  ALERT_QUEUE_JOBS?: string;
  ALERT_QUEUE_HOURS?: string;
  ALERT_CHECKING_HOURS?: string;
  ALERT_CHECKING_RUNS?: string;
  ALERT_PLACE_MINUTES?: string;
  ALERT_STUCK_MINUTES?: string;
  ALERT_BOX_MINUTES?: string;
  ALERT_STARTS_REFUSED?: string;
  ALERT_CONTAINERS_SHARE?: string;
  ALERT_DOOR_WAITING?: string;
  ALERT_REFUSED_RUNS?: string;
  ALERT_REFUSED_ACCOUNTS?: string;
  ALERT_GAPPED_RUNS?: string;
  ALERT_OUTSIDE_SCRIPT?: string;
  ALERT_SAVE_MISSING?: string;
  ALERT_REMIND_HOURS?: string;
  ALERT_CLEAR_MINUTES?: string;
  ALERT_CHECK_LATE_MINUTES?: string;
}

/** The alerts: the Worker's check raises the first fourteen; the last two were the watcher's (retired, HOR-9552). */
export const ALERTS = [
  'errors',
  'queue-jobs',
  'queue-oldest',
  'checking',
  'place-waiting',
  'queue-stuck',
  'box-down',
  'starts-refused',
  'containers',
  'door',
  'refusals',
  'gapped-runs',
  'outside-script',
  'save-missing',
  'health',
  'check-late',
] as const;
export type AlertName = (typeof ALERTS)[number];

/**
 * The alerts that mean players are blocked (HOR-7874), each with its title and what players see while it fires: what
 * the owner's email says. Plain, nothing secret, no address of ours but what players reach.
 */
export const BLOCKED = {
  health: { title: "The server isn't answering", players: "they can't sign in or play online at all." },
  'starts-refused': { title: 'Run starts refused', players: "they can't start an online run: the game tells them to reload, and reloading doesn't help." },
  'place-waiting': { title: 'New clears waiting', players: 'a new clear shows "being checked" on the board, and its place doesn\'t count yet.' },
  checking: { title: 'Clears stuck "being checked"', players: 'their clears stay "being checked" on the boards instead of placing.' },
  'queue-stuck': { title: 'Replays not moving', players: 'no new clear gets checked: each stays "being checked" on the boards.' },
  'save-missing': { title: 'A save missing', players: 'one or more players can\'t play online: the server holds no save for them, though it backed one up. The game says the server is unavailable; nothing is reset.' },
  'box-down': { title: 'Replay box down', players: 'nothing at first: Cloudflare checks clears in its place until its daily cap, then new clears wait "being checked".' },
} as const satisfies Partial<Record<AlertName, { title: string; players: string }>>;
export const BLOCKING: ReadonlySet<AlertName> = new Set(Object.keys(BLOCKED) as AlertName[]);

/** The dials, each a threshold (an alert fires at it or above) but `remind-hours` and `clear-minutes`. */
export interface AlertDials {
  /** The share of the API's answers that are server errors, over the last ERROR_MINUTES. */
  errorShare: number;
  /** The answers in that window before the share counts: a few calls with one error is no outage. */
  errorLeast: number;
  /** Replays waiting for a verdict. */
  queueJobs: number;
  /** Hours the oldest of them has waited. */
  queueHours: number;
  /** Hours a Terror clear may stand "being checked" before it counts... */
  checkingHours: number;
  /** ...and how many such clears fire it. */
  checkingRuns: number;
  /** Minutes a placing clear's replay (or a locked Hardcore hero's) may wait before it fires `place-waiting`. */
  placeMinutes: number;
  /** Minutes with replays waiting that long and no verdict before `queue-stuck` fires. */
  stuckMinutes: number;
  /** Minutes the replay box may fail its /health before `box-down` fires. */
  boxMinutes: number;
  /** Run starts refused for want of their simulation within ERROR_MINUTES. */
  startsRefused: number;
  /** The share of today's Containers ceiling spent. */
  containersShare: number;
  /** Players waiting at the cap's door. */
  doorWaiting: number;
  /** Runs the replays refused in the last hour... */
  refusedRuns: number;
  /** ...or accounts they refused or hid in it: either fires `refusals`. */
  refusedAccounts: number;
  /** Runs the server lost batches of (HOR-8536: an object evicted mid-run) in the last hour. */
  gappedRuns: number;
  /** Runs the server noted showing an outside script in the last hour (HOR-8849, unpressed.ts): a note for the lead. */
  outsideScript: number;
  /** Saves found missing in the last hour (HOR-9413): an account object holding none where R2 holds its backups. */
  saveMissing: number;
  /** Hours between an alert's sends while it lasts. */
  remindHours: number;
  /** Minutes a players-blocked alert that reached the owner must stay fine before it's sent as cleared. */
  clearMinutes: number;
  /** Minutes since the Worker's check last ran, for the watcher. */
  checkLateMinutes: number;
}

/** Each dial: the name the owner's tool and the admin call use, its wrangler.toml var, its default, and its most. */
export const ALERT_DIALS: Record<keyof AlertDials, { name: string; env: keyof AlertEnv; fallback: number; most: number }> = {
  errorShare: { name: 'error-share', env: 'ALERT_ERROR_SHARE', fallback: 0.02, most: 1 },
  errorLeast: { name: 'error-least', env: 'ALERT_ERROR_LEAST', fallback: 50, most: 1_000_000 },
  // Launch week's gear acts and samples wait for the VPS's quiet hours by design (deploy/online.md, Replays on the
  // VPS): a backlog of a few hundred is expected; thousands, or a day's wait, is not.
  queueJobs: { name: 'queue-jobs', env: 'ALERT_QUEUE_JOBS', fallback: 2000, most: 10_000_000 },
  queueHours: { name: 'queue-hours', env: 'ALERT_QUEUE_HOURS', fallback: 24, most: 1000 },
  // A placing clear is replayed first, in minutes, and its chain after it: any place half an hour "being checked" is
  // looked at (HOR-7858: a player's 11 places stood whole for hours and nothing said so; the hourly sweep settles a whole
  // chain's by itself, replayer.ts sweepChecking, so what fires here is a chain truly still proving, or a bug).
  checkingHours: { name: 'checking-hours', env: 'ALERT_CHECKING_HOURS', fallback: 0.5, most: 1000 },
  checkingRuns: { name: 'checking-runs', env: 'ALERT_CHECKING_RUNS', fallback: 1, most: 1_000_000 },
  // A placing clear's replay is played within minutes, before anything else (HOR-7856): 20 is a fresh clear stuck.
  placeMinutes: { name: 'place-minutes', env: 'ALERT_PLACE_MINUTES', fallback: 20, most: 10_000 },
  // The box and Containers judge a job in minutes; half an hour of jobs waiting and no verdict is the queue stopped (13
  // Nov: the box on an old service, HOR-7845; 12 Nov: every replay erring, HOR-7804).
  stuckMinutes: { name: 'stuck-minutes', env: 'ALERT_STUCK_MINUTES', fallback: 30, most: 10_000 },
  // Two checks in a row and the next: a box restarting with a beta update is back well within it.
  boxMinutes: { name: 'box-minutes', env: 'ALERT_BOX_MINUTES', fallback: 10, most: 10_000 },
  // None is refused once a release puts its simulation first (docs/release.md); 13 Nov's /next/ on live's old game data
  // refused every hosted-files player's start, each reload again.
  startsRefused: { name: 'starts-refused', env: 'ALERT_STARTS_REFUSED', fallback: 3, most: 1_000_000 },
  containersShare: { name: 'containers-share', env: 'ALERT_CONTAINERS_SHARE', fallback: 0.8, most: 1 },
  doorWaiting: { name: 'door-waiting', env: 'ALERT_DOOR_WAITING', fallback: 50, most: 10_000_000 },
  // Honest players refused in bulk is a stale or broken replay's mark (HOR-7718: 20 runs of two testers refused in an
  // hour, both accounts hidden, by a replay box playing the day before's simulation). A cheater is one account.
  refusedRuns: { name: 'refused-runs', env: 'ALERT_REFUSED_RUNS', fallback: 5, most: 1_000_000 },
  refusedAccounts: { name: 'refused-accounts', env: 'ALERT_REFUSED_ACCOUNTS', fallback: 2, most: 1_000_000 },
  // Cloudflare evicts an object mid-run now and then (HOR-8536); an unwarned deploy gaps every run under way at once.
  gappedRuns: { name: 'gapped-runs', env: 'ALERT_GAPPED_RUNS', fallback: 20, most: 1_000_000 },
  // One is enough (HOR-8849; the owner, 9 Dec: "we need to be faster identifying cheaters"): a run whose page saved from
  // an outside script, pressed her gear with the world running, or opened her gear screen for a blink again and again.
  // The lead's to look at, never the owner's: no player is blocked, and nothing is done to the account.
  outsideScript: { name: 'outside-script', env: 'ALERT_OUTSIDE_SCRIPT', fallback: 1, most: 1_000_000 },
  // One is enough (HOR-9413): a long-standing player refused online till a moderator puts their save back (restore-save),
  // and many at once is the box's storage come back partly restored. The owner's: a player blocked.
  saveMissing: { name: 'save-missing', env: 'ALERT_SAVE_MISSING', fallback: 1, most: 1_000_000 },
  remindHours: { name: 'remind-hours', env: 'ALERT_REMIND_HOURS', fallback: 6, most: 1000 },
  // Three checks fine in a row.
  clearMinutes: { name: 'clear-minutes', env: 'ALERT_CLEAR_MINUTES', fallback: 15, most: 10_000 },
  // The check runs every 5 minutes: 20 is three missed in a row.
  checkLateMinutes: { name: 'check-late-minutes', env: 'ALERT_CHECK_LATE_MINUTES', fallback: 20, most: 10_000 },
};

/** The dial a name names (the admin call's), or null. */
export function alertDialNamed(name: unknown): keyof AlertDials | null {
  return (Object.keys(ALERT_DIALS) as (keyof AlertDials)[]).find((k) => ALERT_DIALS[k].name === name) ?? null;
}

/** Whether `value` fits dial `key`: a share from 0 to 1, or a number from 0 to its most. */
export function alertFits(key: keyof AlertDials, value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= ALERT_DIALS[key].most;
}

const settingKey = (key: keyof AlertDials) => `alerts.${ALERT_DIALS[key].name}`;

/** The dials now, and where each comes from: the owner's number, wrangler.toml's, or the default. */
export async function alertDials(env: AlertEnv): Promise<AlertDials & { from: Record<keyof AlertDials, 'owner' | 'setting' | 'default'> }> {
  let owner: { key: string; value: number }[] = [];
  try {
    owner = (await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'alerts.%'").all<{ key: string; value: number }>()).results;
  } catch (error) {
    console.error(`[alerts] the owner's dials unread: ${error instanceof Error ? error.message : String(error)}`);
  }
  const dials = {} as AlertDials;
  const from = {} as Record<keyof AlertDials, 'owner' | 'setting' | 'default'>;
  for (const key of Object.keys(ALERT_DIALS) as (keyof AlertDials)[]) {
    const mine = owner.find((r) => r.key === settingKey(key))?.value;
    const raw = env[ALERT_DIALS[key].env];
    const set = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (alertFits(key, mine)) [dials[key], from[key]] = [mine, 'owner'];
    else if (alertFits(key, set)) [dials[key], from[key]] = [set, 'setting'];
    else [dials[key], from[key]] = [ALERT_DIALS[key].fallback, 'default'];
  }
  return { ...dials, from };
}

/** The owner's number for a dial, or null to go back to its setting (the admin call; logged there). */
export async function setAlertDial(env: AlertEnv, key: keyof AlertDials, value: number | null, now: number) {
  if (value === null) await env.DB.prepare('DELETE FROM settings WHERE key = ?1').bind(settingKey(key)).run();
  else await env.DB.prepare('INSERT INTO settings (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(settingKey(key), value, now).run();
}

/** One alert as a check measured it. */
export interface Finding {
  name: AlertName;
  firing: boolean;
  value: number;
  threshold: number;
  /** What it says, in a sentence. */
  line: string;
  /**
   * `checking` alone: when the newest clear it counts ended (ms), so an update's watch tells clears stuck from before it
   * (a warning) from its own (a rollback) (maintenance.ts watchOnce, HOR-8035). Null where it counts none.
   */
  latestEnded?: number | null;
}

/** One alert sent: starting, still firing (`since` it started), or cleared; `blocked` where it goes as players blocked. */
export interface Note extends Finding {
  state: 'firing' | 'still' | 'cleared';
  since: number;
  blocked?: boolean;
}

/** Whether a finding starts as players blocked: one of BLOCKING, its dial above 0 (a dial at 0 is the drill's). */
export const blocks = (finding: Finding) => BLOCKING.has(finding.name) && finding.threshold > 0;

/** Where ALERT_TO says the alerts go, and where ALERT_BLOCKED_TO says the players-blocked ones go (ALERT_TO's unset). */
export function alertPlaces(env: AlertEnv): { to: string; blockedTo: string } {
  const to = (env.ALERT_TO ?? '').trim() || 'log';
  return { to, blockedTo: (env.ALERT_BLOCKED_TO ?? '').trim() || to };
}

/** How long since `since`, as a person says it: 40 min, 3 h. */
function lasted(since: number, now: number) {
  const minutes = Math.max(1, Math.round((now - since) / 60_000));
  return minutes >= 120 ? `${Math.round(minutes / 60)} h` : `${minutes} min`;
}

/** What a note says, as one line of a message. */
export function noteText(env: AlertEnv, note: Note, now: number): string {
  const span = lasted(note.since, now);
  const head = note.state === 'firing' ? 'ALERT' : note.state === 'still' ? `STILL (${span})` : `CLEARED (after ${span})`;
  return `[d2s ${env.ENVIRONMENT}] ${head} ${note.name}: ${note.line}`;
}

/** A moment as the owner's email says it: 2026-11-13 18:40 UTC. */
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
/** The environment as the owner's email names it. */
const whereOf = (env: AlertEnv) => (env.ENVIRONMENT === 'staging' ? 'the beta (staging)' : env.ENVIRONMENT);

/**
 * The owner's email for players-blocked notes (HOR-7874): what players see, what the server measured, since when, in
 * a few plain lines; nothing secret, no link. One for every note a check sends.
 */
export function blockedMail(env: AlertEnv, notes: Note[], now: number): { subject: string; text: string } {
  const title = (note: Note) => (BLOCKED as Record<string, { title: string; players: string }>)[note.name]?.title ?? note.name;
  const players = (note: Note) => (BLOCKED as Record<string, { title: string; players: string }>)[note.name]?.players ?? '';
  const at = utc;
  const where = whereOf(env);
  const on = notes.filter((n) => n.state !== 'cleared');
  const off = notes.filter((n) => n.state === 'cleared');
  const subject = [on.length ? `Players blocked: ${on.map(title).join(', ')}` : '', off.length ? `${on.length ? 'cleared' : 'Cleared'}: ${off.map(title).join(', ')}` : '']
    .filter(Boolean)
    .join('; ');
  const parts = [
    ...on.map((n) =>
      n.state === 'firing'
        ? `${title(n)}\nPlayers see: ${players(n)}\nThe server: ${n.line}\nSince ${at(n.since)}.`
        : `${title(n)}, still (${lasted(n.since, now)})\nPlayers see: ${players(n)}\nThe server now: ${n.line}\nSince ${at(n.since)}.`,
    ),
    ...off.map((n) => `${title(n)}: cleared after ${lasted(n.since, now)}.\nThe server now: ${n.line}`),
  ];
  const head = on.length ? `Players are blocked on ${where}.` : `Players are no longer blocked on ${where}.`;
  const foot = on.length ? 'While it lasts you get a reminder every few hours, and an email when it clears.' : null;
  return { subject: `[d2s ${env.ENVIRONMENT}] ${subject}`, text: [head, ...parts, ...(foot ? [foot] : [])].join('\n\n') };
}

/** Which sender delivered an alert's email. */
export type Sender = 'resend' | 'email-service';

/**
 * An alert's email, as the sign-in codes go (mail.ts): Resend first where its key is set, then Email Service by the
 * `EMAIL` binding (Cloudflare's Email Service, which sends to any address: the codes reached players' own before Resend
 * was set). Answers which sent it; throws where neither did.
 */
async function emailAlert(env: AlertEnv, to: string, mail: { subject: string; text: string }, fetcher: typeof fetch): Promise<Sender> {
  const text = `${mail.text}\n`;
  let resendWhy: string | null = null;
  if (env.RESEND_API_KEY) {
    const resend = await viaResend(env.RESEND_API_KEY, env.RESEND_FROM || RESEND_FROM, to, { subject: mail.subject, text }, null, 'D2 Survivors alerts', fetcher);
    if ('sent' in resend) return 'resend';
    resendWhy = 'failed' in resend ? resend.failed : 'it called the address invalid';
    console.error(`[alerts] Resend didn't send it (${resendWhy}): trying Email Service`);
  }
  try {
    if (!env.EMAIL) throw new Error('the EMAIL binding is unset');
    await env.EMAIL.send({ to, from: { email: FROM, name: 'D2 Survivors alerts' }, subject: mail.subject, text });
    return 'email-service';
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(resendWhy === null ? `Email Service didn't send it (${why}), and RESEND_API_KEY is unset` : `neither Resend (${resendWhy}) nor Email Service (${why}) sent it`);
  }
}

/** Where a message went ('log' where it couldn't go), by which sender for an email, and why not where it failed. */
export interface Sent {
  to: string;
  via?: Sender;
  error?: string;
}

/** One message sent to `place`; a failure is logged, never thrown. */
async function sendTo(env: AlertEnv, place: string, mail: { subject: string; text: string; post: string }, fetcher: typeof fetch): Promise<Sent> {
  if (place === 'log') return { to: 'log' };
  try {
    if (place === 'webhook') {
      if (!env.ALERT_WEBHOOK) throw new Error('alerts go to a webhook, and ALERT_WEBHOOK is unset');
      // Discord's shape (its 2,000 characters), no one mentioned by what a line quotes.
      const answer = await fetcher(env.ALERT_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: mail.post.slice(0, 1900), allowed_mentions: { parse: [] } }) });
      if (!answer.ok) throw new Error(`the webhook answered ${answer.status}`);
      return { to: 'webhook' };
    }
    if (place === 'email') {
      if (!env.ALERT_EMAIL) throw new Error('alerts go by email, and ALERT_EMAIL is unset');
      return { to: 'email', via: await emailAlert(env, env.ALERT_EMAIL, mail, fetcher) };
    }
    throw new Error(`"${place}" isn't log, webhook or email`);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    console.error(`[alerts] not sent: ${why}`);
    return { to: 'log', error: why };
  }
}

/**
 * The notes sent: each a line in the Worker's log (a firing one as an error); the players-blocked ones where
 * ALERT_BLOCKED_TO says, as the owner's email; the rest where ALERT_TO says. A sending that fails is logged, never
 * thrown: the check goes on. Answers where each kind went.
 */
export async function deliver(env: AlertEnv, notes: Note[], now: number, fetcher: typeof fetch = fetch): Promise<{ to: string; blocked: string }> {
  for (const note of notes) {
    const line = JSON.stringify({ alert: note.name, state: note.state, environment: env.ENVIRONMENT, value: note.value, threshold: note.threshold, since: note.since, line: note.line, ...(note.blocked && { blocked: true }) });
    if (note.state === 'cleared') console.log(line);
    else console.error(line);
  }
  const { to, blockedTo } = alertPlaces(env);
  const rest = notes.filter((n) => !n.blocked);
  const blocked = notes.filter((n) => n.blocked);
  const sent = { to: rest.length ? to : 'log', blocked: blocked.length ? blockedTo : 'log' };
  if (rest.length && to !== 'log') {
    const text = rest.map((note) => noteText(env, note, now)).join('\n');
    sent.to = (await sendTo(env, to, { subject: `[d2s ${env.ENVIRONMENT}] ${[...new Set(rest.map((n) => n.name))].join(', ')}`, text, post: text }, fetcher)).to;
  }
  if (blocked.length && blockedTo !== 'log') {
    const mail = blockedMail(env, blocked, now);
    sent.blocked = (await sendTo(env, blockedTo, { ...mail, post: `${mail.subject}\n\n${mail.text}` }, fetcher)).to;
  }
  return sent;
}

/**
 * A check's findings against the alerts firing: each that starts is sent, each still firing is sent again once
 * `remind-hours` passed since its last send, each that stopped is sent as cleared. A players-blocked one keeps where it
 * started: its reminder takes every other players-blocked one still firing with it (one email), and it clears once it
 * has measured fine for `clear-minutes` (a return meanwhile is the same incident, never a new email). Only the alerts
 * the check measured are touched (one it couldn't measure stays as it was). Answers the notes sent.
 */
export async function raise(env: AlertEnv, findings: Finding[], now: number, fetcher: typeof fetch = fetch): Promise<Note[]> {
  const notes: Note[] = [];
  if (!findings.length) return notes;
  try {
    const { remindHours, clearMinutes } = await alertDials(env);
    const names = findings.map((f) => f.name);
    const { results } = await env.DB.prepare(`SELECT name, since, sent, blocked, fine FROM alerts WHERE name IN (${names.map((_, i) => `?${i + 1}`).join(', ')})`)
      .bind(...names)
      .all<{ name: string; since: number; sent: number; blocked: number; fine: number | null }>();
    const rowOf = (f: Finding) => results.find((r) => r.name === f.name);
    const due = (sent: number) => now - sent >= remindHours * 3_600_000;
    const blockedDue = findings.some((f) => {
      const row = rowOf(f);
      return f.firing && !!row?.blocked && due(row.sent);
    });
    for (const f of findings) {
      const row = rowOf(f);
      if (f.firing && !row) {
        const blocked = blocks(f);
        await env.DB.prepare('INSERT INTO alerts (name, since, sent, value, line, blocked) VALUES (?1, ?2, ?2, ?3, ?4, ?5)').bind(f.name, now, f.value, f.line, blocked ? 1 : 0).run();
        notes.push({ ...f, state: 'firing', since: now, blocked });
      } else if (f.firing && row && !row.blocked && blocks(f)) {
        // Started at a dial of 0 (the drill's) and still firing with its dial back: players truly blocked, a start for
        // the owner.
        await env.DB.prepare('UPDATE alerts SET since = ?2, sent = ?2, value = ?3, line = ?4, blocked = 1, fine = NULL WHERE name = ?1').bind(f.name, now, f.value, f.line).run();
        notes.push({ ...f, state: 'firing', since: now, blocked: true });
      } else if (f.firing && row) {
        const remind = row.blocked ? blockedDue : due(row.sent);
        await env.DB.prepare('UPDATE alerts SET value = ?2, line = ?3, sent = ?4, fine = NULL WHERE name = ?1').bind(f.name, f.value, f.line, remind ? now : row.sent).run();
        if (remind) notes.push({ ...f, state: 'still', since: row.since, blocked: !!row.blocked });
      } else if (!f.firing && row) {
        if (row.blocked && now - (row.fine ?? now) < clearMinutes * 60_000) {
          if (row.fine === null) await env.DB.prepare('UPDATE alerts SET fine = ?2 WHERE name = ?1').bind(f.name, now).run();
          continue;
        }
        await env.DB.prepare('DELETE FROM alerts WHERE name = ?1').bind(f.name).run();
        notes.push({ ...f, state: 'cleared', since: row.since, blocked: !!row.blocked });
      }
    }
  } catch (error) {
    // D1 unread or unwritten: what fires goes out anyway, every check, rather than not at all.
    console.error(`[alerts] the alerts' state unread: ${error instanceof Error ? error.message : String(error)}`);
    notes.length = 0;
    for (const f of findings) if (f.firing) notes.push({ ...f, state: 'firing', since: now, blocked: blocks(f) });
  }
  await deliver(env, notes, now, fetcher);
  return notes;
}

type AlertRow = { name: string; since: number; sent: number; value: number; line: string; blocked: number };

/** The alerts firing now, as D1 keeps them: those measured fine but not yet cleared are `clearingNow`'s. */
export async function firingNow(env: AlertEnv) {
  return (await env.DB.prepare('SELECT name, since, sent, value, line, blocked FROM alerts WHERE fine IS NULL ORDER BY since').all<AlertRow>()).results;
}

/** The players-blocked alerts measured fine since `fine`, sent as cleared once they've stayed so for `clear-minutes`. */
export async function clearingNow(env: AlertEnv) {
  return (await env.DB.prepare('SELECT name, since, sent, value, line, blocked, fine FROM alerts WHERE fine IS NOT NULL ORDER BY since').all<AlertRow & { fine: number }>()).results;
}

/** The notices key the Worker's check stamps as it runs (the admin view's last run; the retired watcher read it). */
export const CHECKED_KEY = 'alerts.checked';

/** The notices key of the last test email asked for (HOR-7874), and what the server's path did with it. */
export const TEST_KEY = 'alerts.test-email';

/** A test email: asked for when and why, and what the server's path did with it. */
export interface TestEmail {
  asked: number;
  reason: string;
  server: Sent & { at: number };
}

/** The test email: labelled a test, plain, nothing secret. */
export function testMail(env: AlertEnv, reason: string, asked: number) {
  const who = 'the online server';
  const subject = `[d2s ${env.ENVIRONMENT}] Test: alerts reach you`;
  const text = [
    `This is a test, sent by ${who}. Nothing is wrong.`,
    `When players are blocked on ${whereOf(env)}, an email like this one says what they see, and another says when it clears.`,
    `Asked for at ${utc(asked)}: ${reason}`,
  ].join('\n\n');
  return { subject, text, post: `${subject}\n\n${text}` };
}

/** The test email, through the players-blocked path (ALERT_BLOCKED_TO), logged. */
async function sendTest(env: AlertEnv, reason: string, asked: number, now: number, fetcher: typeof fetch): Promise<Sent & { at: number }> {
  const sent = await sendTo(env, alertPlaces(env).blockedTo, testMail(env, reason, asked), fetcher);
  console.log(JSON.stringify({ alert: 'test-email', from: 'server', environment: env.ENVIRONMENT, ...sent }));
  return { ...sent, at: now };
}

/**
 * A test email asked for (the admin call, staging's): sent at once through the server's path. Kept in `notices` for the
 * admin view.
 */
export async function askTest(env: AlertEnv, reason: string, now: number, fetcher: typeof fetch = fetch): Promise<TestEmail> {
  const test: TestEmail = { asked: now, reason, server: await sendTest(env, reason, now, now, fetcher) };
  await env.DB.prepare('INSERT INTO notices (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(TEST_KEY, JSON.stringify(test), now).run();
  return test;
}

/** The last test email asked for, as D1 keeps it, or null. */
export async function lastTest(env: AlertEnv): Promise<TestEmail | null> {
  const row = await env.DB.prepare('SELECT value FROM notices WHERE key = ?1').bind(TEST_KEY).first<{ value: string }>();
  try {
    return row ? (JSON.parse(row.value) as TestEmail) : null;
  } catch {
    return null;
  }
}
