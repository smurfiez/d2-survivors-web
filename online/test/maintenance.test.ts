// An online update (HOR-7716, online/maintenance.ts): its notice, one shut and one open around the whole update.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXTEND_BY, EXTEND_WHEN, extendUpdate, holdForUpdate, releaseAfterUpdate, warnUpdate } from '../maintenance.ts';
import { testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };
const OWNER_LINE = { en: 'Back by 18:00 UTC.', ko: 'UTC 18:00까지 돌아옵니다.' };

afterEach(() => vi.unstubAllGlobals());

/** The test server and the admin calls as maintenance.ts makes them, on it. */
function server() {
  const s = testServer({ ADMIN_KEY });
  const call = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: admin, ...(body && { body }) });
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    const read = (await answer.json()) as { shut: boolean; line: { en: string; ko: string } | null };
    return { shut: read.shut, line: read.line };
  };
  const state = async () => (await (await s.call('GET', '/v1/admin/shut', { headers: admin })).json()) as { shut: boolean; line: unknown };
  // Each isolate trusts the switch 30 s (shut.ts NOTICE_MS): the test's clock moves past it before each look.
  const later = () => s.advance(31_000);
  return { s, call, state, later };
}

describe("an online update's steps (online/maintenance.ts warn, hold, release)", () => {
  /** The admin calls with the update in their answers. */
  function updates() {
    const { s, later } = server();
    const call = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
      const answer = await s.call(method, `/v1/admin${path}`, { headers: admin, ...(body && { body }) });
      if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
      return (await answer.json()) as { shut: boolean; line: { en: string; ko: string } | null; update?: { at: number; back: number | null } | null };
    };
    return { s, call, later };
  }

  it('warns, holds once and opens once, the owner line untouched; found held by an update, it opens without a warning', async () => {
    const { s, call, later } = updates();
    await call('POST', '/shut-line', { actor: 'owner', reason: 'set', line: OWNER_LINE });
    const found = await warnUpdate(call, 10 * 60_000, 15 * 60_000, s.now, 'the test');
    expect(found).toEqual({ found: 'open', line: OWNER_LINE, update: { at: s.now + 10 * 60_000, back: s.now + 25 * 60_000 } });
    later();
    expect(await call('GET', '/shut')).toEqual({ shut: false, line: OWNER_LINE, update: found.found === 'open' && found.update });
    expect(await holdForUpdate(call, found, 'the test')).toBe(true);
    later();
    expect(await call('GET', '/shut')).toMatchObject({ shut: true, line: OWNER_LINE });
    // Run again after a failure: held by an update, its own to open, its `back` said anew from now (HOR-7849: the first
    // run's was gone by then).
    s.advance(40 * 60_000);
    const again = await warnUpdate(call, 10 * 60_000, 15 * 60_000, s.now, 'the test');
    expect(again).toEqual({ found: 'held', line: OWNER_LINE, update: { at: found.found === 'open' && found.update.at, back: s.now + 15 * 60_000 }, extended: true });
    later();
    expect(await call('GET', '/shut')).toMatchObject({ shut: true, update: { back: s.now - 31_000 + 15 * 60_000 } });
    expect(await holdForUpdate(call, again, 'the test')).toBe(false);
    expect(await releaseAfterUpdate(call, again, 'the test')).toBe(true);
    later();
    expect(await call('GET', '/shut')).toEqual({ shut: false, line: OWNER_LINE });
  });

  it("moves the notice's back later where the update has run past it or nearly, and only then (HOR-7849)", async () => {
    const { s, call, later } = updates();
    const found = await warnUpdate(call, 0, 30 * 60_000, s.now, 'the test');
    if (found.found !== 'open') throw new Error('not warned');
    // Far from its back: nothing.
    expect(await extendUpdate(call, found, s.now, 'the test')).toEqual({ update: found.update, moved: false });
    // Within EXTEND_WHEN of it, or past it: EXTEND_BY from now, the update's start kept.
    const near = found.update.back! - EXTEND_WHEN + 1000;
    const moved = await extendUpdate(call, found, near, 'the test');
    expect(moved).toEqual({ update: { at: found.update.at, back: near + EXTEND_BY }, moved: true });
    later();
    expect((await call('GET', '/shut')).update).toEqual(moved.update);
    // The owner's shut, or no notice: nothing.
    expect(await extendUpdate(call, { found: 'shut' }, near, 'the test')).toEqual({ update: null, moved: false });
    expect(await extendUpdate(call, { found: 'none', why: 'x' }, near, 'the test')).toEqual({ update: null, moved: false });
  });

  it('goes on with no warning on a server older than the notice (404 for /update): nothing held, nothing opened', async () => {
    const { call } = updates();
    const old: typeof call = async (method, path, body) => {
      if (path === '/update') throw new Error(`${method} /update: 404 {"error":"not_found","message":"No such call."}`);
      return call(method, path, body);
    };
    const found = await warnUpdate(old, 10 * 60_000, 15 * 60_000, Date.now(), 'the test');
    expect(found).toMatchObject({ found: 'none' });
    expect(await holdForUpdate(old, found, 'the test')).toBe(false);
    expect(await releaseAfterUpdate(old, found, 'the test')).toBe(false);
    expect(await old('GET', '/shut')).toMatchObject({ shut: false });
    // Any other failure still stops the update.
    const broken: typeof call = async (method, path, body) => {
      if (path === '/update') throw new Error(`${method} /update: 500 {"error":"server"}`);
      return call(method, path, body);
    };
    await expect(warnUpdate(broken, 0, 0, Date.now(), 'the test')).rejects.toThrow('500');
  });

  it("leaves the owner's shut as it is: no notice, nothing held or opened", async () => {
    const { call, later } = updates();
    await call('POST', '/shut', { actor: 'owner', reason: 'shut', shut: true });
    const found = await warnUpdate(call, 0, 0, Date.now(), 'the test');
    expect(found).toEqual({ found: 'shut' });
    expect(await holdForUpdate(call, found, 'the test')).toBe(false);
    expect(await releaseAfterUpdate(call, found, 'the test')).toBe(false);
    later();
    expect(await call('GET', '/shut')).toEqual({ shut: true, line: null });
  });
});

// deploy/beta.sh itself, its gates in order with their tools stood in for: online/test/betaUpdate.test.ts (HOR-7810).
