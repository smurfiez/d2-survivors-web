// HOR-4948: the world's own sounds as D2 1.14d plays them: a monster's idle sound as it starts walking, by D2's gates,
// and the loops things hold (a brazier's fire, a swarm's hum), one voice a loop at the nearest.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { NEUTRAL_ODDS, NEUTRAL_REACH, neutralDue, type NeutralTry } from '../src/game/worldSounds.ts';

describe('neutralDue', () => {
  const ok: NeutralTry = { now: 100, last: 90, rest: 2, own: 50, neuTime: 6, distance: 300, roll: 0 };

  test('plays once every gate is open', () => {
    expect(neutralDue(ok)).toBe(true);
  });

  test('waits out the rest after any monster’s idle sound', () => {
    expect(neutralDue({ ...ok, last: 99, rest: 2 })).toBe(false);
  });

  test("waits out the monster's own NeuTime since its last", () => {
    expect(neutralDue({ ...ok, own: 95, neuTime: 6 })).toBe(false);
    expect(neutralDue({ ...ok, own: 94, neuTime: 6 })).toBe(true);
  });

  test('only within reach of the hero', () => {
    expect(neutralDue({ ...ok, distance: NEUTRAL_REACH })).toBe(true);
    expect(neutralDue({ ...ok, distance: NEUTRAL_REACH + 1 })).toBe(false);
  });

  test('one roll in sixteen', () => {
    expect(neutralDue({ ...ok, roll: 0.99 / NEUTRAL_ODDS })).toBe(true);
    expect(neutralDue({ ...ok, roll: 1 / NEUTRAL_ODDS })).toBe(false);
  });
});

// The loops, over a fake Web Audio.
class Param {
  value: number;
  constructor(value = 1) {
    this.value = value;
  }
  setValueAtTime() {}
  setTargetAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime() {}
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new Param();
  pan = new Param(0);
  constructor(_context?: unknown, options?: { gain?: number; pan?: number }) {
    if (options?.gain !== undefined) this.gain.value = options.gain;
    if (options?.pan !== undefined) this.pan.value = options.pan;
  }
  connect<T>(next: T) {
    return next;
  }
  disconnect() {}
}
const sources: Source[] = [];
class Source extends FakeNode {
  buffer: { duration: number } | null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new Param();
  onended: (() => void) | null = null;
  stopped = false;
  constructor(_context?: unknown, options?: { buffer?: { duration: number }; loop?: boolean }) {
    super();
    this.buffer = options?.buffer ?? null;
    this.loop = !!options?.loop;
    sources.push(this);
  }
  start() {}
  stop() {
    this.stopped = true;
  }
}
const panners: FakeNode[] = [];
class Panner extends FakeNode {
  constructor(context?: unknown, options?: { pan?: number }) {
    super(context, options);
    panners.push(this);
  }
}
class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = new FakeNode();
  resume() {
    return Promise.resolve();
  }
  createBufferSource() {
    return new Source();
  }
  createGain() {
    return new FakeNode();
  }
  decodeAudioData() {
    return Promise.resolve({ duration: 2 });
  }
}
const listeners = new Map<string, (() => void)[]>();

beforeEach(() => {
  vi.resetModules();
  listeners.clear();
  sources.length = 0;
  panners.length = 0;
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => listeners.set(type, [...(listeners.get(type) ?? []), fn]));
  vi.stubGlobal('removeEventListener', () => {});
  vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('GainNode', FakeNode);
  vi.stubGlobal('StereoPannerNode', Panner);
  vi.stubGlobal('AudioBufferSourceNode', Source);
  vi.stubGlobal('DynamicsCompressorNode', FakeNode);
});

async function unlocked() {
  const audio = await import('../src/game/audio.ts');
  const loop = (file: string, falloff = 0) => ({ volume: 1, falloff, priority: 100, loops: true, variants: [{ file, loop: [0, 2] as [number, number] }] });
  audio.initAudio({ sounds: { 'loop.brazier': loop('brazier.wav'), 'loop.torch': loop('torch.wav'), 'mon.swarm.init': loop('swarm.wav', 1) }, music: {}, drops: {} });
  audio.loadSounds(() => true);
  listeners.get('keydown')?.forEach((fn) => fn());
  for (let i = 0; i < 10; i++) await Promise.resolve(); // the decodes
  audio.listen({ x: 0, y: 0 });
  return audio;
}

test('one voice a loop, at the nearest that holds it', async () => {
  const { holdLoops } = await unlocked();
  const braziers = [
    { x: 300, y: 0 },
    { x: -100, y: 0 },
    { x: 0, y: 1000 },
  ];
  holdLoops(new Map([['loop.brazier', braziers]]));
  expect(sources).toHaveLength(1);
  expect(sources[0].loop).toBe(true);
  expect(panners[0].pan.value).toBeCloseTo(-0.25); // the one at -100
  // The hero walks over to the first: the same voice follows the new nearest.
  const { listen } = await import('../src/game/audio.ts');
  listen({ x: 280, y: 0 });
  holdLoops(new Map([['loop.brazier', braziers]]));
  expect(sources).toHaveLength(1);
  expect(panners[0].pan.value).toBeCloseTo(0.05);
});

test('a loop none holds within reach stops, and starts again when one is near', async () => {
  const { holdLoops } = await unlocked();
  holdLoops(new Map([['mon.swarm.init', [{ x: 100, y: 0 }]]]));
  expect(sources).toHaveLength(1);
  holdLoops(new Map([['mon.swarm.init', [{ x: 800, y: 0 }]]]));
  expect(sources[0].stopped).toBe(true);
  holdLoops(new Map());
  holdLoops(new Map([['mon.swarm.init', [{ x: 50, y: 0 }]]]));
  expect(sources).toHaveLength(2);
});

test('each loop is its own voice', async () => {
  const { holdLoops } = await unlocked();
  holdLoops(
    new Map([
      ['loop.brazier', [{ x: 100, y: 0 }]],
      ['loop.torch', [{ x: 0, y: 100 }]],
    ]),
  );
  expect(sources).toHaveLength(2);
});

test('every object loop plays one of the loop sounds the extraction writes', async () => {
  const { LOOP_SOUNDS, OBJECT_LOOPS, SCENERY_SOUNDS } = await import('../tools/scenery-sounds.ts');
  for (const key of Object.values(OBJECT_LOOPS)) expect(LOOP_SOUNDS[key]).toBeDefined();
  for (const key of Object.keys(LOOP_SOUNDS)) expect(SCENERY_SOUNDS[key]).toBe(LOOP_SOUNDS[key]);
  // Each act's braziers and torches (tools/extract-scenery.ts ACTS) have theirs.
  for (const token of ['BR', 'TO', 'bo', 'bq', 'bm', 'bi', 'JT', 'V2', 'VG', 'he', '9f', '98', '6d', '6e', 'px', '2p']) expect(OBJECT_LOOPS[token]).toBeDefined();
});
