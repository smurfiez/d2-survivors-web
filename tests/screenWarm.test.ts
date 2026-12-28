// HOR-7961: opening the inventory or an NPC's window hitched on the web. Each open built every item's picture as an
// <img> the page might not have loaded yet (they filled in after the panel was up), checked each item's rolls for the
// first time (saveCheck.ts itemFault), and drew the stats panel's ~40 text canvases afresh. Now the pictures and the
// checks are done ahead (itemWarm.ts) and a panel's lines that didn't change keep their canvases (textRecycle.ts). Only
// the work is done ahead, never the answer: an item moved, sold or socketed shows its new state at once.
import { describe, expect, test } from 'vitest';
import type { ItemIcon } from '../src/game/itemArt.ts';
import { iconsOf, ItemWarmer, type WarmArt, type WarmPage } from '../src/game/itemWarm.ts';
import { rollItem, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { TextRecycler } from '../src/game/textRecycle.ts';
import { ITEM_STATS } from './fixtures.ts';

/** A stand-in canvas: where it is is all the recycler asks. */
interface Node {
  id: number;
  isConnected: boolean;
  inPanel: boolean;
}

describe("a panel's text canvases kept from one draw to the next (HOR-7961)", () => {
  let made = 0;
  const make = () => ({ id: ++made, isConnected: false, inPanel: false });
  /** A draw's canvases put on screen in the panel, as replaceChildren does at its end. */
  const shown = (nodes: Node[]) => nodes.forEach((n) => Object.assign(n, { isConnected: true, inPanel: true }));
  const recycler = () => new TextRecycler<Node>((n) => n.inPanel);

  test('a line printed again takes the last draw\'s canvas; a changed line draws a new one', () => {
    const texts = recycler();
    const first = texts.draw(() => [texts.take('Strength|10', make), texts.take('Dexterity|25', make), texts.take('Life|85', make)]);
    shown(first);
    const second = texts.draw(() => [texts.take('Strength|10', make), texts.take('Dexterity|25', make), texts.take('Life|90', make)]);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
    // The value went up: drawn new, never the old number.
    expect(second[2]).not.toBe(first[2]);
    expect(second[2].id).toBeGreaterThan(first[2].id);
  });

  test('a canvas goes to one place in a draw: two boxes printing the same line get two', () => {
    const texts = recycler();
    const first = texts.draw(() => [texts.take('0', make), texts.take('0', make)]);
    shown(first);
    const second = texts.draw(() => [texts.take('0', make), texts.take('0', make), texts.take('0', make)]);
    expect(new Set(second).size).toBe(3);
    expect(second.slice(0, 2)).toEqual(first);
  });

  test('a canvas moved out of the panel since is left where it is', () => {
    const texts = recycler();
    const [line] = texts.draw(() => [texts.take('Gold|500', make)]);
    // On screen elsewhere now (another node took it): not the panel's to take back.
    Object.assign(line, { isConnected: true, inPanel: false });
    const [again] = texts.draw(() => [texts.take('Gold|500', make)]);
    expect(again).not.toBe(line);
  });

  test('only a draw reuses, and what a draw left out is let go of', () => {
    const texts = recycler();
    const [a] = texts.draw(() => [texts.take('a', make)]);
    expect(texts.take('a', make)).not.toBe(a);
    // A draw without 'a' lets it go: the next draw with 'a' draws it new.
    texts.draw(() => texts.take('b', make));
    const [later] = texts.draw(() => [texts.take('a', make)]);
    expect(later).not.toBe(a);
  });

  test('a draw inside a draw (a page turned as it draws) is the same draw', () => {
    const texts = recycler();
    const first = texts.draw(() => [texts.take('x', make), texts.draw(() => texts.take('x', make))]);
    expect(first[0]).not.toBe(first[1]);
    shown(first);
    const second = texts.draw(() => [texts.take('x', make), texts.take('x', make)]);
    expect(new Set([...second, ...first]).size).toBe(2);
  });
});

/** A page whose loads, idle time and checks are counted, the idle work run when asked (`idleNow`). */
function fakePage(left = () => 10) {
  const loads: string[] = [];
  const checks: Item[] = [];
  const idles: ((left: () => number) => void)[] = [];
  const page: WarmPage = {
    load: (url) => (loads.push(url), { url }),
    idle: (work) => void idles.push(work),
    check: (item) => void checks.push(item),
  };
  const idleNow = () => {
    while (idles.length) idles.shift()!(left);
  };
  return { page, loads, checks, idles, idleNow };
}

const icon = (name: string): ItemIcon => ({ url: `/d2/items/${name}.png`, width: 28, height: 28 });
const ART: WarmArt = {
  icon: (item) => icon(item.base.toLowerCase().replace(/\W/g, '')),
  socket: icon('gemsocket'),
  rune: (rune) => icon(`rune-${rune.toLowerCase()}`),
};
const item = (id: string, base: string, extra: Partial<Item> = {}): Item =>
  ({ id, base, type: 'armor', rarity: 'magic', name: base, level: 10, mods: [], ...extra }) as Item;

describe("an item's picture and check made ready before the screen opens (HOR-7961)", () => {
  test('a picked-up item: its picture loads at once, its check waits for idle time', () => {
    const { page, loads, checks, idleNow } = fakePage();
    const warmer = new ItemWarmer(page);
    const armor = item('a', 'Quilted Armor');
    warmer.warm([armor], ART);
    expect(loads).toEqual(['/d2/items/quiltedarmor.png']);
    expect(checks).toEqual([]);
    idleNow();
    expect(checks).toEqual([armor]);
    expect(warmer.pending).toBe(0);
  });

  test('warmed twice before its check, an item is checked once; its picture loads once', () => {
    const { page, loads, checks, idleNow } = fakePage();
    const warmer = new ItemWarmer(page);
    const armor = item('a', 'Quilted Armor');
    warmer.warm([armor, null, undefined], ART);
    warmer.warm([armor], ART);
    idleNow();
    expect(checks).toEqual([armor]);
    expect(loads).toHaveLength(1);
  });

  test("socketed since: its jewel's picture loads and it's checked again", () => {
    const { page, loads, checks, idleNow } = fakePage();
    const warmer = new ItemWarmer(page);
    const helm = item('h', 'Helm', { sockets: 2, socketed: [] });
    warmer.warm([helm], ART);
    idleNow();
    expect(loads).toEqual(['/d2/items/helm.png', '/d2/items/gemsocket.png']);
    helm.socketed = [item('j', 'Jewel', { type: 'jewel' })];
    expect(iconsOf(helm, ART).map((i) => i.url)).toEqual(['/d2/items/helm.png', '/d2/items/jewel.png', '/d2/items/gemsocket.png']);
    warmer.warm([helm], ART);
    idleNow();
    expect(loads).toContain('/d2/items/jewel.png');
    expect(checks).toEqual([helm, helm]);
  });

  test('a page never idle still gets through them: at least one each time it asks', () => {
    const { page, checks, idles } = fakePage(() => 0);
    const warmer = new ItemWarmer(page);
    warmer.warm([item('a', 'Cap'), item('b', 'Cap'), item('c', 'Cap')], ART);
    let rounds = 0;
    while (idles.length && rounds < 10) {
      idles.shift()!(() => 0);
      rounds++;
    }
    expect(checks).toHaveLength(3);
    expect(rounds).toBe(3);
  });

  test('the latest pictures are kept, the oldest let go of', () => {
    const { page, loads } = fakePage();
    const warmer = new ItemWarmer(page, 2);
    warmer.hold('a');
    warmer.hold('b');
    // 'a' asked again: the latest now, so 'b' goes when 'c' comes.
    warmer.hold('a');
    warmer.hold('c');
    expect([...warmer.held.keys()]).toEqual(['a', 'c']);
    expect(loads).toEqual(['a', 'b', 'c']);
  });

  test('without a page (Node, the balance harness) nothing is done', () => {
    const warmer = new ItemWarmer(null);
    warmer.warm([item('a', 'Cap')], ART);
    warmer.hold('x');
    expect(warmer.pending).toBe(0);
    expect(warmer.held.size).toBe(0);
  });

  test("a check done ahead is never the answer kept: an item changed since shows its fault at once", () => {
    useItemStats(ITEM_STATS);
    try {
      const { page, idleNow } = fakePage();
      const warmer = new ItemWarmer({ ...page, check: (it) => void itemFault(it) });
      const drop = rollItem(30, 0, { minRarity: 'magic', difficulty: 'normal' });
      warmer.warm([drop], null);
      idleNow();
      expect(itemFault(drop)).toBeNull();
      // Edited past what it rolls (a save editor's): the screen asks again and sees it.
      drop.mods[0].value = 99_999;
      expect(itemFault(drop)).not.toBeNull();
    } finally {
      useItemStats(null);
    }
  });
});
