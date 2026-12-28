// HOR-770: a Firefox player paused the run and every sound effect went silent for good while the music played on. The
// run coming back (RETURN TO GAME, a lost display's hold let go, a hidden page shown again) brings the effects back:
// the context starts again if the browser suspended it, voices whose sounds never said they ended are let go, and the
// effects get a fresh bus (a compressor whose state went bad stays silent for good).
import { beforeEach, expect, test, vi } from 'vitest';

class Param {
  value: number;
  constructor(value = 1) {
    this.value = value;
  }
  setValueAtTime() {}
  setTargetAtTime() {}
  linearRampToValueAtTime() {}
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new Param();
  targets: FakeNode[] = [];
  disconnected = false;
  constructor(_context?: unknown, options?: { gain?: number }) {
    if (options?.gain !== undefined) this.gain.value = options.gain;
  }
  connect<T extends FakeNode>(next: T) {
    this.targets.push(next);
    return next;
  }
  disconnect() {
    this.disconnected = true;
  }
}
const compressors: FakeNode[] = [];
class Compressor extends FakeNode {
  constructor() {
    super();
    compressors.push(this);
  }
}
/** A source that never fires `ended`, as the browser that lost track of its sounds. */
class Source extends FakeNode {
  buffer: { duration: number } | null = null;
  playbackRate = new Param();
  loop = false;
  onended: (() => void) | null = null;
  start() {}
  stop() {}
}

let context: FakeContext;
const sources: Source[] = [];
class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = new FakeNode();
  resumes = 0;
  constructor() {
    context = this;
  }
  resume() {
    this.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  createBufferSource() {
    const source = new Source();
    sources.push(source);
    return source;
  }
  createGain() {
    return new FakeNode();
  }
  decodeAudioData(data: ArrayBuffer) {
    decodes.push(data);
    if (failing > 0) {
      failing--;
      return Promise.reject(new Error('EncodingError'));
    }
    return Promise.resolve({ duration: 1 });
  }
}
/** How many decodes from now fail, as a Firefox's did in a burst (HOR-768). */
let failing = 0;
const decodes: ArrayBuffer[] = [];

const listeners = new Map<string, (() => void)[]>();
const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());
const page = { hidden: false, listeners: new Map<string, () => void>() };

beforeEach(() => {
  vi.resetModules();
  listeners.clear();
  page.listeners.clear();
  sources.length = 0;
  compressors.length = 0;
  failing = 0;
  decodes.length = 0;
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]));
  vi.stubGlobal('removeEventListener', (type: string, fn: () => void) => listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn)));
  vi.stubGlobal('document', {
    get hidden() {
      return page.hidden;
    },
    addEventListener: (type: string, fn: () => void) => page.listeners.set(type, fn),
  });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('GainNode', FakeNode);
  vi.stubGlobal('DynamicsCompressorNode', Compressor);
});

/** The audio unlocked by a first key, with 60 one-file sounds decoded. */
async function unlocked() {
  const audio = await import('../src/game/audio.ts');
  const sounds = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`s${i}`, { volume: 1, variants: [{ file: `s${i}.wav` }] }]));
  audio.initAudio({ sounds, music: {}, drops: {} });
  audio.loadSounds(() => true);
  fire('keydown');
  for (let i = 0; i < 10; i++) await Promise.resolve(); // the decodes
  return audio;
}

test('sounds that never said they ended let their voices go once they are long done', async () => {
  const { play } = await unlocked();
  for (let i = 0; i < 48; i++) play(`s${i}`);
  expect(sources).toHaveLength(48);
  play('s48');
  expect(sources).toHaveLength(48); // every voice is taken
  context.currentTime = 10; // each one-second sound is long over
  play('s49');
  expect(sources).toHaveLength(49);
});

test('waking the sound gives the effects a fresh bus, and lets the old one go once its sounds are done', async () => {
  vi.useFakeTimers();
  try {
    const { play, wakeAudio } = await unlocked();
    expect(compressors).toHaveLength(2); // the effects' compressor and the master's limiter
    play('s0');
    const oldBus = sources[0].targets[0].targets[0];
    wakeAudio();
    expect(compressors).toHaveLength(3);
    context.currentTime = 1;
    play('s1');
    const newBus = sources[1].targets[0].targets[0];
    expect(newBus).not.toBe(oldBus);
    expect(newBus.targets[0]).toBe(compressors[2]);
    expect(oldBus.disconnected).toBe(false); // what's still sounding through it finishes
    vi.advanceTimersByTime(5000);
    expect(oldBus.disconnected).toBe(true);
    expect(newBus.disconnected).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test('a context the browser suspended starts again as the run wakes, the page shows again, or a key is pressed', async () => {
  const { wakeAudio } = await unlocked();
  const before = context.resumes;
  context.state = 'suspended';
  wakeAudio();
  expect(context.resumes).toBe(before + 1);
  expect(context.state).toBe('running');

  context.state = 'suspended';
  page.hidden = false;
  page.listeners.get('visibilitychange')!();
  expect(context.resumes).toBe(before + 2);

  context.state = 'suspended';
  fire('pointerdown');
  expect(context.resumes).toBe(before + 3);
  // Running, a key leaves it be.
  fire('keydown');
  expect(context.resumes).toBe(before + 3);
});

test('decodes that fail in a burst are tried again one at a time, each with its own copy of the bytes (HOR-768)', async () => {
  vi.useFakeTimers();
  try {
    failing = 70; // every first try, and ten of the second ones
    const { play } = await unlocked();
    play('s0');
    expect(sources).toHaveLength(0); // not decoded yet
    await vi.advanceTimersByTimeAsync(60_000);
    expect(new Set(decodes).size).toBe(decodes.length); // never the same bytes twice: decodeAudioData takes them
    for (let i = 0; i < 60; i++) {
      context.currentTime += 1;
      play(`s${i}`);
    }
    expect(sources).toHaveLength(60);
  } finally {
    vi.useRealTimers();
  }
});
