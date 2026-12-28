// The wiki's Uniques and Sets pages in the browser (HOR-3885): every unique, and every set with its pieces and bonuses,
// each item with its D2 picture and its D2 item box; and the Runewords page's list (HOR-4450), every runeword with its
// runes and properties. All of it is Diablo II's own data, so none of it is in the pages:
// it's drawn here, as the leaderboards draw their item boxes (src/landing/leaderboards.ts loadArt, loadBoxes), by the
// game's own code from the site's d2/ files (itemstats.json, items.json), only while the site's switch has its hosted
// files on or this browser plays with the player's own (wiki.ts filesOn). Without them the page says it needs them.
// And the Items page's jewel affix list (HOR-6125), every row the game rolls on a jewel, from the game's code under the
// same switch. wiki.ts loads this module only on those four pages.
import { lineColor, useItemStats } from '../game/itemBoxLines.ts';
import { describeItem, JEWEL, jewelAffixList, makeSetItem, makeUnique, type Item, type ItemLine } from '../game/items.ts';
import { describeStats, hasRunewordRow, itemRanges, rollRunewordStats, setBonusStats, type RuneSlot } from '../game/itemStats.ts';
import { Translator } from '../game/lang/translate.ts';
import { RUNES, RUNEWORDS } from '../game/runewordList.ts';
import { SET_ITEMS } from '../game/setList.ts';
import { matches, UNIQUE_CATEGORIES, UNIQUE_SLOTS, type UniqueSlot } from '../game/uniquesTab.ts';
import { itemPicture, type ItemsManifest } from '../landing/lbHero.ts';
import { LINE_COLOR, RARITY_COLOR } from '../landing/lbShape.ts';
import type { Lang } from '../landing/site.ts';
import type { PackedItem } from '../leaderboard/pack.ts';
import type { JEWELS_TEXT, Line, RUNEWORD_GROUPS, RUNEWORDS_TEXT } from './text.ts';

/** What render.ts itemsPage gives the page (#wiki-data): which list, its words in both languages, the level boxes read at. */
export interface ItemsPage {
  kind: 'uniques' | 'sets';
  words: Record<'all' | 'category' | 'count' | 'none' | 'setBonuses' | 'pieces' | 'fullSet', Line>;
  level: number;
}

/** What wiki.ts lends: whether d2/ may be asked, a d2/ file's URL from this page, the page's language. */
interface Host {
  filesOn: () => Promise<boolean>;
  d2File: (file: string) => string;
  lang: Lang;
}

/** A line of a box: its text, D2's colour, and what it can roll ("[10-30]"). */
interface BoxLine {
  text: string;
  color: string;
  range?: string;
  /** A label of the wiki's own (a set bonus's pieces), smaller. */
  small?: boolean;
}

/** An item as the page lists it: its tab place (uniquesTab.ts), the item rolled, its box's lines after its name. */
interface Listed {
  slot: UniqueSlot;
  lines: ItemLine[];
}

/** A set: its name, its pieces in D2's order, and its own bonuses by how many pieces turn them on (0: the full set). */
interface ListedSet {
  name: string;
  pieces: Listed[];
  bonuses: { worn: number; lines: string[] }[];
}

/**
 * `roll` with every range at its top, as the box shows each item: the game rolls a property as min + rand(span), and
 * an item's own seed (HOR-2866) is set aside for the while, so the page shows the same box every time.
 */
function atTop<T>(roll: () => T): T {
  const g = globalThis as { d2sItemSeeds?: boolean };
  const [seeds, random] = [g.d2sItemSeeds, Math.random];
  g.d2sItemSeeds = false;
  Math.random = () => 0.999999;
  try {
    return roll();
  } finally {
    Math.random = random;
    if (seeds === undefined) delete g.d2sItemSeeds;
    else g.d2sItemSeeds = seeds;
  }
}

/** The files the list needs, or null without them: itemstats.json (the boxes, needed) and items.json (the pictures). */
async function loadFiles(host: Host): Promise<{ pictures: ItemsManifest | null } | null> {
  if (!(await host.filesOn())) return null;
  const json = (file: string) =>
    fetch(host.d2File(file))
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
      .catch(() => null);
  const [tables, pictures] = await Promise.all([json('itemstats.json'), json('items.json')]);
  if (!tables) return null;
  useItemStats(tables);
  return { pictures };
}

/** Every unique with its box, in the Uniques tab's order. */
function listUniques(level: number): Listed[] {
  // Not the Standard of Heroes' place (HOR-8678): a quest item, with no unique row; the written items page has it.
  return UNIQUE_SLOTS.filter((s) => s.rarity === 'unique' && !s.quest).map((slot) => {
    const item = atTop(() => makeUnique(slot, level, level));
    return { slot, lines: describeItem(item, undefined, level).lines };
  });
}

/**
 * Every set, in setitems.txt's order, each worn whole: each piece's box up to its set's name (its own lines and its
 * green ones), and the set's own bonuses once, which the game's box repeats under every piece.
 */
function listSets(level: number): ListedSet[] {
  const slots = new Map(UNIQUE_SLOTS.filter((s) => s.rarity === 'set').map((s) => [s.name, s]));
  const sets = new Map<string, UniqueSlot[]>();
  for (const def of SET_ITEMS) {
    const slot = slots.get(def.name);
    if (slot) sets.set(def.set, [...(sets.get(def.set) ?? []), slot]);
  }
  return [...sets].map(([name, pieces]) => {
    const items = pieces.map((slot) => atTop(() => makeSetItem(slot, level, level)));
    const worn = Object.fromEntries(items.map((item, i) => [String(i), item])) as Parameters<typeof describeItem>[4];
    const listed = pieces.map((slot, i) => {
      const lines = describeItem(items[i], undefined, level, undefined, worn).lines;
      const at = lines.findIndex((l) => l.tone === 'gold' && l.text === name);
      return { slot, lines: at < 0 ? lines : lines.slice(0, at) };
    });
    const tiers = setBonusStats(name);
    const text = (stats: Parameters<typeof describeStats>[0]) => describeStats(stats, level).map((l) => l.text);
    const bonuses = tiers
      ? [...tiers.partial.map((stats, k) => ({ worn: k + 2, lines: text(stats) })), { worn: 0, lines: text(tiers.full) }].filter((b) => b.lines.length)
      : [];
    return { name, pieces: listed, bonuses };
  });
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** D2's box: each line in its colour, what it can roll after it in grey (as the game's STAT RANGES shows it). */
function boxView(lines: BoxLine[], cls = '') {
  const box = el('div', `wiki-itembox${cls ? ` ${cls}` : ''}`);
  for (const l of lines) {
    const line = el('div', l.small ? 'wiki-itembox-line small' : 'wiki-itembox-line', l.text);
    line.style.color = l.color;
    if (l.range) line.append(' ', el('span', 'wiki-itembox-range', l.range));
    box.append(line);
  }
  return box;
}

/**
 * Starts the list in `box`: it loads the files, then draws in the page's language. Returns what wiki.ts calls as the
 * language changes.
 */
export function startItems(box: HTMLElement, page: ItemsPage, host: Host): (lang: Lang) => void {
  const bar = box.querySelector<HTMLElement>('.wiki-items-bar')!;
  const filter = box.querySelector<HTMLInputElement>('.wiki-items-filter')!;
  const picker = box.querySelector<HTMLSelectElement>('.wiki-items-category')!;
  const count = box.querySelector<HTMLElement>('.wiki-items-count')!;
  const status = box.querySelector<HTMLElement>('.wiki-items-status')!;
  const none = box.querySelector<HTMLElement>('.wiki-items-none')!;
  const list = box.querySelector<HTMLElement>('.wiki-items-list')!;
  const rarity = page.kind === 'uniques' ? 'unique' : 'set';

  let lang = host.lang;
  let translator: Translator | null = null;
  let korean: Promise<void> | null = null;
  let files: { pictures: ItemsManifest | null } | null = null;
  let uniques: Listed[] = [];
  let sets: ListedSet[] = [];

  /** The game's Korean table, once the page is Korean, as the leaderboards' loadKorean. */
  const loadKorean = () =>
    (korean ??= import('../game/lang/ko.json').then(
      (m) => {
        translator = new Translator([m.default as Record<string, string>]);
      },
      () => {},
    ));
  const ko = () => lang === 'ko' && translator;
  /** The game's English in the page's language: names by ko.json's item entries, lines as the game translates them. */
  const game = (text: string) => (ko() ? translator!.translate(text) : text);
  const name = (text: string) => (ko() ? translator!.translateAs('item', text) : text);
  const say = (key: keyof ItemsPage['words'], n?: number) => page.words[key][lang].replace('{n}', String(n ?? ''));

  /** The names a player may search by in the page's language, beside the English matches() reads itself. */
  const shown = (slot: UniqueSlot) => (ko() ? [name(slot.name), name(slot.base), slot.set ? name(slot.set) : ''] : []);

  /** An item's card: its picture, then its box (name, base, lines), as the leaderboards' itemLines lays them out. */
  const card = (x: Listed) => {
    const art = el('article', 'wiki-item');
    const p = itemPicture({ r: x.slot.rarity === 'unique' ? 'u' : 's', n: x.slot.name, b: x.slot.base, i: x.slot.name } as PackedItem, files?.pictures ?? null);
    if (p) {
      const pic = el('div', 'wiki-item-pic');
      const img = el('img');
      img.alt = '';
      img.width = p.width;
      img.height = p.height;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = host.d2File(p.file);
      img.addEventListener('error', () => pic.remove());
      pic.append(img);
      art.append(pic);
    }
    const color = RARITY_COLOR[x.slot.rarity];
    art.append(
      boxView([
        { text: name(x.slot.name), color },
        { text: name(x.slot.base), color },
        ...x.lines.map((l) => ({ text: game(l.text), color: LINE_COLOR[lineColor(l)], ...(l.range && { range: l.range }) })),
      ]),
    );
    return art;
  };

  /** The cards drawn, each with its place, and the groups they're in, for the filter. */
  let cards: { el: HTMLElement; slot: UniqueSlot }[] = [];
  let groups: { el: HTMLElement; cards: HTMLElement[] }[] = [];

  const grid = (items: Listed[], into: HTMLElement[]) => {
    const g = el('div', 'wiki-item-grid');
    for (const x of items) {
      const c = card(x);
      cards.push({ el: c, slot: x.slot });
      into.push(c);
      g.append(c);
    }
    return g;
  };

  const draw = () => {
    // A Korean page waits for the table (loadKorean's then); without it, the game's English.
    if (!files) return;
    cards = [];
    groups = [];
    const parts: HTMLElement[] = [];
    if (page.kind === 'uniques') {
      for (const category of UNIQUE_CATEGORIES) {
        const mine = uniques.filter((u) => u.slot.category === category.id);
        if (!mine.length) continue;
        const section = el('section', 'wiki-items-group');
        section.id = `c-${category.id}`;
        const into: HTMLElement[] = [];
        section.append(el('h3', '', game(category.label)), grid(mine, into));
        groups.push({ el: section, cards: into });
        parts.push(section);
      }
    } else {
      for (const set of sets) {
        const section = el('section', 'wiki-items-group wiki-set');
        const into: HTMLElement[] = [];
        section.append(el('h3', 'wiki-set-name', name(set.name)), grid(set.pieces, into));
        if (set.bonuses.length) {
          const gold = LINE_COLOR.gold;
          section.append(
            boxView(
              [
                { text: say('setBonuses'), color: gold },
                ...set.bonuses.flatMap((b) => [
                  { text: b.worn ? say('pieces', b.worn) : say('fullSet'), color: LINE_COLOR.grey, small: true },
                  ...b.lines.map((text) => ({ text: game(text), color: gold })),
                ]),
              ],
              'wiki-set-bonus',
            ),
          );
        }
        groups.push({ el: section, cards: into });
        parts.push(section);
      }
    }
    list.replaceChildren(...parts);
    // The picker: every category with one of this page's items, in the tab's order.
    const picked = picker.value;
    picker.replaceChildren(
      new Option(say('all'), ''),
      ...UNIQUE_CATEGORIES.filter((c) => c.uniques.some((s) => s.rarity === rarity)).map((c) => new Option(game(c.label), c.id)),
    );
    picker.value = picked;
    picker.setAttribute('aria-label', say('category'));
    apply();
  };

  /** Shows the cards that answer the filter and the category, and the groups with any. */
  const apply = () => {
    const words = filter.value.trim();
    const category = picker.value;
    for (const c of cards) c.el.hidden = !((!category || c.slot.category === category) && matches(c.slot, words, shown));
    let shownGroups = 0;
    let shownCards = 0;
    for (const g of groups) {
      const any = g.cards.filter((c) => !c.hidden).length;
      g.el.hidden = !any;
      shownCards += any;
      if (any) shownGroups++;
    }
    const n = page.kind === 'uniques' ? shownCards : shownGroups;
    count.textContent = n ? say('count', n) : say('none');
  };
  filter.addEventListener('input', apply);
  picker.addEventListener('change', apply);

  void loadFiles(host).then((loaded) => {
    status.hidden = true;
    if (!loaded) {
      none.hidden = false;
      return;
    }
    files = loaded;
    if (page.kind === 'uniques') uniques = listUniques(page.level);
    else sets = listSets(page.level);
    bar.hidden = false;
    if (lang === 'ko') void loadKorean().then(draw);
    else draw();
  });

  return (next) => {
    lang = next;
    if (next === 'ko') void loadKorean().then(draw);
    else draw();
  };
}

// ——— The Runewords page's list (HOR-4450) ———

/** What render.ts writtenPage gives the Runewords page (#wiki-data): its words, its groups, the item types' names, the level boxes read at. */
export interface RunewordsPage {
  words: Record<keyof typeof RUNEWORDS_TEXT | 'none', Line>;
  groups: Record<RunewordGroup, Line>;
  types: Record<string, Line>;
  level: number;
}

/** The kind of item a runeword goes in, the list's groups in order: what its runes add as decides it (runeSlotOf). */
export type RunewordGroup = keyof typeof RUNEWORD_GROUPS;
export const RUNEWORD_GROUP_ORDER: readonly RunewordGroup[] = ['weapons', 'armor', 'shields', 'helms'];

/** A runes.txt item type's group: body armour, a helm, a shield (a Paladin's too), else a weapon. */
export const groupOf = (type: string): RunewordGroup => (type === 'tors' ? 'armor' : type === 'helm' ? 'helms' : type === 'shld' || type === 'pala' ? 'shields' : 'weapons');

/** What a group's runes add as (gems.txt), as items.ts runeSlot reads a base: a weapon's, a shield's, a helm's for other armour. */
const runeSlotOf = (group: RunewordGroup): RuneSlot => (group === 'weapons' ? 'weapon' : group === 'shields' ? 'shield' : 'helm');

/** A runeword's card: its anchor, its name, runes and level, the item types of its group it takes, its runes' slot. */
export interface RunewordCard {
  id: string;
  name: string;
  runes: readonly string[];
  /** Its level, its highest rune's (runewordList.ts). */
  level: number;
  /** The item level it drops from (RunewordDef.lvl): Terror's first tier's for a top rune's. */
  dropsFrom: number;
  types: string[];
  slot: RuneSlot;
}

/** A name as an anchor, as data.ts slugOf makes a page's (without its imports, which are the whole game's). */
const anchorOf = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const RUNE_LEVEL = new Map(RUNES.map((r) => [r.name, r.level]));

/**
 * Every runeword by group, by the item level it drops from, then its level and name: in each group whose item types it takes, as Spirit is a
 * sword's and a shield's. Its anchor is its name's in its first group, and its name's and the group's in another
 * ("spirit-shields"), so a link to "#spirit" finds it. The game's code alone: no files needed.
 */
export function runewordCards(): { group: RunewordGroup; cards: RunewordCard[] }[] {
  const level = (runes: readonly string[]) => Math.max(...runes.map((r) => RUNE_LEVEL.get(r)!));
  const sorted = [...RUNEWORDS].sort((a, b) => a.lvl - b.lvl || level(a.runes) - level(b.runes) || a.name.localeCompare(b.name));
  const firstGroup = new Map(RUNEWORDS.map((def) => [def.name, RUNEWORD_GROUP_ORDER.find((g) => def.types.some((t) => groupOf(t) === g))!]));
  return RUNEWORD_GROUP_ORDER.map((group) => ({
    group,
    cards: sorted
      .filter((def) => def.types.some((t) => groupOf(t) === group))
      .map((def) => {
        const id = firstGroup.get(def.name) === group ? anchorOf(def.name) : `${anchorOf(def.name)}-${group}`;
        return { id, name: def.name, runes: def.runes, level: level(def.runes), dropsFrom: def.lvl, types: def.types.filter((t) => groupOf(t) === group), slot: runeSlotOf(group) };
      }),
  }));
}
/** A runeword's property lines as the game rolls them for `slot`, every range at its top, read at character level `level`; null without its row. */
export function runewordLines(card: RunewordCard, level: number) {
  if (!hasRunewordRow(card.name)) return null;
  const stats = atTop(() => rollRunewordStats(card.name, card.runes, card.slot, level));
  return stats ? describeStats(stats, level, itemRanges(card.name, 'runeword', card.runes, card.slot)) : null;
}

/**
 * Starts the Runewords page's list in `box`, as startItems does the Uniques page's: it loads the files, then draws every
 * runeword in the page's language, and goes to the runeword the link names (#spirit) once it's drawn. Returns what
 * wiki.ts calls as the language changes.
 */
export function startRunewords(box: HTMLElement, page: RunewordsPage, host: Host): (lang: Lang) => void {
  const bar = box.querySelector<HTMLElement>('.wiki-items-bar')!;
  const filter = box.querySelector<HTMLInputElement>('.wiki-items-filter')!;
  const picker = box.querySelector<HTMLSelectElement>('.wiki-items-category')!;
  const count = box.querySelector<HTMLElement>('.wiki-items-count')!;
  const status = box.querySelector<HTMLElement>('.wiki-items-status')!;
  const none = box.querySelector<HTMLElement>('.wiki-items-none')!;
  const list = box.querySelector<HTMLElement>('.wiki-items-list')!;
  const groups = runewordCards();

  let lang = host.lang;
  let translator: Translator | null = null;
  let korean: Promise<void> | null = null;
  let loaded = false;
  let arrived = false;
  /** Each card's lines, rolled once the files are in. */
  const lines = new Map<string, ReturnType<typeof runewordLines>>();

  const loadKorean = () =>
    (korean ??= import('../game/lang/ko.json').then(
      (m) => {
        translator = new Translator([m.default as Record<string, string>]);
      },
      () => {},
    ));
  const ko = () => lang === 'ko' && translator;
  const game = (text: string) => (ko() ? translator!.translate(text) : text);
  const name = (text: string) => (ko() ? translator!.translateAs('item', text) : text);
  const say = (key: keyof RunewordsPage['words'], n?: number) => page.words[key][lang].replace('{n}', String(n ?? ''));
  const typeName = (type: string) => page.types[type]?.[lang] ?? type;

  /** A card's words a player may filter by: its name in both languages, its runes, its item types. */
  let cards: { el: HTMLElement; name: string; group: RunewordGroup; words: string }[] = [];
  let sections: { el: HTMLElement; cards: HTMLElement[] }[] = [];

  const card = (c: RunewordCard, group: RunewordGroup) => {
    const art = el('article', 'wiki-item wiki-rw');
    art.id = c.id;
    const gold = LINE_COLOR.gold;
    const facts = [c.types.map(typeName).join(', '), say('sockets', c.runes.length), say('level', c.level), ...(c.dropsFrom > c.level ? [say('dropsFrom', c.dropsFrom)] : [])].join(' · ');
    const box = boxView([
      { text: `'${c.runes.join('')}'`, color: gold },
      { text: facts, color: LINE_COLOR.grey, small: true },
      ...(lines.get(c.id) ?? []).map((l) => ({ text: game(l.text), color: l.inert ? LINE_COLOR.grey : LINE_COLOR.blue, ...(l.range && { range: l.range }) })),
    ]);
    // Its name, gold, as D2's box heads it: a link to itself, to copy.
    const head = el('a', 'wiki-rw-name', name(c.name));
    head.href = `#${c.id}`;
    head.style.color = RARITY_COLOR.runeword;
    box.prepend(head);
    art.append(box);
    cards.push({ el: art, name: c.name, group, words: [c.name, name(c.name), ...c.runes, ...c.types.map(typeName)].join(' ').toLowerCase() });
    return art;
  };

  const draw = () => {
    if (!loaded) return;
    cards = [];
    sections = [];
    const parts = groups.map(({ group, cards: mine }) => {
      const section = el('section', 'wiki-items-group');
      section.id = `g-${group}`;
      const grid = el('div', 'wiki-item-grid');
      const into = mine.map((c) => card(c, group));
      grid.append(...into);
      section.append(el('h3', '', page.groups[group][lang]), grid);
      sections.push({ el: section, cards: into });
      return section;
    });
    list.replaceChildren(...parts);
    const picked = picker.value;
    picker.replaceChildren(new Option(say('all'), ''), ...RUNEWORD_GROUP_ORDER.map((g) => new Option(page.groups[g][lang], g)));
    picker.value = picked;
    picker.setAttribute('aria-label', say('group'));
    apply();
    // The link's runeword, once it's there: the page loaded before its card was.
    if (!arrived) {
      arrived = true;
      const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
      if (target && list.contains(target)) target.scrollIntoView();
    }
  };

  /** Shows the cards that answer the filter and the group, and the groups with any. */
  const apply = () => {
    const words = filter.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const group = picker.value;
    for (const c of cards) c.el.hidden = !((!group || c.group === group) && words.every((w) => c.words.includes(w)));
    for (const s of sections) s.el.hidden = s.cards.every((c) => c.hidden);
    // A runeword under two groups counts once.
    const shown = new Set(cards.filter((c) => !c.el.hidden).map((c) => c.name));
    count.textContent = shown.size ? say('count', shown.size) : say('none');
  };
  filter.addEventListener('input', apply);
  picker.addEventListener('change', apply);

  void loadFiles(host).then((files) => {
    status.hidden = true;
    if (!files) {
      none.hidden = false;
      return;
    }
    for (const { cards: mine } of groups) for (const c of mine) lines.set(c.id, runewordLines(c, page.level));
    loaded = true;
    bar.hidden = false;
    if (lang === 'ko') void loadKorean().then(draw);
    else draw();
  });

  return (next) => {
    lang = next;
    if (next === 'ko') void loadKorean().then(draw);
    else draw();
  };
}

// ——— The Items page's jewel affixes (HOR-6125) ———

/** What render.ts gives the Items page's jewel list (#wiki-data): its words in both languages. */
export interface JewelsPage {
  words: Record<keyof typeof JEWELS_TEXT, Line>;
}

/** A jewel affix row as the list shows it: its lines at the top of its range, the item level it rolls from, and whether a rare can have it. */
export interface JewelRow {
  kind: 'prefix' | 'suffix';
  name: string;
  lines: { text: string; range?: string }[];
  level: number;
  magicOnly: boolean;
}

/**
 * Every affix the game rolls on a jewel (items.ts jewelAffixList, D2's rows and this game's caster rows), in its order:
 * each read off the box of a magic jewel holding it alone at the top of its range (describeItem), so its lines and what
 * they can roll are the game's own.
 */
export function jewelRows(): JewelRow[] {
  return jewelAffixList().map((r) => {
    const item = {
      id: 'wiki',
      base: JEWEL,
      type: 'jewel',
      rarity: 'magic',
      level: r.level,
      name: r.kind === 'prefix' ? `${r.name} ${JEWEL}` : `${JEWEL} ${r.name}`,
      mods: r.mods.map((m) => ({ stat: m.stat, value: m.max, ...(m.length !== undefined && { length: m.length }) })),
    } as Item;
    const lines = describeItem(item)
      .lines.filter((l) => !l.implicit)
      .map((l) => ({ text: l.text, ...(l.range && { range: l.range }) }));
    return { kind: r.kind, name: r.name, lines, level: r.level, magicOnly: r.magicOnly };
  });
}

/**
 * The Items page's jewel affix list: once the files are on, a table of prefixes and one of suffixes, each row its name,
 * its lines with what they can roll in grey, the item level it rolls from and the rarities it rolls on. Returns what
 * redraws it in another language.
 */
export function startJewels(box: HTMLElement, page: JewelsPage, host: Host): (lang: Lang) => void {
  const status = box.querySelector<HTMLElement>('.wiki-items-status')!;
  const none = box.querySelector<HTMLElement>('.wiki-items-none')!;
  const list = box.querySelector<HTMLElement>('.wiki-items-list')!;

  let lang = host.lang;
  let translator: Translator | null = null;
  let korean: Promise<void> | null = null;
  let rows: JewelRow[] | null = null;

  const loadKorean = () =>
    (korean ??= import('../game/lang/ko.json').then(
      (m) => {
        translator = new Translator([m.default as Record<string, string>]);
      },
      () => {},
    ));
  const game = (text: string) => (lang === 'ko' && translator ? translator.translate(text) : text);
  const say = (key: keyof JewelsPage['words']) => page.words[key][lang];

  const table = (kind: JewelRow['kind']) => {
    const head = el('tr');
    head.append(...[say(kind), say('property'), say('level'), say('rolls')].map((text) => el('th', '', text)));
    const body = el('tbody');
    for (const r of rows!.filter((x) => x.kind === kind)) {
      const property = el('td');
      r.lines.forEach((l, i) => {
        if (i) property.append(el('br'));
        property.append(game(l.text));
        if (l.range) property.append(' ', el('span', 'wiki-itembox-range', l.range));
      });
      const tr = el('tr');
      tr.append(el('td', '', game(r.name)), property, el('td', '', String(r.level)), el('td', '', say(r.magicOnly ? 'magic' : 'both')));
      body.append(tr);
    }
    const t = el('table', 'wiki-table');
    t.append(el('thead'), body);
    t.tHead!.append(head);
    const scroll = el('div', 'wiki-scroll');
    scroll.append(t);
    return scroll;
  };

  const draw = () => {
    if (rows) list.replaceChildren(table('prefix'), table('suffix'));
  };

  void host.filesOn().then((on) => {
    status.hidden = true;
    if (!on) {
      none.hidden = false;
      return;
    }
    rows = jewelRows();
    if (lang === 'ko') void loadKorean().then(draw);
    else draw();
  });

  return (next) => {
    lang = next;
    if (next === 'ko') void loadKorean().then(draw);
    else draw();
  };
}
