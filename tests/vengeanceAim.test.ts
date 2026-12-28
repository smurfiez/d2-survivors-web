// HOR-5087: Vengeance and Rusthandle swung at the toughest monster in reach, which in a horde is the nearest, so most of
// their bursts fell on one or two. They swing into the thickest pack in reach now, a boss first, as a D2 Avenger does.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';

/** A monster alone, nearest the hero, and a pack of four a little further, out of the lone one's burst. */
function field() {
  const alone = dummy(30, 0);
  const pack = [dummy(-10, 50), dummy(-10, 80), dummy(-40, 60), dummy(20, 70)];
  return { alone, pack };
}

describe('Vengeance swings into the thickest pack in reach (HOR-5087)', () => {
  test('past the nearest monster alone, into the pack', () => {
    const { alone, pack } = field();
    castOnce(castWorld('paladin', [alone, ...pack]), build({ vengeance: 1 }), 'vengeance');
    expect(alone.hits).toHaveLength(0);
    // The one struck takes its weapon's blow and three bursts; each beside it, half of the three.
    expect(pack[0].hits).toHaveLength(4);
    for (const e of pack.slice(1)) expect(e.hits).toHaveLength(3);
  });

  test('a boss in reach first, pack or not', () => {
    const { alone, pack } = field();
    alone.rank = 'boss';
    castOnce(castWorld('paladin', [alone, ...pack]), build({ vengeance: 1 }), 'vengeance');
    expect(alone.hits).toHaveLength(4);
    expect(pack[0].hits).toHaveLength(0);
  });

  test("Rusthandle's blows go to the thickest packs first", () => {
    const { alone, pack } = field();
    castOnce(castWorld('paladin', [alone, ...pack]), build({ rusthandle: 1 }), 'rusthandle', 1);
    // Four blows: the pack's three in reach before the one alone, which is struck last.
    expect(pack[0].hits.length).toBeGreaterThan(alone.hits.length);
    expect(alone.hits).toHaveLength(4);
  });
});
