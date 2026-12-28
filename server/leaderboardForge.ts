// Charsi's Forge's tries on the leaderboard service (HOR-6256, docs/design/2026-11-03-tempering.md "The leaderboard and
// the server"). The owner, 3 Nov: "server must know about every anvil attempt to avoid scum saving". The game sends each
// try (POST /forge) with the item as rolled and its Forge state; the service rolls it with its own random numbers,
// keeps the item's record (ForgeRow: what the item is, its state and how many tries it took) and answers the outcome
// with the record's new head. Nothing is rolled in the game, so no save or code tells a try's outcome before it's made.
// A try on an item whose state isn't the service's latest is refused with the service's (409 `stale`), which the game
// takes: a save put back after a brick gets the brick back. Its own bucket (FORGE_LIMIT), apart from the runs'.
import { createHash, randomInt } from 'node:crypto';
import { baseTier } from '../src/leaderboard/baseChains.ts';
import { cappedTempers, forgeTry, packedCapLines, packedTemperLines, readForge, temperRefused, trimmedTempers, upgradeCost, UPGRADE_COSTS, type ForgeAct, type ForgeState } from '../src/leaderboard/forge.ts';
import { RARITY_OF, readPacked, type PackedItem } from '../src/leaderboard/pack.ts';
import { publicId } from '../src/leaderboard/record.ts';

/** The Forge's posts an address may make an hour: a player tempering a kit clicks a few hundred times at most. */
export const FORGE_LIMIT = 1200;

/**
 * The body's version: 2 since HOR-6667, whose game reads a Forge state's `hf` (its one Hellforge used). A version 1
 * call is 20261105.1's game, whose readForge refuses a state with a key it doesn't know: its answers leave `hf` out
 * (forOld), so it keeps taking the service's state, and the service still refuses its item's second Hellforge.
 */
export const FORGE_CALL = 2;
const FORGE_CALLS = [1, 2] as const;

/** An item's record on the service: what it is as rolled, its Forge state as the service made it, its tries, when last. */
export interface ForgeRow {
  print: string;
  forge: ForgeState;
  tries: number;
  seen: number;
  /**
   * Its last states before this one, newest first, each with its head and when a try replaced it: a run that ended
   * while one was current still ranks in it (a run waiting in the game's queue as the player tempers on).
   */
  past?: { h: string; state: string; until: number; trim?: 1 }[];
  /** The Burning Essences of Terror its tries cost (each 1, an Upgrade 3 or 6): the save's are watched, never judged. */
  spent?: number;
  /**
   * A magic item's record reset (HOR-6743: Temper no longer takes one): its tempers and Hellforge off, once
   * (settledRow), and the essences they cost owed back to the save until its game claims them (`claim`).
   */
  reset?: 1;
  owed?: number;
  /** The claim that took them: its id and how many, given again to the same claim alone (a lost answer's retry). */
  claimed?: { id: string; owed: number };
  /**
   * Locked against every try for good (HOR-6749): a save put back LOCK_BEHIND tries or more named it (forgeBehind), as
   * one does to try again for free after tempers it didn't want. It keeps what it holds; looks and claims still answer.
   */
  locked?: 1;
}

/**
 * How many past states a record keeps at the least, and how long one counts for a run that ended in it: the game's
 * queue's month. 12 before HOR-7017: a run waiting in the game's queue while its player tried on past 12 was refused, its
 * state forgotten (live, 6 Nov: a player's Druid, four runs, Enigma 28 tries).
 */
const PAST_KEPT = 64;
/**
 * And every state replaced within this long, however many (HOR-7017, the owner, 6 Nov: "even if temper goes beyond 64 it
 * wont fail"): the time a run waits in the game's queue while its player tempers on, its sends held to 20 an hour. On
 * 6 Nov's backup, a day of the Forge, the most tried item had 1,947 tries; a state is ~100 bytes.
 */
const PAST_WINDOW_MS = 48 * 3600 * 1000;

/**
 * A record's past with `latest` the newest (`past` newest first, each `until` when a try replaced it): at least PAST_KEPT,
 * every one replaced within PAST_WINDOW_MS, and a trim's for the month it ranks (forgeFaults).
 */
function keptPast(latest: NonNullable<ForgeRow['past']>[number], past: ForgeRow['past'], now: number): NonNullable<ForgeRow['past']> {
  return [latest, ...(past ?? [])].filter((p, i) => i < PAST_KEPT || now - p.until <= PAST_WINDOW_MS || (p.trim && now - p.until <= PAST_MS));
}
/**
 * How many tries behind its record a save may name an item before the item is locked (HOR-6749, the owner, 5 Nov: "just
 * blocking that item with further tempers ... like the simplest solution"): a lost answer or a sync's lag is 1.
 */
export const LOCK_BEHIND = 3;

/**
 * How many tries the state an item's save names (`held`) is behind its record: 0 at its latest, the tries since a past
 * state (a trim's or a magic item's reset is none), PAST_KEPT for one older than the record keeps or for no state at all
 * on an item tried. Past entries are newest first: the change out of past[j] was a try unless it's a trim.
 */
export function forgeBehind(row: ForgeRow, held: ForgeState): number {
  if ((held.h ?? null) === (row.forge.h ?? null)) return 0;
  const at = row.past?.findIndex((p) => p.h === held.h) ?? -1;
  if (at < 0) return held.h || row.tries ? PAST_KEPT : 0;
  return row.past!.slice(0, at + 1).filter((p) => !p.trim).length;
}
const PAST_MS = 31 * 24 * 3600 * 1000;
/** A save's essences spent at the Forge past each of these is logged (HOR-6256's "Essences, watched"): never refused. */
export const SPENT_WATCH = [500, 1000, 2000, 4000, 8000, 16000];

/** Items' records by save (forgeKey) and item id: the database's table, or memory's. */
export interface ForgeRows {
  get(key: string, id: string): ForgeRow | undefined;
  set(key: string, id: string, row: ForgeRow): void;
  /** How many rows the players' saves hold, both modes' (a removal on request's dry run). */
  count(players: Iterable<string>): number;
  /** The players' rows, both modes' (a removal on request): how many went. */
  forget(players: Iterable<string>): number;
  /** The essences a save's items' tries cost in all (ForgeRow.spent). */
  spentBy(key: string): number;
  readonly size: number;
}

/** A save's key: its public id, Hardcore's apart. */
export const forgeKey = (player: string, hc: boolean) => (hc ? `hc:${player}` : player);

/** For MemoryStore and FileStore: a Map, gone with a restart. */
export class MemoryForge implements ForgeRows {
  private rows = new Map<string, Map<string, ForgeRow>>();
  get(key: string, id: string) {
    const row = this.rows.get(key)?.get(id);
    return row && structuredClone(row);
  }
  set(key: string, id: string, row: ForgeRow) {
    const save = this.rows.get(key) ?? new Map<string, ForgeRow>();
    save.set(id, structuredClone(row));
    this.rows.set(key, save);
  }
  count(players: Iterable<string>) {
    let n = 0;
    for (const p of players) for (const hc of [false, true]) n += this.rows.get(forgeKey(p, hc))?.size ?? 0;
    return n;
  }
  forget(players: Iterable<string>) {
    const list = [...players];
    const n = this.count(list);
    for (const p of list) for (const hc of [false, true]) this.rows.delete(forgeKey(p, hc));
    return n;
  }
  spentBy(key: string) {
    let n = 0;
    for (const row of this.rows.get(key)?.values() ?? []) n += row.spent ?? 0;
    return n;
  }
  get size() {
    let n = 0;
    for (const save of this.rows.values()) n += save.size;
    return n;
  }
}

/** A try as the game sends it. */
export interface ForgeCall {
  v: (typeof FORGE_CALLS)[number];
  /** The save's anonymous id (leaderboardId.ts), as a run sends it. */
  player: string;
  /** Hardcore's save, apart from Softcore's. */
  hc: boolean;
  /** A try, or `look`: the item's record as the service holds it, no try made (the game's sync as the camp opens). */
  act: ForgeAct | 'look' | 'claim';
  /** The item packed as rolled (pack.ts), with its Forge state as the game holds it (`f`). */
  item: PackedItem;
  /** A claim's id (HOR-6743), the game's own: the same claim sent again gets the same essences, any other none. */
  claim?: string;
}

const PLAYER = /^[A-Za-z0-9_-]{16,32}$/;
const CLAIM = /^[0-9a-f]{16,64}$/;
const ACTS: readonly (ForgeAct | 'look' | 'claim')[] = ['temper', 'clean', 'hellforge', 'upgrade', 'look', 'claim'];

/** The body checked, or the reason it isn't a try. */
export function validateForge(raw: unknown): ForgeCall | { error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { error: 'malformed' };
  const { v, player, hc, act, item, claim } = raw as Record<string, unknown>;
  if (!(FORGE_CALLS as readonly unknown[]).includes(v)) return { error: 'version' };
  if (typeof player !== 'string' || !PLAYER.test(player)) return { error: 'player' };
  if (hc !== undefined && typeof hc !== 'boolean') return { error: 'mode' };
  if (typeof act !== 'string' || !(ACTS as readonly string[]).includes(act)) return { error: 'act' };
  const packed = readPacked(item);
  if (!packed || packed.j?.some((jewel) => jewel.f)) return { error: 'item' };
  if (act === 'claim' && (typeof claim !== 'string' || !CLAIM.test(claim))) return { error: 'claim' };
  return { v: v as ForgeCall['v'], player, hc: hc === true, act: act as ForgeCall['act'], item: packed, ...(act === 'claim' && { claim: claim as string }) };
}

const hex = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** What the item is as rolled, which its tries hold to: its base, rarity, name and lines, never its Forge state. */
export function forgePrint(item: PackedItem): string {
  return hex(JSON.stringify([item.b, item.r, item.n, item.s ?? null, item.m ?? null, item.g ?? null]));
}

/** The record's head after `tries` tries ending in `forge`: what a try must name to be taken. */
export function forgeHead(key: string, id: string, tries: number, forge: ForgeState): string {
  const { h: _h, ...state } = forge;
  return hex(`${key}|${id}|${tries}|${JSON.stringify(state)}`);
}

/** A draw in [0, 1) from the service's own random numbers. */
const draw = () => randomInt(0, 2 ** 32) / 2 ** 32;

export interface ForgeContext {
  rows: ForgeRows;
  now(): number;
  log(line: string): void;
  /** The service's draws, its own random numbers: a test passes its own. */
  draw?(): number;
}

export interface ForgeAnswer {
  status: number;
  body: unknown;
}

/**
 * A try (POST /forge): checked, held to the item's record, rolled, recorded. 200 with the outcome and the item's new
 * state; 409 `stale` with the service's state when the item's isn't its latest (or claims tempers it never saw); 422
 * `item` for an item whose lines aren't the ones its record began with; 422 `refused` with why when the Forge doesn't
 * take the try (nothing spent).
 */
export async function forgeCall(ctx: ForgeContext, raw: unknown): Promise<ForgeAnswer> {
  const call = validateForge(raw);
  if ('error' in call) return { status: 400, body: { error: call.error } };
  const answer = await answerCall(ctx, call);
  return call.v === 1 ? forOld(answer) : answer;
}

async function answerCall(ctx: ForgeContext, call: ForgeCall): Promise<ForgeAnswer> {
  const player = await publicId(call.player);
  const key = forgeKey(player, call.hc);
  const { item } = call;
  const print = forgePrint(item);
  const row = settledRow(ctx.rows, key, item, ctx.now(), ctx.log);
  const held = readForge(item.f ?? {}) ?? {};
  if (row && row.print !== print) {
    ctx.log(`leaderboard: a forge try on an item its record doesn't know (${item.n})`);
    return { status: 422, body: { error: 'item' } };
  }
  const known: ForgeState = row?.forge ?? {};
  // A save put back on the item (HOR-6749): named LOCK_BEHIND tries or more behind its record, the item is locked for good.
  if (row && !row.locked && call.act !== 'claim') {
    const behind = forgeBehind(row, held);
    if (behind >= LOCK_BEHIND) {
      ctx.rows.set(key, item.i, { ...row, locked: 1 });
      row.locked = 1;
      ctx.log(`leaderboard: forge: an item locked, its save put back ${behind >= PAST_KEPT ? `${PAST_KEPT} or more` : behind} tries (${item.n})`);
    }
  }
  // A look (HOR-6256): what the record holds, unchanged and uncounted, so a save put back (an older copy, another
  // device's) wears its items as the service last left them before it runs; 404 for an item with no record, which the
  // game leaves as it is (a record lost to a restore never strips a player's tempers).
  // Essences owed back (a magic item's reset, HOR-6743) ride on a look until the game claims them.
  const owed = row?.owed ? { owed: row.owed } : {};
  if (call.act === 'look') return row ? { status: 200, body: { ok: true, outcome: 'look', forge: known, ...owed } } : { status: 404, body: { error: 'unknown' } };
  // The item names the head the service gave it last; one with no record claims nothing.
  if ((held.h ?? null) !== (known.h ?? null) || (!row && Object.keys(held).length)) return { status: 409, body: { error: 'stale', forge: known, ...owed } };
  // The game claims the essences owed (HOR-6743), naming its head and the claim's own id: the first claim takes them,
  // the same claim sent again (its answer lost) is told the same count, any other none. The game pays what its claim
  // is told, so a save put back, another device or a second sync never pays twice. No try, so the head stays.
  if (call.act === 'claim') {
    if (!row) return { status: 404, body: { error: 'unknown' } };
    let given = 0;
    if (row.owed) {
      given = row.owed;
      ctx.rows.set(key, item.i, { ...row, owed: 0, claimed: { id: call.claim!, owed: given } });
    } else if (row.claimed && row.claimed.id === call.claim) given = row.claimed.owed;
    return { status: 200, body: { ok: true, outcome: 'claimed', forge: known, owed: given } };
  }
  // A locked item takes no try (HOR-6749): nothing spent.
  if (row?.locked) return { status: 422, body: { error: 'refused', why: 'locked' } };
  const { h: _h, ...state } = known;
  const roll = ctx.draw ?? draw;
  // Upgrade climbs the chain of the base the item dropped on (`b`, which it keeps), baseChains.ts, for a magic, rare or
  // runeword item alone (upgradeTakes).
  const rarity = RARITY_OF[item.r];
  const tried = forgeTry(call.act as ForgeAct, packedTemperLines(item), state, { take: roll(), pick: roll(), fate: roll() }, item.b, rarity, undefined, packedCapLines(item), packedCapLines(item, true));
  if ('refused' in tried) return { status: 422, body: { error: 'refused', why: tried.refused } };
  const tries = (row?.tries ?? 0) + 1;
  const forge: ForgeState = { ...tried.forge, h: forgeHead(key, item.i, tries, tried.forge) };
  const now = ctx.now();
  const past = row?.forge.h ? keptPast({ h: row.forge.h, state: stateOf(row.forge), until: now }, row.past, now) : row?.past;
  const cost = call.act === 'upgrade' ? (upgradeCost(item.b, state, rarity) ?? 0) : 1;
  const spent = (row?.spent ?? 0) + cost;
  ctx.rows.set(key, item.i, { print, forge, tries, seen: now, ...(past?.length && { past }), spent, ...(row?.reset && { reset: 1 as const }), ...(row?.owed && { owed: row.owed }), ...(row?.claimed && { claimed: row.claimed }), ...(row?.locked && { locked: 1 as const }) });
  // The save's essences watched (the design's "Essences, watched"): a line as its spending passes each mark, so a save
  // spending far past what its clears drop can be looked at. Never a refusal.
  const total = ctx.rows.spentBy(key);
  const mark = SPENT_WATCH.find((m) => total >= m && total - cost < m);
  if (mark) ctx.log(`leaderboard: forge: a save has spent ${mark} Burning Essences of Terror at the Forge (${key.slice(0, 8)}…)`);
  return { status: 200, body: { ok: true, outcome: tried.outcome, ...('line' in tried && { line: tried.line }), forge, ...owed } };
}

/** The essences Upgrade took from an item on `base` (the one it dropped on) for `up` bases up: 3, then 6. */
function upgradesPaid(base: string, up = 0): number {
  const tier = baseTier(base) ?? 0;
  let paid = 0;
  for (let k = 1; k <= up; k++) paid += UPGRADE_COSTS[tier + k - 1] ?? 0;
  return paid;
}

/**
 * The record of `item` as the rules stand: trimmed to the cap (cappedRow), and a magic item's reset once (HOR-6743,
 * the owner, 5 Nov: "blue items that had already been tempered, revert them to normal state and give players the
 * amount of essence"): its tempers and Hellforge off, its upgrade kept, a new head the save takes at its next look,
 * the state it held kept in its past (`trim`) so a run played in it still ranks, and every essence its tries cost but
 * Upgrade's owed back (`owed`) till the game claims them.
 */
export function settledRow(rows: ForgeRows, key: string, item: PackedItem, now: number, log?: (line: string) => void): ForgeRow | undefined {
  const row = cappedRow(rows, key, item, now, log);
  if (!row || row.reset || !temperRefused(RARITY_OF[item.r]) || row.print !== forgePrint(item)) return row;
  const paid = upgradesPaid(item.b, row.forge.up);
  const back = Math.max(0, (row.spent ?? 0) - paid);
  if (!row.forge.t && !row.forge.hf && !back) return row;
  // On top of what a trim to the cap already owes it (cappedRow, which took as many off its `spent`).
  const owed = (row.owed ?? 0) + back;
  const state: ForgeState = row.forge.up ? { up: row.forge.up } : {};
  const forge: ForgeState = { ...state, h: forgeHead(key, item.i, row.tries, state) };
  const past = row.forge.h ? keptPast({ h: row.forge.h, state: stateOf(row.forge), until: now, trim: 1 as const }, row.past, now) : row.past;
  const reset: ForgeRow = { ...row, forge, ...(past?.length && { past }), spent: paid, reset: 1, owed };
  rows.set(key, item.i, reset);
  log?.(`leaderboard: forge: a magic item's tempers reset (${heldOf(row.forge)} off, ${owed} essences owed back)`);
  return reset;
}

/**
 * The item's record, trimmed to the rules once where it holds more tempers than they give: HOR-6667's cap of 10
 * (forge.ts cappedTempers), then HOR-7782's own cap of the item, 2 a temper line (trimmedTempers), the trimmed
 * tempers' average cost owed back (`owed`, claimed as HOR-6743's are; its `spent` down by as many). A new head, so an
 * older build's save takes the trimmed state at the camp's look as from any other change, and the state it held kept
 * in its past (`trim`), so a run played in it still ranks (forgeFaults); a trim counts no try (forgeBehind). A state the
 * rules reach is never trimmed, so it happens once. A record whose item isn't the one it began with is held to
 * HOR-6667's cap alone: its lines can't be counted.
 */
export function cappedRow(rows: ForgeRows, key: string, item: PackedItem, now: number, log?: (line: string) => void): ForgeRow | undefined {
  const id = item.i;
  const row = rows.get(key, id);
  if (!row) return row;
  const same = row.print === forgePrint(item);
  // A god tier doubled at the cap its lines gave before HOR-9414 keeps its doubling (trimmedTempers' `oldCount`).
  const cut = same ? trimmedTempers(row.forge, packedCapLines(item), packedCapLines(item, true)) : (() => {
    const state = cappedTempers(row.forge);
    return state && { forge: state, refund: 0 };
  })();
  if (!cut) return row;
  const { h: _h, ...trimmed } = cut.forge;
  const forge: ForgeState = { ...trimmed, h: forgeHead(key, id, row.tries, trimmed) };
  const past = row.forge.h ? keptPast({ h: row.forge.h, state: stateOf(row.forge), until: now, trim: 1 as const }, row.past, now) : row.past;
  const owed = (row.owed ?? 0) + cut.refund;
  const capped: ForgeRow = { ...row, forge, ...(past?.length && { past }), ...(cut.refund && { owed, spent: Math.max(0, (row.spent ?? 0) - cut.refund) }) };
  rows.set(key, id, capped);
  log?.(`leaderboard: forge: an item's tempers trimmed to the cap (${heldOf(row.forge)} to ${heldOf(forge)}${forge.hf ? ', its Hellforge counted used' : ''}${cut.refund ? `, ${cut.refund} essences owed back` : ''})`);
  return capped;
}

const heldOf = (f: ForgeState) => Object.values(f.t ?? {}).reduce((sum, n) => sum + n, 0);

/**
 * A Forge state as two can be compared for a run: its tempers by line in order and the upgrade, never the head nor the
 * Hellforge used (HOR-6667): `hf` gates a try, never what the item does, and 20261105.1's game never holds it.
 */
const stateOf = (f: ForgeState) => JSON.stringify([Object.entries(f.t ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)), f.up ?? null]);

/** An answer as a version 1 call's game reads it (FORGE_CALL): its Forge state without `hf` or `g` (HOR-9015), which its readForge refuses. */
function forOld(answer: ForgeAnswer): ForgeAnswer {
  const body = answer.body as { forge?: ForgeState } | null;
  if (!body?.forge?.hf && !body?.forge?.g) return answer;
  const { hf: _hf, g: _g, ...forge } = body.forge;
  return { ...answer, body: { ...body, forge } };
}

/** A record's worn items, as a run carries them: hers, her weapon set put away, her mercenary's. */
interface WornRecord {
  hero: { gear: readonly { slot: string; item: PackedItem }[]; swap?: readonly { slot: string; item: PackedItem }[] };
  merc?: { gear: readonly { slot: string; item: PackedItem }[] };
}

/**
 * The worn items of a run's record whose Forge state isn't the service's record of it (HOR-6256), each as
 * `<slot>: <name>`: one claiming tempers or an upgrade the service never made, or other ones than its latest,
 * or not the item its record began with. An item the Forge never touched holds nothing to check.
 */
export function forgeFaults(rows: ForgeRows, key: string, record: WornRecord, seen?: number, now = Date.now(), log?: (line: string) => void): string[] {
  const faults: string[] = [];
  const worn = [...record.hero.gear, ...(record.hero.swap ?? []).map((g) => ({ ...g, slot: `swap ${g.slot}` })), ...(record.merc?.gear ?? []).map((g) => ({ ...g, slot: `merc ${g.slot}` }))];
  for (const { slot, item } of worn) {
    const f = item.f;
    if (!f || (!f.t && !f.up)) continue;
    const row = settledRow(rows, key, item, now, log);
    // Why, in the log only (live, 5 Nov: forge refusals grew through the day with no way to tell their cause).
    const fault = (why: string) => {
      faults.push(`${slot}: ${item.n}`);
      log?.(`leaderboard: forge fault: ${slot} ${item.n}: ${why}${row ? `; ${row.tries} tries, ${row.past?.length ?? 0} past` : ''}`);
    };
    if (!row) {
      fault('no record');
      continue;
    }
    if (row.print !== forgePrint(item)) {
      fault('another item than its record');
      continue;
    }
    if (row.forge.h === f.h && stateOf(row.forge) === stateOf(f)) continue;
    // A state the service replaced after the run's last checkpoint reached it (`seen`, the service's own clock, never the
    // device's), within the queue's month: the run was played in it, and waited in the game's queue as the player
    // tempered on. A run with no checkpoints the service saw ranks only in the latest.
    const was = row.past?.find((p) => p.h === f.h && p.state === stateOf(f));
    // The state a trim replaced (HOR-6667) is the service's own, made under the rules before the cap: a run in it ranks
    // for the queue's month, whenever it was played. A player who goes from tier to tier without the camp's look
    // (Game.ts syncForge) plays on in it after the trim (live, 5 Nov: such runs were refused and sent again and again).
    if (was?.trim && now - was.until <= PAST_MS) continue;
    const mins = (ms: number) => `${Math.round(ms / 60_000)} min`;
    if (!was) fault(row.forge.h === f.h ? 'its head, another state' : row.past?.some((p) => p.h === f.h) ? 'a past head, another state' : 'a head the record no longer holds');
    else if (seen === undefined) fault('a past state, no checkpoint seen');
    else if (seen > was.until) fault(`a past state, replaced ${mins(seen - was.until)} before its last checkpoint`);
    else if (was.until - seen > PAST_MS) fault('a past state, past the month');
  }
  return faults;
}
