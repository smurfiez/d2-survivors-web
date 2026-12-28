// HOR-7957: Akara keeps the build from before a hero's last re-draft or stats-only reset (HOR-8314), and restores it. A player (ko) asked to save the
// build before her reset, so a re-draft that came out worse can be undone. Kept until the hero banks again (her next
// Baal or Terror tier), restored free and once: the re-draft's own price is never given back. The save's own copy is the
// one restored (buildKept.ts), a top-level field the camp's actions alone write, so the server restores the build it
// stored, never one a page sends.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { AGAIN_RESTORE, akaraLines, type AkaraFacts } from '../src/game/akaraMenu.ts';
import { readBuildKept, restorable, RESTORED, RESTORE_LABEL, RESTORE_LASTS, RESTORE_REPLACES, restoreNote, standOf } from '../src/game/buildKept.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, keepRun, keptHero, loadSave, readSaveCode, saveCode, savedRun, statsToReset, upgradeSave, writeSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { forbidden } from '../src/game/online/runPatch.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { newPlayer } from '../src/game/player.ts';
import { takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { apply, commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { setSkillMod } from '../src/game/skillModSave.ts';
import { SKILL_MODS } from '../src/game/skillMods.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, rollChoices, type Build } from '../src/game/upgrades.ts';
import { simRandom } from '../src/game/simRandom.ts';
import { seedRandom } from './random.ts';
import { saveHash, stableJson } from '../online/src/saveHash.ts';

const CLS: ClassName = 'sorceress';

/** A run's host without Pixi, as tests/akaraPoints.test.ts has it. */
function fakeHost(cls: ClassName) {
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
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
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

/** `host`'s hero `levels` levels on, a card at random each, a chest now and then. */
function level(host: RunHost, levels: number) {
  const { world, build } = host;
  for (let i = 0; i < levels; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
}

let host: RunHost;
/** Her bank at level 40, and with `withRun` her saved run on from it at 44: a hero Akara can re-draft. */
function heroWithBank(withRun = true): Save {
  seedRandom(23);
  host = fakeHost(CLS);
  level(host, 39);
  host.world.time = 1800;
  const bank: SavedRun = JSON.parse(JSON.stringify(takeSnapshot(host)));
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'hell' }, gold: 50_000 };
  bankHero(save, bank);
  if (withRun) {
    level(host, 4);
    keepRun(save, { ...JSON.parse(JSON.stringify(takeSnapshot(host))), difficulty: 'nightmare', act: 3 });
  }
  return save;
}

let seed = 1;
const act = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seed++ });
const reset: ActionBody = { kind: 'akaraReset', cls: CLS };
const restore: ActionBody = { kind: 'restoreBuild', cls: CLS };
const builds = (save: Save) => JSON.stringify([keptHero(save, CLS)?.build, savedRun(save, CLS)?.build]);

beforeEach(() => localStorage.clear());

describe("Akara's re-draft keeps the build it replaces (HOR-7957)", () => {
  test('restoring puts the bank and the saved run back as they were, free, once; the re-draft stays paid', () => {
    const save = heroWithBank();
    const before = builds(save);
    const bankBefore = structuredClone(keptHero(save, CLS)!);
    expect(act(save, reset)).toMatchObject({ ok: true, done: { reset: 'free' } });
    expect(builds(save)).not.toBe(before);
    expect(restorable(save, CLS)).toEqual({ level: 40 });
    const spent = { gold: save.gold, resets: structuredClone(save.resets), paid: structuredClone(save.paidResets) };
    const r = act(save, restore);
    expect(r).toMatchObject({ ok: true, done: { restored: { run: true } } });
    expect(builds(save)).toBe(before);
    expect(keptHero(save, CLS)).toEqual(bankBefore);
    expect({ gold: save.gold, resets: save.resets, paid: save.paidResets }).toEqual(spent);
    expect(save.buildKept).toBeUndefined();
    expect(act(save, restore)).toMatchObject({ ok: false, error: 'nothing' });
  });

  test("her stats-only reset keeps the build too (HOR-8314): restoring puts her placed stat points back", () => {
    // Re-drafted first, her attribute picks back as points, placed on the camp's character screen: points to reset.
    const save = heroWithBank();
    act(save, reset);
    expect(act(save, { kind: 'spendPoints', cls: CLS, attribute: 'vitality', n: 10 }).ok).toBe(true);
    expect(statsToReset(save, CLS)).toBe(true);
    const before = builds(save);
    expect(act(save, { kind: 'akaraStats', cls: CLS })).toMatchObject({ ok: true });
    expect(builds(save)).not.toBe(before);
    expect(restorable(save, CLS)).toEqual({ level: 40 });
    expect(act(save, restore)).toMatchObject({ ok: true, done: { restored: { run: true } } });
    expect(builds(save)).toBe(before);
  });

  test('a re-draft taken after the first replaces what is kept: the build just before it', () => {
    const save = heroWithBank(false);
    act(save, reset);
    const first = builds(save);
    act(save, reset);
    act(save, restore);
    expect(builds(save)).toBe(first);
  });

  test('once her bank has moved on (her next Baal or Terror tier), there is nothing to restore', () => {
    const save = heroWithBank();
    act(save, reset);
    level(host, 2);
    host.world.time = 2400;
    bankHero(save, JSON.parse(JSON.stringify(takeSnapshot(host))));
    expect(restorable(save, CLS)).toBeNull();
    const now = stableJson(save);
    expect(act(save, restore)).toMatchObject({ ok: false, error: 'nothing' });
    expect(stableJson(save)).toBe(now);
  });

  test('a saved run played on since keeps the build it plays; the bank takes the old one', () => {
    const save = heroWithBank();
    const bankBefore = JSON.stringify(keptHero(save, CLS)!.build);
    act(save, reset);
    const run = savedRun(save, CLS)!;
    run.act = 4;
    const runNow = JSON.stringify(run.build);
    expect(act(save, restore)).toMatchObject({ ok: true, done: { restored: { run: false } } });
    expect(JSON.stringify(keptHero(save, CLS)!.build)).toBe(bankBefore);
    expect(JSON.stringify(savedRun(save, CLS)!.build)).toBe(runNow);
  });

  test('her Skill Modifier options come back where the skills are hers and a point is free', () => {
    const save = heroWithBank(false);
    const skill = keptHero(save, CLS)!.build.skills.find((s) => SKILL_MODS[s.id]?.length)?.id;
    expect(skill).toBeDefined();
    save.skillMods = { [CLS]: { points: 1, on: {} } };
    const option = SKILL_MODS[skill!]![0].id;
    expect(setSkillMod(save, CLS, skill!, option)).toBe(true);
    act(save, reset);
    // The re-draft's end frees the options on what it left out (redraftSteps.ts finish): taken off here as it would be.
    delete save.skillMods![CLS]!.on[skill!];
    act(save, restore);
    expect(save.skillMods![CLS]!.on[skill!]).toBe(option);
  });

  test('a start over or a swap drops it; an edited save keeps none', () => {
    const save = heroWithBank(false);
    act(save, reset);
    expect(act(save, { kind: 'akaraRestart', cls: CLS }).ok).toBe(true);
    expect(save.buildKept).toBeUndefined();
    const edited = heroWithBank(false);
    edited.leaderboard = { ...edited.leaderboard, edited: true };
    act(edited, reset);
    expect(edited.buildKept).toBeUndefined();
  });
});

describe('the build kept in the save', () => {
  test('a save from before it loads with none, and as it was', () => {
    const save = heroWithBank();
    const read = upgradeSave(JSON.parse(JSON.stringify(save)), { lastClass: CLS, hc: false }).save;
    expect(read.buildKept).toBeUndefined();
    expect(stableJson(read)).toBe(stableJson(upgradeSave(JSON.parse(JSON.stringify(save)), { lastClass: CLS, hc: false }).save));
  });

  test('a stored save keeps it through a write and a load; a save code never carries it', async () => {
    const save = heroWithBank();
    act(save, reset);
    writeSave(save);
    const loaded = loadSave(CLS);
    expect(loaded.buildKept).toEqual(save.buildKept);
    expect(restorable(loaded, CLS)).toEqual({ level: 40 });
    const code = await readSaveCode(await saveCode(save));
    expect('save' in code && code.save.buildKept).toBeUndefined();
    expect(readBuildKept({ sorceress: { bank: { not: 'a bank' }, at: 'x' }, nobody: save.buildKept![CLS] })).toBeUndefined();
  });

  test("the server restores the build its own save keeps, to the page copy's hash; a build sent with the action is never read", async () => {
    const save = heroWithBank();
    act(save, reset);
    const server = serverRules.upgrade(JSON.parse(JSON.stringify(save)), new Map()) as unknown as Save;
    expect(await saveHash(server)).toBe(await saveHash(save));
    const forged = { kind: 'restoreBuild', cls: CLS, build: { skills: [{ id: 'meteor', level: 20 }] }, bank: { run: { level: 99 } } };
    const sent = serverRules.readAction(JSON.parse(JSON.stringify(forged)));
    expect(sent).toEqual({ kind: 'restoreBuild', cls: CLS });
    const applied = serverRules.apply(server as never, sent!, 9, 1_700_000_000_000);
    expect(applied.ok).toBe(true);
    const page = structuredClone(save);
    expect(commit(page, { ...restore, seed: 9, stamp: 1_700_000_000_000 }).ok).toBe(true);
    expect(await saveHash((applied.ok ? applied.save : server) as unknown as Save)).toBe(await saveHash(page));
    expect(builds(page)).not.toContain('"level":20,"id":"meteor"');
  });

  test("a run's batch may never write it, and a hero with none kept is refused", () => {
    expect(forbidden({ path: ['buildKept', CLS], value: { at: 'x' } }, CLS)).toBe('buildKept');
    expect(forbidden({ path: ['buildKept', CLS, 'bank'], value: {} }, CLS)).toBe('buildKept');
    const save = heroWithBank();
    expect(apply(save, { ...restore, seed: 1 })).toMatchObject({ ok: false, error: 'nothing' });
    expect(readAction({ kind: 'restoreBuild', cls: 'nobody' })).toBeNull();
  });

  test('a bank and a run stand by difficulty, act, clock, level and experience', () => {
    const save = heroWithBank();
    const bank = keptHero(save, CLS)!;
    expect(standOf(bank)).toBe(`${bank.difficulty}|5|1800|40|${bank.run.xp}`);
  });
});

describe("Akara's menu", () => {
  const facts = (restore: AkaraFacts['restore']): AkaraFacts => ({
    name: 'Sorceress',
    level: 40,
    bank: { level: 40, redraft: 0, waiting: false },
    free: true,
    price: 1000,
    affordable: true,
    saved: null,
    glows: false,
    retired: [],
    restore,
  });

  test('lists the restore under the re-draft while a build is kept, its second click saying the new one goes', () => {
    expect(akaraLines(facts(null), 'main', null).map((l) => l.key)).toEqual(['reset', 'restart']);
    const lines = akaraLines(facts({ level: 40 }), 'main', null);
    expect(lines.map((l) => l.key)).toEqual(['reset', 'restore', 'restart']);
    expect(lines[1]).toMatchObject({ label: RESTORE_LABEL, notes: [{ text: restoreNote(40) }, { text: RESTORE_LASTS }] });
    expect(akaraLines(facts({ level: 40 }), 'main', 'restore')[1].notes.map((n) => n.text)).toEqual([RESTORE_REPLACES, AGAIN_RESTORE]);
  });

  test('every line a player reads in Korean, Simplified and Traditional Chinese', () => {
    const lines = [RESTORE_LABEL, restoreNote(40), RESTORE_LASTS, RESTORE_REPLACES, 'Click again to restore', 'Tap again to restore', RESTORED];
    for (const [dict, check] of [
      [ko, untranslated],
      [zh, untranslatedChinese],
      [zhTW, untranslatedChinese],
    ] as const) {
      const t = new Translator([dict as Record<string, string>]);
      expect(lines.filter((line) => check(t, line) !== null)).toEqual([]);
    }
  });
});
