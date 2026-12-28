// The 2026-10-19 combat audit's checks (docs/audits/2026-10-19-combat.md). Each test pins what main does today against
// D2 1.14's rule, with its source: a `test.fails` holds D2's expectation until its Linear issue's fix lands, then turns
// into a plain test.
import { drawFrom } from './random.ts';
import { Container, Texture } from 'pixi.js';
import { attackFor, build, castFor, castOnce, castWorld, dummy, measure, slain, type Dummy } from './castWorld.ts';
import { spawnEnemy } from '../src/game/enemies.ts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attackPower, blowElements, damageEnemy, damageShare, takeHit } from '../src/game/combat.ts';
import { scare, updateAfflictions } from '../src/game/afflictions.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { wearAuras } from '../src/game/classes/paladin.ts';
import { MASTERY_DAMAGE_SHARE, masteryDamage } from '../src/game/classes/sorceress.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { synergyBonus } from '../src/game/skills.ts';
import { CONTINUED_PLAYERS, playersAt, playersLife } from '../src/game/difficulty.ts';
import { strike, strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { runTimers, spendRemains } from '../src/game/effects.ts';
import { updateHostileMissiles } from '../src/game/monsterMissiles.ts';
import { newPlayer } from '../src/game/player.ts';
import { newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import { modResists } from '../src/game/randomUniques.ts';
import { PASSIVES, syncPassives } from '../src/game/upgrades.ts';
import { power } from '../src/game/combat.ts';
import { resistance } from '../src/game/combat.ts';
import type { Corpse, Element, Enemy, World } from '../src/game/types.ts';

afterEach(() => vi.restoreAllMocks());

/** A hero (a Sorceress) at the origin with a deep life pool, in a world whose monster missiles have `info`. */
function world(): World {
  const player = newPlayer('sorceress', {} as HeroView);
  player.maxLife = player.life = 1e6;
  player.level = 60;
  return {
    difficulty: 'hell',
    element: null,
    source: null,
    synergy: 1,
    time: 10,
    player,
    enemies: [],
    hostiles: [],
    missiles: [],
    flashes: [],
    timers: [],
    events: [],
    afflictions: newPlayerAfflictions(),
    layer: new Container(),
    art: { missiles: {}, projectiles: { default: Texture.EMPTY }, summons: {}, anims: {} },
    monsters: {
      hold() {},
      // missiles.txt's lightunique (EType ltng) and coldunique (EType cold): no art, no sounds.
      missileInfo: (name: string) => ({ name, velocity: 12, range: 30, pages: [], element: name === 'coldunique' ? 'cold' : 'ltng', srcDamage: 0 }),
    },
  } as unknown as World;
}

/** A unique of D2 rank 'boss' with `mods`, standing on the hero. */
function unique(mods: string[]): Enemy {
  return {
    ...{ dead: false, rank: 'boss', life: 1e6, maxLife: 1e6, resist: 1, mods, hitFlash: 0, chilledFor: 0, mode: 'walk', x: 0, y: 0, radius: 10 },
    might: 10,
    // A Hell unique of D2 level 84 and 3,000 life (enemies.ts spawnEnemy), at a D2 point's 3.
    enchanted: { level: 84, point: 3, life: 3000 },
    sprite: { destroy() {}, position: { set() {} } },
    type: { immune: [], resists: {}, size: 1, art: 'zombie', undead: false, demon: false, drain: 100, soundTiming: null },
  } as unknown as Enemy;
}

/** What the hero loses to every monster missile in flight, each moved onto her. */
function landAll(w: World) {
  const before = w.player.life;
  for (const m of w.hostiles) {
    m.x = w.player.x;
    m.y = w.player.y;
    m.vx = m.vy = 0;
  }
  updateHostileMissiles(w, 1 / 60);
  return before - w.player.life;
}

describe("Lightning Enchanted's charged bolts and Cold Enchanted's frost nova (missiles.txt lightunique, coldunique)", () => {
  /** What a Lightning Enchanted unique's burst takes off a hero with `resist`% lightning resistance and `dr`% Damage Reduced. */
  function boltsTaken(resist: number, dr: number) {
    drawFrom(Math.random).mockReturnValue(0.5);
    const w = world();
    w.player.resist = { lightning: resist };
    w.player.damageReduced = dr;
    // A hit on it lets out its bolts (combat.ts chargedBolts).
    w.element = 'fire';
    damageEnemy(w, unique(['lightning']), 1);
    w.element = null;
    expect(w.hostiles.length).toBeGreaterThan(0);
    return landAll(w);
  }

  test("D2: lightunique is EType ltng with no physical damage, so 75% lightning resistance takes three quarters off (in Hell's -100, its 75 is -25)", () => {
    // Hell: 75 - 100 = -25 resistance, 1.25 of the bolt; none: -100, twice it.
    expect(boltsTaken(0, 0)).toBeGreaterThan(0);
    expect(boltsTaken(75, 0) / boltsTaken(0, 0)).toBeCloseTo(1.25 / 2, 3);
  });

  test('HOR-1004: Damage Reduced, physical alone, leaves the bolts whole', () => {
    expect(boltsTaken(0, 50)).toBeCloseTo(boltsTaken(0, 0), 6);
  });

  /** What a Cold Enchanted unique's death nova takes off a hero with `resist`% cold resistance and `dr`% Damage Reduced. */
  function novaTaken(resist: number, dr: number) {
    const w = world();
    w.player.resist = { cold: resist };
    w.player.damageReduced = dr;
    w.element = 'fire';
    // Summoned, so its death stops short of the gem and the drops (combat.ts kill), after its burst.
    damageEnemy(w, Object.assign(unique(['cold']), { summoned: true }), 1e7);
    w.element = null;
    expect(w.hostiles.length).toBeGreaterThan(0);
    return landAll(w);
  }

  test('D2: coldunique is EType cold with no physical damage, so cold resistance cuts it and Damage Reduced does not', () => {
    expect(novaTaken(0, 0)).toBeGreaterThan(0);
    expect(novaTaken(75, 0) / novaTaken(0, 0)).toBeCloseTo(1.25 / 2, 3);
    expect(novaTaken(0, 50)).toBeCloseTo(novaTaken(0, 0), 6);
  });
});

describe("Crushing Blow at D2's /players (SKILLITEM_EventFunc16_CrushingBlow)", () => {
  /**
   * What a Crushing Blow takes off a `rank` monster of `life` spawned at /players `players` (Enemy.toughness, enemies.ts
   * lifeScale: its life is already playersLife(players) times its own), the blow itself dealing nothing.
   */
  function crush(rank: Enemy['rank'], life: number, players: number) {
    drawFrom(Math.random).mockReturnValue(0);
    const w = world();
    w.difficulty = 'normal';
    w.element = 'physical';
    strikeStats(w.player).crushingBlow = 1;
    const e = Object.assign(unique([]), { rank, life, maxLife: life, toughness: playersLife(players) });
    strike(w, e, 0);
    return life - e.life;
  }

  test("a continued run's field stands at D2's /players 8, its life 4.5 times its own (gnHpBonusTable's +350%)", () => {
    expect(playersAt({ difficulty: 'hell', time: 0, actStart: 0, terror: null, pastBaal: 1 } as unknown as World)).toBe(CONTINUED_PLAYERS);
    expect(playersLife(CONTINUED_PLAYERS)).toBe(4.5);
  });

  test("D2: the divisor grows with the monster's hit point bonus for /players (4 + 4 × 350% at 8), so the blow takes the same share of its own life (HOR-1006): MATCHES", () => {
    // D2MOO: nDivisor += nDivisor × MONSTER_GetHpBonus(nPlayerCount) / 100: 4 × 4.5 = 18 at /players 8.
    expect(crush('normal', 18_000, 8)).toBeCloseTo(18_000 / 18, 6);
    expect(crush('champion', 18_000, 1)).toBeCloseTo(18_000 / 4, 6);
  });
});

describe('Open Wounds (SKILLITEM_EventFunc15_OpenWounds): a -hpregen state, which no resistance cuts', () => {
  /** What 8 s of Open Wounds' bleed takes off a normal monster of `physical`% physical resistance, the blow itself nothing. */
  function bled(physical: number) {
    drawFrom(Math.random).mockReturnValue(0);
    const w = world();
    w.difficulty = 'normal';
    w.element = 'physical';
    w.source = 'test';
    strikeStats(w.player).openWounds = 1;
    const e = Object.assign(unique([]), { rank: 'normal', type: { ...unique([]).type, resists: { physical } } });
    const life = e.life;
    strike(w, e, 0);
    w.element = null;
    w.source = null;
    for (let t = 0; t < 9; t += 0.25) {
      w.time += 0.25;
      runTimers(w);
    }
    return life - e.life;
  }

  test("HOR-1009: a level-60 hero's bleed takes 4,316 off a normal monster in 8 s (D2's 1,381/256 a frame at level 60, here 4 to its point)", () => {
    expect(bled(0)).toBeCloseTo(((36 * 60 - 779) * 25 * 4) / 256 / 2 * 16, 6);
  });

  test("D2: the bleed is the state's negative life regeneration (STAT_HPREGEN), so physical resistance and immunity don't touch it", () => {
    expect(bled(0)).toBeGreaterThan(0);
    expect(bled(50)).toBeCloseTo(bled(0), 6);
    expect(bled(100)).toBeCloseTo(bled(0), 6);
  });

  test('HOR-1009: nor does a weapon blow\'s added lightning split it, and a tick does not flash the monster', () => {
    drawFrom(Math.random).mockReturnValue(0);
    const w = world();
    w.difficulty = 'normal';
    w.element = 'physical';
    w.source = 'attack';
    attackPower(w, 'physical');
    w.player.weaponElements = { lightning: 0.5 };
    strikeStats(w.player).openWounds = 1;
    const e = Object.assign(unique([]), { rank: 'normal', type: { ...unique([]).type, resists: { lightning: 100 } } });
    const life = e.life;
    strike(w, e, 0);
    w.element = null;
    w.source = null;
    e.hitFlash = 0;
    w.time += 0.5;
    runTimers(w);
    expect(life - e.life).toBeCloseTo(((36 * 60 - 779) * 25 * 4) / 256 / 2, 6);
    expect(e.hitFlash).toBe(0);
  });
});

describe('Magic Resistant (MONSTERUNIQUE_UMod8_Resistant, case 8): +40 to cold, fire and lightning still under 100', () => {
  // HOR-1010: fixed. It added its 40 to an immunity too (a Hell Frozen Horror's cold 120 became 160), which Conviction at
  // a fifth (-30) then left at 130, still immune.
  test('D2: an element at 100 or more is left as it is (nColdResist < 100 ...)', () => {
    expect(modResists({ cold: 120, fire: 0, lightning: 0 }, ['resist'])).toEqual({ cold: 120, fire: 40, lightning: 40 });
  });

  test('so Conviction at a fifth (-150 / 5 = -30) breaks it as D2 does: 120 - 30 = 90', () => {
    const w = world();
    const e = Object.assign(unique([]), { resists: modResists({ cold: 120 }, ['resist'])!, lowered: { aura: { by: { cold: 150 }, until: 99 } } });
    expect(resistance(w, e, 'cold')).toBe(90);
  });
});

describe("A monster's Amplify Damage and Decrepify on the hero (SUNITDMG_ApplyResistancesAndAbsorb, the Dam row)", () => {
  /** What a 100-point physical hit takes off a hero of `dr`% Damage Reduced under `curse`. */
  function taken(dr: number, curse: 'amplify' | 'decrepify' | null) {
    const w = world();
    w.player.damageReduced = dr;
    if (curse) w.afflictions[curse] = 5;
    const before = w.player.life;
    takeHit(w, 100, true);
    return before - w.player.life;
  }

  // HOR-1012: fixed. The curse multiplied what Damage Reduced left: 50% DR took 100 under Amplify, 75 under Decrepify.
  test("D2: the curse's -100 (Decrepify's -50) joins her damageresist before its 50 cap: 50 - 100 = -50, so 150; Decrepify 100", () => {
    expect(taken(50, null)).toBeCloseTo(50, 6);
    expect(taken(50, 'amplify')).toBeCloseTo(150, 6);
    expect(taken(50, 'decrepify')).toBeCloseTo(100, 6);
    expect(taken(0, 'amplify')).toBeCloseTo(200, 6);
  });

  test("gear's Damage Reduced past the cap still counts against a curse: 80 - 100 = -20, 120; never past -100", () => {
    expect(taken(80, 'amplify')).toBeCloseTo(120, 6);
    expect(taken(80, 'decrepify')).toBeCloseTo(70, 6);
    expect(taken(0, 'amplify')).toBeCloseTo(200, 6);
  });
});

describe('Life Stolen off a weapon blow with added elemental damage (SUNITDMG_ExecuteEvents leeches dwPhysDamage alone)', () => {
  /** What a 1000-point blow heals at 10% Life Stolen, half of it the weapon's added lightning (Player.weaponElements). */
  function leeched(lightningShare: number) {
    drawFrom(Math.random).mockReturnValue(0.99);
    const w = world();
    w.difficulty = 'normal';
    w.element = 'physical';
    w.source = 'attack';
    // A weapon skill reads attackPower, which marks its source's physical hits as weapon blows (HOR-693).
    attackPower(w, 'physical');
    if (lightningShare > 0) w.player.weaponElements = { lightning: lightningShare };
    w.player.life = 1;
    strikeStats(w.player).lifeLeech = 0.1;
    strike(w, Object.assign(unique([]), { rank: 'normal' }), 1000);
    return w.player.life - 1;
  }

  // HOR-1013: fixed. The lightning half of the blow leeched as if it were physical.
  test('D2: only the physical part leeches, so half the blow lightning leeches half as much', () => {
    expect(leeched(0)).toBeGreaterThan(0);
    expect(leeched(0.5)).toBeCloseTo(leeched(0) / 2, 6);
  });
});

describe("The champion types (monumod.txt cpick): Berserker's and Ghostly's D2 traits (MONSTERUNIQUE_UMod39_Berserk, UMod36_Ghostly)", () => {
  /** castWorld with what spawnEnemy reads, as tests/elites.test.ts builds it. */
  function spawnWorld() {
    const w = castWorld('sorceress', []);
    return Object.assign(w, {
      layer: new Container(),
      monsters: { anims: () => null, hold() {} },
      art: { ...w.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
    }) as unknown as World;
  }
  const champion = (mods: string[]) => spawnEnemy(spawnWorld(), 'zombie', 0, 0, { rank: 'champion', mods });

  // HOR-1007: fixed. A Berserker had a champion's life and +60% damage; a Ghostly took a physical blow whole and walked
  // at 0.8 of a champion's pace.
  test("D2: a Berserker keeps a quarter of its life (MONSTERUNIQUE_CalculatePercentage(nMaxHp, -75, 100)) and hits 1.85 a champion's", () => {
    const plain = champion([]);
    const berserker = champion(['berserker']);
    expect(berserker.maxLife / plain.maxLife).toBeCloseTo(0.25, 10);
    // +300% × ChampionDamageBonus (90, 75, 66) over a champion's +100% × it: 1.95, 1.86, 1.80.
    expect(berserker.might / plain.might).toBeCloseTo(1.85, 10);
    // It never calls UMod16_Champion: its monster's pace, not a champion's +20%.
    expect(berserker.speed / plain.speed).toBeCloseTo(1 / 1.15, 10);
  });

  test('D2: a Ghostly champion resists 80% of physical damage (STAT_DAMAGERESIST 80) and keeps its pace (UMod16 returns for nUMod 36)', () => {
    const plain = champion([]);
    const ghostly = champion(['ghostly']);
    expect(damageShare(world(), ghostly, 'physical')).toBeCloseTo(0.2, 10);
    expect(ghostly.speed / plain.speed).toBeCloseTo(1 / 1.15, 10);
    expect(ghostly.maxLife / plain.maxLife).toBeCloseTo(1, 10);
  });
});

describe("Cold Mastery (skills.txt passive_cold_pierce, ln(20, 5)): -% to enemy cold resistance, and +% cold damage on Fire Mastery's curve (HOR-7534)", () => {
  /** What a 100-point cold hit deals to a monster of `resist`% cold resistance, with Cold Mastery at card level `level`. */
  function coldHit(level: number, resist: number) {
    const w = world();
    PASSIVES.coldMastery.apply(w.player, level, 0);
    w.element = 'cold';
    const e = Object.assign(unique([]), { rank: 'normal', type: { ...unique([]).type, resists: { cold: resist } } });
    const life = e.life;
    damageEnemy(w, e, 100 * power(w, 'cold'));
    return life - e.life;
  }

  test("D2's pierce at D2 level 20 (the card's 5) is 20 + 5 × 19 = 115; here a quarter of it (HOR-2408), 29, so 75% becomes 46%: 54; and its +% cold damage on Fire Mastery's curve (HOR-7534) on top", () => {
    expect(masteryDamage('cold', 5)).toBe(Math.round(MASTERY_DAMAGE_SHARE * (30 + 7 * 19)));
    expect(coldHit(5, 75)).toBeCloseTo(54 * (1 + masteryDamage('cold', 5) / 100), 6);
  });
});

// ——— The seven kits, their summons and gear's lent skills, cast through updateSkills in castWorld's still monsters ———

/** A still monster at (x, y) with D2's `resists`, immune at 100 or more, as tests/resistances.test.ts makes them. */
function resisting(resists: Partial<Record<Element, number>>, x: number, y = 0): Dummy {
  const e = dummy(x, y);
  const immune = (Object.entries(resists) as [Element, number][]).flatMap(([element, r]) => (r >= 100 ? [element] : []));
  e.type = { ...e.type, resists, immune };
  return e;
}
const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
const total = (hits: number[]) => hits.reduce((sum, h) => sum + h, 0);

describe("What a class's upkeep deals takes its skill's element (HOR-1029: combat.ts dealAs, classes/upkeep.ts everyFrame, MinionDef.element)", () => {
  /**
   * The Druid's storm `id` beside a plain monster (for its aim) and one immune to `element`, played 4 s: the immune. A
   * fire spell's physical part (HOR-2842) is a hit of its own, so its immune is a physical one too.
   */
  function storm(id: SkillId, element: Element, physicalPart = false) {
    const immune = resisting({ [element]: 110, ...(physicalPart && { physical: 110 }) }, 140);
    castFor(castWorld('druid', [dummy(120, 0), immune]), build({ [id]: 1 }), 4);
    return immune;
  }
  /** Holy Fire at 5, the Paladin's own or gear's on another class, for 2.2 s beside a fire immune. */
  function holyFire(cls: ClassName) {
    const immune = resisting({ fire: 110 }, 40);
    const w = castWorld(cls, [immune], hero(cls));
    if (cls === 'paladin') syncPassives(w.player, { holyFire: 5 });
    else wearAuras(w, { holyFire: 5 });
    castFor(w, build({}), 2.2);
    return immune;
  }
  const UPKEEP: [string, () => Dummy][] = [
    ["the Druid's Armageddon (skills.txt EType fire) on a fire immune", () => storm('armageddon', 'fire', true)],
    ["the Druid's Volcano (EType fire) on a fire immune", () => storm('volcano', 'fire', true)],
    ["the Druid's Hurricane (EType cold) on a cold immune", () => storm('hurricane', 'cold')],
    [
      "the Assassin's Lightning Sentry (EType ltng) on a lightning immune",
      () => {
        const immune = resisting({ lightning: 110 }, 130);
        castOnce(castWorld('assassin', [dummy(120, 0), immune]), build({ lightningSentry: 1 }), 'lightningSentry', 4);
        return immune;
      },
    ],
    [
      "the Assassin's Blade Shield (SrcDam 32, a weapon blow) on a physical immune",
      () => {
        const immune = resisting({ physical: 110 }, 40);
        castOnce(castWorld('assassin', [immune]), build({ bladeShield: 1 }), 'bladeShield', 3);
        return immune;
      },
    ],
    [
      "the Assassin's Blade Sentinel (SrcDam 48) on a physical immune on its way",
      () => {
        const immune = resisting({ physical: 110 }, 80);
        const pack = [0, 1, 2].map((i) => dummy(160 + i * 6, i * 6 - 6));
        castOnce(castWorld('assassin', [...pack, immune]), build({ bladeSentinel: 1 }), 'bladeSentinel', 4);
        return immune;
      },
    ],
    [
      "the Necromancer's Clay Golem (monstats claygolem, physical) on a physical immune",
      () => {
        const immune = resisting({ physical: 110 }, 80);
        castFor(castWorld('necromancer', [immune]), build({ clayGolem: 1 }), 5);
        return immune;
      },
    ],
    [
      'a fire Skeletal Mage (missiles.txt necromage, fire) on a fire immune',
      () => {
        // The first of MAGE_BOLTS: fire.
        drawFrom(Math.random).mockReturnValue(0.1);
        const immune = resisting({ fire: 110 }, 120);
        castOnce(castWorld('necromancer', [immune]), build({ raiseSkeletalMage: 1 }), 'raiseSkeletalMage', 5);
        return immune;
      },
    ],
    [
      "Iron Maiden's returned blow (SkillNec.cpp: the blow's dwPhysDamage) on a physical immune",
      () => {
        const immune = resisting({ physical: 110 }, 30);
        const w = castWorld('necromancer', [immune]);
        castOnce(w, build({ ironMaiden: 1 }), 'ironMaiden', 1);
        w.player.avoidHit!(w, 100);
        return immune;
      },
    ],
    ["the Paladin's Holy Fire (EType fire) on a fire immune", () => holyFire('paladin')],
    ["a gear Holy Fire on a Sorceress, on a fire immune", () => holyFire('sorceress')],
    [
      "Holy Shield's smite (magic, as the code deals it) on a magic immune",
      () => {
        const immune = resisting({ magic: 100 }, 30);
        const w = castWorld('paladin', [immune]);
        castOnce(w, build({ holyShield: 1 }), 'holyShield', 0.3);
        w.player.onBlock!(w);
        return immune;
      },
    ],
  ];

  test.each(UPKEEP)('D2: %s takes none of it', (_, run) => {
    expect(run().hits).toEqual([]);
  });

  /** What a magic immune takes in 3.2 s of the Paladin's Holy Fire at 5, after `first` has started his upkeep. */
  function holyFireOnMagicImmune(first: Partial<Record<SkillId, number>>) {
    const immune = resisting({ magic: 100 }, 40);
    const w = castWorld('paladin', [immune, dummy(300, 0)], hero('paladin'));
    syncPassives(w.player, { holyFire: 5 });
    castFor(w, build(first), 3.2);
    return immune.hits;
  }

  test('D2: Holy Fire is fire whatever he cast first, so the magic immune burns', () => {
    expect(holyFireOnMagicImmune({}).length).toBeGreaterThan(0);
    expect(holyFireOnMagicImmune({ holyBolt: 1 }).length).toBeGreaterThan(0);
  });
});

describe("A hit of another element inside a skill takes the skill's element (effects.ts schedule and shoot keep the cast's)", () => {
  /** What a monster at (150, 0) takes from one Fist of the Heavens on a plain one at (120, 0): its holy bolts. */
  function fistBeside(other: Dummy) {
    castOnce(castWorld('paladin', [dummy(120, 0), other]), build({ fistOfTheHeavens: 1 }), 'fistOfTheHeavens', 3);
    return other.hits;
  }

  test("Fist of the Heavens' holy bolts burst through a plain monster beside its target", () => {
    expect(fistBeside(dummy(150, 0)).length).toBeGreaterThan(0);
  });

  test('D2: they are missiles.txt fistoftheheavensbolt, EType mag, so the lightning immune takes them (HOR-1029)', () => {
    expect(fistBeside(resisting({ lightning: 110 }, 150)).length).toBeGreaterThan(0);
  });

  /** What a monster at (140, 0) takes from 4 s of Phoenix Strike on one at (40, 0): its charges' lightning and ice. */
  function phoenixFar(far: Dummy) {
    castFor(castWorld('assassin', [dummy(40, 0), far]), build({ royalStrike: 1 }), 4);
    return far.hits;
  }

  test("main: Phoenix Strike's chain lightning and chaos ice reach a plain monster further off, and never a fire immune", () => {
    expect(phoenixFar(dummy(140, 0)).length).toBeGreaterThan(0);
    expect(phoenixFar(resisting({ fire: 110 }, 140))).toEqual([]);
  });

  test.fails('D2: they are royalstrikechainlightning (ltng) and royalstrikechaosice (cold), so the fire immune takes them', () => {
    expect(phoenixFar(resisting({ fire: 110 }, 140)).length).toBeGreaterThan(0);
  });

  /** What a fire immune at (90, 0), past her reach, takes from 8 s of `skills` on a plain monster at (30, 0). */
  function burstBeside(skills: Partial<Record<SkillId, number>>) {
    drawFrom(Math.random).mockReturnValue(0.5);
    const immune = resisting({ fire: 110 }, 90);
    castFor(castWorld('assassin', [dummy(30, 0), immune], hero('assassin')), build(skills), 8);
    return immune.hits;
  }

  test("main: Fists of Fire's burst spares a fire immune beside its target", () => {
    expect(burstBeside({ fistsOfFire: 1 })).toEqual([]);
  });

  // HOR-2581: fixed. A finisher let the charges go as its own element, so Dragon Talon's burst burned the fire immune.
  test("D2: a finisher lets go the charge skill's own missile (SkillAss.cpp SKILLS_GetProgressiveSkillMissileId), fire here", () => {
    expect(burstBeside({ fistsOfFire: 1, dragonTalon: 1 })).toEqual([]);
  });
});

describe("A skill's weapon blow is dealt as its element (skills.txt SrcDam 128: the weapon's physical damage, the element added)", () => {
  // HOR-1031: fixed. Fists of Fire swung at a fire immune and dealt it nothing, and Poison Dagger's stab was resisted as
  // poison: half on a 50% poison-resistant monster.
  test("D2: the claw's weapon damage is physical, so the fire immune takes it", () => {
    const immune = resisting({ fire: 110 }, 40);
    expect(castOnce(castWorld('assassin', [immune]), build({ fistsOfFire: 4 }), 'fistsOfFire', 2)).toBe(true);
    expect(immune.hits.length).toBeGreaterThan(0);
  });

  test.each(['clawsOfThunder', 'bladesOfIce', 'royalStrike'] as const)("D2: %s's claw is physical too: a monster immune to its element takes it", (id) => {
    const element = id === 'clawsOfThunder' ? 'lightning' : id === 'bladesOfIce' ? 'cold' : 'fire';
    const immune = resisting({ [element]: 110 }, 40);
    castOnce(castWorld('assassin', [immune]), build({ [id]: 1 }), id, 2);
    expect(immune.hits.length).toBeGreaterThan(0);
  });

  test('she claws past a physical immune at what her blow can hurt', () => {
    // Immune to fire too: a physical immune that Fists of Fire's release can burn is hers to strike (HOR-4138).
    const immune = resisting({ physical: 110, fire: 110 }, 30);
    const plain = dummy(45, 0);
    castOnce(castWorld('assassin', [immune, plain]), build({ fistsOfFire: 4 }), 'fistsOfFire', 2);
    expect(plain.hits.length).toBeGreaterThan(0);
  });

  /** The first hit of `id` (its weapon blow) on a monster at (x, 0) of `resists`, with no critical strike. */
  function firstHit(cls: ClassName, id: SkillId, x: number, resists: Partial<Record<Element, number>>) {
    drawFrom(Math.random).mockReturnValue(0.5);
    const e = resisting(resists, x);
    castOnce(castWorld(cls, [e], hero(cls)), build({ [id]: 1 }), id, 0.5);
    vi.restoreAllMocks();
    return e.hits[0];
  }

  test('D2: the stab is physical; only the poison it adds is resisted as poison', () => {
    expect(firstHit('necromancer', 'poisonDagger', 30, { poison: 50 })).toBeCloseTo(firstHit('necromancer', 'poisonDagger', 30, {}), 6);
  });

  // HOR-1031's javelins: fixed. Poison Javelin's javelin was resisted as poison, half on a 50% poison-resistant monster.
  test('D2: the javelin is physical; only the poison it adds is resisted as poison', () => {
    expect(firstHit('amazon', 'poisonJavelin', 120, { poison: 50 })).toBeCloseTo(firstHit('amazon', 'poisonJavelin', 120, {}), 6);
  });

  test("Plague Javelin's javelin is physical: half on a 50% physical-resistant monster, whole on a 50% poison-resistant one", () => {
    expect(firstHit('amazon', 'plagueJavelin', 120, { poison: 50 })).toBeCloseTo(firstHit('amazon', 'plagueJavelin', 120, {}), 6);
    expect(firstHit('amazon', 'plagueJavelin', 120, { physical: 50 })).toBeCloseTo(firstHit('amazon', 'plagueJavelin', 120, {}) / 2, 6);
  });
});

describe("Holy Bolt's double damage to the undead (paladin.ts UNDEAD, by Enemy.kind)", () => {
  /** One Holy Bolt at 3 on a monster of `kind`, `undead` or not: its hit and the shown one. */
  function boltOn(kind: string, undead: boolean) {
    const e = Object.assign(dummy(120, 0), { kind });
    e.type = { ...e.type, undead };
    const learned = build({ holyBolt: 3 });
    const w = castWorld('paladin', [e], hero('paladin'));
    castOnce(w, learned, 'holyBolt');
    return { hit: e.hits[0], shown: shownDamage(w.player, learned, { id: 'holyBolt', level: 3 })!.min };
  }

  // HOR-1032: fixed. Only the fallback kinds 'zombie' and 'skeleton' took double, and a catalog Zombie (monstats
  // zombie1, flagged undead) the plain hit.
  test("the game's own rule (its card: double to the undead), D2's Holy Bolt hurting only the undead: a monstats undead takes double", () => {
    const zombie = boltOn('zombie1', true);
    expect(zombie.hit).toBeCloseTo(zombie.shown * 2, 6);
  });

  test('by the undead flag, not the kind: a fallback zombie not flagged undead takes the plain hit', () => {
    const fallback = boltOn('zombie', false);
    expect(fallback.hit).toBeCloseTo(fallback.shown, 6);
  });
});

describe("Gear's +skills (HOR-901's softScale, world.synergy) never reach damage worked out after the cast, though the screen counts them", () => {
  /** A Skeletal Mage's first bolt (a fire one) with `plus` levels from gear on its card level 1, and what the screen shows. */
  function mageBolt(plus: number) {
    const player = hero('necromancer');
    player.allSkills = plus;
    drawFrom(Math.random).mockReturnValue(0.1);
    const { hits, shown } = measure('necromancer', build({ raiseSkeletalMage: 1 }), 'raiseSkeletalMage', { player, seconds: 5 });
    vi.restoreAllMocks();
    return { hit: hits[0], shown: shown!.min };
  }

  // HOR-1033: fixed. +3 from gear left the bolt at the card's (20), and the screen showed 3.1 times it.
  test("D2: soft points raise a summon's damage as hard points do, so the bolt is the shown one", () => {
    const { hit, shown } = mageBolt(3);
    expect(hit).toBeGreaterThan(mageBolt(0).hit * 2);
    expect(hit).toBeCloseTo(shown, 6);
  });

  /** Holy Shield's smite at card 4 with `plus` from gear, on what it blocked, and what the screen shows for it. */
  function smite(plus: number) {
    const player = hero('paladin');
    player.allSkills = plus;
    const e = dummy(30, 0);
    const w = castWorld('paladin', [e], player);
    drawFrom(Math.random).mockReturnValue(0.99);
    castOnce(w, build({ holyShield: 4 }), 'holyShield', 0.3);
    w.player.onBlock!(w);
    vi.restoreAllMocks();
    return { hit: e.hits[0], shown: shownDamage(player, build({ holyShield: 4 }), { id: 'holyShield', level: 4 })!.min, block: player.skillBlock };
  }

  // HOR-1033: fixed. +3 left Holy Shield's smite at the card's (33), and the screen showed it at 51.
  test('D2: the smite grows with soft points too: the shown one lands', () => {
    const { hit, shown } = smite(3);
    expect(hit).toBeGreaterThan(smite(0).hit * 1.5);
    expect(hit).toBeCloseTo(shown, 6);
  });

  test("Exile's smite, its shield's, grows with them as well", () => {
    const exile = (plus: number) => {
      const player = hero('paladin');
      player.allSkills = plus;
      const e = dummy(200, 0);
      const w = castWorld('paladin', [e], player);
      castOnce(w, build({ exile: 1 }), 'exile', 0.3);
      e.hits.length = 0;
      e.x = 30;
      drawFrom(Math.random).mockReturnValue(0.99);
      w.player.onBlock!(w);
      vi.restoreAllMocks();
      return e.hits[0];
    };
    expect(exile(0)).toBeGreaterThan(0);
    expect(exile(3)).toBeGreaterThan(exile(0) * 1.2);
  });

  test('its block stays at the card level (HOR-901: a skill with damage casts at its hard points)', () => {
    expect(smite(3).block).toBe(smite(0).block);
  });
});

describe('Corpse Explosion (skills.txt calc3 = par5 = 50: SKILLS_SrvDo055 deals half as fire and the rest as physical)', () => {
  // Its blast rolls 70% to 120% of the corpse's life (HOR-5259): the same roll each cast, so the casts compare.
  beforeEach(() => drawFrom(Math.random).mockReturnValue(0.5));
  afterEach(() => vi.restoreAllMocks());
  /** What a monster of `resists` at (140, 0) takes from one Corpse Explosion on a body at (130, 0). */
  function blastOn(resists: Partial<Record<Element, number>>) {
    const e = resisting(resists, 140);
    const w = castWorld('necromancer', [slain(130, 0, 1000), e]);
    // His upkeep notes the body before the cast looks for one.
    kitFor('necromancer')!.update!(w, 1 / 60);
    expect(castOnce(w, build({ corpseExplosion: 1 }), 'corpseExplosion', 2)).toBe(true);
    return total(e.hits);
  }

  // HOR-1034: fixed. It was all fire: nothing to a fire immune, all of it to a physical immune.
  test('D2: half of it is physical, so a fire immune takes half and a physical immune half', () => {
    expect(blastOn({})).toBeGreaterThan(0);
    expect(blastOn({ fire: 110 })).toBeCloseTo(blastOn({}) / 2, 6);
    expect(blastOn({ physical: 110 })).toBeCloseTo(blastOn({}) / 2, 6);
  });

  test('each half by its own resistance: 50% fire resistance takes a quarter off', () => {
    expect(blastOn({ fire: 50 })).toBeCloseTo(blastOn({}) * 0.75, 6);
  });
});

describe("Blackhand Key's Grim Ward charges: a Barbarian skill lent to another class runs his upkeep (gearSkills.ts borrowed)", () => {
  /** A level-49 Necromancer's physical mastery and Strength's share, bare, wearing the key, and after taking it off. */
  function strength() {
    const p = hero('necromancer');
    p.level = 49;
    const w = castWorld('necromancer', [], p);
    const read = () => [p.mastery.physical, p.strDamage ?? 0];
    const bare = read();
    p.gearSkills = { 'charge:grimWard:13': 30 };
    updateGearSkills(w, 1 / 60);
    const worn = read();
    p.gearSkills = undefined;
    w.time += 1;
    updateGearSkills(w, 1 / 60);
    return { bare, worn, off: read() };
  }

  // It gave her the Barbarian's Strength bonus, +30% and 1% a level (+78% at 49), and she kept it once it was off,
  // until HOR-1036 made it his alone.
  test("D2: Grim Ward's charges raise a totem and nothing else, worn or once it's off", () => {
    const { bare, worn, off } = strength();
    expect(worn).toEqual(bare.map((v) => expect.closeTo(v, 10)));
    expect(off).toEqual(bare.map((v) => expect.closeTo(v, 10)));
  });

  test('his own update still keeps his: +30% and 1% a level, +78% at 49 (barbarian.ts STRENGTH_AT_1, his D2 stat points)', () => {
    const p = hero('barbarian');
    p.level = 49;
    const bare = p.mastery.physical;
    kitFor('barbarian')!.update!(castWorld('barbarian', [], p), 1 / 60);
    expect(p.mastery.physical - bare).toBeCloseTo(0.78, 10);
    expect(p.strDamage).toBeCloseTo(0.78, 10);
  });
});

describe('A curse lent by gear once the item comes off (necromancer.ts windDown: gearSkills.ts keeps it running out, HOR-1037)', () => {
  /** A Barbarian whose gear lent curse `id` beside a monster for a second, then came off. */
  function lent(id: string, x = 60) {
    const e = dummy(x, 0);
    const w = castWorld('barbarian', [e], hero('barbarian'));
    w.grid.insert(e);
    w.player.gearSkills = { [`charge:${id}:5`]: 30 };
    for (let t = 0; t < 1; t += 1 / 60) {
      w.time += 1 / 60;
      updateGearSkills(w, 1 / 60);
    }
    w.player.gearSkills = undefined;
    return { e, w };
  }

  /** `w` played on for `s` seconds. */
  function play(w: World, s: number) {
    for (let t = 0; t < s; t += 1 / 60) {
      w.time += 1 / 60;
      updateGearSkills(w, 1 / 60);
    }
  }

  test("Terror's monster stops running from her once it ends: no heading left steering it", () => {
    const { e, w } = lent('terror');
    expect(e.heading).not.toBeNull();
    play(w, 30);
    expect(e.heading ?? null).toBeNull();
  });

  test("Iron Maiden sends nothing back once it ends", () => {
    const { e, w } = lent('ironMaiden', 30);
    e.mode = 'attack';
    const worn = e.life;
    w.player.avoidHit?.(w, 100);
    expect(e.life).toBeLessThan(worn);
    play(w, 30);
    const life = e.life;
    w.player.avoidHit?.(w, 100);
    expect(e.life).toBe(life);
  });

  /** A monster's might 30 s after a Barbarian's lent Weaken cursed it and the item came off; `upkeep` keeps his running. */
  function mightAfter(upkeep: boolean) {
    const e = dummy(60, 0);
    const w = castWorld('barbarian', [e], hero('barbarian'));
    w.grid.insert(e);
    w.player.gearSkills = { 'charge:weaken:5': 30 };
    for (let t = 0; t < 1; t += 1 / 60) {
      w.time += 1 / 60;
      updateGearSkills(w, 1 / 60);
    }
    expect(e.might).toBeLessThan(1);
    w.player.gearSkills = undefined;
    for (let t = 0; t < 30; t += 1 / 60) {
      w.time += 1 / 60;
      updateGearSkills(w, 1 / 60);
      if (upkeep) kitFor('necromancer')!.update!(w, 1 / 60);
    }
    return e.might;
  }

  // Its Weaken (a few seconds long) held at 0.77 for the rest of the run once his upkeep stopped, until HOR-1037.
  test('D2: a curse runs out on its own clock, with the item off as with his own upkeep', () => {
    expect(mightAfter(false)).toBe(1);
    expect(mightAfter(true)).toBe(1);
  });
});

describe("War Cry's hits (skills.txt War Cry: no SrcDam; its missile's hit flags skip the item events, SUnitDmg.cpp)", () => {
  /** What War Cry at 1 takes off a monster of 1e7 life beside the Barbarian, with `crushing` Crushing Blow. */
  function warCry(crushing: number) {
    const player = hero('barbarian');
    strikeStats(player).crushingBlow = crushing;
    const e = dummy(40, 0);
    drawFrom(Math.random).mockReturnValue(0.5);
    castOnce(castWorld('barbarian', [e, dummy(-40, 0), dummy(0, 40)], player), build({ warCry: 1 }), 'warCry', 0.5);
    vi.restoreAllMocks();
    return e.hits[0];
  }

  test("main: with Crushing Blow it takes a quarter of every monster's life around him", () => {
    expect(warCry(1) - warCry(0)).toBeCloseTo(1e7 / 4, 0);
  });

  test.fails('D2: a warcry rolls no Crushing Blow (nor Open Wounds, leech or on-hit procs)', () => {
    expect(warCry(1)).toBeCloseTo(warCry(0), 6);
  });
});

describe("Leap Attack's blow (skills.txt SrcDam 128) with a weapon's added elements (Player.weaponElements, HOR-693)", () => {
  /** What Leap Attack deals a monster of `resists` with lightning on the weapon, and its hit's lightning share. */
  function leapAttack(resists: Partial<Record<Element, number>>) {
    const player = hero('barbarian');
    // Gear's lightning, D2's flat average on the blow (HOR-8656: gear's elements flat, weaponRecipe.ts gearElements).
    player.blow = { ...player.blow!, elements: { lightning: 20 } };
    const e = resisting(resists, 60);
    drawFrom(Math.random).mockReturnValue(0.5);
    castOnce(castWorld('barbarian', [e], player), build({ leapAttack: 1 }), 'leapAttack', 2);
    vi.restoreAllMocks();
    // Under D2's recipe (HOR-6337) the lightning is gear's flat average beside the recipe's physical hit (HOR-8656).
    return { dealt: total(e.hits), lightning: blowElements({ player, source: 'leapAttack' })!.lightning! };
  }

  test("D2: the weapon's lightning is lightning: its share whole, the physical rest at half (HOR-1039: it lands as Leap Attack's, not 'leap')", () => {
    const { dealt, lightning } = leapAttack({});
    expect(lightning).toBeGreaterThan(0);
    expect(leapAttack({ physical: 50 }).dealt / dealt).toBeCloseTo(lightning + (1 - lightning) * 0.5, 6);
  });
});

describe('Howl and Cloak of Shadows give back the heading they saved (barbarian.ts terrify, assassin.ts blind), a gear flee\'s run out', () => {
  /** A monster put to flight by gear's Hit Causes Monster to Flee (3 s), then `id` cast around it: its heading after. */
  function headingAfter(id: 'howl' | 'cloakOfShadows' | null, flee = 3) {
    const cls = id === 'howl' ? 'barbarian' : 'assassin';
    const player = hero(cls);
    // Howl waits until he's in trouble (HOR-373).
    player.life = player.maxLife * 0.3;
    const fled = dummy(60, 0);
    const crowd = Array.from({ length: 10 }, (_, i) => dummy(Math.cos(i) * 75, Math.sin(i) * 75));
    const w = castWorld(cls, [fled, ...crowd], player);
    scare(w, fled, player, flee);
    updateAfflictions(w, 1 / 60);
    if (id) expect(castOnce(w, build({ [id]: 3 }), id, 14)).toBe(true);
    else w.time += 14;
    updateAfflictions(w, 1 / 60);
    return fled.heading;
  }

  test('the flee alone lifts', () => {
    expect(headingAfter(null)).toBeNull();
  });

  // After either, the flee's heading came back and nothing would lift it, until HOR-1040.
  test.each(['howl', 'cloakOfShadows'] as const)('D2: once %s and the flight are over, the monster comes back at her', (id) => {
    expect(headingAfter(id)).toBeNull();
  });

  test.each(['howl', 'cloakOfShadows'] as const)('a flight still running when %s ends goes on', (id) => {
    expect(headingAfter(id, 60)).toEqual({ x: 1, y: 0 });
  });
});

describe('Synergies D2 gives one part of a skill (skills.txt calc1-3, missiles.txt EDmgSymPerCalc)', () => {
  /** Vengeance's three parts (fire, cold, lightning) on a plain monster, with `passives`: after its weapon's blow (HOR-5087). */
  function vengeance(passives: Partial<Record<string, number>>) {
    const e = dummy(30, 0);
    drawFrom(Math.random).mockReturnValue(0.5);
    castOnce(castWorld('paladin', [e], hero('paladin')), build({ vengeance: 1 }, passives), 'vengeance', 1);
    vi.restoreAllMocks();
    return e.hits.slice(1, 4);
  }

  test("D2: calc1 (fire) has Resist Fire, calc2 (cold) Resist Cold, calc3 (lightning) Resist Lightning (HOR-1041)", () => {
    const [fire, cold, lightning] = vengeance({ resistFire: 5 });
    const [bareFire, bareCold, bareLightning] = vengeance({});
    expect(fire).toBeGreaterThan(bareFire);
    expect(cold).toBeCloseTo(bareCold, 6);
    expect(lightning).toBeCloseTo(bareLightning, 6);
    // Each its own: all three auras raise each part as one of them raises its own.
    const [allFire, allCold, allLightning] = vengeance({ resistFire: 5, resistCold: 5, resistLightning: 5 });
    expect(allFire).toBeCloseTo(fire, 6);
    expect(allCold / bareCold).toBeCloseTo(fire / bareFire, 6);
    expect(allLightning / bareLightning).toBeCloseTo(fire / bareFire, 6);
  });

  test('Salvation raises all three of its parts alike', () => {
    const [fire, cold, lightning] = vengeance({ salvation: 5 });
    const [bareFire, bareCold, bareLightning] = vengeance({});
    expect(fire / bareFire).toBeGreaterThan(1);
    expect(cold / bareCold).toBeCloseTo(fire / bareFire, 6);
    expect(lightning / bareLightning).toBeCloseTo(fire / bareFire, 6);
  });

  test("the screen's Vengeance shows each part with its own aura's synergy", () => {
    // At its top level, where each part is above its weapon's blow (HOR-5087), which no aura raises.
    const shown = (passives: Partial<Record<string, number>>) => shownDamage(hero('paladin'), build({ vengeance: 8 }, passives), { id: 'vengeance', level: 8 })!;
    const bare = shown({});
    const fire = shown({ resistFire: 5 });
    expect(fire.min).toBeCloseTo(bare.min, 6);
    expect(fire.max).toBeGreaterThan(bare.max);
  });

  const skyBolt = (passives: Partial<Record<string, number>> = {}) => shownDamage(hero('paladin'), build({ fistOfTheHeavens: 1 }, passives), { id: 'fistOfTheHeavens', level: 1 })!.min;

  test("D2: the sky bolt's synergy is Holy Shock's alone (skills.txt Fist of the Heavens); Holy Bolt's is its holy bolts' (missiles.txt fistoftheheavensbolt)", () => {
    expect(skyBolt()).toBeCloseTo(110, 6);
    expect(skyBolt({ holyShock: 5 })).toBeGreaterThan(110);
    // Holy Bolt, evolved, at its 8 levels: D2's 20 points at 19% a level (HOR-2038: it was 8% a level, 0.64).
    expect(synergyBonus('fistOfTheHeavens', build({ fistOfTheHeavens: 1 }), 'magic')).toBeCloseTo(1.52, 10);
    expect(synergyBonus('fistOfTheHeavens', build({ fistOfTheHeavens: 1 }), 'lightning')).toBe(0);
  });
});

describe("Hunger's life (SkillDruid.cpp: dwLifeLeech, leeched in SUnitDmg.cpp off dwPhysDamage, after resistance, as gear's is)", () => {
  /** What 3 s of the Werewolf's blows heal him (from 1 life, once shifted) on a monster of `resists`, with Hunger at `level`. */
  function healed(level: number, resists: Partial<Record<Element, number>>, drain = 100) {
    const player = hero('druid');
    const e = resisting(resists, 30);
    e.type = { ...e.type, drain };
    const w = castWorld('druid', [e, dummy(150, 0)], player);
    if (level) PASSIVES.hunger.apply(player, level, 0);
    drawFrom(Math.random).mockReturnValue(0.5);
    castOnce(w, build({ wearwolf: 1 }), 'wearwolf', 0.6);
    // His shift raises his life; what his blows heal comes after.
    player.life = 1;
    castFor(w, build({ wearwolf: 1 }), 3);
    vi.restoreAllMocks();
    return player.life - 1;
  }

  test('none without it', () => {
    expect(healed(0, {})).toBe(0);
    expect(healed(5, {})).toBeGreaterThan(0);
  });

  test('D2: it leeches off the damage dealt, so half as much (HOR-1042)', () => {
    expect(healed(5, { physical: 50 })).toBeCloseTo(healed(5, {}) / 2, 6);
  });

  test("HOR-1042: by the monster's Drain, as gear's Life Stolen: a skeleton's 0 feeds him nothing, a Hell zombie's 50 half", () => {
    expect(healed(5, {}, 0)).toBe(0);
    expect(healed(5, {}, 50)).toBeCloseTo(healed(5, {}) / 2, 6);
  });
});

describe("Gear's Fires Magic Arrows and Fires Explosive Arrows: D2's plain Attack alone (amazon.ts arrowModifier, HOR-5935)", () => {
  /** The Amazon with gear's `magic` and `explosive` arrows, against a monster of `resists`. */
  function amazon(magic: number, explosive: number, resists: Partial<Record<Element, number>> = {}) {
    const player = hero('amazon');
    Object.assign(strikeStats(player), { magicArrows: magic, explosiveArrows: explosive });
    const e = resisting(resists, 120);
    return { world: castWorld('amazon', [e], player), e };
  }
  /** Every hit her plain Attack's one arrow lands. */
  function attacked(magic: number, explosive: number, resists: Partial<Record<Element, number>> = {}) {
    const { world, e } = amazon(magic, explosive, resists);
    drawFrom(Math.random).mockReturnValue(0.5);
    attackFor(world);
    vi.restoreAllMocks();
    return e.hits;
  }

  test('D2: no Bow and Crossbow Skill carries either: Fire Arrow and Multiple Shot hit as they do without the gear', () => {
    const shot = (id: SkillId, magic: number, explosive: number) => {
      const { world, e } = amazon(magic, explosive);
      drawFrom(Math.random).mockReturnValue(0.5);
      castOnce(world, build({ [id]: 1 }), id, 2);
      vi.restoreAllMocks();
      return e.hits;
    };
    for (const id of ['fireArrow', 'multipleShot'] as const) {
      expect(shot(id, 0, 0).length).toBeGreaterThan(0);
      expect(shot(id, 8, 0)).toEqual(shot(id, 0, 0));
      expect(shot(id, 0, 8)).toEqual(shot(id, 0, 0));
    }
  });

  test("D2: the plain Attack's arrow carries it: its own hit, then Magic Arrow's magic or Exploding Arrow's burst", () => {
    expect(attacked(0, 0).length).toBe(1);
    const [arrow, magic] = attacked(8, 0);
    const [arrow2, blast] = attacked(0, 8);
    expect(arrow2).toBeCloseTo(arrow, 6);
    expect(magic).toBeGreaterThan(0);
    expect(blast).toBeGreaterThan(0);
    expect(blast).not.toBeCloseTo(magic, 0);
  });

  test("D2: Magic Arrows win over Explosive Arrows when gear gives both", () => {
    expect(attacked(8, 8)).toEqual(attacked(8, 0));
  });

  test("HOR-1043: each is dealt as its own skill, so the arrow's physical resistance never lowers it", () => {
    const [arrow, magic] = attacked(8, 0, { physical: 50 });
    const [plainArrow, plainMagic] = attacked(8, 0);
    expect(arrow).toBeLessThan(plainArrow);
    expect(magic).toBeCloseTo(plainMagic, 6);
  });
});

describe("A corpse the Necromancer uses (necromancer.ts takeCorpse), and the monsters that raise the dead (enemies.ts raiseNearest)", () => {
  /** Whether the remains of a body he blew up are taken, so no Shaman or Greater Mummy can raise it. */
  function takenAfterBlast() {
    const body = slain(130, 0, 1000);
    const w = castWorld('necromancer', [body, dummy(140, 10)]);
    w.remains.push({ type: body.type, look: null, x: 130, y: 0, at: 0, corpse: null, taken: false });
    kitFor('necromancer')!.update!(w, 1 / 60);
    expect(castOnce(w, build({ corpseExplosion: 1 }), 'corpseExplosion', 1)).toBe(true);
    return w.remains[0].taken;
  }

  // Its body was gone, but its remains were still there to raise, until HOR-1044.
  test("a used corpse is spent, as the Druid's eat() marks it (\"Nor can a Fallen Shaman raise it now\")", () => {
    expect(takenAfterBlast()).toBe(true);
  });

  test('matched on its body where it has one, else on where it fell; the others stay to raise', () => {
    const body = { dead: false } as unknown as Corpse;
    const other = { dead: false } as unknown as Corpse;
    const r = (x: number, corpse: Corpse | null) => ({ type: {} as never, look: null, x, y: 0, at: 0, corpse, taken: false });
    const w = { remains: [r(10, body), r(10, other), r(20, null), r(30, null)] };
    spendRemains(w, { x: 10, y: 0, body });
    spendRemains(w, { x: 20, y: 0, body: null });
    expect(w.remains.map((m) => m.taken)).toEqual([true, false, true, false]);
  });
});

export type { Element };
