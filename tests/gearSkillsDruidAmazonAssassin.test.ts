// HOR-5261, the owner (1-2 Nov): "items that give skills should give that skill and only that skill at that level", and
// "the oskill, if it has conditions, should work as intended, as in D2". The Druid's, the Amazon's and the Assassin's
// skills an item gives, measured as a run casts them: each is D2 1.14's skill at the item's level (skills.txt), with
// D2's conditions, and none of what the class's own carries. What was wrong (each test below fails on the code before):
//  - Wolfhowl's Summon Dire Wolf gave its wolves a maxed one's +525% life, D2's at level 15 +400%; Beast's Summon
//    Grizzly a maxed one's +215% damage, D2's at 13 +145%; the strip read a maxed wolf's or grizzly's blow.
//  - Wolfhowl's Feral Rage gave a Barbarian its physical damage whatever his form: D2's is the werewolf's alone.
//  - Infinity's and Rain's Cyclone Armor absorbed at the item's share of 5 levels (5 of 5, D2's 20, for Infinity's 21)
//    with the Druid's winds' synergy, and gave any class our passive's +10% cold damage a level.
//  - Gargoyle's Bite's Plague Javelin and Hellrack's Immolation Arrow poisoned and blasted the evolution's whatever
//    the item's level: they have no skills.txt columns in d2Damage.ts, so castAt's scale was 1.
//  - Peace's and Sanctuary's Slow Missiles slowed missiles 10% a level of the item's share of 5; D2's slows them to a
//    third of their speed at any level.
//  - Delirium's Mind Blast stunned the evolution's 2 s whatever the item's level.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castFor, castWorld, dummy, SKILLS, type Dummy } from './castWorld.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import { cycloneAbsorb, direLife, gearSpiritBoon, grizzlyMight, lycanLife, PACK_BLOWS } from '../src/game/classes/druid.ts';
import { GEAR_SLOW, immolationGearShare, plagueGearShare } from '../src/game/classes/amazon.ts';
import { mindBlastGearStun } from '../src/game/classes/assassin.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { GEAR_PASSIVES, gearLevel, gearSource, rollProcs, venomDose } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { LIFE_SCALE, lentTotal } from '../src/game/life.ts';
import { minionsOf } from '../src/game/minions.ts';
import type { Player, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * A hero of `cls` with no skills of her own, wearing gear that casts `gear`, played `seconds` as a run's frame plays
 * her; `every` runs at the top of each frame.
 */
function wear(cls: ClassName, gear: Record<string, number>, seconds = 1, world = castWorld(cls, [dummy(120, 0)]), every?: (w: World) => void) {
  world.player.gearSkills = gear;
  castFor(world, build({}), seconds, (w) => {
    every?.(w);
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  return world;
}

/** Her life without what skills lend her for now. */
const own = (p: Player) => p.maxLife - lentTotal(p);

/** The beast of `group` gear `charge` raised on a Paladin. */
const beastOf = (charge: string, group: string) => minionsOf(wear('paladin', { [charge]: 10 }, 0.2), group)[0];

/** The smallest hit the monster took from what `charge` cast on a Paladin over `seconds`: one part, crit or not. */
function leastHit(charge: string, seconds = 3) {
  const target = dummy(150, 0);
  wear('paladin', { [charge]: 30 }, seconds, castWorld('paladin', [target]));
  expect(target.hits.length).toBeGreaterThan(0);
  return Math.min(...target.hits);
}

describe("the Druid's skills from gear are D2's at the item's level (HOR-5261)", () => {
  test("Wolfhowl's level 15 Summon Dire Wolf gives its wolves D2's +400% life, not a maxed one's +525%", () => {
    const at15 = beastOf('charge:summonFenris:15', 'direWolf');
    const at20 = beastOf('charge:summonFenris:20', 'direWolf');
    expect(at15.maxLife / at20.maxLife).toBeCloseTo((1 + direLife(15)) / (1 + direLife(20)), 6);
    expect(direLife(15)).toBeCloseTo(4, 9);
    // Its bite is D2's at 15 (castAt's scale), as it was.
    expect(at15.damage / at20.damage).toBeCloseTo(d2LevelScale('summonFenris', 15), 6);
  });

  test("Beast's level 13 Summon Grizzly swipes with D2's +145% damage, not a maxed one's +215%", () => {
    const at13 = beastOf('charge:summonGrizzly:13', 'grizzly');
    const at20 = beastOf('charge:summonGrizzly:20', 'grizzly');
    expect(at13.damage / at20.damage).toBeCloseTo((d2LevelScale('summonGrizzly', 13) * (1 + grizzlyMight(13))) / (1 + grizzlyMight(20)), 6);
    expect(grizzlyMight(13)).toBeCloseTo(1.45, 9);
    // Its life has no Dire Wolf's in it at any level.
    expect(at13.maxLife).toBeCloseTo(at20.maxLife, 6);
  });

  test("the skill strip reads the wolves' and the grizzly's blows at the item's level", () => {
    expect(SKILLS.summonSpiritWolf.gearDescribe?.(20)).toContain(`dealing ${PACK_BLOWS.spiritWolf}.`);
    expect(SKILLS.summonFenris.gearDescribe?.(20)).toContain(`dealing ${PACK_BLOWS.direWolf}.`);
    expect(SKILLS.summonGrizzly.gearDescribe?.(20)).toContain(`dealing ${PACK_BLOWS.grizzly}.`);
    expect(SKILLS.summonSpiritWolf.gearDescribe?.(18)).toBe('Up to 5 spirit wolves fight beside you, each sweeping bite dealing 140.');
    expect(SKILLS.summonFenris.gearDescribe?.(15)).toBe('Up to 3 dire wolves fight beside you, each sweeping bite dealing 178.');
    expect(SKILLS.summonGrizzly.gearDescribe?.(13)).toBe('A grizzly fights beside you, each splashing swipe dealing 1862.');
  });

  test("Wolfhowl's Feral Rage gives a Barbarian its physical damage only as a werewolf, as D2's", () => {
    const wolfhowl = { 'oskill:wearwolf': 3, 'oskill:feralRage': 5, 'oskill:shapeShifting': 6 };
    const bare = wear('barbarian', {}).player.mastery.physical;
    const wolf = wear('barbarian', wolfhowl).player;
    expect(wolf.mastery.physical - bare).toBeCloseTo(0.08 * (5 + Math.max(0, wolf.allSkills)), 9);
    // The werewolf rested on the skill strip: no werewolf, no Feral Rage.
    const rested = castWorld('barbarian', [dummy(120, 0)]);
    rested.player.restedGear = ['wearwolf'];
    wear('barbarian', wolfhowl, 1, rested);
    expect(rested.player.passiveLevels?.feralRage).toBeGreaterThan(0);
    expect(rested.player.mastery.physical).toBeCloseTo(bare, 9);
  });

  test("Infinity's level 21 Cyclone Armor absorbs D2's 280 at level 21 on a Sorceress, with none of the Druid's cold damage", () => {
    const world = castWorld('sorceress', []);
    const cold = world.player.mastery.cold;
    wear('sorceress', { 'charge:cycloneArmor:21': 30 }, 0.5, world);
    expect(world.player.absorbHit?.(world, 1e6, 'fire')).toBeCloseTo(cycloneAbsorb(21) * LIFE_SCALE, 6);
    expect(cycloneAbsorb(21)).toBe(280);
    expect(world.player.mastery.cold).toBeCloseTo(cold, 9);
  });

  test("a Druid's winds don't grow Infinity's Cyclone Armor; his own still takes them and its cold damage", () => {
    const gear = castWorld('druid', []);
    gear.held = [{ id: 'hurricane', level: 1 } as never];
    wear('druid', { 'charge:cycloneArmor:21': 30 }, 0.5, gear);
    expect(gear.player.absorbHit?.(gear, 1e6, 'fire')).toBeCloseTo(280 * LIFE_SCALE, 6);
    const his = castWorld('druid', []);
    his.held = [{ id: 'hurricane', level: 1 } as never];
    const cold = his.player.mastery.cold;
    syncPassives(his.player, { cycloneArmor: 5 });
    expect(his.player.absorbHit?.(his, 1e6, 'fire')).toBeCloseTo(cycloneAbsorb(20, 60) * LIFE_SCALE, 6);
    expect(his.player.mastery.cold - cold).toBeCloseTo(0.5, 9);
  });
});

describe("the Amazon's skills from gear are D2's at the item's level (HOR-5261)", () => {
  /** What one gear cast of `id` at D2 level `d2` flies: its projectiles' damage and the poison or blast they carry. */
  function shots(id: 'plagueJavelin' | 'immolationArrow', d2: number) {
    const world = castWorld('paladin', [dummy(120, 0)]);
    for (const e of world.enemies) world.grid.insert(e);
    world.source = gearSource(id);
    world.castD2 = d2;
    expect(SKILLS[id].cast(world, 1)).toBe(true);
    return world.projectiles.map((p) => [p.damage, p.childDamage]);
  }

  test("Gargoyle's Bite's level 11 Plague Javelin poisons D2's at 11, a quarter of the evolution's; the javelin is the same", () => {
    const [[javelin11, poison11]] = shots('plagueJavelin', 11);
    const [[javelin20, poison20]] = shots('plagueJavelin', 20);
    expect(javelin11).toBeCloseTo(javelin20, 9);
    expect(poison11 / poison20).toBeCloseTo(plagueGearShare(11), 9);
    expect(plagueGearShare(11)).toBeCloseTo(0.26, 2);
    expect(SKILLS.plagueJavelin.gearDescribe?.(11)).toBe('Throws 3 javelins trailing poison that release an expanding cloud of 62 poison over 3s.');
  });

  test("Hellrack's level 18 Immolation Arrow blasts D2's at 18; the arrow is the bow's", () => {
    const [[arrow18, blast18]] = shots('immolationArrow', 18);
    const [[arrow20, blast20]] = shots('immolationArrow', 20);
    expect(arrow18).toBeCloseTo(arrow20, 9);
    expect(blast18 / blast20).toBeCloseTo(immolationGearShare(18), 9);
    expect(immolationGearShare(18)).toBeCloseTo(0.84, 2);
    expect(SKILLS.immolationArrow.gearDescribe?.(18)).toBe('Fires 3 arrows that explode for 75 damage and leave a pyre burning for 3s.');
  });

  /** A monster missile flying at 100, and what it flies at once `gear` has played `seconds` on a hero of `cls`. */
  function missileSpeed(cls: ClassName, gear: Record<string, number>, passives: Record<string, number> = {}) {
    const world = castWorld(cls, [dummy(60, 0)]);
    const missile = { dead: false, sprite: { visible: true }, vx: 100, vy: 0, life: 1 };
    world.hostiles.push(missile as never);
    world.player.gearSkills = gear;
    castFor(world, build({}), 0.3, (w) => {
      if (w.time === 0) rollProcs(w, 'struck', w.enemies[0]);
      syncPassives(w.player, passives as never);
      updateGearSkills(w, DT);
    });
    return missile.vx;
  }

  test("Peace's level 5 Slow Missiles slows a Barbarian's monsters' missiles to D2's third of their speed", () => {
    expect(missileSpeed('barbarian', { 'proc:struck:slowMissiles:5': 100 })).toBeCloseTo(100 * (1 - GEAR_SLOW), 6);
    expect(missileSpeed('barbarian', { 'charge:slowMissiles:12': 60 })).toBeCloseTo(33, 6);
  });

  test("the Amazon's own Slow Missiles is as it was: 10% a level", () => {
    expect(missileSpeed('amazon', {}, { slowMissiles: 2 })).toBeCloseTo(80, 6);
  });
});

describe("the Assassin's skills from gear are D2's at the item's level (HOR-5261)", () => {
  /** How long the monster stands stunned by the Mind Blast a Paladin's `proc` casts as she's struck, and its blow. */
  function blasted(proc: string) {
    const target = dummy(120, 0);
    let moved: number | null = null;
    let held = 0;
    let struck = false;
    wear('paladin', { [proc]: 100 }, 4, castWorld('paladin', [target]), (w) => {
      // Struck once the monster stands in the frame's grid, which the blast looks for its pack in.
      if (w.time > 0 && !struck) struck = (rollProcs(w, 'struck', target), true);
      // A stunned monster is put back where it was struck each frame: a nudge that didn't hold is a frame stunned.
      if (moved !== null && target.y !== moved) held += DT;
      target.y += 1;
      moved = target.y;
    });
    return { held, hit: target.hits[0] };
  }

  test("Delirium's level 14 Mind Blast stuns D2's at 14, 0.79 of the evolution's, and hits D2's", () => {
    const at14 = blasted('proc:struck:mindBlast:14');
    const at20 = blasted('proc:struck:mindBlast:20');
    expect(at20.held).toBeCloseTo(2, 1);
    expect(at14.held).toBeCloseTo(2 * mindBlastGearStun(14), 1);
    expect(mindBlastGearStun(14)).toBeCloseTo(115 / 145, 9);
    expect(at14.hit / at20.hit).toBeCloseTo(d2LevelScale('mindBlast', 14), 6);
  });
});

describe("each of the family's item skills already D2's at the item's level, measured (HOR-5261)", () => {
  // A damage evolution an item casts deals its skills.txt columns at the item's level of the evolution's (castAt).
  test.each([
    ['tornado', 18, "Stormlash's"],
    ['volcano', 14, "Earth Shifter's"],
    ['moltenBoulder', 16, "Stone's"],
  ])('%s at level %i (%s) deals D2\'s share of level 20\'s', (id, d2) => {
    expect(leastHit(`charge:${id}:${d2}`) / leastHit(`charge:${id}:20`)).toBeCloseTo(d2LevelScale(id, d2), 4);
  });

  test("Crescent Moon's level 18 Summon Spirit Wolf raises 5 wolves biting D2's at 18", () => {
    const world = wear('paladin', { 'charge:summonSpiritWolf:18': 30 }, 7);
    const wolves = minionsOf(world, 'spiritWolf');
    expect(wolves).toHaveLength(5);
    expect(wolves[0].damage / beastOf('charge:summonSpiritWolf:20', 'spiritWolf').damage).toBeCloseTo(d2LevelScale('summonSpiritWolf', 18), 6);
  });

  test("Oath's level 16 Heart of Wolverine and Heart of the Oak's level 4 Oak Sage give a Paladin D2's at their levels", () => {
    const heart = wear('paladin', { 'charge:heartOfWolverine:16': 20 }).player;
    expect(heart.blowDamage).toBeCloseTo(gearSpiritBoon('heartOfWolverine', 16).damage, 9);
    expect(heart.blowDamage).toBeCloseTo(1.25, 9);
    const oak = wear('paladin', { 'charge:oakSage:4': 25 }).player;
    expect(lentTotal(oak)).toBe(Math.round(own(oak) * 0.45));
  });

  test("Bramble's level 13 Spirit of Barbs sends back D2's 170% of a blow, Wisp Projector's level 7 110%", () => {
    const sentBack = (d2: number) => {
      const striker = dummy(20, 0) as Dummy;
      const world = wear('paladin', { [`charge:spiritOfBarbs:${d2}`]: 11 }, 0.2, castWorld('paladin', [striker]));
      world.player.avoidHit!(world, 100, striker as never);
      return striker.hits[0];
    };
    expect(sentBack(13) / sentBack(7)).toBeCloseTo(1.7 / 1.1, 6);
  });

  // A base skill an item casts is its card's level, the item's share of D2's 20 (gearLevel), or a line's N (HOR-4792),
  // past D2's 20 at its maximum and D2's columns' share (castAt).
  test.each([
    ['firestorm', 'charge:firestorm:12', "Spellsteel's", gearLevel(12, 8), 1],
    ['twister', 'charge:twister:22', "Windhammer's", 8, d2LevelScale('twister', 22)],
    ['eruption', 'charge:eruption:14', "Earth Shifter's", gearLevel(14, 8), 1],
    ['plaguePoppy', 'charge:plaguePoppy:21', "Carrion Wind's", 8, d2LevelScale('plaguePoppy', 21)],
    ['raven', 'charge:raven:8', "Cranebeak's", gearLevel(8, 8), 1],
    ['arcticBlast', 'oskill:arcticBlast:11', "Frostwind's +11", 8, null],
    ['wearwolf', 'oskill:wearwolf:3', "Wolfhowl's +3", 3, null],
    ['wearbear', 'oskill:wearbear:3', "Beast's +3", 3, null],
    ['guidedArrow', 'oskill:guidedArrow:4', "Widowmaker's +4", 4, null],
    ['valkyrie', 'charge:valkyrie:15', "Peace's", gearLevel(15, 8), 1],
    ['cloakOfShadows', 'charge:cloakOfShadows:13', "Nadir's", gearLevel(13, 8), 1],
  ] as const)('%s from %s (%s) casts at level %i', (id, stat, _item, level, scale) => {
    const casts: [number, number][] = [];
    vi.spyOn(SKILLS[id as SkillId], 'cast').mockImplementation((w, l) => (casts.push([l, w.synergy ?? 1]), true));
    const [kind, , n] = stat.split(':');
    wear('paladin', kind === 'oskill' ? { [`oskill:${id}`]: Number(n) } : { [stat]: 30 }, 0.1);
    expect(casts[0][0]).toBe(level);
    if (scale !== null) expect(casts[0][1]).toBeCloseTo(scale, 9);
  });

  test("Wolfhowl's Lycanthropy gives a Barbarian its life only in a wereform, as D2's", () => {
    const wolfhowl = { 'oskill:wearwolf': 3, 'oskill:shapeShifting': 6 };
    const wolf = wear('barbarian', wolfhowl).player;
    expect(lentTotal(wolf) / own(wolf)).toBeCloseTo(0.25 + lycanLife(6 + Math.max(0, wolf.allSkills)), 2);
    const rested = castWorld('barbarian', [dummy(120, 0)]);
    rested.player.restedGear = ['wearwolf'];
    wear('barbarian', wolfhowl, 1, rested);
    expect(rested.player.passiveLevels?.shapeShifting).toBeGreaterThan(0);
    expect(lentTotal(rested.player)).toBe(0);
  });

  test("Treachery's level 15 Fade, Grief's 15 Venom and Insight's +4 Critical Strike are D2's on a Paladin", () => {
    const fade = wear('paladin', { 'proc:struck:fade:15': 100 }, 0.2, undefined, (w) => w.time === 0 && rollProcs(w, 'struck')).player;
    expect(fade.passiveLevels?.fade).toBe(gearLevel(15, 5));
    expect(GEAR_PASSIVES.fade(15)).toBeCloseTo((3000 + 300 * 14) / 25, 9);
    const venom = wear('paladin', { 'proc:hit:venom:15': 100 }, 0.2, undefined, (w) => w.time === 0 && rollProcs(w, 'hit')).player;
    expect(venom.venomPoison?.dose).toBeCloseTo(venomDose(15), 9);
    const insight = wear('paladin', { 'oskill:criticalStrike': 4 }, 0.1).player;
    expect(insight.passiveLevels?.criticalStrike).toBe(4 + Math.max(0, insight.allSkills));
  });
});
