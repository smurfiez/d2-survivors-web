// The tools' and tests' temp folders (HOR-8073): each removed as its process ends, done, crashed or killed, and any left
// behind (a crash the process couldn't see, a power cut) swept once it's a few hours old. On 16 Nov $TMPDIR held 339
// d2s-replay-check folders (11 GB) and 117 d2s-replay-bench ones, and the Mac's disk filled: a replay batch died of it.
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What every folder of ours is named first, so the sweep knows it for ours. */
export const TEMP_PREFIX = 'd2s-';

/** How old a folder of ours is before the sweep takes it for left behind: longer than any check, soak or test runs. */
export const SWEEP_AGE_MS = 4 * 3600_000;

/** rmSync's options: again a few times where a folder is still busy a moment (Windows' EBUSY). */
const RM = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };

const made = new Set<string>();
let hooked = false;

function removeMade() {
  for (const dir of made) rmSync(dir, RM);
  made.clear();
}

/** The process's folders removed as it ends: its 'exit' (done, or a crash it throws), and Ctrl-C's and kill's signals. */
function hook() {
  if (hooked) return;
  hooked = true;
  process.on('exit', removeMade);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    const onSignal = () => {
      removeMade();
      // The signal's own way out, as if nobody had listened: the process ends as it would have.
      process.off(signal, onSignal);
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    };
    process.on(signal, onSignal);
  }
}

/** A new folder in $TMPDIR, `d2s-<name>-…`, removed as the process ends, killed or not. `keep`: left there (a --keep). */
export function tempDir(name: string, keep = false): string {
  const dir = mkdtempSync(join(tmpdir(), `${TEMP_PREFIX}${name}-`));
  if (!keep) {
    made.add(dir);
    hook();
  }
  return dir;
}

/** `dir` removed now, and no more at the process's end. */
export function removeTempDir(dir: string) {
  made.delete(dir);
  rmSync(dir, RM);
}

/**
 * The folders of ours in `root` ($TMPDIR) unchanged for `olderThan` ms or more, removed: what a process left that never
 * ended its own way. Another process's still in use changes as it works, so it's never this old. The paths it removed.
 */
export function sweepTemp(olderThan = SWEEP_AGE_MS, now = Date.now(), root = tmpdir()): string[] {
  const removed: string[] = [];
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return removed;
  }
  for (const name of names) {
    if (!name.startsWith(TEMP_PREFIX)) continue;
    const path = join(root, name);
    try {
      const stat = statSync(path);
      if (!stat.isDirectory() || now - stat.mtimeMs < olderThan) continue;
      rmSync(path, RM);
      removed.push(path);
    } catch {
      // Gone meanwhile, or not ours to remove: left.
    }
  }
  return removed;
}
