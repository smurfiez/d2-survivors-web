// The seeds the server gives an online save's actions (HOR-7088; docs/reference/online.md, "Seeds and item ids"). Each account
// object counts its actions and turns the count into a seed through a keyed permutation of the 32-bit numbers: a
// Feistel network over its two 16-bit halves whose every round is HMAC-SHA256 under a secret the object made for itself
// (HOR-7772's red team, 12 Nov: the rounds were a few multiplies under 32-bit round keys, and the game is handed every
// seed it plays with, so the next one was worth working out). A permutation never gives two counts the same seed, so no
// two actions of one save share a seed, and so no two of its items share an id (src/game/saveActions.ts onlineId): a
// bare HMAC cut to 32 bits would, now and then. Eight rounds of a keyed PRF, past Luby-Rackoff's four. The key never
// leaves the object, so the game can't tell the next seed ahead and try a gamble before it's made. Replays roll with the
// seeds each action was given, as the object kept them (run_actions), never with this again.
import { hmac } from '../../src/leaderboard/sha256.ts';

/** Rounds of the Feistel network, each HMAC-SHA256. */
export const ROUNDS = 8;

/** A new key: eight random 32-bit words, 256 bits. An object made before keeps its four. */
export function newSeedKey(): number[] {
  return [...crypto.getRandomValues(new Uint32Array(8))];
}

/** The key as the rounds' HMAC takes it: its words in hex. */
const keyText = (key: readonly number[]) => key.map((w) => (w >>> 0).toString(16).padStart(8, '0')).join('');

/** The seed of action number `n` (0 up) of the save whose key is `key`: a uint32, never the same for two `n`. */
export function seedFor(key: readonly number[], n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error(`no seed for action ${n}`);
  const text = keyText(key);
  let left = (n >>> 16) & 0xffff;
  let right = n & 0xffff;
  for (let round = 0; round < ROUNDS; round++) {
    const next = left ^ parseInt(hmac(text, `${round}:${right}`).slice(0, 4), 16);
    left = right;
    right = next;
  }
  return ((left << 16) | right) >>> 0;
}
