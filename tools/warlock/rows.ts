// HOR-4429. The Warlock's rows of a classic manifest: what his part added to it, for warlock.json, which the game lays
// back over the classic file as it loads (src/game/classes/warlockInstalled.ts layRows). Only additions are his: a
// classic value he changed would change the seven classes' game, so it throws.

/**
 * Whether two manifests' JSON values are the same: keys in any order. Plain, not node:util's isDeepStrictEqual: the
 * website's extraction runs this in the browser, whose node:util is a stub (tools/web/node/stubs.ts).
 */
function isDeepStrictEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((value, i) => isDeepStrictEqual(value, (b as unknown[])[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((key) => Object.hasOwn(b, key) && isDeepStrictEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

/** What `after` adds to `before`: new keys, recursed into keys both have, a list's entries past `before`'s. */
export function rowsOver(before: unknown, after: unknown, path = ''): unknown {
  if (Array.isArray(before) && Array.isArray(after)) {
    if (!isDeepStrictEqual(after.slice(0, before.length), before)) throw new Error(`The Warlock changed the classic list ${path || '/'}`);
    return after.slice(before.length);
  }
  if (isObject(before) && isObject(after)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(before)) if (!(key in after)) throw new Error(`The Warlock removed ${path}/${key}`);
    for (const [key, value] of Object.entries(after)) {
      if (!(key in before)) out[key] = value;
      else if (!isDeepStrictEqual(before[key], value)) out[key] = rowsOver(before[key], value, `${path}/${key}`);
    }
    return out;
  }
  if (isDeepStrictEqual(before, after)) return undefined;
  throw new Error(`The Warlock changed the classic value ${path || '/'}`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
