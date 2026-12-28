// HOR-1241, HOR-1164: a unique's Enchanted bursts (Lightning's charged bolts when struck, Fire's death blast, Cold's
// death nova) were multiples of its might, which for a monster with no damage of its own carries its life's jump:
// Coldworm the Burrower's 187 on a continued Hell made each bolt 4 × 187, and a continued Hell Paladin died to a 790 one.
// D2 casts them as its own (D2MOO MonsterUnique.cpp): CastLightUniqueMissile and CastColdUniqueMissile fire missiles.txt's
// lightunique and coldunique at half the monster's level, CastCorpseExplode deals MonsterCEDamagePercent
// (difficultylevels.txt: 50, 35, 20) of its life at its level, 60-100% of it in 64ths, as physical and again as fire.
// The rows below are D2 1.14d's monstats for the Sand Maggot Queen and the Sand Maggot, by hand.
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import { LIFE_PER_HP, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { damageEnemy, ENCHANTED_BOLT_REST, enchantedBurst, enchantedChill, groundTick } from '../src/game/combat.ts';
import { spawnZone, updateZones } from '../src/game/effects.ts';
import { coldLength } from '../src/game/playerAfflictions.ts';
import { spawnEnemy } from '../src/game/enemies.ts';
import { hitShare } from '../src/game/difficulty.ts';
import { tierScale } from '../src/game/terror.ts';
import { tierBalance } from '../src/game/terrorBalance.ts';
import { fireMissile, updateHostileMissiles } from '../src/game/monsterMissiles.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

afterEach(() => {
  vi.restoreAllMocks();
  useDifficulty('normal');
  useMonsterData(null);
});

const maggot = (over: Partial<CatalogMonster>): CatalogMonster => ({
  name: 'Sand Maggot',
  base: 'sandmaggot1',
  type: 'sandmaggot',
  token: 'SM',
  weaponClass: 'HTH',
  level: [11, 46, 81],
  ai: 'SandMaggot',
  flags: ['melee'],
  hp: [17, 29],
  damage: { A1: [2, 5] },
  exp: 50,
  speed: [3, 3],
  group: [1, 1],
  size: 2,
  skills: [],
  missiles: {},
  minions: [],
  sprite: 'SM',
  nightmare: { hp: [500, 700], damage: { A1: [20, 40] }, exp: 2000 },
  hell: { hp: [3000, 4000], damage: { A1: [60, 120] }, exp: 20000 },
  ...over,
});

// monstats.txt: the Sand Maggot Queen (maggotqueen1, Coldworm the Burrower) has no A1MinD on any difficulty, so her
// life's Hell/Normal ratio stood in for her damage's (bestiary.ts damageGain): 187 on a continued Hell.
const data = () =>
  ({
    catalog: {
      acts: [],
      superUniques: {},
      sounds: {},
      monsters: {
        sandmaggot1: maggot({}),
        maggotqueen1: maggot({
          name: 'Sand Maggot Queen',
          base: 'maggotqueen1',
          ai: 'SandMaggotQueen',
          hp: [57, 93],
          damage: {},
          nightmare: { hp: [1907, 2340], damage: {}, exp: 9344 },
          hell: { hp: [12588, 15449], damage: {}, exp: 84654 },
        }),
        // HOR-1643: Creeping Feature's Decayed (Act II) and Act V's Enslaved, monstats 1.14d by hand.
        mummy2: maggot({
          name: 'Decayed',
          base: 'mummy2',
          level: [15, 44, 79],
          hp: [35, 81],
          damage: { A1: [6, 11] },
          exp: 161,
          nightmare: { hp: [797, 1115], damage: { A1: [22, 38] }, exp: 4409 },
          hell: { hp: [5492, 7688], damage: { A1: [54, 95] }, exp: 43041 },
        }),
        minion1: maggot({
          name: 'Enslaved',
          base: 'minion1',
          level: [31, 58, 79],
          hp: [269, 337],
          damage: { A1: [15, 19] },
          exp: 1179,
          nightmare: { hp: [1276, 1595], damage: { A1: [36, 48] }, exp: 8517 },
          hell: { hp: [5492, 6865], damage: { A1: [68, 91] }, exp: 34432 },
        }),
      },
    },
    index: { SM: { NU: 0, WL: 0, A1: 0, GH: 0, DT: 0 } },
    missiles: {},
  }) as unknown as D2MonsterData;

/** castWorld with what spawnEnemy and the hostile missiles read, on Hell continued past Baal; the hero deep in life. */
function hellWorld() {
  useMonsterData(data());
  useDifficulty('hell', true);
  const world = castWorld('sorceress', []);
  world.player.maxLife = world.player.life = 1e7;
  return Object.assign(world, {
    difficulty: 'hell',
    pastBaal: 2,
    time: 10,
    layer: new Container(),
    monsters: {
      anims: () => null,
      hold() {},
      missileInfo: (name: string) => ({ name, velocity: 12, range: 30, pages: [], element: name === 'coldunique' ? 'cold' : 'ltng', srcDamage: 0 }),
    },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

/** A unique of `id` with `mods`, standing on the hero. */
const unique = (world: World, id: string, mods: string[]) =>
  spawnEnemy(world, id, world.player.x, world.player.y, { rank: 'boss', name: 'Coldworm the Burrower', mods });

/** What the hero loses to every monster missile in flight, each moved onto her. */
function landAll(world: World) {
  const before = world.player.life;
  for (const m of world.hostiles) {
    m.x = world.player.x;
    m.y = world.player.y;
    m.vx = m.vy = 0;
  }
  updateHostileMissiles(world, 1 / 60);
  world.hostiles.length = 0;
  return before - world.player.life;
}

/** What one of `e`'s charged bolts takes off the hero (none blocked). */
function bolt(world: World, e: Enemy) {
  drawFrom(() => 0.5);
  world.time += 10;
  world.element = 'magic';
  damageEnemy(world, e, 1);
  world.element = null;
  const bolts = world.hostiles.length;
  expect(bolts).toBeGreaterThan(0);
  const taken = landAll(world) / bolts;
  vi.restoreAllMocks();
  return taken;
}

/**
 * What `e`'s death takes off the hero: its blast, or its nova, every shard moved onto her: one shard's, as D2's
 * coldunique is a NextHit missile (HOR-1449, monsterMissiles.ts NEXT_HIT). A while after the last, so its JUSTHIT is off.
 */
function death(world: World, e: Enemy) {
  world.time += 1;
  const before = world.player.life;
  world.element = 'magic';
  // Summoned, so its death stops short of the gem and the drops (combat.ts kill), after its burst.
  damageEnemy(world, Object.assign(e, { summoned: true }), 1e12);
  world.element = null;
  const blast = before - world.player.life;
  return world.hostiles.length ? landAll(world) : blast;
}

describe("an Enchanted burst is D2's own, at the monster's level (HOR-1241)", () => {
  // A burst's D2 point is LIFE_SCALE's 2 (combat.ts BURST_SCALE): D2's share of her life, not the horde's 3.
  test("lightunique and coldunique at half its level, missiles.txt's damage there, at her life's scale", () => {
    const at = (level: number) => ({ enchanted: { level, point: 3, life: 0 } });
    // missiles.txt lightunique: 1, then 2 a level, HitShift 8. Level 84 casts at 42: 83.
    expect(enchantedBurst('hell', at(84), 'lightning')).toBeCloseTo(83 * 2, 9);
    // coldunique: 6-8, then 4, 5, 6, 8, 10 a level over 2-8, 9-16, 17-22, 23-28, 29 on: at 42, 7 + 28 + 40 + 36 + 48 + 140.
    expect(enchantedBurst('hell', at(84), 'cold')).toBeCloseTo(299 * 2, 9);
    // A Normal Act I unique of level 8 casts at 4: 7 lightning, cold 7 + 12.
    expect(enchantedBurst('normal', at(8), 'lightning')).toBeCloseTo(7 * 2, 9);
    expect(enchantedBurst('normal', at(8), 'cold')).toBeCloseTo(19 * 2, 9);
    // Level 1 casts at 1, not 0.
    expect(enchantedBurst('normal', at(1), 'lightning')).toBeCloseTo(2, 9);
  });

  // missiles.txt 1.14d coldunique: ELen 75, ELevLen1-3 25 (HOR-1343). It chilled for a flat 3 s.
  test("Cold Enchanted's nova chills for coldunique's ELen 75 frames and 25 more a level, at half its level", () => {
    const at = (level: number) => ({ enchanted: { level, point: 3, life: 0 } });
    expect(enchantedChill(at(8))).toBeCloseTo((75 + 25 * 3) / 25, 9);
    expect(enchantedChill(at(84))).toBeCloseTo((75 + 25 * 41) / 25, 9);
    expect(enchantedChill(at(1))).toBeCloseTo(3, 9);
  });

  test("a shard of the nova chills her for that, by her cold resistance", () => {
    const world = hellWorld();
    world.player.resist = { cold: 50 };
    const queen = unique(world, 'maggotqueen1', ['cold']);
    death(world, queen);
    expect(world.afflictions.chill).toBeCloseTo(enchantedChill(queen) * coldLength(world), 6);
    expect(world.afflictions.chill).toBeGreaterThan(3);
  });

  test("the blast is 60-100% of the difficulty's MonsterCEDamagePercent of its life, in 64ths: a part 4%, 7% and 10% of its life on average", () => {
    const of = (life: number) => ({ enchanted: { level: 80, point: 3, life } });
    expect(enchantedBurst('hell', of(3000), 'fire')).toBeCloseTo(0.2 * 0.8 * 0.25 * 3000 * 2, 9);
    expect(enchantedBurst('nightmare', of(3000), 'fire')).toBeCloseTo(0.35 * 0.8 * 0.25 * 3000 * 2, 9);
    expect(enchantedBurst('normal', of(3000), 'fire')).toBeCloseTo(0.5 * 0.8 * 0.25 * 3000 * 2, 9);
    // A monster spawned with no Enchanted burst has none.
    expect(enchantedBurst('hell', {}, 'fire')).toBe(0);
  });
});

describe("Coldworm the Burrower's bursts on a continued Hell (HOR-1241, HOR-1164)", () => {
  test("her damage ratio is her life's, 187: a monster with no damage of its own", () => {
    useMonsterData(data());
    useDifficulty('hell', true);
    expect(monsterType('maggotqueen1').damageGain).toBeGreaterThan(150);
    expect(monsterType('sandmaggot1').damageGain).toBeLessThan(40);
  });

  test("her charged bolts are a unique's of her level, whatever her might: no more than a Sand Maggot's", () => {
    const world = hellWorld();
    world.player.resist = { lightning: 100 };
    const queen = unique(world, 'maggotqueen1', ['lightning']);
    const plain = unique(world, 'sandmaggot1', ['lightning']);
    expect(queen.might / plain.might).toBeGreaterThan(5);
    // Hell's level 81, a unique's +3: lightunique at 42, 83 lightning, 166 here; 0% resistance after Hell's -100.
    expect(bolt(world, queen)).toBeCloseTo(166, 6);
    expect(bolt(world, plain)).toBeCloseTo(bolt(world, queen), 6);
  });

  test("her nova is coldunique's at her level, Extra Strong adding nothing (D2's +% damage is a weapon's alone)", () => {
    const world = hellWorld();
    world.player.resist = { cold: 100 };
    expect(death(world, unique(world, 'maggotqueen1', ['cold']))).toBeCloseTo(299 * 2, 6);
    expect(death(world, unique(world, 'maggotqueen1', ['cold', 'strong']))).toBeCloseTo(299 * 2, 6);
  });

  test("her blast is 60-100% of 5% of her life as physical and again as fire, not 12 times her might in fire", () => {
    const world = hellWorld();
    world.player.resist = { fire: 100 };
    const queen = unique(world, 'maggotqueen1', ['fire']);
    // Her D2 life as the game takes it (CONTINUED_TAKEN.life: 0.9 of Hell's jump), 75 × (14,018 / 75)^0.9.
    const life = monsterType('maggotqueen1').life / LIFE_PER_HP;
    expect(life).toBeCloseTo(75 * Math.pow(14018.5 / 75, 0.9), 0);
    const part = 0.2 * 0.8 * 0.25 * life * 2;
    expect(death(world, queen)).toBeCloseTo(2 * part, 6);
    // Damage Reduced takes its share of the physical half alone; her fire resistance (0 after Hell's -100) the other.
    world.player.damageReduced = 50;
    expect(death(world, unique(world, 'maggotqueen1', ['fire', 'strong']))).toBeCloseTo(1.5 * part, 6);
  });
});

// HOR-1449: a death the player blamed on Corpse Explosion. The report's death line: Icehawk Riftwing's Cold Enchanted,
// 11,979 cold in one frame, a ONE-SHOT of a level 95 Barbarian with 10,312 of 11,443 life. No Corpse Explosion: his
// death nova's 16 shards (combat.ts frostNova), all over a melee hero at once, each ~750 (a continued Hell super unique
// at level 99 casts coldunique at 49: 369 a shard, 738 at her life's scale), put down to one blow. D2's coldunique is a
// NextHit missile (missiles.txt 1.14d NextHit 1, NextDelay 3): the first shard puts JUSTHIT on her and the rest pass
// over (D2MOO MissMode.cpp), so a nova strikes once.
describe('a nova strikes her once, as D2 NextHit missiles do (HOR-1449)', () => {
  test("a Cold Enchanted unique's 16-shard death nova at her feet takes one shard's cold, not sixteen", () => {
    const world = hellWorld();
    world.player.resist = { cold: 100 };
    const queen = unique(world, 'maggotqueen1', ['cold']);
    const shard = enchantedBurst('hell', queen, 'cold');
    world.time += 1;
    world.element = 'magic';
    damageEnemy(world, Object.assign(queen, { summoned: true }), 1e12);
    world.element = null;
    expect(world.hostiles.length).toBe(16);
    expect(landAll(world)).toBeCloseTo(shard, 6);
  });

  test('JUSTHIT lasts NextDelay frames: a shard 3 frames after the last strikes again', () => {
    const world = hellWorld();
    world.player.resist = { cold: 100 };
    const queen = unique(world, 'maggotqueen1', ['cold']);
    const shard = enchantedBurst('hell', queen, 'cold');
    const fire = () => fireMissile(world, 'coldunique', world.player.x, world.player.y, 0, 0, { type: 'cold', damage: shard, duration: 0 });
    fire();
    expect(landAll(world)).toBeCloseTo(shard, 6);
    world.time += 2 / 25;
    fire();
    expect(landAll(world)).toBe(0);
    world.time += 1 / 25;
    fire();
    expect(landAll(world)).toBeCloseTo(shard, 6);
  });

  // D2MOO MonsterUnique.cpp CastLightUniqueMissile: 8 lightunique (2 at each of 4 spots around it), and none again
  // within 10 frames of the last burst (HOR-1342). The game let out 5 every 0.6 s.
  test('Lightning Enchanted lets out 8 charged bolts when struck, again 10 frames on and not before', () => {
    const world = hellWorld();
    const queen = unique(world, 'maggotqueen1', ['lightning']);
    const struck = () => {
      world.element = 'magic';
      damageEnemy(world, queen, 1);
      world.element = null;
      const bolts = world.hostiles.filter((m) => m.name === 'lightunique').length;
      world.hostiles.length = 0;
      return bolts;
    };
    const first = world.time;
    expect(struck()).toBe(8);
    world.time = first + 9 / 25;
    expect(struck()).toBe(0);
    world.time = first + 10 / 25;
    expect(ENCHANTED_BOLT_REST).toBeCloseTo(10 / 25, 10);
    expect(struck()).toBe(8);
  });

  test("Lightning Enchanted's charged bolts have no NextHit: each still strikes her, as D2's do", () => {
    const world = hellWorld();
    world.player.resist = { lightning: 100 };
    const queen = unique(world, 'maggotqueen1', ['lightning']);
    const each = enchantedBurst('hell', queen, 'lightning');
    for (let i = 0; i < 5; i++) fireMissile(world, 'lightunique', world.player.x, world.player.y, 0, 0, { type: 'ltng', damage: each, duration: 0 });
    expect(landAll(world)).toBeCloseTo(5 * each, 6);
  });
});

// HOR-1239 (and HOR-1486, HOR-1502): a hero in Raven Frost was still frozen. Every cold hit a
// monster lands goes through playerAfflictions.ts afflict or freezePlayer, which Cannot Be Frozen stops: a missile's
// chill, a Cold Enchanted shooter's, a freeze. What still slows and blues her is Holy Freeze, as D2's does: D2MOO
// SkillPal.cpp SKILLS_AuraCallback_HolyFreeze puts its velocity state on a player with no Cannot Be Frozen check
// (statsAudit.test.ts holds that one).
describe('Cannot Be Frozen against every cold missile (HOR-1239)', () => {
  test("a Cold Enchanted nova's shard and a Cold Enchanted archer's arrow hurt her but never chill or freeze her", () => {
    const world = hellWorld();
    world.player.resist = { cold: 100 };
    world.player.cannotBeFrozen = 1;
    fireMissile(world, 'coldunique', world.player.x, world.player.y, 0, 0, { type: 'cold', damage: 50, duration: 3 });
    expect(landAll(world)).toBeCloseTo(50, 6);
    world.time += 1;
    fireMissile(world, 'coldunique', world.player.x, world.player.y, 0, 10, { type: 'cold', damage: 0, duration: 0, freeze: 2 }, { mods: ['cold'] });
    expect(landAll(world)).toBeGreaterThan(0);
    expect(world.afflictions.chill).toBe(0);
    expect(world.afflictions.frozen).toBe(0);
  });
});

// HOR-1643 (and HOR-1541, HOR-1543): "Cold enchanted damage is overtuned", one-shots by Creeping Feature in Normal's
// Act II and a 4,500-life Barbarian taking 8,000 cold. Every report was on 20261020.3, where all 16 shards of the nova
// landed (HOR-1449's fix came in 20261021.1). What a shard deals is D2's coldunique at half the monster's level, at her
// life's scale (LIFE_SCALE 2) and on Normal the horde's hit share, with no ratio of its life, its might or /players. A
// Terror tier's bursts took its damage ratio and act balance on top (0.37-0.6 of D2's): they're at D2's now.
describe("an Enchanted burst is D2's at Normal's Act II, Hell's Act V and a Terror tier (HOR-1643)", () => {
  /** missiles.txt 1.14d coldunique at `level`: 6-8, then 4, 5, 6, 8 and 10 more a level over 2-8, 9-16, 17-22, 23-28, 29 on. */
  const coldunique = (level: number) => {
    let d = 7;
    for (let l = 2; l <= level; l++) d += l <= 8 ? 4 : l <= 16 ? 5 : l <= 22 ? 6 : l <= 28 ? 8 : 10;
    return d;
  };
  /** lightunique: 1, then 2 a level. */
  const lightunique = (level: number) => 1 + 2 * (level - 1);

  test('Creeping Feature on a fresh Normal: one shard of coldunique at half his level, at the horde\'s Normal hit share', () => {
    const world = hellWorld();
    useDifficulty('normal');
    Object.assign(world, { difficulty: 'normal', pastBaal: 0, act: 1, time: 600 });
    world.player.level = 15;
    const feature = spawnEnemy(world, 'mummy2', world.player.x, world.player.y, { rank: 'boss', name: 'Creeping Feature', mods: ['strong', 'cold'], superUnique: true });
    const level = feature.enchanted!.level;
    // His Normal level 15 and a unique's +3, lifted to hers (enemies.ts meetHerLevel): cast at 9, 40 cold.
    expect(level).toBe(18);
    const share = hitShare('normal', false, 15 + (feature.lift ?? 0));
    expect(death(world, feature)).toBeCloseTo(coldunique(Math.floor(level / 2)) * 2 * share, 6);
    expect(coldunique(9)).toBe(40);
  });

  test("an Act V unique on a continued Hell: coldunique at 41, 289 cold, 578 at her life's scale", () => {
    const world = hellWorld();
    world.player.resist = { cold: 100 };
    const enslaved = spawnEnemy(world, 'minion1', world.player.x, world.player.y, { rank: 'boss', name: 'x', mods: ['cold'] });
    expect(enslaved.enchanted!.level).toBe(82);
    expect(death(world, enslaved)).toBeCloseTo(coldunique(41) * 2, 6);
    expect(coldunique(41) * 2).toBe(578);
  });

  test("a Terror tier's unique bursts at the tier's level, without the tier's damage ratio; its blast of its life as it stands", () => {
    const world = hellWorld();
    Object.assign(world, { terror: { tier: 10, level: 95, affixes: [] }, act: 4 });
    world.player.resist = { cold: 100, lightning: 100, fire: 100 };
    const at = () => spawnEnemy(world, 'minion1', world.player.x, world.player.y, { rank: 'boss', name: 'x', mods: ['cold', 'lightning', 'fire'] });
    const enslaved = at();
    // The tier's 95 and a unique's +3: cast at 49, 369 cold and 97 lightning. It took 0.4 of that.
    expect(enslaved.enchanted!.level).toBe(98);
    expect(enchantedBurst('hell', enslaved, 'cold')).toBeCloseTo(coldunique(49) * 2, 6);
    expect(bolt(world, at())).toBeCloseTo(lightunique(49) * 2, 6);
    // Fire's blast: Hell's 20% of its life at the tier's level, 60-100% in 64ths, as physical and again as fire; its
    // life as it stands, the act's balance taken (HOR-8320), as a Pandemonium level's below.
    const life = (monsterType('minion1').life / LIFE_PER_HP) * tierScale(79, 95).life * tierBalance(4, false).life;
    expect(enchantedBurst('hell', enslaved, 'fire')).toBeCloseTo(0.2 * 0.8 * 0.25 * life * 2, 6);
  });

  // HOR-8320: a plain act's blast left its act's balance out, so Act IV's and V's monsters, of two and a quarter times
  // Act I's life at a level, blasted for that much more at the same tier, where the horde is evened.
  test("a tier's blast in Act I takes Act I's balance, as the horde's life does (an Act V unique there, of this catalog)", () => {
    const world = hellWorld();
    Object.assign(world, { terror: { tier: 10, level: 95, affixes: [] }, act: 0 });
    world.player.resist = { fire: 100 };
    const unique = spawnEnemy(world, 'minion1', world.player.x, world.player.y, { rank: 'boss', name: 'x', mods: ['fire'] });
    const type = monsterType('minion1');
    const balance = tierBalance(0, false);
    expect(balance.life).not.toBeCloseTo(1, 2);
    const life = (type.life / LIFE_PER_HP) * tierScale(type.hardLevel, 95).life * balance.life;
    expect(enchantedBurst('hell', unique, 'fire')).toBeCloseTo(0.2 * 0.8 * 0.25 * life * 2, 6);
  });

  // HOR-6202: the levels' Act IV and V monsters hold three to five times an act's life, which the balance evens for the
  // horde; their blasts, of the life left out, were 4-5 times a plain tier's.
  test("a Pandemonium level's blast is of its life as it stands, the level's balance taken; its nova and bolts as a tier's", () => {
    const world = hellWorld();
    Object.assign(world, { terror: { tier: 10, level: 95, affixes: [], uber: 'furnace' }, act: 3 });
    world.player.resist = { cold: 100, lightning: 100, fire: 100 };
    const unique = spawnEnemy(world, 'minion1', world.player.x, world.player.y, { rank: 'boss', name: 'x', mods: ['cold', 'fire'] });
    const balance = tierBalance(3, false, 'furnace');
    expect(balance.life).toBeLessThan(1);
    const life = (monsterType('minion1').life / LIFE_PER_HP) * tierScale(79, 95).life * balance.life;
    expect(enchantedBurst('hell', unique, 'fire')).toBeCloseTo(0.2 * 0.8 * 0.25 * life * 2, 6);
    expect(enchantedBurst('hell', unique, 'cold')).toBeCloseTo(coldunique(49) * 2, 6);
  });
});

// HOR-4167: "Lightning Enchanted causes a third of Hardcore deaths". Of 1,666 stored by 28 Oct, 543 were its bolts, 290
// of them Rakanishu's in Normal's Act I at hero levels 14-17, and nearly all the rest other super uniques' (Fangskin,
// Ancient Kaa, Stormtree). Played on the same seeds, the uniques around Rakanishu burst as often (1.2 against 1.4 a
// second, D2's 10-frame rest binding both) but their bolts took 8% of her life and his 15%: risen to her level
// (enemies.ts meetHerLevel), he cast them at hers. D2 casts them at half the monster's own level, and only when it's hit.
describe("a super unique risen to her level bursts at its own (HOR-4167)", () => {
  test("Coldworm risen to meet a level-99 hero takes the life of her level, and casts her bolts, nova and blast at her own", () => {
    const world = hellWorld();
    world.player.level = 99;
    world.player.resist = { lightning: 100, cold: 100, fire: 100 };
    const at = (superUnique: boolean) => spawnEnemy(world, 'maggotqueen1', world.player.x, world.player.y, { rank: 'boss', name: 'Coldworm the Burrower', mods: ['lightning', 'cold', 'fire'], superUnique });
    const risen = at(true);
    const own = at(false);
    expect(risen.lift).toBeGreaterThan(0);
    expect(risen.maxLife).toBeGreaterThan(own.maxLife);
    expect(risen.enchanted).toEqual(own.enchanted);
    for (const mod of ['lightning', 'cold', 'fire'] as const) expect(enchantedBurst('hell', risen, mod)).toBe(enchantedBurst('hell', own, mod));
    expect(bolt(world, risen)).toBeCloseTo(bolt(world, own), 6);
  });
});

// D2MOO SUnitDmg.cpp calls a unique's UMod hook, CastLightUniqueMissile for Lightning Enchanted, when a hit's result is
// a GetHit or a SoftHit: a blow, or a missile whose missiles.txt GetHit or SoftHit is set (a bolt, a nova, a Blizzard's
// shard). Blaze, Fire Wall, Meteor's fire and the poison clouds have neither. Here every ground's tick set them off.
describe('only a hit sets off Lightning Enchanted, never a ground burning under it (HOR-4167)', () => {
  test("a fire burning under it hurts it and lets out no bolts; a hit does", () => {
    const world = hellWorld();
    const queen = unique(world, 'maggotqueen1', ['lightning']);
    world.element = 'fire';
    spawnZone(world, queen.x, queen.y, 40, 5, 2);
    world.element = null;
    world.grid.insert(queen);
    const before = queen.life;
    updateZones(world, 1 / 60);
    expect(queen.life).toBeLessThan(before);
    expect(world.hostiles.filter((m) => m.name === 'lightunique')).toHaveLength(0);
    world.element = 'fire';
    damageEnemy(world, queen, 5);
    world.element = null;
    expect(world.hostiles.filter((m) => m.name === 'lightunique')).toHaveLength(8);
  });

  test('groundTick lasts only as long as its tick', () => {
    const world = hellWorld();
    const queen = unique(world, 'maggotqueen1', ['lightning']);
    world.element = 'magic';
    groundTick(() => damageEnemy(world, queen, 1));
    expect(world.hostiles).toHaveLength(0);
    damageEnemy(world, queen, 1);
    world.element = null;
    expect(world.hostiles.filter((m) => m.name === 'lightunique')).toHaveLength(8);
  });
});
