// A tiny MPQ archive, built in memory for tests/gameTables.test.ts (HOR-845): format 0, as Diablo II's are, its files
// stored whole (neither compressed nor encrypted) behind the encrypted hash and block tables StormLib reads. Every
// byte is made here; no Blizzard file is involved.

/** Storm's crypt table: 0x500 words from the seed 0x00100001. */
const CRYPT = (() => {
  const table = new Uint32Array(0x500);
  let seed = 0x00100001;
  for (let i = 0; i < 0x100; i++) {
    for (let j = 0, at = i; j < 5; j++, at += 0x100) {
      seed = (seed * 125 + 3) % 0x2aaaab;
      const high = (seed & 0xffff) << 16;
      seed = (seed * 125 + 3) % 0x2aaaab;
      table[at] = (high | (seed & 0xffff)) >>> 0;
    }
  }
  return table;
})();

/** Storm's string hash of `name` (upper-cased, `/` as `\`) of a type: 0 the table index, 1 and 2 the name checks, 3 a key. */
function hashString(name: string, type: number) {
  let seed1 = 0x7fed7fed;
  let seed2 = 0xeeeeeeee;
  for (const c of name.toUpperCase().replace(/\//g, '\\')) {
    const ch = c.charCodeAt(0);
    seed1 = (CRYPT[type * 0x100 + ch] ^ (seed1 + seed2)) >>> 0;
    seed2 = (ch + seed1 + seed2 + (seed2 << 5) + 3) >>> 0;
  }
  return seed1;
}

/** Storm's encryption of whole words with `key`. */
function encrypt(words: Uint32Array, key: number) {
  let seed = 0xeeeeeeee;
  for (let i = 0; i < words.length; i++) {
    seed = (seed + CRYPT[0x400 + (key & 0xff)]) >>> 0;
    const plain = words[i];
    words[i] = (plain ^ (key + seed)) >>> 0;
    key = ((((~key << 0x15) >>> 0) + 0x11111111) | (key >>> 0x0b)) >>> 0;
    seed = (plain + seed + (seed << 5) + 3) >>> 0;
  }
}

/**
 * An MPQ holding `files` (MPQ paths, `data\global\excel\monstats.txt`, to their bytes). The `damaged` ones are marked
 * compressed over bytes that aren't, the way a bad sector leaves a file: StormLib can't read them (HOR-2702).
 */
export function buildMpq(files: Record<string, Uint8Array | string>, damaged: string[] = []): Uint8Array {
  const entries = Object.entries(files).map(([name, data]) => [name, typeof data === 'string' ? new TextEncoder().encode(data) : data] as const);
  let slots = 4;
  while (slots < entries.length * 2) slots *= 2;
  const header = 32;
  const body = entries.reduce((n, [, data]) => n + data.length, 0);
  const hashAt = header + body;
  const blockAt = hashAt + slots * 16;
  const size = blockAt + entries.length * 16;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out.set([0x4d, 0x50, 0x51, 0x1a]);
  view.setUint32(4, header, true);
  view.setUint32(8, size, true);
  view.setUint16(12, 0, true);
  // Sectors of 512 << 3 bytes.
  view.setUint16(14, 3, true);
  view.setUint32(16, hashAt, true);
  view.setUint32(20, blockAt, true);
  view.setUint32(24, slots, true);
  view.setUint32(28, entries.length, true);

  const hashes = new Uint32Array(slots * 4).fill(0xffffffff);
  const blocks = new Uint32Array(entries.length * 4);
  let at = header;
  entries.forEach(([name, data], i) => {
    out.set(data, at);
    // Exists, and, for a damaged one, compressed (MPQ_FILE_COMPRESS): its first words read as a sector offset table.
    blocks.set([at, data.length, data.length, damaged.includes(name) ? 0x80000200 : 0x80000000], i * 4);
    at += data.length;
    let slot = hashString(name, 0) & (slots - 1);
    while (hashes[slot * 4 + 3] !== 0xffffffff) slot = (slot + 1) & (slots - 1);
    // The two name checks, locale and platform (0, neutral), the block.
    hashes.set([hashString(name, 1), hashString(name, 2), 0, i], slot * 4);
  });
  encrypt(hashes, hashString('(hash table)', 3));
  encrypt(blocks, hashString('(block table)', 3));
  out.set(new Uint8Array(hashes.buffer), hashAt);
  out.set(new Uint8Array(blocks.buffer), blockAt);
  return out;
}
