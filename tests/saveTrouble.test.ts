// HOR-591: a Korean player pressed SAVE AND EXIT and found a new run at level 1. Their report came
// at 0:02 of that new run on a page open since at least 4:11 (its log still held that minute's warnings), with no error
// from a resume: the exit and the restart were in one page, where CONTINUE reads the save in memory. What leaves no
// trace there is leaving Act I, which saves nothing, and a short Esc menu left out the line saying so. SAVE AND
// EXIT now says it in D2's popup first, and says so when the browser won't store the save (a write it refused was
// swallowed). A stored saved run the strict reader refuses, or a save that isn't JSON, is kept aside untouched and
// the main menu says so, where both were dropped without a word; the reader is as strict as before.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { heroOf, loadSave, retiredOf, writeSave, type Save } from '../src/game/meta.ts';
import type { RunHost, SavedRun } from '../src/game/resume.ts';
import { exitWarning, RunSaver } from '../src/game/runSave.ts';
import { ACT_ONE_NOTE, MAX_ASIDE_CHARS, resetSaveTrouble, saveWritable, takeSaveNote, UNWRITABLE_NOTE } from '../src/game/saveTrouble.ts';

const KEY = 'd2-survivors/save/v1';

/** A version 7 save, its saved runs and kept heroes as it kept them (read through the one-hero migration, HOR-2275). */
const emptySave = (changes: Record<string, unknown> = {}): Save => ({
  version: 7,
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

/** A level-1 Barbarian saved as Act II began, as the game writes one. */
const barbarianRun = (): SavedRun => ({
  version: 1,
  cls: 'barbarian',
  difficulty: 'normal',
  act: 2,
  time: 360,
  run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null },
  build: {
    level: 1,
    skills: [],
    passives: {},
    banished: [],
    attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    trees: [0, 0, 0],
    rerolls: 0,
    skips: 0,
    banishes: 0,
    history: [],
  },
  hero: { revives: 0 },
  world: { kills: 0, belt: null },
});

const store = (save: unknown) => localStorage.setItem(KEY, JSON.stringify(save));
const errors = () => diagnostics.log.entries.filter((e) => e.level === 'error' && e.text.startsWith('save:')).map((e) => e.text);
const refuseWrites = () =>
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
  });

beforeEach(() => {
  resetSaveTrouble();
  diagnostics.log.clear();
});

describe('a saved run this version will not start', () => {
  test('is kept aside untouched, never read, and the main menu says so once', () => {
    // Its build says level 2, its counters level 1: readSavedRun refuses it, as before.
    const refused = { ...barbarianRun(), build: { ...barbarianRun().build, level: 2 } };
    store(emptySave({ runs: { barbarian: refused as unknown as SavedRun, sorceress: { ...barbarianRun(), cls: 'sorceress' } } }));
    const save = loadSave('barbarian');
    // As strict as ever: the refused one isn't loaded, half or whole; the other hero's is.
    expect(heroOf(save, 'barbarian')?.run).toBeUndefined();
    expect(heroOf(save, 'sorceress')?.run?.act).toBe(2);
    expect(JSON.parse(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)!)).toEqual(refused);
    expect(localStorage.getItem(`${KEY}/unreadable/run/sorceress`)).toBeNull();
    const note = takeSaveNote();
    expect(note?.title).toBe('A saved run could not be read');
    expect(note?.text).toContain("The Barbarian's saved run");
    expect(note?.text).toContain('kept aside');
    // Read again (the campfire, a reload into the run): kept, and not said twice.
    loadSave('barbarian');
    expect(takeSaveNote()).toBeNull();
    // The next write drops it from the save, but not from where it was kept.
    writeSave(save);
    expect(JSON.parse(localStorage.getItem(KEY)!).heroes?.barbarian).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)!)).toEqual(refused);
    expect(errors()[0]).toContain("the barbarian's saved run could not be read; kept aside");
  });

  test('one with more revives than Charsi sold, or on a difficulty not opened, is kept aside too', () => {
    store(emptySave({ runs: { barbarian: { ...barbarianRun(), hero: { revives: 1 } } } }));
    expect(loadSave('barbarian').heroes).toBeUndefined();
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).not.toBeNull();
    // A good one is no trouble: nothing aside, nothing said.
    localStorage.removeItem(`${KEY}/unreadable/run/barbarian`);
    resetSaveTrouble();
    store(emptySave({ ranks: { resurrect: 1 }, runs: { barbarian: { ...barbarianRun(), hero: { revives: 1 } } } }));
    expect(heroOf(loadSave('barbarian'), 'barbarian')?.run?.hero.revives).toBe(1);
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).toBeNull();
    expect(takeSaveNote()).toBeNull();
  });

  test("past the cap, or where storage won't keep it, it's said it wasn't kept", () => {
    const huge = { ...barbarianRun(), build: { ...barbarianRun().build, history: ['x'.repeat(MAX_ASIDE_CHARS)] } };
    store(emptySave({ runs: { barbarian: huge as unknown as SavedRun } }));
    expect(loadSave('barbarian').heroes).toBeUndefined();
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).toBeNull();
    expect(takeSaveNote()?.text).toContain('would not keep it aside');
  });
});

describe('a save that is not JSON', () => {
  test('is kept aside as before, and the main menu says so', () => {
    localStorage.setItem(KEY, '{"gold": 12');
    expect(loadSave('sorceress').gold).toBe(0);
    expect(localStorage.getItem(`${KEY}/unreadable`)).toBe('{"gold": 12');
    expect(takeSaveNote()).toMatchObject({ title: 'Your save could not be read' });
    // Not a record either ("[]", a number): kept the same way, not dropped.
    resetSaveTrouble();
    localStorage.setItem(KEY, '[1, 2]');
    loadSave('sorceress');
    expect(localStorage.getItem(`${KEY}/unreadable`)).toBe('[1, 2]');
    expect(takeSaveNote()?.title).toBe('Your save could not be read');
  });
});

describe('a write the browser refuses', () => {
  test('is no longer swallowed: writeSave says so, and the diagnostics have it once', () => {
    expect(writeSave(emptySave())).toBe(true);
    expect(saveWritable()).toBe(true);
    const refused = refuseWrites();
    expect(writeSave(emptySave())).toBe(false);
    expect(writeSave(emptySave())).toBe(false);
    expect(saveWritable()).toBe(false);
    expect(errors()).toEqual(['save: this browser refused to store it (QuotaExceededError: The quota has been exceeded.)']);
    refused.mockRestore();
    expect(writeSave(emptySave())).toBe(true);
    expect(saveWritable()).toBe(true);
  });

  test("an act's start refused is still saved in memory, and flagged for the HUD", () => {
    const save = emptySave();
    const host = {
      world: { actStart: 360, act: 1, player: { revives: 0 }, kills: 0, belt: null },
      build: { ...barbarianRun().build, banished: new Set<string>(), kit: {} },
      cls: () => 'barbarian',
      difficulty: () => 'normal',
      run: () => barbarianRun().run,
    } as unknown as RunHost;
    const saver = new RunSaver(() => save, host);
    refuseWrites();
    saver.actBegan(2, 0);
    expect(heroOf(save, 'barbarian')?.run?.act).toBe(2);
    expect(saveWritable()).toBe(false);
  });
});

describe('SAVE AND EXIT GAME', () => {
  test("says what's lost before it leaves: a save the browser won't store, or Act I, which keeps nothing", () => {
    expect(exitWarning(false, 3)).toBe(UNWRITABLE_NOTE);
    expect(exitWarning(false, 0)).toBe(UNWRITABLE_NOTE);
    expect(exitWarning(true, 0)).toBe(ACT_ONE_NOTE);
    // Saved as the act began, and stored: it leaves at once, as before.
    expect(exitWarning(true, 2)).toBeNull();
    expect(exitWarning(true, 1)).toBeNull();
  });

  test('says what leaving costs a hero above the level CONTINUE gives back (HOR-2392), on every layout', () => {
    expect(exitWarning(true, 3, { act: 'III', level: 61, now: 64 })).toEqual({
      title: 'Your levels in this act are lost',
      text: "CONTINUE starts Act III over at level 61; you're level 64 now. Your items and gold are kept.",
    });
    expect(exitWarning(true, 2, { tier: 5, level: 80, now: 81 })).toEqual({
      title: 'Your levels in this tier are lost',
      text: "CONTINUE starts Terror tier 5 over at level 80; you're level 81 now. Your items and gold are kept.",
    });
    // At CONTINUE's level, nothing is lost: it leaves at once. A refused save or Act I still say their own.
    expect(exitWarning(true, 3, { act: 'III', level: 61, now: 61 })).toBeNull();
    expect(exitWarning(false, 3, { act: 'III', level: 61, now: 64 })).toBe(UNWRITABLE_NOTE);
    expect(exitWarning(true, 0, { act: 'I', level: 1, now: 3 })).toBe(ACT_ONE_NOTE);
  });

  test('Game asks it once a standing: after RETURN TO GAME, SAVE AND EXIT at the same level leaves', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.won ? null : this.leaveCost()');
    expect(game).toMatch(/if \(cost\.now <= cost\.level \|\| this\.leaveAsked === standing\) return null;/);
  });
});

describe('in Korean', () => {
  test('the popups read in Korean', async () => {
    const { Translator } = await import('../src/game/lang/translate.ts');
    const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
    const translator = new Translator([ko]);
    expect(translator.translate(UNWRITABLE_NOTE.title)).toBe('게임을 저장하지 못했습니다');
    expect(translator.translate(ACT_ONE_NOTE.title)).toBe('이 진행은 저장되지 않습니다');
    const loss = exitWarning(true, 3, { act: 'III', level: 61, now: 64 })!;
    expect(translator.translate(loss.title)).toBe('이 막에서 얻은 레벨을 잃습니다');
    expect(translator.translate(loss.text)).toBe('계속을 누르면 III막을 레벨 61(으)로 다시 시작합니다. 지금은 레벨 64입니다. 아이템과 골드는 그대로 남습니다.');
    expect(translator.translate("The Barbarian's saved run is not one this version can start, so CONTINUE does not offer it for now. It is kept aside, untouched, and comes back once a version can read it.")).toMatch(/^야만용사의 저장된 진행/);
    // HOR-1089's: the kept hero aside, and back.
    expect(translator.translate('The Barbarian kept for Hell is not one this version can start, so Hell starts at level 1 for now. It is kept aside, untouched, and comes back once a version can read it.')).toMatch(/^지옥을\(를\) 위해 보관된 야만용사/);
    expect(translator.translate('The Barbarian kept for the Terror tiers was kept aside by an older version, and is back now.')).toContain('공포 영역 단계');
  });
});

// HOR-1089: a kept hero (HOR-465) this version wouldn't start was dropped without a word, and lost at the next write: a
// Barbarian who had cleared Terror tier 12 found Hell starting at level 1. Now it's kept aside as a saved run is, and
// whatever an older version kept aside comes back by itself once this one reads it: a saved run where the hero has none,
// a kept hero where that start has none. Its aside copy goes only once the save holding it is written.
describe('kept aside, and back once it can be read', () => {
  /** The Barbarian as Normal's Baal fell: what starts his Nightmare. */
  const kept = (): SavedRun => ({ ...barbarianRun(), act: 5 });

  test('a kept hero this version will not start is kept aside, and the main menu says so', () => {
    // Its build says level 2, its counters level 1: the snapshot is refused, as before.
    const refused = { ...kept(), build: { ...kept().build, level: 2 } };
    store(emptySave({ snapshots: { barbarian: { nightmare: refused } } }));
    expect(loadSave('barbarian').heroes).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(`${KEY}/unreadable/snapshot/barbarian/nightmare`)!)).toEqual(refused);
    const note = takeSaveNote();
    expect(note?.title).toBe('A kept hero could not be read');
    expect(note?.text).toContain('The Barbarian kept for Nightmare');
  });

  test('comes back once it can be read, and its aside copy goes', () => {
    // What an older version kept aside (20261019.2 refused a kept hero on a start not open to him).
    localStorage.setItem(`${KEY}/unreadable/snapshot/barbarian/nightmare`, JSON.stringify(kept()));
    // A later save, read by this version: the kept hero is back, written, and no longer aside.
    store(emptySave({ unlocked: { barbarian: 'nightmare' } }));
    const save = loadSave('barbarian');
    // His one hero now (HOR-2240), with none standing further along.
    expect(heroOf(save, 'barbarian')?.kept?.act).toBe(5);
    expect(JSON.parse(localStorage.getItem(KEY)!).heroes.barbarian.kept.act).toBe(5);
    expect(localStorage.getItem(`${KEY}/unreadable/snapshot/barbarian/nightmare`)).toBeNull();
    expect(takeSaveNote()?.text).toBe('A Barbarian kept aside by an older version is back now: your hero, or retired at Akara.');
  });

  test('a saved run comes back as the hero\'s where she has none, and beside hers, never over it, where she has one', () => {
    store(emptySave({ runs: { barbarian: { ...barbarianRun(), hero: { revives: 1 } } } }));
    expect(loadSave('barbarian').heroes).toBeUndefined();
    // With none, it's back as hers.
    store(emptySave({ ranks: { resurrect: 1 } }));
    expect(heroOf(loadSave('barbarian'), 'barbarian')?.run?.act).toBe(2);
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).toBeNull();
    // With a run of her own since, it's back beside hers: a retired copy whose run plays out once (HOR-2240).
    localStorage.clear();
    store(emptySave({ runs: { barbarian: { ...barbarianRun(), hero: { revives: 1 } } } }));
    loadSave('barbarian');
    store(emptySave({ ranks: { resurrect: 1 }, runs: { barbarian: { ...barbarianRun(), act: 3 } } }));
    const both = loadSave('barbarian');
    expect(heroOf(both, 'barbarian')?.run?.act).toBe(3);
    expect(retiredOf(both, 'barbarian')[0]).toMatchObject({ run: { act: 2 }, playOut: true, why: 'migration' });
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).toBeNull();
  });

  test('where the save that holds it is refused, it stays aside', () => {
    store(emptySave({ runs: { barbarian: { ...barbarianRun(), hero: { revives: 1 } } } }));
    loadSave('barbarian');
    store(emptySave({ ranks: { resurrect: 1 } }));
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    expect(heroOf(loadSave('barbarian'), 'barbarian')?.run?.act).toBe(2);
    spy.mockRestore();
    expect(localStorage.getItem(`${KEY}/unreadable/run/barbarian`)).not.toBeNull();
  });
});
