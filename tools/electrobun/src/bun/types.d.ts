declare module "@d2s/replay/bun-pool" {
  export function createBunReplayPool(opts?: { frameGate?: () => boolean; concurrency?: number; [k: string]: unknown }): {
    run(job: unknown, opts?: { timeoutMs?: number }): Promise<{ verdict?: unknown; error?: string }>;
    runIdleTail(job: unknown, idleTicks: number, opts?: { timeoutMs?: number }): Promise<unknown>;
    stats(): Record<string, number>;
    shutdown(): Promise<void>;
  };
}
