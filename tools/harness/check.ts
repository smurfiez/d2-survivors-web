/**
 * The balance check (HOR-2673, npm run balance:check): what a release needs to know about balance, in minutes on the
 * Mac, in place of the balance gate (HOR-2215), which replayed careers and the merge base for 40 minutes to an hour and
 * failed on live itself.
 *
 * It plays, in Node, every class from the same fixed heroes (tools/harness/heroes/: a career's save as Hell first starts
 * and as Hell's Baal fell, made once by --heroes) on fixed seeds, the arms of checkRows.ts CHECK_ARMS: a new hero's first
 * minutes, Hell, Terror tiers 1 and 25, and standing still in Hell and tier 1. Beside them the archetype ladder's arena
 * (tools/balance/ladder.ts) at Hell and Terror 4: every build's kills and boss damage, exact. Each number is set against
 * the baseline (tools/harness/heroes/baseline.json), the same check played on the live build, so nothing is replayed.
 *
 * FAIL is what's broken (checkRows.ts judge): a run that errors or sticks, a class that never clears tier 1, a new hero
 * who can't play, a build whose damage is gone. What moved past its band is listed for the owner, never a FAIL.
 *
 * Usage:
 *   node tools/harness/check.ts [--workers 3] [--max-load 16] [--classes a,b] [--out dir]
 *   node tools/harness/check.ts --report [--out dir]            judge what --out holds again, playing nothing
 *   node tools/harness/check.ts --save-baseline <build> [--report]
 *                                                                this check (or --out's) as the live build's baseline
 *   node tools/harness/check.ts --heroes [--classes a,b]        new fixed heroes: a career a class (matrix.ts --career)
 *   --seed-from N plays seeds N and on instead of 1 and on: the same code's scatter, for the bands (checkRows.ts MOVE).
 * --out defaults to tools/harness/reports/check-<commit>; its report is check.md, its numbers check.json.
 */
import { execSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { BUILDS, playedClasses } from './builds.ts';
import { checkpointName, sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { ARENA_STAGES, CHECK_ARMS, heroesHash, judge, report, rowOf, summarize, tierAct, type ArenaRow, type CheckArm, type CheckRow, type CheckSummary, type GuardRow } from './checkRows.ts';
import { atTier } from './depthRows.ts';
import { children, NodeWorker } from './headless/pool.ts';
import { modPlanFor } from './modPlan.ts';
import type { Job, Settings } from './job.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const root = fileURLToPath(new URL('../..', import.meta.url));
const HEROES = join(root, 'tools/harness/heroes');
const BASELINE = join(HEROES, 'baseline.json');
const stamp = sourceStamp(root);
const out = resolve(opt('out', join(root, 'tools/harness/reports', `check-${stamp.commit}`)));
const workers = Math.max(1, Number(opt('workers', '3')));
const maxLoad = Number(opt('max-load', '16'));
const classes = opt('classes', '') ? opt('classes', '').split(',') : playedClasses();
// --seed-from N: every run's seed moved on by N (and the tier's act with it), for the scatter of the same code (the bands, checkRows.ts MOVE).
const seedFrom = Math.max(1, Number(opt('seed-from', '1')));
/**
 * The build each class plays (builds.ts): what the live boards' players play (HOR-4794, docs/balance/2026-10-30-boards-heroes.md).
 * The bot's own plan ('smart') already holds and maxes the Amazon's, the Necromancer's and the Sorceress's; the others
 * play the boards' build, its bases maxed again beside their evolutions as players do (picker.ts Plan.again).
 */
const CHECK_BUILDS: Record<string, string> = { assassin: 'boards', barbarian: 'boards', druid: 'boards', paladin: 'boards' };
const buildOf = (cls: string) => CHECK_BUILDS[cls] ?? 'smart';
const heroFile = (cls: string, point: 'hell' | 'terror') => join(HEROES, `${cls}-${point}.json`);

if (flag('heroes')) {
  makeHeroes();
  process.exit(0);
}

/**
 * New fixed heroes: one career a class, in its CHECK_BUILDS build, from Normal's Act I to Hell's Baal (matrix.ts --career, seed 1), its saves as Hell
 * first starts and as Hell's Baal fell; a god-mode career's where the kiting one never killed Hell's Baal. Heroes change
 * only on purpose (a new class, a save the game no longer loads): every baseline after has to be played on them again.
 */
function makeHeroes() {
  const matrix = (extra: string[], only: string[]) =>
    spawnSync(process.execPath, [join(root, 'tools/harness/matrix.ts'), '--classes', only.join(','), '--builds', only.map((cls) => `${cls}:${buildOf(cls)}`).join(','), '--difficulties', 'normal', '--equip', '--career', '--minutes', '240', '--career-deaths', '3', '--runs', '1', '--seed', '1', '--pin-math', '--workers', String(workers), '--max-load', String(maxLoad), '--out', join(out, 'careers'), ...extra], { stdio: 'inherit' });
  const saved = (cls: string, mode: string, point: 'hell' | 'terror') => join(root, 'tools/harness/reports/checkpoints', stamp.commit, checkpointName({ cls, build: `${buildOf(cls)}+equip`, mode, difficulty: 'career', act: point, run: 1 }));
  matrix(['--modes', 'kite'], classes);
  const god = classes.filter((cls) => !existsSync(saved(cls, 'kite', 'terror')));
  if (god.length) matrix(['--modes', 'god'], god);
  mkdirSync(HEROES, { recursive: true });
  const manifest = existsSync(join(HEROES, 'heroes.json')) ? JSON.parse(readFileSync(join(HEROES, 'heroes.json'), 'utf8')) : { classes: {} };
  for (const cls of classes) {
    const mode = god.includes(cls) ? 'god' : 'kite';
    if (!existsSync(saved(cls, mode, 'hell')) || !existsSync(saved(cls, mode, 'terror'))) {
      console.error(`[check] ${cls}: no ${mode} career reached Hell's Baal; its heroes are unchanged`);
      continue;
    }
    for (const point of ['hell', 'terror'] as const) copyFileSync(saved(cls, mode, point), heroFile(cls, point));
    manifest.classes[cls] = { build: buildOf(cls), mode, commit: stamp.commit, made: new Date().toISOString() };
    console.error(`[check] ${cls}: heroes from a ${mode} career on ${stamp.commit}`);
  }
  writeFileSync(join(HEROES, 'heroes.json'), JSON.stringify(manifest, null, 1) + '\n');
  console.error(`[check] heroes ${heroesHash(HEROES)}: save a new baseline on the live build (--save-baseline <build>)`);
}

interface Task {
  arm?: CheckArm;
  cls?: string;
  seed?: number;
  stage?: string;
  /** Real seconds it takes, about: the longest start first. */
  weight: number;
}

function tasks(): Task[] {
  const list: Task[] = ARENA_STAGES.map((stage) => ({ stage, weight: 60 }));
  const weight: Record<string, number> = { tier25: 45, hell: 20, tier1: 20, 'still-hell': 8, 'still-tier1': 8, start: 6 };
  for (const arm of CHECK_ARMS) for (const cls of classes) for (let seed = 1; seed <= arm.seeds; seed++) list.push({ arm, cls, seed, weight: weight[arm.id] });
  return list.sort((a, b) => b.weight - a.weight);
}

const modPlan = modPlanFor(root, 0);
const runFile = (arm: string, cls: string, seed: number) => join(out, 'runs', `${arm}-${cls}-seed${seed}.json`);

/** A bot run's job and settings: the fixed hero (or a new one), the arm's minutes and tier, the seed, pinned. */
function runOf(arm: CheckArm, cls: string, seed: number): { job: Job; settings: Settings } | { missing: string } {
  const settings: Settings = {
    minutes: arm.minutes,
    timeout: 10,
    cow: false,
    continueRun: 0,
    savedStarts: 0,
    equip: true,
    afkFrom: arm.afk ? 1 : 0,
    bare: false,
    carryKit: '',
    replay: '',
    seed: seedFrom,
    trace: 0,
    traceDetail: null,
    pinMath: true,
    ...(arm.from !== 'fresh' && { fromSave: { point: arm.from, climb: false } }),
    saveTo: '',
    stamp,
  };
  const job: Job = { id: `${arm.id}-${cls}-seed${seed}`, cls, build: buildOf(cls), mode: 'kite', difficulty: 'normal', run: seed, saveAs: `${buildOf(cls)}+equip` };
  if (arm.from === 'fresh') return { job, settings };
  const file = heroFile(cls, arm.from);
  if (!existsSync(file)) return { missing: `${cls} has no ${arm.from} hero (tools/harness/heroes): npm run balance:check -- --heroes --classes ${cls}` };
  let data = JSON.parse(readFileSync(file, 'utf8')) as CheckpointFile;
  // Her save opening the arm's tier alone, in the act the seed plays.
  if (arm.from === 'terror') data = atTier(data, cls, arm.tier!, tierAct(seed + seedFrom - 1));
  return { job: { ...job, saved: { file, data, notes: [] }, mods: modPlan }, settings };
}

/** One arena stage in a Vitest process of its own (tests/checkArenaRun.test.ts), as the ladder plays a stage. */
async function arena(stage: string): Promise<{ arena: ArenaRow[]; guard: GuardRow[] } | string> {
  const file = join(out, `arena-${stage}.json`);
  const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
  const child = spawn(process.execPath, [vitest, 'run', 'tests/checkArenaRun.test.ts', '--maxWorkers', '1', '--reporter=dot'], { cwd: root, stdio: 'ignore', env: { ...process.env, CHECK_ARENA_STAGE: stage, CHECK_ARENA_OUT: file } });
  children.add(child);
  const code = await new Promise<number | null>((done) => child.on('exit', done));
  children.delete(child);
  if (code !== 0 || !existsSync(file)) return `the arena at ${stage} failed (exit ${code}): npx vitest run tests/checkArenaRun.test.ts with CHECK_ARENA_STAGE=${stage} CHECK_ARENA_OUT=<file> says why`;
  return JSON.parse(readFileSync(file, 'utf8'));
}

async function play() {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'runs'), { recursive: true });
  const queue = tasks();
  const total = queue.length;
  const errors: string[] = [];
  console.error(`[check] ${total} tasks (${ARENA_STAGES.length} arena stages, ${total - ARENA_STAGES.length} runs) on ${workers} workers, ${stamp.commit}, heroes ${heroesHash(HEROES)} -> ${out}`);
  const worker = async () => {
    const node = new NodeWorker({ root, maxMemory: 4096, runsPerProcess: 8, timeout: 10 });
    while (queue.length) {
      const task = queue.shift()!;
      for (let waited = 0; loadavg()[0] > maxLoad && waited < 600; waited += 10) await sleep(10_000);
      if (task.stage) {
        const rows = await arena(task.stage);
        if (typeof rows === 'string') errors.push(rows);
        console.error(`[check] arena ${task.stage}: ${typeof rows === 'string' ? `ERROR ${rows}` : `${rows.arena.length} builds, ${rows.guard.length} guard rows`} (${queue.length} left)`);
        continue;
      }
      const { arm, cls, seed } = task as Required<Task>;
      const run = runOf(arm, cls, seed);
      let record: any = 'missing' in run ? { id: `${arm.id}-${cls}-seed${seed}`, cls, error: run.missing, missing: true } : await node.play(run.job, run.settings);
      // An errored run plays once more: the game repeats a seed to the bit, so its own bug errors again, where the
      // harness's flakes (a worker's first boot, a killed process) don't. The first error stays in the record.
      if (record.error && !record.missing && !('missing' in run)) {
        console.error(`[check] ${arm.id} ${cls} seed ${seed}: ERROR ${String(record.error).split('\n')[0]}; playing it again`);
        record = { ...(await node.play(run.job, run.settings)), firstError: record.error };
      }
      writeFileSync(runFile(arm.id, cls, seed), JSON.stringify(record));
      const row = 'missing' in run ? null : rowOf(arm, seed, record as any);
      console.error(`[check] ${arm.id} ${cls} seed ${seed}: ${row ? (row.error ? `ERROR ${row.error}` : `${row.reason}, ${Math.round(row.seconds)} s, level ${row.level}, ${row.kills} kills${row.cleared !== undefined ? `, ${row.cleared ? 'cleared' : 'not cleared'}` : ''}`) : 'missing' in run ? run.missing : ''} (${queue.length} left)`);
    }
  };
  const stop = () => {
    for (const child of children) child.kill('SIGKILL');
    process.exit(130);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  await Promise.all(Array.from({ length: workers }, worker));
  for (const child of children) child.kill('SIGTERM');
  return errors;
}

/** What --out holds: each run's row (a class with no hero has none, but a note) and the arena's rows. */
function collect() {
  const rows: CheckRow[] = [];
  const missing: string[] = [];
  for (const arm of CHECK_ARMS) {
    for (const cls of classes) {
      for (let seed = 1; seed <= arm.seeds; seed++) {
        const file = runFile(arm.id, cls, seed);
        if (!existsSync(file)) continue;
        const record = JSON.parse(readFileSync(file, 'utf8'));
        if (record.missing) missing.push(record.error);
        else rows.push(rowOf(arm, seed, record));
      }
    }
  }
  const played = ARENA_STAGES.flatMap((stage) => (existsSync(join(out, `arena-${stage}.json`)) ? [JSON.parse(readFileSync(join(out, `arena-${stage}.json`), 'utf8')) as { arena: ArenaRow[]; guard: GuardRow[] }] : []));
  return { rows, arena: played.flatMap((p) => p.arena), guard: played.flatMap((p) => p.guard), missing: [...new Set(missing)] };
}

const started = Date.now();
const codeAtStart = execSync('git status --porcelain --untracked-files=no -- src tools/harness', { cwd: root, encoding: 'utf8' }).trim();
const arenaErrors = flag('report') ? [] : await play();
const minutes = flag('report') && existsSync(join(out, 'check.json')) ? JSON.parse(readFileSync(join(out, 'check.json'), 'utf8')).minutes : Math.round((Date.now() - started) / 6000) / 10;
const { rows, arena: arenaRows, guard, missing } = collect();
const summary = summarize(rows, arenaRows, { commit: stamp.commit, made: new Date().toISOString(), heroes: heroesHash(HEROES) }, guard);
const base: CheckSummary | null = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : null;
const findings = [
  ...arenaErrors.map((text) => ({ kind: 'BROKEN' as const, text })),
  ...judge(summary, rows, base),
  ...missing.map((text) => ({ kind: 'NOTE' as const, text })),
  ...(codeAtStart ? [{ kind: 'NOTE' as const, text: `played with uncommitted changes to src or tools/harness: ${codeAtStart.replace(/\s+/g, ' ')}` }] : []),
];
const md = report(summary, findings, base, minutes);
writeFileSync(join(out, 'check.json'), JSON.stringify({ ...summary, minutes, rows, findings }, null, 1));
writeFileSync(join(out, 'check.md'), md + '\n');
console.log(md);
if (flag('save-baseline')) {
  const build = opt('save-baseline', '');
  if (!build) throw new Error('--save-baseline <build>: the live build this check stands for');
  if (findings.some((f) => f.kind === 'BROKEN')) throw new Error('a check that FAILs is no baseline');
  writeFileSync(BASELINE, JSON.stringify({ ...summary, build }, null, 1) + '\n');
  console.error(`[check] the baseline is now ${build} (${stamp.commit}): ${BASELINE}`);
}
process.exit(findings.some((f) => f.kind === 'BROKEN') ? 1 : 0);
