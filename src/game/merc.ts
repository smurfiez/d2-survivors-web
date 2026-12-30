// The run's mercenary (HOR-1680, docs/design/2026-10-21-mercenaries.md): D2's hireling at the hero's side, built on
// minions.ts's horde rules (following, warping back, holding the line, World.ally while he acts) with D2's own numbers.
// Each type is a module of its own (mercKinds.ts, src/game/mercs/): his rows, body, attack and the skills of his pool;
// this is the engine they share. Phase 1 has the Rogue Scout (mercs/rogue.ts).
//
//  - His numbers are hireling.txt's Normal rows (version 100, Lord of Destruction's), kept here as the classes keep
//    skills.txt's: life, defense, Strength, Dexterity, damage and resistances at his level, which is always the hero's
//    (no experience of his own, D2's 98 at most). He joins a run at his type's D2 hire level (HIRE_LEVEL).
//  - He is a Player of his own (mercPlayer), a second Caster: while he acts, world.player is him (actAs) and
//    World.acting carries him into what he leaves flying, so his arrows land as his (effects.ts), with his crits, and
//    none of her gear's procs or her kill events (World.ally); his own gear's procs are his (castMercGear, HOR-3552). His skills are the classes' own (SKILLS), cast at his
//    level as hireling.txt's curve gives it, read onto this game's scale by gearHooks.ts gameLevel.
//  - His rhythm is D2's: one action each attack, and on each a roll of hireling.txt's Chance for each of his skills in
//    turn, his plain attack when none comes up. No mana: the Chance stands in for it.
//  - Monsters go for him when he's nearer than she is (enemies.ts, World.merc) and their missiles strike him where they
//    meet him (monsterMissiles.ts), hit as she is by his own life, defense and resistances (combat.ts takeHit).
//  - He dies at no life (his death plays, then his body fades) and gets up again on his own MERC_BACK seconds of play
//    later (HOR-8762, the owner: "merc should come back to live after 30sec"), or sooner resurrected at an act's smith
//    or Charsi's wares after Baal or a tier (HOR-1687, reviveMerc); one a run ended before his seconds is up at the
//    next run's start (bringMerc), Kashya's resurrection his sooner way back in the camp; he's
//    healed full at each act's start (healMerc), regains life by monstats DamageRegen, and drinks her potions' share
//    (pickups.ts drink).
import { sumState } from './checksum.ts';
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { Sprite } from 'pixi.js';
import { updateAfflictions } from './afflictions.ts';
import { addAudio, loadSounds, play, skillCast } from './audio.ts';
import { loadHirelings, loadHirelingSheets } from './hirelingArt.ts';
import { attackPower, isTarget, nearestEnemies, shrugsOff } from './combat.ts';
import { LIFE_PER_HP } from './bestiary.ts';
import { MAX_RADIUS } from './config.ts';
import type { Difficulty } from './difficulty.ts';
import { bodyZ } from './effects.ts';
import { gameLevel } from './gearHooks.ts';
import { castMercProcs, dropMercProcs, gearAuraD2Levels, gearAuraLevels, gearCurseArt, layMercBody, liftMercBody, mercGearSkillKits } from './gearSkills.ts';
import type { HeroView } from './heroView.ts';
import { LIFE_SCALE } from './life.ts';
import { newPlayer } from './player.ts';
import { tierDamageClimb } from './summonBodies.ts';
import { animFrame, d2Direction, loadPackedAnim, walkRate, type Anim, type AnimSet } from './sprites.ts';
import { kitFor, type Kit, type SkillId } from './classes/index.ts';
import { addAuraSource, gearAuraArt, removeAuraSource, type AuraSource } from './classes/paladin.ts';
import { REQ_LEVELS } from './classes/reqLevels.ts';
import { FROST_GRUMP_NAMES, HIRE_LEVEL, MERC_TYPE_NAMES, TEMPLATE, type MercSlot, type MercType } from './hire.ts';
import { applyGear, etherealBlow, gearTotals, leftHandTotals, type Item, type StatTotals } from './items.ts';
import { mercActiveGear } from './mercGear.ts';
import { tr } from './lang/index.ts';
import { PET_WARP } from './minions.ts';
import { kindOf, MAX_MERC_LEVEL, NO_WARES, wareDefense, type MercKind, type MercStats, type MercWares } from './mercKinds.ts';
import './mercs/index.ts';
import { PASSIVES } from './upgrades.ts';
import type { Element, Enemy, MercBody, PassiveId, Player, World } from './types.ts';
import { mercOpacity } from './unitFade.ts';

export { MAX_MERC_LEVEL, NO_WARES, type MercStats, type MercWares };

/** His level with the hero at `heroLevel`: hers, from his type's hire level, D2's 98 at most. */
export const mercLevelWith = (type: MercType, heroLevel: number) => Math.min(MAX_MERC_LEVEL, Math.max(HIRE_LEVEL[type], heroLevel));

/** `type` at `level` (clamped to his rows: from his first to MAX_MERC_LEVEL), as D2 grows a hireling from his row. */
export function mercStats(type: MercType, level: number): MercStats {
  const rows = kindOf(type)!.rows;
  const l = Math.max(rows[0].level, Math.min(MAX_MERC_LEVEL, Math.floor(level)));
  const r = [...rows].reverse().find((each) => each.level <= l)!;
  const d = l - r.level;
  return {
    level: l,
    life: r.life + r.lifePerLevel * d,
    defense: r.defense + r.defensePerLevel * d,
    strength: r.strength + Math.floor((r.strengthEighths * d) / 8),
    dexterity: r.dexterity + Math.floor((r.dexterityEighths * d) / 8),
    damage: [r.damage[0] + Math.floor((r.damageEighths * d) / 8), r.damage[1] + Math.floor((r.damageEighths * d) / 8)],
    resist: r.resist + Math.floor((r.resistQuarters * d) / 4),
    skills: r.skills.map((s) => ({ id: s.id, d2Level: s.level + Math.floor((s.levelPer32 * d) / 32), chance: s.chance + s.chancePerLevel * d })),
  };
}

/** A pick of `type`'s at D2 level `d2Level` on this game's scale (gearHooks.ts gameLevel): its share of D2's 20 of its maximum here. */
export function mercSkillLevel(type: MercType, id: string, d2Level: number) {
  return gameLevel(d2Level, kindOf(type)?.skills[id]?.maxLevel ?? 20);
}

/**
 * The picks `type` fights with at `stats` (his level's): each pick his type can cast, with his row's D2 level and
 * Chance for it (or for the row skill whose curve it takes), once his level reaches its D2 required level, in his rows'
 * order (D2's AI rolls them so). One his type can't cast yet, or that's not open, is passed by. `bonus`: his gear's +to
 * All Skills (HOR-2706), as D2 adds a hireling's item +skills to his skills: a level each, here as on the hero
 * (skills.ts skillLevelBonus), and a D2 level each to what lasts by it.
 */
export function mercPicks(type: MercType, picks: readonly string[], stats: MercStats, bonus = 0) {
  const kind = kindOf(type);
  if (!kind) return [];
  const out: { id: string; d2Level: number; level: number; chance: number; order: number }[] = [];
  for (const id of picks) {
    const skill = kind.skills[id];
    const order = stats.skills.findIndex((s) => s.id === (skill?.curveOf ?? id));
    const opens = (REQ_LEVELS as Record<string, number>)[id] ?? 1;
    if (!skill || order < 0 || stats.level < opens) continue;
    const { d2Level, chance } = stats.skills[order];
    out.push({ id, d2Level: d2Level + bonus, level: mercSkillLevel(type, id, d2Level) + bonus, chance, order });
  }
  return out.sort((a, b) => a.order - b.order);
}

/**
 * Defense as Damage Reduced, in percent: the share of the hero's gear's Defense per Level (items.ts, a sixtieth of a
 * point a percent) for every point of his. A Rogue's is 4% at 30, 13% at 60, 21% at 90; it caps where hers does.
 */
const DEFENSE_PER_REDUCED = 60;
const D2_FPS = 25;

/** D2's names for each type (the string tables' merc01-41...), once the extraction's are in: useMercNames; the Frost Grump's ours. */
const names: Partial<Record<MercType, readonly string[]>> = { frostGrump: FROST_GRUMP_NAMES };

/** The names of a type, from the extraction (hirelings.json), for mercName. */
export function useMercNames(type: MercType, list: readonly string[]) {
  names[type] = list;
}

/** A hireling's name from his index (MercRecord.name): D2's, or his type's while the files aren't in. */
export function mercName(type: MercType, index: number) {
  return names[type]?.[index] ?? MERC_TYPE_NAMES[type];
}

/**
 * The class skills `type` casts, for the art bank to lend (Game.borrowGearArt): the Rogue's are the Amazon's. With
 * `picks`, only theirs (HOR-1684: an Iron Wolf's two of eleven Sorceress skills).
 */
export function mercSkillKits(type: MercType | undefined, picks?: readonly string[]): [Kit, SkillId][] {
  const kind = type && kindOf(type);
  if (!kind) return [];
  return Object.entries(kind.skills).flatMap(([id, skill]) => {
    if (picks && !picks.includes(id)) return [];
    const kit = skill?.art && kitFor(skill.art[0]);
    return kit && skill.art ? [[kit, skill.art[1]] as [Kit, SkillId]] : [];
  });
}

/** The missiles.json art `type`'s `picks` draw outside a class skill's (MercSkill.missiles), for the art bank to lend. */
export function mercSkillMissiles(type: MercType | undefined, picks: readonly string[] = []): string[] {
  const kind = type && kindOf(type);
  return kind ? [...new Set(picks.flatMap((id) => kind.skills[id]?.missiles ?? []))] : [];
}

/** The audio key prefix of a type's hit and death sounds: his monsounds.txt row, as the Hirelings part keys them (`act1hire.hit`). */
export const mercSound = (type: MercType) => kindOf(type)?.sound ?? '';

/** Every type's names, from the Hirelings part once it's read (Kashya's list names them); nothing without it. */
export async function loadMercNames() {
  const manifest = await loadHirelings();
  if (manifest) for (const [type, info] of Object.entries(manifest.types)) if (info) useMercNames(type as MercType, info.names);
}

const looks = new Map<string, Promise<MercLook | null>>();

/**
 * `type`'s look with `picks` (his kind's `look`, else his first, D2's default: NU, RN, A1 and DT from the Hirelings
 * part's packed sheets), once each, and his hit and death sounds; null without the part, and he stays a placeholder.
 */
export function loadMercLook(type: MercType, picks: readonly string[] = TEMPLATE[type]): Promise<MercLook | null> {
  const index = kindOf(type)?.look?.(picks) ?? 0;
  const key = `${type}/${index}`;
  let look = looks.get(key);
  if (!look) looks.set(key, (look = fetchLook(type, index).catch(() => null)));
  return look;
}

async function fetchLook(type: MercType, index: number): Promise<MercLook | null> {
  const own = kindOf(type)?.ownLook;
  if (own) return own();
  const manifest = await loadHirelings();
  const info = manifest?.types[type];
  if (!manifest || !info) return null;
  useMercNames(type, info.names);
  addAudio({ sounds: manifest.sounds, music: {} });
  loadSounds((key) => key === info.sounds.hit || key === info.sounds.death);
  const look = manifest.looks[info.looks[index] ?? info.looks[0]];
  const sheets = look ? await loadHirelingSheets(look) : null;
  if (!sheets) return null;
  const set: MercLook = {};
  for (const mode of ['NU', 'RN', 'A1', 'SC', 'DT'] as const) {
    const sheet = sheets[mode];
    if (sheet) set[mode] = await loadPackedAnim(sheet);
  }
  return set.NU ? set : null;
}

/**
 * His body as a Player of his own at `level`: hireling.txt's numbers at LIFE_SCALE, his skills' class (the Rogue casts
 * the Amazon's), his weapon's Strength and Dexterity bonus, and what his `worn` gear gives, his life at `life`, his
 * stage's share of it (setMercLevel, mercLifeShare), with Charsi's `wares` for him (HOR-2544).
 */
export function mercPlayer(type: MercType, level: number, picks: readonly string[] = TEMPLATE[type], worn: Worn = {}, life = MERC_LIFE.normal, wares: MercWares = NO_WARES): Player {
  const player = newPlayer(kindOf(type)!.cls, {} as HeroView);
  player.hireling = mercSound(type);
  setMercLevel(player, type, level, picks, worn, life, wares);
  player.life = player.maxLife;
  return player;
}

/**
 * The share of hireling.txt's life at LIFE_SCALE his body takes on each difficulty (§3.6). On Normal half of it, the AFK
 * gate's second answer (HOR-1686: a hero who stands still keeps him up for less of the horde's), and the horde's hit
 * share there leaves him 25 to 45 of its blows. From Nightmare the horde hits for all of DAMAGE_PER_D2 (3 times D2's)
 * and half left a Hell unique taking him in one or two blows (HOR-2224): there his life is the hero's scale, LIFE_SCALE
 * times D2's.
 */
export const MERC_LIFE: Record<Difficulty, number> = { normal: 0.5, nightmare: 1, hell: 1 };

// The climb a Terror tier puts on its horde's hit (tierDamageClimb, HOR-2224) is summonBodies.ts's since HOR-5200, her
// summons' life taking it as his does.
export { tierDamageClimb } from './summonBodies.ts';

/**
 * The share of hireling.txt's life at LIFE_SCALE his body takes in `world` (HOR-2224): his difficulty's (MERC_LIFE), and
 * on a Terror tier the tier's climb on the horde's hit over tier 1 (tierDamageClimb), so a tier's monsters take as many
 * blows to kill him as tier 1's. His damage takes none of the tier: the hero's own levels off in the tiers (item level
 * 99 by tier 14, the best affixes by tier 8, level 99) while the horde's life climbs on, so a merc carried by that climb
 * would grow from the budget's +10-20% of her damage at tiers 1-4 to about as much as hers by tier 30.
 */
export function mercLifeShare(world: Pick<World, 'difficulty'> & Partial<Pick<World, 'terror'>>): number {
  return MERC_LIFE[world.difficulty] * tierDamageClimb(world.terror?.tier ?? 0);
}

/** What he wears (MercRecord.worn). */
export type Worn = Partial<Record<MercSlot, Item>>;

/** The totals of the gear working on each merc's body now, to take off before his level or gear changes. */
const gearOn = new WeakMap<Player, StatTotals>();
/** The share of his life each merc's body is on now (mercLifeShare). */
const lifeShares = new WeakMap<Player, number>();
/** The share of his life `player` is on now: his stage's, as setMercLevel last set it. */
export const lifeShareOf = (player: Player) => lifeShares.get(player) ?? MERC_LIFE.normal;
/** Charsi's wares on each merc's body now (HOR-2544). */
const waresOn = new WeakMap<Player, MercWares>();
/** Charsi's wares on `player` now, as setMercLevel last set them. */
export const waresOf = (player: Player) => waresOn.get(player) ?? NO_WARES;

/**
 * Puts `player` (mercPlayer) at `level` with `picks` and `worn` (HOR-1686), his life at `life`, his stage's share of it
 * (mercLifeShare, HOR-2224), keeping the share of his life he has. His gear does on him what it does on the hero (applyGear, design §5.3), the part
 * he meets at this level, Strength and Dexterity (mercGear.ts mercActiveGear): unmet gear gives nothing until he meets
 * it. With no weapon worn his own weapon's Strength and Dexterity bonus stands. Charsi's `wares` for him (HOR-2544) go
 * on his row's life, Defense and resistances, before his gear's. What his gear's procs cast on his body (Treachery's
 * Fade: gearSkills.ts mercBody, HOR-4479) comes off before and goes back on after, so a gear change keeps it.
 */
export function setMercLevel(player: Player, type: MercType, level: number, picks: readonly string[] = TEMPLATE[type], worn: Worn = {}, life = lifeShareOf(player), wares = waresOf(player)) {
  const kind = kindOf(type)!;
  const s = mercStats(type, level);
  const share = player.maxLife > 0 ? player.life / player.maxLife : 1;
  const cast = liftMercBody(player);
  const was = gearOn.get(player);
  if (was) applyGear(player, was, -1);
  lifeShares.set(player, life);
  player.lifeScale = LIFE_SCALE * life;
  waresOn.set(player, wares);
  // His own life, with Charsi's +% to it: what his regeneration is a share of too, as D2's DamageRegen is of his most.
  const own = s.life * LIFE_SCALE * life * (1 + wares.life / 100);
  player.level = s.level;
  player.maxLife = own;
  player.life = share * player.maxLife;
  player.dexterity = s.dexterity;
  // Dexterity's +% on his weapon skills, as on the hero's (0.6% a point, items.ts), all of it: his row is his own.
  player.dexDamage = (s.dexterity * 0.6) / 100;
  // Strength's +% on his blows, as the hero's (+1% a point), all of it: his weapon takes its share (weaponBonus.str,
  // none for the Rogue's bow).
  player.strDamage = s.strength / 100;
  player.mastery.physical = 1 + player.strDamage;
  player.weaponBonus = { ...kind.weapon.bonus };
  player.weaponType = kind.weapon.type;
  player.damageReduced = wareDefense(s.defense, wares) / DEFENSE_PER_REDUCED;
  // Charsi's points on every resistance: combat caps them as it caps the rest (combat.ts resistCap, HOR-2250).
  const resist = s.resist + wares.resist;
  player.resist = { fire: resist, cold: resist, lightning: resist, poison: resist };
  player.regen = (own * kind.regen * D2_FPS) / 4096;
  const active = mercActiveGear(worn, { level: s.level, strength: s.strength, dexterity: s.dexterity });
  const totals = gearTotals(active);
  applyGear(player, totals, 1);
  if (!active.weapon) {
    player.weaponBonus = { ...kind.weapon.bonus };
    player.weaponType = kind.weapon.type;
  }
  // His ethereal weapon at D2's share on his blows (HOR-8605, HOR-6568): his own damage beside the weapon's, as D2's.
  const ethereal = etherealBlow(totals, (s.damage[0] + s.damage[1]) / 2, player.weaponElements);
  if (ethereal > 1) player.etherealBlow = ethereal;
  else delete player.etherealBlow;
  // After his gear, so its +to All Skills is on him (HOR-2706: the Barbarian's Iron Skin).
  kind.body?.(player, s, picks);
  const ownResist = kind.resist?.(s, picks, player.allSkills);
  if (ownResist) {
    const resist = (player.resist ??= {});
    for (const [element, value] of Object.entries(ownResist) as [Element, number][]) resist[element] = (resist[element] ?? 0) + value;
  }
  gearOn.set(player, totals);
  layMercBody(player, cast);
  player.life = share * player.maxLife;
  return s;
}

// ——— In a run ———

/** How the run's mercenary is drawn: his D2 look's modes once loaded (NU idle, RN run, A1 attack, DT death). */
export type MercLook = AnimSet;

type Mode = 'NU' | 'RN' | 'A1' | 'SC' | 'DT';

interface Merc {
  type: MercType;
  kind: MercKind;
  /** His two picks (MercRecord.picks): what he fights with, as far as his type can cast them (mercPicks). */
  picks: readonly string[];
  /** What he wears (MercRecord.worn), the part he meets working on his body (setMercLevel). */
  worn: Worn;
  /** His name: its place in his type's (MercRecord.name), read as it's shown (mercName), once D2's are in. */
  name: number;
  body: MercBody;
  player: Player;
  /** The level he joins at: he isn't in the run below it. */
  joins: number;
  /** His row's skills at his level, refreshed as it rises. */
  stats: MercStats;
  look: MercLook | null;
  sprite: Sprite | null;
  mode: Mode;
  modeTime: number;
  walkFrames: number;
  facingX: number;
  facingY: number;
  target: Enemy | null;
  retarget: number;
  /** The way from the horde's middle round her to her (hordeSide), read with his target; null when it has no side. */
  away: { x: number; y: number } | null;
  /** Where she last stood still, and since when (HOR-2735): a melee one fights past GUARD only while she holds her ground. */
  anchor: { x: number; y: number; since: number };
  /** Seconds to his next attack. */
  attackIn: number;
  /** The attack under way, landing halfway: a pick's id or 'attack', chosen as it starts. */
  action: string | null;
  /** Seconds the attack under way takes, set as it starts (MercKind.attackTime). */
  swing: number;
  struck: boolean;
  /** The world time each lasting pick of his (a curse, a buff) runs out, so D2's AI casts it again only then. */
  until: Record<string, number>;
  /** He has fallen, in this run or before it (Mercs.dead). */
  dead: boolean;
  /** Seconds since he fell, while his death plays and his body fades. */
  fallen: number;
  hitFlash: number;
  /** Told once as he falls, for the save (Mercs.dead). */
  onDeath: () => void;
  /** Told as he gets up again on his own (HOR-8762), for the save (Mercs.dead gone). */
  onBack?: () => void;
}

const mercs = new WeakMap<World, Merc>();
// The checksum's (HOR-7090): his AI, his attack's recharge, his picks' lengths (his body is the allies section's).
sumState('merc', (world) => mercs.get(world));

/** Past CATCH_UP from her he hurries; past PET_WARP he's at her side, as D2's merc is once he's off her screen (minions.ts's). */
const CATCH_UP = 220;
const RETARGET = 0.25;
/** He fights only this near her; past it he follows her first. */
const LEASH = 180;
/** How far from his place he lets her go before he follows. */
const SLACK = 40;
/** How far from his place a ranged one shoots from before he walks back to it (HOR-2609). */
const DRIFT = 90;
/**
 * How far from her a melee one takes on a monster first (HOR-2609): what's on her, a stride or two out. With none that
 * near while she holds her ground (HOLD), the nearest to him within LEASH of her (HOR-2735): a hero whose walls, curses
 * or summons keep the horde off left him standing idle. While she moves (a kiting hero), only GUARD's, as HOR-2609 had
 * it: charging the horde she kites he fell in Act I.
 */
const GUARD = 80;
/** She holds her ground once she's kept within STAND of one spot this long (HOR-2735). */
const HOLD = 0.5;
const STAND = 24;
/** It lands this far into the attack. */
const IMPACT = 0.5;
/** How far past his body and the monster's a melee one's swing reaches: the hero's (attack.ts ATTACK_REACH). */
const MELEE_REACH = 48;
const HIT_FLASH = 0.08;
/** His death plays, he lies a moment, then fades. */
const LIE = 1.5;
const FADE = 1;
const DEATH_FPS = 20;
const IDLE_FPS = 10;
const RUN_FPS = 14;

export interface MercInRun {
  type: MercType;
  /** His name's place in his type's (MercRecord.name). */
  name: number;
  /** His two picks (MercRecord.picks); his type's 1.14 Normal template when unset. */
  picks?: readonly string[];
  /** Dead from the start (he fell in an earlier run, before his seconds were out): up at the run's first frame. */
  dead?: boolean;
  /** What he wears (MercRecord.worn). */
  worn?: Worn;
  /** Charsi's wares for him (HOR-2544, meta.ts mercWares); none when unset. */
  wares?: MercWares;
  onDeath: () => void;
  /** He got up again on his own (HOR-8762): the save forgets his death. */
  onBack?: () => void;
}

/**
 * The seconds of play a fallen mercenary lies before he gets up again on his own (HOR-8762, the owner, 28 Nov: "merc
 * should come back to live after 30sec or something. no need to revive"): the run's world time, which waits under its
 * menus and cards, so his replay gets him up at the same tick.
 */
export const MERC_BACK = 30;

/** The run's mercenary, if it has one. */
export const mercOf = (world: World) => mercs.get(world) ?? null;

/**
 * Brings `hired` into the run: he stands at the hero's side once her level reaches his type's (HIRE_LEVEL), and
 * monsters see him from then on (World.merc). Dead from an earlier run, he gets up at its first frame (MERC_BACK's wait
 * long over). Null for a type not built yet.
 */
export function bringMerc(world: World, hired: MercInRun) {
  const kind = kindOf(hired.type);
  if (!kind) return null;
  const picks = hired.picks ?? TEMPLATE[hired.type];
  const worn = hired.worn ?? {};
  const player = mercPlayer(hired.type, Math.max(world.player.level, HIRE_LEVEL[hired.type]), picks, worn, mercLifeShare(world), hired.wares);
  player.owner = world.player;
  const body: MercBody = { player, standing: false };
  const merc: Merc = {
    type: hired.type,
    kind,
    picks,
    worn,
    name: hired.name,
    body,
    player,
    joins: HIRE_LEVEL[hired.type],
    stats: mercStats(hired.type, player.level),
    look: null,
    sprite: null,
    mode: 'NU',
    modeTime: 0,
    walkFrames: 0,
    facingX: 0,
    facingY: 1,
    target: null,
    retarget: 0,
    away: null,
    anchor: { x: world.player.x, y: world.player.y, since: world.time },
    attackIn: 0,
    action: null,
    swing: 1,
    struck: false,
    until: {},
    dead: !!hired.dead,
    fallen: hired.dead ? Infinity : 0,
    hitFlash: 0,
    onDeath: hired.onDeath,
    onBack: hired.onBack,
  };
  mercs.set(world, merc);
  world.merc = body;
  place(world, merc);
  return merc;
}

/** His look, once loaded (his sprite takes it from the next frame). */
export function dressMerc(world: World, look: MercLook | null) {
  const merc = mercOf(world);
  if (merc) merc.look = look;
}

/** Full life at an act's start, as D2's merc in town: unless dead, which only a resurrection mends (hire.ts resurrect). */
export function healMerc(world: World) {
  const merc = mercOf(world);
  if (!merc || merc.dead) return;
  merc.player.life = merc.player.maxLife;
  place(world, merc);
}

/**
 * Resurrected mid-run (HOR-1687, at an act's smith or Charsi's wares): up again at full life at the hero's side, at her
 * level, from his next frame (updateMerc walks him in as it does when he joins). False when he isn't dead.
 */
export function reviveMerc(world: World): boolean {
  const merc = mercOf(world);
  if (!merc?.dead) return false;
  merc.dead = false;
  merc.fallen = 0;
  merc.body.standing = false;
  merc.stats = setMercLevel(merc.player, merc.type, mercLevelWith(merc.type, world.player.level), merc.picks, merc.worn, mercLifeShare(world));
  merc.player.life = merc.player.maxLife;
  merc.attackIn = 0;
  merc.hitFlash = 0;
  setMode(merc, 'NU');
  if (merc.sprite && !merc.sprite.destroyed) merc.sprite.alpha = mercOpacity();
  place(world, merc);
  return true;
}

/** His gear changed mid-run (his panel, HOR-1682): what he wears now goes on his body, his life's share kept. */
export function wearMerc(world: World, worn: Worn) {
  const merc = mercOf(world);
  if (!merc) return;
  merc.worn = worn;
  merc.stats = setMercLevel(merc.player, merc.type, merc.player.level, merc.picks, worn, mercLifeShare(world));
}

/**
 * Charsi's wares for him bought while a run goes on (Baal's wares, HOR-1011): on his body at once, his life's share
 * kept, and through a resurrection after (setMercLevel keeps them).
 */
export function wareMerc(world: World, wares: MercWares) {
  const merc = mercOf(world);
  if (!merc) return;
  merc.stats = setMercLevel(merc.player, merc.type, merc.player.level, merc.picks, merc.worn, lifeShareOf(merc.player), wares);
}

/**
 * His life pool (HOR-2125): what monsters take off him (combat.ts takeHit on his Player) and what he falls at none of
 * (updateMerc). It is hireling.txt's life at LIFE_SCALE and his stage's share of it with his gear's (setMercLevel,
 * mercLifeShare), never his D2 row's: his portrait, its bar and its hover, and his panel all read this one.
 */
export interface MercLife {
  life: number;
  maxLife: number;
}

/** A body's pool now: none once he's dead. */
export const bodyLife = (player: Player, dead: boolean): MercLife => ({ life: dead ? 0 : player.life, maxLife: player.maxLife });

/** What his body is built from between runs: his picks and gear as the save keeps them, and Charsi's wares for him (HOR-2544). */
interface BodyRecord {
  picks?: readonly string[];
  worn?: Worn;
  wares?: MercWares;
}

/**
 * The body of the `type` fighting at `level` with `record`'s picks, gear and wares: in a run the run's merc of that
 * type, as hit; else, between runs, the body bringMerc would bring on `stage` (the difficulty the next run plays).
 */
function bodyOf(world: World | null, type: MercType, level: number, record: BodyRecord, stage: Pick<World, 'difficulty'>) {
  const merc = world ? mercOf(world) : null;
  if (merc?.type === type) return { player: merc.player, dead: merc.dead, own: true };
  return { player: mercPlayer(type, level, record.picks ?? TEMPLATE[type], record.worn ?? {}, mercLifeShare(stage), record.wares), dead: false, own: false };
}

/**
 * The pool of the `type` fighting at `level` with `record`'s picks, gear and wares: in a run the body of the run's merc
 * of that type, as hit; else, between runs, the body bringMerc would bring on `stage`, full of life, or empty while he's
 * dead.
 */
export function mercLife(world: World | null, type: MercType, level: number, record: BodyRecord & { dead?: boolean }, stage: Pick<World, 'difficulty'> = { difficulty: 'normal' }): MercLife {
  const body = bodyOf(world, type, level, record, stage);
  return bodyLife(body.player, body.own ? body.dead : !!record.dead);
}

/**
 * His plain attack's blow as it lands here (HOR-2224), lowest and highest: his row's damage at LIFE_PER_HP, through his
 * attack power (his Strength or Dexterity, his gear's Enhanced Damage and Attack Damage) and his type's power knob, the
 * same on every stage. What his panel's Damage shows, in place of hireling.txt's D2 points.
 */
export function mercBlow(player: Player, type: MercType, stats: Pick<MercStats, 'damage'>): [number, number] {
  const kind = kindOf(type);
  if (!kind) return [0, 0];
  const power = attackPower({ player, synergy: kind.power }, 'physical') * LIFE_PER_HP;
  return [Math.round(stats.damage[0] * power), Math.round(stats.damage[1] * power)];
}

/** mercBlow of the body mercLife reads (in a run his, else the one the next run on `stage` brings). */
export function mercBlowOf(world: World | null, type: MercType, level: number, record: BodyRecord, stage: Pick<World, 'difficulty'> = { difficulty: 'normal' }): [number, number] {
  const body = bodyOf(world, type, level, record, stage);
  return mercBlow(body.player, type, mercStats(type, body.player.level));
}

/**
 * What his kind and picks add to his resistances (MercKind resist: the Frost Grump's, HOR-9101), on the body mercLife
 * reads, for his panel's rows, which add it to his row's.
 */
export function mercOwnResistOf(world: World | null, type: MercType, level: number, record: BodyRecord, stage: Pick<World, 'difficulty'> = { difficulty: 'normal' }): Partial<Record<Element, number>> {
  const kind = kindOf(type);
  if (!kind?.resist) return {};
  const body = bodyOf(world, type, level, record, stage);
  return kind.resist(mercStats(type, body.player.level), record.picks ?? TEMPLATE[type], body.player.allSkills);
}

/** What the portrait shows (HOR-1681): his name, type, level and life, and whether he's yet to join or dead. */
export interface MercStatus {
  type: MercType;
  name: string;
  level: number;
  life: number;
  maxLife: number;
  /** The level he joins at, while hers is below it. */
  joinsAt: number | null;
  dead: boolean;
  /**
   * Fallen in a run, how far he is on his way back (HOR-8762): 0 as he falls, 1 as he gets up (MERC_BACK). Null while
   * he stands, or in the camp, where one fallen waits for the next run.
   */
  back?: number | null;
  /** While fallen in a run: whole seconds left before he gets up on his own (QoL suite HUD revive countdown). */
  reviveLeft?: number;
  /** His life now and his most, as the portrait's hover prints them: `"576 / 576"`. */
  hpText?: string;
  /** His auras as compact portrait-hover lines: `"Lv 17 Meditation (Gear)"`, `"Lv 12 Holy Freeze"`. */
  auraLines?: string[];
}

export function mercStatus(world: World): MercStatus | null {
  const merc = mercOf(world);
  if (!merc) return null;
  const waiting = world.player.level < merc.joins;
  const pool = bodyLife(merc.player, merc.dead);
  const auraLines = collectAuras(merc.kind, merc.player, merc.picks, merc.stats).map(auraLine);
  return {
    type: merc.type,
    name: mercName(merc.type, merc.name),
    level: merc.player.level,
    ...pool,
    joinsAt: waiting ? merc.joins : null,
    dead: merc.dead,
    back: merc.dead ? Math.min(1, merc.fallen / MERC_BACK) : null,
    ...(merc.dead ? { reviveLeft: Math.max(1, Math.ceil(MERC_BACK - merc.fallen)) } : {}),
    hpText: `${Math.ceil(pool.life)} / ${Math.ceil(pool.maxLife)}`,
    auraLines,
  };
}

/**
 * Runs `act` with `player` (a mercenary's) in the hero's place: world.player is him, World.acting carries him into
 * what it leaves flying, burning or scheduled, and World.ally keeps his kills his (HOR-1196). Everything as it was after.
 */
export function actAs<T>(world: World, player: Player, act: () => T): T {
  const { player: hero, ally, acting, source, element, synergy } = world;
  world.player = player;
  world.ally = true;
  world.acting = player;
  try {
    return act();
  } finally {
    world.player = hero;
    world.ally = ally;
    world.acting = acting;
    world.source = source;
    world.element = element;
    world.synergy = synergy;
  }
}

/**
 * A frame of his: his level kept to hers, joining, following, fighting, falling; then his kind's upkeep (an aura he
 * bears) and his gear's auras.
 */
export function updateMerc(world: World, dt: number) {
  const merc = mercOf(world);
  if (!merc) return;
  step(world, merc, dt);
  const standing = !merc.dead && merc.body.standing;
  merc.kind.upkeep?.(world, merc, standing, dt);
  bearGearAuras(world, merc, standing);
}

/** The auras his gear bears in each run (HOR-3549), by id, and the gear they were read from (null while he's down). */
const gearAuras = new WeakMap<World, { held: Player['gearSkills'] | null; sources: Map<string, AuraSource> }>();

/**
 * His gear's auras (HOR-3549): each `aura:<id>` on what he wears and meets is a source centred on him at the item's
 * level, as D2 starts an item's aura on whatever unit wears it, a hireling too (ItemMode.cpp's item_aura). Outside actAs
 * they go on the hero's side (classes/paladin.ts addAuraSource), as his hired aura does: they lift her within their D2
 * radius of him, the offensive ones strike round him with his power within theirs at the item's D2 level (HOR-5196:
 * Infinity's Conviction 20 subtiles, the Paladin's own reaching less than half that), and none stacks
 * with hers, her gear's or his hired one: the highest level counts. They go as he falls or the item comes off.
 */
function bearGearAuras(world: World, merc: Merc, standing: boolean) {
  const held = standing ? (merc.player.gearSkills ?? null) : null;
  let borne = gearAuras.get(world);
  if (borne?.held === held) return;
  if (!borne) gearAuras.set(world, (borne = { held, sources: new Map() }));
  borne.held = held;
  const levels = held ? gearAuraLevels(merc.player) : {};
  const d2 = held ? gearAuraD2Levels(merc.player) : {};
  for (const [id, source] of borne.sources) {
    if (levels[id]) continue;
    removeAuraSource(world, source);
    borne.sources.delete(id);
  }
  for (const [id, level] of Object.entries(levels)) {
    if (!level) continue;
    const had = borne.sources.get(id);
    if (had) {
      had.level = level;
      had.d2Level = d2[id];
      continue;
    }
    const source: AuraSource = { centre: merc.player, id, level, d2Level: d2[id], caster: { player: merc.player, synergy: merc.kind.power } };
    borne.sources.set(id, source);
    addAuraSource(world, source);
  }
}

/**
 * The auras a hireling of `type` bears standing at `level` (HOR-8288): his hire's (MercKind aura, the Desert Mercenary's
 * pick) with his gear's +skills, and each his gear bears at the item's level (bearGearAuras), as a run puts them on the
 * field round him. For the character screen between runs, where no hireling stands (Game.ts heroNumbers): what lifts her
 * beside him in a run lifts her there too (classes/paladin.ts liftBeside).
 */
export function standingAuras(type: MercType, level: number, picks: readonly string[] = TEMPLATE[type], worn: Worn = {}, wares: MercWares = NO_WARES): AuraSource[] {
  const kind = kindOf(type);
  if (!kind) return [];
  const player = mercPlayer(type, level, picks, worn, MERC_LIFE.normal, wares);
  const hired = kind.aura?.({ picks, stats: mercStats(type, player.level), player }) ?? null;
  const levels = gearAuraLevels(player);
  const d2 = gearAuraD2Levels(player);
  const gear = Object.entries(levels).flatMap(([id, l]) => (l ? [{ centre: player, id, level: l, d2Level: d2[id] }] : []));
  return [...(hired ? [{ centre: player, ...hired }] : []), ...gear];
}

/** One aura the mercenary bears (HOR-8232): his hire's pick (`hired`) or one an item grants (`gear`). */
export interface MercAuraInfo {
  id: PassiveId;
  name: string;
  /** Level on this game's scale. */
  level: number;
  /** The item's D2 level, where it has one (Infinity's 12 Conviction, Insight's 17 Meditation). */
  d2Level?: number;
  source: 'hired' | 'gear';
}

/** An aura's display name, from D2's passive tables (`Meditation`, `Holy Freeze`). */
const auraName = (id: string) => (Object.hasOwn(PASSIVES, id) ? PASSIVES[id as PassiveId].name : id);

/**
 * The auras a `kind` mercenary bears standing with `picks`, `worn` and `wares`, from his body already built: his hire's
 * aura and every gear aura (gearAuraLevels / gearAuraD2Levels). An aura both grant counts once, at its higher level.
 */
function collectAuras(kind: MercKind, player: Player, picks: readonly string[], stats: MercStats): MercAuraInfo[] {
  const out: MercAuraInfo[] = [];
  const hired = kind.aura?.({ picks, stats, player }) ?? null;
  if (hired?.level) {
    const curve = stats.skills.find((s) => s.id === (kind.skills[hired.id]?.curveOf ?? hired.id));
    const d2Level = curve ? curve.d2Level + Math.max(0, player.allSkills ?? 0) : undefined;
    out.push({
      id: hired.id as PassiveId,
      name: auraName(hired.id),
      level: hired.level,
      ...(d2Level !== undefined && { d2Level }),
      source: 'hired',
    });
  }
  const levels = gearAuraLevels(player);
  const d2 = gearAuraD2Levels(player);
  for (const [id, level] of Object.entries(levels)) {
    if (!level) continue;
    const gear: MercAuraInfo = {
      id: id as PassiveId,
      name: auraName(id),
      level,
      ...(d2[id] !== undefined && { d2Level: d2[id] }),
      source: 'gear',
    };
    const at = out.findIndex((aura) => aura.id === id);
    if (at < 0) out.push(gear);
    else if (level > out[at].level) out[at] = gear;
  }
  return out;
}

/** A compact line for the portrait's hover: `"Lv 17 Meditation (Gear)"`, `"Lv 12 Holy Freeze"`. */
function auraLine(aura: MercAuraInfo): string {
  const parts = [tr('Lv'), String(aura.d2Level ?? aura.level), tr(aura.name)];
  if (aura.source === 'gear') parts.push(tr('(Gear)'));
  return parts.join(' ');
}

/**
 * The auras a hireling of `type` bears at `level` with `picks`, `worn` and `wares`: his hire's aura (desertAura /
 * `kind.aura`) and each his gear grants (gearAuraLevels + gearAuraD2Levels), for his panel and portrait (HOR-8232).
 */
export function mercActiveAuras(type: MercType, level: number, picks: readonly string[] = TEMPLATE[type], worn: Worn = {}, wares: MercWares = NO_WARES): MercAuraInfo[] {
  const kind = kindOf(type);
  if (!kind) return [];
  const player = mercPlayer(type, level, picks, worn, MERC_LIFE.normal, wares);
  return collectAuras(kind, player, picks, mercStats(type, player.level));
}

/** The art the auras on `worn` draw on him and strike with, met or not, for a hero of another class to load (classes/art.ts borrow). */
export function mercGearAuraArt(worn: Worn | undefined): string[] {
  const totals: Partial<Record<string, number>> = gearTotals(worn ?? {});
  return Object.keys(totals).flatMap((stat) => (stat.startsWith('aura:') && totals[stat]! > 0 ? gearAuraArt(stat.slice(5)) : []));
}

/** The skills his gear's procs cast from `worn`, with their kits, for a hero of another class to load (HOR-3552). */
export function mercGearProcKits(worn: Worn | undefined): [Kit, SkillId][] {
  const totals = gearTotals(worn ?? {});
  // His left hand's too, which roll only on its blows (HOR-4644).
  return [...mercGearSkillKits(totals), ...mercGearSkillKits(leftHandTotals(totals) ?? {})];
}

/** The curse overlays his gear's passives lay from `worn` (Lower Resist's, HOR-5980), for the hero's run to load. */
export function mercGearCurseArt(worn: Worn | undefined): string[] {
  const totals = gearTotals(worn ?? {});
  return [...new Set([...gearCurseArt(totals), ...gearCurseArt(leftHandTotals(totals) ?? {})])];
}

/**
 * His gear's procs rolled this frame (HOR-3552, gearSkills.ts), cast from him as his, after the frame's hits as hers
 * are: at his place, with his gear and his rests, his on the meter.
 */
export function castMercGear(world: World, ready?: (id: SkillId) => boolean) {
  const merc = mercOf(world);
  if (merc && !merc.dead && merc.body.standing) actAs(world, merc.player, () => castMercProcs(world, ready));
  // Fallen, what he rolled as he fell goes with him (HOR-3570): it cast when he was revived.
  else if (merc) dropMercProcs(merc.player);
}

function step(world: World, merc: Merc, dt: number) {
  const hero = world.player;
  merc.modeTime += dt;
  merc.hitFlash = Math.max(0, merc.hitFlash - dt);
  if (merc.dead) {
    merc.body.standing = false;
    dying(merc, dt);
    // Up again on his own once his seconds are out (HOR-8762), as a resurrection brings him; the save told.
    if (merc.fallen >= MERC_BACK && reviveMerc(world)) merc.onBack?.();
    return;
  }
  // His level is hers, from his type's hire level on (D2's 98 at most).
  if (hero.level < merc.joins) {
    merc.body.standing = false;
    if (merc.sprite) merc.sprite.visible = false;
    return;
  }
  const level = Math.min(MAX_MERC_LEVEL, hero.level);
  // His stage's share of his life too (mercLifeShare): a run continued past Baal goes on into the next difficulty.
  const share = mercLifeShare(world);
  if (level !== merc.player.level || share !== lifeShareOf(merc.player)) merc.stats = setMercLevel(merc.player, merc.type, level, merc.picks, merc.worn, share);
  if (!merc.body.standing) {
    // He walks in at her side as she reaches his level.
    merc.body.standing = true;
    place(world, merc);
  }
  const { player } = merc;
  // What struck him since his last frame took him to none: he falls before he regains any.
  if (player.life <= 0) return fall(world, merc);
  player.life = Math.min(player.maxLife, player.life + player.regen * dt);
  if (player.hurtFlash > 0) {
    merc.hitFlash = HIT_FLASH;
    player.hurtFlash = 0;
  }
  // Inner Sight's lowered guard runs out on its clock whatever her class (the classes that lay none don't tick it).
  updateAfflictions(world, dt);
  act(world, merc, dt);
  holdLine(world, merc);
  show(world, merc);
}

/** He falls: his death plays, his body fades, and he stays dead (the save is told at once). */
function fall(world: World, merc: Merc) {
  merc.dead = true;
  merc.fallen = 0;
  merc.body.standing = false;
  merc.body.fellAt = world.time;
  merc.player.life = 0;
  merc.target = null;
  merc.action = null;
  setMode(merc, 'DT');
  play(merc.kind.deathSound ?? `${mercSound(merc.type)}.death`, { at: merc.player });
  world.events.push({ type: 'banner', text: `${mercName(merc.type, merc.name)} has fallen`, key: 'merc-fell' });
  merc.onDeath();
}

/** At her side, behind her: where he comes in, out of a portal, and after a warp; in Tristram's map, on its streets. */
function place(world: World, merc: Merc) {
  merc.away = hordeSide(world);
  const spot = open(world, heel(world, merc.kind.behind, merc.away));
  merc.player.x = spot.x;
  merc.player.y = spot.y;
  merc.target = null;
}

/** `spot`, or in Tristram's map (HOR-2113) the nearest of its streets to it: never in a wall. */
function open(world: World, spot: { x: number; y: number }) {
  return world.walls ? world.walls.nearestOpen(spot.x, spot.y) : spot;
}

/**
 * His place by the hero: his type's distance from her on her far side from the horde round her (HOR-2609), so she
 * stands between him and it, as D2's hireling keeps behind his hero from what she faces. With no horde to one side of
 * her (none near, or all round her), behind her, the way she isn't facing. A hero who kites faces away from what chases
 * her, so behind her was the chase's side: he stood in its way and fell in Act I in nearly every run.
 */
function heel(world: World, behind: number, away: { x: number; y: number } | null = null) {
  const { player } = world;
  if (away) return { x: player.x + away.x * behind, y: player.y + away.y * behind };
  const fx = player.facingX || 0;
  const fy = player.facingY || 1;
  const length = SimMath.hypot(fx, fy) || 1;
  return { x: player.x - (fx / length) * behind, y: player.y - (fy / length) * behind };
}

/** How far round the hero the horde's side is read (hordeSide): about the view's half-height. */
const HORDE_REACH = 400;
/** How far off her the horde's middle must stand, in world units, for it to have a side. */
const HORDE_SIDE = 60;

/**
 * The way from the middle of the monsters within HORDE_REACH of the hero to her, as a unit vector: where she has her
 * back to them. Null with fewer than three near, or with them so evenly round her that their middle is on her.
 */
export function hordeSide(world: Pick<World, 'player' | 'grid'>): { x: number; y: number } | null {
  const hero = world.player;
  let x = 0;
  let y = 0;
  let n = 0;
  world.grid.query(hero.x, hero.y, HORDE_REACH, (e) => {
    if (e.dead || e.rank === 'breakable') return;
    const dx = e.x - hero.x;
    const dy = e.y - hero.y;
    if (dx * dx + dy * dy > HORDE_REACH * HORDE_REACH) return;
    x += dx;
    y += dy;
    n++;
  });
  if (n < 3) return null;
  const d = SimMath.hypot(x / n, y / n);
  return d < HORDE_SIDE ? null : { x: -x / n / d, y: -y / n / d };
}

function act(world: World, merc: Merc, dt: number) {
  const { player } = merc;
  const hero = world.player;
  merc.attackIn -= dt;
  const fromHero = SimMath.hypot(hero.x - player.x, hero.y - player.y);
  if (fromHero > PET_WARP) place(world, merc);
  if (SimMath.hypot(hero.x - merc.anchor.x, hero.y - merc.anchor.y) > STAND) merc.anchor = { x: hero.x, y: hero.y, since: world.time };

  // An attack plays out; it lands halfway.
  if (merc.mode === 'A1' || merc.mode === 'SC') {
    if (!merc.struck && merc.modeTime >= merc.swing * IMPACT) {
      merc.struck = true;
      land(world, merc);
    }
    if (merc.modeTime < merc.swing) return;
    setMode(merc, 'NU');
  }

  merc.retarget -= dt;
  // Farther from her than LEASH he lets the fight go and comes back to her first, as D2's merc keeps by his hero.
  if (fromHero > LEASH) {
    merc.target = null;
    merc.action = null;
  } else if (!valid(merc.target) || merc.retarget <= 0) {
    merc.retarget = RETARGET;
    merc.target = pickTarget(world, merc);
  } else if (merc.kind.melee && !onHer(hero, merc.target)) {
    // A melee one fighting out past GUARD (HOR-2735) turns, between blows, to one that reaches her, and lets his mark
    // go to follow her once she moves off.
    const near = pickTarget(world, merc);
    if (!holding(world, merc) || (near && onHer(hero, near))) merc.target = near;
  }
  if (merc.retarget === RETARGET || !merc.target) merc.away = hordeSide(world);
  const t = merc.target;
  // He fights from by her (HOR-2609), as D2's hireling breaks off to follow his hero. Each blow roots him; without this
  // he stood where the last one left him while she ran on, and was left at the leash's end on the side she fled, the
  // horde's. A ranged one walks back to his place once he's DRIFT from it; a melee one, once he's farther from her than
  // a swing past his mark, or past GUARD for a mark on her (meleeBreak). Not while he walks into the reach of an action he's chosen
  // (MercKind.reach: the Iron Wolf's sword, Inferno, Static Field): it ends as that action lands (land).
  // A ranged one hurries back (HOR-9419): at the pace he walked it, slower than her near it, he never reached a place
  // that moved with her and ran the whole time she walked, shooting about once in 20 s. Hurrying, he reaches it and
  // shoots from there till he's DRIFT from it again, as D2's hireling fights while within its follow radius of its hero.
  if (t && !merc.action && (merc.kind.melee ? fromHero > meleeBreak(hero, t) && keepPlace(world, merc, dt) : keepPlace(world, merc, dt, DRIFT, true))) return;
  // A melee one runs at what's out of his swing first.
  const apart = t ? SimMath.hypot(t.x - player.x, t.y - player.y) : 0;
  if (t && merc.kind.melee && apart - player.radius - t.radius > MELEE_REACH) {
    face(merc, t.x - player.x, t.y - player.y);
    run(world, merc, t, Math.max(player.speed, hero.speed), dt);
    return;
  }
  if (t) {
    face(merc, t.x - player.x, t.y - player.y);
    if (merc.attackIn <= 0) {
      // Chosen once, then held while he walks into its reach (MercKind.reach: the Iron Wolf's sword, HOR-1684).
      merc.action ??= choose(world, merc);
      const reach = merc.kind.reach?.(merc, merc.action) ?? Infinity;
      if (apart - player.radius - t.radius > reach) {
        run(world, merc, t, Math.max(player.speed, hero.speed), dt);
        return;
      }
      const time = merc.kind.attackTime;
      const swing = merc.kind.swing?.(merc, merc.action);
      merc.swing = swing?.time ?? (typeof time === 'number' ? time : time(merc));
      merc.attackIn = merc.swing;
      merc.struck = false;
      setMode(merc, swing?.mode ?? 'A1');
    } else if (merc.mode !== 'NU') setMode(merc, 'NU');
    return;
  }
  merc.action = null;
  // A ranged one past LEASH, who let the fight go, hurries back to it too (HOR-9419): a shot's root at her 1.5× left him
  // there, and at the pace he walked he never came back into it.
  if (!keepPlace(world, merc, dt, SLACK, !merc.kind.melee && fromHero > LEASH) && merc.mode !== 'NU') setMode(merc, 'NU');
}

/**
 * He walks to his place by her (heel) once he's `slack` from it, or SLACK; true while he walks. `hurry`: at CATCH_UP's
 * pace all the way, for a ranged one between shots (HOR-9419).
 */
function keepPlace(world: World, merc: Merc, dt: number, slack = SLACK, hurry = false) {
  const { player } = merc;
  const hero = world.player;
  const spot = open(world, heel(world, merc.kind.behind, merc.away));
  const dx = spot.x - player.x;
  const dy = spot.y - player.y;
  const d = SimMath.hypot(dx, dy);
  // Standing, he lets her turn about without running round her; running, he comes right up to his place.
  if (d < (merc.mode === 'RN' ? 12 : slack)) return false;
  const pace = Math.max(player.speed, hero.speed) * (hurry || d > CATCH_UP ? 1.5 : d > 60 ? 1.1 : 0.8);
  face(merc, dx, dy);
  run(world, merc, spot, pace, dt);
  return true;
}

/**
 * He runs at `to` at `pace`, no farther than it, his run's frames going with the floor covered. In Tristram's map
 * (HOR-2113) he takes its streets round its walls and slides along them, as she and the monsters do (HOR-2032), in steps
 * of a few units so a slow frame doesn't take him through one a subtile thick.
 */
function run(world: World, merc: Merc, to: { x: number; y: number }, pace: number, dt: number) {
  const { player } = merc;
  if (merc.mode !== 'RN') setMode(merc, 'RN');
  const dx = to.x - player.x;
  const dy = to.y - player.y;
  const most = SimMath.hypot(dx, dy);
  const walls = world.walls;
  const way = walls ? walls.follow(player, to, world.time) : { x: dx / most, y: dy / most };
  const step = Math.min(pace * dt, most);
  if (walls) {
    face(merc, way.x, way.y);
    const steps = Math.max(1, Math.ceil(step / 4));
    for (let i = 0; i < steps; i++) {
      const next = walls.slide(player.x, player.y, (way.x * step) / steps, (way.y * step) / steps);
      player.x = next.x;
      player.y = next.y;
    }
  } else {
    player.x += way.x * step;
    player.y += way.y * step;
  }
  const anim = merc.look?.RN;
  if (anim) merc.walkFrames += dt * walkRate(anim, way.x * pace, way.y * pace, undefined, RUN_FPS);
}

/**
 * What his attack is, as D2's AI rolls a hireling's skills in hireling.txt's order: each pick its Chance in 100, a
 * lasting buff on him or the hero (MercSkill.lasts) only once it's run out, an aura (MercSkill.always) never; his plain
 * attack when none comes up.
 */
function choose(world: World, merc: Merc): string {
  for (const pick of mercPicks(merc.type, merc.picks, merc.stats, merc.player.allSkills)) {
    if (merc.kind.skills[pick.id]?.always || world.time < (merc.until[pick.id] ?? -Infinity)) continue;
    if (simRandom() * 100 < pick.chance) return pick.id;
  }
  return 'attack';
}

/** His attack lands: a pick of his, the classes' own skill cast as him at his level, or his plain attack. */
function land(world: World, merc: Merc) {
  const action = merc.action;
  merc.action = null;
  actAs(world, merc.player, () => {
    const t = merc.target && isTarget(merc.target) ? merc.target : null;
    const pick = action && action !== 'attack' ? mercPicks(merc.type, [action], merc.stats, merc.player.allSkills)[0] : undefined;
    const skill = pick && merc.kind.skills[pick.id];
    if (pick && skill) {
      if (skill.aimed && !t) return;
      const lasts = skill.lasts?.(pick.d2Level);
      if (lasts) merc.until[pick.id] = world.time + lasts;
      skill.cast(world, merc, pick.level, pick.d2Level, t);
      skillCast(pick.id);
      return;
    }
    if (t) merc.kind.attack(world, merc, t);
  });
}

/** Whether she holds her ground (HOR-2735): kept within STAND of one spot for HOLD seconds. */
const holding = (world: World, merc: Merc) => world.time - merc.anchor.since >= HOLD;

/** Whether `e` is within GUARD of her: a melee one's first marks (HOR-2609). */
const onHer = (hero: { x: number; y: number }, e: Enemy) => (e.x - hero.x) ** 2 + (e.y - hero.y) ** 2 <= GUARD * GUARD;

/**
 * How far from her a melee one fights before he breaks off to his place (HOR-2609, HOR-2735): a swing past GUARD for a
 * mark on her, a swing past his mark for one farther out, never past LEASH.
 */
function meleeBreak(hero: { x: number; y: number }, t: Enemy) {
  return Math.min(LEASH, Math.max(GUARD, SimMath.hypot(t.x - hero.x, t.y - hero.y)) + MELEE_REACH);
}

/**
 * The act boss first while it stands within his reach, else the nearest monster his shot can hurt; a melee one's from
 * those within GUARD of her (HOR-2609), else, with none that near while she holds her ground, from those within LEASH of
 * her (HOR-2735).
 */
function pickTarget(world: World, merc: Merc): Enemy | null {
  const { player } = merc;
  const hero = world.player;
  const boss = world.actBoss;
  const range = merc.kind.range;
  if (boss && isTarget(boss) && (boss.x - player.x) ** 2 + (boss.y - player.y) ** 2 <= range * range) return boss;
  return actAs(world, player, () => {
    world.element = 'physical';
    world.source = 'merc.attack';
    if (!merc.kind.melee) return nearestEnemies(world, 1, range)[0] ?? null;
    // A melee one fights what reaches her (HOR-2609): the nearest to him of those within GUARD of her, not the wave
    // on its way. Charging what came within his reach of himself, he met the horde before she did and fell in Act I.
    // With nothing that near her, the nearest to him within his LEASH of her (HOR-2735): a hero who keeps the horde
    // off had a merc who never fought, as D2's hireling takes on what's near him and his hero.
    const nearest = (guard: number) => {
      let best: Enemy | null = null;
      let bestD2 = 0;
      for (const e of world.enemies) {
        if (!isTarget(e) || (e.x - hero.x) ** 2 + (e.y - hero.y) ** 2 > guard * guard) continue;
        const d2 = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
        if (d2 > range * range || shrugsOff(world, e) || (best && d2 >= bestD2)) continue;
        best = e;
        bestD2 = d2;
      }
      return best;
    };
    return nearest(GUARD) ?? (holding(world, merc) ? nearest(LEASH) : null);
  });
}

const valid = (e: Enemy | null): e is Enemy => !!e && isTarget(e);

/**
 * Monsters overlapping him are shoved back, he a little the other way (minions.ts's crowd): he body-blocks the horde,
 * as D2's mercs block paths. Act bosses shove through anything.
 */
function holdLine(world: World, merc: Merc) {
  const { player } = merc;
  const walls = world.walls;
  const before = walls && { x: player.x, y: player.y };
  world.grid.query(player.x, player.y, player.radius + MAX_RADIUS, (e) => {
    if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss') return;
    const ox = e.x - player.x;
    const oy = e.y - player.y;
    const min = player.radius + e.radius;
    const d2 = ox * ox + oy * oy;
    if (d2 >= min * min || d2 === 0) return;
    const push = (min - Math.sqrt(d2)) / Math.sqrt(d2);
    // In Tristram's map (HOR-2113) neither is shoved into a wall, as the monsters' own jostling never shoves them in.
    if (!walls || !walls.blocked(e.x + ox * push * 0.7, e.y + oy * push * 0.7)) {
      e.x += ox * push * 0.7;
      e.y += oy * push * 0.7;
    }
    player.x -= ox * push * 0.15;
    player.y -= oy * push * 0.15;
  });
  if (before && walls.blocked(player.x, player.y)) ({ x: player.x, y: player.y } = before);
}

function face(merc: Merc, dx: number, dy: number) {
  if (!dx && !dy) return;
  merc.facingX = dx;
  merc.facingY = dy;
}

function setMode(merc: Merc, mode: Mode) {
  merc.mode = mode;
  merc.modeTime = 0;
}

/** His sprite, made once he has a look or a stand-in: in world.layer, sorted with the units. */
function spriteOf(world: World, merc: Merc) {
  if (merc.sprite && !merc.sprite.destroyed) return merc.sprite;
  const pose = merc.look?.NU;
  const sprite = new Sprite(pose ? pose.frames[0][0] : world.art.projectiles.default);
  if (!pose) {
    sprite.anchor.set(0.5);
    sprite.scale.set(merc.player.radius / 4);
  }
  world.layer.addChild(sprite);
  merc.sprite = sprite;
  return sprite;
}

function show(world: World, merc: Merc) {
  const sprite = spriteOf(world, merc);
  sprite.visible = true;
  const look = merc.look;
  if (merc.mode === 'A1' || merc.mode === 'SC') {
    const anim = look?.[merc.mode] ?? look?.A1 ?? look?.NU;
    draw(sprite, merc, anim, (anim?.framesPerDirection ?? 1) / merc.swing, false);
  }
  else if (merc.mode === 'RN') draw(sprite, merc, look?.RN ?? look?.NU, 1, true, merc.walkFrames);
  else draw(sprite, merc, look?.NU, look?.NU?.fps ?? IDLE_FPS);
  sprite.position.set(merc.player.x, merc.player.y);
  sprite.zIndex = merc.player.y;
  sprite.tint = merc.hitFlash > 0 ? 0xff7070 : (merc.kind.drawn?.tint ?? 0xffffff);
  // VIDEO OPTIONS' MERCENARY (HOR-8666): the page's setting, drawn each frame, never the world's.
  sprite.alpha = mercOpacity();
}

function draw(sprite: Sprite, merc: Merc, anim: Anim | undefined, fps: number, loop = true, time = merc.modeTime) {
  if (!anim) return;
  const direction = d2Direction(merc.facingX, merc.facingY, anim.directions) % anim.directions;
  sprite.texture = animFrame(anim, direction, time, fps, loop);
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  // His art draws at 1, as the hero's (or his kind's own size, HOR-9101): a sprite made as the stand-in before his look
  // loaded keeps its size otherwise (HOR-2284).
  sprite.scale.set(merc.kind.drawn?.scale ?? 1);
}

/** His death, a moment on the floor, then his body fades and he's gone from the field. */
function dying(merc: Merc, dt: number) {
  merc.fallen += dt;
  const sprite = merc.sprite;
  if (!sprite || sprite.destroyed || !sprite.visible) return;
  const anim = merc.look?.DT;
  const played = anim ? anim.framesPerDirection / (anim.fps ?? DEATH_FPS) : 0.3;
  const fade = (merc.fallen - played - LIE) / FADE;
  if (fade >= 1) {
    sprite.visible = false;
    return;
  }
  draw(sprite, merc, anim, anim?.fps ?? DEATH_FPS, false, merc.fallen);
  sprite.zIndex = merc.fallen >= played ? bodyZ(merc.player.y) : merc.player.y - 1;
  sprite.tint = merc.kind.drawn?.tint ?? 0xffffff;
  sprite.alpha = (anim ? 1 - Math.max(0, fade) : Math.max(0, 1 - merc.fallen / 0.3)) * mercOpacity();
}
