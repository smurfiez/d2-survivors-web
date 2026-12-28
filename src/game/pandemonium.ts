// The Pandemonium Event's keys and organs (HOR-6157, step 3 of HOR-2136's ubers; the design on HOR-2136, 3 Nov): D2's
// three keys, which open the mini-ubers (step 4), and their three organs, which open Uber Tristram (step 5).
//
//  - In Terror tiers alone (the owner, 3 Nov: "only TZ and tier level increases chances"), the Countess drops the Key of
//    Terror, the Summoner the Key of Hate and Nihlathak the Key of Destruction (treasureclassex.txt Countess Item (H),
//    Summoner (H), Nihlathak (H): five picks, one of them the key, at Terror's /players, which leaves next to no NoDrop),
//    times a tier's item pay (terrorAffixes.ts tierPay, +2% a tier), one drop a kill at most (combat.ts), which lays one
//    key, two 16% of the time and three 4% (HOR-6949, keyCount).
//  - They lie on the floor as D2's items (misc.txt pk1-pk3, mbr, dhn, bey, questItems.ts), walked onto as gold is
//    (Game.ts carry), never taking a cell: the save keeps each by its id (`Save.pandemonium`), its heroes' together, as
//    a shared tab is. The id is the chase ledger's find (chase.ts), and the step that spends a set spends those ids.
//  - The inventory panel shows the three keys with their counts in the stone right of the gold once the class's tiers
//    are open, their holders, what a set opens and the organs held in its hover box (keyRow, d2hud.ts inventoryKeys,
//    HOR-6490), and the waypoint's Terror row what the save holds (heldLines) and on Acts I, II and V who may drop
//    that act's key (keyHolderLine): no screen of their own.
//  - A set, one of each key (D2's cube recipe, cubemain.txt "Pandemonium key"), adds a row under the three Terror offers:
//    one of D2's three mini-uber levels (HOR-6176, acts/pandemonium.ts), its level one of those whose uber hasn't fallen
//    this cycle (uberLevelFor, uberDown, HOR-8936), as D2's portal opens a level not yet opened and stays open till its
//    uber falls. The three offers stay acts (HOR-8160, the owner's
//    option c: it took the first offer's place, Act I's most often, so a hero holding a set never saw Act I). Spending
//    it stays the player's choice, as D2's cube is: the set is spent only as that row is taken (spendKeys, cowLevel.ts
//    takeOffer), on the chase ledger in its run (Game.ts enterTier). Taken, it plays in an offer's place in the record
//    (uberOffer), which keeps three offers, as the build before reads them.
//  - The three organs, one of each (cubemain.txt "Pandemonium Finale"), add an Uber Tristram row the same way (HOR-6185,
//    finaleOffer), spent the same way (spendOrgans).
import { SimMath } from './simMath.ts';
import { FINALE_ACT, UBER_LEVEL, UBER_LEVELS, UBERS, isUberLevel, type UberLevel } from './acts/pandemonium.ts';
import type { HoverLine } from './cardLayout.ts';
import type { Item } from './items.ts';
import type { Save } from './meta.ts';
import { QUEST_ITEMS, type QuestItemKind } from './questItems.ts';
import type { TerrorOffer, TerrorRecord } from './terror.ts';
import { tierPay } from './terrorAffixes.ts';
import { tierBossLevel } from './terror.ts';

/** D2's three keys (misc.txt pk1-pk3) and three organs (mbr, dhn, bey), by code. */
export const KEY_CODES = ['pk1', 'pk2', 'pk3'] as const;
export const ORGAN_CODES = ['mbr', 'dhn', 'bey'] as const;
export type KeyCode = (typeof KEY_CODES)[number];
export type OrganCode = (typeof ORGAN_CODES)[number];
export type PandemoniumCode = KeyCode | OrganCode;
const CODES: readonly PandemoniumCode[] = [...KEY_CODES, ...ORGAN_CODES];

/** Each code's quest item (questItems.ts QUEST_ITEMS). */
export const PANDEMONIUM: Record<PandemoniumCode, QuestItemKind> = {
  pk1: 'terrorKey',
  pk2: 'hateKey',
  pk3: 'destructionKey',
  mbr: 'brain',
  dhn: 'horn',
  bey: 'eye',
};

/** A pick's chance of a key in D2's treasure class: its Prob over the class's own, with no NoDrop. */
const pick = (prob: number, total: number) => prob / total;
/**
 * Each key's holder (his event's id, acts/*.ts) and his kill's chance of it before a tier's pay: 1 - (1 - a pick's)^5.
 * Countess Item (H) 1 in 49, Summoner (H) 1 in 37, Nihlathak (H) 1 in 42: 9.8%, 12.8% and 11.4%. With the act he
 * comes in (0-4) and what the game says of him (HOR-6490): who drops the key, in the inventory's hover box; that he may,
 * on his act's Terror rows on the waypoint; and that he's come, in a tier.
 */
export const KEY_HOLDERS: Record<string, { key: KeyCode; chance: number; act: number; dropped: string; may: string; here: string }> = {
  'the-countess': {
    key: 'pk1',
    chance: 1 - SimMath.pow(1 - pick(1, 49), 5),
    act: 0,
    dropped: 'Dropped by the Countess, Act I',
    may: 'The Countess may drop a Key of Terror',
    here: 'The Countess is here',
  },
  'the-summoner': {
    key: 'pk2',
    chance: 1 - SimMath.pow(1 - pick(1, 37), 5),
    act: 1,
    dropped: 'Dropped by the Summoner, Act II',
    may: 'The Summoner may drop a Key of Hate',
    here: 'The Summoner is here',
  },
  'nihlathak-boss': {
    key: 'pk3',
    chance: 1 - SimMath.pow(1 - pick(1, 42), 5),
    act: 4,
    dropped: 'Dropped by Nihlathak, Act V',
    may: 'Nihlathak may drop a Key of Destruction',
    here: 'Nihlathak is here',
  },
};

/** `key`'s holder. */
const holderOf = (key: KeyCode) => Object.values(KEY_HOLDERS).find((h) => h.key === key)!;

/** The line a Terror row of act `act` (0-4) adds on the waypoint, who may drop that act's key, or null (HOR-6490). */
export const keyHolderLine = (act: number): string | null => Object.values(KEY_HOLDERS).find((h) => h.act === act)?.may ?? null;

/**
 * Whether act `act` (0-4)'s Terror tiers hold no key holder (KEY_HOLDERS): Acts III and IV, whose act boss drops one more
 * Burning Essence of Terror in a key's place (HOR-6864, pickups.ts actBossEssences). Read from KEY_HOLDERS, so a key
 * moved or added moves the bonus with it.
 */
export const keylessAct = (act: number) => !Object.values(KEY_HOLDERS).some((h) => h.act === act);

/** The banner a super unique's event comes in with in a tier, as he holds a key (HOR-6490), or null. */
export const keyHolderHere = (eventId: string): string | null => KEY_HOLDERS[eventId]?.here ?? null;

/** The key a super unique's event holds, or null. */
export const keyOf = (eventId: string): KeyCode | null => KEY_HOLDERS[eventId]?.key ?? null;

/**
 * The drops `key`'s holder makes a kill at tier `tier`, on average: his own chance times the tier's item pay, at most one
 * sure drop, then times `bonus` where the run pays keys otherwise (combat.ts kill): the Pit's half (pit.ts
 * PIT_KEY_SHARE, HOR-8179), The Infernal Siege's bonus (siege/siege.ts SIEGE_RULES.infernal.keys, HOR-8155). The bonus
 * comes after the cap (HOR-8246): before it, the tier's pay took the chance past 1 by about Terror 300-700 and neither
 * bonus counted deeper. So the Pit's is half a sure drop past it, and The Infernal Siege's can pass 1: a second drop at
 * the part over it (keyDrops).
 */
export function keyChance(key: KeyCode, tier: number, bonus = 1) {
  return Math.min(1, holderOf(key).chance * tierPay(tier, []).items) * bonus;
}

/**
 * The drops a holder makes for `chance` (keyChance's) and a draw in [0, 1): its whole drops, and one more where the draw
 * falls under what's left. One draw, as the roll was before HOR-8246, so a chance up to 1 rolls as it did.
 */
export function keyDrops(chance: number, draw: number) {
  const whole = Math.floor(chance);
  return whole + (draw < chance - whole ? 1 : 0);
}

/**
 * How many keys a key's drop lays (HOR-6949, a player's idea): more than one 1 in 5, two 16% and three 4%, else one: 1.24 keys a drop on average.
 */
export const KEY_COUNT_ODDS = { two: 0.16, three: 0.04 } as const;

/** The keys a key's drop lays for a draw in [0, 1): three at its top 4%, two at the 16% below, else one. */
export function keyCount(draw: number): 1 | 2 | 3 {
  if (draw >= 1 - KEY_COUNT_ODDS.three) return 3;
  return draw >= 1 - KEY_COUNT_ODDS.three - KEY_COUNT_ODDS.two ? 2 : 1;
}

/** The code of a key or organ `item` is, or null. */
export function pandemoniumCode(item: Pick<Item, 'type' | 'base'>): PandemoniumCode | null {
  return item.type === 'quest' && (CODES as readonly string[]).includes(item.base) ? (item.base as PandemoniumCode) : null;
}

/** A new key or organ, as it drops: a quest item of no quest, its id the ledger's. */
export function pandemoniumItem(code: PandemoniumCode, id: string): Item {
  const def = QUEST_ITEMS[PANDEMONIUM[code]];
  return { id, base: code, type: 'quest', rarity: 'unique', name: def.name, level: 0, mods: [] };
}

/** How many of `code` the save holds. */
export const held = (save: Save, code: PandemoniumCode) => save.pandemonium?.[code]?.length ?? 0;

/** The most of a kind a save keeps: far past any set a climb gathers. */
const HELD_MOST = 999;

/**
 * A key or organ walked onto (Game.ts carry, which logs its find on the chase ledger): on the save by its id. Its code,
 * or null for an item of no such code.
 */
export function takePandemonium(save: Save, item: Item): PandemoniumCode | null {
  const code = pandemoniumCode(item);
  if (!code) return null;
  const ids = save.pandemonium?.[code] ?? [];
  if (!ids.includes(item.id) && ids.length < HELD_MOST) save.pandemonium = { ...save.pandemonium, [code]: [...ids, item.id] };
  return code;
}

/**
 * The banner a key or organ walked onto shows (Game.ts carry): its D2 name, the save's count now and where that count
 * is, "Key of Hate: 1 · in your inventory" (HOR-6409: players looked for it in the inventory and read it as lost; since
 * HOR-6490 the inventory panel shows it, keyRow).
 */
export const takenLine = (save: Save, code: PandemoniumCode) => `${QUEST_ITEMS[PANDEMONIUM[code]].name}: ${held(save, code)} · in your inventory`;

/** The keys, and the organs, once the save holds one of the three. */
const heldGroups = (save: Save) => [KEY_CODES, ORGAN_CODES].filter((codes) => codes.some((c) => held(save, c) > 0));

/**
 * What the save holds, a line an item, its D2 name and count, for the keys once it holds one of them, and so for the
 * organs: "Key of Terror: 2", "Key of Hate: 0", "Key of Destruction: 1". Empty with none.
 */
export function heldLines(save: Save): string[] {
  return heldGroups(save).flatMap((codes) => codes.map((c) => `${QUEST_ITEMS[PANDEMONIUM[c]].name}: ${held(save, c)}`));
}

/** A key's or organ's count in the inventory's row (HOR-6490): its code, D2 name and how many the save holds. */
export interface HeldCount {
  code: PandemoniumCode;
  name: string;
  count: number;
}

/** What the inventory panel shows of the keys (HOR-6490, d2hud.ts inventoryKeys): their counts, and its hover box. */
export interface KeyRow {
  /** The three keys in KEY_CODES' order (Terror, Hate, Destruction), none held among them as much as any. */
  keys: HeldCount[];
  /** The box's lines; the organs' line, once any is held, has their pictures and counts (`icons`). */
  lines: HoverLine[];
}

/** What a set does, and where keys come from, in the box's blue. */
export const KEYS_DROP = 'They drop in Terror tiers only, more often the higher the tier';
export const KEYS_SET = 'One of each adds a Pandemonium level beside your Terror offers';
export const ORGANS_SET = "Mephisto's Brain, Diablo's Horn and Baal's Eye: one of each opens Uber Tristram";

const countOf = (save: Save, code: PandemoniumCode): HeldCount => ({ code, name: QUEST_ITEMS[PANDEMONIUM[code]].name, count: held(save, code) });

/**
 * The inventory panel's keys (HOR-6490): each with its count, and the hover box: each key's name and count in gold and
 * who drops it where in white, then in blue that they drop in Terror tiers alone and what a set opens; once the save
 * holds an organ, the three organs' pictures with their counts and what their set opens. Display only: the save keeps
 * them as it always has.
 */
export function keyRow(save: Save): KeyRow {
  const keys = KEY_CODES.map((code) => countOf(save, code));
  const organs = ORGAN_CODES.map((code) => countOf(save, code));
  const gap: HoverLine = { text: '', color: 'white' };
  const lines: HoverLine[] = [
    ...keys.flatMap(({ code, name, count }): HoverLine[] => [
      { text: `${name}: ${count}`, color: 'gold' },
      { text: holderOf(code as KeyCode).dropped, color: 'white' },
    ]),
    gap,
    { text: KEYS_DROP, color: 'blue' },
    { text: KEYS_SET, color: 'blue' },
    ...(organs.some((o) => o.count > 0)
      ? [gap, { text: organs.map((o) => `${o.name}: ${o.count}`).join(' · '), color: 'white' as const, icons: organs.map((o) => ({ code: o.code, count: o.count })) }, { text: ORGANS_SET, color: 'blue' as const }]
      : []),
  ];
  return { keys, lines };
}

/** One of each key, in KEY_CODES' order: their ids. */
export type KeySet = readonly [string, string, string];

/** The set the save holds, the oldest of each key, or null without one of each. */
export function keySet(save: Save): KeySet | null {
  const ids = KEY_CODES.map((code) => save.pandemonium?.[code]?.[0]);
  return ids.every((id): id is string => !!id) ? (ids as unknown as KeySet) : null;
}

/**
 * The levels a set may open now: those whose uber hasn't fallen this cycle (Save.pandemoniumDone, uberDown), all three
 * once a cycle is done. A death or a timeout in one leaves it here (HOR-8936).
 */
export function levelsLeft(save: Save): UberLevel[] {
  const left = UBER_LEVELS.filter((level) => !save.pandemoniumDone?.includes(level));
  return left.length ? left : [...UBER_LEVELS];
}

/** A string's FNV-1a hash, for a roll that stands as long as what it's rolled from. */
function hashOf(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}

/**
 * The level set `keys` opens: one of those left, rolled by the keys' own ids, so it stands while the same set is held
 * and the waypoint and the campfire agree, as D2 rolls its portal's level.
 */
export function uberLevelFor(save: Save, keys: KeySet): UberLevel {
  const left = levelsLeft(save);
  return left[hashOf(keys.join(':')) % left.length];
}

/**
 * Which of `record`'s offers a Pandemonium level's run plays in, or -1: the one taken (it's under way), else, while the
 * save holds a set, the first that is neither the farm's (`farm`, terror.ts farmOffer: one a save still holds) nor
 * a taken Uber Tristram's. The waypoint shows the level as a row of its own beside the three offers (cowLevel.ts
 * offersShown, HOR-8160); only once that row is taken does the level stand in this offer's place in the record, which
 * keeps three offers, as the build before reads them. Its tier and affixes are this offer's.
 */
export function uberOffer(record: TerrorRecord, save: Save, farm: number): number {
  const taken = record.offers.findIndex((offer) => offer.uber);
  if (taken >= 0) return taken;
  return keySet(save) ? record.offers.findIndex((offer, i) => i !== farm && !offer.cow && !offer.finale) : -1;
}

/** `offer` turned into `level`'s run, its tier and affixes kept, and with `keys` the set it takes, for the ledger. */
export const uberOf = (offer: TerrorOffer, level: UberLevel, keys?: KeySet): TerrorOffer => ({ ...offer, act: UBERS[level].act, uber: level, ...(keys && { keys: [...keys] }) });

/** An uber's monster level in tier `tier`: its act boss's, D2's 110 at the least (clone.ts cloneLevel's rule). */
export const uberLevel = (tier: number) => Math.max(UBER_LEVEL, tierBossLevel(tier));

/** One of each organ, in ORGAN_CODES' order (Mephisto's Brain, Diablo's Horn, Baal's Eye): their ids. */
export type OrganSet = readonly [string, string, string];

/** The organs the save holds for Uber Tristram, the oldest of each, or null without one of each. */
export function organSet(save: Save): OrganSet | null {
  const ids = ORGAN_CODES.map((code) => save.pandemonium?.[code]?.[0]);
  return ids.every((id): id is string => !!id) ? (ids as unknown as OrganSet) : null;
}

/**
 * Which of `record`'s offers Uber Tristram's run plays in (HOR-6185), or -1: the one taken (it's under way), else, while
 * the save holds an organ set, the first that is neither the farm's (`farm`) nor a key set's level's (`uber`). Shown as a
 * row of its own beside the offers (HOR-8160), as uberOffer's.
 */
export function finaleOffer(record: TerrorRecord, save: Save, farm: number, uber: number): number {
  const taken = record.offers.findIndex((offer) => offer.finale);
  if (taken >= 0) return taken;
  return organSet(save) ? record.offers.findIndex((offer, i) => i !== farm && i !== uber && !offer.cow && !offer.uber) : -1;
}

/** `offer` turned into Uber Tristram, its tier and affixes kept, and with `organs` the set it takes, for the ledger. */
export const finaleOf = (offer: TerrorOffer, organs?: OrganSet): TerrorOffer => ({ ...offer, act: FINALE_ACT, finale: true, ...(organs && { organs: [...organs] }) });

/** What Uber Tristram's offer costs, on its row's hover box. */
export const FINALE_COST = "Takes Mephisto's Brain, Diablo's Horn and Baal's Eye";

/** The organ set `organs` goes into Uber Tristram's run: off the save. The caller writes it. */
export function spendOrgans(save: Save, organs: OrganSet) {
  const held = { ...save.pandemonium };
  ORGAN_CODES.forEach((code, i) => {
    const ids = (held[code] ?? []).filter((id) => id !== organs[i]);
    if (ids.length) held[code] = ids;
    else delete held[code];
  });
  if (Object.keys(held).length) save.pandemonium = held;
  else delete save.pandemonium;
}

/** What a Pandemonium offer costs, on its row's hover box. */
export const UBER_COST = 'Takes a Key of Terror, a Key of Hate and a Key of Destruction';

/**
 * The set `keys` goes into `level`'s run: off the save. The level is done this cycle only once its uber falls
 * (uberDown, HOR-8936: it was done as its set was spent, so a first death in Matron's Den cost the Den till the cycle
 * started over). The caller writes the save.
 */
export function spendKeys(save: Save, keys: KeySet, _level: UberLevel) {
  const held = { ...save.pandemonium };
  KEY_CODES.forEach((code, i) => {
    const ids = (held[code] ?? []).filter((id) => id !== keys[i]);
    if (ids.length) held[code] = ids;
    else delete held[code];
  });
  if (Object.keys(held).length) save.pandemonium = held;
  else delete save.pandemonium;
}

/**
 * The levels done this cycle after `level`'s uber falls, from `done` (pure, for the server's check too: runPatch.ts
 * ruleFault): `level` among them once; with the third the cycle is done (undefined), and the next begins.
 */
export function doneAfter(done: readonly UberLevel[] | undefined, level: UberLevel): UberLevel[] | undefined {
  const now = [...(done ?? []).filter((d) => d !== level), level];
  return now.length < UBER_LEVELS.length ? now : undefined;
}

/**
 * `level`'s uber has fallen (HOR-8936, the owner's 3 Dec: "if that feels better fit, do it"): the level is done this
 * cycle, as D2's portal stays open till its uber falls (win.ts winAtFall). The caller writes the save.
 */
export function uberDown(save: Save, level: UberLevel) {
  const done = doneAfter(save.pandemoniumDone, level);
  if (done) save.pandemoniumDone = done;
  else delete save.pandemoniumDone;
}

/** The levels taken this cycle from a stored save or a code, each once, two at most; anything else is dropped. */
export function readPandemoniumDone(raw: unknown): UberLevel[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const done = [...new Set(raw.filter(isUberLevel))];
  return done.length && done.length < UBER_LEVELS.length ? done : undefined;
}

const ITEM_ID = /^[\w-]{1,32}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The keys and organs from a stored save or a code, by code, as far as they make sense; any other is dropped. */
export function readPandemonium(raw: unknown): Save['pandemonium'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['pandemonium']> = {};
  for (const code of CODES) {
    const ids = raw[code];
    if (!Array.isArray(ids)) continue;
    const kept = [...new Set(ids.filter((id): id is string => typeof id === 'string' && ITEM_ID.test(id)))].slice(0, HELD_MOST);
    if (kept.length) out[code] = kept;
  }
  return Object.keys(out).length ? out : undefined;
}
