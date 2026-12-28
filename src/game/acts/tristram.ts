import type { Area, Stretch } from '../terrain.ts';
import type { StageDef } from './types.ts';

/**
 * Tristram (HOR-1634, the Search for Cain: cainSearch.ts), through the red portal the five Cairn Stones open. A detour
 * from Act I on the Moo Moo Farm's machinery (stage.ts enterFarm, leaveFarm): Act I's clock stands still while the hero
 * is there, its monsters come at the level of the area she left (acts/cows.ts farmLevel's, at their whole life), and
 * Cain's gibbet hangs in its middle. Freeing him, or its time running out, opens its portal back to Act I.
 *
 * D2's 1.14 tables:
 * - levels.txt "Act 1 - Tristram" (Id 38): mon1-mon4 skeleton2, goatman2, fallenshaman2, sk_archer1 (the same on
 *   Nightmare and Hell), the catalog's Act I area "Tristram"; SoundEnv the `tristram` music (audio.json), and its
 *   ambience by its name (areas.ts).
 * - Its look: D2's own map of it (HOR-2032, tristram.json: lvlprest.txt's Tri_Town4.ds1, tristramMap.ts), laid round
 *   the hero as she comes through, its gibbet at its preset spot; an extraction from before it lays Act I's floor with
 *   D2's Tristram preset pieces as scenery (TRISTRAM_AREA, scenery.json's `tristram` set, HOR-1632) instead.
 * - Griswold stays the field's 4:45 event (acts/act1.ts), so Wirt's Leg and the cow portal are as they were.
 */

/** levels.txt Tristram's LevelName, as D2's string tables print it. */
export const TRISTRAM_NAME = 'Tristram';

/** Its length: two minutes, as the farm has three (FARM_LENGTH). Then its portal back opens, Cain freed or not. */
export const TRISTRAM_LENGTH = 120;

export const TRISTRAM: StageDef = {
  numeral: '',
  name: TRISTRAM_NAME,
  zone: TRISTRAM_NAME,
  length: TRISTRAM_LENGTH,
  // Fallen Shamans lead packs of Carvers and raise them, as in the Stony Field.
  phases: [{ until: Infinity, zone: TRISTRAM_NAME, monsters: ['skeleton2', 'goatman2', { id: 'fallenshaman2', weight: 0.4 }, 'sk_archer1'] }],
  events: [],
};

/**
 * Its look (terrain.ts's Area): D2's Tristram (levels.txt LevelType "Act 1 - Tristram") is Act I's wilderness tile set
 * round the village, so the Stony Field's floor, the way the portal comes from it in D2; and D2's Tristram pieces as
 * its scenery (scenery.json's `tristram` set: Tri_Town4.ds1's houses as preset rooms, its trees, graves and the rogues'
 * corpses scattered). Here, not in terrain.ts: the extraction's floors and automap bundle that, and none of this is theirs.
 */
export const TRISTRAM_AREA: Area = { name: TRISTRAM_NAME, floor: 'stony-field', scenery: 'tristram' };

/**
 * Tristram laid as D2's map (HOR-2032, tristramView.ts): no scenery scattered round it, the map is all of it. The
 * Stony Field's floor lies past its edge, where only a phone held upright at a corner sees (campEye's EYE_LEASH).
 */
export const TRISTRAM_MAP_AREA: Area = { name: TRISTRAM_NAME, floor: 'stony-field', scenery: null };

/**
 * Tristram as one stretch, on the way out of Act I: nothing in it changes look (terrain.ts farmStretch's way). `map`:
 * laid as D2's own map (TRISTRAM_MAP_AREA), else on Act I's grass (TRISTRAM_AREA).
 */
export function tristramStretch(act: number, map = false): Stretch {
  return { area: map ? TRISTRAM_MAP_AREA : TRISTRAM_AREA, start: 0, end: TRISTRAM_LENGTH, act, index: -1 };
}
