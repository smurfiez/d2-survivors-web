// The wiki's pages in the browser (HOR-3881): the site's chrome and language, the tab's title, D2's skill icons from the
// site's hosted files, the search, the Terror page's tier dial, and on the Uniques, Sets and Runewords pages their list
// (items.ts, loaded only there). The pages' text is in their HTML in both languages (render.ts); nothing here writes any
// of it but the dial's tiles. In the desktop app (HOR-8613, desktop/wiki.ts) the same pages draw from the player's own
// extraction, and the bar keeps to the wiki: no Reddit mark, never in the app (HOR-7852), and no PLAY, the game being the
// window beside it.
import { ownFilesInUse } from '../game/ownFiles/choice.ts';
import { IN_APP } from '../game/ownFiles/moved.ts';
import { readSite } from '../game/site.ts';
import { REDDIT_URL } from '../landing/siteText.ts';
import { startSite, type Lang } from '../landing/site.ts';
import '../landing/site.css';
import './wiki.css';

/** The site's root, from the header bar's home link: the wiki's pages sit at different depths. */
const ROOT = new URL('.', document.querySelector<HTMLAnchorElement>('.site-home')?.href ?? document.baseURI).href;

if (IN_APP) {
  for (const el of document.querySelectorAll(`.site-reddit, .site-play, a[href="${REDDIT_URL}"]`)) el.remove();
  // The bar's home is the wiki's front page: the app has no landing.
  document.querySelector<HTMLAnchorElement>('.site-home')?.setAttribute('href', `${ROOT}wiki/`);
}

/** The Terror page's dial, redrawn in the page's language (startDial). */
let drawDial: ((lang: Lang) => void) | null = null;
/** The Uniques, Sets or Runewords page's list, redrawn in the page's language (items.ts). */
let drawItems: ((lang: Lang) => void) | null = null;

const site = startSite({
  onApply: (lang) => {
    const title = document.body.dataset[lang === 'ko' ? 'titleKo' : 'titleEn'];
    if (title) document.title = title;
    for (const input of document.querySelectorAll<HTMLInputElement>('[data-ph-en]')) {
      input.placeholder = input.dataset[lang === 'ko' ? 'phKo' : 'phEn'] ?? '';
      input.setAttribute('aria-label', input.placeholder);
    }
    drawDial?.(lang);
    drawItems?.(lang);
  },
});

// ——— The side contents ———

{
  // The site's bar is sticky: the contents stick below it, however tall it is.
  const bar = document.querySelector<HTMLElement>('.site-bar');
  const keepBar = () => document.documentElement.style.setProperty('--wiki-bar', `${bar?.offsetHeight ?? 0}px`);
  keepBar();
  addEventListener('resize', keepBar);
  // Narrow, it opens under its button.
  const side = document.querySelector<HTMLElement>('.wiki-side');
  const toggle = side?.querySelector<HTMLButtonElement>('.wiki-side-toggle');
  toggle?.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(side!.classList.toggle('open'))));
  // Wide, the page's own link shows in the column without moving the page.
  const here = side?.querySelector<HTMLElement>('.wiki-toc [aria-current]');
  if (side && here && getComputedStyle(side).position === 'sticky') side.scrollTop = here.offsetTop - side.clientHeight / 3;
  // The section being read lights its anchor: the last one whose heading has passed the top third of the screen.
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
  // Narrow, an anchor closes the contents it was picked from.
  for (const a of anchors) a.addEventListener('click', () => side!.classList.contains('open') && toggle?.click());
}

// ——— D2's skill icons ———

/** ui.json's skillIcons: each sheet's file and columns, each skill's sheet and frame (lbHero.ts SkillIcons). */
interface SkillIcons {
  size: number;
  sheets: Record<string, { file: string; columns: number }>;
  skills: Record<string, { sheet: string; frame: number }>;
}

/** The build's d2/ folder hashes for ui/ (vite.config.ts d2Hashes): a file's URL carries its folder's. */
const files = (() => {
  try {
    return JSON.parse(document.getElementById('d2-files')?.textContent ?? 'null') as { hashes: Record<string, string>; webp: string[] } | null;
  } catch {
    return null;
  }
})();
let webp = false;

/** A d2/ file's URL from the site's root, under its folder's hash when the build has one, as d2url.ts's d2Url. */
function d2File(file: string) {
  if (ownFilesInUse() || !files) return `${ROOT}d2/${file}`;
  const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
  const hash = files.hashes[folder];
  const name = webp && files.webp.includes(folder) && file.endsWith('.png') ? `${file.slice(0, -4)}.webp` : file;
  return hash ? `${ROOT}d2/${name}?h=${hash}` : `${ROOT}d2/${file}`;
}

let filesAsked: Promise<boolean> | null = null;
/**
 * Whether the page may draw from d2/: while the site's switch has its hosted files on, or this browser plays with its
 * own. Asked once, with d2url.ts probeWebp's test (a lossless WebP this browser decodes) before the first file's URL.
 */
function filesOn() {
  filesAsked ??= readSite({ inApp: IN_APP }).then(async (site) => {
    if (!site.hostedFiles && !ownFilesInUse()) return false;
    if (files?.webp.length) {
      const image = new Image();
      image.src = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
      webp = await image.decode().then(
        () => image.width === 1,
        () => false,
      );
    }
    return true;
  });
  return filesAsked;
}

/**
 * The icons, while the files are on (filesOn): ui.json's skill sheets. Without them, or when it won't come, each icon
 * keeps its element's colour and initial.
 */
async function paintIcons() {
  const icons = document.querySelectorAll<HTMLElement>('.wiki-icon[data-icon]');
  if (!icons.length) return;
  if (!(await filesOn())) return;
  const ui = await fetch(d2File('ui.json'))
    .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? (r.json() as Promise<{ skillIcons?: SkillIcons }>) : null))
    .catch(() => null);
  const sheets = ui?.skillIcons;
  if (!sheets) return;
  for (const el of icons) {
    // Its frame on its sheet, as lbHero.ts iconSpot finds it: the leaderboards' module is more than these pages need.
    const info = sheets.skills[el.dataset.icon!];
    const sheet = info && sheets.sheets[info.sheet];
    if (!sheet) continue;
    el.style.setProperty('--sheet', `url("${d2File(sheet.file)}")`);
    el.style.setProperty('--x', String(-(info.frame % sheet.columns)));
    el.style.setProperty('--y', String(-Math.floor(info.frame / sheet.columns)));
    el.style.setProperty('--cols', String(sheet.columns));
    el.classList.add('art');
  }
}
void paintIcons();

// ——— Search ———

interface Entry {
  en: string;
  ko: string | null;
  path: string;
  kind: 'page' | 'class' | 'skill' | 'passive';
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

// ——— The Terror page's tier dial ———

interface Both {
  en: string;
  ko: string;
}
interface TerrorData {
  /**
   * Each tier: tier, monster level, boss level, /players, monsters, life, damage, experience (× tier 1), affixes, item
   * level, and its pay: Magic Find, gold and items, in percent.
   */
  rows: number[][];
  text: Record<string, Both>;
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

// ——— The Uniques, Sets and Runewords pages' list, the Items page's jewel affixes, Tools of the Trade's lines ———

const itemsBox = document.querySelector<HTMLElement>('.wiki-items');
if (itemsBox?.dataset.items === 'craftLines' && raw) {
  // The Tools of the Trade page's lines (HOR-8848): its own module, the craft's code, which the item lists never load.
  const { craftLines } = JSON.parse(raw) as { craftLines: import('./craftLines.ts').CraftLinesPage };
  void import('./craftLines.ts').then(({ startCraftLines }) => {
    drawItems = startCraftLines(itemsBox, craftLines, { filesOn, d2File, lang: site.lang() });
  });
} else if (itemsBox && raw) {
  const { items, runewords, jewels } = JSON.parse(raw) as {
    items?: import('./items.ts').ItemsPage;
    runewords?: import('./items.ts').RunewordsPage;
    jewels?: import('./items.ts').JewelsPage;
  };
  void import('./items.ts').then(({ startItems, startJewels, startRunewords }) => {
    const host = { filesOn, d2File, lang: site.lang() };
    drawItems = runewords ? startRunewords(itemsBox, runewords, host) : jewels ? startJewels(itemsBox, jewels, host) : startItems(itemsBox, items!, host);
  });
}
