// The 2026-10-19 skills audit's checks (docs/audits/2026-10-19-skills.md): a player's and designer's look at every
// class's skills, passives and evolutions. Each test pins what main does today; a `test.fails` holds what the skill
// should do until its Linear issue's fix lands, then turns into a plain test. The horde and the boss are tests/
// hordeArena.ts's: monsters that walk in, die and are replaced, and an act boss that knockback can't move.
import { describe, expect, test } from 'vitest';
import { BOSS_FAR, BOSS_NEAR, HORDE, holding, inHorde, SKILLS } from './hordeArena.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { AROUND, evolvedBoost, evolvedScale, type ClassName } from '../src/game/classes/kit.ts';
import { PHOENIX_PACE, THUNDER_BOLT_SHARE, THUNDER_NOVA, THUNDER_NOVA_SHARE } from '../src/game/classes/assassin.ts';
import { THUNDER_STRIKES } from '../src/game/classes/sorceress.ts';
import { blockChance, takeHit } from '../src/game/combat.ts';
import { applyGear, fireClawsAdds, gearTotals, rollBase } from '../src/game/items.ts';
import { fireClawsFire } from '../src/game/classes/druid.ts';
import { D2Hud } from '../src/game/d2hud.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { softScale } from '../src/game/skills.ts';
import { describeChoice, evolutionText, newBuild, rollChoices, syncPassives, type Build, type Choice } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import type { PassiveId, Player, World } from '../src/game/types.ts';

/** What `skills` deal in `o` (the horde, a boss), the hero's passives synced first. */
function deal(cls: ClassName, skills: Partial<Record<SkillId, number>>, o: Parameters<typeof inHorde>[2], passives: Partial<Record<PassiveId, number>> = {}) {
  const player = newPlayer(cls, {} as HeroView);
  syncPassives(player, passives);
  return inHorde(cls, holding(skills, passives), { ...o, player });
}

/** A build of `cls` at character `level` holding `skills`. */
function buildOf(cls: ClassName, level: number, skills: Partial<Record<SkillId, number>>, passives: Partial<Record<PassiveId, number>> = {}): Build {
  const held = Object.entries(skills) as [SkillId, number][];
  return { ...newBuild(kitFor(cls)!), level, skills: held.map(([id, l]) => ({ id, level: l, cooldown: 0 })), passives };
}

/** The HUD's hover lines for a held skill or passive (d2hud.ts slotLines), on a HUD with nothing else to draw. */
function hoverLines(slot: { kind: 'skill' | 'passive'; id: string; level: number; bonus: number }) {
  const proto = D2Hud.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const hud = { last: null, ui: { fonts: {} }, synergyLines: proto.synergyLines };
  return (proto.slotLines.call(hud, { cooldown: 0, catalyst: null, rested: false, ...slot }) as { text: string }[]).map((l) => l.text);
}

describe('Nova → Thunder Storm (HOR-1094; sorceress.ts thunderStorm): a ring round her becomes strikes at two random monsters a cast', () => {
  test('on a lone boss it strikes the one, twice what Nova deals it', () => {
    expect(deal('sorceress', { thunderStorm: 1 }, BOSS_FAR).boss).toBeGreaterThan(deal('sorceress', { nova: 8 }, BOSS_FAR).boss * 1.8);
  });

  test("the evolution clears a horde at least as well as the clear skill it replaces (its build's case)", () => {
    expect(deal('sorceress', { thunderStorm: 1 }, HORDE).horde).toBeGreaterThanOrEqual(deal('sorceress', { nova: 8 }, HORDE).horde);
  });

  test("a monster alone takes both of a cast's strikes, as D2's storm strikes whatever is in reach each time (HOR-1374)", () => {
    const target = dummy(120, 0);
    castOnce(castWorld('sorceress', [target]), build({ thunderStorm: 1 }), 'thunderStorm', 0.5);
    expect(target.hits).toHaveLength(THUNDER_STRIKES);
  });
});

describe('Ice Bolt → Frozen Orb (HOR-1095; sorceress.ts FROZEN_ORB_SHARD): 3 bolts of 40 that pierce 3 become 40 shards of 95 that stop on their first hit', () => {
  test('on a boss Blizzard, her other evolution, stays the stronger once she wears +skills', () => {
    // HOR-4195 gave the orb D2's recharge (25 frames to Blizzard's 45): bare, with no +skills, it outdeals Blizzard on a
    // boss. With +6 and +12 (about Nightmare's and Hell's) and the Ice Bolt both take a synergy from beside each, Blizzard
    // grows faster with them and stays ahead, as D2's does with its synergies.
    for (const plus of [6, 12])
      for (const at of [BOSS_NEAR, BOSS_FAR]) {
        const boss = (skills: Partial<Record<SkillId, number>>) => {
          const player = newPlayer('sorceress', {} as HeroView);
          player.allSkills = plus;
          return inHorde('sorceress', holding(skills), { ...at, player }).boss;
        };
        expect(boss({ blizzard: 1, iceBolt: 8 }), `+${plus}`).toBeGreaterThan(boss({ frozenOrb: 1, iceBolt: 8 }));
      }
  });

  test("D2's cold clear skill clears a horde at least as well as the bolt it evolves from", () => {
    expect(deal('sorceress', { frozenOrb: 1 }, HORDE).horde).toBeGreaterThanOrEqual(deal('sorceress', { iceBolt: 8 }, HORDE).horde);
  });
});

describe("Maul → Shock Wave (HOR-1093; druid.ts shockWave): every third swing's Maul blow stomped out around him, stunning", () => {
  test("it can't be declined while keeping Maul: Lycanthropy is the catalyst of both steps, so it must never cost him", () => {
    expect(SKILLS.wearbear.evolution?.passive).toBe('shapeShifting');
    expect(SKILLS.maul.evolution?.passive).toBe('shapeShifting');
  });

  test('the stomp comes on top of the Maul blows, so Shock Wave never deals less than Maul', () => {
    expect(deal('druid', { shockWave: 1 }, HORDE).horde).toBeGreaterThanOrEqual(deal('druid', { maul: 1 }, HORDE).horde);
    expect(deal('druid', { shockWave: 1 }, BOSS_NEAR).boss).toBeGreaterThanOrEqual(deal('druid', { maul: 1 }, BOSS_NEAR).boss);
  });
});

describe("Claws of Thunder → Blades of Ice (HOR-1092; assassin.ts iceReleaseOf): the shatter priced off the nova and bolts it replaces", () => {
  test('an evolution never deals less than the skill it replaces, in a horde or on a boss', () => {
    // A horde of 3,000 life a monster: at HORDE's 1,000 both kill what reaches them faster than it walks in (HOR-5354:
    // at Phoenix Strike's pace, 9 kills a second), and Claws of Thunder's bolts, flying past the claw's reach, win on
    // reach alone.
    const horde = { ...HORDE, horde: { count: HORDE.horde.count, life: 3000 } };
    expect(deal('assassin', { bladesOfIce: 1 }, horde).horde).toBeGreaterThanOrEqual(deal('assassin', { clawsOfThunder: 1 }, horde).horde);
    expect(deal('assassin', { bladesOfIce: 1 }, BOSS_NEAR).boss).toBeGreaterThanOrEqual(deal('assassin', { clawsOfThunder: 1 }, BOSS_NEAR).boss);
  });
});

describe("gear's +skills on an evolution (HOR-1096; skills.ts evolvedScaleOf) since HOR-901", () => {
  const sorceress = newPlayer('sorceress', {} as HeroView);

  test("an evolution grows with +skills about as its base does now: its damage a hit, not the base's count and recharge at the raised level", () => {
    // Within evolvedBoost's floor (+15% a level) of the base's growth, whichever the fix keeps.
    expect(evolvedScale('fireBall', 11) / softScale(sorceress, SKILLS.fireBolt, 8, 10)).toBeLessThan(1.5);
    // A second evolution as its first: Blizzard at +10 against Ice Blast's.
    expect(evolvedScale('blizzard', 11) / softScale(sorceress, SKILLS.iceBlast, 8, 10)).toBeLessThan(1.5);
    // Never below its base's growth, nor below evolvedBoost's floor.
    expect(evolvedScale('fireBall', 11)).toBeGreaterThanOrEqual(softScale(sorceress, SKILLS.fireBolt, 8, 10));
    expect(evolvedScale('frozenOrb', 7)).toBeCloseTo(evolvedBoost(7), 6);
  });
});

describe("the Druid's forms gate nothing (HOR-3151; HOR-1097's cases): a form skill beside his spells only adds", () => {
  test('a level more in a held skill never costs the build damage: Werebear 7 → 8 beside Hurricane, Werewolf 7 → 8 beside Tornado', () => {
    // Within the arena's noise: the same build differs by up to 4% from one seed to the next. On main, 8 cost 27% and 48%.
    const seconds = 60;
    expect(deal('druid', { hurricane: 1, wearbear: 8 }, { ...HORDE, seconds }).horde).toBeGreaterThanOrEqual(deal('druid', { hurricane: 1, wearbear: 7 }, { ...HORDE, seconds }).horde * 0.95);
    expect(deal('druid', { tornado: 1, arcticBlast: 8, wearwolf: 8 }, { ...HORDE, seconds }).horde).toBeGreaterThanOrEqual(deal('druid', { tornado: 1, arcticBlast: 8, wearwolf: 7 }, { ...HORDE, seconds }).horde * 0.95);
  });

  test('Hurricane beside Fury: the Druid holding both deals more than with Hurricane alone', () => {
    const seconds = 60;
    expect(deal('druid', { hurricane: 1, fury: 1 }, { ...HORDE, seconds }).horde).toBeGreaterThan(deal('druid', { hurricane: 1 }, { ...HORDE, seconds }).horde);
  });

  test("Werewolf evolving into Fury beside Tornado costs the storm Druid nothing: his Tornado fires as before", () => {
    const seconds = 60;
    const wolf = deal('druid', { tornado: 1, arcticBlast: 8, wearwolf: 8 }, { ...HORDE, seconds }, { feralRage: 3 }).horde;
    expect(deal('druid', { tornado: 1, arcticBlast: 8, fury: 1 }, { ...HORDE, seconds }, { feralRage: 3 }).horde).toBeGreaterThanOrEqual(wolf * 0.95);
  });
});

describe("the character screen's per second (HOR-1098; skillDamage.ts, each skill's damage()): one monster, every hit landing", () => {
  const shown = (cls: ClassName, id: SkillId, level: number) => shownDamage(newPlayer(cls, {} as HeroView), build({ [id]: level }), { id, level })!.perSecond!;

  test("Nova's ring counts its AROUND others with the monster it reaches: on the screen ×4 a monster's hit", () => {
    const p = newPlayer('sorceress', {} as HeroView);
    const s = shownDamage(p, build({ nova: 8 }), { id: 'nova', level: 8 })!;
    expect(s.perSecond!).toBeCloseTo((1 + AROUND) * s.min * s.rate, 6);
  });

  test("Poison Javelin counts its poison a second, renewed by each cast, not a whole dose a cast: about what the monster it strikes takes", () => {
    const p = newPlayer('amazon', {} as HeroView);
    const s = shownDamage(p, build({ poisonJavelin: 8 }), { id: 'poisonJavelin', level: 8 })!;
    // A lone monster takes every javelin of a cast (kit.ts volley, HOR-1236), and its poison once, renewed: between
    // what one javelin's mark is shown taking a second (its javelin and its poison) and the cast's whole.
    const perMark = s.perSecond! / s.hits;
    const target = dummy(150, 0, 24);
    const world = castWorld('amazon', [target], p);
    for (let i = 0; i < 20; i++) castOnce(world, build({ poisonJavelin: 8 }), 'poisonJavelin', s.recharge!);
    const dealt = target.hits.reduce((a, b) => a + b, 0) / (20 * s.recharge!);
    expect(dealt).toBeGreaterThan(perMark * 0.9);
    expect(dealt).toBeLessThan(s.perSecond! * 1.1);
  });

  test('the screen ranks a ring and a strike as the horde does (an area counted on AROUND monsters, as HOR-387 counts bursts)', () => {
    const screen = shown('sorceress', 'nova', 8) - shown('sorceress', 'thunderStorm', 1);
    const horde = deal('sorceress', { nova: 8 }, HORDE).horde - deal('sorceress', { thunderStorm: 1 }, HORDE).horde;
    expect(Math.sign(screen)).toBe(Math.sign(horde));
  });

  test("a spray's per second is what one monster can take of it", () => {
    expect(shown('sorceress', 'frozenOrb', 1)).toBeLessThan(deal('sorceress', { frozenOrb: 1 }, BOSS_FAR).boss * 1.5);
  });

  test("a charge-up's per second counts its release: Claws of Thunder's lightning and nova on a lone boss, about what it takes", () => {
    expect(shown('assassin', 'clawsOfThunder', 1)).toBeGreaterThan(shown('assassin', 'fistsOfFire', 8));
    // One monster's share of what the screen counts (the blow and its release on it), against an act boss.
    const p = newPlayer('assassin', {} as HeroView);
    const s = shownDamage(p, build({ clawsOfThunder: 1 }), { id: 'clawsOfThunder', level: 1 })!;
    // Its release at Phoenix Strike's pace, as her elemental claws' (HOR-5354).
    const onOne = s.perSecond! - (AROUND * THUNDER_NOVA * PHOENIX_PACE * (THUNDER_NOVA_SHARE + THUNDER_BOLT_SHARE)) / 4 / s.recharge!;
    const boss = deal('assassin', { clawsOfThunder: 1 }, BOSS_NEAR).boss;
    expect(onOne).toBeGreaterThan(boss * 0.75);
    expect(onOne).toBeLessThan(boss * 1.35);
  });
});

describe("a held skill's hover (HOR-1099; d2hud.ts slotLines, SkillDef.describe's card level) describes it as it casts", () => {
  test('Fire Bolt 8 with +3 from gear reads "4 bolts ... 61 damage": it fires 4 (HOR-901: its count is the card level\'s), each of gear\'s damage', () => {
    expect(hoverLines({ kind: 'skill', id: 'fireBolt', level: 8, bonus: 3 })).toContain('Fires 4 bolts at the nearest monsters for 61 damage.');
    const p = newPlayer('sorceress', {} as HeroView);
    p.allSkills = 3;
    const enemies = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => dummy(120 + i * 20, (i - 3.5) * 30));
    castOnce(castWorld('sorceress', enemies, p), build({ fireBolt: 8 }), 'fireBolt', 2);
    expect(enemies.reduce((n, e) => n + e.hits.length, 0)).toBe(4);
  });

  test("a skill with no damage of its own is cast at gear's level, and its hover reads it there", () => {
    // Battle Orders' guard and life grow with +skills (skills.ts updateSkills casts it at level + bonus).
    expect(hoverLines({ kind: 'skill', id: 'shout', level: 5, bonus: 3 })).toContain(SKILLS.shout.describe(8));
  });
});

describe("passives' words (HOR-1100; each PassiveDef.at, the level-up card, d2hud.ts slotLines)", () => {
  /** Natural Resistance's fire resistance at `level`. */
  const resistAt = (level: number) => {
    const p = newPlayer('barbarian', {} as HeroView);
    syncPassives(p, { naturalResistance: level });
    return p.resist?.fire ?? 0;
  };

  test("a held passive's hover says what it gives at its level, and what its next level would", () => {
    expect([1, 2, 3, 4, 5].map((l) => Math.round(resistAt(l)))).toEqual([35, 49, 58, 64, 67]);
    const lines = hoverLines({ kind: 'passive', id: 'naturalResistance', level: 4, bonus: 1 });
    expect(lines).toContain('+67% to all resistances. Poison and chill wear off 125% faster.');
    expect(lines.slice(-2)).toEqual(['Next level:', '+70% to all resistances. Poison and chill wear off 150% faster.']);
    // At its maximum there is no next level, and nothing says "per level".
    const maxed = hoverLines({ kind: 'passive', id: 'naturalResistance', level: 5, bonus: 0 });
    expect(maxed.at(-1)).toBe('+67% to all resistances. Poison and chill wear off 125% faster.');
    expect(maxed.join(' ')).not.toMatch(/per level/);
  });

  test('a passive card says what the level it takes the passive to gives', () => {
    const b = buildOf('barbarian', 20, {}, { naturalResistance: 2 });
    const choice: Choice = { type: 'passive', id: 'naturalResistance', level: 3 };
    expect(describeChoice(choice, b).text).toBe('+58% to all resistances. Poison and chill wear off 75% faster.');
  });
});

describe("the Barbarian's damage taken: Shout's and Battle Orders' guard, Berserk's exposure (HOR-1101; barbarian.ts keepBuffs, combat.ts takeHit)", () => {
  /** What a hit of 100 of `element` takes off a Barbarian holding `skills`, after `seconds` of a fight in reach. */
  function taken(skills: Partial<Record<SkillId, number>>, physical: boolean) {
    const player = newPlayer('barbarian', {} as HeroView);
    player.maxLife = player.life = 1e6;
    const world = castWorld('barbarian', [dummy(40, 0, 24)], player) as World;
    // A fight's few seconds: the buff cast, Berserk swinging at what's in reach.
    castOnce(world, build(skills), Object.keys(skills)[0] as SkillId, 0.5);
    const before = player.life;
    takeHit(world, 100, physical, physical ? null : 'fire');
    return before - player.life;
  }

  test("Battle Orders gives life and no guard, as D2's gives no Defense; Shout and Werebear give Defense (HOR-5089)", () => {
    expect(SKILLS.battleOrders.describe(1)).toBe('You have 35% more life and mana, renewed every 12 seconds.');
    expect(SKILLS.shout.describe(1)).toMatch(/your Defense is \d+% higher/);
    expect(SKILLS.wearbear.describe(1)).toMatch(/\+\d+% Defense/);
    expect(taken({ battleOrders: 1 }, false)).toBeCloseTo(taken({ bash: 1 }, false), 6);
    expect(taken({ battleOrders: 1 }, true)).toBeCloseTo(taken({ bash: 1 }, true), 6);
  });

  test("Berserk's exposure reaches physical hits alone, as D2's Defense of 0 does, for a second after each blow", () => {
    expect(SKILLS.berserk.cooldown(1)).toBeLessThan(1);
    expect(SKILLS.berserk.describe(1)).toMatch(/30% more physical damage for 1 second after\.$/);
    expect(taken({ berserk: 1 }, false)).toBeCloseTo(taken({ bash: 1 }, false), 6);
    expect(taken({ berserk: 1 }, true)).toBeCloseTo(taken({ bash: 1 }, true) * 1.3, 6);
  });
});

describe("the Barbarian's weapon masteries (HOR-1102; barbarian.ts keepMastery, items.ts heldType): D2's, each for its own weapon", () => {
  /** What `passives` add to his physical damage, holding a weapon of D2 item type `weapon` (unset: his Hand Axe). */
  const masteries = (passives: Partial<Record<PassiveId, number>>, weapon?: string) => {
    const p = newPlayer('barbarian', {} as HeroView);
    if (weapon) p.weaponType = weapon;
    const before = p.mastery.physical;
    syncPassives(p, passives);
    return p.mastery.physical - before;
  };
  const ALL = { axeMastery: 5, swordMastery: 5, maceMastery: 5, poleArmMastery: 5, spearMastery: 5 } as const;

  test("D2's masteries share one calc, each for its own weapon: Sword Mastery is Axe Mastery's equal, and two don't add up", () => {
    expect(masteries({ swordMastery: 5 }, 'swor')).toBeCloseTo(masteries({ axeMastery: 5 }), 6);
    expect(masteries({ axeMastery: 5, swordMastery: 5 })).toBeCloseTo(masteries({ axeMastery: 5 }), 6);
    expect(masteries({ axeMastery: 5, swordMastery: 5 }, 'swor')).toBeCloseTo(masteries({ axeMastery: 5 }), 6);
  });

  test('with his starting Hand Axe only Axe Mastery counts; all five give what it gives alone', () => {
    // D2's ln34 at the card's 5, D2's 20 points: 28% and 5% a level, +123% (HOR-8656).
    expect(masteries({ axeMastery: 5 })).toBeCloseTo(1.23, 6);
    for (const id of ['swordMastery', 'maceMastery', 'poleArmMastery', 'spearMastery'] as PassiveId[]) expect(masteries({ [id]: 5 }), id).toBe(0);
    expect(masteries(ALL)).toBeCloseTo(masteries({ axeMastery: 5 }), 6);
  });

  test("D2's curve at the D2 level (HOR-8656): +28% at the card's first level (D2's 4), and gear's +skills count 2.5 D2 levels each", () => {
    expect(masteries({ axeMastery: 1 })).toBeCloseTo(0.43, 6);
    const p = newPlayer('barbarian', {} as HeroView);
    const before = p.mastery.physical;
    p.allSkills += 4;
    syncPassives(p, { axeMastery: 5 });
    // 20 points and 4 gear levels, 30 of D2's: 28% + 5% × 29.
    expect(p.mastery.physical - before).toBeCloseTo(1.73, 6);
  });

  test("each weapon's own, through D2's item types: a throwing axe is an axe, a scepter a blunt weapon, a javelin a spear", () => {
    const axe = masteries({ axeMastery: 5 });
    expect(masteries(ALL, 'taxe')).toBeCloseTo(axe, 6);
    expect(masteries({ maceMastery: 5 }, 'scep')).toBeCloseTo(axe, 6);
    expect(masteries({ maceMastery: 5 }, 'hamm')).toBeCloseTo(axe, 6);
    expect(masteries({ spearMastery: 5 }, 'jave')).toBeCloseTo(axe, 6);
    expect(masteries({ poleArmMastery: 5 }, 'pole')).toBeCloseTo(axe, 6);
    expect(masteries({ poleArmMastery: 5 }, 'spea')).toBe(0);
  });

  test('the weapon he puts on sets it (items.ts applyGear): a Long Sword turns Sword Mastery on and Axe Mastery off', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const physical = p.mastery.physical;
    syncPassives(p, { axeMastery: 5, swordMastery: 5 });
    expect(p.mastery.physical - physical).toBeCloseTo(1.23, 6);
    const sword = gearTotals({ weapon: rollBase('Long Sword', 'normal', 1, 30) });
    applyGear(p, sword, 1);
    expect(p.weaponType).toBe('swor');
    const worn = p.mastery.physical;
    syncPassives(p, { axeMastery: 5, swordMastery: 5 });
    expect(p.mastery.physical).toBeCloseTo(worn, 6);
    applyGear(p, sword, -1);
    expect(p.weaponType).toBeUndefined();
    syncPassives(p, { axeMastery: 5, swordMastery: 5 });
    expect(p.mastery.physical - physical).toBeCloseTo(1.23, 6);
  });

  test('a weapon put on or taken off moves it at the next sync', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    const physical = p.mastery.physical;
    syncPassives(p, { swordMastery: 5 });
    expect(p.mastery.physical).toBeCloseTo(physical, 6);
    p.weaponType = 'swor';
    syncPassives(p, { swordMastery: 5 });
    expect(p.mastery.physical).toBeCloseTo(physical + 1.23, 6);
    delete p.weaponType;
    syncPassives(p, { swordMastery: 5 });
    expect(p.mastery.physical).toBeCloseTo(physical, 6);
    // And the passive gone with a sword in hand leaves nothing behind.
    p.weaponType = 'swor';
    syncPassives(p, { swordMastery: 5 });
    syncPassives(p, {});
    expect(p.mastery.physical).toBeCloseTo(physical, 6);
  });
});

describe("Fire Claws (HOR-1103, HOR-4942; druid.ts fireClawsFire, items.ts fireClawsAdds): D2's own fire on the claw's blow", () => {
  test('the claw stays a physical weapon blow', () => {
    expect(SKILLS.wearwolf.element).toBe('physical');
  });

  test("its fire is D2's: skills.txt EMin/EMax at the passive's D2 level, 22% a hard point of its four fire skills at the synergies' half", () => {
    const p = newPlayer('druid', {} as HeroView);
    syncPassives(p, { fireClaws: 5 });
    expect(fireClawsFire({ player: p, held: [] })).toBeCloseTo(253.5, 6);
    // Molten Boulder held is 20 points, and Firestorm evolved into it 20 more: +11% a point, 40 points, ×5.4.
    const held = [{ id: 'moltenBoulder', level: 1 }] as unknown as World['held'];
    expect(fireClawsFire({ player: p, held })).toBeCloseTo(253.5 * (1 + 0.11 * 40), 6);
  });

  test(`"wereform claws burn with it": its fire joins the claw's blow, on top of Feral Rage, as D2's does`, () => {
    const p = newPlayer('druid', {} as HeroView);
    syncPassives(p, { feralRage: 5, fireClaws: 5 });
    const learned = build({ wearwolf: 8 }, { feralRage: 5, fireClaws: 5 });
    const without = shownDamage(p, learned, { id: 'wearwolf', level: 8 })!.min;
    fireClawsAdds(p, fireClawsFire({ player: p, held: [] }));
    expect(shownDamage(p, learned, { id: 'wearwolf', level: 8 })!.min).toBeGreaterThan(without);
    expect(p.weaponElements?.fire).toBeGreaterThan(0);
  });
});

describe("the Valkyrie and the respec (HOR-1104; upgrades.ts respecChoice, respecSlot: HOR-154)", () => {
  /** How often 300 hands of a full build at `level` offer `id` as a respec, and what each would replace. */
  const offered = (b: Build, id: SkillId) => {
    seedRandom(5);
    const replaces = new Set<string>();
    let n = 0;
    for (let i = 0; i < 300; i++) {
      for (const c of rollChoices(b, 3)) {
        if (c.type !== 'respec' || c.id !== id) continue;
        n++;
        replaces.add(c.replaces);
      }
    }
    return { n, replaces };
  };
  const amazon = () => buildOf('amazon', 40, { magicArrow: 8, fireArrow: 8, jab: 8, impale: 8, powerStrike: 8, poisonJavelin: 8 });

  test("D2's late skills all come by the respec, the Valkyrie too: her tree has no early skill, so she takes the place of one of any tree", () => {
    const valkyrie = offered(amazon(), 'valkyrie');
    expect(valkyrie.n).toBeGreaterThan(0);
    // The lowest of them (Magic Arrow and Jab are level 1), the least levelled first: the same rule as every respec.
    for (const id of valkyrie.replaces) expect(['magicArrow', 'jab'], id).toContain(id);
  });

  test("every other late skill still trades within its own tree: a full Sorceress holding Inferno is offered the Hydra for a fire skill", () => {
    const sorceress = buildOf('sorceress', 40, { fireBolt: 8, inferno: 8, iceBolt: 8, frostNova: 8, chargedBolt: 8, staticField: 8 });
    const hydra = offered(sorceress, 'hydra');
    expect(hydra.n).toBeGreaterThan(0);
    for (const id of hydra.replaces) expect(SKILLS[id as SkillId].tree, id).toBe(SKILLS.hydra.tree);
    // With no fire skill held, none: the Hydra never takes a cold or lightning slot.
    expect(offered(buildOf('sorceress', 40, { iceBolt: 8, frostNova: 8, iceBlast: 8, chargedBolt: 8, staticField: 8, nova: 8 }), 'hydra').n).toBe(0);
  });
});

describe("a catalyst's card (HOR-1105; upgrades.ts heldBases): every evolution it sets off", () => {
  /** The card's evolution lines, each as plain text. */
  const card = (cls: ClassName, level: number, skills: Partial<Record<SkillId, number>>, passive: PassiveId) => {
    const b = buildOf(cls, level, skills);
    const choice = rollChoices(b, 1000).find((c: Choice) => c.type === 'passive' && c.id === passive)!;
    const view = describeChoice(choice, b);
    return [view.evolution, ...(view.alsoEvolves ?? [])].filter((line) => !!line).map((line) => evolutionText(line!));
  };

  test('the card names every evolution it will set off, each with what it still needs', () => {
    expect(card('assassin', 24, { clawsOfThunder: 1, shadowWarrior: 8 }, 'weaponBlock')).toEqual([
      'Evolves Shadow Warrior into Shadow Master, also needs: from level 30',
      'A chest now evolves Claws of Thunder into Blades of Ice',
    ]);
    expect(card('assassin', 24, { bladeSentinel: 8, dragonTail: 1 }, 'quickness')).toEqual([
      'A chest now evolves Blade Sentinel into Blade Fury',
      'A chest now evolves Dragon Tail into Dragon Flight',
    ]);
  });

  test('a chain evolves one held base at a time: Lycanthropy beside Werebear names Maul only', () => {
    expect(card('druid', 24, { wearbear: 8 }, 'shapeShifting')).toEqual(['A chest now evolves Werebear into Maul']);
  });
});

describe("Holy Shield and Exile (HOR-1106; paladin.ts:1245-1265, :1495-1520; combat.ts blockChance)", () => {
  /** His chance to block standing still, Holy Shield 8 up, at character `level` with `dexterity`. */
  const block = (level: number, dexterity: number) => {
    const p: Player = newPlayer('paladin', {} as HeroView);
    p.level = level;
    p.dexterity = dexterity;
    castOnce(castWorld('paladin', [dummy(60, 0)], p), build({ holyShield: 8 }), 'holyShield', 0.1);
    p.stillFor = 1;
    return blockChance(p);
  };

  test('main: "+35% Chance to Block" is 3% when it opens (level 24) and 1% from level 45, on the class\'s 20 Dexterity', () => {
    expect(SKILLS.holyShield.describe(8)).toContain('+35% Chance to Block');
    expect(block(24, 20)).toBeLessThanOrEqual(0.06);
    expect(block(45, 20)).toBeLessThanOrEqual(0.02);
  });

  /** What the smite deals at a block, Holy Shield `level` or Exile up. */
  const smite = (id: 'holyShield' | 'exile', level: number) => {
    const p: Player = newPlayer('paladin', {} as HeroView);
    const target = dummy(40, 0, 24);
    const world = castWorld('paladin', [target], p);
    castOnce(world, build({ [id]: level }), id, 0.1);
    const before = target.hits.length;
    // The blessed shield smites the nearest monster, the one in reach here (paladin.ts smiteBack).
    p.onBlock?.(world);
    return target.hits.slice(before).reduce((a, b) => a + b, 0);
  };

  test("main: Exile's smite is 40, below the 57 of the maxed Holy Shield it replaces (\"at its height\")", () => {
    expect(SKILLS.exile.describe(1)).toMatch(/^Holy Shield at its height/);
    expect(smite('exile', 1)).toBeLessThan(smite('holyShield', 8));
  });

  test.fails("Exile smites at least as hard as Holy Shield at its height", () => {
    expect(smite('exile', 1)).toBeGreaterThanOrEqual(smite('holyShield', 8));
  });
});

describe("the Zealot's Passion and Fanaticism (HOR-1108; paladin.ts mightDamage, fanaticDamage, Passion)", () => {
  // Each melee evolution with its build's own damage passives at their maximum.
  const passion = (o: Parameters<typeof inHorde>[2]) => deal('paladin', { fanaticZeal: 1 }, o, { might: 5, fanaticism: 5 });
  const frenzy = (o: Parameters<typeof inHorde>[2]) => deal('barbarian', { frenzy: 1 }, o, { axeMastery: 5 });
  const berserk = (o: Parameters<typeof inHorde>[2]) => deal('barbarian', { berserk: 1 }, o, { axeMastery: 5 });

  test("Fanaticism 5 adds 373% physical damage, Might 5 230%: D2's ln56 and ln34 at 20 points (HOR-5324; half of them before)", () => {
    const gain = (passives: Partial<Record<PassiveId, number>>) => {
      const p = newPlayer('paladin', {} as HeroView);
      const before = p.mastery.physical;
      syncPassives(p, passives);
      return p.mastery.physical - before;
    };
    expect(gain({ fanaticism: 5 })).toBeCloseTo(3.73, 6);
    expect(gain({ might: 5 })).toBeCloseTo(2.3, 6);
  });

  // Frenzy's horde was half the Werewolf's Fury's until HOR-1186 put its blow on D2's curve; the two now deal alike,
  // and Passion about 0.6 of them (it was 0.56 of Fury's before). The Zealot's clear stands in the ladder (HOR-1156).
  test("the Zealot's evolution, with its build's auras, deals at least half the other classes' melee evolutions with theirs in a horde, three quarters on a boss", () => {
    expect(passion(HORDE).horde).toBeGreaterThanOrEqual(frenzy(HORDE).horde * 0.5);
    expect(passion(BOSS_NEAR).boss).toBeGreaterThanOrEqual(berserk(BOSS_NEAR).boss * 0.75);
  });

  // Above maxed Zeal's. Its bound against the other classes' melee was read here on bare heroes (under Claws of Thunder's
  // horde and the Fury Werewolf's boss): under D2's recipe (HOR-6337) a bare hero strikes with his starting weapon, where
  // his auras outweigh what a weapon brings, so the bound is read where the heroes hold theirs, the archetype ladder's
  // kits (tests/ladder.test.ts, the Zealot's in the band) and the live heroes' wall (×1.00 of live code).
  test("and it's no runaway: above maxed Zeal's, its bound against the others' read by the ladder", () => {
    expect(passion(HORDE).horde).toBeGreaterThan(deal('paladin', { zeal: 8 }, HORDE, { might: 5, fanaticism: 5 }).horde);
  });
});
