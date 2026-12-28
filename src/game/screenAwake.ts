/**
 * The screen kept on while a run plays (HOR-7521): a phone turned its screen off while the hero fought on untouched.
 * The browser's Screen Wake Lock is held while the game wants it (`keepScreenAwake`, from Game.ts's frame) and the page
 * shows. The browser lets the lock go on its own whenever the page is hidden, so it's asked for again when the page shows.
 * Where the API is missing or the browser refuses, the screen sleeps as before, and nothing is said.
 */

interface Sentinel {
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
}

interface WakeLock {
  request(type: 'screen'): Promise<Sentinel>;
}

/** Whether the game wants the screen on now: a run in play. */
let wanted = false;
/** The lock held, or null. */
let held: Sentinel | null = null;
/** A request on its way, so a second isn't sent before it answers. */
let asking = false;
let listening = false;

const wakeLock = () => (globalThis.navigator as { wakeLock?: WakeLock } | undefined)?.wakeLock;
const pageShows = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

/**
 * Whether the screen should stay on. Called every frame: only a change does anything, so a refused request isn't sent
 * again each frame; it's tried again when the page next shows or the run next starts playing.
 */
export function keepScreenAwake(on: boolean) {
  if (on === wanted) return;
  wanted = on;
  // A page with no Screen Wake Lock, or no document to listen to (a replay's page in Node), does nothing at all.
  if (!wakeLock()) return;
  if (!listening && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    listening = true;
    document.addEventListener('visibilitychange', sync);
  }
  sync();
}

/** Asks for the lock or lets it go, to match what's wanted and whether the page shows. */
function sync() {
  const lock = wakeLock();
  if (!lock) return;
  if (wanted && pageShows() && !held && !asking) {
    asking = true;
    let request: Promise<Sentinel>;
    try {
      request = lock.request('screen');
    } catch {
      asking = false;
      return;
    }
    request.then(
      (sentinel) => {
        asking = false;
        // The run stopped playing while the browser answered.
        if (!wanted) return void sentinel.release().catch(() => {});
        held = sentinel;
        sentinel.addEventListener('release', () => {
          if (held === sentinel) held = null;
        });
      },
      () => {
        // Refused (a battery saver, a page not shown, a permissions policy): the screen sleeps as before.
        asking = false;
      },
    );
  } else if (!wanted && held) {
    const sentinel = held;
    held = null;
    void sentinel.release().catch(() => {});
  }
}

/** Whether the lock is held now, for the tests. */
export const screenAwake = () => held !== null;
