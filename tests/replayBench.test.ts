// The replay benchmark (HOR-7989, tools/replay/benchmark.ts): our own bots' Terror runs at tiers 1, 20, 40 and 60
// replayed as the service plays them, each part timed and every worker's CPU profiled, the table printed. Heavy (most
// of an hour): it plays only where this file is named alone (vite.config.ts sets D2S_BENCH), as the Windows runner's
// `file` order does, never in the full suite. Its output is the order's runner/output.txt: the table, then `BENCH {...}`.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { areaOf, bySelf, drawingByCaller } from '../tools/replay/benchmark.ts';

// bench.ts's types reach the Worker's (online/src), which this project's tsc doesn't build: loaded as replayCheckpoints.test.ts loads play.ts.
type ReplayVerdict = Record<string, unknown>;
const { verdictOf } = (await import('../tools/replay/bench.ts' as string)) as { verdictOf: (v: ReplayVerdict) => ReplayVerdict };

const run = promisify(execFile);
const extracted = ['public/d2/monster-catalog.json', 'public/d2/timings.json'].every((file) => existsSync(file));

describe("the benchmark's areas", () => {
  it('tells a frame by its function for the engine, else by its file', () => {
    expect(areaOf('(garbage collector)', '')).toBe('garbage collection');
    expect(areaOf('query', 'file:///x/src/game/grid.ts')).toBe('grid queries');
    expect(areaOf('spawnGem', 'file:///x/src/game/pickups.ts')).toBe('items and gems');
    expect(areaOf('walk', 'file:///x/src/game/enemies.ts')).toBe('AI and pathing');
    expect(areaOf('set texture', 'file:///x/node_modules/pixi.js/lib/scene/sprite/Sprite.mjs')).toBe('drawing and UI');
    expect(areaOf('stepWorld', 'file:///x/src/game/Game.ts')).toBe('simulation');
    expect(areaOf('transformSync', 'file:///x/node_modules/rolldown/dist/shared/x.mjs')).toBe('page boot');
    expect(areaOf('read', '')).toBe('node and other');
  });

  it('sums self time by area and function over profiles', () => {
    const frame = (functionName: string, url: string) => ({ functionName, url, lineNumber: 0 });
    const profile = { nodes: [{ id: 1, callFrame: frame('query', 'file:///x/src/game/grid.ts') }, { id: 2, callFrame: frame('(garbage collector)', '') }], samples: [1, 1, 2], timeDeltas: [1e6, 1e6, 5e5] };
    const self = bySelf([profile]);
    expect(self.total).toBe(2.5);
    expect(self.areas).toEqual({ 'grid queries': 2, 'garbage collection': 0.5 });
  });

  it("puts the drawing's time down to its first game caller outside the drawing (HOR-8012)", () => {
    const frame = (functionName: string, url: string) => ({ functionName, url, lineNumber: 0 });
    const pixi = 'file:///x/node_modules/pixi.js/lib/scene/container/Container.mjs';
    const profile = {
      nodes: [
        { id: 1, callFrame: frame('(root)', ''), children: [2, 6] },
        { id: 2, callFrame: frame('stepWorld', 'file:///x/src/game/Game.ts'), children: [3, 5] },
        { id: 3, callFrame: frame('updateMissiles', 'file:///x/src/game/effects.ts'), children: [4] },
        { id: 4, callFrame: frame('removeChild', pixi) },
        // Drawing called from drawing: down to the game's caller above both.
        { id: 5, callFrame: frame('updateCosmetics', 'file:///x/src/game/cosmetics.ts'), children: [7] },
        { id: 6, callFrame: frame('set texture', pixi) },
        { id: 7, callFrame: frame('set texture', pixi) },
      ],
      samples: [4, 4, 7, 5, 6, 3],
      timeDeltas: [1e6, 1e6, 1e6, 1e6, 1e6, 1e6],
    };
    expect(drawingByCaller([profile])).toEqual({
      'updateMissiles src/game/effects.ts:1': 2,
      'stepWorld src/game/Game.ts:1': 2,
      '(none) set texture node_modules/pixi.js/lib/scene/container/Container.mjs:1': 1,
    });
  });
});

describe("bench.ts's verdicts set against another play's", () => {
  it("leave out what changes from one play to the next, the worker's own measures too (HOR-8012)", () => {
    const verdict = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 5, xp: 7, ticks: 90, seconds: 1.2, bootSeconds: 0.3, maxRssMB: 900 } as ReplayVerdict;
    const measured = { ...verdict, parts: { acts: [], checksum: 0, items: 0, timers: 0 }, cpuSeconds: 1.4, processJob: 2, heapMB: 300 } as ReplayVerdict;
    expect(verdictOf(measured)).toEqual(verdictOf({ ...verdict, seconds: 9, cpuSeconds: 9, heapMB: 1, processJob: 1 } as ReplayVerdict));
    expect(verdictOf(measured)).toEqual({ v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 5, xp: 7, ticks: 90 });
  });
});

describe.skipIf(process.env.D2S_BENCH !== '1' || !extracted)('the replay benchmark (HOR-7989)', () => {
  it('plays the bots runs, replays each twice, and prints the table', async () => {
    const out = mkdtempSync(join(tmpdir(), 'd2s-bench-'));
    const { stdout } = await run(process.execPath, ['tools/replay/benchmark.ts', '--out', out], { encoding: 'utf8', timeout: 5_400_000, maxBuffer: 256 << 20 });
    console.log(stdout);
    expect(stdout).toMatch(/^BENCH \{/m);
  }, 5_500_000);
});
