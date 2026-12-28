// HOR-9229: on Windows the desktop app's run paused on switching windows and could stay frozen till a restart. A window
// in full screen, minimized and brought back, has Electron fire only 'enter-full-screen' (native_window_views_win.cc
// HandleSizeEvent: no 'restore', no 'show'), so throttling stayed on for the rest of the session, and the page went
// hidden whenever Windows took the window for covered (HOR-306). desktop/throttling.ts follows the window's state.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { followThrottling, type ThrottledWindow } from '../desktop/throttling.ts';

type Event = Parameters<ThrottledWindow['on']>[0] | 'maximize' | 'unmaximize' | 'enter-full-screen' | 'leave-full-screen';

/** A window as Electron's BrowserWindow is to followThrottling: its state, and its events fired in Electron's order. */
function fakeWindow() {
  const listeners: Partial<Record<string, (() => void)[]>> = {};
  const state = { minimized: false, visible: true };
  const win = {
    on: (event: string, listener: () => void) => void (listeners[event] ??= []).push(listener),
    isMinimized: () => state.minimized,
    isVisible: () => state.visible,
  } as ThrottledWindow;
  const fire = (...events: Event[]) => events.forEach((e) => listeners[e]?.forEach((l) => l()));
  return { win, state, fire };
}

function followed() {
  const { win, state, fire } = fakeWindow();
  const set: boolean[] = [];
  followThrottling(win, (on) => set.push(on));
  const throttled = () => set.at(-1);
  return { state, fire, throttled };
}

test('minimized, it throttles; brought back windowed, it stops', () => {
  const { state, fire, throttled } = followed();
  state.minimized = true;
  fire('minimize');
  expect(throttled()).toBe(true);
  state.minimized = false;
  fire('restore');
  expect(throttled()).toBe(false);
});

test('brought back in full screen, which Electron says only as entering full screen, it stops throttling', () => {
  const { state, fire, throttled } = followed();
  state.minimized = true;
  fire('minimize');
  expect(throttled()).toBe(true);
  state.minimized = false;
  // Windows' SIZE_RESTORED on a full-screen window that was minimized: NotifyWindowEnterFullScreen alone.
  fire('enter-full-screen');
  expect(throttled()).toBe(false);
});

test('brought back maximized, it stops throttling', () => {
  const { state, fire, throttled } = followed();
  state.minimized = true;
  fire('minimize');
  state.minimized = false;
  // SIZE_MAXIMIZED out of minimized: NotifyWindowRestore, then NotifyWindowMaximize.
  fire('restore', 'maximize');
  expect(throttled()).toBe(false);
});

test('hidden, it throttles; shown, it stops', () => {
  const { state, fire, throttled } = followed();
  state.visible = false;
  fire('hide');
  expect(throttled()).toBe(true);
  state.visible = true;
  fire('show');
  expect(throttled()).toBe(false);
});

test('a full-screen change while minimized keeps it throttled', () => {
  const { state, fire, throttled } = followed();
  state.minimized = true;
  fire('minimize', 'leave-full-screen');
  expect(throttled()).toBe(true);
});

test('the main process follows the game window with it', () => {
  const main = readFileSync('desktop/main.ts', 'utf8');
  expect(main).toMatch(/followThrottling\(win, \(on\) => win\?\.webContents\.setBackgroundThrottling\(on\)\)/);
});
