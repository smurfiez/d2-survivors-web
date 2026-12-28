// HOR-7156: Options' CONTROLLER ON/OFF. Off, the game reads no pad at all: a pad used for another program never steers,
// presses, takes pad mode or rumbles here. On by default, and in a setting kept from before the line existed.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

/** The headless page (env.ts), with what pad mode's relabelling of the page's hints walks (padPrompts.ts relabelPage). */
function page() {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  vi.stubGlobal('Node', { TEXT_NODE: 3 });
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  Object.assign(document, { createTreeWalker: () => ({ nextNode: () => null }) });
}

describe('CONTROLLER ON/OFF', () => {
  test('is ON by default, and in a setting kept before it existed', async () => {
    localStorage.setItem('d2s:pad', JSON.stringify({ deadZone: 0.3, rumble: false }));
    const pad = await import('../src/game/gamepad.ts');
    expect(pad.padSettings().enabled).toBe(true);
    expect(pad.padSettings().deadZone).toBe(0.3);
    expect(pad.padSettings().rumble).toBe(false);
  });

  test('OFF is kept, and RESET TO DEFAULTS turns it ON again', async () => {
    const pad = await import('../src/game/gamepad.ts');
    pad.setPadEnabled(false);
    expect(JSON.parse(localStorage.getItem('d2s:pad')!).enabled).toBe(false);
    vi.resetModules();
    const again = await import('../src/game/gamepad.ts');
    expect(again.padSettings().enabled).toBe(false);
    again.resetPadSettings();
    expect(again.padSettings().enabled).toBe(true);
  });

  test('OFF, a pad pushed and pressed steers nothing, presses nothing and never takes pad mode', async () => {
    page();
    const { PadControl } = await import('../src/game/padControl.ts');
    const { BUTTON, setPadEnabled } = await import('../src/game/gamepad.ts');
    const { inputMode } = await import('../src/game/padPrompts.ts');
    const interact = vi.fn();
    const input = { pad: { x: 0, y: 0 }, padItems: false } as any;
    const control = new PadControl({ input, playing: () => true, interact, pickSkill: () => {}, rest: () => {} });
    const fake = control.fake;
    fake.connected = true;
    setPadEnabled(false);
    fake.x = 1;
    fake.tap(BUTTON.south);
    for (let i = 0; i < 3; i++) control.poll(1000 + i * 16);
    expect(inputMode()).toBe('keys');
    expect(input.pad).toEqual({ x: 0, y: 0 });
    expect(interact).not.toHaveBeenCalled();
    // ON again, the same pad takes over.
    setPadEnabled(true);
    control.poll(2000);
    expect(inputMode()).toBe('pad');
    expect(input.pad.x).toBeGreaterThan(0);
  });

  test('turned OFF with the pad in use, the keys and the mouse take over at once', async () => {
    page();
    const { PadControl } = await import('../src/game/padControl.ts');
    const { setPadEnabled } = await import('../src/game/gamepad.ts');
    const { inputMode } = await import('../src/game/padPrompts.ts');
    const input = { pad: { x: 0, y: 0 }, padItems: false } as any;
    const control = new PadControl({ input, playing: () => true, interact: () => {}, pickSkill: () => {}, rest: () => {} });
    control.fake.connected = true;
    control.fake.x = 1;
    control.poll(1000);
    expect(inputMode()).toBe('pad');
    expect(document.body.classList.contains('pad-mode')).toBe(true);
    setPadEnabled(false);
    control.poll(1016);
    expect(inputMode()).toBe('keys');
    // And the mouse pointer with them (style.css body.pad-mode, HOR-6732).
    expect(document.body.classList.contains('pad-mode')).toBe(false);
    expect(input.pad).toEqual({ x: 0, y: 0 });
  });
});
