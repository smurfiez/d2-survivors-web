// HOR-1251: on desktop browsers nothing asked before the page left a run. Back by keyboard or trackpad, Ctrl+W and F5
// left it in one stroke, and CONTINUE starts the act over. While a run is up a desktop browser now asks first; never
// in the desktop app shells (it would keep the window from closing), on mobile/handheld browsers or the Android APK
// shell, under a tool, or for the game's own reloads.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { guardLeaving, leaveGuardEnv, leaveOnPurpose, resetLeaveGuard } from '../src/game/leaveGuard.ts';

/** A page about to unload: whether its beforeunload asked. */
function leave(target: EventTarget) {
  const event = new Event('beforeunload', { cancelable: true }) as Event & { returnValue: unknown };
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

const WEBSITE = { desktop: false, automated: false, mobile: false };
const mm = (coarse: boolean, fine = !coarse) => (q: string) => ({
  matches: q.includes('coarse') ? coarse : q.includes('fine') ? fine : false,
});

beforeEach(() => resetLeaveGuard());

describe('asking before the page leaves a run (HOR-1251)', () => {
  test('on a desktop browser, while a run is up, and not once it is over', () => {
    const page = new EventTarget();
    let runUp = true;
    expect(guardLeaving(page, () => runUp, WEBSITE)).not.toBeNull();
    expect(leave(page)).toBe(true);
    runUp = false;
    expect(leave(page)).toBe(false);
  });

  test('never in the desktop app, on mobile/handheld browsers, nor in a browser a tool drives', () => {
    for (const where of [
      { desktop: true, automated: false, mobile: false },
      { desktop: false, automated: true, mobile: false },
      { desktop: false, automated: false, mobile: true },
    ]) {
      const page = new EventTarget();
      expect(guardLeaving(page, () => true, where)).toBeNull();
      expect(leave(page)).toBe(false);
    }
  });

  test('classifies desktop browsers vs desktop app shells, mobile/touch browsers, Android APK and automation', () => {
    const desktopMac = {
      location: { protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/141.0.0.0 Safari/537.36', webdriver: false },
      matchMedia: mm(false, true),
    };
    expect(leaveGuardEnv(desktopMac)).toEqual({ desktop: false, automated: false, mobile: false });
    const desktopPage = new EventTarget();
    expect(guardLeaving(desktopPage, () => true, leaveGuardEnv(desktopMac))).not.toBeNull();
    expect(leave(desktopPage)).toBe(true);

    // Windows touchscreen laptops can report a coarse-only pointer; they stay desktop web.
    const windowsTouch = {
      location: { protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0.0.0', platform: 'Win32', webdriver: false },
      matchMedia: mm(true, false),
    };
    expect(leaveGuardEnv(windowsTouch)).toEqual({ desktop: false, automated: false, mobile: false });

    const mobileBrowsers = [
      {
        location: { protocol: 'https:' },
        navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 Chrome/141.0.0.0 Mobile Safari/537.36' },
      },
      {
        location: { protocol: 'https:' },
        navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) Mobile/15E148 Safari/604.1' },
      },
      // Android/tablet browser with "Desktop site" requested (coarse-only pointer, non-Windows).
      {
        location: { protocol: 'https:' },
        navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/141.0.0.0 Safari/537.36' },
        matchMedia: mm(true, false),
      },
    ];
    for (const scope of mobileBrowsers) {
      const env = leaveGuardEnv(scope);
      expect(env.mobile).toBe(true);
      const page = new EventTarget();
      expect(guardLeaving(page, () => true, env)).toBeNull();
      expect(leave(page)).toBe(false);
    }

    const androidShells = [
      { location: { protocol: 'https:' }, __d2sAndroid: { setRunActive() {} }, navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' } },
      { location: { protocol: 'https:' }, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) D2SurvivorsAndroid/1.0.2' } },
    ];
    for (const scope of androidShells) {
      const env = leaveGuardEnv(scope);
      expect(env.mobile).toBe(true);
      const page = new EventTarget();
      expect(guardLeaving(page, () => true, env)).toBeNull();
      expect(leave(page)).toBe(false);
    }

    const desktopShells = [
      { location: { protocol: 'app:' }, navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' } },
      { location: { protocol: 'https:' }, __d2sElectrobunShell: true, navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' } },
      { location: { protocol: 'https:' }, __d2sElectrobunSignIn: () => {}, navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } },
      { location: { protocol: 'https:' }, __d2sElectrobunReplay: {}, navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } },
    ];
    for (const scope of desktopShells) {
      const env = leaveGuardEnv(scope);
      expect(env.desktop).toBe(true);
      const page = new EventTarget();
      expect(guardLeaving(page, () => true, env)).toBeNull();
      expect(leave(page)).toBe(false);
    }

    const automated = {
      location: { protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', webdriver: true },
    };
    expect(leaveGuardEnv(automated)).toEqual({ desktop: false, automated: true, mobile: false });
    const automatedPage = new EventTarget();
    expect(guardLeaving(automatedPage, () => true, leaveGuardEnv(automated))).toBeNull();
    expect(leave(automatedPage)).toBe(false);
  });

  test("the game's own way off the page never asks", () => {
    const page = new EventTarget();
    guardLeaving(page, () => true, WEBSITE);
    let went = false;
    leaveOnPurpose(() => (went = true));
    expect(went).toBe(true);
    expect(leave(page)).toBe(false);
  });

  const source = (path: string) => readFileSync(path, 'utf8');

  test("the game's own reloads and its way to the setup go through leaveOnPurpose", () => {
    const own: [string, string][] = [
      ['src/game/display.ts', 'leaveOnPurpose(() => location.reload());'],
      ['src/game/lang/index.ts', 'leaveOnPurpose(() => location.reload());'],
      ['src/game/Game.ts', 'leaveOnPurpose(() => location.reload());'],
      ['src/game/oneTab.ts', 'leaveOnPurpose(() => location.reload())'],
      ['src/game/frontend/index.ts', "leaveOnPurpose(() => location.assign(new URL('/setup', location.origin)))"],
      ['src/game/frontend/screens.ts', "leaveOnPurpose(() => location.assign(new URL('/setup', location.origin)))"],
    ];
    for (const [file, call] of own) expect(source(file), file).toContain(call);
    // No other way off the game's page once it plays (the own-files gate and setup come before it, or are pages of
    // their own).
    for (const file of ['src/game/display.ts', 'src/game/lang/index.ts', 'src/game/Game.ts', 'src/game/oneTab.ts', 'src/game/frontend/index.ts', 'src/game/frontend/screens.ts']) {
      const bare = source(file)
        .split('\n')
        .filter((line) => /location\.(reload|assign|replace)\(|location\.href =/.test(line) && !line.includes('leaveOnPurpose('));
      expect(bare, file).toEqual([]);
    }
  });

  test('the game guards a run up, not its death or win screen, and classifies desktop, mobile, shells and tools', () => {
    expect(source('src/game/Game.ts')).toContain(
      "guardLeaving(window, () => this.inRun && this.state !== 'dead', leaveGuardEnv(window));",
    );
  });
});
