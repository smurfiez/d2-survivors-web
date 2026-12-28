// HOR-1079: with the pad in use, its prompt strip at the top centre covered the level-up's "Level Up" title at
// 800×600, and the character screen's hint stayed the mouse's under the strip. The strip names the screen it's for, so
// the level-up's goes over the skill tree's frame; the character hint gives way to the strip but for a refusal; and
// D2's printed text keys its cache on the pad, as the front end's does.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setInputMode, showPrompts } from '../src/game/padPrompts.ts';
import { BUTTON } from '../src/game/gamepad.ts';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

/** As much of an element as the strip touches. */
function element() {
  const classes = new Set<string>();
  return {
    id: '',
    isConnected: false,
    dataset: {} as Record<string, string>,
    children: [] as unknown[],
    classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)), contains: (name: string) => classes.has(name) },
    className: '',
    innerHTML: '',
    textContent: '',
    append(...nodes: unknown[]) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes: unknown[]) {
      this.children = nodes;
    },
  };
}

describe('the pad prompt strip', () => {
  test('names the screen it is for, the level-up among them, and none once hidden', () => {
    // The pad in use before any page, so the mode switch relabels nothing.
    setInputMode('pad');
    const made: ReturnType<typeof element>[] = [];
    (globalThis as any).document = {
      createElement: () => {
        const el = element();
        made.push(el);
        return el;
      },
      body: { append: (el: ReturnType<typeof element>) => void (el.isConnected = true) },
    };
    try {
      showPrompts([[BUTTON.south, 'Pick']], 'level-up');
      const strip = made[0];
      expect(strip.id).toBe('pad-prompts');
      expect(strip.dataset.layer).toBe('level-up');
      showPrompts([[BUTTON.south, 'Pick up']], 'character');
      expect(strip.dataset.layer).toBe('character');
      showPrompts(null);
      expect(strip.dataset.layer).toBe('');
      expect(strip.classList.contains('hidden')).toBe(true);
    } finally {
      delete (globalThis as any).document;
      setInputMode('keys');
    }
  });

  test("the level-up's strip goes over the skill tree's frame, off the title", () => {
    const moved = rule("html:not(.portrait) #pad-prompts[data-layer='level-up']");
    // The middle of the 800×600 frame's right half, at the frame's scale.
    expect(moved).toMatch(/left: calc\(50% \+ 200px \* var\(--ui-scale, 1\)\)/);
    // Its own width, not what's left right of its left edge.
    expect(moved).toMatch(/width: max-content/);
  });

  test("the character screen's hint gives way to the strip, but a refusal still shows", () => {
    expect(rule('body.pad-mode #character .hint:not(.refused)')).toMatch(/visibility: hidden/);
  });

  test("D2's printed text keys its cache on the pad", () => {
    const hud = readFileSync(fileURLToPath(new URL('../src/game/d2hud.ts', import.meta.url)), 'utf8');
    expect(hud).toMatch(/const key = `\$\{font\}\|\$\{color\}\|\$\{promptKey\(\)\}\|\$\{text\}`/);
  });
});
