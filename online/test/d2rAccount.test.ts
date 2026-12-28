// D2R's Warlock online (HOR-4429): the server holds the game's rules twice, the classic game's and D2R's with him
// (online/d2rRules.ts, build.ts's `d2r` copy). An account plays on the classic game's, as every account did, till a run
// starts on a D2R extraction that has him (TABLES `sim/<data>.d2r`, beside its sim pack): from then it is D2R's for good,
// and a start from a classic extraction is refused, so no game that can't read his heroes and items ever plays its save.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { rules, useRules, type Rules } from '../src/rules.ts';
import { fakeBucket, itemStats, signIn, testServer } from './fakes.ts';

const GAME_RULES = '../../src/game/online/serverRules.ts';
const CLASSIC = 'c1a551c0000000aa';
const D2R = 'd2d2d2d200000000';

beforeAll(async () => {
  const classic = rules();
  // A second copy of the game's modules, with him installed, as the Worker's bundle holds one.
  vi.resetModules();
  process.env.D2S_WARLOCK = '1';
  const d2r = ((await import(GAME_RULES)) as { serverRules: Rules }).serverRules;
  delete process.env.D2S_WARLOCK;
  useRules(classic, d2r);
});

async function tester() {
  const tables = fakeBucket({
    'itemstats.json': JSON.stringify(itemStats()),
    [`sim/${CLASSIC}.pack.gz`]: 'pack',
    [`sim/${D2R}.pack.gz`]: 'pack',
    [`sim/${D2R}.d2r`]: '',
  });
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ TABLES: tables, RUNS: runs });
  const { body } = await signIn(server, 'd2r@example.com', { session: 'bearer', name: 'Player' });
  const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' };
  const start = async (data: string, cls = 'sorceress', more: { difficulty?: string; stale?: boolean } = {}) => {
    const { version, hash } = (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; hash: string };
    const body = { cls, kind: 'run', difficulty: more.difficulty ?? 'normal', tier: null, data, version, hash: more.stale ? '0'.repeat(32) : hash };
    return server.call('POST', '/v1/run/softcore/start', { headers: auth, body });
  };
  const act = async (actions: unknown[]) => {
    const { version } = (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number };
    return server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version, actions } });
  };
  return { server, auth, start, act };
}

describe("D2R's Warlock online (HOR-4429)", () => {
  it('a classic account starts on classic data as ever, and on D2R data becomes D2R\'s', async () => {
    const t = await tester();
    const again = async (data: string) => {
      const answer = await t.start(data);
      return answer.status === 200 ? 'ok' : (((await answer.json()) as { error: string }).error ?? String(answer.status));
    };
    expect(await again(CLASSIC)).toBe('ok');
    // Its run open, a start ends it, which changes the save: the copy is stale, and the account stays classic till a
    // start on D2R data is granted (Codex review 4). The game loads the save again and starts again, as a client does.
    expect(await again(D2R)).toBe('differs');
    expect(await again(D2R)).toBe('ok');
    expect(await again(CLASSIC)).toBe('d2r_account');
  });

  it("the Warlock starts on D2R data; on classic data he isn't the game's", async () => {
    const t = await tester();
    const his = await t.start(D2R, 'warlock');
    expect(his.status, await his.clone().text()).toBe(200);
  });

  it("refuses a classic extraction's start on an account that played on D2R", async () => {
    const t = await tester();
    expect((await t.start(D2R)).status).toBe(200);
    // The open run is left as a reload leaves it; the next start asks again.
    const refused = await t.start(CLASSIC);
    expect(refused.status).toBe(409);
    const answer = (await refused.json()) as { error: string; message: string };
    expect(answer.error).toBe('d2r_account');
    expect(answer.message).toMatch(/extracted from D2R/);
  });

  it('a first D2R start ends the open classic run on the classic rules, past its own checks (Codex reviews 5 and 6)', async () => {
    const t = await tester();
    expect((await t.start(CLASSIC)).status).toBe(200);
    const d2rEnd = vi.spyOn(rules(true), 'endRun');
    const classicEnd = vi.spyOn(rules(), 'endRun');
    try {
      // Refused by its own checks (no such class): the open run is left as it was (Codex review 6).
      expect((await t.start(D2R, 'nobody')).status).toBe(400);
      expect(classicEnd).not.toHaveBeenCalled();
      expect(d2rEnd).not.toHaveBeenCalled();
      // The open run ends (a reload), its save changed: the start answers differs, the account still classic.
      expect(((await (await t.start(D2R)).json()) as { error: string }).error).toBe('differs');
      expect(classicEnd).toHaveBeenCalledTimes(1);
      expect(d2rEnd).not.toHaveBeenCalled();
      expect((await t.start(CLASSIC)).status).toBe(200);
    } finally {
      d2rEnd.mockRestore();
      classicEnd.mockRestore();
    }
  });

  it("Charsi's shop shown to the Warlock before any run: applied on D2R's rules, the account D2R's from then (the whole-feature check)", async () => {
    const t = await tester();
    const shown = { kind: 'shopShown', cls: 'warlock', stock: true, imbue: true, gamble: true, akara: false };
    const answer = await t.act([shown]);
    expect(answer.status, await answer.clone().text()).toBe(200);
    const body = (await answer.json()) as { applied: unknown[]; refused?: unknown };
    expect(body.refused).toBeUndefined();
    expect(body.applied).toHaveLength(1);
    expect(((await (await t.start(CLASSIC)).json()) as { error: string }).error).toBe('d2r_account');
    expect((await t.start(D2R, 'warlock')).status).toBe(200);
  });

  it("the classic rules read no action of the Warlock's; a classic account's own actions stay classic", async () => {
    expect(rules().readAction({ kind: 'shopShown', cls: 'warlock', stock: true, imbue: true, gamble: true, akara: false })).toBeNull();
    const t = await tester();
    const answer = await t.act([{ kind: 'shopShown', cls: 'sorceress', stock: true, imbue: true, gamble: true, akara: false }]);
    expect(answer.status).toBe(200);
    expect((await t.start(CLASSIC)).status).toBe(200);
  });

  it("a classic start can't name the Warlock (Codex review 4)", async () => {
    const t = await tester();
    const refused = await t.start(CLASSIC, 'warlock');
    expect(refused.status).toBe(400);
    expect(rules().classes).not.toContain('warlock');
    expect(rules(true).classes).toContain('warlock');
  });

  it('a D2R start refused, or on a stale copy, leaves the account on the classic rules (Codex review 4)', async () => {
    const t = await tester();
    // Hell isn't open to a new hero: refused, the account as it was.
    expect((await t.start(D2R, 'sorceress', { difficulty: 'hell' })).status).toBe(409);
    // The game's copy isn't the server's save: answered with it, the account as it was.
    const stale = await t.start(D2R, 'sorceress', { stale: true });
    expect(((await stale.json()) as { error: string }).error).toBe('differs');
    expect((await t.start(CLASSIC)).status).toBe(200);
  });

  it("the classic game's rules don't take his hero's records, D2R's keep them", () => {
    const classic = rules();
    const d2r = rules(true);
    const save = d2r.freshSave(false, 1);
    const ended = d2r.endRun(save, 'warlock', 'normal', 20, 7, 1_700_000_000_000, undefined) as Record<string, any>;
    expect(ended.stockByClass.warlock?.length).toBeGreaterThan(0);
    expect((d2r.upgrade(structuredClone(ended), new Map()) as Record<string, any>).stockByClass.warlock).toEqual(ended.stockByClass.warlock);
    expect((classic.upgrade(structuredClone(ended), new Map()) as Record<string, any>).stockByClass.warlock).toBeUndefined();
  });
});
