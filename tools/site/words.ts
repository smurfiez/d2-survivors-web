// The website's word table for item properties (HOR-8691): how the game's own item box words each property
// (src/game/items.ts modLineText, BASE_STAT_IDS) and what each of Diablo II's stats on a unique, set item or runeword
// becomes in this game (src/game/itemStats.ts statMods, effectStats), written by tools/site/build.ts into
// assets/item-words-<hash>.json for the leaderboard's paper doll. Made from our code alone, loaded with no game file: a
// stat whose effect needs the extracted tables (a skill by its number) has no entry, and the page says how many such
// properties an item has. Runs in Node only.
import type { ItemStat } from '../../src/game/itemStats.ts';

/** A property's words: `{v}` stands for its value, times `f` when the game shows it scaled (a per-level stat's eighths). */
export interface Words {
  t: string;
  f?: number;
}

export interface ItemWords {
  /** This game's mods by stat id, as its item box words them. */
  mods: Record<string, Words>;
  /** Diablo II's stats by id (`<id>#<param>` where the param picks a class, a tree or an element): this game's mods. */
  stats: Record<string, { key: string; f: number }[]>;
}

const SAMPLE = 777000;

/** The words of `text`, its sample value made `{v}`: the first number in it, its scale kept when it isn't the sample. */
export function wordsOf(text: string): Words | null {
  const found = /-?\d+(?:\.\d+)?/.exec(text.replaceAll(',', ''));
  if (!found) return { t: text };
  const n = Number(found[0]);
  const at = text.replaceAll(',', '');
  const t = `${at.slice(0, found.index)}{v}${at.slice(found.index + found[0].length)}`;
  const f = Math.abs(n) / SAMPLE;
  return f === 1 ? { t } : { t, f };
}

type Load = (path: string) => Promise<Record<string, unknown>>;

export async function itemWords(load: Load): Promise<ItemWords> {
  const items = (await load('/src/game/items.ts')) as { modLineText: (stat: string, value: number) => string | null; BASE_STAT_IDS: readonly string[] };
  const stats = (await load('/src/game/itemStats.ts')) as { statMods: (s: ItemStat[]) => { stat: string; value: number }[]; effectStats: () => string[] };
  const words: ItemWords = { mods: {}, stats: {} };
  const word = (key: string) => {
    if (key in words.mods) return true;
    const text = items.modLineText(key, SAMPLE);
    const w = text ? wordsOf(text) : null;
    if (w) words.mods[key] = w;
    return !!w;
  };
  const trees = Array.from({ length: 21 }, (_, i) => `skilltab${i}`);
  const classes = Array.from({ length: 7 }, (_, i) => `classskills${i}`);
  for (const key of [...items.BASE_STAT_IDS, ...trees, ...classes]) word(key);
  // A stat's param picks a class (item_addclassskills), a tree (item_addskill_tab) or an element (item_elemskill).
  const params: Record<string, number[]> = { item_addclassskills: [0, 1, 2, 3, 4, 5, 6], item_addskill_tab: trees.map((_, i) => i), item_elemskill: [1, 2, 4] };
  for (const stat of stats.effectStats()) {
    for (const param of params[stat] ?? [undefined]) {
      let mods: { stat: string; value: number }[] = [];
      try {
        mods = stats.statMods([{ stat, value: SAMPLE, ...(param !== undefined && { param }) }]);
      } catch {
        mods = [];
      }
      const known = mods.filter((m) => word(m.stat)).map((m) => ({ key: m.stat, f: Math.round((m.value / SAMPLE) * 1e6) / 1e6 }));
      if (known.length) words.stats[param === undefined ? stat : `${stat}#${param}`] = known;
    }
  }
  return words;
}
