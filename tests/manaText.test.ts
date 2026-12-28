// HOR-9219: the blue globe printed its mana raw ("Mana: 20359 / 20359") beside the red globe's "Life: 18.46k / 18.46k"
// once HOR-9160 put life in k, M, B and T with the region's marks. Both globes now read alike.
import { afterEach, describe, expect, test } from 'vitest';
import { manaText } from '../src/game/d2hud.ts';
import { lifeText } from '../src/game/life.ts';
import { setNumberLocale } from '../src/game/numberText.ts';

afterEach(() => setNumberLocale('en'));

describe("the mana globe's numbers", () => {
  test('past four digits short, as life', () => {
    expect(manaText(20_359, 20_359)).toBe('20.36k / 20.36k');
    expect(manaText(undefined, 20_359)).toBe(lifeText(20_359, 20_359));
    expect(manaText(1_234_567, 2_500_000)).toBe('1.23M / 2.5M');
  });

  test('whole with the marks to four, the pool what it holds, full when nothing drains it', () => {
    expect(manaText(308, 308)).toBe('308 / 308');
    expect(manaText(9_876.7, 9_876)).toBe('9,876 / 9,876');
    expect(manaText(undefined, 412)).toBe('412 / 412');
    expect(manaText(120.9, 412)).toBe('120 / 412');
  });

  test("in the player's region's marks", () => {
    setNumberLocale('es-ES');
    expect(manaText(20_359, 20_359)).toBe(lifeText(20_359, 20_359));
    expect(manaText(20_359, 20_359)).toContain(',');
  });
});
