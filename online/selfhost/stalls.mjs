// serve.mjs's probe of each shard (HOR-9299): on 9 Dec, live, shard 0's one thread stopped for 5 to 13 s at a time,
// and only the lead's watches, a minute apart, ever saw it. serve.mjs asks each shard every PROBE_EVERY_MS on the
// shards' own path (`/__shard/ping`, shards.ts: never counted as one of the players' answers), one ask at a time; one
// unanswered after PROBE_MS starts a stall, and the stall is logged once, as the shard answers again:
// `{"stall": <shard>, "s": <seconds from the unanswered ask>, "at": <when it was asked>}`. Nothing while shards
// answer, and at most STALL_LINES_A_MINUTE lines a minute, the ones past it counted on the next (`dropped`).

/** How often each shard is asked. */
export const PROBE_EVERY_MS = 1_000;
/** An ask unanswered this long starts a stall. */
export const PROBE_MS = 1_000;
/** How long an ask is waited for before it's given up and asked again (the stall still running). */
export const PROBE_GIVE_UP_MS = 60_000;
/** The most stall lines a minute. */
export const STALL_LINES_A_MINUTE = 10;

/** A stall's start for each shard, and its line once it ends. */
export function stallWatch(log = (line) => console.log(line)) {
  const since = new Map();
  let minute = -1;
  let lines = 0;
  let dropped = 0;
  return {
    /** Shard `shard`'s ask made at `at` unanswered after PROBE_MS (a stall from `at`, unless one runs). */
    missed(shard, at) {
      if (!since.has(shard)) since.set(shard, at);
    },
    /** Shard `shard` answered at `at`: the stall it was in, if any, logged. */
    answered(shard, at) {
      const from = since.get(shard);
      if (from === undefined) return;
      since.delete(shard);
      const now = Math.floor(at / 60_000);
      if (now !== minute) {
        minute = now;
        lines = 0;
      }
      if (lines >= STALL_LINES_A_MINUTE) {
        dropped += 1;
        return;
      }
      lines += 1;
      log(JSON.stringify({ stall: shard, s: Math.round((at - from) / 100) / 10, at: new Date(from).toISOString(), ...(dropped > 0 && { dropped }) }));
      dropped = 0;
    },
  };
}

/**
 * Each of `urls` asked every PROBE_EVERY_MS at `/__shard/ping` with `key` (shards.ts), one ask at a time each; its
 * stalls logged by `watch`. Returns a stop.
 */
export function probeShards(urls, key, watch = stallWatch()) {
  const asking = new Set();
  const ask = (shard, url) => {
    if (asking.has(shard)) return;
    asking.add(shard);
    const at = Date.now();
    const late = setTimeout(() => watch.missed(shard, at), PROBE_MS);
    fetch(`${url}/__shard/ping`, { headers: { 'x-d2s-shard-key': key }, signal: AbortSignal.timeout(PROBE_GIVE_UP_MS) })
      .then(async (answer) => {
        await answer.arrayBuffer();
        clearTimeout(late);
        watch.answered(shard, Date.now());
      })
      .catch(() => {
        // Given up on or refused: the stall, if one, runs on till an ask is answered.
        clearTimeout(late);
        watch.missed(shard, at);
      })
      .finally(() => asking.delete(shard));
  };
  const timer = setInterval(() => urls.forEach((url, shard) => ask(shard, url)), PROBE_EVERY_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}
