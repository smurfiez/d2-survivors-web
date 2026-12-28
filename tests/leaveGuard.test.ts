// HOR-1251: on the website nothing asked before the page left a run. Back by keyboard or trackpad, Ctrl+W and F5 left it
// in one stroke, and CONTINUE starts the act over. While a run is up the browser now asks first; never in the desktop
// app (it would keep the window from closing) nor under a tool, and never for the game's own reloads.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { guardLeaving, leaveOnPurpose, resetLeaveGuard } from '../src/game/leaveGuard.ts';

/** A page about to unload: whether its beforeunload asked. */
function leave(target: EventTarget) {
  const event = new Event('beforeunload', { cancelable: true }) as Event & { returnValue: unknown };
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

const WEBSITE = { desktop: false, automated: false };

beforeEach(() => resetLeaveGuard());

describe('asking before the page leaves a run (HOR-1251)', () => {
  test('on the website, while a run is up, and not once it is over', () => {
    const page = new EventTarget();
    let runUp = true;
    expect(guardLeaving(page, () => runUp, WEBSITE)).not.toBeNull();
    expect(leave(page)).toBe(true);
    runUp = false;
    expect(leave(page)).toBe(false);
  });

  test('never in the desktop app, nor in a browser a tool drives', () => {
    for (const where of [{ desktop: true, automated: false }, { desktop: false, automated: true }]) {
      const page = new EventTarget();
      expect(guardLeaving(page, () => true, where)).toBeNull();
      expect(leave(page)).toBe(false);
    }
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
      ['src/game/frontend/index.ts', "leaveOnPurpose(() => location.assign(new URL('setup.html', document.baseURI)))"],
      ['src/game/frontend/screens.ts', "leaveOnPurpose(() => location.assign(new URL('setup.html', document.baseURI)))"],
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

  test('the game guards a run up, not its death or win screen, and tells the desktop app and tools apart', () => {
    expect(source('src/game/Game.ts')).toContain(
      "guardLeaving(window, () => this.inRun && this.state !== 'dead', { desktop: location.protocol === 'app:', automated: navigator.webdriver === true });",
    );
  });
});
