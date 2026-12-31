// Whether an English line reads in Korean (HOR-404) or Chinese (HOR-8561): what tests/koreanCoverage.test.ts and
// tests/chineseCoverage.test.ts hold every player-visible line to, and tools/changelog.ts each patch note to before it
// folds them into a release (HOR-512).
import type { Translator } from './translate.ts';

/** Latin words a Korean line keeps: keys, names and marks that stay as they are. */
export const KEPT =
  /^(ESC|SHIFT|CTRL|ALT|ENTER|TAB|WASD|D2|SURVIVORS|VAMPIRE|BLIZZARD|ENTERTAINMENT|INC|DIABLO|II|III|IV|LORD|DESTRUCTION|MAC|MACOS|WINDOWS|LINUX|APPIMAGE|WINE|PROTON|DELETE|LUTRIS|BOTTLES|SMARTSCREEN|BRAVE|BETA|PAYPAL|LOD|OK|FPS|GPU|CPU|MS|SMURF|HYUNMIN|YI|X|R|B|T|C|I|M|S|V|K|GITHUB)$/i;

/** And the few more a Chinese line keeps as they're written in Chinese, the stores' and sites' names. */
export const KEPT_CHINESE = /^(STEAM|DISCORD|GITHUB|KO|FI)$/i;

/** What `english` reads as in Korean when English is left in it (file names, handles and versions aside); null when it reads. */
export function untranslated(translator: Translator, english: string) {
  return leftEnglish(translator, english, /[가-힣]/, /\S*[\d.@_]\S*/g, (word) => KEPT.test(word));
}

/**
 * What `english` reads as in Chinese when English is left in it; null when it reads (HOR-8561). Chinese runs on
 * without spaces, so only Latin runs joined by a dot, @ or _ (ko.json, a@b, v1.14) or with a digit are set aside as
 * file names, handles and versions; a word before a full stop still counts.
 */
export function untranslatedChinese(translator: Translator, english: string) {
  return leftEnglish(translator, english, /[一-鿿]/, /[\w-]+(?:[.@_][\w-]+)+|\w*\d\w*/g, (word) => KEPT.test(word) || KEPT_CHINESE.test(word));
}

function leftEnglish(translator: Translator, english: string, script: RegExp, names: RegExp, kept: (word: string) => boolean) {
  const translated = translator.translate(english);
  const left = (translated.replace(names, ' ').match(/[A-Za-z]{2,}/g) ?? []).filter((word) => !kept(word));
  return script.test(translated) && left.length === 0 ? null : translated;
}
