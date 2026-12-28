// HOR-404: the game ships in English and Korean alike. Every string of the game's own (tests/gameText.ts), every line a
// unique item can show, and every patch note since Korean came must read in Korean, ko.json's or composed by
// translate.ts. What stays English is listed in english-only.json: what isn't a player's to read (ids, sound names,
// diagnostics) and the few names Korean keeps (II, Esc, D2 SURVIVORS). Anything new and English fails here until it's
// translated or listed.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { affixNames, baseList, rollBase } from '../src/game/items.ts';
import { describeStats, rollSetItemStats, rollUniqueStats, setBonusStats, useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { SET_ITEMS } from '../src/game/setList.ts';
import englishOnly from '../src/game/lang/english-only.json';
import ko from '../src/game/lang/ko.json';
import { untranslated as untranslatedIn } from '../src/game/lang/coverage.ts';
import { langKey, templateOf, Translator } from '../src/game/lang/translate.ts';
import { readFragments } from '../tools/changelog.ts';
import { gameText } from './gameText.ts';

const translator = new Translator([ko as Record<string, string>]);
const CLASSES = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'] as const;

/** What `english` reads as in Korean, or why it doesn't: English left in it (file names, handles and versions aside). */
const untranslated = (english: string) => untranslatedIn(translator, english);

describe('Korean covers', () => {
  test("the game's own text, or it's listed as staying English", () => {
    const listed = new Set(englishOnly as string[]);
    // A template ko.json has as it is ("* (Esc)", all slots and keys) is translated whatever fills it.
    const keys = new Set(Object.keys(ko).map(langKey));
    const missing: string[] = [];
    for (const [english, at] of gameText()) {
      if (listed.has(english) || keys.has(langKey(english))) continue;
      // A template's slots as a number, which every slot reads as.
      if (untranslated(english.replace(/\*/g, '7')) !== null) missing.push(`${at}  ${english}`);
    }
    expect(missing, 'add these to src/game/lang/ko.json (or english-only.json if no player reads them)').toEqual([]);
  });

  test('english-only.json lists only what the source still has', () => {
    const texts = gameText();
    expect((englishOnly as string[]).filter((english) => !texts.has(english))).toEqual([]);
  });

  // The extracted item tables, where the checkout has them (not a cloud session's).
  const tables = 'public/d2/itemstats.json';
  test.skipIf(!existsSync(tables))("every unique's lines", () => {
    const data = JSON.parse(new TextDecoder().decode(readFileSync(tables))) as ItemStatData;
    useItemStats(data);
    const shapes = new Map<string, string>();
    for (const name of Object.keys(data.uniques)) {
      for (let roll = 0; roll < 4; roll++) {
        const stats = rollUniqueStats(name, 99);
        if (!stats) continue;
        for (const line of describeStats(stats, 50)) shapes.set(templateOf(line.text).template, line.text);
      }
    }
    useItemStats(null);
    const missing = [...shapes.values()].filter((line) => untranslated(line) !== null);
    expect(missing, 'add these to src/game/lang/ko.json').toEqual([]);
  });

  // HOR-174's set items (HOR-2987: never checked against the real tables until then): each one's own lines, its green
  // bonuses and its set's partial and full bonuses.
  // An extraction older than HOR-174's has none: deploy.sh refuses to ship one (tools/extract-check.ts).
  const setTables = existsSync(tables) ? (JSON.parse(new TextDecoder().decode(readFileSync(tables))) as ItemStatData) : null;
  test.skipIf(!setTables?.setItems)("every set item's lines, its green bonuses and its set's", () => {
    const data = setTables!;
    useItemStats(data);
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
    expect(shapes.size).toBeGreaterThan(100);
    const missing = [...shapes.values()].filter((line) => untranslated(line) !== null);
    expect(missing, 'add these to src/game/lang/ko.json').toEqual([]);
  });

  test("every magic item's name, built from D2R's affixes and base (HOR-1069)", () => {
    // Each affix has D2R's own Korean (item-nameaffixes) under "affix:", and each base its name.
    const table = ko as Record<string, string>;
    const affixes = [...affixNames('prefix'), ...affixNames('suffix')];
    expect(affixes.filter((name) => !Object.hasOwn(table, `affix:${name}`)), 'add "affix:<name>" to ko.json, in D2R\'s Korean').toEqual([]);
    expect(baseList().filter((b) => untranslated(b.name) !== null && !Object.hasOwn(table, `item:${b.name}`)).map((b) => b.name)).toEqual([]);
    // And the names rolled over the item levels, on every base, read in Korean.
    const missing = new Set<string>();
    for (const { name: base } of baseList()) {
      for (const ilvl of [1, 30, 60, 85]) {
        for (let roll = 0; roll < 3; roll++) {
          const item = rollBase(base, 'magic', 1, ilvl, CLASSES[roll % CLASSES.length]);
          if (item.rarity !== 'magic') continue;
          const korean = translator.translateMagic(item.name, item.base);
          if (untranslatedIn(new Translator([{}]), korean) !== null) missing.add(`${item.name} → ${korean}`);
        }
      }
    }
    expect([...missing]).toEqual([]);
  });

  test('every patch note since Korean came (build 20261016.21), and every line waiting in changes/ (HOR-512)', () => {
    const notes = JSON.parse(new TextDecoder().decode(readFileSync('public/changelog.json'))) as { build: string; lines: { text: string }[] }[];
    const since = notes.filter((note) => note.build.localeCompare('20261016.21', undefined, { numeric: true }) >= 0);
    const waiting = readFragments().fragments;
    const missing = [...since, ...waiting].flatMap((note) => note.lines.map((line) => line.text)).filter((text) => untranslated(text) !== null);
    expect(missing, 'add these to src/game/lang/ko.json').toEqual([]);
  });
});
