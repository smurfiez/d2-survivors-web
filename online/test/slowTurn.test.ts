// An account object's turn that runs long is logged (6 Dec: accounts stuck for hours on the box, with nothing logged to
// say on what): its call, how long, and how many calls wait behind it, again each TURN_SLOW_MS while it runs.
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { AccountObject, TURN_SLOW_MS } from '../src/account.ts';
import { FakeStorage } from './bindings.ts';
import { testServer } from './fakes.ts';

describe("an account object's long turn", () => {
  it('is logged while it runs, with the calls waiting behind it, and no longer once it ends', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const object = new AccountObject({ storage: new FakeStorage(), id: { name: 'stuck', toString: () => 'stuck' } } as unknown as DurableObjectState, testServer().env);
    const lines: unknown[] = [];
    vi.spyOn(console, 'warn').mockImplementation((line: string) => void lines.push(JSON.parse(line)));
    onTestFinished(() => void vi.restoreAllMocks());
    // A call whose body never ends: its turn never reads it, and the call after it waits.
    let end = () => undefined as void;
    const body = new ReadableStream({ start: (c) => void (end = () => c.close()) });
    const first = object.fetch(new Request('https://object.internal/', { method: 'POST', body, duplex: 'half' } as RequestInit));
    const second = object.fetch(new Request('https://object.internal/', { method: 'POST', body: '{}' }));
    await vi.advanceTimersByTimeAsync(TURN_SLOW_MS * 2);
    expect(lines).toEqual([
      { slowTurn: 'unread', s: 20, waiting: 1, object: 'stuck' },
      { slowTurn: 'unread', s: 40, waiting: 1, object: 'stuck' },
    ]);
    end();
    await expect(first).rejects.toThrow();
    expect((await second).status).toBe(400);
    await vi.advanceTimersByTimeAsync(TURN_SLOW_MS * 2);
    expect(lines).toHaveLength(2);
  });
});
