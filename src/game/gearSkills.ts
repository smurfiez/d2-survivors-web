// Gear's D2 skills (HOR-171): procs ("10% Chance to cast level 16 Lightning on striking"), charges and auras when
// equipped, cast from whichever class's kit has the skill, whoever wears the item, as D2 lets any class use them.
//
//  - A proc rolls on a physical blow that lands (strikes.ts strike(): "on striking", and "on attack", every blow here
//    landing), on a hit the hero takes (combat.ts takeHit(): "when struck"), on a kill (combat.ts kill(): "when you
//    Kill an Enemy", HOR-1019) or on a level gained in a run (Game.ts gainXp, HOR-180), and casts its skill at its
//    level after the frame's hits, so a skill it casts never sets off another in the middle of a hit. One "when you
//    Die" casts at once as her life runs out (castDeathProcs, HOR-180).
//  - Each proc rests after it casts, whatever sets it off (gearHooks.ts procRest): a hit here can be one of dozens a
//    second. One of the skills whose power isn't the hero's own (gearHooks.ts RESTED: Static Field, Revive, Corpse
//    Explosion, Iron Maiden, Spirit of Barbs, the Iron Golem) rests GEAR_REST, 5 s (HOR-3552); every other PROC_REST,
//    0.35 s, as it hits with her power as her own spells do (HOR-3711).
//  - Charges cast their skill whenever it's ready, as the hero's own skills do: on its own cooldown, which Faster Cast
//    Rate shortens, and never run out. A RESTED skill's cast no more often than GEAR_REST, each cast spends a charge and
//    an item's charges of it run out for the run, as D2's do; the next run (a Terror tier's too) starts them full
//    (HOR-3552). A run spends at most RESTED_CHARGES of one, 40, the most a unique carries (HOR-180: Eternity's 88
//    Revive). The saved run keeps what's spent (spentCharges, restoreCharges: CONTINUE refilled them), and an item's
//    box reads what it has left (chargesLeft, HOR-3570).
//  - An oskill (D2's item_nonclassskill, "+1 to Teleport") gives its skill to whoever wears it (HOR-180). On the
//    hero's own class's skill it's levels, as "+N to <skill>" (items.ts applyGear). Another class's skill she casts
//    from the gear at the oskill's levels, the gear's added up, as a charge that never runs out; another class's passive
//    (Critical Strike, Warmth, Lycanthropy) she has at those levels while she wears it (Player.gearPassives). Her +all
//    skills raise either, as D2's (D2Skills.cpp SKILLS_GetBonusSkillLevel); her class's and tree's don't.
//  - Her own class's skill that a "+N to <skill>" names (the class-only line or an oskill's) she has learned or not, as
//    D2 adds it to her with no points in it (HOR-4537): while she holds neither it nor an evolution of it, the gear
//    casts it at those levels, her +all skills on top, as a charge that never runs out. Once she learns it it's levels
//    on hers alone. Her class's passive she has at those levels while she wears it. One that deals damage takes the
//    damage synergies her learned points give it, as D2's does (lineSynergies, HOR-9242, the owner, 7 Dec): those it
//    would take learned, from her hard points (skills.ts hardLevel, never gear's +skills), into what it deals alone.
//  - A "+N to <skill>" line's N is this game's levels on every class (HOR-4792, the owner, 30 Oct: "+N gives N"):
//    Flamebellow's +18 Inferno is level 18. A base skill that deals damage casts as a learned skill of hers does
//    (skills.ts updateSkills): the line's levels up to the skill's max as its card's (its recharge and count), the rest
//    and her +all skills raising what it deals by her class's growth (softScale: a caster's gear levels are worth more,
//    HOR-4195). An evolution's line is D2's skill at the line's level with her +all skills (castAt, HOR-5261): Trang-Oul's
//    +18 Fire Ball deals D2's level 18 Fire Ball's share of the evolution's, on any class.
//  - What the gear casts that never runs out is World.gearHeld, beside World.held: a Werewolf or Werebear from it
//    holds his form as a learned one does (classes/druid.ts holdsForm, HOR-4538).
//  - The mercenary's gear procs too, as D2's do on a hireling (HOR-3552): his blows, the hits he takes and his kills
//    roll them on his own rests, and merc.ts castMercProcs casts them from him, his on the meter; those he rolled
//    as he fell are dropped (dropMercProcs, HOR-3570). His charges and oskills cast nothing (D2 gives a hireling none).
//    A proc of a passive here does what D2's does from him (MERC_PASSIVES, HOR-4025): Lower Resist curses the monsters
//    within D2's reach of the one struck or striking (Medusa's Gaze, HOR-9193), with D2's overlay over each (HOR-5980),
//    Enchant and Venom go on his own blows. Fade, Bone Armor and Cyclone Armor
//    go on his body as the passives go on hers, held over merc.ts setMercLevel's whole set of him (mercBody,
//    HOR-4479), and Slow Missiles is hers from him, every monster's missiles slowed as the Amazon's passive does, held
//    apart from her gear's (State.lent, HOR-8237) so hers alone goes with her item (GEAR_CURSES).
//  - Auras are the Paladin's, sources centred on the hero that his upkeep runs beside his own (classes/paladin.ts
//    wearAuras, HOR-1691): the higher level counts where both have one. One that strikes (Conviction, Holy Fire, Holy
//    Freeze, Holy Shock) reaches D2's radius at the item's D2 level, not the Paladin's own (HOR-5196).
//  - Another class's skill leans on that class's systems (the Necromancer's curses running out, the Druid's spirit at
//    his heel), so the class's update runs too while its skill is on the gear; afflictions.ts and minions.ts tick once a
//    frame however many classes ask. Its art and sounds are borrowed for the run (classes/art.ts borrow). What it raised
//    keeps fighting once the gear's off, as a D2 pet does: the minions tick here too, whatever the class (HOR-7679).
//  - A passive here that's a timed spell in D2 (gearHooks.ts GEAR_PASSIVES: Enchant, Venom, Fade, Burst of Speed, Lower Resist) is
//    cast as the hero having it at the item's level for D2's length (Player.gearPassives, upgrades.ts syncPassives,
//    HOR-1028); its charges cast it again once it runs out. Lower Resist also lays D2's curse and overlay on the one struck
//    (a charge's, the nearest) and those within its reach (curseLowerResist, HOR-9471), as her hireling's does; her
//    passive stays what lowers their resistances. Enchant and Venom do what D2's do too, whatever her class
//    (attackPassives, HOR-4025): D2's fire on each of her attacks (Player.gearEnchantFire) and D2's poison on each
//    weapon blow (Player.venomPoison), at the item's D2 level. The passives alone were the Sorceress's fire skills' +%
//    and the Assassin's claws' poison, so Lava Gout did nothing on a Paladin.
//  - Fade from gear wears D2's Fade overlay on whoever has it, the hero of any class and her mercenary (wearStates,
//    HOR-6468), as D2 draws a state's overlay on any unit: the Assassin's update drew it on her alone.
//  - A proc's or a charge's level is the item's D2 level: they don't take +skills, as D2's don't, nor synergies (the hero
//    has no hard points in another class's skill). D2's skills go to 20 hard points and this game's to their maxLevel (8
//    for a base skill, 1 for an evolution, 5 for an aura), so the item's level counts that share of them, never past the
//    maxLevel (gearHooks.ts gearLevel, HOR-3711). What a damage evolution or a base skill past D2's 20 deals goes by
//    D2's columns at the item's level instead (castAt, d2Damage.ts d2LevelScale, HOR-5261).
//  - An aura's level is the worn items' summed D2 level (items.ts applyGear), past 20 too: D2 1.14d adds every item's
//    item_aura into the wearer's and casts the aura at that total (HOR-6127: two Phoenixes' Redemption is level 30). An
//    aura's level here runs past its 5 as his own does with +skills, so it takes gameLevel's share uncapped.
//  - Whatever casts it, a gear skill is D2's skill at the item's level and only that skill (the owner, 1 Nov, HOR-5261):
//    none of the hero's options (skillMods.ts modOf, gearHooks.ts castingFromGear), and none of what an evolution of ours
//    carries from its base (the Druid's spirits' Oak Sage life, Battle Orders' Shout, Revive's skeletons), which the
//    kits leave out at gearHooks.ts gearD2Level. None of the build's synergies either, but her own class's line's damage
//    ones above: another class's skill, a proc and a charge take none, and no synergy raises a gear skill's life,
//    defence, absorb, Attack Rating or summon (tests/gearLineSynergies.test.ts).
import { sumState } from './checksum.ts';
import { modOf } from './skillMods.ts';
import { simRandom } from './simRandom.ts';
import { castShare } from './fcr.ts';
import { curse, updateAfflictions } from './afflictions.ts';
import { skillCast } from './audio.ts';
import { CLASS_PASSIVES, kitFor, ROSTER, type Kit, type PassiveId, type SkillId } from './classes/index.ts';
import type { PassiveDef } from './classes/kit.ts';
import { gearAuraArt, wearAuras, wearIdleAuras } from './classes/paladin.ts';
import { RidingOverlay } from './classes/upkeep.ts';
import { lowerResistD2, lowerResistRadius } from './classes/necromancer.ts';
import { enemiesWithin, isTarget, nearestEnemies, noteLowering } from './combat.ts';
import {
  enchantFire,
  D2_LEVELS,
  GEAR_AURAS,
  GEAR_PASSIVES,
  GEAR_ONLY_SKILLS,
  GEAR_REST,
  PASSIVE_UPKEEP,
  RESTED,
  MARKS,
  MARK_SECONDS,
  markMods,
  VENOM_SECONDS,
  venomDose,
  gameLevel,
  gearLevel,
  gearSource,
  procRest,
  runCharges,
  useProcRoll,
  type ProcTrigger,
} from './gearHooks.ts';
import { applyGear, gearEnchantAdds, modLineText, modTotals, type StatTotals } from './items.ts';
import { holdsForm } from './classes/druid.ts';
import { keepGearLife } from './life.ts';
import { updateMinions } from './minions.ts';
import { classOfSkill, holdsSkill, partSynergies, skillLevelBonus, SKILLS, softScale, synergyBonus, weaponSynergy, type Learned } from './skills.ts';
import { d2LevelScale, hasD2Columns } from './classes/d2Damage.ts';
import type { Item } from './items.ts';
import type { Element, Enemy, Player, World } from './types.ts';
// After the classes' kits: firestorm.ts reads the Sorceress's Fire Wall, whose module the kits load in their order.
import { castFirestorm } from './firestorm.ts';

type Trigger = 'hit' | 'attack' | 'struck' | 'kill' | 'death' | 'levelup';
const TRIGGERS: readonly string[] = ['hit', 'attack', 'struck', 'kill', 'death', 'levelup'] satisfies Trigger[];

/** A kit's skill, or a passive gear gives for a while (GEAR_PASSIVES). */
type GearCast = SkillId | string;

interface Proc {
  stat: string;
  trigger: Trigger;
  id: GearCast;
  level: number;
  /** Percent. */
  chance: number;
}

interface Charge {
  stat: string;
  id: GearCast;
  level: number;
  /** Infinity for an oskill's. */
  charges: number;
  /**
   * An oskill's: `level` is this game's, the line's N (HOR-4792), which the hero's +all skills raise, as D2's
   * (D2Skills.cpp SKILLS_GetBonusSkillLevel).
   */
  oskill?: true;
  /**
   * Her own class's skill a "+N to <skill>" gives her while she holds neither it nor an evolution of it (HOR-4537):
   * `level` is this game's, the gear's levels on it (Player.skillLevels), which her +all skills raise as an oskill's.
   */
  own?: true;
}

/** What the hero's gear casts, read from Player.gearSkills. */
interface GearSkills {
  procs: Proc[];
  charges: Charge[];
  /** Aura levels, this game's, by the Paladin's aura id. */
  auras: Partial<Record<string, number>>;
  /** The same auras' D2 levels, the item's own (Infinity's 12): what their D2 radius goes by (HOR-5196). */
  auraD2: Partial<Record<string, number>>;
  /** Another class's passives the gear's oskills give her, this game's levels. */
  passives: Partial<Record<string, number>>;
  /** Other classes whose skills these are: their update runs while the hero has them. */
  borrowed: Kit[];
  /**
   * The left hand's procs' skills (Player.leftHand, HOR-4644): they roll only on its blows (strikes.ts asLeftHand), but
   * their kits run and their art loads all the while, as the right hand's do.
   */
  lefty: SkillId[];
}


const parsed = new WeakMap<object, GearSkills>();
const NONE: GearSkills = { procs: [], charges: [], auras: {}, auraD2: {}, passives: {}, borrowed: [], lefty: [] };

/** The hero's gear skills, read once for each set of them (items.ts applyGear makes a new set on each change). */
function gearSkillsOf(player: Player): GearSkills {
  const held = player.gearSkills;
  if (!held) return NONE;
  let skills = parsed.get(held);
  if (skills) return skills;
  skills = { procs: [], charges: [], auras: {}, auraD2: {}, passives: {}, borrowed: [], lefty: [] };
  const owners = new Set<Kit | undefined>();
  const known = (id: string): id is SkillId => Object.hasOwn(SKILLS, id);
  const castable = (id: string) => known(id) || (Object.hasOwn(GEAR_PASSIVES, id) && Object.hasOwn(CLASS_PASSIVES, id)) || GEAR_ONLY_SKILLS.has(id);
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  for (const [stat, value] of Object.entries(held)) {
    if (!value || value <= 0) continue;
    const [kind, a, b, c] = stat.split(':');
    if (kind === 'proc' && castable(b) && TRIGGERS.includes(a)) {
      skills.procs.push({ stat, trigger: a as Trigger, id: b, level: Number(c) || 1, chance: value });
      if (known(b)) owners.add(ownerOf(b));
    } else if (kind === 'charge' && castable(a)) {
      skills.charges.push({ stat, id: a, level: Number(b) || 1, charges: value });
      if (known(a)) owners.add(ownerOf(a));
    } else if (kind === 'aura' && GEAR_AURAS.has(a) && Object.hasOwn(passives, a)) {
      skills.auras[a] = gameLevel(value, passives[a].maxLevel);
      skills.auraD2[a] = value;
    } else if (kind === 'oskill' && known(a) && ownerOf(a)?.id !== player.cls) {
      // Another class's skill: cast at the oskill's levels, a charge that never runs out. Her own class's is levels.
      skills.charges.push({ stat, id: a, level: value, charges: Infinity, oskill: true });
      owners.add(ownerOf(a));
    } else if (kind === 'oskill' && Object.hasOwn(passives, a) && !Object.hasOwn(kitFor(player.cls)?.passives ?? {}, a)) {
      skills.passives[a] = value;
    }
  }
  // Her own class's skill or passive that a "+N to <skill>" names (Player.skillLevels: the class-only line's and an
  // oskill's), learned or not, as D2's adds it to her with no points in it (HOR-4537: Trang-Oul's Fire
  // Ball on a Sorceress). The gear casts a skill she doesn't hold (updateGearSkills); a passive she has at those levels
  // while she wears it, her own above them once she's learned it (upgrades.ts syncPassives).
  const kit = kitFor(player.cls);
  for (const [id, value] of Object.entries(player.skillLevels ?? {})) {
    if (!kit || !value || value <= 0) continue;
    if (Object.hasOwn(kit.skills, id)) skills.charges.push({ stat: `own:${id}`, id, level: value, charges: Infinity, own: true });
    else if (Object.hasOwn(kit.passives, id) && Object.hasOwn(passives, id)) skills.passives[id] = Math.max(skills.passives[id] ?? 0, value);
  }
  // The left hand's procs' kits (GearSkills.lefty).
  for (const stat of Object.keys(player.leftHand?.procs ?? {})) {
    const [kind, a, b] = stat.split(':');
    if (kind !== 'proc' || !known(b) || !TRIGGERS.includes(a) || skills.lefty.includes(b)) continue;
    skills.lefty.push(b);
    owners.add(ownerOf(b));
  }
  // A passive or an aura whose work runs in its class's update has it run too (Slow Missiles' in the Amazon's,
  // Redemption's healing in the Paladin's: HOR-6329, Phoenix's healed a Sorceress nothing).
  const given = [...skills.procs.map((p) => p.id), ...skills.charges.map((c) => c.id), ...Object.keys(skills.passives), ...Object.keys(skills.auras)];
  for (const id of given) if (PASSIVE_UPKEEP.has(id)) owners.add(passiveOwner(id));
  skills.borrowed = [...owners].filter((kit): kit is Kit => !!kit && kit.id !== player.cls);
  parsed.set(held, skills);
  return skills;
}

/**
 * One skill of the hero's gear as the character screen's "From your gear" block says it (HOR-9013, statPages.ts): its
 * name, what it is, as a line with the level's place `#` (lang/: "Aura, level #"), and the level it works at here.
 */
export interface GearSkillLine {
  name: string;
  value: 'Aura, level #' | 'Level #' | 'Charges, level #' | 'Chance to cast, level #';
  level: number;
}

/**
 * The levels the hero's gear's skills work at (HOR-9013, the owner, 3 Dec: "ok"; a player, 29 Nov, found nowhere
 * that says it), as gearSkillsOf reads them and castAt and holdPassives cast
 * them: an aura at its items' D2 levels added, this game's (HOR-6127), which +skills don't raise; another class's skill
 * or passive at its levels and her +all skills; her own class's "+N to <skill>" at N and her +all skills while she hasn't
 * learned it (`held`), on her own skill's level and every +skills of hers once she has (skills.ts skillLevelBonus); a
 * charge and a chance to cast at their item's level (castLevel). Each once, at the highest it comes at, auras first.
 */
export function gearSkillLines(player: Player, held?: readonly { id: string; level: number }[]): GearSkillLine[] {
  const skills = gearSkillsOf(player);
  const all = Math.max(0, player.allSkills);
  const lines = new Map<string, GearSkillLine>();
  const say = (id: string, value: GearSkillLine['value'], level: number) => {
    const name = Object.hasOwn(SKILLS, id) ? SKILLS[id as SkillId].name : Object.hasOwn(CLASS_PASSIVES, id) ? CLASS_PASSIVES[id as keyof typeof CLASS_PASSIVES].name : null;
    if (!name) return;
    const key = `${value} ${id}`;
    if ((lines.get(key)?.level ?? 0) < level) lines.set(key, { name, value, level });
  };
  for (const [id, level] of Object.entries(skills.auras)) if (level) say(id, 'Aura, level #', level);
  for (const c of skills.charges) {
    if (!Object.hasOwn(SKILLS, c.id)) continue;
    const def = SKILLS[c.id as SkillId];
    const mine = c.own ? held?.find((s) => s.id === c.id) : undefined;
    if (mine) say(c.id, 'Level #', mine.level + skillLevelBonus(player, def, c.id));
    else if (c.own || c.oskill) say(c.id, 'Level #', c.level + all);
    else say(c.id, 'Charges, level #', castLevel(def, c.level));
  }
  for (const [id, level] of Object.entries(skills.passives)) if (level) say(id, 'Level #', level + all);
  for (const proc of skills.procs) if (Object.hasOwn(SKILLS, proc.id)) say(proc.id, 'Chance to cast, level #', castLevel(SKILLS[proc.id as SkillId], proc.level));
  return [...lines.values()];
}

/** Each skill's kit, gathered on first use. */
let kits: Map<string, Kit> | null = null;

/** The kit whose skill this is. */
function ownerOf(id: SkillId): Kit | undefined {
  kits ??= new Map(
    ROSTER.flatMap(({ id: cls }) => {
      const kit = kitFor(cls);
      return kit ? Object.keys(kit.skills).map((skill) => [skill, kit] as const) : [];
    }),
  );
  return kits.get(id);
}

/** The kit whose passive this is. */
function passiveOwner(id: string): Kit | undefined {
  return ROSTER.map(({ id: cls }) => kitFor(cls)).find((kit) => kit && Object.hasOwn(kit.passives, id)) ?? undefined;
}

/** The skills the hero's gear casts (procs and charges) with their kits, for their art and sounds (classes/art.ts borrow). */
export function gearSkillKits(player: Player): [Kit, SkillId][] {
  const { procs, charges, lefty } = gearSkillsOf(player);
  const ids = new Set([...procs.map((p) => p.id), ...charges.map((c) => c.id), ...lefty]);
  return [...ids].flatMap((id) => {
    const kit = Object.hasOwn(SKILLS, id) ? ownerOf(id as SkillId) : undefined;
    return kit ? [[kit, id] as [Kit, SkillId]] : [];
  });
}

/** The kits of the skills a mercenary's gear procs cast, and of a passive's whose work runs in its class's update (Slow Missiles'). */
function mercProcKits(skills: GearSkills): Kit[] {
  const kits = skills.procs.flatMap((p) => {
    const kit = Object.hasOwn(SKILLS, p.id) ? ownerOf(p.id as SkillId) : PASSIVE_UPKEEP.has(p.id) ? passiveOwner(p.id) : undefined;
    return kit ? [kit] : [];
  });
  return [...kits, ...skills.lefty.flatMap((id) => ownerOf(id) ?? [])];
}

/** The skills a mercenary wearing `held` casts from his gear's procs, with their kits, for their art (Game.ts borrowGearArt). */
export function mercGearSkillKits(held: Partial<Record<string, number>>): [Kit, SkillId][] {
  const ids = new Set(Object.keys(held).flatMap((stat) => (stat.startsWith('proc:') && held[stat]! > 0 ? [stat.split(':')[2]] : [])));
  return [...ids].flatMap((id) => {
    const kit = Object.hasOwn(SKILLS, id) ? ownerOf(id as SkillId) : undefined;
    return kit ? [[kit, id as SkillId] as [Kit, SkillId]] : [];
  });
}

/**
 * Casts the procs the mercenary's gear rolled this frame, from him: Game.ts calls it in merc.ts actAs, after the frame's
 * hits. One whose art is still loading is lost, as the hero's are.
 */
export function castMercProcs(world: World, ready: (id: SkillId) => boolean = () => true) {
  const s = mercProcs.get(world.player);
  if (s) {
    for (const { id, level, target } of s.queue.splice(0)) {
      if (!Object.hasOwn(SKILLS, id)) mercPassive(world, id, level, target);
      else if (ready(id as SkillId)) castProc(world, id, level, target);
    }
  }
  const casts = mercCasts.get(world.player);
  if (!casts) return;
  attackPassives(world.player, casts, world.time);
  mercBody(world.player, casts, world.time);
}

/**
 * What a passive here his gear's proc cast does from him (HOR-4025), as D2's does from a hireling: Lower Resist curses
 * every monster within D2's reach of the one struck or striking (else the nearest; necromancer.ts lowerResistRadius),
 * D2's Lower Resist at the item's level on their fire, cold, lightning and poison for D2's length (Enemy.lowered.resist, combat.ts resistance), as a curse does, not on one D2 leaves
 * uncursed; Enchant and Venom go on his own blows for their length (attackPassives); Fade, Bone Armor and Cyclone Armor
 * on his body (mercBody, HOR-4479). Slow Missiles slows every monster's missiles here, the Amazon's passive, so his is
 * hers as her gear's would be (givePassive). Medusa's Gaze and Treachery on him did nothing.
 */
function mercPassive(world: World, id: string, d2: number, target?: Enemy) {
  // Metamorphosis's marks (MARKS) ask a form, which he never takes: nothing, as D2's from a hireling.
  if (!Object.hasOwn(GEAR_PASSIVES, id)) return;
  if (id === 'slowMissiles') {
    // His own record (State.lent): her gear's goes with her item (dropGearCurses, HOR-8237), his whatever she wears.
    givePassive(world, stateOf(world).lent, id, d2);
    return;
  }
  const until = world.time + GEAR_PASSIVES[id](d2);
  if (id === 'lowerResist') {
    curseLowerResist(world, d2, until, target, true);
    return;
  }
  let casts = mercCasts.get(world.player);
  if (!casts) mercCasts.set(world.player, (casts = new Map()));
  const held = casts.get(id);
  const running = held && world.time < held.until;
  casts.set(id, { d2: running ? Math.max(held.d2, d2) : d2, until: running ? Math.max(held.until, until) : until });
}

/**
 * D2's Lower Resist curse a gear's proc or charge casts at D2 level `d2` until `until`, hers or her mercenary's: on every
 * monster within D2's reach (necromancer.ts lowerResistRadius) of `target`, the one struck or striking, else the nearest
 * within CURSE_REACH, each with D2's overlay for as long as it holds (HOR-5980, HOR-9193; hers, HOR-9471: it cursed none).
 * His lowers their resistances (`lower`); hers is the overlay alone, as her passive already lowers every monster's by as
 * much for as long (givePassive), and a lowering on them too would count twice in combat.ts canHurt (dealt.curse and
 * her own Lower Resist both taken off).
 */
function curseLowerResist(world: World, d2: number, until: number, target: Enemy | undefined, lower: boolean) {
  const mark = target && isTarget(target) ? target : nearestEnemies(world, 1, CURSE_REACH)[0];
  if (!mark || !isTarget(mark)) return;
  for (const e of new Set([mark, ...enemiesWithin(world, mark.x, mark.y, lowerResistRadius(d2))])) {
    const ends = lower ? lowerResistOn(world, e, d2, until).until : until;
    curse(world, e, 0, ends - world.time, LOWER_RESIST_OVERLAY);
  }
}

/** Lower Resist's elements, each by `by`. */
const lowerings = (by: number): Partial<Record<Element, number>> => ({ fire: by, cold: by, lightning: by, poison: by });

/**
 * D2's Lower Resist at D2 level `d2` cursed on `e` until `until` (Enemy.lowered.resist, combat.ts resistance): one
 * Lower Resist on it, the stronger and the longer where it has one already. Returns what it has now.
 */
function lowerResistOn(world: World, e: Enemy, d2: number, until: number) {
  const by = lowerResistD2(d2);
  const held = e.lowered?.resist;
  const running = held && held.until > world.time;
  const lowering = { by: lowerings(running ? Math.max(by, held.by.fire ?? 0) : by), until: running ? Math.max(held.until, until) : until };
  (e.lowered ??= {}).resist = lowering;
  // What a Terror tier's boss reads of the elites she can hurt (HOR-3409, combat.ts canHurt).
  noteLowering(world, 'curse', lowering.by);
  return lowering;
}

/**
 * The passives here that are a curse on monsters in D2, which her gear's procs and charges give her as a passive on
 * every monster (GEAR_PASSIVES): Lower Resist and Slow Missiles. The mercenary's Slow Missiles on her is held apart
 * (State.lent) and keeps the buff's rule.
 */
const GEAR_CURSES: ReadonlySet<string> = new Set(['lowerResist', 'slowMissiles']);

/** Whether an item she wears now casts `id`: a proc or a charge of it, in either hand (Player.leftHand). */
function castsNow(player: Player, skills: GearSkills, id: string) {
  if (skills.procs.some((p) => p.id === id) || skills.charges.some((c) => c.id === id)) return true;
  return Object.keys(player.leftHand?.procs ?? {}).some((stat) => stat.split(':')[2] === id);
}

/**
 * A curse her gear gave her as a passive (GEAR_CURSES) goes with the item (HOR-8120): Plague taken off left her Lower
 * Resist on every monster for the rest of its 42 s, the character screen's damage still raised; Peace taken off, her
 * Slow Missiles for the rest of its 36 s (HOR-8237). D2's is a curse on the monsters, none of it hers: here the
 * monsters on the field as it comes off keep it to its end, as D2's cursed ones do, and one that comes after has none.
 * A buff (Fade, Enchant) runs out on its own clock, the item off or not.
 */
function dropGearCurses(world: World, s: State, skills: GearSkills) {
  for (const [id, held] of s.passives) {
    if (!GEAR_CURSES.has(id) || castsNow(world.player, skills, id)) continue;
    s.passives.delete(id);
    if (world.time >= held.until) continue;
    // No overlay on those she never struck: D2's curse is on those it reached, which keep theirs (curseLowerResist).
    for (const e of world.enemies) {
      if (e.dead || e.rank === 'breakable') continue;
      if (id === 'lowerResist') lowerResistOn(world, e, held.d2, held.until);
      else slowMissilesOn(world, e, held.level, held.until);
    }
  }
}

/**
 * Slow Missiles at this game's `level` cursed on `e` until `until` (Enemy.missilesSlowed, amazon.ts slowMissiles): the
 * higher and the longer where it has one already.
 */
function slowMissilesOn(world: World, e: Enemy, level: number, until: number) {
  const held = e.missilesSlowed;
  const running = held && held.until > world.time;
  e.missilesSlowed = { level: running ? Math.max(held.level, level) : level, until: running ? Math.max(held.until, until) : until };
}

/**
 * D2's Enchant and Venom on `p`'s attacks while one her gear cast runs (HOR-4025, gearHooks.ts enchantFire, venomDose),
 * at the item's D2 level, whatever her class: Enchant's fire on each attack, Venom's poison on each weapon blow. Off
 * once they've run out.
 */
function attackPassives(p: Player, held: ReadonlyMap<string, Cast>, now: number) {
  const level = (id: string) => {
    const cast = held.get(id);
    return cast && now < cast.until ? cast.d2 : 0;
  };
  const enchant = level('enchant');
  const fire = enchant ? enchantFire(enchant) : 0;
  if ((p.gearEnchantFire ?? 0) !== fire) gearEnchantAdds(p, fire);
  const venom = level('venom');
  const dose = venom ? venomDose(venom) : 0;
  if ((p.venomPoison?.dose ?? 0) !== dose) p.venomPoison = dose ? { dose, seconds: VENOM_SECONDS } : undefined;
}

/**
 * Fade, Bone Armor and Cyclone Armor his gear's procs cast on the mercenary (HOR-4479), at the item's level here for
 * D2's length, as syncPassives puts hers on her (Player.passiveLevels, which Bone Armor's bone reads). His resistances,
 * Defense and the rest are set whole as his level, gear or wares change (merc.ts setMercLevel), which takes these off
 * first and puts them back after (liftMercBody, layMercBody). Treachery's Fade on him did nothing.
 */
function mercBody(p: Player, held: ReadonlyMap<string, Cast>, now: number) {
  const applied = (p.passiveLevels ??= {});
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  const d2: Record<string, number> = {};
  for (const id of MERC_BODY) {
    const cast = held.get(id);
    const to = cast && now < cast.until ? gearLevel(cast.d2, passives[id].maxLevel) : 0;
    // The item's D2 level, for what goes by D2's (HOR-5261: Cyclone Armor's absorb).
    if (to > 0) d2[id] = cast!.d2;
    const from = applied[id] ?? 0;
    if (to !== from) passives[id].apply(p, to, from);
    if (to > 0) applied[id] = to;
    else delete applied[id];
  }
  p.gearPassiveD2 = Object.keys(d2).length ? d2 : undefined;
}

/** Takes what mercBody put on the mercenary off him, for setMercLevel to set him whole: the levels to lay back. */
export function liftMercBody(p: Player): Partial<Record<string, number>> {
  const lifted: Partial<Record<string, number>> = {};
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  for (const id of MERC_BODY) {
    const level = p.passiveLevels?.[id];
    if (!level) continue;
    passives[id].apply(p, 0, level);
    lifted[id] = level;
  }
  return lifted;
}

/** Puts back what liftMercBody took off him. */
export function layMercBody(p: Player, lifted: Partial<Record<string, number>>) {
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  for (const [id, level] of Object.entries(lifted)) if (level) passives[id].apply(p, level, 0);
}

/** What mercBody adds to the mercenary's resistances now (Fade's, Cyclone Armor's), for his panel's (Game.ts mercViewOf). */
export function mercBodyResist(p: Player): Partial<Record<Element, number>> {
  if (!MERC_BODY.some((id) => p.passiveLevels?.[id])) return {};
  const on = { ...p.resist };
  const lifted = liftMercBody(p);
  const off = { ...p.resist };
  layMercBody(p, lifted);
  return Object.fromEntries(Object.entries(on).map(([element, r]) => [element, r - (off[element as Element] ?? 0)]));
}

/**
 * The mercenary has fallen (merc.ts castMercGear): the procs he rolled are dropped, never cast once he's revived, and
 * what they cast on him ends, as D2's buffs end with a hireling's death (HOR-4479).
 */
export function dropMercProcs(merc: Player) {
  mercProcs.get(merc)?.queue.splice(0);
  const casts = mercCasts.get(merc);
  if (!casts?.size) return;
  casts.clear();
  attackPassives(merc, casts, 0);
  mercBody(merc, casts, 0);
}

/**
 * D2's states.txt overlay of a passive here that gear casts and whose look its class draws on the class's own hero alone
 * (HOR-6468): Fade's, which the Assassin's update draws on her (classes/assassin.ts drawOverlays).
 */
const STATE_OVERLAYS: Readonly<Record<string, string>> = { fade: 'fade' };

/** How opaque a state's overlay draws, as the Assassin's own Fade (classes/assassin.ts drawOverlays). */
const STATE_ALPHA = 0.6;

/**
 * The state overlays the gear in `stats` (a hero's Player.gearSkills, a mercenary's gear totals) casts, for a hero of
 * any class to load (Game.ts borrowGearArt, HOR-6468): Treachery's Fade.
 */
export function gearStateMissiles(stats: Readonly<Partial<Record<string, number>>>): string[] {
  const names = new Set<string>();
  for (const [stat, value] of Object.entries(stats)) {
    if (!value || value <= 0) continue;
    const [kind, a, b] = stat.split(':');
    const id = kind === 'proc' ? b : kind === 'charge' || kind === 'oskill' ? a : undefined;
    if (id && Object.hasOwn(STATE_OVERLAYS, id)) names.add(STATE_OVERLAYS[id]);
  }
  return [...names];
}

/** Each run's state overlays on the hero and her mercenary (wearStates). */
const stateSlots = new WeakMap<World, Map<Player, RidingOverlay>>();

/**
 * D2's overlay of each state gear put on the hero or her mercenary (STATE_OVERLAYS), on them while it runs, as D2 draws
 * a state's overlay on whichever unit has it (HOR-6468: a Barbarian's and a mercenary's Fade from Treachery ran unseen,
 * and read as doing nothing). The Assassin's own update draws hers. The two at once take the first.
 */
function wearStates(world: World, dt: number) {
  const hero = world.player;
  showState(world, hero, hero.cls !== 'assassin' && hero.life > 0, dt);
  const merc = world.merc;
  if (merc) showState(world, merc.player, merc.standing && merc.player.life > 0, dt);
}

function showState(world: World, p: Player, up: boolean, dt: number) {
  const name = up ? Object.keys(STATE_OVERLAYS).find((id) => p.passiveLevels?.[id]) : undefined;
  let slots = stateSlots.get(world);
  let slot = slots?.get(p);
  if (!name && !slot) return;
  if (!slots) stateSlots.set(world, (slots = new Map()));
  if (!slot) slots.set(p, (slot = new RidingOverlay(world)));
  slot.update(name ? STATE_OVERLAYS[name] : null, p.x, p.y, dt, true, STATE_ALPHA);
}

/** The art the gear's auras draw, for a class that doesn't draw them itself. */
export function gearAuraMissiles(player: Player): string[] {
  return Object.keys(gearSkillsOf(player).auras).flatMap(gearAuraArt);
}

/** The auras `player`'s gear bears, this game's levels by the Paladin's aura id: a mercenary's too (merc.ts, HOR-3549). */
export const gearAuraLevels = (player: Player): Readonly<Partial<Record<string, number>>> => gearSkillsOf(player).auras;
/** The same auras' D2 levels, the items' own, for their D2 radius (HOR-5196). */
export const gearAuraD2Levels = (player: Player): Readonly<Partial<Record<string, number>>> => gearSkillsOf(player).auraD2;

/**
 * Her gear's auras on a hero no run's frame wears them on (classes/paladin.ts wearIdleAuras, HOR-4454): the camp's, the
 * one between runs, one whose gear the character screen previews. Returns what puts the ones she wore back.
 */
export const wearGearAuras = (player: Player) => wearIdleAuras(player, gearSkillsOf(player).auras, gearSkillsOf(player).auraD2);

/** Procs rolled this frame, cast after its hits (with the monster struck or striking, where there was one), and when each may roll again. */
interface Procs {
  queue: { id: GearCast; level: number; target?: Enemy }[];
  ready: Map<string, number>;
}

/** A passive gear cast, running: the item's D2 level and until when. */
interface Cast {
  d2: number;
  until: number;
}

/** The passives a mercenary's gear procs cast (HOR-4025, HOR-4479), and what each does from him (mercPassive). */
const MERC_PASSIVES: ReadonlySet<string> = new Set(['lowerResist', 'enchant', 'venom', 'fade', 'boneArmor', 'cycloneArmor', 'slowMissiles']);

/** Those that go on his body (mercBody). */
const MERC_BODY = ['fade', 'boneArmor', 'cycloneArmor'];

/** Each run's mercenary's Enchant, Venom, Fade, Bone Armor and Cyclone Armor his gear cast, running (mercPassive). */
const mercCasts = new WeakMap<Player, Map<string, Cast>>();

/**
 * How near the caster a monster a gear's Lower Resist curses stands when no monster is named (a hit taken from afar, a
 * kill, a charge): the nearest within it. D2's curses the one struck or striking.
 */
const CURSE_REACH = 300;

/** D2's Lower Resist overlay (overlay.txt curselowerresist), over a monster a gear's Lower Resist curses (HOR-5980). */
const LOWER_RESIST_OVERLAY = 'curselowerresist';

/**
 * The curse overlays the hero's own gear lays (curseLowerResist: a Lower Resist proc's or charge's, either hand), for
 * her run to load (Game.ts borrowGearArt, HOR-9471): no class loads it, the Necromancer's Lower Resist being a passive here.
 */
export function gearCurseOverlays(player: Player): string[] {
  return player.gearSkills && castsNow(player, gearSkillsOf(player), 'lowerResist') ? [LOWER_RESIST_OVERLAY] : [];
}

/**
 * The curse overlays a mercenary wearing `held` lays from his gear's passives, for their art (Game.ts borrowGearArt):
 * Lower Resist's, whose art no class loads (the Necromancer's is a passive here, on every monster with none).
 */
export function gearCurseArt(held: Partial<Record<string, number>>): string[] {
  return Object.keys(held).some((stat) => stat.startsWith('proc:') && held[stat]! > 0 && stat.split(':')[2] === 'lowerResist') ? [LOWER_RESIST_OVERLAY] : [];
}

/** Each run's mercenary's procs (a new run brings a new one). */
const mercProcs = new WeakMap<Player, Procs>();

interface State extends Procs {
  /** The passives her gear gave her (GEAR_PASSIVES): this game's level, the item's D2 level, and until when. */
  passives: Map<string, Given>;
  /** Those the mercenary's gear gave her (mercPassive: Slow Missiles), held apart so hers can go with her item (HOR-8237). */
  lent: Map<string, Given>;
  /** The charges each charge stat of a RESTED skill has spent this run. */
  spent: Map<string, number>;
  /** The gear skills the auras were last worn from. */
  auras: GearSkills | null;
  /** The other classes whose systems ran last frame, for her gear's and her mercenary's (borrowed). */
  borrowed: Kit[];
  /** The gear skills, hers and his, `borrowed` was read from. */
  lentFrom: [GearSkills, GearSkills] | null;
  /** The classes put away whose skills' work still runs out on its own clock (Kit.windDown). */
  leaving: Kit[];
  /** Metamorphosis's marks on her (MARKS, HOR-7670): until when, the totals put on her and the level they came at (HOR-8992). */
  marks: Map<string, { until: number; totals: StatTotals; level: number }>;
}

/** A passive gear gave her: this game's level, the item's D2 level, and until when. */
interface Given {
  level: number;
  until: number;
  d2: number;
}

const states = new WeakMap<World, State>();
// The checksum's (HOR-7090): charges spent, procs' recharge and queue, the passives gear gave her; and his procs'.
sumState('gear', (world) => {
  const s = states.get(world);
  const his = world.merc ? mercProcs.get(world.merc.player) : undefined;
  return s || his ? { ready: s?.ready, spent: s?.spent, passives: s?.passives, lent: s?.lent.size ? s.lent : undefined, queue: s?.queue.map((q) => [q.id, q.level]), merc: his && { ready: his.ready, queue: his.queue.map((q) => [q.id, q.level]) } } : undefined;
});

// The hits reach rollProcs through gearHooks.ts.
useProcRoll(rollProcs);

function stateOf(world: World): State {
  let s = states.get(world);
  if (!s) states.set(world, (s = { queue: [], ready: new Map(), spent: new Map(), passives: new Map(), lent: new Map(), auras: null, borrowed: [], lentFrom: null, leaving: [], marks: new Map() }));
  return s;
}

/**
 * When the gear cast under `stat` (its charge's stat: oskill:battleCry, own:battleCry, charge:battleCry:4) is next ready,
 * undefined if it never cast this run. Kept by stat whatever she wears (Game.ts swapWeaponSet), so it reads set II's
 * while set I is on (Game.ts autoSwapTurn, HOR-6746). Read, never made (HOR-8019): the state is in the world's checksum.
 */
export function gearReadyAt(world: World, stat: string): number | undefined {
  return states.get(world)?.ready.get(stat);
}

/**
 * When the passive gear's charges or procs cast on her (GEAR_PASSIVES: Enchant, Fade, Bone Armor...) runs out, -Infinity
 * if none is on her: it runs on its own clock once the item is off (holdPassives), so AUTO SWAP renews it (Game.ts
 * autoSwapTurn, HOR-6746). Read, never made, as gearReadyAt.
 */
export function gearPassiveEnds(world: World, id: string): number {
  return states.get(world)?.passives.get(id)?.until ?? -Infinity;
}

/** A skill the hero's gear casts on its own, as the skill strip shows it (HOR-4539). */
export interface GearCastView {
  id: SkillId;
  /** This game's level the item casts it at. */
  level: number;
  /** Her +all skills on top, an oskill's. */
  bonus: number;
  /** Share of its recharge still to wait: 1 just cast, 0 ready. */
  cooldown: number;
  rested: boolean;
  /** Another class's skill, which may do otherwise from her (SkillDef.lentDescribe). */
  lent: boolean;
  /** The D2 level it casts at (SkillDef.gearDescribe, HOR-5261): a charge's own, a "+N to <skill>" line's N and her +all skills. */
  d2: number;
  /** A "+N to <skill>" line's, cast as the skill learned at this game's levels (HOR-5884): its hover the skill's own. */
  line?: true;
}

/**
 * The skills her gear casts on its own (HOR-4539): its charges', other classes' oskills' and her own class's she hasn't
 * learned (HOR-4537), once a skill at the highest level it's cast at, for the skill strip, where the player rests them.
 * A passive's charge (Enchant, Fade) and a proc, which casts on a blow, aren't among them.
 */
export function gearCasts(world: World): GearCastView[] {
  const { player } = world;
  // Read, never made (HOR-8019): the strip draws on the page alone, before the act's first tick too, and the state is in
  // the world's checksum; the simulation makes it at its first step.
  const ready = states.get(world)?.ready;
  const byId = new Map<SkillId, GearCastView>();
  for (const c of gearSkillsOf(player).charges) {
    if (!Object.hasOwn(SKILLS, c.id)) continue;
    // Her own class's skill she has learned since is levels on hers, cast as hers (HOR-4537).
    if (c.own && holdsSkill(world.held, c.id)) continue;
    const id = c.id as SkillId;
    const def = SKILLS[id];
    const line = !!(c.oskill || c.own);
    const level = castLevel(def, c.level, line);
    const bonus = line ? Math.max(0, player.allSkills) : 0;
    const full = gearRecharge(player, c, castAt(player, id, c.level, line).hard);
    const cooldown = full > 0 ? Math.min(1, Math.max(0, ((ready?.get(c.stat) ?? 0) - world.time) / full)) : 0;
    const d2 = line ? c.level + bonus : c.level;
    // The highest it's cast at, and of two charges at one level here the higher item's (HOR-5811: Heart of the Oak's
    // level 4 Oak Sage and Nature's Peace's 5 are both 2 here; its spirit counts the 5).
    const was = byId.get(id);
    if (was && (was.level + was.bonus > level + bonus || (was.level + was.bonus === level + bonus && was.d2 >= d2))) continue;
    byId.set(id, { id, level, bonus, cooldown, rested: !!player.restedGear?.includes(id), lent: ownerOf(id)?.id !== player.cls, d2, ...(line && { line: true as const }) });
  }
  return [...byId.values()];
}

/**
 * Her own class's skills a "+N to <skill>" line gives her, unlearned (gearCasts' `line`, not lent), which the skill tree
 * lights in blue (HOR-9296, the owner: "if you 'have' the skill it should 'be blue'"). The camp's tree too (HOR-9327: a
 * Mosaic's +1 to Cobra Strike stayed grey there), where the strip's gear row stays empty.
 */
export function treeLines(world: World): GearCastView[] {
  return gearCasts(world).filter((cast) => cast.line && !cast.lent);
}

/**
 * Her own class's passives a "+N to <passive>" line gives her, as the skill tree lights them in blue (HOR-9544: a
 * Warlock's +Demonic Mastery worked, three Goatmen out, while its icon stayed grey and its hover said "Not learned"). At
 * the level holdPassives gives her while she wears it, the line's N and her +all skills, all of it gear's (`bonus`),
 * none learned. The tree takes one only where she hasn't learned it: then her own slot says it, her line on top.
 */
export function treePassives(world: World): { id: PassiveId; level: number; bonus: number }[] {
  const { player } = world;
  const kit = kitFor(player.cls);
  if (!kit) return [];
  const all = Math.max(0, player.allSkills);
  return Object.entries(gearSkillsOf(player).passives)
    .filter(([id, level]) => !!level && Object.hasOwn(kit.passives, id))
    .map(([id, level]) => ({ id: id as PassiveId, level: 0, bonus: level! + all }));
}

/**
 * The buffs her gear casts on her that the HUD's buff row shows (HOR-9010: Demon Limb's Enchant, Metamorphosis's Mark of
 * the Bear and Last Wish's Fade ran with nothing to say they were on), each with the D2 skill whose icon it wears
 * (ui.json skillIcons, by D2's name). D2 1.14 draws no state icons, so each wears the skill that casts it, as the debuff
 * row does (debuffs.ts): the passives the icon the skill strip shows for them (ui.ts ICONS). Metamorphosis's marks,
 * D2R's skills with no icon in 1.14, wear their form's, Werebear's and Werewolf's (skills.txt Wearbear, Wearwolf), as
 * the Druid's strip shows them; `name` is D2R's. Lower Resist and Slow Missiles are curses on monsters, not hers.
 */
export const GEAR_BUFFS: Readonly<Record<string, { icon: string; name?: string }>> = {
  enchant: { icon: 'Enchant' },
  venom: { icon: 'Venom' },
  fade: { icon: 'Fade' },
  quickness: { icon: 'Quickness' },
  boneArmor: { icon: 'Bone Armor' },
  cycloneArmor: { icon: 'Cyclone Armor' },
  markOfTheBear: { icon: 'Wearbear', name: 'Mark of the Bear' },
  markOfTheWolf: { icon: 'Wearwolf', name: 'Mark of the Wolf' },
};

/** A buff her gear cast on her, as the HUD's buff row shows it (gearBuffs). */
export interface GearBuffView {
  id: string;
  /** The D2 skill whose icon it wears (GEAR_BUFFS). */
  icon: string;
  /** Its name, in D2's words. */
  name: string;
  /** What it gives, the lines under its name: a passive's D2 level ("Level 23"), a mark's stats as an item box words them. */
  lines: string[];
  /** Seconds left. */
  left: number;
}

/**
 * The buffs her gear's procs and charges cast on her now (GEAR_BUFFS), the one that lasts longest first, for the HUD's
 * buff row (HOR-9010); none, an empty row. Read, never made, as gearCasts: asked every frame, and most frames she
 * carries none.
 */
export function gearBuffs(world: World): GearBuffView[] {
  const s = states.get(world);
  if (!s || (!s.passives.size && !s.marks.size)) return [];
  const out: GearBuffView[] = [];
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  for (const [id, { until, d2 }] of s.passives) {
    const left = until - world.time;
    if (left > 0 && Object.hasOwn(GEAR_BUFFS, id)) out.push({ id, icon: GEAR_BUFFS[id].icon, name: passives[id].name, lines: [`Level ${d2}`], left });
  }
  for (const [id, { until, totals }] of s.marks) {
    const left = until - world.time;
    if (left <= 0) continue;
    const lines = MARKS[id].mods.flatMap(({ stat }) => modLineText(stat, totals[stat]) ?? []);
    out.push({ id, icon: GEAR_BUFFS[id].icon, name: GEAR_BUFFS[id].name!, lines, left });
  }
  return out.length > 1 ? out.sort((x, y) => y.left - x.left) : out;
}

/** The charges the run has spent, by charge stat (HOR-3570), for its saved run (resume.ts RunCounters.charges). */
export function spentCharges(world: World): Record<string, number> {
  return Object.fromEntries(states.get(world)?.spent ?? []);
}

/**
 * A resumed run's spent charges, as its saved run kept them (HOR-3570): CONTINUE refills none. A skill's no longer
 * RESTED (HOR-3711), whose charges a run saved before spent, never runs out now.
 */
export function restoreCharges(world: World, spent: Readonly<Record<string, number>>) {
  const s = stateOf(world);
  for (const [stat, n] of Object.entries(spent)) if (RESTED.has(stat.split(':')[1])) s.spent.set(stat, n);
}

/**
 * How many of the `charges` of `stat` on `item` are left this run (HOR-3570), for its box: "(12/30 Charges)". The run
 * spends a stat's charges from the worn gear together, so what it spent falls on `worn` first, in its order, and on an
 * item not worn only what's past them. A skill's not RESTED spends none: its box reads them full, as D2's line. A
 * RESTED skill's are at most RESTED_CHARGES a run (runCharges): Eternity's 88 Revive read "(40/88 Charges)".
 */
export function chargesLeft(world: World, item: Item, worn: readonly Item[], stat: string, charges: number): number {
  const id = stat.split(':')[1];
  let spent = states.get(world)?.spent.get(stat) ?? 0;
  for (const other of worn) {
    if (other === item) break;
    spent -= Math.min(spent, runCharges(id, other.mods.reduce((sum, mod) => (mod.stat === stat ? sum + mod.value : sum), 0)));
  }
  return Math.max(0, runCharges(id, charges) - spent);
}

/**
 * Rolls the gear's procs for a blow that landed (`hit`: on striking and on attack), a hit taken (`struck`) or a kill
 * (`kill`).
 */
function rollProcs(world: World, trigger: ProcTrigger, target?: Enemy) {
  const caster = world.player;
  if (!caster.gearSkills) return;
  const { procs } = gearSkillsOf(caster);
  if (!procs.length) return;
  // The mercenary's are his own (world.player is him while he acts, merc.ts actAs): his rests, cast from him.
  const merc = !!caster.hireling;
  let s: Procs | undefined = merc ? mercProcs.get(caster) : stateOf(world);
  if (!s) mercProcs.set(caster, (s = { queue: [], ready: new Map() }));
  for (const p of procs) {
    if (p.trigger !== trigger && !(trigger === 'hit' && p.trigger === 'attack')) continue;
    if (merc && !Object.hasOwn(SKILLS, p.id) && !MERC_PASSIVES.has(p.id)) continue;
    if (world.time < (s.ready.get(p.stat) ?? 0) || simRandom() * 100 >= p.chance) continue;
    s.ready.set(p.stat, world.time + procRest(p.id));
    s.queue.push({ id: p.id, level: p.level, ...(target && { target }) });
  }
}

/**
 * Her gear's procs as her life runs out (HOR-180: Death's "100% Chance to cast level 44 Chain Lightning when you Die"):
 * rolled and cast at once where she fell, before a Resurrect brings her back or the run ends (Game.ts onLifeGone), with
 * the frame's other procs, which no frame after would cast. One whose art is still loading is lost, as any proc's.
 */
export function castDeathProcs(world: World, ready: (id: SkillId) => boolean = () => true) {
  rollProcs(world, 'death');
  const s = states.get(world);
  if (s) for (const { id, level } of s.queue.splice(0)) if (!Object.hasOwn(SKILLS, id) || ready(id as SkillId)) cast(world, id, level);
}

/**
 * Gives her a passive at the item's D2 `level` for D2's length (GEAR_PASSIVES, HOR-1028): a higher one still running
 * holds, and either way it lasts the longer. Returns when it ends.
 */
function givePassive(world: World, given: Map<string, Given>, id: string, level: number) {
  const passives: Record<string, PassiveDef> = CLASS_PASSIVES;
  const at = gearLevel(level, passives[id].maxLevel);
  const until = world.time + GEAR_PASSIVES[id](level);
  const held = given.get(id);
  const running = held && world.time < held.until;
  given.set(id, {
    level: running ? Math.max(held.level, at) : at,
    until: running ? Math.max(held.until, until) : until,
    d2: running ? Math.max(held.d2, level) : level,
  });
  return until;
}

/**
 * The passives gear gives her now, for syncPassives (Player.gearPassives): those its procs and charges cast, hers and
 * the mercenary's (State.lent), until they run out (and go), and those its oskills give while she wears it (`worn`),
 * the higher level where more than one has it.
 */
function holdPassives(world: World, s: State, skills: GearSkills) {
  if (s.passives.size) dropGearCurses(world, s, skills);
  const worn = skills.passives;
  const always = Object.keys(worn);
  if (!s.passives.size && !s.lent.size && !always.length && !world.player.gearPassives) return;
  const now: Record<string, number> = {};
  const d2: Record<string, number> = {};
  for (const given of [s.passives, s.lent]) {
    for (const [id, { level, until, d2: at }] of given) {
      if (world.time < until) {
        now[id] = Math.max(now[id] ?? 0, level);
        d2[id] = Math.max(d2[id] ?? 0, at);
      } else given.delete(id);
    }
  }
  // D2's Enchant and Venom on her attacks (HOR-4025), as well as the passive.
  attackPassives(world.player, s.passives, world.time);
  // An oskill's passive takes her +all skills, as D2's.
  for (const id of always) now[id] = Math.max(now[id] ?? 0, worn[id]! + Math.max(0, world.player.allSkills));
  const timed = s.passives.size + s.lent.size;
  world.player.gearPassives = timed || always.length ? now : undefined;
  // Their items' D2 levels, for what goes by D2's (HOR-5261: Cyclone Armor's absorb).
  world.player.gearPassiveD2 = timed ? d2 : undefined;
}

/**
 * A gear skill's level here: a proc's or a charge's D2 level's share of the skill's (gearLevel), a "+N to <skill>"
 * line's (`line`: an oskill's, her own class's) N as it is (HOR-4792).
 */
function castLevel(def: { maxLevel: number }, level: number, line = false) {
  return line ? level : gearLevel(level, def.maxLevel);
}

/**
 * How a gear skill casts. A "+N to <skill>" line (`line`: an oskill's, her own class's; the owner, 2 Nov, HOR-5884:
 * "+N gives N", this game's levels, the skill screen's, as HOR-4792 had them) at its levels, her +all skills on top
 * (`raised`); one that deals damage as a learned skill of hers casts (skills.ts updateSkills): the line's levels up to
 * the skill's max as its card's (`hard`: its recharge and count), the rest raising what it deals by her class's growth
 * (softScale), an evolution's too; one without damage of its own at all of them.
 *
 * A proc's or a charge's at its D2 level (castLevel): a damage evolution's one level dealing D2's skill at the item's D2
 * level against the evolution's, a maxed base's D2 20 (d2LevelScale, HOR-5261); a base skill's card from its first level
 * to its maximum (gearLevel), and what D2's level adds past 20, or takes off under the D2 level its first stands for (a
 * level 1 or 2 charge), on what it deals: its D2 columns, else its own curve. Read by the strip's hover too
 * (skillDamage.ts shownGearDamage, HOR-8761), so what it shows is what this casts.
 */
export function castAt(player: Player, id: SkillId, level: number, line: boolean) {
  const def = SKILLS[id];
  if (line) {
    const raised = level + Math.max(0, player.allSkills);
    if (!def.damage) return { hard: raised, raised, synergy: 1 };
    const hard = Math.min(level, def.maxLevel);
    return { hard, raised, synergy: softScale(player, def, hard, raised - hard, id) };
  }
  if (def.evolved) return { hard: 1, raised: 1, synergy: def.damage ? d2LevelScale(id, level) : 1 };
  const hard = castLevel(def, level);
  if (!def.damage) return { hard, raised: hard, synergy: 1 };
  const exact = (level * def.maxLevel) / D2_LEVELS;
  if (exact >= 1 && exact <= def.maxLevel) return { hard, raised: hard, synergy: 1 };
  const synergy = hasD2Columns(id) ? d2LevelScale(id, level, (hard * D2_LEVELS) / def.maxLevel) : softScale(player, def, hard, exact - hard);
  return { hard, raised: hard, synergy };
}

/**
 * The damage synergies her own class's "+N to <skill>" line casts with (HOR-9242, the owner, 7 Dec: "ok build it"), as
 * D2 gives a skill an item adds to her class (D2Skills.cpp: a synergy counts its sources' hard points): the ones the
 * skill learned would take (skills.ts synergyBonus, partSynergies and the weapon recipe's weaponSynergy), counted from
 * what she has learned (`learned`, hardLevel), never gear's +skills. Damage alone: they go into what the cast deals
 * (World.synergy and its parts, as updateSkills puts them), and no synergy here raises life, defence, absorb, a summon's
 * life or attack rating, which the kits work out apart. Null, and nothing, for a charge or a proc (`line` false: the
 * item's D2 level and only that), another class's skill (she has no hard points there), a skill without damage, and
 * before the build is known.
 */
export function lineSynergies(player: Pick<Player, 'cls'>, id: SkillId, line: boolean, learned: Learned | undefined) {
  if (!line || !learned || !SKILLS[id].damage || classOfSkill(id) !== player.cls) return null;
  const part = (e: Element) => weaponSynergy(id, learned, e);
  return {
    bonus: synergyBonus(id, learned),
    parts: partSynergies(id, learned) ?? undefined,
    weapon: weaponSynergy(id, learned),
    weaponParts: { fire: part('fire'), cold: part('cold'), lightning: part('lightning') },
  };
}

/** What the build has learned, as updateSkills last put it on the world (World.held, World.heldPassives). */
const learnedOf = (world: World): Learned | undefined => (world.held ? { skills: world.held, passives: world.heldPassives ?? {} } : undefined);

/**
 * Casts a gear skill as castAt says, as skills.ts casts the hero's own; true if it found something to cast at.
 */
function cast(world: World, id: GearCast, level: number, line = false) {
  if (Object.hasOwn(MARKS, id)) return castMark(world, id, level);
  if (GEAR_ONLY_SKILLS.has(id)) return castGearOnly(world, id, level);
  if (!Object.hasOwn(SKILLS, id)) {
    const until = givePassive(world, stateOf(world).passives, id, level);
    // And D2's curse's overlay on the one struck and its neighbours (HOR-9471): her passive alone lowered every
    // monster's resistances and showed none, so nothing showed it landed. The passive stays what lowers them.
    if (id === 'lowerResist') curseLowerResist(world, level, until, world.procTarget, false);
    return true;
  }
  const def = SKILLS[id as SkillId];
  const at = castAt(world.player, id as SkillId, level, line);
  const element = world.element;
  const synergy = world.synergy;
  const parts = world.synergyParts;
  const growth = world.partGrowth;
  const source = world.source;
  const castD2 = world.castD2;
  // D2's recipe's (HOR-6337, weaponRecipe.ts): none of the build's synergies, as at.synergy has none, but on her own
  // class's line its damage synergies from her hard points (lineSynergies, HOR-9242); a "+N" line's levels past the
  // card's as gear's +skills, a charge's or a proc's own D2 level (castD2) in their place.
  const recipe = { weaponSynergy: world.weaponSynergy, weaponSynergyParts: world.weaponSynergyParts, skillBonus: world.skillBonus };
  const own = lineSynergies(world.player, id as SkillId, line, learnedOf(world));
  world.castD2 = line ? undefined : level;
  world.element = def.element;
  world.synergy = at.synergy * (1 + (own?.bonus ?? 0));
  world.synergyParts = own?.parts;
  world.partGrowth = undefined;
  world.source = gearSource(id);
  world.weaponSynergy = own?.weapon ?? 0;
  world.weaponSynergyParts = own?.weaponParts;
  world.skillBonus = line ? at.raised - at.hard : 0;
  const fired = def.cast(world, at.hard, at.raised);
  world.element = element;
  world.synergy = synergy;
  world.synergyParts = parts;
  world.partGrowth = growth;
  world.source = source;
  world.castD2 = castD2;
  Object.assign(world, recipe);
  // Another class's skill casts without its class's voice, as D2's (HOR-5041).
  if (fired) skillCast(def.sound ?? id, classOfSkill(id) === world.player.cls);
  return fired;
}

/**
 * A skill no kit has, as the gear casts it (gearHooks.ts GEAR_ONLY_SKILLS, HOR-6135): the Hellfire Torch's Firestorm,
 * Diablo's DiabWall at the item's D2 level (firestorm.ts), at the monster the proc rolled on. Its fire, the gear's own
 * source, no synergy: D2's skill at the item's level and only that skill.
 */
function castGearOnly(world: World, id: string, level: number) {
  const held = [world.element, world.synergy, world.source] as const;
  world.element = 'fire';
  world.synergy = 1;
  world.source = gearSource(id);
  try {
    return castFirestorm(world, level, world.procTarget);
  } finally {
    [world.element, world.synergy, world.source] = held;
  }
}

/**
 * A mark of Metamorphosis's (MARKS, HOR-7670): on her for MARK_SECONDS while she holds its form, struck again before
 * it ends only lasting longer, as D2's state does; struck at another level (another Metamorphosis put on in the run), it
 * takes that level's stats (markMods). Nothing without the form. Its stats go on beside the gear's, the worn weapon left
 * as it is (applyGear's `worn`, HOR-8256).
 */
function castMark(world: World, id: string, level: number) {
  const mark = MARKS[id];
  if (!holdsForm(world, mark.form)) return false;
  const s = stateOf(world);
  const until = world.time + MARK_SECONDS;
  const held = s.marks.get(id);
  if (held?.level === level) {
    held.until = until;
    return true;
  }
  if (held) applyGear(world.player, held.totals, -1, false);
  const totals = modTotals(markMods(id, level));
  applyGear(world.player, totals, 1, false);
  s.marks.set(id, { until, totals, level });
  return true;
}

/** Takes off the marks whose time is up (castMark), the helm worn or not, as a D2 state runs out. */
function wearOffMarks(world: World, s: State) {
  for (const [id, { until, totals }] of s.marks) {
    if (world.time < until) continue;
    applyGear(world.player, totals, -1, false);
    s.marks.delete(id);
  }
}

/**
 * A proc's cast (cast), with the monster it rolled on (World.procTarget, HOR-5884) for a kit that casts on it, as D2
 * casts an item's skill on its target: Myth's Taunt on the monster struck.
 */
function castProc(world: World, id: GearCast, level: number, target?: Enemy) {
  const held = world.procTarget;
  world.procTarget = target;
  try {
    return cast(world, id, level);
  } finally {
    world.procTarget = held;
  }
}

/**
 * The life the hero's shares of her own lend her (life.ts lendLife: Battle Orders', a Druid's forms and spirit, gear's
 * Increase Maximum Life), taken again at once of her life as it is now, as the next frame's upkeep would (HOR-6244): a
 * stat point placed on the paused character screen raised her own life, and the screen read the shares of the old one
 * until the game ran a frame (a Barbarian's 5 Vitality read +40 life, and +78 once the tab was reopened). Each class
 * whose skills run in this world takes its own, hers or lent by gear (Kit.keepLife).
 */
export function keepLifeShares(world: World) {
  for (const { id } of ROSTER) kitFor(id)?.keepLife?.(world);
  if (world.player.lifePercent) keepGearLife(world.player);
}

/**
 * A gear skill's recharge at hard level `hard`: Faster Cast Rate's share, and on her own class's skill a "+N" line gives
 * her, her option's (skillMods.ts lineSkill, HOR-9296), as skills.ts updateSkills counts her own. That line recharges
 * at its card level too, as her learned skill does (HOR-901): its N up to the skill's max (`c.level`), never her +all
 * skills. castAt's hard level for a skill without damage is the level it casts at, her +all skills in it with no cap,
 * and a "+2 Grim Ward" line with high +skills recharged far faster than a maxed learned Grim Ward, its totems piling up
 * (HOR-9338).
 */
export function gearRecharge(player: Player, c: { id: string; own?: boolean; level?: number }, hard: number) {
  const id = c.id as SkillId;
  const def = SKILLS[id];
  const card = c.own && c.level !== undefined ? Math.min(c.level, def.maxLevel) : hard;
  return def.cooldown(card) * castShare(player) * (c.own ? (modOf(player, gearSource(id))?.effects.cooldown ?? 1) : 1);
}

/**
 * Every frame of a run, after the class's update: the gear's auras worn, other classes' systems run, charges and the
 * frame's procs cast once `ready` says their art is in (classes/art.ts lentReady), what gear's blows did to monsters
 * (afflictions.ts freeze, blind, slow, flee) kept up, and the gear's Increase Maximum Life kept its share of her own
 * life as Vitality picked raises it (life.ts keepGearLife, HOR-1019).
 */
export function updateGearSkills(world: World, dt: number, ready: (id: SkillId) => boolean = () => true) {
  updateAfflictions(world, dt);
  wearStates(world, dt);
  const { player } = world;
  if (player.life <= 0) return;
  if (player.lifePercent) keepGearLife(player);
  const skills = gearSkillsOf(player);
  const s = stateOf(world);
  if (s.marks.size) wearOffMarks(world, s);
  if (s.auras !== skills) {
    s.auras = skills;
    wearAuras(world, skills.auras, skills.auraD2);
  }
  const his = world.merc?.standing ? gearSkillsOf(world.merc.player) : NONE;
  if (s.lentFrom?.[0] !== skills || s.lentFrom[1] !== his) {
    s.lentFrom = [skills, his];
    // His procs' classes run too, but hers (HOR-3552).
    const lent = [...new Set([...skills.borrowed, ...mercProcKits(his).filter((kit) => kit.id !== player.cls)])];
    // A class whose skill came off with the gear stops running: it takes back what it left (HOR-870).
    for (const kit of s.borrowed) {
      if (lent.includes(kit)) continue;
      // What it cast is held no more as it does (HOR-4997): Wolfhowl taken off, the Druid's kit read Werewolf still held
      // and kept the wolf's buffs and look on a Barbarian for the rest of the run.
      world.gearHeld = world.gearHeld?.filter((held) => !Object.hasOwn(kit.skills, held.id));
      kit.putAway?.(world);
      if (kit.windDown && !s.leaving.includes(kit)) s.leaving.push(kit);
    }
    s.borrowed = lent;
    // One lent again runs its whole update once more.
    s.leaving = s.leaving.filter((kit) => !s.borrowed.includes(kit));
  }
  // What it left runs out as it would have: a lent curse on its own clock (HOR-1037).
  if (s.leaving.length) s.leaving = s.leaving.filter((kit) => kit.windDown!(world, dt));
  // A passive the gear gave her runs out on its own clock, the item taken off or not, as a D2 buff does.
  if (skills === NONE && !s.borrowed.length) {
    world.gearHeld = undefined;
    updateMinions(world, dt);
    return holdPassives(world, s, skills);
  }
  for (const kit of s.borrowed) kit.update?.(world, dt);
  // What a class lent by the gear raised keeps fighting once the gear's off, as a D2 pet does (HOR-7679): only that
  // class's update ran them, so they stood frozen where they were, a body monsters still went for. Once a frame.
  updateMinions(world, dt);
  // The skills her gear casts now, beside those she holds (World.gearHeld): a form the gear casts holds (HOR-4538).
  let worn: { id: SkillId; level: number; d2: number }[] | undefined;
  for (const c of skills.charges) {
    // One the player rested on the skill strip casts nothing (HOR-4539).
    if (player.restedGear?.includes(c.id)) continue;
    const rested = RESTED.has(c.id);
    const spent = s.spent.get(c.stat) ?? 0;
    if (rested && spent >= runCharges(c.id, c.charges)) continue;
    // Her own class's skill she has learned since is levels on hers (applyGear), never a cast of its own.
    if (c.own && holdsSkill(world.held, c.id)) continue;
    const line = !!(c.oskill || c.own);
    const at = Object.hasOwn(SKILLS, c.id) ? castAt(player, c.id as SkillId, c.level, line) : null;
    // Its D2 level as cast() gives it: a charge's own, a line's levels (HOR-5811), a damage evolution's line its N with
    // her +all skills (castAt, HOR-5261).
    const evolution = !!at && SKILLS[c.id as SkillId].evolved && !!SKILLS[c.id as SkillId].damage;
    if (at) (worn ??= []).push({ id: c.id as SkillId, level: at.raised, d2: line ? (evolution ? at.raised : at.hard) : c.level });
    if (world.time < (s.ready.get(c.stat) ?? 0)) continue;
    // A passive's charge casts it again once it runs out (none is RESTED).
    if (!Object.hasOwn(SKILLS, c.id)) {
      const until = givePassive(world, s.passives, c.id, c.level);
      s.ready.set(c.stat, until);
      // Lower Resist's curse on the nearest and its neighbours too, as a proc's (curseLowerResist, HOR-9471).
      if (c.id === 'lowerResist') curseLowerResist(world, c.level, until, undefined, false);
      continue;
    }
    // Only a cast that found something spends a charge.
    const id = c.id as SkillId;
    if (!ready(id) || !cast(world, id, c.level, line)) continue;
    // Her own class's skill a line gives her recharges as hers would, times her option's (HOR-9296, the owner, 9 Dec:
    // the 5 s "can be removed" on it); a proc's or a charge's no sooner than GEAR_REST (HOR-3711).
    const cooldown = gearRecharge(player, c, at!.hard);
    s.ready.set(c.stat, world.time + (rested && !c.own ? Math.max(cooldown, GEAR_REST) : cooldown));
    if (rested && c.charges < Infinity) s.spent.set(c.stat, spent + 1);
  }
  world.gearHeld = worn;
  // A proc whose art is still loading is lost, as a skill of the hero's own waits for its art; a passive has none.
  for (const { id, level, target } of s.queue.splice(0)) if (!Object.hasOwn(SKILLS, id) || ready(id as SkillId)) castProc(world, id, level, target);
  holdPassives(world, s, skills);
}
