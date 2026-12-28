// HOR-698: art that never finishes loading must not freeze a run or leave an act boss as his placeholder shape. Players
// on 20261018.1 met both: an act's start that held the run still for good (the hero unable to move, no monster coming)
// and Andariel as a white orb, Diablo as a white star. Each was a load that never settled: a page whose request stalled
// mid-file, or whose decode never came, kept its look 'loading' for the session, and every later take of the same file
// waited on the same stuck promise.
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PackedSheet } from '../src/game/catalog.ts';

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { andariel: { WL: 1e6 } }, missiles: {} }),
}));

const { BLOB_BACKOFF, fetchBlob, loadPackedAnim, PAGE_LIMIT } = await import('../src/game/sprites.ts');
const { MonsterBank, emptyDemand, RETRY_AFTER } = await import('../src/game/monsterBank.ts');

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

class Bitmap {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  close() {}
}

/** How long a stalled page takes to be given up on: a stall, asked again once (HOR-3890), and a stall again. */
const GIVEN_UP = 2 * PAGE_LIMIT + BLOB_BACKOFF + 10;

const sheet = (page: string): PackedSheet => ({
  pages: [`sprites/monsters/${page}`],
  directions: 1,
  framesPerDirection: 1,
  frameWidth: 4,
  frameHeight: 4,
  originX: 2,
  originY: 4,
  frames: [0, 0, 0, 2, 2, 0, 0],
  fps: 10,
});

/**
 * Serves `files`; while `stall` holds, a request for a page answers at once and then never sends its body, as a stalled
 * line does (main.ts's fetch only times the wait for the answer). An abort ends it, as the browser's does.
 */
function serve(files: Record<string, BlobPart>, stall: { on: boolean }) {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    fetched.push(url);
    const name = Object.keys(files).find((key) => url.includes(key));
    if (!name) return new Response(null, { status: 404 });
    if (stall.on && name.endsWith('.png')) {
      const body = new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
        },
      });
      return new Response(body);
    }
    return new Response(new Blob([files[name]]));
  });
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
    const [width, height] = new Uint8Array(await blob.arrayBuffer());
    return new Bitmap(width, height);
  });
  return fetched;
}

describe('a page whose request stalls (HOR-698)', () => {
  test('is given up on after stalling PAGE_LIMIT twice, and the next take of it asks again rather than wait on the stuck one', async () => {
    vi.useFakeTimers();
    const stall = { on: true };
    const fetched = serve({ 'andariel-WL.png': new Uint8Array([8, 8, 1]) }, stall);
    const first = loadPackedAnim(sheet('andariel-WL.png'));
    const failed = first.then(
      () => 'loaded',
      () => 'failed',
    );
    await vi.advanceTimersByTimeAsync(GIVEN_UP);
    expect(await failed).toBe('failed');
    stall.on = false;
    const second = await loadPackedAnim(sheet('andariel-WL.png'));
    expect(second.frames[0][0].source.pixelWidth).toBe(8);
    expect(fetched.filter((url) => url.includes('andariel-WL.png'))).toHaveLength(3);
  });
});

describe('a slow download that keeps coming (HOR-698)', () => {
  test('is never cut, however long it takes in all', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      let sent = 0;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
          // A byte every two thirds of the limit, five in all: three limits' time.
          const next = () =>
            setTimeout(() => {
              controller.enqueue(new Uint8Array([++sent]));
              if (sent === 5) controller.close();
              else next();
            }, (PAGE_LIMIT * 2) / 3);
          next();
        },
      });
      return new Response(body);
    });
    const blob = fetchBlob('d2/sprites/monsters/slow.png', PAGE_LIMIT);
    await vi.advanceTimersByTimeAsync(PAGE_LIMIT * 4);
    expect([...new Uint8Array(await (await blob).arrayBuffer())]).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('the bank asks again for a mode that failed (HOR-698)', () => {
  test('a look whose page stalled comes in on a later request', async () => {
    vi.useFakeTimers();
    const stall = { on: true };
    serve({ 'andariel.json': JSON.stringify({ WL: sheet('andariel-WL.png') }), 'andariel-WL.png': new Uint8Array([8, 8, 1]) }, stall);
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('andariel', new Set(['WL']));
    bank.request(demand);
    expect(bank.settled).toBe(false);
    // Its index comes, then its page's request answers and stalls.
    await vi.advanceTimersByTimeAsync(10);
    expect(bank.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(GIVEN_UP);
    // Given up on: it no longer holds anything, but it isn't in either.
    expect(bank.settled).toBe(true);
    expect(bank.anims('andariel')?.WL).toBeUndefined();
    stall.on = false;
    // Too soon: not yet asked again.
    bank.request(demand);
    await vi.advanceTimersByTimeAsync(10);
    expect(bank.anims('andariel')?.WL).toBeUndefined();
    await vi.advanceTimersByTimeAsync(RETRY_AFTER);
    bank.request(demand);
    await vi.waitFor(() => expect(bank.anims('andariel')?.WL).toBeDefined());
  });
});
