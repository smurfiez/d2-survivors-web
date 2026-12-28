import type { ActDef } from './types.ts';

/**
 * Act III, Kurast to Mephisto in six minutes: the Spider Forest and its Spider Cavern, the Great Marsh, the Flayer
 * Jungle and its dungeon, Lower Kurast, the Kurast Bazaar, Upper Kurast, the Kurast Causeway and Travincal, then the
 * Durance of Hate. Each phase brings the monsters levels.txt puts in those areas on Normal, in the variant it uses
 * there (Fetish → Flayer → Soul Killer; Zakarumite → Faithful → Zealot; Sexton → Cantor → Heirophant), and the super
 * uniques arrive about where D2 keeps them, the High Council last: three in Travincal, three by Mephisto's door.
 */
export const act3: ActDef = {
  numeral: 'III',
  name: 'The Infernal Gate',
  zone: 'Spider Forest',
  phases: [
    {
      until: 1,
      zone: 'Spider Forest',
      // Jungle 1: Fetishes with blowguns, Jungle Hunters, Suckers, Thorned Hulks and Cloud Stalkers; spiders from the
      // Spider Cavern under it, as Flame Spiders, the kind Sszark the Burning brings (its Poison Spinners would be another
      // 24 MB look, its Fiends and Giant Lampreys 45 MB more, for a cave you pass by).
      monsters: [
        'fetish2',
        'fetish2',
        'fetishblow2',
        'baboon3',
        'mosquito1',
        { id: 'arach4', weight: 0.7 },
        { id: 'thornhulk1', weight: 0.5 },
        { id: 'foulcrow4', weight: 0.6 },
      ],
    },
    {
      until: 2,
      zone: 'Great Marsh',
      // Jungle 2: Swamp Dwellers spitting fire, Drowned Carcasses, Fetish Shamans with their Fetishes, Gloams, and hulks.
      // Its Bog Creatures and Bramble Hulks are the Swamp Dwellers' and Thorned Hulks' shapes in other colours: each
      // would be a look of its own (18 and 35 MB) next to the Spider Forest's, so the forest's colours carry on.
      monsters: [
        'frogdemon1',
        'frogdemon1',
        'zombie4',
        'zombie4',
        { id: 'thornhulk1', weight: 0.5 },
        { id: 'fetishshaman2', weight: 0.5 },
        { id: 'willowisp1', weight: 0.6 },
      ],
    },
    {
      until: 3,
      zone: 'Flayer Jungle',
      // Jungle 3: Flayers and Soul Killers, their shamans (who raise them), Winged Nightmares, Slime Princes; Undead
      // Flayers from the Flayer Dungeon.
      monsters: [
        'fetish3',
        'fetish3',
        'fetishblow3',
        { id: 'fetishshaman3', weight: 0.6 },
        { id: 'fetish4', weight: 0.5 },
        'vulture4',
        'frogdemon3',
        { id: 'bonefetish3', weight: 0.6 },
      ],
    },
    {
      until: 3.5,
      zone: 'Lower Kurast',
      // Kurast 1.
      monsters: ['zealot1', 'zealot1', 'baboon4', 'sandleaper4', 'vulture3'],
    },
    {
      until: 4,
      zone: 'Kurast Bazaar',
      // Kurast 2: Sextons lead their Faithful. Hell Swarms buzz in the alleys.
      monsters: ['zealot2', 'zealot2', { id: 'cantor1', weight: 0.6 }, 'thornhulk3', { id: 'swarm4', weight: 0.5 }],
    },
    {
      until: 4.5,
      zone: 'Upper Kurast',
      // Kurast 3.
      monsters: ['zealot3', 'zealot3', { id: 'cantor2', weight: 0.6 }, 'thornhulk3', 'vulture4'],
    },
    {
      until: 4.75,
      zone: 'Kurast Causeway',
      // Kurast 4: Heirophants with their Zealots. Its Infidels (26 MB) and Temple Guards (22 MB) are left out: a phase this
      // short loads with Travincal's Council and the Durance, so it brings no look of its own.
      monsters: ['zealot3', 'zealot3', { id: 'cantor3', weight: 0.7 }],
    },
    {
      until: 5,
      zone: 'Travincal',
      // Travincal lists Heirophants twice, and Night Lords.
      monsters: ['cantor3', 'cantor3', 'zealot3', { id: 'vampire2', weight: 0.7 }],
    },
    {
      until: 5.5,
      zone: 'Durance of Hate',
      // Durance 1 and 2: Cadavers, Dark Lords, Undead Stygian Dolls. Its Maulers are left out: their 36 MB would be loading
      // while Travincal's Council and Mephisto's 72 MB are in.
      monsters: ['mummy5', 'mummy5', 'vampire3', 'vampire3', 'bonefetish5', 'bonefetish5'],
    },
    {
      until: Infinity,
      zone: 'Durance of Hate',
      // Durance 3, Mephisto's level: Blood Lords (and the Stygian Dolls its uniques bring).
      monsters: ['vampire4', 'vampire4', 'bonefetish5'],
    },
  ],
  events: [
    // The Spider Cavern, off the Spider Forest.
    { at: 20, type: 'superUnique', id: 'web-mage-the-burning', name: 'Sszark the Burning', monster: 'arach4' },
    { at: 45, type: 'swarm', monster: 'foulcrow4', count: 18 },
    { at: 80, type: 'ring', monster: 'zombie4', count: 26 },
    { at: 130, type: 'ring', monster: 'fetish3', count: 32 },
    // The Flayer Dungeon's third level.
    { at: 160, type: 'superUnique', id: 'witch-doctor-endugu', name: 'Witch Doctor Endugu', monster: 'fetishshaman4' },
    // Stormtree among the Kurast Bazaar's Thrashers (a Thrasher himself: his 35 MB look comes in with theirs, not a
    // zone ahead of them), Battlemaid Sarina from its Ruined Temple, Icehawk Riftwing from the sewers under it.
    { at: 212, type: 'superUnique', id: 'stormtree', name: 'Stormtree', monster: 'thornhulk3' },
    { at: 228, type: 'superUnique', id: 'sarina-the-battlemaid', name: 'Battlemaid Sarina', monster: 'corruptrogue5' },
    { at: 248, type: 'superUnique', id: 'icehawk-riftwing', name: 'Icehawk Riftwing', monster: 'batdemon3' },
    { at: 258, type: 'ring', monster: 'zealot3', count: 28 },
    // The High Council in Travincal…
    { at: 287, type: 'superUnique', id: 'toorc-icefist', name: 'Toorc Icefist', monster: 'councilmember1' },
    { at: 293, type: 'superUnique', id: 'geleb-flamefinger', name: 'Geleb Flamefinger', monster: 'councilmember2' },
    { at: 299, type: 'superUnique', id: 'ismail-vilehand', name: 'Ismail Vilehand', monster: 'councilmember1' },
    { at: 312, type: 'ring', monster: 'bonefetish5', count: 30 },
    // …and before Mephisto's door on the Durance's third level, just ahead of him.
    { at: 344, type: 'superUnique', id: 'bremm-sparkfist', name: 'Bremm Sparkfist', monster: 'councilmember3' },
    { at: 350, type: 'superUnique', id: 'wyand-voidfinger', name: 'Wyand Voidbringer', monster: 'councilmember2' },
    { at: 356, type: 'superUnique', id: 'maffer-dragonhand', name: 'Maffer Dragonhand', monster: 'councilmember3' },
  ],
  // He fought 100 s at her level with the others' factor alone (HOR-456): he teleports off and keeps his distance.
  boss: { monster: 'mephisto', name: 'Mephisto', life: 0.6 },
};
