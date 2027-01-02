// The commit hook, for Claude Code (set it up as a PreToolUse hook on Bash): before a Claude session runs `git commit`, the living
// docs whose code the commit changes and leaves alone (their `covers`, tools/docs/affected.ts). It refuses the commit
// once, naming them, so each is read against the change: the commit then updates them too, or its message says they
// still hold, on a line of its own ("Docs: camp.md still holds: only the easing changed"). A message with a Docs: line,
// a merge's commit and a commit no doc covers pass at once; a hook that fails lets the commit through. It asks the wiki's
// question too (tools/wiki/ask.ts, HOR-4598): a commit with a changelog line and no written wiki page needs a Wiki: line.
//
// Reads the hook's JSON on stdin ({ tool_input: { command }, cwd }); prints Claude Code's deny, or nothing to allow.
// The commit is read in the checkout it runs in (commitRoot): a worktree's, not the one this script lives in.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { formatWikiAsk, wikiAsk } from '../wiki/ask.ts';
import { affected, changedFiles } from './affected.ts';
import { ROOT, Repo } from './repo.ts';

/** A `git commit` in the command, and not a word of a message or path. */
const COMMIT = /(^|[\s;&|(])git\s+(?:-[^\s]+\s+)*commit\b/;
/** The commit message's own say: a line that starts with Docs:. */
const SAYS = /(^|\n|["'])\s*Docs:/;
/** Its say on the wiki: a line that starts with Wiki:. */
const WIKI_SAYS = /(^|\n|["'])\s*Wiki:/;

/** What the command commits: the index, or the whole working tree when it adds first (`git add`, `commit -a`). */
export function commitsWorkingTree(command: string): boolean {
  return /\bgit\s+add\b/.test(command) || /\bcommit\b[^\n]*\s(?:-a\b|--all\b|-[a-zA-Z]*a[a-zA-Z]*\b)/.test(command);
}

/**
 * The top of the checkout a command commits in: the folder of its `git -C <dir> commit`, else of its last `cd <dir>`
 * before the commit, else the shell's cwd. Null when that isn't a git checkout.
 */
export function commitRoot(command: string, cwd: string): string | null {
  const at = command.search(COMMIT);
  const before = at < 0 ? command : command.slice(0, at + command.slice(at).search(/commit\b/));
  const unquote = (dir: string) => dir.replace(/^(['"])(.*)\1$/, '$2').replace(/^~(?=\/|$)/, homedir());
  const gitC = /git\s+(?:-[^\s]+\s+)*-C\s+("[^"]+"|'[^']+'|[^\s;&|]+)[^;&|]*$/.exec(before);
  const cds = [...before.matchAll(/(?:^|[\s;&|(])cd\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/g)];
  let dir = cwd;
  if (cds.length) dir = resolve(dir, unquote(cds[cds.length - 1][1]));
  if (gitC) dir = resolve(dir, unquote(gitC[1]));
  try {
    return resolve(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {
    return null;
  }
}

/** The reason Claude is shown, or null to let the commit go: the docs' question, then the wiki's (tools/wiki/ask.ts). */
export function review(command: string, root = ROOT): string | null {
  if (!COMMIT.test(command)) return null;
  const docsSaid = SAYS.test(command);
  const wikiSaid = WIKI_SAYS.test(command);
  if (docsSaid && wikiSaid) return null;
  const gitDir = execFileSync('git', ['rev-parse', '--git-dir'], { cwd: root, encoding: 'utf8' }).trim();
  if (existsSync(join(root, gitDir, 'MERGE_HEAD'))) return null;
  const changed = changedFiles(root, { staged: !commitsWorkingTree(command) });
  const reasons: string[] = [];
  const repo = docsSaid ? null : Repo.open(root);
  const stale = repo ? affected(repo, changed).filter((a) => !a.updated) : [];
  if (stale.length) {
    const list = stale.map((a) => `  ${a.doc}  (${a.files.length > 4 ? `${a.files.slice(0, 4).join(', ')} and ${a.files.length - 4} more` : a.files.join(', ')})`);
    reasons.push(
      [
        'Docs check (tools/docs/hook.ts): this commit changes code these living docs describe, and leaves the docs alone:',
        ...list,
        '',
        'Read each one against the change. If it now says something wrong or misses something a reader needs, fix it and',
        'commit it with the change. If it still holds, say so in the commit message on a line of its own, e.g.',
        '"Docs: camp.md still holds (only the camera\'s easing changed)". Then commit again.',
        'docs/README.md, "How the docs stay alive", has the rest.',
      ].join('\n'),
    );
  }
  const ask = wikiSaid ? null : wikiAsk(changed, `${root}/`);
  if (ask) reasons.push(formatWikiAsk(ask));
  return reasons.length ? reasons.join('\n\n') : null;
}

function main() {
  let command = '';
  let cwd = process.cwd();
  try {
    // Standard input, fd 0 (vite-node.d.ts types readFileSync's paths alone).
    const input = JSON.parse(readFileSync(0 as unknown as string, 'utf8'));
    command = input.tool_input?.command ?? '';
    if (typeof input.cwd === 'string') cwd = input.cwd;
  } catch {
    return;
  }
  const root = commitRoot(command, cwd);
  if (!root) return;
  const reason = review(command, root);
  if (reason) {
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) main();
