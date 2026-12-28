// Junk loot for proven cheaters (HOR-8420; the owner, 21 Nov: "only blue items that sell for 1 gold"): an account a
// moderator has marked by hand keeps nothing of value from playing. The mark is a person's alone: only the admin call
// sets or lifts it (moderation.ts `/account/junk-loot`, replays.ts `setJunkLoot`), never a refusal, a flag, a wave, a
// dial or an automatic hide. Plain code on the save as JSON, the server's alone: the game is told only by the player's
// own standing (standing.ts, HOR-9453), never mid-run.
//
// - **As a run ends** (runs.ts `end`, the one place every end goes through: a death, a win, Save and Exit, a page
//   closed, the server's silence, a reload, a refusal, a speed stop): every item the run brought into her places that she
//   didn't hold as it started and that is better than magic (`betterThanMagic`) comes out of the save, wherever it lies
//   (socketed in an item she keeps too); her essences come back down to what she held at the start, by kind; and her
//   gold to no more than the start save's. Normal and magic gear stays, and so do quest items (her quests' rewards, the
//   Codex). The game takes the server's save at a run's end (run.ts `finished`), so nothing differs mid-run.
// - **Tools of the Trade's item** (HOR-8926, account.ts `act`): made in the camp (Charsi's Collect) after its run's end,
//   so held to the same rule there, `junkRun` on the save before and after the claim: the crafted item is taken, the
//   claim still made.
// - **A sale in the camp** pays `JUNK_SALE_GOLD` (account.ts `act`, `junkSale`). A sale mid-run (a smith's window) is
//   priced as the game's copy prices it: the run's end drops all the gold the run brought, its sales' with it. Priced
//   apart mid-run, the run's next batch would differ from the server's save, be made again from it and write the copy's
//   gold back as the run's own gain, which a big sale could push past the batch's gold bound: a refused batch ends the
//   run and locks a Hardcore hero.
import type { GameSave } from './rules.ts';

/** What a junk-loot account's sale pays, an item (the owner's "sell for 1 gold"). */
export const JUNK_SALE_GOLD = 1;

/** The rarities a junk-loot account keeps from a run: D2's white and blue (items.ts ItemRarity). */
const KEPT_RARITIES: ReadonlySet<string> = new Set(['normal', 'magic']);
/** The types it keeps none of from a run, whatever their rarity: a jewel, a charm (the uniques' Torch and Annihilus among them). */
const NEVER_KEPT: ReadonlySet<string> = new Set(['jewel', 'charm']);

/**
 * Where a player's items lie (refusedItems.ts spotsOf's places): her bag, her charms, the stash's tabs, the Uniques tab,
 * what she and her hirelings wear and put away; Charsi's Buy Back page and the hand apart (`spotsIn`). Never the shops'
 * wares (Charsi's stock, the gamble, Imbue's base, Akara's), which are no one's till bought.
 */
// `essences`: the essences' count (HOR-8315, essences.ts), where every essence a run picks up goes; walked, a marked
// account's run kept every essence it found.
const PLACES = ['inventoryByClass', 'charmsByClass', 'stashTabs', 'uniques', 'equippedByClass', 'weaponSets', 'mercs', 'essences'] as const;

type SaveItem = Record<string, unknown> & { id: string; base: string; mods: unknown[] };

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** An item as the save holds it (runPatch.ts isItem): an id, a base and its mods. */
const isItem = (v: unknown): v is SaveItem => isRecord(v) && typeof v.id === 'string' && typeof v.base === 'string' && Array.isArray(v.mods);
/** A stack's count (items.ts stackCount): one with none. */
const countOf = (item: SaveItem) => (typeof item.count === 'number' && Number.isInteger(item.count) && item.count > 1 ? item.count : 1);
/** A stack's count set (items.ts setCount): none written for one. */
const setCount = (item: SaveItem, count: number) => {
  if (count > 1) item.count = count;
  else delete item.count;
};

/**
 * Whether a junk-loot account keeps none of `item` from a run (HOR-8420): rare, set, unique, runeword or any rarity past
 * magic, and a jewel or a charm of any. Never a quest item (her quests' rewards, the Codex, Uber Tristram's Standard: the
 * game's progress, which the run's own checks count), and never an essence, which comes back down by count
 * (`junkRun`): a stack picked up joins one she held, and an essence is an essence.
 */
export function betterThanMagic(item: Record<string, unknown>): boolean {
  if (item.type === 'quest' || item.type === 'essence') return false;
  return NEVER_KEPT.has(String(item.type)) || !KEPT_RARITIES.has(String(item.rarity));
}

/** An item where it lies in a player's places, and how to take it out of there. */
interface Spot {
  item: SaveItem;
  drop(): void;
}

/**
 * Every item in `save`'s player places (PLACES, Charsi's Buy Back page, the hand), each with how to take it out: from a
 * list it's spliced, from a slot the slot is emptied, a Buy Back entry or the hand goes whole. `visit` says whether to
 * look inside an item (its socketed jewels) too.
 */
function spotsIn(save: Record<string, unknown>, visit: (spot: Spot) => boolean) {
  const seen = (spot: Spot) => {
    if (visit(spot) && Array.isArray(spot.item.socketed)) walk(spot.item.socketed);
  };
  const walk = (holder: unknown) => {
    if (Array.isArray(holder)) {
      for (const value of [...holder]) {
        if (isItem(value)) seen({ item: value, drop: () => void (holder.includes(value) && holder.splice(holder.indexOf(value), 1)) });
        else walk(value);
      }
    } else if (isRecord(holder)) {
      for (const [key, value] of Object.entries(holder)) {
        if (isItem(value)) seen({ item: value, drop: () => delete holder[key] });
        else walk(value);
      }
    }
  };
  for (const place of PLACES) walk(save[place]);
  if (Array.isArray(save.sold)) {
    for (const entry of [...save.sold]) {
      if (!isRecord(entry) || !isItem(entry.item)) continue;
      seen({
        item: entry.item,
        drop: () => {
          const rest = (save.sold as unknown[]).filter((e) => e !== entry);
          if (rest.length) save.sold = rest;
          else delete save.sold;
        },
      });
    }
  }
  const held = save.cursor;
  if (isRecord(held) && isItem(held.item)) seen({ item: held.item, drop: () => delete save.cursor });
}

/** The essences in a player's places, by kind: each stack's count summed (runPatch.ts essencesIn, her places alone). */
function essencesOf(save: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  spotsIn(save, ({ item }) => {
    if (item.type === 'essence') out[item.base] = (out[item.base] ?? 0) + countOf(item);
    return true;
  });
  return out;
}

/** What a junk run's end took (`junkRun`): the items whole, the essences by kind, and the gold. */
export interface JunkTaken {
  save: GameSave;
  items: Record<string, unknown>[];
  essences: Record<string, number>;
  gold: number;
}

/**
 * A junk-loot account's run ended (HOR-8420), on a copy of `end`, the save as the run ends: what it brought that's better
 * than magic taken out, held to `start`, the save it started from. `end` is never changed.
 * - Every item in her places now that wasn't in them at the start and is better than magic (`betterThanMagic`), wherever
 *   it lies; one socketed in an item she keeps comes out of its socket, one in an item taken goes with it.
 * - Her essences of each kind, all her stacks together, no more than the start's: what's past it taken from the stacks
 *   she didn't hold first, then from those that grew, then any.
 * - Her gold no more than the start save's (the account's: every hero's).
 */
export function junkRun(start: GameSave, end: GameSave): JunkTaken {
  const save = structuredClone(end);
  const held = new Map<string, number>();
  spotsIn(start, ({ item }) => {
    held.set(item.id, countOf(item));
    return true;
  });
  const items: Record<string, unknown>[] = [];
  spotsIn(save, (spot) => {
    if (held.has(spot.item.id) || !betterThanMagic(spot.item)) return true;
    spot.drop();
    items.push(spot.item);
    return false;
  });
  const was = essencesOf(start);
  const now = essencesOf(save);
  const essences: Record<string, number> = {};
  for (const [base, count] of Object.entries(now)) {
    let over = count - (was[base] ?? 0);
    if (over <= 0) continue;
    const stacks: Spot[] = [];
    spotsIn(save, (spot) => {
      if (spot.item.type === 'essence' && spot.item.base === base) stacks.push(spot);
      return true;
    });
    // A stack she didn't hold first, then what one she held grew by, most first; then any, for what's still past it (a
    // stack split, or joined to another).
    const grown = (s: Spot) => countOf(s.item) - (held.get(s.item.id) ?? 0);
    const order = [...stacks.filter((s) => !held.has(s.item.id)), ...stacks.filter((s) => held.has(s.item.id)).sort((a, b) => grown(b) - grown(a))];
    const gone = new Set<Spot>();
    for (const pass of ['grown', 'any'] as const) {
      for (const spot of order) {
        if (over <= 0) break;
        if (gone.has(spot)) continue;
        const has = countOf(spot.item);
        const n = Math.min(over, pass === 'grown' ? Math.max(0, Math.min(has, grown(spot))) : has);
        if (n <= 0) continue;
        if (n >= has) {
          spot.drop();
          gone.add(spot);
        } else setCount(spot.item, has - n);
        over -= n;
        essences[base] = (essences[base] ?? 0) + n;
      }
    }
  }
  let gold = 0;
  if (typeof save.gold === 'number' && typeof start.gold === 'number' && save.gold > start.gold) {
    gold = save.gold - start.gold;
    save.gold = start.gold;
  }
  return { save, items, essences, gold };
}

/**
 * A junk-loot account's sale in the camp (HOR-8420, account.ts act): `after`, the save as the sale left it, pays no
 * more than JUNK_SALE_GOLD over `before`'s gold. In place.
 */
export function junkSale(before: GameSave, after: GameSave) {
  if (typeof before.gold === 'number' && typeof after.gold === 'number') after.gold = Math.min(after.gold, before.gold + JUNK_SALE_GOLD);
}
