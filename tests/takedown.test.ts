// The takedown (HOR-1315, docs/takedown.md): deploy/takedown.sh read for its refusal and its steps, as the deploy
// scripts are, and played with --dry-run only, from a scratch copy whose ssh, rsync, curl and git note any call: a dry
// run reaches for none of them. Its server side, release-remote.sh's takedown, plays on a scratch site in
// releaseLayout.test.ts.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const script = read('deploy/takedown.sh');
const notice = read('deploy/takedown/index.html');

/** Where `text` first appears in the script, which must have it. */
function at(text: string) {
  const index = script.indexOf(text);
  expect(index, text).toBeGreaterThanOrEqual(0);
  return index;
}

describe('deploy/takedown.sh, read', () => {
  test("refuses to run without a person's terminal, unless it's a dry run, before it reads anything", () => {
    expect(script).toMatch(/if \[ -z "\$dry" \] && \[ ! -t 0 \]; then\n\s+echo "A takedown runs only from a person's terminal[^\n]*" >&2\n\s+exit 1\n\s*fi/);
    expect(at('[ ! -t 0 ]')).toBeLessThan(at('source .env.deploy'));
  });

  test('asks for a typed confirmation before it changes anything, and stops on any other answer', () => {
    expect(script).toMatch(/phrase='take down d2s\.smurfiez\.com'/);
    // An end of input (Ctrl-D) is no answer, and refused the same.
    expect(script).toMatch(/read -r -p "Type \\"\$phrase\\" to go on: " typed \|\| typed=\n\s+if \[ "\$typed" != "\$phrase" \]; then\n\s+echo "Not confirmed: nothing changed" >&2\n\s+exit 1/);
    expect(at('read -r -p "Type')).toBeLessThan(at('step "1.'));
  });

  test("its steps in order: the notice up at every page, the swap on the server, the run previews stopped, Cloudflare's purge, the checks", () => {
    const steps = [
      at(`"$D2_DEPLOY_HOST:$site/takedown/"`),
      at(`"bash -s -- '$site' takedown" < deploy/release-remote.sh`),
      at('systemctl disable --now d2s-site-preview &&'),
      at('purge_cache'),
      at('grep -qF "$marker"'),
    ];
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    // Every page the site builds (vite.config.ts, hyphenated folders included), the setup route
    // pages and the download page get the notice.
    const built = [...read('vite.config.ts').matchAll(/\$\{ROOT\}([\w/-]+\.html)/g)].map((m) => m[1]);
    expect(built.length).toBeGreaterThanOrEqual(6);
    const pages = /pages=\(([^)]*)\)/.exec(script)![1].split(/\s+/).filter(Boolean);
    for (const page of [...built, 'setup.html', 'setup/index.html', 'download/index.html']) {
      expect(pages, page).toContain(page);
    }
    // What the checks look for is the notice's own title.
    expect(notice).toContain(/marker='([^']+)'/.exec(script)![1]);
  });

  test("takes deploy.sh's lock and touches only this site's folder; no tag, push, changelog or announcement", () => {
    expect(script).toMatch(/lock="\$\(git rev-parse --git-common-dir\)\/deploy\.lock"/);
    expect(script).toMatch(/\*\/d2s\.smurfiez\.com\/dist\) ;;\n\s+\*\) echo "Refusing to take down/);
    expect(script).not.toMatch(/git (push|tag)|build-id\.ts|changelog\.ts|announce\.ts|desktop:dist/);
    // The Cloudflare token reaches curl on stdin, never in a command line or the output.
    expect(script).toMatch(/printf 'header = "Authorization: Bearer %s"\\n' "\$D2_CF_TOKEN" \| curl -s -K -/);
    expect(script.match(/\$D2_CF_TOKEN|\$\{D2_CF_TOKEN/g)).toHaveLength(2);
  });
});

describe('the notice page', () => {
  test('stands alone: no script, no other file, kept out of search, in English and Korean', () => {
    expect(notice).not.toMatch(/<script|<link|<img|src=/i);
    expect([...notice.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['mailto:hello@d2s.smurfiez.com', 'mailto:hello@d2s.smurfiez.com']);
    expect(notice).toMatch(/<meta name="robots" content="noindex" \/>/);
    expect(notice).toMatch(/<section lang="en">[\s\S]*has been taken down[\s\S]*<section lang="ko">[\s\S]*서비스 중단/);
  });

  test("names nothing of Blizzard's", () => {
    const text = notice.replace(/<!--[\s\S]*?-->/g, '');
    expect(text).not.toMatch(/Blizzard|Diablo|디아블로/i);
  });
});

describe('deploy/takedown.sh --dry-run', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'd2s-takedown-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  mkdirSync(join(scratch, 'deploy/takedown'), { recursive: true });
  for (const file of ['deploy/takedown.sh', 'deploy/takedown/index.html', 'deploy/release-remote.sh']) copyFileSync(join(root, file), join(scratch, file));
  // The tools a real takedown uses, each only noting that it was called.
  const bin = join(scratch, 'bin');
  const calls = join(scratch, 'calls.log');
  mkdirSync(bin, { recursive: true });
  for (const tool of ['ssh', 'rsync', 'curl', 'git', 'mktemp', 'cp']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> '${calls}'\nexit 1\n`);
    chmodSync(join(bin, tool), 0o755);
  }
  const ENV = 'D2_DEPLOY_HOST=root@203.0.113.7\nD2_DEPLOY_KEY=/keys/example\nD2_DEPLOY_DIR=/home/deploy/d2s.smurfiez.com/dist\n';

  /** The dry run with `env` as its .env.deploy (none when null): its output, or throws with what it said. */
  function dryRun(env: string | null) {
    rmSync(join(scratch, '.env.deploy'), { force: true });
    if (env !== null) writeFileSync(join(scratch, '.env.deploy'), env);
    try {
      return execFileSync('bash', [join(scratch, 'deploy/takedown.sh'), '--dry-run'], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
        // No terminal, as an agent's commands have: a dry run goes on regardless.
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      throw new Error(String((error as { stderr?: string }).stderr || (error as Error).message).trim());
    }
  }

  test('prints every step against the server in .env.deploy, and connects to nothing', () => {
    const out = dryRun(ENV);
    expect(out).toContain('would ask: Type "take down d2s.smurfiez.com" to go on');
    for (const page of ['index.html', 'play/index.html', 'play/setup.html', 'setup.html', 'setup/index.html', 'faq/index.html', 'privacy/index.html', 'legal/index.html', 'leaderboards/index.html', 'patch-notes/index.html', 'claim/index.html', 'wiki/index.html', 'download/index.html']) {
      expect(out).toContain(`would stage: deploy/takedown/index.html as takedown/${page}\n`);
    }
    expect(out).toContain("would: ssh -i /keys/example -o BatchMode=yes root@203.0.113.7 mkdir -p '/home/deploy/d2s.smurfiez.com/takedown'");
    expect(out).toMatch(/would: rsync -rlpz --checksum --delete .* root@203\.0\.113\.7:\/home\/deploy\/d2s\.smurfiez\.com\/takedown\//);
    expect(out).toContain("would: ssh -i /keys/example -o BatchMode=yes root@203.0.113.7 bash -s -- '/home/deploy/d2s.smurfiez.com' takedown < deploy/release-remote.sh");
    expect(out).toContain('would ask: purge by hand');
    expect(out).toMatch(/would check: \/, \/play\/, \/faq\/, \/legal\/, \/wiki\/ and \/download\/ at https:\/\/d2s\.smurfiez\.com show the notice/);
    expect(out).toContain('the skill chart, if you published one');
    expect(out.trim().endsWith('Dry run: nothing connected to, uploaded or changed')).toBe(true);
    // The run previews stopped and disabled on the server (the old leaderboard's service is retired, 19 Dec 2026).
    expect(out).toContain('would: ssh -i /keys/example -o BatchMode=yes root@203.0.113.7 systemctl disable --now d2s-site-preview');
    expect(out).not.toContain('d2s-leaderboard');
    for (const n of [1, 2, 3, 4, 5, 6]) expect(out).toMatch(new RegExp(`\\n${n}\\. `));
    expect(existsSync(calls), existsSync(calls) ? readFileSync(calls, 'utf8') : '').toBe(false);
  });

  test("with Cloudflare's token it would purge through the API, and never prints the token", () => {
    const out = dryRun(`${ENV}D2_CF_ZONE=0123456789abcdef\nD2_CF_TOKEN=secret-token-value\n`);
    expect(out).toContain('would: curl -X POST https://api.cloudflare.com/client/v4/zones/0123456789abcdef/purge_cache with {"purge_everything":true}');
    expect(out).not.toContain('purge by hand');
    expect(out).not.toContain('secret-token-value');
    expect(existsSync(calls)).toBe(false);
  });

  test('without .env.deploy it shows placeholders', () => {
    const out = dryRun(null);
    expect(out).toContain('(No .env.deploy here: the server is shown as placeholders.)');
    expect(out).toContain("would: ssh -i <ssh key> -o BatchMode=yes <user@host> bash -s -- '/home/deploy/d2s.smurfiez.com' takedown < deploy/release-remote.sh");
    expect(existsSync(calls)).toBe(false);
  });

  test("refuses a folder that isn't the site's, even in a dry run", () => {
    expect(() => dryRun(ENV.replace('/home/deploy/d2s.smurfiez.com/dist', '/home/deploy/other.site/dist'))).toThrow(/Refusing to take down \/home\/deploy\/other\.site\/dist/);
    expect(existsSync(calls)).toBe(false);
  });
});
