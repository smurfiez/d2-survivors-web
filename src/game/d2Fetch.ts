// How the page waits on d2/ files (HOR-3890): when a request counts as stalled, and how it's asked again.
//
// An act's start asks for a few hundred files at once: its field's sheets and pages, the hero's layers, the tiles. The
// browser sends them a few at a time over HTTP/1.1, and over HTTP/2 the server sends their bodies in the browser's order
// of priority, one after another more than side by side. So most of them sit behind the others, with no answer or no
// byte of their own, while the line is busy with the rest. Timed each on its own, as they were (20 s for an answer, 30 s
// without a byte), those at the back of the queue were aborted on any line slower than an act's art in that time: "signal
// is aborted without reason" on dozens of monster sheets and the hero's layers at once, the sheets' index "no sheet", and
// the act's monsters never came. Asked again, they went to the back of the same queue.
//
// A request now counts as stalled only when the line is quiet: nothing has come for it, nor for any other d2/ request,
// for its limit. A request that's merely waiting its turn while bytes come for others waits on. One that hears nothing of
// its own for ALONE times its limit is given up on all the same, a hung request beside a line that never rests.
const now = () => performance.now();

/** When (performance.now()) the last answer or byte of any d2/ request came. */
let lastMoved = -Infinity;

/** An answer or bytes came for a d2/ request: the line moves. */
export function moved() {
  lastMoved = now();
}

/** How many limits a request may go without a thing of its own while the line moves for others. */
export const ALONE = 4;
/**
 * How many once its own body has begun (sprites.ts fetchBlob): a file whose bytes came and stopped is hung, not waiting
 * its turn, and was left four limits while an act's others moved, an act boss's stalled page past her coming (the smoke
 * gate's stalled Andariel, 29 Oct).
 */
export const STARTED_ALONE = 1.5;

/**
 * Calls `stalled` once `idle` ms have gone with nothing for this request (`own`: when it last heard something) nor for
 * any other d2/ request, or `alone()` (ALONE unless told) × `idle` with nothing for this one. Returns what stops it.
 */
export function watchStall(idle: number, own: () => number, stalled: () => void, alone: () => number = () => ALONE): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    const t = now();
    const silent = t - own();
    const quiet = t - Math.max(own(), lastMoved);
    if (quiet >= idle || silent >= idle * alone()) return stalled();
    timer = setTimeout(check, Math.max(0, Math.min(idle - quiet, idle * alone() - silent)));
  };
  timer = setTimeout(check, idle);
  return () => clearTimeout(timer);
}

/** Seconds a d2/ request may go without an answer while the line is quiet. */
export const D2_ANSWER_LIMIT = 20;
/** Tries a d2/ request gets in all, before its error or last answer goes to the caller. */
export const D2_TRIES = 4;
/** The wait before the second try, doubling for each try after. */
export const D2_BACKOFF = 1_000;

/**
 * `fetch` for a d2/ file: a request that fails, meets a server error or has no answer while the line is quiet
 * (watchStall, D2_ANSWER_LIMIT) is asked again after D2_BACKOFF, doubling, up to D2_TRIES times in all. The caller's
 * own abort ends it at once. The timer only covers the wait for an answer: a big file still downloads at whatever pace
 * the line allows (sprites.ts fetchBlob watches its bytes).
 */
export async function fetchD2(fetchOriginal: typeof fetch, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const abort = new AbortController();
    const started = now();
    const stop = watchStall(D2_ANSWER_LIMIT * 1000, () => started, () => abort.abort(new DOMException(`no answer in ${D2_ANSWER_LIMIT} s`, 'TimeoutError')));
    const cancel = () => abort.abort(init?.signal?.reason);
    init?.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const response = await fetchOriginal(input, { ...init, signal: abort.signal });
      moved();
      // (The caller's abort still ends the body's download.)
      if (response.status < 500 || attempt >= D2_TRIES) return response;
      // Asked again: this answer's body is let go.
      void response.body?.cancel().catch(() => {});
    } catch (error) {
      if (init?.signal?.aborted || attempt >= D2_TRIES) throw error;
    } finally {
      stop();
    }
    init?.signal?.removeEventListener('abort', cancel);
    await new Promise((resolve) => setTimeout(resolve, D2_BACKOFF * 2 ** (attempt - 1)));
  }
}
