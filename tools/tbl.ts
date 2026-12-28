// D2's string tables (.tbl): the English names behind the keys in the excel files (namestr → "Cap").
import type { Archives } from './mpq.ts';

// Later tables override earlier ones, like the game's patch over expansion over base strings.
const TABLES = ['string', 'expansionstring', 'patchstring'].map((name) => `data\\local\\lng\\eng\\${name}.tbl`);

export function readStrings(archives: Archives): Map<string, string> {
  const strings = new Map<string, string>();
  for (const path of TABLES) {
    const data = archives.read(path);
    if (!data) continue;
    // A table can hold a key twice (patchstring's StrSklTabItem6: "Combat Skills", then "Summoning Skills"): D2's
    // lookup probes the hash table from the key's slot and takes the first, so the first of a table wins.
    const own = new Set<string>();
    for (const [key, value] of parseTbl(data)) {
      if (own.has(key)) continue;
      own.add(key);
      strings.set(key, value);
    }
  }
  return strings;
}

/** A 21-byte header, a uint16 index per string, then 17-byte hash entries pointing at key and value C strings. */
function parseTbl(data: Uint8Array): [string, string][] {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint16(2, true);
  const hashSize = view.getUint32(4, true);
  const text = (at: number) => {
    let end = at;
    while (end < data.length && data[end] !== 0) end++;
    return new TextDecoder('latin1').decode(data.subarray(at, end));
  };
  const entries: [string, string][] = [];
  for (let i = 0, at = 21 + count * 2; i < hashSize; i++, at += 17) {
    if (data[at] === 0) continue;
    entries.push([text(view.getUint32(at + 7, true)), text(view.getUint32(at + 11, true))]);
  }
  return entries;
}
