/** Reads little-endian bit fields, least significant bit first, the way D2's DCC streams are packed. */
export class BitReader {
  private data: Uint8Array;
  private position: number;

  constructor(data: Uint8Array, bitOffset = 0) {
    this.data = data;
    this.position = bitOffset;
  }

  bits(count: number) {
    // As many of the wanted bits as the current byte has left, a byte at a time.
    let value = 0;
    for (let got = 0; got < count; ) {
      const shift = this.position & 7;
      const take = Math.min(8 - shift, count - got);
      const byte = this.data[this.position >> 3] ?? 0;
      value |= ((byte >> shift) & ((1 << take) - 1)) << got;
      got += take;
      this.position += take;
    }
    return value >>> 0;
  }

  signed(count: number) {
    const value = this.bits(count);
    return count > 0 && value >= 2 ** (count - 1) ? value - 2 ** count : value;
  }

  skip(count: number) {
    this.position += count;
  }

  /** An independent reader starting where this one is now. */
  fork() {
    return new BitReader(this.data, this.position);
  }
}
