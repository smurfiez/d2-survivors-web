// The Gems tab's screen pieces (2027-01-02): its label and note, the plain stash's tab and Collect gems button, and the
// Game's collectGems action, refusal line and stash view's jewel count.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { INVENTORY, STASH_PAGES, STASH_TABS, type StashPage } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { JEWEL, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { STASH_TAB_LABELS, STASH_TAB_NOTES, plainStashTabs, stashCollectChoice, stashNotePage, type CharacterActions, type StashView } from '../src/game/character.ts';
import { COLLECT_GEMS_BUTTON, GEMS_NONE, GEMS_TAB_FULL, GEMS_TAB_NOTE, collectGemsLine, collectGemsTapAgain, collectedGemsLine } from '../src/game/gemsTab.ts';
import { STASH_TAB_RECTS } from '../src/game/d2hud.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  speak: () => {},
  itemSound: () => {},
}));

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
afterAll(() => useItemStats(null));

const CLS = 'sorceress' as const;
let ids = 0;
const jewel = (x: number, y: number): Item =>
  ({ id: `gem${++ids}`, base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel', level: 30, mods: [{ stat: 'strength', value: 5 }], at: { x, y } }) as Item;
const ring = (x: number, y: number): Item =>
  ({ id: `ring${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [], at: { x, y } }) as Item;

class FakeEl {
  tag: string;
  children: FakeEl[] = [];
  dataset: Record<string, string> = {};
  classes = new Set<string>();
  className = '';
  textContent = '';
  title = '';
  onclick: ((e: unknown) => void) | null = null;
  classList = {
    toggle: (name: string, on?: boolean) => {
      const want = on === undefined ? !this.classes.has(name) : on;
      if (want) this.classes.add(name);
      else this.classes.delete(name);
    },
    add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]) => names.forEach((n) => this.classes.delete(n)),
    contains: (name: string) => this.classes.has(name),
  };
  constructor(tag: string) {
    this.tag = tag;
  }
  append(...children: FakeEl[]) {
    this.children.push(...children);
  }
  replaceChildren(...children: FakeEl[]) {
    this.children = children;
  }
  addEventListener() {}
  setAttribute(name: string, value: string) {
    (this as unknown as Record<string, string>)[name] = value;
  }
}

const view = (open: StashPage, gems = 0, collect = 0): StashView => ({
  open,
  tabs: Object.fromEntries(STASH_TABS.map((tab) => [tab, []])) as unknown as StashView['tabs'],
  uniques: new Map(),
  collect,
  gems,
});

describe('Gems tab labels, notes and plain stash buttons', () => {
  test('the tab is labelled Gems, has its jewels-only note, and sits before Uniques', () => {
    expect(STASH_TAB_LABELS.gems).toBe('Gems');
    expect(STASH_TAB_NOTES.gems).toBe(GEMS_TAB_NOTE);
    expect(GEMS_TAB_NOTE).toBe('Only jewels go here');
    expect(STASH_PAGES.indexOf('gems')).toBe(STASH_PAGES.indexOf('uniques') - 1);
  });

  test('on the Gems tab the big button is Collect gems, greys at 0 and calls collectGems; other tabs keep Collect and call collectAll', () => {
    vi.stubGlobal('document', { createElement: (tag: string) => new FakeEl(tag) });
    // Gems open with 2 jewels in the bag: button live, title says what it does, click calls collectGems.
    const node = new FakeEl('div');
    let gemsCalls = 0;
    let allCalls = 0;
    plainStashTabs(node as unknown as HTMLElement, view('gems', 2), () => {}, () => allCalls++, undefined, () => gemsCalls++);
    const tabs = node.children.filter((c) => c.dataset.stashTab);
    expect(tabs.map((c) => c.textContent)).toEqual([...STASH_PAGES.map((page) => STASH_TAB_LABELS[page])]);
    expect(tabs.some((c) => c.dataset.stashTab === 'gems' && c.textContent === 'Gems')).toBe(true);
    const collect = node.children.find((c) => c.className === 'stash-collect' || c.classes.has('stash-collect'))!;
    expect(collect.textContent).toBe('Collect gems');
    expect(collect.title).toBe(`${COLLECT_GEMS_BUTTON}: ${collectGemsLine(2)}`);
    expect(collect.classes.has('greyed')).toBe(false);
    collect.onclick!({ stopPropagation() {}, pointerType: 'mouse' });
    expect(gemsCalls).toBe(1);
    expect(allCalls).toBe(0);
    const sort = node.children.find((c) => c.dataset.sortGrid === 'gems');
    expect(sort).toBeDefined();

    // With no jewels in the bag the Collect gems button is greyed; a first touch tap asks for a second.
    const empty = new FakeEl('div');
    let emptyCalls = 0;
    plainStashTabs(empty as unknown as HTMLElement, view('gems', 0), () => {}, undefined, undefined, () => emptyCalls++);
    const grey = empty.children.find((c) => c.className === 'stash-collect')!;
    expect(grey.textContent).toBe('Collect gems');
    expect(grey.classes.has('greyed')).toBe(true);
    const dim = new FakeEl('div');
    plainStashTabs(dim as unknown as HTMLElement, view('gems', 3), () => {}, undefined, undefined, () => emptyCalls++);
    const two = dim.children.find((c) => c.className === 'stash-collect')!;
    two.onclick!({ stopPropagation() {}, pointerType: 'touch' });
    expect(two.textContent).toBe(collectGemsTapAgain(3));
    expect(emptyCalls).toBe(0);
    two.onclick!({ stopPropagation() {}, pointerType: 'touch' });
    expect(emptyCalls).toBe(1);

    // Another tab keeps Collect and its collectAll callback.
    const other = new FakeEl('div');
    let otherAll = 0;
    plainStashTabs(other as unknown as HTMLElement, view('shared1', 2, 4), () => {}, () => otherAll++, undefined, () => {});
    const collectAll = other.children.find((c) => c.className === 'stash-collect')!;
    expect(collectAll.textContent).toBe('Collect');
    expect(collectAll.title).toBe(`Put every missing one from your inventory in your collection: 4 items to put in`);
    collectAll.onclick!({ stopPropagation() {} });
    expect(otherAll).toBe(1);
    expect(other.children.some((c) => c.dataset.sortGrid === 'shared1')).toBe(true);
    expect(COLLECT_GEMS_BUTTON).toBe('Put every jewel from your inventory in the Gems tab');
  });
});

type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean, gear?: unknown) => CharacterActions;
  stashView: (cls: ClassName) => StashView;
};
let Game: { prototype: object };

beforeAll(async () => {
  useItemStats(tables);
  (globalThis as Record<string, unknown>).window ??= globalThis;
  Game = ((await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } }).Game;
});

function bare(save: Save, tab: StashPage = 'gems') {
  const notices: string[] = [];
  let refreshes = 0;
  const game = Object.create(Game.prototype) as Bare;
  const say = (t: string) => notices.push(t);
  Object.assign(game, { save, camp: true, stashTab: tab, hud: { banner: say, note: say, refuse: say, charLine: say } });
  return { game, notices, actions: game.gearActions(CLS, () => refreshes++, true), refreshes: () => refreshes };
}

function freshSave(): Save {
  const save = loadSave(CLS);
  save.inventoryByClass[CLS] = [];
  save.stashTabs = {};
  delete save.cursor;
  return save;
}

describe("the Game's Gems tab handlers", () => {
  let save: Save;
  beforeEach(() => (save = freshSave()));

  test('collectGems moves every jewel from the inventory, says how many, and leaves other gear', () => {
    const [a, b, c] = [jewel(0, 0), jewel(1, 0), ring(2, 0)];
    save.inventoryByClass[CLS] = [a, b, c];
    const { actions, notices, refreshes } = bare(save, 'gems');
    actions.collectGems!();
    expect(save.stashTabs.gems?.map((it) => it.id)).toEqual([a.id, b.id]);
    expect(save.inventoryByClass[CLS]).toEqual([c]);
    expect(notices).toEqual([collectedGemsLine(2)]);
    expect(refreshes()).toBe(1);

    // Nothing left to collect: refused with the empty line.
    actions.collectGems!();
    expect(notices.at(-1)).toBe(GEMS_NONE);
  });

  test('collectGems with the tab full refuses with No room in the Gems tab', () => {
    const full: Item[] = [];
    for (let i = 0; i < 120; i++) full.push(jewel(i % 10, Math.floor(i / 10)));
    save.stashTabs.gems = full;
    const gem = jewel(0, 0);
    save.inventoryByClass[CLS] = [gem];
    const { actions, notices } = bare(save, 'gems');
    actions.collectGems!();
    expect(notices).toEqual([GEMS_TAB_FULL]);
    expect(save.inventoryByClass[CLS]).toEqual([gem]);
  });

  test('putDown and toStash of a non-jewel on the Gems tab say Only jewels go here', () => {
    const item = ring(0, 0);
    save.inventoryByClass[CLS] = [item];
    const { actions, notices } = bare(save, 'gems');
    actions.pickUp(item, { grid: 'inventory', x: 0, y: 0 });
    actions.putDown('gems', { x: 0, y: 0 });
    expect(notices.at(-1)).toBe(GEMS_TAB_NOTE);
    expect(save.cursor?.item.id).toBe(item.id);
    actions.release();
    // Ctrl-click a non-jewel with Gems open: it goes to shared1 (the routed first shared tab), not refused.
    const before = notices.length;
    actions.toStash!(item);
    expect(save.stashTabs.shared1?.some((it) => it.id === item.id)).toBe(true);
    expect(save.stashTabs.gems ?? []).toEqual([]);
    expect(notices.length).toBe(before);
  });

  test('the phone Stash button with the Uniques tab open routes a jewel to Gems instead of refusing it there', () => {
    const gem = jewel(0, 0);
    save.inventoryByClass[CLS] = [gem];
    const { actions, notices } = bare(save, 'uniques');
    actions.pickUp(gem, { grid: 'inventory', x: 0, y: 0 });
    actions.moveHeld!();
    expect(save.stashTabs.gems?.map((it) => it.id)).toEqual([gem.id]);
    expect(save.cursor).toBeUndefined();
    expect(notices).toEqual([]);
  });

  test('the D2 panel stash layout and Collect choice: Gems is a wide tab, three wide tabs leave numbered tabs room, choices match the open tab', () => {
    expect(STASH_TAB_RECTS).toHaveLength(STASH_PAGES.length);
    const gemsRect = STASH_TAB_RECTS[STASH_PAGES.indexOf('gems')];
    expect(gemsRect.width).toBe(46);
    const numbered = STASH_PAGES.flatMap((page, i) => ('shared1 shared2 shared3 shared4 shared5 shared6'.split(' ').includes(page) ? [STASH_TAB_RECTS[i]] : []));
    expect(numbered.map((r) => r.width)).toEqual(Array(6).fill(18));
    const end = STASH_TAB_RECTS.at(-1)!;
    expect(end.x + end.width).toBeLessThanOrEqual(306);
    for (let i = 1; i < STASH_TAB_RECTS.length; i++) expect(STASH_TAB_RECTS[i].x).toBe(STASH_TAB_RECTS[i - 1].x + STASH_TAB_RECTS[i - 1].width + 2);

    expect(stashNotePage('gems')).toBe('gems');
    expect(stashNotePage('personal')).toBe('personal');
    expect(stashNotePage('shared3')).toBe('shared');
    expect(stashNotePage('uniques')).toBe('uniques');

    expect(stashCollectChoice({ open: 'gems', gems: 0, collect: 4 })).toMatchObject({
      gemsTab: true,
      count: 0,
      label: 'Collect gems',
      buttonLine: COLLECT_GEMS_BUTTON,
      line: GEMS_NONE,
      greyed: true,
    });
    expect(stashCollectChoice({ open: 'gems', gems: 0, collect: 4 }).tapAgain).toBeUndefined();
    const gemsTwo = stashCollectChoice({ open: 'gems', gems: 2, collect: 0 });
    expect(gemsTwo).toMatchObject({ line: collectGemsLine(2), greyed: false });
    expect(gemsTwo.tapAgain).toBe(collectGemsTapAgain(2));
    const collect = stashCollectChoice({ open: 'shared1', gems: 3, collect: 4 });
    expect(collect).toMatchObject({
      gemsTab: false,
      count: 4,
      label: 'Collect',
      buttonLine: 'Put every missing one from your inventory in your collection',
      line: '4 items to put in',
      greyed: false,
    });
    expect(collect.tapAgain).toBe('Tap again to put them in');
    expect(stashCollectChoice({ open: 'uniques', gems: 3, collect: 0 }).greyed).toBe(true);
  });

  test('stashView carries the number of jewels in the inventory', () => {
    save.inventoryByClass[CLS] = [jewel(0, 0), jewel(1, 0), ring(2, 0)];
    const { game } = bare(save, 'gems');
    const view = game.stashView(CLS);
    expect(view.gems).toBe(2);
    expect(view.open).toBe('gems');
    expect(view.tabs.gems).toEqual([]);
  });

  test('the Gems tab strings translate through the coverage tables (checked in the language suites); helpers match', () => {
    expect(collectGemsLine(0)).toBe(GEMS_NONE);
    expect(collectGemsLine(1)).toBe('1 jewel to collect');
    expect(collectGemsLine(2)).toBe('2 jewels to collect');
    expect(collectGemsTapAgain(0)).toBeUndefined();
    expect(collectGemsTapAgain(2)).toBe('Tap again to collect them');
    expect(collectedGemsLine(1)).toBe('1 jewel put in the Gems tab');
    expect(collectedGemsLine(2)).toBe('2 jewels put in the Gems tab');
    expect(INVENTORY.columns).toBe(10);
    // The D2 panel keeps the tab labels from character.ts (checked through typecheck).
    const character = readFileSync('src/game/character.ts', 'utf8');
    expect(character).toContain('gems: GEMS_TAB_NOTE');
  });
});
