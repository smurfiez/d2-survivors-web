// Tools of the Trade's economy in runs (HOR-8111): what the essences a run pays buy, in runs to a good and a perfect
// item. The depth test's craft runs (tools/harness/depth.ts --craft) give each run's essences and its shape (the waves
// reached, the smiths that came, won or lost); this plays a player's crafts on the game's own deal (craft.ts dealCards),
// run after run, the essences banked between them.
//
// - **The player** wants a third of the base's lines (drawn each run) and takes the best wanted card on offer. With
//   none wanted, a reroll while a Charged Essence of Hatred is banked, else the best card, which spoils the run. A
//   wanted card is raised toward the goal's tier while the bank pays: unique while the goal still needs one, else
//   yellow. A run that can no longer make the goal spends nothing more. The `saver` spends in a run only while the
//   bank could finish it: a Charged Essence for every third pick left, and 3 Festering for each unique line still
//   needed after this one; the `greedy` spends as it goes, so a run spoiled late has spent for nothing.
// - **The goals:** good, every line wanted, 2 of them unique and the rest yellow or better; perfect, 6 unique.
// - **The bank:** a run's essences are banked as it ends (a run's own drops arrive across its waves, so this is the
//   slower side), and death is left to the depth test's own count: every run here reaches its item.
// - **Costs:** `decided` the game's (craft.ts raiseCost: 1, 2, 3 by tier); `flat` the first build's 1 a tier.
// - **Drops:** `measured`, each run's essences drawn from the depth test's runs; `decided`, each run's shape from
//   them and its essences rolled on craftRun.ts's WAVE_DROPS and SMITH_DROPS (smithDropChance: by the waves played).
//
// Run it through Vitest (tests/craftEconomyRun.test.ts): CRAFT_ECONOMY=<depth --out folder>[,<another>...]
// (CRAFT_COSTS=flat|decided, CRAFT_DROPS=measured|decided, CRAFT_PLAYER=greedy|saver, CRAFT_MF=0,400,
// CRAFT_PLAYERS=400), which prints its table.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CRAFT_LINES, craftDone, craftLines, craftStep, deal, newCraft, raiseCost, type Tier } from '../../src/game/craft.ts';
import { CRAFT_PICKS } from '../../src/game/craft.ts';
import { SMITH_DROPS, smithDropChance, waveDropChance, type CraftEssence } from '../../src/game/craftRun.ts';
import { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE } from '../../src/game/items.ts';

/** A run's essences and its shape. */
export interface CraftRun {
  hatred: number;
  destruction: number;
  larzuk: number;
  /** Waves ended, smiths that came, and whether they fell. */
  waves: number;
  smiths: number;
  won: boolean;
}

/** Each craft run's in a depth --craft folder (runs/*.json, record.craft: craftRun.ts's tally as the run ended). */
export function runsOf(dir: string): CraftRun[] {
  const out: CraftRun[] = [];
  for (const file of readdirSync(join(dir, 'runs')).filter((f) => f.endsWith('.json'))) {
    const record = JSON.parse(readFileSync(join(dir, 'runs', file), 'utf8')) as { craft?: Record<string, number>[] };
    const log = record.craft ?? [];
    const end = log.find((e) => 'won' in e || 'lost' in e);
    if (!end) continue;
    out.push({
      hatred: end[HATRED_ESSENCE] ?? 0,
      destruction: end[DESTRUCTION_ESSENCE] ?? 0,
      larzuk: end[ESSENCE] ?? 0,
      waves: log.filter((e) => 'end' in e && 'wave' in e).length,
      smiths: log.find((e) => 'smiths' in e)?.smiths ?? 0,
      won: 'won' in end,
    });
  }
  return out;
}

/** A run of `shape` paid on the decided drops (craftRun.ts WAVE_DROPS, SMITH_DROPS), rolled with `random`. */
export function decidedRun(shape: Pick<CraftRun, 'waves' | 'smiths' | 'won'>, random: () => number): CraftRun {
  const found: Record<CraftEssence, number> = { [HATRED_ESSENCE]: 0, [DESTRUCTION_ESSENCE]: 0, [ESSENCE]: 0 } as Record<CraftEssence, number>;
  for (let wave = 1; wave <= shape.waves; wave++) for (const base of Object.keys(found) as CraftEssence[]) if (random() < waveDropChance(base, wave)) found[base]++;
  // A smith's drops as he falls, by the waves played (smithDropChance, HOR-9023): all of them on a win; on a loss, none
  // counted (which fell first isn't logged).
  if (shape.won)
    for (let smith = 0; smith < Math.min(SMITH_DROPS.length, Math.max(1, shape.smiths)); smith++)
      for (const base of Object.keys(found) as CraftEssence[]) if (random() < smithDropChance(smith, base, shape.waves)) found[base]++;
  return { ...shape, hatred: found[HATRED_ESSENCE as CraftEssence], destruction: found[DESTRUCTION_ESSENCE as CraftEssence], larzuk: found[ESSENCE as CraftEssence] };
}

/** A goal: how many of the six lines unique, the rest yellow or better. */
export interface Goal {
  id: string;
  unique: number;
}
export const GOALS: Goal[] = [
  { id: 'good (2 unique, 4 yellow)', unique: 2 },
  { id: 'perfect (6 unique)', unique: CRAFT_LINES },
];

/** mulberry32. */
export function stream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UNLIMITED = { hatred: Infinity, destruction: Infinity };

/**
 * One craft of `goal` at `magicFind` from `seed`, paying from `bank` in place (costs `flat` or `decided`): whether its
 * item makes the goal, and what it spent.
 */
export type Player = 'greedy' | 'saver';
export function playCraft(goal: Goal, magicFind: number, seed: number, bank: { hatred: number; destruction: number }, costs: 'flat' | 'decided', random: () => number, player: Player = 'greedy'): { made: boolean; rerolls: number; raised: number } {
  const state = newCraft('sorceress', seed, magicFind);
  deal(state);
  craftStep(state, { kind: 'pick', card: 0 }, UNLIMITED);
  deal(state);
  const base = state.picks[0].line;
  const wanted = new Set(craftLines(base, 'sorceress').filter(() => random() < 1 / 3).map((l) => l.key));
  const cost = (tier: Tier) => (costs === 'flat' ? 1 : raiseCost(tier));
  let spoiled = false;
  let rerolls = 0;
  let raised = 0;
  while (!craftDone(state)) {
    const offer = state.offer ?? [];
    const lines = state.picks.length - 1;
    const uniques = state.picks.slice(1).filter((p) => p.tier === 3).length;
    const needUnique = Math.max(0, goal.unique - uniques);
    if (needUnique > CRAFT_PICKS - 1 - lines) spoiled = true;
    const choices = offer.map((card, i) => ({ card, i })).filter(({ card }) => wanted.has(card.line));
    if (!choices.length && !spoiled && bank.hatred >= 1) {
      bank.hatred--;
      rerolls++;
      craftStep(state, { kind: 'reroll' }, UNLIMITED);
      continue;
    }
    if (!choices.length) spoiled = true;
    const pool = choices.length ? choices : offer.map((card, i) => ({ card, i }));
    const { card, i } = pool.reduce((best, c) => (c.card.tier > best.card.tier ? c : best), pool[0]);
    if (!spoiled) {
      const path = (to: Tier) => {
        let sum = 0;
        for (let t = card.tier; t < to; t++) sum += cost(t as Tier);
        return sum;
      };
      // What the bank must keep for the rest (the saver): 3 Festering a unique line still needed after this one.
      const left = CRAFT_PICKS - 2 - lines;
      const keep = (to: Tier) => (player === 'saver' ? 3 * Math.max(0, needUnique - (to === 3 ? 1 : 0)) : 0);
      const affords = (to: Tier) => path(to) + keep(to) <= bank.destruction && (player !== 'saver' || bank.hatred >= Math.floor(left / 3));
      const target: Tier = needUnique > 0 && affords(3) ? 3 : affords(2) ? 2 : card.tier;
      while (state.offer![i].tier < target) {
        bank.destruction -= cost(state.offer![i].tier);
        raised++;
        craftStep(state, { kind: 'raise', card: i }, UNLIMITED);
      }
      if (state.offer![i].tier < 2) spoiled = true;
    }
    craftStep(state, { kind: 'pick', card: i }, UNLIMITED);
    deal(state);
  }
  const lines = state.picks.slice(1);
  const made = !spoiled && lines.length === CRAFT_LINES && lines.every((p) => wanted.has(p.line) && p.tier >= 2) && lines.filter((p) => p.tier === 3).length >= goal.unique;
  return { made, rerolls, raised };
}

/** Runs one player takes to `goal`, each run's essences from `nextRun` banked as it ends; `most` if never. */
export function runsToGoal(goal: Goal, magicFind: number, costs: 'flat' | 'decided', nextRun: () => CraftRun, random: () => number, most = 300, player: Player = 'greedy'): number {
  const bank = { hatred: 0, destruction: 0 };
  for (let run = 1; run <= most; run++) {
    const { made } = playCraft(goal, magicFind, Math.floor(random() * 4294967296), bank, costs, random, player);
    if (made) return run;
    const found = nextRun();
    bank.hatred += found.hatred;
    bank.destruction += found.destruction;
  }
  return most;
}

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/** The table: each folder's essences a run, and runs to each goal at each Magic Find (median, mean, the 90th). */
export function economyReport(dirs: string[], opts: { costs: 'flat' | 'decided'; drops: 'measured' | 'decided'; magicFinds: number[]; players: number; player?: Player }): string {
  const rows: string[] = [
    `Costs ${opts.costs}, drops ${opts.drops}, the ${opts.player ?? 'greedy'} player, ${opts.players} players a cell (300 runs: never).`,
    '',
    '| Runs from | Runs | Won | Charged a run | Festering a run | Larzuk\'s a run | Goal | MF | Runs to it (median / mean / 90th) |',
    '| --- | --: | --: | --: | --: | --: | --- | --: | --- |',
  ];
  for (const dir of dirs) {
    const measured = runsOf(dir);
    if (!measured.length) continue;
    const random = stream(8111);
    const draw = () => {
      const shape = measured[Math.floor(random() * measured.length)];
      return opts.drops === 'decided' ? decidedRun(shape, random) : shape;
    };
    // Essences a run: the measured runs', or the decided drops' over many draws of their shapes.
    const sample = opts.drops === 'decided' ? Array.from({ length: 20000 }, draw) : measured;
    const mean = (k: 'hatred' | 'destruction' | 'larzuk') => (sample.reduce((s, r) => s + r[k], 0) / sample.length).toFixed(2);
    const name = dir.split('/').filter(Boolean).pop()!;
    for (const goal of GOALS) {
      for (const magicFind of opts.magicFinds) {
        const runs = Array.from({ length: opts.players }, () => runsToGoal(goal, magicFind, opts.costs, draw, random, 300, opts.player)).sort((a, b) => a - b);
        const avg = runs.reduce((s, n) => s + n, 0) / runs.length;
        rows.push(`| ${name} | ${measured.length} | ${measured.filter((r) => r.won).length} | ${mean('hatred')} | ${mean('destruction')} | ${mean('larzuk')} | ${goal.id} | ${magicFind}% | ${quantile(runs, 0.5)} / ${avg.toFixed(1)} / ${quantile(runs, 0.9)} |`);
      }
    }
  }
  return rows.join('\n');
}
