// D2R's Simplified Chinese → src/game/lang/zh.json (HOR-8561): every ko.json string D2R has a zhCN for, by the owner's
// choice of D2R's own words. D2R's string tables (data/local/lng/strings/*.json) give each string in every language at
// once, enUS, koKR and zhCN side by side, so a ko.json entry finds its zhCN by its English (and its Korean, which tells
// two meanings of one English apart). It only fills the keys zh.json lacks: an entry already there, D2R's or a person's
// fix of a match that took another meaning (Share 占比, not D2R's 共享), is never overwritten or removed. It prints how
// many it found and writes the rest's English to --missing, for the hand translation.
//   node tools/d2r-chinese.ts "<D2R's install folder>" [--missing <file>]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findInstallDir, openCascFolder } from './casc/node.ts';

/** One string of D2R's tables, in the languages this needs. */
export interface D2RString {
  table: string;
  key: string;
  enUS: string;
  koKR: string;
  zhCN: string;
  /** D2R's Traditional Chinese, Taiwan's (tools/d2r-traditional.ts, HOR-8586). */
  zhTW: string;
}

/** D2R's text as the game writes it: no colour codes (ÿc4), no font tags, spacing collapsed, no brackets round it ([勇士]). */
export function plain(text: string) {
  return text
    .replace(/ÿc./g, '')
    .replace(/\[fs\]|\[[a-z]+\d*\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\[([^\]]+)\]$/, '$1');
}

/**
 * D2 1.14's rare-name words as the game rolls them (src/game/items.ts RARE_PREFIXES, RARE_SUFFIXES), read from its
 * source: items.ts is the game's, with imports Node can't load.
 */
export function rareWordLists(itemsSource: string): { prefixes: Set<string>; suffixes: Set<string> } {
  const list = (name: string) => {
    const start = itemsSource.indexOf(`const ${name}`);
    const end = itemsSource.indexOf('];\n', start);
    return new Set([...itemsSource.slice(start, end).matchAll(/\['([^']+)', \[/g)].map((m) => m[1]));
  };
  return { prefixes: list('RARE_PREFIXES'), suffixes: list('RARE_SUFFIXES') };
}

/** ko.json's prefixes (index.ts trItem, trAs, trTitle) and the D2R table each name comes from first. */
const PREFIX_TABLES: Record<string, string[]> = {
  item: ['item-names', 'item-runes', 'item-gems'],
  unique: ['item-names'],
  affix: ['item-nameaffixes'],
  monster: ['monsters'],
  title: ['ui'],
};

/**
 * `english`'s zhCN by D2R's strings, or null: a string whose English is it and whose Korean is ko.json's wins, then the
 * prefix's own table, then the zhCN most of its strings share. Strings that disagree with no Korean to tell them apart
 * are null, for a person to choose.
 */
export function zhFor(entry: string, korean: string, byEnglish: Map<string, D2RString[]>, byKorean: Map<string, D2RString[]>): string | null {
  const m = /^([a-z]+):(.*)$/s.exec(entry);
  const prefix = m && PREFIX_TABLES[m[1]] ? m[1] : null;
  const english = plain(prefix ? m![2] : entry).toUpperCase();
  const candidates = byEnglish.get(english) ?? [];
  const pick = (list: D2RString[]) => {
    const counts = new Map<string, number>();
    for (const s of list) counts.set(s.zhCN, (counts.get(s.zhCN) ?? 0) + 1);
    const ranked = [...counts].sort((a, b) => b[1] - a[1]);
    return ranked.length === 1 || (ranked.length > 1 && ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
  };
  const sameKorean = candidates.filter((s) => plain(s.koKR) === plain(korean));
  if (sameKorean.length) return pick(sameKorean);
  if (prefix) {
    const own = candidates.filter((s) => PREFIX_TABLES[prefix].includes(s.table));
    if (own.length) return pick(own);
  }
  if (candidates.length) return pick(candidates);
  // A name (affix:, monster:...) ko.json words as D2R's Korean does, under an English D2R spells otherwise. Never a
  // plain word: a common Korean word is D2R's for something else ("Banish" 제외 is its "Exclude").
  const byKo = prefix ? (byKorean.get(plain(korean)) ?? []) : [];
  return byKo.length ? pick(byKo) : null;
}

/** Every string of D2R's tables, from its install's CASC storage. */
export function readD2RStrings(installDir: string): { strings: D2RString[]; magicFormat: string | null; magicFormatTW: string | null } {
  const casc = openCascFolder(installDir);
  const strings: D2RString[] = [];
  let magicFormat: string | null = null;
  let magicFormatTW: string | null = null;
  try {
    for (const file of casc.files()) {
      const m = /^data:data[\\/]local[\\/]lng[\\/]strings[\\/]([a-z-]+)\.json$/i.exec(file.name);
      if (!m) continue;
      const rows = JSON.parse(new TextDecoder().decode(casc.read(file.name)!).replace(/^﻿/, '')) as Record<string, string>[];
      for (const row of rows) {
        if (!row.enUS || !row.zhCN) continue;
        if (row.Key === 'MagicFormat') [magicFormat, magicFormatTW] = [row.zhCN, row.zhTW ?? null];
        strings.push({ table: m[1].toLowerCase(), key: row.Key, enUS: row.enUS, koKR: row.koKR ?? '', zhCN: plain(row.zhCN), zhTW: plain(row.zhTW ?? '') });
      }
    }
  } finally {
    casc.close();
  }
  return { strings, magicFormat, magicFormatTW };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const missingAt = args.indexOf('--missing');
  const missingFile = missingAt >= 0 ? args.splice(missingAt, 2)[1] : null;
  const install = args[0] ? findInstallDir(args[0]) : null;
  if (!install) throw new Error("Usage: node tools/d2r-chinese.ts <D2R's install folder> [--missing <file>]");

  const root = join(import.meta.dirname, '..');
  const lang = join(root, 'src', 'game', 'lang');
  const ko = JSON.parse(readFileSync(join(lang, 'ko.json'), 'utf8')) as Record<string, string>;
  const zh = JSON.parse(readFileSync(join(lang, 'zh.json'), 'utf8')) as Record<string, string>;
  const { strings, magicFormat } = readD2RStrings(install);
  const byEnglish = new Map<string, D2RString[]>();
  const byKorean = new Map<string, D2RString[]>();
  for (const s of strings) {
    const en = plain(s.enUS).toUpperCase();
    (byEnglish.get(en) ?? byEnglish.set(en, []).get(en)!).push(s);
    const k = plain(s.koKR);
    if (k) (byKorean.get(k) ?? byKorean.set(k, []).get(k)!).push(s);
  }

  /**
   * A rare-name word by its key in D2R's tables (rareprefix/raresuffix): the suffixes' keys are lowercase ("collar",
   * not the base helm "Collar"), the prefixes' capitalised ("Blood", not "blood"); the affixes' table first.
   */
  const byKey = new Map<string, D2RString[]>();
  for (const s of strings) if (s.table === 'item-nameaffixes' || s.table === 'item-names') (byKey.get(s.key) ?? byKey.set(s.key, []).get(s.key)!).push(s);
  const rareWord = (word: string, suffix: boolean) => {
    for (const key of suffix ? [word.toLowerCase(), word] : [word, word.toLowerCase()]) {
      const found = (byKey.get(key) ?? []).sort((a, b) => (a.table === 'item-nameaffixes' ? 0 : 1) - (b.table === 'item-nameaffixes' ? 0 : 1));
      if (found.length) return found[0].zhCN;
    }
    return null;
  };

  // ko.json's order, D2R's zhCN where it has one, else what zh.json already says; then zh.json's own entries.
  const out: Record<string, string> = {};
  if (magicFormat) out['format:magic'] = magicFormat;
  const missing: string[] = [];
  let found = 0;
  /**
   * A rare's name, one of D2 1.14's rare prefixes and one of its suffixes as the game rolls them ("Beast Scalpel"), which
   * ko.json lists whole: each word's zhCN, joined in D2R's zhCN RareFormat ("%0%1", no space). Any other two words
   * ("Magic Find") aren't a rare's name.
   */
  const { prefixes, suffixes } = rareWordLists(readFileSync(join(root, 'src', 'game', 'items.ts'), 'utf8'));
  const rare = (english: string, korean: string) => {
    const words = english.split(' ');
    const kos = korean.split(' ');
    if (words.length !== 2 || !prefixes.has(words[0]) || !suffixes.has(words[1])) return null;
    const parts = words.map((word, i) => rareWord(word, i === 1) ?? (kos.length === 2 ? zhFor(`affix:${word}`, kos[i], byEnglish, byKorean) : null));
    return parts.every(Boolean) ? parts.join('') : null;
  };
  /** A runeword's runes as its line shows them, 'JahIthBer': each rune's short zhCN name (r31L, 扎哈), run together. */
  const runeName = new Map(strings.filter((s) => /^r\d\dL$/.test(s.key)).map((s) => [s.enUS, s.zhCN]));
  const runes = (english: string) => {
    const m = /^'((?:[A-Z][a-z]*)+)'$/.exec(english);
    const names = m?.[1].match(/[A-Z][a-z]*/g);
    if (!names?.every((n) => runeName.has(n))) return null;
    return `'${names.map((n) => runeName.get(n)).join('')}'`;
  };
  for (const [english, korean] of Object.entries(ko)) {
    if (zh[english]) {
      out[english] = zh[english];
      continue;
    }
    // Templates are the game's own sentences: D2R has none of them.
    const d2r = /[#*{]/.test(english) ? null : (rare(english, korean) ?? zhFor(english, korean, byEnglish, byKorean) ?? runes(english));
    if (d2r) {
      out[english] = d2r;
      found++;
    } else missing.push(english);
  }
  for (const [english, chinese] of Object.entries(zh)) if (!(english in out)) out[english] = chinese;
  writeFileSync(join(lang, 'zh.json'), `${JSON.stringify(out, null, 2)}\n`);
  if (missingFile) writeFileSync(missingFile, `${JSON.stringify(missing, null, 2)}\n`);
  console.log('zh.json: %d filled from D2R, %d kept, %d still English (D2R %s, MagicFormat %s)', found, Object.keys(out).length - found, missing.length, strings.length, magicFormat);
}
