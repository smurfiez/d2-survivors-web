// What gear's D2 hit properties do to a monster a blow lands on (strikes.ts strike): Life Stolen, Crushing Blow, Deadly
// Strike and Open Wounds, which HOR-227's weapon affixes (Life Stolen) and the uniques (all four) bring; and what the
// monster's D2 Drain and a missile's blow change about them (HOR-229).
import { drawFrom } from './random.ts';
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DRAIN, LIFE_PER_HP, monsterType, useDifficulty, useMonsterData, type MonsterType } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { runTimers } from '../src/game/effects.ts';
import { newPlayer } from '../src/game/player.ts';
import { dmShare } from '../src/game/classes/kit.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import { attackPower, splitHit, type Caster } from '../src/game/combat.ts';
import { critPart, fire, spellStrike, strike, strikeStats, summonCrit, summonStrike } from '../src/game/strikes.ts';
import { CRUSH_KEY, meterCrush, meterDealt } from '../src/game/damageMeter.ts';
import { nameLine } from '../src/game/damageLines.ts';
import { runPace } from '../src/game/leaderboard.ts';
import { RECORD_VERSION, validateRecord } from '../src/leaderboard/record.ts';
import { amazonRun } from './leaderboardFixture.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Element, Enemy, World } from '../src/game/types.ts';

/** A monster with `life` to spare, of `rank`, that nothing about it softens or hardens; `drain` is its monstats Drain. */
function monster(life: number, rank: Enemy['rank'] = 'normal', drain = 100): Enemy {
  return {
    ...{ dead: false, rank, life, maxLife: life, resist: 1, mods: [], hitFlash: 0, chilledFor: 0, mode: 'walk', x: 0, y: 0, radius: 10 },
    type: { immune: [], size: 1, art: 'zombie', undead: false, demon: false, drain },
  } as unknown as Enemy;
}

/** A world of one hero at character level `level`, the blow's element `element`, on `difficulty`. */
function world(element: Element = 'physical', level = 10, difficulty: Difficulty = 'normal'): World {
  const player = newPlayer('barbarian', {} as HeroView);
  player.level = level;
  return {
    ...{ player, element, source: 'test', difficulty, time: 0, timers: [], flashes: [] },
    layer: { addChild: () => {} },
  } as unknown as World;
}

describe('Life Stolen Per Hit', () => {
  test('heals by its share of the physical damage dealt', () => {
    const w = world();
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 1000;
    w.player.life = 100;
    strike(w, monster(10_000), 200);
    // 10% of 200, at half: monsters here have LIFE_PER_HP (4) times D2's life and the hero LIFE_SCALE (2) times.
    expect(w.player.life).toBeCloseTo(110);
  });

  test("steals off no more than the monster's remaining life: overkill gives nothing (HOR-234)", () => {
    const w = world();
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 1000;
    w.player.life = 100;
    const e = monster(10_000);
    e.life = 40;
    // Magic Resistant enough that it lives through the blow (no kill to stage here): it takes 20 of the 200.
    e.resist = 0.1;
    strike(w, e, 200);
    // 10% of the 20 it took, at half (HOR-732: off what the blow takes, as D2's), not of the 200 blow.
    expect(w.player.life).toBeCloseTo(101);
  });

  test("an element's blow steals nothing, and none past the hero's life", () => {
    const w = world('fire');
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 1000;
    w.player.life = 100;
    strike(w, monster(10_000), 200);
    expect(w.player.life).toBe(100);
    const full = world();
    strikeStats(full.player).lifeLeech = 0.5;
    full.player.life = full.player.maxLife;
    strike(full, monster(10_000), 500);
    expect(full.player.life).toBe(full.player.maxLife);
  });
});

describe("Life Stolen goes by the monster's D2 Drain and the difficulty", () => {
  /** What one 200-damage physical blow with 10% Life Stolen heals, on `difficulty`, against a monster of `drain`. */
  function healed(difficulty: Difficulty, drain: number, rank: Enemy['rank'] = 'normal') {
    const w = world('physical', 10, difficulty);
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 1000;
    w.player.life = 100;
    strike(w, monster(10_000, rank, drain), 200);
    return w.player.life - 100;
  }
  // 10% of 200 at half (LIFE_SCALE over LIFE_PER_HP): 10 life where Drain is 100 on Normal.
  const full = 10;

  test("a Zombie's 100/75/50 (monstats Drain, Drain(N), Drain(H)), over DifficultyLevels' LifeStealDivisor 1/2/3", () => {
    expect(healed('normal', 100)).toBeCloseTo(full);
    expect(healed('nightmare', 75)).toBeCloseTo((full * 0.75) / 2);
    expect(healed('hell', 50)).toBeCloseTo((full * 0.5) / 3);
  });

  test("a boss's too: Andariel's 100/66/33", () => {
    expect(healed('normal', 100, 'actBoss')).toBeCloseTo(full);
    expect(healed('nightmare', 66, 'actBoss')).toBeCloseTo((full * 0.66) / 2);
    expect(healed('hell', 33, 'actBoss')).toBeCloseTo((full * 0.33) / 3);
  });

  test('none from a monster of Drain 0 (a Skeleton; Mephisto on Nightmare and Hell)', () => {
    expect(healed('normal', 0)).toBe(0);
    expect(healed('hell', 0, 'actBoss')).toBe(0);
  });
});

describe("a monster type's Drain comes from the catalog, else D2's 100", () => {
  const row: CatalogMonster = {
    ...{ name: 'Test Zombie', base: 'zombie1', type: 'zombie', token: 'ZM', weaponClass: 'HTH', level: [1, 37, 68], ai: 'Zombie' },
    ...{ flags: ['undead'], hp: [8, 10], damage: { A1: [2, 3] }, exp: 10, speed: [1, 2], group: [3, 5], size: 2, skills: [], missiles: {} },
    ...{ minions: [], sprite: null },
    nightmare: { hp: [80, 100], damage: { A1: [20, 30] }, exp: 100 },
    hell: { hp: [160, 200], damage: { A1: [40, 60] }, exp: 200 },
  };
  const data = (zombie: CatalogMonster): D2MonsterData => ({
    catalog: { acts: [], superUniques: {}, monsters: { zombie1: zombie }, sounds: {} },
    index: {},
    missiles: {},
  });
  const drains = () =>
    (['normal', 'nightmare', 'hell'] as const).map((d) => {
      useDifficulty(d);
      return monsterType('zombie1').drain;
    });
  afterEach(() => {
    useMonsterData(null);
    useDifficulty('normal');
  });

  test("an extraction that read monstats' Drain columns: the difficulty's own", () => {
    // monstats.txt zombie1: Drain 100, Drain(N) 75, Drain(H) 50.
    const zombie = { ...row, drain: 100, nightmare: { ...row.nightmare!, drain: 75 }, hell: { ...row.hell!, drain: 50 } };
    useMonsterData(data(zombie));
    expect(drains()).toEqual([100, 75, 50]);
    // A blank Drain(H) (Diablo's) is extracted as 0: no leech.
    useMonsterData(data({ ...zombie, hell: { ...row.hell!, drain: 0 } }));
    expect(drains()).toEqual([100, 75, 0]);
  });

  test('an extraction from before it was read, and the hand-tuned stand-ins: 100 on every difficulty', () => {
    expect(DRAIN).toBe(100);
    useMonsterData(data(row));
    expect(drains()).toEqual([100, 100, 100]);
    useMonsterData(null);
    expect(drains()).toEqual([100, 100, 100]);
  });

  test('Life Stolen off a type from an old extraction still takes the difficulty divisor', () => {
    useMonsterData(data(row));
    useDifficulty('hell');
    const type: MonsterType = monsterType('zombie1');
    const w = world('physical', 10, 'hell');
    strikeStats(w.player).lifeLeech = 0.1;
    w.player.maxLife = 1000;
    w.player.life = 100;
    strike(w, { ...monster(10_000), type }, 200);
    expect(w.player.life).toBeCloseTo(100 + 10 / 3);
  });
});

describe('Crushing Blow', () => {
  test("takes a quarter of a monster's current life, an eighth of a boss's", () => {
    for (const [rank, share] of [
      ['normal', 1 / 4],
      ['champion', 1 / 4],
      ['boss', 1 / 8],
      ['actBoss', 1 / 8],
    ] as const) {
      const w = world();
      strikeStats(w.player).crushingBlow = 1;
      const e = monster(8000, rank);
      e.life = 4000;
      strike(w, e, 0);
      expect(e.life, rank).toBeCloseTo(4000 * (1 - share));
    }
  });

  test("a missile's takes half: an eighth of a monster's life, a sixteenth of a boss's, on every difficulty", () => {
    for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
      for (const [rank, share] of [
        ['normal', 1 / 8],
        ['champion', 1 / 8],
        ['boss', 1 / 16],
        ['actBoss', 1 / 16],
      ] as const) {
        const w = world('physical', 10, difficulty);
        strikeStats(w.player).crushingBlow = 1;
        const e = monster(8000, rank);
        e.life = 4000;
        strike(w, e, 0, 0, true);
        expect(e.life, `${difficulty} ${rank}`).toBeCloseTo(4000 * (1 - share));
      }
    }
  });

  test("fire()'s projectiles strike as missiles", () => {
    const w = world();
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(8000);
    Object.assign(w, {
      projectiles: [],
      art: { missiles: {}, projectiles: { default: Texture.EMPTY } },
      grid: { query: (_x: number, _y: number, _r: number, fn: (e: Enemy) => void) => fn(e) },
    });
    const arrow = fire(w, 'arrow', 0, 0, 0, 300, { damage: 1, radius: 5, life: 1 });
    arrow.onFly!(w, arrow, 0.016);
    // An eighth of its 8000, and the arrow's 1.
    expect(e.life).toBeCloseTo(8000 - 1000 - 1);
  });

  test('on physical blows only, at its chance', () => {
    const w = world('cold');
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(4000);
    strike(w, e, 0);
    expect(e.life).toBe(4000);
    const never = world();
    strikeStats(never.player).crushingBlow = 0;
    const f = monster(4000);
    strike(never, f, 0);
    expect(f.life).toBe(4000);
  });
});

describe("Crushing Blow's line on the damage meter (HOR-3152)", () => {
  const dealt = (w: World, key: string) => w.meter?.sources.get(key)?.damage ?? 0;

  test("the life a crush takes is Crushing Blow's, and the skill keeps only its blow's", () => {
    const w = world();
    w.source = 'whirlwind';
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(8000);
    strike(w, e, 100);
    // The blow's 100, then a quarter of the 8000 it had.
    expect(e.life).toBeCloseTo(8000 - 100 - 2000);
    expect(dealt(w, 'whirlwind')).toBeCloseTo(100);
    expect(dealt(w, CRUSH_KEY)).toBeCloseTo(2000);
    expect(dealt(w, 'whirlwind') + dealt(w, CRUSH_KEY)).toBeCloseTo(8000 - e.life);
    expect(nameLine(CRUSH_KEY)).toEqual({ name: 'Crushing Blow', color: 'white' });
  });

  test('on a killing blow the blow takes its part first, the crush the rest of the life the monster had', () => {
    const w = world();
    w.source = 'whirlwind';
    // A blow of 100 carrying a crush of 30 (strike's mark) on a monster of 120: the meter's part, as the kill needs a
    // whole world.
    meterCrush(30 / 130);
    meterDealt(w, monster(120), 130);
    expect(dealt(w, 'whirlwind')).toBeCloseTo(100);
    expect(dealt(w, CRUSH_KEY)).toBeCloseTo(20);
  });

  test("the mercenary's crushes stay his, and an act boss's crush counts for One Tree by the skill that struck", () => {
    const merc = world();
    merc.merc = { player: merc.player, standing: true } as World['merc'];
    strikeStats(merc.player).crushingBlow = 1;
    strike(merc, monster(8000), 100);
    expect(dealt(merc, 'merc')).toBeCloseTo(2100);
    expect(dealt(merc, CRUSH_KEY)).toBe(0);

    const w = world();
    w.source = 'whirlwind';
    const boss = new Map<string, number>();
    w.quests = { bossDealt: (key: string, n: number) => boss.set(key, (boss.get(key) ?? 0) + n) } as unknown as World['quests'];
    strikeStats(w.player).crushingBlow = 1;
    strike(w, monster(8000, 'actBoss'), 100);
    expect(dealt(w, CRUSH_KEY)).toBeCloseTo(1000);
    expect([...boss]).toEqual([['whirlwind', 1100]]);
  });

  test("a blow with no crush is all the skill's, the hit after a crush too", () => {
    const w = world();
    w.source = 'whirlwind';
    const s = strikeStats(w.player);
    s.crushingBlow = 1;
    strike(w, monster(8000), 100);
    s.crushingBlow = 0;
    strike(w, monster(8000), 100);
    expect(dealt(w, 'whirlwind')).toBeCloseTo(200);
    expect(dealt(w, CRUSH_KEY)).toBeCloseTo(2000);
  });

  test("the run's record carries it as a source of its own, and the service takes it", () => {
    const w = world();
    w.source = 'whirlwind';
    strikeStats(w.player).crushingBlow = 1;
    const e = monster(1_000_000);
    for (let i = 0; i < 4; i++) strike(w, e, 1000);
    const pace = runPace({ kills: 0, time: 60, meter: w.meter });
    const crushed = Math.floor(dealt(w, CRUSH_KEY));
    expect(crushed).toBeGreaterThan(500_000);
    expect(dealt(w, 'whirlwind')).toBeCloseTo(4000, 6);
    expect(pace.sources).toEqual([
      [CRUSH_KEY, crushed],
      ['whirlwind', Math.floor(dealt(w, 'whirlwind'))],
    ]);
    const record = validateRecord(amazonRun({ v: RECORD_VERSION, pace }));
    expect(record).not.toHaveProperty('error');
    expect(record).toHaveProperty('pace.sources', pace.sources);
  });
});

describe('Deadly Strike', () => {
  test("doubles the blow's damage, as this game's critical strike does", () => {
    const w = world();
    strikeStats(w.player).crit = 1;
    const e = monster(10_000);
    strike(w, e, 300);
    expect(e.life).toBe(10_000 - 600);
    const plain = world();
    const f = monster(10_000);
    strike(plain, f, 300);
    expect(f.life).toBe(10_000 - 300);
  });
});

// HOR-4161: D2 1.14d rolls Critical Strike, then Deadly Strike, on an attack's physical damage, and doubles that alone.
// Crits doubled the whole hit before: a blow's elements, an element's spell, the hero's gear on the Valkyrie's thrusts.
describe("a critical strike doubles a hit's physical part alone (strikes.ts critPart)", () => {
  /** What `e` took from one 300 `strike` in `w` with every crit on, and with none. */
  function struck(make: () => World, blow = false) {
    const crit = make();
    Object.assign(strikeStats(crit.player), { crit: 1, deadly: 1 });
    const e = monster(10_000);
    strike(crit, e, 300, 0, false, blow);
    const plain = make();
    const f = monster(10_000);
    strike(plain, f, 300, 0, false, blow);
    return { crit: 10_000 - e.life, plain: 10_000 - f.life, glints: crit.flashes.length };
  }
  /** A world whose hit is a weapon skill's: `source` one whose damage reads attackPower (combat.ts weaponSkill, weaponBlows.ts). */
  function weaponWorld(element: Element = 'physical', source = 'frenzy') {
    const w = world(element);
    w.source = source;
    attackPower({ player: w.player, synergy: 1, source } as Caster, element);
    return w;
  }

  test("a weapon blow's gear elements (Player.weaponElements) don't double: a quarter fire, three quarters doubled", () => {
    const { crit, plain } = struck(() => {
      const w = weaponWorld();
      w.player.weaponElements = { fire: 0.25 };
      return w;
    });
    expect(crit / plain).toBeCloseTo(1.75, 9);
  });

  test("Flame Edge's half fire (a skill modifier's conversion) doesn't double; the half left physical does", () => {
    const { crit, plain } = struck(() => {
      const w = weaponWorld();
      w.player.skillMods = { frenzy: 'flameEdge' };
      return w;
    });
    expect(crit / plain).toBeCloseTo(1.5, 9);
  });

  test('a hit of an element with no physical part never crits, nor shows the glint', () => {
    const { crit, plain, glints } = struck(() => world('cold'));
    expect(crit).toBe(plain);
    expect(glints).toBe(0);
  });

  test("Fire Arrow's bow shot (combat.ts splitHit's physical share) doubles, its fire doesn't", () => {
    const { crit, plain } = struck(() => {
      const w = weaponWorld('fire', 'fireArrowTest');
      splitHit(w, 'fireArrowTest', { physical: 0.2 });
      return w;
    }, true);
    expect(crit / plain).toBeCloseTo(1.2, 9);
  });

  test("a weapon skill's own blow of another element (Power Strike's thrust, Berserk's swing) doubles: D2's carries the weapon's physical damage", () => {
    const { crit, plain } = struck(() => weaponWorld('lightning', 'powerStrike'), true);
    expect(crit / plain).toBeCloseTo(2, 9);
    // What spreads from it is no blow, and has none.
    const spread = struck(() => weaponWorld('lightning', 'powerStrike'));
    expect(spread.crit).toBe(spread.plain);
  });

  test('critPart reads the same parts strike() doubles', () => {
    const w = weaponWorld();
    w.player.weaponElements = { lightning: 0.2, magic: 0.2 };
    w.player.skillMods = { frenzy: 'flameEdge' };
    expect(critPart(w)).toBeCloseTo(0.3, 9);
    expect(critPart(world('fire'))).toBe(0);
  });
});

describe("spells don't crit (strikes.ts spellStrike, HOR-4161)", () => {
  test("the Druid's fire spells' physical part takes no crit, Deadly Strike or Attack Rating", () => {
    const w = world();
    Object.assign(strikeStats(w.player), { crit: 1, deadly: 1, undeadCrit: 1, demonCrit: 1 });
    const e = monster(10_000);
    spellStrike(w, e, 300);
    expect(e.life).toBe(10_000 - 300);
    expect(w.flashes.length).toBe(0);
  });
});

describe("a summon crits from its own source alone (strikes.ts summonStrike, HOR-4161)", () => {
  afterEach(() => vi.restoreAllMocks());

  test("never the hero's gear: crit, Deadly Strike and Attack Rating at their most", () => {
    const w = world();
    Object.assign(strikeStats(w.player), { crit: 1, deadly: 1, undeadCrit: 1, demonCrit: 1 });
    drawFrom(Math.random).mockReturnValue(0);
    const e = monster(10_000);
    summonStrike(w, e, 300);
    expect(e.life).toBe(10_000 - 300);
  });

  test("the Amazon's Critical Strike, at her level of it (amazon.ts CRIT_CHANCE)", () => {
    const w = world();
    w.player.passiveLevels = { criticalStrike: 1 };
    // Its level 1 is 5% to 80%'s first step (kit.ts dmShare): a roll under it doubles the blow.
    expect(summonCrit(w.player)).toBeCloseTo(dmShare(5, 80)(1), 9);
    drawFrom(Math.random).mockReturnValue(summonCrit(w.player) - 0.001);
    const e = monster(10_000);
    summonStrike(w, e, 300);
    expect(e.life).toBe(10_000 - 600);
    drawFrom(Math.random).mockReturnValue(summonCrit(w.player) + 0.001);
    const f = monster(10_000);
    summonStrike(w, f, 300);
    expect(f.life).toBe(10_000 - 300);
  });

  test("and the Amazon's passive adds the same chance to her own crit", () => {
    const p = newPlayer('amazon', {} as HeroView);
    const before = strikeStats(p).crit;
    PASSIVES.criticalStrike.apply(p, 3, 0);
    expect(strikeStats(p).crit - before).toBeCloseTo(summonCrit({ passiveLevels: { criticalStrike: 3 } }), 9);
  });
});

describe('Open Wounds', () => {
  /** The bleed a monster of `rank` takes over `seconds`, from one blow by a hero of character level `level`. */
  function bled(rank: Enemy['rank'], level: number, seconds: number) {
    const w = world('physical', level);
    strikeStats(w.player).openWounds = 1;
    const e = monster(1_000_000, rank);
    strike(w, e, 0);
    for (let t = 0; t <= seconds * 10; t++) {
      w.time = t / 10;
      runTimers(w);
    }
    return 1_000_000 - e.life;
  }
  // D2 1.10's bleed a frame, in 256ths of a point, at character level 10: 9·10 + 31.
  const perSecond = ((9 * 10 + 31) * 25 * LIFE_PER_HP) / 256;

  test("bleeds the monster for 8 seconds at D2's rate for the hero's level, half on a boss", () => {
    expect(bled('normal', 10, 20)).toBeCloseTo(perSecond * 8, 0);
    expect(bled('boss', 10, 20)).toBeCloseTo((perSecond * 8) / 2, 0);
  });

  test('more at a higher level, and not past its 8 seconds', () => {
    expect(bled('normal', 40, 20)).toBeGreaterThan(bled('normal', 10, 20));
    expect(bled('normal', 10, 4)).toBeCloseTo(perSecond * 4, 0);
  });
});
