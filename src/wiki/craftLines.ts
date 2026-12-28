// The Tools of the Trade page's list of lines (HOR-8848): pick a class and a base, and every line the craft deals on it,
// each at the four tiers, as the cards say it. All of it is the game's own: the bases are craftBases, the lines
// craftLines (affixes, the uniques' lines, sockets), the numbers lineStats, the words describeStats, the same calls the
// pick screen makes (Game.ts craftPickView). The uniques' lines and every line's words need the site's d2/ itemstats.json,
// so it's drawn in the browser while the site's switch has its hosted files on, as the Items page's jewel affixes are
// (items.ts startJewels); without them it says it needs them. wiki.ts loads this module only on that page.
import { clashes, craftBases, craftLines, eliteSockets, lineStats, socketsAt, TIERS, type CraftLine, type Tier } from '../game/craft.ts';
import type { ClassName } from '../game/classes/kit.ts';
import { ROSTER } from '../game/classes/index.ts';
import { useItemStats, describeStats } from '../game/itemStats.ts';
import { baseOf, socketedText, type ItemType } from '../game/items.ts';
import { Translator } from '../game/lang/translate.ts';
import type { Lang } from '../landing/site.ts';
import type { CRAFT_LINES_TEXT, Line } from './text.ts';

/** What render.ts gives the page (#wiki-data): the list's words in both languages. */
export interface CraftLinesPage {
  words: Record<keyof typeof CRAFT_LINES_TEXT, Line>;
}

/** What wiki.ts lends: whether d2/ may be asked, a d2/ file's URL from this page, the page's language. */
interface Host {
  filesOn: () => Promise<boolean>;
  d2File: (file: string) => string;
  lang: Lang;
}

/**
 * A line as the list shows it: where it's from, a unique line's uniques at its most, its words at each tier (null
 * where it has no number there), and whether it's marked: it blocks another line the base takes though they say
 * different things (craft.ts clashes, HOR-8928).
 */
export interface CraftLineRow {
  key: string;
  kind: CraftLine['kind'];
  /**
   * A unique line's: the uniques whose roll its Unique tier is (HOR-8848). A Ring's Mana stolen read 7% as a unique line
   * beside its affix's 6%, and players took it for a wrong number: it's Manald Heal's.
   */
  from?: string[];
  tiers: (string[] | null)[];
  clash: boolean;
}

/** The most uniques a row names; the rest are counted (`+N`). */
export const FROM_SHOWN = 3;
/** The mark on a row that blocks another though they say different things (the list's intro says what it means). */
export const CLASH_MARK = '*';

/** The level the words are read at: a proc's or a per-level line's, as a hero at the top reads it. */
const LEVEL = 99;

/** Every line the craft deals on `base` for `cls`, in the pick's order, each at white, blue, yellow and unique. */
export function craftLineRows(base: string, cls: ClassName): CraftLineRow[] {
  const lines = craftLines(base, cls);
  return lines.map((line) => ({
    key: line.key,
    kind: line.kind,
    ...(line.from && { from: line.from }),
    clash: lines.some((other) => clashes(line, other)),
    tiers: TIERS.map((tier: Tier) => {
      if (line.kind === 'socket') {
        const n = socketsAt(eliteSockets(base), tier);
        return n === null ? null : [socketedText(n)];
      }
      const stats = lineStats(line, tier);
      return stats ? describeStats(stats, LEVEL).map((l) => l.text) : null;
    }),
  }));
}

/** The groups the base picker lists its bases under, in order (the website's list too, tools/site/craftLines.ts). */
export const CRAFT_GROUPS: { id: keyof typeof CRAFT_LINES_TEXT; types: ItemType[] }[] = [
  { id: 'weapons', types: ['weapon'] },
  { id: 'armour', types: ['head', 'body', 'shield', 'gloves', 'belt', 'boots'] },
  { id: 'jewellery', types: ['ring', 'amulet'] },
  { id: 'quivers', types: ['quiver'] },
];

/** A unique line's uniques as its From cell says them under "Unique line": the first FROM_SHOWN, then how many more. */
export const fromLines = (names: string[]) => [...names.slice(0, FROM_SHOWN), ...(names.length > FROM_SHOWN ? [`+${names.length - FROM_SHOWN}`] : [])];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * Starts the list in `box`: it loads itemstats.json, then draws the picked class's and base's lines in the page's
 * language. Returns what wiki.ts calls as the language changes.
 */
export function startCraftLines(box: HTMLElement, page: CraftLinesPage, host: Host): (lang: Lang) => void {
  const bar = box.querySelector<HTMLElement>('.wiki-items-bar')!;
  const classPicker = box.querySelector<HTMLSelectElement>('.wiki-craft-class')!;
  const basePicker = box.querySelector<HTMLSelectElement>('.wiki-craft-base')!;
  const count = box.querySelector<HTMLElement>('.wiki-items-count')!;
  const status = box.querySelector<HTMLElement>('.wiki-items-status')!;
  const none = box.querySelector<HTMLElement>('.wiki-items-none')!;
  const list = box.querySelector<HTMLElement>('.wiki-items-list')!;

  let lang = host.lang;
  let translator: Translator | null = null;
  let korean: Promise<void> | null = null;
  let ready = false;

  const loadKorean = () =>
    (korean ??= import('../game/lang/ko.json').then(
      (m) => {
        translator = new Translator([m.default as Record<string, string>]);
      },
      () => {},
    ));
  const game = (text: string) => (lang === 'ko' && translator ? translator.translate(text) : text);
  const say = (key: keyof CraftLinesPage['words']) => page.words[key][lang];

  const fillClasses = () => {
    const was = classPicker.value || 'sorceress';
    classPicker.replaceChildren(...ROSTER.map((c) => Object.assign(el('option', '', game(c.name)), { value: c.id })));
    classPicker.value = was;
  };

  const fillBases = () => {
    const was = basePicker.value;
    const bases = craftBases(classPicker.value as ClassName);
    basePicker.replaceChildren(
      ...CRAFT_GROUPS.map((g) => {
        const group = el('optgroup');
        group.label = say(g.id);
        group.append(...bases.filter((b) => g.types.includes(baseOf(b)!.type)).map((b) => Object.assign(el('option', '', game(b)), { value: b })));
        return group;
      }).filter((g) => g.children.length),
    );
    basePicker.value = bases.includes(was) ? was : bases[0];
  };

  const draw = () => {
    if (!ready) return;
    fillClasses();
    fillBases();
    const rows = craftLineRows(basePicker.value, classPicker.value as ClassName);
    count.textContent = say('count').replace('{n}', String(rows.length));
    const head = el('tr');
    head.append(...[say('line'), say('normal'), say('magic'), say('rare'), say('unique')].map((text) => el('th', '', text)));
    const body = el('tbody');
    for (const r of rows) {
      const tr = el('tr');
      const from = el('td', 'quiet', say(r.kind === 'affix' ? 'affix' : r.kind === 'unique' ? 'uniqueLine' : r.kind === 'recipe' ? 'recipeLine' : 'sockets') + (r.clash ? ` ${CLASH_MARK}` : ''));
      if (r.from?.length) from.append(el('span', 'wiki-craft-from', fromLines(r.from.map(game)).join(', ')));
      tr.append(from);
      for (const words of r.tiers) {
        const td = el('td', '', words ? '' : '–');
        words?.forEach((w, i) => {
          if (i) td.append(el('br'));
          td.append(game(w));
        });
        tr.append(td);
      }
      body.append(tr);
    }
    const t = el('table', 'wiki-table');
    t.append(el('thead'), body);
    t.tHead!.append(head);
    const scroll = el('div', 'wiki-scroll');
    scroll.append(t);
    list.replaceChildren(scroll);
  };

  classPicker.addEventListener('change', draw);
  basePicker.addEventListener('change', draw);

  void host.filesOn().then(async (on) => {
    status.hidden = true;
    if (!on) {
      none.hidden = false;
      return;
    }
    const tables = await fetch(host.d2File('itemstats.json'))
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
      .catch(() => null);
    if (!tables) {
      none.hidden = false;
      return;
    }
    useItemStats(tables);
    ready = true;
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
