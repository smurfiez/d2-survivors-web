// HOR-4139, the owner (29 Oct): "can we add that banished are with a red X on the skill tree?" A skill or passive the
// hero has banished, an evolution among them, wears a red X over its icon on the skill tree (style.css .banish-x), and
// its hover says so, and how long it holds: an evolution until her next re-draft (HOR-4849), any other card until the
// run ends or goes on past Baal. Drawn by the HUD's own renderTree on stand-in DOM nodes, as tests/evolvedIcon.test.ts draws it.
import { beforeEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { HoverLine } from '../src/game/cardLayout.ts';
import { D2Hud } from '../src/game/d2hud.ts';
import ko from '../src/game/lang/ko.json';
import { ICONS } from '../src/game/ui.ts';

/** As much of an element as the HUD's drawing touches. */
class FakeNode {
  children: FakeNode[] = [];
  style: Record<string, any> = { setProperty: (name: string, value: string) => void (this.style[name] = value) };
  dataset: Record<string, string> = {};
  private classes = new Set<string>();
  classList = {
    add: (...names: string[]) => names.forEach((name) => this.classes.add(name)),
    remove: (...names: string[]) => names.forEach((name) => this.classes.delete(name)),
    toggle: (name: string, force?: boolean) => {
      const on = force ?? !this.classes.has(name);
      if (on) this.classes.add(name);
      else this.classes.delete(name);
      return on;
    },
    contains: (name: string) => this.classes.has(name),
  };
  get className() {
    return [...this.classes].join(' ');
  }
  set className(value: string) {
    this.classes = new Set(value.split(/\s+/).filter(Boolean));
  }
  append(...nodes: FakeNode[]) {
    this.children.push(...nodes);
  }
  replaceChildren(...nodes: FakeNode[]) {
    this.children = nodes;
  }
  addEventListener() {}
  get firstElementChild(): FakeNode | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): FakeNode | null {
    return this.children.at(-1) ?? null;
  }
}

beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => new FakeNode() });
});

/** ui.json's skill icons, one frame each D2 skill ICONS names (none on a class's D2 tree slots: layoutTree finds them room). */
function fakeUi() {
  const names = [...new Set(Object.values(ICONS).filter(Boolean)), 'Attack'];
  const skills = Object.fromEntries(names.map((name, i) => [name, { sheet: 'icons', frame: 2 * i, page: 0, row: 0, column: 0 }]));
  return {
    manifest: { skillIcons: { size: 48, sheets: { icons: { file: 'ui/icons.png', columns: 10, count: 2 * names.length } }, skills }, itemIcons: {}, classTrees: {} },
    fonts: {},
    colors: {},
  };
}

const proto = D2Hud.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;

test("a banished skill and a banished evolution wear the red X and say so, each how long; the rest don't", () => {
  const hovers = new Map<FakeNode, () => HoverLine[]>();
  const hud: Record<string, any> = {
    ui: fakeUi(),
    last: { cls: 'necromancer', loadout: [{ kind: 'skill', id: 'ironGolem', level: 8, bonus: 0, cooldown: 0, catalyst: null, rested: false }], banished: new Set(['skill:fireGolem', 'skill:clayGolem']) },
    picked: null,
    treeView: new FakeNode(),
    canvas: () => new FakeNode(),
    hover: (node: FakeNode, lines: () => HoverLine[]) => hovers.set(node, lines),
    hideHover: () => {},
    restable: () => {},
    slotLines: () => [],
    unlearnedLines: () => [],
  };
  for (const name of ['icon', 'renderTree', 'useTreeKit']) hud[name] = proto[name];
  hud.useTreeKit(kitFor('necromancer'));
  const page = SKILLS.fireGolem.tree;
  const tree = new FakeNode();
  hud.renderTree([], () => {}, page, tree, new FakeNode());
  const ids = [...(hud.treeSlots as Map<string, { page: number }>)].filter(([, at]) => at.page === page).map(([id]) => id);
  const slots = new Map(ids.map((id, i) => [id, tree.children.filter((node) => node.classList.contains('tree-slot'))[i]]));
  const crossed = (id: string) => slots.get(id)!.children.some((child) => child.classList.contains('banish-x'));
  expect([crossed('fireGolem'), crossed('clayGolem'), crossed('ironGolem'), crossed('bloodGolem')]).toEqual([true, true, false, false]);
  const says = (id: string) => hovers.get(slots.get(id)!)!().flatMap((line) => (line.color === 'red' && line.text.startsWith('Banished') ? [line.text] : []));
  const evolution = 'Banished until your next re-draft';
  const run = 'Banished until this run ends or goes on past Baal';
  expect([says('fireGolem'), says('clayGolem'), says('ironGolem')]).toEqual([[evolution], [run], []]);
  for (const line of [evolution, run]) expect((ko as Record<string, string>)[line]).toBeTruthy();
});

test("the X is red, corner to corner over the icon", () => {
  const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
  expect(css).toMatch(/\.tree-slot \.banish-x::before,\s*\.tree-slot \.banish-x::after \{[^}]*background: #c83a2a;[^}]*rotate\(45deg\)/);
});
