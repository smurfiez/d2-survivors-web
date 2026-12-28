import type { MissileLight } from './missiles.ts';
import { d2Url } from './d2url.ts';
import type { PageRecolor } from './recolor.ts';

/**
 * The monster data tools/extract-monsters.ts writes into public/d2/ (git-ignored), and its loader.
 *
 *   monster-catalog.json        who appears in which act, with each monster's stats, skills, sounds and missiles
 *   monsters.json               each look's modes and their decoded size: an index, so nothing big loads up front
 *   sprites/monsters/<look>.json  that look's modes as PackedSheets, loaded with the act that draws it
 *   sprites/monsters/<look>-<mode>-<page>.png  the atlas pages
 *   monster-missiles.json       the missiles monsters fire (tools/extract-missiles.ts), with their gameplay numbers
 *
 * The extractor imports these types too, so the JSON contract lives in one place.
 */

export interface SequenceStep {
  mode: string;
  frames: number[];
  /** Frame → event (1 attack hit, 2 missile, 3 sound, 4 skill). */
  events?: Record<number, number>;
}

export interface MonsterSkill {
  skill: string;
  /** The mode the skill plays, or the monseq.txt sequence it runs (resolved into `sequence`). */
  mode: string;
  level: number;
  sequence?: SequenceStep[];
  missiles?: string[];
  /** What an aura skill's state draws on its bearer while it lasts (states.txt overlays: Duriel's Holy Freeze). */
  overlays?: string[];
  /** Monsters it raises (skills.txt summon; Diablo's Bone Prison rises as boneprison1–4). */
  summons?: string[];
}

/** monstats.txt's elemental attack columns (El1Mode…): extra damage of an element on one of its attacks. */
export interface ElementalAttack {
  mode: string;
  /** fire, ltng, cold, pois, mana, stam… */
  type: string;
  /** Chance to apply, in percent (monstats El{i}Pct; a blank one never applies, and isn't listed). */
  chance: number;
  /**
   * D2's damage at the monster's level: El1's percentages of monlvl's L-DM for all three (tools/extract-monsters.ts
   * elementalOf, HOR-203); poison in 256ths of a point a frame. Extractions from before HOR-203 give El{i}'s raw numbers.
   */
  min: number;
  max: number;
  /** Frames at 25 fps (cold's chill, poison's length). */
  duration: number;
}

export interface CatalogMonster {
  name: string;
  base: string;
  type: string;
  token: string;
  weaponClass: string;
  /** Normal, Nightmare, Hell. */
  level: [number, number, number];
  ai: string;
  /**
   * monstats aip1–aip8: its AI's chances and distances (monai.txt says which is which: a Sand Leaper's aip2 is its chance
   * to bite when it thinks, in percent). Absent in an extraction from before they were read.
   */
  aip?: number[];
  /**
   * monstats Drain on Normal: the percent of Life and Mana Stolen that works on it (0, a blank cell, none: Skeletons).
   * Absent in an extraction from before it was read (bestiary.ts takes D2's usual 100 then).
   */
  drain?: number;
  /**
   * monstats ColdEffect on Normal: whether cold takes it at all (HOR-5422): 0 or more and D2 never chills or freezes it,
   * nor does Holy Freeze touch it; the rest D2 slows by it, in percent. A blank cell is 0. Unset in an extraction from
   * before it was read.
   */
  coldEffect?: number;
  /** ranged, melee, flying, summoner, stationary, undead, demon, boss, primeEvil. */
  flags: string[];
  /**
   * Normal difficulty from here to `group`; hp, damage and exp are monstats' percentages of monlvl.txt's values for its
   * level. A monster only on LoD's Nightmare/Hell roster (or led by one) has them at the Normal level of the first area
   * that lists it instead, so the game can scale it from there like its neighbours (bestiary.ts).
   */
  hp: [number, number];
  damage: Record<string, [number, number]>;
  elemental?: ElementalAttack[];
  exp: number;
  /**
   * monstats ResDm, ResMa, ResFi, ResLi, ResCo and ResPo on Normal, in percent, by element, as `resist` on Nightmare and
   * Hell (HOR-449). Absent in an extraction from before they were read, and when it has none.
   */
  resist?: Record<string, number>;
  /** Walk and run velocity. */
  speed: [number, number];
  /** Pack size when it spawns as a regular group. */
  group: [number, number];
  /** How many minions come with it (PartyMin/PartyMax), when it leads some. */
  party?: [number, number];
  /** monstats2 SizeX/SizeY: the subtiles it stands on (1–3). */
  size: number;
  /**
   * What gear's Knockback does to it (monstats2, HOR-4876): 'none' with no KB mode, which D2 turns into a get-hit, else
   * its size class for the roll, `large` before `small`. Absent in an extraction from before it was read.
   */
  knock?: 'small' | 'medium' | 'large' | 'none';
  skills: MonsterSkill[];
  /** Mode → missile it fires (MissA1 … MissSQ). */
  missiles: Record<string, string>;
  /** Monsters that spawn alongside it. */
  minions: string[];
  /** What it keeps spawning (nests, eggs, Vile Mothers). */
  spawns?: string;
  /** monsounds.txt Id: audio.json has its sounds as `mon.<sound>.<event>`. Uniques of it use `uniqueSound`. */
  sound?: string;
  uniqueSound?: string;
  /** Super uniques of it keep its colours (Andariel, Blood Raven). */
  noUniqueShift?: boolean;
  /**
   * monstats2 Light and light-r/g/b (HOR-4915): the subtiles it lights the floor about it (0 for none: its uniques still
   * light in its colour) and the colour. Absent for none in white, and in an extraction from before it.
   */
  light?: { radius: number; color: number };
  /**
   * monstats2 Bleed (HOR-4952): 1 for small blood sprays as it's hit, 2 for large ones too; absent for none, and in an
   * extraction from before it.
   */
  bleed?: 1 | 2;
  /** monstats2 localBlood 2 (HOR-4952): it bleeds green. */
  greenBlood?: true;
  /** monstats2 Height (HOR-4953): the size of the ice it shatters into, 1-4; absent for 0. */
  height?: number;
  /** monstats2 deadCol (HOR-4953): its body blocks the way, and it never shatters. */
  deadCol?: true;
  /** The overlays D2 plays over it as it dies (HOR-4954, src/game/monsterDeaths.ts), in monster-missiles.json. */
  death?: string[];
  /** monstats SplEndDeath with minion1 (HOR-4954): the monster whose body it leaves (a Fetish Shaman, its Fetish). */
  endDeath?: string;
  /** Its own look (a key into monsters.json): variants of a base type differ only in their palshift colours. */
  sprite: string | null;
  /** The same numbers on Nightmare and Hell: monstats' (N)/(H) percentages of monlvl.txt's (N)/(H) values at `level`. */
  nightmare?: DifficultyStats;
  hell?: DifficultyStats;
}

/** A monster's stats on Nightmare or Hell, as `hp`, `damage`, `elemental` and `exp` are on Normal. */
export interface DifficultyStats {
  hp: [number, number];
  damage: Record<string, [number, number]>;
  elemental?: ElementalAttack[];
  exp: number;
  /** Its AI's parameters on this difficulty (aip1(N)…), as `aip` on Normal. */
  aip?: number[];
  /** monstats Drain(N) or Drain(H), as `drain` on Normal (Mephisto's are blank: no leech on him there). */
  drain?: number;
  /** monstats ColdEffect(N) or ColdEffect(H), as `coldEffect` on Normal (Hell's wraiths and Andariel are blank: no chill). */
  coldEffect?: number;
  /** monstats Res columns at this difficulty, in percent, by element (physical, magic, fire, lightning, cold, poison); 100+ is immune. */
  resist?: Record<string, number>;
}

/** One levels.txt area of an act: its monster level per difficulty and its Normal (mon) and Nightmare/Hell (nmon) monsters. */
export interface CatalogArea {
  /** Its in-game name (Blood Moor, Frigid Highlands). */
  name: string;
  /** levels.txt MonLvl1Ex–3Ex: the area's monster level on Normal, Nightmare and Hell. */
  levels: [number, number, number];
  mon: string[];
  nmon: string[];
}

export interface RosterEntry {
  base: string;
  /** The variant this act shows: the lowest-level one on Normal. */
  id: string;
  level: number;
  /** Every monstats Id of this base type the act's levels list, by level. */
  variants: string[];
  /** Only in the nmon columns (Lord of Destruction's Nightmare/Hell roster). */
  nightmareOnly?: boolean;
  /** The representative variant's look. */
  sprite: string | null;
}

export interface CatalogSuperUnique {
  name: string;
  monster: string;
  act: number;
  /** monumod.txt names: strong, fast, curse, fire, cold, lightning, resist, spectralhit… */
  mods: string[];
  /** Minion count; they're the monster's minions, or more of its own kind. */
  minions: [number, number];
  /** superuniques.txt's colour shift: 0–7 the monster's palshift.dat, 8–37 RandTransforms.dat. */
  utrans: number;
  /** Its own look, in its utrans colours. */
  sprite: string | null;
}

export interface CatalogAct {
  act: number;
  monsters: RosterEntry[];
  superUniques: string[];
  /** Placed quest bosses that aren't super uniques (Blood Raven, Izual). */
  uniques: string[];
  boss: string;
  /** Its areas, for swapping a phase's monsters to D2's Nightmare/Hell roster where D2 swaps them (Act V). */
  areas?: CatalogArea[];
}

/**
 * monsounds.txt timing for one sound set. The files are in audio.json as `mon.<id>.attack1`, `.weapon1`, `.attack2`,
 * `.weapon2`, `.hit`, `.death`, `.skill1`–`.skill4` and `.neutral`; delays are frames at 25 fps.
 */
export interface MonsterSounds {
  attack1?: { delay: number; chance: number };
  weapon1?: { delay: number; volume: number };
  attack2?: { delay: number; chance: number };
  weapon2?: { delay: number; volume: number };
  hitDelay: number;
  deathDelay: number;
  /** Frames between idle chatters. */
  neutralTime?: number;
}

export interface MonsterCatalog {
  acts: CatalogAct[];
  superUniques: Record<string, CatalogSuperUnique>;
  monsters: Record<string, CatalogMonster>;
  /** By monsounds.txt Id (CatalogMonster.sound). */
  sounds: Record<string, MonsterSounds>;
}

/**
 * One mode of a look, packed tight: every frame is trimmed to its own pixels and packed into atlas pages of at most
 * 4096 px. Frames still behave as cells of frameWidth × frameHeight with the feet at (originX, originY).
 */
export interface PackedSheet {
  /**
   * Atlas pages, under public/d2/. A page of the same pixels as another look's or mode's is that one's file (HOR-366:
   * a Scarab 2's pages are a Scarab 1's), so a sheet may name another look's pages; an older extraction has its own.
   */
  pages: string[];
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
  /** Seven numbers per frame, direction by direction: page, x, y, w, h on the page, then where that sits in the cell (dx, dy). */
  frames: number[];
  /** D2's playback rate from animdata.d2 (speed 256 = 25 fps). */
  fps: number;
  /** Frame → animdata.d2 event: 1 the attack lands, 2 the missile leaves, 3 sound, 4 skill. */
  events?: Record<number, number>;
  /**
   * Its pages that are another page in other colours, by file (HOR-706): drawn from that page's PNG (recolor.ts). Not
   * in the file: the bank adds them from the build's recolors/<look>.json (monsterBank.ts fetchSheets).
   */
  recolors?: Record<string, PageRecolor>;
}

/** monsters.json: look → mode → bytes its pages take once decoded (RGBA). The sheets are in `sprites/monsters/<look>.json`. */
export type MonsterIndex = Record<string, Record<string, number>>;

/**
 * A missile monsters fire (or an overlay their mods leave), from missiles.txt / overlay.txt, packed like monster
 * sheets; `pages` is empty for invisible missiles. Speeds are D2's: Vel per frame, Range in frames, both at 25 fps.
 */
export interface MonsterMissileInfo extends PackedSheet {
  blend: 'add' | 'normal';
  /** The light it casts on the ground around it (lighting.ts). */
  light?: MissileLight;
  loopStart?: number;
  loopEnd?: number;
  explosion?: string;
  overlay?: string;
  velocity: number;
  /** Frames it flies. */
  range: number;
  /** fire, ltng, cold, pois, mag… or absent for physical. */
  element?: string;
  /** missiles.txt MinDamage/MaxDamage and EMin/EMax are in 256ths for most monster missiles; kept raw. */
  damage?: [number, number];
  elementDamage?: [number, number];
  /** Frames the element lasts (poison, chill). */
  elementLength?: number;
  /**
   * missiles.txt SrcDamage: the share of the firing monster's own damage it carries, in 128ths. A Dark Archer's arrow or
   * a Gloam's bolt carries all of it (128); a skill's missile (an Oblivion Knight's skull, a Fallen Shaman's fire) none,
   * only its own damage. Absent in an extraction from before it was read.
   */
  srcDamage?: number;
  /** Its magic damage, when its element is magic: [min, max] at a skill's first level, then [min, max] each level adds. */
  magic?: [number, number, number, number];
  /** Other missiles it spawns or bursts into, so a loader can bring them along. */
  links?: string[];
  /** audio.json keys, when the missile has sounds. */
  travelSound?: string;
  hitSound?: string;
}

export interface D2MonsterData {
  catalog: MonsterCatalog;
  index: MonsterIndex;
  missiles: Record<string, MonsterMissileInfo>;
}

/** A monster skill's key in its cast sound's audio key, `mon.<sound>.cast.<key>`: DiabLight → diablight, Frost Nova → frostnova. */
export function monsterSkillKey(skill: string) {
  return skill.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** The catalog, look index and monster missile manifest, or null when monsters weren't extracted (hand-tuned fallbacks play then). */
export async function loadMonsterData(): Promise<D2MonsterData | null> {
  try {
    const [catalog, index, missiles] = await Promise.all(
      [d2Url('monster-catalog.json'), d2Url('monsters.json'), d2Url('monster-missiles.json')].map(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.json();
      }),
    );
    // An old extract (one uniform sheet per mode) has no packed index; treat it as not extracted.
    const first = Object.values(index as MonsterIndex)[0];
    if (first && typeof Object.values(first)[0] !== 'number') return null;
    return { catalog, index, missiles };
  } catch {
    return null;
  }
}
