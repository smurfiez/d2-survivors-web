// Charsi's wares as a run's record names them (HOR-5357, docs/reference/leaderboard.md#what-makes-a-run-legit): each
// ware's ranks to its maximum and past it, and the gold they cost at the game's own prices (meta.ts POWER_UPS,
// powerUpCost, extraRankCost). The service holds that gold to what any save can have earned (find.ts goldByMost).
// tests/leaderboardWares.test.ts holds this table and these prices equal to the game's. Pure, no game imports.
import { MAX_EXTRA_RANKS } from './find.ts';

/** meta.ts POWER_UPS: each ware's maximum rank, its first rank's price and whether it sells ranks past the maximum. */
export const WARES: Readonly<Record<string, { maxRank: number; baseCost: number; endless: boolean }>> = {
  strength: { maxRank: 10, baseCost: 100, endless: true },
  dexterity: { maxRank: 10, baseCost: 100, endless: true },
  vitality: { maxRank: 10, baseCost: 100, endless: true },
  energy: { maxRank: 10, baseCost: 100, endless: true },
  goldFind: { maxRank: 10, baseCost: 100, endless: true },
  magicFind: { maxRank: 10, baseCost: 150, endless: true },
  damageReduced: { maxRank: 5, baseCost: 250, endless: true },
  replenish: { maxRank: 5, baseCost: 150, endless: true },
  rerolls: { maxRank: 3, baseCost: 300, endless: false },
  skips: { maxRank: 3, baseCost: 200, endless: false },
  banishes: { maxRank: 3, baseCost: 300, endless: false },
  resurrect: { maxRank: 2, baseCost: 1000, endless: false },
  frw: { maxRank: 5, baseCost: 150, endless: true },
  fcr: { maxRank: 5, baseCost: 200, endless: true },
  sellPrice: { maxRank: 5, baseCost: 100, endless: true },
  potions: { maxRank: 5, baseCost: 150, endless: true },
  experience: { maxRank: 5, baseCost: 250, endless: true },
  firePierce: { maxRank: 5, baseCost: 200, endless: true },
  coldPierce: { maxRank: 5, baseCost: 200, endless: true },
  lightningPierce: { maxRank: 5, baseCost: 200, endless: true },
  poisonPierce: { maxRank: 5, baseCost: 200, endless: true },
  physicalPierce: { maxRank: 5, baseCost: 200, endless: true },
  mercLife: { maxRank: 5, baseCost: 200, endless: true },
  mercResist: { maxRank: 5, baseCost: 200, endless: true },
  mercDefense: { maxRank: 5, baseCost: 200, endless: true },
};

/** Each of Charsi's wares the hero holds a rank of: its ranks to the maximum, then those past it, e.g. `[5, 40]`. */
export type CharsiRanks = Partial<Record<string, [whole: number, extra: number]>>;

/** meta.ts COST_GROWTH: rank r + 1 costs baseCost (r + 1)^this. */
const COST_GROWTH = 1.5;
/** meta.ts EXTRA_COST_STEP: the kth rank past the maximum costs the last rank's price times (1 + k / this)². */
const EXTRA_COST_STEP = 4;

/** meta.ts powerUpCost: rank `rank + 1` of `id`'s price. */
export const wareRankCost = (id: string, rank: number) => Math.round((WARES[id].baseCost * Math.pow(rank + 1, COST_GROWTH)) / 10) * 10;
/** meta.ts extraRankCost: the kth rank past `id`'s maximum's price. */
export const wareExtraCost = (id: string, k: number) => Math.round((wareRankCost(id, WARES[id].maxRank - 1) * (1 + k / EXTRA_COST_STEP) ** 2) / 10) * 10;

/** Each ware's price for 0 to MAX_EXTRA_RANKS ranks past its maximum, worked out once a ware. */
const ladders = new Map<string, number[]>();
function extraLadder(id: string) {
  let ladder = ladders.get(id);
  if (!ladder) {
    ladder = [0];
    for (let k = 1; k <= MAX_EXTRA_RANKS; k++) ladder.push(ladder[k - 1] + wareExtraCost(id, k));
    ladders.set(id, ladder);
  }
  return ladder;
}

/** What `whole` ranks of `id` and `extra` past its maximum cost in all. */
export function wareGold(id: string, [whole, extra]: readonly [number, number]) {
  let gold = 0;
  for (let r = 0; r < whole; r++) gold += wareRankCost(id, r);
  return gold + extraLadder(id)[Math.max(0, Math.min(MAX_EXTRA_RANKS, extra))];
}

/** What every rank `ranks` names costs in all. */
export const charsiGold = (ranks: CharsiRanks) => Object.entries(ranks).reduce((gold, [id, r]) => gold + (r && WARES[id] ? wareGold(id, r) : 0), 0);

/**
 * A record's `charsiRanks` as sent, or null when malformed: each known ware's ranks a whole number to its maximum, and
 * ranks past it only on a ware at its maximum that sells them. A ware this service doesn't know (a later build's) is
 * left out, so it neither refuses the run nor counts.
 */
export function readCharsiRanks(raw: unknown): CharsiRanks | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const out: CharsiRanks = {};
  for (const [id, v] of Object.entries(raw)) {
    if (!Object.hasOwn(WARES, id)) continue;
    const ware = WARES[id];
    if (!Array.isArray(v) || v.length !== 2) return null;
    const [whole, extra] = v;
    if (!Number.isInteger(whole) || whole < 0 || whole > ware.maxRank) return null;
    if (!Number.isInteger(extra) || extra < 0 || extra > MAX_EXTRA_RANKS) return null;
    if (extra > 0 && (!ware.endless || whole < ware.maxRank)) return null;
    out[id] = [whole, extra];
  }
  return out;
}
