// How the server settles after the box boots (HOR-9386, part 2). On 13 Dec the AX42 lost power and came back at 09:03
// CET with its page cache empty while md2, its RAID 1, resynced for ~13 minutes. Shard 0 holds D1 (one SQLite file of
// several GB) and answers every shard's D1 statement on its one thread, so each statement that read cold pages from a
// disk busy with the resync held every other: the other shards gave up on it past 60 s ("[deadline] shard 0 d1
// run/first/all"), up to ~14% of answers failed, and it stopped as the resync ended. The account objects' files are
// small and spread over ten shards; they never stalled.
// Two things here:
//   - warmState: before any shard listens, shard 0's D1 and gate files read once from start to end, so their pages
//     sit in the page cache. A sequential read takes seconds where the players' random reads of the same pages took
//     minutes of the thread. After an ordinary restart the files are in the cache already and it takes a second or two.
//   - mdBusy: /proc/mdstat read for a resync, recovery, check or reshape running. The hourly cron (its D1 scans hold
//     shard 0's thread for minutes even on a warm disk) waits while a resync, recovery or reshape runs (an unclean
//     stop, a lost disk), never for the monthly check, and goes once it ends or after HOLD_MOST_MS (serve.mjs).
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The longest the warm-up may hold the start: past it the server starts with what's warm. Well under update-live.sh's
 * 90 s wait for the shards to answer, with their own start inside it.
 */
export const WARM_MS = 60_000;
/** The most bytes warmed: past it the page cache of a 12 GB container would only churn. */
export const WARM_MOST_BYTES = 8 * 1024 ** 3;
/** One read's size. */
const CHUNK = 8 * 1024 * 1024;

/** Every file under `dir`, recursively, with its size; none where `dir` is missing. */
function filesUnder(dir) {
  let names;
  try {
    names = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const one of names) {
    const path = join(dir, one.name);
    if (one.isDirectory()) out.push(...filesUnder(path));
    else if (one.isFile()) out.push({ path, bytes: statSync(path).size });
  }
  return out;
}

/**
 * The files to warm for shard 0's state folder `root`: D1's first (`v3/d1`), then the objects shard 0 holds (`v3/do`:
 * the gate), each group largest first. Never the other shards' folders (`shard-<k>`, beside `v3`).
 */
export function warmList(root) {
  const bySize = (a, b) => b.bytes - a.bytes;
  return [...filesUnder(join(root, 'v3', 'd1')).sort(bySize), ...filesUnder(join(root, 'v3', 'do')).sort(bySize)];
}

/**
 * `files` read once each from start to end, into the page cache, until `budgetMs` or `mostBytes` runs out. Returns
 * what was done: `{ warmed: <files read whole>, of: <files>, mb, ms, cut }` (`cut`: stopped by the time or the bytes).
 */
export function warmFiles(files, { budgetMs = WARM_MS, mostBytes = WARM_MOST_BYTES, clock = Date.now } = {}) {
  const began = clock();
  const buffer = Buffer.allocUnsafe(CHUNK);
  let bytes = 0;
  let warmed = 0;
  let cut = false;
  for (const { path } of files) {
    let fd;
    try {
      fd = openSync(path, 'r');
    } catch {
      continue; // gone since it was listed (a -wal checkpointed): nothing to warm
    }
    try {
      let read;
      do {
        if (clock() - began >= budgetMs || bytes >= mostBytes) {
          cut = true;
          break;
        }
        read = readSync(fd, buffer, 0, CHUNK, null);
        bytes += read;
      } while (read > 0);
    } finally {
      closeSync(fd);
    }
    if (cut) break;
    warmed += 1;
  }
  return { warmed, of: files.length, mb: Math.round(bytes / 1024 ** 2), ms: clock() - began, cut };
}

/** Shard 0's state at `root` warmed (warmList, warmFiles), the result logged as one line: `{"warm": ...}`. */
export function warmState(root, options = {}, log = (line) => console.log(line)) {
  const result = warmFiles(warmList(root), options);
  log(JSON.stringify({ warm: 'shard 0', ...result }));
  return result;
}

/**
 * The md arrays `mdstat` (/proc/mdstat's text) shows busy: each one resyncing, recovering, checking, repairing or
 * reshaping with its progress, as `{ array, action, percent }`. Empty when none is (a pending or delayed resync isn't
 * running, so it isn't busy).
 */
export function mdBusy(mdstat) {
  const busy = [];
  let array = null;
  for (const line of String(mdstat ?? '').split('\n')) {
    const head = /^(md\w+)\s*:/.exec(line);
    if (head) {
      array = head[1];
      continue;
    }
    const doing = /\b(resync|recovery|check|repair|reshape)\s*=\s*([\d.]+)%/.exec(line);
    if (doing && array) busy.push({ array, action: doing[1], percent: Number(doing[2]) });
  }
  return busy;
}

/** /proc/mdstat's text, or '' where there's none (the Mac, a box without md). */
export function readMdstat(path = '/proc/mdstat') {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
}

/**
 * What the hourly sweep waits for: an unclean stop's resync, a lost disk's recovery, a reshape. Never a check or a
 * repair: Ubuntu's monthly mdcheck reads the whole array for hours, and the sweep has always run through it.
 */
export const HOLD_FOR = new Set(['resync', 'recovery', 'reshape']);
/** The longest a sweep is held: past it, it runs anyway. */
export const HOLD_MOST_MS = 90 * 60_000;
/** How long after a held sweep ran its next due one is skipped: the two would scan D1 side by side. */
export const AFTER_RELEASE_MS = 3_600_000;

/**
 * The hourly cron held while md resyncs, recovers or reshapes (HOLD_FOR): `busy()` says what md is doing.
 * `tick(due, now)` is asked each minute (`due`: the hourly cron's minute): true where the sweep runs now. A sweep due
 * then is logged once and runs at the first minute none runs, or HOLD_MOST_MS after it was first held; two hours due
 * in one hold make one sweep, and the due one within AFTER_RELEASE_MS of a held sweep's run is skipped, so two never
 * run together or back to back.
 */
export function hourlyHold(busy = () => mdBusy(readMdstat()), log = (line) => console.log(line)) {
  let heldAt = null;
  let releasedAt = -Infinity;
  return {
    tick(due, now = Date.now()) {
      if (!due && heldAt === null) return false;
      const doing = busy().filter((one) => HOLD_FOR.has(one.action));
      if (doing.length > 0 && heldAt === null) {
        heldAt = now;
        log(JSON.stringify({ cron: 'hourly', held: 'md busy', md: doing }));
        return false;
      }
      if (heldAt !== null) {
        const late = now - heldAt >= HOLD_MOST_MS;
        if (doing.length > 0 && !late) return false;
        heldAt = null;
        releasedAt = now;
        log(JSON.stringify({ cron: 'hourly', released: true, ...(doing.length > 0 && { anyway: 'held 90 min', md: doing }) }));
        return true;
      }
      if (now - releasedAt < AFTER_RELEASE_MS) {
        log(JSON.stringify({ cron: 'hourly', skipped: 'ran after its hold', minutes: Math.round((now - releasedAt) / 60_000) }));
        return false;
      }
      return true;
    },
  };
}
