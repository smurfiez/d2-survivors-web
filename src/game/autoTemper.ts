// Animated Auto-Temper (QoL #12): the pure decision engine and exact Markov cost estimator for landing +1 temper on
// chosen lines through Charsi's existing Forge services (temper, undo, clean). No server action is added; the runner
// asks nextAutoTemperStep after every forge attempt and drives the same forgeByAction path offline and online.
import {
  CLEAN_COST, heldByLine, heldTempers, lineOwner, TEMPER_COST, temperCap, temperChance, temperLineCount, UNDO_COST,
  type ForgeState, type TemperLine,
} from '../leaderboard/forge.ts';
import { tr } from './lang/index.ts';

/** What one Auto-Temper run aims for: +1 temper landed on one of `targets`, within `budget` essences. */
export type AutoTemperConfig = {
  targets: string[];
  budget: number;
  autoUndo: boolean;
  autoClean: boolean;
  stopAtCap: boolean;
};

/** The last executed Auto-Temper run, kept for one-click Repeat Last on the same anvil item. */
export type LastAutoTemper = {
  itemId: string;
  cfg: AutoTemperConfig;
  /** Raw, untranslated target line texts in target order; only repeatAutoTemperLabel translates them. */
  summaryParts?: string[];
  /** Older pre-joined summary, used only when summaryParts is absent. */
  summary?: string;
};

/** Counters and completion reason of an Auto-Temper run. */
export type AutoTemperProgress = {
  running: boolean;
  tries: number;
  landed: number;
  misses: number;
  undos: number;
  cleans: number;
  spent: number;
  doneReason?: 'reached' | 'budget' | 'essences' | 'cap' | 'unreachable' | 'error';
};

/** The next action the runner takes, or why it stops. */
export type AutoTemperNext = { act: 'temper' | 'undo' | 'clean' } | { stop: NonNullable<AutoTemperProgress['doneReason']> };

/**
 * Whether `lines` carry the item's current held tempers (an anvil-enriched TemperLine). Without it the cap test can
 * only see that the item has temper lines at all; callers that know the item's held count attach it per line.
 */
type HeldTemperLine = TemperLine & { held?: number };

function heldOnLines(lines: readonly TemperLine[]): number | null {
  let seen = false;
  let held = 0;
  for (const line of lines) {
    const n = (line as HeldTemperLine).held;
    if (typeof n === 'number' && Number.isFinite(n)) {
      seen = true;
      held += Math.max(0, n);
    }
  }
  return seen ? held : null;
}

/**
 * Repeat Last is allowed when the last run exists for this very item, every target line still exists on it, the item
 * is below its temper cap (or Auto-Clean is on), and at least one essence is held. `lines` is the item's current
 * temper lines; optional `held` counts on them tighten the cap check when the UI knows the item's tempers.
 */
export function canRepeatAutoTemper(last: LastAutoTemper | null, itemId: string | null, lines: readonly TemperLine[], essences: number, cap?: number): boolean {
  if (!last || itemId === null || last.itemId !== itemId) return false;
  if (essences < TEMPER_COST) return false;
  const targets = new Set(last.cfg.targets);
  if (!targets.size) return false;
  for (const target of targets) if (!lines.some((line) => line.key === target)) return false;
  // The real cap can be higher than the temper lines alone (crafted items add socket and Cannot Be Frozen lines via
  // itemCapLines), so callers pass temperCap(itemCapLines(item)); without it fall back to the lines' own cap.
  const capN = cap ?? temperCap(temperLineCount(lines));
  if (capN <= 0) return false;
  // Stop at cap overrides Auto-Clean, so a full item cannot repeat.
  if (last.cfg.autoClean && !last.cfg.stopAtCap) return true;
  const held = heldOnLines(lines);
  // Without held counts on the lines, a target-bearing item is assumed below cap; the runner and AnvilView enforce
  // the real cap before tempering anyway.
  return held === null ? true : held < capN;
}

/** Hover label for Repeat Last, e.g. "Repeat: +1 to +All Skills · budget 25 · Auto-Undo". */
export function repeatAutoTemperLabel(last: LastAutoTemper, lines: readonly TemperLine[]): string {
  const keys = last.cfg.targets.map((key) => lines.find((line) => line.key === key)?.key ?? key);
  const rawParts = (last.summaryParts ?? []).map((part) => part.trim()).filter(Boolean);
  const legacy = last.summary?.trim() ?? '';
  const targetParts = rawParts.length ? rawParts : legacy ? [legacy] : [];
  const targets = targetParts.length
    ? targetParts.map((part) => tr(part)).join(', ')
    : keys.map((key) => tr(key)).join(', ');
  const parts = [`${tr('Repeat: +1 to')} ${targets}`, `${tr('budget')} ${String(last.cfg.budget)}`];
  if (last.cfg.autoUndo) parts.push(tr('Auto-Undo'));
  if (last.cfg.autoClean) parts.push(tr('Auto-Clean'));
  return parts.join(' · ');
}

/**
 * The next step of an Auto-Temper run. Priorities follow the design exactly: already reached, undo an off-target hit
 * that just landed, clean or stop at cap, budget, essences, then temper. `unreachable` catches a run whose targets
 * are empty or absent from the item's lines.
 */
export function nextAutoTemperStep(
  state: {
    lines: readonly TemperLine[];
    cap: number;
    forge: ForgeState | undefined;
    forgeLast?: string;
    essences: number;
    budgetLeft: number;
    goalGood: number;
    justLandedOffTarget: boolean;
  },
  cfg: AutoTemperConfig,
): AutoTemperNext {
  const targetSet = new Set(cfg.targets);
  const heldByKey = heldByLine(state.lines, state.forge);
  let good = 0;
  for (const key of targetSet) good += Math.max(0, heldByKey[key] ?? 0);
  const held = heldTempers(state.forge);

  // 1. Goal met.
  if (good >= state.goalGood) return { stop: 'reached' };

  // A run whose target lines do not exist on the item can never land on them.
  if (!targetSet.size || !state.lines.some((line) => targetSet.has(line.key))) return { stop: 'unreachable' };

  // 2. Undo an off-target temper that just landed, when Auto-Undo is on and affordable.
  const lastKey = state.forgeLast ? lineOwner(state.lines, state.forgeLast) : undefined;
  if (state.justLandedOffTarget && cfg.autoUndo && lastKey && !targetSet.has(lastKey)) {
    if (state.budgetLeft >= UNDO_COST && state.essences >= UNDO_COST) return { act: 'undo' };
  }

  // 3. Cap reached: Stop at cap takes precedence over Auto-Clean; otherwise clean if allowed and affordable.
  const slotsLeft = state.cap - held;
  if (slotsLeft <= 0) {
    if (cfg.stopAtCap) return { stop: 'cap' };
    if (cfg.autoClean && held > 0 && state.budgetLeft >= CLEAN_COST && state.essences >= CLEAN_COST) return { act: 'clean' };
    return { stop: 'cap' };
  }

  // 4-5. Run out of budget or essences.
  if (state.budgetLeft < TEMPER_COST) return { stop: 'budget' };
  if (state.essences < TEMPER_COST) return { stop: 'essences' };

  // 7. Temper.
  return { act: 'temper' };
}

/**
 * Expected essences to land +1 temper on a target line, by solving the finite-state Markov chain over the tempers the
 * item holds (0..cap): a missed temper leaves the item as it was, a target hit ends the run, an off-target hit is
 * undone back to the same held count when Auto-Undo is on, or raises held by one when it is off. At cap, Auto-Clean
 * pays CLEAN_COST and returns to held 0; without Auto-Clean, cap is absorbing failure, so any state that can reach it
 * has infinite expected cost and reports null.
 */
function expectedEssences(cap: number, start: number, pGood: number, autoUndo: boolean, autoClean: boolean): number | null {
  if (cap <= 0) return null;
  if (start >= cap) {
    if (!autoClean) return null;
    const e0 = expectedEssences(cap, 0, pGood, autoUndo, autoClean);
    return e0 === null ? null : CLEAN_COST + e0;
  }
  const offTarget = 1 - pGood;
  if (autoUndo) {
    const p = temperChance(start);
    if (p <= 0) return null;
    // E = 1 + (1 - p) E + p(1 - pGood)(UNDO_COST + E) -> E = 1/(p*pGood) + UNDO_COST*(1-pGood)/pGood.
    const e = 1 / (p * pGood) + (UNDO_COST * offTarget) / pGood;
    return Number.isFinite(e) ? e : null;
  }
  if (!autoClean) {
    // Without undo, an off-target hit fills a slot; with any chance of that, cap is reachable and failure absorbing.
    if (offTarget > 0) return null;
    return 1 / temperChance(start);
  }
  // No undo, Auto-Clean on: E[h] = 1/p(h) + (1-pGood) E[h+1] for h < cap, E[cap] = CLEAN_COST + E[0].
  // Write E[h] = a[h] + b[h] E[0], solve at h=0, then read off the starting state.
  const a = new Array<number>(cap + 1).fill(0);
  const b = new Array<number>(cap + 1).fill(0);
  a[cap] = CLEAN_COST;
  b[cap] = 1;
  for (let h = cap - 1; h >= 0; h--) {
    const p = temperChance(h);
    a[h] = 1 / p + offTarget * a[h + 1];
    b[h] = offTarget * b[h + 1];
  }
  const denom = 1 - b[0];
  if (denom <= 0) return null;
  const e0 = a[0] / denom;
  const e = a[start] + b[start] * e0;
  return Number.isFinite(e) ? e : null;
}

/**
 * Exact Markov DP for landing +1 temper on a target: expected essence cost with unlimited budget (`null` when the
 * item's cap can strand the run without Auto-Clean), and the exact chance of landing it within `cfg.budget`
 * essences. The budget DP steps over (spent, held), charging TEMPER_COST for a temper, UNDO_COST when an off-target
 * hit is undone (only when it fits the budget; otherwise that temper stays, as nextAutoTemperStep leaves it), and
 * CLEAN_COST when a full item cleans. Missed tempers leave held unchanged.
 */
export function estimateAutoTemper(
  lineCount: number,
  cap: number,
  currentHeld: number,
  targetCount: number,
  cfg: Pick<AutoTemperConfig, 'budget' | 'autoUndo' | 'autoClean'> & { stopAtCap?: boolean },
): { expectedEssences: number | null; chanceWithinBudget: number } {
  if (!(lineCount > 0) || !(targetCount > 0) || !Number.isFinite(lineCount) || !Number.isFinite(targetCount)) {
    return { expectedEssences: null, chanceWithinBudget: 0 };
  }
  const capN = Number.isFinite(cap) ? Math.max(0, Math.floor(cap)) : 0;
  if (capN <= 0) return { expectedEssences: null, chanceWithinBudget: 0 };
  const start = Number.isFinite(currentHeld) ? Math.max(0, Math.min(capN, Math.floor(currentHeld))) : 0;
  const pGood = Math.min(1, Math.max(0, targetCount / lineCount));
  // Stop at cap leaves Auto-Clean inactive, so the model must not clean at cap.
  const autoClean = cfg.autoClean && !cfg.stopAtCap;
  const expected = expectedEssences(capN, start, pGood, cfg.autoUndo, autoClean);
  const budget = Number.isFinite(cfg.budget) ? Math.max(0, Math.floor(cfg.budget)) : 0;

  const alive: Float64Array[] = Array.from({ length: budget + 1 }, () => new Float64Array(capN + 1));
  alive[0][start] = 1;
  let success = 0;
  const offTarget = 1 - pGood;
  for (let spent = 0; spent <= budget; spent++) {
    const row = alive[spent];
    for (let h = 0; h <= capN; h++) {
      const prob = row[h];
      if (prob <= 0) continue;
      if (h >= capN) {
        if (autoClean && spent + CLEAN_COST <= budget) alive[spent + CLEAN_COST][0] += prob;
        continue;
      }
      if (spent + TEMPER_COST > budget) continue;
      const p = temperChance(h);
      const missed = prob * (1 - p);
      if (missed > 0) alive[spent + TEMPER_COST][h] += missed;
      const took = prob * p;
      success += took * pGood;
      const off = took * offTarget;
      if (off > 0) {
        if (cfg.autoUndo && spent + TEMPER_COST + UNDO_COST <= budget) alive[spent + TEMPER_COST + UNDO_COST][h] += off;
        else alive[spent + TEMPER_COST][h + 1] += off;
      }
    }
  }
  return {
    expectedEssences: expected,
    chanceWithinBudget: Math.min(1, Math.max(0, success)),
  };
}
