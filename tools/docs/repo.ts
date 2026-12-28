// The checkout as the docs checks see it: the files git tracks (and new ones not yet added), the folders that hold
// them, what git ignores (an extraction, a build, a harness run: named in the docs, rightly absent from a checkout), and
// the globs a living doc's `covers` line names.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const git = (root: string, args: string[], input?: string) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, input, stdio: ['pipe', 'pipe', 'ignore'] });

export class Repo {
  /** Every file git tracks or would add (untracked but not ignored), that's on disk: `src/game/camp.ts`. */
  readonly files: string[];
  readonly fileSet: Set<string>;
  /** Every folder holding one of them, at any depth: `src`, `src/game`. */
  readonly dirs = new Set<string>();
  /** The files by their name alone: `camp.ts` → [`src/game/camp.ts`]. */
  readonly byName = new Map<string, string[]>();
  /** The top folders: `src`, `tools`, `docs`... A path in a doc's prose that starts with one is a path. */
  readonly roots = new Set<string>();
  private texts = new Map<string, string>();
  private ignoredCache = new Map<string, boolean>();

  readonly root: string;

  constructor(root: string, files: string[]) {
    this.root = root;
    this.files = files;
    this.fileSet = new Set(files);
    for (const file of files) {
      const parts = file.split('/');
      for (let i = 1; i < parts.length; i++) this.dirs.add(parts.slice(0, i).join('/'));
      if (parts.length > 1) this.roots.add(parts[0]);
      const name = parts[parts.length - 1];
      const list = this.byName.get(name);
      if (list) list.push(file);
      else this.byName.set(name, [file]);
    }
  }

  /** The checkout at `root`, or null outside a git checkout. */
  static open(root = ROOT): Repo | null {
    let listed: string;
    try {
      listed = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    } catch {
      return null;
    }
    const files = [...new Set(listed.split('\0').filter(Boolean))].filter((file) => existsSync(join(root, file))).sort();
    return new Repo(root, files);
  }

  read(file: string): string {
    let text = this.texts.get(file);
    if (text === undefined) {
      text = readFileSync(join(this.root, file), 'utf8');
      this.texts.set(file, text);
    }
    return text;
  }

  /** Whether git ignores `path` (or a folder it's in): what an extraction, a build or a run writes. */
  ignored(path: string): boolean {
    let known = this.ignoredCache.get(path);
    if (known === undefined) {
      // As a folder too: a pattern for one (`public/d2/`) doesn't match its bare name when it isn't on disk. And by the
      // folders it's in: git answers nothing for a path past a link (a worktree's public/d2 linked to the main
      // checkout's, HOR-6469), though it answers for the link.
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      known =
        [path, `${path}/`].some((p) => {
          try {
            git(this.root, ['check-ignore', '-q', '--no-index', p]);
            return true;
          } catch {
            return false;
          }
        }) || (parent !== '' && this.ignored(parent));
      this.ignoredCache.set(path, known);
    }
    return known;
  }

  /** The tracked files a glob names (`src/game/camp*.ts`, `desktop/**`, a folder as `tools/casc/`). */
  glob(pattern: string): string[] {
    const re = globRegex(pattern.endsWith('/') ? `${pattern}**` : pattern);
    return this.files.filter((file) => re.test(file));
  }
}

/** A glob as a regular expression over a whole path: `*` within a folder, `**` across them, `{a,b}` either. */
export function globRegex(glob: string): RegExp {
  let re = '';
  let braces = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        re += '(?:.*/)?';
      } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      braces++;
      re += '(?:';
    } else if (c === '}' && braces) {
      braces--;
      re += ')';
    } else if (c === ',' && braces) re += '|';
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}
