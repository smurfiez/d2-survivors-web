// HOR-7521: a screen turned itself off while the hero fought on untouched. The game holds the browser's Screen Wake
// Lock while a run plays and the page shows, lets it go when the run stops playing, and asks again when the page shows.
import { beforeEach, expect, test, vi } from 'vitest';

/** A sentinel as the browser hands it over: released by the page, or by the browser when the page is hidden. */
class FakeSentinel {
  released = false;
  private listeners: (() => void)[] = [];
  addEventListener(_type: 'release', listener: () => void) {
    this.listeners.push(listener);
  }
  release() {
    if (!this.released) {
      this.released = true;
      for (const listener of this.listeners) listener();
    }
    return Promise.resolve();
  }
}

let requests: string[] = [];
let sentinels: FakeSentinel[] = [];
let refuse = false;
let onVisibility: (() => void) | null = null;
const page = {
  visibilityState: 'visible',
  addEventListener: (type: string, listener: () => void) => {
    if (type === 'visibilitychange') onVisibility = listener;
  },
};
const wakeLock = {
  request: (type: string) => {
    requests.push(type);
    if (refuse) return Promise.reject(new DOMException('refused', 'NotAllowedError'));
    const sentinel = new FakeSentinel();
    sentinels.push(sentinel);
    return Promise.resolve(sentinel);
  },
};

/** Lets the requests' promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function fresh(withLock = true) {
  vi.resetModules();
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', withLock ? { wakeLock } : {});
  return import('../src/game/screenAwake.ts');
}

beforeEach(() => {
  requests = [];
  sentinels = [];
  refuse = false;
  onVisibility = null;
  page.visibilityState = 'visible';
});

test('a run playing takes the screen lock, and the run stopping lets it go', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  keepScreenAwake(true);
  await settle();
  expect(requests).toEqual(['screen']);
  expect(screenAwake()).toBe(true);
  keepScreenAwake(false);
  expect(screenAwake()).toBe(false);
  expect(sentinels[0].released).toBe(true);
});

test('asked every frame, the lock is requested once', async () => {
  const { keepScreenAwake } = await fresh();
  for (let i = 0; i < 5; i++) keepScreenAwake(true);
  await settle();
  for (let i = 0; i < 5; i++) keepScreenAwake(true);
  expect(requests).toHaveLength(1);
});

test('the run stopping before the browser answers lets the lock go as it comes', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  keepScreenAwake(true);
  keepScreenAwake(false);
  await settle();
  expect(screenAwake()).toBe(false);
  expect(sentinels[0].released).toBe(true);
});

test('the page hidden drops the lock, and the page showing again takes it again while the run plays', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  keepScreenAwake(true);
  await settle();
  // The browser lets it go on its own as the page hides.
  page.visibilityState = 'hidden';
  void sentinels[0].release();
  onVisibility!();
  await settle();
  expect(screenAwake()).toBe(false);
  expect(requests).toHaveLength(1);
  page.visibilityState = 'visible';
  onVisibility!();
  await settle();
  expect(requests).toHaveLength(2);
  expect(screenAwake()).toBe(true);
});

test('the page showing again takes nothing while no run plays (the camp, the menus, a pause)', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  keepScreenAwake(true);
  await settle();
  keepScreenAwake(false);
  page.visibilityState = 'hidden';
  onVisibility!();
  page.visibilityState = 'visible';
  onVisibility!();
  await settle();
  expect(requests).toHaveLength(1);
  expect(screenAwake()).toBe(false);
});

test('a page hidden as the run starts asks only once it shows', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  page.visibilityState = 'hidden';
  keepScreenAwake(true);
  await settle();
  expect(requests).toHaveLength(0);
  page.visibilityState = 'visible';
  onVisibility!();
  await settle();
  expect(screenAwake()).toBe(true);
});

test('a refused request is not sent again each frame, and nothing throws', async () => {
  const { keepScreenAwake, screenAwake } = await fresh();
  refuse = true;
  keepScreenAwake(true);
  await settle();
  keepScreenAwake(true);
  await settle();
  expect(requests).toHaveLength(1);
  expect(screenAwake()).toBe(false);
});

test('a browser without the Screen Wake Lock does nothing and throws nothing', async () => {
  const { keepScreenAwake, screenAwake } = await fresh(false);
  expect(() => {
    keepScreenAwake(true);
    keepScreenAwake(false);
  }).not.toThrow();
  expect(screenAwake()).toBe(false);
});
