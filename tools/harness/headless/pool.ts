/**
 * The Node processes that play runs (headless/worker.ts), for matrix.ts and the balance check (check.ts): each
 * `NodeWorker` plays one run at a time on its own process, several runs one after another, each a new page, and the
 * process goes after `runsPerProcess` of them; the next run forks another. A run carries its own settings, so one pool
 * plays runs of different kinds (check.ts's arms).
 */
import { fork, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { startRecord, STUCK_CAP, type Job, type Settings } from '../job.ts';
import type { RunRecord } from '../summary.ts';

export interface PoolOptions {
  root: string;
  /** A run's heap cap, MB: past it the run errors (matrix.ts --max-memory). */
  maxMemory: number;
  runsPerProcess: number;
  /** Real minutes with no heartbeat before a worker is killed (matrix.ts --timeout). */
  timeout: number;
}

/** The processes playing now: an interrupted command stops them before it goes. */
export const children = new Set<ChildProcess>();

export class NodeWorker {
  private child: ChildProcess | null = null;
  private ready: Promise<void> | null = null;
  private o: PoolOptions;

  constructor(o: PoolOptions) {
    this.o = o;
  }

  private start() {
    const { root, runsPerProcess, maxMemory } = this.o;
    const child = fork(join(root, 'tools/harness/headless/worker.ts'), [root, '--runs-per-process', String(runsPerProcess), '--recycle-mb', String(Math.round(maxMemory / 2))], {
      execArgv: [`--max-old-space-size=${maxMemory}`],
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    children.add(child);
    // A send to a process that has just gone: its run is settled by the exit.
    child.on('error', () => {});
    child.on('exit', () => {
      children.delete(child);
      if (this.child === child) this.child = null;
    });
    this.child = child;
    this.ready = new Promise((resolve) => {
      const onReady = (m: { ready?: boolean }) => {
        if (!m.ready) return;
        child.off('message', onReady);
        resolve();
      };
      child.on('message', onReady);
      child.on('exit', () => resolve());
    });
  }

  async play(job: Job, settings: Settings): Promise<RunRecord> {
    const { timeout, maxMemory } = this.o;
    const started = Date.now();
    if (!this.child) this.start();
    const child = this.child!;
    await this.ready;
    return new Promise((resolve) => {
      let record: RunRecord | null = null;
      // The worker gives up on a stuck run itself (job.ts: nothing moving for --timeout); this is for one that stops
      // answering altogether: no heartbeat (worker.ts) for --timeout real minutes, or past job.ts's cap.
      const silent = () => setTimeout(() => child.kill('SIGKILL'), (timeout + 2) * 60_000);
      let kill = silent();
      const cap = setTimeout(() => child.kill('SIGKILL'), (STUCK_CAP * timeout + 2) * 60_000);
      const settle = (code?: number | null, signal?: string | null) => {
        clearTimeout(kill);
        clearTimeout(cap);
        child.off('message', onRecord);
        child.off('message', onBeat);
        child.off('exit', onExit);
        const realSeconds = Math.round((Date.now() - started) / 1000);
        resolve(record ? { ...record, realSeconds } : ({ ...startRecord(job, settings), headless: true, realSeconds, error: `the Node run (pid ${child.pid}) went with no record (${signal ?? `exit code ${code}`}): out of memory past --max-memory ${maxMemory} MB, killed, or failed to start` } as RunRecord));
      };
      const onRecord = (m: { record?: RunRecord; last?: boolean }) => {
        if (!m.record) return;
        record = m.record;
        // It goes after this one: the next run forks another.
        if (m.last && this.child === child) this.child = null;
        settle();
      };
      const onBeat = (m: { beat?: boolean }) => {
        if (!m.beat) return;
        clearTimeout(kill);
        kill = silent();
      };
      const onExit = (code: number | null, signal: string | null) => settle(code, signal);
      child.on('message', onRecord);
      child.on('message', onBeat);
      child.on('exit', onExit);
      if (child.exitCode !== null || child.signalCode !== null || !child.connected) return settle();
      child.send({ job, settings });
    });
  }
}
