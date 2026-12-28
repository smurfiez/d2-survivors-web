// HOR-3213 (the owner, 25 Oct): Akara's re-draft gives back Cain's Tomes and Books too, to be chosen again, and a Token
// of Absolution is a free full re-draft, the same as hers, in the camp or in the middle of a run, taking no gold and
// none of her free ones. "Re-draft is a delicate process": the hero gets back every pick she earned, no fewer and no
// more than a legit hero of hers holds (meta.ts legitMost), and is never flagged. So each path here is checked exactly:
// her stat points, her skill picks (placed and still owed), her Tomes and Books (each lands once, never twice, never
// lost), the run's saved act start (no old build carried back over a Save and Exit, a death or a closed tab), and her
// record read by the service's own checks. tests/statPointsFuzz.test.ts drives the same paths at random.
import { simRandom } from '../src/game/simRandom.ts';
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { applyGifts, handOver, useQuestItem } from '../src/game/cainRewards.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { absolve, absolveInRun, applyRunPowerUps, bankHero, freeReset, keptHero, legitMost, loadSave, resetHero, restartHero, retiredOf, savedRun, swapRetired, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { cainGifts, QUEST_IDS, questDef, type QuestId, type QuestMark } from '../src/game/quests.ts';
import { readSavedRun, replayHero, resetRun, restoreRun, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { standing } from '../src/game/saveCheck.ts';
import type { Player, World } from '../src/game/types.ts';
import {
  applyChoice,
  applyRedraft,
  ATTRIBUTES,
  bankPoints,
  banksPoints,
  heldPicks,
  newBuild,
  openChest,
  redraftChoices,
  rollLevelUp,
  skillSlots,
  passiveSlots,
  spendPoints,
  statPoints,
  type Build,
} from '../src/game/upgrades.ts';
import { d2StatPointsAtClear } from '../src/leaderboard/rules.ts';
import { seedRandom } from './random.ts';
import { refusedFor } from './recordOf.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];

beforeEach(() => localStorage.clear());

/** A run of `cls` on `save` without Pixi, as Game.reset makes one: Charsi's ranks on its build, Cain's gifts on her. */
function runOf(save: () => Save, cls: ClassName, difficulty: 'normal' | 'nightmare' | 'hell' = 'hell') {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, difficulty);
      applyRunPowerUps(save(), build);
      const player = newPlayer(cls, {} as HeroView);
      applyGifts(player, cainGifts(save(), cls), 1);
      world = { difficulty, tomesReached: 3, time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  host.reset();
  return host;
}

/** `levels` levels on `host`'s run, a card at random each (a hand of points banked), a chest every fifth, some points placed. */
function play(host: RunHost, levels: number) {
  const { world, build } = host;
  for (let i = 0; i < levels && host.run().level < 99; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollLevelUp(build, world);
    if (banksPoints(choices)) bankPoints(build);
    else applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
    if (build.unspent && simRandom() < 0.5) spendPoints(build, world.player, ATTRIBUTES[Math.floor(simRandom() * 4)], 1 + Math.floor(simRandom() * build.unspent));
  }
}

/** Every card of a re-draft taken at random on `build` and `world` until none is left, as the level-up's screens take them. */
function redraftAll(build: Build, world: World, owed: number, difficulty: 'normal' | 'nightmare' | 'hell' = 'hell') {
  const passed = new Set<string>();
  for (let hand = 0; hand < 400; hand++) {
    const choices = redraftChoices(build, owed, difficulty, passed);
    if (choices.length === 0) break;
    // Her evolution when it's offered, as a player who takes them as they come (tests/redraft.test.ts).
    const evolve = choices.findIndex(({ choice }) => choice.type === 'evolve');
    const i = evolve >= 0 ? evolve : Math.floor(simRandom() * choices.length);
    owed -= applyRedraft(build, world, choices[i].choice, choices[i].levels).placed;
  }
  return owed;
}

/** Every number on two heroes the same, near enough (shares add up in floating point), but her life now. */
function sameHero(live: Player, fresh: Player, where: string) {
  const walk = (a: unknown, b: unknown, path: string) => {
    if (typeof a === 'number' && typeof b === 'number') {
      if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))) throw new Error(`${where}: ${path} is ${a}, a hero made afresh has ${b}`);
      return;
    }
    if (typeof a === 'function' || typeof b === 'function') return;
    // A record made as it's first needed (her resistances) is one of nothing where the other has none yet.
    if (a === undefined && b && typeof b === 'object') a = {};
    if (b === undefined && a && typeof a === 'object') b = {};
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (path === '' && (key === 'life' || key === 'view' || key === 'sprite')) continue;
        const x = (a as Record<string, unknown>)[key];
        const y = (b as Record<string, unknown>)[key];
        // A passive at 0 is one not applied; an unset cast speed is a whole one (fcr.ts).
        const unset = key === 'fcrSpeed' ? 1 : 0;
        if ((x === undefined && y === unset) || (x === unset && y === undefined)) continue;
        walk(x, y, `${path}.${key}`);
      }
      return;
    }
    if (a !== b) throw new Error(`${where}: ${path} is ${String(a)}, a hero made afresh has ${String(b)}`);
  };
  walk(live, fresh, '');
}

/** A hero made afresh by `history`, as CONTINUE's restoreRun replays one: her levels, her picks, her Charsi's ranks and Cain's gifts. */
function freshHero(save: Save, cls: ClassName, history: string[]) {
  const player = newPlayer(cls, {} as HeroView);
  applyGifts(player, cainGifts(save, cls), 1);
  replayHero(player, history, gearTotals({}));
  return player;
}

/** A save whose `cls` has beaten Hell's Baal, Cain freed, his quests `marks`. */
function saveWith(cls: ClassName, marks: Partial<Record<QuestId, QuestMark>> = {}): Save {
  const save = loadSave(cls);
  save.unlocked = { [cls]: 'hell' };
  save.baalSlain = { [cls]: 'hell' };
  save.cain = { freed: cls, quests: { [cls]: { ...marks } } };
  save.gold = 0;
  return save;
}

/** Cain hands `cls` quest `id`'s reward: owed, then in her bag. */
function earn(save: Save, cls: ClassName, id: QuestId): Item {
  ((save.cain!.quests ??= {})[cls] ??= {})[id] = 'o';
  const item = handOver(save, cls).given.find((i) => i.quest === id);
  expect(item, id).toBeDefined();
  return item!;
}

/** Her Tomes and Books, read and earned: each quest's mark, and how many of its items she holds. */
function ledger(save: Save, cls: ClassName) {
  const marks = save.cain?.quests?.[cls] ?? {};
  const items = [...(save.inventoryByClass[cls] ?? []), ...(save.stashTabs[cls] ?? [])];
  return QUEST_IDS.filter((id) => ['tome', 'book'].includes(questDef(id).reward) && marks[id]).map((id) => ({ id, mark: marks[id], items: items.filter((i) => i.quest === id).length }));
}

/** Each Tome and Book she earned lands once: read (no item left), given (its one item in her bag) or owed (with Cain). */
function landsOnce(save: Save, cls: ClassName) {
  for (const { id, mark, items } of ledger(save, cls)) expect({ id, mark, items }).toEqual({ id, mark, items: mark === 'g' ? 1 : 0 });
  const gifts = cainGifts(save, cls);
  const read = ledger(save, cls).filter(({ mark }) => mark !== 'o' && mark !== 'g');
  expect(ATTRIBUTES.reduce((n, a) => n + gifts.attributes[a], 0)).toBe(5 * read.filter(({ id }) => questDef(id).reward === 'tome').length);
  expect(gifts.trees.reduce((n, t) => n + t, 0)).toBe(read.filter(({ id }) => questDef(id).reward === 'book').length);
}

/** A level-`level` Hell hero of `cls` banked as Baal fell, played at random from level 1 (seeded). */
function bankedHero(cls: ClassName, level: number, seed: number) {
  seedRandom(seed);
  const save = saveWith(cls, { N3: 's', M3: 'v', N6: '2', M6: '1', N4: 'u', N5: 'u' });
  const host = runOf(() => save, cls);
  play(host, level - 1);
  host.world.act = 4;
  const bank = JSON.parse(JSON.stringify(takeSnapshot(host))) as SavedRun;
  bankHero(save, bank);
  return { save, bank };
}

describe('a run reset where she stands is the hero her levels make (resume.ts resetRun, upgrades.ts unlearnBuild)', () => {
  test('every class: reset, she is a hero made afresh from her levels; re-drafted and her points placed, the one her new history makes', () => {
    for (const cls of CLASSES) {
      for (const seed of [1, 2, 3]) {
        seedRandom(seed * 31 + CLASSES.indexOf(cls));
        const save = saveWith(cls, { N3: 's', N6: '3', N4: 'u' });
        const host = runOf(() => save, cls);
        play(host, 40 + seed * 15);
        const { build, world } = host;
        const kit = kitFor(cls)!;
        const points = statPoints(build);
        const picks = heldPicks(kit, build);
        const owed = resetRun(host, kit, { points: Infinity, picks: Infinity });
        expect(owed, `${cls} ${seed}: every pick back to re-draft`).toBe(picks);
        expect(statPoints(build), `${cls} ${seed}: every stat point back to place`).toBe(points);
        expect([build.skills, build.passives, build.trees, build.banished.size]).toEqual([[], {}, [0, 0, 0], 0]);
        expect(build.history!.every((step) => step === 'level' || step === 'bank')).toBe(true);
        sameHero(world.player, freshHero(save, cls, build.history!), `${cls} ${seed} reset`);
        const left = redraftAll(build, world, owed);
        // Every pick placed or still owed: never fewer, never more (applyRedraft's rule).
        expect(heldPicks(kit, build) + left, `${cls} ${seed}`).toBe(picks);
        while (build.unspent) spendPoints(build, world.player, ATTRIBUTES[Math.floor(simRandom() * 4)], 1 + Math.floor(simRandom() * build.unspent));
        expect(statPoints(build)).toBe(points);
        sameHero(world.player, freshHero(save, cls, build.history!), `${cls} ${seed} re-drafted`);
      }
    }
  });
});

describe('a Token of Absolution in the camp (HOR-3213): the same re-draft as Akara\'s, free', () => {
  test("her bank reset, its picks owed and her points back, the Token spent, no gold and none of her free resets; Tomes and Books back to read", () => {
    const { save, bank } = bankedHero('paladin', 80, 5);
    save.resets = { paladin: ['nightmare'] };
    save.gold = 7;
    const token = earn(save, 'paladin', 'M2');
    landsOnce(save, 'paladin');
    const kit = kitFor('paladin')!;
    const use = absolve(save, 'paladin', token);
    expect(use?.kind).toBe('used');
    // Spent: marked used, gone from her bag.
    expect(save.cain!.quests!.paladin!.M2).toBe('u');
    expect(save.inventoryByClass.paladin!.some((i) => i.id === token.id)).toBe(false);
    // Free: no gold, none of her free resets (one is still hers), no paid count.
    expect([save.gold, save.resets, save.paidResets, freeReset(save, 'paladin')]).toEqual([7, { paladin: ['nightmare'] }, undefined, 'hell']);
    const now = keptHero(save, 'paladin')!;
    expect(statPoints(now.build)).toBe(statPoints(bank.build));
    expect(now.run.redraft).toBe(heldPicks(kit, bank.build));
    expect(now.build.skills).toEqual([]);
    // Cain's Tomes and Books in her bag to read again; the Potion and the Scroll stay used.
    expect(ledger(save, 'paladin').map(({ id, mark }) => `${id}:${mark}`)).toEqual(['N3:g', 'N6:g', 'M3:g', 'M6:g']);
    expect(cainGifts(save, 'paladin')).toMatchObject({ life: 20, resist: 10, trees: [0, 0, 0], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 } });
    landsOnce(save, 'paladin');
    expect(standing(save, 'paladin', now.build)).toEqual({ counts: true });
    // Her second Token works the same; a spent one does nothing.
    const second = earn(save, 'paladin', 'T2');
    expect(absolve(save, 'paladin', second)?.kind).toBe('used');
    expect(absolve(save, 'paladin', token)).toEqual({ kind: 'copy', had: true });
  });

  test('with no bank (no Baal yet) nothing happens: the Token is kept', () => {
    const save = saveWith('amazon');
    const token = earn(save, 'amazon', 'M2');
    expect(absolve(save, 'amazon', token)).toBeNull();
    expect(save.cain!.quests!.amazon!.M2).toBe('g');
    expect(save.inventoryByClass.amazon).toContain(token);
  });

  test('Tomes and Books with no room wait with Cain, owed, never lost', () => {
    const { save } = bankedHero('sorceress', 60, 8);
    const token = earn(save, 'sorceress', 'M2');
    // A bag full but for the Token's cell.
    const bag = save.inventoryByClass.sorceress!;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 10; x++) if (!bag.some((i) => i.at!.x === x && i.at!.y === y)) bag.push({ id: `r${x}${y}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 1, mods: [], at: { x, y } } as Item);
    expect(absolve(save, 'sorceress', token)).toMatchObject({ kind: 'used', handover: { given: [] } });
    expect(ledger(save, 'sorceress').map(({ mark }) => mark)).toEqual(['o', 'o', 'o', 'o']);
    landsOnce(save, 'sorceress');
  });
});

describe("Akara's re-draft gives the Tomes and Books back too (HOR-3213)", () => {
  test('re-pickable, read once each; through a reload, a run, Save and Exit and CONTINUE in the middle of re-picking', async () => {
    const { save } = bankedHero('amazon', 70, 3);
    expect(cainGifts(save, 'amazon').attributes.vitality).toBe(5);
    expect(resetHero(save, 'amazon')).toBe('free');
    const given = handOver(save, 'amazon').given;
    expect(given.map((i) => i.quest).sort()).toEqual(['M3', 'M6', 'N3', 'N6']);
    landsOnce(save, 'amazon');
    // One Tome read, then the game closed and opened again.
    expect(useQuestItem(save, 'amazon', given.find((i) => i.quest === 'N3')!, 'dexterity')).toEqual({ kind: 'used' });
    writeSave(save);
    let loaded = loadSave('amazon');
    landsOnce(loaded, 'amazon');
    expect(ledger(loaded, 'amazon').map(({ id, mark }) => `${id}:${mark}`)).toEqual(['N3:d', 'N6:g', 'M3:g', 'M6:g']);
    // A run with the rest still to read: her gifts are the ones read, once.
    const host = runOf(() => loaded, 'amazon');
    expect(host.world.player.dexterity).toBe(newPlayerWith(loaded, 'amazon').dexterity);
    // A Book read in the run, then Save and Exit and CONTINUE: it stays read, once; the run's build doesn't carry it.
    const book = loaded.inventoryByClass.amazon!.find((i) => i.quest === 'N6')!;
    expect(useQuestItem(loaded, 'amazon', book, 3)).toEqual({ kind: 'used' });
    writeSave(loaded);
    loaded = loadSave('amazon');
    landsOnce(loaded, 'amazon');
    expect(cainGifts(loaded, 'amazon')).toMatchObject({ trees: [0, 0, 1], attributes: { dexterity: 5, vitality: 0 } });
    // Reading the same Book again does nothing: it's gone, and a copy of it would be one.
    expect(useQuestItem(loaded, 'amazon', book, 1)).toEqual({ kind: 'copy', had: true });
    landsOnce(loaded, 'amazon');
    // A death leaves them as they are: they're the class's, never the run's.
    expect(ledger(loaded, 'amazon').map(({ id, mark }) => `${id}:${mark}`)).toEqual(['N3:d', 'N6:3', 'M3:g', 'M6:g']);
  });
});

/** A hero made as Game.makePlayer makes her: Cain's gifts on. */
function newPlayerWith(save: Save, cls: ClassName) {
  const player = newPlayer(cls, {} as HeroView);
  applyGifts(player, cainGifts(save, cls), 1);
  return player;
}

/**
 * A run of `cls`'s Hell hero banked at `level`, in Act III with `more` levels gained since the act began, its saved
 * run kept by a RunSaver as Game's: the run, the saver and the save.
 */
function midRun(cls: ClassName, level: number, more: number, seed: number) {
  const { save, bank } = bankedHero(cls, level, seed);
  const host = runOf(() => save, cls);
  const saver = new RunSaver(() => save, host);
  saver.started(cls, false);
  return {
    save,
    bank,
    host,
    saver,
    async begin() {
      await restoreRun(host, bank, { newRun: true });
      host.world.act = 2;
      host.world.actStart = host.world.time;
      saver.actBegan(3, 0);
      play(host, more);
      saver.checkpoint();
      writeSave(save);
    },
  };
}

describe('a Token of Absolution in the middle of a run (HOR-3213)', () => {
  test('re-drafted there and then at her level: every point and pick back exactly, the Token spent, nothing charged, her record one the service takes', async () => {
    for (const cls of CLASSES) {
      const run = midRun(cls, 70, 12, 11 + CLASSES.indexOf(cls));
      await run.begin();
      const { save, host, saver } = run;
      const kit = kitFor(cls)!;
      const token = earn(save, cls, 'M2');
      const before = { points: statPoints(host.build), picks: heldPicks(kit, host.build), level: host.build.level, slots: [skillSlots(host.build), passiveSlots(host.build)] };
      const rerolls = host.build.rerolls;
      const result = absolveInRun(save, cls, token, host, saver)!;
      expect(result.use.kind).toBe('used');
      expect(save.cain!.quests![cls]!.M2).toBe('u');
      expect([save.gold, save.resets, save.paidResets]).toEqual([0, undefined, undefined]);
      // Exactly hers: the points as they stood (a legit hero's, D2's at most), every pick to re-draft.
      expect(statPoints(host.build)).toBe(before.points);
      expect(before.points).toBeLessThanOrEqual(d2StatPointsAtClear(before.level));
      expect(result.owed).toBe(before.picks);
      expect(result.owed).toBeLessThanOrEqual(legitMost(save, kit, keptHero(save, cls)!).picks);
      const left = redraftAll(host.build, host.world, result.owed);
      expect(heldPicks(kit, host.build) + left).toBe(before.picks);
      expect([host.build.level, skillSlots(host.build), passiveSlots(host.build), host.build.rerolls]).toEqual([before.level, ...before.slots, rerolls]);
      // Every slot filled as her picks allow (HOR-2302's rule): a re-draft taking evolutions as they come.
      if (left === 0) expect([host.build.skills.length, Object.keys(host.build.passives).length]).toEqual(before.slots);
      while (host.build.unspent) spendPoints(host.build, host.world.player, 'vitality', host.build.unspent);
      expect(statPoints(host.build)).toBe(before.points);
      expect(standing(save, cls, host.build)).toEqual({ counts: true });
      // Her clear's record, read by the service's own checks.
      expect(refusedFor(save, cls, host.build), cls).toEqual([]);
      landsOnce(save, cls);
    }
  });

  test("Save and Exit right after it: CONTINUE never carries her old build back, nor hands placed points back twice", async () => {
    const run = midRun('barbarian', 80, 10, 4);
    await run.begin();
    const { save, host, saver } = run;
    const kit = kitFor('barbarian')!;
    const start = savedRun(save, 'barbarian')!;
    expect(start.build.skills.length).toBeGreaterThan(0);
    const result = absolveInRun(save, 'barbarian', earn(save, 'barbarian', 'M2'), host, saver)!;
    saver.checkpoint();
    writeSave(save);
    // Re-drafted, her points placed in the run: those she carried into the act stay placed in her saved run (HOR-2679).
    redraftAll(host.build, host.world, result.owed);
    const placedNow = spendPoints(host.build, host.world.player, 'strength', host.build.unspent ?? 0);
    saver.pointsPlaced('strength', placedNow);
    saver.checkpoint();
    writeSave(save);
    const kept = readSavedRun(JSON.parse(JSON.stringify(loadSave('barbarian').heroes!.barbarian!.run)), 'barbarian')!;
    // The act's start, reset: no skill of her old build, its picks owed to re-draft before CONTINUE plays it.
    expect(kept.build.skills).toEqual([]);
    expect(kept.run.redraft).toBe(heldPicks(kit, start.build));
    expect(statPoints(kept.build)).toBe(statPoints(start.build));
    // The points she placed are placed there, none to place twice: at most what the act's start gave back, less those.
    expect(kept.build.unspent ?? 0).toBe(Math.max(0, statPoints(start.build) - placedNow));
    expect(standing(save, 'barbarian', kept.build)).toEqual({ counts: true });
    // Her bank's re-draft is owed too, for her next start from it.
    expect(keptHero(save, 'barbarian')!.run.redraft).toBe(heldPicks(kit, run.bank.build));
  });

  test('a death right after it: her bank is reset, never her old build, and its re-draft gives every pick back', async () => {
    const run = midRun('necromancer', 75, 8, 6);
    await run.begin();
    const { save, host, saver } = run;
    const kit = kitFor('necromancer')!;
    absolveInRun(save, 'necromancer', earn(save, 'necromancer', 'M2'), host, saver);
    saver.checkpoint();
    writeSave(save);
    // She dies at once: the run and its saved run go.
    saver.ended('necromancer');
    writeSave(save);
    const loaded = loadSave('necromancer');
    expect(savedRun(loaded, 'necromancer')).toBeNull();
    const bank = keptHero(loaded, 'necromancer')!;
    expect(bank.build.skills).toEqual([]);
    expect(bank.run.redraft).toBe(heldPicks(kit, run.bank.build));
    expect(statPoints(bank.build)).toBe(statPoints(run.bank.build));
    expect(standing(loaded, 'necromancer', bank.build)).toEqual({ counts: true });
  });

  test('a closed tab in the middle of the picks: the saved run is the reset act start, read back, its picks owed', async () => {
    const run = midRun('sorceress', 72, 9, 9);
    await run.begin();
    const { save, host, saver } = run;
    const kit = kitFor('sorceress')!;
    const start = savedRun(save, 'sorceress')!;
    const result = absolveInRun(save, 'sorceress', earn(save, 'sorceress', 'M2'), host, saver)!;
    saver.checkpoint();
    writeSave(save);
    // Two cards taken, then the page goes (pagehide's checkpoint).
    for (let i = 0; i < 2; i++) {
      const [card] = redraftChoices(host.build, result.owed, 'hell');
      result.owed -= applyRedraft(host.build, host.world, card.choice, card.levels).placed;
    }
    saver.checkpoint();
    writeSave(save, true);
    const loaded = loadSave('sorceress');
    const kept = savedRun(loaded, 'sorceress')!;
    expect(kept.build.skills).toEqual([]);
    expect(kept.run.redraft).toBe(heldPicks(kit, start.build));
    expect(statPoints(kept.build)).toBe(statPoints(start.build));
    expect(loaded.cain!.quests!.sorceress!.M2).toBe('u');
  });

  test('a Terror tier run: her picks within what Hell\'s slots hold at 99, her stat points D2\'s at most', async () => {
    const run = midRun('druid', 99, 0, 12);
    await run.begin();
    const { save, host, saver } = run;
    host.setRun({ ...host.run(), terror: 7 });
    const kit = kitFor('druid')!;
    const before = statPoints(host.build);
    const result = absolveInRun(save, 'druid', earn(save, 'druid', 'T2'), host, saver)!;
    expect(statPoints(host.build)).toBe(before);
    expect(statPoints(host.build)).toBeLessThanOrEqual(d2StatPointsAtClear(99));
    expect(result.owed).toBeLessThanOrEqual(legitMost(save, kit, keptHero(save, 'druid')!).picks);
    const left = redraftAll(host.build, host.world, result.owed);
    expect(heldPicks(kit, host.build) + left).toBe(result.owed);
    expect(refusedFor(save, 'druid', host.build)).toEqual([]);
  });

  test('no bank, nothing happens: the Token is kept, the run as it was', async () => {
    const save = saveWith('assassin');
    const host = runOf(() => save, 'assassin');
    play(host, 30);
    const build = JSON.stringify({ ...host.build, banished: [...host.build.banished] });
    const token = earn(save, 'assassin', 'M2');
    expect(absolveInRun(save, 'assassin', token, host, new RunSaver(() => save, host))).toBeNull();
    expect(save.cain!.quests!.assassin!.M2).toBe('g');
    expect(JSON.stringify({ ...host.build, banished: [...host.build.banished] })).toBe(build);
  });
});

/** A bank of `cls` at `level` with `banks` level-ups banked as points, as she stood on `difficulty` in act `act`. */
function bankAt(cls: ClassName, level: number, banks: number, difficulty: 'normal' | 'nightmare' | 'hell', act: number): SavedRun {
  const history = [...Array.from({ length: level - 1 }, () => 'level'), ...Array.from({ length: banks }, () => 'bank')];
  const continued = difficulty !== 'normal';
  return {
    version: 1,
    cls,
    difficulty,
    act,
    time: 1800,
    run: { xp: 0, level, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, ...(continued && { continuedAt: 900, pastBaal: difficulty === 'hell' ? 2 : 1 }) },
    build: { level, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 2, skips: 2, banishes: 2, history, unspent: 5 * banks },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  } as SavedRun;
}

describe("a replay's Baal on a lower difficulty keeps the Tome her bank had reached (HOR-3213, as HOR-3128)", () => {
  test("banked past Nightmare's Act III, she replays Normal and is banked at its Baal: every re-draft gives back her 385, through a reload", () => {
    const save = saveWith('assassin');
    save.unlocked = { assassin: 'nightmare' };
    save.baalSlain = { assassin: 'normal' };
    // 75 levels' 375 and Normal's and Nightmare's Tomes, earned in her Nightmare run past its Act III.
    bankHero(save, bankAt('assassin', 76, 77, 'nightmare', 4));
    expect(legitMost(save, kitFor('assassin')!, keptHero(save, 'assassin')!).points).toBe(385);
    // Her Normal replay's Baal banks her there, the points she holds the same.
    bankHero(save, bankAt('assassin', 76, 77, 'normal', 5));
    writeSave(save);
    const loaded = loadSave('assassin');
    expect(legitMost(loaded, kitFor('assassin')!, keptHero(loaded, 'assassin')!).points).toBe(385);
    expect(resetHero(loaded, 'assassin')).toBe('free');
    expect(statPoints(keptHero(loaded, 'assassin')!.build)).toBe(385);
    // A Token the same.
    const token = earn(loaded, 'assassin', 'M2');
    expect(absolve(loaded, 'assassin', token)?.kind).toBe('used');
    expect(statPoints(keptHero(loaded, 'assassin')!.build)).toBe(385);
    expect(standing(loaded, 'assassin', keptHero(loaded, 'assassin')!.build)).toEqual({ counts: true });
  });

  test('a restart starts her Tomes over; a swap brings back hers', () => {
    const save = saveWith('assassin');
    save.unlocked = { assassin: 'nightmare' };
    bankHero(save, bankAt('assassin', 76, 77, 'nightmare', 4));
    bankHero(save, bankAt('assassin', 76, 77, 'normal', 5));
    expect(save.heroes!.assassin!.tomes).toBe(2);
    expect(restartHero(save, 'assassin')).toBe(true);
    expect(save.heroes?.assassin?.tomes).toBeUndefined();
    expect(retiredOf(save, 'assassin')[0].tomes).toBe(2);
    expect(swapRetired(save, 'assassin', 0)).toBe(true);
    expect(save.heroes!.assassin!.tomes).toBe(2);
  });
});

describe('old saves (HOR-3213)', () => {
  test('a Token used before stays used; Tomes and Books read before become re-pickable at the next re-draft, and the hero stays legit', () => {
    const { save, bank } = bankedHero('paladin', 85, 21);
    // As an older build left it: both Tokens used, the Tomes and Books read since.
    Object.assign(save.cain!.quests!.paladin!, { M2: 'u', T2: 'u', H3: 'e', H6: '3' });
    writeSave(save);
    const loaded = loadSave('paladin');
    expect(loaded.cain!.quests!.paladin).toMatchObject({ M2: 'u', T2: 'u', N3: 's', M3: 'v', H3: 'e', N6: '2', M6: '1', H6: '3' });
    expect(standing(loaded, 'paladin', keptHero(loaded, 'paladin')!.build)).toEqual({ counts: true });
    expect(refusedFor(loaded, 'paladin', keptHero(loaded, 'paladin')!.build)).toEqual([]);
    expect(resetHero(loaded, 'paladin')).toBe('free');
    handOver(loaded, 'paladin');
    expect(loaded.cain!.quests!.paladin).toMatchObject({ M2: 'u', T2: 'u', N3: 'g', M3: 'g', H3: 'g', N6: 'g', M6: 'g', H6: 'g' });
    landsOnce(loaded, 'paladin');
    expect(statPoints(keptHero(loaded, 'paladin')!.build)).toBe(statPoints(bank.build));
  });

  test("a hero Akara re-drafted on an older build loads and re-drafts again as any", () => {
    const { save, bank } = bankedHero('assassin', 66, 2);
    // Re-drafted before this change: reset, re-drafted, her Tomes left read.
    expect(resetHero(save, 'assassin')).toBe('free');
    const reset = keptHero(save, 'assassin')!;
    const kit = kitFor('assassin')!;
    const world = { difficulty: 'hell', tomesReached: 3, player: newPlayer('assassin', {} as HeroView), events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
    const build = newBuild(kit, 'hell');
    Object.assign(build, { level: reset.build.level, history: [...reset.build.history], unspent: reset.build.unspent });
    const left = redraftAll(build, world, reset.run.redraft ?? 0);
    expect(heldPicks(kit, build) + left).toBe(heldPicks(kit, bank.build));
    save.cain!.quests!.assassin = { N3: 's', M3: 'v', N6: '2', M6: '1' };
    writeSave(save);
    const loaded = loadSave('assassin');
    expect(standing(loaded, 'assassin', keptHero(loaded, 'assassin')!.build)).toEqual({ counts: true });
    expect(resetHero(loaded, 'assassin')).not.toBeNull();
    expect(Object.values(loaded.cain!.quests!.assassin!)).toEqual(['o', 'o', 'o', 'o']);
  });
});
