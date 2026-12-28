// HOR-9416: the character sheet counted Magic Arrow's Ricochet bounces as landing and the hero's Pierce for neither
// choice, so with Pierce it showed Ricochet 2.4 times ahead of no option while Ricochet, which ends the arrow at its
// first hit (effects.ts onShotHit), dealt less. The sheet now ranks the two as play does, with and without Pierce.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { buildDamage, shownDamage } from '../src/game/skillDamage.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

const LEVEL = 5;
const learned = build({ magicArrow: LEVEL });

/** An Amazon with Magic Arrow's option `id` (none for null) and a `pierce` chance to pass through what she hits. */
function amazon(id: string | null, pierce: number) {
  const player = newPlayer('amazon', {} as HeroView);
  player.skillMods = id ? { magicArrow: id } : {};
  strikeStats(player).pierce = pierce;
  return player;
}

const packs: Record<string, () => Dummy[]> = {
  line: () => Array.from({ length: 8 }, (_, i) => dummy(120 + i * 40, 0)),
  cluster: () => Array.from({ length: 12 }, (_, i) => dummy(150 + (i % 4) * 25, -40 + Math.floor(i / 4) * 40)),
};

/** What 10 seconds of Magic Arrow deal to `pack` in play. */
function played(id: string | null, pierce: number, pack: Dummy[]) {
  castFor(castWorld('amazon', pack, amazon(id, pierce)), learned, 10);
  return pack.reduce((sum, e) => sum + e.hits.reduce((a, b) => a + b, 0), 0);
}

const sheet = (id: string | null, pierce: number) => shownDamage(amazon(id, pierce), learned, { id: 'magicArrow', level: LEVEL })!.perSecond!;

describe("the sheet ranks Magic Arrow's Ricochet against no option as play does (HOR-9416)", () => {
  for (const pierce of [0, 1])
    for (const layout of Object.keys(packs))
      test(`${pierce * 100}% Pierce, ${layout}`, () => {
        const play = played('ricochet', pierce, packs[layout]()) - played(null, pierce, packs[layout]());
        const shown = sheet('ricochet', pierce) - sheet(null, pierce);
        expect(Math.sign(shown)).toBe(Math.sign(play));
      });

  test('without Pierce the sheet is as it was: the bounces at 80% and 64% on top of the arrow', () => {
    expect(sheet('ricochet', 0) / sheet(null, 0)).toBeCloseTo(2.44, 9);
  });

  test('Pierce weighs on the sheet for both choices', () => {
    expect(sheet(null, 0.5)).toBeGreaterThan(sheet(null, 0));
    expect(sheet('ricochet', 0.5)).toBeGreaterThan(sheet('ricochet', 0));
  });

  test('what AUTO STATS reads (upgrades.ts damageAttribute) stays without Pierce, so play spends points as before', () => {
    const plain = buildDamage(amazon('ricochet', 0), learned, false)[0].perSecond;
    expect(buildDamage(amazon('ricochet', 1), learned, false)[0].perSecond).toBe(plain);
  });
});
