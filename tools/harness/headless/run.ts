/**
 * One balance run without a browser (HOR-513): the game booted in Node with nothing drawn (boot.ts), played by the
 * matrix's own playJob (job.ts) as matrix.ts plays each of its runs, the record printed or written. For a single run by
 * hand, or to put one beside a browser run (compare.ts); a matrix of them is `matrix.ts`, which plays them this way
 * by default (HOR-515).
 *
 * Usage:
 *   node tools/harness/headless/run.ts --class sorceress [--build smart] [--difficulty normal] [--mode kite]
 *     [--minutes 10] [--seed 1] [--pin-math] [--equip] [--mana] [--mana-kit fcr|stacked] [--out file.json] [--trace N]
 *     [--trace-detail t0-t1] [--width 1280 --height 720] [--query '&view=533x300&field=light']
 *
 * --seed plays a seeded run (seed.ts): the browser's `matrix.ts --browser --seed` with the same seed, class, build and
 * difficulty plays the same one (with --pin-math on both, to the bit). --equip as matrix.ts's. It saves no checkpoints;
 * --from-act, --cow, --continue, --afk, --carry and --replay are matrix.ts's.
 */
import { writeFileSync } from 'node:fs';
import { sourceStamp } from '../checkpoints.ts';
import { pageQuery, playJob, startRecord, type Job, type Settings } from '../job.ts';
import { boot, loader } from './boot.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../../..', import.meta.url));
const cls = opt('class', 'sorceress');
const buildId = opt('build', 'smart');
const difficulty = opt('difficulty', 'normal');
const mode = opt('mode', 'kite') as 'kite' | 'god';
const seed = args.includes('--seed') ? Number(opt('seed', '1')) : null;
const out = opt('out', '');
const equip = args.includes('--equip');

const started = Date.now();
const settings: Settings = {
  minutes: Number(opt('minutes', '10')),
  timeout: 120,
  cow: false,
  continueRun: 0,
  savedStarts: 0,
  equip,
  afkFrom: 0,
  bare: false,
  carryKit: '',
  replay: '',
  seed,
  trace: Number(opt('trace', '0')),
  traceDetail: opt('trace-detail', '') ? (opt('trace-detail', '').split('-').map(Number) as [number, number]) : null,
  pinMath: args.includes('--pin-math'),
  mana: args.includes('--mana'),
  manaKit: opt('mana-kit', ''),
  saveTo: '',
  stamp: sourceStamp(root),
};
const job: Job = { id: `${cls}-${buildId}-${difficulty}-${mode}-headless${equip ? '-equip' : ''}${seed !== null ? `-seed${seed}` : ''}`, cls, build: buildId, mode, difficulty, run: 1, saveAs: buildId };
const record: any = Object.assign(startRecord(job, settings), { headless: true });
const booted = await boot(await loader(root), { query: pageQuery(job, settings) + opt('query', ''), seed, trace: settings.trace, traceDetail: settings.traceDetail, pinMath: settings.pinMath, width: Number(opt('width', '1280')), height: Number(opt('height', '720')) });
const bootSeconds = Math.round((Date.now() - started) / 100) / 10;
try {
  await booted.play(() => playJob(booted.page, job, settings, record, started));
} catch (e) {
  record.error = String((e as Error)?.stack ?? e);
}
Object.assign(record, {
  realSeconds: Math.round((Date.now() - started) / 100) / 10,
  /** Vite's start and the game's modules. */
  bootSeconds,
  /** Peak resident memory of the whole process (Vite included), MB. */
  maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
});
const json = JSON.stringify(record);
if (out) writeFileSync(out, json);
else process.stdout.write(json + '\n');
const end = record.end;
console.error(`[headless] ${record.id}: ${record.error ? `ERROR ${String(record.error).split('\n')[0]}` : `${end?.reason} in Act ${end?.act} at ${Math.round((end?.time ?? 0) / 60)}m, level ${end?.level}, ${end?.kills} kills`} (${record.realSeconds}s real)`);
process.exit(record.error ? 1 : 0);
