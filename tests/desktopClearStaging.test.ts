// HOR-8574: a Windows player's setup stopped before any step began, "ENOTEMPTY: directory not empty, rmdir
// '…\D2 Survivors\d2-extracting\sprites\monsters'", and stopped the same on every Try again. extract() (desktop/main.ts)
// first clears a stopped extraction's leftovers in the staging folder; removeTree lists a folder, removes what it
// listed, then rmdirs it, and something on the computer (an earlier extractor not quite gone, an antivirus, the
// indexer) had put a file there after the listing. The clearing now tries again for a while, as the swap's renames do.
// Played on real folders, the race made by an io that writes a file into a folder just after listing it.
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { removeTree, removeTreeRetrying, type TreeIo } from '../desktop/swap.ts';
import { removeTempDir, tempDir } from '../tools/tempDir.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach(removeTempDir));

/** A stopped extraction's staging folder, with a monster's sprites in it. */
function leftovers() {
  const root = tempDir('clear-staging-');
  dirs.push(root);
  const staging = join(root, 'd2-extracting');
  const monsters = join(staging, 'sprites', 'monsters');
  mkdirSync(monsters, { recursive: true });
  writeFileSync(join(monsters, 'ZM.png'), 'x');
  return { staging, monsters };
}

/** Node's calls, but the first `times` listings of `folder` are followed by a new file in it, as another program's write. */
function racingIo(folder: string, times = 1): TreeIo {
  let raced = 0;
  return {
    lstat: lstatSync,
    readdir: (path) => {
      const names = readdirSync(path);
      if (path === folder && raced < times) writeFileSync(join(folder, `late-${raced++}.png`), 'y');
      return names;
    },
    unlink: unlinkSync,
    rmdir: rmdirSync,
  };
}

const noWait = async () => undefined;

describe('clearing a stopped extraction before the next one (swap.ts removeTreeRetrying)', () => {
  test('a file written into a folder after its listing makes one pass stop on ENOTEMPTY', () => {
    const { staging, monsters } = leftovers();
    expect(() => removeTree(staging, racingIo(monsters))).toThrow(expect.objectContaining({ code: 'ENOTEMPTY' }));
  });

  test('the folder is cleared once the other program lets go, on a later pass', async () => {
    const { staging, monsters } = leftovers();
    const waits: number[] = [];
    const io = racingIo(monsters, 2);
    const cleared = await removeTreeRetrying(staging, { remove: (path) => removeTree(path, io), wait: async (ms) => void waits.push(ms) });
    expect(cleared).toBe(true);
    expect(existsSync(staging)).toBe(false);
    expect(waits).toEqual([100, 200]);
  });

  test('a folder that is never let go stops with its error once the time is up', async () => {
    const { staging, monsters } = leftovers();
    const io = racingIo(monsters, Infinity);
    await expect(removeTreeRetrying(staging, { remove: (path) => removeTree(path, io), wait: noWait }, 1000)).rejects.toMatchObject({ code: 'ENOTEMPTY' });
  });

  test('the setup’s Cancel stops the clearing at its next pause, the folder left as it is', async () => {
    const { staging, monsters } = leftovers();
    const io = racingIo(monsters, Infinity);
    let pauses = 0;
    const cleared = await removeTreeRetrying(staging, { remove: (path) => removeTree(path, io), wait: async () => void pauses++ }, 20_000, () => pauses >= 2);
    expect(cleared).toBe(false);
    expect(pauses).toBe(2);
    expect(existsSync(staging)).toBe(true);
  });

  test('an error that doesn’t pass is thrown at once', async () => {
    let tries = 0;
    const remove = () => {
      tries++;
      throw Object.assign(new Error('ENAMETOOLONG: name too long'), { code: 'ENAMETOOLONG' });
    };
    await expect(removeTreeRetrying('x', { remove, wait: noWait })).rejects.toMatchObject({ code: 'ENAMETOOLONG' });
    expect(tries).toBe(1);
  });

  test('a staging folder that isn’t there is cleared already', async () => {
    const root = tempDir('clear-staging-');
    dirs.push(root);
    await removeTreeRetrying(join(root, 'd2-extracting'));
    expect(existsSync(join(root, 'd2-extracting'))).toBe(false);
  });
});

// The worker's own mkdir of d2-extracting (HOR-8574, 18 Dec: two reports seconds apart, "ENOENT, mkdir
// '…\d2-extracting'", install D2R on E:): a folder removed under the recursive mkdir as it ran is made on a later try.
test('the worker makes its folder again after Windows refuses it a moment, and gives up on another error', async () => {
  const { makeDirRetrying } = await import('../tools/extract-all.ts');
  let calls = 0;
  await makeDirRetrying('out', () => {
    calls++;
    if (calls < 3) throw Object.assign(new Error("ENOENT: no such file or directory, mkdir 'out'"), { code: 'ENOENT' });
  }, 5, 1);
  expect(calls).toBe(3);
  let tried = 0;
  await expect(makeDirRetrying('out', () => {
    tried++;
    throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
  }, 5, 1)).rejects.toThrow('EACCES');
  expect(tried).toBe(1);
  let always = 0;
  await expect(makeDirRetrying('out', () => {
    always++;
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  }, 3, 1)).rejects.toThrow('ENOENT');
  expect(always).toBe(3);
});
