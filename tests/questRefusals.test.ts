// Quest books that read as broken (HOR-2578, after HOR-2300): a player held two Lam Esen's Tomes and a Book of
// Skill and "can't use" them. A Tome held on the Inventory tab lit its "+" on the Character tab, out of sight; one
// used from Charsi's lit them on a stats panel her window hides; and a copy, a tree another Book has and the Search for
// Cain's items were refused with D2's "I can't" alone. Every refusal now says why, and a copy's box says so too.
// Game's own methods, on a stand-in for the rest of it (as campStrayPlay.test.ts).
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { copyLine, handOver, REFUSALS, refusalLine, useQuestItem, type QuestUse } from '../src/game/cainRewards.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Item } from '../src/game/items.ts';
import type { Save } from '../src/game/meta.ts';
import { SEARCH_LINES } from '../src/game/questLog.ts';
import { codexItem, QUEST_ITEMS, questItem, searchItem, standardItem } from '../src/game/questItems.ts';
import type { QuestId, QuestMark } from '../src/game/quests.ts';

/** The amazon's save, Cain free, with quests `marks`. */
const saveWith = (marks: Partial<Record<QuestId, QuestMark>>): Save =>
  ({
    version: 10,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: {},
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    inventoryHinted: true,
    cain: { freed: 'amazon', quests: { amazon: { ...marks } } },
  }) as Save;

/** Cain hands the amazon quest `id`'s reward: in her inventory, at 'g'. */
function given(save: Save, id: QuestId): Item {
  save.cain!.quests!.amazon![id] = 'o';
  return handOver(save, 'amazon').given.find((item) => item.quest === id)!;
}

describe('the lines (cainRewards.ts)', () => {
  test("a copy of a gift already hers, and one Cain never gave her, say which, in its box's red too", () => {
    const save = saveWith({});
    const tome = given(save, 'N3');
    expect(copyLine(save, 'amazon', tome)).toBeNull();
    expect(useQuestItem(save, 'amazon', tome, 'vitality').kind).toBe('used');
    const copy = { ...tome, id: 'copy' };
    expect(useQuestItem(save, 'amazon', copy)).toEqual({ kind: 'copy', had: true });
    expect(refusalLine({ kind: 'copy', had: true })).toBe(REFUSALS.had);
    expect(copyLine(save, 'amazon', copy)).toBe(REFUSALS.had);
    // Still owed, never earned, or another class's: none Cain gave her.
    for (const marks of [{ M3: 'o' }, {}] as const) {
      const other = saveWith(marks);
      expect(useQuestItem(other, 'amazon', questItem('M3'))).toEqual({ kind: 'copy', had: false });
      expect(copyLine(other, 'amazon', questItem('M3'))).toBe(REFUSALS.none);
    }
    expect(copyLine(saveWith({ M3: 'g' }), 'sorceress' as ClassName, questItem('M3'))).toBe(REFUSALS.none);
  });

  test("the Search for Cain's items aren't copies: their own step, and no red line", () => {
    const save = saveWith({});
    for (const kind of ['inifuss', 'key'] as const) {
      expect(useQuestItem(save, 'amazon', searchItem(kind))).toEqual({ kind: 'search' });
      expect(copyLine(save, 'amazon', searchItem(kind))).toBeNull();
    }
  });

  // HOR-2581: the Codex's box said "Does nothing: Cain didn't give you this one", and reading it gave the point.
  test('the Horadric Codex carries no quest: no red line', () => {
    expect(copyLine(saveWith({}), 'amazon', codexItem())).toBeNull();
  });

  // HOR-6135: Uber Tristram's Standard of Heroes said the same, though Cain gives none.
  test('nor does the Standard of Heroes', () => {
    expect(copyLine(saveWith({}), 'amazon', standardItem())).toBeNull();
  });

  test('the Malus and a tree taken say why; a use that goes on says nothing', () => {
    expect(refusalLine({ kind: 'charsi' })).toBe(QUEST_ITEMS.malus.lines[0]);
    expect(refusalLine({ kind: 'taken' })).toBe(REFUSALS.taken);
    for (const use of [{ kind: 'used' }, { kind: 'tree', taken: [] }, { kind: 'attribute' }] as QuestUse[]) expect(refusalLine(use)).toBeNull();
  });

  test('every line reads in Korean', async () => {
    const { Translator } = await import('../src/game/lang/translate.ts');
    const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
    const t = new Translator([ko]);
    for (const line of Object.values(REFUSALS)) expect(t.translate(line)).not.toBe(line);
  });
});

// ——— On the screens (Game.ts) ———

type Stand = Record<string, unknown> & {
  state: string;
  save: Save;
  hud: { refused: string[]; banners: string[]; treeLines: [string, boolean][]; tree: { pick: (page: number) => void; refuse: () => void } | null; stats: number };
  opened: string[];
  tomeRead: unknown;
};

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

/** The amazon on screen `state`, opened from `characterReturn`: in the camp on her own screen by default. */
function standing(save: Save, state = 'character', characterReturn = 'camp'): Stand {
  const hud = {
    refused: [] as string[],
    banners: [] as string[],
    treeLines: [] as [string, boolean][],
    tree: null as Stand['hud']['tree'],
    stats: 0,
    hasSkillTree: true,
    refuse: (line: string) => hud.refused.push(line),
    banner: (line: string) => hud.banners.push(line),
    closeCharacter() {},
    chooseTree(_kit: unknown, _taken: number[], pick: (page: number) => void, refuse: () => void) {
      hud.tree = { pick, refuse };
    },
    showStats: () => hud.stats++,
    treeLine: (line: string, refused = false) => hud.treeLines.push([line, refused]),
  };
  const game = Object.create(Game.prototype) as Stand;
  Object.assign(game, {
    stateNow: state,
    characterReturn,
    hud,
    save,
    kit: { id: 'amazon' },
    world: { player: { cls: 'amazon' } },
    tomeRead: null,
    opened: [] as string[],
    // Her screen drawn again, as openCharacter's work: the state it sets, where it goes back to.
    openCharacter(returnTo: string) {
      game.state = 'character';
      game.characterReturn = returnTo;
      game.opened.push(returnTo);
    },
    regift: (_cls: ClassName, change: () => unknown) => change(),
    questUsed() {},
  });
  return game;
}

const use = (game: Stand, item: Item) => (game.useQuest as (cls: ClassName, item: Item, refresh: () => void) => void).call(game, 'amazon', item, () => {});

describe('on the screens (Game.ts useQuest)', () => {
  test("a Tome on her own screen opens its stats, the Character tab, where its \"+\" are", () => {
    const save = saveWith({});
    const game = standing(save);
    use(game, given(save, 'N3'));
    expect(game.tomeRead).not.toBeNull();
    expect(game.hud.stats).toBe(1);
    expect(game.opened).toEqual(['camp']);
    expect(game.hud.refused).toEqual([]);
  });

  test("a Tome from her mercenary's panel opens her own screen, its stats", () => {
    const save = saveWith({});
    const game = standing(save, 'character', 'playing');
    game.mercOpen = true;
    use(game, given(save, 'N3'));
    expect(game.opened).toEqual(['playing']);
    expect(game.hud.stats).toBe(1);
  });

  test("a Book or a Tome from Charsi's, Gheed's or the stash chest's windows, or the screen Charsi's opens, says where to read it", () => {
    for (const [state, from] of [
      ['town', 'camp'],
      ['town', 'playing'],
      ['character', 'town'],
    ]) {
      const save = saveWith({});
      const game = standing(save, state, from);
      use(game, given(save, 'N3'));
      use(game, given(save, 'N6'));
      expect(game.tomeRead).toBeNull();
      expect(game.hud.tree).toBeNull();
      expect(game.hud.refused).toEqual([REFUSALS.place, REFUSALS.place]);
    }
  });

  test('a Book on her own screen opens the tree; a tree another Book has says so, and another takes the Book', () => {
    const save = saveWith({ N6: '2' });
    const game = standing(save);
    const book = given(save, 'M6');
    use(game, book);
    expect(game.hud.refused).toEqual([]);
    game.hud.tree!.refuse();
    // On the tree itself, under whose frame the HUD's notices are: what to do, then in red why not.
    expect(game.hud.treeLines).toEqual([
      ['To take a tree, click one of its skills or its tab twice', false],
      [REFUSALS.taken, true],
    ]);
    game.hud.tree!.pick(3);
    expect(save.cain!.quests!.amazon!.M6).toBe('3');
    expect(game.opened).toEqual(['camp']);
  });

  test("a copy, the Malus and the Search's items each say why", () => {
    const save = saveWith({ N3: 'v' });
    const game = standing(save);
    use(game, questItem('N3'));
    use(game, questItem('H3'));
    use(game, given(save, 'N2'));
    use(game, searchItem('inifuss'));
    use(game, searchItem('key'));
    expect(game.hud.refused).toEqual([REFUSALS.had, REFUSALS.none, QUEST_ITEMS.malus.lines[0], SEARCH_LINES.akara, SEARCH_LINES.stones]);
  });
});
