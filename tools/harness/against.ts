/**
 * Another version's code to measure against (HOR-6469): `--against <commit or checkout>` in hero-damage.ts and
 * live-heroes.ts --play. A checkout's folder is used as it is. A commit (anything git names one by: a sha, a branch,
 * origin/main, a build's tag) gets a worktree of its own, detached, with this checkout's node_modules (an APFS clone on
 * a Mac, a link elsewhere) and its public/d2 linked, so its game loads as this one's does. `harness` copies this
 * checkout's tools/harness code over the commit's, as a live code's wall test needs (its headless worker, driver and
 * job are this checkout's, its game the commit's); a folder given is used as it is. Made once a commit and reused while
 * it stands; `remove` takes it away.
 *
 * Worktrees go in D2S_WORKTREES, else the system's temp folder.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, statSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export interface Against {
  root: string;
  /** The short sha it's at, or the folder's HEAD. */
  commit: string;
  /** Whether the tool made it (and `remove` takes it away). */
  made: boolean;
  remove(): void;
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * Links `path` to the folder `target`: a junction on Windows (HOR-8580), which needs no Developer Mode or admin where a
 * folder symlink fails with EPERM; a symlink elsewhere.
 */
export function linkDir(target: string, path: string, platform: NodeJS.Platform = process.platform) {
  symlinkSync(target, path, platform === 'win32' ? 'junction' : 'dir');
}

/**
 * Takes away the links `against` made (node_modules, public/d2) and nothing they point to. On Windows `git worktree
 * remove --force` walks into a junction and deletes the shared folder's files, so they go first.
 */
export function unlinkDirs(root: string) {
  for (const name of ['node_modules', 'public/d2']) {
    const path = join(root, name);
    try {
      if (lstatSync(path).isSymbolicLink()) unlinkSync(path);
    } catch {
      // Not there, or a real folder (an APFS clone): git removes it as the worktree's own.
    }
  }
}

/** Where its worktree goes. */
export function worktreesDir() {
  return process.env.D2S_WORKTREES ?? join(tmpdir(), 'd2s-against');
}

/** Copies `from`'s tools/harness code (its .ts files, headless/ with them) over `to`'s; reports, heroes and saves stay. */
export function copyHarness(from: string, to: string) {
  for (const dir of ['tools/harness', 'tools/harness/headless']) {
    mkdirSync(join(to, dir), { recursive: true });
    for (const name of readdirSync(join(from, dir))) if (name.endsWith('.ts')) cpSync(join(from, dir, name), join(to, dir, name));
  }
}

/** `ref`'s code: a checkout's folder as it is, or a commit's own worktree, made from `repo` (this checkout). */
export function against(ref: string, repo: string, { harness = false } = {}): Against {
  // A folder is used as it is: its harness is whatever was put in it (live-heroes.ts --root's way).
  if (existsSync(ref) && statSync(ref).isDirectory()) {
    const root = resolve(ref);
    return { root, commit: git(root, 'rev-parse', '--short', 'HEAD'), made: false, remove() {} };
  }
  const commit = git(repo, 'rev-parse', '--short', `${ref}^{commit}`);
  const root = join(worktreesDir(), `against-${commit}`);
  const made = !existsSync(join(root, '.git'));
  if (made) {
    mkdirSync(worktreesDir(), { recursive: true });
    git(repo, 'worktree', 'add', '--detach', '-q', root, commit);
    const modules = realpathSync(join(repo, 'node_modules'));
    // An APFS clone costs no space and is a real folder (Vite and Node resolve through it as through the main one's).
    const cloned = process.platform === 'darwin' && spawnSync('cp', ['-c', '-R', modules, join(root, 'node_modules')]).status === 0;
    if (!cloned) linkDir(modules, join(root, 'node_modules'));
    const tables = join(repo, 'public/d2');
    if (existsSync(tables) && !existsSync(join(root, 'public/d2'))) linkDir(realpathSync(tables), join(root, 'public/d2'));
    console.error(`[against] ${ref} (${commit}) checked out at ${root}`);
  }
  if (harness) copyHarness(repo, root);
  return {
    root,
    commit,
    made,
    remove() {
      unlinkDirs(root);
      git(repo, 'worktree', 'remove', '--force', root);
      console.error(`[against] ${root} removed`);
    },
  };
}
