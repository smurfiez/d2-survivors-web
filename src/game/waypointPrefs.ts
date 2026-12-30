// Waypoint tier preferences (QoL suite #6): pinned favorite Terror tiers per class, kept in this browser's
// localStorage and never in a save, plus strict parsing for the replay panel's direct tier input. Pure state &
// storage: waypointPanel.ts reads the pins and validates typed tiers through these helpers.
export const MAX_PINNED_TIERS = 4;

/** localStorage key for every class's pinned tiers (client-only preference, never part of Save). */
export const STORAGE_KEY = 'd2s:pinnedTiers';

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Sorted ascending, deduped, positive integers only, capped at MAX_PINNED_TIERS. */
function sanitizeTiers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<number>();
  for (const entry of value) {
    if (isPositiveInteger(entry)) unique.add(entry);
  }
  return [...unique].sort((a, b) => a - b).slice(0, MAX_PINNED_TIERS);
}

function readAll(): Record<string, unknown> {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return {};
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, unknown>;
  } catch {
    return {};
  }
}

function writeClassTiers(cls: string, tiers: number[]): void {
  try {
    const all = readAll();
    const next: Record<string, number[]> = {};
    for (const key of Object.keys(all)) {
      if (key === cls) continue;
      const clean = sanitizeTiers(all[key]);
      if (clean.length) next[key] = clean;
    }
    if (tiers.length) next[cls] = tiers;
    if (Object.keys(next).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // No storage (private window, blocked site data): the pins last this page only.
  }
}

/** The class's pinned tiers, ascending and valid; corrupt or absent storage reads as empty. */
export function loadPinnedTiers(cls: string): number[] {
  return sanitizeTiers(readAll()[cls]);
}

/** The class's pinned tiers she has cleared: at most `maxCleared`. */
export function visiblePinnedTiers(cls: string, maxCleared: number): number[] {
  if (typeof maxCleared !== 'number' || !Number.isFinite(maxCleared)) return [];
  return loadPinnedTiers(cls).filter((tier) => tier <= maxCleared);
}

/**
 * Pins or unpins `tier` for `cls`. An already pinned tier is removed; a new one is added when fewer than
 * MAX_PINNED_TIERS are pinned, else the list is left as it was with `full: true`. A non-integer or non-positive
 * tier is ignored.
 */
export function togglePinTier(cls: string, tier: number): { pinned: number[]; added: boolean; full: boolean } {
  const current = loadPinnedTiers(cls);
  if (!isPositiveInteger(tier)) return { pinned: current, added: false, full: false };
  if (current.includes(tier)) {
    const pinned = current.filter((entry) => entry !== tier);
    writeClassTiers(cls, pinned);
    return { pinned, added: false, full: false };
  }
  if (current.length >= MAX_PINNED_TIERS) return { pinned: current, added: false, full: true };
  const pinned = [...current, tier].sort((a, b) => a - b);
  writeClassTiers(cls, pinned);
  return { pinned, added: true, full: false };
}

/** A typed direct tier: a strict base-10 integer in `1..maxCleared`, else null. */
export function parseDirectTier(raw: string, maxCleared: number): number | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isSafeInteger(value)) return null;
  if (typeof maxCleared !== 'number' || !Number.isFinite(maxCleared)) return null;
  if (value < 1 || value > maxCleared) return null;
  return value;
}
