// Granny animation curves: every packed curve format decoded to knots and controls, and a sampler.
//
// Vendored from CarbonEngineJS runtime (src/resource/formats/gr2/core/curves.js, commit 399644b2, MIT; see NOTICES
// beside this file) and typed. Upstream's note: authored by cppctamber, written by hand while reading LSLib (Norbyte,
// MIT, LSLib/Granny/Model/CurveData), whose copyright and permission notice NOTICES carries too. Here a curve is read
// straight from the .gr2 node (`curveFromGr2`) rather than from upstream's JSON form.
import { grNumber, grNumbers, grObject, type GrObject, type GrValue } from './gr2.ts';

const fr = Math.fround;

/** A curve's packed fields, by upstream's lower-camel names. */
export interface CurveInput {
  format: number;
  degree: number;
  dimension?: number;
  controls?: ArrayLike<number>;
  knots?: ArrayLike<number>;
  knotsControls?: ArrayLike<number>;
  controlScaleOffsets?: ArrayLike<number>;
  controlScales?: ArrayLike<number>;
  controlOffsets?: ArrayLike<number>;
  controlScale?: number;
  controlOffset?: number;
  oneOverKnotScale?: number;
  oneOverKnotScaleTrunc?: number;
  scaleOffsetTableEntries?: number;
}

export interface Curve {
  knots: ArrayLike<number>;
  controls: ArrayLike<number>;
  degree: number;
  dimension: number;
}

interface Decoded {
  knots: ArrayLike<number>;
  controls: ArrayLike<number>;
  dimension: number;
}

/** The GR2 curve node ({ CurveDataHeader_<Format>: { Format, Degree }, ...fields }) as a CurveInput. */
export function curveFromGr2(curveData: GrObject): CurveInput {
  const entries = Object.entries(curveData);
  const header = grObject(entries[0]?.[1], 'curve header');
  const out: Record<string, GrValue | ArrayLike<number> | number> = {
    format: grNumber(header.Format, 'curve format'),
    degree: grNumber(header.Degree, 'curve degree'),
  };
  for (const [key, value] of entries.slice(1)) {
    const name = key[0].toLowerCase() + key.slice(1);
    out[name] = typeof value === 'number' ? value : grNumbers(value, 'curve ' + key);
  }
  return out as unknown as CurveInput;
}

/** The knot scale from its top 16 bits, as the truncated formats store it. */
export function knotScaleFromTrunc(trunc: number) {
  return new Float32Array(new Uint32Array([trunc << 16]).buffer)[0];
}

function knotsFromControls(kc: ArrayLike<number>, count: number, scale: number) {
  const out = new Array<number>(count);
  for (let i = 0; i < count; i++) out[i] = fr(kc[i] / scale);
  return out;
}

function identityControls(dimension: number) {
  if (dimension === 3) return [0, 0, 0];
  if (dimension === 4) return [0, 0, 0, 1];
  if (dimension === 9) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  throw new Error(`Granny curve: invalid dimension ${dimension}`);
}

function exactDiv(numerator: number, divisor: number, what: string) {
  const v = numerator / divisor;
  if (!Number.isInteger(v)) throw new Error(`Granny curve ${what}: ${numerator} is not divisible by ${divisor}`);
  return v;
}

const floats = (a: ArrayLike<number> | undefined) => Array.from(a ?? [], fr);
const need = <T>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new Error('Granny curve: no ' + what);
  return v;
};

function decodeDaKeyframes32f(c: CurveInput, dimension: number): Decoded {
  const dim = c.dimension || dimension;
  const controls = floats(c.controls);
  const count = exactDiv(controls.length, dim, 'DaKeyframes32f controls/dimension');
  return { knots: Array.from({ length: count }, (_, i) => i), controls, dimension: dim };
}

function decodeDaK32fC32f(c: CurveInput, dimension: number): Decoded {
  const knots = floats(c.knots);
  const controls = floats(c.controls);
  const dim = knots.length ? exactDiv(controls.length, knots.length, 'DaK32fC32f controls/knots') : dimension;
  return { knots, controls, dimension: dim };
}

function decodeDaIdentity(c: CurveInput, dimension: number): Decoded {
  const dim = c.dimension || dimension;
  return { knots: [0], controls: identityControls(dim), dimension: dim };
}

function decodeDaConstant32f(c: CurveInput, dimension: number): Decoded {
  const controls = floats(c.controls);
  return { knots: [0], controls, dimension: controls.length || dimension };
}

function decodeD3Constant32f(c: CurveInput): Decoded {
  return { knots: [0], controls: floats(c.controls ?? [0, 0, 0]).slice(0, 3), dimension: 3 };
}

function decodeD4Constant32f(c: CurveInput): Decoded {
  return { knots: [0], controls: floats(c.controls ?? [0, 0, 0, 1]).slice(0, 4), dimension: 4 };
}

function decodeDaK(c: CurveInput): Decoded {
  const so = c.controlScaleOffsets ?? [];
  const kc = c.knotsControls ?? [];
  const dim = exactDiv(so.length, 2, 'DaK controlScaleOffsets/2');
  const count = exactDiv(kc.length, dim + 1, 'DaK knotsControls/(dim+1)');
  const knots = knotsFromControls(kc, count, knotScaleFromTrunc(need(c.oneOverKnotScaleTrunc, 'knot scale')));
  const controls = new Array<number>(count * dim);
  for (let i = 0; i < count; i++)
    for (let x = 0; x < dim; x++) controls[i * dim + x] = fr(kc[count + i * dim + x] * so[x] + so[dim + x]);
  return { knots, controls, dimension: dim };
}

const D4N_SCALE_TABLE = new Float32Array([
  1.4142135, 0.70710677, 0.35355338, 0.35355338, 0.35355338, 0.17677669, 0.17677669, 0.17677669, -1.4142135,
  -0.70710677, -0.35355338, -0.35355338, -0.35355338, -0.17677669, -0.17677669, -0.17677669,
]);
const D4N_OFFSET_TABLE = new Float32Array([
  -0.70710677, -0.35355338, -0.53033006, -0.17677669, 0.17677669, -0.17677669, -0.088388346, 0.0, 0.70710677,
  0.35355338, 0.53033006, 0.17677669, -0.17677669, 0.17677669, 0.088388346, -0.0,
]);

type QuatFromControl = (
  out: number[],
  a: number,
  b: number,
  c: number,
  scales: Float32Array,
  offsets: Float32Array,
) => void;

// Three of a unit quaternion's components, the fourth from them; two sign bits say which component was dropped.
const quatFromControl16: QuatFromControl = (out, a, b, c, scales, offsets) => {
  const s1 = ((b & 0x8000) >> 14) | (c >> 15);
  const s2 = (s1 + 1) & 3;
  const s3 = (s2 + 1) & 3;
  const s4 = (s3 + 1) & 3;
  const dataA = (a & 0x7fff) * scales[s2] + offsets[s2];
  const dataB = (b & 0x7fff) * scales[s3] + offsets[s3];
  const dataC = (c & 0x7fff) * scales[s4] + offsets[s4];
  let dataD = Math.sqrt(Math.max(0, 1 - (dataA * dataA + dataB * dataB + dataC * dataC)));
  if ((a & 0x8000) !== 0) dataD = -dataD;
  out[s2] = fr(dataA);
  out[s3] = fr(dataB);
  out[s4] = fr(dataC);
  out[s1] = fr(dataD);
};

const quatFromControl8: QuatFromControl = (out, a, b, c, scales, offsets) => {
  const s1 = ((b & 0x80) >> 6) | ((c & 0x80) >> 7);
  const s2 = (s1 + 1) & 3;
  const s3 = (s2 + 1) & 3;
  const s4 = (s3 + 1) & 3;
  const dataA = (a & 0x7f) * scales[s2] + offsets[s2];
  const dataB = (b & 0x7f) * scales[s3] + offsets[s3];
  const dataC = (c & 0x7f) * scales[s4] + offsets[s4];
  let dataD = Math.sqrt(Math.max(0, 1 - (dataA * dataA + dataB * dataB + dataC * dataC)));
  if ((a & 0x80) !== 0) dataD = -dataD;
  out[s2] = fr(dataA);
  out[s3] = fr(dataB);
  out[s4] = fr(dataC);
  out[s1] = fr(dataD);
};

function decodeD4n(c: CurveInput, quatFromControl: QuatFromControl, multiplier: number): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 4, 'D4n knotsControls/4');
  const knots = knotsFromControls(kc, count, need(c.oneOverKnotScale, 'knot scale'));
  const selector = need(c.scaleOffsetTableEntries, 'scale table entries') >>> 0;
  const nibble = (i: number) => (selector >> (4 * i)) & 0x0f;
  const scales = new Float32Array([0, 1, 2, 3].map((i) => D4N_SCALE_TABLE[nibble(i)] * multiplier));
  const offsets = new Float32Array([0, 1, 2, 3].map((i) => D4N_OFFSET_TABLE[nibble(i)]));
  const controls = new Array<number>(count * 4);
  const quat = [0, 0, 0, 1];
  for (let i = 0; i < count; i++) {
    quatFromControl(quat, kc[count + i * 3], kc[count + i * 3 + 1], kc[count + i * 3 + 2], scales, offsets);
    for (let j = 0; j < 4; j++) controls[i * 4 + j] = quat[j];
  }
  return { knots, controls, dimension: 4 };
}

function decodeD3K(c: CurveInput): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 4, 'D3K knotsControls/4');
  const knots = knotsFromControls(kc, count, knotScaleFromTrunc(need(c.oneOverKnotScaleTrunc, 'knot scale')));
  const scales = need(c.controlScales, 'control scales');
  const offsets = need(c.controlOffsets, 'control offsets');
  const controls = new Array<number>(count * 3);
  for (let i = 0; i < count; i++)
    for (let x = 0; x < 3; x++) controls[i * 3 + x] = fr(kc[count + i * 3 + x] * scales[x] + offsets[x]);
  return { knots, controls, dimension: 3 };
}

function decodeD9I1(c: CurveInput): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 2, 'D9I1 knotsControls/2');
  const knots = knotsFromControls(kc, count, knotScaleFromTrunc(need(c.oneOverKnotScaleTrunc, 'knot scale')));
  const scale = c.controlScales ? c.controlScales[0] : need(c.controlScale, 'control scale');
  const offset = c.controlOffsets ? c.controlOffsets[0] : need(c.controlOffset, 'control offset');
  const controls = new Array<number>(count * 9).fill(0);
  for (let i = 0; i < count; i++) {
    const s = fr(kc[count + i] * scale + offset);
    controls[i * 9] = s;
    controls[i * 9 + 4] = s;
    controls[i * 9 + 8] = s;
  }
  return { knots, controls, dimension: 9 };
}

function decodeD9I3(c: CurveInput): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 4, 'D9I3 knotsControls/4');
  const knots = knotsFromControls(kc, count, knotScaleFromTrunc(need(c.oneOverKnotScaleTrunc, 'knot scale')));
  const scales = need(c.controlScales, 'control scales');
  const offsets = need(c.controlOffsets, 'control offsets');
  const controls = new Array<number>(count * 9).fill(0);
  for (let i = 0; i < count; i++)
    for (let x = 0; x < 3; x++) controls[i * 9 + x * 4] = fr(kc[count + i * 3 + x] * scales[x] + offsets[x]);
  return { knots, controls, dimension: 9 };
}

function d3I1Controls(kc: ArrayLike<number>, count: number, c: CurveInput) {
  const scales = need(c.controlScales, 'control scales');
  const offsets = need(c.controlOffsets, 'control offsets');
  const controls = new Array<number>(count * 3);
  for (let i = 0; i < count; i++)
    for (let x = 0; x < 3; x++) controls[i * 3 + x] = fr(kc[count + i] * scales[x] + offsets[x]);
  return controls;
}

function decodeD3I1K32fC32f(c: CurveInput): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 2, 'D3I1K32f knotsControls/2');
  return { knots: Array.from({ length: count }, (_, i) => fr(kc[i])), controls: d3I1Controls(kc, count, c), dimension: 3 };
}

function decodeD3I1u(c: CurveInput): Decoded {
  const kc = c.knotsControls ?? [];
  const count = exactDiv(kc.length, 2, 'D3I1 knotsControls/2');
  const knots = knotsFromControls(kc, count, knotScaleFromTrunc(need(c.oneOverKnotScaleTrunc, 'knot scale')));
  return { knots, controls: d3I1Controls(kc, count, c), dimension: 3 };
}

/** The decoders by Granny's curve format id, 0 to 18. */
const DECODERS: ((c: CurveInput, dimension: number) => Decoded)[] = [
  decodeDaKeyframes32f,
  decodeDaK32fC32f,
  decodeDaIdentity,
  decodeDaConstant32f,
  decodeD3Constant32f,
  decodeD4Constant32f,
  decodeDaK, // DaK16uC16u
  decodeDaK, // DaK8uC8u
  (c) => decodeD4n(c, quatFromControl16, 0.000030518509), // D4nK16uC15u
  (c) => decodeD4n(c, quatFromControl8, 0.0078740157), // D4nK8uC7u
  decodeD3K, // D3K16uC16u
  decodeD3K, // D3K8uC8u
  decodeD9I1, // D9I1K16uC16u
  decodeD9I3, // D9I3K16uC16u
  decodeD9I1, // D9I1K8uC8u
  decodeD9I3, // D9I3K8uC8u
  decodeD3I1K32fC32f,
  decodeD3I1u, // D3I1K16uC16u
  decodeD3I1u, // D3I1K8uC8u
];

/** A packed curve as explicit knots and controls, `dimension` values per control. */
export function decodeCurve(c: CurveInput, dimension: number): Curve {
  const decode = DECODERS[c.format];
  if (!decode) throw new Error(`Granny curve format ${c.format} isn't supported`);
  const { knots, controls, dimension: dim } = decode(c, dimension);
  if (dimension && dim && dim !== dimension)
    throw new Error(`Granny curve format ${c.format} decoded dimension ${dim}, its track needs ${dimension}`);
  return { knots, controls, degree: c.degree | 0, dimension: dim || dimension };
}

function copyControl(out: Float32Array, curve: Curve, index: number) {
  for (let i = 0; i < curve.dimension; i++) out[i] = curve.controls[index * curve.dimension + i];
  return out;
}

function findKnotIndex(knots: ArrayLike<number>, time: number) {
  let low = 0;
  let high = knots.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (knots[mid] > time) high = mid;
    else low = mid + 1;
  }
  return low;
}

function sampleLinear(out: Float32Array, curve: Curve, time: number, knot: number) {
  const { knots, controls, dimension: dim } = curve;
  const knot0 = knot === 0 ? 0 : knot - 1;
  const start = knots[knot0];
  const end = knots[knot];
  const t = end !== start ? (time - start) / (end - start) : 0;
  for (let i = 0; i < dim; i++) out[i] = controls[knot0 * dim + i] * (1 - t) + controls[knot * dim + i] * t;
  return out;
}

// Granny's quadratic B-spline step, over the knot and the two before it.
function sampleQuadratic(out: Float32Array, curve: Curve, time: number, duration: number, knot: number) {
  const { knots, controls, dimension: dim } = curve;
  const count = knots.length;
  const k2 = knot === 0 ? 0 : Math.max(0, knot - 2);
  const k1 = knot === 0 ? 0 : knot - 1;
  const ti2 = knots[k2];
  const ti1 = knots[k1];
  let ti = knots[knot];
  let tiNext = knots[(knot + 1) % count];
  let localTime = time;
  if (ti2 > ti) {
    ti += duration;
    tiNext += duration;
    localTime += duration;
  }
  if (ti1 > ti) {
    ti += duration;
    tiNext += duration;
    localTime += duration;
  }
  if (tiNext < ti) tiNext += duration;
  const d0 = ti - ti1;
  const d1a = ti - ti2;
  const d1b = tiNext - ti1;
  const l0 = d0 !== 0 ? (localTime - ti1) / d0 : 0;
  const l1a = d1a !== 0 ? (localTime - ti2) / d1a : 0;
  const l1b = d1b !== 0 ? (localTime - ti1) / d1b : 0;
  let c2 = l1a + l0 - l0 * l1a;
  const ci = l0 * l1b;
  const c1 = c2 - ci;
  c2 = 1 - c2;
  for (let i = 0; i < dim; i++)
    out[i] = c2 * controls[k2 * dim + i] + c1 * controls[k1 * dim + i] + ci * controls[knot * dim + i];
  return out;
}

/** The curve's value at `time` into `out` (a non-cycling sample, as the bake plays each clip once). */
export function sampleCurve(out: Float32Array, curve: Curve, time: number): Float32Array {
  const { knots, dimension: dim } = curve;
  const count = knots.length;
  const controlCount = curve.controls.length / dim;
  if (!count || !controlCount) return out;
  const knot = findKnotIndex(knots, time);
  if (curve.degree <= 0 || count === 1 || controlCount === 1) {
    // A step holds the control of the last knot at or before the time.
    const index = time >= knots[count - 1] ? count - 1 : Math.max(0, knot - 1);
    return copyControl(out, curve, Math.min(index, controlCount - 1));
  }
  if (curve.degree === 1) return sampleLinear(out, curve, time, knot);
  return sampleQuadratic(out, curve, time, knots[count - 1], knot);
}
