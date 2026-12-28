// D2R's .txt tables put back in 1.14's shape, for the extractors (HOR-493, docs/design/2026-10-18-d2r-tables.md). No
// Node import, so the browser's worker runs it as Node does.
//
// D2R 3.x keeps 1.14's tables, in 1.14's row order, and appends its own rows after them (the Warlock, its skills and
// items, new monsters, the HD sounds). It renames some columns (`Id` is `*Id`, `Emax` is `EMax`), turns one around
// (`enabled` is `disabled`), respells some rows (Sword Mastery is Blade Mastery) and changes some numbers (the 2.4
// and later patches, the ladder seasons). `excel\base\` is the same tables without the ladder-season rows, so it is
// read first (archives.ts cascNames). This takes each table back to 1.14's: its row count, its column names, its row
// names, and 1.14's value where D2R changed one the extraction carries into the game (pins.ts TABLE_PINS). Columns D2R
// added are left in: the extractors read columns by name, so they never see them.
import type { Archives } from '../archives.ts';
import { AFFIX_TINTS, SPACED_SOUNDS, TABLE_PINS } from './pins.ts';

export interface Table {
  columns: string[];
  rows: string[][];
}

/** How one table goes back to 1.14's. */
export interface TableRule {
  /** 1.14's row count: D2R's rows after these are its own. */
  rows?: number;
  /** D2R's column name → 1.14's. */
  columns?: Record<string, string>;
  /** Cell values D2R respelled, by column: D2R's → 1.14's. */
  respell?: Record<string, Record<string, string>>;
  /** What else differs in shape, after the renames and before the pins. */
  fix?: (table: Table, archives: Archives) => void;
}

/** 1.14's values where D2R changed them, by table: the key column, then by its value each column's 1.14 value. */
export interface TablePins {
  /** The column that names a row; the first column when not given. */
  key?: string;
  rows: Record<string, Record<string, string>>;
}

// Bytes as Latin-1 text and back, so every byte survives the round trip (the extractors decode the result as UTF-8).
const latin1 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return s;
};
const toBytes = (s: string) => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
};

/** A table as Context.readTable reads it: a header line, then one line per row (blank lines dropped). */
export function parseTable(bytes: Uint8Array): Table {
  const [header, ...lines] = latin1(bytes).split(/\r?\n/);
  return { columns: header.split('\t'), rows: lines.filter(Boolean).map((line) => line.split('\t')) };
}

export function serializeTable({ columns, rows }: Table): Uint8Array {
  return toBytes([columns.join('\t'), ...rows.map((row) => row.join('\t'))].join('\r\n') + '\r\n');
}

/** A column's index, or -1. Context.readTable keeps the last of two columns of one name, so this does too. */
export const columnOf = (table: Table, name: string) => table.columns.lastIndexOf(name);

/**
 * Sets 1.14's values (`pins`) in the rows they name; the rows it can't find (another D2R build's table), by name. A
 * column D2R dropped comes back, empty but where pinned.
 */
export function applyPins(table: Table, { key, rows }: TablePins): string[] {
  const at = key ? columnOf(table, key) : 0;
  if (at < 0) return Object.keys(rows);
  const missing: string[] = [];
  for (const [value, cells] of Object.entries(rows)) {
    const row = table.rows.find((r) => r[at] === value);
    if (!row) {
      missing.push(value);
      continue;
    }
    for (const [column, pinned] of Object.entries(cells)) {
      let c = columnOf(table, column);
      if (c < 0) c = table.columns.push(column) - 1;
      while (row.length <= c) row.push('');
      row[c] = pinned;
    }
  }
  return missing;
}

/** monstats.txt's treasure classes: D2R's names for 1.14's TreasureClass1-4, per difficulty. */
const TREASURE_CLASSES = Object.fromEntries(
  ['', '(N)', '(H)'].flatMap((difficulty) =>
    ['', 'Champ', 'Unique', 'Quest'].map((kind, i) => [`TreasureClass${kind}${difficulty}`, `TreasureClass${i + 1}${difficulty}`]),
  ),
);
/** levels.txt's monster levels: D2R's names for 1.14's MonLvl1-3 and MonLvl1Ex-3Ex. */
const MONSTER_LEVELS = Object.fromEntries(
  ['', 'Ex'].flatMap((ex) => ['', '(N)', '(H)'].map((difficulty, i) => [`MonLvl${ex}${difficulty}`, `MonLvl${i + 1}${ex}`])),
);
/** Nihlathak's missiles, which 1.14 spells `nehlithak…`. */
const NIHLATHAK = Object.fromEntries(
  ['control', 'swoosh', 'debris1', 'debris2', 'debris3', 'debris4', 'glow', 'hole', 'holelight', 'glow2', 'bonechips'].map((part) => [
    `nihlathak${part}`,
    `nehlithak${part}`,
  ]),
);
/** Sword Mastery, which D2R calls Blade Mastery, in each column that names it. */
const SWORD_MASTERY = { skill: { 'Blade Mastery': 'Sword Mastery' }, skilldesc: { 'blade mastery': 'sword mastery' }, passivestate: { blademastery: 'swordmastery' } };
const MISSILE_COLUMNS = [
  'srvmissile', 'srvmissilea', 'srvmissileb', 'srvmissilec', 'cltmissile', 'cltmissilea', 'cltmissileb', 'cltmissilec', 'cltmissiled',
];

export const TABLES: Record<string, TableRule> = {
  sounds: {
    rows: 4699,
    // D2R keeps a sound's volume as a range it picks from; its top is where 1.14's one volume was (4,207 of 4,699 the
    // same). The sounds are D2R's SD files, so their volumes are D2R's too (docs/design/2026-10-18-d2r-tables.md).
    columns: { '*Index': 'Index', 'Volume Max': 'Volume' },
    fix(table) {
      // 1.14's files are WAVs (archives.ts reads each from its FLAC), some with spaces D2R made underscores.
      const spaced = new Map(SPACED_SOUNDS.map((name) => [name.replace(/ /g, '_'), name]));
      const file = columnOf(table, 'FileName');
      for (const row of table.rows) {
        const name = row[file].replace(/\.flac$/i, '');
        row[file] = `${spaced.get(name.toLowerCase()) ?? name}.wav`;
      }
    },
  },
  soundenviron: {
    rows: 50,
    fix(table, archives) {
      // D2R names each sound; 1.14 gives its sounds.txt Index (0 for none, or one D2R added).
      const sounds = parseTable(archives.read('data\\global\\excel\\sounds.txt') ?? new Uint8Array());
      const [name, index] = [columnOf(sounds, 'Sound'), columnOf(sounds, 'Index')];
      const byName = new Map(sounds.rows.map((row) => [row[name], row[index]]));
      for (const column of ['Song', 'Day Ambience', 'Night Ambience', 'Day Event', 'Night Event']) {
        const at = columnOf(table, column);
        if (at >= 0) for (const row of table.rows) if (!/^\d+$/.test(row[at])) row[at] = byName.get(row[at]) ?? '0';
      }
    },
  },
  skills: {
    rows: 357,
    columns: { '*Id': 'Id' },
    respell: { ...SWORD_MASTERY, ...Object.fromEntries(MISSILE_COLUMNS.map((column) => [column, NIHLATHAK])) },
  },
  skilldesc: { rows: 221, respell: { skilldesc: SWORD_MASTERY.skilldesc } },
  states: { rows: 185, columns: { '*ID': 'id' }, respell: { state: SWORD_MASTERY.passivestate } },
  missiles: {
    rows: 684,
    columns: { '*ID': 'Id', EMax: 'Emax' },
    respell: Object.fromEntries(
      ['Missile', 'SubMissile1', 'SubMissile2', 'SubMissile3', 'HitSubMissile1', 'HitSubMissile2', 'HitSubMissile3', 'HitSubMissile4'].flatMap(
        (column) => [column, `Clt${column}`].map((c) => [c, NIHLATHAK]),
      ),
    ),
    fix(table) {
      // D2R writes some ranges as formulas, `90 + (lvl * 25)`, where 1.14 has their first term.
      const range = columnOf(table, 'Range');
      for (const row of table.rows) {
        const formula = /^\s*(-?\d+)\s*\+/.exec(row[range]);
        if (formula) row[range] = formula[1];
      }
    },
  },
  overlay: { rows: 294, columns: { '*Frames': 'Frames' } },
  monstats: {
    rows: 735,
    columns: { '*hcIdx': 'hcIdx', ...TREASURE_CLASSES },
    respell: {
      // 1.14 has two cr_lancer8 rows; D2R renamed the second cr_lancer9.
      Id: { cr_lancer9: 'cr_lancer8' },
      Skill1: { MonLeap: 'Leap', MonLeapAttack: 'Leap Attack' },
      Skill4: { MonHolyFreeze: 'Holy Freeze' },
      ...Object.fromEntries(['MissA1', 'MissA2', 'MissS1', 'MissS2', 'MissS3', 'MissS4', 'MissC', 'MissSQ'].map((column) => [column, NIHLATHAK])),
    },
  },
  monstats2: { rows: 610 },
  monsounds: { rows: 141 },
  monseq: { rows: 1010 },
  monpreset: { rows: 229 },
  monumod: { rows: 43 },
  monai: { rows: 148 },
  levels: { columns: { '*IsInside': 'IsInside', ...MONSTER_LEVELS } },
  lvlprest: { rows: 1092 },
  superuniques: { rows: 67 },
  uniqueitems: {
    rows: 402,
    fix(table) {
      // D2R's `disabled` is 1.14's `enabled` turned around; a row with no code (a header) is neither.
      const at = columnOf(table, 'disabled');
      const code = columnOf(table, 'code');
      table.columns[at] = 'enabled';
      for (const row of table.rows) row[at] = !row[code] ? '' : row[at] === '1' ? '0' : '1';
    },
  },
  armor: { rows: 203 },
  // 1.14 spells this column alternateGfx in weapons.txt (alternategfx in armor.txt); the extractors read it as spelled.
  weapons: { rows: 307, columns: { alternategfx: 'alternateGfx' } },
  misc: { rows: 152 },
  magicprefix: { rows: 670, fix: (table) => affixTints(table, 'magicprefix') },
  magicsuffix: { rows: 748, fix: (table) => affixTints(table, 'magicsuffix') },
  itemstatcost: { rows: 359 },
  properties: { rows: 269 },
  objects: { rows: 574, columns: { '*ID': 'Id' } },
  charstats: { rows: 8 },
  plrtype: { rows: 8 },
  inventory: {
    fix(table) {
      // D2R put the Warlock's two rows among 1.14's; the extractors find rows by class.
      const at = columnOf(table, 'class');
      table.rows = table.rows.filter((row) => !/^Warlock/.test(row[at]));
    },
  },
};

/**
 * The affixes' tints (MagicPrefix/MagicSuffix.txt transform and transformcolor): D2R dropped the `transform` flag, keeping
 * the colour only where it tints, and took the tint off some (pins.ts AFFIX_TINTS).
 */
function affixTints(table: Table, name: string) {
  const color = columnOf(table, 'transformcolor');
  const flag = table.columns.push('transform') - 1;
  const { tints, none = [] } = AFFIX_TINTS[name];
  for (const [tint, rows] of Object.entries(tints)) for (const at of rows) if (table.rows[at]) table.rows[at][color] = tint;
  table.rows.forEach((row, at) => {
    while (row.length < flag) row.push('');
    row[flag] = row[color] && !none.includes(at) ? '1' : '';
  });
}

/** D2R's table `name` (lowercase, e.g. `skills`) as 1.14 has it. */
export function adaptTable(name: string, data: Uint8Array, archives: Archives): Uint8Array {
  const rule = TABLES[name];
  const pins = TABLE_PINS[name];
  if (!rule && !pins) return data;
  const table = parseTable(data);
  if (rule?.rows !== undefined) table.rows = table.rows.slice(0, rule.rows);
  if (rule?.columns) table.columns = table.columns.map((column) => rule.columns![column] ?? column);
  for (const [column, names] of Object.entries(rule?.respell ?? {})) {
    const at = columnOf(table, column);
    if (at >= 0) for (const row of table.rows) if (Object.hasOwn(names, row[at])) row[at] = names[row[at]];
  }
  rule?.fix?.(table, archives);
  const missing = pins ? applyPins(table, pins) : [];
  // Another D2R build may have moved a row: the rest of the extraction goes on, with this said.
  if (missing.length) console.warn(`D2R ${name}.txt: no ${missing.join(', ')} to give 1.14's values to`);
  return serializeTable(table);
}
