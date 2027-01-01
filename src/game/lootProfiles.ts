// LOOT FILTER profiles and D2SF1 filter codes (QoL #13): three built-in filters, up to four the player saves in this
// browser's localStorage (never in Save), and a compact code to carry a filter between players or browsers.
// Pure data and storage; the panel wires the buttons.
import {
  ETH_RULES,
  LOOT_PRESETS,
  LOOT_RULES,
  chasesJewels,
  ethOnly,
  oddLootValues,
  readLootFilter,
  ruleAction,
  type LootFilter,
} from './lootFilter.ts';

/** A named loot filter: a built-in's or one the player saved. */
export interface LootProfile {
  name: string;
  filter: LootFilter;
}

/** A ready-made profile, its one-line hint under its name. */
export interface BuiltinLootProfile extends LootProfile {
  hint: string;
}

/** A saved profile in one of the four slots, with the slot's id for the panel's list. */
export interface LootProfileSlot extends LootProfile {
  id: string;
}

/** How many profiles the player may save in this browser. */
export const PROFILE_SLOTS = 4;

/** localStorage key for the saved profile slots (client-only, never part of Save). */
export const STORAGE_KEY = 'd2s:lootProfiles';

/** The longest a profile name is kept. */
const MAX_NAME_LENGTH = 32;

/** The three ready-made filters: leveling, Terror farming and the Siege. */
export const BUILTIN_LOOT_PROFILES: readonly BuiltinLootProfile[] = [
  {
    name: 'Leveling',
    hint: 'Hides magic items except useful rolls and keeps ethereal upgrades',
    filter: {
      magic: 'hide',
      affixRules: ['skills2', 'fcr20', 'frw30', 'allRes10', 'mf30'],
      ethUpgrade: true,
    },
  },
  {
    name: 'Terror Farm',
    hint: 'Hides magic except chased rolls, sells rares, keeps only the best twins',
    filter: {
      magic: 'hide',
      rare: 'sell',
      collected: 'better',
      runeword: 'better',
      affixRules: ['skills2', 'allRes10', 'skiller', 'casterJewel', 'iasEdJewel'],
      rollMin: 90,
      ethUpgrade: true,
    },
  },
  {
    name: 'Siege',
    hint: 'Hides magic except chased rolls, sells other classes gear, keeps 80% or better twins',
    filter: {
      magic: 'hide',
      other: 'sell',
      collected: 'better',
      runeword: 'better',
      affixRules: ['skills2', 'fcr20', 'allRes10', 'skiller', 'casterJewel', 'iasEdJewel', 'mf30'],
      rollMin: 80,
      ethUpgrade: true,
    },
  },
];

/** The ready-made profiles the picker lists: the six simple presets, then the three built-ins. */
export const READY_LOOT_PROFILES: readonly BuiltinLootProfile[] = [...LOOT_PRESETS, ...BUILTIN_LOOT_PROFILES];

/**
 * Rules-only equality: keepAll/sellAll ride along with a profile load and never decide it. Duplicated from
 * lootFilter.ts's private sameFilter because that file is mirrored byte-for-byte to d2-replay.
 */
function sameRules(a: LootFilter, b: LootFilter): boolean {
  const affixA = new Set(a.affixRules ?? []);
  const affixB = new Set(b.affixRules ?? []);
  return (
    LOOT_RULES.every((rule) => ruleAction(a, rule) === ruleAction(b, rule)) &&
    ETH_RULES.every((rule) => ethOnly(a, rule) === ethOnly(b, rule)) &&
    chasesJewels(a) === chasesJewels(b) &&
    affixA.size === affixB.size &&
    [...affixA].every((id) => affixB.has(id)) &&
    (a.rollMin ?? null) === (b.rollMin ?? null) &&
    (a.ethUpgrade === true) === (b.ethUpgrade === true)
  );
}

/** The ready profile whose rules match `filter`, or null for CUSTOM. */
export function activeLootProfile(filter: LootFilter): BuiltinLootProfile | null {
  return READY_LOOT_PROFILES.find((profile) => sameRules(profile.filter, filter)) ?? null;
}

/** A filter as kept: readable through readLootFilter, or the empty filter when nothing is set. */
const cleanFilter = (filter: LootFilter): LootFilter => readLootFilter(filter) ?? {};

/** A profile name: trimmed and capped; an empty one is named by its slot. */
function cleanName(name: unknown, slot: number): string {
  const text = typeof name === 'string' ? name.trim().slice(0, MAX_NAME_LENGTH) : '';
  return text || `Profile ${slot + 1}`;
}

/** The stored slots, each validated through readLootFilter; corrupt or missing storage reads as four empty slots. */
function readSlots(): (LootProfile | null)[] {
  const slots: (LootProfile | null)[] = Array.from({ length: PROFILE_SLOTS }, () => null);
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return slots;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return slots;
    for (let slot = 0; slot < PROFILE_SLOTS; slot++) {
      const entry = parsed[slot];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const record = entry as Record<string, unknown>;
      if (!record.filter || typeof record.filter !== 'object' || Array.isArray(record.filter)) continue;
      slots[slot] = { name: cleanName(record.name, slot), filter: cleanFilter(record.filter as LootFilter) };
    }
  } catch {
    return Array.from({ length: PROFILE_SLOTS }, () => null);
  }
  return slots;
}

/** Writes the slots, silently dropping the save where storage is blocked. */
function writeSlots(slots: readonly (LootProfile | null)[]): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // No storage (a private window's, blocked): the profiles last this page only.
  }
}

/** The four saved slots, empty ones null, with the slot's id. */
export function loadLootProfiles(): (LootProfileSlot | null)[] {
  return readSlots().map((profile, slot) => (profile ? { id: `slot-${slot}`, ...profile } : null));
}

/** Saves `filter` as `name` in `slot` (0 to PROFILE_SLOTS - 1), both sanitized; out-of-range slots are ignored. */
export function saveLootProfile(slot: number, name: string, filter: LootFilter): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= PROFILE_SLOTS) return;
  const slots = readSlots();
  slots[slot] = { name: cleanName(name, slot), filter: cleanFilter(filter) };
  writeSlots(slots);
}

/** Clears `slot`; out-of-range slots are ignored. */
export function deleteLootProfile(slot: number): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= PROFILE_SLOTS) return;
  const slots = readSlots();
  slots[slot] = null;
  writeSlots(slots);
}

/** The prefix every shared filter code starts with. */
export const FILTER_CODE_PREFIX = 'D2SF1:';

/**
 * The longest filter code read or written: safe under both the 64 KB HTTP action body and the 256 KB WebSocket frame
 * caps, so a shared code always fits a logged action or a save code's payload.
 */
export const MAX_FILTER_CODE_LENGTH = 64_000;

/** What a shared filter code's errors say; the panel translates each. */
export const FILTER_CODE_ERRORS = {
  empty: 'Enter a filter code',
  prefix: 'Code must start with D2SF1:',
  tooLong: 'Code is too long',
  tooLongExport: 'Filter is too large to share as a code',
  damaged: 'Code is damaged',
  unknownValues: 'Code has values this game does not know',
} as const;

/** The result of decodeFilter. */
export type DecodeFilterResult = { ok: true; filter: LootFilter } | { ok: false; error: string };

/** The result of encodeFilterChecked. */
export type EncodeFilterResult = { ok: true; code: string } | { ok: false; error: string };

/** UTF-8 text as unpadded base64url, for filters whose names may hold any letter. */
function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return globalThis
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Unpadded base64url back to UTF-8 text; null when the letters or bytes don't read. */
function fromBase64Url(text: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  try {
    const binary = globalThis.atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** `filter` as a D2SF1 code: its readable form, JSON, then unpadded base64url. */
export function encodeFilter(filter: LootFilter): string {
  return `${FILTER_CODE_PREFIX}${toBase64Url(JSON.stringify(cleanFilter(filter)))}`;
}

/**
 * `filter` as a D2SF1 code when it fits MAX_FILTER_CODE_LENGTH, so decodeFilter reads it back; otherwise the error the
 * panel shows, rather than a code the server or the receiving game would refuse.
 */
export function encodeFilterChecked(filter: LootFilter): EncodeFilterResult {
  const code = encodeFilter(filter);
  if (code.length > MAX_FILTER_CODE_LENGTH) return { ok: false, error: FILTER_CODE_ERRORS.tooLongExport };
  return { ok: true, code };
}

/**
 * A D2SF1 code back to its filter, or why it doesn't read: prefix, length, base64url, JSON, an object, and no value
 * oddLootValues flags. An empty filter is valid, so `{}` decodes to a filter with every line at its default.
 */
export function decodeFilter(code: string): DecodeFilterResult {
  if (typeof code !== 'string') return { ok: false, error: FILTER_CODE_ERRORS.empty };
  const text = code.trim();
  if (!text) return { ok: false, error: FILTER_CODE_ERRORS.empty };
  if (!text.startsWith(FILTER_CODE_PREFIX)) return { ok: false, error: FILTER_CODE_ERRORS.prefix };
  if (text.length > MAX_FILTER_CODE_LENGTH) return { ok: false, error: FILTER_CODE_ERRORS.tooLong };
  const json = fromBase64Url(text.slice(FILTER_CODE_PREFIX.length));
  if (json === null) return { ok: false, error: FILTER_CODE_ERRORS.damaged };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch {
    return { ok: false, error: FILTER_CODE_ERRORS.damaged };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: FILTER_CODE_ERRORS.damaged };
  if (oddLootValues(parsed).length > 0) return { ok: false, error: FILTER_CODE_ERRORS.unknownValues };
  return { ok: true, filter: readLootFilter(parsed) ?? {} };
}
