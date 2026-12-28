// HOR-455: elites at D2's rate (levels.txt MonUMin/MonUMax against the area's monsters) with D2's dangerous mods:
// Aura Enchanted's seven auras, Multiple Shots, Mana Burn, the Enchanteds' resistances, Possessed champions.
import { Container, Texture } from 'pixi.js';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { ACTS, COW_LEVEL } from '../src/game/acts/index.ts';
import { curse, isCursed } from '../src/game/afflictions.ts';
import { resistance, takeHit } from '../src/game/combat.ts';
import { DAMAGE_PER_D2, monsterType, useMonsterData } from '../src/game/bestiary.ts';
import { CONTINUED_TAKEN, DIFFICULTIES, hitShare, TAKEN } from '../src/game/difficulty.ts';
import { AREA_MONSTERS, HARD_PACKS, MON_U, packRate, packsPerMonster } from '../src/game/elitePacks.ts';
import { multishotAngles, spawnEnemy } from '../src/game/enemies.ts';
import { ELITE_LEVELS, FRESH_HARD_LEAD } from '../src/game/experience.ts';
import { itemLevelAt } from '../src/game/items.ts';
import { monsterBarView } from '../src/game/monsterBar.ts';
import {
  AURA_TOP_LEVEL,
  auraBlow,
  auraDamage,
  auraHaste,
  auraMight,
  auraRadius,
  bearAura,
  convictionResist,
  fanaticismDamage,
  fanaticismSpeed,
  holyFreezeSlow,
  mightDamage,
  PERDELAY,
  rollAura,
  type MonsterAura,
} from '../src/game/monsterAuras.ts';
import { burnMana, chillSlow, d2ManaPool } from '../src/game/playerAfflictions.ts';
import { modResists, randomMods, randomUniqueMods, rollsOn } from '../src/game/randomUniques.ts';
import { SKILLS, updateSkills } from '../src/game/skills.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';

/** castWorld with what spawnEnemy reads: the monster bank and placeholder art. */
function spawnWorld(difficulty: World['difficulty'] = 'normal') {
  const world = castWorld('sorceress', []);
  return Object.assign(world, {
    difficulty,
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

describe("the area's packs: levels.txt's MonUMin-MonUMax to its monsters", () => {
  test('one pack in 125 monsters of the wilderness on Normal, 37.5 on Nightmare, 23.4 in Hell', () => {
    expect(AREA_MONSTERS).toBe(187.5);
    expect(1 / packsPerMonster('Stony Field', 'normal')).toBeCloseTo(125, 10);
    expect(1 / packsPerMonster('Stony Field', 'nightmare')).toBeCloseTo(37.5, 10);
    expect(1 / packsPerMonster('Stony Field', 'hell')).toBeCloseTo(23.44, 2);
    // In the review's band: 1 in 100-150 on Normal, 3-5 times that on Nightmare and 5-9 times in Hell.
    const normal = packsPerMonster('Rocky Waste', 'normal');
    expect(packsPerMonster('Rocky Waste', 'nightmare') / normal).toBeCloseTo(10 / 3, 10);
    expect(packsPerMonster('Rocky Waste', 'hell') / normal).toBeCloseTo(16 / 3, 10);
  });

  test("Nightmare and Hell bring HARD_PACKS of those packs, D2's all since HOR-1686 (half since phase-2), Normal all of them", () => {
    expect(HARD_PACKS).toBe(1);
    expect(packRate('Stony Field', 'normal')).toBe(packsPerMonster('Stony Field', 'normal'));
    for (const d of ['nightmare', 'hell'] as const) expect(packRate('Stony Field', d)).toBeCloseTo(packsPerMonster('Stony Field', d) * HARD_PACKS, 10);
  });

  test("the Blood Moor holds none on Normal, Act III's jungles 10-15 in Hell, Baal's Throne none on Normal", () => {
    expect(packsPerMonster('Blood Moor', 'normal')).toBe(0);
    expect(packsPerMonster('Blood Moor', 'hell')).toBeCloseTo(8 / AREA_MONSTERS, 10);
    expect(packsPerMonster('Spider Forest', 'hell')).toBeCloseTo(12.5 / AREA_MONSTERS, 10);
    expect(packsPerMonster('Throne of Destruction', 'normal')).toBe(0);
    expect(packsPerMonster('Throne of Destruction', 'hell')).toBeCloseTo(4.5 / AREA_MONSTERS, 10);
    // An area it doesn't know is D2's wilderness.
    expect(packsPerMonster('Nowhere', 'normal')).toBe(packsPerMonster('Stony Field', 'normal'));
  });

  test("every area the acts walk is in levels.txt's table", () => {
    const zones = new Set([...ACTS, COW_LEVEL].flatMap((act) => [act.zone, ...act.phases.map((p) => p.zone)]).filter((z): z is string => !!z));
    for (const zone of zones) expect(MON_U[zone], zone).toBeDefined();
    for (const ranges of Object.values(MON_U)) {
      expect(ranges).toHaveLength(DIFFICULTIES.length);
      for (const [min, max] of ranges) expect(min).toBeLessThanOrEqual(max);
    }
  });
});

describe("the mods' resistances (MONSTERUNIQUE_UMod8_Resistant)", () => {
  test('the Enchanteds +75% to their element, Mana Burn +20% magic, Stone Skin +50% physical', () => {
    expect(modResists({ fire: 25 }, ['fire'])).toEqual({ fire: 100 });
    expect(modResists({}, ['cold', 'lightning'])).toEqual({ cold: 75, lightning: 75 });
    expect(modResists({}, ['manahit'])).toEqual({ magic: 20 });
    expect(modResists({ physical: 20 }, ['stoneskin'])).toEqual({ physical: 70 });
    expect(modResists({}, ['poisonhit'])).toEqual({ poison: 75 });
    // Ghostly sets 80% physical (UMod36_Ghostly, HOR-1007): up from none, down from an immunity.
    expect(modResists({}, ['ghostly'])).toEqual({ physical: 80 });
    expect(modResists({ physical: 110, cold: 100 }, ['ghostly'])).toEqual({ physical: 80, cold: 100 });
    expect(modResists({ fire: 10 }, ['strong', 'fast', 'curse', 'teleport', 'aura', 'multishot'])).toBeNull();
  });

  test('Magic Resistant +40% cold, fire and lightning; Spectral Hit +20% to each under 75%', () => {
    expect(modResists({}, ['resist'])).toEqual({ cold: 40, fire: 40, lightning: 40 });
    // Case 8's `< 100`: an immunity stays as it is (HOR-1010), and one that Magic Resistant makes counts for the next.
    expect(modResists({ cold: 120, fire: 30 }, ['resist'])).toEqual({ cold: 120, fire: 70, lightning: 40 });
    expect(modResists({ cold: 100, fire: 60 }, ['resist'])).toEqual({ cold: 100, fire: 100 });
    expect(modResists({ cold: 80, fire: 50 }, ['spectralhit'])).toEqual({ cold: 80, fire: 70, lightning: 20 });
  });

  test('no mod adds to an element already immune, so -% to Enemy Resistance can still break it (HOR-4173)', () => {
    // A Hell lightning immune at 145% that's Lightning Enchanted stays at 145, where D2's 220 never broke.
    expect(modResists({ lightning: 145 }, ['lightning'])).toBeNull();
    expect(modResists({ fire: 100 }, ['fire'])).toBeNull();
    expect(modResists({ cold: 210 }, ['cold'])).toBeNull();
    expect(modResists({ physical: 100 }, ['stoneskin'])).toBeNull();
    expect(modResists({ magic: 100 }, ['manahit'])).toBeNull();
    expect(modResists({ poison: 200 }, ['poisonhit'])).toBeNull();
    // Just under immune, each still adds its whole bonus.
    expect(modResists({ lightning: 99 }, ['lightning'])).toEqual({ lightning: 174 });
    expect(modResists({ physical: 99 }, ['stoneskin'])).toEqual({ physical: 149 });
    expect(modResists({ magic: 99 }, ['manahit'])).toEqual({ magic: 119 });
    expect(modResists({ poison: 99 }, ['poisonhit'])).toEqual({ poison: 174 });
    // An immunity skips its own mod, and the other mods still add to elements it isn't immune to.
    expect(modResists({ fire: 120 }, ['fire', 'cold', 'stoneskin'])).toEqual({ fire: 120, cold: 75, physical: 50 });
  });

  test('nothing more once it has two immunities, counted before each addition', () => {
    expect(modResists({ fire: 100, poison: 100 }, ['cold', 'resist', 'stoneskin'])).toBeNull();
    // Cold reaches 100 and fire 110: two immunities, so lightning gains nothing.
    expect(modResists({ cold: 60, fire: 70 }, ['resist'])).toEqual({ cold: 100, fire: 110 });
    // A Hell Fallen (fire 100) Lightning and Cold Enchanted: lightning to 100 makes two, cold stays.
    expect(modResists({ fire: 100, lightning: 25, cold: 10 }, ['lightning', 'cold'])).toEqual({ fire: 100, lightning: 100, cold: 10 });
  });

  test("a unique's and a champion's own, never its minions'; the monster bar names what it's immune to", () => {
    const world = spawnWorld('hell');
    const unique = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Gloom Fang the Hungry', mods: ['fire', 'cold'] });
    expect(unique.resists).toEqual({ fire: 75, cold: 75 });
    expect(resistance(world, unique, 'fire')).toBe(75);
    const minion = spawnEnemy(world, 'zombie', 0, 0, { leader: unique, mods: ['fire', 'cold'] });
    expect(minion.resists).toBeUndefined();
    expect(resistance(world, minion, 'fire')).toBe(0);
    const immune = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Ice Bane', mods: ['cold', 'resist'] });
    expect(immune.resists).toEqual({ cold: 115, fire: 40, lightning: 40 });
    // As D2 1.14 lists them (HOR-1154): the zombie's kind first, then its mods in a unique's gold; the immunity on its own
    // line in cold's blue.
    expect(monsterBarView(world, immune)).toMatchObject({
      traits: 'Undead Cold Enchanted Magic Resistant',
      traitsColor: 'gold',
      immunities: [{ text: 'Immune to Cold', color: 'blue' }],
    });
  });
});

describe("the mods a unique rolls (monumod.txt's upick, D2MOO sub_6FC6EC10)", () => {
  const archer = { ranged: [{}], speed: 60, family: 'corruptrogue' };
  const brute = { ranged: [], speed: 50, family: 'brute' };

  test('Mana Burn and Multiple Shots roll; Magic Resistant not on Normal', () => {
    seedRandom(455);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) for (const mod of randomMods(3, [], 'normal', archer)) seen.add(mod);
    expect(seen.has('manahit')).toBe(true);
    expect(seen.has('multishot')).toBe(true);
    expect(seen.has('resist')).toBe(false);
    for (let i = 0; i < 200; i++) if (randomUniqueMods('hell', archer).includes('resist')) return;
    throw new Error('Magic Resistant never rolled in Hell');
  });

  test('Multiple Shots only on a monster that shoots, no Lightning Enchanted Sand Leaper, no Extra Fast on what never walks', () => {
    expect(rollsOn('multishot', archer)).toBe(true);
    expect(rollsOn('multishot', brute)).toBe(false);
    expect(rollsOn('lightning', { ...brute, family: 'sandleaper' })).toBe(false);
    expect(rollsOn('fast', { ...brute, speed: 0 })).toBe(false);
    seedRandom(3);
    for (let i = 0; i < 300; i++) expect(randomUniqueMods('hell', brute)).not.toContain('multishot');
  });
});

describe('Aura Enchanted (MONSTERUNIQUE_UMod30_AuraEnchanted, skills.txt 1.14)', () => {
  test('one of seven auras at the monster level over its divisor; Holy Shock from level 20; Lord De Seis, Fanaticism', () => {
    seedRandom(30);
    const low = new Set<string>();
    for (let i = 0; i < 300; i++) low.add(rollAura(19, 1).id);
    expect([...low].sort()).toEqual(['blessedAim', 'conviction', 'fanaticism', 'holyFire', 'holyFreeze', 'might']);
    const high = new Set<string>();
    for (let i = 0; i < 300; i++) high.add(rollAura(88, 1).id);
    expect(high.has('holyShock')).toBe(true);
    // A Hell unique of level 88 (85 + 3): Conviction 11, Might 14, Holy Freeze 12.
    expect(rollAura(88, 1, 'conviction').level).toBe(11);
    expect(rollAura(88, 1, 'might').level).toBe(14);
    expect(rollAura(88, 1, 'holyFreeze').level).toBe(12);
    expect(rollAura(4, 1, 'might').level).toBe(1);
    // Past D2's top monster level an aura holds its level-99 one (HOR-4942): a Terror 100 unique (85 + 100 + 3).
    expect(rollAura(188, 1, 'holyShock').level).toBe(rollAura(AURA_TOP_LEVEL, 1, 'holyShock').level);
    expect(rollAura(188, 1, 'holyShock').level).toBe(12);
    expect(rollAura(288, 1, 'conviction').level).toBe(12);
    expect(rollAura(288, 1, 'might').level).toBe(16);
    const world = spawnWorld();
    const deSeis = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Lord De Seis', mods: ['strong', 'aura'] });
    expect(deSeis.aura?.id).toBe('fanaticism');
  });

  test("its numbers: Might's, Fanaticism's, Conviction's, Holy Freeze's", () => {
    expect(mightDamage(1)).toBe(40);
    expect(mightDamage(14)).toBe(170);
    expect(fanaticismDamage(11, true)).toBe(220);
    expect(fanaticismDamage(11, false)).toBe(110);
    expect(fanaticismSpeed(1)).toBe(14);
    expect(convictionResist(1)).toBe(30);
    expect(convictionResist(11)).toBe(80);
    expect(convictionResist(40)).toBe(150);
    expect(holyFreezeSlow(1)).toBe(30);
    expect(holyFreezeSlow(12)).toBeLessThanOrEqual(60);
    // aurarangecalc ln12 in subtiles: Conviction's 20 whatever its level, Holy Freeze's 6 +1.
    expect(auraRadius({ id: 'conviction', level: 1 })).toBe(auraRadius({ id: 'conviction', level: 11 }));
    expect(auraRadius({ id: 'holyFreeze', level: 3 }) / auraRadius({ id: 'holyFreeze', level: 1 })).toBeCloseTo(8 / 6, 10);
  });

  test('Holy Fire 1-3 at level 1, Holy Freeze 2-3, Holy Shock 1-10; each level adds by its bands', () => {
    expect(auraDamage({ id: 'holyFire', level: 1 })).toEqual([1, 3]);
    expect(auraDamage({ id: 'holyFreeze', level: 1 })).toEqual([2, 3]);
    expect(auraDamage({ id: 'holyShock', level: 1 })).toEqual([1, 10]);
    // Levels 2-8 add EMinLev1 (1), 9 adds EMinLev2 (2): Holy Fire's minimum at 9 is (2 + 7 + 2) / 2.
    expect(auraDamage({ id: 'holyFire', level: 9 })![0]).toBe(5.5);
    expect(auraDamage({ id: 'might', level: 5 })).toBeNull();
    // Its bearer's blows carry six times Holy Fire's fire.
    expect(auraBlow({ id: 'holyFire', level: 1, scale: 3, pulse: 0 })).toEqual({ element: 'fire', damage: 36 });
  });

  test("its damage: a continued run's at D2's jump in full; a fresh Hell run's at the level and point its monsters stand at", () => {
    const type = monsterType('zombie');
    const gain = type.damageGain;
    type.damageGain = 4 ** TAKEN.damage.hell;
    try {
      const fresh = spawnWorld('hell');
      const continued = Object.assign(spawnWorld('hell'), { pastBaal: 1 });
      const bear = (world: World) => spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Lord De Seis', mods: ['aura'] }).aura!;
      const share = (world: World) => bear(world).scale / DAMAGE_PER_D2;
      // Continued, a D2 point of the aura is a D2 point of its hit, at Hell's level. Fresh, Normal's point at Normal's level
      // by the run's clock and FRESH_HARD_LEAD (experience.ts experienceLevel), as its monsters stand for experience.
      expect(share(fresh) / hitShare('hell', false, type.level)).toBeCloseTo(1, 10);
      expect(share(continued) / hitShare('hell', true, type.level)).toBeCloseTo(type.damageGain ** (1 - 1 / CONTINUED_TAKEN.damage), 10);
      const at = itemLevelAt(0, 'normal') + FRESH_HARD_LEAD + ELITE_LEVELS.unique;
      expect(bear(fresh).level).toBe(Math.max(1, Math.floor(at / 8)));
      expect(bear(continued).level).toBe(Math.max(1, Math.floor(((type.hardLevel || type.level) + ELITE_LEVELS.unique) / 8)));
      expect(at).toBeLessThan(20);
      seedRandom(5);
      for (let i = 0; i < 100; i++) {
        const world = spawnWorld('hell');
        expect(spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Bearer', mods: ['aura'] }).aura!.id).not.toBe('holyShock');
      }
    } finally {
      type.damageGain = gain;
    }
  });

  test('Might and Fanaticism on the pack: its bearer in full, Fanaticism half to the rest, and attack speed', () => {
    const fan: MonsterAura = { id: 'fanaticism', level: 11, scale: 1, pulse: 0 };
    expect(auraMight(fan, true)).toBeCloseTo(3.2, 10);
    expect(auraMight(fan, false)).toBeCloseTo(2.1, 10);
    expect(auraHaste(fan)).toBeGreaterThan(1);
    expect(auraMight({ ...fan, id: 'conviction' }, true)).toBe(1);
    const world = spawnWorld();
    const plain = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Plain', mods: ['strong'] });
    seedRandom(9);
    let bearer: Enemy | null = null;
    while (!bearer || bearer.aura?.id !== 'might') bearer = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Bearer', mods: ['strong', 'aura'] });
    // D2's damagepercent: Extra Strong's +100% and Might's +40% add, (1 + 1 + 0.4) / (1 + 1).
    expect(bearer.might / plain.might).toBeCloseTo(1.2, 10);
    expect(bearer.boost).toBeCloseTo(2.4, 10);
    expect(plain.boost).toBeCloseTo(2, 10);
    const minion = spawnEnemy(world, 'zombie', 0, 0, { leader: bearer, mods: ['strong'] });
    const loner = spawnEnemy(world, 'zombie', 0, 0, { leader: plain, mods: ['strong'] });
    expect(minion.might / loner.might).toBeCloseTo(1.2, 10);
    expect(spawnEnemy(world, 'zombie', 0, 0, {}).boost).toBeUndefined();
    expect(minion.aura).toBeUndefined();
  });

  test('Conviction lowers her fire, cold and lightning resistance while she stands in it', () => {
    const world = castWorld('sorceress', []);
    world.player.resist = { fire: 75, poison: 75 };
    const bearer = dummy(100, 0);
    bearer.aura = { id: 'conviction', level: 11, scale: 1, pulse: 0 };
    const before = world.player.life;
    takeHit(world, 100, false, 'fire');
    const resisted = before - world.player.life;
    bearAura(world, bearer, 100, 1 / 60);
    expect(world.afflictions.conviction).toBe(80);
    const now = world.player.life;
    takeHit(world, 100, false, 'fire');
    // 75% - 80% = -5%: she takes 105 where she took 25.
    expect((now - world.player.life) / resisted).toBeCloseTo(105 / 25, 5);
    const poisoned = world.player.life;
    takeHit(world, 100, false, 'poison');
    expect(poisoned - world.player.life).toBeCloseTo(resisted, 5);
    // Out of its radius, it wears off.
    world.afflictions.convictionLeft = 0;
    const far = dummy(2000, 0);
    far.aura = bearer.aura;
    bearAura(world, far, 2000, 1 / 60);
    expect(world.afflictions.convictionLeft).toBe(0);
  });

  test('Holy Freeze slows her by its share; Holy Fire strikes her every perdelay, in its radius alone', () => {
    const world = castWorld('sorceress', []);
    const freezer = dummy(50, 0);
    freezer.aura = { id: 'holyFreeze', level: 1, scale: 1, pulse: 99 };
    expect(chillSlow(world)).toBe(1);
    bearAura(world, freezer, 50, 1 / 60);
    expect(chillSlow(world)).toBeCloseTo(0.7, 10);
    const burner = dummy(50, 0);
    burner.aura = { id: 'holyFire', level: 1, scale: 3, pulse: 0.01 };
    const life = world.player.life;
    bearAura(world, burner, 50, 0.02);
    expect(world.player.life).toBeLessThan(life);
    expect(life - world.player.life).toBeLessThanOrEqual(9);
    expect(burner.aura.pulse).toBeCloseTo(PERDELAY - 0.01, 10);
    const struck = world.player.life;
    bearAura(world, burner, 50, 1);
    expect(world.player.life).toBe(struck);
    burner.aura.pulse = 0.01;
    bearAura(world, burner, 5000, 0.02);
    expect(world.player.life).toBe(struck);
  });
});

describe('Mana Burn (MONSTERUNIQUE_UMod25_ManaSteal)', () => {
  test("its drain sets her skills' recharge back by its share of a D2 pool, never past a whole cooldown", () => {
    const world = castWorld('sorceress', [dummy(5000, 0)]);
    world.player.level = 11;
    expect(d2ManaPool(11)).toBe(37);
    const skills = [{ id: 'fireBolt' as const, level: 1, cooldown: 0 }];
    const full = SKILLS.fireBolt.cooldown(1) * world.player.castSpeed;
    burnMana(world, 37 / 4);
    updateSkills(world, { skills, passives: {} }, 0);
    // Out of range of anything: it waits a quarter of its cooldown.
    expect(skills[0].cooldown).toBeCloseTo(full / 4, 5);
    burnMana(world, 1000);
    updateSkills(world, { skills, passives: {} }, 0);
    expect(skills[0].cooldown).toBeCloseTo(full, 5);
    expect(world.afflictions.manaBurnt).toBe(0);
  });

  test("a unique drains its Enchanted share of its hit, a minion its minions'", () => {
    const world = spawnWorld('hell');
    const unique = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Burner', mods: ['manahit'] });
    const minion = spawnEnemy(world, 'zombie', 0, 0, { leader: unique, mods: ['manahit'] });
    expect(unique.manaBurn).toBeGreaterThan(minion.manaBurn!);
    expect(minion.manaBurn).toBeGreaterThan(0);
    expect(spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'Not', mods: ['fire'] }).manaBurn).toBeUndefined();
  });
});

describe('Multiple Shots (sub_6FC6DA40)', () => {
  test('two more shots at the ground a subtile either side of her', () => {
    const [left, right] = multishotAngles({ x: 0, y: 0 }, { x: 300, y: 0 }, 0);
    expect(left).toBeCloseTo(-right, 10);
    expect(Math.abs(left)).toBeCloseTo(Math.atan2(16 * Math.SQRT2, 300), 10);
  });
});

describe('Possessed champions (MONSTERUNIQUE_UMod38_Possessed) and experience', () => {
  test('twice a champion\'s life, and a curse takes one as any champion (HOR-9019)', () => {
    const world = spawnWorld();
    const champion = spawnEnemy(world, 'zombie', 0, 0, { rank: 'champion', mods: ['champion'] });
    const possessed = spawnEnemy(world, 'zombie', 0, 0, { rank: 'champion', mods: ['possessed'] });
    expect(possessed.maxLife / champion.maxLife).toBeCloseTo(2, 10);
    expect(possessed.might).toBeCloseTo(champion.might, 10);
    world.grid.insert(possessed);
    curse(world, possessed, 1, 5);
    expect(isCursed(world, possessed)).toBe(true);
    curse(world, champion, 1, 5);
    expect(isCursed(world, champion)).toBe(true);
  });

  test("a unique's minions give five times their monster's experience (UMod4_LevelBonus)", () => {
    const world = spawnWorld();
    const unique = spawnEnemy(world, 'zombie', 0, 0, { rank: 'boss', name: 'U', mods: [] });
    const minion = spawnEnemy(world, 'zombie', 0, 0, { leader: unique });
    const plain = spawnEnemy(world, 'zombie', 0, 0);
    expect(minion.xp / plain.xp).toBe(5);
  });
});

// With the extracted catalog (public/d2; CI has none): monstats' own rows, where the Smith alone has no boss flag.
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json'].every((f) => existsSync(`${D2}${f}`));

describe.skipIf(!extracted)("the quest bosses' life", () => {
  afterAll(() => useMonsterData(null));

  test('Blood Raven, Griswold and the Smith take ×3 of their own life as uniques, where another unique takes ×12 (HOR-3968)', () => {
    const read = (file: string) => JSON.parse(readFileSync(`${D2}${file}`, 'utf8'));
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    expect(monsterType('smith').boss).toBe(false);
    const world = spawnWorld();
    // A unique's life over its plain monster's, against a Zombie unique's ×12 (the rank's own scaling on both).
    const gain = (kind: string) => spawnEnemy(world, kind, 0, 0, { rank: 'boss', name: 'U', mods: [] }).maxLife / spawnEnemy(world, kind, 0, 0).maxLife;
    for (const kind of ['bloodraven', 'griswold', 'smith']) expect((gain(kind) / gain('zombie1')) * 12).toBeCloseTo(3, 6);
  });
});

describe('Fanatic (MONSTERUNIQUE_UMod37_Fanatic, HOR-2864)', () => {
  test("a Fanatic champion attacks at a champion's pace: D2's Fanatic touches no attack rate", () => {
    const world = spawnWorld();
    const champion = spawnEnemy(world, 'zombie', 0, 0, { rank: 'champion', mods: [] });
    const fanatic = spawnEnemy(world, 'zombie', 0, 0, { rank: 'champion', mods: ['fanatic'] });
    expect(fanatic.haste).toBe(champion.haste);
    // Its movement keeps its own ×1.2.
    expect(fanatic.speed / champion.speed).toBeCloseTo(1.2, 10);
  });
});
