// Skill modifiers (HOR-2581, docs/design/2026-10-23-skill-modifiers.md): every active skill has up to three built-in
// options, and a point the hero spends turns one of them on, for that skill alone. What an option does is a set of
// effects written once for every skill of a kind (a projectile's Split, an area's Wider, a hit's element), read where
// the game already knows which skill is acting: World.source, which the cast, its projectiles, rings and fires carry.
// A modifier that a kind's effects can't express (a summon's count, an aura's pulse) is the skill's own: its cast reads
// modOf() and does it.
//
// No option is a pure upgrade (points move freely, so the best one would always be taken): what adds something pays
// for it in damage or recharge, written on the option. The balance ladder measures every option against its skill
// without one, on the horde and on the boss (tools/balance/ladder.ts modLadder).
import { MOD_TABLE } from './skillModTable.ts';
import type { Element, Player, World } from './types.ts';

/** What an option leans toward: clearing packs, a single target, or neither. */
export type ModLean = 'horde' | 'boss' | 'even';

/** The effects an option has on its skill, each read where the game deals with that part of a skill. */
export interface ModEffects {
  /** × every hit the skill deals (combat.ts damageEnemy). */
  damage?: number;
  /** × its recharge (skills.ts updateSkills). */
  cooldown?: number;
  /** Its projectiles pass through this many more monsters (effects.ts shoot). */
  pierce?: number;
  /** × its projectiles' speed; their range stays, so they last as much less (effects.ts shoot). */
  speed?: number;
  /** × its projectiles' size (effects.ts shoot). */
  size?: number;
  /** More projectiles each time it fires one, fanned `spread` radians apart either side (effects.ts shoot). */
  fan?: { extra: number; spread: number };
  /** A projectile that hits splits into `into`, fanned on ahead, each dealing `share` of its hit (onShotHit). */
  split?: { into: number; share: number };
  /** A projectile that hits flies on to the nearest monster it hasn't hit, `bounces` times, each at `falloff` of the last (onShotHit). */
  ricochet?: { bounces: number; falloff: number };
  /** × the area of its rings, fires and blasts (radius × √area): effects.ts spawnRing, spawnZone, combat.ts damageArea, strikes.ts strikeArea. */
  area?: number;
  /** × how long its fires on the ground burn (effects.ts spawnZone). */
  linger?: number;
  /**
   * `share` of its hits are of `to`, each part resisted on its own (combat.ts hitShare): an answer to an immunity. Cold
   * chills as it lands (combat.ts damageEnemy, CONVERT_CHILL).
   */
  convert?: { to: Element; share: number };
}

export interface ModOption {
  /** Unique within its skill; kept in the save. */
  id: string;
  name: string;
  /** One line, in the skill window: what it does and what it costs. */
  describe: string;
  lean: ModLean;
  effects: ModEffects;
  /** The ladder's arena can't measure it (the hero there never moves and nothing strikes her): judged by play. */
  byPlay?: true;
}

/** Every skill's options, by skill id (skillModTable.ts). Filled class by class, as each is designed and measured. */
export const SKILL_MODS: Partial<Record<string, readonly ModOption[]>> = { ...MOD_TABLE };

/**
 * A base whose option its evolution carries on (HOR-3333, the owner's call): what its options' box says once the
 * evolution is held. Revive raises Raise Skeleton's pack (its evolution `keeps`), so its skeletons take the option
 * still; Revive's own options are its revived monsters'.
 */
export const MOD_CARRIED: Partial<Record<string, string>> = { raiseSkeleton: "Evolved: Revive's skeletons take this option" };

/** Registers `skill`'s options (skillModTable.ts). */
export function defineMods(skill: string, options: readonly ModOption[]) {
  SKILL_MODS[skill] = options;
}

/**
 * What deals as a skill though it names itself otherwise (World.source), by that name: the Assassin's traps deal as
 * 'chargedBolt trap' and the like, each its skill's (classes/assassin.ts), so the skill's option reaches them.
 */
export const MOD_SOURCES: Record<string, string> = {};

/** What modOf reads of the hero: her options, and her gear's "+N to <skill>" lines and procs and charges. */
export type ModHolder = Pick<Player, 'skillMods'> & Partial<Pick<Player, 'skillLevels' | 'gearSkills'>>;

const casters = new WeakMap<object, ReadonlySet<string>>();
/** The skills a proc or a charge of `gear` casts (Player.gearSkills' `proc:<when>:<id>:<level>`, `charge:<id>:<level>`). */
function gearCasters(gear: Partial<Record<string, number>>): ReadonlySet<string> {
  let ids = casters.get(gear);
  if (ids) return ids;
  const found = new Set<string>();
  for (const [stat, value] of Object.entries(gear)) {
    if (!value || value <= 0) continue;
    const [kind, a, b] = stat.split(':');
    if (kind === 'proc') found.add(b);
    else if (kind === 'charge') found.add(a);
  }
  casters.set(gear, (ids = found));
  return ids;
}

/**
 * Whether skill `id`, cast by the hero's gear ('gear <id>'), is her own class's skill a "+N to <skill>" line gives her
 * (Player.skillLevels, HOR-4537) and takes her option on it (HOR-9296, the owner, 9 Dec: "if you 'have' the skill it
 * should 'be blue' and you can apply a mod"). Not while a proc or a charge of hers casts it too: those deal as the
 * same 'gear <id>', and an item's proc or charge is D2's skill at the item's level, with none of her options (HOR-5261).
 * Another class's skill never has an option of hers (her options are her class's skills).
 */
export function lineSkill(player: ModHolder, id: string) {
  if (!((player.skillLevels?.[id] ?? 0) > 0)) return false;
  return !player.gearSkills || !gearCasters(player.gearSkills).has(id);
}

/** The option the hero has turned on for `skill` (or what deals as it, MOD_SOURCES), if any. */
export function modOf(player: ModHolder, skill: string | null | undefined): ModOption | null {
  if (!skill) return null;
  // A skill gear casts deals as 'gear <id>' (gearSkills.ts): D2's skill at the item's level, with none of the hero's
  // options (the owner, 1 Nov, HOR-5261), where it took her point on that skill. But her own class's skill a line
  // gives her: hers, and so her option on it (lineSkill, HOR-9296).
  if (skill.startsWith('gear ')) {
    if (!lineSkill(player, skill.slice(5))) return null;
    skill = skill.slice(5);
  }
  skill = MOD_SOURCES[skill] ?? skill;
  const id = player.skillMods?.[skill];
  if (!id) return null;
  return SKILL_MODS[skill]?.find((o) => o.id === id) ?? null;
}

/**
 * The option a kit's cast of `skill` reads (the classes' `option`): hers, but none on a proc's or a charge's (World.castD2
 * set, gearSkills.ts cast) nor on a gear skill no line of hers gives (lineSkill): what an item casts is D2's skill at the
 * item's level (HOR-5261). A "+N to <skill>" line of her own class's skill casts with hers (HOR-9296).
 */
export function castOption(world: { player: ModHolder; source?: string | null }, skill: string): string | undefined {
  if (world.source?.startsWith('gear ') && ((world as { castD2?: number }).castD2 !== undefined || !lineSkill(world.player, skill))) return undefined;
  return modOf(world.player, skill)?.id;
}

/** The effects of the option on what's acting now (World.source), if it has one. */
export function actingMod(world: Pick<World, 'player' | 'source'>): ModEffects | null {
  return modOf(world.player, world.source)?.effects ?? null;
}

/** What an area's radius is multiplied by under `effects` (its area × `area`). */
export const areaRadius = (effects: ModEffects | null) => (effects?.area ? Math.sqrt(effects.area) : 1);
