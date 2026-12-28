// Gear's +skills reach passives and auras (HOR-386), as D2's reach every skill: a passive's level is what was learned
// plus +all skills, its tree's and its own ("+3 to Iron Skin"), past its maximum. It goes up and down with the gear,
// whatever the order, and syncing again changes nothing: a passive's effect is a function of its level.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { kitFor, type PassiveId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { treeStat, type SkillPage } from '../src/game/classes/trees.ts';
import { heroStats, withGear } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type Item, type Mod } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import { replayHero } from '../src/game/resume.ts';
import { passiveDamage } from '../src/game/skillDamage.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { Player } from '../src/game/types.ts';
import { CLASS_ATTRIBUTES, describeChoice, newBuild, PASSIVES, passiveBonus, passiveTree, syncPassives } from '../src/game/upgrades.ts';

const ring = (mods: Mod[]): Item => ({ id: 'ring', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test Ring', level: 1, mods });
const totals = (mods: Mod[]) => gearTotals({ ring1: ring(mods) });
const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
/** Increased Stamina's life a second at `l`, a share of his maximum life (HOR-5223): dm 0 → 2% at the D2 level, 4 a card level. */
const stamina = (l: number) => Math.floor((2 * Math.floor((110 * 4 * l) / (4 * l + 6))) / 100) / 100;

/** One passive of each class, and what it changes on the hero, to read at each level. */
const CASES: [ClassName, PassiveId, (p: Player) => number][] = [
  ['amazon', 'criticalStrike', (p) => strikeStats(p).crit],
  ['sorceress', 'fireMastery', (p) => p.pierce?.fire ?? 0],
  ['barbarian', 'ironSkin', (p) => p.damageReduced ?? 0],
  ['barbarian', 'increasedStamina', (p) => p.regen],
  ['paladin', 'might', (p) => p.mastery.physical],
  ['paladin', 'defiance', (p) => p.damageReduced ?? 0],
  ['necromancer', 'boneArmor', (p) => p.damageReduced ?? 0],
  ['druid', 'fireClaws', (p) => p.mastery.fire],
  ['assassin', 'clawMastery', (p) => strikeStats(p).crit],
];

/** What `read` gives on a fresh hero with `id` learned to `level`, no gear. */
function at(cls: ClassName, id: PassiveId, level: number, read: (p: Player) => number) {
  const p = hero(cls);
  syncPassives(p, { [id]: level });
  return read(p);
}

describe("gear's +skills raise every class's passives (HOR-386)", () => {
  test('every class passive is on one of its D2 trees', () => {
    for (const cls of ['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer', 'druid', 'assassin'] as const) {
      for (const id of Object.keys(kitFor(cls)!.passives) as PassiveId[]) expect([1, 2, 3], `${cls} ${id}`).toContain(passiveTree(cls, id));
    }
  });

  test.each(CASES)('%s %s: +3 to All Skills is 3 levels more, and comes off again', (cls, id, read) => {
    const p = hero(cls);
    syncPassives(p, { [id]: 2 });
    expect(read(p)).toBeCloseTo(at(cls, id, 2, read), 9);
    const gear = totals([{ stat: 'allSkills', value: 3 }]);
    applyGear(p, gear, 1);
    syncPassives(p, { [id]: 2 });
    expect(p.passiveLevels?.[id]).toBe(5);
    expect(read(p)).toBeCloseTo(at(cls, id, 5, read), 9);
    // Syncing again, as every frame does, changes nothing.
    syncPassives(p, { [id]: 2 });
    syncPassives(p, { [id]: 2 });
    expect(read(p)).toBeCloseTo(at(cls, id, 5, read), 9);
    applyGear(p, gear, -1);
    syncPassives(p, { [id]: 2 });
    expect(p.passiveLevels?.[id]).toBe(2);
    expect(read(p)).toBeCloseTo(at(cls, id, 2, read), 9);
  });

  test.each(CASES)("%s %s: its tree's +skills raise it, another tree's don't", (cls, id, read) => {
    const tree = passiveTree(cls, id)!;
    const other = (tree === 1 ? 2 : 1) as SkillPage;
    const p = hero(cls);
    applyGear(p, totals([{ stat: treeStat(cls, tree), value: 2 }]), 1);
    syncPassives(p, { [id]: 1 });
    expect(read(p)).toBeCloseTo(at(cls, id, 3, read), 9);
    const q = hero(cls);
    applyGear(q, totals([{ stat: treeStat(cls, other), value: 2 }]), 1);
    syncPassives(q, { [id]: 1 });
    expect(read(q)).toBeCloseTo(at(cls, id, 1, read), 9);
  });

  test.each(CASES)('%s %s: "+N to" it raises it; gear put on before it was learned counts too', (cls, id, read) => {
    const p = hero(cls);
    applyGear(p, totals([{ stat: `skill:${id}`, value: 2 }]), 1);
    expect(passiveBonus(p, id)).toBe(2);
    syncPassives(p, {});
    // No point in it, no levels from gear: as D2's +skills need one.
    expect(p.passiveLevels?.[id]).toBeUndefined();
    syncPassives(p, { [id]: 3 });
    expect(read(p)).toBeCloseTo(at(cls, id, 5, read), 9);
  });

  test("the shared passives are no D2 skill (Telekinesis is the Sorceress's)", () => {
    const p = hero('amazon');
    applyGear(p, totals([{ stat: 'allSkills', value: 3 }]), 1);
    for (const id of ['vitality', 'fcr', 'frw', 'replenish', 'telekinesis'] as const) expect(passiveBonus(p, id)).toBe(0);
    const life = p.maxLife;
    syncPassives(p, { vitality: 2 });
    expect(p.maxLife).toBe(life + 40);
    const s = hero('sorceress');
    applyGear(s, totals([{ stat: 'allSkills', value: 3 }]), 1);
    expect(passiveBonus(s, 'telekinesis')).toBe(3);
    expect(passiveBonus(s, 'fcr')).toBe(0);
  });

  test("the Paladin's auras: +all and +Offensive Auras raise Holy Fire's level and what it deals", () => {
    const p = hero('paladin');
    syncPassives(p, { holyFire: 2 });
    const plain = passiveDamage(p).find((d) => d.id === 'holyFire')!;
    applyGear(p, totals([{ stat: 'allSkills', value: 1 }, { stat: treeStat('paladin', 2), value: 2 }]), 1);
    syncPassives(p, { holyFire: 2 });
    const raised = passiveDamage(p).find((d) => d.id === 'holyFire')!;
    expect(plain.level).toBe(2);
    expect(raised.level).toBe(5);
    expect(raised.min).toBeGreaterThan(plain.min);
  });

  test('Increased Stamina regenerates the share of his maximum life its level gives, gear\'s +skills in (HOR-5223)', () => {
    const p = hero('barbarian');
    const base = p.regen;
    syncPassives(p, { increasedStamina: 1 });
    expect(p.regen - base).toBeCloseTo(p.maxLife * stamina(1), 6);
    const gear = totals([{ stat: treeStat('barbarian', 2), value: 2 }]);
    applyGear(p, gear, 1);
    syncPassives(p, { increasedStamina: 1 });
    expect(p.regen - base).toBeCloseTo(p.maxLife * stamina(3), 6);
    applyGear(p, gear, -1);
    syncPassives(p, { increasedStamina: 1 });
    expect(p.regen - base).toBeCloseTo(p.maxLife * stamina(1), 6);
  });

  test('a Vitality card learned beside Increased Stamina takes its share in the same sync, not the next (HOR-4437)', () => {
    // Its refresh ran before Vitality's +20 was in, so a hero replayed from a history ending on Vitality had 12 life less.
    const p = hero('barbarian');
    syncPassives(p, { increasedStamina: 5 });
    syncPassives(p, { increasedStamina: 5, vitality: 1 });
    const once = p.maxLife;
    syncPassives(p, { increasedStamina: 5, vitality: 1 });
    expect(p.maxLife).toBe(once);
  });

  test("Increased Stamina's card says what its next level gives him, at his level with gear's (HOR-2105)", () => {
    // +3 to All Skills puts his level 1 at 4: the card to 2 says level 5's share and what it adds over 4's.
    const p = hero('barbarian');
    applyGear(p, totals([{ stat: 'allSkills', value: 3 }]), 1);
    const b = newBuild(kitFor('barbarian')!);
    b.passives.increasedStamina = 1;
    syncPassives(p, b.passives);
    const card = (level: number) => describeChoice({ type: 'passive', id: 'increasedStamina' as PassiveId, level }, b, p).text;
    const pct = (l: number) => Math.round(stamina(l) * 1000) / 10;
    expect(card(2)).toBe(`Regenerates ${pct(5)}% of maximum life per second (+${Math.round((pct(5) - pct(4)) * 10) / 10}%)`);
    delete b.passives.increasedStamina;
    syncPassives(p, b.passives);
    expect(card(1)).toBe(`Regenerates ${pct(4)}% of maximum life per second`);
  });

  test("Increased Stamina's regeneration follows his life as gear's Life comes and goes", () => {
    const p = hero('barbarian');
    const base = p.regen;
    syncPassives(p, { increasedStamina: 2 });
    const plain = p.regen;
    const gear = totals([{ stat: 'life', value: 100 }]);
    applyGear(p, gear, 1);
    syncPassives(p, { increasedStamina: 2 });
    expect(p.regen - base).toBeCloseTo(p.maxLife * stamina(2), 6);
    applyGear(p, gear, -1);
    syncPassives(p, { increasedStamina: 2 });
    expect(p.regen).toBeCloseTo(plain, 6);
  });

  test("a restored run's replay counts the gear it wears (resume.ts replayHero)", () => {
    const gear = totals([{ stat: 'allSkills', value: 2 }]);
    const live = hero('barbarian');
    applyGear(live, gear, 1);
    syncPassives(live, { ironSkin: 2 });
    const replayed = hero('barbarian');
    applyGear(replayed, gear, 1);
    replayHero(replayed, ['passive:ironSkin', 'level', 'passive:ironSkin'], gear);
    expect(replayed.passiveLevels?.ironSkin).toBe(4);
    expect(replayed.damageTaken).toBeCloseTo(live.damageTaken, 12);
  });
});

describe("the character screen's tree lines (HOR-386)", () => {
  const sheet = (p: Player) => ({ attributes: CLASS_ATTRIBUTES[p.cls], start: CLASS_ATTRIBUTES[p.cls], gear: [], gold: 0 });

  test("a Barbarian's +3 to Masteries reads as levels to its passives", () => {
    const p = hero('barbarian');
    applyGear(p, totals([{ stat: treeStat('barbarian', 2), value: 3 }]), 1);
    const line = heroStats(p, sheet(p)).find((s) => s.label === 'Masteries')!;
    expect(line.value).toBe('+3');
    expect(line.hint?.[0]).toBe('Levels gear adds to every Masteries passive');
  });

  test("the Sorceress's +Fire Skills go to her fire skills, not to Fire Mastery or Warmth", () => {
    const p = hero('sorceress');
    applyGear(p, totals([{ stat: 'fireSkills', value: 1 }, { stat: 'allSkills', value: 1 }]), 1);
    const line = heroStats(p, sheet(p)).find((s) => s.label === 'Fire Skills')!;
    expect(line.value).toBe('+1, skills +2');
    expect(line.hint?.[0]).toBe('Levels gear adds to every Fire skill and passive');
  });

  test('a preview of gear raises the passives with it, and leaves the hero exactly as it was', () => {
    const p = hero('barbarian');
    const passives = { ironSkin: 2 };
    syncPassives(p, passives);
    const before = JSON.stringify({ ...p, sprite: null });
    // Iron Skin's +% Defense (HOR-5089), on the screen's Defense.
    const reduced = (q: Player) => heroStats(q, sheet(q)).find((s) => s.label === 'Defense')!.num!;
    const now = reduced(p);
    const then = withGear(p, gearTotals({}), totals([{ stat: treeStat('barbarian', 2), value: 3 }]), () => reduced(p), passives);
    expect(then).toBeGreaterThan(now);
    expect(JSON.stringify({ ...p, sprite: null })).toBe(before);
    // His class's own count of Iron Skin is back too: a real change of gear later lands where it should.
    applyGear(p, totals([{ stat: 'allSkills', value: 1 }]), 1);
    syncPassives(p, passives);
    expect(p.damageReduced ?? 0).toBeCloseTo(at('barbarian', 'ironSkin', 3, (q) => q.damageReduced ?? 0), 12);
  });

  test('every passive the kits define takes a level and gives it back', () => {
    for (const id of Object.keys(PASSIVES) as PassiveId[]) {
      const cls = (['amazon', 'sorceress', 'barbarian', 'paladin', 'necromancer', 'druid', 'assassin'] as const).find((c) => Object.hasOwn(kitFor(c)!.passives, id)) ?? 'sorceress';
      const p = hero(cls);
      const start = JSON.stringify({ ...p, sprite: null });
      PASSIVES[id].apply(p, 7, 0);
      PASSIVES[id].apply(p, 0, 7);
      const back = JSON.parse(JSON.stringify({ ...p, sprite: null }));
      const was = JSON.parse(start);
      for (const key of ['maxLife', 'damageTaken', 'damageReduced', 'castSpeed', 'speed', 'regen', 'pickupRadius']) expect(back[key] ?? 0, `${id} ${key}`).toBeCloseTo(was[key] ?? 0, 9);
      for (const element of Object.keys(was.mastery)) expect(back.mastery[element], `${id} ${element}`).toBeCloseTo(was.mastery[element], 9);
    }
  });
});
