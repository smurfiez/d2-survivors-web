// Hiring at Kashya (HOR-1680, docs/design/2026-10-21-mercenaries.md §1, §4): who fights for each class, the hirelings
// it keeps with her, their prices, and how the save holds them. The run's mercenary himself is merc.ts's.
//
//  - One merc fights for a class at once; its kept heroes share him, as they share its gear (Save.equippedByClass).
//  - Hiring another type dismisses the one fighting, who waits with Kashya, name, picks and gear kept, and comes back
//    free. A class keeps one of each type, four at most: a new hire of a type it keeps replaces that one, and hands back
//    what that one wore (HOR-2347), never lost with him.
//  - The price is a tenth of D2's, as gold comes here at about a tenth of D2's pace: hireling.txt's Gold for the type
//    on Normal (HIRE_PRICE), and resurrection D2's min(7.5 × L², 50,000) (resurrectPrice).
//  - The first Rogue is free once Blood Raven has fallen to the class (D2's reward for Sisters' Burial Grounds).
//  - The save stays small (HOR-1338's lesson): a fixed record per type, nothing appended per event, and a reader that
//    keeps what makes sense and drops the rest, never refusing the save for it.
import type { ClassName } from './classes/kit.ts';
import type { Item } from './items.ts';

/**
 * D2's four hirelings, by the game's name for each (Kashya's, Greiz's, Asheara's and Qual-Kehk's men), and the Christmas
 * event's Frost Grump (HOR-9101, docs/design/2026-12-04-christmas-merc.md), a Frozen Horror in green of ours.
 */
export type MercType = 'rogue' | 'desert' | 'ironWolf' | 'barbarian' | 'frostGrump';

/** The level each type's hireling.txt Normal rows start at: D2 has no hireling below it, and none joins before. */
export const HIRE_LEVEL: Record<MercType, number> = { rogue: 3, desert: 9, ironWolf: 15, barbarian: 28, frostGrump: 15 };

/**
 * The types built (HOR-1680, the Rogue Scout; HOR-1683, the Desert Mercenary; HOR-1684, the Iron Wolf; HOR-1685, the
 * Barbarian; HOR-9101, the Frost Grump).
 */
export const BUILT: readonly MercType[] = ['rogue', 'desert', 'ironWolf', 'barbarian', 'frostGrump'];

/**
 * The types Kashya offers only while the Christmas event runs (HOR-9101, christmas.ts christmasOn): the Frost Grump. A
 * class that hired one keeps him for good, taken back free like any other.
 */
export const EVENT_ONLY: ReadonlySet<MercType> = new Set(['frostGrump']);

/** What Kashya's list says beside one of them (HOR-9101 §6): he leaves it after the event's last day. */
export const EVENT_HIRE = 'Christmas only, until 1 January';

/** One hireling a class has hired, fighting or waiting with Kashya. */
export interface MercRecord {
  /** His name: its place in his type's range of D2's names (MERC_NAMES' count), as the string tables list them. */
  name: number;
  /** His two picks (skill ids): his type's 1.14 Normal template (TEMPLATE) until his panel lets them change (HOR-1682). */
  picks: string[];
  /** Set as he falls, until he's resurrected; a closed tab keeps it. */
  dead?: true;
  /**
   * What he wears (his panel's, HOR-1682): D2's four hireling slots and two rings and an amulet (HOR-8679), by the hero's
   * slot names. A save from before has the four alone and reads as it is.
   */
  worn?: Partial<Record<MercSlot, Item>>;
}

/**
 * His slots, by the hero's equipment slots' names: D2's four (inventory.txt's Hireling2: rightArm, head, torso, leftArm),
 * then the amulet and two rings no D2 hireling wears (HOR-8679, the owner's "Rings and amulet", 26 Nov).
 */
export type MercSlot = 'weapon' | 'head' | 'body' | 'shield' | 'amulet' | 'ring1' | 'ring2';
export const MERC_SLOTS: readonly MercSlot[] = ['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2'];

/** A class's hirelings (Save.mercs). */
export interface Mercs {
  /** The type fighting for it; unset with none (none hired yet). */
  active?: MercType;
  /** One record a type it has hired, the ones not fighting waiting with Kashya. */
  hired: Partial<Record<MercType, MercRecord>>;
  /** Blood Raven has fallen to it and its first Rogue is owed free: set then, if it has never hired one, and gone once taken. */
  freeRogue?: true;
}

export const MERC_TYPES: readonly MercType[] = ['rogue', 'desert', 'ironWolf', 'barbarian', 'frostGrump'];

/** D2's names for the types, as Kashya's list says them. */
export const MERC_TYPE_NAMES: Record<MercType, string> = { rogue: 'Rogue Scout', desert: 'Desert Mercenary', ironWolf: 'Iron Wolf', barbarian: 'Barbarian', frostGrump: 'Frost Grump' };

/** The captain who sends each type to Kashya's list from his own town (§1: D2's Greiz, Asheara, Qual-Kehk); she has her own. */
export const SENT_BY: Partial<Record<MercType, string>> = { desert: 'Greiz', ironWolf: 'Asheara', barbarian: 'Qual-Kehk' };

/**
 * The Frost Grump's names, ours (D2 has none for him): a winter beast's grumbles. Proper names, as D2's are, kept in
 * English in every language.
 */
export const FROST_GRUMP_NAMES: readonly string[] = [
  'Gristlefrost', 'Snarlwick', 'Grumblehoof', 'Rimegrouch', 'Sourwind', 'Crankfang', 'Glumtooth', 'Bitterbrow', 'Frostgnarl', 'Scowlbeard',
  'Hailgrudge', 'Mutterclaw', 'Sleetsulk', 'Growlmire', 'Icegrumble', 'Grimsnow', 'Huffhorn', 'Chillsnarl', 'Boggrump', 'Wintergrouse',
];

/**
 * How many names each type has (hireling.txt NameFirst to NameLast: merc01-41, merca201-221, merca222-241, MercX101-167;
 * the Frost Grump's FROST_GRUMP_NAMES).
 */
export const MERC_NAMES: Record<MercType, number> = { rogue: 41, desert: 21, ironWolf: 20, barbarian: 67, frostGrump: FROST_GRUMP_NAMES.length };

/** A new hire's picks: his type's 1.14 Normal template (§2.2). */
export const TEMPLATE: Record<MercType, string[]> = {
  rogue: ['fireArrow', 'innerSight'],
  desert: ['jab', 'prayer'],
  ironWolf: ['fireBall', 'inferno'],
  barbarian: ['bash', 'stun'],
  // The design's (HOR-9101 §3): the Frozen Horror's own breath and a beast's blows.
  frostGrump: ['arcticBlast', 'maul'],
};

/** A tenth of hireling.txt's Gold for each type on Normal (100, 350, 1000 and 9000); the Frost Grump the Iron Wolf's (HOR-9101 §4). */
export const HIRE_PRICE: Record<MercType, number> = { rogue: 10, desert: 35, ironWolf: 100, barbarian: 900, frostGrump: 100 };

/** The act a type opens in, for the whole save, the first time any hero reaches it (Save.hireOpen); the Frost Grump from the start, while the event runs. */
export const OPENS_IN: Record<MercType, HireOpen> = { rogue: 1, desert: 2, ironWolf: 3, barbarian: 5, frostGrump: 1 };

/** The furthest act any hero has reached, as the hire list opens by it: Act IV opens no type of its own. */
export type HireOpen = 1 | 2 | 3 | 5;

/** D2's price to resurrect a hireling of `level`, min(7.5 × L², 50,000), at a tenth: 300 at level 20, 2,700 at 60, 5,000 at most. */
export function resurrectPrice(level: number) {
  return Math.round(Math.min(7.5 * level * level, 50_000) / 10);
}

/** The save's fields this file reads and writes. */
export interface HireSave {
  gold: number;
  mercs?: Partial<Record<ClassName, Mercs>>;
  hireOpen?: HireOpen;
}

/** `cls`'s hirelings, made empty if it has none. */
function mercsOf(save: HireSave, cls: ClassName): Mercs {
  save.mercs ??= {};
  return (save.mercs[cls] ??= { hired: {} });
}

/** The one fighting for `cls`, with his type, or null. */
export function activeMerc(save: HireSave, cls: ClassName): { type: MercType; record: MercRecord } | null {
  const mercs = save.mercs?.[cls];
  const type = mercs?.active;
  const record = type && mercs.hired[type];
  return type && record ? { type, record } : null;
}

/**
 * Whether the type is open to hire: built (BUILT) and its act reached by any hero, and one Kashya offers only during the
 * Christmas event (EVENT_ONLY) only with `christmas` (its day: christmas.ts, the server's stamp's online).
 */
export function hireable(save: HireSave, type: MercType, christmas = false) {
  return BUILT.includes(type) && OPENS_IN[type] <= (save.hireOpen ?? 1) && (!EVENT_ONLY.has(type) || christmas);
}

/** Notes act `index` (0-based) reached: the furthest act opens its type of hireling for the whole save. */
export function reachAct(save: HireSave, index: number): boolean {
  const open: HireOpen = index >= 4 ? 5 : index >= 2 ? 3 : index >= 1 ? 2 : 1;
  if (open <= (save.hireOpen ?? 1)) return false;
  save.hireOpen = open;
  return true;
}

/** Blood Raven fell to `cls`: its first Rogue is free, if it has never hired one. True if that's new. */
export function bloodRavenFell(save: HireSave, cls: ClassName): boolean {
  const mercs = mercsOf(save, cls);
  if (mercs.hired.rogue || mercs.freeRogue) return false;
  mercs.freeRogue = true;
  return true;
}

/** What hiring a new one of `type` costs `cls` now: free for its owed first Rogue. */
export function hirePrice(save: HireSave, cls: ClassName, type: MercType) {
  return type === 'rogue' && save.mercs?.[cls]?.freeRogue ? 0 : HIRE_PRICE[type];
}

/** What `record` wears, slot by slot (MERC_SLOTS' order). */
export function gearOf(record: MercRecord | undefined): Item[] {
  return MERC_SLOTS.flatMap((slot) => record?.worn?.[slot] ?? []);
}

/**
 * Hires a new `type` named `name` for `cls`, paid from the bank: he fights for it from now on, the one fighting before
 * waiting with Kashya. One of the same type already kept is replaced, and what he wore goes to `keep` (HOR-2347: the
 * hero's inventory or stash, meta.ts keepGear), as D2's hireling hands back what's taken off him. False when the gold
 * isn't there, and nothing changes.
 */
export function hire(save: HireSave, cls: ClassName, type: MercType, name: number, keep: (gear: Item[]) => void): boolean {
  const price = hirePrice(save, cls, type);
  if (save.gold < price) return false;
  save.gold -= price;
  const mercs = mercsOf(save, cls);
  if (type === 'rogue') delete mercs.freeRogue;
  const gear = gearOf(mercs.hired[type]);
  mercs.hired[type] = { name, picks: [...TEMPLATE[type]] };
  mercs.active = type;
  if (gear.length) keep(gear);
  return true;
}

/** Takes back the `type` waiting with Kashya, free: he fights for `cls` again, the one fighting waits. */
export function takeBack(save: HireSave, cls: ClassName, type: MercType): boolean {
  const mercs = save.mercs?.[cls];
  if (!mercs?.hired[type] || mercs.active === type) return false;
  mercs.active = type;
  return true;
}

/** Notes the one fighting for `cls` as fallen (World merc's death): dead till he gets up again (mercRose) or is resurrected. */
export function mercFell(save: HireSave, cls: ClassName) {
  const merc = activeMerc(save, cls);
  if (merc) merc.record.dead = true;
}

/** The one fighting for `cls` up again on his own in a run (HOR-8762, merc.ts MERC_BACK): his death forgotten, free. */
export function mercRose(save: HireSave, cls: ClassName) {
  const merc = activeMerc(save, cls);
  if (merc) delete merc.record.dead;
}

/** Resurrects the one fighting for `cls` at `level`, paid from the bank; false when he isn't dead or the gold isn't there. */
export function resurrect(save: HireSave, cls: ClassName, level: number): boolean {
  const merc = activeMerc(save, cls);
  const price = resurrectPrice(level);
  if (!merc?.record.dead || save.gold < price) return false;
  save.gold -= price;
  delete merc.record.dead;
  return true;
}

/**
 * ?merc=rogue (the balance harness's, config.ts): `cls` has `type` fighting for it, alive, hired free if it has none,
 * with `picks` (?mercpicks) where given. True when that changed the save.
 */
export function debugHire(save: HireSave, cls: ClassName, type: MercType, picks?: readonly string[] | null): boolean {
  const merc = activeMerc(save, cls);
  const wanted = picks?.length === 2 ? [...picks] : null;
  if (merc?.type === type && !merc.record.dead && (!wanted || wanted.join() === merc.record.picks.join())) return false;
  const mercs = mercsOf(save, cls);
  const kept = mercs.hired[type];
  if (kept) delete kept.dead;
  else mercs.hired[type] = { name: 0, picks: [...TEMPLATE[type]] };
  if (wanted) mercs.hired[type]!.picks = wanted;
  mercs.active = type;
  return true;
}

/** The gold ?hireall leaves in the bank at least: a Barbarian and a few resurrections. */
export const HIRE_ALL_GOLD = 20_000;

/** ?hireall (dev builds, config.ts): every type open to hire, and at least HIRE_ALL_GOLD in the bank. True when that changed the save. */
export function debugHireAll(save: HireSave): boolean {
  if (save.hireOpen === 5 && save.gold >= HIRE_ALL_GOLD) return false;
  save.hireOpen = 5;
  save.gold = Math.max(save.gold, HIRE_ALL_GOLD);
  return true;
}

/**
 * A hireling for the tools: his type, his two picks where not his template's (TEMPLATE), and with `jewels` the
 * jewellery the ladder dresses him in (HOR-8679, mercKit.ts mercJewels), else bare.
 */
export interface MercSpec {
  type: MercType;
  picks?: string[];
  jewels?: true;
}

/** A MercSpec as readMercSpec reads it: "desert:jab,holyFreeze", "rogue" for her template, "+jewels" after either. */
export const mercSpecName = (spec: MercSpec) => `${spec.picks ? `${spec.type}:${spec.picks.join(',')}` : spec.type}${spec.jewels ? '+jewels' : ''}`;

/**
 * A hireling as the tools name him (matrix.ts and the ladder's --merc, HOR-1683): his type, then his two picks if not
 * his template's, "desert:jab,holyFreeze", then "+jewels" for the ladder's jewellery (HOR-8679). Null for anything else.
 */
export function readMercSpec(spec: string): MercSpec | null {
  const jewels = spec.endsWith('+jewels');
  const read = readBareSpec(jewels ? spec.slice(0, -'+jewels'.length) : spec);
  return read && jewels ? { ...read, jewels: true } : read;
}

function readBareSpec(text: string): MercSpec | null {
  const [type, picks] = text.split(':');
  if (!isType(type)) return null;
  const list = picks?.split(',').filter(Boolean);
  return list?.length === 2 ? { type, picks: list } : picks === undefined ? { type } : null;
}

/** The level `type` joins a run at: D2's hire level, the first of his hireling.txt rows. */
export const joinsAt = (type: MercType) => HIRE_LEVEL[type];

// ——— Reading the save ———

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isType = (v: unknown): v is MercType => typeof v === 'string' && (MERC_TYPES as readonly string[]).includes(v);

/** A stored MercRecord as far as it makes sense, or null; his worn items each through the save's item reader. */
function readRecord(type: MercType, raw: unknown, readItem: (value: unknown) => Item | null): MercRecord | null {
  if (!isRecord(raw)) return null;
  const name = Number.isInteger(raw.name) && (raw.name as number) >= 0 ? (raw.name as number) % MERC_NAMES[type] : 0;
  const picks = Array.isArray(raw.picks) && raw.picks.length === 2 && raw.picks.every((p) => typeof p === 'string' && p.length < 40) ? (raw.picks as string[]) : [...TEMPLATE[type]];
  const worn: Partial<Record<MercSlot, Item>> = {};
  if (isRecord(raw.worn)) {
    for (const slot of MERC_SLOTS) {
      const item = raw.worn[slot] === undefined ? null : readItem(raw.worn[slot]);
      if (item) worn[slot] = item;
    }
  }
  return { name, picks, ...(raw.dead === true && { dead: true as const }), ...(Object.keys(worn).length && { worn }) };
}

/**
 * The stored Save.mercs, kept where it makes sense: known classes, known types, one record each, his worn items as
 * `readItem` reads any of the save's; whatever doesn't is dropped, never the save. `classes`: the classes the game
 * knows. Undefined with nothing to keep.
 */
export function readMercs(raw: unknown, classes: readonly ClassName[], readItem: (value: unknown) => Item | null = () => null): Partial<Record<ClassName, Mercs>> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Partial<Record<ClassName, Mercs>> = {};
  for (const cls of classes) {
    const entry = raw[cls];
    if (!isRecord(entry)) continue;
    const hired: Mercs['hired'] = {};
    if (isRecord(entry.hired)) {
      for (const type of MERC_TYPES) {
        const record = readRecord(type, entry.hired[type], readItem);
        if (record) hired[type] = record;
      }
    }
    const mercs: Mercs = { hired };
    if (isType(entry.active) && hired[entry.active]) mercs.active = entry.active;
    if (entry.freeRogue === true && !hired.rogue) mercs.freeRogue = true;
    if (mercs.active || Object.keys(hired).length || mercs.freeRogue) out[cls] = mercs;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The stored Save.hireOpen, or undefined if it isn't one. */
export function readHireOpen(raw: unknown): HireOpen | undefined {
  return raw === 1 || raw === 2 || raw === 3 || raw === 5 ? raw : undefined;
}
