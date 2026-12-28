// HOR-8561: the game in Simplified Chinese, and HOR-8586 in Traditional. How Chinese wraps in D2's bitmap fonts, which browsers get it, how a magic
// item's name is ordered, and what the online server is told.
import { describe, expect, test } from 'vitest';
import { breakable } from '../src/game/ui.ts';
import { browserLanguage, isChinese, LANGUAGE_NAMES, LANGUAGES, scriptFonts, serverLanguage } from '../src/game/lang/index.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { untranslatedChinese } from '../src/game/lang/coverage.ts';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';

const words = (text: string) => breakable(text).map((p) => (p.glued ? `+${p.word}` : p.word));

describe('Chinese in the bitmap fonts', () => {
  test('breaks between any two Hanzi, and at spaces as English does', () => {
    expect(words('冰封球造成伤害')).toEqual(['冰', '+封', '+球', '+造', '+成', '+伤', '+害']);
    expect(words('Frozen Orb')).toEqual(['Frozen', 'Orb']);
    expect(words('造成 15 点伤害')).toEqual(['造', '+成', '15', '点', '+伤', '+害']);
  });

  test("keeps a number with the Hanzi around it only by a break, and never breaks inside one's digits", () => {
    expect(words('造成15点')).toEqual(['造', '+成', '+15', '+点']);
  });

  test('never starts a line with closing punctuation, nor ends one with opening', () => {
    expect(words('火焰，冰霜。')).toEqual(['火', '+焰，', '+冰', '+霜。']);
    expect(words('（被动）')).toEqual(['（被', '+动）']);
  });

  test('an English line wraps as before, a list separator its own word', () => {
    expect(words('Fire · Cold')).toEqual(['Fire', '·', 'Cold']);
    expect(words('')).toEqual(['']);
  });
});

describe('which language', () => {
  test("a browser in Taiwan's, Hong Kong's or Macau's Chinese gets Traditional, any other Chinese Simplified, in Korean Korean, else English", () => {
    expect(browserLanguage(['zh-CN'])).toBe('zh');
    expect(browserLanguage(['zh'])).toBe('zh');
    expect(browserLanguage(['zh-Hans-CN'])).toBe('zh');
    expect(browserLanguage(['zh-SG'])).toBe('zh');
    expect(browserLanguage(['zh-TW', 'en'])).toBe('zh-TW');
    expect(browserLanguage(['zh-HK'])).toBe('zh-TW');
    expect(browserLanguage(['zh-MO'])).toBe('zh-TW');
    expect(browserLanguage(['zh-Hant'])).toBe('zh-TW');
    expect(browserLanguage(['zh-Hant-TW'])).toBe('zh-TW');
    expect(browserLanguage(['zh-tw'])).toBe('zh-TW');
    expect(browserLanguage(['ko-KR'])).toBe('ko');
    expect(browserLanguage(['en-US', 'zh-CN'])).toBe('zh');
    expect(browserLanguage(['en-US', 'es'])).toBeNull();
  });

  test("Options steps English → Korean → Simplified → Traditional Chinese, each by its own name", () => {
    expect(LANGUAGES).toEqual(['en', 'ko', 'zh', 'zh-TW']);
    expect(LANGUAGE_NAMES.zh).toBe('简体中文');
    expect(LANGUAGE_NAMES['zh-TW']).toBe('繁體中文');
  });

  test('both Chinese are Chinese: Hanzi dates and lists', () => {
    expect(isChinese('zh')).toBe(true);
    expect(isChinese('zh-TW')).toBe(true);
    expect(isChinese('ko')).toBe(false);
    expect(isChinese('en')).toBe(false);
  });

  test('the online server, which writes English or Korean, writes English to a Chinese player', () => {
    expect(serverLanguage('zh')).toBe('en');
    expect(serverLanguage('zh-TW')).toBe('en');
    expect(serverLanguage('ko')).toBe('ko');
    expect(serverLanguage('en')).toBe('en');
  });

  test("each script has its own fonts: Chinese's from fonts-zh, the system's without them", () => {
    expect(scriptFonts('zh').folder).toBe('fonts-zh');
    expect(scriptFonts('zh').pixel).toBe(false);
    expect(scriptFonts('zh-TW').folder).toBe('fonts-zh-tw');
    expect(scriptFonts('zh-TW').pixel).toBe(false);
    expect(scriptFonts('zh-TW').title).not.toBe(scriptFonts('zh').title);
    expect(scriptFonts('ko').folder).toBe('fonts-ko');
  });
});

describe('the translator in Chinese', () => {
  const t = new Translator([
    {
      'format:magic': '%2%0%1',
      'affix:Sturdy': '坚固',
      'affix:of Guarding': '防护之',
      'item:Kite Shield': '风筝盾',
      'Kite Shield': '风筝盾',
    },
  ]);

  test("builds a magic item's name in D2R's zhCN order, the suffix first, with no spaces", () => {
    expect(t.translateMagic('Sturdy Kite Shield of Guarding', 'Kite Shield')).toBe('防护之坚固风筝盾');
    expect(t.translateMagic('Sturdy Kite Shield', 'Kite Shield')).toBe('坚固风筝盾');
    expect(t.translateMagic('Kite Shield of Guarding', 'Kite Shield')).toBe('防护之风筝盾');
  });

  test("Korean's order stays its own where the table names none", () => {
    const ko = new Translator([{ 'affix:Sturdy': '공고한', 'affix:of Guarding': '방어의', 'item:Kite Shield': '카이트 쉴드' }]);
    expect(ko.translateMagic('Sturdy Kite Shield of Guarding', 'Kite Shield')).toBe('방어의 공고한 카이트 쉴드');
  });

  test("a line reads in Chinese with Hanzi and no English left, but a key's name, a file name or a version", () => {
    const empty = new Translator([{}]);
    expect(untranslatedChinese(empty, '按 Esc 返回')).toBeNull();
    expect(untranslatedChinese(empty, '版本 1.14，读取 ko.json')).toBeNull();
    expect(untranslatedChinese(empty, '造成伤害Damage.')).not.toBeNull();
    expect(untranslatedChinese(empty, 'Frozen Orb')).not.toBeNull();
  });
});

describe('a label and its value', () => {
  test.each([
    ['Simplified', zh, '需要等级: 52'],
    ['Traditional', zhTW, '需要等級: 52'],
  ])("%s prints one colon, though the label's own is full-width", (_name, table, line) => {
    const chinese = new Translator([table as Record<string, string>]);
    expect(chinese.translate('Required Level: 52')).toBe(line);
    const labels = Object.entries(table as Record<string, string>).filter(([en, own]) => /^[^*#]*[A-Za-z]:$/.test(en) && /：\s*$/.test(own));
    expect(labels.length).toBeGreaterThan(5);
    for (const [en] of labels) expect(chinese.translate(`${en} 52`), en).not.toMatch(/[:：]\s*[:：]/);
  });
});
