// HOR-3727: Options' red hint, while WebGL draws on the CPU, said "Update its driver", and players with a graphics card
// read it as the game saying they had none. In a browser the usual cause is its hardware acceleration turned off, so
// the hint says where Chrome's and Edge's switch is; the desktop app, with no such switch, keeps the driver.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Translator } from '../src/game/lang/translate.ts';
import { inElectrobun } from '../src/game/ownFiles/moved.ts';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';

const screens = readFileSync('src/game/frontend/screens.ts', 'utf8');
const [, app, web] = screens.match(/export const SOFTWARE_HINT = IN_APP \|\| IN_ELECTROBUN\s*\? '([^']+)'\s*: "([^"]+)";/) ?? [];
const info: FontInfo | undefined = existsSync('public/d2/ui.json') ? JSON.parse(readFileSync('public/d2/ui.json', 'utf8')).fonts?.font16 : undefined;

test("the browser's hint says to turn on graphics acceleration in Chrome's or Edge's settings, the app's to update the driver", () => {
  expect(web).toMatch(/graphics acceleration/);
  expect(web).toMatch(/Chrome or Edge/);
  expect(web).toMatch(/Settings, System/);
  expect(app).toMatch(/Update its driver/);
  const ko = new Translator([JSON.parse(readFileSync('src/game/lang/ko.json', 'utf8'))]);
  expect(ko.translate(web)).toMatch(/그래픽 가속/);
});

test('the Electrobun shell is told apart from a browser by its marker or its older bridges', () => {
  expect(inElectrobun({ __d2sElectrobunShell: true })).toBe(true);
  expect(inElectrobun({ __d2sElectrobunSignIn: () => {} })).toBe(true);
  expect(inElectrobun({ __d2sElectrobunReplay: { run: () => {} } })).toBe(true);
  expect(inElectrobun({})).toBe(false);
  // The Android shell and browsers keep a page alive too; that alone is not the desktop shell.
  expect(inElectrobun({ __d2sKeepAlive: true } as never)).toBe(false);
});

test.skipIf(!info)('it stands in two lines of font16 in the frame, the links under it still in it', () => {
  const font = new BitmapFont(info!, {} as ImageData);
  const lines = font.balance(web, 800 - 60).length;
  expect(lines).toBe(2);
  // Options draws the hint at 536 and the links 6 under it, in the 600-pixel frame; their line is 16 high.
  const height = (lines - 1) * font.lineHeight + info!.height;
  expect(536 + height + 6 + 16).toBeLessThanOrEqual(600);
  expect(screens).toMatch(/drawCopy\(g, HINT_Y \+ Math\.max\(26, hint\.height \+ 6\)\)/);
});
