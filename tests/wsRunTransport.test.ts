import { afterEach, describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { OnlineClient, desktopTransport, requestWsOfferSeed, webTransport } from '../src/game/online/api.ts';
import { OnlineRun, encodeTurns } from '../src/game/online/run.ts';
import { OnlineSync } from '../src/game/online/sync.ts';
import { freshSave, heroGear, type Save } from '../src/game/meta.ts';
import { HERO } from '../src/game/paperDoll.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { apply, type ActionEnv } from '../src/game/saveActions.ts';
import { hirelingDoll } from '../src/game/mercDollOn.ts';
import type { HirelingRow, HirelingTypeInfo, HirelingsManifest } from '../src/game/hirelingArt.ts';
import { stableJson, textHash } from '../online/src/saveHash.ts';
import { applyPatch } from '../src/game/online/runPatch.ts';
import { readTurns, type LoggedTurn } from '../src/game/inputLog.ts';

const turns = (n: number, offset = 0): LoggedTurn[] =>
  Array.from({ length: n }, (_, i) => ({ intent: { move: { x: 0.5, y: ((i + offset) % 7) / 8 } } }));

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const reply = (status: number, body: unknown): Response =>
  ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) }) as Response;

function hirelingEnv(): ActionEnv {
  const row: HirelingRow = {
    hireling: 'Rogue Scout', subType: 'Normal', id: 0, look: 'roguehire', act: 1, difficulty: 1, level: 3, gold: 100, expPerLevel: 100,
    hp: 45, hpPerLevel: 9, defense: 15, defensePerLevel: 8, str: 35, strEighthsPerLevel: 10, dex: 45, dexEighthsPerLevel: 16, ar: 10, arPerLevel: 12,
    dmgMin: 1, dmgMax: 3, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8, weaponTypes: ['bow'], defaultChance: 75, skills: [],
    head: 2, torso: 1, weapon: 2, shield: 0, nameFirst: 'merc01', nameLast: 'merc41',
  };
  const info: HirelingTypeInfo = { name: 'Rogue Scout', hireling: 'Rogue Scout', act: 1, looks: ['roguehire'], portrait: '', sounds: {}, hitDelay: 0, deathDelay: 0, names: ['Paige'], rows: [row] };
  const manifest = { types: { rogue: info } } as unknown as Pick<HirelingsManifest, 'types'>;
  return { gear: (save) => (cls, owner) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, manifest)) };
}

function initialSave() {
  return {
    version: 1,
    gold: 10,
    tier: 1,
    heroes: {
      amazon: {
        run: { run: { xp: 0, level: 1 } },
        kept: { run: { xp: 0, level: 1 } },
      },
    },
    inventoryByClass: {
      amazon: [
        { id: 'old', base: 'axe', rarity: 'normal', type: 'weapon', mods: [] },
        { id: 'ess', base: 'terror', rarity: 'normal', type: 'essence', count: 1, mods: [] },
      ],
    },
  };
}

function fakeWs(opts: { save?: any } = {}) {
  const epochs: any[] = [];
  const offers: any[] = [];
  const finishes: any[] = [];
  let timeoutOnce = false;
  let offerFailures = 0;
  let offerFailCode = 'ws_timeout';
  const ws = {
    epochs,
    offers,
    finishes,
    setFailNextEpoch() { timeoutOnce = true; },
    setOfferFailures(n: number, code = 'ws_timeout') { offerFailures = n; offerFailCode = code; },
    async startRun(_ask?: any) {
      const save = opts.save ?? initialSave();
      return { type: 'run_start_ack', runId: 'r1', save, saveVersion: save.version ?? 1, saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
    },
    async requestOfferSeed(msg: any) {
      offers.push(msg);
      if (offerFailures > 0) {
        offerFailures--;
        throw Object.assign(new Error(offerFailCode), { code: offerFailCode });
      }
      return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 + msg.seq };
    },
    async commitEpoch(msg: any) {
      epochs.push(msg);
      if (timeoutOnce) { timeoutOnce = false; throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' }); }
      return {
        type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx,
        ...(msg.actCompleted ? { nextActSeed: 999 } : {}),
      };
    },
    async finishRun(endReason: string, summary: any, finishOpts: any) {
      finishes.push({ endReason, summary, opts: finishOpts });
      return { type: 'run_queued', runId: finishOpts.runId, saveVersion: 42, saveRev: 1, provisionalDepth: 1 };
    },
  };
  return ws;
}

async function cleanupRun() {
  const ws = (globalThis as any).d2app?.wsRun;
  if (!ws) return;
  const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
  for (const mode of ['softcore', 'hardcore']) {
    try { await transport.call('POST', `/v1/run/${mode}/end`, { run: 'r1' }); } catch { /* test cleanup */ }
  }
}

afterEach(async () => {
  await cleanupRun();
  delete (globalThis as Record<string, unknown>).d2app;
  delete (globalThis as Record<string, unknown>).__d2sCheckBuildMatch;
  delete (globalThis as Record<string, unknown>).__d2sNotifyBuildMismatch;
});

describe('wsRun transport epoch alignment and claimed summary', () => {
  test('run start ticket clock uses the server run timestamp for deterministic item ids', async () => {
    const issued = 1798588934600;
    const ws = {
      async startRun() {
        return {
          type: 'run_start_ack',
          runId: 'r-clock',
          save: initialSave(),
          saveVersion: 1,
          saveRev: 0,
          seed0: 7,
          epochTicks: 300,
          pauseBudgetMs: 600_000,
          now: issued,
        };
      },
    };
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const start = await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(start.status).toBe(200);
    expect(start.body.now).toBe(issued);
  });

  test('flushes partial epochs per batch so offers land at committed ticks, splits 300-turn chunks and carries nextActSeed', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const start = await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(start.status).toBe(200);
    expect(ws.offers[0]).toMatchObject({ runId: 'r1', seq: 0, tick: 0 });

    const t1 = turns(250, 0);
    const b1 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 250, count: 250, act: 1,
      turns: encodeTurns(t1), patch: { base: 'h', ops: [{ path: ['gold'], value: 12 }] },
      hash: 'h1', builtOn: 1, sum: 11, log: JSON.stringify({ header: { build: 'b' } }), events: [],
    });
    expect(b1.status).toBe(200);
    expect(b1.body.version).toBe(1);
    expect(ws.epochs.length).toBe(1);
    const e0 = ws.epochs[0];
    expect(e0).toMatchObject({ epochIdx: 0, act: 1, tickStart: 0, tickEnd: 250 });
    expect(e0.turnsHash).toBe(sha(e0.turnsB64));
    expect(readTurns(Uint8Array.from(atob(e0.turnsB64), (c) => c.charCodeAt(0)), 250).length).toBe(250);
    expect(e0.checkpoints[0].segments.length).toBe(1);
    expect(e0.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 250, turnsB64: encodeTurns(t1), sum: 11, sourceEnd: true });
    expect(e0.checkpoints[0].segments[0].patch.ops).toEqual([{ path: ['gold'], value: 12 }]);

    // 350 turns in one batch splits into a full 300-turn epoch and a 50-turn partial; source metadata stays on the tail.
    const t2 = turns(350, 250);
    const b2 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 2, prev: 'c0', ticks: 600, count: 350, act: 1,
      turns: encodeTurns(t2), patch: { base: 'h', ops: [{ path: ['gold'], value: 14 }] },
      hash: 'h2', builtOn: 2, sum: 12, log: null, events: [],
    });
    expect(b2.status).toBe(200);
    expect(b2.body.version).toBe(1);
    expect(ws.epochs.length).toBe(3);
    const e1 = ws.epochs[1];
    expect(e1).toMatchObject({ epochIdx: 1, act: 1, tickStart: 250, tickEnd: 550 });
    expect(readTurns(Uint8Array.from(atob(e1.turnsB64), (c) => c.charCodeAt(0)), 300).length).toBe(300);
    expect(e1.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 300, turnsB64: encodeTurns(turns(300, 250)), sourceEnd: false });
    const e2 = ws.epochs[2];
    expect(e2).toMatchObject({ epochIdx: 2, act: 1, tickStart: 550, tickEnd: 600 });
    expect(e2.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 50, turnsB64: encodeTurns(turns(50, 550)), sum: 12, sourceEnd: true });
    expect(e2.checkpoints[0].segments[0].patch.ops).toEqual([{ path: ['gold'], value: 14 }]);

    const t3 = turns(150, 600);
    const b3 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 3, prev: 'c0', ticks: 750, count: 150, act: 1, next: true,
      turns: encodeTurns(t3), patch: { base: 'h', ops: [{ path: ['gold'], value: 18 }] },
      hash: 'h3', builtOn: 3, sum: 13, log: null, events: [],
    });
    expect(b3.status).toBe(200);
    expect(b3.body.version).toBe(1);
    expect((b3.body as any).next).toEqual({ n: 2, seed: 999 });
    expect(ws.epochs.length).toBe(4);
    const e3 = ws.epochs[3];
    expect(e3).toMatchObject({ epochIdx: 3, act: 1, tickStart: 600, tickEnd: 750, actCompleted: true });
    expect(readTurns(Uint8Array.from(atob(e3.turnsB64), (c) => c.charCodeAt(0)), 150).length).toBe(150);
    expect(e3.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 150, turnsB64: encodeTurns(t3), sum: 13, sourceEnd: true });
    expect(e3.checkpoints[0].segments[0].patch.ops).toEqual([{ path: ['gold'], value: 18 }]);

    const finalSave = {
      version: 26,
      gold: 25,
      tier: 2,
      heroes: {
        amazon: {
          run: { run: { xp: 55, level: 3 } },
          kept: { run: { xp: 55, level: 3 } },
        },
      },
      inventoryByClass: {
        amazon: [
          { id: 'old', base: 'axe', rarity: 'normal', type: 'weapon', mods: [] },
          { id: 'ess', base: 'terror', rarity: 'normal', type: 'essence', count: 3, mods: [] },
          { id: 'new', base: 'blade', rarity: 'magic', type: 'weapon', mods: [] },
        ],
      },
    };
    const t4 = turns(100, 750);
    const b4 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 4, prev: 'c0', ticks: 850, count: 100, act: 2, end: 'quit',
      turns: encodeTurns(t4),
      patch: {
        base: 'h',
        ops: [
          { path: ['gold'], value: finalSave.gold },
          { path: ['tier'], value: finalSave.tier },
          { path: ['heroes', 'amazon', 'run', 'run', 'xp'], value: 55 },
          { path: ['heroes', 'amazon', 'run', 'run', 'level'], value: 3 },
          { path: ['heroes', 'amazon', 'kept', 'run', 'xp'], value: 55 },
          { path: ['heroes', 'amazon', 'kept', 'run', 'level'], value: 3 },
          { path: ['inventoryByClass', 'amazon'], value: finalSave.inventoryByClass.amazon },
        ],
      },
      hash: 'h4', builtOn: 4, sum: 14, log: null, events: [],
    });
    expect(b4.status).toBe(200);
    expect(b4.body.version).toBe(42);
    expect((b4.body as any).ended.reason).toBe('quit');
    expect(ws.epochs.length).toBe(5);
    const e4 = ws.epochs[4];
    expect(e4).toMatchObject({ epochIdx: 4, act: 2, tickStart: 750, tickEnd: 850, final: true });
    expect(e4.turnsHash).toBe(sha(e4.turnsB64));
    expect(e4.actCompleted).toBeUndefined();
    expect(ws.finishes.length).toBe(1);
    expect(ws.finishes[0].endReason).toBe('quit');
    expect(ws.finishes[0].summary).toMatchObject({ gold: 15, xp: 55, level: 2, tier: 1 });
    expect(ws.finishes[0].summary.essences).toEqual({ terror: 2 });
    const ids = (ws.finishes[0].summary.items as any[]).map((it) => it.id).sort();
    expect(ids).toEqual(['ess', 'new']);
    expect(Object.keys(ws.finishes[0].summary).sort()).toEqual(['essences', 'gold', 'items', 'level', 'tier', 'xp']);
  });

  test('retries an epoch commit once with the same epoch index after a lost answer', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    ws.setFailNextEpoch();
    const res = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 300, count: 300, act: 1,
      turns: encodeTurns(turns(300)), patch: { base: 'h', ops: [] }, hash: 'h', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(res.status).toBe(200);
    expect(ws.epochs.length).toBe(2);
    expect(ws.epochs[0].epochIdx).toBe(0);
    expect(ws.epochs[1].epochIdx).toBe(0);
    expect(ws.epochs[0].turnsHash).toBe(sha(ws.epochs[0].turnsB64));
    expect((res.body as any).version).toBe(1);
  });

  test('zero-turn act completion commits an empty zero-span actCompleted epoch and keeps the next act at the same tick', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    const zero = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 0, count: 0, act: 1, next: true,
      turns: '', patch: { base: 'h', ops: [{ path: ['gold'], value: 11 }] },
      hash: 'h0', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(zero.status).toBe(200);
    expect((zero.body as any).next).toEqual({ n: 2, seed: 999 });
    expect(ws.epochs.length).toBe(1);
    expect(ws.epochs[0]).toMatchObject({ epochIdx: 0, act: 1, tickStart: 0, tickEnd: 0, turnsB64: '', actCompleted: true });
    expect(ws.epochs[0].turnsHash).toBe(sha(''));
    expect(ws.epochs[0].checkpoints[0].segments[0].patch.ops).toEqual([{ path: ['gold'], value: 11 }]);

    // Exact 300-turn split with next: the last chunk is marked actCompleted and no extra zero-span epoch follows.
    const nextAct = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 2, prev: 'c0', ticks: 300, count: 300, act: 2, next: true,
      turns: encodeTurns(turns(300)), patch: { base: 'h', ops: [] },
      hash: 'h2', builtOn: 2, sum: 2, log: null, events: [],
    });
    expect(nextAct.status).toBe(200);
    expect((nextAct.body as any).next).toEqual({ n: 3, seed: 999 });
    expect(ws.epochs.length).toBe(2);
    expect(ws.epochs[1]).toMatchObject({ epochIdx: 1, act: 2, tickStart: 0, tickEnd: 300, actCompleted: true });
  });

  test('undecodable turns abort with 400 bad_turns before mutating ordering and preserve committed state', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    const good = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 250, count: 250, act: 1,
      turns: encodeTurns(turns(250, 0)), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(good.status).toBe(200);
    const bad = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 2, prev: 'c0', ticks: 260, count: 10, act: 1,
      turns: '%%%not-base64%%%', patch: { base: 'h', ops: [{ path: ['gold'], value: 999 }] },
      hash: 'h2', builtOn: 2, sum: 2, log: null, events: [],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('bad_turns');
    expect(ws.epochs.length).toBe(1);
    const cont = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 3, prev: 'c0', ticks: 300, count: 50, act: 1,
      turns: encodeTurns(turns(50, 250)), patch: { base: 'h', ops: [] }, hash: 'h3', builtOn: 3, sum: 3, log: null, events: [],
    });
    expect(cont.status).toBe(200);
    expect(ws.epochs.length).toBe(2);
    expect(ws.epochs[0]).toMatchObject({ epochIdx: 0, act: 1, tickStart: 0, tickEnd: 250 });
    expect(ws.epochs[1]).toMatchObject({ epochIdx: 1, act: 1, tickStart: 250, tickEnd: 300 });
    expect(readTurns(Uint8Array.from(atob(ws.epochs[1].turnsB64), (c) => c.charCodeAt(0)), 50).length).toBe(50);
    const end = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(end.status).toBe(200);
    expect(ws.finishes[0].summary.gold).toBe(0);
  });

  test('transport errors return status null (not 400), while server refusals stay 400', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const realStart = ws.startRun;
    ws.startRun = async () => { throw Object.assign(new Error('ws_not_open'), { code: 'ws_not_open' }); };
    const startFail = await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(startFail).toEqual({ status: null, body: { error: 'ws_not_open' } });
    ws.startRun = async () => { throw Object.assign(new Error('refused'), { code: 'standing' }); };
    const startRefused = await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(startRefused.status).toBe(400);
    expect(startRefused.body.error).toBe('standing');
    ws.startRun = realStart;

    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    const realCommit = ws.commitEpoch;
    ws.commitEpoch = async () => { throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' }); };
    const batchFail = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 300, count: 300, act: 1,
      turns: encodeTurns(turns(300)), patch: { base: 'h', ops: [] }, hash: 'h', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(batchFail).toEqual({ status: null, body: { error: 'ws_timeout' } });
    ws.commitEpoch = realCommit;

    const realFinish = ws.finishRun;
    ws.finishRun = async () => { throw Object.assign(new Error('offline'), { code: 'offline' }); };
    const endFail = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(endFail).toEqual({ status: null, body: { error: 'offline' } });
    ws.finishRun = realFinish;
    const endOk = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(endOk.status).toBe(200);
  });

  test('/end after reload recovers without module state using payload.run', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const res = await transport.call('POST', '/v1/run/hardcore/end', { run: 'recovered-run' });
    expect(res.status).toBe(200);
    expect((res.body as any).version).toBe(42);
    expect(ws.finishes).toHaveLength(1);
    expect(ws.finishes[0]).toMatchObject({ endReason: 'quit', summary: {}, opts: { runId: 'recovered-run' } });
  });

  test('/end surfaces finish failure and retries cleanly', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    const pending = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 10, count: 10, act: 1,
      turns: encodeTurns(turns(10)), patch: { base: 'h', ops: [{ path: ['gold'], value: 12 }] },
      hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(pending.status).toBe(200);
    const realFinish = ws.finishRun;
    ws.finishRun = async () => { throw Object.assign(new Error('offline'), { code: 'offline' }); };
    const failed = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(failed.status).toBeNull();
    expect(failed.body.error).toBe('offline');
    expect(ws.finishes).toHaveLength(0);
    ws.finishRun = realFinish;
    const ok = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(ok.status).toBe(200);
    expect(ws.epochs).toHaveLength(1);
    expect(ws.epochs[0]).toMatchObject({ tickStart: 0, tickEnd: 10 });
    expect(ws.finishes).toHaveLength(1);
  });

  test('claimedSummary uses real Terror ladder progress for tier delta', async () => {
    const save = (best: number, gold: number) => ({
      version: 1,
      gold,
      heroes: {
        amazon: {
          run: { run: { xp: 0, level: 1 } },
          kept: { run: { xp: 0, level: 1 } },
        },
      },
      terror: { amazon: { open: best, best, cleared: 0 } },
      inventoryByClass: { amazon: [] },
    });
    const ws = fakeWs({ save: save(1, 10) });
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 1, data: 'd' });
    const end = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 1, count: 1, act: 1, end: 'won',
      turns: encodeTurns(turns(1)),
      patch: {
        base: 'h',
        ops: [
          { path: ['gold'], value: 17 },
          { path: ['terror', 'amazon', 'best'], value: 4 },
          { path: ['terror', 'amazon', 'open'], value: 4 },
        ],
      },
      hash: 'h', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(end.status).toBe(200);
    expect(ws.finishes[0].summary).toMatchObject({ gold: 7, tier: 3, xp: 0, level: 0 });
  });

  test('offer seeds retry the same sequence idempotently and only advance on success', async () => {
    const ws = fakeWs();
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(ws.offers[0]).toMatchObject({ seq: 0, tick: 0 });
    ws.setOfferFailures(1, 'ws_timeout');
    const seed = await requestWsOfferSeed({ runId: 'r1', tick: 0, turnsHash: 'h' });
    expect(seed).toBe(101);
    const retried = ws.offers.filter((o) => o.seq === 1);
    expect(retried).toHaveLength(2);
    expect(retried[0].tick).toBe(0);
    expect(retried[1].tick).toBe(0);
    ws.setOfferFailures(9, 'ws_closed');
    await expect(requestWsOfferSeed({ runId: 'r1', tick: 0, turnsHash: 'h' })).rejects.toThrow();
    ws.setOfferFailures(0);
    const next = await requestWsOfferSeed({ runId: 'r1', tick: 0, turnsHash: 'h' });
    expect(next).toBe(102);
    expect(ws.offers.filter((o) => o.seq === 2).every((o) => o.tick === 0)).toBe(true);
  });

  test('start forwards version/hash/key and returns 409 differs with server save on mismatch', async () => {
    const ws = fakeWs();
    let got: any = null;
    ws.startRun = (async (ask: any) => {
      got = ask;
      return { type: 'run_start_differs', save: { version: 1, gold: 99 }, version: 7 };
    }) as any;
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const res = await transport.call('POST', '/v1/run/softcore/start', {
      cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd',
      version: 3, hash: 'abc', key: 'k1',
    });
    expect(got).toMatchObject({ version: 3, hash: 'abc', key: 'k1' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'differs', save: { version: 1, gold: 99 }, version: 7 });
  });

  test('start is blocked with 426 and reload prompt when the build gate mismatches', async () => {
    const ws = fakeWs();
    let started = 0;
    const original = ws.startRun.bind(ws);
    ws.startRun = (async (ask: any) => {
      started += 1;
      return original(ask);
    }) as any;
    (globalThis as any).d2app = { wsRun: ws };
    const notified: unknown[] = [];
    (globalThis as any).__d2sCheckBuildMatch = async () => ({
      ok: true, mismatch: true, served: { build: 'build-new', lockId: 'lock-new' },
    });
    (globalThis as any).__d2sNotifyBuildMismatch = async (served: unknown) => {
      notified.push(served);
    };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const res = await transport.call('POST', '/v1/run/softcore/start', {
      cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd',
    });
    expect(res.status).toBe(426);
    expect(res.body).toMatchObject({ error: 'build_mismatch', build: 'build-new' });
    expect(started).toBe(0);
    expect(notified).toEqual([{ build: 'build-new', lockId: 'lock-new' }]);
  });

  test('start passes through when the build gate matches', async () => {
    const ws = fakeWs();
    let started = 0;
    const original = ws.startRun.bind(ws);
    ws.startRun = (async (ask: any) => {
      started += 1;
      return original(ask);
    }) as any;
    (globalThis as any).d2app = { wsRun: ws };
    (globalThis as any).__d2sCheckBuildMatch = async () => ({ ok: true, mismatch: false });
    (globalThis as any).__d2sNotifyBuildMismatch = async () => {};
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const res = await transport.call('POST', '/v1/run/softcore/start', {
      cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd',
    });
    expect(res.status).toBe(200);
    expect(started).toBe(1);
  });

  test('WS build_old refusal maps to 426 and notifies the reload prompt', async () => {
    const ws = fakeWs();
    ws.startRun = (async () => {
      throw Object.assign(new Error('build_old'), { code: 'build_old' });
    }) as any;
    (globalThis as any).d2app = { wsRun: ws };
    let notified = 0;
    (globalThis as any).__d2sNotifyBuildMismatch = async () => {
      notified += 1;
    };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    const res = await transport.call('POST', '/v1/run/softcore/start', {
      cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd',
    });
    expect(res.status).toBe(426);
    expect(res.body).toMatchObject({ error: 'build_old' });
    expect(notified).toBe(1);
  });

  test('mid-run equip/sell while paused flushes zero-span patch without pauseEnd, advances version monotonically, and preserves inventory', async () => {
    const startSave = freshSave(false, 0);
    const oldGloves: Item = {
      id: 'glovesold0000001',
      base: 'Leather Gloves',
      type: 'gloves',
      rarity: 'normal',
      name: 'Leather Gloves',
      level: 1,
      mods: [],
    };
    const lootGloves: Item = {
      id: 'glovesloot000002',
      base: 'Heavy Gloves',
      type: 'gloves',
      rarity: 'magic',
      name: 'Heavy Gloves',
      level: 3,
      mods: [],
    };
    startSave.equippedByClass.amazon = { gloves: structuredClone(oldGloves) };
    startSave.inventoryByClass.amazon = [
      { ...structuredClone(oldGloves), id: 'glovesbag0000003', at: { x: 0, y: 0 } },
    ];
    let serverVersion = 26;
    let serverInRunSave: Save = structuredClone(startSave);

    const epochs: any[] = [];
    const pauseStarts: any[] = [];
    const pauseEnds: any[] = [];
    const finishes: any[] = [];
    const actionRequests: any[] = [];
    const ws = {
      async startRun() {
        return {
          type: 'run_start_ack',
          runId: 'r-mid-equip',
          save: structuredClone(startSave),
          saveVersion: serverVersion,
          saveRev: 0,
          seed0: 7,
          epochTicks: 300,
          pauseBudgetMs: 600_000,
        };
      },
      async requestOfferSeed(msg: any) {
        return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 + msg.seq };
      },
      async commitEpoch(msg: any) {
        epochs.push(msg);
        for (const cp of msg.checkpoints ?? []) {
          for (const seg of cp.segments ?? []) {
            if (Array.isArray(seg.patch?.ops) && seg.patch.ops.length > 0) {
              const patched = applyPatch(serverInRunSave, seg.patch.ops);
              if (patched.ok) serverInRunSave = patched.save as Save;
            }
          }
        }
        return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: serverVersion };
      },
      async pauseStart(reason: string, runId: string) {
        pauseStarts.push({ reason, runId });
        return { paused: true };
      },
      async pauseEnd(runId: string) {
        pauseEnds.push({ runId });
        return { paused: false };
      },
      async finishRun(endReason: string, summary: any, opts: any) {
        finishes.push({ endReason, summary, opts });
        return { type: 'run_queued', runId: opts.runId, saveVersion: serverVersion + 1, saveRev: 1 };
      },
    };
    (globalThis as any).d2app = { wsRun: ws };

    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      actionRequests.push(parsed);
      expect(parsed.base).toBe(serverVersion);
      expect(parsed.run).toBe('r-mid-equip');
      // Verify the server already received the zero-span patch with looted gloves before /actions runs!
      if (actionRequests.length === 1) {
        expect(serverInRunSave.inventoryByClass.amazon!.some((i) => i.id === lootGloves.id)).toBe(true);
      } else {
        expect(serverInRunSave.equippedByClass.amazon!.gloves?.id).toBe(lootGloves.id);
      }
      const applied: { seed: number; stamp: number }[] = [];
      for (const action of parsed.actions) {
        const seed = 0;
        const stamp = 1000 + applied.length;
        const result = apply(serverInRunSave, { ...action, seed, stamp });
        if (!result.ok) throw new Error(`server refused ${String(action.kind)}: ${result.error}`);
        serverInRunSave = result.save;
        applied.push({ seed, stamp });
      }
      serverVersion += 1;
      const hash = await textHash(stableJson(serverInRunSave));
      return {
        status: 200,
        ok: true,
        text: async () => JSON.stringify({ version: serverVersion, applied, hash }),
      } as Response;
    }) as typeof fetch;

    try {
      const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
      const client = new OnlineClient(transport);
      const saveCopy: Save = structuredClone(startSave);
      const sync = new OnlineSync(client, 'softcore', saveCopy, 26, {
        reset: () => {},
        changed: () => {},
        trouble: () => {},
      });
      const ticket = await OnlineRun.ticket(client, sync, {
        cls: 'amazon',
        kind: 'run',
        difficulty: 'normal',
        tier: 0,
        data: 'd',
      });
      expect('run' in ticket).toBe(true);
      if (!('run' in ticket)) return;

      const ended: unknown[] = [];
      const run = new OnlineRun(ticket, client, sync, {
        ended: (e) => ended.push(e),
        trouble: () => {},
      });
      // Pause the run (simulating opening inventory/shop mid-run).
      run.stop('pause');
      await new Promise((r) => setTimeout(r, 0));
      // Queue pauseStart manually via private chain or begin-style stop: trigger pauseStart via run.begin() + flush.
      run.begin();
      await new Promise((r) => setTimeout(r, 20));
      const pauseEndsBefore = pauseEnds.length;
      expect(pauseStarts.length).toBeGreaterThanOrEqual(1);

      // Loot an item during the run while paused.
      stow(saveCopy.inventoryByClass.amazon!, [structuredClone(lootGloves)], INVENTORY);

      // Equip the newly looted item via OnlineSync.
      const equipRes = sync.act({ kind: 'equip', cls: 'amazon', owner: HERO, item: lootGloves.id, stash: false });
      expect(equipRes.ok).toBe(true);
      await sync.flush();

      // Zero-span patch epoch_commit flushed BEFORE /actions without calling pauseEnd!
      expect(pauseEnds.length).toBe(pauseEndsBefore);
      expect(actionRequests).toHaveLength(1);
      expect(epochs.some((e) => e.tickStart === 0 && e.tickEnd === 0 && e.checkpoints[0].segments.at(-1).patch.ops.length > 0)).toBe(true);
      expect(sync.version).toBe(27);
      expect(sync.held).toBe(27);
      expect(saveCopy.equippedByClass.amazon!.gloves?.id).toBe(lootGloves.id);

      // Subsequent idle batch must preserve version 27 (not roll back to 26) and keep pause intact.
      await run.send();
      expect(sync.version).toBe(27);
      expect(sync.held).toBe(27);
      expect(pauseEnds.length).toBe(pauseEndsBefore);

      // Sell the unequipped old gloves via OnlineSync while still paused.
      const sellRes = sync.act({ kind: 'sell', cls: 'amazon', item: oldGloves.id });
      expect(sellRes.ok).toBe(true);
      await sync.flush();
      expect(actionRequests).toHaveLength(2);
      expect(actionRequests[1].base).toBe(27);
      expect(sync.version).toBe(28);
      expect(saveCopy.equippedByClass.amazon!.gloves?.id).toBe(lootGloves.id);
      expect(saveCopy.inventoryByClass.amazon!.some((i) => i.id === oldGloves.id)).toBe(false);

      // Finish run and verify claimedSummary reflects the equipped looted gloves and updated gold.
      await run.finish('quit');
      expect(ended).toHaveLength(1);
      expect(finishes).toHaveLength(1);
      expect(finishes[0].summary.items.some((it: any) => it.id === lootGloves.id)).toBe(true);
      expect(finishes[0].summary.gold).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test('mid-run rogue pickUp + wear with hirelingDoll ActionEnv keeps the next epoch patch base on the server hash and a later action succeeds', async () => {
    const head: Item = { id: 'roguehead0000001', base: 'Cap', type: 'head', rarity: 'normal', name: 'Cap', level: 1, mods: [] };
    const axe: Item = { id: 'handaxe000000002', base: 'Hand Axe', type: 'weapon', rarity: 'normal', name: 'Hand Axe', level: 1, mods: [] };
    const startSave = freshSave(false, 0);
    startSave.inventoryByClass.barbarian = [];
    stow(startSave.inventoryByClass.barbarian, [structuredClone(head), structuredClone(axe)], INVENTORY);
    const placedHead = startSave.inventoryByClass.barbarian.find((it) => it.id === head.id)!;
    startSave.mercs = { barbarian: { active: 'rogue', hired: { rogue: { name: 0, picks: [], worn: {} } } } } as unknown as Save['mercs'];

    const ENV = hirelingEnv();
    let serverVersion = 10;
    let serverSave: Save = structuredClone(startSave);
    let serverHash = await textHash(stableJson(serverSave));
    const actionRequests: any[] = [];
    const loadRequests: string[] = [];
    const epochs: any[] = [];
    let seed = 200;
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      const path = String(url);
      if ((init?.method ?? 'GET') === 'GET' && path.includes('/v1/save/softcore')) {
        loadRequests.push(path);
        return reply(200, { version: serverVersion, save: serverSave, hash: serverHash, redrafts: {} });
      }
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      actionRequests.push(parsed);
      expect(parsed.base).toBe(serverVersion);
      expect(parsed.run).toBe('r-merc-wear');
      const applied: { seed: number; stamp: number }[] = [];
      for (const action of parsed.actions) {
        const stamp = 3000 + applied.length;
        const result = apply(serverSave, { ...action, seed, stamp }, ENV);
        if (!result.ok) throw new Error(`server refused ${String(action.kind)}: ${result.error}`);
        serverSave = result.save;
        applied.push({ seed, stamp });
        seed += 1;
      }
      serverVersion += 1;
      serverHash = await textHash(stableJson(serverSave));
      return reply(200, { version: serverVersion, applied, hash: serverHash });
    }) as typeof fetch;

    try {
      const ws = {
        async startRun() {
          return {
            type: 'run_start_ack', runId: 'r-merc-wear', save: structuredClone(startSave), saveVersion: serverVersion,
            saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000,
          };
        },
        async requestOfferSeed(msg: any) {
          return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 + msg.seq };
        },
        async commitEpoch(msg: any) {
          epochs.push(msg);
          for (const cp of msg.checkpoints ?? []) {
            for (const seg of cp.segments ?? []) {
              if (Array.isArray(seg.patch?.ops) && seg.patch.ops.length > 0) {
                const patched = applyPatch(serverSave, seg.patch.ops);
                if (patched.ok) serverSave = patched.save as Save;
              }
            }
          }
          return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: serverVersion };
        },
      };
      (globalThis as any).d2app = { wsRun: ws };
      const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
      const client = new OnlineClient(transport);
      const saveCopy: Save = structuredClone(startSave);
      const sync = new OnlineSync(client, 'softcore', saveCopy, serverVersion, {
        reset: () => {},
        changed: () => {},
        trouble: () => {},
      });
      const ticket = await OnlineRun.ticket(client, sync, { cls: 'barbarian', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
      expect('run' in ticket).toBe(true);
      if (!('run' in ticket)) return;
      const run = new OnlineRun(ticket, client, sync, { ended: () => {}, trouble: () => {} });

      const picked = sync.act({ kind: 'pickUp', cls: 'barbarian', item: head.id, from: { grid: 'inventory', x: placedHead.at!.x, y: placedHead.at!.y } }, ENV);
      expect(picked.ok).toBe(true);
      const worn = sync.act({ kind: 'wear', cls: 'barbarian', owner: 'rogue', slot: 'head' }, ENV);
      expect(worn.ok).toBe(true);
      await sync.flush();
      expect(serverSave.mercs?.barbarian?.hired.rogue?.worn?.head?.id).toBe(head.id);
      const wearHash = await textHash(stableJson(serverSave));
      expect(wearHash).toBe(serverHash);
      expect(loadRequests).toHaveLength(0);

      run.turn({ move: { x: 0.5, y: 0.5 } } as any);
      await run.send();
      expect(epochs).toHaveLength(1);
      expect(epochs[0].checkpoints[0].segments.at(-1).patch.base).toBe(wearHash);
      expect(loadRequests).toHaveLength(0);

      const equipped = sync.act({ kind: 'equip', cls: 'barbarian', owner: HERO, item: axe.id, stash: false }, ENV);
      expect(equipped.ok).toBe(true);
      await sync.flush();
      expect(actionRequests).toHaveLength(2);
      expect(serverSave.equippedByClass.barbarian?.weapon?.id).toBe(axe.id);
      expect(loadRequests).toHaveLength(0);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test('OnlineRun self-heals confirmed via GET ?run= on a server hash mismatch and leaves sync.save untouched', async () => {
    const sword: Item = { id: 'swordup00000001', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 1, mods: [] };
    const startSave = freshSave(false, 0);
    startSave.inventoryByClass.amazon = [];
    stow(startSave.inventoryByClass.amazon, [structuredClone(sword)], INVENTORY);
    const placed = startSave.inventoryByClass.amazon.find((it) => it.id === sword.id)!;
    const goldAtStart = startSave.gold;

    let serverVersion = 20;
    let serverSave: Save = structuredClone(startSave);
    let serverHash = await textHash(stableJson(serverSave));
    const loads: string[] = [];
    const epochs: any[] = [];
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      const path = String(url);
      if ((init?.method ?? 'GET') === 'GET') {
        loads.push(path);
        expect(path).toContain('/v1/save/softcore?run=r-drift');
        return reply(200, { version: serverVersion, save: serverSave, hash: serverHash, redrafts: {} });
      }
      const parsed = JSON.parse(String(init?.body ?? '{}'));
      const applied: { seed: number; stamp: number }[] = [];
      let seed = 400;
      for (const action of parsed.actions) {
        const stamp = 5000 + applied.length;
        const result = apply(serverSave, { ...action, seed, stamp });
        if (!result.ok) throw new Error(`server refused ${String(action.kind)}: ${result.error}`);
        serverSave = result.save;
        applied.push({ seed, stamp });
        seed += 1;
      }
      // Server-side change not on the device copy: the next local check must self-heal `confirmed`.
      serverSave.gold += 7;
      serverVersion += 1;
      serverHash = await textHash(stableJson(serverSave));
      return reply(200, { version: serverVersion, applied, hash: serverHash });
    }) as typeof fetch;

    try {
      const ws = {
        async startRun() {
          return {
            type: 'run_start_ack', runId: 'r-drift', save: structuredClone(startSave), saveVersion: serverVersion,
            saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000,
          };
        },
        async requestOfferSeed(msg: any) {
          return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 + msg.seq };
        },
        async commitEpoch(msg: any) {
          epochs.push(msg);
          for (const cp of msg.checkpoints ?? []) {
            for (const seg of cp.segments ?? []) {
              if (Array.isArray(seg.patch?.ops) && seg.patch.ops.length > 0) {
                const patched = applyPatch(serverSave, seg.patch.ops);
                if (patched.ok) serverSave = patched.save as Save;
              }
            }
          }
          return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: serverVersion };
        },
      };
      (globalThis as any).d2app = { wsRun: ws };
      const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
      const client = new OnlineClient(transport);
      const saveCopy: Save = structuredClone(startSave);
      const sync = new OnlineSync(client, 'softcore', saveCopy, serverVersion, {
        reset: () => {},
        changed: () => {},
        trouble: () => {},
      });
      const ticket = await OnlineRun.ticket(client, sync, { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
      expect('run' in ticket).toBe(true);
      if (!('run' in ticket)) return;
      const run = new OnlineRun(ticket, client, sync, { ended: () => {}, trouble: () => {} });

      const equipped = sync.act({ kind: 'equip', cls: 'amazon', owner: HERO, item: placed.id, stash: false });
      expect(equipped.ok).toBe(true);
      await sync.flush();
      const localBeforeHeal = stableJson(sync.save);
      expect(sync.save.gold).toBe(goldAtStart);
      expect(serverSave.gold).toBe(goldAtStart + 7);

      run.turn({ move: { x: 0.5, y: 0.5 } } as any);
      await run.send();
      expect(loads).toHaveLength(1);
      expect(loads[0]).toContain('/v1/save/softcore?run=r-drift');
      expect(epochs).toHaveLength(1);
      expect(epochs[0].checkpoints[0].segments.at(-1).patch.base).toBe(serverHash);
      expect(stableJson(sync.save)).toBe(localBeforeHeal);
      expect(sync.save.gold).toBe(goldAtStart);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test("reload during an open run sends ?run= and keeps sync.save on 409 run_state_mismatch", async () => {
    const save = freshSave(false, 0);
    save.gold = 123;
    const snapshot = stableJson(save);
    const loads: string[] = [];
    let resets = 0;
    const trouble: string[] = [];
    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (url: unknown) => {
      loads.push(String(url));
      return reply(409, { error: 'run_state_mismatch' });
    }) as typeof fetch;
    try {
      const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
      const client = new OnlineClient(transport);
      const sync = new OnlineSync(client, 'softcore', save, 5, {
        reset: () => { resets += 1; },
        changed: () => {},
        trouble: (why) => { trouble.push(why); },
      });
      const ticket = {
        run: 'r-open-reload', cls: 'amazon', kind: 'run', mode: 'softcore', difficulty: 'normal', tier: 0,
        seed: 7, act: { n: 1, seed: 7 }, now: 1000, build: 'dev', data: 'd', every: 10_000, silence: 60_000,
        pause: 600_000, chain: '',
      } as const;
      new OnlineRun(ticket as never, client, sync, { ended: () => {}, trouble: () => {} });

      await sync.reload('refused', true);
      expect(loads).toHaveLength(1);
      expect(loads[0]).toContain('/v1/save/softcore?run=r-open-reload');
      expect(stableJson(sync.save)).toBe(snapshot);
      expect(sync.save.gold).toBe(123);
      expect(resets).toBe(0);
      expect(trouble).toEqual([]);
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  test('desktopTransport updates wsRunState version and save on POST /v1/save/:mode/actions', async () => {
    const startSave = freshSave(false, 0);
    const bagItem: Item = {
      id: 'itemdesktop00001',
      base: 'Short Sword',
      type: 'weapon',
      rarity: 'normal',
      name: 'Short Sword',
      level: 3,
      mods: [],
      at: { x: 0, y: 0 },
    };
    startSave.inventoryByClass.amazon = [structuredClone(bagItem)];
    const finishes: any[] = [];
    const ws = {
      async startRun() {
        return {
          type: 'run_start_ack',
          runId: 'r-desktop',
          save: structuredClone(startSave),
          saveVersion: 10,
          seed0: 7,
          pauseBudgetMs: 600_000,
        };
      },
      async requestOfferSeed(msg: any) { return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 }; },
      async commitEpoch(msg: any) { return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 }; },
      async finishRun(endReason: string, summary: any, opts: any) {
        finishes.push({ endReason, summary, opts });
        return { type: 'run_queued', runId: opts.runId, saveVersion: 12 };
      },
    };
    (globalThis as any).d2app = {
      wsRun: ws,
      async online(_base: string, _build: string, method: string, path: string) {
        expect(method).toBe('POST');
        expect(path).toBe('/v1/save/softcore/actions');
        return {
          status: 200,
          body: JSON.stringify({ version: 11, applied: [{ seed: 0, stamp: 1234 }], hash: 'h11' }),
        };
      },
    };
    const transport = desktopTransport('https://d2s.smurfiez.com', 'dev');
    expect(transport).not.toBeNull();
    const start = await transport!.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect(start.status).toBe(200);

    const act = await transport!.call('POST', '/v1/save/softcore/actions', {
      base: 10,
      run: 'r-desktop',
      actions: [{ kind: 'sell', cls: 'amazon', item: bagItem.id }],
    });
    expect(act.status).toBe(200);

    // Idle batch must report bumped version 11.
    const idle = await transport!.call('POST', '/v1/run/softcore/batch', {
      run: 'r-desktop', n: 1, prev: '', ticks: 0, count: 0, act: 1, turns: '', patch: { base: 'h10', ops: [] }, hash: 'h11', builtOn: 11, sum: 1, log: null, events: [],
    });
    expect(idle.status).toBe(200);
    expect(idle.body.version).toBe(11);

    // Finish run: wsRunState.save has the sell applied via noteWsRunActions, so gold delta > 0.
    const end = await transport!.call('POST', '/v1/run/softcore/end', { run: 'r-desktop' });
    expect(end.status).toBe(200);
    expect(finishes[0].summary.gold).toBeGreaterThan(0);
  });

  test('rate_limited and failed keepalive sendNow return status null without skipping epochIdx', async () => {
    const ws = fakeWs();
    let sendNowResult = false;
    (ws as any).sendNow = () => sendNowResult;
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });

    // Failed keepalive sendNow must return transient status null and NOT advance epochIdx/ticks.
    const dropped = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 60, count: 60, act: 1,
      turns: encodeTurns(turns(60, 0)), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    }, true);
    expect(dropped).toEqual({ status: null, body: { error: 'ws_not_open' } });
    expect(ws.epochs).toHaveLength(0);

    // Rate-limited epoch_commit maps to status null (retryable) without firing an immediate 0ms duplicate retry.
    const realCommit = ws.commitEpoch;
    let rateLimitedCalls = 0;
    ws.commitEpoch = async () => {
      rateLimitedCalls += 1;
      throw Object.assign(new Error('rate_limited'), { code: 'rate_limited' });
    };
    const limited = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 60, count: 60, act: 1,
      turns: encodeTurns(turns(60, 0)), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(limited).toEqual({ status: null, body: { error: 'rate_limited' } });
    expect(rateLimitedCalls).toBe(1);
    ws.commitEpoch = realCommit;

    // Subsequent normal send starts cleanly at epochIdx 0, tickStart 0.
    const ok = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 1, prev: 'c0', ticks: 60, count: 60, act: 1,
      turns: encodeTurns(turns(60, 0)), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(ok.status).toBe(200);
    expect(ws.epochs).toHaveLength(1);
    expect(ws.epochs[0]).toMatchObject({ epochIdx: 0, tickStart: 0, tickEnd: 60 });

    // Failed keepalive sendNow('run_finish') must return status null and keep wsRunState alive instead of synthesizing 200 ended.
    sendNowResult = false;
    const droppedEnd = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 2, prev: 'c0', ticks: 60, count: 0, act: 1, end: 'quit',
      turns: '', patch: { base: 'h1', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    }, true);
    expect(droppedEnd).toEqual({ status: null, body: { error: 'ws_not_open' } });
    const droppedQuit = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' }, true);
    expect(droppedQuit).toEqual({ status: null, body: { error: 'ws_not_open' } });
    // Normal finish still succeeds afterwards because wsRunState was preserved.
    const realEnd = await transport.call('POST', '/v1/run/softcore/end', { run: 'r1' });
    expect(realEnd.status).toBe(200);
  });

  test('consecutive partial-epoch timeouts retain all partial boundaries across multi-retry batches', async () => {
    const committed = new Map<number, { tickStart: number; tickEnd: number; turnsHash: string }>();
    let dropAckOnIdx: number | null = 0;
    const ws = {
      async startRun() {
        return { type: 'run_start_ack', runId: 'r-multi-partial', save: initialSave(), saveVersion: 1, saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
      },
      async requestOfferSeed(msg: any) { return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 }; },
      async commitEpoch(msg: any) {
        const existing = committed.get(msg.epochIdx);
        if (existing) {
          if (existing.tickStart !== msg.tickStart || existing.tickEnd !== msg.tickEnd || existing.turnsHash !== msg.turnsHash) {
            throw Object.assign(new Error('epoch_conflict'), { code: 'epoch_conflict' });
          }
          if (dropAckOnIdx === msg.epochIdx) {
            throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
          }
          return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
        }
        committed.set(msg.epochIdx, { tickStart: msg.tickStart, tickEnd: msg.tickEnd, turnsHash: msg.turnsHash });
        if (dropAckOnIdx === msg.epochIdx) {
          throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
        }
        return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
      },
      async finishRun(_end: string, _summary: any, opts: any) { return { type: 'run_queued', runId: opts.runId, saveVersion: 2, saveRev: 1 }; },
    };
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });

    // Attempt 1: epoch 0 (30 ticks) commits on server but ack times out.
    const a1 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r-multi-partial', n: 1, prev: 'c0', ticks: 30, count: 30, act: 1,
      turns: encodeTurns(turns(30, 0)), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(a1).toEqual({ status: null, body: { error: 'ws_timeout' } });

    // Attempt 2: 150 turns total -> epoch 0 (30) replays idempotently, epoch 1 (120) commits on server but ack times out.
    dropAckOnIdx = 1;
    const a2 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r-multi-partial', n: 1, prev: 'c0', ticks: 150, count: 150, act: 1,
      turns: encodeTurns(turns(150, 0)), patch: { base: 'h', ops: [] }, hash: 'h2', builtOn: 1, sum: 2, log: null, events: [],
    });
    expect(a2).toEqual({ status: null, body: { error: 'ws_timeout' } });

    // Attempt 3: 200 turns total -> must replay epoch 0 (0->30), epoch 1 (30->150), and commit epoch 2 (150->200) cleanly!
    dropAckOnIdx = null;
    const a3 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r-multi-partial', n: 1, prev: 'c0', ticks: 200, count: 200, act: 1,
      turns: encodeTurns(turns(200, 0)), patch: { base: 'h', ops: [] }, hash: 'h3', builtOn: 1, sum: 3, log: null, events: [],
    });
    expect(a3.status).toBe(200);
    expect(committed.get(0)).toMatchObject({ tickStart: 0, tickEnd: 30 });
    expect(committed.get(1)).toMatchObject({ tickStart: 30, tickEnd: 150 });
    expect(committed.get(2)).toMatchObject({ tickStart: 150, tickEnd: 200 });
  });

  test('partial-epoch timeout replays the exact lost epoch boundary before newer turns to avoid epoch_conflict', async () => {
    const committed = new Map<number, { tickStart: number; tickEnd: number; turnsHash: string }>();
    const sent: any[] = [];
    let dropAckOnIdx: number | null = 1;
    const ws = {
      async startRun() {
        return { type: 'run_start_ack', runId: 'r-partial', save: initialSave(), saveVersion: 1, saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
      },
      async requestOfferSeed(msg: any) { return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 }; },
      async commitEpoch(msg: any) {
        sent.push(msg);
        const existing = committed.get(msg.epochIdx);
        if (existing) {
          if (existing.tickStart !== msg.tickStart || existing.tickEnd !== msg.tickEnd || existing.turnsHash !== msg.turnsHash) {
            throw Object.assign(new Error('epoch_conflict'), { code: 'epoch_conflict' });
          }
          if (dropAckOnIdx === msg.epochIdx) {
            throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
          }
          return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
        }
        committed.set(msg.epochIdx, { tickStart: msg.tickStart, tickEnd: msg.tickEnd, turnsHash: msg.turnsHash });
        if (dropAckOnIdx === msg.epochIdx) {
          // Simulate server committing the 30-tick partial epoch while the ack is lost on mobile (both attempts time out).
          throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
        }
        return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
      },
      async finishRun(_end: string, _summary: any, opts: any) { return { type: 'run_queued', runId: opts.runId, saveVersion: 2, saveRev: 1 }; },
    };
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('http://127.0.0.1:8787', 'dev', 'localhost');
    await transport.call('POST', '/v1/run/softcore/start', { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });

    // Batch 1 has 330 turns: epoch 0 (300) commits, epoch 1 (30) commits on server but ack times out.
    const t330 = turns(330, 0);
    const first = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r-partial', n: 1, prev: 'c0', ticks: 330, count: 330, act: 1,
      turns: encodeTurns(t330), patch: { base: 'h', ops: [] }, hash: 'h1', builtOn: 1, sum: 1, log: null, events: [],
    });
    expect(first).toEqual({ status: null, body: { error: 'ws_timeout' } });

    // Client kept playing: retry batch now carries 450 turns (original 330 + 120 new).
    dropAckOnIdx = null;
    const t450 = turns(450, 0);
    const retry = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r-partial', n: 1, prev: 'c0', ticks: 450, count: 450, act: 1,
      turns: encodeTurns(t450), patch: { base: 'h', ops: [] }, hash: 'h2', builtOn: 1, sum: 2, log: null, events: [],
    });
    expect(retry.status).toBe(200);
    expect(committed.get(0)).toMatchObject({ tickStart: 0, tickEnd: 300 });
    expect(committed.get(1)).toMatchObject({ tickStart: 300, tickEnd: 330 });
    expect(committed.get(2)).toMatchObject({ tickStart: 330, tickEnd: 450 });
  });

  test('OnlineRun awaits in-flight pauseStart and recovers from run_paused instead of calling giveUp', async () => {
    let serverPaused = false;
    let releasePauseStart!: () => void;
    let notifyPauseStartEntered!: () => void;
    const pauseStartEntered = new Promise<void>((resolve) => { notifyPauseStartEntered = resolve; });
    let failFirstPauseEnd = true;
    let pauseEndCalls = 0;
    const epochs: any[] = [];
    const ws = {
      async startRun() {
        return { type: 'run_start_ack', runId: 'r-pause-race', save: freshSave(false, 0), saveVersion: 1, saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
      },
      async requestOfferSeed(msg: any) { return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 }; },
      async pauseStart() {
        notifyPauseStartEntered();
        await new Promise<void>((resolve) => { releasePauseStart = resolve; });
        serverPaused = true;
        return { type: 'pause_ack', paused: true };
      },
      async pauseEnd() {
        pauseEndCalls += 1;
        if (failFirstPauseEnd) {
          failFirstPauseEnd = false;
          throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' });
        }
        serverPaused = false;
        return { type: 'pause_ack', paused: false };
      },
      async commitEpoch(msg: any) {
        if (serverPaused) throw Object.assign(new Error('run_paused'), { code: 'run_paused' });
        epochs.push(msg);
        return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
      },
      async finishRun(_end: string, _summary: any, opts: any) { return { type: 'run_queued', runId: opts.runId, saveVersion: 2, saveRev: 1 }; },
    };
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
    const client = new OnlineClient(transport);
    const save = freshSave(false, 0);
    const sync = new OnlineSync(client, 'softcore', save, 1, { reset: () => {}, changed: () => {}, trouble: () => {} });
    const ticket = await OnlineRun.ticket(client, sync, { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect('run' in ticket).toBe(true);
    if (!('run' in ticket)) return;
    const ended: unknown[] = [];
    const run = new OnlineRun(ticket, client, sync, { ended: (e) => ended.push(e), trouble: () => {} });

    // Transition out of initial 'load' stop into play, then trigger stop('pause') so pauseStart enters flight.
    run.stop(null);
    run.stop('pause');
    await pauseStartEntered;
    // Now turn arrives and send() starts while pauseStart is still in flight; then pauseStart resolves.
    run.turn({ move: { x: 0.5, y: 0 } } as any);
    const sendPromise = run.send();
    releasePauseStart();
    await sendPromise;

    // First pauseEnd timed out -> server remained paused -> epoch_commit got run_paused -> recovered via unanswered() + retry pauseEnd (NOT giveUp!).
    expect(ended).toHaveLength(0);
    expect(run.over).toBeNull();
    expect(pauseEndCalls).toBeGreaterThanOrEqual(2);
    expect(serverPaused).toBe(false);

    // Next send commits cleanly.
    await run.send();
    expect(ended).toHaveLength(0);
    expect(epochs).toHaveLength(1);
    expect(epochs[0]).toMatchObject({ epochIdx: 0, tickStart: 0, tickEnd: 1 });
  });

  test('OnlineRun.requestOfferSeed recovers from run_paused when serverPaused was false', async () => {
    let serverPaused = true;
    let pauseEndCalls = 0;
    const ws = {
      async startRun() {
        return { type: 'run_start_ack', runId: 'r-offer-pause', save: freshSave(false, 0), saveVersion: 1, saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
      },
      async requestOfferSeed(msg: any) {
        if (msg.seq === 0) return { type: 'offer_seed', runId: msg.runId, seq: 0, seed: 100 };
        if (serverPaused) throw Object.assign(new Error('run_paused'), { code: 'run_paused' });
        return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 777 };
      },
      async pauseEnd() {
        pauseEndCalls += 1;
        serverPaused = false;
        return { type: 'pause_ack', paused: false };
      },
      async commitEpoch(msg: any) {
        return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, saveVersion: 1 };
      },
      async finishRun(_end: string, _summary: any, opts: any) { return { type: 'run_queued', runId: opts.runId, saveVersion: 2, saveRev: 1 }; },
    };
    (globalThis as any).d2app = { wsRun: ws };
    const transport = webTransport('https://d2s.smurfiez.com', 'dev', 'd2s.smurfiez.com');
    const client = new OnlineClient(transport);
    const save = freshSave(false, 0);
    const sync = new OnlineSync(client, 'softcore', save, 1, { reset: () => {}, changed: () => {}, trouble: () => {} });
    const ticket = await OnlineRun.ticket(client, sync, { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: 0, data: 'd' });
    expect('run' in ticket).toBe(true);
    if (!('run' in ticket)) return;
    const run = new OnlineRun(ticket, client, sync, { ended: () => {}, trouble: () => {} });

    const seed = await run.requestOfferSeed();
    expect(seed).toBe(777);
    expect(pauseEndCalls).toBe(1);
    expect(serverPaused).toBe(false);
  });
});
