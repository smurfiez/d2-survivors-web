/**
 * What a replay costs, on kept jobs (HOR-7535): each job played by the service's own worker (worker.ts, build "dev", on
 * this extraction's sim pack as the service unpacks it), its seconds, its first page's boot, its process's peak memory,
 * and its verdict; and, with `--trace`, its replay's every tick, to set against another round's or its live game's.
 *
 *   node tools/replay/bench.ts <job.json | folder of t-*-job.json>... [--repeat 3] [--warm] [--prof <dir>]
 *                              [--heap MB] [--trace <dir>] [--against <dir>] [--json out.json] [--any-data]
 *                              [--slots N [--jobs-a-process 4]] [--module-cache off | <file>]
 *
 * - The game data (HOR-8134): this checkout's extraction's sim pack, or `D2S_SIM_PACK=<file>`'s (the box's own,
 *   `sim/<hash>.pack.gz`). A job played on other data stops it before it plays, naming both (simPack.ts `wrongData`);
 *   `--any-data` plays it anyway.
 * - A process per job (its boot a process's first page: Vite's transforms), or `--warm`: one process for the jobs in
 *   turn (8 at most, the service's), each boot after the first a fresh page's.
 * - `--trace <dir>`: each replay's trace (trace.ts: the checksum's sections, the detail's hash, the floor's pickups; with
 *   D2S_TRACE_FULL the fields too) and its verdict (`verdicts.json`, the timings left out) written there. Tracing costs
 *   time: measure without it.
 * - `--against <dir>`: each trace and verdict set against that folder's (a round before a change): every line the same.
 *   And each against its live game's trace beside its job (`t-<run>-play.json`, check.ts's D2S_TRACE_SUMS), where kept:
 *   the world's checksum the same at every tick.
 * - `--prof <dir>`: each worker under `--cpu-prof`, its profile there.
 * - The game's modules from a cache, as the service's processes take them (modules.ts): a cache of the bench's own, made
 *   by its first process (so a process a job measures that first one's transforms once, the rest none); `--module-cache
 *   off` transforms them in every process, as the service did before; `--module-cache <file>` keeps one between benches.
 * - `--slots N` (replay throughput): the jobs all handed at once to the service itself (service.ts, `--workers N`, each
 *   process playing `--jobs-a-process` jobs, 4 unset, the box's REPLAY_JOBS_A_PROCESS), so every cost a job has on the
 *   box is in it: a process's start and first page, each page's boot, the play, the slots sharing the cores. A first job
 *   alone goes first, untimed, as the service stands once it has played the build. Its answer is jobs an hour (the jobs
 *   over the wall time from the first handed over to the last verdict), and each job's timing line as the box logs it.
 *   Pin it to the box's cores to stand in for the box (`start /affinity F000` on Windows, `taskset -c 0-3` on Linux: its
 *   processes inherit it).
 *
 * Jobs come from check.ts with D2S_TRACE_SUMS and D2S_KEEP_JOBS set: every traced replay writes its job beside its traces.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { tempDir } from '../tempDir.ts';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { ReplayJob, ReplayVerdict } from '../../online/src/replayJob.ts';
import { makePack, unpack } from './bundle.ts';
import type { Bundle } from './format.ts';
import { encodeBundle, isReady, link } from './format.ts';
import { localPack, packFrom, wrongData } from './simPack.ts';
import { readTrace } from './trace.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
/** Jobs a process plays at most (worker.ts RUNS_A_PROCESS). */
const A_PROCESS = 8;

/**
 * A verdict without what changes from one play to the next: its timings and memory, the worker's own measures of them
 * too (worker.ts, HOR-7982: its CPU seconds, heap and place in the process). Kept, every `--against` set two plays' alike
 * verdicts apart by their CPU seconds (HOR-8012).
 */
export function verdictOf(v: ReplayVerdict): Omit<ReplayVerdict, 'seconds' | 'bootSeconds' | 'maxRssMB' | 'parts' | 'cpuSeconds' | 'processJob' | 'heapMB'> {
  const { seconds: _s, bootSeconds: _b, maxRssMB: _m, parts: _p, cpuSeconds: _c, processJob: _j, heapMB: _h, ...rest } = v;
  return rest;
}

/** Where two traces' lines first differ: -1 where every line is the same and they're as long. */
export function firstDiffering(a: readonly string[], b: readonly string[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}

/** The job files `paths` name: a job's file, or a folder's `*-job.json`. */
function jobFiles(paths: string[]): string[] {
  return paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('-job.json')).sort().map((f) => join(p, f)) : [p]));
}

/** The public folder a job's page reads, as the service lays it out (service.ts publicFor): this checkout's own files and the pack's d2/. */
function publicFolder(pack: Bundle): string {
  // Removed as the bench ends, killed or not (HOR-8073): a pack unpacked a run, 117 left by midday on 16 Nov.
  const dir = tempDir('replay-bench');
  unpack(pack, join(dir, 'pack'));
  const pub = join(dir, 'public');
  mkdirSync(pub);
  for (const name of readdirSync(join(root, 'public'))) if (name !== 'd2') link(join(root, 'public', name), join(pub, name));
  link(join(dir, 'pack', 'd2'), join(pub, 'd2'));
  return pub;
}

/** `jobs` played in turn by one worker process: each verdict. */
async function playIn(jobs: ReplayJob[], publicDir: string, env: NodeJS.ProcessEnv, prof: string | null, heap = 3072): Promise<ReplayVerdict[]> {
  const flags = [`--max-old-space-size=${heap}`, ...(prof ? ['--cpu-prof', `--cpu-prof-dir=${prof}`] : [])];
  const child = spawn(process.execPath, [...flags, join(root, 'tools/replay/worker.ts'), '--build', 'dev'], { cwd: root, env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  const next = async () => {
    for (;;) {
      const { value, done } = await lines.next();
      if (done) throw new Error('the worker ended');
      if (!isReady(value)) return JSON.parse(value).verdict as ReplayVerdict;
    }
  };
  const verdicts: ReplayVerdict[] = [];
  for (const job of jobs) {
    child.stdin!.write(`${JSON.stringify({ job, publicDir })}\n`);
    verdicts.push(await next());
  }
  child.stdin!.end();
  await new Promise((done) => child.on('exit', done));
  return verdicts;
}

/** A job's line on the service's log (format.ts timingLine), as `--slots` reads it. */
export interface Timing {
  replay: string | null;
  minutes: number;
  waited: number;
  wall: number;
  play: number;
  boot: number;
  cpu: number | null;
  processJob: number | null;
  rssMB: number;
  outcome?: string;
}

/**
 * `jobs` handed all at once to the service itself (service.ts) with `slots` replays at once, each process playing
 * `aProcess` jobs, after a first job alone, untimed: the wall time from the first handed over to the last verdict, each
 * verdict, and the service's timing lines. The service plays this checkout as build "dev" (`--build-root`), on `pack`.
 */
async function throughput(jobs: ReplayJob[], pack: Bundle, slots: number, aProcess: number, env: NodeJS.ProcessEnv): Promise<{ wall: number; verdicts: ReplayVerdict[]; timings: Timing[] }> {
  const data = tempDir('replay-throughput');
  const child = spawn(process.execPath, [join(root, 'tools/replay/service.ts'), '--port', '0', '--data', data, '--workers', String(slots), '--build-root', `dev=${root}`, '--no-key'], { cwd: root, env: { ...env, REPLAY_JOBS_A_PROCESS: String(aProcess) }, stdio: ['ignore', 'pipe', 'inherit'] });
  const timings: Timing[] = [];
  const port = await new Promise<number>((done, fail) => {
    createInterface({ input: child.stdout! }).on('line', (text) => {
      try {
        const line = JSON.parse(text);
        if (line.listening) done(line.listening);
        else if ('replay' in line) timings.push(line as Timing);
      } catch {
        // Its own log lines.
      }
    });
    child.on('exit', (code) => fail(new Error(`the service ended (${code}) before it listened`)));
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const put = await fetch(`${base}/packs/${pack.id}`, { method: 'PUT', body: encodeBundle(pack) });
    if (!put.ok) throw new Error(`the service didn't take the sim pack: ${put.status} ${await put.text()}`);
    const play = (job: ReplayJob, id = job.id) => fetch(`${base}/replay`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...job, id, build: 'dev', data: pack.id }) }).then(async (answer) => JSON.parse(await answer.text()) as ReplayVerdict);
    // The service as it stands once it has played this build: its first process has made what later ones start from
    // (its module cache, modules.ts), so the timed jobs measure the steady state.
    await play(jobs[0], `${jobs[0].id}:warm`);
    timings.length = 0;
    const started = Date.now();
    const verdicts = await Promise.all(jobs.map((job) => play(job)));
    const wall = (Date.now() - started) / 1000;
    // The last timing line is written as its verdict goes: give the log a moment to be read.
    await new Promise((done) => setTimeout(done, 200));
    return { wall, verdicts, timings };
  } finally {
    child.kill('SIGKILL');
  }
}

interface Row {
  run: string;
  round: number;
  ticks: number;
  seconds: number;
  boot: number;
  rssMB: number;
  /** Seconds a minute of play replayed (1,800 ticks). */
  perMinute: number;
  /** The worker's CPU seconds for the job, its page's boot in (worker.ts `cpuSeconds`), and those a minute replayed. */
  cpu?: number;
  cpuPerMinute?: number;
  verdict: string;
  /** The replay's own parts, where its worker was asked for them (play.ts D2S_BENCH_PARTS, benchmark.ts). */
  parts?: ReplayVerdict['parts'];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const valued = new Set(['repeat', 'prof', 'trace', 'against', 'json', 'heap', 'slots', 'jobs-a-process', 'module-cache']);
  const paths = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && valued.has(args[i - 1].slice(2))));
  const files = jobFiles(paths);
  if (!files.length) throw new Error('no jobs: name job files or a folder of t-*-job.json');
  const jobs = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as ReplayJob);
  const repeat = Number(opt('repeat') ?? 1);
  const warm = args.includes('--warm');
  const trace = opt('trace');
  const against = opt('against');
  const prof = opt('prof') ?? null;
  /** --heap: the worker's heap cap in MB (the service's 3,072 unset). */
  const heap = Number(opt('heap') ?? 3072);
  if (prof) mkdirSync(prof, { recursive: true });
  if (trace) mkdirSync(trace, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, ...(trace && { D2S_TRACE_SUMS: join(resolve(trace), 't'), D2S_TRACE_FLOOR: '1' }) };
  // Never the job writes or the keeping of a parting's: those are check.ts's.
  delete env.D2S_KEEP_JOBS;
  // Each worker's game modules from a cache, as the service's are (modules.ts): this bench's own, made by its first
  // process; `--module-cache off` transforms them in each process, as before; `--module-cache <file>` names one to keep.
  const cacheOpt = opt('module-cache');
  if (cacheOpt === 'off') {
    delete env.D2S_REPLAY_MODULES;
    env.REPLAY_MODULE_CACHE = '0';
  } else env.D2S_REPLAY_MODULES = cacheOpt ?? join(tempDir('replay-bench-modules'), 'modules.json');
  const pack = localPack(makePack);
  const wrong = wrongData(jobs, pack.id, packFrom());
  if (wrong && !args.includes('--any-data')) throw new Error(wrong);
  if (wrong) console.log(`--any-data: ${wrong}`);
  if (opt('slots')) {
    const slots = Number(opt('slots'));
    const aProcess = Number(opt('jobs-a-process') ?? 4);
    const minutes = jobs.reduce((a, j) => a + j.batches.reduce((b, batch) => b + batch.count, 0), 0) / 1800;
    const out: unknown[] = [];
    for (let round = 0; round < repeat; round++) {
      const { wall, verdicts, timings } = await throughput(jobs, pack, slots, aProcess, env);
      const bad = verdicts.filter((v) => v.error || v.parted);
      const sum = (f: (t: Timing) => number) => Math.round(timings.reduce((a, t) => a + f(t), 0) * 10) / 10;
      const result = { round: round + 1, jobs: jobs.length, slots, aProcess, wall: Math.round(wall * 10) / 10, jobsAnHour: Math.round((jobs.length * 3600) / wall), minutes: Math.round(minutes * 10) / 10, play: sum((t) => t.play), boot: sum((t) => t.boot), cpu: sum((t) => t.cpu ?? 0), peakMB: Math.max(...timings.map((t) => t.rssMB)), notAgreed: bad.map((v) => `${v.id}: ${v.error ?? v.parted?.why}`) };
      out.push({ ...result, timings });
      console.log(`round ${round + 1}: ${jobs.length} jobs (${result.minutes} min of play) in ${result.wall} s with ${slots} slots, ${aProcess} a process: ${result.jobsAnHour} jobs an hour; the jobs' own play ${result.play} s, page boots ${result.boot} s, CPU ${result.cpu} s; peak ${result.peakMB} MB${bad.length ? `; NOT AGREED: ${result.notAgreed.join('; ')}` : ''}`);
    }
    if (opt('json')) writeFileSync(opt('json')!, JSON.stringify(out, null, 1));
    process.exit(0);
  }
  const publicDir = publicFolder(pack);
  const rows: Row[] = [];
  const verdicts: Record<string, unknown> = {};
  for (let round = 0; round < repeat; round++) {
    const played: ReplayVerdict[] = [];
    if (warm) for (let i = 0; i < jobs.length; i += A_PROCESS) played.push(...(await playIn(jobs.slice(i, i + A_PROCESS), publicDir, env, prof, heap)));
    else for (const job of jobs) played.push(...(await playIn([job], publicDir, env, prof, heap)));
    played.forEach((v, i) => {
      const run = jobs[i].run;
      verdicts[run] = verdictOf(v);
      const text = v.error ? `error: ${v.error}` : v.parted ? `parted: ${v.parted.why}` : `agreed ${v.agreed.join(',')}`;
      const cpu = v.cpuSeconds;
      const row = { run, round, ticks: v.ticks, seconds: v.seconds, boot: v.bootSeconds, rssMB: v.maxRssMB, perMinute: v.ticks ? (v.seconds * 1800) / v.ticks : 0, ...(cpu !== undefined && { cpu, cpuPerMinute: v.ticks ? (cpu * 1800) / v.ticks : 0 }), verdict: text, ...(v.parts && { parts: v.parts }) };
      rows.push(row);
      console.log(`${run} round ${round + 1}: ${(v.ticks / 1800).toFixed(2)} min in ${v.seconds.toFixed(2)} s (${row.perMinute.toFixed(2)} s a minute${row.cpuPerMinute !== undefined ? `, CPU ${row.cpuPerMinute.toFixed(3)} s a minute` : ''}, ${(v.ticks / 30 / Math.max(v.seconds, 0.001)).toFixed(0)}× real time), boot ${v.bootSeconds.toFixed(2)} s, peak ${v.maxRssMB} MB; ${text}`);
    });
  }
  // Each job's median over the rounds, and all of them together.
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const summary = jobs.map((j) => {
    const mine = rows.filter((r) => r.run === j.run);
    return { run: j.run, cls: j.cls, mode: j.mode, kind: j.kind, tier: j.tier, acts: j.upTo, minutes: mine[0].ticks / 1800, seconds: median(mine.map((r) => r.seconds)), perMinute: median(mine.map((r) => r.perMinute)), cpu: median(mine.map((r) => r.cpu ?? 0)), boot: median(mine.map((r) => r.boot)), rssMB: median(mine.map((r) => r.rssMB)), verdict: mine[0].verdict };
  });
  console.log('\nmedian of each job:');
  for (const s of summary) console.log(`  ${s.run} ${s.cls} ${s.mode} ${s.kind}${s.tier ? ` ${s.tier}` : ''} act ${s.acts}: ${s.minutes.toFixed(2)} min, ${s.seconds.toFixed(2)} s, ${s.perMinute.toFixed(2)} s a minute, boot ${s.boot.toFixed(2)} s, ${s.rssMB} MB`);
  const minutes = summary.reduce((a, s) => a + s.minutes, 0);
  const seconds = summary.reduce((a, s) => a + s.seconds, 0);
  const cpu = summary.reduce((a, s) => a + s.cpu, 0);
  console.log(`all: ${minutes.toFixed(1)} min replayed in ${seconds.toFixed(1)} s, ${(seconds / minutes).toFixed(2)} s a minute (${((minutes * 60) / seconds).toFixed(0)}× real time); CPU ${cpu.toFixed(1)} s, ${(cpu / minutes).toFixed(3)} s a minute; peak ${Math.max(...summary.map((s) => s.rssMB))} MB`);
  // Each round's CPU a minute, all its jobs together: the rounds' spread, for a before and after.
  for (let round = 0; round < repeat; round++) {
    const mine = rows.filter((r) => r.round === round);
    const m = mine.reduce((a, r) => a + r.ticks, 0) / 1800;
    console.log(`round ${round + 1}: CPU ${(mine.reduce((a, r) => a + (r.cpu ?? 0), 0) / m).toFixed(3)} s a minute, wall ${(mine.reduce((a, r) => a + r.seconds, 0) / m).toFixed(3)}`);
  }
  if (opt('json')) writeFileSync(opt('json')!, JSON.stringify({ rows, summary }, null, 1));
  if (trace) writeFileSync(join(trace, 'verdicts.json'), JSON.stringify(verdicts, null, 1));

  if (trace) {
    let bad = 0;
    const lines = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : null);
    for (const [f, job] of files.map((f, i) => [f, jobs[i]] as const)) {
      const mine = lines(join(trace, `t-${job.run}-replay.json`));
      if (!mine) {
        console.log(`FAIL ${job.run}: no trace`);
        bad++;
        continue;
      }
      // Its live game's, beside the job: the checksum the same at every tick (check.ts everyTick).
      const live = lines(join(f.replace(/-job\.json$/, '-play.json')));
      if (live) {
        const a = readTrace(live.join('\n'));
        const b = readTrace(mine.join('\n'));
        let parted = -1;
        for (let t = 0; t < Math.min(a.length, b.length) && parted < 0; t++) if (a[t].all !== b[t].all) parted = t;
        if (parted >= 0) bad++;
        console.log(`${parted < 0 ? 'ok  ' : 'FAIL'} ${job.run} against its live game: ${parted < 0 ? `every tick's checksum the same (${b.length} of ${a.length})` : `parts at tick ${parted}`}`);
      }
      if (against) {
        const before = lines(join(against, `t-${job.run}-replay.json`));
        const at = before ? firstDiffering(before, mine) : -2;
        if (at !== -1) bad++;
        console.log(`${at === -1 ? 'ok  ' : 'FAIL'} ${job.run} against ${basename(against)}: ${at === -1 ? `every line the same (${mine.length} ticks)` : at === -2 ? 'no trace there' : `parts at line ${at}`}`);
      }
    }
    if (against && existsSync(join(against, 'verdicts.json'))) {
      const before = JSON.parse(readFileSync(join(against, 'verdicts.json'), 'utf8')) as Record<string, unknown>;
      for (const job of jobs) {
        const same = JSON.stringify(before[job.run]) === JSON.stringify(verdicts[job.run]);
        if (!same) bad++;
        console.log(`${same ? 'ok  ' : 'FAIL'} ${job.run}'s verdict against ${basename(against)}${same ? '' : `: ${JSON.stringify(before[job.run])} then, ${JSON.stringify(verdicts[job.run])} now`}`);
      }
    }
    console.log(bad ? `${bad} FAILED` : 'all the same');
    process.exitCode = bad ? 1 : 0;
  }
}
