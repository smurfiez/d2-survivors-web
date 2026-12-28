/**
 * The docs' tools: what keeps docs/README.md's living docs true to the code (docs/README.md, "How the docs stay alive").
 *
 * Usage:
 *   node tools/docs.ts check
 *       every living doc's links, paths, names, scripts and covers, the index and the code map (tools/docs/check.ts);
 *       fails on any problem but the code map's, which it notes. tests/docs.test.ts runs the same in `npx vitest run`.
 *   node tools/docs.ts affected [--staged | --base <ref>]
 *       the living docs whose code (their `covers`) this change touches, and whether the change updates them
 *       (tools/docs/affected.ts): the working tree against HEAD by default, the index alone with --staged, or the
 *       branch since its merge base with <ref> (and the working tree) with --base.
 *   node tools/docs.ts status [--all]
 *       each living doc's drift: the commits that changed its code since the doc last changed, most first.
 */
import { affected, changedFiles, formatAffected, status, formatStatus } from './docs/affected.ts';
import { checkDocs, formatProblems, NOTES } from './docs/check.ts';
import { Repo } from './docs/repo.ts';

function main(argv: string[]) {
  const repo = Repo.open();
  if (!repo) {
    console.error('Not a git checkout.');
    process.exit(2);
  }
  const [command, ...args] = argv;
  if (command === 'check') {
    const found = checkDocs(repo);
    const notes = found.filter((p) => NOTES.has(p.kind));
    const problems = found.filter((p) => !NOTES.has(p.kind));
    if (notes.length) console.log(`${formatProblems(notes)}\n(${notes.length} note${notes.length === 1 ? '' : 's'}: worth fixing, never failing)\n`);
    if (!problems.length) return void console.log(`The docs are green: ${repo.files.filter((f) => f.endsWith('.md')).length} files checked.`);
    console.log(formatProblems(problems));
    console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} in the docs.`);
    process.exit(1);
  }
  if (command === 'affected') {
    const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : undefined;
    const changed = changedFiles(repo.root, { staged: args.includes('--staged'), base });
    console.log(formatAffected(affected(repo, changed)));
    return;
  }
  if (command === 'status') {
    console.log(formatStatus(status(repo), args.includes('--all')));
    return;
  }
  console.error('Usage: node tools/docs.ts check | affected [--staged | --base <ref>] | status [--all]');
  process.exit(2);
}

if (process.argv[1] && import.meta.filename === process.argv[1]) main(process.argv.slice(2));
