// The live release in one command (deploy/live-release.sh, deploy/live-release.md; the owner, 22 Nov: "DO A PROPER
// RUNBOOK"): every gate in its order, each stopping the release where it fails with online in the state it says and the
// rollback for its step. The script runs whole in a scratch release worktree with each tool stood in for (each logs its
// call; the one a test names fails), maintenance.ts as it is, live's admin calls served by the test
// server over HTTP, a bare origin to push to, and a terminal that types.
import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { APP_UPDATE, discordBack, discordLater, discordWarning } from '../maintenance.ts';
import { testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };
const ROOT = fileURLToPath(new URL('../..', import.meta.url).href);
/** The build live's installers are on (deploy/feeds.ts live-build's stand-in), tagged on the scratch repo's first commit. */
const LIVE = '20261121.1';

describe("live's Discord messages speak of the desktop app (maintenance.ts on live)", () => {
  it('say RESTART TO UPDATE in English and Korean, never RELOAD the page; the beta keeps RELOAD', () => {
    const at = Date.UTC(2026, 10, 22, 22, 10);
    for (const m of [discordWarning({ at, back: at + 15 * 60_000 }, true), discordLater({ at, back: at + 15 * 60_000 }, true), discordBack(true)]) {
      expect(m.en).toContain(APP_UPDATE.en);
      expect(m.ko).toContain('업데이트를 위해 재시작');
      expect(m.en).not.toMatch(/RELOAD|page/);
      expect(m.ko).not.toContain('새로고침');
      expect(m.en).not.toMatch(/\b(her|she|replay|cheat|check|proof|proven|anti)\b/i);
    }
    expect(discordWarning({ at, back: at + 15 * 60_000 }, true).en).toMatch(/\bI'm\b.*your hero is kept/);
    expect(discordWarning({ at, back: null }).en).toContain('RELOAD the page');
    expect(discordBack().en).toContain('RELOAD the page');
  });
});

describe('deploy/live-release.sh: the gates, their tools stood in for', { timeout: 90_000 }, () => {
  let bridge: Server | null = null;
  afterEach(() => void bridge?.close());

  interface Run {
    args?: string[];
    /** Stand-ins that fail once: `npx-vitest`, `npm-desktop:dist`, `downloads-dry`, `wrangler-deploy`, `downloads`... */
    fail?: string[];
    /** What's typed at the prompt; the default "release". */
    typed?: string;
    /** No terminal at all (an agent's command). */
    noTty?: boolean;
    /** D2S_OWNER_WORD: the owner's written word for this run (16 Dec). */
    ownerWord?: string;
    /** A second run after the first, as the owner runs it again once fixed. */
    again?: string[];
    /** Live's health stops answering as live once the update opens online (a broken Worker): the rollback puts it back. */
    brokenAtOpen?: boolean;
    /** The main checkout lacks a git-ignored file the release needs. */
    without?: string;
    /** The commit has changelog fragments to fold (the default), or none. */
    fragments?: boolean;
    /** The server the test stands in for: live's (the default), or staging's (a --rehearse). */
    env?: 'live' | 'staging';
    /** Online shut by the owner before the release (his switch): the update leaves it shut. */
    ownerShut?: boolean;
    /** The release worktree holds a commit origin/batch/next has and origin/main doesn't (a server fix merged). */
    serverAhead?: boolean;
    /** The release worktree there finished a release before (gate 7 stamped on its commit), and the run starts from the
     * main checkout (gate 0a), not in it. */
    finishedBefore?: boolean;
    /** Another day's release worktree left unfinished (HOR-9349). */
    leftover?: boolean;
  }

  async function release(o: Run = {}) {
    const s = testServer({ ADMIN_KEY, ENVIRONMENT: o.env ?? 'live' });
    s.advance(Date.now() - s.now);
    const base = mkdtempSync(join(tmpdir(), 'd2s-live-'));
    const dir = join(base, 'main');
    const day = new Date();
    const wt = join(base, 'worktrees', `release-${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`);
    const origin = join(base, 'origin.git');
    const log = join(base, 'calls.log');
    const toggle = (name: string) => join(base, name);
    let opened = false;
    bridge = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c)).on('end', async () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (o.brokenAtOpen && !opened && req.method === 'POST' && req.url === '/v1/admin/shut' && /"shut":false/.test(text)) {
          opened = true;
          writeFileSync(toggle('health-down'), '');
        }
        if (req.url === '/health' && existsSync(toggle('health-down'))) return void res.writeHead(503, { 'content-type': 'application/json' }).end('{"ok":false}');
        const answer = await s.call(req.method!, req.url!, { headers: { authorization: String(req.headers.authorization ?? '') }, ...(text && { body: text }) });
        res.writeHead(answer.status, { 'content-type': 'application/json' }).end(await answer.text());
      });
    });
    await new Promise<void>((done) => bridge!.listen(0, '127.0.0.1', done));
    const port = (bridge.address() as { port: number }).port;
    try {
      for (const sub of ['deploy', 'online/migrations', 'tools/wiki', 'tools/replay', 'tools/harness/heroes', 'changes', 'bin', 'public/d2', 'public/landing', 'public/fonts-ko', 'public/fonts-zh', 'public/fonts-zh-tw', 'node_modules/.bin']) mkdirSync(join(dir, sub), { recursive: true });
      for (const file of ['deploy/live-release.sh', 'online/maintenance.ts', 'tools/build-id.ts', 'tools/version.ts']) copyFileSync(join(ROOT, file), join(dir, file));
      // The git-ignored files the build and the smoke read, in the main checkout only (gate 0 links them).
      writeFileSync(join(dir, 'index.html'), '<img src="./landing/camp.webp">\n');
      for (const [file, body] of Object.entries({ 'public/d2/units.json': '{}', 'public/d2/warlock.json': '{"installed":true}', 'public/landing/camp.webp': 'x', 'public/fonts-ko/kodia.woff2': 'k', 'public/fonts-ko/irisl.woff2': 'i', 'public/fonts-zh/title.woff2': 't', 'public/fonts-zh/text.woff2': 'x', 'public/fonts-zh-tw/title.woff2': 't', 'public/fonts-zh-tw/text.woff2': 'x', 'node_modules/.bin/vitest': '' })) writeFileSync(join(dir, file), body);
      if (o.without) rmSync(join(dir, o.without), { recursive: true });
      writeFileSync(join(dir, '.env.deploy'), `D2_DEPLOY_HOST=deploy@vps.test\nD2_DEPLOY_KEY=/dev/null\nD2_DEPLOY_DIR=/home/deploy/d2survivors.example/dist\nCLOUDFLARE_API_TOKEN=x\nCLOUDFLARE_ACCOUNT_ID=y\nONLINE_LIVE_ADMIN_KEY=${ADMIN_KEY}\nONLINE_STAGING_ADMIN_KEY=${ADMIN_KEY}\nD2_DISCORD_WEBHOOK=w\n`);
      writeFileSync(join(dir, '.gitignore'), 'node_modules/\npublic/d2/\npublic/landing/\npublic/fonts-ko/\npublic/fonts-zh/\npublic/fonts-zh-tw/\n.env.deploy\nrelease/\nbin/\n');
      writeFileSync(join(dir, 'tools/harness/heroes/baseline.json'), JSON.stringify({ commit: 'old', build: '20261120.1' }) + '\n');
      // A node stand-in: logs `name args`, fails once where `fail-<name>` or `fail-<name>-<sub>` is there.
      const standIn = (name: string, sub = "''", body = '') =>
        `import { appendFileSync, existsSync, rmSync, writeFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';\nimport { execSync } from 'node:child_process';\nconst a = process.argv.slice(2);\nappendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name)} + ' ' + a.join(' ') + '\\n');\nfor (const f of [${JSON.stringify(toggle(`fail-${name}`))}, ${JSON.stringify(toggle(`fail-${name}-`))} + (${sub})]) if (existsSync(f)) { rmSync(f); process.exit(1); }\n${body}\n`;
      writeFileSync(join(dir, 'tools/extract-check.ts'), standIn('extract-check'));
      writeFileSync(join(dir, 'tools/wiki/stale.ts'), standIn('wiki-stale'));
      writeFileSync(join(dir, 'online/secrets.ts'), standIn('secrets'));
      writeFileSync(join(dir, 'online/smoke.ts'), standIn('smoke'));
      writeFileSync(join(dir, 'deploy/announce.ts'), standIn('announce'));
      // The replay kits live lacks, put at gate 7 (HOR-9290; which builds: tests/liveKits.test.ts).
      writeFileSync(join(dir, 'tools/replay/liveKits.ts'), standIn('kits'));
      // The shipped chunks' shapes, put after them (HOR-9710).
      writeFileSync(join(dir, 'tools/replay/chunkPut.ts'), standIn('chunks'));
      // The fold: the fragments into the changelog, one commit named for the build, as tools/changelog.ts release --commit.
      writeFileSync(
        join(dir, 'tools/changelog.ts'),
        standIn(
          'changelog',
          "''",
          `if (a.includes('--commit')) { const id = execSync('node tools/build-id.ts --next', { encoding: 'utf8' }).trim(); const t = readdirSync('changes').map((f) => f.replace('.json', '')); writeFileSync('changelog.json', JSON.stringify(t)); execSync('git rm -q changes/*.json && git add changelog.json && git -c user.email=t@t -c user.name=t commit -q -m "Release ' + id + ': the changelog from ' + t.join(', ') + '"'); }`,
        ),
      );
      // The feeds: live's build, and release/'s three naming a build (its app version, as desktop/dist.ts writes them).
      writeFileSync(
        join(dir, 'deploy/feeds.ts'),
        standIn(
          'feeds',
          'a[0]',
          `const sem = (b) => b.slice(0, 4) + '.' + Number(b.slice(4, 8)) + '.' + b.split('.')[1];\nif (a[0] === 'live-build') console.log(${JSON.stringify(LIVE)});\nif (a[0] === 'check') for (const f of ['latest-mac.yml', 'latest.yml', 'latest-linux.yml']) if (!existsSync('release/' + f) || !readFileSync('release/' + f, 'utf8').includes('version: ' + sem(a[2]))) process.exit(1);`,
        ),
      );
      const sh = (name: string, body: string) => {
        writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
        chmodSync(join(dir, name), 0o755);
      };
      const failOnce = (f: string) => `if [ -f ${JSON.stringify(toggle(`fail-${f}`))} ]; then rm ${JSON.stringify(toggle(`fail-${f}`))}; exit 1; fi`;
      const L = JSON.stringify(log);
      sh('tools/heavy-lock.sh', `echo "lock $*" >> ${L}`);
      // The website (HOR-8691): gate 7 puts it up from the release's commit.
      sh('deploy/site.sh', `echo "site $*" >> ${L}`);
      // downloads.sh: its dry run (before the build it refuses the tag and the installers, as the real one), and the release.
      sh(
        'deploy/downloads.sh',
        [
          `echo "downloads $*" >> ${L}`,
          `build=$(node tools/build-id.ts)`,
          `if [ "$1" = --dry-run ]; then`,
          `  ${failOnce('downloads-dry')}`,
          `  if [ "$build" = dev ]; then echo "This commit has no build tag: build the installers first" >&2; echo "Dry run of build $(node tools/build-id.ts --next): a check above would stop the release. Nothing put, uploaded or changed" >&2; exit 1; fi`,
          `  echo "Dry run of build $build: nothing put, uploaded or changed"; exit 0`,
          `fi`,
          `[ -t 0 ] || { echo "no terminal" >&2; exit 1; }`,
          `${failOnce('downloads')}`,
          // --stage (HOR-9080): uploaded into the .partial, nothing swapped or pushed.
          `if [ "$1" = --stage ]; then echo "STAGED: build $build uploaded into releases/$build.partial"; exit 0; fi`,
          `echo "Build $build's installers are live on deploy@vps.test (downloads only)"`,
          `git push -q origin "refs/tags/build/$build"`,
          `${failOnce('downloads-after')}`,
          `echo "Build $build: the three installers and feeds are live, checked."`,
        ].join('\n'),
      );
      const applied = JSON.stringify(toggle('deployed'));
      const wrangler = [
        `if [ "$1" = wrangler ]; then`,
        `  case "$2 $3" in`,
        `    "d1 migrations") [ "$4" = list ] && echo "No migrations to apply!"; exit 0 ;;`,
        `    "deployments status") if [ -f ${applied} ]; then v=ver-new; else v=ver-before; fi; printf '{ "versions": [{ "version_id": "%s", "percentage": 100 }] }\\n' "$v"; exit 0 ;;`,
        `    "rollback "*) rm -f ${applied} ${JSON.stringify(toggle('health-down'))}; exit 0 ;;`,
        `  esac`,
        `  if [ "$2" = deploy ] && [[ " $* " != *" --dry-run "* ]] && [[ " $* " != *" -c "* ]]; then ${failOnce('wrangler-deploy')}; touch ${applied}; fi`,
        `fi`,
      ].join('\n');
      // npx: tsc, vitest, wrangler.
      sh(
        'bin/npx',
        [
          `echo "npx $*" >> ${L}`,
          `f=${JSON.stringify(toggle('fail-npx-'))}"$1"; if [ -f "$f" ]; then rm "$f"; exit 1; fi`,
          wrangler,
          'exit 0',
        ].join('\n'),
      );
      // npm run: the balance check (its folder, and the baseline saved), the three installers (each tagging the commit
      // as desktop/dist.ts does), online:mod.
      sh(
        'bin/npm',
        [
          `echo "npm $*" >> ${L}`,
          `script=$2; [ "$1" = run ] || script=$1`,
          `f=${JSON.stringify(toggle('fail-npm-'))}"$script"; if [ -f "$f" ]; then rm "$f"; exit 1; fi`,
          `case "$script" in`,
          `  balance:check) out=; prev=; for a in "$@"; do [ "$prev" = --out ] && out=$a; prev=$a; done; mkdir -p "$out"; echo '{}' > "$out/check.json"`,
          `    case " $* " in *" --save-baseline "*) b=$(echo "$*" | sed 's/.*--save-baseline \\([0-9.]*\\).*/\\1/'); printf '{ "commit": "%s", "build": "%s" }\\n' "$(git rev-parse --short HEAD)" "$b" > tools/harness/heroes/baseline.json ;; esac ;;`,
          `  desktop:dist*) id=$(node tools/build-id.ts --tag); sem="\${id:0:4}.$((10#\${id:4:4})).\${id#*.}"; mkdir -p release`,
          `    case "$script" in desktop:dist) printf 'version: %s\\nfiles:\\n  - url: D2-Survivors-%s-mac-arm64.zip\\n  - url: D2-Survivors-%s-mac-arm64.dmg\\n  - url: D2-Survivors-%s-mac-x64.zip\\n  - url: D2-Survivors-%s-mac-x64.dmg\\npath: D2-Survivors-%s-mac-arm64.zip\\n' "$sem" "$id" "$id" "$id" "$id" "$id" > release/latest-mac.yml; touch "release/D2-Survivors-$id-mac-arm64.dmg" "release/D2-Survivors-$id-mac-x64.dmg" ;; desktop:dist:win) printf 'version: %s\\n' "$sem" > release/latest.yml ;; *) printf 'version: %s\\n' "$sem" > release/latest-linux.yml ;; esac ;;`,
          `esac`,
          'exit 0',
        ].join('\n'),
      );
      sh('bin/xcrun', `exit 0`);
      sh('bin/docker', `echo "docker $*" >> ${L}`);
      // curl: the real one to the test server, its calls logged.
      sh('bin/curl', `for a in "$@"; do case "$a" in http*) echo "curl \${a#http://127.0.0.1:${port}}" >> ${L} ;; esac; done\nexec /usr/bin/curl "$@"`);
      if (o.fragments !== false) for (const t of ['HOR-8447', 'HOR-8391']) writeFileSync(join(dir, `changes/${t}.json`), '{}');
      writeFileSync(log, '');
      const git = (cwd: string, ...a: string[]) =>
        new Promise<string>((done, failed) => execFile('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd }, (error, out) => (error ? failed(error) : done(out.trim()))));
      await git(dir, 'init', '-q', '-b', 'main');
      await git(dir, 'add', '-A');
      await git(dir, 'commit', '-q', '-m', 'the live build');
      await git(dir, 'tag', '-a', `build/${LIVE}`, '-m', `Build ${LIVE}`);
      writeFileSync(join(dir, 'this-release.txt'), 'this release\n');
      await git(dir, 'add', '-A');
      await git(dir, 'commit', '-q', '-m', 'Merge batch/next: the release');
      await git(base, 'init', '-q', '--bare', origin);
      await git(dir, 'remote', 'add', 'origin', origin);
      await git(dir, 'push', '-q', 'origin', 'main', 'main:batch/next', `refs/tags/build/${LIVE}`);
      // The release worktree a run before made (gate 0a): this release's, not yet released.
      await git(dir, 'worktree', 'add', '-q', '-b', 'release/live-test', wt, 'main');
      if (o.serverAhead) {
        writeFileSync(join(wt, 'server-fix.txt'), 'a server fix\n');
        await git(wt, 'add', 'server-fix.txt');
        await git(wt, 'commit', '-q', '-m', 'Merge HOR-1: a server fix');
        await git(wt, 'push', '-q', 'origin', 'HEAD:batch/next');
      }
      if (o.leftover) await git(dir, 'worktree', 'add', '-q', '-b', 'release/live-20261130-1946', join(base, 'worktrees', 'release-live'), 'main');
      if (o.finishedBefore) {
        mkdirSync(join(wt, 'release/live-release'), { recursive: true });
        writeFileSync(join(wt, 'release/live-release/gates'), `7 ${Math.floor(Date.now() / 1000)} ${await git(wt, 'rev-parse', 'HEAD')} 20261123.1\n`);
      }
      if (o.ownerShut) await s.call('POST', '/v1/admin/shut', { headers: admin, body: JSON.stringify({ actor: 'owner', reason: 'the owner shut it', shut: true }) });
      const env = {
        ...process.env,
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        D2S_ONLINE_BASE: `http://127.0.0.1:${port}`,
        D2S_MAINTENANCE_WAIT_MS: '0',
        D2S_LIVE_RETRY_S: '0',
        D2S_WORKTREES: join(base, 'worktrees'),
        D2S_LIVE_LOG_DIR: base,
        D2S_HEAVY_LOCK: join(base, 'no-lock'),
        ...(!o.finishedBefore && { D2S_LIVE_RELEASE_HERE: '1' }),
        GIT_AUTHOR_NAME: 't',
        GIT_AUTHOR_EMAIL: 't@t',
        GIT_COMMITTER_NAME: 't',
        GIT_COMMITTER_EMAIL: 't@t',
      };
      delete (env as Record<string, string | undefined>).D2S_LIVE_CONFIRMED;
      delete (env as Record<string, string | undefined>).D2S_OWNER_WORD;
      if (o.ownerWord !== undefined) (env as Record<string, string>).D2S_OWNER_WORD = o.ownerWord;
      // A release's own gate 1 runs this suite with D2S_LIVE_RELEASE_HERE=1 in its environment (23 Nov, the first live run
      // through the runbook): the run from the main checkout must not inherit it, or gate 0a never makes the worktree.
      if (o.finishedBefore) delete (env as Record<string, string | undefined>).D2S_LIVE_RELEASE_HERE;
      for (const f of o.fail ?? []) writeFileSync(toggle(`fail-${f}`), '');
      const tick = setInterval(() => s.advance(31_000), 5);
      const run = (a: string[]) =>
        new Promise<{ code: number; out: string }>((done) => {
          const script = join(o.finishedBefore ? dir : wt, 'deploy/live-release.sh');
          const [file, argv] = o.noTty ? ['bash', [script, ...a]] : ['python3', ['-c', 'import pty, sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)', 'bash', script, ...a]];
          const child = execFile(file, argv as string[], { env, cwd: o.finishedBefore ? dir : wt }, (error, stdout, stderr) => done({ code: error ? Number((error as { code?: number }).code ?? 1) : 0, out: stdout + stderr }));
          child.stdin!.end(o.typed ?? 'release\n');
        });
      const first = await run(o.args ?? []);
      const split = readFileSync(log, 'utf8').length;
      const second = o.again ? await run(o.again) : null;
      clearInterval(tick);
      const entries = ((await (await s.call('GET', '/v1/admin/log', { headers: admin })).json()) as { log: { actor: string; action: string; reason: string }[] }).log.filter((e) => e.actor === 'deploy').reverse();
      const state = (await (await s.call('GET', '/v1/admin/shut', { headers: admin })).json()) as { shut: boolean };
      const all = readFileSync(log, 'utf8');
      const lines = (text: string) => text.trim().split('\n').filter(Boolean);
      // The bare origin named with --git-dir, never entered: the Terminal panel's shells run git with safe.bareRepository
      // explicit, and the suite runs there in a release's gate 1 (found by the 23 Nov rehearsal, HOR-8517).
      const bare = (...a: string[]) => git(base, `--git-dir=${origin}`, ...a);
      const originHas = async (ref: string) => bare('rev-parse', '--short', ref).catch(() => '');
      return {
        ...first,
        second,
        calls: lines(all),
        againCalls: lines(all.slice(split)),
        moderation: entries.map((e) => e.action),
        reasons: entries.map((e) => e.reason),
        shut: state.shut,
        head: await git(wt, 'rev-parse', '--short', 'HEAD'),
        subject: await git(wt, 'log', '-1', '--format=%s'),
        tags: (await git(wt, 'tag', '--list', 'build/*')).split('\n'),
        originMain: await originHas('main'),
        originBatch: await originHas('batch/next'),
        originTags: (await bare('tag', '--list')).split('\n').filter(Boolean),
        logFile: readdirSync(base).filter((f) => f.startsWith('live-release-')),
        linked: existsSync(join(wt, 'public')) ? readdirSync(join(wt, 'public')) : [],
      };
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }

  /** Nothing on live changed: nobody warned, no deploy, nothing uploaded or pushed. */
  const untouched = (r: Awaited<ReturnType<typeof release>>) => {
    expect(r.moderation).toEqual([]);
    expect(r.shut).toBe(false);
    expect(r.calls.some((c) => /^npx wrangler deploy --env live$/.test(c))).toBe(false);
    expect(r.calls.some((c) => /^downloads (?!--dry-run)/.test(c))).toBe(false);
    expect(r.calls.some((c) => c.startsWith('npm run online:mod'))).toBe(false);
    expect(r.originTags).toEqual([`build/${LIVE}`]);
  };

  it('every gate in order: checks, fold and build, the installers, then main and batch/next; the server left to update-live.sh', async () => {
    const r = await release({ args: ['--skip-server'] });
    expect(r.code, r.out).toBe(0);
    const build = r.tags.find((t) => t !== `build/${LIVE}`)!.slice('build/'.length);
    const at = (pattern: RegExp) => r.calls.findIndex((c) => pattern.test(c));
    const order = [
      /^lock acquire live-release$/,
      /^npx tsc$/,
      /^npx tsc -p desktop$/,
      /^npx vitest run --maxWorkers 2$/,
      /^npm run balance:check -- --workers 2 --out /,
      /^wiki-stale $/,
      /^changelog release --next --commit$/,
      /^npm run desktop:dist$/,
      /^npm run desktop:dist:win$/,
      /^npm run desktop:dist:linux$/,
      /^feeds check release /,
      /^downloads --dry-run$/,
      // Gate 2's dry run played the smoke on this very commit: gate 6 doesn't again (HOR-9080).
      /^downloads --reuse-smoke$/,
      /^feeds verify https:\/\/d2survivors\.example /,
      // Every live build's replay kit put where live lacks one (HOR-9290), before the release goes on.
      /^kits put-missing live --worktrees \S+\/worktrees$/,
      /^chunks put live --release release --build [0-9.]+$/,
      /^npm run balance:check -- --save-baseline /,
    ];
    const seen = order.map(at);
    expect(seen.every((i) => i >= 0), `${order.filter((_, i) => seen[i] < 0).join(', ')} missing:\n${r.calls.join('\n')}`).toBe(true);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    // Nobody warned, nothing held: the server is update-live.sh's.
    expect(r.moderation).toEqual([]);
    expect(r.shut).toBe(false);
    expect(r.calls.some((c) => c.startsWith('npx wrangler'))).toBe(false);
    expect(r.out.match(/Type "/g)).toHaveLength(1);
    // The fold made once, the build tagged and pushed, the baseline committed, main and batch/next the release.
    expect(r.subject).toMatch(new RegExp(`^Balance check: the baseline is live's ${build.replace('.', '\\.')} `));
    expect(r.originTags).toContain(`build/${build}`);
    expect(r.originMain).toBe(r.head);
    expect(r.originBatch).toBe(r.head);
    expect(r.out).toMatch(/to Done, each with a line naming [0-9.]+: HOR-8391 HOR-8447/);
    // Each gate says what it does, its time and its rollback, and how long it took.
    for (const g of [0, 1, 2, 6, 7]) expect(r.out).toMatch(new RegExp(`== GATE ${g}: [^\\n]*\\(about [^)]+\\)\\r?\\n\\s+does: [^\\n]+\\n\\s+rollback: `));
    expect(r.out).toMatch(/ok: gate 7 passed in \dm\d\ds/);
    // The website, rebuilt from the release and put up at gate 7 (HOR-8691).
    expect(r.calls.some((c) => c.trim() === 'site')).toBe(true);
    expect(r.out).toMatch(/RESULT: build [0-9.]+'s installers are live/);
    // The git-ignored files linked from the main checkout; the whole output in its log.
    expect(r.linked.sort()).toEqual(['d2', 'fonts-ko', 'fonts-zh', 'fonts-zh-tw', 'landing']);
    expect(r.logFile).toEqual([`live-release-${build}.log`]);
  });

  it('--dry-run runs every check and changes nothing on live: no warning, deploy, fold, upload, push or dial, nothing typed', async () => {
    const r = await release({ args: ['--skip-server', '--dry-run'], typed: '' });
    expect(r.code, r.out).toBe(0);
    untouched(r);
    expect(r.calls).toContain('npx vitest run --maxWorkers 2');
    expect(r.calls).toContain('changelog release --next --dry-run');
    expect(r.calls).toContain('downloads --dry-run');
    expect(r.calls.some((c) => /^kits put-missing live --worktrees \S+ --dry-run$/.test(c))).toBe(true);
    expect(r.calls.some((c) => c.startsWith('kits ') && !c.endsWith(' --dry-run'))).toBe(false);
    expect(r.calls.some((c) => c.startsWith('npm run desktop:dist'))).toBe(false);
    expect(r.tags).toEqual([`build/${LIVE}`]);
    expect(r.subject).toBe('Merge batch/next: the release');
    expect(r.originMain).toBe(r.head);
    expect(r.out).toContain('refused only for what gate 2 makes');
    expect(r.out).toContain('RESULT: the dry run passed every gate: nothing on live changed');
  });

  it('a gate that fails before anyone is warned stops the release there, nothing on live changed', async () => {
    for (const [fail, gate] of [
      ['npx-vitest', 1],
      ['npm-balance:check', 1],
      ['npm-desktop:dist:win', 2],
      ['downloads-dry', 2],
    ] as const) {
      const r = await release({ fail: [fail], args: ['--skip-server'] });
      expect(r.code, `${fail}: ${r.out}`).not.toBe(0);
      untouched(r);
      expect(r.out).toContain(`the release STOPPED at gate ${gate}`);
      expect(r.out).toContain('Online: as found. Nobody warned, nothing deployed, nothing uploaded.');
    }
  });

  it('gate 0 stops on a git-ignored file the main checkout lacks, with its fix, before the lock or a check', async () => {
    const r = await release({ without: 'public/fonts-ko', args: ['--skip-server'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toMatch(/GATE 0 stops, nothing changed:\s+public\/fonts-ko: not here, nor at .*node tools\/korean-fonts\.ts/);
    expect(r.calls.some((c) => c.startsWith('lock'))).toBe(false);
    untouched(r);
  });

  it("the server's gates refuse before anything runs, pointing to update-live.sh: Cloudflare's Workers are gone (HOR-9552); --skip-server goes on", async () => {
    for (const args of [[], ['--dry-run'], ['--skip-downloads'], ['--rehearse']]) {
      const refused = await release({ args });
      expect(refused.code, args.join(' ')).toBe(1);
      expect(refused.out).toContain("REFUSED: live's online server runs on our own box");
      expect(refused.out).toContain('tools/selfhost/update-live.sh');
      expect(refused.calls).toEqual([]);
      untouched(refused);
    }
    const installers = await release({ args: ['--skip-server', '--dry-run'] });
    expect(installers.out).not.toContain('REFUSED');
    expect(installers.calls.some((c) => c.startsWith('npx wrangler'))).toBe(false);
  });

  it('runs only from a terminal, after a typed "release"', async () => {
    const none = await release({ noTty: true, args: ['--skip-server'] });
    expect(none.code).not.toBe(0);
    expect(none.out).toContain("runs from a person's terminal");
    untouched(none);
    const wrong = await release({ typed: 'yes\n', args: ['--skip-server'] });
    expect(wrong.code).not.toBe(0);
    expect(wrong.out).toContain('Stopped: nothing changed.');
    untouched(wrong);
  });

  it("runs with no terminal on the owner's written word, said in place of the prompt (the owner, 16 Dec); a word too short is none", async () => {
    const word = 'the owner, chat 16 Dec 23:10: YES RELEASE TONIGHT WITHOUT MY MANUAL INTERVENTION';
    const r = await release({ noTty: true, ownerWord: word, typed: '', args: ['--skip-server'] });
    expect(r.out).not.toContain("runs from a person's terminal");
    expect(r.out).toContain(`on the owner's written word (D2S_OWNER_WORD): ${word}`);
    expect(r.out).toContain('the gates run, from the checks on');
    const short = await release({ noTty: true, ownerWord: 'yes', args: ['--skip-server'] });
    expect(short.code).not.toBe(0);
    expect(short.out).toContain("runs from a person's terminal");
    untouched(short);
  });

  it('--from refuses a gate before it that never passed on this commit', async () => {
    const r = await release({ args: ['--skip-server', '--from', '6'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain("Gate 1 hasn't passed on this commit");
    untouched(r);
  });

  it('installers that went live with a problem say so, and deploy/rollback.sh; ones that never went up say players keep theirs', async () => {
    const after = await release({ fail: ['downloads-after'], args: ['--skip-server'] });
    expect(after.code).not.toBe(0);
    expect(after.out).toContain('The installers WENT LIVE');
    expect(after.out).toContain('deploy/rollback.sh --dry-run && deploy/rollback.sh');
    const before = await release({ fail: ['downloads'], args: ['--skip-server'] });
    expect(before.code).not.toBe(0);
    expect(before.out).toContain('The installers did NOT go up');
    expect(before.out).toContain('deploy/live-release.sh --skip-server --from 6');
  });

  it('--skip-server warns nobody and leaves the server', async () => {
    const r = await release({ args: ['--skip-server'] });
    expect(r.code, r.out).toBe(0);
    expect(r.moderation).toEqual([]);
    expect(r.calls.some((c) => c.startsWith('npx wrangler'))).toBe(false);
    expect(r.calls).toContain('downloads --reuse-smoke');
  });

  it('--to 2 stops once the installers are built, nothing uploaded or pushed; --skip-server --from 6 then uploads and finishes (the server goes between)', async () => {
    // docs/release.md: the server updated (update-live.sh) after the apps' smoke on the commit that ships, the upload after.
    const r = await release({ args: ['--skip-server', '--to', '2'], again: ['--skip-server', '--from', '6'] });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain('as --to asked: the rest by deploy/live-release.sh --skip-server --from 6');
    expect(r.out).toMatch(/GATE 6\S*\s+\S*skipped: --to 2/);
    const first = r.calls.slice(0, r.calls.length - r.againCalls.length);
    expect(first.some((c) => c.startsWith('npm run desktop:dist'))).toBe(true);
    expect(first.some((c) => /^downloads (?!--dry-run)/.test(c))).toBe(false);
    expect(r.second?.code, r.second?.out).toBe(0);
    expect(r.againCalls).toContain('downloads --reuse-smoke');
    expect(r.againCalls.some((c) => c.startsWith('npx vitest') || c.startsWith('npm run desktop:dist') || c.startsWith('changelog'))).toBe(false);
    expect(r.moderation).toEqual([]);
    expect(r.originMain).toBe(r.head);
    expect((await release({ args: ['--from', '6', '--to', '2'] })).code).toBe(2);
  });

  it('--skip-server --stage (HOR-9080): gate 6 stages with gate 2\'s smoke reused and stops, naming the hold; --from 7 then posts #changelog after the swap', async () => {
    const notes = join(mkdtempSync(join(tmpdir(), 'd2s-notes-')), 'notes.md');
    writeFileSync(notes, '**The patch**\n');
    const r = await release({ args: ['--skip-server', '--stage', '--notes', notes], again: ['--skip-server', '--from', '7'] });
    expect(r.code, r.out).toBe(0);
    const first = r.calls.slice(0, r.calls.length - r.againCalls.length);
    expect(first).toContain('downloads --stage --reuse-smoke');
    expect(first.some((c) => /^downloads (--reuse-smoke)?$/.test(c))).toBe(false);
    expect(first.some((c) => c.startsWith('announce') || c.startsWith('feeds verify'))).toBe(false);
    expect(r.out).toMatch(/GATE 6: the installers staged \(--stage\)[^\n]*\n\s+does: [^\n]*gate 2's on this commit, not played again/);
    expect(r.out).toMatch(/GATE 7\S*\s+\S*skipped: --to 6/);
    expect(r.out).toMatch(/STAGED, nothing players get changed\. The hold, one command from this checkout \([^)]+\): sh tools\/selfhost\/update-live\.sh --in 10 --for 10 --min-build ([0-9.]+) --installers \1; then deploy\/live-release\.sh --skip-server --from 7/);
    // The run after the hold: the feeds checked first, #changelog posted with the notes, then the pushes.
    expect(r.second?.code, r.second?.out).toBe(0);
    const at = (p: RegExp) => r.againCalls.findIndex((c) => p.test(c));
    expect(at(/^feeds verify /)).toBeGreaterThanOrEqual(0);
    expect(at(/^announce [0-9.]+ --notes .*notes\.md$/)).toBeGreaterThan(at(/^feeds verify /));
    expect(r.originMain).toBe(r.head);
    expect(r.moderation).toEqual([]);
    expect((await release({ args: ['--stage'] })).code).toBe(2);
    expect((await release({ args: ['--skip-server', '--stage', '--from', '7'] })).code).toBe(2);
  });

  it('--from 7 after --stage stops at the feeds where the hold never swapped the installers: nothing posted or pushed', async () => {
    const r = await release({ args: ['--skip-server', '--stage'], again: ['--skip-server', '--from', '7'], fail: ['feeds-verify'] });
    expect(r.code, r.out).toBe(0);
    expect(r.second?.code).not.toBe(0);
    expect(r.second?.out).toContain('staged at gate 6, they go live in the hold, tools/selfhost/update-live.sh --min-build');
    expect(r.againCalls.some((c) => c.startsWith('announce'))).toBe(false);
    expect(r.originMain).not.toBe(r.head);
  });

  it('gate 1 with no changelog fragments: nothing folded, and the checklist says no tickets', async () => {
    // With no changelog fragments: nothing folded, and the checklist says no tickets (the dry run of 23 Nov stopped there).
    const r = await release({ args: ['--skip-server'], fragments: false });
    expect(r.code, r.out).toBe(0);
    expect(r.calls.some((c) => c.startsWith('changelog'))).toBe(false);
    expect(r.out).toContain('nothing to fold (no changes/*.json)');
    expect(r.out).toMatch(/to Done, each with a line naming [0-9.]+: none in the fold/);
  });

  it("a build's replay kit not put stops the release at gate 7, nothing pushed; --from 7 puts it and finishes (HOR-9290)", async () => {
    const r = await release({ args: ['--skip-server'], fail: ['kits'], again: ['--skip-server', '--from', '7'] });
    expect(r.code).not.toBe(0);
    expect(r.out).toContain('the release STOPPED at gate 7');
    expect(r.out).toContain("A build's replay kit isn't served");
    expect(r.out).not.toContain('RESULT: build');
    // Stopped before the baseline and the push: main and batch/next wait for the kits.
    const first = r.calls.slice(0, r.calls.length - r.againCalls.length);
    expect(first.filter((c) => c.startsWith('kits '))).toHaveLength(1);
    expect(first.some((c) => c.includes('--save-baseline') || c.trim() === 'site')).toBe(false);
    expect(r.second?.code, r.second?.out).toBe(0);
    expect(r.againCalls.filter((c) => c.startsWith('kits put-missing live '))).toHaveLength(1);
    expect(r.againCalls.some((c) => c.startsWith('downloads') || c.startsWith('npx vitest'))).toBe(false);
    expect(r.second?.out).toMatch(/RESULT: build [0-9.]+'s installers are live/);
    expect(r.originMain).toBe(r.head);
  });

  it('a release worktree that finished a release before (gate 7 on its commit, pushed) is made again, not shipped again', async () => {
    const r = await release({ args: ['--dry-run', '--skip-server'], typed: '', finishedBefore: true });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/the last release's worktree \(gate 7 passed on [0-9a-f]+, pushed\): removed, and a new one made/);
    expect(r.out).toMatch(/made: .*release-\d{8} on release\/live-\d{8}-\d{4}, from origin\/main/);
    untouched(r);
  });

  it("another day's release worktree, left unfinished, is never this release's: the day's own is made (HOR-9349)", async () => {
    const r = await release({ args: ['--dry-run', '--skip-server'], typed: '', finishedBefore: true, leftover: true });
    expect(r.code, r.out).toBe(0);
    expect(r.out).not.toMatch(/release-live/);
    expect(r.out).toMatch(/made: .*release-\d{8} on release\/live-\d{8}-\d{4}, from origin\/main/);
    untouched(r);
  });

  });
