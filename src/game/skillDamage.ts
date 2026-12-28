// What the hero's skills deal, as the character screen and the skill hovers show it (HOR-222): D2's "Damage: X-Y" a
// hit, and what that comes to a second. Each skill's numbers come from its own `damage` (classes/kit.ts SkillDef), which
// reads a hit through the same helper its cast hands on, here with the hero, its gear's +skills and its synergies as
// updateSkills() casts it (skills.ts). So a swap of gear changes what's shown exactly as it changes what's dealt, and
// so does the option turned on for the skill (HOR-2862, skillMods.ts): its effects are read here as combat reads them.
import { fitNumber } from './numberText.ts';
import { castShare, strikeFor, strikeWith, weaponShare } from './fcr.ts';
import type { PassiveDef, SkillDamage } from './classes/kit.ts';
import { dealtPerSecond, partGrowthOf, partSynergies, recipeOf, SKILLS, skillLevelBonus, synergyBonus, type Learned, softScale } from './skills.ts';
import { critChance, critPart, strikeStats, summonCrit } from './strikes.ts';
import { heroShare, shownHits, type Caster } from './combat.ts';
import { modOf, type ModEffects } from './skillMods.ts';
import { kitFor, type PassiveId, type SkillId } from './classes/index.ts';
import { AROUND } from './classes/kit.ts';
import { GEAR_REST, gearSource, RESTED } from './gearHooks.ts';
import { castAt, gearRecharge, lineSynergies, type GearCastView } from './gearSkills.ts';
import type { Element, Player, World } from './types.ts';

/** What a critical strike multiplies a hit by (strikes.ts). */
export const CRIT_MULTIPLIER = 2;

/** One of the hero's skills, as the character screen shows what it deals. */
export interface ShownDamage {
  /** A skill's id, or an aura's that strikes on its own (the Paladin's Holy Fire). */
  id: SkillId | PassiveId;
  name: string;
  element: Element;
  /** The share of each hit its option turns to another element (skillMods.ts convert), if it does. */
  convert?: { to: Element; share: number };
  /** The level it's cast at: learned, plus +skills from gear. */
  level: number;
  /** A hit, lowest and highest, before critical strikes and the monster's resistances. */
  min: number;
  max: number;
  /** Hits a cast, and what one is ("a bolt"). */
  hits: number;
  /** The hits a cast lands on its mark, as the hover says them (SkillDamage.landed), where they're more than `hits`. */
  landed?: number;
  per?: string;
  /** Seconds between casts at the hero's Faster Cast Rate, or null where the hits keep their own time. */
  recharge: number | null;
  /** The hits' critical strike chance (0-1), 0 for a skill whose hits never crit. */
  crit: number;
  /** What its synergies add, as a share (0.5 is +50%). */
  synergy: number;
  /** Hits a second, every hit landing: its hits a cast over its recharge, or its own rate. */
  rate: number;
  /**
   * What it all comes to a second, crits counted at their chance, on a monster that doesn't resist it: with the hero's
   * -% to its element's Enemy Resistance (gear's, Lower Resist) taken off that monster's 0, as combat takes it (HOR-904).
   * Null where monsters set the pace (an armor's).
   */
  perSecond: number | null;
  /** The points the hero takes off a monster's resistance to its element (Griffon's Eye's 20), 0 for none. */
  pierce: number;
}

/**
 * What `skill` deals at the level the hero casts it, or null for a skill that deals no damage of its own. `learned` is
 * the build, for its synergies. `pierce` false: its shots' Pierce left out (HOR-9416), as AUTO STATS reads the build
 * (upgrades.ts damageAttribute), so the points play spends stay as they were.
 */
export function shownDamage(player: Player, learned: Learned, skill: { id: SkillId; level: number }, pierce = true): ShownDamage | null {
  const def = SKILLS[skill.id];
  if (!def.damage) return null;
  // A weapon skill's swings and recharge at her attack rate, as she casts it (skills.ts updateSkills, HOR-6337 step C).
  strikeFor(player, def);
  try {
    // Its blows' notes put back once read: what a screen works out moves nothing that plays (combat.ts shownHits, HOR-7457).
    return shownHits(player, () => shownOf(player, learned, skill, def, pierce));
  } finally {
    strikeWith(null);
  }
}

function shownOf(player: Player, learned: Learned, skill: { id: SkillId; level: number }, def: (typeof SKILLS)[SkillId], pierce: boolean): ShownDamage | null {
  if (!def.damage) return null;
  // The level it shows is gear's too; it deals its card level's damage with gear's +skills on top (HOR-901), as it casts.
  const bonus = skillLevelBonus(player, def, skill.id);
  const level = skill.level + bonus;
  const synergy = synergyBonus(skill.id, learned);
  const parts = partSynergies(skill.id, learned) ?? undefined;
  // Its source as it casts, so a weapon skill's reading of attackPower notes it (combat.ts weaponSkill), as its cast does:
  // in the screen's own notes (shownHits), never the run's world's (HOR-8116).
  // And what D2's recipe reads of it (skills.ts recipeOf), as updateSkills puts it on the world.
  const caster: Caster & Pick<World, 'source'> = {
    player,
    synergy: (1 + synergy) * softScale(player, def, skill.level, bonus, skill.id),
    synergyParts: parts,
    partGrowth: partGrowthOf(player, def, skill.level, bonus, skill.id),
    source: skill.id,
    ...recipeOf(skill.id, learned, bonus),
  };
  const d = def.damage(caster, skill.level);
  const mod = modOf(player, skill.id)?.effects ?? null;
  // The card level's recharge, gear's +skills not in it (HOR-901), times its option's (skills.ts updateSkills). A skill
  // whose hits keep their own time (a hydra's spits) shows none: its option's recharge changes how many of it stand at
  // once, which its `most` already caps, and isn't priced.
  const recharge = d.rate ? null : def.cooldown(skill.level) * castShare(player) * (mod?.cooldown ?? 1);
  const shown = { id: skill.id, name: def.name, element: def.element, level, synergy, recharge };
  return { ...shown, ...converted(mod), ...perSecond(modded(d, mod), player, recharge, def.element, mod, skill.id, pierce) };
}

/**
 * What a skill the hero's gear casts deals as the gear casts it (HOR-8761), for its hover on the skill strip, as
 * shownDamage is for her own: null for one without damage of its own. gearSkills.ts cast() step for step: castAt's
 * levels for the item's (a "+N to <skill>" line's N, her +all skills on top; a charge's D2 level), its `synergy` (her
 * class's growth or D2's level scale; none of the build's synergies nor its weapon recipe's, but on her own class's line
 * the damage synergies from what `learned` holds, lineSynergies, HOR-9242), its source the
 * gear's (none of her options but on her own class's line, skillMods.ts castOption, HOR-9296), a line's levels past the card's as gear's +skills and a
 * charge's own D2 level (castD2), and its card's hard level. Its recharge as updateGearSkills spends it: Faster Cast
 * Rate's share (never a weapon skill's attack rate: the gear casts outside updateSkills), a RESTED skill's no shorter
 * than GEAR_REST but on her own class's line, which takes her option's (gearRecharge).
 * Read in the screen's own notes (shownHits), so nothing that plays moves.
 */
export function shownGearDamage(player: Player, cast: Pick<GearCastView, 'id' | 'level' | 'd2' | 'line'>, learned?: Learned): ShownDamage | null {
  const def = SKILLS[cast.id];
  if (!def.damage) return null;
  const line = !!cast.line;
  // The level the item names (gearCasts): a line's N, a charge's D2 level.
  const named = line ? cast.level : cast.d2;
  const at = castAt(player, cast.id, named, line);
  const own = lineSynergies(player, cast.id, line, learned);
  // Her own class's skill a line gives her: her option's recharge and no GEAR_REST (HOR-9296), as updateGearSkills.
  const mine = line && Object.hasOwn(kitFor(player.cls)?.skills ?? {}, cast.id);
  const source = gearSource(cast.id);
  return shownHits(player, () => {
    const caster: Caster & Pick<World, 'source' | 'castD2'> = {
      player,
      synergy: at.synergy * (1 + (own?.bonus ?? 0)),
      synergyParts: own?.parts,
      source,
      castD2: line ? undefined : named,
      weaponSynergy: own?.weapon ?? 0,
      weaponSynergyParts: own?.weaponParts,
      skillBonus: line ? at.raised - at.hard : 0,
    };
    const d = def.damage!(caster, at.hard);
    const cooldown = gearRecharge(player, { id: cast.id, own: mine }, at.hard);
    const recharge = d.rate ? null : RESTED.has(cast.id) && !mine ? Math.max(cooldown, GEAR_REST) : cooldown;
    const shown = { id: cast.id, name: def.name, element: def.element, level: cast.d2, synergy: own?.bonus ?? 0, recharge };
    return { ...shown, ...perSecond(d, player, recharge, def.element, null, source) };
  });
}

/**
 * A skill's recharge in seconds as the hero casts it (HOR-3423): its card level's, gear's +skills not in it (HOR-901),
 * shortened by Faster Cast Rate (castShare) and times its option's, as skills.ts updateSkills counts it. Every skill's,
 * a curse's, a summon's and a buff's too: its hover says it (rechargeLine).
 */
export function shownRecharge(player: Player, skill: { id: SkillId; level: number }): number {
  const share = weaponShare(player, SKILLS[skill.id]) ?? castShare(player);
  return SKILLS[skill.id].cooldown(skill.level) * share * (modOf(player, skill.id)?.effects?.cooldown ?? 1);
}

/** A skill hover's recharge line (HOR-3423), in grey: "Recharge: 1.2 seconds". */
export const rechargeLine = (seconds: number) => `Recharge: ${Number(seconds.toFixed(2))} seconds`;

/**
 * `d` under its skill's option (HOR-2862, skillMods.ts), as combat deals it: `damage` on every hit of the skill, its
 * area's and its poison's too (combat.ts damageEnemy, which reads the option by World.source), and `fan`'s extra shots
 * alongside each one it fires (effects.ts shoot), each with what it deals around. A poison kept on monsters (`lasting`)
 * isn't fanned: a second dose on the same monster renews the first, as the one-monster count has it.
 *
 * What an option does in its skill's own cast (its class's code reading `option()`: a summon's count, an aura's pulse, a
 * bolt's fork, the share an option's describe line names besides its effects) isn't here: those are each skill's own
 * code, and an option marked `byPlay` is judged in play. Their hits still show at the skill's numbers with the option's
 * `damage` and recharge, so what's shown is what combat deals before them, never a guess. Neither are `pierce`, `area`
 * and `speed`: the hits a second are what it does to one monster and AROUND others, however many it could reach. The
 * hero's own Pierce chance is counted where a skill's shots take it (SkillDamage.pierces), in pieces().
 */
export function modded(d: SkillDamage, mod: ModEffects | null): SkillDamage {
  if (!mod) return d;
  const times = mod.damage ?? 1;
  const shots = 1 + (mod.fan?.extra ?? 0);
  const fanned = (n: number | undefined) => (n === undefined ? undefined : n * shots);
  return {
    ...d,
    min: d.min * times,
    max: d.max === undefined ? undefined : d.max * times,
    hits: (d.hits ?? 1) * shots,
    landed: fanned(d.landed),
    rate: fanned(d.rate),
    most: fanned(d.most),
    around: d.around === undefined ? undefined : d.around * times * shots,
    lasting: d.lasting === undefined ? undefined : d.lasting * times,
  };
}

/**
 * What each of a skill's shots deals besides its first hit, as a share of the hit: through its option (effects.ts
 * onShotHit), Split's `into` pieces flying on at `share` each, Ricochet's bounces each at `falloff` of the last; and,
 * where its shots take the hero's Pierce (SkillDamage.pierces, HOR-9416), the monsters `pierce`, her chance to pass
 * through what she hits (strikes.ts hitTest), carries them on to. Counted on the pack the sheet prices every area on,
 * the monster struck and AROUND others behind it, so a shot and its pieces reach at most those. An option that ends the
 * shot at its hit (effects.ts spend) gives up what Pierce would have dealt: Ricochet's bounces land on the next
 * monsters in its place and only the last flies on with Pierce, and Split's pieces each fly on through the others with
 * it. A piece crits as its shot does and takes the option's `damage` (combat.ts damageEnemy).
 */
export function pieces(mod: ModEffects | null, pierce = 0) {
  // The monsters a shot with the hero's Pierce hits of `n` in its path: the first, then each it passed through.
  const reach = (n: number) => {
    let hits = 0;
    for (let i = 0, on = 1; i < n; i++, on *= pierce) hits += on;
    return hits;
  };
  if (mod?.split) return mod.split.into * mod.split.share * reach(AROUND);
  if (mod?.ricochet) {
    const bounces = Math.min(mod.ricochet.bounces, AROUND);
    let more = 0;
    let share = 1;
    for (let i = 0; i < bounces; i++) {
      share *= mod.ricochet.falloff;
      more += share;
    }
    return more + share * (reach(1 + AROUND - bounces) - 1);
  }
  return reach(1 + AROUND) - 1;
}

/**
 * An option's conversion, for the hover (D2's two damage lines). What it deals a second stays: on a monster resisting
 * neither element, the converted share is lowered by her cut of the skill's own (combat.ts convertedShare), as the rest.
 */
const converted = (mod: ModEffects | null) => (mod?.convert ? { convert: mod.convert } : {});

/** The skills whose hits are a summon's blows (strikes.ts summonStrike): they crit at its own chance, none of the hero's. */
const SUMMON_CRITS = new Set<string>(['valkyrie']);

/**
 * A cast's hits and what they come to a second, with what its area deals besides to the monsters around (HOR-387:
 * Plague Javelin's burst, Freezing Arrow's, Widowmaker's arrows hunting on), and its option's pieces (`mod`). Critical
 * strikes count on its hits' physical part, as strikes.ts critPart has it (HOR-4161): a physical skill's, less what its
 * option turns to another element; of a skill of another element, a weapon skill's (its blows') noted part or all of it,
 * a spell's none. A summon's (SUMMON_CRITS) at its own chance. `source`: the skill, as it casts. `weighPierce`: the hero's
 * Pierce chance counted on a skill whose shots take it (pieces, HOR-9416).
 */
function perSecond(d: SkillDamage, player: Player, recharge: number | null, element: Element, mod: ModEffects | null, source: string | null = null, weighPierce = true) {
  const min = d.min;
  const max = d.max ?? d.min;
  const hits = d.hits ?? 1;
  const part = d.crits ? (d.critPart ?? critPart({ player, element, source }, true)) : 0;
  const crit = part > 0 ? (source && SUMMON_CRITS.has(source) ? summonCrit(player) : critChance(strikeStats(player))) : 0;
  const rate = Math.min(d.most ?? Infinity, d.rate ?? hits / Math.max(recharge ?? 1, 1e-6));
  const around = dealtPerSecond(d, recharge) - ((min + max) / 2) * rate;
  const share = heroShare(player, element);
  const through = weighPierce && d.pierces ? Math.min(1, Math.max(0, strikeStats(player).pierce)) : 0;
  const perSecond = d.struck ? null : (((min + max) / 2) * (1 + crit * part * (CRIT_MULTIPLIER - 1)) * rate * (1 + pieces(mod, through)) + around) * share;
  const pierce = Math.round((share - 1) * 100);
  return { min, max, hits, ...(d.landed !== undefined && { landed: d.landed }), per: d.per, crit, rate, perSecond, pierce };
}

/**
 * What the class's passives that strike on their own deal: its auras (the Paladin's Holy Fire, Sanctuary), at the
 * hero's level of each, learned or from gear. They pulse on their own time, with no skill's synergies: the holy auras'
 * own (their Resist aura's and Salvation's, HOR-2068) are in their hit.
 */
export function passiveDamage(player: Player): ShownDamage[] {
  const passives = Object.entries(kitFor(player.cls)?.passives ?? {}) as [PassiveId, PassiveDef][];
  return passives.flatMap(([id, def]) => {
    const d = def.damage?.({ player, synergy: 1 });
    if (!d) return [];
    // Its option, as a skill's (HOR-2862): the auras' are their own pulses' (classes/paladin.ts), so this reads only
    // what their effects say.
    const mod = modOf(player, id)?.effects ?? null;
    const shown = { id, name: def.name, element: d.element, level: d.level, synergy: 0, recharge: null };
    return [{ ...shown, ...converted(mod), ...perSecond(modded(d.damage, mod), player, null, d.element, mod) }];
  });
}

/** Every skill the build holds that deals damage, in the build's order, then the auras that do. `pierce`: shownDamage's. */
export function buildDamage(player: Player, learned: Learned, pierce = true): ShownDamage[] {
  return [...learned.skills.flatMap((s) => shownDamage(player, learned, s, pierce) ?? []), ...passiveDamage(player)];
}

/** A hit as D2 writes it: "42" or "40-55", whole points with commas, short past seven digits (12.6B, HOR-9160). */
export function hitText(d: Pick<ShownDamage, 'min' | 'max'>) {
  const [min, max] = [fitNumber(d.min, 7), fitNumber(d.max, 7)];
  return min === max ? min : `${min}-${max}`;
}

/**
 * All shown skills' damage a second together; a skill with no rate of its own counts its average hit: the character
 * screen's Damage box (HOR-906) and an item's "If worn" line.
 */
export function totalDamage(skills: Pick<ShownDamage, 'min' | 'max' | 'perSecond'>[]) {
  return skills.reduce((sum, s) => sum + (s.perSecond ?? (s.min + s.max) / 2), 0);
}

/**
 * Per second, whole points with commas; where a box is narrow, short past four digits ("12.3k", "12.6B"), and in a
 * hover's line past seven (HOR-9160: the owner's Damage box read "12636248k").
 */
export function rateText(n: number, short = false) {
  return fitNumber(n, short ? 4 : 7);
}
