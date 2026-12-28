// HOR-4947: the world's sounds are placed as D2 1.14d places them: panned by their offset from the hero, faded between
// sounds.txt's Falloff limits, never started past them, and when every voice is in use the higher Priority, then the
// nearer, keeps it (the hero's own at +80).
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { FULL_PAN, HERO_PRIORITY, outranks, placeSound, rankOf, weakest } from '../src/game/soundSpace.ts';

describe('placeSound', () => {
  test('full volume up close, fading linearly to nothing at its Falloff farthest', () => {
    // Falloff 0 is 60-400: full to 60, half at 230, gone past 400.
    const near = placeSound(50, 0, 0)!;
    const mid = placeSound(230, 0, 0)!;
    expect(near.gain).toBeCloseTo(1 / Math.hypot(1, 50 / 640));
    expect(mid.gain / (1 / Math.hypot(1, 230 / 640))).toBeCloseTo(0.5);
    expect(placeSound(399, 0, 0)!.gain).toBeLessThan(0.01);
    expect(placeSound(401, 0, 0)).toBeNull();
    // Falloff 1 (D2's default) reaches 700, 3 reaches 1500.
    expect(placeSound(600, 0)).not.toBeNull();
    expect(placeSound(800, 0)).toBeNull();
    expect(placeSound(1400, 0, 3)).not.toBeNull();
  });

  test('a vertical offset counts twice, as the isometric floor is drawn at half its height', () => {
    expect(placeSound(0, 200, 1)!.distance).toBe(400);
    expect(placeSound(0, 351, 1)).toBeNull();
    expect(placeSound(0, 349, 1)).not.toBeNull();
  });

  test('Falloff 4 is heard everywhere', () => {
    expect(placeSound(5000, 5000, 4)!.gain).toBeGreaterThan(0);
  });

  test('pans all the way to a side at 400 units, whatever the height', () => {
    expect(placeSound(0, 100)!.pan).toBe(0);
    expect(placeSound(-FULL_PAN / 2, 0)!.pan).toBeCloseTo(-0.5);
    expect(placeSound(FULL_PAN, 0)!.pan).toBe(1);
    expect(placeSound(600, 0)!.pan).toBe(1);
  });
});

describe('ranking voices', () => {
  test('the higher Priority wins, then the nearer; a tie keeps the voice', () => {
    expect(outranks({ priority: 100, distance: 900 }, { priority: 80, distance: 0 })).toBe(true);
    expect(outranks({ priority: 80, distance: 100 }, { priority: 80, distance: 300 })).toBe(true);
    expect(outranks({ priority: 80, distance: 300 }, { priority: 80, distance: 300 })).toBe(false);
    const voices = [
      { priority: 100, distance: 600 },
      { priority: 80, distance: 50 },
      { priority: 80, distance: 500 },
    ];
    expect(weakest(voices)).toBe(voices[2]);
  });

  test("the hero's own rank 80 higher, held to 255 where D2's byte wraps", () => {
    expect(rankOf(100, true)).toBe(180);
    expect(rankOf(100, false)).toBe(100);
    expect(rankOf(255, true)).toBe(255);
    expect(rankOf(undefined, true)).toBe(80);
  });
});

// The sound engine itself, over a fake Web Audio.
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
class Source extends FakeNode {
  buffer: { duration: number } | null = null;
  playbackRate = new Param();
  loop = false;
  onended: (() => void) | null = null;
  stopped = false;
  key = '';
  start() {}
  stop() {
    this.stopped = true;
  }
}
let context: FakeContext;
const sources: Source[] = [];
const panners: FakeNode[] = [];
class FakeContext {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = new FakeNode();
  constructor() {
    context = this;
  }
  resume() {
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
  decodeAudioData() {
    return Promise.resolve({ duration: 1 });
  }
}
class Panner extends FakeNode {
  constructor(context?: unknown, options?: { pan?: number }) {
    super(context, options);
    panners.push(this);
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
  vi.stubGlobal('DynamicsCompressorNode', FakeNode);
});

/** Audio unlocked, with these sounds (one file each) decoded and the hero at the origin. */
async function unlocked(sounds: Record<string, { falloff?: number; priority?: number }>) {
  const audio = await import('../src/game/audio.ts');
  const manifest = Object.fromEntries(Object.entries(sounds).map(([key, s]) => [key, { volume: 1, variants: [{ file: `${key}.wav` }], ...s }]));
  audio.initAudio({ sounds: manifest, music: {}, drops: {} });
  audio.loadSounds(() => true);
  listeners.get('keydown')?.forEach((fn) => fn());
  for (let i = 0; i < 10; i++) await Promise.resolve(); // the decodes
  audio.listen({ x: 0, y: 0 });
  return audio;
}

test('a sound past its reach never starts; one in reach is panned and faded', async () => {
  const { play } = await unlocked({ 'mon.zombie.hit': { falloff: 0, priority: 80 } });
  play('mon.zombie.hit', { at: { x: 500, y: 0 } });
  expect(sources).toHaveLength(0);
  play('mon.zombie.hit', { at: { x: -200, y: 0 } });
  expect(sources).toHaveLength(1);
  expect(panners[0].pan.value).toBeCloseTo(-0.5);
});

test('with every voice taken, a nearer sound takes the farthest one, and a farther one starts nothing', async () => {
  const keys = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`s${i}`, { priority: 80 }]));
  const { play } = await unlocked(keys);
  for (let i = 0; i < 48; i++) play(`s${i}`, { at: { x: 100 + i, y: 0 } });
  expect(sources).toHaveLength(48);
  play('s48', { at: { x: 600, y: 0 } });
  expect(sources).toHaveLength(48);
  play('s49', { at: { x: 10, y: 0 } });
  expect(sources).toHaveLength(49);
  expect(sources[47].stopped).toBe(true); // the farthest, at 147
  expect(sources.slice(0, 47).every((s) => !s.stopped)).toBe(true);
});

test("the hero's own sounds outrank the world's of the same Priority", async () => {
  const keys = Object.fromEntries(Array.from({ length: 49 }, (_, i) => [`s${i}`, { priority: 80 }]));
  const { play } = await unlocked({ ...keys, hero: { priority: 80 } });
  for (let i = 0; i < 48; i++) play(`s${i}`, { at: { x: 0, y: 0 } });
  play('hero');
  expect(sources).toHaveLength(49);
  expect(sources.filter((s) => s.stopped)).toHaveLength(1);
  expect(HERO_PRIORITY).toBe(80);
});

test("a key's copies go to the nearest", async () => {
  const { play } = await unlocked({ 'mon.fallen.death': { priority: 80 } });
  // '*.death' allows 4 at once, 0.05 s apart.
  for (let i = 0; i < 4; i++) {
    context.currentTime = i / 10;
    play('mon.fallen.death', { at: { x: 300 - i * 10, y: 0 } });
  }
  context.currentTime = 0.5;
  play('mon.fallen.death', { at: { x: 400, y: 0 } });
  expect(sources).toHaveLength(4);
  context.currentTime = 0.6;
  play('mon.fallen.death', { at: { x: 20, y: 0 } });
  expect(sources).toHaveLength(5);
  expect(sources[0].stopped).toBe(true); // the first, at 300
});

test('a sound follows what it comes from, and stops once the hero is out of its reach', async () => {
  const { play, listen } = await unlocked({ 'missile.fireball.travel': { falloff: 0 } });
  const missile = { x: 0, y: 0 };
  play('missile.fireball.travel', { at: missile });
  missile.x = 200;
  listen({ x: 0, y: 0 });
  expect(panners[0].pan.value).toBeCloseTo(0.5);
  listen({ x: -300, y: 0 });
  expect(sources[0].stopped).toBe(true);
});
