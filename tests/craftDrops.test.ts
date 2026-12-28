// HOR-8111: Tools of the Trade's run's drops (craftRun.ts craftLoot, craftWaveLoot), the endgame economy's decided
// numbers (docs/balance/2026-11-17-endgame-economy.md, 17 Nov): its essences from its waves' ends and its smiths alone,
// never from a kill, Magic Find raising none of them.
import { beforeEach, describe, expect, test, vi } from 'vitest';

const laid: string[] = [];
vi.mock('../src/game/pickups.ts', () => ({ MAX_ITEM_LEVEL: 99, layItem: (_w: unknown, item: { base: string }) => void laid.push(item.base) }));

const { craftLoot, craftWaveLoot, craftWorld, waveDropChance } = await import('../src/game/craftRun.ts');
const { CRAFT_PICKS, newCraft } = await import('../src/game/craft.ts');
const { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE } = await import('../src/game/items.ts');
const { SimRandom, useSimRandom } = await import('../src/game/simRandom.ts');

type World = Parameters<typeof craftLoot>[0];
type Enemy = Parameters<typeof craftLoot>[1];

/** A run's world, `ended` its waves played (all seven unless said). */
const world = (ended = CRAFT_PICKS) => {
  const craft = craftWorld(newCraft('sorceress', 1, 0), { x: 0, y: 0 });
  craft.ended = ended;
  return { craft, player: { x: 0, y: 0 }, terror: { tier: 100, level: 85 } } as unknown as World;
};
const at = () => ({ x: 0, y: 0 });
const count = (base: string) => laid.filter((b) => b === base).length;

describe("Tools of the Trade's drops (HOR-8111)", () => {
  beforeEach(() => {
    laid.length = 0;
    useSimRandom(new SimRandom(8111));
  });

  test('a kill drops no essence, an elite\'s neither: only, very rarely, an item', () => {
    const w = world();
    let items = 0;
    for (let i = 0; i < 20000; i++) craftLoot(w, { rank: i % 2 ? 'champion' : 'normal' } as Enemy, at, 85, () => items++);
    expect(laid).toEqual([]);
    expect(items).toBeGreaterThan(0);
    expect(items).toBeLessThan(40);
  });

  test("after all seven waves The Smith drops a Festering always, a Charged and Larzuk's 1 in 4; Griswold and Hephasto one of each of the two", () => {
    const runs = 4000;
    for (let i = 0; i < runs; i++) {
      const w = world();
      const smiths = [0, 1, 2].map(() => ({ rank: 'boss', smith: true }) as Enemy);
      w.craft!.smiths = smiths;
      craftLoot(w, smiths[0], at, 85, () => {});
    }
    expect(count(DESTRUCTION_ESSENCE)).toBe(runs);
    expect(count(HATRED_ESSENCE) / runs).toBeGreaterThan(0.22);
    expect(count(HATRED_ESSENCE) / runs).toBeLessThan(0.28);
    expect(count(ESSENCE) / runs).toBeGreaterThan(0.22);
    expect(count(ESSENCE) / runs).toBeLessThan(0.28);
    laid.length = 0;
    const w = world();
    const smiths = [0, 1, 2].map(() => ({ rank: 'boss', smith: true }) as Enemy);
    w.craft!.smiths = smiths;
    craftLoot(w, smiths[1], at, 85, () => {});
    craftLoot(w, smiths[2], at, 85, () => {});
    expect(laid.sort()).toEqual([DESTRUCTION_ESSENCE, DESTRUCTION_ESSENCE, HATRED_ESSENCE, HATRED_ESSENCE].sort());
    expect(w.craft!.found).toEqual({ [DESTRUCTION_ESSENCE]: 2, [HATRED_ESSENCE]: 2 });
  });

  // HOR-9023, the owner's call of 3 Dec ("yes, make waves pay off more"): each smith's drops by the waves played, a seventh
  // of his chance a wave. A Smith faced after one wave drops his Festering 1 time in 7; after all seven, always.
  test('The Smith faced after 1 wave drops his Festering at a seventh of the chance, after 7 always', () => {
    const smithFight = (ended: number) => {
      const w = world(ended);
      const smiths = [{ rank: 'boss', smith: true }] as Enemy[];
      w.craft!.smiths = smiths;
      craftLoot(w, smiths[0], at, 85, () => {});
    };
    const runs = 20000;
    for (let i = 0; i < runs; i++) smithFight(1);
    expect(Math.abs(count(DESTRUCTION_ESSENCE) / runs - 1 / 7)).toBeLessThan(0.01);
    expect(Math.abs(count(HATRED_ESSENCE) / runs - 0.25 / 7)).toBeLessThan(0.006);
    expect(Math.abs(count(ESSENCE) / runs - 0.25 / 7)).toBeLessThan(0.006);
    laid.length = 0;
    for (let i = 0; i < 2000; i++) smithFight(CRAFT_PICKS);
    expect(count(DESTRUCTION_ESSENCE)).toBe(2000);
    laid.length = 0;
    // Before any wave's end, nothing.
    for (let i = 0; i < 2000; i++) smithFight(0);
    expect(laid).toEqual([]);
  });

  test("a wave's end counts toward the smiths' drops, one ended on its clock too", () => {
    const w = world(0);
    for (let wave = 0; wave < 3; wave++) craftWaveLoot(w, wave);
    expect(w.craft!.ended).toBe(3);
  });

  // HOR-9023 (3 Dec): a Festering and a Charged at the wave's number × 4% each (× 2.5% and × 3% before; the Charged's was
  // × 1.5% till the owner's call of 18 Nov, HOR-8111), Larzuk's at 3%.
  test("a wave's end drops a Festering and a Charged at its number × 4%, Larzuk's at 3%", () => {
    expect(waveDropChance(DESTRUCTION_ESSENCE, 7)).toBeCloseTo(0.28, 6);
    expect(waveDropChance(HATRED_ESSENCE, 1)).toBeCloseTo(0.04, 6);
    expect(waveDropChance(HATRED_ESSENCE, 7)).toBeCloseTo(0.28, 6);
    const runs = 20000;
    for (let i = 0; i < runs; i++) craftWaveLoot(world(), 6);
    expect(Math.abs(count(DESTRUCTION_ESSENCE) / runs - 0.28)).toBeLessThan(0.015);
    expect(Math.abs(count(HATRED_ESSENCE) / runs - 0.28)).toBeLessThan(0.015);
    expect(count(ESSENCE) / runs).toBeCloseTo(0.03, 1);
    laid.length = 0;
    for (let i = 0; i < runs; i++) craftWaveLoot(world(), 0);
    expect(Math.abs(count(DESTRUCTION_ESSENCE) / runs - 0.04)).toBeLessThan(0.006);
    expect(Math.abs(count(HATRED_ESSENCE) / runs - 0.04)).toBeLessThan(0.006);
  });
});
