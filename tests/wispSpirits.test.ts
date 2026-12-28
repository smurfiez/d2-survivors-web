// HOR-5811, the owner (2 Nov): Wisp Projector "should give players all 3" of its spirits. Its three charges (level 2
// Oak Sage, level 5 Heart of Wolverine, level 7 Spirit of Barbs) cast in one frame, and the hero kept one spirit, the
// greatest: Barbs, its thorns alone. Now each spirit the gear raises gives its boon at its item's level, beside the
// others and beside the Druid's own; where two give the same boon, the stronger counts, never both.
import { drawFrom } from './random.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { gearSpiritBoon, oakLife } from '../src/game/classes/druid.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { Player, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
const WISP = { 'charge:oakSage:2': 15, 'charge:heartOfWolverine:5': 13, 'charge:spiritOfBarbs:7': 11 };
/** Heart of the Oak's Oak Sage, level 4. */
const OAK_4 = { 'charge:oakSage:4': 25 };
/** Nature's Peace's Oak Sage, level 5. */
const NATURES_PEACE = { 'charge:oakSage:5': 27 };

/** A hero of `cls` holding `skills`, a monster pressed against him, wearing `gear`, played `seconds` as a run plays him. */
function wear(cls: ClassName, gear: Record<string, number> | undefined, skills: Parameters<typeof build>[0] = {}, seconds = 3, mods?: Record<string, string>) {
  const striker = dummy(20, 0);
  const world = castWorld(cls, [striker]);
  if (mods) world.player.skillMods = mods;
  world.player.gearSkills = gear && { ...gear };
  play(world, skills, seconds);
  return { world, striker };
}

function play(world: World, skills: Parameters<typeof build>[0], seconds: number) {
  castFor(world, build(skills), seconds, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
}

/** The share of his own life his skills lend him now. */
const lent = (p: Player) => lentTotal(p) / (p.maxLife - lentTotal(p));

/**
 * What a blow of 100 on him from `striker` sends back. With every roll held off: Barbs' thorns go back as his own strike
 * (classes/druid.ts barbs), so they roll his critical strike and Crushing Blow, and Heart of Wolverine's Attack Rating is
 * crit chance here: Wisp Projector's thorns came back doubled about one run in five, where a ring of Barbs alone, with
 * no Attack Rating, never did. Their share of the blow is what's held here.
 */
function thorns(world: World, striker: Dummy) {
  const before = striker.hits.length;
  const roll = drawFrom(Math.random).mockReturnValue(0.999999);
  try {
    world.player.avoidHit!(world, 100, striker as never);
  } finally {
    roll.mockRestore();
  }
  return striker.hits.slice(before).reduce((a, b) => a + b, 0);
}

const OAK_2 = gearSpiritBoon('oakSage', 2).life;
const HEART_5 = gearSpiritBoon('heartOfWolverine', 5);

describe('Wisp Projector gives all three of its spirits (HOR-5811)', () => {
  test("a Paladin gets Oak Sage's +35% life, Heart of Wolverine's damage and Attack Rating, and Barbs' thorns", () => {
    const bare = wear('paladin', undefined);
    const { world, striker } = wear('paladin', WISP);
    const { player } = world;
    expect(OAK_2).toBeCloseTo(0.35, 9);
    expect(lent(player)).toBeCloseTo(OAK_2, 2);
    expect(player.blowDamage).toBeCloseTo(HEART_5.damage, 9);
    expect(strikeStats(player).crit - strikeStats(bare.world.player).crit).toBeCloseTo((100 * HEART_5.rating * 0.06) / 75, 9);
    // As a ring of Barbs alone sends back.
    const barbs = wear('paladin', { 'charge:spiritOfBarbs:7': 11 });
    expect(thorns(world, striker)).toBeGreaterThan(0);
    expect(thorns(world, striker)).toBeCloseTo(thorns(barbs.world, barbs.striker), 6);
  });

  test('a Druid with no spirit of his own gets all three, Attack Rating on his wereform blows', () => {
    const { world, striker } = wear('druid', WISP);
    expect(lent(world.player)).toBeCloseTo(OAK_2, 2);
    expect(world.player.blowDamage).toBeCloseTo(HEART_5.damage, 9);
    expect(thorns(world, striker)).toBeGreaterThan(0);
    const wolf = wear('druid', undefined, { wearwolf: 1 });
    const wolfWisp = wear('druid', WISP, { wearwolf: 1 });
    expect(strikeStats(wolfWisp.world.player).crit - strikeStats(wolf.world.player).crit).toBeCloseTo((100 * HEART_5.rating * 0.06) / 75, 9);
  });

  test("a Druid's own Oak Sage 8 keeps its life, not the ring's on top, and takes the ring's Heart and Barbs", () => {
    const own = wear('druid', undefined, { oakSage: 8 });
    const { world, striker } = wear('druid', WISP, { oakSage: 8 });
    expect(lent(own.world.player)).toBeCloseTo(oakLife(8), 2);
    expect(lent(world.player)).toBeCloseTo(oakLife(8), 2);
    expect(world.player.blowDamage).toBeCloseTo(HEART_5.damage, 9);
    expect(thorns(world, striker)).toBeGreaterThan(0);
  });

  test("Heart of the Oak's Oak Sage beside Wisp Projector's counts once, the higher, and the ring's alone once it's off", () => {
    const { world } = wear('paladin', { ...WISP, ...OAK_4 });
    expect(lent(world.player)).toBeCloseTo(gearSpiritBoon('oakSage', 4).life, 2);
    world.player.gearSkills = { ...WISP };
    play(world, {}, 1);
    expect(lent(world.player)).toBeCloseTo(OAK_2, 2);
  });

  for (const cls of ['paladin', 'druid'] as const) {
    test(`taking the ring off a ${cls} takes all three away`, () => {
      const bare = wear(cls, undefined);
      const { world, striker } = wear(cls, WISP);
      expect(lent(world.player)).toBeGreaterThan(0);
      world.player.gearSkills = undefined;
      play(world, {}, 1);
      expect(lentTotal(world.player)).toBe(0);
      expect(world.player.blowDamage ?? 0).toBe(0);
      expect(strikeStats(world.player).crit).toBeCloseTo(strikeStats(bare.world.player).crit, 9);
      expect(thorns(world, striker)).toBe(0);
    });
  }
});

// A second report (2 Nov): the Oak Sage of Nature's Peace adds no life. Alone it
// gives its +50% on any class; it was lost where another spirit held the one place.
describe("Nature's Peace's Oak Sage counts beside the other spirits (HOR-5811)", () => {
  const NP_5 = gearSpiritBoon('oakSage', 5).life;

  test('alone it gives +50% life', () => {
    expect(NP_5).toBeCloseTo(0.5, 9);
    expect(lent(wear('paladin', NATURES_PEACE).world.player)).toBeCloseTo(NP_5, 2);
  });

  test("with Wisp Projector: its +50%, Wisp Projector's level 2 Oak Sage counted once under it, and Wisp's Heart and Barbs", () => {
    const { world, striker } = wear('paladin', { ...WISP, ...NATURES_PEACE });
    expect(lent(world.player)).toBeCloseTo(NP_5, 2);
    expect(world.player.blowDamage).toBeCloseTo(HEART_5.damage, 9);
    expect(thorns(world, striker)).toBeGreaterThan(0);
  });

  test("with Heart of the Oak's level 4, the higher, level 5's +50%, whichever casts first", () => {
    for (const gear of [{ ...OAK_4, ...NATURES_PEACE }, { ...NATURES_PEACE, ...OAK_4 }]) expect(lent(wear('paladin', gear).world.player)).toBeCloseTo(NP_5, 2);
  });

  test("a Druid's own Heart of Wolverine or Barbs keeps its maxed Oak Sage's life, the stronger, never both", () => {
    for (const own of ['heartOfWolverine', 'spiritOfBarbs'] as const) {
      expect(lent(wear('druid', NATURES_PEACE, { [own]: 1 }).world.player)).toBeCloseTo(oakLife(8), 2);
    }
    expect(oakLife(8)).toBeGreaterThan(NP_5);
  });

  test("a Druid's own Oak Sage under it (level 1's +40%, or Sap's none) gives way to its +50%", () => {
    expect(lent(wear('druid', NATURES_PEACE, { oakSage: 1 }).world.player)).toBeCloseTo(NP_5, 2);
    expect(lent(wear('druid', NATURES_PEACE, { oakSage: 8 }, 3, { oakSage: 'sap' }).world.player)).toBeCloseTo(NP_5, 2);
    expect(lent(wear('druid', NATURES_PEACE, { oakSage: 8 }).world.player)).toBeCloseTo(oakLife(8), 2);
  });
});
