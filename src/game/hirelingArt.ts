// The mercenaries' art, sounds and tables (HOR-179, docs/design/2026-10-21-mercenaries.md §8): hirelings.json and the
// hirelings/ folder, written by the Hirelings part of the extraction (tools/extract-hirelings.ts). Every piece is the
// player's own Diablo II's, so it's optional like every other area (assets.ts): without it, loadHirelings() is null.
//   hirelings.json                         this file's HirelingsManifest
//   hirelings/<look>.json                  a look's modes as PackedSheets (monstats Id: roguehire, act5hire2)
//   hirelings/<look>-<mode>[-<page>].png   their atlas pages, packed as the monsters' are
//   hirelings/portraits/<type>.png         the portraits; hirelings/lifebar.png, hirelings/npcinv.png
//   hirelings/sounds/...                   the hit and death sounds
import type { PackedSheet } from './catalog.ts';
import { d2Url } from './d2url.ts';
import { FROST_GRUMP_INFO, GRUMP_LOOK, GRUMP_TINT } from './mercs/frostGrumpInfo.ts';

/** D2's four hirelings, by the game's name for each: Kashya's, Greiz's, Asheara's and Qual-Kehk's: the Hirelings part's. */
export type D2HirelingType = 'rogue' | 'desert' | 'ironWolf' | 'barbarian';

/** Every hireling type: D2's four, and the Christmas event's Frost Grump of ours (HOR-9101, mercs/frostGrumpInfo.ts). */
export type HirelingType = D2HirelingType | 'frostGrump';

export const HIRELING_TYPES: readonly D2HirelingType[] = ['rogue', 'desert', 'ironWolf', 'barbarian'];

/** The modes a merc plays: idle, run, attack and the second attack, cast (the Iron Wolf's), death. No walk, no flinch. */
export type HirelingMode = 'NU' | 'RN' | 'A1' | 'A2' | 'SC' | 'DT';

/** A sound as audio.json has one (AudioManifest['sounds']): its files to pick from at random, with sounds.txt's volume. */
export interface HirelingSound {
  volume: number;
  variants: { file: string }[];
}

/** A rectangle in pixels: a slot, relative to the panel's top-left corner. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One of hireling.txt's Skill1-6, with its columns as the file has them. */
export interface HirelingSkill {
  /** skills.txt `skill` as hireling.txt names it: 'Fire Arrow', 'Inner Sight', 'Jab'. */
  skill: string;
  /** The game's id for it (tools/lib.ts skillId): fireArrow, innerSight, jab. */
  id: string;
  /** Mode: the monster mode D2 casts it in (4 is A1; 7 SC...), as the file has it. */
  mode: number;
  /** Chance: its weight among his skills at the row's level, in percent. */
  chance: number;
  /** ChancePerLvl: what Chance gains a level above the row's. */
  chancePerLevel: number;
  /** Level: the skill's level at the row's level. */
  level: number;
  /** LvlPerLvl: in 32nds of a skill level per level of his above the row's (D2: Level + (L - row level) × LvlPerLvl / 32). */
  levelThirtySecondsPerLevel: number;
}

/**
 * One of hireling.txt's rows of version 100 (Lord of Destruction's): a type, sub-type and difficulty at one level, the
 * base its stats grow from. Every number is the file's, unconverted; the field's name or comment says its unit.
 */
export interface HirelingRow {
  /** Hireling: D2's name for the type ('Rogue Scout', 'Eastern Sorceror'). */
  hireling: string;
  /** SubType: 'Fire - Normal', 'Comb-Nightmare', '1hs-Hell'. */
  subType: string;
  /** Id: the sub-type's number, shared by its rows at each level. */
  id: number;
  /** The monstats Id of the look it uses (hireling.txt Class, monstats hcIdx): roguehire, act5hire2. */
  look: string;
  act: number;
  /** 1 Normal, 2 Nightmare, 3 Hell. */
  difficulty: number;
  level: number;
  /** Gold: the hire price before D2's level and difficulty factors. */
  gold: number;
  /** Exp/Lvl: his experience curve's factor (Exp/Lvl × L² × (L + 1)). */
  expPerLevel: number;
  hp: number;
  hpPerLevel: number;
  defense: number;
  defensePerLevel: number;
  str: number;
  /** Str/Lvl, in eighths of a point a level. */
  strEighthsPerLevel: number;
  dex: number;
  /** Dex/Lvl, in eighths of a point a level. */
  dexEighthsPerLevel: number;
  /** AR: attack rating. */
  ar: number;
  arPerLevel: number;
  dmgMin: number;
  dmgMax: number;
  /** Dmg/Lvl, in eighths of a point a level, to both ends. */
  dmgEighthsPerLevel: number;
  /** Resist: every resistance, in percent. */
  resist: number;
  /** Resist/Lvl, in quarters of a percent a level. */
  resistQuartersPerLevel: number;
  /** WType1 and WType2: the itemtypes.txt codes of the weapons he wields ('bow', 'spea', 'pole'); empty ones left out. */
  weaponTypes: string[];
  /** DefaultChance: the weight of his plain attack against his skills', in percent. */
  defaultChance: number;
  /** Skill1-6, the empty ones left out. */
  skills: HirelingSkill[];
  /** Head, Torso, Weapon and Shield: the component picks for his look (HirelingLook.components says what they came to). */
  head: number;
  torso: number;
  weapon: number;
  shield: number;
  /** NameFirst and NameLast: the string keys his names run between (HirelingTypeInfo.names has them read). */
  nameFirst: string;
  nameLast: string;
}

/** One look: a monstats.txt hireling unit, composited in the fixed components hireling.txt picks. */
export interface HirelingLook {
  /** monstats Id: roguehire, act2hire, act3hire, act5hire1, act5hire2. */
  id: string;
  /** The DCC token: RG, GU, IW, 0A. */
  token: string;
  /** monstats2 BaseW, upper case: HTH, 1HS, 2HS. */
  weaponClass: string;
  /** The component variant each layer is drawn in (HD → 'med', LH → 'lbw', SH → 'buc'). */
  components: Record<string, string>;
  /** `hirelings/<look>.json`: its modes as PackedSheets (Record<HirelingMode, PackedSheet>, the modes it has). */
  sheets: string;
  /** Each mode's pages' bytes once decoded (RGBA), as monsters.json has a look's; the modes it has. */
  bytes: Partial<Record<HirelingMode, number>>;
  /** monstats Velocity and Run: subtiles a second walking and running. */
  velocity: number;
  run: number;
}

export interface HirelingTypeInfo {
  /** The type's English name ('Rogue Scout', 'Desert Mercenary', 'Iron Wolf', 'Barbarian'): only the first is in D2's string tables. */
  name: string;
  /** hireling.txt Hireling ('Rogue Scout', 'Eastern Sorceror'): its rows' key. */
  hireling: string;
  act: number;
  /**
   * Its looks by monstats Id, the first the default: one for the first three; the Barbarian's two, act5hire1 with a
   * sword in each hand, act5hire2 with one two-handed.
   */
  looks: string[];
  /** Its portrait, 46×41, from data\global\ui\HIREABLES: a PNG under d2/. */
  portrait: string;
  /** Its sound keys in HirelingsManifest.sounds (monsounds.txt HitSound and DeathSound; the Barbarian's are the guard's). */
  sounds: { hit?: string; death?: string };
  /** monsounds.txt HitDelay and DeaDelay, in frames. */
  hitDelay: number;
  deathDelay: number;
  /** Every name D2 gives one of the type, NameFirst to NameLast in order, as the string tables write them. */
  names: string[];
  /** Its hireling.txt rows of version 100, as the file orders them. */
  rows: HirelingRow[];
}

/** One equipment slot of D2's hireling panel: inventory.txt's Hireling2, which D2 places for an 800×600 screen. */
export type HirelingSlot = 'head' | 'torso' | 'rightArm' | 'leftArm';

/** hirelings.json. */
export interface HirelingsManifest {
  /** D2's four as the part writes them; the Frost Grump's beside them once read (withOwnHirelings). */
  types: Record<D2HirelingType, HirelingTypeInfo> & { frostGrump?: HirelingTypeInfo };
  /** Every look, by monstats Id. */
  looks: Record<string, HirelingLook>;
  /** The hit and death sounds, by key (act1hire.hit, act2hire.death): audio.json's way, to join the game's (addAudio). */
  sounds: Record<string, HirelingSound>;
  /** D2's life bar under a party portrait, ui\MENU\partybar.dc6's frame: a PNG, 46×4. */
  lifeBar: string;
  /** D2's hireling panel, ui\PANEL\NpcInv.dc6's four tiles stitched: a PNG, 320×432. */
  panel: { file: string; width: number; height: number };
  /** His four slots on the panel, relative to its top-left corner (Hireling2's screen rectangles less the panel's 80, 60). */
  slots: Record<HirelingSlot, Rect>;
  /**
   * The summons' portraits (HOR-3187, petPortraits.ts), by pettype.txt's type (skeleton, golem, spiritwolf...); absent
   * from an extraction older than it, when only his shows.
   */
  pets?: Record<string, PetTypeArt>;
}

/** One of pettype.txt's types, as the corner draws it (D2's Hireables.cpp). */
export interface PetTypeArt {
  /** pettype.txt's idx: the corner's order. */
  order: number;
  /** Its baseicon, a PNG of ui\HIREABLES' 46×41 portraits. */
  icon: string;
  /** The icon a monster class of the type takes instead, by its monstats Id (bloodgolem, irongolem, firegolem). */
  byClass?: Record<string, string>;
  /** icontype 2: one portrait for the many, with their count on it (skeletons, mages, revives, wolves, ravens). */
  counted: boolean;
  /** drawhp: a life bar under it. */
  life: boolean;
}

let loading: Promise<HirelingsManifest | null> | null = null;

/** hirelings.json, once, with our own types beside D2's (withOwnHirelings); null where the Hirelings part wasn't extracted (an extraction from before HOR-179). */
export function loadHirelings(): Promise<HirelingsManifest | null> {
  loading ??= Promise.all([fetchJson<HirelingsManifest>(d2Url('hirelings.json')), ownPortraits()]).then(([manifest, portraits]) => {
    if (!manifest) return null;
    const own = withOwnHirelings(manifest);
    const types: Partial<Record<HirelingType, HirelingTypeInfo>> = own.types;
    for (const [type, portrait] of Object.entries(portraits) as [HirelingType, string | null][]) {
      const info = types[type];
      if (portrait && info) types[type] = { ...info, portrait };
    }
    return own;
  });
  return loading;
}

/**
 * Our own types' portraits, made on the player's machine from their own files as data URLs (HOR-9101: the Frost
 * Grump's, mercs/frostGrumpPortrait.ts), alongside the table's fetch; none where one can't be made. Imported when it
 * runs, as it draws on a canvas: the server reads this file's table too.
 */
async function ownPortraits(): Promise<Partial<Record<HirelingType, string | null>>> {
  const { grumpPortrait } = await import('./mercs/frostGrumpPortrait.ts');
  return { frostGrump: await grumpPortrait(GRUMP_LOOK, GRUMP_TINT) };
}

/**
 * The Hirelings part's table with our own types beside D2's (HOR-9101: the Frost Grump's rows and names, which D2 has
 * none of): every reader of it, the game's, the server's rule checks' (serverRules.ts) and the leaderboard's seed, the same.
 */
export function withOwnHirelings<T extends Pick<HirelingsManifest, 'types'>>(manifest: T): T {
  return { ...manifest, types: { ...manifest.types, frostGrump: FROST_GRUMP_INFO } };
}

/** A look's modes as PackedSheets (their pages are under d2/ as `pages` names them); null without its file. */
export function loadHirelingSheets(look: HirelingLook): Promise<Partial<Record<HirelingMode, PackedSheet>> | null> {
  return fetchJson(d2Url(look.sheets));
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
