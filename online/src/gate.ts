// The cap on players online at once (HOR-7092; the owner's decision 4, 8 Nov: 5,000, with a queue past it). One
// Durable Object, the gate, counts the places and keeps the queue: docs/reference/online.md "The cap".
//
// A player is online while they play: a place, held for PLACE_MS after the call that last renewed it. Only play renews
// it (HOR-7469, the owner's decision of 9 Nov): a camp action, a run's start, its batches that played ticks, its tail and
// end, a lay-to-rest. A save's load and the door get a place where one is free, and pass while it lasts, but never
// extend it, so a page or a bot that only loads loses its place 10 minutes on. The account objects renew it with the
// gate at most every RENEW_MS (account.ts place), so a player costs the gate one call every five minutes, whatever they
// do, and an idle place goes 5 to 10 minutes after the last play. A run is never cut off: its batches, tail and end
// pass whatever the count. Past the cap, a player who has no place waits in a queue, first come first served: the
// waiting page checks again after the seconds the gate says (checkAfter), and a page that stops checking loses its
// place after WAIT_LOST_MS. A place frees as it lapses; the one at the queue's head takes it at its next check.
//
// The places are in the object's memory (a renewal is no write), and a snapshot of them goes to its storage at most
// once a minute, read back if the object starts again (a deploy). The queue is written as it changes (a join, a
// leave), so a waiting page keeps its place across a restart. The cap is PLAYERS_MOST (wrangler.toml), or the number
// the owner sets by the admin call (moderation.ts, players-most), kept here.

import type { Env } from './env.ts';
import { json } from './http.ts';
import { MINUTE } from './limits.ts';

/** How long a place lasts after the call that renewed it. */
export const PLACE_MS = 10 * MINUTE;
/** How often an account object renews its place, at most. */
export const RENEW_MS = 5 * MINUTE;
/** A waiting page that hasn't checked for this long has gone: its place in the queue goes. */
export const WAIT_LOST_MS = 5 * MINUTE;
/** The cap where PLAYERS_MOST isn't set (the owner's decision 4). */
export const PLAYERS_MOST = 5000;
/** The places' snapshot, at most this often. */
const SNAPSHOT_MS = MINUTE;
/** The waiting pages gone quiet are looked for at most this often. */
const SWEEP_MS = 5_000;
/** Places in one row of the snapshot. */
const CHUNK = 1000;

/** Seconds a waiting page waits before it checks again: sooner near the head, where places come. */
export function checkAfter(place: number): number {
  return place <= 50 ? 30 : place <= 1000 ? 60 : 120;
}

/** What the gate is asked. */
export type GateCall =
  /**
   * An account at the door or calling without a place it knows of: let in, or its place in the queue. `keep`: the
   * caller holds a place (an account object renewing one), or is in a run, and is let in whatever the count. `renew`
   * false (a load, the door): a place held passes as it is, not extended; without one, as any call.
   */
  | { op: 'enter'; account: string; now: number; keep?: boolean; renew?: boolean }
  /** How many are online and waiting, and the cap (the admin call). */
  | { op: 'count'; now: number }
  /** The owner's cap, or null to go back to PLAYERS_MOST (the admin call). */
  | { op: 'most'; most: number | null; now: number };

/** What `enter` answers: `until`, when the place lets in lapses. */
export type GateAnswer = { in: true; until: number } | { in: false; place: number; retryAfter: number };

/** What `count` answers. */
export interface GateCount {
  online: number;
  waiting: number;
  most: number;
  /** The owner's number, or null where it's PLAYERS_MOST's. */
  set: number | null;
}

export class Gate implements DurableObject {
  private readonly sql: SqlStorage;
  /** Each place's account and when it lapses. */
  private readonly places = new Map<string, number>();
  /** The queue: its numbers in order, and each account's number and last check. */
  private order: number[] = [];
  private readonly waiting = new Map<string, { n: number; seen: number }>();
  private next = 1;
  private set: number | null = null;
  private started = false;
  private dirty = false;
  private snapped = 0;
  private swept = 0;

  constructor(
    ctx: DurableObjectState,
    private readonly env: Env,
  ) {
    this.sql = ctx.storage.sql;
  }

  async fetch(request: Request): Promise<Response> {
    const call = (await request.json()) as GateCall;
    this.start(call.now);
    this.sweepQueue(call.now);
    let answer: unknown;
    switch (call.op) {
      case 'enter':
        answer = this.enter(call.account, call.now, call.keep === true, call.renew !== false);
        break;
      case 'count':
        this.sweepPlaces(call.now);
        answer = this.count();
        break;
      case 'most':
        this.set = call.most;
        if (call.most === null) this.sql.exec("DELETE FROM gate_settings WHERE key = 'most'");
        else this.sql.exec("INSERT INTO gate_settings (key, value) VALUES ('most', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", String(call.most));
        this.sweepPlaces(call.now);
        answer = this.count();
        break;
      default:
        return json(400, { error: 'bad_call', message: 'Not a gate call.' });
    }
    this.snapshot(call.now);
    return json(200, answer);
  }

  /** The cap now: the owner's number, else PLAYERS_MOST's, else 5,000. */
  most(): number {
    if (this.set !== null) return this.set;
    const configured = Number(this.env.PLAYERS_MOST);
    return this.env.PLAYERS_MOST !== undefined && this.env.PLAYERS_MOST !== '' && Number.isInteger(configured) && configured >= 0 ? configured : PLAYERS_MOST;
  }

  private count(): GateCount {
    return { online: this.places.size, waiting: this.order.length, most: this.most(), set: this.set };
  }

  private enter(account: string, now: number, keep: boolean, renew: boolean): GateAnswer {
    const until = this.places.get(account);
    if (until !== undefined && until > now) return renew ? this.admit(account, now) : { in: true, until };
    if (keep) return this.admit(account, now);
    // Only here is the count needed: the places past their time go first.
    this.sweepPlaces(now);
    const free = this.most() - this.places.size;
    let place = this.placeOf(account);
    if (!place) {
      // Nobody waiting and a place free: in. Else the queue's end, where the places free ahead are kept for those
      // waiting before it.
      if (!this.order.length && free > 0) return this.admit(account, now);
      place = this.join(account, now);
    } else this.waiting.get(account)!.seen = now;
    if (place <= free) return this.admit(account, now);
    return { in: false, place, retryAfter: checkAfter(place) };
  }

  /** A place for `account` until PLACE_MS from now; out of the queue if it waited. */
  private admit(account: string, now: number): GateAnswer {
    // A renewal too: the snapshot must hold when each place lapses now.
    this.dirty = true;
    this.places.set(account, now + PLACE_MS);
    if (this.waiting.has(account)) this.leave(account);
    return { in: true, until: now + PLACE_MS };
  }

  /** Where `account` stands in the queue, from 1; 0 if it isn't waiting. */
  private placeOf(account: string): number {
    const held = this.waiting.get(account);
    if (!held) return 0;
    let low = 0;
    let high = this.order.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (this.order[mid] < held.n) low = mid + 1;
      else high = mid;
    }
    return low + 1;
  }

  private join(account: string, now: number): number {
    const n = this.next++;
    this.sql.exec('INSERT INTO gate_queue (n, account) VALUES (?, ?)', n, account);
    this.order.push(n);
    this.waiting.set(account, { n, seen: now });
    return this.order.length;
  }

  private leave(account: string) {
    const place = this.placeOf(account);
    const held = this.waiting.get(account)!;
    this.order.splice(place - 1, 1);
    this.waiting.delete(account);
    this.sql.exec('DELETE FROM gate_queue WHERE n = ?', held.n);
  }

  /** The places past their time. */
  private sweepPlaces(now: number) {
    for (const [account, until] of this.places) {
      if (until <= now) {
        this.places.delete(account);
        this.dirty = true;
      }
    }
  }

  /** The waiting pages gone quiet, at most every few seconds. */
  private sweepQueue(now: number) {
    if (now - this.swept < SWEEP_MS) return;
    this.swept = now;
    const lost = [...this.waiting].filter(([, held]) => held.seen <= now - WAIT_LOST_MS);
    if (!lost.length) return;
    const gone = new Set(lost.map(([, held]) => held.n));
    this.order = this.order.filter((n) => !gone.has(n));
    for (const [account] of lost) this.waiting.delete(account);
    // A few statements, not one a page: a long queue's lost pages are many.
    const numbers = [...gone];
    for (let i = 0; i < numbers.length; i += 500) {
      const part = numbers.slice(i, i + 500);
      this.sql.exec(`DELETE FROM gate_queue WHERE n IN (${part.map(() => '?').join(',')})`, ...part);
    }
  }

  /** The places to storage, at most once a minute, when they changed: what a restart reads back. */
  private snapshot(now: number) {
    if (!this.dirty || now - this.snapped < SNAPSHOT_MS) return;
    this.dirty = false;
    this.snapped = now;
    const entries = [...this.places];
    let chunk = 0;
    for (let i = 0; i < entries.length; i += CHUNK, chunk++) {
      this.sql.exec('INSERT INTO gate_places (chunk, data) VALUES (?, ?) ON CONFLICT (chunk) DO UPDATE SET data = excluded.data', chunk, JSON.stringify(entries.slice(i, i + CHUNK)));
    }
    this.sql.exec('DELETE FROM gate_places WHERE chunk >= ?', chunk);
  }

  /** The tables, and what a restart reads back: the places' snapshot, the queue (each page's check from now), the cap. */
  private start(now: number) {
    if (this.started) return;
    this.started = true;
    this.sql.exec('CREATE TABLE IF NOT EXISTS gate_places (chunk INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS gate_queue (n INTEGER PRIMARY KEY, account TEXT NOT NULL UNIQUE)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS gate_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    for (const row of this.sql.exec<{ data: string }>('SELECT data FROM gate_places ORDER BY chunk').toArray()) {
      for (const [account, until] of JSON.parse(row.data) as [string, number][]) if (until > now) this.places.set(account, until);
    }
    for (const row of this.sql.exec<{ n: number; account: string }>('SELECT n, account FROM gate_queue ORDER BY n').toArray()) {
      this.order.push(row.n);
      this.waiting.set(row.account, { n: row.n, seen: now });
      this.next = row.n + 1;
    }
    const most = this.sql.exec<{ value: string }>("SELECT value FROM gate_settings WHERE key = 'most'").toArray()[0];
    this.set = most ? Number(most.value) : null;
  }
}

/** Asks the gate: its answer's body. */
export async function askGate<T = GateAnswer>(gate: DurableObjectNamespace, call: GateCall): Promise<T> {
  const stub = gate.get(gate.idFromName('gate'));
  const answer = await stub.fetch('https://gate.internal/', { method: 'POST', body: JSON.stringify(call) });
  if (!answer.ok) throw new Error(`the gate answered ${answer.status}`);
  return (await answer.json()) as T;
}
