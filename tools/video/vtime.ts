/**
 * The page's clock for a frame-by-frame capture (HOR-187), installed before the game's own scripts. performance.now,
 * Date.now, timers and requestAnimationFrame all run on one virtual clock: at first it follows real time (so the game
 * loads and settles as usual), and once the capture takes over (`__vt.manual(true)`) it only moves when told to,
 * `__vt.frame(ms)` at a time: due timers fire in order, then the frame's animation callbacks (Pixi's ticker, the front
 * end's canvas) run, and the page's CSS animations and transitions are stepped by as much. Every frame the screenshot
 * takes is then exactly `ms` after the last, however long it took to draw.
 *
 * It also seeds Math.random (so a beat plays out the same way each time it's captured), keeps Web Audio from ever
 * starting (the soundtrack is rebuilt offline), and keeps the log the game's sound tap (audio.ts, dev only) writes:
 * every sound, line, track and ambience with the virtual time it was asked for, in seconds.
 */
export function virtualTime(seed: number) {
  const w = window as any;
  const realNow = performance.now.bind(performance);
  const realDateNow = Date.now.bind(Date);
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeRaf = window.requestAnimationFrame.bind(window);

  let now = realNow();
  const dateBase = realDateNow() - now;
  /** Real time minus virtual time while the clock follows real time. */
  let offset = 0;
  let manual = false;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: any; args: any[]; every?: number }>();
  let frames = new Map<number, FrameRequestCallback>();
  let lastFrameAt = -Infinity;

  // A seeded Math.random (mulberry32).
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  performance.now = () => now;
  Date.now = () => Math.floor(dateBase + now);
  const schedule = (fn: any, ms: number | undefined, args: any[], every: boolean) => {
    const id = nextId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { at: now + delay, fn, args, every: every ? Math.max(1, delay) : undefined });
    return id;
  };
  w.setTimeout = (fn: any, ms?: number, ...args: any[]) => schedule(fn, ms, args, false);
  w.setInterval = (fn: any, ms?: number, ...args: any[]) => schedule(fn, ms, args, true);
  w.clearTimeout = w.clearInterval = (id: number) => void timers.delete(id);
  w.requestAnimationFrame = (cb: FrameRequestCallback) => {
    const id = nextId++;
    frames.set(id, cb);
    return id;
  };
  w.cancelAnimationFrame = (id: number) => void frames.delete(id);

  // No Web Audio: nothing to hear in a muted capture, and nothing to decode.
  w.AudioContext = w.webkitAudioContext = function () {
    throw new Error('no audio while capturing');
  };

  /** Runs the timers due by `until`, earliest first, with the clock at each one's time. */
  function runTimers(until: number) {
    for (let guard = 0; guard < 100000; guard++) {
      let id = -1;
      let at = Infinity;
      for (const [key, t] of timers) if (t.at <= until && t.at < at) [id, at] = [key, t.at];
      if (id < 0) break;
      const timer = timers.get(id)!;
      now = Math.max(now, timer.at);
      if (timer.every !== undefined) timer.at += timer.every;
      else timers.delete(id);
      try {
        if (typeof timer.fn === 'function') timer.fn(...timer.args);
      } catch (e) {
        console.error(e);
      }
    }
    now = Math.max(now, until);
  }

  function runFrames() {
    const due = frames;
    frames = new Map();
    lastFrameAt = now;
    for (const cb of due.values()) {
      try {
        cb(now);
      } catch (e) {
        console.error(e);
      }
    }
  }

  /** The CSS animations and transitions the capture holds: paused, and stepped with the clock. */
  const held = new Set<Animation>();
  function stepAnimations(ms: number) {
    for (const a of document.getAnimations()) {
      if (a.playState === 'finished' || a.playState === 'idle') continue;
      if (!held.has(a)) {
        held.add(a);
        a.pause();
        // Just started: it begins on this frame.
        continue;
      }
      if (a.playState !== 'paused') a.pause();
      const end = a.effect?.getComputedTiming().endTime;
      const t = Number(a.currentTime ?? 0) + ms * a.playbackRate;
      if (typeof end === 'number' && Number.isFinite(end) && t >= end) {
        held.delete(a);
        a.finish();
      } else a.currentTime = t;
    }
  }

  // Following real time: a pump moves the clock on, firing timers, and frames at most 60 times a second.
  const pump = () => {
    if (!manual) {
      runTimers(realNow() - offset);
      if (now - lastFrameAt >= 1000 / 60 - 1) runFrames();
    }
    nativeSetTimeout(pump, 4);
  };
  pump();
  void nativeRaf;

  w.__soundLog = [] as any[];
  w.__soundTap = (event: any) => w.__soundLog.push({ t: now / 1000, ...event });

  w.__vt = {
    /** Takes the clock over (true) or hands it back to real time (false). */
    manual(on: boolean) {
      manual = on;
      if (!on) {
        offset = realNow() - now;
        for (const a of held) if (a.playState === 'paused') a.play();
        held.clear();
      }
    },
    /** One frame `ms` long: timers, then animation frames, then CSS animations. */
    frame(ms: number) {
      runTimers(now + ms);
      runFrames();
      stepAnimations(ms);
    },
    now: () => now,
    reseed(n: number) {
      state = n >>> 0;
    },
  };
}
