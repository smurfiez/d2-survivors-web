// The game's text in another language (HOR-404), translated where it's drawn rather than where it's written: the
// English the code composes goes through translate() on its way into D2's bitmap fonts (ui.ts BitmapFont) and the
// HTML (dom.ts). A string is found by its English, whatever its case and spacing:
//   - exactly, in the language's table (ko.json, zh.json);
//   - as a template, its numbers standing in for `#`: "6 blades thrown..." is "# blades thrown...", whose Korean
//     puts {0}, {1}... where the numbers go; or, for the code's template strings, any words standing in for `*`
//     ("* approaches", whose words are translated in turn: "Corpsefire approaches" → "불타는 시체 접근");
//   - or by D2's own ways of joining words: an item stat's value before its words ("+15 to Mana" → "+15 마나") or
//     after them, a label and its value ("MUTE: ON"), a list's parts (" · ").
// Anything not found stays English.

/** A string's key: its words in capitals, spacing collapsed. */
export function langKey(text: string) {
  return text.replace(/\s+/g, ' ').trim().toUpperCase();
}

/**
 * A number in running text: digits with their separators, not glued to a word ("D2", "x2" aren't), and with the short
 * form's unit if it has one (numberText.ts, HOR-9160): "12.64B" is one number, so "Damage: 12.64B" reads as "Damage: #".
 */
const NUMBER = /(?<![\p{L}\d.,])\d+(?:[.,]\d+)*(?:[kMBT](?!\p{L}))?/gu;

/** `text` with its numbers as `#`, and the numbers. */
export function templateOf(text: string) {
  const numbers: string[] = [];
  const template = text.replace(NUMBER, (n) => {
    numbers.push(n);
    return '#';
  });
  return { template, numbers };
}

/** A value an item stat leads or ends with: +15, -3, 25%, +(10-20)%, 3-7, 1.5. */
const VALUE = String.raw`[+-]?(?:\(\d[\d,.]*\s*[-–]\s*\d[\d,.]*\)|\d[\d,.]*(?:\s*[-–]\s*\d[\d,.]*)?)%?`;
const LEADING_VALUE = new RegExp(`^(${VALUE})\\s+(.+)$`, 'u');
const TRAILING_VALUE = new RegExp(`^(.+?)\\s+(${VALUE})$`, 'u');
/** The scripts a translation is written in: a line in one of them is already translated (Hangul, Hanzi). */
const OWN_SCRIPT = /[가-힣ㄱ-ㆎ一-鿿]/;
/** D2R's koKR MagicFormat (ui.json): the suffix, the prefix, the base. A table's "format:magic" gives its own. */
const MAGIC_FORMAT = '%2 %0 %1';
const LETTERS = /[A-Za-z]/;
/** A `*` template needs this many letters of its own, or it would match anything ("* · *"). */
const WILD_LETTERS = 3;

interface Wild {
  pattern: RegExp;
  /** Its longest piece of fixed text, in capitals: a quick test before the pattern. */
  clue: string;
  /** How much fixed text it has: the more, the more specific, and the sooner it's tried. */
  fixed: number;
  /** Whether it's a list itself; one that isn't never takes a list's parts into a slot ("Act *" and "Act I · Blood Moor"). */
  list: boolean;
  translated: string;
}

/**
 * A `*` template's pattern: its fixed text as is (spacing and case aside), each `*` some text or none (a slot can be
 * empty, and of two side by side, `${act}${difficulty}`, the first takes nothing and the second both, read as one).
 */
function wildOf(key: string, translated: string, slot = '(.*?)'): Wild | null {
  const pieces = key.split('*');
  if ((pieces.join('').match(/[A-Z]/g)?.length ?? 0) < WILD_LETTERS) return null;
  const escape = (p: string) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const pattern = new RegExp(`^${pieces.map(escape).join(slot)}$`, 'iu');
  const clue = pieces.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');
  return { pattern, clue, fixed: pieces.join('').replace(/\s/g, '').length, list: key.includes(' · '), translated };
}

export class Translator {
  private exact = new Map<string, string>();
  private templates = new Map<string, string>();
  /** The `*` templates, those with the most fixed text first. */
  private wilds: Wild[] = [];
  private cache = new Map<string, string>();
  /** English that found no translation, for the dev console (missingText()). */
  readonly missing = new Set<string>();

  /**
   * `tables` from the least to the most trusted: a later table's string wins. An entry whose English has a `#` or a
   * `*` is a template.
   */
  constructor(tables: Record<string, string>[]) {
    for (const table of tables) {
      for (const [english, translated] of Object.entries(table)) {
        if (!translated) continue;
        const key = langKey(english);
        if (key.includes('*')) {
          const wild = wildOf(key, translated);
          if (wild) this.wilds.push(wild);
        } else if (key.includes('#')) {
          this.templates.set(key, translated);
          // And as words led by their number ("1 bolt at the nearest monsters"), for the code's plurals.
          const counted = wildOf(key.replace(/#/g, '*'), translated, '([+-]?\\d.*?)');
          if (counted) this.wilds.push(counted);
        } else this.exact.set(key, translated);
      }
    }
    // The most specific first ("Level * to *" before "Level *"), then a later table's among equals.
    this.wilds.reverse().sort((a, b) => b.fixed - a.fixed);
  }

  /** How many strings it knows. */
  get size() {
    return this.exact.size + this.templates.size + this.wilds.length;
  }

  /**
   * `text` as a name of `context`'s first: ko.json's "item:Maul" for the base, before "Maul", the Druid's skill
   * (HOR-882). An English string with two meanings has one key, so the rarer meaning keeps its own under a prefix.
   */
  translateAs(context: string, text: string): string {
    return this.exact.get(langKey(`${context}:${text.trim()}`)) ?? this.translate(text);
  }

  /**
   * A magic item's name on `base` (HOR-1069): "Sturdy Kite Shield of Guarding" from its prefix, base and suffix, in
   * D2R's MagicFormat (ui.json) for the language, the table's "format:magic" (%0 the prefix, %1 the base, %2 the
   * suffix): koKR's "%2 %0 %1", the suffix first, the possessive it reads as, then the prefix on the base: "방어의
   * 공고한 카이트 쉴드". The affixes by the table's "affix:" entries (D2R's item-nameaffixes), the base by its "item:"
   * one. A name not built on `base` is translated whole.
   */
  translateMagic(name: string, base: string): string {
    let at = -1;
    for (let i = name.indexOf(base); i >= 0; i = name.indexOf(base, i + 1)) {
      const rest = name.slice(i + base.length);
      if ((i === 0 || name[i - 1] === ' ') && (rest === '' || rest.startsWith(' '))) {
        at = i;
        break;
      }
    }
    if (at < 0) return this.translate(name);
    const prefix = name.slice(0, at).trim();
    const suffix = name.slice(at + base.length).trim();
    const affix = (part: string) => (part ? this.translateAs('affix', part) : '');
    const parts = [affix(prefix), this.translateAs('item', base), affix(suffix)];
    const format = this.exact.get('FORMAT:MAGIC') ?? MAGIC_FORMAT;
    return format
      .replace(/%(\d)/g, (_, i: string) => parts[Number(i)] ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  translate(text: string): string {
    if (!text || !LETTERS.test(text)) return text;
    const kept = this.cache.get(text);
    if (kept !== undefined) return kept;
    const found = this.find(text, 0);
    const result = found ?? text;
    if (found === null && !OWN_SCRIPT.test(text)) this.missing.add(text);
    if (this.cache.size > 20000) this.cache.clear();
    this.cache.set(text, result);
    return result;
  }

  /** `text`'s translation, its outer spacing kept, or null. */
  private find(text: string, depth: number): string | null {
    const inner = text.trim();
    if (!inner || !LETTERS.test(inner)) return null;
    const found = this.lookup(inner, depth);
    if (found === null) return null;
    // A translation of a one-line string stays on one line (D2's tables keep some multi-line English in one line).
    const lines = text.includes('\n') ? found : found.replace(/\s*\n\s*/g, ' ');
    return text.slice(0, text.indexOf(inner)) + lines + text.slice(text.indexOf(inner) + inner.length);
  }

  private lookup(text: string, depth: number): string | null {
    const key = langKey(text);
    const exact = this.exact.get(key);
    if (exact !== undefined) return exact;

    const { template, numbers } = templateOf(text);
    if (numbers.length) {
      const shape = this.templates.get(langKey(template));
      if (shape !== undefined) return shape.replace(/\{(\d+)\}/g, (all, i: string) => numbers[Number(i)] ?? all);
    }
    if (depth > 3) return null;
    const part = (s: string) => this.find(s, depth + 1);

    // A template whose every worded slot translates wins; one that leaves a slot's words English ("* Damage" over
    // "+237% Enhanced Damage") waits until D2's ways of joining words have had their turn.
    let partly: string | null = null;
    for (const wild of this.wilds) {
      if (!key.includes(wild.clue)) continue;
      const match = wild.pattern.exec(text);
      if (!match || (!wild.list && match.slice(1).some((slot) => slot.includes(' · ')))) continue;
      let whole = true;
      const translated = wild.translated.replace(/\{(\d+)\}/g, (all: string, i: string) => {
        const slot = match[Number(i) + 1];
        if (slot === undefined) return all;
        const words = part(slot);
        if (words === null && LETTERS.test(slot)) whole = false;
        return words ?? slot;
      });
      if (whole) return translated;
      partly ??= translated;
    }

    // Lines on their own ("Cold\nSpells", D2's skill tab).
    if (text.includes('\n')) {
      const lines = text.split('\n');
      const translated = lines.map((line) => part(line));
      if (translated.some((t) => t !== null)) return lines.map((line, i) => translated[i] ?? line).join('\n');
    }
    // Words with a comma or full stop after them, a list's part ("Vitality,").
    const ending = /^(.*[A-Za-z)])([,.;:!?]+)$/s.exec(text);
    if (ending) {
      const words = part(ending[1]);
      if (words !== null) return words + ending[2];
    }
    // A list: "Click to pick up · Right-click to equip".
    for (const separator of [' · ', ' / ', ' - ']) {
      if (!text.includes(separator)) continue;
      const parts = text.split(separator);
      const translated = parts.map((p) => part(p));
      if (translated.some((t) => t !== null)) return parts.map((p, i) => translated[i] ?? p).join(separator);
    }
    // A label and its value: "MUTE: ON", "Duration: 4 seconds".
    const colon = text.indexOf(': ');
    if (colon > 0) {
      const label = part(text.slice(0, colon + 1)) ?? part(text.slice(0, colon));
      if (label !== null) {
        const rest = text.slice(colon + 2);
        const value = part(rest) ?? rest;
        // The label's own colon goes, Chinese's full-width one too: "需要等级：" printed two.
        return `${label.replace(/[:：]?\s*$/, ':')} ${value}`;
      }
    }
    // D2's "to" before a stat or skill ("+2 to Hydra"): its Korean says the stat alone.
    const to = /^to (.+)$/i.exec(text);
    if (to) {
      const words = part(to[1]);
      if (words !== null) return words;
    }
    // An item stat, its value first (D2's "+%d %s", which its Korean keeps: "+15 마나") or last ("Fire Resist +30%").
    const leading = LEADING_VALUE.exec(text);
    if (leading) {
      const words = part(leading[2]);
      if (words !== null) return `${leading[1]} ${words}`;
    }
    const trailing = TRAILING_VALUE.exec(text);
    if (trailing) {
      const words = part(trailing[1]);
      if (words !== null) return `${words} ${trailing[2]}`;
    }
    return partly;
  }
}
