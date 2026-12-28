// The language the game is played in (HOR-404): English, Korean, Simplified Chinese (HOR-8561) or Traditional Chinese
// (HOR-8586), the browser's when it's set to one, or a player's pick in Options. A setting of this browser's, kept in localStorage as the volumes are.
// Switching reloads the page: the text already drawn is in the old language, and every screen draws again in the new.
//
// Korean is ko.json, Simplified Chinese zh.json, Traditional zh-TW.json (translate.ts finds the game's text in any),
// each in Diablo II: Resurrected's words, the ones its players know today: Korean's 원소술사, 피해, 생명력 from a Korean
// player's translation, Chinese D2R's own zhCN and zhTW. Each script is drawn in D2R's own fonts for it, from
// public/fonts-ko, public/fonts-zh and public/fonts-zh-tw (tools/korean-fonts.ts, tools/chinese-fonts.ts, never in the
// repo). Without them Hangul falls back to Galmuri (SIL
// OFL), a pixel font, and Hanzi to the system's own CJK font. They're the one thing of Blizzard's the website served
// beyond d2/ (HOR-497: "fonts is fine"), so the setup screen and the plain page have them before any game file is in;
// the desktop app carries its own copy.
import galmuri from 'galmuri/dist/Galmuri11-Bold.woff2?url';
import galmuri14 from 'galmuri/dist/Galmuri14.woff2?url';
import { Translator } from './translate.ts';
import { leaveOnPurpose } from '../leaveGuard.ts';

export type Lang = 'en' | 'ko' | 'zh' | 'zh-TW';

/** Each language by its own name, for Options' LANGUAGE line, in the order the line steps through them. */
export const LANGUAGE_NAMES: Record<Lang, string> = { en: 'ENGLISH', ko: '한국어', zh: '简体中文', 'zh-TW': '繁體中文' };
export const LANGUAGES = Object.keys(LANGUAGE_NAMES) as Lang[];

/** Whether `lang` is Chinese, Simplified or Traditional: Hanzi, no spaces, Chinese dates. */
export function isChinese(lang: Lang = language()): lang is 'zh' | 'zh-TW' {
  return lang === 'zh' || lang === 'zh-TW';
}

/**
 * The language a browser's `navigator.languages` asks for first, or null for English. Traditional Chinese where it's
 * written (Taiwan, Hong Kong, Macau, or zh-Hant), any other Chinese Simplified.
 */
export function browserLanguage(languages: readonly string[]): Lang | null {
  for (const tag of languages) {
    if (/^ko\b/i.test(tag)) return 'ko';
    if (/^zh-(?:hant|tw|hk|mo)\b/i.test(tag)) return 'zh-TW';
    if (/^zh\b/i.test(tag)) return 'zh';
  }
  return null;
}

/**
 * Whether the d2_zh.js translation mod is in the page (its `__D2ZH` global, diagnostics.ts outsideScripts): it draws
 * its own Chinese over the game's English, so the game's own Chinese under it is two Chineses on top of each other on
 * every screen (HOR-8585, desktop 20261124.1, the first build with the game's own Chinese).
 */
export function translationMod(scope: object = globalThis): boolean {
  return Boolean((scope as { __D2ZH?: unknown }).__D2ZH);
}

/**
 * The language for this page: the one picked in Options (`kept`, localStorage's), else the browser's, else English.
 * With the d2_zh.js mod in the page the browser's no longer counts: the game stays English under it, as before it had
 * Chinese (HOR-8585). `picked` says the player chose it, which nothing overrides.
 */
export function pickLanguage(kept: string | null, browser: readonly string[], scope: object = globalThis): { lang: Lang; picked: boolean } {
  const own = LANGUAGES.find((lang) => lang === kept);
  if (own) return { lang: own, picked: true };
  return { lang: (translationMod(scope) ? null : browserLanguage(browser)) ?? 'en', picked: false };
}

/**
 * Whether the d2_zh.js mod, loaded after the page (a bookmarklet), should turn the game back to English: only from a
 * language the browser picked, never one the player did.
 */
export function modTakesOver(start: { lang: Lang; picked: boolean }, scope: object = globalThis): boolean {
  return start.lang !== 'en' && !start.picked && translationMod(scope);
}

/** The language the online server writes to `lang`'s player in: its own lines are English or Korean. */
export function serverLanguage(lang: Lang = language()): 'en' | 'ko' {
  return lang === 'ko' ? 'ko' : 'en';
}

/** The families the Hangul is drawn in without D2R's fonts: Galmuri's 11-pixel design, and its 14-pixel one. */
export const HANGUL_FONT = 'D2 Hangul';
export const HANGUL_FONT_MIDDLE = 'D2 Hangul 14';

/**
 * How a language's own script is drawn beside D2's bitmap letters (ui.ts BitmapFont): D2R's fonts for it, one beside
 * D2's Exocet fonts and one beside its text fonts, and what stands in without them.
 */
export interface ScriptFonts {
  /** D2R's font beside D2's Exocet fonts (the buttons' and font24-42). */
  title: string;
  /** D2R's font beside D2's text fonts, drawn bold. */
  text: string;
  /** Without D2R's fonts: the family for the small fonts, and for font24 and font30. */
  fallback: string;
  fallbackMiddle: string;
  /** Whether the fallback is a pixel font drawn at its own design sizes (Galmuri), or a system font at the cap's size. */
  pixel: boolean;
  /** The files tools/korean-fonts.ts or tools/chinese-fonts.ts writes into `folder`, by family. */
  files: [family: string, file: string][];
  folder: string;
  /** The code points the fonts are loaded for. */
  unicodeRange: string;
  /** A letter of the script, to measure its ascent by. */
  sample: string;
}

/** D2R's Korean fonts: kodia, its Korean Exocet, for D2's Exocet fonts; Iris L for its text fonts. */
export const KOREAN_TITLE = 'D2R Kodia';
export const KOREAN_TEXT = 'D2R Iris';
/** D2R's Simplified Chinese fonts (tools/chinese-fonts.ts), one for titles and one for text. */
export const CHINESE_TITLE = 'D2R Hanzi Title';
export const CHINESE_TEXT = 'D2R Hanzi';
/** What draws Hanzi without D2R's fonts: the system's own CJK fonts, Windows', macOS's, then Linux's. */
export const SYSTEM_HANZI = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "Source Han Sans SC", "WenQuanYi Micro Hei", sans-serif';
/** D2R's Traditional Chinese fonts (tools/chinese-fonts.ts, HOR-8586): AR FangXinShu for titles, Blizzard Global TC for text. */
export const TRADITIONAL_TITLE = 'D2R Hanzi TC Title';
export const TRADITIONAL_TEXT = 'D2R Hanzi TC';
/** And the system's own Traditional Chinese fonts without them. */
export const SYSTEM_HANZI_TC = '"Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Source Han Sans TC", sans-serif';

const SCRIPTS: Record<Exclude<Lang, 'en'>, ScriptFonts> = {
  ko: {
    title: KOREAN_TITLE,
    text: KOREAN_TEXT,
    fallback: HANGUL_FONT,
    fallbackMiddle: HANGUL_FONT_MIDDLE,
    pixel: true,
    files: [
      [KOREAN_TITLE, 'kodia.woff2'],
      [KOREAN_TEXT, 'irisl.woff2'],
    ],
    folder: 'fonts-ko',
    unicodeRange: 'U+1100-11FF, U+3130-318F, U+AC00-D7A3',
    sample: '한',
  },
  zh: {
    title: CHINESE_TITLE,
    text: CHINESE_TEXT,
    fallback: SYSTEM_HANZI,
    fallbackMiddle: SYSTEM_HANZI,
    pixel: false,
    files: [
      [CHINESE_TITLE, 'title.woff2'],
      [CHINESE_TEXT, 'text.woff2'],
    ],
    folder: 'fonts-zh',
    unicodeRange: 'U+3000-303F, U+3400-4DBF, U+4E00-9FFF, U+FF00-FFEF',
    sample: '国',
  },
  'zh-TW': {
    title: TRADITIONAL_TITLE,
    text: TRADITIONAL_TEXT,
    fallback: SYSTEM_HANZI_TC,
    fallbackMiddle: SYSTEM_HANZI_TC,
    pixel: false,
    files: [
      [TRADITIONAL_TITLE, 'title.woff2'],
      [TRADITIONAL_TEXT, 'text.woff2'],
    ],
    folder: 'fonts-zh-tw',
    unicodeRange: 'U+3000-303F, U+3400-4DBF, U+4E00-9FFF, U+FF00-FFEF',
    sample: '國',
  },
};

/** How `lang`'s own script is drawn: Chinese's, Simplified or Traditional, else Korean's (English draws none of its own). */
export function scriptFonts(lang: Lang = language()): ScriptFonts {
  return SCRIPTS[lang === 'en' ? 'ko' : lang];
}

let d2rFonts = false;

/** Whether D2R's fonts for the language's script loaded (else it's drawn in the fallback). */
export function hasD2RFonts() {
  return d2rFonts;
}

const KEY = 'd2s:lang';

let chosen: Lang | null = null;
/** Whether the player picked `chosen` in Options, rather than the browser (pickLanguage). */
let picked = false;
let translator: Translator | null = null;

/** The language picked here, or the browser's when none has been. */
export function language(): Lang {
  if (chosen === null) {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(KEY);
    } catch {
      // No storage: the browser's language.
    }
    const browser = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
    ({ lang: chosen, picked } = pickLanguage(kept, browser));
  }
  return chosen;
}

/** Picks `lang`, kept for next time where the browser lets it, and reloads the page into it. */
export function setLanguage(lang: Lang) {
  if (lang === language()) return;
  chosen = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // No storage: this page only, so there's no reload to lose it to.
    return;
  }
  leaveOnPurpose(() => location.reload());
}

/** `text` in the game's language. */
export function tr(text: string): string {
  return translator ? translator.translate(text) : text;
}

/**
 * An item's name in the game's language (HOR-882): a base's, a unique's, a set item's (HOR-174) or a white item's (whose name is its base's) by
 * its D2R item name (the table's "item:" entries) where its English means something else too: "Maul" is the Druid's
 * skill and a rare name's word, "Lacerator" a Barbarian's skill. A rare's name is D2's rare-name words, which the
 * plain table has; a magic one's is built from its affixes and its `base` in D2R's order for the language (HOR-1069,
 * Translator.translateMagic). Translated here, before it's drawn; tr() leaves the language's own script as it is.
 */
export function trItem(name: string, rarity: 'unique' | 'runeword' | 'set' | 'magic' | 'rare' | 'normal' | 'crafted' = 'normal', base?: string): string {
  // A rare's name, and a crafted item's (HOR-8111), from D2's rare words, stays as D2 spells it.
  if (!translator || rarity === 'rare' || rarity === 'crafted') return name;
  if (rarity === 'magic') return base ? translator.translateMagic(name, base) : name;
  return translator.translateAs('item', name);
}

/** `text` as a name of `context`'s first (Translator.translateAs: the table's "monster:Carver" before "Carver"). */
export function trAs(context: string, text: string): string {
  return translator ? translator.translateAs(context, text) : text;
}

/**
 * A hero's title in the game's language (HOR-687): D2R's, by the table's "title:" entries, as "Champion" is a
 * monster's rank there too. Translated here, before it's drawn; tr() leaves the language's own script as it is.
 */
export function trTitle(title: string): string {
  return translator ? translator.translateAs('title', title) : title;
}

/** Whether the game is played in a language other than English. */
export function translating() {
  return translator !== null;
}

/** The strings the table didn't have, for the dev console. */
export function missingText() {
  return [...(translator?.missing ?? [])];
}

/** Each language's table, loaded only when it's played. */
const TABLES: Record<Exclude<Lang, 'en'>, () => Promise<Record<string, string>>> = {
  ko: () => import('./ko.json').then((m) => m.default as Record<string, string>),
  zh: () => import('./zh.json').then((m) => m.default as Record<string, string>),
  'zh-TW': () => import('./zh-TW.json').then((m) => m.default as Record<string, string>),
};

/**
 * Before anything is drawn: the language's table and fonts, which the canvases need loaded before they draw. A font
 * that doesn't load leaves the script in its fallback rather than holding the game.
 */
export async function startLanguage() {
  const lang = language();
  if (lang === 'en') return;
  // The d2_zh.js mod run after the page loaded (its bookmarklet), over a language the browser picked: English, kept,
  // and the page again, so the mod draws alone (HOR-8585). Its own Chinese stays the player's in Options.
  if (!picked) {
    const watch = setInterval(() => {
      if (!modTakesOver({ lang, picked })) return;
      clearInterval(watch);
      console.warn('The d2_zh.js translation mod is here: the game goes back to English under it');
      setLanguage('en');
    }, 2000);
  }
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang === 'zh-TW' ? 'zh-Hant-TW' : lang;
  const [ours] = await Promise.all([TABLES[lang](), loadScript(scriptFonts(lang))]);
  translator = new Translator([ours]);
  // The English still showing, in the dev console: missingText().
  if (import.meta.env.DEV) Object.assign(window, { missingText });
  const { translatePage } = await import('./dom.ts');
  translatePage();
}

async function loadScript(script: ScriptFonts) {
  if (typeof FontFace === 'undefined') return;
  const { unicodeRange } = script;
  const load = async (family: string, url: string) => {
    try {
      document.fonts.add(await new FontFace(family, `url(${url})`, { unicodeRange }).load());
      return true;
    } catch {
      return false;
    }
  };
  const d2r = await Promise.all(script.files.map(([family, file]) => load(family, new URL(`../${script.folder}/${file}`, document.baseURI).href)));
  d2rFonts = d2r.every(Boolean);
  if (d2rFonts) return;
  if (script.pixel) {
    console.warn("D2R's Korean fonts aren't here (tools/korean-fonts.ts): Hangul falls back to Galmuri");
    await Promise.all([load(HANGUL_FONT, galmuri), load(HANGUL_FONT_MIDDLE, galmuri14)]);
  } else console.warn(`D2R's Chinese fonts aren't in ${script.folder} (tools/chinese-fonts.ts): Hanzi falls back to the system's own`);
}
