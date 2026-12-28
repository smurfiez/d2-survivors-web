// HOR-3143: whether the stash's Uniques tab keeps a unique or a set item, said where the player meets it. Its box has
// "Not in your collection" in purple (HOR-5904; set green until then) while the tab's place is empty and "You have kept
// one already" in grey once one is kept, none on the copy lying on the tab; its name on the floor is marked while the tab
// lacks it, the marker going the moment one is kept and coming back as it's taken off. Both lines and IN MY COLLECTION
// have their Korean.
import { readFileSync } from 'node:fs';
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { makeSetItem, makeUnique, setItemList, uniqueList, wirtsLeg, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { lootAction, RULE_NAMES } from '../src/game/lootFilter.ts';
import type { Save } from '../src/game/meta.ts';
import { layItem, refilterFloor } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import { codexItem } from '../src/game/questItems.ts';
import { collectionLine, collectionTone, IN_COLLECTION, keepUnique, keptOne, lacks, NOT_IN_COLLECTION, takeUnique } from '../src/game/uniquesTab.ts';
import { TOOLTIP_COLORS } from '../src/game/d2hud.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite stands in, noting whether it's marked.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
  itemLabel: (text: string, _rarity: string, _base?: string, missing = false) => {
    const label = Object.assign(new Sprite(Texture.WHITE), { marked: missing });
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80);
const setItem = (name: string) => makeSetItem(setItemList().find((s) => s.name === name)!, 60, 80);
const shako = () => unique('Harlequin Crest');
const lidless = () => setItem("Tal Rasha's Lidless Eye");
const magic = { id: 'magic1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [] } as unknown as Item;

describe("the item box's line (uniquesTab.ts collectionLine)", () => {
  test('missing: "Not in your collection"; a twin of one kept: "You have kept one already"', () => {
    const save = {} as Save;
    for (const item of [shako(), lidless()]) expect(collectionLine(save, item), item.name).toEqual({ text: NOT_IN_COLLECTION, kept: false });
    const [kept, setKept] = [shako(), lidless()];
    keepUnique(save, kept);
    keepUnique(save, setKept);
    for (const twin of [shako(), lidless()]) expect(collectionLine(save, twin), twin.name).toEqual({ text: IN_COLLECTION, kept: true });
  });

  test("the copy lying on the tab shows neither, nor anything the tab doesn't keep", () => {
    const save = {} as Save;
    const kept = shako();
    keepUnique(save, kept);
    expect(collectionLine(save, kept)).toBeNull();
    for (const item of [magic, wirtsLeg(), codexItem(), { ...shako(), base: 'Cap' }]) expect(collectionLine(save, item), item.name).toBeNull();
  });

  test('taken off the tab, the item and its twins are missing again', () => {
    const save = {} as Save;
    const kept = shako();
    keepUnique(save, kept);
    expect(takeUnique(save, kept)).toBe(true);
    expect(collectionLine(save, kept)).toEqual({ text: NOT_IN_COLLECTION, kept: false });
    expect(collectionLine(save, shako())).toEqual({ text: NOT_IN_COLLECTION, kept: false });
  });

  // HOR-5904: "Not in your collection" was set green, and read as a set bonus. Green means a set item in D2's boxes, and
  // orange a tempered line (HOR-6256).
  test('"Not in your collection" is in a purple no item box uses, never a set item\'s green; the kept twin\'s line stays grey', () => {
    const missing = collectionLine({} as Save, shako())!;
    expect(collectionTone(missing)).toEqual({ className: 'collect', color: 'purple' });
    const save = {} as Save;
    keepUnique(save, shako());
    expect(collectionTone(collectionLine(save, shako())!)).toEqual({ className: 'inert', color: 'grey' });
    // The page's class: D2's purple, not --set's green.
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/--collect: #ae00ff;/);
    expect(css).toMatch(/\n\.collect \{\s*color: var\(--collect\);/);
    // D2's own font redraws the page's boxes (d2hud.ts printTooltip) by each line's class: the same tone there, and no
    // other class of an item box's lines is drawn in it.
    for (const line of [missing, collectionLine(save, shako())!]) expect(TOOLTIP_COLORS[collectionTone(line).className]).toBe(collectionTone(line).color);
    expect(Object.entries(TOOLTIP_COLORS).filter(([, color]) => color === 'purple').map(([cls]) => cls)).toEqual(['collect']);
  });

  // HOR-5904, as each box draws it: a call site put back to set green fails here.
  describe('drawn in every box that shows it', () => {
    /** Enough of a DOM element for the boxes' lines: a tag, its class and its text. */
    class Line {
      className = '';
      textContent = '';
      dataset: Record<string, string> = {};
      classList = { add() {}, replace() {}, contains: () => false, toggle() {} };
    }
    const lineOf = (lines: { className: string; textContent: string | null }[], text: string) => lines.find((line) => line.textContent === text);
    const missing = { text: NOT_IN_COLLECTION, kept: false };
    const kept = { text: IN_COLLECTION, kept: true };
    const render = async <T>(draw: () => Promise<T>) => {
      vi.stubGlobal('document', { createElement: () => new Line() });
      try {
        return await draw();
      } finally {
        vi.unstubAllGlobals();
      }
    };

    test("the store's plain ware box (hud.ts itemBox): its line's class", async () => {
      const { itemBox } = await import('../src/game/hud.ts');
      for (const [line, cls] of [[missing, 'collect'], [kept, 'inert']] as const) {
        const box = await render(async () => itemBox(shako(), 'necromancer', 60, line) as unknown as Line[]);
        expect(lineOf(box, line.text)?.className, line.text).toBe(cls);
      }
    });

    test("the inventory's and the stash's box (character.ts itemLines): its line's class", async () => {
      const { itemLines } = await import('../src/game/character.ts');
      for (const [line, cls] of [[missing, 'collect'], [kept, 'inert']] as const) {
        const view = { cls: 'necromancer', level: 60, charms: [], collection: () => line } as unknown as Parameters<typeof itemLines>[1];
        const box = await render(async () => itemLines(shako(), view, false) as unknown as Line[]);
        expect(lineOf(box, line.text)?.className, line.text).toBe(cls);
      }
    });

    test("a runeword's empty base cell on the Uniques tab (character.ts emptyBaseLines): its line's class", async () => {
      const { emptyBaseLines } = await import('../src/game/character.ts');
      const { UNIQUE_SLOTS } = await import('../src/game/uniquesTab.ts');
      const spirit = UNIQUE_SLOTS.find((slot) => slot.rarity === 'runeword' && slot.name === 'Spirit')!;
      const box = await render(async () => emptyBaseLines(spirit, 'shield') as unknown as Line[]);
      expect(lineOf(box, NOT_IN_COLLECTION)?.className).toBe('collect');
    });

    test("Charsi's and Gheed's canvas ware box (d2screens.ts D2Store lines): its line's colour", async () => {
      const { D2Store } = await import('../src/game/d2screens.ts');
      const lines = (D2Store.prototype as unknown as { lines: (ware: object, armed: boolean) => { text: string; color: string }[] }).lines;
      const store = { hud: { hoverNode: null }, text: { tapAgain: '' } };
      for (const [line, color] of [[missing, 'purple'], [kept, 'grey']] as const) {
        const ware = { item: shako(), cls: 'necromancer', level: 60, collection: line, cost: 100, canBuy: true };
        expect(lines.call(store, ware, false).find((l) => l.text === line.text)?.color, line.text).toBe(color);
      }
    });
  });

  test('both lines and IN MY COLLECTION, with its hint, in Korean', () => {
    const korean = ko as Record<string, string>;
    for (const text of [NOT_IN_COLLECTION, IN_COLLECTION, RULE_NAMES.collected, 'A second copy may roll better than the one kept']) {
      expect(korean[text], text).toMatch(/[가-힣]/);
    }
  });
});

describe("the floor's marker (pickups.ts)", () => {
  /** A floor whose Uniques tab is `save`'s, its filter IN MY COLLECTION at `collected` (Game.loot and Game.lacks). */
  function makeWorld(save: Save, collected?: 'hide' | 'sell') {
    const placeholder = () => new Texture({ source: Texture.WHITE.source });
    return {
      difficulty: 'normal',
      time: 0,
      player: newPlayer('paladin', {} as HeroView),
      pickups: [],
      events: [],
      carry: () => true,
      loot: (item: Item) => lootAction(collected ? { collected } : {}, item, true, keptOne(save, item)),
      lacks: (item: Item) => lacks(save, item),
      reaching: null,
      layer: new Container(),
      art: { gems: [], pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() }, items: null, anims: {}, missiles: {} },
      view: { halfW: 400, halfH: 300 },
    } as unknown as World;
  }
  const marks = (world: World) => world.pickups.filter((p) => p.item).map((p) => [p.item!.name, !!p.missing, (p.label as unknown as { marked: boolean }).marked]);

  test('only a unique or a set item the tab lacks is marked: not a twin of one kept, a magic item or the Codex', () => {
    const save = {} as Save;
    keepUnique(save, unique('Nagelring'));
    const world = makeWorld(save);
    for (const [i, item] of [shako(), lidless(), unique('Nagelring'), magic, codexItem()].entries()) layItem(world, item, i * 60, 0);
    expect(marks(world)).toEqual([
      ['Harlequin Crest', true, true],
      ["Tal Rasha's Lidless Eye", true, true],
      ['Nagelring', false, false],
      ['Fine Ring', false, false],
      [codexItem().name, false, undefined],
    ]);
  });

  test('the marker goes the moment one is kept, and comes back as it is taken off (refilterFloor)', () => {
    const save = {} as Save;
    const world = makeWorld(save);
    layItem(world, shako(), 0, 0);
    // One she dropped herself is marked too: the tab lacks it all the same.
    layItem(world, lidless(), 60, 0, true);
    const [first, second] = world.pickups.map((p) => p.label);
    const at = [first!.x, first!.y];
    const kept = shako();
    keepUnique(save, kept);
    refilterFloor(world);
    expect(marks(world)).toEqual([
      ['Harlequin Crest', false, false],
      ["Tal Rasha's Lidless Eye", true, true],
    ]);
    // A new label in the old one's place, which is freed; the unchanged one stays.
    expect(world.pickups[0].label).not.toBe(first);
    expect(first!.destroyed).toBe(true);
    expect(world.pickups[1].label).toBe(second);
    expect([world.pickups[0].label!.x, world.pickups[0].label!.y, world.pickups[0].label!.visible]).toEqual([...at, true]);
    takeUnique(save, kept);
    refilterFloor(world);
    expect(marks(world)[0]).toEqual(['Harlequin Crest', true, true]);
  });

  test('a twin IN MY COLLECTION hides stays nameless once one is kept, and named again once taken off', () => {
    const save = {} as Save;
    const world = makeWorld(save, 'hide');
    layItem(world, shako(), 0, 0);
    expect(world.pickups[0].label!.visible).toBe(true);
    const kept = shako();
    keepUnique(save, kept);
    refilterFloor(world);
    expect([world.pickups[0].loot, world.pickups[0].label!.visible, world.pickups[0].missing]).toEqual(['hide', false, undefined]);
    takeUnique(save, kept);
    refilterFloor(world);
    expect([world.pickups[0].loot, world.pickups[0].missing]).toEqual([undefined, true]);
  });
});
