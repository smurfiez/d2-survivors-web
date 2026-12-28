// A replay process's game modules from a cache (tools/replay/modules.ts, replay throughput, 18 Nov): what Vite made of
// each module for an earlier process of the build, so a process neither starts Vite nor transforms the game (on 4 cores
// its whole start, 1.3 s for Vite and 4.0-4.4 s for the first page's transforms).
// - An entry whose file's bytes changed since it was kept is never handed out: Vite makes it again.
// - The runner's transport stands the native Math.random and the real setTimeout in for the page's only while Vite's call
//   starts, as the harness's loader does. The first version held them across the call's await, so the page's own code
//   that ran meanwhile armed real timers the page's clock then waited out: on Windows a 2-minute Terror clear replayed in
//   192 s where it took 65 s, its CPU four times as much, and a replay's seeded draws could have taken the native ones.
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Entry = { fetched: { code: string; file: string | null; id: string; url: string } | { externalize: string; type: string }; hash?: string };
type Transport = { invoke(payload: { data: { name: string; data: unknown[] } }): Promise<unknown> };
const { validEntries, runnerTransport, moduleKey } = (await import('../tools/replay/modules.ts' as string)) as {
  validEntries: (modules: Record<string, Entry>) => Map<string, Entry>;
  runnerTransport: (kept: (name: string, data: unknown[]) => unknown, fromVite: (name: string, data: unknown[]) => Promise<unknown>, nativeRandom: () => number) => Transport;
  moduleKey: (url: string, importer: string | undefined) => string;
};

describe('the module cache', () => {
  it("hands out an entry only while its file's bytes are as they were", () => {
    const dir = mkdtempSync(join(tmpdir(), 'd2s-modules-'));
    const same = join(dir, 'same.ts');
    const changed = join(dir, 'changed.ts');
    writeFileSync(same, 'export const a = 1;\n');
    writeFileSync(changed, 'export const b = 2;\n');
    const hash = (text: string) => createHash('sha1').update(text).digest('hex');
    const modules: Record<string, Entry> = {
      [moduleKey('/same.ts', undefined)]: { fetched: { code: 'a', file: same, id: same, url: '/same.ts' }, hash: hash('export const a = 1;\n') },
      [moduleKey('/changed.ts', same)]: { fetched: { code: 'b', file: changed, id: changed, url: '/changed.ts' }, hash: hash('export const b = 1;\n') },
      [moduleKey('/gone.ts', same)]: { fetched: { code: 'c', file: join(dir, 'gone.ts'), id: 'gone', url: '/gone.ts' }, hash: hash('') },
      [moduleKey('pixi.js', same)]: { fetched: { externalize: 'file:///pixi.mjs', type: 'module' } },
    };
    expect([...validEntries(modules).keys()]).toEqual([moduleKey('/same.ts', undefined), moduleKey('pixi.js', same)]);
  });

  it("answers what it holds at once, and stands the real clock and generator in only for Vite's call's start", async () => {
    // The page's own clock and generator, as env.ts installs them (its virtual setTimeout, the run's seeded numbers).
    const real = { setTimeout: globalThis.setTimeout, random: Math.random };
    const pageTimer = ((fn: () => void) => real.setTimeout(fn, 0)) as unknown as typeof setTimeout;
    const pageRandom = () => 0.25;
    const native = () => 0.5;
    globalThis.setTimeout = pageTimer;
    Math.random = pageRandom;
    try {
      let release: () => void = () => {};
      const seen: { started?: unknown[]; meanwhile?: unknown[] } = {};
      const transport = runnerTransport(
        (name, data) => (name === 'fetchModule' && data[0] === '/kept.ts' ? { code: 'kept' } : undefined),
        async () => {
          seen.started = [globalThis.setTimeout, Math.random];
          await new Promise<void>((done) => (release = done));
          return { code: 'from vite' };
        },
        native,
      );
      expect(await transport.invoke({ data: { name: 'fetchModule', data: ['/kept.ts', undefined, {}] } })).toEqual({ result: { code: 'kept' } });
      const asked = transport.invoke({ data: { name: 'fetchModule', data: ['/new.ts', undefined, {}] } });
      // While Vite's answer is awaited, the page's own code runs on its own clock and generator.
      seen.meanwhile = [globalThis.setTimeout, Math.random];
      release();
      expect(await asked).toEqual({ result: { code: 'from vite' } });
      expect(seen.started?.[0]).not.toBe(pageTimer);
      expect(seen.started?.[1]).toBe(native);
      expect(seen.meanwhile).toEqual([pageTimer, pageRandom]);
      expect([globalThis.setTimeout, Math.random]).toEqual([pageTimer, pageRandom]);
    } finally {
      globalThis.setTimeout = real.setTimeout;
      Math.random = real.random;
    }
  });

  it("says Vite's failure as the runner reads an error", async () => {
    const transport = runnerTransport(
      () => undefined,
      async () => {
        throw Object.assign(new Error("Cannot find module '/nowhere.ts'"), { code: 'ERR_MODULE_NOT_FOUND' });
      },
      Math.random,
    );
    expect(await transport.invoke({ data: { name: 'fetchModule', data: ['/nowhere.ts', undefined, {}] } })).toMatchObject({ error: { message: "Cannot find module '/nowhere.ts'", code: 'ERR_MODULE_NOT_FOUND' } });
  });
});
