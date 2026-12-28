// HOR-1026: the character screen's four resistances are the very numbers a hit is resisted by: combat.ts takeHit's
// share of a fire, cold, lightning or poison hit, after the difficulty's penalty (a Terror tier plays on Hell's) and a
// Conviction she stands in, within her cap, red below zero.
import { describe, expect, test } from 'vitest';
import { resistPenaltyOf, takeHit } from '../src/game/combat.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { heroStats, type StatView } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Element, World } from '../src/game/types.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';

const ELEMENTS: [Element, string][] = [
  ['fire', 'Fire Resistance'],
  ['cold', 'Cold Resistance'],
  ['lightning', 'Lightning Resistance'],
  ['poison', 'Poison Resistance'],
];

/** A sorceress with these resistances in a world on `difficulty`, standing in a Conviction of `conviction`. */
function world(difficulty: Difficulty, conviction = 0): World {
  const player = newPlayer('sorceress', {} as HeroView);
  player.level = 30;
  player.resist = { fire: 90, cold: 45, lightning: 20, poison: -30 };
  player.maxResist = { fire: 5 };
  return {
    ...{ player, difficulty, source: 'test', time: 0, timers: [], flashes: [], events: [] },
    ...(conviction && { afflictions: { conviction, convictionLeft: 5 } }),
    layer: { addChild: () => {} },
  } as unknown as World;
}

/** The screen's resistances, as Game.heroNumbers builds its sheet. */
function shown(w: World): Map<string, StatView> {
  const start = CLASS_ATTRIBUTES.sorceress;
  const stats = heroStats(w.player, { attributes: start, start, gear: [], gold: 0, resistPenalty: (element) => resistPenaltyOf(w, element) });
  return new Map(stats.filter((s) => s.label.endsWith('Resistance')).map((s) => [s.label, s]));
}

/** What share of a hit of `element` she takes, by takeHit itself. */
function taken(w: World, element: Element) {
  const p = w.player;
  p.maxLife = p.life = 1_000_000;
  p.magicReduced = 0;
  takeHit(w, 1000, false, element);
  return (1_000_000 - p.life) / 1000;
}

describe("the character screen's resistances (HOR-1026)", () => {
  for (const [difficulty, conviction] of [
    ['normal', 0],
    ['nightmare', 0],
    ['hell', 0],
    ['hell', 40],
  ] as [Difficulty, number][]) {
    test(`are the share of a hit takeHit leaves her, on ${difficulty}${conviction ? ' in a Conviction' : ''}`, () => {
      const w = world(difficulty, conviction);
      const screen = shown(w);
      for (const [element, label] of ELEMENTS) {
        const percent = Number(screen.get(label)!.value.replace('%', ''));
        expect(taken(w, element), `${label} on ${difficulty}`).toBeCloseTo(1 - percent / 100, 9);
        expect(screen.get(label)!.low, label).toBe(percent < 0);
      }
    });
  }

  test("as D2 shows them: Nightmare's -40 and Hell's -100, within 75% or a raised maximum, -100% at the least", () => {
    const value = (d: Difficulty) => [...shown(world(d)).values()].map((s) => s.value);
    // Fire 90 is held to its 80% maximum (75 + 5); cold, lightning and poison as they are.
    expect(value('normal')).toEqual(['80%', '45%', '20%', '-30%']);
    expect(value('nightmare')).toEqual(['50%', '5%', '-20%', '-70%']);
    expect(value('hell')).toEqual(['-10%', '-55%', '-80%', '-100%']);
  });

  // HOR-2602: how far past the cap her sources go, and her Absorb, as the hover's last lines.
  test("the hover says how far past the cap she is, and her Absorb in her gear's words", () => {
    const w = world('normal');
    w.player.absorb = { fire: { flat: 10, percent: 55, perLevel: 8 }, cold: { flat: 0, percent: 15, perLevel: 0 } };
    const screen = shown(w);
    expect(screen.get('Fire Resistance')!.hint).toEqual([
      'Less fire damage taken',
      'At most 80%, more with +% to Maximum Resist',
      '90% before the cap: 10% over it',
      // Absorb's percent within D2's 40; its points with a point a level at level 30.
      'Fire Absorb 40%',
      '+40 Fire Absorb',
    ]);
    expect(screen.get('Cold Resistance')!.hint!.slice(2)).toEqual(['Cold Absorb 15%']);
    // On Hell her 90 is -10, under the cap: nothing over it.
    expect(shown(world('hell')).get('Fire Resistance')!.hint).toHaveLength(2);
  });
});
