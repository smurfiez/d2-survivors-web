// The game data hash's own part (HOR-7086; dataHash.ts says what it is): the files it covers and FNV-1a 64 over them, with
// nothing of a page's, so the online server (HOR-8709: the beta checks a sim pack a player's game sends, online/src/beta.ts)
// and the desktop app's main process work it out exactly as a page does. dataHash.ts re-exports it all.
/** The extraction's files the simulation reads numbers from. */
export const DATA_FILES = ['monster-catalog.json', 'monsters.json', 'missiles.json', 'monster-missiles.json', 'items.json', 'itemstats.json', 'classes.json', 'hirelings.json', 'timings.json', 'scenery.json', 'tristram.json'] as const;

/**
 * DATA_FILES and the Warlock's (HOR-4429): his rows of the classic manifests, which the simulation reads too. It counts
 * only where it installs him (`"installed": true`): missing, or a classic install's `{ "installed": false }`, it isn't
 * hashed at all, so a classic extraction's hash is the one it always was.
 */
export const HASHED_FILES = [...DATA_FILES, 'warlock.json'] as const;

/** Whether `name`'s text counts in the hash: every DATA_FILE does (a missing one as missing), warlock.json if he's in. */
function counts(name: string, text: string | null) {
  if (name !== 'warlock.json') return true;
  try {
    return text !== null && (JSON.parse(text) as { installed?: unknown } | null)?.installed === true;
  } catch {
    return false;
  }
}

/**
 * The text of `name` the hash reads: its own, but hirelings.json's without its sound names (HOR-9484), its `sounds` and
 * each type's `sounds`, which only the hirelings' hit and death sounds read (merc.ts, audio.ts), never the simulation.
 * A sound mod that lacks a few of them (act2hire.hit, the desert's and barbarian's `hit`) and the Windows and Linux
 * apps' .wav names (desktop/main.ts D2_AUDIO) hash as the standard data, so one pack serves them all. Whitespace and
 * the rest's order are as JSON.stringify writes them; a hirelings.json that isn't a JSON object counts as its text.
 */
function played(name: string, text: string): string {
  if (name !== 'hirelings.json') return text;
  try {
    const manifest = JSON.parse(text) as { sounds?: unknown; types?: Record<string, { sounds?: unknown } | null> } | null;
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return text;
    const { sounds: _sounds, ...rest } = manifest;
    const types = rest.types && typeof rest.types === 'object' && !Array.isArray(rest.types) ? Object.fromEntries(Object.entries(rest.types).map(([type, info]) => [type, soundless(info)])) : rest.types;
    return JSON.stringify(rest.types === undefined ? rest : { ...rest, types });
  } catch {
    return text;
  }
}

/** A hireling type's entry without its `sounds`. */
function soundless(info: unknown): unknown {
  if (!info || typeof info !== 'object' || Array.isArray(info)) return info;
  const { sounds: _sounds, ...rest } = info as { sounds?: unknown };
  return rest;
}

/** FNV-1a, 64 bits as two 32-bit halves, fed UTF-16 units. */
class Fnv64 {
  lo = 0x84222325;
  hi = 0xcbf29ce4;
  feed(s: string) {
    for (let i = 0; i < s.length; i++) {
      const lo = (this.lo ^ s.charCodeAt(i)) >>> 0;
      // × the 64-bit FNV prime, 0x100000001b3 = 2^40 + 0x1b3, kept to 64 bits: lo·0x1b3, plus hi·0x1b3 and lo·2^8 above.
      const low = lo * 0x1b3;
      this.hi = (Math.imul(this.hi, 0x1b3) + Math.floor(low / 0x100000000) + ((lo << 8) >>> 0)) >>> 0;
      this.lo = low >>> 0;
    }
  }
  hex() {
    return this.hi.toString(16).padStart(8, '0') + this.lo.toString(16).padStart(8, '0');
  }
}

/** FNV-1a 64 of `s`'s UTF-16 units (one byte each below 256, so an ASCII string hashes as its bytes do). */
export function fnv1a64(s: string): string {
  const f = new Fnv64();
  f.feed(s);
  return f.hex();
}

/** The hash of each file's name and text in turn (a missing file as missing, warlock.json only with him in, hirelings.json without its sound names): 16 hex digits. */
export function hashTexts(files: readonly (readonly [string, string | null])[]): string {
  const f = new Fnv64();
  for (const [name, text] of files) {
    if (!counts(name, text)) continue;
    f.feed(name);
    f.feed(text === null ? '\u0000missing' : played(name, text));
  }
  return f.hex();
}

