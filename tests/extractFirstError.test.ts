// HOR-8371: the desktop setup on Windows stopped at Floor tiles with "ENOENT: no such file or directory, mkdir
// '...\d2-extracting\tiles'", 0 of 15 steps done. Its stack ran through extractAll's last flush of the PNG workers
// (stopPngWorkers in its finally): a step had already failed, and an image left failing behind it took that error's
// place, so the report never said what stopped the extraction. The step's own error, the first, is the one said now; an
// image's failure after it only warned of.
import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { stopPngWorkersAfter } from '../tools/png-workers.ts';

test("a step's own error is the one said, not an image of its that failed after it", async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const stepFailed = new Error('Floor tiles: lvltypes.txt has no rows');
  const imageFailed = new Error("tiles\\tamoe-highland.png: Error: ENOENT: no such file or directory, mkdir 'tiles'");
  await expect(
    stopPngWorkersAfter(
      () => Promise.reject(stepFailed),
      () => Promise.reject(imageFailed),
    ),
  ).rejects.toBe(stepFailed);
  expect(warn.mock.calls.flat().join('\n')).toContain('tamoe-highland.png');
  warn.mockRestore();
});

test('with every step done, an image that failed is the error, and a clean run returns its result', async () => {
  const imageFailed = new Error('tiles\\x.png: ENOSPC');
  await expect(stopPngWorkersAfter(() => Promise.resolve(1), () => Promise.reject(imageFailed))).rejects.toBe(imageFailed);
  await expect(stopPngWorkersAfter(() => Promise.resolve(2), () => Promise.resolve())).resolves.toBe(2);
});

test('extractAll runs its steps through it', () => {
  const source = readFileSync('tools/extract-all.ts', 'utf8');
  expect(source).toContain('await stopPngWorkersAfter(');
  expect(source).not.toMatch(/finally \{\s*await stopPngWorkers\(\);/);
});
