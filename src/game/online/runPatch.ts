// What a run changes in an online save, sent in its batches (HOR-7089; the design, section 5): the game's copy against
// the save the server last confirmed, as a list of changes by path, which the server applies to its own and checks.
// Plain data and plain code, no game imports: the account object (online/src/runs.ts) and the game (run.ts) run the
// same diff and the same apply, so the server's save after a batch is the game's copy as the batch was sent.
//
// A run plays on the game's copy as offline play does on the device's save: her experience, the gold she banks, what
// she picks up and drops, her saved run at each act's start, Cain's quests, a Hardcore burial. None of it is a save
// action (docs/reference/save-actions.md "At a run's end"): the game claims it, the server checks it at once (the
// rules below and runs.ts's gains) and later proves it by replay (phase 6). What a run never changes is refused:
// Charsi's, Gheed's and Akara's rolls (the server's seeds roll them, in the camp's actions and at a run's end), the
// ranks bought, the save's identity, another hero's record and the glow.
import { SEEN_NOTES, stableJson } from '../../../online/src/saveHash.ts';
import { christmasRun } from '../christmas.ts';

/** One change: the value at `path` set, or taken out where `value` is absent. */
export interface PatchOp {
  path: string[];
  value?: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The changes that make `before` into `after`: records compared key by key, anything else (a number, a list, an item
 * list) replaced whole where it differs. The server's save after them is `after` as it is, its empty lists and records
 * too (HOR-7458): the hash leaves those out (saveHash.ts), but the online page reads the server's save as it is, and a
 * bank made with no card banished came back without its list, and her next run threw on it. A record made or taken out
 * is said field by field, so each change names the deepest place it touches; one taken out goes whole after them.
 * Given `cls`, the run's class, an empty list or record alone (which changes no meaning: a screen's empty grid, a
 * save from before HOR-7458 the copy holds them in) is left out where the run may not write (forbidden), so it
 * refuses no batch.
 */
export function diffSave(before: unknown, after: unknown, cls?: string): PatchOp[] {
  // Never a seen note the copy alone holds (HOR-7748, saveHash.ts SEEN_NOTES): the camp writes them on the copy, not as
  // actions, so the server's save may lack them, and a batch re-based on it (run.ts, `differs`) wrote the Dark
  // Wanderer's name, which no run may: the honest run refused. A burial still takes her one-hero note out (ONLY_GONE).
  return diff(before, after, [], cls).filter((op) => !SEEN_NOTES.has(op.path[0]) || (op.path[0] === 'oneHeroNote' && op.value === undefined));
}

function diff(a: unknown, b: unknown, path: string[], cls: string | undefined): PatchOp[] {
  if (isRecord(a) && isRecord(b)) {
    const ops: PatchOp[] = [];
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) ops.push(...diff(a[key], b[key], [...path, key], cls));
    // A record emptied keeps its place, as the copy holds it: `equippedByClass` with nothing worn (pruned whole, the
    // next page's game broke on it).
    return ops;
  }
  if (fullJson(a) === fullJson(b)) return [];
  // An empty list or record alone, where the run may not write: left as it is.
  if (cls !== undefined && stableJson({ k: a }) === stableJson({ k: b }) && forbidden({ path, ...(b !== undefined && { value: b }) }, cls)) return [];
  if (b === undefined) {
    if (!isRecord(a)) return [{ path }];
    const emptied = diff(a, {}, path, cls);
    // A record the copy dropped once empty (meta.ts tidyHero's `heroes`, HOR-7457) where the run may not drop it whole:
    // what's in it goes, and the record left empty on the server hashes as the copy's none (saveHash.ts).
    if (cls !== undefined && forbidden({ path }, cls)) return emptied;
    return [...emptied, { path }];
  }
  if (isRecord(b)) {
    const made = diff({}, b, path, cls);
    // Something else there before goes first; a record with nothing in it is made as it is.
    return [...(a === undefined ? [] : [{ path }]), ...(made.length ? made : [{ path, value: {} }])];
  }
  return [{ path, value: b }];
}

/** `value` as JSON with each record's keys in order and its undefined fields left out, empty lists and records kept. */
function fullJson(value: unknown): string | undefined {
  if (value === undefined || typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => fullJson(v) ?? 'null').join(',')}]`;
  const parts: string[] = [];
  for (const key of Object.keys(value).sort()) {
    const v = fullJson((value as Record<string, unknown>)[key]);
    if (v !== undefined) parts.push(`${JSON.stringify(key)}:${v}`);
  }
  return `{${parts.join(',')}}`;
}

/** `ops` on a copy of `save` (never changed): the new save, or why the changes don't fit it. */
export function applyPatch<T>(save: T, ops: readonly PatchOp[]): { ok: true; save: T } | { ok: false; why: string } {
  return applyPatchOn(structuredClone(save), ops);
}

/**
 * `ops` on `save` itself, no copy (HOR-8536: the server's save mid-run is the stored one with each held batch's patch
 * applied in turn, and a copy of the whole save for each was dozens a batch). Each op's value is copied in, never
 * shared. Where the changes don't fit, `save` may be part changed: only for a save that's thrown away then.
 */
export function applyPatchOn<T>(save: T, ops: readonly PatchOp[]): { ok: true; save: T } | { ok: false; why: string } {
  const out = save as unknown as Record<string, unknown>;
  for (const op of ops) {
    if (!Array.isArray(op.path) || !op.path.length || op.path.some((p) => typeof p !== 'string' || p === '__proto__' || p === 'constructor' || p === 'prototype')) return { ok: false, why: 'path' };
    let at: Record<string, unknown> = out;
    for (const key of op.path.slice(0, -1)) {
      const next = at[key];
      if (next === undefined) at[key] = {};
      else if (!isRecord(next)) return { ok: false, why: `path ${op.path.join('.')}` };
      at = at[key] as Record<string, unknown>;
    }
    const last = op.path[op.path.length - 1];
    if ('value' in op && op.value !== undefined) at[last] = structuredClone(op.value);
    else {
      delete at[last];
      prune(out, op.path);
    }
  }
  return { ok: true, save: out as unknown as T };
}

/** The save's top-level keys it holds only while they hold something (prune takes them out emptied). */
const OPTIONAL_TOP = new Set(['cursor']);

/**
 * What a removal left empty along `path` taken out too (HOR-7090): a record emptied field by field (diffSave says a
 * record that went as its fields) kept its empty lists and records, which stableJson counts as absent, so the copy and
 * the server's save hashed the same while the server's held a husk (a hand's `cursor` of `{ item: { mods: [] } }`),
 * and the next page to load it broke on it.
 */
function prune(save: Record<string, unknown>, path: readonly string[]) {
  // Only the hand: the save's own records stay as they are, emptied (`equippedByClass` with nothing worn, which the
  // next page reads as it is: pruned whole, the page's game broke on it).
  if (!OPTIONAL_TOP.has(path[0])) return;
  for (let depth = path.length - 1; depth > 0; depth--) {
    let parent: Record<string, unknown> = save;
    for (const key of path.slice(0, depth - 1)) {
      const next = parent[key];
      if (!isRecord(next)) return;
      parent = next;
    }
    const key = path[depth - 1];
    if (stableJson({ k: parent[key] }) !== 'null') return;
    delete parent[key];
  }
}

/**
 * A save from before HOR-7458 made whole again, in place, as the server loads it (online/src/account.ts): what the
 * diff never sent, the empty lists and records a reader takes as there (a bank's banished cards, which threw as her
 * next run started; a worn item's mods, without which no check of the server's counts it an item). Only what's
 * missing goes in, each empty, so the save means what it did and hashes the same (saveHash.ts); a whole save is
 * left as it is. Plain data, the game's shapes named here: resume.ts SavedRun, items.ts Item, terror.ts
 * TerrorRecord, hire.ts Mercs and MercRecord, skillModSave.ts ModRecord.
 */
export function mendSave<T>(save: T): T {
  if (!isRecord(save)) return save;
  const lists = (record: unknown, keys: readonly string[]) => {
    if (isRecord(record)) for (const key of keys) if (record[key] === undefined) record[key] = [];
  };
  const records = (record: unknown, keys: readonly string[]) => {
    if (isRecord(record)) for (const key of keys) if (record[key] === undefined) record[key] = {};
  };
  const savedRun = (run: unknown) => {
    if (!isRecord(run)) return;
    lists(run.build, ['skills', 'banished', 'history']);
    records(run.build, ['passives']);
    lists(run.run, ['pendingChests']);
  };
  const hero = (h: unknown) => {
    if (!isRecord(h)) return;
    savedRun(h.kept);
    savedRun(h.run);
  };
  const each = (record: unknown, then: (v: unknown) => void) => {
    if (isRecord(record)) Object.values(record).forEach(then);
  };
  each(save.heroes, hero);
  each(save.retired, (list) => Array.isArray(list) && list.forEach(hero));
  each(save.terror, (record) => lists(record, ['offers']));
  each(save.mercs, (mercs) => {
    records(mercs, ['hired']);
    if (isRecord(mercs)) each(mercs.hired, (merc) => lists(merc, ['picks']));
  });
  each(save.skillMods, (mods) => records(mods, ['on']));
  // Every item, wherever it lies: one in a record (worn, in the hand, a mercenary's) was made field by field.
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isRecord(value)) return;
    if (typeof value.id === 'string' && typeof value.base === 'string' && typeof value.rarity === 'string') lists(value, ['mods']);
    Object.values(value).forEach(walk);
  };
  walk(save);
  return save;
}

/**
 * What a run writes in a save (HOR-7598), and nothing else: a modded game's batch wrote whatever a list of what it may
 * not left out (Pandemonium's keys, Terror offers, the Clone, retired copies), and no replay looked at it. Each place
 * a run writes has its rule here (`ruleFault`, `runFault`) or in the game's (serverRules.ts runWriteFault); a place
 * named nowhere is refused. What a run never writes: the server's rolls (Charsi's stock, gamble and Imbue base, Akara's
 * wares), the ranks and Imbues bought, the paid re-drafts, the LOOT FILTER, the save's identity (version, birth, mode,
 * leaderboard mark), the camp's own notes and repairs, the old leaderboard's life records, another hero's records.
 *
 * Every hero's (`ACCOUNT`, any field in it): her gold banked, the best times, the hand, the run under way, the Codex's
 * and the thief's luck, the hire list's acts, the Shattered Light, the stash's tabs (another class's personal tab
 * never) and the Uniques tab, Charsi's buy-back page and the Stones of Jordan sold, Pandemonium's keys and organs and the
 * levels they opened, the essences' count (HOR-8315), the chase ledger, Hardcore's fallen, the inventory's hint and
 * Baal's kept note, each shown once, and the waves' mark, set once as Hell's Baal first opens a hero's tiers (meta.ts markWaves; ruleFault, HOR-7707).
 */
const ACCOUNT: ReadonlySet<string> = new Set([
  'gold', 'bestTimes', 'continuedBest', 'cursor', 'underway', 'codexDry', 'thiefDry', 'hireOpen', 'light', 'stashTabs', 'uniques', 'sold',
  'sojSold', 'pandemonium', 'pandemoniumDone', 'chase', 'chaseSpent', 'fallen', 'inventoryHinted', 'keptNoted', 'wavesRestart',
  // The essences' count (HOR-8315, essences.ts): what a run picks up goes there; how many is essencesIn's bound
  // (runs.ts) and the replay's, what it holds serverRules.ts countFault's.
  'essences',
  // The Christmas event's Stolen Presents (HOR-9088, quests.ts ChristmasRecord): never fewer (ruleFault), one a run at most (runFault).
  'christmas',
]);

/** The classes, as a save keys its records by them (classes/kit.ts ClassName): a stash tab of one is her own. */
const CLASS_IDS: readonly string[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock'];

/**
 * The save's records kept by class (meta.ts Save) a run writes: her own alone (HOR-7484: a Sorceress's run wrote the
 * Barbarian's Terror ladder and Hell, and the Barbarian started tier 500, proven by a replay that took the save as
 * given). Her own stash tab (`stashTabs`, by her class) is hers the same way; the shared tabs anyone's. Cain's quests and
 * tallies (`cain.quests`, `cain.terror`) are by class inside his record.
 */
const BY_CLASS: ReadonlySet<string> = new Set([
  'heroes', 'inventoryByClass', 'charmsByClass', 'equippedByClass', 'weaponSets', 'beltBought', 'unlocked', 'baalSlain', 'retired',
  'oneHeroNote', 'gearRested', 'terror', 'resets', 'mercs', 'skillMods', 'climbs', 'clones', 'lives',
  // The Siege's record (HOR-8155): what it may write there is siegeCheck.ts's.
  'siege',
  // The class's craft (HOR-8111): only taken out, by a Hardcore death's burial (ONLY_GONE, HOR-8625); every other change to it is
  // a save action's (saveActions.ts craftOpen, craftStep, craftClaim) or the run's end's (serverRules.ts endRun).
  'crafts',
]);

/**
 * The class's records a run only takes out, as a burial does (meta.ts buryHero): the camp's note, the old life record
 * and the craft (HOR-8625: kept, the next hero of the class collected a buried one's crafted item).
 */
const ONLY_GONE: ReadonlySet<string> = new Set(['oneHeroNote', 'lives', 'crafts']);

const emptyRecord = (v: unknown) => isRecord(v) && Object.keys(v).length === 0;

/** Whether `save` holds an item of id `id` anywhere. */
function holds(save: unknown, id: string): boolean {
  if (Array.isArray(save)) return save.some((v) => holds(v, id));
  if (!isRecord(save)) return false;
  if (save.id === id && typeof save.base === 'string') return true;
  return Object.values(save).some((v) => holds(v, id));
}

/** Why a run of `cls` may not make change `op`, or null where it may: the place it may not write, as a path. */
export function forbidden(op: PatchOp, cls: string): string | null {
  const [top, key, field] = op.path;
  if (ACCOUNT.has(top)) return top === 'stashTabs' && key !== undefined && CLASS_IDS.includes(key) && key !== cls ? `stashTabs.${key}` : null;
  // Cain's record: the class that first freed him (ruleFault: set once), and her quests and Terror tallies.
  if (top === 'cain') {
    if (key === undefined) return op.value !== undefined && emptyRecord(op.value) ? null : 'cain';
    if (key === 'freed') return null;
    if (key !== 'quests' && key !== 'terror') return `cain.${key}`;
    if (field === undefined) return op.value === undefined || emptyRecord(op.value) ? null : `cain.${key}`;
    return field === cls ? null : `cain.${key}.${field}`;
  }
  if (!BY_CLASS.has(top)) return top;
  // Every hero's records at once: only an empty one made (the diff makes one field by field), or one taken out after its
  // fields; the heroes' never whole (the copy drops it once empty: tidyHero, and its empty record hashes as none).
  if (key === undefined) return top !== 'heroes' && (op.value === undefined || emptyRecord(op.value)) ? null : top;
  if (key !== cls) return `${top}.${key}`;
  // The glow, which only a restart from level 99 gives (and the wings and glow carried over); a burial takes it with her.
  if (top === 'heroes' && field === 'glow' && op.value !== undefined) return `heroes.${cls}.glow`;
  if (ONLY_GONE.has(top) && op.value !== undefined) return `${top}.${cls}`;
  return null;
}

/** The value at `path` in `save`, or undefined. */
export function valueAt(save: unknown, path: readonly string[]): unknown {
  let at: unknown = save;
  for (const key of path) {
    if (!isRecord(at)) return undefined;
    at = at[key];
  }
  return at;
}

/**
 * Why a batch's changes write where a run of `cls` may not, as the save stands after them (`after`) against before
 * them (`before`), or null: each op `forbidden` names, unless the place it names means what it did (stableJson: an
 * empty list or record where none was, which an older build's game may still send, HOR-7458). The place is the op's
 * top key and the one under it, as `forbidden` names it.
 */
export function writeFault(before: unknown, after: unknown, ops: readonly PatchOp[], cls: string): string | null {
  for (const op of ops) {
    const no = forbidden(op, cls);
    if (!no) continue;
    const place = no.split('.');
    if (stableJson({ k: valueAt(before, place) }) !== stableJson({ k: valueAt(after, place) })) return no;
  }
  return null;
}

// ——— What a run writes, field by field (HOR-7598) ———

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const ids = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === 'string');
const at = (save: unknown, ...path: string[]) => valueAt(save, path);

/** Whether `part` is in `whole` as a multiset: each of its values (stableJson) no more often than there. */
function within(part: unknown[], whole: unknown[]): boolean {
  const left = new Map<string, number>();
  for (const v of whole) left.set(stableJson({ k: v }), (left.get(stableJson({ k: v })) ?? 0) + 1);
  for (const v of part) {
    const k = stableJson({ k: v });
    const n = left.get(k) ?? 0;
    if (!n) return false;
    left.set(k, n - 1);
  }
  return true;
}

/** Pandemonium's keys and organs (pandemonium.ts KEY_CODES, ORGAN_CODES), each a set of three that opens a level. */
const KEY_CODES = ['pk1', 'pk2', 'pk3'] as const;
const ORGAN_CODES = ['mbr', 'dhn', 'bey'] as const;
const PANDEMONIUM_CODES: readonly string[] = [...KEY_CODES, ...ORGAN_CODES];
/** The three Pandemonium levels (acts/pandemonium.ts UBER_LEVELS). */
const UBER_LEVELS: readonly string[] = ['matron', 'sands', 'furnace'];

/** The levels done this cycle after `level`'s uber falls, from `done` (pandemonium.ts doneAfter, HOR-8936). */
function doneAfter(done: unknown, level: string): string[] | undefined {
  const now = [...list(done).filter((d): d is string => typeof d === 'string' && d !== level), level];
  return now.length < UBER_LEVELS.length ? now : undefined;
}

/** The keys and organs a save holds, by code (meta.ts Save.pandemonium). */
const heldOf = (save: unknown, code: string) => ids(at(save, 'pandemonium', code));

/** The keys and organs `after` holds that `before` didn't, each by its code: what a run found. */
export function pandemoniumGained(before: unknown, after: unknown): { code: string; id: string }[] {
  const out: { code: string; id: string }[] = [];
  for (const code of PANDEMONIUM_CODES) {
    const was = new Set(heldOf(before, code));
    for (const id of heldOf(after, code)) if (!was.has(id)) out.push({ code, id });
  }
  return out;
}

/** The ids of `codes` `before` held that `after` doesn't, in the codes' order: a set spent, or null where it isn't one. */
function spentSet(before: unknown, after: unknown, codes: readonly string[]): string[] | null {
  const spent = codes.map((code) => {
    const now = new Set(heldOf(after, code));
    return heldOf(before, code).filter((id) => !now.has(id));
  });
  if (spent.every((s) => s.length === 0)) return [];
  return spent.every((s) => s.length === 1) ? spent.map((s) => s[0]) : null;
}

/**
 * The sets a run's own start spends (serverRules.ts runTaken: cowLevel.ts takeOffer on its start save, as Game.ts
 * startTerror takes its offer): a key set on a Pandemonium level, an organ set on Uber Tristram, by code order.
 */
export interface RunTaken {
  keys?: readonly string[];
  organs?: readonly string[];
  /** The Pandemonium level the run plays (HOR-8936): its uber's fall marks it done this cycle (pandemonium.ts uberDown). */
  uber?: string;
}

/** The hire list's acts open (hire.ts reachAct): the furthest act index `index` reached opens its type. */
const hireOpenAt = (index: number) => (index >= 4 ? 5 : index >= 2 ? 3 : index >= 1 ? 2 : 1);

/**
 * Why what a batch wrote in the places a run writes is none play writes there, or null (HOR-7598), each against the
 * save before it:
 * - **Akara's potions bought** (`beltBought`) are only taken, by her belt as the run starts; **her free re-drafts
 *   taken** (`resets`) only grow, or go with her burial.
 * - **The hire list** (`hireOpen`) opens no further than the act past the one her saved runs have reached.
 * - **Her retired copies** (`retired`): none is made, none changed, but a copy playing out (`playOut`) plays her saved
 *   run (`run`), and once it's done she retires for good as she stands (meta.ts dropRun) or goes with nothing left of
 *   her.
 * - **Pandemonium's keys and organs** (`pandemonium`) go only as a set of three is spent on a Terror offer taken
 *   (cowLevel.ts takeOffer): an offer that becomes a Pandemonium level (`uber`) holds the keys spent, Uber Tristram
 *   (`finale`) the organs; and the levels done this cycle (`pandemoniumDone`) change with a key set spent (a build
 *   before HOR-8936 marked the level as the set was spent), or as the run's own level's uber falls, that level alone
 *   (pandemonium.ts doneAfter, HOR-8936). The
 *   run's own take (`taken`, the set its start spends) may come with no offer holding it: a batch held on a stale copy
 *   (sync.ts pendingBase) brings the take first in the batch of the boss's fall, whose clear rolled the offer away
 *   (HOR-8460). What a run finds is `runFault`'s and the replay's.
 * - **Her Terror offers** gain a Pandemonium level or Uber Tristram only so.
 * - **Cain**: the class that first freed him is set once.
 * - **The Shattered Light**: the shards never fall, Tyrael's wings come with all ten, and her own wings alone are put
 *   on or off.
 * - **The Stolen Presents** (HOR-9088): never fewer; Krampus's Horns given never a run's (HOR-9089).
 * - **Her hirelings**: his picks are the camp's (saveActions.ts mercPick), and her free Rogue (Blood Raven's) comes only
 *   while she has no Rogue.
 * - **The Clone** (`clones`): one called anew is a Stone of Jordan sold this batch (serverRules.ts runWriteFault reads
 *   it as one).
 */
export function ruleFault(before: unknown, after: unknown, cls: string, taken?: RunTaken | null): string | null {
  // Akara's potions, only taken.
  if (!within(list(at(after, 'beltBought', cls)), list(at(before, 'beltBought', cls)))) return `beltBought.${cls}`;
  // Her free re-drafts, only taken (a burial takes her record, and them with it).
  const buried = !at(after, 'heroes', cls) && !!at(before, 'heroes', cls);
  const resets = at(after, 'resets', cls);
  if (!(buried && resets === undefined) && !within(list(at(before, 'resets', cls)), list(resets))) return `resets.${cls}`;
  // The hire list, no further than the act past her saved runs' furthest: she reaches an act (Game.ts reachAct) as she
  // arrives, and a batch may go while it loads, before her saved run of it is written.
  const hire = (save: unknown) => num(at(save, 'hireOpen')) || 1;
  if (hire(after) > hire(before)) {
    let furthest = 0;
    for (const save of [before, after]) for (const which of ['run', 'kept']) furthest = Math.max(furthest, num(at(save, 'heroes', cls, which, 'act')));
    if (hire(after) > hireOpenAt(furthest) || ![1, 2, 3, 5].includes(hire(after))) return 'hireOpen';
  }
  // Her retired copies: the one playing out plays her saved run, then retires or goes.
  const was = list(at(before, 'retired', cls));
  const now = list(at(after, 'retired', cls));
  if (now.length > was.length) return `retired.${cls}`;
  const still = (copy: unknown) => {
    if (!isRecord(copy)) return stableJson({ k: copy });
    const { run: _run, playOut: _playOut, ...rest } = copy;
    return stableJson(rest);
  };
  let j = 0;
  for (const copy of was) {
    const playing = isRecord(copy) && copy.playOut === true;
    const next = now[j];
    if (next !== undefined && still(next) === still(copy) && (playing || fullJson(next) === fullJson(copy))) {
      // Her saved run's, a copy playing out alone; once it's gone she plays out no more.
      if (isRecord(next) && next.playOut === true && !playing) return `retired.${cls}.${j}`;
      j++;
      continue;
    }
    // Gone: only a copy that played out, with nothing of her left (meta.ts tidyRetired).
    if (!playing || (isRecord(copy) && copy.kept !== undefined)) return `retired.${cls}`;
  }
  if (j !== now.length) return `retired.${cls}`;
  // Pandemonium: a set of three spent on an offer taken, never one taken out otherwise.
  const keys = spentSet(before, after, KEY_CODES);
  const organs = spentSet(before, after, ORGAN_CODES);
  if (!keys) return 'pandemonium';
  if (!organs) return 'pandemonium';
  // An offer is the level it opens and the set it holds (cowLevel.ts takeOffer), whatever tier and affixes a death or a
  // clear moves it to (terror.ts keptOffer).
  const offers = (save: unknown) => list(at(save, 'terror', cls, 'offers')).filter(isRecord);
  const which = (o: Record<string, unknown>, flag: 'uber' | 'finale') => `${fullJson(o[flag])}|${fullJson(ids(flag === 'uber' ? o.keys : o.organs))}`;
  const newly = (flag: 'uber' | 'finale') => {
    const had = new Set(offers(before).filter((o) => o[flag] !== undefined).map((o) => which(o, flag)));
    return offers(after).filter((o) => o[flag] !== undefined && !had.has(which(o, flag)));
  };
  const ubers = newly('uber');
  const finales = newly('finale');
  if (ubers.length > 1 || finales.length > 1) return `terror.${cls}.offers`;
  // The run's own take, its offer already gone (HOR-8460): the set its start spends, where the batch that first carries
  // the take also carries the tier's end (win.ts winAtFall's clear, a death's tierLost), which rolled the offer away.
  const ownTake = (spent: string[], set: readonly string[] | undefined) => spent.length === 3 && !!set && fullJson(spent) === fullJson(ids(set));
  if (ubers.length ? fullJson(ids(ubers[0].keys)) !== fullJson(keys) || keys.length !== 3 : keys.length && !ownTake(keys, taken?.keys)) return ubers.length ? `terror.${cls}.offers` : 'pandemonium';
  if (finales.length ? fullJson(ids(finales[0].organs)) !== fullJson(organs) || organs.length !== 3 : organs.length && !ownTake(organs, taken?.organs)) return finales.length ? `terror.${cls}.offers` : 'pandemonium';
  const done = (save: unknown) => fullJson(at(save, 'pandemoniumDone'));
  const won = taken?.uber && UBER_LEVELS.includes(taken.uber) ? fullJson(doneAfter(at(before, 'pandemoniumDone'), taken.uber)) : null;
  if (!keys.length && done(before) !== done(after) && done(after) !== won) return 'pandemoniumDone';
  // The waves' mark (meta.ts markWaves): set once, `{ deep: 0 }` where none was, as Hell's Baal first opens a hero's
  // Terror tiers (win.ts winAtFall), and never otherwise (HOR-7707: refused as a place no run writes, every online
  // account's first Hell's Baal ended the run, and Terror never opened online).
  const waves = at(before, 'wavesRestart');
  if (fullJson(at(after, 'wavesRestart')) !== fullJson(waves) && (waves !== undefined || fullJson(at(after, 'wavesRestart')) !== fullJson({ deep: 0 }))) return 'wavesRestart';
  // Cain freed once, by the first.
  const freed = at(before, 'cain', 'freed');
  if (freed !== undefined && at(after, 'cain', 'freed') !== freed) return 'cain.freed';
  // The Shattered Light.
  if (num(at(after, 'light', 'shards')) < num(at(before, 'light', 'shards'))) return 'light.shards';
  if (at(after, 'light', 'wings') !== at(before, 'light', 'wings') && (at(before, 'light', 'wings') === true || num(at(after, 'light', 'shards')) < 10)) return 'light.wings';
  for (const other of CLASS_IDS) if (other !== cls && at(after, 'light', 'worn', other) !== at(before, 'light', 'worn', other)) return `light.worn.${other}`;
  // The Stolen Presents, never fewer, the twelve more for Krampus's Mask, his Lash and his Hide too (HOR-9177, HOR-9184,
  // HOR-9188); Krampus's Horns, Mask, Lash and Hide given by the camp's save action alone (HOR-9089: saveActions.ts
  // christmasTree), never a run's.
  if (num(at(after, 'christmas', 'presents')) < num(at(before, 'christmas', 'presents'))) return 'christmas.presents';
  if (num(at(after, 'christmas', 'mask')) < num(at(before, 'christmas', 'mask'))) return 'christmas.mask';
  if (at(after, 'christmas', 'given') !== at(before, 'christmas', 'given')) return 'christmas.given';
  if (at(after, 'christmas', 'maskGiven') !== at(before, 'christmas', 'maskGiven')) return 'christmas.maskGiven';
  if (num(at(after, 'christmas', 'lash')) < num(at(before, 'christmas', 'lash'))) return 'christmas.lash';
  if (at(after, 'christmas', 'lashGiven') !== at(before, 'christmas', 'lashGiven')) return 'christmas.lashGiven';
  if (num(at(after, 'christmas', 'hide')) < num(at(before, 'christmas', 'hide'))) return 'christmas.hide';
  if (at(after, 'christmas', 'hideGiven') !== at(before, 'christmas', 'hideGiven')) return 'christmas.hideGiven';
  // The letter to Diablo (HOR-9204): the camp's save action's alone, never a run's, never taken back.
  if (at(after, 'christmas', 'letter') !== at(before, 'christmas', 'letter')) return 'christmas.letter';
  // Her hirelings: his picks the camp's, Blood Raven's Rogue only while she has none.
  const hired = (save: unknown) => at(save, 'mercs', cls, 'hired');
  for (const type of Object.keys(isRecord(hired(after)) ? (hired(after) as Record<string, unknown>) : {})) {
    const picks = at(hired(before), type, 'picks');
    if (picks !== undefined && fullJson(at(hired(after), type, 'picks')) !== fullJson(picks)) return `mercs.${cls}.hired.${type}.picks`;
  }
  const rogue = at(after, 'mercs', cls, 'freeRogue');
  if (rogue !== at(before, 'mercs', cls, 'freeRogue') && (rogue !== true || at(hired(after), 'rogue') !== undefined)) return `mercs.${cls}.freeRogue`;
  // The Clone: one called anew is a Stone of Jordan she sold in this batch (its name serverRules.ts reads).
  const soj = at(after, 'clones', cls, 'soj');
  if (soj !== undefined && soj !== at(before, 'clones', cls, 'soj')) {
    const sold = new Set(list(at(before, 'sold')).map((s) => at(s, 'item', 'id')));
    const now = list(at(after, 'sold')).filter((s) => at(s, 'cls') === cls && !sold.has(at(s, 'item', 'id'))).map((s) => at(s, 'item', 'id'));
    // Or counted sold in this batch and pushed off Charsi's page by the sales after it (it keeps one page, meta.ts setSold;
    // HOR-7710: AUTO SELL in a tier sold a page of gear after the Stone, and the Clone was refused), held nowhere in the
    // save: its replay holds it to the sale (marksOf's `clone:`).
    const pushedOff = typeof soj === 'string' && !ids(at(before, 'sojSold')).includes(soj) && !list(at(after, 'sold')).some((s) => at(s, 'item', 'id') === soj) && !holds(after, soj);
    if (typeof soj !== 'string' || !(now.includes(soj) || pushedOff) || !ids(at(after, 'sojSold')).includes(soj)) return `clones.${cls}`;
  }
  return null;
}

/** The run a batch belongs to, as `runFault` reads it. */
export interface WriteRun {
  kind: string;
  /** The acts the run has begun, this batch's among them. */
  acts: number;
  /** Its Terror tier: a tier's, a replay's, or a saved tier run's CONTINUE (HOR-7708); null for any other. */
  tier?: number | null;
  /** A run of The Siege (HOR-8155, siegeCheck.ts siegeRunOf), a CONTINUE of one too: its key holders drop keys. */
  siege?: boolean;
  /**
   * When the server started it (its ticket's `now`, a CONTINUE's own): a stolen present comes back only in a run started
   * inside the Christmas event (HOR-9118, christmas.ts christmasRun); with none, no present.
   */
  started?: number;
}

/** Whether a run plays a Terror tier: a tier's offer, a replay, or CONTINUE of a saved tier run (HOR-7708). */
const inTier = (run: { kind: string; tier?: number | null; siege?: boolean }) =>
  run.kind === 'terror' || run.kind === 'replay' || run.kind === 'craft' || !!run.siege || (run.kind === 'continue' && run.tier !== null && run.tier !== undefined);

/**
 * Why what a run's batches wrote, against the save the run started from (`start`), is more than its run can find, or
 * null (HOR-7598): Pandemonium's keys and organs drop in a Terror tier alone (combat.ts, a tier's replay among them) and
 * The Siege (HOR-8155), and
 * the Worldstone Shards one an act at most (quests.ts takeShard: the act's shrine), and the Stolen Presents one a run
 * at most, the Horns' twelve, the Mask's, the Lash's and the Hide's together (HOR-9088: Krampus comes once a run,
 * krampus.ts; HOR-9177, HOR-9184, HOR-9188), and
 * only in a run the server started inside the Christmas event, by its UTC day (HOR-9118: a saved run's Krampus is the
 * account's, which a run writes freely; CONTINUEd outside the event, the game brings none, Game.ts setRun).
 */
export function runFault(start: unknown, after: unknown, run: WriteRun): string | null {
  if (pandemoniumGained(start, after).length && !inTier(run)) return 'pandemonium';
  if (num(at(after, 'light', 'shards')) - num(at(start, 'light', 'shards')) > Math.max(0, run.acts)) return 'light.shards';
  // Every count together (HOR-9177, HOR-9184, HOR-9188): Krampus's one present goes to one round's twelve, never two.
  const taken = (save: unknown) => (['presents', 'mask', 'lash', 'hide'] as const).reduce((sum, key) => sum + num(at(save, 'christmas', key)), 0);
  const presents = taken(after) - taken(start);
  if (presents > 1 || (presents > 0 && !(run.started !== undefined && christmasRun(run.started, false)))) return 'christmas.presents';
  return null;
}

/**
 * What a run's replay must make as the batches claimed it (HOR-7598), each as a mark: Pandemonium's keys and organs by
 * code and id, the Clone her Stone called, and each Terror offer of hers that's the Moo Moo Farm. A batch claims the
 * marks its save holds that the save before it didn't (runs.ts); the replay notes each it holds (tools/replay/play.ts),
 * and `judge` refuses one claimed that the replay never held.
 */
export function marksOf(save: unknown, cls: string): string[] {
  const out: string[] = [];
  for (const code of PANDEMONIUM_CODES) for (const id of heldOf(save, code)) out.push(`${code}:${id}`);
  const soj = at(save, 'clones', cls, 'soj');
  if (typeof soj === 'string') out.push(`clone:${soj}`);
  for (const offer of list(at(save, 'terror', cls, 'offers'))) if (isRecord(offer) && offer.cow) out.push(`cow:${num(offer.tier)}:${num(offer.act)}`);
  return out;
}

/**
 * Her body in `save` (meta.ts buryHero: what a Hardcore death takes with her): her gear worn and her weapon set put
 * away, her bag and charms, the item in her hand from any of them (one from the stash goes back there), and what her
 * hireling fighting for her wears.
 */
function bodyOf(save: unknown, cls: string): unknown[] {
  const held = at(save, 'cursor');
  const from = at(held, 'from');
  // Off the stash, or Larzuk's Essence off the save's count (HOR-8315): the save's, not her body's.
  const fromStash = isRecord(from) && ('uniques' in from || 'essences' in from || ('grid' in from && from.grid !== 'inventory' && from.grid !== 'charms'));
  const active = at(save, 'mercs', cls, 'active');
  return [
    at(save, 'equippedByClass', cls),
    at(save, 'weaponSets', cls),
    at(save, 'inventoryByClass', cls),
    at(save, 'charmsByClass', cls),
    at(held, 'cls') === cls && !fromStash ? at(held, 'item') : undefined,
    typeof active === 'string' ? at(save, 'mercs', cls, 'hired', active, 'worn') : undefined,
  ];
}

/** The ids of the items on her body in `before` that `after` holds elsewhere: taken off her and kept. */
function movedOff(before: unknown, after: unknown, cls: string): Set<string> {
  const was = new Set(itemsOf(bodyOf(before, cls)).keys());
  const out = new Set<string>();
  if (!was.size) return out;
  const on = itemsOf(bodyOf(after, cls));
  for (const [id] of itemsOf(after)) if (was.has(id) && !on.has(id)) out.add(id);
  return out;
}

/**
 * The first item a Hardcore run's batch took off her body (`bodyOf`) and kept elsewhere in the save, or null
 * (HOR-7598): a run moves nothing of hers to the stash, the Uniques tab, Charsi's page or another hireling (the stash is
 * the camp's, between runs; a sale mid-run is the server's action). A death batch that did kept her gear past her death,
 * `bury` deleting only the records it had emptied; one that dies is `dropMoved`'s.
 */
export function bodyFault(before: unknown, after: unknown, cls: string): string | null {
  return movedOff(before, after, cls).values().next().value ?? null;
}

/**
 * A Hardcore death batch's save, in place, as her body in `before` dies with her (HOR-7598): each item it took off her
 * and kept elsewhere taken out, wherever it lies (a list's, a record's, a hand's or a sale's). Refused instead, the run
 * would end with her alive. The ids taken out.
 */
export function dropMoved(before: unknown, after: unknown, cls: string): string[] {
  const moved = movedOff(before, after, cls);
  if (!moved.size) return [];
  const gone = (v: unknown) => (isItem(v) && moved.has(v.id)) || (isRecord(v) && isItem(v.item) && moved.has(v.item.id));
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) {
        if (gone(value[i])) value.splice(i, 1);
        else walk(value[i]);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [k, v] of Object.entries(value)) {
      if (gone(v)) delete value[k];
      else walk(v);
    }
  };
  walk(after);
  return [...moved];
}

/**
 * A save's most (bytes of its JSON) a run may leave it at (HOR-7598), so an account can't pad its save till its writes
 * fail. 4 MB since saves are kept in pieces (HOR-7752, online/src/pieces.ts): a full Uniques tab (968 items), full stashes
 * and seven heroes come to 1.5 to 2 MB, past the 1.5 MB it was, which refused an honest collector's every run.
 */
export const SAVE_MOST = 4_000_000;

// ——— What a run gained ———

/** An item as the save holds it: an id, a base and its mods (items.ts Item). */
export interface SaveItem {
  id: string;
  base: string;
  mods: unknown[];
  [field: string]: unknown;
}

const isItem = (v: unknown): v is SaveItem => isRecord(v) && typeof v.id === 'string' && typeof v.base === 'string' && Array.isArray(v.mods);

/** Every item a save holds, wherever it lies, by id: the count of each id (more than one is a duplicate). */
export function itemsOf(save: unknown): Map<string, { count: number; item: SaveItem }> {
  const found = new Map<string, { count: number; item: SaveItem }>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!isRecord(value)) return;
    if (isItem(value)) {
      const seen = found.get(value.id);
      if (seen) seen.count++;
      else found.set(value.id, { count: 1, item: value });
      // An item's own fields (its socketed jewels) are items too, and counted.
    }
    for (const v of Object.values(value)) walk(v);
  };
  walk(save);
  return found;
}

/**
 * The essences a save holds in all, by kind (HOR-8171): every essence stack wherever it lies (the save's count since
 * HOR-8315, her inventory, a stash tab, the hand, Charsi's Buy Back page, another hero's bag), by its count, one with none (items.ts stackCount). A
 * stack moved, split or joined to another keeps the sum, so a batch's gain is the sum's rise (runs.ts).
 */
export function essencesIn(save: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { item } of itemsOf(save).values()) {
    if (item.type !== 'essence') continue;
    const count = typeof item.count === 'number' && Number.isInteger(item.count) && item.count > 1 ? item.count : 1;
    out[item.base] = (out[item.base] ?? 0) + count;
  }
  return out;
}

/** An item as it is, never where it lies (`at`): what a claim's hash reads of it (replayJob.ts itemHash). */
const whatOf = (item: SaveItem) => {
  const { at: _at, ...what } = item;
  return stableJson(what);
};

/** Every item of a save as it is (whatOf), by id (HOR-8125): taken before and after a save action, what it changed. */
export function itemWhats(save: unknown): Map<string, string> {
  return new Map([...itemsOf(save)].map(([id, { item }]) => [id, whatOf(item)]));
}

/** The ids a save action changed (HOR-8125): made, gone, or no longer as they were. */
export function changedItems(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): string[] {
  const ids = new Set([...before.keys(), ...after.keys()]);
  return [...ids].filter((id) => before.get(id) !== after.get(id));
}

type Path = (string | number)[];

/** Where each item lies in a save, by id: the first place it's held. */
function itemPaths(save: unknown): Map<string, Path> {
  const found = new Map<string, Path>();
  const walk = (value: unknown, path: Path) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, [...path, i]));
    if (!isRecord(value)) return;
    if (isItem(value) && !found.has(value.id)) found.set(value.id, path);
    for (const [k, v] of Object.entries(value)) walk(v, [...path, k]);
  };
  walk(save, []);
  return found;
}

const valueOn = (save: unknown, path: Path): unknown => path.reduce<unknown>((v, k) => (isRecord(v) || Array.isArray(v) ? (v as Record<string | number, unknown>)[k] : undefined), save);

/**
 * A batch's stale copies (HOR-8125), put back as the server holds them: each item in `acted`, which a save action of
 * the run changed in a version after the one the batch's copy was taken at (Batch.builtOn, the page's sync.version as
 * the copy was taken; replays.ts actedSince). The copy was taken before the page heard of it, and the batch's changes
 * would have written it back as it was: a player's Barbarian, 16 Nov, spent one Larzuk's Essence of four on a socket, the
 * next batch wrote the stack back to four, the server kept both the socket and the four, and the claim of the four,
 * which the replay never held, refused the honest run. An item changed is the server's, where the batch put it; one the
 * action made comes back where the server holds it; one it took (sold, spent) goes. What the run did to an item after
 * the copy was taken (an essence picked up onto the stack) is the batch's own: the copy is newer than the action, and
 * nothing here touches it. `after` is changed in place; the ids put back are returned.
 */
export function keepActed(before: unknown, after: unknown, acted: ReadonlySet<string>): string[] {
  if (!acted.size) return [];
  const server = itemsOf(before);
  const serverPaths = itemPaths(before);
  const kept: string[] = [];
  for (const id of acted) {
    const paths = itemPaths(after);
    const mine = paths.get(id);
    const theirs = server.get(id)?.item;
    if (mine && theirs) {
      const item = valueOn(after, mine) as SaveItem;
      if (whatOf(item) === whatOf(theirs)) continue;
      const back = structuredClone(theirs);
      if ('at' in item) back.at = item.at;
      else delete back.at;
      (valueOn(after, mine.slice(0, -1)) as Record<string | number, unknown>)[mine[mine.length - 1]] = back;
      kept.push(id);
    } else if (mine && !theirs) {
      // Taken by the action (sold, spent whole): the copy's goes.
      const parent = valueOn(after, mine.slice(0, -1));
      const key = mine[mine.length - 1];
      if (Array.isArray(parent)) parent.splice(key as number, 1);
      else if (isRecord(parent)) delete parent[key as string];
      kept.push(id);
    } else if (!mine && theirs) {
      // Made by the action (bought, split off a stack): where the server holds it, if the copy has that place.
      const path = serverPaths.get(id)!;
      const parent = valueOn(after, path.slice(0, -1));
      const key = path[path.length - 1];
      if (Array.isArray(parent)) parent.push(structuredClone(theirs));
      else if (isRecord(parent) && parent[key as string] === undefined) parent[key as string] = structuredClone(theirs);
      else continue;
      kept.push(id);
    }
  }
  return kept;
}

/** A hero's experience and level as her save has them: the most of her saved run's and her bank's (resume.ts RunCounters). */
export function heroGrowth(save: unknown, cls: string): { xp: number; level: number } {
  const hero = isRecord(save) && isRecord(save.heroes) ? save.heroes[cls] : undefined;
  let xp = 0;
  let level = 0;
  if (isRecord(hero)) {
    for (const kept of [hero.run, hero.kept]) {
      const counters = isRecord(kept) && isRecord(kept.run) ? kept.run : null;
      if (!counters) continue;
      if (typeof counters.xp === 'number') xp = Math.max(xp, counters.xp);
      if (typeof counters.level === 'number') level = Math.max(level, counters.level);
    }
  }
  return { xp, level };
}

/** What a batch's changes gained over the save before them: gold banked, experience, and the items new or changed. */
export interface Gains {
  gold: number;
  xp: number;
  /** Items whose id the save didn't hold. */
  added: SaveItem[];
  /** Items the save held under the same id, changed. */
  changed: SaveItem[];
  /** Each changed item as the save held it before, in `changed`'s order (HOR-7090: a run may move one, never change it). */
  was: SaveItem[];
  /**
   * What stacks grew by (HOR-7090): an essence picked up joins her stack (items.ts fillStacks), so it comes as a count
   * and never as an item added; each one counts as an item gained.
   */
  stacked: number;
  /** Ids held more often after the changes than before: an item made twice, never allowed. */
  duplicates: string[];
}

export function gainsOf(before: unknown, after: unknown, cls: string): Gains {
  const was = itemsOf(before);
  const now = itemsOf(after);
  const added: SaveItem[] = [];
  const changed: SaveItem[] = [];
  const prior: SaveItem[] = [];
  const duplicates: string[] = [];
  let stacked = 0;
  const size = (item: SaveItem) => (typeof item.count === 'number' && item.count > 1 ? item.count : 1);
  for (const [id, { count, item }] of now) {
    const old = was.get(id);
    // Held more often than before (a save that already held a copy twice, a buried hero's record, isn't the run's doing).
    if (count > Math.max(1, old?.count ?? 0)) duplicates.push(id);
    if (!old) {
      added.push(item);
      // A stack picked up whole (a Terror boss drops two essences at once) is as many items (HOR-7484).
      stacked += size(item) - 1;
    }
    else if (stableJson(old.item) !== stableJson(item)) {
      changed.push(item);
      prior.push(old.item);
      stacked += Math.max(0, size(item) - size(old.item));
    }
  }
  const gold = (s: unknown) => (isRecord(s) && typeof s.gold === 'number' ? s.gold : 0);
  return { gold: gold(after) - gold(before), xp: heroGrowth(after, cls).xp - heroGrowth(before, cls).xp, added, changed, was: prior, stacked, duplicates };
}

// ——— What a hero has reached (HOR-7090) ———

/** The difficulties in order (difficulty.ts DIFFICULTIES): a rank for each, -1 for none. */
const DIFFICULTY_ORDER = ['normal', 'nightmare', 'hell'];
const rankOf = (d: unknown) => (typeof d === 'string' ? DIFFICULTY_ORDER.indexOf(d) : -1);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const sumOf = (o: unknown) => (isRecord(o) ? Object.values(o).reduce<number>((n, v) => n + num(v), 0) : 0);

/**
 * What the save says the hero of `cls` has reached that play only ever raises within a run: her level, the stat points
 * and skill levels her build holds, Lam Esen's Tomes, the difficulties opened and Baal slain on, her Terror ladder
 * (the tier open, her best, her climb's cleared), the Worldstone Shards found and Tyrael's wings. Each the most of
 * every copy of her the save holds (her bank, her run under way, and her retired copies', which Akara swaps back in),
 * so none of them can carry what another lacks. A run's batches claim the save; its replay must reach as much
 * (replayJob.ts judge), and the batch's gate (`reachFault`) holds back what only a win gives.
 */
export function progressOf(save: unknown, cls: string): Record<string, number> {
  const out = { level: 0, stats: 0, skills: 0, tomes: 0, unlocked: rankOf('normal'), baalSlain: -1, open: 0, best: 0, cleared: 0, shards: 0, wings: 0, modPoints: 0, quests: 0 } as Record<string, number>;
  if (!isRecord(save)) return out;
  const most = (key: keyof typeof out, v: number) => (out[key] = Math.max(out[key], v));
  const record = (r: unknown) => {
    if (!isRecord(r)) return;
    most('open', num(r.open));
    most('best', num(r.best));
    most('cleared', num(r.cleared));
  };
  const copy = (hero: unknown, reached?: unknown) => {
    if (!isRecord(hero)) return;
    for (const kept of [hero.run, hero.kept]) {
      if (!isRecord(kept)) continue;
      if (isRecord(kept.run)) most('level', num(kept.run.level));
      const build = kept.build;
      if (isRecord(build)) {
        most('level', num(build.level));
        most('stats', sumOf(build.attributes));
        const skills = Array.isArray(build.skills) ? build.skills.reduce<number>((n, s) => n + (isRecord(s) ? num(s.level) : 0), 0) : 0;
        most('skills', skills + sumOf(build.passives));
      }
    }
    most('tomes', num(hero.tomes));
    most('best', num(hero.best));
    const at = isRecord(reached) ? reached : hero;
    most('unlocked', rankOf(at.unlocked));
    most('baalSlain', rankOf(at.baalSlain));
    record(at.terror);
  };
  copy(isRecord(save.heroes) ? save.heroes[cls] : undefined);
  const retired = isRecord(save.retired) ? save.retired[cls] : undefined;
  if (Array.isArray(retired)) for (const r of retired) copy(r, isRecord(r) ? r.reached : undefined);
  most('unlocked', rankOf(isRecord(save.unlocked) ? save.unlocked[cls] : undefined));
  most('baalSlain', rankOf(isRecord(save.baalSlain) ? save.baalSlain[cls] : undefined));
  record(isRecord(save.terror) ? save.terror[cls] : undefined);
  if (isRecord(save.light)) {
    most('shards', num(save.light.shards));
    most('wings', save.light.wings ? 1 : 0);
  }
  // The Stolen Presents (HOR-9088): Krampus felled, which the replay must fell too. Named only in a save that has
  // some: a verdict's reach must name every key its claims do (replays.ts, players' apps), and a replay kit from before
  // them names none.
  // Every present, the twelve more for Krampus's Mask, his Lash and his Hide with them (HOR-9177, HOR-9184, HOR-9188):
  // each is a Krampus felled.
  if (isRecord(save.christmas)) {
    const christmas = save.christmas;
    out.presents = Math.max(out.presents ?? 0, (['presents', 'mask', 'lash', 'hide'] as const).reduce((sum, key) => sum + num(christmas[key]), 0));
  }
  // Her Skill Modifier points (a Horadric Codex read, HOR-2581) and Cain's quests she has done, each mark one
  // (HOR-7484): what the replay must reach too.
  const mods = isRecord(save.skillMods) ? save.skillMods[cls] : undefined;
  if (isRecord(mods)) most('modPoints', num(mods.points));
  const quests = isRecord(save.cain) && isRecord(save.cain.quests) ? save.cain.quests[cls] : undefined;
  if (isRecord(quests)) most('quests', Object.keys(quests).length);
  return out;
}

/** A value the checks read as a number that isn't one: anything but a finite number, null or nothing. */
const notNumber = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'number' && Number.isFinite(v));

/**
 * The first place in `save` where a number the server's checks read (gainsOf, heroGrowth, progressOf, luckFault,
 * clockFault, heroXp) holds something else, or null (HOR-7484). Those checks count anything but a number as none, while
 * the game's own code then reads it as the number it looks like: a Terror tier `"500"` passed the ladder's gate and
 * opened tier 400 to the next ticket, a level `"99"` stood on Hardcore's ladder, a gold `"1e15"` bought at Charsi's. A
 * difficulty is one of the three, or nothing.
 */
export function numberFault(save: unknown, cls: string): string | null {
  if (!isRecord(save)) return null;
  const at = (path: string, v: unknown) => (notNumber(v) ? path : null);
  const each = (path: string, record: unknown): string | null => {
    if (!isRecord(record)) return null;
    for (const [k, v] of Object.entries(record)) if (notNumber(v)) return `${path}.${k}`;
    return null;
  };
  const difficulty = (path: string, v: unknown) => (v !== undefined && v !== null && rankOf(v) < 0 ? path : null);
  const ladder = (path: string, r: unknown) => (isRecord(r) ? at(`${path}.open`, r.open) ?? at(`${path}.best`, r.best) ?? at(`${path}.cleared`, r.cleared) : null);
  const copy = (path: string, hero: unknown, reached?: unknown): string | null => {
    if (!isRecord(hero)) return null;
    for (const key of ['run', 'kept'] as const) {
      const kept = hero[key];
      if (!isRecord(kept)) continue;
      const where = `${path}.${key}`;
      const fault =
        at(`${where}.time`, kept.time) ??
        (isRecord(kept.run) ? at(`${where}.run.level`, kept.run.level) ?? at(`${where}.run.xp`, kept.run.xp) ?? at(`${where}.run.continuedAt`, kept.run.continuedAt) : null) ??
        (isRecord(kept.build)
          ? at(`${where}.build.level`, kept.build.level) ??
            each(`${where}.build.attributes`, kept.build.attributes) ??
            each(`${where}.build.passives`, kept.build.passives) ??
            (Array.isArray(kept.build.skills) ? kept.build.skills.reduce<string | null>((f, s, i) => f ?? (isRecord(s) ? at(`${where}.build.skills.${i}.level`, s.level) : null), null) : null)
          : null);
      if (fault) return fault;
    }
    const r = isRecord(reached) ? reached : hero;
    return at(`${path}.tomes`, hero.tomes) ?? at(`${path}.best`, hero.best) ?? difficulty(`${path}.unlocked`, r.unlocked) ?? difficulty(`${path}.baalSlain`, r.baalSlain) ?? ladder(`${path}.terror`, r.terror);
  };
  const retired = isRecord(save.retired) ? save.retired[cls] : undefined;
  return (
    at('gold', save.gold) ??
    at('codexDry', save.codexDry) ??
    at('thiefDry', save.thiefDry) ??
    each('bestTimes', save.bestTimes) ??
    each('continuedBest', save.continuedBest) ??
    copy(`heroes.${cls}`, isRecord(save.heroes) ? save.heroes[cls] : undefined) ??
    (Array.isArray(retired) ? retired.reduce<string | null>((f, r, i) => f ?? copy(`retired.${cls}.${i}`, r, isRecord(r) ? r.reached : undefined), null) : null) ??
    difficulty(`unlocked.${cls}`, isRecord(save.unlocked) ? save.unlocked[cls] : undefined) ??
    difficulty(`baalSlain.${cls}`, isRecord(save.baalSlain) ? save.baalSlain[cls] : undefined) ??
    ladder(`terror.${cls}`, isRecord(save.terror) ? save.terror[cls] : undefined) ??
    (isRecord(save.light) ? at('light.shards', save.light.shards) : null) ??
    (isRecord(save.christmas)
      ? (at('christmas.presents', save.christmas.presents) ??
        at('christmas.mask', save.christmas.mask) ??
        at('christmas.lash', save.christmas.lash) ??
        at('christmas.hide', save.christmas.hide))
      : null) ??
    (isRecord(save.skillMods) && isRecord(save.skillMods[cls]) ? at(`skillMods.${cls}.points`, save.skillMods[cls].points) : null)
  );
}

/** The run a batch belongs to, as the gate reads it. */
export interface ReachRun {
  kind: string;
  tier: number | null;
  difficulty: string;
  /** The last bosses fallen in the run so far, this batch's too (runs.ts: its 'boss' events with `last`). */
  lastBosses: number;
}

/**
 * Why a batch's save reaches further than its run can have taken her, or null (HOR-7090). Only a win opens what later
 * runs may start: the difficulty past Baal's (meta.ts unlockAfter, slayBaal), one for each last boss the run felled
 * (a run goes on past Baal into the next, HOR-375), and the Terror ladder (terror.ts tierCleared: a tier cleared opens
 * the next, up to three past it on a fast clear, its best and cleared at most two past; a replay's clear moves nothing;
 * Hell's Baal opens tier 1). Without the gate a batch could open tier 500 or Hell, and the run started there, played
 * honestly, would be proven by its replay from a save that took it as given.
 */
export function reachFault(before: unknown, after: unknown, cls: string, run: ReachRun): string | null {
  const was = progressOf(before, cls);
  const now = progressOf(after, cls);
  const base = Math.max(0, rankOf(run.difficulty));
  if (now.unlocked > was.unlocked && now.unlocked > base + run.lastBosses) return 'unlocked';
  if (now.baalSlain > was.baalSlain && now.baalSlain > base + run.lastBosses - 1) return 'baalSlain';
  const ladder = (['open', 'best', 'cleared'] as const).filter((k) => now[k] > was[k]);
  if (!ladder.length) return null;
  if (!run.lastBosses) return `terror.${ladder[0]}`;
  // A tier's offer, or CONTINUE of a saved tier run (HOR-7708: its clear was refused).
  // Each held to the tier only where it rose (HOR-8234): a hero whose deaths brought her open tier down past her best
  // (open 54, best 59) clears T54 with her best left at 59, and holding the best she already had to T54 + 2 refused every
  // clear she made, each refusal a tier lower.
  if ((run.kind === 'terror' || run.kind === 'continue') && run.tier !== null) {
    if (now.open > was.open && now.open > run.tier + 3) return 'terror.open';
    if (now.best > was.best && now.best > run.tier + 2) return 'terror.best';
    if (now.cleared > was.cleared && now.cleared > run.tier + 2) return 'terror.cleared';
    return null;
  }
  // Hell's Baal opens the ladder at tier 1 (terror.ts openTerror), its best her own from before.
  if (run.tier === null && base + run.lastBosses - 1 >= rankOf('hell')) {
    if (now.open > 1) return 'terror.open';
    if (now.cleared > 0) return 'terror.cleared';
    if (now.best > was.best) return 'terror.best';
    return null;
  }
  return `terror.${ladder[0]}`;
}

/**
 * Why a batch's save holds the Codex's or the treasure thief's luck past what its run can have added, or null
 * (HOR-7090): each run without one adds one (Game.ts: the Codex's as a fresh run starts, the thief's as the run rolls
 * him, rollThief), and each raises the next run's odds of one; a run finding one sets it to 0. Held against the save the
 * run started from, never more than `most` past it: one, and one more for each run its page started from the same save
 * and left before a batch (HOR-8706, runs.ts twinStarts: a start pressed twice played both, each counting its one).
 */
export function luckFault(start: unknown, after: unknown, most = 1): string | null {
  const dry = (save: unknown, key: string) => (isRecord(save) ? num(save[key]) : 0);
  for (const key of ['codexDry', 'thiefDry']) if (dry(after, key) > dry(start, key) + most) return key;
  return null;
}

/** The world clock's ticks a second (config.ts TICK). */
const TICKS_A_SECOND = 30;
/** What a best time or a saved clock may stand past the run's ticks: the clock's sums of a tick's thirtieth, and more. */
export const CLOCK_SLACK_S = 5;

/** `cls`'s saved heroes in a save, each her bank and her saved run: the hero's, and each retired copy's (meta.ts Hero). */
function clocksOf(save: unknown, cls: string): Record<string, unknown>[][] {
  const heroes = isRecord(save) && isRecord(save.heroes) ? save.heroes[cls] : undefined;
  const retired = isRecord(save) && isRecord(save.retired) ? save.retired[cls] : undefined;
  return [heroes, ...(Array.isArray(retired) ? retired : [])].filter(isRecord).map((h) => [h.kept, h.run].filter(isRecord));
}
const timeOf = (saved: Record<string, unknown>) => num(saved.time);
const begunAt = (saved: Record<string, unknown>) => (isRecord(saved.run) ? num(saved.run.continuedAt) : 0);

/**
 * Why a batch's save holds a best time or a saved hero's clock past what its run played, or null (HOR-7458). The best
 * times (`bestTimes`, a fresh run's; `continuedBest`, a continued difficulty's) set the level of Charsi's and Akara's
 * wares, and a run sets them as it ends from its world clock (meta.ts recordBestTime: the clock since her difficulty
 * began). That clock runs a thirtieth of a second a tick from where the run started, which is 0 or one of her saved
 * heroes' in the save the run started from (resume.ts: a CONTINUE's saved run, a waypoint row's bank, at its own time
 * or as she stood in her saved run, bankAsStands; a tier's start, terror.ts tierStart). So, against `start`:
 * - a best raised is at most the longest time on a difficulty a start of hers holds, plus the run's `ticks`: each
 *   saved hero's clock since her difficulty began, and her bank's to her saved run's (a bank as she stood keeps its
 *   own start and her saved run's clock);
 * - every saved hero of hers the batch holds (her bank, her saved run, a retired copy's) is at most the furthest clock
 *   a start held plus the ticks, and her time on her difficulty at most the longest one's, so a SAVE AND EXIT can't
 *   carry a clock to the next run's best.
 * A best already hers isn't the run's to hold back. A Terror tier's run sets none (Game.ts recordBest).
 */
export function clockFault(start: unknown, after: unknown, cls: string, ticks: number): string | null {
  if (!isRecord(start) || !isRecord(after)) return null;
  const was = clocksOf(start, cls);
  let furthest = 0;
  let longest = 0;
  for (const saved of was) {
    for (const a of saved) {
      furthest = Math.max(furthest, timeOf(a));
      for (const b of saved) longest = Math.max(longest, Math.max(timeOf(a), timeOf(b)) - begunAt(a));
    }
  }
  const played = Math.max(0, num(ticks)) / TICKS_A_SECOND + CLOCK_SLACK_S;
  for (const key of ['bestTimes', 'continuedBest']) {
    const was = isRecord(start[key]) ? start[key] : {};
    const now = isRecord(after[key]) ? after[key] : {};
    for (const d of DIFFICULTY_ORDER) if (num(now[d]) > num(was[d]) && num(now[d]) > longest + played) return `${key}.${d}`;
  }
  for (const saved of clocksOf(after, cls).flat()) {
    if (timeOf(saved) > furthest + played) return 'time';
    if (timeOf(saved) - begunAt(saved) > longest + played) return 'continuedAt';
  }
  return null;
}
