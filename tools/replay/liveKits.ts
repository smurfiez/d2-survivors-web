/**
 * The replay kits a server owes (HOR-9290): every build since KITS_SINCE whose `build/<id>` tag origin has (a build that
 * went out: downloads.sh pushes the tag with the installers) and whose kit the server doesn't serve. Players' apps
 * replay another build's runs only with its kit (online/src/playerKits.ts), so a build without one strands its jobs: on
 * 9 Dec live served kits up to 20261203.1 alone, five builds had none and about 19,000 jobs waited where no app could
 * take them, because putting a kit was a hand step nobody remembered. `deploy/live-release.sh` gate 7 now runs
 * `put-missing live`, and the release isn't done while a build owes its kit.
 *
 *   node tools/replay/liveKits.ts missing live|staging|candidate
 *       the builds owing a kit, one a line (read-only: `GET /v1/admin/kits`, `git ls-remote --tags origin`)
 *   node tools/replay/liveKits.ts put-missing live [--worktrees <dir>] [--dry-run]
 *       each owed kit made from its build's own checkout and put (kitPut.ts put), then the server asked again: exit 1
 *       while any build still owes one. A build's checkout is the detached worktree `<worktrees>/b-<id, . as ->-kits`,
 *       made from `build/<id>` where it's missing, the main checkout's node_modules linked into it. Live's from a
 *       person's terminal alone (kitPut.ts refuses without one), under tools/heavy-lock.sh (a kit's make is heavy;
 *       gate 7 runs under the release's own place).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, realpathSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deployEnv, SERVERS, type Target } from './bundle.ts';

/** The first build players' apps replay others' runs with a kit for (20261120.1's kit is its hooked replay, kitHooks.ts). */
export const KITS_SINCE = '20261120.1';
const BUILD_TAG = /^(?:refs\/tags\/)?build\/(\d{8}\.\d{1,4})(?:\^\{\})?$/;

/** Builds in release order: the date, then the day's number (20261205.10 after 20261205.2). */
export function compareBuilds(a: string, b: string): number {
  const [ad, an] = a.split('.');
  const [bd, bn] = b.split('.');
  return ad === bd ? Number(an) - Number(bn) : ad < bd ? -1 : 1;
}

/**
 * The builds owing a kit: each `build/<id>` among `tags` (bare `build/<id>`, `refs/tags/build/<id>`, or `git ls-remote`'s
 * lines, peeled `^{}` ones too) from `since` on, whose id isn't among `served`, once each, in release order.
 */
export function buildsOwingKits(served: Iterable<string>, tags: Iterable<string>, since = KITS_SINCE): string[] {
  const have = new Set(served);
  const owed = new Set<string>();
  for (const line of tags) {
    const id = BUILD_TAG.exec(line.trim().split(/\s+/).pop() ?? '')?.[1];
    if (id && compareBuilds(id, since) >= 0 && !have.has(id)) owed.add(id);
  }
  return [...owed].sort(compareBuilds);
}

/** The folder build `build`'s kit is made from: `<worktrees>/b-20261204-1-kits` for 20261204.1. */
export const kitWorktree = (worktrees: string, build: string) => join(worktrees, `b-${build.replace('.', '-')}-kits`);

const root = fileURLToPath(new URL('../..', import.meta.url));
const git = (args: string[], cwd = root) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** The builds `target`'s server serves a kit of (its admin view, read fresh, read-only). Throws where it doesn't say. */
async function kitsServed(target: Target, env: NodeJS.ProcessEnv): Promise<string[]> {
  const name = `ONLINE_${target.toUpperCase()}_ADMIN_KEY`;
  const key = env[name];
  if (!key) throw new Error(`no ${name} in .env.deploy, so ${target}'s server can't be asked which kits it serves`);
  const base = (env.D2S_ONLINE_BASE ?? SERVERS[target]).replace(/\/$/, '');
  const response = await fetch(`${base}/v1/admin/kits`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${target}'s server answered ${response.status} to GET /v1/admin/kits`);
  const { kits } = (await response.json()) as { kits: { build: string }[] };
  return kits.map((k) => k.build);
}

/** The build tags origin has: the builds that went out (a tag made and not pushed is a build that didn't). */
const pushedTags = () => git(['ls-remote', '--tags', 'origin', 'refs/tags/build/*']).split('\n');

async function owing(target: Target, env: NodeJS.ProcessEnv) {
  const served = await kitsServed(target, env);
  return { served, owed: buildsOwingKits(served, pushedTags()) };
}

/** Build `build`'s checkout for its kit, made where it's missing and checked to be that build's commit. */
function checkout(worktrees: string, build: string): string {
  const dir = kitWorktree(worktrees, build);
  const tag = `refs/tags/build/${build}`;
  try {
    git(['rev-parse', '-q', '--verify', tag]);
  } catch {
    git(['fetch', '-q', 'origin', `${tag}:${tag}`]);
  }
  const commit = git(['rev-parse', `${tag}^{commit}`]);
  if (!existsSync(dir)) {
    git(['worktree', 'add', '-q', '--detach', dir, `${tag}^{commit}`]);
    console.log(`made: ${dir}, detached at build/${build} (${commit.slice(0, 9)})`);
  }
  if (!existsSync(join(dir, 'src/game/Game.ts'))) throw new Error(`${dir} is there and holds no checkout of the game: move it away, and it's made again`);
  const there = git(['rev-parse', 'HEAD'], dir);
  if (there !== commit) throw new Error(`${dir} is at ${there.slice(0, 9)}, not build/${build}'s ${commit.slice(0, 9)}: git -C "${dir}" checkout --detach ${tag}`);
  if (!existsSync(join(dir, 'node_modules'))) {
    const main = dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir']));
    const from = [join(main, 'node_modules'), join(root, 'node_modules')].find(existsSync);
    if (!from) throw new Error(`no node_modules in the main checkout (${main}) to link into ${dir}`);
    symlinkSync(realpathSync(from), join(dir, 'node_modules'));
    console.log(`linked: ${join(dir, 'node_modules')} <- ${from}`);
  }
  return dir;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
  };
  const [what, target] = args;
  if (!(what === 'missing' || what === 'put-missing') || !target || !(target in SERVERS)) {
    console.error('usage: node tools/replay/liveKits.ts missing staging|candidate|live | put-missing live [--worktrees <dir>] [--dry-run]');
    process.exit(2);
  }
  const t = target as Target;
  const env = deployEnv();
  const dry = args.includes('--dry-run');
  const worktrees = opt('worktrees') ?? env.D2S_WORKTREES ?? join(ROOT, '..');
  let found: { served: string[]; owed: string[] };
  try {
    found = await owing(t, env);
  } catch (error) {
    console.error(`FAILED: which builds owe a kit wasn't found: ${(error as Error).message}`);
    process.exit(1);
  }
  if (what === 'missing') {
    for (const b of found.owed) console.log(b);
    process.exit(0);
  }
  if (!found.owed.length) {
    console.log(`ok: ${t}'s server serves a kit of every build since ${KITS_SINCE} that went out (${found.served.length} served)`);
    process.exit(0);
  }
  console.log(`${t}'s server serves no kit of ${found.owed.length} build${found.owed.length > 1 ? 's' : ''} that went out: ${found.owed.join(', ')}`);
  if (dry) {
    for (const b of found.owed) console.log(`would put build ${b}'s kit, made from ${kitWorktree(worktrees, b)}${existsSync(kitWorktree(worktrees, b)) ? '' : ` (made first, detached at build/${b})`}: node tools/replay/kitPut.ts put ${t} --build ${b} --root ${kitWorktree(worktrees, b)}`);
    process.exit(0);
  }
  if (t === 'live' && !(process.stdin.isTTY || (process.env.D2S_OWNER_WORD ?? '').length >= 20)) { // or the owner's written word (D2S_OWNER_WORD, the owner 16 Dec: deploy/live-release.md)
    console.error("put-missing live: from a person's terminal only");
    process.exit(1);
  }
  const failed: string[] = [];
  for (const b of found.owed) {
    console.log(`\n-- build ${b}'s kit`);
    try {
      const dir = checkout(worktrees, b);
      // This checkout's kitPut.ts (the release's, the newest), on that build's code. Every kit put that can be: one
      // that fails doesn't keep the rest's jobs stranded.
      const put = spawnSync(process.execPath, [join(root, 'tools/replay/kitPut.ts'), 'put', t, '--build', b, '--root', dir], { cwd: root, stdio: 'inherit' });
      if (put.status !== 0) failed.push(`${b} (kitPut.ts put said why, above)`);
    } catch (error) {
      failed.push(`${b} (${(error as Error).message})`);
    }
  }
  const after = await owing(t, env).catch((error: Error) => ({ served: [], owed: [`? (the server wasn't asked again: ${error.message})`] }));
  if (after.owed.length) {
    console.error(`FAILED: ${t}'s server still serves no kit of ${after.owed.join(', ')}${failed.length ? `; failed: ${failed.join('; ')}` : ''}`);
    process.exit(1);
  }
  console.log(`ok: ${t}'s server serves a kit of every build since ${KITS_SINCE} that went out (put now: ${found.owed.join(', ')})`);
}
