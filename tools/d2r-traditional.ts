// D2R's Traditional Chinese → src/game/lang/zh-TW.json (HOR-8586): every zh.json entry D2R's string tables give in
// zhTW, Taiwan's, by the owner's choice of D2R's own words (HOR-8561's for zhCN). D2R's tables carry enUS, zhCN and zhTW
// side by side, so an entry D2R gave zh.json (tools/d2r-chinese.ts) finds its zhTW in the same string: by its English
// and zh.json's zhCN, a rare name by its two words' keys, a runeword's runes by their short names, and anything else by
// its zhCN where every D2R string with that zhCN reads one way in zhTW. It only fills the keys zh-TW.json lacks: the
// game's own text (templates, our lines) is translated by hand, in these words, and is never overwritten. It writes
// what's left, each English with its zhCN, to --missing, for that translation.
//   node tools/d2r-traditional.ts "<D2R's install folder>" [--missing <file>]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findInstallDir } from './casc/node.ts';
import { plain, rareWordLists, readD2RStrings, type D2RString } from './d2r-chinese.ts';

/** ko.json's and zh.json's prefixes (index.ts trItem, trAs, trTitle): the English after one is D2R's. */
const PREFIX = /^(item|unique|affix|monster|title):(.*)$/s;

/** The zhTW most of `list` shares, or null when they disagree with no majority. */
function majority(list: string[]): string | null {
  const counts = new Map<string, number>();
  for (const s of list) if (s) counts.set(s, (counts.get(s) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  return ranked.length === 1 || (ranked.length > 1 && ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
}

/**
 * `english`'s zhTW by D2R's strings, where zh.json reads `zhCN`: the strings with that English whose zhCN is zh.json's,
 * else, when every D2R string whose zhCN is zh.json's reads one way in zhTW, that one (a name zh.json found by its
 * Korean, a term our own line is). Null for the game's own text.
 */
export function twFor(entry: string, zhCN: string, byEnglish: Map<string, D2RString[]>, byChinese: Map<string, D2RString[]>): string | null {
  const m = PREFIX.exec(entry);
  const english = plain(m ? m[2] : entry).toUpperCase();
  // A zhTW with English in it where the zhCN has none (D2R's "pierces" is "Impale" in zhTW) is no translation.
  const usable = (s: D2RString) => s.zhTW !== '' && (/[A-Za-z]/.test(zhCN) || !/[A-Za-z]/.test(s.zhTW));
  const same = (byEnglish.get(english) ?? []).filter((s) => s.zhCN === zhCN && usable(s));
  if (same.length) return majority(same.map((s) => s.zhTW));
  const all = (byChinese.get(zhCN) ?? []).filter(usable);
  const tw = new Set(all.map((s) => s.zhTW));
  return tw.size === 1 ? [...tw][0] : null;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const missingAt = args.indexOf('--missing');
  const missingFile = missingAt >= 0 ? args.splice(missingAt, 2)[1] : null;
  const install = args[0] ? findInstallDir(args[0]) : null;
  if (!install) throw new Error("Usage: node tools/d2r-traditional.ts <D2R's install folder> [--missing <file>]");

  const root = join(import.meta.dirname, '..');
  const lang = join(root, 'src', 'game', 'lang');
  const zh = JSON.parse(readFileSync(join(lang, 'zh.json'), 'utf8')) as Record<string, string>;
  const twFile = join(lang, 'zh-TW.json');
  const tw = existsSync(twFile) ? (JSON.parse(readFileSync(twFile, 'utf8')) as Record<string, string>) : {};
  const { strings, magicFormatTW } = readD2RStrings(install);
  const byEnglish = new Map<string, D2RString[]>();
  const byChinese = new Map<string, D2RString[]>();
  const byKey = new Map<string, D2RString[]>();
  for (const s of strings) {
    const en = plain(s.enUS).toUpperCase();
    (byEnglish.get(en) ?? byEnglish.set(en, []).get(en)!).push(s);
    (byChinese.get(s.zhCN) ?? byChinese.set(s.zhCN, []).get(s.zhCN)!).push(s);
    if (s.table === 'item-nameaffixes' || s.table === 'item-names') (byKey.get(s.key) ?? byKey.set(s.key, []).get(s.key)!).push(s);
  }

  /** A rare-name word's string by its key (tools/d2r-chinese.ts rareWord): the suffixes' keys lowercase, the affixes' table first. */
  const rareWord = (word: string, suffix: boolean) => {
    for (const key of suffix ? [word.toLowerCase(), word] : [word, word.toLowerCase()]) {
      const found = (byKey.get(key) ?? []).sort((a, b) => (a.table === 'item-nameaffixes' ? 0 : 1) - (b.table === 'item-nameaffixes' ? 0 : 1));
      if (found.length) return found[0];
    }
    return null;
  };
  const { prefixes, suffixes } = rareWordLists(readFileSync(join(root, 'src', 'game', 'items.ts'), 'utf8'));
  /** A rare's name, its two words in D2R's zhTW RareFormat ("%0%1", as zhCN's), where zh.json's is the same two words in zhCN. */
  const rare = (english: string, zhCN: string) => {
    const words = english.split(' ');
    if (words.length !== 2 || !prefixes.has(words[0]) || !suffixes.has(words[1])) return null;
    const parts = words.map((word, i) => rareWord(word, i === 1));
    if (!parts.every((p) => p?.zhTW) || parts.map((p) => p!.zhCN).join('') !== zhCN) return null;
    return parts.map((p) => p!.zhTW).join('');
  };
  /** A runeword's runes as its line shows them, 'JahIthBer': each rune's short zhTW name (r31L), run together. */
  const runeName = new Map(strings.filter((s) => /^r\d\dL$/.test(s.key)).map((s) => [s.enUS, s.zhTW]));
  const runes = (english: string) => {
    const names = /^'((?:[A-Z][a-z]*)+)'$/.exec(english)?.[1].match(/[A-Z][a-z]*/g);
    return names?.every((n) => runeName.get(n)) ? `'${names.map((n) => runeName.get(n)).join('')}'` : null;
  };

  // zh.json's order: what zh-TW.json already says, else D2R's zhTW.
  const out: Record<string, string> = {};
  const missing: Record<string, string> = {};
  let found = 0;
  for (const [english, chinese] of Object.entries(zh)) {
    if (english === 'format:magic') {
      out[english] = tw[english] ?? magicFormatTW ?? chinese;
      continue;
    }
    if (tw[english]) {
      out[english] = tw[english];
      continue;
    }
    // Templates are the game's own sentences: D2R has none of them.
    const d2r = /[#*{]/.test(english) ? null : (rare(english, chinese) ?? runes(english) ?? twFor(english, chinese, byEnglish, byChinese));
    if (d2r) {
      out[english] = d2r;
      found++;
    } else missing[english] = chinese;
  }
  for (const [english, chinese] of Object.entries(tw)) if (!(english in out)) out[english] = chinese;
  writeFileSync(twFile, `${JSON.stringify(out, null, 1)}\n`);
  if (missingFile) writeFileSync(missingFile, `${JSON.stringify(missing, null, 2)}\n`);
  console.log('zh-TW.json: %d filled from D2R, %d kept, %d left to translate (MagicFormat %s)', found, Object.keys(out).length - found, Object.keys(missing).length, magicFormatTW);
}
