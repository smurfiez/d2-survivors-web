// The wiki's pages on the plain website (HOR-8691): the same pages as the desktop app's wiki (src/wiki/render.ts), with
// the side contents, the search and the Terror page's tier dial. No skill icon is painted (each keeps its element's
// colour and initial) and no item list is drawn: both come from the player's own Diablo II files, which the website
// never has. But Tools of the Trade's Every line (HOR-8848, the owner's call of 1 Dec), which the build writes beside
// its page (craftLines.ts). src/wiki/wiki.ts is the app's; this is its plain sibling.
import { startCraftLines } from './craftLines.ts';
import { startLang, type Lang } from './lang.ts';
import './site.css';
import '../wiki/wiki.css';

/** The site's root, from the bar's home link: the wiki's pages sit at different depths. */
const ROOT = new URL('.', document.querySelector<HTMLAnchorElement>('.site-home')?.href ?? document.baseURI).href;

let drawDial: ((lang: Lang) => void) | null = null;
let drawLines: ((lang: Lang) => void) | null = null;

const site = startLang((lang) => {
  for (const input of document.querySelectorAll<HTMLInputElement>('[data-ph-en]')) {
    input.placeholder = input.dataset[lang === 'ko' ? 'phKo' : 'phEn'] ?? '';
    input.setAttribute('aria-label', input.placeholder);
  }
  drawDial?.(lang);
  drawLines?.(lang);
});

// ——— The side contents ———

{
  const bar = document.querySelector<HTMLElement>('.site-bar');
  const keepBar = () => document.documentElement.style.setProperty('--wiki-bar', `${bar?.offsetHeight ?? 0}px`);
  keepBar();
  addEventListener('resize', keepBar);
  const side = document.querySelector<HTMLElement>('.wiki-side');
  const toggle = side?.querySelector<HTMLButtonElement>('.wiki-side-toggle');
  toggle?.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(side!.classList.toggle('open'))));
  const here = side?.querySelector<HTMLElement>('.wiki-toc [aria-current]');
  if (side && here && getComputedStyle(side).position === 'sticky') side.scrollTop = here.offsetTop - side.clientHeight / 3;
  const anchors = [...(side?.querySelectorAll<HTMLAnchorElement>('.wiki-toc-here a') ?? [])];
  const sections = anchors.map((a) => document.getElementById(a.hash.slice(1)));
  const light = () => {
    let on = 0;
    sections.forEach((s, i) => {
      if (s && s.getBoundingClientRect().top < innerHeight / 3) on = i;
    });
    anchors.forEach((a, i) => a.classList.toggle('on', i === on));
  };
  if (anchors.length) {
    light();
    addEventListener('scroll', light, { passive: true });
  }
  for (const a of anchors) a.addEventListener('click', () => side!.classList.contains('open') && toggle?.click());
}

// ——— Search ———

interface Entry {
  en: string;
  ko: string | null;
  path: string;
  cls?: { en: string; ko: string | null };
}

let index: Promise<Entry[]> | null = null;
const loadIndex = () =>
  (index ??= fetch(`${ROOT}wiki/search.json`)
    .then((r) => (r.ok ? (r.json() as Promise<Entry[]>) : []))
    .catch(() => []));

/** Folds case and spaces away, so "fireball" finds Fire Ball. */
const fold = (text: string) => text.toLowerCase().replace(/[\s'’-]+/g, '');

function startSearch(box: HTMLElement) {
  const input = box.querySelector<HTMLInputElement>('.wiki-search-input')!;
  const results = box.querySelector<HTMLElement>('.wiki-search-results')!;
  let picked = -1;
  const links = () => [...results.querySelectorAll<HTMLAnchorElement>('a')];
  const show = async () => {
    const query = fold(input.value.trim());
    if (!query) {
      results.hidden = true;
      return;
    }
    const all = await loadIndex();
    if (fold(input.value.trim()) !== query) return;
    const ko = site.lang() === 'ko';
    const score = (e: Entry) => {
      const names = [fold(e.en), e.ko ? fold(e.ko) : ''];
      if (names.some((n) => n === query)) return 0;
      if (names.some((n) => n.startsWith(query))) return 1;
      if (names.some((n) => n.includes(query))) return 2;
      return -1;
    };
    const found = all
      .map((e) => ({ e, s: score(e) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => a.s - b.s || a.e.en.localeCompare(b.e.en))
      .slice(0, 12);
    results.replaceChildren(
      ...found.map(({ e }) => {
        const a = document.createElement('a');
        a.href = `${ROOT}${e.path}`;
        const name = document.createElement('span');
        name.textContent = ko && e.ko ? e.ko : e.en;
        const meta = document.createElement('span');
        meta.className = 'wiki-search-meta';
        meta.textContent = (ko && e.cls?.ko) || e.cls?.en || '';
        a.append(name, meta);
        return a;
      }),
    );
    if (!found.length) {
      const none = document.createElement('p');
      none.textContent = results.dataset[ko ? 'noneKo' : 'noneEn'] ?? '';
      results.append(none);
    }
    picked = -1;
    results.hidden = false;
  };
  input.addEventListener('input', () => void show());
  input.addEventListener('focus', () => {
    void loadIndex();
    if (input.value.trim()) void show();
  });
  input.addEventListener('keydown', (e) => {
    const all = links();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!all.length) return;
      picked = (picked + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      all.forEach((a, i) => a.classList.toggle('on', i === picked));
    } else if (e.key === 'Enter') {
      const go = all[Math.max(0, picked)];
      if (go) location.href = go.href;
    } else if (e.key === 'Escape') {
      results.hidden = true;
    }
  });
  document.addEventListener('click', (e) => {
    if (!box.contains(e.target as Node)) results.hidden = true;
  });
}
for (const box of document.querySelectorAll<HTMLElement>('.wiki-search')) startSearch(box);

// ——— The Terror page's tier dial (as src/wiki/wiki.ts startDial) ———

interface TerrorData {
  rows: number[][];
  text: Record<string, { en: string; ko: string }>;
  waves: number;
}

function startDial(dial: HTMLElement, data: TerrorData) {
  const range = dial.querySelector<HTMLInputElement>('.wiki-dial-range')!;
  const out = dial.querySelector<HTMLOutputElement>('.wiki-dial-tier')!;
  const tiles = dial.querySelector<HTMLElement>('.wiki-tiles')!;
  const mult = (x: number) => `${x >= 10 ? x.toFixed(1) : x.toFixed(2)}×`;
  const num = (x: number) => Math.round(x).toLocaleString('en-US');
  const draw = (lang: Lang) => {
    const tier = Number(range.value);
    const [, level, boss, players, monsters, life, damage, xp, affixes, itemLevel, magicFind, gold, items] = data.rows.find((r) => r[0] === tier) ?? data.rows[0];
    const say = (key: string) => data.text[key][lang];
    out.textContent = `${say('tier')} ${tier}`;
    const tile = (key: string, value: string, sub: string, hot = false) => {
      const el = document.createElement('div');
      el.className = `wiki-tile${hot ? ' hot' : ''}`;
      const k = document.createElement('span');
      k.className = 'wiki-tile-k';
      k.textContent = say(key);
      const v = document.createElement('span');
      v.className = 'wiki-tile-v';
      v.textContent = value;
      const s = document.createElement('span');
      s.className = 'wiki-tile-s';
      s.textContent = sub;
      el.append(k, v, s);
      return el;
    };
    tiles.replaceChildren(
      tile('monsters', num(monsters), `${num(monsters / data.waves)} ${say('perWave')}`, true),
      tile('monsterLevel', String(level), `${say('boss')} ${boss} · /players ${players}`),
      tile('life', mult(life), say('eachMonster'), true),
      tile('damage', mult(damage), say('eachHit')),
      tile('experience', mult(xp), say('eachKill')),
      tile('affixes', String(affixes), ''),
      tile('magicFind', `+${magicFind}%`, `+${gold}% ${say('gold')} · +${items}% ${say('items')}`),
      tile('itemLevel', String(itemLevel), ''),
    );
    for (const b of dial.querySelectorAll<HTMLButtonElement>('[data-tier]')) b.setAttribute('aria-pressed', String(Number(b.dataset.tier) === tier));
  };
  range.addEventListener('input', () => draw(site.lang()));
  dial.addEventListener('click', (e) => {
    const tier = (e.target as HTMLElement).closest<HTMLElement>('[data-tier]')?.dataset.tier;
    if (!tier) return;
    range.value = tier;
    draw(site.lang());
  });
  drawDial = draw;
  draw(site.lang());
}

const dial = document.querySelector<HTMLElement>('.wiki-dial');
const raw = document.getElementById('wiki-data')?.textContent;
if (dial && raw) startDial(dial, JSON.parse(raw) as TerrorData);

// ——— Tools of the Trade's Every line (HOR-8848) ———

const lines = document.querySelector<HTMLElement>('.wiki-items[data-items="craftLines"][data-src]');
if (lines && raw) {
  const { craftLines } = JSON.parse(raw) as { craftLines: { words: Record<string, { en: string; ko: string }> } };
  drawLines = startCraftLines(lines, craftLines.words, site.lang());
}
