// A save's hash (HOR-7088), the same on the server and in the game: the SHA-256 of its JSON with every object's keys
// in order and nothing that means nothing, so two copies that hold the same save agree however their keys came to be
// in the order they are. The
// account object answers every batch of actions with it; the game's copy, having applied the same actions with the
// same seeds, checks its own against it and loads the save again where they differ (src/game/online/sync.ts).

/**
 * The save's notes of what the player has seen (a hint, the waypoint, the Dark Wanderer's name): set by the screens
 * themselves, no game state, and not actions (docs/reference/save-actions.md), so the game's copy may hold one the
 * server's doesn't. Left out of the hash, so a hint seen doesn't load the save again.
 */
export const SEEN_NOTES: ReadonlySet<string> = new Set(['inventoryHinted', 'waypointFound', 'oneHeroNote', 'searchAsked', 'betaNoted', 'keptNoted', 'wandererNamed', 'freshStartOffered']);

/**
 * `value` as JSON, each object's keys sorted, and without what never changes a save's meaning: undefined fields, and
 * fields holding an empty list or record (the game's screens make an empty grid where they look, saveActions.ts says
 * so, and the save actions' tests compare saves the same way). A save's seen notes are left out (SEEN_NOTES).
 */
export function stableJson(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) return written(value, SEEN_NOTES) ?? 'null';
  return written(value) ?? 'null';
}

/**
 * `value`'s stable JSON, or undefined for what a record leaves out; an object's keys in `leaveOut` left out (the
 * save's seen notes, at its top). Written straight into one string (HOR-8382: a replay writes every item of hers at
 * each of its checks), as the lists joined wrote it: an array's hole as nothing, a hole's undefined as null.
 */
function written(value: unknown, leaveOut?: ReadonlySet<string>): string | undefined {
  if (value === undefined || typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (!value.length) return undefined;
    let out = '[';
    for (let i = 0; i < value.length; i++) {
      if (i) out += ',';
      if (i in value) out += written(value[i]) ?? 'null';
    }
    return `${out}]`;
  }
  let out = '';
  for (const key of Object.keys(value).sort()) {
    if (leaveOut?.has(key)) continue;
    const v = written((value as Record<string, unknown>)[key]);
    if (v !== undefined) out += `${out ? ',' : '{'}${JSON.stringify(key)}:${v}`;
  }
  return out ? `${out}}` : undefined;
}

/** The save's hash: the first 32 hex characters of its stable JSON's SHA-256. */
export function saveHash(save: unknown): Promise<string> {
  return textHash(stableJson(save));
}

/** The hash of a save's stable JSON, taken already (the game takes it at once, and hashes it as the answer comes). */
export async function textHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .slice(0, 16)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}
