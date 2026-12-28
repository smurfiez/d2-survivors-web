// HOR-1256: an evolution's icon wears a gold frame (style.css .skill-icon.evolved) wherever D2's HUD draws a skill's
// icon, and its base learned again beside it (HOR-1073) doesn't. Five evolutions wear their base's own D2 icon (Passion
// Zeal's, Herald of Zakarum Charge's, Zakarum's Hand Blessed Hammer's, Widowmaker Guided Arrow's, Lacerator Double
// Throw's), so a Paladin's bar showed Zeal and Charge twice (a player's report, 20 Oct). Drawn by the HUD's own
// methods (d2hud.ts) on a few stand-in DOM nodes: the control panel's skill buttons, the strip and the skill popup,
// the skill tree, the level-up's slots and its cards.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { classPassives, kitFor, ROSTER, type SkillId } from '../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS, type ClassName } from '../src/game/classes/kit.ts';
import { D2Hud } from '../src/game/d2hud.ts';
import type { LoadoutSlot } from '../src/game/hud.ts';
import type { PassiveId } from '../src/game/types.ts';
import type { OfferStatus } from '../src/game/upgrades.ts';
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
type Hud = Record<string, unknown> & { [method: string]: any };

/** A D2Hud with nothing but what drawing the build's icons needs, `cls` playing and holding `loadout`. */
function hudFor(cls: ClassName, loadout: LoadoutSlot[] = []): Hud {
  const hud: Hud = {
    ui: fakeUi(),
    last: { cls, loadout, slots: { skills: 6, passives: 6 } },
    picked: null,
    treeView: new FakeNode(),
    levelUpSlots: new FakeNode(),
    levelUpWhy: new FakeNode(),
    canvas: () => new FakeNode(),
    hover: () => {},
    hideHover: () => {},
    restable: () => {},
  };
  for (const name of ['icon', 'catalystBadge', 'slotIcon', 'slotRow', 'setSkillButton', 'renderTree', 'useTreeKit', 'offerStatus', 'choiceIcon']) hud[name] = proto[name];
  hud.useTreeKit(kitFor(cls));
  return hud;
}

const skill = (id: SkillId, level = 1): LoadoutSlot => ({ kind: 'skill', id, level, bonus: 0, cooldown: 0, catalyst: null, rested: false });
const passive = (id: PassiveId, level = 1): LoadoutSlot => ({ kind: 'passive', id, level, bonus: 0, cooldown: 0 });

/** The player's Paladin: each evolution in its base's slot, then the bases learned again beside them (HOR-1073). */
const PAIRS: [base: SkillId, evolution: SkillId][] = [
  ['zeal', 'fanaticZeal'],
  ['charge', 'holyCharge'],
  ['blessedHammer', 'hammerOfZakarum'],
];
const PALADIN = [...PAIRS.map(([, evolution]) => skill(evolution)), ...PAIRS.map(([base]) => skill(base, 3)), passive('might', 3), passive('vigor', 2), passive('concentration', 2)];

const framed = (icon: FakeNode) => icon.classList.contains('evolved');
/** Each slot's icon, by the skill it shows, in a row the HUD drew (slotRow, offerStatus). */
const iconsOf = (row: FakeNode, ids: string[]) => new Map(row.children.slice(0, ids.length).map((slot, i) => [ids[i], slot.children[0]]));

describe("an evolution's icon is framed, its base's learned again beside it isn't (HOR-1256)", () => {
  test("the control panel's skill buttons: Passion on the left, Zeal learned again on the right", () => {
    const hud = hudFor('paladin', PALADIN);
    const [left, right] = [new FakeNode(), new FakeNode()];
    hud.setSkillButton(left, skill('fanaticZeal'));
    hud.setSkillButton(right, skill('zeal', 3));
    expect(framed(left.children[0])).toBe(true);
    expect(framed(right.children[0])).toBe(false);
    // Under the cooldown's shutter, the button's last child as setShutter finds it.
    expect(left.lastElementChild?.className).toBe('shutter');
  });

  test('the strip and the skill popup: the three evolutions, not their bases nor the passives', () => {
    const hud = hudFor('paladin', PALADIN);
    const skills = PALADIN.filter((slot) => slot.kind === 'skill').map((slot) => slot.id);
    const icons = iconsOf(hud.slotRow(PALADIN, 'skill'), skills);
    for (const [base, evolution] of PAIRS) {
      expect(framed(icons.get(evolution)!), evolution).toBe(true);
      expect(framed(icons.get(base)!), base).toBe(false);
    }
    const passives = iconsOf(hud.slotRow(PALADIN, 'passive'), ['might', 'vigor', 'concentration']);
    for (const [id, icon] of passives) expect(framed(icon), id).toBe(false);
  });

  test("the skill tree: each evolution's slot, learned or not, and no base's", () => {
    const hud = hudFor('paladin', PALADIN);
    const page = SKILLS.zeal.tree;
    const tree = new FakeNode();
    hud.renderTree([], () => {}, page, tree, new FakeNode());
    // The tree's slots in the order renderTree lays them: treeSlots', on the page.
    const ids = [...(hud.treeSlots as Map<string, { page: number }>)].filter(([, at]) => at.page === page).map(([id]) => id);
    const slots = tree.children.filter((node) => node.classList.contains('tree-slot'));
    expect(slots.length).toBe(ids.length);
    const icons = new Map(ids.map((id, i) => [id, slots[i].children[0]]));
    for (const [base, evolution] of PAIRS) {
      expect(framed(icons.get(evolution)!), evolution).toBe(true);
      expect(framed(icons.get(base)!), base).toBe(false);
    }
    // Exile isn't held: its slot shows it unlearned, framed all the same.
    expect(icons.has('exile')).toBe(true);
    expect(framed(icons.get('exile')!)).toBe(true);
  });

  test("the level-up's slots and its cards", () => {
    const hud = hudFor('paladin', PALADIN);
    const skills = PALADIN.filter((slot) => slot.kind === 'skill').map((slot) => slot.id as SkillId);
    const status: OfferStatus = {
      skills,
      catalysts: skills.map(() => null),
      rested: skills.map(() => false),
      passives: ['might', 'vigor', 'concentration'],
      complete: false,
      slots: { skills: 6, passives: 6 },
      why: [],
    };
    hud.offerStatus(status);
    // The skills' group: their count, then their row (HOR-1080).
    const icons = iconsOf((hud.levelUpSlots as FakeNode).children[0].children[1], skills);
    for (const [base, evolution] of PAIRS) {
      expect(framed(icons.get(evolution)!), evolution).toBe(true);
      expect(framed(icons.get(base)!), base).toBe(false);
    }
    // A card for Zeal learned again, and a +1 to its tree wearing a held skill's icon, Passion's, as the bar shows it.
    expect(framed(hud.choiceIcon({ key: 'skill:zeal' }))).toBe(false);
    expect(framed(hud.choiceIcon({ key: `tree:${SKILLS.zeal.tree}`, icon: 'fanaticZeal' }))).toBe(true);
    expect(framed(hud.choiceIcon({ key: 'passive:might' }))).toBe(false);
  });

  test('every class: each evolution, and only an evolution, wears the frame', () => {
    for (const { id: cls } of ROSTER) {
      const kit = kitFor(cls)!;
      const hud = hudFor(cls);
      for (const id of Object.keys(kit.skills) as SkillId[]) expect(framed(hud.icon(id)), `${cls}/${id}`).toBe(!!SKILLS[id].evolved);
      for (const id of [...classPassives(kit), ...SHARED_PASSIVE_IDS] as PassiveId[]) expect(framed(hud.icon(id)), `${cls}/${id}`).toBe(false);
    }
  });

  test("so an evolution that wears its base's D2 icon reads apart from the base", () => {
    // Every class's base and evolution that share an icon (ICONS): Passion and Zeal, Widowmaker and Guided Arrow...
    const shared = ROSTER.flatMap(({ id: cls }) =>
      (Object.keys(kitFor(cls)!.skills) as SkillId[]).flatMap((base) => {
        const into = SKILLS[base].evolution?.into as SkillId | undefined;
        return into && ICONS[into] === ICONS[base] ? [[cls, base, into] as const] : [];
      }),
    );
    expect(shared.length).toBeGreaterThan(0);
    for (const [cls, base, into] of shared) {
      const hud = hudFor(cls);
      expect([framed(hud.icon(into)), framed(hud.icon(base))], `${cls}: ${into} beside ${base}`).toEqual([true, false]);
    }
  });
});

describe("style.css's frame (HOR-1256)", () => {
  const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
  const rule = (selector: string) => css.match(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[2];

  test("is drawn in D2's unique gold, the colour the evolutions' names are in", () => {
    expect(rule('.skill-icon.evolved')).toMatch(/var\(--unique\)/);
    expect(css).toMatch(/--unique:\s*#c7b377;/);
  });

  test("a full build's level-up slots light their rows, not each icon, so a gold edge on an icon stays an evolution's", () => {
    expect(/#level-up-slots\.complete \.skill-icon/.test(css)).toBe(false);
    expect(rule('.d2ui #level-up-slots.complete .slot-row')).toMatch(/var\(--unique\)/);
  });
});
