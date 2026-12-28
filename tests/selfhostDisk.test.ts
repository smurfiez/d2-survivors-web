// The box's disk can't grow (HOR-9281, the owner's 10 Dec): what the server's own scripts keep on it is bounded.
// - deploy/selfhost/backup.sh keeps one nightly archive on the box (KEEP=1; R2 keeps the other nights), and last night's
//   stays until tonight's is whole and sent.
// - deploy/selfhost/prune-images.sh, run as each image is built, removes the repository's old images: :current,
//   :rollback, the newest few and any a container uses are kept.
// Both run whole here with their tools stood in for (docker, zstd, rclone on PATH), on scratch folders.
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const scratch: string[] = [];
afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tmp = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), `d2s-${name}-`));
  scratch.push(dir);
  return dir;
};
const tool = (dir: string, name: string, body: string) => {
  writeFileSync(join(dir, name), body);
  chmodSync(join(dir, name), 0o755);
};
const hasPython = spawnSync('python3', ['-c', 'import sqlite3'], { stdio: 'ignore' }).status === 0;

describe('backup.sh keeps one night on the box', () => {
  function night(o: { rcloneFails?: boolean; keep?: string } = {}) {
    const base = tmp('backup');
    const bin = join(base, 'bin');
    const state = join(base, 'state');
    const out = join(base, 'out');
    for (const dir of [bin, join(state, 'shard-1'), out]) mkdirSync(dir, { recursive: true });
    const log = join(base, 'calls.log');
    // zstd writes its stdin to -o's file; rclone logs its call and fails where asked.
    tool(bin, 'zstd', `#!/bin/sh\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && { shift; cat > "$1"; exit 0; }; shift; done\nexit 1\n`);
    tool(bin, 'rclone', `#!/bin/sh\necho "rclone $*" >> '${log}'\n${o.rcloneFails ? 'exit 1' : 'exit 0'}\n`);
    for (const f of ['d1.sqlite', 'shard-1/a.sqlite']) {
      execFileSync('python3', ['-c', 'import sqlite3, sys; c = sqlite3.connect(sys.argv[1]); c.execute("CREATE TABLE t (x)"); c.execute("INSERT INTO t VALUES (1)"); c.commit()', join(state, f)]);
    }
    const old = ['20261207T044000Z', '20261208T044000Z', '20261209T044000Z'];
    old.forEach((stamp, i) => {
      const path = join(out, `d2s-online-${stamp}.tar.zst`);
      writeFileSync(path, 'an older night');
      const t = Date.now() / 1000 - (3 - i) * 86400;
      utimesSync(path, t, t);
    });
    const env: Record<string, string | undefined> = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MARGIN_GB: '0', FLOOR_GB: '0', RCLONE_DEST: 'r2:backups', KEEP: o.keep };
    const run = spawnSync('sh', [join(ROOT, 'deploy/selfhost/backup.sh'), state, out], { env, encoding: 'utf8' });
    const archives = readdirSync(out).filter((f) => f.endsWith('.tar.zst')).sort();
    return { run, archives, tonight: archives.filter((f) => !old.some((s) => f.includes(s))), calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
  }

  it.skipIf(!hasPython)("by default: tonight's archive alone once it's sent, every older night gone", () => {
    const n = night();
    expect(n.run.status, n.run.stderr).toBe(0);
    expect(n.tonight).toHaveLength(1);
    expect(n.archives).toEqual(n.tonight);
    expect(n.calls).toMatch(/rclone copyto .*d2s-online-\d{8}T\d{6}Z\.tar\.zst r2:backups\//);
    expect(n.run.stdout).toMatch(/"files":2/);
  });

  it.skipIf(!hasPython)("a night whose send fails keeps last night's beside tonight's", () => {
    const n = night({ rcloneFails: true });
    expect(n.run.status).not.toBe(0);
    expect(n.archives).toEqual(['d2s-online-20261209T044000Z.tar.zst', ...n.tonight]);
    expect(n.tonight).toHaveLength(1);
  });

  it.skipIf(!hasPython)('KEEP in the environment still sets the nights kept', () => {
    const n = night({ keep: '2' });
    expect(n.run.status, n.run.stderr).toBe(0);
    expect(n.archives).toEqual(['d2s-online-20261209T044000Z.tar.zst', ...n.tonight]);
  });
});

describe("prune-images.sh removes the repository's old images", () => {
  // docker stood in for by a script over a file of images ("repo:tag id", newest first) and one of containers ("cid id").
  function prune(images: string[], containers: string[] = [], keep?: string) {
    const base = tmp('prune');
    const bin = join(base, 'bin');
    mkdirSync(bin, { recursive: true });
    const imgs = join(base, 'images');
    const ctrs = join(base, 'containers');
    const log = join(base, 'calls.log');
    writeFileSync(imgs, images.join('\n') + '\n');
    writeFileSync(ctrs, containers.join('\n') + (containers.length ? '\n' : ''));
    tool(
      bin,
      'docker',
      `#!/usr/bin/env node
const fs = require('fs');
const a = process.argv.slice(2);
const rows = () => fs.readFileSync(${JSON.stringify(imgs)}, 'utf8').split('\\n').filter(Boolean).map((l) => l.split(' '));
const ctrs = fs.readFileSync(${JSON.stringify(ctrs)}, 'utf8').split('\\n').filter(Boolean).map((l) => l.split(' '));
if (a[0] === 'image' && a[1] === 'inspect') { const r = rows().find(([t]) => t === a[4]); if (!r) process.exit(1); console.log(r[1]); }
else if (a[0] === 'ps') { for (const [c] of ctrs) console.log(c); }
else if (a[0] === 'inspect') { for (const c of a.slice(3)) { const r = ctrs.find(([x]) => x === c); if (r) console.log(r[1]); } }
else if (a[0] === 'images') { for (const [t] of rows()) if (t.startsWith(a[1] + ':')) console.log(t.slice(a[1].length + 1)); }
else if (a[0] === 'rmi') { fs.appendFileSync(${JSON.stringify(log)}, 'rmi ' + a[1] + '\\n'); fs.writeFileSync(${JSON.stringify(imgs)}, rows().filter(([t]) => t !== a[1]).map((r) => r.join(' ')).join('\\n') + '\\n'); }
`,
    );
    const script = readFileSync(join(ROOT, 'deploy/selfhost/prune-images.sh'));
    const run = spawnSync('sh', ['-s', 'd2s-online', ...(keep ? [keep] : [])], { input: script, env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8' });
    const removed = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((l) => l.slice(4)) : [];
    return { run, removed };
  }

  const many = [
    'd2s-online:n6 sha:6',
    'd2s-online:current sha:6',
    'd2s-online:n5 sha:5',
    'd2s-online:rollback sha:5',
    'd2s-online:n4 sha:4',
    'd2s-online:n3 sha:3',
    'd2s-online:n2 sha:2',
    'd2s-online:n1 sha:1',
    'd2s-online-beta:b9 sha:9',
    'd2s-online-beta:b8 sha:8',
    'd2s-online-beta:b7 sha:7',
    'd2s-online-beta:b6 sha:6b',
    'd2s-replay:current sha:r',
  ];

  it('keeps :current, :rollback and the 3 newest; removes the older tags of that repository alone', () => {
    const p = prune(many);
    expect(p.run.status, p.run.stderr).toBe(0);
    expect(p.removed).toEqual(['d2s-online:n3', 'd2s-online:n2', 'd2s-online:n1']);
    expect(p.run.stdout).toMatch(/d2s-online: 3 old image tag\(s\) removed/);
  });

  it("never removes an image :current, :rollback or a container uses, however old its tag", () => {
    const p = prune(['d2s-online:n9 sha:9', 'd2s-online:n8 sha:8', 'd2s-online:old-current sha:2', 'd2s-online:current sha:2', 'd2s-online:old-rb sha:1', 'd2s-online:rollback sha:1', 'd2s-online:stopped sha:0', 'd2s-online:gone sha:z'], ['c1 sha:0'], '1');
    expect(p.run.status, p.run.stderr).toBe(0);
    expect(p.removed).toEqual(['d2s-online:n8', 'd2s-online:gone']);
  });

  it('removes nothing with few images, and a keep count is taken', () => {
    expect(prune(['d2s-online:n2 sha:2', 'd2s-online:current sha:2', 'd2s-online:n1 sha:1']).removed).toEqual([]);
    expect(prune(many, [], '5').removed).toEqual(['d2s-online:n1']);
  });

  it('runs after each build, live\'s and the beta\'s', () => {
    for (const script of ['tools/selfhost/box-image.sh', 'tools/selfhost/box-beta.sh']) {
      expect(readFileSync(join(ROOT, script), 'utf8'), script).toMatch(/sh -s [^\n]*< "\$ROOT\/deploy\/selfhost\/prune-images\.sh"/);
    }
  });
});
