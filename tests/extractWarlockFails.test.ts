// HOR-4429. Every player extracts again with the Warlock's release (the Items part's fingerprint moved), and a step that
// throws fails the whole extraction (extract-all.ts inOrder): a D2R install that has him but whose part fails (an HD
// file it can't read, a render that fails) would have had no game at all. His part writes him as not installed
// instead, and the seven classes' game stands, as on a D2R install without him.
import { expect, test, vi } from 'vitest';
import { extractWarlock } from '../tools/extract-warlock.ts';
import { WARLOCK_SKELETON } from '../tools/warlock/build.ts';

test('his part failing writes him as not installed, and throws nothing', async () => {
  const written: Record<string, unknown> = {};
  const ctx = {
    archives: { raw: (path: string) => (path === WARLOCK_SKELETON ? new Uint8Array(1) : null) },
    // An extraction missing a manifest his rows lay over: the part's first failure.
    input: async () => null,
    writeManifest: (name: string, json: unknown) => void (written[name] = json),
  };
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await expect(extractWarlock(ctx as never)).resolves.toBeUndefined();
  expect(written.warlock).toEqual({ installed: false, reason: 'his part failed: Warlock: no classes.json to lay his rows over' });
  expect(String(warn.mock.calls[0]?.[0])).toMatch(/his part failed/);
  warn.mockRestore();
});

// HOR-9488: every Steam player's extraction said he wasn't there, in a console the app drops when it succeeds.
// warlock.json says why, and the game's diagnostics with it (warlockInstalled.ts).
test("an install without him says why in warlock.json: D2R's with no skeleton, or a classic one", async () => {
  for (const [archives, reason] of [
    [{ raw: () => null }, `not in this install (no ${WARLOCK_SKELETON})`],
    [{}, 'not in this install (a classic one)'],
  ] as const) {
    const written: Record<string, unknown> = {};
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await extractWarlock({ archives, writeManifest: (name: string, json: unknown) => void (written[name] = json) } as never);
    log.mockRestore();
    expect(written.warlock).toEqual({ installed: false, reason });
  }
});
