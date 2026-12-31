// A run start's integrity note (what an outside script replaced in the page: src/game/diagnostics.ts integrityNote),
// kept as a signal for a moderator to read. Nothing on the server refuses, flags, hides or changes a run or an account
// by a page script; an old client sends none, and a note that isn't one is read as none. Kept with the run's row
// (runs.integrity) and, where it says something (another app or a page script), in the run's facts as it ends
// (run_facts.integrity, migration 0032), which `online-mod integrity` lists.
//
// The one word acted on (HOR-9107): `foreign`, a run started in another app's copy of the game (an old client's note
// saying so). Its account is marked (account.ts `markForeign`) and replayed no more, as a hidden account isn't
// (replays.ts `shut`), its app leased nothing (playerReplays.ts `stopForeignApp`). Since HOR-9404 its play is refused
// too (costGuard.ts `copiesRefused`). A run whose act header names a phone's page is marked the same way (`phoneCopy`,
// HOR-9404).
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
 * check"), or null for none. We ship no phone version, so an online run on a phone's page is another app's copy of the
 * game, or a client posing as a phone. The page's own word (src/game/online/platform.ts), so a copy can say otherwise.
 * If we ever serve a phone again, this goes first. Only a log that could name one is parsed, as every batch asks.
 */
export function phoneCopy(log: unknown): string | null {
  if (typeof log !== 'string' || !/\/(?:ios|android)"/.test(log)) return null;
  const family = platformOf(log);
  if (!family || !PHONE.test(family)) return null;
  return family;
}

/** The moderation log's action for another app's copy of the game (HOR-9107): `online-mod flagged` lists it. */
export const FOREIGN_ACTION = 'foreign-app';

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
