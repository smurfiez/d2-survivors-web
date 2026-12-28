// The box and the owner's PC set against each other (HOR-8299, tools/replay/compare.ts): two verdicts of one job are
// the same where everything the replay saw is, whatever their timings, memory or where the Worker says they ran.
import { describe, expect, it } from 'vitest';

// compare.ts's types reach the Worker's (online/src), which this project's tsc doesn't build: loaded as replayBench.test.ts loads bench.ts.
type Verdict = Record<string, unknown>;
const { verdictsDiffer } = (await import('../tools/replay/compare.ts' as string)) as { verdictsDiffer: (a: Verdict, b: Verdict) => string[] };

const verdict = (extra: Verdict = {}): Verdict => ({ v: 1, id: 'a:softcore:r1:3.cmpx', parted: null, agreed: [1, 2, 3], died: null, items: { h1: 1 }, gold: 120, xp: 4000, ticks: 9000, seconds: 40, bootSeconds: 0.4, maxRssMB: 700, ...extra });

describe("the box's verdict against the PC's", () => {
  it('the same where only timings, memory and the Worker’s notes differ', () => {
    expect(verdictsDiffer(verdict(), verdict({ seconds: 95, bootSeconds: 2, maxRssMB: 1200, cpuSeconds: 80, place: 'pc', passed: ['url full'] }))).toEqual([]);
  });

  it('names every field the replay saw differently: a parting, an act, items, gold, experience, ticks', () => {
    expect(verdictsDiffer(verdict(), verdict({ parted: { act: 2, tick: 900, why: "the world's checksum differs" }, agreed: [1] }))).toEqual(['agreed', 'parted']);
    expect(verdictsDiffer(verdict(), verdict({ items: { h2: 1 }, gold: 121, xp: 4001, ticks: 9001 }))).toEqual(['gold', 'items', 'ticks', 'xp']);
    expect(verdictsDiffer(verdict(), verdict({ error: 'the replay took too long' }))).toEqual(['error']);
  });
});
