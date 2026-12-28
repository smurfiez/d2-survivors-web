// HOR-9269: Tools of the Trade's pick (craftView.ts) couldn't be worked with a controller. The pad drives an HTML screen
// only when it's on its list of screens (padControl.ts LAYERS); the pick wasn't, so over it the pad drove neither the
// run (paused) nor a screen: the stick and D-pad moved nothing and A picked nothing. It's on the list now, as the
// level-up it's laid out as: focus starts on its cards, A picks the one focused, and X, Y and RB press its Reroll (R),
// Face The Smith (F) and Raise (E), as they press the level-up's Reroll, Skip and Banish.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BUTTON } from '../src/game/gamepad.ts';
import { LAYERS } from '../src/game/padControl.ts';

/** Whether a LAYERS selector names the pick's root, `#craft-pick` (or its class) as CraftPicks.show draws it. */
const namesPick = (selector: string) => selector.split(',').some((part) => /^[.#]craft-pick(?![\w-])/.test(part.trim()));

const pickLayer = () => LAYERS.find((spec) => namesPick(spec.selector));

test('the pick’s root carries the id the pad’s list and its prompt strip name', () => {
  const view = readFileSync(fileURLToPath(new URL('../src/game/craftView.ts', import.meta.url)), 'utf8');
  const css = readFileSync(fileURLToPath(new URL('../src/game/craftView.css', import.meta.url)), 'utf8');
  expect(view).toContain("root.id = 'craft-pick'");
  // The strip goes off the pick's title, over its right half, as the level-up's (HOR-1079).
  expect(css).toMatch(/#pad-prompts\[data-layer='craft-pick'\]/);
});

describe('the controller on Tools of the Trade’s pick', () => {
  let pressed: string[] = [];
  const saved = { document: globalThis.document, KeyboardEvent: globalThis.KeyboardEvent };

  beforeEach(() => {
    pressed = [];
    class Key {
      type: string;
      key: string;
      code: string;
      constructor(type: string, init: { key: string; code: string }) {
        this.type = type;
        this.key = init.key;
        this.code = init.code;
      }
    }
    const target = { dispatchEvent: (e: Key) => (e.type === 'keydown' && pressed.push(e.key), true) };
    Object.assign(globalThis, { KeyboardEvent: Key, document: { activeElement: target, body: target } });
  });

  afterEach(() => {
    Object.assign(globalThis, saved);
  });

  test('the pick is one of the screens the pad drives', () => {
    expect(pickLayer()?.selector).toBeDefined();
  });

  test('focus starts on its cards', () => {
    expect(pickLayer()?.preferred[0]).toBe('.craft-card');
  });

  test('X rerolls, Y faces The Smith and RB raises, with the keys the screen reads (R, F, E)', () => {
    const spec = pickLayer()!;
    for (const button of [BUTTON.west, BUTTON.north, BUTTON.rb]) spec.buttons?.[button]?.(null as never, null as never, 0);
    expect(pressed).toEqual(['r', 'f', 'e']);
  });

  test('its prompts name A, X, Y and RB as the level-up does', () => {
    const prompts = pickLayer()!.prompts(null as never, null as never).map(([button]) => button);
    expect(prompts).toEqual([BUTTON.south, BUTTON.west, BUTTON.north, BUTTON.rb]);
  });
});
