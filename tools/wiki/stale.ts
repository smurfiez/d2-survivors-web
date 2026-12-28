// npm run wiki:stale [-- --check | --mark <page file>...] (HOR-3882): the wiki's written pages whose code changed since
// they were last checked. Each page in src/wiki/pages/ names the code its rules explain (`covers`) and the commit it was
// checked against (`checked`); a covered file that differs now from that commit makes the page stale, and its rules may
// say something the build no longer does. The generated pages need none of this: each build writes them from its code.
//
//   npm run wiki:stale                      lists the stale pages, each with the covered files that changed
//   node tools/wiki/stale.ts --check        the same, and exits 1 if any is stale: deploy/deploy.sh's gate
//   node tools/wiki/stale.ts --mark <file>  sets the page's `checked` to HEAD, once its rules were read against the
//                                           change and rewritten where wrong (docs/release.md)
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PAGES = 'src/wiki/pages/';
/** The registries and the format, which explain no game code. */
const NOT_PAGES = new Set(['index.ts', 'types.ts']);

export interface Checked {
  file: string;
  covers: string[];
  checked: string;
}

export interface Stale extends Checked {
  /** The covered files that differ from `checked`, or null when `checked` is no commit this checkout has. */
  changed: string[] | null;
}

/** The page files under src/wiki/pages/ and its folders (classes/), as paths from the checkout's root. */
export function pageFiles(root = ROOT, folder = PAGES): string[] {
  return readdirSync(`${root}${folder}`, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => (entry.isDirectory() ? pageFiles(root, `${folder}${entry.name}/`) : entry.name.endsWith('.ts') && !NOT_PAGES.has(entry.name) ? [`${folder}${entry.name}`] : []));
}

/**
 * A page's `covers` and `checked` from its text, as it writes them: `covers: [...]` or `export const covers = [...]`,
 * string literals each (either quote), and `checked: '...'` or `export const checked = '...'`. Null when it has neither.
 */
export function readChecked(file: string, text: string): Checked | null {
  const list = text.match(/\bcovers\s*(?::|=)\s*\[([^\]]*)\]/);
  const commit = text.match(/\bchecked\s*(?::|=)\s*['"]([0-9a-f]{7,40})['"]/);
  if (!list || !commit) return null;
  const covers = [...list[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return { file, covers, checked: commit[1] };
}

const git = (root: string, args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** Every page's check, and the covered files that differ from its commit (the working tree's, committed or not). */
export function staleness(root = ROOT): Stale[] {
  return pageFiles(root).map((file) => {
    const page = readChecked(file, readFileSync(`${root}${file}`, 'utf8'));
    if (!page) throw new Error(`${file} names no covers and checked commit (src/wiki/pages/types.ts)`);
    try {
      git(root, ['cat-file', '-e', `${page.checked}^{commit}`]);
    } catch {
      return { ...page, changed: null };
    }
    const changed = page.covers.length ? git(root, ['diff', '--name-only', page.checked, '--', ...page.covers]).split('\n').filter(Boolean) : [];
    return { ...page, changed };
  });
}

/** Whether a page's rules may no longer hold. */
export const isStale = (s: Stale) => s.changed === null || s.changed.length > 0;

/** Sets `file`'s checked commit to `commit` in its text. */
export function mark(file: string, commit: string, root = ROOT) {
  const path = `${root}${file}`;
  const text = readFileSync(path, 'utf8');
  const next = text.replace(/(\bchecked\s*(?::|=)\s*['"])[0-9a-f]{7,40}(['"])/, `$1${commit}$2`);
  if (next === text) throw new Error(`${file} has no checked commit to set`);
  writeFileSync(path, next);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--mark') {
    const head = git(ROOT, ['rev-parse', '--short', 'HEAD']);
    const files = args.slice(1);
    if (!files.length) throw new Error('--mark takes the page files whose rules were checked, e.g. src/wiki/pages/aRun.ts');
    for (const file of files) mark(file, head, ROOT);
    console.log(`checked against ${head}: ${files.join(', ')}`);
  } else {
    const all = staleness();
    const stale = all.filter(isStale);
    for (const s of stale) {
      console.log(`${s.file}  checked ${s.checked}${s.changed === null ? '  (no such commit here: check it all again)' : ''}`);
      for (const f of s.changed ?? []) console.log(`  ${f}`);
    }
    console.log(stale.length ? `\n${stale.length} of ${all.length} written wiki pages are stale: read each against its changes (git diff <checked> -- <file>), rewrite what's wrong, then --mark it.` : `All ${all.length} written wiki pages hold.`);
    if (args.includes('--check') && stale.length) process.exit(1);
  }
}
