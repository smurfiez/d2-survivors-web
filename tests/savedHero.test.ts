// HOR-532: the hero Baal keeps (HOR-465) is said where a player looks. Baal's screen says she can now enter the next
// difficulty, and the first time a notice says where she starts; the campfire's difficulty popup says who starts each
// harder difficulty; a fresh Nightmare or Hell run with none says why its hero is level 1. Each line shows only when it
// should: with a kept hero, or without one. All of them in Korean too.
import { describe, expect, test, vi } from 'vitest';
import { keptNoteDue } from '../src/game/betaNote.ts';
import { freshStartLine, keptLine, keptNote, newRunLine, snapshotLines, type Difficulty } from '../src/game/difficulty.ts';
import { withNote } from '../src/game/frontend/betaNote.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import type { Screen } from '../src/game/frontend/surface.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, heroStart, keptHero, loadSave, readSaveCode, saveCode, unlockedDifficulties, writeSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import type { ClassName } from '../src/game/classes/kit.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), play: () => {} }));

const PLAYER = false;
const korean = new Translator([ko as Record<string, string>]);

/** A save whose classes have opened these difficulties. */
const opened = (unlocked: Save['unlocked']): Save => ({ ...loadSave('sorceress'), unlocked });
/** The hero as Baal fell on `difficulty`, at `level`: all of a snapshot these lines read. */
const hero = (cls: ClassName, difficulty: Difficulty, level: number) => ({ cls, difficulty, build: { banished: [] }, run: { level } }) as unknown as SavedRun;

/** What the campfire's popup says for `cls` (heroSelect.ts pickDifficulty, Game's snapshotLevel). */
const campfire = (save: Save, cls: ClassName, name: string) =>
  snapshotLines(name, unlockedDifficulties(save, cls), (d) => (heroStart(save, cls, d) ? (keptHero(save, cls)?.run.level ?? null) : null));
/** The fresh run's line as Game.startClass has it. */
const freshStart = (save: Save, cls: ClassName, d: Difficulty) => freshStartLine(d, !!keptHero(save, cls));

describe('the campfire', () => {
  test('says nothing for a class with Normal alone', () => {
    expect(campfire(opened({}), 'sorceress', 'Sorceress')).toEqual([]);
  });

  test('with a banked hero, names her in gold on every harder difficulty (HOR-2240: one hero); with none, a new hero at level 1, in white', () => {
    const save = opened({ sorceress: 'hell' });
    // Hell open, from before HOR-465: no hero banked.
    expect(campfire(save, 'sorceress', 'Sorceress')).toEqual([
      { text: 'Nightmare: a new hero at level 1', color: 'white' },
      { text: 'Hell: a new hero at level 1', color: 'white' },
    ]);
    bankHero(save, hero('sorceress', 'normal', 48));
    expect(campfire(save, 'sorceress', 'Sorceress')).toEqual([
      { text: 'Nightmare: your level-48 Sorceress', color: 'gold' },
      { text: 'Hell: your level-48 Sorceress', color: 'gold' },
    ]);
    bankHero(save, hero('sorceress', 'nightmare', 71));
    expect(campfire(save, 'sorceress', 'Sorceress').map((line) => line.text)).toEqual(['Nightmare: your level-71 Sorceress', 'Hell: your level-71 Sorceress']);
    // Another class's hero is hers alone.
    save.unlocked.amazon = 'nightmare';
    expect(campfire(save, 'amazon', 'Amazon')).toEqual([{ text: 'Nightmare: a new hero at level 1', color: 'white' }]);
  });
});

describe("the campfire's NEW RUN (HOR-750)", () => {
  test('says a new run starts as the kept hero, from Act I, in English and Korean', () => {
    expect(newRunLine('Sorceress', 62)).toBe('As Sorceress, level 62, from Act I');
    expect(korean.translate(newRunLine('Sorceress', 62))).toBe('레벨 62 원소술사(으)로 1막부터');
  });

  test("where CONTINUE resumes reads in Korean with the difficulty and the level, the act whole", () => {
    expect(korean.translate('Saved at the start of Act III on Hell, level 64')).toBe('지옥 3막 시작 시점에 저장됨, 레벨 64');
    expect(korean.translate('Saved at the start of Act II, level 12')).toBe('2막 시작 시점에 저장됨, 레벨 12');
    expect(korean.translate('Saved at the start of Act III on Nightmare')).toBe('악몽 3막 시작 시점에 저장됨');
    expect(korean.translate('Saved at the start of Act II')).toBe('2막 시작 시점에 저장됨');
    expect(korean.translate('Saved at the start of Act I on Terror 3, level 80')).toBe('공포 영역 3 1막 시작 시점에 저장됨, 레벨 80');
  });
});

describe('a fresh Nightmare or Hell run', () => {
  test("says why its hero is level 1 and how to bring one, only with no hero banked, and never on Normal", () => {
    const save = opened({ sorceress: 'hell' });
    expect(freshStart(save, 'sorceress', 'normal')).toBeNull();
    expect(freshStart(save, 'sorceress', 'nightmare')).toBe('A new hero starts at level 1. Beat Baal on Normal to carry your hero into Nightmare.');
    expect(freshStart(save, 'sorceress', 'hell')).toBe('A new hero starts at level 1. Beat Baal on Nightmare to carry your hero into Hell.');
    bankHero(save, hero('sorceress', 'normal', 48));
    expect(freshStart(save, 'sorceress', 'nightmare')).toBeNull();
    expect(freshStart(save, 'sorceress', 'hell')).toBeNull();
  });
});

describe("Baal's screen", () => {
  test('names the kept hero and the difficulty she can enter', () => {
    expect(keptLine('Sorceress', 48, 'nightmare')).toBe('Your level-48 Sorceress can now enter Nightmare.');
    expect(keptLine('Amazon', 71, 'hell')).toBe('Your level-71 Amazon can now enter Hell.');
  });

  test("the notice is due the first time a hero is kept, once a save, after a reload and in a save code too", async () => {
    const save = loadSave('sorceress');
    expect(save.keptNoted).toBeUndefined();
    expect(keptNoteDue(save, PLAYER)).toBe(true);
    expect(keptNoteDue(save, PLAYER)).toBe(false);
    writeSave(save);
    expect(keptNoteDue(loadSave('barbarian'), PLAYER)).toBe(false);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.keptNoted).toBe(true);
    const odd = await readSaveCode(await saveCode({ ...loadSave('sorceress'), keptNoted: 'yes' as unknown as true }));
    expect('save' in odd && odd.save.keptNoted).toBeUndefined();
  });

  test('the notice is never due on a page a tool drives (the smoke gate goes on past Baal)', () => {
    localStorage.clear();
    const save = loadSave('sorceress');
    expect(keptNoteDue(save, true)).toBe(false);
    expect(save.keptNoted).toBeUndefined();
  });

  test('the notice takes the keys until OK, then gives them back to the screen under it', () => {
    const context = { surface: {}, manifest: { buttons: { wide: ['w', 'wd'], medium: ['m', 'md'] } } } as unknown as Context;
    const keys: string[] = [];
    const under: Screen = { draw: () => {}, key: (e) => (keys.push(e.code), true) };
    const read = vi.fn();
    const screen = withNote(context, under, keptNote('Sorceress', 48, 'nightmare'), read);
    const key = (code: string) => ({ code }) as KeyboardEvent;
    // Neither the arrows (they light OK, the pad's focus) nor T (a pad's X) reach Baal's ways behind it.
    screen.key!(key('ArrowDown'), 0);
    expect(screen.key!(key('KeyT'), 0)).toBe(false);
    expect(read).not.toHaveBeenCalled();
    // A pad's A is Enter.
    expect(screen.key!(key('Enter'), 0)).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    expect(keys).toEqual([]);
    screen.key!(key('Enter'), 0);
    expect(keys).toEqual(['Enter']);
  });
});

test('every line reads in Korean, in D2R’s words', () => {
  expect(korean.translate('Nightmare: your level-48 Sorceress')).toBe('악몽: 레벨 48 원소술사');
  expect(korean.translate('Hell: a new hero at level 1')).toBe('지옥: 레벨 1 새 영웅');
  expect(korean.translate(keptLine('Sorceress', 48, 'nightmare'))).toBe('레벨 48 원소술사: 이제 악몽에 들어갈 수 있습니다.');
  const note = keptNote('Amazon', 71, 'hell');
  expect(korean.translate(note.title)).toBe('영웅이 저장되었습니다');
  expect(korean.translate(note.text)).toBe('이제 모닥불에서 지옥을 시작하면 레벨 71 아마존(으)로 시작합니다.');
  expect(korean.translate(freshStartLine('nightmare', false)!)).toBe('새 영웅은 레벨 1에서 시작합니다. 보통에서 바알을 처치하면 그 영웅으로 악몽에 들어갈 수 있습니다.');
  expect(korean.translate(freshStartLine('hell', false)!)).toBe('새 영웅은 레벨 1에서 시작합니다. 악몽에서 바알을 처치하면 그 영웅으로 지옥에 들어갈 수 있습니다.');
});
