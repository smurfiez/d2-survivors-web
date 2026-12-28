// HOR-6360: a player picked another hero round the bonfire and got "The Amazon's art
// didn't load", then the same on every try till the page was reloaded. The class's art and gear loads are kept for the
// whole page (classes/art.ts classManifest, gear.ts gearManifest), and gear.json, gear/<class>.json and classes.json were
// read with a plain fetch(...).json(): a body that stopped partway hung that load for good, and every later pick of the
// hero waited on it. They're now read as the sheets are (sprites.ts fetchD2Json, through fetchBlob): a body that stops
// is given up on after PAGE_LIMIT and asked again, and a load that fails is dropped, so a later pick asks afresh.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BLOB_BACKOFF, PAGE_LIMIT } from '../src/game/sprites.ts';

/** The camp swap's limit (Game.ts SWAP_LOAD_LIMIT). */
const SWAP_LIMIT = 12_000;
/** gear.json with no class in layers: the hero stands as her composite look. */
const GEAR = { classes: [], palette: '', colorMaps: {}, uniques: {}, affixes: {} };
const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
/** An answer whose body sends its first bytes, then nothing more (a line that dropped mid-file), till it's aborted. */
const stalledBody = (body: unknown, signal?: AbortSignal | null) => {
  const text = JSON.stringify(body);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text.slice(0, 10)));
      signal?.addEventListener('abort', () => controller.error(signal.reason));
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/json' } });
};

/** The modules fresh for each test, their page-long caches empty. */
async function modules() {
  const art = await import('../src/game/classes/art.ts');
  const { amazon } = await import('../src/game/classes/amazon.ts');
  const { diagnostics, loadedWithin } = await import('../src/game/diagnostics.ts');
  /** One pick of the Amazon, as Game.ts swapHero makes it, the clock run to its limit. */
  const pick = async () => {
    const waiting = new Set<string>();
    const look = loadedWithin('swap', art.loadLook(amazon, {}, waiting), SWAP_LIMIT, () => [...waiting].join(', '));
    await vi.advanceTimersByTimeAsync(SWAP_LIMIT);
    return look;
  };
  return { pick, diagnostics };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a gear manifest whose body stalls is given up on and asked again, and a later pick of that hero stands', async () => {
  let gearAsked = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    // The first gear.json starts and stops partway; the next one comes whole.
    if (url.endsWith('gear.json')) return Promise.resolve(gearAsked++ === 0 ? stalledBody(GEAR, init?.signal) : answer(GEAR));
    return Promise.resolve(answer({}));
  });
  const { pick, diagnostics } = await modules();

  expect(await pick()).toBeNull();
  // The note says what the swap still waited on.
  expect(diagnostics.log.entries.at(-1)?.text).toBe('swap: not loaded after 12 s (still loading: class art, gear look)');
  // The stalled body is given up on and asked for again (sprites.ts fetchBlob); before, it held every later pick.
  await vi.advanceTimersByTimeAsync(PAGE_LIMIT + BLOB_BACKOFF);
  expect(gearAsked).toBe(2);
  expect(await pick()).not.toBeNull();
});

test('a gear manifest that stalls on every try fails, and the next pick asks for it afresh', async () => {
  let gearAsked = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('gear.json')) return Promise.resolve(gearAsked++ < 2 ? stalledBody(GEAR, init?.signal) : answer(GEAR));
    return Promise.resolve(answer({}));
  });
  const { pick } = await modules();

  expect(await pick()).toBeNull();
  // Both of fetchBlob's tries stall: the load rejects and is dropped, not kept for the page.
  await vi.advanceTimersByTimeAsync(2 * PAGE_LIMIT + BLOB_BACKOFF);
  expect(gearAsked).toBe(2);
  const gear = await import('../src/game/classes/gear.ts');
  const { amazon } = await import('../src/game/classes/amazon.ts');
  await gear.loadHeroLook(amazon, {});
  expect(gearAsked).toBe(3);
});

test('a manifest the server says is not there is "not extracted", never asked again', async () => {
  let gearAsked = 0;
  vi.stubGlobal('fetch', (url: string) => {
    if (url.endsWith('gear.json')) gearAsked++;
    return Promise.resolve(url.endsWith('gear.json') ? new Response('', { status: 404 }) : answer({}));
  });
  const { pick } = await modules();

  expect(await pick()).not.toBeNull();
  expect(await pick()).not.toBeNull();
  expect(gearAsked).toBe(1);
});

test('the three manifests are read through fetchBlob, never a bare fetch().json()', () => {
  const art = readFileSync('src/game/classes/art.ts', 'utf8');
  const gear = readFileSync('src/game/classes/gear.ts', 'utf8');
  expect(art).toMatch(/fetchD2Json<ClassManifest>\(d2Url\('classes\.json'\)/);
  expect(gear).toMatch(/fetchD2Json<GearManifest>\(d2Url\('gear\.json'\)/);
  expect(gear).toMatch(/fetchD2Json<ClassGear>\(d2Url\(`gear\/\$\{id\}\.json`\)/);
  expect(gear).not.toMatch(/\.json\(\)/);
});
