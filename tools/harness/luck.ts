/**
 * The luck measure (HOR-8158): how many rare and better items an honest Terror run finds a minute, by tier and Magic
 * Find, for the replay service's luck baseline (online/src/replayRules.ts luckBaseline, docs/reference/replay.md).
 *
 * Each run is the depth test's (depth.ts): a class's fixed Terror hero in the ladder's kit (tests/depthHeroes.test.ts),
 * a tier a run, its 10 minutes, kiting with --revives Resurrects, seeded and pinned, in Node. Her Charsi's Magic Find
 * ranks are taken off and ?mf adds the rest, so her Magic Find as the server reads it (her gear's, then ?mf as if worn)
 * is each --mf value (her gear's alone when it's more). What fell in the tier is counted: every floor item, rare and
 * better apart (luckRows.ts luckRowOf), what an honest player could pick up at most.
 *
 * Usage:
 *   node tools/harness/luck.ts [--tiers 1,50,150,300] [--mf 0,300,600] [--seeds 2] [--builds javazon,blizzard,...]
 *     [--classes amazon,...] [--power 1] [--god] [--uber matron|sands|furnace|tristram] [--revives 99] [--workers 3] [--out dir] [--fresh]
 *   node tools/harness/luck.ts --report [--out dir]     the report of what --out holds, playing nothing
 * --power N makes monsters take N times her damage (HOR-993's knob), a stronger player, so a tier her kit can't clear is
 * played whole: a tier's monsters are counted, so what it drops in all doesn't hang on how fast she kills.
 * --god plays it in god mode (?god: monsters' blows do nothing), so the deepest tiers' waves all come and fall.
 * --uber plays every run in that uber's tier (depth.ts's, HOR-6202).
 * --builds defaults to each class's first archetype of the ladder (ladder.ts ARCHETYPES). --out defaults to
 * tools/harness/reports/luck-<commit>; each run goes in runs/, the rows in luck.json. A run already there that didn't
 * error is kept unless --fresh.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { tierAct } from './checkRows.ts';
import { atTier, HARNESS_BUILD, UBER_ARMS, type UberArm } from './depthRows.ts';
import { luckRowOf, withoutMagicFindRanks, type LuckRow } from './luckRows.ts';
import { children, NodeWorker } from './headless/pool.ts';
import type { Job, Settings } from './job.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const list = (name: string, fallback: string) => opt(name, fallback).split(',').filter(Boolean);
const root = fileURLToPath(new URL('../..', import.meta.url));
const stamp = sourceStamp(root);
const out = resolve(opt('out', join(root, 'tools/harness/reports', `luck-${stamp.commit}`)));
const tiers = list('tiers', '1,50,150,300').map(Number);
const mfs = list('mf', '0,300,600').map(Number);
const seeds = Math.max(1, Number(opt('seeds', '2')));
const revives = Math.max(0, Number(opt('revives', '99')));
const workers = Math.max(1, Number(opt('workers', '3')));
const classes = list('classes', '');
const only = list('builds', '');
// --power N (HOR-993's knob): monsters take N times her damage, a stronger player's kit, so a deep tier is cleared whole.
const power = Math.max(1, Number(opt('power', '1')) || 1);
// --uber (depth.ts's): every run in that uber's tier instead of an act's.
const uber = opt('uber', '') as UberArm | '';
if (uber && !UBER_ARMS.includes(uber)) throw new Error(`--uber: ${uber} is not one of ${UBER_ARMS.join(', ')}`);
// --god (the matrix's god mode, ?god): monsters' blows do nothing, so a deep tier's waves all come and fall.
const god = flag('god');
const tag = `${power !== 1 ? `-pow${power}` : ''}${god ? '-god' : ''}${uber ? `-uber-${uber}` : ''}`;

const heroesDir = join(out, 'heroes');
const runFile = (id: string, tier: number, mf: number, seed: number) => join(out, 'runs', `${id}-t${tier}-mf${mf}${tag}-seed${seed}.json`);

/** The heroes, made as the depth test's (tests/depthHeroes.test.ts), with what their gear gives of Magic Find. */
function makeHeroes() {
  if (existsSync(join(heroesDir, 'heroes.json')) && !flag('fresh')) return;
  const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [vitest, 'run', 'tests/depthHeroes.test.ts', '--maxWorkers', '1', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, DEPTH_HEROES_OUT: heroesDir, DEPTH_LEVEL: '99' } });
  if (r.status !== 0 || !existsSync(join(heroesDir, 'heroes.json'))) throw new Error(`the heroes weren't made (vitest exit ${r.status})`);
}

/** The builds played: --builds', else each class's first archetype (the heroes' files are in the ladder's order). */
function builds() {
  const made = JSON.parse(readFileSync(join(heroesDir, 'heroes.json'), 'utf8')) as { kits: Record<string, unknown>; gearMagicFind: Record<string, number> };
  const seen = new Set<string>();
  const out: { id: string; cls: string; archetype: string; gear: number; data: CheckpointFile }[] = [];
  for (const id of Object.keys(made.kits)) {
    const data = JSON.parse(readFileSync(join(heroesDir, `${id}.json`), 'utf8')) as CheckpointFile;
    const cls = data.meta.cls as string;
    const archetype = data.meta.build as string;
    if (classes.length && !classes.includes(cls)) continue;
    if (only.length ? !only.includes(archetype) && !only.includes(`${cls}:${archetype}`) : seen.has(cls)) continue;
    seen.add(cls);
    out.push({ id, cls, archetype, gear: made.gearMagicFind[id] ?? 0, data });
  }
  return out;
}

interface Task {
  build: ReturnType<typeof builds>[number];
  tier: number;
  mf: number;
  seed: number;
}

/** Her Magic Find as the server reads it in a task: the --mf asked, or her gear's when that's more. */
const readMagicFind = (t: Task) => Math.max(t.mf, t.build.gear);

function runOf(t: Task): { job: Job; settings: Settings } {
  const add = readMagicFind(t) - t.build.gear;
  const settings: Settings = {
    minutes: 12,
    timeout: 10,
    cow: false,
    continueRun: 0,
    savedStarts: 0,
    equip: false,
    afkFrom: 0,
    bare: false,
    carryKit: '',
    replay: '',
    seed: t.seed,
    trace: 0,
    traceDetail: null,
    pinMath: true,
    fromSave: { point: 'terror', climb: false },
    revives,
    ...(add > 0 && { mf: add }),
    ...(power !== 1 && { power }),
    saveTo: '',
    stamp,
  };
  const file = atTier(t.build.data, t.build.cls, t.tier, tierAct(t.seed), uber || undefined);
  const data = { ...file, checkpoint: withoutMagicFindRanks(file.checkpoint) };
  const plan = HARNESS_BUILD[t.build.archetype] ?? t.build.archetype;
  const job: Job = { id: `luck-${t.build.id}-t${t.tier}-mf${t.mf}${tag}-seed${t.seed}`, cls: t.build.cls, build: plan, mode: god ? 'god' : 'kite', difficulty: 'normal', run: t.seed, saveAs: plan, saved: { file: join(heroesDir, `${t.build.id}.json`), data, notes: [] } };
  return { job, settings };
}

async function play() {
  mkdirSync(join(out, 'runs'), { recursive: true });
  makeHeroes();
  const queue: Task[] = [];
  for (const tier of [...tiers].sort((a, b) => b - a)) for (const build of builds()) for (const mf of mfs) for (let seed = 1; seed <= seeds; seed++) queue.push({ build, tier, mf, seed });
  const todo = queue.filter((t) => {
    const file = runFile(t.build.id, t.tier, t.mf, t.seed);
    if (flag('fresh') || !existsSync(file)) return true;
    try {
      return !!JSON.parse(readFileSync(file, 'utf8')).error;
    } catch {
      return true;
    }
  });
  console.error(`[luck] ${queue.length} runs, ${todo.length} to play on ${workers} workers (${stamp.commit}) -> ${out}`);
  const started = Date.now();
  const worker = async () => {
    const node = new NodeWorker({ root, maxMemory: 4096, runsPerProcess: 8, timeout: 10 });
    while (todo.length) {
      const t = todo.shift()!;
      const { job, settings } = runOf(t);
      let record: any = await node.play(job, settings);
      if (record.error) record = { ...(await node.play(job, settings)), firstError: record.error };
      record.source = { ...stamp, playedAt: new Date().toISOString() };
      record.luck = { cls: t.build.cls, archetype: t.build.archetype, tier: t.tier, seed: t.seed, magicFind: readMagicFind(t), power, ...(god && { god }), ...(uber && { uber }) };
      writeFileSync(runFile(t.build.id, t.tier, t.mf, t.seed), JSON.stringify(record));
      const row = luckRowOf(record.luck, record);
      const minutes = Math.round((Date.now() - started) / 6000) / 10;
      console.error(`[luck] ${job.id}: ${row.error ? `ERROR ${row.error}` : `${row.rare} rare+ of ${row.items} in ${row.minutes.toFixed(1)} min (${(row.rare / Math.max(row.minutes, 1 / 60)).toFixed(2)}/min), ${row.outcome}`} (${record.realSeconds}s; ${todo.length} left, ${minutes} min)`);
    }
  };
  const stop = () => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(130);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await Promise.all(Array.from({ length: Math.min(workers, todo.length) }, worker));
  for (const child of children) child.kill('SIGTERM');
}

/** Every run --out holds, as rows. */
function collect(): LuckRow[] {
  const dir = join(out, 'runs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')))
    .filter((r) => r.luck)
    .map((r) => luckRowOf(r.luck, r));
}

if (!flag('report')) await play();
const rows = collect();
writeFileSync(join(out, 'luck.json'), JSON.stringify({ commit: stamp.commit, made: new Date().toISOString(), rows }, null, 1));
console.log(`[luck] ${rows.length} runs -> ${join(out, 'luck.json')}`);
