// The desktop app checking other players' runs in the background (HOR-8447, desktop/replays.ts): GAME OPTIONS' line,
// on by default, and what the page tells the app as it changes: whether the line is on, whether no run is being played
// (the menus or the camp, never a run or the pause menu over one: webBuild.ts atRest; or the window hidden, minimized),
// the online server and build its calls go to, and every few seconds of play its frames' 95th percentile (frameStats.ts),
// by which the app holds its replays while the player's frames slow. The app does the rest (the lease, the replay, the
// cores, power and battery); the page never replays anything.
// On the website, or an app whose preload has no such call, there's no bridge and no line.
import { onlineApi, onlineBuild } from '../online/config.ts';
import { onlineClosed } from '../online/closing.ts';
import { atRest } from './webBuild.ts';

/** What the page tells the app (desktop/api.ts ReplayState). */
export interface ReplayState {
  on: boolean;
  free: boolean;
  server: string | null;
  build: string;
  /** The 95th percentile of the frames' gaps over the last few seconds of play, ms; null when none came since. */
  frameP95: number | null;
}

/** What the page's frames say (frameStats.ts FrameStats): every frame taken, and the last ones' summary. */
export interface Frames {
  readonly total: number;
  summary(last?: number): { frames: number; frameP95: number } | null;
}

/** How often the frames are reported while they come, and over how many (about the last 5 s at 60 fps). */
export const FRAMES_EVERY_MS = 5_000;
export const FRAMES_OVER = 300;

/** desktop/api.ts's AppApi, as far as the replays go. */
export interface ReplayBridge {
  replays(state: ReplayState): void;
}

/** The line's setting, kept by the page: absent or anything but '0', on. */
export const HELP_REPLAYS_KEY = 'd2s-help-replays';

/** The line as it reads, and what the page tells the app. */
export interface HelpReplays {
  /** Whether the line is offered: the desktop app only. */
  readonly available: boolean;
  readonly on: boolean;
  setOn(on: boolean): void;
  /** Reports the frames since the last report now (the watch does it every FRAMES_EVERY_MS). */
  sample(): void;
  /** Tells the app now, whenever the page comes to rest or leaves it (the body's classes), and the frames as they come. Once. */
  watch(frames?: Frames | null): void;
}

/** The line over `bridge` and `storage`; with no bridge, a line never offered and nothing told. */
export function helpReplays(
  bridge: ReplayBridge | null,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  body: () => { contains(name: string): boolean } | null = () => (typeof document === 'undefined' ? null : document.body.classList),
  hidden: () => boolean = () => typeof document !== 'undefined' && document.hidden,
): HelpReplays {
  const usable = !!bridge && typeof bridge.replays === 'function';
  const read = () => {
    try {
      return storage?.getItem(HELP_REPLAYS_KEY) !== '0';
    } catch {
      return true;
    }
  };
  let on = read();
  let last = '';
  let frames: Frames | null = null;
  let seen = 0;
  let frameP95: number | null = null;
  const tell = () => {
    if (!usable) return;
    const classes = body();
    const state: ReplayState = { on, free: (!!classes && atRest(classes)) || hidden(), server: onlineClosed() ? null : onlineApi(), build: onlineBuild(), frameP95 };
    const text = JSON.stringify(state);
    if (text === last) return;
    last = text;
    bridge.replays(state);
  };
  let watching = false;
  /** The frames since the last report: their 95th percentile, or null where none came (the page isn't playing). */
  const sample = () => {
    const fresh = frames ? frames.total - seen : 0;
    seen = frames?.total ?? 0;
    const summary = fresh >= 30 ? frames!.summary(Math.min(fresh, FRAMES_OVER)) : null;
    frameP95 = summary ? Math.round(summary.frameP95 * 10) / 10 : null;
    tell();
  };
  return {
    // No runs to check once online play has closed (HOR-9749): the line goes, and the app hears of no server.
    get available() {
      return usable && !onlineClosed();
    },
    get on() {
      return on;
    },
    setOn(next: boolean) {
      on = next;
      try {
        storage?.setItem(HELP_REPLAYS_KEY, next ? '1' : '0');
      } catch {
        // Kept for this launch alone.
      }
      tell();
    },
    watch(given: Frames | null = null) {
      frames = given ?? frames;
      if (!usable || watching || typeof document === 'undefined') return;
      watching = true;
      tell();
      new MutationObserver(tell).observe(document.body, { attributes: true, attributeFilter: ['class'] });
      document.addEventListener('visibilitychange', tell);
      setInterval(() => sample(), FRAMES_EVERY_MS);
    },
    sample() {
      sample();
    },
  };
}

const bridgeHere = () => ((globalThis as { d2app?: Partial<ReplayBridge> }).d2app?.replays ? ((globalThis as { d2app?: ReplayBridge }).d2app ?? null) : null);
const storageHere = () => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The page's own line. */
export const helpReplaysOption = helpReplays(bridgeHere(), storageHere());
