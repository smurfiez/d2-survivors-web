// HOR-8585: since 20261124.1 a Chinese browser gets the game's own Chinese (HOR-8561). Players who run the d2_zh.js
// translation mod (its __D2ZH global, diagnostics.ts outsideScripts) then saw two Chineses drawn over each other on
// every screen: the mod's over ours. With the mod in the page the browser's language no longer picks Chinese; the
// game stays English, as before 20261124.1, unless the player picked a language in Options.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { modTakesOver, pickLanguage } from '../src/game/lang/index.ts';

/** The page's language() in a fresh module, with this browser, this storage and maybe the mod. */
async function pageLanguage(browser: string[], kept: string | null, mod: boolean) {
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.stubGlobal('navigator', { languages: browser, language: browser[0] });
  vi.stubGlobal('localStorage', { getItem: () => kept, setItem: () => {} });
  if (mod) vi.stubGlobal('__D2ZH', true);
  const { language } = await import('../src/game/lang/index.ts');
  return language();
}

afterEach(() => vi.unstubAllGlobals());

describe('the d2_zh.js translation mod', () => {
  test("in a zh-TW or zh-CN Windows app's page, the game starts in English, not in its own Chinese under the mod's", async () => {
    expect(await pageLanguage(['zh-TW'], null, true)).toBe('en');
    expect(await pageLanguage(['zh-CN'], null, true)).toBe('en');
    expect(await pageLanguage(['zh-CN'], null, false)).toBe('zh');
    expect(await pageLanguage(['zh-TW'], 'zh', true)).toBe('zh');
  });

  test("keeps a Chinese browser in English, as before the game had Chinese", () => {
    expect(pickLanguage(null, ['zh-TW'], { __D2ZH: true })).toEqual({ lang: 'en', picked: false });
    expect(pickLanguage(null, ['zh-CN', 'en'], { __D2ZH: true })).toEqual({ lang: 'en', picked: false });
  });

  test("never overrides a language picked in Options", () => {
    expect(pickLanguage('zh', ['zh-TW'], { __D2ZH: true })).toEqual({ lang: 'zh', picked: true });
    expect(pickLanguage('ko', ['zh-CN'], { __D2ZH: true })).toEqual({ lang: 'ko', picked: true });
  });

  test('without it a Chinese browser still gets Chinese', () => {
    expect(pickLanguage(null, ['zh-CN'], {})).toEqual({ lang: 'zh', picked: false });
    expect(pickLanguage(null, ['en-US'], {})).toEqual({ lang: 'en', picked: false });
  });

  test('loaded after the page (a bookmarklet), it turns a Chinese the browser picked back to English, never a picked one', () => {
    expect(modTakesOver({ lang: 'zh', picked: false }, { __D2ZH: true })).toBe(true);
    expect(modTakesOver({ lang: 'zh', picked: true }, { __D2ZH: true })).toBe(false);
    expect(modTakesOver({ lang: 'en', picked: false }, { __D2ZH: true })).toBe(false);
    expect(modTakesOver({ lang: 'zh', picked: false }, {})).toBe(false);
  });
});
