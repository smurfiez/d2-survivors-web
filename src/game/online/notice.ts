// What online play's notice says to the player (HOR-7716; the owner, 11 Nov: one update, one warned and announced
// interruption, "good communication, clear messages"). The server's notice (online/src/shut.ts Notice: shut or open,
// an update coming and when online is back, the owner's line, the server's time) comes in three ways: GET /v1/notice,
// asked about once a minute in the camp and the menus (NOTICE_EVERY_MS); each batch's answer during a run; and a shut
// answer (503 `closed`). The board turns what it hears into what's said, each once: a warning at 10, 5 and 1 minutes
// before an update, the shut as it comes, and online open again after it. A warning is said wherever it's heard, once:
// under a menu or a screen hiding the HUD's banner, the countdown line below says it (HOR-9147; from 12 Nov until then
// a warning heard there waited for the camp or a run, and the menus heard none). Times are the player's own clock: the
// server's times moved by how far this device's clock is from the server's.
//
// From the update's announcement until online opens again, the board also says what the countdown line at the top of
// every screen reads (`countdown`, drawn by updateCountdown.ts): the time left, then the shut (HOR-9147, the owner,
// 5 Dec: two crafts lost to a hold no one saw coming, and a player who read "update in 1 minute" in the Siege's menu
// for 5 minutes).
import type { OnlineNotice, ShutLine, UpdateNotice } from './api.ts';
import { updateCountdown, updatingCountdown } from './lines.ts';

/** How often the camp and the menus ask for the notice (a run hears it in its batches). */
export const NOTICE_EVERY_MS = 60_000;
/** The minutes before an update that a warning goes out at, largest first. */
export const WARN_MINUTES = [10, 5, 1] as const;

/**
 * An update's last stretch, in which the server starts no new run (online/src/shut.ts UPDATE_NO_START_MS, 503
 * `update_soon`): the countdown line turns red.
 */
export const NO_START_MS = 120_000;

/** What the countdown line reads (NoticeBoard.countdown): its words, and whether in red (no new run starts). */
export interface Countdown {
  text: string;
  red: boolean;
}

/** What the board has to say: a warning (minutes left), the shut (when online is back, this device's clock), online open again. */
export type NoticeEvent = { kind: 'warn'; minutes: number } | { kind: 'shut'; update: boolean; back: number | null } | { kind: 'open'; update: boolean };

/**
 * A notice as the server sends it (GET /v1/notice, a batch's `notice`, or a shut answer's body, `shut`), or null where
 * it doesn't read. A shut answer's body has no `shut` of its own: `shut` says it is one.
 */
export function readNotice(answer: object | null | undefined, local = Date.now(), shut?: boolean): OnlineNotice | null {
  if (!answer || typeof answer !== 'object') return null;
  const body = answer as Record<string, unknown>;
  const isShut = shut ?? body.shut;
  if (typeof isShut !== 'boolean') return null;
  const update = body.update as Partial<UpdateNotice> | null | undefined;
  const line = body.line as Partial<ShutLine> | null | undefined;
  return {
    shut: isShut,
    update: update && typeof update.at === 'number' ? { at: update.at, back: typeof update.back === 'number' ? update.back : null } : null,
    line: line && typeof line.en === 'string' && typeof line.ko === 'string' ? { en: line.en, ko: line.ko } : null,
    now: typeof body.now === 'number' ? body.now : local,
  };
}

/** `ms` (this device's clock) as the hour and minute it reads, rounded up to the next 5 minutes: "about 21:15". */
export function clockText(ms: number): string {
  const step = 5 * 60_000;
  const at = new Date(Math.ceil(ms / step) * step);
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
}

/** The whole minutes from the server's `now` to `at`, at least 1: what a warning or a refused start says. */
export const minutesTo = (at: number, now: number) => Math.max(1, Math.ceil((at - now) / 60_000));

/** What a page has heard of online play's notice, and what of it is still to say. */
export class NoticeBoard {
  /** The last notice heard, or null before any. */
  last: OnlineNotice | null = null;
  /** This device's clock less the server's, as of the last notice. */
  private ahead = 0;
  /** The warnings said, by update and step: `<at>:<minutes>`. */
  private said = new Set<string>();
  /** The shut heard and not yet over: whether it was an update's. */
  private shutHeard: { update: boolean } | null = null;
  /** The update whose shut was heard over (its `at`): a notice that still carries it counts down nothing. */
  private doneAt: number | null = null;

  /**
   * A notice heard at `local` (this device's clock): what to say now. `null`: nothing set (a batch's answer with no
   * notice), online open with no update coming.
   */
  heard(notice: OnlineNotice | null, local = Date.now()): NoticeEvent[] {
    const n = notice ?? { shut: false, update: null, line: null, now: local };
    this.ahead = local - n.now;
    this.last = n;
    const events: NoticeEvent[] = [];
    if (n.shut) {
      if (!this.shutHeard) {
        this.shutHeard = { update: !!n.update };
        this.doneAt = null;
        events.push({ kind: 'shut', update: !!n.update, back: this.backAt() });
      } else if (n.update) this.shutHeard.update = true;
      return events;
    }
    if (this.shutHeard) {
      events.push({ kind: 'open', update: this.shutHeard.update });
      this.shutHeard = null;
      this.doneAt = n.update?.at ?? null;
    }
    if (n.update) {
      const left = Math.ceil((n.update.at - n.now) / 60_000);
      // The smallest step the time left is within: 7 minutes is 10's warning, 3 is 5's.
      const step = left > 0 ? WARN_MINUTES.filter((s) => left <= s).at(-1) : undefined;
      if (step !== undefined && !this.said.has(`${n.update.at}:${step}`)) {
        for (const s of WARN_MINUTES) if (s >= step) this.said.add(`${n.update.at}:${s}`);
        events.push({ kind: 'warn', minutes: left });
      }
    }
    return events;
  }

  /**
   * The countdown line at `local` (this device's clock), or null where there's none: no update announced, online open
   * again after it, or shut for something else (the owner's own shut, which D2's popup says). Before the update, the
   * time left to it in minutes and seconds, red in its last NO_START_MS; shut for it (or past its time and not shut
   * yet, when no run starts either), when online is back.
   */
  countdown(local = Date.now()): Countdown | null {
    const n = this.last;
    if (!n?.update || n.update.at === this.doneAt) return null;
    const left = n.update.at - (local - this.ahead);
    if (n.shut || left <= 0) {
      const back = this.backAt();
      return { text: updatingCountdown(back === null ? null : clockText(back)), red: true };
    }
    return { text: updateCountdown(Math.ceil(left / 1000)), red: left <= NO_START_MS };
  }

  /** Online play shut, as last heard. */
  get shut(): boolean {
    return this.last?.shut === true;
  }

  /** Shut for an update, as last heard. */
  get updating(): boolean {
    return this.shut && !!this.last?.update;
  }

  /** When online play is expected back, in this device's clock; null where the update didn't say (or there's none). */
  backAt(): number | null {
    const back = this.last?.update?.back;
    return typeof back === 'number' ? back + this.ahead : null;
  }
}
