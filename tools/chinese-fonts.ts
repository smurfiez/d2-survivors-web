// Diablo II: Resurrected's Chinese fonts → public/fonts-zh/ (Simplified, HOR-8561) and public/fonts-zh-tw/ (Traditional,
// HOR-8586), read from the user's own D2R install (its CASC storage, tools/casc). Simplified: AR FangXinShu, which zhCN
// sets its titles in beside D2's Exocet, and Blizzard Global, its text. Traditional: the same AR FangXinShu, and Blizzard
// Global TC, zhTW's text, in Taiwan's forms. The game draws its Hanzi in them, on the website and in the desktop app
// alike (Vite copies public/ into both). Cut to the Hanzi the game can show, as WOFF2: Simplified to GB2312's first
// level (the 3,755 most common characters) and every one in zh.json, Traditional to Big5's common level (5,401) and
// every one in zh-TW.json, both with CJK punctuation and the full-width forms. Like public/fonts-ko, the folders are
// git-ignored: the fonts come from the user's own install and never go into the repo.
//   node tools/chinese-fonts.ts "<D2R's install folder>"
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';
import { findInstallDir, openCascFolder } from './casc/node.ts';

/** D2R's Simplified fonts (data/hd/ui/fonts) and the file names the game loads them by (src/game/lang/index.ts SCRIPTS.zh). */
export const CHINESE_FONTS = {
  'arfangxinshuh7c95b5_eb_t.ttf': 'title.woff2',
  'blizzardglobal-v5_81.ttf': 'text.woff2',
} as const;

/** D2R's Traditional fonts, by the same names (SCRIPTS['zh-TW']). */
export const TRADITIONAL_FONTS = {
  'arfangxinshuh7c95b5_eb_t.ttf': 'title.woff2',
  'blizzardglobaltcunicode.ttf': 'text.woff2',
} as const;

/** Hanzi, their punctuation (、。「」) and the full-width forms (，：！（）): what the game's script fonts draw (ui.ts). */
const HANZI = /[　-〿㐀-䶿一-鿿＀-￯]/g;

/** GB2312's first level: rows 0xB0-0xD7 of EUC-CN, the 3,755 most common Hanzi (row 0xD7 stops at 0xF9). */
export function gb2312Common() {
  const gb = new TextDecoder('gb18030');
  let out = '';
  for (let row = 0xb0; row <= 0xd7; row++) {
    for (let cell = 0xa1; cell <= 0xfe; cell++) {
      if (row === 0xd7 && cell > 0xf9) break;
      out += gb.decode(new Uint8Array([row, cell]));
    }
  }
  return out;
}

/** Big5's common Hanzi (常用字): 0xA440 to 0xC67E, the 5,401 Taiwan uses most, each row's cells 0x40-0x7E and 0xA1-0xFE. */
export function big5Common() {
  const big5 = new TextDecoder('big5');
  let out = '';
  for (let row = 0xa4; row <= 0xc6; row++) {
    for (const [from, to] of [
      [0x40, 0x7e],
      [0xa1, 0xfe],
    ]) {
      for (let cell = from; cell <= to; cell++) {
        if (row === 0xc6 && cell > 0x7e) break;
        out += big5.decode(new Uint8Array([row, cell]));
      }
    }
  }
  return out;
}

/** The characters a font is cut to: `common`, the table's, CJK punctuation and the full-width forms. */
export function chineseLetters(table: Record<string, string>, common = gb2312Common()) {
  let letters = common + Object.values(table).join('');
  for (let c = 0x3000; c <= 0x303f; c++) letters += String.fromCharCode(c);
  for (let c = 0xff01; c <= 0xff5e; c++) letters += String.fromCharCode(c);
  return [...new Set(letters.match(HANZI))].join('');
}

if (import.meta.main) {
  const install = process.argv[2] ? findInstallDir(process.argv[2]) : null;
  if (!install) throw new Error("Usage: node tools/chinese-fonts.ts <D2R's install folder>");
  const root = join(import.meta.dirname, '..');
  const table = (file: string) => JSON.parse(readFileSync(join(root, 'src', 'game', 'lang', file), 'utf8')) as Record<string, string>;
  const sets = [
    { folder: 'fonts-zh', fonts: CHINESE_FONTS, letters: chineseLetters(table('zh.json'), gb2312Common()) },
    { folder: 'fonts-zh-tw', fonts: TRADITIONAL_FONTS, letters: chineseLetters(table('zh-TW.json'), big5Common()) },
  ];
  const casc = openCascFolder(install);
  try {
    for (const { folder, fonts, letters } of sets) {
      const out = join(root, 'public', folder);
      mkdirSync(out, { recursive: true });
      for (const [source, target] of Object.entries(fonts)) {
        const data = casc.read(`data:data\\hd\\ui\\fonts\\${source}`);
        if (!data) throw new Error(`${source} isn't in this install's storage: is it D2R?`);
        const font = await subsetFont(Buffer.from(data), letters, { targetFormat: 'woff2' });
        writeFileSync(join(out, target), font);
        console.log('%s/%s (%s): %d characters, %d KB', folder, target, source, letters.length, Math.round(font.length / 1024));
      }
    }
  } finally {
    casc.close();
  }
}
