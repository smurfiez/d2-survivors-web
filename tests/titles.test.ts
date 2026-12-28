// D2's titles on character select (HOR-687): the hardest difficulty a class has slain Baal on names it, as Lord of
// Destruction's do: Slayer, Champion, then Patriarch or Matriarch by the class. Korean in D2R's words, apart from
// "Champion" the monster rank.
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { loadSave, slayBaal, type Save } from '../src/game/meta.ts';
import { heroTitle, titleFor } from '../src/game/titles.ts';

const fresh = (): Save => ({ ...loadSave('sorceress'), unlocked: {}, baalSlain: undefined });

describe("a class's title", () => {
  test('none before Baal falls to it, then its hardest Baal\'s', () => {
    const save = fresh();
    expect(heroTitle(save, 'sorceress')).toBeNull();
    slayBaal(save, 'sorceress', 'normal');
    expect(heroTitle(save, 'sorceress')).toBe('Slayer');
    slayBaal(save, 'sorceress', 'nightmare');
    expect(heroTitle(save, 'sorceress')).toBe('Champion');
    slayBaal(save, 'sorceress', 'hell');
    expect(heroTitle(save, 'sorceress')).toBe('Matriarch');
    // Another class's Baal is no title of hers, nor hers of his.
    expect(heroTitle(save, 'barbarian')).toBeNull();
  });

  test('Hell names the women Matriarch and the men Patriarch', () => {
    expect(['amazon', 'assassin', 'sorceress'].map((c) => titleFor(c as 'amazon', 'hell'))).toEqual(['Matriarch', 'Matriarch', 'Matriarch']);
    expect(['barbarian', 'druid', 'necromancer', 'paladin'].map((c) => titleFor(c as 'druid', 'hell'))).toEqual(['Patriarch', 'Patriarch', 'Patriarch', 'Patriarch']);
  });

  test('a save from before baalSlain: the difficulty opened says Baal fell on the one below', () => {
    const save = { ...fresh(), unlocked: { paladin: 'hell' as const } };
    expect(heroTitle(save, 'paladin')).toBe('Champion');
  });

  test("Korean: D2R's titles, and Champion isn't the monster rank", () => {
    const t = new Translator([ko as Record<string, string>]);
    const titles = ['Slayer', 'Champion', 'Patriarch', 'Matriarch'].map((title) => t.translateAs('title', title));
    expect(titles).toEqual(['슬레이어', '챔피언', '패트리아크', '매트리아크']);
    expect(t.translate('Champion')).not.toBe(titles[1]);
    // With the best tier as the line under the name has it.
    expect(t.translate(`${titles[2]} · Best tier: 6`)).toBe('패트리아크 · 최고 단계: 6');
  });
});
