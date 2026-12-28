// HOR-5037: with a pad, Y opens the character screen in a run and in the camp, and on it Y sells. Two quick taps of Y
// sold what the cursor was on, and on worn gear Y picked it up (a Shift-click there is a plain click) for the next Y
// to sell: a player lost the weapon they wore. Y now does nothing for PAD_SELL_GRACE_MS after the screen comes up, nor
// on worn gear or a charm.
import { describe, expect, test } from 'vitest';
import { characterNorth, PAD_SELL_GRACE_MS, type NorthAt } from '../src/game/padControl.ts';

const at = (over: Partial<NorthAt> = {}): NorthAt => ({ since: 5000, holding: false, hand: null, onStatPlus: false, onWorn: false, stashOpen: false, ...over });

describe("the pad's Y on the character screen", () => {
  test('a Y within the grace after the screen comes up does nothing, whatever is under the cursor or in hand', () => {
    for (const since of [0, 150, PAD_SELL_GRACE_MS - 1]) {
      expect(characterNorth(at({ since }))).toBeNull();
      expect(characterNorth(at({ since, holding: true, hand: 'sell' }))).toBeNull();
      expect(characterNorth(at({ since, holding: true, hand: 'drop' }))).toBeNull();
      expect(characterNorth(at({ since, onStatPlus: true }))).toBeNull();
    }
  });

  test('a Y on worn gear or a charm does nothing, so it never picks up what the next Y would sell', () => {
    expect(characterNorth(at({ onWorn: true }))).toBeNull();
    expect(characterNorth(at({ onWorn: true, stashOpen: true }))).toBeNull();
  });

  test('past the grace, Y still sells the inventory item under it, or stashes it with the stash open', () => {
    expect(characterNorth(at({ since: PAD_SELL_GRACE_MS }))).toBe('shift-click');
    expect(characterNorth(at({ stashOpen: true }))).toBe('ctrl-click');
  });

  test('past the grace, Y sells or drops the item in hand, and on a stat\'s "+" spends every point', () => {
    expect(characterNorth(at({ holding: true, hand: 'sell' }))).toBe('sell-held');
    expect(characterNorth(at({ holding: true, hand: 'drop' }))).toBe('drop-held');
    expect(characterNorth(at({ holding: true, hand: null }))).toBeNull();
    expect(characterNorth(at({ onStatPlus: true, stashOpen: true }))).toBe('shift-click');
  });

  test('a worn item picked up with A still sells with Y, the deliberate way', () => {
    expect(characterNorth(at({ onWorn: true, holding: true, hand: 'sell' }))).toBe('sell-held');
  });
});
