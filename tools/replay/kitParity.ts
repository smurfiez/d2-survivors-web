/**
 * The desktop app's replays against the box's (HOR-8447): each kept job played by the box's own worker (worker.ts,
 * build "dev", from Vite's transforms as the service's processes play it) and by the replay kit's worker (kit.ts,
 * kitWorker.ts: the sealed modules, no Vite) under Electron's own Node, the app's runtime, on the same sim pack. Each
 * job twice: as the box gets it, and as a player's app gets it (playerReplays.ts forPlayer: a blind batch, a hidden
 * tick, the checksums named there). Every verdict must be the same on both (compare.ts verdictsDiffer: every act, the
 * parting, items, gold, experience, what she reached, the end; and for a player's job each checksum named), and each
 * blind checksum the one the run sent. Its last line is `PARITY {...}`: the jobs, the replayed minutes, and the app's
 * CPU seconds a replayed minute. Exits 1 unless every job agrees.
 *
 *   node tools/replay/kitParity.ts <kit dir> <job.json | folder of *-job.json>... [--electron <binary>] [--json out] [--any-data] [--hold]
 *     [--box-root <checkout>]
 *
 * The kit must be made for build "dev" (`node tools/replay/kit.ts <dir> --build dev`), as the box plays a kept job.
 * `--box-root`: another build's kit (`kit.ts <dir> --build <id> --root <checkout>`) against the box's replay of that
 * build, the checkout's own worker.ts under its build id, as the box plays that build's jobs; a player's job is played
 * the box's way by the checkout with the player's hooks (kitHooks.ts) where it predates them, as no box ever plays one.
 * Under tools/heavy-lock.sh: a replay at a time, each a process of its own.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { ReplayJob, ReplayVerdict } from '../../online/src/replayJob.ts';
import { blindSums, forPlayer, pickBlinds, pickHidden } from '../../online/src/playerJob.ts';
import { makePack, unpack } from './bundle.ts';
import { verdictsDiffer } from './compare.ts';
import { isReady } from './format.ts';
import { smallPublic } from './kit.ts';
import { carriesKit, hookedBuild, removeHooked } from './kitHooks.ts';
import { localPack, packFrom, wrongData } from './simPack.ts';
import { tempDir } from '../tempDir.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const argv = process.argv.slice(2);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : null;
};
const valued = new Set(['electron', 'json', 'box-root']);
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--') && valued.has(argv[i - 1].slice(2))));
const [kit, ...paths] = positional;
if (!kit || !paths.length) throw new Error('node tools/replay/kitParity.ts <kit dir> <jobs...> [--electron <binary>] [--json out]');
const electron = opt('electron');

const files = paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('-job.json')).sort().map((f) => join(p, f)) : [p]));
const jobs = files.map((f) => JSON.parse(readFileSync(f, 'utf8')) as ReplayJob);
const pack = localPack(makePack);
// `--any-data`: jobs played on other data too (both replayers part by the data alike: still the same verdicts).
const wrong = wrongData(jobs, pack.id, packFrom());
if (wrong && !argv.includes('--any-data')) throw new Error(wrong);
// The site's own small files in place and the pack's d2/ where it was unpacked (env.ts publicFile, D2S_D2_DIR), for both
// replayers alike: nothing linked, so nothing removed through a link.
const dir = tempDir('replay-parity');
unpack(pack, join(dir, 'pack'));
// Kept jobs name the commit they were played on (benchmark.ts): played all the same, as bench.ts plays them.
const env = { ...process.env, D2S_REPLAY_ANY_BUILD: '1', D2S_D2_DIR: join(dir, 'pack', 'd2') };
// The kit's build: "dev" here, or another build's against its own checkout (`--box-root`), as the box plays that build.
const kitBuild = (JSON.parse(readFileSync(join(kit, 'kit.json'), 'utf8')) as { build: string }).build;
const boxRoot = opt('box-root');
// Another build's box reads its own small files beside the pack's d2/ (service.ts publicFor), its env.ts from before
// D2S_D2_DIR: they're copied into the unpacked pack, nothing linked; the app's kit reads its own (desktop/replays.ts).
if (boxRoot) for (const path of smallPublic(boxRoot)) mkdirSync(dirname(join(dir, 'pack', path)), { recursive: true }), copyFileSync(join(boxRoot, 'public', path), join(dir, 'pack', path));
const publicDir = boxRoot ? join(dir, 'pack') : join(root, 'public');
const kitPublic = boxRoot ? join(kit, 'public') : publicDir;
if (boxRoot && kitBuild === 'dev') throw new Error('--box-root wants a kit of that build (kit.ts --build <id> --root <checkout>)');
if (!boxRoot && kitBuild !== 'dev') throw new Error(`the kit is build ${kitBuild}'s: name its checkout with --box-root`);
const other = jobs.find((job) => kitBuild !== 'dev' && job.build !== kitBuild);
if (other) throw new Error(`${other.run} is build ${other.build}'s, the kit ${kitBuild}'s`);
/** The box's own replay of the build (its checkout's worker.ts), and for a player's job the same with the player's hooks. */
const boxPlain = boxRoot ?? root;
const boxPlayer = boxRoot && !carriesKit(boxRoot) ? await hookedBuild(boxRoot, kitBuild, tempDir('replay-parity-box')) : boxPlain;
process.on('exit', () => boxPlayer !== boxPlain && removeHooked(boxPlayer));

/** The box's worker on one job: its verdict. A player's job (`sumsAt`) is played by `boxPlayer`. */
async function onBox(job: ReplayJob): Promise<ReplayVerdict> {
  const at = job.sumsAt ? boxPlayer : boxPlain;
  const child = spawn(process.execPath, ['--max-old-space-size=3072', join(at, 'tools/replay/worker.ts'), '--build', kitBuild], { cwd: at, env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout! });
  child.stdin!.write(`${JSON.stringify({ job, publicDir })}\n`);
  for await (const line of lines) {
    if (isReady(line)) continue;
    child.stdin!.end();
    return JSON.parse(line).verdict as ReplayVerdict;
  }
  throw new Error('the box worker ended with no verdict');
}

/**
 * `--hold`: the app's replay held three times as it plays, 2 s each (desktop/replays.ts holds it so while the player's
 * frames slow, kitWorker.ts): its verdict must come out the same, only later.
 */
const holding = argv.includes('--hold');
/** The real seconds the kit's replays were held, all told. */
let heldSeconds = 0;

/** The kit's worker on one job, under Electron's Node where given: its verdict, and its wall seconds. */
async function onKit(job: ReplayJob): Promise<ReplayVerdict & { wall?: number }> {
  const started = Date.now();
  const child = spawn(electron ?? process.execPath, [join(kit, 'tools/replay/worker.mjs')], { cwd: kit, env: { ...env, ...(electron && { ELECTRON_RUN_AS_NODE: '1' }) }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout! });
  child.stdin!.write(`${JSON.stringify({ job, publicDir: kitPublic })}\n`);
  const timers: NodeJS.Timeout[] = [];
  if (holding) {
    for (const at of [1500, 4500, 7500]) {
      timers.push(setTimeout(() => child.stdin!.write(`${JSON.stringify({ hold: true })}\n`), at));
      timers.push(setTimeout(() => (child.stdin!.write(`${JSON.stringify({ hold: false })}\n`), (heldSeconds += 2)), at + 2000));
    }
  }
  try {
    for await (const line of lines) return { ...(JSON.parse(line).verdict as ReplayVerdict), wall: (Date.now() - started) / 1000 };
  } finally {
    for (const t of timers) clearTimeout(t);
    child.stdin!.end();
  }
  throw new Error('the kit worker ended with no verdict');
}

/** A seeded generator, so a job's blind batch and hidden tick are the same every round. */
const seeded = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 0x1_0000_0000);

const rows: { run: string; minutes: number; appWall: number | null; plain: string[]; player: string[]; blind: boolean; hidden: number | null; kitCpu: number; boxCpu: number; parted: string | null }[] = [];
let kitCpu = 0;
let minutes = 0;
for (const job of jobs) {
  const ticks = job.batches.reduce((n, b) => n + b.count, 0);
  const box = await onBox(job);
  const app = await onKit(job);
  const rng = seeded(ticks);
  const hidden = pickHidden(job, rng);
  const blinds = pickBlinds(job, rng);
  let player: string[] = ['no blind batch fits'];
  let blindOk = false;
  if (blinds.length && hidden !== null) {
    const asPlayer = forPlayer(job, 'paritylease000000000000a', hidden, blinds);
    const boxP = await onBox(asPlayer);
    const appP = await onKit(asPlayer);
    player = verdictsDiffer(boxP, { ...appP, wall: undefined } as ReplayVerdict);
    // Every held-back batch's checksum the one the run sent, the box's own replay of the player's job saying the same.
    blindOk = blindSums(job, blinds).every(([tick, sum]) => appP.sums?.[String(tick)] === sum && boxP.sums?.[String(tick)] === sum);
    // A proven job's player replay must agree with its plain one too: the held-back batches and the run id move nothing.
    if (!box.parted && !box.error) player.push(...verdictsDiffer({ ...box, id: '' }, { ...appP, id: '', sums: undefined, wall: undefined } as ReplayVerdict).map((k) => `plain ${k}`));
  }
  const row = { run: job.run, minutes: Math.round((ticks / 1800) * 100) / 100, plain: verdictsDiffer(box, { ...app, wall: undefined } as ReplayVerdict), appWall: app.wall ?? null, player, blind: blindOk, hidden, kitCpu: app.cpuSeconds ?? 0, boxCpu: box.cpuSeconds ?? 0, parted: box.parted ? box.parted.why : (box.error ?? null) };
  rows.push(row);
  kitCpu += row.kitCpu;
  minutes += ticks / 1800;
  console.log(`${job.run} ${row.minutes} min: ${row.plain.length || row.player.length ? `DIFFERS plain [${row.plain}] player [${row.player}]` : 'the same'}; blind checksum ${blindOk ? "the run's" : row.parted ? 'not reached' : 'NOT the run’s'}; ${row.parted ? `box: ${row.parted}` : 'proven'}; CPU app ${row.kitCpu} s, box ${row.boxCpu} s; app wall ${row.appWall} s`);
}
// A blind checksum is the run's only where the replay got there: a job the box refused parts before it, on both.
const ok = rows.every((r) => !r.plain.length && !r.player.length && (r.blind || r.parted !== null || r.player[0] === 'no blind batch fits'));
const summary = { build: kitBuild, jobs: rows.length, minutes: Math.round(minutes * 10) / 10, held: holding ? heldSeconds : null, same: rows.filter((r) => !r.plain.length && !r.player.length).length, proven: rows.filter((r) => r.parted === null).length, appCpuAMinute: minutes ? Math.round((kitCpu / minutes) * 100) / 100 : null, runtime: electron ? 'electron' : 'node', ok };
if (opt('json')) writeFileSync(opt('json')!, JSON.stringify({ rows, summary }, null, 1));
console.log(`PARITY ${JSON.stringify(summary)}`);
process.exit(ok ? 0 : 1);
