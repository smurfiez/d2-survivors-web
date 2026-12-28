// Turnstile on the website after a failed check (HOR-7088): in an embedded browser the check failed (600010), then
// Cloudflare's script threw "Nothing to reset found for provided container" from a retry on a box already taken away.
// Every try renders a fresh widget in a fresh box, Cloudflare's own retries are off, the widget goes before its box,
// and what its script throws is a warning, not the game's error.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

interface Box {
  isConnected: boolean;
  remove(): void;
}
let boxes: Box[];
let rendered: { box: Box; options: Record<string, any> }[];
let removed: { id: string; boxThere: boolean }[];
let listeners: Record<string, ((e: any) => void)[]>;
/** What the fake widget does as it's rendered. */
let behave: (options: Record<string, any>) => void;

beforeEach(() => {
  vi.resetModules();
  boxes = [];
  rendered = [];
  removed = [];
  listeners = {};
  behave = () => {};
  const api = {
    render(box: Box, options: Record<string, any>) {
      rendered.push({ box, options });
      const id = `w${rendered.length}`;
      behave(options);
      return id;
    },
    remove(id: string) {
      const widget = rendered[Number(id.slice(1)) - 1];
      if (!widget.box.isConnected) throw new Error('TurnstileError: Nothing to remove found for provided container');
      removed.push({ id, boxThere: widget.box.isConnected });
    },
  };
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag === 'script') {
        const script: Record<string, any> = {};
        return script;
      }
      const box: Box = { isConnected: false, remove: () => void (box.isConnected = false) };
      boxes.push(box);
      return box;
    },
    body: { append: (box: Box) => void (box.isConnected = true) },
    head: {
      append: (script: { onload?: () => void }) => {
        vi.stubGlobal('turnstile', api);
        script.onload?.();
      },
    },
  });
  vi.stubGlobal('addEventListener', (type: string, run: (e: any) => void) => void (listeners[type] ??= []).push(run));
});
afterEach(() => vi.unstubAllGlobals());

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('Turnstile after a failure', () => {
  test("a failed check answers null and takes its widget away before its box; Cloudflare's retries are off", async () => {
    const { turnstileToken } = await import('../src/game/online/turnstile.ts');
    behave = (options) => expect(options['error-callback']('600010')).toBe(true);
    expect(await turnstileToken('key', 'en')).toBeNull();
    await settle();
    const [{ options }] = rendered;
    expect([options.retry, options['refresh-expired'], options['refresh-timeout']]).toEqual(['never', 'never', 'never']);
    expect(removed).toEqual([{ id: 'w1', boxThere: true }]);
    expect(boxes[0].isConnected).toBe(false);
  });

  test('TRY AGAIN renders a fresh widget in a fresh box, which passes', async () => {
    const { turnstileToken } = await import('../src/game/online/turnstile.ts');
    behave = (options) => options['error-callback']('600010');
    expect(await turnstileToken('key', 'en')).toBeNull();
    behave = (options) => options.callback('token-2');
    expect(await turnstileToken('key', 'ko')).toBe('token-2');
    await settle();
    expect(rendered).toHaveLength(2);
    expect(rendered[1].box).not.toBe(rendered[0].box);
    expect(rendered[1].options.language).toBe('ko');
    expect(boxes.every((box) => !box.isConnected)).toBe(true);
  });

  test('a widget that throws as it renders is a failed check', async () => {
    const { turnstileToken } = await import('../src/game/online/turnstile.ts');
    behave = () => {
      throw new Error('TurnstileError: Invalid sitekey');
    };
    expect(await turnstileToken('key', 'en')).toBeNull();
  });

  test("what Cloudflare's script throws later is a warning, not the game's error; anything else goes on", async () => {
    const { turnstileToken } = await import('../src/game/online/turnstile.ts');
    const { diagnostics } = await import('../src/game/diagnostics.ts');
    const note = vi.spyOn(diagnostics, 'note');
    behave = (options) => options.callback('t');
    await turnstileToken('key', 'en');
    const event = (error: Error) => ({ error, message: error.message, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() });
    const theirs = event(Object.assign(new Error('Nothing to reset found for provided container'), { name: 'TurnstileError' }));
    for (const run of listeners.error) run(theirs);
    expect(theirs.preventDefault).toHaveBeenCalled();
    expect(note).toHaveBeenCalledWith('warn', expect.stringContaining('Nothing to reset found'));
    const ours = event(new Error('the game broke'));
    for (const run of listeners.error) run(ours);
    expect(ours.preventDefault).not.toHaveBeenCalled();
    // Once, however many checks.
    await turnstileToken('key', 'en');
    expect(listeners.error).toHaveLength(1);
  });
});
