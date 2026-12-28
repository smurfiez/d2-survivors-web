// The Hellfire Torch's Firestorm (HOR-6135; the owner, 4 Nov: "The Hellfire Torch's Firestorm. Do it. Add it."): its
// "5% Chance to cast level 10 Firestorm on striking" is skills.txt's DiabWall (197), Diablo's, no kit's, so it read grey
// and cast nothing. The gear casts it now: a trail of Diablo's flames out to the monster struck, each burning what
// stands in it for missiles.txt diabwall's damage at the item's level, on Fire Wall's scale.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import { FIRE_WALL } from '../src/game/classes/sorceress.ts';
import { castFirestorm, d2FirestormFlame, firestormHit, firestormShare } from '../src/game/firestorm.ts';
import { FIRESTORM_FLAME, rollProcs, wearsFirestorm } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeUberCharm } from '../src/game/items.ts';
import type { World } from '../src/game/types.ts';

const taken = (e: Dummy) => e.hits.reduce((sum, h) => sum + h, 0);
const REAL_TABLES = 'public/d2/itemstats.json';

describe("Diablo's Firestorm, D2's numbers", () => {
  test("a flame at level 10 burns D2's diabwall: fire 57-70 and physical 22-30 at HitShift 3, 70 a second, 0.16 of a Fire Wall flame", () => {
    // missiles.txt 1.14d diabwall: fire 12-25 and physical 4-12 at level 1, 5 and 2 more a level, every bracket.
    const frame = ((57 + 70) / 2 + (22 + 30) / 2) * (8 / 256);
    expect(d2FirestormFlame(10)).toBeCloseTo(25 * frame, 6);
    // Fire Wall at its D2 20: 274-279 a frame at HitShift 4.
    expect(firestormShare(10)).toBeCloseTo((25 * frame) / (25 * ((274 + 279) / 2) * (16 / 256)), 6);
    expect(firestormShare(10)).toBeCloseTo(0.162, 3);
    expect(firestormShare(20)).toBeGreaterThan(firestormShare(10));
  });
});

describe('cast', () => {
  test('lays a trail of flames out to the monster struck, each burning it for its share of a Fire Wall flame by her fire power', () => {
    const target = dummy(150, 0);
    const world = castWorld('barbarian', [target]);
    world.element = 'fire';
    world.source = 'gear diabWall';
    expect(castFirestorm(world, 10, target)).toBe(true);
    castFor(world, build({}), 2);
    expect(world.zones.length + taken(target)).toBeGreaterThan(0);
    // Each tick of a flame it stands in deals what firestormHit says, its fire after nothing (the dummy resists none).
    const hit = firestormHit(world, 10);
    expect(hit).toBeCloseTo(FIRE_WALL * firestormShare(10) * world.player.might * world.player.mastery.fire, 6);
    expect(target.hits.length).toBeGreaterThan(0);
    for (const h of target.hits) expect(h).toBeCloseTo(hit, 6);
  });

  test('casts nothing with no monster near', () => {
    const world = castWorld('barbarian', []);
    expect(castFirestorm(world, 10)).toBe(false);
  });

  test("the Torch's proc rolls on a blow that lands and the gear casts it, the item's own on the meter", () => {
    const target = dummy(120, 0);
    const world = castWorld('barbarian', [target]);
    world.player.gearSkills = { 'proc:hit:diabWall:10': 100 };
    expect(wearsFirestorm(world.player)).toBe(true);
    rollProcs(world, 'hit', target);
    castFor(world, build({}), 2, (w: World) => void updateGearSkills(w, 1 / 60));
    expect(taken(target)).toBeGreaterThan(0);
    expect(world.meter?.sources.get('gear diabWall')?.damage ?? 0).toBeCloseTo(taken(target), 6);
  });

  test("Diablo's flame is the art it burns in", () => {
    expect(FIRESTORM_FLAME).toBe('diabwall');
    expect(wearsFirestorm({ gearSkills: { 'proc:hit:frostNova:12': 5 } })).toBe(false);
  });
});

describe('the Torch', () => {
  test.runIf(existsSync(REAL_TABLES))("its 5% to cast level 10 Firestorm on striking is a proc now, its line no longer grey", () => {
    useItemStats(JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData);
    try {
      const torch = makeUberCharm('Hellfire Torch', 110);
      expect(torch.mods.find((m) => m.stat === 'proc:hit:diabWall:10')?.value).toBe(5);
      const line = describeItem(torch, 'barbarian', 99).lines.find((l) => /Firestorm/.test(l.text));
      expect(line?.text).toMatch(/^5% Chance to cast level 10 Firestorm on striking/);
      expect(line?.inert).toBeFalsy();
    } finally {
      useItemStats(null);
    }
  });
});
