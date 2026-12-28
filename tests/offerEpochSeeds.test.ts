import { describe, expect, test } from 'vitest';
import { judge, type ReplayVerdict, type RunClaims } from '../online/src/replayJob.ts';

function baseVerdict(over: Partial<ReplayVerdict> = {}): ReplayVerdict {
  return {
    v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 10, xp: 5,
    faults: [], essences: {}, goldDelta: 10, ticks: 300, seconds: 1, bootSeconds: 0, maxRssMB: 1, ...over,
  };
}
function claims(over: Partial<RunClaims> = {}): RunClaims {
  return { upTo: 1, items: [], gold: 10, xp: 5, died: null, tail: false, ...over };
}

describe('offer/epoch seed faults and forged deltas', () => {
  test('clean match passes with faults: []', () => {
    expect(judge(baseVerdict(), claims())).toEqual({ kind: 'proven', acts: [1], died: null });
  });
  test('seed fault codes are hard-rejected', () => {
    for (const fault of ['epoch_seed_mismatch', 'offer_seed_mismatch']) {
      const r = judge(baseVerdict({ faults: [fault] }), claims());
      expect(r.kind).toBe('refused');
      if (r.kind === 'refused') expect(r.why).toContain(fault);
    }
  });
  test('forged essence and gold claims are refused', () => {
    const essence = judge(baseVerdict({ essences: { terror: 1 } }), claims({ essences: { terror: 2 } }));
    expect(essence.kind).toBe('refused');
    if (essence.kind === 'refused') expect(essence.why).toContain('essence');
    const gold = judge(baseVerdict({ goldDelta: 5 }), claims({ gold: 9 }));
    expect(gold.kind).toBe('refused');
    if (gold.kind === 'refused') expect(gold.why).toContain('gold');
  });
});
