/**
 * Merging a branch into the checked-out one (main or batch/next): `git merge --no-ff`, with the conflicts every branch
 * meets resolved on their own. Nearly every ticket adds lines to the end of src/game/lang/ko.json (its Korean) or
 * english-only.json, so two branches' lines meet there and conflict. Those files merge key by key (UNION): both sides'
 * new lines are kept, and only a key the two sides changed differently stops the merge. Any other conflict stops it,
 * and the merge is left in progress to resolve by hand.
 *
 * Usage:
 *   node tools/merge.ts <branch> [--message <text>]
 *       refuses a checkout with uncommitted changes to tracked files; prints "merged", "merged (union: …)" or STOP.
 *       The message defaults to "Merge HOR-N (<branch>)", from the branch's hor-N.
 *
 * Run it, then the checks.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The files merged key by key. */
export const UNION = ['src/game/lang/ko.json', 'src/game/lang/english-only.json'];

type Json = Record<string, unknown> | unknown[];

/**
 * A three-way merge of a JSON object of strings or a JSON array: ours, plus what theirs added or changed since the base,
 * less what either removed. A key both sides changed to different values is a clash, and keeps ours.
 */
export function mergeJson(base: Json, ours: Json, theirs: Json): { merged: Json; clashes: string[] } {
  if (Array.isArray(ours) && Array.isArray(theirs)) {
    const was = new Set(Array.isArray(base) ? base.map((v) => JSON.stringify(v)) : []);
    const mine = new Set(ours.map((v) => JSON.stringify(v)));
    const yours = new Set(theirs.map((v) => JSON.stringify(v)));
    const kept = ours.filter((v) => !was.has(JSON.stringify(v)) || yours.has(JSON.stringify(v)));
    const added = theirs.filter((v) => !was.has(JSON.stringify(v)) && !mine.has(JSON.stringify(v)));
    return { merged: [...kept, ...added], clashes: [] };
  }
  if (Array.isArray(ours) || Array.isArray(theirs)) throw new Error('one side is an array and the other an object');
  const b = (Array.isArray(base) ? {} : base) as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  const clashes: string[] = [];
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  for (const [key, mine] of Object.entries(ours)) {
    const inBase = key in b;
    if (!(key in theirs)) {
      if (!inBase || !same(mine, b[key])) merged[key] = mine; // theirs removed a line ours left alone: it goes
      continue;
    }
    const yours = theirs[key];
    if (same(mine, yours) || (inBase && same(yours, b[key]))) merged[key] = mine;
    else if (inBase && same(mine, b[key])) merged[key] = yours;
    else {
      merged[key] = mine;
      clashes.push(key);
    }
  }
  for (const [key, yours] of Object.entries(theirs)) {
    if (!(key in ours) && !(key in b)) merged[key] = yours;
  }
  return { merged, clashes };
}

const git = (args: string[], cwd: string) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
/** A conflicted file's stage (1 the base, 2 ours, 3 theirs), parsed; the base may be missing. */
function stage(cwd: string, n: 1 | 2 | 3, file: string): Json | null {
  try {
    return JSON.parse(git(['show', `:${n}:${file}`], cwd));
  } catch {
    return null;
  }
}

/** Merges the branch; returns the line to print and whether it merged. */
export function merge(branch: string, cwd: string, message?: string): { ok: boolean; say: string } {
  const dirty = git(['status', '--porcelain', '--untracked-files=no'], cwd).trim();
  if (dirty) return { ok: false, say: `STOP: uncommitted changes to tracked files:\n${dirty}` };
  const ticket = /hor-(\d+)/i.exec(branch);
  const name = branch.replace(/^origin\//, '');
  const text = message ?? `Merge ${ticket ? `HOR-${ticket[1]} (${name})` : name}`;
  try {
    git(['merge', '--no-ff', '-q', branch, '-m', text], cwd);
    return { ok: true, say: `merged ${branch}` };
  } catch {
    // A conflict, or a branch git can't merge at all.
  }
  const conflicted = git(['diff', '--name-only', '--diff-filter=U'], cwd).split('\n').filter(Boolean);
  if (!conflicted.length) return { ok: false, say: `STOP ${branch}: git refused the merge (no conflicts to resolve)` };
  const other = conflicted.filter((f) => !UNION.includes(f));
  if (other.length) return { ok: false, say: `STOP ${branch}: resolve by hand, the merge is in progress: ${conflicted.join(', ')}` };
  for (const file of conflicted) {
    const ours = stage(cwd, 2, file);
    const theirs = stage(cwd, 3, file);
    if (!ours || !theirs) return { ok: false, say: `STOP ${branch}: ${file} doesn't parse on one side; resolve by hand` };
    const { merged, clashes } = mergeJson(stage(cwd, 1, file) ?? (Array.isArray(ours) ? [] : {}), ours, theirs);
    if (clashes.length) return { ok: false, say: `STOP ${branch}: both sides changed ${file}'s ${clashes.map((k) => JSON.stringify(k.slice(0, 60))).join(', ')}; resolve by hand` };
    writeFileSync(join(cwd, file), `${JSON.stringify(merged, null, 1)}\n`);
  }
  git(['add', ...conflicted], cwd);
  git(['commit', '-q', '--no-edit'], cwd);
  return { ok: true, say: `merged ${branch} (union: ${conflicted.join(', ')})` };
}

function main(argv: string[]) {
  const branch = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--message');
  if (!branch) {
    console.error('Usage: node tools/merge.ts <branch> [--message <text>]');
    process.exit(2);
  }
  const at = argv.indexOf('--message');
  const cwd = git(['rev-parse', '--show-toplevel'], process.cwd()).trim();
  const { ok, say } = merge(branch, cwd, at >= 0 ? argv[at + 1] : undefined);
  console.log(say);
  if (!ok) process.exit(1);
}

if (process.argv[1] && import.meta.filename === process.argv[1]) main(process.argv.slice(2));
