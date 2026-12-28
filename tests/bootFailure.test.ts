// HOR-1253: main.ts's top-level awaits had no catch, so a module of the game that threw as it loaded, or the Game
// constructor, left a title whose buttons waited on a game that never came, and nothing said why. The boot's failure is
// now noted and covers the page with RELOAD and COPY DIAGNOSTICS.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { BOOT_TITLE, resetBootFailure, showBootFailure } from '../src/game/bootFailure.ts';
import { diagnostics } from '../src/game/diagnostics.ts';

/** Just the DOM the notice builds: elements with their text, children and click listeners. */
interface FakeElement {
  id: string;
  type: string;
  textContent: string;
  style: Record<string, string>;
  children: FakeElement[];
  clicks: (() => void)[];
  append(...children: FakeElement[]): void;
  addEventListener(type: string, listener: () => void): void;
  remove(): void;
}

function fakeDocument() {
  const body = element();
  function element(): FakeElement {
    return {
      id: '',
      type: '',
      textContent: '',
      style: {},
      children: [],
      clicks: [],
      append(...children) {
        this.children.push(...children);
      },
      addEventListener(type, listener) {
        if (type === 'click') this.clicks.push(listener);
      },
      remove() {
        body.children = body.children.filter((child) => child !== this);
      },
    };
  }
  const all = (from: FakeElement): FakeElement[] => [from, ...from.children.flatMap(all)];
  return {
    body,
    createElement: () => element(),
    getElementById: (id: string) => all(body).find((e) => e.id === id) ?? null,
    all: () => all(body),
  };
}

let page: ReturnType<typeof fakeDocument>;

beforeEach(() => {
  page = fakeDocument();
  vi.stubGlobal('document', page);
  resetBootFailure();
  diagnostics.log.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('a throw while the game boots (HOR-1253)', () => {
  test('is noted, and a notice with RELOAD and COPY DIAGNOSTICS covers the page, once', () => {
    showBootFailure(new Error('Game could not be made'));
    const texts = page.all().map((e) => e.textContent);
    expect(texts).toContain(BOOT_TITLE);
    expect(texts).toContain('RELOAD');
    expect(texts).toContain('COPY DIAGNOSTICS');
    expect(page.getElementById('boot-failed')?.style.zIndex).toBe('1000');
    expect(diagnostics.log.entries.some((e) => e.level === 'error' && e.text.startsWith('boot: Error: Game could not be made'))).toBe(true);
    // A second throw is noted, with no second notice.
    showBootFailure(new Error('and another'));
    expect(page.body.children).toHaveLength(1);
    expect(diagnostics.log.entries.some((e) => e.text.startsWith('boot: Error: and another'))).toBe(true);
  });

  test('RELOAD reloads the page', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    showBootFailure(new Error('x'));
    page.all().find((e) => e.textContent === 'RELOAD')!.clicks[0]();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("main.ts runs the boot in a try that shows it, and loads the game's own module inside it", () => {
    const main = readFileSync('src/main.ts', 'utf8');
    // No static import of the game: a module of it that threw stopped main.ts before a line of it ran.
    expect(main).not.toMatch(/^import \{ Game \} from/m);
    expect(main).toContain("const gameModule = import('./game/Game.ts');");
    const boot = main.slice(main.indexOf('\ntry {\n'));
    expect(boot).toContain('const { Game } = await gameModule;');
    expect(boot).toContain('const entry = await ownFilesGate(site);');
    expect(boot).toMatch(/\n\} catch \(error\) \{\n {2}showBootFailure\(error\);\n\}\n$/);
    // After the diagnostics, which note it.
    expect(main.indexOf('installDiagnostics(BUILD);')).toBeLessThan(main.indexOf('\ntry {\n'));
  });
});
