// Live's online server updated on our own box (tools/selfhost/update-live.sh, deploy/selfhost.md "Deploys after the
// switch"), and nothing deploying live to Cloudflare by mistake since (online/liveGuard.ts, deploy/online.sh). The script
// runs whole in a scratch checkout with its tools stood in for: ssh answers as the box would and logs each command,
// curl answers live's /health, maintenance.ts and box-image.sh log their calls; a pty types at its prompt.
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

interface Run {
  /** Its arguments; a function of the scratch checkout's commits where one is named. */
  args?: string[] | ((c: Commits) => string[]);
  /** What's typed at the prompt; the default "live". */
  typed?: string;
  /** No terminal at all (an agent's command). */
  noTty?: boolean;
  /** D2S_OWNER_WORD: the owner's written word for this run (16 Dec). */
  ownerWord?: string;
  /** The new image's server never answers through Cloudflare once started; the image before does. */
  brokenNew?: boolean;
  /** Neither image answers. */
  brokenBoth?: boolean;
  /** The board reset's admin call fails. */
  resetFails?: boolean;
  /** Online held for an update already (docs/runbooks/set-up-a-server.md's window): the warn finds it held. */
  heldAlready?: boolean;
  /** HOR-9080: how deploy/downloads.sh --swap ends: 0 swapped and checked, 1 nothing swapped, 3 swapped with a problem
   * after, `1-after` swapped and its call failed anyway. Its dry run (the check at 1) fails with `stage-missing`. */
  swap?: '0' | '1' | '3' | '1-after' | 'stage-missing';
  /** The build live's installers are on (deploy/feeds.ts live-build). */
  liveInstallers?: string;
  /** The checkout's commit tagged as a build (desktop:dist tags the release's). */
  tag?: string;
  /** HOR-9400: the running image's commit tag, of the checkout's commits (`before`, HEAD's parent; `side`, a branch off
   * it HEAD lacks; `head`) or a name; `before` unset. */
  running?: (c: Commits) => string;
  /** The box's ledger of what went live; null, none on the box; `before` alone unset. */
  ledger?: ((c: Commits) => string) | null;
  /** The running image changes after the first read (another update meanwhile): during the `build` or at the `hold`. */
  swappedAt?: 'build' | 'hold';
}

/** The scratch checkout's commits: `before` went live, `side` is a branch off it HEAD lacks, `head` is this build. */
interface Commits {
  before: string;
  side: string;
  head: string;
}

async function update(o: Run = {}) {
  const base = mkdtempSync(join(tmpdir(), 'd2s-update-live-'));
  const dir = join(base, 'repo');
  const log = join(base, 'calls.log');
  const flag = (name: string) => join(base, name);
  try {
    mkdirSync(join(dir, 'tools/selfhost'), { recursive: true });
    mkdirSync(join(dir, 'online'), { recursive: true });
    mkdirSync(join(base, 'bin'), { recursive: true });
    copyFileSync(join(ROOT, 'tools/selfhost/update-live.sh'), join(dir, 'tools/selfhost/update-live.sh'));
    const L = JSON.stringify(log);
    writeFileSync(join(dir, 'tools/selfhost/box-image.sh'), `echo "box-image $*" >> ${L}\n${o.swappedAt === 'build' ? `touch ${JSON.stringify(flag('swapped'))}\n` : ''}echo "  built"\necho d2s-online:new1234\n`);
    // maintenance.ts: each call logged; the warn's state file says the server took the notice.
    writeFileSync(
      join(dir, 'online/maintenance.ts'),
      `import { appendFileSync, writeFileSync } from 'node:fs';\nconst a = process.argv.slice(2);\nappendFileSync(${L}, 'maint ' + a.join(' ') + ' by=' + process.env.D2S_UPDATE_BY + '\\n');\nif (a[1] === 'warn') writeFileSync(a[2], '{"found":"${o.heldAlready ? 'held' : 'open'}"}');\n${o.swappedAt === 'hold' ? `if (a[1] === 'hold') writeFileSync(${JSON.stringify(flag('swapped'))}, '');\n` : ''}${o.resetFails ? "if (a[1] === 'board-reset') process.exit(1);\n" : ''}`,
    );
    writeFileSync(join(dir, '.env.deploy'), 'D2_DEPLOY_KEY=/dev/null\nD2_REPLAY_HOST=root@203.0.113.9\nONLINE_LIVE_ADMIN_KEY=k\nONLINE_STAGING_ADMIN_KEY=s\nD2_DEPLOY_HOST=deploy@vps.test\nD2_DEPLOY_DIR=/home/deploy/d2survivors.example/dist\n');
    // The installers' side (HOR-9080): downloads.sh --swap and its dry run, feeds.ts live-build, box-beta.sh image; the
    // deploy server's dist link is the file `serving`.
    mkdirSync(join(dir, 'deploy'), { recursive: true });
    const serving = JSON.stringify(flag('serving'));
    writeFileSync(flag('serving'), 'releases/20261204.1');
    writeFileSync(
      join(dir, 'deploy/downloads.sh'),
      [
        `echo "downloads $*" >> ${L}`,
        `if [ "$2" = --dry-run ]; then ${o.swap === 'stage-missing' ? 'echo "Nothing staged for 20261205.1" >&2; exit 1' : 'echo "Dry run of the swap: staged"; exit 0'}; fi`,
        `case "${o.swap ?? '0'}" in 1) echo "Nothing swapped" >&2; exit 1 ;; 3) echo releases/20261205.1 > ${serving}; exit 3 ;; 1-after) echo releases/20261205.1 > ${serving}; exit 1 ;; *) echo releases/20261205.1 > ${serving}; echo SWAPPED ;; esac`,
      ].join('\n'),
    );
    writeFileSync(join(dir, 'deploy/release-remote.sh'), '# stood in: the ssh stand-in answers its rollback\n');
    writeFileSync(join(dir, 'deploy/feeds.ts'), `if (process.argv[2] === 'live-build') console.log(${JSON.stringify(o.liveInstallers ?? '20261204.1')});\n`);
    writeFileSync(join(dir, 'tools/selfhost/box-beta.sh'), `echo "box-beta $*" >> ${L}\necho d2s-online-beta:new1234\n`);
    writeFileSync(join(dir, '.gitignore'), '.env.deploy\n');
    const sh = (name: string, body: string) => {
      writeFileSync(join(base, 'bin', name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(base, 'bin', name), 0o755);
    };
    // The box's unit as live's reads (HOR-8860): a comment naming --shards 4 above an ExecStart of --shards 6.
    writeFileSync(flag('unit'), BOX_UNIT);
    // ssh: the remote command (its last argument) logged and answered as the box would.
    const down = JSON.stringify(flag('public-down'));
    sh(
      'ssh',
      [
        'c="${@: -1}"',
        `printf 'ssh %s\\n' "\${c//$'\\n'/ }" >> ${L}`,
        `case "$c" in`,
        `  "cat /etc/systemd/system/d2s-online.service") cat ${JSON.stringify(flag('unit'))} ;;`,
        `  *"went-live; else"*) cat ${JSON.stringify(flag('ledger'))} ;;`,
        `  *"docker inspect d2s-online"*) [ -f ${JSON.stringify(flag('swapped'))} ] && echo sha256:other || echo sha256:old ;;`,
        `  "cat /etc/systemd/system/d2s-online-beta.service") echo 'ExecStart=/usr/bin/docker run d2s-online-beta:current --port 8810 --shards 1' ;;`,
        `  *"sed -n 's/^MIN_BUILD=//p'"*) echo 20261204.1 ;;`,
        `  "readlink '"*"/dist'") cat ${JSON.stringify(flag('serving'))} ;;`,
        `  "bash -s -- '"*"' rollback "*) echo "releases/\${c##* }" > ${JSON.stringify(flag('serving'))} ;;`,
        `  *"docker image inspect"*) echo "d2s-online:$(cat ${JSON.stringify(flag('running'))}) d2s-online:current" ;;`,
        `  *"docker tag d2s-online:rollback d2s-online:current"*) ${o.brokenNew ? `rm -f ${down}` : ':'} ;;`,
        `  *"systemctl start d2s-online"*) ${o.brokenNew || o.brokenBoth ? `touch ${down}` : ':'} ;;`,
        `  *"/health"*) echo "  every shard answers" ;;`,
        `esac`,
        'exit 0',
      ].join('\n'),
    );
    sh('curl', `echo "curl $*" >> ${L}\n[ -f ${down} ] && exit 7\ncase "$*" in *api-staging*) e=staging ;; *) e=live ;; esac\necho '{"ok":true,"service":"d2s-online","environment":"'$e'"}'`);
    sh('sleep', 'exit 0');
    writeFileSync(log, '');
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-q', '-m', 'what went live');
    git('checkout', '-q', '-b', 'side');
    writeFileSync(join(dir, 'side.txt'), 'a fix on another branch\n');
    git('add', 'side.txt');
    git('commit', '-q', '-m', 'the fix on batch/next');
    git('checkout', '-q', 'main');
    writeFileSync(join(dir, 'fix.txt'), 'the fix\n');
    git('add', 'fix.txt');
    git('commit', '-q', '-m', 'the server fix');
    if (o.tag) git('tag', `build/${o.tag}`);
    const commits: Commits = { before: git('rev-parse', '--short', 'HEAD~1'), side: git('rev-parse', '--short', 'side'), head: git('rev-parse', '--short', 'HEAD') };
    writeFileSync(flag('running'), (o.running ?? ((c) => c.before))(commits));
    writeFileSync(flag('ledger'), o.ledger === null ? '#none\n' : `${(o.ledger ?? ((c) => `${c.before} 2026-12-13T08:00:00Z`))(commits)}\n`);
    const env = { ...process.env, PATH: `${join(base, 'bin')}:${process.env.PATH}`, WORK: join(base, 'work') };
    delete (env as Record<string, string | undefined>).D2S_ONLINE_BASE;
    delete (env as Record<string, string | undefined>).D2S_OWNER_WORD;
    if (o.ownerWord !== undefined) (env as Record<string, string>).D2S_OWNER_WORD = o.ownerWord;
    const script = join(dir, 'tools/selfhost/update-live.sh');
    const result = await new Promise<{ code: number; out: string }>((done) => {
      const args = typeof o.args === 'function' ? o.args(commits) : (o.args ?? []);
      const [file, argv] = o.noTty ? ['sh', [script, ...args]] : ['python3', ['-c', 'import pty, sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)', 'sh', script, ...args]];
      const child = execFile(file, argv as string[], { env, cwd: dir }, (error, stdout, stderr) => done({ code: error ? Number((error as { code?: number }).code ?? 1) : 0, out: stdout + stderr }));
      child.stdin!.end(o.typed ?? 'live\n');
    });
    return { ...result, calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean), commits };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/**
 * Live's box's unit on 30 Nov (HOR-8860), as far as the shards go: its comment still says four, its ExecStart (its lines
 * continued) runs six. The script took the comment's 4.
 */
const BOX_UNIT = `[Unit]
Description=D2 Survivors online server (live, on our own box)
# --shards 4: four workerd processes (online/src/shards.ts), shard 0 with D1, the gate, the queue and the crons, shards
# 1-3 with the account objects. --shards 1 is the one process as before, after
# tools/selfhost/reshard.ts --shards 1 with the server stopped.
[Service]
ExecStartPre=-/usr/bin/docker rm -f d2s-online
ExecStart=/usr/bin/docker run --rm --name d2s-online --init \\
  --network host \\
  --log-driver journald \\
  d2s-online:current --shards 6
ExecStop=/usr/bin/docker stop --time 30 d2s-online
`;

/** Each pattern matches a call after the one the pattern before it matched. */
function inOrder(calls: string[], patterns: RegExp[]) {
  let at = -1;
  for (const p of patterns) {
    const next = calls.findIndex((c, i) => i > at && p.test(c));
    expect(next, `${p} after call ${at} in\n${calls.join('\n')}`).toBeGreaterThan(at);
    at = next;
  }
}

const changedLive = (calls: string[]) => calls.some((c) => /^maint |systemctl (stop|start|restart)|docker tag d2s-online:new|box-image/.test(c));

describe('tools/selfhost/update-live.sh', { timeout: 30_000 }, () => {
  it("refuses without a person's terminal, before it reads .env.deploy or reaches the box", async () => {
    const r = await update({ noTty: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain("only from a person's terminal");
    expect(r.calls).toEqual([]);
    const script = read('tools/selfhost/update-live.sh');
    expect(script.indexOf('[ ! -t 0 ]')).toBeLessThan(script.indexOf('. "$ENV_FILE"'));
  });

  it("runs with no terminal on the owner's written word, printed in place of the prompt (the owner, 16 Dec)", async () => {
    const word = 'the owner, chat 16 Dec 23:10: YES RELEASE TONIGHT WITHOUT MY MANUAL INTERVENTION';
    const r = await update({ noTty: true, ownerWord: word, typed: '' });
    expect(r.out).not.toContain("only from a person's terminal");
    expect(r.out).toContain(`on the owner's written word (D2S_OWNER_WORD): ${word}`);
    expect(r.out).not.toContain('Not confirmed');
    expect(r.calls.length).toBeGreaterThan(0);
  });

  it('a word too short to be his is no word: refused without a terminal', async () => {
    const r = await update({ noTty: true, ownerWord: 'yes' });
    expect(r.code).toBe(1);
    expect(r.out).toContain("only from a person's terminal");
    expect(r.calls).toEqual([]);
  });

  it('asks for a typed "live" after its checks, and changes nothing on any other answer', async () => {
    const r = await update({ typed: 'yes\n' });
    expect(r.code).toBe(1);
    expect(r.out).toContain('Type "live"');
    expect(r.out).toContain('Not confirmed: nothing changed.');
    expect(changedLive(r.calls), r.calls.join('\n')).toBe(false);
  });

  it('the update in order: the image before tagged for the rollback, the build, warned, held, stopped, :current, migrations, started, every shard, Cloudflare, open', async () => {
    const r = await update();
    expect(r.code, r.out).toBe(0);
    inOrder(r.calls, [
      /^ssh cat \/etc\/systemd\/system\/d2s-online\.service$/,
      /^ssh docker inspect d2s-online/,
      /^ssh docker tag sha256:old d2s-online:rollback$/,
      /^box-image /,
      /^maint live baseline .* by=tools\/selfhost\/update-live\.sh$/,
      /^maint live warn .* --in 2 --for 5 /,
      /^maint live wait /,
      /^maint live hold /,
      /^ssh systemctl stop d2s-online$/,
      /^ssh docker tag d2s-online:new1234 d2s-online:current$/,
      /^ssh docker run .*wrangler d1 migrations apply DB --local -c online\/selfhost\.wrangler\.toml --persist-to \/data/,
      /^ssh systemctl start d2s-online$/,
      /^ssh n=6; .*\/health/,
      /^curl -s -m 5 https:\/\/api\.d2survivors\.example\/health$/,
      /^maint live release [^ ]+ by=/,
      /^maint live watch /,
    ]);
    expect(r.calls.some((c) => c.includes('reshard.ts'))).toBe(false);
    expect(r.calls.some((c) => c.includes('d2s-online:rollback d2s-online:current'))).toBe(false);
    expect(r.out).toContain("live's online server is d2s-online:new1234");
  });

  it('--in and --for reach the warning; --reshard N moves the objects, the unit and Caddy before the start', async () => {
    const r = await update({ args: ['--in', '5', '--for', '10', '--reshard', '4'] });
    expect(r.code, r.out).toBe(0);
    inOrder(r.calls, [
      /^maint live warn .* --in 5 --for 10 /,
      /^ssh systemctl stop d2s-online$/,
      /^ssh cp \/etc\/systemd\/system\/d2s-online\.service \/root\/d2s-online-unit\.before-reshard/,
      /^ssh docker run --rm --network host .*tools\/selfhost\/reshard\.ts --state \/data --shards 4$/,
      /--shards 4\/' \/etc\/systemd\/system\/d2s-online\.service .*reverse_proxy 127\.0\.0\.1:8800 127\.0\.0\.1:8801 127\.0\.0\.1:8802 \{.*systemctl reload caddy/,
      /^ssh systemctl start d2s-online$/,
      /^ssh n=4; /,
      /^maint live release /,
    ]);
    expect(r.out).toContain('deploy/selfhost/d2s-online.service');
  });

  it('--board-reset-above N starts the boards over past N while online is still held, once the new server answers, last before the open', async () => {
    // The release of 28 Nov (HOR-8337's tier boxes): made before the open, so every run begun after the reset is the new
    // build's (boardReset.ts resetDrops, by the run's start); "within a minute of the open" by hand left a gap.
    const r = await update({ args: ['--board-reset-above', '249'] });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('the boards started over past T249');
    inOrder(r.calls, [
      /^maint live hold /,
      /^ssh systemctl start d2s-online$/,
      /^curl -s -m 5 https:\/\/api\.d2survivors\.example\/health$/,
      /^maint live board-reset [^ ]+ 249 by=tools\/selfhost\/update-live\.sh$/,
      /^maint live release [^ ]+ by=/,
    ]);
    // Without it, no reset.
    expect((await update()).calls.some((c) => / board-reset /.test(c))).toBe(false);
    expect((await update({ args: ['--board-reset-above', 'x'] })).code).toBe(2);
  });

  it('a board reset that fails leaves online held, the new server up, and says what to run', async () => {
    const r = await update({ args: ['--board-reset-above', '249'], resetFails: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain('online is HELD');
    expect(r.out).toContain('board-reset');
    expect(r.calls.some((c) => /^maint live release /.test(c))).toBe(false);
    expect(r.calls.some((c) => c.includes('d2s-online:rollback d2s-online:current'))).toBe(false);
  });

  it("a new image that doesn't answer: rolled back on its own, still held, the image before started and checked, then open with the rolled-back line", async () => {
    const r = await update({ brokenNew: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain('ROLLED BACK');
    inOrder(r.calls, [
      /^maint live hold /,
      /^ssh systemctl start d2s-online$/,
      /^curl -s -m 5 https:\/\/api\.d2survivors\.example\/health$/,
      /^ssh systemctl stop d2s-online$/,
      /^ssh docker tag d2s-online:rollback d2s-online:current && systemctl start d2s-online$/,
      /^maint live release [^ ]+ --rolled-back /,
    ]);
    expect(r.calls.filter((c) => /^maint live release /.test(c))).toHaveLength(1);
  });

  it('--keep-held: the server updated and checked inside a hold already there, online left held, the commands to open or go back said', async () => {
    // docs/runbooks/set-up-a-server.md's one window: the move holds online, this updates the server, the apps go up, then one open.
    const r = await update({ args: ['--keep-held', '--for', '40'], heldAlready: true });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('online LEFT HELD at the end');
    inOrder(r.calls, [
      /^maint live warn .* --in 2 --for 40 /,
      /^maint live hold /,
      /^ssh systemctl stop d2s-online$/,
      /^ssh docker tag d2s-online:new1234 d2s-online:current$/,
      /^ssh systemctl start d2s-online$/,
      /^curl -s -m 5 https:\/\/api\.d2survivors\.example\/health$/,
    ]);
    expect(r.calls.some((c) => /^maint live (release|watch) /.test(c)), r.calls.join('\n')).toBe(false);
    expect(r.out).toContain('online left HELD (--keep-held)');
    expect(r.out).toMatch(/node online\/maintenance\.ts live release \S+held-\S+\.json /);
    expect(r.out).toContain('docker tag d2s-online:rollback d2s-online:current');
    expect(r.out).not.toContain('Stopped with online HELD');
    // A reshard's way back isn't one swap: not with --keep-held.
    expect((await update({ args: ['--keep-held', '--reshard', '4'] })).code).toBe(2);
  });

  it('--keep-held still rolls back on its own and opens on the image before when the new one fails', async () => {
    const r = await update({ args: ['--keep-held'], heldAlready: true, brokenNew: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain('ROLLED BACK');
    expect(r.calls.filter((c) => /^maint live release [^ ]+ --rolled-back /.test(c))).toHaveLength(1);
  });

  // The short hold (HOR-9080; the owner, 4 Dec: "the online downtime needs to be much much shorter"): MIN_BUILD in the
  // server's own restart, the staged installers renamed in before the open, everything else before the hold.
  it('--min-build writes MIN_BUILD into the env file with the server stopped, in the same restart as the image, the file before kept', async () => {
    const r = await update({ args: ['--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1' });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('MIN_BUILD: 20261204.1 now, 20261205.1 from this restart');
    inOrder(r.calls, [
      /^maint live hold /,
      /^ssh systemctl stop d2s-online$/,
      /^ssh docker tag d2s-online:new1234 d2s-online:current$/,
      /^ssh set -e; cp -p \/etc\/d2s-online\.env \/etc\/d2s-online\.env\.before-update; .*sed -i 's\/\^MIN_BUILD=\.\*\/MIN_BUILD=20261205\.1\/' \/etc\/d2s-online\.env/,
      /^ssh systemctl start d2s-online$/,
    ]);
    // One restart: no second stop or start after the env file.
    expect(r.calls.filter((c) => /^ssh systemctl (stop|start|restart) /.test(c))).toHaveLength(2);
    expect(r.out).toContain('MIN_BUILD 20261205.1');
  });

  it('--installers: the staged swap checked before anything, then renamed in once every shard answers, still held, before the open', async () => {
    const r = await update({ args: ['--in', '10', '--for', '10', '--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1' });
    expect(r.code, r.out).toBe(0);
    inOrder(r.calls, [
      /^downloads --swap --dry-run$/,
      /^ssh readlink '\/home\/deploy\/d2survivors\.example\/dist'$/,
      /^box-image /,
      /^maint live warn .* --in 10 --for 10 /,
      /^maint live hold /,
      /^ssh systemctl start d2s-online$/,
      /^curl -s -m 5 https:\/\/api\.d2survivors\.example\/health$/,
      /^downloads --swap$/,
      /^maint live release [^ ]+ by=/,
      /^maint live watch /,
    ]);
    // The dry run's check came before the typed word, nothing changed on a refusal.
    expect(r.calls.findIndex((c) => c === 'downloads --swap --dry-run')).toBeLessThan(r.calls.findIndex((c) => c.startsWith('box-image')));
    expect(r.out).toContain('the installers 20261205.1 live');
    expect(r.out).toContain('deploy/live-release.sh --skip-server --from 7');
    expect(r.calls.some((c) => / rollback /.test(c))).toBe(false);
  });

  it('--installers refuses before anything changes: not the build\'s commit, nothing staged, MIN_BUILD above the installers', async () => {
    const untagged = await update({ args: ['--installers', '20261205.1'] });
    expect(untagged.code).toBe(1);
    expect(untagged.out).toContain("isn't build 20261205.1's commit");
    expect(changedLive(untagged.calls)).toBe(false);
    const unstaged = await update({ args: ['--installers', '20261205.1'], tag: '20261205.1', swap: 'stage-missing' });
    expect(unstaged.code).toBe(1);
    expect(unstaged.out).toContain("isn't staged to swap");
    expect(changedLive(unstaged.calls)).toBe(false);
    expect((await update({ args: ['--min-build', '20261206.1', '--installers', '20261205.1'], tag: '20261205.1' })).code).toBe(2);
    // MIN_BUILD alone above the installers live now: every app refused with nothing to update to.
    const alone = await update({ args: ['--min-build', '20261205.1'], liveInstallers: '20261204.1' });
    expect(alone.code).toBe(1);
    expect(alone.out).toContain('above the installers live serves (20261204.1)');
    expect(changedLive(alone.calls)).toBe(false);
    // At or below them it goes.
    expect((await update({ args: ['--min-build', '20261204.1'], liveInstallers: '20261204.1' })).code).toBe(0);
    expect((await update({ args: ['--reshard', '4', '--installers', '20261205.1'] })).code).toBe(2);
  });

  it('a swap that renamed nothing rolls everything back on its own: the server and its env file before, then open rolled back', async () => {
    const r = await update({ args: ['--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1', swap: '1' });
    expect(r.code).toBe(1);
    inOrder(r.calls, [
      /^downloads --swap$/,
      /^ssh systemctl stop d2s-online$/,
      /^ssh cp -p \/etc\/d2s-online\.env\.before-update \/etc\/d2s-online\.env/,
      /^ssh docker tag d2s-online:rollback d2s-online:current && systemctl start d2s-online$/,
      /^maint live release [^ ]+ --rolled-back /,
    ]);
    // Nothing was renamed: the installers aren't rolled back.
    expect(r.calls.some((c) => / rollback 20261204\.1/.test(c))).toBe(false);
    expect(r.out).toContain('ROLLED BACK: the installers before (20261204.1)');
  });

  it('a swap that renamed and then failed puts the installers before back first (one rename), then the server, then open', async () => {
    const r = await update({ args: ['--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1', swap: '1-after' });
    expect(r.code).toBe(1);
    inOrder(r.calls, [
      /^downloads --swap$/,
      /^ssh bash -s -- '\/home\/deploy\/d2survivors\.example' rollback 20261204\.1$/,
      /^ssh cp -p \/etc\/d2s-online\.env\.before-update \/etc\/d2s-online\.env/,
      /^ssh docker tag d2s-online:rollback d2s-online:current && systemctl start d2s-online$/,
      /^maint live release [^ ]+ --rolled-back /,
    ]);
    expect(r.out).toContain('the installers live: 20261204.1');
  });

  it('a swap whose check after found a problem leaves online HELD, the installers live, both ways said', async () => {
    const r = await update({ args: ['--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1', swap: '3' });
    expect(r.code).toBe(1);
    expect(r.out).toContain('Online is HELD');
    expect(r.out).toMatch(/node online\/maintenance\.ts live release \S+held-\S+\.json/);
    expect(r.out).toContain("rollback 20261204.1\" < deploy/release-remote.sh");
    expect(r.out).toContain('cp -p /etc/d2s-online.env.before-update /etc/d2s-online.env && systemctl stop d2s-online');
    expect(r.calls.some((c) => /^maint live release /.test(c))).toBe(false);
    expect(r.calls.some((c) => c.includes('d2s-online:rollback d2s-online:current'))).toBe(false);
    expect(r.out).not.toContain('Stopped with online HELD');
  });

  it('a new image that never answers rolls back with its env file before, and the installers are never swapped', async () => {
    const r = await update({ args: ['--min-build', '20261205.1', '--installers', '20261205.1'], tag: '20261205.1', brokenNew: true });
    expect(r.code).toBe(1);
    expect(r.calls).not.toContain('downloads --swap');
    inOrder(r.calls, [/^ssh cp -p \/etc\/d2s-online\.env\.before-update /, /^maint live release [^ ]+ --rolled-back /]);
    expect(r.out).toContain('The installers weren\'t swapped: 20261204.1 stay live');
  });

  it('--env staging: the beta server on the box (its unit, image, port, env file and admin calls), never live\'s; its installers a rehearsal site', async () => {
    const r = await update({ args: ['--env', 'staging', '--min-build', '20261101.1', '--installers', '20261205.1', '--rehearsal-site', '/home/deploy/rehearse/d2survivors.example', '--rehearse-rollback'], tag: '20261205.1', typed: 'staging\n', swap: '0' });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain('Type "staging"');
    inOrder(r.calls, [
      /^ssh cat \/etc\/systemd\/system\/d2s-online-beta\.service$/,
      /^ssh docker tag sha256:old d2s-online-beta:rollback$/,
      /^downloads --swap --dry-run --rehearsal-site \/home\/deploy\/rehearse\/d2survivors\.example$/,
      /^ssh readlink '\/home\/deploy\/rehearse\/d2survivors\.example\/dist'$/,
      /^box-beta image$/,
      /^maint staging hold /,
      /^ssh systemctl stop d2s-online-beta$/,
      /^ssh set -e; cp -p \/etc\/d2s-online-beta\.env .*MIN_BUILD=20261101\.1/,
      /^ssh systemctl start d2s-online-beta$/,
      /^ssh n=1; .*8810/,
      /^curl -s -m 5 https:\/\/api-staging\.d2survivors\.example\/health$/,
      /^downloads --swap --rehearsal-site /,
      /^ssh bash -s -- '\/home\/deploy\/rehearse\/d2survivors\.example' rollback 20261204\.1$/,
      /^ssh cp -p \/etc\/d2s-online-beta\.env\.before-update \/etc\/d2s-online-beta\.env/,
      /^ssh docker tag d2s-online-beta:rollback d2s-online-beta:current && systemctl start d2s-online-beta$/,
      /^maint staging release [^ ]+ --rolled-back /,
    ]);
    expect(r.calls.filter((c) => /^maint live |d2s-online\.service|\/etc\/d2s-online\.env|'\/home\/deploy\/d2survivors\.example/.test(c))).toEqual([]);
    expect(r.calls.some((c) => c.startsWith('box-image'))).toBe(false);
    // Live's /download/ is never a staging run's, and the rehearsal flags are staging's alone.
    expect((await update({ args: ['--env', 'staging', '--installers', '20261205.1'], tag: '20261205.1' })).code).toBe(2);
    expect((await update({ args: ['--rehearse-rollback', '--installers', '20261205.1'], tag: '20261205.1' })).code).toBe(2);
  });

  it("--rehearsal-from: another checkout's installers rehearsed from this branch, its build tag checked instead of HEAD's", async () => {
    const other = mkdtempSync(join(tmpdir(), 'release-'));
    try {
      mkdirSync(join(other, 'release'), { recursive: true });
      writeFileSync(join(other, 'release/latest.yml'), "version: '0.0.0'\n");
      const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: other, encoding: 'utf8' }).trim();
      git('init', '-q', '-b', 'main');
      git('add', '-A');
      git('commit', '-q', '-m', 'the release');
      git('tag', 'build/20261205.1');
      git('commit', '-q', '--allow-empty', '-m', 'a baseline above the tag');
      const site = ['--rehearsal-site', '/home/deploy/rehearse/d2survivors.example'];
      const r = await update({ args: ['--env', 'staging', '--min-build', 'none', '--installers', '20261205.1', ...site, '--rehearsal-from', other], typed: 'staging\n', swap: '0' });
      expect(r.code, r.out).toBe(0);
      inOrder(r.calls, [/^downloads --swap --dry-run --rehearsal-site \S+ --rehearsal-from \S*release-/, /^downloads --swap --rehearsal-site \S+ --rehearsal-from \S*release-/, /^maint staging release /]);
      // Another build than the checkout holds is refused before anything changes; the flag is a rehearsal site's alone.
      const wrong = await update({ args: ['--env', 'staging', '--installers', '20261206.1', ...site, '--rehearsal-from', other], typed: 'staging\n', swap: '0' });
      expect(wrong.code).toBe(1);
      expect(wrong.out).toContain("build isn't 20261206.1");
      expect(changedLive(wrong.calls) || wrong.calls.some((c) => /^maint |systemctl/.test(c))).toBe(false);
      expect((await update({ args: ['--env', 'staging', '--installers', '20261205.1', '--rehearsal-from', other] })).code).toBe(2);
      expect((await update({ args: ['--installers', '20261205.1', '--rehearsal-from', other] })).code).toBe(2);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("reads the box's shards from its unit's ExecStart, never a comment's (HOR-8860): every one of the 6 ports checked", async () => {
    const r = await update();
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("the box's unit: --shards 6");
    expect(r.calls.some((c) => c.startsWith('ssh n=6; '))).toBe(true);
    expect(r.calls.some((c) => c.startsWith('ssh n=4; '))).toBe(false);
  });

  it('a rollback after a reshard goes back to the ExecStart\'s count, and a reshard rewrites ExecStart alone, never a comment', async () => {
    const r = await update({ args: ['--reshard', '4'], brokenNew: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain("the box's unit: --shards 6, to be 4");
    inOrder(r.calls, [
      /reshard\.ts --state \/data --shards 4$/,
      /sed -E -i '\/\^\[\[:space:\]\]\*\[#;\]\/!s\/--shards \[0-9\]\+\/--shards 4\/' /,
      /^ssh systemctl stop d2s-online$/,
      /reshard\.ts --state \/data --shards 6$/,
      /unit and Caddy as before: --shards 6/,
      /^ssh docker tag d2s-online:rollback d2s-online:current && systemctl start d2s-online$/,
      /^ssh n=6; /,
    ]);
  });

  it("a rollback that doesn't answer either leaves online held and says what to run", async () => {
    const r = await update({ brokenBoth: true });
    expect(r.code).toBe(1);
    expect(r.out).toContain('online is HELD');
    expect(r.calls.some((c) => /^maint live release /.test(c))).toBe(false);
  });
  describe('HOR-9400: never a build missing what went live', () => {
    const appended = (calls: string[]) => calls.filter((c) => c.includes('>> /root/d2s-online.went-live'));

    it('refuses a build missing a commit in the ledger (main over batch/next, 13 Dec), before anything on the box changes', async () => {
      const r = await update({ ledger: (c) => `${c.before} seed\n${c.side} 2026-12-12T08:00:00Z` });
      expect(r.code).toBe(1);
      expect(r.out).toContain(`is missing ${r.commits.side}, which went live: the fix on batch/next`);
      expect(r.out).toContain('Nothing changed.');
      expect(r.calls.some((c) => /docker tag .*rollback/.test(c))).toBe(false);
      expect(changedLive(r.calls), r.calls.join('\n')).toBe(false);
    });

    it('refuses when the running image is a commit this build lacks', async () => {
      const r = await update({ running: (c) => c.side });
      expect(r.code).toBe(1);
      expect(r.out).toContain(`is missing ${r.commits.side}`);
      expect(changedLive(r.calls)).toBe(false);
    });

    it('refuses a running image with no commit tag, and a commit not in this checkout', async () => {
      const untagged = await update({ running: () => 'old9876' });
      expect(untagged.code).toBe(1);
      expect(untagged.out).toContain('which commit is live isn\'t known');
      const unknown = await update({ ledger: (c) => `${c.before}\nabcdef1234 2026-12-01T00:00:00Z` });
      expect(unknown.code).toBe(1);
      expect(unknown.out).toContain('not in this checkout (or more than one commit by that name): abcdef1234');
      expect(changedLive(unknown.calls)).toBe(false);
    });

    it('an image two commits built alike (two commit tags) is the one the ledger names last; with neither last, refused', async () => {
      const r = await update({ running: (c) => `${c.side} d2s-online:${c.before}` });
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(`(running ${r.commits.before})`);
      const neither = await update({ running: (c) => `${c.side} d2s-online:${c.head}`, ledger: (c) => c.before });
      expect(neither.code).toBe(1);
      expect(neither.out).toContain("none the ledger's last");
      expect(changedLive(neither.calls)).toBe(false);
    });

    it('no ledger on the box yet: the running image starts it', async () => {
      const r = await update({ ledger: null });
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain('the box has no /root/d2s-online.went-live yet: what went live before it, the running image alone');
      expect(r.out).toContain(`what went live is in this build: 1 commits (running ${r.commits.before})`);
      expect(appended(r.calls)).toHaveLength(1);
    });

    it('a build with everything that went live passes, and its commit goes in the ledger once it is up', async () => {
      const r = await update({ ledger: (c) => `${c.before} seed\n-${c.side} 2026-12-12T09:00:00Z replaced by x (--replaces)\n${c.side} 2026-12-12T08:00:00Z` });
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(`what went live is in this build: 2 commits (running ${r.commits.before})`);
      expect(appended(r.calls)).toHaveLength(1);
      expect(appended(r.calls)[0]).toContain(`'${r.commits.head} 2`);
      expect(appended(r.calls)[0]).not.toContain('seed');
      inOrder(r.calls, [/^ssh docker tag sha256:old d2s-online:rollback$/, /^ssh systemctl start d2s-online$/, /went-live/, /^maint live release /]);
    });

    it("--replaces lets a commit that went live go, on the owner's word, and writes it in the ledger as dropped", async () => {
      const r = await update({ ledger: (c) => `${c.before}\n${c.side}`, args: (c) => ['--replaces', c.side] });
      expect(r.code, r.out).toBe(0);
      expect(r.out).toContain(`left out on purpose (--replaces): ${r.commits.side}`);
      expect(appended(r.calls)[0]).toContain(`-${r.commits.side} `);
      expect(appended(r.calls)[0]).toContain(`replaced by ${r.commits.head} (--replaces)`);
      // Naming another commit lets nothing go; naming one that isn't missing is refused.
      const other = await update({ ledger: (c) => `${c.before}\n${c.side}`, args: ['--replaces', '0000000'] });
      expect(other.code).toBe(1);
      expect(other.out).toContain('is missing');
      const notMissing = await update({ args: (c) => ['--replaces', c.before] });
      expect(notMissing.code).toBe(1);
      expect(notMissing.out).toContain("isn't a commit that went live and is missing here");
      expect(changedLive(notMissing.calls)).toBe(false);
    });

    it('the update is refused when the image changes after the checks: before the warning nothing moves; after the hold, online opens as it was', async () => {
      const early = await update({ swappedAt: 'build' });
      expect(early.code).toBe(1);
      expect(early.out).toContain("isn't the one read at 1 any more");
      expect(early.calls.some((c) => /^maint live (warn|hold)/.test(c))).toBe(false);
      const late = await update({ swappedAt: 'hold' });
      expect(late.code).toBe(1);
      expect(late.out).toContain('nothing of this one went in, online open again');
      inOrder(late.calls, [/^maint live hold /, /^maint live release /]);
      expect(late.calls.some((c) => /systemctl stop|docker tag d2s-online:new/.test(c))).toBe(false);
      expect(appended(late.calls)).toEqual([]);
    });

    it('a rollback writes nothing in the ledger; staging has no ledger', async () => {
      const rolled = await update({ brokenNew: true });
      expect(rolled.code).toBe(1);
      expect(rolled.out).toContain('ROLLED BACK');
      expect(appended(rolled.calls)).toEqual([]);
      const staging = await update({ args: ['--env', 'staging'], running: () => 'old9876' });
      expect(staging.calls.some((c) => c.includes('went-live'))).toBe(false);
    });
  });
});

describe('nothing deploys to Cloudflare since its Workers were deleted (HOR-9552, 19 Dec 2026)', () => {
  it("online/wrangler.toml has no live or candidate environment and no route: no wrangler deploy can take a hostname back", () => {
    const toml = read('online/wrangler.toml');
    expect(toml).not.toMatch(/^\[env\.(live|candidate)[\].]/m);
    expect(toml).not.toMatch(/^routes\s*=/m);
    expect(existsSync(join(ROOT, 'online/watch.wrangler.toml'))).toBe(false);
  });

  it('no script deploys a Worker, a D1 or a queue: the deploys and the box run without them', () => {
    for (const file of ['deploy/online.sh', 'deploy/beta.sh', 'deploy/candidate.sh', 'tools/selfhost/switch-live.sh']) expect(existsSync(join(ROOT, file)), file).toBe(false);
    for (const file of ['tools/selfhost/update-live.sh', 'tools/selfhost/box-beta.sh', 'tools/selfhost/box-image.sh', 'deploy/deploy.sh', 'deploy/downloads.sh']) {
      const live = read(file).split('\n').filter((line) => !line.trim().startsWith('#'));
      expect(live.filter((line) => /\bwrangler (deploy|rollback|queues|secret)\b|\bwrangler d1 \S+[^\n]*--remote\b/.test(line)), file).toEqual([]);
    }
  });

  it("live-release.sh's server gates refuse whatever the environment says: every run is --skip-server", () => {
    const script = read('deploy/live-release.sh');
    expect(script).not.toContain('D2S_LIVE_ON_CLOUDFLARE');
    expect(script).toMatch(/^if \[ -z "\$skip_server" \]; then\n  echo "REFUSED: /m);
  });

  it("the repo's unit and Caddy site agree on the shards: one upstream per player shard, 8800 up", () => {
    const unit = read('deploy/selfhost/d2s-online.service');
    const shards = Number(/--shards (\d+)/.exec(unit)![1]);
    expect(shards).toBe(11);
    // The AX42's split since 6 Dec: the server on cores 0-4 whole, live's replays on cores 5-7, no core shared.
    expect(unit).toContain('--cpuset-cpus 0-4,8-12');
    expect(read('deploy/d2s-replay-ax42.service')).toContain('REPLAY_CPUS=5-7,13-15');
    const upstreams = /reverse_proxy ((?:127\.0\.0\.1:\d+ ?)+) \{/.exec(read('deploy/selfhost/Caddyfile.online'))![1].trim().split(' ');
    expect(upstreams).toEqual(Array.from({ length: shards - 1 }, (_, i) => `127.0.0.1:${8800 + i}`));
  });
});
