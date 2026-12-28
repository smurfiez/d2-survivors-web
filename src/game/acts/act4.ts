import type { ActDef } from './types.ts';

/**
 * Act IV, the Pandemonium Fortress to Diablo in six minutes: the Outer Steppes, the Plains of Despair, the City of the
 * Damned, the River of Flame and the Chaos Sanctuary. Each phase brings the monsters levels.txt puts in those areas on
 * Normal, in the variant it uses there (Doom Knight → Abyss Knight → Oblivion Knight; Doom Caster → Storm Caster; Venom
 * Lord → Pit Lord → Venom Lord; Corpulent → Corpse Spitter), Izual on the Plains, Hephasto at the Hellforge, and the
 * three seal bosses in the Sanctuary just ahead of Diablo. Each kind comes as often as monstats' Rarity has it (HOR-170):
 * all of them alike, but the Damned twice as often. Listed twice, the Plains' Burning Souls were a third of its packs, at
 * three or four a pack, and killed most of the runs that reached the act.
 *
 * Its monsters are big (a Megademon, a Doom Caster, a Corpulent or a Vile Mother is 28–35 MB of art, Diablo 131 MB), so
 * each zone brings in two or three new looks and keeps the rest of the zone before's, as Act III does. Left out for
 * memory: the River's Stranglers, Grotesques, Maw Fiends and Blood Maggots, and the City's Stygian Hags (other colours of
 * the Doom Casters, Flesh Spawners and Corpulents, and 39 MB of maggots, eggs and young), and the Plains' Corpulents and
 * Doom Casters. The superuniques.txt rows D2 never places (Darkwing, The Tormentor, Taintbreeder, Riftwraith) don't come.
 */
export const act4: ActDef = {
  numeral: 'IV',
  name: 'The Harrowing',
  zone: 'Outer Steppes',
  phases: [
    {
      until: 1,
      zone: 'Outer Steppes',
      // Mesa 1: Doom Knights, Flesh Spawners and their Flesh Beasts, Corpulents, Doom Casters, Cliff Lurkers, Venom Lords.
      monsters: ['doomknight1', 'vilemother1', 'regurgitator1', 'fingermage1', 'sandleaper5', 'megademon3'],
    },
    {
      until: 2,
      zone: 'Plains of Despair',
      // Mesa 2: Burning Souls come in, with the Steppes' Doom Knights, Flesh Spawners and Venom Lords. Its Doom Casters and
      // Corpulents are left out, to make room for Izual and the City's looks loading behind them.
      monsters: ['willowisp3', 'doomknight1', 'vilemother1', 'megademon3'],
    },
    {
      until: 3,
      zone: 'City of the Damned',
      // Mesa 3: the Damned, Dark Familiars, Abyss Knights, Corpse Spitters; the Plains' Flesh Spawners carry on in their
      // colours. Its Stygian Hags and Pit Lords would be two more looks loading beside the Plains' and Izual: the Pit Lords
      // come in on the River, where levels.txt lists them too.
      monsters: [{ id: 'bighead5', weight: 2 }, 'batdemon5', 'doomknight2', 'regurgitator2', 'vilemother1'],
    },
    {
      until: 4,
      zone: 'River of Flame',
      // Lava 1: Urdars and Pit Lords come in, with the City's Abyss Knights and Corpse Spitters.
      monsters: ['blunderbore4', 'megademon2', 'doomknight2', 'regurgitator2'],
    },
    {
      until: 5.25,
      zone: 'Chaos Sanctuary',
      // Diablo 1: Storm Casters, Oblivion Knights (with their Doom Knights) and Venom Lords, and the seal bosses.
      monsters: ['fingermage3', 'doomknight3', 'megademon3'],
    },
    {
      until: Infinity,
      zone: 'Chaos Sanctuary',
      // The star at its heart, where Diablo comes: his Venom Lords are left out, as his 131 MB of art loads. The Storm
      // Casters take their place, so the Oblivion Knights stay a third of the packs, as levels.txt's three kinds alike
      // have them (HOR-202): half of them, they filled the field with Bone Spirits.
      monsters: [{ id: 'fingermage3', weight: 2 }, 'doomknight3'],
    },
  ],
  events: [
    { at: 30, type: 'ring', monster: 'sandleaper5', count: 24 },
    // Izual, the fallen angel, on the Plains of Despair. His monstats life is nearly Diablo's (11,946 to 13,818): here
    // he has about half Diablo's, still the toughest before him.
    { at: 70, type: 'unique', monster: 'izual', name: 'Izual', life: 0.04 },
    { at: 105, type: 'ring', monster: 'doomknight1', count: 28 },
    { at: 140, type: 'swarm', monster: 'batdemon5', count: 22 },
    { at: 165, type: 'ring', monster: 'bighead5', count: 24 },
    // Hephasto the Armorer at the Hellforge (superuniques.txt calls him The Feature Creep). His monster's life is three
    // times a seal boss's (760 to a Storm Caster's 241): cut to theirs.
    { at: 200, type: 'superUnique', id: 'the-feature-creep', name: 'Hephasto the Armorer', monster: 'hephasto', life: 0.33 },
    { at: 225, type: 'ring', monster: 'blunderbore4', count: 12 },
    // The Chaos Sanctuary's seals, in the order you may open them: the Infector of Souls with his Venom Lords, Lord De
    // Seis with his knights, the Grand Vizier of Chaos with his Storm Casters. The last brings Diablo. D2's seal bosses
    // wait in seal rooms the hero has cleared on her way: while one stands, the field is only topped up as in a lair
    // (HOR-210, stage.ts).
    { at: 272, type: 'superUnique', id: 'infector-of-souls', name: 'Infector of Souls', monster: 'megademon3', seal: true },
    { at: 286, type: 'superUnique', id: 'lord-de-seis', name: 'Lord De Seis', monster: 'doomknight3', seal: true },
    { at: 300, type: 'superUnique', id: 'grand-vizier-of-chaos', name: 'Grand Vizier of Chaos', monster: 'fingermage3', seal: true },
    { at: 340, type: 'ring', monster: 'doomknight1', count: 30 },
  ],
  boss: { monster: 'diablo', name: 'Diablo' },
};
