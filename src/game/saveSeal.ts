// The save's tamper seal (HOR-2866): an HMAC-SHA256 over the save's JSON, written as its last field, `seal`, by every
// save the game writes (meta.ts writeSave) and every save code it makes (saveCode). A save or code from version 11 on
// whose seal is missing or doesn't match its JSON was changed outside the game: it's marked edited
// (Save.leaderboard.edited), still plays, and its runs never reach the leaderboard. One from before version 11 has no
// seal: it gets the rule checks (saveCheck.ts) and is sealed as it's next written. The key is in the game's code, so
// the seal stops a save editor, not someone who reads the code. SHA-256 is the leaderboard module's own (sha256.ts),
// synchronous because the save is written synchronously (WebCrypto's is async only).
//
// Hardcore's save (HOR-3539, docs/design/2026-10-26-hardcore.md "1. The save") is sealed under a key of its own, picked
// by the `mode` its JSON says, which the seal covers: a Softcore save relabeled `mode: 'hc'`, or a Hardcore one with
// its label taken off, is read under the other key, and its seal no longer holds. Softcore's key and seal are as ever.

import { hmac, sha256 } from '../leaderboard/sha256.ts';

export { hmac, sha256 };

/** The first save version that carries the seal (meta.ts SAVE_VERSION 11). */
export const SEAL_VERSION = 11;

/** The HMAC's key. Not a secret: what it guards is a save edited by hand or by a save editor. */
const KEY = 'd2s/save-seal/1:Rakanishu-Bishibosh-Coldcrow-Griswold-Pindleskin';
/** Hardcore's (HOR-3539): a save whose JSON says `mode: 'hc'` is sealed and read under it. */
const HARDCORE_KEY = 'd2s/save-seal/hc/1:Blood-Raven-Treehead-Woodfist-Coldworm-Andariel';

/** The key a save's seal is made and read under: its mode's, by the `mode` its JSON says. */
const keyOf = (save: object) => ((save as { mode?: unknown } | null)?.mode === 'hc' ? HARDCORE_KEY : KEY);

/** The save's JSON without its seal, as the seal covers it: the object's own fields in order, `seal` left out. */
const body = (save: object) => JSON.stringify({ ...save, seal: undefined });

/** `save` as the game writes it: its JSON with the seal over it as its last field. */
export function sealedJson(save: object): string {
  const text = body(save);
  const seal = hmac(keyOf(save), text);
  return text === '{}' ? `{"seal":"${seal}"}` : `${text.slice(0, -1)},"seal":"${seal}"}`;
}

/**
 * A save as read (its JSON parsed): `sealed` when its seal is its JSON's under its mode's key, `none` without one,
 * `broken` otherwise.
 */
export function sealState(raw: Record<string, unknown>): 'sealed' | 'none' | 'broken' {
  if (raw.seal === undefined) return 'none';
  return typeof raw.seal === 'string' && raw.seal === hmac(keyOf(raw), body(raw)) ? 'sealed' : 'broken';
}

/**
 * Whether a save as read was changed outside the game: from SEAL_VERSION on, its seal missing or not its JSON's;
 * before it, a seal that's there and wrong. A save from before the seal gets the rule checks instead.
 */
export function sealBroken(raw: Record<string, unknown>) {
  const state = sealState(raw);
  return typeof raw.version === 'number' && raw.version >= SEAL_VERSION ? state !== 'sealed' : state === 'broken';
}
