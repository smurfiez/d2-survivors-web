import type { ActDef } from './types.ts';

/**
 * Act V, Harrogath to Baal in six minutes: the Bloody Foothills, the Frigid Highlands, the Arreat Plateau, the
 * Crystalline Passage and the Frozen River, Nihlathak's Temple and its Halls, the Glacial Trail, the Frozen Tundra, the
 * Ancients' Way and the Arreat Summit, the Worldstone Keep, and the Throne of Destruction. Each phase brings the
 * monsters levels.txt puts in those areas on Normal, in the variant it uses there (Death Mauler → Death Slasher; Snow
 * Drifter → Abominable; Rot Walker → Prowling Dead → Defiled Warrior), and the super uniques arrive about where D2 keeps
 * them: the three Ancients together on the Summit, then Baal's five waves in the Throne, then Baal. His death ends the run.
 *
 * D2's Act V is its longest, so its areas go by quickly and the Throne gets the last hundred seconds or so. Areas that come as
 * a pair (the Passage and the River, the Temple and its Halls, the Way and the Summit) share most of their monsters, so
 * the next area's art loading ahead doesn't stack a third roster on the two in memory.
 */
export const act5: ActDef = {
  numeral: 'V',
  name: 'Lord of Destruction',
  zone: 'Bloody Foothills',
  phases: [
    {
      until: 28 / 60,
      zone: 'Bloody Foothills',
      // Enslaved, Death Maulers, Demon Imps, Burning Dead Archers and Quill Rats below the siege walls. The Overseers
      // whipping them on from the walls are left to Shenk: their 44 MB look would come on top of his.
      monsters: ['minion1', 'minion1', 'deathmauler1', 'imp1', { id: 'sk_archer6', weight: 0.5 }, { id: 'quillrat6', weight: 0.5 }],
    },
    {
      until: 52 / 60,
      zone: 'Frigid Highlands',
      // Demon Imps, and Crush Beasts with an imp riding each.
      monsters: ['imp1', 'imp1', 'siegebeast2', { id: 'minion1', weight: 0.5 }],
    },
    {
      until: 86 / 60,
      zone: 'Arreat Plateau',
      // Slayers and Demon Imps. Its Lashers are left out, like the Foothills' Overseers.
      monsters: ['minion2', 'minion2', 'imp1'],
    },
    {
      until: 96 / 60,
      zone: 'Crystalline Passage',
      // Frozen Creepers and Stygian Harlots; Moon Lords deeper in (their look loads once the Highlands' uniques are gone).
      monsters: ['frozenhorror1', 'frozenhorror1', 'succubus3'],
    },
    {
      until: 104 / 60,
      zone: 'Crystalline Passage',
      monsters: ['frozenhorror1', 'succubus3', 'bloodlord1'],
    },
    {
      until: 122 / 60,
      zone: 'Frozen River',
      // Abominables and Rot Walkers, the Passage's Harlots and Creepers following (its Blood Temptresses are the Harlots
      // in other colours, another 15 MB).
      monsters: ['snowyeti2', 'snowyeti2', 'reanimatedhorde1', 'succubus3', { id: 'frozenhorror1', weight: 0.5 }],
    },
    {
      until: 134 / 60,
      zone: "Nihlathak's Temple",
      // Its Halls share one roster here: Prowling Dead, Death Brawlers and Ice Spawn, then Vaught's Hell Temptresses and
      // Putrid Defilers (the Halls' Night Lords and Unholy Corpses would be two more looks).
      monsters: ['reanimatedhorde3', 'reanimatedhorde3', 'deathmauler2', 'minion6'],
    },
    {
      until: 150 / 60,
      zone: 'Halls of Vaught',
      monsters: ['reanimatedhorde3', 'deathmauler2', 'minion6', 'succubus4', { id: 'putriddefiler2', weight: 0.4 }],
    },
    {
      until: 168 / 60,
      zone: 'Glacial Trail',
      // Death Slashers and the Reanimated Horde. Its Frozen Terrors are left out: a third Frozen Horror look, loading as
      // Snapchip Shatter's Creepers and the Ancients' Way's Scourges come in.
      monsters: ['deathmauler3', 'deathmauler3', 'reanimatedhorde2'],
    },
    {
      until: 180 / 60,
      zone: 'Frozen Tundra',
      // Crush Beasts with their riders, and Demon Tricksters.
      monsters: ['imp4', 'imp4', 'siegebeast2'],
    },
    {
      until: 190 / 60,
      zone: "Ancients' Way",
      // Frozen Scourges and Death Slashers (its Moon Lords are the Passage's).
      monsters: ['frozenhorror3', 'frozenhorror3', 'deathmauler3'],
    },
    {
      until: 222 / 60,
      zone: 'Arreat Summit',
      // The Summit holds only the Ancients; the Way's monsters follow you up.
      monsters: ['frozenhorror3', 'deathmauler3'],
    },
    {
      until: 255 / 60,
      zone: 'Worldstone Keep',
      // Its three levels: Defiled Warriors, Frenzied Ice Spawn, Greater Hell Spawn and the Stygian Furies of its third.
      // Oblivion Knights, with their Doom Knights, aren't on Normal's roster (Nightmare's and Hell's Keep), but the Keep
      // isn't the Keep without them: a few.
      monsters: [
        'reanimatedhorde5',
        'reanimatedhorde5',
        'minion7',
        { id: 'suicideminion6', weight: 0.7 },
        { id: 'succubuswitch3', weight: 0.5 },
        { id: 'dkmag1', weight: 0.3 },
      ],
    },
    // The Throne of Destruction: Baal's five waves, each led by one of his generals (events below), the wave's kind
    // pouring in while it lasts. The Throne's own Stygian Furies come with the first (its Death Lords would be 23 MB
    // more as the Ancients and the Keep are still in).
    {
      until: 273 / 60,
      zone: 'Throne of Destruction',
      monsters: ['fallenshaman5', 'fallen5', 'fallen5', { id: 'succubuswitch3', weight: 0.4 }],
    },
    {
      until: 289 / 60,
      zone: 'Throne of Destruction',
      monsters: ['unraveler5'],
    },
    {
      until: 303 / 60,
      zone: 'Throne of Destruction',
      monsters: ['baalhighpriest'],
    },
    {
      until: 316 / 60,
      zone: 'Throne of Destruction',
      monsters: ['venomlord'],
    },
    {
      // Lister's Minions of Destruction: a wave as long as the others (HOR-414). They are D2's Normal level 55 (2,054
      // hit points to a Venom Lord's 611), and they ran on to Baal's death: half the act's monster life in its last
      // minute, 15 times Ventar's wave where D2's five Minions are twice his eight Venom Lords.
      until: 330 / 60,
      zone: 'Throne of Destruction',
      monsters: ['baalminion1'],
    },
    {
      // Until Baal comes and through his fight, the Throne's own (levels.txt): its Stygian Furies. Its Death Lords would
      // be 23 MB more as Baal's 128 MB load.
      until: Infinity,
      zone: 'Throne of Destruction',
      monsters: ['succubuswitch3'],
    },
  ],
  events: [
    // The Bloody Foothills.
    { at: 1, type: 'superUnique', id: 'siege-boss', name: 'Shenk the Overseer', monster: 'overseer1' },
    { at: 26, type: 'superUnique', id: 'dac-farren', name: 'Dac Farren', monster: 'imp3' },
    // The Frigid Highlands.
    { at: 30, type: 'superUnique', id: 'sharp-tooth-sayer', name: 'Sharptooth Slayer', monster: 'overseer3' },
    { at: 40, type: 'superUnique', id: 'megaflow-rectifier', name: 'Eldritch the Rectifier', monster: 'minion1' },
    { at: 48, type: 'superUnique', id: 'eyeback-unleashed', name: 'Eyeback the Unleashed', monster: 'deathmauler1' },
    // The Arreat Plateau.
    { at: 64, type: 'superUnique', id: 'threash-socket', name: 'Thresh Socket', monster: 'siegebeast3' },
    { at: 94, type: 'swarm', monster: 'succubus3', count: 14 },
    // The Frozen River, where Anya is held.
    { at: 108, type: 'superUnique', id: 'frozenstein', name: 'Frozenstein', monster: 'snowyeti4' },
    { at: 116, type: 'ring', monster: 'reanimatedhorde1', count: 24 },
    // Nihlathak's Temple: Pindleskin at its door, Nihlathak in the Halls of Vaught.
    { at: 124, type: 'superUnique', id: 'pindleskin', name: 'Pindleskin', monster: 'reanimatedhorde5' },
    { at: 138, type: 'superUnique', id: 'nihlathak-boss', name: 'Nihlathak', monster: 'nihlathakboss' },
    // The Glacial Trail.
    { at: 154, type: 'superUnique', id: 'bonesaw-breaker', name: 'Bonesaw Breaker', monster: 'reanimatedhorde2' },
    { at: 172, type: 'ring', monster: 'imp4', count: 22 },
    // The Icy Cellar, off the Ancients' Way.
    { at: 181, type: 'superUnique', id: 'snapchip-shatter', name: 'Snapchip Shatter', monster: 'frozenhorror1' },
    // The Arreat Summit: Talic, Madawc and Korlic, all three at once (each at half a super unique's life: they come as one),
    // holding the Summit while the hero is on it (HOR-5167).
    { at: 191, type: 'superUnique', id: 'ancient-barbarian-1', name: 'Talic the Defender', monster: 'ancientbarb1', banner: 'The Ancients awaken', life: 0.5, holds: true },
    { at: 191, type: 'superUnique', id: 'ancient-barbarian-2', name: 'Madawc the Guardian', monster: 'ancientbarb2', banner: null, life: 0.5, holds: true },
    { at: 191, type: 'superUnique', id: 'ancient-barbarian-3', name: 'Korlic the Protector', monster: 'ancientbarb3', banner: null, life: 0.5, holds: true },
    // The Worldstone Keep.
    { at: 238, type: 'ring', monster: 'suicideminion6', count: 20 },
    // The Throne of Destruction: Baal's waves, each general at a third of a super unique's life (a wave, not a boss).
    { at: 255, type: 'superUnique', id: 'baal-subject-1', name: 'Colenzo the Annihilator', monster: 'fallenshaman5', wave: true, life: 1 / 3 },
    { at: 273, type: 'superUnique', id: 'baal-subject-2', name: 'Achmel the Cursed', monster: 'unraveler5', wave: true, life: 1 / 3 },
    { at: 289, type: 'superUnique', id: 'baal-subject-3', name: 'Bartuc the Bloody', monster: 'baalhighpriest', wave: true, life: 1 / 3 },
    { at: 303, type: 'superUnique', id: 'baal-subject-4', name: 'Ventar the Unholy', monster: 'venomlord', wave: true, life: 1 / 3 },
    { at: 316, type: 'superUnique', id: 'baal-subject-5', name: 'Lister the Tormentor', monster: 'baalminion1', wave: true, life: 1 / 3 },
  ],
  boss: { monster: 'baalcrab', name: 'Baal' },
};
