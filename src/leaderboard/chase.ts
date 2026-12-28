// The chase ledger (HOR-6135; the owner's of 3 Nov on HOR-2136, "Approve the ledger"): the ubers' chase items each by its
// id, from its find to its spend, so a board's Hellfire Torch or Annihilus came down a chain the service watched. A
// copied save, or an edited one made legit again, turns a forged or copied Stone of Jordan or key into a real charm
// with an id the game made, which the item rules can't tell apart (legit.ts `forged`); the service, which decides what
// the board believes ("the client can't keep a secret", saves.md), can. Pure, no game imports: the service has no D2
// files.
//
//  - The kinds (CHASE_KINDS): the two charms, worn in the Charms window (WORN_CHASE), and what a run spends on the way
//    to them (SPENT_KINDS: the Stone of Jordan the Diablo Clone comes for, the three keys, the three organs). The service
//    knows them all from the first step, so the later steps bring their drops without changing it again.
//  - The game keeps each find and spend in the save until a stored clear confirms it (src/game/chase.ts), and every
//    record carries those (`chase`: finds [id, kind], spends [id, kind, run]): a death, a stale build's refusal or the
//    queue loses none. A spend names the run it was made in, so the same spend carried again is no second one.
//  - The service (server/leaderboardChase.ts) holds a clear to them (chaseFaults): a worn charm whose find it never
//    logged, nor this record carries, or a spend of what it never saw found. Any is `chase`
//    (climb.ts WHYS): the run is kept, unverified, never refused (the owner's of 2 Nov: a legit run is never lost). As
//    it stores the clear it logs what it carried (chaseNotes); a record whose spends failed logs its finds unvouched, so
//    what they made never ranks, and one whose save was edited or restored (VOUCHES_NOT) too.
//  - The same id spent again in a later run is no fault (HOR-6641): a Diablo Clone, a Pandemonium level or Uber
//    Tristram fought again spent it again in builds before the fix, and 1,440 legit runs went unverified in a day. A
//    copy of a save playing it apart is the climb chain's to catch (`restored`, which VOUCHES_NOT leaves unvouched).
//  - Its checkpoints (HOR-5971) each say which chase charms were worn, so a charm the ledger can't vouch for, worn in
//    the run and swapped out before the boss, is held against the clear as if worn at it (leaderboardChecks.ts).

/** Every kind the ledger follows. */
export const CHASE_KINDS = ['torch', 'annihilus', 'soj', 'pk1', 'pk2', 'pk3', 'mbr', 'dhn', 'bey'] as const;
export type ChaseKind = (typeof CHASE_KINDS)[number];

/**
 * The kinds a run spends on the way to the charms: the Stone of Jordan sold for the Diablo Clone (HOR-406), the Keys of
 * Terror, Hate and Destruction (misc.txt pk1-pk3) and Mephisto's Brain, Diablo's Horn and Baal's Eye (mbr, dhn, bey).
 */
export const SPENT_KINDS: readonly ChaseKind[] = ['soj', 'pk1', 'pk2', 'pk3', 'mbr', 'dhn', 'bey'];

/** The worn uniques the ledger vouches for, by name: the ubers' charms, which count from the Charms window. */
export const WORN_CHASE: Readonly<Record<string, ChaseKind>> = { 'Hellfire Torch': 'torch', Annihilus: 'annihilus' };

/** A find: the item's id (items.ts newId) and its kind. */
export type ChaseFind = [id: string, kind: ChaseKind];
/** A spend: the item's id, its kind, and the run it was spent in (record.ts RUN_ID). */
export type ChaseSpend = [id: string, kind: ChaseKind, run: string];

/** What a record carries: the save's finds and spends that no stored clear has confirmed yet. */
export interface ChaseRecord {
  f?: ChaseFind[];
  s?: ChaseSpend[];
}

/** The most of each a record carries: a save holds far fewer unconfirmed, and one past it is no game's. */
export const CHASE_MOST = 256;
/** An item id as the game writes it: legit.ts ITEM_ID_SHAPE (tests/chaseLedger.test.ts holds them equal). */
export const CHASE_ID = /^[0-9a-z]{0,8}[0-9a-z]{8}$/;

const isKind = (v: unknown): v is ChaseKind => (CHASE_KINDS as readonly unknown[]).includes(v);
const isId = (v: unknown): v is string => typeof v === 'string' && CHASE_ID.test(v);

/**
 * A record's `chase` (record.ts validateRecord), each entry in its shape and a kind it follows (a spend's, one that is
 * spent), its run id in `runId`'s; null for any other. An empty one reads as none.
 */
export function readChaseRecord(raw: unknown, runId: RegExp): ChaseRecord | null | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const { f, s, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length) return null;
  const list = (v: unknown, length: number) => v === undefined || (Array.isArray(v) && v.length <= CHASE_MOST && v.every((e) => Array.isArray(e) && e.length === length));
  if (!list(f, 2) || !list(s, 3)) return null;
  const finds = (f ?? []) as unknown[][];
  const spends = (s ?? []) as unknown[][];
  if (!finds.every(([id, kind]) => isId(id) && isKind(kind))) return null;
  if (!spends.every(([id, kind, run]) => isId(id) && isKind(kind) && SPENT_KINDS.includes(kind) && typeof run === 'string' && runId.test(run))) return null;
  const out: ChaseRecord = { ...(finds.length && { f: finds as ChaseFind[] }), ...(spends.length && { s: spends as ChaseSpend[] }) };
  return out.f || out.s ? out : undefined;
}

/** What the service holds of one chase item of a save (server/leaderboardChase.ts ChaseRows). */
export interface ChaseRow {
  k: ChaseKind;
  /** Its find as logged: when (the service's clock, ms), and whether it's vouched for (chaseNotes). */
  f?: { at: number; v: boolean };
  /** The run it was spent in, and when: the first one. */
  s?: { run: string; at: number };
}

/** The chase charms a record's hero wears in her Charms window, by id and kind. */
export function wornChase(record: { hero: { charms?: readonly { item: { i: string; r: string; n: string } }[] } }): ChaseFind[] {
  const worn: ChaseFind[] = [];
  for (const { item } of record.hero.charms ?? []) {
    const kind = item.r === 'u' ? WORN_CHASE[item.n] : undefined;
    if (kind && !worn.some(([id]) => id === item.i)) worn.push([item.i, kind]);
  }
  return worn;
}

/** What doesn't hold, as fixed words for the log: what was worn, and what was spent (whose fault leaves finds unvouched). */
export interface ChaseFaults {
  worn: string[];
  spent: string[];
}

/**
 * Why a clear's chase doesn't hold (`chase` its record's, `worn` the charms worn at it and at its checkpoints, `row` what
 * the service holds of an id for the save): a worn charm whose find was never logged vouched, nor is in this record; a
 * spend of what was never found so; an id of another kind than it was found as. A spend of an id another run spent
 * before is none (HOR-6641: the uber fought again). Empty lists when it holds.
 */
export function chaseFaults(chase: ChaseRecord | undefined, worn: readonly ChaseFind[], row: (id: string) => ChaseRow | undefined): ChaseFaults {
  const out: ChaseFaults = { worn: [], spent: [] };
  const found = new Map((chase?.f ?? []).map(([id, kind]) => [id, kind]));
  /** Whether `id` is vouched for as `kind`: found in this record, or logged so before. */
  const vouched = (id: string, kind: ChaseKind) => {
    const r = row(id);
    if (r && r.k !== kind) return false;
    return found.get(id) === kind || !!r?.f?.v;
  };
  for (const [id, kind] of chase?.f ?? []) {
    const r = row(id);
    if (r && r.k !== kind) out.spent.push(`${kind} found as another kind`);
  }
  for (const [id, kind] of worn) if (!vouched(id, kind)) out.worn.push(`${kind} worn unvouched`);
  for (const [id, kind] of chase?.s ?? []) if (!vouched(id, kind)) out.spent.push(`${kind} spent unvouched`);
  return out;
}

/**
 * Unverified reasons whose save the ledger won't vouch for (climb.ts WHYS): one changed outside the game, or played from
 * an older copy (what it found may be found again in the copy).
 */
export const VOUCHES_NOT = ['edited', 'restored'] as const;

/**
 * The rows a stored clear writes (server/leaderboardChase.ts): each find logged if it wasn't, vouched when `vouch` (its
 * spends held and its save is one VOUCHES_NOT leaves out); each spend's first run. One logged before stays as it was:
 * the first sighting is the one that counts.
 */
export function chaseNotes(chase: ChaseRecord | undefined, row: (id: string) => ChaseRow | undefined, vouch: boolean, now: number): [id: string, row: ChaseRow][] {
  const out = new Map<string, ChaseRow>();
  const get = (id: string, kind: ChaseKind): ChaseRow => out.get(id) ?? structuredClone(row(id)) ?? { k: kind };
  for (const [id, kind] of chase?.f ?? []) {
    const r = get(id, kind);
    if (r.k !== kind || r.f) continue;
    r.f = { at: now, v: vouch };
    out.set(id, r);
  }
  for (const [id, kind, run] of chase?.s ?? []) {
    const r = get(id, kind);
    if (r.k !== kind || r.s) continue;
    r.s = { run, at: now };
    out.set(id, r);
  }
  return [...out];
}
