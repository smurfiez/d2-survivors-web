// Build numbers: the day and that day's count, 20261014.1, 20261014.2, … each a git tag (build/20261014.1) on the
// commit it was built from, so the website, the .dmg and the Windows installer made from one commit share one number.
//   node tools/build-id.ts          the current commit's build number, or "dev" when it has none
//   node tools/build-id.ts --tag    tags the current commit with the next number (a clean tree only), unless it has one;
//                                   --tag --note "text" adds it to the tag's message (deploy.sh: a skipped smoke gate)
//   node tools/build-id.ts --semver the app version for electron-builder: 2026.1014.1 (Windows caps each part at 65535)
//   node tools/build-id.ts --next   the number the next deploy gives this commit (its own, or the day's next): the
//                                   build a public/changelog.json entry is for (HOR-378)
import { execFileSync } from 'node:child_process';
import { semver } from './version.ts';
import { fileURLToPath } from 'node:url';

export { fromSemver, semver } from './version.ts';

const PREFIX = 'build/';
const root = fileURLToPath(new URL('..', import.meta.url));
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** Today's date as the builder's clock has it: 20261014. */
export function today(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
}

/** The next number for `day` after the `tags` already made (build/20261014.1, …). */
export function nextId(day: string, tags: string[]) {
  const counts = tags
    .filter((tag) => tag.startsWith(`${PREFIX}${day}.`))
    .map((tag) => Number(tag.slice(PREFIX.length + day.length + 1)))
    .filter((n) => Number.isInteger(n) && n > 0);
  return `${day}.${Math.max(0, ...counts) + 1}`;
}

/** The current commit's build number, or null. */
export function currentId(): string | null {
  const tags = git('tag', '--points-at', 'HEAD', '--list', `${PREFIX}*`).split('\n').filter(Boolean);
  return tags.length ? tags.sort().at(-1)!.slice(PREFIX.length) : null;
}

/** The current commit's build number, tagging it with the next one first if it has none. Needs a clean tree. */
export function ensureId(note?: string) {
  const existing = currentId();
  if (existing) return existing;
  if (git('status', '--porcelain', '--untracked-files=no')) throw new Error('Commit first: a build number names a commit');
  const id = nextId(today(), git('tag', '--list', `${PREFIX}*`).split('\n'));
  git('tag', '-a', `${PREFIX}${id}`, '-m', note ? `Build ${id}\n\n${note}` : `Build ${id}`);
  return id;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const flag = process.argv[2];
  const note = process.argv.indexOf('--note');
  if (flag === '--tag') console.log(ensureId(note > 0 ? process.argv[note + 1] : undefined));
  else if (flag === '--semver') console.log(semver(currentId() ?? ''));
  else if (flag === '--next') console.log(currentId() ?? nextId(today(), git('tag', '--list', `${PREFIX}*`).split('\n')));
  else console.log(currentId() ?? 'dev');
}
