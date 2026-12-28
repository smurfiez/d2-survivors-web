// The player's own font (HOR-9234): File > Font > Load a font file… (the app menu on a Mac) takes a .ttf, .otf, .woff or
// .woff2 from the player's disk, and the game draws in it wherever it draws D2's font (src/game/playerFont.ts). The file
// is copied into the app's data folder, so the choice holds across launches, offline, and if the original moves; its
// name goes in desktop.json. The menu and its messages are in the computer's language (`menuLang`), English, Korean or
// Chinese. Display only: the replay and the server never see it. Apart from Electron, for tests.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

/** The font files the menu's dialog offers and keepFont takes. */
export const FONT_EXTENSIONS = ['ttf', 'otf', 'woff', 'woff2'];

/** The largest file kept: a CJK font with every glyph is about 20 MB; past that it's not a font anyone meant. */
export const MAX_FONT_BYTES = 40 * 1024 * 1024;

/** What desktop.json keeps of the chosen font: the name the menu shows, and the copy's file in the font folder. */
export interface KeptFont {
  name: string;
  file: string;
}

/** Why a file wasn't taken: not a font file's extension, too big, or not a font inside. */
export type RefusedWhy = 'kind' | 'size' | 'content';

/** A file keepFont won't take, and why (FONT_WORDS says it to the player). */
export class FontRefused extends Error {
  why: RefusedWhy;
  constructor(why: RefusedWhy) {
    super(`font refused: ${why}`);
    this.why = why;
  }
}

/** The languages the Font menu and its messages are in: the computer's, as Korean and Chinese players read them. */
export type MenuLang = 'en' | 'ko' | 'zh' | 'zh-TW';

/** The Font menu's language for the system's preferred languages (Electron's getPreferredSystemLanguages): its first. */
export function menuLang(languages: readonly string[]): MenuLang {
  const first = (languages[0] ?? '').toLowerCase();
  if (first.startsWith('ko')) return 'ko';
  if (/^zh-(tw|hk|mo|hant)/.test(first)) return 'zh-TW';
  if (first.startsWith('zh')) return 'zh';
  return 'en';
}

/** What the Font menu and its messages say. */
export interface FontWords {
  font: string;
  d2: string;
  load: string;
  fonts: string;
  refused: string;
  why: Record<RefusedWhy, string>;
  restart: (name: string) => string;
  saved: string;
  now: string;
  later: string;
}

export const FONT_WORDS: Record<MenuLang, FontWords> = {
  en: {
    font: 'Font',
    d2: "D2's font",
    load: 'Load a font file…',
    fonts: 'Fonts',
    refused: "That font couldn't be used.",
    why: { kind: 'Pick a .ttf, .otf, .woff or .woff2 file.', size: 'This file is too big to be a font.', content: "This file isn't a font the game can read." },
    restart: (name) => `The game restarts to show ${name}.`,
    saved: 'Your hero is saved, as when you close the game.',
    now: 'Restart now',
    later: 'Later',
  },
  ko: {
    font: '글꼴',
    d2: 'D2 글꼴',
    load: '글꼴 파일 불러오기…',
    fonts: '글꼴',
    refused: '이 글꼴은 사용할 수 없습니다.',
    why: { kind: '.ttf, .otf, .woff, .woff2 파일을 고르세요.', size: '글꼴 파일이라기엔 너무 큽니다.', content: '게임이 읽을 수 있는 글꼴 파일이 아닙니다.' },
    restart: (name) => `${name} 글꼴로 보이도록 게임을 다시 시작합니다.`,
    saved: '게임을 닫을 때처럼 영웅은 저장됩니다.',
    now: '지금 다시 시작',
    later: '나중에',
  },
  zh: {
    font: '字体',
    d2: 'D2 字体',
    load: '载入字体文件…',
    fonts: '字体',
    refused: '无法使用该字体。',
    why: { kind: '请选择 .ttf、.otf、.woff 或 .woff2 文件。', size: '该文件太大，不像是字体文件。', content: '这不是游戏能读取的字体文件。' },
    restart: (name) => `游戏将重新启动，以 ${name} 显示文字。`,
    saved: '你的英雄已保存，与关闭游戏时一样。',
    now: '立即重启',
    later: '稍后',
  },
  'zh-TW': {
    font: '字型',
    d2: 'D2 字型',
    load: '載入字型檔…',
    fonts: '字型',
    refused: '無法使用此字型。',
    why: { kind: '請選擇 .ttf、.otf、.woff 或 .woff2 檔案。', size: '此檔案太大，不像是字型檔。', content: '這不是遊戲能讀取的字型檔。' },
    restart: (name) => `遊戲將重新啟動，以 ${name} 顯示文字。`,
    saved: '你的英雄已儲存，與關閉遊戲時相同。',
    now: '立即重新啟動',
    later: '稍後',
  },
};

/**
 * Whether `head`, a file's first bytes, opens as a font file: TrueType (1.0 or Apple's `true`), OpenType's CFF (`OTTO`),
 * WOFF or WOFF2. A collection (`ttcf`) isn't: the page's FontFace reads one font.
 */
export function isFontFile(head: Uint8Array) {
  if (head.length < 4) return false;
  const tag = String.fromCharCode(head[0], head[1], head[2], head[3]);
  return (head[0] === 0 && head[1] === 1 && head[2] === 0 && head[3] === 0) || tag === 'true' || tag === 'OTTO' || tag === 'wOFF' || tag === 'wOF2';
}

/** The name the menu shows for `file`: its file name without the extension. */
export function fontName(file: string) {
  return basename(file, extname(file)) || 'Font';
}

/**
 * Copies `source` into `dir` (the app's font folder) as the one font kept there, replacing any before it, and answers
 * what desktop.json keeps. Throws FontRefused for a file that isn't a font this can draw, leaving the folder as it was.
 */
export function keepFont(source: string, dir: string): KeptFont {
  const ext = extname(source).slice(1).toLowerCase();
  if (!FONT_EXTENSIONS.includes(ext)) throw new FontRefused('kind');
  const size = statSync(source).size;
  if (size > MAX_FONT_BYTES) throw new FontRefused('size');
  if (!isFontFile(readFileSync(source).subarray(0, 4))) throw new FontRefused('content');
  mkdirSync(dir, { recursive: true });
  const file = `player.${ext}`;
  const tmp = join(dir, `${file}.part`);
  copyFileSync(source, tmp);
  for (const old of readdirSync(dir)) if (old !== `${file}.part`) rmSync(join(dir, old), { force: true });
  copyFileSync(tmp, join(dir, file));
  rmSync(tmp, { force: true });
  return { name: fontName(source), file };
}

/** The kept font's name and bytes, for the game page; null with none chosen, or its copy gone or unreadable. */
export function readKeptFont(kept: KeptFont | undefined, dir: string): { name: string; bytes: Uint8Array } | null {
  if (!kept || typeof kept.file !== 'string' || basename(kept.file) !== kept.file) return null;
  try {
    const bytes = readFileSync(join(dir, kept.file));
    return isFontFile(bytes.subarray(0, 4)) ? { name: String(kept.name || fontName(kept.file)), bytes: new Uint8Array(bytes) } : null;
  } catch {
    return null;
  }
}

/** D2's font again: the kept copy goes. */
export function forgetFont(dir: string) {
  rmSync(dir, { recursive: true, force: true });
}
