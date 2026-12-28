import { warlockInstalled } from './classes/warlockInstalled.ts';
import type { ClassName, SharedPassiveId } from './classes/kit.ts';
import type { Rarity } from './upgrades.ts';
import type { PassiveId, SkillId } from './types.ts';
import { EXOCET, wearD2Exocet } from './webFont.ts';
import { d2Url } from './d2url.ts';
import { decodePng } from './png.ts';
import { canvasReadback } from './readback.ts';
import { diagnostics, noteError } from './diagnostics.ts';
import { FONT_NAMES, standInFont } from './fontStandIn.ts';
import { loadPlayerFont, PLAYER_FONT, playerFontFamily, wearPlayerFont } from './playerFont.ts';
import avqest from './fonts/AvQest.woff2?url';
import { loadManifest } from './menuFiles.ts';
import { hasD2RFonts, scriptFonts, tr } from './lang/index.ts';
import { promptText } from './padPrompts.ts';
import { isDrawless } from './drawless.ts';
import { withWarlockRows } from './classes/warlockInstalled.ts';

type Rect = [x: number, y: number, width: number, height: number];
export type Rgb = [r: number, g: number, b: number];

export type FontName = 'font6' | 'font8' | 'font16' | 'font24' | 'font30' | 'font42' | 'fontexocet10' | 'fontformal12';
export type TextColor = 'white' | 'red' | 'green' | 'blue' | 'gold' | 'grey' | 'black' | 'tan' | 'orange' | 'yellow' | 'darkGreen' | 'purple';

export interface FontInfo {
  file: string;
  cellWidth: number;
  cellHeight: number;
  /** Inked rows inside each cell. */
  top: number;
  height: number;
  /** Brightest glyph channel, the level that tints to the full text colour. */
  peak: number;
  advance: number[];
}

export interface SkillIconInfo {
  sheet: string;
  frame: number;
  /** Skill tree tab (1-3) and slot (1-based row and column); 0 for skills outside the tree. */
  page: number;
  row: number;
  column: number;
}

/** public/d2/ui.json, written by tools/extract-ui.ts. Files are relative to public/d2/. */
export interface UiManifest {
  controlPanel: string;
  life: string;
  mana: string;
  /** The life globe's poisoned green (hlthmana.dc6's third frame, HOR-3832); missing from extractions before it. */
  lifePoison?: string | null;
  lifeGlass: string;
  manaGlass: string;
  levelButton: string[];
  statsPanel: string;
  inventoryPanel: string;
  /** Each class's skill tree panel by class id (sorceress...): tab strip, the trees by SkillPage 1-3 and their tab labels. */
  classTrees: Record<string, { tabs: string; pages: string[]; labels: string[] }>;
  borderLeft: string;
  borderRight: string;
  button: string[];
  /** An NPC's store panel (buysell.dc6, 320×432) and its 32×32 buttons in normal/pressed pairs: blank, buy, sell, repair, identify, cancel... */
  storePanel?: string | null;
  storeButtons?: string[];
  /** D2's anvil panel (menu\\upgrade.dc6, 119×184, HOR-6256): Charsi's Forge; missing from extractions before it. */
  anvilPanel?: string | null;
  /** D2's stash panel (TradeStash.dc6, 320×432) and its 6×8 grid; missing from extractions before HOR-145. */
  stashPanel?: string | null;
  stash?: { grid: { x: number; y: number; columns: number; rows: number; cell: number } } | null;
  /**
   * D2's mini panel (HOR-198): the panel; its eight buttons in normal/pressed pairs (Character, Inventory, Skill Tree,
   * Party, Automap, Message Log, Quest Log, Game Menu); the control panel's arrow button that opens it (up, up pressed,
   * down, down pressed); and string.tbl's names for the buttons and for the arrow as it opens and closes the panel.
   * Missing from extractions before it.
   */
  miniPanel?: { panel: string; buttons: string[]; toggle: string[]; labels: string[]; open: string; close: string } | null;
  cursor: string;
  cursor2x: string;
  cursor4x: string;
  cursorHotspot: [number, number];
  inventory: {
    panel: [number, number];
    grid: { x: number; y: number; columns: number; rows: number; cell: number };
    /** By D2 body location: rArm, lArm, torso, head, neck, rHand, lHand, belt, feet, gloves. */
    slots: Record<string, Rect>;
  } | null;
  skillIcons: {
    size: number;
    sheets: Record<string, { file: string; columns: number; count: number }>;
    skills: Record<string, SkillIconInfo>;
  };
  itemIcons: Partial<Record<ItemIconName, string>>;
  fonts: Partial<Record<FontName, FontInfo>>;
  textColors: Record<TextColor, Rgb> | null;
  /** Exocet from the player's own D2R install (tools/extract-ui.ts, HOR-494), or null: then it's traced from font42. */
  exocet?: string | null;
  /** The fonts the extraction couldn't read, and why (HOR-2524): they're drawn by stand-ins (fontStandIn.ts). */
  fontsMissing?: Partial<Record<FontName, string>>;
}

/**
 * D2 inventory pictures in the UI art (tools/extract-ui.ts): the fallback choices and the shared passives' items, and
 * Akara's potions (HOR-3298): misc.txt's hp3, hp4 and hp5 (her Healing Potion by grade), yps and wms.
 */
export type ItemIconName =
  | 'potion'
  | 'gold'
  | 'charm'
  | 'amulet'
  | 'boots'
  | 'ring'
  | 'gloves'
  | 'healing'
  | 'greaterHealing'
  | 'superHealing'
  | 'antidote'
  | 'thawing';

/** Akara's Healing Potion's picture by the grade it is (HOR-3298, belt.ts boughtHealing). */
const HEALING_ICONS: Record<string, ItemIconName> = { 'Healing Potion': 'healing', 'Greater Healing Potion': 'greaterHealing', 'Super Healing Potion': 'superHealing' };

/**
 * The CSS filter that turns the potion picture (Full Rejuvenation's purple) into each of Akara's potions' colours,
 * where an extraction from before HOR-3298 lacks their own: red, green and orange.
 */
export const POTION_TINTS: Record<'healing' | 'antidote' | 'thawing', string> = {
  healing: 'hue-rotate(80deg)',
  antidote: 'hue-rotate(200deg)',
  thawing: 'hue-rotate(110deg) saturate(1.4)',
};

/**
 * One of Akara's potions' inventory pictures (HOR-3298), her Healing Potion's by its grade's name: its own, or the
 * potion's with its tint; null without either.
 */
export function potionPicture(manifest: Pick<UiManifest, 'itemIcons'>, kind: 'healing' | 'antidote' | 'thawing', grade: string): { file: string; filter?: string } | null {
  const own = manifest.itemIcons[kind === 'healing' ? (HEALING_ICONS[grade] ?? 'healing') : kind];
  if (own) return { file: own };
  const potion = manifest.itemIcons.potion;
  return potion ? { file: potion, filter: POTION_TINTS[kind] } : null;
}

/** The extracted D2 interface art, ready to use: the manifest plus decoded bitmap fonts. */
export interface UiArt {
  manifest: UiManifest;
  fonts: Partial<Record<FontName, BitmapFont>>;
  colors: Record<TextColor, Rgb>;
  /** The fonts drawn by a stand-in (fontStandIn.ts, HOR-2524), each with why D2's isn't here, and the stand-in's family. */
  standIns?: { family: string; fonts: Partial<Record<FontName, string>> };
  /** The player's own font's name (playerFont.ts, HOR-9234), every one of D2's fonts drawn in it; missing for D2's. */
  playerFont?: string;
}

// D2's text colours (Pal.PL2), for when the manifest has none.
const TEXT_COLORS: Record<TextColor, Rgb> = {
  white: [255, 255, 255],
  red: [255, 77, 77],
  green: [0, 255, 0],
  blue: [105, 105, 255],
  gold: [199, 179, 119],
  grey: [105, 105, 105],
  black: [0, 0, 0],
  tan: [208, 194, 125],
  orange: [255, 168, 0],
  yellow: [255, 255, 100],
  darkGreen: [0, 128, 0],
  purple: [174, 0, 255],
};

/** D2 item colours, the way the game uses them: blue skills, yellow passives, gold evolutions. */
export const RARITY_COLORS: Record<Rarity, TextColor> = { normal: 'white', magic: 'blue', rare: 'yellow', set: 'green', runeword: 'gold', unique: 'gold', crafted: 'orange' };

const warlockIcons = {
  summonGoatman: 'Summon Goatman', miasmaBolt: 'Miasma Bolt', cleave: 'Cleave', ringOfFire: 'Ring of Fire',
  miasmaChains: 'Miasma Chain', abyss: 'Abyss', flameWave: 'Flame Wave', apocalypse: 'Apocalypse', enhancedEntropy: 'Enhanced Entropy',
  summonTainted: 'Summon Tainted', summonDefiler: 'Summon Defiler', deathMark: 'Death Mark', bindDemon: 'Bind Demon',
  bloodBoil: 'Blood Boil', engorge: 'Engorge', consume: 'Consume', demonicMastery: 'Demonic Mastery', bloodOath: 'Blood Oath',
  echoingStrike: 'Echoing Strike', bladeWarp: 'Blade Warp', eldritchBlast: 'Eldritch Blast', mirroredBlades: 'Mirrored Blades',
  levitate: 'Levitation Mastery', psychicWard: 'Psychic Ward', hexBane: 'Hex: Bane', hexPurge: 'Hex: Purge', hexSiphon: 'Hex: Siphon',
  sigilLethargy: 'Sigil: Lethargy', sigilRancor: 'Sigil: Rancor', sigilDeath: 'Sigil: Death',
};

/**
 * The D2 skill whose icon stands for each of the game's skills and passives. A class's skill tree shows the icons that
 * are its own D2 skills in their D2 slots; a stand-in whose slot is taken (Widowmaker's Guided Arrow) or lies on
 * another tree takes a free slot on the skill's own tree instead. The shared passives are D2 items (SHARED_ITEMS,
 * gameIcon) but for the Sorceress's Telekinesis, one of her own skills: a shared passive's icon named here is hers only.
 * An evolution that wears its base's icon is told from it by the gold frame the HUD draws on every evolution's icon
 * (d2hud.ts icon, HOR-1256).
 */
export const ICONS: Record<SkillId | PassiveId, string> = {
  ...(warlockInstalled ? warlockIcons : ({} as typeof warlockIcons)),
  // Amazon. Widowmaker (seekerArrow) is a unique bow, not a skill, so it wears Guided Arrow's icon.
  magicArrow: 'Magic Arrow',
  fireArrow: 'Fire Arrow',
  coldArrow: 'Cold Arrow',
  explodingArrow: 'Exploding Arrow',
  multipleShot: 'Multiple Shot',
  guidedArrow: 'Guided Arrow',
  jab: 'Jab',
  powerStrike: 'Power Strike',
  poisonJavelin: 'Poison Javelin',
  impale: 'Impale',
  lightningBolt: 'Lightning Bolt',
  valkyrie: 'Valkyrie',
  iceArrow: 'Ice Arrow',
  strafe: 'Strafe',
  freezingArrow: 'Freezing Arrow',
  immolationArrow: 'Immolation Arrow',
  fend: 'Fend',
  chargedStrike: 'Charged Strike',
  lightningStrike: 'Lightning Strike',
  plagueJavelin: 'Plague Javelin',
  lightningFury: 'Lightning Fury',
  seekerArrow: 'Guided Arrow',
  criticalStrike: 'Critical Strike',
  penetrate: 'Penetrate',
  pierce: 'Pierce',
  dodge: 'Dodge',
  avoid: 'Avoid',
  evade: 'Evade',
  innerSight: 'Inner Sight',
  slowMissiles: 'Slow Missiles',
  dopplezon: 'Dopplezon',
  // Sorceress
  fireBolt: 'Fire Bolt',
  iceBolt: 'Ice Bolt',
  chargedBolt: 'Charged Bolt',
  nova: 'Nova',
  blaze: 'Blaze',
  staticField: 'Static Field',
  meteor: 'Meteor',
  frozenOrb: 'Frozen Orb',
  chainLightning: 'Chain Lightning',
  thunderStorm: 'Thunder Storm',
  fireWall: 'Fire Wall',
  inferno: 'Inferno',
  hydra: 'Hydra',
  lightning: 'Lightning',
  teleport: 'Teleport',
  frostNova: 'Frost Nova',
  iceBlast: 'Ice Blast',
  frozenArmor: 'Frozen Armor',
  fireBall: 'Fire Ball',
  glacialSpike: 'Glacial Spike',
  blizzard: 'Blizzard',
  shiverArmor: 'Shiver Armor',
  chillingArmor: 'Chilling Armor',
  // The Paladin; evolutions without a D2 skill of their own wear their base skill's icon.
  blessedHammer: 'Blessed Hammer',
  holyBolt: 'Holy Bolt',
  zeal: 'Zeal',
  charge: 'Charge',
  holyShield: 'Holy Shield',
  smite: 'Smite',
  sacrifice: 'Sacrifice',
  vengeance: 'Vengeance',
  conversion: 'Conversion',
  hammerOfZakarum: 'Blessed Hammer',
  fistOfTheHeavens: 'Fist of the Heavens',
  fanaticZeal: 'Zeal',
  holyCharge: 'Charge',
  exile: 'Holy Shield',
  rusthandle: 'Vengeance',
  almaNegra: 'Smite',
  bloodrise: 'Sacrifice',
  sanctuary: 'Sanctuary',
  might: 'Might',
  holyFire: 'Holy Fire',
  holyFreeze: 'Holy Freeze',
  holyShock: 'Holy Shock',
  concentration: 'Concentration',
  fanaticism: 'Fanaticism',
  conviction: 'Conviction',
  thorns: 'Thorns',
  blessedAim: 'Blessed Aim',
  prayer: 'Prayer',
  resistFire: 'Resist Fire',
  resistCold: 'Resist Cold',
  resistLightning: 'Resist Lightning',
  salvation: 'Salvation',
  cleansing: 'Cleansing',
  meditation: 'Meditation',
  redemption: 'Redemption',
  vigor: 'Vigor',
  defiance: 'Defiance',
  // Barbarian. Lacerator (whirlingAxes) is a unique throwing axe, not a skill, so it wears Double Throw's icon.
  doubleSwing: 'Double Swing',
  bash: 'Bash',
  stun: 'Stun',
  leap: 'Leap',
  doubleThrow: 'Double Throw',
  whirlwind: 'Whirlwind',
  howl: 'Howl',
  taunt: 'Taunt',
  shout: 'Shout',
  battleCry: 'Battle Cry',
  warCry: 'War Cry',
  grimWard: 'Grim Ward',
  frenzy: 'Frenzy',
  concentrate: 'Concentrate',
  berserk: 'Berserk',
  leapAttack: 'Leap Attack',
  whirlingAxes: 'Double Throw',
  battleOrders: 'Battle Orders',
  battleCommand: 'Battle Command',
  axeMastery: 'Axe Mastery',
  swordMastery: 'Sword Mastery',
  maceMastery: 'Mace Mastery',
  poleArmMastery: 'Pole Arm Mastery',
  spearMastery: 'Spear Mastery',
  throwingMastery: 'Throwing Mastery',
  ironSkin: 'Iron Skin',
  increasedStamina: 'Increased Stamina',
  naturalResistance: 'Natural Resistance',
  findPotion: 'Find Potion',
  findItem: 'Find Item',
  increasedSpeed: 'Increased Speed',
  // Assassin. skills.txt names some by older names: Fire Trauma is Fire Blast, Shock Field Shock Web, Quickness Burst of
  // Speed, Wake of Fire Sentry and Inferno Sentry the Wakes, Royal Strike Phoenix Strike.
  fireTrauma: 'Fire Trauma',
  shockField: 'Shock Field',
  chargedBoltSentry: 'Charged Bolt Sentry',
  bladeSentinel: 'Blade Sentinel',
  tigerStrike: 'Tiger Strike',
  cobraStrike: 'Cobra Strike',
  fistsOfFire: 'Fists of Fire',
  dragonTalon: 'Dragon Talon',
  psychicHammer: 'Psychic Hammer',
  cloakOfShadows: 'Cloak of Shadows',
  shadowWarrior: 'Shadow Warrior',
  wakeOfFireSentry: 'Wake of Fire Sentry',
  infernoSentry: 'Inferno Sentry',
  lightningSentry: 'Lightning Sentry',
  deathSentry: 'Death Sentry',
  bladeFury: 'Blade Fury',
  bladeShield: 'Blade Shield',
  royalStrike: 'Royal Strike',
  clawsOfThunder: 'Claws of Thunder',
  bladesOfIce: 'Blades of Ice',
  dragonClaw: 'Dragon Claw',
  dragonTail: 'Dragon Tail',
  dragonFlight: 'Dragon Flight',
  mindBlast: 'Mind Blast',
  shadowMaster: 'Shadow Master',
  clawMastery: 'Claw Mastery',
  weaponBlock: 'Weapon Block',
  quickness: 'Quickness',
  fade: 'Fade',
  venom: 'Venom',
  // The shared passives, D2 items for every class but Telekinesis on the Sorceress's tree (Frozen Armor, Enchant,
  // Teleport and Warmth, which stood in for the rest, are her own skills now); then the Sorceress's own passives.
  vitality: '',
  energyShield: 'Energy Shield',
  fcr: '',
  frw: '',
  replenish: '',
  telekinesis: 'Telekinesis',
  fireMastery: 'Fire Mastery',
  coldMastery: 'Cold Mastery',
  lightningMastery: 'Lightning Mastery',
  warmth: 'Warmth',
  enchant: 'Enchant',
  // Necromancer
  teeth: 'Teeth',
  corpseExplosion: 'Corpse Explosion',
  poisonDagger: 'Poison Dagger',
  amplifyDamage: 'Amplify Damage',
  raiseSkeleton: 'Raise Skeleton',
  raiseSkeletalMage: 'Raise Skeletal Mage',
  clayGolem: 'Clay Golem',
  bonePrison: 'Bone Prison',
  weaken: 'Weaken',
  dimVision: 'Dim Vision',
  ironMaiden: 'Iron Maiden',
  terror: 'Terror',
  lifeTap: 'Life Tap',
  boneSpear: 'Bone Spear',
  boneSpirit: 'Bone Spirit',
  poisonExplosion: 'Poison Explosion',
  poisonNova: 'Poison Nova',
  decrepify: 'Decrepify',
  confuse: 'Confuse',
  attract: 'Attract',
  revive: 'Revive',
  bloodGolem: 'BloodGolem',
  ironGolem: 'IronGolem',
  fireGolem: 'FireGolem',
  boneArmor: 'Bone Armor',
  boneWall: 'Bone Wall',
  lowerResist: 'Lower Resist',
  skeletonMastery: 'Skeleton Mastery',
  golemMastery: 'Golem Mastery',
  summonResist: 'Summon Resist',
  // Druid, by skills.txt's own names (Fissure is Eruption, Dire Wolf is Fenris, Lycanthropy is Shape Shifting).
  // Ravenlore and Spirit Keeper are his D2 pelts, not skills: they wear the Necromancer's summoning passives, in free
  // slots on his Summoning tree.
  firestorm: 'Firestorm',
  arcticBlast: 'Arctic Blast',
  eruption: 'Eruption',
  twister: 'Twister',
  raven: 'Raven',
  plaguePoppy: 'Plague Poppy',
  oakSage: 'Oak Sage',
  wearwolf: 'Wearwolf',
  wearbear: 'Wearbear',
  moltenBoulder: 'Molten Boulder',
  volcano: 'Volcano',
  armageddon: 'Armageddon',
  tornado: 'Tornado',
  hurricane: 'Hurricane',
  summonSpiritWolf: 'Summon Spirit Wolf',
  summonFenris: 'Summon Fenris',
  summonGrizzly: 'Summon Grizzly',
  heartOfWolverine: 'Heart of Wolverine',
  spiritOfBarbs: 'Spirit of Barbs',
  fury: 'Fury',
  maul: 'Maul',
  shockWave: 'Shock Wave',
  cycleOfLife: 'Cycle of Life',
  vines: 'Vines',
  shapeShifting: 'Shape Shifting',
  feralRage: 'Feral Rage',
  fireClaws: 'Fire Claws',
  cycloneArmor: 'Cyclone Armor',
  rabies: 'Rabies',
  hunger: 'Hunger',
  ravenlore: 'Skeleton Mastery',
  spiritKeeper: 'Summon Resist',
};

/**
 * What the shared passives look like (but Telekinesis on the Sorceress's tree): the D2 item that carries the stat. A
 * Small Charm (D2's "of Vita" charms add life), an Amulet (Faster Cast Rate), Boots (Faster Run/Walk), a Ring (Replenish
 * Life) and Leather Gloves for Telekinesis's long reach. Item art never lands on a class's skill tree.
 */
export const SHARED_ITEMS: Record<SharedPassiveId, ItemIconName> = {
  vitality: 'charm',
  fcr: 'amulet',
  frw: 'boots',
  replenish: 'ring',
  telekinesis: 'gloves',
};

/** The icon for a skill or passive as `cls` sees it: a shared passive is a D2 item, but where ICONS names her own for the Sorceress. */
export function gameIcon(ui: UiArt, id: SkillId | PassiveId, cls: ClassName | undefined, dim = false) {
  const item = cls === 'sorceress' && ICONS[id] ? undefined : SHARED_ITEMS[id as SharedPassiveId];
  return item ? itemIcon(ui, item) : skillIcon(ui, ICONS[id], dim);
}

/** Loads public/d2/ui.json and its fonts, or null when the UI hasn't been extracted (noted, menuFiles.ts). */
export async function loadUi(): Promise<UiArt | null> {
  const manifest = withWarlockRows('ui', await loadManifest<UiManifest>(d2Url('ui.json'), 'ui.json'));
  if (!manifest) return null;
  // The player's own font, from the desktop app's File > Font (HOR-9234): every one of D2's fonts drawn in it, at D2's
  // sizes, as a stand-in draws a missing one.
  const player = await loadPlayerFont();
  const fonts: UiArt['fonts'] = {};
  if (player) {
    for (const name of FONT_NAMES) {
      const { info, atlas } = standInFont(name, PLAYER_FONT);
      fonts[name] = new BitmapFont(info, atlas);
    }
    diagnostics.note('note', `D2's fonts drawn in the player's font, ${player}`);
  } else {
    await Promise.all(
      (Object.entries(manifest.fonts) as [FontName, FontInfo][]).map(async ([name, info]) => {
        const pixels = await fontPixels(info.file);
        if (pixels) fonts[name] = new BitmapFont(info, pixels);
      }),
    );
  }
  const standIns = await standInFonts(manifest, fonts);
  // The HTML text's Exocet: the player's own font, else D2R's own when the player's install had it, else traced from
  // these same glyphs. It swaps in for Cinzel when it's ready, so nothing waits on it.
  const exocet = () => wearD2Exocet(fonts, manifest.exocet ? d2Url(manifest.exocet) : null);
  if (player) void wearPlayerFont(EXOCET).then((worn) => worn || exocet());
  else exocet();
  return { manifest, fonts, colors: manifest.textColors ?? TEXT_COLORS, ...(standIns && { standIns }), ...(player && { playerFont: player }) };
}

/** The family stand-in fonts are drawn in: D2R's Exocet from the player's install, else AvQest, an Exocet look-alike. */
const STAND_IN_FAMILY = 'D2 Exocet Stand-in';

/**
 * Each of D2's fonts missing from `fonts` (not extracted, or failing to load) drawn by a stand-in (HOR-2524), so D2's
 * menus and Charsi's store panel never go without them; what stood in and why, noted. Null when none was missing.
 */
async function standInFonts(manifest: UiManifest, fonts: UiArt['fonts']): Promise<UiArt['standIns'] | null> {
  const missing = FONT_NAMES.filter((name) => !fonts[name]);
  if (!missing.length || typeof document === 'undefined') return null;
  let family = 'Cinzel';
  const faces: [family: string, url: string, name: string][] = [
    ...(manifest.exocet ? [[STAND_IN_FAMILY, d2Url(manifest.exocet), "D2R's Exocet"] as [string, string, string]] : []),
    ['AvQest', avqest, 'AvQest'],
  ];
  for (const [face, url, name] of faces) {
    if (typeof FontFace === 'undefined') break;
    try {
      document.fonts.add(await new FontFace(face, `url(${url})`).load());
      family = face;
      break;
    } catch (error) {
      noteError(`game files: ${name}`, error);
    }
  }
  await document.fonts?.load(`16px "${family}"`).catch(() => []);
  const why: Partial<Record<FontName, string>> = {};
  for (const name of missing) {
    const { info, atlas } = standInFont(name, family);
    fonts[name] = new BitmapFont(info, atlas);
    why[name] = manifest.fontsMissing?.[name] ?? (manifest.fonts[name] ? "didn't load" : 'not extracted');
  }
  diagnostics.note('warn', `D2's fonts drawn in ${family}: ${missing.map((name) => `${name} (${why[name]})`).join(', ')}`);
  return { family, fonts: why };
}

// Until 2026-10-13 the server let browsers keep d2/ files for a day without asking, and images and CSS
// backgrounds don't go through main.ts's revalidating fetch. Those day-old copies (the title screen with LoD's
// subtitle still painted in) live under the bare URLs, so without the build's hashes (d2url.ts) images load under this
// tag instead. Bare URLs revalidate every time now, so the tag never needs to change again.
const CACHE_TAG = '?v=2';

/** A manifest file as a URL the page can load. */
export function asset(file: string) {
  return d2Url(file, CACHE_TAG);
}

/**
 * A font atlas's pixels, tried again decoded from its PNG when the first try fails (HOR-2524): a font missing takes D2's
 * menus with it (Frontend.load) and Charsi's store panel (font16), so one that won't load is noted.
 */
export async function fontPixels(file: string, load: (file: string, decode?: boolean) => Promise<ImageData> = loadPixels): Promise<ImageData | null> {
  try {
    return await load(file);
  } catch {
    try {
      return await load(file, true);
    } catch (error) {
      noteError(`game files: ${file}`, error);
      return null;
    }
  }
}

/**
 * A font atlas's pixels. Through a canvas where it reads back what's drawn; where the browser tampers with that
 * (readback.ts: Brave's Shields, fingerprint blockers), or with `decode`, decoded from its PNG in JS, as noise would
 * box every word.
 */
async function loadPixels(file: string, decode = canvasReadback() !== 'exact'): Promise<ImageData> {
  if (decode) {
    const response = await fetch(d2Url(file, CACHE_TAG, { png: true }));
    if (!response.ok) throw new Error(`Couldn't load ${file}`);
    const { data, width, height } = await decodePng(new Uint8Array(await response.arrayBuffer()));
    return new ImageData(data, width, height);
  }
  const url = asset(file);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, image.width, image.height);
}

// Characters D2's fonts lack or draw as '?' (the middle dot, though Latin-1, is one of them).
// A no-break space (a tempered line's "×3", HOR-6256) wraps with the word before it and draws as a space.
const SUBSTITUTES: Record<string, string> = { '\u00a0': ' ', '·': '-', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '…': '.' };

export interface TextOptions {
  color?: Rgb | null;
  align?: 'left' | 'center' | 'right';
  /** Wrap at this many pixels. */
  maxWidth?: number;
  /** Wrapped lines about even in width (BitmapFont.balance), for a hover box's centred lines. */
  balance?: boolean;
  /** A 1px black drop shadow, for text drawn straight over the world. */
  shadow?: boolean;
  /**
   * A 1px black edge all round as well as the shadow, for D2's big gold banners over a busy floor (HOR-8682: "The
   * Smith has come" in font30's thin gold read as nothing over the pack it announced).
   */
  outline?: boolean;
}

/** An outline's offsets (TextOptions.outline): the eight pixels round each. */
const OUTLINE: readonly [number, number][] = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx): [number, number][] => (dx || dy ? [[dx, dy]] : [])));

/** One of D2's bitmap fonts: glyph cells from its DC6, advances from its .tbl. */
export class BitmapFont {
  readonly lineHeight: number;
  readonly info: FontInfo;
  private atlas: ImageData;
  /** Glyphs worked out in each colour (glyph()). */
  private glyphs = new Map<string, Uint32Array[]>();
  /** The script font's size for this font (Hangul's or Hanzi's), the row its letters stand on, their widths, and the font's own colour. */
  private foreignSize = 0;
  private foreignFamily = '';
  private foreignWeight = '';
  private baseline = 0;
  private foreignWidths = new Map<string, number>();
  private faceLook: { level: number; own: Rgb; outline: { level: number; own: Rgb } | null } | null = null;

  constructor(info: FontInfo, atlas: ImageData) {
    this.info = info;
    this.atlas = atlas;
    this.lineHeight = info.height + Math.max(2, Math.round(info.height / 4));
  }

  /**
   * The width of `text` in the game's language (lang/index.ts), as canvas() draws it. Text is translated on its way in
   * here, in wrap(), balance() and canvas(), so callers keep writing English; its keys become the pad's buttons while
   * the pad is in use (padPrompts.ts).
   */
  width(text: string) {
    return this.measure(promptText(tr(text)));
  }

  wrap(text: string, maxWidth: number) {
    return this.wrapLines(promptText(tr(text)), maxWidth);
  }

  /**
   * Wraps each paragraph into as few lines as `wrap` does, but at the narrowest width that still takes, so its lines
   * come out about even: "One more level-up skip / per run, per rank" rather than a full line over an orphan "per rank".
   */
  balance(text: string, maxWidth: number) {
    return this.balanceLines(promptText(tr(text)), maxWidth);
  }

  /**
   * The text as a canvas at the font's own pixel size. A colour tints the grey fonts into one of D2's text colours;
   * without one, a font keeps its own (font24-42 are gold). Drawn again should the GPU's loss take the canvas's
   * pixels (HOR-4230: the HUD's labels and the Esc menu's lines, drawn from these, came back blank for good).
   */
  canvas(text: string, options: TextOptions = {}) {
    text = promptText(tr(text));
    const { color = null, align = 'center', maxWidth, balance = false, shadow = false, outline = false } = options;
    const lines = maxWidth ? (balance ? this.balanceLines(text, maxWidth) : this.wrapLines(text, maxWidth)) : text.split('\n');
    const widths = lines.map((line) => this.measure(line));
    // An outline is a pixel all round: the text drawn a pixel in, its canvas two wider and taller.
    const inset = outline ? 1 : 0;
    const pad = outline ? 2 : shadow ? 1 : 0;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, ...widths) + pad;
    canvas.height = lines.length * this.lineHeight - (this.lineHeight - this.info.height) + pad;
    canvas.className = 'd2-text';
    canvas.textContent = text;
    const places = lines.map((line, i) => {
      const room = canvas.width - pad - widths[i];
      const x = align === 'left' ? 0 : align === 'right' ? room : Math.floor(room / 2);
      return { line, x: x + inset, y: i * this.lineHeight + inset };
    });
    const paint = () => {
      const ctx = canvas.getContext('2d')!;
      const image = ctx.createImageData(canvas.width, canvas.height);
      for (const { line, x, y } of places) {
        if (outline) for (const [dx, dy] of OUTLINE) this.draw(image, line, x + dx, y + dy, [0, 0, 0]);
        else if (shadow) this.draw(image, line, x + 1, y + 1, [0, 0, 0]);
        this.draw(image, line, x, y, color);
      }
      ctx.putImageData(image, 0, 0);
      // Letters D2's font has no glyph for (Hangul, Hanzi) go on top in their script's font, in the same colour.
      for (const { line, x, y } of places) {
        if (outline) for (const [dx, dy] of OUTLINE) this.drawForeign(ctx, line, x + dx, y + dy, [0, 0, 0]);
        else if (shadow) this.drawForeign(ctx, line, x + 1, y + 1, [0, 0, 0]);
        this.drawForeign(ctx, line, x, y, color);
      }
    };
    // On a page that's never drawn (a replay's, drawless.ts, HOR-8012) its size is all anyone reads.
    if (isDrawless()) return canvas;
    paint();
    canvas.addEventListener('contextrestored', paint);
    return canvas;
  }

  private measure(text: string) {
    let width = 0;
    for (const ch of text) width += this.advanceOf(ch);
    return width;
  }

  private wrapLines(text: string, maxWidth: number) {
    const lines: string[] = [];
    for (const paragraph of text.split('\n')) {
      let line = '';
      for (const { word, glued } of breakable(paragraph)) {
        const next = line ? (glued ? line + word : `${line} ${word}`) : word;
        if (line && this.measure(next) > maxWidth) {
          // A list's separator (" · ", drawn as D2's dash) never ends or starts a wrapped line: the break stands in
          // for it, as it would in D2's own wrapped hints.
          lines.push(line.endsWith(' ·') ? line.slice(0, -2) : line);
          line = word === '·' ? '' : word;
        } else {
          line = next;
        }
      }
      // An empty paragraph is a blank line; a separator dropped at the very end leaves nothing to add.
      if (line || !paragraph) lines.push(line);
    }
    return lines;
  }

  private balanceLines(text: string, maxWidth: number) {
    return text.split('\n').flatMap((paragraph) => {
      const lines = this.wrapLines(paragraph, maxWidth);
      const count = lines.length;
      if (count < 2) return lines;
      // Greedy wrapping never takes more lines at a greater width, so the narrowest width with as few is a search.
      let low = 0;
      let high = maxWidth;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (this.wrapLines(paragraph, mid).length <= count) high = mid;
        else low = mid + 1;
      }
      return this.wrapLines(paragraph, low);
    });
  }

  /** How far `ch` moves the pen: its glyph's advance, or a Hangul or Hanzi letter's width in its script's font. */
  private advanceOf(ch: string) {
    if (!isForeign(ch)) return this.info.advance[this.code(ch)];
    let width = this.foreignWidths.get(ch);
    if (width === undefined) {
      const g = measuring();
      g.font = this.foreignFont();
      width = Math.round(g.measureText(ch).width);
      this.foreignWidths.set(ch, width);
    }
    return width;
  }

  /**
   * Hangul and Hanzi as D2R draws them: in its title font (kodia, its Korean Exocet; its Chinese one) beside D2's
   * Exocet fonts (the buttons' and font24-42), and in its text font (Iris L; its Chinese one), bold, beside its text
   * fonts; about the size of this font's capitals. Without D2R's fonts, Hangul in one of Galmuri's pixel designs at its
   * own size (or twice it), and Hanzi in the system's CJK font at the size D2R's would have.
   */
  private foreignFont() {
    if (!this.foreignSize) {
      const ink = this.ink(72, 0.2); // 'H'
      const { cellWidth, height } = this.info;
      let top = height;
      let bottom = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < cellWidth; x++) {
          if (!ink[y * cellWidth + x]) continue;
          top = Math.min(top, y);
          bottom = Math.max(bottom, y + 1);
        }
      }
      const cap = bottom > top ? bottom - top : height;
      const exocet = /font(exocet10|24|30|42)\b/.test(this.info.file);
      const script = scriptFonts();
      if (hasD2RFonts() || !script.pixel) {
        // kodia's Hangul stands about 0.7 of its size, Iris L's about 0.8; Iris L no smaller than 12 px, to read. font42's
        // a little smaller (1.25), as its lines stand close in the menus. Hanzi stand about as tall in a CJK font.
        const title = cap >= 20 ? 1.25 : 1.4;
        const [title_, text] = hasD2RFonts() ? [script.title, script.text] : [script.fallback, script.fallback];
        [this.foreignSize, this.foreignFamily] = exocet ? [Math.round(cap * title), title_] : [Math.max(12, Math.round(cap * 1.3)), text];
        this.foreignWeight = exocet ? '' : 'bold ';
      } else {
        // Galmuri 11's 12 px up to font16's and the buttons' capitals (10-13 px); its 14-pixel design at 15 px for
        // font24's and font30's (14-17 px); Galmuri 11 doubled, 24 px, for font42's (24 px).
        [this.foreignSize, this.foreignFamily] = cap < 14 ? [12, script.fallback] : cap < 20 ? [15, script.fallbackMiddle] : [24, script.fallback];
      }
      // On the capitals' row, but low enough that the Hangul's top stays in the line's canvas (the font's height): in
      // font6 (a crowded stat page, HOR-8084) Galmuri's 12 px stood a pixel or two above it and lost its top strokes,
      // 프 drawn as 쓰. Never past the canvas's foot, where a letter would lose its bottom instead.
      const g = measuring();
      g.font = this.foreignCss();
      const ascent = Math.ceil(g.measureText(script.sample).actualBoundingBoxAscent || 0);
      this.baseline = Math.max(bottom > top ? bottom : height, Math.min(ascent, height));
    }
    return this.foreignCss();
  }

  /** The script font as CSS: one quoted family, or the system fonts' list as it stands. */
  private foreignCss() {
    const script = this.foreignFamily.includes(',') ? this.foreignFamily : `"${this.foreignFamily}"`;
    // The player's own font first (HOR-9234), where it has the letter; the script's font draws the rest.
    const player = playerFontFamily();
    const family = player ? `"${player}", ${script}` : script;
    return `${this.foreignWeight}${this.foreignSize}px ${family}`;
  }

  /**
   * The Hangul and Hanzi runs of `line`, drawn where the bitmap glyphs left room for them, looking as D2's letters do around
   * them: in their face's colour, and in an outline of their outline's colour for the fonts that have one (font24-42's
   * and the buttons' carved Exocet).
   */
  private drawForeign(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, color: Rgb | null) {
    if (![...line].some(isForeign)) return;
    ctx.font = this.foreignFont();
    ctx.textBaseline = 'alphabetic';
    const look = this.face();
    const tint = (level: number, own: Rgb) => (color ? color.map((c) => Math.round(c * level)) : own).join(',');
    const step = this.foreignSize >= 28 ? 2 : 1;
    const passes: [string, number, number][] = [];
    if (look.outline) {
      const around = `rgb(${tint(look.outline.level, look.outline.own)})`;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) passes.push([around, dx * step, dy * step]);
    }
    passes.push([`rgb(${tint(look.level, look.own)})`, 0, 0]);
    for (const [fill, dx, dy] of passes) {
      ctx.fillStyle = fill;
      let at = x;
      for (const ch of line) {
        if (isForeign(ch)) ctx.fillText(ch, at + dx, y + this.baseline + dy);
        at += this.advanceOf(ch);
      }
    }
  }

  /**
   * How D2's letters look on average, for a flat letter beside them: their faces' light over the peak (what a tint
   * colour is scaled by) and own colour, and the same of their dark outline when about half their ink is one.
   */
  private face() {
    if (!this.faceLook) {
      const { data } = this.atlas;
      const { peak } = this.info;
      const face = { count: 0, level: 0, sum: [0, 0, 0] };
      const dark = { count: 0, level: 0, sum: [0, 0, 0] };
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const light = Math.max(data[i], data[i + 1], data[i + 2]);
        const part = light >= peak * 0.2 ? face : dark;
        part.count++;
        part.level += Math.min(1, light / peak);
        for (let c = 0; c < 3; c++) part.sum[c] += data[i + c];
      }
      const look = (p: typeof face) => ({ level: p.level / Math.max(1, p.count), own: p.sum.map((v) => Math.round(v / Math.max(1, p.count))) as Rgb });
      this.faceLook = { ...look(face), outline: dark.count > (face.count + dark.count) * 0.3 ? look(dark) : null };
    }
    return this.faceLook;
  }

  /** Glyph `code`'s cell (cellWidth × height), 1 where its pixels are at least `floor` of the font's peak light. */
  ink(code: number, floor: number) {
    const { cellWidth, cellHeight, top, height, peak } = this.info;
    const { data, width } = this.atlas;
    const cx = (code % 16) * cellWidth;
    const cy = Math.floor(code / 16) * cellHeight + top;
    const ink = new Uint8Array(cellWidth * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < cellWidth; x++) {
        const i = ((cy + y) * width + cx + x) * 4;
        if (data[i + 3] && Math.max(data[i], data[i + 1], data[i + 2]) >= peak * floor) ink[y * cellWidth + x] = 1;
      }
    }
    return ink;
  }

  /**
   * Glyph `code` in `color` (its own colours when null): its cell's pixels as RGBA words, 0 where it has no ink.
   * Worked out once a colour and kept: the HUD redraws its counters many times a second (HOR-350).
   */
  private glyph(code: number, color: Rgb | null) {
    const key = color ? `${color[0]},${color[1]},${color[2]}` : 'own';
    let glyphs = this.glyphs.get(key);
    if (!glyphs) this.glyphs.set(key, (glyphs = []));
    const kept = glyphs[code];
    if (kept) return kept;
    const { cellWidth, cellHeight, top, height, peak } = this.info;
    const atlas = this.atlas;
    const cx = (code % 16) * cellWidth;
    const cy = Math.floor(code / 16) * cellHeight + top;
    // Written as bytes, the way an ImageData's are (clamped and rounded), and read back as words.
    const bytes = new Uint8ClampedArray(cellWidth * height * 4);
    for (let gy = 0; gy < height; gy++) {
      for (let gx = 0; gx < cellWidth; gx++) {
        const from = ((cy + gy) * atlas.width + cx + gx) * 4;
        if (atlas.data[from + 3] === 0) continue;
        const to = (gy * cellWidth + gx) * 4;
        if (color) {
          const k = Math.min(1, Math.max(atlas.data[from], atlas.data[from + 1], atlas.data[from + 2]) / peak);
          bytes[to] = color[0] * k;
          bytes[to + 1] = color[1] * k;
          bytes[to + 2] = color[2] * k;
        } else {
          bytes[to] = atlas.data[from];
          bytes[to + 1] = atlas.data[from + 1];
          bytes[to + 2] = atlas.data[from + 2];
        }
        bytes[to + 3] = 255;
      }
    }
    return (glyphs[code] = new Uint32Array(bytes.buffer));
  }

  private draw(out: ImageData, line: string, x: number, y: number, color: Rgb | null) {
    const { cellWidth, height, advance } = this.info;
    const words = new Uint32Array(out.data.buffer, out.data.byteOffset, out.width * out.height);
    for (const ch of line) {
      if (isForeign(ch)) {
        x += this.advanceOf(ch);
        continue;
      }
      const code = this.code(ch);
      const glyph = this.glyph(code, color);
      for (let gy = 0; gy < height; gy++) {
        const oy = y + gy;
        if (oy < 0 || oy >= out.height) continue;
        const row = oy * out.width;
        for (let gx = 0; gx < cellWidth; gx++) {
          const ox = x + gx;
          if (ox >= out.width) break;
          const word = glyph[gy * cellWidth + gx];
          if (word !== 0) words[row + ox] = word;
        }
      }
      x += advance[code];
    }
  }

  private code(ch: string) {
    const code = (SUBSTITUTES[ch] ?? ch).charCodeAt(0);
    return code < 256 && this.info.advance[code] ? code : 63; // '?'
  }
}

/** Whether `ch` is a letter D2's fonts have no glyph for but a script font draws: Hangul, or Hanzi and their punctuation. */
function isForeign(ch: string) {
  const c = ch.charCodeAt(0);
  return isHanzi(c) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x3130 && c <= 0x318f) || (c >= 0x1100 && c <= 0x11ff);
}

/** CJK ideographs, their punctuation (、。「」) and the full-width forms (，：！（）). */
function isHanzi(c: number) {
  return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff00 && c <= 0xffef);
}

/** Punctuation a Chinese line never starts with: it stays with the letter before it. */
const CLOSING = new Set('，。、：；！？）」』》】〕…%'.split(''));
/** Punctuation a Chinese line never ends with: it goes with the letter after it. */
const OPENING = new Set('（「『《【〔'.split(''));

/**
 * Where a paragraph may break, as D2R's Chinese wraps (HOR-8561): at each space, as in English, and between any two
 * Hanzi, which run on without spaces; never before closing punctuation or after opening. `glued` pieces join the line
 * with no space.
 */
export function breakable(paragraph: string): { word: string; glued: boolean }[] {
  const pieces: { word: string; glued: boolean }[] = [];
  for (const word of paragraph.split(' ')) {
    let first = true;
    let piece = '';
    const push = () => {
      pieces.push({ word: piece, glued: !first });
      first = false;
      piece = '';
    };
    for (const ch of word) {
      const c = ch.charCodeAt(0);
      // A break before a Hanzi, or after one before anything, unless punctuation holds the two together.
      const last = piece ? piece.charCodeAt(piece.length - 1) : -1;
      const breakHere = piece !== '' && (isHanzi(c) || isHanzi(last)) && !CLOSING.has(ch) && !OPENING.has(piece[piece.length - 1]);
      if (breakHere) push();
      piece += ch;
    }
    if (piece || first) push();
  }
  return pieces;
}

let measurer: CanvasRenderingContext2D | null = null;
function measuring() {
  return (measurer ??= document.createElement('canvas').getContext('2d')!);
}

/** A 48×48 D2 skill icon by D2 skill name; `dim` uses the darker pressed frame next to it. */
export function skillIcon(ui: UiArt, skill: string, dim = false) {
  const node = document.createElement('div');
  node.className = 'skill-icon';
  const icons = ui.manifest.skillIcons;
  const info = icons.skills[skill];
  const sheet = info && icons.sheets[info.sheet];
  if (!info || !sheet) return node;
  const frame = info.frame + (dim ? 1 : 0);
  node.style.backgroundImage = `url("${asset(sheet.file)}")`;
  node.style.backgroundPosition = `${-(frame % sheet.columns) * icons.size}px ${-Math.floor(frame / sheet.columns) * icons.size}px`;
  return node;
}

/** Inventory pictures two cells across (56px), shrunk to fit the 48px box. */
const LARGE_ITEMS = new Set<ItemIconName>(['boots', 'gloves']);

/** An inventory picture (potion, gold, a shared passive's item) centred in a skill-icon-sized box. */
export function itemIcon(ui: UiArt, name: ItemIconName) {
  const node = document.createElement('div');
  node.className = LARGE_ITEMS.has(name) ? 'skill-icon item-icon large' : 'skill-icon item-icon';
  const file = ui.manifest.itemIcons[name];
  if (file) node.style.backgroundImage = `url("${asset(file)}")`;
  return node;
}
