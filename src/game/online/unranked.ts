// Why a ranked run stopped ranking (HOR-9459), shared by the server that decides it (online/src/runs.ts batch) and the
// game that says it (lines.ts unrankedLine). Its own file, with nothing the Worker can't load: api.ts reads the page's
// build settings.

/**
 * The rule that took a ranked run off the board: its game fell behind real time, it paused past the cap, it won with
 * no last boss's fall, it found an item outside its rolls, or its hero is one no play makes.
 */
export const UNRANKED_CAUSES = ['slow', 'paused', 'boss', 'item', 'hero'] as const;
export type UnrankedCause = (typeof UNRANKED_CAUSES)[number];
