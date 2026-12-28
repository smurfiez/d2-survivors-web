// What the shrines, lights and red portal sound like: extract-scenery.ts reads the shrine types, extract-audio.ts
// writes the sounds into audio.json and sounds/ with the rest (HOR-310). Written by the scenery extractor under
// scenery/sounds/, they were second copies of files sounds/ has (the exploding shrine's Fire Ball is the Sorceress's),
// and a run fetched both.

// shrines.txt Code → the shrine effects the game uses, and the D2 sound each one makes.
export const SHRINE_TYPES: Record<number, { id: string; sound: string }> = {
  1: { id: 'refill', sound: 'shrine_refill' },
  6: { id: 'armor', sound: 'shrine_armorboost' },
  7: { id: 'combat', sound: 'shrine_combatboost' },
  12: { id: 'skill', sound: 'shrine_skill' },
  15: { id: 'experience', sound: 'shrine_experience' },
  18: { id: 'gem', sound: 'shrine_gemupgrade' },
  19: { id: 'fire', sound: 'shrine_storm' },
  20: { id: 'monster', sound: 'shrine_warping' },
  21: { id: 'exploding', sound: 'shrine_exploding' },
};

/**
 * The loops D2 1.14d plays at objects as long as they stand (HOR-4948): a brazier's fire, a torch's, a burning
 * house's, flies. Game.exe gives each objects.txt row its own; these are the rows of the tokens the field lays (each
 * act's lights: extract-scenery.ts ACTS), and the preset rooms' fires and flies, written here by hand from D2's table.
 * Game sound key → sounds.txt entry; each is heard within its sounds.txt Falloff (60-400 for all but the house fire's
 * 60-700), one voice a key at the nearest that has it (audio.ts holdLoops).
 */
export const LOOP_SOUNDS: Record<string, string> = {
  'loop.brazier': 'object_fire_loop_brazier',
  'loop.torch': 'object_fire_loop_torch',
  'loop.houseFire': 'object_fire_loop_house',
  'loop.flies': 'object_flies_loop',
};

/** objects.txt Token → the loop it plays (LOOP_SOUNDS): extract-scenery.ts files it with the object's art. */
export const OBJECT_LOOPS: Record<string, string> = {
  // Act I: the brazier (BR), the tiki torch (TO), the Rogue bonfire (RB), the burning houses' fires (FX, FY, FZ), flies.
  BR: 'loop.brazier',
  TO: 'loop.torch',
  RB: 'loop.brazier',
  FX: 'loop.houseFire',
  FY: 'loop.houseFire',
  FZ: 'loop.houseFire',
  FL: 'loop.flies',
  // Act II's braziers, tall, small, general and cellar: a torch's crackle in D2, for all their size.
  bo: 'loop.torch',
  bq: 'loop.torch',
  bm: 'loop.torch',
  bi: 'loop.torch',
  // Act III's jungle torch and Kurast's.
  JT: 'loop.torch',
  V2: 'loop.torch',
  VG: 'loop.torch',
  // Act IV's braziers.
  he: 'loop.brazier',
  '9f': 'loop.brazier',
  '98': 'loop.brazier',
  // Act V's: its unsnowed brazier, torch, pot of fire and tiki torch.
  '6d': 'loop.brazier',
  '6e': 'loop.torch',
  px: 'loop.torch',
  '2p': 'loop.torch',
};

/** Game sound key → sounds.txt entry (its whole group) for what the shrines and lights do; each shrine type's is `shrine.<id>`. */
export const SCENERY_SOUNDS: Record<string, string> = {
  'light.death': 'object_shrine_fire',
  'shrine.fireball': 'sorceress_fireball_1',
  'shrine.fireball.hit': 'sorceress_fireball_impact_1',
  'shrine.explosion': 'explosion_medium_1',
  // The red portal an act boss leaves (HOR-132): D2's portal opening, and stepping through one.
  'portal.open': 'object_townportal',
  'portal.enter': 'player_townportal_enter',
  // A well drunk from (HOR-4959).
  'well.use': 'object_well',
  ...Object.fromEntries(Object.values(SHRINE_TYPES).map(({ id, sound }) => [`shrine.${id}`, sound])),
  ...LOOP_SOUNDS,
};
