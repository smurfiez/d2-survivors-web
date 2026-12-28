// A monster page drawn as another page in other colours (HOR-706, tools/recolor.ts): the base page's PNG with the
// variant's palette put in its PLTE and tRNS, which the browser then decodes as any PNG. The same pixels as the
// variant's own file, without downloading it.

/**
 * A page drawn from a PNG: the base page's file, and the RGBA its palette entries become, base64 (4 bytes a colour).
 * A base itself has its own file and no palette: it loads as its PNG, not its WebP twin, so the one download serves it
 * and the recolours drawn from it.
 */
export interface PageRecolor {
  base: string;
  palette: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Uint8Array) {
  const out = new Uint8Array(12 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

function fromBase64(text: string) {
  const binary = atob(text);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/**
 * `png` (an indexed PNG) with its palette replaced by `palette` (RGBA, base64, one colour per entry of its PLTE): a new
 * PLTE, and a tRNS up to the last entry that isn't opaque. Everything else is the PNG's own. Throws on anything but an
 * indexed PNG whose PLTE has as many entries.
 */
export function recolorPng(png: Uint8Array, palette: string): Uint8Array<ArrayBuffer> {
  const rgba = fromBase64(palette);
  const entries = rgba.length / 4;
  const plte = new Uint8Array(entries * 3);
  let opaqueFrom = 0;
  for (let i = 0; i < entries; i++) {
    plte.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
    if (rgba[i * 4 + 3] !== 255) opaqueFrom = i + 1;
  }
  const trns = Uint8Array.from({ length: opaqueFrom }, (_, i) => rgba[i * 4 + 3]);
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let replaced = false;
  for (let p = 8; p + 12 <= png.length; ) {
    const length = view.getUint32(p);
    const kind = String.fromCharCode(png[p + 4], png[p + 5], png[p + 6], png[p + 7]);
    if (kind === 'IHDR' && png[p + 17] !== 3) throw new Error('not an indexed PNG');
    if (kind === 'PLTE') {
      if (length !== plte.length) throw new Error(`palette of ${length / 3} colours, not ${entries}`);
      parts.push(chunk('PLTE', plte));
      if (trns.length) parts.push(chunk('tRNS', trns));
      replaced = true;
    } else if (kind !== 'tRNS') parts.push(png.subarray(p, p + 12 + length));
    p += 12 + length;
    if (kind === 'IEND') break;
  }
  if (!replaced) throw new Error('no palette');
  const out = new Uint8Array(new ArrayBuffer(parts.reduce((n, part) => n + part.length, 0)));
  parts.reduce((at, part) => (out.set(part, at), at + part.length), 0);
  return out;
}
