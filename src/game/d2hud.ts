// D2's own interface over the DOM HUD: the control panel with its globes and skill buttons, the skill popup, the
// skill tree on level-up, the character and inventory panels, hover boxes and bitmap-font text. Only built when
// tools/extract.ts has written public/d2/ui; without it the plain CSS interface stays.
import { BELT_COLUMNS, beltLines, HEALING_POTIONS, type Belt, type BeltPotion } from './belt.ts';
import { language, tr } from './lang/index.ts';
import { cardKey, withKey, type KeyAction } from './keys.ts';
import { GEAR_SET_EMPTY, GEAR_SET_FILL, GEAR_SET_KEEP, GEAR_SET_WEAR, gearSetCount, gearSetName } from './gearSets.ts';
import type { KeyRow } from './pandemonium.ts';
import { CHARMS_EMPTY, diffNumbers, DRAG_PX, endCompare, holdForAll, onCompareBox, pointHints, runSortGrid, sortButtonLines, STASH_TAB_LABELS, STASH_TAB_NOTES, stashCollectChoice, stashNotePage, statPlus, uniquesCount, type Change, type CharacterView, type GearSetButtons, type StashView } from './character.ts';
import { CHARMS, STASH_PAGES, type GridName, type StashPage } from './itemGrid.ts';
import { isLarzuk, STASH_COLS, STASH_ROWS, STASH_ROWS_BEFORE, type Item } from './items.ts';
import type { EssenceCount } from './essences.ts';
import type { HeroNumbers } from './heroStats.ts';
import { fitPages, keepPage, pageShown, pageTitle, type PageShown, type StatPage } from './statPages.ts';
import { hitText, rateText, rechargeLine, type ShownDamage } from './skillDamage.ts';
import { fitNumber, shortNumber, wholeNumber } from './numberText.ts';
import { kitFor, type Kit } from './classes/index.ts';
import { SHARED_PASSIVE_IDS, type ClassName } from './classes/kit.ts';
import { REQ_LEVELS } from './classes/reqLevels.ts';
import { CLASS_TREES, type SkillPage } from './classes/trees.ts';
import { MAX_PASSIVES, MAX_SKILLS, TOUCH, VIEW_HEIGHT, VIEW_WIDTH } from './config.ts';
import { D2Store, hasStoreArt } from './d2screens.ts';
import type { FloorPickup, ItemIcon } from './itemArt.ts';
import { lifeText } from './life.ts';
import type { CharacterTab, HeldBoon, HeldBoons, HudState, LoadoutSlot } from './hud.ts';
import type { GearCastView } from './gearSkills.ts';
import { capBuffs, buffLines, drainShare, moreLines, SHOW_SECONDS, SHRINE_PICTURES, type BuffPicture, type BuffView } from './heroBuffs.ts';
import type { HirelingsManifest } from './hirelingArt.ts';
import { HIRELING_SLOT, JEWEL_SLOTS, MERC_SLOTS, type MercSlot } from './mercGear.ts';
import type { MercPanelView, MercPick, MercView } from './mercView.ts';
import type { MercAuraInfo } from './merc.ts';
import { FAST_CLEARS, TIER_TIME_LIMIT } from '../leaderboard/rules.ts';
import { LiveText } from './liveText.ts';
import { MercPortrait } from './mercPortrait.ts';
import { PetPortraits } from './petPortraits.ts';
import type { MonsterBarView } from './monsterBar.ts';
import { depositDone, stillToMove } from './goldDeposit.ts';
import { DPS_AVERAGE, DPS_PEAK, DPS_TOTAL, dpsLineText, dpsText, type DpsView } from './dpsPanel.ts';
import type { NoticeLine } from './notices.ts';
import { inputMode, promptKey, shownButton } from './padPrompts.ts';
import { TextRecycler } from './textRecycle.ts';
import { padSettings } from './gamepad.ts';
import { isPortrait, isSidewaysPhone } from './portrait.ts';
import { screenRect } from './screenRect.ts';
import { safeArea } from './safeArea.ts';
import { partSynergies, SKILLS, synergyBonus, type Learned } from './skills.ts';
import { MOD_CARRIED, SKILL_MODS, type ModLean, type ModOption } from './skillMods.ts';
import type { Element, PassiveId, SkillId } from './types.ts';
import { ATTRIBUTE_DEFS, ATTRIBUTES, evolutionBans, evolvesFromLine, ITEM_PASSIVE_LINE, PASSIVES, requiredLevel, synergyLines, type Catalyst, type ChoiceView, type EvolutionLine, type OfferStatus } from './upgrades.ts';
import { debuffSeconds, type DebuffId, type DebuffView } from './debuffs.ts';
import { DEFENSE_ROLLS } from './defense.ts';
import { asset, gameIcon, ICONS, itemIcon, potionPicture, RARITY_COLORS, skillIcon, type FontName, type Rgb, type TextColor, type TextOptions, type UiArt, type UiManifest } from './ui.ts';
import { CARD_TEXT_WIDTH, choiceLines, evolutionHover, fitting, MOST_COMPACT, slotBarZoom, type Compact, type HoverLine } from './cardLayout.ts';
import { clearWishlist, isChoiceWishlisted, loadWishlist, toggleWish } from './wishlist.ts';

type Rect = [x: number, y: number, width: number, height: number];

/** How long a finger holds a skill's slot to rest it (HOR-373), as long as the character screen's hold to equip. */
const REST_HOLD_MS = 600;

/** A rested skill's one mark (HOR-373): two small bars in a corner of its dimmed icon, and no words. */
function restMark(rested: boolean): HTMLElement[] {
  if (!rested) return [];
  const mark = document.createElement('div');
  mark.className = 'rest-mark';
  return [mark];
}

export type { HoverLine } from './cardLayout.ts';

/** The Terror clock's pace class (QoL suite #3) from the clock's time and FAST_CLEARS. */
export type PaceClass = 'pace-3' | 'pace-2' | 'pace-1' | 'pace-late';
export function paceClass(time: number): PaceClass {
  const jump = FAST_CLEARS.find((clear) => time < clear.under)?.jump;
  if (jump === 3) return 'pace-3';
  if (jump === 2) return 'pace-2';
  return time < TIER_TIME_LIMIT - 60 ? 'pace-1' : 'pace-late';
}
const PACE_CLASSES = ['pace-3', 'pace-2', 'pace-1', 'pace-late'] as const;

type GameId = SkillId | PassiveId;

/** An icon on the debuff row (D2Hud stateRow): its node, the seconds under it, and what its hover says now. */
interface StateIcon<V> {
  node: HTMLElement;
  seconds: HTMLElement;
  view: V;
}

/** An icon on the buff row (D2Hud buffs): its node, its drain bar's fill, the seconds under it, and its latest view. */
interface BuffIcon {
  node: HTMLElement;
  fill: HTMLElement;
  seconds: HTMLElement;
  view: BuffView;
}

/** Another hero's build on her class's tree (HOR-2716, a leaderboard run's): her kit, where its skills sit, her slots. */
interface TreeBuild {
  kit: Kit;
  cls: ClassName;
  slots: Map<GameId, TreeSlot>;
  loadout: LoadoutSlot[];
  level: number;
  /** The modifier option she ran with on each skill and aura (HOR-3048), by id. */
  mods: Map<string, ModOption>;
}

/** Skill modifiers in the skill window (HOR-2581, skillModSave.ts): the hero's points, each skill's options and the one on. */
export interface ModHandlers {
  points(): { free: number; total: number };
  options(id: string): readonly ModOption[];
  active(id: string): string | null;
  /** Turns `option` on for `id`, or its option off with null. */
  set(id: string, option: string | null): void;
}

/** What each lean says under an option in the skill window. */
const LEAN_LINES: Record<ModLean, string | null> = { horde: 'Better against packs', boss: 'Better against bosses', even: null };
/** The modifier box's text column, a hover box's. */
const MOD_BOX_WIDTH = 236;

// Game equipment slots on D2's body locations (inventory.txt).
const BODY_LOCS: Record<string, string> = {
  weapon: 'rArm',
  shield: 'lArm',
  head: 'head',
  amulet: 'neck',
  body: 'torso',
  gloves: 'gloves',
  ring1: 'rHand',
  ring2: 'lHand',
  belt: 'belt',
  boots: 'feet',
};

// The character panel's boxes (invchar6 frames 0-3), each row a label box and one or two value boxes:
// Strength, Dexterity, Vitality and Energy down the left; Damage ×2, Attack/Defense ×3, Stamina, Life, Mana and
// the four resistances down the right.
const leftRow = (y: number) => ({ label: [10, y, 65, 19] as Rect, values: [[76, y, 39, 19] as Rect] });
const wideRow = (y: number) => ({ label: [161, y, 98, 19] as Rect, values: [[260, y, 50, 19] as Rect] });
const midRow = (y: number) => ({ label: [161, y, 109, 19] as Rect, values: [[271, y, 39, 19] as Rect] });
const pairRow = (y: number) => ({ label: [161, y, 69, 19] as Rect, values: [[231, y, 39, 19], [271, y, 39, 19]] as Rect[] });
const resistRow = (y: number) => ({ label: [174, y, 96, 19] as Rect, values: [[271, y, 39, 19] as Rect] });
const STAT_BOXES = [
  leftRow(82),
  leftRow(144),
  leftRow(230),
  leftRow(292),
  wideRow(82),
  wideRow(106),
  midRow(144),
  midRow(168),
  midRow(192),
  pairRow(230),
  pairRow(254),
  pairRow(292),
  resistRow(331),
  resistRow(355),
  resistRow(379),
  resistRow(403),
];
// Where each of the game's stats goes, as D2's screen lays its own out (HOR-1026): the attributes on theirs down the
// left; the build's Damage on D2's first damage box and the weapon's Attack Damage on its second; Faster Cast Rate and
// Faster Run/Walk on the two Attack Rating boxes, Defense on its own (HOR-5089; Damage Reduced there before Defense was
// its own stat, defense.ts DEFENSE_ROLLS); Magic Find on Stamina; Life and Mana on theirs; the four resistances on
// theirs at the bottom right.
const STAT_ROWS: Record<string, number> = {
  Strength: 0,
  Dexterity: 1,
  Vitality: 2,
  Energy: 3,
  Damage: 4,
  'Attack Damage': 5,
  'Faster Cast Rate': 6,
  'Faster Run/Walk': 7,
  ...(DEFENSE_ROLLS ? { Defense: 8 } : { 'Damage Reduced': 8 }),
  'Magic Find': 9,
  Life: 10,
  Mana: 11,
  'Fire Resistance': 12,
  'Cold Resistance': 13,
  'Lightning Resistance': 14,
  'Poison Resistance': 15,
};
// The stats D2's screen has no box for, each listed in the hover of the box nearest it: Replenish Life on Life's, Gold
// Find on Magic Find's, Damage Reduced and Damage Taken on Defense's (HOR-5089; Damage Taken on Damage Reduced's while
// that held the box), gear's weapon properties (HOR-227) on Attack Damage's, or on Weapon Damage's where it holds that
// box and Attack Damage goes in its hover too (HOR-8649). The class's +tree skills go on the class box's.
const HOVER_HOMES: Record<string, string> = {
  'Replenish Life': 'Life',
  'Gold Find': 'Magic Find',
  ...(DEFENSE_ROLLS ? { 'Damage Reduced': 'Defense', 'Damage Taken': 'Defense' } : { 'Damage Taken': 'Damage Reduced' }),
};
const GEAR_HOME = 'Attack Damage';
/** The character screen's Weapon Damage row (heroStats.ts, HOR-8649), which takes GEAR_HOME's box where it's shown. */
const WEAPON_DAMAGE = 'Weapon Damage';
// The resistances' boxes in D2's own words for them ("Fire Resist +30%"), all four in one font; the hover names each whole.
const RESIST_LABELS: Record<string, string> = {
  'Fire Resistance': 'Fire Resist',
  'Cold Resistance': 'Cold Resist',
  'Lightning Resistance': 'Lightning Resist',
  'Poison Resistance': 'Poison Resist',
};
const HEADER: Record<'name' | 'class' | 'level' | 'experience' | 'next', Rect> = {
  name: [10, 8, 173, 19],
  class: [192, 8, 118, 19],
  level: [10, 31, 45, 37],
  experience: [63, 31, 120, 37],
  next: [192, 31, 118, 37],
};
// D2's skill hovers name a skill's damage by its element: "Fire Damage: 6-12"; a physical one is plain "Damage".
const ELEMENT_DAMAGE: Record<Element, string> = {
  physical: 'Damage',
  fire: 'Fire Damage',
  cold: 'Cold Damage',
  lightning: 'Lightning Damage',
  poison: 'Poison Damage',
  magic: 'Magic Damage',
};
// D2's line for -% to an element's Enemy Resistance (HOR-2423).
const ENEMY_RESISTANCE: Record<Element, string> = {
  physical: 'to Enemy Physical Resistance',
  fire: 'to Enemy Fire Resistance',
  cold: 'to Enemy Cold Resistance',
  lightning: 'to Enemy Lightning Resistance',
  poison: 'to Enemy Poison Resistance',
  magic: 'to Enemy Magic Resistance',
};
// A preview's green and red (HOR-222).
const CHANGE_COLORS: Record<'up' | 'down', TextColor> = { up: 'green', down: 'red' };

// On the inventory panel: the gold readout and the free corner beside it.
const GOLD_BOX: Rect = [106, 392, 92, 18];
const HINT_BOX: Rect = [204, 380, 108, 44];
/**
 * The keys in that corner (HOR-6490): D2's key art (invmph, 28×56) at ¾, 21×42, three across it with KEY_GAP between,
 * centred. The hint gives the corner back while it has a line (style.css #character.hinted).
 */
const KEY_SIZE = { width: 21, height: 42 };
const KEY_GAP = 9;
/**
 * The essences beside them (HOR-8315): D2's 1×1 item art (28×28) at ¾, 21×21, a 2×2 block right of the keys, which pack
 * left with a pixel between them so the seven fit the corner's 108.
 */
const ESSENCE_SIZE = 21;
// The stash (HOR-405) on D2's store panel (buysell.dc6), whose grid of 29px cells is D2R's tab: its name on the dark
// strip along the top, D2R's four tabs on the stone between the strip and the grid as the paper doll's I and II sit on
// the weapon's box, and what the open tab is for in the text box under the grid. The close button is in the store's
// last socket, the three others blank. Its tabs' two rows past D2R's 10 (HOR-6177) draw the panel STASH_MORE taller
// (style.css #stash-panel: two of its own grid's rows again over the grid's foot, its foot under them), its foot level
// with the inventory's beside it and its top as much higher, as the life globe under it leaves no room below.
const STASH_GRID = { x: 16, y: 63, cell: 29 };
export const STASH_MORE = (STASH_ROWS - STASH_ROWS_BEFORE) * STASH_GRID.cell;
// The stash panel's top in the frame: the side panels' (style.css .panel, 60) less STASH_MORE.
const STASH_TOP = 60 - STASH_MORE;
const STASH_TITLE: Rect = [0, 4, 320, 22];
// The personal tab and the Uniques tab (HOR-846) wide enough for their names, and the six shared ones (HOR-7065) the
// rest, each named by its number (character.ts STASH_TAB_LABELS); 2px between them, across the grid's width (16 to
// 306). A name too wide for its tab's font16 takes font8.
const STASH_TAB_GAP = 2;
const STASH_TAB_WIDE: Partial<Record<StashPage, number>> = { personal: 60, gems: 46, uniques: 56 };
export const STASH_TAB_RECTS = (() => {
  const wide = Object.values(STASH_TAB_WIDE).reduce((sum, width) => sum + width, 0);
  const narrow = Math.floor((STASH_COLS * STASH_GRID.cell - wide - (STASH_PAGES.length - 1) * STASH_TAB_GAP) / (STASH_PAGES.length - Object.keys(STASH_TAB_WIDE).length));
  let x = STASH_GRID.x;
  return STASH_PAGES.map((page) => {
    const width = STASH_TAB_WIDE[page] ?? narrow;
    const rect = { x, width };
    x += width + STASH_TAB_GAP;
    return rect;
  });
})();
const STASH_TAB_Y = 33;
const STASH_TAB_HEIGHT = 30;
const STASH_NOTE: Rect = [16, 358 + STASH_MORE, 186, 18];
// The Uniques tab's count (HOR-846), on the stone left of the blank sockets: its search takes the note's box.
const UNIQUES_COUNT: Rect = [16, 390 + STASH_MORE, 94, 22];
const STASH_SOCKETS = [116, 168, 220];
const SOCKET_Y = 385;
const STASH_SOCKET_Y = SOCKET_Y + STASH_MORE;
// The Collect button (HOR-3896): a stone button over the three blank sockets, as the inspected hero's Skill Tree
// button lies over the inventory's, in their stone's grey (style.css). It fills their three holes as one (116 to 252,
// 32 tall), and one socket's frame round it hides theirs (HOR-4800): their gold line and, 2 px outside it, their
// bevel. One long socket, not a button laid over three.
const STASH_COLLECT: Rect = [116, STASH_SOCKET_Y, 96, 32];
const STASH_COLLECT_FRAME: Rect = [113, STASH_SOCKET_Y - 3, 102, 38];
const STASH_COLLECT_FULL: Rect = [116, STASH_SOCKET_Y, 136, 32];
const STASH_COLLECT_FULL_FRAME: Rect = [113, STASH_SOCKET_Y - 3, 142, 38];
/** QoL suite #11: Sort beside Collect in the stash's footer, hidden on the Uniques tab. */
const STASH_SORT: Rect = [216, STASH_SOCKET_Y, 52, 32];
/** QoL suite #11: Sort in the inventory footer, between close and gold. */
const INVENTORY_SORT: Rect = [52, 386, 52, 28];
/** QoL suite #11: Arrange in the Charms window's header strip. */
const CHARMS_ARRANGE: Rect = [236, 4, 80, 22];
// The gear sets' buttons (HOR-8608): three small stones on the stone left of Collect, each in a socket's gold frame as
// Collect's, on every tab but the Uniques tab, whose count lies there.
const GEAR_SET_X = [16, 49, 82];
const GEAR_SET_SIZE = { width: 28, height: 32 };
// buysellbtn.dc6's blank button, as its unused sockets show it, and pressed: the tabs' stone.
const BLANK_BUTTON = 0;
// The sockets D2's panels leave for their close button (HOR-162, HOR-165): a 32×32 hole inside a gold frame, under
// Energy on the stats panel (invchar6.dc6's left half), beside the gold on the inventory (its right half), and in the
// stash's bottom-right corner (TradeStash.dc6). The button's DC6 frame fills the hole exactly.
const STATS_CLOSE: Rect = [128, 389, 32, 32];
// The read-only skill tree's close (HOR-1091, HOR-1153) where D2 1.14 draws its own: in the 32×32 hole inside the gold
// socket every tree page leaves on its bottom row, in the column that page's skills leave free. Game.exe takes the
// column by class and page from a table (x from the right panel's edge: -305, -220, -149), which is 15, 100 and 171 in
// the page's art, the sockets' holes; the hole's top is 385.
const TREE_CLOSE_X: Record<string, [number, number, number]> = {
  amazon: [171, 100, 15],
  sorceress: [15, 15, 171],
  necromancer: [15, 171, 15],
  paladin: [15, 100, 15],
  barbarian: [171, 15, 171],
  druid: [171, 171, 171],
  assassin: [100, 171, 15],
};
const TREE_CLOSE_Y = 385;
// D2's unspent stat points (HOR-389): a "+" (level.dc6, the control panel's New Stats button) right of each attribute's
// value box, past its point, by STAT_ROWS; and "Stat Points Remaining" on the stone under Energy.
const STAT_PLUS = { x: 126, size: 30 };
// The extra pages' arrows (HOR-5891), where PlugY puts its own on D2's page: the free corner left of the close button,
// under the stat points; and the page between the header and them, the panel's width.
const STAT_PAGE_LEFT: Rect = [56, 389, 32, 32];
const STAT_PAGE_RIGHT: Rect = [90, 389, 32, 32];
const STAT_PAGE_AREA: Rect = [0, 70, 320, 316];
/**
 * The Quest Log's text box in its panel art (quest.png, 320 × 432, the Charms window's too): its gold top edge and
 * rounded corners, its flat dark middle and its bottom edge, rows of it. A page is the box drawn to its height, the
 * middle stretched (HOR-5891): D2's own frame for text, the stats panel's width.
 */
const QUEST_BOX = { top: 252, edge: 12, bottom: 384 };
/** The page's text inside the box's gold frame. */
const STAT_PAGE_INSET = 14;
/**
 * Under the box, the Quest Log's stone over the stats panel's last resistance box, which shows past it at the bottom
 * right (where: on the panel; from: quest.png's foot, plain stone left of its sockets, its gold foot line too).
 */
const STAT_PAGE_FOOT = { where: [168, 386, 150, 46] as Rect, from: [10, 386] as [number, number] };
const POINTS_LABEL: Rect = [10, 338, 100, 36];
const POINTS_VALUE: Rect = [112, 343, 40, 26];
const INVENTORY_CLOSE: Rect = [18, 385, 32, 32];
/** A leaderboard run's hero's Skill Tree button (HOR-2716), in the inventory's hint's place under the grid. */
const INSPECT_TREE_BUTTON: Rect = [206, 386, 104, 32];
/** Her mercenary's button (HOR-2716), beside the Skill Tree button, over the gold's box (hers isn't shown). */
const INSPECT_MERC_BUTTON: Rect = [80, 386, 120, 32];
/** A leaderboard run's merc's portrait (HOR-2716) on his panel, over his weapon's slot. */
const NPC_FACE: Rect = [24, 4, 46, 41];
/** Her marks (HOR-2716) on the stats panel's stone under Energy, left of its close. */
const INSPECT_MARKS: Rect = [12, 316, 128, 70];
const STASH_CLOSE: Rect = [272, STASH_SOCKET_Y, 32, 32];
/**
 * The Charms window (HOR-1367, the owner's design): opened, it takes the place of the inventory panel's paper doll, the
 * part above the grid (style.css's #charm-panel, 320 × 252 from its top), so the grid under it stays whole. It's D2's
 * Quest Log panel (questbackground, the Town part's) down to its upper pane: its name on the dark strip along the top,
 * the pane's stone under it, the pane's last 52 rows again to reach the grid. On the stone, centred, the inventory
 * panel's own grid and gold frame (invchar6's 10×4 grid, its frame lines on x = 17 + 29k and y = 254 + 29k) cut to 8×4 (HOR-9458; 5×4 before):
 * its left 8×4 cells with the frame's left and top edges, then the frame's right edge, its bottom edge and the
 * corner. Each piece: where it sits, whose art (`pane` the Quest Log's, or the store panel's before the Town part is
 * read), where it's cut from.
 */
/** The inventory art's cells cut for the window: the frame's left edge (4 px) and CHARMS' columns, 29 px each. */
const CHARM_CUT = 4 + CHARMS.columns * 29;
/** Where the cut sits, centred with the frame's 5 px right edge on the 320 px stone (83 for 5 columns, 40 for 8). */
const CHARM_LEFT = Math.round((320 - CHARM_CUT - 5) / 2);
export const CHARM_PIECES: { at: [x: number, y: number]; art: 'pane' | 'inventory'; from: Rect }[] = [
  { at: [0, 0], art: 'pane', from: [0, 0, 320, 200] },
  { at: [0, 200], art: 'pane', from: [0, 178, 320, 52] },
  { at: [CHARM_LEFT, 78], art: 'inventory', from: [13, 250, CHARM_CUT, 120] },
  { at: [CHARM_LEFT + CHARM_CUT, 78], art: 'inventory', from: [307, 250, 5, 120] },
  { at: [CHARM_LEFT, 198], art: 'inventory', from: [13, 370, CHARM_CUT, 5] },
  { at: [CHARM_LEFT + CHARM_CUT, 198], art: 'inventory', from: [307, 370, 5, 5] },
];
/** The grid, as the inventory's sits in its frame (its layout x 19, y 255 on the frame's 17, 254). */
export const CHARMS_GRID = { x: CHARM_LEFT + 6, y: 83, cell: 29 };
/** Its name on the Quest Log's strip, whose hover box lists what its charms give. */
const CHARMS_TITLE: Rect = [0, 4, 320, 22];
/**
 * The Charms button: D2's Small Charm in a ring's socket (inventory.png's, CHARMS_SOCKET), set in the middle of the
 * cross-shaped ornament halfway down the frame's right side (border-right's, its centre at 760, 280 of the 800 × 600
 * frame). Upright on a phone, where the frame isn't drawn, the same button on the inventory panel's stone under the
 * paper doll's belt (its slot [136, 179, 52, 25], the grid from 255): the corner beside the gold is the keys' there as
 * everywhere (HOR-6490, the owner, 4 Nov: "charms under belt in phone?").
 */
const CHARMS_BUTTON: Rect = [744, 263, 33, 34];
const CHARMS_PHONE_BUTTON: Rect = [146, 212, 33, 34];
const CHARMS_SOCKET = { x: 204, y: 174 };
/**
 * The hero's amulet's and rings' sockets in inventory.png (inventory.txt's neck, rHand and lHand), each frame 5 px left
 * and 6 px up of its slot and 33 × 34 in all, as CHARMS_SOCKET is lHand's: the mercenary's three (HOR-8679) are these
 * same crops, laid round his own slots (mercGear.ts JEWEL_SLOTS), so they read as hers do.
 */
const JEWEL_SOCKETS: Record<'amulet' | 'ring1' | 'ring2', { x: number; y: number }> = {
  amulet: { x: 209, y: 35 },
  ring1: { x: 95, y: 180 },
  ring2: { x: 209, y: 180 },
};
const SOCKET_FRAME = { dx: 5, dy: 6, width: 33, height: 34 };
/**
 * The inventory's I / II tabs (HOR-5670), as inventory.png draws them over each hand's slot (rArm, lArm): set I's lit,
 * set II's dark. Each is a button over its own pixels.
 */
const WEAPON_TABS: { rect: Rect; set: 1 | 2 }[] = [
  { rect: [16, 23, 34, 21], set: 1 },
  { rect: [50, 23, 34, 21], set: 2 },
  { rect: [247, 23, 34, 21], set: 1 },
  { rect: [281, 23, 34, 21], set: 2 },
];

/**
 * The control panel's I / II (HOR-8794): the inventory's two tabs (WEAPON_TABS' first pair) on top of the left skill
 * button (#skill-left, [117, 552, 48, 48]), a little right of its centre to keep off the red globe, lit as the inventory
 * lights them. Only while set II holds something.
 */
const HUD_TABS: Rect = [112, 530, 68, 21];

/** A weapon tab's hover: what it does and the key, or the pad's button while the pad is in use (HOR-5670). */
function swapLine() {
  if (inputMode() === 'pad') return `${tr('Swap weapons')} (${shownButton(padSettings().bindings.swap)})`;
  return withKey('Swap weapons', 'swap', TOUCH, tr);
}
// D2's hireling panel (HOR-1682), NpcInv.dc6 stitched (320×432): its boxes as the art draws them, under his four
// slots. The name and type on the top row; experience, level and next level on the second; four rows of a label and
// a value a side (his Strength, Dexterity, Damage and Defense; his four resistances); the band under them, where
// D2 1.10 shows a hireling's skills, holds his two picks, his life, and the close button in its socket.
const NPC_HEADER: Record<'name' | 'type' | 'experience' | 'level' | 'next', Rect> = {
  name: [6, 199, 151, 18],
  type: [162, 199, 152, 18],
  experience: [7, 222, 121, 29],
  level: [137, 222, 48, 29],
  next: [193, 222, 120, 29],
};
const NPC_ROWS = [265, 289, 313, 337];
const NPC_ROW_HEIGHT = 19;
type NpcSide = { label: [x: number, width: number]; value: [x: number, width: number] };
const NPC_LEFT: NpcSide = { label: [7, 98], value: [107, 50] };
const NPC_RIGHT: NpcSide = { label: [164, 98], value: [264, 50] };
/** The panel's stat labels, which print in one font (mercStats), and the room each has in its box. */
const NPC_LABELS = ['Strength', 'Dexterity', 'Damage', 'Defense', 'Fire Resist', 'Cold Resist', 'Lightning Resist', 'Poison Resist'];
const NPC_LABEL_ROOM = Math.min(NPC_LEFT.label[1], NPC_RIGHT.label[1]) - 4;
/** From this high a blow his Damage box shows it short ("54k-56k", "1.2B-1.4B"): five digits a side outrun its 50 pixels. */
const NPC_DAMAGE_THOUSANDS = 10_000;
const NPC_PICKS: Rect[] = [
  [10, 377, 48, 48],
  [86, 377, 48, 48],
];
// Each pick's level beside its icon, as the skill tree's numbers sit by theirs.
const NPC_PICK_LEVEL = { dx: 50, dy: 14, width: 24, height: 20 };
const NPC_LIFE: Rect = [164, 384, 104, 34];
/** His active auras' strip (HOR-8232): between the stat rows and the bottom band. */
const NPC_AURAS: Rect = [7, 357, 306, 19];
const NPC_CLOSE: Rect = [272, SOCKET_Y, 32, 32];
// His pool's icons over a pick (HOR-1682): a row of them across the panel, two rows for the Iron Wolf's eleven.
const NPC_POOL = { left: 8, bottom: 372, size: 40, step: 44, perRow: 7 };

// D2 1.14 has no close button of its own: its panels close with buysellbtn.dc6's cancel, frame 10 and 11 pressed, the
// one a store closes with (Game.exe loads no other button art for them).
const CLOSE_BUTTON = 10;
/** buysellbtn.dc6's page arrows, left and right, each pressed after (HOR-1333). */
const PAGE_LEFT = 12;
/** buysellbtn.dc6's check (HOR-6256), pressed after: Charsi's anvil's left square, as D2's. */
const CHECK_BUTTON = 16;
const PAGE_RIGHT = 14;
// D2's button labels: Exocet in dark grey (frontend/surface.ts Button).
const BUTTON_LABEL: Rgb = [100, 100, 100];

// D2's mini panel (HOR-198). Its arrow button fills the control panel's middle socket, between the stamina bar and the
// belt; the panel it opens sits centred on the screen above the control panel, on its middle piece's top edge, with
// its eight 20px buttons 21px apart inside the frame.
const MINI_TOGGLE: Rect = [391, 562, 15, 24];
const MINI_PANEL = { x: 312, y: 520, width: 176, height: 26, left: 4, top: 4, step: 21, size: 20 };

/** What the mini panel's buttons with a use here do, by their place on its row; the others are greyed out. */
export interface MiniPanelActions {
  character: () => void;
  skills: () => void;
  /** D2's Party button opens the mercenary's panel, as O does (HOR-1682). */
  party: () => void;
  /** D2's automap over the game (automap.ts, HOR-336). */
  automap: () => void;
  /** D2's Quest Log: Cain's quests (questLogPanel.ts, HOR-1637). */
  quests: () => void;
  menu: () => void;
}

// Those buttons, by their place on the row: the action and the key that does the same (Options' KEYBOARD's, HOR-5672,
// or Esc), which the hover box names as D2's does. D2's Inventory opens the inventory beside the character's stats
// here, as I does.
const MINI_BUTTONS: Partial<Record<number, { action: keyof MiniPanelActions; key: KeyAction | 'Esc' }>> = {
  0: { action: 'character', key: 'character' },
  1: { action: 'character', key: 'inventory' },
  2: { action: 'skills', key: 'skills' },
  3: { action: 'party', key: 'mercenary' },
  4: { action: 'automap', key: 'automap' },
  6: { action: 'quests', key: 'quests' },
  7: { action: 'menu', key: 'Esc' },
};

// A class's skill tree: icon slots by skilldesc.txt row and column, 6 rows of 3, and its tabs, SkillPage 3 on top. The
// slots' corners in the 320 × 432 panel are D2's (SpellSel.cpp SPELLSEL_GetSkillTreeColumnOffset and RowOffset, on
// 800 × 600): the art's sockets round them, its rows 68 apart but the last two, 69.
const TREE = { left: 15, stepX: 69, tops: [14, 82, 150, 218, 287, 355], rows: 6, columns: 3 };
const treeX = (column: number) => TREE.left + (column - 1) * TREE.stepX;
const treeY = (row: number) => TREE.tops[row - 1];
const TABS: { page: SkillPage; top: number }[] = [
  { page: 3, top: 108 },
  { page: 2, top: 214 },
  { page: 1, top: 322 },
];

interface TreeSlot {
  page: SkillPage;
  row: number;
  column: number;
}

const HOVER_WIDTH = 260;
/** How long a tap's box over the blue globe stays up (HOR-540). */
const MANA_TAP_MS = 5000;
/** How long after a finger's tap on a hover target the browser's late click of it is still swallowed (hover). */
const TAP_CLICK_MS = 1000;
/** The widest a centre-screen notice runs before it wraps (notices.ts). */
const NOTICE_WIDTH = 560;
/** The corner's bookkeeping lines wrap at this upright on a phone (HOR-7131), where the centre's width runs off the screen. */
const ASIDE_PORTRAIT_WIDTH = 250;
// The run's rows at the top right (HOR-1025), in D2's small font: right of the centre column the notices keep to, at
// most this wide in D2's frame. A monster's enchantments under its bar wrap within the space left of them
// (bossModsWidth).
const INFO_FONT: FontName = 'font8';
const INFO_WIDTH = 150;
/** The least room between a monster's enchantments and the run's rows, in the frame's pixels (HOR-5083). */
const INFO_GAP = 12;
/** The narrowest the enchantments wrap to: the monster bar's own column (style.css .d2ui #boss). */
const BOSS_MODS_MIN = 200;
const SHRINKING_FONTS: FontName[] = ['font16', 'font8', 'font6'];
/** The monster bar past either end of the name (HOR-1055), and the name's width where D2's font is missing. */
const BOSS_BAR_PAD = 12;
const BOSS_BAR_MIN = 176;

// The portrait layout (HOR-91). The control panel splits at D2's own seams: the life globe with the left skill button
// (art x 0-165) and the right skill button with the mana globe (635-800) in the bottom corners, the New Skill
// socket of the middle piece between them, and its XP and stamina bars (245-388, from y 552) above that socket. The
// corners fill a 360px-wide phone at 1×; wider phones scale them up to PORTRAIT_MAX_SCALE.
const PORTRAIT_MIN_WIDTH = 360;
const PORTRAIT_MAX_SCALE = 1.5;
const CORNER_WIDTH = 165;
const BOWL_WIDTH = 117;
const LEVEL_SOCKET_X = 578;
const BARS = { left: 245, right: 388, top: 552 };
// D2 1.14's stamina bar (HOR-421): 102px wide, drawn red with fewer than 25 of them filled (style.css #d2-stamina).
const STAMINA_BAR = { width: 102, low: 25 };
// D2's four belt slots on the control panel's middle piece (HOR-142): 30px boxes 31px apart, inside a gold frame. The
// stone plaque around them is what portrait shows of the art, over the bars.
const BELT_SLOTS = { left: 422, top: 561, step: 31, size: 30 };
const BELT_PLAQUE = { left: 418, right: 549, top: 556, bottom: 597 };
// The plaque's gap over the bars in portrait.
const BELT_GAP = 2;
// The side panels, one at a time and as large as the phone allows up to this (320×432 at 1.2× is 384 wide).
const PORTRAIT_PANEL_SCALE = 1.2;
// The tab row over a panel, and the hint line under the inventory.
const PORTRAIT_TABS_HEIGHT = 60;
const PORTRAIT_HINT_HEIGHT = 48;
// Portrait: the globes' readouts over the belt, font16 a few pixels up (style.css .globe-label).
const PORTRAIT_READOUT_HEIGHT = 24;
// The hero's class over Charsi's trade window: font30 and the gap under it.
const PORTRAIT_TITLE_HEIGHT = 34;
// The stash tab shows the inventory panel from here down, its grid and gold (style.css cuts it the same).
const STASH_INVENTORY_TOP = 245;
// Room kept between a hover box and the screen's edges, and between it and what it describes.
const HOVER_EDGE = 8;
const HOVER_GAP = 8;

// A phone held sideways (HOR-2269). The side panels (the character screen, Charsi's, the stash, the waypoint, the Quest
// Log) show D2's frame from SIDEWAYS_PANEL_TOP (the trade tabs' stone) down to SIDEWAYS_PANEL_BOTTOM (the panels'
// foot), as tall as the screen: D2's frame round them runs off its edges, and the control panel steps aside.
export const SIDEWAYS_PANEL_TOP = 28;
const SIDEWAYS_PANEL_BOTTOM = 494;
// With the stash open (HOR-6177), from its taller panel's top, Charsi's trade tabs on its strip (style.css).
export const SIDEWAYS_STASH_TOP = STASH_TOP;
/** Portrait's CSS custom properties (setPortraitScale), cleared when the screen is landscape. */
const PORTRAIT_VARS = [
  '--pt-s',
  '--pt-ctrl-h',
  '--pt-right-x',
  '--pt-mid-x',
  '--pt-mid-clip',
  '--pt-bars-s',
  '--pt-bars-x',
  '--pt-bars-y',
  '--pt-belt-s',
  '--pt-belt-x',
  '--pt-belt-y',
  '--pt-over-belt',
  '--pt-panel',
  '--pt-panel-titled',
  '--pt-panel-stash',
] as const;

/**
 * A sideways phone's scales, CSS pixels per D2 pixel: the control panel keeps the frame's own `scale` (bounded by the
 * width between notches) so it stays compact and leaves the bottom-left clear for the movement thumb, while its tapped
 * buttons keep 44 px targets (style.css html.sideways-phone); the side panels' as tall as the screen (see
 * SIDEWAYS_PANEL_TOP), and `stash` the same with the stash open, from its taller panel's top (SIDEWAYS_STASH_TOP).
 */
export function sidewaysScales(width: number, height: number, safe: { top: number; right: number; bottom: number; left: number }, scale: number) {
  const across = width - safe.left - safe.right;
  const ctrl = across > 0 ? Math.min(scale, across / VIEW_WIDTH) : scale;
  // Clear of the home bar too (HOR-2445): Charsi's sockets and the panels' foot ran into an iPhone's 21 px strip.
  const tall = (top: number) => Math.max(scale, Math.min(across / VIEW_WIDTH, (height - safe.top - safe.bottom) / (SIDEWAYS_PANEL_BOTTOM - top)));
  return { ctrl, panel: tall(SIDEWAYS_PANEL_TOP), stash: tall(SIDEWAYS_STASH_TOP) };
}

/**
 * How far a desktop window taller than D2's 4:3 reaches above its 800 × 600 frame, in the frame's pixels (HOR-2520): the
 * frame keeps to the bottom at the window's width, and what D2 keeps along the screen's top goes up by this (style.css
 * --ui-tall). None in a wider window, or held upright on a phone, whose layout is its own.
 */
export function uiTall(width: number, height: number, portrait: boolean) {
  if (portrait) return 0;
  const scale = Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT);
  return Math.max(0, height / scale - VIEW_HEIGHT);
}

type LevelUpTab = 'choose' | 'tree';

/** A build's row of slots past this many wraps on the in-run strip (HOR-375: a continued run's 10). */
const WIDE_ROW = 8;
/**
 * Beside the skill tree on a wide screen, the popup's rows past this many wrap in two halves (HOR-4727): from the left
 * skill button a continued run's 7 or 8 in one row reached under the tree's bottom row, over its first two skills and
 * the modifier box a low skill opens, and the control panel they stand in is over the tree.
 */
const TREE_SIDE_ROW = 6;

/** A row of a build's `slots` slots, marked to wrap where it's too long (style.css `.wide`, `.long`, `--half`). */
function rowNode(className: string, slots: number) {
  const node = div([className, slots > WIDE_ROW ? 'wide' : '', slots > TREE_SIDE_ROW ? 'long' : ''].filter(Boolean).join(' '));
  node.style.setProperty('--half', String(Math.ceil(slots / 2)));
  return node;
}

/**
 * The top-left corner in D2's frame (HOR-4672): the mercenary's portrait and the summons' after it, 46×45 at 52 a step
 * (style.css #merc, #pets), and the build strip's half-size slots, 24 wide with a pixel between.
 */
const CORNER = { edge: 6, step: 52, face: 46, slot: 24, gap: 1 };
/** What stays left of the run's clock: at its widest, a Terror tier's "9:59 / 10:00", it starts at 308. */
const CLOCK_CLEAR = 300;

/**
 * Where the corner's pieces go (HOR-4672). The build strip stands beside the portraits while it ends clear of the clock,
 * else under them at the edge: a Hell build's five columns past a mercenary and three summons ran under the clock, and
 * Nightmare's one row of eight past him and one. The summons' portraits wrap at `petCols` a row, so they never reach it
 * either (a Druid's five after his ended at 312). `slots` is the build's skill or passive slots, the more of the two.
 */
export function cornerLayout(merc: boolean, pets: number, slots: number) {
  const first = CORNER.edge + Number(merc) * CORNER.step;
  const petCols = Math.floor((CLOCK_CLEAR - first + CORNER.step - CORNER.face) / CORNER.step);
  const cols = slots > WIDE_ROW ? 5 : slots;
  const strip = cols * CORNER.slot + (cols - 1) * CORNER.gap;
  const under = first + Math.min(pets, petCols) * CORNER.step + strip > CLOCK_CLEAR;
  const rows = Math.max(Number(merc), Math.ceil(pets / petCols));
  return { petCols, under, top: CORNER.edge + rows * CORNER.step };
}
/** A Book's line over the build's rows (treeLine) wraps past this width, the rows' own on a phone. */
const TREE_ASK_WIDTH = 280;

/**
 * Whether a hover box's anchor is still on the page and drawn: false once it's re-rendered away or hidden (display
 * none, itself or a parent). Not its offsetParent, which a position: fixed node never has: the mercenary's portrait on
 * a phone held upright lost its tapped box every frame, so its second tap never opened his panel (HOR-2113).
 */
export function laidOut(node: { getClientRects(): { length: number } }) {
  return node.getClientRects().length > 0;
}

/**
 * How wide a monster's enchantments under its bar may run, centred in D2's frame, for the run's rows ending at
 * `rowsRight` (their right edge in the frame's pixels): clear of the rows at their widest (INFO_WIDTH) by INFO_GAP. The
 * rows end 8 px in on a desktop, and further in on a touch screen held sideways, left of its buttons' column (style.css).
 * A fixed width, which counted the rows' 8 px margin as a gap, ran a long line of enchantments into a Terror tier's rows
 * on an iPad at 1210×698, and over them on a 4:3 one (HOR-5083).
 */
export function bossModsWidth(rowsRight: number): number {
  return Math.max(BOSS_MODS_MIN, 2 * (rowsRight - INFO_WIDTH - INFO_GAP - VIEW_WIDTH / 2));
}

/**
 * Held upright, weapon swap's I / II toggle's column at the right edge (HOR-6019, style.css `#touch-swap`): its 68 px,
 * 8 from the edge and 8 clear of what's beside it. It stands under the run's rows, where an elite's bar starts, so the
 * bar and its lines, centred, leave this much on both sides while it shows.
 */
export const SWAP_COLUMN = 84;

/**
 * How wide a monster's enchantments may run held upright, on a screen `width` wide: the screen's less 12 a side, or
 * less the toggle's column a side while it shows (`swap`), as the bar's own column narrows then (style.css `#boss`).
 */
export function portraitModsWidth(width: number, swap: boolean): number {
  return width - 2 * (swap ? SWAP_COLUMN : 12);
}

/**
 * The share of the blue globe drawn filled (HOR-5238, HOR-4271): what the pool holds of its maximum, full when nothing
 * drains it. Every frame sets it: the fill once stayed at whatever the last pool left, so a Sorceress's emptied Energy
 * Shield left the globe empty under "Mana: 308 / 308" through the next run, any hero's, whose world has no pool.
 */
export function manaShare(mana: number | undefined, maxMana: number): number {
  if (mana === undefined || !(maxMana > 0)) return 1;
  const share = Math.max(0, mana) / maxMana;
  return Number.isFinite(share) ? Math.min(1, share) : 1;
}

/**
 * The blue globe's numbers, as the life globe's (life.ts lifeText) and the character screen's Mana box: whole with the
 * region's marks to four digits, short past them (HOR-9219: "Mana: 20359 / 20359" beside "Life: 18.46k / 18.46k").
 * What the pool holds, or full when nothing drains it.
 */
export function manaText(mana: number | undefined, maxMana: number): string {
  return `${fitNumber(mana !== undefined ? Math.floor(mana) : maxMana, 4)} / ${fitNumber(maxMana, 4)}`;
}

/**
 * What a skill her gear casts shows on the skill strip and in its box (HOR-5811): a charge's level is its item's D2
 * level, as the item's own box says ("Level 5 Oak Sage"), and what it does at that level; a "+N to <skill>" line's (an
 * oskill's, her own class's), the line's N, her +all skills on top (`bonus`). The strip read this game's share of the
 * charge's level: Nature's Peace's level 5 Oak Sage as Level 2, Wisp Projector's level 2 as Level 1.
 */
export function gearCastShown(cast: GearCastView): { level: number; bonus: number; about: string } {
  const def = SKILLS[cast.id];
  // A "+N to <skill>" line's casts as the skill learned at its levels (HOR-5884): the skill's own words, or what a line's
  // cast leaves out of them (lineDescribe); a proc's or a charge's at the item's D2 level (gearDescribe).
  // A line's counts and lengths at its N when it deals damage, her +all skills raising what it deals alone, as it casts
  // (gearSkills.ts castAt; HOR-8756: a Druid's Guided Arrow boon at 2, +129 from gear, said 44 arrows and fired one).
  const raised = cast.level + cast.bonus;
  const counted = cast.line && def.damage ? Math.min(cast.level, def.maxLevel) : raised;
  const own = cast.lent && def.lentDescribe ? def.lentDescribe(raised) : def.describe(raised, counted);
  const about = cast.line ? (def.lineDescribe?.(cast.level + cast.bonus) ?? own) : def.gearDescribe ? def.gearDescribe(cast.d2, cast.level + cast.bonus) : own;
  return { level: cast.d2 - cast.bonus, bonus: cast.bonus, about };
}

/**
 * A Siege boon's box (HOR-8824): another class's skill as the skill strip's box says it once she holds it (gearLines:
 * its name, its level and her +all skills, what it does at them), or a passive at its levels, as the tree's.
 */
export function lentLines(lent: NonNullable<ChoiceView['lent']>): HoverLine[] {
  if (kindOf(lent.id) === 'passive') {
    const def = PASSIVES[lent.id as PassiveId];
    return [
      { text: def.name, color: 'yellow' },
      { text: `Level ${lent.level}`, color: 'white' },
      { text: def.at?.(lent.level) ?? def.describe, color: 'white' },
    ];
  }
  const id = lent.id as SkillId;
  const def = SKILLS[id];
  const shown = gearCastShown({ id, level: lent.level, bonus: lent.bonus, cooldown: 0, rested: false, lent: true, d2: lent.level + lent.bonus, line: true });
  return [
    { text: def.name, color: def.evolved ? 'gold' : 'blue' },
    { text: `Level ${shown.level}${shown.bonus ? ` (+${shown.bonus} from gear)` : ''}`, color: 'white' },
    { text: shown.about, color: 'white' },
    ...caveatLines(def),
  ];
}

/**
 * A held boon's box in the boons' panel (HOR-8726): its name in the best colour it was picked in, its D2 line at the
 * total, and a skill's or passive's level held and what it does there, as a card's box says it (HOR-8937: a player,
 * "not all of us have skills memorized"; lentLines past its name), then "Lasts this run".
 */
export function heldBoonLines(boon: HeldBoon): HoverLine[] {
  return [
    { text: boon.title, color: RARITY_COLORS[boon.rarity] },
    { text: boon.line, color: 'blue' },
    ...(boon.lent ? lentLines(boon.lent).slice(1) : []),
    { text: 'Lasts this run', color: 'grey' },
  ];
}

/**
 * The tree a Book of Skill opens the skill window on (HOR-2731): the one last looked at (`shown`), unless another Book
 * has it (`taken`), as it often had, and its tab's clicks were refused; then the first it can take.
 */
export function bookTreePage(taken: readonly number[], shown: number): number {
  const free = [1, 2, 3].find((page) => !taken.includes(page));
  return taken.includes(shown) && free ? free : shown;
}

/**
 * The wave row as the run's column shows it (runRows): whole where it `fits`, else broken at its last " · " into two
 * rows, each in the column's own font, never a lone word wrapped in font6 (HOR-8682).
 */
export function waveRows(wave: string, fits: (text: string) => boolean): string {
  const cut = wave.lastIndexOf(' · ');
  if (!wave || fits(wave) || cut < 0) return wave;
  return `${wave.slice(0, cut)}\n${wave.slice(cut + 3)}`;
}

/** The D2 hover box's colour for each line's class (printTooltip), as the page's style.css colours the class. */
export const TOOLTIP_COLORS: Record<string, TextColor> = {
  unique: 'gold',
  // A runeword's name and its runes (HOR-180), gold as D2's.
  runeword: 'gold',
  // A set item's name, and its green bonuses and worn pieces (HOR-174).
  set: 'green',
  rare: 'yellow',
  magic: 'blue',
  normal: 'white',
  // A crafted item's name and base (HOR-8320), D2's crafted orange: without it they fell back to white (HOR-8682).
  crafted: 'orange',
  mod: 'blue',
  // A line Charsi's tempers raised (HOR-6256, character.ts), D2's crafted orange.
  tempered: 'orange',
  implicit: 'white',
  price: 'white',
  // A unique's D2 property that does nothing in this game.
  inert: 'grey',
  // "Not in your collection" (uniquesTab.ts collectionTone, HOR-5904): D2's purple, not a set item's green nor a
  // tempered line's orange.
  collect: 'purple',
  // What wearing a carried item would change (HOR-222): up in green, down in red.
  better: 'green',
  worse: 'red',
  // The worn gear's boxes beside a compared item's (HOR-1605) say so at their top, in grey as D2R's do; a finger's
  // "Tap to compare" too.
  equipped: 'grey',
  hint: 'grey',
};

export class D2Hud {
  private ui: UiArt;
  /** The panel images shown only once something happens, kept loaded (warmImages, HOR-7960). */
  warm: HTMLImageElement[] = [];
  private hud = el('hud');
  private clock = el('clock');
  private clockPace = el('clock-pace');
  private paceFill = this.clockPace.querySelector<HTMLElement>('.pace-fill');
  private paceShown = '';
  private runInfo = el('run-info');
  private area = el('area');
  private act = el('act');
  private hcTag = el('hc-tag');
  private trainingBar = el('training-bar');
  private trainingKey = '';
  private kills = el('kills');
  private affixes = el('tier-affixes');
  private wave = el('tier-wave');
  private revives = el('revives');
  private gold = el('gold');
  private bossName = el('boss-name');
  private bossBar = el('boss-bar');
  private bossMods = el('boss-mods');
  /** Weapon swap's touch buttons (hud.ts), outside the HUD: held upright the toggle stands under the run's rows. */
  private touchButtons = el('touch');
  private touchSwap = el('touch-swap');
  /** The damage a second under the run's rows (HOR-2583, damageRows). */
  private dps = el('dps');
  private levelUpOverlay = el('level-up');
  private levelUpSlots = el('level-up-slots');
  private levelUpWhy = el('level-up-why');
  private statsPanel = el('char-stats');
  /**
   * Each panel's text canvases from its last draw (HOR-7961, textRecycle.ts): the stats panel's, the stash's tabs' and a
   * store's, drawn afresh as the character screen or a window opens. The lines a draw prints again are kept.
   */
  private texts = new WeakMap<HTMLElement, TextRecycler<HTMLElement>>();
  /** The draw under way (recycleTexts), whose canvases `canvas` takes from its last. */
  private textDraw: TextRecycler<HTMLElement> | null = null;
  /** The stats panel's close button, put back after each redraw of its boxes. */
  private statsClose: HTMLButtonElement;
  /** The stats panel's page (HOR-5891): 0, D2's own, else statPages.ts's page before it. */
  private statsPage = 0;
  /** The extra page open, by title and part, kept across a redraw that splits or joins a page (statPages.ts keepPage). */
  private statsPageShown: PageShown | null = null;
  /** The Charms window's buttons (HOR-1367), the frame's and an upright phone's, and whether the window is open. */
  private charmsButtons: HTMLButtonElement[] = [];
  private charmsShown = false;
  /** What the Charms window's charms give, its name's hover box (charmsPanel). */
  private charmsSummary: HoverLine[] = [];
  /** What the Charms window's button does (hud.ts): open it or shut it. */
  onCharms: ((open: boolean) => void) | null = null;
  /** Weapon swap (HOR-5670): a click on the inventory's I or II tab of the set not worn puts it on. */
  onWeaponSwap: (() => void) | null = null;
  /** The inventory's I / II tabs (HOR-5670), over each hand's slot, and the set they show lit. */
  private weaponTabNodes: { node: HTMLButtonElement; set: 1 | 2 }[] = [];
  /** The control panel's I / II pressed (HOR-9423): W's swap, as W itself (Game.ts pressSwap). */
  onHudSwap: (() => void) | null = null;
  /**
   * The control panel's I / II (HOR-8794, HUD_TABS): the set worn, shown with a mouse while set II holds something,
   * its hover naming the set and W. A click swaps as W does (HOR-9423, onHudSwap).
   */
  private hudTabs = div('hidden', 'hud-tabs');
  private hudSet: 1 | 2 = 1;
  private paperdoll = el('paperdoll');
  private tooltip = el('tooltip');

  private lifeFill = div('fill');
  private manaFill = div('fill');
  private lifeLabel = div('globe-label', 'life-label');
  /** The debuff row by the life globe (HOR-1722): an icon each, the seconds under it. */
  private debuffRow = div('', 'debuffs');
  /** Each debuff's icon, by its id, and what its hover says now. */
  private debuffNodes = new Map<DebuffId, StateIcon<DebuffView>>();
  /** The buff row over it (HOR-9010, HOR-8235): the good effects on her, as heroBuffs.ts lists them. */
  private buffRow = div('', 'buffs');
  /** Each buff's icon, by its id, and what its hover says now. */
  private buffNodes = new Map<string, BuffIcon>();
  /** The most seconds each timed buff has had since it came on: its drain bar's full length (heroBuffs.ts drainShare). */
  private buffFull = new Map<string, number>();
  /** The buffs past the row's cap, which its "+N" icon's hover lists. */
  private buffMore: BuffView[] = [];
  private manaLabel = div('globe-label', 'mana-label');
  private xpFill = div('fill');
  /**
   * The Siege's run level (HOR-8155): a thin bar on the stone under the experience bar, its kills toward the next boon
   * cards, in a Siege run alone (HudState.runLevel).
   */
  private boons = div('bar', 'd2-boons');
  private boonsFill = div('fill');
  /** The act's countdown, and since HOR-409 the portal's, on D2's stamina bar. */
  private stamina = div('bar', 'd2-stamina');
  private staminaFill = div('fill');
  private nextBoss = '';
  private portalTo: string | undefined;
  private leftSkill = div('skill-button', 'skill-left');
  private rightSkill = div('skill-button', 'skill-right');
  private levelButton = div('hidden', 'level-button');
  /** D2's New Stats button in the control panel's left socket while stat points are unspent (HOR-389). */
  private statsButton = div('hidden', 'stats-button');
  /** The character screen opens on its stats (portrait's tab) while there are points to spend. */
  private pointsWaiting = false;
  private popup = div('hidden', 'skill-popup');
  private strip = div('strip');
  private hoverBox = div('hidden', 'hoverbox');
  private hoverAnchor: HTMLElement | null = null;
  /** What builds the box's lines when a hover target (hover) put it up: rebuilt while it's up (refreshHover). */
  private hoverSource: (() => HoverLine[]) | null = null;
  /** The lines the box last drew, so a rebuild redraws only on a change. */
  private hoverKey = '';
  /** Each hover target's lines, read when it's hovered or tapped. */
  private hoverLines = new WeakMap<HTMLElement, { lines: () => HoverLine[]; tapAgain?: string; tapFirst?: boolean }>();
  /** The target a tap showed the box of: the next tap on it acts. */
  private armed: HTMLElement | null = null;
  /** Whether the press under way is a finger's. */
  private touchPress = false;
  /** When a finger's tap on a hover target was last taken, its own click from the browser not come yet (hover). */
  private tapTaken = 0;
  /** While a finger's second tap passes its click on to the target (hover). */
  private tapping = false;
  /** Closes a tapped box that has `tapMs` (hover). */
  private tapTimer: ReturnType<typeof setTimeout> | undefined;
  private tree = div('tree');
  private treePoints = div('tree-points');
  /** The Siege's boon screen's list of the boons held, in the tree's place (HOR-8726, renderHeldBoons). */
  private heldPanel = div('boons-held');
  /**
   * D2's skill tree panel on T between level-ups (HOR-1091): the class's three tabs read-only, each skill at the
   * build's level and +skills, with the level-up tree's hover boxes. The popup's rows, the build's slots, stay up
   * beside it (on a wide screen moved to the left, style.css) for the shared passives that are off the tree.
   */
  private treePanel = div('hidden', 'skill-tree');
  private treeView = div('tree');
  /** The read-only tree's close, in the open page's socket (HOR-1153). */
  private treeClose!: HTMLButtonElement;
  private treeViewPoints = div('tree-points');
  /**
   * A leaderboard run's hero's skill tree (HOR-2716): her class's tree, read only, in her inventory's place behind its
   * Skill Tree button (or portrait's tab), its close in the page's socket going back to the inventory.
   */
  private inspectTree = div('panel', 'lb-tree');
  private inspectTreePoints = div('tree-points');
  private inspectTreeClose: HTMLButtonElement | null = null;
  private inspectTreeButton: HTMLButtonElement | null = null;
  /** Her mercenary's panel, when the inspected run carries him (HOR-2716). */
  private inspectMerc: (() => void) | null = null;
  private inspected: TreeBuild | null = null;
  private panel = div('frame', 'ctrlpnl');
  private overlays = [...document.querySelectorAll<HTMLElement>('.overlay')];
  private inventoryGold = div('box');
  /** The "+N" over it as a deposit arrives (goldArrives), while it plays. */
  private goldRise: HTMLElement | null = null;
  /** The keys in the inventory's corner (HOR-6490, inventoryKeys), and the organs' art for its box's line. */
  private inventoryKeysNode = div('inv-keys hidden');
  private keyArt = new Map<string, ItemIcon>();
  /** The mercenary's panel (HOR-1682): his boxes, picks and close, redrawn with each view; his slots are in #merc-doll. */
  private mercPanel = el('merc-panel');
  private mercClose: HTMLButtonElement;
  /** His slots on the panel, relative to its top-left (hirelings.json `slots`, the jewels' JEWEL_SLOTS), once read. */
  private mercSlots: Partial<Record<MercSlot, Rect>> = {};
  /** The pick whose pool is open over it, or null. */
  private poolOpen: number | null = null;
  private tradeHeading = div('', 'trade-title');
  private beltSlots = Array.from({ length: BELT_COLUMNS }, () => div('belt-slot'));
  /** D2's mini panel and the arrow button that opens and closes it (HOR-198), with the extracted art only. */
  private miniToggle = document.createElement('button');
  private miniPanel = div('hidden', 'mini-panel');
  private miniActions: MiniPanelActions | null = null;
  /** The mini panel's Quest Log button, which flashes after a quest completes (HOR-1637). */
  private questButton: HTMLElement | null = null;
  private questsFlashing = false;
  /** The mini panel's Party button, lit while there's a mercenary (HOR-1682). */
  private partyButton: HTMLElement | null = null;
  /** What the belt slots last drew, so they redraw only on a change. */
  private beltKey = '';
  /** The potions' inventory art (itemArt.ts), and what a click or tap on a slot does. */
  private beltIcons: Partial<Record<FloorPickup, ItemIcon>> = {};
  private drinkFrom: ((column: number) => void) | null = null;
  /** What a right-click or a long press on a held skill's slot does (HOR-373). */
  private restSkill: ((id: SkillId, gear: boolean) => void) | null = null;
  /**
   * A long press has just rested a skill: the click its lift makes goes nowhere. Kept here, not on the slot, as the
   * rest redraws the slots under the finger.
   */
  private restHeld = false;

  /** Charsi's store panel, when the extracted art has it (d2screens.ts), and her gamble on another (HOR-173). */
  readonly store: D2Store | null;
  readonly gamble: D2Store | null;
  /** Akara's potions (HOR-3298), on the store's panel in her own window. */
  readonly akara: D2Store | null;
  /** Told whenever the character screen's open panel changes (hud.ts's hint follows the stash). */
  onCharacterTab: ((tab: CharacterTab) => void) | null = null;
  /** What the panels' close buttons do: whatever Esc does on the screen that's open (hud.ts). */
  onPanelClose: (() => void) | null = null;

  private last: HudState | null = null;
  /** The level-up on screen, so the tree can follow the build. */
  private offer: { views: ChoiceView[]; choose: (index: number) => void; status?: OfferStatus; held?: HeldBoons } | null = null;
  /** The level-up cards' list, for fitChoices. */
  private choiceList: HTMLElement | null = null;
  /** The class whose skill tree is up, and where each of its skills and passives sits on it. */
  private treeKit: Kit | null = null;
  private treeSlots = new Map<GameId, TreeSlot>();
  private loadoutKey = '';
  private popupOpen = false;
  /** A Book of Skill being read (chooseTree): the trees other Books have, what takes the tree picked, and what says one is taken. */
  private treeChoice: { taken: number[]; pick: (page: number) => void; refuse: () => void } | null = null;
  /**
   * The Book's line over the build's rows while its tree is chosen (treeLine, HOR-2578): what to do, or in red why a tab
   * wasn't taken. The HUD's notices are under the tree's frame, so a banner never showed there.
   */
  private treeAsk: { text: string; refused: boolean } | null = null;
  /** Skill modifiers (HOR-2581): bound by Game; null where the window can't set them (the level-up's tree). */
  private mods: ModHandlers | null = null;
  /** The skill whose modifier options are open in the skill window, if any. */
  private modsOpen: GameId | null = null;
  /**
   * A phone held sideways shows a skill's options here, at 1× over the middle of the screen (HOR-2581): inside the tree
   * they took its 0.6×, as the hover boxes did before HOR-2444, and printed at 5 px.
   */
  private modsLayer = div('hidden', 'mod-layer');
  /** The held skill the pad has picked (pickSlot). */
  private picked: SkillId | null = null;
  /** The mercenary's portrait (HOR-1681). */
  private mercPortrait: MercPortrait;
  /** His revive countdown over his face (QoL suite #4). */
  private mercCountdown: HTMLElement | null = null;
  /** The summons' portraits after his (HOR-3187). */
  private petPortraits: PetPortraits;
  /** The corner's layout as last placed (placeCorner), so it's set only as it changes. */
  private corner = '';

  constructor(ui: UiArt) {
    this.ui = ui;
    this.statsClose = this.closeButton(STATS_CLOSE);
    this.mercClose = this.closeButton(NPC_CLOSE);
    document.body.classList.add('d2ui');
    this.setImages();
    this.setCursor();
    addEventListener('resize', () => {
      this.setScale();
      if (!this.levelUpOverlay.classList.contains('hidden')) this.fitChoices();
    });
    this.setScale();

    this.buildControlPanel();
    this.buildBelt();
    this.buildMiniPanel();
    el('build').append(this.strip);
    // His portrait in D2's top-left corner (HOR-1681), the strip sliding right beside it.
    this.mercPortrait = new MercPortrait(this, el('hud'));
    this.mercCountdown = this.mercPortrait.node.querySelector<HTMLElement>('.merc-countdown');
    // A click on it opens his panel, as O and the Party button do (HOR-1682).
    this.mercPortrait.node.addEventListener('click', () => this.miniActions?.party());
    // The summons' after it, in a row, as D2's Hireables.cpp draws them (HOR-3187).
    this.petPortraits = new PetPortraits(this, el('hud'));
    document.body.append(this.hoverBox, this.modsLayer);
    // A skill's options close at a click or tap anywhere but on them or a skill of the tree (HOR-2581): a finger has no
    // pointer to move off, and on a phone they can cover the skill that opened them.
    document.addEventListener(
      'click',
      (e) => {
        const on = e.target instanceof Element ? e.target : null;
        if (!this.modsOpen || on?.closest('.mod-chooser') || on?.closest('.tree-slot')) return;
        this.modsOpen = null;
        this.renderTreeView(Number(this.treeView.dataset.page) || 1);
      },
      true,
    );
    this.buildLevelUp();
    this.buildTreePanel();
    this.buildCharacter();
    this.store = hasStoreArt(ui) ? new D2Store(this, ui) : null;
    this.gamble = hasStoreArt(ui) ? new D2Store(this, ui, 'gamble') : null;
    this.akara = hasStoreArt(ui) ? new D2Store(this, ui, 'akara') : null;
    // Item hover boxes come from character.ts, and the worn gear's beside one (HOR-1605); redraw their lines in D2's
    // font whenever they change.
    for (const box of [this.tooltip, ...document.querySelectorAll<HTMLElement>('.worn-box')]) {
      new MutationObserver(() => this.printTooltip(box)).observe(box, { childList: true });
    }
    // mouseleave alone misses the pointer leaving the window, a walk press the canvas has captured, and anchors that
    // move or vanish under a still pointer: like D2, the box goes as soon as the pointer is anywhere else.
    const follow = (e: PointerEvent) => {
      if (e.type === 'pointerdown') {
        this.touchPress = e.pointerType === 'touch';
        this.tapTaken = 0;
      }
      // A finger's tap on a ware box's "Tap to compare" (HOR-1605) keeps it up.
      if (onCompareBox(e.target)) return;
      const box = this.hoverAnchor?.getBoundingClientRect();
      if (box && (e.clientX < box.left || e.clientX >= box.right || e.clientY < box.top || e.clientY >= box.bottom)) this.hideHover();
    };
    addEventListener('pointermove', follow, true);
    addEventListener('pointerdown', follow, true);
    // The browser's own click of a tap a hover target took (hover), wherever it lands: the tap may have opened
    // something under the finger, a skill's options over the tree, that the click would press.
    addEventListener(
      'click',
      (e) => {
        if (this.tapping || !this.tapTaken || performance.now() - this.tapTaken > TAP_CLICK_MS) return;
        this.tapTaken = 0;
        e.stopImmediatePropagation();
        e.preventDefault();
      },
      true,
    );
    // A lifted finger leaves the page too, but a box it tapped up stays.
    document.documentElement.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hideHover();
    });
    addEventListener('blur', () => this.hideHover());
    this.buildClockPace();
  }

  update(s: HudState) {
    this.last = s;
    this.mercPortrait.update(s.merc ?? null);
    this.drawMercCountdown();
    this.petPortraits.update(s.pets ?? []);
    this.placeCorner(!!s.merc, this.petPortraits.count, Math.max(s.slots?.skills ?? MAX_SKILLS, s.slots?.passives ?? MAX_PASSIVES));
    // Party lights while there's a mercenary whose panel it opens: hired, dismissed or swapped, the portrait's.
    this.partyReady(!!s.merc);
    const xp = s.xpToNext > 0 ? Math.min(1, s.xp / s.xpToNext) : 0;
    this.lifeFill.style.height = percent(Math.max(0, s.life) / s.maxLife);
    // In D2's poisoned green while she is poisoned, red again as it ends (HOR-3832).
    this.lifeFill.classList.toggle('poisoned', !!s.poisoned);
    this.debuffs(s.debuffs ?? []);
    this.buffs(s.buffs ?? []);
    this.xpFill.style.width = percent(xp);
    this.boons.classList.toggle('shown', !!s.runLevel);
    if (s.runLevel) this.boonsFill.style.width = percent(s.runLevel.need > 0 ? Math.min(1, s.runLevel.kills / s.runLevel.need) : 0);
    // As D2 fills its stamina bar (HOR-421): in whole pixels of its 102, red with fewer than 25 left.
    const stamina = Math.floor(STAMINA_BAR.width * Math.min(1, Math.max(0, 1 - s.actProgress)));
    this.staminaFill.style.width = `${stamina}px`;
    this.stamina.classList.toggle('low', stamina < STAMINA_BAR.low);
    this.nextBoss = s.nextBoss;
    this.portalTo = s.portalTo;
    const shadow = { shadow: true };
    this.printLive(this.lifeLabel, `Life: ${lifeText(s.life, s.maxLife)}`, 'font16', 'white', shadow);
    // Always full (HOR-540), in D2's words (string.tbl panelmana, "Mana: %d / %d"); with ?mana what the pool holds (HOR-570).
    this.manaFill.style.height = percent(manaShare(s.mana, s.maxMana));
    this.printLive(this.manaLabel, `Mana: ${manaText(s.mana, s.maxMana)}`, 'font16', 'white', shadow);
    // In D2's red through a Terror tier's last minute (HOR-3409, tierClock.ts).
    this.print(this.clock, this.clock.textContent ?? '', 'font30', s.late ? 'red' : null, shadow);
    this.updateClockPace(s);
    this.runRows(s);
    if (s.monster) {
      // As D2 1.14 draws it (HOR-1055): the name in white, whatever the monster's rank (the gold and blue are D2R's), in
      // a bar just wider than it.
      if (this.print(this.bossName, s.monster.name, 'font16', 'white', shadow)) {
        this.bossBar.style.width = `${(this.ui.fonts.font16?.width(s.monster.name) ?? BOSS_BAR_MIN) + 2 * BOSS_BAR_PAD}px`;
      }
      this.monsterLines(s.monster);
    }
    this.levelButton.classList.toggle('hidden', this.levelUpOverlay.classList.contains('hidden'));
    this.print(this.treePoints, String(s.level), 'font16', 'white');
    this.print(this.treeViewPoints, String(s.level), 'font16', 'white');
    // Screens cover the globes' labels, and the side panels cover the whole top HUD.
    const open = this.overlays.filter((overlay) => !overlay.classList.contains('hidden'));
    // New Stats while points wait (HOR-389), not under a screen: the character screen it opens has its "+" then.
    this.statsButton.classList.toggle('hidden', !s.statPoints || open.length > 0);
    this.panel.classList.toggle('covered', open.length > 0 || this.popupOpen);
    // A screen's frame comes down to the control panel, where the mini panel sits: it waits for the screen to close.
    this.miniPanel.classList.toggle('under-screen', open.length > 0);
    if (open.length > 0 && this.popupOpen) this.togglePopup();
    // The skill tree's frame covers the top HUD as the side panels do (HOR-1091); the popup's rows show the build.
    this.hud.classList.toggle('covered', this.popupOpen || open.some((overlay) => overlay.id === 'level-up' || overlay.id === 'character'));
    this.updateLoadout(s.loadout, s.gearCasts ?? []);
    this.updateBelt(s.belt, !!s.beltShut);
    this.updateTrainingBar(s);
    // Re-rendered or hidden anchors never get their mouseleave.
    if (this.hoverAnchor && !laidOut(this.hoverAnchor)) this.hideHover();
    this.refreshHover();
  }

  /** The clock's pace bar below it during a Terror tier's 10:00 limit (QoL suite #3). */
  private updateClockPace(s: HudState) {
    const show = s.limit === TIER_TIME_LIMIT;
    this.clockPace.classList.toggle('hidden', !show);
    if (s.limit !== TIER_TIME_LIMIT) return;
    if (this.paceFill) this.paceFill.style.width = `${Math.min(100, (s.time / s.limit) * 100)}%`;
    const pace = paceClass(s.time);
    if (this.paceShown !== pace) {
      this.paceShown = pace;
      for (const name of PACE_CLASSES) this.clockPace.classList.toggle(name, name === pace);
    }
  }

  /** D2 font6 labels on the pace bar's ticks (+3, +2), drawn once in the interface's own font. */
  private buildClockPace() {
    for (const tick of this.clockPace.querySelectorAll<HTMLElement>('.pace-tick')) {
      const label = tick.dataset.label;
      if (!label) continue;
      tick.replaceChildren(this.canvas(label, 'font6', 'white', { shadow: true }));
    }
  }

  /** The mercenary's revive countdown on his portrait in D2's white item-stack digits (QoL suite #4). */
  private drawMercCountdown() {
    const node = this.mercCountdown;
    if (!node) return;
    const text = node.classList.contains('hidden') ? '' : (node.dataset.countdownText ?? node.textContent ?? '');
    if (node.querySelector('canvas') && node.dataset.countdown === text) return;
    node.replaceChildren(...(text ? [this.canvas(text, 'font8', 'white', { shadow: true })] : []));
    node.dataset.countdown = text;
  }

  /** The training ground's one-click bar (QoL suite #5): immunity cycle and meter reset, D2 stone buttons. */
  private updateTrainingBar(s: HudState) {
    const training = s.training ?? null;
    this.trainingBar.classList.toggle('hidden', !training);
    const key = training?.immunity ?? '';
    if (this.trainingKey === key) return;
    this.trainingKey = key;
    if (!training) return this.trainingBar.replaceChildren();
    const immunity = `${tr('Immunity')}: ${tr(training.immunity)}`;
    const cycle = this.textButton([6, 4, 164, 26], immunity, () => [{ text: immunity, color: 'white' }], () => this.last?.training?.cycle());
    const reset = this.textButton([176, 4, 98, 26], tr('Reset DPS'), () => [{ text: tr('Reset DPS'), color: 'white' }], () => this.last?.training?.reset());
    this.trainingBar.replaceChildren(cycle, reset);
  }

  /**
   * D2 redraws its hover text every frame, so the experience bar's box counts up under a still pointer (HOR-1090): a
   * box a hover target put up is rebuilt at the live readouts' pace, and redrawn only when its lines changed.
   */
  private refreshHover() {
    const build = this.hoverSource;
    const anchor = this.hoverAnchor;
    if (!build || !anchor || this.hoverBox.classList.contains('hidden')) return;
    const now = performance.now();
    if (!this.live.due(this.hoverBox, now)) return;
    this.live.drew(this.hoverBox, now);
    const lines = build();
    if (JSON.stringify(lines) === this.hoverKey) return;
    // A tapped box stays armed: the next tap still acts.
    const armed = this.armed;
    this.showHover(anchor, lines, build);
    this.armed = armed;
  }

  /**
   * The run at the top right, a row each as D2's automap text lists the game (HOR-1025): the area in gold, the act with
   * the difficulty or Terror tier and the kills in white, a Terror tier's wave in white under them (HOR-3067), its affixes a row each in a magic mod's blue
   * (HOR-548), all right-aligned in D2's small font (font16 in a frame shrunk for a phone held sideways), and the gold
   * found in font16, and under it the damage a second (damageRows, HOR-2583). A row too long for the column takes the smaller font6, then wraps. On a phone held upright the elite's bar and the notices start below the rows.
   */
  private runRows(s: HudState) {
    const portrait = isPortrait();
    const room = portrait ? Math.round(innerWidth / 2 + 40) : INFO_WIDTH;
    // A frame shrunk well under D2's 800 × 600 (a phone held sideways) takes font16, for the size the small font has at 1×.
    const fonts: FontName[] = !portrait && Math.min(innerWidth / VIEW_WIDTH, innerHeight / VIEW_HEIGHT) < 0.85 ? ['font16', INFO_FONT] : [INFO_FONT];
    const row = (node: HTMLElement, text: string, color: TextColor, live = false) => {
      // Its longest row (a wave broken in two, waveRows) in the largest font that fits.
      const widest = (name: FontName) => Math.max(...tr(text).split('\n').map((line) => this.ui.fonts[name]?.width(line) ?? 0));
      const font = fonts.find((name) => widest(name) <= room) ?? 'font6';
      const options = { shadow: true, maxWidth: room, align: 'right' as const };
      if (live) this.printLive(node, text, font, color, options);
      else return this.print(node, text, font, color, options);
      return false;
    };
    let moved = row(this.area, s.area, 'gold');
    moved = row(this.act, s.act, s.actColor ?? 'white') || moved;
    // A Hardcore run's red tag outside the camp (QoL suite #2); the camp's act row already says "Hardcore".
    const hardcore = !!s.hardcore && !s.camp;
    this.hcTag.classList.toggle('hidden', !hardcore);
    if (hardcore) moved = row(this.hcTag, 'HARDCORE', 'red') || moved;
    else if (this.hcTag.firstChild) {
      this.hcTag.replaceChildren();
      moved = true;
    }
    row(this.kills, `${wholeNumber(s.kills)} kills`, 'white', true);
    // A Terror tier's wave (HOR-3067), under the kills.
    // Too long for the column ("Wave 9 of 9 · 208 left · 4 elites"), it breaks at its last " · " rather than wrap a
    // lone "elites" in the smallest font (HOR-8682).
    const wave = waveRows(tr(s.wave ?? ''), (text) => fonts.some((name) => (this.ui.fonts[name]?.width(text) ?? 0) <= room));
    if (wave) row(this.wave, wave, 'white', true);
    else if (this.wave.firstChild) this.wave.replaceChildren();
    if (!!wave !== (this.wave.dataset.shown === '1')) {
      this.wave.dataset.shown = wave ? '1' : '';
      moved = true;
    }
    // Charsi's Resurrects left (HOR-2164), under the kills and the wave.
    const revives = s.revives ?? '';
    if (revives) moved = row(this.revives, revives, 'white') || moved;
    else if (this.revives.firstChild) this.revives.replaceChildren();
    if (!!revives !== (this.revives.dataset.shown === '1')) {
      this.revives.dataset.shown = revives ? '1' : '';
      moved = true;
    }
    // The Siege's tier and its countdown (HOR-8155) first, where a tier's affixes stand, then the affixes in blue.
    const rows: { text: string; color: TextColor }[] = [...(s.tierRows ?? []), ...s.affixes.map((text) => ({ text, color: 'blue' as const }))];
    const key = rows.map((r) => `${r.color}:${r.text}`).join('|');
    if (this.affixes.dataset.rows !== key) {
      this.affixes.dataset.rows = key;
      this.affixes.replaceChildren(...rows.map(() => div('')));
      [...this.affixes.children].forEach((node, i) => row(node as HTMLElement, rows[i].text, rows[i].color));
      moved = true;
    }
    this.printLive(this.gold, `${wholeNumber(s.gold)} gold`, 'font16', 'gold', { shadow: true });
    moved = this.damageRows(s.damage ?? null, fonts[0]) || moved;
    if (moved || this.infoPortrait !== portrait) this.infoStale = true;
    // Measured once laid out: rows drawn under a screen (the level-up's covers the HUD) measure nothing, so they wait,
    // as do a Terror tier's affixes folded away under an elite's bar (style.css, HOR-3738).
    const folded = rows.length > 0 && this.affixes.offsetHeight === 0;
    if (this.infoStale && this.runInfo.offsetHeight > 0 && !folded) {
      this.infoStale = false;
      this.infoPortrait = portrait;
      // In the HUD's own pixels: portrait's is the screen's.
      const bottom = this.runInfo.offsetTop + this.runInfo.offsetHeight;
      this.hud.style.setProperty('--info-bottom', `${bottom}px`);
      // The touch buttons too, outside the HUD: held upright weapon swap's toggle stands under the rows (HOR-6019).
      this.touchButtons?.style.setProperty('--info-bottom', `${bottom}px`);
      // Upright, the rows' bottom without the affixes, where an elite's bar stands while they fold away.
      this.hud.style.setProperty('--info-bare', `${bottom - this.affixes.offsetHeight}px`);
    }
  }

  /** The run's rows' right edge in the frame's pixels, and the window size it was measured at (rowsRight). */
  private rowsEdge = { at: '', right: VIEW_WIDTH - 8 };

  /** Where the run's rows end (bossModsWidth), measured again once the window changes size: its CSS moves them. */
  private rowsRight(): number {
    const at = `${innerWidth}x${innerHeight}`;
    if (this.rowsEdge.at !== at && this.runInfo.offsetWidth > 0) this.rowsEdge = { at, right: this.runInfo.offsetLeft + this.runInfo.offsetWidth };
    return this.rowsEdge.right;
  }

  /** Whether the rows changed since --info-bottom was last measured. */
  private infoStale = true;

  /**
   * The lines under the monster bar as D2 1.14 draws them (HOR-1154): its kind and enchantments in the rank's colour
   * (a unique's gold, a champion's blue), then its immunities on a line of their own, each in its element's colour. D2
   * prints both in its small font6 (Game.exe sets it for them); held upright, or in a frame shrunk under D2's 800 × 600,
   * they take font16 to stay legible, as the run's rows and the inventory's hint do. A long line wraps: to a phone's
   * width held upright, clear of weapon swap's toggle while it shows (portraitModsWidth), else within the centre column, clear of the run's rows at the top right; the immunities wrap
   * only between one and the next. Under them its resistances as they stand (HOR-9518), a number an element in its
   * colour, in the same font, apart by two of its spaces: D2's font has no middle dot, and its dash would read as a minus.
   */
  private monsterLines(monster: MonsterBarView) {
    const portrait = isPortrait();
    const font: FontName = !portrait && Math.min(innerWidth / VIEW_WIDTH, innerHeight / VIEW_HEIGHT) >= 0.85 ? 'font6' : 'font16';
    const maxWidth = portrait ? portraitModsWidth(innerWidth, !!this.touchSwap && !this.touchSwap.classList.contains('hidden')) : bossModsWidth(this.rowsRight());
    const key = JSON.stringify([font, maxWidth, monster.traits, monster.traitsColor, monster.immunities, monster.resists]);
    if (this.bossMods.dataset.print === key) return;
    this.bossMods.dataset.print = key;
    const options = { shadow: true, maxWidth };
    const lines: HTMLElement[] = [];
    if (monster.traits) lines.push(this.canvas(monster.traits, font, monster.traitsColor, options));
    if (monster.immunities.length) {
      const row = div('d2-parts');
      row.classList.add('boss-immunities');
      row.style.maxWidth = `${maxWidth}px`;
      // D2's ", " between them: the comma ends each part, the space is the gap.
      row.style.columnGap = `${this.ui.fonts[font]?.width(' ') ?? 4}px`;
      row.append(...monster.immunities.map((line) => this.canvas(line.text, font, line.color, options)));
      lines.push(row);
    }
    if (monster.resists.length) {
      const row = div('d2-parts');
      row.classList.add('boss-resists');
      row.style.maxWidth = `${maxWidth}px`;
      row.style.columnGap = `${2 * (this.ui.fonts[font]?.width(' ') ?? 4)}px`;
      row.append(...monster.resists.map((part) => this.canvas(part.text, font, part.color, options)));
      lines.push(row);
    }
    this.bossMods.replaceChildren(...lines);
  }

  /**
   * The HUD's damage a second (HOR-2583, dpsPanel.ts) under the gold, as D2's automap text lists the game: SIMPLE its
   * total in white; DETAILED the sources dealing the most under it, a skill's name in white and gear's procs in a magic
   * item's blue, each with its own and its share. Names at the left, numbers at the right, all in the rows' font.
   * Redrawn only as its lines change, which Game.ts makes once a second. Returns whether its rows changed in number,
   * moving the rows' bottom.
   */
  private damageRows(view: DpsView | null, font: FontName) {
    const key = view ? JSON.stringify([view, font]) : '';
    if ((this.dps.dataset.print ?? '') === key) return false;
    this.dps.dataset.print = key;
    const count = this.dps.childElementCount;
    if (!view) {
      this.dps.replaceChildren();
      return count > 0;
    }
    const options = { shadow: true };
    // Every row in the one font, each on one line: a long name widens the column to the left.
    const row = (name: string, value: string, color: TextColor) => {
      const node = div('dps-row');
      node.append(this.canvas(name, font, color, options), this.canvas(value, font, color, options));
      return node;
    };
    // The run's peak (HOR-9422) under it, in gold as the screens' headers; and the training ground's average since the
    // reset (HOR-3185), in gold.
    const peak = view.peak !== undefined ? [row(DPS_PEAK, dpsText(view.peak), 'gold')] : [];
    const average = view.average !== undefined ? [row(DPS_AVERAGE, dpsText(view.average), 'gold')] : [];
    // The kept result (HOR-9432) under the average: A in gold, then B, its change or why there's none.
    const versus = (view.versus ?? []).map((r) => row(r.name, r.value, r.color));
    this.dps.replaceChildren(row(DPS_TOTAL, dpsText(view.total), 'white'), ...peak, ...average, ...versus, ...view.lines.map((line) => row(line.name, dpsLineText(line), line.color)));
    return this.dps.childElementCount !== count;
  }

  /** Whether --info-bottom was last measured held upright. */
  private infoPortrait: boolean | null = null;

  /** Lines in D2's font16, each in its rarity's colour (a chest's haul). */
  /**
   * A line in the centre column (notices.ts): an elite's arrival or a unique's name in font30 gold, other banners and
   * refusals in font24, a chest's haul and the hero's overhead messages in font16 as D2 prints those. Under the act's
   * title card (`compact`), a size down: font24 for the gold, font16 for the rest.
   */
  noticeLine({ text, tone, small }: NoticeLine, compact: boolean, maxWidth = NOTICE_WIDTH): HTMLElement {
    const gold = (tone === 'unique' || tone === 'runeword') && !small;
    // The big gold banners edged all round (HOR-8682): font30's thin gold read as nothing over a busy pack.
    const options = { maxWidth, shadow: true, outline: gold };
    const font = gold ? (compact ? 'font24' : 'font30') : small || compact || tone === 'overhead' ? 'font16' : 'font24';
    const color = tone === 'overhead' ? 'white' : gold && font === 'font30' ? null : RARITY_COLORS[tone];
    const node = this.canvas(text, font, color, options);
    node.classList.add('line', tone);
    return node;
  }

  /** A line of the corner's bookkeeping (HOR-7131, hud.ts note): small, and upright on a phone, narrow enough to wrap there. */
  asideLine(line: NoticeLine): HTMLElement {
    return this.noticeLine(line, true, isPortrait() ? ASIDE_PORTRAIT_WIDTH : NOTICE_WIDTH);
  }

  /** The character screen's hint line, or a refusal in its place in red; under the inventory in font16 in portrait. */
  characterHint(hint: HTMLElement, text: string, refused: boolean) {
    const portrait = isPortrait();
    this.print(hint, text, portrait ? 'font16' : 'font6', refused ? 'red' : 'white', { maxWidth: portrait ? 316 : HINT_BOX[2] });
  }

  get skillsOpen() {
    return this.popupOpen;
  }

  /**
   * T (HOR-1091): D2's skill tree panel for `kit`'s class, read-only, with the popup's rows of the build's slots
   * beside it; again to close. The run holds while it's open (Game.ts).
   */
  togglePopup(kit: Kit | null = this.treeKit) {
    this.popupOpen = !this.popupOpen;
    // Closed before a tab is taken, a Book of Skill's choice is let go: the book stays unread.
    if (!this.popupOpen) this.treeChoice = this.treeAsk = null;
    this.modsOpen = null;
    this.showModsLayer(null);
    this.popup.classList.toggle('hidden', !this.popupOpen);
    this.hideHover();
    if (this.popupOpen) {
      this.renderPopup();
      this.useTreeKit(kit);
      // As D2's, on the tab last looked at; the first time, on the build's newest skill's.
      const newest = [...(this.last?.loadout ?? [])].reverse().find((slot) => slot.kind === 'skill' && this.treeSlots.has(slot.id));
      this.renderTreeView(this.treeView.dataset.page ? Number(this.treeView.dataset.page) : ((newest && this.treeSlots.get(newest.id)?.page) ?? 1));
    }
    this.treePanel.classList.toggle('hidden', !this.popupOpen || !this.treeKit);
    if (!this.popupOpen) this.fitTree();
  }

  /**
   * A Book of Skill read (HOR-1636): D2's skill tree panel opens on `kit`'s three tabs, a click on a tab shows it and a
   * second click on it takes it, `pick` told its page (1-3), as a click on one of the shown tree's skills does (a tap
   * shows its box first). The trees other Books have (`taken`) are named in red and can't be taken: the second click on
   * one is `refuse`d (HOR-2578). It opens on one it can take. Closed before, nothing is picked.
   */
  chooseTree(kit: Kit, taken: number[], pick: (page: number) => void, refuse: () => void) {
    if (this.popupOpen) this.togglePopup();
    this.togglePopup(kit);
    this.treeChoice = { taken, pick, refuse };
    this.renderTreeView(bookTreePage(taken, Number(this.treeView.dataset.page) || 1));
  }

  /** The Book's line on the tree while it's chosen (HOR-2578): `text` in gold, or in red where it says why not. */
  treeLine(text: string, refused = false) {
    if (!this.treeChoice) return;
    this.treeAsk = { text, refused };
    this.renderPopup();
  }

  /** Lays out `kit`'s tree, where its skills and passives sit, when it's another class's than the one laid out. */
  private useTreeKit(kit: Kit | null) {
    if (!kit || kit === this.treeKit) return;
    this.treeKit = kit;
    this.treeSlots = layoutTree(kit, this.ui.manifest);
    delete this.treeView.dataset.page;
  }

  /** The read-only tree on `page`: nothing on offer, so each slot's hover is its skill's as held, or not learned. */
  private renderTreeView(page: number) {
    if (!this.treeKit) return;
    this.renderTree([], () => {}, page, this.treeView, this.treeViewPoints);
  }

  /**
   * Redraws the level-up choices as D2 hover boxes beside the class's skill tree, under the build's slots and, when
   * attributes are on offer, why (HOR-352). The Siege's boon hand (`held`) lists the boons held in the tree's place: a
   * boon is no skill of the hero's (HOR-8726).
   */
  levelUp(container: HTMLElement, views: ChoiceView[], choose: (index: number) => void, kit: Kit, status?: OfferStatus, held?: HeldBoons) {
    this.hideHover();
    this.offer = { views, choose, status, held };
    this.useTreeKit(kit);
    const wish = loadWishlist(kit.id);
    this.levelUpOverlay.classList.toggle('boons', !!held);
    const treeTab = this.levelUpOverlay.querySelector<HTMLElement>('.pt-tabs button[data-tab="tree"]');
    if (treeTab) treeTab.textContent = held ? 'Boons' : 'Skill Tree';
    if (this.levelUpOverlay.classList.contains('hidden')) this.showLevelUpTab('choose');
    this.choiceList = container;
    container.replaceChildren(
      ...views.map((view, i) => {
        const row = document.createElement('button');
        row.className = 'd2-choice';
        // One that readies an evolution wears gold, as the evolutions do (HOR-352).
        row.classList.toggle('evolves', [view.evolution, ...(view.alsoEvolves ?? [])].some((line) => line?.ready));
        const lines = div('lines');
        const key = div('key');
        key.append(this.canvas(cardKey(i), 'font16', 'gold'));
        row.append(key, this.choiceIcon(view), lines);
        const badges = this.choiceBadges(view, wish);
        if (badges) {
          row.append(badges);
          row.classList.add('has-badges');
        }
        row.onclick = () => choose(i);
        // A Siege boon's skill or passive says what it does (HOR-8824), the tree's slots being boons there.
        if (view.lent) this.holdHover(row, () => lentLines(view.lent!));
        row.onmouseenter = () => {
          if (held) return;
          const page = this.pageOf(view.key);
          if (page && page !== Number(this.tree.dataset.page)) this.renderTree(views, choose, page);
        };
        return row;
      }),
    );
    this.offerStatus(status);
    this.fitChoices();
    if (held) return this.renderHeldBoons(held);
    const offered = views.map((v) => this.pageOf(v.key)).find((page) => page > 0);
    this.renderTree(views, choose, offered ?? 1);
  }

  /**
   * A level-up card's sharp D2 corner tags (QoL suite #8/#9): EVOLVES in gold, CATALYST in blue with its held bases on
   * hover, and the wishlist's pixel gold star; outside `.lines`, so `fitChoices` keeps them.
   */
  private choiceBadges(view: ChoiceView, wish: ReadonlySet<string>): HTMLElement | null {
    const badges: HTMLElement[] = [];
    if (view.readyToEvolve) {
      const tag = div('badge-evolves');
      tag.classList.add('badge');
      tag.append(this.canvas('EVOLVES', 'font6', 'gold'));
      badges.push(tag);
    }
    if (view.catalystForHeld?.length) {
      const tag = div('badge-catalyst');
      tag.classList.add('badge');
      tag.append(this.canvas('CATALYST', 'font6', 'blue'));
      const bases = view.catalystForHeld;
      this.hover(tag, () => [{ text: 'Catalyst', color: 'blue' }, ...bases.map((text): HoverLine => ({ text, color: 'gold' }))]);
      badges.push(tag);
    }
    if (isChoiceWishlisted(view, wish)) {
      const tag = div('badge-wish');
      tag.classList.add('badge');
      badges.push(tag);
    }
    if (!badges.length) return null;
    const wrap = div('card-badges');
    wrap.append(...badges);
    return wrap;
  }

  /**
   * The boons the run holds, in the skill tree's place on The Siege's boon screen (HOR-8726): "Run Level N" in gold,
   * then a grid of the boons' icons, each with D2's hover box (the owner's ask: a grid, not a list): its name in its
   * best colour, its D2 line at the total in D2's magic blue, as an item's property lines are, and "Lasts this run";
   * "No boons yet" before the first.
   */
  private renderHeldBoons(held: HeldBoons) {
    const head = div('boons-head');
    head.append(this.canvas(`Run Level ${held.level}`, 'font16', 'gold'), this.canvas('Lasts this run', 'font8', 'grey'));
    const grid = div('boon-grid');
    grid.append(
      ...held.rows.map((boon) => {
        const cell = div('boon-cell');
        cell.append(this.icon(boon.icon as GameId));
        this.hover(cell, () => heldBoonLines(boon));
        return cell;
      }),
    );
    this.heldPanel.replaceChildren(head, held.rows.length ? grid : this.canvas('No boons yet', 'font16', 'grey'));
  }

  /**
   * Over the cards (HOR-352): the build's skill slots and passive slots (6/6, Nightmare's 8/8, Hell's 10/10), filled and empty, with how many are
   * taken in the skills' blue and the passives' yellow, as the cards' names are; lit in gold once the build is complete.
   * Under them, when attributes are on offer, why, in one line of font16: "Build complete" in gold, or what waits on
   * the character's level.
   */
  private offerStatus(status: OfferStatus | undefined) {
    const bar = this.levelUpSlots;
    bar.classList.toggle('complete', !!status?.complete);
    this.levelUpWhy.classList.toggle('hidden', !status?.why.length);
    this.levelUpWhy.replaceChildren();
    if (!status) return bar.replaceChildren();
    const row = (ids: GameId[], max: number, catalysts: (Catalyst | null)[] = [], rested: boolean[] = []) => {
      const node = div('slot-row');
      for (let i = 0; i < max; i++) {
        if (!ids[i]) {
          node.append(div('skill-icon empty-slot'));
          continue;
        }
        const slot = div(rested[i] ? 'slot rested' : 'slot');
        // A skill's catalyst badge and its rest, as the HUD's (HOR-354, HOR-373).
        slot.append(this.icon(ids[i]), ...this.catalystBadge(catalysts[i]), ...restMark(!!rested[i]));
        node.append(slot);
      }
      return node;
    };
    const group = (...nodes: HTMLElement[]) => {
      const node = div('slot-group');
      node.append(...nodes);
      return node;
    };
    const skills = `${status.skills.length}/${status.slots.skills}`;
    const passives = `${status.passives.length}/${status.slots.passives}`;
    // Nightmare's 8/8 and Hell's 10/10 smaller, to keep the counts in the cards' column (HOR-1080).
    const font = this.ui.fonts.font16;
    const counts = font ? font.width(skills) + font.width(passives) : 100;
    bar.style.setProperty('--slot-zoom', String(slotBarZoom(status.slots.skills + status.slots.passives, counts)));
    // Lit: the counts in gold too. Each row beside its count, so a portrait phone's wrap keeps them together.
    bar.replaceChildren(
      group(this.canvas(skills, 'font16', status.complete ? 'gold' : 'blue'), row(status.skills, status.slots.skills, status.catalysts, status.rested)),
      group(row(status.passives, status.slots.passives), this.canvas(passives, 'font16', status.complete ? 'gold' : 'yellow')),
    );
  }

  /** The why line in the fullest wording that fits the cards' column (fitChoices: it has its width once it shows). */
  private printWhy(status: OfferStatus | undefined) {
    if (!status?.why.length) return;
    const width = Math.floor(this.choiceList?.clientWidth ?? 0) || CARD_TEXT_WIDTH;
    // "Build complete" in D2's gold banner font; what waits on the level, or the stat points' cap, in font16, the
    // shorter wordings as need be.
    const line = status.complete && !status.capped ? this.canvas(status.why[0], 'font24', null) : this.canvas(fitting(status.why, width, this.ui.fonts.font16), 'font16', 'white', { maxWidth: width });
    this.levelUpWhy.replaceChildren(line);
  }

  /**
   * Writes the level-up cards' lines in as much detail as lets all three fit their column (HOR-188): the cards grow to
   * their lines, and three with long descriptions and evolutions would outgrow it, the last one cut off at its bottom
   * edge. Wrapped to the cards' own width (a portrait phone's as wide as the screen), each step of `Compact` leaves
   * out a little more until they fit; tests/cards.test.ts holds every card to the most compact on desktop and on the
   * larger phones. A phone too small even then has them over the control panel too, and past that scrolls them. Again
   * once the screen shows them, and on a resize.
   */
  fitChoices() {
    const container = this.choiceList;
    if (!this.offer || !container) return;
    const views = this.offer.views;
    const rows = [...container.querySelectorAll<HTMLElement>('.d2-choice .lines')];
    // Measured without a scroll bar (the list's when the cards outgrew it); until the overlay is laid out, the desktop
    // column's.
    container.style.overflowY = 'hidden';
    this.levelUpOverlay.classList.remove('tall');
    this.printWhy(this.offer.status);
    const width = Math.floor(rows[0]?.clientWidth ?? 0) || CARD_TEXT_WIDTH;
    const font = this.ui.fonts.font16;
    for (let compact = 0; compact <= MOST_COMPACT; compact++) {
      this.levelUpOverlay.classList.toggle('untitled', compact >= 4);
      // The title gives way with the same lines.
      if (compact < 4) rows.forEach((lines, i) => lines.replaceChildren(...choiceLines(views[i], width, font, compact as Compact).map((line) => this.line(line, width))));
      if (container.scrollHeight <= container.clientHeight) break;
    }
    // A small phone (an iPhone SE) still short of room at the most compact: the cards take the control panel's place
    // too (HOR-214), which only waits under them, rather than scroll the third out of sight.
    if (isPortrait() && container.scrollHeight > container.clientHeight) this.levelUpOverlay.classList.add('tall');
    container.style.overflowY = '';
  }

  /** Lays the character screen out on D2's stats and inventory panels (characterStats draws the stats); `tab` is portrait's to show. */
  character(tab?: CharacterTab) {
    this.hideHover();
    // Opening (not redrawing after a change of gear): the store in Charsi's trade window, else the inventory.
    const screen = el('character');
    if (tab) this.showCharacterTab(tab);
    else if (screen.classList.contains('hidden')) this.showCharacterTab(screen.classList.contains('trading') ? 'store' : this.pointsWaiting ? 'stats' : 'inventory');
    const layout = this.ui.manifest.inventory;
    if (layout) {
      for (const box of this.paperdoll.querySelectorAll<HTMLElement>('[data-slot]')) {
        const rect = layout.slots[BODY_LOCS[box.dataset.slot ?? '']];
        if (rect) place(box, rect);
      }
      // Tyrael's wings' button (HOR-3194, character.ts wingsButton): one of the grid's cells, 1×1, in the panel's empty
      // space between the weapon and the body armour, level with the armour's middle.
      const wings = this.paperdoll.querySelector<HTMLElement>('[data-wings]');
      const { torso, rArm } = layout.slots;
      const cell = layout.grid.cell;
      if (wings && torso && rArm) place(wings, [Math.round((rArm[0] + rArm[2] + torso[0] - cell) / 2), Math.round(torso[1] + (torso[3] - cell) / 2), cell, cell]);
    }
    for (const box of el('merc-doll').querySelectorAll<HTMLElement>('[data-slot]')) {
      const rect = this.mercSlots[box.dataset.slot as MercSlot];
      if (rect) place(box, rect);
    }

  }

  /**
   * The stats panel: D2's header, the stats in D2's boxes, each saying what it does on hover, and the hero's skills with
   * what they deal (HOR-222). With `preview`, what an item would make of them, in green where a number goes up and red
   * where it goes down.
   */
  characterStats(view: CharacterView, preview: HeroNumbers | null) {
    // Its lines unchanged since its last draw keep their canvases (HOR-7961): most of them, from one open to the next.
    this.recycleTexts(this.statsPanel, () => this.drawStats(view, preview));
  }

  /** Draws `panel` with `body`, its text canvases kept from its last draw where a line is the same (HOR-7961). */
  recycleTexts<R>(panel: HTMLElement, body: () => R): R {
    let texts = this.texts.get(panel);
    if (!texts) this.texts.set(panel, (texts = new TextRecycler<HTMLElement>((node) => panel.contains(node))));
    const outer = this.textDraw;
    this.textDraw = texts;
    try {
      return texts.draw(body);
    } finally {
      this.textDraw = outer;
    }
  }

  private drawStats(view: CharacterView, preview: HeroNumbers | null) {
    const diff = preview && diffNumbers({ stats: view.stats, skills: view.skills }, preview);
    const boxes: HTMLElement[] = [];
    // The last run's level and experience, only on its own class's panel (another hero at the campfire has none yet).
    // A leaderboard run's hero (HOR-2716): her name and level, read only.
    const s = view.inspect ?? (this.last?.cls === view.cls ? this.last : null);
    const classBox = this.fit(view.className, HEADER.class, 'white');
    boxes.push(view.inspect ? this.nameBox(view.inspect.name) : this.fit('Survivor', HEADER.name, 'white'), classBox);
    // Her gold is her own: the player's bank isn't shown under another's inventory.
    if (view.inspect) this.print(this.inventoryGold, '', 'font16', 'white');
    if (s) {
      boxes.push(
        this.labelled('Level', String(s.level), HEADER.level),
        this.labelled('Experience', wholeNumber(Math.floor(s.xp)), HEADER.experience),
        this.labelled('Next Level', wholeNumber(s.xpToNext), HEADER.next),
      );
    }
    // The stats with no box of their own, by the box whose hover lists them (HOVER_HOMES), the class box's under ''.
    const unboxed = new Map<string, HoverLine[]>();
    const homed: { home: string; boxes: HTMLElement[]; lines: () => HoverLine[] }[] = [{ home: '', boxes: [classBox], lines: () => [{ text: view.className, color: 'white' }] }];
    // Under D2's recipe its Weapon Damage takes Attack Damage's box, as D2's screen shows the weapon's damage there, and
    // Attack Damage goes in that box's hover with the gear's properties (HOR-8649).
    const damageBox = view.stats.some((row) => row.label === WEAPON_DAMAGE) ? WEAPON_DAMAGE : GEAR_HOME;
    const resistRoom = STAT_BOXES[STAT_ROWS['Fire Resistance']].label[2] - 4;
    const resistFont = SHRINKING_FONTS.find((font) => Object.values(RESIST_LABELS).every((text) => (this.ui.fonts[font]?.width(tr(text)) ?? Infinity) <= resistRoom));
    for (const { label, value: now, tree, hint, low } of view.stats) {
      const then = diff?.stats.get(label);
      const value = then?.value ?? now;
      const color = changeColor(then?.change ?? null);
      // A resistance below zero in red, as D2's (HOR-1026).
      const plain = (text: string): TextColor => (low !== undefined && /^-\d/.test(text) ? 'red' : 'white');
      if (label === 'Gold') {
        this.printGold(this.inventoryGold, view.stats.find((row) => row.label === 'Gold')?.num ?? 0);
        continue;
      }
      // Its whole value in font16 (the boxes squeeze and shorten it), what an item would make of it, and what it does.
      const lines = (): HoverLine[] => [
        { text: `${label}: ${now}`, color: 'white' },
        ...(then ? [{ text: `If worn: ${then.value}`, color } as HoverLine] : []),
        ...(hint ?? []).map((text): HoverLine => ({ text, color: 'grey' })),
        // What each skill deals (HOR-222) on the Damage box's hover, not on the panel: a hit and a second a skill.
        ...(label === 'Damage' ? skillLines(view.skills) : []),
      ];
      const row = label === damageBox ? STAT_ROWS[GEAR_HOME] : label === GEAR_HOME ? undefined : STAT_ROWS[label];
      if (row === undefined) {
        const home = tree ? '' : (HOVER_HOMES[label] ?? damageBox);
        unboxed.set(home, [...(unboxed.get(home) ?? []), { text: `${label}: ${value}`, color: then ? color : 'blue' }]);
        continue;
      }
      const { label: labelBox, values } = STAT_BOXES[row];
      const resist = RESIST_LABELS[label];
      const rowBoxes = [resist && resistFont ? this.fit(resist, labelBox, 'white', false, resistFont) : this.fit(label, labelBox, 'white')];
      // "85 / 120" splits across Life's two boxes, like D2's current and maximum.
      const parts = values.length > 1 ? value.split(' / ') : [value];
      const nowParts = values.length > 1 ? now.split(' / ') : [now];
      values.forEach((box, i) => {
        // A preview colours only the part it changes: Life's maximum, not the life the hero has now.
        const shade = parts[i] === nowParts[i] ? plain(parts[i]) : color;
        // Two values in a box of one (both hands' Attack Damage, HOR-374, or Weapon Damage, HOR-8649): one over the
        // other, as D2 stacks a dual wielder's two damages.
        const pair = values.length === 1 ? parts[i]?.split(' / ') : undefined;
        if (pair?.length === 2 && pair.every((part) => /^([+-]?\d+%|\d+-\d+)$/.test(part))) rowBoxes.push(this.stacked(pair, box, shade));
        else if (parts[i] !== undefined) rowBoxes.push(this.fit(parts[i], box, shade, true));
      });
      for (const box of rowBoxes) this.hover(box, lines);
      homed.push({ home: label, boxes: rowBoxes, lines });
      boxes.push(...rowBoxes);
    }
    for (const { home, boxes: homeBoxes, lines } of homed) {
      const more = unboxed.get(home);
      if (more) for (const box of homeBoxes) this.hover(box, () => [...lines(), ...more]);
    }
    this.pointsWaiting = !!view.points;
    // A page longer than the box holds goes on over another of its title (HOR-7419).
    const pages = fitPages(view.pages ?? [], this.statPageFits());
    this.statsPage = keepPage(pages, this.statsPage, this.statsPageShown);
    this.statsPageShown = pageShown(pages, this.statsPage);
    const arrows = this.statPageArrows(pages, view, preview);
    // Her marks (inspectBuild's), kept through a turn of the page and shown on D2's own.
    const marks = this.statsPanel.querySelector<HTMLElement>('.lb-marks');
    if (this.statsPage > 0) {
      // An extra page (HOR-5891): the header stays, D2's boxes give way to the page.
      const header = boxes.slice(0, s ? 5 : 2);
      if (marks) marks.style.display = 'none';
      this.statsPanel.replaceChildren(...header, this.statPage(pages[this.statsPage - 1]), ...arrows, this.statsClose, ...(marks ? [marks] : []));
      return;
    }
    if (marks) marks.style.display = '';
    if (view.points) boxes.push(...this.statPoints(view.points));
    this.statsPanel.replaceChildren(...boxes, ...arrows, this.statsClose, ...(marks ? [marks] : []));
  }

  /** The stats panel's page arrows (HOR-5891), D2's buysellbtn ones as PlugY's: none without extra pages. */
  private statPageArrows(pages: readonly StatPage[], view: CharacterView, preview: HeroNumbers | null): HTMLElement[] {
    const count = pages.length;
    if (!count) return [];
    const go = (by: number) => () => {
      this.statsPage = (this.statsPage + by + count + 1) % (count + 1);
      this.statsPageShown = pageShown(pages, this.statsPage);
      this.characterStats(view, preview);
    };
    const name = (page: number) => (page === 0 ? 'Character' : pages[page - 1] ? pageTitle(pages[page - 1], tr) : '');
    const back = this.pageButton(STAT_PAGE_LEFT, 'left', `Previous Page: ${name((this.statsPage + count) % (count + 1))}`, false, go(-1));
    const next = this.pageButton(STAT_PAGE_RIGHT, 'right', `Next Page: ${name((this.statsPage + 1) % (count + 1))}`, false, go(1));
    return [back, next].filter((b): b is HTMLButtonElement => !!b);
  }

  /**
   * One of the extra pages (HOR-5891) in the Quest Log's text box (QUEST_BOX): its title in font16 gold, then its lines, a heading in gold, a
   * stat's label left and its value right, a note across; in font8, or font6 where they wouldn't fit.
   */
  private statPage(page: StatPage): HTMLElement {
    const [, , width, height] = STAT_PAGE_AREA;
    const node = div('stat-page');
    place(node, STAT_PAGE_AREA);
    // The Quest Log's box: its top and bottom edges as they are, its middle stretched between them.
    const { top, edge, bottom } = QUEST_BOX;
    const middle = bottom - top - 2 * edge;
    const stretch = (height - 2 * edge) / middle;
    const piece = (y: number, h: number, from: number, scale: number) => {
      const part = div('stat-page-box');
      place(part, [0, y, width, h]);
      part.style.backgroundSize = `320px ${432 * scale}px`;
      part.style.backgroundPositionY = `-${from * scale}px`;
      return part;
    };
    node.append(piece(0, edge, top, 1), piece(edge, height - 2 * edge, top + edge, stretch), piece(height - edge, edge, bottom - edge, 1));
    const foot = div('stat-page-box');
    const [fx, fy, fw, fh] = STAT_PAGE_FOOT.where;
    place(foot, [fx, fy - STAT_PAGE_AREA[1], fw, fh]);
    foot.style.backgroundPosition = `-${STAT_PAGE_FOOT.from[0]}px -${STAT_PAGE_FOOT.from[1]}px`;
    node.append(foot);
    const title = this.canvas(pageTitle(page, tr), 'font16', 'gold');
    title.classList.add('stat-page-title');
    node.append(title);
    const room = this.statPageRoom();
    // A part of a long page is in font6 as its others are, however few its own lines (HOR-7419).
    const font: FontName = !page.part && (this.ui.fonts.font8?.lineHeight ?? 12) * page.lines.length <= room ? 'font8' : 'font6';
    const line = this.ui.fonts[font]?.lineHeight ?? 10;
    let y = height - edge - room;
    for (const entry of page.lines) {
      const row = div('stat-page-line');
      row.style.top = `${y}px`;
      row.style.height = `${line}px`;
      if ('heading' in entry) row.append(this.canvas(tr(entry.heading), font, 'gold'));
      else if ('note' in entry) row.append(this.squeezed(tr(entry.note), font, entry.color ?? 'grey', width - 2 * STAT_PAGE_INSET));
      else {
        const label = this.canvas(tr(entry.label), font, 'white');
        const value = this.canvas(tr(entry.value), font, entry.color ?? 'blue');
        row.classList.add('pair');
        row.append(label, value);
      }
      node.append(row);
      y += line;
    }
    return node;
  }

  /** The height a page's lines have in the box, under its title and over its foot edge. */
  private statPageRoom() {
    const titleHeight = (this.ui.fonts.font16?.lineHeight ?? 18) + 6;
    return STAT_PAGE_AREA[3] - titleHeight - QUEST_BOX.edge;
  }

  /** How many lines a page holds at its smallest font, font6 (fitPages, HOR-7419). */
  private statPageFits() {
    return Math.floor(this.statPageRoom() / (this.ui.fonts.font6?.lineHeight ?? 10));
  }

  /** `text` in `font`, drawn narrower where it's wider than `room`. */
  private squeezed(text: string, font: FontName, color: TextColor, room: number) {
    const node = this.canvas(text, font, color);
    const width = this.ui.fonts[font]?.width(text) ?? 0;
    if (width > room) node.style.width = `${room}px`;
    return node;
  }

  /** The Charms window open or shut (HOR-1367): its buttons lit while it's open. */
  charmsOpen(open: boolean) {
    this.charmsShown = open;
    for (const button of this.charmsButtons) {
      button.classList.toggle('open', open);
      button.setAttribute('aria-expanded', String(open));
    }
  }

  /**
   * The inventory's I / II tabs over each hand's slot (HOR-5670, HOR-1074): the art's own (WEAPON_TABS), drawn from
   * inventory.png, which draws set I lit. A click on the other set's tab swaps, as D2's does; its hover names the key.
   */
  private buildWeaponTabs() {
    const panel = el('inventory-panel');
    this.weaponTabNodes = WEAPON_TABS.map(({ rect, set }) => {
      const node = document.createElement('button');
      node.className = 'weapon-tab';
      node.dataset.set = String(set);
      place(node, rect);
      node.style.backgroundPosition = `-${rect[0]}px -${rect[1]}px`;
      node.setAttribute('aria-label', set === 2 ? 'Weapon set II' : 'Weapon set I');
      this.pressable(node, () => [{ text: swapLine(), color: 'white' }], () => {
        if (!node.classList.contains('lit')) this.onWeaponSwap?.();
      });
      return { node, set };
    });
    panel.append(...this.weaponTabNodes.map(({ node }) => node));
    this.weaponTabs(1);
  }

  /**
   * Lights `set`'s tabs (HOR-5670): set I's as the art draws them, set II's brightened and set I's dimmed by style.css.
   * `noSecond` (HOR-9007, a leaderboard hero whose run carries no set put away): set II's greyed, and pressing it does nothing.
   */
  weaponTabs(set: 1 | 2, noSecond = false) {
    for (const { node, set: tab } of this.weaponTabNodes) {
      node.classList.toggle('lit', tab === set);
      node.classList.toggle('none', noSecond && tab === 2);
      node.disabled = noSecond && tab === 2;
    }
    el('inventory-panel').classList.toggle('second-set', set === 2);
  }

  /** The control panel's I / II (HOR-8794): `set` lit, shown only while set II holds something (`two`). */
  hudWeaponSet(set: 1 | 2, two: boolean) {
    this.hudSet = set;
    this.hudTabs.classList.toggle('hidden', !two);
    this.hudTabs.classList.toggle('second-set', set === 2);
    this.hudTabs.setAttribute('aria-label', set === 2 ? 'Weapon set II' : 'Weapon set I');
  }

  /** The Quest Log's panel art (HOR-1637's, the Town part's) as the Charms window's (HOR-1367). */
  useCharmsPanel(background: string) {
    document.documentElement.style.setProperty('--d2-charms', url(background));
  }

  /**
   * The Charms window's pieces (HOR-1367), once: the Quest Log's strip and stone with the inventory's cells round its
   * grid (CHARM_PIECES), its name in font16 on the strip, and its buttons: D2's Small Charm in a ring's socket on the
   * frame's ornament, and upright on a phone in the inventory's corner, pressed while held, lit while the window is
   * open; H does the same (hud.ts).
   */
  private buildCharms() {
    const panel = el('charm-panel');
    placeGrid(el('charms'), CHARMS_GRID);
    const pieces = CHARM_PIECES.map(({ at: [x, y], art, from: [fx, fy, w, h] }) => {
      const piece = div('charm-frame');
      piece.classList.add(art);
      place(piece, [x, y, w, h]);
      piece.style.backgroundPosition = `-${fx}px -${fy}px`;
      return piece;
    });
    // What its charms give, summed as one item's box would word them: a mouse's hover or a finger's tap on its name.
    const title = div('box');
    title.classList.add('charms-title');
    place(title, CHARMS_TITLE);
    title.dataset.pad = '';
    title.append(this.canvas('Charms', 'font16', 'white'));
    this.hover(title, () => this.charmsSummary);
    panel.prepend(...pieces, title);
    const icon = this.ui.manifest.itemIcons.charm;
    const button = (rect: Rect, where: string) => {
      const node = document.createElement('button');
      node.classList.add('charms-button', where);
      place(node, rect);
      node.style.backgroundPosition = `-${CHARMS_SOCKET.x}px -${CHARMS_SOCKET.y}px`;
      if (icon) node.style.setProperty('--icon', url(icon));
      node.setAttribute('aria-label', 'Charms');
      this.pressable(node, () => [{ text: withKey('Charms', 'charms', TOUCH, tr), color: 'white' }], () => this.onCharms?.(!this.charmsShown));
      return node;
    };
    this.charmsButtons = [button(CHARMS_BUTTON, 'on-frame'), button(CHARMS_PHONE_BUTTON, 'under-belt')];
    el('character-panels').append(this.charmsButtons[0]);
    el('inventory-panel').append(this.charmsButtons[1]);
    const arrange = this.sortStone(CHARMS_ARRANGE, 'Arrange', 'charms');
    arrange.classList.add('charm-sort');
    panel.append(arrange);
    this.charmsOpen(false);
  }

  /** A Sort/Compact/Arrange stone (QoL suite #11): a Shift-click compacts. */
  private sortStone(rect: Rect, label: string, grid: GridName) {
    let shift = false;
    const button = this.textButton(rect, label, () => sortButtonLines(label), () => runSortGrid(grid, shift ? 'compact' : 'sort'));
    button.classList.add('sort-button');
    button.dataset.sortGrid = grid;
    button.addEventListener('pointerdown', (e) => (shift = !!(e as PointerEvent).shiftKey), true);
    button.addEventListener('keydown', (e) => (shift = !!(e as KeyboardEvent).shiftKey), true);
    button.addEventListener('click', (e) => (shift = (e as MouseEvent).shiftKey), true);
    // A finger has no Shift: a long press compacts, as a stat's "+" spends every point.
    holdForAll(button, () => runSortGrid(grid, 'compact'));
    return button;
  }

  /**
   * What the Charms window's charms give (HOR-1367, items.ts charmTotalsLines), for its name's hover box: D2's blue, red
   * what the class can't use and grey what does nothing here; with none, what the panel is for, in grey.
   */
  charmsPanel(view: CharacterView) {
    const lines = view.charmLines ?? [];
    this.charmsSummary = lines.length
      ? lines.map((line) => ({ text: line.text, color: line.unusable ? 'red' : line.inert ? 'grey' : 'blue' }))
      : [{ text: CHARMS_EMPTY, color: 'grey' }];
  }

  /**
   * The Hirelings part's panel art and his slots' rectangles (HOR-1682), once hirelings.json is read: D2's four from it,
   * the amulet's and the rings' (HOR-8679) by the hero's inventory's (mercGear.ts JEWEL_SLOTS), each in her own socket's
   * frame (jewelSockets), as the art has none.
   */
  useHirelings(hirelings: HirelingsManifest) {
    document.documentElement.style.setProperty('--d2-npcinv', url(hirelings.panel.file));
    for (const slot of MERC_SLOTS) {
      const at = HIRELING_SLOT[slot];
      if (!at) continue;
      const { x, y, width, height } = hirelings.slots[at];
      this.mercSlots[slot] = [x, y, width, height];
    }
    Object.assign(this.mercSlots, JEWEL_SLOTS);
  }

  /**
   * D2's hireling panel (HOR-1682): his name and type, the hero's level and experience, his Strength, Dexterity,
   * Damage and Defense, his four resistances after the difficulty's, his life, and his two picks in the bottom band as
   * D2's skill icons with their levels. A pick not open yet is dimmed. In the camp a click on a pick opens his pool over
   * it, each icon with the skill tree's hover box; in a run they're read-only.
   */
  mercStats(panel: MercPanelView) {
    const { merc } = panel;
    const s = merc.stats;
    const boxes: HTMLElement[] = [
      this.fit(merc.name, NPC_HEADER.name, 'white'),
      this.fit(merc.typeName, NPC_HEADER.type, 'white'),
      this.labelled('Experience', wholeNumber(Math.floor(panel.experience)), NPC_HEADER.experience),
      this.mercLevel(panel),
      this.labelled('Next Level', wholeNumber(panel.next), NPC_HEADER.next),
    ];
    // His eight labels in one font, as D2's panel prints them (HOR-2224): the largest each fits its box in, so "Lightning
    // Resist" doesn't shrink alone beside "Fire Resist".
    const labelFont = SHRINKING_FONTS.find((font) => NPC_LABELS.every((text) => (this.ui.fonts[font]?.width(tr(text)) ?? Infinity) <= NPC_LABEL_ROOM));
    const row = (side: NpcSide, i: number, label: string, value: string, color: TextColor = 'white') => {
      const y = NPC_ROWS[i];
      const node = this.fit(value, [side.value[0], y, side.value[1], NPC_ROW_HEIGHT], color, true);
      boxes.push(this.fit(label, [side.label[0], y, side.label[1], NPC_ROW_HEIGHT], 'white', false, labelFont), node);
      return node;
    };
    row(NPC_LEFT, 0, 'Strength', String(s.strength));
    row(NPC_LEFT, 1, 'Dexterity', String(s.dexterity));
    // His blow as it lands (HOR-2224), in thousands once it's past the box's room; its hover has it whole.
    const damage = `${wholeNumber(s.damage[0])}-${wholeNumber(s.damage[1])}`;
    const shown = s.damage[1] >= NPC_DAMAGE_THOUSANDS ? `${shortNumber(s.damage[0])}-${shortNumber(s.damage[1])}` : damage;
    const damageBox = row(NPC_LEFT, 2, 'Damage', shown);
    if (shown !== damage) this.hover(damageBox, () => [{ text: damage, color: 'white' }]);
    row(NPC_LEFT, 3, 'Defense', fitNumber(s.defense, 4));
    // A resistance below zero in red, as D2's (HOR-1026).
    const resist = (value: number): [string, TextColor] => [`${value}%`, value < 0 ? 'red' : 'white'];
    row(NPC_RIGHT, 0, 'Fire Resist', ...resist(s.resist.fire));
    row(NPC_RIGHT, 1, 'Cold Resist', ...resist(s.resist.cold));
    row(NPC_RIGHT, 2, 'Lightning Resist', ...resist(s.resist.lightning));
    row(NPC_RIGHT, 3, 'Poison Resist', ...resist(s.resist.poison));
    boxes.push(this.labelled('Life', merc.dead ? '0' : `${fitNumber(s.life, 5)} / ${fitNumber(s.lifeMax, 5)}`, NPC_LIFE));
    merc.picks.forEach((pick, slot) => {
      boxes.push(this.mercPick(panel, pick, slot));
      const [x, y] = NPC_PICKS[slot];
      if (merc.level >= pick.opensAt) boxes.push(this.fit(String(pick.level), [x + NPC_PICK_LEVEL.dx, y + NPC_PICK_LEVEL.dy, NPC_PICK_LEVEL.width, NPC_PICK_LEVEL.height], 'white'));
    });
    if (panel.choose && this.poolOpen !== null) boxes.push(...this.mercPool(panel, this.poolOpen));
    boxes.push(...this.mercAuraNodes(merc));
    // A leaderboard run's merc (HOR-2716): his type's D2 portrait, as the corner's, over his weapon.
    if (panel.portrait) {
      const face = div('merc-face');
      place(face, NPC_FACE);
      face.style.backgroundImage = url(panel.portrait);
      boxes.push(face);
    }
    this.mercPanel.replaceChildren(...boxes, ...this.jewelSockets(), el('merc-doll'), this.mercClose);
  }

  /** His active auras on the NpcInv panel strip (QoL suite #4): icon and compact line, blue hired or gold from gear. */
  private mercAuraNodes(merc: MercView): HTMLElement[] {
    const auras = merc.auras ?? [];
    if (!auras.length) return [];
    const row = div('merc-auras');
    place(row, NPC_AURAS);
    row.setAttribute('aria-label', tr('Auras'));
    // The strip fits two auras comfortably; a third and beyond fold into a "+N" chip whose hover lists them all.
    const shown = auras.slice(0, 2);
    const rest = auras.slice(2);
    const auraNode = (aura: MercAuraInfo) => {
      const node = div('merc-aura');
      node.dataset.pad = '';
      const icon = div('merc-aura-icon');
      icon.append(this.icon(aura.id));
      const level = aura.d2Level ?? aura.level;
      const parts = [tr('Lv'), String(level), tr(aura.name)];
      if (aura.source === 'gear') parts.push(tr('(Gear)'));
      const text = this.canvas(parts.join(' '), 'font6', aura.source === 'gear' ? 'gold' : 'blue', { shadow: true });
      node.append(icon, text);
      this.hover(node, () => this.mercAuraLines(aura));
      return node;
    };
    for (const aura of shown) row.append(auraNode(aura));
    if (rest.length) {
      const more = div('merc-aura-more');
      more.dataset.pad = '';
      more.append(this.canvas(`+${rest.length}`, 'font6', 'white', { shadow: true }));
      this.hover(more, () => rest.flatMap((aura) => this.mercAuraLines(aura)));
      row.append(more);
    }
    return [row];
  }

  /** An aura's hover box: its name, its D2 level against its game level, and whether the hire or his gear grants it. */
  private mercAuraLines(aura: MercAuraInfo): HoverLine[] {
    const lines: HoverLine[] = [{ text: aura.name, color: 'gold' }];
    if (aura.d2Level !== undefined) lines.push({ text: `${tr('D2 level')}: ${aura.d2Level}`, color: 'white' });
    lines.push({ text: `${tr('Game level')}: ${aura.level}`, color: 'white' });
    lines.push({ text: aura.source === 'gear' ? tr('Gear') : tr('Hired'), color: 'grey' });
    return lines;
  }

  /**
   * His amulet's and rings' sockets (HOR-8679): NpcInv draws none, so each is the hero's own from inventory.png
   * (JEWEL_SOCKETS), the crop the Charms button takes of her ring's, round his slot, under the doll's.
   */
  private jewelSockets(): HTMLElement[] {
    return (Object.keys(JEWEL_SOCKETS) as (keyof typeof JEWEL_SOCKETS)[]).map((slot) => {
      const node = div('jewel-socket');
      const [x, y] = JEWEL_SLOTS[slot];
      const from = JEWEL_SOCKETS[slot];
      place(node, [x - SOCKET_FRAME.dx, y - SOCKET_FRAME.dy, SOCKET_FRAME.width, SOCKET_FRAME.height]);
      node.style.backgroundPosition = `-${from.x - SOCKET_FRAME.dx}px -${from.y - SOCKET_FRAME.dy}px`;
      return node;
    });
  }

  /** His level, the hero's; in red while she's below the level he joins at, its hover saying which. */
  private mercLevel(panel: MercPanelView) {
    const { merc } = panel;
    const waiting = panel.heroLevel < merc.joins;
    const node = div('box labelled');
    place(node, NPC_HEADER.level);
    node.append(this.canvas('Level', isPortrait() ? 'font8' : 'font6', 'white'), this.canvas(String(merc.level), 'font16', waiting ? 'red' : 'white'));
    if (waiting) this.hover(node, () => [{ text: `Joins at level ${merc.joins}`, color: 'white' }]);
    return node;
  }

  /** One of his picks in the band: its icon, dimmed until it opens, its level on it, and the skill tree's hover. */
  private mercPick(panel: MercPanelView, pick: MercPick, slot: number) {
    const open = panel.merc.level >= pick.opensAt;
    const node = div('merc-pick');
    node.dataset.pick = String(slot);
    node.dataset.pad = '';
    place(node, NPC_PICKS[slot]);
    node.append(this.icon(pick.id, !open));
    node.classList.toggle('open', this.poolOpen === slot);
    const choose = panel.choose;
    this.hover(node, () => this.mercPickLines(panel.merc, pick, choose && !TOUCH ? 'Click to choose' : null), choose ? 'Tap again to choose' : undefined);
    if (choose) {
      node.classList.add('choosable');
      node.onclick = () => {
        this.hideHover();
        this.poolOpen = this.poolOpen === slot ? null : slot;
        this.mercStats(panel);
      };
    }
    return node;
  }

  /** His pool's icons in a row over pick `slot`: the pick's own lit, the ones it can't take (the other pick, a second aura) dimmed. */
  private mercPool(panel: MercPanelView, slot: number): HTMLElement[] {
    const { merc, choose } = panel;
    const pool = panel.pool;
    const rows = Math.ceil(pool.length / NPC_POOL.perRow);
    const frame = div('merc-pool');
    place(frame, [NPC_POOL.left - 4, NPC_POOL.bottom - rows * NPC_POOL.step - 4, Math.min(pool.length, NPC_POOL.perRow) * NPC_POOL.step + 4, rows * NPC_POOL.step + 4]);
    const icons = pool.map((id, i) => {
      const allowed = id === merc.picks[slot]?.id || panel.canPick(slot, id);
      const node = div(allowed ? 'merc-pool-icon' : 'merc-pool-icon refused');
      node.dataset.pool = id;
      node.dataset.pad = '';
      node.classList.toggle('held', id === merc.picks[slot]?.id);
      place(node, [4 + (i % NPC_POOL.perRow) * NPC_POOL.step, 4 + Math.floor(i / NPC_POOL.perRow) * NPC_POOL.step, NPC_POOL.size, NPC_POOL.size]);
      node.append(this.icon(id, merc.level < panel.levelOf(id).opensAt));
      this.hover(node, () => this.mercPickLines(merc, panel.levelOf(id), null), allowed ? 'Tap again to choose' : undefined);
      node.onclick = () => {
        if (!allowed || !choose) return;
        this.hideHover();
        this.poolOpen = null;
        choose(slot, id);
      };
      return node;
    });
    frame.append(...icons);
    return [frame];
  }

  /** Closes his pool, as his panel closes or a run starts. */
  closeMercPool() {
    this.poolOpen = null;
  }

  /**
   * A pick's hover box, the skill tree's: its name, D2's Required Level (red until he has it), its level on him, and
   * what it does at that level; `ask` under it in the camp.
   */
  private mercPickLines(merc: MercView, pick: MercPick, ask: string | null): HoverLine[] {
    const open = merc.level >= pick.opensAt;
    const requirement: HoverLine = { text: `Required Level: ${pick.opensAt}`, color: open ? 'white' : 'red' };
    const tail: HoverLine[] = [
      ...(open ? [] : [{ text: `Opens at level ${pick.opensAt}`, color: 'red' } as HoverLine]),
      ...(ask ? [{ text: ask, color: 'grey' } as HoverLine] : []),
    ];
    if (kindOf(pick.id) === 'passive') {
      const def = PASSIVES[pick.id as PassiveId];
      return [{ text: def.name, color: 'yellow' }, requirement, { text: `Level ${pick.level}`, color: 'white' }, { text: pick.about ?? def.at?.(pick.level) ?? def.describe, color: 'white' }, ...tail];
    }
    const def = SKILLS[pick.id as SkillId];
    return [
      { text: def.name, color: def.evolved ? 'gold' : 'blue' },
      requirement,
      { text: `Level ${pick.level}`, color: 'white' },
      { text: pick.about ?? def.describe(pick.level), color: 'white' },
      ...caveatLines(def),
      ...tail,
    ];
  }

  /**
   * D2's unspent stat points on the stats panel (HOR-389): a "+" by each attribute, pressed while held, spending one a
   * click, 5 with Ctrl (HOR-4931) and every one with Shift or a finger's long press (HOR-3052); and how many are left,
   * under Energy.
   */
  private statPoints(points: NonNullable<CharacterView['points']>): HTMLElement[] {
    const art = this.ui.manifest.levelButton;
    const nodes: HTMLElement[] = [];
    for (const attribute of ATTRIBUTES) {
      const name = ATTRIBUTE_DEFS[attribute].name;
      const [, y, , height] = STAT_BOXES[STAT_ROWS[name]].values[0];
      const button = document.createElement('button');
      button.className = 'store-button stat-plus';
      place(button, [STAT_PLUS.x, Math.round(y + height / 2 - STAT_PLUS.size / 2), STAT_PLUS.size, STAT_PLUS.size]);
      button.style.setProperty('--up', url(art[0]));
      button.style.setProperty('--down', url(art[1] ?? art[0]));
      const step = points.step ?? 1;
      button.setAttribute('aria-label', `${name} +${step}`);
      this.pressable(button, () => [{ text: `${name} +${step}`, color: 'white' }, ...pointHints().map((text) => ({ text, color: 'grey' as const }))], () => {});
      // Ctrl-click 5 (HOR-4931); Shift-click or a finger's long press all of them (HOR-3052).
      statPlus(button, (count) => {
        this.hideHover();
        points.spend(attribute, count);
      });
      nodes.push(button);
    }
    const label = div('box two-lines');
    place(label, POINTS_LABEL);
    label.append(this.canvas('Stat Points', 'font16', 'white'), this.canvas('Remaining', 'font16', 'white'));
    const value = this.fit(String(points.unspent), POINTS_VALUE, 'white');
    value.classList.add('points-value');
    nodes.push(label, value);
    return nodes;
  }

  /** Whose store the trade window shows (HOR-489): Charsi's, or the act's smith's, on its tab and portrait's tab row. */
  vendor(name: string) {
    if (this.store) this.store.vendor = name;
    if (this.akara) this.akara.vendor = name;
    if (name === this.vendorShown) return;
    this.vendorShown = name;
    const tab = el('character-panels').querySelector<HTMLElement>('.pt-tabs button[data-tab="store"]');
    if (tab) tab.textContent = name;
  }

  /** The name on portrait's store tab (buildCharacter's), so it's written again only when it changes. */
  private vendorShown = 'Charsi';

  /** Charsi's from the main menu (HOR-129): her store panel alone, so portrait shows its tab. */
  storeOnly() {
    this.hideHover();
    this.showCharacterTab('store');
  }

  /**
   * The hero Charsi's trade window is open for, over its paper doll (HOR-129): the store panel takes the stats' place,
   * and with it D2's class box. In font24 on the strip of stone above the panel, font30 over portrait's. Null clears it.
   */
  tradeTitle(className: string | null) {
    el('character').classList.toggle('titled', !!className);
    if (className) this.print(this.tradeHeading, className, isPortrait() ? 'font30' : 'font24', null, { shadow: true });
    else this.tradeHeading.replaceChildren();
  }

  // --- Building the DOM ---

  /** Every panel image as a CSS variable (--d2-ctrlpnl, --d2-life, ...) for style.css. */
  private setImages() {
    const m = this.ui.manifest;
    const images: Record<string, string> = {
      ctrlpnl: m.controlPanel,
      life: m.life,
      mana: m.mana,
      'life-glass': m.lifeGlass,
      // An extraction before HOR-3832 has no green frame: style.css tints the red one instead.
      'life-poison': m.lifePoison ?? m.life,
      'mana-glass': m.manaGlass,
      'level-button': m.levelButton[0],
      stats: m.statsPanel,
      inventory: m.inventoryPanel,
      'border-left': m.borderLeft,
      'border-right': m.borderRight,
      button: m.button[0],
      'button-down': m.button[1] ?? m.button[0],
      ...(m.storePanel ? { store: m.storePanel } : {}),
      ...(m.anvilPanel ? { anvil: m.anvilPanel } : {}),
      ...(m.storeButtons?.[BLANK_BUTTON] ? { blank: m.storeButtons[BLANK_BUTTON], 'blank-down': m.storeButtons[BLANK_BUTTON + 1] ?? m.storeButtons[BLANK_BUTTON] } : {}),
    };
    for (const [name, file] of Object.entries(images)) document.documentElement.style.setProperty(`--d2-${name}`, url(file));
    document.documentElement.classList.toggle('no-life-poison', !m.lifePoison);
    // The poisoned globe, swapped in only once she's poisoned, loaded now rather than on its first showing.
    this.warm = warmImages([href(images['life-poison'])]);
  }

  private setCursor() {
    const m = this.ui.manifest;
    const [x, y] = m.cursorHotspot;
    // The hand drawn at twice its size, about the scale the 800×600 interface ends up at; 4× art for HiDPI.
    const sharp = `image-set(${url(m.cursor2x)} 1x, ${url(m.cursor4x)} 2x) ${x * 2} ${y * 2}, auto`;
    document.body.style.cursor = CSS.supports('cursor', sharp) ? sharp : `${url(m.cursor2x)} ${x * 2} ${y * 2}, auto`;
  }

  /** D2's 800×600 layout scales to fit the window, like the game view; a portrait phone gets its own sizes. */
  private setScale() {
    const scale = Math.min(innerWidth / VIEW_WIDTH, innerHeight / VIEW_HEIGHT);
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    // A desktop window taller than 4:3 (HOR-2520): the world past the frame's top, in its pixels (style.css --ui-tall).
    document.documentElement.style.setProperty('--ui-tall', `${uiTall(innerWidth, innerHeight, isPortrait())}px`);
    if (isPortrait()) this.setPortraitScale();
    else this.clearPortraitScale();
    if (isSidewaysPhone()) this.setSidewaysScale(scale);
    this.fitTree();
  }

  /** Drops portrait's sizes when the screen turns landscape, so no stale --pt-* value (--pt-over-belt) lingers. */
  private clearPortraitScale() {
    const root = document.documentElement.style;
    for (const name of PORTRAIT_VARS) root.removeProperty(name);
    root.removeProperty('--pt-tree');
  }

  /**
   * A phone held sideways (HOR-2269, html.sideways-phone): its height shrinks the frame to about 0.65×, so the control
   * panel and the side panels get their own scales, as CSS variables for style.css. See sidewaysScales.
   */
  private setSidewaysScale(scale: number) {
    const safe = safeArea();
    const { ctrl, panel, stash } = sidewaysScales(innerWidth, innerHeight, safe, scale);
    const root = document.documentElement.style;
    root.setProperty('--sp-ctrl', String(ctrl));
    root.setProperty('--sp-panel', String(panel));
    root.setProperty('--sp-panel-stash', String(stash));
    // The leaderboard's 680×462 panel sits at y 56 in its 800×600 holder: scale it to the screen and centre it.
    const across = innerWidth - safe.left - safe.right;
    const height = innerHeight - safe.top - safe.bottom;
    const lb = Math.max(scale, Math.min(across / 680, height / 462));
    root.setProperty('--sp-lb', String(lb));
    root.setProperty('--sp-lb-t', String((height - 462 * lb) / (2 * lb) - 56));
  }

  /**
   * The portrait layout's sizes, as CSS variables for style.css (html.portrait): the control panel's pieces (see
   * PORTRAIT_MIN_WIDTH) and the side panels' scale.
   */
  private setPortraitScale() {
    const safe = safeArea();
    const width = innerWidth - safe.left - safe.right;
    const height = innerHeight - safe.top - safe.bottom;
    const s = Math.min(PORTRAIT_MAX_SCALE, width / PORTRAIT_MIN_WIDTH);
    // The middle piece shows as much as fits between the corners, centred on the New Skill socket.
    const gap = Math.min(VIEW_WIDTH - 2 * CORNER_WIDTH, Math.max(0, width / s - 2 * CORNER_WIDTH));
    const from = Math.min(VIEW_WIDTH - CORNER_WIDTH - gap, Math.max(CORNER_WIDTH, LEVEL_SOCKET_X - gap / 2));
    // The bars between the globes' bowls, no larger than the corners.
    const barsWidth = BARS.right - BARS.left;
    const bars = Math.min(s, (width - 2 * BOWL_WIDTH * s - 8) / barsWidth);
    const controlHeight = (VIEW_HEIGHT - 496) * s;
    // The bars' top, over the bottom edge; the belt's plaque sits on it.
    const beltBottom = (VIEW_HEIGHT - BARS.top) * (s + bars) + BELT_GAP;
    const panelScale = (title: number, tall = 432) =>
      Math.max(
        0.5,
        Math.min(
          Math.max(PORTRAIT_PANEL_SCALE, s),
          (width - 8) / 320,
          (height - PORTRAIT_TABS_HEIGHT - title - controlHeight - 8 - PORTRAIT_HINT_HEIGHT) / tall,
        ),
      );
    const vars: Record<string, string> = {
      '--pt-s': String(s),
      '--pt-ctrl-h': `${controlHeight}px`,
      '--pt-right-x': `${width - VIEW_WIDTH * s}px`,
      '--pt-mid-x': `${(CORNER_WIDTH - from) * s}px`,
      '--pt-mid-clip': `inset(496px ${VIEW_WIDTH - from - gap}px 0 ${from}px)`,
      '--pt-bars-s': String(bars),
      '--pt-bars-x': `${width / 2 - ((BARS.left + BARS.right) / 2) * bars}px`,
      '--pt-bars-y': `${(VIEW_HEIGHT - BARS.top) * s}px`,
      // The belt's plaque centred over the bars, at their scale; the globes' readouts and the skill popup above it.
      '--pt-belt-s': String(bars),
      '--pt-belt-x': `${width / 2 - ((BELT_PLAQUE.left + BELT_PLAQUE.right) / 2) * bars}px`,
      '--pt-belt-y': `${beltBottom - (VIEW_HEIGHT - BELT_PLAQUE.bottom) * bars}px`,
      '--pt-over-belt': `${Math.max(controlHeight, beltBottom + (BELT_PLAQUE.bottom - BELT_PLAQUE.top) * bars)}px`,
      '--pt-panel': String(panelScale(0)),
      // Charsi's trade window, with the hero's class over its panel (HOR-129).
      '--pt-panel-titled': String(panelScale(PORTRAIT_TITLE_HEIGHT)),
      // Its stash tab (HOR-145): the stash, STASH_MORE taller (HOR-6177), over the inventory panel cut down to its grid,
      // with the gap between them.
      '--pt-panel-stash': String(panelScale(PORTRAIT_TITLE_HEIGHT + 8, 432 + STASH_MORE + 432 - STASH_INVENTORY_TOP)),
    };
    for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
  }

  private buildControlPanel() {
    const panel = this.panel;
    const life = div('globe', 'd2-life');
    life.append(this.lifeFill);
    // Skills here never run out of mana: the blue globe is drawn full (style.css), and its hover says what mana does
    // instead (HOR-540). Experience is the bar's.
    const mana = div('globe', 'd2-mana');
    mana.append(this.manaFill);
    const xp = div('bar', 'd2-xp');
    xp.append(this.xpFill);
    const stamina = this.stamina;
    stamina.append(this.staminaFill);
    this.boons.append(this.boonsFill);
    this.hover(xp, () => this.xpLines());
    this.hover(this.boons, () => this.boonLines());
    // The set worn over the left skill button (HOR-8794): the inventory's tabs, its hover the set and the key.
    place(this.hudTabs, HUD_TABS);
    this.hudTabs.append(
      ...WEAPON_TABS.slice(0, 2).map(({ rect, set }) => {
        const tab = div('hud-tab');
        tab.dataset.set = String(set);
        tab.style.backgroundPosition = `-${rect[0]}px -${rect[1]}px`;
        return tab;
      }),
    );
    this.hover(this.hudTabs, () => [
      { text: this.hudSet === 2 ? 'Weapon set II' : 'Weapon set I', color: 'white' },
      { text: swapLine(), color: 'grey' },
    ]);
    // A click or tap swaps as W does (HOR-9423: a player playing with the mouse alone), pressed while held as the touch
    // toggle is.
    this.hudTabs.setAttribute('role', 'button');
    this.hudTabs.addEventListener('pointerdown', () => this.hudTabs.classList.add('pressed'));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) this.hudTabs.addEventListener(type, () => this.hudTabs.classList.remove('pressed'));
    this.hudTabs.addEventListener('click', () => this.onHudSwap?.());
    // A tap's box closes by itself too: nothing on the globe would close it.
    this.hover(mana, () => this.manaLines(), undefined, MANA_TAP_MS);
    const staminaLines = (): HoverLine[] =>
      this.portalTo
        ? [
            { text: `Walk into the portal to ${this.portalTo}`, color: 'white' },
            { text: 'It takes you when the bar runs out', color: 'grey' },
          ]
        : [
            { text: `${this.nextBoss} comes when the bar runs out`, color: 'white' },
            { text: 'Slay the act boss to reach the next act', color: 'grey' },
          ];
    this.hover(stamina, staminaLines);
    // Portrait: the two bars are one finger-sized target (style.css), with both boxes' lines.
    const barsTarget = div('', 'bars-target');
    this.hover(barsTarget, () => [...this.xpLines(), ...this.boonLines(), ...staminaLines()]);
    // The skill tree, as T and the mini panel's Skill Tree open it (Game.ts, with the run's class).
    for (const button of [this.leftSkill, this.rightSkill]) button.onclick = () => (this.miniActions ? this.miniActions.skills() : this.togglePopup());
    this.levelButton.title = 'New skill';
    // D2's New Stats: it opens the character screen, on its stats, to spend the points (HOR-389).
    this.pressable(this.statsButton, () => [{ text: 'New Stats', color: 'white' }], () => {
      this.pointsWaiting = true;
      this.miniActions?.character();
    });
    // As D2's: it opens the skill tree, which in portrait is the level-up screen's second tab.
    this.levelButton.onclick = () => this.showLevelUpTab('tree');
    // In groups the portrait layout moves apart (style.css); on a wide screen each spans the whole frame, so the
    // panel lays out as one piece. Each has the panel's art, shown by the left one alone outside portrait.
    const group = (id: string, ...nodes: HTMLElement[]) => {
      const node = div('ctrl-group', id);
      node.append(div('art'), ...nodes);
      return node;
    };
    const beltSlots = div('ctrl-group', 'belt-slots');
    beltSlots.append(...this.beltSlots);
    panel.append(
      barsTarget,
      group('ctrl-left', life, div('glass', 'life-glass'), this.leftSkill),
      group('ctrl-right', mana, div('glass', 'mana-glass'), this.rightSkill),
      group('ctrl-bars', xp, this.boons, stamina),
      group('ctrl-mid', this.levelButton, this.statsButton),
      // The belt's plaque of art, and its slots apart from it: portrait clips the plaque, and the slots' finger-sized
      // targets reach past it.
      group('ctrl-belt'),
      beltSlots,
      this.lifeLabel,
      this.manaLabel,
      this.buffRow,
      // After the buff row: it stands over it while that holds any, so the buffs, mostly long-lived, never move as a
      // debuff comes and goes (HOR-9438, style.css #debuffs).
      this.debuffRow,
      this.hudTabs,
      this.popup,
    );
    document.body.append(panel);
  }

  /**
   * The mini panel's Quest Log button flashes (HOR-1637), and its arrow with it while the panel is shut, until the log
   * is opened, as D2's does when a quest's entry is new.
   */
  flashQuests(on: boolean) {
    this.questsFlashing = on;
    this.questButton?.classList.toggle('flashing', on);
    this.miniToggle.classList.toggle('flashing', on && this.miniPanel.classList.contains('hidden'));
  }

  /** What the mini panel's Character, Inventory, Skill Tree, Automap, Quest Log and Game Menu buttons do (Game.ts). */
  bindMiniPanel(actions: MiniPanelActions) {
    this.miniActions = actions;
  }

  /**
   * D2's mini panel: the arrow button in the control panel's middle socket opens it and closes it, pointing up while
   * it's closed. Its buttons that mean something here (MINI_BUTTONS) do what their keys do, a hover box naming each
   * with its key as D2's does; Party shows greyed out until there's a mercenary, and Message Log, with no screen here, always.
   * Without the extracted art (an older extraction) neither shows.
   */
  private buildMiniPanel() {
    const art = this.ui.manifest.miniPanel;
    if (!art) return;
    const toggle = this.miniToggle;
    toggle.id = 'mini-toggle';
    toggle.className = 'd2-button';
    place(toggle, MINI_TOGGLE);
    const show = (open: boolean) => {
      this.miniPanel.classList.toggle('hidden', !open);
      toggle.style.setProperty('--up', url(art.toggle[open ? 2 : 0]));
      toggle.style.setProperty('--down', url(art.toggle[open ? 3 : 1] ?? art.toggle[open ? 2 : 0]));
      toggle.setAttribute('aria-label', open ? art.close : art.open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.classList.toggle('flashing', this.questsFlashing && !open);
    };
    show(false);
    this.pressable(
      toggle,
      () => [{ text: this.miniPanel.classList.contains('hidden') ? art.open : art.close, color: 'white' }],
      () => show(this.miniPanel.classList.contains('hidden')),
    );

    const panel = this.miniPanel;
    place(panel, [MINI_PANEL.x, MINI_PANEL.y, MINI_PANEL.width, MINI_PANEL.height]);
    panel.style.backgroundImage = url(art.panel);
    art.labels.forEach((label, i) => {
      const use = MINI_BUTTONS[i];
      const button = document.createElement(use ? 'button' : 'div');
      button.className = use ? 'd2-button' : 'd2-button unused';
      place(button, [MINI_PANEL.left + i * MINI_PANEL.step, MINI_PANEL.top, MINI_PANEL.size, MINI_PANEL.size]);
      button.style.setProperty('--up', url(art.buttons[2 * i]));
      button.style.setProperty('--down', url(art.buttons[2 * i + 1] ?? art.buttons[2 * i]));
      // D2 names some with their key already ("Game Menu (Esc)"): the name alone on a touch screen, else with the key.
      const name = label.replace(/ \(.*\)$/, '');
      button.setAttribute('aria-label', name);
      if (use) this.pressable(button, () => [{ text: use.key === 'Esc' ? (TOUCH ? name : `${name} (Esc)`) : withKey(name, use.key, TOUCH, tr), color: 'white' }], () => this.miniActions?.[use.action]());
      if (use?.action === 'quests') this.questButton = button;
      // Party lights only with a mercenary to show (partyReady).
      if (use?.action === 'party') {
        this.partyButton = button;
        button.classList.add('unused');
      }
      panel.append(button);
    });
    this.panel.append(panel, toggle);
  }

  /** Lights the mini panel's Party button while the hero has a mercenary whose panel it opens (HOR-1682), greys it without. */
  partyReady(ready: boolean) {
    if (this.partyButton && this.partyButton.classList.contains('unused') === ready) this.partyButton.classList.toggle('unused', !ready);
  }

  /** The summons' portraits' row length and the build strip beside or under them (cornerLayout, style.css body.strip-under). */
  private placeCorner(merc: boolean, pets: number, slots: number) {
    const { petCols, under, top } = cornerLayout(merc, pets, slots);
    const key = `${petCols}|${under}|${top}`;
    if (key === this.corner) return;
    this.corner = key;
    document.body.style.setProperty('--pet-cols', String(petCols));
    document.body.style.setProperty('--strip-top', `${top}px`);
    document.body.classList.toggle('strip-under', under);
  }

  /** What a right-click or a long press on a held skill's slot does: rests it, or takes it up again (HOR-373). */
  bindRest(toggle: (id: SkillId, gear: boolean) => void) {
    this.restSkill = toggle;
  }

  /** Skill modifiers (HOR-2581): the skill window shows the hero's points, and a click on a skill its options. */
  bindMods(handlers: ModHandlers) {
    this.mods = handlers;
  }

  /** D2's belt slots: a click, right-click or tap drinks from the column, and a mouse over one shows what's in it. */
  bindBelt(drink: (column: number) => void, icons: Partial<Record<FloorPickup, ItemIcon>>) {
    this.drinkFrom = drink;
    this.beltIcons = icons;
    this.beltKey = '';
  }

  private buildBelt() {
    this.beltSlots.forEach((slot, i) => {
      place(slot, [BELT_SLOTS.left + i * BELT_SLOTS.step, BELT_SLOTS.top, BELT_SLOTS.size, BELT_SLOTS.size]);
      // A finger drinks as it touches down, never on its click: a second finger's tap while the first steers is a
      // multi-touch gesture, which browsers give no click, so the belt drank only with the hero standing (HOR-3925). On
      // an empty column it says where a picked-up potion goes instead (HOR-2510).
      slot.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        e.preventDefault();
        if (this.last?.belt?.columns[i]?.length) return this.drinkFrom?.(i);
        const lines = this.beltLines(i);
        if (lines.length) this.showHover(slot, lines);
      });
      slot.onclick = () => {
        if (!this.touchPress) this.drinkFrom?.(i);
      };
      // A right-click drinks too, as D2's belt does, and never opens the browser's menu, which would take the keyboard
      // and the lift of the keys walking her (HOR-829).
      slot.oncontextmenu = (e) => {
        e.preventDefault();
        if (!this.touchPress) this.drinkFrom?.(i);
      };
      // A finger's tap drinks at once, so only a mouse gets the hover box.
      slot.addEventListener('pointerenter', (e) => {
        const lines = this.beltLines(i);
        if (e.pointerType !== 'touch' && lines.length) this.showHover(slot, lines);
      });
      slot.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'touch') this.hideHover();
      });
    });
  }

  private buildLevelUp() {
    const overlay = this.levelUpOverlay;
    const choose = div('choose');
    choose.append(...overlay.childNodes);
    const frame = div('frame');
    // Portrait shows the choices or the skill tree, a tab each (style.css hides the tabs elsewhere).
    const tabs = tabRow(
      [
        ['choose', 'Choose'],
        ['tree', 'Skill Tree'],
      ],
      (tab) => this.showLevelUpTab(tab as LevelUpTab),
    );
    frame.append(tabs, choose, div('border-right'), this.tree, this.heldPanel);
    overlay.append(frame);
    this.showLevelUpTab('choose');
    const title = overlay.querySelector('h2');
    if (title) this.print(title, title.textContent ?? '', 'font42', null, { shadow: true });
  }

  /**
   * The read-only skill tree's panel (HOR-1091): the tree on the right of D2's 800 × 600 frame, where the level-up
   * screen has it and D2's own skill tree panel opens. Its close button goes in the page's socket as each page is drawn
   * (renderTree, HOR-1153).
   */
  private buildTreePanel() {
    const frame = div('frame');
    this.treeClose = this.closeButton([TREE_CLOSE_X.sorceress[0], TREE_CLOSE_Y, 32, 32]);
    // Its own close, not the open screen's: the tree is no overlay.
    this.treeClose.onclick = () => {
      this.hideHover();
      if (this.miniActions) this.miniActions.skills();
      else this.togglePopup();
    };
    frame.append(div('border-right'), this.treeView);
    this.treePanel.append(frame);
    document.body.append(this.treePanel);
  }

  private buildCharacter() {
    const panels = el('character-panels');
    // Portrait shows one panel at a time, a tab each; Charsi's store takes the stats' tab in her trade window, beside
    // her gamble's (HOR-173) and the stash's (HOR-145). On a wide screen those three tabs alone show, over the panel
    // they swap.
    const tabs = tabRow(
      [
        ['stats', 'Character'],
        ['merc', 'Mercenary'],
        ['store', 'Charsi'],
        ['gamble', 'Gamble'],
        ['stash', 'Stash'],
        ['inventory', 'Inventory'],
        // A leaderboard run's hero's (HOR-2716): her skill tree.
        ['tree', 'Skill Tree'],
      ],
      (tab) => this.showCharacterTab(tab as CharacterTab),
    );
    panels.prepend(tabs, this.tradeHeading);
    panels.append(div('border-left'), div('border-right'));
    const inventory = el('inventory-panel');
    place(this.inventoryGold, GOLD_BOX);
    const hint = inventory.querySelector<HTMLElement>('.hint');
    if (hint) {
      place(hint, HINT_BOX);
      this.characterHint(hint, hint.textContent ?? '', false);
    }
    place(this.inventoryKeysNode, HINT_BOX);
    // The pad's cursor reaches it (padFocus.ts), and its virtual mouse shows the box as a mouse's does.
    this.inventoryKeysNode.dataset.pad = '';
    this.inventoryKeysNode.setAttribute('aria-label', 'Keys');
    const inventoryClose = this.closeButton(INVENTORY_CLOSE);
    inventoryClose.classList.add('inventory-close');
    inventory.append(this.inventoryGold, this.inventoryKeysNode, inventoryClose);
    const sort = this.sortStone(INVENTORY_SORT, 'Sort', 'inventory');
    sort.classList.add('inventory-sort');
    inventory.append(sort);
    // A leaderboard run's hero (HOR-2716): her tree beside her stats, in the inventory's place; its close back.
    this.inspectTreeClose = this.closeButton([TREE_CLOSE_X.sorceress[0], TREE_CLOSE_Y, 32, 32], 'Inventory');
    this.inspectTreeClose.onclick = (e) => {
      e.stopPropagation();
      this.showCharacterTab('inventory');
    };
    this.inspectTreeButton = this.textButton(INSPECT_TREE_BUTTON, 'Skill Tree', () => [{ text: withKey("This hero's skill tree", 'skills', TOUCH, tr), color: 'white' }], () => this.showCharacterTab('tree'));
    this.inspectTreeButton.classList.add('lb-tree-tab');
    inventory.append(this.inspectTreeButton);
    const mercButton = this.textButton(INSPECT_MERC_BUTTON, 'Mercenary', () => [{ text: withKey("This hero's mercenary", 'mercenary', TOUCH, tr), color: 'white' }], () => this.inspectMerc?.());
    mercButton.classList.add('lb-merc-tab');
    inventory.append(mercButton);
    panels.append(this.inspectTree);
    const grid = this.ui.manifest.inventory?.grid;
    if (grid) placeGrid(el('inventory'), grid);
    this.buildStash();
    this.buildCharms();
    this.buildWeaponTabs();
  }

  /**
   * The stash's panel (HOR-405): D2R's 10×10 tab on D2's store panel, the stash's name on its strip, and the close
   * button in its last socket. Its tabs and the note under the grid are drawn with each view (stashTabs).
   */
  private buildStash() {
    const panel = el('stash-panel');
    placeGrid(el('stash'), STASH_GRID);
    const title = div('box stash-title');
    place(title, STASH_TITLE);
    title.append(this.canvas('Stash', 'font16', 'white'));
    const blanks = STASH_SOCKETS.map((x) => {
      const blank = div('stash-blank');
      place(blank, [x, STASH_SOCKET_Y, 32, 32]);
      return blank;
    });
    const close = this.closeButton(STASH_CLOSE);
    close.classList.add('stash-close');
    panel.append(title, ...blanks, close);
  }

  /**
   * D2R's tabs along the stash's top (HOR-405): the hero's personal tab, then the three every hero shares and the Uniques
   * tab (HOR-846), each a stone in a gold frame labelled as D2's buttons are, as the paper doll's I and II: the open one
   * raised and lit (buysellbtn.dc6's blank button), the others sunk (the button pressed) and darker. A click or tap opens
   * one, an item in hand or not. What the open tab is for goes in the box under the grid; on the Uniques tab its search
   * goes there (character.ts), and how many of D2's uniques it keeps on the stone beside the blank sockets. Over the
   * sockets, on every tab, the Collect button (HOR-3896, `collect`), in one gold frame (HOR-4800): every unique, set
   * item and runeword the Uniques tab lacks into it, greyed while there's none to put in.
   */
  stashTabs(node: HTMLElement, stash: StashView, open: (tab: StashPage) => void, collect?: () => void, sets?: GearSetButtons, collectGems?: () => void) {
    this.recycleTexts(node, () => this.drawStashTabs(node, stash, open, collect, sets, collectGems));
  }

  private drawStashTabs(node: HTMLElement, stash: StashView, open: (tab: StashPage) => void, collect?: () => void, sets?: GearSetButtons, collectGems?: () => void) {
    const tabs = STASH_TAB_RECTS;
    const buttons = STASH_PAGES.map((tab, i) => {
      const button = document.createElement('button');
      const shown = tab === stash.open;
      button.className = shown ? 'stash-tab open' : 'stash-tab';
      button.dataset.stashTab = tab;
      place(button, [tabs[i].x, STASH_TAB_Y, tabs[i].width, STASH_TAB_HEIGHT]);
      const text = STASH_TAB_LABELS[tab];
      const font = this.ui.fonts.font16 && this.ui.fonts.font16.width(text) > tabs[i].width - 6 ? 'font8' : 'font16';
      const label = div('box');
      label.append(this.canvas(text, font, shown ? 'white' : 'grey', { shadow: true }));
      button.append(label);
      button.setAttribute('aria-label', text);
      button.setAttribute('aria-pressed', String(shown));
      button.onclick = (e) => {
        e.stopPropagation();
        this.hideHover();
        open(tab);
      };
      return button;
    });
    const uniques = stash.open === 'uniques';
    const note = div('box stash-note');
    place(note, uniques ? UNIQUES_COUNT : STASH_NOTE);
    if (uniques) note.append(this.canvas(uniquesCount(stash.uniques.size), 'font16', 'gold', { shadow: true }));
    else {
      const page = stashNotePage(stash.open);
      const words = STASH_TAB_NOTES[page === 'uniques' ? 'shared' : page];
      const font = this.ui.fonts.font16 && this.ui.fonts.font16.width(words) > STASH_NOTE[2] ? 'font8' : 'font16';
      note.append(this.canvas(words, font, 'grey'));
    }
    const choice = stashCollectChoice(stash);
    const lines = (): HoverLine[] => [
      { text: choice.buttonLine, color: 'white' },
      { text: choice.line, color: 'grey' },
    ];
    const action = choice.gemsTab ? collectGems : collect;
    const button = action ? this.textButton(uniques ? STASH_COLLECT_FULL : STASH_COLLECT, choice.label, lines, action, choice.tapAgain) : null;
    button?.classList.add('stash-collect');
    button?.classList.toggle('greyed', choice.greyed);
    const frame = div('stash-collect-frame');
    place(frame, uniques ? STASH_COLLECT_FULL_FRAME : STASH_COLLECT_FRAME);
    const sort = uniques ? null : this.sortStone(STASH_SORT, 'Sort', stash.open as GridName);
    sort?.classList.add('stash-sort');
    const sortFrame = sort ? div('stash-collect-frame') : null;
    if (sortFrame) {
      sortFrame.classList.add('stash-sort-frame');
      place(sortFrame, [STASH_SORT[0] - 3, STASH_SORT[1] - 3, STASH_SORT[2] + 6, STASH_SORT[3] + 6]);
    }
    node.replaceChildren(
      ...buttons,
      note,
      ...(button ? [frame, button] : []),
      ...(sort && sortFrame ? [sortFrame, sort] : []),
      ...(uniques ? [] : this.gearSetButtons(stash, sets)),
    );
  }

  /**
   * The gear sets' buttons (HOR-8608, gearSets.ts) on the stash's stone, each its number on D2's blank button in a
   * socket's frame: a click (a finger's second tap) wears a saved set, or saves what she wears in an empty one; a
   * right-click, or a finger's hold, saves over it. An empty one is greyed. Its hover box says which and what it does.
   */
  private gearSetButtons(stash: StashView, sets?: GearSetButtons): HTMLElement[] {
    if (!sets || !stash.gearSets) return [];
    return stash.gearSets.flatMap((count, i) => {
      const rect: Rect = [GEAR_SET_X[i], STASH_SOCKET_Y, GEAR_SET_SIZE.width, GEAR_SET_SIZE.height];
      const lines = (): HoverLine[] =>
        count === null
          ? [{ text: gearSetName(i + 1), color: 'white' }, { text: GEAR_SET_EMPTY, color: 'grey' }, { text: GEAR_SET_FILL, color: 'grey' }]
          : [{ text: gearSetName(i + 1), color: 'white' }, { text: gearSetCount(count), color: 'grey' }, { text: GEAR_SET_WEAR, color: 'grey' }, { text: GEAR_SET_KEEP, color: 'grey' }];
      const button = this.textButton(rect, String(i + 1), lines, () => (count === null ? sets.save(i) : sets.wear(i)), TOUCH ? (count === null ? GEAR_SET_FILL : GEAR_SET_WEAR) : undefined);
      button.classList.add('gear-set');
      button.classList.toggle('greyed', count === null);
      button.setAttribute('aria-label', gearSetName(i + 1));
      if (count !== null) this.holdToSave(button, () => sets.save(i));
      const frame = div('stash-collect-frame');
      place(frame, [rect[0] - 3, rect[1] - 3, rect[2] + 6, rect[3] + 6]);
      return [frame, button];
    });
  }

  /** A right-click, or a finger's long press, on `button` runs `save` (HOR-8608) and nothing else, as a held skill's rest does. */
  private holdToSave(button: HTMLElement, save: () => void) {
    let timer = 0;
    let held = false;
    button.addEventListener('pointerdown', (e) => {
      held = false;
      if (e.pointerType !== 'touch') return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        held = true;
        this.hideHover();
        save();
      }, REST_HOLD_MS);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) button.addEventListener(end, () => clearTimeout(timer));
    button.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.touchPress || held) return;
      this.hideHover();
      save();
    });
    button.addEventListener(
      'click',
      (e) => {
        if (!held) return;
        held = false;
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  /**
   * The keys in the inventory's corner right of the gold (HOR-6490, pandemonium.ts keyRow): D2's key art at ¾ in Terror,
   * Hate and Destruction's order, each with its count in a stack's white digits, dark while none is held; its hover box
   * (a mouse's, a finger's tap, the pad's focus) who drops each where, what a set opens, and the organs once one is held.
   * `art` is an item's code's picture. Null hides it: before the class's Terror tiers are open, and on an inspected hero.
   *
   * With `essences` (HOR-8315, essences.ts essenceRow), the four essences' counts beside them, the keys packed left and
   * the essences in a 2×2 block right (ESSENCE_SIZE), each D2's own picture (`itemArt`) with its count, dark while none
   * is held, its own hover box its item box. Larzuk's Essence clicked (a finger's second tap) lifts one to use (`lift`).
   */
  inventoryKeys(row: KeyRow | null, art: (code: string) => ItemIcon | null, essences: EssenceCount[] | null = null, itemArt?: (item: Item) => ItemIcon | null, lift?: (stack: Item) => void) {
    const node = this.inventoryKeysNode;
    node.classList.toggle('hidden', !row);
    if (!row) return node.replaceChildren();
    const packed = !!essences?.length;
    const gap = packed ? 1 : KEY_GAP;
    const width = 3 * KEY_SIZE.width + 2 * gap;
    const left = packed ? 0 : Math.round((HINT_BOX[2] - width) / 2);
    const top = Math.round((HINT_BOX[3] - KEY_SIZE.height) / 2);
    const picture = (icon: ItemIcon | null | undefined, size: { width: number; height: number }) => {
      if (!icon) return [];
      const img = document.createElement('img');
      img.src = icon.url;
      img.width = size.width;
      img.height = size.height;
      img.alt = '';
      img.draggable = false;
      return [img];
    };
    const digits = (count: number) => {
      const out = div('stack-count');
      out.textContent = String(count);
      return out;
    };
    const keys = row.keys.map(({ code, count }, i) => {
      const key = div(`inv-key${count > 0 ? '' : ' none'}`);
      place(key, [left + i * (KEY_SIZE.width + gap), top, KEY_SIZE.width, KEY_SIZE.height]);
      key.append(...picture(art(code), KEY_SIZE), digits(count));
      return key;
    });
    for (const line of row.lines) for (const icon of line.icons ?? []) {
      const picture = art(icon.code);
      if (picture) this.keyArt.set(icon.code, picture);
    }
    if (!packed) {
      node.replaceChildren(...keys);
      this.hover(node, () => row.lines);
      return;
    }
    // The keys' own box over their part of the corner, the essences' each over its own.
    const keysBox = div('inv-keys-box');
    place(keysBox, [0, 0, width, HINT_BOX[3]]);
    keysBox.append(...keys);
    this.hover(keysBox, () => row.lines);
    const x0 = width + 1;
    const cells = essences!.map((essence, i) => {
      const cell = div(`inv-key inv-essence${essence.count > 0 ? '' : ' none'}`);
      place(cell, [x0 + (i % 2) * (ESSENCE_SIZE + 1), Math.round((HINT_BOX[3] - 2 * ESSENCE_SIZE - 1) / 2) + Math.floor(i / 2) * (ESSENCE_SIZE + 1), ESSENCE_SIZE, ESSENCE_SIZE]);
      cell.append(...picture(itemArt?.(essence.item), { width: ESSENCE_SIZE, height: ESSENCE_SIZE }), digits(essence.count));
      cell.dataset.pad = '';
      cell.setAttribute('aria-label', essence.base);
      const stack = essence.stack;
      const usable = !!lift && !!stack && isLarzuk(stack);
      // Larzuk's box says how it's used (items.ts ESSENCE_USE): a finger's second tap clicks it.
      this.hover(cell, () => essence.lines);
      if (usable) {
        const use = (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
          this.hideHover();
          lift!(stack!);
        };
        cell.addEventListener('click', use);
        cell.addEventListener('contextmenu', use);
      }
      return cell;
    });
    node.replaceChildren(keysBox, ...cells);
  }

  /**
   * A panel's close button in its socket: D2's, pressed while held, and a click or tap closes the screen as Esc does.
   * Its hover box is a mouse's only, so one tap closes. Without the button art, an X drawn in CSS.
   */
  closeButton(socket: Rect, label = 'Close') {
    const files = this.ui.manifest.storeButtons ?? [];
    const close = document.createElement('button');
    close.className = 'store-button panel-close';
    place(close, socket);
    if (files[CLOSE_BUTTON]) {
      close.style.setProperty('--up', url(files[CLOSE_BUTTON]));
      close.style.setProperty('--down', url(files[CLOSE_BUTTON + 1] ?? files[CLOSE_BUTTON]));
    } else {
      close.classList.add('no-art');
      close.textContent = '×';
    }
    close.setAttribute('aria-label', label);
    this.pressable(close, () => [{ text: TOUCH ? label : `${label} (Esc)`, color: 'white' }], () => this.onPanelClose?.());
    return close;
  }

  /**
   * D2's check in `socket` (HOR-6256, Charsi's anvil): buysellbtn.dc6's ✓, pressed while held, its hover box `lines`,
   * `action` on a click or tap. A plain ✓ without the button art (an older extraction).
   */
  checkButton(socket: Rect, lines: () => HoverLine[], action: () => void) {
    const files = this.ui.manifest.storeButtons ?? [];
    const button = document.createElement('button');
    button.className = 'store-button';
    place(button, socket);
    if (files[CHECK_BUTTON]) {
      button.style.setProperty('--up', url(files[CHECK_BUTTON]));
      button.style.setProperty('--down', url(files[CHECK_BUTTON + 1] ?? files[CHECK_BUTTON]));
    } else {
      button.classList.add('no-art');
      button.textContent = '✓';
    }
    this.pressable(button, lines, action);
    return button;
  }

  /**
   * D2's page arrow in `socket` (HOR-1333, the waypoint's replay panel): buysellbtn.dc6's left or right arrow, pressed
   * while held, its hover box `label` a mouse's only; `shut` greys it, where there's no page that way. Null without the
   * button art (an older extraction).
   */
  pageButton(socket: Rect, way: 'left' | 'right', label: string, shut: boolean, action: () => void) {
    const files = this.ui.manifest.storeButtons ?? [];
    const frame = way === 'left' ? PAGE_LEFT : PAGE_RIGHT;
    if (!files[frame]) return null;
    const button = document.createElement('button');
    button.classList.add('store-button', 'page-arrow');
    button.classList.toggle('greyed', shut);
    place(button, socket);
    button.style.setProperty('--up', url(files[frame]));
    button.style.setProperty('--down', url(files[frame + 1] ?? files[frame]));
    button.setAttribute('aria-label', label);
    button.disabled = shut;
    this.pressable(button, () => [{ text: label, color: 'white' }], () => !shut && action());
    return button;
  }

  /**
   * D2's medium stone button (mediumbuttonblank.dc6) cut to `socket`, its label in the dark grey Exocet of D2's own
   * buttons, pressed while held; `lines` is its hover box, a mouse's only, so one tap acts. With `tapAgain`, a finger's
   * first tap shows the box with it under the lines, and only a second acts (hover): for a button whose one tap does
   * much at once (the stash's Collect, HOR-4615).
   */
  textButton(socket: Rect, label: string, lines: () => HoverLine[], action: () => void, tapAgain?: string) {
    const button = document.createElement('button');
    button.className = 'd2-text-button';
    place(button, socket);
    const font = this.ui.fonts.fontexocet10;
    const text = font?.canvas(label.toUpperCase(), { color: BUTTON_LABEL });
    // A label wider than the stone ("Resurrect" on the store's, HOR-1687) is drawn narrower to fit inside its frame.
    const room = socket[2] - 10;
    if (text && text.width > room) text.style.width = `${room}px`;
    button.append(text ?? label);
    button.setAttribute('aria-label', label);
    this.pressable(button, lines, action, tapAgain);
    return button;
  }

  /**
   * A button's D2 behaviour: its hover box for a mouse, its pressed frame while held, and `action` on a click or tap;
   * with `tapAgain`, on a finger's second tap, the first showing the box (hover).
   */
  private pressable(button: HTMLElement, lines: () => HoverLine[], action: () => void, tapAgain?: string) {
    if (tapAgain) this.hover(button, lines, tapAgain);
    else {
      button.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'touch') this.showHover(button, lines());
      });
      button.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'touch') this.hideHover();
      });
    }
    // The pressed frame while held, a finger's too (mobile browsers hold back :active on a touch).
    button.addEventListener('pointerdown', () => button.classList.add('pressed'));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => button.classList.remove('pressed'));
    button.onclick = () => {
      this.hideHover();
      action();
    };
  }

  /** Which of the level-up screen's tabs shows in portrait. */
  private showLevelUpTab(tab: LevelUpTab) {
    this.hideHover();
    setTab(this.levelUpOverlay, tab);
    // The cards' column only has a size once it shows.
    if (tab === 'choose' && !this.levelUpOverlay.classList.contains('hidden')) this.fitChoices();
  }

  /** Which of the character screen's panels shows in portrait, and on a wide screen which of Charsi's three tabs does. */
  private showCharacterTab(tab: CharacterTab) {
    this.hideHover();
    this.tooltip.classList.add('hidden');
    setTab(el('character'), tab);
    this.onCharacterTab?.(tab);
  }

  // --- The belt ---

  /** Each column's bottom potion in its slot, with how many the column holds when there's more than one. */
  private updateBelt(belt: Belt | null, shut: boolean) {
    // Akara's Healing Potion's picture is its grade's on the run's difficulty (HOR-3298).
    const grade = this.last?.bought?.name ?? '';
    const key = (belt ? belt.columns.map((column) => column.join(',')).join('|') : '') + (shut ? '|shut' : '') + grade;
    if (key === this.beltKey) return;
    this.beltKey = key;
    this.beltSlots.forEach((slot, i) => {
      const column = belt?.columns[i] ?? [];
      const nodes: HTMLElement[] = [];
      if (column.length > 0) {
        const icon = div('belt-icon');
        const { url, filter } = this.beltIcon(column[0], grade);
        icon.style.backgroundImage = `url("${url}")`;
        if (filter) icon.style.filter = filter;
        nodes.push(icon);
      }
      if (column.length > 1) {
        const count = div('belt-count');
        count.append(this.canvas(String(column.length), 'font16', 'white', { shadow: true }));
        nodes.push(count);
      }
      slot.replaceChildren(...nodes);
      slot.classList.toggle('full', column.length > 0);
      // A Terror tier's No Potions in the Belt (HOR-1463): drawn shut, its potions greyed, as D2 greys what can't be used.
      slot.classList.toggle('shut', shut);
      // A column drunk dry under the pointer takes its box with it.
      if (this.hoverAnchor === slot) {
        const lines = this.beltLines(i);
        if (lines.length) this.showHover(slot, lines);
        else this.hideHover();
      }
    });
  }

  /**
   * A belt column's picture: a found potion's, the floor's; Akara's (HOR-3298) her own from the Interface part, else a
   * found healing potion's for her Healing Potion and the potion's tinted for the others. A mana potion (HOR-5265) without
   * its own art, from an extraction before it, is the rejuvenation's turned blue.
   */
  private beltIcon(kind: BeltPotion, grade: string): { url: string; filter?: string } {
    if (kind === 'potion' || kind === 'rejuvenation') return { url: this.beltIcons[kind]?.url ?? asset(this.ui.manifest.itemIcons.potion ?? '') };
    if (kind === 'mana') {
      const own = this.beltIcons.mana?.url;
      return own ? { url: own } : { url: this.beltIcons.rejuvenation?.url ?? asset(this.ui.manifest.itemIcons.potion ?? ''), filter: 'hue-rotate(-60deg)' };
    }
    const picture = potionPicture(this.ui.manifest, kind, grade);
    if (kind === 'healing' && picture?.filter && this.beltIcons.potion) return { url: this.beltIcons.potion.url };
    return picture ? { url: asset(picture.file), ...(picture.filter && { filter: picture.filter }) } : { url: '' };
  }

  private beltLines(column: number): HoverLine[] {
    const healing = this.last?.healing ?? HEALING_POTIONS[0];
    return beltLines(this.last?.belt?.columns[column] ?? [], healing, column, !!this.last?.beltShut, this.last?.bought ?? healing, this.last?.manaPotion);
  }

  // --- Skill buttons, popup and the top-left strip ---

  private updateLoadout(loadout: LoadoutSlot[], gear: readonly GearCastView[]) {
    const skills = loadout.filter((slot) => slot.kind === 'skill');
    // Like D2: Attack on both until the first skill (HOR-420), then Attack on the left until there's a second one, the
    // first skill after it; the newest on the right.
    const left = skills.length > 1 ? skills[0] : null;
    const right = skills.at(-1) ?? null;
    const key =
      `${this.last?.slots?.skills}/${this.last?.slots?.passives}|` +
      loadout.map((slot) => `${slot.id}:${slot.level}:${slot.bonus}:${slot.kind === 'skill' ? `${evolutionKey(slot.evolution)}:${slot.rested ? 'rest' : ''}` : slot.terror ? 'terror' : ''}`).join('|') +
      `|gear|${gear.map((g) => `${g.id}:${g.level}:${g.bonus}:${g.rested ? 'rest' : ''}`).join('|')}`;
    if (key !== this.loadoutKey) {
      this.loadoutKey = key;
      this.setSkillButton(this.leftSkill, left);
      this.setSkillButton(this.rightSkill, right);
      // The build's slots in two rows, as the level-up screen shows them: skills, then passives, the empty ones too.
      // Then what her gear casts on its own, once it casts anything (HOR-4539).
      this.strip.replaceChildren(this.slotRow(loadout, 'skill'), this.slotRow(loadout, 'passive'), ...this.gearRow(gear));
      if (this.popupOpen) {
        this.renderPopup();
        this.renderTreeView(Number(this.treeView.dataset.page) || 1);
      }
      if (this.offer && !this.offer.held && !this.levelUpOverlay.classList.contains('hidden')) {
        this.renderTree(this.offer.views, this.offer.choose, Number(this.tree.dataset.page) || 1);
      }
    }
    setShutter(this.leftSkill, left?.cooldown ?? 0);
    setShutter(this.rightSkill, right?.cooldown ?? 0);
  }

  /**
   * The skills her gear casts on its own (HOR-4539), Enigma's Teleport, a charge's: none while there are none, each
   * framed in D2's magic blue as an item's, and rested as her own skills are (a right-click, a long press). They wrap at
   * the skill row's width, as many a row as it has slots (five where a continued run's ten go in two rows, half of seven
   * or more beside the tree, HOR-4727): a body armour,
   * a helm, two weapons and two rings can bring nine, which in one line reached the clock past a mercenary's portrait.
   */
  private gearRow(gear: readonly GearCastView[]): HTMLElement[] {
    if (!gear.length) return [];
    const slots = this.last?.slots?.skills ?? MAX_SKILLS;
    const node = rowNode('slot-row gear-row', slots);
    node.style.setProperty('--cols', String(slots));
    for (const cast of gear) {
      const slot = div('slot from-gear');
      const icon = this.icon(cast.id);
      const level = div('level');
      const shown = gearCastShown(cast);
      level.append(this.canvas(String(shown.level + shown.bonus), 'font16', shown.bonus ? 'blue' : 'white', { shadow: true }));
      slot.dataset.gear = cast.id;
      slot.classList.toggle('rested', cast.rested);
      slot.append(icon, level, ...restMark(cast.rested));
      this.restable(slot, cast.id, true);
      this.hover(slot, () => this.gearLines(cast));
      node.append(slot);
    }
    return [node];
  }

  /**
   * A gear skill's box (HOR-4539): its name, its level, that the gear casts it, what it does, D2's damage lines as the
   * gear casts it for her (HOR-8761, as her own skills' hovers have them), and how to rest it.
   */
  private gearLines(cast: GearCastView): HoverLine[] {
    const def = SKILLS[cast.id];
    const shown = gearCastShown(cast);
    const rest = cast.rested ? (TOUCH ? 'Rested: hold to take it up again' : 'Rested: right-click to take it up again') : TOUCH ? 'Hold to rest it' : 'Right-click to rest it';
    return [
      { text: def.name, color: 'blue' },
      { text: `Level ${shown.level}${shown.bonus ? ` (+${shown.bonus} from gear)` : ''}`, color: 'white' },
      { text: 'Cast by your gear', color: 'blue' },
      { text: shown.about, color: 'white' },
      ...damageLines(this.last?.gearDamage?.(cast) ?? null),
      { text: rest, color: 'grey' },
    ];
  }

  /**
   * A D2 hover box over `node` whose click must stay one (HOR-8824: a boon card picks on its first tap): a mouse's as
   * `hover`'s, a finger's on a long press, as a held skill's rest is, its lift's click going nowhere.
   */
  private holdHover(node: HTMLElement, lines: () => HoverLine[]) {
    const show = () => {
      this.showHover(node, lines());
      this.hoverBox.classList.add('solid');
      this.besideHover(node);
    };
    node.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') show();
    });
    node.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hideHover();
    });
    let timer = 0;
    let held = false;
    node.addEventListener('pointerdown', (e) => {
      held = false;
      if (e.pointerType !== 'touch') return;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        held = true;
        show();
      }, REST_HOLD_MS);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) node.addEventListener(end, () => clearTimeout(timer));
    // A finger's long press fires the browser's menu too on some phones.
    node.addEventListener('contextmenu', (e) => e.preventDefault());
    node.addEventListener(
      'click',
      (e) => {
        if (!held) return;
        held = false;
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  /**
   * A boon card's box out of the cards' way (HOR-8824): on a wide screen at the card's right, over the boons' panel
   * beside the cards, its top level with the card's; upright, under the cards' buttons, over the field above the control
   * panel. Left where showHover put it when there's no room there, and on a phone held sideways.
   */
  private besideHover(anchor: HTMLElement) {
    const node = this.hoverBox;
    const { width, height } = node.getBoundingClientRect();
    if (isPortrait()) {
      const buttons = this.levelUpOverlay.querySelector<HTMLElement>('.actions')?.getBoundingClientRect();
      const safe = safeArea();
      const floor = innerHeight - safe.bottom - this.overBelt() - PORTRAIT_READOUT_HEIGHT;
      if (!buttons || buttons.bottom + HOVER_GAP + height > floor) return;
      node.classList.add('below');
      node.style.left = `${Math.max(safe.left + HOVER_EDGE + width / 2, Math.min(innerWidth - safe.right - HOVER_EDGE - width / 2, innerWidth / 2))}px`;
      node.style.top = `${buttons.bottom + HOVER_GAP}px`;
      return;
    }
    if (isSidewaysPhone()) return;
    const box = anchor.getBoundingClientRect();
    const gap = 4;
    if (box.right + gap + width > innerWidth - HOVER_EDGE) return;
    node.classList.add('below');
    node.style.left = `${box.right + gap + width / 2}px`;
    node.style.top = `${Math.max(HOVER_EDGE, Math.min(box.top, innerHeight - HOVER_EDGE - height))}px`;
  }

  private setSkillButton(button: HTMLElement, slot: LoadoutSlot | null) {
    const icon = slot ? this.icon(slot.id) : skillIcon(this.ui, 'Attack');
    const rested = slot?.kind === 'skill' && !!slot.rested;
    button.classList.toggle('rested', rested);
    button.replaceChildren(icon, div('shutter'), ...restMark(rested));
    const every = TOUCH ? 'Tap again for the skill tree' : withKey('Click for the skill tree', 'skills', false, tr);
    this.hover(button, () => (slot ? this.slotLines(slot) : [{ text: 'Attack', color: 'white' }, { text: every, color: 'grey' }]));
  }

  private renderPopup() {
    const loadout = this.last?.loadout ?? [];
    const ask = this.treeChoice && this.treeAsk;
    const line = ask ? [div('tree-ask')] : [];
    if (ask) line[0].append(this.canvas(ask.text, 'font16', ask.refused ? 'red' : 'gold', { maxWidth: TREE_ASK_WIDTH, shadow: true }));
    // Her gear's skills over them (HOR-4539): upright, where the strip takes no touches, this is where a finger rests one.
    this.popup.replaceChildren(...line, ...this.gearRow(this.last?.gearCasts ?? []), this.slotRow(loadout, 'passive'), this.slotRow(loadout, 'skill'));
    this.fitTree();
  }

  /**
   * Upright, the skill tree's panel stands above the popup's rows of the build's slots (HOR-3738): on a 667 px phone
   * they lay over the tree's lower half and its third tab, so that tree couldn't be shown, nor taken with a Book of
   * Skill. The tree shrinks to the room above them (style.css `--pt-tree`), never past the panels' scale nor below half.
   */
  private fitTree() {
    const root = document.documentElement.style;
    if (!isPortrait() || !this.popupOpen) return root.removeProperty('--pt-tree');
    const most = parseFloat(root.getPropertyValue('--pt-panel')) || 1;
    // Under the frame's top padding, and a gap over the rows.
    const room = screenRect(this.popup).top - safeArea().top - 16;
    root.setProperty('--pt-tree', String(Math.max(0.5, Math.min(most, room / 432))));
  }

  /** A row of the build's skill or passive slots: each held one's icon and level, then the free ones empty (HOR-352). */
  private slotRow(loadout: LoadoutSlot[], kind: LoadoutSlot['kind']) {
    const slots = kind === 'skill' ? (this.last?.slots?.skills ?? MAX_SKILLS) : (this.last?.slots?.passives ?? MAX_PASSIVES);
    // A continued run's 10 (HOR-375) in two rows of five on a wide screen's strip, clear of the act's line (style.css).
    const node = rowNode('slot-row', slots);
    const held = loadout.filter((slot) => slot.kind === kind);
    node.append(...held.map((slot) => this.slotIcon(slot)));
    for (let i = held.length; i < slots; i++) {
      const empty = div('slot empty-slot');
      this.hover(empty, () => [{ text: kind === 'skill' ? 'Empty skill slot' : 'Empty passive slot', color: kind === 'skill' ? 'blue' : 'yellow' }]);
      node.append(empty);
    }
    return node;
  }

  private slotIcon(slot: LoadoutSlot) {
    const node = div('slot');
    const level = div('level');
    const evolved = slot.kind === 'skill' && SKILLS[slot.id].evolved;
    // One a chest will evolve wears its level in gold, and a gold edge (HOR-167).
    const ready = isReady(slot);
    node.classList.toggle('ready', ready);
    level.append(this.canvas(evolved ? '*' : String(slot.level + slot.bonus), 'font16', ready ? 'gold' : slot.bonus ? 'blue' : 'white', { shadow: true }));
    node.append(this.icon(slot.id), level, ...this.catalystBadge(slot.kind === 'skill' ? slot.catalyst : null));
    if (slot.kind === 'skill') {
      node.dataset.skill = slot.id;
      node.classList.toggle('pad-picked', slot.id === this.picked);
      node.classList.toggle('rested', !!slot.rested);
      node.append(...restMark(!!slot.rested));
      // Before the hover's, so a long press doesn't also tap its box up.
      this.restable(node, slot.id);
    }
    this.hover(node, () => this.slotLines(slot, true));
    return node;
  }

  /** The held skill the pad has picked to rest (HOR-511), framed in gold on the strip and the skill list; null for none. */
  pickSlot(id: SkillId | null) {
    if (id === this.picked) return;
    this.picked = id;
    for (const node of document.querySelectorAll<HTMLElement>('.slot[data-skill]')) node.classList.toggle('pad-picked', node.dataset.skill === id);
  }

  /**
   * A held skill's slot rests it, or takes it up again (HOR-373): a right-click, as D2's right button picks a skill, or a
   * finger's long press (as the character screen's hold equips). The press that rests it does nothing else.
   */
  private restable(node: HTMLElement, id: SkillId, gear = false) {
    let timer = 0;
    const cancel = () => clearTimeout(timer);
    node.addEventListener('pointerdown', (e) => {
      this.restHeld = false;
      if (e.pointerType !== 'touch') return;
      cancel();
      timer = window.setTimeout(() => {
        this.restHeld = true;
        this.hideHover();
        this.restSkill?.(id, gear);
      }, REST_HOLD_MS);
    });
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) node.addEventListener(end, cancel);
    // A finger's long press fires the browser's menu too on some phones: it was the hold's.
    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.touchPress) return;
      this.hideHover();
      this.restSkill?.(id, gear);
    });
    node.addEventListener(
      'click',
      (e) => {
        if (!this.restHeld) return;
        this.restHeld = false;
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  /**
   * A held skill's evolution at a glance (HOR-354): its catalyst passive's icon in the corner, dark while the build
   * lacks it and lit once held, so the passive row shows the pair. The hover box still says what else it waits on.
   */
  private catalystBadge(catalyst: Catalyst | null | undefined): HTMLElement[] {
    if (!catalyst) return [];
    const badge = div(catalyst.held ? 'catalyst' : 'catalyst missing');
    badge.append(this.icon(catalyst.id));
    return [badge];
  }

  // --- The skill tree ---

  private renderTree(views: ChoiceView[], choose: (index: number) => void, page: number, tree = this.tree, points = this.treePoints, build: TreeBuild | null = null) {
    this.hideHover();
    tree.dataset.page = String(page);
    const kit = build?.kit ?? this.treeKit;
    const art = kit ? this.ui.manifest.classTrees?.[kit.id] : undefined;
    const tabs = div('tree-tabs');
    const back = div('tree-back');
    if (art) {
      tabs.style.backgroundImage = url(art.tabs);
      back.style.backgroundImage = url(art.pages[page - 1]);
    }
    const nodes: HTMLElement[] = [tabs, back];
    // A Book of Skill being read: the tree shown is taken by its tab's second click, or a click on one of its skills.
    const choice = tree === this.treeView ? this.treeChoice : null;
    const takeShown = () => {
      if (!choice) return;
      if (choice.taken.includes(page)) return choice.refuse();
      this.treeChoice = null;
      this.togglePopup();
      choice.pick(page);
    };

    for (const tab of TABS) {
      const node = div(tab.page === page ? 'tree-tab open' : 'tree-tab');
      node.style.top = `${tab.top}px`;
      const label = art?.labels[tab.page - 1] ?? (kit ? CLASS_TREES[kit.id].trees[tab.page - 1].name : '');
      const taken = !!choice?.taken.includes(tab.page);
      node.append(this.canvas(label, 'font16', taken ? 'red' : tab.page === page ? 'white' : 'grey'));
      node.onclick = () => {
        if (choice && tab.page === page) return takeShown();
        this.renderTree(views, choose, tab.page, tree, points, build);
      };
      nodes.push(node);
    }
    nodes.push(points);
    // Skill modifiers (HOR-2581): only on the read-only tree, and not while a Book of Skill asks for a tree.
    // Not on another hero's tree (HOR-2716, `build`): the points and options are the player's own.
    const mods = tree === this.treeView && !this.treeChoice && !build ? this.mods : null;
    const modPoints = mods?.points();
    if (mods && modPoints && modPoints.total > 0) {
      // In the frame round her level, where D2 says "Skill Choices Remaining": a gold tag, and the points free in a box
      // cut from the art's own round her level (style.css .mod-box), so the two match.
      const box = div('mod-points');
      const count = div('mod-box');
      if (art) count.style.backgroundImage = url(art.tabs);
      count.append(this.canvas(String(modPoints.free), 'font16', modPoints.free > 0 ? 'gold' : 'white'));
      box.append(this.canvas('Modifiers', 'font8', 'gold'), count);
      this.hover(box, () => [
        { text: 'Skill Modifier Points', color: 'gold' },
        { text: `${modPoints.free} free of ${modPoints.total}`, color: 'white' },
        { text: TOUCH ? 'Tap a skill to turn on one of its options' : 'Click a skill to turn on one of its options', color: 'grey' },
        { text: 'A Horadric Codex gives one more', color: 'grey' },
      ]);
      nodes.push(box);
    }

    const loadout = build ? build.loadout : (this.last?.loadout ?? []);
    // The wishlist (QoL suite #9): stars on the read-only tree, and Clear stars in its header while any are lit.
    const wishCls = build ? null : this.last?.cls;
    const wish = wishCls ? loadWishlist(wishCls) : new Set<string>();
    if (wish.size > 0 && !choice) {
      const clear = this.textButton([232, 68, 84, 24], 'Clear stars', () => [{ text: 'Clear stars', color: 'white' }], () => {
        if (wishCls) clearWishlist(wishCls);
        this.renderTree(views, choose, page, tree, points, build);
      });
      clear.classList.add('tree-clear');
      nodes.push(clear);
    }
    // What she has banished (HOR-4139): a red X on its icon and a line in its hover, saying how long it holds: an
    // evolution banished in a re-draft until her next re-draft (HOR-4849), any other until the run ends or goes on past
    // Baal (HOR-738). Not on another hero's tree.
    const banished = build ? undefined : this.last?.banished;
    for (const [id, at] of build ? build.slots : this.treeSlots) {
      if (at.page !== page) continue;
      // Her own class's passive a "+N to <passive>" line gives her, unlearned (HOR-9544): lit as one she holds, its level
      // all gear's, in blue, and its hover what it gives at that level. Not on another hero's tree.
      const owned = loadout.find((slot) => slot.id === id) ?? (build ? undefined : this.last?.treePassives?.find((given) => given.id === id));
      // Her own class's skill a "+N to <skill>" line gives her (HOR-9296, the owner, 9 Dec: "if you 'have' the skill it
      // should 'be blue'"): lit, at the line's level in gear's blue, its box the gear row's, in the camp too (HOR-9327:
      // the strip's gear casts are none there). Not on another hero's tree.
      const lined = owned || build ? undefined : this.last?.treeLines?.find((cast) => cast.id === id);
      const offered = views.findIndex((view) => view.key === `${kindOf(id)}:${id}`);
      const slot = div('tree-slot');
      slot.style.left = `${treeX(at.column)}px`;
      slot.style.top = `${treeY(at.row)}px`;
      slot.append(this.icon(id, !owned && !lined && offered < 0, build?.cls));
      const key = `${kindOf(id)}:${id}`;
      const until = evolutionBans([key]).length > 0 ? 'Banished until your next re-draft' : 'Banished until this run ends or goes on past Baal';
      const ban: HoverLine[] = banished?.has(key) ? [{ text: until, color: 'red' }] : [];
      if (ban.length) slot.append(div('banish-x'));
      if (owned) {
        const level = div('level');
        const ready = isReady(owned);
        slot.classList.toggle('ready', ready);
        level.append(this.canvas(String(owned.level + owned.bonus), 'font16', ready ? 'gold' : owned.bonus ? 'blue' : 'white'));
        slot.append(level);
      } else if (lined) {
        const level = div('level');
        const shown = gearCastShown(lined);
        level.append(this.canvas(String(shown.level + shown.bonus), 'font16', 'blue'));
        slot.append(level);
      }
      const unlearned = (): HoverLine[] => (lined ? this.gearLines(lined) : this.unlearnedLines(id, build));
      if (offered >= 0) {
        slot.classList.add('offer');
        slot.onclick = () => choose(offered);
        // The tree's hover has room for every synergy the card sums up in a line.
        const full = kindOf(id) === 'skill' ? this.synergyLines(id as SkillId, !!owned) : [];
        this.hover(slot, () => [...choiceLines(views[offered], full.length === 0 ? HOVER_WIDTH : null, this.ui.fonts.font16), ...full], 'Tap again to pick it');
      } else if (choice) {
        // A Book of Skill's: a skill takes its tree (HOR-2878, HOR-2731), as D2's Book is spent on a skill, so a player
        // who clicks one isn't left with nothing happening.
        slot.classList.toggle('unlearned', !owned && !lined);
        const take: HoverLine[] = TOUCH ? [] : [{ text: 'Click to take this tree', color: 'grey' }];
        this.hover(slot, () => [...(owned ? this.slotLines(owned, false, build) : unlearned()), ...ban, ...take], 'Tap again to take this tree');
        slot.onclick = takeShown;
      } else {
        slot.classList.toggle('unlearned', !owned && !lined);
        // Another hero's (HOR-3048): the option she ran with, its gold corner and hover lines as on the player's own
        // tree, and its name under the icon, as her tree is read only and nothing opens on a click.
        const ran = owned ? build?.mods.get(id) : undefined;
        const options = ran ? [ran] : (mods?.options(id) ?? []);
        const on = ran ? ran.id : options.length ? mods!.active(id) : null;
        slot.classList.toggle('modded', !!on);
        if (ran) {
          const tag = div('mod-tag');
          tag.append(this.canvas(ran.name, 'font8', 'gold', { shadow: true }));
          slot.append(tag);
        }
        const modLines = (): HoverLine[] => {
          if (!options.length) return [];
          const active = options.find((o) => o.id === on);
          if (active) return [{ text: `Modifier: ${active.name}`, color: 'gold' }, { text: active.describe, color: 'gold' }];
          return TOUCH ? [] : [{ text: 'Click to see its modifiers', color: 'grey' }];
        };
        // The skill whose options are open shows them alone: its own box came back over them as the tree drew again
        // under the pointer, till the mouse moved off it (HOR-2581). A tap on it closes them, as a click does.
        if (this.modsOpen !== id || !mods) this.hover(slot, () => [...(owned ? this.slotLines(owned, false, build) : unlearned()), ...ban, ...modLines()], options.length && !build ? 'Tap again to see its modifiers' : undefined);
        // Wishlist star (QoL suite #9): a corner toggle inside the slot, and Shift+click anywhere on it; a plain click
        // still opens the modifiers untouched.
        const wishable = !!wishCls;
        if (wishable) {
          const star = div('wish-star');
          if (wish.has(id)) star.classList.add('on');
          star.onclick = (e: MouseEvent) => {
            e.stopPropagation();
            e.preventDefault();
            toggleWish(wishCls!, id);
            this.renderTree(views, choose, page, tree, points, build);
          };
          slot.append(star);
        }
        slot.onclick = (e: MouseEvent) => {
          if (e.shiftKey && wishable) {
            e.preventDefault();
            toggleWish(wishCls!, id);
            this.renderTree(views, choose, page, tree, points, build);
            return;
          }
          if (options.length && !build) {
            this.modsOpen = this.modsOpen === id ? null : id;
            this.renderTreeView(page);
          }
        };
      }
      nodes.push(slot);
    }
    // Another hero's tree (HOR-2716): its close in the page's socket too, back to her inventory.
    if (build && this.inspectTreeClose) {
      this.inspectTreeClose.style.left = `${treeCloseX(build.kit.id, page)}px`;
      nodes.push(this.inspectTreeClose);
    }
    const chooser = mods && this.modsOpen && this.treeSlots.get(this.modsOpen)?.page === page ? this.modChooser(mods, this.modsOpen, page) : null;
    // On a phone, upright or sideways, its own layer over everything (modsLayer): upright, the build's slot rows
    // (#skill-popup) lay over the tree's lower half and the options under them (HOR-3612).
    const layered = isSidewaysPhone() || isPortrait();
    if (tree === this.treeView) this.showModsLayer(chooser && layered ? chooser : null);
    if (chooser && !layered) nodes.push(chooser);
    // The read-only tree's close in this page's socket, as D2's (HOR-1153).
    if (tree === this.treeView && this.treeClose) {
      this.treeClose.style.left = `${treeCloseX(this.treeKit?.id, page)}px`;
      nodes.push(this.treeClose);
    }
    tree.replaceChildren(...nodes);
    // A tall box (three options of two sentences each, HOR-2870) is kept inside the 432-pixel tree: over a lower slot it
    // would rise past the panel's top, under an upper one past its bottom.
    if (chooser && !layered) {
      const height = chooser.offsetHeight;
      if (height && chooser.offsetTop < 0) Object.assign(chooser.style, { top: '0px', bottom: '' });
      else if (height && chooser.offsetTop + height > 432) Object.assign(chooser.style, { top: `${Math.max(0, 432 - height)}px`, bottom: '' });
    }
  }

  /** A phone's options at 1× over everything (modsLayer, HOR-3612), or none. */
  private showModsLayer(chooser: HTMLElement | null) {
    this.modsLayer.replaceChildren(...(chooser ? [chooser] : []));
    this.modsLayer.classList.toggle('hidden', !chooser);
  }

  /**
   * A skill's modifier options in the skill window (HOR-2581): each with what it does and costs, the one on in gold. A
   * click turns one on with a free point, or the one on off again, its point back; another of the skill's takes the same
   * point. Under the skill's slot, kept inside the tree.
   */
  private modChooser(mods: ModHandlers, id: GameId, page: number) {
    const at = this.treeSlots.get(id)!;
    const options = mods.options(id);
    const on = mods.active(id);
    const { free, total } = mods.points();
    const box = div('mod-chooser');
    box.style.left = `${Math.min(treeX(at.column), 320 - MOD_BOX_WIDTH - 16)}px`;
    // Under its slot in the upper rows, over it in the lower ones.
    const below = at.row <= 3;
    box.style.top = below ? `${treeY(at.row) + 60}px` : '';
    box.style.bottom = below ? '' : `${432 - treeY(at.row) + 4}px`;
    const name = kindOf(id) === 'skill' ? SKILLS[id as SkillId].name : PASSIVES[id as PassiveId].name;
    box.append(this.line({ text: name, color: 'yellow' }, MOD_BOX_WIDTH), this.line({ text: `Points free: ${free} of ${total}`, color: 'grey' }, MOD_BOX_WIDTH));
    // A base whose evolution, held now, carries its option on (HOR-3333: Revive's skeletons take Raise Skeleton's).
    const carried = MOD_CARRIED[id];
    const into = kindOf(id) === 'skill' ? SKILLS[id as SkillId].evolution?.into : undefined;
    if (carried && into && this.last?.loadout.some((s) => s.kind === 'skill' && s.id === into)) box.append(this.line({ text: carried, color: 'gold' }, MOD_BOX_WIDTH));
    for (const option of options) {
      const row = div('mod-option');
      const active = option.id === on;
      const takeable = active || !!on || free > 0;
      row.classList.toggle('on', active);
      row.classList.toggle('locked', !takeable);
      row.append(this.line({ text: active ? `${option.name} (on)` : option.name, color: active ? 'gold' : takeable ? 'white' : 'grey' }, MOD_BOX_WIDTH));
      row.append(this.line({ text: option.describe, color: active ? 'gold' : 'grey' }, MOD_BOX_WIDTH));
      const lean = LEAN_LINES[option.lean];
      if (lean) row.append(this.line({ text: lean, color: 'blue' }, MOD_BOX_WIDTH));
      row.onclick = (e) => {
        e.stopPropagation();
        if (!takeable) return;
        mods.set(id, active ? null : option.id);
        this.renderTreeView(page);
      };
      box.append(row);
    }
    const takeBack = TOUCH ? 'Tap another option to switch to it, or the one on to turn it off' : 'Click another option to switch to it, or the one on to turn it off';
    const turnOn = TOUCH ? 'Tap one to turn it on' : 'Click one to turn it on';
    const hint = on ? takeBack : free > 0 ? turnOn : 'No points are free. Turn off another skill\'s option to free one.';
    box.append(this.line({ text: hint, color: 'grey' }, MOD_BOX_WIDTH));
    return box;
  }

  private pageOf(choiceKey: string) {
    const [type, id] = choiceKey.split(':');
    // +1 to a tree (HOR-120) opens that tree.
    if (type === 'tree') return Number(id);
    return (id && this.treeSlots.get(id as GameId)?.page) || 0;
  }

  private choiceIcon(view: ChoiceView) {
    const [type, id] = view.key.split(':');
    if (type === 'potion' || type === 'gold') return itemIcon(this.ui, type);
    // +1 to a tree wears one of its skills (a held one, as the bar shows it); D2 has no icon for an attribute point.
    if (view.icon) return this.icon(view.icon);
    if (type === 'attribute') return div('skill-icon');
    return this.icon(id as GameId);
  }

  /**
   * A skill's or passive's icon for the class playing (the shared passives are items outside the Sorceress's tree). An
   * evolution's is framed in D2's gold, as its name is, wherever it's drawn (HOR-1256): five wear their base's D2 icon
   * (Passion Zeal's, Herald of Zakarum Charge's), and a base learned again beside its evolution (HOR-1073) looked like
   * a skill held twice.
   */
  private icon(id: GameId, dim = false, cls = this.last?.cls ?? this.treeKit?.id) {
    const node = gameIcon(this.ui, id, cls, dim);
    if (isEvolution(id)) node.classList.add('evolved');
    return node;
  }

  // --- Hover boxes ---

  /**
   * A D2 hover box over `node`. A mouse shows it while over the node. A finger's tap shows it (with `tapAgain` under
   * its lines when the node does something), and only a second tap on the node goes on to its click. With `tapMs` a
   * tapped box also closes by itself after that long.
   *
   * A finger's taps are its own presses and lifts on the node, not the clicks the browser makes of them: iOS's WebKit
   * made one click of two taps close together on the running game, so the second tap was lost and the box kept asking
   * for it (HOR-4925). The browser's click of a tap is swallowed, and the second tap clicks the node itself.
   */
  hover(node: HTMLElement, lines: () => HoverLine[], tapAgain?: string, tapMs?: number, tapFirst = false) {
    const known = this.hoverLines.has(node);
    this.hoverLines.set(node, { lines, tapAgain, tapFirst });
    if (known) return;
    const entry = () => this.hoverLines.get(node)!;
    node.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') {
        const build = () => entry().lines();
        this.showHover(node, build(), build);
      }
    });
    node.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hideHover();
    });
    // Where a finger came down on the node: it's a tap if it lifts there, not if it slid off or the browser took it
    // for a scroll (pointercancel).
    let down: { x: number; y: number } | null = null;
    node.addEventListener('pointerdown', (e) => {
      down = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
    });
    node.addEventListener('pointercancel', () => (down = null));
    const tap = () => {
      if (this.armed === node && this.hoverAnchor === node) {
        this.hideHover();
        this.tapping = true;
        try {
          node.click();
        } finally {
          this.tapping = false;
        }
        return;
      }
      const build = () => {
        const { lines, tapAgain } = entry();
        return [...lines(), ...(tapAgain ? [{ text: tapAgain, color: 'grey' as const }] : [])];
      };
      this.showHover(node, build(), build);
      this.armed = node;
      if (tapMs) {
        clearTimeout(this.tapTimer);
        this.tapTimer = setTimeout(() => this.hoverAnchor === node && this.hideHover(), tapMs);
      }
    };
    node.addEventListener('pointerup', (e) => {
      const from = down;
      down = null;
      if (e.pointerType !== 'touch' || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_PX) return;
      // A node that acts on a finger's first tap lets its click run untouched.
      if (entry().tapFirst) return;
      this.tapTaken = performance.now();
      tap();
    });
    // Capture, so the browser's click of a finger's press never reaches the node's own click handler. One with no lift
    // taken since the press (a press that slid a little, or a browser that lost its pointer events: iOS's in-app
    // browsers, input.ts) is the tap itself.
    node.addEventListener(
      'click',
      (e) => {
        if (!this.touchPress || this.tapping || entry().tapFirst) return;
        e.stopImmediatePropagation();
        if (this.tapTaken) this.tapTaken = 0;
        else tap();
      },
      true,
    );
  }

  /**
   * A D2 hover box centred above `anchor`, or below it near the top of the screen. With `source`, what built `lines`:
   * the box is rebuilt from it while it's up (refreshHover).
   */
  showHover(anchor: HTMLElement, lines: HoverLine[], source?: () => HoverLine[]) {
    // Placed as its own again: a ware's compare (HOR-1605) lays it out with the worn boxes after this, by the store.
    this.hoverBox.classList.remove('solid');
    this.hoverBox.style.transform = '';
    this.hoverBox.style.transformOrigin = '';
    this.hoverBox.replaceChildren(...lines.map((line) => this.line(line, HOVER_WIDTH)));
    this.hoverSource = source ?? null;
    this.hoverKey = source ? JSON.stringify(lines) : '';
    this.hoverBox.style.width = '';
    this.armed = null;
    const box = anchor.getBoundingClientRect();
    // Upright, and on a phone held sideways (HOR-2444), at 1×: the frame's 0.63× printed its lines at 6-8 px there.
    if (isPortrait() || isSidewaysPhone()) return this.placeHover(anchor, box);
    const node = this.hoverBox;
    // A globe's box goes over its readout, not across it (HOR-540), and so does the I / II's beside the life globe's
    // (HOR-8794).
    const overReadout = anchor.classList.contains('globe') || anchor === this.hudTabs;
    const top = overReadout ? Math.min(box.top, this.manaLabel.getBoundingClientRect().top) : box.top;
    const centre = box.left + box.width / 2;
    node.style.left = `${centre}px`;
    node.classList.remove('hidden');
    this.hoverAnchor = anchor;
    // Below an anchor high on the screen, else above it; but on the side it fits, and always inside the screen
    // (HOR-925: Dexterity's five lines, above its box a third of the way down a 1080p screen, ran 130 px off the top).
    const { width, height } = node.getBoundingClientRect();
    const gap = 4;
    const room = { above: top - gap - HOVER_EDGE, below: innerHeight - HOVER_EDGE - box.bottom - gap };
    const wants = box.top < innerHeight / 3 ? 'below' : 'above';
    const other = wants === 'below' ? 'above' : 'below';
    const below = (height <= room[wants] ? wants : height <= room[other] ? other : room.below > room.above ? 'below' : 'above') === 'below';
    const y = below ? box.bottom + gap : top - gap;
    node.style.top = `${below ? Math.min(y, innerHeight - HOVER_EDGE - height) : Math.max(y, HOVER_EDGE + height)}px`;
    node.classList.toggle('below', below);
    const half = width / 2;
    node.style.left = `${Math.max(HOVER_EDGE + half, Math.min(innerWidth - HOVER_EDGE - half, centre))}px`;
  }

  /**
   * How many one-line rows a hover box over `anchor` has room for, on the side of it with more room, in the box's own
   * scale (showHover's: the interface's, or 1× upright and on a phone held sideways): the "+N" buff icon's list is cut
   * to it (heroBuffs.ts moreLines), as a dozen effects on a short window ran past the screen's top (HOR-8235).
   */
  private hoverRows(anchor: HTMLElement) {
    const box = anchor.getBoundingClientRect();
    const scale = isPortrait() || isSidewaysPhone() ? 1 : Math.min(innerWidth / VIEW_WIDTH, innerHeight / VIEW_HEIGHT);
    const room = (Math.max(box.top, innerHeight - box.bottom) - 2 * HOVER_EDGE - 4) / scale;
    // A line is font16's glyphs' height (ui.ts canvas: one line, no shadow), with the box's 2 px between lines and its 4
    // px padding above and below (style.css .d2ui #hoverbox).
    const line = (this.ui.fonts.font16?.info.height ?? 16) + 2;
    return Math.max(1, Math.floor((room - 8 + 2) / line));
  }

  /**
   * Upright and on a phone held sideways: above the finger where it fits, else below, and always inside the screen's
   * safe area. Laid out from the left edge at the width its lines want, then held at that width while it moves in from
   * an edge.
   */
  private placeHover(anchor: HTMLElement, box: DOMRect) {
    const node = this.hoverBox;
    const safe = safeArea();
    node.style.width = '';
    node.style.left = '0px';
    node.style.top = '0px';
    node.classList.add('below');
    node.classList.remove('hidden');
    this.hoverAnchor = anchor;
    node.style.width = `${node.offsetWidth}px`;
    const { width, height } = node.getBoundingClientRect();
    const half = width / 2;
    const left = Math.max(safe.left + HOVER_EDGE + half, Math.min(innerWidth - safe.right - HOVER_EDGE - half, box.left + box.width / 2));
    // A box for the control panel (a globe, the bars, the belt) goes over the globes' readouts, not across them (HOR-214).
    const over = anchor.closest('#ctrlpnl') ? innerHeight - safe.bottom - this.overBelt() - PORTRAIT_READOUT_HEIGHT : Infinity;
    const anchorTop = Math.min(box.top, over);
    const above = anchorTop - HOVER_GAP - height >= safe.top + HOVER_EDGE;
    const top = above
      ? anchorTop - HOVER_GAP
      : Math.max(safe.top + HOVER_EDGE, Math.min(box.bottom + HOVER_GAP, innerHeight - safe.bottom - HOVER_EDGE - height));
    node.classList.toggle('below', !above);
    node.style.left = `${left}px`;
    node.style.top = `${top}px`;
  }

  /** Portrait: the height of the control panel and the belt over it, from the bottom of the safe area (setPortraitScale). */
  private overBelt() {
    return parseFloat(document.documentElement.style.getPropertyValue('--pt-over-belt')) || 0;
  }

  /** Hides the skill hover box; screens opening or closing and play resuming call it too. */
  hideHover() {
    endCompare(this.hoverBox);
    this.hoverBox.classList.add('hidden');
    this.hoverBox.classList.remove('solid');
    this.hoverBox.style.width = '';
    this.hoverAnchor = null;
    this.hoverSource = null;
    this.armed = null;
  }

  /** A slot's box; `restable` for a held skill's slot that rests it (HOR-373), which says how (HOR-2443). */
  private slotLines(slot: LoadoutSlot, restable = false, build: TreeBuild | null = null): HoverLine[] {
    const gear = slot.bonus ? ` (+${slot.bonus} from gear)` : '';
    if (slot.kind === 'passive') {
      const def = PASSIVES[slot.id];
      // What it gives now, at its level with gear's, and what its next level would, as D2's tooltip has it (HOR-1100).
      const level = slot.level + slot.bonus;
      return [
        { text: def.name, color: 'yellow' },
        // Gear's +skills raise it past its maximum, as a skill's (HOR-386).
        { text: `Level ${slot.level} / ${def.maxLevel}${gear}`, color: 'white' },
        // In a Terror tier run, at Terror's caps, as it rolls there (HOR-8195).
        { text: def.at?.(level, slot.terror) ?? def.describe, color: 'white' },
        ...(def.at && slot.level < def.maxLevel ? [{ text: 'Next level:', color: 'grey' as const }, { text: def.at(level + 1, slot.terror), color: 'grey' as const }] : []),
        // A D2 item on its tree, which gear's +skills don't reach (HOR-3626).
        ...(def.item ? [{ text: ITEM_PASSIVE_LINE, color: 'grey' as const }] : []),
      ];
    }
    const def = SKILLS[slot.id];
    // An evolution says what it came from (HOR-167).
    const from = Object.values(SKILLS).find((skill) => skill.evolution?.into === slot.id);
    const lines: HoverLine[] = [
      { text: def.name, color: def.evolved ? 'gold' : 'blue' },
      { text: def.evolved ? `Evolved from ${from?.name ?? 'a skill'}${gear}` : `Level ${slot.level} / ${def.maxLevel}${gear}`, color: 'white' },
      // At its level with gear's, its counts and lengths at the card level when it deals damage, as it casts (HOR-1099).
      { text: def.describe(slot.level + slot.bonus, def.damage ? slot.level : slot.level + slot.bonus), color: 'white' },
      ...caveatLines(def),
      // D2's "Damage: X-Y", and what it comes to a second (HOR-222).
      // Another hero's (HOR-2716): what it deals is her stats', which aren't here.
      ...(build ? [] : damageLines(this.last?.skillDamage?.(slot.id) ?? null)),
      // Its recharge as it casts, every skill's, a curse's, a summon's and a buff's too (HOR-3423).
      ...(build ? [] : rechargeLines(this.last?.skillRecharge?.(slot.id) ?? null)),
    ];
    if (slot.evolution) lines.push(evolutionHover(slot.evolution));
    lines.push(...this.synergyLines(slot.id, true, build ? build.loadout : this.last?.loadout));
    // Nothing said a skill could be rested, or how (the mobile audit's #14).
    if (restable) lines.push({ text: slot.rested ? (TOUCH ? 'Rested: hold to take it up again' : 'Rested: right-click to take it up again') : TOUCH ? 'Hold to rest it' : 'Right-click to rest it', color: 'grey' });
    return lines;
  }

  /**
   * D2's synergy block under a skill's description (HOR-121): "<skill> Receives Bonuses From:" in green, a line per source,
   * and for a skill the build holds, what they add to it now.
   */
  private synergyLines(id: SkillId, held: boolean, loadout = this.last?.loadout): HoverLine[] {
    const sources = synergyLines(id);
    if (sources.length === 0) return [];
    const font = this.ui.fonts.font16;
    const fits = (i: number) => !font || sources.every((wordings) => font.width(wordings[Math.min(i, wordings.length - 1)]) <= HOVER_WIDTH);
    let wording = 0;
    while (wording < 2 && !fits(wording)) wording++;
    const lines: HoverLine[] = [
      { text: `${SKILLS[id].name} Receives Bonuses From:`, color: 'green' },
      // All in the fullest wording that fits each on a line, so they read alike.
      ...sources.map((wordings): HoverLine => ({ text: wordings[Math.min(wording, wordings.length - 1)], color: 'white' })),
    ];
    const learned = held && loadout ? learnedOf(loadout) : null;
    if (!learned) return lines;
    const all = synergyBonus(id, learned);
    // A skill whose synergies raise its parts apart (Vengeance's, HOR-1041): what each part has now, by its element.
    const parts = partSynergies(id, learned);
    for (const [element, share] of parts ? (Object.entries(parts) as [Element, number][]) : []) {
      const bonus = Math.round((all + share) * 100);
      if (bonus > 0) lines.push({ text: `Now +${bonus}% ${ELEMENT_DAMAGE[element]}`, color: 'green' });
    }
    const bonus = Math.round(all * 100);
    if (!parts && bonus > 0) lines.push({ text: `Now +${bonus}% damage`, color: 'green' });
    return lines;
  }

  /**
   * A hover or card line in font16 wrapped to `maxWidth`. One in several colours goes a part to a canvas, spaced and
   * wrapped between them as the font spaces and wraps words (cardLayout.ts's lineRows measures it so).
   */
  private line(line: HoverLine, maxWidth: number): HTMLElement {
    // The organs' pictures with their counts (HOR-6490), the keys' box's; an empty line is a gap between its parts.
    if (line.icons) {
      const row = div('d2-icons');
      for (const { code, count } of line.icons) {
        const art = this.keyArt.get(code);
        if (art) {
          const img = document.createElement('img');
          img.src = art.url;
          img.width = art.width;
          img.height = art.height;
          img.alt = '';
          row.append(img);
        }
        row.append(this.canvas(String(count), 'font16', line.color));
      }
      return row;
    }
    if (!line.text && !line.parts) return div('d2-gap');
    if (!line.parts) return this.canvas(line.text, 'font16', line.color, { maxWidth, balance: true });
    const node = div('d2-parts');
    const font = this.ui.fonts.font16;
    node.style.maxWidth = `${maxWidth}px`;
    if (font) node.style.gap = `${font.lineHeight - font.info.height}px ${font.width(' ')}px`;
    node.append(...line.parts.map((part) => this.canvas(part.text, 'font16', part.color, { maxWidth })));
    return node;
  }

  private unlearnedLines(id: GameId, build: TreeBuild | null = null): HoverLine[] {
    // D2's own line, red until the character has the level (HOR-119): the level the game opens it at, D2's but for the
    // class's first card, open from 1 (FIRST_CARD_EXCEPTIONS, HOR-1261).
    const kit = build?.kit ?? this.treeKit;
    const required = kit ? requiredLevel({ kit }, id) : REQ_LEVELS[id];
    const requirement: HoverLine = { text: `Required Level: ${required}`, color: (build?.level ?? this.last?.level ?? 1) < required ? 'red' : 'white' };
    if (kindOf(id) === 'passive') {
      const def = PASSIVES[id as PassiveId];
      return [
        { text: def.name, color: 'yellow' },
        requirement,
        { text: 'Not learned', color: 'grey' },
        { text: def.describe, color: 'white' },
      ];
    }
    const def = SKILLS[id as SkillId];
    return [
      { text: def.name, color: def.evolved ? 'gold' : 'blue' },
      requirement,
      this.evolvesFrom(id as SkillId),
      { text: def.describe(1), color: 'white' },
      ...caveatLines(def),
      // What its first level would deal now, by D2's "Damage: X-Y" (HOR-222); not for another hero's (HOR-2716).
      ...(build ? [] : damageLines(this.last?.skillDamage?.(id as SkillId) ?? null)),
      ...this.synergyLines(id as SkillId, false),
    ];
  }

  /**
   * How an evolution the build hasn't comes (HOR-579): from a base it holds, what the base's hover says it still waits
   * on, each need white once met, so its catalyst reads as held; else in grey which base and catalyst it takes.
   */
  private evolvesFrom(id: SkillId): HoverLine {
    const fromId = (Object.keys(SKILLS) as SkillId[]).find((skill) => SKILLS[skill].evolution?.into === id);
    const from = fromId && SKILLS[fromId];
    const base = this.last?.loadout.find((slot) => slot.kind === 'skill' && slot.id === fromId);
    const line = evolvesFromLine(id, base?.kind === 'skill' ? base.evolution : undefined);
    if (line) return evolutionHover(line);
    return { text: from?.evolution ? `Evolves from ${from.name} with ${PASSIVES[from.evolution.passive].name}` : 'Not learned', color: 'grey' };
  }

  /** The blue globe's hover (HOR-540): skills never run out of mana, and what gear's mana does instead. */
  private manaLines(): HoverLine[] {
    const fcr = Math.round(this.last?.manaCastRate ?? 0);
    return [
      { text: 'Mana', color: 'white' },
      { text: 'Skills never run out of mana here', color: 'grey' },
      { text: 'Mana from items, leech and kills speeds up casting:', color: 'grey' },
      // The gear's alone (items.ts gearMana): Energy and levels add mana but no Faster Cast Rate.
      { text: `+${fcr}% Faster Cast Rate`, color: 'blue' },
    ];
  }

  private xpLines(): HoverLine[] {
    const s = this.last;
    if (!s) return [];
    // D2's hover over its experience bar (string.tbl panelexp, "Experience: %u / %u"); at the cap the bar stays full.
    return [{ text: `Experience: ${wholeNumber(Math.floor(s.xp))} / ${wholeNumber(s.xpToNext)}`, color: 'white' }];
  }

  /** The run level bar's hover (HOR-8155): the level, the kills toward the next, and what the next brings. */
  private boonLines(): HoverLine[] {
    const run = this.last?.runLevel;
    if (!run) return [];
    // The boons held in D2's magic blue, as a charm's hover lists its lines (HOR-8740: seen only on the boon screen till then).
    return [
      { text: `Run Level ${run.level}: ${wholeNumber(run.kills)} / ${wholeNumber(run.need)} kills`, color: 'white' },
      ...(run.held ?? []).map((text) => ({ text, color: 'blue' as const })),
      { text: 'The next brings three boon cards', color: 'grey' },
    ];
  }

  // --- Text ---

  /**
   * Shows `text` in `node` as D2 bitmap text, redrawing only when it changes; plain text without the font. True when it
   * redrew.
   */
  /**
   * The run's gold arriving in the bank (HOR-411, goldDeposit.ts): the inventory's gold box counts up to `total` by
   * `amount`, and "+amount" in gold rises over it and fades, as the run's HUD gold went in. A redraw of the panel (a
   * purchase) ends the count where it is: the box then shows the bank as it is.
   */
  goldArrives(amount: number, total: number) {
    const box = this.inventoryGold;
    // One at a time (HOR-8875): a browser plays no animation in a closed window, so a rise the window shut on was
    // cancelled and stayed, to play again over the next one each time the stash or an NPC opened it.
    this.goldRise?.remove();
    const rise = (this.goldRise = div('box', 'gold-arrives'));
    place(rise, [GOLD_BOX[0], GOLD_BOX[1] - GOLD_BOX[3] - 2, GOLD_BOX[2], GOLD_BOX[3]]);
    rise.append(this.canvas(`+${amount}`, 'font16', 'gold'));
    box.after(rise);
    for (const done of ['animationend', 'animationcancel']) rise.addEventListener(done, () => rise.remove());
    const start = performance.now();
    let printed = box.dataset.print;
    const step = () => {
      // Someone else redrew it: the bank's own number stands.
      if (box.dataset.print !== printed) return;
      const seconds = (performance.now() - start) / 1000;
      this.printGold(box, total - stillToMove(amount, seconds));
      printed = box.dataset.print;
      if (!depositDone(seconds)) requestAnimationFrame(step);
    };
    step();
  }

  /**
   * The inventory's gold in its 92-pixel box (HOR-9160): whole with its thousands marks in font16, in font8 when that
   * doesn't fit (as the store's gold, d2screens.ts), and short past that: 1,670,606, then 10.000.000.000 small, then 10B.
   */
  private printGold(node: HTMLElement, gold: number) {
    const room = GOLD_BOX[2] - 4;
    const fits = (text: string, font: FontName) => (this.ui.fonts[font]?.width(text) ?? 0) <= room;
    const whole = wholeNumber(gold);
    const [text, font]: [string, FontName] = fits(whole, 'font16') ? [whole, 'font16'] : fits(whole, 'font8') ? [whole, 'font8'] : [shortNumber(gold), 'font16'];
    this.print(node, text, font, 'white');
  }

  private print(node: HTMLElement, text: string, font: FontName, color: TextColor | null, options: Omit<TextOptions, 'color'> = {}) {
    // The pad's family too, as the front end's canvases (promptText makes a hint's keys the pad's buttons, HOR-1079).
    const key = `${font}|${color}|${promptKey()}|${text}`;
    if (node.dataset.print === key && node.firstElementChild instanceof HTMLCanvasElement) return false;
    node.dataset.print = key;
    node.replaceChildren(this.canvas(text, font, color, options));
    return true;
  }

  /**
   * The debuff row (HOR-1722, debuffs.ts): a half-size D2 skill icon for each debuff on her, the longest first, its
   * seconds under it in D2's font, and a hover (a tap) with its name, what it does and the seconds left. Rebuilt only as
   * the set or its order changes; the seconds redraw as they tick.
   */
  private debuffs(views: DebuffView[]) {
    this.stateRow(this.debuffRow, this.debuffNodes, views, (entry) => [
      { text: entry.view.name, color: 'white' },
      { text: entry.view.effect, color: 'blue' },
      ...(entry.view.note ? [{ text: entry.view.note, color: 'white' as const }] : []),
    ]);
  }

  /**
   * The buff row (HOR-9010, HOR-8235, heroBuffs.ts): a half-size icon for each good effect on her, in the list's fixed
   * order, at most BUFF_CAP with a "+N" holding the rest. A timed one has a thin gold bar under it that drains from the
   * most seconds it has had, and the seconds themselves in its last SHOW_SECONDS; an aura neither, as it holds while it's
   * worn or in reach. The hover (a tap) names it, gives its level or stats in blue, whose it is and the seconds left.
   * Rebuilt only as the set or its order changes; the bars and seconds redraw as they tick.
   */
  private buffs(views: BuffView[]) {
    const { shown, more } = capBuffs(views);
    this.buffMore = more;
    for (const v of views) if (v.left !== undefined && !(v.left <= (this.buffFull.get(v.id) ?? 0))) this.buffFull.set(v.id, v.left);
    for (const id of [...this.buffFull.keys()]) if (!views.some((v) => v.id === id && v.left !== undefined)) this.buffFull.delete(id);
    const row = this.buffRow;
    const order = shown.map((v) => v.id).join('|') + (more.length ? `|+${more.length}` : '');
    if (row.dataset.order !== order) {
      row.dataset.order = order;
      for (const id of [...this.buffNodes.keys()]) if (!shown.some((v) => v.id === id)) this.buffNodes.delete(id);
      for (const view of shown) {
        if (this.buffNodes.has(view.id)) continue;
        const node = div('debuff');
        const drain = div('buff-drain');
        const fill = div('buff-fill');
        drain.append(fill);
        const seconds = div('debuff-seconds');
        node.append(this.buffPicture(view.picture), drain, seconds);
        const entry: BuffIcon = { node, fill, seconds, view };
        this.hover(node, () => buffLines(entry.view));
        this.buffNodes.set(view.id, entry);
      }
      const nodes = shown.map((v) => this.buffNodes.get(v.id)!.node);
      if (more.length) {
        const node = div('debuff');
        node.classList.add('buff-more');
        const box = div('buff-more-box');
        // In D2's font8, whose "+" is a plain cross: font16's draws as a blob at this size, reading "•6" (HOR-8235).
        box.append(this.canvas(`+${more.length}`, 'font8', 'white', { shadow: true }));
        node.append(box);
        this.hover(node, () => moreLines(this.buffMore, this.hoverRows(node)));
        nodes.push(node);
      }
      row.replaceChildren(...nodes);
    }
    for (const view of shown) {
      const entry = this.buffNodes.get(view.id)!;
      entry.view = view;
      const share = drainShare(view.left, this.buffFull.get(view.id) ?? 0);
      entry.node.classList.toggle('draining', share !== null);
      if (share !== null) entry.fill.style.width = `${Math.round(share * 100)}%`;
      const text = view.left !== undefined && view.left <= SHOW_SECONDS ? debuffSeconds(view.left) : '';
      if (text) this.print(entry.seconds, text, 'font16', 'white', { shadow: true });
      else if (entry.seconds.firstChild) entry.seconds.replaceChildren();
    }
  }

  /** A buff's picture at a skill icon's size: its D2 skill's icon, a shrine's state overlay, a belt potion's picture. */
  private buffPicture(picture: BuffPicture): HTMLElement {
    if ('skill' in picture) return skillIcon(this.ui, picture.skill);
    const node = div('skill-icon');
    if ('shrine' in picture) {
      // The overlay sheet's first frame, its height filling the icon (shrinearmor.png: 15 frames of 62 x 59).
      node.classList.add('buff-shrine');
      node.style.backgroundImage = `url("${asset(SHRINE_PICTURES[picture.shrine])}")`;
    } else {
      const { url, filter } = this.beltIcon(picture.potion, this.last?.bought?.name ?? '');
      node.classList.add('buff-potion');
      node.style.backgroundImage = `url("${url}")`;
      if (filter) node.style.filter = filter;
    }
    return node;
  }

  /**
   * A row of half-size D2 skill icons, the debuff row's: each with its seconds under it in D2's font,
   * and a hover (a tap) with `lines` (of its entry, whose view is the latest) and the seconds left. Rebuilt only as the
   * set or its order changes; the seconds redraw as they tick.
   */
  private stateRow<V extends { id: string; icon: string; left: number }>(row: HTMLElement, nodes: Map<V['id'], StateIcon<V>>, views: V[], lines: (entry: StateIcon<V>) => HoverLine[]) {
    const order = views.map((v) => v.id).join('|');
    if (row.dataset.order !== order) {
      row.dataset.order = order;
      for (const id of [...nodes.keys()]) if (!views.some((v) => v.id === id)) nodes.delete(id);
      for (const view of views) {
        if (nodes.has(view.id)) continue;
        const node = div('debuff');
        const seconds = div('debuff-seconds');
        node.append(skillIcon(this.ui, view.icon), seconds);
        const entry = { node, seconds, view };
        this.hover(node, () => [...lines(entry), { text: `${debuffSeconds(entry.view.left)} seconds left`, color: 'grey' }]);
        nodes.set(view.id, entry);
      }
      row.replaceChildren(...views.map((v) => nodes.get(v.id)!.node));
    }
    for (const view of views) {
      const entry = nodes.get(view.id)!;
      entry.view = view;
      this.print(entry.seconds, debuffSeconds(view.left), 'font16', 'white', { shadow: true });
    }
  }

  /** When each live readout last redrew (printLive). */
  private live = new LiveText();

  /** print for a readout that changes many times a second (liveText.ts): at most every LIVE_TEXT_MS, to the latest value. */
  private printLive(node: HTMLElement, text: string, font: FontName, color: TextColor | null, options: Omit<TextOptions, 'color'> = {}) {
    const now = performance.now();
    if (!this.live.due(node, now) && node.firstElementChild) return;
    if (this.print(node, text, font, color, options)) this.live.drew(node, now);
  }

  canvas(text: string, font: FontName, color: TextColor | null, options: Omit<TextOptions, 'color'> = {}): HTMLElement {
    const bitmap = this.ui.fonts[font];
    if (!bitmap) {
      const span = document.createElement('span');
      span.className = 'd2-text-fallback';
      span.textContent = text;
      return span;
    }
    const make = () => bitmap.canvas(text, { ...options, color: color && this.ui.colors[color] });
    const texts = this.textDraw;
    if (!texts) return make();
    // A panel's draw (recycleTexts): its last draw's canvas of the same line, in the same language and pad prompts,
    // once the web fonts it may print Hangul in have settled.
    const fonts = typeof document !== 'undefined' ? document.fonts?.status : '';
    const key = `${language()}|${promptKey()}|${fonts}|${font}|${color}|${JSON.stringify(options)}|${text}`;
    const node = texts.take(key, make);
    // Back as it was made: a caller may have added a class or a width (statPage, squeezed).
    node.className = 'd2-text';
    node.removeAttribute('style');
    return node;
  }

  /** How wide `text` prints in `font` (as `canvas` draws it), or null without the font. */
  textWidth(text: string, font: FontName): number | null {
    return this.ui.fonts[font]?.width(text) ?? null;
  }

  /**
   * A skill's or passive's D2 icon (48 × 48) for `cls`, by the game's id (HOR-2716: a leaderboard row's build, another
   * hero's); an empty icon for an id this build doesn't know.
   */
  buildIcon(id: string, cls: ClassName) {
    if (!(id in SKILLS) && !(id in PASSIVES)) return div('skill-icon');
    return gameIcon(this.ui, id as GameId, cls);
  }

  /** A player's own name in the stats panel's name box (HOR-2716): never translated, in the largest font that fits. */
  private nameBox(name: string) {
    const node = div('box');
    place(node, HEADER.name);
    const room = HEADER.name[2] - 4;
    const font = SHRINKING_FONTS.find((f) => (this.ui.fonts[f]?.width(name) ?? 0) <= room) ?? SHRINKING_FONTS.at(-1)!;
    node.append(this.canvas(name, font, 'gold'));
    return node;
  }

  /**
   * A leaderboard run's hero (HOR-2716): her build on her class's skill tree (inspectTree), opened on the tab she put
   * the most points in, and her marks in red on the stats panel's stone under Energy, where D2 says "Stat Points
   * Remaining". Her inventory stays an inventory. The playing hero's own (HOR-2926): there, whether her runs don't
   * count, while no stat points wait (`runs`).
   */
  inspectBuild(stats: HTMLElement, view: CharacterView) {
    stats.querySelector('.lb-marks')?.remove();
    this.inspectMerc = view.inspect?.merc ?? null;
    this.inspected = view.inspect ? this.treeBuild(view.cls, view.inspect) : null;
    delete this.inspectTree.dataset.page;
    if (this.inspected) this.renderInspectTree();
    const lines = view.inspect?.marks ?? (view.points?.unspent ? [] : (view.runs ?? []));
    if (!lines.length) return;
    const marks = div('lb-marks');
    place(marks, INSPECT_MARKS);
    marks.append(...lines.map(({ text, color }) => this.canvas(text, 'font8', color, { maxWidth: INSPECT_MARKS[2] })));
    stats.append(marks);
  }

  /** Her build as the tree reads one (HOR-2716): her class's kit and slots, her skills and passives this build knows. */
  private treeBuild(cls: ClassName, inspect: NonNullable<CharacterView['inspect']>): TreeBuild | null {
    const kit = kitFor(cls);
    if (!kit) return null;
    const loadout: LoadoutSlot[] = [
      ...inspect.build.skills.filter((s) => s.id in SKILLS).map((s): LoadoutSlot => ({ kind: 'skill', id: s.id as SkillId, level: s.level, bonus: 0, cooldown: 0 })),
      ...inspect.build.passives.filter((p) => p.id in PASSIVES).map((p): LoadoutSlot => ({ kind: 'passive', id: p.id as PassiveId, level: p.level, bonus: 0, cooldown: 0 })),
    ];
    const slots = layoutTree(kit, this.ui.manifest);
    // What she holds that the tree has no slot for (a shared passive with no D2 icon of her class's) goes in a free
    // one, as D2 has every skill on a tree.
    placeOffTree(kit, slots, loadout.map((s) => s.id), this.ui.manifest);
    const mods = new Map<string, ModOption>();
    for (const s of [...inspect.build.skills, ...inspect.build.passives]) {
      const option = s.mod && Object.hasOwn(SKILL_MODS, s.id) ? SKILL_MODS[s.id]?.find((o) => o.id === s.mod) : undefined;
      if (option) mods.set(s.id, option);
    }
    return { kit, cls, slots, loadout, level: inspect.level, mods };
  }

  /** Her tree on `page`, else the page it shows, else the tab she put the most points in, as D2's opens on yours. */
  private renderInspectTree(page?: number) {
    const build = this.inspected;
    if (!build) return;
    const points = [0, 0, 0, 0];
    for (const s of build.loadout) {
      const at = build.slots.get(s.id);
      if (at) points[at.page] += s.level;
    }
    const most = [1, 2, 3].reduce((best, p) => (points[p] > points[best] ? p : best), 1);
    const at = page ?? (Number(this.inspectTree.dataset.page) || most);
    this.print(this.inspectTreePoints, String(build.level), 'font16', 'white');
    this.renderTree([], () => {}, at, this.inspectTree, this.inspectTreePoints, build);
  }

  /**
   * T and I on a leaderboard run's hero (HOR-2716), as D2's keys swap its right panel: T her tree (again, her
   * inventory), I her inventory. False when I finds the inventory already up, for the screen to close as D2's I does.
   */
  inspectKey(key: 'tree' | 'inventory') {
    if (!this.inspected) return false;
    const shown = el('character').dataset.tab === 'tree' ? 'tree' : 'inventory';
    if (key === 'inventory' && shown === 'inventory') return false;
    this.showCharacterTab(key === 'tree' && shown === 'tree' ? 'inventory' : key);
    return true;
  }

  /** Text in a panel box, in the largest D2 font that fits; values that don't fit lose their trailing words. */
  /** Two short lines one over the other in `rect`, in the small font. */
  private stacked(lines: string[], rect: Rect, color: TextColor) {
    const node = div('box');
    place(node, rect);
    node.classList.add('two-lines');
    node.append(...lines.map((line) => this.canvas(line, 'font6', color, { maxWidth: rect[2] - 4 })));
    return node;
  }

  private fit(text: string, rect: Rect, color: TextColor, shorten = false, font?: FontName) {
    // Whole, in the game's language, before it's split into words to fit (HOR-404).
    text = tr(text);
    const node = div('box');
    place(node, rect);
    if (font) {
      node.append(this.canvas(text, font, color));
      return node;
    }
    const room = rect[2] - 4;
    const candidates = shorten ? [text, text.split(' ')[0]] : [text];
    for (const candidate of candidates) {
      const font = SHRINKING_FONTS.find((name) => (this.ui.fonts[name]?.width(candidate) ?? 0) <= room);
      if (font) {
        node.append(this.canvas(candidate, font, color));
        return node;
      }
    }
    // Too long for one line ("Passive and Magic Skills"): two lines of the small font, packed to fit the box.
    const small = this.ui.fonts.font6;
    const words = text.split(' ');
    const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    const lines = small && splits.sort((a, b) => Math.max(...a.map((l) => small.width(l))) - Math.max(...b.map((l) => small.width(l))))[0];
    if (lines && lines.every((line) => small.width(line) <= room)) {
      node.classList.add('two-lines');
      node.append(...lines.map((line) => this.canvas(line, 'font6', color)));
      return node;
    }
    node.append(this.canvas(candidates.at(-1)!, 'font6', color, { maxWidth: room }));
    return node;
  }

  /** A header box: a small label on top, the value under it. */
  private labelled(label: string, value: string, rect: Rect) {
    const node = div('box labelled');
    place(node, rect);
    // font8 under a portrait phone's 1.1-1.2× panel is about font16's size at 1×; font6 isn't. Sideways too (HOR-2444):
    // font6 under the panels' 0.84× was about 7 px.
    node.append(this.canvas(label, isPortrait() || isSidewaysPhone() ? 'font8' : 'font6', 'white'), this.canvas(value, 'font16', 'white'));
    return node;
  }

  /** The D2 hover box, for a ware's compare beside it (HOR-1605, d2screens.ts). */
  get hoverNode() {
    return this.hoverBox;
  }

  private printTooltip(box: HTMLElement) {
    const colors = TOOLTIP_COLORS;
    for (const line of box.children) {
      if (!(line instanceof HTMLElement) || line.firstElementChild) continue;
      // What keeps the class from using an item reads in red, as D2's unmet requirements do.
      const color = line.classList.contains('unusable') ? 'red' : colors[[...line.classList].find((c) => c in colors) ?? 'normal'];
      // What it could roll, after it in grey (HOR-3192, character.ts withRange): "[10-30]".
      const range = line.dataset.range;
      line.classList.toggle('ranged', !!range);
      // Its tempers at its end (HOR-6256): "×3", in its orange, held to its last word where it wraps. Its words are put in
      // the player's language first, as the canvas would, so the mark never keeps them from being.
      const tempers = line.dataset.tempers;
      const text = tempers ? `${tr(line.textContent ?? '')}\u00a0${tempers}` : (line.textContent ?? '');
      line.replaceChildren(this.canvas(text, 'font16', color, { maxWidth: HOVER_WIDTH }), ...(range ? [this.canvas(` ${range}`, 'font16', 'grey')] : []));
    }
  }
}

/**
 * Where a class's skills and passives sit on its skill tree. An icon that is one of the class's own D2 skills takes
 * that skill's slot (skills.txt/skilldesc.txt SkillPage, SkillRow, SkillColumn), so the shared Telekinesis takes the
 * Sorceress's Telekinesis slot. Skills D2 doesn't give the class, or whose stand-in icon lives on another tree,
 * take a free slot on their own tree: off D2's own slots (and its arrows) first, then below the skill they evolve
 * from, in its column where they can. Shared passives without an icon of the class's own stay off the tree.
 */
function layoutTree(kit: Kit, manifest: UiManifest) {
  const icons = manifest.skillIcons.skills;
  const charclass = CLASS_TREES[kit.id].charclass;
  const key = (page: number, row: number, column: number) => `${page}:${row}:${column}`;
  // Every D2 slot of the class's, then the ones taken here.
  const d2 = new Set(Object.values(icons).filter((i) => i.sheet === charclass && i.page).map((i) => key(i.page, i.row, i.column)));
  const taken = new Set<string>();
  const slots = new Map<GameId, TreeSlot>();
  const place = (id: GameId, at: TreeSlot) => {
    slots.set(id, at);
    taken.add(key(at.page, at.row, at.column));
  };

  const skills = kit.skills as Record<string, { tree: SkillPage; evolution?: { into: string } }>;
  const passives = kit.passives as Record<string, { tree?: SkillPage }>;
  const own = [...Object.keys(skills), ...Object.keys(passives)] as GameId[];
  const treeOf = (id: GameId) => (id in skills ? skills[id].tree : passives[id]?.tree);
  const unplaced: GameId[] = [];
  for (const id of [...own, ...SHARED_PASSIVE_IDS]) {
    const info = icons[ICONS[id]];
    const tree = treeOf(id);
    const d2Slot = info && info.sheet === charclass && info.page > 0 && (!tree || tree === info.page);
    // A D2 skill under its own name belongs on D2's tree for it: catch a wrong `tree` in a class module.
    if (import.meta.env.DEV && info?.sheet === charclass && tree && tree !== info.page && ICONS[id].replace(/\s/g, '').toLowerCase() === id.toLowerCase()) {
      console.error(`${kit.id}'s ${id} has tree ${tree}, but D2 has it on SkillPage ${info.page}`);
    }
    if (d2Slot && !taken.has(key(info.page, info.row, info.column))) place(id, { page: info.page as SkillPage, row: info.row, column: info.column });
    else if (own.includes(id)) unplaced.push(id);
  }

  for (const id of unplaced) {
    const page = treeOf(id);
    if (!page) continue;
    const from = Object.keys(skills).find((base) => skills[base].evolution?.into === id) as GameId | undefined;
    const base = from && slots.get(from);
    const want = base && base.page === page ? { row: base.row + 1, column: base.column } : { row: 1, column: 1 };
    let best: TreeSlot | null = null;
    let bestScore = Infinity;
    for (let row = 1; row <= TREE.rows; row++) {
      for (let column = 1; column <= TREE.columns; column++) {
        const k = key(page, row, column);
        // Nor where D2's close button sits, the bottom row's socket (HOR-1153).
        if (taken.has(k) || (row === TREE.rows && column === treeCloseColumn(kit.id, page))) continue;
        // Off D2's slots first, then below the base skill rather than above it, then in its column.
        const above = base && row <= base.row ? 10 : 0;
        const score = (d2.has(k) ? 100 : 0) + above + Math.abs(row - want.row) + 2 * Math.abs(column - want.column);
        if (score < bestScore) {
          bestScore = score;
          best = { page, row, column };
        }
      }
    }
    if (best) place(id, best);
  }
  return slots;
}

/**
 * A leaderboard run's hero's (HOR-2716): each of `ids` the tree has no slot for, in a free one: off D2's own slots and
 * the close's socket, on the page with the most room.
 */
function placeOffTree(kit: Kit, slots: Map<GameId, TreeSlot>, ids: GameId[], manifest: UiManifest) {
  const key = (page: number, row: number, column: number) => `${page}:${row}:${column}`;
  const charclass = CLASS_TREES[kit.id].charclass;
  const d2 = new Set(Object.values(manifest.skillIcons.skills).filter((i) => i.sheet === charclass && i.page).map((i) => key(i.page, i.row, i.column)));
  const taken = new Set([...slots.values()].map((at) => key(at.page, at.row, at.column)));
  const free = (page: number) => {
    const out: TreeSlot[] = [];
    for (let row = TREE.rows; row >= 1; row--) {
      for (let column = 1; column <= TREE.columns; column++) {
        const k = key(page, row, column);
        if (taken.has(k) || d2.has(k) || (row === TREE.rows && column === treeCloseColumn(kit.id, page))) continue;
        out.push({ page: page as SkillPage, row, column });
      }
    }
    return out;
  };
  for (const id of ids) {
    if (slots.has(id)) continue;
    const page = [1, 2, 3].sort((a, b) => free(b).length - free(a).length)[0];
    const at = free(page)[0];
    if (!at) continue;
    slots.set(id, at);
    taken.add(key(at.page, at.row, at.column));
  }
}

/** Where `cls`'s tree page `page` has its close button's socket, in the page's art (TREE_CLOSE_X). */
function treeCloseX(cls: string | undefined, page: number) {
  if (cls === 'warlock') return page === 2 ? 15 : 100;
  return (TREE_CLOSE_X[cls ?? ''] ?? TREE_CLOSE_X.sorceress)[page - 1] ?? TREE_CLOSE_X.sorceress[0];
}

/** The tree column whose bottom-row slot the close button's socket takes on `cls`'s page `page`. */
function treeCloseColumn(cls: string, page: number) {
  return Math.floor((treeCloseX(cls, page) - TREE.left) / TREE.stepX) + 1;
}

/** A row of D2 buttons for the portrait layout's tabs, `[tab, label]` each. */
function tabRow(tabs: [string, string][], show: (tab: string) => void) {
  const row = div('pt-tabs');
  for (const [tab, label] of tabs) {
    const button = document.createElement('button');
    button.dataset.tab = tab;
    button.textContent = label;
    button.onclick = () => show(tab);
    row.append(button);
  }
  return row;
}

/** Marks `screen`'s open tab (data-tab, for style.css) and its tab button. */
function setTab(screen: HTMLElement, tab: string) {
  screen.dataset.tab = tab;
  for (const button of screen.querySelectorAll<HTMLElement>('.pt-tabs button')) button.classList.toggle('open', button.dataset.tab === tab);
}

/** What the build has learned, from the HUD's loadout: synergies count it (skills.ts hardLevel). */
function learnedOf(loadout: LoadoutSlot[]): Learned {
  const passives: Learned['passives'] = {};
  const skills: Learned['skills'][number][] = [];
  for (const slot of loadout) {
    if (slot.kind === 'skill') skills.push({ id: slot.id, level: slot.level });
    else passives[slot.id] = slot.level;
  }
  return { skills, passives };
}

function kindOf(id: GameId): LoadoutSlot['kind'] {
  return id in SKILLS ? 'skill' : 'passive';
}

/** Whether `id` is an evolution, a skill only a chest brings (SkillDef.evolved): its icon wears a gold frame (HOR-1256). */
function isEvolution(id: GameId) {
  return kindOf(id) === 'skill' && !!SKILLS[id as SkillId].evolved;
}

/** Whether a chest will evolve the skill in `slot`. */
function isReady(slot: LoadoutSlot) {
  return slot.kind === 'skill' && !!slot.evolution?.ready;
}

/** What of an evolution's line changes its icons and hover: redrawn when a need is met. */
function evolutionKey(line: EvolutionLine | undefined) {
  return line ? line.head + line.needs.map((need) => (need.met ? 1 : 0)).join('') : '';
}

/** Darkens a skill button from the top while its cooldown runs. */
function setShutter(button: HTMLElement, cooldown: number) {
  const shutter = button.lastElementChild as HTMLElement | null;
  if (shutter) shutter.style.height = percent(cooldown);
}

function place(node: HTMLElement, [x, y, width, height]: Rect) {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
}

/** A grid of D2's cells at its spot on its panel: the inventory's or the stash's. */
function placeGrid(node: HTMLElement, grid: { x: number; y: number; cell: number }) {
  node.style.left = `${grid.x}px`;
  node.style.top = `${grid.y}px`;
  node.style.setProperty('--cell', `${grid.cell}px`);
}

function percent(fraction: number) {
  return `${Math.min(100, Math.max(0, fraction * 100))}%`;
}

/** An absolute URL, so CSS variables resolve the same wherever they're used. */
function url(file: string) {
  return `url("${href(file)}")`;
}

const href = (file: string) => new URL(asset(file), location.href).href;

/**
 * Fetches and decodes `hrefs` now and keeps them, for panel images CSS shows only once something happens (HOR-7960).
 * The poisoned globe's was fetched the first time a monster poisoned her, and until it came the globe drew nothing:
 * her life flashed empty as Andariel's poison landed. Held, they stay in the page's image cache for the run's swaps.
 */
export function warmImages(hrefs: string[], make: () => HTMLImageElement = () => new Image()) {
  return hrefs.map((src) => {
    const image = make();
    image.src = src;
    image.decode?.().catch(() => {});
    return image;
  });
}

function el(id: string) {
  return document.getElementById(id)!;
}

function div(className: string, id?: string) {
  const node = document.createElement('div');
  if (className) node.className = className;
  if (id) node.id = id;
  return node;
}

// ——— What a skill deals, in its hover (HOR-222) ———

/** A preview's colour for a number: green up, red down, white unchanged. */
function changeColor(change: Change): TextColor {
  return change ? CHANGE_COLORS[change] : 'white';
}

/** A skill's name on the stats panel in its hover's colour: gold for an evolution, yellow for an aura (a passive). */
function skillColor(skill: ShownDamage): TextColor {
  if (!(skill.id in SKILLS)) return 'yellow';
  return SKILLS[skill.id as SkillId].evolved ? 'gold' : 'blue';
}

/** What holding a skill costs (SkillDef.caveat, HOR-498), in red under its description. */
function caveatLines(def: { caveat?: string }): HoverLine[] {
  return def.caveat ? [{ text: def.caveat, color: 'red' }] : [];
}

/**
 * D2's damage lines under a skill's description: "Fire Damage: 42" (or "40-55"), what it comes to a second, and how:
 * its hits a cast and its recharge, critical strikes, synergies.
 */
function damageLines(d: ShownDamage | null): HoverLine[] {
  if (!d) return [];
  // An option that turns part of each hit to another element (HOR-2862, skillMods.ts convert): a line for each, as D2
  // writes a weapon's added fire under its damage.
  const parts: [Element, number][] = d.convert ? [[d.element, 1 - d.convert.share], [d.convert.to, d.convert.share]] : [[d.element, 1]];
  const lines: HoverLine[] = parts.map(([element, share]) => ({
    text: `${ELEMENT_DAMAGE[element]}: ${hitText({ min: d.min * share, max: d.max * share })}${d.per ? ` ${d.per}` : ''}`,
    color: 'white',
  }));
  if (d.perSecond === null) lines.push({ text: 'Its hits come as monsters strike you', color: 'grey' });
  else {
    lines.push({ text: `Per second: ${rateText(d.perSecond)}`, color: 'white' });
    // Its hits a cast; the recharge is every skill's own line (rechargeLines, HOR-3423), where "every X seconds" here read
    // as an attack rate.
    // What lands on the mark (HOR-6121: Charged Strike's thrust and 7 bolts), where its maths count fewer.
    const hits = d.landed ?? d.hits;
    const each = d.recharge === null ? `${roundTo(d.rate, 1)} hits a second` : hits === 1 ? 'One hit a cast' : `${hits} hits a cast`;
    lines.push({ text: each, color: 'grey' });
  }
  if (d.crit > 0) lines.push({ text: `${Math.round(d.crit * 100)}% chance of a critical strike, which doubles its physical damage`, color: 'grey' });
  if (d.synergy > 0) lines.push({ text: `Synergies: +${Math.round(d.synergy * 100)}% damage`, color: 'grey' });
  // Gear's -% to Enemy Resistance (and Lower Resist), counted in its damage a second (HOR-904), in D2's words (HOR-2423).
  if (d.pierce > 0) lines.push({ text: `-${d.pierce}% ${ENEMY_RESISTANCE[d.element]}`, color: 'grey' });
  return lines;
}

/** A skill's recharge under its description (HOR-3423), in grey; none for one that has none to show. */
function rechargeLines(seconds: number | null): HoverLine[] {
  return seconds === null ? [] : [{ text: rechargeLine(seconds), color: 'grey' }];
}

/** The Damage box's hover lines on the hero's skills (HOR-222): each one's hit and damage a second, the busiest first. */
function skillLines(skills: ShownDamage[]): HoverLine[] {
  if (skills.length === 0) return [];
  const sorted = [...skills].sort((a, b) => (b.perSecond ?? 0) - (a.perSecond ?? 0));
  return [
    { text: "Each skill's hit, and its damage a second:", color: 'white' },
    ...sorted.map((skill): HoverLine => ({
      text: `${skill.name}: ${hitText(skill)}${skill.perSecond === null ? '' : `, ${rateText(skill.perSecond, true)}/s`}`,
      color: skillColor(skill),
    })),
  ];
}

const roundTo = (n: number, digits: number) => String(Number(n.toFixed(digits)));
