import { describe, expect, test } from 'vitest';
import { classOfSkill, D2_POINT_CLASSES, hardLevel, partSynergies, SKILLS, synergiesOf, synergyBonus, type Learned } from '../src/game/skills.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import type { SkillId } from '../src/game/classes/index.ts';
import { SYNERGY_SCALE } from '../src/game/classes/kit.ts';
import { CLASS_PASSIVES } from '../src/game/classes/index.ts';
import { synergyLine, synergyLines } from '../src/game/upgrades.ts';

/** What a build has learned: these skills at these levels, and these passives. */
const learned = (skills: Partial<Record<SkillId, number>>, passives: Learned['passives'] = {}): Learned => ({
  skills: (Object.entries(skills) as [SkillId, number][]).map(([id, level]) => ({ id, level })),
  passives,
});

/** Whether `other` is one of `id`'s evolutions, along its chain. */
function evolvesTo(id: SkillId, other: string) {
  for (let step = SKILLS[id].evolution?.into; step; step = SKILLS[step].evolution?.into) if (step === other) return true;
  return false;
}

describe('synergiesOf', () => {
  test("each of a skill's own is D2's percentage times SYNERGY_SCALE, rounded, at least 1", () => {
    for (const id of Object.keys(SKILLS) as SkillId[]) {
      const list = synergiesOf(id);
      for (const { from, perLevel } of SKILLS[id].synergies ?? []) {
        // A class's passive counts its 5 levels as D2's 20 points (HOR-1155), 4 a level; the Sorceress's, the
        // Necromancer's, the Druid's, the Assassin's and the Paladin's skills count every skill source as D2's points,
        // 20 over its levels, their own evolutions too (HOR-5249, HOR-5324; HOR-4136 counted evolutions alone, HOR-4340
        // their own a level).
        const caster = D2_POINT_CLASSES.includes(classOfSkill(id) ?? '');
        const ownEvolution = evolvesTo(id, from);
        if (from === id || (ownEvolution && !caster) || (!caster && SKILLS[id].d2Synergies && !ownEvolution)) continue;
        const points = Object.hasOwn(CLASS_PASSIVES, from) ? 4 : caster && SKILLS[from as SkillId] ? 20 / SKILLS[from as SkillId].maxLevel : 1;
        expect(list.find((s) => s.from === from)?.perLevel, `${id} from ${from}`).toBe(Math.max(1, Math.round(perLevel * SYNERGY_SCALE * points)));
      }
    }
  });

  test("a caster's skill learned again beside its own evolutions counts them as D2's points (HOR-5249); the other classes' leave them out", () => {
    // D2's Fire Bolt gains from Fire Ball and Meteor, what it evolves into here: 16% a point at half, 20 points each
    // (a level each from HOR-4340 to HOR-5249).
    expect(SKILLS.fireBolt.synergies?.map((s) => s.from)).toEqual(['fireBall', 'meteor']);
    expect(synergiesOf('fireBolt')).toEqual([
      { from: 'fireBall', perLevel: 160 },
      { from: 'meteor', perLevel: 160 },
    ]);
    expect(synergiesOf('iceBolt').map((s) => s.from)).toEqual(['frostNova', 'iceBlast', 'glacialSpike', 'blizzard', 'frozenOrb']);
    // The report's Necromancer: Poison Dagger 8 beside Poison Explosion and Poison Nova gained nothing from either, and
    // Poison Explosion nothing from Poison Nova. D2's +20% and +15% a point, at half, at D2's points (HOR-5249: 20 for
    // an evolution, 2.5 a level of the dagger's 8).
    const necro = learned({ poisonDagger: 8, poisonExplosion: 1, poisonNova: 1 });
    expect(synergyBonus('poisonDagger', necro)).toBeCloseTo(2 + 2, 10);
    expect(synergyBonus('poisonExplosion', necro)).toBeCloseTo(1.52 + 1.5, 10);
    expect(synergyBonus('poisonNova', necro)).toBeCloseTo(1.04 + 1, 10);
    // Before it evolves it holds none of them, and they add nothing.
    expect(synergyBonus('poisonDagger', learned({ poisonDagger: 8 }))).toBe(0);
    for (const id of Object.keys(SKILLS) as SkillId[]) {
      if (D2_POINT_CLASSES.includes(classOfSkill(id) ?? '')) continue;
      expect(synergiesOf(id).filter((s) => evolvesTo(id, s.from)), id).toEqual([]);
    }
  });

  test("an evolution keeps its base's, at its own rate", () => {
    // Frozen Orb's own 2% from Ice Bolt at D2's points (HOR-4195: 2.5 a level, half of D2's 2% a point), and Ice Bolt's
    // sources at its own 2%.
    expect(synergiesOf('frozenOrb')).toEqual([
      { from: 'iceBolt', perLevel: 3 },
      { from: 'frostNova', perLevel: 1 },
      { from: 'iceBlast', perLevel: 1 },
      { from: 'glacialSpike', perLevel: 1 },
      { from: 'blizzard', perLevel: 1 },
    ]);
  });
});

describe("Meteor's and Blizzard's count D2's points (HOR-392)", () => {
  test("only the tops of the trees do: fire's, cold's and lightning's (with Lightning, HOR-1228), the Druid's wind and fire (HOR-1227), the Assassin's trap evolutions (HOR-1155), Phoenix Strike (HOR-1173), Fist of the Heavens (HOR-2038), Frost Nova, whose sources are both evolutions (HOR-2962), and Frozen Orb, Bone Spear and Bone Spirit (HOR-4195)", () => {
    const d2 = (Object.keys(SKILLS) as SkillId[]).filter((id) => SKILLS[id].d2Synergies);
    expect(d2.sort()).toEqual(['armageddon', 'blizzard', 'boneSpear', 'boneSpirit', 'chainLightning', 'deathSentry', 'fistOfTheHeavens', 'frostNova', 'frozenOrb', 'hurricane', 'infernoSentry', 'lightning', 'lightningSentry', 'meteor', 'royalStrike', 'wakeOfFireSentry']);
  });

  test("Phoenix Strike counts its siblings as D2's points: a maxed Fists of Fire's 20 and Claws of Thunder's and Blades of Ice's 20 each (HOR-1173), each on its own missile (HOR-5256)", () => {
    expect(synergiesOf('royalStrike')).toEqual([
      { from: 'fistsOfFire', perLevel: 13, part: 'fire' },
      { from: 'clawsOfThunder', perLevel: 130, part: 'lightning' },
      { from: 'bladesOfIce', perLevel: 100, part: 'cold' },
    ]);
    // D2's missiles.txt: the meteor takes Fists of Fire's, the chain lightning Claws of Thunder's, the chaos ice Blades
    // of Ice's; the claw blow none.
    const all = learned({ royalStrike: 1, clawsOfThunder: 1, bladesOfIce: 1 });
    expect(synergyBonus('royalStrike', all)).toBe(0);
    expect(partSynergies('royalStrike', all)).toEqual({ fire: 1.04, lightning: 1.3, cold: 1 });
  });

  test("D2's 5% a point is 6% a level of an 8-level skill (2.5 points) and 50% of an evolution's one (20)", () => {
    expect(synergiesOf('meteor')).toEqual([
      { from: 'fireBolt', perLevel: 6 },
      { from: 'fireBall', perLevel: 50 },
    ]);
    // Frozen Orb comes from Glacial Spike's own list, at Blizzard's 5% a level as before.
    expect(synergiesOf('blizzard')).toEqual([
      { from: 'iceBolt', perLevel: 6 },
      { from: 'iceBlast', perLevel: 6 },
      { from: 'glacialSpike', perLevel: 50 },
      { from: 'frozenOrb', perLevel: 3 },
    ]);
  });

  test.each([1, 4, 8])('per level of Fire Bolt and Ice Bolt held at %i', (level) => {
    // Held beside the nuke: Fire Ball evolved away into Meteor counts at its one level, as does Glacial Spike.
    expect(synergyBonus('meteor', learned({ meteor: 1 }))).toBeCloseTo(0.98, 10);
    expect(synergyBonus('blizzard', learned({ blizzard: 1, iceBolt: level }))).toBeCloseTo((6 * 8 + 50 + 6 * level) / 100, 10);
    expect(synergyBonus('blizzard', learned({ blizzard: 1, iceBolt: level }))).toBeCloseTo(synergyBonus('blizzard', learned({ blizzard: 1 })) + (6 * level) / 100, 10);
  });

  test("half of D2's at full investment: D2's +200% for Meteor and +300% for Blizzard (20 points of each source)", () => {
    expect(synergyBonus('meteor', learned({ meteor: 1 }))).toBeCloseTo((2 * 20 * 5 * SYNERGY_SCALE) / 100, 1);
    expect(synergyBonus('blizzard', learned({ blizzard: 1, iceBolt: 8 }))).toBeCloseTo((3 * 20 * 5 * SYNERGY_SCALE) / 100, 1);
    // A Frozen Orb (Ice Bolt evolved) adds its 3%, and Ice Bolt counts at its max.
    expect(synergyBonus('blizzard', learned({ blizzard: 1, frozenOrb: 1 }))).toBeCloseTo(1.49, 10);
  });

  test("a caster's other sources count D2's points too: Fire Ball's 144% from a maxed Fire Bolt (HOR-5249)", () => {
    // Fire Bolt's 8 levels are D2's 20 points, 2.5 a level, and Meteor, its own evolution, 20 (a level each before).
    expect(synergiesOf('fireBall')).toEqual([
      { from: 'fireBolt', perLevel: 18 },
      { from: 'meteor', perLevel: 140 },
    ]);
    // A tree's top with d2Synergies counts its own evolution as 20 points too: Bone Spear's Bone Spirit, the sentries'.
    expect(synergiesOf('boneSpear').find((s) => s.from === 'boneSpirit')?.perLevel).toBe(70);
    expect(synergiesOf('lightningSentry').find((s) => s.from === 'deathSentry')?.perLevel).toBe(120);
    expect(synergiesOf('glacialSpike').slice(0, 2)).toEqual([
      { from: 'iceBolt', perLevel: 6 },
      { from: 'iceBlast', perLevel: 6 },
    ]);
  });

  test('cards and the skill tree say it', () => {
    expect(synergyLine('meteor')[0]).toBe('+6% damage per level of Fire Bolt, +50% of Fire Ball');
    expect(synergyLines('blizzard').map((l) => l[0])).toEqual([
      'Ice Bolt: +6% Cold Damage per Level',
      'Ice Blast: +6% Cold Damage per Level',
      'Glacial Spike: +50% Cold Damage per Level',
      'Frozen Orb: +3% Cold Damage per Level',
    ]);
  });
});

describe('synergyBonus', () => {
  test("Fire Ball gains 144% from a maxed Fire Bolt, D2's 14% a point at half for its 20 points (HOR-5249)", () => {
    expect(synergyBonus('fireBall', learned({ fireBall: 1 }))).toBeCloseTo(1.44, 10);
  });

  test('Ice Bolt gains up to 604% with Frost Nova, Ice Blast and Blizzard', () => {
    // Ice Blast evolved through Glacial Spike into Blizzard: both count as maxed, Frost Nova and Ice Blast at 19% a
    // level (D2's 15% a point at half, 2.5 points a level: HOR-5249, 8% before), Glacial Spike and Blizzard at their one
    // level as D2's 20 points, 150% each (HOR-4136).
    expect(synergyBonus('iceBolt', learned({ iceBolt: 8, frostNova: 8, blizzard: 1 }))).toBeCloseTo(6.04, 10);
  });

  test("an evolution among a caster's sources is D2's 20 points (HOR-4136); the Amazon's and the Barbarian's stay a level", () => {
    // Phoenix Strike gives Claws of Thunder and Blades of Ice D2's 8% a point at half, 20 points: 80% (it was 4%).
    expect(synergyBonus('clawsOfThunder', learned({ clawsOfThunder: 1, royalStrike: 1 }))).toBeCloseTo(0.8, 10);
    expect(synergyBonus('bladesOfIce', learned({ bladesOfIce: 1, royalStrike: 1 }))).toBeCloseTo(0.8, 10);
    // Maul gives Shock Wave D2's 5% a point at half, 20 points: 50% (it was 3%).
    expect(synergiesOf('shockWave')).toEqual([{ from: 'maul', perLevel: 50 }]);
    expect(synergiesOf('berserk').find((s) => s.from === 'battleOrders')?.perLevel).toBe(5);
    expect(synergiesOf('chargedStrike').find((s) => s.from === 'lightningFury')?.perLevel).toBe(5);
  });

  test("each source counts its hard levels: what's learned, a passive's level, a skill evolved away at its max", () => {
    const build = learned({ teeth: 3, boneSpirit: 1 }, { boneWall: 4 });
    expect(hardLevel(learned({ teeth: 3 }), 'teeth')).toBe(3);
    // Teeth evolved (into Bone Spear, then Bone Spirit) and learned again (HOR-1073): its evolved levels still count.
    expect(hardLevel(build, 'teeth')).toBe(SKILLS.teeth.maxLevel);
    expect(hardLevel(build, 'boneWall')).toBe(4);
    expect(hardLevel(build, 'boneSpear')).toBe(SKILLS.boneSpear.maxLevel);
    expect(hardLevel(build, 'bonePrison')).toBe(0);
    expect(hardLevel(learned({ teeth: 3 }), 'boneSpear')).toBe(0);
  });

  test('sources add up, passives among them', () => {
    // Lightning: 10% a level of Charged Bolt, Chain Lightning and Nova, D2's 8% a point at half (SYNERGY_SCALE) and 2.5
    // points a level (HOR-1228). Blaze: 8% a level of Warmth, D2's 2% a point at its 4 points a level (HOR-1155).
    expect(synergyBonus('lightning', learned({ lightning: 1, chargedBolt: 5, nova: 3 }))).toBeCloseTo(0.8, 10);
    expect(synergyBonus('blaze', learned({ blaze: 2 }, { warmth: 5 }))).toBeCloseTo(0.4, 10);
    expect(synergyBonus('blaze', learned({ blaze: 2 }))).toBe(0);
  });
});

describe('synergy wordings', () => {
  test('a card words them from the fullest to the shortest', () => {
    expect(synergyLine('fireBall')).toEqual(['+18% damage per level of Fire Bolt, +140% of Meteor', '+18% damage per level of Fire Bolt', '+18% per level of Fire Bolt']);
    expect(synergyLine('iceBolt')).toEqual([
      '+19% damage per level of Frost Nova, +19% of Ice Blast, +150% of Glacial Spike, +150% of Blizzard, +150% of Frozen Orb',
      '+19% damage per level of Frost Nova and Ice Blast',
      '+19% per level of Frost Nova and Ice Blast',
      '+19% per level of Frost Nova and 1 more',
      '+19% per level of 2 skills',
    ]);
    expect(synergyLine('poisonDagger')[0]).toBe('+200% damage per level of Poison Explosion and Poison Nova');
  });

  test('sources at other rates are named in the fullest wording only', () => {
    expect(synergyLine('immolationArrow')).toEqual([
      '+5% damage per level of Exploding Arrow, +3% of Fire Arrow',
      '+5% damage per level of Exploding Arrow',
      '+5% per level of Exploding Arrow',
    ]);
  });

  test('passives among the sources are counted as such before the shortest wording', () => {
    // Since HOR-1155 a passive's level is 4 of D2's points, so Teeth's Bone Wall and Bone Prison no longer share a rate:
    // Zakarum's Hand's two passives (Blessed Hammer's Blessed Aim and Vigor) do.
    expect(synergyLine('hammerOfZakarum').slice(-2)).toEqual(['+28% per level of 2 skills and passives', '+28% per level of 2 skills']);
  });

  test("the skill tree's lines name the element's damage, D2's way", () => {
    expect(synergyLines('fireBall')[0]).toEqual(['Fire Bolt: +18% Fire Damage per Level', 'Fire Bolt: +18% Damage per Level', 'Fire Bolt: +18% per Level']);
    // Physical damage is plain Damage, worded once.
    expect(synergyLines('concentrate')[0]).toEqual(['Bash: +3% Damage per Level', 'Bash: +3% per Level']);
  });
});

// D2 gives some synergies one part of a skill (HOR-1041): Vengeance's calc1-3, Fist of the Heavens' sky bolt and its holy bolts.
describe('synergies of one part (Synergy.part)', () => {
  test("Vengeance's resist auras each raise their own element's part; Salvation all three", () => {
    const build = learned({ vengeance: 1 }, { resistFire: 5, salvation: 5 });
    const parts = partSynergies('vengeance', build)!;
    expect(parts.fire).toBeGreaterThan(0);
    expect(parts.cold).toBe(0);
    expect(parts.lightning).toBe(0);
    // Salvation's is the all-of-it share; with a part, its own on top.
    expect(synergyBonus('vengeance', build)).toBeGreaterThan(0);
    expect(synergyBonus('vengeance', build, 'fire')).toBeCloseTo(synergyBonus('vengeance', build) + parts.fire!, 10);
    expect(synergyBonus('vengeance', build, 'cold')).toBeCloseTo(synergyBonus('vengeance', build), 10);
  });

  test("a skill whose synergies raise all of it has no parts", () => {
    expect(partSynergies('fireBall', learned({ fireBall: 1, fireBolt: 8 }))).toBeNull();
  });

  test("Fist of the Heavens keeps Holy Bolt's (and its base's) for its holy bolts, Holy Shock's for its sky bolt", () => {
    const parts = synergiesOf('fistOfTheHeavens').map((s) => [s.from, s.part]);
    expect(parts).toContainEqual(['holyBolt', 'magic']);
    expect(parts).toContainEqual(['holyShock', 'lightning']);
    expect(parts).toContainEqual(['blessedHammer', 'magic']);
  });

  test("the skill tree names each part's element, as D2's Vengeance lists Resist Cold's as cold", () => {
    const lines = synergyLines('vengeance').map((wordings) => wordings[0]);
    expect(lines[0]).toMatch(/^Resist Fire: \+\d+% Fire Damage per Level$/);
    expect(lines[1]).toMatch(/^Resist Cold: \+\d+% Cold Damage per Level$/);
    expect(lines[2]).toMatch(/^Resist Lightning: \+\d+% Lightning Damage per Level$/);
    // HOR-3918: Salvation's raises all three, and read Fire alone.
    expect(lines[3]).toMatch(/^Salvation: \+\d+% Fire, Cold and Lightning Damage per Level$/);
    expect(synergyLines('rusthandle').map((wordings) => wordings[0])).toEqual(lines);
  });

  test("Salvation's line on Vengeance reads in Korean", () => {
    const korean = new Translator([ko as Record<string, string>]);
    const [line] = synergyLines('vengeance')[3];
    expect(korean.translate(line)).toMatch(/구원: \+\d+% 화염, 냉기, 번개 피해$/);
  });

  test("the hover's 'Now' line of a part reads in Korean", () => {
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate('Now +25% Fire Damage')).toBe('현재 화염 피해 +25%');
    expect(korean.translate('Now +25% damage')).toBe('현재 피해 +25%');
  });
});
