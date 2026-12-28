// The Diablo Clone (HOR-406, step 2 of HOR-2136's ubers; the design on HOR-406, 3 Nov): D2's single-player trigger, in
// the Terror tiers alone (the owner, 3 Nov: "only TZ"). A hero with Terror open sells a Stone of Jordan to a merchant
// (Charsi, Gheed, an act's blacksmith, or AUTO SELL's sale to Charsi), D2's two lines say so (its string table's 11004
// and 11005), and in her next Terror tier the first super unique to come is the Diablo Clone instead (stage.ts; never
// the Cow tier's Cow King, its boss as an act's is):
// monstats.txt's `diabloclone`, Diablo's own art, AI and skills (its BaseId and MonStatsEx are diablo's, so no colour of
// his own) with Armageddon besides (Diablogeddon, enemies.ts). He drops Annihilus, every time (treasureclassex.txt's
// ROP (H)). In D2 offline one Stone sold in a Hell game calls him; where Game.exe does it isn't in the named 1.14d
// code (reference/redivivus), so that rule is D2's as players know it.
//
//  - One Stone calls one Clone, who waits on that hero (`Save.clones`) till he's slain: a death, Save and Exit or a tier
//    cleared with him still standing keeps him coming, each try paid by its Stone. A Stone sold while he waits only
//    counts.
//  - A Stone counts once (`Save.sojSold`, its id), and a Stone that counted is spent: Charsi's Buy Back page never offers
//    it (meta.ts soldItems, HOR-9205; the owner, 7 Dec: "you should not be able to rebuy it"), so no buyer gets it back,
//    the server's buyBack save action neither. One sold with no tiers open counted nothing and stays on her page; one
//    bought back before HOR-9205 and sold again calls no one.
//  - A Stone sold by a hero with no Terror tier open counts for nothing, and the sale says so in one line of ours
//    (`sojUncounted`, HOR-9525): the rule's unchanged, the player told why no one comes.
//  - The chase ledger (chase.ts): the Stone is spent in the run he first comes in, Annihilus found where he falls.
//  - His fight: a tier's act boss of the act's numbers (enemies.ts statsAs), times D2's ratio of diabloclone's Hell row
//    to diablo's (CLONE_LIFE; his damage, speed and resistances are his row's), at D2's level 110 at the least. No doom:
//    he never ebbs away. Nor does he hold the waves or the boss (terrorWaves.ts): a hero who can't beat him still climbs.
import { chaseHeld } from './chase.ts';
import type { ClassName } from './classes/kit.ts';
import type { Item } from './items.ts';
import type { Save } from './meta.ts';
import { tierBossLevel, terrorOf } from './terror.ts';

/** The Stone of Jordan, as the game names it (items.ts UNIQUES). */
export const SOJ = 'The Stone of Jordan';

/** Whether `item` is a Stone of Jordan. */
export const isSoj = (item: Pick<Item, 'rarity' | 'name'>) => item.rarity === 'unique' && item.name === SOJ;

/** monstats.txt's Diablo Clone, and the kind he's drawn and fought as without it (an extraction from before HOR-406). */
export const CLONE_KIND = 'diabloclone';
export const CLONE_STAND_IN = 'diablo';
/** His name: monstats.txt's NameStr, Diablo's. */
export const CLONE_NAME = 'Diablo';
/** His Hell level (monstats.txt Level(H)), the least he comes at in a tier. */
export const CLONE_LEVEL = 110;
/** His Hell life over Diablo's (monstats.txt MinHP(H): 6,427 and 1,577), on a tier's act boss's. */
export const CLONE_LIFE = 6427 / 1577;

/** D2's two lines as a Stone calls him (string table 11004 and 11005), the count the save's Stones sold. */
export const soldLine = (count: number) => `${count} Stones of Jordan Sold to Merchants`;
export const WALKS_LINE = 'Diablo Walks the Earth';
/** Ours, not D2's (HOR-9525): a Stone sold with no Terror tier open, which counts for nothing. */
export const UNCOUNTED_LINE = "This Stone of Jordan doesn't count: your hero has no Terror tier open";

/** The Stones a save remembers selling, the latest: far more than any save sells. */
const SOLD_KEPT = 500;

/** A Clone waiting on a hero: the Stone that called him (its id). */
export interface CloneCall {
  soj: string;
}

/**
 * `cls` sells `item` to a merchant: a Stone of Jordan with her Terror tiers open calls the Clone, if none waits on her,
 * and counts. D2's lines to say, or null for any other sale: another item, no tiers, or a Stone sold before.
 */
export function sojSold(save: Save, cls: ClassName, item: Item): string[] | null {
  if (!isSoj(item) || !terrorOf(save, cls) || save.sojSold?.includes(item.id)) return null;
  save.sojSold = [...(save.sojSold ?? []), item.id].slice(-SOLD_KEPT);
  const lines = [soldLine(save.sojSold.length)];
  if (save.clones?.[cls]) return lines;
  save.clones = { ...save.clones, [cls]: { soj: item.id } };
  return [...lines, WALKS_LINE];
}

/**
 * The line for a Stone of Jordan `cls` sells with no Terror tier open (HOR-9525): it counts for nothing (sojSold), and
 * the sale says so and why. Null for any other sale. Changes nothing in the save.
 */
export const sojUncounted = (save: Save, cls: ClassName, item: Item): string[] | null => (isSoj(item) && !terrorOf(save, cls) ? [UNCOUNTED_LINE] : null);

/** The Clone waiting on `cls`, or null. */
export const cloneFor = (save: Save, cls: ClassName): CloneCall | null => save.clones?.[cls] ?? null;

/** `cls` slew him: he waits on her no more. */
export function cloneSlain(save: Save, cls: ClassName) {
  if (!save.clones?.[cls]) return;
  const { [cls]: _, ...rest } = save.clones;
  if (Object.keys(rest).length) save.clones = rest;
  else delete save.clones;
}

/**
 * The ledger's start for the Stones of Jordan (HOR-406): the first time the game takes a save up (`Save.sojLedger`;
 * Game.ts, as the game opens and as a save is brought in, never as a save is read, which leaves it as it is), each Stone
 * it holds (its stash, its Uniques tab, its heroes' bags and worn gear, the hand) goes on the chase ledger as a find
 * (chase.ts chaseHeld), so a Stone found before the Clone came in calls a vouched Annihilus as one found since. A save
 * marked edited gets its mark and none: what it held may be an editor's, and made legit again it stays out. Whether it
 * changed the save, for the caller to write.
 */
export function startSojLedger(save: Save): boolean {
  if (save.sojLedger) return false;
  save.sojLedger = true;
  if (save.leaderboard?.edited) return true;
  const lists = (record: Partial<Record<string, Item[]>> | undefined) => Object.values(record ?? {}).flatMap((list) => list ?? []);
  const held = [
    ...lists(save.stashTabs),
    ...(save.uniques ?? []),
    ...lists(save.inventoryByClass),
    ...Object.values(save.equippedByClass ?? {}).flatMap((worn) => Object.values(worn ?? {}).filter((item): item is Item => !!item)),
    ...(save.cursor ? [save.cursor.item] : []),
  ];
  chaseHeld(save, held.filter(isSoj).map((item) => item.id), 'soj');
  return true;
}

/** His monster level in tier `tier`: its act boss's, D2's 110 at the least. */
export const cloneLevel = (tier: number) => Math.max(CLONE_LEVEL, tierBossLevel(tier));

const ITEM_ID = /^[\w-]{1,32}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The Clones waiting from a stored save or a code, by class, as far as they make sense; any other is dropped. */
export function readClones(raw: unknown, classes: readonly ClassName[]): Save['clones'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['clones']> = {};
  for (const cls of classes) {
    const call = raw[cls];
    if (isRecord(call) && typeof call.soj === 'string' && ITEM_ID.test(call.soj) && Object.keys(call).length === 1) out[cls] = { soj: call.soj };
  }
  return Object.keys(out).length ? out : undefined;
}

/** The Stones sold from a stored save or a code: their ids, as far as they make sense. */
export function readSojSold(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = [...new Set(raw.filter((id): id is string => typeof id === 'string' && ITEM_ID.test(id)))].slice(-SOLD_KEPT);
  return ids.length ? ids : undefined;
}
