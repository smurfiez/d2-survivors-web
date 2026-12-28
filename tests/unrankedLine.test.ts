// A Terror tier's run that stops ranking says so the moment it does, with the rule and what to do (HOR-9459, the owner's
// 17 Dec: "its ALL or none"). One player's deep clears fell behind real time and never reached the Ladder, and
// nothing on screen said so.
import { describe, expect, test } from 'vitest';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { unrankedLine, unrankedPopup } from '../src/game/online/lines.ts';
import { UNRANKED_CAUSES } from '../src/game/online/unranked.ts';

const LANGS = { ko, zh, 'zh-TW': zhTW } as Record<string, Record<string, string>>;

describe('the unranked line', () => {
  test('names the tier and says it won\'t go on the Ladder, for every rule', () => {
    for (const cause of UNRANKED_CAUSES) expect(unrankedLine(cause, 1200)).toMatch(/so this Terror 1200 clear won't go on the Ladder/);
  });

  test('tells a slow game what to do, and the pause its cap', () => {
    expect(unrankedLine('slow', 1200)).toBe("Your game is running slower than real time, so this Terror 1200 clear won't go on the Ladder. Lower the settings in VIDEO OPTIONS.");
    expect(unrankedLine('paused', 12)).toBe("You paused for more than 10 minutes, so this Terror 12 clear won't go on the Ladder.");
  });

  test('never calls the hero "her"', () => {
    for (const cause of UNRANKED_CAUSES) expect(unrankedLine(cause, 5)).not.toMatch(/\bher\b|\bshe\b/i);
  });

  test.each(Object.keys(LANGS))('reads in %s, its tier and minutes in place', (lang) => {
    const t = new Translator([LANGS[lang]]);
    for (const cause of UNRANKED_CAUSES) {
      const said = t.translate(unrankedLine(cause, 1200));
      expect(said, `${lang} ${cause}`).not.toMatch(/[A-Za-z]{4,}/);
      expect(said).toContain('1200');
    }
    expect(t.translate(unrankedLine('paused', 1200))).toMatch(/10[^0-9].*1200/);
    expect(t.translate(unrankedPopup('slow', 3).title)).not.toMatch(/[A-Za-z]/);
  });
});
