// HOR-9166: on a Steam Deck in pad mode, a player couldn't open the Charms window. The keyboard has H for it and the
// mouse the frame's Charms button, but no pad button opened it. On the character screen RT now opens and closes it, as
// RT opens and closes the mercenary's panel (HOR-1682), and the prompt strip names it wherever the window can open.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

/** The headless page (env.ts), its focused element keeping the key events the pad presses. */
function page() {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  const events: Event[] = [];
  Object.assign(document, { activeElement: { dispatchEvent: (e: Event) => (events.push(e), true) } });
  return events;
}

async function characterLayer() {
  const { LAYERS } = await import('../src/game/padControl.ts');
  const spec = LAYERS.find((layer) => layer.selector === '#character:not(.hidden)');
  if (!spec) throw new Error('no character screen layer');
  return spec;
}

/** The character screen, with these classes (hud.ts: has-charms with a Charms window, trading, stashing). */
function screen(...classes: string[]) {
  const layer = document.createElement('div');
  layer.id = 'character';
  layer.classList.add(...classes);
  return layer;
}

describe("the pad's Charms window", () => {
  test("RT on the character screen presses the Charms window's key, as H", async () => {
    const events = page();
    const { BUTTON } = await import('../src/game/gamepad.ts');
    const { isKey } = await import('../src/game/keys.ts');
    const spec = await characterLayer();
    const rt = spec.buttons?.[BUTTON.rt];
    expect(rt).toBeTypeOf('function');
    rt!({ focused: null } as any, screen('has-charms'), 5000);
    const down = events.find((e) => e.type === 'keydown');
    expect(down && isKey(down as KeyboardEvent, 'charms')).toBe(true);
  });

  test('the prompt strip names it where the window opens, and not where it cannot', async () => {
    page();
    const { BUTTON } = await import('../src/game/gamepad.ts');
    const spec = await characterLayer();
    const named = (layer: HTMLElement) => spec.prompts(layer, { focused: null } as any).some(([button, label]) => button === BUTTON.rt && label === 'Charms');
    expect(named(screen('has-charms'))).toBe(true);
    // An item in hand: a charm is put in the window, so it opens with one held too.
    document.body.classList.add('holding');
    expect(named(screen('has-charms'))).toBe(true);
    document.body.classList.remove('holding');
    // No Charms window yet, or the stash's or a trade's screen, where H opens none either (hud.ts).
    expect(named(screen())).toBe(false);
    expect(named(screen('has-charms', 'stashing'))).toBe(false);
    expect(named(screen('has-charms', 'trading'))).toBe(false);
  });

  test('a swap bound to RT still swaps over the screens that give RT no job of their own', async () => {
    page();
    const { BUTTON } = await import('../src/game/gamepad.ts');
    const { LAYERS, padSwaps } = await import('../src/game/padControl.ts');
    const levelUp = LAYERS.find((layer) => layer.selector === '#level-up:not(.hidden)')!;
    expect(padSwaps(levelUp, BUTTON.rt)).toBe(true);
    // On the character screen RT is the Charms window's, as on the mercenary's panel it is his.
    expect(padSwaps(await characterLayer(), BUTTON.rt)).toBe(false);
  });
});
