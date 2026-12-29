// Native Bun replay pool bridge for the Electrobun main process.
export interface ReplayPoolLike {
  run(job: unknown, opts?: { timeoutMs?: number }): Promise<{ verdict?: unknown; error?: string }>;
  runIdleTail?(job: unknown, idleTicks: number, opts?: { timeoutMs?: number }): Promise<unknown>;
  shutdown?(): Promise<void>;
}
export interface ReplayBridgeOptions { reply: (script: string) => void; pool?: ReplayPoolLike; frameGate?: () => boolean; pollMs?: number; loadPool?: () => Promise<ReplayPoolLike>; }
export interface ReplayRequest { type?: string; reqId?: string | number; job: unknown; due?: number; }
export function isProductionBuild(env: NodeJS.ProcessEnv = process.env): boolean { return env.NODE_ENV === "production" || env.ELECTROBUN_BUILD_ENV === "production" || env.D2S_PACKAGED === "1"; }
export function devToolsAllowed(env: NodeJS.ProcessEnv = process.env, packaged = isProductionBuild(env)): boolean { return env.D2S_DEVTOOLS === "1" || !packaged; }
export function hardenProcessArgs(argv: string[], env: NodeJS.ProcessEnv = process.env, packaged = isProductionBuild(env)): string[] {
  if (devToolsAllowed(env, packaged)) return argv;
  return argv.filter((arg) => !/^--remote-debugging-(port|pipe)/i.test(arg) && !/^--inspect(?:-brk)?(?:=|$)/i.test(arg));
}
export function createReplayBridge(opts: ReplayBridgeOptions) {
  // frameGate() returns true while foreground gameplay is active (throttle background
  // replays) and false when blurred/idle (allow replays to run), matching @d2s/replay/bun-pool.
  const gate = opts.frameGate ?? (() => false);
  const pollMs = Math.max(10, opts.pollMs ?? 100);
  const queue: ReplayRequest[] = [];
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let poolPromise: Promise<ReplayPoolLike> | null = null;
  async function pool(): Promise<ReplayPoolLike> {
    if (opts.pool) return opts.pool;
    poolPromise ??= opts.loadPool ? opts.loadPool() : import("@d2s/replay/bun-pool").then(async (mod: any) => {
      const create = mod.createBunReplayPool;
      if (typeof create !== "function") throw new Error("createBunReplayPool missing");
      return create({ frameGate: gate });
    });
    return poolPromise;
  }
  function replyResult(reqId: string | number | undefined, payload: { verdict?: unknown; error?: string }) {
    opts.reply(`window.__d2sReplayResolve && window.__d2sReplayResolve(${JSON.stringify(reqId ?? null)}, ${JSON.stringify(payload)})`);
  }
  async function execute(req: ReplayRequest) {
    try {
      const p = await pool();
      const due = typeof req.due === "number" ? req.due : Date.now() + 600_000;
      const result = await p.run(req.job, { timeoutMs: Math.max(1000, due - Date.now()) });
      if (result.error) replyResult(req.reqId, { error: result.error });
      else replyResult(req.reqId, { verdict: result.verdict });
    } catch (err) { replyResult(req.reqId, { error: (err as Error)?.message ?? String(err) }); }
  }
  function pump() {
    if (disposed || !queue.length) { if (timer && !queue.length) { clearInterval(timer); timer = null; } return; }
    if (gate()) return;
    void execute(queue.shift()!);
  }
  function handleMessage(detail: unknown): boolean {
    if (!detail || typeof detail !== "object") return false;
    const req = detail as ReplayRequest;
    if (req.type !== "d2s:replay:run" || !("job" in req)) return false;
    queue.push(req); pump();
    if (queue.length && !timer) { timer = setInterval(pump, pollMs); timer.unref?.(); }
    return true;
  }
  async function dispose() {
    disposed = true;
    if (timer) { clearInterval(timer); timer = null; }
    if (opts.pool?.shutdown) await opts.pool.shutdown();
    else if (poolPromise) { const p = await poolPromise.catch(() => null); await p?.shutdown?.(); }
  }
  return { handleMessage, pump, dispose, pending: () => queue.length };
}
