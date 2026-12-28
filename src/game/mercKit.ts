// The harness's endgame kit for the mercenary (HOR-2609, ?mercgear=endgame, matrix.ts --merc-gear endgame): the D2
// uniques players put on a hireling for the Terror tiers, so a run measures him as a player gears him. The career's bot
// never dresses him (driver.ts), and he fought the tiers bare. Each piece is one he meets at level 90 (D2's
// requirements against his row: mercGear.ts), rolled at item level 99.
import type { ClassName } from './classes/kit.ts';
import type { MercType } from './hire.ts';
import { makeUnique, type Item } from './items.ts';
import type { MercSlot } from './mercGear.ts';

type Piece = { name: string; base: string };

const VISAGE: Piece = { name: "Andariel's Visage", base: 'Demonhead' };
const SHAFTSTOP: Piece = { name: 'Shaftstop', base: 'Mesh Armor' };

/**
 * Each type's kit by his picks: the Rogue's Windforce, the Desert Mercenary's Reaper's Toll, the Iron Wolf's Djinn Slayer
 * and Tiamat's Rebuke (Lightsabre's 136 Dexterity and Stormshield's 156 Strength are past his row at 90), the
 * Barbarian's Lightsabre and Azurewrath with Frenzy, else The Grandfather; the Frost Grump's Death Cleaver (HOR-9101);
 * Andariel's Visage and Shaftstop on every one.
 */
export function mercKit(type: MercType, picks: readonly string[]): Partial<Record<MercSlot, Piece>> {
  const worn = { head: VISAGE, body: SHAFTSTOP };
  switch (type) {
    case 'rogue':
      return { ...worn, weapon: { name: 'Windforce', base: 'Hydra Bow' } };
    case 'desert':
      return { ...worn, weapon: { name: "The Reaper's Toll", base: 'Thresher' } };
    case 'ironWolf':
      return { ...worn, weapon: { name: 'Djinn Slayer', base: 'Ataghan' }, shield: { name: "Tiamat's Rebuke", base: 'Dragon Shield' } };
    case 'barbarian':
      return picks.includes('frenzy')
        ? { ...worn, weapon: { name: 'Lightsabre', base: 'Phase Blade' }, shield: { name: 'Azurewrath', base: 'Phase Blade' } }
        : { ...worn, weapon: { name: 'The Grandfather', base: 'Colossus Blade' } };
    case 'frostGrump':
      return { ...worn, weapon: { name: 'Death Cleaver', base: 'Berserker Axe' } };
  }
}

/**
 * The jewellery the merc ladder dresses him in (HOR-8679, `--merc rogue+jewels`): the rings and amulet players give a
 * hireling, at item level 99. Each works on him from its Required Level (Raven Frost 45, Bul-Kathos' Wedding Band 58,
 * Highlord's Wrath 65), so the early stages measure what a low hireling gets of them: nothing.
 */
export const MERC_JEWELS: Record<'ring1' | 'ring2' | 'amulet', Piece> = {
  ring1: { name: 'Raven Frost', base: 'Ring' },
  ring2: { name: "Bul-Kathos' Wedding Band", base: 'Ring' },
  amulet: { name: "Highlord's Wrath", base: 'Amulet' },
};

/** MERC_JEWELS made, for one hireling. */
export const mercJewels = (): Partial<Record<MercSlot, Item>> => Object.fromEntries(Object.entries(MERC_JEWELS).map(([slot, piece]) => [slot, makeUnique(piece, 99, 99)]));

/** The save's part ?mercgear touches: each class's mercs, the one fighting and his record's worn items. */
type KitSave = { mercs?: Partial<Record<ClassName, { active?: MercType; hired?: Partial<Record<MercType, { picks?: readonly string[]; worn?: Partial<Record<MercSlot, Item>> }>> }>> };

/** ?mercgear=endgame: `cls`'s fighting merc dressed in mercKit's uniques, over whatever he wore. False with none hired. */
export function debugMercGear(save: KitSave, cls: ClassName): boolean {
  const mercs = save.mercs?.[cls];
  const type = mercs?.active;
  const record = type ? mercs?.hired?.[type] : undefined;
  if (!type || !record) return false;
  const kit = mercKit(type, record.picks ?? []);
  record.worn = Object.fromEntries(Object.entries(kit).map(([slot, piece]) => [slot, makeUnique(piece, 99, 99)]));
  return true;
}
