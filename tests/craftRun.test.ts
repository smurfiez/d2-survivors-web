// HOR-8111: Tools of the Trade's run (craftRun.ts): its waves, its pools, its smiths and its drops' names.
import { describe, expect, test } from 'vitest';
import {
  craftDropsMost,
  CRAFT_WAVE_MOST,
  craftAffixes,
  craftField,
  craftTier,
  craftWaves,
  craftWaveSize,
  craftWorld,
  inPool,
  poolOf,
  poolsNear,
  SMITH_DROPS,
  smithDropChance,
  smithsFor,
  WAVE_DROPS,
  waveDropChance,
  WAVE_STEP,
  type CraftEssence,
  poolSplats,
  POOL_ART,
} from '../src/game/craftRun.ts';
import { existsSync, readFileSync } from 'node:fs';
import { CRAFT_PICKS, newCraft, noHandicaps, stackHandicaps } from '../src/game/craft.ts';
import { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE } from '../src/game/items.ts';
import { nextWave, WAVE_FIELD, WAVE_FIELD_FROM } from '../src/game/terrorWaves.ts';
import { essencesMost } from '../src/game/online/itemCheck.ts';

describe("Tools of the Trade's run (HOR-8111)", () => {
  test('the drops are named as the items are', () => {
    const names = [DESTRUCTION_ESSENCE, HATRED_ESSENCE, ESSENCE].sort();
    expect(Object.keys(WAVE_DROPS).sort()).toEqual(names);
    for (const drops of SMITH_DROPS) expect(Object.keys(drops).sort()).toEqual(names);
  });

  // HOR-9023, the owner's call of 3 Dec ("yes, make waves pay off more"): the two essences' wave drops × 4%, and every smith's
  // drops by the waves played, so a full run pays more than leaving after one wave for The Smith.
  test("the decided drops (17 Nov; HOR-9023, 3 Dec): a wave's by its number, the smiths' by the waves played; a full run about 2.12 Festering and 1.37 Charged", () => {
    expect(waveDropChance(DESTRUCTION_ESSENCE as CraftEssence, 1)).toBeCloseTo(0.04);
    expect(waveDropChance(DESTRUCTION_ESSENCE as CraftEssence, 7)).toBeCloseTo(0.28);
    expect(waveDropChance(HATRED_ESSENCE as CraftEssence, 7)).toBeCloseTo(0.28);
    expect(waveDropChance(ESSENCE as CraftEssence, 1)).toBeCloseTo(0.03);
    expect(waveDropChance(ESSENCE as CraftEssence, 7)).toBeCloseTo(0.03);
    // The Smith after all seven waves: a Festering always, a Charged and Larzuk's 1 in 4; Griswold and Hephasto one of each.
    expect(SMITH_DROPS[0]).toEqual({ [DESTRUCTION_ESSENCE]: 1, [HATRED_ESSENCE]: 0.25, [ESSENCE]: 0.25 });
    expect(SMITH_DROPS[1]).toEqual({ [DESTRUCTION_ESSENCE]: 1, [HATRED_ESSENCE]: 1, [ESSENCE]: 0 });
    expect(SMITH_DROPS[2]).toEqual(SMITH_DROPS[1]);
    const run = (base: CraftEssence, waves: number) =>
      Array.from({ length: waves }, (_, i) => waveDropChance(base, i + 1)).reduce((a, b) => a + b, 0) + smithDropChance(0, base, waves);
    expect(run(DESTRUCTION_ESSENCE as CraftEssence, CRAFT_PICKS)).toBeCloseTo(2.12);
    expect(run(HATRED_ESSENCE as CraftEssence, CRAFT_PICKS)).toBeCloseTo(1.37);
    expect(run(ESSENCE as CraftEssence, CRAFT_PICKS)).toBeCloseTo(0.46);
    // Left after one wave: about 0.18 Festering, where it was 1.03.
    expect(run(DESTRUCTION_ESSENCE as CraftEssence, 1)).toBeCloseTo(0.04 + 1 / 7);
    // An hour of full runs (9.5 minutes each) pays more Festering than an hour of one-minute rushes.
    expect((60 / 9.5) * run(DESTRUCTION_ESSENCE as CraftEssence, CRAFT_PICKS)).toBeGreaterThan(60 * run(DESTRUCTION_ESSENCE as CraftEssence, 1));
  });

  test("a smith's chance is a seventh of his full one a wave played, never past it: none before a wave, sure after all seven", () => {
    for (const base of [DESTRUCTION_ESSENCE, HATRED_ESSENCE, ESSENCE] as CraftEssence[])
      for (let smith = 0; smith < SMITH_DROPS.length; smith++) {
        expect(smithDropChance(smith, base, 0)).toBe(0);
        expect(smithDropChance(smith, base, 1)).toBeCloseTo(SMITH_DROPS[smith][base] / CRAFT_PICKS);
        expect(smithDropChance(smith, base, CRAFT_PICKS)).toBe(SMITH_DROPS[smith][base]);
        expect(smithDropChance(smith, base, CRAFT_PICKS + 3)).toBe(SMITH_DROPS[smith][base]);
      }
    expect(smithDropChance(-1, DESTRUCTION_ESSENCE as CraftEssence, CRAFT_PICKS)).toBe(0);
  });

  test("online, a craft run's essences are bounded by its own drops (one a wave, one a smith), a Terror run's as before", () => {
    const craft = essencesMost(100, 1, 12, 'craft');
    expect(craft).toEqual({ [DESTRUCTION_ESSENCE]: CRAFT_PICKS + 3, [HATRED_ESSENCE]: CRAFT_PICKS + 3, [ESSENCE]: CRAFT_PICKS + 1 });
    expect(craftDropsMost(ESSENCE as CraftEssence)).toBe(8);
    // However long the run: its kills drop none.
    expect(essencesMost(100, 1, 120, 'craft')).toEqual(craft);
    expect(essencesMost(100, 1, 12)[HATRED_ESSENCE]).toBeUndefined();
  });

  test('the waves: two of tier 100, a step deeper each, their field from the first wave to the ninth', () => {
    expect(craftWaveSize(0)).toBe(940);
    expect(craftWaveSize(50)).toBe(1410);
    expect(craftTier(0)).toBe(100);
    expect(craftTier(CRAFT_PICKS - 1)).toBe(100 + 6 * WAVE_STEP);
    expect(craftField(0)).toBe(WAVE_FIELD_FROM);
    expect(craftField(CRAFT_PICKS - 1)).toBe(WAVE_FIELD);
  });

  test("a wave moves on as a tier's first eight do: most of it down, or its most seconds in", () => {
    const craft = craftWorld(newCraft('sorceress', 1, 0), { x: 0, y: 0 });
    const w = craftWaves(craft, 100, 0, 0);
    w.sent = w.size;
    // Its last few standing, an elite among them: it moves on all the same.
    expect(nextWave(w, w.size * 0.3, 700, 20, 2, w.size * 0.3)).toBe(true);
    expect(w.done).toBe(true);
    const slow = craftWaves(craft, 100, 0, 0);
    slow.sent = slow.size;
    expect(nextWave(slow, slow.size, 0, CRAFT_WAVE_MOST - 1)).toBe(false);
    expect(nextWave(slow, slow.size, 0, CRAFT_WAVE_MOST)).toBe(true);
  });

  test('the pools: the same from the same seed, none near where the run began', () => {
    const craft = craftWorld(newCraft('sorceress', 77, 0), { x: 500, y: 300 });
    const a = poolsNear(craft, 500, 300, 3000);
    expect(a.length).toBeGreaterThan(3);
    expect(poolsNear(craftWorld(newCraft('sorceress', 77, 0), { x: 500, y: 300 }), 500, 300, 3000)).toEqual(a);
    expect(inPool(craft, 500, 300, 100)).toBe(false);
    const p = a[0];
    expect(inPool(craft, p.x, p.y)).toBe(true);
    expect(poolOf(77, { x: 500, y: 300 }, 0, 0)).toBeNull();
  });

  test('the smiths: The Smith alone, Griswold at one, Hephasto too at two', () => {
    expect(smithsFor({ smiths: 0 }).map((s) => s.name)).toEqual(['The Smith']);
    expect(smithsFor({ smiths: 1 }).map((s) => s.name)).toEqual(['The Smith', 'Griswold']);
    expect(smithsFor({ smiths: 2 }).map((s) => s.name)).toEqual(['The Smith', 'Griswold', 'Hephasto the Armorer']);
  });

  test("the handicaps' Terror affixes, auras and shut belt are the tier's affixes", () => {
    expect(craftAffixes(noHandicaps())).toEqual([]);
    const h = stackHandicaps([
      { id: 'eliteAffix', tier: 2, picks: ['strong', 'fire'] },
      { id: 'aura', tier: 2, picks: ['might', 'conviction'] },
      { id: 'noBelt', tier: 3 },
    ]);
    expect(craftAffixes(h)).toEqual(['strong', 'fire', 'might', 'nobelt']);
  });
});

describe("the lava pools' look (HOR-8682: flat vector ellipses)", () => {
  test("each is D2's own molten lava, splats filling its ellipse and none past it, laid the same every time", () => {
    for (const r of [70, 110, 150]) {
      const pool = { x: 1234.5, y: 987.25, r };
      const splats = poolSplats(pool);
      expect(splats).toEqual(poolSplats(pool));
      // No floor shows: every point within 0.85 of the edge lies inside a splat's solid middle (about 90×40 of its
      // 112×55 on screen).
      for (let a = 0; a < 360; a += 15)
        for (const k of [0, 0.4, 0.85]) {
          const px = Math.cos((a * Math.PI) / 180) * r * k;
          const py = (Math.sin((a * Math.PI) / 180) * r * k) / 2;
          expect(splats.some(({ x, y }) => Math.abs(px - x) <= 45 && Math.abs(py - y) <= 20), `r ${r} at ${a}° ×${k}`).toBe(true);
        }
      for (const { x, y } of splats) expect((x / r) ** 2 + (y / (r / 2)) ** 2).toBeLessThanOrEqual(1);
      // Drawn back to front.
      expect(splats.map((s) => s.y)).toEqual([...splats.map((s) => s.y)].sort((a, b) => a - b));
    }
    expect(POOL_ART).toBe('volcano small fire');
    // The extraction has it (the Druid's Volcano's), where this checkout has D2's files.
    if (existsSync('public/d2/missiles.json')) expect(JSON.parse(readFileSync('public/d2/missiles.json', 'utf8'))[POOL_ART]?.file).toBe('sprites/missiles/rock_lava_pool.png');
  });
});
