// A pure-TypeScript reader for Granny .gr2 files, the format of D2R's HD models, skeletons and animations.
//
// Vendored from CarbonEngineJS runtime (src/resource/formats/gr2/core/reader.js, commit 399644b2, MIT; see NOTICES
// beside this file), typed, and changed in three ways for the Warlock bake:
// - members are read lazily, on first access, so a file's unused parts (a material's Maya node data, the 300-odd
//   animations a bake doesn't play) are never built: combined.animations alone took a gigabyte read eagerly;
// - flat numeric arrays (indices, curve knots) come as typed arrays, and arrays of flat numeric records (vertices) as
//   their bytes with a column reader (`rawColumn`), not an object per element;
// - Oodle1 sections, which D2R doesn't use, are refused rather than decoded.
// The reader walks Granny's embedded reflection type tree, applies the pointer fixups, decompresses sections and
// returns the root object.
import { decompressBitKnit2 } from './bitknit2.ts';

/** Granny's granny_member_type ids. */
const M = {
  End: 0,
  Inline: 1,
  Reference: 2,
  ReferenceToArray: 3,
  ArrayOfReferences: 4,
  VariantReference: 5,
  UnsupportedRemove: 6,
  ReferenceToVariantArray: 7,
  String: 8,
  Transform: 9,
  Real32: 10,
  Int8: 11,
  UInt8: 12,
  BinormalInt8: 13,
  NormalUInt8: 14,
  Int16: 15,
  UInt16: 16,
  BinormalInt16: 17,
  NormalUInt16: 18,
  Int32: 19,
  UInt32: 20,
  Real16: 21,
  EmptyReference: 22,
} as const;

const TRANSFORM_SIZE = 68;
/** File magic to pointer size: 32-bit and 64-bit little-endian files. */
const MAGICS: Record<string, number> = { '29de6cc0baa4532b25f5b7a5f666e2ee': 4, e59b495e6f631f141e13eba990beedc4: 8 };

export interface GrTransform {
  flags: number;
  position: number[];
  orientation: number[];
  scaleShear: number[];
}

export interface GrMember {
  name: string;
  type: number;
  arrayWidth: number;
}

/** An array of flat numeric records, kept as its bytes: read a member's values with `rawColumn`. */
export interface GrRaw {
  readonly raw: true;
  count: number;
  stride: number;
  members: (GrMember & { offset: number })[];
  bytes: Uint8Array;
}

export type GrTyped = Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array;
export type GrValue = null | number | string | number[] | GrTransform | GrTyped | GrRaw | GrObject | GrValue[];
export interface GrObject {
  readonly [name: string]: GrValue;
}

export interface Gr2File {
  version: number;
  root: GrObject;
}

function hex(bytes: Uint8Array) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function half2float(h: number) {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  if (e === 0x1f) return f ? NaN : s ? -Infinity : Infinity;
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}

function numericStride(type: number) {
  switch (type) {
    case M.Real32:
    case M.Int32:
    case M.UInt32:
      return 4;
    case M.Int16:
    case M.UInt16:
    case M.BinormalInt16:
    case M.NormalUInt16:
    case M.Real16:
      return 2;
    default:
      return 1;
  }
}

/** One numeric value as Granny stores it: normalized types stay raw integers, the caller scales them. */
function numericAt(dv: DataView, type: number, o: number): number {
  switch (type) {
    case M.Real32:
      return dv.getFloat32(o, true);
    case M.Int32:
      return dv.getInt32(o, true);
    case M.UInt32:
      return dv.getUint32(o, true);
    case M.Int16:
    case M.BinormalInt16:
      return dv.getInt16(o, true);
    case M.UInt16:
    case M.NormalUInt16:
      return dv.getUint16(o, true);
    case M.Real16:
      return half2float(dv.getUint16(o, true));
    case M.Int8:
    case M.BinormalInt8:
      return dv.getInt8(o);
    default:
      return dv.getUint8(o);
  }
}

const TYPED: Partial<Record<number, { new (buffer: ArrayBuffer): GrTyped; BYTES_PER_ELEMENT: number }>> = {
  [M.Int8]: Int8Array,
  [M.UInt8]: Uint8Array,
  [M.Int16]: Int16Array,
  [M.UInt16]: Uint16Array,
  [M.Int32]: Int32Array,
  [M.UInt32]: Uint32Array,
  [M.Real32]: Float32Array,
};

const isNumeric = (type: number) => type >= M.Real32 && type <= M.Real16;

/** Reads a .gr2 file. Nothing past the root's members is decoded until it's read. */
export function readGr2(buf: Uint8Array): Gr2File {
  const head = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const fu32 = (o: number) => head.getUint32(o, true);
  const magic = hex(buf.subarray(0, 16));
  const P = MAGICS[magic];
  if (!P) throw new Error('Unknown .gr2 magic ' + magic);
  const MEMBER_DEF_SIZE = 20 + 3 * P;
  const H = 32;
  const version = fu32(H);
  const secBase = H + fu32(H + 12);
  const secCount = fu32(H + 16);
  const rootTypeSec = fu32(H + 20);
  const rootTypeOff = fu32(H + 24);
  const rootObjSec = fu32(H + 28);
  const rootObjOff = fu32(H + 32);

  const secs = Array.from({ length: secCount }, (_, i) => {
    const b = secBase + i * 44;
    return {
      format: fu32(b),
      dataOffset: fu32(b + 4),
      dataSize: fu32(b + 8),
      expandedSize: fu32(b + 12),
      pFixOff: fu32(b + 28),
      pFixCnt: fu32(b + 32),
    };
  });
  // All sections decompressed into one address space, each at the running total of the sizes before it.
  const sectionBase: number[] = [];
  let total = 0;
  for (const s of secs) {
    sectionBase.push(total);
    total += s.expandedSize;
  }
  const mem = new Uint8Array(total);
  secs.forEach((s, i) => {
    const raw = buf.subarray(s.dataOffset, s.dataOffset + s.dataSize);
    if (s.format === 0) mem.set(raw, sectionBase[i]);
    else if (s.format === 4) mem.set(decompressBitKnit2(raw, s.expandedSize), sectionBase[i]);
    else throw new Error(`.gr2 section compression ${s.format} isn't supported (only none and BitKnit2)`);
  });
  const dv = new DataView(mem.buffer);
  const u32 = (o: number) => dv.getUint32(o, true);
  const i32 = (o: number) => dv.getInt32(o, true);
  const f32 = (o: number) => dv.getFloat32(o, true);

  // Pointer fixups: where in the address space each stored pointer points.
  const reloc = new Map<number, number>();
  secs.forEach((s, i) => {
    if (s.pFixCnt === 0) return;
    const rel =
      s.format === 4
        ? decompressBitKnit2(buf.subarray(s.pFixOff + 4, s.pFixOff + 4 + fu32(s.pFixOff)), s.pFixCnt * 12)
        : buf.subarray(s.pFixOff, s.pFixOff + s.pFixCnt * 12);
    const rdv = new DataView(rel.buffer, rel.byteOffset, rel.byteLength);
    for (let k = 0; k < s.pFixCnt; k++) {
      const b = k * 12;
      reloc.set(sectionBase[i] + rdv.getUint32(b, true), sectionBase[rdv.getUint32(b + 4, true)] + rdv.getUint32(b + 8, true));
    }
  });
  const NULL = -1;
  const ptr = (g: number) => reloc.get(g) ?? NULL;

  const utf8 = new TextDecoder('utf-8');
  const readString = (g: number) => {
    if (g < 0) return null;
    let end = g;
    while (end < mem.length && mem[end] !== 0) end++;
    return utf8.decode(mem.subarray(g, end));
  };

  interface Member extends GrMember {
    refType: number;
  }
  const typeCache = new Map<number, Member[]>();
  const readType = (g: number) => {
    let members = typeCache.get(g);
    if (members) return members;
    members = [];
    for (let t = g; u32(t) !== M.End; t += MEMBER_DEF_SIZE) {
      members.push({ type: u32(t), name: readString(ptr(t + 4)) ?? '', refType: ptr(t + 4 + P), arrayWidth: i32(t + 4 + 2 * P) });
      if (members.length > 4096) throw new Error('.gr2 type member overflow');
    }
    typeCache.set(g, members);
    return members;
  };

  const sizeCache = new Map<number, number>();
  const objectSize = (typeOff: number): number => {
    const cached = sizeCache.get(typeOff);
    if (cached !== undefined) return cached;
    sizeCache.set(typeOff, 0); // a type that holds itself inline would never end
    let size = 0;
    for (const m of readType(typeOff)) size += memberSize(m);
    sizeCache.set(typeOff, size);
    return size;
  };
  const memberSize = (m: Member): number => {
    const w = m.arrayWidth > 0 ? m.arrayWidth : 1;
    switch (m.type) {
      case M.Inline:
        return objectSize(m.refType) * w;
      case M.Reference:
      case M.String:
        return P;
      case M.EmptyReference:
        return 4;
      case M.ReferenceToArray:
      case M.ArrayOfReferences:
        return 4 + P;
      case M.VariantReference:
        return 2 * P;
      case M.ReferenceToVariantArray:
        return 2 * P + 4;
      case M.Transform:
        return TRANSFORM_SIZE;
      default:
        return isNumeric(m.type) ? numericStride(m.type) * w : 0;
    }
  };

  const numeric = (m: Member, off: number) => {
    const w = m.arrayWidth > 0 ? m.arrayWidth : 1;
    if (w === 1) return numericAt(dv, m.type, off);
    const stride = numericStride(m.type);
    return Array.from({ length: w }, (_, i) => numericAt(dv, m.type, off + i * stride));
  };
  const readTransform = (o: number): GrTransform => ({
    flags: u32(o),
    position: [f32(o + 4), f32(o + 8), f32(o + 12)],
    orientation: [f32(o + 16), f32(o + 20), f32(o + 24), f32(o + 28)],
    scaleShear: Array.from({ length: 9 }, (_, i) => f32(o + 32 + 4 * i)),
  });
  // An array of one plain numeric member, as a typed array over a copy of its bytes.
  const readTypedArray = (typeOff: number, p: number, count: number): GrTyped | null => {
    const members = readType(typeOff);
    if (members.length !== 1 || members[0].arrayWidth > 1) return null;
    const Typed = TYPED[members[0].type];
    if (!Typed) return null;
    if (count <= 0 || p < 0) return new Typed(new ArrayBuffer(0));
    return new Typed(mem.slice(p, p + count * Typed.BYTES_PER_ELEMENT).buffer);
  };
  const readRawArray = (typeOff: number, p: number, count: number): GrRaw | null => {
    const members = readType(typeOff);
    if (!members.length || !members.every((m) => isNumeric(m.type))) return null;
    const stride = objectSize(typeOff);
    let offset = 0;
    const layout = members.map((m) => {
      const at = offset;
      offset += memberSize(m);
      return { name: m.name, type: m.type, arrayWidth: m.arrayWidth, offset: at };
    });
    const bytes = count > 0 && p >= 0 ? mem.slice(p, p + count * stride) : new Uint8Array(0);
    return { raw: true, count, stride, members: layout, bytes };
  };

  const objCache = new Map<string, GrObject>();
  const readObject = (typeOff: number, objOff: number): GrObject | null => {
    if (typeOff < 0 || objOff < 0) return null;
    const key = typeOff + ':' + objOff;
    const cached = objCache.get(key);
    if (cached) return cached;
    const obj: Record<string, GrValue> = {};
    objCache.set(key, obj);
    let field = objOff;
    for (const m of readType(typeOff)) {
      let name = m.name || '_';
      // Maya's exports repeat names; later ones get a NUL and a count, as upstream names them.
      if (Object.hasOwn(obj, name)) {
        let n = 2;
        while (Object.hasOwn(obj, name + '\x00' + n)) n++;
        name = name + '\x00' + n;
      }
      const at = field;
      field += memberSize(m);
      // Each member decodes on its first read and then stays a plain value.
      Object.defineProperty(obj, name, {
        enumerable: true,
        configurable: true,
        get() {
          const value = readMember(m, at);
          Object.defineProperty(obj, name, { value, enumerable: true });
          return value;
        },
      });
    }
    return obj;
  };

  const readMember = (m: Member, field: number): GrValue => {
    switch (m.type) {
      case M.String:
        return readString(ptr(field));
      case M.Reference:
        return readObject(m.refType, ptr(field));
      case M.Transform:
        return readTransform(field);
      case M.Inline: {
        if (m.arrayWidth <= 1) return readObject(m.refType, field);
        const size = objectSize(m.refType);
        return Array.from({ length: m.arrayWidth }, (_, i) => readObject(m.refType, field + i * size));
      }
      case M.ReferenceToArray: {
        const count = i32(field);
        const p = ptr(field + 4);
        const typed = readTypedArray(m.refType, p, count);
        if (typed) return typed;
        const size = objectSize(m.refType);
        return Array.from({ length: count }, (_, i) => readObject(m.refType, p + i * size));
      }
      case M.ArrayOfReferences: {
        const count = i32(field);
        const p = ptr(field + 4);
        return Array.from({ length: count }, (_, i) => readObject(m.refType, ptr(p + i * P)));
      }
      case M.VariantReference:
        return readObject(ptr(field), ptr(field + P));
      case M.ReferenceToVariantArray: {
        const vt = ptr(field);
        const count = i32(field + P);
        const p = ptr(field + P + 4);
        if (vt < 0) return [];
        const raw = readRawArray(vt, p, count);
        if (raw) return raw;
        const size = objectSize(vt);
        return Array.from({ length: count }, (_, i) => readObject(vt, p + i * size));
      }
      default:
        return isNumeric(m.type) ? numeric(m, field) : null;
    }
  };

  const root = readObject(sectionBase[rootTypeSec] + rootTypeOff, sectionBase[rootObjSec] + rootObjOff);
  if (!root) throw new Error('.gr2 file has no root object');
  return { version, root };
}

/** One member of every record in a raw array, `arrayWidth` values per record, as Granny stores them. */
export function rawColumn(raw: GrRaw, name: string): { width: number; values: Float64Array } {
  const member = raw.members.find((m) => m.name === name);
  if (!member) throw new Error(`.gr2 records have no ${name}`);
  const width = member.arrayWidth > 0 ? member.arrayWidth : 1;
  const step = numericStride(member.type);
  const dv = new DataView(raw.bytes.buffer, raw.bytes.byteOffset, raw.bytes.byteLength);
  const values = new Float64Array(raw.count * width);
  for (let i = 0; i < raw.count; i++)
    for (let j = 0; j < width; j++) values[i * width + j] = numericAt(dv, member.type, i * raw.stride + member.offset + j * step);
  return { width, values };
}

// Narrowing reads: each names what it expected, so a changed D2R file fails with a message rather than a NaN.

export function grObject(value: GrValue | undefined, what: string): GrObject {
  if (value && typeof value === 'object' && !Array.isArray(value) && !ArrayBuffer.isView(value) && !('raw' in value))
    return value as GrObject;
  throw new Error(`.gr2: ${what} isn't an object`);
}

export function grList(value: GrValue | undefined, what: string): GrValue[] {
  if (Array.isArray(value)) return value as GrValue[];
  throw new Error(`.gr2: ${what} isn't a list`);
}

export function grNumber(value: GrValue | undefined, what: string): number {
  if (typeof value === 'number') return value;
  throw new Error(`.gr2: ${what} isn't a number`);
}

export function grString(value: GrValue | undefined, what: string): string {
  if (typeof value === 'string') return value;
  throw new Error(`.gr2: ${what} isn't a string`);
}

/** Numbers: an inline numeric array, a typed array, or a list of one-number records ({ Int16: 3 }). */
export function grNumbers(value: GrValue | undefined, what: string): ArrayLike<number> {
  if (ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value))
    return value.map((v, i) => {
      if (typeof v === 'number') return v;
      const values = Object.values(grObject(v, `${what}[${i}]`));
      if (values.length === 1) return grNumber(values[0], `${what}[${i}]`);
      throw new Error(`.gr2: ${what}[${i}] isn't a number`);
    });
  throw new Error(`.gr2: ${what} isn't a list of numbers`);
}

export function grRaw(value: GrValue | undefined, what: string): GrRaw {
  if (value && typeof value === 'object' && 'raw' in value && value.raw === true) return value as GrRaw;
  throw new Error(`.gr2: ${what} isn't a numeric record array`);
}

export function grTransform(value: GrValue | undefined, what: string): GrTransform {
  if (value && typeof value === 'object' && 'scaleShear' in value) return value as GrTransform;
  throw new Error(`.gr2: ${what} isn't a transform`);
}
