// HOR-455: elite packs at D2's rate. levels.txt gives each area MonUMin-MonUMax champion and unique packs (MonU
// placements: one in five a champion pack, the rest random uniques, randomUniques.ts), besides the MonDen monsters
// that are its field; the two columns hold on Nightmare and Hell, where MonDen stays Normal's and MonU grows three to
// six times. So here the packs come in proportion to the field: one for every AREA_MONSTERS / MonU monsters of the
// horde that come onto it (stage.ts Director), in the area the hero walks.
import type { Difficulty } from './difficulty.ts';
import { DIFFICULTIES } from './difficulty.ts';

type Range = [min: number, max: number];

/**
 * levels.txt 1.14's MonUMin-MonUMax on Normal, Nightmare and Hell (MonUMin(N)… MonUMax(H)) for the D2 areas the acts
 * walk, a blank cell as 0. Where an act's stretch is several of D2's levels, the first: the Catacombs' Level 1 (all
 * four alike), the Claw Viper Temple's, the Crystalline Passage's (Crystalized Cavern Level 1), the Glacial Trail's
 * (Level 2), the Ancients' Way's (Glacial Caves Level 1), the Frozen River's (Cellar of Pity), the Frigid Highlands'
 * (Rigid Highlands), the Frozen Tundra's (Tundra Wastelands), the Chaos Sanctuary's (Chaos Sanctum), the Worldstone
 * Keep's, and Nihlathak's Temple's (its Halls of Anguish: the temple's own entrance holds none).
 */
export const MON_U: Record<string, [Range, Range, Range]> = {
  'Blood Moor': [[0, 0], [4, 5], [7, 9]],
  'Cold Plains': [[1, 1], [4, 5], [7, 9]],
  'Stony Field': [[1, 2], [4, 6], [7, 9]],
  'Dark Wood': [[1, 2], [4, 6], [7, 9]],
  'Tamoe Highland': [[1, 2], [4, 6], [7, 9]],
  Catacombs: [[1, 2], [4, 5], [6, 8]],
  'The Secret Cow Level': [[0, 1], [3, 4], [6, 8]],
  'Rocky Waste': [[1, 2], [4, 6], [7, 9]],
  'Dry Hills': [[1, 2], [4, 6], [7, 9]],
  'Far Oasis': [[1, 2], [4, 6], [7, 9]],
  'Lost City': [[1, 2], [4, 6], [7, 9]],
  'Valley of Snakes': [[1, 2], [4, 6], [7, 9]],
  'Claw Viper Temple': [[0, 1], [3, 4], [6, 8]],
  'Arcane Sanctuary': [[0, 1], [4, 5], [7, 9]],
  "Tal Rasha's Tomb": [[0, 2], [4, 6], [7, 9]],
  'Spider Forest': [[1, 2], [4, 6], [10, 15]],
  'Great Marsh': [[1, 2], [4, 6], [10, 15]],
  'Flayer Jungle': [[1, 2], [4, 6], [10, 15]],
  'Lower Kurast': [[1, 2], [4, 6], [7, 9]],
  'Kurast Bazaar': [[1, 2], [4, 6], [7, 9]],
  'Upper Kurast': [[1, 2], [4, 6], [7, 9]],
  'Kurast Causeway': [[1, 2], [4, 6], [7, 9]],
  Travincal: [[0, 1], [3, 5], [6, 8]],
  'Durance of Hate': [[1, 2], [3, 4], [5, 7]],
  'Outer Steppes': [[0, 1], [5, 6], [8, 10]],
  'Plains of Despair': [[0, 1], [5, 6], [8, 10]],
  'City of the Damned': [[0, 1], [5, 6], [8, 10]],
  'River of Flame': [[0, 1], [4, 5], [6, 7]],
  'Chaos Sanctuary': [[0, 1], [4, 5], [6, 7]],
  'Bloody Foothills': [[1, 2], [3, 5], [4, 6]],
  'Frigid Highlands': [[1, 2], [6, 7], [9, 11]],
  'Arreat Plateau': [[1, 2], [6, 7], [9, 11]],
  'Crystalline Passage': [[0, 1], [4, 5], [7, 9]],
  'Frozen River': [[0, 1], [3, 4], [6, 8]],
  'Glacial Trail': [[0, 1], [4, 5], [7, 9]],
  'Frozen Tundra': [[2, 3], [4, 6], [9, 11]],
  "Ancients' Way": [[0, 1], [4, 5], [7, 9]],
  'Arreat Summit': [[0, 0], [0, 0], [0, 0]],
  "Nihlathak's Temple": [[0, 0], [2, 3], [6, 7]],
  'Halls of Vaught': [[0, 0], [0, 0], [0, 0]],
  'Worldstone Keep': [[0, 0], [2, 3], [6, 8]],
  'Throne of Destruction': [[0, 0], [1, 2], [4, 5]],
};

/** An area the table doesn't name: D2's wilderness (the Stony Field, the desert, Kurast). */
const WILDERNESS: [Range, Range, Range] = [[1, 2], [4, 6], [7, 9]];

/**
 * The monsters a D2 wilderness area holds, as the pace review estimates them (docs/design/2026-10-17-pacing-research
 * d2.md, lever 4: about 100-200, at MonDen 520-880): with its 1-2 packs on Normal, one pack for every 125 monsters.
 * Nightmare's 4-6 make it one in 37 and Hell's 7-9 one in 23, the Act III jungles' 10-15 one in 15.
 */
export const AREA_MONSTERS = 187.5;

/** levels.txt's mean MonU for `zone` on `difficulty`: the packs D2 places in the area. */
export function areaPacks(zone: string | undefined, difficulty: Difficulty) {
  const [min, max] = (zone !== undefined && MON_U[zone] ? MON_U[zone] : WILDERNESS)[DIFFICULTIES.indexOf(difficulty)];
  return (min + max) / 2;
}

/** The elite packs each monster of the horde that comes onto the field in `zone` brings (a fraction: 1/125 in the Stony Field). */
export function packsPerMonster(zone: string | undefined, difficulty: Difficulty) {
  return areaPacks(zone, difficulty) / AREA_MONSTERS;
}

/**
 * The share of levels.txt's packs a Nightmare or Hell field brings, fresh run or continued (phase-2 with HOR-530,
 * docs/balance/2026-10-18-phase-2-plus-530.md). With HOR-530's shares and full hits on top of D2's MonU, a unique pack's
 * blows and auras dealt 15-21% of what a veteran took (main: 4-9%), and 36-57% of the veteran arms' runs died against
 * the bands' 10-25%. At half, 29-50% (within 14 runs' noise of before, the same way on every arm), the uniques' share
 * 11-21%, power over threat unchanged. Normal keeps D2's rate. Back at D2's whole rate with the mercenaries (HOR-1686,
 * docs/balance/2026-10-21-mercenaries.md): the AFK gate's threat answer to a merc who keeps fighting for a hero who
 * stands still; fresh Hell's kiting bot dies more (93% of 14, from 71%).
 */
export const HARD_PACKS = 1;

/** The elite packs each monster of the horde brings in `zone` on `difficulty`: D2's (packsPerMonster), HARD_PACKS of it past Normal. */
export function packRate(zone: string | undefined, difficulty: Difficulty) {
  return packsPerMonster(zone, difficulty) * (difficulty === 'normal' ? 1 : HARD_PACKS);
}

/**
 * A normal player's kills a minute, by difficulty and for a Terror tier (HOR-993): the harness's god-mode heroes' means
 * on 19 Oct (Normal 558, Nightmare 435, Hell 356, Terror 4 453). Up to this pace the field's elite packs come as above,
 * in proportion to its monsters; past it they come by paceShare.
 */
export const NORMAL_PACE: Record<Difficulty | 'terror', number> = { normal: 560, nightmare: 435, hell: 355, terror: 450 };

/**
 * What killing `x` times a normal player's pace pays, in elite packs over a normal player's (HOR-993): x itself up to
 * 1, then 3 - 4 / (x + 1), so twice the pace pays 1.67 times, four times 2.2, nine times 2.6 and nothing reaches 3. It's
 * D2's own farming curve. An area holds only so many monsters and they're walked to, so D2's fastest farmers find two to
 * three times an average player's loot an hour, not ten; a survivors field refills as fast as it's cleared and, with
 * packs in proportion to its monsters, paid a hero killing 2,000 a minute (a Terror 4 run, 20261019.2) five times a
 * normal player's elites and their drops. The curve meets the line at 1 with the same slope, so no pace pays less than
 * a slower one.
 */
export const pacePay = (x: number) => (x <= 1 ? x : 3 - 4 / (x + 1));

/** The share of its packs each monster the field sends brings at `x` times a normal player's kills (pacePay over x). */
export const paceShare = (x: number) => (x <= 1 ? 1 : pacePay(x) / x);
