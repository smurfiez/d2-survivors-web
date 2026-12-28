// HOR-2552: the treasure thief. A run's roll (about one in ten, rising with each run without one, reset by one), no hit
// taking more than THIEF_HIT_CAP of his life, his pay caught (gold and item rolls at a champion's draw with his Magic
// Find, logged as his), the loot model's own drops untouched, his weaving course, his pace under slows and the arrows to
// him. pickups.ts is stood in for, so what combat.ts and thief.ts ask of it is what's checked. HOR-7499: where his
// stumble's coins land never comes from the cosmetic generator, which the run's replay can't draw the same.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom, seedRandom } from './random.ts';

const drops = vi.hoisted(() => [] as { options: Record<string, unknown>; levels: number }[]);
const laid = vi.hoisted(() => [] as { item: Record<string, unknown>; x: number; y: number; source?: string }[]);
const piles = vi.hoisted(() => [] as { kind: string; value: number; x: number; y: number }[]);
// The browser's own generator, set to a value by a test (HOR-7499); else as ever.
const cosmetic = vi.hoisted(() => ({ value: null as number | null }));
vi.mock('../src/game/cosmeticRandom.ts', () => ({ cosmeticRandom: () => cosmetic.value ?? Math.random() }));
// His portal's sprites stood in for: a chase needs one, nothing here draws it.
vi.mock('../src/game/portal.ts', () => ({ Portal: class { remove() {} } }));
vi.mock('../src/game/pickups.ts', () => ({
  // Each roll an item of its own price level (40, 41...), as items.ts rollItem's.
  dropItem: (_world: unknown, _x: number, _y: number, options: Record<string, unknown> = {}, levels = 0) => ({ level: 39 + drops.push({ options, levels }) }),
  dropLoot: () => {},
  dropPotion: () => {},
  MAX_ITEM_LEVEL: 99,
  spawnGem: () => {},
  spawnPickup: (_world: unknown, kind: string, x: number, y: number, value: number) => void piles.push({ kind, value, x, y }),
  drink: () => {},
  landItems: () => {},
  layItem: (_world: unknown, item: Record<string, unknown>, x: number, y: number, _dropped = false, source?: string) => void laid.push({ item, x, y, source }),
  updatePickups: () => 0,
}));

const { damageEnemy, DROPS } = await import('../src/game/combat.ts');
const thief = await import('../src/game/thief.ts');
const { bossEssences, stackCount, STACK_MOST, TERROR_ESSENCE, thiefEssences } = await import('../src/game/items.ts');
type Item = import('../src/game/items.ts').Item;
const {
  courseAt,
  edgeArrow,
  payThief,
  rollThief,
  THIEF_BIG_HIT,
  THIEF_HIT_CAP,
  THIEF_ITEMS,
  THIEF_MAGIC_FIND,
  THIEF_PACE,
  THIEF_TRIP,
  THIEF_WEAVE,
  THIEF_WINDOW,
  thiefChance,
  thiefCourse,
  thiefDue,
  thiefGold,
  thiefHit,
  thiefLife,
  thiefPace,
  thiefTick,
  weaveFactor,
} = thief;

const world = (act = 2) =>
  ({
    difficulty: 'normal',
    element: null,
    time: 2 * 60 * act + 200,
    act,
    actStart: 2 * 60 * act,
    kills: 0,
    remains: [],
    corpses: [],
    pickups: [],
    events: [],
    player: { level: 20, life: 100, maxLife: 100 },
    art: { anims: {} },
  }) as unknown as World;

const monster = (rank: Enemy['rank'], extra: Partial<Enemy> = {}) =>
  ({
    kind: 'fallen1',
    type: { level: 1, immune: [], name: 'Fallen', art: 'skeleton' },
    rank,
    name: null,
    mods: [],
    x: 0,
    y: 0,
    life: 1000,
    maxLife: 1000,
    resist: 1,
    xp: 10,
    leader: null,
    anims: null,
    hitFlash: 0,
    chilledFor: 0,
    dead: false,
    sprite: { destroy: () => {} },
    ...extra,
  }) as unknown as Enemy;

beforeEach(() => {
  drops.length = 0;
  laid.length = 0;
  piles.length = 0;
  cosmetic.value = null;
});

describe("the run's roll", () => {
  test('2% after a run with one, 1.4% more for each run without, certain at last', () => {
    expect(thiefChance(0)).toBeCloseTo(0.02);
    expect(thiefChance(10)).toBeCloseTo(0.16);
    expect(thiefChance(1000)).toBe(1);
    // The runs between thieves, on average: about ten, and few wait past twenty.
    let alive = 1;
    let mean = 0;
    for (let n = 0; n < 200; n++) {
      mean += alive;
      alive *= 1 - thiefChance(n);
      if (n === 19) expect(alive).toBeLessThan(0.04);
    }
    expect(mean).toBeGreaterThan(9);
    expect(mean).toBeLessThan(11);
  });

  test('played out: about one run in ten, in any of the acts it plays, at a second of the window', () => {
    seedRandom(2552);
    let dry = 0;
    let thieves = 0;
    const acts = [0, 0, 0, 0, 0];
    const runs = 20_000;
    for (let i = 0; i < runs; i++) {
      const rolled = rollThief(dry, [0, 1, 2, 3, 4]);
      dry = rolled.dry;
      if (!rolled.roll) continue;
      thieves++;
      // One resets the count.
      expect(dry).toBe(0);
      acts[rolled.roll.act]++;
      expect(rolled.roll.at).toBeGreaterThanOrEqual(THIEF_WINDOW[0]);
      expect(rolled.roll.at).toBeLessThanOrEqual(THIEF_WINDOW[1]);
      // His chase is over before the act boss comes at 6:00.
      expect(rolled.roll.at + thief.THIEF_TIME).toBeLessThan(360);
    }
    expect(runs / thieves).toBeGreaterThan(9);
    expect(runs / thieves).toBeLessThan(11);
    for (const n of acts) expect(n / thieves).toBeCloseTo(0.2, 1);
  });

  test("a Terror tier's in its act; the Moo Moo Farm has none and leaves the count as it was", () => {
    seedRandom(7);
    for (let i = 0; i < 200; i++) {
      const rolled = rollThief(70, [3]);
      expect(rolled.roll?.act).toBe(3);
    }
    expect(rollThief(12, [])).toEqual({ roll: null, dry: 12 });
    expect(rollThief(12, [0], () => 0.99)).toEqual({ roll: null, dry: 13 });
  });

  test('due in his act from his second, once, never on the farm', () => {
    const roll = { act: 2, at: 100 };
    const at = (act: number, into: number, farm = false) => ({ act, time: 1000 + into, actStart: 1000, ...(farm && { farm }) });
    expect(thiefDue(roll, at(2, 99))).toBe(false);
    expect(thiefDue(roll, at(2, 100))).toBe(true);
    expect(thiefDue(roll, at(1, 200))).toBe(false);
    expect(thiefDue(roll, at(2, 200, true))).toBe(false);
    expect(thiefDue({ ...roll, met: true }, at(2, 200))).toBe(false);
    expect(thiefDue(undefined, at(2, 200))).toBe(false);
  });
});

describe('no hit takes more than THIEF_HIT_CAP of his life', () => {
  test('a nuke takes 8%, a small hit all of itself, and a big one makes him stumble', () => {
    const e = monster('champion', { thief: true, life: 1000, maxLife: 1000 });
    expect(thiefHit(e, 1e9)).toBe(80);
    expect(thiefHit(e, 30)).toBe(30);
    expect(THIEF_BIG_HIT).toBeLessThan(THIEF_HIT_CAP);
    const w = world();
    damageEnemy(w, e, 1e9);
    expect(e.life).toBe(1000 - 80);
    // At least 13 such hits to fell him.
    let hits = 1;
    while (!e.dead) {
      damageEnemy(w, e, 1e9);
      hits++;
    }
    expect(hits).toBe(Math.ceil(1 / THIEF_HIT_CAP));
    // Any other monster takes the hit whole.
    const other = monster('champion', { life: 1000, maxLife: 1000 });
    damageEnemy(w, other, 500);
    expect(other.life).toBe(500);
  });

  test('poison and bleeding: at most that share a second', () => {
    const e = monster('champion', { thief: true, maxLife: 1000 });
    expect(thiefTick(e, 500, 1 / 60)).toBeCloseTo(80 / 60);
    expect(thiefTick(e, 0.5, 1 / 60)).toBe(0.5);
  });

  test('his life: THIEF_LIFE of the field ordinary monsters, or of his kind as a champion on an empty field', () => {
    expect(thiefLife([100, 300], 9999)).toBe(200 * thief.THIEF_LIFE);
    expect(thiefLife([], 800)).toBe(100 * thief.THIEF_LIFE);
  });
});

describe('caught, he pays on the spot', () => {
  test('a gold burst by act, his item rolls at a champion draw with his Magic Find, and no chest', () => {
    const w = world(2);
    const e = monster('champion', { thief: true, life: 100, maxLife: 100 });
    for (let i = 0; i < 20 && !e.dead; i++) damageEnemy(w, e, 1000);
    expect(e.dead).toBe(true);
    expect(piles.some((p) => p.kind === 'chest')).toBe(false);
    const gold = piles.filter((p) => p.kind === 'gold').reduce((n, p) => n + p.value, 0);
    expect(gold).toBeCloseTo(thiefGold(2), -1);
    // Several times a champion chest's 25-50, more each act.
    expect(thiefGold(0)).toBeGreaterThanOrEqual(150);
    expect(thiefGold(4)).toBeGreaterThan(thiefGold(0) * 2);
    expect(drops).toHaveLength(THIEF_ITEMS);
    for (const d of drops) {
      expect(d.options).toEqual({ ...DROPS.champion, source: 'thief', magicFind: THIEF_MAGIC_FIND });
      // A champion's levels above the area (experience.ts eliteLevels).
      expect(d.levels).toBe(2);
    }
  });

  test('and his Burning Essences of Terror, one stack: a tier boss own count where he is caught, one outside the tiers (HOR-8313)', () => {
    // A Normal run's thief, caught: one, at his first item's price level, logged with the essences.
    const w = world(2);
    const e = monster('champion', { thief: true, life: 100, maxLife: 100 });
    for (let i = 0; i < 20 && !e.dead; i++) damageEnemy(w, e, 1000);
    expect(laid).toHaveLength(1);
    expect(laid[0].item).toMatchObject({ base: TERROR_ESSENCE, type: 'essence', rarity: 'normal' });
    expect(stackCount(laid[0].item as unknown as Item)).toBe(1);
    expect(laid[0].source).toBe('essence');
    // His items are rolled first, as before: the essence draws nothing of the run's generator.
    expect(drops).toHaveLength(THIEF_ITEMS);
    // In The Siege by the tier he's caught at, as a tier's boss always drops there (items.ts bossEssences).
    for (const [tier, count] of [
      [1, 1],
      [49, 1],
      [50, 2],
      [300, 7],
      [1000, 21],
    ] as const) {
      laid.length = 0;
      const siege = { ...world(2), terror: { tier }, siege: {} } as unknown as World;
      payThief(siege, monster('champion', { thief: true }), DROPS.champion, 2);
      expect(laid.map((l) => stackCount(l.item as unknown as Item)), `tier ${tier}`).toEqual([count]);
      expect(thiefEssences(tier)).toBe(bossEssences(tier));
    }
    // One stack, at most what a stack holds, however deep.
    expect(thiefEssences(100_000)).toBe(STACK_MOST);
    expect(thiefEssences(null)).toBe(1);
  });

  test("the loot model's own drops stay as they were: a champion's has no Magic Find of his, and is logged as a champion's", () => {
    expect(DROPS.champion).not.toHaveProperty('magicFind');
    expect(DROPS.champion.source).toBe('champion');
    const w = world();
    drawFrom(Math.random).mockReturnValue(0);
    for (let i = 0; i < 20; i++) damageEnemy(w, monster('champion', { life: 1, maxLife: 1 }), 10);
    vi.restoreAllMocks();
    expect(drops.length).toBeGreaterThan(0);
    for (const d of drops) expect(d.options.source).not.toBe('thief');
    for (const d of drops) expect(d.options).not.toHaveProperty('magicFind');
  });
});

describe('his chase', () => {
  const view = { halfW: 400, halfH: 300 };

  test('from the screen edge, past the hero, to a portal his weave takes THIEF_TRIP to reach', () => {
    for (const angle of [0, 0.7, Math.PI / 2, 2.5, Math.PI, 4.2]) {
      const c = thiefCourse({ x: 1000, y: 500 }, view, angle);
      // On the screen, just inside its edge.
      expect(Math.abs(c.from.x - 1000)).toBeLessThanOrEqual(400);
      expect(Math.abs(c.from.y - 500)).toBeLessThanOrEqual(300);
      expect(Math.max(Math.abs(c.from.x - 1000) / 400, Math.abs(c.from.y - 500) / 300)).toBeGreaterThan(0.9);
      // Far across the field, on the hero's other side.
      expect((c.to.x - 1000) * (c.from.x - 1000) + (c.to.y - 500) * (c.from.y - 500)).toBeLessThan(0);
      expect(Math.hypot(c.to.x - 1000, c.to.y - 500)).toBeGreaterThan(800);
      // The weave's whole length is THIEF_TRIP at his pace, and it ends on the line.
      expect(c.length * weaveFactor(c.amplitude, c.period)).toBeCloseTo(THIEF_PACE * THIEF_TRIP, -1);
      const start = courseAt(c, 0);
      const end = courseAt(c, c.length);
      expect(start.x).toBeCloseTo(c.from.x);
      expect(end.x).toBeCloseTo(c.to.x, 3);
      expect(end.y).toBeCloseTo(c.to.y, 3);
      for (let s = 0; s < c.length; s += 37) {
        const at = courseAt(c, s);
        const side = (at.x - c.from.x) * c.across.x + (at.y - c.from.y) * c.across.y;
        expect(Math.abs(side)).toBeLessThanOrEqual(THIEF_WEAVE.amplitude + 1e-6);
      }
    }
  });

  test('a little faster than the hero; slows and chills at half strength', () => {
    expect(THIEF_PACE / 150).toBeCloseTo(1.1);
    // A chill at D2's ColdEffect -50, Normal's: half its pace (chill.ts chillPace, HOR-4942).
    const e = (speed: number, chilledFor = 0) => ({ speed, chilledFor, type: {} as Enemy['type'] });
    expect(thiefPace(e(100), 100)).toBe(THIEF_PACE);
    // A 50% slow takes a quarter off, a chill's 50% a quarter, both together 37.5%.
    expect(thiefPace(e(50), 100)).toBeCloseTo(THIEF_PACE * 0.75);
    expect(thiefPace(e(100, 1), 100)).toBeCloseTo(THIEF_PACE * 0.75);
    expect(thiefPace(e(50, 1), 100)).toBeCloseTo(THIEF_PACE * 0.625);
  });

  test("his stumbles' coins land by the run alone, never the cosmetic generator: the same in its replay (HOR-7499)", () => {
    // Every big hit a stumble, its spill where he stood: what the browser's generator gives must not move it.
    const spills = (value: number) => {
      cosmetic.value = value;
      piles.length = 0;
      const w = world(4);
      const e = monster('champion', { thief: true, life: 1e6, maxLife: 1e6, x: 300, y: -200, speed: 100 });
      new thief.ThiefChase(w, e, thiefCourse({ x: 0, y: 0 }, view, 1));
      for (let i = 0; i < 10; i++) {
        damageEnemy(w, e, 1e9);
        (w as { time: number }).time += thief.THIEF_STUMBLE.rest;
      }
      return piles.filter((p) => p.kind === 'gold');
    };
    const low = spills(0);
    const high = spills(0.99);
    expect(low).toHaveLength(thief.THIEF_SPILL.most);
    expect(high).toEqual(low);
    // Each a little to his side, within the old toss's 10 units, and no two on one spot.
    for (const p of low) {
      expect(Math.abs(p.x - 300)).toBeLessThanOrEqual(10);
      expect(p.y).toBe(-200 + 8);
    }
    expect(new Set(low.map((p) => p.x)).size).toBe(low.length);
  });

  test("an arrow at the screen's edge while he's off it, none while he's on it", () => {
    const frame = { x: 400, y: 300, scale: 1, width: 800, height: 600 };
    expect(edgeArrow(frame, { x: 100, y: 50 })).toBeNull();
    const right = edgeArrow(frame, { x: 2000, y: 0 })!;
    expect(right.x).toBeCloseTo(800 - 28);
    expect(right.y).toBeCloseTo(300);
    expect(right.angle).toBeCloseTo(0);
    const up = edgeArrow(frame, { x: 0, y: -2000 })!;
    expect(up.y).toBeGreaterThanOrEqual(48);
    expect(up.y).toBeLessThan(80);
  });
});
