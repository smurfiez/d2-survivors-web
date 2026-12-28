// Life is printed in whole points (HOR-692, HOR-685, HOR-599): Charsi's Vitality ranks past the maximum are worth a
// share of a rank, so a hero with them has a fraction of a point of life past her whole ones, and the globe, the HUD
// and the character screen printed it ("Life: 812 / 812.4").
import { describe, expect, test } from 'vitest';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { lifeText } from '../src/game/life.ts';
import { applyPowerUps, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { build } from './castWorld.ts';

describe('life in whole points', () => {
  test('Vitality ranks past the maximum leave a fraction, which no life text prints', () => {
    const save = { ranks: { vitality: 10 }, extraRanks: { vitality: 5 } } as unknown as Save;
    const p = newPlayer('barbarian', {} as HeroView);
    applyPowerUps(save, p);
    expect(Number.isInteger(p.maxLife)).toBe(false);
    const start = CLASS_ATTRIBUTES[p.cls];
    const life = heroNumbers(p, build({}), { attributes: start, start, gear: [], gold: 0 }).stats.find((n) => n.label === 'Life');
    expect(life?.value).toMatch(/^\d+ \/ \d+$/);
    expect(life?.value).toBe(`${Math.floor(p.maxLife)} / ${Math.floor(p.maxLife)}`);
  });

  test('the maximum shows its whole part, life now rounds up but never past it, and never below 0', () => {
    expect(lifeText(812.4, 812.4)).toBe('812 / 812');
    expect(lifeText(300.2, 812.9)).toBe('301 / 812');
    expect(lifeText(0.1, 100)).toBe('1 / 100');
    expect(lifeText(-5, 100)).toBe('0 / 100');
  });
});
