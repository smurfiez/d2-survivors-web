// The server's releases layout (HOR-512, deploy/release-remote.sh), played on a scratch folder as the server would run
// it: the one-time migration of the plain dist/, a deploy staged from the live release's hard links and swapped in, a
// rollback and back, the live build deployed again, the oldest releases going past five, and a takedown (HOR-1315,
// docs/takedown.md): the notice in place of the site, which no deploy, preview or bare rollback undoes.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../deploy/release-remote.sh', import.meta.url));
const site = mkdtempSync(join(tmpdir(), 'd2s-site-'));
afterAll(() => rmSync(site, { recursive: true, force: true }));

/** The script on the scratch site: its output, or throws with its message. */
function remote(...args: string[]) {
  const dry = args[0] === '--dry-run' ? [args.shift()!] : [];
  try {
    return execFileSync('bash', [script, ...dry, site, ...args], { encoding: 'utf8', env: { ...process.env, D2_RELEASES_TEST: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    throw new Error(String((error as { stderr?: string }).stderr || (error as Error).message).trim());
  }
}
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(site, path)), { recursive: true });
  // As rsync writes a changed file: a new one put in place, so a hard link to the old stays the old.
  rmSync(join(site, path), { force: true });
  writeFileSync(join(site, path), text);
};
const read = (path: string) => new TextDecoder().decode(readFileSync(join(site, path)));
const inode = (path: string) => lstatSync(join(site, path)).ino;
const live = () => readlinkSync(join(site, 'dist'));
/** A deploy of `build`: staged, its page changed as an upload would, then made live. */
function deploy(build: string, note?: string) {
  remote('stage', build);
  write(`releases/${build}.partial/index.html`, `page ${build}`);
  return remote('activate', build, ...(note ? [note] : []));
}

/**
 * The steps past the old layout run the script as the server does, with rsync and real symlinks: a Mac has both,
 * Windows (Git Bash) has neither, so there they're skipped (HOR-727), and so on a Linux without rsync (a cloud
 * checkout's, HOR-8183). The syntax check and the old layout's refusal still run.
 */
const hasRsync = (() => {
  try {
    execFileSync('rsync', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const serverTest = test.skipIf(process.platform === 'win32' || !hasRsync);

describe('the releases layout', () => {
  test('every deploy script parses', () => {
    for (const name of ['deploy.sh', 'downloads.sh', 'rollback.sh', 'migrate-releases.sh', 'release-remote.sh', 'update-site.sh', 'takedown.sh']) {
      expect(() => execFileSync('bash', ['-n', fileURLToPath(new URL(`../deploy/${name}`, import.meta.url))], { stdio: 'pipe' }), name).not.toThrow();
    }
  });

  test('a site in the old layout says so, and refuses a deploy until migrated', () => {
    write('dist/index.html', 'page 14');
    write('dist/assets/index-abc.js', 'const b="20261017.14 · 82066fb";');
    write('dist/d2/units.json', '{"big":true}');
    write('dist/download/latest-mac.yml', 'version: 2026.1017.14');
    expect(remote('status')).toMatch(/Old layout/);
    expect(() => remote('stage', '20261017.15')).toThrow(/migrate-releases\.sh/);
    expect(() => remote('rollback')).toThrow(/old layout/);
  });

  serverTest('the migration: a dry run changes nothing, then dist/ becomes the live build read from its bundle', () => {
    expect(remote('--dry-run', 'migrate')).toMatch(/would: mv dist dist\.pre-releases/);
    expect(lstatSync(join(site, 'dist')).isDirectory()).toBe(true);
    expect(remote('migrate')).toMatch(/Live: 20261017\.14/);
    expect(lstatSync(join(site, 'dist')).isSymbolicLink()).toBe(true);
    expect(live()).toBe('releases/20261017.14');
    expect(read('dist/index.html')).toBe('page 14');
    expect(inode('releases/20261017.14/d2/units.json')).toBe(inode('dist.pre-releases/d2/units.json'));
    expect(() => remote('migrate')).toThrow(/Already in the releases layout/);
  });

  serverTest("a deploy: staged from the live release's hard links, live in one swap, the release before kept whole", () => {
    expect(remote('--dry-run', 'stage', '20261017.15')).toMatch(/would: rsync -a --link-dest/);
    expect(existsSync(join(site, 'releases/20261017.15.partial'))).toBe(false);
    remote('stage', '20261017.15');
    expect(read('releases/20261017.15.partial/download/latest-mac.yml')).toBe('version: 2026.1017.14');
    expect(live()).toBe('releases/20261017.14');
    write('releases/20261017.15.partial/index.html', 'page 15');
    expect(remote('activate', '20261017.15', 'smoke skipped - the VPS was down')).toMatch(/Live: 20261017\.15 \(was 20261017\.14\)/);
    expect(read('dist/index.html')).toBe('page 15');
    expect(read('releases/20261017.14/index.html')).toBe('page 14');
    expect(inode('releases/20261017.15/d2/units.json')).toBe(inode('releases/20261017.14/d2/units.json'));
    expect(existsSync(join(site, 'releases/20261017.15.partial'))).toBe(false);
    expect(read('deploys.log')).toMatch(/deploy 20261017\.15 \(was 20261017\.14\) - smoke skipped - the VPS was down\n$/);
  });

  serverTest('a rollback goes to the release before, or a named one, and says what it can go to', () => {
    expect(remote('--dry-run', 'rollback')).toMatch(/would: ln -s releases\/20261017\.14/);
    expect(live()).toBe('releases/20261017.15');
    expect(remote('rollback')).toMatch(/Live: 20261017\.14 \(was 20261017\.15\)/);
    expect(read('dist/index.html')).toBe('page 14');
    expect(() => remote('rollback')).toThrow(/No release before 20261017\.14/);
    expect(() => remote('rollback', '20261017.9')).toThrow(/No release 20261017\.9/);
    expect(remote('rollback', '20261017.15')).toMatch(/Live: 20261017\.15/);
    expect(() => remote('rollback', '20261017.15')).toThrow(/already live/);
    expect(read('deploys.log')).toMatch(/rollback to 20261017\.14 \(was 20261017\.15\)\nrollback|rollback to 20261017\.15/);
  });

  serverTest('the live build deployed again (its installers uploaded after it) stays live throughout', () => {
    expect(deploy('20261017.15')).toMatch(/Live: 20261017\.15 \(was 20261017\.15\)/);
    expect(live()).toBe('releases/20261017.15');
    expect(read('dist/index.html')).toBe('page 20261017.15');
    expect(existsSync(join(site, 'releases/20261017.15.partial'))).toBe(false);
  });

  serverTest('past five releases the oldest go, and an unfinished upload with them', () => {
    // An upload a stopped deploy left goes with the next deploy.
    remote('stage', '20261017.99');
    const next = deploy('20261018.1');
    expect(next).toMatch(/Removing an unfinished upload, releases\/20261017\.99\.partial/);
    expect(next).not.toMatch(/Removing release/);
    for (const build of ['20261018.2', '20261018.3']) expect(deploy(build)).not.toMatch(/Removing/);
    // The sixth: the oldest goes.
    expect(deploy('20261018.10')).toMatch(/Removing release 20261017\.14/);
    // Builds sort by day, then by count as a number: 18.10 after 18.3.
    expect(remote('status').match(/^ {2}\d{8}\.\d+/gm)).toEqual(['  20261017.15', '  20261018.1', '  20261018.2', '  20261018.3', '  20261018.10']);
    expect(deploy('20261019.1')).toMatch(/Removing release 20261017\.15/);
    expect(remote('status')).toMatch(/20261019\.1 {3}<- live/);
    expect(existsSync(join(site, 'releases/20261017.15'))).toBe(false);
  });

  serverTest('a takedown needs its notice uploaded first', () => {
    expect(() => remote('takedown')).toThrow(/No takedown\/index\.html: upload the notice first/);
    expect(live()).toBe('releases/20261019.1');
  });

  serverTest('a takedown: the notice live in one rename, the preview, the mirror and the plain website gone, the releases kept', () => {
    write('takedown/index.html', 'the notice');
    write('takedown/download/index.html', 'the notice');
    write('next/index.html', 'a preview');
    write('mirror/d2/units.json', '{"big":true}');
    write('site/index.html', 'plain website');
    expect(remote('--dry-run', 'takedown')).toMatch(/would: ln -s takedown[\s\S]*Removing next\/\n {2}would: rm -rf next[\s\S]*Removing mirror\/\n {2}would: rm -rf mirror[\s\S]*Removing site\/\n {2}would: rm -rf site/);
    expect(live()).toBe('releases/20261019.1');
    expect(existsSync(join(site, 'mirror/d2/units.json'))).toBe(true);
    expect(read('dist/download/latest-mac.yml')).toBe('version: 2026.1017.14');
    expect(remote('takedown')).toMatch(/Live: the takedown notice \(was 20261019\.1\)/);
    expect(live()).toBe('takedown');
    expect(read('dist/index.html')).toBe('the notice');
    // The installers and the update feed were the release's own: none answers now.
    expect(existsSync(join(site, 'dist/download/latest-mac.yml'))).toBe(false);
    expect(existsSync(join(site, 'next'))).toBe(false);
    expect(existsSync(join(site, 'mirror'))).toBe(false);
    expect(existsSync(join(site, 'site'))).toBe(false);
    expect(read('releases/20261019.1/index.html')).toBe('page 20261019.1');
    expect(read('deploys.log')).toMatch(/takedown \(was 20261019\.1\)\n$/);
    expect(remote('status')).toMatch(/dist -> takedown\nThe takedown notice is live/);
    expect(remote('takedown')).toMatch(/The takedown notice is live already/);
  });

  serverTest('while it holds, no deploy or preview goes up, and only a rollback that names its build puts the site back', () => {
    expect(() => remote('stage', '20261019.2')).toThrow(/The site is taken down \(docs\/takedown\.md\): no deploy/);
    expect(existsSync(join(site, 'releases/20261019.2.partial'))).toBe(false);
    // A preview's upload that got past deploy.sh's check is taken out again.
    write('next/index.html', 'a preview');
    expect(() => remote('preview', 'preview/branch-abc1234')).toThrow(/no preview/);
    expect(existsSync(join(site, 'next'))).toBe(false);
    expect(() => remote('rollback')).toThrow(/The takedown notice is live: name the build to put back/);
    expect(live()).toBe('takedown');
    expect(remote('rollback', '20261019.1')).toMatch(/Live: 20261019\.1 \(was takedown\)/);
    expect(read('dist/index.html')).toBe('page 20261019.1');
    expect(deploy('20261019.2')).toMatch(/Live: 20261019\.2 \(was 20261019\.1\)/);
  });
});
