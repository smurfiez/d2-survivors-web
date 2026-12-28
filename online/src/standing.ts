// An account's standing as its player sees it, and their appeal (HOR-9453; the owner, 15 Dec: "players with hidden and
// or junk flag see their status and why and they can send an appeal to linear? with needed info + free text so we have
// a better process"). Until then a hidden account never knew (shadow hiding, HOR-8434: its own board showed every run
// ranked), a junk-loot account only that its sales paid 1 gold (junkLoot.ts: "the game is never told"), and appeals
// came by Discord with no facts.
//
// - **The standing** (`GET /v1/me/standing`, `standingOf`): hidden or not, junk loot or not, each since when, and why in
//   one of three plain kinds (`StandingWhy`): a replay that didn't match, outside code acting on the game, a
//   moderator's call. Never which check, frame or number found it (lines.ts's rule: what found a cheat stays ours). Read
//   from D1: the account's state and the moderation log's latest lines of each kind, by its account index.
// - **The appeal** (`POST /v1/me/appeal`, `appeal`): free text, one a week an account, only from a hidden or junk-loot
//   account. Kept in D1 (`appeals`, migration 0053) with the facts the server holds as it's sent: the standing, the
//   account's flag tallies (moderation_flags) and its latest log lines, reasons and all. Filed as a Linear issue where
//   the server has LINEAR_API_KEY (labelled Appeal, Backlog); without it, or where Linear fails, it waits in D1 for
//   `online-mod appeals`, which lists the ones not filed. The player's answer is the same either way.
// A banned account can't sign in, so it never reaches either: its way is still the Discord (lines.ts BANNED).
import type { Account } from './accounts.ts';
import type { Env } from './env.ts';
import { ApiError } from './http.ts';
import { logged } from './moderation.ts';

/** Why an account stands where it does, as its player is told: a replay that didn't match, outside code, a person. */
export type StandingWhy = 'replay' | 'script' | 'moderator';

export interface Standing {
  /** Hidden: its runs on the boards for itself alone. */
  hidden: boolean;
  /** Since when (ms), from the log's latest hide; null where the log has none (hidden before the log). */
  hiddenSince: number | null;
  hiddenWhy: StandingWhy | null;
  /** Junk loot (junkLoot.ts): a run keeps nothing better than magic, and a sale in the camp pays 1 gold. */
  junk: boolean;
  junkSince: number | null;
  junkWhy: StandingWhy | null;
  /** The account's last appeal (ms), and when it may send the next one; null where it may now or never sent one. */
  appealed: number | null;
  nextAppeal: number | null;
}

/** One appeal a week an account. */
export const APPEAL_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
/** The appeal's text, at most, in characters (the REPORT form's own most is 4,000). */
export const APPEAL_MOST = 2000;
/** The log lines an appeal's facts carry. */
export const APPEAL_LINES = 40;

/** The log's actions that set or lift a standing. */
const STANDING_ACTIONS = ['hide-account', 'unhide-account', 'junk-loot', 'junk-loot-off'] as const;

/**
 * The kind a log line's hide or mark is told as: the replays' own hide (a refusal's ban wave, flag-days, silent
 * Hardcore ends) is the server's checks, told as such and never which; a person's whose
 * reason names outside code (the 15 Dec hides: "outside code takes save actions with no press") is outside code;
 * any other a moderator's call.
 */
export function whyOf(line: { actor: string; reason: string } | undefined): StandingWhy | null {
  if (!line) return null;
  if (line.actor === 'replays') return 'replay';
  if (/outside code|\bscripts?\b|\bbots?\b|\bunpressed\b|<anonymous>/i.test(line.reason)) return 'script';
  return 'moderator';
}

interface LogLine {
  id: number;
  at: number;
  actor: string;
  action: string;
  mode: string | null;
  run: string | null;
  reason: string;
}

/** The account's latest line of each standing action, newest first (its account index, one row a kind). */
async function standingLines(env: Env, account: string): Promise<LogLine[]> {
  const one = (action: string) =>
    env.DB.prepare(`SELECT id, at, actor, action, mode, run, reason FROM moderation INDEXED BY moderation_account WHERE account = ?1 AND action = ?2 ORDER BY id DESC LIMIT 1`)
      .bind(account, action)
      .first<LogLine>();
  const found = await Promise.all(STANDING_ACTIONS.map(one));
  return found.filter((line): line is LogLine => !!line).sort((a, b) => b.id - a.id);
}

/** The account's last appeal's time, or null. */
async function lastAppeal(env: Env, account: string): Promise<number | null> {
  const row = await env.DB.prepare('SELECT at FROM appeals WHERE account = ?1 ORDER BY at DESC LIMIT 1').bind(account).first<{ at: number }>();
  return row?.at ?? null;
}

/** The standing from the account's row and its log lines (newest first), pure for tests. */
export function standingFrom(account: Pick<Account, 'state'>, lines: LogLine[], appealed: number | null, now: number): Standing {
  const latest = (actions: string[]) => lines.find((line) => actions.includes(line.action));
  const hidden = account.state === 'hidden';
  const hide = hidden ? latest(['hide-account']) : undefined;
  const junkLine = latest(['junk-loot', 'junk-loot-off']);
  const junk = junkLine?.action === 'junk-loot';
  const next = appealed !== null && appealed + APPEAL_EVERY_MS > now ? appealed + APPEAL_EVERY_MS : null;
  return {
    hidden,
    hiddenSince: hide?.at ?? null,
    hiddenWhy: hidden ? (whyOf(hide) ?? 'moderator') : null,
    junk,
    junkSince: junk ? junkLine.at : null,
    junkWhy: junk ? 'moderator' : null,
    appealed,
    nextAppeal: next,
  };
}

/** The standing of `account`, as `GET /v1/me/standing` answers it. */
export async function standingOf(env: Env, account: Account, now: number): Promise<Standing> {
  const [lines, appealed] = await Promise.all([standingLines(env, account.id), lastAppeal(env, account.id)]);
  return standingFrom(account, lines, appealed, now);
}

/** The appeal's text: control characters out but line feeds, trimmed, at most APPEAL_MOST; null where none is left. */
export function appealText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
  if (!text) return null;
  return [...text].slice(0, APPEAL_MOST).join('');
}

/** The flag tallies the appeal carries (moderation_flags, migration 0051), or null where the account has none. */
interface Tallies {
  total: number;
  flags: number;
  refused: number;
  speed: number;
  modified: number;
  silent: number;
  errors: number;
}

/** A Markdown code span or block that the text can't break out of. */
function fence(text: string) {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}\n${text}\n${ticks}`;
}

const day = (ms: number | null) => (ms === null ? 'unknown' : new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

/** The issue's title and body: what the player wrote, then the facts the server holds. Pure for tests. */
export function appealIssue(facts: { account: Pick<Account, 'id' | 'name' | 'created' | 'state'>; standing: Standing; text: string; tallies: Tallies | null; lines: LogLine[]; build: string | null; now: number }) {
  const { account, standing, text, tallies, lines } = facts;
  const what = [standing.hidden && 'hidden', standing.junk && 'junk loot'].filter(Boolean).join(' + ');
  const name = account.name ?? '(no name)';
  const title = `[Appeal] ${name}: ${what}`.slice(0, 200);
  const body = [
    `**${name}** (\`${account.id}\`) appeals: **${what}**. Sent ${day(facts.now)}${facts.build ? `, build ${facts.build}` : ''}.`,
    '',
    '**What they wrote:**',
    fence(text),
    '',
    '**Standing:**',
    standing.hidden ? `- Hidden since ${day(standing.hiddenSince)}, shown to them as: ${standing.hiddenWhy}.` : null,
    standing.junk ? `- Junk loot since ${day(standing.junkSince)}.` : null,
    `- Account created ${day(account.created)}, state \`${account.state}\`.`,
    tallies
      ? `- Replays' tallies (all time): ${tallies.refused} refused, ${tallies.flags} flags, ${tallies.speed} speed stops, ${tallies.modified} modified, ${tallies.silent} silent ends, ${tallies.errors} errors (${tallies.total} lines).`
      : '- No replay flags on record.',
    '',
    `**The moderation log, latest ${lines.length}:**`,
    fence(lines.map((line) => `${day(line.at)}  ${line.actor}/${line.action}${line.mode ? ` ${line.mode}` : ''}${line.run ? ` ${line.run}` : ''}: ${line.reason}`).join('\n') || '(none)'),
    '',
    `Look closer: \`npm run online:mod -- look ${account.id} --env live\`. Undo: \`online-mod unhide-account\` / \`junk-loot --off\`, with a reason.`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
  return { title, body };
}

/** Linear: the D2 Survivors project of your Linear team, in Backlog, labelled Appeal. */
export const APPEAL_LINEAR = {
  url: 'https://api.linear.app/graphql',
  teamId: '00000000-0000-4000-8000-000000000001',
  projectId: '00000000-0000-4000-8000-000000000002',
  stateId: '00000000-0000-4000-8000-000000000003',
  labelId: '00000000-0000-4000-8000-000000000006',
};

const CREATE = `mutation AppealCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier } } }`;

/** Files the issue in Linear; its identifier (HOR-…), or null where Linear failed (logged, never its text or the key). */
export async function fileInLinear(key: string, title: string, description: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetcher(APPEAL_LINEAR.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: key },
      body: JSON.stringify({
        query: CREATE,
        variables: { input: { teamId: APPEAL_LINEAR.teamId, projectId: APPEAL_LINEAR.projectId, stateId: APPEAL_LINEAR.stateId, labelIds: [APPEAL_LINEAR.labelId], title, description } },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const json = (await response.json()) as { data?: { issueCreate?: { success: boolean; issue: { identifier: string } | null } }; errors?: unknown[] };
    const issue = json.data?.issueCreate?.issue;
    if (json.errors?.length || !json.data?.issueCreate?.success || !issue) throw new Error('GraphQL error');
    return issue.identifier;
  } catch (error) {
    console.warn(`[appeal] Linear refused: ${error instanceof Error ? error.message : 'failed'}`);
    return null;
  }
}

/**
 * An appeal sent (`POST /v1/me/appeal`): 403 `no_standing` from an account that is neither hidden nor junk loot,
 * 400 `bad_appeal` with no text, 429 `rate_limited` within a week of its last. Kept in D1, logged, and filed in Linear
 * where the server can. The player's answer: the standing, with its new appeal.
 */
export async function appeal(env: Env, account: Account, body: Record<string, unknown>, now: number, fetcher: typeof fetch = fetch): Promise<Standing> {
  const text = appealText(body.text);
  if (!text) throw new ApiError(400, 'bad_appeal', 'Write what you want us to know.');
  const build = typeof body.build === 'string' ? body.build.replace(/[^\w .+-]/g, '').slice(0, 40) || null : null;
  const standing = await standingOf(env, account, now);
  if (!standing.hidden && !standing.junk) throw new ApiError(403, 'no_standing', 'Your account is in good standing: there is nothing to appeal.');
  if (standing.nextAppeal !== null) {
    throw new ApiError(429, 'rate_limited', 'You sent an appeal this week. We read it.', { retryAfter: Math.ceil((standing.nextAppeal - now) / 1000) });
  }
  const [tallies, { results: lines }] = await Promise.all([
    env.DB.prepare('SELECT total, flags, refused, speed, modified, silent, errors FROM moderation_flags WHERE account = ?1').bind(account.id).first<Tallies>(),
    env.DB.prepare(`SELECT id, at, actor, action, mode, run, reason FROM moderation INDEXED BY moderation_account WHERE account = ?1 ORDER BY id DESC LIMIT ${APPEAL_LINES}`)
      .bind(account.id)
      .all<LogLine>(),
  ]);
  const issue = appealIssue({ account, standing, text, tallies, lines, build, now });
  // Written only where no appeal of the week is (one statement): two sent at once both passed the look above, and only
  // one is kept, the other refused as the week's second.
  const row = await env.DB.prepare(
    `INSERT INTO appeals (account, at, hidden, junk, text, facts) SELECT ?1, ?2, ?3, ?4, ?5, ?6
     WHERE NOT EXISTS (SELECT 1 FROM appeals WHERE account = ?1 AND at > ?7) RETURNING id`,
  )
    .bind(account.id, now, standing.hidden ? 1 : 0, standing.junk ? 1 : 0, text, issue.body, now - APPEAL_EVERY_MS)
    .first<{ id: number }>();
  if (!row) throw new ApiError(429, 'rate_limited', 'You sent an appeal this week. We read it.', { retryAfter: Math.ceil(APPEAL_EVERY_MS / 1000) });
  const id = row.id;
  await logged(env, now, { actor: 'player', action: 'appeal', account: account.id, reason: `appeal #${id}` });
  if (env.LINEAR_API_KEY) {
    const filed = await fileInLinear(env.LINEAR_API_KEY, issue.title, issue.body, fetcher);
    if (filed) await env.DB.prepare('UPDATE appeals SET issue = ?1, filed = ?2 WHERE id = ?3').bind(filed, now, id).run();
  }
  return { ...standing, appealed: now, nextAppeal: now + APPEAL_EVERY_MS };
}

/** The appeals for `online-mod appeals` (`GET /v1/admin/appeals`): the newest, or with `unfiled` those Linear doesn't have. */
export async function appealsList(env: Env, unfiled: boolean, limit: number) {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.account, a.name, a.state, p.at, p.hidden, p.junk, p.text, p.issue, p.facts FROM appeals p LEFT JOIN accounts a ON a.id = p.account
     ${unfiled ? 'WHERE p.issue IS NULL' : ''} ORDER BY p.id DESC LIMIT ?1`,
  )
    .bind(Math.max(1, Math.min(200, limit)))
    .all();
  return results;
}

/** An appeal filed by hand (`online-mod appeal-filed <id> <HOR-…>`): its issue noted, so `appeals --unfiled` drops it. */
export async function appealFiled(env: Env, id: unknown, issue: unknown, now: number) {
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) throw new ApiError(400, 'bad_appeal', 'id is an appeal number.');
  if (typeof issue !== 'string' || !/^[A-Z]{2,10}-\d{1,7}$/.test(issue)) throw new ApiError(400, 'bad_appeal', 'issue is a Linear identifier (HOR-123).');
  const done = await env.DB.prepare('UPDATE appeals SET issue = ?1, filed = ?2 WHERE id = ?3 RETURNING id').bind(issue, now, id).first();
  if (!done) throw new ApiError(404, 'no_appeal', 'No such appeal.');
  return { id, issue };
}
