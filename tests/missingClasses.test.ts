// HOR-3047: a class whose hero-select art didn't extract was left off the hero select without a word, and the Assassin
// and the Druid are Lord of Destruction's: a player with only five heroes asked whether they had to unlock the other
// two. The foot of the screen names the missing classes and says which files hold them. HOR-5682: a player with only
// the Assassin and the Druid was told to get d2exp.mpq, which held the two he had; the other five are in Diablo II's
// own d2char.mpq and d2data.mpq.
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { BASE_ADVICE, BOTH_ADVICE, EXPANSION_ADVICE, missingClasses, missingClassesNote } from '../src/game/frontend/missingClasses.ts';

const ALL = { amazon: 1, assassin: 1, necromancer: 1, barbarian: 1, paladin: 1, sorceress: 1, druid: 1 };
const { assassin: _a, druid: _d, ...classic } = ALL;
const expansion = { assassin: 1, druid: 1 };
const id = (text: string) => text;

describe('the hero select names the classes that didn\'t extract (HOR-3047)', () => {
  test('none with all seven', () => {
    expect(missingClasses(ALL)).toEqual([]);
    expect(missingClassesNote(ALL)).toBeNull();
  });

  test("the expansion's two, and Lord of Destruction's d2exp.mpq", () => {
    expect(missingClasses(classic, id)).toEqual(['Missing from your files: Assassin, Druid', EXPANSION_ADVICE]);
    expect(EXPANSION_ADVICE).toContain('d2exp.mpq');
  });

  test("Diablo II's own five, and its d2char.mpq and d2data.mpq, not d2exp.mpq (HOR-5682)", () => {
    expect(missingClasses(expansion, id)).toEqual(['Missing from your files: Amazon, Necromancer, Barbarian, Paladin, Sorceress', BASE_ADVICE]);
    expect(BASE_ADVICE).toContain('d2char.mpq');
    expect(BASE_ADVICE).toContain('d2data.mpq');
    expect(BASE_ADVICE).not.toContain('d2exp.mpq');
  });

  test('one of each, and all three files', () => {
    const { amazon: _m, druid: _r, ...rest } = ALL;
    expect(missingClasses(rest, id)).toEqual(['Missing from your files: Amazon, Druid', BOTH_ADVICE]);
    for (const file of ['d2char.mpq', 'd2data.mpq', 'd2exp.mpq']) expect(BOTH_ADVICE).toContain(file);
  });

  test("the report's diagnostics name them by id (HOR-5682)", () => {
    expect(missingClassesNote(expansion)).toBe('hero select: no art for amazon, necromancer, barbarian, paladin, sorceress in frontend.json');
  });

  test('in Korean, the names in D2R\'s words', () => {
    const translator = new Translator([ko as Record<string, string>]);
    const lines = missingClasses(classic, (text) => translator.translate(text)).map((line) => translator.translate(line));
    expect(lines[0]).toBe('파일에 없는 직업: 암살자, 드루이드');
    expect(lines[1]).toContain('d2exp.mpq');
    expect(lines[1]).toContain('파괴의 군주');
    for (const advice of [BASE_ADVICE, BOTH_ADVICE]) {
      const korean = translator.translate(advice);
      expect(korean).not.toBe(advice);
      expect(korean).toContain('d2char.mpq');
    }
  });
});
