// Cain's quests 5/8 (HOR-1636): the rewards as D2's quest items. Cain hands over what fits, each item's use leaves its
// gift with the class for good, outside the build, a copy does nothing, and the items stay bound to their hero
// (docs/design/2026-10-21-cain-challenges.md §4-§6; docs/reference/quests.md, items.md).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { blockChance, heroResistance } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { INVENTORY, put, roomFor } from '../src/game/itemGrid.ts';
import { canEquip, describeItem, gearMana, gearTotals, itemSize, levelledTotals, readItem, sellPrice, type Item } from '../src/game/items.ts';
import { attributesOf, heroNumbers } from '../src/game/heroStats.ts';
import { LIFE_SCALE, lifePerVitality } from '../src/game/life.ts';
import { maxMana } from '../src/game/mana.ts';
import { CLASS_ATTRIBUTES, type Attribute } from '../src/game/upgrades.ts';
import { applyPowerUps, imbueFor, imbueOn, bankHero, readSaveCode, resetHero, saveCode, sellHeld, startingAttributes, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyGifts, booksRead, handOver, owedRewards, takeMalus, useQuestItem } from '../src/game/cainRewards.ts';
import { boundGrid, isBound, isQuestItem, QUEST_ITEMS, questItem } from '../src/game/questItems.ts';
import { cainGifts, QUEST_GIFTS, QUEST_IDS, QUESTS, questDef, type QuestId, type QuestMark } from '../src/game/quests.ts';
import type { SavedRun } from '../src/game/resume.ts';
import type { Player } from '../src/game/types.ts';

/** An empty save of this version, Cain freed by the sorceress unless `cain` says otherwise. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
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
  cain: { freed: 'sorceress' },
  ...changes,
});

/** A save where `cls` has quests `marks` (by id), each reward owed unless marked otherwise. */
function withMarks(marks: Partial<Record<QuestId, QuestMark>>, cls: ClassName = 'sorceress', changes: Partial<Save> = {}): Save {
  return emptySave({ cain: { freed: cls, quests: { [cls]: { ...marks } } }, ...changes });
}

const mark = (save: Save, id: QuestId, cls: ClassName = 'sorceress') => save.cain?.quests?.[cls]?.[id];

/** The hero a run of `cls` starts with on `save`: as Game.makePlayer makes her, Charsi's ranks then Cain's gifts. */
function hero(save: Save, cls: ClassName = 'sorceress'): Player {
  const player = newPlayer(cls, {} as HeroView);
  applyPowerUps(save, player);
  applyGifts(player, cainGifts(save, cls), 1);
  return player;
}

/** Cain hands `cls` the reward of quest `id`, as part 3's talk will: the item in her inventory, its quest at 'g'. */
function given(save: Save, id: QuestId, cls: ClassName = 'sorceress'): Item {
  (save.cain!.quests ??= {})[cls] = { ...save.cain!.quests?.[cls], [id]: 'o' };
  const { given } = handOver(save, cls);
  const item = given.find((i) => i.quest === id);
  expect(item).toBeDefined();
  return item!;
}

let ids = 0;
const ring = (): Item => ({ id: `r${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 3, mods: [] });
/** An inventory with every cell but the first `free` full of rings. */
function fullBag(free = 0): Item[] {
  const bag: Item[] = [];
  let skipped = 0;
  for (let y = 0; y < INVENTORY.rows; y++) {
    for (let x = 0; x < INVENTORY.columns; x++) {
      if (skipped++ < free) continue;
      put(bag, ring(), { x, y });
    }
  }
  return bag;
}

describe('the items (HOR-1636)', () => {
  test('a quest item of every reward but the ring: its code, size, gold name and the quest that paid it in grey', () => {
    for (const { id, reward, name } of QUESTS) {
      if (reward === 'ring') {
        expect(() => questItem(id)).toThrow();
        continue;
      }
      const item = questItem(id);
      const def = QUEST_ITEMS[reward];
      expect(item).toMatchObject({ type: 'quest', base: def.code, rarity: 'unique', name: def.name, quest: id, level: 0, mods: [] });
      expect(isQuestItem(item)).toBe(true);
      expect(itemSize(item)).toEqual(def.size);
      expect(canEquip(item, 'sorceress')).toBe(false);
      expect(sellPrice(item)).toBe(0);
      const box = describeItem(item, 'sorceress');
      expect(box.name).toBe(def.name);
      expect(box.lines.at(-1)).toEqual({ text: name, implicit: true, unusable: false, inert: true });
    }
  });

  test("D2's codes and sizes (misc.txt, the Malus weapons.txt), and D2's own text where it has one", () => {
    const codes = Object.fromEntries(Object.entries(QUEST_ITEMS).map(([kind, def]) => [kind, [def.code, ...def.size]]));
    expect(codes).toEqual({ book: ['ass', 2, 2], tome: ['bbb', 2, 2], potion: ['xyz', 1, 1], scroll: ['tr2', 2, 2], token: ['toa', 1, 1], malus: ['hdm', 1, 2], horadric: ['tr1', 2, 2], inifuss: ['bks', 2, 2], key: ['bkd', 2, 2], codex: ['hcx', 2, 2], standard: ['std', 1, 1], terrorKey: ['pk1', 1, 2], hateKey: ['pk2', 1, 2], destructionKey: ['pk3', 1, 2], brain: ['mbr', 1, 1], horn: ['dhn', 1, 1], eye: ['bey', 1, 1] });
    expect(QUEST_ITEMS.potion.lines).toContain('Right Click to permanently add 20 to Life');
    expect(QUEST_ITEMS.book.lines).toContain('+1 to all skills of one tree of your choice');
    expect(QUEST_ITEMS.token.lines).toContain('Right-click to reset Stat/Skill Points');
  });

  test('read back as the game makes them, and nothing else', () => {
    const item = { ...questItem('N4'), at: { x: 3, y: 1 } };
    expect(readItem(JSON.parse(JSON.stringify(item)))).toEqual(item);
    // A quest of another reward, an unknown quest, a renamed one, one with stats: refused.
    expect(readItem({ ...item, quest: 'N5' })).toBeNull();
    expect(readItem({ ...item, quest: 'X9' })).toBeNull();
    expect(readItem({ ...item, name: 'Potion of Death' })).toBeNull();
    expect(readItem({ ...item, mods: [{ stat: 'life', value: 999 }] })).toBeNull();
    expect(readItem({ ...item, base: 'zzz' })).toBeNull();
    // No quest at all (the Scroll of Inifuss and the Key will be such): kept as one.
    const { quest: _, ...bare } = item;
    expect(readItem(bare)).toEqual(bare);
  });
});

describe("Cain's handover: the room rule", () => {
  test('every owed reward that fits goes in and is marked given; Akara\'s ring is no quest item', () => {
    const save = withMarks({ N1: 'o', N4: 'o', N5: 'o', N6: 'o' });
    expect(owedRewards(save, 'sorceress')).toEqual(['N4', 'N5', 'N6']);
    const { given, waiting } = handOver(save, 'sorceress');
    expect(given.map((i) => i.quest)).toEqual(['N4', 'N5', 'N6']);
    expect(waiting).toEqual([]);
    expect(save.inventoryByClass.sorceress).toEqual(given);
    expect(given.every((i) => i.at)).toBe(true);
    expect([mark(save, 'N1'), mark(save, 'N4'), mark(save, 'N5'), mark(save, 'N6')]).toEqual(['o', 'g', 'g', 'g']);
    // Nothing more to hand over.
    expect(handOver(save, 'sorceress').given).toEqual([]);
  });

  test("one that doesn't fit waits with Cain, its quest still owed, and comes once there's room", () => {
    // One cell free: the 1×1 Potion fits, the 2×2 Scroll doesn't.
    const save = withMarks({ N4: 'o', N5: 'o' }, 'sorceress', { inventoryByClass: { sorceress: fullBag(1) } });
    const first = handOver(save, 'sorceress');
    expect(first.given.map((i) => i.quest)).toEqual(['N4']);
    expect(first.waiting).toEqual(['N5']);
    expect(mark(save, 'N5')).toBe('o');
    expect(owedRewards(save, 'sorceress')).toEqual(['N5']);
    // A full bag: nothing goes in, nothing is lost.
    expect(handOver(save, 'sorceress')).toEqual({ given: [], waiting: ['N5'] });
    save.inventoryByClass.sorceress = [];
    expect(handOver(save, 'sorceress').given.map((i) => i.quest)).toEqual(['N5']);
    expect(mark(save, 'N5')).toBe('g');
  });

  test('the room is the inventory\'s own fit (itemGrid roomFor), the item\'s D2 size', () => {
    const save = withMarks({ N2: 'o' }, 'sorceress', { inventoryByClass: { sorceress: fullBag(1) } });
    // The Malus is 1×2: one free cell isn't room.
    expect(roomFor(save.inventoryByClass.sorceress!, questItem('N2'), INVENTORY)).toBeNull();
    expect(handOver(save, 'sorceress').waiting).toEqual(['N2']);
  });

  test('nothing while Cain waits in Tristram, and another class gets nothing of hers', () => {
    expect(handOver(emptySave({ cain: undefined }), 'sorceress')).toEqual({ given: [], waiting: [] });
    const save = withMarks({ N4: 'o' });
    expect(handOver(save, 'amazon')).toEqual({ given: [], waiting: [] });
    expect(save.inventoryByClass.amazon ?? []).toEqual([]);
  });
});

describe('each item used, and its gift', () => {
  test('the Potion of Life: +20 of D2\'s life, +40 here, as base life', () => {
    const save = emptySave();
    const before = hero(save);
    const potion = given(save, 'N4');
    expect(useQuestItem(save, 'sorceress', potion)).toEqual({ kind: 'used' });
    expect(mark(save, 'N4')).toBe('u');
    expect(save.inventoryByClass.sorceress).not.toContain(potion);
    expect(cainGifts(save, 'sorceress').life).toBe(QUEST_GIFTS.potion);
    const after = hero(save);
    expect(after.maxLife - before.maxLife).toBe(20 * LIFE_SCALE);
    expect(after.maxLife - before.maxLife).toBe(40);
    // Base life: none of it is gear's.
    expect(after.gearLife ?? 0).toBe(before.gearLife ?? 0);
  });

  test('the Scroll of Resistance: +10 to fire, cold, lightning and poison, under the 75 cap', () => {
    const save = emptySave();
    const scroll = given(save, 'N5');
    expect(useQuestItem(save, 'sorceress', scroll)).toEqual({ kind: 'used' });
    const p = hero(save);
    expect(p.resist).toEqual({ fire: 10, cold: 10, lightning: 10, poison: 10 });
    expect(p.resist?.physical).toBeUndefined();
    // On top of 70% from gear it stops at D2's 75.
    p.resist!.fire! += 70;
    expect(heroResistance(p, 'fire')).toBe(75);
  });

  test('a Book of Skill: D2\'s skill tree picks its tree, +1 to it, each tree once; the three are +1 to all skills', () => {
    const save = emptySave();
    const book = given(save, 'N6');
    // Read with no tree yet: it asks for one (the skill tree opens), and stays.
    expect(useQuestItem(save, 'sorceress', book)).toEqual({ kind: 'tree', taken: [] });
    expect(mark(save, 'N6')).toBe('g');
    expect(save.inventoryByClass.sorceress).toContain(book);
    expect(useQuestItem(save, 'sorceress', book, 2)).toEqual({ kind: 'used' });
    expect(mark(save, 'N6')).toBe('2');
    expect(hero(save).treeSkills).toEqual([0, 1, 0]);
    // The next Book can't take tree 2.
    const second = given(save, 'M6');
    expect(useQuestItem(save, 'sorceress', second)).toEqual({ kind: 'tree', taken: [2] });
    expect(useQuestItem(save, 'sorceress', second, 2)).toEqual({ kind: 'taken' });
    expect(mark(save, 'M6')).toBe('g');
    expect(useQuestItem(save, 'sorceress', second, 1)).toEqual({ kind: 'used' });
    const third = given(save, 'H6');
    expect(useQuestItem(save, 'sorceress', third, 3)).toEqual({ kind: 'used' });
    expect(booksRead(save, 'sorceress').sort()).toEqual([1, 2, 3]);
    expect(hero(save).treeSkills).toEqual([1, 1, 1]);
  });

  test("Lam Esen's Tome: the character screen's \"+\" picks its attribute, +5 to it", () => {
    const save = emptySave();
    const tome = given(save, 'N3');
    expect(useQuestItem(save, 'sorceress', tome)).toEqual({ kind: 'attribute' });
    expect(mark(save, 'N3')).toBe('g');
    const before = hero(save);
    expect(useQuestItem(save, 'sorceress', tome, 'energy')).toEqual({ kind: 'used' });
    expect(mark(save, 'N3')).toBe('e');
    const after = hero(save);
    expect(after.energyDamage! - (before.energyDamage ?? 0)).toBeCloseTo(0.05);
    expect(after.mastery.fire - before.mastery.fire).toBeCloseTo(0.05);
    // Vitality's five are D2's: its class's life a point, as base life (an Amazon's 3 a point, 6 here: 30).
    const vit = withMarks({}, 'amazon');
    const amazonBefore = hero(vit, 'amazon');
    useQuestItem(vit, 'amazon', given(vit, 'M3', 'amazon'), 'vitality');
    expect(hero(vit, 'amazon').maxLife - amazonBefore.maxLife).toBe(5 * lifePerVitality('amazon'));
    expect(5 * lifePerVitality('amazon')).toBe(30);
  });

  test("a Tome's Dexterity is on her Dexterity, which her shield's block weighs, and off with the gift (HOR-3901)", () => {
    const save = emptySave();
    const before = hero(save);
    useQuestItem(save, 'sorceress', given(save, 'N3'), 'dexterity');
    const after = hero(save);
    expect(after.dexterity! - before.dexterity!).toBe(5);
    expect(after.dexDamage! - (before.dexDamage ?? 0)).toBeCloseTo(0.03);
    // A level 10 Sorceress with a Large Shield's 12 and her class's 20: her 25 Dexterity blocks 16%, 30 blocks 24%.
    const shielded = (p: Player) => blockChance({ ...p, level: 10, block: 32, stillFor: 1 });
    expect(before.dexterity).toBe(25);
    expect([shielded(before), shielded(after)]).toEqual([0.16, 0.24]);
    applyGifts(after, cainGifts(save, 'sorceress'), -1);
    expect(after.dexterity).toBe(before.dexterity);
  });

  test('the Horadric Scroll: +1 to all skills', () => {
    const save = emptySave();
    expect(useQuestItem(save, 'sorceress', given(save, 'T6'))).toEqual({ kind: 'used' });
    expect(hero(save).allSkills - hero(emptySave()).allSkills).toBe(1);
  });

  test('the Token of Absolution: the Books and Tomes are chosen again, handed back as Cain hands them', () => {
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N6'), 1);
    useQuestItem(save, 'sorceress', given(save, 'N3'), 'strength');
    const potion = given(save, 'N4');
    useQuestItem(save, 'sorceress', potion);
    expect(cainGifts(save, 'sorceress')).toMatchObject({ trees: [1, 0, 0], attributes: { strength: 5 }, life: 20 });
    const token = given(save, 'M2');
    const use = useQuestItem(save, 'sorceress', token);
    expect(use.kind).toBe('used');
    expect(mark(save, 'M2')).toBe('u');
    // The Book and the Tome are back in her bag, given, to read again; the Potion stays drunk.
    const back = use.kind === 'used' ? use.handover!.given : [];
    expect(back.map((i) => i.quest).sort()).toEqual(['N3', 'N6']);
    expect([mark(save, 'N6'), mark(save, 'N3'), mark(save, 'N4')]).toEqual(['g', 'g', 'u']);
    expect(cainGifts(save, 'sorceress')).toMatchObject({ trees: [0, 0, 0], attributes: { strength: 0 }, life: 20 });
    expect(save.inventoryByClass.sorceress).not.toContain(token);
    // Read again, another way.
    useQuestItem(save, 'sorceress', back.find((i) => i.quest === 'N6')!, 3);
    expect(cainGifts(save, 'sorceress').trees).toEqual([0, 0, 1]);
  });

  test("the Token with no room: the Books and Tomes wait with Cain, owed", () => {
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N6'), 1);
    const token = given(save, 'M2');
    // Only the Token's own cell free once it's used: no room for a 2×2 Book.
    const bag = fullBag(0).filter((i) => !(i.at!.x === token.at!.x && i.at!.y === token.at!.y));
    save.inventoryByClass.sorceress = [...bag, token];
    const use = useQuestItem(save, 'sorceress', token);
    expect(use).toEqual({ kind: 'used', handover: { given: [], waiting: ['N6'] } });
    expect(mark(save, 'N6')).toBe('o');
  });

  test('the Horadric Malus: Charsi takes it as one Imbue\'s price, her price not rising for it', () => {
    const save = emptySave({ gold: 0 });
    const malus = given(save, 'N2');
    expect(useQuestItem(save, 'sorceress', malus)).toEqual({ kind: 'charsi' });
    expect(mark(save, 'N2')).toBe('g');
    imbueFor(save, 'sorceress');
    const item = imbueOn(save, 'sorceress');
    expect(item?.rarity).toBe('rare');
    expect(save.gold).toBe(0);
    expect(save.imbues).toBeUndefined();
    expect(mark(save, 'N2')).toBe('u');
    expect(save.inventoryByClass.sorceress).not.toContain(malus);
    // The next one wants the gold again.
    expect(imbueOn(save, 'sorceress')).toBeNull();
    expect(takeMalus(save, 'sorceress', false)).toBe(false);
  });
});

describe('a copy does nothing', () => {
  test("a reward copied, its quest already used, or not yet given, or another class's: refused and left as it is", () => {
    const save = emptySave();
    const potion = given(save, 'N4');
    const copy: Item = { ...potion, id: 'copy' };
    expect(useQuestItem(save, 'sorceress', potion).kind).toBe('used');
    const life = cainGifts(save, 'sorceress').life;
    save.inventoryByClass.sorceress!.push(copy);
    expect(useQuestItem(save, 'sorceress', copy)).toEqual({ kind: 'copy', had: true });
    expect(cainGifts(save, 'sorceress').life).toBe(life);
    expect(save.inventoryByClass.sorceress).toContain(copy);
    // Owed (never handed over): an edit can't skip Cain.
    const owed = withMarks({ N5: 'o' });
    expect(useQuestItem(owed, 'sorceress', questItem('N5'))).toEqual({ kind: 'copy', had: false });
    // Another class's quest: the amazon's Scroll does nothing for the sorceress.
    const theirs = withMarks({ N5: 'g' }, 'amazon');
    expect(useQuestItem(theirs, 'sorceress', questItem('N5'))).toEqual({ kind: 'copy', had: false });
    // No quest at all, or Cain still in Tristram.
    const { quest: _, ...bare } = questItem('N4');
    expect(useQuestItem(emptySave(), 'sorceress', bare)).toEqual({ kind: 'copy', had: false });
    expect(useQuestItem(emptySave({ cain: undefined }), 'sorceress', questItem('N4'))).toEqual({ kind: 'copy', had: false });
  });

  test('the gifts come from the table by id: a record claiming every quest gives the set, never more', () => {
    const all = Object.fromEntries(QUEST_IDS.map((id) => {
      const reward = questDef(id).reward;
      return [id, reward === 'book' ? (['1', '2', '3'] as const)[['N6', 'M6', 'H6'].indexOf(id)] : reward === 'tome' ? 'v' : 'u'];
    })) as Partial<Record<QuestId, QuestMark>>;
    const save = withMarks(all);
    // Four Potions (N4, M4, H4, T4), four Scrolls, the three Books, four Tomes and the Horadric Scroll.
    expect(cainGifts(save, 'sorceress')).toEqual({ life: 80, resist: 40, allSkills: 1, trees: [1, 1, 1], attributes: { strength: 0, dexterity: 0, vitality: 20, energy: 0 } });
  });
});

describe('the gifts are the class\'s, outside the build', () => {
  const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

  test('every hero the game makes is made by makePlayer, which puts the gifts on beside Charsi\'s ranks', () => {
    // A fresh run, CONTINUE (restoreRun), a kept hero's start and a tier (start), and the camp's hero (layCamp): all
    // make their hero with makePlayer, the one newPlayer in Game.ts.
    expect(game.match(/newPlayer\(/g)).toHaveLength(1);
    const make = game.slice(game.indexOf('  private makePlayer('), game.indexOf('\n  }\n', game.indexOf('  private makePlayer(')));
    expect(make).toContain('applyPowerUps(this.save, player);');
    expect(make).toContain('applyGifts(player, cainGifts(this.save, cls), 1);');
  });

  test('a fresh run, a kept hero\'s start and a tier all take them: the gifts read only Cain\'s record', () => {
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N4'));
    useQuestItem(save, 'sorceress', given(save, 'N5'));
    // A kept hero for the tiers, as Baal in Hell leaves her: the gifts don't ride in her, they're the class's.
    bankHero(save, { version: 1, cls: 'sorceress', difficulty: 'hell', act: 4, time: 0, run: { xp: 0, level: 90, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, build: { level: 90, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: Array(89).fill('level') }, hero: { revives: 0 }, world: { kills: 0, belt: null } } as unknown as SavedRun);
    expect(JSON.stringify(save.heroes)).not.toContain('"cain"');
    const p = hero(save);
    expect(p.maxLife - hero(emptySave()).maxLife).toBe(40);
    expect(p.resist?.cold).toBe(10);
  });

  test("Akara's reset gives the Tomes and Books back to choose again (HOR-3213); the fixed gifts stay: they're never in the build", () => {
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N6'), 2);
    useQuestItem(save, 'sorceress', given(save, 'N3'), 'dexterity');
    useQuestItem(save, 'sorceress', given(save, 'N4'));
    expect(cainGifts(save, 'sorceress')).toMatchObject({ trees: [0, 1, 0], attributes: { dexterity: 5 }, life: 20 });
    bankHero(save, { version: 1, cls: 'sorceress', difficulty: 'hell', act: 4, time: 0, run: { xp: 0, level: 3, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, build: { level: 3, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 10, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: ['level', 'level', 'attribute:dexterity', 'attribute:dexterity'] }, hero: { revives: 0 }, world: { kills: 0, belt: null } } as unknown as SavedRun);
    save.unlocked.sorceress = 'hell';
    expect(resetHero(save, 'sorceress')).toBe('free');
    // Owed again, for Cain to hand over (Game.cainHandOver); the Potion's life stays drunk.
    expect([mark(save, 'N6'), mark(save, 'N3'), mark(save, 'N4')]).toEqual(['o', 'o', 'u']);
    expect(cainGifts(save, 'sorceress')).toMatchObject({ trees: [0, 0, 0], attributes: { dexterity: 0 }, life: 20 });
    const back = handOver(save, 'sorceress').given;
    expect(back.map((i) => i.quest).sort()).toEqual(['N3', 'N6']);
    useQuestItem(save, 'sorceress', back.find((i) => i.quest === 'N3')!, 'vitality');
    expect(cainGifts(save, 'sorceress').attributes).toMatchObject({ dexterity: 0, vitality: 5 });
  });

  test("the character screen counts the Tomes' points, the gift on the hero counted once (HOR-2097)", () => {
    // End-to-end found Strength reading 10 after a Tome's +5 Strength, and Vitality 10 with its life on: the screen's
    // sheet (Game.heroNumbers) added Charsi's and the run's points and gear's, never the Tomes'.
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N3'), 'strength');
    useQuestItem(save, 'sorceress', given(save, 'M3'), 'vitality');
    useQuestItem(save, 'sorceress', given(save, 'H3'), 'energy');
    const start = CLASS_ATTRIBUTES.sorceress;
    const totals = levelledTotals(gearTotals({}), 1);
    const p = hero(save);
    const sheet = (gifts?: Record<Attribute, number>) => {
      const attributes = attributesOf(start, startingAttributes(save), totals, gifts);
      return heroNumbers(p, { skills: [], passives: {} }, { attributes, start, gear: [], gold: 0, mana: { now: 0, max: maxMana('sorceress', 1, attributes.energy, gearMana({}, 1)), fcr: 0 } });
    };
    const shown = sheet(cainGifts(save, 'sorceress').attributes);
    const value = (label: string, numbers = shown) => numbers.stats.find((s) => s.label === label)?.value;
    expect([value('Strength'), value('Dexterity'), value('Vitality'), value('Energy')]).toEqual([String(start.strength + 5), String(start.dexterity), String(start.vitality + 5), String(start.energy + 5)]);
    // What the points do is on the hero already (applyGifts): the number shown changes nothing of it.
    const plain = sheet();
    expect(value('Life')).toBe(value('Life', plain));
    expect(value('Life')).toBe(value('Life', sheet(cainGifts(emptySave(), 'sorceress').attributes)));
    expect(p.maxLife - hero(emptySave()).maxLife).toBe(5 * lifePerVitality('sorceress'));
    expect(shown.skills).toEqual(plain.skills);
    // Every screen builds its sheet so: the character screen, its previews and the camp's hero (heroNumbers), the globe
    // (heroMana), and Terror's Vitality (keepVitality, HOR-5902).
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const body = (name: string) => game.slice(game.indexOf(`  private ${name}(`), game.indexOf('\n  }\n', game.indexOf(`  private ${name}(`)));
    expect(body('heroNumbers')).toContain('attributesOf(start, points, levelledTotals(totals, p.level), cainGifts(this.save, p.cls).attributes)');
    expect(body('heroMana')).toContain('const gifts = cainGifts(this.save, p.cls).attributes;');
    expect(body('heroMana')).toMatch(/attributesOf\(start, this\.build\.attributes, .*, gifts\)/);
    expect(body('keepVitality')).toContain('attributesOf(start, this.build.attributes, levelledTotals(gearTotals(this.gearOn, this.charmsOn), p.level), cainGifts(this.save, p.cls).attributes)');
    expect(game.match(/attributesOf\(/g)).toHaveLength(3);
  });

  test('another class never has them', () => {
    const save = emptySave();
    useQuestItem(save, 'sorceress', given(save, 'N4'));
    expect(hero(save, 'amazon').maxLife).toBe(hero(emptySave(), 'amazon').maxLife);
  });

  test('a save with no Cain record makes exactly the hero it made before', () => {
    for (const cls of ['amazon', 'barbarian', 'sorceress'] as ClassName[]) {
      const save = emptySave({ cain: undefined, ranks: { vitality: 3, strength: 2 } });
      const plain = newPlayer(cls, {} as HeroView);
      applyPowerUps(save, plain);
      expect(hero(save, cls)).toEqual(plain);
      expect(kitFor(cls)).toBeDefined();
    }
  });
});

describe('bound to the hero', () => {
  test('her inventory or personal tab only: the shared tabs refuse them', () => {
    expect(boundGrid('inventory')).toBe(true);
    expect(boundGrid('personal')).toBe(true);
    for (const tab of ['shared1', 'shared2', 'shared3'] as const) expect(boundGrid(tab)).toBe(false);
  });

  test("Charsi won't buy them: one in hand stays there", () => {
    const save = emptySave();
    const item = given(save, 'N4');
    save.cursor = { item, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    expect(sellHeld(save)).toBe('refused');
    expect(save.cursor?.item).toBe(item);
    expect(save.gold).toBe(0);
  });

  test('they never drop: not on a run\'s ground, not let go of between runs, nor sold, nor put on a shared tab', () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const drop = game.slice(game.indexOf('  private dropAction('), game.indexOf('\n  }\n', game.indexOf('  private dropAction(')));
    // Before the ground's drop or a discard is offered, one in hand stays there, and she says "I can't". But a spent
    // copy, whose gift is hers already (HOR-2982, tests/spentQuestCopy.test.ts).
    expect(drop.indexOf("if (held && heldBound(this.save, held.cls, held.item)) return { cantDrop: () => speak(cls, 'impossible') };")).toBeGreaterThan(0);
    expect(drop.indexOf('if (held && heldBound')).toBeLessThan(drop.indexOf('const kind = heldDrop('));
    // The rules are the actions' (HOR-7088, saveActions.ts); the screen says each refusal.
    const actions = new TextDecoder().decode(readFileSync('src/game/saveActions.ts'));
    expect(actions).toContain("if (isWirtsLeg(item) || heldBound(save, cls, item)) return no('sale');");
    expect(game).toContain("if (!r.ok) return r.error === 'sale' ? this.refuseSale(cls) : undefined;");
    // The Horadric Codex is the one quest item bound to no one (HOR-2581): isBound leaves it out.
    expect(actions).toContain("if (isBound(held.item) && (!boundGrid(name) || held.cls !== cls)) return no('bound');");
    // Ctrl-click into the open tab; the Uniques tab (HOR-846) takes uniques alone, so no quest item either.
    expect(actions).toContain("if (isBound(item) && !boundGrid(target)) return no('bound');");
    expect(actions).toContain("if (!uniqueSlot(item)) return no('unique');");
    expect(game).toContain("if (r.error === 'bound') return this.refuseBound(cls);");
    // Nor is the Standard of Heroes (HOR-6135), a trophy that sells, nor a key or organ (HOR-6157), which no grid takes.
    const unbound = ['codex', 'standard', 'terrorKey', 'hateKey', 'destructionKey', 'brain', 'horn', 'eye'];
    for (const kind of Object.keys(QUEST_ITEMS) as (keyof typeof QUEST_ITEMS)[]) expect(isBound({ type: 'quest', base: QUEST_ITEMS[kind].code }), kind).toBe(!unbound.includes(kind));
  });

  test('a save code carries them and their marks, each in its hero\'s inventory', async () => {
    const save = emptySave();
    const potion = given(save, 'N4');
    useQuestItem(save, 'sorceress', given(save, 'N6'), 3);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read).toBe(true);
    if (!('save' in read)) return;
    expect(read.save.inventoryByClass.sorceress).toEqual([potion]);
    expect(read.save.cain?.quests?.sorceress).toEqual({ N4: 'g', N6: '3' });
    expect(cainGifts(read.save, 'sorceress').trees).toEqual([0, 0, 1]);
  });
});
