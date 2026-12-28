// HOR-1076: in Korean, the monsters' names the game reads from D2's tables or builds at run time read by D2R's: a
// monster kind's by ko.json's "monster:" entries, a random unique's from its picks' "unique:" entries in D2R's koKR
// Monster2Format, the shrines' names and messages as plain entries.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { untranslated } from '../src/game/lang/coverage.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { koreanMonsterName, RANDOM_UNIQUE_WORDS, randomUniqueName, randomUniqueParts } from '../src/game/randomUniques.ts';

const table = ko as Record<string, string>;
const translator = new Translator([table]);
const as = (context: string, text: string) => translator.translateAs(context, text);
/** Whether Korean text reads as Korean, no English left in it. */
const reads = (korean: string) => untranslated(new Translator([{}]), korean) === null;

describe("a random unique's name", () => {
  test('its three picks, and none for another name', () => {
    expect(randomUniqueParts('Gloom Fang the Hungry')).toEqual(['Gloom', 'Fang', 'the Hungry']);
    expect(randomUniqueParts('Bishibosh')).toBeNull();
    expect(randomUniqueParts('Siege Boss Shenk the Overseer')).toBeNull();
  });

  test("in D2R's Monster2Format, %2 %0 %1: the appellation first", () => {
    expect(koreanMonsterName(as, 'Gloom Fang the Hungry')).toBe('굶주린 자 음침한 송곳니');
  });

  test('every pick has its "unique:" entry, and 400 rolled names read in Korean', () => {
    expect(RANDOM_UNIQUE_WORDS.filter((word) => !Object.hasOwn(table, `unique:${word}`))).toEqual([]);
    const missing = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const name = randomUniqueName();
      const korean = koreanMonsterName(as, name);
      if (!reads(korean)) missing.add(`${name} → ${korean}`);
    }
    expect([...missing]).toEqual([]);
  });
});

test("a monster kind by its D2R name, before the plain table's other meaning", () => {
  expect(koreanMonsterName(as, 'Spike Fiend')).toBe('쐐기 마귀');
  expect(koreanMonsterName(as, 'Slayer')).not.toBe(translator.translate('Slayer'));
});

// The extracted monsters and shrines, where the checkout has them (not a cloud session's).
const catalog = 'public/d2/monster-catalog.json';
test.skipIf(!existsSync(catalog))("every monster kind's name, and the shrines' names and messages", () => {
  const monsters = (JSON.parse(readFileSync(catalog, 'utf8')) as { monsters: Record<string, { name: string }> }).monsters;
  const names = [...new Set(Object.values(monsters).map((m) => m.name))].filter(Boolean);
  expect(names.filter((name) => !Object.hasOwn(table, `monster:${name}`)), 'add "monster:<name>" to ko.json, in D2R\'s Korean').toEqual([]);
  const shrines = (JSON.parse(readFileSync('public/d2/scenery.json', 'utf8')) as { shrineTypes: Record<string, { name: string; message: string }> }).shrineTypes;
  const lines = Object.values(shrines).flatMap((s) => [s.name, s.message]);
  expect(lines.filter((line) => untranslated(translator, line) !== null)).toEqual([]);
});
