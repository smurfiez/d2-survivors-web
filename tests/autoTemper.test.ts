import { describe, expect, test } from 'vitest';
import {
  canRepeatAutoTemper, estimateAutoTemper, nextAutoTemperStep, repeatAutoTemperLabel,
  type AutoTemperConfig, type LastAutoTemper,
} from '../src/game/autoTemper.ts';
import { CLEAN_COST, heldTempers, TEMPER_COST, temperCap, temperChance, UNDO_COST, type ForgeState, type TemperLine } from '../src/leaderboard/forge.ts';

const line = (key: string, extra: Partial<TemperLine> = {}): TemperLine => ({ key, kind: 'amount', at: [Number(key.slice(1))], ...extra });
const cfgOf = (over: Partial<AutoTemperConfig> = {}): AutoTemperConfig => ({
  targets: ['s0'], budget: 25, autoUndo: true, autoClean: false, stopAtCap: false, ...over,
});

function step(state: Partial<Parameters<typeof nextAutoTemperStep>[0]>, cfg: Partial<AutoTemperConfig> = {}) {
  return nextAutoTemperStep({
    lines: [line('s0'), line('s1')], cap: 4, forge: undefined, essences: 10, budgetLeft: 10, goalGood: 1, justLandedOffTarget: false,
    ...state,
  }, cfgOf(cfg));
}

describe('nextAutoTemperStep priorities', () => {
  test('stops reached as soon as target good meets goalGood', () => {
    expect(step({ forge: { t: { s0: 1 } }, goalGood: 1 })).toEqual({ stop: 'reached' });
    expect(step({ forge: { t: { s0: 2, s1: 1 } }, goalGood: 2 })).toEqual({ stop: 'reached' });
  });

  test('counts tempers held on a part of a joined line (heldByLine)', () => {
    const lines = [line('s0', { at: [0, 1] })];
    // An old temper key on s1 belongs to s0.
    expect(step({ lines, forge: { t: { s1: 1 } }, goalGood: 1 })).toEqual({ stop: 'reached' });
  });

  test('tempers when under cap with budget and essences', () => {
    expect(step({})).toEqual({ act: 'temper' });
    expect(step({ forge: { t: { s1: 1 } } })).toEqual({ act: 'temper' });
  });

  test('Auto-Undo takes back an off-target temper that just landed when affordable', () => {
    const state = { forge: { t: { s1: 1 } }, forgeLast: 's1', justLandedOffTarget: true };
    expect(step(state)).toEqual({ act: 'undo' });
    // A forgeLast key belonging to an off-target line is undone; the same key on the target line is not.
    const lines = [line('s0', { at: [0, 1] }), line('s2', { at: [2] })];
    expect(step({ lines, forge: { t: { s2: 1 } }, forgeLast: 's2', justLandedOffTarget: true, goalGood: 2 })).toEqual({ act: 'undo' });
    expect(step({ lines, forge: { t: { s0: 1 } }, forgeLast: 's1', justLandedOffTarget: true, goalGood: 2 })).toEqual({ act: 'temper' });
  });

  test('Auto-Undo is skipped when disabled or unaffordable', () => {
    const state = { forge: { t: { s1: 1 } }, forgeLast: 's1', justLandedOffTarget: true };
    expect(step(state, { autoUndo: false })).toEqual({ act: 'temper' });
    // Budget left 2 cannot pay UNDO_COST 3, but can pay TEMPER_COST 1.
    expect(step({ ...state, budgetLeft: 2 })).toEqual({ act: 'temper' });
    // Essences 2 cannot pay UNDO_COST 3 but can pay TEMPER_COST 1.
    expect(step({ ...state, essences: 2 })).toEqual({ act: 'temper' });
    // Neither can pay anything: falls through to budget/essences rules.
    expect(step({ ...state, budgetLeft: 0 })).toEqual({ stop: 'budget' });
    expect(step({ ...state, budgetLeft: 5, essences: 0 })).toEqual({ stop: 'essences' });
  });

  test('cleans at cap only with Auto-Clean and enough budget/essences, otherwise stops cap', () => {
    const capped: ForgeState = { t: { s1: 2 } };
    expect(step({ forge: capped, cap: 2 })).toEqual({ stop: 'cap' });
    expect(step({ forge: capped, cap: 2 }, { autoClean: true })).toEqual({ act: 'clean' });
    expect(step({ forge: capped, cap: 2, budgetLeft: 0 }, { autoClean: true })).toEqual({ stop: 'cap' });
    expect(step({ forge: capped, cap: 2, essences: 0 }, { autoClean: true })).toEqual({ stop: 'cap' });
    // Stop at cap takes precedence over Auto-Clean: a capped item stops instead of cleaning.
    expect(step({ forge: capped, cap: 2 }, { autoClean: true, stopAtCap: true })).toEqual({ stop: 'cap' });
  });

  test('stops cap when the item has no slots (including cap 0)', () => {
    expect(step({ forge: { t: { s1: 1 } }, cap: 0 })).toEqual({ stop: 'cap' });
    expect(step({ lines: [], cap: 0 }, { autoClean: true })).toEqual({ stop: 'unreachable' });
    expect(step({ forge: undefined, cap: 0 })).toEqual({ stop: 'cap' });
  });

  test('stops budget before essences, then stops essences', () => {
    expect(step({ budgetLeft: 0 })).toEqual({ stop: 'budget' });
    expect(step({ budgetLeft: 0, essences: 0 })).toEqual({ stop: 'budget' });
    expect(step({ budgetLeft: 5, essences: 0 })).toEqual({ stop: 'essences' });
    expect(step({ budgetLeft: TEMPER_COST, essences: TEMPER_COST })).toEqual({ act: 'temper' });
  });

  test('stops unreachable when no target line exists on the item', () => {
    expect(step({}, { targets: ['s9'] })).toEqual({ stop: 'unreachable' });
    expect(step({}, { targets: [] })).toEqual({ stop: 'unreachable' });
    // One of two targets present is still reachable.
    expect(step({}, { targets: ['s0', 's9'] })).toEqual({ act: 'temper' });
  });
});

describe('canRepeatAutoTemper and repeatAutoTemperLabel', () => {
  const lines = [line('s0'), line('s1')];
  const last: LastAutoTemper = { itemId: 'item-1', cfg: cfgOf({ targets: ['s0'], budget: 25, autoUndo: true, autoClean: false }), summary: '+All Skills' };

  test('allows Repeat Last on the same item after a hit, budget stop, or Clean', () => {
    expect(canRepeatAutoTemper(last, 'item-1', lines, 1)).toBe(true);
    expect(canRepeatAutoTemper({ ...last, cfg: { ...last.cfg, autoClean: true } }, 'item-1', lines, 5)).toBe(true);
    // Held tempers below cap still repeat.
    const partial = lines.map((l, i) => ({ ...l, held: i === 0 ? 1 : 0 }));
    expect(canRepeatAutoTemper(last, 'item-1', partial, 1)).toBe(true);
  });

  test('refuses a different item, missing target keys, 0 essences, empty lines, or a capped item', () => {
    expect(canRepeatAutoTemper(null, 'item-1', lines, 5)).toBe(false);
    expect(canRepeatAutoTemper(last, null, lines, 5)).toBe(false);
    expect(canRepeatAutoTemper(last, 'item-2', lines, 5)).toBe(false);
    expect(canRepeatAutoTemper(last, 'item-1', [line('s1')], 5)).toBe(false);
    expect(canRepeatAutoTemper(last, 'item-1', [], 5)).toBe(false);
    expect(canRepeatAutoTemper(last, 'item-1', lines, 0)).toBe(false);
    expect(canRepeatAutoTemper({ ...last, cfg: { ...last.cfg, targets: [] } }, 'item-1', lines, 5)).toBe(false);
    // At cap: refused without Auto-Clean, allowed with it.
    const cap = temperCap(lines.length);
    const full = lines.map((l) => ({ ...l, held: Math.ceil(cap / lines.length) }));
    expect(heldTempers({ t: { s0: cap } })).toBe(cap);
    expect(canRepeatAutoTemper(last, 'item-1', full, 5)).toBe(false);
    expect(canRepeatAutoTemper({ ...last, cfg: { ...last.cfg, autoClean: true } }, 'item-1', full, 5)).toBe(true);
    expect(canRepeatAutoTemper({ ...last, cfg: { ...last.cfg, autoClean: true, stopAtCap: true } }, 'item-1', full, 5)).toBe(false);
    // Crafted items carry a higher real cap via itemCapLines (socket and Cannot Be Frozen lines), passed by the caller.
    expect(canRepeatAutoTemper(last, 'item-1', full, 5, cap + 4)).toBe(true);
  });

  test('label names targets (summary or keys), budget, and enabled toggles', () => {
    expect(repeatAutoTemperLabel(last, lines)).toBe('Repeat: +1 to +All Skills · budget 25 · Auto-Undo');
    expect(repeatAutoTemperLabel({ ...last, summary: '' , cfg: cfgOf({ targets: ['s0'], budget: 12, autoUndo: false, autoClean: false }) }, lines)).toBe('Repeat: +1 to s0 · budget 12');
    expect(repeatAutoTemperLabel({ ...last, summary: '', cfg: cfgOf({ targets: ['s0', 's1'], budget: 50, autoUndo: true, autoClean: true }) }, lines)).toBe('Repeat: +1 to s0, s1 · budget 50 · Auto-Undo · Auto-Clean');
    expect(repeatAutoTemperLabel({ ...last, summary: '', cfg: cfgOf({ targets: ['s0'], budget: 5, autoUndo: false, autoClean: true }) }, lines)).toBe('Repeat: +1 to s0 · budget 5 · Auto-Clean');
  });

  test('label uses summaryParts whole and translates each part once, without splitting on commas', () => {
    const withParts: LastAutoTemper = {
      ...last,
      summaryParts: ['+1 to Fire Skills, +15% Critical Strike', '+All Skills'],
      summary: 'stale summary',
      cfg: cfgOf({ targets: ['s0', 's1'], budget: 25, autoUndo: true, autoClean: false }),
    };
    expect(repeatAutoTemperLabel(withParts, lines)).toBe(
      'Repeat: +1 to +1 to Fire Skills, +15% Critical Strike, +All Skills · budget 25 · Auto-Undo',
    );
    // Empty summaryParts falls back to the legacy summary as one whole part.
    expect(repeatAutoTemperLabel({ ...withParts, summaryParts: [], summary: '+All Skills' }, lines)).toBe(
      'Repeat: +1 to +All Skills · budget 25 · Auto-Undo',
    );
  });
});

describe('estimateAutoTemper exact Markov DP', () => {
  test('trivial one line, one target, held 0: expected 1, chance 1 within any budget >= 1', () => {
    expect(estimateAutoTemper(1, 2, 0, 1, { budget: 10, autoUndo: false, autoClean: false })).toEqual({ expectedEssences: 1, chanceWithinBudget: 1 });
    expect(estimateAutoTemper(1, 2, 0, 1, { budget: 1, autoUndo: false, autoClean: false })).toEqual({ expectedEssences: 1, chanceWithinBudget: 1 });
    expect(estimateAutoTemper(1, 2, 0, 1, { budget: 0, autoUndo: false, autoClean: false })).toEqual({ expectedEssences: 1, chanceWithinBudget: 0 });
  });

  test('Auto-Undo: expected formula and exact budget probabilities', () => {
    // 2 lines, 1 target: pGood = 0.5, off-target = 0.5, first temper always takes.
    // E = 1/(1*0.5) + 3*0.5/0.5 = 5.
    const r = estimateAutoTemper(2, 2, 0, 1, { budget: 4, autoUndo: true, autoClean: false });
    expect(r.expectedEssences).toBeCloseTo(5, 12);
    expect(r.chanceWithinBudget).toBeCloseTo(0.5, 12);
    // Budget 5: target at 1 (0.5), or undo at 4 then target at 5 (0.5*0.5) = 0.75.
    expect(estimateAutoTemper(2, 2, 0, 1, { budget: 5, autoUndo: true, autoClean: false }).chanceWithinBudget).toBeCloseTo(0.75, 12);
    // Budget 3 cannot afford the undo after an off-target hit, so that temper stays at held 1.
    expect(estimateAutoTemper(2, 2, 0, 1, { budget: 3, autoUndo: true, autoClean: false }).chanceWithinBudget).toBeCloseTo(0.74, 12);
    // Starting at held 1: p = 0.8; E = 1/(0.8*0.5) + 3*0.5/0.5 = 5.5.
    expect(estimateAutoTemper(2, 2, 1, 1, { budget: 1, autoUndo: true, autoClean: false }).expectedEssences).toBeCloseTo(5.5, 12);
  });

  test('no Auto-Undo and no Auto-Clean: expected is null because cap is absorbing failure', () => {
    const r = estimateAutoTemper(2, 2, 0, 1, { budget: 2, autoUndo: false, autoClean: false });
    expect(r.expectedEssences).toBeNull();
    // Budget 1: .5 target; budget 2 adds .5*.8*.5 = .2 -> .7.
    expect(r.chanceWithinBudget).toBeCloseTo(0.7, 12);
    // Eventual success before cap: .5 + .5*(.4/.8) = .75.
    expect(estimateAutoTemper(2, 2, 0, 1, { budget: 500, autoUndo: false, autoClean: false }).chanceWithinBudget).toBeCloseTo(0.75, 4);
    // A target-only line never fills cap, so expected is finite: 1/temperChance(1) = 1.25.
    expect(estimateAutoTemper(1, 2, 1, 1, { budget: 2, autoUndo: false, autoClean: false })).toEqual({ expectedEssences: 1.25, chanceWithinBudget: 0.96 });
  });

  test('Auto-Clean without undo: linear solve gives exact expectation and budget curve', () => {
    // 2 lines, 1 target, cap 2: E[h] = 1/p(h) + .5 E[h+1], E[2] = 1 + E[0] -> E0 = 2.5.
    const r = estimateAutoTemper(2, 2, 0, 1, { budget: 3, autoUndo: false, autoClean: true });
    expect(r.expectedEssences).toBeCloseTo(2.5, 12);
    expect(r.chanceWithinBudget).toBeCloseTo(0.74, 12);
    expect(estimateAutoTemper(2, 2, 0, 1, { budget: 4, autoUndo: false, autoClean: true }).chanceWithinBudget).toBeCloseTo(0.848, 12);
    expect(estimateAutoTemper(2, 2, 0, 1, { budget: 200, autoUndo: false, autoClean: true }).chanceWithinBudget).toBeGreaterThan(0.999);
  });

  test('at cap: Auto-Clean pays CLEAN_COST first; without it the run is stuck', () => {
    expect(estimateAutoTemper(1, 2, 2, 1, { budget: 2, autoUndo: false, autoClean: true })).toEqual({ expectedEssences: 2, chanceWithinBudget: 1 });
    expect(estimateAutoTemper(1, 2, 2, 1, { budget: 1, autoUndo: false, autoClean: true })).toEqual({ expectedEssences: 2, chanceWithinBudget: 0 });
    expect(estimateAutoTemper(1, 2, 2, 1, { budget: 50, autoUndo: true, autoClean: false })).toEqual({ expectedEssences: null, chanceWithinBudget: 0 });
  });

  test('Stop at cap makes Auto-Clean inactive in the estimate', () => {
    const withClean = estimateAutoTemper(2, 2, 0, 1, { budget: 10, autoUndo: false, autoClean: true, stopAtCap: true });
    const withoutClean = estimateAutoTemper(2, 2, 0, 1, { budget: 10, autoUndo: false, autoClean: false });
    expect(withClean).toEqual(withoutClean);
    expect(withClean.expectedEssences).toBeNull();
    expect(estimateAutoTemper(1, 2, 2, 1, { budget: 2, autoUndo: false, autoClean: true, stopAtCap: true })).toEqual({ expectedEssences: null, chanceWithinBudget: 0 });
  });

  test('degenerate inputs return no estimate and zero chance', () => {
    expect(estimateAutoTemper(0, 2, 0, 1, { budget: 10, autoUndo: true, autoClean: true })).toEqual({ expectedEssences: null, chanceWithinBudget: 0 });
    expect(estimateAutoTemper(2, 2, 0, 0, { budget: 10, autoUndo: true, autoClean: true })).toEqual({ expectedEssences: null, chanceWithinBudget: 0 });
    expect(estimateAutoTemper(2, 0, 0, 1, { budget: 10, autoUndo: true, autoClean: true })).toEqual({ expectedEssences: null, chanceWithinBudget: 0 });
  });

  test('Monte-Carlo sanity check with deterministic draws', () => {
    const mc = (lineCount: number, cap: number, targetCount: number, cfg: { budget: number; autoUndo: boolean; autoClean: boolean }, unlimited: boolean, trials: number, seed: number) => {
      let s = seed >>> 0;
      const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
      const pGood = targetCount / lineCount;
      const budget = unlimited ? Number.MAX_SAFE_INTEGER : cfg.budget;
      let wins = 0, totalCost = 0;
      for (let i = 0; i < trials; i++) {
        let h = 0, spent = 0, done = false;
        for (;;) {
          if (h >= cap) {
            if (cfg.autoClean && spent + CLEAN_COST <= budget) { spent += CLEAN_COST; h = 0; continue; }
            break;
          }
          if (spent + TEMPER_COST > budget) break;
          const p = temperChance(h);
          spent += TEMPER_COST;
          if (rand() >= p) continue;
          if (rand() < pGood) { done = true; break; }
          if (cfg.autoUndo && spent + UNDO_COST <= budget) spent += UNDO_COST;
          else h += 1;
        }
        if (done) { wins++; totalCost += spent; }
      }
      return { meanCost: totalCost / wins, chance: wins / trials };
    };

    // Auto-Undo case: 4 lines, 1 target, cap 5. Held stays at 0 (undo restores it), p = 1.
    // E = 1/.25 + 3*.75/.25 = 13. Each try costs 1 (target) or 4 (off-target + undo).
    const undo = { budget: 20, autoUndo: true, autoClean: false };
    const undoEst = estimateAutoTemper(4, 5, 0, 1, undo);
    expect(undoEst.expectedEssences).toBeCloseTo(13, 12);
    const undoTrial = mc(4, 5, 1, undo, false, 40_000, 12345);
    expect(undoTrial.chance).toBeCloseTo(undoEst.chanceWithinBudget, 0.02);
    const undoCost = mc(4, 5, 1, undo, true, 40_000, 12345);
    expect(undoCost.meanCost).toBeCloseTo(13, 0.5);

    // Auto-Clean case: 2 lines, 1 target, cap 2. Expected 2.5.
    const clean = { budget: 10, autoUndo: false, autoClean: true };
    const cleanEst = estimateAutoTemper(2, 2, 0, 1, clean);
    expect(cleanEst.expectedEssences).toBeCloseTo(2.5, 12);
    const cleanTrial = mc(2, 2, 1, clean, false, 40_000, 67890);
    expect(cleanTrial.chance).toBeCloseTo(cleanEst.chanceWithinBudget, 0.02);
    const cleanCost = mc(2, 2, 1, clean, true, 40_000, 67890);
    expect(cleanCost.meanCost).toBeCloseTo(2.5, 0.15);
  });
});
