// PLAY OFFLINE's screen (HOR-7547, the owner's play-test of 9 Nov: "PLAY OFFLINE > [START, SAVES] > CAMP"): between
// the main menu and the camp, in the main menu's look. START goes into the camp as PLAY did, SAVES opens SAVES, BACK
// and Esc go back to the main menu; the reminder to export the save is said in gold over its column while it's due,
// and SAVES is a stone as the others, never lit. The main menu has no SAVES and no reminder.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '../src/game/frontend/screens.ts';
import { CLOSED_FROM, CLOSING_DAY } from '../src/game/online/closing.ts';
import { KEEP_LINE } from '../src/game/keepSave.ts';

vi.mock('../src/game/audio.ts', () => ({ play: () => {}, playMusic: () => {}, audioSettings: () => ({}), setMuted: () => {}, setVolumes: () => {} }));
vi.mock('../src/game/frontend/subtitle.ts', () => ({ drawSubtitle: () => {} }));
vi.mock('../src/game/frontend/updates.ts', () => ({ updates: { ready: null, available: false, restart: () => {} } }));
vi.stubGlobal('document', { createElement: () => ({ getContext: () => null, style: {}, addEventListener: () => {} }), addEventListener: () => {}, body: { append: () => {} } });
vi.stubGlobal('requestAnimationFrame', () => 0);
vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36' });

const { menuScreen, offlineScreen } = await import('../src/game/frontend/screens.ts');

// Online play open (HOR-9749: the menu's order turns with the calendar, closing.ts).
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: CLOSING_DAY - 10 * 86_400_000 }));
afterEach(() => void vi.useRealTimers());

/** A stand-in surface: what a frame drew, as text with its colour; the stones as Button draws them. */
function context(options: { due?: boolean; online?: { here: boolean } } = {}) {
  const drawn: { text: string; color?: string }[] = [];
  const view = { portrait: false, x: 0, y: 0, width: 800, height: 600, scale: 1, top: 0, bottom: 600 };
  const text = (t: string, style: { color?: string } = {}) => (drawn.push({ text: t, color: style.color }), { text: t, width: t.length * 8, height: 16 });
  const surface = {
    view,
    ui: { fonts: {} },
    color: (name: string) => name,
    text,
    picture: () => {},
    image: () => ({ complete: false }),
    anim: () => {},
    print: (_g: unknown, t: string, _x: number, _y: number, style: { color?: string } = {}) => void drawn.push({ text: t, color: style.color }),
    printFit: (_g: unknown, t: string) => void drawn.push({ text: t }),
    target: () => {},
  };
  const nav = { heroSelect: vi.fn(), online: vi.fn(), offline: vi.fn(), options: vi.fn(), saves: vi.fn(), menu: vi.fn(), news: vi.fn() };
  const manifest = { menu: 'menu.png', logo: { x: 150, y: 30, layers: [] }, buttons: { wide: ['w', 'w2'], medium: ['m', 'm2'] }, popup: undefined };
  const c = { surface, manifest, nav, exportDue: () => !!options.due, ...(options.online && { online: options.online }) } as unknown as Context;
  const g = new Proxy({}, { get: () => () => ({ addColorStop: () => {} }) }) as unknown as CanvasRenderingContext2D;
  const frame = (screen: { draw(g: CanvasRenderingContext2D, t: number): void }) => {
    drawn.length = 0;
    screen.draw(g, 10);
    return [...drawn];
  };
  return { c, nav, frame };
}
const press = (screen: { key?: (e: KeyboardEvent, t: number) => boolean }, code: string) => screen.key!({ code, key: code, preventDefault: () => {} } as unknown as KeyboardEvent, 1);

describe("PLAY OFFLINE's screen (HOR-7547)", () => {
  test('START, SAVES and BACK in the column, in that order', () => {
    const { c, frame } = context();
    const texts = frame(offlineScreen(c)).map((d) => d.text);
    const stones = texts.filter((t) => ['START', 'SAVES', 'BACK'].includes(t));
    expect([...new Set(stones)]).toEqual(['START', 'SAVES', 'BACK']);
  });

  test('START goes into the camp, SAVES opens SAVES, BACK and Esc go back to the main menu', () => {
    for (const [downs, called] of [[1, 'heroSelect'], [2, 'saves'], [3, 'menu']] as const) {
      const { c, nav, frame } = context();
      const screen = offlineScreen(c);
      frame(screen);
      for (let i = 0; i < downs; i++) press(screen, 'ArrowDown');
      press(screen, 'Enter');
      expect(nav[called], called).toHaveBeenCalled();
    }
    const { c, nav } = context();
    press(offlineScreen(c), 'Escape');
    expect(nav.menu).toHaveBeenCalled();
  });

  test('the reminder to export in gold over the column while due; nothing while not', () => {
    const due = context({ due: true });
    const shown = due.frame(offlineScreen(due.c));
    expect(shown.filter((d) => d.text === KEEP_LINE).map((d) => d.color)).toContain('gold');
    const quiet = context({ due: false });
    expect(quiet.frame(offlineScreen(quiet.c)).map((d) => d.text)).not.toContain(KEEP_LINE);
  });

  test('SAVES is a stone as the others: never lit, even while the reminder is due', () => {
    const source = readFileSync('src/game/frontend/screens.ts', 'utf8');
    const body = source.slice(source.indexOf('export function offlineScreen('), source.indexOf('export type { OptionsPage }'));
    expect(body).toContain("stone('SAVES', nav.saves)");
    expect(body).not.toContain('.lit');
  });

  test('online play closed (HOR-9749): PLAY OFFLINE first, PLAY ONLINE under it; no online at all, PLAY alone', () => {
    const labels = (online?: { here: boolean }) => {
      const { c, frame } = context({ online });
      return frame(menuScreen(c)).map((d) => d.text).filter((t) => /^PLAY/.test(t));
    };
    expect(labels({ here: false })).toEqual(['PLAY ONLINE', 'PLAY OFFLINE', 'PLAY ON MOBILE']);
    vi.setSystemTime(CLOSED_FROM + 86_400_000);
    expect(labels({ here: false })).toEqual(['PLAY OFFLINE', 'PLAY ONLINE', 'PLAY ON MOBILE']);
    expect(labels()).toEqual(['PLAY', 'PLAY ON MOBILE']);
  });

  test('the main menu: PLAY (or PLAY OFFLINE) opens this screen; no SAVES and no reminder there, even while due', () => {
    for (const online of [undefined, { here: false }]) {
      const { c, nav, frame } = context({ due: true, online });
      const menu = menuScreen(c);
      const texts = frame(menu).map((d) => d.text);
      expect(texts).not.toContain('SAVES');
      expect(texts).not.toContain(KEEP_LINE);
      // PLAY, or PLAY OFFLINE under PLAY ONLINE (HOR-7616).
      press(menu, 'ArrowDown');
      if (online) press(menu, 'ArrowDown');
      press(menu, 'Enter');
      expect(nav.offline).toHaveBeenCalled();
      expect(nav.heroSelect).not.toHaveBeenCalled();
    }
  });
});
