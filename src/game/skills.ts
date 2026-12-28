import { castShare, strikeFor, strikeWith } from './fcr.ts';
import { probeCast } from './balanceProbe.ts';
import { skillCast } from './audio.ts';
import { ALL_SKILLS as SKILLS, CLASS_PASSIVES, kitFor, ROSTER, type PassiveId, type SkillId } from './classes/index.ts';
import { evolvedBoost, SYNERGY_SCALE, type SkillDamage, type SkillDef, type Synergy } from './classes/kit.ts';
import { d2GearGrowth, GEAR_CASTERS, gearD2Levels, hasD2Columns } from './classes/d2Damage.ts';
import { plainHeroOf, useEvolvedScale } from './classes/scaleHook.ts';
import { shownHits, type Caster } from './combat.ts';
import { readsWeapon, useWeaponBlows } from './weaponBlows.ts';
import { D2_LEVELS, d2Level } from './gearHooks.ts';
import { takeManaBurnt } from './playerAfflictions.ts';
import { overdriveCast } from './overdrive.ts';
import { modOf } from './skillMods.ts';
import type { Element, Player, SkillState, World } from './types.ts';

export type { SkillDef } from './classes/kit.ts';

/**
 * Every playable class's skills by id; each class's kit lives in classes/<class>.ts. The import's own binding, not a
 * copy: a copy read ALL_SKILLS as this module loaded, and classes/index.ts reaches this module through kit.ts,
 * combat.ts and itemStats.ts, so a page that loaded classes/index.ts first failed on it (HOR-874).
 */
export { SKILLS };

/** A hit's average of a skill's damage: what softScale compares between two levels. */
const perHit = (d: SkillDamage | null | undefined) => (d ? (d.min + (d.max ?? d.min)) / 2 : 0);

/**
 * What gear's +skills (`bonus` levels on the card's `level`) multiply a damage skill's damage by (HOR-901): its own damage
 * curve's hit at the raised level over at the card's, with nothing else in it (no synergy), so its recharge and its
 * count stay the card's. 1 for no bonus, and for a skill without damage of its own.
 *
 * A spell, trap or summon (`id` with D2 columns, d2Damage.ts) grows at least as D2's own does, each gear level worth
 * GEAR_D2_LEVELS of D2's (d2GearGrowth, HOR-3526), CASTER_GEAR_D2_LEVELS for the Sorceress, the Necromancer, the Druid
 * and the Assassin (gearD2Levels, HOR-4195): a caster's gear is her +skills, where an attacker's multiplies his weapon.
 * Whichever grows it more, so no skill grows less than it did. D2's never takes a skill past what the skill it
 * evolves into grows by at its top (HOR-387: evolving never loses to staying), which also holds Fire Bolt's and Fire
 * Blast's steep last steps (110 and 124 a level) to Fire Ball's and Wake of Fire's.
 */
export function softScale(player: Player, def: Pick<SkillDef, 'damage'> & Partial<Pick<SkillDef, 'evolved' | 'maxLevel' | 'evolution' | 'growth'>>, level: number, bonus: number, id?: string): number {
  if (!bonus || !def.damage) return 1;
  // A weapon skill under D2's recipe grows its other parts by its curve before the recipe (SkillDef.growth, HOR-6337).
  const hard = def.growth ? def.growth(level) : perHit(def.damage({ player, synergy: 1 }, level));
  if (!(hard > 0)) return 1;
  const own = (def.growth ? def.growth(level + bonus) : perHit(def.damage({ player, synergy: 1 }, level + bonus))) / hard;
  if (!id) return own;
  let d2 = d2GearGrowth(id, !!def.evolved, level, def.maxLevel ?? 8, bonus, gearD2Levels(player.cls));
  const into = def.evolution?.into as SkillId | undefined;
  if (into && SKILLS[into]) d2 = Math.min(d2, softScale(player, SKILLS[into], 1, bonus, into));
  return Math.max(own, d2);
}

/**
 * What gear's `bonus` levels multiply each of a skill's parts that aren't its weapon's by (SkillDef.partColumns, HOR-5256),
 * past what softScale grows the whole skill by: D2's own columns for that part at the class's rate (her traps' for the
 * Assassin), over softScale's, never under 1. Undefined for a skill without them or no bonus.
 */
export function partGrowthOf(player: Player, def: SkillDef, level: number, bonus: number, id: string): Partial<Record<Element, number>> | undefined {
  if (!def.partColumns || !bonus) return undefined;
  const whole = softScale(player, def, level, bonus, id);
  const rate = gearD2Levels(player.cls);
  // Never past what the skill it evolves into grows its own parts by at its top, as softScale holds a whole skill
  // (HOR-387): Fists of Fire's burst climbs D2's columns faster than Claws of Thunder's lightning, which fell further
  // behind it with +skills.
  const into = def.evolution?.into as SkillId | undefined;
  const intoDef = into ? SKILLS[into] : undefined;
  const cap = intoDef?.partColumns ? Math.max(...Object.values(intoDef.partColumns).map((c) => d2GearGrowth(c!, true, 1, 1, bonus, rate))) : Infinity;
  const parts: Partial<Record<Element, number>> = {};
  for (const [element, column] of Object.entries(def.partColumns) as [Element, string][]) {
    parts[element] = Math.max(1, Math.min(d2GearGrowth(column, !!def.evolved, level, def.maxLevel ?? 8, bonus, rate), cap) / whole);
  }
  return parts;
}

/**
 * Levels gear and shrines add to a skill: +all skills, its element's +skills, its tree's and its own (`id`'s). Its own
 * alone (HOR-9058): in D2 a base and the skill above it are both learned, so gear's +Holy Bolt raises Holy Bolt and
 * never Fist of the Heavens, and the gear casts Holy Bolt beside it (gearSkills.ts).
 */
export function skillLevelBonus(player: Player, def: Pick<SkillDef, 'element' | 'tree'>, id?: string) {
  const own = id ? (player.skillLevels?.[id] ?? 0) : 0;
  return player.allSkills + player.elementSkills[def.element] + player.treeSkills[def.tree - 1] + own;
}

/**
 * Whether the build holds skill `id` itself: gear's "+N to <skill>" raises the one she holds, and gives her the skill
 * while she doesn't, an evolution of it held or not (gearSkills.ts, HOR-4537, HOR-9058).
 */
export function holdsSkill(held: readonly Pick<SkillState, 'id'>[] | undefined, id: string) {
  return !!held?.some((s) => s.id === id);
}

/** What the build has learned: its skills (an evolution in place of its base) and its passive levels. */
export interface Learned {
  skills: readonly Pick<SkillState, 'id' | 'level'>[];
  passives: Partial<Record<PassiveId, number>>;
}

/**
 * Casts every skill that's off cooldown and has something to hit; returns the last one cast, for the hero's cast animation.
 * A skill whose art isn't in yet (`ready`, classes/art.ts) waits to fire rather than show without it.
 */
export function updateSkills(world: World, learned: Learned & { skills: SkillState[] }, dt: number, ready: (id: SkillId) => boolean = () => true) {
  let cast: SkillDef<SkillId, PassiveId> | null = null;
  world.held = learned.skills;
  world.heldPassives = learned.passives;
  // Mana Burn (HOR-455, playerAfflictions.ts burnMana): what it drained, as a share of a D2 pool, sets each skill's
  // recharge back by that share of its cooldown, never past a whole one between two casts, as an emptied pool refills
  // and the next cast comes (HOR-3403: per hit, a crowd's burn held every recharge at full and nothing cast).
  const burnt = takeManaBurnt(world);
  for (const skill of learned.skills) {
    // A weapon skill's swings and recharge take D2's attack rate in the cast rate's place (HOR-6337 step C).
    strikeFor(world.player, SKILLS[skill.id]);
    if (burnt > 0) {
      const def = SKILLS[skill.id];
      const full = def.cooldown(skill.level) * castShare(world.player);
      const held = setBack.get(skill) ?? 0;
      const was = skill.cooldown;
      skill.cooldown = Math.max(was, Math.min(full, Math.max(0, was) + Math.min(burnt * full, full - held)));
      setBack.set(skill, held + Math.max(0, skill.cooldown - Math.max(0, was)));
    }
    skill.cooldown -= dt;
    // A rested skill (HOR-373) waits on: its cooldown runs out, and it casts once it's taken up again.
    if (skill.rested || skill.cooldown > 0 || !ready(skill.id)) continue;
    const def = SKILLS[skill.id];
    // A skill that deals damage casts at its card level (D2's hard points, HOR-901): its recharge, how many it fires and
    // how far they reach are the card's. Gear's +skills (soft points) raise what it deals, by its own damage curve at
    // the levels they add (softScale), as D2's raise a skill's damage and never its attack speed. One without damage of
    // its own (an aura, a buff, a curse) is cast at the level gear raises it to, as before. A damage skill's parts that
    // aren't damage and grow with gear's +skills (an evolved armor's miss chance, a vine's meal) read the raised level,
    // cast()'s `gear`, as its hover does (HOR-3915).
    const bonus = skillLevelBonus(world.player, def, skill.id);
    const level = def.damage ? skill.level : skill.level + bonus;
    // What it deals, and what it leaves flying or burning, is of its element (immunities, combat.ts), and its synergies
    // raise it (power(), combat.ts), gear's +skills with them.
    world.element = def.element;
    world.source = skill.id;
    world.synergy = (1 + synergyBonus(skill.id, learned)) * softScale(world.player, def, skill.level, bonus, skill.id);
    world.synergyParts = partSynergies(skill.id, learned) ?? undefined;
    world.partGrowth = partGrowthOf(world.player, def, skill.level, bonus, skill.id);
    // D2's recipe (HOR-6337, weaponRecipe.ts): a weapon hit takes its synergies and +skills into its percentage sum.
    Object.assign(world, recipeOf(skill.id, learned, bonus));
    const fired = def.cast(world, level, skill.level + bonus);
    world.element = null;
    world.source = null;
    world.synergy = 1;
    world.synergyParts = undefined;
    world.partGrowth = undefined;
    world.weaponSynergy = undefined;
    world.weaponSynergyParts = undefined;
    world.skillBonus = undefined;
    lastTry.set(skill, fired);
    if (!fired) continue;
    setBack.delete(skill);
    probeCast(world, skill.id);
    // With ?mana (HOR-570) the speed past base is what the pool pays for, and the cast pays its share of D2's mana.
    // The recharge is the card level's (D2's hard points, HOR-901): gear's +skills raise what the cast deals, never
    // how often it comes, as D2's soft points raise a skill's damage and not its attack speed.
    // What the step ran past its recharge's end, at most a step's (HOR-7085): carried into the next recharge, so a skill
    // casts as often at the run's 30 ticks a second as its recharge says, where dropping it lost up to a tick a cast.
    const over = Math.min(dt, Math.max(0, -skill.cooldown));
    if (world.mana) skill.cooldown = overdriveCast(world, skill.id, level, def.maxLevel, def.cooldown(skill.level));
    else skill.cooldown = def.cooldown(skill.level) * castShare(world.player);
    // A skill modifier's slower or faster recharge (HOR-2581).
    skill.cooldown *= modOf(world.player, skill.id)?.effects.cooldown ?? 1;
    castRecharge.set(skill, skill.cooldown);
    skill.cooldown -= over;
    skillCast(def.sound ?? skill.id);
    cast = def;
  }
  strikeWith(null);
  return cast;
}

/** Whether each held skill's last try fired (HOR-420): true while it recharges from a cast, false once it found nothing. */
const lastTry = new WeakMap<SkillState, boolean>();

/** The recharge Mana Burn has set each held skill back by since its last cast (HOR-3403): a whole one at most. */
const setBack = new WeakMap<SkillState, number>();

/** The recharge each held skill's last cast set (HOR-2161): how long ago it cast is this less what's left. */
const castRecharge = new WeakMap<SkillState, number>();

/**
 * Seconds after a cast that a skill keeps Attack out of the way (HOR-2161): a skill that comes back sooner (Fire Bolt,
 * Zeal, Fury) holds it all the time it fights, and one with a long recharge (Leap's 5 s, a sentry's 3 s, a golem's)
 * only this long after each cast, so a hero whose damage skills all recharge slowly swings his weapon between casts as
 * D2's left button would, where before Leap alone kept a Barbarian from ever swinging.
 */
export const AT_WORK = 1.5;

/**
 * Whether one of the build's skills is at work (HOR-420): one that deals damage of its own (SkillDef.damage), not
 * rested, whose last try cast and that recharges from it. One that found nothing to cast at on its last try (nothing in
 * its range, only what's immune to it, its summons all up), or hasn't tried yet (its art still loading), isn't.
 * `window` (seconds) counts one only for that long after its cast: D2's Attack (attack.ts) swings only while none is
 * within AT_WORK of its cast (skillsHoldAttack).
 */
export function skillsAtWork(skills: readonly SkillState[], window = Infinity) {
  return skills.some(
    (s) => !s.rested && !!SKILLS[s.id].damage && lastTry.get(s) === true && (castRecharge.get(s) ?? s.cooldown) - s.cooldown < window,
  );
}

/** Whether Attack holds back this frame (HOR-420, HOR-2161): a damage skill cast within AT_WORK seconds and still recharging. */
export const skillsHoldAttack = (skills: readonly SkillState[]) => skillsAtWork(skills, AT_WORK);

// ——— Synergies (HOR-121) ———

/**
 * The base skill `id` evolves from, if it's an evolution: the first skill in SKILLS' order whose evolution is into it.
 * Read once into a lookup (HOR-8382: updateSkills asks it for every cast, each ask a walk over every class's skills);
 * the kits' skills are fixed as they load.
 */
function baseOf(id: SkillId): SkillId | undefined {
  if (!bases) {
    bases = new Map();
    for (const base of Object.keys(SKILLS) as SkillId[]) {
      const into = SKILLS[base].evolution?.into;
      if (into !== undefined && !bases.has(into)) bases.set(into, base);
    }
  }
  return bases.get(id);
}
let bases: Map<string, SkillId> | null = null;

/** Whether `other` is one of `id`'s evolutions, along its chain (Fire Bolt → Fire Ball → Meteor). */
function evolvesTo(id: SkillId, other: string) {
  for (let step = SKILLS[id].evolution?.into, n = 0; step && n < 8; step = SKILLS[step].evolution?.into, n++) {
    if (step === other) return true;
  }
  return false;
}

/**
 * A skill's synergies, at the percentages it gets per level (D2's times SYNERGY_SCALE, rounded so cards say exactly
 * what it does). An evolution keeps its base's too, at its own rate, so it goes on growing with its tree (Frozen Orb
 * with Frost Nova and Ice Blast, as Ice Bolt did). A skill's own evolutions count, a level each, once it's learned
 * again beside them (HOR-1073), on the four casters' skills (HOR-4340: Poison Dagger beside Poison Explosion and Poison
 * Nova gained nothing from them) and the Paladin's (HOR-5324); the Amazon's and the Barbarian's leave them out.
 * A skill with d2Synergies (Meteor, Blizzard: HOR-392) counts its own sources' levels as D2's points: Meteor's 5% a
 * point is 6% a level of Fire Bolt (2.5 points a level) and 50% for Fire Ball (an evolution, 20 points); the ones it
 * keeps from its base stay at a level each. The Sorceress's, the Necromancer's, the Druid's, the Assassin's and the
 * Paladin's skills count an evolution among any of their sources as its 20 points too (HOR-4136: Phoenix Strike gave Claws of Thunder
 * one level's 4% where D2's 20 points give 80% at the synergies' half, Maul gave Shock Wave 3% for D2's 50%), all but
 * their own evolutions, a level each (HOR-4340).
 */
export function synergiesOf(id: SkillId): Synergy<SkillId, PassiveId>[] {
  let list = synergyLists.get(id);
  if (!list) synergyLists.set(id, (list = listSynergies(id)));
  return list;
}
const synergyLists = new Map<SkillId, Synergy<SkillId, PassiveId>[]>();
/** The classes whose skills count a synergy source at D2's points: the four casters and, since HOR-5324, the Paladin. */
export const D2_POINT_CLASSES = [...GEAR_CASTERS, 'paladin'];

/** The class whose kit holds skill `id`, null for none. */
export function classOfSkill(id: string): string | null {
  if (!skillClasses.size) for (const { id: cls } of ROSTER) for (const skill of Object.keys(kitFor(cls)?.skills ?? {})) skillClasses.set(skill, cls);
  return skillClasses.get(id) ?? null;
}
const skillClasses = new Map<string, string>();

function listSynergies(id: SkillId) {
  const own = SKILLS[id].synergies ?? [];
  const list: Synergy<SkillId, PassiveId>[] = [];
  const caster = D2_POINT_CLASSES.includes(classOfSkill(id) ?? '');
  const add = (from: SkillId | PassiveId, perLevel: number, points = 1, part?: Element) => {
    if (from === id || (evolvesTo(id, from) && !caster) || list.some((s) => s.from === from)) return;
    list.push({ from, perLevel: Math.max(1, Math.round(perLevel * SYNERGY_SCALE * points)), ...(part && { part }) });
  };
  // D2's points a level of `from` stands for (HOR-392): 2.5 for a skill of 8 levels, 20 for an evolution. A class's
  // passive is a D2 skill whose 5 levels are D2's 20 points wherever else it counts (gearHooks.ts d2Level: its aura,
  // its mastery), so as a synergy too, 4 a level (HOR-1155): a maxed Vigor gave Blessed Hammer 5 of D2's 20 points.
  // An evolution among a caster's own D2 sources (HOR-4136): the four classes' skills count its one level as D2's 20
  // points, its base maxed; the sources kept from a base aren't D2's and stay at a level each. The Barbarian's and the Amazon's still count it as a level (the owner, 28 Oct: no
  // buffs for those three; the Paladin's since HOR-5324).
  // Since HOR-5249 the four casters' skills count every skill of their own as D2's points, 2.5 a level of a skill of 8
  // and 20 for an evolution, their own evolutions too (D2's Fire Bolt takes 16% a point of Fire Ball and Meteor, its
  // Twister 10% a point of Tornado and Hurricane): a level of a base and a skill's own evolution stood for one point
  // (HOR-4340), 0.4 of D2's and a twentieth, so a build's damage gathered in the skills with d2Synergies and its
  // evolutions, and the skills D2's synergies raise beside them fell behind. The Paladin's count them too (HOR-5324,
  // the owner, 31 Oct): Holy Bolt's 50% a point of Blessed Hammer and Fist of the Heavens and Zeal's 12% of Sacrifice
  // (skills.txt EDmgSymPerCalc, calc2), where a maxed Blessed Hammer gave Holy Bolt 200% for D2's 500% at the
  // synergies' half. Fanatic Zeal keeps Zeal's as one kept from its base, a level each. The Barbarian's and the
  // Amazon's keep a level a point but on their d2Synergies skills (the owner, 28 Oct).
  const points = (from: SkillId | PassiveId) =>
    Object.hasOwn(CLASS_PASSIVES, from)
      ? D2_LEVELS / (CLASS_PASSIVES as Record<string, { maxLevel: number }>)[from].maxLevel
      : from in SKILLS && (caster || (SKILLS[id].d2Synergies && !evolvesTo(id, from)))
        ? D2_LEVELS / SKILLS[from as SkillId].maxLevel
        : 1;
  for (const s of own) add(s.from, s.perLevel, points(s.from), s.part);
  // A base's go where its first's rate does, to that one's part (Holy Bolt's into Fist of the Heavens' holy bolts).
  for (let base = baseOf(id), n = 0; base && n < 8; base = baseOf(base), n++) {
    for (const s of SKILLS[base].synergies ?? []) add(s.from, own[0]?.perLevel ?? s.perLevel, Object.hasOwn(CLASS_PASSIVES, s.from) ? points(s.from) : 1, own[0]?.part);
  }
  return list;
}

/**
 * What D2's recipe reads of a skill as it casts (HOR-6337, weaponRecipe.ts): its physical synergies, those of each of
 * its parts and the levels gear's +skills add. updateSkills puts them on the world, the character screen on its caster
 * (skillDamage.ts shownDamage), so a shown hit is the real one.
 */
export function recipeOf(id: SkillId, learned: Learned, bonus: number): Pick<World, 'weaponSynergy' | 'weaponSynergyParts' | 'skillBonus'> {
  const part = (e: Element) => weaponSynergy(id, learned, e);
  return { weaponSynergy: weaponSynergy(id, learned), weaponSynergyParts: { fire: part('fire'), cold: part('cold'), lightning: part('lightning') }, skillBonus: bonus };
}

/**
 * A weapon skill's physical synergies at D2's value, as a share (HOR-6337, weaponRecipe.ts): its own sources' hard
 * levels as D2's points (a card's share of D2's 20, an evolution's 20, a passive's 5 levels D2's 20: gearHooks.ts
 * d2Level), times skills.txt's percentage a point, as D2 puts them in the skill's calc. Never SYNERGY_SCALE's half or a
 * class's level a point: those are the spells' (synergiesOf), which this leaves as they are.
 */
export function weaponSynergy(id: SkillId, learned: Learned, part?: Element) {
  let percent = 0;
  // The game's evolutions that are no D2 skill (Passion, Herald of Zakarum, Alma Negra) are their source at 20 points.
  const own = SKILLS[id].synergies ?? (baseOf(id) ? SKILLS[baseOf(id)!].synergies : undefined) ?? [];
  for (const s of own) {
    if (s.part !== part) continue;
    const level = hardLevel(learned, s.from);
    if (!level) continue;
    const max = Object.hasOwn(CLASS_PASSIVES, s.from)
      ? (CLASS_PASSIVES as Record<string, { maxLevel: number }>)[s.from].maxLevel
      : (SKILLS[s.from as SkillId]?.maxLevel ?? 1);
    percent += s.perLevel * d2Level(Math.min(level, max), max);
  }
  return percent / 100;
}

/**
 * The hard levels of a synergy source, as D2 counts them (skill().blvl): what was learned, never +skills from gear.
 * A skill that has evolved counts at its max, the points D2 would still have in it, even when it's held again as a new
 * skill beside its evolution (HOR-1073).
 */
export function hardLevel(learned: Learned, from: SkillId | PassiveId): number {
  if (from in learned.passives) return learned.passives[from as PassiveId] ?? 0;
  const held = learned.skills.find((s) => s.id === from)?.level ?? 0;
  const def = SKILLS[from as SkillId];
  return def && learned.skills.some((s) => evolvesTo(from as SkillId, s.id)) ? Math.max(held, def.maxLevel) : held;
}

/**
 * What a skill's synergies add to its damage now, as a share (0.5 is +50%): those that raise all of it, and with
 * `part` those that raise that part alone too (HOR-1041, Synergy.part).
 */
export function synergyBonus(id: SkillId, learned: Learned, part?: Element) {
  let percent = 0;
  for (const s of synergiesOf(id)) if (!s.part || s.part === part) percent += s.perLevel * hardLevel(learned, s.from);
  return percent / 100;
}

/**
 * What a skill's synergies of one part add to that part on top of synergyBonus's, by the part's element (HOR-1041:
 * Vengeance's fire with Resist Fire's), every part it has listed; null for a skill whose synergies all raise all of it.
 */
export function partSynergies(id: SkillId, learned: Learned): Partial<Record<Element, number>> | null {
  let parts: Partial<Record<Element, number>> | null = null;
  for (const s of synergiesOf(id)) {
    if (!s.part) continue;
    parts ??= {};
    parts[s.part] = (parts[s.part] ?? 0) + (s.perLevel * hardLevel(learned, s.from)) / 100;
  }
  return parts;
}

// ——— Evolutions and gear's +skills (HOR-387) ———

/**
 * What `d` deals a second to the monsters it reaches, before critical strikes: a hit's average times its hits, over
 * `recharge` (or at its own `rate`), and what its area deals besides (SkillDamage.around) a cast, or a second for a
 * skill at its own rate, and the poison it keeps on monsters a second (SkillDamage.lasting).
 */
export function dealtPerSecond(d: SkillDamage, recharge: number | null) {
  const hits = d.hits ?? 1;
  const rate = Math.min(d.most ?? Infinity, d.rate ?? hits / Math.max(recharge ?? 1, 1e-6));
  const casts = d.rate ? 1 : 1 / Math.max(recharge ?? 1, 1e-6);
  return ((d.min + (d.max ?? d.min)) / 2) * rate + (d.around ?? 0) * casts + (d.lasting ?? 0);
}

/** A plain hero of the class that has `id`, as the bases are measured on: no gear, no passives, no synergies. */
const plainHeroes = new Map<string, Player>();
function plainHero(id: SkillId) {
  const cls = ROSTER.find(({ id: c }) => Object.hasOwn(kitFor(c)?.skills ?? {}, id))?.id ?? 'sorceress';
  let hero = plainHeroes.get(cls) ?? plainHeroOf(cls);
  if (hero) plainHeroes.set(cls, hero);
  return hero;
}

/**
 * A hit of skill `id`'s damage at `level` on a plain hero, as softScale measures a skill's growth with gear's +skills
 * (HOR-901): no recharge, no count. 0 for one that deals no damage of its own.
 */
function baseHit(id: SkillId, level: number) {
  // A weapon skill under D2's recipe by its curve before the recipe (SkillDef.growth, HOR-6337): only its ratios count.
  const growth = SKILLS[id].growth;
  if (growth) return growth(level);
  const player = plainHero(id);
  return player ? perHit(SKILLS[id].damage?.({ player, synergy: 1 }, level)) : 0;
}

const scales = new Map<string, number>();

/**
 * kit.ts evolvedScale: evolution `id` at `level` as its base grows past its maximum, at least evolvedBoost. The base's
 * hit, as softScale grows the base itself since HOR-901 (HOR-1096): its recharge and its count at the raised level
 * grew the evolutions 2-5× faster than their bases. A second evolution's base is an evolution, so it grows as the first.
 */
function evolvedScaleOf(id: string, level: number) {
  if (level <= 1) return 1;
  const key = `${id}:${level}`;
  let scale = scales.get(key);
  if (scale === undefined) {
    const base = baseOf(id as SkillId);
    const max = base ? SKILLS[base].maxLevel : 0;
    const at = base ? baseHit(base, max) : 0;
    const grown = base && at > 0 ? baseHit(base, max + level - 1) / at : 0;
    // And, for an evolution with no D2 columns of its own, as the base itself grows with gear's +skills by D2's
    // (softScale's d2GearGrowth, HOR-7534): an evolution never grows less than its base (HOR-387). By its card's curve
    // alone, Revive grew ×4 at +10 where Raise Skeleton, the base it replaces, grew ×10. One with its own (Meteor)
    // grows by those in softScale, D2's curve for that skill.
    const cls = base ? (ROSTER.find(({ id: c }) => Object.hasOwn(kitFor(c)?.skills ?? {}, base))?.id ?? '') : '';
    const d2 = base && !hasD2Columns(id) ? d2GearGrowth(base, !!SKILLS[base].evolved, max, max, level - 1, gearD2Levels(cls)) : 1;
    scale = Math.max(grown, d2, evolvedBoost(level));
    // Kept once measured (player.ts in, so the plain hero is): a base without damage stays at evolvedBoost.
    if (plainHero(base ?? (id as SkillId))) scales.set(key, scale);
  }
  return scale;
}
useEvolvedScale(evolvedScaleOf);

/**
 * Whether `source`'s hits are weapon blows (weaponBlows.ts, HOR-8116), measured once and kept: a fact of the code, the
 * same on every page and in every replay, from a run's first tick. The hero's Attack and a hireling's are always. A
 * skill's (her own, `merc.<skill>` a hireling's cast of it, `gear <skill>` her gear's proc or charge) is where its own
 * damage, worked out on a plain hero of its class at its first and its last level, reads the weapon's (attackPower, D2's
 * recipe): as its cast does, before any of its hits lands. Worked out as a screen's numbers are (combat.ts shownHits),
 * so the measure moves nothing that plays.
 */
const weaponSources = new Map<string, boolean>();
const ALWAYS_WEAPON = new Set(['attack', 'merc.attack']);
function measureWeaponBlows(source: string): boolean {
  let known = weaponSources.get(source);
  if (known !== undefined) return known;
  known = ALWAYS_WEAPON.has(source);
  const id = source.replace(/^(merc\.|gear )/, '');
  const def = Object.hasOwn(SKILLS, id) ? SKILLS[id as SkillId] : undefined;
  const player = def?.damage ? plainHero(id as SkillId) : null;
  if (!known && def?.damage && player) {
    const damage = def.damage;
    const caster = () => ({ player, synergy: 1, source: id }) as Caster & Pick<World, 'source'>;
    known = shownHits(player, () => readsWeapon(() => [1, def.maxLevel].forEach((level) => damage(caster(), level))));
  }
  weaponSources.set(source, known);
  return known;
}
useWeaponBlows(measureWeaponBlows);
