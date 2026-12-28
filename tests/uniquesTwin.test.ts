// HOR-3135: a twin of a unique or set item kept on the stash's Uniques tab, put down on the tab, swapped the kept one
// into the hand unseen. The click then went on to the stash's node, whose click from the last regular tab drawn put the
// kept one down on that tab's grid and swapped what lay at that cell into the hand; closing the stash put whatever was
// left in the hand into the inventory or a stash tab. Players read it as lost. Every path now refuses the twin as
// Ctrl-click did: the hero's "I can't" and "You have kept one already", the twin in the hand, nothing else moved.
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { loadSave, putBack, type Save } from '../src/game/meta.ts';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { StashPage } from '../src/game/itemGrid.ts';

const spoken: string[] = [];
vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  speak: (_cls: string, moment: string) => void spoken.push(moment),
  itemSound: () => {},
}));

const KEY = 'd2-survivors/save/v1';
const TWIN = 'You have kept one already';
const unique = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 20, 85);
const magic = () => ({ id: `magic${Math.random()}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [] }) as unknown as Item;
const at = (item: Item, x: number, y: number) => Object.assign(item, { at: { x, y } });

type Bare = Record<string, unknown> & { gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions };
let make: (save: Save, tab: StashPage) => { actions: CharacterActions; notices: string[]; refreshed: () => number };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  make = (save, tab) => {
    const notices: string[] = [];
    let refreshes = 0;
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, { save, camp: true, stashTab: tab, hud: { banner: (t: string) => notices.push(t), refuse: (t: string) => notices.push(t) } });
    return { actions: game.gearActions('amazon', () => refreshes++, true), notices, refreshed: () => refreshes };
  };
});
beforeEach(() => void (spoken.length = 0));

/** A save with `kept` on the Uniques tab, `twin` in the hand off the inventory, and a ring on the shared tab. */
function twinInHand() {
  localStorage.removeItem(KEY);
  const [kept, twin, ring] = [unique('Harlequin Crest'), unique('Harlequin Crest'), at(magic(), 0, 0)];
  const save: Save = { ...loadSave('amazon'), uniques: [kept], stashTabs: { shared1: [ring] } };
  save.cursor = { item: twin, cls: 'amazon', from: { grid: 'inventory', x: 3, y: 1 } };
  return { save, kept, twin, ring };
}

describe('a twin put down on the Uniques tab (HOR-3135)', () => {
  test("on its kept card, another category's page or an empty card: refused, in the hand, the kept one on the tab", () => {
    // Every click on the list asks keepHeld, wherever on it (character.ts uniquesView): its card, another page, a gap.
    const { save, kept, twin, ring } = twinInHand();
    const { actions, notices, refreshed } = make(save, 'uniques');
    actions.keepHeld!();
    expect(notices).toEqual([TWIN]);
    expect(spoken).toEqual(['impossible']);
    expect(save.cursor?.item).toBe(twin);
    expect(save.uniques).toEqual([kept]);
    expect(save.stashTabs.shared1).toEqual([ring]);
    expect(save.inventoryByClass.amazon ?? []).toEqual([]);
    expect(refreshed()).toBe(0);
  });

  test('closing the stash with the twin still in hand puts it back where it came from, nothing lost', () => {
    const { save, kept, twin } = twinInHand();
    make(save, 'uniques').actions.keepHeld!();
    putBack(save);
    expect(save.cursor).toBeUndefined();
    expect(save.uniques).toEqual([kept]);
    expect(save.inventoryByClass.amazon).toEqual([twin]);
    expect(twin.at).toEqual({ x: 3, y: 1 });
  });

  test('one whose place is free still goes in, and the hand is empty', () => {
    const { save, kept } = twinInHand();
    const windforce = unique('Windforce');
    save.cursor = { item: windforce, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } };
    const { actions, notices, refreshed } = make(save, 'uniques');
    actions.keepHeld!();
    expect(notices).toEqual([]);
    expect(save.cursor).toBeUndefined();
    expect(save.uniques).toEqual([kept, windforce]);
    expect(refreshed()).toBe(1);
  });

  test('the kept one picked up off the tab goes back into its place', () => {
    const { save, kept } = twinInHand();
    delete save.cursor;
    const { actions } = make(save, 'uniques');
    actions.pickUp(kept, { uniques: true });
    expect(save.uniques).toBeUndefined();
    actions.keepHeld!();
    expect(save.cursor).toBeUndefined();
    expect(save.uniques).toEqual([kept]);
  });

  test("anything else stays in the hand with the hero's \"I can't\"", () => {
    const { save, kept } = twinInHand();
    const ring = magic();
    save.cursor = { item: ring, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } };
    const { actions, notices } = make(save, 'uniques');
    actions.keepHeld!();
    expect(notices).toEqual(['Only unique and set items go there']);
    expect(spoken).toEqual(['impossible']);
    expect(save.cursor?.item).toBe(ring);
    expect(save.uniques).toEqual([kept]);
  });
});

describe('a twin Ctrl-clicked in from the inventory (HOR-3135)', () => {
  test("refused with the hero's \"I can't\", left in the inventory", () => {
    const { save, kept, twin } = twinInHand();
    delete save.cursor;
    save.inventoryByClass.amazon = [at(twin, 3, 1)];
    const { actions, notices } = make(save, 'uniques');
    actions.toStash!(twin);
    expect(notices).toEqual([TWIN]);
    expect(spoken).toEqual(['impossible']);
    expect(save.inventoryByClass.amazon).toEqual([twin]);
    expect(save.uniques).toEqual([kept]);
  });
});

// The screen's clicks (character.ts): a mouse's, a finger's tap and the pad's A (padFocus.ts click, a click event at its
// cursor) all reach the list's click, then bubble to the stash's node.
describe("a click on the Uniques tab never acts on a regular tab's grid (HOR-3135)", () => {
  const screen = new TextDecoder().decode(readFileSync('src/game/character.ts'));
  const body = (name: string) => {
    const start = screen.indexOf(`\nfunction ${name}(`);
    expect(start).toBeGreaterThan(0);
    return screen.slice(start, screen.indexOf('\n}\n', start));
  };

  test("the tab lets go of the stash node's grid click, which the last regular tab drawn had left there", () => {
    // gridView sets the node's click, putting the item in hand down at the cell under the pointer: the stash's node is
    // the same for every tab, so without this the Uniques tab's clicks went on to the last regular tab's grid.
    expect(body('gridView')).toContain('node.onclick = (e) => {');
    expect(body('uniquesView')).toContain('node.onclick = null;');
    // With an item in hand the list's click is its own.
    expect(body('uniquesView')).toMatch(/onScreen\.list\.onclick = \(e\) => \{\n\s+const item = hand\.item;\n\s+if \(!item\) return;\n\s+e\.stopPropagation\(\);/);
  });

  test("a pad's A is a click event at its cursor, bubbling as a mouse's and a finger's do", () => {
    const pad = new TextDecoder().decode(readFileSync('src/game/padFocus.ts'));
    expect(pad).toContain("hit.dispatchEvent(new MouseEvent('click', { ...at, button: 0, detail: 1 }));");
    expect(pad).toContain('bubbles: true');
  });
});
