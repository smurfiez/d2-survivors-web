// HOR-9234: the desktop app's File > Font > Load a font file… keeps the player's font file in the app's data folder
// (desktop/playerFont.ts), so the game draws in it across launches and offline; D2's font again forgets it.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { FONT_WORDS, FontRefused, fontName, forgetFont, isFontFile, keepFont, menuLang, readKeptFont } from '../desktop/playerFont.ts';

const TRUETYPE = Uint8Array.from([0, 1, 0, 0, 0, 12, 0, 128]);
const OPENTYPE = new TextEncoder().encode('OTTO....');
const WOFF2 = new TextEncoder().encode('wOF2....');

function folder() {
  return mkdtempSync(join(tmpdir(), 'd2s-font-'));
}

function file(dir: string, name: string, bytes: Uint8Array) {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
}

test('a font file is told by its first bytes: TrueType, OpenType, WOFF and WOFF2, but not a collection or anything else', () => {
  expect(isFontFile(TRUETYPE)).toBe(true);
  expect(isFontFile(new TextEncoder().encode('true'))).toBe(true);
  expect(isFontFile(OPENTYPE)).toBe(true);
  expect(isFontFile(new TextEncoder().encode('wOFF'))).toBe(true);
  expect(isFontFile(WOFF2)).toBe(true);
  expect(isFontFile(new TextEncoder().encode('ttcf'))).toBe(false);
  expect(isFontFile(new TextEncoder().encode('%PDF-1.7'))).toBe(false);
  expect(isFontFile(new Uint8Array([0, 1]))).toBe(false);
});

test("the menu shows the file's name without its extension", () => {
  expect(fontName('C:\\Fonts\\NanumGothic.ttf'.replace(/\\/g, '/'))).toBe('NanumGothic');
  expect(fontName('/Users/me/Downloads/Pretendard-Regular.woff2')).toBe('Pretendard-Regular');
});

test('the picked file is copied in as the one font kept, replacing the one before, and read back as the game asks', () => {
  const from = folder();
  const kept = join(folder(), 'font');
  const first = keepFont(file(from, 'Old Font.ttf', TRUETYPE), kept);
  expect(first).toEqual({ name: 'Old Font', file: 'player.ttf' });
  const second = keepFont(file(from, 'New.OTF', OPENTYPE), kept);
  expect(second).toEqual({ name: 'New', file: 'player.otf' });
  expect(readdirSync(kept)).toEqual(['player.otf']);
  const read = readKeptFont(second, kept);
  expect(read?.name).toBe('New');
  expect([...read!.bytes]).toEqual([...OPENTYPE]);
  // The copy holds when the original goes.
  writeFileSync(join(from, 'New.OTF'), 'gone');
  expect(readKeptFont(second, kept)).not.toBeNull();
});

test('a file that is not a font is refused, and the font kept before stays', () => {
  const from = folder();
  const kept = join(folder(), 'font');
  keepFont(file(from, 'Good.woff2', WOFF2), kept);
  expect(() => keepFont(file(from, 'notes.txt', OPENTYPE), kept)).toThrow(FontRefused);
  expect(() => keepFont(file(from, 'fake.ttf', new TextEncoder().encode('%PDF-1.7')), kept)).toThrow(FontRefused);
  expect(readdirSync(kept)).toEqual(['player.woff2']);
  expect(readFileSync(join(kept, 'player.woff2'))).toEqual(Buffer.from(WOFF2));
});

test('no font is read back with none chosen, its copy gone, or a name that leaves the font folder', () => {
  const kept = join(folder(), 'font');
  expect(readKeptFont(undefined, kept)).toBeNull();
  expect(readKeptFont({ name: 'Gone', file: 'player.ttf' }, kept)).toBeNull();
  const outside = folder();
  file(outside, 'evil.ttf', TRUETYPE);
  expect(readKeptFont({ name: 'Evil', file: `../${outside.split('/').pop()}/evil.ttf` }, kept)).toBeNull();
});

test("D2's font again forgets the kept copy", () => {
  const kept = join(folder(), 'font');
  const font = keepFont(file(folder(), 'A.ttf', TRUETYPE), kept);
  forgetFont(kept);
  expect(readKeptFont(font, kept)).toBeNull();
  forgetFont(kept); // twice is fine
});

test('the menu offers it beside Re-extract game files, and only the game page reads the font', () => {
  const main = readFileSync('desktop/main.ts', 'utf8');
  expect(main).toContain("{ label: 'File', submenu: [reextract, font, { type: 'separator' }, { role: 'quit' }] }");
  expect(main).toContain("reextract, font, { type: 'separator' }, { role: 'hide' }");
  expect(main).toContain('{ label: words.load, click: () => void loadFontFile() }');
  expect(main).toContain("event.senderFrame?.url.startsWith('app://game/') ? readKeptFont(settings().font, FONTS) : null");
  expect(readFileSync('desktop/preload.ts', 'utf8')).toContain("font: () => ipcRenderer.invoke('app:font')");
});

test("the Font menu speaks the computer's language: Korean, Simplified or Traditional Chinese, else English", () => {
  expect(menuLang(['ko-KR', 'en-US'])).toBe('ko');
  expect(menuLang(['zh-Hans-CN'])).toBe('zh');
  expect(menuLang(['zh-CN'])).toBe('zh');
  expect(menuLang(['zh-TW'])).toBe('zh-TW');
  expect(menuLang(['zh-Hant-HK'])).toBe('zh-TW');
  expect(menuLang(['es-ES', 'ko-KR'])).toBe('en');
  expect(menuLang([])).toBe('en');
  // Every language says every message, and names the font in its restart line.
  for (const words of Object.values(FONT_WORDS)) {
    for (const text of [words.font, words.d2, words.load, words.fonts, words.refused, words.saved, words.now, words.later, ...Object.values(words.why)]) expect(text.length).toBeGreaterThan(0);
    expect(words.restart('NanumGothic')).toContain('NanumGothic');
  }
  expect(FONT_WORDS.ko.why.kind).toContain('.woff2');
});

test('a refusal says why, for the message in the menu language', () => {
  const from = folder();
  const why = (path: string) => {
    try {
      keepFont(path, join(folder(), 'font'));
    } catch (error) {
      return error instanceof FontRefused ? error.why : 'other';
    }
    return 'kept';
  };
  expect(why(file(from, 'a.txt', TRUETYPE))).toBe('kind');
  expect(why(file(from, 'a.ttf', new TextEncoder().encode('%PDF')))).toBe('content');
  expect(why(file(from, 'b.ttf', TRUETYPE))).toBe('kept');
});
