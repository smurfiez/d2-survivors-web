// HOR-9330: a kept card's tag on the stash's Uniques tab (character.ts keepTag), in Node's document
// (tools/harness/headless/env.ts). A click turns KEEP on and off exactly as before SELL, so a player clicking a white
// Keep off from habit never lands on SELL; a right-click, or a finger's long press, sets SELL and clears it; a click
// from SELL goes back to the line. Its box says how to reach SELL.
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { installEnv } from '../tools/harness/headless/env.ts';
import type { Item } from '../src/game/items.ts';
import type { LootFilter, TwinChoice } from '../src/game/lootFilter.ts';

let character: typeof import('../src/game/character.ts');
let loot: typeof import('../src/game/lootFilter.ts');
let items: typeof import('../src/game/items.ts');
beforeAll(async () => {
  installEnv({ root: process.cwd(), url: 'http://localhost/' });
  character = await import('../src/game/character.ts');
  loot = await import('../src/game/lootFilter.ts');
  items = await import('../src/game/items.ts');
});
afterEach(() => vi.useRealTimers());

const unique = (name: string) => items.makeUnique(items.uniqueList().find((u) => u.name === name)!, 60, 80);

/** A tooltip that remembers its hints, and asks first on a finger's tap as the game's does. */
function box() {
  let armed: HTMLElement | null = null;
  const shown: string[][] = [];
  return {
    shown,
    lines: (lines: HTMLElement[]) => void shown.push(lines.map((line) => line.textContent ?? '')),
    armLines: (lines: HTMLElement[], anchor: HTMLElement) => {
      armed = anchor;
      shown.push(lines.map((line) => line.textContent ?? ''));
    },
    asks: (anchor: HTMLElement) => armed === anchor,
    hide: () => void (armed = null),
  };
}

const event = (pointerType = 'mouse') => ({ pointerType, stopPropagation() {}, preventDefault() {} }) as unknown as PointerEvent & MouseEvent;

/** The tag for `item` under `filter`, and what each press chose. */
function tag(item: Item, filter: LootFilter) {
  const chosen: TwinChoice[] = [];
  const tooltip = box();
  const node = character.keepTag(item, filter, tooltip, (_, choice) => chosen.push(choice));
  return { node, chosen, tooltip };
}

describe("a kept card's Keep and Sell (character.ts keepTag, HOR-9330)", () => {
  test('a click on a white Keep turns it off to the line, never to Sell; a grey one turns on', () => {
    const shako = unique('Harlequin Crest');
    const on = tag(shako, loot.withKeepAll({ collected: 'sell' }, shako, true));
    on.node.onclick!(event());
    expect(on.chosen).toEqual(['line']);
    const off = tag(shako, { collected: 'sell' });
    off.node.onclick!(event());
    expect(off.chosen).toEqual(['keep']);
  });

  test('a right-click sets Sell, from the line or from Keep, and a right-click or a click on Sell clears it', () => {
    const shako = unique('Harlequin Crest');
    for (const filter of [{ collected: 'sell' }, loot.withKeepAll({ collected: 'sell' }, shako, true)] as LootFilter[]) {
      const t = tag(shako, filter);
      t.node.oncontextmenu!(event());
      expect(t.chosen).toEqual(['sell']);
    }
    const sell = loot.withTwinChoice({ collected: 'sell' }, shako, 'sell');
    const right = tag(shako, sell);
    right.node.oncontextmenu!(event());
    expect(right.chosen).toEqual(['line']);
    const click = tag(shako, sell);
    click.node.onclick!(event());
    expect(click.chosen).toEqual(['line']);
    expect(click.node.classList.contains('sell')).toBe(true);
  });

  test("a finger: a tap asks, a second toggles Keep; a long press sets Sell, its lift's click going nowhere", () => {
    vi.useFakeTimers();
    const shako = unique('Harlequin Crest');
    const t = tag(shako, loot.withKeepAll({ collected: 'sell' }, shako, true));
    t.node.onpointerdown!(event('touch'));
    t.node.onpointerup!(event('touch'));
    t.node.onclick!(event('touch'));
    expect(t.chosen).toEqual([]);
    // The box: what it does, the three choices as words (HOR-9429, uniquesMarked.test.ts), how to choose.
    expect(t.tooltip.shown.at(-1)).toEqual(['Every one you find is kept', '', loot.TWIN_CHOICE_TAP]);
    t.node.onpointerdown!(event('touch'));
    t.node.onclick!(event('touch'));
    expect(t.chosen).toEqual(['line']);

    const held = tag(shako, loot.withKeepAll({ collected: 'sell' }, shako, true));
    held.node.onpointerdown!(event('touch'));
    vi.advanceTimersByTime(character.HOLD_MS);
    held.node.onpointerup!(event('touch'));
    held.node.oncontextmenu!(event('touch'));
    held.node.onclick!(event('touch'));
    expect(held.chosen).toEqual(['sell']);
  });

  test('a mouse over it says how to reach Sell; a chase charm has no Sell to reach', () => {
    const shako = unique('Harlequin Crest');
    const t = tag(shako, { collected: 'sell' });
    t.node.onpointerenter!(event());
    expect(t.tooltip.shown.at(-1)).toEqual([loot.KEEP_ALL_OFF.collected, 'Click to keep every one', 'Right-click to sell every one']);
    const s = tag(shako, loot.withTwinChoice({ collected: 'sell' }, shako, 'sell'));
    s.node.onpointerenter!(event());
    expect(s.tooltip.shown.at(-1)).toEqual(['Every one you find is sold', 'Click to let the loot filter decide']);
    const anni = tag(unique('Annihilus'), { collected: 'sell' });
    anni.node.onpointerenter!(event());
    expect(anni.tooltip.shown.at(-1)).toEqual([loot.KEEP_ALL_OFF.collected, 'Click to keep every one']);
    anni.node.oncontextmenu!(event());
    expect(anni.chosen).toEqual([]);
  });
});
