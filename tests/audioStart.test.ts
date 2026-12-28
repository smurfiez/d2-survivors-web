// HOR-4252: players on Windows and Linux heard nothing, across reloads, and their reports said nothing of the sound.
// The context a key or click makes is tried again by the next one when the browser wouldn't make it (it gave up for
// good before), and COPY DIAGNOSTICS says how the sound stands: started or not and why, the sliders and mute.
import { beforeEach, expect, test, vi } from 'vitest';
import type { AudioManifest } from '../src/game/audio.ts';

const listeners = new Map<string, (e?: unknown) => void>();
beforeEach(() => {
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => void listeners.set(type, listener));
  vi.stubGlobal('removeEventListener', (type: string, listener: () => void) => {
    if (listeners.get(type) === listener) listeners.delete(type);
  });
  vi.stubGlobal('setInterval', () => 0);
});

const { audioReport, initAudio, setMuted, setVolumes } = await import('../src/game/audio.ts');

const MANIFEST: AudioManifest = { sounds: { click: { volume: 1, variants: [{ file: 'sounds/click.wav' }] } }, music: {}, drops: {} };

/** Web Audio's nodes, as far as the sound's graph is built from them. */
class FakeNode {
  gain = { value: 1, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} };
  connect<T>(next: T) {
    return next;
  }
  disconnect() {}
}
class FakeContext {
  state = 'running';
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode();
  resume() {
    return Promise.resolve();
  }
  decodeAudioData() {
    return Promise.reject(new Error('not here'));
  }
}

test("a context the browser wouldn't make is tried again on the next key or click, and the diagnostics say why", () => {
  initAudio(MANIFEST);
  expect(audioReport()).toBe('not started (no key or click yet); sound 100%, music 100%, mute off');

  // The first click: the browser refuses the context.
  vi.stubGlobal('AudioContext', class {
    constructor() {
      throw new DOMException('The audio device is unavailable', 'NotSupportedError');
    }
  });
  listeners.get('pointerdown')!();
  expect(audioReport()).toMatch(/^couldn't start \(.*The audio device is unavailable.*\); sound 100%, music 100%, mute off$/);
  // Still listening: it used to stop at the first try, and the page stayed silent until it was loaded again.
  expect(listeners.has('pointerdown')).toBe(true);
  expect(listeners.has('keydown')).toBe(true);

  // The next one makes it.
  vi.stubGlobal('AudioContext', FakeContext);
  for (const node of ['GainNode', 'DynamicsCompressorNode']) vi.stubGlobal(node, FakeNode);
  listeners.get('keydown')!();
  expect(audioReport()).toBe('running at 48000 Hz; sound 100%, music 100%, mute off; music none; 0 of 48 voices, 0 loops; 0 of 1 files decoded');
});

test('the diagnostics give the sliders and mute as they are saved', () => {
  setVolumes({ sfx: 0.35, music: 0 });
  setMuted(true);
  expect(audioReport()).toMatch(/; sound 35%, music 0%, mute on; /);
  setVolumes({ sfx: 1, music: 1 });
  setMuted(false);
});
