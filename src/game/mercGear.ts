// The mercenary's gear (HOR-1682, docs/design/2026-10-21-mercenaries.md §5): D2's four hireling slots, each type's item
// kinds from hireling.txt's WType through itemtypes.txt's tree, and D2's requirements read against him. Beside them an
// amulet and two rings (HOR-8679, the owner, 26 Nov: "Rings and amulet"), which no D2 hireling wears: any amulet and any
// ring, worn and counted as his other gear is.
//
//  - The kinds: the Rogue's bows (no crossbows, D2R 2.4's Amazon bows too), the Desert Mercenary's polearms and spears
//    (javelins count, as itemtypes.txt files them under spears), the Iron Wolf's one-handed swords and a shield, the
//    Barbarian's swords with a second one-handed one in the left hand (D2R 2.4's Frenzy Barbarian), the Frost Grump's
//    axes, maces and clubs with a second one-handed one in the left hand and no shield (HOR-9101; the second weapon
//    HOR-9179, the owner, 7 Dec: "feels weird to have the left hand empty"). The Rogue's left hand takes Arrows, a bow's
//    quiver, which D2's hireling.txt gives her none of (HOR-9426, the owner, 14 Dec: "quiver d2s is like an offhand.
//    act1 merc should be able to use it."): beside her bow as the hero's, never Bolts. Any helm and any body armor. No class items, as in D2, but for the
//    Rogue's Amazon bows and the Frost Grump's Druid pelts.
//  - The requirements: D2's Required Level, Strength and Dexterity (items.ts itemNeeds) against his level and his
//    Strength and Dexterity, his gear's included. Unmet gear may be worn: it reads red and gives nothing until he meets
//    it (HOR-451's rule, kept off for the hero, on for him with Strength and Dexterity added).
import { gearTotals, isItemType, itemKind, itemNeeds, levelledTotals, wornSlot, type EquipSlot, type Item, type Wearer, type WornType } from './items.ts';
import type { HirelingSlot, HirelingType } from './hirelingArt.ts';
import type { DollSlot, GearOwner, PaperDoll } from './paperDoll.ts';

/** His slots, by the hero's names for them: the right hand, the helm, the body armor, the left hand, the amulet and two rings. */
export type MercSlot = 'weapon' | 'head' | 'body' | 'shield' | 'amulet' | 'ring1' | 'ring2';

export const MERC_SLOTS: readonly MercSlot[] = ['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2'];

/** D2's four, each with its rectangle in inventory.txt's Hireling2 row (hirelings.json `slots`). */
export const HIRELING_SLOT: Partial<Record<MercSlot, HirelingSlot>> = { weapon: 'rightArm', head: 'head', body: 'torso', shield: 'leftArm' };

/**
 * The amulet's and the rings' boxes on D2's hireling panel (HOR-8679), which has none, by the hero's inventory's own
 * (inventory.txt's neck, rHand and lHand; the two panels share the four big slots' places): the amulet where it lies
 * right of the helm; the rings at their x, in the gaps between the weapon and the armour and between the armour and the
 * shield, their bottoms level with the armour's (y 159), as the hero's rings flank her lower body (the owner, 26 Nov:
 * lower, they sat on the name's bar).
 */
export const JEWEL_SLOTS: Record<'amulet' | 'ring1' | 'ring2', [x: number, y: number, width: number, height: number]> = {
  amulet: [209, 35, 23, 24],
  ring1: [95, 135, 23, 24],
  ring2: [209, 135, 23, 24],
};

/** His doll's slots on the plain character screen's grid, as the hero's are laid out (paperDoll.ts HERO_SLOTS). */
export const MERC_DOLL_SLOTS: readonly DollSlot[] = [
  { slot: 'weapon', label: 'Weapon', col: 1, row: 1, w: 2, h: 4 },
  { slot: 'head', label: 'Helm', col: 4, row: 1, w: 2, h: 2 },
  { slot: 'body', label: 'Armor', col: 4, row: 3, w: 2, h: 3 },
  { slot: 'shield', label: 'Shield', col: 7, row: 1, w: 2, h: 4 },
  { slot: 'amulet', label: 'Amulet', col: 6, row: 2, w: 1, h: 1 },
  { slot: 'ring1', label: 'Ring', col: 3, row: 6, w: 1, h: 1 },
  { slot: 'ring2', label: 'Ring', col: 6, row: 6, w: 1, h: 1 },
];

/** His owner id on the hand and the paper doll (paperDoll.ts isGearOwner): his type's, in lower case. */
export function mercOwner(type: HirelingType): GearOwner {
  return type.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** The types whose left hand takes a second one-handed weapon of their own kinds: the Barbarian's sword, the Frost Grump's axe, mace or club (HOR-9179). */
const SECOND_WEAPON: readonly HirelingType[] = ['barbarian', 'frostGrump'];

/** The types whose left hand takes their weapon's quiver, its D2 kind (HOR-9426): the Rogue's Arrows, a Bow Quiver. */
const QUIVER_OF: Partial<Record<HirelingType, string>> = { rogue: 'bowq' };

/** Whether `item` is a quiver: Arrows or Bolts (HOR-715). */
const isQuiver = (item: Item | undefined) => item?.type === 'quiver';

/**
 * Whether `type` has a left hand to fill: the Rogue's quiver (HOR-9426), the Iron Wolf's shield, the Barbarian's and
 * the Frost Grump's second weapon.
 */
export const hasLeftHand = (type: HirelingType) => !!QUIVER_OF[type] || type === 'ironWolf' || SECOND_WEAPON.includes(type);

/** A merc type's own weapon, from hireling.txt WType1 and WType2: its D2 kind (itemtypes.txt), one-handed only or either. */
const WEAPONS: Record<HirelingType, { kinds: string[]; oneHanded?: true }> = {
  rogue: { kinds: ['bow'] },
  desert: { kinds: ['pole', 'spea'] },
  ironWolf: { kinds: ['swor'], oneHanded: true },
  barbarian: { kinds: ['swor'] },
  // A beast's swing (HOR-9101 §5): axes, maces and clubs, one- or two-handed.
  frostGrump: { kinds: ['axe', 'mace', 'club'] },
};

/** The one class item a merc takes (D2R 2.4): the Amazon's bows, the Rogue's. */
const CLASS_ITEMS: Partial<Record<HirelingType, string>> = { rogue: 'abow' };

/** Whether `item` is a kind `type` wields in his right hand. */
function isWeapon(type: HirelingType, item: Item) {
  const kind = itemKind(item);
  if (!kind || item.type !== 'weapon') return false;
  if (kind.cls && CLASS_ITEMS[type] !== kind.itype) return false;
  const { kinds, oneHanded } = WEAPONS[type];
  return kinds.some((of) => isItemType(kind.itype, of)) && !(oneHanded && kind.bothHands);
}

/** Whether `item` can sit in `type`'s `slot`. */
export function mercFits(type: HirelingType, item: Item, slot: EquipSlot): boolean {
  const kind = itemKind(item);
  if (!kind) return false;
  if (slot === 'weapon') return isWeapon(type, item);
  // Any amulet and any ring (HOR-8679): neither has a class.
  if (slot === 'amulet') return item.type === 'amulet';
  if (slot === 'ring1' || slot === 'ring2') return item.type === 'ring';
  // The Frost Grump wears the Druid's pelts, animal heads on a beast (HOR-9101 §5).
  if (slot === 'head' && type === 'frostGrump' && item.type === 'head' && isItemType(kind.itype, 'pelt')) return true;
  // No class items in the armour slots: no Primal Helm, pelt, Paladin shield or Necromancer head.
  if (kind.cls) return false;
  if (slot === 'head') return item.type === 'head' && isItemType(kind.itype, 'helm');
  if (slot === 'body') return item.type === 'body' && isItemType(kind.itype, 'tors');
  if (slot !== 'shield') return false;
  // The Rogue's quiver (HOR-9426): her bow's, Arrows, never Bolts, as the hero's goes beside its own kind of weapon.
  if (isQuiver(item)) return !!QUIVER_OF[type] && isItemType(kind.itype, QUIVER_OF[type]);
  if (type === 'ironWolf') return item.type === 'shield' && isItemType(kind.itype, 'shie');
  // The Barbarian's and the Frost Grump's left hand: a second one-handed weapon of his kinds, never a shield.
  return SECOND_WEAPON.includes(type) && isWeapon(type, item) && !kind.bothHands;
}

/** Whether `type` can wear `item` anywhere. */
export function mercCanWear(type: HirelingType, item: Item): boolean {
  return MERC_SLOTS.some((slot) => mercFits(type, item, slot));
}

const bothHands = (item: Item | undefined) => !!item && !!itemKind(item)?.bothHands;

/**
 * Where equipping `item` puts it: a second weapon (the Barbarian's, the Frost Grump's) into the empty left hand beside a
 * one-handed one; a ring
 * on the first free ring, else the first, as the hero's (items.ts equipSlotFor).
 */
export function mercSlotFor(type: HirelingType, item: Item, worn: Partial<Record<EquipSlot, Item>>): EquipSlot {
  if (item.type === 'ring') return !worn.ring1 ? 'ring1' : !worn.ring2 ? 'ring2' : 'ring1';
  if (item.type === 'weapon') {
    const second = worn.weapon && worn.weapon !== item && !worn.shield && !bothHands(worn.weapon) && mercFits(type, item, 'shield');
    return second ? 'shield' : 'weapon';
  }
  // A quest item (HOR-1636) fits no slot (mercFits), so its type is never one asked for here.
  return wornSlot(item.type as WornType);
}

/**
 * What putting `item` on in `slot` takes off besides: nothing beside a two-handed weapon, as in D2, but a quiver, which
 * goes beside its bow (HOR-9426: the Rogue's Arrows; she wields no other weapon a quiver could clash with).
 */
export function mercDisplaced(item: Item, worn: Partial<Record<EquipSlot, Item>>, slot: EquipSlot): EquipSlot[] {
  if (slot === 'weapon' && bothHands(item) && worn.shield && !isQuiver(worn.shield)) return ['shield'];
  if (slot === 'shield' && bothHands(worn.weapon) && !isQuiver(item)) return ['weapon'];
  return [];
}

/** Whether `wearer` meets `item`'s Required Level, Strength and Dexterity. */
export function meets(item: Item, wearer: Wearer): boolean {
  const needs = itemNeeds(item);
  return needs.level <= wearer.level && needs.str <= wearer.strength && needs.dex <= wearer.dexterity;
}

/** What `items` add to Strength and Dexterity at `level` (per-level properties read there). */
function bonus(items: Item[], level: number) {
  let strength = 0;
  let dexterity = 0;
  for (const item of items) {
    const t = levelledTotals(gearTotals({ [item.type === 'ring' ? 'ring1' : item.type === 'quiver' ? 'shield' : item.type]: item }), level);
    strength += t.strength ?? 0;
    dexterity += t.dexterity ?? 0;
  }
  return { strength, dexterity };
}

/**
 * The worn gear that works on him: what he meets with his own Strength and Dexterity (`base`, at his level) and what
 * the working gear adds. An item never meets its own requirement with its own +Strength, as in D2; two that hold each
 * other up only if one meets it alone. In the order of `MERC_SLOTS`, a pass at a time until nothing more wakes.
 */
export function mercActiveGear(worn: Partial<Record<EquipSlot, Item>>, base: Wearer): Partial<Record<EquipSlot, Item>> {
  const active: Partial<Record<EquipSlot, Item>> = {};
  for (let woke = true; woke; ) {
    woke = false;
    const lift = bonus(Object.values(active) as Item[], base.level);
    const wearer = { level: base.level, strength: base.strength + lift.strength, dexterity: base.dexterity + lift.dexterity };
    for (const slot of MERC_SLOTS) {
      const item = worn[slot];
      if (!item || active[slot] || !meets(item, wearer)) continue;
      active[slot] = item;
      woke = true;
    }
  }
  return active;
}

/** His Strength and Dexterity with his working gear's, at his level: what an item box reads against (Wearer). */
export function mercWearer(worn: Partial<Record<EquipSlot, Item>>, base: Wearer): Wearer {
  const lift = bonus(Object.values(mercActiveGear(worn, base)) as Item[], base.level);
  return { level: base.level, strength: base.strength + lift.strength, dexterity: base.dexterity + lift.dexterity };
}

/**
 * `type`'s paper doll for the hand and his panel (paperDoll.ts), owned by `owner`, his worn set `worn` with his own
 * Strength and Dexterity `base`: an item he doesn't meet shows red (active false) and gives nothing.
 */
export function mercDoll(owner: GearOwner, type: HirelingType, worn: Partial<Record<EquipSlot, Item>>, base: Wearer): PaperDoll {
  const working = new Set(Object.values(mercActiveGear(worn, base)));
  const slots = MERC_DOLL_SLOTS.filter((s) => s.slot !== 'shield' || hasLeftHand(type));
  return {
    owner,
    slots,
    fits: (item, slot) => mercFits(type, item, slot),
    canWear: (item) => mercCanWear(type, item),
    slotFor: (item, on) => mercSlotFor(type, item, on),
    displaced: (item, on, slot) => mercDisplaced(item, on, slot),
    active: (item) => working.has(item),
  };
}
