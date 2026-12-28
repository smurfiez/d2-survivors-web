// HOR-5851: W (and a click on the inventory's other I / II tab) did nothing while the stash or a vendor's window was
// open. D2 swaps weapons there: with the stash or a trade window open, W puts on the other set, which is how a player
// compares the two. These hold who swaps where (weaponSwap.ts swapper), the gate Game.ts swapWeaponSet asks.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { swapper, type SwapPlace } from '../src/game/weaponSwap.ts';

/** The camp's Sorceress with nothing open, nothing in her hand. */
const at = (over: Partial<SwapPlace>): SwapPlace => ({
  state: 'camp',
  hero: 'sorceress',
  trade: null,
  character: null,
  campSwapping: false,
  holding: false,
  ...over,
});

describe('a trade window open (the stash, Charsi, Gheed, Akara, an act smith)', () => {
  test('W swaps the weapon set of the hero the window is open for', () => {
    expect(swapper(at({ state: 'town', trade: 'barbarian' }))).toBe('barbarian');
  });

  test("the act smith's window mid-run swaps the run's hero", () => {
    expect(swapper(at({ state: 'town', hero: 'paladin', trade: 'paladin' }))).toBe('paladin');
  });

  test("the hero's own inventory opened from a trade window swaps her too", () => {
    expect(swapper(at({ state: 'character', trade: 'barbarian', character: 'barbarian' }))).toBe('barbarian');
  });

  test("a click on the other set's tab reaches the swap: style.css lets the trade window's tabs be pressed", () => {
    const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
    const rules = css.match(/[^{}]*\{[^}]*\}/g) ?? [];
    const blocked = rules.filter((rule) => /\.trading[^{]*\.weapon-tab/.test(rule) && /pointer-events:\s*none|display:\s*none/.test(rule));
    expect(blocked).toEqual([]);
  });

  test('with an item in her hand nothing swaps', () => {
    expect(swapper(at({ state: 'town', trade: 'barbarian', holding: true }))).toBeNull();
  });

  test("the main menu's window, with no hero, swaps nothing", () => {
    expect(swapper(at({ state: 'town', trade: null }))).toBeNull();
  });
});

describe('outside a trade window, as before', () => {
  test('in a run and in the camp, the hero swaps', () => {
    expect(swapper(at({ state: 'playing' }))).toBe('sorceress');
    expect(swapper(at({ state: 'camp' }))).toBe('sorceress');
  });

  test("on her own character screen, the screen's hero swaps", () => {
    expect(swapper(at({ state: 'character', character: 'amazon' }))).toBe('amazon');
  });

  test("over her mercenary's panel, the hero beside him swaps, as D2 1.14d's W does there (HOR-7876)", () => {
    // Game.openMerc sets the panel's hero as `character`, as openCharacter does.
    expect(swapper(at({ state: 'character', character: 'amazon' }))).toBe('amazon');
  });

  test('while the camp swaps heroes, or with an item in hand, nothing swaps', () => {
    expect(swapper(at({ state: 'camp', campSwapping: true }))).toBeNull();
    expect(swapper(at({ state: 'playing', holding: true }))).toBeNull();
  });

  test('paused or on a menu, nothing swaps', () => {
    expect(swapper(at({ state: 'paused' }))).toBeNull();
    expect(swapper(at({ state: 'select' }))).toBeNull();
  });
});
