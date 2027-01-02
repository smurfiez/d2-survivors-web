import { itemAlpha, type ItemIcon } from './itemArt.ts';
import { wholeNumber } from './numberText.ts';
import type { ChargesLeft } from './itemStats.ts';
import type { KeyRow } from './pandemonium.ts';
import type { ClassName } from './classes/kit.ts';
import { isPortrait } from './portrait.ts';
import { safeArea } from './safeArea.ts';
import { screenRect } from './screenRect.ts';
import { dropTap } from './dropGuard.ts';
import { CHARMS, cellAtPoint, dropAt, INVENTORY, STASH, STASH_PAGES, type Cell, type GridName, type GridSize, type Origin, type Placement, type StashPage, type StashTab } from './itemGrid.ts';
import { itemTempersOn, temperMark } from './forgeView.ts';
import { canEquip, CHARM_LINE, describeItem, isActive, isCharm, isEssence, isJewel, isStackable, isWirtsLeg, itemClasses, itemSize, runewordBaseType, runewordBaseTypes, runewordPicture, sellPrice, socketAt, socketFill, socketSpots, stackCount, type EquipSlot, type Item, type ItemLine, type Wearer } from './items.ts';
import { faultLine, itemFault } from './saveCheck.ts';
import type { EssenceCount } from './essences.ts';
import { collectionToCompare, layoutCompare, placeItemBox, wornToCompare, type Area } from './itemCompare.ts';
import { heroDoll, HERO, slotOrigin, type PaperDoll } from './paperDoll.ts';
import { isCodex, isQuestItem } from './questItems.ts';
import type { GearPreview, HeroNumbers, StatView } from './heroStats.ts';
import type { StatPage } from './statPages.ts';
import { ATTRIBUTE_DEFS, ATTRIBUTES, type Attribute } from './upgrades.ts';
import { hitText, rateText, totalDamage, type ShownDamage } from './skillDamage.ts';
import { tr, trItem } from './lang/index.ts';
import { withKey } from './keys.ts';
import { TOUCH } from './config.ts';
import { GEAR_SET_EMPTY, GEAR_SET_FILL, GEAR_SET_KEEP, GEAR_SET_WEAR, gearSetCount, gearSetName } from './gearSets.ts';
import { rangesShown, watchRanges } from './statRanges.ts';
import { itemText, searchWords, tabItems, textMatches } from './stashSearch.ts';
import { inputMode } from './padPrompts.ts';
import { stepTab, wheelStep, WHEEL_START } from './stashWheel.ts';
import { clickedTwinChoice, heldTwinChoice, KEEP_ALL_CLICK, KEEP_ALL_OFF, KEEP_ALL_ON, SELL_ALL_CLICK, SELL_ALL_ON, TWIN_CHOICE_TAP, TWIN_CHOICE_WORDS, TWIN_LABELS, twinChoice, twinLine, type LootFilter, type TwinChoice } from './lootFilter.ts';
import { BASE_TYPE_LABELS, basesLine, COLLECT_BUTTON, collectLine, collectionTone, collectTapAgain, keepKey, KEPT_COPY, keptOn, matches, NOT_IN_COLLECTION, rollsBetter, runewordBases, slotKey, UNIQUES_SEARCH_HINT, UNIQUE_CATEGORIES, UNIQUE_SLOTS, uniqueSlot, type UniqueCategory, type UniqueSlot } from './uniquesTab.ts';
import { COLLECT_GEMS_BUTTON, GEMS_TAB_NOTE, collectGemsLine, collectGemsTapAgain } from './gemsTab.ts';
import type { SortMode } from './gridSort.ts';

export interface CharacterView {
  /** The class playing (or picked last, between runs): "Amazon". */
  className: string;
  /** D2's stats, with what each does here (HOR-222); `tree` marks the +skills of one of the class's skill trees. */
  stats: StatView[];
  /** What each skill the hero holds deals, a hit and a second (HOR-222). */
  skills: ShownDamage[];
  /** The extra pages behind the stats panel's page arrows (statPages.ts, HOR-5891); unset, none (another player's hero). */
  pages?: StatPage[];
  /**
   * What wearing `item` would make of the numbers (HOR-222): in `slot`, held over it, else where equipping puts it.
   * Null where it doesn't go; a refusal where the hero can't wear it.
   */
  preview?: (item: Item, slot?: EquipSlot) => GearPreview | null;
  /**
   * D2's unspent stat points (HOR-389), in a run with some banked: `spend` puts up to `count` on an attribute: one, 5
   * (Ctrl, HOR-4931) or every one there is (Shift, Infinity). Missing with none.
   */
  points?: {
    unspent: number;
    spend: (attribute: Attribute, count: number) => void;
    /** What a click puts on: 1, or a Lam Esen's Tome's 5 at once (HOR-1636). */
    step?: number;
  };
  /** What Charsi pays for an item, her Sell Price ranks with it (meta.ts charsiPays, HOR-1269); unset, the item's own price. */
  salePrice?: (item: Item) => number;
  /** In a run, the charges an item has left (gearSkills.ts chargesLeft, HOR-3570): its box's "(12/30 Charges)"; unset, full. */
  chargesLeft?: (item: Item) => ChargesLeft | undefined;
  /** Why a quest item does nothing for the hero, a copy (cainRewards.ts copyLine, HOR-2578): its box says so in red. */
  copyLine?: (item: Item) => string | null;
  /**
   * Whether the stash's Uniques tab keeps one of a unique's or a set item's name (uniquesTab.ts collectionLine,
   * HOR-3143): its box's line under its name, green while it's missing and grey once kept. Unset, none (another
   * player's hero, inspected).
   */
  collection?: (item: Item) => { text: string; kept: boolean } | null;
  /**
   * Tyrael's wings (HOR-3194), once they're the save's: whether this hero wears them, and their picture (the first frame
   * of their sheet, wings.ts wingsPicture; null without it). The paper doll's 1×1 button by the body armour shows them
   * lit or dim, and a click or tap puts them on or takes them off (CharacterActions.wearWings). Unset before.
   */
  wings?: { worn: boolean; picture: { url: string; width: number; height: number; columns: number; rows: number } | null };
  /** Whose gear this is: the doll shows that class's set, and items it can't use show in red. */
  cls: ClassName;
  /**
   * The Pandemonium Event's keys the save holds (HOR-6490, pandemonium.ts keyRow), every hero's, in the inventory's
   * corner right of the gold, once her class's Terror tiers are open; unset before, and on an inspected hero.
   */
  keys?: KeyRow;
  /**
   * The essences' counts (HOR-8315, essences.ts essenceRow), every hero's, beside the keys in the same corner, shown with
   * them: once her class's Terror tiers are open or the save holds an essence; unset before, and on an inspected hero.
   */
  essences?: EssenceCount[];
  /**
   * The hero's character level, which a unique's per-level properties read at ("Based on Character Level") and items'
   * Required Level is held to (HOR-451); between runs outside the camp, the level her next run starts at (HOR-4352).
   */
  level: number;
  equipped: Partial<Record<EquipSlot, Item>>;
  /** What the hero carries, its own inventory. */
  inventory: Placement[];
  /**
   * Her Charms window (HOR-1367), as it lies, where she has one (not a leaderboard run's hero from before charms), and
   * what its charms give, a line a stat (items.ts charmTotalsLines).
   */
  charms?: Placement[];
  charmLines?: ItemLine[];
  /** The stash (HOR-405), at Charsi's between runs; null where it can't be reached (in a run). */
  stash: StashView | null;
  /** The item in the hand (HOR-181), or null. */
  held: Item | null;
  /**
   * Whether her Charms window refuses `item` dropped there, swapping `swap` (HOR-6129: meta.ts charmRefusal, as the drop
   * asks): its cells light red under it. Only read with an item in her hand, so never on an inspected hero.
   */
  refusesCharm?: (item: Item, swap: Item | null) => boolean;
  /** The item's D2 inventory art, or null to show its name instead. */
  icon: (item: Item) => ItemIcon | null;
  /** A rune's picture by name (HOR-180): the Uniques tab's runeword stone wears one. */
  runeIcon?: (rune: string) => ItemIcon | null;
  /** D2's empty socket (HOR-4663), drawn over an item with sockets under the mouse. */
  socketIcon?: ItemIcon | null;
  /**
   * The mercenary, his panel open (HOR-1682): item boxes add D2's Required Strength and Dexterity and read the three
   * requirements against him, red where he falls short.
   */
  wearer?: Wearer;
  /** Whether her runs count (HOR-2926, leaderboardView.ts standingMarks): red lines on the stats panel's stone, none while they do. */
  runs?: { text: string; color: 'white' | 'blue' | 'gold' | 'red' | 'grey' }[];
  /**
   * A leaderboard run's hero, inspected (HOR-2716, leaderboardInspect.ts): read only. Her name and level in the stats
   * panel's header, where the playing hero's are "Survivor" and the last run's; her build on her class's skill tree
   * (d2hud.ts inspectBuild), her marks on the stats panel. She sends no inventory: her grid stays empty.
   */
  inspect?: {
    name: string;
    level: number;
    xp: number;
    xpToNext: number;
    /** Her marks (red) and notes, on the stats panel's stone. */
    marks: { text: string; color: 'white' | 'blue' | 'gold' | 'red' | 'grey' }[];
    /** Her build on her class's skill tree (d2hud.ts inspectTree): her skills and passives by game id, their levels and modifiers (HOR-3048). */
    build: { skills: { id: string; level: number; mod?: string }[]; passives: { id: string; level: number; mod?: string }[] };
    /** Her mercenary's panel, when the run carries him (HOR-2716): the Mercenary button, O and a phone's tab open it. */
    merc?: () => void;
    /**
     * The weapon set in her hands (HOR-9007, leaderboardInspect.ts inspectView), lit on the inventory's I / II tabs, and
     * whether the run carries her set put away (`two`): without it, II shows greyed and does nothing.
     */
    weaponSet?: { set: 1 | 2; two: boolean };
  };
}

export interface CharacterActions {
  /**
   * Right-click, or a finger's hold: puts an inventory or stash item on where equipping puts it (items.ts equipSlotFor),
   * or in `at` (the harness's pick of a dual wielder's hand, HOR-374), what comes off going where it lay.
   */
  equip: (item: Item, at?: EquipSlot) => void;
  /** Right-click, or a finger's hold, on worn gear: into the inventory's first free cell. */
  unequip: (slot: EquipSlot) => void;
  sell: (item: Item) => void;
  /** From the hero's inventory into the stash's open tab, and back (HOR-145, HOR-405); missing where there's no stash. */
  toStash?: (item: Item) => void;
  fromStash?: (item: Item) => void;
  /** Opens another tab of the stash (HOR-405), an item in hand or not, or its Uniques tab (HOR-846). */
  openStashTab?: (tab: StashPage) => void;
  /**
   * Puts the item in hand into its place on the Uniques tab (HOR-846). A twin of the one kept there is refused, but for
   * one that rolls better, which swaps in, the kept one coming up into the hand (HOR-3896).
   */
  keepHeld?: () => void;
  /** The stash's Collect button (HOR-3896): every unique, set item and runeword the Uniques tab lacks into it. */
  collectAll?: () => void;
  /** The Gems tab's Collect gems button (2027-01-02): every jewel in the inventory into the Gems tab. */
  collectGems?: () => void;
  /** The Sort/Compact/Arrange buttons (QoL suite #11): sort or compact the inventory, Charms window or a stash tab. */
  sortGrid?: (grid: GridName, mode: SortMode) => void;
  /** A kept card's Swap (HOR-3896): `twin`, rolling better, into the Uniques tab, the kept one into the cell it left. */
  swapTwin?: (twin: Item) => void;
  /**
   * A kept card's KEEP or SELL (HOR-5272, HOR-9330): the LOOT FILTER keeps every copy of `item` found (`keep`), sells
   * every one (`sell`), or lets its line decide again (`line`); a click gives lootFilter.ts clickedTwinChoice, a
   * right-click or a finger's hold heldTwinChoice.
   */
  keepAll?: (item: Item, choice: TwinChoice) => void;
  /**
   * The stash's gear sets (HOR-8608, gearSets.ts): set `index` put on, or what she wears saved in it; missing outside
   * the camp.
   */
  wearGearSet?: (index: number) => void;
  saveGearSet?: (index: number) => void;
  /** A phone's Stash or Inventory button (HOR-2256): the item in hand across, from the stash or into it. */
  moveHeld?: () => void;
  /** Picks an item up into the hand (HOR-181): off its cell, or off the paper doll, which takes it off. */
  pickUp: (item: Item, from: Origin) => void;
  /**
   * Puts the item in hand down with its top-left at `cell`: on free cells, or swapped for the one item under it. A jewel
   * put down on one of an item's sockets names it in `socket` (HOR-6137).
   */
  putDown: (grid: GridName, cell: Cell, socket?: number) => void;
  /** Puts the item in hand on in `slot`, by the equip rules; what was there comes up into the hand. `socket` as putDown's. */
  wear: (slot: EquipSlot, socket?: number) => void;
  /** Sells the item in hand to Charsi, put down on her panel; missing where she isn't. */
  sellHeld?: () => void;
  /**
   * Whether selling the item in hand asks first (HOR-8023): it came off the paper doll, so a stray tap on Sell beside
   * Stash doesn't sell what the hero wears. From the inventory or the stash it sells at once (the owner, 15 Nov: asking
   * there is friction).
   */
  sellAsks?: () => boolean;
  /** Puts the item in hand back where it came from; false with nothing in hand. */
  release: () => boolean;
  /**
   * Drops the item in hand on the ground at the hero's feet (HOR-213), put down outside the panels in a run; missing
   * between runs, where it stays in the hand.
   */
  drop?: () => void;
  /**
   * Where there's no `drop` but D2 would have ground (the camp, HOR-1301): an item put down outside the panels stays in
   * the hand and the hero says D2's "I can't".
   */
  cantDrop?: () => void;
  close: () => void;
  /** Puts Tyrael's wings on the hero or takes them off (HOR-3194): the paper doll's wings button; missing where it isn't. */
  wearWings?: (on: boolean) => void;
  /** Larzuk's Essence clicked (a finger's second tap) beside the keys (HOR-8315): one off the count into the hand to use. */
  liftEssence?: (stack: Item) => void;
}

export type { Placement };

/** The wings button's name, in its hover and for a screen reader (HOR-3194). */
export const WINGS_NAME = "Tyrael's Wings";

/** The Charms window's lower pane with no charm in it (HOR-1367): what it's for. */
export const CHARMS_EMPTY = 'A charm counts only while it lies here';

/** A charm's box anywhere but the Charms window, in red (HOR-3454): one carried in the inventory read as broken. */
export const CHARM_IDLE = 'Gives nothing until it lies in the Charms Window';

/**
 * A charm's line that names the Charms window (items.ts CHARM_LINE, CHARM_IDLE) with the key that opens it after it, as
 * the window's button hover does: "Keep in the Charms Window to Gain Bonus (H)" (HOR-6407: D2 has none, and players
 * couldn't find it). The line alone on a touch screen or with the key unbound; `translate` puts both in the game's
 * language apart.
 */
export const charmsKeyed = (line: string, touch = TOUCH, translate: (text: string) => string = tr) => withKey(line, 'charms', touch, translate);

/**
 * The red line a charm's box ends on while it lies anywhere but the hero's Charms window (`charms`, the window's
 * placements): the inventory, the stash, the hand, a trade window. None in the window, on other gear, or where the box
 * has no window to read.
 */
export function charmIdleLine(item: Item, charms: readonly Placement[] | undefined): string | null {
  return isCharm(item) && charms && !charms.some((p) => p.item === item) ? CHARM_IDLE : null;
}

/** What a paper doll's slots do: the hero's are CharacterActions' own, another doll's its owner's (Game's gearActions). */
export type DollActions = Pick<CharacterActions, 'pickUp' | 'unequip' | 'wear'>;

/**
 * Another paper doll on the screen beside the hero's (HOR-1690), drawn into its own container: the merc's, in his
 * panel (HOR-179). Its owner's worn set at the owner's level, and what its slots do.
 */
export interface DollNodes {
  node: HTMLElement;
  doll: PaperDoll;
  equipped: Partial<Record<EquipSlot, Item>>;
  level: number;
  actions: DollActions;
}

/**
 * The stash as the screen shows it (HOR-405): the tab open, what lies on each of the hero's four, and what the Uniques
 * tab keeps (HOR-846), by place: a unique's one copy, a runeword's one on each kind of base (HOR-6356).
 */
export interface StashView {
  open: StashPage;
  tabs: Record<StashTab, Placement[]>;
  uniques: Map<string, Item[]>;
  /** How many items the Collect button would put on the Uniques tab (HOR-3896, uniquesTab.ts toCollect); none greys it. */
  collect?: number;
  /** How many jewels the inventory holds for the Gems tab's Collect gems button (2027-01-02); none greys it. */
  gems?: number;
  /**
   * The twins in the inventory or a tab she reaches that roll better than the copy kept (uniquesTab.ts betterTwins), by
   * the kept copy's key (keepKey, HOR-3896): the kept one's card offers to swap.
   */
  better?: Map<string, Item>;
  /** The save's LOOT FILTER (HOR-5272): a kept card shows its KEEP where its line takes twins off the floor. */
  filter?: LootFilter;
  /** Where a phone's Move button sends the item in hand (HOR-2256): the inventory if it came from the stash, else the stash. */
  heldGoes?: 'stash' | 'inventory';
  /** Her gear sets (HOR-8608): how many items each names, null for an empty one; unset where the stash offers none. */
  gearSets?: (number | null)[];
}

/** What the stash's gear set buttons do (HOR-8608): set `index` worn, or what she wears saved in it. */
export interface GearSetButtons {
  wear(index: number): void;
  save(index: number): void;
}

/**
 * The stash's tabs' names: the hero's own, then the six every hero shares (HOR-7065), each by its number, as six of
 * D2R's "Shared" don't fit across the grid (the note under it says what the open one is for); then the Uniques tab
 * (HOR-846).
 */
export const STASH_TAB_LABELS: Record<StashPage, string> = {
  personal: 'Personal',
  shared1: '1',
  shared2: '2',
  shared3: '3',
  shared4: '4',
  shared5: '5',
  shared6: '6',
  gems: 'Gems',
  uniques: 'Uniques',
};

/** What the open tab is for, under the stash's grid. */
export const STASH_TAB_NOTES: Record<'personal' | 'shared' | 'gems', string> = { personal: 'Only this hero can reach it', shared: 'Every hero can reach it', gems: GEMS_TAB_NOTE };

/** Which STASH_TAB_NOTES line the open stash page shows (2027-01-02): the Gems tab has its own, the numbered ones share. */
export function stashNotePage(open: StashPage): 'personal' | 'shared' | 'gems' | 'uniques' {
  return open === 'personal' || open === 'gems' || open === 'uniques' ? open : 'shared';
}

/** The stash's big collect button for the open page (2027-01-02): Collect gems on the Gems tab, Collect for the Uniques tab. */
export interface StashCollectChoice {
  gemsTab: boolean;
  count: number;
  label: 'Collect gems' | 'Collect';
  buttonLine: string;
  line: string;
  tapAgain?: string;
  greyed: boolean;
}

/** What the stash's big stone says and does for `stash`'s open page: its label, lines, count, greyed and touch second tap. */
export function stashCollectChoice(stash: Pick<StashView, 'open' | 'gems' | 'collect'>): StashCollectChoice {
  const gemsTab = stash.open === 'gems';
  const count = gemsTab ? (stash.gems ?? 0) : (stash.collect ?? 0);
  return {
    gemsTab,
    count,
    label: gemsTab ? 'Collect gems' : 'Collect',
    buttonLine: gemsTab ? COLLECT_GEMS_BUTTON : COLLECT_BUTTON,
    line: gemsTab ? collectGemsLine(count) : collectLine(count),
    tapAgain: gemsTab ? collectGemsTapAgain(count) : collectTapAgain(count),
    greyed: count === 0,
  };
}

/** How many of D2's uniques the Uniques tab keeps (HOR-846), of them all or of a category's `total`. */
export function uniquesCount(kept: number, total = UNIQUE_SLOTS.length) {
  return `${kept} / ${total}`;
}

// On a touch screen a tap picks an item up (its box shows while it's in hand) and the next tap puts it down; holding
// an item this long puts it on or takes it off, as a right-click does; holding a stat's "+" spends every point.
export const HOLD_MS = 600;
/** How far a finger on an item moves before it's a drag (HOR-3701): the item comes up and goes down where it lifts. */
export const DRAG_PX = 10;
/** The item lists that scroll, where an upright swipe scrolls rather than drags (HOR-3815; style.css's pan-y). */
const SCROLLING_LISTS = '#stash .uq-list';
/** What a stat's "+" Ctrl-click spends (HOR-4931): a respec's hundreds of points split without hundreds of clicks. */
export const CTRL_POINTS = 5;
/**
 * A stat "+"'s hover lines (HOR-3052, HOR-4931): how to spend 5 points at once, and every point, as the screen's input
 * does it. A mouse's hold spends nothing (holdForAll is a finger's), so a mouse is told Shift-click alone, and a touch
 * screen, with no Ctrl or Shift, its long press (HOR-8085: "Shift-click or hold" sent a mouse player holding).
 */
export const pointHints = (touch = TOUCH): string[] => (touch ? ['Hold: all points'] : [`Ctrl-click: ${CTRL_POINTS} points`, 'Shift-click: all points']);

/** How many points a click on a stat's "+" spends: every one with Shift, 5 with Ctrl (HOR-4931), else one. */
export function clickPoints(e: { shiftKey: boolean; ctrlKey: boolean }) {
  return e.shiftKey ? Infinity : e.ctrlKey ? CTRL_POINTS : 1;
}

/**
 * A stat's "+" (HOR-389): `spend` is called with how many points to put on, at most (Infinity for all of them). A click
 * spends one, Ctrl-click 5, Shift-click or a finger's long press every one (HOR-3052, HOR-4931). A Mac's browser takes
 * Ctrl-click for a right-click: it comes as a contextmenu with Ctrl held and no click, so that spends the 5 too, once.
 */
export function statPlus(button: HTMLElement, spend: (count: number) => void) {
  holdForAll(button, () => spend(Infinity));
  let ctrlMenu = false;
  button.addEventListener('pointerdown', () => (ctrlMenu = false));
  button.addEventListener('contextmenu', (e) => {
    if (!(e as MouseEvent).ctrlKey) return;
    ctrlMenu = true;
    spend(CTRL_POINTS);
  });
  button.addEventListener('click', (e) => {
    // Should a Mac's browser send the click besides its menu, the menu has spent this press's 5.
    if (ctrlMenu && e.ctrlKey) {
      ctrlMenu = false;
      return;
    }
    spend(clickPoints(e));
  });
}

/**
 * A finger held HOLD_MS on a stat's "+" spends every point (`all`), as its Shift-click does (HOR-3052): a touch screen
 * has no Shift, and after Akara's re-draft a phone player tapped it hundreds of times. The press that did so adds no
 * point besides.
 */
export function holdForAll(button: HTMLElement, all: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const cancel = () => clearTimeout(timer);
  button.addEventListener('pointerdown', (e) => {
    held = false;
    cancel();
    if ((e as PointerEvent).pointerType !== 'touch') return;
    timer = setTimeout(() => {
      held = true;
      all();
    }, HOLD_MS);
  });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(end, cancel);
  // A long press's own menu on some phones.
  button.addEventListener('contextmenu', (e) => e.preventDefault());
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
// Room kept between a hover box and the screen's edges, and between it and its item.
const EDGE = 8;
const GAP = 8;
// A finger's item in hand is drawn this far above the finger, so the finger doesn't hide it.
const FINGER_GAP = 24;

/** Each tile's item and the box that describes it, for the tile under a still mouse once the screen is redrawn. */
const tiles = new WeakMap<HTMLElement, { item: Item; tooltip: ItemTooltip; carried: boolean }>();

/** A slot on the screen and the doll it's of, for the tint under the item in hand. */
interface SlotOnScreen {
  box: HTMLElement;
  doll: PaperDoll;
}

/** A grid on the screen: its items as they lie, its empty cells, its tiles, and the tint under the item in hand. */
interface GridOnScreen {
  name: GridName;
  size: GridSize;
  node: HTMLElement;
  items: Item[];
  tiles: Map<Item, HTMLElement>;
  footprint: HTMLElement;
}

/**
 * The hand (HOR-181), as D2's cursor carries an item: drawn in its inventory art where the pointer is, over everything
 * on the screen, with the system cursor hidden. It outlives each redraw of the screen and its tabs.
 */
const hand = {
  node: null as HTMLElement | null,
  item: null as Item | null,
  /** Where the pointer last was, and whether it was a finger. */
  x: -1,
  y: -1,
  touch: false,
  /** The grid cell's size on the screen, from the last grid that showed. */
  cell: 0,
  /** The item a finger's tap outside the panels asked to drop (HOR-213): the next tap outside drops it. */
  asked: null as Item | null,
  /** A finger dragging the item in hand (HOR-3701): it goes down where the finger lifts. */
  dragging: false,
};

/** The screen as last drawn, which the hand's pointer listeners read. */
let screen: {
  view: CharacterView;
  actions: CharacterActions;
  grids: GridOnScreen[];
  slots: SlotOnScreen[];
  /** The stash's Uniques tab (HOR-846), while it's the page open. */
  uniques: UniquesOnScreen | null;
  tooltip: ItemTooltip;
  /** The gear a carried item compares with (HOR-1605): the hero's, or with his panel open the merc's. */
  worn: Partial<Record<EquipSlot, Item>>;
  /** The Uniques tab's copies by name while the stash is open (HOR-3326), which a carried unique compares with too. */
  collection: ReadonlyMap<string, readonly Item[]> | null;
} | null = null;

/**
 * Renders the stats panel, the hero's paper doll, the inventory grid and (between runs) the stash into their containers,
 * and any other paper doll (`dolls`, HOR-1690) into its own.
 */
export function renderCharacter(
  nodes: {
    stats: HTMLElement;
    paperdoll: HTMLElement;
    inventory: HTMLElement;
    /** The Charms window's grid (HOR-1367). */
    charms?: HTMLElement;
    stash: HTMLElement;
    /** The stash's tabs along its top (HOR-405). */
    stashTabs: HTMLElement;
    /**
     * Draws them on D2's panel art, the Uniques tab's count (HOR-846) and the Collect button (HOR-3896, `collect`); plain
     * buttons without it.
     */
    stashTabs$?: (stash: StashView, open: (tab: StashPage) => void, collect?: () => void, sets?: GearSetButtons, collectGems?: () => void) => void;
    /** Prints a line in D2's small font, gold or grey, at most `width` wide: the Uniques tab's cards (HOR-846). */
    text$?: TextPrinter;
    tooltip: HTMLElement;
    sellTo?: HTMLElement[];
    /** The screen around the panels, where the item in hand is dropped in a run (HOR-213). */
    screen?: HTMLElement;
    /**
     * Draws the stats panel, with the numbers an item would bring beside them while one is previewed (HOR-222); the
     * plain rows below without it.
     */
    stats$?: (preview: HeroNumbers | null) => void;
    /** Portrait's Drop button, under the inventory while an item is in hand in a run (HOR-214). */
    dropButton?: HTMLElement;
    /** The touch Sell button: in the Drop button's place at Charsi's (HOR-393), beside it in a run (HOR-1266). */
    sellButton?: HTMLElement;
    /** The touch Stash or Inventory button (HOR-2256): the item in hand across, with the stash open. */
    moveButton?: HTMLElement;
    /** Paper dolls besides the hero's: the merc's (HOR-179). */
    dolls?: DollNodes[];
  },
  view: CharacterView,
  actions: CharacterActions,
) {
  const tooltip = new ItemTooltip(nodes.tooltip, view);
  tooltip.hide();
  statsPanel = nodes.stats;
  printText = nodes.text$ ?? null;
  socketArt.socket = view.socketIcon ?? null;
  socketArt.icon = view.icon;
  socketArt.rune = view.runeIcon ?? null;
  followPointer();
  listenCompare();

  const drawStats = nodes.stats$ ?? ((preview: HeroNumbers | null) => plainStats(nodes.stats, view, preview));
  previews = { view, draw: drawStats, item: null, slot: null, cache: new Map() };
  drawStats(null);

  const slots = [
    ...dollView(nodes.paperdoll, heroDoll(view.cls), view.equipped, view.level, actions, view, tooltip),
    ...(nodes.dolls ?? []).flatMap((d) => dollView(d.node, d.doll, d.equipped, d.level, d.actions, view, tooltip)),
  ];
  // Tyrael's wings, once they're the save's (HOR-3194): their button by the body armour.
  if (view.wings && actions.wearWings) nodes.paperdoll.append(wingsButton(view.wings, actions.wearWings));

  // A click picks an item up; Shift-click sells, and Ctrl-click (D2's way to move an item across) puts it in the stash
  // with the stash open. A right-click (a finger's hold) puts it on.
  const { toStash, fromStash } = actions;
  sortGridNow = actions.sortGrid ?? null;
  const grids: GridOnScreen[] = [
    gridView(nodes.inventory, 'inventory', INVENTORY, view.inventory, view, tooltip, (placed) => ({
      click: (e) => {
        if (e.shiftKey) actions.sell(placed.item);
        else if (toStash && (e.ctrlKey || e.metaKey)) {
          // Into the Uniques tab (HOR-846), its list turns to it.
          if (view.stash?.open === 'uniques' && uniqueSlot(placed.item) && !keptOn(view.stash.uniques, placed.item)) uniquesUi.focus = slotKey(placed.item);
          toStash(placed.item);
        }
        else actions.pickUp(placed.item, { grid: 'inventory', x: placed.x, y: placed.y });
      },
      secondary: () => actions.equip(placed.item),
    })),
  ];
  // The Charms window (HOR-1367): a click picks a charm up, a right-click (a finger's hold) takes it out to the
  // inventory; with a charm in hand a click puts it down there. On an inspected hero, whose items don't move, a finger's
  // first tap shows its box as worn gear's does (HOR-3277): the pick-up that shows it by the hand does nothing there.
  if (nodes.charms && view.charms) {
    grids.push(
      gridView(nodes.charms, 'charms', CHARMS, view.charms, view, tooltip, (placed) => ({
        click: () => actions.pickUp(placed.item, { grid: 'charms', x: placed.x, y: placed.y }),
        secondary: () => actions.equip(placed.item),
        peek: !!view.inspect,
      })),
    );
  } else nodes.charms?.replaceChildren();
  // Nothing sells from the stash, as in D2 (but for an item put down on Charsi's panel); Ctrl-click takes it out. Its
  // open tab's grid is the one on screen (HOR-405); the item in hand stays in hand as another tab opens.
  const stash = view.stash;
  let uniques: UniquesOnScreen | null = null;
  if (stash && fromStash) {
    const tab = stash.open;
    let grid: GridOnScreen | null = null;
    if (tab === 'uniques') uniques = uniquesView(nodes.stash, stash.uniques, stash.better ?? new Map(), stash.filter, view, tooltip, actions);
    else {
      grid = gridView(nodes.stash, tab, STASH, stash.tabs[tab], view, tooltip, (placed) => ({
        click: (e) => {
          if (e.ctrlKey || e.metaKey) fromStash(placed.item);
          else actions.pickUp(placed.item, { grid: tab, x: placed.x, y: placed.y });
        },
        secondary: () => actions.equip(placed.item),
      }));
      grids.push(grid);
    }
    const open = (picked: StashPage) => {
      if (picked !== stash.open) actions.openStashTab?.(picked);
    };
    const { wearGearSet, saveGearSet } = actions;
    const sets: GearSetButtons | undefined = wearGearSet && saveGearSet ? { wear: wearGearSet, save: saveGearSet } : undefined;
    const collectGems = actions.collectGems;
    if (nodes.stashTabs$) nodes.stashTabs$(stash, open, actions.collectAll, sets, collectGems);
    else plainStashTabs(nodes.stashTabs, stash, open, actions.collectAll, sets, collectGems);
    // The mouse wheel steps through the tabs (HOR-8671), over the open tab and over the tabs themselves.
    nodes.stash.onwheel = nodes.stashTabs.onwheel = (e) => stashWheel(e, stash.open, open);
    showUniquesBar(nodes.stash, tab === 'uniques');
    // The stash's own search on its other tabs (HOR-3188): the open tab's matches stand out, and each tab with any says so.
    const searchStash = () => markSearch(grid, stash, view, nodes.stashTabs);
    showStashSearch(nodes.stash, tab !== 'uniques', searchStash);
    searchStash();
  } else {
    showUniquesBar(nodes.stash, false);
    // Closed, the search is let go of: nothing of it is kept.
    stashUi.query = '';
    showStashSearch(nodes.stash, false, () => {});
    nodes.stash.onclick = null;
    nodes.stash.onwheel = nodes.stashTabs.onwheel = null;
    nodes.stash.replaceChildren();
    nodes.stashTabs.replaceChildren();
  }

  for (const panel of nodes.sellTo ?? []) sellOnto(panel);
  if (nodes.screen) dropOutside(nodes.screen);
  // Only in a run is there ground to drop on: style.css shows the Drop button while an item is in hand then.
  nodes.screen?.classList.toggle('can-drop', !!actions.drop);
  if (nodes.dropButton) dropButtonOn(nodes.dropButton);
  // Only where Charsi buys is there a Sell button: style.css shows it while an item is in hand then.
  if (nodes.sellButton) sellButtonOn(nodes.sellButton);
  nodes.sellButton?.classList.toggle('can-sell', !!actions.sellHeld);
  // With the stash open, a phone's Stash or Inventory button moves the item in hand across (HOR-2256): style.css shows it
  // while an item is in hand, named for where it goes.
  if (nodes.moveButton) moveButtonOn(nodes.moveButton);
  const goes = stash && actions.moveHeld ? stash.heldGoes : undefined;
  nodes.moveButton?.classList.toggle('can-move', !!goes);
  if (nodes.moveButton && goes) nodes.moveButton.textContent = MOVE_LABELS[goes];
  // QoL suite #11: the plain screen's Sort and Arrange buttons where D2's stone buttons aren't drawn.
  if (!document.body.classList.contains('d2ui')) plainSortButtons(nodes, view);
  syncSortButtons(view);
  // His panel open (view.wearer), the boxes read against him, and so does compare.
  const worn = view.wearer ? (nodes.dolls?.[0]?.equipped ?? {}) : view.equipped;
  screen = { view, actions, grids, slots, uniques, tooltip, worn, collection: stash && fromStash ? stash.uniques : null };
  holdItem(view);
}

/** The plain screen's Sort and Arrange buttons, made once per panel: beside the inventory's hint and the Charms grid. */
function plainSortButtons(nodes: { inventory: HTMLElement; charms?: HTMLElement }, view: CharacterView) {
  const panel = nodes.inventory.parentElement;
  if (panel && !panel.querySelector<HTMLElement>('.plain-inventory-sort')) {
    const button = document.createElement('button');
    button.className = 'plain-sort plain-inventory-sort';
    button.dataset.sortGrid = 'inventory';
    button.textContent = tr('Sort');
    button.onclick = (e) => {
      e.stopPropagation();
      runSortGrid('inventory', (e as MouseEvent).shiftKey ? 'compact' : 'sort');
    };
    holdForAll(button, () => runSortGrid('inventory', 'compact'));
    panel.append(button);
  }
  if (view.charms && nodes.charms) {
    const panel = nodes.charms.parentElement;
    if (panel && !panel.querySelector<HTMLElement>('.plain-charm-sort')) {
      const button = document.createElement('button');
      button.className = 'plain-sort plain-charm-sort';
      button.dataset.sortGrid = 'charms';
      button.textContent = tr('Arrange');
      button.onclick = (e) => {
        e.stopPropagation();
        runSortGrid('charms', (e as MouseEvent).shiftKey ? 'compact' : 'sort');
      };
      holdForAll(button, () => runSortGrid('charms', 'compact'));
      panel.append(button);
    }
  }
}

/** Greys the Sort buttons while an item is in hand or the grid has nothing to pack. */
function syncSortButtons(view: CharacterView) {
  for (const button of document.querySelectorAll<HTMLElement>('[data-sort-grid]')) {
    const grid = button.dataset.sortGrid as GridName;
    const empty =
      grid === 'inventory' ? view.inventory.length === 0 : grid === 'charms' ? (view.charms?.length ?? 0) === 0 : (view.stash?.tabs[grid as StashTab]?.length ?? 0) === 0;
    button.classList.toggle('greyed', !!view.held || empty);
  }
}

/**
 * Lets go of the hand as the screen closes: the item itself goes back where it came from with the screen's close
 * (Game's putBack), so this only clears what draws it.
 */
export function letGo() {
  screen = null;
  previews = null;
  hand.item = null;
  setAsked(null);
  hand.node?.remove();
  hand.node = null;
  document.body.classList.remove('holding');
}

/** The wheel's turn over the stash (stashWheel.ts wheelStep), kept between its events while the game is open. */
let wheelState = WHEEL_START;

/**
 * The mouse wheel over the open stash or its tabs (HOR-8671): the next tab down, the one before up (stashWheel.ts),
 * `pick` opening it as a click on its tab does, an item in hand or not. Never over what already scrolls with the wheel,
 * the Uniques tab's list, which keeps it, and never for a pad's stick sent as the wheel (HOR-1205: padControl.ts turns
 * the input back to keys first for the player's own wheel). The page never scrolls under the stash.
 */
function stashWheel(e: WheelEvent, open: StashPage, pick: (page: StashPage) => void) {
  if (scrollsWithin(e.target, e.currentTarget as HTMLElement) || inputMode() === 'pad') return;
  e.preventDefault();
  const { step, state } = wheelStep(wheelState, e, performance.now());
  wheelState = state;
  const next = stepTab(open, step);
  if (next) pick(next);
}

/** Whether `target`, or a box round it inside `root`, scrolls up and down with the wheel: the wheel is that box's there. */
function scrollsWithin(target: EventTarget | null, root: HTMLElement) {
  for (let node = target instanceof Element ? target : null; node && node !== root.parentElement; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) return true;
  }
  return false;
}

/**
 * The stash's tabs as plain buttons, without D2's panel art: the open one pressed; on the Uniques tab, its count; and
 * the Collect button (HOR-3896).
 */
export function plainStashTabs(node: HTMLElement, stash: StashView, open: (tab: StashPage) => void, collect?: () => void, sets?: GearSetButtons, collectGems?: () => void) {
  const tabs = STASH_PAGES.map((tab) => {
    const button = document.createElement('button');
    button.dataset.stashTab = tab;
    button.textContent = STASH_TAB_LABELS[tab];
    button.classList.toggle('open', tab === stash.open);
    button.onclick = (e) => {
      e.stopPropagation();
      open(tab);
    };
    return button;
  });
  const choice = stashCollectChoice(stash);
  const collecting = choice.gemsTab ? (collectGems ? [document.createElement('button')] : []) : collect ? [document.createElement('button')] : [];
  for (const button of collecting) {
    button.className = 'stash-collect';
    button.textContent = choice.label;
    button.title = `${choice.buttonLine}: ${choice.line}`;
    button.classList.toggle('greyed', choice.greyed);
    // A finger has no title to read: its first tap asks, as D2's button's box does (HOR-4615), and a second puts them in.
    const again = choice.tapAgain;
    button.onclick = (e) => {
      e.stopPropagation();
      if (again && (e as PointerEvent).pointerType === 'touch' && button.textContent !== again) return void (button.textContent = again);
      if (choice.gemsTab) collectGems!();
      else collect!();
    };
  }
  // QoL suite #11: Sort beside Collect, hidden on the Uniques tab.
  const sorting: HTMLElement[] = [];
  if (stash.open !== 'uniques') {
    const button = document.createElement('button');
    button.className = 'stash-sort sort-button';
    button.dataset.sortGrid = stash.open;
    button.textContent = tr('Sort');
    button.title = `${tr('Click: Sort')}\n${tr('Shift-click: Compact')}`;
    button.onclick = (e) => {
      e.stopPropagation();
      runSortGrid(stash.open as GridName, (e as MouseEvent).shiftKey ? 'compact' : 'sort');
    };
    holdForAll(button, () => runSortGrid(stash.open as GridName, 'compact'));
    sorting.push(button);
  }
  node.replaceChildren(...tabs, ...(stash.open === 'uniques' ? [div('stash-page', uniquesCount(stash.uniques.size))] : []), ...collecting, ...sorting, ...plainGearSets(stash, sets));
}

/**
 * The gear sets' buttons (HOR-8608) as plain ones, after Collect: a click wears a saved set or saves into an empty one,
 * a right-click or a finger's hold saves over it; a finger's first tap says what it does, as Collect's.
 */
function plainGearSets(stash: StashView, sets?: GearSetButtons): HTMLButtonElement[] {
  if (!sets || !stash.gearSets) return [];
  return stash.gearSets.map((count, i) => {
    const button = document.createElement('button');
    button.className = 'gear-set';
    button.classList.toggle('empty', count === null);
    button.textContent = String(i + 1);
    const lines = count === null ? [gearSetName(i + 1), GEAR_SET_EMPTY, GEAR_SET_FILL] : [gearSetName(i + 1), gearSetCount(count), GEAR_SET_WEAR, GEAR_SET_KEEP];
    button.title = lines.map((line) => tr(line)).join('\n');
    button.setAttribute('aria-label', tr(gearSetName(i + 1)));
    let held = false;
    let timer = 0;
    button.onpointerdown = (e) => {
      held = false;
      if (e.pointerType !== 'touch' || count === null) return;
      timer = window.setTimeout(() => {
        held = true;
        sets.save(i);
      }, HOLD_MS);
    };
    for (const end of ['pointerup', 'pointercancel', 'pointerleave'] as const) button.addEventListener(end, () => clearTimeout(timer));
    button.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if ((e as PointerEvent).pointerType !== 'touch' && !held) sets.save(i);
    };
    const again = count === null ? GEAR_SET_FILL : GEAR_SET_WEAR;
    button.onclick = (e) => {
      e.stopPropagation();
      if (held) return void (held = false);
      if (TOUCH && (e as PointerEvent).pointerType === 'touch' && button.textContent !== tr(again)) return void (button.textContent = tr(again));
      if (count === null) sets.save(i);
      else sets.wear(i);
    };
    return button;
  });
}

/**
 * Which uniques the Uniques tab's list shows (HOR-846): every one, those kept, those still to find, and those whose card
 * is at KEEP or SELL for the loot filter (HOR-9429, Marked), so a SELL set on one can be found again.
 */
type UniquesShow = 'all' | 'kept' | 'missing' | 'marked';
const SHOW_ORDER: UniquesShow[] = ['all', 'kept', 'missing', 'marked'];
export const UNIQUES_SHOW_LABELS: Record<UniquesShow, string> = { all: 'All', kept: 'Kept', missing: 'Missing', marked: 'Marked' };

/** What an empty list says (HOR-846): why there's nothing in it. */
const UNIQUES_EMPTY = { search: 'No unique by that name', kept: 'None kept yet', missing: 'Every one is kept', marked: 'No card at KEEP or SELL' };

/** Whether `slot` is shown under `show` (HOR-846, HOR-9429): Marked, a kept card at KEEP or SELL. */
export function shownUnder(show: UniquesShow, slot: UniqueSlot, kept: boolean, filter: LootFilter | undefined) {
  if (show === 'all') return true;
  if (show === 'marked') return kept && twinChoice(filter, slot) !== 'line';
  return kept === (show === 'kept');
}

/**
 * The Uniques tab's own state on the screen (HOR-846), kept while the game is open: the category shown, what's typed in
 * its search, which uniques it shows, how far its list is scrolled, and the unique just put in, to show it.
 */
const uniquesUi = { category: UNIQUE_CATEGORIES[0].id, query: '', show: 'all' as UniquesShow, scroll: 0, focus: null as string | null };

/** The current screen's sort action (renderCharacter sets it each draw): d2hud's Sort and Arrange stone buttons call it. */
let sortGridNow: ((grid: GridName, mode: SortMode) => void) | null = null;

/** Sort or compact `grid` (inventory, charms or a stash tab) for the screen as last drawn. */
export function runSortGrid(grid: GridName, mode: SortMode) {
  sortGridNow?.(grid, mode);
}

/** The hover lines of a Sort/Compact/Arrange stone button. */
export function sortButtonLines(title: string): { text: string; color: 'white' | 'grey' }[] {
  return [{ text: title, color: 'white' }, { text: 'Click: Sort', color: 'grey' }, { text: 'Shift-click: Compact', color: 'grey' }];
}

/**
 * The stash's Uniques tab on the screen (HOR-846): its list, each unique's card shown by name, each category's stone by
 * id (the one the unique in hand goes in glows), and how to draw it again.
 */
interface UniquesOnScreen {
  list: HTMLElement;
  kept: Map<string, Item[]>;
  slots: Map<string, HTMLElement>;
  stones: Map<string, HTMLElement>;
  redraw: () => void;
}

/** The cards' art at most this big, in D2's pixels: a 2×4 armour at 33×66, a ring at its own 28×28. */
const SLOT_ART = { width: 84, height: 66 };
/** How wide a card's name prints before it wraps. */
const CARD_TEXT = 86;

/** A line in D2's own small font (HOR-846), from the HUD; null without D2's interface, where it's plain text. */
export type TextPrinter = (words: string, color: 'gold' | 'green' | 'grey' | 'white' | 'red', width: number) => HTMLElement;
let printText: TextPrinter | null = null;

/** `words` in D2's small font, or as plain text without D2's interface. */
function d2Text(words: string, color: 'gold' | 'green' | 'grey' | 'white' | 'red', width: number) {
  return printText ? printText(words, color, width) : document.createTextNode(words);
}

/**
 * The stash's Uniques tab (HOR-846), Path of Exile's Unique Collection tab in D2's look:
 * - two rows of category stones by slot, as the stash's own tabs, the one shown raised; a gold line under each fills as
 *   it's kept, a whole one framed in gold, and the one the unique in hand goes in glows;
 * - a heading in D2's font: the category and how much of it is kept, and All, Kept and Missing to show;
 * - the category's uniques as cards by name, three across, scrolling, each a D2 item box: a kept one gold-tinted as a
 *   unique in the inventory is, its name gold over its art in colour; a missing one black, grey over its art in the dark.
 * Typing in the search under the list shows the uniques it names from every category. A kept card is picked up,
 * Ctrl-clicked out and right-clicked on as a stash item is; with a unique in hand, a click anywhere on the list puts it
 * into its place, and the list turns to it.
 */
function uniquesView(node: HTMLElement, kept: Map<string, Item[]>, better: Map<string, Item>, filter: LootFilter | undefined, view: CharacterView, tooltip: ItemTooltip, actions: CharacterActions): UniquesOnScreen {
  const onScreen: UniquesOnScreen = { list: div('uq-list'), kept, slots: new Map(), stones: new Map(), redraw: () => draw() };
  const search = uniquesSearch(node, () => draw());
  // A kept one by its box's lines too (HOR-3642), as the stash's other tabs search (HOR-3188).
  const found = (slot: UniqueSlot) => {
    const copies = kept.get(slotKey(slot)) ?? [];
    return matches(slot, uniquesUi.query, shownNames, copies.map((item) => searchText(item, view)).join(' '));
  };
  const draw = () => {
    // The box of a card drawn away under a still mouse goes with it.
    tooltip.hide();
    // The unique just put in shows: its category, the search and Missing let go of if they'd hide it.
    const focus = uniquesUi.focus && UNIQUE_SLOTS.find((s) => slotKey(s) === uniquesUi.focus);
    if (focus) {
      uniquesUi.category = focus.category;
      if (uniquesUi.query && !found(focus)) uniquesUi.query = search.value = '';
      if (uniquesUi.show === 'missing' || uniquesUi.show === 'marked') uniquesUi.show = 'all';
    }
    const searching = uniquesUi.query.trim() !== '';
    const category = UNIQUE_CATEGORIES.find((c) => c.id === uniquesUi.category) ?? UNIQUE_CATEGORIES[0];
    const pool = searching ? UNIQUE_SLOTS.filter(found) : category.uniques;
    const shown = pool.filter((s) => shownUnder(uniquesUi.show, s, kept.has(slotKey(s)), filter));
    onScreen.stones.clear();
    const stones = UNIQUE_CATEGORIES.map((c) => {
      const stone = categoryStone(c, kept, !searching && c === category, view, tooltip, () => {
        uniquesUi.category = c.id;
        uniquesUi.query = search.value = '';
        uniquesUi.scroll = 0;
        draw();
      });
      onScreen.stones.set(c.id, stone);
      return stone;
    });
    onScreen.slots.clear();
    const cards = shown.map((slot) => {
      const copies = kept.get(slotKey(slot));
      const card = copies ? keptCard(slot, copies, better, filter, view, tooltip, actions) : missingCard(slot, view, tooltip, actions);
      onScreen.slots.set(slotKey(slot), card);
      return card;
    });
    const empty = div('uq-none');
    empty.append(d2Text(searching ? UNIQUES_EMPTY.search : uniquesUi.show === 'all' ? '' : UNIQUES_EMPTY[uniquesUi.show], 'grey', 260));
    onScreen.list.replaceChildren(...(cards.length ? cards : [empty]));
    const row = div('uq-categories');
    row.append(...stones);
    const title = searching ? 'Found' : category.label;
    const count = uniquesCount(pool.filter((s) => kept.has(slotKey(s))).length, pool.length);
    node.replaceChildren(row, uniquesHeading(title, count, () => draw()), onScreen.list);
    onScreen.list.scrollTop = uniquesUi.scroll;
    const shownFocus = focus && onScreen.slots.get(slotKey(focus));
    if (shownFocus) {
      shownFocus.scrollIntoView({ block: 'nearest' });
      shownFocus.classList.add('flash');
    }
    uniquesUi.focus = null;
    uniquesUi.scroll = onScreen.list.scrollTop;
  };
  node.classList.add('uniques');
  // The stash's node is the regular tabs' grid too: its click from the last one drawn put the item in hand down on
  // that tab's grid, and swapped what lay at that cell into the hand (HOR-3135). Here a click is the list's alone.
  node.onclick = null;
  onScreen.list.onscroll = () => (uniquesUi.scroll = onScreen.list.scrollTop);
  // With an item in hand, a click on the list puts it into its place, and the list turns to it. A twin of one kept
  // there is refused and stays in the hand (Game's keepHeld).
  onScreen.list.onclick = (e) => {
    const item = hand.item;
    if (!item) return;
    e.stopPropagation();
    if (uniqueSlot(item) && takesHeld(kept, item)) uniquesUi.focus = slotKey(item);
    actions.keepHeld?.();
  };
  draw();
  return onScreen;
}

/**
 * Whether the Uniques tab takes `item`, put down on its list: one of its uniques whose place is free (HOR-846), a
 * runeword's on its kind of base (HOR-6356), or a twin rolling better than the copy kept (`kept`, by place), which
 * swaps in (HOR-3896).
 */
function takesHeld(kept: Map<string, Item[]>, item: Item) {
  if (!uniqueSlot(item)) return false;
  const copy = kept.get(slotKey(item))?.find((other) => keepKey(other) === keepKey(item));
  return !copy || rollsBetter(item, copy);
}

/**
 * The heading over the cards (HOR-846): the category shown (or "Found", searching) and how much of it is kept, in D2's
 * font, and All, Kept and Missing to show, the one on in white, the others grey, as D2 greys what isn't picked.
 */
function uniquesHeading(title: string, count: string, redraw: () => void) {
  const heading = div('uq-heading');
  const name = div('uq-title');
  name.append(d2Text(title, 'gold', 150), d2Text(count, 'white', 80));
  const toggles = div('uq-show');
  for (const show of SHOW_ORDER) {
    const button = document.createElement('button');
    button.className = show === uniquesUi.show ? 'on' : '';
    button.append(d2Text(UNIQUES_SHOW_LABELS[show], show === uniquesUi.show ? 'white' : 'grey', 60));
    button.setAttribute('aria-label', UNIQUES_SHOW_LABELS[show]);
    button.setAttribute('aria-pressed', String(show === uniquesUi.show));
    button.onclick = (e) => {
      e.stopPropagation();
      uniquesUi.show = show;
      uniquesUi.scroll = 0;
      redraw();
    };
    toggles.append(button);
  }
  heading.append(name, toggles);
  return heading;
}

/** The names a search reads beyond D2's English (HOR-846): the unique's and its base's as the player reads them, a set item's set's too. */
const shownNames = (slot: UniqueSlot) => [trItem(slot.name, slot.rarity, slot.base), ...(slot.quest ? [] : [trItem(slot.base)]), ...(slot.set ? [trItem(slot.set, 'set')] : [])];

/** The rune the Uniques tab's runeword stone wears (HOR-180). */
const RUNEWORD_STONE = 'Jah';

/**
 * A category's stone (HOR-846): the art of its first unique's base on the stash tabs' stone, raised while it's shown,
 * a gold line along its foot as long as the share of it that's kept, and a gold frame once all of it is. Its box names
 * it and counts it.
 */
function categoryStone(category: UniqueCategory, kept: Map<string, Item[]>, lit: boolean, view: CharacterView, tooltip: ItemTooltip, pick: () => void) {
  const stone = document.createElement('button');
  const have = category.uniques.filter((s) => kept.has(slotKey(s))).length;
  stone.className = ['uq-category', lit && 'lit', have === category.uniques.length && 'done'].filter(Boolean).join(' ');
  stone.dataset.category = category.id;
  const first = [...category.uniques].sort((a, b) => a.lvl - b.lvl)[0];
  // The runewords' stone wears a rune (HOR-180, the owner's call): Jah, Enigma's.
  const icon =
    category.id === 'runeword'
      ? (view.runeIcon?.(RUNEWORD_STONE) ?? null)
      : view.icon({ id: '', base: first.base, type: first.type, rarity: 'normal', name: first.base, level: 0, mods: [] });
  if (icon) fitArt(stone, icon, 18, 16);
  const share = div('uq-share');
  share.style.width = `${(100 * have) / category.uniques.length}%`;
  stone.append(share);
  stone.setAttribute('aria-label', category.label);
  // The runewords' box counts their bases too (HOR-6356), each runeword once on each kind of base it comes on.
  const bases = category.id === 'runeword' ? [div('price', basesLine(runewordBases(kept)))] : [];
  const lines = () => [div('normal', category.label), div('price', uniquesCount(have, category.uniques.length)), ...bases];
  stone.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !hand.item) tooltip.lines(lines(), stone);
  };
  stone.onpointerleave = () => tooltip.hide();
  stone.onclick = (e) => {
    e.stopPropagation();
    tooltip.hide();
    pick();
  };
  return stone;
}

/**
 * A kept unique's card (HOR-846): the item itself, its name over its art, picked up, moved out or worn as any stash item.
 * With a twin that rolls better in the inventory or a tab she reaches (`better`, by keepKey), a Swap on it (HOR-3896,
 * swapTag). A runeword kept on more than one kind of base (HOR-6356) shows its first, and its kinds under it (baseRow).
 * A KEEP or SELL on it for the LOOT FILTER (HOR-5272, HOR-9330, keepTag).
 */
function keptCard(slot: UniqueSlot, copies: readonly Item[], better: Map<string, Item>, filter: LootFilter | undefined, view: CharacterView, tooltip: ItemTooltip, actions: CharacterActions) {
  const item = copies[0];
  const twin = copies.map((copy) => better.get(keepKey(copy))).find(Boolean) ?? null;
  const card = itemTile(
    item,
    null,
    tooltip,
    {
      click: (e) => (e.ctrlKey || e.metaKey ? actions.fromStash?.(item) : actions.pickUp(item, { uniques: true })),
      secondary: () => actions.equip(item),
    },
    true,
  );
  card.classList.add('uq-slot', 'kept');
  card.classList.toggle('unusable', !canEquip(item, view.cls) || !isActive(item, view.level, view.cls));
  cardParts(card, slot, view.icon(item), true);
  const bases = baseRow(slot, copies, view, tooltip, actions);
  if (bases) card.append(...bases);
  if (twin && actions.swapTwin) card.append(swapTag(twin, view, tooltip, actions.swapTwin));
  if (actions.keepAll) card.append(keepTag(item, filter, tooltip, actions.keepAll));
  return card;
}

/** The box's line for each choice (HOR-9330): what the filter does with the copies found. */
const choiceLine = (item: Item, choice: TwinChoice) => (choice === 'keep' ? KEEP_ALL_ON : choice === 'sell' ? SELL_ALL_ON : KEEP_ALL_OFF[twinLine(item)]);

/**
 * A finger's words on a kept card's tag (HOR-9429): FILTER, KEEP and SELL (no SELL for a chase charm, `sellable`), the
 * one set lit (white, SELL red) and the rest grey, each a tap that `pick`s it.
 */
export function choiceWords(choice: TwinChoice, sellable: boolean, pick: (choice: TwinChoice) => void) {
  const offered: TwinChoice[] = sellable ? ['line', 'keep', 'sell'] : ['line', 'keep'];
  return offered.map((option) => {
    const node = document.createElement('span');
    node.className = 'tap-compare';
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', TWIN_CHOICE_WORDS[option]);
    node.setAttribute('aria-pressed', String(option === choice));
    node.append(d2Text(TWIN_CHOICE_WORDS[option], option !== choice ? 'grey' : option === 'sell' ? 'red' : 'white', 60));
    node.onclick = (e) => {
      e.stopPropagation();
      if (option !== choice) pick(option);
    };
    return { option, lit: option === choice, node };
  });
}

/**
 * A mouse's box's hints (HOR-9330): what a click does, then what a right-click does, each by where it goes. At SELL both
 * go back to the line, so one says it; a chase charm, with no SELL, has the click's alone. A finger's box has the
 * choices as words instead (HOR-9429).
 */
function choiceHints(click: TwinChoice, held: TwinChoice | null): string[] {
  const first = click === 'keep' ? KEEP_ALL_CLICK.on : KEEP_ALL_CLICK.off;
  if (!held || held === click) return [first];
  return [first, held === 'sell' ? SELL_ALL_CLICK.on : SELL_ALL_CLICK.off];
}

/**
 * A kept card's KEEP or SELL (HOR-5272, HOR-9330), in its bottom-left corner: a grey Filter while IN MY COLLECTION or
 * RUNEWORDS decides (HOR-9429: a grey Keep read as kept), as D2 greys what isn't picked (the tab's All, Kept and
 * Missing), a white Keep while the LOOT FILTER keeps every copy of it found, and a red Sell, D2's colour for what can't
 * be had, while it sells every one. A mouse over it shows which, and how to change it. A click turns KEEP on and off, as
 * it always did, and from SELL back to the line, so a click never sets SELL: a right-click sets it and clears it, as
 * the stash's gear sets save. A finger's first tap shows its box with the three choices as words, FILTER, KEEP and SELL,
 * the one set lit and each a tap of its own (HOR-9429: SELL was a hold nothing on screen mentioned); a second tap on the
 * tag clicks, as Swap asks first, and its long press (HOLD_MS) is the right-click. Its presses are its own, never the
 * card's pick-up or hold.
 */
export function keepTag(item: Item, filter: LootFilter | undefined, tooltip: Pick<ItemTooltip, 'lines' | 'armLines' | 'asks' | 'hide'>, keepAll: (item: Item, choice: TwinChoice) => void) {
  const choice = twinChoice(filter, item);
  const click = clickedTwinChoice(filter, item);
  const held = heldTwinChoice(filter, item);
  const label = TWIN_LABELS[choice];
  const tag = document.createElement('button');
  tag.className = 'uq-keep';
  tag.classList.toggle('on', choice === 'keep');
  tag.classList.toggle('sell', choice === 'sell');
  tag.append(d2Text(label, choice === 'keep' ? 'white' : choice === 'sell' ? 'red' : 'grey', 40));
  tag.setAttribute('aria-label', label);
  tag.setAttribute('aria-pressed', String(choice !== 'line'));
  const lines = () => [div('normal', choiceLine(item, choice)), ...choiceHints(click, held).map((hint) => div('hint', hint))];
  // A finger's box: the choices as words, each a tap (HOR-9429), a chase charm's without SELL.
  const choices = () => {
    const row = div('uq-choices');
    for (const [i, word] of choiceWords(choice, !!held, (option) => {
      tooltip.hide();
      keepAll(item, option);
    }).entries()) {
      if (i) row.append(d2Text('·', 'grey', 12));
      row.append(word.node);
    }
    return [div('normal', choiceLine(item, choice)), row, div('hint', TWIN_CHOICE_TAP)];
  };
  let touch = false;
  // A finger's long press set SELL or cleared it: the click its lift makes goes nowhere.
  let pressed = false;
  let timer = 0;
  tag.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !hand.item) tooltip.lines(lines(), tag);
  };
  tag.onpointerleave = (e) => {
    clearTimeout(timer);
    if (e.pointerType !== 'touch') tooltip.hide();
  };
  tag.onpointermove = (e) => e.stopPropagation();
  tag.onpointerdown = (e) => {
    e.stopPropagation();
    touch = e.pointerType === 'touch';
    pressed = false;
    clearTimeout(timer);
    if (touch && held && !hand.item) {
      timer = window.setTimeout(() => {
        pressed = true;
        tooltip.hide();
        keepAll(item, held);
      }, HOLD_MS);
    }
  };
  tag.onpointerup = (e) => {
    e.stopPropagation();
    clearTimeout(timer);
  };
  tag.onpointercancel = () => clearTimeout(timer);
  tag.oncontextmenu = (e) => {
    e.stopPropagation();
    // With an item in hand, the right-click goes on to the list, as a click does.
    if (hand.item) return;
    e.preventDefault();
    // A finger's long press fires the browser's menu too on some phones: it was the hold's.
    if (touch || !held) return;
    tooltip.hide();
    keepAll(item, held);
  };
  tag.onclick = (e) => {
    // With an item in hand, the click goes on to the list, which puts it down.
    if (hand.item) return;
    e.stopPropagation();
    if (pressed) return void (pressed = false);
    if (touch && !tooltip.asks(tag)) return tooltip.armLines(choices(), tag);
    tooltip.hide();
    keepAll(item, click);
  };
  return tag;
}

/**
 * The box of a runeword's empty base cell (HOR-6356, baseRow): its name, the kind of base it isn't kept on, "Not in your
 * collection" in the item box's tone for it (uniquesTab.ts collectionTone, HOR-5904) and its runes.
 */
export function emptyBaseLines(slot: UniqueSlot, kind: keyof typeof BASE_TYPE_LABELS): HTMLElement[] {
  return [
    div('runeword', trItem(slot.name, 'runeword')),
    div('normal', BASE_TYPE_LABELS[kind]),
    div(collectionTone({ kept: false }).className, NOT_IN_COLLECTION),
    div('unique', `'${slot.runes?.join('') ?? ''}'`),
  ];
}

/**
 * A runeword's kinds of base on its card (HOR-6356), for one that comes on more than one (items.ts runewordBaseTypes:
 * Spirit's one-hand and two-hand swords and shields): a pip for each along the card's foot, gold where one is kept, as
 * the stones' gold line; and over it, while the mouse is on the card (always, on a touch screen), a row of D2 cells, one
 * for each kind: a kept one's item, its box under the mouse, picked up, Ctrl-clicked out and right-clicked on as the
 * card is, and a missing one's empty cell, its box naming the runeword and the kind it isn't kept on. Their presses are
 * their own, never the card's. None for a runeword on one kind, or for anything else.
 */
function baseRow(slot: UniqueSlot, copies: readonly Item[], view: CharacterView, tooltip: ItemTooltip, actions: CharacterActions): HTMLElement[] | null {
  if (slot.rarity !== 'runeword') return null;
  const kinds = runewordBaseTypes(slot.name);
  const unknown = copies.filter((copy) => !kinds.includes(runewordBaseType(copy.base)!));
  if (kinds.length + unknown.length < 2) return null;
  const kept = (kind: string) => copies.find((copy) => runewordBaseType(copy.base) === kind);
  const pips = div('uq-pips');
  const pip = (lit: boolean) => {
    const node = div('uq-pip');
    node.classList.toggle('kept', lit);
    return node;
  };
  for (const kind of kinds) pips.append(pip(!!kept(kind)));
  for (let i = 0; i < unknown.length; i++) pips.append(pip(true));
  const row = div('uq-bases');
  const cell = (copy: Item) => {
    const tile = itemTile(copy, null, tooltip, { click: (e) => (e.ctrlKey || e.metaKey ? actions.fromStash?.(copy) : actions.pickUp(copy, { uniques: true })), secondary: () => actions.equip(copy) }, true);
    tile.classList.add('uq-base');
    const icon = view.icon(copy);
    if (icon) fitArt(tile, icon, 22, 22);
    return tile;
  };
  const empty = (kind: keyof typeof BASE_TYPE_LABELS) => {
    const node = div('uq-base');
    node.classList.add('empty');
    const lines = () => emptyBaseLines(slot, kind);
    let touch = false;
    node.onpointerenter = (e) => {
      if (e.pointerType !== 'touch' && !hand.item) tooltip.lines(lines(), node);
    };
    node.onpointerleave = (e) => {
      if (e.pointerType !== 'touch') tooltip.hide();
    };
    node.onpointerdown = (e) => (touch = e.pointerType === 'touch');
    node.onclick = (e) => {
      if (hand.item) return;
      e.stopPropagation();
      if (touch) tooltip.armLines(lines(), node);
    };
    return node;
  };
  for (const kind of kinds) {
    const copy = kept(kind);
    row.append(copy ? cell(copy) : empty(kind));
  }
  for (const copy of unknown) row.append(cell(copy));
  // The row's presses and moves are its cells' alone: the card's would pick up, wear or show its own copy.
  const own = (e: Event) => e.stopPropagation();
  row.onpointerdown = own;
  row.onpointerup = own;
  row.onpointermove = own;
  row.oncontextmenu = own;
  row.onclick = (e) => {
    if (!hand.item) e.stopPropagation();
  };
  return [pips, row];
}

/** A kept card's Swap (HOR-3896): its label, and the line under the better twin's box saying how. */
export const SWAP_LABEL = 'Swap';
export const SWAP_CLICK = 'Click to swap it in';
export const SWAP_TAP = 'Tap here to swap it in';
/** Where the better twin lies, heading its box as "Equipped" heads worn gear's. */
export const TWIN_WHERE = { inventory: 'In your inventory', stash: 'In your stash' };

/**
 * The Swap on a kept card (HOR-3896, HOR-3828): a twin that rolls better (`twin`) lies in the inventory or a stash tab.
 * A mouse over it shows the twin's box, headed where it lies, with the kept one's beside it ("In your collection"), and
 * a click swaps them: the twin goes in, the kept one into the cell it left. A finger's first tap shows the same boxes,
 * and a tap on their last line, or on Swap again, swaps, as Drop asks first: on a phone the boxes stack over Swap.
 * Its presses are its own, never the card's pick-up or hold.
 */
function swapTag(twin: Item, view: CharacterView, tooltip: ItemTooltip, swap: (twin: Item) => void) {
  const tag = document.createElement('button');
  tag.className = 'uq-swap';
  tag.append(d2Text(SWAP_LABEL, 'green', 40));
  tag.setAttribute('aria-label', SWAP_LABEL);
  const where = view.inventory.some((p) => p.item === twin) ? TWIN_WHERE.inventory : TWIN_WHERE.stash;
  let touch = false;
  tag.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !hand.item) tooltip.offerSwap(twin, tag, where, null);
  };
  tag.onpointerleave = (e) => {
    if (e.pointerType !== 'touch') tooltip.hide();
  };
  tag.onpointermove = (e) => e.stopPropagation();
  tag.onpointerdown = (e) => {
    e.stopPropagation();
    touch = e.pointerType === 'touch';
  };
  tag.onpointerup = (e) => e.stopPropagation();
  tag.onclick = (e) => {
    // With an item in hand, the click goes on to the list, which puts it down.
    if (hand.item) return;
    e.stopPropagation();
    const swapNow = () => {
      tooltip.hide();
      swap(twin);
    };
    if (touch && !tooltip.asks(tag)) return tooltip.offerSwap(twin, tag, where, swapNow);
    swapNow();
  };
  return tag;
}

/**
 * A unique the tab doesn't keep yet (HOR-846): its art in the dark under its grey name; its box names it and its base,
 * and a set item's its set, in gold under them as D2's box names it (HOR-174).
 */
function missingCard(slot: UniqueSlot, view: CharacterView, tooltip: ItemTooltip, actions: CharacterActions) {
  // A runeword's picture is the best base its level gives it, read now the tables are in (the list's was made without).
  const base = (slot.runes && runewordPicture(slot.name)) || slot.base;
  const ghost: Item = { id: '', base, type: slot.type, rarity: slot.rarity, name: slot.name, level: 0, mods: [] };
  const card = div('item uq-slot missing');
  // A runeword's runes in gold under its name, as D2's box spells them (HOR-180): it has no one base. The Standard of
  // Heroes' box is its name alone, as D2's (HOR-8678).
  const lines = () => [
    div(slot.rarity, trItem(slot.name, slot.rarity, slot.base)),
    ...(slot.quest ? [] : [slot.runes ? div('unique', `'${slot.runes.join('')}'`) : div(slot.rarity, trItem(slot.base))]),
    ...(slot.set ? [div('unique', trItem(slot.set, 'set'))] : []),
  ];
  let touch = false;
  card.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !hand.item) tooltip.lines(lines(), card);
  };
  card.onpointerleave = (e) => {
    if (e.pointerType !== 'touch') tooltip.hide();
  };
  card.onpointerdown = (e) => {
    touch = e.pointerType === 'touch';
  };
  card.onclick = (e) => {
    // With an item in hand, the click goes on to the list, which puts it down.
    if (hand.item) return;
    e.stopPropagation();
    if (touch) tooltip.armLines(lines(), card);
  };
  cardParts(card, slot, view.icon(ghost), false);
  // A runeword on more than one kind of base (HOR-6356): its pips, all dark, and its empty cells.
  card.append(...(baseRow(slot, [], view, tooltip, actions) ?? []));
  return card;
}

/**
 * A card's name over its art, as a D2 item box names a unique: gold (a set item green, HOR-174), or grey while it isn't
 * kept, in D2's small font (its base is in its box); the art cut down to fit (SLOT_ART), never larger than it is.
 */
function cardParts(card: HTMLElement, slot: UniqueSlot, icon: ItemIcon | null, kept: boolean) {
  card.dataset.unique = slot.name;
  const name = div('uq-name');
  name.append(d2Text(trItem(slot.name, slot.rarity, slot.base), kept ? (slot.rarity === 'set' ? 'green' : 'gold') : 'grey', CARD_TEXT));
  const art = div('uq-art');
  if (icon) fitArt(art, icon, SLOT_ART.width, SLOT_ART.height);
  card.replaceChildren(name, art);
  // The pad's cursor reaches a card below the list's edge: the list scrolls it into view.
  card.addEventListener('pointerenter', (e) => padReach(card, e));
  return card;
}

/** A card the pad's cursor (its pointer events are the page's own) moved onto, scrolled into view in its list. */
function padReach(card: HTMLElement, e: PointerEvent) {
  if (!e.isTrusted) card.scrollIntoView({ block: 'nearest' });
}

/** `icon` in `node`, at most `width` × `height` and never larger than it is. */
function fitArt(node: HTMLElement, icon: ItemIcon, width: number, height: number) {
  const img = document.createElement('img');
  const scale = Math.min(1, width / icon.width, height / icon.height);
  img.src = icon.url;
  img.width = Math.round(icon.width * scale);
  img.height = Math.round(icon.height * scale);
  img.alt = '';
  img.draggable = false;
  node.replaceChildren(img);
}

/**
 * The Uniques tab's search (HOR-846), under the list, made once for its panel and kept: a box typed into keeps its
 * focus as the list is drawn again. Its keys are its own, not the game's; Esc empties it, then lets go of it.
 */
const searches = new WeakMap<HTMLElement, { input: HTMLInputElement; redraw: () => void }>();
function uniquesSearch(stash: HTMLElement, redraw: () => void) {
  const panel = stash.parentElement ?? stash;
  let made = searches.get(panel);
  if (!made) {
    const input = document.createElement('input');
    input.className = 'uq-search';
    input.type = 'search';
    input.placeholder = UNIQUES_SEARCH_HINT;
    input.setAttribute('aria-label', UNIQUES_SEARCH_HINT);
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'search';
    const kept = { input, redraw };
    input.oninput = () => {
      uniquesUi.query = input.value;
      uniquesUi.scroll = 0;
      kept.redraw();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') input.blur();
      if (e.key !== 'Escape') return;
      if (!input.value) return input.blur();
      input.value = uniquesUi.query = '';
      kept.redraw();
    });
    panel.insertBefore(input, stash);
    searches.set(panel, (made = kept));
  }
  made.redraw = redraw;
  made.input.value = uniquesUi.query;
  return made.input;
}

/** What's typed in the stash's search (HOR-3188, stashSearch.ts), while the stash is open; let go of as it closes. */
const stashUi = { query: '' };

/** Each item's box as the search reads it, worked out once an item and its reader (stashSearch.ts itemText). */
const searchTexts = new WeakMap<Item, { key: string; text: string }>();
function searchText(item: Item, view: CharacterView) {
  const key = `${view.cls}|${view.level}`;
  const kept = searchTexts.get(item);
  if (kept?.key === key) return kept.text;
  const text = itemText(item, view.cls, view.level);
  searchTexts.set(item, { key, text });
  return text;
}

/**
 * The stash's search on the screen (HOR-3188): on the open tab (`grid`), the items it doesn't find dimmed; each tab
 * that holds a match marked on its button, the Uniques tab's for a kept unique (HOR-5756). An empty box dims nothing
 * and marks nothing.
 */
function markSearch(grid: GridOnScreen | null, stash: StashView, view: CharacterView, tabs: HTMLElement) {
  const words = searchWords(stashUi.query);
  const found = (item: Item) => words.length > 0 && textMatches(searchText(item, view), words);
  if (grid) for (const [item, tile] of grid.tiles) tile.classList.toggle('dim', words.length > 0 && !found(item));
  for (const button of tabs.querySelectorAll<HTMLElement>('[data-stash-tab]')) {
    const tab = button.dataset.stashTab as StashPage;
    button.classList.toggle('search-match', tabItems(stash, tab).some(found));
  }
}

/**
 * The stash's own search box (HOR-3188), made once for its panel and kept, in the Uniques tab's place under the grid:
 * shown on the hero's and the shared tabs, its keys its own, Esc emptying it, then letting go of it.
 */
const stashSearches = new WeakMap<HTMLElement, { input: HTMLInputElement; mark: () => void }>();
function showStashSearch(stash: HTMLElement, open: boolean, mark: () => void) {
  const panel = stash.parentElement ?? stash;
  let made = stashSearches.get(panel);
  if (!made && open) {
    const input = document.createElement('input');
    input.classList.add('uq-search', 'stash-search');
    input.type = 'search';
    input.placeholder = 'Search the stash';
    input.setAttribute('aria-label', 'Search the stash');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'search';
    const kept = { input, mark };
    input.oninput = () => {
      stashUi.query = input.value;
      kept.mark();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') input.blur();
      if (e.key !== 'Escape') return;
      if (!input.value) return input.blur();
      input.value = stashUi.query = '';
      kept.mark();
    });
    panel.insertBefore(input, stash);
    stashSearches.set(panel, (made = kept));
  }
  if (!made) return;
  made.mark = mark;
  made.input.value = stashUi.query;
  made.input.classList.toggle('hidden', !open);
  if (!open && document.activeElement === made.input) made.input.blur();
}

/** The search under the stash while the Uniques tab is open (HOR-846), and its list's look on `stash`. */
function showUniquesBar(stash: HTMLElement, open: boolean) {
  stash.classList.toggle('uniques', open);
  const input = searches.get(stash.parentElement ?? stash)?.input;
  if (!input) return;
  input.classList.toggle('hidden', !open);
  if (!open && document.activeElement === input) input.blur();
}

/**
 * A paper doll's slots in `node`. A click on worn gear picks it up, taking it off; a right-click (a finger's hold)
 * takes it off into the inventory. With an item in hand, a click on its slot puts it on, and what was there comes up
 * into the hand.
 */
function dollView(
  node: HTMLElement,
  doll: PaperDoll,
  equipped: Partial<Record<EquipSlot, Item>>,
  level: number,
  acts: DollActions,
  view: CharacterView,
  tooltip: ItemTooltip,
): SlotOnScreen[] {
  // Whose doll it is, for the pad's cursor (padFocus.ts) to press its slots.
  node.dataset.doll = doll.owner;
  const slots = doll.slots.map(({ slot, label, col, row, w, h }) => {
    const box = div('slot');
    box.dataset.slot = slot;
    box.style.gridArea = `${row} / ${col} / span ${h} / span ${w}`;
    const item = equipped[slot];
    let tile: HTMLElement | undefined;
    box.onclick = (e) => {
      if (!hand.item) return;
      // Larzuk's Essence tapped on an empty slot goes back to its count, as a right-click lets go of it.
      if (isEssence(hand.item) && !item) return void screen?.actions.release();
      acts.wear(slot, tile && item ? socketUnder(tile, item, hand.item, e) : undefined);
    };
    if (item) {
      tile = itemTile(item, view.icon(item), tooltip, {
        // Ctrl-click (D2's move across) sends it off another's doll into the inventory (the merc's, HOR-1682).
        click: (e) => (doll.owner !== HERO && (e.ctrlKey || e.metaKey) ? acts.unequip(slot) : acts.pickUp(item, slotOrigin(slot, doll.owner))),
        secondary: () => acts.unequip(slot),
        peek: true,
      });
      // Worn below its Required Level, it gives nothing yet and shows red, as D2 shows an item she can't use (HOR-451).
      tile.classList.toggle('unusable', !doll.active(item, level));
      box.append(tile);
    } else box.append(div('slot-label', label));
    return box;
  });
  node.replaceChildren(...slots);
  return slots.map((box) => ({ box, doll }));
}

/**
 * The paper doll's wings button (HOR-3194): a 1×1 socket left of the body armour (d2hud.ts places it on D2's panel),
 * holding the wings' first frame, lit while the hero wears them and dim while she doesn't; a click or a tap toggles them.
 * Without their picture (an extraction from before them), the socket alone, lit or dim the same.
 */
function wingsButton(wings: NonNullable<CharacterView['wings']>, wear: (on: boolean) => void): HTMLElement {
  const box = div(`slot wings-button${wings.worn ? ' lit' : ''}`);
  box.dataset.wings = wings.worn ? 'on' : 'off';
  box.style.gridArea = '4 / 3 / span 1 / span 1';
  box.title = WINGS_NAME;
  box.setAttribute('role', 'button');
  box.setAttribute('aria-pressed', String(wings.worn));
  box.setAttribute('aria-label', WINGS_NAME);
  const picture = wings.picture;
  if (picture) {
    const look = div('wings-look');
    look.style.backgroundImage = `url("${picture.url}")`;
    look.style.backgroundSize = `${picture.columns * 100}% ${picture.rows * 100}%`;
    look.style.aspectRatio = `${picture.width} / ${picture.height}`;
    box.append(look);
  }
  box.onclick = (e) => {
    e.stopPropagation();
    if (hand.item) return;
    wear(!wings.worn);
  };
  return box;
}

/** One grid's cells and items; a click on it with an item in hand puts that down at the cell under the pointer. */
function gridView(
  node: HTMLElement,
  name: GridName,
  size: GridSize,
  placements: Placement[],
  view: CharacterView,
  tooltip: ItemTooltip,
  acts: (placed: Placement) => TileActions,
): GridOnScreen {
  const footprint = div('footprint hidden');
  const onScreen: GridOnScreen = { name, size, node, items: placements.map((p) => p.item), tiles: new Map(), footprint };
  const tileNodes = placements.map((placed) => {
    const tile = gridTile(placed, view, tooltip, acts(placed));
    onScreen.tiles.set(placed.item, tile);
    return tile;
  });
  node.replaceChildren(...gridCells(size.columns, size.rows), footprint, ...tileNodes);
  node.onclick = (e) => {
    if (!hand.item) return;
    const cell = cellAt(onScreen, hand.item, e.clientX, e.clientY);
    if (!cell) {
      if (isEssence(hand.item)) screen?.actions.release();
      return;
    }
    // A jewel put down on a socketed item names the socket under the pointer (HOR-6137).
    const socket = placements.reduce<number | undefined>((found, { item }) => found ?? (item.sockets ? socketUnder(onScreen.tiles.get(item)!, item, hand.item!, e) : undefined), undefined);
    screen?.actions.putDown(name, cell, socket);
  };
  return onScreen;
}

/**
 * The socket of `item`, drawn in `tile`, under the pointer when a jewel in hand is put down on it (HOR-6137), as
 * showSockets lays them out at the grid's `--cell` on the screen; undefined for anything else in hand or off every
 * socket.
 */
function socketUnder(tile: HTMLElement, item: Item, held: Item, e: MouseEvent): number | undefined {
  if (!isJewel(held)) return undefined;
  const rect = screenRect(tile);
  const scale = tile.offsetWidth ? rect.width / tile.offsetWidth : 1;
  const cell = (parseFloat(getComputedStyle(tile).getPropertyValue('--cell')) || 29) * scale;
  return socketAt(rect, item, e.clientX, e.clientY, cell) ?? undefined;
}

/**
 * The cell the item in hand would go down at with the pointer at (x, y), or null off the grid: read through its cells
 * and the gaps between them as drawn (HOR-8949), at the zoom the grid is drawn at.
 */
function cellAt({ node, size }: GridOnScreen, item: Item, x: number, y: number) {
  const box = screenRect(node);
  const scale = node.offsetWidth ? box.width / node.offsetWidth : 1;
  const style = getComputedStyle(node);
  const gap = { x: (parseFloat(style.columnGap) || 0) * scale, y: (parseFloat(style.rowGap) || 0) * scale };
  return cellAtPoint(box, item, size, x, y, gap);
}

/**
 * The item in hand sold (HOR-8023): at once, but for a worn one (`sellAsks`), whose first press asks ("Sell <name>?",
 * by `anchor`) and whose second sells, as Drop's tap does.
 */
function sellNow(anchor: HTMLElement | null) {
  const item = hand.item;
  const sell = screen?.actions.sellHeld;
  if (!item || !sell || !screen) return;
  if (screen.actions.sellAsks?.() && hand.asked !== item && anchor) {
    setAsked(item);
    screen.tooltip.ask(item, anchor, 'sell');
    return;
  }
  setAsked(null);
  screen.tooltip.hide();
  sell();
}

/** Charsi's panels take the item in hand: put down on her store or her gamble, it's sold. */
const sellPanels = new WeakSet<HTMLElement>();
function sellOnto(panel: HTMLElement) {
  if (sellPanels.has(panel)) return;
  sellPanels.add(panel);
  // Before her wares see the click, so putting an item down on one doesn't buy it.
  panel.addEventListener(
    'click',
    (e) => {
      const sell = screen?.actions.sellHeld;
      if (!hand.item || !sell) return;
      e.stopPropagation();
      e.preventDefault();
      sellNow(hand.node ?? panel);
    },
    true,
  );
}

/**
 * D2's drop (HOR-213): in a run, the item in hand put down outside the panels, on the world or the dimmed screen around
 * them, falls to the ground at the hero's feet. A mouse drops it at once; a finger's first tap asks ("Drop <name>?", by
 * the hand, as a tap shows an item's box) and a second tap outside drops it, so a stray tap doesn't lose a good item.
 * Between runs there's no `drop`: it stays in the hand, but for Wirt's Leg, which is let go of (HOR-1271); in the camp
 * the hero says she can't (`cantDrop`, HOR-1301).
 */
const dropScreens = new WeakSet<HTMLElement>();
function dropOutside(node: HTMLElement) {
  if (dropScreens.has(node)) return;
  dropScreens.add(node);
  node.addEventListener('click', (e) => {
    const item = hand.item;
    const drop = screen?.actions.drop;
    if (!item || !screen || !outsidePanels(e)) return;
    if (!drop) return void screen.actions.cantDrop?.();
    if (dropTap(item, hand.touch, hand.asked) === 'drop') {
      setAsked(null);
      screen.tooltip.hide();
      drop();
    } else if (hand.node) {
      // Portrait asks by its Drop button, clear of the item in hand over the finger (HOR-214); elsewhere by the hand.
      const anchor = dropButton && dropButton.offsetWidth > 0 ? dropButton : hand.node;
      setAsked(item);
      screen.tooltip.ask(item, anchor);
    }
  });
}

/**
 * Portrait's Drop button (HOR-214): on a phone the panels fill the screen, leaving little of the world around them to
 * tap, so while an item is in hand in a run a D2 button under the inventory drops it. As a tap outside does, its first
 * tap asks ("Drop <name>?", over the button, which shows pressed) and a second drops it.
 */
let dropButton: HTMLElement | null = null;
function dropButtonOn(button: HTMLElement) {
  if (dropButton === button) return;
  dropButton = button;
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const item = hand.item;
    const drop = screen?.actions.drop;
    if (!item || !drop || !screen) return;
    if (hand.asked === item) {
      setAsked(null);
      screen.tooltip.hide();
      drop();
    } else {
      setAsked(item);
      screen.tooltip.ask(item, button);
    }
  });
}

/**
 * Portrait's Sell button at Charsi's (HOR-393): on a phone her store is a tab away from the inventory, so while an item
 * is in hand a D2 button in the Drop button's place sells it, as putting it down on her panel does. In a run it stands
 * beside Drop (HOR-1266), as a mouse's Shift-click sells there and a finger has no Shift. One tap: what's sold by
 * mistake is on her Buy Back tab. Wirt's Leg stays in the hand with her refusal (Game's sellHeld).
 */
let sellButton: HTMLElement | null = null;
function sellButtonOn(button: HTMLElement) {
  if (sellButton === button) return;
  sellButton = button;
  // An iPad turned about while an item is in hand: the button follows the panels.
  addEventListener('resize', placeSellButton);
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const sell = screen?.actions.sellHeld;
    if (!hand.item || !sell || !screen) return;
    sellNow(button);
  });
}

/**
 * The Sell button on a touch screen held sideways (HOR-692, HOR-600): an iPad in landscape keeps the desktop's panels,
 * Charsi's store beside the inventory, where a finger has no Shift-click and nothing said that putting an item down on
 * her panel sells it. While an item is in hand the button stands where the inventory panel's hint box is, as portrait's
 * takes the hint line's place (style.css): D2's own panel button at its own size (SELL_BUTTON, as Close and Drop are),
 * centred on the box, never stretched to it. Null in portrait, or with no hint on screen.
 */
export const SELL_BUTTON = { width: 128, height: 35 };
export function sideSellBox(hint: { left: number; top: number; width: number; height: number } | null, portrait: boolean) {
  if (portrait || !hint || hint.width === 0) return null;
  return { left: Math.round(hint.left + (hint.width - SELL_BUTTON.width) / 2), top: Math.round(hint.top + (hint.height - SELL_BUTTON.height) / 2) };
}

/**
 * Lays Drop, Stash/Inventory and Sell over the hint box sideways (sideSellBox), side by side when more than one shows;
 * portrait's places are style.css's alone.
 */
function placeSellButton() {
  const hint = document.getElementById('inventory-panel')?.querySelector<HTMLElement>('.hint');
  const box = sideSellBox(hint ? screenRect(hint) : null, isPortrait());
  const character = document.getElementById('character');
  const showMove =
    !!character?.classList.contains('stashing') &&
    !character.classList.contains('can-drop') &&
    character.dataset.tab !== 'store' &&
    character.dataset.tab !== 'gamble' &&
    !!moveButton?.classList.contains('can-move');
  const shown: HTMLElement[] = [
    ...(character?.classList.contains('can-drop') && dropButton ? [dropButton] : []),
    ...(showMove && moveButton ? [moveButton] : []),
    ...(sellButton?.classList.contains('can-sell') ? [sellButton] : []),
  ];
  for (const button of [dropButton, moveButton, sellButton]) {
    if (!button) continue;
    const at = shown.indexOf(button);
    if (!box || at < 0) {
      button.style.left = '';
      button.style.top = '';
      continue;
    }
    const offset = (at - (shown.length - 1) / 2) * (SELL_BUTTON.width + 4);
    button.style.left = `${box.left + Math.round(offset)}px`;
    button.style.top = `${box.top}px`;
  }
}

/**
 * Portrait's Stash or Inventory button with the stash open (HOR-2256): on a phone the stash and the inventory are a tab
 * apart, and a finger dragging an item across took three taps over two tabs where a mouse's Ctrl-click takes one. While
 * an item is in hand, one tap on this D2 button, in the Sell button's place (beside it at Charsi's), moves it across:
 * from the stash into the inventory, from anywhere else into the stash's open tab, as Ctrl-click does.
 */
export const MOVE_LABELS = { stash: 'Stash', inventory: 'Inventory' } as const;
let moveButton: HTMLElement | null = null;
function moveButtonOn(button: HTMLElement) {
  if (moveButton === button) return;
  moveButton = button;
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    const move = screen?.actions.moveHeld;
    if (!hand.item || !move || !screen) return;
    screen.tooltip.hide();
    move();
  });
}

/** The item a tap asked to drop, or none; the Drop button shows pressed while it waits for the second tap. */
function setAsked(item: Item | null) {
  hand.asked = item;
  dropButton?.classList.toggle('asked', !!item);
}

/** Whether `target` is on the Drop, Sell or Move button, which neither moves the hand nor takes its question back. */
function onDropButton(target: EventTarget | null) {
  return target instanceof Node && [dropButton, sellButton, moveButton].some((button) => !!button && button.contains(target));
}

/**
 * What of the screen isn't the world around the panels: the panels and their tabs, D2's frame round them and its
 * control panel along the bottom (art drawn without taking the pointer, so told by where it lies). A portrait phone's
 * hint line under the inventory is only words over the world: a tap there is outside.
 */
const SCREEN_PARTS = '#character-panels .panel, #character .pt-tabs, .border-left, .border-right, #ctrlpnl .art, #mini-panel';

/** Whether a click landed off the character screen's panels, frame and buttons: on the world around them. */
function outsidePanels({ target, clientX: x, clientY: y }: MouseEvent) {
  if (!(target instanceof Element) || target.closest('button')) return false;
  for (const part of document.querySelectorAll(SCREEN_PARTS)) {
    const box = shownBox(part);
    if (box.width > 0 && x >= box.left && x < box.right && y >= box.top && y < box.bottom) return false;
  }
  return true;
}

/**
 * Where `part` shows on the screen. The control panel's pieces each span D2's whole 800×600 frame, clipped to their
 * part (style.css, `inset()` in the frame's pixels): their boxes would take most of a portrait phone's screen for the
 * panel (HOR-214), so a piece counts only where its clip lets it show.
 */
function shownBox(part: Element) {
  const box = screenRect(part);
  const group = part.closest<HTMLElement>('.ctrl-group');
  const clip = group && /^inset\(([^)]*)\)$/.exec(getComputedStyle(group).clipPath);
  if (!group || !clip) return box;
  const frame = screenRect(group);
  const [top, right = top, bottom = top, left = right] = clip[1].split(/\s+/).map((v) => parseFloat(v) || 0);
  const sx = frame.width / (group.offsetWidth || 1);
  const sy = frame.height / (group.offsetHeight || 1);
  const shown = { left: frame.left + left * sx, top: frame.top + top * sy, right: frame.right - right * sx, bottom: frame.bottom - bottom * sy };
  const l = Math.max(box.left, shown.left);
  const t = Math.max(box.top, shown.top);
  const r = Math.min(box.right, shown.right);
  const b = Math.min(box.bottom, shown.bottom);
  return { left: l, top: t, right: r, bottom: b, width: Math.max(0, r - l), height: Math.max(0, b - t) };
}

/**
 * A finger's drag of the item already in hand (HOR-8074): one tapped up, then pressed anywhere and moved DRAG_PX, is
 * dragged, and goes down where the finger lifts, as one dragged off its tile does (HOR-3701). A tap still puts it down
 * where it lands. Only a finger's press counts; a mouse carries the item in hand as it moves.
 */
export function heldDrag() {
  let from: { x: number; y: number } | null = null;
  return {
    press(touch: boolean, x: number, y: number) {
      from = touch ? { x, y } : null;
    },
    /** Whether this move makes the press a drag: once, the first move DRAG_PX or more from it. */
    move(x: number, y: number) {
      if (!from || Math.hypot(x - from.x, y - from.y) < DRAG_PX) return false;
      from = null;
      return true;
    },
    lift() {
      from = null;
    },
  };
}

/** The hand's pointer listeners, once: the item in hand follows the pointer, and the cells under it are tinted. */
let following = false;
function followPointer() {
  if (following) return;
  following = true;
  const drag = heldDrag();
  const track = (e: PointerEvent) => {
    // A finger tapping the floating Larzuk's Essence lets go of it back to its count, as a right-click does.
    if (e.type === 'pointerdown' && e.pointerType === 'touch' && hand.item && isEssence(hand.item) && hand.node && screen) {
      const box = screenRect(hand.node);
      if (e.clientX >= box.left && e.clientX < box.right && e.clientY >= box.top && e.clientY < box.bottom) {
        e.preventDefault();
        screen.actions.release();
        return;
      }
    }
    // A finger on the Drop or Sell button, or on a box it taps to compare, leaves the item in hand where it was, over
    // the inventory, not over the button.
    if (onDropButton(e.target) || onCompareBox(e.target)) return;
    hand.x = e.clientX;
    hand.y = e.clientY;
    hand.touch = e.pointerType === 'touch';
    // A press anywhere but outside the panels takes back a finger's question whether to drop the item (HOR-213).
    if (e.type === 'pointerdown' && hand.asked && !outsidePanels(e)) setAsked(null);
    if (!hand.item) return;
    // A finger pressed with an item in hand and moved off is a drag (HOR-8074): its box, shown since the tap that
    // picked it up, goes, and lifting puts it down.
    if (e.type === 'pointerdown' && !hand.dragging) drag.press(hand.touch, e.clientX, e.clientY);
    else if (e.type === 'pointermove' && !hand.dragging && drag.move(e.clientX, e.clientY)) {
      hand.dragging = true;
      screen?.tooltip.hide();
    }
    placeHand();
    tint();
  };
  addEventListener('pointermove', track, true);
  addEventListener('pointerdown', track, true);
  // A drag's finger lifted (HOR-3701): the click a tap would give, where it lifted, on the panels only. Off them the item
  // stays in hand, as a stray drag shouldn't drop or sell it.
  const lift = (e: PointerEvent) => {
    drag.lift();
    if (!hand.dragging) return;
    hand.dragging = false;
    if (e.type === 'pointercancel' || !hand.item) return;
    track(e);
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (!under?.closest('#character-panels')) return;
    under.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
  };
  addEventListener('pointerup', lift, true);
  addEventListener('pointercancel', lift, true);
  // A right-click with Larzuk's Essence in hand puts it back (HOR-4663), as D2's tome cursor is let go of.
  addEventListener(
    'contextmenu',
    (e) => {
      if (!hand.item || !isEssence(hand.item) || !screen) return;
      e.preventDefault();
      screen.actions.release();
    },
    true,
  );
  // Without a right-click: tapping the close button, or the essence indicator while one is in hand, lets it go too.
  addEventListener(
    'click',
    (e) => {
      if (!hand.item || !isEssence(hand.item) || !screen) return;
      const target = e.target as Element | null;
      if (target?.closest?.('.inv-essence')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        screen.actions.release();
        return;
      }
      if (target?.closest?.('#char-close')) screen.actions.release();
    },
    true,
  );
}

/** Puts the view's item in hand (or none) into the hand, and redraws it where the pointer is. */
function holdItem(view: CharacterView) {
  const lifted = view.held && view.held !== hand.item;
  hand.item = view.held;
  if (hand.asked !== view.held) setAsked(null);
  document.body.classList.toggle('holding', !!view.held);
  if (view.held) placeSellButton();
  if (!view.held) {
    hand.node?.remove();
    hand.node = null;
    return tint();
  }
  const [w, h] = itemSize(view.held);
  const cell = cellSize();
  const node = (hand.node ??= div('hand'));
  node.className = `hand ${view.held.rarity}`;
  node.style.setProperty('--item-alpha', `${itemAlpha(view.held)}`);
  node.style.width = `${w * cell}px`;
  node.style.height = `${h * cell}px`;
  const icon = view.icon(view.held);
  node.textContent = view.held.base;
  if (icon) {
    // The art at the grid's scale on the screen (D2's 29 px cells, `--cell`), as the tile it came from drew it.
    const layout = parseFloat(getComputedStyle(screen?.grids[0]?.node ?? document.body).getPropertyValue('--cell')) || cell;
    showIcon(node, icon, view.held.base);
    const img = node.querySelector('img');
    if (img) {
      img.width = (icon.width * cell) / layout;
      img.height = (icon.height * cell) / layout;
    }
  }
  showStack(node, view.held);
  if (!node.isConnected) document.body.append(node);
  placeHand();
  tint();
  // A finger can't hover: what it picked up shows its box until the next tap.
  if (lifted && hand.touch && !hand.dragging && screen) screen.tooltip.arm(view.held, node, true);
}

/** A grid cell's size on the screen now: the first grid that shows, or as last measured. */
function cellSize() {
  for (const grid of screen?.grids ?? []) {
    const width = screenRect(grid.node).width;
    if (width > 0) return (hand.cell = width / grid.size.columns);
  }
  return hand.cell || 29;
}

/** The item in hand where the pointer is: centred on a mouse, as D2's hand holds it, and just above a finger. */
function placeHand() {
  const node = hand.node;
  if (!node) return;
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  node.style.left = `${hand.x - width / 2}px`;
  node.style.top = `${hand.touch ? hand.y - height - FINGER_GAP : hand.y - height / 2}px`;
  node.classList.toggle('hidden', hand.x < 0);
}

/**
 * Whether the cells under the item in hand light red (HOR-6129): where it doesn't fit, and where it fits but the grid's
 * own rule refuses it (`refuses`: the Charms window's, a ring or a second Gheed's Fortune), as D2 lights a grid red where
 * an item can't go down. The tint asked the cells alone, and lit the Charms window green under a ring the drop refused.
 */
export function footprintBlocked(fits: boolean, refuses?: () => boolean): boolean {
  return !fits || !!refuses?.();
}

/**
 * D2's tint under the item in hand: green on the cells it would go down on (over the one item it would swap, which
 * lights up), red where it won't; on the paper doll, the slot it would go on in green, or in red if it can't.
 */
function tint() {
  for (const grid of screen?.grids ?? []) {
    grid.footprint.classList.add('hidden');
    for (const tile of grid.tiles.values()) tile.classList.remove('swap');
  }
  for (const { box } of screen?.slots ?? []) box.classList.remove('fits', 'blocked');
  const item = hand.item;
  // The Uniques tab's stone of the unique in hand's category glows (HOR-846), wherever the hand is.
  const uniques = screen?.uniques;
  const goes = item && uniqueSlot(item)?.category;
  for (const [id, stone] of uniques?.stones ?? []) stone.classList.toggle('target', id === goes);
  if (!item || !screen) return previewOff();
  for (const grid of screen.grids) {
    const cell = cellAt(grid, item, hand.x, hand.y);
    if (!cell) continue;
    const drop = dropAt(grid.items, item, cell, grid.size);
    const [w, h] = itemSize(item);
    grid.footprint.style.gridArea = `${cell.y + 1} / ${cell.x + 1} / span ${h} / span ${w}`;
    grid.footprint.classList.remove('hidden');
    const swap = drop.fits ? drop.swap : null;
    const refuses = grid.name === 'charms' ? screen.view.refusesCharm : undefined;
    const blocked = footprintBlocked(drop.fits, refuses && (() => refuses(item, swap)));
    grid.footprint.classList.toggle('blocked', blocked);
    if (!blocked && swap) grid.tiles.get(swap)?.classList.add('swap');
    return previewOff();
  }
  // Over the Uniques tab's list (HOR-846): the unique's card green where it's free; the list in red for what the tab
  // doesn't keep, and for a twin of one kept there, which it refuses (HOR-3135).
  if (uniques) {
    for (const box of uniques.slots.values()) box.classList.remove('fits');
    const box = screenRect(uniques.list);
    const over = box.width > 0 && hand.x >= box.left && hand.x < box.right && hand.y >= box.top && hand.y < box.bottom;
    const slot = uniqueSlot(item);
    // A twin that rolls better swaps in (HOR-3896): the kept one's card green, as D2 lights the item a drop swaps.
    const free = !!slot && takesHeld(uniques.kept, item);
    const shown = free && uniques.slots.get(slotKey(slot));
    uniques.list.classList.toggle('refuse', over && !free);
    // A unique whose card is in another category: the list in green, as it goes into its place there.
    uniques.list.classList.toggle('accept', over && free && !shown);
    if (over) {
      if (shown) shown.classList.add('fits');
      return previewOff();
    }
  }
  const box = document.elementFromPoint(hand.x, hand.y)?.closest<HTMLElement>('[data-slot]');
  const doll = box && screen.slots.find((s) => s.box === box)?.doll;
  if (!box || !doll) return previewOff();
  const slot = box.dataset.slot as EquipSlot;
  if (!doll.fits(item, slot)) return previewOff();
  box.classList.add(doll.canWear(item) ? 'fits' : 'blocked');
  // Held over a slot of the hero's it would go on, the stats show what it would change (HOR-222).
  if (doll.owner === HERO) previewOn(item, slot);
  else previewOff();
}

/** A grid's empty cells, the inventory's or the stash's. */
function gridCells(columns: number, rows: number) {
  const cells: HTMLElement[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const cell = div('cell');
      cell.style.gridArea = `${y + 1} / ${x + 1}`;
      cells.push(cell);
    }
  }
  return cells;
}

/**
 * An item in its place on a grid, in red when the hero can't use it (another class's) or not yet (above her level,
 * HOR-451), as D2 shows it.
 */
function gridTile({ item, x, y }: Placement, view: CharacterView, tooltip: ItemTooltip, acts: TileActions) {
  const [w, h] = itemSize(item);
  const tile = itemTile(item, view.icon(item), tooltip, acts, true);
  // A quest item (HOR-1636) is worn by no one but used: never red. A charm (HOR-1367) is worn by no one either: red only
  // with another class's skills on it.
  const unusable = isCharm(item) ? itemClasses(item).some((c) => c !== view.cls) : (!canEquip(item, view.cls) && !isQuestItem(item)) || !isActive(item, view.level, view.cls);
  tile.classList.toggle('unusable', unusable);
  tile.style.gridArea = `${y + 1} / ${x + 1} / span ${h} / span ${w}`;
  return tile;
}

/** Where a hover box may go: the screen less a phone's notch and home bar, and EDGE off each side. */
function screenRoom(): Area {
  const safe = safeArea();
  return { left: safe.left + EDGE, top: safe.top + EDGE, right: innerWidth - safe.right - EDGE, bottom: innerHeight - safe.bottom - EDGE };
}

/** The character screen's stats panel (renderCharacter's `nodes.stats`), whose numbers preview what an item changes (HOR-222). */
let statsPanel: HTMLElement | null = null;

/** The stats panel's box on the screen while it shows (not under the stash, a trade window or the merc's panel), else null. */
function statsArea(): Area | null {
  if (!statsPanel?.isConnected) return null;
  const rect = screenRect(statsPanel);
  return rect.width > 0 && rect.height > 0 ? rect : null;
}

/** The Drop and Sell buttons' boxes while they show (a touch screen, an item in hand), which an item's box keeps clear of (HOR-7671). */
function buttonAreas(): Area[] {
  return [dropButton, sellButton].flatMap((button) => {
    if (!button?.isConnected) return [];
    const rect = screenRect(button);
    return rect.width > 0 && rect.height > 0 ? [rect] : [];
  });
}

/** D2-style hover description: name in its rarity colour, base, then affixes in blue. */
class ItemTooltip {
  private node: HTMLElement;
  private view: CharacterView;
  /** The tile whose item the box shows, or null while it's put away. */
  private shown: HTMLElement | null = null;
  /** The item a tap showed, whose box stays until a tap anywhere else puts it away. */
  private armed: HTMLElement | null = null;
  /** The item tile a finger inspected, marked so touch shows its sockets (style.css). */
  private inspected: HTMLElement | null = null;
  private markInspected(anchor: HTMLElement | null) {
    if (this.inspected && this.inspected !== anchor) this.inspected.classList.remove('touch-inspected');
    this.inspected = anchor && anchor.classList.contains('item') ? anchor : null;
    if (this.inspected) this.inspected.classList.add('touch-inspected');
  }
  private dismiss = (e: PointerEvent) => {
    if (!this.armed?.contains(e.target as Node) && !onCompareBox(e.target)) this.hide();
  };

  /** What the box shows now, to show again as Alt comes or goes (HOR-3192): its item and how it was put up. */
  private last: { item: Item; anchor: HTMLElement; compare: boolean; tapped: boolean } | null = null;

  constructor(node: HTMLElement, view: CharacterView) {
    this.node = node;
    this.view = view;
    watchRanges(() => {
      const last = this.last;
      if (last && this.shows(last.anchor)) this.show(last.item, last.anchor, last.compare, last.tapped);
    });
  }

  /**
   * `compare`: an item carried, not worn, which compares with what's worn (HOR-1605) and would say what wearing it
   * changes (HOR-222). `tapped`: a finger's tap put it up, so a tap on it compares.
   */
  show(item: Item, anchor: HTMLElement, compare = false, tapped = false) {
    this.last = { item, anchor, compare, tapped };
    this.markInspected(tapped ? anchor : null);
    const price = sellPrice(item);
    const hint = compare && tapped && asksCompare(item, this.node) ? div('hint', TAP_TO_COMPARE) : null;
    this.node.replaceChildren(
      ...itemLines(item, this.view),
      ...(compare && WORN_DAMAGE_LINE && !isWirtsLeg(item) && !isQuestItem(item) ? compareLines(this.view, item) : []),
      // Charsi buys no quest item but the Codex (HOR-2939), nor Wirt's Leg (HOR-376): no price; nor another player's hero's (HOR-2716).
      ...(price > 0 && !this.view.inspect ? [div('price', `Sells for ${wholeNumber(this.view.salePrice?.(item) ?? price)} gold`)] : []),
      ...(hint ? [hint] : []),
    );
    this.place(anchor);
    if (!compare) return endCompare(this.node);
    offerCompare(item, this.node, anchor, () => (tapped ? this.arm(item, anchor, compare) : this.show(item, anchor, compare)), hint);
  }

  /** Puts the box up by `anchor`. */
  private place(anchor: HTMLElement) {
    // Centred above the item, else below it, else as high as it fits; never past a side or the screen's top or bottom
    // (D2's UI scales it up, so a long unique's box can be taller than the room above an item); and clear of the stats
    // panel, whose numbers preview what the item changes, where there's room beside it (HOR-5017, `placeItemBox`); and
    // never over a touch screen's Drop and Sell buttons (HOR-7671). It's laid out from the screen's left edge at the
    // width its lines want, then held at that width: left alone, its width would follow the room right of its centre,
    // and moving it in from an edge would re-wrap it wider than measured.
    const box = screenRect(anchor);
    this.shown = anchor;
    this.node.style.width = '';
    this.node.style.left = '0px';
    this.node.style.top = '0px';
    this.node.classList.add('below');
    this.node.classList.remove('hidden');
    // Measured once D2Hud has redrawn the lines in D2's font (its MutationObserver runs first). Placed by its top
    // edge (.below's transform: centred on `left`, hanging from `top`).
    queueMicrotask(() => {
      this.node.style.width = `${this.node.offsetWidth}px`;
      const size = screenRect(this.node);
      const at = placeItemBox(box, size, screenRoom(), GAP, statsArea(), buttonAreas());
      this.node.style.left = `${at.left + size.width / 2}px`;
      this.node.style.top = `${at.top}px`;
    });
  }

  /** Whether the box is showing `anchor`'s item. */
  shows(anchor: HTMLElement) {
    return this.shown === anchor && !this.node.classList.contains('hidden');
  }

  /** A box of `lines` alone by `anchor`: a missing unique's name and base on the Uniques tab (HOR-846). */
  lines(lines: HTMLElement[], anchor: HTMLElement) {
    this.last = null;
    this.markInspected(null);
    endCompare(this.node);
    this.node.replaceChildren(...lines);
    this.place(anchor);
  }

  /** `lines` as a tap's box, up until the next tap. */
  armLines(lines: HTMLElement[], anchor: HTMLElement) {
    this.lines(lines, anchor);
    this.armed = anchor;
    addEventListener('pointerdown', this.dismiss, true);
  }

  /**
   * A kept card's Swap (HOR-3896, swapTag): the better twin's box, headed `where` it lies, with the kept copy's beside
   * it (offerCompare), ending in how to swap. A tap's (`tapped`, which swaps) stays up until the next tap, and its last
   * line takes a tap of its own, as "Tap to compare" does: a tap there swaps.
   */
  offerSwap(twin: Item, anchor: HTMLElement, where: string, tapped: (() => void) | null) {
    this.show(twin, anchor, true, !!tapped);
    const heading = div('hint', where);
    heading.classList.add('heading');
    this.node.prepend(heading);
    const line = div('hint', tapped ? SWAP_TAP : SWAP_CLICK);
    this.node.append(line);
    if (!tapped) return;
    line.classList.add('tap-compare');
    line.onclick = (e) => {
      e.stopPropagation();
      tapped();
    };
    this.armed = anchor;
    addEventListener('pointerdown', this.dismiss, true);
  }

  /** Whether a tap's Swap box is up on `anchor`: the next tap there swaps. */
  asks(anchor: HTMLElement) {
    return this.armed === anchor && this.shows(anchor);
  }

  /** A tap's show: the box stays up until the next tap. */
  arm(item: Item, anchor: HTMLElement, compare = false) {
    this.show(item, anchor, compare, true);
    this.armed = anchor;
    addEventListener('pointerdown', this.dismiss, true);
  }

  /**
   * A finger's tap outside the panels with `item` in hand (HOR-213): "Drop <name>?" by the hand, up until the next tap,
   * which drops it if it's outside too.
   */
  ask(item: Item, anchor: HTMLElement, verb: 'drop' | 'sell' = 'drop') {
    this.last = null;
    this.markInspected(null);
    endCompare(this.node);
    const name = trItem(item.name, item.rarity, item.base);
    // Selling a worn item asks too (HOR-8023), by the same box: a tap on a finger, a click on a mouse.
    const again = verb === 'drop' ? 'Tap again to drop' : hand.touch ? 'Tap again to sell' : 'Click again to sell';
    this.node.replaceChildren(div(item.rarity, verb === 'drop' ? `Drop ${name}?` : `Sell ${name}?`), div('price', again));
    this.place(anchor);
    this.armed = anchor;
    addEventListener('pointerdown', this.dismiss, true);
  }

  hide() {
    endCompare(this.node);
    this.markInspected(null);
    this.node.classList.add('hidden');
    this.shown = null;
    this.armed = null;
    removeEventListener('pointerdown', this.dismiss, true);
  }
}

/**
 * An item's D2 box lines: its name in its rarity's colour, the base under a rare, set item or unique, then its
 * properties; a set item's set read against the gear worn on the screen up now (the merc's with his panel open).
 */
export function itemLines(item: Item, view: CharacterView, ranges = rangesShown(compare.held || compare.tapped)): HTMLElement[] {
  const info = describeItem(item, view.cls, view.level, view.wearer, screen?.worn ?? view.equipped, view.chargesLeft?.(item));
  // A unique's D2 property that does nothing here reads greyed ('inert'); a set item's green and gold lines (HOR-174)
  // take its set's colours.
  const kind = (line: ItemLine) =>
    line.unusable ? 'unusable' : line.inert ? 'inert' : line.tone === 'set' ? 'set' : line.tone === 'gold' ? 'unique' : line.implicit ? 'implicit' : 'mod';
  // A line Charsi's tempers raised (HOR-6256): D2's crafted orange, its tempers after it (d2hud.ts printTooltip).
  const tempers = itemTempersOn(item, view.cls, view.level);
  const tempered = (node: HTMLElement, line: ItemLine) => {
    const n = kind(line) === 'mod' ? tempers(line) : 0;
    if (n) {
      node.classList.replace('mod', 'tempered');
      node.dataset.tempers = temperMark(n);
    }
    return node;
  };
  return [
    div(item.rarity, trItem(info.name, item.rarity, item.base)),
    // A runeword's base in grey, under its gold name, as D2's (HOR-180).
    ...(info.base ? [div(item.rarity === 'runeword' ? 'inert' : item.rarity, trItem(info.base))] : []),
    // Whether the Uniques tab keeps one already (HOR-3143), under the name and base.
    ...[view.collection?.(item)].flatMap((line) => (line ? [div(collectionTone(line).className, line.text)] : [])),
    // What a rolled line could roll (HOR-3192), drawn after it in grey (d2hud.ts printTooltip) while Alt is held, on the
    // compare, or with Options' STAT RANGES on (statRanges.ts).
    ...info.lines.map((line) => tempered(withRange(div(kind(line), line.text === CHARM_LINE ? charmsKeyed(line.text) : line.text), ranges ? line.range : undefined), line)),
    // A charm outside the Charms window gives nothing, and says so in red (HOR-3454), with the key that opens it (HOR-6407).
    ...[charmIdleLine(item, view.charms)].flatMap((line) => (line ? [div('unusable', charmsKeyed(line))] : [])),
    // A quest item that's a copy says so in red (HOR-2578), so it never reads as broken.
    ...[isQuestItem(item) ? view.copyLine?.(item) : null].flatMap((line) => (line ? [div('unusable', line)] : [])),
    // Why no play gives it (HOR-2926), in red last, as D2 says what keeps her from using an item.
    ...[faultLine(item)].flatMap((line) => (line ? [div('unusable', line)] : [])),
  ];
}

/** `node`, a box's line, carrying `range` for D2Hud to draw after it in grey (HOR-3192); as it is without one. */
function withRange(node: HTMLElement, range: string | undefined) {
  if (range) node.dataset.range = range;
  return node;
}

// ——— Comparing with what's worn (HOR-1605) ———

/** The grey line under a tapped item's box that has worn gear to compare with. */
export const TAP_TO_COMPARE = 'Tap to compare';

/**
 * D2R's compare: while Shift is held (the pad's LB holds it, padControl.ts), a carried item's box, or a ware's at
 * Charsi's (d2screens.ts), has the worn gear it would replace beside it, each as a D2 box under a grey "Equipped"
 * (itemCompare.ts). A finger has no Shift: the box of an item it picked up, or of a ware it tapped, ends in a grey "Tap
 * to compare", and a tap on that line compares. Only the line takes the tap: the boxes cover the grid, and a tap
 * anywhere else puts them all away and does what it did before (puts the item down, buys the ware).
 */
const compare = {
  held: false,
  /** A finger's tap asked for it, for the box `on`. */
  tapped: false,
  /** The box up now with worn gear to compare: its item, and how its owner puts it up again as compare comes or goes. */
  on: null as { item: Item; box: HTMLElement; redraw: () => void } | null,
  /** The box whose side boxes are up now, worn gear's or the collection's. */
  shown: null as HTMLElement | null,
};

/** The worn gear `item` compares with on the character screen up now; none without one (Charsi's window alone). */
function wornFor(item: Item) {
  return screen ? wornToCompare(item, screen.worn) : [];
}

/** Whether `box`, a tapped item's, says "Tap to compare": there's worn gear to, and the tap hasn't yet. */
export function asksCompare(item: Item, box: HTMLElement) {
  return wornFor(item).length > 0 && !(compare.tapped && compare.on?.box === box && compare.on.item === item);
}

/** Whether a press is on a box's "Tap to compare", which keeps the box up. */
export function onCompareBox(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('.tap-compare');
}

/** Shift, held and let go, once: a pad's LB presses it too. Off as the window loses focus, as a key let go unseen. */
let listening = false;
function listenCompare() {
  if (listening) return;
  listening = true;
  const key = (on: boolean) => (e: KeyboardEvent) => {
    if (e.key === 'Shift') holdCompare(on);
  };
  addEventListener('keydown', key(true), true);
  addEventListener('keyup', key(false), true);
  addEventListener('blur', () => holdCompare(false));
}

function holdCompare(on: boolean) {
  if (compare.held === on) return;
  compare.held = on;
  compare.on?.redraw();
}

/**
 * The side boxes (play/index.html): the worn gear's, two for the rings, and the collection's copy before them
 * (HOR-3326); D2Hud prints their lines in D2's font, as #tooltip's.
 */
function wornBoxes() {
  return [...document.querySelectorAll<HTMLElement>('.worn-box')];
}

/**
 * Just after `box`, an item's, is put up by `anchor`: with compare on (Shift held, or a finger's tap), the boxes of the
 * worn gear it compares with go up beside it, and all of them are laid out together; else none. `hint`: the box's
 * "Tap to compare" line, which a finger taps to compare. `redraw` puts it up again as compare comes and goes. With the
 * stash open, a unique or a set item the Uniques tab keeps one of has the kept one's box beside it at once, "In your
 * collection" over it (HOR-3326): a player putting a second copy in or selling it sees which rolled better, on a
 * mouse's hover or a finger's tap alike, Shift or not.
 */
export function offerCompare(item: Item, box: HTMLElement, anchor: HTMLElement, redraw: () => void, hint: Element | null = null) {
  const worn = wornFor(item);
  const kept = screen ? collectionToCompare(item, screen.collection) : null;
  if (compare.on?.box !== box || compare.on.item !== item) compare.tapped = false;
  compare.on = worn.length ? { item, box, redraw } : null;
  box.style.transform = '';
  box.style.transformOrigin = '';
  if (hint instanceof HTMLElement && worn.length) tapToCompare(hint);
  const showing = worn.length > 0 && !!screen && (compare.held || compare.tapped);
  const beside = [...(kept ? [{ label: KEPT_COPY, item: kept }] : []), ...(showing ? worn.map((w) => ({ label: 'Equipped', item: w })) : [])];
  compare.shown = beside.length ? box : null;
  const nodes = wornBoxes();
  nodes.forEach((node, i) => {
    if (i >= beside.length) return node.classList.add('hidden');
    node.replaceChildren(div('equipped', beside[i].label), ...itemLines(beside[i].item, screen!.view));
    node.style.width = '';
    node.style.left = '0px';
    node.style.top = '0px';
    node.style.transform = '';
    node.classList.add('below');
    node.classList.remove('hidden');
  });
  if (!beside.length) return;
  const shown = nodes.slice(0, beside.length);
  // Once the box is placed and every box's lines are in D2's font (their MutationObservers and the box's own placing
  // were queued first): each measured where it is, then laid out from their top-left corners, at the scale each was.
  queueMicrotask(() => {
    if (compare.shown !== box || box.classList.contains('hidden')) return;
    // Held at the width each was laid out at, as character.ts's box is: moved, it would re-wrap to the room beside it.
    const all = [box, ...shown];
    for (const node of all) node.style.width = `${node.offsetWidth}px`;
    const sizes = all.map((node) => screenRect(node));
    const layout = layoutCompare(screenRect(anchor), sizes, screenRoom(), GAP, statsArea());
    all.forEach((node, i) => {
      const scale = (sizes[i].width / (node.offsetWidth || 1)) * layout.scale;
      node.style.transformOrigin = '0 0';
      node.style.transform = `scale(${scale})`;
      node.style.left = `${layout.at[i].left}px`;
      node.style.top = `${layout.at[i].top}px`;
    });
  });
}

/** `box` went away or shows something else: the worn boxes with it, and it's drawn as its owner places it. */
export function endCompare(box: HTMLElement) {
  box.style.transform = '';
  box.style.transformOrigin = '';
  const owner = compare.on?.box ?? compare.shown;
  if (owner && owner !== box) return;
  compare.on = null;
  compare.tapped = false;
  compare.shown = null;
  for (const node of wornBoxes()) node.classList.add('hidden');
}

/** A finger's tap on a box's "Tap to compare" line (a new line each time a box goes up): the worn boxes come. */
function tapToCompare(line: HTMLElement) {
  line.classList.add('tap-compare');
  line.onclick = (e) => {
    if (!compare.on) return;
    e.stopPropagation();
    compare.tapped = true;
    compare.on.redraw();
  };
}

/** What a tile does: on a click (or tap), and on a right-click (or a finger's hold). */
interface TileActions {
  click: (e: MouseEvent) => void;
  secondary: () => void;
  /** Worn gear: a finger's first tap shows its box, the next picks it up (HOR-2448), as a mouse reads it by hovering. */
  peek?: boolean;
}

/**
 * An item on the doll or in the grid. A mouse hovers for its box, clicks to pick it up and right-clicks to put it on
 * or take it off; a finger taps to pick it up and holds for the right-click's. With an item in hand a click is the
 * grid's or the slot's, to put it down. Pointer events, not the mouse events phones emulate for a tap: iOS drops the
 * click when an emulated mouseover changes the page.
 */
function itemTile(item: Item, icon: ItemIcon | null, tooltip: ItemTooltip, acts: TileActions, carried = false) {
  const tile = div(`item ${item.rarity}`, item.base);
  // Its id, for Charsi's anvil (HOR-6256) to fade the item it holds where it lies.
  tile.dataset.item = item.id;
  if (icon) showIcon(tile, icon, item.base);
  showStack(tile, item);
  showSockets(tile, item);
  // The Horadric Codex (HOR-2581) is the Book of Skill's icon in a tint of its own, as on the floor.
  if (isCodex(item)) tile.classList.add('codex');
  // An ethereal item's art is see-through, as D2's (HOR-5972), as on the floor.
  tile.style.setProperty('--item-alpha', `${itemAlpha(item)}`);
  // An item no play gives (HOR-2926: edited, or an old one a later rule doesn't allow), in a red border wherever it lies.
  if (itemFault(item)) tile.classList.add('not-legit');
  let touch = false;
  // Pressed here: a click counts only after a press on this tile, not one that began on an item a sale took away.
  let pressed = false;
  let held = false;
  let holdTimer = 0;
  let down = { x: 0, y: 0 };
  let scrolls = false;
  tiles.set(tile, { item, tooltip, carried });
  // As in D2, nothing's box shows while an item is in hand. An item carried (not worn) previews itself worn (HOR-222).
  const hover = () => {
    tooltip.show(item, tile, carried);
    if (carried) previewOn(item);
  };
  tile.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !hand.item) hover();
  };
  // A tile drawn in under the mouse gets no pointerenter from Chrome until the mouse leaves it and comes back: its first
  // move over it shows the box instead.
  tile.onpointermove = (e) => {
    if (e.pointerType !== 'touch' && !hand.item && !tooltip.shows(tile)) hover();
    // A finger pressed here and moved off (HOR-3701): it picks the item up as a tap does, and lifting puts it down. In a
    // list that scrolls (the Uniques tab's), an upright move is the list's scroll, so only a sideways one drags (HOR-3815).
    const dx = Math.abs(e.clientX - down.x);
    const dy = Math.abs(e.clientY - down.y);
    if (touch && pressed && scrolls && dy >= DRAG_PX && dy >= dx) {
      clearTimeout(holdTimer);
      pressed = false;
      return;
    }
    if (touch && pressed && !held && !hand.item && !acts.peek && Math.hypot(dx, dy) >= DRAG_PX) {
      clearTimeout(holdTimer);
      pressed = false;
      tooltip.hide();
      hand.dragging = true;
      acts.click(e);
      if (!hand.item) hand.dragging = false;
    }
  };
  tile.onpointerleave = (e) => {
    clearTimeout(holdTimer);
    if (e.pointerType !== 'touch') {
      tooltip.hide();
      if (!hand.item) previewOff();
    }
  };
  tile.onpointerdown = (e) => {
    touch = e.pointerType === 'touch';
    scrolls = !!tile.closest(SCROLLING_LISTS);
    down = { x: e.clientX, y: e.clientY };
    pressed = true;
    held = false;
    if (touch && !hand.item) {
      holdTimer = window.setTimeout(() => {
        held = true;
        tooltip.hide();
        acts.secondary();
      }, HOLD_MS);
    }
  };
  tile.onpointerup = () => clearTimeout(holdTimer);
  // The browser took the finger for a scroll (HOR-3815): no click to come from it.
  tile.onpointercancel = () => {
    clearTimeout(holdTimer);
    pressed = false;
  };
  // A right-click puts it on or takes it off, as D2's does; a finger's long press is its hold, not the browser's menu.
  tile.oncontextmenu = (e) => {
    e.preventDefault();
    if (!touch && !hand.item) {
      tooltip.hide();
      acts.secondary();
      hoverAt(e.clientX, e.clientY);
    }
  };
  tile.onclick = (e) => {
    // With an item in hand, the click goes on to the grid or slot under it, which puts it down.
    if (hand.item) return;
    e.stopPropagation();
    if (!pressed || held) return;
    pressed = false;
    if (touch && acts.peek && !tooltip.shows(tile)) return tooltip.arm(item, tile);
    tooltip.hide();
    acts.click(e);
    // As D2's hover: the box of whatever is under the mouse now, without waiting for it to move (after a sale, the
    // item that took this one's place). Not with an item in hand.
    if (!touch && !hand.item) hoverAt(e.clientX, e.clientY);
  };
  return tile;
}

/** Shows the box of the item tile under a point, if there is one. */
function hoverAt(x: number, y: number) {
  const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>('.item');
  const entry = tile && tiles.get(tile);
  if (!tile || !entry) return previewOff();
  entry.tooltip.show(entry.item, tile, entry.carried);
  if (entry.carried) previewOn(entry.item);
  else previewOff();
}

/** The art sockets are drawn with (HOR-4663): D2's empty socket, each jewel's own picture and a runeword's runes' (HOR-6181); set as the screen draws. */
const socketArt: {
  socket: ItemIcon | null;
  icon: ((item: Item) => ItemIcon | null) | null;
  rune: ((rune: string) => ItemIcon | null) | null;
} = { socket: null, icon: null, rune: null };

/**
 * A stack's count, small in its icon's corner (HOR-4663): a departure from D2, whose box alone says "Quantity", as Path
 * of Exile's and D2R's shared stash draw it, since a stack's size matters while it's used.
 */
function showStack(tile: HTMLElement, item: Item) {
  if (!isStackable(item) || stackCount(item) < 2) return;
  tile.append(div('stack-count', String(stackCount(item))));
}

/**
 * An item's sockets over its art (HOR-4663), as D2 draws them on the item under the mouse: its empty sockets in D2's
 * gemsocket, a jewel's picture in each it fills, a runeword's runes in its (HOR-6181), each where D2 1.14d puts it for
 * the count and the item's size (items.ts socketSpots, HOR-6402), over the item's cells centred in the tile. style.css
 * shows them while the tile is hovered.
 */
function showSockets(tile: HTMLElement, item: Item) {
  const fills = socketFill(item);
  if (fills.length === 0) return;
  const box = div('sockets');
  const [w, h] = itemSize(item);
  box.style.setProperty('--socket-w', String(w));
  box.style.setProperty('--socket-h', String(h));
  const spots = socketSpots(item);
  for (const [i, fill] of fills.entries()) {
    const socket = div('socket');
    socket.style.setProperty('--socket-x', String(spots[i].x));
    socket.style.setProperty('--socket-y', String(spots[i].y));
    const art = 'rune' in fill ? socketArt.rune?.(fill.rune) : fill.jewel ? socketArt.icon?.(fill.jewel) : socketArt.socket;
    if (art) {
      const img = document.createElement('img');
      img.src = art.url;
      img.width = art.width;
      img.height = art.height;
      img.alt = '';
      img.draggable = false;
      socket.append(img);
    }
    if ('jewel' in fill && !fill.jewel) socket.classList.add('empty');
    box.append(socket);
  }
  tile.append(box);
}

/** Swaps the tile's name for its art, centred at D2 size; the name comes back if the image fails to load. */
function showIcon(tile: HTMLElement, icon: ItemIcon, name: string) {
  const img = document.createElement('img');
  img.src = icon.url;
  img.width = icon.width;
  img.height = icon.height;
  img.alt = name;
  img.draggable = false;
  img.onerror = () => {
    tile.classList.remove('art');
    tile.textContent = name;
  };
  tile.classList.add('art');
  tile.replaceChildren(img);
}

// ——— Previewing a change of gear (HOR-222) ———

/** The screen's previews: its view, how it draws its stats, what's previewed now, and what each item would bring. */
let previews: {
  view: CharacterView;
  draw: (preview: HeroNumbers | null) => void;
  item: Item | null;
  slot: EquipSlot | null;
  cache: Map<string, GearPreview | null>;
} | null = null;

/** What `item` worn in `slot` (or its own slot) would make of the hero, worked out once per screen. */
function previewOf(item: Item, slot?: EquipSlot): GearPreview | null {
  if (!previews?.view.preview) return null;
  const key = `${item.id}|${slot ?? ''}`;
  if (!previews.cache.has(key)) previews.cache.set(key, previews.view.preview(item, slot));
  return previews.cache.get(key) ?? null;
}

/** The stats panel shows what `item` would change; one the hero can't wear previews nothing. */
function previewOn(item: Item, slot?: EquipSlot) {
  if (!previews || (previews.item === item && previews.slot === (slot ?? null))) return;
  const preview = previewOf(item, slot);
  previews.item = item;
  previews.slot = slot ?? null;
  previews.draw(preview && 'numbers' in preview ? preview.numbers : null);
}

function previewOff() {
  if (!previews || !previews.item) return;
  previews.item = null;
  previews.slot = null;
  previews.draw(null);
}

/** How a number moved: up is better for every stat and skill shown. */
export type Change = 'up' | 'down' | null;

export function change(now: number | null | undefined, then: number | null | undefined): Change {
  if (now == null || then == null || Math.abs(then - now) < 1e-9 * Math.max(1, Math.abs(now))) return null;
  return then > now ? 'up' : 'down';
}

/** What each stat and skill would become, beside what it is: for the stats panel's greens and reds. */
export interface PreviewDiff {
  stats: Map<string, { value: string; change: Change }>;
  skills: Map<string, { hit: string; hitChange: Change; perSecond: string; secondChange: Change }>;
}

/** The shown numbers that `preview` changes, keyed by stat label and skill id. */
export function diffNumbers(now: HeroNumbers, preview: HeroNumbers): PreviewDiff {
  const stats = new Map<string, { value: string; change: Change }>();
  for (const stat of preview.stats) {
    const was = now.stats.find((s) => s.label === stat.label);
    if (!was || was.value === stat.value) continue;
    stats.set(stat.label, { value: stat.value, change: change(was.num, stat.num) ?? (stat.value > was.value ? 'up' : 'down') });
  }
  const skills = new Map<string, { hit: string; hitChange: Change; perSecond: string; secondChange: Change }>();
  for (const skill of preview.skills) {
    const was = now.skills.find((s) => s.id === skill.id);
    if (!was) continue;
    const hitChange = change((was.min + was.max) / 2, (skill.min + skill.max) / 2);
    const secondChange = change(was.perSecond, skill.perSecond);
    if (!hitChange && !secondChange) continue;
    skills.set(skill.id, { hit: hitText(skill), hitChange, perSecond: skill.perSecond === null ? '' : rateText(skill.perSecond, true), secondChange });
  }
  return { stats, skills };
}

/**
 * Off (the user, 16 Oct): D2's item box shows the item alone, and players read the numbers themselves. The stats
 * panel's green and red preview stays. Set true to bring the line back.
 */
const WORN_DAMAGE_LINE = false;

/**
 * The item box's one line on what wearing a carried item would do to the hero's damage (HOR-222): the change in all
 * his skills' damage a second together, green up or red down, and nothing when it doesn't move it. D2's box shows the
 * item alone; each changed stat and skill shows its own green or red on the stats panel instead. An item the hero
 * can't wear previews nothing (its box already says why, in red).
 */
function compareLines(view: CharacterView, item: Item): HTMLElement[] {
  const preview = previewOf(item);
  if (!preview || !('numbers' in preview)) return [];
  const was = totalDamage(view.skills);
  const then = totalDamage(preview.numbers.skills);
  const moved = change(was, then);
  if (!moved || was <= 0) return [];
  const percent = Math.round(((then - was) / was) * 100);
  if (percent === 0) return [];
  return [div(moved === 'up' ? 'better' : 'worse', `If worn: ${percent > 0 ? '+' : ''}${percent}% damage a second`)];
}

/** Without D2's panel art: the stats and skills as plain rows, a preview's new value beside each it changes. */
function plainStats(node: HTMLElement, view: CharacterView, preview: HeroNumbers | null) {
  const diff = preview && diffNumbers({ stats: view.stats, skills: view.skills }, preview);
  const value = (text: string, then?: { value: string; change: Change }) => {
    const cell = div('', text);
    if (then) cell.append(div(`then ${then.change === 'up' ? 'better' : 'worse'}`, then.value));
    return cell;
  };
  const points = view.points;
  // D2's "+" by each attribute while points are unspent (HOR-389): a click spends one, Ctrl-click 5 (HOR-4931),
  // Shift-click or a finger's long press all of them (HOR-3052).
  const plus = (label: string) => {
    const attribute = ATTRIBUTES.find((a) => ATTRIBUTE_DEFS[a].name === label);
    if (!points || !attribute) return [];
    const button = document.createElement('button');
    button.className = 'stat-plus';
    button.textContent = '+';
    button.setAttribute('aria-label', `Add a point to ${label}`);
    button.title = pointHints().join('\n');
    statPlus(button, (count) => points.spend(attribute, count));
    return [button];
  };
  node.replaceChildren(
    ...(points ? [div('row points', `Stat points remaining: ${points.unspent}`)] : []),
    ...view.stats.map(({ label, value: v, hint }) => {
      const row = div('row');
      row.title = hint?.join('\n') ?? '';
      row.append(div('label', label), value(v, diff?.stats.get(label)), ...plus(label));
      return row;
    }),
    ...view.skills.map((skill) => {
      const row = div('row');
      const then = diff?.skills.get(skill.id);
      const rate = skill.perSecond === null ? '' : `, ${rateText(skill.perSecond)}/s`;
      row.append(div('label', skill.name), value(`${hitText(skill)}${rate}`, then && { value: `${then.hit}${then.perSecond ? `, ${then.perSecond}/s` : ''}`, change: then.secondChange ?? then.hitChange }));
      return row;
    }),
  );
}

function div(className: string, text?: string) {
  const node = document.createElement('div');
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
