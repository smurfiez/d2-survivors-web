// Evolutions grow with gear's +skills as their bases do (HOR-387): an evolution at level 1 + N deals what it did at 1,
// times what its base gains from maxLevel to maxLevel + N (kit.ts evolvedScale), so a geared hero never loses damage
// by evolving. And the character screen counts what an area evolution deals to the monsters around (SkillDamage.around).
// No evolution of any class deals less than its maxed base, by a measure that fits it (HOR-391), but any later found
// weaker (OPEN), until their tickets land.
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, slain, SKILLS } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { AROUND, evolvedBoost, evolvedScale, type ClassName } from '../src/game/classes/kit.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { applyGear, gearTotals } from '../src/game/items.ts';
import { D2_RECIPE } from '../src/game/weaponRecipe.ts';
import { shownDamage } from '../src/game/skillDamage.ts';
import { HORDE, holding, inHorde } from './hordeArena.ts';

const CLASSES: ClassName[] = ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer', 'druid', 'assassin'];
const PLUS = [0, 3, 6];

/**
 * A hero of `cls` holding a mid-run weapon of +200% Enhanced Damage: a weapon skill strikes with it under D2's recipe
 * (HOR-6337), and the parts that keep today's model take its Attack Damage, as a hero who has evolved a skill swings
 * one. A bare hero's starting weapon (a Hand Axe's 4.5) let a skill's flat damage (Bash's) outweigh an evolution's
 * percentage. Spells take no part of it.
 */
const MID_RUN: Partial<Record<ClassName, string>> = { amazon: 'Matriarchal Javelin', assassin: 'Suwayyah', barbarian: 'Berserker Axe', druid: 'Berserker Axe', paladin: 'Berserker Axe' };
function newHero(cls: ClassName) {
  const player = newPlayer(cls, {} as HeroView);
  const base = MID_RUN[cls];
  if (base) applyGear(player, gearTotals({ weapon: { id: `mid-${cls}`, base, type: 'weapon', rarity: 'magic', name: base, level: 1, mods: [{ stat: 'enhancedDamage', value: 200 }] } }), 1);
  return player;
}

const probe = (cls: ClassName) => ({ player: newHero(cls), synergy: 1 });

/** Every base skill that deals damage and evolves into one that does: [class, base, evolution]. */
const PAIRS = CLASSES.flatMap((cls) =>
  (Object.entries(kitFor(cls)!.skills) as [SkillId, (typeof SKILLS)[SkillId]][])
    // Not an armor's, whose hits come as monsters strike the hero: no rate a second to compare.
    .filter(([, def]) => def.evolution && def.damage && SKILLS[def.evolution.into as SkillId].damage && !def.damage(probe(cls), def.maxLevel).struck)
    .map(([id, def]) => [cls, id, def.evolution!.into as SkillId] as const),
);

/** What the character screen shows `id` dealing a second at `level`, with +`plus` to all skills. */
function shown(cls: ClassName, id: SkillId, level: number, plus: number) {
  const player = newHero(cls);
  player.allSkills = plus;
  return shownDamage(player, build({ [id]: level }), { id, level })?.perSecond ?? 0;
}

/** A pack of 81 still monsters 30 px apart in front of the hero. */
function packOf81() {
  const pack = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) pack.push(dummy(60 + i * 30, -120 + j * 30));
  return pack;
}

/** What one cast deals to the pack, over its recharge: the card level's, as gear's +skills never raise it (HOR-901, HOR-1096). */
function inCrowd(cls: ClassName, id: SkillId, level: number, plus: number) {
  seedRandom(7);
  const player = newHero(cls);
  player.allSkills = plus;
  const pack = packOf81();
  castOnce(castWorld(cls, pack, player), build({ [id]: level }), id, 4);
  const dealt = pack.reduce((sum, d) => sum + d.hits.reduce((a, b) => a + b, 0), 0);
  return dealt / (SKILLS[id].cooldown(level) * player.castSpeed);
}

/** What a fight deals a second: FIGHT seconds of casting at the pack as a run does, a monster falling among it every FALL. */
const FIGHT = 15;
const FALL = 0.25;
/** The bodies' life: D2's 50 hit points, a Normal Act II monster's. */
const BODY = 50 * LIFE_PER_HP;
function inFight(cls: ClassName, id: SkillId, level: number, plus: number) {
  seedRandom(7);
  const player = newHero(cls);
  player.allSkills = plus;
  const pack = packOf81();
  let next = 0;
  castFor(castWorld(cls, pack, player), build({ [id]: level }), FIGHT, (world) => {
    if (world.time < next) return;
    next = world.time + FALL;
    world.enemies.push(slain(75 + Math.floor(simRandom() * 9) * 30, -105 + Math.floor(simRandom() * 9) * 30, BODY));
  });
  return pack.reduce((sum, d) => sum + d.hits.reduce((a, b) => a + b, 0), 0) / FIGHT;
}

/**
 * What the skills audit's horde takes a second (tests/hordeArena.ts): 30 monsters that walk in, die and are replaced.
 * Their life grows with +`plus` as an evolution's damage does at least (evolvedBoost), so the fight stays as hard as at
 * +0: a horde that dies as fast as it walks in measures its walk, not what's cast at it.
 */
function inTheHorde(cls: ClassName, id: SkillId, level: number, plus: number, tougher = 1) {
  const player = newHero(cls);
  player.allSkills = plus;
  const horde = { count: HORDE.horde.count, life: HORDE.horde.life * evolvedBoost(1 + plus) * tougher };
  return inHorde(cls, holding({ [id]: level }), { ...HORDE, horde, player }).horde;
}

/** The ways to measure what a skill deals a second at `level` with +`plus` to all skills. */
const MEASURES = { screen: shown, pack: inCrowd, fight: inFight, horde: inTheHorde };

/**
 * The measure that fits each evolution (HOR-391), where it isn't the character screen's per second (one monster, and
 * AROUND more for an area):
 *  - pack: what crowds it, bursts and pierces through the whole of one where the screen counts a few.
 *  - fight: what lives on and comes on top, or feeds on the fallen: a sentry's shots, a pack beast's company, a
 *    corpse's blast.
 *  - horde: what clears a horde that walks in and dies, where still, immortal dummies can't tell a ring or a stomp on
 *    everything near from one strike or blow poured into one (HOR-1098): Nova's, Ice Bolt's, the claws' and Maul's.
 */
const FITS: Partial<Record<SkillId, keyof typeof MEASURES>> = {
  frenzy: 'pack',
  chainLightning: 'pack',
  boneSpear: 'pack',
  cycleOfLife: 'pack',
  royalStrike: 'horde',
  mindBlast: 'pack',
  dragonTail: 'pack',
  wakeOfFireSentry: 'fight',
  deathSentry: 'fight',
  poisonExplosion: 'fight',
  summonFenris: 'fight',
  thunderStorm: 'horde',
  frozenOrb: 'horde',
  bladesOfIce: 'horde',
  shockWave: 'horde',
  // Its kick and its base's fire round its mark, where it flies to the thickest pack (HOR-4210): the walking horde
  // measures both.
  dragonFlight: 'horde',
};

/**
 * A pair measured in a horde this many times tougher. Claws of Thunder → Blades of Ice (HOR-5354): at Phoenix Strike's
 * pace both claws kill what walks in as fast as it comes (9 a second at +0), and the thunder's bolts, flying past the
 * claw's reach, catch the next ones on their way, so HORDE's measured its bolts' reach, not damage. Blades of Ice
 * deals more on the screen, in a pack and in a fight at every +level; at three times the life it deals more here too.
 * HOR-7534 put her weapon in her releases, about three times them with this hero's mid-run weapon, and at three times
 * the life the horde measured the bolts' reach again (0.96 at +3): at nine it's damage once more.
 */
const TOUGHER: Partial<Record<SkillId, number>> = { bladesOfIce: 9 };

/** The evolutions the skills audit found weaker than their maxed base where their build plays, until their tickets land. */
// HOR-4210 left it: Dragon Flight's one teleport kick dealt a thirteenth of Dragon Tail's kick and fire in a pack, and now
// carries that fire.
// HOR-6430: with a mid-run claw, Dragon Flight's kick and fire deal less than Dragon Tail's in the horde, on live code
// too (its heroes held no weapon until HOR-6337, which hid it).
const OPEN: Partial<Record<SkillId, string>> = { dragonFlight: 'HOR-6430' };

describe('evolutions grow with +skills as their bases do (HOR-387)', () => {
  test('at no +skills an evolution deals what it always did', () => {
    for (const [, , into] of PAIRS) expect(evolvedScale(into, 1)).toBe(1);
  });

  // A weapon skill under D2's recipe grows with +skills by its own D2 percentage at the class's rate (HOR-6337,
  // weaponRecipe.ts d2SkillLevel), its base by its own: never less than its base still holds (HOR-391, below), the
  // ratio between them as +skills rise isn't held to.
  const recipe = (cls: ClassName, id: SkillId) => D2_RECIPE.has(cls) && SKILLS[id].growth !== undefined;
  test.each(PAIRS.filter(([cls, base, into]) => !recipe(cls, into) && !recipe(cls, base)))('%s %s → %s: it never falls further behind its base, and grows at least 15% a level', (cls, base, into) => {
    const max = SKILLS[base].maxLevel;
    const ratio = PLUS.map((b) => shown(cls, into, 1, b) / shown(cls, base, max, b));
    expect(ratio[1]).toBeGreaterThanOrEqual(ratio[0] * 0.99);
    expect(ratio[2]).toBeGreaterThanOrEqual(ratio[0] * 0.99);
    for (const b of [3, 6]) expect(evolvedScale(into, 1 + b)).toBeGreaterThanOrEqual(evolvedBoost(1 + b));
  });

  // The bow and javelin Amazon's and the fire and cold Sorceress's lines (claims 2 and 6 of
  // docs/balance/2026-10-16-player-feedback.md), where one cast in a pack is a fair measure of what each deals.
  const FAIR = PAIRS.filter(([cls, , into]) => cls === 'amazon' || ['fireBall', 'meteor', 'glacialSpike', 'blizzard', 'chainLightning'].includes(into));

  test.each(FAIR)('%s %s → %s: never deals less than its base in a pack, at +0, +3 and +6', (cls, base, into) => {
    const max = SKILLS[base].maxLevel;
    for (const b of PLUS) expect(inCrowd(cls, into, 1, b), `+${b}`).toBeGreaterThanOrEqual(inCrowd(cls, base, max, b));
  });

  const noLess = (cls: ClassName, base: SkillId, into: SkillId) => {
    const fits = FITS[into] ?? 'screen';
    const measure = fits === 'horde' ? (c: ClassName, id: SkillId, l: number, b: number) => inTheHorde(c, id, l, b, TOUGHER[into] ?? 1) : MEASURES[fits];
    const max = SKILLS[base].maxLevel;
    for (const b of PLUS) expect(measure(cls, into, 1, b), `+${b}`).toBeGreaterThanOrEqual(measure(cls, base, max, b) * (1 - 1e-9));
  };
  test.each(PAIRS.filter(([, , into]) => !OPEN[into]))(
    '%s %s → %s: never deals less than its base by the measure that fits it, at +0, +3 and +6 (HOR-391)',
    { timeout: 60_000 },
    noLess,
  );
  // HOR-1092 to HOR-1095 and HOR-4210 landed. A downgrade found later goes in OPEN, pinned here until it's fixed.
  const open = PAIRS.filter(([, , into]) => OPEN[into]);
  if (open.length) test.fails.each(open)('%s %s → %s: open, its ticket in OPEN (the skills audit)', { timeout: 60_000 }, noLess);

  test('every open downgrade is a pair, measured in the horde', () => {
    for (const into of Object.keys(OPEN) as SkillId[]) {
      expect(PAIRS.some(([, , i]) => i === into)).toBe(true);
      expect(FITS[into]).toBe('horde');
    }
  });

  test.each(FAIR.filter(([cls]) => cls === 'amazon'))('%s %s → %s: nor on the character screen', (cls, base, into) => {
    const max = SKILLS[base].maxLevel;
    for (const b of PLUS) expect(shown(cls, into, 1, b), `+${b}`).toBeGreaterThanOrEqual(shown(cls, base, max, b));
  });
});

describe("the character screen counts an area's others (HOR-387)", () => {
  test.each([
    ['amazon', 'freezingArrow'],
    ['amazon', 'seekerArrow'],
    ['amazon', 'lightningFury'],
    ['sorceress', 'meteor'],
  ] as const)('%s %s: its burst, fork or hunt on to AROUND more monsters is in its per second', (cls, id) => {
    const player = newHero(cls);
    const s = shownDamage(player, build({ [id]: 1 }), { id, level: 1 })!;
    const d = SKILLS[id].damage!({ player, synergy: 1 + s.synergy }, 1);
    expect(d.around).toBeGreaterThan(0);
    const single = ((s.min + s.max) / 2) * s.rate * (1 + s.crit);
    expect(s.perSecond!).toBeCloseTo(single + d.around! / s.recharge!, 6);
    expect(AROUND).toBe(3);
  });
});

describe('the character screen ranks an evolution with an area above its base (HOR-4151)', () => {
  test('Blade Shield reads more than the Blade Fury it replaces', () => {
    for (const plus of PLUS) expect(shown('assassin', 'bladeShield', 1, plus), `+${plus}`).toBeGreaterThan(shown('assassin', 'bladeFury', 1, plus));
  });
  // HOR-6430: under D2's recipe (HOR-6337) Dragon Claw's blows take a mid-run claw's damage, Dragon Tail's kick keeps
  // today's, and the screen reads Dragon Claw higher; in a pack (HOR-391's measure above) Dragon Tail deals more.
  test.fails("Dragon Tail reads more than the Dragon Claw it replaces, its fire's others counted (open: HOR-6430)", () => {
    for (const plus of PLUS) expect(shown('assassin', 'dragonTail', 1, plus), `+${plus}`).toBeGreaterThan(shown('assassin', 'dragonClaw', 1, plus));
  });
});
