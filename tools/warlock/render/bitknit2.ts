// BitKnit2, the compression of Granny .gr2 sections D2R's models, skeleton and animations use (section format 4).
//
// Vendored from CarbonEngineJS runtime (src/resource/formats/gr2/core/bitknit2.js, commit 399644b2, MIT; see NOTICES
// beside this file) and typed. Upstream's header: BitKnit2 is RAD Game Tools' format; this is not RAD code. The decoder
// was written solely from a facts-only format specification by an isolated party with no access to any other BitKnit
// implementation, then validated byte-exact against 539 real .gr2 streams.

const TOTAL = 0x8000;
const QUANTUM_BYTES = 0x10000;
const MAGIC = 0x75b1;

/**
 * Bytes as a valid BitKnit2 stream made only of raw (stored) quanta: the decoder's raw branch inverted. Larger than its
 * input; the tests use it to check the decoder without game files.
 */
export function encodeBitKnit2Raw(bytes: Uint8Array): Uint8Array {
  if (!bytes.length) return new Uint8Array();
  const quantumCount = Math.ceil(bytes.length / QUANTUM_BYTES);
  const out = new Uint8Array(2 + quantumCount * 2 + bytes.length + (bytes.length & 1));
  out[0] = MAGIC & 0xff;
  out[1] = MAGIC >>> 8;
  let source = 0;
  let target = 2;
  while (source < bytes.length) {
    target += 2; // the zero word that marks a raw quantum
    const length = Math.min(QUANTUM_BYTES, bytes.length - source);
    out.set(bytes.subarray(source, source + length), target);
    source += length;
    target += length;
    if (length & 1) target++;
  }
  return out;
}

// Powers of two as exact doubles. The entropy states are unsigned 32-bit: floor division by these avoids JavaScript's
// signed shifts.
const POW2 = new Float64Array(33);
for (let i = 0; i <= 32; i++) POW2[i] = Math.pow(2, i);

/** An adaptive frequency table over `symbolCount` symbols, rebuilt every 1024 observations. */
class FrequencyModel {
  readonly symbolCount: number;
  readonly cum: Uint16Array;
  readonly acc: Uint16Array;
  readonly lookup = new Uint16Array(1024);
  readonly inc: number;
  readonly lastInc: number;
  tick = 0;

  constructor(symbolCount: number, minProbCount: number) {
    const V = symbolCount;
    const E = V - minProbCount;
    const cum = new Uint16Array(V + 1);
    for (let i = 0; i < E; i++) cum[i] = Math.floor(((TOTAL - minProbCount) * i) / E);
    for (let i = E; i <= V; i++) cum[i] = TOTAL - V + i;
    this.symbolCount = V;
    this.cum = cum;
    this.acc = new Uint16Array(V).fill(1);
    this.inc = Math.floor((TOTAL - V) / 1024);
    this.lastInc = 1 + TOTAL - V - this.inc * 1024;
    this.rebuildLookup();
  }

  rebuildLookup() {
    let s = 0;
    for (let k = 0; k < 1024; k++) {
      const threshold = k * 32;
      while (threshold >= this.cum[s + 1]) s++;
      this.lookup[k] = s;
    }
  }

  observe(sym: number) {
    const acc = this.acc;
    acc[sym] += this.inc;
    this.tick = (this.tick + 1) & 1023;
    if (this.tick !== 0) return;
    acc[sym] += this.lastInc;
    const cum = this.cum;
    let run = 0;
    for (let i = 1; i <= this.symbolCount; i++) {
      run += acc[i - 1];
      cum[i] += (run - cum[i]) >> 1;
      acc[i - 1] = 1;
    }
    this.rebuildLookup();
  }
}

/** Decompresses a BitKnit2 stream to exactly `expandedSize` bytes; throws on a corrupt or short stream. */
export function decompressBitKnit2(bytes: Uint8Array, expandedSize: number): Uint8Array {
  const out = new Uint8Array(expandedSize);
  if (expandedSize === 0) return out;
  const wordCount = bytes.length >>> 1;
  let wordIndex = 0;
  const nextWord = () => {
    if (wordIndex >= wordCount) throw new Error('BitKnit2: source underflow');
    const p = wordIndex * 2;
    wordIndex++;
    return bytes[p] | (bytes[p + 1] << 8);
  };
  if (nextWord() !== MAGIC) throw new Error('BitKnit2: bad magic word');

  // Nine adaptive models made at the stream's start; they keep adapting across quantum boundaries.
  const commandModels = [0, 1, 2, 3].map(() => new FrequencyModel(300, 36));
  const cacheRefModels = [0, 1, 2, 3].map(() => new FrequencyModel(40, 0));
  const exponentModel = new FrequencyModel(21, 0);
  // Recent-offset cache: eight entries and a packed 4-bit-per-rank order word (rank 0 = most recent).
  const recentOffsets = new Float64Array(8).fill(1);
  let recentOrder = 0x76543210;
  // The distance literal deltas read against; every match distance replaces it.
  let deltaOffset = 1;
  // Two interleaved entropy states, swapped after every operation.
  let stateA = 0;
  let stateB = 0;

  const initEntropyStates = () => {
    let merged = nextWord() * 0x10000 + nextWord();
    const split = merged & 15;
    merged = Math.floor(merged / 16);
    if (merged < 0x10000) merged = merged * 0x10000 + nextWord();
    stateA = split === 0 ? merged : Math.floor(merged / POW2[split]);
    if (stateA < 0x10000) stateA = stateA * 0x10000 + nextWord();
    const modulus = POW2[16 + split];
    stateB = (((merged % 0x10000) * 0x10000 + nextWord()) % modulus) + modulus;
  };
  const popBits = (n: number) => {
    const value = stateA % POW2[n];
    stateA = Math.floor(stateA / POW2[n]);
    if (stateA < 0x10000) stateA = stateA * 0x10000 + nextWord();
    const t = stateA;
    stateA = stateB;
    stateB = t;
    return value;
  };
  const popSymbol = (model: FrequencyModel) => {
    const cum = model.cum;
    const code = stateA & (TOTAL - 1);
    let sym = model.lookup[code >>> 5];
    while (code >= cum[sym + 1]) sym++;
    stateA = Math.floor(stateA / TOTAL) * (cum[sym + 1] - cum[sym]) + (code - cum[sym]);
    if (stateA < 0x10000) stateA = stateA * 0x10000 + nextWord();
    model.observe(sym);
    const t = stateA;
    stateA = stateB;
    stateB = t;
    return sym;
  };

  let offset = 0;
  while (offset < expandedSize) {
    const quantumEnd = Math.min(expandedSize, offset - (offset % QUANTUM_BYTES) + QUANTUM_BYTES);
    if (wordIndex >= wordCount) throw new Error('BitKnit2: source underflow');
    const peek = bytes[wordIndex * 2] | (bytes[wordIndex * 2 + 1] << 8);
    if (peek === 0) {
      // A raw quantum: the zero word, then the bytes as they stand. With an odd length the last word's high byte isn't
      // consumed and the next quantum starts at that word.
      wordIndex++;
      const length = Math.min((wordCount - wordIndex) * 2, quantumEnd - offset);
      const start = wordIndex * 2;
      out.set(bytes.subarray(start, start + length), offset);
      offset += length;
      wordIndex += length >> 1;
      continue;
    }
    initEntropyStates();
    if (offset === 0) {
      out[0] = popBits(8);
      offset = 1;
    }
    while (offset < quantumEnd) {
      const phase = offset & 3;
      const command = popSymbol(commandModels[phase]);
      if (command < 256) {
        // A literal: a byte delta against the byte one last-match-distance behind.
        out[offset] = (command + out[offset - deltaOffset]) & 0xff;
        offset++;
        continue;
      }
      let copyLength: number;
      if (command < 288) copyLength = command - 254;
      else {
        const n = command - 287;
        copyLength = POW2[n] + popBits(n) + 32;
      }
      const ref = popSymbol(cacheRefModels[phase]);
      let copyOffset: number;
      if (ref < 8) {
        // A recent-offset hit at rank `ref`, promoted to rank 0 (ranks 0..ref-1 shift up one nibble).
        const shift = 4 * ref;
        const slot = (recentOrder >>> shift) & 15;
        copyOffset = recentOffsets[slot];
        if (ref === 7) recentOrder = ((recentOrder << 4) | slot) >>> 0;
        else if (ref > 0) {
          const mask = (16 << shift) - 1;
          recentOrder = ((recentOrder & ~mask) | (((recentOrder << 4) | slot) & mask)) >>> 0;
        }
      } else {
        // An explicit distance: an exponent symbol, mantissa bits, and past 16 one raw word as the low 16 bits.
        const n = popSymbol(exponentModel);
        let extra = popBits(n & 15);
        if (n >= 16) extra = extra * 0x10000 + nextWord();
        copyOffset = 32 * POW2[n] + extra * 32 + ref - 39;
        // The rank-7 slot takes the rank-6 slot's value, then the rank-6 slot the new distance; the order stays.
        const slot7 = (recentOrder >>> 28) & 15;
        const slot6 = (recentOrder >>> 24) & 15;
        recentOffsets[slot7] = recentOffsets[slot6];
        recentOffsets[slot6] = copyOffset;
      }
      deltaOffset = copyOffset;
      const src = offset - copyOffset;
      if (src < 0) throw new Error('BitKnit2: match source before output start');
      // Byte by byte, ascending: an overlapping copy repeats its pattern.
      for (let i = 0; i < copyLength; i++) out[offset + i] = out[src + i];
      offset += copyLength;
    }
    if (stateA !== 0x10000 && stateB !== 0x10000) throw new Error('BitKnit2: corrupt quantum end state');
  }
  return out;
}
