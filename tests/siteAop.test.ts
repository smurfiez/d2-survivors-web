// deploy/site-aop.sh and deploy/site-aop-remote.sh (HOR-9409, Codex's second review): Authenticated Origin Pulls on the
// site, on its own switch, as a transaction. Played in a folder of its own: the box's half runs for real, its paths
// under the folder (D2S_AOP_ETC, D2S_AOP_RUN), with systemctl, systemd-run, Caddy, runuser and openssl stood in for by
// scripts that keep their state in files; ssh runs the remote half locally; curl answers as the site would, per path,
// from a scenario. No box, no network, no real service is touched.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

/** Each path's answer: status, body, a curl exit (a transport failure), a range ignored, Cloudflare's cache status, no cf-ray. */
type Answer = { status?: number; body?: string; exit?: number; ignoreRange?: boolean; noContentRange?: boolean; cache?: string; noRay?: boolean; short?: boolean };

const CURL = `#!/usr/bin/env node
const fs = require('fs'), cp = require('child_process'), path = require('path');
const sim = process.env.SIM, a = process.argv.slice(2);
let out, head, range = false, max = Infinity, url, noCache = false;
for (let i = 0; i < a.length; i++) {
  if (a[i] === '-o') out = a[++i]; else if (a[i] === '-D') head = a[++i]; else if (a[i] === '-w' || a[i] === '--max-time') i++;
  else if (a[i] === '-H') { if (a[++i] === 'Cache-Control: no-cache') noCache = true; }
  else if (a[i] === '-r') { if (a[++i] !== '0-0') process.exit(2); range = true; } else if (a[i] === '--max-filesize') max = Number(a[++i]);
  else if (!a[i].startsWith('-')) url = a[i];
}
fs.appendFileSync(path.join(sim, 'curl.log'), a.join(' ') + '\\n');
if (!out || !head || !noCache || !/\\?aop=\\d+$/.test(url)) { process.stderr.write('bad args'); process.exit(2); }
const p = new URL(url).pathname;
const on = fs.existsSync(path.join(process.env.D2S_AOP_ETC, 'd2survivors-aop.caddy'));
// The box's revert during the verification: every armed one fired, once.
if (on && fs.existsSync(path.join(sim, 'newer-during-verify'))) { fs.rmSync(path.join(sim, 'newer-during-verify')); cp.execFileSync(path.join(sim, 'fire-all')); cp.execFileSync('bash', [path.join(sim, 'newer.sh')]); }
if (on && fs.existsSync(path.join(sim, 'fire-during-verify'))) { fs.rmSync(path.join(sim, 'fire-during-verify')); cp.execFileSync(path.join(sim, 'fire-all')); }
const read = (f) => (fs.existsSync(path.join(sim, f)) ? JSON.parse(fs.readFileSync(path.join(sim, f), 'utf8')) : {});
const ans = { ...base(p), ...(read('web.json')[p] || {}), ...(on ? read('web-on.json')[p] || read('web-on.json')['*'] || {} : {}) };
function base(p) {
  if (['/', '/leaderboards/', '/patch-notes/'].includes(p)) return { status: 200, body: '<html><title>D2 Survivors</title></html>' };
  if (/^\\/download\\/latest(-mac|-linux)?\\.yml$/.test(p)) return { status: 200, body: 'version: 20261214.1\\nfiles: []\\n' };
  if (/^\\/download\\/D2-Survivors-/.test(p)) return { status: 200, body: 'x'.repeat(100000), installer: true };
  if (p === '/download/beta/latest.yml') return { status: 404, body: '404 Not Found' };
  if (p === '/api/report') return { status: 405, body: '' };
  if (p.startsWith('/run/')) return { status: 200, body: '<meta property="og:title" content="x" />' };
  return { status: 404, body: '' };
}
if (ans.exit) { process.stderr.write('curl: (' + ans.exit + ') failed'); process.stdout.write(String(ans.status || '000')); process.exit(ans.exit); }
let status = ans.status, body = ans.body ?? '', headers = ['content-type: text/plain'];
if (ans.installer && range && !ans.ignoreRange && status === 200) { status = 206; if (!ans.noContentRange) headers.push('content-range: bytes 0-0/' + body.length); body = ans.short ? '' : 'x'; }
else if (body.length > max) { process.stderr.write('curl: (63) Maximum file size exceeded'); process.exit(63); }
if (!ans.noRay) headers.push('cf-ray: 8f00000000000000-AMS');
if (ans.cache !== '') headers.push('cf-cache-status: ' + (ans.cache || 'MISS'));
fs.writeFileSync(head, 'HTTP/2 ' + status + '\\r\\n' + headers.join('\\r\\n') + '\\r\\n\\r\\n');
fs.writeFileSync(out, body);
process.stdout.write(String(status));
`;

const SYSTEMCTL = `#!/bin/bash
u=$SIM/units; mkdir -p "$u"
case "$1" in
  reload) [ -f "$SIM/reload-fail" ] || { [ -f "$SIM/reload-fail-on" ] && [ -f "$D2S_AOP_ETC/d2survivors-aop.caddy" ]; } && exit 1; echo reload >> "$SIM/caddy.log"; exit 0 ;;
  restart) [ -f "$SIM/restart-fail" ] && { touch "$SIM/caddy-down"; exit 1; }; rm -f "$SIM/caddy-down"; echo restart >> "$SIM/caddy.log"; exit 0 ;;
  is-active) shift; [ "$1" = --quiet ] && shift
    [ "$1" = caddy ] && { [ -f "$SIM/caddy-down" ] && exit 3; exit 0; }
    [ -f "$u/$1" ] && exit 0; exit 3 ;;
  stop) [ -f "$SIM/stop-fail" ] && exit 1; rm -f "$u/$2"; exit 0 ;;
  reset-failed) exit 0 ;;
  show) echo caddy ;;
  list-units) ls "$u" 2>/dev/null | grep '\\.timer$' | sed 's/$/ loaded active waiting/' ;;
  *) exit 0 ;;
esac
`;

const SYSTEMD_RUN = `#!/bin/bash
[ -f "$SIM/run-fail" ] && exit 1
unit=""
while [ $# -gt 0 ]; do case "$1" in --unit=*) unit=\${1#--unit=}; shift ;; --quiet|--on-active=*) shift ;; *) break ;; esac; done
mkdir -p "$SIM/units"; [ -f "$SIM/units/$unit.timer" ] && { echo "Unit $unit.timer already exists" >&2; exit 1; }
[ "$1" = /bin/bash ] && [ -f "$2" ] || exit 2
printf '%s' "$2" > "$SIM/units/$unit.cmd"
[ -f "$SIM/run-no-timer" ] || touch "$SIM/units/$unit.timer"
`;

const CADDY = `#!/bin/bash
case "$1" in
  version) echo "\${CADDY_VERSION:-v2.8.4} h1:sim" ;;
  validate) [ -f "$SIM/validate-fail" ] && exit 1; f=$3; grep -q 'aop-staging' "$f" && { [ -f "$D2S_AOP_ETC/aop-staging/d2survivors-aop.caddy" ] || exit 1; }; exit 0 ;;
esac
`;

const FIRE_ALL = `#!/bin/bash
for c in "$SIM"/units/*.cmd; do [ -e "$c" ] || continue; t="\${c%.cmd}.timer"; h=$(cat "$c"); [ -f "$t" ] && { rm -f "$t"; [ -f "$h" ] && bash "$h"; }; done; exit 0
`;

/** A sandbox: the scripts, a box's /etc/caddy and /run, the stand-ins. */
function sandbox(opts: { noCa?: boolean; noImport?: boolean; caddy?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'site-aop-'));
  dirs.push(dir);
  const at = (...p: string[]) => join(dir, ...p);
  for (const d of ['deploy', 'bin', 'etc', 'run', 'sim/units']) mkdirSync(at(d), { recursive: true });
  for (const f of ['deploy/site-aop.sh', 'deploy/site-aop-remote.sh', 'deploy/Caddyfile.d2survivors-aop']) copyFileSync(join(root, f), at(f));
  writeFileSync(at('.env.deploy'), 'D2_DEPLOY_HOST=deploy@192.0.2.10\nD2_DEPLOY_KEY=/dev/null\n');
  writeFileSync(at('etc/Caddyfile'), `d2survivors.example {\n${opts.noImport ? '' : '  import /etc/caddy/d2survivors-aop*.caddy\n'}  respond "ok"\n}\n`);
  if (!opts.noCa) writeFileSync(at('etc/cloudflare-aop.pem'), 'PEM');
  const stubs: Record<string, string> = {
    ssh: '#!/bin/bash\necho "${@: -1}" >> "$SIM/ssh.log"\nexec bash -c "${@: -1}"\n',
    curl: CURL,
    systemctl: SYSTEMCTL,
    'systemd-run': SYSTEMD_RUN,
    caddy: CADDY,
    runuser: '#!/bin/bash\nwhile [ "$1" != -- ]; do shift; done; shift; exec "$@"\n',
    openssl: '#!/bin/bash\ncase "$*" in *-subject*) echo "subject=CN = origin-pull.cloudflare.net";; esac\nexit 0\n',
    sleep: '#!/bin/sh\nexit 0\n',
    // mv, failing where the test asks (sim/mv-fail-<the destination's name>), else the real one.
    mv: '#!/bin/bash\nfor last; do :; done\n[ -f "$SIM/mv-fail-$(basename "$last")" ] && exit 1\nexec /bin/mv "$@"\n',
  };
  for (const [name, body] of Object.entries(stubs)) writeFileSync(at('bin', name), body);
  writeFileSync(at('sim/fire-all'), FIRE_ALL);
  for (const f of [...Object.keys(stubs).map((n) => at('bin', n)), at('sim/fire-all')]) chmodSync(f, 0o755);
  const env = { ...process.env, PATH: `${at('bin')}:${process.env.PATH}`, SIM: at('sim'), D2S_AOP_ETC: at('etc'), D2S_AOP_RUN: at('run'), D2S_AOP_WAIT: '3', ...(opts.caddy && { CADDY_VERSION: opts.caddy }) };
  const flag = (name: string) => writeFileSync(at('sim', name), '');
  const web = (paths: Record<string, Answer>, file = 'web.json') => writeFileSync(at('sim', file), JSON.stringify(paths));
  const run = (...args: string[]) => {
    const r = spawnSync('bash', [at('deploy/site-aop.sh'), ...args], { env, encoding: 'utf8' });
    return { status: r.status, text: r.stdout + r.stderr };
  };
  const remote = (...args: string[]) => {
    const r = spawnSync('bash', [at('deploy/site-aop-remote.sh'), ...args], { env, encoding: 'utf8' });
    return { status: r.status, text: r.stdout + r.stderr };
  };
  const fire = () => execFileSync(at('sim/fire-all'), { env });
  const timers = () => readdirSync(at('sim/units')).filter((f) => f.endsWith('.timer'));
  const box = () => ({
    on: existsSync(at('etc/d2survivors-aop.caddy')),
    state: existsSync(at('etc/d2survivors-aop.state')) ? readFileSync(at('etc/d2survivors-aop.state'), 'utf8').trim() : 'off',
    staged: existsSync(at('etc/aop-staging/d2survivors-aop.caddy')),
    lock: existsSync(at('run/op')),
    timers: timers(),
  });
  /** A revert's helper as armed (the test runs it later, as a revert that fired late or was already running). */
  const helper = (token: string) => readFileSync(at('run', `revert-${token}.sh`), 'utf8');
  const runHelper = (text: string) => {
    writeFileSync(at('sim/late.sh'), text);
    return spawnSync('bash', [at('sim/late.sh')], { env, encoding: 'utf8' }).status;
  };
  const log = (name: string) => (existsSync(at('sim', name)) ? readFileSync(at('sim', name), 'utf8') : '');
  return { run, remote, fire, box, flag, web, log, at, helper, runHelper };
}

const SNIPPET = Buffer.from(readFileSync(join(root, 'deploy/Caddyfile.d2survivors-aop'))).toString('base64');
const OFF = { on: false, staged: false, lock: false, timers: [] };

describe('deploy/site-aop.sh (HOR-9409): the probes', { timeout: 30_000 }, () => {
  it('parse', () => {
    for (const f of ['deploy/site-aop.sh', 'deploy/site-aop-remote.sh']) execFileSync('bash', ['-n', join(root, f)]);
  });

  it('a healthy site passes check: pages and feeds by plain GET, installers by one byte with Content-Range, never /build.json', () => {
    const s = sandbox();
    const r = s.run('check');
    expect(r.status, r.text).toBe(0);
    const calls = s.log('curl.log').trim().split('\n');
    expect(calls).toHaveLength(13);
    for (const c of calls) {
      const ranged = / -r 0-0 /.test(c);
      expect(ranged, c).toBe(/D2-Survivors-/.test(c));
      if (ranged) expect(c).toContain('--max-filesize 65536');
    }
    expect(calls.some((c) => c.includes('build.json'))).toBe(false);
  });

  const failing: [string, Record<string, Answer>, RegExp][] = [
    ['a range ignored (the whole installer refused by size, never downloaded)', { '/download/D2-Survivors-mac-x64.dmg': { ignoreRange: true } }, /mac-x64\.dmg: transport failed \(curl 63/],
    ['a 206 with no Content-Range', { '/download/D2-Survivors-Setup-win-x64.exe': { noContentRange: true } }, /without Content-Range/],
    ['a 206 cut short', { '/download/D2-Survivors-linux-x64.AppImage': { short: true } }, /206 with 0 bytes/],
    ['a timeout, whatever status came', { '/leaderboards/': { status: 200, exit: 28 } }, /leaderboards\/: transport failed \(curl 28/],
    ['a body cut off', { '/download/latest.yml': { status: 200, exit: 18 } }, /transport failed \(curl 18/],
    ['a feed missing', { '/download/latest-mac.yml': { status: 404, body: '' } }, /latest-mac\.yml: wanted 200 with a version/],
    ['a page without its content', { '/': { status: 200, body: 'Welcome to nginx' } }, /\/: wanted 200 with "D2 Survivors"/],
    ["REPORT's GET answered 200", { '/api/report': { status: 200 } }, /wanted REPORT's 405/],
    ['REPORT down', { '/api/report': { status: 502 } }, /got 502/],
    ['a preview erroring', { '/run/aopCheck000000': { status: 503 } }, /og:title, got 503/],
    ["the beta's feed erroring", { '/download/beta/latest.yml': { status: 500 } }, /200 \(published\) or 404 \(none\), got 500/],
    ["Cloudflare's 525", { '/patch-notes/': { status: 525 } }, /got 525/],
    ["an answer from Cloudflare's cache (HIT)", { '/': { cache: 'HIT' } }, /from Cloudflare's cache \(HIT\)/],
    ["a stale copy served while the origin fails (STALE)", { '/download/latest.yml': { cache: 'STALE' } }, /from Cloudflare's cache \(STALE\)/],
    ["a stale copy served while it's refetched (UPDATING)", { '/patch-notes/': { cache: 'updating' } }, /from Cloudflare's cache \(UPDATING\)/],
    ['an answer that never came through Cloudflare (no cf-ray)', { '/api/report': { noRay: true } }, /no cf-ray/],
  ];
  for (const [what, paths, said] of failing) {
    it(`check fails on ${what}`, () => {
      const s = sandbox();
      s.web(paths);
      const r = s.run('check');
      expect(r.status).toBe(1);
      expect(r.text).toMatch(said);
    });
  }

  it('answers the origin gave pass, whatever Cloudflare says of its cache: EXPIRED, REVALIDATED, DYNAMIC, BYPASS, none', () => {
    const s = sandbox();
    s.web({ '/': { cache: 'EXPIRED' }, '/leaderboards/': { cache: 'REVALIDATED' }, '/api/report': { cache: 'DYNAMIC' }, '/download/latest.yml': { cache: 'BYPASS' }, '/run/aopCheck000000': { cache: '' } });
    const r = s.run('check');
    expect(r.status, r.text).toBe(0);
  });

  it("a published beta feed passes, as an unpublished one's 404 does", () => {
    const s = sandbox();
    s.web({ '/download/beta/latest.yml': { status: 200, body: 'version: 20261214.1\n' } });
    expect(s.run('check').status).toBe(0);
  });
});

describe('deploy/site-aop.sh on (HOR-9409): the transaction', { timeout: 30_000 }, () => {
  it('all well: on, its token in the state, the revert disarmed, the lock released', () => {
    const s = sandbox();
    const r = s.run('on');
    expect(r.status, r.text).toBe(0);
    expect(s.box()).toMatchObject({ on: true, staged: false, lock: false, timers: [] });
    expect(s.box().state).toMatch(/^on \d+-\d+$/);
  });

  it('prerequisites failing (no CA, no import line, Caddy 2.6): nothing written on the box', () => {
    for (const s of [sandbox({ noCa: true }), sandbox({ noImport: true }), sandbox({ caddy: 'v2.6.2' })]) {
      const r = s.run('on');
      expect(r.status).toBe(1);
      expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
      expect(s.log('ssh.log')).not.toMatch(/ arm /);
    }
  });

  it('the site failing before: nothing written', () => {
    const s = sandbox();
    s.web({ '/': { status: 502 } });
    expect(s.run('on').status).toBe(1);
    expect(s.log('ssh.log')).not.toMatch(/ arm /);
  });

  it("validation failing: nothing active, nothing armed, nothing staged", () => {
    const s = sandbox();
    s.flag('validate-fail');
    const r = s.run('on');
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Validation failed/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it("the revert failing to arm (systemd-run fails, or arms no timer): nothing active, the snippet never in the glob", () => {
    for (const f of ['run-fail', 'run-no-timer']) {
      const s = sandbox();
      s.flag(f);
      const r = s.run('on');
      expect(r.status, f).toBe(1);
      expect(r.text).toMatch(/couldn't be armed/);
      expect(s.box(), f).toMatchObject({ ...OFF, state: 'off' });
      expect(s.log('caddy.log'), f).toBe('');
    }
  });

  it("Caddy's reload failing with it: taken off, Caddy reloaded again, the revert disarmed", () => {
    const s = sandbox();
    s.flag('reload-fail-on');
    const r = s.run('on');
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/reload failed with it; it's off again/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it('the rollback failing too: said loudly (exit 4 on the box), the file off disk', () => {
    const s = sandbox();
    s.flag('reload-fail-on');
    s.flag('restart-fail');
    s.flag('reload-fail');
    const r = s.remote('arm', 'tok-1', '900', SNIPPET);
    expect(r.status).toBe(4);
    expect(r.text).toMatch(/ROLLBACK FAILED/);
    expect(s.box()).toMatchObject({ on: false, state: 'off', lock: false });
  });

  it('Cloudflare refusing with it on (525): taken off at once, every probe read again', () => {
    const s = sandbox();
    s.web({ '*': { status: 525 } }, 'web-on.json');
    const r = s.run('on');
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Taken off; every probe answers again/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it("the box's revert firing during the verification: never reported on; the end state off", () => {
    const s = sandbox();
    s.flag('fire-during-verify');
    const r = s.run('on');
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Not armed for|not confirmed/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it("disarming failing: confirmed all the same, and the revert left armed finds it confirmed and does nothing", () => {
    const s = sandbox();
    s.flag('stop-fail');
    const r = s.run('on');
    expect(r.status, r.text).toBe(0);
    expect(r.text).toMatch(/still armed; it will find .* confirmed and do nothing/);
    const state = s.box().state;
    expect(state).toMatch(/^on /);
    s.fire();
    expect(s.box()).toMatchObject({ on: true, state, lock: false });
  });

  it('this terminal gone after arming: the box takes it off alone at its deadline', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-1', lock: false, timers: ['d2s-site-aop-revert-tok-1.timer'] });
    s.fire();
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it('stopped before arming: nothing on the box', () => {
    const s = sandbox();
    expect(s.remote('check').status).toBe(0);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it('on twice: the second says so and changes nothing, no second revert', () => {
    const s = sandbox();
    expect(s.run('on').status).toBe(0);
    const state = s.box().state;
    const r = s.run('on');
    expect(r.status).toBe(0);
    expect(r.text).toMatch(/Already on/);
    expect(s.box()).toMatchObject({ on: true, state, lock: false, timers: [] });
  });

  it('two at once: the second refused while the first is armed', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    const second = s.remote('arm', 'tok-2', '900', SNIPPET);
    expect(second.status).toBe(3);
    expect(second.text).toMatch(/being verified \(armed tok-1\)/);
    expect(s.box().state).toBe('armed tok-1');
    expect(s.box().timers).toEqual(['d2s-site-aop-revert-tok-1.timer']);
  });

  it('off with a revert armed: taken off, the revert stopped, the lock released; off again, already off', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    const r = s.run('off');
    expect(r.status, r.text).toBe(0);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
    expect(s.run('off').text).toMatch(/already off/);
  });

  it("a stale revert from an earlier activation never takes a newer one off", () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    // tok-1's revert kept, as if it fired late, while off and a new activation happen: armed, then confirmed.
    const late = s.helper('tok-1');
    expect(s.remote('off').status).toBe(0);
    expect(s.remote('arm', 'tok-2', '900', SNIPPET).status).toBe(0);
    expect(s.runHelper(late)).toBe(0);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-2' });
    expect(s.remote('confirm', 'tok-2').status).toBe(0);
    expect(s.runHelper(late)).toBe(0);
    expect(s.box()).toMatchObject({ on: true, state: 'on tok-2' });
  });

  it("confirm refuses another token's activation", () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    expect(s.remote('confirm', 'tok-9').status).toBe(5);
    expect(s.box().timers).toEqual(['d2s-site-aop-revert-tok-1.timer']);
  });

  it('verifies inside the revert with a margin, and the site block only imports what the script writes', () => {
    const script = readFileSync(join(root, 'deploy/site-aop.sh'), 'utf8');
    const revert = Number(/^REVERT_S=(\d+)/m.exec(script)![1]);
    const verify = Number(/^VERIFY_S=(\d+)/m.exec(script)![1]);
    expect(verify).toBeLessThanOrEqual(revert / 2);
    const block = readFileSync(join(root, 'deploy/Caddyfile.d2survivors'), 'utf8');
    const site = block.slice(block.indexOf('\nd2survivors.example {'));
    expect(site).toContain('import /etc/caddy/d2survivors-aop*.caddy');
    expect(site).not.toMatch(/client_auth/);
    expect(readFileSync(join(root, 'deploy/update-site.sh'), 'utf8')).not.toContain('d2survivors-aop');
    expect(readFileSync(join(root, 'deploy/Caddyfile.d2survivors-aop'), 'utf8')).toMatch(/tls \{\s*client_auth \{\s*mode require_and_verify\s*trust_pool file \/etc\/caddy\/cloudflare-aop\.pem\s*\}\s*\}/);
  });
});

describe("deploy/site-aop.sh (HOR-9409, Codex's third review): rollback by token, the operation lock, the state", { timeout: 30_000 }, () => {
  /** A live pid (this test's) and a dead one, for the operation lock's holder. */
  const LIVE = String(process.pid);
  const dead = () => String(spawnSync('true').pid);
  const hold = (s: ReturnType<typeof sandbox>, pid: string) => {
    mkdirSync(s.at('run/op'), { recursive: true });
    writeFileSync(s.at('run/op/pid'), pid);
  };
  const release = (s: ReturnType<typeof sandbox>) => rmSync(s.at('run/op'), { recursive: true, force: true });

  it("a failed activation takes off only its own token, never the newer one that took its place", () => {
    const s = sandbox();
    // During this run's verification its revert fires, and another activation (tok-new) arms; this run's probes fail.
    writeFileSync(s.at('sim/newer.sh'), `bash '${s.at('deploy/site-aop-remote.sh')}' arm tok-new 900 '${SNIPPET}'\n`);
    s.flag('newer-during-verify');
    s.web({ '*': { status: 525 } }, 'web-on.json');
    const r = s.run('on');
    expect(r.status).toBe(1);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-new', lock: false });
    expect(s.box().timers).toEqual(['d2s-site-aop-revert-tok-new.timer']);
    expect(s.log('ssh.log')).toMatch(/bash -s -- rollback \d+-\d+/);
    expect(s.log('ssh.log')).not.toMatch(/bash -s -- off/);
  });

  it('rollback of an older token leaves a newer activation, armed or confirmed, as it is', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    expect(s.remote('off').status).toBe(0);
    expect(s.remote('arm', 'tok-2', '900', SNIPPET).status).toBe(0);
    expect(s.remote('rollback', 'tok-1').text).toMatch(/nothing of tok-1's to take off \(state: armed tok-2\)/);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-2', timers: ['d2s-site-aop-revert-tok-2.timer'] });
    expect(s.remote('confirm', 'tok-2').status).toBe(0);
    expect(s.remote('rollback', 'tok-2').status).toBe(0);
    expect(s.box()).toMatchObject({ on: true, state: 'on tok-2' });
  });

  it("a confirmed activation is never undone by its own revert, run after the confirm or waiting on the lock during it", () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    const revert = s.helper('tok-1');
    // The revert started and holds the lock: confirm can't read the state under it.
    hold(s, LIVE);
    expect(s.remote('confirm', 'tok-1').status).toBe(7);
    expect(s.box().state).toBe('armed tok-1');
    release(s);
    // Confirmed first, the revert that was waiting finds `on tok-1` and does nothing.
    expect(s.remote('confirm', 'tok-1').status).toBe(0);
    expect(s.runHelper(revert)).toBe(0);
    expect(s.box()).toMatchObject({ on: true, state: 'on tok-1', lock: false });
  });

  it('the revert first: confirm then finds it taken off and says so', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    s.fire();
    const r = s.remote('confirm', 'tok-1');
    expect(r.status).toBe(5);
    expect(r.text).toMatch(/Not armed for tok-1 \(state: off\)/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
  });

  it('every step waits on the operation lock: a live holder refuses arm, confirm, rollback and off, changing nothing; a revert waiting gives up', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    const revert = s.helper('tok-1');
    hold(s, LIVE);
    for (const step of [['arm', 'tok-2', '900', SNIPPET], ['confirm', 'tok-1'], ['rollback', 'tok-1'], ['off']]) {
      const r = s.remote(...step);
      expect(r.status, step[0]).toBe(7);
      expect(r.text).toMatch(/Another step is running/);
    }
    expect(s.runHelper(revert)).toBe(1);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-1', timers: ['d2s-site-aop-revert-tok-1.timer'] });
    expect(s.box().lock).toBe(true);
  });

  it("a dead holder's lock is taken over, and each step leaves it free", () => {
    const s = sandbox();
    hold(s, dead());
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    expect(s.box()).toMatchObject({ state: 'armed tok-1', lock: false });
    expect(s.remote('confirm', 'tok-1').status).toBe(0);
    expect(s.box().lock).toBe(false);
  });

  it('the state not written: nothing active, no revert armed, nothing staged', () => {
    const s = sandbox();
    s.flag('mv-fail-d2survivors-aop.state');
    const r = s.remote('arm', 'tok-1', '900', SNIPPET);
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Couldn't write .*state; nothing changed/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
    expect(s.log('caddy.log')).toBe('');
  });

  it('the snippet not renamed into place: the state back to off, the revert stopped, Caddy untouched', () => {
    const s = sandbox();
    s.flag('mv-fail-d2survivors-aop.caddy');
    const r = s.remote('arm', 'tok-1', '900', SNIPPET);
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Couldn't put the snippet in place; nothing changed/);
    expect(s.box()).toMatchObject({ ...OFF, state: 'off' });
    expect(s.log('caddy.log')).toBe('');
  });

  it('the staging folder not made: nothing changed', () => {
    const s = sandbox();
    writeFileSync(s.at('etc/aop-staging'), 'a file where the folder goes');
    const r = s.remote('arm', 'tok-1', '900', SNIPPET);
    expect(r.status).toBe(1);
    expect(r.text).toMatch(/Couldn't make .*aop-staging; nothing changed/);
    expect(s.box()).toMatchObject({ on: false, state: 'off', timers: [] });
  });

  it("confirm's state not written: refused, still armed, its revert still there to take it off", () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    s.flag('mv-fail-d2survivors-aop.state');
    expect(s.remote('confirm', 'tok-1').status).toBe(5);
    expect(s.box()).toMatchObject({ on: true, state: 'armed tok-1', timers: ['d2s-site-aop-revert-tok-1.timer'] });
  });

  it('the state is only ever a whole line (written beside, then renamed), and nothing is left beside it', () => {
    const s = sandbox();
    expect(s.run('on').status).toBe(0);
    expect(readFileSync(s.at('etc/d2survivors-aop.state'), 'utf8')).toMatch(/^on \d+-\d+\n$/);
    expect(existsSync(s.at('etc/d2survivors-aop.state.new'))).toBe(false);
    expect(readdirSync(s.at('run')).filter((f) => f.startsWith('revert-'))).toEqual([]);
  });

  it('check warns of an activation armed with no revert left (a reboot mid-verification)', () => {
    const s = sandbox();
    expect(s.remote('arm', 'tok-1', '900', SNIPPET).status).toBe(0);
    rmSync(s.at('sim/units/d2s-site-aop-revert-tok-1.timer'));
    expect(s.remote('check').text).toMatch(/armed tok-1 with no revert armed/);
  });
});
