// HOR-5036: the NEWS page lagged as it scrolled. Each frame built its rows again, every change in two weeks of builds
// (about 1,200 of them) wrapped and looked up anew. The rows are built once for the page's column and drawn from there.
import { beforeAll, describe, expect, test, vi } from 'vitest';
import type { News } from '../src/game/frontend/whatsNew.ts';

let newsScreen: typeof import('../src/game/frontend/newsScreen.ts').newsScreen;
beforeAll(async () => {
  // The menus read the page's window as they load (updates.ts's desktop bridge).
  vi.stubGlobal('window', globalThis);
  ({ newsScreen } = await import('../src/game/frontend/newsScreen.ts'));
});

const entries = Array.from({ length: 40 }, (_, i) => ({
  build: `202610${String(30 - Math.floor(i / 3)).padStart(2, '0')}.${(i % 3) + 1}`,
  lines: Array.from({ length: 25 }, (_, j) => ({ kind: j % 3 ? ('fix' as const) : ('new' as const), text: `Change ${i}-${j}` })),
}));
const news: News = { fresh: entries.slice(0, 2), older: entries.slice(2), returning: true, latest: entries[0].build, unread: false };

/** Anything not asked for is a no-op that returns itself: drawing, the backdrop, the buttons. */
const anything = (base: object = {}): any =>
  new Proxy(base, { get: (target: any, key) => (key in target ? target[key] : key === Symbol.toPrimitive ? () => 0 : anything(() => {})), apply: () => anything() });

function page() {
  let texts = 0;
  const surface = anything({
    ui: { fonts: {} },
    view: { x: 0, y: 0, width: 800, height: 600, top: 0, bottom: 600, portrait: false, scale: 1 },
    color: () => [200, 180, 120],
    // The changes' lines alone (font24): the BACK stone's label is looked up each frame, as on every menu.
    text: (_: string, style: { font: string }) => {
      if (style.font === 'font24') texts++;
      return { width: 100, height: 24 };
    },
    printFit: () => 40,
  });
  const screen = newsScreen(anything({ surface, manifest: anything({ buttons: { medium: ['a', 'b'] } }), nav: anything({ menu: () => {} }) }), news);
  return { screen, texts: () => texts, g: anything() };
}

describe('the NEWS page', () => {
  test('builds its rows once, however many frames it draws and scrolls', () => {
    const { screen, texts, g } = page();
    screen.draw(g, 0);
    const once = texts();
    expect(once).toBe(40 * 25);
    for (let t = 1; t <= 30; t++) {
      screen.wheel?.(40);
      screen.draw(g, t / 60);
    }
    expect(texts()).toBe(once);
  });
});
