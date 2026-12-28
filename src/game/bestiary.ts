import { PRIMES, UBER_LEVELS, UBERS } from './acts/pandemonium.ts';
import type { CatalogMonster, D2MonsterData, DifficultyStats, ElementalAttack, MonsterSounds } from './catalog.ts';
import { COLD_EFFECT } from './chill.ts';
import { d2Average } from './classes/d2Damage.ts';
import { PHONE } from './config.ts';
import { DIFFICULTIES, DIFFICULTY, takenShares, type Difficulty } from './difficulty.ts';
import type { AnimSet } from './sprites.ts';
import type { Element } from './types.ts';
import { SimMath } from './simMath.ts';

/**
 * Monster types: what the game knows about a monster before spawning it. With public/d2 extracted they come from
 * D2's own tables (monster-catalog.json) through `monsterType(monstatsId)`; without it, the hand-tuned FALLBACKS below
 * stand in, drawn with units.json art or placeholder shapes.
 *
 * D2's numbers are scaled for a survivors pace but keep their ratios: a Zombie has four times a Fallen's life
 * because monstats says so, and Andariel walks at 8 where a Fallen walks at 5.
 */

/** Hand-tuned monsters, drawn with units.json art (tools/extract-units.ts) or shapes. Act II–V placeholders use these. */
export type FallbackKind =
  | 'fallen'
  | 'quillRat'
  | 'zombie'
  | 'skeleton'
  | 'bloodHawk'
  | 'corruptRogue'
  | 'goatman'
  | 'brute'
  | 'andariel'
  | 'duriel'
  | 'mephisto'
  | 'diablo'
  | 'baal'
  | 'barrel'
  | 'urn'
  /** One of D2's other containers among the scenery, which draws it (scenery.ts updateContainers, HOR-1117). */
  | 'container';

/** How a monster fights. */
export type Behaviour =
  /** Walks at you and swings (Fallen, Zombies, Goatmen). */
  | 'melee'
  /** Keeps its distance and shoots (Dark Rangers, Quill Rats), swinging only when cornered. */
  | 'ranged'
  /** A ranged caster that also raises dead kin (Fallen Shamans). */
  | 'shaman'
  /** Stands still and spawns (Foul Crow Nests). */
  | 'nest'
  /** Swoops in, strikes and wheels away (Foul Crows). */
  | 'hawk'
  | 'andariel'
  | 'bloodRaven'
  /** Greater Mummies (Radament): unholy bolts and poison breath from a distance, raising the undead that fall near them. */
  | 'greaterMummy'
  /** Sand Leapers jump at you from a distance. */
  | 'leaper'
  /** Claw Vipers rush at you (SerpentCharge: their walk, quickened, then A2). */
  | 'charger'
  /** Sand Maggots spit and lay eggs; their eggs hatch into the young. */
  | 'maggot'
  | 'egg'
  /** The Summoner: glacial spikes, fire balls and frost novas. */
  | 'summoner'
  /** Duriel: Holy Freeze around him, his charge, and A1/A2 jab and smite. */
  | 'duriel'
  /** Zakarum priests: they keep their distance, shoot their lightning and heal the hurt around them (S1). */
  | 'priest'
  /**
   * The High Council: they walk up, shoot their lightning and heal the hurt around them (S1) as priests do; in your reach
   * they engage you in melee, and don't heal while engaged (enemies.ts council, HOR-3966).
   */
  | 'council'
  /** Arach (Poison Spinners, Flame Spiders): they bite, and spin a web at you on A2 that slows you (SpiderLay). */
  | 'spider'
  /** Mephisto: his melee, and on A2 Lightning, Charged Bolts, his skull missile, Frost Nova, Blizzard and Poison Nova. */
  | 'mephisto'
  /** Izual: his cold melee, and a Frost Nova (SC) when you're near. */
  | 'izual'
  /** Oblivion Knights: they keep their distance and shoot (Bone Spirit, their missile), and curse you with Decrepify on S2. */
  | 'knight'
  /** Balrogs, Pit Lords and Venom Lords: they walk up and hit, and breathe their Inferno (S1) at you from close by. */
  | 'breather'
  /**
   * Corpulents and Corpse Spitters (Regurgitator AI): they walk up and hit, and now and then eat a corpse (S1) to spit it
   * at you (A2) from out of your reach.
   */
  | 'spitter'
  /** Vile Mothers (Flesh Spawners, Stygian Hags, Grotesques): they walk up and hit, and give birth to their young on S1. */
  | 'vileMother'
  /**
   * Diablo: A1/A2 melee; Red Lightning Hose (SC), Fire Nova (S1), Cold Touch (S2), Firestorm and Bone Prison (S3).
   * His run (DiabRun, 22 MB of RN) is left out.
   */
  | 'diablo'
  /** Diablo's Bone Prison: its pieces only stand where they rose, holding you in, until broken or crumbled. */
  | 'prison'
  /** Demon Imps: they keep their distance and shoot, and blink elsewhere now and then (Imp Teleport, S1). */
  | 'imp'
  /** Siege Beasts: a charge that ends in a blow, with an imp riding on their backs until they fall. */
  | 'siege'
  /** Death Maulers: they claw, and from a distance dig their claws in to burst spikes out of the ground under you (A2). */
  | 'mauler'
  /** Frozen Horrors: they claw, and breathe an Arctic Blast at you from close by (A2). */
  | 'horror'
  /** The Reanimated Horde: a charge, and they rise again once after they fall (Self-resurrect, S1). */
  | 'horde'
  /** Frenzied Ice Spawn: they run at you and burst (S1). */
  | 'suicide'
  /** Vile Witches and Stygian Furies: they keep their distance, shoot, and now and then curse you (S2). */
  | 'curser'
  /** Nihlathak: Corpse Explosion on the dead around you, his Arctic Blast, and a teleport away when you close in. */
  | 'nihlathak'
  /** The Ancients: Talic's Whirlwind, Korlic's Leap Attack, Madawc's throwing axes and Shout. */
  | 'ancient'
  /** Baal's Festering Appendages: they rise out of the ground (S1), lash at you (A1) and sink back. */
  | 'tentacle'
  /** Baal: Hoarfrost, Incineration, Mana Rift, Festering Appendages, Vile Effigy and his teleport. */
  | 'baal'
  /** Barrels, urns and D2's other containers. */
  | 'prop';

/** What a monster's hit does to the player beyond its damage. */
export interface HitEffect {
  type: 'pois' | 'cold' | 'fire' | 'ltng';
  /** Extra damage (fire, lightning, cold) or damage per second (poison). */
  damage: number;
  /** Seconds: poison's length, cold's chill. */
  duration: number;
  /** The share of hits it comes with (monstats El1Pct: a Flame Spider's fire burns on 40% of its bites); absent: every hit. */
  chance?: number;
  /**
   * Seconds a cold hit freezes for (the Summoner's Glacial Spike, HOR-1242), which on the hero is a chill of that length,
   * as D2 1.14d's freeze on a player (playerAfflictions.ts freezePlayer, HOR-8238); absent: it chills alone.
   */
  freeze?: number;
}

export interface Attack {
  /** The D2 mode it plays: A1, A2, S1… or SC. */
  mode: string;
  /** Damage of one hit, survivor-scaled. */
  damage: number;
  /** The missiles.txt row it fires on the animation's missile frame, or null for a swing. */
  missile: string | null;
  effect: HitEffect | null;
  /**
   * A shot whose missile carries none of the monster's own damage (missiles.txt SrcDamage, as a skill's missiles mostly
   * don't: an Oblivion Knight's skull and Bone Spirit, a Fallen Shaman's fire): what the missile deals itself,
   * survivor-scaled, its magic at the monster's skill level included; its element is the missile's own (missileEffect).
   * Absent for a shot that carries the monster's damage (an arrow, a Gloam's bolt), or with an extraction from before.
   */
  ownDamage?: number;
}

export interface MonsterType {
  /** monstats.txt Id (catalog) or a FallbackKind. */
  id: string;
  name: string;
  /** monsters.json look, or null to draw `art`. */
  look: string | null;
  /** units.json unit and placeholder shape it falls back to. */
  art: FallbackKind;
  /** monstats MonType (fallen, zombie, corruptrogue…): shamans raise dead of their own family. */
  family: string;
  life: number;
  /** World units per second: its walk, at its D2 Velocity (approachVelocity). */
  speed: number;
  /**
   * World units per second while it chases her from within CHASE_RANGE (enemies.ts chase): its D2 Run for an AI that runs
   * at its target, its walk otherwise (approachVelocity, HOR-458).
   */
  chaseSpeed: number;
  /** D2 velocity it walks at, so its walk cycle can keep pace with the ground (0 = unknown). */
  velocity: number;
  radius: number;
  /** monstats2 SizeX: the subtiles it stands on (1–3). */
  size: number;
  /** The chance gear's Knockback moves it on a hit (knockChance). */
  knockback: number;
  xp: number;
  /** monstats Level on Normal (D2's monster level there), or 0 for a stand-in (experience.ts). */
  level: number;
  /** monstats Level on the difficulty playing (Level(N), Level(H)): `level` on Normal and for a stand-in. */
  hardLevel: number;
  /** Placeholder shape colour. */
  tint: number;
  behaviour: Behaviour;
  melee: Attack[];
  ranged: Attack[];
  /** Modes the game plays for it: what the act loader brings in. */
  modes: string[];
  /** monsounds Id (audio keys `mon.<sound>.<event>`), or null for the fallback keys `<art>.hit` / `<art>.death`. */
  sound: string | null;
  /** The set its champions and uniques use (monstats UMonSound). */
  uniqueSound: string | null;
  soundTiming: MonsterSounds | null;
  /**
   * Who comes with it: minion types and how many (D2's party, each of its pack brings one), then its own pack size as
   * D2's field rolls it (one for the Fallen and the Scarabs, whose party is their pack: FIELD_LONE).
   */
  minions: string[];
  party: [number, number];
  group: [number, number];
  /** What a nest or summoner keeps bringing. */
  spawns: string | null;
  flying: boolean;
  /** A D2 boss already (monstats boss: Blood Raven, Griswold, the act bosses): its life is boss-sized. The Smith's is too (enemies.ts BOSS_SIZED). */
  boss: boolean;
  /** Missiles it may fire, its own and its attacks' (loaded with it), and the overlays its aura draws. */
  missiles: string[];
  /** monstats lUndead/hUndead: what a Greater Mummy can raise, and what +% Damage to Undead hurts more. */
  undead: boolean;
  /** monstats demon: what +% Damage to Demons hurts more. */
  demon: boolean;
  /** The overlay its aura draws under it (Duriel's Holy Freeze), or null. */
  aura: string | null;
  /** Frames of its skill sequences by skill (monseq.txt), for skills that play part of a mode (a maggot laying). */
  sequences: Record<string, number[]>;
  /** Monsters its skills raise (Diablo's Bone Prison pieces), loaded with it. */
  summons: string[];
  /**
   * D2's resistances on the difficulty, in percent by element: monstats' ResDm, ResMa, ResFi, ResLi, ResCo and ResPo
   * (and their (N)/(H) columns). Its damage of an element is times (100 - resistance)%, and it is immune at 100 or more
   * (combat.ts resistance, HOR-449). Absent ones are 0; a type without them (a fallback kind) is 100 to its `immune`.
   */
  resists?: Partial<Record<Element, number>>;
  /** Elements it takes nothing from: its 100%+ resistances, mostly Hell's (combat.ts isImmune). */
  immune: Element[];
  /** Its life over its Normal life on this difficulty (an act boss's boss-sizing goes by its Normal life, enemies.ts). */
  lifeGain: number;
  /**
   * What its every hit, missile, skill and elemental effect does over Normal on this difficulty: it multiplies its
   * might when it spawns (enemies.ts), so attacks here keep their Normal numbers.
   */
  damageGain: number;
  /** Its AI's chance to swing each time it thinks with the player in reach (MELEE_ODDS), 1 for every time. */
  meleeChance: number;
  /**
   * Its AI's chance to shoot each time it may, by how hurt it is (SHOT_ODDS: a Misshapen fires its lightning only once
   * it's below `hurt` of its life), or the same either way (SHOT_CHANCES: a Zakarum priest's cast? × ltng?); null
   * shoots whenever it may.
   */
  shotOdds: { hurt: number; healthy: number; wounded: number } | null;
  /** Its AI's monstats aip1–aip8 on this difficulty (monai.txt says which is which), or null (fallbacks, old extractions). */
  aip: number[] | null;
  /**
   * monstats Drain, Drain(N) or Drain(H) for this difficulty: the percent of Life and Mana Stolen that works on it
   * (strikes.ts). 0 for none (Skeletons; Mephisto on Nightmare and Hell); D2's usual 100 for a stand-in or an
   * extraction from before it was read.
   */
  drain: number;
  /**
   * monstats ColdEffect, ColdEffect(N) or ColdEffect(H) for this difficulty (HOR-5422): 0 or more and cold takes it
   * not, as D2's SUNITDMG_ApplyColdState, its freeze and Holy Freeze's aura skip it (Hell's wraiths and wisps,
   * Andariel; chill.ts), and a chill slows the rest by it, in percent (-33 is a third), as D2's does.
   * COLD_EFFECT for a stand-in or an extraction from before it was read.
   */
  coldEffect: number;
  /**
   * monstats2's light (HOR-4915): the subtiles it lights the floor about it (0 for none) and the colour its uniques light
   * in too (lighting.ts monsterLight). Unset: none, in white.
   */
  light?: { radius: number; color: number };
  /** monstats2 Bleed (HOR-4952): the blood it sprays as it's hit (cosmetics.ts bleed), 1 small, 2 small or large. */
  bleed?: 1 | 2;
  /** monstats2 localBlood 2: its blood is green. */
  greenBlood?: true;
  /** monstats2 Height (HOR-4953): the ice it shatters into (cosmetics.ts shatter), 1-4; unset for 0. */
  height?: number;
  /** monstats2 deadCol: it never shatters. */
  deadCol?: true;
  /** The overlays it dies under (HOR-4954, cosmetics.ts deathEffect), loaded with it. */
  death?: string[];
  /** The kind whose body it leaves (a Fetish Shaman's Fetish, HOR-4954). */
  endDeath?: string;
}

// Survivor scaling of D2's Normal-difficulty numbers; Nightmare and Hell scale from these (gain, difficulty.ts).
export const LIFE_PER_HP = 4;
export const DAMAGE_PER_D2 = 3;
/** A monster's elemental hit is at most this many times its physical hit (see effectOf). */
const ELEMENT_CAP = 3;
/** monstats Drain where there is none to read: D2's 100, what nearly every monster has on Normal. */
export const DRAIN = 100;
const SPEED_BASE = 20;
const SPEED_PER_VELOCITY = 14;
const EXP_PER_XP = 18;
const RADIUS_PER_SIZE = 5.5;
/**
 * The chance gear's Knockback moves a monster on a hit, by monstats2's size class (HOR-4876): D2 1.14d knocks back a
 * small one always, a large one a quarter of the time and the rest half; one with no knockback mode never (Izual, the
 * Ancients, nests and eggs), as D2 takes the blow as a get-hit instead.
 */
const KNOCK_CHANCE = { small: 1, medium: 0.5, large: 0.25, none: 0 } as const;

/** knockChance's, by SizeX for an extraction from before monstats2's flags were read, as the game had it then. */
function knockChance(knock: CatalogMonster['knock'], size: number) {
  return knock ? KNOCK_CHANCE[knock] : size <= 1 ? 1 : size === 2 ? 0.5 : 0.25;
}
/**
 * Poison: D2's elemental poison value × this, per second. D2 gives poison in 256ths of a point a frame, at 25 frames a
 * second (Andariel's spray's 32 is 3.1 a second), survivor-scaled like every hit.
 */
const POISON_DPS = (DAMAGE_PER_D2 * 25) / 256;
const MIN_POISON_SECONDS = 2;
const MAX_POISON_SECONDS = 4;

interface FallbackDef {
  name: string;
  life: number;
  speed: number;
  damage: number;
  radius: number;
  xp: number;
  tint: number;
}

// Tuned for fun, not taken from monstats.txt; only used when the catalog isn't extracted, and by Acts II–V for now.
export const FALLBACKS: Record<FallbackKind, FallbackDef> = {
  fallen: { name: 'Fallen', life: 10, speed: 72, damage: 5, radius: 10, xp: 1, tint: 0xc0503a },
  quillRat: { name: 'Quill Rat', life: 7, speed: 112, damage: 4, radius: 9, xp: 1, tint: 0x9a7a50 },
  zombie: { name: 'Zombie', life: 34, speed: 40, damage: 11, radius: 14, xp: 3, tint: 0x6f8f5a },
  skeleton: { name: 'Skeleton', life: 22, speed: 64, damage: 8, radius: 11, xp: 2, tint: 0xe0dccb },
  bloodHawk: { name: 'Blood Hawk', life: 9, speed: 150, damage: 6, radius: 9, xp: 1, tint: 0x8a2a2a },
  corruptRogue: { name: 'Corrupt Rogue', life: 45, speed: 82, damage: 12, radius: 11, xp: 3, tint: 0xb07ab0 },
  goatman: { name: 'Goatman', life: 55, speed: 70, damage: 14, radius: 13, xp: 4, tint: 0x8c6a46 },
  brute: { name: 'Brute', life: 140, speed: 48, damage: 22, radius: 20, xp: 8, tint: 0x7a7a9a },
  andariel: { name: 'Andariel', life: 8, speed: 70, damage: 20, radius: 20, xp: 5, tint: 0xa06090 },
  duriel: { name: 'Duriel', life: 30, speed: 60, damage: 28, radius: 26, xp: 5, tint: 0x8a7050 },
  mephisto: { name: 'Mephisto', life: 30, speed: 65, damage: 30, radius: 22, xp: 5, tint: 0x5070a0 },
  diablo: { name: 'Diablo', life: 40, speed: 75, damage: 35, radius: 26, xp: 5, tint: 0xd02020 },
  baal: { name: 'Baal', life: 50, speed: 70, damage: 40, radius: 26, xp: 5, tint: 0x9070c0 },
  barrel: { name: 'Barrel', life: 1, speed: 0, damage: 0, radius: 11, xp: 0, tint: 0x8a6a3a },
  urn: { name: 'Urn', life: 1, speed: 0, damage: 0, radius: 10, xp: 0, tint: 0xb0a080 },
  container: { name: 'Container', life: 1, speed: 0, damage: 0, radius: 10, xp: 0, tint: 0x8a7a5a },
  // A brazier or torch from the act's scenery (scenery.ts gives it its D2 art).
};

/** Which fallback a monstats Id falls back to, by name, when the catalog isn't there. First match wins. */
const FALLBACK_BY_ID: [RegExp, FallbackKind][] = [
  [/^fallen|^rakanishu/, 'fallen'],
  [/^quillrat/, 'quillRat'],
  [/^zombie|^griswold/, 'zombie'],
  [/^skeleton|^sk_|^skmage|^bonebreak/, 'skeleton'],
  [/^foulcrow|^crownest/, 'bloodHawk'],
  [/^corruptrogue|^cr_|^bloodraven|^countess/, 'corruptRogue'],
  [/^goatman|^bighead|^wraith|^fetish/, 'goatman'],
  [/^brute|^smith|^arach/, 'brute'],
  [/^andariel/, 'andariel'],
  [/^duriel/, 'duriel'],
  [/^mephisto/, 'mephisto'],
  [/^diablo/, 'diablo'],
  // Baal alone, and his clone (HOR-633): not every monstats Id that starts with baal. A Minion of Destruction (Lister the
  // Tormentor and his pack), one of Baal's High Priests (Bartuc) or a Festering Appendage whose own look was still
  // loading stood in as Baal himself in the Throne.
  [/^baalcrab|^baalclone/, 'baal'],
  // The Minions of Destruction are hulking clawed demons: the Gargantuan Beast's stand-in is the nearest.
  [/^baalminion/, 'brute'],
];

/** monstats AI → behaviour, where the AI is more than "walk up and hit". */
const BEHAVIOUR_BY_AI: Record<string, Behaviour> = {
  FallenShaman: 'shaman',
  FoulCrowNest: 'nest',
  BloodHawk: 'hawk',
  Andariel: 'andariel',
  BloodRaven: 'bloodRaven',
  // Act II.
  Vulture: 'hawk',
  GreaterMummy: 'greaterMummy',
  SandLeaper: 'leaper',
  ClawViper: 'charger',
  SandMaggot: 'maggot',
  MaggotEgg: 'egg',
  // Coldworm the Burrower lays Sand Maggots where she lies, like a nest.
  SandMaggotQueen: 'nest',
  Summoner: 'summoner',
  Duriel: 'duriel',
  // Act III.
  FetishShaman: 'shaman',
  Mosquito: 'hawk',
  Arach: 'spider',
  ZakarumPriest: 'priest',
  HighPriest: 'council',
  Mephisto: 'mephisto',
  // Act IV.
  Izual: 'izual',
  OblivionKnight: 'knight',
  Megademon: 'breather',
  Regurgitator: 'spitter',
  VileMother: 'vileMother',
  Diablo: 'diablo',
  // Diablo's Bone Prison pieces.
  Idle: 'prison',
  // Act V.
  Imp: 'imp',
  SiegeBeast: 'siege',
  DeathMauler: 'mauler',
  FrozenHorror: 'horror',
  ReanimatedHorde: 'horde',
  SuicideMinion: 'suicide',
  SuccubusWitch: 'curser',
  Nihlathak: 'nihlathak',
  Ancient: 'ancient',
  BaalTentacle: 'tentacle',
  BaalCrab: 'baal',
  // The ubers' AIs (HOR-6176, HOR-6185) play their base bosses': their minions are uberTristram.ts's (D2's UBER TWEAKs).
  UberIzual: 'izual',
  UberMephisto: 'mephisto',
  UberDiablo: 'diablo',
  UberBaal: 'baal',
  // Uber Diablo's demon hole, which spawns pit lords (its monstats spawn).
  EvilHole: 'nest',
};

/**
 * AIs that cast the missile skills monstats lists for them. Others list skills their AI never uses in Normal (a Dark
 * Stalker carries the Countess's firewall): those only fire their MissA1/MissA2… missiles. Add an AI here when an act
 * brings casters (Vampires, Skeleton Mages' skills…).
 */
const CASTER_AIS = new Set([
  'FallenShaman',
  'Andariel',
  'BloodRaven',
  'Vampire',
  'GreaterMummy',
  'Summoner',
  // Act III: Fetish Shamans' Fetish Inferno, Zakarum priests' and the Council's lightning and heal, Mephisto's A2 skills.
  'FetishShaman',
  'ZakarumPriest',
  'HighPriest',
  'Mephisto',
  'UberMephisto',
  // Act IV: Izual's Frost Nova, the knights' missiles, Bone Spirit and curses, Doom Casters' bolts, the Megademons'
  // Inferno, Diablo's skills.
  'Izual',
  'UberIzual',
  'AbyssKnight',
  'OblivionKnight',
  'FingerMage',
  'Megademon',
  'Diablo',
  'UberDiablo',
  // Act V: Succubi's and Vile Witches' bolts.
  'Succubus',
  'SuccubusWitch',
]);
/** Skills no behaviour plays, whose modes aren't loaded: Diablo's run (its RN alone is 22 MB) and his firewall. */
const UNPLAYED_SKILLS = new Set(['DiabRun', 'PrimeFirewall']);
/**
 * Skills monstats lists for a monster that its AI never casts. An Abyss Knight carries the Oblivion Knight's Bone Spirit,
 * but its AbyssKnight AI only shoots its skulls and raises Bone Armor (monai.txt gives it no Bone Spirit chance, as the
 * OblivionKnight AI's aip6 is): in D2 only the Oblivion Knights loose Bone Spirits.
 */
const UNCAST_SKILLS: Record<string, string[]> = { AbyssKnight: ['MonBoneSpirit'] };
/**
 * Behaviours that walk up and hit: they don't need a neutral (NU) animation. The Ancients and Baal stand on their walk's
 * first frame too, to keep their NU's memory for the act's crowded end.
 */
const WALKS_UP = new Set<Behaviour>([
  'melee',
  'hawk',
  'leaper',
  'charger',
  'duriel',
  'spider',
  'mephisto',
  'izual',
  'breather',
  'spitter',
  'vileMother',
  'diablo',
  'siege',
  'mauler',
  'horror',
  'horde',
  'suicide',
  'ancient',
  'baal',
]);
/**
 * Behaviours that hold a distance and shoot or cast (enemies.ts keepDistance) rather than walk up and hit: archers,
 * shamans, priests, Oblivion Knights, Storm Casters, imps, witches. An Ancient without a swing does too.
 */
const KEEPS_DISTANCE = new Set<Behaviour>(['ranged', 'shaman', 'bloodRaven', 'greaterMummy', 'summoner', 'priest', 'knight', 'imp', 'curser', 'nihlathak', 'maggot']);
export const keepsDistance = (type: Pick<MonsterType, 'behaviour' | 'melee'>) =>
  KEEPS_DISTANCE.has(type.behaviour) || (type.behaviour === 'ancient' && !type.melee.length);
/**
 * Modes a behaviour plays beyond its swings and shots: a maggot lays with the tail of its S1 (leapers leap with their A1,
 * chargers end a rush in A2: loaded already), a spider spins its web with A2, Vile Mothers give birth and Bone Prison
 * pieces rise with S1, an imp blinks on S1, a Death Mauler digs in with A2, the Horde rises again on S1… Absent ones
 * are skipped.
 */
const BEHAVIOUR_MODES: Partial<Record<Behaviour, string[]>> = {
  maggot: ['S1'],
  spider: ['A2'],
  vileMother: ['S1'],
  // A Corpse Spitter eats on S1 (RegurgitatorEat); its spit (A2) is loaded as its shot.
  spitter: ['S1'],
  prison: ['S1'],
  imp: ['S1'],
  mauler: ['A2'],
  horror: ['A2'],
  horde: ['S1'],
  suicide: ['S1'],
  curser: ['S2'],
  nihlathak: ['NU', 'A1', 'A2'],
  ancient: ['A1', 'S1', 'SC'],
  tentacle: ['NU', 'S1', 'A1'],
  // His SC (19 MB) and NU (9 MB) are left out, room the Throne's waves need as he loads: Vile Effigy comes on S3, and he
  // stands on his walk's first frame.
  baal: ['S1', 'S2', 'S3'],
};
/** Behaviours that cast what their skills.txt rows fire, beyond their shots (and the Ancients what they show). */
const SKILL_CASTERS = new Set<Behaviour>(['mephisto', 'diablo', 'mauler', 'horror', 'nihlathak', 'ancient', 'baal']);
/**
 * What else a behaviour shows: a healer's Healing overlay on whoever it heals, an imp's blink, and what Baal shows that
 * no column of his names, his teleport's flash and his clone's vanishing (extract-missiles.ts).
 */
const BEHAVIOUR_MISSILES: Partial<Record<Behaviour, string[]>> = {
  priest: ['healing'],
  council: ['healing'],
  imp: ['imp teleport'],
  baal: ['baalteleport', 'baalclonedeath'],
};
/** What Baal keeps bringing up around you: his Festering Appendages (loaded with him). */
const BAAL_TENTACLE = 'baaltentacle1';
/**
 * Kinds whose field group is one, whatever monstats' MinGrp-MaxGrp: D2GAME_PopulateRoom_6FC67190 (D2MOO
 * MonsterRegion.cpp) keeps 1-1 for `nBaseId` FALLEN1 and SCARAB1, and their party of their own kind makes the pack.
 */
const FIELD_LONE = new Set(['fallen1', 'scarab1']);
/** The Ancients hit for this much: their monstats damage is a token, D2 gives them their weapons' (survivor-scaled). */
const ANCIENT_HIT = 60;
/**
 * Which of an AI's monstats aip parameters (1–8) is its chance, in percent, to swing when the player is in reach
 * (monai.txt's "attack?"): D2 rolls it each time the monster thinks, every aidel frames, and one that doesn't swing
 * circles or stalls till it thinks again. A Fallen swings on half its thinks, a Sand Leaper half, a Goatman 80%. AIs
 * not here swing whenever they can: Zombies have no such chance, and act bosses keep their own pace.
 */
const MELEE_ODDS: Record<string, number> = {
  Fallen: 3,
  Skeleton: 3,
  Brute: 3,
  CorruptRogue: 3,
  CorruptLancer: 2,
  Goatman: 3,
  Wraith: 3,
  BloodHawk: 3,
  SandRaider: 3,
  PantherWoman: 2,
  SandLeaper: 2,
  Scarab: 1,
  Mummy: 3,
  Vulture: 1,
  ClawViper: 3,
  ClawViperEx: 3,
  SandMaggot: 4,
  MaggotLarva: 1,
  Swarm: 3,
  Baboon: 3,
  Mosquito: 3,
  Arach: 1,
  ThornHulk: 1,
  Fetish: 1,
  FrogDemon: 1,
  WillOWisp: 2,
  Vampire: 1,
  BatDemon: 3,
  PinHead: 1,
  ZakarumZealot: 1,
  DoomKnight: 1,
  VileMother: 4,
  VileDog: 1,
  Regurgitator: 1,
  Megademon: 3,
  Minion: 1,
  BloodLord: 1,
  DeathMauler: 1,
  FrozenHorror: 1,
  ReanimatedHorde: 1,
  SiegeBeast: 2,
};
/**
 * AIs whose shots go by how hurt they are (aip indices, monai.txt): Bigheads (the Afflicted, the Misshapen) count as
 * hurt below `hurt`% of their life, and fire at `healthy`% odds above it (none: they walk up and claw), `wounded`% below.
 */
const SHOT_ODDS: Record<string, { hurt: number; healthy: number; wounded: number }> = {
  Bighead: { hurt: 1, healthy: 3, wounded: 4 },
};
/**
 * AIs that shoot on a share of their thinks that is several aip chances rolled one after the other (aip indices). A
 * Zakarum priest that doesn't heal or swing casts on cast? (aip4) and then lightning on ltng? (aip3) of its thinks
 * (D2Game's AITHINK_Fn049_ZakarumPriest; its MonBlizzard has no shot here): a Sexton's bolt comes on 12.5% of them, a
 * Heirophant's on 21% (HOR-203). They used to shoot every 1.8-3.2 s, as archers do.
 */
const SHOT_CHANCES: Record<string, number[]> = { ZakarumPriest: [4, 3] };

/**
 * How fast a monster closes in, by the moves its D2 AI makes (HOR-211). Read from D2MOO's D2Game AiThink.cpp: a run is
 * AITACTICS_RunToTarget*, RunCloseToTargetUnit or the run-escape sub_6FCD06D0 (MONMODE_RUN, at monstats Run); a walk is
 * WalkToTarget*, sub_6FCD0410, sub_6FCD0E80, WalkInRadiusToTarget or the escape D2GAME_AICORE_Escape (MONMODE_WALK, at
 * Velocity), sped up only by an AITACTICS_SetVelocity just before it (STAT_VELOCITYPERCENT, MonsterMode.cpp).
 *
 * Of the AIs whose monsters have a Run above their Velocity in monstats, these only ever walk up, so they come on at
 * Velocity, not the average of Velocity and Run every other monster gets:
 * - Megademon (Balrogs, Pit Lords, Venom Lords; HOR-203), FingerMage (Doom Casters, Stranglers, Storm Casters: their
 *   Run/Velocity ratio speeds up a hurt one's escape, not its approach), DoomKnight (Doom Knights), HighPriest (the
 *   High Council), Izual, Griswold, Regurgitator (Corpulents, Corpse Spitters, Maw Fiends), VileDog (Flesh Beasts,
 *   Stygian Dogs, Grotesque Wyrms), Minion (Act V's Enslaved, Slayers, Hell Spawn, Ice Boars…), Arach (Arachs, Flame
 *   Spiders, Spider Magi), Baboon (Dune Beasts, Jungle Hunters, Doom Apes, Temple Guards, Night Marauders: the
 *   Run/Velocity speed-up is for its escape, and its walk back once healed), Brute (Snow Drifters: faster only as it's
 *   hurt, by the life it lost), ClawViper and ClawViperEx (Claw, Pit and Tomb Vipers, Salamanders, Serpent Magi),
 *   PantherJavelin (Slingers, Spear Cats, Night and Hell Slingers).
 * - Duriel, Siege Beasts and the Reanimated Horde walk too, and come on at their walk already as chargers do (their
 *   Run is their charge).
 *
 * Every other AI runs at its target (AITACTICS_RunToTarget*, RunCloseToTargetUnit): CorruptRogue, CorruptArcher and
 * CorruptLancer (on aip rolls, and archers to get out of reach), ZakarumZealot (on its run? roll), Zombie (once it's
 * aware of you), Blood Raven, the Fallen and the rest. It walks at Velocity until it has her in sight, then runs at Run
 * (HOR-458): it chases at Run from within enemies.ts CHASE_RANGE. Before HOR-458 it came on at the average of the two
 * all the way, so a Zealot (Velocity 6, Run 11) walked at 139; it now walks at 104 and chases at 174. Most of the field
 * has a Run no faster than its Velocity (a Fallen's 5 and 5), and walks as it did.
 */
const WALKERS = new Set([
  'Megademon',
  'FingerMage',
  'DoomKnight',
  'HighPriest',
  'Izual',
  'Griswold',
  'Regurgitator',
  'VileDog',
  'Minion',
  'Arach',
  'Baboon',
  'Brute',
  'ClawViper',
  'ClawViperEx',
  'PantherJavelin',
]);
/**
 * AIs that walk up faster than their Velocity: AITACTICS_SetVelocity before their approach's walk adds this share. A
 * Panther Woman walks up at 75% over hers (AITHINK_Fn018_PantherWoman), a Mosquito's approach doubles its (Fn024).
 */
const WALK_SPEEDUP: Record<string, number> = { PantherWoman: 0.75, Mosquito: 1 };

/**
 * The velocities a monster of D2 AI `ai` walks at (`walk`) and chases at (`chase`): its walk for both for the WALKERS
 * and chargers, its walk sped up for both for the WALK_SPEEDUP AIs, and its monstats Velocity and Run for an AI that runs
 * at its target (HOR-458).
 */
export function approachVelocity(ai: string, walk: number, run: number, charges = false) {
  if (WALK_SPEEDUP[ai]) return { walk: walk * (1 + WALK_SPEEDUP[ai]), chase: walk * (1 + WALK_SPEEDUP[ai]) };
  return { walk, chase: run > walk && !charges && !WALKERS.has(ai) ? run : walk };
}

/** Missiles a caster's skill names that aren't shots: wall makers and meteor centres place things rather than fly. */
const NOT_A_SHOT = /maker$|center$/;

let data: D2MonsterData | null = null;
let difficulty: Difficulty = 'normal';
/** Whether the run went on past Baal into it (HOR-383): its monsters take D2's jump in fuller shares (CONTINUED_TAKEN). */
let continued = false;
const types = new Map<string, MonsterType>();

/** Hands the extracted catalog to the bestiary; null keeps the hand-tuned fallbacks. */
export function useMonsterData(loaded: D2MonsterData | null) {
  data = loaded;
  types.clear();
}

export function monsterData() {
  return data;
}

/**
 * Monster types on `d` from here on: D2's Nightmare or Hell numbers, scaled like Normal's (difficulty.ts), in a run's
 * shares of its jump: TAKEN's, or CONTINUED_TAKEN's when the run went on past Baal into it (`past`).
 */
export function useDifficulty(d: Difficulty, past = false) {
  const on = d !== 'normal' && past;
  if (d === difficulty && on === continued) return;
  difficulty = d;
  continued = on;
  types.clear();
}

/**
 * The Pandemonium Event's ubers (HOR-6176, acts/pandemonium.ts), each his base boss's catalog entry where an extraction
 * from before them hasn't his own: Lilith drawn and fought as Andariel, the Forgotten Sands' Duriel as Duriel, the
 * Furnace of Pain's Izual as Izual.
 */
const UBER_STAND_INS: Record<string, string> = Object.fromEntries([
  ...UBER_LEVELS.map((level) => [UBERS[level].boss.monster, UBERS[level].boss.standIn]),
  // And Uber Tristram's three (HOR-6185) as Mephisto, Diablo and Baal.
  ...PRIMES.map((prime) => [prime.monster, prime.standIn]),
]);

/**
 * HOR-6842: on a phone, Uber Tristram's three are loaded with only these modes. All of theirs is 411 MB decoded (Diablo
 * 186, Baal 138, Mephisto 87), every byte of it what the fight must have, against a phone's 150 MB budget: iOS killed
 * the page 10 s to 4 min in. Stand, walk and the first attack are about 106 MB; what they cast borrows them
 * (primeAnims), and with no death of their own they fall without a body. A desktop loads all of it.
 */
export const PHONE_PRIME_MODES: ReadonlySet<string> = new Set(['NU', 'WL', 'A1']);
const PRIME_KINDS = new Set(PRIMES.map((prime) => prime.monster));

/** Whether `id` is one of Uber Tristram's three, loaded with PHONE_PRIME_MODES alone (on a phone). */
export function trimsPrimeArt(id: string, phone = PHONE) {
  return phone && PRIME_KINDS.has(id);
}

/**
 * The animations a Prime Evil of `id` plays from `set`: on a phone (trimsPrimeArt), each mode he has no art for borrows
 * one he has, his run his walk and the rest (his second attack, his casts) his first attack, so every skill still goes
 * off on its frame. Never his death: he falls without a body. A new set; the bank's own stays as it is.
 */
export function primeAnims(id: string, set: AnimSet, phone = PHONE): AnimSet {
  if (!trimsPrimeArt(id, phone) || !set.A1) return set;
  const borrowed: AnimSet = { ...set };
  for (const mode of ['A2', 'S1', 'S2', 'S3', 'S4', 'SC']) borrowed[mode] ??= set.A1;
  borrowed.RN ??= set.WL ?? set.A1;
  return borrowed;
}

/** The type for a monstats Id (fallen1, andariel) or a FallbackKind (fallen, barrel). */
export function monsterType(id: string): MonsterType {
  let type = types.get(id);
  if (!type) {
    const entry = data?.catalog.monsters[id] ?? (id in UBER_STAND_INS ? data?.catalog.monsters[UBER_STAND_INS[id]] : undefined);
    if (entry) type = fromCatalog(id, entry);
    else {
      if (data && !(id in FALLBACKS)) console.warn(`No monster ${id} in the catalog; using a stand-in`);
      type = fromFallback(id in FALLBACKS ? (id as FallbackKind) : fallbackFor(id), id);
    }
    // A phone loads the Prime Evils' art light (HOR-6842): every demand of theirs asks for these modes alone.
    if (trimsPrimeArt(id)) type = { ...type, modes: type.modes.filter((mode) => PHONE_PRIME_MODES.has(mode)) };
    types.set(id, type);
  }
  return type;
}

/**
 * The minion types each of a field pack brings as its party (stage.ts spawnPack), in the order D2 spawns them: its
 * minions, as many as its largest party holds; none when its party is empty. They may be more of its own kind (a
 * Fallen's Fallen, a Flayer's Flayers, HOR-323). `partyMember` gives the i-th member's.
 *
 * D2 takes turns between monstats minion1 and minion2, one party member each (HOR-321). D2Game's party spawn,
 * sub_6FC69C00 (D2MOO MonsterSpawn.cpp; D2GAME_SpawnNormalMonster_6FC68E30 calls it for a monster not itself spawned as
 * someone's minion, flag 0x40), rolls PartyMin-PartyMax and spawns `wMinion[nMinionIndex]` for each, stepping the index
 * 0, 1, 0, 1 when minion2 is set (`if (nMinionIndex > nThreshold) nMinionIndex = 0`, the threshold 1 with a minion2,
 * else 0). A Flayer Shaman's 2-7 are a Flayer, a blowgun Flayer, a Flayer and so on: never a pick at random.
 */
export function partyKinds(type: MonsterType): string[] {
  return type.minions.slice(0, Math.max(0, ...type.party));
}

/** The kind of a leader's `i`-th party member (from 0), D2's turns over `partyKinds`. */
export function partyMember(kinds: string[], i: number): string {
  return kinds[i % kinds.length];
}

/**
 * A field pack of `type` as D2 spawns it, cut to the Director's `budget` (stage.ts spawnPack): one entry per member of
 * its group, each that member's party, the kinds in turn (empty when it has none or `partyReady` is false, its minions'
 * looks still loading). `roll` rolls a [min, max].
 *
 * Every member of a field group brings its party (HOR-323). D2Game's field spawn, sub_6FC677D0 (D2MOO
 * MonsterRegion.cpp), spawns the group's first and the rest beside it with flags 0, and each comes through
 * D2GAME_SpawnNormalMonster_6FC68E30, which rolls a party for anything spawned without 0x40. Party members come with 64
 * and bring none. So a Flayer group of 1-3 brings 1-3 more Flayers each, and the Fallen and Scarabs, whose group
 * D2GAME_PopulateRoom_6FC67190 forces to one (FIELD_LONE), come as one and its party: a Fallen and 2-3 more.
 *
 * The Director counts monsters, not packs: a pack that comes whole would let one pick of Flayers put a dozen on a field
 * kept to a few a second. Its members come while the frame's budget lasts, the first always, as the group was cut
 * before; a member's party comes whole (HOR-202), so a pack runs past its budget by at most one party, and what of that
 * is more of its own kind is paid back (packDebt).
 */
export function fieldPack(type: MonsterType, budget: number, partyReady: boolean, roll: (range: [number, number]) => number): string[][] {
  const kinds = partyReady ? partyKinds(type) : [];
  const group = roll(type.group);
  const pack: string[][] = [];
  for (let i = 0, count = 0; i < group && (i === 0 || count < budget); i++) {
    const party = kinds.length ? Array.from({ length: roll(type.party) }, (_, j) => partyMember(kinds, j)) : [];
    pack.push(party);
    count += 1 + party.length;
  }
  return pack;
}

/**
 * What a field pack of `type` brought past the Director's `budget` that was more of its own kind (stage.ts
 * Director.owed): the Fallen's and Flayers' parties, which are D2's group by another name. The group was always cut to
 * the budget; these come whole, and are paid back from the next seconds' batches instead. Unpaid, Act I's field held
 * 133-160 at its busiest against 91-105 (the Fallen 104-119 of them, against 42-51), its batches outgrowing the floor
 * (HOR-323). A leader's party of another kind still runs past the budget unpaid, as tuned (HOR-202).
 */
export function packDebt(type: MonsterType, pack: string[][], budget: number) {
  const size = pack.reduce((n, party) => n + 1 + party.length, 0);
  const own = pack.reduce((n, party) => n + party.filter((kind) => kind === type.id).length, 0);
  return Math.min(Math.max(0, size - budget), own);
}

/**
 * The minion type a unique or super unique brings (stage.ts minions): its monster's first minion type, else more of its
 * own kind, which wear the kind's look rather than its colours (Rakanishu's Carvers).
 *
 * Only minion1, never minion2 (HOR-321): D2Game's D2GAME_SpawnMinions_6FC6F440 (D2MOO MonsterUnique.cpp) spawns all of
 * a unique's minions as `wMinion[0]` when it's set, else the unique's own class. A super unique's superuniques.txt
 * MinGrp-MaxGrp (D2GAME_SpawnSuperUnique_6FC6F690) and a random unique's 3-6 (sub_6FC6E8D0) both go through it, and
 * neither brings a monstats party (D2GAME_SpawnMonster_6FC6F220 spawns them with flag 0x40). Witch Doctor Endugu brings
 * Soul Killers, not their blowgun kin.
 */
export function uniqueMinionKind(type: MonsterType): string {
  return type.minions[0] ?? type.id;
}

/** The stand-in kind a monstats Id draws as while its own look loads, or when the catalog isn't there. */
export function fallbackFor(id: string): FallbackKind {
  return FALLBACK_BY_ID.find(([pattern]) => pattern.test(id))?.[1] ?? 'fallen';
}

function fromFallback(kind: FallbackKind, id: string): MonsterType {
  const def = FALLBACKS[kind];
  const prop = kind === 'barrel' || kind === 'urn' || kind === 'container';
  const size = Math.min(3, Math.max(1, Math.round(def.radius / RADIUS_PER_SIZE)));
  return {
    id,
    name: def.name,
    look: null,
    art: kind,
    family: kind,
    life: def.life,
    speed: def.speed,
    chaseSpeed: def.speed,
    velocity: 0,
    radius: def.radius,
    size,
    knockback: knockChance(undefined, size),
    xp: def.xp,
    level: 0,
    hardLevel: 0,
    tint: def.tint,
    behaviour: prop ? 'prop' : 'melee',
    melee: prop ? [] : [{ mode: 'A1', damage: def.damage, missile: null, effect: null }],
    ranged: [],
    modes: [],
    sound: null,
    uniqueSound: null,
    soundTiming: null,
    minions: [],
    party: [0, 0],
    group: [1, 1],
    spawns: null,
    flying: kind === 'bloodHawk',
    boss: false,
    missiles: [],
    undead: kind === 'zombie' || kind === 'skeleton',
    // D2's Fallen are demons.
    demon: kind === 'fallen',
    aura: null,
    sequences: {},
    summons: [],
    immune: [],
    lifeGain: 1,
    damageGain: 1,
    meleeChance: 1,
    shotOdds: null,
    aip: null,
    drain: DRAIN,
    coldEffect: COLD_EFFECT,
  };
}

const average = ([min, max]: [number, number]) => (min + max) / 2;

/**
 * The physical damage a monster deals in `mode`, by D2's rule (D2Game's MONSTERMODE_SetDamage, D2MOO MonsterMode.cpp):
 * A2 is A2's, S1, SC and a block are S1's, and A1, S2-S4 and the rest are A1's. A mode without its column deals none:
 * a Misshapen's lightning orb (A2) or a Gloam's bolt (SC) is all lightning (HOR-203).
 */
export function modeDamage(damage: Record<string, [number, number]>, mode: string): [number, number] {
  const column = mode === 'A2' ? 'A2' : mode === 'S1' || mode === 'SC' || mode === 'BL' ? 'S1' : 'A1';
  return damage[column] ?? [0, 0];
}

function fromCatalog(id: string, m: CatalogMonster): MonsterType {
  const missiles = data!.missiles;
  const lookModes = new Set(Object.keys(data!.index[m.sprite ?? ''] ?? {}));
  const ancient = BEHAVIOUR_BY_AI[m.ai] === 'ancient';
  const damageOf = (mode: string) => Math.max(ancient ? ANCIENT_HIT : 0, average(m.damage[mode] ?? m.damage.A1 ?? [0, 0]) * DAMAGE_PER_D2);
  // What a shot that carries the monster's damage (SrcDamage) carries: its mode's (modeDamage), none for a Misshapen's
  // orb (A2) or a Gloam's bolt (SC), whose modes have none.
  const shotDamageOf = (mode: string) => Math.max(ancient ? ANCIENT_HIT : 0, average(modeDamage(m.damage, mode)) * DAMAGE_PER_D2);
  // A monster's fire, lightning or cold rides on its hit at most ELEMENT_CAP times that hit's own damage. It was made
  // for monstats' raw percentages (a Misshapen's 3-4 swing next to a 75-110 lightning ball), which extractions from
  // before HOR-203 still give; D2's own numbers at the monster's level (a 3-4 ball) rarely come near it.
  const hard = difficulty === 'normal' ? null : (m[difficulty] ?? null);
  // Its resistances there: Normal's from monstats' Res columns (an extraction from before HOR-449 lacks them: none).
  const resists = ((difficulty === 'normal' ? m.resist : hard?.resist) ?? {}) as Partial<Record<Element, number>>;
  const taken = difficulty === 'normal' ? { life: 1, damage: 1, xp: 1 } : takenShares(difficulty, continued);
  const lifeGain = gain(average(m.hp), hard && average(hard.hp), taken.life);
  // Mode, missile, and the skill level it's cast at (a MissA1… column's shot is no skill's: 1).
  const shooting: [string, string, number, string | null][] = [];
  for (const [mode, missile] of Object.entries(m.missiles)) if (lookModes.has(mode) && missiles[missile]) shooting.push([mode, missile, 1, null]);
  // Skills that fire something, by the mode they play (a monseq.txt sequence plays its first step's mode). A caster
  // picks among them shot by shot (a Ghoul Lord's fireball or fire head, the Summoner's spike, ball or nova).
  const skills = m.skills.filter((skill) => !UNPLAYED_SKILLS.has(skill.skill) && !UNCAST_SKILLS[m.ai]?.includes(skill.skill));
  for (const skill of CASTER_AIS.has(m.ai) ? skills : []) {
    const mode = skill.sequence?.[0].mode ?? skill.mode;
    const missile = skill.missiles?.find((name) => missiles[name] && missiles[name].velocity > 0 && !NOT_A_SHOT.test(name));
    if (missile && lookModes.has(mode) && !shooting.some(([, name]) => name === missile)) shooting.push([mode, missile, skill.level, skill.skill]);
  }
  // The levels a monster's missiles go up on the difficulty (difficultylevels.txt MonsterSkillBonus).
  const bonus = DIFFICULTY[difficulty].monsterSkillBonus;
  // A monster with no damage of its own (damageRatio null: a Spear Cat, a Night Slinger, a Fetish Shaman) deals its
  // missile's alone, so its D2 ratio is its missile's at the level D2 fires it there (elementGainAt, HOR-1143). Its
  // life's stood in before, which a missile has nothing to do with: a Hell Spear Cat's potion burned for 109 times its
  // Normal 2-5, 1,146 before /players where D2's is 51-54 (153-162 here), and a continued Hell Paladin at -70% fire
  // took 2,811 from one. Its life's ratio is left for those with no such missile (nests, eggs: nothing to deal).
  // A skill whose damage is skills.txt's (the Summoner's, HOR-1242) goes up from its own level, Normal's.
  const shotRatio = () =>
    shooting
      .map(([, missile, level, skill]) => (skill && SKILL_DAMAGE[skill] ? skillDamage(skill, level + bonus) / skillDamage(skill, level) : elementGainAt(missile, level + bonus)))
      .find((ratio) => ratio !== null) ?? null;
  const damageGain = hard ? gain(1, damageRatio(m, hard) ?? shotRatio() ?? average(hard.hp) / Math.max(1, average(m.hp)), taken.damage) : 1;
  // Its might carries damageGain, its swing's D2 ratio, into all it deals. On Nightmare and Hell an elemental hit that
  // rides on a blow of its own (a swing, an arrow) comes at D2's share of that blow there (HOR-412): monstats' (N)/(H)
  // El columns over its (N)/(H) damage, both at monlvl's L-DM there (HOR-203), so a Hell Fallen's fire comes on a fifth
  // of its swings at 15-22 against its 34-68, as D2's, though Normal's has none (D2 gives 68 monsters an element only on
  // Nightmare and Hell). One that is all the hit (a Misshapen's orb, a Gloam's bolt) takes its own D2 ratio over
  // Normal's instead (HOR-178): a Gloam's bolt is 14 times its Normal one on Nightmare and 51 on Hell, its swing 2.5 and
  // 5.5.
  const d2DamageRatio = SimMath.pow(damageGain, 1 / taken.damage);
  const effectOf = (mode: string, blowOf: (damage: Record<string, [number, number]>) => [number, number] | undefined) => {
    const element = m.elemental?.find((e) => e.mode === mode);
    const effect = hitEffect(element, average(m.damage[mode] ?? m.damage.A1 ?? [0, 0]));
    const there = hard?.elemental?.find((e) => e.mode === mode);
    if (!hard || !there) return effect;
    const blow = average(blowOf(m.damage) ?? [0, 0]);
    const hardBlow = average(blowOf(hard.damage) ?? [0, 0]);
    // In Normal's numbers, as its might brings them up: D2's share of the blow there, on the blow's Normal damage.
    const by = blow > 0 && hardBlow > 0 ? blow / hardBlow : !element ? 1 / d2DamageRatio : 0;
    if (by > 0) return hitEffect({ ...there, min: there.min * by, max: there.max * by }, blow);
    const harder = element && hard.elemental?.find((e) => e.mode === element.mode && e.type === element.type);
    return effect && harder ? regained(effect, gain(element.min + element.max, harder.min + harder.max, taken.damage) / damageGain) : effect;
  };
  // A missile that carries its skill's own damage (an Oblivion Knight's Bone Spirit) takes D2's ratio of it at the
  // difficulty's skill level, MonsterSkillBonus levels up (difficultylevels.txt), likewise (HOR-178).
  const ownDamageOf = (missile: string, level: number) => {
    const own = ownMissileDamage(missile, level);
    return hard ? (own * gain(own, ownMissileDamage(missile, level + bonus), taken.damage)) / damageGain : own;
  };
  const shoots = (mode: string) => shooting.some(([m]) => m === mode);
  // Andariel swings and casts her poison nova with the same A1.
  const swingsToo = BEHAVIOUR_BY_AI[m.ai] === 'andariel';
  const melee: Attack[] = ['A1', 'A2']
    .filter((mode) => lookModes.has(mode) && (ancient || (m.damage[mode] && average(m.damage[mode]) > 0)) && (swingsToo || !shoots(mode)))
    .map((mode) => ({ mode, damage: damageOf(mode), missile: null, effect: effectOf(mode, (damage) => damage[mode] ?? damage.A1) }));
  // Frenzied Ice Spawn have no A1 to swing with: their hit is their burst, on S1.
  if (BEHAVIOUR_BY_AI[m.ai] === 'suicide' && lookModes.has('S1')) melee.push({ mode: 'S1', damage: damageOf('A1'), missile: null, effect: null });
  const ranged: Attack[] = shooting.map(([mode, missile, level, skill]) => {
    // A skill whose missile carries no damage deals skills.txt's at its level, MonsterSkillBonus up (HOR-1242).
    if (skill && SKILL_DAMAGE[skill]) {
      const effect = skillEffect(skill, level + bonus);
      const own = skillDamage(skill, level);
      const damage = hard ? (own * gain(own, skillDamage(skill, level + bonus), taken.damage)) / damageGain : own;
      return { mode, damage: 0, missile, effect: { ...effect, damage: damage * DAMAGE_PER_D2 } };
    }
    const effect = effectOf(mode, (damage) => modeDamage(damage, mode)) ?? missileEffect(missile);
    // A shot with neither damage nor an element of its own still stings (a Flayer's dart: monstats gives it none).
    return {
      mode,
      damage: shotDamageOf(mode) || (effect ? 0 : 1),
      missile,
      effect,
      ...(missiles[missile].srcDamage === 0 ? { ownDamage: ownDamageOf(missile, level) } : {}),
    };
  });

  const stationary = m.flags.includes('stationary');
  let behaviour: Behaviour = BEHAVIOUR_BY_AI[m.ai] ?? (stationary ? 'nest' : ranged.length ? 'ranged' : 'melee');
  if (behaviour === 'nest' && !m.spawns) behaviour = 'melee';
  const [walk, run] = m.speed;
  // Chargers' Run is their charge (Duriel walks at 10 and charges at 15, a Siege Beast at 3 and 7): they walk at their walk.
  const charges = behaviour === 'charger' || behaviour === 'duriel' || behaviour === 'siege' || behaviour === 'horde';
  const pace = approachVelocity(m.ai, walk, run, charges);

  // Eggs and Coldworm have a velocity in monstats but no walk to move with.
  const still = stationary || behaviour === 'nest' || behaviour === 'egg' || behaviour === 'tentacle';
  const boss = m.flags.includes('boss') || m.flags.includes('primeEvil');
  // Its AI's odds on this difficulty, from monstats (an extraction from before they were read has none: always).
  const aip = hard?.aip ?? m.aip;
  const odds = (index: number | undefined) => (aip && index ? Math.min(1, aip[index - 1] / 100) : 1);
  const shots = SHOT_ODDS[m.ai];
  const chances = SHOT_CHANCES[m.ai];
  const chance = chances?.reduce((p, index) => p * odds(index), 1) ?? 1;
  const xp = (m.exp / EXP_PER_XP) * gain(m.exp, hard?.exp, taken.xp);
  const modes = new Set(['WL', 'DT', ...melee.map((a) => a.mode), ...ranged.map((a) => a.mode)]);
  // The body it leaves lying (HOR-3018), where the extraction has it: one frame a direction.
  if (lookModes.has('DD')) modes.add('DD');
  // Hit recovery takes a hit of an eighth of its life: a D2 boss's life never sees one, so its GH isn't loaded.
  if (!boss) modes.add('GH');
  // Ranged monsters, casters and nests stand between shots; whatever walks up and hits stands on its walk's first frame.
  if (!WALKS_UP.has(behaviour)) modes.add('NU');
  // Skills the behaviours play: Andariel's spray (SC), Blood Raven's raising (S1), a nest laying (S1).
  if (CASTER_AIS.has(m.ai) || behaviour === 'nest') for (const skill of skills) modes.add(skill.sequence?.[0].mode ?? skill.mode);
  // Raised dead climb out of the ground with S1 where they have one (Zombies); others play their death backwards.
  if (/^zombie/.test(m.base) && lookModes.has('S1')) modes.add('S1');
  for (const mode of BEHAVIOUR_MODES[behaviour] ?? []) modes.add(mode);
  // An aura is a state it holds all along (Holy Freeze, on NU); a Thorned Hulk's frenzy overlay (MonFrenzy, on A2) only
  // shows while it frenzies, so it isn't one.
  const aura = m.skills.flatMap((skill) => (skill.mode === 'NU' ? (skill.overlays ?? []) : [])).find((name) => missiles[name]) ?? null;
  // What a behaviour casts beyond its shots: Mephisto's Blizzard and Poison Nova (their centres and clouds bring their
  // shards along), Diablo's (his firestorm's maker brings its flames), an Ancient's Whirlwind and Shout overlays, Baal's
  // Hoarfrost and Mana Rift, an Oblivion Knight's curse overlays, and what BEHAVIOUR_MISSILES adds.
  const cast = [
    ...(SKILL_CASTERS.has(behaviour) ? skills.flatMap((skill) => [...(skill.missiles ?? []), ...(behaviour === 'ancient' ? (skill.overlays ?? []) : [])]) : []),
    ...(behaviour === 'knight' ? skills.flatMap((skill) => (skill.missiles ?? []).filter((name) => name.startsWith('curse'))) : []),
    ...(BEHAVIOUR_MISSILES[behaviour] ?? []),
  ];
  const sequences = Object.fromEntries(m.skills.flatMap((skill) => (skill.sequence?.length === 1 ? [[skill.skill, skill.sequence[0].frames]] : [])));

  return {
    id,
    name: m.name,
    look: m.sprite,
    art: fallbackFor(id),
    family: m.type || m.base,
    life: Math.max(1, average(m.hp) * LIFE_PER_HP * lifeGain),
    speed: still ? 0 : SPEED_BASE + SPEED_PER_VELOCITY * pace.walk,
    chaseSpeed: still ? 0 : SPEED_BASE + SPEED_PER_VELOCITY * pace.chase,
    velocity: pace.walk,
    radius: Math.max(8, m.size * RADIUS_PER_SIZE),
    size: m.size,
    knockback: knockChance(m.knock, m.size),
    xp: boss ? xp : Math.max(1, Math.round(xp)),
    level: m.level[0],
    hardLevel: m.level[DIFFICULTIES.indexOf(difficulty)] || m.level[0],
    tint: 0xffffff,
    behaviour,
    melee,
    ranged,
    modes: [...modes].filter((mode) => lookModes.has(mode)),
    sound: m.sound ?? null,
    uniqueSound: m.uniqueSound ?? m.sound ?? null,
    soundTiming: (m.sound && data!.catalog.sounds[m.sound]) || null,
    ...(m.light && { light: m.light }),
    ...(m.bleed && { bleed: m.bleed }),
    ...(m.greenBlood && { greenBlood: true as const }),
    ...(m.height && { height: m.height }),
    ...(m.deadCol && { deadCol: true as const }),
    ...(m.death && { death: m.death.filter((name) => missiles[name]) }),
    ...(m.endDeath && { endDeath: m.endDeath }),
    minions: m.minions,
    party: m.party ?? [0, 0],
    group: FIELD_LONE.has(m.base) ? [1, 1] : m.group[1] ? m.group : [1, 1],
    spawns: m.spawns ?? (behaviour === 'baal' ? BAAL_TENTACLE : null),
    flying: m.flags.includes('flying'),
    boss,
    missiles: [...new Set([...ranged.map((a) => a.missile!), ...Object.values(m.missiles), ...cast, ...(aura ? [aura] : [])])].filter(
      (name) => missiles[name],
    ),
    undead: m.flags.includes('undead'),
    demon: m.flags.includes('demon'),
    aura,
    sequences,
    summons: skills.flatMap((skill) => skill.summons ?? []).filter((summon) => data!.catalog.monsters[summon]),
    resists,
    immune: (Object.entries(resists) as [Element, number][]).flatMap(([element, resist]) => (resist >= 100 ? [element] : [])),
    lifeGain,
    damageGain,
    meleeChance: odds(MELEE_ODDS[m.ai]),
    shotOdds:
      shots && aip
        ? { hurt: odds(shots.hurt), healthy: odds(shots.healthy), wounded: odds(shots.wounded) }
        : chances && aip
          ? { hurt: 0, healthy: chance, wounded: chance }
          : null,
    aip: aip ?? null,
    drain: (hard ? hard.drain : m.drain) ?? DRAIN,
    coldEffect: (hard ? hard.coldEffect : m.coldEffect) ?? COLD_EFFECT,
  };
}

/**
 * D2's ratio of a monster's damage on a harder difficulty to Normal's: its first swing's, else its first elemental
 * attack's; null when it has neither (a thrower or caster whose missiles carry its damage), and its missile's own
 * ratio stands in (fromCatalog shotRatio), else its life's.
 */
function damageRatio(m: CatalogMonster, hard: DifficultyStats): number | null {
  const mode = Object.keys(m.damage).find((key) => average(m.damage[key]) > 0 && hard.damage[key]);
  if (mode) return average(hard.damage[mode]) / average(m.damage[mode]);
  const normal = m.elemental?.find((e) => e.min + e.max > 0);
  const harder = normal && hard.elemental?.find((e) => e.mode === normal.mode && e.type === normal.type);
  return normal && harder ? (harder.min + harder.max) / (normal.min + normal.max) : null;
}

/**
 * How much more a number is on this difficulty than on Normal: D2's ratio of the two, raised to `taken` (difficulty.ts
 * TAKEN). 1 on Normal, or when either side is missing.
 */
function gain(normal: number, harder: number | null | undefined, taken: number) {
  return harder && harder > 0 && normal > 0 ? SimMath.pow(harder / normal, taken) : 1;
}

/** `effect` with its damage `by` times as much. */
const regained = (effect: HitEffect, by: number): HitEffect => ({ ...effect, damage: effect.damage * by });

function hitEffect(e: ElementalAttack | undefined, swing = 0): HitEffect | null {
  if (!e) return null;
  const raw = (e.min + e.max) / 2;
  const amount = e.type === 'pois' || swing <= 0 ? raw : Math.min(raw, swing * ELEMENT_CAP);
  // D2 adds it to only this share of hits (El1Pct; 100 or blank, every one).
  const chance = e.chance > 0 && e.chance < 100 ? { chance: e.chance / 100 } : {};
  switch (e.type) {
    case 'pois':
      return { type: 'pois', damage: amount * POISON_DPS, duration: clampPoison(e.duration / 25), ...chance };
    case 'cold':
      return { type: 'cold', damage: amount * DAMAGE_PER_D2, duration: Math.max(1, e.duration / 25), ...chance };
    case 'fire':
    case 'ltng':
      return amount ? { type: e.type, damage: amount * DAMAGE_PER_D2, duration: 0, ...chance } : null;
    default:
      return null;
  }
}

/**
 * What a missile deals of its own when it carries none of its monster's damage, survivor-scaled: its missiles.txt damage
 * (most monster missiles list it in 256ths) and its magic at skill `level` (a Bone Spirit's 10–15, 9 more a level).
 */
function ownMissileDamage(name: string, level: number) {
  const info = data?.missiles[name];
  if (!info) return 0;
  const own = info.damage ? average(info.damage) : 0;
  // Its rise a level where MISSILE_LEVELS has it (a Spear Cat's potion: 4 at level 1, 39 at Hell's 8).
  const rise = MISSILE_LEVELS[name];
  const physical = rise?.damage && info.damage ? levelDamage(info.damage, rise.damage, rise.hitShift, level) : missilePoints(name, own);
  const [min, max, minPerLevel, maxPerLevel] = info.magic ?? [0, 0, 0, 0];
  const magic = (min + max) / 2 + ((minPerLevel + maxPerLevel) / 2) * Math.max(0, level - 1);
  return (physical + magic) * DAMAGE_PER_D2;
}

/**
 * missiles.txt's HitShift of the monster missiles whose own MinDamage/MaxDamage it shifts below whole points (HOR-2838):
 * D2 deals value × 2^HitShift / 256, so 8 is whole points, 7 halves and 1 128ths. The rest read as before: 64 or less as
 * points (HitShift 8), more as 256ths (a blank HitShift, Andariel's 1,792-2,560). Only the shifts that lower what was
 * read are here: the Sand Maggot line's goospit spat 6-12 a spit where D2's deals hundredths of a point, and the
 * FingerMage's spider twice D2's. (Diablo's diablight and diabwall shift too, but he fires them with no blow of their
 * own; their elements, and every missile's, read as before.)
 */
const HIT_SHIFT: Record<string, number> = {
  goospit1: 1,
  goospit2: 1,
  goospit3: 1,
  goospit4: 1,
  goospit5: 1,
  goospitex: 1,
  fingermagespider: 7,
};

/** A monster missile's own missiles.txt damage `value` (MinDamage, MaxDamage or their average) in D2 points (HIT_SHIFT). */
export function missilePoints(name: string, value: number) {
  const shift = HIT_SHIFT[name];
  if (shift !== undefined) return (value * 2 ** shift) / 256;
  return value > 64 ? value / 256 : value;
}

/**
 * missiles.txt's rise a level for one missile: its HitShift, and its [min, max] columns' rise a level over levels 2-8,
 * 9-16, 17-22, 23-28 and 29 on.
 */
interface MissileLevels {
  hitShift: number;
  /** MinLevDam1-5 and MaxLevDam1-5, on MinDamage and MaxDamage. */
  damage?: [number[], number[]];
  /** MinELev1-5 and MaxELev1-5, on EMin and Emax. */
  element: [number[], number[]];
}

/**
 * missiles.txt's rise a level for the missiles of the monsters with no damage of their own (HOR-1143), whose missile is
 * all they deal. The extraction keeps a missile's first level alone (MinDamage/MaxDamage, EMin/Emax), as the game
 * deals it on Normal.
 *
 * D2 fires a monster's missile at a level of its own: a MissA1… column's at difficultylevels.txt's MonsterSkillBonus +
 * 1 (0, 3 and 7: level 1, 4 and 8), a skill's at its monstats Sk1lvl… plus MonsterSkillBonus (D2MOO MonsterMode.cpp,
 * the mode's missile frame). What it deals is missiles.txt's at that level (D2Common MISSILE_CalculateDamageData,
 * MISSILE_GetMinElemDamage): the base, the rise of each level past the first, at its HitShift. monstats has no say.
 */
export const MISSILE_LEVELS: Record<string, MissileLevels> = {
  // The Spear Cat's fire potion (MissA1): 3-5 and fire 2-5, 5 and 7 more a level, HitShift 8. On Hell (level 8)
  // 38-40 and fire 51-54.
  pantherpotorange: { hitShift: 8, damage: [[5, 5, 5, 5, 5], [5, 5, 5, 5, 5]], element: [[7, 7, 7, 7, 7], [7, 7, 7, 7, 7]] },
  // The Night Slinger's poison potion (MissA1): poison 9-12, 6 more a level, HitShift 1 (in 128ths a frame), for its
  // ELen's 400 frames. On Hell 51-54, 10.3 a second.
  pantherpotgreen: { hitShift: 1, element: [[6, 6, 6, 6, 6], [6, 6, 6, 6, 6]] },
  // A Fetish Shaman's Inferno (FetishInferno, Sk1lvl 7-11): fire 2-4, 4 more a level, HitShift 8. On Hell (levels
  // 14-18) 54-56 to 70-72.
  fetishinferno1: { hitShift: 8, element: [[4, 4, 4, 4, 4], [4, 4, 4, 4, 4]] },
};

/** skills.txt's for a skill a monster casts whose missile carries none of its own (HOR-1242). */
interface SkillDamage {
  element: 'cold' | 'fire';
  /** EMin, EMinLev1-5, EMax, EMaxLev1-5, HitShift. */
  damage: (level: number) => number;
  /** Frames it freezes for at level 1, and more a level. */
  freeze?: [number, number];
  /** Frames it chills for (ELen) at level 1, and more a level (ELevLen1-3). */
  chill?: [number, number];
}

/**
 * The skills whose missiles carry no damage of their own, by skill (HOR-1242): the Summoner's Glacial Spike, Frost Nova
 * and Fire Ball, cast at his monstats Sk1lvl-Sk3lvl (6, 5, 5), and a Carver Shaman's ShamanIce (Sk2lvl 1), each plus
 * MonsterSkillBonus (D2MOO MonsterMode.cpp). D2 deals skills.txt's damage at that level (D2Common
 * MISSILE_CalculateDamageData reads the skill's for a missile with none of its own). missiles.txt gives glacialspike,
 * frostnova and fireball none, so here they dealt nothing. On a continued Hell (levels 13, 12 and 12) the Summoner's
 * spike deals cold 130-144 and freezes for 3.4 s, a nova shard cold 28-36 and chills for 19 s, a fire ball 98-117.
 */
const SKILL_DAMAGE: Record<string, SkillDamage> = {
  // Glacial Spike: cold 32-48, HitShift 7; ln34's freeze, Param3 frames and Param4 more a level.
  'Glacial Spike': { element: 'cold', damage: d2Average(32, [14, 26, 28, 30, 32], 48, [15, 27, 29, 31, 33], 7), freeze: [50, 3] },
  // Frost Nova: cold 4-8, HitShift 7; ELen 200 frames, ELevLen 25 more a level.
  'Frost Nova': { element: 'cold', damage: d2Average(4, [4, 6, 8, 10, 12], 8, [5, 7, 9, 11, 13], 7), chill: [200, 25] },
  // Fire Ball: fire 12-28, HitShift 7.
  'Fire Ball': { element: 'fire', damage: d2Average(12, [13, 23, 28, 33, 38], 28, [15, 25, 30, 35, 40], 7) },
  // ShamanIce, a Carver Shaman's glacial spike: cold 4-12, 10 and then 14-15 more a level, HitShift 8; Glacial Spike's
  // freeze (ln34).
  ShamanIce: { element: 'cold', damage: d2Average(4, [10, 14, 14, 14, 14], 12, [10, 15, 15, 15, 15], 8), freeze: [50, 3] },
};

/** A SKILL_DAMAGE skill's average D2 damage at skill level `level`. */
const skillDamage = (skill: string, level: number) => SKILL_DAMAGE[skill].damage(level);

/** A SKILL_DAMAGE skill's hit at skill level `level`: its element, at D2's damage here, its chill or freeze. */
function skillEffect(skill: string, level: number): HitEffect {
  const { element, freeze, chill } = SKILL_DAMAGE[skill];
  const frames = ([base, perLevel]: [number, number]) => (base + perLevel * Math.max(0, level - 1)) / 25;
  return { type: element, damage: skillDamage(skill, level) * DAMAGE_PER_D2, duration: chill ? frames(chill) : 0, ...(freeze && { freeze: frames(freeze) }) };
}

/** A missile's average D2 damage at missile level `level` from its base [min, max] and its rise (MISSILE_LEVELS). */
const levelDamage = (base: [number, number], [minLev, maxLev]: [number[], number[]], hitShift: number, level: number) =>
  d2Average(base[0], minLev, base[1], maxLev, hitShift)(level);

/**
 * How many times what the game deals of it on Normal a missile's element is at missile level `level` (HOR-1143), or
 * null when MISSILE_LEVELS hasn't its rise: D2's at that level over its base as missileEffect reads it. That reads a
 * poison's EMin as 256ths a frame (HitShift 0, as Andariel's), so a Night Slinger's (HitShift 1, twice that) comes at
 * D2's own on Nightmare and Hell, where Normal's is half of it.
 */
function elementGainAt(name: string, level: number): number | null {
  const info = data?.missiles[name];
  const rise = MISSILE_LEVELS[name];
  if (!info?.elementDamage || !rise) return null;
  const read = average(info.elementDamage) / (info.element === 'pois' ? 256 : 1);
  return read > 0 ? levelDamage(info.elementDamage, rise.element, rise.hitShift, level) / read : null;
}

/**
 * A missile's own element (Andariel's poison, Mephisto's skull's cold), a D2 point DAMAGE_PER_D2 here as a monster's
 * element is (hitEffect). Its cold used to come at one a point, a third of the same D2 points of fire or lightning
 * (HOR-1341): Mephisto's skull, missiles.txt's cold 12-18 at its first level, chilled for 15 where its physical 12-16
 * came at 42.
 */
export function missileEffect(name: string): HitEffect | null {
  const info = data?.missiles[name];
  if (!info?.element || !info.elementDamage) return null;
  const amount = average(info.elementDamage);
  if (info.element === 'pois') return { type: 'pois', damage: amount * POISON_DPS, duration: clampPoison((info.elementLength ?? 50) / 25) };
  if (info.element === 'cold') return { type: 'cold', damage: amount * DAMAGE_PER_D2, duration: Math.max(1, (info.elementLength ?? 50) / 25) };
  if (info.element === 'fire' || info.element === 'ltng') return { type: info.element, damage: amount * DAMAGE_PER_D2, duration: 0 };
  return null;
}

const clampPoison = (seconds: number) => Math.min(MAX_POISON_SECONDS, Math.max(MIN_POISON_SECONDS, seconds));
