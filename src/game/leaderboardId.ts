// The save's leaderboard identity (HOR-2716, docs/design/2026-10-24-leaderboards.md#identity-and-privacy): an anonymous
// id made the first time a run is sent, the player's name if she set one, whether she turned sending off, and whether
// the save came in by SAVES → Import. A save code carries it, so a save moved to another device keeps its rows. No
// account, nothing personal: the server keeps only the id's hash.
import { cleanName } from '../leaderboard/name.ts';

export interface LeaderboardIdentity {
  /** 16 random bytes, base64url (22 characters); unset until the first run is sent. */
  id?: string;
  /** Set in the board's panel, D2's rule for a name (leaderboard/name.ts). */
  name?: string;
  /** SEND MY RUNS turned off. */
  off?: true;
  /** The save came in by SAVES → Import: a note on its runs, not a flag. */
  imported?: true;
  /**
   * The save was changed outside the game (HOR-2866): its seal broken (saveSeal.ts), or what no play gives in one from
   * before the seal or an import (saveCheck.ts). For good: its runs aren't sent, and the leaderboard refuses them.
   */
  edited?: true;
  /** An edited save checked once more as it loaded (HOR-2879, meta.ts loadSave): set so it happens once. */
  rechecked?: true;
}

const ID = /^[A-Za-z0-9_-]{22}$/;

/** A run id (a Terror tier run's, its online win's record): 16 random bytes, base64url, as `newPlayerId`. */
export const newRunId = () => newPlayerId();

/** A new anonymous id: 16 random bytes, base64url. */
export function newPlayerId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The identity as a save (or a save code) may hold it: what makes sense of it, or null for nothing. */
export function readLeaderboardIdentity(raw: unknown): LeaderboardIdentity | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { id, name, off, imported, edited, rechecked } = raw as Record<string, unknown>;
  const out: LeaderboardIdentity = {};
  if (typeof id === 'string' && ID.test(id)) out.id = id;
  const clean = cleanName(name);
  if (clean) out.name = clean;
  if (off === true) out.off = true;
  if (imported === true) out.imported = true;
  if (edited === true) out.edited = true;
  if (rechecked === true) out.rechecked = true;
  return Object.keys(out).length ? out : null;
}
