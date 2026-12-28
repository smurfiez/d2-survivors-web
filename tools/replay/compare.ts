/**
 * Two replay services set against each other on the same jobs (HOR-8299): the replay box and the owner's PC must give
 * every job the same verdict (every act agreed or parted at the same tick, the same items, gold and experience), or the
 * PC can't prove runs. Each job is handed to both by collect (`x-d2s-async`, as the Worker hands the PC every job) under
 * an id of its own (`<id>.cmp<time>`, so a job the box holds for the Worker is never played over), its verdict asked
 * for every few seconds, and the two set side by side without what changes from one play to the next (bench.ts
 * `verdictOf`: timings, memory). Exits 1 unless every job played on both is the same.
 *
 *   REPLAY_KEY_A=... REPLAY_KEY_B=... node tools/replay/compare.ts <job.json | folder of *-job.json>...
 *     --a https://replay.d2survivors.example --b https://replay-pc.d2survivors.example [--files <dir>] [--json out.json]
 *
 * - The keys from the environment alone, never the command line (the box's ONLINE_<ENV>_REPLAY_KEY, the PC's
 *   ONLINE_<ENV>_REPLAY_KEY_PC in .env.deploy).
 * - A job whose build or sim pack a service doesn't hold yet (its /health's `builds`, `packs`) is handed them from
 *   `--files` (R2's objects as they are: `<build>.sim.gz`, `<data hash>.pack.gz`, what the Worker hands a service), or
 *   skipped, said so.
 * - One job at a time on each: it takes a slot of the live box's while it plays, so run it while the box is quiet.
 *
 * The jobs: kept jobs (check.ts with D2S_KEEP_JOBS, benchmark.ts's `~/.d2s-bench/jobs`: our bots' runs on staging's
 * build), played on the build their `build` names.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ReplayJob, ReplayVerdict } from '../../online/src/replayJob.ts';
import { verdictOf } from './bench.ts';

/** How two verdicts of one job differ: the fields whose values aren't the same, or none. */
export function verdictsDiffer(a: ReplayVerdict, b: ReplayVerdict): string[] {
  const x = verdictOf({ ...a, id: '' }) as Record<string, unknown>;
  const y = verdictOf({ ...b, id: '' }) as Record<string, unknown>;
  // Where it was played and on what are the Worker's notes, never the replay's.
  const notes = new Set(['place', 'passed', 'simulation', 'simulationKey']);
  const keys = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !notes.has(k)).sort();
  return keys.filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
}

type Service = { name: string; base: string; key: string };

async function call(s: Service, path: string, init: RequestInit = {}) {
  return fetch(`${s.base.replace(/\/$/, '')}${path}`, { ...init, headers: { authorization: `Bearer ${s.key}`, ...(init.headers as Record<string, string> | undefined) }, signal: AbortSignal.timeout(90_000) });
}

/** The build and sim pack the job needs, handed over where the service hasn't them: why not, where it can't. */
async function supplied(s: Service, job: ReplayJob, files: string | null): Promise<string | null> {
  const health = (await (await call(s, '/health')).json()) as { packs: string[]; builds: string[] };
  const needs = [
    { has: health.packs.includes(job.data), file: `${job.data}.pack.gz`, path: `/packs/${job.data}` },
    { has: health.builds.includes(job.build), file: `${job.build}.sim.gz`, path: `/builds/${job.build}` },
  ];
  for (const need of needs) {
    if (need.has) continue;
    const file = files ? join(files, need.file) : null;
    if (!file || !existsSync(file)) return `${s.name} holds no ${need.file.replace(/\.gz$/, '')} and --files hasn't it`;
    const put = await call(s, need.path, { method: 'PUT', body: readFileSync(file) });
    if (!put.ok) return `${s.name} didn't take ${need.file} (${put.status})`;
  }
  return null;
}

/** The job played on `s` by collect, its verdict once played. */
async function played(s: Service, job: ReplayJob): Promise<ReplayVerdict> {
  const taken = await call(s, '/replay', { method: 'POST', body: JSON.stringify(job), headers: { 'content-type': 'application/json', 'x-d2s-async': '1' } });
  if (taken.status !== 202) throw new Error(`${s.name} answered ${taken.status}: ${(await taken.text()).slice(0, 200)}`);
  const until = Date.now() + (job.timeout ?? 600_000) + 300_000;
  while (Date.now() < until) {
    await new Promise((done) => setTimeout(done, 5_000));
    const answer = await call(s, `/replay/${encodeURIComponent(job.id)}`);
    if (answer.status === 200) return (await answer.json()) as ReplayVerdict;
    if (answer.status !== 202) throw new Error(`${s.name} answered ${answer.status} for ${job.id}`);
  }
  throw new Error(`${s.name} never played ${job.id}`);
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? (args[i + 1] ?? null) : null;
  };
  const a = opt('a');
  const b = opt('b');
  const keyA = process.env.REPLAY_KEY_A;
  const keyB = process.env.REPLAY_KEY_B;
  if (!a || !b || !keyA || !keyB) throw new Error('compare.ts needs --a <url> --b <url>, and REPLAY_KEY_A and REPLAY_KEY_B in the environment.');
  const valued = new Set(['a', 'b', 'files', 'json']);
  const paths = args.filter((x, i) => !x.startsWith('--') && !valued.has(args[i - 1]?.replace(/^--/, '') ?? ''));
  const jobs = paths.flatMap((p) => (statSync(p).isDirectory() ? readdirSync(p).filter((f) => f.endsWith('-job.json')).sort().map((f) => join(p, f)) : [p]));
  if (!jobs.length) throw new Error('No jobs: name job files or folders of *-job.json.');
  const services: Service[] = [
    { name: 'a', base: a, key: keyA },
    { name: 'b', base: b, key: keyB },
  ];
  const results: { job: string; same?: boolean; differ?: string[]; skipped?: string; a?: ReplayVerdict; b?: ReplayVerdict }[] = [];
  const stamp = Date.now().toString(36);
  for (const file of jobs) {
    const kept = JSON.parse(readFileSync(file, 'utf8')) as ReplayJob;
    const job = { ...kept, id: `${kept.id}.cmp${stamp}`.replace(/[^A-Za-z0-9._:-]/g, '_') };
    let skipped: string | null = null;
    for (const s of services) skipped ??= await supplied(s, job, opt('files'));
    if (skipped) {
      console.log(`skip ${kept.id}: ${skipped}`);
      results.push({ job: kept.id, skipped });
      continue;
    }
    // Both at once: each its own service's slot.
    const [va, vb] = await Promise.all(services.map((s) => played(s, job)));
    const differ = verdictsDiffer(va, vb);
    const same = differ.length === 0 && !va.error && !vb.error;
    console.log(`${same ? 'same' : 'DIFF'} ${kept.id}: a ${va.error ?? (va.parted ? `parted act ${va.parted.act} tick ${va.parted.tick}` : `agreed ${va.agreed.join(',')}`)} in ${va.seconds} s, b in ${vb.seconds} s${differ.length ? `; differ in ${differ.join(', ')}` : ''}${va.error || vb.error ? `; error: ${va.error ?? vb.error}` : ''}`);
    results.push({ job: kept.id, same, differ, a: va, b: vb });
  }
  const json = opt('json');
  if (json) writeFileSync(json, JSON.stringify(results, null, 1));
  const played_ = results.filter((r) => !r.skipped);
  const same = played_.filter((r) => r.same).length;
  console.log(`COMPARE ${JSON.stringify({ jobs: results.length, played: played_.length, same, skipped: results.length - played_.length })}`);
  process.exit(played_.length > 0 && same === played_.length ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
