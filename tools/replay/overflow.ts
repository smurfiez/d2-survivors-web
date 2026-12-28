/**
 * The VPS first and Containers its overflow, end to end (HOR-7092; the owner's decision 3, 8 Nov): online runs played
 * headlessly through the game's own online client (onlinePlay.ts) against the Worker's own code in Node
 * (localServer.ts, REPLAY_PLACE 'url,containers'), their replays held, then let go at once to the queue's consumers.
 * The "VPS" is the replay service's image in Docker with few slots (or any service at --vps); Containers is stood in for
 * by the Worker's own Replayer object, its container a replay service playing this checkout. Exits 1 unless:
 *
 * - jobs go to the VPS while it has room, and the rest overflow to Containers, told `full` at once;
 * - every job is judged once: one verdict lands for it, never two, and none is left waiting;
 * - with --kill, the VPS killed while it plays: each job it held (playing or waiting) is its error verdict there,
 *   tried again and played on Containers (the VPS down), not lost and not judged twice; the jobs after it overflow as
 *   down.
 *
 *   node tools/replay/overflow.ts [--runs 6] [--seconds 30] [--consumers 4] [--kill]
 *     [--docker d2s-replay:overflow]   the image to run as the VPS (docker build -t d2s-replay:overflow tools/replay)
 *     [--workers 1] [--queue 0]        the VPS's slots and the jobs it lets wait (REPLAY_WORKERS, REPLAY_QUEUE)
 *     [--vps http://127.0.0.1:8080]    a service already running, in place of --docker (its key REPLAY_KEY's)
 * Needs public/d2 (the extraction) and, with --docker, Docker running.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { clearInterval, setInterval } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { loader } from '../harness/headless/boot.ts';
import { clock } from '../harness/headless/env.ts';
import { encodeBundle, makeBuild, makePack } from './bundle.ts';
import { call as net, json } from './net.ts';
import { playOnline, smokeSession } from './onlinePlay.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const runs = Number(opt('runs', '6'));
const seconds = Number(opt('seconds', '30'));
const consumers = opt('consumers', '4');
const kill = args.includes('--kill');
const image = opt('docker', 'd2s-replay:overflow');
const work = mkdtempSync(join(tmpdir(), 'd2s-replay-overflow-'));
const KEY = process.env.REPLAY_KEY || 'overflow-check-key';
// The VPS's key alone: the Containers stand-in, as a container, has none (its calls carry none), so its process mustn't
// inherit it.
delete process.env.REPLAY_KEY;

const children: ChildProcess[] = [];
let dockerName = '';
const stop = () => {
  children.forEach((c) => c.kill('SIGKILL'));
  if (dockerName) {
    try {
      execFileSync('docker', ['rm', '-f', dockerName], { stdio: 'ignore' });
    } catch {
      // Gone already.
    }
  }
};
process.on('exit', stop);

/** A child process that says its port as a JSON line once it's up; `line` gets its other JSON lines. */
function start(script: string, argv: string[], line: (value: Record<string, unknown>) => void = () => {}): Promise<{ child: ChildProcess; port: number; first: Record<string, unknown> }> {
  const child = spawn(process.execPath, [join(root, script), ...argv], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  children.push(child);
  return new Promise((done, fail) => {
    createInterface({ input: child.stdout! }).on('line', (text) => {
      let value: Record<string, unknown>;
      try {
        value = JSON.parse(text);
      } catch {
        return;
      }
      if (value.listening) done({ child, port: value.listening as number, first: value });
      else line(value);
    });
    child.on('exit', (code) => fail(new Error(`${script} ended (${code}) before it listened`)));
  });
}

// The sim pack of this extraction and this checkout's simulation as build "dev", as staging's buckets would hold them:
// the server hands both to the VPS the first time a job needs them.
const pack = makePack();
const packFile = join(work, 'pack.gz');
writeFileSync(packFile, encodeBundle(pack));
const buildFile = join(work, 'build.gz');
const buildBytes = encodeBundle(makeBuild('dev'));
writeFileSync(buildFile, buildBytes);
/** The name the server hands it to a service under (replayer.ts servedBuild, HOR-7718): "dev.<its etag>". */
const served = `dev.${createHash('md5').update(buildBytes).digest('hex').slice(0, 12)}`;

// The VPS: the image in Docker, few slots, the key; or one already running.
let vps = opt('vps', '');
const workers = opt('workers', '1');
const queueLimit = opt('queue', '0');
if (!vps) {
  dockerName = `d2s-replay-overflow-${process.pid}`;
  execFileSync('docker', ['run', '-d', '--name', dockerName, '-p', '127.0.0.1::8080', '-e', `REPLAY_KEY=${KEY}`, '-e', `REPLAY_WORKERS=${workers}`, '-e', `REPLAY_QUEUE=${queueLimit}`, image], { stdio: 'ignore' });
  const port = execFileSync('docker', ['port', dockerName, '8080/tcp'], { encoding: 'utf8' }).trim().split('\n')[0].split(':').at(-1);
  vps = `http://127.0.0.1:${port}`;
}
for (let i = 0; i < 120; i++) {
  try {
    if ((await fetch(`${vps}/health`)).ok) break;
  } catch {
    // Starting.
  }
  await sleep(500);
}
// net.ts, not fetch: once the page boots, the global timers are its virtual clock's, and a fetch's timeout fires at once.
const vpsHealth = async () => {
  try {
    const answer = await net(`${vps}/health`);
    return answer.status === 200 ? (json(answer) as { running: number; waiting: number; full: boolean }) : null;
  } catch {
    return null;
  }
};
console.log(`VPS: ${dockerName ? `${image} in Docker` : 'given'} at ${vps}, ${JSON.stringify(await vpsHealth())}`);

// Containers, stood in for: a replay service playing this checkout, any number waiting, as a container's.
const containers = await start('tools/replay/service.ts', ['--port', '0', '--data', join(work, 'containers'), '--workers', '1', '--build-root', `dev=${root}`, '--build-root', `${served}=${root}`, '--no-key']);
const containersUrl = `http://127.0.0.1:${containers.port}`;

/** The Worker's line for each replay, as it lands: where it ran and how it was judged. */
interface Landed {
  replay: string;
  place: string;
  passed?: string[];
  judged: string;
  seconds: number;
  error?: string;
  at: number;
}
const landed: Landed[] = [];
const began = Date.now();
const server = await start(
  'tools/replay/localServer.ts',
  ['--port', '0', '--place', 'url,containers', '--replay-url', vps, '--replay-key', KEY, '--containers-url', containersUrl, '--consumers', consumers, '--batch', '1', '--hold', '--sample', 'all', '--pack', packFile, '--pack-id', pack.id, '--build', buildFile, '--build-id', 'dev'],
  (value) => {
    if (typeof value.replay !== 'string') return;
    const one = { ...(value as unknown as Landed), at: (Date.now() - began) / 1000 };
    landed.push(one);
    console.log(`  ${one.at.toFixed(1).padStart(6)} s  ${one.replay.split(':')[2]}  ${one.place.padEnd(10)} ${one.judged.padEnd(7)} ${Number(one.seconds).toFixed(1).padStart(5)} s  ${one.passed ? `passed: ${one.passed.join(', ')}` : ''}${one.error ? `  (${one.error})` : ''}`);
  },
);
const base = `http://127.0.0.1:${server.port}`;
const smokeKey = String(server.first.smokeKey);

/** The server's clock: the page's virtual one from a fixed day, an hour apart a run. */
const DAY = Date.UTC(2026, 10, 8, 12, 0, 0);
let offset = 0;
const headers = () => ({ 'x-d2s-now': String(DAY + offset + clock()) });
const l = await loader(root);
const BUILD_ID: string = (await l.load('/src/game/online/config.ts')).onlineBuild();
const token = await smokeSession(base, smokeKey, BUILD_ID, headers());
const proofOf = async (run: string) => json(await net(`${base}/v1/run/softcore/${run}`, { headers: { 'x-d2s-build': BUILD_ID, authorization: `Bearer ${token}`, 'x-d2s-smoke': smokeKey, ...headers() } }));

// The runs, their replays held.
const CLASSES = ['sorceress', 'barbarian', 'necromancer', 'amazon', 'paladin', 'druid', 'assassin'];
const played: string[] = [];
for (let i = 0; i < runs; i++) {
  offset += 3_600_000;
  const p = await playOnline(l, { base, token, headers }, { cls: CLASSES[i % CLASSES.length], seconds });
  console.log(`played ${CLASSES[i % CLASSES.length]}: run ${p.run} ${p.ended?.reason ?? 'open'}`);
  if (p.run) played.push(p.run);
}

// Let go at once: the consumers take a job each.
const released = Date.now();
const waiting = json(await net(`${base}/local/deliver`, { method: 'POST' })).waiting;
console.log(`${waiting} replays let go to ${consumers} consumers at once; the VPS takes ${workers} at a time and lets ${queueLimit} wait`);
// The VPS's load, read every 100 ms (Node's own timer: the page has put its virtual clock in the global's place): the
// most it played and let wait at once. With --kill, it dies as it first plays.
let peak = { running: 0, waiting: 0 };
let killed = false;
const sampling = setInterval(async () => {
  const h = await vpsHealth();
  if (h && h.running + h.waiting > peak.running + peak.waiting) peak = { running: h.running, waiting: h.waiting };
  if (kill && !killed && h && h.running > 0) {
    killed = true;
    if (dockerName) execFileSync('docker', ['kill', dockerName], { stdio: 'ignore' });
    console.log(`  ${((Date.now() - began) / 1000).toFixed(1).padStart(6)} s  the VPS killed as it plays`);
  }
}, 100);
const until = Date.now() + 15 * 60_000;
let proofs: Record<string, any>[] = [];
for (;;) {
  proofs = await Promise.all(played.map(proofOf));
  const queued = proofs.some((p) => !(p.jobs ?? []).length || (p.jobs ?? []).some((j: { state: string }) => j.state === 'queued'));
  if (!queued || Date.now() > until) break;
  await sleep(500);
}
const took = (Date.now() - released) / 1000;
clearInterval(sampling);

let failed = 0;
const say = (ok: boolean, what: string, detail: string) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${detail}`);
};
const jobs = proofs.flatMap((p) => (p.jobs ?? []) as { id: string; state: string; tries: number; verdict: Record<string, any> | null }[]);
const final = (id: string) => landed.filter((x) => x.replay === id && x.judged !== 'error');
const onVps = landed.filter((x) => x.place === 'url' && x.judged !== 'error');
const overflowed = landed.filter((x) => x.place === 'containers');
say(jobs.length === played.length && jobs.every((j) => j.state === 'done'), 'every replay is done', `${jobs.filter((j) => j.state === 'done').length} of ${jobs.length} jobs for ${played.length} runs, in ${took.toFixed(0)} s`);
say(
  jobs.every((j) => final(j.id).length === 1 && final(j.id)[0].judged !== 'unknown'),
  'each is judged once: one verdict lands, never two',
  jobs.map((j) => `${j.id.split(':')[2]} ${landed.filter((x) => x.replay === j.id).map((x) => `${x.place} ${x.judged}`).join(' then ')}`).join('; '),
);
say(
  jobs.every((j) => j.verdict?.judged?.kind === 'proven'),
  'every clean run is proven',
  jobs.map((j) => { const v = j.verdict; const k = v?.judged?.kind ?? 'none'; return k === 'proven' ? k : `${j.id.split(':')[2]} ${k} on ${v?.place}: act ${v?.judged?.act} tick ${v?.judged?.tick}, ${v?.judged?.why ?? v?.error}`; }).join(', '),
);
if (!kill) {
  say(onVps.length > 0, 'the VPS plays while it has room', `${onVps.length} on the VPS, at most ${peak.running} playing and ${peak.waiting} waiting`);
  say(overflowed.length > 0 && overflowed.every((x) => x.passed?.includes('url full')), 'the rest overflow to Containers, the VPS full', `${overflowed.length} on Containers, passed: ${[...new Set(overflowed.flatMap((x) => x.passed ?? []))].join(', ')}`);
} else {
  // Every job the VPS held as it died (playing or waiting its turn): its error verdict there, then played once more.
  const lost = landed.filter((x) => x.place === 'url' && x.judged === 'error');
  say(killed && lost.length > 0 && lost.every((x) => /partway|broke off/.test(x.error ?? '')), 'each job the VPS held as it died is its error verdict there', lost.map((x) => `${x.replay.split(':')[2]}: ${x.error}`).join('; ') || 'none');
  const again = lost.map((x) => landed.filter((y) => y.replay === x.replay && y.judged !== 'error'));
  say(
    lost.length > 0 && again.every((a) => a.length === 1 && a[0].place === 'containers' && a[0].judged === 'proven'),
    'each, tried again, is played on Containers and judged once',
    again.map((a) => a.map((x) => `${x.replay.split(':')[2]} ${x.place} ${x.judged}, passed: ${x.passed?.join(', ')}`).join('; ') || 'not again').join('; '),
  );
  say(overflowed.some((x) => x.passed?.includes('url down')), 'the jobs after it overflow, the VPS down', `${overflowed.filter((x) => x.passed?.includes('url down')).length} passed it as down`);
}
console.log(failed ? `${failed} failed` : `every replay judged once: ${onVps.length} on the VPS, ${overflowed.length} on Containers`);
rmSync(work, { recursive: true, force: true });
stop();
process.exit(failed ? 1 : 0);
