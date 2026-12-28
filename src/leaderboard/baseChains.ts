// The bases Upgrade at Charsi's Forge climbs (HOR-6256, docs/design/2026-11-03-tempering.md "Upgrade: a stronger base"):
// each weapon's and armour's normal, exceptional and elite versions (weapons.txt and armor.txt NormCode, UberCode and
// UltraCode), by the game's base names: items.ts GAMBLE_CHAINS, then the classes' own bases (the Amazon's bows, spears
// and javelins, the Necromancer's heads, the Paladin's shields, the Barbarian's helms, the Druid's pelts). The Barbarian's
// helms and the Druid's pelts are the gamble's too since HOR-8935, and stay here among the classes' own: the craft deals
// its first pick's bases from a seed in this order (craft.ts craftBases). The game and the leaderboard service read them
// alike; tests/baseChains.test.ts holds them to the game's base table. No ring, amulet, charm or jewel has one.
const CHAINS = `
  Hand Axe/Hatchet/Tomahawk
  Axe/Cleaver/Small Crescent
  Double Axe/Twin Axe/Ettin Axe
  Military Pick/Crowbill/War Spike
  War Axe/Naga/Berserker Axe
  Large Axe/Military Axe/Feral Axe
  Broad Axe/Bearded Axe/Silver-edged Axe
  Battle Axe/Tabar/Decapitator
  Great Axe/Gothic Axe/Champion Axe
  Giant Axe/Ancient Axe/Glorious Axe
  Club/Cudgel/Truncheon
  Spiked Club/Barbed Club/Tyrant Club
  Mace/Flanged Mace/Reinforced Mace
  Morning Star/Jagged Star/Devil Star
  Flail/Knout/Scourge
  War Hammer/Battle Hammer/Legendary Mallet
  Maul/War Club/Ogre Maul
  Great Maul/Martel de Fer/Thunder Maul
  Short Sword/Gladius/Falcata
  Scimitar/Cutlass/Ataghan
  Sabre/Shamshir/Elegant Blade
  Falchion/Tulwar/Hydra Edge
  Crystal Sword/Dimensional Blade/Phase Blade
  Broad Sword/Battle Sword/Conquest Sword
  Long Sword/Rune Sword/Cryptic Sword
  War Sword/Ancient Sword/Mythical Sword
  Two-Handed Sword/Espandon/Legend Sword
  Claymore/Dacian Falx/Highland Blade
  Giant Sword/Tusk Sword/Balrog Blade
  Bastard Sword/Gothic Sword/Champion Sword
  Flamberge/Zweihander/Colossus Sword
  Great Sword/Executioner Sword/Colossus Blade
  Dagger/Poignard/Bone Knife
  Dirk/Rondel/Mithril Point
  Kris/Cinquedeas/Fanged Knife
  Blade/Stiletto/Legend Spike
  Spear/War Spear/Hyperion Spear
  Trident/Fuscina/Stygian Pike
  Brandistock/War Fork/Mancatcher
  Spetum/Yari/Ghost Spear
  Pike/Lance/War Pike
  Bardiche/Lochaber Axe/Ogre Axe
  Voulge/Bill/Colossus Voulge
  Scythe/Battle Scythe/Thresher
  Poleaxe/Partizan/Cryptic Axe
  Halberd/Bec-de-Corbin/Great Poleaxe
  War Scythe/Grim Scythe/Giant Thresher
  Short Bow/Edge Bow/Spider Bow
  Hunter's Bow/Razor Bow/Blade Bow
  Long Bow/Cedar Bow/Shadow Bow
  Composite Bow/Double Bow/Great Bow
  Short Battle Bow/Short Siege Bow/Diamond Bow
  Long Battle Bow/Large Siege Bow/Crusader Bow
  Short War Bow/Rune Bow/Ward Bow
  Long War Bow/Gothic Bow/Hydra Bow
  Light Crossbow/Arbalest/Pellet Bow
  Crossbow/Siege Crossbow/Gorgon Crossbow
  Heavy Crossbow/Ballista/Colossus Crossbow
  Repeating Crossbow/Chu-Ko-Nu/Demon Crossbow
  Cap/War Hat/Shako
  Skull Cap/Sallet/Hydraskull
  Helm/Casque/Armet
  Full Helm/Basinet/Giant Conch
  Great Helm/Winged Helm/Spired Helm
  Crown/Grand Crown/Corona
  Mask/Death Mask/Demonhead
  Quilted Armor/Ghost Armor/Dusk Shroud
  Leather Armor/Serpentskin Armor/Wyrmhide
  Hard Leather Armor/Demonhide Armor/Scarab Husk
  Studded Leather/Trellised Armor/Wire Fleece
  Ring Mail/Linked Mail/Diamond Mail
  Scale Mail/Tigulated Mail/Loricated Mail
  Chain Mail/Mesh Armor/Boneweave
  Breast Plate/Cuirass/Great Hauberk
  Splint Mail/Russet Armor/Balrog Skin
  Plate Mail/Templar Coat/Hellforge Plate
  Field Plate/Sharktooth Armor/Kraken Shell
  Gothic Plate/Embossed Plate/Lacquered Plate
  Full Plate Mail/Chaos Armor/Shadow Plate
  Ancient Armor/Ornate Plate/Sacred Armor
  Light Plate/Mage Plate/Archon Plate
  Buckler/Defender/Heater
  Small Shield/Round Shield/Luna
  Large Shield/Scutum/Hyperion
  Kite Shield/Dragon Shield/Monarch
  Tower Shield/Pavise/Aegis
  Gothic Shield/Ancient Shield/Ward
  Leather Gloves/Demonhide Gloves/Bramble Mitts
  Heavy Gloves/Sharkskin Gloves/Vampirebone Gloves
  Chain Gloves/Heavy Bracers/Vambraces
  Light Gauntlets/Battle Gauntlets/Crusader Gauntlets
  Gauntlets/War Gauntlets/Ogre Gauntlets
  Boots/Demonhide Boots/Wyrmhide Boots
  Heavy Boots/Sharkskin Boots/Scarabshell Boots
  Chain Boots/Mesh Boots/Boneweave Boots
  Light Plated Boots/Battle Boots/Mirrored Boots
  Greaves/War Boots/Myrmidon Greaves
  Sash/Demonhide Sash/Spiderweb Sash
  Light Belt/Sharkskin Belt/Vampirefang Belt
  Belt/Mesh Belt/Mithril Coil
  Heavy Belt/Battle Belt/Troll Belt
  Plated Belt/War Belt/Colossus Girdle
  Bone Helm/Grim Helm/Bone Visage
  Bone Shield/Grim Shield/Troll Nest
  Spiked Shield/Barbed Shield/Blade Barrier
  Throwing Knife/Battle Dart/Flying Knife
  Throwing Axe/Francisca/Flying Axe
  Balanced Knife/War Dart/Winged Knife
  Balanced Axe/Hurlbat/Winged Axe
  Javelin/War Javelin/Hyperion Javelin
  Pilum/Great Pilum/Stygian Pilum
  Short Spear/Simbilan/Balrog Spear
  Glaive/Spiculum/Ghost Glaive
  Throwing Spear/Harpoon/Winged Harpoon
  Katar/Quhab/Suwayyah
  Wrist Blade/Wrist Spike/Wrist Sword
  Hatchet Hands/Fascia/War Fist
  Cestus/Hand Scythe/Battle Cestus
  Claws/Greater Claws/Feral Claws
  Blade Talons/Greater Talons/Runic Talons
  Scissors Katar/Scissors Quhab/Scissors Suwayyah
  Circlet/Tiara/Diadem
  Coronet/Tiara/Diadem
  Eagle Orb/Glowing Orb/Heavenly Stone
  Sacred Globe/Crystalline Globe/Eldritch Orb
  Smoked Sphere/Cloudy Sphere/Demon Heart
  Clasped Orb/Sparkling Ball/Vortex Orb
  Jared's Stone/Swirling Crystal/Dimensional Shard
  Short Staff/Jo Staff/Walking Stick
  Long Staff/Quarterstaff/Stalagmite
  Gnarled Staff/Cedar Staff/Elder Staff
  Battle Staff/Gothic Staff/Shillelagh
  War Staff/Rune Staff/Archon Staff
  Wand/Burnt Wand/Polished Wand
  Yew Wand/Petrified Wand/Ghost Wand
  Bone Wand/Tomb Wand/Lich Wand
  Grim Wand/Grave Wand/Unearthed Wand
  Scepter/Rune Scepter/Mighty Scepter
  Grand Scepter/Holy Water Sprinkler/Seraph Rod
  War Scepter/Divine Scepter/Caduceus
  Stag Bow/Ashwood Bow/Matriarchal Bow
  Reflex Bow/Ceremonial Bow/Grand Matron Bow
  Maiden Spear/Ceremonial Spear/Matriarchal Spear
  Maiden Pike/Ceremonial Pike/Matriarchal Pike
  Maiden Javelin/Ceremonial Javelin/Matriarchal Javelin
  Preserved Head/Mummified Trophy/Minion Skull
  Zombie Head/Fetish Trophy/Hellspawn Skull
  Unraveller Head/Sexton Trophy/Overseer Skull
  Gargoyle Head/Cantor Trophy/Succubus Skull
  Demon Head/Hierophant Trophy/Bloodlord Skull
  Targe/Akaran Targe/Sacred Targe
  Rondache/Akaran Rondache/Sacred Rondache
  Heraldic Shield/Protector Shield/Kurast Shield
  Aerin Shield/Gilded Shield/Zakarum Shield
  Crown Shield/Royal Shield/Vortex Shield
  Jawbone Cap/Jawbone Visor/Carnage Helm
  Fanged Helm/Lion Helm/Fury Visor
  Horned Helm/Rage Mask/Destroyer Helm
  Assault Helmet/Savage Helmet/Conqueror Crown
  Avenger Guard/Slayer Guard/Guardian Crown
  Wolf Head/Alpha Helm/Blood Spirit
  Hawk Helm/Griffon Headdress/Sun Spirit
  Antlers/Hunter's Guise/Earth Spirit
  Falcon Mask/Sacred Feathers/Sky Spirit
  Spirit Mask/Totemic Mask/Dream Spirit
`;

/** Each chain, normal first: [normal, exceptional, elite]. */
export const BASE_CHAINS: readonly (readonly [string, string, string])[] = CHAINS.trim()
  .split('\n')
  .map((line) => line.trim().split('/') as [string, string, string]);

/** Each base's place in its chain: 0 normal, 1 exceptional, 2 elite. A base in two chains (the Tiara) has one place. */
const PLACES = new Map<string, { chain: readonly [string, string, string]; tier: number }>();
for (const chain of BASE_CHAINS) chain.forEach((name, tier) => PLACES.has(name) || PLACES.set(name, { chain, tier }));

/**
 * Chains the game adds after the classic ones: the Warlock's grimoires in his playtest (HOR-4429, items.ts). Last, so
 * the classic chains keep their places in the craft's seeded deal. The leaderboard service adds none.
 */
export function addBaseChains(chains: readonly (readonly [string, string, string])[]) {
  for (const chain of chains) {
    if (BASE_CHAINS.some((c) => c[0] === chain[0])) continue;
    (BASE_CHAINS as (readonly [string, string, string])[]).push(chain);
    chain.forEach((name, tier) => PLACES.has(name) || PLACES.set(name, { chain, tier }));
  }
}

/** The base's tier in its chain (0 normal, 1 exceptional, 2 elite), or null for one with none (a ring, a quest item...). */
export const baseTier = (base: string): number | null => PLACES.get(base)?.tier ?? null;

/** The base `steps` up the chain from `base`, or null past its elite or for a base with no chain. */
export function baseUp(base: string, steps: number): string | null {
  const place = PLACES.get(base);
  if (!place || steps < 0 || place.tier + steps > 2) return null;
  return place.chain[place.tier + steps];
}
