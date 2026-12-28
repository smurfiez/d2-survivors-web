import type { ActDef } from './types.ts';

/**
 * Act II, the desert to Duriel in six minutes: the Rocky Waste with Lut Gholein's sewers, the Dry Hills and the Halls
 * of the Dead, the Far Oasis and the Maggot Lair, the Lost City and its Ancient Tunnels, the Valley of Snakes and the
 * Claw Viper Temple, then the Arcane Sanctuary and Tal Rasha's Tombs. Each phase brings the monsters levels.txt puts
 * in those areas on Normal, in the variant it uses there (Sand Leaper → Cave Leaper → Tomb Creeper; Huntress → Saber
 * Cat → Night Tiger), and its super uniques arrive about where D2 keeps them.
 */
export const act2: ActDef = {
  numeral: 'II',
  name: 'The Secret of the Vizjerei',
  zone: 'Rocky Waste',
  phases: [
    {
      until: 1,
      zone: 'Rocky Waste',
      // The Rocky Waste (Desert 1), with Sand Raiders and Dried Corpses from the sewers under Lut Gholein. Dung
      // Soldiers come in beetle packs; Horrors guard the Stony Tomb off the waste.
      monsters: [
        'sandraider1',
        'sandraider1',
        'sandleaper1',
        'pantherwoman1',
        'vulture1',
        { id: 'scarab1', weight: 0.6 },
        { id: 'slinger1', weight: 0.6 },
        { id: 'mummy1', weight: 0.5 },
        { id: 'skeleton5', weight: 0.4 },
      ],
    },
    {
      until: 2,
      zone: 'Dry Hills',
      // Desert 2, and the Halls of the Dead under it: Decayed mummies, Hollow Ones raising their Returned, Desert Wings.
      monsters: [
        'sandleaper2',
        'pantherwoman2',
        'pantherwoman2',
        'vulture2',
        'slinger5',
        'mummy2',
        { id: 'unraveler1', weight: 0.3 },
        { id: 'batdemon1', weight: 0.6 },
      ],
    },
    {
      until: 3,
      zone: 'Far Oasis',
      // Desert 3: Sand Maggots that lay eggs that hatch into their young, Death Beetles, Itchies, and a Black Raptor
      // nest or two among the palms. (The Maggot Lair's Rock Worms would double the maggot art for little.)
      monsters: ['sandmaggot1', 'sandmaggot1', 'scarab2', 'scarab2', 'swarm1', 'vulture2', { id: 'crownest3', weight: 0.08 }],
    },
    {
      until: 4,
      zone: 'Lost City',
      // Desert 4: Plague Bearers, Marauders, Tomb Creepers, Night Tigers. (The Invaders of the tunnels under it come
      // with Fire Eye, from the Palace Cellar: two Sand Raider looks at once would cost 50 MB.)
      monsters: ['zombie5', 'zombie5', 'sandraider2', 'sandleaper3', 'pantherwoman3', 'slinger6'],
    },
    {
      until: 4.5,
      zone: 'Valley of Snakes',
      // Desert 5: Claw Vipers and Salamanders rushing in, Embalmed mummies and Guardians.
      monsters: ['clawviper2', 'clawviper2', 'clawviper3', 'mummy3', { id: 'unraveler2', weight: 0.35 }],
    },
    {
      until: 5,
      zone: 'Claw Viper Temple',
      // The temple's own levels list the valley's roster.
      monsters: ['clawviper2', 'clawviper3', 'clawviper3', 'mummy3', { id: 'unraveler2', weight: 0.45 }],
    },
    {
      // Long enough that the tombs' roster isn't loading while the temple's is still out.
      until: 5.75,
      zone: 'Arcane Sanctuary',
      monsters: ['wraith3', 'wraith3', 'goatman4', 'goatman4', { id: 'vampire1', weight: 0.6 }],
    },
    {
      until: Infinity,
      zone: "Tal Rasha's Tomb",
      // Tal Rasha's Tombs and Duriel's Lair share one roster, Unravelers listed twice.
      monsters: [
        'mummy4',
        'mummy4',
        'wraith4',
        'scarab4',
        { id: 'unraveler3', weight: 0.6 },
        { id: 'vampire1', weight: 0.4 },
        { id: 'blunderbore2', weight: 0.6 },
      ],
    },
  ],
  events: [
    // The sewers under Lut Gholein.
    { at: 35, type: 'superUnique', id: 'radament', name: 'Radament', monster: 'radament' },
    // The Stony Tomb, off the Rocky Waste.
    { at: 55, type: 'superUnique', id: 'leatherarm', name: 'Creeping Feature', monster: 'mummy2' },
    { at: 75, type: 'swarm', monster: 'vulture2', count: 14 },
    // The Halls of the Dead, under the Dry Hills.
    { at: 105, type: 'superUnique', id: 'bloodwitch-the-wild', name: 'Bloodwitch the Wild', monster: 'pantherwoman1' },
    { at: 130, type: 'superUnique', id: 'beetleburst', name: 'Beetleburst', monster: 'scarab2' },
    { at: 150, type: 'ring', monster: 'swarm1', count: 24 },
    // The bottom of the Maggot Lair.
    { at: 165, type: 'superUnique', id: 'coldworm-the-burrower', name: 'Coldworm the Burrower', monster: 'maggotqueen1' },
    { at: 205, type: 'superUnique', id: 'dark-elder', name: 'Dark Elder', monster: 'zombie5' },
    { at: 230, type: 'ring', monster: 'zombie5', count: 30 },
    // The Valley of Snakes' Embalmed closing in, packs of 3 to 5 as monstats groups them (HOR-152). Its Claw Vipers come
    // in ones to threes, so they stay in the roster and Fangskin's pack: a ring of twenty was the act's top killer.
    { at: 250, type: 'ring', monster: 'mummy3', count: 20 },
    // The Claw Viper Temple, below the Valley of Snakes.
    { at: 262, type: 'superUnique', id: 'fangskin', name: 'Fangskin', monster: 'clawviper3' },
    // The Palace Cellar, on the way to the Arcane Sanctuary.
    { at: 280, type: 'superUnique', id: 'fire-eye', name: 'Fire Eye', monster: 'sandraider3' },
    { at: 286, type: 'ring', monster: 'sandraider3', count: 16 },
    { at: 318, type: 'superUnique', id: 'the-summoner', name: 'The Summoner', monster: 'summoner', plain: true },
    { at: 349, type: 'superUnique', id: 'ancient-kaa-the-soulless', name: 'Ancient Kaa the Soulless', monster: 'unraveler3' },
  ],
  boss: { monster: 'duriel', name: 'Duriel' },
};
