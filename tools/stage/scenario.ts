/** What every scenario of the stage takes and answers (HOR-7871, tools/stage.ts). */

/** One pass/fail line, with its plain reason. */
export interface Check {
  ok: boolean;
  what: string;
  detail: string;
}

export interface Context {
  /** The commits: the beta's now (`from`) and the update (`to`), each a checkout (run.ts checkoutOf). */
  fromCommit: string;
  toCommit: string;
  from: string;
  to: string;
  /** The checkout the replay box runs after the update (the update's, or the old one where the update leaves it). */
  box: string;
  /** The box before the update. */
  boxBefore: string;
  /** The extraction the server's tables and sim pack are made from, and the one the new page serves. */
  serverD2: string;
  pageD2: string;
  /** Where this stage keeps its storages, bundles and logs. */
  work: string;
  /** The testers' fixtures (tools/stage/fixtures.ts), or none. */
  fixtures: string | null;
  heavyRuns: number;
  loadPlayers: number;
  /** World seconds a bot's run plays. */
  seconds: number;
  /** What the update puts, over what its commit's update does (run.ts updateOf). */
  puts: { commitSims?: boolean; keepsBefore?: boolean };
  /**
   * A smoke of each scenario (`--smoke`, the owner's Mac): every part played once, small, its checks said, but not the
   * whole stage: the heavy player too light to starve a clear on old code, the bots two cheats of four.
   */
  smoke: boolean;
  /** Replays the box plays at once (2 on the Mac; more on the test runner). */
  boxWorkers: number;
}
