// The Cow tier (HOR-551, HOR-531's spec §2.5): the Moo Moo Farm as a tier's run. The Pit no longer offers it (HOR-8155:
// The Siege's red portals do, siegeRun.test.ts), but an offer a save already holds stays until it's taken or rerolled.
// The run is a tier's with the Cow King at an act boss's time, and it gets trippier in three two-minute steps, its
// colours smooth and still under reduced motion.
import { describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import '../src/game/skills.ts';
import { ACT_LENGTH, COW_TIER, stageOf } from '../src/game/acts/index.ts';
import { COW_LEVEL, FARM_ACT } from '../src/game/acts/cows.ts';
import { carriesLeg, offersShown, takeOffer } from '../src/game/cowLevel.ts';
import { cowHue, cowStep, cowTier, COW_STEP, mooEvery, musicRate, reducedMotion, stepOf } from '../src/game/cowTier.ts';
import { wirtsLeg } from '../src/game/items.ts';
import { bankHero, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import {
  farmOf,
  farmOffer,
  freshTierHero,
  offerLabel,
  openTerror,
  readTerrorRecord,
  rollOffers,
  terrorOf,
  tierFarm,
  tierLost,
  tierRun,
  beginTier,
} from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const current = (changes: Partial<Save> = {}): Save => ({
  version: 10,
  gold: 0,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: { sorceress: 'hell' },
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

function opened(changes: Partial<Save> = {}) {
  const save = current(changes);
  bankHero(save, freshTierHero('sorceress'));
  openTerror(save, 'sorceress');
  return save;
}

describe('the offer', () => {
  test("the Pit's offers never roll the Moo Moo Farm: it moved to The Siege's red portals (HOR-8155)", () => {
    for (let seed = 0; seed < 3000; seed++) {
      seedRandom(seed);
      expect(rollOffers(5).some((o) => o.cow)).toBe(false);
    }
  });

  test("Wirt's Leg turns no Pit offer into the farm, and stays carried for The Siege's cow portal", () => {
    seedRandom(2);
    const save = opened({ inventoryByClass: { sorceress: [wirtsLeg()] } });
    const record = terrorOf(save, 'sorceress')!;
    expect(carriesLeg(save, 'sorceress')).toBe(true);
    expect(farmOffer(record)).toBe(-1);
    expect(offersShown(save, 'sorceress', record).some(({ offer }) => offer.cow)).toBe(false);
    const last = record.offers.length - 1;
    const clicked = structuredClone(record.offers[last]);
    expect(takeOffer(save, 'sorceress', last)).toEqual(clicked);
    expect(carriesLeg(save, 'sorceress')).toBe(true);
  });

  test("a save already holding a Cow offer keeps it until it's taken, and the reroll after holds none", () => {
    seedRandom(3);
    const save = opened();
    const record = terrorOf(save, 'sorceress')!;
    record.offers[1] = farmOf(record.offers[1]);
    expect(offerLabel(record.offers[1])).toBe('THE SECRET COW LEVEL');
    expect(farmOffer(record)).toBe(1);
    expect(offersShown(save, 'sorceress', record).find(({ row }) => row === 1)?.offer).toMatchObject({ cow: true, act: FARM_ACT });
    // Taken, it's the farm played; lost, the offers roll anew without one.
    expect(takeOffer(save, 'sorceress', 1)).toMatchObject({ cow: true, act: FARM_ACT });
    tierLost(save, 'sorceress');
    expect(record.offers.some((o) => o.cow)).toBe(false);
  });

  test('a Cow offer kept in a save is also rerolled away by a death in another offer', () => {
    seedRandom(4);
    const save = opened();
    const record = terrorOf(save, 'sorceress')!;
    record.offers[2] = farmOf(record.offers[2]);
    beginTier(save, 'sorceress', 0);
    tierLost(save, 'sorceress');
    expect(record.offers.some((o) => o.cow)).toBe(false);
  });

  test("the save and its codes keep the farm, and refuse a second one or one that isn't the farm's act", async () => {
    seedRandom(5);
    const save = opened();
    const record = terrorOf(save, 'sorceress')!;
    record.offers = record.offers.map((o) => ({ tier: o.tier, act: o.act, affixes: o.affixes }));
    record.offers[2] = farmOf(record.offers[2]);
    expect(readTerrorRecord(JSON.parse(JSON.stringify(record)), true)).toEqual(record);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && terrorOf(read.save, 'sorceress')!.offers[2]).toEqual(record.offers[2]);
    const two = { ...record, offers: [farmOf(record.offers[0]), record.offers[1], record.offers[2]] };
    expect(readTerrorRecord(two, true)).toBeNull();
    expect(readTerrorRecord({ ...record, offers: [record.offers[0], record.offers[1], { ...record.offers[2], act: 3 }] }, true)).toBeNull();
    expect(readTerrorRecord({ ...record, offers: [record.offers[0], record.offers[1], { ...record.offers[2], cow: 'yes' }] }, true)).toBeNull();
  });
});

describe('the run', () => {
  test("a tier's: its monster level for the herd, all its life, and its affixes", () => {
    const run = tierRun(4, ['strong', 'fire'], true);
    expect(run).toEqual({ tier: 4, level: 89, affixes: ['strong', 'fire'], cow: true });
    expect(tierFarm(run)).toMatchObject({ level: 89, share: 1 });
    expect(tierRun(4, ['strong']).cow).toBeUndefined();
  });

  test('the Hell Bovines for an act, a champion pack every 90 s, then the Cow King at an act boss\'s time; no time-up', () => {
    expect(COW_TIER.length).toBe(Infinity);
    const king = COW_TIER.events.find((e) => e.type === 'superUnique');
    expect(king).toMatchObject({ at: ACT_LENGTH, name: 'The Cow King', ends: true });
    expect(COW_TIER.events.filter((e) => e.type === 'champion').map((e) => e.at)).toEqual([90, 180, 270]);
    expect(COW_TIER.phases).toEqual(COW_LEVEL.phases);
    expect(stageOf({ act: 0, farm: true, terror: tierRun(1) })).toBe(COW_TIER);
    expect(stageOf({ act: 0, farm: true })).toBe(COW_LEVEL);
  });
});

describe('trippier with time', () => {
  const world = (seconds: number, terror = true) => ({ farm: true, terror: terror ? tierRun(3, [], true) : undefined, time: 100 + seconds, actStart: 100 });

  test('three steps of two minutes, the Cow tier only', () => {
    expect([0, 119, 120, 239, 240, 2000].map(cowStep)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(COW_STEP).toBe(120);
    expect(stepOf(world(150))).toBe(2);
    expect(stepOf(world(150, false))).toBe(0);
    expect(cowTier({ farm: false, terror: tierRun(3) })).toBe(false);
  });

  test('the moos come oftener each step; the herd stays as hard as any tier act (HOR-872)', () => {
    expect(mooEvery(1)).toBeGreaterThan(mooEvery(2));
    expect(mooEvery(2)).toBeGreaterThan(mooEvery(3));
    const stage = readFileSync('src/game/stage.ts', 'utf8');
    expect(stage).not.toMatch(/herdMods|herdShare/);
  });

  test('the hue drifts gently all through, never cycling round the colour wheel (HOR-3794), smoothly: never a flash', () => {
    expect(Math.abs(cowHue(4, false))).toBeGreaterThan(5);
    // Every step, the third's minutes too, keeps within the drift's 25° either way: no whole turn of the colours.
    for (let t = 0; t < 900; t += 0.25) expect(Math.abs(cowHue(t, false))).toBeLessThanOrEqual(25);
    expect(Math.max(...Array.from({ length: 64 }, (_, i) => cowHue(240 + i / 4, false)))).toBeGreaterThan(20);
    // A 60 fps frame turns it a fraction of a degree, and the steps join without a jump.
    const turn = (a: number, b: number) => Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360));
    for (let t = 0; t < 400; t += 1 / 60) expect(turn(cowHue(t, false), cowHue(t + 1 / 60, false))).toBeLessThan(1.5);
  });

  test('reduced motion holds the colours still', () => {
    for (const t of [0, 30, 130, 250, 400]) expect(cowHue(t, true)).toBe(0);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion: reduce') }));
    expect(reducedMotion()).toBe(true);
    vi.unstubAllGlobals();
  });

  test('the music wobbles from step 2, a few percent either way', () => {
    expect(musicRate(60)).toBe(1);
    const rates = Array.from({ length: 60 }, (_, i) => musicRate(130 + i / 10));
    expect(Math.max(...rates)).toBeGreaterThan(1.02);
    expect(Math.min(...rates)).toBeLessThan(0.98);
    for (const rate of rates) expect(Math.abs(rate - 1)).toBeLessThanOrEqual(0.04 + 1e-9);
  });
});
