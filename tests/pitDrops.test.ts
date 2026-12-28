// HOR-8179: a Terror tier as the Pit, a pure push (docs/design/2026-11-17-pit-and-endless.md, the owner's decisions of
// 17 Nov). Its monsters drop nothing but potions and the Pandemonium keys: no item, gold pile, Codex or chest of level-ups
// (an elite's chest evolves a ready skill, else potions: the owner, 18 Nov); its act boss pays it all as he falls: his quest drop, his ordinary drop and one more
// every PICK_TIERS tiers, his essences as before, and the clear's gold in one pile. pickups.ts is stood in for here, as
// eliteDrops.test.ts does, so what combat.ts asks of it is what's checked.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { bossPicks, PICK_TIERS } from '../src/game/items.ts';
import { clearGoldPaid, CLEAR_GOLD, PAID, PILES_AFFIXES, PIT_GOLD_SHARE, pitGold, pitPile } from '../src/leaderboard/find.ts';
import { PIT, pitTier } from '../src/game/pit.ts';
import { DIFFICULTY } from '../src/game/difficulty.ts';
import { PAY_PAST_RAMP, tierPay } from '../src/game/terrorAffixes.ts';
import { TERROR_PRICE_TOP } from '../src/game/items.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';
import { evolutionState, newBuild, openPitChest, type Build } from '../src/game/upgrades.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { SKILLS } from '../src/game/skills.ts';

const drops = vi.hoisted(() => [] as { source: unknown }[]);
const pickups = vi.hoisted(() => [] as { kind: string; value: number }[]);
const laid = vi.hoisted(() => [] as { base: string }[]);
const calls = vi.hoisted(() => ({ potions: 0, chests: 0, essences: 0, loot: 0 }));
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: (_world: unknown, _x: number, _y: number, options: Record<string, unknown> = {}) => {
    drops.push({ source: options.source });
    return { level: 1 };
  },
  dropEssence: () => false,
  dropTerrorEssences: () => void calls.essences++,
  dropLoot: () => void calls.loot++,
  dropContainerLoot: () => void calls.loot++,
  dropPotion: () => void calls.potions++,
  pitChest: () => void calls.chests++,
  MAX_ITEM_LEVEL: 99,
  spawnGem: () => {},
  spawnPickup: (_world: unknown, kind: string, _x: number, _y: number, value: number) => void pickups.push({ kind, value }),
  drink: () => {},
  landItems: () => {},
  layItem: (_world: unknown, item: { base: string }) => void laid.push(item),
  updatePickups: () => 0,
}));

const { damageEnemy } = await import('../src/game/combat.ts');

const world = (terror: World['terror'] | null) =>
  ({
    difficulty: 'hell',
    element: null,
    time: 600,
    act: 0,
    actStart: 300,
    kills: 0,
    remains: [],
    corpses: [],
    pickups: [],
    events: [],
    player: { level: 90, life: 100, maxLife: 100, goldGain: 2 },
    art: { anims: {} },
    ...(terror && { terror }),
  }) as unknown as World;
const tier = (n: number, more: Partial<NonNullable<World['terror']>> = {}) => world({ tier: n, level: 85 + n, affixes: [], ...more });

const monster = (rank: Enemy['rank'], extra: Partial<Enemy> = {}) =>
  ({ kind: 'fallen1', type: { level: 1, immune: [], name: 'Fallen', art: 'skeleton' }, rank, name: null, mods: [], x: 0, y: 0, life: 1, maxLife: 1, resist: 1, xp: 10, leader: null, anims: null, dead: false, sprite: { destroy: () => {} }, ...extra }) as unknown as Enemy;

// The Pit's rules stay proven with its switch on (HOR-8852: off in the game since 30 Nov); the switch off, below.
beforeEach(() => {
  PIT.on = true;
  drops.length = 0;
  pickups.length = 0;
  laid.length = 0;
  Object.assign(calls, { potions: 0, chests: 0, essences: 0, loot: 0 });
});
afterEach(() => {
  PIT.on = false;
  vi.restoreAllMocks();
});

describe("the Pit's switch off (HOR-8852, the owner, 30 Nov: Terror drops loot as it used to)", () => {
  test('no tier plays as the Pit', () => {
    PIT.on = false;
    expect(pitTier(tier(1))).toBe(false);
    expect(pitTier(tier(300, { replay: true }))).toBe(false);
  });

  test("a tier's horde drops gold, a champion its item and chest of level-ups, a super unique its item, every roll met", () => {
    PIT.on = false;
    drawFrom(Math.random).mockReturnValue(0);
    const w = tier(50);
    damageEnemy(w, monster('normal'), Infinity);
    damageEnemy(w, monster('champion'), Infinity);
    damageEnemy(w, monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(drops.map((d) => d.source)).toContain('champion');
    expect(pickups.some((p) => p.kind === 'gold')).toBe(true);
    expect(pickups.some((p) => p.kind === 'chest')).toBe(true);
    expect(calls.chests).toBe(0);
  });

  test("a tier's act boss drops as before the Pit: two items, 200 gold, his chest and his essences", () => {
    PIT.on = false;
    drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(tier(500), monster('actBoss', { name: 'Andariel' }), Infinity);
    expect(drops.map((d) => d.source)).toEqual(['actBossQuest', 'actBoss']);
    expect(pickups).toEqual([{ kind: 'chest', value: 1 }, { kind: 'gold', value: 200 }]);
    expect(calls.essences).toBe(1);
  });
});

describe('which runs are the Pit (pit.ts pitTier)', () => {
  test("a tier's run and its replay; never the Cow tier, a Pandemonium level, Uber Tristram, the training ground or a run outside Terror", () => {
    expect(pitTier(tier(1))).toBe(true);
    expect(pitTier(tier(300, { replay: true }))).toBe(true);
    expect(pitTier(tier(30, { cow: true }))).toBe(false);
    expect(pitTier(tier(30, { uber: 'matron' }))).toBe(false);
    expect(pitTier(tier(30, { finale: true }))).toBe(false);
    expect(pitTier({ ...tier(30), training: {} } as unknown as World)).toBe(false);
    expect(pitTier(world(null))).toBe(false);
  });

  test("never The Siege's run (HOR-8155) or Tools of the Trade's (HOR-8111), whose worlds carry a tier too", () => {
    expect(pitTier({ ...tier(30), siege: { infernal: false, began: 0, jumps: 0, acts: 0, deepest: 30 } } as unknown as World)).toBe(false);
    expect(pitTier({ ...tier(100), craft: {} } as unknown as World)).toBe(false);
  });
});

describe("The Siege's monsters drop all run (HOR-8155): the Pit's rule leaves world.siege alone", () => {
  const siege = (n: number, infernal = false) => ({ ...tier(n), siege: { infernal, began: 0, jumps: 0, acts: 0, deepest: n } }) as unknown as World;

  test("the horde's gold, a champion's item and chest of level-ups, a super unique's item, every roll met", () => {
    drawFrom(Math.random).mockReturnValue(0);
    const w = siege(50);
    damageEnemy(w, monster('champion'), Infinity);
    damageEnemy(w, monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(drops.map((d) => d.source)).toContain('champion');
    expect(pickups.some((p) => p.kind === 'gold')).toBe(true);
    expect(pickups.some((p) => p.kind === 'chest')).toBe(true);
    expect(calls.chests).toBe(0);
  });

  test("its act boss drops as an act boss outside the Pit: two items, 200 gold, his chest", () => {
    drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(siege(500), monster('actBoss', { name: 'Andariel' }), Infinity);
    expect(drops.map((d) => d.source)).toEqual(['actBossQuest', 'actBoss']);
    expect(pickups).toEqual([{ kind: 'chest', value: 1 }, { kind: 'gold', value: 200 }]);
  });
});

describe("a Pit tier's monsters drop nothing but potions and keys", () => {
  test('the horde, a champion and a super unique: potions on their roll, no item or gold pile, every roll met', () => {
    drawFrom(Math.random).mockReturnValue(0);
    const w = tier(50);
    damageEnemy(w, monster('normal'), Infinity);
    damageEnemy(w, monster('champion'), Infinity);
    damageEnemy(w, monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(drops).toEqual([]);
    expect(pickups.filter((p) => p.kind !== 'chest')).toEqual([]);
    expect(calls.potions).toBe(3);
  });

  // The owner, 18 Nov: a Pit elite chest still evolves a ready skill, potions otherwise (Game.ts openNextChest,
  // upgrades.ts openPitChest, below): the chest comes, a field chest's (value 0), never its potions on the spot.
  test("a champion pack's last and a super unique leave their chest, a field chest's, opened as the Pit's", () => {
    drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(tier(50), monster('boss', { name: 'Bishibosh' }), Infinity);
    expect(calls.chests).toBe(0);
    expect(pickups.filter((p) => p.kind === 'chest')).toEqual([{ kind: 'chest', value: 0 }]);
  });

  test("Nihlathak's key still drops on its roll", () => {
    drawFrom(Math.random).mockReturnValue(0);
    damageEnemy(tier(9999), monster('boss', { name: 'Nihlathak', key: 'pk3' }), Infinity);
    expect(laid.map((i) => i.base)).toEqual(['pk3']);
    expect(drops).toEqual([]);
  });

  test("the Cow tier's herd drops as before: a farm", () => {
    drawFrom(Math.random).mockReturnValue(0);
    damageEnemy(tier(50, { cow: true }), monster('champion'), Infinity);
    expect(drops.map((d) => d.source)).toEqual(['champion']);
  });
});

describe("the Pit's act boss pays it all as he falls", () => {
  test('his quest drop, his ordinary drop and one more every PICK_TIERS tiers, his essences, his chest and a quarter of the clear\'s gold piles in one pile', () => {
    // The endgame economy (decided 17 Nov): 2 picks, plus 1 every 100 tiers (T300: 5, T1000: 12).
    expect([1, 99, 100, 300, 500, 1000].map(bossPicks)).toEqual([2, 2, 3, 5, 7, 12]);
    for (const n of [1, 50, 150, 300, 500]) {
      drops.length = 0;
      pickups.length = 0;
      calls.essences = 0;
      drawFrom(Math.random).mockReturnValue(0.99);
      damageEnemy(tier(n), monster('actBoss', { name: 'Andariel' }), Infinity);
      expect(drops.map((d) => d.source), `tier ${n}`).toEqual(['actBossQuest', ...Array(bossPicks(n) - 1).fill('actBoss')]);
      // In a tier of no affix, before her Gold Find and over Hell's gold, which spawnPickup puts back on every pile (the
      // clear's gold was measured as picked up).
      expect(pickups, `tier ${n}`).toEqual([
        { kind: 'chest', value: 1 },
        { kind: 'gold', value: pitPile(n, tierPay(n, []).drops) / DIFFICULTY.hell.gold },
      ]);
      expect(calls.essences, `tier ${n}`).toBe(1);
    }
    expect(PICK_TIERS).toBe(100);
  });

  test('outside the Pit an act boss drops as before: two items and 200 gold', () => {
    drawFrom(Math.random).mockReturnValue(0.99);
    damageEnemy(world(null), monster('actBoss', { name: 'Diablo' }), Infinity);
    expect(drops.map((d) => d.source)).toEqual(['actBossQuest', 'actBoss']);
    expect(pickups).toContainEqual({ kind: 'gold', value: 200 });
  });
});

describe("the clear's gold (find.ts pitGold)", () => {
  test("is a quarter of the piles a clear paid, before her Gold Find and the tier's gold (the owner: \"Yes, a quarter\")", () => {
    // The game's own numbers, which CLEAR_GOLD's allowance keeps higher (find.ts PAID).
    expect(PAID.pastRamp).toBe(PAY_PAST_RAMP.gold);
    expect(PAID.priceTop).toBe(TERROR_PRICE_TOP);
    expect(PIT_GOLD_SHARE).toBe(0.25);
    for (const n of [1, 50, 150, 300, 500]) {
      const paid = clearGoldPaid(n);
      expect(paid.tierGold, `tier ${n}`).toBeCloseTo(tierPay(n, []).gold, 10);
      // Picked up at goldGain 2 (CLEAR_GOLD's) and the tier's gold: a quarter of the clear's piles, none of its sales.
      expect(pitGold(n) * (CLEAR_GOLD.goldGain + paid.tierGold), `tier ${n}`).toBeCloseTo(paid.piles / 4, -2);
      expect(pitGold(n) * (CLEAR_GOLD.goldGain + paid.tierGold), `tier ${n}`).toBeLessThan((paid.piles + paid.sales) / 4);
    }
  });

  test('her Gold Find counts on it as on any pile; a tier with fewer affixes has fewer piles', () => {
    expect(PILES_AFFIXES).toBeCloseTo(tierPay(12, ['a', 'b', 'c']).drops, 10);
    for (const n of [50, 300]) {
      const paid = clearGoldPaid(n);
      const piles = paid.piles / (CLEAR_GOLD.goldGain + paid.tierGold);
      expect(pitPile(n)).toBeCloseTo(piles / 4, 0);
      // As D2's NoDrop at /players 1 makes them.
      expect(pitPile(n, tierPay(n, []).drops)).toBeCloseTo((piles / 4) * (tierPay(n, []).drops / PILES_AFFIXES), 0);
    }
  });
});

describe("a Pit elite's chest as it's opened (HOR-8179; the owner, 18 Nov)", () => {
  /** A Sorceress's build at level 30 holding `skills` and `passives` at these levels. */
  const build = (skills: Record<string, number>, passives: Record<string, number> = {}) =>
    ({ ...newBuild(kitFor('sorceress')!), level: 30, skills: Object.entries(skills).map(([id, level]) => ({ id, level, cooldown: 0 })), passives }) as Build;

  test('evolves a skill that is ready, with no gold, level-up or item', () => {
    const id = Object.keys(SKILLS).find((k) => SKILLS[k as SkillId].evolution && k in kitFor('sorceress')!.skills) as SkillId;
    const evolution = SKILLS[id].evolution!;
    const ready = build({ [id]: SKILLS[id].maxLevel }, { [evolution.passive]: 1 });
    ready.level = 99;
    expect(evolutionState(ready, id)?.ready).toBe(true);
    const lines = openPitChest(ready);
    expect(lines).toEqual([{ text: `${SKILLS[id].name} evolved into ${SKILLS[evolution.into].name}!`, rarity: 'unique' }]);
    expect(ready.skills[0]).toMatchObject({ id: evolution.into, level: 1 });
  });

  test('gives nothing of its own with none ready: its potions are laid where she opened it (pickups.ts pitChest)', () => {
    const none = build({});
    expect(openPitChest(none)).toBeNull();
    expect(none.skills).toEqual([]);
  });
});
