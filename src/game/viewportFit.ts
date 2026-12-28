// The canvas filling the screen (HOR-2099). Pixi's `resizeTo: window` read the window's size once per resize event,
// and an iPhone's Chrome (CriOS 155, held upright, 75 minutes into a run) once sent its last resize while the window
// read 275 of its 393 px wide: the game drew in the left 70% of the screen, the rest black, and no later event put it
// back, though innerWidth read 393 again by the time of the report. iOS reports a size late around a rotation, the
// toolbars and the keyboard, and doesn't always say when it's done.
//
// So the canvas's size is this module's, never Pixi's: read on every event that can change it (resize, a rotation,
// the visual viewport's resize, fullscreen, the page shown again, the stage's box changing) and on every frame for a
// moment after each, as iOS settles; and on a slow poll besides, quicker while the size looks wrong (a phone's width
// under its screen's, or the browser's three reads of it disagreeing). A size that was wrong is put right within a
// frame or two of the browser reading right, and what else lays itself out on resize hears of it.
import { UPDATE_PRIORITY, type Application } from 'pixi.js';
import { PHONE } from './config.ts';
import { diagnostics } from './diagnostics.ts';

export interface Size {
  width: number;
  height: number;
}

/** What the browser says the viewport is, three ways: they agree but for a moment in a resize, or a pinch's zoom. */
export interface ViewportReads {
  /** innerWidth × innerHeight: what Pixi's resizeTo read, and what the HUD lays itself out by. */
  inner: Size;
  /** documentElement.clientWidth × clientHeight: the layout viewport, the box `#stage`'s `position: fixed` fills. */
  client: Size;
  /** visualViewport's size and pinch-zoom scale, where there is one. */
  visual: (Size & { scale: number }) | null;
}

/** CSS px two reads may differ by and still agree (scrollbars, rounding, a fractional visual viewport). */
const SLACK = 2;
/** ms after an event that the size is read every frame, while the browser settles on it. */
export const SETTLE_MS = 1500;
/** ms between reads otherwise. */
export const POLL_MS = 500;
/** ms between reads while the size looks wrong (`suspect`). */
export const SUSPECT_MS = 100;

const near = (a: number, b: number) => Math.abs(a - b) <= SLACK;

/** One side: innerWidth's (or innerHeight's), unless it alone disagrees with the other two, which agree. */
function side(inner: number, client: number, visual: number | null) {
  if (!(inner > 0)) return client > 0 ? client : (visual ?? 0);
  if (visual !== null && near(client, visual) && !near(inner, client) && !near(inner, visual)) return client;
  return inner;
}

/** The size the canvas fills, in whole CSS px. */
export function viewportSize(reads: ViewportReads): Size {
  // A pinch's zoom shrinks the visual viewport: it says nothing then of the page's size.
  const visual = reads.visual && Math.abs(reads.visual.scale - 1) < 0.01 ? reads.visual : null;
  return {
    width: Math.round(side(reads.inner.width, reads.client.width, visual?.width ?? null)),
    height: Math.round(side(reads.inner.height, reads.client.height, visual?.height ?? null)),
  };
}

/**
 * Whether the size wants another look soon: the three reads disagree, or a phone's width is under its screen's (held
 * upright, the screen's short side; sideways, its long one). Either can be true for good (a pinch's zoom, Android's
 * split screen), so it only makes the reads come quicker, never changes the size.
 */
export function suspect(reads: ViewportReads, screen: Size, phone: boolean) {
  const { inner, client } = reads;
  if (!near(inner.width, client.width) || !near(inner.height, client.height)) return true;
  if (!phone || !(screen.width > 0 && screen.height > 0)) return false;
  const upright = inner.height >= inner.width;
  const expected = upright ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
  return inner.width < expected - SLACK;
}

export interface FitHooks {
  read(): ViewportReads;
  /** The screen's size (screen.width × screen.height). */
  screen(): Size;
  phone: boolean;
  /** The canvas's size now, in CSS px. */
  current(): Size;
  /** Resizes the canvas: `why` is what found the size changed; `late` when no event of the browser's said so. */
  resize(size: Size, why: string, late: boolean): void;
  /** Tells what lays itself out on resize (the HUD's scale, by innerWidth) to do so again: no event of the browser's did. */
  tell(why: string): void;
}

/** Keeps the canvas at viewportSize: pure but for its hooks, with time the caller's own (ms), so tests drive it. */
export class ViewportFit {
  private hooks: FitHooks;
  /** Until when (ms) every frame reads the size: SETTLE_MS after the latest event. */
  private settleUntil = -Infinity;
  private lastRead = -Infinity;
  private wary = false;
  /**
   * innerWidth × innerHeight as the page last heard of it, in a resize event (the browser's or ours). The HUD lays
   * itself out by innerWidth, so when iOS reads it late but the canvas was already right from the other two reads, a
   * resize must still be sent once it settles, or the windows keep the stale scale (HOR-6069).
   */
  private heard: Size | null = null;
  /** Sizes put right that no event of the browser's had said, for the diagnostics. */
  corrections = 0;
  lastCorrection = '';

  constructor(hooks: FitHooks) {
    this.hooks = hooks;
  }

  /** Something that can change the size happened: read it now, and on every frame for SETTLE_MS. */
  event(why: string, now: number) {
    this.settleUntil = now + SETTLE_MS;
    this.check(why, now, false);
  }

  /** Each frame: reads the size if it's settling, or when the poll is due. */
  frame(now: number) {
    if (now < this.settleUntil) return this.check('settle', now, true);
    if (now - this.lastRead >= (this.wary ? SUSPECT_MS : POLL_MS)) this.check('poll', now, true);
  }

  /**
   * Reads the size and resizes the canvas if it's off by more than a fraction; tells the page when the canvas or
   * innerWidth changed with no resize event of the browser's. True when it resized the canvas.
   */
  check(why: string, now: number, late: boolean) {
    this.lastRead = now;
    const reads = this.hooks.read();
    this.wary = suspect(reads, this.hooks.screen(), this.hooks.phone);
    const resized = this.fitCanvas(reads, why, late);
    const inner = reads.inner;
    const unheard = this.heard !== null && (this.heard.width !== inner.width || this.heard.height !== inner.height);
    // The browser's own resize event reaches every listener; anything else that changed the canvas or innerWidth is told.
    if (why !== 'resize' && (resized || unheard)) this.hooks.tell(why);
    this.heard = { ...inner };
    return resized;
  }

  /** Resizes the canvas to viewportSize if it's off by more than a fraction. True when it did. */
  private fitCanvas(reads: ViewportReads, why: string, late: boolean) {
    const want = viewportSize(reads);
    if (!(want.width > 0 && want.height > 0)) return false;
    const have = this.hooks.current();
    if (Math.abs(have.width - want.width) < 1 && Math.abs(have.height - want.height) < 1) return false;
    if (late) {
      this.corrections++;
      this.lastCorrection = `${Math.round(have.width)}x${Math.round(have.height)} to ${want.width}x${want.height} (${why})`;
    }
    this.hooks.resize(want, why, late);
    return true;
  }
}

/** What the browser says now. */
export function readViewport(): ViewportReads {
  const root = document.documentElement;
  const vv = window.visualViewport;
  return {
    inner: { width: innerWidth, height: innerHeight },
    client: { width: root.clientWidth, height: root.clientHeight },
    visual: vv ? { width: vv.width, height: vv.height, scale: vv.scale } : null,
  };
}

/**
 * Sizes `app`'s canvas to the viewport from now on, in place of Pixi's resizeTo (main.ts initialises the renderer at
 * viewportSize(readViewport()) and none). `stage` is `#stage`, whose box is the viewport's.
 */
export function installViewportFit(app: Application, stage: HTMLElement) {
  /** While this sends its own resize event, its own listener lets it by. */
  let telling = false;
  const fit = new ViewportFit({
    read: readViewport,
    screen: () => ({ width: screen.width, height: screen.height }),
    phone: PHONE,
    current: () => ({ width: app.screen.width, height: app.screen.height }),
    resize: (size, _why, late) => {
      // At the renderer's resolution as it is: RenderScale sees the new size and sets the one for it.
      app.renderer.resize(size.width, size.height);
      if (late) diagnostics.note('note', `viewport: canvas put right, ${fit.lastCorrection}`);
    },
    // What lays itself out on resize (the HUD's scale, the notices, the store's buttons) does so again: no event of
    // the browser's told them.
    tell: () => {
      telling = true;
      try {
        dispatchEvent(new Event('resize'));
      } finally {
        telling = false;
      }
    },
  });
  const on = (why: string) => () => {
    if (!telling) fit.event(why, performance.now());
  };
  addEventListener('resize', on('resize'));
  addEventListener('orientationchange', on('orientation'));
  addEventListener('pageshow', on('pageshow'));
  window.visualViewport?.addEventListener('resize', on('visual viewport'));
  screen.orientation?.addEventListener?.('change', on('orientation'));
  document.addEventListener('fullscreenchange', on('fullscreen'));
  document.addEventListener('webkitfullscreenchange', on('fullscreen'));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) on('shown')();
  });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(on('stage')).observe(stage);
  // Before the game's update and the draw, so a frame lays itself out and draws at the size it reads.
  app.ticker.add(() => fit.frame(performance.now()), null, UPDATE_PRIORITY.HIGH);
  fit.event('start', performance.now());
  diagnostics.fact('viewport', () => {
    const r = readViewport();
    const v = r.visual ? `${Math.round(r.visual.width)}x${Math.round(r.visual.height)}${r.visual.scale !== 1 ? ` @${r.visual.scale.toFixed(2)}` : ''}` : '-';
    const put = fit.corrections ? `, put right ${fit.corrections} time${fit.corrections === 1 ? '' : 's'} (last ${fit.lastCorrection})` : '';
    return `inner ${r.inner.width}x${r.inner.height}, client ${r.client.width}x${r.client.height}, visual ${v}${put}`;
  });
  return fit;
}
