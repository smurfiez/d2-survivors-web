// Diablo II's .txt tables, as an install must have them for the extraction (HOR-845). Context.readTable (lib.ts) reads
// a table that isn't there as an empty one, and every extractor then writes its part without it: a monster catalog
// with no monster, no skill icons, no unique items. Two players' setups "finished" that way. A classic install whose
// patch_d2.mpq has no tables (a mod's, or a patch from before 1.10) is read from LoD's own archives, whose tables are
// 1.07's: no monstats2.txt or skilldesc.txt, and monstats.txt without its Id column.
//
// So an install is checked as it's opened (tools/mpq.ts, tools/install.ts): its tables must be 1.14's (checkTables),
// and a table an extractor asks for must be there, with rows (requireTables). Either failure is a GameDataError, which
// names the table and the install, for the setup screen to say what to do (desktop/setup/failure.ts).
//
// The check sits in the install readers, which the parts are fingerprinted without (tools/extract-parts.ts
// PINNED_READERS): it changes nothing a whole install extracts, so no part extracts again for it.
// No import, so the browser's lanes run it as Node does.
import type { Archives } from './archives.ts';

/** The code a GameDataError carries, which the setup screen words (desktop/setup/failure.ts). */
export const GAME_DATA = 'EGAMEDATA';

/** An install whose tables won't do: missing, empty, or not 1.14's. */
export class GameDataError extends Error {
  readonly code = GAME_DATA;
  /** The file at fault, as the install names it: a table's MPQ path, or an MPQ. */
  readonly path: string;
  readonly install: string;

  constructor(message: string, path: string, install: string) {
    super(message);
    this.name = 'GameDataError';
    this.path = path;
    this.install = install;
  }
}

const EXCEL = /^data\\global\\excel\\([^\\]+)\.txt$/i;

/** Tables an extractor reads only when they're there (extract-automap.ts writes its part as missing without it). */
const OPTIONAL_TABLES = new Set(['automap']);

/**
 * The tables only patch 1.10 and later have, and a column 1.14's have that LoD's own (1.07's) don't (its monstats.txt
 * starts at Class): without them an install's tables are older than the extraction reads.
 */
const PATCH_TABLES = ['monstats2', 'skilldesc', 'monlvl', 'monseq'];
const SHAPES: Record<string, string> = { monstats: 'Id' };

const tablePath = (name: string) => `data\\global\\excel\\${name}.txt`;

/** A table's header, then whether a row follows it. */
function shape(bytes: Uint8Array) {
  let end = bytes.indexOf(10);
  if (end < 0) end = bytes.length;
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, end)).replace(/\r$/, '');
  let rows = false;
  for (let i = end + 1; i < bytes.length && !rows; i++) rows = bytes[i] !== 10 && bytes[i] !== 13;
  return { columns: header.split('\t'), rows };
}

const advice = 'Update Diablo II to patch 1.14 (or repair Diablo II: Resurrected), or pick a copy without mods.';

/** Throws a GameDataError unless `archives` holds 1.14's tables: those patch 1.10 brought, and 1.14's columns. */
export function checkTables(archives: Archives, install: string) {
  for (const name of PATCH_TABLES) {
    if (!archives.has(tablePath(name))) throw new GameDataError(`${install} has no ${name}.txt: its Diablo II tables are older than patch 1.14's, or a mod's. ${advice}`, tablePath(name), install);
  }
  for (const [name, column] of Object.entries(SHAPES)) {
    const bytes = archives.read(tablePath(name));
    if (!bytes) throw new GameDataError(`${install} has no ${name}.txt. ${advice}`, tablePath(name), install);
    if (!shape(bytes).columns.includes(column)) {
      throw new GameDataError(`${install}'s ${name}.txt has no ${column} column: its Diablo II tables are older than patch 1.14's, or a mod's. ${advice}`, tablePath(name), install);
    }
  }
}

/**
 * `archives`, but a table read that comes back missing, or with no rows, throws a GameDataError naming it and the
 * install, rather than reading as an empty table.
 */
export function requireTables(archives: Archives, install: string): Archives {
  return {
    read(path) {
      const data = archives.read(path);
      const table = EXCEL.exec(path.replace(/\//g, '\\'));
      if (!table || OPTIONAL_TABLES.has(table[1].toLowerCase())) return data;
      if (!data) throw new GameDataError(`${install} has no ${table[1]}.txt. ${advice}`, path, install);
      if (!shape(data).rows) throw new GameDataError(`${install}'s ${table[1]}.txt is empty. ${advice}`, path, install);
      return data;
    },
    has: (path) => archives.has(path),
    close: () => archives.close(),
  };
}

/** `archives` checked (checkTables) and holding to its tables (requireTables); closed when the check fails. */
export function withTables(archives: Archives, install: string): Archives {
  try {
    checkTables(archives, install);
  } catch (error) {
    archives.close();
    throw error;
  }
  return requireTables(archives, install);
}
