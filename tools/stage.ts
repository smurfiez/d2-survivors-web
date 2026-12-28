/**
 * The stage (HOR-7871; deploy/stage.md, the release pipeline's part 1): one command every beta update passes before any
 * player sees it. It plays the update on the Mac, at no cost: the old commit's online server, replay box and pages with
 * the testers' real history, then the new commit's taking over the same storage mid-play as a beta update does, a heavy
 * player and a thousand ordinary ones, and honest and cheating bots. Each scenario is pass or fail with a plain reason;
 * any fail exits 1. Nothing it runs reaches staging, live or the replay box: every server, box and page is a local
 * process on its own storage under .stage/ (git-ignored).
 *
 *   node tools/stage.ts --from <commit> --to <commit> [--only across,history,heavy,load]
 *     [--fixtures <dir>]   the testers' records (tools/stage/fixtures.ts pull); unset, history plays the across
 *                          scenario's own accounts as its history
 *     [--page-d2 <dir>]    the game data the new /next/ page serves (beta.sh builds it from the batch checkout's own
 *                          public/d2 by default: so does the stage); a different one plays as a page built otherwise
 *     [--server-d2 <dir>]  the extraction the update puts as the server's tables and sim pack (this checkout's)
 *     [--box from|to]      the replay box after the update; unset, what the new commit's update does (run.ts updateOf)
 *     [--no-keep-before] [--no-commit-sims]   the update's puts broken on purpose (a red case's)
 *     [--smoke]            a short smoke of each scenario (the owner's Mac, under the heavy lock): 60 heavy runs, 100
 *                          players, 30-second bot runs, two cheats of four; never the whole stage, which runs on the
 *                          test runner (deploy/stage.md, "On the test runner")
 *     [--heavy-runs 400] [--load-players 1000] [--seconds 60] [--box-workers 2] [--keep]
 *     [--report <file>] [--work <dir>]   the result's JSON (and every log, under --work's folder)
 *   node tools/stage.ts --red [--case <name>]   the regression cases (tools/stage/cases.ts): each must FAIL on the
 *                          transition it was found on, for the reason recorded; one that passes has lost its teeth
 * Run it under the Mac's heavy lock (tools/heavy-lock.sh acquire stage).
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { across } from './stage/across.ts';
import { heavy } from './stage/heavy.ts';
import { history } from './stage/history.ts';
import { load } from './stage/load.ts';
import { checkoutOf, extraction, fullCommit, removeCheckouts, ROOT, short, updateOf } from './stage/run.ts';
import type { Check, Context } from './stage/scenario.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

export const SCENARIOS = ['across', 'history', 'heavy', 'load'] as const;
export type Scenario = (typeof SCENARIOS)[number];

export interface StageOptions {
  from: string;
  to: string;
  only?: Scenario[];
  fixtures?: string | null;
  pageD2?: string;
  serverD2?: string;
  box?: 'from' | 'to';
  heavyRuns?: number;
  loadPlayers?: number;
  seconds?: number;
  keep?: boolean;
  work?: string;
  /** What the update puts, over what its commit's own update does (run.ts updateOf): a red case's broken update. */
  puts?: { commitSims?: boolean; keepsBefore?: boolean };
  /** A smoke of each scenario, small (the owner's Mac): never the whole stage (scenario.ts Context `smoke`). */
  smoke?: boolean;
  boxWorkers?: number;
}

export interface StageResult {
  from: string;
  to: string;
  /** A smoke (`--smoke`), not the whole stage; and the machine it ran on. */
  smoke: boolean;
  machine: { platform: string; cpus: number; memoryGB: number; node: string };
  scenarios: { name: Scenario; checks: Check[]; seconds: number; error?: string }[];
  ok: boolean;
  seconds: number;
}

const RUNNERS: Record<Scenario, (ctx: Context) => Promise<Check[]>> = { across, history, heavy, load };

/** One stage run: each scenario asked for, in order, its checks said as they come. */
export async function stage(o: StageOptions, say: (line: string) => void = console.log): Promise<StageResult> {
  const started = Date.now();
  const fromCommit = fullCommit(o.from);
  const toCommit = fullCommit(o.to);
  const serverD2 = resolve(o.serverD2 ?? extraction());
  const pageD2 = resolve(o.pageD2 ?? serverD2);
  const work = resolve(o.work ?? join(ROOT, '.stage', 'runs', `${short(fromCommit)}-${short(toCommit)}-${new Date().toISOString().replace(/[:.]/g, '-')}`));
  mkdirSync(work, { recursive: true });
  const from = checkoutOf(fromCommit, serverD2);
  const to = checkoutOf(toCommit, pageD2);
  const update = updateOf(to);
  const boxAfter = o.box ? (o.box === 'to' ? to : from) : update.rebuildsBox ? to : from;
  const smoke = o.smoke === true;
  const ctx: Context = { fromCommit, toCommit, from, to, box: boxAfter, boxBefore: from, serverD2, pageD2, work, fixtures: o.fixtures ?? null, heavyRuns: o.heavyRuns ?? (smoke ? 60 : 400), loadPlayers: o.loadPlayers ?? (smoke ? 100 : 1000), seconds: o.seconds ?? (smoke ? 30 : 60), puts: o.puts ?? {}, smoke, boxWorkers: o.boxWorkers ?? 2 };
  const what = { ...update, ...ctx.puts };
  say(`stage ${short(fromCommit)} -> ${short(toCommit)}: the update ${what.commitSims ? 'keeps each commit\'s simulation' : 'keeps no commit\'s simulation'}, ${what.keepsBefore ? 'keeps the build before' : 'drops the build before'}, ${boxAfter === to ? 'leaves the box on the new service' : 'leaves the box on the old service'}; page data ${pageD2 === serverD2 ? 'the server\'s' : pageD2}; work in ${work}`);
  const result: StageResult = { from: fromCommit, to: toCommit, smoke, machine: { platform: `${platform()} ${arch()}`, cpus: cpus().length, memoryGB: Math.round(totalmem() / 2 ** 30), node: process.version }, scenarios: [], ok: true, seconds: 0 };
  if (smoke) say('a SMOKE of each scenario (small, the Mac): not the whole stage; the whole one runs on the test runner (deploy/stage.md)');
  for (const name of o.only?.length ? o.only : SCENARIOS) {
    const runner = RUNNERS[name];
    const t = Date.now();
    say(`— ${name}`);
    let checks: Check[] = [];
    let error: string | undefined;
    try {
      checks = await runner(ctx);
    } catch (e) {
      error = (e as Error).stack ?? String(e);
      checks = [{ ok: false, what: `the ${name} scenario ran`, detail: (e as Error).message }];
    }
    for (const c of checks) say(`${c.ok ? 'ok  ' : 'FAIL'} ${c.what}: ${c.detail}`);
    const seconds = (Date.now() - t) / 1000;
    say(`  (${name}: ${Math.round(seconds)} s)`);
    result.scenarios.push({ name, checks, seconds, ...(error && { error }) });
  }
  result.ok = result.scenarios.every((s) => s.checks.every((c) => c.ok));
  result.seconds = (Date.now() - started) / 1000;
  say(`${result.ok ? 'PASS' : 'FAIL'}: the ${smoke ? 'stage smoke' : 'stage'} ${short(fromCommit)} -> ${short(toCommit)} in ${Math.round(result.seconds)} s`);
  writeFileSync(join(work, 'report.json'), JSON.stringify(result, null, 1));
  if (!o.keep) {
    removeCheckouts([fromCommit, toCommit]);
    // The storages and the box's disks (the bundles and logs stay with the report).
    for (const dir of ['across', 'across-box', 'history', 'history-box', 'history-source', 'heavy', 'heavy-bg', 'heavy-box', 'load-state', 'bundles']) rmSync(join(work, dir), { recursive: true, force: true });
  }
  return result;
}

/**
 * The regression cases (stage/cases.ts): each played, and held only where the stage FAILS it as recorded. Their lines,
 * and whether every case kept its teeth.
 */
export async function red(only: string[] = [], say: (line: string) => void = console.log, report?: string): Promise<boolean> {
  const { CASES, optionsOf } = await import('./stage/cases.ts');
  let all = true;
  const results: { case: string; ticket: string; caught: boolean; lines: string[]; seconds: number }[] = [];
  for (const c of CASES.filter((x) => !only.length || only.includes(x.name))) {
    say(`=== red case ${c.name} (${c.ticket}): ${c.what}`);
    const result = await stage(optionsOf(c), (line) => say(`  ${line}`));
    const lines: string[] = [];
    for (const want of c.fails) {
      const scenario = result.scenarios.find((s) => s.name === want.scenario);
      const failed = scenario?.checks.find((k) => !k.ok && want.check.test(k.what) && want.reason.test(k.detail));
      if (!failed) all = false;
      lines.push(`${failed ? 'RED ' : 'LOST'} ${c.name}: ${failed ? `the stage fails "${failed.what}" as it should: ${failed.detail}` : `the stage didn't fail ${want.check} for ${want.reason}: it has lost its teeth`}`);
      say(lines.at(-1)!);
    }
    results.push({ case: c.name, ticket: c.ticket, caught: lines.every((l) => l.startsWith('RED')), lines, seconds: result.seconds });
  }
  say(all ? 'every red case is caught' : 'a red case got through');
  if (report) writeFileSync(resolve(report), JSON.stringify({ red: results, caught: all }, null, 1));
  return all;
}

if (process.argv[1] === import.meta.filename && args.includes('--red')) {
  process.exit((await red(opt('case').split(',').filter(Boolean), console.log, opt('report') || undefined)) ? 0 : 1);
}

if (process.argv[1] === import.meta.filename && !args.includes('--red')) {
  const only = opt('only').split(',').filter(Boolean) as Scenario[];
  for (const s of only) if (!SCENARIOS.includes(s)) throw new Error(`no scenario ${s}: ${SCENARIOS.join(', ')}`);
  const result = await stage({
    from: opt('from'),
    to: opt('to', 'HEAD'),
    only,
    fixtures: opt('fixtures') ? resolve(opt('fixtures')) : null,
    ...(opt('page-d2') && { pageD2: opt('page-d2') }),
    ...(opt('server-d2') && { serverD2: opt('server-d2') }),
    ...(opt('box') && { box: opt('box') as 'from' | 'to' }),
    ...(opt('heavy-runs') && { heavyRuns: Number(opt('heavy-runs')) }),
    ...(opt('load-players') && { loadPlayers: Number(opt('load-players')) }),
    ...(opt('seconds') && { seconds: Number(opt('seconds')) }),
    keep: args.includes('--keep'),
    puts: { ...(args.includes('--no-commit-sims') && { commitSims: false }), ...(args.includes('--no-keep-before') && { keepsBefore: false }) },
    smoke: args.includes('--smoke'),
    ...(opt('box-workers') && { boxWorkers: Number(opt('box-workers')) }),
    ...(opt('work') && { work: opt('work') }),
  });
  if (opt('report')) writeFileSync(resolve(opt('report')), JSON.stringify(result, null, 1));
  process.exit(result.ok ? 0 : 1);
}
