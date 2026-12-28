// HOR-262: elites' drops at D2's monster levels. D2 puts a champion 2 levels above the monster it is and a unique (a
// super unique too) and its minions 3, on every difficulty (hard-coded in the game, in no .txt file; the Arreat
// Summit's monster bonuses), and a drop's item level and treasure class upgrade are the monster's level. Act bosses keep
// their own (monstats.txt Level, Level(N), Level(H)). pickups.ts is stood in for here, so what combat.ts asks of it is
// what's checked; the levels' sum and cap are tests/farmDrops.test.ts's, the roll itself items.ts's.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cowKingTreasure, FARM_LEVEL } from '../src/game/acts/cows.ts';
import { ELITE_LEVELS, eliteLevels, monsterLevel } from '../src/game/experience.ts';
import { baseCap, baseList, rollItem } from '../src/game/items.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom, seedRandom } from './random.ts';

const drops = vi.hoisted(() => [] as { options: Record<string, unknown>; levels: number }[]);
// Everything that imports pickups.ts gets these (combat.ts, shrines.ts, the classes); only the drops are looked at.
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: (_world: unknown, _x: number, _y: number, options: Record<string, unknown> = {}, levels = 0) => {
    drops.push({ options, levels });
    return { level: 1 };
  },
  // A Terror tier's boss's Larzuk's Essence (HOR-4663) is its own roll, no item drop's.
  dropEssence: () => false,
  // And Charsi's Burning Essence of Terror (HOR-6256), its own roll too.
  dropTerrorEssences: () => 0,
  dropLoot: () => {},
  dropPotion: () => {},
  MAX_ITEM_LEVEL: 99,
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { damageEnemy, DROPS, ELITE_ITEM_SHARE, TERROR_ELITE_SHARE } = await import('../src/game/combat.ts');
const { tierPay } = await import('../src/game/terrorAffixes.ts');

const world = (difficulty: World['difficulty'] = 'nightmare') =>
  ({
    difficulty,
    element: null,
    time: 19 * 60,
    act: 3,
    actStart: 18 * 60,
    kills: 0,
    remains: [],
    corpses: [],
    pickups: [],
    events: [],
    player: { level: 30, life: 100, maxLife: 100 },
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
    life: 1,
    maxLife: 1,
    resist: 1,
    xp: 10,
    leader: null,
    anims: null,
    dead: false,
    sprite: { destroy: () => {} },
    ...extra,
  }) as unknown as Enemy;

beforeEach(() => {
  drops.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("D2's elite levels (experience.ts)", () => {
  test('a champion 2, a unique and its minions 3, the rest and act bosses none', () => {
    expect(ELITE_LEVELS).toEqual({ champion: 2, unique: 3 });
    const boss = monster('boss');
    expect([monster('normal'), monster('champion'), boss, monster('normal', { leader: boss }), monster('actBoss')].map(eliteLevels)).toEqual([0, 2, 3, 3, 0]);
    // A monster raised or laid by a champion is no minion.
    expect(eliteLevels(monster('normal', { leader: monster('champion') }))).toBe(0);
  });

  test("experience's monster level adds the same", () => {
    const w = world('normal');
    expect(monsterLevel(w, monster('champion')) - monsterLevel(w, monster('normal'))).toBe(2);
    expect(monsterLevel(w, monster('boss')) - monsterLevel(w, monster('normal'))).toBe(3);
  });

  test("the Cow King's own item level is the farm's + a unique's 3", () => {
    for (const d of ['normal', 'nightmare', 'hell'] as const) expect(cowKingTreasure(d).drop.itemLevel).toBe(FARM_LEVEL[d] + ELITE_LEVELS.unique);
  });
});

describe('what each kill drops at (combat.ts kill)', () => {
  test("a champion's item 2 levels above the area's", () => {
    drawFrom(Math.random).mockReturnValue(0.1);
    damageEnemy(world(), monster('champion'), Infinity);
    expect(drops).toEqual([{ options: DROPS.champion, levels: 2 }]);
  });

  test("a super unique's 3 above", () => {
    drawFrom(Math.random).mockReturnValue(0.1);
    damageEnemy(world(), monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(drops).toEqual([{ options: DROPS.superUnique, levels: 3 }]);
  });

  test("a unique's minion's 3 above, the rest of the horde's at the area's", () => {
    drawFrom(Math.random).mockReturnValue(0);
    damageEnemy(world(), monster('normal', { leader: monster('boss') }), Infinity);
    expect(drops).toEqual([{ options: DROPS.horde, levels: 3 }]);
    drops.length = 0;
    // A new run: the horde's gap (NORMAL_ITEM_GAP) is per world.
    damageEnemy(world(), monster('normal'), Infinity);
    expect(drops).toEqual([{ options: DROPS.horde, levels: 0 }]);
  });

  test('the Cow King by his own treasure, at his own level', () => {
    drawFrom(Math.random).mockReturnValue(0.9);
    damageEnemy(world('hell'), monster('boss', { name: 'The Cow King', treasure: cowKingTreasure('hell') }), Infinity);
    expect(drops).toEqual([{ options: cowKingTreasure('hell').drop, levels: 3 }]);
    // His itemLevel wins over the levels in dropItem (tests/farmDrops.test.ts): 81 + 3, not 81 + 3 + 3.
    expect(drops[0].options.itemLevel).toBe(84);
  });

  test("an act boss's two at its own item and treasure class levels, with no levels added", () => {
    drawFrom(Math.random).mockReturnValue(0.9);
    damageEnemy(world('hell'), monster('actBoss', { name: 'Diablo' }), Infinity);
    expect(drops.map((d) => [d.options.itemLevel, d.options.treasureLevel, d.levels])).toEqual([
      [94, 83, 0],
      [94, 83, 0],
    ]);
  });

  test('one risen to meet the hero (HOR-456) drops at the level it stood at, at most 99', () => {
    drawFrom(Math.random).mockReturnValue(0.9);
    // Normal's Diablo, 40, risen 8 to Normal's cap.
    damageEnemy(world('normal'), monster('actBoss', { name: 'Diablo', lift: 8 }), Infinity);
    expect(drops.map((d) => d.options.itemLevel)).toEqual([48, 48]);
    drops.length = 0;
    damageEnemy(world('hell'), monster('actBoss', { name: 'Diablo', lift: 10 }), Infinity);
    expect(drops.map((d) => d.options.itemLevel)).toEqual([99, 99]);
    drops.length = 0;
    drawFrom(Math.random).mockReturnValue(0.1);
    damageEnemy(world(), monster('boss', { name: 'Bishibosh', lift: 7 }), Infinity);
    expect(drops).toEqual([{ options: DROPS.superUnique, levels: 3 + 7 }]);
  });
});

describe("the treasure class upgrade at the elite's level (items.ts rollItem)", () => {
  test("a champion's drop on Nightmare's Blood Moor (36 + 2) reaches bases the horde's (36) can't", () => {
    const qlvl = new Map(baseList().map((b) => [b.name, b.qlvl]));
    // Act 1 (N) Equip A (level 38) picks up to weap42 / armo42; the level below's Act 5 Equip C (36), weap39.
    expect([baseCap(36), baseCap(38)]).toEqual([39, 42]);
    let above = 0;
    for (let i = 0; i < 3000; i++) {
      seedRandom(i + 1);
      const item = rollItem(0, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 36 + ELITE_LEVELS.champion, cls: 'barbarian' });
      if (item.rarity === 'unique') continue;
      const q = qlvl.get(item.base)!;
      expect(q).toBeLessThanOrEqual(42);
      if (q > 39) above++;
    }
    expect(above).toBeGreaterThan(0);
  });
});

// HOR-993: an elite's item keeps ELITE_ITEM_SHARE of D2's chance (the field brings more packs a minute than a D2 area),
// a Terror tier's TERROR_ELITE_SHARE of Hell's, +2% a tier (HOR-5245), and it's magic or better (its treasure class's Magic 1024). How many
// elites come past a normal pace is the field's (elitePacks.ts paceShare).
describe("an elite's drop (HOR-993)", () => {
  // The Cow tier: the one Terror run whose monsters still drop (HOR-8179, pit.ts pitTier).
  const tier = (affixes: string[]) => ({ ...world('hell'), terror: { tier: 1, affixes, act: 1, cow: true } }) as unknown as World;
  const only = (source: string) => drops.filter((d) => d.options.source === source);

  test("a champion drops at a third of the difficulty's share, magic or better", () => {
    for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
      const chance = ELITE_ITEM_SHARE[difficulty] / 3;
      drops.length = 0;
      drawFrom(Math.random).mockReturnValue(chance - 0.001);
      damageEnemy(world(difficulty), monster('champion'), Infinity);
      expect(only('champion').map((d) => d.options.minRarity)).toEqual(['magic']);
      drops.length = 0;
      drawFrom(Math.random).mockReturnValue(chance + 0.001);
      damageEnemy(world(difficulty), monster('champion'), Infinity);
      expect(only('champion')).toHaveLength(0);
    }
  });

  test("a random unique at the share of a unique's half, a named one at all of it, both magic or better", () => {
    const roll = 0.5 * ELITE_ITEM_SHARE.hell + 0.01;
    drawFrom(Math.random).mockReturnValue(roll);
    damageEnemy(world('hell'), monster('boss', { name: 'Fanged Bat', randomUnique: true }), Infinity);
    expect(only('randomUnique')).toHaveLength(0);
    damageEnemy(world('hell'), monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(only('superUnique').map((d) => d.options.minRarity)).toEqual(['magic']);
  });

  test("the Cow tier's champions and named uniques at the tier's share, however many affixes", () => {
    for (const affixes of [['fire'], ['fire', 'strong', 'curse']]) {
      const chance = (ELITE_ITEM_SHARE.hell * TERROR_ELITE_SHARE * tierPay(1, []).items) / 3;
      drops.length = 0;
      drawFrom(Math.random).mockReturnValue(chance - 0.001);
      damageEnemy(tier(affixes), monster('champion'), Infinity);
      expect(only('champion')).toHaveLength(1);
      drops.length = 0;
      drawFrom(Math.random).mockReturnValue(chance + 0.001);
      damageEnemy(tier(affixes), monster('champion'), Infinity);
      expect(only('champion')).toHaveLength(0);
    }
    drops.length = 0;
    drawFrom(Math.random).mockReturnValue(0.5 * TERROR_ELITE_SHARE * tierPay(1, []).items + 0.001);
    damageEnemy(tier(['fire']), monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(only('superUnique')).toHaveLength(0);
  });

  test('a deeper Cow tier drops more: tier 50 at twice the share (HOR-5245)', () => {
    const deep = { ...world('hell'), terror: { tier: 50, affixes: ['fire'], act: 1, cow: true } } as unknown as World;
    const chance = (ELITE_ITEM_SHARE.hell * TERROR_ELITE_SHARE * 2) / 3;
    drops.length = 0;
    drawFrom(Math.random).mockReturnValue(chance - 0.001);
    damageEnemy(deep, monster('champion'), Infinity);
    expect(only('champion')).toHaveLength(1);
    drops.length = 0;
    drawFrom(Math.random).mockReturnValue(chance + 0.001);
    damageEnemy(deep, monster('champion'), Infinity);
    expect(only('champion')).toHaveLength(0);
  });

  test('the horde and the barrels drop magic or better, never white', () => {
    expect(DROPS.horde.minRarity).toBe('magic');
    expect([DROPS.champion.minRarity, DROPS.superUnique.minRarity]).toEqual(['magic', 'magic']);
  });
});
