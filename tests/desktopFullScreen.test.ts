// HOR-2294: the desktop app opened windowed after every update or restart, however the player left it. Now its full
// screen is written as it changes (desktop/fullScreen.ts) and the next launch opens the window that way.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { rememberFullScreen, startsFullScreen, type FullScreenWindow } from '../desktop/fullScreen.ts';

function fakeWindow() {
  const listeners: Record<string, () => void> = {};
  const win: FullScreenWindow = { on: (event, listener) => (listeners[event] = listener) };
  return { win, fire: (event: 'enter-full-screen' | 'leave-full-screen') => listeners[event]() };
}

test('opens in full screen only when it was left so', () => {
  expect(startsFullScreen({})).toBe(false);
  expect(startsFullScreen({ fullScreen: false })).toBe(false);
  expect(startsFullScreen({ fullScreen: true })).toBe(true);
});

test('entering and leaving full screen are written down, but not a leave while the app quits', () => {
  const saved: boolean[] = [];
  let quitting = false;
  const { win, fire } = fakeWindow();
  rememberFullScreen(win, (on) => saved.push(on), () => quitting);
  fire('enter-full-screen');
  fire('leave-full-screen');
  fire('enter-full-screen');
  quitting = true;
  fire('leave-full-screen');
  expect(saved).toEqual([true, false, true]);
});

test('the main process opens the window as saved and follows it', () => {
  const main = readFileSync('desktop/main.ts', 'utf8');
  expect(main).toMatch(/fullscreen: startsFullScreen\(settings\(\)\)/);
  expect(main).toMatch(/rememberFullScreen\(win, \(fullScreen\) => saveSettings\(\{ fullScreen \}\), \(\) => quitting \|\| closing\)/);
  // A Mac's window closed in full screen leaves it before before-quit: the close counts as quitting.
  expect(main).toContain("win.on('close', () => void (closing = true));");
});
