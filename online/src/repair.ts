// A moderator's small repairs to one account, with no deploy (the owner's 28 Nov: restarting the server for three or
// four players is not good; a moderator fixes such a case directly). Each is done inside the account object, as one of
// its own calls (account.ts), one at a time with the players' own, so it's safe while the server runs; never by
// touching its storage from outside. Each is a dry run unless told to apply, and logged with its actor, its reason and
// the values it replaced (moderation.ts), so it can be undone.
//
// - **A run's state** (`runStateOf`, `online:mod -- run-state`): everything the server holds of a run that decides what
//   happens to it next, read-only: its end, lock, replay and proof, its jobs, its tail, its batches, what it waits on.
// - **A run's fields repaired** (`planRepair`, `online:mod -- repair-run`): a whitelist of a run's fields whose meaning
//   is defined by the code that reads them, in the combinations that code makes itself, nothing that grants progress,
//   items, gold, tiers or places. Today: a Hardcore hero's tail lock lifted as she stood (`locked=0,replay=alive`,
//   as runs.ts and replays.ts unlock her where a replay can't play her tail), and its undo (`locked=1,replay=waiting`
//   or `tail`). Everything else is refused, naming the command that does it with its side effects.
// - **One hero put back from a backup** (`restoreHeroPlan`, `online:mod -- restore-hero`): one class's hero as a day's
//   backup holds her, the rest of the save as it stands (restore-save puts back the whole save, every hero).
import { ApiError } from './http.ts';
import type { Env, Mode } from './env.ts';
import type { GameSave } from './rules.ts';
import { stableJson } from './saveHash.ts';
import { tableExists, TAILED, type Held, type RunEnd } from './runs.ts';
import { tailKey } from './replays.ts';
import { REST_AFTER_MS } from './runLimits.ts';
import { itemsOf } from '../../src/game/online/runPatch.ts';
import { readPacked } from './packed.ts';

// ——— A run's state ———

/**
 * Where a run's logs are (`runs.archived`, replays.ts): its own storage, R2, deleted once proven, swept unproven, or
 * expired 30 days on, unproven and never placed (HOR-9552).
 */
const LOGS = ['object', 'r2', 'deleted (proven)', 'swept (unproven)', 'expired (unproven, 30 days)'] as const;

/** A run's row, the columns a repair reads. */
export interface RepairRun {
  id: string;
  cls: string;
  state: string;
  reason: string | null;
  started: number;
  ended: number | null;
  last: number;
  locked: number;
  replay: string | null;
  gapped?: number;
}

/**
 * A run as the account object holds it, everything that decides what happens to it next (HOR-8446's follow-up): its
 * end, its lock and replay, its proof, its jobs each with its judgment, its tail (stored here, in R2 or nowhere), its
 * batches (counted on its row, kept here, held in memory), the jobs it waits on and the runs waiting on its own, a
 * silent end or a refusal held, the class's other locks, the run open now, and the repairs `repair-run` would take.
 * Read-only. Null for no such run.
 */
export async function runStateOf(sql: SqlStorage, env: Env, account: string, mode: Mode, id: string, held: Held | null, now: number) {
  const run = sql.exec<Record<string, SqlStorageValue>>('SELECT * FROM runs WHERE id = ?', id).toArray()[0];
  if (!run) return null;
  const num = (v: SqlStorageValue | undefined) => (typeof v === 'number' ? v : 0);
  const here = sql.exec<{ ticks: number; from_tick: number; at: number }>('SELECT ticks, from_tick, at FROM turns_all WHERE run = ? AND tail = 1', id).toArray()[0];
  const inR2 = !here && env.RUNS ? await env.RUNS.head(tailKey(account, mode, id)).catch(() => null) : null;
  const jobs = sql
    .exec<{ id: string; up_to: number; tail: number; reason: string; priority: number; state: string; tries: number; at: number; done: number | null; asked: string | null; sent: number | null; applied: number | null; board: string | null; verdict: string | null }>(
      'SELECT id, up_to, tail, reason, priority, state, tries, at, done, asked, sent, applied, board, verdict FROM replay_jobs WHERE run = ? ORDER BY at',
      id,
    )
    .toArray()
    .map(({ verdict, ...job }) => {
      const read = readJson(verdict) as { judged?: { kind?: string; why?: string }; died?: number | null } | null;
      return { ...job, tail: job.tail === 1, judged: read?.judged?.kind ?? null, ...(read?.judged?.why && { why: read.judged.why }), ...(read && read.died !== undefined && read.died !== null && { died: read.died }) };
    });
  const own = jobs.map((j) => j.id);
  const waitsOn = sql.exec<{ job: string; why: string | null; state: string | null }>('SELECT h.job, h.why, j.state FROM replay_holds h LEFT JOIN replay_jobs j ON j.id = h.job WHERE h.run = ?', id).toArray();
  const waitedBy = own.length ? sql.exec<{ run: string; job: string }>(`SELECT run, job FROM replay_holds WHERE job IN (${own.map(() => '?').join(', ')}) AND run != ?`, ...own, id).toArray() : [];
  const open = sql.exec<{ id: string; cls: string }>("SELECT id, cls FROM runs WHERE state = 'open' LIMIT 1").toArray()[0] ?? null;
  const since = run.locked === 1 ? num(run.ended ?? run.last) : null;
  const repairs = REPAIRS.filter((set) => {
    try {
      planRepair(sql, mode, run as unknown as RepairRun, set, here !== undefined || inR2 !== null);
      return true;
    } catch {
      return false;
    }
  }).map(setText);
  return {
    run: id,
    cls: run.cls,
    kind: run.kind,
    difficulty: run.difficulty,
    tier: run.tier,
    build: run.build,
    started: run.started,
    state: run.state,
    ended: run.ended,
    reason: run.reason,
    ranked: run.ranked === 1,
    why: run.why ?? null,
    locked: run.locked === 1,
    ...(since !== null && { lockedSince: since, restAt: since + REST_AFTER_MS, restIn: Math.max(0, since + REST_AFTER_MS - now) }),
    replay: run.replay ?? null,
    proof: run.proof ?? null,
    hidden: run.hidden === 1,
    settled: run.settled === 1,
    gapped: run.gapped === 1,
    faulted: run.faulted === 1,
    logs: LOGS[num(run.archived)] ?? String(run.archived),
    batches: {
      count: num(run.batches),
      kept: sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM turns_all WHERE run = ? AND tail = 0', id).one().n,
      held: held?.run === id ? held.batches.length : 0,
      ticks: num(run.ticks),
      acts: num(run.acts),
      last: run.last,
    },
    tail: here ? { stored: 'object', from: here.from_tick, ticks: here.ticks, at: here.at } : inR2 ? { stored: 'r2' } : { stored: null },
    jobs,
    waitsOn,
    waitedBy,
    silentEnd: sql.exec<{ cls: string; at: number; why: string; seen: number }>('SELECT cls, at, why, seen FROM silent_ends WHERE run = ?', id).toArray()[0] ?? null,
    refusalHold: tableExists(sql, 'refusal_holds') ? (sql.exec<{ state: string; why: string; at: number }>('SELECT state, why, at FROM refusal_holds WHERE run = ?', id).toArray()[0] ?? null) : null,
    classLocked: sql.exec<{ id: string }>('SELECT id FROM runs WHERE locked = 1 AND cls = ? AND id != ?', run.cls, id).toArray().map((r) => r.id),
    laterRuns: sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM runs WHERE cls = ? AND started > ?', run.cls, run.started).one().n,
    open,
    repairs,
  };
}

/** A kept JSON column read, packed or not (HOR-9281, packed.ts): null where it's none or doesn't read. */
const readJson = (text: unknown): unknown => readPacked(text);

// ——— A run's fields repaired ———

/** The fields `repair-run` may set (the rest refused): the tail rule's lock and what it waits for. */
export const REPAIR_FIELDS = ['locked', 'replay'] as const;
type RepairField = (typeof REPAIR_FIELDS)[number];
type RepairSet = Record<RepairField, string>;

/** The combinations taken, each as runs.ts and replays.ts write it themselves; `runStateOf` lists those a run takes now. */
const REPAIRS: RepairSet[] = [
  { locked: '0', replay: 'alive' },
  { locked: '1', replay: 'waiting' },
  { locked: '1', replay: 'tail' },
];

const setText = (set: Record<string, unknown>) => Object.entries(set).map(([k, v]) => `${k}=${v === null ? 'null' : String(v)}`).join(',');

/** Where a field the whitelist leaves out is changed, with what it does besides. */
const ELSEWHERE: Record<string, string> = {
  proof: 'a run\'s proof moves the account\'s proven chain, its board rows and D1\'s facts: `replay-run` (a refused run asked again), `settle-run` (a run being checked, found honest), `replay-again` (errored jobs)',
  hidden: '`hide-run` / `unhide-run` (its board row written again)',
  state: "a run open is ended by its silence (the object's alarm), which writes the save's end",
  ended: "a run open is ended by its silence (the object's alarm), which writes the save's end",
  reason: 'a run\'s end decides its rank, its lock and its life: never changed by hand',
  ranked: 'a run\'s rank is its end\'s and its proof\'s: never changed by hand',
  gapped: 'a gap takes a run out of the proven chain, which would let the places behind it rank unchecked',
  settled: "an end cut short is finished by the object's next call or its alarm (`settleEnded`)",
};

/**
 * What `set` would change on `run` (`repair-run`), as `{ from, to }`, or why not (an ApiError: 400 for a field or value
 * the whitelist refuses, 409 for a combination the run's state refuses). Only what runs.ts and replays.ts write:
 *
 * - `locked=0,replay=alive`: a Hardcore hero locked by the tail rule unlocked as she stood, her save unchanged, as a
 *   tail no replay can play unlocks her (replays.ts settleTail, uncounted). Free-locked asks her replay; this is for a
 *   run whose replay never can (the box down for long, a run no simulation plays). A tail job still waiting may prove
 *   or refuse the run as any, but no longer buries her.
 * - `locked=1,replay=waiting|tail`: that undone, only where the lock's end was a moderator's (no tail job of the run
 *   done: a replay's own settling is never undone), the run is her class's latest and no run is open: as runs.ts end()
 *   locks her, `tail` where her tail is stored, `waiting` where it isn't.
 *
 * Never `replay=died` (a burial changes the save: LAY TO REST, or free-locked's replay), never a field outside
 * REPAIR_FIELDS (ELSEWHERE says what does it).
 */
export function planRepair(sql: SqlStorage, mode: Mode, run: RepairRun, set: Record<string, unknown>, tailStored: boolean): { from: Record<string, SqlStorageValue>; to: Record<string, SqlStorageValue> } {
  const fields = Object.keys(set);
  if (!fields.length) throw new ApiError(400, 'no_fields', `Name the fields to set: --set ${REPAIRS.map(setText).join(' | ')}.`);
  for (const field of fields) {
    if (!(REPAIR_FIELDS as readonly string[]).includes(field)) {
      throw new ApiError(400, 'field', `"${field}" isn't a field repair-run sets (it sets ${REPAIR_FIELDS.join(' and ')}, together). ${ELSEWHERE[field] ? `For ${field}: ${ELSEWHERE[field]}.` : 'Anything else is refused: no repair grants progress, items, gold, tiers or places.'}`, { field });
    }
  }
  const value = (field: RepairField) => (set[field] === undefined ? undefined : String(set[field]));
  const locked = value('locked');
  const replay = value('replay');
  if (locked !== undefined && locked !== '0' && locked !== '1') throw new ApiError(400, 'value', `locked is 0 or 1, not "${locked}".`, { field: 'locked' });
  if (replay === 'died') throw new ApiError(400, 'value', 'replay=died buries her, which changes the save: her player\'s LAY TO REST, or free-locked (her replay buries her where the batches show her death).', { field: 'replay' });
  if (replay !== undefined && !['alive', 'waiting', 'tail'].includes(replay)) throw new ApiError(400, 'value', `replay is alive (with locked=0), or waiting or tail (with locked=1), not "${replay}".`, { field: 'replay' });
  if (locked === undefined || replay === undefined || (locked === '0') !== (replay === 'alive')) {
    throw new ApiError(400, 'combination', `locked and replay are set together, as the code writes them: ${REPAIRS.map(setText).join(', ')}.`);
  }
  if (mode !== 'hardcore') throw new ApiError(409, 'not_hardcore', "Softcore's runs lock no hero: there's nothing to set.");
  const from = { locked: run.locked, replay: run.replay };
  if (locked === '0') {
    if (run.locked !== 1) throw new ApiError(409, 'not_locked', `Run ${run.id} locks no hero (its replay is ${run.replay ?? 'none'}).`, { from });
    return { from, to: { locked: 0, replay: 'alive' } };
  }
  if (run.locked === 1) throw new ApiError(409, 'locked', `Run ${run.id} locks her already (replay ${run.replay ?? 'none'}).`, { from });
  if (run.state !== 'ended' || !TAILED.includes(run.reason as RunEnd) || run.gapped === 1) throw new ApiError(409, 'not_tailed', `Run ${run.id} ended ${run.reason ?? 'not yet'}${run.gapped === 1 ? ', a gap' : ''}: the tail rule never locked her for it.`, { from });
  if (run.replay !== 'alive') throw new ApiError(409, 'not_alive', `Run ${run.id}'s replay is ${run.replay ?? 'none'}: only a hero unlocked alive is locked again.`, { from });
  const done = sql.exec<{ id: string }>("SELECT id FROM replay_jobs WHERE run = ? AND tail = 1 AND state = 'done'", run.id).toArray()[0];
  if (done) throw new ApiError(409, 'replayed', `Her tail's replay (${done.id}) settled her: a replay's verdict is never undone by hand.`, { from });
  const later = sql.exec<{ id: string }>('SELECT id FROM runs WHERE cls = ? AND started > ? ORDER BY started LIMIT 1', run.cls, run.started).toArray()[0];
  if (later) throw new ApiError(409, 'played_since', `Her class played run ${later.id} since: locking her now would freeze a hero who moved on.`, { from });
  const other = sql.exec<{ id: string }>('SELECT id FROM runs WHERE locked = 1 AND cls = ? AND id != ?', run.cls, run.id).toArray()[0];
  if (other) throw new ApiError(409, 'locked', `Her class is locked by run ${other.id} already.`, { from });
  if (sql.exec("SELECT 1 FROM runs WHERE state = 'open' LIMIT 1").toArray().length) throw new ApiError(409, 'run_open', 'A run is under way on this account: lock her once it is over.', { from });
  if (replay === 'tail' && !tailStored) throw new ApiError(409, 'no_tail', 'No tail of hers is stored: replay=waiting.', { from });
  if (replay === 'waiting' && tailStored) throw new ApiError(409, 'tail_stored', 'Her tail is stored: replay=tail.', { from });
  return { from, to: { locked: 1, replay } };
}

/** A repair's change as the log line keeps it: `locked 1->0, replay waiting->alive`. */
export const repairLine = (from: Record<string, unknown>, to: Record<string, unknown>) =>
  Object.keys(to)
    .map((k) => `${k} ${from[k] === null ? 'null' : String(from[k])}->${to[k] === null ? 'null' : String(to[k])}`)
    .join(', ');

// ——— One hero put back from a backup ———

/**
 * The fields of a save that are one class's hero, by class (meta.ts Save): put back from the backup whole, the class's
 * entry set or deleted as the backup has it. Her personal stash tab (`stashTabs[cls]`) with them.
 */
export const HERO_FIELDS = [
  'heroes',
  'equippedByClass',
  'inventoryByClass',
  'charmsByClass',
  'weaponSets',
  'gearSets',
  'mercs',
  'unlocked',
  'baalSlain',
  'terror',
  'siege',
  'skillMods',
  'buildKept',
  'retired',
  'oneHeroNote',
  'gearRested',
  'beltBought',
  'climbs',
  'lives',
  'searchAsked',
] as const;

/**
 * The fields by class left as they stand: the shops' rolls (Charsi's stock and gamble, Akara's wares, the base to
 * imbue), and what only ever grows so nothing is given twice: Akara's resets taken and paid for, a craft's claim, a
 * Diablo Clone's call. Every other field is the save's, every hero's (gold, the shared tabs, the essences, Cain, the
 * Shattered Light...), and stands too. tests/ hold this list against meta.ts's Save.
 */
export const LEFT_BY_CLASS = ['stockByClass', 'gambleByClass', 'akaraByClass', 'imbueByClass', 'resets', 'paidResets', 'crafts', 'clones'] as const;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** One class's hero out of a save: her entry of each HERO_FIELDS field (absent ones left out) and her stash tab. */
export function heroParts(save: GameSave, cls: string): Rec {
  const parts: Rec = {};
  for (const field of HERO_FIELDS) {
    const by = save[field];
    if (isRec(by) && by[cls] !== undefined) parts[field] = by[cls];
  }
  const tab = isRec(save.stashTabs) ? save.stashTabs[cls] : undefined;
  if (tab !== undefined) parts.stashTabs = tab;
  return parts;
}

/** The fields by class every save holds, kept even empty (meta.ts Save); the others go once empty, as the game drops them. */
const ALWAYS = new Set(['unlocked', 'stashTabs', 'inventoryByClass', 'equippedByClass']);

/** `save` with its hero of `cls` taken out: what a restore of her leaves as it stands. A copy. */
export function withoutHero(save: GameSave, cls: string): GameSave {
  const rest = clone(save);
  for (const field of [...HERO_FIELDS, 'stashTabs']) {
    const by = rest[field];
    if (!isRec(by) || !(cls in by)) continue;
    delete by[cls];
    if (!Object.keys(by).length && !ALWAYS.has(field)) delete rest[field];
  }
  return rest;
}

/** `rest` (a save without her) with `parts` (heroParts) put in, each field's entries kept in the classes' order. */
function withHero(rest: GameSave, cls: string, parts: Rec, classes: readonly string[]): GameSave {
  const save = clone(rest);
  for (const [field, part] of Object.entries(parts)) {
    const by = isRec(save[field]) ? (save[field] as Rec) : {};
    const ordered: Rec = {};
    for (const key of [...classes, ...Object.keys(by)]) {
      if (key === cls) ordered[key] = clone(part);
      else if (by[key] !== undefined && !(key in ordered)) ordered[key] = by[key];
    }
    save[field] = ordered;
  }
  return save;
}

/** Every item's id under `value` (runPatch.ts itemsOf: socketed jewels too). */
const idsIn = (value: unknown) => new Set(itemsOf(value).keys());

/** Where in `save` each item lies, by id: its top-level field and, for one keyed by class or tab, that key. */
function whereIn(save: GameSave): Map<string, string> {
  const where = new Map<string, string>();
  for (const [field, value] of Object.entries(save)) {
    if (isRec(value) && !('id' in value)) {
      for (const [key, inner] of Object.entries(value)) for (const id of idsIn(inner)) if (!where.has(id)) where.set(id, `${field}.${key}`);
    } else for (const id of idsIn(value)) if (!where.has(id)) where.set(id, field);
  }
  return where;
}

/** An item named as a moderator reads it: its id and its name (or base). */
const named = (map: ReturnType<typeof itemsOf>, id: string) => {
  const item = map.get(id)?.item as Rec | undefined;
  return { id, name: String(item?.name ?? item?.base ?? '?') };
};

/** Every top-level item under `value` (not socketed in another) whose ids meet `ids`, taken out, in place. How many. */
function prune(value: unknown, ids: ReadonlySet<string>): number {
  let n = 0;
  const hits = (item: unknown) => [...idsIn(item)].some((id) => ids.has(id));
  const isItem = (v: unknown) => isRec(v) && typeof v.id === 'string' && typeof v.base === 'string';
  const walk = (v: unknown) => {
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) {
        if (isItem(v[i]) && hits(v[i])) {
          v.splice(i, 1);
          n++;
        } else walk(v[i]);
      }
    } else if (isRec(v) && !isItem(v)) {
      for (const [k, inner] of Object.entries(v)) {
        if (isItem(inner) && hits(inner)) {
          delete v[k];
          n++;
        } else walk(inner);
      }
    }
  };
  walk(value);
  return n;
}

/** A hero's level as her save holds it: her run under way's, else her bank's; null for none. */
function levelOf(parts: Rec): number | null {
  type Saved = { run?: { level?: number }; build?: { level?: number } } | undefined;
  const hero = parts.heroes as { run?: Saved; kept?: Saved } | undefined;
  const of = (r: Saved) => r?.run?.level ?? r?.build?.level ?? null;
  return hero ? (of(hero.run) ?? of(hero.kept)) : null;
}

/** Her worn gear by slot, each its name. */
function gearOf(parts: Rec): Record<string, string> {
  const worn = isRec(parts.equippedByClass) ? parts.equippedByClass : {};
  return Object.fromEntries(Object.entries(worn).map(([slot, item]) => [slot, String((item as Rec | null)?.name ?? (item as Rec | null)?.base ?? '?')]));
}

/** Her Terror ladder: the tier open and her best. */
function tierOf(parts: Rec) {
  const t = parts.terror as { open?: number; best?: number } | undefined;
  return t ? { open: t.open ?? null, best: t.best ?? null } : null;
}

export interface HeroRestore {
  /** The save with her put back: the backup's hero, the current save's rest. */
  save: GameSave;
  /** What a moderator reads first. */
  diff: {
    hero: string;
    level: { now: number | null; backup: number | null };
    tier: { now: ReturnType<typeof tierOf>; backup: ReturnType<typeof tierOf> };
    unlocked: { now: unknown; backup: unknown };
    gear: { now: Record<string, string>; backup: Record<string, string> };
    items: {
      now: number;
      backup: number;
      /** On her now, in no backup of her nor anywhere else in the save: gone once she's put back. */
      lost: { id: string; name: string }[];
      /** In the backup's hero, not on her now: back with her. */
      back: { id: string; name: string }[];
      /** In the backup's hero and somewhere else in the save now (the shared stash, sold, another hero): left there. */
      elsewhere: { id: string; name: string; where: string }[];
    };
    /** Her fields that change. */
    changed: string[];
    /** What every hero shares, which stays as it is. */
    shared: { gold: unknown; essences: number };
    /** The other heroes, untouched. */
    others: string[];
  };
}

/**
 * Hero `cls` of `backup` put into `current` (`restore-hero`): her HERO_FIELDS entries and her stash tab as the backup
 * holds them, everything else as `current` holds it. An item of the backup's hero that's somewhere else in the save now
 * (moved to a shared tab, sold to Charsi, given to another hero) stays where it is and isn't put back on her, so no item
 * is ever in the save twice; listed in `elsewhere`. Both saves at the same save version (the caller brings the backup
 * up). Pure: neither save is changed.
 */
export function restoreHeroPlan(current: GameSave, backup: GameSave, cls: string, classes: readonly string[]): HeroRestore {
  const rest = withoutHero(current, cls);
  const now = heroParts(current, cls);
  const was = clone(heroParts(backup, cls));
  const restIds = whereIn(rest);
  const elsewhereIds = new Set([...idsIn(was)].filter((id) => restIds.has(id)));
  const wasItems = itemsOf(was);
  const elsewhere = [...elsewhereIds].map((id) => ({ ...named(wasItems, id), where: restIds.get(id)! }));
  prune(was, elsewhereIds);
  const save = withHero(rest, cls, was, classes);
  const nowItems = itemsOf(now);
  const putBack = idsIn(was);
  const lost = [...nowItems.keys()].filter((id) => !putBack.has(id) && !restIds.has(id)).map((id) => named(nowItems, id));
  const back = [...putBack].filter((id) => !nowItems.has(id)).map((id) => named(itemsOf(was), id));
  const changed = [...new Set([...Object.keys(now), ...Object.keys(was)])].filter((k) => stableJson(now[k] ?? null) !== stableJson(was[k] ?? null)).sort();
  const heroesOf = (s: GameSave) => (isRec(s.heroes) ? Object.keys(s.heroes) : []);
  return {
    save,
    diff: {
      hero: cls,
      level: { now: levelOf(now), backup: levelOf(was) },
      tier: { now: tierOf(now), backup: tierOf(was) },
      unlocked: { now: now.unlocked ?? 'normal', backup: was.unlocked ?? 'normal' },
      gear: { now: gearOf(now), backup: gearOf(was) },
      items: { now: nowItems.size, backup: wasItems.size, lost, back, elsewhere },
      changed,
      shared: { gold: current.gold ?? 0, essences: Array.isArray(current.essences) ? current.essences.length : 0 },
      others: heroesOf(current).filter((c) => c !== cls),
    },
  };
}

/**
 * Whether the game's own reader keeps `save` as it's put together (`restore-hero`'s round trip): read through `reread`
 * (rules.ts upgrade, offline's loadSave), her fields come out as the same reader gives them from the backup itself, and
 * every other field as it gives them from the current save, and no item is in it twice that wasn't before. The fields
 * that don't: none where it holds.
 */
export function unkept(save: GameSave, current: GameSave, backup: GameSave, cls: string, reread: (s: GameSave) => GameSave): string[] {
  const read = reread(clone(save));
  const mine = heroParts(read, cls);
  const theirs = heroParts(reread(clone(backup)), cls);
  // Her items left elsewhere (`elsewhere`) aren't on her as put together: the backup's read without them.
  const left = new Set([...idsIn(theirs)].filter((id) => !idsIn(mine).has(id)));
  if (left.size) prune(theirs, left);
  const off = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].filter((k) => stableJson(mine[k] ?? null) !== stableJson(theirs[k] ?? null)).map((k) => `${k} (hers)`);
  const rest = withoutHero(read, cls);
  const restNow = withoutHero(reread(clone(current)), cls);
  for (const k of new Set([...Object.keys(rest), ...Object.keys(restNow)])) if (stableJson(rest[k] ?? null) !== stableJson(restNow[k] ?? null)) off.push(k);
  // Never an item twice where the save before had it once.
  const before = itemsOf(current);
  for (const [id, { count }] of itemsOf(save)) if (count > 1 && (before.get(id)?.count ?? 0) < count) off.push(`item ${id} twice`);
  return off;
}
