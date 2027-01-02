// An action as the game sends it to the server (HOR-7088), read strictly before any step sees it: every field of its
// kind, each of the type and range the game's own lists allow, and nothing else. The server applies only what this
// gives back (online/src/saves.ts), so a request can never hand a step a value no screen sends (an `__proto__` grid, a
// cell off the grid, an id that isn't a string). Shared with the game, which checks its own before sending.
import type { ClassName } from '../classes/kit.ts';
import { warlockInstalled } from '../classes/warlockInstalled.ts';
import { AKARA_POTIONS } from '../akaraWares.ts';
import { MERC_TYPES } from '../hire.ts';
import { STASH_PAGES, STASH_TABS, type Cell, type GridName, type Origin } from '../itemGrid.ts';
import type { EquipSlot } from '../items.ts';
import { oddLootValues, readLootFilter } from '../lootFilter.ts';
import { MAX_BULK_RANKS, POWER_UP_IDS } from '../meta.ts';
import { isGearOwner } from '../paperDoll.ts';
import type { ActionBody, ActionKind } from '../saveActions.ts';
import { CARD_COUNT, type CraftStep } from '../craft.ts';
import { ATTRIBUTES } from '../upgrades.ts';
import { DIFFICULTIES } from '../difficulty.ts';
import { FORGE_ACTS } from '../../leaderboard/forge.ts';
import { GEAR_SETS } from '../gearSets.ts';
import { readPage, WISHES } from '../christmasLetter.ts';

// The classes this game has (HOR-4429): the Warlock only in a game with the Warlock, so the classic rules' reader names
// no action of the Warlock's, which their tables can't apply (the whole-feature check: Charsi's stock threw).
const CLASS_LIST: readonly ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', ...(warlockInstalled ? (['warlock'] as const) : [])];
const SLOTS: readonly EquipSlot[] = ['weapon', 'head', 'amulet', 'shield', 'body', 'gloves', 'ring1', 'ring2', 'belt', 'boots'];
const GRIDS: readonly GridName[] = ['inventory', 'charms', ...STASH_TABS];
/** The two sort modes gridSort.ts allows (SortMode). */
const SORT_MODES = ['sort', 'compact'] as const;
/** An item's save id: the game's are 16 characters; older saves' a little longer. */
const ITEM_ID = /^[A-Za-z0-9._:-]{1,40}$/;
/** The largest grid a cell can lie on (a stash tab, 10×10) and a socket's index. */
const CELL_MOST = 16;
const SOCKET_MOST = 6;
/** Where a weapon swap is asked from (weaponSwap.ts SwapFrom). */
const SWAP_FROM = ['world', 'character', 'stash'] as const;
/** A skill's id or a Skill Modifier option's, as the game's lists name them. */
const MOD_KEY = /^[A-Za-z0-9_-]{1,40}$/;
/** A temper line's key (leaderboard/forge.ts temperLines): `s` (a D2 stat's) or `m` (a mod's), then its place. */
const LINE_KEY = /^[sm]\d{1,3}$/;

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const int = (v: unknown, least: number, most: number): v is number => Number.isInteger(v) && (v as number) >= least && (v as number) <= most;
const id = (v: unknown): v is string => typeof v === 'string' && ITEM_ID.test(v);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';

function cell(v: unknown): Cell | null {
  return isRecord(v) && int(v.x, 0, CELL_MOST) && int(v.y, 0, CELL_MOST) ? { x: v.x, y: v.y } : null;
}

function origin(v: unknown): Origin | null {
  if (!isRecord(v)) return null;
  if (v.uniques === true) return { uniques: true };
  if ('slot' in v) {
    if (!oneOf(SLOTS, v.slot)) return null;
    if (v.owner === undefined) return { slot: v.slot };
    return isGearOwner(v.owner) ? { slot: v.slot, owner: v.owner } : null;
  }
  const at = cell(v);
  return at && oneOf(GRIDS, v.grid) ? { grid: v.grid, ...at } : null;
}

/** Each kind's fields, read: the body, or null where one is missing or wrong. */
const READERS: { [K in ActionKind]: (v: Raw) => Extract<ActionBody, { kind: K }> | null } = {
  pickUp: (v) => {
    const from = origin(v.from);
    return oneOf(CLASS_LIST, v.cls) && id(v.item) && from ? { kind: 'pickUp', cls: v.cls, item: v.item, from } : null;
  },
  putDown: (v) => {
    const at = cell(v.cell);
    if (!oneOf(CLASS_LIST, v.cls) || !oneOf(GRIDS, v.grid) || !at) return null;
    if (v.socket !== undefined && !int(v.socket, 0, SOCKET_MOST)) return null;
    return { kind: 'putDown', cls: v.cls, grid: v.grid, cell: at, ...(v.socket !== undefined && { socket: v.socket as number }) };
  },
  wear: (v) => {
    if (!oneOf(CLASS_LIST, v.cls) || !isGearOwner(v.owner) || !oneOf(SLOTS, v.slot)) return null;
    if (v.socket !== undefined && !int(v.socket, 0, SOCKET_MOST)) return null;
    return { kind: 'wear', cls: v.cls, owner: v.owner, slot: v.slot, ...(v.socket !== undefined && { socket: v.socket as number }) };
  },
  equip: (v) => {
    if (!oneOf(CLASS_LIST, v.cls) || !isGearOwner(v.owner) || !id(v.item) || !bool(v.stash)) return null;
    if (v.slot !== undefined && !oneOf(SLOTS, v.slot)) return null;
    return { kind: 'equip', cls: v.cls, owner: v.owner, item: v.item, stash: v.stash, ...(v.slot !== undefined && { slot: v.slot as EquipSlot }) };
  },
  unequip: (v) => (oneOf(CLASS_LIST, v.cls) && isGearOwner(v.owner) && oneOf(SLOTS, v.slot) ? { kind: 'unequip', cls: v.cls, owner: v.owner, slot: v.slot } : null),
  moveCharm: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) && bool(v.stash) ? { kind: 'moveCharm', cls: v.cls, item: v.item, stash: v.stash } : null),
  toStash: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) && oneOf(STASH_PAGES, v.page) ? { kind: 'toStash', cls: v.cls, item: v.item, page: v.page } : null),
  fromStash: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'fromStash', cls: v.cls, item: v.item } : null),
  moveHeld: (v) => (oneOf(CLASS_LIST, v.cls) && oneOf(STASH_PAGES, v.page) ? { kind: 'moveHeld', cls: v.cls, page: v.page } : null),
  keepHeld: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'keepHeld', cls: v.cls } : null),
  swapTwin: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'swapTwin', cls: v.cls, item: v.item } : null),
  collectAll: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'collectAll', cls: v.cls } : null),
  collectGems: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'collectGems', cls: v.cls } : null),
  sortGrid: (v) =>
    oneOf(CLASS_LIST, v.cls) && oneOf(GRIDS, v.grid) && oneOf(SORT_MODES, v.mode)
      ? { kind: 'sortGrid', cls: v.cls, grid: v.grid, mode: v.mode }
      : null,
  liftToUse: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) && bool(v.stash) ? { kind: 'liftToUse', cls: v.cls, item: v.item, stash: v.stash } : null),
  putBack: () => ({ kind: 'putBack' }),
  discardHeld: () => ({ kind: 'discardHeld' }),
  shopShown: (v) =>
    oneOf(CLASS_LIST, v.cls) && bool(v.stock) && bool(v.imbue) && bool(v.gamble) && bool(v.akara)
      ? { kind: 'shopShown', cls: v.cls, stock: v.stock, imbue: v.imbue, gamble: v.gamble, akara: v.akara }
      : null,
  buyRank: (v) => {
    if (!oneOf(POWER_UP_IDS, v.id)) return null;
    if (v.count !== undefined && !int(v.count, 1, MAX_BULK_RANKS)) return null;
    return { kind: 'buyRank', id: v.id, ...(typeof v.count === 'number' && v.count !== 1 && { count: v.count }) };
  },
  buyStock: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'buyStock', cls: v.cls, item: v.item } : null),
  buyAkara: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'buyAkara', cls: v.cls, item: v.item } : null),
  buyPotion: (v) => (oneOf(CLASS_LIST, v.cls) && oneOf(AKARA_POTIONS, v.potion) ? { kind: 'buyPotion', cls: v.cls, potion: v.potion } : null),
  buyBack: (v) => ((v.buyer === null || oneOf(CLASS_LIST, v.buyer)) && id(v.item) ? { kind: 'buyBack', buyer: v.buyer as ClassName | null, item: v.item } : null),
  sell: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'sell', cls: v.cls, item: v.item } : null),
  sellHeld: () => ({ kind: 'sellHeld' }),
  gamble: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'gamble', cls: v.cls, item: v.item } : null),
  rerollGamble: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'rerollGamble', cls: v.cls } : null),
  imbue: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'imbue', cls: v.cls } : null),
  spendPoints: (v) => (oneOf(CLASS_LIST, v.cls) && oneOf(ATTRIBUTES, v.attribute) && int(v.n, 1, 1000) ? { kind: 'spendPoints', cls: v.cls, attribute: v.attribute, n: v.n } : null),
  akaraReset: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'akaraReset', cls: v.cls } : null),
  akaraStats: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'akaraStats', cls: v.cls } : null),
  akaraRestart: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'akaraRestart', cls: v.cls } : null),
  akaraSwap: (v) => (oneOf(CLASS_LIST, v.cls) && int(v.index, 0, 64) ? { kind: 'akaraSwap', cls: v.cls, index: v.index } : null),
  cainHandOver: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'cainHandOver', cls: v.cls } : null),
  // The camp's own changes (HOR-7599).
  akaraSearch: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'akaraSearch', cls: v.cls } : null),
  // A click on the I or II tab says `button` (HOR-8180), W says nothing.
  swapWeapons: (v) =>
    oneOf(CLASS_LIST, v.cls) && oneOf(SWAP_FROM, v.from) && (v.button === undefined || v.button === true)
      ? { kind: 'swapWeapons', cls: v.cls, from: v.from, ...(v.button === true && { button: true as const }) }
      : null,
  useQuest: (v) => {
    if (!oneOf(CLASS_LIST, v.cls) || !id(v.item)) return null;
    if (v.choice !== undefined && !int(v.choice, 1, 3) && !oneOf(ATTRIBUTES, v.choice)) return null;
    return { kind: 'useQuest', cls: v.cls, item: v.item, ...(v.choice !== undefined && { choice: v.choice as number | (typeof ATTRIBUTES)[number] }) };
  },
  useToken: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'useToken', cls: v.cls, item: v.item } : null),
  readCodex: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) ? { kind: 'readCodex', cls: v.cls, item: v.item } : null),
  setSkillMod: (v) =>
    oneOf(CLASS_LIST, v.cls) && typeof v.skill === 'string' && MOD_KEY.test(v.skill) && (v.option === null || (typeof v.option === 'string' && MOD_KEY.test(v.option)))
      ? { kind: 'setSkillMod', cls: v.cls, skill: v.skill, option: v.option as string | null }
      : null,
  wearWings: (v) => (oneOf(CLASS_LIST, v.cls) && bool(v.on) ? { kind: 'wearWings', cls: v.cls, on: v.on } : null),
  // The Stolen Presents (HOR-9089).
  christmasTree: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'christmasTree', cls: v.cls } : null),
  christmasGift: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'christmasGift', cls: v.cls } : null),
  // The letter to Diablo (HOR-9204): the wish, and only what it picks (a skiller's tree; a temper's item and line key).
  christmasLetter: (v) => {
    if (!oneOf(CLASS_LIST, v.cls) || !oneOf(WISHES, v.wish)) return null;
    const keys = Object.keys(v).filter((k) => k !== 'kind' && k !== 'cls' && k !== 'wish');
    if (v.wish === 'skiller') return keys.length === 1 && readPage(v.page) ? { kind: 'christmasLetter', cls: v.cls, wish: v.wish, page: readPage(v.page)! } : null;
    if (v.wish === 'temper') return keys.length === 2 && id(v.item) && typeof v.line === 'string' && LINE_KEY.test(v.line) ? { kind: 'christmasLetter', cls: v.cls, wish: v.wish, item: v.item, line: v.line } : null;
    return keys.length === 0 ? { kind: 'christmasLetter', cls: v.cls, wish: v.wish } : null;
  },
  // Akara's re-draft (HOR-7599): a card's place in the hand shown (3 at most, a few more allowed), never the card.
  redraftOpen: (v) =>
    oneOf(CLASS_LIST, v.cls) && bool(v.onRun) && (v.bound === null || oneOf(DIFFICULTIES, v.bound)) ? { kind: 'redraftOpen', cls: v.cls, onRun: v.onRun, bound: v.bound as (typeof DIFFICULTIES)[number] | null } : null,
  redraftPick: (v) => (oneOf(CLASS_LIST, v.cls) && int(v.index, 0, 8) ? { kind: 'redraftPick', cls: v.cls, index: v.index } : null),
  redraftBanish: (v) => (oneOf(CLASS_LIST, v.cls) && int(v.index, 0, 8) ? { kind: 'redraftBanish', cls: v.cls, index: v.index } : null),
  redraftReroll: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'redraftReroll', cls: v.cls } : null),
  redraftSkip: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'redraftSkip', cls: v.cls } : null),
  redraftDone: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'redraftDone', cls: v.cls } : null),
  hire: (v) => (oneOf(CLASS_LIST, v.cls) && oneOf(MERC_TYPES, v.type) && int(v.name, 0, 255) ? { kind: 'hire', cls: v.cls, type: v.type, name: v.name } : null),
  takeBack: (v) => (oneOf(CLASS_LIST, v.cls) && oneOf(MERC_TYPES, v.type) ? { kind: 'takeBack', cls: v.cls, type: v.type } : null),
  resurrectMerc: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'resurrectMerc', cls: v.cls } : null),
  mercPick: (v) =>
    oneOf(CLASS_LIST, v.cls) && int(v.slot, 0, 16) && typeof v.pick === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v.pick)
      ? { kind: 'mercPick', cls: v.cls, slot: v.slot, pick: v.pick }
      : null,
  // The lines as the game reads a save's (unknown lines and values dropped); none set away is the filter cleared.
  lootFilter: (v) => (isRecord(v.filter) ? { kind: 'lootFilter', filter: readLootFilter(v.filter) ?? {} } : null),
  // A Forge try names the item and the service, never what it did: the server rolls that (HOR-7092).
  forge: (v) => (oneOf(CLASS_LIST, v.cls) && id(v.item) && oneOf(FORGE_ACTS, v.act) ? { kind: 'forge', cls: v.cls, item: v.item, act: v.act } : null),
  // The essences owed back (HOR-7782): the class alone; how many is the server's save's to say.
  forgeRefund: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'forgeRefund', cls: v.cls } : null),
  // Tools of the Trade (HOR-8111): the class, and a step's kind and card (0-2): what a card is, the server deals.
  craftOpen: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'craftOpen', cls: v.cls } : null),
  craftStep: (v) => {
    if (!oneOf(CLASS_LIST, v.cls) || !isRecord(v.step)) return null;
    const step = readCraftStep(v.step);
    return step ? { kind: 'craftStep', cls: v.cls, step } : null;
  },
  craftClaim: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'craftClaim', cls: v.cls } : null),
  craftRefused: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'craftRefused', cls: v.cls } : null),
  // A gear set (HOR-8608): the hero and the set's place alone; what it holds is the save's.
  saveGearSet: (v) => (oneOf(CLASS_LIST, v.cls) && int(v.index, 0, GEAR_SETS - 1) ? { kind: 'saveGearSet', cls: v.cls, index: v.index } : null),
  wearGearSet: (v) => (oneOf(CLASS_LIST, v.cls) && int(v.index, 0, GEAR_SETS - 1) ? { kind: 'wearGearSet', cls: v.cls, index: v.index } : null),
  // Akara's restore (HOR-7957): the hero alone; the build is the one the server's save keeps.
  restoreBuild: (v) => (oneOf(CLASS_LIST, v.cls) ? { kind: 'restoreBuild', cls: v.cls } : null),
};

/**
 * A craft's step read strictly (craft.ts CraftStep): a pick or a raise of a card dealt (0 to CARD_COUNT - 1), a reroll,
 * the leave. HOR-8813: read as 0-2 after HOR-8682 dealt four cards, so the fourth was refused before it was sent.
 */
export function readCraftStep(v: Raw): CraftStep | null {
  if (v.kind === 'reroll' || v.kind === 'leave') return Object.keys(v).length === 1 ? { kind: v.kind } : null;
  if ((v.kind === 'pick' || v.kind === 'raise') && int(v.card, 0, CARD_COUNT - 1) && Object.keys(v).length === 2) return { kind: v.kind, card: v.card };
  return null;
}

/** The kinds an action may be. */
export const ACTION_KINDS = Object.keys(READERS) as ActionKind[];

/**
 * What an action as sent says that no build of ours ever makes (HOR-8389: a modified client's), as words for the
 * owner; empty for one of ours. Its read (`readAction`) drops them as nothing, so the action goes on all the same.
 */
export function oddValues(raw: unknown): string[] {
  if (!isRecord(raw) || raw.kind !== 'lootFilter') return [];
  return oddLootValues(raw.filter).map((v) => `lootFilter ${v}`);
}

/** `raw` as the action it says it is, read strictly; null where it isn't one. */
export function readAction(raw: unknown): ActionBody | null {
  if (!isRecord(raw) || typeof raw.kind !== 'string' || !Object.hasOwn(READERS, raw.kind)) return null;
  return (READERS[raw.kind as ActionKind] as (v: Raw) => ActionBody | null)(raw);
}
