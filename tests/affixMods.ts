// An item's rolled affixes as their first mods. An affix's other mods follow its first (items.ts pickAffix): an
// element's or poison's max damage after its min (HOR-227, HOR-235), res-all's lightning, cold and poison resistances
// at its fire's value (HOR-258), group 111's Enhanced Damage after its Attack Rating (HOR-232), and HOR-313's pairs:
// group 8's Faster Block Rate after its block, group 25's Attack Rating after its Light Radius, of the Elephant's mana a
// level after its life a level; and Trump's Attack Rating a level after its Maximum Damage a level (HOR-1023). A rare's
// affixes are stored so that no affix's last mod meets the next one's first where one affix pairs those two stats
// (items.ts readableOrder, HOR-922).
import type { Item, Mod } from '../src/game/items.ts';

export const ADDED_MIN = new Set(['fireMinDamage', 'coldMinDamage', 'lightningMinDamage', 'poisonMinDamage']);
export const ADDED_MAX = new Set(['fireMaxDamage', 'coldMaxDamage', 'lightningMaxDamage', 'poisonMaxDamage']);
const RES_ALL = ['lightningResist', 'coldResist', 'poisonResist'];
// An affix's two mods: its first, then the second right after it.
const PAIRS: [first: string, second: string][] = [
  ['attackRatingPoints', 'enhancedDamage'],
  ['block', 'fasterBlock'],
  ['lightRadius', 'attackRatingPoints'],
  ['lightRadius', 'attackRating'],
  ['lifePerLevel', 'manaPerLevel'],
  ['maxDamagePerLevel', 'attackRatingPerLevel'],
];

/** Each rolled affix's first mod (no base or automagic mods). */
export function affixMods(item: Item): Mod[] {
  const mods = item.mods.filter((mod) => !mod.implicit && !mod.auto);
  const out: Mod[] = [];
  for (let i = 0; i < mods.length; i++) {
    const mod = mods[i];
    out.push(mod);
    if (ADDED_MIN.has(mod.stat) && ADDED_MAX.has(mods[i + 1]?.stat)) i++;
    else if (mod.stat === 'fireResist' && RES_ALL.every((stat, k) => mods[i + 1 + k]?.stat === stat && mods[i + 1 + k].value === mod.value)) i += 3;
    else if (PAIRS.some(([first, second]) => mod.stat === first && mods[i + 1]?.stat === second)) i++;
  }
  return out;
}
