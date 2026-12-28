// A hero's Magic Find as her save holds it (meta.ts heroMagicFind, HOR-7925): the online server's luck reading divides
// her rare finds by it. Items name it `magicFind`; the reading summed worn mods named `mf`, which no item has, so every
// hero's read 0 and 270 of a player's 361 beta runs were flagged for luck. Here: her gear, her Charms window, Charsi's ranks.
import { describe, expect, test } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { heroMagicFind, loadSave } from '../src/game/meta.ts';

const ring = (id: string, value: number): Item => ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of Fortune', level: 30, mods: [{ stat: 'magicFind', value }] }) as Item;
const charm = (id: string, value: number): Item => ({ id, base: 'Small Charm', type: 'charm', rarity: 'magic', name: 'Small Charm of Good Luck', level: 30, mods: [{ stat: 'magicFind', value }] }) as Item;

describe("a hero's Magic Find, as the luck reading takes it (HOR-7925)", () => {
  test('none on a new hero', () => {
    expect(heroMagicFind(loadSave('sorceress'), 'sorceress')).toBe(0);
  });

  test('what she wears, her Charms window and Charsi\'s ranks, each counted once', () => {
    const save = loadSave('sorceress');
    save.equippedByClass = { sorceress: { ring1: ring('ring0000aaaaaaaa', 25), ring2: ring('ring0001aaaaaaaa', 15) } };
    save.charmsByClass = { sorceress: [charm('charm000aaaaaaaa', 7)] };
    save.ranks.magicFind = 3;
    expect(heroMagicFind(save, 'sorceress')).toBe(25 + 15 + 7 + 3 * 10);
    // Another hero's gear is hers alone.
    expect(heroMagicFind(save, 'amazon')).toBe(30);
  });
});
