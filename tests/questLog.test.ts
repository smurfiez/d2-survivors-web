// Cain's quests 6/8 (HOR-1637): D2's Quest Log. What its panel shows in each state (questLog.ts), how it's opened (Q,
// the mini panel's Quest Log, Cain, the touch button) and held over a run, and the quest-complete moment in a run
// (docs/design/2026-10-21-cain-challenges.md §7, §12; docs/reference/menus-and-controls.md).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { CLASS_TREES } from '../src/game/classes/trees.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Save } from '../src/game/meta.ts';
import { QUEST_ITEMS } from '../src/game/questItems.ts';
import {
  CAIN_RESCUED,
  completedKey,
  completedLine,
  devCainRecord,
  ICON_FRAMES,
  QUEST_COMPLETED,
  QUEST_ICONS,
  QUEST_TABS,
  questCondition,
  questEntry,
  questLogView,
  RETURN_TO_CAIN,
  SEARCH_LINES,
  tabOfRun,
  TALK_TO_AKARA,
} from '../src/game/questLog.ts';
import { NAMED_QUESTS, QUEST_IDS, questDef, QuestRun, readCain, type QuestId, type QuestMark, type TreeShare } from '../src/game/quests.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { QUEST_LOG } from '../tools/extract-town.ts';
import { affixOf } from '../src/game/terrorAffixes.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const CLS: ClassName = 'sorceress';
const CLASSES: ClassName[] = ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
const read = (path: string) => new TextDecoder().decode(readFileSync(path));
const game = read('src/game/Game.ts');

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = Math.max(game.indexOf(`\n  private ${name}(`), game.indexOf(`\n  private async ${name}(`));
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

/** A save with Cain's record `cain` (none: he waits in Tristram). */
const save = (cain?: Save['cain']) => ({ cain }) as Save;
/** A save with Cain free and `cls`'s quests at these marks. */
const marked = (marks: Partial<Record<QuestId, QuestMark>>, terror?: { row: number; acts: number }) =>
  save({ freed: CLS, quests: { [CLS]: marks }, ...(terror && { terror: { [CLS]: terror } }) });

describe('before Cain is free', () => {
  const view = questLogView(save(), CLS);

  test('the log holds the Search for Cain alone, on each of Normal, Nightmare and Hell; Terror is dark', () => {
    expect(view.tabs.map((t) => t.name)).toEqual(['Normal', 'Nightmare', 'Hell', 'Terror']);
    expect(view.tabs.map((t) => t.quests.map((q) => q.id))).toEqual([['N1'], ['M1'], ['H1'], []]);
    expect(view.tabs.map((t) => t.open)).toEqual([true, true, true, false]);
    expect(view).toMatchObject({ tab: 0, quest: 0 });
  });

  test('its step is the chain’s, in D2’s words where they hold; not begun at the first; Akara’s ring its reward', () => {
    const search = view.tabs[0].quests[0];
    expect(search).toMatchObject({ icon: 'a1q4', state: 'new', condition: SEARCH_LINES.tree, status: null, reward: { text: "Reward: Akara's Ring", color: 'gold' } });
    expect(search.box).toEqual([{ text: 'Magic Ring', color: 'blue' }]);
    expect(view.tabs[1].quests[0].box).toEqual([{ text: 'Rare Ring', color: 'yellow' }]);
    // D2's own lines (qstsa1q42, q44), and ours where the run differs.
    expect(SEARCH_LINES.akara).toBe('Take the Scroll of Inifuss to Akara.');
    expect(SEARCH_LINES.cain).toBe('Find and rescue Deckard Cain.');
  });
});

describe('once Cain is free', () => {
  test('four tabs of six, in the table’s order, each quest in a D2 quest’s icon the Town part extracts', () => {
    const view = questLogView(save({ freed: CLS }), CLS);
    expect(view.tabs.map((t) => t.quests.length)).toEqual([6, 6, 6, 6]);
    expect(view.tabs.flatMap((t) => t.quests.map((q) => q.id))).toEqual(QUEST_IDS);
    expect(view.tabs.every((t) => t.open)).toBe(true);
    for (const id of QUEST_IDS) expect(QUEST_LOG.icons, id).toContain(QUEST_ICONS[id]);
    // The design's own picks (§12).
    expect(QUEST_ICONS).toMatchObject({ N1: 'a1q4', N4: 'a1q6', M2: 'a3q5', M5: 'a4q2', H5: 'a4q2', M6: 'a2q2' });
    expect(QUEST_TABS.map((t) => t.tier)).toEqual(['normal', 'nightmare', 'hell', 'terror']);
  });

  test('not begun, then D2’s frames: under way, lit while its reward is owed, done', () => {
    expect(ICON_FRAMES).toEqual({ owed: 0, done: 24, underway: 25, new: 26 });
    const view = questLogView(marked({ N4: 'o', N5: 'g', N3: 'v' }), CLS);
    const states = Object.fromEntries(view.tabs[0].quests.map((q) => [q.id, q.state]));
    expect(states).toMatchObject({ N2: 'new', N3: 'done', N4: 'owed', N5: 'done', N6: 'new' });
  });

  test('a reward owed says so, in D2’s words: Cain’s, and Akara’s ring hers', () => {
    expect(questEntry(marked({ N4: 'o' }), CLS, 'N4')).toMatchObject({ status: RETURN_TO_CAIN, condition: 'Slay Andariel before she weakens.' });
    expect(RETURN_TO_CAIN).toBe('Return to Deckard Cain for your reward.');
    expect(questEntry(marked({ N1: 'o' }), CLS, 'N1')).toMatchObject({ state: 'owed', status: TALK_TO_AKARA, condition: CAIN_RESCUED });
  });

  test('a quest done says "Quest completed.", its reward in gold with its item’s box: the item and its one line', () => {
    const entry = questEntry(marked({ N4: 'g' }), CLS, 'N4');
    expect(entry).toMatchObject({ state: 'done', status: QUEST_COMPLETED, reward: { text: 'Reward: Potion of Life', color: 'gold' } });
    expect(QUEST_COMPLETED).toBe('Quest completed.');
    expect(entry.box).toEqual([
      { text: 'Potion of Life', color: 'gold' },
      { text: QUEST_ITEMS.potion.lines[0], color: 'white' },
    ]);
    // D2's restraint: no box past the item and one line.
    for (const id of QUEST_IDS) expect(questEntry(save({ freed: CLS }), CLS, id).box.length).toBeLessThanOrEqual(2);
  });

  test('once used, its gift in blue and no box', () => {
    const gift = (id: QuestId, mark: QuestMark) => questEntry(marked({ [id]: mark }), CLS, id).reward;
    expect(gift('N4', 'u')).toEqual({ text: '+40 to Life', color: 'blue' });
    expect(gift('N5', 'u')).toEqual({ text: 'All Resistances +10', color: 'blue' });
    expect(gift('N3', 'v')).toEqual({ text: '+5 to Vitality', color: 'blue' });
    expect(gift('M3', 's')).toEqual({ text: '+5 to Strength', color: 'blue' });
    expect(gift('N6', '1')).toEqual({ text: `+1 to ${CLASS_TREES[CLS].trees[0].name}`, color: 'blue' });
    expect(gift('T6', 'u')).toEqual({ text: '+1 to All Skills', color: 'blue' });
    expect(gift('N2', 'u').color).toBe('blue');
    expect(gift('M2', 'u').color).toBe('blue');
    expect(questEntry(marked({ N4: 'u' }), CLS, 'N4').box).toEqual([]);
    // Given, not used: the reward still, in gold.
    expect(gift('N6', 'g')).toEqual({ text: 'Reward: Book of Skill', color: 'gold' });
  });

  test('Six Evolutions says how many of the six the build holds now, in a run (HOR-5910: players with four read it as broken)', () => {
    const run = (held: number) => ({ namedLeft: () => null, evolutions: () => held });
    expect(questEntry(marked({}), CLS, 'M6', run(4))).toMatchObject({ status: 'Evolutions held: 4 of 6', state: 'underway' });
    expect(questEntry(marked({}), CLS, 'M6', run(0))).toMatchObject({ status: 'Evolutions held: 0 of 6', state: 'new' });
    // Outside a run: nothing.
    expect(questEntry(marked({}), CLS, 'M6')).toMatchObject({ status: null });
  });

  test('its progress, as D2 counts the Den’s: the named left in the act played, Terror’s tallies', () => {
    const run = (left: number | null) => ({ namedLeft: (id: QuestId) => (id === 'N2' ? left : null) });
    expect(questEntry(marked({}), CLS, 'N2', run(4))).toMatchObject({ status: 'Named monsters left: 4', state: 'underway' });
    // In Act I with none slain: counted, not yet begun.
    expect(questEntry(marked({}), CLS, 'N2', run(10))).toMatchObject({ status: 'Named monsters left: 10', state: 'new' });
    // Outside a run, or outside its act: nothing.
    expect(questEntry(marked({}), CLS, 'N2', run(null))).toMatchObject({ status: null, state: 'new' });
    expect(questEntry(marked({}), CLS, 'N2')).toMatchObject({ status: null });
    const tally = marked({}, { row: 2, acts: 0b01101 });
    expect(questEntry(tally, CLS, 'T2')).toMatchObject({ status: 'Acts: I, III, IV', state: 'underway' });
    expect(questEntry(tally, CLS, 'T4')).toMatchObject({ status: 'Tiers in a row: 2', state: 'underway' });
    // Done, it says so and no more.
    expect(questEntry(marked({ T4: 'g' }, { row: 4, acts: 0 }), CLS, 'T4').status).toBe(QUEST_COMPLETED);
    // One Tree's share in its boss fight (HOR-2543): the tree dealing most of his damage, floored to a whole percent.
    const cold = CLASS_TREES[CLS].trees[2].name;
    const fighting = (share: TreeShare | null) => ({ namedLeft: () => null, oneTree: () => share });
    expect(questEntry(marked({}), CLS, 'N6', fighting({ tree: 3, share: 0.749 }))).toMatchObject({ status: `${cold}: 74% of the damage`, state: 'underway' });
    expect(questEntry(marked({}), CLS, 'H4', fighting({ tree: 3, share: 1 }))).toMatchObject({ status: `${cold}: 100% of the damage` });
    expect(questEntry(marked({}), 'paladin', 'N6', fighting({ tree: 2, share: 0.5 }))).toMatchObject({ status: 'Offensive Auras: 50% of the damage' });
    expect(questEntry(marked({}), CLS, 'N6', fighting(null))).toMatchObject({ status: null, state: 'new' });
    expect(questEntry(marked({ N6: 'g' }), CLS, 'N6', fighting({ tree: 3, share: 0.9 })).status).toBe(QUEST_COMPLETED);
    // Nothing else counts: a quest of one moment has no progress to show.
    expect(questEntry(tally, CLS, 'H6')).toMatchObject({ status: null, state: 'new' });
  });

  test("One Tree is a share of the boss's damage, the same for every class; H4 the same at Baal (HOR-2543)", () => {
    expect(questCondition('N6')).toBe('Slay Mephisto with skills of one tree dealing at least 75% of the damage he takes.');
    expect(questCondition('H4')).toBe('Slay Baal with skills of one tree dealing at least 75% of the damage he takes.');
  });

  test('No Potions names the affix the tier must have and the tier it rolls from: an empty belt is no such tier (HOR-3349)', () => {
    const from = affixOf('nobelt')!.from;
    expect(from).toBe(7);
    const line = questCondition('T5');
    expect(line).toBe(`Clear a tier with No Potions in the Belt among its affixes (from tier ${from}).`);
    expect(new Translator([ko as Record<string, string>]).translate(line)).toBe(`벨트 물약 사용 불가 속성이 붙은 단계(${from}단계부터)를 완료하십시오.`);
  });

  test('Six Evolutions says the evolutions may come from any of her trees: one tree is too few for most (HOR-3413)', () => {
    const line = questCondition('M6');
    expect(line).toBe('Hold 6 evolved skills, from any of your trees, as an act boss falls.');
    expect(new Translator([ko as Record<string, string>]).translate(line)).toBe('막 우두머리가 쓰러질 때 진화한 기술을 6개 지니십시오. 어느 트리의 기술이든 됩니다.');
  });

  test('another class’s marks are its own', () => {
    expect(questEntry(marked({ N4: 'g' }), 'amazon', 'N4').state).toBe('new');
  });

  test('it opens on the run’s tier, else the first tab with a reward owed or just handed over, on that quest', () => {
    expect(questLogView(marked({ M3: 'o' }), CLS)).toMatchObject({ tab: 1, quest: 2 });
    expect(questLogView(marked({ M3: 'o' }), CLS, { tab: 3 })).toMatchObject({ tab: 3, quest: 0 });
    const fresh = questLogView(marked({ N1: 'g', H4: 'g' }), CLS, { fresh: new Set<QuestId>(['H4']) });
    expect(fresh).toMatchObject({ tab: 2, quest: 3 });
    expect(fresh.tabs[2].quests[3].fresh).toBe(true);
    // A tab's first quest not done, else its first.
    expect(questLogView(marked({ N1: 'g', N2: 'g' }), CLS)).toMatchObject({ tab: 0, quest: 2 });
    expect(tabOfRun('normal', null)).toBe(0);
    expect(tabOfRun('hell', null)).toBe(2);
    expect(tabOfRun('hell', 7)).toBe(3);
  });

  test('the gold line of a quest completed in a run names it', () => {
    expect(completedLine('N4')).toBe('Quest completed: Andariel at Full Strength');
  });

  // HOR-8027: freeing Cain on Hell completes N1, M1 and H1 at once, and showed "Quest completed: The Search for Cain"
  // three times. One quest's tiers share one line; two different quests at one fall still show two.
  test('the Search for Cain on three tiers at once is one line; different quests are their own', () => {
    expect(new Set((['N1', 'M1', 'H1'] as const).map(completedKey)).size).toBe(1);
    const names = new Set(QUEST_IDS.map((id) => questDef(id).name));
    expect(new Set(QUEST_IDS.map(completedKey)).size).toBe(names.size);
    expect(completedKey('N2')).not.toBe(completedKey('N4'));
  });
});

describe('the dev build’s record (?cain)', () => {
  test('free frees Cain alone; log fills every state on every class, and reads back as it is', () => {
    expect(devCainRecord(CLASSES, 'free')).toEqual({ freed: 'amazon' });
    const record = devCainRecord(CLASSES, 'log');
    expect(readCain(record, CLASSES)).toEqual(record);
    const states = new Set(questLogView(save(record), CLS).tabs.flatMap((t) => t.quests.map((q) => q.state)));
    expect([...states].sort()).toEqual(['done', 'new', 'owed', 'underway']);
  });
});

describe('the run’s progress (quests.ts)', () => {
  const world = { time: 0, act: 0, difficulty: 'normal', farm: false } as unknown as World;
  const host = (completed: QuestId[], counts = true) => ({
    save: save({ freed: CLS }),
    cls: () => CLS,
    counts: () => counts,
    build: () => ({ evolutions: 0 }),
    write: () => {},
    completed: (id: QuestId) => void completed.push(id),
  });

  test('the named left in the act played, null in another', () => {
    const run = new QuestRun(host([]));
    run.actStarted(world);
    for (const name of NAMED_QUESTS.N2!.names.slice(0, 3)) {
      const e = { name, rank: 'boss' } as Enemy;
      run.namedArrived(world, e);
      run.slainMonster(world, e, true);
    }
    expect(run.namedLeft(world, 'N2')).toBe(7);
    expect(run.namedLeft(world, 'M2')).toBeNull();
    expect(run.namedLeft(world, 'N4')).toBeNull();
  });

  test('a completion is told once, in a run that counts', () => {
    const told: QuestId[] = [];
    const run = new QuestRun(host(told));
    run.actStarted(world);
    const cow = { name: 'The Cow King', rank: 'boss' } as Enemy;
    const w = { ...world, cowKing: cow } as World;
    run.slainMonster(w, cow, true);
    run.slainMonster(w, cow, true);
    expect(told).toEqual(['N3']);
    const quiet: QuestId[] = [];
    const tainted = new QuestRun(host(quiet, false));
    tainted.slainMonster(w, cow, true);
    expect(quiet).toEqual([]);
  });
});

describe('opening it (Game.ts, hud.ts, d2hud.ts)', () => {
  test('Q, the mini panel’s Quest Log (lit, D2’s key) and the touch button toggle it; Cain opens it', () => {
    expect(game).toContain("else if (isKey(e, 'quests') && !e.repeat) this.toggleQuestLog();");
    expect(game).toContain('quests: () => this.toggleQuestLog(),');
    const d2hud = read('src/game/d2hud.ts');
    expect(d2hud).toContain("6: { action: 'quests', key: 'quests' },");
    expect(read('src/game/hud.ts')).toContain('this.touchQuests.onclick = actions.quests;');
    expect(read('play/index.html')).toContain('<div id="quest-log" class="overlay hidden">');
    expect(method('talkToCain')).toContain('this.openQuestLog();');
  });

  test("Cain's talk with no room: the hero's line stands clear of the log, in the right half (HOR-2097)", () => {
    // End-to-end found "I can't carry anymore." centred under the log, only "…RY ANYMORE." showing: the log covers D2's
    // left panel (80 to 400 of the 800 frame), so the column stands from 400 while it's open.
    const talk = method('talkToCain');
    expect(talk.indexOf('this.cainHands(this.kit.id);')).toBeLessThan(talk.indexOf('this.openQuestLog();'));
    const handOver = game.slice(game.indexOf('\n  cainHandOver('), game.indexOf('\n  }\n', game.indexOf('\n  cainHandOver(')));
    expect(handOver).toContain('this.hud.banner("I can\'t carry anymore.", \'normal\');');
    const css = read('src/style.css');
    expect(css).toMatch(/\.d2ui #quest-log-panel \{[^}]*left: 80px;[^}]*width: 320px;/);
    expect(css).toMatch(/html:not\(\.portrait\) \.d2ui:has\(#quest-log:not\(\.hidden\)\) #notices \{\s*left: 400px;\s*\}/);
  });

  test('only in a run or the camp, not while the heroes swap; a swap and the run’s menu shut it', () => {
    expect(method('openQuestLog')).toContain("if (!(this.state === 'playing' || this.state === 'camp') || this.swapping) return;");
    expect(method('swapHero')).toContain('this.hud.closeQuestLog();');
    expect(game).toContain('this.hud.closeQuestLog();\n        if (this.state === \'paused\'');
  });

  test('it holds the run, as the skill tree does, and the hero stands in the camp', () => {
    expect(game).toContain('const skillsOpen = this.hud.skillsOpen || this.hud.questLogOpen;');
    expect(game).toContain('const stepping = playable && !skillsOpen;');
    expect(game).toContain("const frame = stepping ? frameTicks(this.tickCarry, resumed && this.onlineRun ? 0 : seconds) : { ticks: 0, carry: 0, alpha: 1 };");
    expect(method('updateCamp')).toContain('this.hud.questLogOpen');
  });

  test('Esc, Q and Space shut it (HOR-3379); C and I go on to the character screen', () => {
    const hud = read('src/game/hud.ts');
    const show = hud.slice(hud.indexOf('  showQuestLog('), hud.indexOf('  closeQuestLog('));
    expect(show).toContain("if (e.code === 'Escape' || isKey(e, 'quests') || clearsScreen(e)) {");
    expect(show).toContain("else if (isKey(e, 'character') || isKey(e, 'inventory')) close();");
  });

  test("on touch the open tab's tier stands on the stone at the panel's foot, where a mouse has the tab's hover (HOR-2471)", () => {
    const panel = read('src/game/questLogPanel.ts');
    expect(panel).toContain('if (tab && !TOUCH) hud.hover(button,');
    expect(panel).toContain('const tier = TOUCH && view.tabs[state.tab] ? [tierName(hud, view.tabs[state.tab].name)] : [];');
    // Left of the foot's two sockets (the close button the right one), inside the 320 × 432 panel.
    expect(panel).toContain('const TIER_BAND: Rect = [12, 392, 208, 28];');
    expect(panel).toContain('const CLOSE: Rect = [278, 390, 32, 32];');
    expect(QUEST_TABS.map((t) => t.name)).toEqual(['Normal', 'Nightmare', 'Hell', 'Terror']);
  });

  test('the pad works it as the waypoint’s panel: its quests, then its tabs', () => {
    expect(read('src/game/padControl.ts')).toContain("{ selector: '#quest-log:not(.hidden)', preferred: ['.ql-quest', '.ql-tab']");
  });
});

describe('the quest-complete moment in a run (§7)', () => {
  test('D2’s sound, one gold line of its own and the button flashing; nothing while under way', () => {
    const moment = method('questCompleted');
    expect(moment).toContain("play('quest.done');");
    expect(moment).toContain("this.hud.banner(completedLine(id), 'unique', { key });");
    expect(moment).toContain('const key = completedKey(id);');
    expect(moment).toContain('this.hud.flashQuests(true);');
    expect(game).toContain('completed: (id) => game.questCompleted(id),');
    // Opened, it stops flashing.
    const hud = read('src/game/hud.ts');
    expect(hud.slice(hud.indexOf('  showQuestLog('), hud.indexOf('  closeQuestLog('))).toContain('this.flashQuests(false);');
  });
});
