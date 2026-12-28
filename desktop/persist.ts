// The save's way to disk (HOR-529). The game keeps its save in localStorage, which Chromium holds in memory and writes
// to disk later, rate-limited by how much and how often a page writes: the game's save, a few hundred KB written at
// every item picked up, reached disk a minute or more behind. A clean quit writes what's left, but an app ended
// otherwise (the update's installer closing it as it quits, a crash, Windows shutting down) came back with that older
// save: on Windows a player's saved run came back an act behind, with the boss's gear found after it.
//
// So each write the game makes (meta.ts writeSave) asks for it to go to disk (Electron's flushStorageData): within
// GAP_MS of the last time it went, or at once when `urgent` (an act's start, Save and Exit, a run's end). And it goes as
// the app begins to quit, before the updater's installer starts.

/** The longest an ordinary write waits for disk: what an app ended uncleanly can lose at most. */
export const GAP_MS = 3000;

export interface PersistClock {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

const realClock: PersistClock = {
  now: () => Date.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/** Puts localStorage on disk through `flush` as the game asks: at once when urgent, else at most every GAP_MS. */
export class SavePersister {
  private last = -Infinity;
  private timer: unknown = null;
  private flush: () => void;
  private clock: PersistClock;

  constructor(flush: () => void, clock: PersistClock = realClock) {
    this.flush = flush;
    this.clock = clock;
  }

  /** The game has written its save: on disk now if urgent or the last flush was GAP_MS ago, else once it's been that long. */
  request(urgent: boolean) {
    const wait = this.last + GAP_MS - this.clock.now();
    if (urgent || wait <= 0) this.now();
    else this.timer ??= this.clock.setTimeout(() => this.now(), wait);
  }

  /** On disk now: an urgent write, or the app quitting. */
  now() {
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = null;
    this.last = this.clock.now();
    this.flush();
  }
}
