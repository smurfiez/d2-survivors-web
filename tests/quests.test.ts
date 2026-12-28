// Cain's quests 4/8 (HOR-1633): the 24 quests' table, the engine that follows a run's events, counted runs, credit at
// the moment and save version 9 (docs/design/2026-10-21-cain-challenges.md §3, §7, §8, §10; docs/reference/quests.md).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { ALL_SKILLS, baseSkills, kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import type { SkillDef } from '../src/game/classes/kit.ts';
import { sourceTree } from '../src/game/damageLines.ts';
import { meterDealt } from '../src/game/damageMeter.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { gearTotals } from '../src/game/items.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { keepRun, bankHero, keptHero, loadSave, readSaveCode, saveCode, savedRun, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import {
  cleanPage,
  countsOn,
  evolutionsHeld,
  lostTier,
  marksOf,
  oneTreeHeld,
  PLAY_PARAMS,
  QUEST_IDS,
  QUEST_NUMBERS,
  QUESTS,
  questRank,
  QuestRun,
  questsReported,
  readCain,
  treeShare,
  type BuildShape,
  type CainRecord,
  type QuestId,
} from '../src/game/quests.ts';
import { goOnPastBaal, readSavedRun, readSnapshot, snapshotStart, takeSnapshot, type RunCounters, type RunHost } from '../src/game/resume.ts';
import { beginTier, openTerror, tierLost } from '../src/game/terror.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { difficultySlots, newBuild, rollChoices, skillSlots, type Build } from '../src/game/upgrades.ts';

const KEY = 'd2-survivors/save/v1';
const CLASSES: ClassName[] = ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];

/** An empty save of this version. */
const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 26,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

/** A world as the engine reads it: its clock, act, difficulty, the farm and a tier. */
type FakeWorld = Pick<World, 'time' | 'act' | 'difficulty' | 'farm' | 'terror' | 'cowKing' | 'siege'>;

/**
 * A run for the engine: its world, a save with Cain free (unless `freed` is false), and whether it counts.
 * `evolutions` is the build as Six Evolutions reads it.
 */
function run({ difficulty = 'normal' as Difficulty, tier = null as number | null, counts = true, freed = true, cls = 'sorceress' as ClassName, evolutions = 0, save = emptySave() } = {}) {
  if (freed && !save.cain) save.cain = { freed: cls };
  const world: FakeWorld = { time: 0, act: 0, difficulty, ...(tier && { terror: { tier, level: 85 + tier, affixes: [] } }) };
  let writes = 0;
  const quests = new QuestRun({ save, cls: () => cls, counts: () => counts, build: (): BuildShape => ({ evolutions }), treeOf: (source) => sourceTree(source, cls), write: () => void writes++ });
  const w = world as World;
  quests.actStarted(w);
  return {
    save,
    world,
    quests,
    writes: () => writes,
    /** Into act `act` (0-4) at `time`. */
    act(act: number, time = world.time) {
      world.act = act;
      world.time = time;
      quests.actStarted(w);
    },
    at(time: number) {
      world.time = time;
    },
    /** A named monster comes now and returns it. */
    named(name: string) {
      const e = { name, rank: 'boss' } as Enemy;
      quests.namedArrived(w, e);
      return e;
    },
    /** It falls now (by her or an ally's hand, or the end wave's with `loot` false). */
    slay(e: Enemy, loot = true) {
      quests.slainMonster(w, e, loot);
    },
    /** The act boss takes `amount` from the meter's line `source` (damageMeter.ts meterDealt). */
    deal(source: string, amount: number) {
      quests.bossDealt(source, amount);
    },
    /** The act boss comes now. */
    boss() {
      quests.bossArrived(w);
      return { rank: 'actBoss', name: 'boss' } as Enemy;
    },
    marks: () => save.cain?.quests?.[cls] ?? {},
    done: () => [...quests.done],
  };
}

type Run = ReturnType<typeof run>;

/** Every named of `names` comes and falls in turn, a second apart. */
function slayAll(r: Run, names: readonly string[]) {
  for (const name of names) {
    const e = r.named(name);
    r.at(r.world.time + 1);
    r.slay(e);
  }
}

const ACT_I = ['Corpsefire', 'Bishibosh', 'Bonebreaker', 'Blood Raven', 'Coldcrow', 'Rakanishu', 'Treehead WoodFist', 'Griswold', 'The Countess', 'The Smith'];
const COUNCIL = ['Toorc Icefist', 'Geleb Flamefinger', 'Ismail Vilehand', 'Bremm Sparkfist', 'Wyand Voidbringer', 'Maffer Dragonhand'];
const SEALS = ['Infector of Souls', 'Lord De Seis', 'Grand Vizier of Chaos'];
const ANCIENTS = ['Talic the Defender', 'Madawc the Guardian', 'Korlic the Protector'];

describe("Cain's quest table (§3)", () => {
  test('24 quests, six a tier, each a reward of its tier', () => {
    expect(QUESTS).toHaveLength(24);
    for (const tier of ['normal', 'nightmare', 'hell', 'terror']) expect(QUESTS.filter((q) => q.tier === tier)).toHaveLength(6);
    expect(new Set(QUEST_IDS).size).toBe(24);
    // Each of Normal, Nightmare and Hell pays D2's set: a Book, a Tome, a Potion and a Scroll, its Search for Cain Akara's ring.
    for (const prefix of ['N', 'M', 'H']) {
      const rewards = QUESTS.filter((q) => q.id.startsWith(prefix)).map((q) => q.reward);
      for (const reward of ['ring', 'book', 'tome', 'potion', 'scroll']) expect(rewards, prefix).toContain(reward);
    }
    expect(QUESTS.find((q) => q.id === 'T6')!.reward).toBe('horadric');
    expect(QUESTS.filter((q) => q.reward === 'ring').map((q) => q.ringLevel)).toEqual([7, 28, 49]);
  });
});

describe('the X+N rule', () => {
  test('Normal < Nightmare < Hell < Terror 1 < 2 < ...', () => {
    const ranks = [questRank('normal', null), questRank('nightmare', null), questRank('hell', null), questRank('hell', 1), questRank('hell', 2)];
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  test('a quest counts on its tier or any harder one, never an easier one', () => {
    expect(countsOn('N4', questRank('normal', null))).toBe(true);
    expect(countsOn('N4', questRank('hell', null))).toBe(true);
    expect(countsOn('M3', questRank('normal', null))).toBe(false);
    expect(countsOn('M3', questRank('nightmare', null))).toBe(true);
    expect(countsOn('H6', questRank('nightmare', null))).toBe(false);
    // A Terror tier is Hell or harder for a quest of one act.
    expect(countsOn('H6', questRank('hell', 1))).toBe(true);
    expect(countsOn('N2', questRank('hell', 40))).toBe(true);
    expect(countsOn('T3', questRank('hell', null))).toBe(false);
  });

  test("a quest done on a harder tier completes every easier tier's version: the Search for Cain on Hell is N1, M1 and H1", () => {
    for (const [difficulty, ids] of [
      ['normal', ['N1']],
      ['nightmare', ['N1', 'M1']],
      ['hell', ['N1', 'M1', 'H1']],
    ] as [Difficulty, QuestId[]][]) {
      const r = run({ difficulty, freed: false });
      r.quests.cainFreed(r.world as World);
      expect(r.done(), difficulty).toEqual(ids);
      expect(Object.keys(r.marks()).sort()).toEqual([...ids].sort());
    }
  });

  test("Normal's Andariel at full strength counts in a Terror tier's Act I", () => {
    const r = run({ difficulty: 'hell', tier: 25 });
    r.boss();
    r.slay(r.boss());
    expect(r.done()).toContain('N4');
  });
});

describe("each quest's condition", () => {
  test('N1 the Search for Cain frees him for every hero, the first class to do it named', () => {
    const save = emptySave();
    const r = run({ freed: false, save, cls: 'druid' });
    r.quests.cainFreed(r.world as World);
    expect(save.cain?.freed).toBe('druid');
    expect(r.marks()).toEqual({ N1: 'o' });
    // A second class's rescue leaves him freed by the first.
    const other = run({ freed: false, save, cls: 'amazon' });
    other.quests.cainFreed(other.world as World);
    expect(save.cain?.freed).toBe('druid');
    expect(save.cain?.quests?.amazon).toEqual({ N1: 'o' });
  });

  test('before Cain is freed only the Search for Cain is open', () => {
    const r = run({ freed: false });
    r.slay(r.boss());
    expect(r.done()).toEqual([]);
    expect(r.save.cain).toBeUndefined();
    expect(r.writes()).toBe(0);
  });

  test('N2: all ten of Act I by name, in one Act I; none in the end wave', () => {
    const r = run();
    slayAll(r, ACT_I);
    expect(r.done()).toEqual(['N2']);
    const wave = run();
    slayAll(wave, ACT_I.slice(0, 9));
    wave.slay(wave.named('The Smith'), false);
    expect(wave.done()).toEqual([]);
  });

  test('N2: one that backs off unfought never falls, and a CONTINUE starts the act over', () => {
    const r = run();
    slayAll(r, ACT_I.filter((name) => name !== 'Rakanishu'));
    // Rakanishu came and backed off (stage.ts: dead with life left, never through combat.ts kill).
    r.named('Rakanishu');
    expect(r.done()).toEqual([]);
    // Save and Exit after nine, then CONTINUE: Act I starts over, its tally with it.
    const split = run();
    slayAll(split, ACT_I.slice(0, 9));
    split.act(0, 0);
    slayAll(split, ['The Smith']);
    expect(split.done()).toEqual([]);
  });

  test('N2: the trip to the farm and back keeps the act going', () => {
    const r = run();
    slayAll(r, ACT_I.slice(0, 8));
    (r.world as World).farm = true;
    r.quests.actStarted(r.world as World);
    delete (r.world as World).farm;
    r.quests.actStarted(r.world as World, true);
    slayAll(r, ACT_I.slice(8));
    expect(r.done()).toEqual(['N2']);
  });

  test('N3: the Cow King', () => {
    const r = run();
    const king = r.named('The Cow King');
    (r.world as World).farm = true;
    r.world.cowKing = king;
    r.slay(king);
    expect(r.done()).toEqual(['N3']);
  });

  test("T1 in The Siege's Moo Moo Farm (HOR-9030): the King's fall clears the Cow tier, never by his doom", () => {
    // The Cow tier is The Siege's red portal since 20261130.1 (HOR-8155), and the Siege sends no tier clear (win.ts
    // winAtFall): T1 was credited only there, so no hero could earn it any more.
    const siege = (doomed: boolean) => {
      const r = run({ difficulty: 'hell', tier: 40 });
      const king = r.named('The Cow King');
      (r.world as World).farm = true;
      r.world.terror = { tier: 40, level: 125, affixes: [], cow: true };
      r.world.siege = {} as World['siege'];
      r.world.cowKing = king;
      if (doomed) r.quests.bossEbbing(king);
      r.slay(king);
      return r.done();
    };
    expect(siege(false)).toEqual(['N3', 'T1']);
    expect(siege(true)).toEqual([]);
    // A Pit's Cow tier still clears by its tier's clear (tierCleared), its King's fall N3's alone.
    const pit = run({ difficulty: 'hell', tier: 40 });
    const king = pit.named('The Cow King');
    (pit.world as World).farm = true;
    pit.world.terror = { tier: 40, level: 125, affixes: [], cow: true };
    pit.world.cowKing = king;
    pit.slay(king);
    expect(pit.done()).toEqual(['N3']);
  });

  test('N4: Andariel before she weakens; never by her doom', () => {
    const r = run();
    r.slay(r.boss());
    expect(r.done()).toEqual(['N4']);
    const late = run();
    const andariel = late.boss();
    late.quests.bossWeakened();
    late.slay(andariel);
    expect(late.done()).toEqual([]);
    const doomed = run();
    const her = doomed.boss();
    doomed.quests.bossEbbing();
    doomed.slay(her);
    expect(doomed.done()).toEqual([]);
  });

  test('N5: Duriel with none of his blows landing', () => {
    const r = run();
    r.act(1);
    r.slay(r.boss());
    expect(r.done()).toEqual(['N5']);
    const hit = run();
    hit.act(1);
    const duriel = hit.boss();
    hit.quests.bossHit();
    hit.slay(duriel);
    expect(hit.done()).toEqual([]);
  });

  test("N6: Mephisto with one tree's skills dealing 75% of his damage, from his coming to his fall (HOR-2543)", () => {
    const r = run();
    r.act(2);
    const mephisto = r.boss();
    r.deal('iceBolt', 600);
    r.deal('frozenOrb', 150);
    r.deal('fireBolt', 250);
    r.slay(mephisto);
    expect(r.done()).toContain('N6');
    // 74.9% of it: short.
    const short = run();
    short.act(2);
    const him = short.boss();
    short.deal('blizzard', 749);
    short.deal('chargedBolt', 251);
    short.slay(him);
    expect(short.done()).not.toContain('N6');
  });

  test("One Tree: what no tree deals counts against the share; what she dealt before he came doesn't count", () => {
    // The mercenary, gear's procs and a plain attack are no tree's: 70% of his damage from Cold Skills fails it.
    const r = run();
    r.act(2);
    r.deal('iceBolt', 5000);
    const mephisto = r.boss();
    r.deal('iceBolt', 700);
    r.deal('merc', 150);
    r.deal('gear chargedBolt', 100);
    r.deal('attack', 50);
    expect(r.quests.oneTreeShare()).toEqual({ tree: 3, share: 0.7 });
    r.slay(mephisto);
    expect(r.done()).not.toContain('N6');
    // A boss dealt no damage by any tree (or none at all) never makes it.
    expect(treeShare(new Map([['merc', 100]]), (s) => sourceTree(s, 'sorceress'))).toBeNull();
    expect(treeShare(new Map(), () => 1)).toBeNull();
    expect(oneTreeHeld(null)).toBe(false);
    // A new act's fight starts over.
    r.act(4);
    expect(r.quests.oneTreeShare()).toBeNull();
  });

  test("One Tree's parts: summons by their skill's tree, poison by what laid it, the Paladin's auras by their trees", () => {
    // The Necromancer's skeletons, golems and revives are Summoning (tree 3), his Iron Maiden's return a Curse (1).
    expect(['skeleton', 'mage', 'golem', 'revive', 'summon guard'].map((s) => sourceTree(s, 'necromancer'))).toEqual([3, 3, 3, 3, 3]);
    expect(sourceTree('curses', 'necromancer')).toBe(1);
    expect(sourceTree('poisonNova', 'necromancer')).toBe(2);
    // The Druid's spirits, wolves and vines are Summoning (1), his wereforms Shape Shifting (2), his storms Elemental (3).
    expect(['raven', 'spiritWolf', 'direWolf', 'grizzly', 'creeper', 'spirit'].map((s) => sourceTree(s, 'druid'))).toEqual([1, 1, 1, 1, 1, 1]);
    expect([sourceTree('wereform', 'druid'), sourceTree('rabies', 'druid'), sourceTree('druid upkeep', 'druid'), sourceTree('tornado', 'druid')]).toEqual([2, 2, null, 3]);
    // The Assassin's traps and Shadow, the Amazon's Valkyrie and her javelins' clouds (HOR-2583).
    expect(['lightning trap', 'death trap corpse', 'blade trap', 'shadow'].map((s) => sourceTree(s, 'assassin'))).toEqual([1, 1, 1, 2]);
    expect([sourceTree('valkyrie', 'amazon'), sourceTree('plagueJavelin', 'amazon')]).toEqual([2, 3]);
    // The Paladin: his skills Combat Skills (1), his auras Offensive (2) or Defensive (3), his Thorns' return Offensive.
    expect(['blessedHammer', 'holyFire', 'thorns', 'sanctuary', 'conversion'].map((s) => sourceTree(s, 'paladin'))).toEqual([1, 2, 2, 2, 1]);
    // No tree's: gear's procs (even of her own skill), the mercenary's, a plain attack, Open Wounds, gear's thorns and
    // poison, shrines, the rest.
    for (const s of ['gear frozenOrb', 'merc', 'attack', 'open wounds', 'thorns (gear)', 'poison (gear)', 'shrine', 'other', 'sorceress upkeep', 'other fire'])
      expect(sourceTree(s, 'sorceress'), s).toBeNull();
    // Another class's skill is none of hers.
    expect(sourceTree('blessedHammer', 'sorceress')).toBeNull();
  });

  test('a Paladin makes N6 by his Combat Skills, or by his auras, each a tree of their own', () => {
    const r = run({ cls: 'paladin' });
    r.act(2);
    const mephisto = r.boss();
    r.deal('blessedHammer', 400);
    r.deal('holyFire', 300);
    r.deal('holyFreeze', 200);
    r.deal('prayer', 100);
    expect(r.quests.oneTreeShare()).toEqual({ tree: 2, share: 0.5 });
    r.slay(mephisto);
    expect(r.done()).not.toContain('N6');
    const auradin = run({ cls: 'paladin' });
    auradin.act(2);
    const him = auradin.boss();
    auradin.deal('holyFire', 400);
    auradin.deal('holyShock', 400);
    auradin.deal('zeal', 200);
    auradin.slay(him);
    expect(auradin.done()).toContain('N6');
  });

  test("the Quest Log's share: N6's in Act III and H4's in Act V on Hell or harder, once the boss has come", () => {
    const r = run({ difficulty: 'nightmare' });
    r.act(2);
    expect(r.quests.oneTreeShareFor(r.world as World, 'N6')).toBeNull();
    r.boss();
    r.deal('fireBall', 10);
    expect(r.quests.oneTreeShareFor(r.world as World, 'N6')).toEqual({ tree: 1, share: 1 });
    expect(r.quests.oneTreeShareFor(r.world as World, 'H4')).toBeNull();
    r.act(4);
    r.boss();
    r.deal('fireBall', 10);
    // Nightmare's Baal is no H4's.
    expect(r.quests.oneTreeShareFor(r.world as World, 'H4')).toBeNull();
    const hell = run({ difficulty: 'hell' });
    hell.act(4);
    hell.boss();
    hell.deal('fireBall', 10);
    expect(hell.quests.oneTreeShareFor(hell.world as World, 'H4')).toEqual({ tree: 1, share: 1 });
  });

  test("why it changed: a hero continued into Hell gets her new slots as new skills from any tree (HOR-2543)", () => {
    // Every skill of the Sorceress's Fire tree held as Normal's Baal falls; CONTINUE TO NIGHTMARE then Hell owes her
    // new slots, each a card of new skills only (Game.offerLevelUp's slotPicks, rollChoices' fill), none of them Fire.
    const build = newBuild(kitFor('sorceress')!);
    const fire = baseSkills(build.kit).filter((id) => ALL_SKILLS[id].tree === 1);
    build.skills = fire.map((id) => ({ id, level: 1 }) as Build['skills'][number]);
    const world = { difficulty: 'normal', pastBaal: 0 } as World;
    const picks: string[] = [];
    for (let i = 0; i < 2; i++) picks.push(...goOnPastBaal(world, build)!.picks);
    expect(world.difficulty).toBe('hell');
    expect(skillSlots(build)).toBeGreaterThan(fire.length);
    const offered = rollChoices(build, 3, 'skill', 'hell');
    expect(offered.length).toBeGreaterThan(0);
    for (const c of offered) expect(c.type === 'skill' && ALL_SKILLS[c.id].tree, JSON.stringify(c)).not.toBe(1);
    // No class has a tree of base skills to fill Hell's slots.
    for (const cls of CLASSES) {
      const kit = kitFor(cls)!;
      const most = Math.max(...[1, 2, 3].map((tree) => baseSkills(kit).filter((id) => ALL_SKILLS[id].tree === tree).length));
      expect(most, cls).toBeLessThan(difficultySlots('hell'));
    }
  });

  test('every kit can hold Six Evolutions at once, from its trees together (HOR-2280, HOR-3413)', () => {
    for (const c of ROSTER) {
      const held = holdableEvolutions(kitFor(c.id)!.skills);
      expect(held.length, `${c.id}: ${held.join(', ')}`).toBeGreaterThanOrEqual(QUEST_NUMBERS.evolutions);
    }
    // A chain's steps are held side by side (HOR-1448), and the Barbarian's six need his Warcries' Battle Command.
    expect(holdableEvolutions(kitFor('amazon')!.skills)).toEqual(expect.arrayContaining(['iceArrow', 'freezingArrow']));
    expect(holdableEvolutions(kitFor('barbarian')!.skills)).toHaveLength(6);
  });

  test('an evolution that has evolved on still counts the step it was (HOR-5910)', () => {
    const barbarian = kitFor('barbarian')!.skills;
    // Every line evolved once and the two chains to their ends: five on the bar, six counted, no Bash learned again.
    const bar = ['frenzy', 'berserk', 'leapAttack', 'whirlingAxes', 'battleCommand', 'shout'];
    expect([...evolutionsHeld(bar, barbarian)].sort()).toEqual(['battleCommand', 'battleOrders', 'berserk', 'concentrate', 'frenzy', 'leapAttack', 'whirlingAxes'].sort());
    // A step held again beside its evolution counts once, and a base is no evolution.
    expect(evolutionsHeld(['concentrate', 'berserk', 'bash'], barbarian)).toEqual(new Set(['concentrate', 'berserk']));
    // A step its evolution keeps is on the bar, so it counts only there: Shout isn't an evolution, Defiance isn't held.
    expect(evolutionsHeld(['exile'], kitFor('paladin')!.skills)).toEqual(new Set(['exile']));
    // The Druid's wolves: Summon Grizzly counts Fenris and the Spirit Wolf it came through.
    expect(evolutionsHeld(['summonGrizzly'], kitFor('druid')!.skills)).toEqual(new Set(['summonGrizzly', 'summonFenris', 'summonSpiritWolf']));
  });

  test('M2: the High Council in one Act III', () => {
    const r = run({ difficulty: 'nightmare' });
    r.act(2);
    slayAll(r, COUNCIL);
    expect(r.done()).toEqual(['M2']);
    const normal = run();
    normal.act(2);
    slayAll(normal, COUNCIL);
    expect(normal.done()).toEqual([]);
  });

  test('M3: Duriel within 30 s of his coming', () => {
    const r = run({ difficulty: 'nightmare' });
    r.act(1, 360);
    const duriel = r.boss();
    r.quests.bossHit();
    r.at(360 + QUEST_NUMBERS.duriel);
    r.slay(duriel);
    expect(r.done()).toEqual(['M3']);
    const slow = run({ difficulty: 'nightmare' });
    slow.act(1, 360);
    const him = slow.boss();
    slow.quests.bossHit();
    slow.at(360 + QUEST_NUMBERS.duriel + 1);
    slow.slay(him);
    expect(slow.done()).toEqual([]);
  });

  test('M4: Mephisto untouched, his poison too', () => {
    const r = run({ difficulty: 'nightmare' });
    r.act(2);
    r.slay(r.boss());
    expect(r.done()).toEqual(['M4']);
  });

  test('M5: the three seal bosses, then Diablo before he weakens', () => {
    const r = run({ difficulty: 'nightmare' });
    r.act(3);
    slayAll(r, SEALS);
    const diablo = r.boss();
    r.quests.bossHit();
    r.slay(diablo);
    expect(r.done()).toEqual(['M5']);
    const two = run({ difficulty: 'nightmare' });
    two.act(3);
    slayAll(two, SEALS.slice(0, 2));
    const him = two.boss();
    two.quests.bossHit();
    two.slay(him);
    expect(two.done()).toEqual([]);
  });

  test('M6: six evolved skills held as an act boss falls', () => {
    const r = run({ difficulty: 'nightmare', evolutions: 6 });
    const boss = r.boss();
    r.quests.bossWeakened();
    r.slay(boss);
    expect(r.done()).toEqual(['M6']);
    const five = run({ difficulty: 'nightmare', evolutions: 5 });
    const andariel = five.boss();
    five.quests.bossWeakened();
    five.slay(andariel);
    expect(five.done()).toEqual([]);
  });

  test('H2: Pindleskin before Nihlathak comes', () => {
    const r = run({ difficulty: 'hell' });
    r.act(4);
    slayAll(r, ['Pindleskin']);
    expect(r.done()).toEqual(['H2']);
    const late = run({ difficulty: 'hell' });
    late.act(4);
    const pindle = late.named('Pindleskin');
    late.named('Nihlathak');
    late.slay(pindle);
    expect(late.done()).toEqual([]);
  });

  test('H3: the three Ancients within 30 s of their awakening', () => {
    const r = run({ difficulty: 'hell' });
    r.act(4, 1000);
    const ancients = ANCIENTS.map((name) => r.named(name));
    r.at(1000 + QUEST_NUMBERS.ancients);
    for (const e of ancients) r.slay(e);
    expect(r.done()).toEqual(['H3']);
    const slow = run({ difficulty: 'hell' });
    slow.act(4, 1000);
    const three = ANCIENTS.map((name) => slow.named(name));
    slow.slay(three[0]);
    slow.slay(three[1]);
    slow.at(1000 + QUEST_NUMBERS.ancients + 1);
    slow.slay(three[2]);
    expect(slow.done()).toEqual([]);
  });

  test("H4: Baal with N6's share of his damage from one tree (HOR-2543); H6: within 60 s of his coming", () => {
    const r = run({ difficulty: 'hell' });
    r.act(4, 2000);
    const baal = r.boss();
    r.quests.bossHit();
    r.deal('meteor', 800);
    r.deal('merc', 200);
    r.at(2000 + QUEST_NUMBERS.baal);
    r.slay(baal);
    expect(r.done().sort()).toEqual(['H4', 'H6']);
    const spread = run({ difficulty: 'hell' });
    spread.act(4, 2000);
    const him = spread.boss();
    spread.deal('meteor', 700);
    spread.deal('blizzard', 300);
    spread.at(2000 + QUEST_NUMBERS.baal + 1);
    spread.slay(him);
    expect(spread.done()).toEqual([]);
  });

  test('H5: Diablo untouched', () => {
    const r = run({ difficulty: 'hell' });
    r.act(3);
    const diablo = r.boss();
    r.quests.bossWeakened();
    r.slay(diablo);
    expect(r.done()).toEqual(['H5']);
  });

  /** A tier `tier` cleared in act `act`, with `affixes`, or the Cow tier. */
  function clear(r: Run, tier: number, act = 0, affixes: string[] = [], cow = false) {
    r.world.terror = { tier, level: 85 + tier, affixes, ...(cow && { cow: true as const }) };
    r.world.act = act;
    r.quests.tierCleared(r.world as World);
  }

  test('T1 the Cow tier; T3 tier 10; T5 No Potions in the Belt; T6 tier 20', () => {
    const save = emptySave();
    const cow = run({ difficulty: 'hell', tier: 1, save });
    clear(cow, 3, 0, [], true);
    expect(cow.done()).toEqual(['T1']);
    const ten = run({ difficulty: 'hell', tier: 1, save: emptySave() });
    clear(ten, QUEST_NUMBERS.terror10 - 1);
    expect(ten.done()).toEqual([]);
    const next = run({ difficulty: 'hell', tier: 1, save: ten.save });
    clear(next, QUEST_NUMBERS.terror10, 1, ['nobelt']);
    expect(next.done()).toEqual(['T3', 'T5']);
    const top = run({ difficulty: 'hell', tier: 1, save: emptySave() });
    clear(top, QUEST_NUMBERS.terror20);
    expect(top.done()).toEqual(['T3', 'T6']);
  });

  test("an uber is no act's boss: a Pandemonium level's and Uber Tristram's fall complete none of its quests, nor Every Act (HOR-2136)", () => {
    for (const [act, kind] of [[0, { uber: 'matron' }], [1, { uber: 'sands' }], [3, { uber: 'furnace' }], [0, { finale: true }]] as const) {
      const save = emptySave();
      const r = run({ difficulty: 'hell', tier: 12, save });
      r.act(act);
      r.world.terror = { tier: 12, level: 97, affixes: [], ...kind };
      r.slay(r.boss());
      expect(r.done(), JSON.stringify(kind)).toEqual([]);
      for (const other of [0, 1, 2, 3, 4].filter((a) => a !== act)) clear(run({ difficulty: 'hell', tier: 1, save }), 1, other);
      const last = run({ difficulty: 'hell', tier: 1, save });
      last.world.terror = { tier: 12, level: 97, affixes: [], ...kind };
      last.world.act = act;
      last.quests.tierCleared(last.world as World);
      expect(save.cain?.quests?.sorceress?.T2, JSON.stringify(kind)).toBeUndefined();
    }
    // Andariel herself, in a tier, still counts.
    const plain = run({ difficulty: 'hell', tier: 12 });
    plain.slay(plain.boss());
    expect(plain.done()).toContain('N4');
  });

  test('T2: a tier cleared in each of the five acts, across runs; the Cow tier is no act', () => {
    const save = emptySave();
    for (const act of [0, 1, 2, 3]) clear(run({ difficulty: 'hell', tier: 1, save }), 1, act);
    clear(run({ difficulty: 'hell', tier: 1, save }), 1, 0, [], true);
    expect(save.cain?.quests?.sorceress?.T2).toBeUndefined();
    const last = run({ difficulty: 'hell', tier: 1, save });
    clear(last, 1, 4);
    expect(last.done()).toContain('T2');
    expect(save.cain?.terror?.sorceress?.acts).toBe(0b11111);
  });

  test('T4: three tiers cleared with none lost between', () => {
    const save = emptySave();
    openTerror(save, 'sorceress', () => 0.5);
    clear(run({ difficulty: 'hell', tier: 1, save }), 1);
    clear(run({ difficulty: 'hell', tier: 1, save }), 2);
    // The third is lost (a death): the row starts over.
    beginTier(save, 'sorceress', 0, () => 0.5);
    tierLost(save, 'sorceress', () => 0.5);
    expect(save.cain?.terror?.sorceress?.row).toBe(0);
    for (const tier of [3, 4]) clear(run({ difficulty: 'hell', tier: 1, save }), tier);
    expect(save.cain?.quests?.sorceress?.T4).toBeUndefined();
    const third = run({ difficulty: 'hell', tier: 1, save });
    clear(third, 5);
    expect(third.done()).toContain('T4');
  });
});

describe('One Tree, gamed (HOR-2543): each way to reach 75% without a one-tree build, and how the rule counts it', () => {
  /**
   * A Hell Baal fight fed through the damage meter as play feeds it (damageMeter.ts meterDealt): each hit by World.source,
   * the mercenary's while World.player is his, a hit's overkill cut to the life he had. `cls` the hero's class.
   */
  function fight(cls: ClassName = 'sorceress') {
    const r = run({ difficulty: 'hell', cls });
    r.act(4);
    const baal = { rank: 'actBoss', name: 'Baal', life: 1e9 } as Enemy;
    const hero = {} as World['player'];
    const merc = { player: {} as World['player'] } as NonNullable<World['merc']>;
    const world = { time: 0, player: hero, merc, quests: r.quests, source: null } as unknown as World;
    r.boss();
    return {
      r,
      baal,
      /** `amount` from `source`, as the hero's (or with `asMerc` the mercenary's). */
      hit(source: string | null, amount: number, asMerc = false) {
        world.source = source;
        world.player = asMerc ? merc.player : hero;
        meterDealt(world, baal, amount);
        world.player = hero;
      },
      fall() {
        r.slay(baal);
        return r.done().includes('H4');
      },
    };
  }

  test("gear's procs count for no tree, even a proc of her own tree's skill: Cold Skills at 70% beside them fail it", () => {
    const f = fight();
    f.hit('blizzard', 700);
    f.hit('gear frozenOrb', 200);
    f.hit('gear chargedBolt', 100);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 3, share: 0.7 });
    expect(f.fall()).toBe(false);
  });

  test("the mercenary's damage, his own skills' and an aura he bears, counts against the share", () => {
    const f = fight();
    f.hit('blizzard', 700);
    f.hit('merc.jab', 150, true);
    // A Desert Mercenary's Holy Freeze, and whatever runs as him, is his (damageMeter.ts meterKey).
    f.hit('holyFreeze', 150, true);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 3, share: 0.7 });
    expect(f.fall()).toBe(false);
    const light = fight();
    light.hit('blizzard', 800);
    light.hit('merc.jab', 200, true);
    expect(light.fall()).toBe(true);
  });

  test("summons count by the tree of the skill that raised them: a Summoner's golems are his one tree, not a way round it", () => {
    const f = fight('necromancer');
    f.hit('golem', 500);
    f.hit('skeleton', 300);
    f.hit('boneSpear', 200);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 3, share: 0.8 });
    expect(f.fall()).toBe(true);
    // Golems beside curses and bone: no tree has three quarters.
    const mixed = fight('necromancer');
    mixed.hit('golem', 400);
    mixed.hit('curses', 300);
    mixed.hit('boneSpear', 300);
    expect(mixed.fall()).toBe(false);
  });

  test("an aura counts by its tree: the Paladin's own Offensive or Defensive; one from gear (or a merc's) for no tree", () => {
    const f = fight('paladin');
    f.hit('blessedHammer', 600);
    f.hit('holyFire', 400);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 1, share: 0.6 });
    expect(f.fall()).toBe(false);
    const geared = fight('paladin');
    geared.hit('blessedHammer', 700);
    geared.hit('gear holyFire', 300);
    expect(geared.r.quests.oneTreeShare()).toEqual({ tree: 1, share: 0.7 });
    expect(geared.fall()).toBe(false);
  });

  test('a boss who dies fast: the killing blow counts the life he had, never its overkill, and only from his coming', () => {
    const f = fight();
    f.baal.life = 300;
    f.hit('fireBall', 200);
    // Combat takes the life the meter counts (combat.ts damageEnemy).
    f.baal.life = 100;
    // One huge Ice Bolt finishes him: 100 of it is his life, the rest is overkill.
    f.hit('iceBolt', 1e6);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 1, share: 2 / 3 });
    expect(f.fall()).toBe(false);
  });

  test("a plain attack, Open Wounds, gear's thorns and a shrine are no tree's; poison is the skill's that laid it", () => {
    const f = fight('necromancer');
    f.hit('poisonNova', 760);
    for (const s of ['attack', 'open wounds', 'thorns (gear)', 'shrine']) f.hit(s, 60);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 2, share: 0.76 });
    expect(f.fall()).toBe(true);
    // A hit of no source at all is Other: no tree's.
    const none = fight();
    none.hit(null, 100);
    expect(none.r.quests.oneTreeShare()).toBeNull();
    expect(none.fall()).toBe(false);
  });

  test("his doom's blow counts nothing, and a death by doom completes no quest", () => {
    const f = fight();
    f.hit('blizzard', 100);
    f.hit('blizzard', Infinity);
    expect(f.r.quests.oneTreeShare()).toEqual({ tree: 3, share: 1 });
    f.r.quests.bossEbbing(f.baal);
    expect(f.fall()).toBe(false);
  });
});

describe('credit at the moment', () => {
  test("the class's mark is written owed and the save written then; a quest done before keeps its mark", () => {
    const r = run();
    r.slay(r.boss());
    expect(r.marks()).toEqual({ N4: 'o' });
    expect(r.writes()).toBe(1);
    r.save.cain!.quests!.sorceress!.N4 = 'u';
    const again = run({ save: r.save });
    again.slay(again.boss());
    expect(again.marks()).toEqual({ N4: 'u' });
    expect(again.writes()).toBe(0);
  });

  test("never from the save's records: a save with every difficulty slain and the tiers climbed has no quest done", () => {
    const save = emptySave({ unlocked: { sorceress: 'hell' }, baalSlain: { sorceress: 'hell' }, bestTimes: { normal: 1800, nightmare: 1800, hell: 1800 } });
    const r = run({ save, difficulty: 'hell' });
    expect(r.marks()).toEqual({});
  });

  test("a run that doesn't count writes nothing, and the harness reads what it would have completed", () => {
    const before = questsReported().length;
    const r = run({ counts: false, freed: false });
    r.slay(r.boss());
    expect(r.done()).toEqual(['N4']);
    expect(r.save.cain).toBeUndefined();
    expect(r.writes()).toBe(0);
    expect(questsReported().slice(before)).toEqual(['N4']);
    // Its Terror tallies are the page's, never the save's.
    const save = emptySave();
    save.cain = { freed: 'sorceress' };
    const tier = run({ counts: false, save, difficulty: 'hell', tier: 1 });
    tier.world.terror = { tier: 1, level: 86, affixes: [] };
    tier.quests.tierCleared(tier.world as World);
    expect(save.cain.terror).toBeUndefined();
  });

  test('the Search for Cain in a run that does not count frees no one', () => {
    const r = run({ counts: false, freed: false });
    r.quests.cainFreed(r.world as World);
    expect(r.save.cain).toBeUndefined();
  });
});

describe('counted runs (§8)', () => {
  test('a clean page counts; a dev build, a play-changing parameter or automation never does', () => {
    expect(cleanPage('', false, false)).toBe(true);
    expect(cleanPage('?res=1.5&perf&camp', false, false)).toBe(true);
    expect(cleanPage('', true, false)).toBe(false);
    expect(cleanPage('', false, true)).toBe(false);
    for (const name of PLAY_PARAMS) expect(cleanPage(`?${name}=1`, false, false), name).toBe(false);
    expect(cleanPage('?god', false, false)).toBe(false);
  });

  test('every parameter config.ts DEBUG reads that changes play is listed', async () => {
    const { readFileSync } = await import('node:fs');
    const config = readFileSync('src/game/config.ts', 'utf8');
    const read = new Set([...config.matchAll(/params\.(?:get|has)\('([a-z]+)'\)/g)].map((m) => m[1]));
    // What only draws, or (?record, HOR-7086) only watches the run.
    const drawing = ['noshadows', 'nolights', 'res', 'texturelimit', 'webgl', 'phone', 'nophone', 'record'];
    for (const name of read) if (!drawing.includes(name)) expect(PLAY_PARAMS, name).toContain(name);
  });

  /** A run host as resume.ts's tests have it, its run counters `run`. */
  function host(cls: ClassName, difficulty: Difficulty, run: RunCounters): RunHost {
    const kit = kitFor(cls)!;
    const build: Build = newBuild(kit, difficulty);
    build.level = run.level;
    build.history = Array.from({ length: run.level - 1 }, () => 'level');
    const player = newPlayer(cls, {} as HeroView);
    const world = { difficulty, time: 900, kills: 0, gold: 0, act: 4, actStart: 600, player, events: [], belt: null, enemies: [], pickups: [] } as unknown as World;
    return {
      world,
      build,
      cls: () => cls,
      difficulty: () => difficulty,
      run: () => run,
      setRun: () => {},
      gearTotals: () => gearTotals({}),
      reset: () => {},
      hold: () => {},
      loadSkillArt: async () => {},
      settle: () => {},
      travel: async () => {},
    };
  }

  test('a tainted run stays tainted through CONTINUE on a clean page and into the hero kept from it', () => {
    localStorage.clear();
    const save = loadSave('sorceress');
    save.unlocked.sorceress = 'nightmare';
    const counters: RunCounters = { xp: 0, level: 3, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, tainted: true };
    const tainted = host('sorceress', 'normal', counters);
    // SAVE AND EXIT: the saved run, read back as CONTINUE reads it.
    keepRun(save, { ...takeSnapshot(tainted), act: 3, time: 600 });
    // Baal falls: she's kept for Nightmare.
    bankHero(save, takeSnapshot(tainted));
    writeSave(save);
    const read = loadSave('sorceress');
    expect(savedRun(read, 'sorceress')?.run.tainted).toBe(true);
    const kept = keptHero(read, 'sorceress');
    expect(kept?.run.tainted).toBe(true);
    // Her start from it carries it on, and so does the next hero kept from that run.
    const start = snapshotStart(kept!, 0);
    expect(start.run.tainted).toBe(true);
    expect(takeSnapshot(host('sorceress', 'nightmare', start.run)).run.tainted).toBe(true);
    // A clean run carries nothing.
    const clean = takeSnapshot(host('sorceress', 'normal', { ...counters, tainted: undefined }));
    expect('tainted' in clean.run && clean.run.tainted !== undefined).toBe(false);
    expect(readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(tainted))), 'sorceress', 'nightmare', true)?.run.tainted).toBe(true);
    // Anything but true is no saved run of ours.
    const odd = JSON.parse(JSON.stringify({ ...takeSnapshot(tainted), act: 3 }));
    odd.run.tainted = 'yes';
    expect(readSavedRun(odd, 'sorceress')).toBeNull();
  });

  test("Game's run carries the taint into the counters it saves, and takes a saved run's back", async () => {
    const { readFileSync } = await import('node:fs');
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('...(game.tainted && { tainted: true as const })');
    expect(game).toContain('if (run.tainted) game.tainted = true;');
    // Tainted unless clean, or the balance gate's career has its runs count (dev only, harnessHand.ts: HOR-2215); never an
    // online run, whose replay always counts (HOR-8181).
    expect(game).toContain('this.tainted = !this.onlineRun && !this.harnessCounts && !cleanPage(location.search, import.meta.env.DEV, navigator.webdriver === true);');
    expect(game).toContain("if (import.meta.env.DEV) {");
    expect(game).toContain('setCounts: (on) => void (game.harnessCounts = on),');
    // The game's own `counts` for Baal and the tiers is the harness's, untouched.
    expect(game).toContain('counts: tier !== null ? !this.terrorDebug : DEBUG.start === 0,');
  });
});

describe('save version 9: the record', () => {
  /** Every quest of every class done and used, and every tally: the worst case. */
  const full = (): CainRecord => ({
    freed: 'amazon',
    quests: Object.fromEntries(CLASSES.map((cls) => [cls, Object.fromEntries(QUEST_IDS.map((id) => [id, marksOf(id).at(-1)!]))])),
    terror: Object.fromEntries(CLASSES.map((cls) => [cls, { row: 9999, acts: 31 }])),
  });

  test('bounded by the table: under 2 KB at worst', () => {
    const record = readCain(full(), CLASSES)!;
    expect(Object.keys(record.quests!.sorceress!)).toHaveLength(24);
    expect(JSON.stringify(record).length).toBeLessThan(2048);
  });

  test('unknown ids, marks and classes are dropped, the rest kept', () => {
    const raw = {
      freed: 'druid',
      quests: { druid: { N1: 'o', N9: 'o', N6: 's', N3: 's', T6: 'u', toString: 'o' }, wanderer: { N1: 'o' } },
      terror: { druid: { row: 2, acts: 5 }, amazon: { row: -1, acts: 3 }, barbarian: { row: 1, acts: 64 } },
      extra: true,
    };
    expect(readCain(raw, CLASSES)).toEqual({ freed: 'druid', quests: { druid: { N1: 'o', N3: 's', T6: 'u' } }, terror: { druid: { row: 2, acts: 5 } } });
    expect(readCain({ freed: 'wanderer', quests: {} }, CLASSES)).toBeUndefined();
    expect(readCain('cain', CLASSES)).toBeUndefined();
  });

  test('a stored save keeps its record, an unknown id dropped', () => {
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify(emptySave({ cain: { freed: 'paladin', quests: { paladin: { N4: 'o', Z1: 'o' } } } as unknown as CainRecord })));
    expect(loadSave('paladin').cain).toEqual({ freed: 'paladin', quests: { paladin: { N4: 'o' } } });
  });

  test('an old version-8 save loads as it is, with no Cain, and is written back as version 9', () => {
    localStorage.clear();
    localStorage.setItem(KEY, JSON.stringify({ ...emptySave({ gold: 4321, unlocked: { barbarian: 'hell' } }), version: 8 }));
    const save = loadSave('barbarian');
    expect(save.gold).toBe(4321);
    expect(save.unlocked.barbarian).toBe('hell');
    expect(save.cain).toBeUndefined();
    expect((JSON.parse(localStorage.getItem(KEY)!) as Save).version).toBe(26);
  });

  test('a save code carries the record there and back; an unknown id in a code is dropped, the rest kept', async () => {
    localStorage.clear();
    const save = loadSave('sorceress');
    save.gold = 99;
    save.cain = readCain(full(), CLASSES);
    const read = await readSaveCode(await saveCode(save));
    if (!('save' in read)) throw new Error(read.error);
    expect(read.save.cain).toEqual(save.cain);
    expect(read.save.gold).toBe(99);
    const edited = { ...save, cain: { freed: 'sorceress', quests: { sorceress: { M3: 'o', X9: 'o', M4: 'z' } } } } as unknown as Save;
    const odd = await readSaveCode(await saveCode(edited));
    if (!('save' in odd)) throw new Error(odd.error);
    expect(odd.save.cain).toEqual({ freed: 'sorceress', quests: { sorceress: { M3: 'o' } } });
  });

  test('a version-8 code saying it has Cain is no code of the game\'s', async () => {
    localStorage.clear();
    const save = { ...loadSave('sorceress'), version: 8, cain: { freed: 'sorceress' } } as Save;
    const read = await readSaveCode(await saveCode(save));
    expect('error' in read).toBe(true);
  });

  test('lostTier zeroes the row, and only the row', () => {
    const save = emptySave({ cain: { freed: 'amazon', terror: { amazon: { row: 2, acts: 7 } } } });
    lostTier(save, 'amazon');
    expect(save.cain!.terror!.amazon).toEqual({ row: 0, acts: 7 });
  });
});

/**
 * The evolutions a build of `skills` can hold at once (HOR-3413): each base's chain of evolutions (upgrades.ts
 * evolvesInto) is held step by step, as a base comes back beside its evolution and evolves again once that has evolved
 * on (HOR-1073, HOR-1448: Cold Arrow beside Freezing Arrow into Ice Arrow); a base whose evolution `keeps` what it
 * does never comes back, so its chain gives one.
 */
function holdableEvolutions(skills: Record<string, SkillDef>): string[] {
  const held: string[] = [];
  for (const base of Object.values(skills).filter((s) => !s.evolved)) {
    const chain: string[] = [];
    for (let into = base.evolution?.into; into && !chain.includes(into); into = skills[into]?.evolution?.into) chain.push(into);
    held.push(...(base.evolution?.keeps ? chain.slice(-1) : chain));
  }
  return [...new Set(held)];
}
