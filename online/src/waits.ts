// What a place "being checked" waits behind, for a moderator (HOR-8110): asked of its account object, which knows its
// chain (replays.ts waitsBehind), and said as a line: "rAa1 waits behind refused rAa2". 16 Nov: a player's rAa1 stood
// "being checked" 70 min with nothing queued, behind a refused run no view named.
import { askAccount } from './account.ts';
import type { Env, Mode } from './env.ts';
import { waitsLine, type WaitsWhy } from './replays.ts';

/** What place `run` of `account` waits behind, as a moderator reads it (Replays.waitsBehind), or null. */
export async function waitsOf(env: Env, account: { id: string; created: number }, mode: Mode, run: string, now: number): Promise<string | null> {
  try {
    const answer = await askAccount(env, { op: 'waits', run, mode, account, now });
    if (!answer.ok) return null;
    return waitsLine((await answer.json()) as { run: string; behind: { run: string; why: WaitsWhy } | null });
  } catch {
    return null;
  }
}
