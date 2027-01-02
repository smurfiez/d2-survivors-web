// A player's actions in a run beyond walking (HOR-7086, docs/design/2026-11-06-online-heroes.md §6): a level-up's
// card, a potion from the belt, a piece of gear put on, a smith's ware bought. Each goes through one door, Game.command,
// which writes it into the act's input log (inputLog.ts) and then does it, so a replay of the log does every one again
// at the same tick. A command is plain data: the screen's button or the game's call it presses, and its arguments, an
// item named by its run id (runIds.ts) or, for one that never entered the run (the stash's), by its save id.
//
// A command does what it does at once, between two ticks: no tick steps meanwhile (the run stands still behind a level-up's
// cards or the character screen, and in play nothing moves between ticks), so the log keeps it in the turn of the tick
// it comes before and a replay does it there. Movement, clicks in the field and the view are the turn's intent
// (intent.ts), as HOR-1656 made them.
import type { Item } from './items.ts';

/**
 * The screens a run shows whose buttons change what plays, and those buttons (a screen's other calls only read). The
 * level-up's cards (hud.ts showLevelUp) and The Siege's boon cards on the same screen (siege/boonsRun.ts), the character screen's and the mercenary panel's hands on gear (character.ts
 * CharacterActions; his own paper doll's, `mercGear`), a smith's window mid-run (hud.ts showTown), its Buy Back page,
 * Resurrect line and gamble.
 */
export const SCREEN_CALLS = {
  levelUp: ['pick', 'reroll', 'skip', 'banish'],
  // The Siege's boon cards (HOR-8155, siege/boonsRun.ts): the level-up's screen, its hand a run level's boons.
  boons: ['pick', 'reroll', 'skip', 'banish'],
  // Larzuk's Essence off its count beside the keys too (`liftEssence`, HOR-9065): unlogged, one lifted and put down on an
  // item mid-run socketed it on the device and the server and never in the run's replay, whose hand was empty; the item
  // kept no socket there, and a player's honest Siege clear (3 Dec), its jewel put in that socket, was refused.
  gear: ['equip', 'unequip', 'sell', 'toStash', 'fromStash', 'openStashTab', 'keepHeld', 'collectAll', 'collectGems', 'sortGrid', 'swapTwin', 'moveHeld', 'pickUp', 'putDown', 'wear', 'sellHeld', 'release', 'drop', 'cantDrop', 'close', 'liftEssence'],
  // The hireling's own paper doll on his panel (HOR-7676): his slots' hands, apart from hers (`gear`). Unlogged, a weapon
  // put on him or taken off him mid-run happened on the device and the server and never in the run's replay, which parted
  // or found her hand empty and refused the honest run.
  mercGear: ['equip', 'unequip', 'pickUp', 'putDown', 'wear', 'release', 'drop', 'cantDrop', 'close'],
  town: ['buy', 'leave', 'inventory'],
  // Charsi's Buy Back page (HOR-261), a page of every trade window, the act smith's mid-run among them (HOR-7877). Its
  // `buy` is a page down in the window's actions, which the door never looked into: an item bought back mid-run was back
  // in her bag on the device and the server and still on the page in the replay, whose next move of it found nothing
  // ("a command failed: Cannot read properties of null (reading 'id')"), and two honest Terror clears were refused,
  // one player's Stone of Jordan (13 Nov) and another's Death Cleaver (12 Nov).
  sold: ['buy'],
  resurrect: ['run'],
  gamble: ['buy', 'reroll'],
  // Tools of the Trade's pick (HOR-8111, craftView.ts): a card taken, the three dealt again, one raised, the leave.
  craft: ['pick', 'reroll', 'raise', 'leave'],
} as const;
export type ScreenName = keyof typeof SCREEN_CALLS;

/**
 * Each screen's way out alone (HOR-8710): the character screen's and the hireling panel's close, the trade window's
 * leave. A screen opened in the camp, where nothing is logged, stayed open into a CONTINUE and its close was logged at
 * the run's first tick; its replay never showed it and refused the honest run ("no gear screen to press close on").
 * Pressed on a screen the replay doesn't have, a way out does nothing, as shutting a screen never moves the world; any
 * other press there still fails. Not the craft's leave (HOR-8111), which takes the run to its final fight.
 */
export const SCREEN_EXITS: Partial<Record<ScreenName, string>> = { gear: 'close', mercGear: 'close', town: 'leave' };

/**
 * The game's own calls a player makes in a run: the character screen (C) and the mercenary's panel (O) opened, the pad's
 * interact (to the smith, Tyrael or the nearest red portal), a potion
 * from the belt (1-4), the weapon set swapped (W), a skill (or her gear's) rested, stat points placed by the "+" or AUTO STATS, and the
 * harness's two steering calls a click would make (walk to a point, call the act's portal); a Tome's attribute and a
 * Book of Skill's tree chosen, a skill modifier set, AUTO STATS, PULL LOOT or AUTO OPEN CHESTS turned on or off, and the LOOT FILTER changed (`lootFilter`,
 * HOR-7689: unlogged, a replay kept the run's old filter, kept or sold the floor's gear otherwise, and parted; its lines
 * alone `lootRules`, a kept card's KEEP or SELL `lootTwin`, HOR-9443: lootFilter.ts lootCommand). And SAVE AND EXIT before a fallen
 * boss's portal (`leave`): what his portal would have done, the floor's gold, gems and chests the run's (HOR-7457). And
 * Baal's screen's ways on (`afterBaal`: 'onward' into the next difficulty, 'town' for Charsi's wares, 'end' for END THE
 * RUN), which change the world with no tick (HOR-7488: CONTINUE TO NIGHTMARE went unlogged, the act's last batch took
 * its checksum past it, and every run continued past Baal was refused by its replay).
 *
 * And the portals at an endgame level's end (`exitPortal`, HOR-8286; The Siege's act bosses' first as `siegeDoor`,
 * HOR-8155, which a log of its runs may still hold): 0 the blue Town Portal home, 1-4 a red one on (HOR-9240), a click,
 * a tap or the pad on it. A wrong one costs a whole act in The Siege, so it's never a step: the command is the only way through,
 * and the replay takes the one the log says.
 *
 * And one that does nothing (HOR-7466): `stop`, an online run's clock standing still before this tick, by its kind
 * ('pause': the Esc menu, a hidden page, the character screen, a smith's window; 'pick': the level-up's cards; 'load':
 * a loading screen), so the server credits the stop time a batch claims only where the log shows the run stood
 * (online/src/runs.ts). A replay presses it and nothing happens: the world doesn't tick while it stands.
 *
 * And `seed` (HOR-8421), no player's: where an online run's roll's wait ended on the page (sync.ts `settled`: its seed
 * in, or refused), so a replay takes nothing while it waits either, and settles it there (Game.ts replayMarked).
 */
export type GameCall = 'character' | 'merc' | 'interact' | 'drink' | 'swap' | 'rest' | 'gearRest' | 'spend' | 'autoStats' | 'walk' | 'portal' | 'tome' | 'tree' | 'mod' | 'autoStatsOn' | 'endPullOn' | 'openChestsOn' | 'lootFilter' | 'lootRules' | 'lootTwin' | 'stop' | 'leave' | 'afterBaal' | 'siegeDoor' | 'exitPortal' | 'seed';

export type Command = { screen: ScreenName; call: string; args: unknown[] } | { game: GameCall; args: unknown[] };

/** An item in a command: its run id, or the save's id for one outside the run. */
export type ItemRef = { $r: number } | { $s: string };

export interface ItemIndex {
  refOf(item: Item): ItemRef | null;
  find(ref: ItemRef): Item | null;
}

const isItem = (v: unknown): v is Item => typeof v === 'object' && v !== null && 'base' in v && 'rarity' in v && 'id' in v;

/** Arguments as plain data: items by reference, the numbers JSON can't hold by name, undefined kept in its place. */
export function encodeArgs(args: readonly unknown[], index: ItemIndex): unknown[] {
  const one = (v: unknown, depth: number): unknown => {
    if (v === undefined) return { $u: 1 };
    if (typeof v === 'number') return Number.isFinite(v) ? v : { $n: String(v) };
    if (v === null || typeof v !== 'object') return v;
    if (isItem(v)) {
      const ref = index.refOf(v);
      if (!ref) throw new Error(`a command names an item the run can't name again (${v.name})`);
      return ref;
    }
    if (depth > 4) throw new Error('a command argument nests too deep');
    if (Array.isArray(v)) return v.map((x) => one(x, depth + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, one(x, depth + 1)]));
  };
  return args.map((a) => one(a, 0));
}

/** encodeArgs undone: each item found again by its reference (null where it's gone, which the call then refuses). */
export function decodeArgs(args: readonly unknown[], index: ItemIndex): unknown[] {
  const one = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(one);
    const o = v as Record<string, unknown>;
    if ('$u' in o) return undefined;
    if ('$n' in o) return Number(o.$n);
    if ('$r' in o || '$s' in o) return index.find(o as ItemRef);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, one(x)]));
  };
  return args.map(one);
}

/**
 * Whether a command's arguments name an item the run no longer has (HOR-8079): one of their references finds nothing. The
 * page logs a press before it does anything, and a button can stand for an item already gone (a Codex read, its square
 * still drawn): there the press did nothing, so its replay does nothing either.
 */
export function namesGone(args: readonly unknown[], index: ItemIndex): boolean {
  const gone = (v: unknown): boolean => {
    if (v === null || typeof v !== 'object') return false;
    if (Array.isArray(v)) return v.some(gone);
    const o = v as Record<string, unknown>;
    if ('$r' in o || '$s' in o) return index.find(o as ItemRef) === null;
    if ('$u' in o || '$n' in o) return false;
    return Object.values(o).some(gone);
  };
  return args.some(gone);
}

/** A command's short name, for a replay's report: `levelUp.pick(0)`, `game.drink(2)`. */
export function describeCommand(c: Command): string {
  const name = 'screen' in c ? `${c.screen}.${c.call}` : `game.${c.game}`;
  return `${name}(${c.args.map((a) => JSON.stringify(a)).join(', ')})`;
}

/**
 * Whether a run's log marks where each roll's wait ended on the page (HOR-8421, the `seed` command; Game.ts
 * replaySeedMarks, set by tools/replay/play.ts): any act's turns or tail holding one. A log from a build before it has
 * none, and its replay keeps the rule it was proven by (Game.ts replayAct).
 */
export function marksSeeds(acts: ReadonlyMap<number, { turns: readonly { commands?: readonly unknown[] }[] }>, tails: readonly (readonly unknown[] | undefined)[]): boolean {
  const seed = (c: unknown) => typeof c === 'object' && c !== null && (c as { game?: unknown }).game === 'seed';
  for (const act of acts.values()) for (const t of act.turns) if (t.commands?.some(seed)) return true;
  return tails.some((tail) => !!tail?.some(seed));
}
