// Charsi's wares as D2's NPC store panel, in D2's own interface (HOR-88), and her gamble on a second one (HOR-173).
// Her ranks (HOR-2608) and what was sold to her (HOR-261) are pages of her store, tabs on its strip as D2's vendors'
// pages are. Akara's potions (HOR-3298) are a third panel of the same kind, in her own window.
// Built by D2Hud only when tools/extract.ts has written the art it needs; without it hud.ts keeps the plain town card.
import { wholeNumber } from './numberText.ts';
import { TOUCH } from './config.ts';
import type { D2Hud, HoverLine } from './d2hud.ts';
import { isPortrait } from './portrait.ts';
import type { TownResurrect, WareView } from './hud.ts';
import { endlessLines, rankMaxed, rankText, REROLL_LINE } from './wareText.ts';
import { packRows, STORE_PAGE } from './itemGrid.ts';
import { pressedHere } from './tapGuard.ts';
import { rangesShown } from './statRanges.ts';
import { canEquip, describeItem, isActive, itemSize, type Item, type ItemLine, type ItemRarity } from './items.ts';
import { collectionTone } from './uniquesTab.ts';
import { anvilMark, temperMark, upgradeRefusal, type AnvilView } from './forgeView.ts';
import { itemAlpha, type ItemIcon } from './itemArt.ts';
import type { ClassName } from './classes/kit.ts';
import { FORGE_ACTS, HELLFORGE_ODDS, TEMPER_MOST, TEMPERS_A_LINE, UNDO_COST, UPGRADE_COSTS, type ForgeAct } from '../leaderboard/forge.ts';
import { faultLine } from './saveCheck.ts';
import { asset, type FontName, type TextColor, type UiArt } from './ui.ts';
import { asksCompare, holdForAll, offerCompare, onCompareBox, TAP_TO_COMPARE } from './character.ts';
import { tr, trItem } from './lang/index.ts';
import { storeMissing } from './menuFiles.ts';
import { BOUGHT_LABEL } from './akaraWares.ts';
import { estimateAutoTemper, type AutoTemperConfig, type AutoTemperProgress, type LastAutoTemper } from './autoTemper.ts';

type Rect = [x: number, y: number, width: number, height: number];

// On the 320×432 store panel (buysell.dc6): the 10×10 grid of 29px cells, the text box under it, and the four
// button sockets beside that box, 32×32 holes in gold frames that a button's DC6 frame fills exactly. The tab strip
// runs along the top.
const STORE_GRID = { x: 16, y: 63, ...STORE_PAGE, cell: 29 };
const STORE_INFO: Rect = [16, 358, 186, 18];
const STORE_TAB: Rect = [0, 4, 320, 22];
// Her store's pages (HOR-261, HOR-2608), a share of the strip each: the label in the dark strip, and the stone under it
// down to the grid taken in, so a finger has a target its size.
const STRIP_WIDTH = 320;
const PAGE_HEIGHT = 60;
const LABEL_Y = 4;
const LABEL_HEIGHT = 22;
const SOCKETS = [116, 168, 220, 272];
const SOCKET_Y = 385;
// The bare stone left of the buttons: the gold, when no inventory panel beside the store shows it (the main menu's), or
// after a run, the way into the next (HOR-198) on D2's medium button cut to the stone, or mid-run while the mercenary
// is dead, Resurrect (HOR-1687) on the same button; on the gamble's panel, its Reroll (HOR-2351).
const STORE_GOLD: Rect = [16, 386, 96, 28];
const STORE_AGAIN: Rect = [16, 385, 96, 32];
/** Akara's Refill Belt and Auto-Refill stones (QoL suite #7), stacked in her Potions footer's left stone. */
const REFILL_BELT: Rect = [16, 378, 96, 20];
const AUTO_REFILL: Rect = [16, 398, 96, 20];
// buysellbtn.dc6 in normal/pressed pairs: blank, buy, sell, repair, identify, cancel (10, the last the store needs:
// menuFiles.ts STORE_BUTTONS)...
const BUY = 2;
const SELL = 4;
const REPAIR = 6;
const INFO_MS = 3000;
// Charsi's Forge (HOR-6256): D2's anvil (menu\upgrade.dc6, 119×184) over the camp, beside the inventory alone, as
// D2's Imbue opens it (the owner, 4 Nov). Its anvil holds the item; its two squares are D2's check, which tempers, and
// cancel (leave); Temper's chance and the essences the hero has over it, as D2 writes what its anvil takes above it.
// Under it since HOR-7784 (the owner, 12 Nov), one of D2's stone buttons for each service, the item staying on the
// anvil for all of them: Temper, Undo, Clean on a row, the Hellforge and Upgrade under them.
const FORGE_PANEL: Rect = [100, 106, 119, 184];
const FORGE_SLOT: Rect = [16, 15, 91, 117];
const FORGE_CHECK: Rect = [17, 139, 32, 32];
const FORGE_CANCEL: Rect = [73, 139, 32, 32];
const FORGE_TEXT: Rect = [0, 10, 320, 66];
const FORGE_INFO: Rect = [10, 68, 300, 36];
/**
 * The Forge's word under the rows over the anvil, never on them (HOR-9224: the item's lines, a fourth row, ran past
 * FORGE_INFO's top, and a word on two rows covered the essences): the gap between those rows, the gap under them, and
 * the one between the word and its grey line. How far down it may go: above the anvil where it can, as it always was,
 * else above the anvil's slot, else above its item at least (forgeWordPlace).
 */
const FORGE_TEXT_GAP = 1;
const FORGE_WORD_GAP = 2;
const FORGE_UNDER_GAP = 4;
/** Where the anvil's slot starts: the top of its item at most, as a 4-cell-tall one fills it (forgeItemTop). */
const FORGE_ITEM_TOP = FORGE_PANEL[1] + FORGE_SLOT[1];
const FORGE_BUTTONS: Record<ForgeAct, Rect> = {
  temper: [8, 298, 96, 32],
  undo: [112, 298, 96, 32],
  clean: [216, 298, 96, 32],
  hellforge: [60, 336, 96, 32],
  upgrade: [164, 336, 96, 32],
};
/** QoL suite #12: Auto-Temper's toggle and Repeat Last stones beside the service buttons, and its opened panel. */
const FORGE_AUTO_TOGGLE: Rect = [8, 372, 148, 28];
const FORGE_REPEAT_LAST: Rect = [164, 372, 148, 28];
/** The opened Auto-Temper panel sits under the Forge's text and above the panel's bottom edge. */
const AUTO_PANEL: Rect = [4, 84, 312, 348];
const AUTO_DONE_REASON: Record<NonNullable<AutoTemperProgress['doneReason']>, string> = {
  reached: 'Target hit!',
  budget: 'Budget reached',
  essences: 'Out of essences',
  cap: 'Temper cap reached',
  unreachable: 'Target not on this item',
  error: 'Forge refused',
};
const FORGE_ARM_MS = 4000;
/**
 * Undo pressed once (HOR-8132, the owner, 17 Nov: a second click, like D2's confirm prompts): its stone reads this, and
 * the word over the anvil says it, till a second press within FORGE_ARM_MS undoes or anything else disarms it.
 */
const UNDO_CONFIRM = 'Confirm';
const UNDO_AGAIN = 'Press again to undo the last temper';
/**
 * Under a temper's word as it lands, in grey (HOR-9033): Undo lights only then, one stone of five, and players who never
 * saw it cleaned an item after a temper they didn't want and started over, paying essence each time.
 */
const UNDO_NOTE = `Undo takes it back for ${UNDO_COST} essences`;
/** The services that ask a second press: Clean and the Hellforge, which can take every temper, and Undo (HOR-8132). */
const FORGE_ASKS: ReadonlySet<ForgeAct> = new Set<ForgeAct>(['undo', 'clean', 'hellforge']);
/**
 * How long a service's button ignores a press after its try's answer, and after the Hellforge asks its second press
 * (HOR-8683): Windows' double-click time. A click made while the answer was being applied and drawn reaches
 * the page just after it, and a double click's second half comes within it: each tempered again (five players, 26 Nov
 * to 2 Dec, hundreds of essences and a Dream), and a double click on Clean or the Hellforge asked and confirmed at once.
 * By the page's clock, never the click's timeStamp (keyRoute.ts: Windows stamps input on a clock seconds behind).
 */
const FORGE_QUIET_MS = 500;
/**
 * The services FORGE_QUIET_MS never holds (HOR-9098, players, 4 Dec, liked it on the temper and not on Undo and Clean). Each asks a second press, and a press of either is one the player meant: after
 * its answer it's shut (no temper to take back, none left to remove), and Temper's answer lights Undo at once.
 */
const FORGE_UNHELD: ReadonlySet<ForgeAct> = new Set<ForgeAct>(['undo', 'clean']);
const TAP_TO_REMOVE = 'Tap again to take it off the anvil';
const ESSENCE_NAME = 'Burning Essence of Terror';
// Each service's name, and what the empty anvil asks.
const FORGE_LABEL: Record<ForgeAct, string> = { temper: 'Temper', undo: 'Undo', clean: 'Clean', hellforge: 'Hellforge', upgrade: 'Upgrade' };
const FORGE_EMPTY = 'Put an item on the anvil to temper it';
const ESSENCES_LINE = 'Burning Essences of Terror';
// The Hellforge's odds as its button's hover says them, from its rules (leaderboard/forge.ts HELLFORGE_ODDS): a failed
// one tried again at the cap (HOR-9015), a doubled one once Cleaned (HOR-9247; "Once doubled, never again" until then,
// "Once per item" before HOR-9015).
// Its tempers doubled, not its stats (HOR-8204: a player read +3 to All Skills going to +5 as a short +6).
const HELLFORGE_LINES = [`${Math.round(HELLFORGE_ODDS.brick * 100)}%: lose every temper`, `${Math.round(HELLFORGE_ODDS.god * 100)}%: double every temper, not the stat`];
const HELLFORGE_AGAIN = 'Once doubled, Clean it to go again';
/** Over the tempered lines as a god tier would leave them (AnvilView's `hellforge.doubled`). */
const HELLFORGE_DOUBLED = 'Doubled, it would read:';
// Why a service is shut on the item on the anvil.
/** Why `act` is shut on the item in `view`: an Upgrade refused by its rarity says so, Temper and the Hellforge its cap. */
const shutText = (view: AnvilView, act: ForgeAct) => {
  if (act === 'upgrade') return upgradeRefusal(view.item) ?? FORGE_SHUT.upgrade;
  if (act === 'temper' && view.temper.magic) return TEMPER_MAGIC;
  if (act === 'temper' && view.temper.full) return (view.hellforge.used ? TEMPER_STOPS : TEMPER_FULL).replace('#', String(view.cap));
  if (act === 'hellforge' && view.hellforge.used) return HELLFORGE_USED;
  if (act === 'hellforge' && view.cap > 0) return HELLFORGE_NEEDS.replace('#', String(view.cap));
  return FORGE_SHUT[act];
};
/** Temper on an item at its own cap (HOR-7782, leaderboard/forge.ts temperCap). */
const TEMPER_FULL = 'Temper stops at #: use the Hellforge';
const TEMPER_STOPS = 'Temper stops at #';
/** The Hellforge on an item under its cap (HOR-7782): it opens there. */
const HELLFORGE_NEEDS = 'The Hellforge needs # tempers';
/** Temper on a magic item (HOR-6743): never. */
const TEMPER_MAGIC = "Magic items can't be tempered";
/**
 * The Hellforge on an item that holds its doubling (HOR-6667, HOR-9015), till a Clean (HOR-9247). One it failed on,
 * back under its cap, reads HELLFORGE_NEEDS as any other (HOR-9247: nothing tells the failure).
 */
const HELLFORGE_USED = 'This item has used its Hellforge';
const FORGE_SHUT: Record<ForgeAct, string> = {
  temper: 'Nothing on this item can be tempered',
  undo: 'Undo only takes back a temper that just landed',
  clean: 'This item has no tempers',
  hellforge: 'Nothing on this item can be tempered',
  upgrade: 'No stronger base for this item',
};
/**
 * The cap explained over the anvil (HOR-7784, the owner, 12 Nov), in grey under the chance and the tempers: the rule,
 * then the item's lines where they give it less than 10.
 */
const CAP_RULE = 'Each line gives 2 tempers, up to 10';
const CAP_LINES = '(this item: # lines)';
const CAP_LINES_ONE = '(this item: 1 line)';
/** Temper's hover on an item at its cap (HOR-7784), its Hellforge still to use. */
const TEMPER_HELD = 'This item holds its # tempers: Hellforge or Undo';
/** Temper's cap as its hover says it (HOR-7782): an item's own, or the rule with none on the anvil. */
const TEMPER_CAP = 'Up to # tempers on this item';
const TEMPER_CAP_RULE = '2 tempers a line, up to 10 an item';

/** QoL suite #11/#12: exact cost quotes for a rank ware's bulk purchases (+5, +10, and how many the gold buys). */
export interface BulkRankQuote {
  five: { count: number; cost: number };
  ten: { count: number; cost: number };
  max: { count: number; cost: number };
}
export type RankWareView = WareView & { bulk?: BulkRankQuote };

export interface StoreActions {
  /** A ware bought; on the gamble's page `all` (a Shift- or Ctrl-click, a finger's hold) gambles it till the bag is full (HOR-8452). */
  buy: (index: number, all?: boolean, count?: number) => void;
  /** Opened from a run's death or victory screen (HOR-198): another run with the hero, and what it is. */
  again?: { start: () => void; text: string };
  /** Her store's second page (HOR-261): what was sold to her, to buy back. Between runs only. */
  sold?: { wares: WareView[]; buy: (index: number) => void };
  /** Resurrect (HOR-1687), mid-run while the mercenary is dead: on the stone left of the buttons. */
  resurrect?: TownResurrect;
  /** The gamble's Reroll (HOR-2351): other bases, free, on the stone left of the buttons. */
  reroll?: () => void;
  /** Her wares' page's info box while nothing else is said, in gold: the free Imbue a Malus pays for (HOR-2411). */
  note?: string;
  /** Charsi's Forge (HOR-6256): a page of her store, in her windows alone. */
  forge?: ForgeActions;
  /** Akara's belt refill (QoL suite #7): her remembered mix and the Auto-Refill toggle on her Potions page. */
  refill?: { on: boolean; run: () => void; toggle: () => void; reason?: string };
}

/** QoL suite #12: the step the runner is taking now, and the line a finished run landed. */
export type AutoTemperStep = 'temper' | 'undo' | 'clean';
export interface AutoTemperResult {
  before: string;
  after: string;
}

/** QoL suite #12: Auto-Temper's UI state and controls, shared by Game.ts's runner. */
export interface AutoTemperUi {
  open: boolean;
  running: boolean;
  cfg: AutoTemperConfig;
  progress: AutoTemperProgress;
  last: LastAutoTemper | null;
  lastLabel: string | null;
  canRepeat: boolean;
  repeatReason: string | null;
  essences: number;
  step: AutoTemperStep | null;
  result: AutoTemperResult | null;
}

export interface AutoTemperControls {
  state(): AutoTemperUi;
  toggle(): void;
  toggleTarget(key: string): void;
  setBudget(n: number): void;
  bumpBudget(delta: number): void;
  maxBudget(): void;
  toggleAutoUndo(): void;
  toggleAutoClean(): void;
  toggleStopAtCap(): void;
  start(): void;
  repeat(): void;
}

/** Charsi's Forge's page (HOR-6256, Game.ts forgeActions): the item on her anvil and her services. */
export interface ForgeActions {
  /** The anvil's item as the page shows it (forgeView.ts) and its picture, or null with none on it. */
  view(): { anvil: AnvilView; icon: ItemIcon | null; cls?: ClassName; level: number } | null;
  /** The page is up, or not: while it is, the item in hand put down on the panel goes on the anvil, never sold. */
  showing(on: boolean): void;
  /** The item off the anvil (it never left its place). */
  clear(): void;
  /** The Burning Essences of Terror the hero has to pay with. */
  essences(): number;
  /**
   * A try at the Forge: what to say, in its colour, once the service answers; `tell` says over the anvil why it still
   * waits meanwhile (online, the server out of reach, full or shut: HOR-8683).
   */
  act(act: ForgeAct, tell?: (said: { text: string; color: TextColor }) => void): Promise<{ text: string; color: TextColor; line?: string }>;
  /** QoL suite #12: Auto-Temper's panel and animated runner controls. */
  auto?: AutoTemperControls;
}

/** What a store panel trades in: Charsi's wares, her gamble's unidentified bases (HOR-173), or Akara's potions (HOR-3298). */
export type StoreKind = 'store' | 'gamble' | 'akara';
/**
 * A page of the panel: its wares; on her store, her ranks apart from her gear (HOR-2608: 25 ranks left her 10×10 page
 * room for 2 of her 6 items); Akara's caster weapons apart from her potions (`caster`, HOR-3298); or (her store's,
 * HOR-261) what was sold to her.
 */
export type StorePage = StoreKind | 'ranks' | 'caster' | 'sold' | 'forge';

/**
 * The gamble's bulk press (HOR-8452), on its Gamble button's box and each offer's: the game's Shift-click for "all", as a
 * stat's "+" spends every point (character.ts pointHints), with Ctrl-click the same, and a finger's hold.
 */
export const GAMBLE_ALL = { mouse: 'Shift-click: gamble until your inventory is full', touch: 'Hold: gamble until your inventory is full' };

// Each page's words: its tab, its buy button and the prompts for a mouse and a finger, and with nothing on it.
const STORE_TEXT: Record<StorePage, { tab: string; buy: string; click: string; tap: string; tapAgain: string; tapThen: string; empty?: string }> = {
  ranks: {
    tab: 'Ranks',
    buy: 'Buy',
    click: 'Click a rank to buy it',
    tap: 'Tap a rank to see it',
    tapAgain: 'Tap again to buy',
    tapThen: 'Tap a rank, then tap it again',
  },
  store: {
    tab: 'Charsi',
    buy: 'Buy',
    click: 'Click a ware to buy it',
    tap: 'Tap a ware to see it',
    tapAgain: 'Tap again to buy',
    tapThen: 'Tap a ware, then tap it again',
  },
  gamble: {
    tab: 'Gamble',
    buy: 'Gamble',
    click: 'Click an item to gamble',
    tap: 'Tap an item to see it',
    tapAgain: 'Tap again to gamble',
    tapThen: 'Tap an item, then tap it again',
  },
  akara: {
    tab: 'Potions',
    buy: 'Buy',
    click: 'Click a potion to buy it',
    tap: 'Tap a potion to see it',
    tapAgain: 'Tap again to buy',
    tapThen: 'Tap a potion, then tap it again',
  },
  caster: {
    tab: 'Weapons',
    buy: 'Buy',
    click: 'Click a ware to buy it',
    tap: 'Tap a ware to see it',
    tapAgain: 'Tap again to buy',
    tapThen: 'Tap a ware, then tap it again',
    empty: 'Nothing more until your next run',
  },
  forge: {
    tab: 'Forge',
    buy: 'Temper',
    click: 'Put an item on the anvil to temper it',
    tap: 'Put an item on the anvil to temper it',
    tapAgain: 'Tap again',
    tapThen: 'Put an item on the anvil to temper it',
    empty: 'Put an item on the anvil to temper it',
  },
  sold: {
    tab: 'Buy Back',
    buy: 'Buy Back',
    click: 'Click an item to buy it back',
    tap: 'Tap an item to see it',
    tapAgain: 'Tap again to buy it back',
    tapThen: 'Tap an item, then tap it again',
    empty: 'Nothing sold to buy back',
  },
};
// The Buy Back tab's hover box: how long she keeps what she's sold (meta.ts sellTo).
const SOLD_LINES: HoverLine[] = [
  { text: 'Buy Back', color: 'white' },
  { text: 'What a hero sells stays here', color: 'grey' },
  { text: "until that hero's next run", color: 'grey' },
];

/**
 * A panel's pages, in its strip's order: her ranks on a page of their own when she sells any (HOR-2608: between runs
 * and at Baal's or a tier's wares, never at an act's smith), then its wares, then Akara's caster weapons after her
 * potions (HOR-3298), then what was sold to her (HOR-261).
 */
export function storePages(kind: StoreKind, wares: WareView[], sold: boolean, forge = false): StorePage[] {
  const ranks = kind === 'store' && wares.some((ware) => !ware.item);
  // Charsi's Forge (HOR-6256): her window her anvil alone, opened from her menu in the camp.
  if (forge && kind === 'store') return ['forge'];
  return [...(ranks ? ['ranks' as const] : []), kind, ...(kind === 'akara' ? ['caster' as const] : []), ...(sold ? ['sold' as const] : [])];
}

/**
 * The wares `page` shows of `wares` (her ranks, gear and imbue as Game.ts lists them), each with its place in `wares`,
 * which a purchase names: on Ranks her ranks, on hers her gear and imbue, where `pages` part them.
 */
export function pageWares(wares: WareView[], page: StorePage, pages: StorePage[]) {
  const listed = wares.map((ware, i) => ({ ware, i }));
  // Akara's (HOR-3298): her potions on hers, her caster weapons on theirs.
  if (pages.includes('caster')) return listed.filter(({ ware }) => (page === 'caster' ? !!ware.item : !ware.item));
  if (!pages.includes('ranks')) return listed;
  return listed.filter(({ ware }) => (page === 'ranks' ? !ware.item : !!ware.item));
}

/** Whether the extracted art has what the store needs (menuFiles.ts storeMissing); else the CSS town card. */
export function hasStoreArt(ui: UiArt) {
  return storeMissing(ui) === null;
}

// An item's name in its rarity's colour, as D2 writes it.
const ITEM_COLORS: Record<ItemRarity, TextColor> = { normal: 'white', magic: 'blue', rare: 'yellow', set: 'green', runeword: 'gold', unique: 'gold', crafted: 'orange' };

/**
 * Charsi's store panel: her permanent upgrades as D2 items on a page of the store grid, with D2 hover boxes (rank,
 * effect, cost), and her gear for the class (HOR-123) and her Imbue on her own page (HOR-2608), each with its D2 item
 * box and price. A mouse hovers to see a ware and
 * clicks to buy; a finger taps to see it and taps again to buy, as with gear. Her gamble (HOR-173) is the same panel
 * with her offer's bases on it.
 */
export class D2Store {
  private hud: D2Hud;
  private ui: UiArt;
  private kind: StoreKind;
  /** Which page shows: her wares, or (her store's) what was sold to her; back to her wares as the window closes. */
  private page: StorePage;
  /** The last render's arguments, to draw the other page when its tab is picked. */
  private shown: Parameters<D2Store['render']> | null = null;
  /** The ware under the mouse, or the one a tap showed: its box comes back after a purchase redraws the grid. */
  private hovered = -1;
  private armed = -1;
  private info = '';
  private infoColor: TextColor = 'red';
  /** The Forge's grey line under its word (HOR-9033, UNDO_NOTE): said with it, gone with it. */
  private infoUnder = '';
  /** Where the Forge's rows over the anvil end as last drawn (HOR-9224): its word goes under them. */
  private forgeTextBottom = 0;
  /** And where the anvil's item starts, centred in its slot (the slot's top with none on it). */
  private forgeItemTop = FORGE_ITEM_TOP;
  private infoTimer = 0;
  /** What the info box says with nothing else to say: the page is empty. */
  private empty = '';
  /** And otherwise, in gold, her note (StoreActions.note): the free Imbue a Malus pays for (HOR-2411). */
  private note = '';
  /** The gamble the info box last named, so a redraw doesn't name it again. */
  private revealed = '';
  private infoBox = div('box store-info');
  /** Whose store it is, on its tab: Charsi's, or the act's smith's by its portal (HOR-489). */
  vendor = 'Charsi';
  /** The Forge's actions while its page was last drawn (HOR-6256), told when the window closes. */
  private forgeShows: ForgeActions | null = null;
  /** A try waits on the service: the buttons are greyed and do nothing till it answers (HOR-8683). */
  private forging = false;
  /** The page's time (performance.now) before which a press of forgeQuietAct does nothing: FORGE_QUIET_MS after its try or first press. */
  private forgeQuietUntil = 0;
  /** The service FORGE_QUIET_MS holds (HOR-9098): the one just tried or asked, the others free. */
  private forgeQuietAct: ForgeAct | null = null;
  /** The anvil drawn again, its buttons lit, as FORGE_QUIET_MS's guard ends (HOR-9061). */
  private forgeQuietTimer = 0;
  /** The anvil's check and service buttons as last drawn, greyed as a try goes out (HOR-8683), each's service its data-act. */
  private forgeControls: HTMLElement[] = [];
  /** Each control's press as last drawn (its `data-act`'s), for the press a redraw took from under it (forgePointer). */
  private forgePresses: Partial<Record<ForgeAct, () => void>> = {};
  /** The control a press went down on, and its service: a redraw before it comes up lost its click (HOR-9560). */
  private forgeDown: { act: ForgeAct; node: Element } | null = null;
  /** The panel forgePointer listens on, once. */
  private forgePanel: HTMLElement | null = null;
  /** The line the last temper raised (its key), drawn white till the next try. */
  private raised: string | null = null;
  /** Undo, Clean or the Hellforge pressed once, and when: a second press within FORGE_ARM_MS tries it. */
  private forgeArmed: { act: ForgeAct; at: number } | null = null;
  /** Undo's stone back to its name once its second press is no longer waited for (HOR-8132). */
  private forgeArmTimer = 0;
  /** The id of the item the anvil showed last, whose tries the word over it tells. */
  private forgeItem: string | null = null;
  private dismiss = (e: PointerEvent) => {
    // A tap on its "Tap to compare" (HOR-1605) keeps it up.
    if (!(e.target instanceof Element && e.target.closest('.ware-item')) && !onCompareBox(e.target)) this.disarm();
  };

  constructor(hud: D2Hud, ui: UiArt, kind: StoreKind = 'store') {
    this.hud = hud;
    this.ui = ui;
    this.kind = kind;
    this.page = kind;
    place(this.infoBox, STORE_INFO);
  }

  private get text() {
    return STORE_TEXT[this.page];
  }

  /**
   * A page's name on its tab: her store's alone on the strip is her own (HOR-489); among her pages it's Buy, as the
   * window's own tab above already names her (the owner, HOR-2608).
   */
  private tabName(page: StorePage, strip = false) {
    if (page === 'store') return strip ? 'Buy' : this.vendor;
    // Akara's potions alone on her strip are hers (HOR-3298), as Charsi's wares are.
    if (page === 'akara' && !strip) return this.vendor;
    return STORE_TEXT[page].tab;
  }

  /**
   * Draws the store; `gold` puts the player's gold on it, for when no inventory panel beside it shows it (HOR-129), and
   * `revealed` is what the last gamble turned out to be, named in its colour under the grid once.
   */
  render(panel: HTMLElement, wares: WareView[], actions: StoreActions, gold: number | null = null, revealed: Item | null = null) {
    // Its lines the same as its last draw's keep their canvases (HOR-7961, d2hud.ts recycleTexts).
    this.hud.recycleTexts(panel, () => this.draw(panel, wares, actions, gold, revealed));
  }

  private draw(panel: HTMLElement, wares: WareView[], actions: StoreActions, gold: number | null, revealed: Item | null) {
    // Freshly open, the window shows her ranks first (storePages), or her wares while a Malus pays for her Imbue
    // (HOR-2411), whose note is on that page.
    const pages = storePages(this.kind, wares, !!actions.sold, !!actions.forge);
    if (!this.shown || !pages.includes(this.page)) this.page = actions.note && pages.includes(this.kind) ? this.kind : pages[0];
    this.shown = [panel, wares, actions, gold, revealed];
    const sold = this.page === 'sold' ? actions.sold : undefined;
    // The page's wares, each with its place in `wares` (or the sold list), which a purchase names.
    const listed = sold ? sold.wares.map((ware, i) => ({ ware, i })) : pageWares(wares, this.page, pages);
    const page = listed.map(({ ware }) => ware);
    const buy: StoreActions['buy'] = sold ? sold.buy : actions.buy;
    const tabs = pages.length > 1 ? this.pageTabs(panel, pages) : [this.tab()];
    actions.forge?.showing(this.page === 'forge');
    this.forgeShows = actions.forge ?? null;
    if (this.page === 'forge' && actions.forge) return this.renderForge(panel, actions.forge);
    place(this.infoBox, STORE_INFO);
    this.infoBox.classList.remove('forge-info');
    this.infoBox.style.gap = '';

    const grid = div('store-grid');
    grid.style.left = `${STORE_GRID.x}px`;
    grid.style.top = `${STORE_GRID.y}px`;
    const spots = storeSpots(page);
    // What doesn't fit the grid isn't shown (it never should: Game.ts lists only the stock that fits beside her imbue,
    // fitStock, her ranks have a page of their own, and meta.ts keeps no more sold items than her page holds).
    const tiles = page.map((ware, k) => (spots[k] ? this.ware(ware, k, [spots[k].x, spots[k].y], (all, count) => buy(listed[k].i, all, count)) : null));
    grid.append(...tiles.filter((tile) => tile !== null));

    const buttons = [
      this.button(SOCKETS[0], BUY, () => [
        { text: this.text.buy, color: 'white' },
        { text: TOUCH ? this.text.tapThen : this.text.click, color: 'grey' },
        ...(this.page === 'gamble' ? [{ text: TOUCH ? GAMBLE_ALL.touch : GAMBLE_ALL.mouse, color: 'grey' as const }] : []),
      ]),
      this.button(SOCKETS[1], SELL, () => [
        { text: 'Sell', color: 'white' },
        { text: TOUCH ? 'Put an item down on this panel' : 'Shift-click an item, or put it down here', color: 'grey' },
      ]),
      this.button(SOCKETS[2], REPAIR, () => [
        { text: 'Repair', color: 'white' },
        { text: 'Nothing of yours needs repair', color: 'grey' },
      ]),
      // The last socket's cancel is D2's close, as on every panel: one click or tap leaves, as Esc does.
      this.hud.closeButton([SOCKETS[3], SOCKET_Y, 32, 32], 'Leave'),
    ];
    const next = actions.again;
    const reroll = this.kind === 'gamble' ? actions.reroll : undefined;
    // Akara's Potions footer (QoL suite #7): Refill Belt and the Auto-Refill toggle in the stone left of her sockets.
    const refill = this.kind === 'akara' && this.page === 'akara' ? actions.refill : undefined;
    // The gamble's stone is its Reroll (HOR-2351), New Run there or not: Enter and her store's stone still start it.
    const corner = refill
      ? [
          (() => {
            const button = this.hud.textButton(
              REFILL_BELT,
              'Refill Belt',
              () => [
                { text: 'Refill Belt', color: refill.reason ? 'grey' : 'white' },
                { text: refill.reason ?? 'Buy the missing potions of your mix', color: refill.reason ? 'red' : 'grey' },
              ],
              () => {
                if (!refill.reason) refill.run();
              },
            );
            button.classList.toggle('greyed', !!refill.reason);
            button.classList.add('refill-belt');
            return button;
          })(),
          (() => {
            const button = this.hud.textButton(AUTO_REFILL, refill.on ? 'Auto-Refill: ON' : 'Auto-Refill: OFF', () => [
              { text: refill.on ? 'Auto-Refill: ON' : 'Auto-Refill: OFF', color: 'white' },
              { text: 'Refill your belt mix after each run', color: 'grey' },
            ], refill.toggle);
            button.classList.add('auto-refill');
            return button;
          })(),
        ]
      : gold !== null
        ? [this.gold(gold)]
        : reroll
          ? [this.hud.textButton(STORE_AGAIN, 'Reroll', () => [
              { text: 'Reroll', color: 'white' },
              { text: REROLL_LINE, color: 'grey' },
            ], reroll)]
          : next
          ? [
              // "Play Again", as the death screen says it, runs past the stone in Exocet.
              this.hud.textButton(STORE_AGAIN, 'New Run', () => [
                { text: TOUCH ? 'New Run' : 'New Run (Enter)', color: 'white' },
                { text: next.text, color: 'grey' },
              ], next.start),
            ]
          : actions.resurrect
            ? [this.resurrect(actions.resurrect)]
            : [];
    panel.replaceChildren(...tabs, grid, this.infoBox, ...buttons, ...corner);
    this.empty = page.length === 0 ? (this.text.empty ?? '') : '';
    this.note = (this.page === this.kind && actions.note) || '';
    this.printInfo();
    // The gamble's item lands in the inventory beside, which portrait's tab hides: its name says what it turned out to be.
    if (revealed && revealed.id !== this.revealed) {
      this.revealed = revealed.id;
      this.say(trItem(revealed.name, revealed.rarity, revealed.base), ITEM_COLORS[revealed.rarity]);
    }

    // A purchase redraws the grid under a still pointer: put the ware's box back up.
    const again = this.armed >= 0 ? this.armed : this.hovered;
    const tile = again >= 0 ? tiles[again] : null;
    if (tile) this.showWare(tile, page[again], this.armed === again);
  }

  /** The strip's one label: the panel's name. */
  private tab() {
    const tab = div('box store-tab');
    place(tab, STORE_TAB);
    tab.append(this.hud.canvas(this.tabName(this.page), 'font16', 'white'));
    return tab;
  }

  /**
   * Her store's tabs on its strip (HOR-261, HOR-2608), as a D2 vendor's pages: her ranks, her wares and what was sold to
   * her, a share of the strip each, the open one's label in white and the others' in grey. A click or tap turns the page.
   */
  private pageTabs(panel: HTMLElement, pages: StorePage[]) {
    const width = STRIP_WIDTH / pages.length;
    return pages.map((page, i) => {
      const button = document.createElement('button');
      button.className = page === this.page ? 'store-page open' : 'store-page';
      button.dataset.page = page;
      place(button, [i * width, 0, width, PAGE_HEIGHT]);
      const label = div('box');
      place(label, [0, LABEL_Y, width, LABEL_HEIGHT]);
      label.append(this.hud.canvas(this.tabName(page, true), 'font16', page === this.page ? 'white' : 'grey', { maxWidth: width - 8 }));
      button.append(label);
      button.setAttribute('aria-label', this.tabName(page, true));
      if (page === 'sold') {
        button.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'touch') this.hud.showHover(button, SOLD_LINES);
        });
        button.addEventListener('pointerleave', (e) => {
          if (e.pointerType !== 'touch') this.hud.hideHover();
        });
      }
      button.onclick = () => {
        if (page === this.page || this.shown?.[0] !== panel) return;
        this.hud.hideHover();
        this.reset();
        this.page = page;
        this.render(...this.shown);
      };
      return button;
    });
  }

  /**
   * Resurrect (HOR-1687) on the stone, as a captain's line in D2: his name and price in its box, greyed when the bank
   * can't pay, which a press says as D2's store does. Paid, he's up and the info box says so.
   */
  private resurrect(raise: TownResurrect) {
    const button = this.hud.textButton(
      STORE_AGAIN,
      'Resurrect',
      () => [
        { text: 'Resurrect', color: 'white' },
        { text: raise.name, color: 'gold' },
        { text: `Cost: ${wholeNumber(raise.price)}`, color: raise.canPay ? 'white' : 'red' },
      ],
      () => {
        if (!raise.canPay) return this.say('You do not have enough gold');
        raise.run();
        this.say(`${raise.name} fights for you again`, 'gold');
      },
    );
    button.classList.toggle('greyed', !raise.canPay);
    return button;
  }

  /** D2's gold pile and the gold beside it, in font16 white as the inventory panel prints it. */
  private gold(gold: number) {
    const box = div('box store-gold');
    place(box, STORE_GOLD);
    const file = this.ui.manifest.itemIcons.gold;
    if (file) {
      const img = document.createElement('img');
      img.src = asset(file);
      img.width = 28;
      img.height = 28;
      img.alt = 'Gold';
      img.draggable = false;
      box.append(img);
    }
    const text = wholeNumber(gold);
    const font = this.ui.fonts.font16 && this.ui.fonts.font16.width(text) > STORE_GOLD[2] - 32 ? 'font8' : 'font16';
    box.append(this.hud.canvas(text, font, 'white'));
    return box;
  }

  /** A line in the box under the grid for a few seconds ("You do not have enough gold"), in red unless given a colour. */
  private say(text: string, color: TextColor = 'red') {
    this.info = text;
    this.infoColor = color;
    this.printInfo();
    clearTimeout(this.infoTimer);
    this.infoTimer = window.setTimeout(() => {
      this.info = '';
      this.printInfo();
    }, INFO_MS);
  }

  private printInfo() {
    const text = this.info || this.empty || this.note || (TOUCH ? this.text.tap : this.text.click);
    // font16 when it fits the box, else the smaller font ("You do not have enough gold" runs past it in font16), on two
    // lines when even that runs past it (Akara's potions bought, HOR-3298).
    const font = this.ui.fonts.font16 && this.ui.fonts.font16.width(text) > STORE_INFO[2] ? 'font8' : 'font16';
    const wraps = font === 'font8' && (this.ui.fonts.font8?.width(text) ?? 0) > STORE_INFO[2];
    const color = this.info ? this.infoColor : !this.empty && this.note ? 'gold' : 'grey';
    this.infoBox.replaceChildren(this.hud.canvas(text, font, color, wraps ? { maxWidth: STORE_INFO[2] } : {}));
  }

  /** A ware's tile at `[col, row]`, the page's `index`th; `buy` buys it. */
  private ware(ware: WareView, index: number, [col, row]: [number, number], buy: (all: boolean, count?: number) => void) {
    const [w, h] = cells(ware);
    // A gamble's offer (HOR-8452): a Shift- or Ctrl-click, or a finger's hold, gambles it till the bag is full.
    const gambles = this.page === 'gamble' && !!ware.item;
    const rankWare = !ware.item && !ware.potion && this.page !== 'sold';
    const tile = div(`item ${ware.item?.rarity ?? 'magic'} ware-item`);
    const maxed = rankMaxed(ware);
    tile.classList.toggle('maxed', maxed);
    // An upgrade out of reach, or gear the class can't use, in red as D2's store shows it: another class's, or above
    // level 1, where her next run starts (HOR-451).
    tile.classList.toggle('unusable', ware.item ? !!ware.cls && (!canEquip(ware.item, ware.cls) || !isActive(ware.item, 1, ware.cls)) : !maxed && !ware.canBuy);
    tile.style.left = `${col * STORE_GRID.cell}px`;
    tile.style.top = `${row * STORE_GRID.cell}px`;
    tile.style.width = `${w * STORE_GRID.cell}px`;
    tile.style.height = `${h * STORE_GRID.cell}px`;
    if (ware.icon) {
      const img = document.createElement('img');
      img.src = ware.icon.url;
      img.width = ware.icon.width;
      img.height = ware.icon.height;
      img.alt = ware.name;
      img.draggable = false;
      // An Akara potion whose own picture an older extraction lacks: the potion's, tinted (HOR-3298).
      if (ware.potion?.filter) img.style.filter = ware.potion.filter;
      // An ethereal item sold back is see-through, as in the grids and on the anvil (HOR-9075, itemAlpha).
      if (ware.item) img.style.opacity = `${itemAlpha(ware.item)}`;
      tile.classList.add('art');
      tile.append(img);
    } else {
      tile.append(this.hud.canvas(ware.name, 'font6', 'white', { maxWidth: w * STORE_GRID.cell - 2 }));
    }
    if (ware.potion) {
      // How many are bought for the next run's belt (HOR-3298), as D2 counts a stack in its corner.
      if (ware.potion.bought) {
        const count = div('ware-rank');
        count.append(this.hud.canvas(String(ware.potion.bought), isPortrait() ? 'font8' : 'font6', 'white', { shadow: true }));
        tile.append(count);
      }
    } else if (!ware.item) {
      const rank = div('ware-rank');
      // font8 under a portrait phone's 1.1-1.2× panel is about font16's size at 1×; font6 isn't. Gold once there's no
      // rank left to buy. Past the maximum (HOR-380) the ranks past it, "+ 7", in white as there's always another: a
      // one-cell ware has no room for "10 + 7" (her box says it), and font6's small cross runs into a digit beside it.
      const text = ware.endless?.extra ? `+ ${ware.endless.extra}` : `${ware.rank}/${ware.maxRank}`;
      rank.append(this.hud.canvas(text, isPortrait() ? 'font8' : 'font6', maxed ? 'gold' : 'white', { shadow: true }));
      tile.append(rank);
    }

    let touch = false;
    tile.onpointerenter = (e) => {
      if (e.pointerType === 'touch') return;
      this.hovered = index;
      this.showWare(tile, ware, false);
    };
    tile.onpointerleave = (e) => {
      if (e.pointerType === 'touch') return;
      if (this.hovered === index) this.hovered = -1;
      this.hud.hideHover();
    };
    let ctrlMenu = false;
    tile.onpointerdown = (e) => {
      touch = e.pointerType === 'touch';
      ctrlMenu = false;
    };
    // macOS turns a Ctrl-click into a context menu with Ctrl held and no click (as character.ts statPlus does): the rank
    // bulk press for 5 (or Max with Shift too) goes here, once.
    tile.oncontextmenu = (e) => {
      e.preventDefault();
      if (!rankWare || !e.ctrlKey || !ware.canBuy || maxed) return;
      ctrlMenu = true;
      const bulk = (ware as RankWareView).bulk;
      const count = e.shiftKey ? (bulk?.max.count ?? 0) : 5;
      if (count > 0) buy(false, count);
    };
    const mine = pressedHere(tile);
    tile.onclick = (e) => {
      // The tap that opened her window lands here too on a phone (HOR-2625): it never pressed this ware.
      if (!mine(e)) return;
      if (ctrlMenu) return void (ctrlMenu = false);
      if (touch && this.armed !== index) return this.arm(index, tile, ware);
      if (maxed) return;
      if (!ware.canBuy) return this.say(ware.refusal ?? 'You do not have enough gold');
      if (rankWare) {
        const bulk = (ware as RankWareView).bulk;
        let count = 1;
        if (e.ctrlKey && e.shiftKey) count = bulk?.max.count ?? 0;
        else if (e.shiftKey) count = 10;
        else if (e.ctrlKey || e.metaKey) count = 5;
        if (count <= 0) return;
        buy(false, count);
        return;
      }
      buy(gambles && (e.shiftKey || e.ctrlKey || e.metaKey));
    };
    // A finger's hold on a gamble's offer gambles it till the bag is full (HOR-8452), as a stat's "+" spends every point.
    if (gambles) holdForAll(tile, () => !maxed && ware.canBuy && buy(true));
    // A finger's hold on a rank buys as many as the gold covers, as Ctrl+Shift-click does.
    if (rankWare) holdForAll(tile, () => {
      if (maxed || !ware.canBuy) return;
      const count = (ware as RankWareView).bulk?.max.count ?? 0;
      if (count > 0) buy(false, count);
    });
    return tile;
  }

  /** A tap's look at a ware: its box stays up, and the next tap on it buys. */
  private arm(index: number, tile: HTMLElement, ware: WareView) {
    this.armed = index;
    this.showWare(tile, ware, true);
    addEventListener('pointerdown', this.dismiss, true);
  }

  /**
   * A ware's box by its tile; gear's has the worn gear it compares with beside it while Shift is held, or once a finger
   * taps the "Tap to compare" of a ware it tapped (`armed`), as the inventory's do (character.ts, HOR-1605).
   */
  private showWare(tile: HTMLElement, ware: WareView, armed: boolean) {
    const box = this.hud.hoverNode;
    // Its "Tap to compare" is its last line (lines()).
    const asks = armed && !!ware.item && asksCompare(ware.item, box);
    this.hud.showHover(tile, this.lines(ware, armed));
    if (ware.item) offerCompare(ware.item, box, tile, () => this.showWare(tile, ware, armed), asks ? box.lastElementChild : null);
  }

  private disarm() {
    this.armed = -1;
    this.hud.hideHover();
    removeEventListener('pointerdown', this.dismiss, true);
  }

  /** Forgets the hovered and tapped ware as the window closes, or the page turns, and a forge press waiting a second. */
  reset() {
    this.hovered = -1;
    if (this.armed >= 0) this.disarm();
    // HOR-8132: Undo's second press is waited for on the anvil alone.
    this.forgeArmed = null;
    clearTimeout(this.forgeArmTimer);
  }

  /** The window has closed: it opens on her wares next time. */
  close() {
    this.reset();
    // The Forge's last word goes with the window.
    this.info = '';
    this.forgeItem = null;
    clearTimeout(this.infoTimer);
    // The anvil empties with the window (HOR-8716): it names its item by id wherever it lies, so one left on it from the
    // last visit, put away in the stash since, came back on the next and took tempers meant for another.
    this.forgeShows?.clear();
    this.forgeShows?.showing(false);
    this.forgeShows = null;
    this.page = this.kind;
    this.shown = null;
  }

  /**
   * Charsi's Forge (HOR-6256): D2's anvil over the camp, the item put down on it drawn on its anvil, its box under the
   * pointer with the lines a temper can raise in blue and the rest in grey (the owner, 4 Nov: "highlight which mods are
   * eligible"; "mouse over for mods"). Over it Temper's chance, always (the owner, 3 Nov: "chance to upgrade always
   * shown"), and the essences the hero has. D2's check tempers; its cancel leaves. Under it one of D2's stone buttons for
   * each service (HOR-7784): Temper, Undo, Clean, the Hellforge and Upgrade, each greyed where it doesn't apply, its
   * hover what it does and its price. A try is a save action (Game.ts forgeByAction): online it may wait for the
   * server's seed, its buttons doing nothing till it's in.
   */
  private renderForge(panel: HTMLElement, forge: ForgeActions) {
    const shown = forge.view();
    const view = shown?.anvil ?? null;
    // Another item on the anvil (or none): what the last try did was another's.
    if ((view?.item.id ?? null) !== this.forgeItem) {
      this.forgeItem = view?.item.id ?? null;
      if (!this.forging) this.info = '';
      // A second press is waited for on the item it was pressed for alone (HOR-8132).
      this.forgeArmed = null;
    }
    const anvil = div(`forge-panel${this.ui.manifest.anvilPanel ? '' : ' no-art'}`);
    place(anvil, FORGE_PANEL);
    const slot = div('forge-slot');
    place(slot, FORGE_SLOT);
    anvil.append(slot);
    const essences = view?.essences ?? forge.essences();
    const pct = view ? Math.round(view.chance * 100) : 0;
    const auto = forge.auto ?? null;
    const autoState = auto?.state() ?? null;
    const autoRunning = !!autoState?.running;
    const temperable = !!view && !view.temper.magic && view.cap > 0 && view.lines.some((line) => line.lit && line.key);
    // Each service on the item: whether it takes it, its price (Upgrade's by the base it goes to), why it's shut.
    const services = (act: ForgeAct) => {
      const service = view ? view[act] : null;
      const cost = service?.cost || (act === 'upgrade' ? UPGRADE_COSTS[0] : 1);
      return { open: !!service?.open, cost, shut: view ? shutText(view, act) : FORGE_EMPTY };
    };
    // Over the anvil, in white, as D2 writes what its anvil takes over the world (the owner, 4 Nov: grey was hard to
    // read there): Temper's chance, always (the owner, 3 Nov: "chance to upgrade always shown"), and beside it the
    // item's tempers against the most it holds (HOR-7784, the owner, 12 Nov: "make a ui ux that explain that you get 2
    // temper changes per mod line up to ten"); under them the rule in grey, the item's lines named where they give it
    // less than 10; then the essences, red when they don't pay for a temper. At its cap, why Temper stops beside the
    // count; on an item Temper never takes (a magic one, one with no line), why alone.
    const temper = services('temper');
    const text = div('forge-text');
    place(text, FORGE_TEXT);
    const over = { shadow: true, maxWidth: FORGE_TEXT[2] };
    const countable = !!view && view.lineCount > 0 && !view.temper.magic;
    const first = !view ? FORGE_EMPTY : temper.open ? `Temper chance: ${pct}%` : countable && view.temper.full ? TEMPER_STOPS.replace('#', String(view.cap)) : temper.shut;
    const top = div('forge-row');
    top.append(this.hud.canvas(first, 'font16', 'white', over), ...(countable ? [this.hud.canvas(`Tempers: ${view.held} / ${view.most}`, 'font16', 'white', over)] : []));
    // The item's lines on a line of their own under the rule, where they give it less than 10: the two words together
    // run past the panel even in D2's small font.
    const lines = countable && view.lineCount < TEMPER_MOST / TEMPERS_A_LINE ? [(view.lineCount === 1 ? CAP_LINES_ONE : CAP_LINES).replace('#', String(view.lineCount))] : [];
    // In font16 where it fits, else D2's smaller font8, as the store's info line does.
    const fits = (line: string) => (this.ui.fonts.font16 && this.ui.fonts.font16.width(line) > FORGE_TEXT[2] - 8 ? 'font8' : 'font16');
    const rows = [top, ...[CAP_RULE, ...lines].map((line) => this.hud.canvas(line, fits(line), 'grey', over)), this.hud.canvas(`${ESSENCES_LINE}: ${essences}`, 'font16', essences >= temper.cost ? 'white' : 'red', over)];
    text.append(...rows);
    text.style.gap = `${FORGE_TEXT_GAP}px`;
    // Where the rows end as drawn, three or four, for the word under them (HOR-9224).
    this.forgeTextBottom = FORGE_TEXT[1] + rows.reduce((sum, row) => sum + drawnHeight(row), 0) + FORGE_TEXT_GAP * (rows.length - 1);
    place(this.infoBox, FORGE_INFO);
    this.infoBox.classList.add('forge-info');
    this.infoBox.style.gap = `${FORGE_UNDER_GAP}px`;
    // Each service's hover: what it does, why it's shut, its price (the owner, 12 Nov, HOR-7784).
    const hover = (act: ForgeAct): HoverLine[] => {
      const { open, cost, shut } = services(act);
      const head: HoverLine = { text: act === 'temper' && view ? `Temper chance: ${pct}%` : FORGE_LABEL[act], color: 'white' };
      const grey = (text: string): HoverLine => ({ text, color: 'grey' });
      const costLine: HoverLine = { text: cost === 1 ? `Cost: 1 ${ESSENCE_NAME}` : `Cost: ${cost} ${ESSENCES_LINE}`, color: essences >= cost ? 'white' : 'red' };
      const more: Record<ForgeAct, string[]> = {
        temper: ['Raises a random blue or orange line', 'Each temper lowers the chance', view ? TEMPER_CAP.replace('#', String(view.cap)) : TEMPER_CAP_RULE],
        undo: view?.undo.line ? ['Takes back the temper that just landed', view.undo.line] : ['Takes back the temper that just landed'],
        clean: view ? [`Removes ${view.held} tempers`, 'Temper chance back to 100%'] : ['Removes every temper'],
        hellforge: [
          ...(view && open ? [`${view.held} tempers at stake`] : []),
          ...HELLFORGE_LINES,
          ...(view && open && view.hellforge.doubled.length ? [HELLFORGE_DOUBLED, ...view.hellforge.doubled] : []),
          HELLFORGE_AGAIN,
        ],
        upgrade: [...(view?.upgrade.to ? ['Upgrades to', trItem(view.upgrade.to)] : []), 'Keeps every line and temper'],
      };
      // Temper at its cap (HOR-7784): what's left to do.
      const why = act === 'temper' && view?.temper.full && !view.temper.magic ? (view.hellforge.used ? shut : TEMPER_HELD.replace('#', String(view.cap))) : shut;
      // An item whose one Hellforge is spent says so in D2's red on the Hellforge's hover (the owner, 27 Nov, HOR-8716):
      // in grey it read as one more rule, and a player tempered an item he'd already Hellforged. Spent by a god tier
      // alone since HOR-9015: after a brick it waits for the cap, in grey as any item under it.
      const spent = act === 'hellforge' && !!view?.hellforge.used;
      return [head, ...(view && !open ? [spent ? { text: why, color: 'red' as const } : grey(why)] : []), ...more[act].map(grey), costLine];
    };
    const press = (act: ForgeAct) => () => {
      if (auto?.state().running) return;
      const { open, cost, shut } = services(act);
      return view ? void this.forgeTry(forge, act, open, cost, essences, view.held, shut) : this.forgeSay(FORGE_EMPTY, 'grey');
    };
    // D2's check on the anvil tempers, as it did from her Temper line; its cancel leaves.
    const check = this.hud.checkButton(FORGE_CHECK, () => hover('temper'), press('temper'));
    check.dataset.act = 'temper';
    // Greyed while a try is out too (HOR-8683): the click was taken, the server's answer awaited. And the service just
    // tried or asked for the half second after, when its press does nothing (HOR-9061, HOR-9098).
    check.classList.toggle('greyed', autoRunning || this.forgeHeld('temper') || !temper.open || essences < temper.cost);
    const cancel = this.hud.closeButton(FORGE_CANCEL, 'Leave');
    anvil.append(check, cancel);
    // Under the anvil, D2's stone button for each service, greyed where it doesn't take the item or the essences don't
    // pay (HOR-7784): Undo lit right after a temper took, the Hellforge at the item's own cap.
    // Undo pressed once reads Confirm till its second press (HOR-8132).
    const confirming = this.forgeArmed?.act === 'undo';
    const buttons = FORGE_ACTS.map((act) => {
      const { open, cost } = services(act);
      const button = this.hud.textButton(FORGE_BUTTONS[act], act === 'undo' && confirming ? UNDO_CONFIRM : FORGE_LABEL[act], () => hover(act), press(act));
      button.classList.add('forge-button');
      button.dataset.act = act;
      button.classList.toggle('greyed', autoRunning || this.forgeHeld(act) || !open || essences < cost);
      return button;
    });
    this.forgeControls = [check, ...buttons];
    this.forgePresses = Object.fromEntries(FORGE_ACTS.map((act) => [act, press(act)]));
    if (this.forgePanel !== panel) {
      this.forgePanel = panel;
      // Capturing, so a press is known before the control's own handlers, and one off every control forgets the last.
      panel.addEventListener('pointerdown', (e) => this.forgePointer('down', e.target, e.button), true);
      panel.addEventListener('pointerup', (e) => this.forgePointer('up', e.target, e.button), true);
    }
    this.forgeItemTop = FORGE_ITEM_TOP;
    if (shown && view) {
      const item = view.item;
      const [w, h] = itemSize(item);
      const tile = div(`item ${item.rarity} ware-item forge-item`);
      // One of the pad's targets (padFocus.ts), as its pointer handlers alone aren't: a controller shows its box and
      // takes it off as the mouse does (HOR-7246).
      tile.dataset.pad = '';
      place(tile, [(FORGE_SLOT[2] - w * STORE_GRID.cell) / 2, (FORGE_SLOT[3] - h * STORE_GRID.cell) / 2, w * STORE_GRID.cell, h * STORE_GRID.cell]);
      this.forgeItemTop = forgeItemTop(h);
      if (shown.icon) {
        const img = document.createElement('img');
        img.src = shown.icon.url;
        img.width = shown.icon.width;
        img.height = shown.icon.height;
        img.alt = item.name;
        img.draggable = false;
        // An ethereal item see-through on the anvil as in the grids (HOR-5972, HOR-8716: on the anvil an ethereal
        // Chains of Honor looked like the new one beside it).
        img.style.opacity = `${itemAlpha(item)}`;
        tile.classList.add('art');
        tile.append(img);
      } else tile.append(this.hud.canvas(item.name, 'font6', 'white', { maxWidth: w * STORE_GRID.cell - 2 }));
      const box = () => this.anvilBox(view, shown.cls, shown.level);
      // A mouse sees its box as it passes over it, and clicks it off the anvil (it never left its place); a finger's
      // tap shows the box.
      tile.onpointerenter = (e) => {
        if (e.pointerType !== 'touch') this.hud.showHover(tile, box());
      };
      tile.onpointerleave = () => this.hud.hideHover();
      let tapped = false;
      tile.onpointerup = (e) => {
        // It stays on the anvil while a try is out.
        if (this.forging) return;
        // A finger's first tap shows its box; a second, with the box up, takes it off.
        if (e.pointerType === 'touch' && !tapped) {
          tapped = true;
          return this.hud.showHover(tile, [...box(), { text: TAP_TO_REMOVE, color: 'grey' }]);
        }
        this.hud.hideHover();
        this.raised = null;
        this.forgeArmed = null;
        forge.clear();
        if (this.shown) this.render(...this.shown);
      };
      slot.append(tile);
    }
    // QoL suite #12: Auto-Temper's toggle and Repeat Last stones beside the services, and the panel when it is open.
    const autoControls: HTMLElement[] = [];
    const autoPanelNodes: HTMLElement[] = [];
    if (auto && autoState) {
      const panelOpen = autoState.open && !!view && temperable;
      const litLines = view ? view.lines.filter((line) => line.lit && line.key) : [];
      const litKeys = litLines.map((line) => line.key!);
      const chosen = autoState.cfg.targets.filter((key) => litKeys.includes(key));
      const capOpen = !!view && (view.held < view.cap || (autoState.cfg.autoClean && !autoState.cfg.stopAtCap));
      const canStart = !autoState.running && temperable && capOpen && chosen.length > 0 && autoState.essences >= 1;
      const startReason =
        autoState.running || canStart
          ? null
          : !temperable
            ? FORGE_EMPTY
            : !capOpen
              ? 'Temper cap reached'
              : chosen.length === 0
                ? 'Choose a target line'
                : 'Not enough essences';
      const repeatHover = (): HoverLine[] => {
        const lines: HoverLine[] = [{ text: 'Repeat Last', color: 'white' }];
        if (autoState.lastLabel) lines.push({ text: autoState.lastLabel, color: 'grey' });
        if (!autoState.canRepeat && !autoState.running && autoState.repeatReason) lines.push({ text: autoState.repeatReason, color: 'red' });
        return lines;
      };
      const makeRepeat = (rect: Rect, extraClass: string, label: string) => {
        const repeat = this.hud.textButton(rect, label, repeatHover, () => {
          if (autoState.canRepeat) auto.repeat();
        });
        repeat.classList.add(extraClass);
        repeat.classList.toggle('greyed', !autoState.canRepeat);
        return repeat;
      };
      // Closed: the two stones beside Forge's services. Open: the panel carries its own actions (and covers them).
      if (!panelOpen) {
        const toggle = this.hud.textButton(FORGE_AUTO_TOGGLE, 'Auto-Temper', () => [
          { text: 'Auto-Temper', color: 'white' },
          { text: 'Run temper, undo and clean until the chosen line gains +1', color: 'grey' },
        ], () => {
          if (temperable) auto.toggle();
        });
        toggle.classList.add('forge-auto-toggle');
        toggle.classList.toggle('greyed', !temperable || autoState.running);
        toggle.classList.toggle('on', autoState.open);
        autoControls.push(toggle);
        if (autoState.last) autoControls.push(makeRepeat(FORGE_REPEAT_LAST, 'forge-repeat-last', 'Repeat Last'));
      }
      if (panelOpen && view) {
        const autoPanel = div('auto-temper-panel');
        place(autoPanel, AUTO_PANEL);
        autoPanel.onclick = (e) => e.stopPropagation();
        const divider = (y: number) => {
          const line = div('auto-divider');
          place(line, [8, y, 296, 1]);
          autoPanel.append(line);
        };

        // Header: title, essences and close; the item with its tempers and next chance on the row under them.
        const title = div('auto-title');
        place(title, [8, 3, 154, 16]);
        title.append(this.hud.canvas('Auto-Temper', 'font16', 'gold', { shadow: true, align: 'left', maxWidth: 154 }));
        const essences = div('auto-essences');
        place(essences, [162, 4, 106, 14]);
        essences.append(
          this.hud.canvas(`Essences: ${autoState.essences}`, 'font8', autoState.essences > 0 ? 'white' : 'red', { align: 'right', maxWidth: 106 }),
        );
        const close = this.hud.closeButton([274, 2, 30, 28], 'Close');
        close.classList.add('auto-close');
        close.classList.toggle('greyed', autoState.running);
        close.disabled = autoState.running;
        close.setAttribute('aria-disabled', String(autoState.running));
        close.onclick = () => {
          if (autoState.running) return;
          this.hud.hideHover();
          auto.toggle();
        };
        const itemLine = div('auto-item');
        place(itemLine, [8, 32, 132, 14]);
        itemLine.append(this.hud.canvas(trItem(view.item.name, view.item.rarity, view.item.base), 'font8', 'white', { align: 'left', maxWidth: 132 }));
        const meta = div('auto-meta');
        place(meta, [144, 34, 160, 11]);
        meta.append(this.hud.canvas(`Tempers: ${view.held} / ${view.cap} · Next: ${pct}%`, 'font6', 'grey', { align: 'right', maxWidth: 160 }));
        autoPanel.append(title, essences, close, itemLine, meta);
        divider(49);

        // Target lines: one row per lit line, its held tempers at the right when it holds any; rows scroll when the
        // item has many. The stop rule lives in the label's hover, keeping the list's header to one line.
        const targetsLabel = div('auto-targets-label');
        place(targetsLabel, [8, 52, 120, 14]);
        targetsLabel.append(this.hud.canvas('Target line', 'font8', 'gold', { align: 'left', maxWidth: 120 }));
        this.hud.hover(targetsLabel, (): HoverLine[] => [
          { text: 'Target line', color: 'gold' },
          { text: 'Stops after +1 lands on any chosen line.', color: 'grey' },
        ]);
        const targetsCount = div('auto-targets-count');
        place(targetsCount, [132, 52, 172, 14]);
        targetsCount.append(this.hud.canvas(`${litLines.length} temperable lines`, 'font8', 'grey', { align: 'right', maxWidth: 172 }));
        const targetsBox = div('auto-targets');
        place(targetsBox, [8, 68, 292, 72]);
        for (const line of litLines) {
          const key = line.key!;
          const on = autoState.cfg.targets.includes(key);
          const row = div(`auto-target-row${on ? ' on' : ''}${autoState.running ? ' disabled' : ''}`);
          row.dataset.target = key;
          row.dataset.pad = '';
          row.tabIndex = 0;
          row.setAttribute('role', 'checkbox');
          row.setAttribute('aria-checked', String(on));
          row.setAttribute('aria-disabled', String(autoState.running));
          const check = div(`auto-check${on ? ' on' : ''}`);
          const text = div('auto-line-text');
          text.append(this.hud.canvas(line.text, 'font8', on ? 'white' : 'grey', { align: 'left', maxWidth: 236 }));
          const held = div('auto-line-held');
          if (line.held > 0) held.append(this.hud.canvas(temperMark(line.held), 'font8', on ? 'gold' : 'grey', { align: 'right' }));
          row.append(check, text, held);
          if (!autoState.running) {
            const toggle = () => {
              auto.toggleTarget(key);
            };
            row.addEventListener('click', (e) => {
              e.stopPropagation();
              toggle();
            });
            row.addEventListener('keydown', (e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              e.stopPropagation();
              toggle();
            });
          }
          targetsBox.append(row);
        }
        autoPanel.append(targetsLabel, targetsCount, targetsBox);
        divider(142);

        // Budget: the chosen cap, its stepper and four presets including Max with its real value.
        const overBudget = autoState.cfg.budget > autoState.essences;
        const budgetLabel = div('auto-budget-label');
        place(budgetLabel, [8, 148, 204, 18]);
        budgetLabel.append(this.hud.canvas(`Budget: ${autoState.cfg.budget}`, 'font16', overBudget ? 'red' : 'white', { align: 'left', maxWidth: 204 }));
        this.hud.hover(budgetLabel, (): HoverLine[] => [
          { text: `Budget: ${autoState.cfg.budget}`, color: overBudget ? 'red' : 'white' },
          ...(overBudget ? [{ text: 'Budget is above your essences', color: 'red' as const }] : []),
        ]);
        autoPanel.append(budgetLabel);
        const budgetButtons: [Rect, string, string, string, () => void][] = [
          [[216, 146, 40, 26], '-', 'Lower budget', 'Lower budget', () => auto.bumpBudget(-1)],
          [[260, 146, 40, 26], '+', 'Raise budget', 'Raise budget', () => auto.bumpBudget(1)],
        ];
        for (const [rect, label, name, hoverText, act] of budgetButtons) {
          const button = this.hud.textButton(rect, label, () => [{ text: hoverText, color: 'white' }], () => {
            if (!autoState.running) act();
          });
          button.classList.add('auto-budget-btn', 'auto-step-btn');
          button.classList.toggle('greyed', autoState.running);
          button.setAttribute('aria-label', tr(name));
          autoPanel.append(button);
        }
        const maxBudget = Math.max(1, autoState.essences);
        const presets: [Rect, string, number, string][] = [
          [[8, 174, 68, 22], '10', 10, `Budget: ${10}`],
          [[80, 174, 68, 22], '25', 25, `Budget: ${25}`],
          [[152, 174, 68, 22], '50', 50, `Budget: ${50}`],
          [[224, 174, 72, 22], `Max ${maxBudget}`, maxBudget, `Max budget: ${maxBudget}`],
        ];
        for (const [rect, label, value, hoverText] of presets) {
          const button = this.hud.textButton(rect, label, () => [{ text: hoverText, color: 'white' }], () => {
            if (autoState.running) return;
            if (label.startsWith('Max')) auto.maxBudget();
            else auto.setBudget(value);
          });
          button.classList.add('auto-budget-btn', 'auto-preset');
          button.classList.toggle('on', autoState.cfg.budget === value);
          button.classList.toggle('greyed', autoState.running);
          autoPanel.append(button);
        }

        // Odds: chance within budget and expected cost on one line, or why the goal is unreachable.
        const est = estimateAutoTemper(litLines.length, view.cap, view.held, chosen.length, {
          budget: autoState.cfg.budget,
          autoUndo: autoState.cfg.autoUndo,
          autoClean: autoState.cfg.autoClean,
          stopAtCap: autoState.cfg.stopAtCap,
        });
        const chance = Math.round(est.chanceWithinBudget * 100);
        const estNode = div('auto-estimate');
        place(estNode, [8, 198, 296, 14]);
        if (chosen.length > 0) {
          if (est.expectedEssences === null) {
            const why = autoState.cfg.stopAtCap && autoState.cfg.autoClean ? 'Stop at cap disables Auto-Clean' : 'Not reachable without Auto-Clean';
            estNode.append(this.hud.canvas(why, 'font8', 'red', { align: 'left', maxWidth: 296 }));
          } else {
            const expected = Math.round(est.expectedEssences * 10) / 10;
            estNode.append(
              this.hud.canvas(`Chance within budget: ${chance}% · ~${expected} essences`, 'font8', 'white', { align: 'left', maxWidth: 296 }),
            );
          }
        }
        autoPanel.append(estNode);
        divider(214);

        // Safeguards: compact checkbox rows like the target lines. Stop at cap locks Auto-Clean, and its hover says why.
        const cleanLocked = autoState.cfg.stopAtCap;
        const safeguard = (rect: Rect, label: string, desc: string, on: boolean, locked: boolean, act: () => void) => {
          const button = document.createElement('button');
          button.className = `auto-safeguard${on ? ' on' : ''}${autoState.running || locked ? ' greyed' : ''}`;
          place(button, rect);
          button.setAttribute('aria-label', label);
          button.setAttribute('aria-pressed', String(on));
          button.append(div(`auto-check${on ? ' on' : ''}`), this.hud.canvas(label, 'font8', on ? 'white' : 'grey', { align: 'left' }));
          const lines = () =>
            locked
              ? [{ text: label, color: 'grey' as const }, { text: 'Stop at cap disables Auto-Clean', color: 'red' as const }]
              : [{ text: label, color: 'white' as const }, { text: desc, color: 'grey' as const }];
          // On a finger's tap the checkbox toggles at once: its box is the mouse's hover alone.
          this.hud.hover(button, lines, 'Tap again', undefined, true);
          button.onclick = () => {
            if (autoState.running || locked) return;
            act();
          };
          return button;
        };
        autoPanel.append(
          safeguard([8, 224, 146, 18], 'Auto-Undo (3)', 'Auto-Undo undoes off-target hits for 3 essences', autoState.cfg.autoUndo, false, () => auto.toggleAutoUndo()),
          safeguard([158, 224, 146, 18], 'Stop at cap', 'Stop when the item reaches its temper cap', autoState.cfg.stopAtCap, false, () => auto.toggleStopAtCap()),
          safeguard([8, 244, 146, 18], 'Auto-Clean (1)', 'Auto-Clean clears the item at its temper cap for 1 essence', autoState.cfg.autoClean && !cleanLocked, cleanLocked, () => auto.toggleAutoClean()),
        );

        // Status: the active step and counters, the result strip with the target's before > after line, or the hint
        // when idle — one block over Run, so the panel has no empty middle.
        const progress = autoState.progress;
        const prog = div('auto-progress');
        place(prog, [8, 264, 296, 46]);
        if (autoState.running) {
          const step = autoState.step === 'undo' ? 'Undoing off-target temper…' : autoState.step === 'clean' ? 'Cleaning at cap…' : 'Tempering…';
          prog.append(this.hud.canvas(step, 'font16', 'gold', { align: 'left', maxWidth: 296 }));
          const stats = `${progress.tries} tries · ${progress.undos} undos · ${progress.spent} essences spent`;
          prog.append(this.hud.canvas(stats, 'font8', 'grey', { align: 'left', maxWidth: 296 }));
        } else if (progress.doneReason) {
          const reason = AUTO_DONE_REASON[progress.doneReason];
          const color = progress.doneReason === 'reached' ? 'gold' : progress.doneReason === 'error' || progress.doneReason === 'unreachable' ? 'red' : 'white';
          prog.append(this.hud.canvas(reason, 'font16', color, { align: 'left', maxWidth: 296 }));
          if (progress.tries || progress.cleans) {
            const stats = `${progress.tries} tries · ${progress.undos} undos · ${progress.spent} essences spent`;
            prog.append(this.hud.canvas(stats, 'font8', 'grey', { align: 'left', maxWidth: 296 }));
          }
          if (autoState.result) {
            const result = div('auto-result');
            const before = div('auto-before');
            before.append(this.hud.canvas(autoState.result.before, 'font8', 'grey', { align: 'left', maxWidth: 132 }));
            const sep = div('auto-arrow');
            sep.append(this.hud.canvas('>', 'font8', 'grey'));
            const after = div('auto-after');
            after.append(this.hud.canvas(autoState.result.after, 'font8', 'gold', { align: 'left', maxWidth: 132 }));
            result.append(before, sep, after);
            prog.append(result);
          }
        } else if (startReason) {
          prog.append(this.hud.canvas(startReason, 'font8', startReason === 'Choose a target line' ? 'grey' : 'red', { align: 'left', maxWidth: 296 }));
          if (autoState.last && !autoState.canRepeat && autoState.repeatReason) prog.append(this.hud.canvas(autoState.repeatReason, 'font8', 'grey', { align: 'left', maxWidth: 296 }));
        } else if (autoState.last && !autoState.canRepeat && autoState.repeatReason) {
          prog.append(this.hud.canvas(autoState.repeatReason, 'font8', 'grey', { align: 'left', maxWidth: 296 }));
        } else {
          const hint =
            cleanLocked && autoState.cfg.autoClean
              ? { text: 'Stop at cap disables Auto-Clean', color: 'red' as const }
              : cleanLocked
                ? { text: 'Stop when the item reaches its temper cap', color: 'grey' as const }
                : autoState.cfg.autoClean
                  ? { text: 'Auto-Clean clears the item at its temper cap for 1 essence', color: 'grey' as const }
                  : autoState.cfg.autoUndo
                    ? { text: 'Auto-Undo undoes off-target hits for 3 essences', color: 'grey' as const }
                    : null;
          if (hint) prog.append(this.hud.canvas(hint.text, 'font8', hint.color, { align: 'left', maxWidth: 296 }));
        }
        autoPanel.append(prog);

        const startRect: Rect = autoState.last ? [8, 312, 146, 28] : [8, 312, 296, 28];
        const startHover = (): HoverLine[] => [
          { text: 'Run Auto-Temper', color: 'white' },
          { text: 'Temper, undo and clean until the chosen line gains +1', color: 'grey' },
          ...(startReason ? [{ text: startReason, color: 'red' as const }] : []),
        ];
        const start = this.hud.textButton(startRect, 'Run Auto-Temper', startHover, () => {
          if (canStart) auto.start();
        });
        start.classList.add('auto-start');
        start.classList.toggle('greyed', !canStart);
        autoPanel.append(start);
        if (autoState.last) autoPanel.append(makeRepeat([158, 312, 146, 28], 'auto-repeat', 'Repeat Last'));

        autoPanelNodes.push(autoPanel);
      }
    }
    // The word after the anvil (HOR-9224): where it comes down onto the anvil's frame it's drawn over it, not under.
    panel.replaceChildren(text, anvil, this.infoBox, ...buttons, ...autoControls, ...autoPanelNodes);
    this.markAnvil(view?.item.id ?? null);
    this.empty = '';
    this.note = '';
    this.printForgeInfo();
  }

  /** The item on the anvil faded where it lies (the paper doll, the inventory), as it shows on the anvil. */
  private markAnvil(id: string | null) {
    const tiles = document.getElementById('character')?.getElementsByClassName('item') ?? [];
    for (const tile of tiles as Iterable<HTMLElement>) if (tile.dataset.item) tile.classList.toggle('on-anvil', tile.dataset.item === id);
  }

  /** The Forge's word over the anvil: what the last try did, for a few seconds. */
  private printForgeInfo() {
    // Wrapped over the anvil: a long word ("Charsi's Forge needs a connection...") on two lines. The grey line under it
    // in font16 under a word of one line, in D2's smaller font8 under one of two, so the two keep off the anvil.
    if (!this.info) return this.infoBox.replaceChildren();
    const word = (font: FontName) => this.hud.canvas(this.info, font, this.infoColor, { maxWidth: FORGE_INFO[2], align: 'center', shadow: true });
    const under = (font: FontName) => (this.infoUnder ? [this.hud.canvas(this.infoUnder, font, 'grey', { align: 'center', shadow: true })] : []);
    const wraps = !!this.ui.fonts.font16 && this.ui.fonts.font16.width(this.info) > FORGE_INFO[2];
    // Under the rows over the anvil, wherever they end (HOR-9224): where that leaves too little room above the anvil (its
    // item at worst, forgeWordPlace), the grey line in font8 under a word of one line too, then the word in font8 as well.
    const ways = [[word('font16'), ...under(wraps ? 'font8' : 'font16')], ...(wraps ? [] : [[word('font16'), ...under('font8')]]), [word('font8'), ...under('font8')]];
    const heights = ways.map((nodes) => nodes.reduce((sum, node) => sum + drawnHeight(node), 0) + FORGE_UNDER_GAP * (nodes.length - 1));
    const { top, height, pick } = forgeWordPlace(this.forgeTextBottom, heights, this.forgeItemTop);
    // On the Forge's page alone: a word that lands after the window went to her store doesn't move its info box.
    if (this.infoBox.classList.contains('forge-info')) place(this.infoBox, [FORGE_INFO[0], top, FORGE_INFO[2], height]);
    this.infoBox.replaceChildren(...ways[pick]);
  }

  /**
   * The anvil's item's D2 box, as the inventory's, its lines a temper can raise in blue, the others grey, the one the
   * last temper raised in white, and how many tempers it holds after them.
   */
  private anvilBox(view: AnvilView, cls: ClassName | undefined, level: number): HoverLine[] {
    const item = view.item;
    const info = describeItem(item, cls, level);
    const mark = anvilMark(view, this.raised);
    // A tempered line in D2's crafted orange with its tempers (×n), the one the last temper raised in white; one a
    // temper can raise in blue; the rest grey (forgeView.ts anvilMark).
    const tone = (line: ItemLine): HoverLine => {
      const shown = wareLine(line, rangesShown());
      const m = mark(line);
      if (!m) return shown;
      const { color, tempers: n } = m;
      // Its tempers at its end, after its words in the player's language, so a line that wraps keeps them on its last.
      const words = n ? `${tr(line.text)}\u00a0${temperMark(n)}` : line.text;
      const range = shown.parts?.[1];
      return { text: range ? `${words} ${range.text}` : words, color, ...(range && { parts: [{ text: words, color }, range] }) };
    };
    return [
      { text: trItem(info.name, item.rarity, item.base), color: ITEM_COLORS[item.rarity] },
      ...(info.base ? [{ text: trItem(info.base), color: item.rarity === 'runeword' ? ('grey' as const) : ITEM_COLORS[item.rarity] }] : []),
      ...info.lines.map(tone),
      { text: view.temper.open ? `Temper chance: ${Math.round(view.chance * 100)}%` : shutText(view, 'temper'), color: view.temper.open ? ('white' as const) : ('grey' as const) },
    ];
  }

  /**
   * A try at the Forge from its button: refused with why where it doesn't take it (closed, too few essences), else one
   * try at a time, the anvil drawn again with the service's answer said over it.
   */
  private async forgeTry(forge: ForgeActions, act: ForgeAct, open: boolean, cost: number, essences: number, held: number, shut: string) {
    // One try at a time, and nothing just after one of the same service (HOR-8683, HOR-9098): a press then was made
    // before its answer showed, or is a double click's second half.
    if (this.forgeHeld(act)) return;
    // A press of anything else lets a waiting second press go (HOR-8132).
    const armed = this.forgeArmed;
    const waiting = armed !== null && armed.act === act && performance.now() - armed.at <= FORGE_ARM_MS;
    if (armed && !waiting) this.disarmForge();
    if (!open) return this.forgeSay(shut);
    if (essences < cost) return this.forgeSay(cost === 1 ? 'You need a Burning Essence of Terror' : `You need ${cost} Burning Essences of Terror`);
    // Clean and the Hellforge can take every temper, Undo the temper that just took (HOR-8132): the first press says
    // what's at stake, a second within a few seconds tries (as Collect asks a finger twice, HOR-4615), a mouse's click
    // and a finger's tap alike.
    if (FORGE_ASKS.has(act) && !waiting) {
      this.forgeArmed = { act, at: performance.now() };
      // A double click's second half doesn't confirm the Hellforge (HOR-8683): its second press is one made after
      // reading this. Undo and Clean confirm at once (HOR-9098).
      this.quietForge(act);
      this.forgeSay(act === 'undo' ? UNDO_AGAIN : act === 'clean' ? `Press again to remove ${held} tempers` : `Press again to risk ${held} tempers`, 'gold');
      // Undo's stone reads Confirm meanwhile, its name again once the wait is over.
      if (act === 'undo') {
        if (this.shown) this.render(...this.shown);
        clearTimeout(this.forgeArmTimer);
        this.forgeArmTimer = window.setTimeout(() => this.disarmForge(), FORGE_ARM_MS);
      }
      return;
    }
    this.disarmForge(false);
    this.forging = true;
    for (const control of this.forgeControls) control.classList.add('greyed');
    try {
      // While it waits, why it still waits (the server out of reach, full or shut) is said over the anvil.
      const said = await forge.act(act, (told) => this.forgeSay(told.text, told.color, true));
      this.forging = false;
      // The guard starts before the anvil is drawn with the answer, so it's drawn greyed (HOR-9061).
      this.quietForge(act);
      this.raised = said.line ?? null;
      if (this.shown) this.render(...this.shown);
      // What the try did stays over the anvil until the next press: a Hellforge's fate is never missed. A temper that
      // took (its raised line) lights Undo, and the word says so under it (HOR-9033).
      this.forgeSay(said.text, said.color, true, act === 'temper' && said.line ? UNDO_NOTE : '');
    } finally {
      // A try that ended with no answer (it threw) is guarded the same way.
      if (this.forging) {
        this.forging = false;
        this.quietForge(act);
      }
    }
  }

  /**
   * A press the anvil's redraw took from under the pointer (HOR-9560): the Forge's controls are drawn anew on each
   * redraw, Temper's guard ending half a second after its answer (quietForge) and the server's answers online
   * (Game.ts onlineRedraw) among them. A click whose press went down on a control and came up on the one drawn in its
   * place never reaches either, as the browser clicks only where both ends land: Undo's Confirm, made just as the anvil
   * was drawn again, did nothing, and the next temper took the line the player meant to keep (500+ essences lost).
   * Its release on the new control of the same service presses it once, as its click would have; a press the old control
   * still holds clicks as ever. Through forgeTry, so the guards hold it as they hold a click (HOR-8683, HOR-9098).
   */
  private forgePointer(phase: 'down' | 'up', target: EventTarget | null, button: number) {
    const control = (target as Element | null)?.closest?.('[data-act]') ?? null;
    const act = control && this.forgeControls.includes(control as HTMLElement) ? ((control as HTMLElement).dataset.act as ForgeAct) : null;
    if (phase === 'down') {
      this.forgeDown = button === 0 && control && act ? { act, node: control } : null;
      return;
    }
    const down = this.forgeDown;
    this.forgeDown = null;
    if (button !== 0 || !down || !control || act !== down.act || control === down.node || down.node.isConnected) return;
    this.hud.hideHover();
    this.forgePresses[act]?.();
  }

  /** Whether `act`'s button does nothing now: a try is out, or its guard (FORGE_QUIET_MS) runs. Drawn greyed. */
  private forgeHeld(act: ForgeAct) {
    return this.forging || (act === this.forgeQuietAct && performance.now() < this.forgeQuietUntil);
  }

  /**
   * `act`'s button ignores a press for FORGE_QUIET_MS (HOR-8683), greyed meanwhile so the player sees why (HOR-9061:
   * drawn lit, a press then did nothing, and players pressed again and again); the anvil drawn again, lit, as the guard
   * ends. The other services take a press meanwhile, and Undo and Clean are never held (HOR-9098, FORGE_UNHELD).
   */
  private quietForge(act: ForgeAct) {
    if (FORGE_UNHELD.has(act)) return;
    this.forgeQuietAct = act;
    this.forgeQuietUntil = performance.now() + FORGE_QUIET_MS;
    for (const control of this.forgeControls) if (control.dataset.act === act) control.classList.add('greyed');
    clearTimeout(this.forgeQuietTimer);
    this.forgeQuietTimer = window.setTimeout(() => {
      if (this.forgeShows && this.shown) this.render(...this.shown);
    }, FORGE_QUIET_MS);
  }

  /** No second press waited for any more; Undo's stone drawn with its name again (`redraw`) where it read Confirm. */
  private disarmForge(redraw = true) {
    const was = this.forgeArmed;
    this.forgeArmed = null;
    clearTimeout(this.forgeArmTimer);
    if (redraw && was?.act === 'undo' && this.forgeShows && this.shown) this.render(...this.shown);
  }

  /** `text` over the anvil in `color`, `under` in grey under it, for a few seconds, or till the next press when it `stays`. */
  private forgeSay(text: string, color: TextColor = 'red', stays = false, under = '') {
    this.info = text;
    this.infoColor = color;
    this.infoUnder = under;
    this.printForgeInfo();
    clearTimeout(this.infoTimer);
    if (stays) return;
    this.infoTimer = window.setTimeout(() => {
      this.info = '';
      this.infoUnder = '';
      this.printForgeInfo();
    }, INFO_MS);
  }

  private lines(ware: WareView, armed: boolean): HoverLine[] {
    if (ware.item) {
      // D2's item box, as in the inventory (its per-level lines at the hero's level, HOR-2151), then her price.
      const info = describeItem(ware.item, ware.cls, ware.level);
      const lines: HoverLine[] = [
        { text: trItem(info.name, ware.item.rarity, ware.item.base), color: ITEM_COLORS[ware.item.rarity] },
        ...(info.base ? [{ text: trItem(info.base), color: ware.item.rarity === 'runeword' ? ('grey' as const) : ITEM_COLORS[ware.item.rarity] }] : []),
        // Whether the Uniques tab keeps one already (HOR-3143), under the name and base.
        ...(ware.collection ? [{ text: ware.collection.text, color: collectionTone(ware.collection).color }] : []),
        ...info.lines.map((line) => wareLine(line, rangesShown())),
        // One she sold back on her panel, no play giving it (HOR-2926): why, in red.
        ...[faultLine(ware.item)].flatMap((line): HoverLine[] => (line ? [{ text: line, color: 'red' }] : [])),
        // Who sold it, bought back where no hero is trading (HOR-261); or her Imbue's word (HOR-380).
        ...(ware.describe ? [{ text: ware.describe, color: ware.imbue ? ('gold' as const) : ('grey' as const) }] : []),
        { text: `Cost: ${wholeNumber(ware.cost)}`, color: ware.canBuy ? 'white' : 'red' },
      ];
      if (ware.refusal) lines.push({ text: ware.refusal, color: 'red' });
      else if (armed && ware.canBuy) lines.push({ text: this.text.tapAgain, color: 'grey' });
      // The bulk press (HOR-8452): a mouse's at once, a finger's with the tap that shows the box.
      if (this.page === 'gamble' && ware.canBuy && (!TOUCH || armed)) lines.push({ text: TOUCH ? GAMBLE_ALL.touch : GAMBLE_ALL.mouse, color: 'grey' });
      if (armed && asksCompare(ware.item, this.hud.hoverNode)) lines.push({ text: TAP_TO_COMPARE, color: 'grey' });
      return lines;
    }
    if (ware.potion) {
      // One of Akara's potions (HOR-3298): D2's white name, what it does in blue, her notes in grey, then her price.
      const lines: HoverLine[] = [
        { text: ware.name, color: 'white' },
        ...ware.describe.split('\n').map((text): HoverLine => ({ text, color: 'blue' })),
        ...(ware.note ? ware.note.split('\n').map((text): HoverLine => ({ text, color: 'grey' })) : []),
        ...(ware.potion.bought ? [{ text: `${BOUGHT_LABEL}: ${ware.potion.bought}`, color: 'gold' as const }] : []),
        { text: `Cost: ${wholeNumber(ware.cost)}`, color: ware.canBuy ? 'white' : 'red' },
      ];
      if (ware.refusal) lines.push({ text: ware.refusal, color: 'red' });
      else if (armed && ware.canBuy) lines.push({ text: this.text.tapAgain, color: 'grey' });
      return lines;
    }
    const maxed = rankMaxed(ware);
    const endless = endlessLines(ware);
    const lines: HoverLine[] = [
      { text: ware.name, color: 'gold' },
      { text: `Rank ${rankText(ware)}`, color: 'white' },
      // Past the maximum, the whole bonus first (HOR-2072): the extra ranks' share alone read as the bonus falling.
      ...endlessSection('In all:', endless.whole),
      { text: ware.describe, color: 'blue' },
      ...(ware.note ? [{ text: ware.note, color: 'grey' as const }] : []),
      // Past the maximum (HOR-380), as D2's skill boxes give the current and next level: what those ranks give, and the next.
      ...endlessSection(`Past rank ${ware.maxRank}:`, endless.total),
      ...endlessSection('Next rank:', endless.next),
    ];
    if (maxed) lines.push({ text: 'Maxed', color: 'grey' });
    else {
      lines.push({ text: `Cost: ${wholeNumber(ware.cost)}`, color: ware.canBuy ? 'white' : 'red' });
      // QoL suite #11: exact bulk costs for +5, +10 and Max (N) on a rank ware.
      const bulk = (ware as RankWareView).bulk;
      if (bulk) {
        if (bulk.five.count > 0) lines.push({ text: `+${bulk.five.count}: ${wholeNumber(bulk.five.cost)} gold`, color: 'grey' });
        if (bulk.ten.count > 0) lines.push({ text: `+${bulk.ten.count}: ${wholeNumber(bulk.ten.cost)} gold`, color: 'grey' });
        if (bulk.max.count > 0) lines.push({ text: `Max (${bulk.max.count}): ${wholeNumber(bulk.max.cost)} gold`, color: 'grey' });
        if (!TOUCH) lines.push({ text: 'Ctrl-click: 5 · Shift-click: 10 · Ctrl+Shift-click: Max', color: 'grey' });
      }
      // Why it can't be had, gold aside.
      if (ware.refusal) lines.push({ text: ware.refusal, color: 'red' });
      else if (armed && ware.canBuy) lines.push({ text: this.text.tapAgain, color: 'grey' });
    }
    return lines;
  }

  /** One of the store's 32×32 buttons in its socket, pressed while held, with a D2 hover box. */
  private button(x: number, frame: number, lines: () => HoverLine[]) {
    const files = this.ui.manifest.storeButtons ?? [];
    const button = document.createElement('button');
    button.className = 'store-button';
    button.style.left = `${x}px`;
    button.style.top = `${SOCKET_Y}px`;
    button.style.setProperty('--up', url(files[frame]));
    button.style.setProperty('--down', url(files[frame + 1] ?? files[frame]));
    this.hud.hover(button, lines);
    return button;
  }
}

/**
 * A ware's item line in its box, D2's colour for it, and with `ranges` (HOR-3192: Alt held or Options' STAT RANGES on)
 * what it could roll after it in grey, as the inventory's box draws it (character.ts withRange). Two parts, so each is
 * translated on its own: written as one line, "+58% Enhanced Defense [40-60]" matched nothing in Korean's table and
 * printed in English (HOR-5317).
 */
export function wareLine(line: ItemLine, ranges: boolean): HoverLine {
  const color: TextColor = line.unusable ? 'red' : line.inert ? 'grey' : line.tone === 'set' ? 'green' : line.tone === 'gold' ? 'gold' : line.implicit ? 'white' : 'blue';
  if (!ranges || !line.range) return { text: line.text, color };
  return { text: `${line.text} ${line.range}`, color, parts: [{ text: line.text, color }, { text: line.range, color: 'grey' }] };
}

/** A heading in white and its lines in blue, as D2's skill boxes write "Next Level:"; nothing without lines. */
function endlessSection(heading: string, lines: string[]): HoverLine[] {
  return lines.length ? [{ text: heading, color: 'white' }, ...lines.map((text): HoverLine => ({ text, color: 'blue' }))] : [];
}

/** A ware's size on the grid: gear its D2 inventory size, an upgrade its icon's at D2's 28px per cell. */
/** Her gear for sale, which gives way when the page is full; her ranks and her imbue never do (HOR-2537). */
const isStock = (ware: WareView) => !!ware.item && !ware.imbue;

/** Each ware's place on a store page: her ranks and imbue are laid out first, then her stock, in the order listed. */
export function storeSpots(page: WareView[]) {
  const order = page.map((_, i) => i).sort((a, b) => Number(isStock(page[a])) - Number(isStock(page[b])));
  const packed = packRows(order.map((i) => cells(page[i])));
  const spots = new Array<ReturnType<typeof packRows>[number]>(page.length).fill(null);
  order.forEach((i, k) => (spots[i] = packed[k]));
  return spots;
}

/**
 * The stock that fits her page beside `fixed` (her ranks and imbue), in order (HOR-2537): with 22 ranks and a Hell
 * hero's stock, the page ran out and her imbue wasn't drawn. The rest stays in her stock for when room frees up.
 */
export function fitStock(fixed: WareView[], stock: WareView[]) {
  const spots = packRows([...fixed, ...stock].map((ware) => cells(ware)));
  return stock.filter((_, i) => spots[fixed.length + i] !== null);
}

function cells(ware: WareView): [number, number] {
  if (ware.item) return itemSize(ware.item);
  return ware.icon ? [Math.max(1, Math.round(ware.icon.width / 28)), Math.max(1, Math.round(ware.icon.height / 28))] : [1, 1];
}

/** Where an item `cells` tall starts on the anvil, centred in its slot as renderForge places it. */
export function forgeItemTop(cells: number): number {
  return FORGE_ITEM_TOP + Math.max(0, (FORGE_SLOT[3] - cells * STORE_GRID.cell) / 2);
}

/**
 * Where the Forge's word goes under the rows over the anvil ending at `textBottom` (HOR-9224), and which of `heights`
 * (each way to print it and its grey line, largest fonts first) it takes: the first that ends above the anvil, as it
 * always did, else above its slot, else above its item (starting at `itemTop`), else the smallest. In FORGE_INFO's box,
 * centred as it always was, where it fits there; else from FORGE_INFO's top, or higher, up to just under the rows, as
 * it takes to end there.
 */
export function forgeWordPlace(textBottom: number, heights: readonly number[], itemTop = FORGE_ITEM_TOP): { top: number; height: number; pick: number } {
  const under = textBottom + FORGE_WORD_GAP;
  const end = [FORGE_PANEL[1], FORGE_ITEM_TOP, itemTop].find((y) => heights.some((h) => under + h <= y)) ?? itemTop;
  const fits = heights.findIndex((h) => under + h <= end);
  const pick = fits >= 0 ? fits : heights.indexOf(Math.min(...heights));
  const height = heights[pick];
  const from = Math.max(FORGE_INFO[1], under);
  const boxEnd = FORGE_INFO[1] + FORGE_INFO[3];
  if (from + height <= boxEnd) return { top: from, height: boxEnd - from, pick };
  return { top: Math.max(under, Math.min(from, end - height)), height, pick };
}

/** How tall `node` draws: a canvas's own height, a row's tallest canvas; nothing for the plain text without D2's fonts. */
function drawnHeight(node: Element): number {
  const height = (node as Partial<HTMLCanvasElement>).height;
  return typeof height === 'number' ? height : Math.max(0, ...Array.from(node.children, drawnHeight));
}

function place(node: HTMLElement, [x, y, width, height]: Rect) {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
}

function url(file: string | undefined) {
  return file ? `url("${new URL(asset(file), location.href).href}")` : 'none';
}

function div(className: string) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}
