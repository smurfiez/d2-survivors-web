// HOR-2601: players looked for a way to play a class from level 1 again (HOR-2576, HOR-2217) and never found Akara's
// Start over (HOR-2277), one hero a class (HOR-2240). The campfire says it under a hero she'd start over, in English and
// Korean. "This hero", never "her" or "him" (HOR-4080): a hero is any class played by anyone.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { akaraLines, startOverLine, type AkaraFacts } from '../src/game/akaraMenu.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const korean = new Translator([ko as Record<string, string>]);

test('this hero, whatever the class', () => {
  expect(startOverLine()).toBe('Akara can start this hero over at level 1');
});

test("in Korean, with D2R's 아카라 and her menu's 레벨 1부터 다시 시작", () => {
  const said = korean.translate(startOverLine());
  expect(said).toContain('아카라');
  expect(said).toContain('레벨 1부터 다시 시작');
});

test("it's said for the heroes her menu offers Start over: kept past her first Baal, above level 1", () => {
  const facts: AkaraFacts = { name: 'Sorceress', level: 60, bank: { level: 60, redraft: 0, waiting: false }, free: true, price: 0, affordable: true, saved: null, glows: false, retired: [] };
  expect(akaraLines(facts, 'main', null).some((l) => l.key === 'restart')).toBe(true);
  expect(akaraLines({ ...facts, bank: null }, 'main', null).some((l) => l.key === 'restart')).toBe(false);
  expect(akaraLines({ ...facts, level: null }, 'main', null).some((l) => l.key === 'restart')).toBe(false);
  // Game's campfire action asks what openAkara's facts do: a bank (keptHero) and a hero above level 1 (campSelf).
  const game = readFileSync('src/game/Game.ts', 'utf8');
  expect(game).toContain('return !!keptHero(save, cls) && !!campSelf(save, cls);');
});

test('the campfire draws it under the saved run and the Terror score, in both its layouts', () => {
  // heroSelect.ts can't run under Node: its drawing is read as written.
  const screen = readFileSync('src/game/frontend/heroSelect.ts', 'utf8');
  expect(screen.match(/const restart = restarts\.get\(shown\);/g)).toHaveLength(2);
  expect(screen).toContain('actions.startsOver(h.entry.id as ClassName) ? startOverLine() : null');
});
