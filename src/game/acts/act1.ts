import type { ActDef } from './types.ts';

/**
 * Act I, as D2 walks you through it in six minutes: the Blood Moor and the Den of Evil, the Cold Plains and the
 * Burial Grounds, the Stony Field, the Dark Wood and the Black Marsh, Tamoe Highland and the Monastery, then the
 * Jail, Cathedral and Catacombs down to Andariel. Each phase brings the monsters (and the variants: Fallen, then
 * Carvers, then Dark Ones) the catalog's roster lists for those areas, in its level order.
 */
export const act1: ActDef = {
  numeral: 'I',
  name: 'The Sightless Eye',
  zone: 'Blood Moor',
  phases: [
    {
      until: 1,
      zone: 'Blood Moor',
      // Fallen Shamans lead packs of Fallen and raise them when they fall.
      monsters: ['fallen1', 'fallen1', { id: 'fallenshaman1', weight: 0.5 }, 'quillrat1', 'zombie1'],
    },
    {
      until: 2,
      zone: 'Cold Plains',
      monsters: ['fallen1', { id: 'fallenshaman1', weight: 0.4 }, 'corruptrogue1', 'cr_lancer1', 'skeleton1', 'brute1'],
    },
    {
      until: 3,
      zone: 'Stony Field',
      monsters: ['fallen2', { id: 'fallenshaman2', weight: 0.4 }, 'quillrat2', 'cr_archer1', 'goatman1', 'foulcrow1'],
    },
    {
      until: 4,
      zone: 'Dark Wood',
      monsters: ['bighead3', 'sk_archer1', 'wraith1', 'goatman2', 'zombie2', { id: 'crownest1', weight: 0.1 }],
    },
    {
      until: 5,
      zone: 'Tamoe Highland',
      monsters: ['fallen4', { id: 'fallenshaman4', weight: 0.4 }, 'corruptrogue3', 'cr_archer3', 'goatman3', 'wraith2'],
    },
    {
      until: Infinity,
      zone: 'Catacombs',
      monsters: ['corruptrogue4', { id: 'cr_archer4', weight: 0.6 }, 'cr_lancer3', 'zombie3', 'goatman5'],
    },
  ],
  events: [
    // Corpsefire, the Den of Evil's off the Blood Moor, ends its gentle first minute (field.ts openingFloor, HOR-452): at
    // 0:35 he and his Zombies killed a hero who stood still in 50 s; at 0:55 she lives past the minute.
    { at: 55, type: 'superUnique', id: 'corpsefire', name: 'Corpsefire', monster: 'zombie1' },
    { at: 60, type: 'ring', monster: 'fallen1', count: 30 },
    { at: 75, type: 'superUnique', id: 'bishibosh', name: 'Bishibosh', monster: 'fallenshaman1' },
    { at: 110, type: 'superUnique', id: 'bonebreak', name: 'Bonebreaker', monster: 'skeleton1' },
    { at: 145, type: 'unique', monster: 'bloodraven', name: 'Blood Raven' },
    { at: 160, type: 'swarm', monster: 'foulcrow1', count: 20 },
    { at: 180, type: 'superUnique', id: 'coldcrow', name: 'Coldcrow', monster: 'cr_archer1' },
    { at: 215, type: 'superUnique', id: 'rakanishu', name: 'Rakanishu', monster: 'fallen2' },
    { at: 250, type: 'superUnique', id: 'treehead-woodfist', name: 'Treehead WoodFist', monster: 'brute2' },
    { at: 265, type: 'ring', monster: 'fallen4', count: 36 },
    { at: 285, type: 'superUnique', id: 'griswold', name: 'Griswold', monster: 'griswold' },
    { at: 315, type: 'superUnique', id: 'the-countess', name: 'The Countess', monster: 'corruptrogue3' },
    { at: 345, type: 'superUnique', id: 'the-smith', name: 'The Smith', monster: 'smith' },
  ],
  boss: { monster: 'andariel', name: 'Andariel' },
};
