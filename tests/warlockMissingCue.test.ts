// HOR-9513: a desktop player installed Diablo II: Resurrected and found no Warlock: the app was still extracted from
// their classic Diablo II (warlock.json says "not in this install (a classic one)"), and the hero select hid him
// without a word. The foot of the hero select now says he comes from D2R's files, and where to switch: the app menu's
// Re-extract game files…, then Change folder (desktop/setup/setup.ts) to D2R's.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { CLASSIC_EXTRACTION, WARLOCK_ADVICE, WARLOCK_MISSING, warlockMissing } from '../src/game/frontend/missingClasses.ts';

const CLASSIC = 'not in this install (a classic one)';

describe('the hero select says where the Warlock is when the app was extracted from a classic Diablo II (HOR-9513)', () => {
  test('a classic extraction in the desktop app: the two lines, the menu item and the setup button named', () => {
    expect(warlockMissing(CLASSIC, true)).toEqual([WARLOCK_MISSING, WARLOCK_ADVICE]);
    expect(WARLOCK_MISSING).toContain('Diablo II: Resurrected');
    expect(WARLOCK_ADVICE).toContain('Re-extract game files');
    expect(WARLOCK_ADVICE).toContain('Change folder');
  });

  test('nothing where he is installed, on the website, or where the reason is another (D2R without him, his part failed)', () => {
    expect(warlockMissing(null, true)).toEqual([]);
    expect(warlockMissing('installed', true)).toEqual([]);
    expect(warlockMissing(CLASSIC, false)).toEqual([]);
    expect(warlockMissing('not in this install (no data/hd/x.json)', true)).toEqual([]);
    expect(warlockMissing('his part failed: boom', true)).toEqual([]);
  });

  test("the reason matched is the one the extraction's Warlock part writes for a classic install", () => {
    expect(CLASSIC_EXTRACTION).toBe(CLASSIC);
    expect(readFileSync('tools/extract-warlock.ts', 'utf8')).toContain(`'${CLASSIC_EXTRACTION}'`);
  });

  test('both lines read in Korean and both Chinese', () => {
    for (const line of [WARLOCK_MISSING, WARLOCK_ADVICE]) {
      expect(untranslated(new Translator([ko as Record<string, string>]), line)).toBeNull();
      expect(untranslatedChinese(new Translator([zh as Record<string, string>]), line)).toBeNull();
      expect(untranslatedChinese(new Translator([zhTW as Record<string, string>]), line)).toBeNull();
    }
  });
});
