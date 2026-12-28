/**
 * A headless page's waits on the server, in real time (HOR-7871: the stage's across failed 2 of 6 checks on the Linux
 * runner and passed on the Mac). The stage's pages run on the harness's virtual clock, unpaced: it jumps from timer to
 * timer as fast as the CPU goes (tools/harness/headless/env.ts). While a call to the server is in flight, real I/O the
 * clock knows nothing of, the page keeps stepping its frames, so its clock, which the stage's server takes as its own
 * (`x-d2s-now`, tools/stage/bot.ts), raced on: on the Mac an honest 62 s run read as 80 s on the server, and with 150 ms
 * added to each answer as 204 s. The server saw an honest clear fall behind real time (unranked: "game time 29 s behind
 * 150 s real") and a game clock at four times real time stay behind it (never ended for speed). A real page's clock waits
 * the real time its call takes, and no more.
 *
 * So while any call is in flight, the page's clock is paced to real time (env.ts `pace`, which every harness commit has),
 * and free again once none is. It wraps node:http's and node:https's `request` for the whole process, as the page's calls
 * are made by the checkout's own tools/replay/net.ts (an old commit's too), and syncs the named ESM exports that module
 * imports. A play paced already (`paced: true`) is left alone: its clock is real time throughout.
 */
import { createRequire, syncBuiltinESMExports } from 'node:module';

type Requester = { request: (...a: unknown[]) => { once(event: string, fn: () => void): unknown } };

export interface RealWaits {
  /** Calls in flight now. */
  readonly inFlight: number;
  /** Off for a play that is paced already, on for the next. */
  setPaced(paced: boolean): void;
  /** node:http's and node:https's own request put back. */
  restore(): void;
}

/** The URL a node:http request is made to, as its arguments say it: a string, a URL, or options with host and port. */
export function requestUrl(a: unknown[]): string {
  const first = a[0];
  if (typeof first === 'string') return first;
  if (first instanceof URL) return first.href;
  const o = (first ?? {}) as { protocol?: string; hostname?: string; host?: string; port?: number | string; path?: string };
  return `${o.protocol ?? 'http:'}//${o.hostname ?? o.host ?? 'localhost'}${o.port ? `:${o.port}` : ''}${o.path ?? '/'}`;
}

/**
 * Holds `pace` on while any request is in flight: pace(true) as the first starts, pace(false) once the last has closed.
 * `modules` are node:http and node:https by default (a test's stand-ins otherwise). `only`: the requests that count, by
 * their URL (tools/replay/check.ts: the page's calls to its server, not its relay's to the replay service); all by default.
 */
export function realWaits(pace: (on: boolean) => void, modules?: Requester[], only?: (url: string) => boolean): RealWaits {
  const require = createRequire(import.meta.url);
  const targets = modules ?? [require('node:http') as Requester, require('node:https') as Requester];
  const originals = targets.map((m) => m.request);
  let inFlight = 0;
  let paced = false;
  for (const [i, m] of targets.entries()) {
    const original = originals[i];
    m.request = function (this: unknown, ...a: unknown[]) {
      const req = original.apply(this, a);
      if (!paced && (!only || only(requestUrl(a)))) {
        if (inFlight++ === 0) pace(true);
        let open = true;
        const done = () => {
          if (!open) return;
          open = false;
          if (--inFlight === 0) pace(false);
        };
        req.once('close', done);
        req.once('error', done);
      }
      return req;
    };
  }
  if (!modules) syncBuiltinESMExports();
  return {
    get inFlight() {
      return inFlight;
    },
    setPaced(on: boolean) {
      paced = on;
    },
    restore() {
      for (const [i, m] of targets.entries()) m.request = originals[i];
      if (!modules) syncBuiltinESMExports();
    },
  };
}
