// A synchronous zlib/deflate decoder (RFC 1950/1951) in plain TypeScript, for the CASC reader's BLTE 'Z' chunks
// (HOR-492). A Web Worker has no synchronous zlib (DecompressionStream is async), and the extractors read
// synchronously, so the browser path needs its own. Node passes node:zlib's inflateSync instead (tools/casc/node.ts),
// which is faster; tests/casc.test.ts checks the two agree.
//
// Written from the RFC. The table-driven decode (one lookup per symbol, the code bit-reversed into the index) is the
// usual technique, as zlib's inflate and fflate (MIT) use it; no code is copied from either.

const LENGTH_BASE = new Uint16Array([3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]);
const LENGTH_EXTRA = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]);
const DIST_BASE = new Uint16Array([1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]);
const DIST_EXTRA = new Uint8Array([0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]);
/** The order the code-length code's lengths come in (RFC 1951 3.2.7). */
const CLEN_ORDER = new Uint8Array([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);

/** A decode table: `table[next bits]` is `symbol << 4 | code length`; `bits` is the longest code. */
interface Table {
  table: Uint16Array;
  bits: number;
}

function buildTable(lengths: Uint8Array, count: number): Table {
  let bits = 0;
  const perLength = new Uint16Array(16);
  for (let i = 0; i < count; i++) {
    perLength[lengths[i]]++;
    if (lengths[i] > bits) bits = lengths[i];
  }
  perLength[0] = 0;
  const next = new Uint16Array(16);
  for (let len = 1, code = 0; len <= 15; len++) {
    code = (code + perLength[len - 1]) << 1;
    next[len] = code;
  }
  const table = new Uint16Array(1 << bits);
  for (let symbol = 0; symbol < count; symbol++) {
    const len = lengths[symbol];
    if (!len) continue;
    const code = next[len]++;
    let reversed = 0;
    for (let i = 0; i < len; i++) reversed |= ((code >> i) & 1) << (len - 1 - i);
    for (let j = reversed; j < table.length; j += 1 << len) table[j] = (symbol << 4) | len;
  }
  return { table, bits };
}

let fixedLit: Table | null = null;
let fixedDist: Table | null = null;
function fixedTables(): [Table, Table] {
  if (!fixedLit || !fixedDist) {
    const lit = new Uint8Array(288);
    lit.fill(8, 0, 144);
    lit.fill(9, 144, 256);
    lit.fill(7, 256, 280);
    lit.fill(8, 280, 288);
    fixedLit = buildTable(lit, 288);
    fixedDist = buildTable(new Uint8Array(30).fill(5), 30);
  }
  return [fixedLit, fixedDist];
}

/** Inflates raw deflate data. `sizeHint` (the decoded size, when the caller knows it) saves the output's regrowth. */
export function inflateRaw(input: Uint8Array, sizeHint = 0): Uint8Array {
  let out = new Uint8Array(sizeHint > 0 ? sizeHint : Math.max(1024, input.length * 4));
  let outPos = 0;
  let pos = 0;
  let bitBuf = 0;
  let bitCount = 0;
  const end = input.length;

  const need = (n: number) => {
    while (bitCount < n) {
      // Past the end the stream reads zeros; a well-formed stream never decodes them (checked at the end).
      bitBuf |= (pos < end ? input[pos] : 0) << bitCount;
      pos++;
      bitCount += 8;
    }
  };
  const take = (n: number) => {
    need(n);
    const value = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCount -= n;
    return value;
  };
  const decode = (t: Table) => {
    need(t.bits);
    const entry = t.table[bitBuf & ((1 << t.bits) - 1)];
    const len = entry & 15;
    if (!len) throw new Error('inflate: bad code');
    bitBuf >>>= len;
    bitCount -= len;
    return entry >> 4;
  };
  const room = (n: number) => {
    if (outPos + n <= out.length) return;
    let size = out.length * 2;
    while (size < outPos + n) size *= 2;
    const grown = new Uint8Array(size);
    grown.set(out.subarray(0, outPos));
    out = grown;
  };

  let last = 0;
  while (!last) {
    last = take(1);
    const type = take(2);
    if (type === 0) {
      // Stored: drop to the byte boundary, then LEN and NLEN.
      bitBuf = 0;
      pos -= bitCount >> 3;
      bitCount = 0;
      if (pos + 4 > end) throw new Error('inflate: truncated stored block');
      const len = input[pos] | (input[pos + 1] << 8);
      const nlen = input[pos + 2] | (input[pos + 3] << 8);
      if ((len ^ 0xffff) !== nlen) throw new Error('inflate: bad stored length');
      pos += 4;
      if (pos + len > end) throw new Error('inflate: truncated stored block');
      room(len);
      out.set(input.subarray(pos, pos + len), outPos);
      outPos += len;
      pos += len;
      continue;
    }
    let lit: Table;
    let dist: Table;
    if (type === 1) [lit, dist] = fixedTables();
    else if (type === 2) {
      const hlit = take(5) + 257;
      const hdist = take(5) + 1;
      const hclen = take(4) + 4;
      const clen = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) clen[CLEN_ORDER[i]] = take(3);
      const clenTable = buildTable(clen, 19);
      const lengths = new Uint8Array(hlit + hdist);
      for (let i = 0; i < hlit + hdist; ) {
        const symbol = decode(clenTable);
        if (symbol < 16) lengths[i++] = symbol;
        else {
          let repeat: number;
          let value = 0;
          if (symbol === 16) {
            if (!i) throw new Error('inflate: repeat with no previous length');
            value = lengths[i - 1];
            repeat = 3 + take(2);
          } else if (symbol === 17) repeat = 3 + take(3);
          else repeat = 11 + take(7);
          if (i + repeat > hlit + hdist) throw new Error('inflate: lengths overrun');
          lengths.fill(value, i, i + repeat);
          i += repeat;
        }
      }
      lit = buildTable(lengths.subarray(0, hlit), hlit);
      dist = buildTable(lengths.subarray(hlit), hdist);
    } else throw new Error('inflate: bad block type');

    // The hot loop: the literal table's fields in locals and the refill inlined (a literal is most symbols).
    const litTable = lit.table;
    const litBits = lit.bits;
    const litMask = (1 << litBits) - 1;
    for (;;) {
      while (bitCount < litBits) {
        bitBuf |= (pos < end ? input[pos] : 0) << bitCount;
        pos++;
        bitCount += 8;
      }
      const entry = litTable[bitBuf & litMask];
      const codeLength = entry & 15;
      if (!codeLength) throw new Error('inflate: bad code');
      bitBuf >>>= codeLength;
      bitCount -= codeLength;
      const symbol = entry >> 4;
      if (symbol < 256) {
        if (outPos >= out.length) room(1);
        out[outPos++] = symbol;
      } else if (symbol === 256) break;
      else {
        const li = symbol - 257;
        if (li >= 29) throw new Error('inflate: bad length symbol');
        const len = LENGTH_BASE[li] + take(LENGTH_EXTRA[li]);
        const di = decode(dist);
        if (di >= 30) throw new Error('inflate: bad distance symbol');
        const distance = DIST_BASE[di] + take(DIST_EXTRA[di]);
        if (distance > outPos) throw new Error('inflate: distance too far back');
        room(len);
        let from = outPos - distance;
        if (distance >= len) {
          out.copyWithin(outPos, from, from + len);
          outPos += len;
        } else for (let i = 0; i < len; i++) out[outPos++] = out[from++];
      }
    }
  }
  if (pos - (bitCount >> 3) > end) throw new Error('inflate: truncated input');
  return outPos === out.length ? out : out.slice(0, outPos);
}

/** Inflates zlib data: the 2-byte header, the deflate stream, then an Adler-32 this doesn't check. */
export function inflateZlib(input: Uint8Array, sizeHint = 0): Uint8Array {
  if (input.length < 2 || (input[0] & 0x0f) !== 8 || ((input[0] << 8) | input[1]) % 31 !== 0) throw new Error('inflate: not a zlib stream');
  if (input[1] & 0x20) throw new Error('inflate: zlib preset dictionary not supported');
  return inflateRaw(input.subarray(2), sizeHint);
}
