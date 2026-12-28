// A run start's integrity note (the desktop app's own check of its app.asar, and what an outside script replaced in the
// page: src/game/diagnostics.ts integrityNote), kept as a signal for a moderator to read. Nothing on the server refuses,
// flags, hides or changes a run or an account by a patched app.asar or a page script; an old client sends none, and a
// note that isn't one is read as none. Kept with the run's row (runs.integrity) and, where it says something (a patched
// app.asar, another app, or a page script), in the run's facts as it ends (run_facts.integrity, migration 0032), which
// `online-mod integrity` lists.
//
// The one word acted on (HOR-9107; the owner, 4 Dec: "i dont want to spend resources replaying runs from another app"):
// `foreign`, a run started in another app's copy of the game (a copy that runs our patched code from a
// folder on stock Electron: desktop/asarIntegrity.ts appCheck). Its account is marked (account.ts `markForeign`) and
// replayed no more, as a hidden account isn't (replays.ts `shut`), its app leased nothing (playerReplays.ts
// `stopForeignApp`). Since HOR-9404 its play is refused too (costGuard.ts `copiesRefused`). A run whose act header names a
// phone's page is marked the same way (`phoneCopy`, HOR-9404).
import { platformOf } from './engines.ts';

/** What a note may say of the app's app.asar: its own, rewritten, not known (the website, a check not done), or another app's. */
export const ASAR_WORDS = ['ok', 'patched', 'unknown', 'foreign'] as const;
export type AsarWord = (typeof ASAR_WORDS)[number];

/** A note as it's kept: the app.asar's word, and the page's outside scripts by short name (`d2_zh:V68`, `drawImage`). */
export interface IntegrityNote {
  asar: AsarWord;
  page: string[];
}

/** The most names a note keeps of the page's, and each one's longest. */
export const PAGE_NAMES_MOST = 12;
export const PAGE_NAME_LONGEST = 40;
const NAME = /^[A-Za-z0-9_.:-]+$/;

/**
 * A run start's `integrity` field as kept, or null for none: anything not an object is none; an asar word not known is
 * `unknown`; the page's names kept only as short plain names, the first PAGE_NAMES_MOST, each cut at PAGE_NAME_LONGEST.
 * Never throws: a note never refuses a run.
 */
export function readIntegrity(raw: unknown): IntegrityNote | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { asar, page } = raw as { asar?: unknown; page?: unknown };
  const word: AsarWord = (ASAR_WORDS as readonly unknown[]).includes(asar) ? (asar as AsarWord) : 'unknown';
  const names: string[] = [];
  if (Array.isArray(page)) {
    for (const name of page.slice(0, 64)) {
      if (names.length >= PAGE_NAMES_MOST) break;
      if (typeof name !== 'string') continue;
      const cut = name.slice(0, PAGE_NAME_LONGEST);
      if (cut && NAME.test(cut) && !names.includes(cut)) names.push(cut);
    }
  }
  return { asar: word, page: names };
}

/** A note as the runs row keeps it (JSON), or null for none. */
export const integrityText = (raw: unknown) => {
  const note = readIntegrity(raw);
  return note ? JSON.stringify(note) : null;
};

/** Whether a kept note says anything for a moderator: a patched app.asar, another app, or a page script. */
export function noteworthy(text: string | null | undefined): boolean {
  if (!text) return false;
  try {
    const note = JSON.parse(text) as Partial<IntegrityNote>;
    return note.asar === 'patched' || note.asar === 'foreign' || (Array.isArray(note.page) && note.page.length > 0);
  } catch {
    return false;
  }
}

/** Whether a run start's `integrity` field says another app's copy of the game (HOR-9107): its account replayed no more. */
export const foreignApp = (raw: unknown) => readIntegrity(raw)?.asar === 'foreign';

/** The families a phone's page names (engines.ts `platformOf`): `webkit/ios`, `blink/android`... */
const PHONE = /^[a-z]+\/(?:ios|android)$/;

/**
 * The phone's family a batch's log names in its act header (HOR-9404; the owner, 22 Dec: "yes, add phones to the clone
 * check"), or null for none. We ship the desktop app alone, on Windows, Mac and Linux, and the website's game is closed
 * (HOR-8360), so an online run on a phone's page is another app's copy of the game, or a client posing as a phone. The
 * page's own word (src/game/online/platform.ts), so a copy can say otherwise. If we ever serve a phone again, this goes
 * first. Only a log that could name one is parsed, as every batch asks.
 *
 * `ourMac` (`ourMacApp`): the call is our own Mac app's. Builds up to 20261219.1 would name a Mac with a touch screen
 * `webkit/ios`, so an iOS page from one is never marked.
 */
export function phoneCopy(log: unknown, ourMac = false): string | null {
  if (typeof log !== 'string' || !/\/(?:ios|android)"/.test(log)) return null;
  const family = platformOf(log);
  if (!family || !PHONE.test(family) || (ourMac && family.endsWith('/ios'))) return null;
  return family;
}

/** Whether a call is our own desktop app's on a Mac, by its User-Agent (`agentApart`'s reading), for `phoneCopy`. */
export const ourMacApp = (agent: string | null | undefined, origin: string | null | undefined) =>
  !!agent && !origin && /\bMacintosh\b/.test(agent.slice(0, AGENT_LONGEST)) && /\bElectron\//.test(agent.slice(0, AGENT_LONGEST)) && agentApart(agent, origin) === null;

/** Whether a call is our own desktop app's, or the beta's, by its User-Agent: a marked account still plays from it (HOR-9404). */
export const officialApp = (agent: string | null | undefined, origin: string | null | undefined) =>
  !!agent && !origin && /\bElectron\//.test(agent.slice(0, AGENT_LONGEST)) && agentApart(agent, origin) === null;

/** The moderation log's action for another app's copy of the game (HOR-9107): `online-mod flagged` lists it. */
export const FOREIGN_ACTION = 'foreign-app';

/**
 * The Electron majors our desktop app runs on (HOR-9112): the root package.json's `electron`, which
 * online/test/foreignAgent.test.ts holds this to. Raise it in the commit that raises Electron, and deploy the Worker
 * before the release that carries it: an app on a major not here reads as another app's.
 */
export const OUR_ELECTRON_MAJORS: readonly number[] = [44];

/** Our app's name in Electron's User-Agent: its product name without its spaces (desktop/identity.ts: the app, the beta). */
export const OUR_AGENT_NAMES: readonly string[] = ['D2Survivors', 'D2SurvivorsBeta'];

/** The most of a User-Agent read. */
const AGENT_LONGEST = 512;

/** A sender's own text as a log line keeps it: plain characters alone, cut short (never a quote, escape or tag). */
const plain = (text: string, most: number) => text.replace(/[^A-Za-z0-9._/-]/g, '').slice(0, most);

/**
 * What sets a call apart as another app's copy of the game by its User-Agent (HOR-9112; the owner, 4 Dec: "build the
 * silent UA mark"), or null for nothing. Our desktop app makes its online calls from its main process (desktop/online.ts
 * `calls.fetch`): Electron's User-Agent, `... (KHTML, like Gecko) D2Survivors/<version> Chrome/<v> Electron/44.7.1 ...`,
 * and no Origin. A copy runs our code on a stock Electron under its own name. So only a call with no Origin whose
 * User-Agent names Electron is read: a browser's page (the website, even in an Electron browser) sends an Origin with
 * every POST and is never read. Apart where its Electron major isn't ours (`OUR_ELECTRON_MAJORS`) or its app's name isn't
 * (`OUR_AGENT_NAMES`). The text is the sender's to write: it's only matched, by bounded patterns on its first 512
 * characters, and what's said of it is plain characters cut short (`plain`), bound as a value wherever it's written.
 */
export function agentApart(agent: string | null | undefined, origin: string | null | undefined): string | null {
  if (!agent || origin) return null;
  const text = agent.slice(0, AGENT_LONGEST);
  // Electron's own token is the last: an app named Electron (stock Electron's own name) says `Electron/<its version>` first.
  const electron = [...text.matchAll(/\bElectron\/(\d{1,4})((?:\.\d{1,6}){0,3})/g)].pop();
  if (!electron) return null;
  const name = /\(KHTML, like Gecko\) (\S{1,64})\/\S{0,40} Chrome\//.exec(text)?.[1] ?? null;
  const apart = [
    OUR_ELECTRON_MAJORS.includes(Number(electron[1])) ? null : `Electron/${plain(electron[1] + electron[2], 24)}`,
    name !== null && OUR_AGENT_NAMES.includes(name) ? null : `app ${(name && plain(name, 40)) || 'unnamed'}`,
  ].filter((part): part is string => part !== null);
  return apart.length ? apart.join(', ') : null;
}

/**
 * Another app's copy of the game seen (HOR-9107): its account's app leased nothing more (`player_replayers.stopped`,
 * as playerReplays.ts stops an app that called a canary proven) and a line in the moderation log a moderator lists
 * (`flagged`), with the mode and run where a run start said it (null where a lease ask did). Nothing tells its player.
 * `once`: nothing where its app is stopped already (a lease ask, which another app's makes every hour).
 */
export async function stopForeignApp(env: { DB: D1Database }, account: string, mode: string | null, run: string | null, why: string, now: number, once = false) {
  if (once && (await env.DB.prepare('SELECT stopped FROM player_replayers WHERE account = ?1').bind(account).first<{ stopped: number | null }>())?.stopped) return;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO player_replayers (account, stopped, why) VALUES (?1, ?2, ?3) ON CONFLICT (account) DO UPDATE SET stopped = COALESCE(player_replayers.stopped, excluded.stopped), why = COALESCE(player_replayers.why, excluded.why)').bind(account, now, why),
    env.DB.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, 'replays', ?2, ?3, ?4, ?5, ?6)").bind(now, FOREIGN_ACTION, account, mode, run, why.slice(0, 500)),
  ]);
}
