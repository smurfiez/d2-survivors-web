// What a build stamps into the game's front-end code: the globals vite.config.ts defines for the game's page, and
// desktop/build.ts for the desktop app's setup screen, which esbuild bundles with the same front-end code (HOR-9151:
// since HOR-9107 it reaches src/game/build.ts, whose __BUILD__ was undefined there and stopped the screen on load).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCommit, releaseMark } from './provenance/notice.ts';

// Which build a page is running, shown on the main menu and the pause screen: its build number (tools/build-id.ts:
// 20261014.1, or "dev" for an untagged commit) and the commit (+ when built with uncommitted changes outside .claude/,
// the app's local preview settings: HOR-6178). D2_BUILD_ID names it instead: deploy/deploy.sh builds under the number it tags only once the smoke gate has passed, and a preview
// as "preview <branch>" (HOR-512).
// git gets its arguments as an array, with no shell between (HOR-8580): cmd.exe doesn't take single quotes as quotes,
// so on Windows the ':!.claude' pathspec reached git with its quotes on, git failed, and every build there said "dev".
export const LABEL_GIT = {
  tag: ['tag', '--points-at', 'HEAD', '--list', 'build/*'],
  commit: ['rev-parse', '--short', 'HEAD'],
  changed: ['status', '--porcelain', '--untracked-files=no', '--', '.', ':!.claude'],
  time: ['show', '-s', '--format=%ct', 'HEAD'],
} as const;

const git = (root: string, args: readonly string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export function buildLabel(root: string) {
  try {
    const tag = git(root, LABEL_GIT.tag).split('\n').filter(Boolean).sort().at(-1);
    const id = process.env.D2_BUILD_ID || (tag ? tag.slice('build/'.length) : 'dev');
    return `${id} ·${git(root, LABEL_GIT.commit)}${git(root, LABEL_GIT.changed) ? '+' : ''}`;
  } catch {
    return 'dev';
  }
}

// The time of the commit the page is built from (git's committer time, unix seconds; 0 where git has none): a beta page
// says it beside its commit to the online server, which refuses one older than the page /next/ serves (HOR-8106,
// src/game/online/config.ts onlinePage).
export function commitTime(root: string) {
  try {
    const at = Number(git(root, LABEL_GIT.time));
    return Number.isSafeInteger(at) && at > 0 ? at : 0;
  } catch {
    return 0;
  }
}

/**
 * The newest release in public/changelog.json (its first entry): the build the beta's COPY MY LIVE SAVE names in its
 * calls to live (HOR-8709, src/game/online/config.ts liveCopyBuild), as live serves no "dev" build.
 */
export function newestRelease(root: string): string | undefined {
  try {
    const log = JSON.parse(readFileSync(join(root, 'public', 'changelog.json'), 'utf8')) as { build?: string }[];
    return log[0]?.build;
  } catch {
    return undefined;
  }
}

/**
 * The globals the front end reads, as a bundler's define: `__BUILD__` (src/game/build.ts), `__COMMIT_AT__` (the same)
 * , `__LIVE_RELEASE__` (src/game/online/config.ts) and `__D2S_RELEASE__`, the release's mark (src/provenance.ts, HOR-9404).
 * `build` is the page's label when the caller has it already.
 */
export function pageDefines(root: string, build = buildLabel(root)): Record<string, string> {
  return {
    __BUILD__: JSON.stringify(build),
    __COMMIT_AT__: JSON.stringify(commitTime(root)),
    __LIVE_RELEASE__: JSON.stringify(newestRelease(root) ?? ''),
    __D2S_RELEASE__: JSON.stringify(releaseMark(buildCommit(root))),
  };
}
