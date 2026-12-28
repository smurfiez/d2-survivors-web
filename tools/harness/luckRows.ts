/**
 * The luck measure's rows (HOR-8158, tools/harness/luck.ts): what an honest Terror run finds of rare and better items a
 * minute, by tier and Magic Find, read off the depth test's runs, for the replay service's luck baseline
 * (online/src/replayRules.ts luckBaseline).
 */
import type { RunRecord } from './summary.ts';

/** The rarities the server's luck reading counts (online/src/replays.ts LUCKY): rare and better. */
export const LUCKY = new Set(['rare', 'set', 'unique', 'runeword']);

/** A save with Charsi's Magic Find ranks taken off, so the measure sets her Magic Find by her gear and ?mf alone. */
export function withoutMagicFindRanks<T extends { ranks?: Record<string, number>; extraRanks?: Record<string, number> }>(save: T): T {
  const out = structuredClone(save);
  out.ranks = { ...out.ranks, magicFind: 0 };
  if (out.extraRanks) out.extraRanks = { ...out.extraRanks, magicFind: 0 };
  return out;
}

/** One run of the measure. */
export interface LuckRow {
  cls: string;
  archetype: string;
  tier: number;
  seed: number;
  /** The Magic Find the server reads off her save (her gear and charms, plus ?mf as if worn): not the tier's own. */
  magicFind: number;
  /** --power: monsters took this many times her damage (1: her kit's own). */
  power?: number;
  /** --uber: the uber's tier it played (depthRows.ts UBER_ARMS), none for an act's. */
  uber?: string;
  /** --god: monsters' blows did nothing. */
  god?: boolean;
  error?: string;
  /** World minutes in the tier, from its start to its boss's fall, her last death or its 10 minutes. */
  minutes: number;
  /** Rare and better items that fell in the tier (each floor item the game rolled: what an honest player can pick up). */
  rare: number;
  /** Every item that fell in the tier. */
  items: number;
  kills: number;
  outcome: string;
}

/** A depth run's record as a row: the first tier's minutes and what fell in it. */
export function luckRowOf(meta: { cls: string; archetype: string; tier: number; seed: number; magicFind: number; power?: number; uber?: string; god?: boolean }, r: RunRecord & Record<string, any>): LuckRow {
  const tier = (r.tiers ?? [])[0];
  if (r.error || !tier) return { ...meta, error: r.error ?? 'no tier', minutes: 0, rare: 0, items: 0, kills: 0, outcome: 'error' };
  const inTier = ((r.sales ?? []) as unknown[][]).filter((s) => Number(s[2]) > 0 && Number(s[0]) >= tier.start && Number(s[0]) <= tier.end + 1);
  return {
    ...meta,
    minutes: (tier.end - tier.start) / 60,
    rare: inTier.filter((s) => LUCKY.has(String(s[4]))).length,
    items: inTier.length,
    kills: tier.kills ?? 0,
    outcome: tier.outcome ?? 'over',
  };
}
