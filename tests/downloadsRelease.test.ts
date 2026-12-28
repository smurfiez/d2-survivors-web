// The downloads-only release (deploy/downloads.sh, docs/release.md "Desktop-only releases"): since the 20 Nov takedown
// only /download/ is served, so a release is the installers (the Mac's two, Apple silicon's and Intel's, HOR-8713). Its feed checks (deploy/feeds.ts) on scratch
// release folders and a local server with byte ranges, its server side (release-remote.sh downloads) on a scratch
// site, and the script read for its order and refusals, and run for its arguments: nothing here reaches a server.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkRelease, parseFeed, STABLE, stageRelease, verifySite } from '../deploy/feeds.ts';
import { DOWNLOADS } from '../src/site/pages.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'd2s-downloads-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const BUILD = '20261121.1';
const VERSION = '2026.1121.1';
const sha512 = (text: string) => Buffer.from(createHash('sha512').update(text).digest('hex'), 'hex').toString('base64');

/** A feed as electron-builder writes it, naming each file with its size and sha512 as they are in `dir`. */
function feed(dir: string, version: string, path: string, files: string[]) {
  const listed = files.map((file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    return `  - url: ${file}\n    sha512: ${sha512(text)}\n    size: ${Buffer.byteLength(text)}`;
  });
  return `version: ${version}\nfiles:\n${listed.join('\n')}\npath: ${path}\nsha512: x\nreleaseDate: '2026-11-21T10:00:00.000Z'\n`;
}

/** A release/ as the three desktop:dist builds leave it for `build`, its packages' contents `tag` (a build's own bytes). */
function release(name: string, build = BUILD, tag = build) {
  const dir = join(scratch, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const put = (file: string, text: string) => writeFileSync(join(dir, file), text);
  const pkg = (rest: string) => `D2-Survivors-${build}-${rest}`;
  // Each package long enough that its last bytes tell builds apart, as a real one's do.
  for (const rest of ['mac-arm64.zip', 'mac-arm64.dmg', 'mac-x64.zip', 'mac-x64.dmg', 'win-x64-setup.exe', 'linux-x64.AppImage']) put(pkg(rest), `${rest} of ${tag} `.repeat(50));
  put(`${pkg('mac-arm64.zip')}.blockmap`, 'zip map');
  put(`${pkg('mac-x64.zip')}.blockmap`, 'intel zip map');
  put(`${pkg('win-x64-setup.exe')}.blockmap`, 'exe map');
  const version = `${build.slice(0, 4)}.${Number(build.slice(4, 8))}.${build.split('.')[1]}`;
  // One feed for both Macs, as electron-builder writes it for arm64 and x64 together; electron-updater picks by chip.
  put('latest-mac.yml', feed(dir, version, pkg('mac-arm64.zip'), [pkg('mac-arm64.zip'), pkg('mac-arm64.dmg'), pkg('mac-x64.zip'), pkg('mac-x64.dmg')]));
  put('latest.yml', feed(dir, version, pkg('win-x64-setup.exe'), [pkg('win-x64-setup.exe')]));
  put('latest-linux.yml', feed(dir, version, pkg('linux-x64.AppImage'), [pkg('linux-x64.AppImage')]));
  // What the builds leave beside them and never goes up.
  put('builder-debug.yml', 'debug');
  return dir;
}

describe('deploy/feeds.ts: a feed read', () => {
  test("electron-builder's latest-mac.yml: its version, its path and each file's url, size and sha512", () => {
    const text = `version: 2026.1105.3\nfiles:\n  - url: D2-Survivors-20261105.3-mac-arm64.zip\n    sha512: abc==\n    size: 131949959\n  - url: D2-Survivors-20261105.3-mac-arm64.dmg\n    sha512: def==\n    size: 133843880\npath: D2-Survivors-20261105.3-mac-arm64.zip\nsha512: abc==\nreleaseDate: '2026-11-05T19:38:53.769Z'\n`;
    expect(parseFeed(text)).toEqual({
      version: '2026.1105.3',
      path: 'D2-Survivors-20261105.3-mac-arm64.zip',
      files: [
        { url: 'D2-Survivors-20261105.3-mac-arm64.zip', sha512: 'abc==', size: 131949959 },
        { url: 'D2-Survivors-20261105.3-mac-arm64.dmg', sha512: 'def==', size: 133843880 },
      ],
    });
    // Quoted and with Windows line ends, as a feed edited by hand might be.
    expect(parseFeed("version: '2026.1121.1'\r\npath: \"a.exe\"\r\n").version).toBe('2026.1121.1');
    expect(parseFeed('').version).toBe('');
  });
});

describe('the versioned packages kept 30 days (HOR-9409)', () => {
  test("Caddy's rule takes every versioned package and blockmap, and no stable name, feed or page", () => {
    const caddy = readFileSync(join(root, 'deploy/Caddyfile.d2survivors'), 'utf8');
    const rule = new RegExp(/@versioned path_regexp (\S+)/.exec(caddy)![1]);
    expect(caddy).toMatch(/header @versioned Cache-Control "public, max-age=2592000"/);
    for (const name of ['D2-Survivors-20261210.1-mac-arm64.dmg', 'D2-Survivors-20261210.1-mac-x64.zip', 'D2-Survivors-20261210.1-mac-arm64.zip.blockmap', 'D2-Survivors-20261210.1-win-x64-setup.exe', 'D2-Survivors-20261210.1-win-x64-setup.exe.blockmap', 'D2-Survivors-20261210.1-linux-x64.AppImage']) {
      expect(rule.test(`/download/${name}`), name).toBe(true);
    }
    for (const name of [...STABLE.map((s) => s.name), 'latest.yml', 'latest-mac.yml', 'latest-linux.yml', '', 'index.html', 'beta/D2-Survivors-20261210.1-win-x64-setup.exe']) {
      expect(rule.test(`/download/${name}`), name).toBe(false);
    }
  });
});

describe("the site's assets for its own pages (HOR-9409's review)", () => {
  test('CORP same-site on /assets/, but the link-preview card a chat client may show from its own page', () => {
    const caddy = readFileSync(join(root, 'deploy/Caddyfile.d2survivors'), 'utf8');
    expect(caddy).toMatch(/@corp \{\s*path \/assets\/\*\s*not path \/assets\/og-card\.png\s*\}\s*header @corp Cross-Origin-Resource-Policy same-site/);
    expect(caddy).not.toMatch(/header \/assets\/\* Cross-Origin-Resource-Policy/);
    expect(readFileSync(join(root, 'src/site/preview.ts'), 'utf8')).toContain('/assets/og-card.png');
  });
});

describe("the site's errors never cached (HOR-9409's review)", () => {
  test("handle_errors says no-store, so a versioned name's 404 never keeps @versioned's 30 days", () => {
    const caddy = readFileSync(join(root, 'deploy/Caddyfile.d2survivors'), 'utf8');
    const errors = caddy.slice(caddy.indexOf('handle_errors {'));
    expect(errors.slice(0, errors.indexOf('}'))).toMatch(/header Cache-Control "no-store"/);
  });
});

describe('the stable installer names, everywhere they are listed', () => {
  // An installer added to STABLE (the Intel Mac's, HOR-8713) is served no-cache, purged, linked and checked like the rest.
  test('Caddy, the purges, the download page and the site name each one, and the site links nothing else', () => {
    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    const caddy = /@stableinstallers path (.*)/.exec(read('deploy/Caddyfile.d2survivors'))![1].split(' ');
    const deploy = read('deploy/deploy.sh');
    const downloads = read('deploy/downloads.sh');
    const page = read('public/download/index.html');
    for (const { name } of STABLE) {
      expect(caddy, name).toContain(`/download/${name}`);
      expect(deploy, name).toMatch(new RegExp(`downloads=\\([^)]*\\b${name.replace(/\./g, '\\.')}\\b`));
      expect(downloads.split(name).length - 1, name).toBe(2);
    }
    // The fork's browser download page links the GitHub Releases assets.
    expect(page).toContain('https://github.com/smurfiez/d2-survivors-web/releases/latest/download/');
    expect(caddy).toHaveLength(STABLE.length);
    expect(DOWNLOADS.map((d) => d.file).sort()).toEqual(STABLE.map((s) => s.name).sort());
  });
});

describe('deploy/feeds.ts check: release/ against the build', () => {
  test('the three feeds of this build: every file they name, their blockmaps, the stable names and the feeds go up', () => {
    const dir = release('ok');
    const { problems, uploads } = checkRelease(dir, BUILD);
    expect(problems).toEqual([]);
    const names = uploads.map((u) => u.name);
    expect(names.sort()).toEqual(
      [
        `D2-Survivors-${BUILD}-mac-arm64.zip`,
        `D2-Survivors-${BUILD}-mac-arm64.zip.blockmap`,
        `D2-Survivors-${BUILD}-mac-arm64.dmg`,
        `D2-Survivors-${BUILD}-mac-x64.zip`,
        `D2-Survivors-${BUILD}-mac-x64.zip.blockmap`,
        `D2-Survivors-${BUILD}-mac-x64.dmg`,
        `D2-Survivors-${BUILD}-win-x64-setup.exe`,
        `D2-Survivors-${BUILD}-win-x64-setup.exe.blockmap`,
        `D2-Survivors-${BUILD}-linux-x64.AppImage`,
        'D2-Survivors-mac-arm64.dmg',
        'D2-Survivors-mac-x64.dmg',
        'D2-Survivors-Setup-win-x64.exe',
        'D2-Survivors-linux-x64.AppImage',
        'latest-mac.yml',
        'latest.yml',
        'latest-linux.yml',
      ].sort(),
    );
    expect(uploads.find((u) => u.name === 'D2-Survivors-Setup-win-x64.exe')!.from).toBe(`D2-Survivors-${BUILD}-win-x64-setup.exe`);
    expect(uploads.find((u) => u.name === 'D2-Survivors-mac-arm64.dmg')!.from).toBe(`D2-Survivors-${BUILD}-mac-arm64.dmg`);
    expect(uploads.find((u) => u.name === 'D2-Survivors-mac-x64.dmg')!.from).toBe(`D2-Survivors-${BUILD}-mac-x64.dmg`);
    expect(names).not.toContain('builder-debug.yml');
  });

  test("another build's installers, or a trial's .0, are refused for this one", () => {
    const dir = release('old', '20261105.3');
    const { problems, uploads } = checkRelease(dir, BUILD);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatch(/latest-mac\.yml names 2026\.1105\.3 \(build 20261105\.3\), not build 20261121\.1 \(2026\.1121\.1\)/);
    expect(uploads).toEqual([]);
    expect(checkRelease(release('trial', '20261121.0'), BUILD).problems).toHaveLength(3);
  });

  test('one platform missing, built again for another build, cut short or swapped is refused, by name', () => {
    const dir = release('broken');
    rmSync(join(dir, 'latest-linux.yml'));
    expect(checkRelease(dir, BUILD).problems).toEqual([expect.stringMatching(/^latest-linux\.yml is missing .*desktop:dist:linux/)]);

    const short = release('short');
    writeFileSync(join(short, `D2-Survivors-${BUILD}-win-x64-setup.exe`), 'cut');
    expect(checkRelease(short, BUILD).problems).toEqual([expect.stringMatching(/win-x64-setup\.exe is 3 bytes, latest\.yml says \d+: a copy cut short/)]);

    // The same size, other bytes: the sha512 tells.
    const swapped = release('swapped');
    const exe = join(swapped, `D2-Survivors-${BUILD}-mac-arm64.dmg`);
    writeFileSync(exe, readFileSync(exe, 'utf8').replace(/d/g, 'x'));
    expect(checkRelease(swapped, BUILD).problems).toEqual([expect.stringMatching(/mac-arm64\.dmg's sha512 isn't the one latest-mac\.yml says/)]);

    // A Mac feed with Apple silicon's app alone (an old build's, before HOR-8713) leaves the Intel link without one.
    const armOnly = release('arm-only');
    writeFileSync(join(armOnly, 'latest-mac.yml'), feed(armOnly, VERSION, `D2-Survivors-${BUILD}-mac-arm64.zip`, [`D2-Survivors-${BUILD}-mac-arm64.zip`, `D2-Survivors-${BUILD}-mac-arm64.dmg`]));
    expect(checkRelease(armOnly, BUILD).problems).toEqual(['latest-mac.yml names no -mac-x64.dmg installer']);

    const gone = release('gone');
    rmSync(join(gone, `D2-Survivors-${BUILD}-linux-x64.AppImage`));
    expect(checkRelease(gone, BUILD).problems).toEqual([expect.stringMatching(/latest-linux\.yml names D2-Survivors-20261121\.1-linux-x64\.AppImage, which isn't in/)]);
  });

  test('a build number is one', () => {
    expect(checkRelease(release('ok'), 'dev').problems).toEqual(["dev isn't a build number (20261121.1)"]);
  });

  test('the command line: the upload listed, or each problem and exit 1', () => {
    const run = (...args: string[]) => execFileSync(process.execPath, [join(root, 'deploy/feeds.ts'), ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    expect(run('check', release('ok'), BUILD)).toContain(`D2-Survivors-Setup-win-x64.exe (D2-Survivors-${BUILD}-win-x64-setup.exe)\n`);
    expect(() => run('check', release('old', '20261105.3'), BUILD)).toThrow(/not build 20261121\.1/);
    expect(() => run('nonsense')).toThrow(/usage: node deploy\/feeds\.ts/);
  });

  test('stage: the upload into a folder of its own, the stable names copies of their build files', () => {
    const dir = release('ok');
    const out = join(scratch, 'staged');
    stageRelease(dir, checkRelease(dir, BUILD).uploads, out);
    expect(readFileSync(join(out, 'D2-Survivors-linux-x64.AppImage'), 'utf8')).toBe(readFileSync(join(dir, `D2-Survivors-${BUILD}-linux-x64.AppImage`), 'utf8'));
    expect(existsSync(join(out, 'builder-debug.yml'))).toBe(false);
    expect(readFileSync(join(out, 'latest.yml'), 'utf8')).toContain(`version: ${VERSION}`);
  });
});

describe('deploy/feeds.ts verify: what players get', () => {
  /** The site as Caddy serves it now: /download/ from `served`, with byte ranges; everything else 404. */
  let served = '';
  let rootStatus = 404;
  let server: Server;
  let site = '';
  beforeAll(async () => {
    server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
      if (path === '/') {
        res.writeHead(rootStatus).end('404 Not Found');
        return;
      }
      const file = join(served, path.replace(/^\/download\//, ''));
      if (!path.startsWith('/download/') || !existsSync(file)) {
        res.writeHead(404).end('404 Not Found');
        return;
      }
      const body = readFileSync(file);
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      if (!range) {
        res.writeHead(200, { 'Content-Length': body.length }).end(body);
        return;
      }
      const start = range[1] === '' ? body.length - Number(range[2]) : Number(range[1]);
      const end = range[1] === '' || range[2] === '' ? body.length - 1 : Number(range[2]);
      res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${body.length}` }).end(body.subarray(start, end + 1));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  /** The live download/ as the release leaves it: `build`'s files staged. */
  function live(build: string, tag = build) {
    const dir = release(`live-${build}-${tag}`, build, tag);
    served = join(scratch, `served-${build}-${tag}`);
    stageRelease(dir, checkRelease(dir, build).uploads, served);
    return dir;
  }

  test('the new build live: every feed names it, every file answers with its size, the stable names are its own, / answers', async () => {
    const dir = live(BUILD);
    const { problems, ok } = await verifySite(site, BUILD, dir);
    expect(problems).toEqual([]);
    expect(ok).toContain(`/download/latest.yml names ${VERSION}`);
    expect(ok).toContain(`/download/D2-Survivors-${BUILD}-mac-arm64.dmg answers 206, ${statSync(join(dir, `D2-Survivors-${BUILD}-mac-arm64.dmg`)).size} bytes`);
    expect(ok).toContain(`/download/D2-Survivors-Setup-win-x64.exe is D2-Survivors-${BUILD}-win-x64-setup.exe`);
    expect(ok).toContain('/ answers 404 (no website)');
    // The plain website up (HOR-8691): / answers 200, which is right, never the 20261130.3 release's stale warning.
    rootStatus = 200;
    try {
      const up = await verifySite(site, BUILD, dir);
      expect(up.problems).toEqual([]);
      expect(up.ok).toContain('/ answers 200 (the plain website)');
    } finally {
      rootStatus = 404;
    }
  });

  test('the build before still live: each feed says so', async () => {
    live('20261105.3');
    const { problems } = await verifySite(site, BUILD, release('ok'));
    for (const name of ['latest-mac.yml', 'latest.yml', 'latest-linux.yml']) expect(problems).toContain(`/download/${name} (as the apps ask) names 2026.1105.3, not ${VERSION}`);
  });

  test("a stable name left another build's, a package missing, / failing: each said", async () => {
    const dir = live(BUILD);
    // The same size, another build's bytes: its last MB tells.
    const other = release('other', BUILD, '20261121.9');
    writeFileSync(join(served, 'D2-Survivors-linux-x64.AppImage'), readFileSync(join(other, `D2-Survivors-${BUILD}-linux-x64.AppImage`)));
    rmSync(join(served, `D2-Survivors-${BUILD}-mac-arm64.zip`));
    rootStatus = 502;
    try {
      const { problems } = await verifySite(site, BUILD, dir);
      expect(problems).toEqual([
        `/download/D2-Survivors-${BUILD}-mac-arm64.zip answers 404`,
        `/download/D2-Survivors-linux-x64.AppImage's last MB isn't D2-Survivors-${BUILD}-linux-x64.AppImage's: another build's`,
        '/ answers 502: neither the plain website (200) nor down (404)',
      ]);
    } finally {
      rootStatus = 404;
    }
  });

  test("a server that doesn't answer is a problem said, never a throw", async () => {
    const { problems } = await verifySite('http://127.0.0.1:1', BUILD, release('ok'));
    expect(problems).toContain('/download/latest.yml answers 599');
  });
});

/** release-remote.sh's downloads on a scratch site, as the server runs it (rsync and real links: not on Windows). */
const hasRsync = (() => {
  try {
    execFileSync('rsync', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
describe.skipIf(process.platform === 'win32' || !hasRsync)("release-remote.sh downloads: the other builds' packages out of the new release", () => {
  const site = join(scratch, 'site');
  const remote = (...args: string[]) => {
    const dry = args[0] === '--dry-run' ? [args.shift()!] : [];
    try {
      return execFileSync('bash', [join(root, 'deploy/release-remote.sh'), ...dry, site, ...args], { encoding: 'utf8', env: { ...process.env, D2_RELEASES_TEST: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      throw new Error(String((error as { stderr?: string }).stderr || (error as Error).message).trim());
    }
  };
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(site, path)), { recursive: true });
    rmSync(join(site, path), { force: true });
    writeFileSync(join(site, path), text);
  };
  const has = (path: string) => existsSync(join(site, path));
  const OLD = '20261105.3';

  test('a dry run reads the live release; the real one leaves this build, every blockmap, the page and the stable names', () => {
    // The live release as the 5 Nov deploy left it, and a package of the build before it that one carried along.
    const live = `releases/${OLD}`;
    write(`${live}/index.html`, 'the landing, unserved');
    for (const file of ['index.html', 'latest.yml', 'D2-Survivors-Setup-win-x64.exe', `D2-Survivors-${OLD}-win-x64-setup.exe`, `D2-Survivors-${OLD}-win-x64-setup.exe.blockmap`, `D2-Survivors-${OLD}-mac-arm64.zip`, 'D2-Survivors-20261104.2-mac-arm64.zip.blockmap', 'D2-Survivors-20261104.2-linux-x64.AppImage', 'notes.txt']) {
      write(`${live}/download/${file}`, `old ${file}`);
    }
    execFileSync('ln', ['-s', live, join(site, 'dist')]);

    expect(() => remote('downloads', BUILD)).toThrow(/No upload for 20261121\.1/);
    const dry = remote('--dry-run', 'downloads', BUILD);
    expect(dry).toMatch(/what would go from the live release's download\//);
    expect(dry).toContain(`Removing D2-Survivors-${OLD}-mac-arm64.zip from download/\n  would: rm -f dist/download/D2-Survivors-${OLD}-mac-arm64.zip`);
    expect(has(`${live}/download/D2-Survivors-${OLD}-mac-arm64.zip`)).toBe(true);

    remote('stage', BUILD);
    const next = `releases/${BUILD}.partial/download`;
    for (const file of ['latest.yml', 'D2-Survivors-Setup-win-x64.exe', `D2-Survivors-${BUILD}-win-x64-setup.exe`, `D2-Survivors-${BUILD}-win-x64-setup.exe.blockmap`, `D2-Survivors-${BUILD}-mac-arm64.zip`]) write(`${next}/${file}`, `new ${file}`);
    expect(remote('downloads', BUILD)).toMatch(/holds build 20261121\.1's packages alone \(3 of other builds removed\)/);
    for (const gone of [`D2-Survivors-${OLD}-win-x64-setup.exe`, `D2-Survivors-${OLD}-mac-arm64.zip`, 'D2-Survivors-20261104.2-linux-x64.AppImage']) expect(has(`${next}/${gone}`), gone).toBe(false);
    for (const kept of ['index.html', 'notes.txt', `D2-Survivors-${OLD}-win-x64-setup.exe.blockmap`, 'D2-Survivors-20261104.2-mac-arm64.zip.blockmap', `D2-Survivors-${BUILD}-mac-arm64.zip`]) expect(has(`${next}/${kept}`), kept).toBe(true);
    expect(readFileSync(join(site, next, 'D2-Survivors-Setup-win-x64.exe'), 'utf8')).toBe('new D2-Survivors-Setup-win-x64.exe');
    // The live release untouched until the swap, and whole after it, for a rollback.
    expect(has(`${live}/download/D2-Survivors-${OLD}-mac-arm64.zip`)).toBe(true);
    expect(remote('activate', BUILD, 'downloads only')).toMatch(/Live: 20261121\.1 \(was 20261105\.3\)/);
    expect(readFileSync(join(site, 'dist/download/latest.yml'), 'utf8')).toBe('new latest.yml');
    expect(readFileSync(join(site, 'deploys.log'), 'utf8')).toMatch(/deploy 20261121\.1 \(was 20261105\.3\) - downloads only\n$/);
    // The rollback: the installers before, back in one swap.
    expect(remote('rollback')).toMatch(/Live: 20261105\.3 \(was 20261121\.1\)/);
    expect(readlinkSync(join(site, 'dist'))).toBe(`releases/${OLD}`);
    expect(readFileSync(join(site, 'dist/download/latest.yml'), 'utf8')).toBe('old latest.yml');
  });

  test('refuses what is not a build number', () => {
    expect(() => remote('downloads', '../etc')).toThrow(/isn't a build number/);
  });

  // The short hold (HOR-9080): the upload staged before the hold, checked again inside it, then the one rename.
  test('staged: what --swap renames in, its three feeds naming the build; serves: what dist serves', () => {
    const NEW = '20261205.1';
    const version = '2026.1205.1';
    expect(() => remote('staged', NEW)).toThrow(/Nothing staged for 20261205\.1/);
    remote('stage', NEW);
    const next = `releases/${NEW}.partial/download`;
    write(`${next}/latest-mac.yml`, `version: ${version}\n`);
    write(`${next}/latest.yml`, `version: ${version}\n`);
    expect(() => remote('staged', NEW)).toThrow(/latest-linux\.yml doesn't name 2026\.1205\.1/);
    write(`${next}/latest-linux.yml`, `version: '${version}'\n`);
    expect(remote('staged', NEW)).toMatch(/^Staged: releases\/20261205\.1\.partial, its three feeds naming 2026\.1205\.1; live is /);
    expect(() => remote('serves', NEW)).toThrow(/dist\/download\/latest-mac\.yml doesn't name 2026\.1205\.1/);
    remote('activate', NEW, 'downloads only. staged before the hold, swapped in it');
    expect(remote('serves', NEW)).toContain(`dist -> releases/${NEW}: its three feeds name ${version}`);
    expect(readFileSync(join(site, 'deploys.log'), 'utf8')).toMatch(/deploy 20261205\.1 \(was [0-9.]+\) - downloads only\. staged before the hold, swapped in it\n$/);
    expect(() => remote('staged', '../x')).toThrow(/isn't a build number/);
  });

  test("seed: a rehearsal's scratch site starts as live's release by hard links, live's site only read; never live itself", () => {
    // No folder yet: the seed makes it (the 5 Dec rehearsal's first run stopped at "No folder").
    const scratchSite = join(scratch, 'rehearse', 'd2survivors.example');
    const run = (...args: string[]) =>
      execFileSync('bash', [join(root, 'deploy/release-remote.sh'), scratchSite, ...args], { encoding: 'utf8', env: { ...process.env, D2_RELEASES_TEST: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const live = readlinkSync(join(site, 'dist'));
    expect(run('seed', site)).toMatch(new RegExp(`Rehearsal site seeded from \\S*/site's ${live.replace('.', '\\.')}`));
    expect(readlinkSync(join(scratchSite, 'dist'))).toBe(live);
    expect(statSync(join(scratchSite, live, 'download/latest.yml')).ino).toBe(statSync(join(site, live, 'download/latest.yml')).ino);
    expect(run('seed', site)).toContain(`Rehearsal site: dist -> ${live}`);
    expect(() => remote('seed', site)).toThrow(/is the live site itself/);
    // With a build: live's newest release before it, so the build's own swap is the rehearsal's (--rehearsal-from).
    const before = join(scratch, 'rehearse-before', 'd2survivors.example');
    mkdirSync(before, { recursive: true });
    const seedBefore = (...args: string[]) =>
      execFileSync('bash', [join(root, 'deploy/release-remote.sh'), before, 'seed', site, ...args], { encoding: 'utf8', env: { ...process.env, D2_RELEASES_TEST: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    expect(() => seedBefore('20261101.1')).toThrow();
    expect(seedBefore('20261205.1')).toMatch(/seeded from \S*\/site's releases\/20261121\.1/);
    expect(readlinkSync(join(before, 'dist'))).toBe('releases/20261121.1');
  });
});

describe('deploy/downloads.sh, read', () => {
  const script = readFileSync(join(root, 'deploy/downloads.sh'), 'utf8');
  const at = (text: string) => {
    const index = script.indexOf(text);
    expect(index, text).toBeGreaterThanOrEqual(0);
    return index;
  };

  test("refuses a live run without a person's terminal before it reads .env.deploy or takes the lock", () => {
    expect(script).toMatch(/if \[ -z "\$dry" \] && \[ ! -t 0 \] && \[ \$\{#D2S_OWNER_WORD\} -lt 20 \]; then\n\s+echo "A downloads-only release runs only from a person's terminal[^\n]*" >&2\n\s+exit 1/);
    expect(at('[ ! -t 0 ]')).toBeLessThan(at('deploy.lock'));
    expect(at('[ ! -t 0 ]')).toBeLessThan(at('source .env.deploy'));
  });

  test('its steps in order: the checks, the smoke gate, the simulation put, the upload and swap, the tag, the purge, the checks after', () => {
    // The whole release's path (not --swap's, read in its own test below).
    const whole = script.indexOf('\nelse\nstep "2. The installers in release/"');
    expect(whole).toBeGreaterThan(0);
    const after = (text: string) => {
      const index = script.indexOf(text, whole);
      expect(index, text).toBeGreaterThan(whole);
      return index;
    };
    const steps = [
      at('node tools/build-id.ts)'),
      after('node deploy/feeds.ts check "$rel_dir" "$build"'),
      after('xcrun stapler validate'),
      after("readlink '$site/dist'"),
      after('"$LIVE_API/health"'),
      after('node tools/smoke.ts --dist dist'),
      after('node tools/replay/bundle.ts put live --id "$build" ${dry:+--dry-run}'),
      after('remote stage "$build"'),
      after('"$D2_DEPLOY_HOST:$site/releases/$build.partial/download/"'),
      after('remote downloads "$build"\nif [ "$mode" = stage ]'),
      after('remote activate "$build" "$note"\ngit push -q origin "refs/tags/build/$build"'),
      after('purge_cache'),
      after('served_check || problems=1'),
    ];
    // What players get is checked by feeds.ts verify, as the apps ask (a rehearsal's on the server instead).
    expect(script).toContain('else node deploy/feeds.ts verify "$site_url" "$build" release; fi');
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    // A dry run stops before anything is staged on the server.
    expect(at('  echo "Dry run of build $build: nothing put')).toBeLessThan(at('remote stage "$build"'));
  });

  test("none of the website's steps: no page build uploaded, no site.json, wiki, old leaderboard or mirror", () => {
    const code = script.replace(/^\s*#.*$/gm, '');
    expect(code).not.toMatch(/site\.json|wiki\/stale|leaderboard\/src|mirror|changelog\.ts release [^-]|@play/);
    // The upload is download/ alone.
    expect(script.match(/^rsync .*$/gm)!.every((line) => /\/download\/"$/.test(line))).toBe(true);
    // The Cloudflare token reaches curl on stdin, never in a command line or the output.
    expect(script).toMatch(/printf 'header = "Authorization: Bearer %s"\\n' "\$D2_CF_TOKEN" \| curl -s -K -/);
    expect(script.match(/\$D2_CF_TOKEN|\$\{D2_CF_TOKEN/g)).toHaveLength(2);
  });

  test("Discord's #changelog: posted after what players get is checked, never failing the release; the dry run says what", () => {
    const at = (text: string) => script.indexOf(text);
    const post = 'D2_DISCORD_WEBHOOK="${D2_DISCORD_WEBHOOK:-}" node deploy/announce.ts "$build" ${notes:+--notes "$notes"} || echo "announce: not posted" >&2';
    expect(at(post)).toBeGreaterThan(at('step "9. What players get"'));
    expect(at('node deploy/announce.ts "$build" ${notes:+--notes "$notes"} --dry-run')).toBeLessThan(at('  echo "Dry run of build $build: nothing put'));
  });

  test('PLAY ONLINE: live answering, the opening asked by name, from the build live now', () => {
    expect(script).toMatch(/grep -q '"environment":"live"'/);
    expect(script).toMatch(/git show "build\/\$was:src\/game\/online\/opening\.ts"/);
    expect(script).toMatch(/read -r -p 'Open PLAY ONLINE to every player\?[^\n]*Type "open": ' answer/);
  });
});

describe('deploy/downloads.sh, the short hold (HOR-9080), read', () => {
  const script = readFileSync(join(root, 'deploy/downloads.sh'), 'utf8');
  const at = (text: string, from = 0) => {
    const index = script.indexOf(text, from);
    expect(index, text).toBeGreaterThanOrEqual(0);
    return index;
  };

  test('--reuse-smoke skips the smoke only for a stamp of this exact commit and build within 6 hours, said in the output and deploys.log', () => {
    expect(script).toMatch(/\[ "\$s_commit" = "\$\(git rev-parse HEAD\)" \] && \[ "\$s_build" = "\$build" \]/);
    expect(script).toMatch(/-le 21600 \]/);
    expect(script).toContain('not played again (--reuse-smoke)');
    expect(script).toContain('note="$note. smoke gate $reused, not played again"');
    // The stamp is written only after the smoke passed, on a clean tree, and read before the smoke would play.
    expect(at('printf \'%s %s %s\\n\' "$(git rev-parse HEAD)" "$(date +%s)" "$build" > "$smoke_stamp"')).toBeGreaterThan(at('if ! node tools/smoke.ts --dist dist; then'));
    expect(at('read -r s_commit s_at s_build < "$smoke_stamp"')).toBeLessThan(at('node tools/smoke.ts --dist dist'));
  });

  test('--stage: the smoke, the simulation put and the upload into the .partial, then stops before the swap and the tag', () => {
    const stop = at('if [ "$mode" = stage ]; then\n  # Before the hold');
    expect(at('node tools/replay/bundle.ts put live --id "$build"')).toBeLessThan(stop);
    expect(at('"$D2_DEPLOY_HOST:$site/releases/$build.partial/download/"')).toBeLessThan(stop);
    expect(at('remote downloads "$build"\nif [ "$mode" = stage ]')).toBeLessThan(stop);
    const end = at('  exit 0\nfi\nremote activate "$build" "$note"', stop);
    expect(end).toBeGreaterThan(stop);
    expect(script.slice(stop, end)).not.toMatch(/remote activate|git push|purge_cache/);
  });

  test('--swap: the staged check, the one rename, the tag, the purge and the feeds checked; no build, smoke, upload or Discord', () => {
    const swap = at('if [ "$mode" = swap ]; then\n  # Inside the hold');
    const other = at('\nelse\nstep "2. The installers in release/"', swap);
    const block = script.slice(swap, other);
    expect(block.indexOf('remote staged "$build"')).toBeLessThan(block.indexOf('remote activate "$build" "$note" ||'));
    expect(block).toMatch(/Nothing swapped: the server's activate failed/);
    expect(block).not.toMatch(/npm run build|smoke\.ts|rsync|bundle\.ts/);
    // After it: the purge and the check, then exit 3 for a problem after a swap, and never the post.
    const tail = at('if [ "$mode" = swap ]; then\n  # #changelog is posted after online opens');
    expect(tail).toBeGreaterThan(at('served_check || problems=1'));
    expect(tail).toBeLessThan(at('step "10. Discord\'s #changelog"'));
    expect(script.slice(tail, at('step "10. Discord\'s #changelog"'))).toMatch(/exit 3\n/);
  });

  test("a rehearsal site never touches live's: refused as live's own, the simulation staging's, no tag, no purge", () => {
    expect(script).toContain('[ "$rehearsal" != "$live_site" ] || { echo "--rehearsal-site is live\'s own site');
    expect(script).toContain('node tools/replay/bundle.ts put staging');
    expect(script).toContain('[ -n "$rehearsal" ] || git push -q origin "refs/tags/build/$build"');
    expect(script).toMatch(/if \[ -n "\$rehearsal" \]; then\n  echo "None: a rehearsal/);
  });
});

describe('deploy/downloads.sh, its arguments', () => {
  /** The script with `args` and no terminal: its exit code and what it said. Arguments are read before anything else. */
  const run = (...args: string[]) => runWith({}, ...args);
  const runWith = (extra: Record<string, string>, ...args: string[]) => {
    const env: Record<string, string | undefined> = { ...process.env, ...extra };
    if (!('D2S_OWNER_WORD' in extra)) delete env.D2S_OWNER_WORD;
    try {
      execFileSync('bash', [join(root, 'deploy/downloads.sh'), ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
      return { code: 0, said: '' };
    } catch (error) {
      const e = error as { status: number; stderr: string };
      return { code: e.status, said: e.stderr };
    }
  };

  test('an unknown option, or --skip-smoke without a reason, stops at once and says the options', () => {
    expect(run('--preview')).toEqual({ code: 1, said: 'Unknown option --preview (--dry-run, --notes <file.md>, --skip-smoke "why", --reuse-smoke, --stage, --swap, --rehearsal-site <folder>)\n' });
    expect(run('--skip-smoke').said).toMatch(/^Say why: --skip-smoke "the reason"/);
    expect(run('--skip-smoke', '--dry-run').said).toMatch(/^Say why/);
  });

  test('the split refuses what makes no sense: --stage with --swap, a smoke flag with --swap, a rehearsal site that is not one', () => {
    expect(run('--stage', '--swap').said).toMatch(/^--stage and --swap are two runs/);
    expect(run('--swap', '--reuse-smoke').said).toMatch(/^--swap plays no smoke/);
    expect(run('--rehearsal-site', '/home/deploy/rehearse/d2survivors.example').said).toMatch(/^--rehearsal-site rehearses --stage or --swap/);
    expect(run('--stage', '--rehearsal-site', '/tmp/other').said).toMatch(/^--rehearsal-site takes a scratch site folder/);
    expect(run('--stage', '--rehearsal-from', '/nowhere').said).toMatch(/^--rehearsal-from takes a release's checkout/);
    const checkout = join(scratch, 'release-checkout');
    mkdirSync(join(checkout, 'release'), { recursive: true });
    expect(run('--stage', '--rehearsal-from', checkout).said).toMatch(/^--rehearsal-from is a rehearsal's: with --rehearsal-site/);
    // --stage and --swap change what's on the server: a person's terminal, as the release.
    expect(run('--stage').said).toMatch(/runs only from a person's terminal/);
    expect(run('--swap').said).toMatch(/runs only from a person's terminal/);
  });

  test("the owner's written word (D2S_OWNER_WORD, 16 Dec) stands in for the terminal; a word too short is none", () => {
    expect(runWith({ D2S_OWNER_WORD: 'the owner, 16 Dec 23:10: yes, release tonight' }, '--stage', '--rehearsal-site', '/home/deploy/rehearse/d2survivors.example').said).not.toMatch(/person's terminal/);
    expect(runWith({ D2S_OWNER_WORD: 'yes' }, '--stage').said).toMatch(/runs only from a person's terminal/);
  });

  test("a live run without a terminal is refused, as an agent's would be", () => {
    expect(run()).toEqual({ code: 1, said: expect.stringMatching(/^A downloads-only release runs only from a person's terminal/) });
    expect(run('--skip-smoke', 'the VPS was down')).toEqual({ code: 1, said: expect.stringMatching(/runs only from a person's terminal/) });
  });
});
