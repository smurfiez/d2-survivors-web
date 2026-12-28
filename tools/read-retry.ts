// Reading the player's install when the disk has a bad moment (HOR-820). An external or network drive that drops
// out, a OneDrive or iCloud folder fetching a file on demand, Battle.net patching the game, an antivirus scan: each
// can fail a read for a moment with EIO, EBUSY or a lock's EPERM. Every read is tried again a few times, a little
// later each time, so one bad moment doesn't stop a whole extraction; a failure that lasts is a ReadError, which
// names its file (relative to the install) and keeps the system's code, for the setup screen to say what to do.
//
// No Node import here: tools/casc/source.ts's sources are the browser's, and this wraps any FileSource.
import type { ByteSource, FileSource } from './casc/source.ts';

/** The codes a moment later may not give: the disk, a cloud folder or a lock. EPERM and EACCES are how Windows says a file is locked. */
export const TRANSIENT = new Set(['EIO', 'EBUSY', 'EAGAIN', 'EINTR', 'ETIMEDOUT', 'EPERM', 'EACCES']);
/** How long to wait before each try again, in ms: about 2.3 s in all before a read gives up. */
export const RETRY_DELAYS = [200, 600, 1500];

/** A read of the install that failed for good: the system's code, the file (relative to the install) and the call. */
export class ReadError extends Error {
  readonly code: string | undefined;
  readonly path: string;
  readonly syscall: string | undefined;

  constructor(cause: unknown, path: string) {
    const { code, syscall } = codeOf(cause);
    const message = cause instanceof Error ? cause.message : String(cause);
    super(`${message} (${path})`, { cause });
    this.name = 'ReadError';
    this.code = code;
    this.path = path;
    this.syscall = syscall;
    if (cause instanceof Error && cause.stack) this.stack = `${this.name}: ${this.message}\n${cause.stack.split('\n').slice(1).join('\n')}`;
  }
}

/** An error's system code and call, as Node gives them (`err.code`, `err.syscall`). */
export function codeOf(error: unknown): { code: string | undefined; syscall: string | undefined } {
  const e = error as { code?: unknown; syscall?: unknown } | null;
  return {
    code: e && typeof e.code === 'string' ? e.code : undefined,
    syscall: e && typeof e.syscall === 'string' ? e.syscall : undefined,
  };
}

export function isTransient(error: unknown) {
  const { code } = codeOf(error);
  return code !== undefined && TRANSIENT.has(code);
}

/** Blocks for `ms`: the readers are synchronous (StormLib's WASM reads through them), in a worker or a Node process. */
export function sleepSync(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export interface RetryOptions {
  delays?: readonly number[];
  sleep?: (ms: number) => void;
  /** Told of each failed try that is tried again (a note in the extractor's log). */
  onRetry?: (error: unknown, path: string, attempt: number) => void;
}

const logRetry = (error: unknown, path: string, attempt: number) => console.warn(`Reading ${path} failed (${codeOf(error).code}); trying again (${attempt})`);

/**
 * `read()`, tried again after each of `delays` while it fails with a TRANSIENT code. A failure that lasts, or any
 * other with a system code, comes out as a ReadError naming `path`; anything else as it was.
 */
export function retrySync<T>(read: () => T, path: string, { delays = RETRY_DELAYS, sleep = sleepSync, onRetry = logRetry }: RetryOptions = {}): T {
  for (let attempt = 0; ; attempt++) {
    try {
      return read();
    } catch (error) {
      if (error instanceof ReadError) throw error;
      if (isTransient(error) && attempt < delays.length) {
        onRetry(error, path, attempt + 1);
        sleep(delays[attempt]);
        continue;
      }
      throw codeOf(error).code ? new ReadError(error, path) : error;
    }
  }
}

/** `source` with every open and read tried again as retrySync does, per file. */
export function retryingSource(source: FileSource, options: RetryOptions = {}): FileSource {
  return {
    open(path) {
      const file = retrySync(() => source.open(path), path, options);
      if (!file) return null;
      const wrapped: ByteSource = {
        size: file.size,
        read: (offset, length) => retrySync(() => file.read(offset, length), path, options),
      };
      return wrapped;
    },
    list: (dir) => source.list(dir),
    close: () => source.close(),
  };
}

/** An error as it crosses to another thread or process (HOR-820): its code, file and call kept, not just its words. */
export interface ErrorDetail {
  message: string;
  code?: string;
  /** The file that failed: relative to the install for a ReadError, else as the system named it. */
  path?: string;
  syscall?: string;
  stack?: string;
  /** The extraction's step it stopped in (extract-all.ts STEPS), when it stopped in one (HOR-1569). */
  step?: string;
}

/**
 * A system error as Node words it, "EPERM: operation not permitted, open 'C:\…\x.png'", or with no file, "ENOSPC: no
 * space left on device, write": what a PNG worker's failure comes as (png-workers.ts posts its words only, after the
 * image's path), so its code, call and file are read back from them (HOR-1569; HOR-2656, a full disk's had no file in
 * its words and lost its code, and the setup gave the generic advice).
 */
const SYSTEM_MESSAGE = /\b(E[A-Z]{2,}): [^,\n]*, (\w+)(?: '([^'\n]+)')?/;

/** The image a PNG worker's failure names first: "<path>: Error: E…: …". */
const WORKER_IMAGE = /^(.*[\\/][^\n]*?): (?:Error: )?E[A-Z]{2,}: /;

export function errorDetail(error: unknown): ErrorDetail {
  if (!(error instanceof Error)) return { message: String(error) };
  const { code, syscall } = codeOf(error);
  const path = (error as { path?: unknown }).path;
  const step = (error as { step?: unknown }).step;
  const detail: ErrorDetail = { message: error.message };
  if (code) detail.code = code;
  if (typeof path === 'string') detail.path = path;
  if (syscall) detail.syscall = syscall;
  if (!code) {
    const words = SYSTEM_MESSAGE.exec(error.message);
    if (words) {
      [, detail.code, detail.syscall] = words;
      // The file its words name, else the image the PNG worker put before them.
      const image = WORKER_IMAGE.exec(error.message)?.[1];
      if (words[3] ?? image) detail.path = words[3] ?? image;
    }
  }
  if (error.stack) detail.stack = error.stack;
  if (typeof step === 'string') detail.step = step;
  return detail;
}

/** `error`, marked as having stopped in `step` unless it was already (HOR-1569). */
export function inStep(error: unknown, step: string): unknown {
  if (error instanceof Error && typeof (error as { step?: unknown }).step !== 'string') Object.assign(error, { step });
  return error;
}

/** An ErrorDetail as an Error again, its code, file, call and first stack with it, to throw on. */
export function errorFromDetail(detail: ErrorDetail): Error {
  const error = new Error(detail.message) as Error & { code?: string; path?: string; syscall?: string; step?: string };
  if (detail.code) error.code = detail.code;
  if (detail.path) error.path = detail.path;
  if (detail.syscall) error.syscall = detail.syscall;
  if (detail.stack) error.stack = detail.stack;
  if (detail.step) error.step = detail.step;
  return error;
}
