/**
 * The replay benchmark (HOR-7989): where a replay's time goes, on runs our own bots play, never a player's. Built to run
 * on the Windows runner (a `file` order on tests/replayBench.test.ts), so the Mac stays light; on the Mac only under the
 * heavy lock.
 *
 *   node tools/replay/benchmark.ts [--out dir] [--from 4] [--runs 3] [--tiers 1,20,40,50] [--seconds 240] [--rounds 2]
 *                                  [--jobs dir] [--fresh] [--heap 3072]
 *
 * 1. **The runs**, played once and kept: `--jobs <dir>` (`~/.d2s-bench/jobs` unset) holds them, and every later bench
 *    replays those same jobs, so two benchmarks, and a commit before an optimization and after it, measure the same
 *    work (the bots' runs themselves differ from one play to the next: their calls are paced to real time). Played again
 *    with `--fresh`, or where the folder has none. Kept jobs name the commit they were played on, so they're replayed
 *    with D2S_REPLAY_ANY_BUILD; one an optimization parts says so in its verdict. The play: check.ts's `bench` soak case, the
 *    balance check's fixed heroes (tools/harness/heroes/) from class `--from` (CLASSES' order: 4 is the Necromancer,
 *    then the Paladin and the Sorceress), `--runs` classes, at every tier of `--tiers` (opened by the smoke key's call up to 50, deeper by the local server's, 1,500 at most), a run of its first offer for
 *    `--seconds` at most, whatever becomes of her; every job kept (D2S_KEEP_JOBS, D2S_KEEP_ALL).
 * 2. **The replays**: bench.ts, each job in a worker of its own as the service plays it, `--rounds` times, with the
 *    replay's own parts (play.ts D2S_BENCH_PARTS: each act's wall and step seconds, checksums, item noting, the page's
 *    timers) and a CPU profile of every worker (`--cpu-prof`).
 * 3. **The summary**: each job's replayed minutes, seconds a minute each round, boot and peak memory, its parts; the
 *    profiles' self time by area (`areaOf`) and their top functions; how far the rounds agree. Written to
 *    `<out>/bench.md` and `<out>/bench.json`, the table printed, and its last line `BENCH {...}` (the totals) for a
 *    reader of the runner's output.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, homedir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** A profile's frame by where its code lives: the areas a replay's time is told in (the ticket's). */
const AREAS: readonly [string, RegExp][] = [
  ['garbage collection', /^\(garbage collector\)$/],
  ['idle', /^\((idle|program)\)$/],
  ['page boot', /node_modules\/(vite|esbuild|rollup|rolldown)|tools\/harness\/headless\/|node:internal\/(modules|deps\/amaro)/],
  ['checksums', /src\/game\/checksum\.ts$/],
  ['replay harness', /tools\/replay\//],
  ['items and gems', /src\/game\/(pickups|items|itemStats|itemCheck|drops|lootFilter|dropSpots)\.ts$/],
  ['grid queries', /src\/game\/grid\.ts$/],
  ['missiles', /src\/game\/(effects|monsterMissiles|missiles)\.ts$/],
  ['AI and pathing', /src\/game\/(enemies|director|reach|walls|scenery|thief|stage|terrorWaves|monsterAuras)\.ts$/],
  ['sound', /src\/game\/(audio|worldSounds|sounds)\.ts$/],
  ['drawing and UI', /node_modules\/pixi|src\/game\/(sprites|hud|ui|cosmetics|lighting|shadows|interpolate|monsterBank|textureLimit|textureOrigins|frontend\/.*)\.ts$/],
  ['simulation', /src\/game\//],
];

/** The area a profile frame's time goes to: by its function for the engine's own, else by its file. */
export function areaOf(functionName: string, url: string): string {
  for (const [area, pattern] of AREAS) {
    if (area === 'garbage collection' || area === 'idle') {
      if (pattern.test(functionName)) return area;
    } else if (url && pattern.test(url)) return area;
  }
  return 'node and other';
}

interface Frame {
  functionName: string;
  url: string;
  lineNumber: number;
}
interface Profile {
  nodes: { id: number; callFrame: Frame }[];
  samples: number[];
  timeDeltas: number[];
}

/** Self time (s) by area and by function over `profiles`. */
export function bySelf(profiles: readonly Profile[]): { areas: Record<string, number>; functions: Record<string, number>; total: number } {
  const areas: Record<string, number> = {};
  const functions: Record<string, number> = {};
  let total = 0;
  for (const p of profiles) {
    const byId = new Map(p.nodes.map((n) => [n.id, n.callFrame]));
    p.samples.forEach((id, i) => {
      const f = byId.get(id);
      const s = (p.timeDeltas[i] ?? 0) / 1e6;
      if (!f || s <= 0) return;
      total += s;
      const area = areaOf(f.functionName, f.url);
      areas[area] = (areas[area] ?? 0) + s;
      const file = f.url.replace(/^.*\/(src|tools|node_modules)\//, '$1/');
      const key = `${f.functionName || '(anonymous)'} ${file}${file ? `:${f.lineNumber + 1}` : ''}`;
      functions[key] = (functions[key] ?? 0) + s;
    });
  }
  return { areas, functions, total };
}

/** The area whose time `drawingByCaller` puts down to its callers. */
const DRAWING = 'drawing and UI';

/**
 * The drawing's self time by its first game caller (HOR-8012): each sample in `area` (drawing and UI unset) put down to
 * the nearest frame above it in the game's own code (src/) that's outside that area, the simulation's place that asked
 * for the drawing (`updateMissiles`, `updateEnemies`, `Scenery.update`...), and where none is, to the drawing's own top
 * frame. What a drawing-only switch would cut, by the place it would go.
 */
export function drawingByCaller(profiles: readonly (Profile & { nodes: { id: number; callFrame: Frame; children?: number[] }[] })[], area = DRAWING): Record<string, number> {
  const by: Record<string, number> = {};
  const name = (f: Frame) => `${f.functionName || '(anonymous)'} ${f.url.replace(/^.*\/(src|tools|node_modules)\//, '$1/')}:${f.lineNumber + 1}`;
  for (const p of profiles) {
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    const parent = new Map<number, number>();
    for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const callerOf = new Map<number, string>();
    const caller = (id: number): string => {
      const known = callerOf.get(id);
      if (known !== undefined) return known;
      let top = byId.get(id)!.callFrame;
      let found: string | null = null;
      for (let at = parent.get(id); at !== undefined && found === null; at = parent.get(at)) {
        const f = byId.get(at)!.callFrame;
        if (areaOf(f.functionName, f.url) === area) top = f;
        else if (/\/src\//.test(f.url)) found = name(f);
      }
      const said = found ?? `(none) ${name(top)}`;
      callerOf.set(id, said);
      return said;
    };
    p.samples.forEach((id, i) => {
      const f = byId.get(id)?.callFrame;
      const s = (p.timeDeltas[i] ?? 0) / 1e6;
      if (!f || s <= 0 || areaOf(f.functionName, f.url) !== area) return;
      const key = caller(id);
      by[key] = (by[key] ?? 0) + s;
    });
  }
  return by;
}

interface Row {
  run: string;
  round: number;
  ticks: number;
  seconds: number;
  boot: number;
  rssMB: number;
  perMinute: number;
  verdict: string;
  parts?: { acts: { act: number; ticks: number; seconds: number; sim: number }[]; checksum: number; items: number; timers: number };
}

const pct = (x: number, of: number) => (of > 0 ? `${((x / of) * 100).toFixed(1)}%` : '-');

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name: string, fallback: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const out = resolve(opt('out', join(root, '.bench', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))));
  const rounds = Number(opt('rounds', '2'));
  const tiers = opt('tiers', '1,20,40,50');
  const heap = opt('heap', '3072');
  mkdirSync(out, { recursive: true });
  const started = Date.now();

  // 1. The runs: the kept ones, or played now and kept.
  const jobs = resolve(opt('jobs', join(homedir(), '.d2s-bench', 'jobs')));
  const kept = existsSync(jobs) && readdirSync(jobs).some((f) => f.endsWith('-job.json'));
  if (kept && !args.includes('--fresh')) console.log(`the runs: the ${readdirSync(jobs).filter((f) => f.endsWith('-job.json')).length} kept in ${jobs}`);
  else {
    rmSync(jobs, { recursive: true, force: true });
    mkdirSync(jobs, { recursive: true });
    const played = spawnSync(
      process.execPath,
      ['tools/replay/check.ts', '--only', 'none', '--soak', 'bench', '--soak-from', opt('from', '4'), '--soak-runs', opt('runs', '3'), '--soak-seconds', opt('seconds', '240'), '--bench-tiers', tiers],
      { cwd: root, env: { ...process.env, D2S_KEEP_JOBS: jobs, D2S_KEEP_ALL: '1' }, encoding: 'utf8', maxBuffer: 256 << 20 },
    );
    writeFileSync(join(out, 'runs.log'), `${played.stdout ?? ''}\n${played.stderr ?? ''}`);
    const soakLine = (played.stdout ?? '').split('\n').find((l) => l.startsWith('SOAK '));
    console.log(`the runs: ${soakLine ?? `no SOAK line (exit ${played.status}); see ${join(out, 'runs.log')}`}`);
  }
  if (!existsSync(jobs) || !readdirSync(jobs).some((f) => f.endsWith('-job.json'))) {
    console.error(`no jobs in ${jobs}`);
    process.exit(1);
  }
  const playedRuns = (Date.now() - started) / 1000;

  // 2. The replays, profiled, with their parts.
  const prof = join(out, 'prof');
  const benchJson = join(out, 'replays.json');
  const replayed = spawnSync(process.execPath, ['tools/replay/bench.ts', jobs, '--repeat', String(rounds), '--prof', prof, '--heap', heap, '--json', benchJson], {
    cwd: root,
    // Kept jobs name the commit they were played on: replayed on this one all the same (play.ts otherBuild).
    env: { ...process.env, D2S_BENCH_PARTS: '1', D2S_REPLAY_ANY_BUILD: '1' },
    encoding: 'utf8',
    maxBuffer: 256 << 20,
  });
  writeFileSync(join(out, 'replays.log'), `${replayed.stdout ?? ''}\n${replayed.stderr ?? ''}`);
  if (!existsSync(benchJson)) {
    console.error(`the replays wrote nothing (exit ${replayed.status}); see ${join(out, 'replays.log')}`);
    process.exit(1);
  }
  const { rows, summary } = JSON.parse(readFileSync(benchJson, 'utf8')) as { rows: Row[]; summary: { run: string; cls: string; tier: number | null; minutes: number; perMinute: number; boot: number; rssMB: number; verdict: string }[] };

  // 3. The summary.
  const profiles = existsSync(prof) ? readdirSync(prof).filter((f) => f.endsWith('.cpuprofile')).map((f) => JSON.parse(readFileSync(join(prof, f), 'utf8')) as Profile) : [];
  const self = bySelf(profiles);
  const lines: string[] = [];
  const say = (line = '') => {
    lines.push(line);
    console.log(line);
  };
  say(`# Replay benchmark, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  say('');
  say(`${process.platform}, ${cpus().length} cores (${cpus()[0]?.model ?? '?'}), ${(totalmem() / 2 ** 30).toFixed(0)} GB, Node ${process.version}; tiers ${tiers}, ${rounds} rounds, heap ${heap} MB; the runs played in ${playedRuns.toFixed(0)} s`);
  say('');
  say('| run | class | tier | replayed min | s a minute, each round | boot s | peak MB | step | checksums s | items s | timers s | verdict |');
  say('|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const s of summary) {
    const mine = rows.filter((r) => r.run === s.run);
    const parts = mine.find((r) => r.parts)?.parts;
    const step = parts ? parts.acts.reduce((a, x) => a + x.sim, 0) : 0;
    const wall = parts ? parts.acts.reduce((a, x) => a + x.seconds, 0) : 0;
    say(`| ${s.run} | ${s.cls} | ${s.tier ?? '-'} | ${s.minutes.toFixed(2)} | ${mine.map((r) => r.perMinute.toFixed(2)).join(' / ')} | ${s.boot.toFixed(2)} | ${s.rssMB} | ${parts ? pct(step, wall) : '-'} | ${parts ? parts.checksum.toFixed(2) : '-'} | ${parts ? parts.items.toFixed(2) : '-'} | ${parts ? parts.timers.toFixed(2) : '-'} | ${s.verdict} |`);
  }
  const roundTotals = Array.from({ length: rounds }, (_, r) => {
    const mine = rows.filter((x) => x.round === r);
    const minutes = mine.reduce((a, x) => a + x.ticks / 1800, 0);
    const seconds = mine.reduce((a, x) => a + x.seconds, 0);
    return { minutes, seconds, perMinute: minutes ? seconds / minutes : 0 };
  });
  const per = roundTotals.map((t) => t.perMinute);
  const spread = per.length > 1 ? (Math.max(...per) - Math.min(...per)) / Math.min(...per) : 0;
  say('');
  say(`All: ${roundTotals[0].minutes.toFixed(1)} replayed minutes a round; seconds a replayed minute ${per.map((p) => p.toFixed(3)).join(' / ')} (the rounds ${(spread * 100).toFixed(1)}% apart).`);
  say('');
  say(`## CPU by area (self time over ${profiles.length} profiles, ${self.total.toFixed(1)} s)`);
  say('');
  say('| area | seconds | share |');
  say('|---|---|---|');
  for (const [area, s] of Object.entries(self.areas).sort((a, b) => b[1] - a[1])) say(`| ${area} | ${s.toFixed(2)} | ${pct(s, self.total)} |`);
  say('');
  say('## Top functions (self time)');
  say('');
  say('| function | seconds | share |');
  say('|---|---|---|');
  for (const [name, s] of Object.entries(self.functions).sort((a, b) => b[1] - a[1]).slice(0, 25)) say(`| ${name} | ${s.toFixed(2)} | ${pct(s, self.total)} |`);
  const callers = drawingByCaller(profiles);
  const drawn = Object.values(callers).reduce((a, s) => a + s, 0);
  say('');
  say(`## Drawing and UI by its first game caller (${drawn.toFixed(1)} s, ${pct(drawn, self.total)} of the CPU)`);
  say('');
  say('| caller | seconds | of the drawing | of the CPU |');
  say('|---|---|---|---|');
  for (const [name, s] of Object.entries(callers).sort((a, b) => b[1] - a[1]).slice(0, 30)) say(`| ${name} | ${s.toFixed(2)} | ${pct(s, drawn)} | ${pct(s, self.total)} |`);
  writeFileSync(join(out, 'bench.md'), `${lines.join('\n')}\n`);
  const totals = { at: new Date().toISOString(), platform: process.platform, cores: cpus().length, node: process.version, tiers, rounds, jobs: summary.length, minutes: roundTotals[0].minutes, perMinute: per, spread, areas: Object.fromEntries(Object.entries(self.areas).map(([k, v]) => [k, Number((v / (self.total || 1)).toFixed(4))])) };
  writeFileSync(join(out, 'bench.json'), JSON.stringify({ totals, summary, rows, areas: self.areas, functions: Object.fromEntries(Object.entries(self.functions).sort((a, b) => b[1] - a[1]).slice(0, 100)) }, null, 1));
  console.log(`\nBENCH ${JSON.stringify(totals)}`);
}
