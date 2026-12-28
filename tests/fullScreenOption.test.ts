// HOR-4486: the desktop app's VIDEO OPTIONS has a FULL SCREEN: ON / OFF line, so a player who went full screen finds
// the way back to a window without knowing F11 or the View menu. It flips the window through the preload's bridge
// (desktop/preload.ts d2app), follows F11 and the View menu as they change it, and never shows on the website.
import { describe, expect, test } from 'vitest';
import { desktopFullScreen, type FullScreenBridge } from '../src/game/frontend/fullScreenOption.ts';
import { optionRows, type OptionsPlace } from '../src/game/frontend/optionRows.ts';
import ko from '../src/game/lang/ko.json';

/** A window's full screen as the main process holds it, with the bridge's three calls. */
function fakeWindow(start: boolean) {
  let on = start;
  const listeners: ((on: boolean) => void)[] = [];
  const bridge: FullScreenBridge = {
    fullScreen: async () => on,
    setFullScreen: async (next) => {
      on = next;
      for (const listener of listeners) listener(on);
    },
    onFullScreen: (listener) => void listeners.push(listener),
  };
  /** F11 or the View menu, outside the game page. */
  const key = () => bridge.setFullScreen(!on);
  return { bridge, key, isOn: () => on };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the desktop app's FULL SCREEN line (HOR-4486)", () => {
  test('VIDEO OPTIONS has it in the desktop app, before PREVIOUS MENU, in a run too', () => {
    for (const inGame of [false, true]) {
      const where: OptionsPlace = { inGame, updates: true, files: false, fullScreen: true };
      const labels = optionRows('video', where).map((row) => row.label);
      expect(labels.at(-2)).toBe('FULL SCREEN');
      expect(optionRows('video', where).find((row) => row.label === 'FULL SCREEN')?.toggle).toBe('fullScreen');
    }
  });

  test('the website has no FULL SCREEN line', () => {
    const labels = optionRows('video', { inGame: false, updates: false, files: true }).map((row) => row.label);
    expect(labels).not.toContain('FULL SCREEN');
  });

  test('choosing it leaves full screen for a window, and choosing it again goes back', async () => {
    const window = fakeWindow(true);
    const option = desktopFullScreen(window.bridge);
    await settle();
    expect(option.available).toBe(true);
    expect(option.on).toBe(true);
    await option.toggle();
    expect(window.isOn()).toBe(false);
    expect(option.on).toBe(false);
    await option.toggle();
    expect(window.isOn()).toBe(true);
    expect(option.on).toBe(true);
  });

  test('F11 or the View menu changing it shows on the line', async () => {
    const window = fakeWindow(false);
    const option = desktopFullScreen(window.bridge);
    await settle();
    expect(option.on).toBe(false);
    await window.key();
    expect(option.on).toBe(true);
  });

  test('without the bridge (the website, an older app) it is not offered', () => {
    expect(desktopFullScreen(null).available).toBe(false);
    expect(desktopFullScreen({} as FullScreenBridge).available).toBe(false);
  });

  test('its line reads in Korean', () => {
    expect((ko as Record<string, string>)['FULL SCREEN']).toBeTruthy();
  });
});
