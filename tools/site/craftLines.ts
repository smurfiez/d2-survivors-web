// The Tools of the Trade page's Every line on the plain website (HOR-8848, deploy/site.md): the owner's call of 1 Dec
// puts this one list on the site, though it holds item lines. The site has no game file, so the build computes it
// here, on the Mac with public/d2: for every class and every base it deals, the rows src/wiki/craftLines.ts
// craftLineRows gives the desktop wiki (the cards' own lines and numbers), each line's words in English and in the
// game's Korean. src/site/craftLines.ts draws it with the same two pickers. Words and rows are each kept once (`text`,
// `rows`) and pointed into, since most lines repeat from base to base and class to class.
import { readFileSync } from 'node:fs';
import { ROOT } from '../wiki/load.ts';

/** A cell: indexes into `text`, a tier's lines; 0 for a tier the line never comes at. */
export type SiteCell = number[] | 0;

/**
 * A row: its kind (0 affix, 1 a unique's line, 2 sockets, 3 a D2 recipe's line), a unique line's uniques at its most (indexes into `text`, 0
 * for none: CraftLineRow `from`, HOR-8848), 1 where it's marked (CraftLineRow clash, HOR-8928), then its four tiers'
 * cells.
 */
export type SiteRow = [kind: 0 | 1 | 2 | 3, from: number[] | 0, clash: 0 | 1, ...cells: SiteCell[]];

export interface SiteCraftLines {
  /** Every word the list says, once: English and the game's Korean. */
  text: [en: string, ko: string][];
  /** The classes, in the roster's order: id and name (an index into `text`). */
  classes: { id: string; name: number }[];
  /** Every row the list shows, once. */
  rows: SiteRow[];
  /** Each class's bases, in the pick's order: name (into `text`), group (0 weapons, 1 armour, 2 jewellery), rows (into `rows`). */
  bases: Record<string, { name: number; group: number; rows: number[] }[]>;
}

const KINDS = { affix: 0, unique: 1, socket: 2, recipe: 3 } as const;

/**
 * The list for every class and base, from the game's modules (`load`, tools/wiki/load.ts) with the extracted tables of
 * public/d2 (itemstats.json) in use. Throws without them: the site never ships this list half made.
 */
export async function siteCraftLines(load: (path: string) => Promise<Record<string, unknown>>): Promise<SiteCraftLines> {
  const tables = JSON.parse(readFileSync(`${ROOT}public/d2/itemstats.json`, 'utf8'));
  const { useItemStats } = (await load('/src/game/itemStats.ts')) as typeof import('../../src/game/itemStats.ts');
  const { craftLineRows, CRAFT_GROUPS } = (await load('/src/wiki/craftLines.ts')) as typeof import('../../src/wiki/craftLines.ts');
  const { craftBases } = (await load('/src/game/craft.ts')) as typeof import('../../src/game/craft.ts');
  const { ROSTER } = (await load('/src/game/classes/index.ts')) as typeof import('../../src/game/classes/index.ts');
  const { baseOf } = (await load('/src/game/items.ts')) as typeof import('../../src/game/items.ts');
  const { Translator } = (await load('/src/game/lang/translate.ts')) as typeof import('../../src/game/lang/translate.ts');
  const korean = new Translator([JSON.parse(readFileSync(`${ROOT}src/game/lang/ko.json`, 'utf8'))]);

  const text: SiteCraftLines['text'] = [];
  const seen = new Map<string, number>();
  const word = (en: string) => {
    let i = seen.get(en);
    if (i === undefined) {
      i = text.push([en, korean.translate(en)]) - 1;
      seen.set(en, i);
    }
    return i;
  };

  const rows: SiteRow[] = [];
  const rowOf = new Map<string, number>();
  const row = (r: SiteRow) => {
    const key = JSON.stringify(r);
    let i = rowOf.get(key);
    if (i === undefined) {
      i = rows.push(r) - 1;
      rowOf.set(key, i);
    }
    return i;
  };

  useItemStats(tables);
  try {
    const bases: SiteCraftLines['bases'] = {};
    for (const c of ROSTER) {
      bases[c.id] = craftBases(c.id).map((base) => ({
        name: word(base),
        group: CRAFT_GROUPS.findIndex((g) => g.types.includes(baseOf(base)!.type)),
        rows: craftLineRows(base, c.id).map((r) => row([KINDS[r.kind], r.from?.length ? r.from.map(word) : 0, r.clash ? 1 : 0, ...r.tiers.map((t): SiteCell => (t ? t.map(word) : 0))])),
      }));
    }
    return { text, rows, classes: ROSTER.map((c) => ({ id: c.id, name: word(c.name) })), bases };
  } finally {
    useItemStats(null);
  }
}
