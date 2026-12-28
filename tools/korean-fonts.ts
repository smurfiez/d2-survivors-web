// Diablo II: Resurrected's Korean fonts → public/fonts-ko/ (HOR-404): kodia, its Exocet for titles and buttons, and
// Iris L, its text. The game draws its Hangul in them, on the website and in the desktop app alike (Vite copies
// public/ into both). Cut to the Hangul the game can show, as WOFF2: KS X 1001's 2,350 syllables, which hold nearly
// all of everyday Korean, and every one in ko.json. Like public/d2, the folder is git-ignored: the fonts come from the
// user's own D2R install and never go into the repo.
//   node tools/korean-fonts.ts "<D2R's data/hd/ui/fonts, as CascView extracts it>"
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const [fontsDir] = process.argv.slice(2);
if (!fontsDir) throw new Error("Usage: node tools/korean-fonts.ts <D2R's data/hd/ui/fonts folder>");

const root = join(import.meta.dirname, '..');
/** The fonts and the file names the game loads them by (src/game/lang/index.ts KOREAN_FONTS). */
const FONTS = { 'kodia.ttf': 'kodia.woff2', 'irisl.ttf': 'irisl.woff2' };

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/g;
const common = new TextDecoder('euc-kr');
let text = '';
// KS X 1001's syllables are EUC-KR's rows 0xB0-0xC8.
for (let row = 0xb0; row <= 0xc8; row++) for (let cell = 0xa1; cell <= 0xfe; cell++) text += common.decode(new Uint8Array([row, cell]));
text += Object.values(JSON.parse(readFileSync(join(root, 'src', 'game', 'lang', 'ko.json'), 'utf8'))).join('');
const letters = [...new Set(text.match(HANGUL))].join('');

const out = join(root, 'public', 'fonts-ko');
mkdirSync(out, { recursive: true });
for (const [source, target] of Object.entries(FONTS)) {
  const font = await subsetFont(readFileSync(join(fontsDir, source)), letters, { targetFormat: 'woff2' });
  writeFileSync(join(out, target), font);
  console.log('%s: %d Hangul, %d KB', target, letters.length, Math.round(font.length / 1024));
}
