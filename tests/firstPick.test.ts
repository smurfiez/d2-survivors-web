// HOR-420: a run starts as a D2 character starts a game, with no skill point spent and only Attack, the basic attack
// with the class's starting weapon, outside the skill slots; the run's first card is D2's first skill point, one
// tier-1 skill a tree. Attack keeps out of the way once a skill is at work.
import { describe, expect, test } from 'vitest';
import { build, castWorld, dummy, type Dummy } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { ATTACK_REACH, attackHit, attackTime, d2AttackDamage, STARTING_WEAPONS, updateAttack } from '../src/game/attack.ts';
import { baseSkills, kitFor, ROSTER, type Kit } from '../src/game/classes/index.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../src/game/classes/reqLevels.ts';
import { LIFE_PER_HP } from '../src/game/bestiary.ts';
import { physicalPool } from '../src/game/combat.ts';
import { runTimers, updateProjectiles } from '../src/game/effects.ts';
import { AT_WORK, SKILLS, updateSkills, type Learned } from '../src/game/skills.ts';
import type { SkillState, World } from '../src/game/types.ts';
import { applyChoice, describeChoice, firstCardSkills, firstChoices, newBuild, offerStatus, passiveTree, PASSIVES, requiredLevel, rollChoices, type Choice } from '../src/game/upgrades.ts';

const kit = (cls: string) => kitFor(cls as Kit['id'])!;
const KITS = ROSTER.map((c) => kitFor(c.id)!);

/** Which cards the first card can be, tree by tree, over many rolls: the ids each tree's card was. */
function firstCards(k: Kit, rolls = 200) {
  const seen: Set<string>[] = [new Set(), new Set(), new Set()];
  for (let i = 0; i < rolls; i++) {
    for (const c of firstChoices(newBuild(k))) {
      if (c.type !== 'skill' && c.type !== 'passive') throw new Error(`a ${c.type} card`);
      const tree = c.type === 'skill' ? SKILLS[c.id].tree : passiveTree(k.id, c.id)!;
      seen[tree - 1].add(c.id);
    }
  }
  return seen.map((ids) => [...ids].sort());
}

describe('the start (HOR-420)', () => {
  test('a run starts with no skill and every slot free, on every difficulty', () => {
    for (const k of KITS) {
      for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
        const b = newBuild(k, difficulty);
        expect(b.skills).toEqual([]);
        expect(offerStatus(b, []).skills).toEqual([]);
      }
    }
  });

  test('the first card: one tier-1 card a tree, in the skill panel order, "New skill 1/6"', () => {
    seedRandom(420);
    for (const k of KITS) {
      const b = newBuild(k);
      const cards = rollChoices(b, 3, 'first');
      expect(cards.length, k.id).toBe(3);
      const trees = cards.map((c) => (c.type === 'skill' ? SKILLS[c.id].tree : c.type === 'passive' ? passiveTree(k.id, c.id) : null));
      expect(trees, k.id).toEqual([1, 2, 3]);
      for (const c of cards) {
        expect(c.type === 'skill' || c.type === 'passive').toBe(true);
        if (c.type === 'skill' || c.type === 'passive') expect(requiredLevel(b, c.id), `${k.id} ${c.id}`).toBe(1);
        if (c.type === 'skill' && REQ_LEVELS[c.id] !== 1) expect(FIRST_CARD_EXCEPTIONS[k.id]).toBe(c.id);
        const view = describeChoice(c, b);
        expect(view.subtitle).toBe(c.type === 'skill' ? 'New skill 1/6' : 'New passive 1/6');
      }
    }
    // Hell's slots.
    const [card] = rollChoices(newBuild(kit('sorceress'), 'hell'), 3, 'first');
    expect(describeChoice(card, newBuild(kit('sorceress'), 'hell')).subtitle).toBe('New skill 1/10');
  });

  test("each class's first cards: its tier-1 skills that deal damage, else what its tree has at tier 1", () => {
    seedRandom(7);
    expect(firstCards(kit('sorceress'))).toEqual([['fireBolt'], ['chargedBolt'], ['iceBolt']]);
    expect(firstCards(kit('amazon'))).toEqual([['fireArrow', 'magicArrow'], ['criticalStrike', 'innerSight'], ['jab']]);
    expect(firstCards(kit('assassin'))).toEqual([['fireTrauma'], ['psychicHammer'], ['dragonTalon', 'tigerStrike']]);
    expect(firstCards(kit('necromancer'))).toEqual([['amplifyDamage'], ['teeth'], ['raiseSkeleton']]);
    // The one exception (FIRST_CARD_EXCEPTIONS): their old starting skills are their tree-1 card.
    // His Masteries tree's: the mastery of the Hand Axe he starts with (HOR-1102), not Sword or Mace Mastery.
    expect(firstCards(kit('barbarian'))).toEqual([['doubleSwing'], ['axeMastery'], ['howl']]);
    expect(firstCards(kit('paladin'))).toEqual([['blessedHammer'], ['might'], ['prayer', 'resistFire']]);
    expect(firstCards(kit('druid'))).toEqual([['plaguePoppy', 'raven'], ['wearwolf'], ['firestorm']]);
    // Frozen Armor is tier 1 too, but deals no damage: Ice Bolt is the Cold tree's card.
    expect(REQ_LEVELS.frozenArmor).toBe(1);
  });

  test("in Hell a tree's card is one its fire-immune opening isn't immune to, where the tree has one", () => {
    seedRandom(9);
    for (let i = 0; i < 50; i++) {
      const [arrow] = firstChoices(newBuild(kit('amazon'), 'hell'), 'hell');
      expect(arrow).toMatchObject({ type: 'skill', id: 'magicArrow' });
    }
    // Fire Bolt is the Fire tree's only one: still offered (a second pick follows it, hellOpening.test.ts).
    expect(firstChoices(newBuild(kit('sorceress'), 'hell'), 'hell').map((c) => (c as { id: string }).id)).toEqual(['fireBolt', 'chargedBolt', 'iceBolt']);
    expect(rollChoices(newBuild(kit('amazon'), 'hell'), 3, 'first', 'hell')[0]).toMatchObject({ id: 'magicArrow' });
  });

  test("the skills a first card can offer, whose art loads with the run's opening", () => {
    const ids = (cls: string, difficulty?: 'hell') => firstCardSkills(kit(cls), difficulty).sort();
    expect(ids('sorceress')).toEqual(['chargedBolt', 'fireBolt', 'iceBolt']);
    expect(ids('paladin')).toEqual(['blessedHammer']);
    expect(ids('barbarian')).toEqual(['doubleSwing', 'howl']);
    expect(ids('amazon')).toEqual(['fireArrow', 'jab', 'magicArrow']);
    expect(ids('amazon', 'hell')).toEqual(['jab', 'magicArrow']);
  });

  test('the first pick takes slot 1; the next level-up is an ordinary one', () => {
    seedRandom(1);
    const b = newBuild(kit('sorceress'));
    const iceBolt = rollChoices(b, 3, 'first').find((c) => c.type === 'skill' && c.id === 'iceBolt')!;
    applyChoice(b, castWorld('sorceress', []), iceBolt);
    expect(b.skills.map((s) => [s.id, s.level])).toEqual([['iceBolt', 1]]);
    // Its tree is taken: a first card now has the other two.
    expect(firstChoices(b).map((c) => (c as { id: string }).id)).toEqual(['fireBolt', 'chargedBolt']);
    b.level = 2;
    const next = rollChoices(b, 1000);
    expect(next.some((c) => c.type === 'skill' && c.id === 'iceBolt' && c.level === 2)).toBe(true);
    expect(describeChoice(next.find((c) => c.type === 'skill' && c.level === 1)!, b).subtitle).toBe('New skill 2/6');
  });

  test('a banished card is not offered again; with all of a tree banished it has no card, with all of them the plain pool', () => {
    const b = newBuild(kit('sorceress'));
    b.banished.add('skill:fireBolt');
    // The Fire tree's tier 1 is Warmth then, a passive.
    expect(firstChoices(b).map((c) => (c as { id: string }).id)).toEqual(['warmth', 'chargedBolt', 'iceBolt']);
    // Frozen Armor (no damage) stands in once Ice Bolt is banished.
    b.banished.add('skill:iceBolt');
    expect(firstChoices(b).map((c) => (c as { id: string }).id)).toEqual(['warmth', 'chargedBolt', 'frozenArmor']);
    for (const key of ['passive:warmth', 'skill:chargedBolt', 'skill:frozenArmor']) b.banished.add(key);
    expect(firstChoices(b)).toEqual([]);
    const plain = rollChoices(b, 3, 'first');
    expect(plain.length).toBeGreaterThan(0);
    for (const c of plain) expect(c.type === 'skill' || c.type === 'passive').toBe(true);
  });

  test("the Paladin's Sacrifice is D2's +180% (+15% a point) on his Short Sword, by D2's recipe (HOR-6337)", () => {
    const world = castWorld('paladin', []);
    const blow = attackHit(world);
    expect(blow).toBeCloseTo(4.5 * 1.25 * LIFE_PER_HP, 9);
    // Level 1 is D2's third point (gearHooks.ts d2Level): +210%; level 8 its 20th: +465%, in his one percentage sum on
    // the sword's 4.5 (weaponRecipe.ts weaponHit). Never weaker than Attack.
    const pool = physicalPool(world.player);
    expect(SKILLS.sacrifice.damage!(world, 1).min).toBeCloseTo(4.5 * (pool + 2.1) * LIFE_PER_HP, 9);
    expect(SKILLS.sacrifice.damage!(world, 8).min).toBeCloseTo(4.5 * (pool + 4.65) * LIFE_PER_HP, 9);
    expect(SKILLS.sacrifice.damage!(world, 1).min).toBeGreaterThan(blow);
  });

  test('a tree whose first tier is passives offers one as a passive card, with the evolution it catalyses', () => {
    seedRandom(3);
    const cards = firstChoices(newBuild(kit('paladin')));
    const might = cards.find((c) => c.type === 'passive' && c.id === 'might') as Extract<Choice, { type: 'passive' }>;
    expect(might).toBeDefined();
    expect(might.level).toBe(1);
    expect(PASSIVES.might.tree).toBe(2);
    // Might evolves Zeal (into Passion) as a level-up's card says.
    expect(might.evolves).toBeDefined();
    expect(SKILLS[might.evolves!].evolution?.passive).toBe('might');
  });

  test('the base skills offered at level 1 later are the same tier', () => {
    for (const k of KITS) {
      const b = newBuild(k);
      const offered = rollChoices(b, 1000).filter((c) => c.type === 'skill');
      expect(offered.map((c) => (c as { id: string }).id).sort()).toEqual(baseSkills(k).filter((id) => requiredLevel(b, id) === 1).sort());
    }
  });
});

describe("D2's Attack (HOR-420)", () => {
  test("D2's numbers: the starting weapon's damage with D2's Strength and Dexterity bonus", () => {
    // Short Staff 1-5 two-handed, StrBonus 100, the Sorceress's 10 Strength.
    expect(d2AttackDamage('sorceress')).toBeCloseTo(3 * 1.1, 9);
    // Short Bow 1-4, DexBonus 100, her 25 Dexterity: her Magic Arrow's shot (amazon.ts SHORT_BOW_SHOT).
    expect(d2AttackDamage('amazon')).toBeCloseTo(2.5 * 1.25, 9);
    // Katar 4-7, StrBonus and DexBonus 75, her 20 and 20.
    expect(d2AttackDamage('assassin')).toBeCloseTo(5.5 * 1.3, 9);
    // Hand Axe 3-6 with the Barbarian's 30; Short Sword 2-7 with the Paladin's 25; Club 1-6 with the Druid's 15;
    // Wand 2-4 with the Necromancer's 15.
    expect(d2AttackDamage('barbarian')).toBeCloseTo(4.5 * 1.3, 9);
    expect(d2AttackDamage('paladin')).toBeCloseTo(4.5 * 1.25, 9);
    expect(d2AttackDamage('druid')).toBeCloseTo(3.5 * 1.15, 9);
    expect(d2AttackDamage('necromancer')).toBeCloseTo(3 * 1.15, 9);
    // In this game's life: LIFE_PER_HP times, raised as a weapon skill is.
    const world = castWorld('sorceress', []);
    expect(attackHit(world)).toBeCloseTo(3.3 * LIFE_PER_HP, 9);
    world.player.weaponDamage = 1.5;
    expect(attackHit(world)).toBeCloseTo(3.3 * LIFE_PER_HP * 1.5, 9);
  });

  test("D2's pace: the attack's frames at D2's rate and the weapon's speed", () => {
    // 18 frames at 25 a second, the Short Staff's -10 10% quicker.
    expect(attackTime('sorceress')).toBeCloseTo(18 / 25 / 1.1, 9);
    expect(attackTime('amazon')).toBeCloseTo(14 / 25 / 0.95, 9);
    expect(attackTime('assassin')).toBeCloseTo(11 / 20.3125 / 1.1, 9);
    for (const c of ROSTER) expect(attackTime(c.id)).toBeGreaterThan(0.4);
    for (const c of ROSTER) expect(attackTime(c.id)).toBeLessThan(0.8);
    expect(Object.keys(STARTING_WEAPONS).sort()).toEqual(ROSTER.map((c) => c.id).sort());
  });

  test('with no skill she swings at what is in reach, once a blow; never at what is out of it', () => {
    const near = dummy(ATTACK_REACH + 12 + 14 - 4, 0);
    const far = dummy(150, 0);
    const world = castWorld('barbarian', [near, far]);
    run(world, build({}), 2);
    const blows = Math.floor(2 / attackTime('barbarian'));
    expect(near.hits.length).toBeGreaterThanOrEqual(blows - 1);
    expect(near.hits.length).toBeLessThanOrEqual(blows + 1);
    // His Strength is in his masteries from his update's first frame (barbarian.ts keepStrength), after the first blow.
    for (const hit of near.hits.slice(1)) expect(hit).toBeCloseTo(attackHit(world), 6);
    expect(far.hits).toEqual([]);
  });

  test("the Amazon shoots her bow's arrow at the nearest monster in range", () => {
    const target = dummy(200, 0);
    const world = castWorld('amazon', [target]);
    run(world, build({}), 1.5);
    expect(target.hits.length).toBeGreaterThanOrEqual(2);
    expect(target.hits[0]).toBeCloseTo(attackHit(world), 6);
  });

  test("it doesn't swing at what is immune to physical damage", () => {
    const immune = immuneTo('physical');
    const world = castWorld('paladin', [immune]);
    run(world, build({}), 2);
    expect(immune.hits).toEqual([]);
  });

  test('a skill at work keeps it out of the way; with nothing for the skill to cast at, or the skill rested, it swings', () => {
    // Fire Bolt has the monster in its range: no blow, every hit is a bolt's.
    const near = dummy(30, 0);
    const world = castWorld('sorceress', [near]);
    const learned = build({ fireBolt: 1 });
    run(world, learned, 3);
    expect(near.hits.length).toBeGreaterThan(0);
    expect(near.hits.every((hit) => Math.abs(hit - attackHit(world)) > 1e-6)).toBe(true);
    // Rested, it isn't at work: she swings.
    const rested = dummy(30, 0);
    const world2 = castWorld('sorceress', [rested]);
    run(world2, { ...learned, skills: learned.skills.map((s) => ({ ...s, rested: true })) }, 2);
    expect(rested.hits.length).toBeGreaterThan(0);
    for (const hit of rested.hits) expect(hit).toBeCloseTo(attackHit(world2), 6);
    // What her Fire Bolt can't hurt (Hell's fire-immune Fallen): Fire Bolt finds nothing, and she swings at it.
    const fireproof = immuneTo('fire');
    const world3 = castWorld('sorceress', [fireproof]);
    run(world3, build({ fireBolt: 1 }), 2);
    expect(fireproof.hits.length).toBeGreaterThan(0);
    for (const hit of fireproof.hits) expect(hit).toBeCloseTo(attackHit(world3), 6);
  });

  test("HOR-2161: a skill with a long recharge holds it only AT_WORK after each cast: Leap and Taunt's Barbarian swings", () => {
    const near = dummy(30, 0);
    const world = castWorld('barbarian', [near]);
    const learned = build({ leap: 1, taunt: 1 });
    run(world, learned, 6);
    const blows = near.hits.filter((hit) => Math.abs(hit - attackHit(world)) < 1e-6);
    expect(blows.length).toBeGreaterThan(0);
    // Leap still leaps: one landing at least, not all blows.
    expect(near.hits.length).toBeGreaterThan(blows.length);
    // A skill that comes back within AT_WORK (Fire Bolt, 1.1 s) still holds it all the time it fights (the test above).
    expect(SKILLS.fireBolt.cooldown(1)).toBeLessThan(AT_WORK);
  });

  test('a skill that deals no damage of its own (a curse) leaves it swinging', () => {
    const near = dummy(30, 0);
    const world = castWorld('necromancer', [near]);
    run(world, build({ amplifyDamage: 1 }), 2);
    expect(near.hits.length).toBeGreaterThan(0);
  });
});

/** A monster in reach immune to `element` (its hits still logged). */
function immuneTo(element: string): Dummy {
  const e = dummy(30, 0);
  e.type = { ...e.type, immune: [element] } as Dummy['type'];
  return e;
}

/** The world's frames for `seconds`: the build's skills cast, then Attack, as Game.update runs them. */
function run(world: World, learned: Learned, seconds: number) {
  const skills: SkillState[] = learned.skills.map((s) => ({ cooldown: 0, ...s }));
  const update = kitFor(world.player.cls)?.update;
  const DT = 1 / 60;
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateAttack(world, skills, DT);
    updateProjectiles(world, DT);
    update?.(world, DT);
    world.time += DT;
    runTimers(world);
  }
}
