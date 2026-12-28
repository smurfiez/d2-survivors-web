/**
 * Matrix runs in Node (HOR-515): matrix.ts forks this, sends it one `{ job, settings }` at a time, and gets each run's
 * record back (summary.ts RunRecord), as its Chrome worker would have written it. The game boots here (boot.ts) and
 * job.ts's playJob plays it, so the record is the browser's to the field. Each run is a new page with every game module
 * evaluated afresh (boot.ts); the process goes after `--runs-per-process` runs, or once its memory passes
 * `--recycle-mb`, and matrix.ts forks another.
 *
 *   node tools/harness/headless/worker.ts <root> [--runs-per-process 8] [--recycle-mb 2048]
 */
import { setInterval as realInterval } from 'node:timers';
import { boot, loader } from './boot.ts';
import { pageQuery, playJob, seedOf, startRecord, type Job, type Settings } from '../job.ts';

const [root, ...args] = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const perProcess = Math.max(1, Number(opt('runs-per-process', '8')));
const recycleMB = Number(opt('recycle-mb', '2048'));
const l = await loader(root);
// A heartbeat on the real clock (node:timers': env.ts puts the page's on its virtual one). matrix.ts kills a worker only
// once it stops beating, so a long climb on a busy machine isn't taken for a hung one.
realInterval(() => process.connected && process.send!({ beat: true }), 60_000).unref();

process.on('message', async ({ job, settings }: { job: Job; settings: Settings }) => {
  const started = Date.now();
  const record = Object.assign(startRecord(job, settings), { headless: true });
  try {
    const booted = await boot(l, { query: pageQuery(job, settings), seed: seedOf(job, settings), trace: settings.trace, traceDetail: settings.traceDetail, pinMath: settings.pinMath, ...(settings.viewport && { width: settings.viewport[0], height: settings.viewport[1] }) });
    await booted.play(() => playJob(booted.page, job, settings, record, started));
    Object.assign(record, { bootSeconds: booted.bootSeconds, processRun: l.runs, maxRssMB: Math.round(process.resourceUsage().maxRSS / 1024) });
  } catch (e) {
    record.error = String((e as Error)?.stack ?? e);
  }
  record.realSeconds = Math.round((Date.now() - started) / 1000);
  // An errored run may have left the page in any state: the next one gets a new process.
  const last = !!record.error || l.runs >= perProcess || process.memoryUsage().rss / 2 ** 20 > recycleMB;
  process.send!({ record, last }, () => last && process.exit(0));
});
process.send!({ ready: true });
