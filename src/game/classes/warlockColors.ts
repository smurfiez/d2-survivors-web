// HOR-4429. Only Warlock casts request these private names. The preview creates
// them in memory. An absent variant always falls back to the original art.
import type { World } from '../types.ts';
import { warlockInstalled } from './warlockInstalled.ts';
import { privateName, spellSheets, type SpellSheet } from './warlockSpellSheets.ts';

export { colorSpell, privateName, spellSheets, type SpellSheet } from './warlockSpellSheets.ts';

const enabled = warlockInstalled && (typeof location === 'undefined' || !new URLSearchParams(location.search).has('plainSpells'));
export const warlockColors = (w: World) => enabled && w.player.cls === 'warlock';

export function spellArt(w: World, key: SpellSheet) {
  const name = privateName(key);
  return warlockColors(w) && w.art.missiles[name] ? name : spellSheets[key][0];
}
