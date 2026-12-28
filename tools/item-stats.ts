// Uniques', set items' and runewords' D2 properties → public/d2/itemstats.json (src/game/itemStats.ts reads it)
// What each unique the game drops carries (uniqueitems.txt prop/par/min/max, through properties.txt to the item stats
// they set), each set item and its set (setitems.txt and sets.txt, HOR-174), each runeword and what its runes add
// (runes.txt and gems.txt, HOR-180), how D2 words those stats (itemstatcost.txt
// descfunc, descval and strings, dgrp groups, descpriority), the skills they name, the bases' defense, requirements and block (armor.txt, weapons.txt, misc.txt), and the classes'
// BlockFactor (charstats.txt), and the chances of each quality an item drops at (itemratio.txt, HOR-973).
import type { Context } from './lib.ts';
import { readStrings } from './tbl.ts';
import { D2R_ITEM_PROPERTIES, D2R_ITEM_SKILLS, D2R_ITEM_STATS, D2R_SET_ITEM_ROWS, D2R_SET_ROWS, D2R_UNIQUE_ROWS, type ItemProp } from './d2r-items.ts';
import { D2R_PROPERTIES, D2R_RUNEWORD_ROWS, D2R_SKILLS, D2R_STATS } from './d2r-runewords.ts';

type Row = Record<string, string>;

/** One item stat a property sets, and how (properties.txt funcN). */
interface PropStat {
  stat: string;
  func: number;
  /** properties.txt valN: the stat's param for func 21 (fireskill's 1, the Sorceress's class skills' 1). */
  val?: number;
}

/** A unique's property: its stats, rolled once between min and max (or given by par) as D2 does. */
interface Prop {
  stats: PropStat[];
  min: number;
  max: number;
  /** uniqueitems.txt parN: a skill's Id where D2 names one (an aura, a charge, a proc), else the number. */
  par?: number;
}

// properties.txt funcs whose stat isn't in the table, as D2's code sets them: +min, +max and +% damage on the weapon.
const DAMAGE_FUNCS: Record<number, PropStat[]> = {
  5: [{ stat: 'mindamage', func: 1 }],
  6: [{ stat: 'maxdamage', func: 1 }],
  7: [
    { stat: 'item_maxdamage_percent', func: 1 },
    { stat: 'item_mindamage_percent', func: 3 },
  ],
};

// Strings D2's item description writes in its own code rather than through itemstatcost.txt: the base lines, its
// requirements, and the stats it puts together (an element's min and max damage, Enhanced Damage, charges).
const STRINGS = [
  'ItemStats1h', // Defense:
  'ItemStats1r', // Chance to Block:
  'ItemStats1l', // One-Hand Damage:
  'ItemStats1m', // Two-Hand Damage:
  'ItemStats1e', // Required Strength:
  'ItemStats1f', // Required Dexterity:
  'ItemStats1p', // Required Level:
  'ItemStast1k', // to (in "2 to 7" damage and before a single skill)
  'strchrlvl', // Level
  'ModStre10d', // (%d/%d Charges)
  'Socketable', // Socketed, before a runeword's sockets (HOR-180): D2's code adds " (%d)"
  'ModStre9s', // Indestructible (HOR-5632)
  'ItemStats1i', // Quantity: (HOR-4663, a stack's)
  'Addsocketsui2', // Choose the item to which you wish to add sockets. (HOR-4663, Larzuk's Essence's box)
  'strModEnhancedDamage',
  'strModMinDamage',
  'strModMinDamageRange',
  'strModFireDamage',
  'strModFireDamageRange',
  'strModColdDamage',
  'strModColdDamageRange',
  'strModLightningDamage',
  'strModLightningDamageRange',
  'strModMagicDamage',
  'strModMagicDamageRange',
  'strModPoisonDamage',
  'strModPoisonDamageRange',
];

/** A set item's properties (HOR-174): its own, as a unique's, and its green bonuses. */
interface SetItemStats {
  level: number;
  props: Prop[];
  /** aprop1-5: what each place adds while it's on, its a and b properties. */
  bonus?: Prop[][];
  /** add func: a place is on with that many more of the set worn (count), or with that piece of it worn (item). */
  bonusBy?: 'count' | 'item';
  /** HOR-5632: properties.txt's indestruct, which sets no stat (`indestructible` in extractItemStats). */
  indestructible?: true;
  /** HOR-5125: add func 0's aprop1-5, which D2 applies with its own properties, always on. */
  alwaysOn?: Prop[];
  invColor?: string;
  color?: string;
}

/** A set's own bonuses (sets.txt): with 2, 3, 4 and 5 of it worn, and the whole set. */
interface SetStats {
  partial: Prop[][];
  full: Prop[];
}

/** A runeword (HOR-180): its D2 name, as its string reads, and its own properties (runes.txt T1Code1-7). */
interface RunewordStats {
  name: string;
  props: Prop[];
  indestructible?: true;
}

/** What a rune adds in a socket (gems.txt), by what it's socketed in: a weapon, a helm or body armour, a shield. */
interface RuneStats {
  weapon: Prop[];
  helm: Prop[];
  shield: Prop[];
}

/** 1.14's setitems.txt rows (127 set items and its Expansion row) and sets.txt rows (32 sets and Expansion). */
export const SET_ITEM_ROWS = 128;
const SET_ROWS = 33;

/**
 * 1.14's cells where D2R's setitems.txt and sets.txt changed a set's or a set item's properties (HOR-7941), by index.
 * Read as D2R's, a D2R install played other set bonuses, and its itemstats.json, with the data hash
 * (src/game/dataHash.ts), was another than 1.14's, which the server had no simulation to play online. They're 1.14's own
 * values, so a classic install's rows read the same. Put back here, not in tools/casc/pins.ts, which every part runs.
 */
export const SET_ITEM_PINS: Record<string, Row> = {
  "Bul-Kathos' Sacred Charge": { prop4: 'knock', min4: '1', max4: '1', prop5: 'dmg%', min5: '200', max5: '200' },
  "Naj's Circlet": { prop3: 'Light' },
};
/**
 * 1.14's itemstatcost.txt descfunc and descval where D2R's describe a stat by a string of their own (its descfunc 19,
 * HOR-7941), by Stat: itemstats.json carries them, and with them the data hash. The game words D2R's itself
 * (src/game/itemStats.ts D2R_REWORDED) for an extraction from before.
 */
export const STAT_PINS: Record<string, Row> = {
  // HOR-9458: D2R's Magic Resist % is descfunc 19 with a string of its own that 1.14's reader doesn't read; 1.14's own
  // rule ("Magic Resist +30%") on either install, for Bane's Wraithskin and Black Cleft.
  magicresist: { descfunc: '4', descval: '2' },
  passive_cold_pierce: { descfunc: '20', descval: '1' },
  maxcoldresist: { descfunc: '4', descval: '1' },
  armorclass_vs_hth: { descfunc: '1', descval: '1' },
  item_tohit_undead_perlevel: { descfunc: '6', descval: '1' },
  item_damage_undead_perlevel: { descfunc: '8', descval: '1' },
  item_find_gold_perlevel: { descfunc: '7', descval: '1' },
  item_maxhp_percent: { descfunc: '2', descval: '2' },
  item_tohit_perlevel: { descfunc: '6', descval: '1' },
  item_tohit_demon_perlevel: { descfunc: '6', descval: '1' },
  item_dexterity_perlevel: { descfunc: '6', descval: '1' },
  item_absorb_cold_perlevel: { descfunc: '6', descval: '1' },
  item_strength_perlevel: { descfunc: '6', descval: '1' },
  item_maxdamage_percent_perlevel: { descfunc: '8', descval: '1' },
  item_reanimate: { descval: '1' },
  item_stamina_perlevel: { descfunc: '6', descval: '1' },
  item_addexperience: { descfunc: '4', descval: '1' },
  item_reducedprices: { descfunc: '2', descval: '2' },
  item_regenstamina_perlevel: { descfunc: '8', descval: '2' },
  passive_pois_mastery: { descfunc: '4', descval: '1' },
  item_absorbmagic: { descfunc: '1', descval: '1' },
};
/** 1.14's skills.txt cells D2R left out (HOR-7941), by Id: Conviction's item type, which a class base's StaffMods ask. */
export const SKILL_PINS: Record<string, Row> = { 123: { itypea1: 'mele' } };
/** 1.14's runes.txt cells D2R changed (HOR-7941), by the runeword's game name: Famine's cold length (HOR-4810's row). */
export const RUNEWORD_PINS: Record<string, Row> = { Famine: { T1Param6: '100' } };
export const SET_PINS: Record<string, Row> = {
  "Civerb's Vestments": { PMin2a: '15', PMax2a: '15', FCode4: '', FParam4: '', FMin4: '', FMax4: '', FCode5: '', FMin5: '', FMax5: '' },
  "Iratha's Finery": { PCode3b: '', PMin3b: '', PMax3b: '' },
  "Vidala's Rig": { PCode2b: '', PMin2b: '', PMax2b: '', FCode1: 'dmg-cold', FParam1: '50', FMin1: '15', FMax1: '20' },
  "Milabrega's Regalia": { PCode2b: '', PParam2b: '', PCode3b: '', PMin3b: '', PMax3b: '' },
  "Cathan's Traps": { PCode2b: '', PMin2b: '', PMax2b: '' },
  "Infernal Tools": { FCode5: '', FMin5: '', FMax5: '', FCode6: '', FMin6: '', FMax6: '' },
  "Arctic Gear": {
    FCode1: 'cold-min', FParam1: '0', FMin1: '6', FMax1: '6', FCode2: 'cold-max', FMin2: '14', FMax2: '14', FCode3: 'cold-len', FMin3: '100',
    FMax3: '100', FCode4: 'nofreeze', FParam4: '0', FMin4: '1', FMax4: '1',
  },
  "Arcanna's Tricks": { PMin2a: '25', PMax2a: '25', PCode3b: '', PMin3b: '', PMax3b: '', FCode4: '', FMin4: '', FMax4: '' },
  "Heaven's Brethren": {
    PCode2a: 'regen-stam', PMin2a: '50', PMax2a: '50', PMin3a: '20', PMax3a: '20', PCode3b: '', PParam3b: '', PCode4a: 'dmg-fire', PMin4a: '30',
    PMax4a: '30', FCode5: '', FMin5: '', FMax5: '',
  },
  "Sazabi's Grand Tribute": { PCode2b: '', PMin2b: '', PMax2b: '', FCode4: '', FMin4: '', FMax4: '', FCode5: '', FMin5: '', FMax5: '' },
  "Bul-Kathos' Children": { FMin1: '20', FMax1: '20', FMin4: '25', FMax4: '25', FCode7: '', FMin7: '', FMax7: '', FCode8: '', FMin8: '', FMax8: '' },
  "Cow King's Leathers": { PCode2b: '', PMin2b: '', PMax2b: '', FCode7: '', FMin7: '', FMax7: '', FCode8: '', FMin8: '', FMax8: '' },
  "Naj's Ancient Set": { PCode2b: '', PParam2b: '', FMin2: '10', FMax2: '10', FCode7: '', FMin7: '', FMax7: '', FCode8: '', FMin8: '', FMax8: '' },
};

/**
 * An itemtypes.txt row's most sockets at item levels 1-25, 26-40 and 41 on: 1.14's MaxSock1, MaxSock25 and MaxSock40,
 * which D2R names MaxSockets1-3 (its MaxSocketsLevelThreshold1 and 2 hold 1.14's 25 and 40). Read by 1.14's names
 * alone, a D2R extraction gave every base 0 sockets, and no runeword dropped (HOR-4274).
 */
export function typeMaxSockets(row: Row): number[] {
  const columns = 'MaxSock1' in row ? ['MaxSock1', 'MaxSock25', 'MaxSock40'] : ['MaxSockets1', 'MaxSockets2', 'MaxSockets3'];
  return columns.map((column) => Number(row[column]) || 0);
}

/** A runes.txt row's runes in order (Rune1-6, misc.txt codes): 'r08 r09 r07'. */
const spelledRunes = (row: Row) => [1, 2, 3, 4, 5, 6].flatMap((n) => (row[`Rune${n}`] ? [row[`Rune${n}`]] : [])).join(' ');

/**
 * runes.txt's row for the runeword whose runes are `codes` (misc.txt r01-r33, in order) and whose Name is `key`
 * (item-codes.ts RUNEWORDS): by its runes, which no two of 1.14's rows share, else by its Name. A Spanish classic copy's
 * runes.txt had no row by the Names 1.14's give (HOR-4432), and its runewords were read by neither.
 */
export function runewordRow(rows: Row[], key: string, codes: readonly string[]): Row | undefined {
  const runes = codes.join(' ');
  return rows.find((r) => spelledRunes(r) === runes) ?? rows.find((r) => r.Name === key);
}

/** What a runes.txt none of whose runewords was read holds (HOR-4432), for the report: its columns and first rows. */
export function runesTableSample(rows: Row[]): string {
  const columns = rows.length ? Object.keys(rows[0]) : [];
  const first = rows.slice(0, 3).map((r) => `${r.Name ?? '?'} [${spelledRunes(r)}]`);
  return `runes.txt has ${rows.length} rows; columns ${columns.slice(0, 6).join(', ')}…; first ${first.join(', ')}`;
}

/**
 * Why the extracted runewords can't drop, or null when they can (HOR-4274): no runeword row read (runes.txt), `propless`
 * of them found but none with a property of its own read (HOR-4922), or no base that takes a socket (itemtypes.txt and
 * the bases' gemsockets), any of which empties the game's runeword pool.
 */
export function runewordTablesProblem(runewords: Record<string, unknown>, bases: Record<string, { sockets?: number[] }>, propless = 0): string | null {
  if (Object.keys(runewords).length === 0 && propless > 0) return `itemstats: no runeword's own properties read from runes.txt (T1Code1-7, ${propless} rows), so none would drop`;
  if (Object.keys(runewords).length === 0) return 'itemstats: no runeword read from runes.txt, so none would drop';
  if (!Object.values(bases).some((base) => base.sockets?.some((n) => n > 0))) return 'itemstats: no base takes a socket (itemtypes.txt), so no runeword would drop';
  return null;
}

/**
 * Writes itemstats.json for `uniques` (game name → uniqueitems.txt index, see UNIQUES in item-codes.ts), `bases`
 * (game base name → item code), `setItems` (game name → setitems.txt index, SET_ITEMS), `sets` (game name → sets.txt
 * index, SETS), `runewords` (game name → runes.txt Name, src/game/runewordList.ts), `runes` (rune name → misc.txt
 * code) and `runewordRunes` (game name → its runes' names in order, which find its row where its Name doesn't, HOR-4432).
 */
export function extractItemStats(
  ctx: Context,
  uniques: Record<string, [index: string, base: string]>,
  bases: Record<string, string>,
  setItems: Record<string, [index: string, base: string]> = {},
  sets: Record<string, string> = {},
  runewords: Record<string, string> = {},
  runes: Record<string, string> = {},
  runewordRunes: Record<string, readonly string[]> = {},
) {
  const strings = readStrings(ctx.archives);
  // D2 strings end lines with \n (strModEnhancedDamage's "Enhanced Damage\n"); a line here is one string.
  const text = (key: string | undefined) => (key ? (strings.get(key) ?? '').replace(/\n+$/, '') : '');
  const table = (name: string) => ctx.readTable(`data\\global\\excel\\${name}.txt`);

  // HOR-7670: D2R's runewords' one property 1.14d lacks, the same on either install (d2r-runewords.ts).
  const properties = new Map([...table('properties').map((r): [string, Row] => [r.code, r]), ...Object.entries(D2R_PROPERTIES), ...Object.entries(D2R_ITEM_PROPERTIES)]);
  const statRows = new Map(table('itemstatcost').map((r) => [r.Stat, { ...r, ...STAT_PINS[r.Stat] }]));
  const skillRows = table('skills').map((r) => ({ ...r, ...SKILL_PINS[r.Id] }));
  const skillById = new Map(skillRows.map((r) => [r.Id, r]));
  const skillByName = new Map(skillRows.map((r) => [r.skill.toLowerCase(), r]));
  // And its two skills 1.14d lacks, Metamorphosis's marks, by their D2R Ids: named by the repo on either install.
  for (const [id, { skill }] of Object.entries({ ...D2R_SKILLS, ...D2R_ITEM_SKILLS })) skillByName.set(skill.toLowerCase(), { Id: id, skill } as Row);
  const skillDescs = new Map(table('skilldesc').map((r) => [r.skilldesc, r]));
  const items = new Map<string, Row>();
  for (const name of ['armor', 'weapons', 'misc']) for (const row of table(name)) if (!items.has(row.code)) items.set(row.code, row);
  const uniqueRows = table('uniqueitems');

  const usedStats = new Set<string>();
  const usedSkills = new Set<string>();
  /** One property of a row (its code, par, min and max columns), or null for none or one commented out. */
  const propOf = (code: string | undefined, par: string | undefined, min: string | undefined, max: string | undefined): Prop | null => {
    // A '*' comments a property out (Ironstone's *enr).
    const property = code && !code.startsWith('*') ? properties.get(code) : undefined;
    if (!property) return null;
    const stats: PropStat[] = [];
    for (let n = 1; n <= 7; n++) {
      const func = Number(property[`func${n}`]);
      if (!func) continue;
      const stat = property[`stat${n}`];
      if (DAMAGE_FUNCS[func]) stats.push(...DAMAGE_FUNCS[func]);
      else if (stat) stats.push({ stat, func, ...(property[`val${n}`] && { val: Number(property[`val${n}`]) }) });
    }
    if (stats.length === 0) return null;
    // A skill named rather than numbered ("Sanctuary", "Oak Sage") is its skills.txt Id, as D2 reads it.
    const skill = par && !/^-?\d+$/.test(par) ? skillByName.get(par.toLowerCase()) : undefined;
    if (skill) usedSkills.add(skill.Id);
    const prop: Prop = { stats, min: Number(min) || 0, max: Number(max) || 0 };
    // A par that's neither (Tal Rasha's full set's state, a glow) is left out.
    const parValue = skill ? Number(skill.Id) : Number(par);
    if (par && Number.isFinite(parValue)) prop.par = parValue;
    // A skill's own stats (single skills, auras, procs, charges) name it by par; random skills by min to max.
    if (stats.some((s) => [11, 19, 22].includes(s.func)) && prop.par !== undefined) usedSkills.add(String(prop.par));
    if (stats.some((s) => s.func === 12)) for (let id = prop.min; id <= prop.max; id++) usedSkills.add(String(id));
    for (const s of stats) usedStats.add(s.stat);
    return prop;
  };
  const propsOf = (row: Row, columns: [code: string, par: string, min: string, max: string][]) =>
    columns.flatMap(([code, par, min, max]) => propOf(row[code], row[par], row[min], row[max]) ?? []);
  // HOR-5632: properties.txt's indestruct (func 20) sets no stat, only the item's durability to none, which D2's box
  // reads as "Indestructible": a mark on the row, as propOf leaves it out.
  const indestructible = (row: Row, columns: [code: string, ...rest: string[]][]) => (columns.some(([code]) => row[code] === 'indestruct') ? { indestructible: true as const } : {});

  const out: Record<string, { level: number; props: Prop[]; indestructible?: true }> = {};
  for (const [name, [index]] of Object.entries(uniques)) {
    const row = uniqueRows.find((r) => r.index === index && r.enabled === '1');
    if (!row) continue;
    const columns = Array.from({ length: 12 }, (_, i): [string, string, string, string] => [`prop${i + 1}`, `par${i + 1}`, `min${i + 1}`, `max${i + 1}`]);
    out[name] = { level: Number(row['lvl req']) || 0, props: propsOf(row, columns), ...indestructible(row, columns) };
  }

  // HOR-9458: D2R's uniques that drop on either install (d2r-items.ts), from the repo's rows, never the install's.
  for (const [name, row] of Object.entries(D2R_UNIQUE_ROWS)) {
    if (!Object.hasOwn(uniques, name)) continue;
    out[name] = { level: row.levelReq, props: row.props.flatMap(([code, par, min, max]) => propOf(code, par, min, max) ?? []) };
  }

  // HOR-174: the set items and their sets, 1.14's rows alone. D2R's tables keep 1.14's rows in its order and add its
  // own after them (Warlord's Glory, Bane's, Horazon's: SET_ITEM_ROWS), so a row past 1.14's count is never read.
  const setItemRows = table('setitems').slice(0, SET_ITEM_ROWS).map((row) => ({ ...row, ...SET_ITEM_PINS[row.index.trim()] }));
  const setRows = table('sets').slice(0, SET_ROWS).map((row) => ({ ...row, ...SET_PINS[row.index] }));
  const setItemsOut: Record<string, SetItemStats> = {};
  for (const [name, [index]] of Object.entries(setItems)) {
    // Trimmed: 1.14's setitems.txt names Immortal King's Soul Cage with a space after it (HOR-2987).
    const row = setItemRows.find((r) => r.index.trim() === index);
    if (!row) continue;
    const columns = Array.from({ length: 9 }, (_, i): [string, string, string, string] => [`prop${i + 1}`, `par${i + 1}`, `min${i + 1}`, `max${i + 1}`]);
    // Its green bonuses, five places of two properties each (aprop1a and aprop1b...): by how many of the set are worn
    // (add func 2), or by which (add func 1, Civerb's Ward alone). With add func 0, D2 1.14d applies them with the
    // item's own properties, on whatever else is worn (HOR-5125: Trang-Oul's Claws' +25% to Poison Skill Damage, Civerb's
    // Cudgel's Maximum Damage a level): apart from them (alwaysOn), so the rolls a seed makes of its own don't move.
    const bonus = [1, 2, 3, 4, 5].map((n) => propsOf(row, ['a', 'b'].map((s): [string, string, string, string] => [`aprop${n}${s}`, `apar${n}${s}`, `amin${n}${s}`, `amax${n}${s}`])));
    while (bonus.length > 0 && bonus[bonus.length - 1].length === 0) bonus.pop();
    const addFunc = Number(row['add func']) || 0;
    setItemsOut[name] = {
      level: Number(row['lvl req']) || 0,
      props: propsOf(row, columns),
      ...indestructible(row, columns),
      ...(addFunc > 0 && bonus.length > 0 && { bonus, bonusBy: addFunc === 1 ? 'item' : 'count' }),
      ...(addFunc === 0 && bonus.length > 0 && { alwaysOn: bonus.flat() }),
      // colors.txt codes: its tint in the inventory and on the hero (D2's chrtransform), as a unique's.
      ...(row.invtransform && { invColor: row.invtransform }),
      ...(row.chrtransform && { color: row.chrtransform }),
    };
  }
  // HOR-9458: D2R's set items that drop on either install (d2r-items.ts), from the repo's rows, never the install's.
  const carriedProps = (carried: readonly ItemProp[]) => carried.flatMap(([code, par, min, max]) => propOf(code, par, min, max) ?? []);
  for (const [name, row] of Object.entries(D2R_SET_ITEM_ROWS)) {
    if (!Object.hasOwn(setItems, name)) continue;
    const bonus = row.bonus.map(carriedProps);
    setItemsOut[name] = {
      level: row.levelReq,
      props: carriedProps(row.props),
      bonus,
      bonusBy: 'count',
      ...(row.invtransform && { invColor: row.invtransform }),
      ...(row.chrtransform && { color: row.chrtransform }),
    };
  }
  const setsOut: Record<string, SetStats> = {};
  for (const [name, index] of Object.entries(sets)) {
    const row = setRows.find((r) => r.index === index);
    if (!row) continue;
    // The partial bonuses with 2 to 5 of it worn (PCode2a and PCode2b...), then the full set's (FCode1-8).
    const partial = [2, 3, 4, 5].map((n) => propsOf(row, ['a', 'b'].map((s): [string, string, string, string] => [`PCode${n}${s}`, `PParam${n}${s}`, `PMin${n}${s}`, `PMax${n}${s}`])));
    const full = propsOf(row, Array.from({ length: 8 }, (_, i): [string, string, string, string] => [`FCode${i + 1}`, `FParam${i + 1}`, `FMin${i + 1}`, `FMax${i + 1}`]));
    setsOut[name] = { partial, full };
  }
  for (const [name, row] of Object.entries(D2R_SET_ROWS)) if (Object.hasOwn(sets, name)) setsOut[name] = { partial: row.partial.map(carriedProps), full: carriedProps(row.full) };

  // HOR-180: the runewords, their own properties (runes.txt T1Code1-7), and each rune's in a socket (gems.txt), which D2
  // adds to a runeword's by what it's socketed in.
  const runewordRows = table('runes');
  const runewordsOut: Record<string, RunewordStats> = {};
  const propless: string[] = [];
  for (const [name, index] of Object.entries(runewords)) {
    const found = runewordRow(runewordRows, index, (runewordRunes[name] ?? []).map((rune) => runes[rune] ?? rune));
    if (!found) continue;
    const row = { ...found, ...RUNEWORD_PINS[name] };
    const columns = Array.from({ length: 7 }, (_, i): [string, string, string, string] => [`T1Code${i + 1}`, `T1Param${i + 1}`, `T1Min${i + 1}`, `T1Max${i + 1}`]);
    const named = text(row.Name);
    if (named && named !== name) console.warn(`runeword ${index} reads "${named}" in D2, not "${name}"`);
    const props = propsOf(row, columns);
    // HOR-4922: every one of 1.14's runewords has properties of its own. A row that reads none (columns or property
    // codes that aren't 1.14's) is left out, as a row not found: it dropped with its runes' lines alone.
    if (props.length === 0) {
      propless.push(name);
      continue;
    }
    runewordsOut[name] = { name: named || name, props, ...indestructible(row, columns) };
  }
  // HOR-7670: D2R's sixteen, from the repo's rows, never the install's: a classic runes.txt has none of them (Pattern's
  // and Plague's rows there are unfinished, with other runes), and either install must give the same game.
  for (const [name, { props: carried }] of Object.entries(D2R_RUNEWORD_ROWS)) {
    if (!Object.hasOwn(runewordRunes, name)) continue;
    const props = carried.flatMap(([code, par, min, max]) => propOf(code, par, min, max) ?? []);
    if (props.length === carried.length) runewordsOut[name] = { name, props };
    else propless.push(name);
  }
  if (propless.length) console.warn(`runes.txt: no properties of their own read for ${propless.length} runewords (${propless.slice(0, 3).join(', ')}…): left out`);
  const gemRows = new Map(table('gems').map((r) => [r.code, r]));
  const runesOut: Record<string, RuneStats> = {};
  for (const [name, code] of Object.entries(runes)) {
    const row = gemRows.get(code);
    if (!row) continue;
    const mods = (slot: string) => propsOf(row, [1, 2, 3].map((n): [string, string, string, string] => [`${slot}Mod${n}Code`, `${slot}Mod${n}Param`, `${slot}Mod${n}Min`, `${slot}Mod${n}Max`]));
    runesOut[name] = { weapon: mods('weapon'), helm: mods('helm'), shield: mods('shield') };
  }

  // Every stat in a description group (all four resistances, all four attributes) is needed to tell whether it's whole.
  const groups: Record<string, { func: number; val: number; pos: string; neg: string; str2: string }> = {};
  for (const row of statRows.values()) {
    if (!row.dgrp) continue;
    usedStats.add(row.Stat);
    groups[row.dgrp] ??= {
      func: Number(row.dgrpfunc) || 0,
      val: Number(row.dgrpval) || 0,
      pos: text(row.dgrpstrpos),
      neg: text(row.dgrpstrneg),
      str2: text(row.dgrpstr2),
    };
  }
  // HOR-5878: D2's StaffMods, the +1 to +3 to its class's single skills a class base rolls on any normal, magic or rare
  // drop: itemtypes.txt StaffMods, the class each type's bases take them from, and that class's skills in skills.txt's
  // order, which D2 draws from in blocks of five, with the item type each asks (itypea1).
  const staffMods = Object.fromEntries(table('itemtypes').flatMap((r) => (r.StaffMods ? [[r.Code, r.StaffMods]] : [])));
  const classSkills: Record<string, { id: number; itype?: string }[]> = {};
  for (const row of skillRows) {
    if (!row.charclass || !Object.values(staffMods).includes(row.charclass)) continue;
    (classSkills[row.charclass] ??= []).push({ id: Number(row.Id), ...(row.itypea1 && { itype: row.itypea1 }) });
    usedSkills.add(row.Id);
  }
  for (const list of Object.values(classSkills)) list.sort((a, b) => a.id - b.id);
  usedStats.add('item_singleskill');

  const stats: Record<string, object> = {};
  for (const name of usedStats) {
    const row = statRows.get(name);
    // The stats D2R adds (HOR-9458) are the repo's alone, written below on either install: a D2R install's own rows
    // put them among its others, so its itemstats.json ordered them otherwise than a classic one's, and the classic
    // sim pack made from a D2R extraction (simPack.ts withoutWarlock) hashed otherwise than a classic player's files.
    if (!row || Object.hasOwn(D2R_ITEM_STATS, name)) continue;
    stats[name] = {
      priority: Number(row.descpriority) || 0,
      func: Number(row.descfunc) || 0,
      val: Number(row.descval) || 0,
      pos: text(row.descstrpos),
      neg: text(row.descstrneg),
      str2: text(row.descstr2),
      ...(row.dgrp && { group: Number(row.dgrp) }),
      // "op param": a per-level stat's value is in 2^shift ths of a point per character level (hp/lvl's eighths).
      ...(row.op && row['op param'] && { shift: Number(row['op param']) }),
    };
  }

  // HOR-7670: the stat 1.14d lacks, described as D2R 3.4 does, on either install.
  for (const [name, description] of Object.entries({ ...D2R_STATS, ...D2R_ITEM_STATS })) if (usedStats.has(name)) stats[name] = description;

  const skills: Record<string, object> = {};
  for (const id of usedSkills) {
    // HOR-7670: the marks, as the repo has them on either install.
    if (Object.hasOwn(D2R_SKILLS, id) || Object.hasOwn(D2R_ITEM_SKILLS, id)) {
      skills[id] = D2R_SKILLS[id] ?? D2R_ITEM_SKILLS[id];
      continue;
    }
    const row = skillById.get(id);
    if (!row) continue;
    skills[id] = {
      name: text(skillDescs.get(row.skilldesc)?.['str name']) || row.skill,
      // skills.txt name: the game's skill ids are it camelCased (fireBolt).
      skill: row.skill,
      cls: row.charclass || undefined,
      // For a proc's or charge's level 0, which D2 works out from the item level.
      reqlevel: Number(row.reqlevel) || 1,
      maxlvl: Number(row.maxlvl) || 20,
    };
  }

  // charstats.txt in D2's class order (the skilltab and class skills params), less its Expansion divider.
  const classes = table('charstats')
    .filter((r) => r.StrClassOnly)
    .map((r) => ({
      code: r.StrClassOnly.slice(0, 3).toLowerCase(),
      allSkills: text(r.StrAllSkills),
      tabs: [text(r.StrSkillTab1), text(r.StrSkillTab2), text(r.StrSkillTab3)],
      only: text(r.StrClassOnly),
      // What the class adds to a shield's Chance to Block (D2's block formula, src/game/items.ts).
      blockFactor: Number(r.BlockFactor) || 0,
    }));

  const maxSockets = new Map(table('itemtypes').map((r) => [r.Code, typeMaxSockets(r)]));
  const baseInfo: Record<string, { sockets?: number[] }> = {};
  for (const [name, code] of Object.entries(bases)) {
    const row = items.get(code);
    if (!row) continue;
    const num = (key: string) => Number(row[key]) || 0;
    // HOR-180: the most sockets it can have at those item levels, its gemsockets as its type caps them, as D2 rolls them.
    const typeMax = maxSockets.get(row.type);
    const sockets = typeMax && num('gemsockets') ? typeMax.map((n) => Math.min(n, num('gemsockets'))) : undefined;
    baseInfo[name] = {
      ...(num('maxac') && { defense: [num('minac'), num('maxac')] }),
      ...(num('reqstr') && { str: num('reqstr') }),
      ...(num('reqdex') && { dex: num('reqdex') }),
      ...(num('levelreq') && { level: num('levelreq') }),
      // A shield's Chance to Block before its class's BlockFactor.
      ...(num('block') && { block: num('block') }),
      ...(sockets && { sockets }),
      // HOR-4922: no durability (weapons.txt nodurability, or none to lose): bows, crossbows and the Phase Blade, which
      // D2 never makes ethereal.
      ...((row.nodurability === '1' || !num('durability')) && { noDurability: true }),
    };
  }
  // HOR-4274: an extraction whose runewords can't drop says why. It once stopped there, and a copy whose runes.txt read no
  // runeword couldn't be played at all (HOR-4432): now it's written without runewords, as an extraction older than
  // HOR-180, and the reason goes in itemstats.json for the game's report (staleItems.ts checkItemFiles).
  const runewordProblem = Object.keys(runewords).length > 0 ? runewordTablesProblem(runewordsOut, baseInfo, propless.length) : null;
  const runewordsOff = runewordProblem && (Object.keys(runewordsOut).length ? runewordProblem : `${runewordProblem} (${runesTableSample(runewordRows)})`);
  if (runewordsOff) console.warn(`${runewordsOff}: the tables are written without runewords`);

  // itemratio.txt: each kind of base's quality chances (src/game/items.ts rollQuality), its columns as itemStats.ts
  // ItemRatio holds them.
  const itemRatio = table('itemratio').map((r) => {
    const quality = (name: string) => ({ ratio: Number(r[name]) || 0, divisor: Number(r[`${name}Divisor`]) || 1, min: Number(r[`${name}Min`]) || 0 });
    return {
      version: Number(r.Version) || 0,
      uber: r.Uber === '1',
      classSpecific: r['Class Specific'] === '1',
      unique: quality('Unique'),
      set: quality('Set'),
      rare: quality('Rare'),
      magic: quality('Magic'),
    };
  });

  // HOR-1367: the charms' affix rows (magicprefix.txt and magicsuffix.txt, the expansion's spawnable rows on a Small,
  // Large or Grand Charm), as the tables have them: what tests/charmAffixes.test.ts holds the game's own transcription
  // (src/game/items.ts charmAffixes, skillerAffixes) to. The game rolls its transcription, not these.
  // HOR-4663: the jewels' rows the same way (itype jewl), for tests/jewelAffixes.test.ts.
  const affixesOn = (types: string[]) =>
    (['prefix', 'suffix'] as const).flatMap((kind) =>
      table(`magic${kind}`)
        .filter((r) => r.spawnable === '1' && Number(r.version) >= 100)
        .flatMap((r) => {
          const itype = [1, 2, 3, 4, 5, 6, 7].map((n) => r[`itype${n}`]).find((t) => types.includes(t));
          if (!itype) return [];
          const mods = [1, 2, 3].flatMap((n) => (r[`mod${n}code`] ? [{ code: r[`mod${n}code`], param: r[`mod${n}param`] || undefined, min: Number(r[`mod${n}min`]) || 0, max: Number(r[`mod${n}max`]) || 0 }] : []));
          const num = (key: string) => Number(r[key]) || 0;
          return [{ kind, name: r.Name, itype, level: num('level'), maxLevel: num('maxlevel'), req: num('levelreq'), frequency: num('frequency'), group: num('group'), rare: r.rare === '1', mods }];
        }),
    );
  const charmAffixes = affixesOn(['scha', 'mcha', 'lcha']);
  const jewelAffixes = affixesOn(['jewl']);

  ctx.writeManifest('itemstats', {
    uniques: out,
    charmAffixes,
    jewelAffixes,
    setItems: setItemsOut,
    sets: setsOut,
    ...(runewordsOff ? { runewordsOff } : { runewords: runewordsOut, runes: runesOut }),
    stats,
    groups,
    skills,
    classes,
    staffMods,
    classSkills,
    bases: baseInfo,
    strings: Object.fromEntries(STRINGS.map((key) => [key, text(key)])),
    itemRatio,
  });
  console.log(
    `itemstats: ${Object.keys(out).length} uniques, ${Object.keys(setItemsOut).length} set items in ${Object.keys(setsOut).length} sets,`,
    runewordsOff ? 'no runewords,' : `${Object.keys(runewordsOut).length} runewords, ${Object.keys(runesOut).length} runes,`,
    `${Object.keys(stats).length} stats, ${Object.keys(skills).length} skills, ${charmAffixes.length} charm affixes, ${jewelAffixes.length} jewel affixes`,
  );
}
