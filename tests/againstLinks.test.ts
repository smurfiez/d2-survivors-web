// The harness's --against worktree links this checkout's node_modules and public/d2 (tools/harness/against.ts). On
// Windows a folder symlink needs Developer Mode or admin and failed with EPERM (HOR-8580), so it makes a junction there;
// and `git worktree remove --force` walks into a junction and deletes the shared folder's files, so `remove` takes the
// links away first, never what they point to.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { linkDir, unlinkDirs } from '../tools/harness/against.ts';

let dir = '';
afterEach(() => {
  if (dir) {
    unlinkDirs(join(dir, 'tree'));
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('against.ts links (HOR-8580)', () => {
  it('links a folder on this platform and unlinks it without touching what it points to', () => {
    dir = mkdtempSync(join(tmpdir(), 'd2s-against-links-'));
    const shared = join(dir, 'shared');
    mkdirSync(join(shared, 'pkg'), { recursive: true });
    writeFileSync(join(shared, 'pkg', 'index.js'), 'kept');
    mkdirSync(join(dir, 'tree', 'public'), { recursive: true });
    linkDir(shared, join(dir, 'tree', 'node_modules'));
    linkDir(shared, join(dir, 'tree', 'public', 'd2'));
    expect(readFileSync(join(dir, 'tree', 'node_modules', 'pkg', 'index.js'), 'utf8')).toBe('kept');
    expect(lstatSync(join(dir, 'tree', 'node_modules')).isSymbolicLink()).toBe(true);

    unlinkDirs(join(dir, 'tree'));
    expect(existsSync(join(dir, 'tree', 'node_modules'))).toBe(false);
    expect(existsSync(join(dir, 'tree', 'public', 'd2'))).toBe(false);
    expect(readFileSync(join(shared, 'pkg', 'index.js'), 'utf8')).toBe('kept');
  });

  it('leaves a real folder (an APFS clone) for git to remove', () => {
    dir = mkdtempSync(join(tmpdir(), 'd2s-against-links-'));
    mkdirSync(join(dir, 'tree', 'node_modules'), { recursive: true });
    unlinkDirs(join(dir, 'tree'));
    expect(existsSync(join(dir, 'tree', 'node_modules'))).toBe(true);
  });
});
