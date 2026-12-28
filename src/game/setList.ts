// D2's set items (HOR-174): setitems.txt's 127 of Diablo II 1.14d, by their D2 names (the string tables', not the
// index's: "Sander's Paragon", not "McAuley's Paragon"), each on its own D2 base, its set (sets.txt, by its D2 name)
// and its lvl, the item level a drop needs, then D2R's Bane's Garments (HOR-9458). Plain data, so the game, the tools and
// the tests read it alike. What each one carries, its own properties, its green bonuses and its set's, is
// itemstats.json's (tools/item-stats.ts): D2's table, but for Bane's, whose rows are the repo's (tools/d2r-items.ts).
import { D2R_SET_ITEMS } from './d2rItems.ts';

export interface SetItemDef {
  name: string;
  /** Its set's D2 name. */
  set: string;
  base: string;
  /** setitems.txt lvl: the item level a drop needs, as a unique's. */
  lvl: number;
  /** setitems.txt rarity: its weight against the other set items of its base (7 for classic's sets, 3 or 1 for LoD's). */
  rarity: number;
}

const st = (name: string, set: string, base: string, lvl: number, rarity = 1): SetItemDef => ({ name, set, base, lvl, rarity });

/** Every set item, set by set in setitems.txt's order: a set's pieces in that order are the order D2 counts them in. */
export const SET_ITEMS: readonly SetItemDef[] = [
  // Civerb's Vestments
  st("Civerb's Ward", "Civerb's Vestments", 'Large Shield', 13, 7),
  st("Civerb's Icon", "Civerb's Vestments", 'Amulet', 13, 7),
  st("Civerb's Cudgel", "Civerb's Vestments", 'Grand Scepter', 13, 7),
  // Hsarus' Defense
  st("Hsarus' Iron Heel", "Hsarus' Defense", 'Chain Boots', 4, 7),
  st("Hsarus' Iron Fist", "Hsarus' Defense", 'Buckler', 4, 7),
  st("Hsarus' Iron Stay", "Hsarus' Defense", 'Belt', 4, 7),
  // Cleglaw's Brace
  st("Cleglaw's Tooth", "Cleglaw's Brace", 'Long Sword', 6, 7),
  st("Cleglaw's Claw", "Cleglaw's Brace", 'Small Shield', 6, 7),
  st("Cleglaw's Pincers", "Cleglaw's Brace", 'Chain Gloves', 6, 7),
  // Iratha's Finery
  st("Iratha's Collar", "Iratha's Finery", 'Amulet', 21, 7),
  st("Iratha's Cuff", "Iratha's Finery", 'Light Gauntlets', 21, 7),
  st("Iratha's Coil", "Iratha's Finery", 'Crown', 21, 7),
  st("Iratha's Cord", "Iratha's Finery", 'Heavy Belt', 21, 7),
  // Isenhart's Armory
  st("Isenhart's Lightbrand", "Isenhart's Armory", 'Broad Sword', 11, 7),
  st("Isenhart's Parry", "Isenhart's Armory", 'Gothic Shield', 11, 7),
  st("Isenhart's Case", "Isenhart's Armory", 'Breast Plate', 11, 7),
  st("Isenhart's Horns", "Isenhart's Armory", 'Full Helm', 11, 7),
  // Vidala's Rig
  st("Vidala's Barb", "Vidala's Rig", 'Long Battle Bow', 19, 7),
  st("Vidala's Fetlock", "Vidala's Rig", 'Light Plated Boots', 19, 7),
  st("Vidala's Ambush", "Vidala's Rig", 'Leather Armor', 19, 7),
  st("Vidala's Snare", "Vidala's Rig", 'Amulet', 19, 7),
  // Milabrega's Regalia
  st("Milabrega's Orb", "Milabrega's Regalia", 'Kite Shield', 23, 7),
  st("Milabrega's Rod", "Milabrega's Regalia", 'War Scepter', 23, 7),
  st("Milabrega's Diadem", "Milabrega's Regalia", 'Crown', 23, 7),
  st("Milabrega's Robe", "Milabrega's Regalia", 'Ancient Armor', 23, 7),
  // Cathan's Traps
  st("Cathan's Rule", "Cathan's Traps", 'Battle Staff', 15, 7),
  st("Cathan's Mesh", "Cathan's Traps", 'Chain Mail', 15, 7),
  st("Cathan's Visage", "Cathan's Traps", 'Mask', 15, 7),
  st("Cathan's Sigil", "Cathan's Traps", 'Amulet', 15, 7),
  st("Cathan's Seal", "Cathan's Traps", 'Ring', 15, 7),
  // Tancred's Battlegear
  st("Tancred's Crowbill", "Tancred's Battlegear", 'Military Pick', 27, 7),
  st("Tancred's Spine", "Tancred's Battlegear", 'Full Plate Mail', 27, 7),
  st("Tancred's Hobnails", "Tancred's Battlegear", 'Boots', 27, 7),
  st("Tancred's Weird", "Tancred's Battlegear", 'Amulet', 27, 7),
  st("Tancred's Skull", "Tancred's Battlegear", 'Bone Helm', 27, 7),
  // Sigon's Complete Steel
  st("Sigon's Gage", "Sigon's Complete Steel", 'Gauntlets', 9, 7),
  st("Sigon's Visor", "Sigon's Complete Steel", 'Great Helm', 9, 7),
  st("Sigon's Shelter", "Sigon's Complete Steel", 'Gothic Plate', 9, 7),
  st("Sigon's Sabot", "Sigon's Complete Steel", 'Greaves', 9, 7),
  st("Sigon's Wrap", "Sigon's Complete Steel", 'Plated Belt', 9, 7),
  st("Sigon's Guard", "Sigon's Complete Steel", 'Tower Shield', 9, 7),
  // Infernal Tools
  st('Infernal Cranium', 'Infernal Tools', 'Cap', 7, 7),
  st('Infernal Torch', 'Infernal Tools', 'Grim Wand', 7, 7),
  st('Infernal Sign', 'Infernal Tools', 'Heavy Belt', 7, 7),
  // Berserker's Arsenal
  st("Berserker's Headgear", "Berserker's Arsenal", 'Helm', 5, 7),
  st("Berserker's Hauberk", "Berserker's Arsenal", 'Splint Mail', 5, 7),
  st("Berserker's Hatchet", "Berserker's Arsenal", 'Double Axe', 5, 7),
  // Death's Disguise
  st("Death's Hand", "Death's Disguise", 'Leather Gloves', 8, 7),
  st("Death's Guard", "Death's Disguise", 'Sash', 8, 7),
  st("Death's Touch", "Death's Disguise", 'War Sword', 8, 7),
  // Angelic Raiment
  st('Angelic Sickle', 'Angelic Raiment', 'Sabre', 17, 7),
  st('Angelic Mantle', 'Angelic Raiment', 'Ring Mail', 17, 7),
  st('Angelic Halo', 'Angelic Raiment', 'Ring', 17, 3),
  st('Angelic Wings', 'Angelic Raiment', 'Amulet', 17, 7),
  // Arctic Gear
  st('Arctic Horn', 'Arctic Gear', 'Short War Bow', 3, 7),
  st('Arctic Furs', 'Arctic Gear', 'Quilted Armor', 3, 7),
  st('Arctic Binding', 'Arctic Gear', 'Light Belt', 3, 7),
  st('Arctic Mitts', 'Arctic Gear', 'Light Gauntlets', 3, 7),
  // Arcanna's Tricks
  st("Arcanna's Sign", "Arcanna's Tricks", 'Amulet', 20),
  st("Arcanna's Deathwand", "Arcanna's Tricks", 'War Staff', 20, 7),
  st("Arcanna's Head", "Arcanna's Tricks", 'Skull Cap', 20, 7),
  st("Arcanna's Flesh", "Arcanna's Tricks", 'Light Plate', 20, 7),
  // Natalya's Odium
  st("Natalya's Totem", "Natalya's Odium", 'Grim Helm', 22, 7),
  st("Natalya's Mark", "Natalya's Odium", 'Scissors Suwayyah', 22, 7),
  st("Natalya's Shadow", "Natalya's Odium", 'Loricated Mail', 22, 7),
  st("Natalya's Soul", "Natalya's Odium", 'Mesh Boots', 22, 7),
  // Aldur's Watchtower
  st("Aldur's Stony Gaze", "Aldur's Watchtower", "Hunter's Guise", 29, 7),
  st("Aldur's Deception", "Aldur's Watchtower", 'Shadow Plate', 29, 7),
  st("Aldur's Rhythm", "Aldur's Watchtower", 'Jagged Star', 29, 7),
  st("Aldur's Advance", "Aldur's Watchtower", 'Battle Boots', 29, 7),
  // Immortal King
  st("Immortal King's Will", 'Immortal King', 'Avenger Guard', 37, 7),
  st("Immortal King's Soul Cage", 'Immortal King', 'Sacred Armor', 37, 7),
  st("Immortal King's Detail", 'Immortal King', 'War Belt', 37, 7),
  st("Immortal King's Forge", 'Immortal King', 'War Gauntlets', 37, 7),
  st("Immortal King's Pillar", 'Immortal King', 'War Boots', 37, 7),
  st("Immortal King's Stone Crusher", 'Immortal King', 'Ogre Maul', 37, 7),
  // Tal Rasha's Wrappings
  st("Tal Rasha's Fine-Spun Cloth", "Tal Rasha's Wrappings", 'Mesh Belt', 26, 7),
  st("Tal Rasha's Adjudication", "Tal Rasha's Wrappings", 'Amulet', 26),
  st("Tal Rasha's Lidless Eye", "Tal Rasha's Wrappings", 'Swirling Crystal', 26, 7),
  st("Tal Rasha's Guardianship", "Tal Rasha's Wrappings", 'Lacquered Plate', 26, 7),
  st("Tal Rasha's Horadric Crest", "Tal Rasha's Wrappings", 'Death Mask', 26, 7),
  // Griswold's Legacy
  st("Griswold's Valor", "Griswold's Legacy", 'Corona', 44, 7),
  st("Griswold's Heart", "Griswold's Legacy", 'Ornate Plate', 44, 7),
  st("Griswold's Redemption", "Griswold's Legacy", 'Caduceus', 44, 7),
  st("Griswold's Honor", "Griswold's Legacy", 'Vortex Shield', 44, 7),
  // Trang-Oul's Avatar
  st("Trang-Oul's Guise", "Trang-Oul's Avatar", 'Bone Visage', 32, 7),
  st("Trang-Oul's Scales", "Trang-Oul's Avatar", 'Chaos Armor', 32, 7),
  st("Trang-Oul's Wing", "Trang-Oul's Avatar", 'Cantor Trophy', 32, 7),
  st("Trang-Oul's Claws", "Trang-Oul's Avatar", 'Heavy Bracers', 32, 7),
  st("Trang-Oul's Girth", "Trang-Oul's Avatar", 'Troll Belt', 32, 7),
  // M'avina's Battle Hymn
  st("M'avina's True Sight", "M'avina's Battle Hymn", 'Diadem', 21, 7),
  st("M'avina's Embrace", "M'avina's Battle Hymn", 'Kraken Shell', 21, 7),
  st("M'avina's Icy Clutch", "M'avina's Battle Hymn", 'Battle Gauntlets', 21, 7),
  st("M'avina's Tenet", "M'avina's Battle Hymn", 'Sharkskin Belt', 21, 7),
  st("M'avina's Caster", "M'avina's Battle Hymn", 'Grand Matron Bow', 21, 7),
  // The Disciple
  st('Telling of Beads', 'The Disciple', 'Amulet', 39),
  st('Laying of Hands', 'The Disciple', 'Bramble Mitts', 39, 7),
  st('Rite of Passage', 'The Disciple', 'Demonhide Boots', 39, 7),
  st('Dark Adherent', 'The Disciple', 'Dusk Shroud', 39, 7),
  st('Credendum', 'The Disciple', 'Mithril Coil', 39, 7),
  // Heaven's Brethren
  st("Dangoon's Teaching", "Heaven's Brethren", 'Reinforced Mace', 55, 7),
  st("Taebaek's Glory", "Heaven's Brethren", 'Ward', 55, 7),
  st("Haemosu's Adamant", "Heaven's Brethren", 'Cuirass', 55, 7),
  st("Ondal's Almighty", "Heaven's Brethren", 'Spired Helm', 55, 7),
  // Orphan's Call
  st("Guillaume's Face", "Orphan's Call", 'Winged Helm', 41, 7),
  st("Wilhelm's Pride", "Orphan's Call", 'Battle Belt', 41, 7),
  st("Magnus' Skin", "Orphan's Call", 'Sharkskin Gloves', 41, 7),
  st("Whitstan's Guard", "Orphan's Call", 'Round Shield', 41, 7),
  // Hwanin's Majesty
  st("Hwanin's Splendor", "Hwanin's Majesty", 'Grand Crown', 28, 7),
  st("Hwanin's Refuge", "Hwanin's Majesty", 'Tigulated Mail', 28, 7),
  st("Hwanin's Blessing", "Hwanin's Majesty", 'Belt', 28, 7),
  st("Hwanin's Justice", "Hwanin's Majesty", 'Bill', 28, 7),
  // Sazabi's Grand Tribute
  st("Sazabi's Cobalt Redeemer", "Sazabi's Grand Tribute", 'Cryptic Sword', 34, 7),
  st("Sazabi's Ghost Liberator", "Sazabi's Grand Tribute", 'Balrog Skin', 34, 7),
  st("Sazabi's Mental Sheath", "Sazabi's Grand Tribute", 'Basinet', 34, 7),
  // Bul-Kathos' Children
  st("Bul-Kathos' Sacred Charge", "Bul-Kathos' Children", 'Colossus Blade', 50, 7),
  st("Bul-Kathos' Tribal Guardian", "Bul-Kathos' Children", 'Mythical Sword', 50, 7),
  // Cow King's Leathers
  st("Cow King's Horns", "Cow King's Leathers", 'War Hat', 20, 7),
  st("Cow King's Hide", "Cow King's Leathers", 'Studded Leather', 20, 7),
  st("Cow King's Hooves", "Cow King's Leathers", 'Heavy Boots', 20, 7),
  // Naj's Ancient Vestige
  st("Naj's Puzzler", "Naj's Ancient Vestige", 'Elder Staff', 43, 7),
  st("Naj's Light Plate", "Naj's Ancient Vestige", 'Hellforge Plate', 43, 7),
  st("Naj's Circlet", "Naj's Ancient Vestige", 'Circlet', 43, 7),
  // Sander's Folly
  st("Sander's Paragon", "Sander's Folly", 'Cap', 20, 3),
  st("Sander's Riprap", "Sander's Folly", 'Heavy Boots', 20, 7),
  st("Sander's Taboo", "Sander's Folly", 'Heavy Gloves', 20, 7),
  st("Sander's Superstition", "Sander's Folly", 'Bone Wand', 20, 7),
  // HOR-9458: D2R's Bane's Garments, on either install (its rows the repo's, tools/d2r-items.ts), after 1.14's.
  ...D2R_SET_ITEMS,
];
