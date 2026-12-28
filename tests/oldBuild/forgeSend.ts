// AN OLD BUILD'S CLIENT, kept for the old leaderboard service's tests (HOR-7529): the game's forgeSend.ts as builds
// before HOR-7493 ran it (offline's Forge tries are save actions on the device since). It goes with the service's tests
// when the service retires (HOR-7092's release day).
//
// A try at Charsi's Forge from the game (HOR-6256, docs/reference/leaderboard.md#charsis-forge): the item packed as
// rolled with its Forge state, posted to the leaderboard service, which rolls it (server/leaderboardForge.ts). The
// answer's state goes on the item; the game never rolls a try itself, so a save put back undoes nothing. With no answer
// nothing changes and nothing is spent.
import { readForge, type ForgeAct, type ForgeState, type HellforgeOutcome } from '../../src/leaderboard/forge.ts';
import { packItem } from '../../src/leaderboard/pack.ts';
import type { Item } from '../../src/game/items.ts';
import { lbRequest, playerId } from './leaderboardSend.ts';
import type { Save } from '../../src/game/meta.ts';

/** What the service answered a try. */
export type ForgeReply =
  /** Rolled: what it did (a temper `took` its line or `missed`, a clean, an upgrade, the Hellforge's fate) and the item's new state. */
  | {
      kind: 'done';
      outcome: 'took' | 'missed' | 'cleaned' | 'upgraded' | HellforgeOutcome;
      line?: string;
      forge: ForgeState;
      /** Its answer lost, found by a look: the try was made, what it did unknown but the state it left. */
      lost?: true;
    }
  /** The item's state wasn't the service's latest (a save put back): the service's, which goes on the item. */
  | { kind: 'stale'; forge: ForgeState }
  /** The Forge doesn't take it (nothing to clean, too few tempers for the Hellforge...), or the service didn't know the item: nothing spent. */
  | { kind: 'refused'; why: string }
  /** No answer, the service down or busy: nothing changed, nothing spent. */
  | { kind: 'offline' };

/** The service's answer read, or offline for anything it can't be. */
export function readForgeReply(status: number | null, body: string | null): ForgeReply {
  if (status === null || status >= 500 || status === 429 || !body) return { kind: 'offline' };
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return { kind: 'offline' };
  }
  const forge = readForge(json.forge);
  if (status === 200 && json.ok === true && forge && typeof json.outcome === 'string') {
    const outcome = json.outcome as Extract<ForgeReply, { kind: 'done' }>['outcome'];
    return { kind: 'done', outcome, ...(typeof json.line === 'string' && { line: json.line }), forge };
  }
  if (status === 409 && json.error === 'stale' && forge) return { kind: 'stale', forge };
  return { kind: 'refused', why: typeof json.why === 'string' ? json.why : typeof json.error === 'string' ? json.error : 'refused' };
}

/** Sends a try of `act` on `item` for the save (Hardcore's apart), and reads the answer. */
export async function sendForge(save: Save, hc: boolean, item: Item, act: ForgeAct): Promise<ForgeReply> {
  const packed = packItem(item);
  if (!packed) return { kind: 'refused', why: 'item' };
  // Version 2 (HOR-6667): this game reads a Forge state's `hf` (server/leaderboardForge.ts FORGE_CALL).
  const body = JSON.stringify({ v: 2, player: playerId(save), hc, act, item: packed });
  const answer = await lbRequest('POST', '/forge', body);
  return readForgeReply(answer.status, answer.body);
}

/**
 * The service's record of `item` (HOR-6256), no try made: what the game syncs a tempered worn item to as the camp opens,
 * so a save put back runs in its items as the service last left them. `unknown` for an item it has no record of, null
 * with no answer.
 */
export async function lookForge(save: Save, hc: boolean, item: Item): Promise<ForgeState | 'unknown' | null> {
  const look = await lookForgeOwed(save, hc, item);
  return look === null || look === 'unknown' ? look : look.forge;
}

/** The most essences an answer may say are owed back for one item (HOR-6743): far past any item's tries. */
const MOST_OWED = 100_000;

/** The essences an answer says are owed back (a magic item's reset, HOR-6743), 0 for none or a malformed count. */
const owedOf = (json: Record<string, unknown>) => (Number.isInteger(json.owed) && (json.owed as number) > 0 && (json.owed as number) <= MOST_OWED ? (json.owed as number) : 0);

/**
 * lookForge with the essences the service owes back for the item (HOR-6743: a magic item's tempers reset, what they
 * cost given back), which ride on its look until the game claims them (claimForge).
 */
export async function lookForgeOwed(save: Save, hc: boolean, item: Item): Promise<{ forge: ForgeState; owed: number } | 'unknown' | null> {
  const packed = packItem(item);
  if (!packed) return null;
  const answer = await lbRequest('POST', '/forge', JSON.stringify({ v: 2, player: playerId(save), hc, act: 'look', item: packed }));
  // No record: the service never rolled a try on it.
  if (answer.status === 404) return 'unknown';
  if (answer.status !== 200 || !answer.body) return null;
  try {
    const json = JSON.parse(answer.body) as Record<string, unknown>;
    const forge = json.ok === true && json.outcome === 'look' ? readForge(json.forge) : null;
    return forge ? { forge, owed: owedOf(json) } : null;
  } catch {
    return null;
  }
}

/**
 * Claims the essences the service owes back for `item` (HOR-6743), naming its head and the claim's id `claim` (the
 * game's own, kept on the item till the answer comes): how many the service gave this claim, the same again for the
 * same claim, 0 for one that came too late; null with no answer, to send the same claim again.
 */
export async function claimForge(save: Save, hc: boolean, item: Item, claim: string): Promise<number | null> {
  const packed = packItem(item);
  if (!packed) return null;
  const answer = await lbRequest('POST', '/forge', JSON.stringify({ v: 2, player: playerId(save), hc, act: 'claim', item: packed, claim }));
  // No record any more (a restore lost it), or the item's head isn't the service's: nothing to claim.
  if (answer.status === 404 || answer.status === 409) return 0;
  if (answer.status !== 200 || !answer.body) return null;
  try {
    const json = JSON.parse(answer.body) as Record<string, unknown>;
    return json.ok === true && json.outcome === 'claimed' ? owedOf(json) : null;
  } catch {
    return null;
  }
}

/** A claim's id (HOR-6743): 16 random hex digits. */
export function claimId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Two Forge states alike: the same tempers by line, upgrade and head. */
export const sameForge = (a: ForgeState | undefined, b: ForgeState | undefined) => comparedForge(a) === comparedForge(b);

/**
 * A Forge state as the game compares it: tempers by line, upgrade, the Hellforge used (HOR-6667: an item that used it
 * while its game was 20261105.1, which never held the mark, takes it at the next sync, its head unchanged) and the head.
 */
const comparedForge = (f: ForgeState | undefined) => JSON.stringify([Object.entries(f?.t ?? {}).sort(), f?.up ?? null, f?.hf ?? null, f?.h ?? null]);

/** `item` with the service's state on it (forge.ts, where the online Forge's save action takes it too). */
export { takeForge } from '../../src/game/forge.ts';
