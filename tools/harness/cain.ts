/**
 * Cain's rewards in the harness (HOR-1638, docs/design/2026-10-21-cain-challenges.md §11): the record `matrix.ts --cain`
 * writes into a run's save, every gift used, the twin arms' pairing, and what the pacing check makes of the quests a
 * run would have completed (the report-only engine, src/game/quests.ts) and of the times its windowed quests turn on.
 * Pure (no Node), so the tests run it as it is; job.ts writes the record, pacing-check.ts reads the runs.
 */
import { QUEST_NUMBERS, QUESTS, type QuestId, type QuestMark, type QuestTier } from '../../src/game/quests.ts';
import { signTest } from './provenance.ts';

/** --cain's sets: Normal's quests, Normal's and Nightmare's, D2's three difficulties, or those and Terror's. */
export type CainSpec = 'normal' | 'nightmare' | 'hell' | 'full';
export const CAIN_SPECS: readonly CainSpec[] = ['normal', 'nightmare', 'hell', 'full'];

const TIERS_OF: Record<CainSpec, readonly QuestTier[]> = {
  normal: ['normal'],
  nightmare: ['normal', 'nightmare'],
  hell: ['normal', 'nightmare', 'hell'],
  full: ['normal', 'nightmare', 'hell', 'terror'],
};

type Attribute = 'strength' | 'dexterity' | 'vitality' | 'energy';
const ATTRIBUTE_MARK: Record<Attribute, QuestMark> = { strength: 's', dexterity: 'd', vitality: 'v', energy: 'e' };

/**
 * What AUTO STATS gives a build that deals no damage yet (upgrades.ts AUTO_SPLIT's first stat), as a fresh run's hero is
 * on her first card: tests/cainHarness.test.ts holds it to the game's.
 */
export const NO_DAMAGE_ATTRIBUTE: Record<string, Attribute> = {
  amazon: 'dexterity',
  assassin: 'energy',
  barbarian: 'strength',
  druid: 'energy',
  necromancer: 'energy',
  paladin: 'strength',
  sorceress: 'energy',
};

/**
 * The class's quest marks for `spec`, every gift used (cainRewards.ts useQuestItem's marks): each Potion of Life, Scroll
 * of Resistance and Horadric Scroll used ('u'); the Books read for the build's damage tree first, then the other trees in
 * order (each tree takes one Book); and every Tome read for AUTO STATS's damage attribute. Akara's rings, the Malus and
 * the Token give no gift (gear, an Imbue's price, a respec), so they're left out.
 */
export function cainMarks(spec: CainSpec, damageTree: 1 | 2 | 3, attribute: Attribute): Partial<Record<QuestId, QuestMark>> {
  const trees = [damageTree, ...([1, 2, 3] as const).filter((t) => t !== damageTree)];
  const marks: Partial<Record<QuestId, QuestMark>> = {};
  let books = 0;
  for (const q of QUESTS) {
    if (!TIERS_OF[spec].includes(q.tier)) continue;
    if (q.reward === 'potion' || q.reward === 'scroll' || q.reward === 'horadric') marks[q.id] = 'u';
    else if (q.reward === 'book') marks[q.id] = String(trees[books++]) as QuestMark;
    else if (q.reward === 'tome') marks[q.id] = ATTRIBUTE_MARK[attribute];
  }
  return marks;
}

/**
 * The tree a build's Books go to first: the one holding most of its skills (its first skill's on a tie), else tree 1
 * (a fresh hero on her first card, who holds none: --cain full and hell read every tree's Book anyway).
 */
export function damageTreeOf(trees: number[]): 1 | 2 | 3 {
  const counts = [1, 2, 3].map((t) => trees.filter((x) => x === t).length);
  const most = Math.max(...counts);
  if (!most) return 1;
  const first = trees.find((t) => counts[t - 1] === most)!;
  return first as 1 | 2 | 3;
}

/** A run's id with its --cain and --ranks suffixes taken off: a twin and its pair are the same run of the same hero. */
export const twinKey = (id: string) => id.replace(/-cain-[a-z]+/, '').replace(/-ranks(-[a-z]{3}\d+(p\d+)?)+/, '');

/** The times a run's windowed quests turn on (job.ts reads them off the game's QuestRun as each falls). */
export interface QuestTime {
  /** 'boss': an act boss's fight, arrival to fall; 'ancients': "The Ancients awaken" to the last of the three falling. */
  kind: 'boss' | 'ancients';
  /** The act (0-4), the difficulty and the Terror tier (0 for none) it fell on. */
  act: number;
  difficulty: string;
  tier: number;
  seconds: number;
  /** A boss's: the hits he landed, and whether he had weakened (stage.ts doomBoss). */
  hits?: number;
  weakened?: boolean;
  /**
   * A boss's (HOR-2543): the damage he took by the meter's source, as [its tree or null, damage], and whether One
   * Tree's rule before it (every skill held of one tree, at least 4) held as he fell.
   */
  oneTree?: { damage: Record<string, [number | null, number]>; held: boolean };
}

/** What the rates read of a run. */
export interface QuestRecord {
  quests?: string[];
  questTimes?: QuestTime[];
}

/** Each quest's completion rate over `runs`: the share that would have completed it (the report-only engine's). */
export function questRates(runs: QuestRecord[]): Record<QuestId, number> {
  const rates = {} as Record<QuestId, number>;
  for (const q of QUESTS) rates[q.id] = runs.length ? runs.filter((r) => r.quests?.includes(q.id)).length / runs.length : NaN;
  return rates;
}

/** The `p` quantile (0-1) of `values`, linearly between the nearest two; NaN for none. */
export function quantile(values: number[], p: number): number {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const at = (v.length - 1) * p;
  const lo = Math.floor(at);
  return v[lo] + (v[Math.min(lo + 1, v.length - 1)] - v[lo]) * (at - lo);
}

/** A windowed quest's clock, by its own rule (quests.ts QuestRun): which act's fights, from which tier up. */
export const WINDOWS = {
  /** M3 Duriel in Thirty: Act II's boss, Nightmare or harder. */
  duriel: { quest: 'M3', kind: 'boss', act: 1, from: 'nightmare' },
  /** H6 Baal in a Minute: Act V's boss, Hell or harder. */
  baal: { quest: 'H6', kind: 'boss', act: 4, from: 'hell' },
  /** H3 Rite of Passage: the Ancients, Hell or harder. */
  ancients: { quest: 'H3', kind: 'ancients', act: 4, from: 'hell' },
} as const;

const RANK: Record<string, number> = { normal: 0, nightmare: 1, hell: 2 };

/** The times of `window`'s fights over `runs`: each run's fastest that counts, as one inside the window completes it. */
export function windowTimes(runs: QuestRecord[], window: (typeof WINDOWS)[keyof typeof WINDOWS]): number[] {
  return runs.flatMap((r) => {
    const fights = (r.questTimes ?? []).filter((t) => t.kind === window.kind && t.act === window.act && (t.tier > 0 || (RANK[t.difficulty] ?? -1) >= RANK[window.from]));
    return fights.length ? [Math.min(...fights.map((t) => t.seconds))] : [];
  });
}

/** A rate as the tables print it: a whole percent, '-' for none. */
const percent = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '-');

/** The rates in Markdown: a quest a row (with its tier and name), an arm a column, and the runs each arm has. */
export function questTable(rates: Record<string, Record<QuestId, number>>, runs?: Record<string, number>): string {
  const arms = Object.keys(rates);
  const lines = [`| Quest | ${arms.map((a) => (runs?.[a] ? `${a} (${runs[a]})` : a)).join(' | ')} |`, `|---|${arms.map(() => '---').join('|')}|`];
  for (const q of QUESTS) lines.push(`| ${q.id} ${q.name} | ${arms.map((a) => percent(rates[a][q.id])).join(' | ')} |`);
  return lines.join('\n');
}

/** A climb's tier reached, its pair's against its twin's run by run (cain.ts twinKey): medians, the sign test, its best tenth. */
export function tierPairs(base: { id: string; end?: { tier?: number | null } | null }[], twin: { id: string; end?: { tier?: number | null } | null }[]) {
  const tier = (r: { end?: { tier?: number | null } | null }) => r.end?.tier ?? NaN;
  const byKey = new Map(base.map((r) => [twinKey(r.id), r]));
  const pairs = twin.flatMap((r) => {
    const b = byKey.get(twinKey(r.id));
    return b && Number.isFinite(tier(b)) && Number.isFinite(tier(r)) ? [[tier(b), tier(r)] as const] : [];
  });
  const higher = pairs.filter(([b, t]) => t > b).length;
  const lower = pairs.filter(([b, t]) => t < b).length;
  return { pairs: pairs.length, base: quantile(pairs.map(([b]) => b), 0.5), twin: quantile(pairs.map(([, t]) => t), 0.5), higher, lower, p: signTest(higher, lower), best: quantile(twin.map(tier), 0.9) };
}

/** The One Tree quests' fights (HOR-2543): N6's at Mephisto (Act III, any difficulty), H4's at Baal in Hell or harder. */
export const ONE_TREE = { N6: { act: 2, from: 'normal' }, H4: { act: 4, from: 'hell' } } as const;

/**
 * A boss fight's One Tree share (quests.ts treeShare, from the record): the tree that dealt the most over all he took,
 * or with `treesOnly` over what any tree dealt (the rule's other reading, measured beside it). 0 for none.
 */
export function fightShare(fight: QuestTime, treesOnly = false): number {
  const byTree = [0, 0, 0];
  let total = 0;
  for (const [tree, amount] of Object.values(fight.oneTree?.damage ?? {})) {
    if (tree) byTree[tree - 1] += amount;
    if (tree || !treesOnly) total += amount;
  }
  return total > 0 ? Math.max(...byTree) / total : 0;
}

/** Each run's best One Tree fight for `quest` (its highest share, and whether the rule before held in any): none, null. */
export function oneTreeFights(runs: QuestRecord[], quest: keyof typeof ONE_TREE, treesOnly = false): { share: number; held: boolean }[] {
  const { act, from } = ONE_TREE[quest];
  return runs.flatMap((r) => {
    const fights = (r.questTimes ?? []).filter((t) => t.kind === 'boss' && t.oneTree && t.act === act && (t.tier > 0 || (RANK[t.difficulty] ?? -1) >= RANK[from]));
    return fights.length ? [{ share: Math.max(...fights.map((t) => fightShare(t, treesOnly))), held: fights.some((t) => t.oneTree!.held) }] : [];
  });
}

/**
 * The One Tree quests in Markdown, an arm a row where its boss fell: the fights, their shares' fifth, half and
 * four-fifths quantiles, and the share of the arm's runs that make it at the share set now (QUEST_NUMBERS.oneTree), and
 * that made it by the rule before (every skill held of one tree).
 */
export function oneTreeTable(byArm: Record<string, QuestRecord[]>): string {
  const lines = ['| Arm | Quest | Fights | Share: fifth | Median | Four-fifths | Runs at the share now | Runs by the held rule before |', '|---|---|---|---|---|---|---|---|'];
  const now = QUEST_NUMBERS.oneTree;
  for (const [arm, runs] of Object.entries(byArm)) {
    for (const quest of ['N6', 'H4'] as const) {
      const fights = oneTreeFights(runs, quest);
      if (!fights.length) continue;
      const shares = fights.map((f) => f.share);
      const s = (x: number) => percent(x);
      lines.push(`| ${arm} | ${quest} | ${fights.length} of ${runs.length} runs | ${s(quantile(shares, 0.2))} | ${s(quantile(shares, 0.5))} | ${s(quantile(shares, 0.8))} | ${percent(shares.filter((x) => x >= now).length / runs.length)} | ${percent(fights.filter((f) => f.held).length / runs.length)} |`);
    }
  }
  return lines.length > 2 ? lines.join('\n') : 'No One Tree fight was recorded (N6: Mephisto; H4: Baal in Hell).';
}

/**
 * The windowed quests' clocks in Markdown, an arm a row where any fell: each window's fights (a run's fastest that
 * counts), their fifth, half and four-fifths quantiles, and the share of runs inside the window set now (QUEST_NUMBERS):
 * the share that would have completed it.
 */
export function windowTable(byArm: Record<string, QuestRecord[]>): string {
  const lines = ['| Arm | Quest | Window now | Fights | Fastest fifth | Median | Four-fifths | Runs inside the window |', '|---|---|---|---|---|---|---|---|'];
  for (const [arm, runs] of Object.entries(byArm)) {
    for (const [name, w] of Object.entries(WINDOWS)) {
      const t = windowTimes(runs, w);
      if (!t.length) continue;
      const now = QUEST_NUMBERS[name as keyof typeof WINDOWS];
      const s = (x: number) => `${Math.round(x)} s`;
      lines.push(`| ${arm} | ${w.quest} | ${now} s | ${t.length} of ${runs.length} runs | ${s(quantile(t, 0.2))} | ${s(quantile(t, 0.5))} | ${s(quantile(t, 0.8))} | ${percent(t.filter((x) => x <= now).length / runs.length)} |`);
    }
  }
  return lines.length > 2 ? lines.join('\n') : 'No windowed quest was fought (M3: Duriel past Normal; H3, H6: the Ancients and Baal in Hell).';
}
