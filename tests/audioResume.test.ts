// HOR-3565: a player lost the sound mid-run (entering Tristram, an act's waypoint taken with a controller). A context
// the browser stopped starts again on any gesture (a touch's end too), a controller's press, or the next second while
// the page shows.
import { beforeEach, expect, test, vi } from 'vitest';
import type { AudioManifest } from '../src/game/audio.ts';

const listeners = new Map<string, (e?: unknown) => void>();
let tick: (() => void) | null = null;
const page = { hidden: false, addEventListener() {} };
beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => void listeners.set(type, listener));
  vi.stubGlobal('removeEventListener', (type: string, listener: () => void) => {
    if (listeners.get(type) === listener) listeners.delete(type);
  });
  vi.stubGlobal('setInterval', (callback: () => void) => {
    tick = callback;
    return 1;
  });
  vi.stubGlobal('clearInterval', () => void (tick = null));
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
});

const { initAudio, padPressed } = await import('../src/game/audio.ts');

const MANIFEST: AudioManifest = { sounds: {}, music: {}, drops: {} };

class FakeNode {
  gain = { value: 1, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} };
  connect<T>(next: T) {
    return next;
  }
  disconnect() {}
}
class FakeContext {
  static made: FakeContext | null = null;
  state = 'running';
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode();
  resumes = 0;
  onstatechange: (() => void) | null = null;
  constructor() {
    FakeContext.made = this;
  }
  resume() {
    this.resumes++;
    return Promise.resolve();
  }
  /** The browser stopping it, as a browser does for an interruption. */
  stop(state: string) {
    this.state = state;
    this.onstatechange?.();
  }
}

test('a stopped context starts again on any gesture, a touch ending or a controller press, and each second while the page shows', () => {
  initAudio(MANIFEST);
  vi.stubGlobal('AudioContext', FakeContext);
  for (const node of ['GainNode', 'DynamicsCompressorNode']) vi.stubGlobal(node, FakeNode);
  listeners.get('pointerdown')!();
  const context = FakeContext.made!;
  const resumes = () => {
    const n = context.resumes;
    context.resumes = 0;
    return n;
  };
  resumes();

  context.stop('interrupted');
  // Some browsers count a touch only as it ends: a pointerdown alone never woke it.
  for (const gesture of ['pointerup', 'touchend', 'click', 'keydown', 'pointerdown']) {
    listeners.get(gesture)!();
    expect(resumes(), gesture).toBe(1);
  }
  // No browser counts a controller's press as a gesture, but it's tried all the same.
  padPressed();
  expect(resumes()).toBe(1);

  // The page showing: each second tries it; hidden, it waits.
  tick!();
  expect(resumes()).toBe(1);
  page.hidden = true;
  tick!();
  expect(resumes()).toBe(0);
  page.hidden = false;

  // Running again, the retries stop, and a gesture leaves it be.
  context.stop('running');
  tick!();
  expect(tick).toBeNull();
  listeners.get('pointerup')!();
  expect(resumes()).toBe(0);
});
