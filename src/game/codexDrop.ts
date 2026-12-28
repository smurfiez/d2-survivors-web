// The Horadric Codex's drop (HOR-2581, docs/design/2026-10-23-skill-modifiers.md): a skill modifier point, rare, from
// Normal on, mostly from elites and act bosses. Magic Find raises its chance with D2's diminishing returns for uniques
// (items.ts MF_FACTOR), and each run that found none raises the next one's a little (bad-luck protection), back to the
// start once one drops. Never two in a run.
//
// The targets: the first within the first few hours (most players find it in Normal or Nightmare), all ten a long goal
// that runs into Terror. The chances below are first numbers; the harness's drop log sets them.
import { simRandom } from './simRandom.ts';
import { MF_FACTOR } from './items.ts';
import type { Enemy, World } from './types.ts';

/** A kill's chance at the Codex before Magic Find and bad luck, by the monster's rank. */
export const CODEX_CHANCE: Partial<Record<Enemy['rank'], number>> = {
  // Every champion of a pack, a unique or super unique, and an act boss (5 a run).
  champion: 0.0012,
  boss: 0.004,
  actBoss: 0.012,
};

/** What each run that found no Codex adds to the next one's chance, as a share of it. */
export const CODEX_LUCK_STEP = 0.12;
/** The most bad luck raises it: four times the chance. */
export const CODEX_LUCK_MOST = 4;

/** The run's Codex: the runs before it that found none, and whether this one has (World.codex). */
export interface CodexRun {
  dry: number;
  found: boolean;
  /** Told when it drops, to start the bad-luck count over in the save. */
  onFound?: () => void;
}

/** Magic Find's multiplier on the chance: D2's for uniques, 250 × MF / (250 + MF). */
export const codexMagicFind = (magicFind: number) => 1 + (magicFind > 0 ? (magicFind * MF_FACTOR.unique) / (magicFind + MF_FACTOR.unique) : 0) / 100;

/** Bad luck's multiplier after `dry` runs with none. */
export const codexLuck = (dry: number) => Math.min(CODEX_LUCK_MOST, 1 + CODEX_LUCK_STEP * Math.max(0, dry));

/** A kill of `rank`'s chance at the Codex with `magicFind`, `dry` runs after the last. */
export function codexChance(rank: Enemy['rank'], magicFind: number, dry: number) {
  return (CODEX_CHANCE[rank] ?? 0) * codexMagicFind(magicFind) * codexLuck(dry);
}

/**
 * Whether the kill of `e` drops the run's Codex: not in a run without one (World.codex unset: the camp, the harness's
 * arenas), not twice, and never a summoned monster's. The caller lays it.
 */
export function rollCodex(world: World, e: Enemy, magicFind: number, random = simRandom): boolean {
  const run = world.codex;
  if (!run || run.found || e.summoned) return false;
  if (random() >= codexChance(e.rank, magicFind, run.dry)) return false;
  run.found = true;
  run.onFound?.();
  return true;
}
