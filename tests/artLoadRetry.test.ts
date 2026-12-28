// HOR-3890: on the website the act's art failed to load at act starts ("no sheet", "signal is aborted without reason",
// "Failed to fetch"), and the field waited on it for good: Act II and Act IV with no monsters, a tier's waves that never
// filled, a boss who never came. An act's start asks for a few hundred d2/ files at once, which the browser and server
// serve a few at a time: each request was timed on its own, so the ones waiting their turn behind the others were aborted
// as stalled, and asked again at the back of the same queue. A request now counts as stalled only while the whole line
// is quiet; what fails is asked again with a growing wait; and the field's monsters come as stand-ins rather than never.
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

vi.mock('../src/game/bestiary.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/bestiary.ts')>()),
  monsterData: () => ({ index: { mummy2: { WL: 1e6 } }, missiles: {} }),
}));

const { ALONE, D2_ANSWER_LIMIT, D2_BACKOFF, D2_TRIES, fetchD2, moved, STARTED_ALONE, watchStall } = await import('../src/game/d2Fetch.ts');
const { BLOB_BACKOFF, fetchBlob, PAGE_LIMIT } = await import('../src/game/sprites.ts');
const { MonsterBank, emptyDemand } = await import('../src/game/monsterBank.ts');
const { Director, FIELD_ART_WAIT } = await import('../src/game/stage.ts');
const { diagnostics } = await import('../src/game/diagnostics.ts');

// One fake clock for the whole file: the line's last movement (d2Fetch.ts) is the module's, and must stay in its past.
beforeAll(() => vi.useFakeTimers());
afterAll(() => vi.useRealTimers());
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // Each test starts on a quiet line.
  await vi.advanceTimersByTimeAsync(D2_ANSWER_LIMIT * ALONE * 1000);
});

/** A fetch that never answers until its signal aborts, as a request waiting its turn (or a dead line) does. */
const silent = (_input: RequestInfo | URL, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)));

/** A body that sends `bytes` one chunk at a time, `every` ms apart, then closes. */
function trickle(bytes: number, every: number, signal?: AbortSignal) {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener('abort', () => controller.error(signal.reason));
      const next = () =>
        setTimeout(() => {
          controller.enqueue(new Uint8Array([++sent]));
          if (sent === bytes) controller.close();
          else next();
        }, every);
      next();
    },
  });
}

describe('a d2/ request waiting its turn behind the act\'s others (HOR-3890)', () => {
  test('is not given up on while bytes come for other requests, however long it waits', async () => {
    const stalled = vi.fn();
    const asked = performance.now();
    const stop = watchStall(1000, () => asked, stalled);
    // The line moves for the others every half second, for three limits.
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(500);
      moved();
    }
    expect(stalled).not.toHaveBeenCalled();
    // Then it goes quiet: a limit later it's given up on.
    await vi.advanceTimersByTimeAsync(1000);
    expect(stalled).toHaveBeenCalledTimes(1);
    stop();
  });

  test('is given up on after ALONE limits with nothing of its own, even while the line moves for others', async () => {
    const stalled = vi.fn();
    const asked = performance.now();
    watchStall(1000, () => asked, stalled);
    for (let t = 0; t < ALONE * 1000 - 250; t += 250) {
      await vi.advanceTimersByTimeAsync(250);
      moved();
    }
    expect(stalled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(stalled).toHaveBeenCalledTimes(1);
  });

  test('once its own body has begun, it is given up on after STARTED_ALONE limits, however busy the line (the stalled Andariel)', async () => {
    const stalled = vi.fn();
    const heard = performance.now();
    watchStall(1000, () => heard, stalled, () => STARTED_ALONE);
    for (let t = 0; t < STARTED_ALONE * 1000 - 250; t += 250) {
      await vi.advanceTimersByTimeAsync(250);
      moved();
    }
    expect(stalled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(stalled).toHaveBeenCalledTimes(1);
    expect(STARTED_ALONE).toBeLessThan(ALONE);
  });

  test('its answer, come late behind the others, is taken: it was never aborted nor asked again', async () => {
    let calls = 0;
    const original = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      // The answer comes after twice the answer limit, the line busy with others meanwhile.
      await new Promise((resolve) => setTimeout(resolve, D2_ANSWER_LIMIT * 2000));
      if (init?.signal?.aborted) throw init.signal.reason;
      return new Response('{}');
    });
    const busy = setInterval(moved, 1000);
    const response = fetchD2(original as typeof fetch, 'd2/sprites/monsters/mummy2.json');
    await vi.advanceTimersByTimeAsync(D2_ANSWER_LIMIT * 2000 + 10);
    clearInterval(busy);
    expect((await response).status).toBe(200);
    expect(calls).toBe(1);
  });
});

describe('a d2/ request on a dead line (HOR-3890)', () => {
  test('is asked again with a growing wait, D2_TRIES times in all, then fails with why', async () => {
    const at: number[] = [];
    const original = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      at.push(performance.now());
      return silent(input, init);
    });
    const response = fetchD2(original as typeof fetch, 'd2/sprites/monsters/mummy2.json');
    const failed = response.then(
      () => null,
      (error: Error) => error,
    );
    await vi.advanceTimersByTimeAsync((D2_ANSWER_LIMIT * 1000 + D2_BACKOFF * 2 ** D2_TRIES) * D2_TRIES);
    expect(original).toHaveBeenCalledTimes(D2_TRIES);
    const error = await failed;
    expect(error?.name).toBe('TimeoutError');
    expect(error?.message).toContain('no answer');
    // Each try waits its answer limit, then twice as long as the last before asking again.
    const gaps = at.slice(1).map((t, i) => t - at[i] - D2_ANSWER_LIMIT * 1000);
    expect(gaps).toEqual(gaps.map((_, i) => D2_BACKOFF * 2 ** i));
  });

  test('a server error is asked again, and the next answer taken', async () => {
    const answers = [503, 502, 200];
    const original = vi.fn(async () => new Response('x', { status: answers.shift() }));
    const response = fetchD2(original as unknown as typeof fetch, 'd2/monsters.json');
    await vi.advanceTimersByTimeAsync(D2_BACKOFF * 4);
    expect((await response).status).toBe(200);
    expect(original).toHaveBeenCalledTimes(3);
  });

  test("the caller's own abort ends it at once, not asked again", async () => {
    const original = vi.fn(silent);
    const caller = new AbortController();
    const response = fetchD2(original as typeof fetch, 'd2/monsters.json', { signal: caller.signal });
    const failed = response.then(
      () => 'answered',
      () => 'aborted',
    );
    caller.abort();
    await vi.advanceTimersByTimeAsync(D2_BACKOFF * 8);
    expect(await failed).toBe('aborted');
    expect(original).toHaveBeenCalledTimes(1);
  });
});

describe('a d2/ file whose download breaks off (HOR-3890)', () => {
  test('is asked again once, after BLOB_BACKOFF', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      calls++;
      if (calls === 1) {
        // The answer comes, then the connection drops mid-file.
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array([1]));
            setTimeout(() => controller.error(new TypeError('network error')), 100);
          },
        });
        return new Response(body);
      }
      return new Response(trickle(3, 10, init?.signal ?? undefined));
    });
    const blob = fetchBlob('d2/sprites/monsters/mummy2-WL.png', PAGE_LIMIT);
    await vi.advanceTimersByTimeAsync(BLOB_BACKOFF + 200);
    expect([...new Uint8Array(await (await blob).arrayBuffer())]).toEqual([1, 2, 3]);
    expect(calls).toBe(2);
  });

  test('one the server says is not there is not asked again', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => {
      calls++;
      return new Response(null, { status: 404 });
    });
    await expect(fetchBlob('d2/sprites/monsters/none.png', PAGE_LIMIT)).rejects.toThrow('404');
    expect(calls).toBe(1);
  });
});

describe("a look whose sheets' index failed (HOR-3890)", () => {
  test('says why in the diagnostics, is failed, and comes in on a later request', async () => {
    diagnostics.log.clear();
    let down = true;
    vi.stubGlobal('fetch', async (url: string) => {
      if (down) throw new TypeError('Failed to fetch');
      return new Response(url.endsWith('.json') ? JSON.stringify({ WL: { pages: [] } }) : new Blob([]));
    });
    const bank = new MonsterBank({ missiles: {} } as never);
    const demand = emptyDemand();
    demand.looks.set('mummy2', new Set(['WL']));
    bank.request(demand);
    await vi.advanceTimersByTimeAsync(BLOB_BACKOFF * 2 + 10);
    expect(bank.failed('mummy2')).toBe(true);
    const note = diagnostics.log.entries.map((entry) => entry.text).find((text) => text.startsWith('monster art: mummy2'));
    expect(note).toContain('Failed to fetch');
    expect(note).not.toContain('no sheet');
    down = false;
    await vi.advanceTimersByTimeAsync(5_000);
    bank.request(demand);
    await vi.advanceTimersByTimeAsync(10);
    expect(bank.failed('mummy2')).toBe(false);
    expect(bank.stateOf('mummy2')).toBe('in');
  });
});

describe("the field's monsters whose art isn't in (HOR-3890)", () => {
  /** The bank's answers about one look, as the Director reads them. */
  function setup(state: { in: boolean; wanted: boolean; failed: boolean }) {
    const monsters = {
      anims: () => (state.in ? { WL: {} } : null),
      wants: () => state.wanted,
      failed: () => state.failed,
    };
    const world = { time: 0, monsters } as never as { time: number };
    const director = Object.create(Director.prototype) as { artWait: Map<string, number>; artReady(world: unknown, look: string | null): boolean };
    director.artWait = new Map();
    return { world, ready: () => director.artReady(world, 'mummy2') };
  }

  test('come as stand-ins once their look has waited FIELD_ART_WAIT, rather than never', () => {
    const { world, ready } = setup({ in: false, wanted: true, failed: false });
    expect(ready()).toBe(false);
    world.time = FIELD_ART_WAIT - 1;
    expect(ready()).toBe(false);
    world.time = FIELD_ART_WAIT;
    expect(ready()).toBe(true);
  });

  test('come at once when their look failed to load', () => {
    const { ready } = setup({ in: false, wanted: true, failed: true });
    expect(ready()).toBe(true);
  });

  test("wait while the bank doesn't ask for their look (a field waiting for room)", () => {
    const { world, ready } = setup({ in: false, wanted: false, failed: true });
    world.time = FIELD_ART_WAIT * 10;
    expect(ready()).toBe(false);
  });

  test('come dressed as soon as their look is in', () => {
    const { ready } = setup({ in: true, wanted: true, failed: false });
    expect(ready()).toBe(true);
  });
});
