import { describe, expect, test } from 'vitest';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import type { Phase } from '../src/game/acts/types.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogAct, CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import {
  actBossHitShare,
  debugDifficulty,
  densityClock,
  DIFFICULTIES,
  DIFFICULTY,
  difficultiesUpTo,
  HIT_SHARE_KEPT,
  hitShare,
  isDifficulty,
  MAX_PLAYERS,
  NORMAL_MAX_PLAYERS,
  monsterClock,
  monsterHitShare,
  nextDifficulty,
  phaseMonsters,
  playersAt,
  playersDamage,
  playersExperience,
  playersLife,
  TAKEN,
  type Difficulty,
} from '../src/game/difficulty.ts';
import { resisted } from '../src/game/combat.ts';
import type { Player, World } from '../src/game/types.ts';

/** The clock fields a World needs here. */
const world = (difficulty: Difficulty, act: number, time: number, actStart: number) => ({ difficulty, act, time, actStart }) as World;

describe('difficulties', () => {
  test('Normal, Nightmare, Hell, each opening the next', () => {
    expect(DIFFICULTIES).toEqual(['normal', 'nightmare', 'hell']);
    expect(nextDifficulty('normal')).toBe('nightmare');
    expect(nextDifficulty('nightmare')).toBe('hell');
    expect(nextDifficulty('hell')).toBeNull();
    expect(difficultiesUpTo('normal')).toEqual(['normal']);
    expect(difficultiesUpTo('hell')).toEqual(['normal', 'nightmare', 'hell']);
  });

  test('isDifficulty takes the three names and nothing else', () => {
    for (const d of DIFFICULTIES) expect(isDifficulty(d)).toBe(true);
    for (const other of ['Hell', '', 'length', '__proto__', 0, 1, null, undefined, {}]) expect(isDifficulty(other)).toBe(false);
  });

  test('?difficulty= by name, any case, or by number', () => {
    // config.ts DEBUG.difficulty, as the page read it (HOR-8172: only where the dev knobs are read).
    const at = (search: string) => debugDifficulty(new URLSearchParams(search).get('difficulty'));
    expect(at('')).toBeNull();
    expect(at('?difficulty=nightmare')).toBe('nightmare');
    expect(at('?difficulty=HELL')).toBe('hell');
    expect(at('?difficulty=0')).toBe('normal');
    expect(at('?difficulty=2')).toBe('hell');
    expect(at('?difficulty=3')).toBeNull();
    expect(at('?difficulty=1.5')).toBeNull();
    expect(at('?difficulty=length')).toBeNull();
  });
});

describe('scaling', () => {
  test("elite life follows monumod.txt's constants on each difficulty", () => {
    // Champions +200/150/100% life, uniques +300/200/100%, their minions +100/75/50%, against Normal's.
    expect(DIFFICULTIES.map((d) => 3 * DIFFICULTY[d].championLife)).toEqual([3, 2.5, 2]);
    expect(DIFFICULTIES.map((d) => 4 * DIFFICULTY[d].uniqueLife)).toEqual([4, 3, 2]);
    expect(DIFFICULTIES.map((d) => 2 * DIFFICULTY[d].minionLife)).toEqual([2, 1.75, 1.5]);
  });

  test("champion kinds by monumod.txt's cpick: the five alike on every difficulty, the Possessed too (HOR-455)", () => {
    for (const d of DIFFICULTIES) {
      const champions = DIFFICULTY[d].champions;
      expect(champions.reduce((sum, [, weight]) => sum + weight, 0)).toBeCloseTo(1, 10);
      expect(champions.map(([kind]) => kind).sort()).toEqual(['berserker', 'champion', 'fanatic', 'ghostly', 'possessed']);
      for (const [, weight] of champions) expect(weight).toBeCloseTo(0.2, 10);
    }
  });

  test("monsters hit for a shrinking share past Act I's levels, by their Normal level on every difficulty", () => {
    for (const level of [1, 5, 10]) expect(monsterHitShare(level)).toBe(1);
    // difficulty.ts's figures: about 80% at level 14, 60% at 21, 40% at 39.
    expect(monsterHitShare(14)).toBeCloseTo(0.8, 1);
    expect(monsterHitShare(21)).toBeCloseTo(0.6, 1);
    expect(monsterHitShare(39)).toBeCloseTo(0.4, 1);
    for (let level = 11; level < 90; level++) expect(monsterHitShare(level + 1)).toBeLessThan(monsterHitShare(level));
  });

  test("Normal's monsters keep HIT_SHARE_KEPT's power of the share; on Nightmare and Hell, fresh or continued, they hit in full (HOR-457, HOR-530)", () => {
    // At 1, the share in full, since phase-2's re-scope; the balance batch tried 0.5 and 1.5 and kept it.
    expect(HIT_SHARE_KEPT).toBe(1);
    for (const level of [5, 14, 21, 39]) {
      expect(hitShare('normal', false, level)).toBeCloseTo(monsterHitShare(level) ** HIT_SHARE_KEPT, 10);
      expect(hitShare("normal", false, level)).toBeCloseTo(monsterHitShare(level), 10);
      expect(hitShare('nightmare', false, level)).toBe(1);
      expect(hitShare('hell', false, level)).toBe(1);
      expect(hitShare('nightmare', true, level)).toBe(1);
      expect(hitShare('hell', true, level)).toBe(1);
    }
  });

  test("monsters go by the acts' own clocks, on every difficulty (HOR-178)", () => {
    for (const d of DIFFICULTIES) {
      // Act III, 40 s of travel and a boss fight later: the clock stands at the act's start until it begins...
      expect(monsterClock(world(d, 2, 1000, 1040))).toBe(2 * ACT_LENGTH);
      // ...runs with it, and stops at its end while the boss is fought.
      expect(monsterClock(world(d, 2, 1100, 1040))).toBe(2 * ACT_LENGTH + 60);
      expect(monsterClock(world(d, 2, 2000, 1040))).toBe(3 * ACT_LENGTH);
    }
  });

  test("D2's /players table: life and experience × (n+1)/2 (MONSTER_GetHpBonus, MONSTER_GetExperienceBonus)", () => {
    // gnHpBonusTable: 0, 50, 100 … 350% for 1 to 8 players.
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(playersLife)).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(playersExperience)).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]);
  });

  test('/players adds 8/128 of damage a player past the first, on Nightmare and Hell only (MonsterMode.cpp)', () => {
    for (let n = 1; n <= 8; n++) expect(playersDamage('normal', n)).toBe(1);
    for (const d of ['nightmare', 'hell'] as const) {
      expect(playersDamage(d, 1)).toBe(1);
      expect(playersDamage(d, 2)).toBe(1.0625);
      expect(playersDamage(d, 8)).toBe(1.4375);
    }
  });

  test("/players steps from 1 to its top by its act's clock alone, on every difficulty (HOR-453)", () => {
    expect(MAX_PLAYERS).toBe(6);
    for (const d of DIFFICULTIES.filter((d) => d !== 'normal')) {
      // A step a minute.
      const at = (seconds: number) => playersAt(world(d, 3, 1150 + seconds, 1150));
      expect(at(0)).toBe(1);
      expect(at(59.9)).toBe(1);
      expect(at(60)).toBe(2);
      expect(at(150)).toBe(3);
      expect(at(ACT_LENGTH - 60)).toBe(6);
      // Its last minute, its boss fight, and before the act begins.
      expect(at(ACT_LENGTH)).toBe(6);
      expect(at(ACT_LENGTH + 400)).toBe(6);
      expect(at(-40)).toBe(1);
      // Every act opens at 1 again: the sawtooth.
      expect(playersAt(world(d, 4, 2000, 2000))).toBe(1);
    }
  });

  test("Normal's /players tops out at 4 (phase-2's re-scope), a step every act's quarter", () => {
    expect(NORMAL_MAX_PLAYERS).toBe(4);
    const at = (seconds: number) => playersAt(world('normal', 3, 1150 + seconds, 1150));
    expect(at(0)).toBe(1);
    expect(at(ACT_LENGTH / 4 - 0.1)).toBe(1);
    expect(at(ACT_LENGTH / 4)).toBe(2);
    expect(at(ACT_LENGTH - 60)).toBe(4);
    expect(at(ACT_LENGTH + 400)).toBe(4);
    expect(playersAt(world('normal', 4, 2000, 2000))).toBe(1);
  });

  test("the field fills by its act's clock alone, as D2's MonDen is the same on every difficulty", () => {
    for (const d of DIFFICULTIES) {
      expect(densityClock(world(d, 3, 1300, 1150))).toBe(150);
      expect(densityClock(world(d, 3, 1100, 1150))).toBe(0);
      expect(densityClock(world(d, 3, 2000, 1150))).toBe(ACT_LENGTH);
    }
  });

  test("an act boss takes D2's share of the hero's life a hit", () => {
    // Andariel (12): about a third of her survivor hit; Baal (60): about a fifth. Lower the higher the level.
    expect(actBossHitShare(12)).toBeCloseTo(0.36, 2);
    expect(actBossHitShare(60)).toBeCloseTo(0.21, 2);
    for (let level = 2; level < 90; level++) expect(actBossHitShare(level + 1)).toBeLessThan(actBossHitShare(level));
  });

  test("on Nightmare and Hell, D2's share there: its hit there over a D2 character's life at its level there", () => {
    // Andariel: level 12 → 49 on Nightmare, her swing 6-19 → 73-90 (6.5×): D2's bite of a character's life is 2.1 times
    // Normal's. Her survivor hit already carries 6.5 to TAKEN's power (damageGain); the share brings the whole to D2's.
    const gain = 6.52 ** TAKEN.damage.nightmare;
    const whole = (actBossHitShare(12, 49, gain) * gain) / actBossHitShare(12);
    expect(whole).toBeCloseTo(2.14, 1);
    // Mephisto: 26 → 59, 1.48×: his bite shrinks to 0.73 of Normal's, though his hit grows.
    const meph = 1.48 ** TAKEN.damage.nightmare;
    expect((actBossHitShare(26, 59, meph) * meph) / actBossHitShare(26)).toBeCloseTo(0.73, 1);
    // With no harder level or damage it's Normal's.
    expect(actBossHitShare(40, 40, 1)).toBe(actBossHitShare(40));
  });

  test("difficultylevels.txt's divisors and monster skill bonus", () => {
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].coldDivisor)).toEqual([1, 2, 4]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].freezeDivisor)).toEqual([1, 2, 4]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].curseDivisor)).toEqual([1, 2, 4]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].resistPenalty)).toEqual([0, -40, -100]);
    expect(DIFFICULTIES.map((d) => DIFFICULTY[d].monsterSkillBonus)).toEqual([0, 3, 7]);
  });
});

describe("monster types take D2's Nightmare and Hell numbers", () => {
  // A hand-written catalog row: Normal's numbers, and D2's (N)/(H) ones at 24× and 58× the life (Andariel's ratios).
  const monster: CatalogMonster = {
    name: 'Test Brute',
    base: 'brute',
    type: 'brute',
    token: 'BR',
    weaponClass: 'HTH',
    level: [10, 40, 70],
    ai: 'Zombie',
    flags: [],
    hp: [90, 110],
    damage: { A1: [8, 12] },
    exp: 180,
    speed: [5, 8],
    group: [2, 3],
    size: 2,
    skills: [],
    missiles: {},
    minions: [],
    sprite: null,
    nightmare: { hp: [2160, 2640], damage: { A1: [128, 192] }, exp: 180_000, resist: { fire: 100, cold: 50 } },
    hell: { hp: [5220, 6380], damage: { A1: [648, 972] }, exp: 1_800_000, resist: { fire: 110, lightning: 100, poison: 99 } },
  };
  const data: D2MonsterData = {
    catalog: { acts: [], superUniques: {}, monsters: { brute1: monster, caster1: { ...monster, damage: {} } }, sounds: {} },
    index: {},
    missiles: {},
  };

  test("Normal's are the catalog's, survivor-scaled", () => {
    useMonsterData(data);
    useDifficulty('normal');
    const type = monsterType('brute1');
    expect(type.lifeGain).toBe(1);
    expect(type.damageGain).toBe(1);
    // bestiary.ts: 4 life a hit point, an experience point for 18 of D2's.
    expect(type.life).toBe(400);
    expect(type.xp).toBe(10);
    expect(type.immune).toEqual([]);
  });

  test("life, damage and experience take a share of D2's jump (difficulty.ts TAKEN)", () => {
    useMonsterData(data);
    useDifficulty('nightmare');
    const nightmare = monsterType('brute1');
    // D2's 24× and 58× life: 4.9× and 4.3× here (HOR-530).
    expect(nightmare.lifeGain).toBeCloseTo(24 ** TAKEN.life.nightmare, 10);
    expect(nightmare.lifeGain).toBeCloseTo(4.9, 1);
    expect(nightmare.life).toBeCloseTo(400 * 24 ** TAKEN.life.nightmare, 6);
    expect(nightmare.damageGain).toBeCloseTo(16 ** TAKEN.damage.nightmare, 10);
    // Experience takes life's share of its own D2 jump (HOR-364): 1,000× and 10,000× here.
    expect(TAKEN.xp).toEqual(TAKEN.life);
    expect(nightmare.xp).toBe(Math.round(10 * 1000 ** TAKEN.xp.nightmare));
    useDifficulty('hell');
    const hell = monsterType('brute1');
    expect(hell.lifeGain).toBeCloseTo(4.3, 1);
    expect(hell.damageGain).toBeCloseTo(81 ** TAKEN.damage.hell, 10);
    expect(hell.xp).toBe(Math.round(10 * 10_000 ** TAKEN.xp.hell));
  });

  test('a monster with no hit of its own scales its damage as its life', () => {
    useMonsterData(data);
    useDifficulty('hell');
    expect(monsterType('caster1').damageGain).toBeCloseTo(58 ** TAKEN.damage.hell, 10);
  });

  test('immune at 100% resistance or more, as D2', () => {
    useMonsterData(data);
    useDifficulty('nightmare');
    expect(monsterType('brute1').immune).toEqual(['fire']);
    useDifficulty('hell');
    expect(monsterType('brute1').immune).toEqual(['fire', 'lightning']);
  });

  test("its resistances are D2's numbers on each difficulty, Normal's from monstats' own Res columns (HOR-449)", () => {
    useMonsterData({ ...data, catalog: { ...data.catalog, monsters: { brute1: { ...monster, resist: { poison: 50 } } } } });
    useDifficulty('normal');
    expect(monsterType('brute1').resists).toEqual({ poison: 50 });
    useDifficulty('nightmare');
    expect(monsterType('brute1').resists).toEqual({ fire: 100, cold: 50 });
    useDifficulty('hell');
    expect(monsterType('brute1').resists).toEqual({ fire: 110, lightning: 100, poison: 99 });
    // An extraction from before HOR-449 has no Normal resistances: none.
    useMonsterData(data);
    useDifficulty('normal');
    expect(monsterType('brute1').resists).toEqual({});
  });

  test("an element on a blow comes at D2's share of it; one that is all the hit, and a skill's own missile, take their own D2 ratio (HOR-178, HOR-412)", () => {
    // A lightning swing whose D2 lightning grows 14× on Nightmare while its swing grows 16×, and a shot (A2) that carries
    // its skill's own damage, 10-15 magic and 9 more a level (a Bone Spirit's), with lightning that is all its element and
    // grows 14× and 40× (a Gloam's bolt grows 14× to its swing's 2.5×).
    const zapper: CatalogMonster = {
      ...monster,
      sprite: 'ZP',
      ai: 'Skeleton',
      elemental: ['A1', 'A2'].map((mode) => ({ mode, type: 'ltng', chance: 100, min: 2, max: 4, duration: 0 })),
      missiles: { A2: 'testspirit' },
      nightmare: { ...monster.nightmare!, elemental: ['A1', 'A2'].map((mode) => ({ mode, type: 'ltng', chance: 100, min: 30, max: 54, duration: 0 })) },
      hell: { ...monster.hell!, elemental: ['A1', 'A2'].map((mode) => ({ mode, type: 'ltng', chance: 100, min: 90, max: 150, duration: 0 })) },
    };
    const zapData = {
      catalog: { acts: [], superUniques: {}, monsters: { zapper1: zapper }, sounds: {} },
      index: { ZP: { A1: {}, A2: {}, WL: {} } },
      missiles: { testspirit: { velocity: 10, range: 20, srcDamage: 0, magic: [10, 15, 9, 9] } },
    } as unknown as D2MonsterData;
    useMonsterData(zapData);
    useDifficulty('normal');
    const normal = monsterType('zapper1');
    const bolt = normal.ranged[0].effect!.damage;
    expect(normal.melee[0].effect!.damage / normal.melee[0].damage).toBeCloseTo(3 / 10, 10);
    const spirit = normal.ranged[0].ownDamage!;
    expect(normal.hardLevel).toBe(10);
    useDifficulty('nightmare');
    const nightmare = monsterType('zapper1');
    expect(nightmare.hardLevel).toBe(40);
    // What it deals is its attack times its might's damageGain (enemies.ts): the swing at D2's 16×, taken to TAKEN's
    // power, its lightning at D2's share of the swing there (42 of 160), the shot's at its own 14×.
    expect(nightmare.melee[0].damage * nightmare.damageGain).toBeCloseTo(normal.melee[0].damage * 16 ** TAKEN.damage.nightmare, 6);
    expect(nightmare.melee[0].effect!.damage / nightmare.melee[0].damage).toBeCloseTo(42 / 160, 10);
    expect(nightmare.ranged[0].effect!.damage * nightmare.damageGain).toBeCloseTo(bolt * 14 ** TAKEN.damage.nightmare, 6);
    // Its skill cast three levels up (MonsterSkillBonus): 12.5 + 27 magic against 12.5.
    expect(nightmare.ranged[0].ownDamage! * nightmare.damageGain).toBeCloseTo(spirit * (39.5 / 12.5) ** TAKEN.damage.nightmare, 6);
    useDifficulty('hell');
    const hell = monsterType('zapper1');
    expect(hell.hardLevel).toBe(70);
    expect(hell.melee[0].effect!.damage / hell.melee[0].damage).toBeCloseTo(120 / 810, 10);
    expect(hell.ranged[0].effect!.damage * hell.damageGain).toBeCloseTo(bolt * 40 ** TAKEN.damage.hell, 6);
    expect(hell.ranged[0].ownDamage! * hell.damageGain).toBeCloseTo(spirit * (75.5 / 12.5) ** TAKEN.damage.hell, 6);
  });

  test('an element D2 gives a monster only on Nightmare and Hell comes there, at its share of the hit (HOR-412)', () => {
    // A Fallen's: no fire on Normal; on Hell 15-22 on a fifth of its 34-68 swings (monstats El1Pct(H), El1MinD(H)).
    const fallen: CatalogMonster = {
      ...monster,
      sprite: 'FA',
      damage: { A1: [1, 2] },
      nightmare: { ...monster.nightmare!, damage: { A1: [13, 27] }, elemental: [{ mode: 'A1', type: 'fire', chance: 10, min: 6, max: 9, duration: 0 }] },
      hell: { ...monster.hell!, damage: { A1: [34, 68] }, elemental: [{ mode: 'A1', type: 'fire', chance: 20, min: 15, max: 22, duration: 0 }] },
    };
    const index = { FA: { A1: {}, WL: {} } };
    useMonsterData({ catalog: { acts: [], superUniques: {}, monsters: { fallen1: fallen }, sounds: {} }, index, missiles: {} } as unknown as D2MonsterData);
    useDifficulty('normal');
    expect(monsterType('fallen1').melee[0].effect).toBeNull();
    useDifficulty('nightmare');
    const nightmare = monsterType('fallen1').melee[0];
    expect(nightmare.effect).toMatchObject({ type: 'fire', chance: 0.1 });
    expect(nightmare.effect!.damage / nightmare.damage).toBeCloseTo(7.5 / 20, 10);
    useDifficulty('hell');
    const hell = monsterType('fallen1').melee[0];
    expect(hell.effect).toMatchObject({ type: 'fire', chance: 0.2 });
    expect(hell.effect!.damage / hell.damage).toBeCloseTo(18.5 / 51, 10);
  });

  test('without the harder numbers it stays as on Normal', () => {
    useMonsterData({ ...data, catalog: { ...data.catalog, monsters: { plain1: { ...monster, nightmare: undefined, hell: undefined } } } });
    useDifficulty('hell');
    const type = monsterType('plain1');
    expect([type.lifeGain, type.damageGain, type.life]).toEqual([1, 1, 400]);
  });
});

describe('phaseMonsters', () => {
  // An Act V area whose Nightmare/Hell roster (nmon) drops two of its Normal monsters and adds four.
  const act: CatalogAct = {
    act: 4,
    monsters: [
      { base: 'imp', id: 'imp1', level: 1, variants: ['imp1', 'imp2'], sprite: null },
      { base: 'horror', id: 'horror1', level: 1, variants: ['horror1'], sprite: null },
      { base: 'siege', id: 'siege1', level: 1, variants: ['siege1'], sprite: null },
      { base: 'golem', id: 'golem2', level: 1, variants: ['golem2'], sprite: null },
      { base: 'witch', id: 'witch2', level: 1, variants: ['witch2'], sprite: null },
      { base: 'mauler', id: 'mauler2', level: 1, variants: ['mauler2'], sprite: null },
    ],
    superUniques: [],
    uniques: [],
    boss: 'baalcrab',
    areas: [
      { name: 'Bloody Foothills', levels: [24, 58, 80], mon: ['imp1', 'horror1', 'siege1'], nmon: ['imp2', 'siege1', 'golem2', 'witch2', 'mauler2'] },
      { name: 'Worldstone Keep Level 1', levels: [39, 65, 85], mon: ['imp1'], nmon: ['imp2'] },
    ],
  };
  const phase = (zone: string | undefined, monsters: Phase['monsters']): Phase => ({ until: 1, zone, monsters });

  test("Normal's phase is as written", () => {
    const p = phase('Bloody Foothills', ['imp1', 'horror1']);
    expect(phaseMonsters(p, act, 'normal')).toBe(p.monsters);
  });

  test("a dropped monster becomes its kind's variant or goes, and the area adds at most two kinds", () => {
    const p = phase('The Bloody Foothills', ['imp1', { id: 'horror1', weight: 2 }, { id: 'siege1', weight: 3 }]);
    expect(phaseMonsters(p, act, 'hell')).toEqual([
      'imp2',
      { id: 'siege1', weight: 3 },
      { id: 'golem2', weight: 0.5 },
      { id: 'witch2', weight: 0.5 },
    ]);
  });

  test("a phase that is mostly not the area's own (a wave) gains nothing", () => {
    const p = phase('Bloody Foothills', ['minion1', 'minion2', 'imp1']);
    expect(phaseMonsters(p, act, 'nightmare')).toEqual(['minion1', 'minion2', 'imp2']);
  });

  test("a zone names its area's first level, and a zone D2 doesn't have stays as written", () => {
    expect(phaseMonsters(phase('Worldstone Keep', ['imp1']), act, 'hell')).toEqual(['imp2']);
    const elsewhere = phase('Tristram', ['imp1']);
    expect(phaseMonsters(elsewhere, act, 'hell')).toBe(elsewhere.monsters);
    const nowhere = phase(undefined, ['imp1']);
    expect(phaseMonsters(nowhere, act, 'hell')).toBe(nowhere.monsters);
  });

  test('a phase is worked out once', () => {
    const p = phase('Bloody Foothills', ['imp1']);
    expect(phaseMonsters(p, act, 'hell')).toBe(phaseMonsters(p, act, 'nightmare'));
  });
});

// Its cold and curse divisors shorten what the hero does to monsters, not what they do to her (HOR-448,
// tests/divisors.test.ts).
describe("difficultylevels.txt's ResistPenalty on the hero (HOR-178)", () => {
  test("the difficulty's ResistPenalty lowers her four resistances before D2's caps, not magic", () => {
    const bare = {} as Player;
    expect(resisted(bare, 'fire', DIFFICULTY.normal.resistPenalty)).toBe(1);
    expect(resisted(bare, 'fire', DIFFICULTY.nightmare.resistPenalty)).toBeCloseTo(1.4, 10);
    expect(resisted(bare, 'lightning', DIFFICULTY.hell.resistPenalty)).toBeCloseTo(2, 10);
    expect(resisted(bare, 'magic', DIFFICULTY.hell.resistPenalty)).toBe(1);
    // 120% fire resistance on Hell is 20% before the cap; 160% is 60%; -100% at the least.
    expect(resisted({ resist: { fire: 120 } } as Player, 'fire', -100)).toBeCloseTo(0.8, 10);
    expect(resisted({ resist: { fire: 160 } } as Player, 'fire', -100)).toBeCloseTo(0.4, 10);
    expect(resisted({ resist: { cold: -50 } } as Player, 'cold', -100)).toBeCloseTo(2, 10);
  });
});
