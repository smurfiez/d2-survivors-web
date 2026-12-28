// HOR-1242: the Summoner's Glacial Spike, Frost Nova and Fire Ball dealt nothing. missiles.txt gives glacialspike,
// frostnova and fireball no damage of their own (D2 deals the skill's, skills.txt's at the caster's level), so the
// attacks came out with ownDamage 0 and no element. D2 casts them at his monstats Sk1lvl-Sk3lvl (6, 5, 5) plus
// difficultylevels.txt's MonsterSkillBonus (0, 3, 7) (D2MOO MonsterMode.cpp), skills.txt's EMin/EMax and their rise a
// level at HitShift 7 there; Glacial Spike freezes for ln34 (Param3 50 frames, Param4 3 more a level), Frost Nova chills
// for ELen 200 frames and ELevLen 25 more a level. The monstats row is D2 1.14d's, by hand.
import { afterEach, describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { DAMAGE_PER_D2, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { shotHit } from '../src/game/enemies.ts';
import { afflict } from '../src/game/playerAfflictions.ts';

afterEach(() => {
  useDifficulty('normal');
  useMonsterData(null);
});

const summoner: CatalogMonster = {
  name: 'The Summoner',
  base: 'summoner',
  type: 'summoner',
  token: 'SU',
  weaponClass: 'HTH',
  level: [18, 55, 80],
  ai: 'Summoner',
  flags: [],
  hp: [82, 110],
  damage: {},
  exp: 1000,
  speed: [0, 0],
  group: [1, 1],
  size: 2,
  skills: [
    { skill: 'Glacial Spike', mode: 'SC', level: 6, missiles: ['glacialspike'] },
    { skill: 'Frost Nova', mode: 'SC', level: 5, missiles: ['frostnova'] },
    { skill: 'Fire Ball', mode: 'SC', level: 5, missiles: ['fireball'] },
  ],
  missiles: {},
  minions: [],
  sprite: 'SU',
  nightmare: { hp: [1500, 2000], damage: {}, exp: 10000 },
  hell: { hp: [6167, 7849], damage: {}, exp: 100000 },
} as unknown as CatalogMonster;

const data = () =>
  ({
    catalog: { acts: [], superUniques: {}, sounds: {}, monsters: { summoner } },
    index: { SU: { NU: 0, WL: 0, SC: 0, GH: 0, DT: 0 } },
    // missiles.txt: none of the three has damage or an element of its own.
    missiles: {
      glacialspike: { velocity: 16, range: 40, srcDamage: 0, pages: [] },
      frostnova: { velocity: 24, range: 14, srcDamage: 0, pages: [] },
      fireball: { velocity: 20, range: 50, srcDamage: 0, pages: [] },
    },
  }) as unknown as D2MonsterData;

/** What each of his spells carries on `difficulty`, before her resistance: missile name to its shot, in D2 points. */
function spells(difficulty: 'normal' | 'nightmare' | 'hell', continued = false) {
  useMonsterData(data());
  useDifficulty(difficulty, continued);
  const type = monsterType('summoner');
  // A continued run's might: his damageGain, at full share and one player.
  return Object.fromEntries(
    type.ranged.map((attack) => {
      const shot = shotHit({ might: type.damageGain, boost: 1 }, attack, attack.damage);
      return [attack.missile, { physical: shot.damage, ...shot.effect, damage: (shot.effect?.damage ?? 0) / DAMAGE_PER_D2 }];
    }),
  );
}

describe("the Summoner's spells deal skills.txt's damage at his level (HOR-1242)", () => {
  test('on Normal at his own levels: a spike 51-61.5 cold, a nova shard 10-14 cold, a fire ball 32-44 fire', () => {
    const s = spells('normal');
    expect(s.glacialspike).toMatchObject({ physical: 0, type: 'cold', freeze: 65 / 25 });
    expect(s.glacialspike.damage).toBeCloseTo((51 + 61.5) / 2, 9);
    expect(s.frostnova).toMatchObject({ physical: 0, type: 'cold', duration: 300 / 25 });
    expect(s.frostnova.damage).toBeCloseTo((10 + 14) / 2, 9);
    expect(s.fireball).toMatchObject({ physical: 0, type: 'fire' });
    expect(s.fireball.damage).toBeCloseTo((32 + 44) / 2, 9);
  });

  test('on a continued Hell, seven levels up: a spike 130-144 cold freezing 3.4 s, a nova shard 28-35.5, a fire ball 97.5-116.5', () => {
    const s = spells('hell', true);
    expect(s.glacialspike.damage).toBeCloseTo((130 + 144) / 2, 9);
    expect(s.glacialspike.freeze).toBeCloseTo(86 / 25, 9);
    expect(s.frostnova.damage).toBeCloseTo((28 + 35.5) / 2, 9);
    expect(s.frostnova.duration).toBeCloseTo(475 / 25, 9);
    expect(s.fireball.damage).toBeCloseTo((97.5 + 116.5) / 2, 9);
  });

  test('a fresh Hell run takes a share of the jump, as every monster there (TAKEN.damage): more than Normal, less than continued', () => {
    const normal = spells('normal');
    const fresh = spells('hell');
    const continued = spells('hell', true);
    for (const missile of ['glacialspike', 'frostnova', 'fireball']) {
      expect(fresh[missile].damage).toBeGreaterThan(normal[missile].damage);
      expect(fresh[missile].damage).toBeLessThan(continued[missile].damage);
    }
  });

  test("his damage ratio is his spike's, not his life's 73", () => {
    useMonsterData(data());
    useDifficulty('hell', true);
    // Glacial Spike at 13 over 6: 137 over 56.25.
    expect(monsterType('summoner').damageGain).toBeCloseTo(137 / 56.25, 9);
  });

  test('a cold hit that freezes chills her for its length, as D2 does a player (HOR-8238), and Cannot Be Frozen keeps it off', () => {
    const world = castWorld('sorceress', []);
    expect(afflict(world, { type: 'cold', damage: 10, duration: 0, freeze: 2 })).toBe(10);
    expect([world.afflictions.frozen, world.afflictions.chill]).toEqual([0, 2]);
    const free = castWorld('sorceress', []);
    free.player.cannotBeFrozen = 1;
    afflict(free, { type: 'cold', damage: 10, duration: 0, freeze: 2 });
    expect([free.afflictions.frozen, free.afflictions.chill]).toEqual([0, 0]);
  });
});
