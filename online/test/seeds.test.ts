// The seeds an online save's actions get (HOR-7088; HOR-7772's red team, 12 Nov): a keyed permutation of the 32-bit
// numbers, so never the same seed twice for one save (its items' ids hold the seed), whose rounds are HMAC-SHA256 under
// the object's own key, so the seeds the game is handed tell nothing of the next one.
import { describe, expect, it } from 'vitest';
import { newSeedKey, ROUNDS, seedFor } from '../src/seeds.ts';
import { hmac } from '../../src/leaderboard/sha256.ts';

/** The construction, written out: a Feistel network over two 16-bit halves, each round HMAC-SHA256's first 16 bits. */
function reference(key: readonly number[], n: number): number {
  const text = key.map((w) => (w >>> 0).toString(16).padStart(8, '0')).join('');
  let left = (n >>> 16) & 0xffff;
  let right = n & 0xffff;
  for (let round = 0; round < ROUNDS; round++) {
    const next = left ^ parseInt(hmac(text, `${round}:${right}`).slice(0, 4), 16);
    left = right;
    right = next;
  }
  return ((left << 16) | right) >>> 0;
}

describe('the seeds (HOR-7772)', () => {
  it('are a Feistel permutation whose rounds are HMAC-SHA256 under the object’s key', () => {
    const key = newSeedKey();
    expect(key.length).toBeGreaterThanOrEqual(8);
    for (const n of [0, 1, 2, 65_535, 65_536, 1_000_000, 0xffffffff]) expect(seedFor(key, n)).toBe(reference(key, n));
    expect(ROUNDS).toBeGreaterThanOrEqual(8);
  });

  it('never give one save the same seed twice, differ by key, and read an older four-word key', () => {
    const key = newSeedKey();
    const seen = new Set<number>();
    for (let n = 0; n < 20_000; n++) seen.add(seedFor(key, n));
    expect(seen.size).toBe(20_000);
    const other = newSeedKey();
    expect([0, 1, 2, 3].map((n) => seedFor(other, n))).not.toEqual([0, 1, 2, 3].map((n) => seedFor(key, n)));
    const old = [1, 2, 3, 4];
    expect(seedFor(old, 7)).toBe(reference(old, 7));
    expect(() => seedFor(key, -1)).toThrow();
  });
});
