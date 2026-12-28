// Chromium's developer tools in the desktop app (HOR-9450, desktop/devTools.ts): a development build keeps them; a
// packaged app has no DevTools in any window, no menu item for them, and quits when started with a remote-debugging
// switch on the player's own data folder. main.ts is read as text for what it builds: no test here starts Electron.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { debugSwitch, devToolsAllowed, ownDataFolder } from '../desktop/devTools.ts';

const read = (...path: string[]) => readFileSync(join(import.meta.dirname, '..', ...path), 'utf8');
const main = read('desktop', 'main.ts');
const online = read('desktop', 'online.ts');

describe('devToolsAllowed', () => {
  it('in a development build alone', () => {
    expect(devToolsAllowed(false)).toBe(true);
    expect(devToolsAllowed(true)).toBe(false);
  });
});

describe('debugSwitch', () => {
  const given = (...names: string[]) => (name: string) => names.includes(name);

  it("names a packaged app's remote-debugging switch", () => {
    expect(debugSwitch(true, given('remote-debugging-port'), false)).toBe('remote-debugging-port');
    expect(debugSwitch(true, given('lang', 'remote-debugging-pipe'), false)).toBe('remote-debugging-pipe');
  });

  it('none for a packaged app without one, and none ever for a development build', () => {
    expect(debugSwitch(true, given('lang', 'use-angle'), false)).toBeNull();
    expect(debugSwitch(false, given('remote-debugging-port'), false)).toBeNull();
  });

  it("none for an app on a data folder of its own: the perf tools drive an installed app so (tools/perf/electron.ts)", () => {
    expect(debugSwitch(true, given('remote-debugging-port'), true)).toBeNull();
  });
});

describe('ownDataFolder', () => {
  const own = ['C:\\Users\\p\\AppData\\Roaming\\D2 Survivors', 'C:\\Users\\p\\AppData\\Roaming\\D2 Survivors Beta'];

  it('a fresh folder is one of its own', () => {
    expect(ownDataFolder('C:\\tmp\\perf-data', own, true)).toBe(true);
  });

  it("the app's own folders are not, whatever their case or trailing slash, and nor is no folder", () => {
    expect(ownDataFolder('c:\\users\\p\\appdata\\roaming\\d2 survivors\\', own, true)).toBe(false);
    expect(ownDataFolder(own[1], own, true)).toBe(false);
    expect(ownDataFolder(undefined, own, true)).toBe(false);
    expect(ownDataFolder('', own, true)).toBe(false);
  });

  it('case counts where the system says so', () => {
    expect(ownDataFolder('/home/p/.config/d2 survivors', ['/home/p/.config/D2 Survivors'], false)).toBe(true);
  });
});

describe("the packaged app's fuses", () => {
  it("shut Node's inspector, NODE_OPTIONS and ELECTRON_RUN_AS_NODE", () => {
    expect(JSON.parse(read('desktop', 'electron-builder.json')).electronFuses).toEqual({
      runAsNode: false,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: false,
    });
  });
});

describe("the app's windows and menu", () => {
  it('every window asks devToolsAllowed for its devTools', () => {
    const windows = [...main.matchAll(/new BrowserWindow\(/g), ...online.matchAll(/new BrowserWindow\(/g)].length;
    const set = [...main.matchAll(/devTools: devToolsAllowed\(app\.isPackaged\)/g), ...online.matchAll(/devTools: devToolsAllowed\(app\.isPackaged\)/g)].length;
    expect(windows).toBeGreaterThan(0);
    expect(set).toBe(windows);
  });

  it("the View menu's Toggle DevTools only where DevTools are allowed", () => {
    expect(main.match(/role: 'toggleDevTools'/g)).toHaveLength(1);
    expect(main).toMatch(/devToolsAllowed\(app\.isPackaged\) \? \[\{ type: 'separator' \}, \{ role: 'toggleDevTools' \}\] : \[\]/);
  });

  it('a packaged app started with a remote-debugging switch quits before its window', () => {
    const quit = main.indexOf('debugSwitch(app.isPackaged');
    expect(quit).toBeGreaterThan(-1);
    expect(quit).toBeLessThan(main.indexOf('app.whenReady()'));
  });
});
