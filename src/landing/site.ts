// The site's chrome in the browser (HOR-730), on every page: the language (the game's own d2s:lang setting, so a
// toggle here carries into the game, and the game's carries here), each data-t element's line in it, D2R's Korean
// fonts for a Korean page, the EN / 한국어 switch in the header bar, and the bar's menu on a narrow screen (HOR-4051). chrome.ts draws the bar and the footer into the
// HTML; siteText.ts holds their lines. A page passes its own lines too, and what else to redraw when the language
// changes. A page that can't redraw itself (the setup, whose text is setup.ts's) reloads into the new language.

// First: a preview build at /next/ keeps its own storage (src/game/previewStorage.ts), so its toggle never reaches the
// live game's language.
import '../game/previewStorage.ts';
import { installNoContextMenu } from '../noContextMenu.ts';
import { SITE_TEXT, type Lang } from './siteText.ts';

export type { Lang };

/** The game's own language setting (src/game/lang/index.ts). */
const LANG_KEY = 'd2s:lang';

/** D2R's Korean fonts as the game loads them (src/game/lang/index.ts): kodia for titles, Iris L for text. */
const KOREAN_FONTS: [family: string, file: string][] = [
  ['D2R Kodia', 'kodia.woff2'],
  ['D2R Iris', 'irisl.woff2'],
];

/** The language picked in the game or here, else the browser's. */
function savedLanguage(): Lang {
  try {
    const kept = localStorage.getItem(LANG_KEY);
    if (kept === 'en' || kept === 'ko') return kept;
  } catch {
    // No storage: the browser's.
  }
  const browser = navigator.languages ?? [navigator.language];
  return browser.some((l) => /^ko\b/i.test(l)) ? 'ko' : 'en';
}

/** The site's root, from the bar's home link: fonts-ko/ is there, whichever folder the page is in. */
function siteRoot() {
  const home = document.querySelector<HTMLAnchorElement>('.site-home');
  return home ? new URL('.', home.href).href : document.baseURI;
}

let fonts = false;
/** D2R's Korean fonts, from the site's fonts-ko/ (never in the repo): without them the Hangul is the system's. */
function loadKoreanFonts() {
  if (fonts || typeof FontFace === 'undefined') return;
  fonts = true;
  const unicodeRange = 'U+1100-11FF, U+3130-318F, U+AC00-D7A3';
  for (const [family, file] of KOREAN_FONTS) {
    new FontFace(family, `url(${new URL(`fonts-ko/${file}`, siteRoot()).href})`, { unicodeRange })
      .load()
      .then((face) => document.fonts.add(face))
      .catch(() => {});
  }
}

export interface SiteOptions {
  /** The page's own lines by data-t, in each language. */
  text?: Record<Lang, Record<string, string>>;
  /** After each language is drawn: whatever else the page shows in it. */
  onApply?: (lang: Lang) => void;
  /** A page that can't redraw itself reloads into the new language. */
  reload?: boolean;
}

/** Whether a `[data-t]` element takes the page's line: the signed-in auth link keeps the account's own name. */
export function takesSiteLine(dataset: { t?: string; signedIn?: string }): boolean {
  return !!dataset.t && dataset.signedIn !== '1';
}

export interface Site {
  lang(): Lang;
  /** The page's line `key` in the current language. */
  t(key: string): string;
}

/** Starts the chrome: the language drawn now, the switch live. */
export function startSite(options: SiteOptions = {}): Site {
  installNoContextMenu();
  let lang = savedLanguage();
  const line = (key: string) => options.text?.[lang][key] ?? SITE_TEXT[lang][key] ?? '';

  const apply = () => {
    const root = document.documentElement;
    root.lang = lang;
    if (lang === 'ko') loadKoreanFonts();
    for (const element of document.querySelectorAll<HTMLElement>('[data-t]')) {
      if (!takesSiteLine(element.dataset)) continue;
      const text = line(element.dataset.t!);
      if (text) element.textContent = text;
    }
    // A mark's name, for its tooltip and screen readers.
    for (const element of document.querySelectorAll<HTMLElement>('[data-t-label]')) {
      const text = line(element.dataset.tLabel!);
      if (!text) continue;
      element.setAttribute('aria-label', text);
      if (element.hasAttribute('title')) element.title = text;
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('.lang button')) {
      button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
    }
    options.onApply?.(lang);
    root.classList.add('ready');
  };

  for (const button of document.querySelectorAll<HTMLButtonElement>('.lang button')) {
    button.addEventListener('click', () => {
      const next = button.dataset.lang as Lang;
      if (next === lang) return;
      try {
        localStorage.setItem(LANG_KEY, next);
      } catch {
        // This page only.
      }
      if (options.reload) return location.reload();
      lang = next;
      apply();
    });
  }
  apply();
  startMenu();
  return { lang: () => lang, t: line };
}

/** The bar's menu on a narrow screen: the pages, Discord, Reddit and the language, under the bar's ☰. */
function startMenu() {
  const bar = document.querySelector<HTMLElement>('.site-bar');
  const toggle = bar?.querySelector<HTMLButtonElement>('.site-menu-toggle');
  if (!bar || !toggle) return;
  const open = (on: boolean) => {
    bar.classList.toggle('menu-open', on);
    toggle.setAttribute('aria-expanded', String(on));
  };
  toggle.addEventListener('click', () => open(!bar.classList.contains('menu-open')));
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && bar.classList.contains('menu-open')) {
      open(false);
      toggle.focus();
    }
  });
  addEventListener('click', (event) => {
    if (!bar.contains(event.target as Node)) open(false);
  });
}
