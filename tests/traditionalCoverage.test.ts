// HOR-8586: the game ships in Traditional Chinese as it does in Simplified (chineseCoverage.test.ts) and Korean. Every
// string of the game's own (tests/gameText.ts), every line a unique or set item can show, every magic item's name, and
// every patch note since Traditional Chinese came must read in it, zh-TW.json's or composed by translate.ts, in D2R's
// zhTW words. What stays English is english-only.json's, shared with Korean. Anything new and English fails here until
// it's translated.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { affixNames, baseList, rollBase } from '../src/game/items.ts';
import { describeStats, rollSetItemStats, rollUniqueStats, setBonusStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import englishOnly from '../src/game/lang/english-only.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslatedChinese } from '../src/game/lang/coverage.ts';
import { langKey, templateOf, Translator } from '../src/game/lang/translate.ts';
import { readFragments } from '../tools/changelog.ts';
import { gameText } from './gameText.ts';

/** The first build whose patch notes are owed in Traditional Chinese: the one it ships in. */
export const TRADITIONAL_SINCE = '20261125';

const table = zhTW as Record<string, string>;
const translator = new Translator([table]);
const CLASSES = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'] as const;

/** What `english` reads as in Chinese, or why it doesn't: English left in it (file names, handles and versions aside). */
const untranslated = (english: string) => untranslatedChinese(translator, english);
const ADD = 'add these to src/game/lang/zh-TW.json, in D2R\'s zhTW words';

describe('Traditional Chinese covers', () => {
  test("the game's own text, or it's listed as staying English", () => {
    const listed = new Set(englishOnly as string[]);
    const keys = new Set(Object.keys(table).map(langKey));
    const missing: string[] = [];
    for (const [english, at] of gameText()) {
      if (listed.has(english) || keys.has(langKey(english))) continue;
      if (untranslated(english.replace(/\*/g, '7')) !== null) missing.push(`${at}  ${english}`);
    }
    expect(missing, ADD).toEqual([]);
  });

  test("each template keeps the Korean's placeholders", () => {
    const ko = JSON.parse(readFileSync('src/game/lang/ko.json', 'utf8')) as Record<string, string>;
    const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(' ');
    const wrong = Object.entries(table).filter(([english, chinese]) => english in ko && slots(ko[english]) !== slots(chinese));
    expect(wrong.map(([english, chinese]) => `${english} → ${chinese} (Korean: ${ko[english]})`)).toEqual([]);
  });

  test("magic items take D2R's zhTW order", () => {
    expect(table['format:magic']).toBe('%2%0%1');
  });

  const tables = 'public/d2/itemstats.json';
  const data = existsSync(tables) ? (JSON.parse(new TextDecoder().decode(readFileSync(tables))) as ItemStatData) : null;
  test.skipIf(!data)("every unique's lines", () => {
    useItemStats(data!);
    const shapes = new Map<string, string>();
    for (const name of Object.keys(data!.uniques)) {
      for (let roll = 0; roll < 4; roll++) {
        const stats = rollUniqueStats(name, 99);
        if (!stats) continue;
        for (const line of describeStats(stats, 50)) shapes.set(templateOf(line.text).template, line.text);
      }
    }
    useItemStats(null);
    expect([...shapes.values()].filter((line) => untranslated(line) !== null), ADD).toEqual([]);
  });

  test.skipIf(!data?.setItems)("every set item's lines, its green bonuses and its set's", () => {
    useItemStats(data!);
    const shapes = new Map<string, string>();
    const add = (stats: Parameters<typeof describeStats>[0]) => {
      for (const line of describeStats(stats, 50)) shapes.set(templateOf(line.text).template, line.text);
    };
    for (const { name } of SET_ITEMS) {
      for (let roll = 0; roll < 4; roll++) {
        const rolled = rollSetItemStats(name, 99);
        if (!rolled) continue;
        for (const stats of [rolled.stats, ...(rolled.bonus ?? [])]) add(stats);
      }
    }
    for (const set of new Set(SET_ITEMS.map((s) => s.set))) {
      const bonus = setBonusStats(set);
      if (bonus) for (const stats of [...bonus.partial, bonus.full]) add(stats);
    }
    useItemStats(null);
    expect([...shapes.values()].filter((line) => untranslated(line) !== null), ADD).toEqual([]);
  });

  test("every magic item's name, built from D2R's zhTW affixes and base", () => {
    const affixes = [...affixNames('prefix'), ...affixNames('suffix')];
    expect(affixes.filter((name) => !Object.hasOwn(table, `affix:${name}`)), 'add "affix:<name>" to zh-TW.json, in D2R\'s zhTW').toEqual([]);
    expect(baseList().filter((b) => untranslated(b.name) !== null && !Object.hasOwn(table, `item:${b.name}`)).map((b) => b.name)).toEqual([]);
    const missing = new Set<string>();
    for (const { name: base } of baseList()) {
      for (const ilvl of [1, 30, 60, 85]) {
        for (let roll = 0; roll < 3; roll++) {
          const item = rollBase(base, 'magic', 1, ilvl, CLASSES[roll % CLASSES.length]);
          if (item.rarity !== 'magic') continue;
          const chinese = translator.translateMagic(item.name, item.base);
          if (untranslatedChinese(new Translator([{}]), chinese) !== null) missing.add(`${item.name} → ${chinese}`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  test('every patch note since Traditional Chinese came, and every line waiting in changes/', () => {
    const notes = JSON.parse(new TextDecoder().decode(readFileSync('public/changelog.json'))) as { build: string; lines: { text: string }[] }[];
    const since = notes.filter((note) => note.build.localeCompare(TRADITIONAL_SINCE, undefined, { numeric: true }) >= 0);
    const waiting = readFragments().fragments;
    const missing = [...since, ...waiting].flatMap((note) => note.lines.map((line) => line.text)).filter((text) => untranslated(text) !== null);
    expect(missing, ADD).toEqual([]);
  });
});
