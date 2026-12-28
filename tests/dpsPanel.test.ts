// HOR-2583: the HUD's damage a second under the run's rows at the top right, OFF, SIMPLE or DETAILED, and the corner map
// keeping under it as it comes and goes.
import { afterEach, describe, expect, test } from 'vitest';
import { cornerBox, type HudLayout } from '../src/game/automap.ts';
import { dpsOption, nextDpsMode, setDpsOption } from '../src/game/dpsOption.ts';
import { dpsLineText, dpsText } from '../src/game/dpsPanel.ts';

describe('the damage a second under the run\'s rows', () => {
  afterEach(() => setDpsOption('off'));

  test('OFF at first; L, the pad and Options step OFF, SIMPLE, DETAILED and round again', () => {
    expect(dpsOption()).toBe('off');
    expect(nextDpsMode('off')).toBe('simple');
    expect(nextDpsMode('simple')).toBe('detailed');
    expect(nextDpsMode('detailed')).toBe('off');
    setDpsOption(nextDpsMode());
    expect(dpsOption()).toBe('simple');
  });

  test('its rows: the total, then each source with its own and its share', () => {
    const view = { total: 1567.4, lines: [{ name: 'Blessed Hammer', color: 'white' as const, dps: 755.6, share: 0.482 }] };
    expect(dpsText(view.total)).toBe('1.57k');
    expect(dpsLineText(view.lines[0])).toBe('756 (48%)');
  });

  test('numbers are short: whole under a thousand, then k, M, B, T with two decimals, never past T (HOR-9160)', () => {
    expect([0, 950.4, 999.6, 1000, 1234, 12_740, 99_960, 345_400, 999_960, 1_500_000, 12_340_000, 456_700_000].map(dpsText)).toEqual([
      '0', '950', '1k', '1k', '1.23k', '12.74k', '99.96k', '345.4k', '999.96k', '1.5M', '12.34M', '456.7M',
    ]);
    // The owner's deep-Terror meter, 5 Dec: "4164931m" and "2133073m (51%)".
    expect(dpsText(4_164_931_000_000)).toBe('4.16T');
    expect(dpsLineText({ name: 'Static Field', color: 'white', dps: 2_133_073_000_000, share: 0.51 })).toBe('2.13T (51%)');
  });

  test('the corner map keeps under the rows, the damage a second among them', () => {
    // 1280 × 800 as the game lays it out (automapCorner.test.ts): the rows end with the gold, or under it with the damage.
    const frame = { x: 107, y: 0, w: 1067, h: 800 };
    const gold = { x: 1089, y: 11, w: 73, h: 23 };
    const bare: HudLayout = { portrait: false, frame, gold, rows: { x: 974, y: 11, w: 188, h: 70 }, touch: null };
    const shown: HudLayout = { ...bare, rows: { x: 974, y: 11, w: 188, h: 160 } };
    expect(cornerBox(1280, 800, bare).y).toBeGreaterThanOrEqual(11 + 70);
    const box = cornerBox(1280, 800, shown);
    expect(box.y).toBeGreaterThanOrEqual(11 + 160);
    expect(box.y + box.h).toBeLessThanOrEqual(484 * (1067 / 800));
  });
});
