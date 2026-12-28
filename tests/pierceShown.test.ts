// The character screen's damage a second counts the hero's -% to Enemy Resistance as combat does (HOR-904): a player
// read Griffon's Eye below Harlequin Crest on a lightning build, its -20% left out of the sheet.
import { describe, expect, test } from 'vitest';
import { build, dummy, castWorld, measure } from './castWorld.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { damageShare, heroShare } from '../src/game/combat.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy } from '../src/game/types.ts';

const amazon = () => newPlayer('amazon', {} as HeroView);
const learned = build({ lightningBolt: 3, fireArrow: 3 });

describe("the sheet counts -% to Enemy Resistance", () => {
  test("Griffon's -20% lightning: its damage a second 20% more, the hit as D2 shows it", () => {
    const plain = shownDamage(amazon(), learned, { id: 'lightningBolt', level: 3 })!;
    const griffon = amazon();
    griffon.pierce = { lightning: 20 };
    const pierced = shownDamage(griffon, learned, { id: 'lightningBolt', level: 3 })!;
    expect(pierced.min).toBe(plain.min);
    expect(pierced.max).toBe(plain.max);
    expect(pierced.perSecond!).toBeCloseTo(plain.perSecond! * 1.2, 6);
    expect(pierced.pierce).toBe(20);
    expect(plain.pierce).toBe(0);
    // Another element's skill doesn't move.
    const fire = shownDamage(griffon, learned, { id: 'fireArrow', level: 3 })!;
    expect(fire.perSecond).toBe(shownDamage(amazon(), learned, { id: 'fireArrow', level: 3 })!.perSecond);
    expect(fire.pierce).toBe(0);
  });

  test('a monster of no resistance takes as much more as the sheet adds', () => {
    const griffon = amazon();
    griffon.pierce = { lightning: 20 };
    const { hits, shown } = measure('amazon', learned, 'lightningBolt', { player: griffon });
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) expect(hit).toBeGreaterThanOrEqual(shown!.min * 1.2 - 1e-6);
  });

  test("heroShare is combat's share on a monster with nothing else lowering it, immunes too", () => {
    const player = amazon();
    player.pierce = { lightning: 20 };
    player.lowerResist = 40;
    const world = castWorld('amazon', [], player);
    for (const resist of [0, 50, 75, 100, 110]) {
      const e = dummy(0, 0) as unknown as Enemy;
      e.type = { ...e.type, resists: { lightning: resist } };
      expect(heroShare(player, 'lightning', resist)).toBeCloseTo(damageShare(world, e, 'lightning'), 9);
    }
  });
});

test("the hover's line reads in Korean", async () => {
  const { Translator } = await import('../src/game/lang/translate.ts');
  const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
  const t = new Translator([ko]);
  expect(t.translate('-20% to Enemy Lightning Resistance')).toBe('-20% 적 번개 저항 감소');
});
