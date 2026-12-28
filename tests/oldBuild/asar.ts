// AN OLD BUILD'S CLIENT, kept for the old leaderboard service's tests (HOR-7529): the desktop app's mark on a run from
// an app whose app.asar was changed (HOR-2866), as builds before HOR-7493 sent it through desktop/leaderboard.ts. The
// app sends no run since; this goes with the service's tests when the service retires (HOR-7092's release day).
import type { AsarCheck } from '../../desktop/asarIntegrity.ts';

/**
 * A run's body as it goes, by what the check found: as it is when ok, marked when patched, and null while the files
 * couldn't be read: not sent, answered as when offline, so the game keeps it queued and sends it again later
 * (src/game/leaderboardSend.ts flushRuns), and the check runs again then (asarIntegrity's ask).
 */
export function runToSend(body: string, found: AsarCheck): string | null {
  if (found.state === 'unreadable') return null;
  return found.state === 'patched' ? markPatched(body) : body;
}

/** A run's record (its JSON) with `patched` among its notes; any other text as it was. */
export function markPatched(body: string) {
  try {
    const record = JSON.parse(body) as { notes?: unknown };
    if (!Array.isArray(record.notes) || record.notes.includes('patched')) return body;
    record.notes.push('patched');
    return JSON.stringify(record);
  } catch {
    return body;
  }
}
