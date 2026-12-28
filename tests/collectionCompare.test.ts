// HOR-3326 (and HOR-3426's first point): a player asked for the stash to show a new unique beside the copy it keeps. With the stash open, a unique or a set item the Uniques tab keeps one
// of has the kept copy's box beside its own, "In your collection" over it, as D2R puts the worn item's box beside a
// hovered one (HOR-1605). Which copy (itemCompare.ts collectionToCompare) is tested here; character.ts offerCompare
// draws it in the side boxes, on a mouse's hover or a finger's tap, Shift or not.
import { describe, expect, test } from 'vitest';
import { collectionToCompare } from '../src/game/itemCompare.ts';
import { makeSetItem, makeUnique, setItemList, uniqueList, type Item } from '../src/game/items.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import { KEPT_COPY, uniquesKept } from '../src/game/uniquesTab.ts';

const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 20, 85);
const setItem = (name: string) => makeSetItem(setItemList().find((s) => s.name === name)!, 20, 85);

describe("a unique the collection keeps one of compares with the kept copy (HOR-3326)", () => {
  const kept = unique('Harlequin Crest');
  const keptSet = setItem("Tal Rasha's Horadric Crest");
  const tab = uniquesKept({ uniques: [kept, keptSet] } as never);

  test('a second copy, unique or set item, shows the one kept', () => {
    expect(collectionToCompare(unique('Harlequin Crest'), tab)).toBe(kept);
    expect(collectionToCompare(setItem("Tal Rasha's Horadric Crest"), tab)).toBe(keptSet);
  });

  test('nothing for one not kept yet, for the kept copy itself, or with the stash shut', () => {
    expect(collectionToCompare(unique('Windforce'), tab)).toBeNull();
    expect(collectionToCompare(kept, tab)).toBeNull();
    expect(collectionToCompare(unique('Harlequin Crest'), null)).toBeNull();
  });

  test('nothing for what the tab never keeps: magic gear, one of its name on another base', () => {
    const magic = { id: 'm', base: 'Shako', type: 'head', rarity: 'magic', name: 'Harlequin Crest', level: 3, mods: [] } as unknown as Item;
    expect(collectionToCompare(magic, tab)).toBeNull();
    expect(collectionToCompare({ ...unique('Harlequin Crest'), base: 'Cap' }, tab)).toBeNull();
  });

  test('its box says "In your collection", in English and Korean', () => {
    expect(KEPT_COPY).toBe('In your collection');
    expect(new Translator([ko as Record<string, string>]).translate(KEPT_COPY)).not.toBe(KEPT_COPY);
  });
});
