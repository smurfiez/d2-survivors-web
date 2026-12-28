import { afterEach, describe, expect, test } from 'vitest';
import { webTransport } from '../src/game/online/api.ts';
import { encodeTurns } from '../src/game/online/run.ts';
import { readTurns, type LoggedTurn } from '../src/game/inputLog.ts';

const turns = (n: number, offset = 0): LoggedTurn[] =>
  Array.from({ length: n }, (_, i) => ({ intent: { move: { x: 0.5, y: ((i + offset) % 7) / 8 } } }));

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

function fakeWs() {
  const epochs: any[] = [];
  const offers: any[] = [];
  const finishes: any[] = [];
  let timeoutOnce = false;
  const ws = {
    epochs,
    offers,
    finishes,
    setFailNextEpoch() { timeoutOnce = true; },
    async startRun() {
      return { type: 'run_start_ack', runId: 'r1', save: initialSave(), saveRev: 0, seed0: 7, epochTicks: 300, pauseBudgetMs: 600_000 };
    },
    async requestOfferSeed(msg: any) {
      offers.push(msg);
      return { type: 'offer_seed', runId: msg.runId, seq: msg.seq, seed: 100 + msg.seq };
    },
    async commitEpoch(msg: any) {
      epochs.push(msg);
      if (timeoutOnce) { timeoutOnce = false; throw Object.assign(new Error('ws_timeout'), { code: 'ws_timeout' }); }
      return { type: 'epoch_seed', runId: msg.runId, epochIdx: msg.epochIdx, nextSeed: 50 + msg.epochIdx, ...(msg.actCompleted ? { nextActSeed: 999 } : {}) };
    },
    async finishRun(endReason: string, summary: any, opts: any) {
      finishes.push({ endReason, summary, opts });
      return { type: 'run_queued', runId: opts.runId, saveRev: 1, provisionalDepth: 1 };
    },
  };
  return ws;
}

afterEach(() => { delete (globalThis as Record<string, unknown>).d2app; });

describe('wsRun transport epoch alignment and claimed summary', () => {
  test('buffers and splits beats into fixed 300-turn epochs per act, carries segments and nextActSeed', async () => {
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
    expect(b1.body.version).toBe(2);
    expect(ws.epochs.length).toBe(0);

    const t2 = turns(200, 250);
    const b2 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 2, prev: 'c0', ticks: 450, count: 200, act: 1,
      turns: encodeTurns(t2), patch: { base: 'h', ops: [{ path: ['gold'], value: 14 }] },
      hash: 'h2', builtOn: 2, sum: 12, log: null, events: [],
    });
    expect(b2.status).toBe(200);
    expect(b2.body.version).toBe(3);
    expect(ws.epochs.length).toBe(1);
    const e0 = ws.epochs[0];
    expect(e0).toMatchObject({ epochIdx: 0, act: 1, tickStart: 0, tickEnd: 300 });
    expect(e0.actCompleted).toBeUndefined();
    const e0Turns = readTurns(Uint8Array.from(atob(e0.turnsB64), (c) => c.charCodeAt(0)), 300);
    expect(e0Turns.length).toBe(300);
    expect(e0Turns[0].intent.move.y).toBe(0);
    expect(e0Turns[249].intent.move.y).toBe(turns(250)[249].intent.move.y);
    expect(e0Turns[250].intent.move.y).toBe(turns(200, 250)[0].intent.move.y);
    expect(e0.checkpoints[0].segmented).toBe(true);
    expect(e0.checkpoints[0].segments.length).toBe(1);
    expect(e0.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 250, turnsB64: encodeTurns(t1), sum: 11 });
    expect(e0.checkpoints[0].segments[0].patch.ops).toEqual([{ path: ['gold'], value: 12 }]);

    const t3 = turns(150, 450);
    const b3 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 3, prev: 'c0', ticks: 600, count: 150, act: 1, next: true,
      turns: encodeTurns(t3), patch: { base: 'h', ops: [{ path: ['gold'], value: 18 }] },
      hash: 'h3', builtOn: 3, sum: 13, log: null, events: [],
    });
    expect(b3.status).toBe(200);
    expect((b3.body as any).next).toEqual({ n: 2, seed: 999 });
    expect(ws.epochs.length).toBe(2);
    const e1 = ws.epochs[1];
    expect(e1).toMatchObject({ epochIdx: 1, act: 1, tickStart: 300, tickEnd: 600, actCompleted: true });
    const e1Turns = readTurns(Uint8Array.from(atob(e1.turnsB64), (c) => c.charCodeAt(0)), 300);
    expect(e1Turns.length).toBe(300);
    expect(e1Turns[149].intent.move.y).toBe(turns(200, 250)[199].intent.move.y);
    expect(e1Turns[150].intent.move.y).toBe(turns(150, 450)[0].intent.move.y);
    expect(e1.checkpoints[0].segments.length).toBe(2);
    expect(e1.checkpoints[0].segments[0]).toMatchObject({ act: 1, count: 200, turnsB64: encodeTurns(t2) });
    expect(e1.checkpoints[0].segments[1]).toMatchObject({ act: 1, count: 150, turnsB64: encodeTurns(t3) });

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
    const t4 = turns(100, 600);
    const b4 = await transport.call('POST', '/v1/run/softcore/batch', {
      run: 'r1', n: 4, prev: 'c0', ticks: 700, count: 100, act: 2, end: 'quit',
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
    expect((b4.body as any).ended.reason).toBe('quit');
    expect(ws.epochs.length).toBe(3);
    const e2 = ws.epochs[2];
    expect(e2).toMatchObject({ epochIdx: 2, act: 2, tickStart: 600, tickEnd: 700, final: true });
    expect(e2.actCompleted).toBeUndefined();
    expect(ws.finishes.length).toBe(1);
    expect(ws.finishes[0].endReason).toBe('quit');
    expect(ws.finishes[0].summary).toMatchObject({ gold: 15, xp: 55, level: 2, tier: 1 });
    expect(ws.finishes[0].summary.essences).toEqual({ terror: 2 });
    const ids = (ws.finishes[0].summary.items as any[]).map((it) => it.id).sort();
    expect(ids).toEqual(['ess', 'new']);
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
    expect((res.body as any).version).toBe(2);
  });
});
