// HOR-9162: Crushing Blow's hover and the wiki said a flat quarter of a monster's life, an eighth of a boss's. Past
// TIER_LIFE_FROM a tier's own life over D2's tables divides it too (strikes.ts crushPlayers by Enemy.toughness, which
// enemies.ts lifeScale gives the tier curve since HOR-8337), so players deep in Terror read the shrinking share as broken.
import { expect, test } from 'vitest';
import '../src/game/skills.ts';
import { heroStats } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { newPlayer } from '../src/game/player.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { TIER_LIFE_FROM, tierLifeCurve } from '../src/leaderboard/rules.ts';

const crushHint = () => {
  const p = newPlayer('barbarian', {} as HeroView);
  const start = CLASS_ATTRIBUTES.barbarian;
  const stats = heroStats(p, { attributes: start, start, gear: [{ label: 'Crushing Blow', value: '20%' }], gold: 0 });
  return stats.find((s) => s.label === 'Crushing Blow')!.hint!;
};

test("Crushing Blow's hover says its share shrinks past the tier the curve starts at, where it does", () => {
  expect(tierLifeCurve(TIER_LIFE_FROM)).toBe(1);
  expect(tierLifeCurve(TIER_LIFE_FROM + 300)).toBeGreaterThan(1.5);
  expect(crushHint()).toContain(`Less past Terror tier ${TIER_LIFE_FROM}, the deeper the less: the life a tier adds its monsters shrinks the share`);
});

test('every line of it reads in Korean and both Chinese', () => {
  for (const [lang, table, script] of [['ko', ko, /[가-힣]/], ['zh', zh, /[一-鿿]/], ['zh-TW', zhTW, /[一-鿿]/]] as const) {
    const t = new Translator([table as Record<string, string>]);
    for (const line of crushHint()) {
      const out = t.translate(line);
      expect(script.test(out) && !/[A-Za-z]{3}/.test(out), `${lang}: ${line} → ${out}`).toBe(true);
    }
  }
});
