// HOR-3454: a charm counts only from the hero's Charms window (HOR-1367, the user's call), and one carried in the
// inventory gave nothing with nothing saying so: players reported charms as broken (HOR-3251, HOR-3445, HOR-3450). Its
// box now says so in D2's red wherever it lies but the window.
import { describe, expect, test } from 'vitest';
import { CHARM_IDLE, charmIdleLine } from '../src/game/character.ts';
import type { Item } from '../src/game/items.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const charm = { id: 'c', base: 'Small Charm', type: 'charm', rarity: 'magic', name: 'Shimmering Small Charm', level: 30, mods: [] } as unknown as Item;
const ring = { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Shimmering Ring', level: 30, mods: [] } as unknown as Item;

describe("a charm outside the Charms window says it gives nothing there (HOR-3454)", () => {
  test('in the inventory, the stash or the hand it says so; in the window, or on other gear, nothing', () => {
    const other = { ...charm, id: 'd' };
    expect(charmIdleLine(charm, [{ item: other, x: 0, y: 0 }])).toBe(CHARM_IDLE);
    expect(charmIdleLine(charm, [])).toBe(CHARM_IDLE);
    expect(charmIdleLine(charm, [{ item: charm, x: 0, y: 0 }])).toBeNull();
    expect(charmIdleLine(ring, [])).toBeNull();
    // A box with no Charms window to read (another player's hero's gear, inspected without one) says nothing.
    expect(charmIdleLine(charm, undefined)).toBeNull();
  });

  test('in English and Korean', () => {
    expect(CHARM_IDLE).toBe('Gives nothing until it lies in the Charms Window');
    expect(new Translator([ko as Record<string, string>]).translate(CHARM_IDLE)).toBe('부적 창에 넣기 전에는 아무 효과도 없습니다');
  });
});
