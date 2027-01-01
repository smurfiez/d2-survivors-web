// The LOOT FILTER (HOR-1641): what happens to the gear the hero walks onto, by its rarity, its kind and whether it's her
// class's, one action a line: PICK UP (D2's own), KEEP (picked up whatever another line says, HOR-3153), HIDDEN (left on
// the floor, its name never shown, never picked up, a click on it too, HOR-9428), SELL (to Charsi at once for her price, AUTO SELL's path, HOR-1265,
// her Buy Back page the undo) or HIDE AND SELL (HOR-6683: not drawn on the floor at all, and sold as SELL sells when
// walked onto or clicked, never taken into a cell). D2 1.14 has no filter; the genre and every D2 community do, and a
// survivors run walks over far more drops than D2's, so a few toggles in D2's look, not a rules language. Where two
// lines name a drop, KEEP wins, and otherwise the strictest: HIDDEN over HIDE AND SELL over SELL over PICK UP. The community's filters let a kept line win the same
// way, so "sell rares but keep rare amulets" is two lines. A unique or a set item only by IN MY COLLECTION, and only one
// already kept in the stash's Uniques tab (HOR-3090, HOR-3143), which has a fifth action, BETTER ONLY (HOR-3339):
// it picks up a twin that rolls higher than the kept copy on a stat and lower on none (HOR-7120) and sells the rest. A runeword the same, by RUNEWORDS (HOR-4455),
// at PICK UP until set: it drops on a random base, so its twin is worth a look. Each of the two has an ETHEREAL ONLY switch
// under it (HOR-6684; on the panel ETHEREAL UNIQUES and ETHEREAL RUNEWORDS, HOR-6787): on, the line's action takes only the non-ethereal twins, and an ethereal one is always picked up,
// the chase drop kept while the rest is cleared. A kept card on the Uniques tab overrides both lines for its item (HOR-5272,
// HOR-9330): KEEP picks up every copy, SELL sells every twin, ethereal too. Never a quest item or Wirt's Leg, nor gear
// the hero dropped herself (pickups.ts asks only for the rest; the Standard of Heroes, with its place on the Uniques tab,
// goes by IN MY COLLECTION as a unique, HOR-8678), but the Horadric Codex by its own line, CODEX (HOR-4323:
// about 14 players whose every hero had read all ten asked to stop carrying them to Charsi), at PICK UP, HIDDEN, SELL or HIDE AND SELL. There are no normal drops (every drop is at
// least magic, pickups.ts dropItem) and no runes, so no lines for them. A charm (HOR-1367) goes by the same rule,
// its line CHARMS at KEEP until the player sets it, so SELL MAGIC or MY CLASS ONLY never sells a skiller for another hero
// unasked; a jewel (HOR-4663) by JEWELS, at KEEP the same way. Larzuk's Essence is always picked up, as a quest item. Kept on the save (Save.lootFilter), each save its own, and a save code carries it; an AUTO SELL setting from
// before it becomes its SELL lines (fromAutoSell). Pure, for the tests: Game.ts acts, and lootFilterScreen.ts sets it.
// Types only from items.ts, so Options doesn't load the item tables.
import type { GearType, Item } from './items.ts';

/**
 * What the filter does with a drop: picks it up, leaves it on the floor unnamed, sells it, or leaves it undrawn and
 * sells it when the hero walks onto it or clicks where it lies (HOR-6683, 'hidesell').
 */
export type LootAction = 'pick' | 'hide' | 'sell' | 'hidesell';

/**
 * What a line says: a drop's action, or KEEP, which picks up what it names over another line's HIDDEN or SELL (HOR-3153),
 * or IN MY COLLECTION's BETTER ONLY (HOR-3339), which picks up a twin that rolls higher than the kept copy on one of its
 * ranged stats and lower on none (uniquesTab.ts keepsTwin, HOR-7120) and sells every other.
 */
export type LineAction = LootAction | 'keep' | 'better';

/**
 * A line of the filter: magic or rare gear; a unique or a set item of which one is already kept in the stash's Uniques
 * tab (IN MY COLLECTION, HOR-3143, uniquesTab.ts keptOne); gear that isn't the hero's class's (items.ts suitsClass:
 * another class's base, a weapon kind her class doesn't wield, or another class's skills on it); one kind of gear; or
 * charms. A runeword already kept goes by RUNEWORDS alone (HOR-4455).
 */
export type LootRule = 'magic' | 'rare' | 'collected' | 'runeword' | 'other' | Exclude<GearType, 'essence'> | 'codex';

/**
 * The curated affix rules of the LOOT FILTER (QoL #13): an item that rolls one is always picked up, whatever its
 * lines say. Each is a short, bounded check over the item's mods, worked out without loading the item tables.
 */
export type AffixRuleId = 'skills2' | 'fcr20' | 'frw30' | 'allRes10' | 'skiller' | 'casterJewel' | 'iasEdJewel' | 'mf30';

/** The eight affix rules in the panel's order. */
export const AFFIX_RULES: readonly AffixRuleId[] = ['skills2', 'fcr20', 'frw30', 'allRes10', 'skiller', 'casterJewel', 'iasEdJewel', 'mf30'];

/** Each affix rule's name on the panel. */
export const AFFIX_RULE_NAMES: Record<AffixRuleId, string> = {
  skills2: 'SKILLS +2',
  fcr20: 'FCR 20',
  frw30: 'FRW 30',
  allRes10: 'RESISTANCES 10',
  skiller: 'SKILLER CHARMS',
  casterJewel: 'CASTER JEWELS',
  iasEdJewel: 'IAS AND ED JEWELS',
  mf30: 'MAGIC FIND 30',
};

/** What each affix rule picks up, one line on the panel. */
export const AFFIX_RULE_HINTS: Record<AffixRuleId, string> = {
  skills2: 'Picks up any item with +2 to all skills, a class or a tree',
  fcr20: 'Picks up any item with 20% or more Faster Cast Rate',
  frw30: 'Picks up any item with 30% or more Faster Run/Walk',
  allRes10: 'Picks up any item with 10% or more to every resistance',
  skiller: 'Picks up any charm with +1 or more to a skill tree',
  casterJewel: 'Picks up any jewel with skill damage or lower enemy resistance',
  iasEdJewel: 'Picks up any jewel with 15% attack speed or 30% enhanced damage',
  mf30: 'Picks up any item with 30% or more Better Chance of Getting Magic Items',
};

/** The roll-perfection thresholds BETTER ONLY may keep (QoL #13); off is no key at all. */
export type RollMinOption = 75 | 80 | 85 | 90 | 95 | 100;
export const ROLL_MIN_OPTIONS: readonly RollMinOption[] = [75, 80, 85, 90, 95, 100];

/**
 * The filter: each line that isn't at its default (LINE_DEFAULTS), and what it says instead. Empty: every line at its
 * default, nothing hidden or sold. A save from before KEEP has no CHARMS where the player left it at PICK UP, which no
 * other line could override then, so it reads as KEEP, which does the same now. AFFIX RULES (QoL #13) pick up magic
 * and rare drops rolling them instead of leaving them hidden, never instead of selling them; ROLL MIN keeps a twin at
 * BETTER ONLY from a roll percentage up; ETHEREAL UPGRADE keeps an ethereal twin when the kept copy is not ethereal.
 */
export type LootFilter = Partial<Record<LootRule, LineAction>> & {
  ethOnly?: Partial<Record<EthRule, true>>;
  keepAll?: string[];
  sellAll?: string[];
  chaseJewels?: false;
  affixRules?: AffixRuleId[];
  rollMin?: RollMinOption;
  ethUpgrade?: true;
};

/**
 * The key a unique, a set item or a runeword goes by in KEEP ALL (HOR-5272): its place's on the stash's Uniques tab
 * (uniquesTab.ts slotKey, which tests hold equal), a runeword's set apart as D2 has a unique and a runeword both called
 * Crescent Moon. A runeword's every kind of base at once: the tab's card is one for them all.
 */
export const twinKey = (item: Pick<Item, 'rarity' | 'name'>) => (item.rarity === 'runeword' ? `runeword:${item.name}` : item.name);

/**
 * Whether `filter` keeps every copy of `item` (HOR-5272): its kept card on the Uniques tab is set to KEEP, so IN MY
 * COLLECTION's or RUNEWORDS's HIDDEN, SELL, HIDE AND SELL or BETTER ONLY never takes its twins. Players keep twins of a
 * few items to temper them (+30 on Discord, 26 Nov) and sold the rest of the line's twins.
 */
export const keepsAll = (filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'name'>) => !!filter?.keepAll?.includes(twinKey(item));

/** The most items KEEP ALL holds as read: more than every place on the Uniques tab (about 1,000), so none is lost. */
const MOST_KEEP_ALL = 2000;
/** The longest key read: D2's longest unique or runeword name is about 30 letters. */
const LONGEST_KEY = 64;

/** A KEEP ALL list as kept: each key once, in sorted order, so the game's copy and the server's read alike. */
const keepAllList = (keys: Iterable<string>) => [...new Set(keys)].sort();

/** `filter` with `item`'s twins kept (HOR-5272) or left to its line again: none left leaves no keepAll, as the save keeps it. */
export function withKeepAll(filter: LootFilter, item: Pick<Item, 'rarity' | 'name'>, on: boolean): LootFilter {
  return withTwinChoice(filter, item, on ? 'keep' : 'line');
}

/**
 * Whether `filter` sells every twin of `item` (HOR-9330): its kept card on the Uniques tab is set to SELL, the opposite
 * of KEEP, so the twins are sold whatever IN MY COLLECTION or RUNEWORDS says, ETHEREAL UNIQUES or RUNEWORDS too. A
 * player keeping ethereal uniques sold hundreds of Ethereal Edges by hand (+9 on Discord, 14 Dec; HOR-9330's report).
 */
export const sellsAll = (filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'name'>) => !!filter?.sellAll?.includes(twinKey(item));

/**
 * A kept card's choice on the Uniques tab (HOR-5272, HOR-9330): its line decides (LINE), every copy kept (KEEP), or
 * every twin sold (SELL). One of the three for each item, so a key is never in keepAll and sellAll at once.
 */
export type TwinChoice = 'line' | 'keep' | 'sell';
export const twinChoice = (filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'name'>): TwinChoice => (keepsAll(filter, item) ? 'keep' : sellsAll(filter, item) ? 'sell' : 'line');

/** Whether `item`'s kept card can be set to SELL: never a chase charm (ALWAYS_PICKED, HOR-7178, the owner: "Yes, always pick up"). */
export const sellable = (item: Pick<Item, 'rarity' | 'name'>) => !(item.rarity === 'unique' && ALWAYS_PICKED.has(item.name));

/**
 * A kept card's plain click, or a finger's tap (HOR-5272): KEEP on from its line, and off to the line again from KEEP,
 * as before SELL. From SELL too, so a click never lands on SELL (HOR-9330: a player clicking a KEEP off, out of habit,
 * would have started selling copies).
 */
export const clickedTwinChoice = (filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'name'>): TwinChoice => (twinChoice(filter, item) === 'line' ? 'keep' : 'line');

/**
 * A kept card's right-click, or a finger's long press (HOR-9330), as the stash's gear sets save: SELL on, from its line
 * or KEEP, and off to the line again from SELL. Null for a chase charm, which has no SELL.
 */
export const heldTwinChoice = (filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'name'>): TwinChoice | null =>
  !sellable(item) ? null : twinChoice(filter, item) === 'sell' ? 'line' : 'sell';

/** `filter` with `item`'s twins at `choice`: in keepAll or sellAll alone, or neither; an empty list is left out, as the save keeps it. */
export function withTwinChoice(filter: LootFilter, item: Pick<Item, 'rarity' | 'name'>, choice: TwinChoice): LootFilter {
  return withTwinKey(filter, twinKey(item), choice);
}

/** `filter` with the twins of the item `key` names (twinKey) at `choice`, as withTwinChoice. */
export function withTwinKey(filter: LootFilter, key: string, choice: TwinChoice): LootFilter {
  const keep = keepAllList([...(filter.keepAll ?? []).filter((other) => other !== key), ...(choice === 'keep' ? [key] : [])]);
  const sell = keepAllList([...(filter.sellAll ?? []).filter((other) => other !== key), ...(choice === 'sell' ? [key] : [])]);
  const next = { ...filter };
  if (keep.length) next.keepAll = keep;
  else delete next.keepAll;
  if (sell.length) next.sellAll = sell;
  else delete next.sellAll;
  return next;
}

/**
 * A LOOT FILTER change as a run logs it (HOR-9443), from the filter as it stands (`current`) to `next`: never the whole
 * filter where a little says it. `lootTwin` a kept card's KEEP, SELL or LINE (the item's key and the choice), `lootRules`
 * the lines alone with KEEP and SELL's lists as they stand, `lootFilter` the whole filter otherwise. 15 Dec, live: each
 * KEEP or SELL logged the whole filter, its lists of up to 2,000 names with it, and a screen holding the run piles
 * every command into one turn: ten minutes of marking cards came to a turn past a batch's body, the run's end was
 * refused and her Hardcore hero locked a day. lootCommanded makes `next` again from the same `current`, as a replay does.
 */
export type LootCommand = ['lootFilter', LootFilter] | ['lootRules', LootFilter] | ['lootTwin', string, TwinChoice];
export function lootCommand(current: LootFilter, next: LootFilter): LootCommand {
  const rules = (f: LootFilter): LootFilter => {
    const { keepAll: _k, sellAll: _s, ...rest } = f;
    return rest;
  };
  const same = (a: readonly string[] | undefined, b: readonly string[] | undefined) => (a ?? []).length === (b ?? []).length && (a ?? []).every((k, i) => k === b![i]);
  const sameRules = stableText(rules(current)) === stableText(rules(next));
  if (sameRules) {
    // One key moved between the lists (or off them): a card's press.
    const changed = [...new Set([...(current.keepAll ?? []), ...(current.sellAll ?? []), ...(next.keepAll ?? []), ...(next.sellAll ?? [])])].filter(
      (key) => (current.keepAll ?? []).includes(key) !== (next.keepAll ?? []).includes(key) || (current.sellAll ?? []).includes(key) !== (next.sellAll ?? []).includes(key),
    );
    if (changed.length === 1) {
      const key = changed[0];
      const choice: TwinChoice = next.keepAll?.includes(key) ? 'keep' : next.sellAll?.includes(key) ? 'sell' : 'line';
      if (stableText(withTwinKey(current, key, choice)) === stableText(next)) return ['lootTwin', key, choice];
    }
  }
  if (same(current.keepAll, next.keepAll) && same(current.sellAll, next.sellAll)) return ['lootRules', rules(next)];
  return ['lootFilter', next];
}

/** The filter a logged LOOT FILTER command (lootCommand) sets over `current`; null for one that doesn't read. */
export function lootCommanded(current: LootFilter, call: string, args: readonly unknown[]): LootFilter | null {
  const [a, b] = args;
  if (call === 'lootFilter') return a && typeof a === 'object' && !Array.isArray(a) ? (a as LootFilter) : null;
  if (call === 'lootRules') {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    const { keepAll: _k, sellAll: _s, ...rules } = a as LootFilter;
    return { ...rules, ...(current.keepAll && { keepAll: current.keepAll }), ...(current.sellAll && { sellAll: current.sellAll }) };
  }
  if (call === 'lootTwin') {
    if (typeof a !== 'string' || !a || a.length > LONGEST_KEY || (b !== 'keep' && b !== 'sell' && b !== 'line')) return null;
    return withTwinKey(current, a, b);
  }
  return null;
}

/** JSON with its keys in order, so two filters made in another order compare alike. */
function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableText((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The line that names `item`'s twins: RUNEWORDS for a runeword, IN MY COLLECTION for a unique or a set item. */
export const twinLine = (item: Pick<Item, 'rarity'>): 'runeword' | 'collected' => (item.rarity === 'runeword' ? 'runeword' : 'collected');

/**
 * A kept card's KEEP on the Uniques tab (HOR-5272): its label, the LOOT FILTER's own word, and its box's lines: what the
 * filter does with the copies found, at KEEP and with it off, by the line that names them, and how to switch it.
 */
export const KEEP_ALL_LABEL = 'Keep';
export const KEEP_ALL_ON = 'Every one you find is kept';
export const KEEP_ALL_OFF: Record<'collected' | 'runeword', string> = {
  collected: 'IN MY COLLECTION decides which ones you keep',
  runeword: 'RUNEWORDS decides which ones you keep',
};
export const KEEP_ALL_CLICK = { on: 'Click to keep every one', off: 'Click to let the loot filter decide' };
/** The card's SELL (HOR-9330): its label, the LOOT FILTER's own word, its box's line, and how to set it or clear it with a right-click. */
export const SELL_ALL_LABEL = 'Sell';
export const SELL_ALL_ON = 'Every one you find is sold';
export const SELL_ALL_CLICK = { on: 'Right-click to sell every one', off: 'Right-click to let the loot filter decide' };
/**
 * The card's tag while its line decides (HOR-9429): Filter, in grey. A grey Keep beside a white one read as kept when
 * it meant "not kept by me".
 */
export const FILTER_LABEL = 'Filter';
/** A finger's box on the tag (HOR-9429): the three choices as words, the one set lit, each a tap; SELL seen without a hold. */
export const TWIN_CHOICE_WORDS: Record<TwinChoice, string> = { line: 'FILTER', keep: 'KEEP', sell: 'SELL' };
/** The tag's label for each choice: Filter, Keep, Sell. */
export const TWIN_LABELS: Record<TwinChoice, string> = { line: FILTER_LABEL, keep: KEEP_ALL_LABEL, sell: SELL_ALL_LABEL };
export const TWIN_CHOICE_TAP = 'Tap a word to choose it';

/**
 * The lines with an ETHEREAL ONLY switch (HOR-6684), the two naming the items that can be ethereal (items.ts isEthereal):
 * D2's four always-ethereal uniques by IN MY COLLECTION, and runewords (1 in 20, RUNEWORD_ETHEREAL) by RUNEWORDS.
 */
export type EthRule = 'collected' | 'runeword';
export const ETH_RULES: readonly EthRule[] = ['collected', 'runeword'];

/**
 * The switch's name on each line, under the line it's for, and its two settings, D2's own words for a switch. Each names
 * what it always picks up at ON: one name for both read as a line listed twice (HOR-6787).
 */
export const ETH_ONLY_NAMES: Record<EthRule, string> = { collected: 'ETHEREAL UNIQUES', runeword: 'ETHEREAL RUNEWORDS' };
export const ETH_ONLY_STATES = { on: 'ON', off: 'OFF' } as const;

/** Whether `rule`'s ETHEREAL ONLY is on under `filter`. */
export const ethOnly = (filter: LootFilter, rule: EthRule) => !!filter.ethOnly?.[rule];

/** `filter` with `rule`'s ETHEREAL ONLY `on` or off: off leaves it out, as the save keeps it, and none at all leaves no ethOnly. */
export function withEthOnly(filter: LootFilter, rule: EthRule, on: boolean): LootFilter {
  const lines = { ...filter.ethOnly };
  if (on) lines[rule] = true;
  else delete lines[rule];
  const next = { ...filter };
  if (ETH_RULES.some((line) => lines[line])) next.ethOnly = lines;
  else delete next.ethOnly;
  return next;
}

/** The lines in the panel's order: by rarity, the class's, then the kinds as D2's inventory has them, weapons first. */
export const LOOT_RULES: readonly LootRule[] = ['magic', 'rare', 'collected', 'runeword', 'other', 'weapon', 'shield', 'quiver', 'head', 'body', 'gloves', 'belt', 'boots', 'ring', 'amulet', 'charm', 'jewel', 'codex'];

/** Each line's name, in D2's words for its item types. */
export const RULE_NAMES: Record<LootRule, string> = {
  magic: 'MAGIC ITEMS',
  rare: 'RARE ITEMS',
  collected: 'IN MY COLLECTION',
  runeword: 'RUNEWORDS',
  other: 'NOT FOR MY CLASS',
  weapon: 'WEAPONS',
  shield: 'SHIELDS',
  // HOR-715: Arrows and Bolts.
  quiver: 'QUIVERS',
  head: 'HELMS',
  body: 'BODY ARMOR',
  gloves: 'GLOVES',
  belt: 'BELTS',
  boots: 'BOOTS',
  ring: 'RINGS',
  amulet: 'AMULETS',
  charm: 'CHARMS',
  jewel: 'JEWELS',
  codex: 'HORADRIC CODEX',
};

/** The actions in the order a line steps through them; IN MY COLLECTION's go on to BETTER ONLY (lineActions). */
export const LOOT_ACTIONS: readonly LineAction[] = ['pick', 'keep', 'hide', 'sell', 'hidesell'];

/** HORADRIC CODEX's: no other line names the Codex, so KEEP would say what PICK UP says (HOR-4323). */
const CODEX_ACTIONS: readonly LineAction[] = ['pick', 'hide', 'sell', 'hidesell'];

/**
 * The actions `rule`'s line steps through: IN MY COLLECTION has BETTER ONLY (HOR-3339), last, and so does RUNEWORDS,
 * its twin for runewords (HOR-4455); HORADRIC CODEX no KEEP.
 */
export const lineActions = (rule: LootRule): readonly LineAction[] => (rule === 'collected' || rule === 'runeword' ? [...LOOT_ACTIONS, 'better'] : rule === 'codex' ? CODEX_ACTIONS : LOOT_ACTIONS);

/** The Horadric Codex's code (questItems.ts QUEST_ITEMS.codex), its base: by it alone, as the item tables aren't loaded here. */
export const CODEX_BASE = 'hcx';

/**
 * The Standard of Heroes' code (questItems.ts QUEST_ITEMS.standard): the one quest item with a place on the Uniques tab
 * (HOR-8678, uniquesTab.ts STANDARD_SLOT), so IN MY COLLECTION names its twins as a unique's.
 */
export const STANDARD_BASE = 'std';

/**
 * Each action's word on its line. HIDDEN, not HIDE: ko.json's "Hide" is a rare body armour's name (items.ts), and its keys
 * ignore case. HIDE AND SELL in the presets' words (SELL MAGIC AND RARE), D2's fonts having no use of an ampersand here.
 */
export const ACTION_NAMES: Record<LineAction, string> = { pick: 'PICK UP', keep: 'KEEP', hide: 'HIDDEN', sell: 'SELL', hidesell: 'HIDE AND SELL', better: 'BETTER ONLY' };

/**
 * A line's action until the player sets it: PICK UP, but CHARMS at KEEP (HOR-3153), as no other line hid or sold a charm
 * before it (HOR-1367), and JEWELS the same (HOR-4663).
 */
const LINE_DEFAULTS: Partial<Record<LootRule, LineAction>> = { charm: 'keep', jewel: 'keep' };
const lineDefault = (rule: LootRule): LineAction => LINE_DEFAULTS[rule] ?? 'pick';

/** What a line says under `filter`: its default unless it says otherwise. */
export const ruleAction = (filter: LootFilter, rule: LootRule): LineAction => filter[rule] ?? lineDefault(rule);

/** `filter` with `rule` saying `action`: its default leaves the line out, as the save keeps it. */
export function withRule(filter: LootFilter, rule: LootRule, action: LineAction): LootFilter {
  const next = { ...filter };
  if (action === lineDefault(rule)) delete next[rule];
  else next[rule] = action;
  return next;
}

/** `filter` with `rule` stepped `step` actions on (or back): PICK UP, KEEP, HIDDEN, SELL, HIDE AND SELL (BETTER ONLY) and round again. */
export function stepRule(filter: LootFilter, rule: LootRule, step = 1): LootFilter {
  const actions = lineActions(rule);
  const at = actions.indexOf(ruleAction(filter, rule));
  return withRule(filter, rule, actions[(at + step + actions.length) % actions.length]);
}

/**
 * The panel's ready-made filters, OFF first. AUTO SELL's MAGIC and MAGIC AND RARE live on as two of them. None sets
 * CHARMS or JEWELS, so each keeps charms and jewels by their KEEP, and says so (jewels too since HOR-6187).
 */
export const LOOT_PRESETS: readonly { name: string; filter: LootFilter; hint: string }[] = [
  { name: 'OFF', filter: {}, hint: 'Picks up everything, as D2 does' },
  { name: 'HIDE MAGIC', filter: { magic: 'hide' }, hint: 'Leaves magic items except charms and jewels on the floor, unnamed' },
  { name: 'SELL MAGIC', filter: { magic: 'sell' }, hint: 'Sells magic items except charms and jewels as you pick them up' },
  { name: 'SELL MAGIC AND RARE', filter: { magic: 'sell', rare: 'sell' }, hint: 'Sells magic and rare items except charms and jewels as you pick them up' },
  { name: 'MY CLASS ONLY', filter: { other: 'sell' }, hint: "Sells what isn't for your class, except charms and jewels" },
  { name: 'RARES FOR MY CLASS', filter: { magic: 'sell', other: 'sell' }, hint: 'Keeps only charms, jewels and the rares your class can use' },
];

/** OFF's hint while a kept card on the Uniques tab is at SELL (HOR-9330): its copies are sold, so not everything is picked up. */
export const OFF_SELLING_HINT = 'Picks up everything except the items you marked Sell';

/** The panel's hint for the preset `filter` is, OFF's told apart while any SELL is set; null for CUSTOM. */
export function presetHint(filter: LootFilter): string | null {
  const preset = LOOT_PRESETS.find((p) => sameFilter(p.filter, filter));
  if (!preset) return null;
  return preset.name === 'OFF' && filter.sellAll?.length ? OFF_SELLING_HINT : preset.hint;
}

/** The preset `filter` is, or CUSTOM. */
export function presetName(filter: LootFilter): string {
  return LOOT_PRESETS.find((preset) => sameFilter(preset.filter, filter))?.name ?? 'CUSTOM';
}

/**
 * The preset after (or before) the one `filter` is: from CUSTOM, the first after OFF. KEEP ALL and SELL ALL (HOR-5272,
 * HOR-9330) stay as they were. CHASED JEWELS, AFFIX RULES, ROLL MIN and ETHEREAL UPGRADE (QoL #13) reset with the
 * lines, as no preset sets them and a preset replaces the filter whole.
 */
export function stepPreset(filter: LootFilter, step = 1): LootFilter {
  const at = LOOT_PRESETS.findIndex((preset) => sameFilter(preset.filter, filter));
  const from = at < 0 ? (step > 0 ? 0 : 1) : at;
  const next: LootFilter = { ...LOOT_PRESETS[(from + step + LOOT_PRESETS.length) % LOOT_PRESETS.length].filter };
  // The Uniques tab's KEEPs are the player's own picks (HOR-5272), set there and not on the panel: a preset keeps them.
  if (filter.keepAll?.length) next.keepAll = [...filter.keepAll];
  if (filter.sellAll?.length) next.sellAll = [...filter.sellAll];
  return next;
}

/**
 * Whether two filters say the same on every line, ETHEREAL ONLY too: no preset sets it, so one with it on is CUSTOM.
 * CHASED JEWELS, AFFIX RULES, ROLL MIN and ETHEREAL UPGRADE (QoL #13) too: no preset sets them, so a filter using any
 * is CUSTOM rather than a preset. Not KEEP ALL or SELL ALL (HOR-5272, HOR-9330): the Uniques tab's marks ride along
 * with whatever preset the panel's lines are.
 */
const sameFilter = (a: LootFilter, b: LootFilter) => {
  const affixA = new Set(a.affixRules ?? []);
  const affixB = new Set(b.affixRules ?? []);
  return (
    LOOT_RULES.every((rule) => ruleAction(a, rule) === ruleAction(b, rule)) &&
    ETH_RULES.every((rule) => ethOnly(a, rule) === ethOnly(b, rule)) &&
    chasesJewels(a) === chasesJewels(b) &&
    affixA.size === affixB.size &&
    [...affixA].every((id) => affixB.has(id)) &&
    (a.rollMin ?? null) === (b.rollMin ?? null) &&
    (a.ethUpgrade === true) === (b.ethUpgrade === true)
  );
};

/**
 * How strict each action is: where two lines name a drop, the stricter wins, and KEEP over all. BETTER ONLY names no
 * magic or rare drop. HIDE AND SELL (HOR-6683) sells as SELL does, so it ranks with it, KEEP and HIDDEN over it, and over
 * SELL itself where two lines say them, as it hides what SELL would leave drawn.
 */
const STRICTNESS: Record<LineAction, number> = { pick: 0, sell: 1, better: 1, hidesell: 2, hide: 3, keep: 4 };

/** What a line's action does with a drop: KEEP picks it up, BETTER ONLY a `better` twin, and sells any other. */
const onDrop = (action: LineAction, better = false): LootAction => (action === 'keep' ? 'pick' : action === 'better' ? (better ? 'pick' : 'sell') : action);

/**
 * The unique charms the loot filter always picks up (HOR-7178, the owner, 26 Nov: "Yes, always pick up"): the uber chase's
 * Annihilus and Hellfire Torch, and Gheed's Fortune, the same three as D2's carry-one charms (items.ts CARRY_ONE, which
 * tests/lootFilter.test.ts holds equal; not imported, as this file takes items.ts's types alone). Each copy rolls its own
 * stats, and a Torch its class, so a second is rarely a true twin, and IN MY COLLECTION sold them unseen: players
 * reported Torches that "never dropped" after Uber Tristram (HOR-8131, HOR-8593, HOR-8602) and sold Annihilus,
 * Torches and Gheed's Fortunes (HOR-8558, HOR-8582, HOR-8610).
 */
export const ALWAYS_PICKED: ReadonlySet<string> = new Set(['Annihilus', 'Hellfire Torch', "Gheed's Fortune"]);

/**
 * The lines players chase on a jewel (HOR-9009, the owner, 3 Dec: "do"; a player, 1 Dec, was tired of reading every jewel): this game's caster rows, +% Skill Damage and -% Enemy Resistance (items.ts jewelCasterAffixes), and Increased
 * Attack Speed and Enhanced Damage. A jewel rolling one is always picked up while CHASED JEWELS is ON (chasesJewels).
 */
export const CHASED_JEWEL_STATS: ReadonlySet<string> = new Set([
  'fireMastery',
  'coldMastery',
  'lightningMastery',
  'poisonMastery',
  'magicMastery',
  'firePierce',
  'coldPierce',
  'lightningPierce',
  'poisonPierce',
  'attackSpeed',
  'enhancedDamage',
]);
/** The switch's line on the panel, under JEWELS (HOR-9009), and its two settings, ETHEREAL ONLY's. */
export const CHASED_JEWELS_NAME = 'CHASED JEWELS';
/** Whether CHASED JEWELS is ON (HOR-9009): until the player sets it OFF, which the filter keeps as `chaseJewels: false`. */
export const chasesJewels = (filter: LootFilter | undefined) => filter?.chaseJewels !== false;
/** `filter` with CHASED JEWELS set: ON drops the key, as it reads with none. */
export function withChaseJewels(filter: LootFilter, on: boolean): LootFilter {
  const next: LootFilter = { ...filter };
  if (on) delete next.chaseJewels;
  else next.chaseJewels = false;
  return next;
}
/** Whether `item` is a jewel rolling a chased line (CHASED_JEWEL_STATS). */
const chasedJewel = (item: { type: string; mods?: readonly { stat: string }[] }) => item.type === 'jewel' && !!item.mods?.some((mod) => CHASED_JEWEL_STATS.has(mod.stat));

/**
 * A mod as the affix checks read it: its stat and its rolled value. The filter takes items.ts's types alone and never
 * loads the item tables here, so a missing value reads as 0.
 */
export interface LootFilterMod {
  stat: string;
  value?: number;
}

/** The item shape matchesAffixRules needs: its kind and its mods alone. */
export interface LootFilterItem {
  type: string;
  mods?: readonly LootFilterMod[];
}

/** The four elemental resistances allRes10 requires together (each summed on its own). */
const RESIST_STATS = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'] as const;
/** The jewel caster rows (items.ts jewelCasterAffixes): +% Skill Damage of each element and magic, -% Enemy Resistance. */
const CASTER_JEWEL_STATS: ReadonlySet<string> = new Set(['fireMastery', 'coldMastery', 'lightningMastery', 'poisonMastery', 'magicMastery', 'firePierce', 'coldPierce', 'lightningPierce', 'poisonPierce']);
/** Real tree skills are skilltabN and class skills classskillsN (classes/trees.ts); the prefixed aliases are read too. */
const TREE_SKILL_STAT = /^(?:skilltab\d+|tree:.+)$/;
const CLASS_SKILL_STAT = /^(?:classskills\d+|class:.+)$/;

/** Each stat's summed value across `mods`, so a stat split over several mods adds up. */
function statTotals(mods: readonly LootFilterMod[] | undefined): Map<string, number> {
  const totals = new Map<string, number>();
  for (const mod of mods ?? []) {
    if (!mod || typeof mod.stat !== 'string') continue;
    const value = typeof mod.value === 'number' && Number.isFinite(mod.value) ? mod.value : 0;
    totals.set(mod.stat, (totals.get(mod.stat) ?? 0) + value);
  }
  return totals;
}

/**
 * Whether `item` rolls at least one of the filter's affix rules (QoL #13). Every threshold sums its stat's mods:
 * skills2 wants one stat (allSkills, a class skill stat or a tree stat) at 2 or more, fcr20 fcr at 20, frw30 frw at 30,
 * allRes10 each of the four elemental resistances at 10, mf30 magicFind at 30; skiller is a charm with one tree stat at
 * 1 or more; casterJewel is a jewel with a caster row (items.ts jewelCasterAffixes); iasEdJewel is a jewel with attack
 * speed at 15 or enhanced damage at 30.
 */
export function matchesAffixRules(rules: readonly AffixRuleId[], item: LootFilterItem): boolean {
  if (!rules.length) return false;
  const totals = statTotals(item.mods);
  const any = (test: (stat: string, value: number) => boolean) => {
    for (const [stat, value] of totals) if (test(stat, value)) return true;
    return false;
  };
  return rules.some((rule) => {
    switch (rule) {
      case 'skills2':
        return any((stat, value) => value >= 2 && (stat === 'allSkills' || TREE_SKILL_STAT.test(stat) || CLASS_SKILL_STAT.test(stat)));
      case 'fcr20':
        return (totals.get('fcr') ?? 0) >= 20;
      case 'frw30':
        return (totals.get('frw') ?? 0) >= 30;
      case 'allRes10':
        return RESIST_STATS.every((stat) => (totals.get(stat) ?? 0) >= 10);
      case 'skiller':
        return item.type === 'charm' && any((stat, value) => value >= 1 && TREE_SKILL_STAT.test(stat));
      case 'casterJewel':
        return item.type === 'jewel' && any((stat, value) => value > 0 && CASTER_JEWEL_STATS.has(stat));
      case 'iasEdJewel':
        return item.type === 'jewel' && ((totals.get('attackSpeed') ?? 0) >= 15 || (totals.get('enhancedDamage') ?? 0) >= 30);
      case 'mf30':
        return (totals.get('magicFind') ?? 0) >= 30;
    }
  });
}

const isAffixRule = (value: unknown): value is AffixRuleId => typeof value === 'string' && (AFFIX_RULES as readonly string[]).includes(value);
const isRollMin = (value: unknown): value is RollMinOption => typeof value === 'number' && (ROLL_MIN_OPTIONS as readonly number[]).includes(value);
/** An affixRules list as a client sends it: whitelisted ids, each once, at most all eight. */
const isAffixRulesList = (value: unknown): value is AffixRuleId[] =>
  Array.isArray(value) && value.length <= AFFIX_RULES.length && value.every(isAffixRule) && new Set(value).size === value.length;

/** `filter` with affix rule `id` on or off, kept in AFFIX_RULES order; none left leaves out affixRules, as the save keeps it. */
export function withAffixRule(filter: LootFilter, id: AffixRuleId, on: boolean): LootFilter {
  const chosen = new Set(filter.affixRules ?? []);
  if (on) chosen.add(id);
  else chosen.delete(id);
  const affixRules = AFFIX_RULES.filter((rule) => chosen.has(rule));
  const next = { ...filter };
  if (affixRules.length) next.affixRules = affixRules;
  else delete next.affixRules;
  return next;
}

/** `filter` with affix rule `id` flipped. */
export const toggleAffixRule = (filter: LootFilter, id: AffixRuleId): LootFilter => withAffixRule(filter, id, !filter.affixRules?.includes(id));

/** `filter` with ROLL MIN at `option`, or off at null; anything else leaves no rollMin key. */
export function withRollMin(filter: LootFilter, option: RollMinOption | null): LootFilter {
  const next: LootFilter = { ...filter };
  if (option !== null && isRollMin(option)) next.rollMin = option;
  else delete next.rollMin;
  return next;
}

/** `filter` with ETHEREAL UPGRADE on or off; off leaves no ethUpgrade key. */
export function withEthUpgrade(filter: LootFilter, on: boolean): LootFilter {
  const next: LootFilter = { ...filter };
  if (on) next.ethUpgrade = true;
  else delete next.ethUpgrade;
  return next;
}

/**
 * What `filter` does with `item` walked onto, `own` when it's the hero's class's (items.ts suitsClass), by the lines
 * naming it, its rarity's, its kind's and NOT FOR MY CLASS when it isn't hers: KEEP on any of them picks it up
 * (HOR-3153), and otherwise the strictest wins. A magic charm too, by CHARMS, at KEEP until the player sets it. A quest
 * item is always picked up, which Charsi's window refuses to buy anyway (HOR-1636), but the Horadric Codex, which she buys
 * (HOR-2939), by HORADRIC CODEX alone (HOR-4323), and the Standard of Heroes, which has a place on the Uniques tab
 * (HOR-8678), by IN MY COLLECTION as a unique. Pandemonium's keys and organs are quest items, so no line ever hides or
 * sells them (HOR-6579). A
 * unique or a set item (HOR-174) goes by IN MY COLLECTION alone (HOR-3143), a runeword by RUNEWORDS alone (HOR-4455), and only when `kept`, one of its name
 * already lying in the stash's Uniques tab (HOR-3090, uniquesTab.ts keptOne, never Wirt's Leg): one not yet kept is
 * always picked up. At BETTER ONLY (HOR-3339) a twin is picked up when `better`, rolling higher than the kept copy on
 * one of its ranged stats, a proc's or charge's level or a per-level line's roll (HOR-4639, uniquesTab.ts betterTwin),
 * and sold otherwise, one with no ranges too. No other line names a
 * unique or a set item, so no other line's KEEP takes back IN MY COLLECTION's HIDDEN or SELL: AMULETS at KEEP, set for
 * rare amulets, doesn't bring back a kept unique amulet's twins. Gear the hero dropped herself never comes here
 * (pickups.ts). With a line's ETHEREAL ONLY on (HOR-6684), an `ethereal` twin (items.ts isEthereal, which Game.ts asks,
 * as the item tables aren't loaded here) is always picked up, and the line's action takes only the rest. One whose kept
 * card on the Uniques tab is at KEEP (keepsAll, HOR-5272) is always picked up too, and so is every Annihilus, Hellfire
 * Torch and Gheed's Fortune (ALWAYS_PICKED, HOR-7178). One whose kept card is at SELL (sellsAll, HOR-9330) is sold
 * when `kept`, whatever its line or ETHEREAL ONLY says. So is a magic or rare jewel rolling a line players chase while
 * CHASED JEWELS is ON (HOR-9009, CHASED_JEWEL_STATS): JEWELS, and every other line, acts on the rest. With AFFIX RULES
 * set (QoL #13), a magic or rare item (a charm or jewel too) rolling one is picked up instead of left hidden, while a
 * line that sells it still does; and at BETTER ONLY, a kept twin is also picked up when `rollPct` reaches ROLL MIN, or
 * when `ethUpgradeMatch` says it is the ethereal twin of a non-ethereal kept copy and ETHEREAL UPGRADE is on.
 */
export function lootAction(
  filter: LootFilter,
  item: Pick<Item, 'rarity' | 'type' | 'base'> & { name?: string; mods?: readonly LootFilterMod[] },
  own: boolean,
  kept = false,
  better = false,
  ethereal = false,
  rollPct: number | null = null,
  ethUpgradeMatch = false,
): LootAction {
  // The Standard of Heroes goes on, as a unique (HOR-8678): IN MY COLLECTION's, once one is kept on the tab.
  if (item.type === 'quest' && item.base !== STANDARD_BASE) return item.base === CODEX_BASE ? onDrop(ruleAction(filter, 'codex')) : 'pick';
  // One whose kept card is set to KEEP (HOR-5272): every copy picked up, as one not yet kept is.
  if ((item.rarity === 'runeword' || item.rarity === 'unique' || item.rarity === 'set') && item.name !== undefined && keepsAll(filter, { rarity: item.rarity, name: item.name })) return 'pick';
  // One whose kept card is set to SELL (HOR-9330): every twin sold, ethereal too, while one is kept on the tab; one not
  // yet kept is still picked up, so the card it's set on never empties for good. Never a chase charm (ALWAYS_PICKED).
  if (kept && (item.rarity === 'runeword' || item.rarity === 'unique' || item.rarity === 'set') && item.name !== undefined && !(item.rarity === 'unique' && ALWAYS_PICKED.has(item.name)) && sellsAll(filter, { rarity: item.rarity, name: item.name })) return 'sell';
  // The chase charms (HOR-7178): never hidden or sold by IN MY COLLECTION.
  if (item.rarity === 'unique' && item.name !== undefined && ALWAYS_PICKED.has(item.name)) return 'pick';
  // At BETTER ONLY (HOR-3339): a twin that rolls higher, or reaches ROLL MIN, or is the ethereal upgrade kept (QoL #13).
  const keepsBetter = (line: 'collected' | 'runeword'): boolean => {
    if (better) return true;
    if (ruleAction(filter, line) !== 'better') return false;
    return (filter.rollMin !== undefined && rollPct != null && rollPct >= filter.rollMin) || (filter.ethUpgrade === true && ethUpgradeMatch);
  };
  // A runeword by RUNEWORDS (HOR-4455): it drops on a random base (HOR-4434), so a kept one's twin is worth a look unless
  // the player says otherwise, and IN MY COLLECTION, set for uniques' twins, sold it unseen. A twin is one on the kind of
  // base kept (HOR-6356, uniquesTab.ts keepKey): Spirit on a shield, with only a sword kept, is picked up.
  if (item.rarity === 'runeword') return kept && !(ethereal && ethOnly(filter, 'runeword')) ? onDrop(ruleAction(filter, 'runeword'), keepsBetter('runeword')) : 'pick';
  if (item.rarity === 'unique' || item.rarity === 'set') return kept && !(ethereal && ethOnly(filter, 'collected')) ? onDrop(ruleAction(filter, 'collected'), keepsBetter('collected')) : 'pick';
  if ((item.rarity !== 'magic' && item.rarity !== 'rare') || item.type === 'essence' || item.type === 'quest') return 'pick';
  // A jewel with a chased line (HOR-9009): picked up, whatever JEWELS or the rarity's line says, while the switch is ON.
  if (chasedJewel(item) && chasesJewels(filter)) return 'pick';
  const named: LootRule[] = own ? [item.rarity, item.type] : [item.rarity, item.type, 'other'];
  let action: LineAction = 'pick';
  for (const rule of named) {
    const said = ruleAction(filter, rule);
    if (STRICTNESS[said] > STRICTNESS[action]) action = said;
  }
  // AFFIX RULES (QoL #13): a magic or rare item rolling a chosen rule is picked up instead of left hidden, never
  // instead of sold.
  if (action === 'hide' && filter.affixRules?.length && matchesAffixRules(filter.affixRules, item)) return 'pick';
  return onDrop(action);
}

/**
 * Whether a line at KEEP names `item` (HOR-6408): its rarity's, its kind's, or NOT FOR MY CLASS where it isn't `own`,
 * for magic and rare gear (the lines that name them, lootAction); never a unique, set item, runeword, quest item or
 * essence, which no rarity or kind line names. The automap marks what it names (automap.ts pickupMark, keptItem).
 */
export function filterKeeps(filter: LootFilter | undefined, item: Pick<Item, 'rarity' | 'type'>, own: boolean): boolean {
  if (!filter || (item.rarity !== 'magic' && item.rarity !== 'rare') || item.type === 'essence' || item.type === 'quest') return false;
  const named: LootRule[] = own ? [item.rarity, item.type] : [item.rarity, item.type, 'other'];
  return named.some((rule) => ruleAction(filter, rule) === 'keep');
}

/** The lines that name a magic or rare drop besides its rarity's (lootAction): NOT FOR MY CLASS and each kind's. */
const KIND_RULES: readonly LootRule[] = LOOT_RULES.filter((rule) => !['magic', 'rare', 'collected', 'runeword', 'codex'].includes(rule));

/**
 * The gear kinds' lines (HOR-9429), WEAPONS through AMULETS, on the panel's second page, BY KIND: most players set
 * the rarities, the collection, charms and jewels, and the 23 lines on one page came out half a fingertip apart on a
 * phone held upright.
 */
export const KIND_PAGE: readonly LootRule[] = ['weapon', 'shield', 'quiver', 'head', 'body', 'gloves', 'belt', 'boots', 'ring', 'amulet'];
/** The main page's line that opens the second (HOR-9429), and its hint. */
export const BY_KIND_NAME = 'BY KIND';
export const BY_KIND_HINT = 'WEAPONS to AMULETS, each on its own line';
/** How many of the second page's lines are set away from their default (PICK UP), for BY KIND's value. */
export const kindsSet = (filter: LootFilter) => KIND_PAGE.filter((rule) => ruleAction(filter, rule) !== lineDefault(rule)).length;

/**
 * The Uniques tab's cards at KEEP and at SELL (HOR-5272, HOR-9330), for the panel's PER ITEM line (HOR-9429): `line`'s
 * alone (a runeword's key starts "runeword:", twinKey), or every one.
 */
export function perItem(filter: LootFilter | undefined, line?: 'collected' | 'runeword'): { keep: number; sell: number } {
  const ours = (key: string) => line === undefined || key.startsWith('runeword:') === (line === 'runeword');
  return { keep: (filter?.keepAll ?? []).filter(ours).length, sell: (filter?.sellAll ?? []).filter(ours).length };
}
/** PER ITEM's name and its hint, by the pointer: where its cards are set. */
export const PER_ITEM_NAME = 'PER ITEM';
export const PER_ITEM_HINT = { click: "Set on the Uniques tab's cards: click for KEEP, right-click for SELL", tap: "Set on the Uniques tab's cards: tap a card's tag" };

/** What a line's action and another's do together, as lootAction has it: KEEP over all, and otherwise the strictest. */
const together = (a: LineAction, b: LineAction): LineAction => (STRICTNESS[b] > STRICTNESS[a] ? b : a);
/** Whether an action takes a drop off the floor: HIDDEN, SELL or HIDE AND SELL. */
const takes = (action: LineAction) => action === 'hide' || action === 'sell' || action === 'hidesell';

/** What an exception does to the items it takes from its line: KEEP's, or the drop's action. */
export type OutcomeAction = LootAction | 'keep';

/**
 * What a line's items really get (HOR-9429), worked out from lootAction's own rules so the panel can't disagree with
 * them: what the line says (`does`), the other lines that change that for some of its items and what those get
 * (`except`: a kind's line at KEEP under RARE ITEMS at SELL, MAGIC ITEMS selling a CHARMS at PICK UP, CHASED JEWELS,
 * an ETHEREAL switch), the lines at PICK UP or HIDDEN whose items it takes anyway (`also`: CHARMS and JEWELS, which
 * players left at PICK UP and lost to MAGIC ITEMS, HOR-4878, and QUIVERS to NOT FOR MY CLASS, HOR-6928), the Uniques
 * tab's cards that win over IN MY COLLECTION or RUNEWORDS (`cards`), and whether it takes what the player probably
 * meant to keep (`warn`, the panel's red). It replaces the special cases each "the filter is broken" report got.
 */
export interface Outcome {
  rule: LootRule;
  does: LineAction;
  except: { rule: LootRule | 'chase' | 'eth'; does: OutcomeAction }[];
  also: LootRule[];
  cards: { keep: number; sell: number } | null;
  /** QoL #13 exceptions that cut across the lines: affix rules, ROLL MIN and ETHEREAL UPGRADE at BETTER ONLY. */
  notes: string[];
  warn: boolean;
}

/** The lines whose items a rarity's line or NOT FOR MY CLASS takes over a line that's at PICK UP (Outcome.also). */
const WATCHED: Partial<Record<LootRule, readonly LootRule[]>> = { magic: ['charm', 'jewel'], rare: ['jewel'], other: ['charm', 'jewel', 'quiver'] };

export function outcome(filter: LootFilter, rule: LootRule): Outcome {
  const does = ruleAction(filter, rule);
  const said = (line: LootRule) => ruleAction(filter, line);
  const except: Outcome['except'] = [];
  const also: LootRule[] = [];
  const notes: string[] = [];
  /** The other line `line` names some of this one's items with: an exception where the two do otherwise. */
  const against = (line: LootRule) => {
    const both = together(does, said(line));
    if (onDrop(both) !== onDrop(does)) except.push({ rule: line, does: both === 'keep' ? 'keep' : onDrop(both) });
  };
  if (rule === 'collected' || rule === 'runeword') {
    // An ethereal twin is always picked up with the switch ON (HOR-6684); a card's KEEP or SELL wins (HOR-5272, HOR-9330).
    if (ethOnly(filter, rule) && does !== 'pick' && does !== 'keep') except.push({ rule: 'eth', does: 'pick' });
    // At BETTER ONLY, ROLL MIN and ETHEREAL UPGRADE keep more twins than a better roll alone (QoL #13).
    if (does === 'better') {
      if (filter.rollMin !== undefined) notes.push(`BETTER ONLY also keeps a twin at ${filter.rollMin}% or better`);
      if (filter.ethUpgrade === true) notes.push('BETTER ONLY also keeps an ethereal twin when the copy you kept is not ethereal');
    }
    const cards = perItem(filter, rule);
    return { rule, does, except, also, cards: cards.keep || cards.sell ? cards : null, notes, warn: false };
  }
  if (rule === 'codex') return { rule, does, except, also, cards: null, notes, warn: false };
  // AFFIX RULES (QoL #13) pick up a matching item its line hides, never one its line sells.
  if ((rule === 'magic' || rule === 'rare' || rule === 'charm' || rule === 'jewel' || rule === 'other' || KIND_PAGE.includes(rule)) && filter.affixRules?.length && does === 'hide') {
    notes.push('Items matching your affix rules are picked up instead');
  }
  const rarities: LootRule[] = rule === 'charm' ? ['magic'] : ['magic', 'rare'];
  if (rule === 'magic' || rule === 'rare') for (const line of KIND_RULES) if (!(rule === 'rare' && line === 'charm')) against(line);
  if (rule === 'other') for (const line of [...rarities, ...KIND_RULES.filter((line) => line !== 'other')]) against(line);
  if (KIND_RULES.includes(rule) && rule !== 'other') for (const line of [...rarities, 'other' as const]) against(line);
  // A jewel rolling a chased line is always picked up while CHASED JEWELS is ON (HOR-9009): an exception wherever this
  // line takes jewels.
  const taking = (e: Outcome['except'][number]) => e.does !== 'keep' && e.does !== 'pick';
  const jewelsTaken = rule === 'jewel' ? takes(does) || except.some(taking) : (rule === 'magic' || rule === 'rare' || rule === 'other') && takes(together(does, said('jewel')));
  if (chasesJewels(filter) && jewelsTaken) except.push({ rule: 'chase', does: 'pick' });
  for (const line of WATCHED[rule] ?? []) if (said(line) !== 'keep' && takes(does) && STRICTNESS[does] > STRICTNESS[said(line)]) also.push(line);
  // Red (HOR-4878, HOR-6928), on both lines as the warnings were: CHARMS or JEWELS not at KEEP whose items a stricter
  // line takes, or QUIVERS not at KEEP whose quivers NOT FOR MY CLASS takes.
  const overruled = does !== 'keep' && except.some((e) => taking(e) && ((rule === 'charm' || rule === 'jewel') && e.rule !== 'chase' ? true : rule === 'quiver' && e.rule === 'other'));
  return { rule, does, except, also, cards: null, notes, warn: also.length > 0 || overruled };
}

/** What a line's items are, at the head of its sentence (HOR-9429): a kind's, "Magic and rare weapons". */
const OUTCOME_SUBJECTS: Partial<Record<LootRule, string>> = {
  magic: 'Magic items',
  rare: 'Rare items',
  collected: 'Uniques and set items you have',
  runeword: 'Runewords you have',
  other: 'Gear not for your class',
  charm: 'Magic charms',
  jewel: 'Magic and rare jewels',
  codex: 'Horadric Codexes',
};
const subject = (rule: LootRule) => OUTCOME_SUBJECTS[rule] ?? `Magic and rare ${RULE_NAMES[rule].toLowerCase()}`;

/** What a line does to its items, said after them. */
export const OUTCOME_VERBS: Record<LineAction, string> = {
  pick: 'picked up',
  keep: 'picked up, whatever another line says',
  hide: 'left on the floor unnamed, never picked up',
  sell: 'sold as you walk onto them',
  hidesell: 'hidden and sold as you walk onto them',
  better: 'a copy that rolls higher than yours picked up, the rest sold',
};
/** What an exception's items get, after their line's name. */
const EXCEPT_WORDS: Record<OutcomeAction, string> = { keep: 'at KEEP', pick: 'picked up', hide: 'hidden', sell: 'sold', hidesell: 'hidden and sold' };

/**
 * The panel's live sentence for `rule`'s line (HOR-9429), from outcome(): its items and what they get, the lines that
 * do otherwise for some of them and what those get, the charms, jewels or quivers it takes from a line at PICK UP, and
 * the Uniques tab's cards that win over it. Each a sentence of its own. `t` puts each piece in the player's language
 * before it's joined (lang/index.ts tr): a list of lines has no template of its own.
 */
export function outcomeLines(o: Outcome, t: (english: string) => string = (english) => english): string[] {
  const name = (rule: Outcome['except'][number]['rule']) => t(rule === 'chase' ? CHASED_JEWELS_NAME : rule === 'eth' ? ETH_ONLY_NAMES[o.rule as EthRule] : RULE_NAMES[rule]);
  const grouped = (except: Outcome['except']) =>
    (Object.keys(EXCEPT_WORDS) as OutcomeAction[])
      .map((action) => ({ action, names: except.filter((e) => e.does === action).map((e) => name(e.rule)) }))
      .filter((group) => group.names.length)
      .map((group) => `${group.names.join(', ')} (${t(EXCEPT_WORDS[group.action])})`)
      .join('; ');
  const groups = grouped(o.except);
  const head = t(subject(o.rule));
  const verb = t(OUTCOME_VERBS[o.does]);
  const also = o.also.map((rule) => t(RULE_NAMES[rule])).join(', ');
  const cards = o.cards ? [t(`Uniques tab: ${o.cards.keep} at KEEP and ${o.cards.sell} at SELL, over this line`)] : [];
  const notes = o.notes.map((note) => t(note));
  // A kind's line, NOT FOR MY CLASS or JEWELS, every one of whose items is magic or rare: where MAGIC ITEMS and RARE
  // ITEMS both do otherwise, the line itself decides none of them, so the sentence says who does (HOR-9429: "Magic and
  // rare weapons: picked up, except MAGIC ITEMS, RARE ITEMS (sold)" read as picked up).
  const magic = o.except.find((e) => e.rule === 'magic');
  const rare = o.except.find((e) => e.rule === 'rare');
  if (KIND_RULES.includes(o.rule) && o.rule !== 'charm' && magic && rare) {
    const rest = grouped(o.except.filter((e) => e !== magic && e !== rare));
    const lines = [
      t(
        magic.does === rare.does
          ? `${head}: ${name('magic')} and ${name('rare')} decide (${t(EXCEPT_WORDS[magic.does])})`
          : `${head}: ${name('magic')} (${t(EXCEPT_WORDS[magic.does])}) and ${name('rare')} (${t(EXCEPT_WORDS[rare.does])}) decide`,
      ),
    ];
    if (rest) lines.push(t(`Except ${rest}`));
    if (also) lines.push(t(`It takes ${also} too`));
    return [...lines, ...cards, ...notes];
  }
  // Every magic charm is MAGIC ITEMS's too: where it does otherwise, it does it to them all.
  const by = o.rule === 'charm' && magic;
  const lines = [
    t(
      by && o.except.length === 1
        ? `${head}: ${t(EXCEPT_WORDS[by.does])} by the ${t(RULE_NAMES.magic)} line`
        : groups && also
          ? `${head}: ${verb}, except ${groups}, and ${also} too`
          : groups
            ? `${head}: ${verb}, except ${groups}`
            : also
              ? `${head}: ${verb}, ${also} too`
              : `${head}: ${verb}`,
    ),
  ];
  return [...lines, ...cards, ...notes];
}

/** PRESET's ask from CUSTOM (HOR-9429): a preset sets every line, so the first press only asks. */
export const PRESET_ASK = { click: 'Press again to replace all your lines', tap: 'Tap again to replace all your lines' };

/** Whether `filter` can take anything off the floor: any line at HIDDEN, SELL or HIDE AND SELL, or BETTER ONLY. */
export const filtering = (filter: LootFilter | undefined) => !!filter && (LOOT_RULES.some((rule) => onDrop(ruleAction(filter, rule)) !== 'pick') || !!filter.sellAll?.length);

/**
 * Whether `filter` has a line away from its default, so the save keeps it: a KEEP, or CHARMS at PICK UP, too, or an
 * ETHEREAL ONLY on (HOR-6684), kept for when its line is set, or a Uniques tab card at KEEP (HOR-5272), the same. An
 * affix rule, ROLL MIN or ETHEREAL UPGRADE is kept the same way (QoL #13).
 */
export const setAway = (filter: LootFilter | undefined) =>
  !!filter &&
  (LOOT_RULES.some((rule) => ruleAction(filter, rule) !== lineDefault(rule)) ||
    ETH_RULES.some((rule) => ethOnly(filter, rule)) ||
    !!filter.keepAll?.length ||
    !!filter.sellAll?.length ||
    !chasesJewels(filter) ||
    !!filter.affixRules?.length ||
    !!filter.rollMin ||
    filter.ethUpgrade === true);

/**
 * A save's or a save code's filter as read: the lines this version knows, each with an action it knows. A line it
 * doesn't know is left out, so reads as its default: a new line (IN MY COLLECTION, HOR-3143) starts at PICK UP on an
 * old save, CHARMS at KEEP (HOR-3153), and batch/next's KEPT UNIQUES and KEPT SET ITEMS, which IN MY COLLECTION
 * replaced unreleased, are dropped. BETTER ONLY (HOR-3339) is read on IN MY COLLECTION alone. A save from before HIDE AND
 * SELL (HOR-6683) has none, so reads as it did; an older version reading a save with it reads that line at its default.
 * ETHEREAL ONLY (HOR-6684) is read where it's true on a line that has it; a save from before it has none, so every line
 * reads with it off, as it did, and an older version reading one with it drops it. KEEP ALL (HOR-5272) is read as its
 * keys, at most 64 letters each and 2,000 in all, each once, sorted; a save from before it has
 * none, and every twin goes by its line, as it did. SELL ALL (HOR-9330) the same, but for a key KEEP ALL holds; a save
 * from before it has none, and an older version reading one drops it, its twins going by their line. AFFIX RULES
 * (QoL #13) are read as whitelisted ids in AFFIX_RULES order, each once; ROLL MIN as one of ROLL_MIN_OPTIONS; ETHEREAL
 * UPGRADE where it is true.
 */
export function readLootFilter(raw: unknown): LootFilter | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  let filter: LootFilter = {};
  for (const rule of LOOT_RULES) {
    const said = (raw as Record<string, unknown>)[rule];
    if (lineActions(rule).includes(said as LineAction)) filter = withRule(filter, rule, said as LineAction);
  }
  const eth = (raw as Record<string, unknown>).ethOnly;
  if (eth && typeof eth === 'object') for (const rule of ETH_RULES) if ((eth as Record<string, unknown>)[rule] === true) filter = withEthOnly(filter, rule, true);
  // CHASED JEWELS (HOR-9009): its OFF alone is kept; a save from before it has none and reads ON.
  if ((raw as Record<string, unknown>).chaseJewels === false) filter = withChaseJewels(filter, false);
  const readKeys = (list: unknown, exclude?: ReadonlySet<string>): string[] | undefined => {
    if (!Array.isArray(list)) return undefined;
    const keys: string[] = [];
    const seen = new Set<string>();
    // Bounded scan: a hostile oversized array stops at the 2,000-key cap instead of filtering it whole.
    for (let i = 0; i < list.length && keys.length < MOST_KEEP_ALL; i++) {
      const key = list[i];
      if (typeof key !== 'string' || key.length === 0 || key.length > LONGEST_KEY || seen.has(key) || exclude?.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
    keys.sort();
    return keys;
  };
  const keep = (raw as Record<string, unknown>).keepAll;
  if (Array.isArray(keep)) {
    const keys = readKeys(keep);
    if (keys?.length) filter.keepAll = keys;
  }
  // SELL ALL (HOR-9330) as KEEP ALL is read, a key KEEP ALL holds left out of it, so each item has one choice.
  const sell = (raw as Record<string, unknown>).sellAll;
  if (Array.isArray(sell)) {
    const keys = readKeys(sell, new Set(filter.keepAll ?? []));
    if (keys?.length) filter.sellAll = keys;
  }
  // AFFIX RULES (QoL #13): whitelisted ids only, each once, in AFFIX_RULES order; none leaves out affixRules.
  const affix = (raw as Record<string, unknown>).affixRules;
  if (Array.isArray(affix)) {
    const chosen = new Set<AffixRuleId>();
    // Bounded scan: a valid list has at most 8 ids; stop once all are found or after a small guard.
    for (let i = 0; i < affix.length && i < 64 && chosen.size < AFFIX_RULES.length; i++) {
      const id = affix[i];
      if (isAffixRule(id)) chosen.add(id);
    }
    const affixRules = AFFIX_RULES.filter((id) => chosen.has(id));
    if (affixRules.length) filter.affixRules = affixRules;
  }
  // ROLL MIN and ETHEREAL UPGRADE (QoL #13): only a whitelisted threshold, and only true.
  const rollMin = (raw as Record<string, unknown>).rollMin;
  if (isRollMin(rollMin)) filter.rollMin = rollMin;
  if ((raw as Record<string, unknown>).ethUpgrade === true) filter.ethUpgrade = true;
  return setAway(filter) ? filter : undefined;
}

/**
 * The values a filter as sent says that no line of any build of ours ever offers (HOR-8389): each `line value`. A
 * modified client's own loot filter sends them; `readLootFilter` drops them
 * as nothing. A line it doesn't know with a value it does (a line of another build's) is none. The switches
 * ethOnly, keepAll, sellAll, chaseJewels, affixRules, rollMin and ethUpgrade are none when their shape is one of ours
 * (QoL #13); a bogus shape is named as any other odd value.
 */
export function oddLootValues(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  const known = new Set<unknown>([...LOOT_ACTIONS, 'better']);
  const switches = new Set(['ethOnly', 'keepAll', 'sellAll', 'chaseJewels', 'affixRules', 'rollMin', 'ethUpgrade']);
  const keyList = (value: unknown) =>
    Array.isArray(value) && value.length <= MOST_KEEP_ALL && value.every((key) => typeof key === 'string' && key.length > 0 && key.length <= LONGEST_KEY);
  const ethOnlyShape = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const entries = Object.entries(value as Record<string, unknown>);
    return entries.every(([key, said]) => (ETH_RULES as readonly string[]).includes(key) && said === true);
  };
  const allowed = (line: string, said: unknown) =>
    (line === 'ethOnly' && ethOnlyShape(said)) ||
    ((line === 'keepAll' || line === 'sellAll') && keyList(said)) ||
    (line === 'chaseJewels' && typeof said === 'boolean') ||
    (line === 'affixRules' && isAffixRulesList(said)) ||
    (line === 'rollMin' && isRollMin(said)) ||
    (line === 'ethUpgrade' && said === true);
  return Object.entries(raw as Record<string, unknown>)
    .filter(([line, said]) => (switches.has(line) ? !allowed(line, said) : !known.has(said)))
    .map(([line, said]) => `${line.slice(0, 24)} ${String(said).slice(0, 24)}`);
}

/** AUTO SELL's setting from before the filter (HOR-1265: magic, rare or both) as its SELL lines. */
export function fromAutoSell(setting: unknown): LootFilter | undefined {
  if (setting === 'magic') return { magic: 'sell' };
  if (setting === 'rare') return { rare: 'sell' };
  if (setting === 'both') return { magic: 'sell', rare: 'sell' };
  return undefined;
}

/** Options' hint on LOOT FILTER: one line on a phone, as AUTO STATS's (optionRows.ts). */
export const LOOT_FILTER_HINT = 'What you pick up, hide or sell';
