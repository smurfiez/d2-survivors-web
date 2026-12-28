import { installedClasses } from './classes/warlockInstalled.ts';
import type { ClassName } from './classes/kit.ts';
import type { GearMana } from './items.ts';
import { lentManaPercent } from './life.ts';
import type { Player } from './types.ts';
import { CLASS_ATTRIBUTES } from './upgrades.ts';

/**
 * The hero's maximum mana, D2's way (HOR-540), which the blue globe prints. Here skills cast on their own and never
 * draw on it, so the globe is always full: the number is what a D2 hero of her class, level, Energy and gear would have.
 *
 * A D2 character starts with her class's Energy in mana, gains ManaPerLevel every level and ManaPerMagic for every
 * point of Energy past the class's (the run's points, Charsi's and gear's), both in fourths of a point; gear's "+N to
 * Mana" adds as it is, and "Increase Maximum Mana N%" raises it all. D2's own numbers, not LIFE_SCALE's.
 */

/** charstats.txt (LoD 1.14): ManaPerLevel and ManaPerMagic, in fourths. */
const CHARSTATS = installedClasses<Record<ClassName, { manaPerLevel: number; manaPerMagic: number }>>({
  warlock: { manaPerLevel: 6, manaPerMagic: 8 },
  amazon: { manaPerLevel: 6, manaPerMagic: 6 },
  assassin: { manaPerLevel: 6, manaPerMagic: 7 },
  barbarian: { manaPerLevel: 4, manaPerMagic: 4 },
  druid: { manaPerLevel: 8, manaPerMagic: 8 },
  necromancer: { manaPerLevel: 8, manaPerMagic: 8 },
  paladin: { manaPerLevel: 6, manaPerMagic: 6 },
  sorceress: { manaPerLevel: 8, manaPerMagic: 8 },
});

/**
 * D2's maximum mana for a hero of `cls` at `level` with `energy` (all of it, the class's included) and `gear`'s mana:
 * Increase Maximum Mana is a share of her own, not of gear's +Mana (itemstatcost.txt op 11, of the base stat, HOR-732).
 */
export function maxMana(cls: ClassName, level: number, energy: number, gear: Pick<GearMana, 'mana' | 'percent'> = { mana: 0, percent: 0 }): number {
  const start = CLASS_ATTRIBUTES[cls].energy;
  const { manaPerLevel, manaPerMagic } = CHARSTATS[cls];
  const own = start + ((level - 1) * manaPerLevel + Math.max(0, energy - start) * manaPerMagic) / 4;
  return Math.floor(own * (1 + gear.percent / 100)) + gear.mana;
}

/**
 * Her maximum mana now, as the blue globe prints it and Energy Shield spends it (Player.manaMax): maxMana with what
 * skills lend (life.ts lendMana) beside gear's Increase Maximum Mana.
 */
export function heroMaxMana(player: Player, energy: number, gear: Pick<GearMana, 'mana' | 'percent'>): number {
  return maxMana(player.cls, player.level, energy, { mana: gear.mana, percent: gear.percent + lentManaPercent(player) });
}
