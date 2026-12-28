// Whose gear a paper doll shows (HOR-1690): the hero's, and later her mercenary's (HOR-179's phase 2, D2's hireling
// panel). Each doll is data: its owner, its slots and their rectangles, and the rules for what goes on it. The hand,
// the character screen and Game's gear actions read a doll, never the hero's ten slots directly.
import type { ClassName } from './classes/kit.ts';
import { canEquip, displacedBy, equipSlotFor, fitsSlot, isActive, type EquipSlot, type Item } from './items.ts';

/** Whose gear: the hero's (`'hero'`), or a mercenary's by his own id. */
export type GearOwner = 'hero' | (string & {});
export const HERO: GearOwner = 'hero';

/** A merc's id as a save may carry it: lower case, short, never the hero's. */
const OWNER_ID = /^[a-z][a-z0-9-]{0,31}$/;

/** Whether `value` names an owner a save may keep. */
export function isGearOwner(value: unknown): value is GearOwner {
  return typeof value === 'string' && OWNER_ID.test(value);
}

/** One slot of a doll: its body location and its label, on the panel's grid of cells (col and row from 1). */
export interface DollSlot {
  slot: EquipSlot;
  label: string;
  col: number;
  row: number;
  w: number;
  h: number;
}

/** What goes on a doll, as D2's rules for its owner have it. */
export interface GearRules {
  /** Whether `item` can sit in `slot` (its kind's slot). */
  fits(item: Item, slot: EquipSlot): boolean;
  /** Whether the owner can wear `item` at all; refused, it stays where it was. */
  canWear(item: Item): boolean;
  /** Where equipping `item` puts it, given what's worn. */
  slotFor(item: Item, worn: Partial<Record<EquipSlot, Item>>): EquipSlot;
  /** What putting `item` on in `slot` takes off besides the slot itself (the other hand's, D2's). */
  displaced(item: Item, worn: Partial<Record<EquipSlot, Item>>, slot: EquipSlot): EquipSlot[];
  /** Whether a worn `item` works at the owner's `level` (HOR-451's red while it doesn't). */
  active(item: Item, level: number): boolean;
}

export interface PaperDoll extends GearRules {
  owner: GearOwner;
  slots: readonly DollSlot[];
}

/** The hero's paper doll, laid out like D2's inventory panel on an 8×7 grid of cells. */
export const HERO_SLOTS: readonly DollSlot[] = [
  { slot: 'weapon', label: 'Weapon', col: 1, row: 1, w: 2, h: 4 },
  { slot: 'head', label: 'Helm', col: 4, row: 1, w: 2, h: 2 },
  { slot: 'amulet', label: 'Amulet', col: 6, row: 2, w: 1, h: 1 },
  { slot: 'shield', label: 'Shield', col: 7, row: 1, w: 2, h: 4 },
  { slot: 'body', label: 'Armor', col: 4, row: 3, w: 2, h: 3 },
  { slot: 'gloves', label: 'Gloves', col: 1, row: 6, w: 2, h: 2 },
  { slot: 'ring1', label: 'Ring', col: 3, row: 6, w: 1, h: 1 },
  { slot: 'belt', label: 'Belt', col: 4, row: 6, w: 2, h: 1 },
  { slot: 'ring2', label: 'Ring', col: 6, row: 6, w: 1, h: 1 },
  { slot: 'boots', label: 'Boots', col: 7, row: 6, w: 2, h: 2 },
];

/** `cls`'s own doll: items.ts's rules for the class, as the hero has always worn them. */
export function heroDoll(cls: ClassName): PaperDoll {
  return {
    owner: HERO,
    slots: HERO_SLOTS,
    fits: (item, slot) => fitsSlot(item, slot, cls),
    canWear: (item) => canEquip(item, cls),
    slotFor: (item, worn) => equipSlotFor(item, worn, cls),
    displaced: (item, worn, slot) => displacedBy(item, worn, cls, slot),
    active: (item, level) => isActive(item, level, cls),
  };
}

/** Whose slot `from` is: an origin without an owner (every save before HOR-1690's) is the hero's. */
export function ownerOf(from: { slot: EquipSlot; owner?: GearOwner }): GearOwner {
  return from.owner ?? HERO;
}

/** A slot origin of `owner`'s, as the save keeps it: the hero's without an owner, byte for byte as before. */
export function slotOrigin(slot: EquipSlot, owner: GearOwner = HERO): { slot: EquipSlot; owner?: GearOwner } {
  return owner === HERO ? { slot } : { slot, owner };
}
