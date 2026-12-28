// The objects D2's preset rooms place (HOR-4956): a DS1 names each object by an index into a per-act table in D2's code
// (objpreset.txt in D2R; a classic install keeps it in Game.exe), up to 150 an act; an index past 150 names objects.txt's
// row 150 below it straight. The indexes our rooms use (extract-scenery.ts SETS' presets, the Cairn Stones' room) are
// written here by hand, as extract-tristram.ts writes Tristram's, never read from the player's Game.exe: each to its
// objects.txt Id and the mode it stands in. The torches and fires D2 lights as it lays them (InitFn 8 and 22) stand in
// ON; everything else in NU. Three indexes our rooms place name a row past objects.txt's last in D2's own table, so D2
// lays nothing there (null). An index a room uses that isn't here is left out, and the extraction says so.
import type { Ds1Object } from '../src/d2/ds1.ts';
import type { ObjectMode } from './extract-scenery.ts';

/** A preset object: objects.txt's row by Id, and the mode it's laid in. */
export interface RoomObject {
  id: number;
  mode: ObjectMode;
}

/** D2's preset table, act by act (1-5), for the indexes our rooms use: null where D2's names no object. */
export const ROOM_OBJECTS: Record<number, Record<number, RoomObject | null>> = {
  1: {
    // Torch1 Tiki (TO): the Fallen camps', the rogue camp's and the ruins'.
    1: { id: 37, mode: 'ON' },
    21: { id: 37, mode: 'ON' },
    // The Cairn Stones: StoneAlpha to StoneLambda round StoneTheta, and the dummy in their middle (scenery.json quest).
    6: { id: 17, mode: 'NU' },
    7: { id: 18, mode: 'NU' },
    8: { id: 19, mode: 'NU' },
    9: { id: 20, mode: 'NU' },
    10: { id: 21, mode: 'NU' },
    11: { id: 22, mode: 'NU' },
    34: { id: 61, mode: 'NU' },
    // Flies (FL), over a Fallen camp's kill and the swamp's.
    35: { id: 103, mode: 'NU' },
    // FireSmall, FireMedium, FireLarge: the burning cottage's.
    43: { id: 160, mode: 'ON' },
    44: { id: 161, mode: 'ON' },
    45: { id: 162, mode: 'ON' },
    // A cottage's bed (qa), a casket D2 opens.
    54: { id: 247, mode: 'NU' },
    // The forest cottage's chest (cx).
    65: { id: 241, mode: 'NU' },
    // RogueCorpse2 (Z2).
    68: { id: 55, mode: 'NU' },
    // The burnt cottage's ash (s9).
    98: { id: 256, mode: 'NU' },
    // GoldPlaceHolder (1g): draws nothing.
    104: { id: 269, mode: 'NU' },
    // Row 580, past objects.txt's last: two cottages place it.
    38: null,
  },
  2: {
    // Torch1 Tiki (TO).
    1: { id: 37, mode: 'ON' },
    // GoldPlaceHolder.
    24: { id: 269, mode: 'NU' },
    // Row 580, past objects.txt's last.
    11: null,
    // Large urns (U4, U5) and a jug (q5).
    28: { id: 94, mode: 'NU' },
    29: { id: 95, mode: 'NU' },
    31: { id: 143, mode: 'NU' },
    // The ruins' chests: q9, q8, cy, cx.
    36: { id: 146, mode: 'NU' },
    39: { id: 148, mode: 'NU' },
    40: { id: 240, mode: 'NU' },
    41: { id: 241, mode: 'NU' },
  },
  3: {
    // Jungle torches (JT), fire braziers (FB), Torch1 Tiki (TO): lit.
    0: { id: 117, mode: 'ON' },
    4: { id: 102, mode: 'ON' },
    5: { id: 37, mode: 'ON' },
    // A skeleton (cp), a corpse (dg).
    52: { id: 158, mode: 'NU' },
    53: { id: 271, mode: 'NU' },
    // Kurast's standing brazier (V2), lit in NU.
    56: { id: 328, mode: 'NU' },
    // A chest (L2).
    66: { id: 6, mode: 'NU' },
    // A stash (ju).
    76: { id: 188, mode: 'NU' },
    // Row 581, past objects.txt's last.
    36: null,
    // Baskets (bd, bj) and a hollow log (cz).
    80: { id: 208, mode: 'NU' },
    81: { id: 209, mode: 'NU' },
    82: { id: 169, mode: 'NU' },
  },
  4: {
    // The mesa's fire pits (e4, e5), lit in NU.
    9: { id: 346, mode: 'NU' },
    10: { id: 347, mode: 'NU' },
    // Lights with nothing drawn (ss): the Chaos halls' glow.
    15: { id: 352, mode: 'NU' },
    16: { id: 353, mode: 'NU' },
    // The mesa's braziers (he, qe).
    56: { id: 400, mode: 'NU' },
    61: { id: 297, mode: 'NU' },
  },
  5: {
    // A burning wreck (2w) and tiki torches (2p), lit in NU.
    17: { id: 435, mode: 'NU' },
    57: { id: 482, mode: 'NU' },
    // The farms' and houses' chests: yp, 6a, yz, and the Barbarian's body (8j).
    24: { id: 420, mode: 'NU' },
    25: { id: 431, mode: 'NU' },
    26: { id: 430, mode: 'NU' },
    73: { id: 477, mode: 'NU' },
    // A barrel (yn), jars (6i, 6j, 6k).
    30: { id: 418, mode: 'NU' },
    45: { id: 443, mode: 'NU' },
    46: { id: 444, mode: 'NU' },
    47: { id: 445, mode: 'NU' },
    // The swinging heads (6L), a pile of skulls and rocks (6n).
    48: { id: 446, mode: 'NU' },
    50: { id: 448, mode: 'NU' },
    // An exploding chest (6t): only scenery here.
    82: { id: 454, mode: 'NU' },
    // The lakes' chests (5g, 5f) and the swinging heads' pole (5k).
    106: { id: 502, mode: 'NU' },
    107: { id: 504, mode: 'NU' },
    111: { id: 510, mode: 'NU' },
    // FireSmall, FireMedium, FireLarge: the houses' fires.
    112: { id: 160, mode: 'ON' },
    113: { id: 161, mode: 'ON' },
    114: { id: 162, mode: 'ON' },
  },
};

/** A DS1's objects (type 2; type 1 are its monsters), with where each stands from the centre of its first cell. */
export const placedObjects = (objects: readonly Ds1Object[]) => objects.filter((o) => o.type === 2).map((o) => ({ id: o.id, ...subtileAt(o.x, o.y) }));

/** Subtile (sx, sy)'s middle, from the centre of a preset's first cell (extract-tristram.ts's `at`). */
export const subtileAt = (sx: number, sy: number) => ({ x: (sx - sy) * 16, y: (sx + sy + 1) * 8 - 40 });

/** How many indexes each act's table holds: past it, an index is objects.txt's row 150 below it. */
export const PRESET_TABLE = 150;

/**
 * The objects.txt row and mode a DS1's object stands for in an act (1-5): null where D2 lays nothing, undefined where
 * it's an index this table doesn't have.
 */
export function roomObject(act: number, index: number): RoomObject | null | undefined {
  if (index >= PRESET_TABLE) return { id: index - PRESET_TABLE, mode: 'NU' };
  return ROOM_OBJECTS[act]?.[index];
}
