// Tools of the Trade in the save (HOR-8111, craft.ts's rules): whether the mode is open to a class, the craft a class
// has under way, and the mode's two essences in the save's count (HOR-8315). The save's craft record is the account object's online
// (saveActions.ts craftOpen, craftStep, craftClaim): the server deals every card from the record's seed, which the
// action that opened it drew from its own (the server's) seed, and makes the item from the record alone.
import type { ClassName } from './classes/kit.ts';
import { CRAFT_UNLOCK, craftDone, dealtBefore, replayCraft, type CraftState, type CraftStep } from './craft.ts';
import { STASH_TABS, type StashTab } from './itemGrid.ts';
import type { Save } from './meta.ts';
import { DESTRUCTION_ESSENCE, HATRED_ESSENCE } from './items.ts';
import { essenceCount, spendFromCount } from './essences.ts';
import { terrorOf } from './terror.ts';

/**
 * A class's craft (Save.crafts): its seed and the hero's Magic Find as it opened, the steps taken so far (each pick,
 * reroll, raise and the leave), and the item it made once claimed (its id).
 */
export interface CraftRecord {
  seed: number;
  magicFind: number;
  steps: CraftStep[];
  claimed?: string;
  /** When it opened, the server's stamp online (ms): a run of the craft began at it or after. */
  at?: number;
  /**
   * The craft lines' edition it opened with (craft.ts CRAFT_EDITION, HOR-9424): its every card is dealt from that
   * edition's lines, so a line added since never changes an open craft's cards. None on a record opened before: 0.
   */
  edition?: number;
  /**
   * Whether its run ended with The Smith's fall (HOR-8624): false as it opens (saveActions.ts craftOpen), true once he
   * falls (craftWonBy: offline the page's at the fall, online the server's end of the won run). A run that ends any
   * other way (a death, SAVE AND EXIT, a closed tab, the server's silence) leaves it false: the item is lost, as the
   * death screen says. None on a record from before it, which reads as before.
   */
  won?: boolean;
  /**
   * Online, the run that won it was refused by its replay (HOR-8618's follow-up, saveActions.ts craftRefused): its item no
   * longer waits, so a new craft may replace it; Charsi still tries it again (a refusal re-asked and proven since).
   */
  refused?: true;
}

/** Whether the mode is open to `cls`: her hero has cleared Terror 100 (the class's best tier). */
export const craftUnlocked = (save: Save, cls: ClassName) => (terrorOf(save, cls)?.best ?? 0) >= CRAFT_UNLOCK;

/** `cls`'s craft record, or null for none. */
export function craftRecord(save: Save, cls: ClassName): CraftRecord | null {
  const record = save.crafts?.[cls];
  return record && typeof record === 'object' && Array.isArray(record.steps) ? record : null;
}

/**
 * Whether Charsi wears D2's "!" for `cls` (cainSearch.ts questGivers): the mode open and never played, or a crafted item
 * waiting at her to be collected (HOR-8740: it got no call).
 */
export const craftCalls = (save: Save, cls: ClassName) => craftUnlocked(save, cls) && (!craftRecord(save, cls) || claimable(cls, craftRecord(save, cls)));

/** The essences `cls` can pay a reroll or a raise with: the save's count of each (HOR-8315, essences.ts). */
export function craftEssences(save: Save, _cls: ClassName): { hatred: number; destruction: number } {
  return { hatred: essenceCount(save, HATRED_ESSENCE), destruction: essenceCount(save, DESTRUCTION_ESSENCE) };
}

/** Takes `count` essences of `base` from the save's count (HOR-8315), an emptied stack taken away. False, nothing taken, with fewer. */
export function spendCraftEssence(save: Save, _cls: ClassName, base: string, count = 1): boolean {
  return spendFromCount(save, base, count);
}

/** The craft `record` stands at, as its steps made it: every card dealt from its seed. Null for steps it refuses. */
export function craftOf(cls: ClassName, record: CraftRecord): CraftState | null {
  // Dealt as the build it opened in dealt it (HOR-9141, craft.ts dealtBefore): before 20261205.1, D2's uniques alone;
  // and from the lines' edition it opened with (HOR-9424, CraftRecord.edition): before it, no recipe line.
  const played = replayCraft(cls, record.seed, record.magicFind, record.steps, undefined, dealtBefore(record.at), record.edition ?? 0);
  return 'state' in played ? played.state : null;
}

/** Whether `record`'s craft is done (its picks taken, or left) and unclaimed, however its run ended. */
export function craftFinished(cls: ClassName, record: CraftRecord | null): boolean {
  if (!record || record.claimed) return false;
  const state = craftOf(cls, record);
  return !!state && craftDone(state) && state.picks.length > 0;
}

/**
 * Whether `record`'s item waits to be claimed: its craft done and unclaimed, and its run won (HOR-8624: once the picks
 * were done or the craft left, a death to The Smith, or SAVE AND EXIT, kept the item offline, and online Charsi's
 * Collect said "waits until the run is proven" for a run that died, for ever). Online the claim also asks the run's
 * proof (saveActions.ts craftClaim).
 */
export const claimable = (cls: ClassName, record: CraftRecord | null): boolean => craftFinished(cls, record) && record!.won !== false && !record!.refused;

/** Whether `record`'s item was refused with its run online (CraftRecord.refused) and is still unclaimed: Charsi says so. */
export const craftRefusedItem = (cls: ClassName, record: CraftRecord | null): boolean => craftFinished(cls, record) && record!.refused === true;

/**
 * `cls`'s craft's run has ended with The Smith's fall (HOR-8624): its record won, its item claimable. Offline the page's
 * at the fall (Game.ts craftWon); online the server's, as the won craft run ends (serverRules.ts endRun), for the record
 * that run opened alone: one opened at `since` (the run's start, ms) or after. True if it marked one.
 */
export function craftWonBy(save: Save, cls: ClassName, since?: number): boolean {
  const record = craftRecord(save, cls);
  if (!record || record.claimed || record.won !== false) return false;
  if (since !== undefined && (record.at ?? 0) < since) return false;
  record.won = true;
  return true;
}

/**
 * The stash tab hero `cls`'s crafted item `id` lies on once claimed, or null where it went into her inventory (HOR-9199):
 * with no room there the claim puts it on the stash's first tab with room (saveActions.ts craftClaim), and the banner
 * says which, as a player looking in her inventory took it for lost.
 */
export function craftStashTab(save: Save, cls: ClassName, id: string): StashTab | null {
  return STASH_TABS.find((tab) => save.stashTabs?.[tab === 'personal' ? cls : tab]?.some((item) => item.id === id)) ?? null;
}
