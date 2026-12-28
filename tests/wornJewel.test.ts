// HOR-6142: 20261103.1's right-click wore a jewel in a `jewel` slot no doll draws, its stats counting, and the next load
// dropped it. A save that still holds one gives it back in the hero's personal tab, and nothing else moves.
import { beforeEach, expect, test } from 'vitest';
import { JEWEL, type Item } from '../src/game/items.ts';
import { loadSave, writeSave } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
const jewel: Item = { id: 'jewel1', base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Ruby Jewel', level: 40, mods: [{ stat: 'enhancedDamage', value: 30 }] };
const ring: Item = { id: 'ring1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [{ stat: 'life', value: 5 }] };

beforeEach(() => localStorage.removeItem(KEY));

test("a jewel worn outside the slots comes off into the hero's personal tab, and stays there once written", () => {
  writeSave(loadSave('amazon'));
  const raw = JSON.parse(localStorage.getItem(KEY)!);
  raw.equippedByClass = { sorceress: { ring1: ring, jewel } };
  delete raw.seal;
  localStorage.setItem(KEY, JSON.stringify(raw));
  const back = loadSave('amazon');
  expect(back.equippedByClass.sorceress).toEqual({ ring1: ring });
  expect(back.stashTabs.sorceress?.map((i) => i.id)).toEqual(['jewel1']);
  const again = loadSave('amazon');
  expect(again.stashTabs.sorceress?.map((i) => i.id)).toEqual(['jewel1']);
  expect(Object.keys(again.equippedByClass.sorceress ?? {})).toEqual(['ring1']);
});
