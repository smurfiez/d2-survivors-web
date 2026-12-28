// Tyrael's wings and the golden glow carried over (HOR-7088; the design, section 10). At an account's first sign-in
// the game reads the device's offline saves, Softcore's and Hardcore's, and sends what each earned: the wings (all ten
// Worldstone Shards, granted by Tyrael), the classes whose hero wears the restart's glow, whether the game marks the
// save edited, and the save's identity (`Save.born` and its heroes' ids). Both are looks only, so this is the one place
// the server takes the game's word, with three rules:
// - only from a clean save: one the game marks edited grants nothing;
// - once an account: the first claim that grants anything is the account's one (accounts.claimed);
// - one account a save: a save's identity, once claimed, grants no other account (claims), so a save's code passed
//   around grants one player, not everyone.
// What a save earned goes to that mode's account object (account.ts grant), into its save.

import { askAccount } from './account.ts';
import type { Account } from './accounts.ts';
import { sha256Hex } from './crypto.ts';
import { MODES, type Env, type Mode } from './env.ts';
import { ApiError, json } from './http.ts';
import { rules, type Grant } from './rules.ts';

/** What the game sends of one offline save. */
export interface SaveClaim {
  mode: Mode;
  /** Save.born: when the save was made, in seconds; 0 for a save from before births were kept. */
  born: number;
  /** Its heroes' ids (Save.climbs' `hero`), any order. */
  heroes: string[];
  wings: boolean;
  glow: string[];
  /** The game marks it edited: its seal broken, a rule check failed, a hero unranked as edited. */
  edited: boolean;
}

/** Why a save granted nothing. */
export type Unclaimed = 'edited' | 'nothing' | 'unknown' | 'taken';

const HERO_ID = /^[A-Za-z0-9_-]{1,40}$/;

/** A claim's saves read strictly: one a mode at most, every field of its type. */
export function readClaims(body: Record<string, unknown>): SaveClaim[] {
  const bad = () => new ApiError(400, 'bad_claim', "That isn't a claim the game sends.");
  if (!Array.isArray(body.saves) || body.saves.length > MODES.length) throw bad();
  const seen = new Set<Mode>();
  return body.saves.map((raw: unknown) => {
    const save = raw as Record<string, unknown>;
    if (!save || typeof save !== 'object' || !MODES.includes(save.mode as Mode) || seen.has(save.mode as Mode)) throw bad();
    seen.add(save.mode as Mode);
    const heroes = save.heroes;
    const glow = save.glow;
    if (!Number.isInteger(save.born) || (save.born as number) < 0 || typeof save.wings !== 'boolean' || typeof save.edited !== 'boolean') throw bad();
    if (!Array.isArray(heroes) || heroes.length > 64 || !heroes.every((id) => typeof id === 'string' && HERO_ID.test(id))) throw bad();
    if (!Array.isArray(glow) || !glow.every((cls) => typeof cls === 'string' && rules().classes.includes(cls))) throw bad();
    return { mode: save.mode as Mode, born: save.born as number, heroes: [...new Set(heroes as string[])].sort(), wings: save.wings, glow: [...new Set(glow as string[])].sort(), edited: save.edited };
  });
}

/** The hash a save is known by: its mode, birth and heroes' ids; null where it has neither birth nor hero. */
export async function saveIdentity(save: Pick<SaveClaim, 'mode' | 'born' | 'heroes'>): Promise<string | null> {
  if (!save.born && !save.heroes.length) return null;
  return sha256Hex(`save:${save.mode}:${save.born}:${save.heroes.join(',')}`);
}

/** POST /v1/claim `{ saves }`: what each save earned, granted per the rules above. */
export async function claim(env: Env, account: Account, body: Record<string, unknown>, now: number): Promise<Response> {
  const saves = readClaims(body);
  if (account.claimed) throw new ApiError(409, 'claimed', 'This account has had its wings and glow carried over already.');
  const refused: { mode: Mode; why: Unclaimed }[] = [];
  const grantable: { save: SaveClaim; identity: string }[] = [];
  for (const save of saves) {
    const identity = await saveIdentity(save);
    if (save.edited) refused.push({ mode: save.mode, why: 'edited' });
    else if (!save.wings && !save.glow.length) refused.push({ mode: save.mode, why: 'nothing' });
    else if (!identity) refused.push({ mode: save.mode, why: 'unknown' });
    else grantable.push({ save, identity });
  }
  // A save another account has claimed grants nothing here.
  const ours: typeof grantable = [];
  for (const entry of grantable) {
    const owner = await env.DB.prepare('SELECT account FROM claims WHERE save = ?1').bind(entry.identity).first<{ account: string }>();
    if (owner && owner.account !== account.id) refused.push({ mode: entry.save.mode, why: 'taken' });
    else ours.push(entry);
  }
  if (!ours.length) return json(200, { granted: [], refused });

  // The account's one claim, taken at once: of two claims at once, one goes on.
  const took = await env.DB.prepare('UPDATE accounts SET claimed = ?1 WHERE id = ?2 AND claimed IS NULL').bind(now, account.id).run();
  if (!took.meta.changes) throw new ApiError(409, 'claimed', 'This account has had its wings and glow carried over already.');
  const granted: ({ mode: Mode } & Grant)[] = [];
  try {
    for (const { save, identity } of ours) {
      await env.DB.prepare('INSERT INTO claims (save, account, mode, claimed) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (save) DO NOTHING').bind(identity, account.id, save.mode, now).run();
      const owner = await env.DB.prepare('SELECT account FROM claims WHERE save = ?1').bind(identity).first<{ account: string }>();
      if (owner?.account !== account.id) {
        refused.push({ mode: save.mode, why: 'taken' });
        continue;
      }
      const grant: Grant = { wings: save.wings, glow: save.glow };
      const answer = await askAccount(env, { op: 'grant', grant, mode: save.mode, account: { id: account.id, created: account.created }, now });
      // A run open in that mode (HOR-7725): the claim waits for its end, given back below and sent again by the camp.
      if (answer.status === 409) throw new ApiError(409, 'run_open', 'A run is under way on this account: the carry-over waits for its end.');
      if (!answer.ok) throw new Error(`account object ${save.mode} answered ${answer.status} to a grant`);
      granted.push({ mode: save.mode, ...grant });
    }
  } catch (error) {
    // Nothing kept of a claim cut short, so it can be sent again: its saves and the account's one claim given back.
    await env.DB.batch([
      env.DB.prepare('DELETE FROM claims WHERE account = ?1 AND claimed = ?2').bind(account.id, now),
      env.DB.prepare('UPDATE accounts SET claimed = NULL WHERE id = ?1').bind(account.id),
    ]);
    throw error;
  }
  if (!granted.length) await env.DB.prepare('UPDATE accounts SET claimed = NULL WHERE id = ?1').bind(account.id).run();
  return json(200, { granted, refused });
}
