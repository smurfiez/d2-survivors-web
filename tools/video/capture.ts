/**
 * Captures a scripted beat of the game frame by frame (HOR-187). The page runs on vtime.ts's clock: it loads in real
 * time, the beat's setup runs, and then every frame is one 60th of a second of the game (and of its HTML HUD, CSS
 * animations and front end), however long the screenshot takes. The beat's `step` runs in the page before each frame
 * (steering, keys, spawns), with `kit` (pagekit.ts) to hand.
 *
 * Writes `<out>/<name>/000000.jpg…` and `<out>/<name>.json`: the frames' count and rate and the sounds the game asked
 * for (audio.ts's tap), each at its time in seconds from the first frame.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, sleep } from './browser.ts';
import { pageKit } from './pagekit.ts';
import { virtualTime } from './vtime.ts';

export const FPS = 60;

export interface Beat {
  name: string;
  /** Query string for the dev server (`class=sorceress&god&t=30`), or '' for the title. */
  query: string;
  /** Seeds Math.random, so a beat plays out the same each time. */
  seed: number;
  /** In the page: true once the beat can start (polled in real time). */
  ready: (kit: any) => boolean;
  /** In the page, once ready: sets the scene up, in real time (may be async). */
  setup?: (kit: any) => unknown;
  /** Frames stepped (on the virtual clock) before the first one captured. */
  lead?: number;
  /** Frames captured. */
  frames: number;
  /**
   * In the page, before each frame (lead frames count from -lead): f is the frame, t its seconds from the first. Setting
   * `kit.done` ends the capture after this frame, before `frames` (a beat whose end comes when the game gets there).
   */
  step?: (kit: any, f: number, t: number) => void;
}

export interface Captured {
  name: string;
  frames: number;
  fps: number;
  /** Frames the beat noted (kit.mark). */
  marks: Record<string, number>;
  /** Everything the game asked to hear, `t` in seconds from the first frame (negative: before it). */
  sounds: any[];
}

/**
 * Captures `beat` into `out` with a fresh page load in `browser`. `every` keeps one frame in so many (for a quick
 * look); `limit` stops early.
 */
export async function captureBeat(browser: Browser, beat: Beat, base: string, out: string, { every = 1, limit = Infinity, quality = 95, probe = '' } = {}) {
  const { cdp } = browser;
  const dir = join(out, beat.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${virtualTime.toString()})(${beat.seed})` });
  try {
    await cdp.send('Page.navigate', { url: `${base}?${beat.query}` });
    await sleep(1000);
    // The page's helpers, then the beat's own functions.
    for (let i = 0; ; i++) {
      if (await cdp.evaluate(`!!window.game && !!window.__vt`).catch(() => false)) break;
      if (i > 600) throw new Error(`${beat.name}: the game never loaded`);
      await sleep(100);
    }
    await cdp.evaluate(`(${pageKit.toString()})()`);
    await cdp.evaluate(`window.__beat = { ready: (${beat.ready.toString()}), setup: (${(beat.setup ?? (() => {})).toString()}), step: (${(beat.step ?? (() => {})).toString()}) }`);
    for (let i = 0; ; i++) {
      // A run opens on its first card (HOR-420): taken, if the beat's query didn't (pagekit.ts firstCard).
      await cdp.evaluate(`window.__kit.firstCard()`).catch(() => false);
      if (await cdp.evaluate(`!!window.__beat.ready(window.__kit)`).catch(() => false)) break;
      if (i > 1200) throw new Error(`${beat.name}: never ready`);
      await sleep(100);
    }
    await cdp.evaluate(`Promise.resolve(window.__beat.setup(window.__kit)).then(() => true)`);
    // The capture takes the clock from here.
    await cdp.evaluate(`window.__vt.manual(true)`);
    const lead = beat.lead ?? 0;
    const frame = (f: number) => `(() => { const f = ${f}; window.__beat.step(window.__kit, f, f / ${FPS}); window.__vt.frame(1000 / ${FPS}); return window.__vt.now(); })()`;
    const done = () => cdp.evaluate<boolean>(`!!window.__kit.done`);
    for (let f = -lead; f < 0; f++) {
      await cdp.evaluate(frame(f));
      if (f % 300 === 0) await sleep(0);
    }
    let start = 0;
    let count = Math.min(beat.frames, limit);
    const began = Date.now();
    for (let f = 0; f < count; f++) {
      const now = await cdp.evaluate<number>(frame(f));
      if (f === 0) start = now;
      if (await done()) count = f + 1;
      if (f % every !== 0) continue;
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true });
      writeFileSync(join(dir, `${String(f / every).padStart(6, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
      if (f % 120 === 0) console.error(`[${beat.name}] frame ${f}/${count} (${((Date.now() - began) / Math.max(1, f)).toFixed(0)} ms a frame)`);
    }
    if (probe) console.error(`[${beat.name}] probe`, JSON.stringify(await cdp.evaluate(probe)));
    const log: any[] = await cdp.evaluate(`window.__soundLog`);
    const marks: Record<string, number> = await cdp.evaluate(`window.__kit.marks`);
    if (Object.keys(marks).length) console.error(`[${beat.name}] marks ${JSON.stringify(marks)}`);
    // Frame 0 shows the page at `start`: what was asked for then plays from the first frame.
    const sounds = log.map((s) => ({ ...s, t: +(s.t - start / 1000).toFixed(4) }));
    const captured: Captured = { name: beat.name, frames: Math.ceil(count / every), fps: FPS / every, marks, sounds };
    writeFileSync(join(out, `${beat.name}.json`), JSON.stringify(captured));
    return captured;
  } finally {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
}
