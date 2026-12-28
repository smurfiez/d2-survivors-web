// Which living docs a change touches, and how far each has drifted. A living doc names the code it describes in its
// `<!-- covers: ... -->` comment; a change to that code is a change the doc may now say wrong. `affected` lists them for
// a change (the commit hook asks for each one: tools/docs/hook.ts), `status` counts the commits each doc hasn't kept up
// with since it last changed.
import { execFileSync } from 'node:child_process';
import { livingDocs } from './check.ts';
import { parseMarkdown } from './markdown.ts';
import { globRegex, type Repo } from './repo.ts';

const git = (root: string, args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

export interface Affected {
  doc: string;
  /** The files of the change the doc covers. */
  files: string[];
  /** Whether the change updates the doc too. */
  updated: boolean;
}

/**
 * The files a change touches, added, changed or deleted: the working tree's (staged or not, and new files) against HEAD;
 * with `staged`, the index's alone (what `git commit` takes); with `base`, the branch's since its merge base with it, and
 * the working tree's.
 */
export function changedFiles(root: string, { staged = false, base }: { staged?: boolean; base?: string } = {}): string[] {
  const names = new Set<string>();
  const add = (out: string) => out.split('\0').filter(Boolean).forEach((file) => names.add(file));
  if (staged) add(git(root, ['diff', '--cached', '--name-only', '--no-renames', '-z']));
  else {
    const from = base ? git(root, ['merge-base', base, 'HEAD']).trim() : 'HEAD';
    add(git(root, ['diff', from, '--name-only', '--no-renames', '-z']));
    add(git(root, ['ls-files', '--others', '--exclude-standard', '-z']));
  }
  return [...names].sort();
}

/** Each living doc's covers as patterns. */
export function coverage(repo: Repo): { doc: string; globs: string[]; patterns: RegExp[] }[] {
  return livingDocs(repo).flatMap((doc) => {
    const globs = parseMarkdown(repo.read(doc)).covers;
    return globs?.length ? [{ doc, globs, patterns: globs.map((g) => globRegex(g.endsWith('/') ? `${g}**` : g)) }] : [];
  });
}

/** The living docs whose code a change touches. */
export function affected(repo: Repo, changed: string[]): Affected[] {
  const touched = new Set(changed);
  return coverage(repo).flatMap(({ doc, patterns }) => {
    const files = changed.filter((file) => file !== doc && patterns.some((re) => re.test(file)));
    return files.length ? [{ doc, files, updated: touched.has(doc) }] : [];
  });
}

export function formatAffected(list: Affected[]): string {
  if (!list.length) return 'No living doc covers what this change touches.';
  const files = (a: Affected) => (a.files.length > 4 ? `${a.files.slice(0, 4).join(', ')} and ${a.files.length - 4} more` : a.files.join(', '));
  const lines = list.map((a) => `  ${a.updated ? 'updated    ' : 'NOT updated'}  ${a.doc}  (${files(a)})`);
  const stale = list.filter((a) => !a.updated).length;
  return [
    'The living docs this change touches:',
    ...lines,
    ...(stale
      ? [
          '',
          'Read each one not updated against the change, and bring what it says in line in the same commit. If it still',
          'holds, say so in the commit message with a line of its own: "Docs: camp.md still holds (only the easing changed)".',
        ]
      : []),
  ].join('\n');
}

export interface Drift {
  doc: string;
  /** The doc's last commit, short, and its date; null for a doc no commit has yet. */
  since: { hash: string; date: string } | null;
  /** The commits since then that changed the doc's code, newest first: `hash date subject`. */
  commits: string[];
}

/** Each living doc's drift: the commits that changed its code since the doc last changed, most first. */
export function status(repo: Repo): Drift[] {
  return coverage(repo)
    .map(({ doc, globs }): Drift => {
      const last = git(repo.root, ['log', '-1', '--format=%h %ad', '--date=short', '--', doc]).trim();
      if (!last) return { doc, since: null, commits: [] };
      const [hash, date] = last.split(' ');
      const files = globs.flatMap((g) => repo.glob(g));
      const log = files.length ? git(repo.root, ['log', '--no-merges', '--format=%h %ad %s', '--date=short', `${hash}..HEAD`, '--', ...files]) : '';
      return { doc, since: { hash, date }, commits: log.split('\n').filter(Boolean) };
    })
    .sort((a, b) => b.commits.length - a.commits.length || a.doc.localeCompare(b.doc));
}

export function formatStatus(drifts: Drift[], all = false): string {
  const width = Math.max(...drifts.map((d) => d.doc.length));
  return drifts
    .map((d) => {
      const head = `${d.doc.padEnd(width)}  ${d.since ? `${String(d.commits.length).padStart(3)} commit${d.commits.length === 1 ? ' ' : 's'} to its code since ${d.since.hash} (${d.since.date})` : 'new: not committed yet'}`;
      const shown = all ? d.commits : d.commits.slice(0, 3);
      const more = d.commits.length - shown.length;
      return [head, ...shown.map((c) => `    ${c.length > 110 ? `${c.slice(0, 109)}…` : c}`), ...(more > 0 ? [`    … and ${more} more (--all)`] : [])].join('\n');
    })
    .join('\n');
}
