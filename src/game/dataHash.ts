// The game data's hash (HOR-7086, the co-op design's §2.14): the extracted tables the simulation plays by, hashed, so an
// input log (inputLog.ts) says which data it was played on and a replay on other data is refused before it starts.
// Classic 1.14 and D2R extract the same tables, so both give the same hash: D2R's put back in 1.14's shape
// (tools/casc/tables.ts, pins.ts), and by the extractors that read what D2R changed besides (HOR-7941: its hirelings'
// Nightmare and Hell rows and pettype.txt's idx, extract-hirelings.ts; its sets, set items, stat descriptions,
// Conviction's item type and Famine's row, item-stats.ts SET_PINS and the rest; objgroup.txt's key and objects.txt's
// Parm7, extract-scenery.ts groupKey and parm7Of). Till then a D2R install hashed otherwise, and
// the server, which plays a run only on data it holds a simulation for, refused its online starts; an extraction made
// before still does, till its Items, Hirelings and Scenery parts are extracted again. The art, sounds and the camp's
// pictures aren't in it: they never move what plays.
//
// Computed once a page, only where a run is recorded, from the files the game fetches anyway (the browser's cache has
// them): about 12 MB of text, some tens of milliseconds.
import { d2Url } from './d2url.ts';
import { HASHED_FILES, hashTexts } from './hashTexts.ts';

// The hash itself is hashTexts.ts's, which reads no page: the server checks an uploaded sim pack by it (HOR-8709).
export { DATA_FILES, fnv1a64, HASHED_FILES, hashTexts } from './hashTexts.ts';

let pending: Promise<string> | null = null;

/**
 * The hash of the data this page plays on, where the page is told it rather than working it out (HOR-7535): a replay's
 * page plays on the sim pack the job names by it, and hashing its 12 MB again was a seventh of a short replay's time.
 * It goes only into the log the page records, which nothing reads back.
 */
export function knownDataHash(hash: string) {
  pending = Promise.resolve(hash);
}

/** The hash of the data this page plays on (a file it can't fetch hashes as missing). */
export function dataHash(): Promise<string> {
  return (pending ??= Promise.all(
    HASHED_FILES.map(async (file) => {
      try {
        const response = await fetch(d2Url(file));
        return [file, response.ok ? await response.text() : null] as const;
      } catch {
        return [file, null] as const;
      }
    }),
  ).then(hashTexts));
}
