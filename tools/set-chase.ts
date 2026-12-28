// The set items' chase (HOR-3105): how long a given set piece takes to find against a unique of the same base tier.
// One source's drops at a stage and Magic Find, `n` a class, each on the base the game picks for it, and on it the exact
// odds of the unique roll and the set roll (items.ts qualityChances), then of each unique and set item (uniquePickOdds,
// setPickOdds). A piece's odds are a drop's for a class it suits (suitsClass), averaged over those classes. Run through
// tests/setPick.test.ts: `SET_CHASE=150000 npx vitest run tests/setPick.test.ts --silent=false` prints the table
// docs/balance/2026-10-25-set-pick.md keeps.
import type { ClassName } from '../src/game/classes/kit.ts';
import { DROPS } from '../src/game/combat.ts';
import { baseCap, baseList, qualityChances, rollItem, runItemLevel, setPickOdds, suitsClass, uniquePickOdds, type BaseTier, type Item, type PickOdds } from '../src/game/items.ts';
import { ENDGAME_UNIQUE } from '../src/game/pickups.ts';
import { SET_ITEMS } from '../src/game/setList.ts';

export const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const BASES = new Map(baseList().map((b) => [b.name, b]));
/** Odds a roll of `chance` hits (rand(chance) < 128). */
const odds = (chance: number) => (chance === Infinity ? 0 : Math.min(1, 128 / Math.max(1, chance)));

export type Stage = 'hell' | 'terror';
export interface ChaseOptions {
  /** Drops a class. */
  n: number;
  source?: keyof typeof DROPS;
  stage?: Stage;
  mf?: number;
  /**
   * How a set roll that hits picks its set item: the game's (any in reach, setPickOdds), or D2's own, which the game
   * had until HOR-3105: one of the dropped base's (HOR-174), else magic. For the before and after.
   */
  rule?: 'any' | 'base';
}

/** One tier's median piece: a drop in how many is it, a unique's and a set item's, and how many of each are in reach. */
export interface TierChase {
  tier: BaseTier;
  unique: number;
  set: number;
  uniques: number;
  sets: number;
}

export interface Chase {
  /** A drop's odds of being a unique, and a set item. */
  uniqueRate: number;
  setRate: number;
  tiers: TierChase[];
  /** The share of the set items dropped on a normal (classic) base. */
  classic: number;
  /** Each item's 1-in-N drops, by name. */
  oneIn: Map<string, number>;
}

/** Hell's area levels over a 30-minute run, or a Terror tier's (88 to 99), plus a champion's or super unique's. */
const itemLevel = (stage: Stage, plus: number) => Math.min(99, (stage === 'terror' ? 88 + Math.floor(Math.random() * 12) : runItemLevel(Math.random() * 30, 'hell')) + plus);
const PLUS: Partial<Record<keyof typeof DROPS, number>> = { champion: 2, superUnique: 3 };

/** D2's pick, one of the dropped base's set items the item level reaches, by setitems.txt rarity (rule 'base'). */
function baseSetOdds(base: string, ilvl: number): PickOdds[] {
  const eligible = SET_ITEMS.filter((def) => def.base === base && def.lvl <= ilvl);
  const total = eligible.reduce((sum, def) => sum + def.rarity, 0);
  return eligible.map(({ name, lvl, rarity }) => ({ name, base, lvl, odds: rarity / total }));
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? Infinity : sorted[Math.floor(sorted.length / 2)];
};

/** The chase at one source, stage and Magic Find (ChaseOptions). Draws from Math.random: seed it for a repeatable one. */
export function setChase({ n, source = 'horde', stage = 'hell', mf = 0, rule = 'any' }: ChaseOptions): Chase {
  const drop = DROPS[source];
  // Each class's drops by item level and treasure cap (and by base, for D2's rule): summed odds of the unique roll and of
  // the set roll hitting.
  const groups = new Map<string, { cls: ClassName; ilvl: number; cap: number; base: string; unique: number; set: number }>();
  let [uniqueRate, setRate] = [0, 0];
  for (const cls of CLASSES) {
    for (let i = 0; i < n; i++) {
      const ilvl = itemLevel(stage, PLUS[source] ?? 0);
      const options = { ...drop, cls, difficulty: 'hell' as const, itemLevel: ilvl, uniqueBoost: ('uniqueBoost' in drop ? drop.uniqueBoost : 1) * ENDGAME_UNIQUE[stage] };
      // The base the game picks (no unique, so the drop keeps it).
      const base = BASES.get(rollItem(60, mf, { ...options, uniqueBoost: 0 }).base)!;
      const chances = qualityChances(base, ilvl, mf, options);
      const u = odds(chances.unique);
      const s = (1 - u) * odds(chances.set);
      const cap = baseCap(ilvl);
      const key = `${cls} ${ilvl} ${cap} ${rule === 'base' ? base.name : ''}`;
      const group = groups.get(key) ?? { cls, ilvl, cap, base: base.name, unique: 0, set: 0 };
      group.unique += u;
      group.set += s;
      groups.set(key, group);
    }
  }
  // Each item's odds a drop, for each class.
  const perClass = new Map<string, Map<ClassName, number>>();
  const items = new Map<string, Pick<PickOdds, 'name' | 'base'> & { set: boolean }>();
  const add = (pick: PickOdds, cls: ClassName, p: number, set: boolean) => {
    items.set(pick.name, { name: pick.name, base: pick.base, set });
    const byClass = perClass.get(pick.name) ?? new Map<ClassName, number>();
    byClass.set(cls, (byClass.get(cls) ?? 0) + p / n);
    perClass.set(pick.name, byClass);
  };
  for (const { cls, ilvl, cap, base, unique, set } of groups.values()) {
    const uniques = uniquePickOdds(ilvl, cap, cls);
    const sets = rule === 'base' ? baseSetOdds(base, ilvl) : setPickOdds(ilvl, cap, cls);
    if (uniques.length > 0) uniqueRate += unique / n / CLASSES.length;
    if (sets.length > 0) setRate += set / n / CLASSES.length;
    for (const pick of uniques) add(pick, cls, unique * pick.odds, false);
    for (const pick of sets) add(pick, cls, set * pick.odds, true);
  }
  // A piece's odds for a class it suits, averaged over them.
  const oneIn = new Map<string, number>();
  let [classic, all] = [0, 0];
  for (const [name, item] of items) {
    const byClass = perClass.get(name)!;
    const plain = { id: '', base: item.base, type: BASES.get(item.base)!.type, rarity: item.set ? 'set' : 'unique', name, level: 1, mods: [] } as Item;
    const suited = CLASSES.filter((cls) => suitsClass(plain, cls));
    const p = suited.reduce((sum, cls) => sum + (byClass.get(cls) ?? 0), 0) / Math.max(1, suited.length);
    if (p > 0) oneIn.set(name, 1 / p);
    if (item.set) {
      const total = [...byClass.values()].reduce((sum, v) => sum + v, 0);
      all += total;
      if (BASES.get(item.base)!.tier === 0) classic += total;
    }
  }
  const tiers = ([0, 1, 2] as BaseTier[]).map((tier) => {
    const of = (set: boolean) => [...items.values()].filter((item) => item.set === set && BASES.get(item.base)!.tier === tier && oneIn.has(item.name)).map((item) => oneIn.get(item.name)!);
    return { tier, unique: median(of(false)), set: median(of(true)), uniques: of(false).length, sets: of(true).length };
  });
  return { uniqueRate, setRate, tiers, classic: all > 0 ? classic / all : 0, oneIn };
}
