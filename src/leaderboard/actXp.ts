// The most experience one act gives, by where it's played (HOR-3706): written by tools/harness/xp-ceiling.ts from the
// balance harness's careers and Terror climbs, never by hand. Each is the most any hero of the measure earned in one act
// there, as the game counts it before ExpRatio (experience.ts gainExperience's `raw`: her kills' and chests' experience
// with the shrine's and her gear's bonus, src/game/Game.ts gainXp). The Hardcore ladder's ceiling (life.ts creditActs)
// credits a hero that much, times ACT_XP_MARGIN, for each act the service saw her play.

/** What the table was measured on: the commit, the runs and when. */
export const ACT_XP_SOURCE = 'a2ad7d64, 84 runs (careers and Terror climbs, smart builds), 2026-10-27';

/** By difficulty and act ('normal:1' … 'hell:5', and a difficulty's Secret Cow Level, 'hell:cows'). */
export const ACT_XP: Readonly<Record<string, number>> = {
  'normal:1': 6510,
  'normal:2': 9323,
  'normal:3': 38080,
  'normal:4': 70491,
  'normal:5': 638847,
  'nightmare:1': 1130244,
  'nightmare:2': 1131156,
  'nightmare:3': 1453544,
  'nightmare:4': 3773455,
  'nightmare:5': 2837565,
  'hell:1': 6275746,
  'hell:2': 6513703,
  'hell:3': 17925380,
  'hell:4': 30753026,
  'hell:5': 72987898,
};

/** By Terror tier, ascending: [tier, the most an act of that tier gave]. A tier past the last measured takes the last's. */
export const ACT_XP_TIERS: readonly (readonly [tier: number, xp: number])[] = [
  [1, 100539620],
  [2, 137703625],
  [3, 204643660],
  [4, 211921499],
  [5, 237319537],
  [6, 249779546],
  [7, 266378509],
  [8, 266378509],
  [9, 328708604],
  [10, 345896496],
  [11, 345896496],
  [12, 345896496],
  [13, 345896496],
  [14, 345896496],
  [15, 345896496],
  [16, 345896496],
  [17, 345896496],
  [19, 345896496],
];
