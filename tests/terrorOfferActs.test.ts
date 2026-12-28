// HOR-3548: a player could climb on Act I alone. Nothing pins a tier to Act I: each roll of a tier's three
// offers (terror.ts rollOffers) is three of the five acts, every act in three rolls of five, whether a clear, a death or
// the tiers opening rolled them, and a replay's act is any of the five. The player picks one of the three, the design's
// choice (docs/design/2026-10-17-terror-tiers.md, Q1 B: "the player picks the risk"; C, picking the act, was turned
// down as "one act farmed forever"). So Act I is there to take in about 60% of tiers, and the waypoint, back from a
// tier, opens on the first tab with an offer: Act I's whenever it's one. Whether Act I clears faster is a balance
// question (HOR-872 made every act as hard at a tier), not a path that keeps it.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Save } from '../src/game/meta.ts';
import { beginReplay, beginTier, rollOffers, startRoll, tierCleared, tierLost, type TerrorRecord } from '../src/game/terror.ts';
import { ACTS } from '../src/game/acts/index.ts';

/** mulberry32, seeded. */
function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cls: ClassName = 'amazon';
function save(random: () => number): Save {
  const record: TerrorRecord = { open: 10, best: 9, cleared: 9, offers: rollOffers(10, random), waves: true };
  return { terror: { [cls]: record } } as unknown as Save;
}
const record = (s: Save) => s.terror![cls]!;
/** How often each act is among the offers (the farm counts as none), over `rolls`. */
function shares(rolls: { act: number; cow?: true }[][]) {
  const counts = ACTS.map(() => 0);
  for (const offers of rolls) for (const act of new Set(offers.filter((o) => !o.cow).map((o) => o.act))) counts[act]++;
  return counts.map((n) => n / rolls.length);
}
const ROLLS = 4000;

describe('no path keeps a tier in Act I (HOR-3548)', () => {
  test('a clear rolls three of the five acts, each act in about three rolls of five', () => {
    const random = seeded(1);
    const s = save(random);
    const rolls = Array.from({ length: ROLLS }, () => {
      record(s).playing = 0;
      tierCleared(s, cls, record(s).open - 1, random);
      if (record(s).open > 90) record(s).open = 10;
      return record(s).offers;
    });
    // Three different acts (one of them turned into the Moo Moo Farm in about a roll of four, its act then the farm's).
    for (const offers of rolls) {
      const acts = offers.filter((o) => !o.cow).map((o) => o.act);
      expect(new Set(acts).size).toBe(acts.length);
    }
    for (const share of shares(rolls)) expect(share).toBeGreaterThan(0.5);
    for (const share of shares(rolls)) expect(share).toBeLessThan(0.62);
  });

  test('so does a death, and an Act I offer taken and lost is no more likely to come back', () => {
    const random = seeded(2);
    const s = save(random);
    let after = 0;
    let deaths = 0;
    for (let i = 0; i < ROLLS; i++) {
      const offers = record(s).offers;
      const actI = offers.findIndex((o) => o.act === 0 && !o.cow);
      beginTier(s, cls, actI >= 0 ? actI : 0, random);
      tierLost(s, cls, random);
      if (record(s).open < 2) record(s).open = 10;
      if (actI >= 0) {
        deaths++;
        if (record(s).offers.some((o) => o.act === 0 && !o.cow)) after++;
      }
    }
    expect(after / deaths).toBeGreaterThan(0.5);
    expect(after / deaths).toBeLessThan(0.62);
  });

  test("a replay's act is any of the five", () => {
    const random = seeded(3);
    const s = save(random);
    const acts = ACTS.map(() => 0);
    for (let i = 0; i < ROLLS; i++) acts[beginReplay(s, cls, 5, random)!.act]++;
    for (const n of acts) expect(n / ROLLS).toBeGreaterThan(0.17);
  });

  // HOR-8278 (and its duplicate HOR-8280): a player got Act V in about half of 10 replays. Each replay's act
  // is one draw in five, Act V no likelier than the rest, offline from the page's generator and online from each run's
  // own seed (startRoll, HOR-7802: the first draw of a stream of the server's seed, never a stream carried on). Measured
  // 10,000 replays a path at tiers 1, 20, 21 and 49: Act V 18.9% to 20.5%. Five or more of ten is a 3% streak at 1 in 5.
  test.each([
    ['offline, one generator', (random: () => number) => () => random],
    ['online, each run its own seed', (random: () => number) => () => startRoll(Math.floor(random() * 2 ** 32))],
  ])("a replay's act is one in five, Act V too (HOR-8278): %s", (_, draws) => {
    const random = seeded(8278);
    const s = save(random);
    const next = draws(random);
    const acts = ACTS.map(() => 0);
    for (let i = 0; i < 10_000; i++) {
      acts[beginReplay(s, cls, 9, next())!.act]++;
      delete record(s).replay;
    }
    for (const n of acts) expect(n / 10_000).toBeGreaterThan(0.18);
    for (const n of acts) expect(n / 10_000).toBeLessThan(0.22);
  });
});
