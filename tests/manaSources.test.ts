// HOR-3210: three players filed Damage Taken Goes To Mana as broken (HOR-2390, HOR-3046, HOR-3202): the blue globe never
// fills, as skills here fire on cooldowns with no mana pool, and the property is Faster Cast Rate instead (itemStats.ts
// MANA_CAST_RATE). Only the globe's hover said so. The character screen's Faster Cast Rate box names it among its
// sources now, by D2's own words for it; the item box stays D2's line alone.
import { expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { heroStats, MANA_SOURCES } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { MANA_CAST_RATE } from '../src/game/itemStats.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { newPlayer } from '../src/game/player.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';

const fcrHint = (cls: ClassName) => {
  const start = CLASS_ATTRIBUTES[cls];
  return heroStats(newPlayer(cls, {} as HeroView), { attributes: start, start, gear: [], gold: 0 }).find((s) => s.label === 'Faster Cast Rate')!.hint!;
};

test("the Faster Cast Rate box's hover names Damage Taken Goes To Mana among its sources, for every class", () => {
  expect(MANA_CAST_RATE.item_damagetomana).toBeGreaterThan(0);
  for (const cls of ['necromancer', 'sorceress', 'paladin'] as ClassName[]) {
    const hint = fcrHint(cls);
    expect(hint[1]).toBe(MANA_SOURCES);
  }
  // D2's words for the property, as its item line has them.
  expect(MANA_SOURCES).toContain('Damage Taken Goes To Mana');
  expect(Object.keys(ko)).toContain('Damage Taken Goes To Mana');
});

test('in Korean, with the item line\'s own words', () => {
  const korean = new Translator([ko as Record<string, string>]).translate(MANA_SOURCES);
  expect(korean).toContain((ko as Record<string, string>)['Damage Taken Goes To Mana']);
  expect(korean).toContain('시전 속도 증가');
});
