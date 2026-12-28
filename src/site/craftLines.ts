// Tools of the Trade's Every line on the plain website (HOR-8848, the owner's call of 1 Dec, deploy/site.md): the
// desktop wiki's list (src/wiki/craftLines.ts startCraftLines), its class and base pickers and its table, drawn from the
// file the build wrote beside the page (tools/site/craftLines.ts) instead of the game's code and files, which the
// website never has. The words are the list's own (#wiki-data, render.ts CRAFT_LINES_TEXT); every line, base and class
// name comes in English and the game's Korean from the file.
import type { Lang } from './lang.ts';

type Both = { en: string; ko: string };
type Cell = number[] | 0;

/** tools/site/craftLines.ts SiteCraftLines, as the page reads it. */
interface Lines {
  text: [string, string][];
  classes: { id: string; name: number }[];
  rows: [number, Cell, number, ...Cell[]][];
  bases: Record<string, { name: number; group: number; rows: number[] }[]>;
}

/** The base picker's groups, in src/wiki/craftLines.ts CRAFT_GROUPS's order, and each row kind's word. */
const GROUPS = ['weapons', 'armour', 'jewellery', 'quivers'];
const KINDS = ['affix', 'uniqueLine', 'sockets', 'recipeLine'];
/** The most uniques a row names, then how many more: src/wiki/craftLines.ts FROM_SHOWN and fromLines's. */
const FROM_SHOWN = 3;
/** The mark on a row that blocks another though they say different things: src/wiki/craftLines.ts CLASH_MARK. */
const CLASH_MARK = '*';

const FAILED: Both = { en: 'The list didn’t load. Reload the page to try again.', ko: '목록을 불러오지 못했습니다. 페이지를 새로 고쳐 다시 시도하세요.' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** Starts the list in `box` from its file (`data-src`, beside the page); returns what redraws it in a language. */
export function startCraftLines(box: HTMLElement, words: Record<string, Both>, lang: Lang): (lang: Lang) => void {
  const bar = box.querySelector<HTMLElement>('.wiki-items-bar')!;
  const classPicker = box.querySelector<HTMLSelectElement>('.wiki-craft-class')!;
  const basePicker = box.querySelector<HTMLSelectElement>('.wiki-craft-base')!;
  const count = box.querySelector<HTMLElement>('.wiki-items-count')!;
  const status = box.querySelector<HTMLElement>('.wiki-items-status')!;
  const list = box.querySelector<HTMLElement>('.wiki-items-list')!;
  let data: Lines | null = null;
  let failed = false;

  const draw = () => {
    if (failed) status.textContent = FAILED[lang];
    if (!data) return;
    const d = data;
    const say = (key: string) => words[key]?.[lang] ?? key;
    const word = (i: number) => d.text[i][lang === 'ko' ? 1 : 0];

    const cls = classPicker.value || 'sorceress';
    classPicker.replaceChildren(...d.classes.map((c) => Object.assign(el('option', '', word(c.name)), { value: c.id })));
    classPicker.value = d.bases[cls] ? cls : d.classes[0].id;
    const bases = d.bases[classPicker.value];
    const was = basePicker.value;
    basePicker.replaceChildren(
      ...GROUPS.map((id, g) => {
        const group = el('optgroup');
        group.label = say(id);
        group.append(...bases.filter((b) => b.group === g).map((b) => Object.assign(el('option', '', word(b.name)), { value: d.text[b.name][0] })));
        return group;
      }).filter((g) => g.children.length),
    );
    const base = bases.find((b) => d.text[b.name][0] === was) ?? bases[0];
    basePicker.value = d.text[base.name][0];

    count.textContent = say('count').replace('{n}', String(base.rows.length));
    const head = el('tr');
    head.append(...['line', 'normal', 'magic', 'rare', 'unique'].map((key) => el('th', '', say(key))));
    const body = el('tbody');
    for (const [kind, uniques, clash, ...cells] of base.rows.map((r) => d.rows[r])) {
      const tr = el('tr');
      const from = el('td', 'quiet', say(KINDS[kind]) + (clash ? ` ${CLASH_MARK}` : ''));
      // A unique line's uniques at its most, under "Unique line" (HOR-8848).
      if (uniques) {
        const names = [...uniques.slice(0, FROM_SHOWN).map(word), ...(uniques.length > FROM_SHOWN ? [`+${uniques.length - FROM_SHOWN}`] : [])];
        from.append(el('span', 'wiki-craft-from', names.join(', ')));
      }
      tr.append(from);
      for (const cell of cells) {
        const td = el('td', '', cell ? '' : '–');
        if (cell)
          cell.forEach((w, i) => {
            if (i) td.append(el('br'));
            td.append(word(w));
          });
        tr.append(td);
      }
      body.append(tr);
    }
    const table = el('table', 'wiki-table');
    table.append(el('thead'), body);
    table.tHead!.append(head);
    const scroll = el('div', 'wiki-scroll');
    scroll.append(table);
    list.replaceChildren(scroll);
  };

  classPicker.addEventListener('change', draw);
  basePicker.addEventListener('change', draw);

  void fetch(new URL(box.dataset.src ?? '', document.baseURI))
    .then((r) => (r.ok ? (r.json() as Promise<Lines>) : null))
    .catch(() => null)
    .then((lines) => {
      if (!lines?.classes?.length) {
        failed = true;
        draw();
        return;
      }
      data = lines;
      status.hidden = true;
      bar.hidden = false;
      draw();
    });

  return (next) => {
    lang = next;
    draw();
  };
}
