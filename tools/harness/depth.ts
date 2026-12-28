/**
 * The depth test (HOR-4942): how deep each build of the archetype ladder (tools/balance/ladder.ts ARCHETYPES) gets in
 * Terror, and how fast it kills on the way. Its runs are "off", named for the 30 Oct baseline's way without Terror's
 * class shares: the shares are gone (HOR-4942), so every run is the game itself, and a report's "on" rows are older
 * runs' with them.
 *
 * Each build plays from its class's fixed Terror hero (tools/harness/heroes/, the balance check's) dressed as the
 * ladder holds it, one fixed kit for every class (depthRows.ts depthHero, made through Vitest: tests/depthHeroes.test.ts),
 * at tiers 10, 30, 60, 100, 150 and 200, a tier a run (its only offer, Act I, III or V by seed), in Node, seeded and
 * pinned, the bot kiting as the matrix's does with the plan of its harness build (builds.ts). She starts with
 * --revives Resurrects, so a death goes on to the next and is counted: each run reads its time to clear, its deaths,
 * the first one's second and what dealt each killing blow (the probe's deaths), its kills a minute and what she took.
 *
 * Why not matrix.ts --terror or the arena alone: the matrix's tier runs start as a career's hero in a harness build,
 * with the gear she found, where this asks for the ladder's builds in one kit; the arena (the ladder) has no bot and no
 * monster that strikes back, so no deaths. This is the balance check's start (its heroes, atTier, its Node workers) with
 * the ladder's builds and kit on the hero.
 *
 * Usage:
 *   node tools/harness/depth.ts [--tiers 10,30,60,100,150,200] [--seeds 3] [--builds zealot,frenzy]
 *     [--classes paladin,barbarian] [--level 99] [--revives 99] [--workers 3] [--max-load 16] [--out dir] [--fresh]
 *     [--variant cb] [--wade off]
 *   node tools/harness/depth.ts --report [--out dir]     the report of what --out holds, playing nothing
 * --variant plays every build with one change (depthRows.ts VARIANTS: a unique added to the kit, a skill or passive
 * dropped, a Hellfire Torch), to find what carries a build deep; its default --out is depth-<commit>-<variant>.
 * --uber matron|sands|furnace|tristram (HOR-6202) plays every run in that uber's tier instead of an act's; its default
 * --out ends -uber-<name>.
 * --acts 0,1,2,3,4 plays seed N in that list's act, (N - 1) modulo its length (HOR-8320), each record keeping it:
 * --acts 0,1,2,3,4 --seeds 10 plays every act twice. node tools/harness/act-parity.ts <out> reads them act by act.
 * --merc rogue (or desert:jab,holyFreeze, as matrix.ts's) plays every run with that hireling fighting for her; its
 * default --out ends -merc-<it>. Without it she fights alone, as every run before HOR-6202's Furnace did.
 * --merc-gear endgame (HOR-8680), with --merc: he wears the Terror tiers' uniques, the Desert Mercenary Infinity
 * (classArena.ts mercEndgame), hired so in each hero's save; its default --out ends -endgame. Without it he comes bare.
 * --arena also plays every build in the arena at T10/30/60 (tests/depthArenaRun.test.ts: exact, no bot, as tier runs),
 * into arena.json, and the scorecard sets its kills beside the bot's (HOR-5084): the bot kites, and underrates a build
 * that pays a hero who stands. --report reads an arena.json already there.
 * The melee weapon builds wade into the pack while their life holds (HOR-5084, builds.ts BuildDef.wade); --wade off
 * plays them at the weapon's tip as the matrix's bot does (the 30 Oct baseline's play).
 * --out defaults to tools/harness/reports/depth-<commit>; its report is depth.md, its numbers depth.json, each run in
 * runs/. A run already there that didn't error is kept unless --fresh (an interrupted test goes on where it stopped).
 */
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { sourceStamp, type CheckpointFile } from './checkpoints.ts';
import { tierAct } from './checkRows.ts';
import { atTier, DEPTH_TIERS, depthReport, depthRowOf, HARNESS_BUILD, summarizeDepth, UBER_ARMS, VARIANTS, type DepthRow, type Way, type ArenaRow, type UberArm } from './depthRows.ts';
import { children, NodeWorker } from './headless/pool.ts';
import type { Job, Settings } from './job.ts';
import { readMercSpec } from '../../src/game/hire.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const list = (name: string, fallback: string) => opt(name, fallback).split(',').filter(Boolean);
const root = fileURLToPath(new URL('../..', import.meta.url));
const stamp = sourceStamp(root);
const variant = opt('variant', '');
if (variant && !VARIANTS[variant]) throw new Error(`--variant: ${variant} is not one of ${Object.keys(VARIANTS).join(', ')}`);
// --craft plays each run as Tools of the Trade's (HOR-8111) from Charsi's menu, her hero having cleared the tier below
// --tiers' (101 opens it), the best card taken each pick; --craft-leave N leaves for The Smith after N picks. Each run
// keeps the craft's log (record.craft: its waves' starts and ends, the smiths' coming, the win or the loss).
const craft = flag('craft');
const craftLeave = opt('craft-leave', '') === '' ? undefined : Number(opt('craft-leave', ''));
// --power N plays every run with monsters taking N times the damage (?power, HOR-993): a faster-killing hero.
const power = Number(opt('power', '1')) || 1;
// --craft-step N measures the waves N tiers apart (craftRun.ts WAVE_STEP's draft).
const craftStep = opt('craft-step', '') === '' ? undefined : Number(opt('craft-step', ''));
// --uber plays each run in an uber's tier (HOR-6202): a Pandemonium level, or Uber Tristram.
const uber = opt('uber', '') as UberArm | '';
if (uber && !UBER_ARMS.includes(uber)) throw new Error(`--uber: ${uber} is not one of ${UBER_ARMS.join(', ')}`);
// --merc plays each run with a hireling fighting for her (?merc=, hire.ts readMercSpec), as matrix.ts's.
const merc = opt('merc', '');
if (merc && !readMercSpec(merc)) throw new Error(`--merc: ${merc} is no hireling (rogue, desert:jab,holyFreeze, ...)`);
// --merc-gear endgame (HOR-8680): him in the Terror tiers' uniques, hired so in the heroes' saves (tests/depthHeroes.test.ts).
const mercGear = opt('merc-gear', '');
if (mercGear && (mercGear !== 'endgame' || !merc)) throw new Error('--merc-gear: endgame, with --merc');
const out = resolve(opt('out', join(root, 'tools/harness/reports', `depth-${stamp.commit}${variant ? `-${variant}` : ''}${uber ? `-uber-${uber}` : ''}${craft ? `-craft${craftLeave !== undefined ? `-leave${craftLeave}` : ''}${craftStep !== undefined ? `-step${craftStep}` : ''}` : ''}${power !== 1 ? `-power${power}` : ''}${merc ? `-merc-${merc.replace(/[:,]/g, '-')}` : ''}${mercGear ? `-${mercGear}` : ''}`)));
const tiers = list('tiers', DEPTH_TIERS.join(',')).map(Number);
const seeds = Math.max(1, Number(opt('seeds', '3')));
// --acts 0,1,2,3,4 plays seed N in the list's (N - 1) % length'th act in place of Act I, III or V (HOR-8320: a tier's
// acts side by side); each record keeps its act, and act-parity.ts reads them by it.
const acts = list('acts', '').map(Number);
if (acts.some((a) => !Number.isInteger(a) || a < 0 || a > 4)) throw new Error(`--acts: each is an act 0-4, not ${acts.join(',')}`);
const actOf = (seed: number) => (acts.length ? acts[(seed - 1) % acts.length] : tierAct(seed));
// Every run is "off" (HOR-4942: Terror's class shares are gone); a report's "on" rows are older runs'.
const ways: Way[] = ['off'];
const level = Math.min(99, Math.max(2, Number(opt('level', '99'))));
const revives = Math.max(0, Number(opt('revives', '99')));
const workers = Math.max(1, Number(opt('workers', '3')));
const maxLoad = Number(opt('max-load', '16'));
const classes = list('classes', '');
const only = list('builds', '');
// The melee weapon builds wade into the pack (HOR-5084, builds.ts BuildDef.wade); --wade off plays them at the weapon's tip.
const wade = opt('wade', 'on') !== 'off';
// The arena's read beside the bot's (HOR-5084): T10/30/60, exact, no bot.
const ARENA_TIERS = [10, 30, 60];

const heroesDir = join(out, 'heroes');
const runFile = (way: Way, id: string, tier: number, seed: number) => join(out, 'runs', `${way}-${id}-t${tier}-seed${seed}.json`);

/** The heroes, made through Vitest (the ladder's builds and kit need the game's modules and D2's tables). */
function makeHeroes() {
  const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [vitest, 'run', 'tests/depthHeroes.test.ts', '--maxWorkers', '1', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, DEPTH_HEROES_OUT: heroesDir, DEPTH_LEVEL: String(level), DEPTH_VARIANT: variant, ...(merc && { DEPTH_MERC: merc }), ...(mercGear && { DEPTH_MERC_GEAR: mercGear }) } });
  if (r.status !== 0 || !existsSync(join(heroesDir, 'heroes.json'))) throw new Error(`the heroes weren't made (vitest exit ${r.status}): DEPTH_HEROES_OUT=<dir> npx vitest run tests/depthHeroes.test.ts says why`);
}

/** The builds played: every hero made, or --classes' and --builds' (an id, or class:id). */
function builds() {
  const all = readdirSync(heroesDir)
    .filter((n) => n.endsWith('.json') && n !== 'heroes.json')
    .map((n) => {
      const data = JSON.parse(readFileSync(join(heroesDir, n), 'utf8')) as CheckpointFile;
      return { id: n.replace(/\.json$/, ''), cls: data.meta.cls as string, archetype: data.meta.build as string, data };
    });
  return all.filter((b) => (!classes.length || classes.includes(b.cls)) && (!only.length || only.includes(b.archetype) || only.includes(`${b.cls}:${b.archetype}`)));
}

interface Task {
  way: Way;
  build: ReturnType<typeof builds>[number];
  tier: number;
  seed: number;
}

/** The run's job and settings: her hero at the tier, its act by seed, the way's switch and her Resurrects. */
function runOf(t: Task): { job: Job; settings: Settings } {
  const settings: Settings = {
    // The tier's own 10 minutes end it (tierClock.ts); the driver's cap is past them. A craft run has none: 25.
    minutes: craft ? 25 : 12,
    timeout: 10,
    cow: false,
    continueRun: 0,
    savedStarts: 0,
    // One fixed kit: she wears nothing she finds.
    equip: false,
    afkFrom: 0,
    bare: false,
    carryKit: '',
    replay: '',
    seed: 1,
    trace: 0,
    traceDetail: null,
    pinMath: true,
    fromSave: craft ? { point: 'craft', climb: false, ...(craftLeave !== undefined && { craftLeave }), ...(craftStep !== undefined && { craftStep }) } : { point: 'terror', climb: false },
    revives,
    ...(power !== 1 && { power }),
    ...(wade && { wade: true }),
    ...(merc && { merc }),
    saveTo: '',
    stamp,
  };
  const data = atTier(t.build.data, t.build.cls, t.tier, actOf(t.seed), uber || undefined);
  const plan = HARNESS_BUILD[t.build.archetype] ?? t.build.archetype;
  const job: Job = { id: `${t.way}-${t.build.id}-t${t.tier}-seed${t.seed}`, cls: t.build.cls, build: plan, mode: 'kite', difficulty: 'normal', run: t.seed, saveAs: plan, saved: { file: join(heroesDir, `${t.build.id}.json`), data, notes: [] } };
  return { job, settings };
}

async function play() {
  mkdirSync(join(out, 'runs'), { recursive: true });
  makeHeroes();
  const queue: Task[] = [];
  // The deepest tiers first: the longest runs start while every worker is free.
  for (const tier of [...tiers].sort((a, b) => b - a)) for (const build of builds()) for (const way of ways) for (let seed = 1; seed <= seeds; seed++) queue.push({ way, build, tier, seed });
  const todo = queue.filter((t) => {
    const file = runFile(t.way, t.build.id, t.tier, t.seed);
    if (flag('fresh') || !existsSync(file)) return true;
    try {
      return !!JSON.parse(readFileSync(file, 'utf8')).error;
    } catch {
      return true;
    }
  });
  console.error(`[depth] ${queue.length} runs, ${queue.length - todo.length} already played, ${todo.length} to play on ${workers} workers (${stamp.commit}) -> ${out}`);
  const started = Date.now();
  const worker = async () => {
    const node = new NodeWorker({ root, maxMemory: 4096, runsPerProcess: 8, timeout: 10 });
    while (todo.length) {
      const t = todo.shift()!;
      for (let waited = 0; loadavg()[0] > maxLoad && waited < 600; waited += 10) await sleep(10_000);
      const { job, settings } = runOf(t);
      let record: any = await node.play(job, settings);
      // An errored run plays once more, as the balance check's: the game repeats a seed to the bit, the harness's flakes don't.
      if (record.error) record = { ...(await node.play(job, settings)), firstError: record.error };
      record.source = { ...stamp, playedAt: new Date().toISOString() };
      record.wade = wade;
      if (!uber) record.act = actOf(t.seed);
      writeFileSync(runFile(t.way, t.build.id, t.tier, t.seed), JSON.stringify(record));
      const row = depthRowOf({ way: t.way, archetype: t.build.archetype, cls: t.build.cls, tier: t.tier, seed: t.seed }, record);
      const minutes = Math.round((Date.now() - started) / 6000) / 10;
      console.error(`[depth] ${job.id}: ${row.error ? `ERROR ${row.error}` : `${row.outcome} at ${row.seconds} s, ${row.deaths} deaths${row.firstDeath !== null ? ` (first ${row.firstDeath} s)` : ''}, ${row.kpm} kills/min`} (${record.realSeconds}s; ${todo.length} left, ${minutes} min)`);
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

/** The arena's kills a second at ARENA_TIERS (tests/depthArenaRun.test.ts), made through Vitest as the heroes are. */
function playArena() {
  const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
  const rows: ArenaRow[] = [];
  // A tier a process: 23 builds at three tiers in one ran out of its heap.
  for (const tier of ARENA_TIERS) {
    const file = join(out, `arena-t${tier}.json`);
    const r = spawnSync(process.execPath, [vitest, 'run', 'tests/depthArenaRun.test.ts', '--maxWorkers', '1', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, DEPTH_ARENA_OUT: file, DEPTH_ARENA_TIERS: String(tier) } });
    if (r.status !== 0 || !existsSync(file)) throw new Error(`the arena didn't play T${tier} (vitest exit ${r.status}): DEPTH_ARENA_OUT=<file> DEPTH_ARENA_TIERS=${tier} npx vitest run tests/depthArenaRun.test.ts says why`);
    rows.push(...(JSON.parse(readFileSync(file, 'utf8')) as { rows: ArenaRow[] }).rows);
    rmSync(file);
  }
  writeFileSync(join(out, 'arena.json'), JSON.stringify({ tiers: ARENA_TIERS, rows }, null, 1));
}

/** Whether the runs --out holds waded (HOR-5084): their own record's, false for a run from before it. */
const waded = new Set<boolean>();

/** Every run --out holds, as rows. */
function collect(): DepthRow[] {
  const rows: DepthRow[] = [];
  const dir = join(out, 'runs');
  if (!existsSync(dir)) return rows;
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    const m = /^(on|off)-([a-z]+)-([A-Za-z]+)-t(\d+)-seed(\d+)\.json$/.exec(name);
    if (!m) continue;
    const record = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    waded.add(!!record.wade);
    rows.push(depthRowOf({ way: m[1] as Way, cls: m[2], archetype: m[3], tier: Number(m[4]), seed: Number(m[5]) }, record));
  }
  return rows;
}

const dirty = execSync('git status --porcelain --untracked-files=no -- src tools/harness', { cwd: root, encoding: 'utf8' }).trim();
if (!flag('report')) await play();
if (flag('arena') && !flag('report')) playArena();
const arenaFile = join(out, 'arena.json');
const arena = existsSync(arenaFile) ? (JSON.parse(readFileSync(arenaFile, 'utf8')) as { rows: ArenaRow[] }).rows : undefined;
const rows = collect();
const heroes = existsSync(join(heroesDir, 'heroes.json')) ? JSON.parse(readFileSync(join(heroesDir, 'heroes.json'), 'utf8')) : { level };
const played = [...new Set(rows.map((r) => r.tier))].sort((a, b) => a - b);
const summary = summarizeDepth(rows, { commit: `${stamp.commit}${dirty ? ' (uncommitted changes)' : ''}`, made: new Date().toISOString(), level: heroes.level, revives, ...(waded.size === 1 && { wade: [...waded][0] }), tiers: played, ...(arena && { arena }), ...(heroes.variant && { variant: `${heroes.variant}: ${heroes.what}` }) });
writeFileSync(join(out, 'depth.json'), JSON.stringify({ ...summary, rows }, null, 1));
const md = depthReport(summary);
writeFileSync(join(out, 'depth.md'), md + '\n');
console.error(`[depth] ${rows.length} runs, ${rows.filter((r) => r.outcome === 'error').length} errored: ${join(out, 'depth.md')}`);
