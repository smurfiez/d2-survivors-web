// HOR-8875: on the desktop, the "+N" rise over the inventory's gold box played again and again on opening the stash or
// an NPC, sometimes over earlier ones, after many runs in a row. Each deposit's rise (d2hud.ts goldArrives) went away only
// on its CSS animation's end. A browser plays no animation while its window is closed (display: none): a window shut
// before the rise had played cancelled it, and the rise stayed, to play again, over the next one, each time the window
// opened. Now a cancelled rise goes, and a new one takes the place of any still standing. Played on stand-in nodes.
import { afterEach, expect, test, vi } from 'vitest';
import { D2Hud } from '../src/game/d2hud.ts';

/** As much of an element as goldArrives touches. */
class FakeNode {
  id = '';
  className = '';
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  parent: FakeNode | null = null;
  children: FakeNode[] = [];
  private listeners: { type: string; fn: () => void }[] = [];
  append(...nodes: FakeNode[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  after(node: FakeNode) {
    const parent = this.parent!;
    node.parent = parent;
    parent.children.splice(parent.children.indexOf(this) + 1, 0, node);
  }
  remove() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  addEventListener(type: string, fn: () => void) {
    this.listeners.push({ type, fn });
  }
  dispatch(type: string) {
    for (const l of this.listeners) if (l.type === type) l.fn();
  }
}

afterEach(() => vi.unstubAllGlobals());

function hud() {
  vi.stubGlobal('document', { createElement: () => new FakeNode() });
  // The count runs on frames; none come here.
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const inventory = new FakeNode();
  const box = new FakeNode();
  inventory.append(box);
  const self = { inventoryGold: box, canvas: () => new FakeNode(), printGold: () => {} };
  const arrive = (amount: number, total: number) => (D2Hud.prototype.goldArrives as (amount: number, total: number) => void).call(self, amount, total);
  const rises = () => inventory.children.filter((node) => node.id === 'gold-arrives');
  return { arrive, rises };
}

test("a rise the closed window cancelled doesn't stay to play again (HOR-8875)", () => {
  const { arrive, rises } = hud();
  arrive(1200, 5000);
  expect(rises()).toHaveLength(1);
  // The window closed before it had played: the browser cancels its animation.
  rises()[0].dispatch('animationcancel');
  expect(rises()).toHaveLength(0);
});

test('a new deposit\'s rise takes the place of one still standing, never over it (HOR-8875)', () => {
  const { arrive, rises } = hud();
  arrive(1200, 5000);
  arrive(800, 5800);
  expect(rises()).toHaveLength(1);
  // One that played out goes, as before.
  rises()[0].dispatch('animationend');
  expect(rises()).toHaveLength(0);
});
