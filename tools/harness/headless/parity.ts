/**
 * The parity check (HOR-515): the same seeded, pinned matrix cells in headless Chrome and in Node must write the same
 * records. A run in Node trusts that nothing in play reads what's drawn or a DOM element's size; a change that does
 * would make the two part silently, and this is what catches it. Every field of each pair of records is compared but
 * the real clock's and the engine's own (realSeconds, bootSeconds, source.playedAt, ...): the end, every minute, every pick, the probe,
 * the gear. It prints a Markdown table, a row a cell, and exits 1 if any pair differs or a run errored.
 *
 * Usage:
 *   node tools/harness/headless/parity.ts [--out dir] [matrix.ts options]
 *     plays matrix.ts with those options (default: --classes sorceress,barbarian,necromancer --builds smart --modes
 *     kite --minutes 6 --equip) and --seed 1 --pin-math, once with --browser into <out>/browser and once in Node into
 *     <out>/node, then compares them. Runs already in either folder are kept, as matrix.ts keeps them. --no-pin-math
 *     leaves Math's functions the engines' own: the simulation calls its own (src/game/simMath.ts, HOR-1651).
 *   node tools/harness/headless/parity.ts --compare <browser dir> <node dir>
 *     compares two folders of runs played already, by file name.
 * --out defaults to tools/harness/reports/<date>-parity. --url, --port-from, --workers, --max-load, --max-memory,
 * --runs-per-process and --timeout go to both matrices and leave the default cells as they are.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The fields that are the engine's or the real clock's, not the run's. */
const OWN = new Set(['realSeconds', 'headless', 'bootSeconds', 'processRun', 'maxRssMB']);
/** Deeper ones: when the run was played, in its provenance stamp (HOR-1145; its commit and hashes must agree). */
const OWN_PATHS = new Set(['source.playedAt']);

/** The first path at which two values differ, or null. */
export function firstDifference(a: unknown, b: unknown, path = ''): string | null {
  if (Object.is(a, b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return path || '(root)';
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (!path && OWN.has(key)) continue;
    const at = Array.isArray(a) ? `${path}[${key}]` : path ? `${path}.${key}` : key;
    if (OWN_PATHS.has(at)) continue;
    const d = firstDifference((a as any)[key], (b as any)[key], at);
    if (d) return d;
  }
  return null;
}

/** Each pair of runs by file name, side by side: a Markdown table, and whether every pair is the same. */
export function compareDirs(a: string, b: string, labels = ['browser', 'node']) {
  const runs = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'matrix.json') : []);
  const names = [...new Set([...runs(a), ...runs(b)])].sort();
  const lines = [`| Cell | End | Level | Kills | Gold | Minutes | Picks | ${labels[0]} s | ${labels[1]} s | Same |`, '|---|---|---|---|---|---|---|---|---|---|'];
  let same = 0;
  for (const name of names) {
    const [x, y] = [a, b].map((dir) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), 'utf8')) : null));
    const cell = name.replace(/\.json$/, '');
    if (!x || !y || x.error || y.error) {
      lines.push(`| ${cell} | ${!x || !y ? `missing in ${!x ? labels[0] : labels[1]}` : `error: ${String(x.error ?? y.error).split('\n')[0]}`} | | | | | | | | **no** |`);
      continue;
    }
    const d = firstDifference(x, y);
    if (!d) same++;
    const pair = (f: (r: any) => unknown) => (JSON.stringify(f(x)) === JSON.stringify(f(y)) ? String(f(x)) : `${f(x)} / ${f(y)}`);
    lines.push(`| ${cell} | ${pair((r) => `${r.end?.reason}, Act ${r.end?.act}, ${Math.round(r.end?.time ?? 0)} s`)} | ${pair((r) => r.end?.level)} | ${pair((r) => r.end?.kills)} | ${pair((r) => r.end?.gold)} | ${pair((r) => r.perMinute?.length ?? 0)} | ${pair((r) => r.picks?.length ?? 0)} | ${x.realSeconds} | ${y.realSeconds} | ${d ? `**no**: first at \`${d}\`` : 'yes'} |`);
  }
  return { table: lines.join('\n'), same, total: names.length, ok: names.length > 0 && same === names.length };
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const at = args.indexOf('--compare');
  let dirs: [string, string];
  if (at >= 0) dirs = [resolve(args[at + 1]), resolve(args[at + 2])];
  else {
    const outAt = args.indexOf('--out');
    const out = resolve(outAt >= 0 ? args[outAt + 1] : join(root, 'tools/harness/reports', `${new Date().toLocaleDateString('sv')}-parity`));
    // How the matrices play (ports, workers, limits) goes to both; what they play replaces the default cells.
    // --no-pin-math: the engines' own Math left as it is, the simulation's own math alone (src/game/simMath.ts, HOR-1651).
    const unpinned = args.includes('--no-pin-math');
    const HOW = new Set(['--url', '--port-from', '--workers', '--max-load', '--max-memory', '--runs-per-process', '--timeout']);
    const how: string[] = [];
    const what: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (i === outAt) i++;
      else if (args[i] === '--no-pin-math') continue;
      else if (HOW.has(args[i])) how.push(args[i], args[++i]);
      else what.push(args[i]);
    }
    const matrix = what.length ? what : ['--classes', 'sorceress,barbarian,necromancer', '--builds', 'smart', '--modes', 'kite', '--minutes', '6', '--equip'];
    const seeded = [...matrix, ...(matrix.includes('--seed') ? [] : ['--seed', '1']), ...(matrix.includes('--pin-math') || unpinned ? [] : ['--pin-math']), ...how];
    dirs = [join(out, 'browser'), join(out, 'node')];
    let child: ChildProcess | null = null;
    for (const signal of ['SIGINT', 'SIGTERM'] as const)
      process.on(signal, () => {
        child?.kill('SIGTERM');
        process.exit(130);
      });
    const play = (extra: string[]) =>
      new Promise<number>((done) => (child = spawn(process.execPath, [join(root, 'tools/harness/matrix.ts'), ...seeded, ...extra], { stdio: 'inherit' })).on('exit', (code) => done(code ?? 1)));
    await play(['--browser', '--out', dirs[0]]);
    await play(['--out', dirs[1]]);
  }
  const result = compareDirs(...dirs);
  const md = `# Parity: Chrome and Node\n\n\`${dirs[0]}\` against \`${dirs[1]}\`: ${result.same} of ${result.total} runs the same to the bit.\n\n${result.table}\n`;
  console.log(md);
  if (at < 0) writeFileSync(join(dirs[0], '..', 'parity.md'), md);
  process.exit(result.ok ? 0 : 1);
}
