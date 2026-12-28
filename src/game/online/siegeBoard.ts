// What a batch of a run of The Siege wrote of its class's best (HOR-8155, Save.siege), for the board: the server keeps
// it with the run (online/src/siegeRows.ts) the moment it's written, already held to the run's clock (siegeCheck.ts
// siegeFault). And a Hardcore death's place, which its burial clears from the save in the same batch (HOR-8621). Pure, read from the client's save as plain data (it's never trusted to be well formed).
import { rankRuns, readSiegeRecord, type SiegeBest } from '../siege/siege.ts';
import { siegePlaceFar, type SiegeTicket } from './siegeCheck.ts';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bestIn = (save: unknown, cls: string): SiegeBest | null => {
  const siege = isRecord(save) ? save.siege : undefined;
  return (isRecord(siege) ? readSiegeRecord(siege[cls], false)?.best : undefined) ?? null;
};

/** The best `after` holds for `cls` where it isn't the one `before` held, or null: the best this batch wrote. */
export function siegeBestWritten(before: unknown, after: unknown, cls: string): SiegeBest | null {
  const now = bestIn(after, cls);
  if (!now) return null;
  const was = bestIn(before, cls);
  return was && was.tier === now.tier && was.time === now.time && was.kills === now.kills && !!was.infernal === !!now.infernal ? null : now;
}

/**
 * The place a Hardcore death's batch says its run reached (HOR-8621), for the board, or null: the hero's death writes
 * the place as the class's best (Game.ts dieForGood, siegeRecord) and the burial takes the record out whole in the same
 * batch (meta.ts buryHero, HOR-8243, the owner's "clear it"), so the save after it holds no best for siegeBestWritten to
 * find, and no Hardcore death ever reached the board. The death's place rides on the batch's `death` event instead
 * (`data.siege`, as siegeRecord wrote it), taken only where the record is gone from `after` (buried by this batch), the
 * place reads as a best (siege.ts readSiegeRecord), it would have been the class's new best against `before`'s (rankRuns,
 * as siegeEnded keeps it), and it's no further than its run can have got (siegeCheck.ts siegePlaceFar: its kind, its time
 * within its played time, its tier within its clock). Anything else places nothing: the run is ending, and a death's
 * forged place is simply none. Its kills only the replay counts (replayJob.ts judge), as any best's.
 */
export function siegeDeathBest(before: unknown, after: unknown, events: readonly { kind: string; data?: Record<string, unknown> }[], cls: string, run: SiegeTicket, seconds: number, acts: number): SiegeBest | null {
  const siege = isRecord(after) ? after.siege : undefined;
  if (isRecord(siege) && siege[cls] !== undefined) return null;
  const said = events.find((e) => e.kind === 'death' && isRecord(e.data) && e.data.siege !== undefined)?.data?.siege;
  const place = readSiegeRecord({ best: said }, true)?.best ?? null;
  if (!place) return null;
  const was = bestIn(before, cls);
  if (was && rankRuns(place, was) >= 0) return null;
  return siegePlaceFar(place, run, seconds, acts) ? null : place;
}
