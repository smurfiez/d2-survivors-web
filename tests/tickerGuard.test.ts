// HOR-1246: Pixi 8's ticker asks for its next frame only once every listener has run (Ticker._tick), so a listener that
// throws stops the game loop for good: the screen froze on its last frame with the HUD up (HOR-197's symptom), and
// nothing said why. The game's frame (Game.ts) and Pixi's draw (display.ts) were guarded; the render scale's listener
// and the frame stats' weren't. Each now notes its error and lets the frame go on.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { installFrameStats } from '../src/game/frameStats.ts';
import { RenderScale } from '../src/game/renderScale.ts';

type Listener = (ticker: { deltaMS: number }) => void;

/** The bits of Pixi's Application the two read: the ticker's listeners are kept to be called by hand. */
function fakeApp(resize: () => void) {
  const listeners: Listener[] = [];
  const screen = { width: 800, height: 600 };
  const app = {
    ticker: { add: (listener: Listener) => void listeners.push(listener) },
    screen,
    renderer: { resolution: 1, resize, canvas: { width: 800, height: 600 } },
  };
  return { app, listeners, screen };
}

const errors = (where: string) => diagnostics.log.entries.filter((e) => e.level === 'error' && e.text.startsWith(`${where}:`));

beforeEach(() => {
  diagnostics.log.clear();
  vi.stubGlobal('devicePixelRatio', 1);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ticker listeners that throw (HOR-1246)', () => {
  test("the render scale's listener notes a resize that throws, and the frame goes on", () => {
    let fail = false;
    const { app, listeners, screen } = fakeApp(() => {
      if (fail) throw new Error('resize failed');
    });
    new RenderScale(app as never, 2);
    fail = true;
    // The window changes size: the scale resizes the renderer, which throws.
    screen.width = 1024;
    app.renderer.resolution = 3;
    for (const listener of listeners) expect(() => listener({ deltaMS: 16 })).not.toThrow();
    // Noted once, however many frames it repeats on.
    screen.width = 1100;
    for (const listener of listeners) listener({ deltaMS: 16 });
    expect(errors('render scale')).toHaveLength(1);
    expect(errors('render scale')[0].text).toContain('resize failed');
  });

  test("the frame stats' listener notes what throws in it, and the frame goes on", () => {
    const { app, listeners } = fakeApp(() => {});
    const scale = {
      resolution: 1,
      changes: [],
      measuring: () => {
        throw new Error('measuring failed');
      },
    };
    installFrameStats(app as never, scale as never, false);
    for (const listener of listeners) expect(() => listener({ deltaMS: 16 })).not.toThrow();
    for (const listener of listeners) listener({ deltaMS: 16 });
    expect(errors('frame stats')).toHaveLength(1);
  });
});
