import { canEquip, type Item } from './items.ts';
import { keyOf } from './keys.ts';
import type { Save } from './meta.ts';
import type { ClassName } from './classes/kit.ts';

/**
 * New players walked past the inventory for whole acts (HOR-413). The first time a hero picks up gear it can wear, one
 * D2-style line names the key that opens it (on a touch screen, the Character button pulses instead), once a save:
 * no popup, no pause. A player who has worn gear, or opened the inventory, already knows the way and never sees it.
 */
export const INVENTORY_HINT = 'I: inventory';

/**
 * The hint with INVENTORY's key on Options' KEYBOARD (HOR-5672), or the character screen's while it has none; `translate`
 * (lang's tr) puts it in the game's language, as "K: inventory" isn't a line its table has.
 */
export function inventoryHint(translate: (text: string) => string = (text) => text) {
  const key = keyOf('inventory') ?? keyOf('character');
  return !key || key === 'I' ? INVENTORY_HINT : `${key}: ${translate('inventory')}`;
}

/** Whether picking `item` up is the moment for the hint; if so, it's marked shown in `save` (the caller writes it). */
export function inventoryHintDue(save: Save, item: Item, cls: ClassName): boolean {
  if (save.inventoryHinted || !canEquip(item, cls)) return false;
  save.inventoryHinted = true;
  // Gear worn by any hero: the inventory is found already.
  return !Object.values(save.equippedByClass).some((set) => set && Object.values(set).some(Boolean));
}

/** The inventory is open: the way to it is known, so the hint never shows (or stops pulsing). */
export function inventoryFound(save: Save) {
  save.inventoryHinted = true;
}
