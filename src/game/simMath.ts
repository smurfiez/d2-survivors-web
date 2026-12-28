// The simulation's math (HOR-1651, docs/design/2026-10-21-online-coop.md §1.3): engines' own Math.sin and the rest
// differ by a unit in the last place (Node 22's V8 and Chrome 140's on sin, cos and pow, Node 26's and Chrome 156's on
// tan, exp, log, atan and atan2 as well: HOR-1167), and a lockstep party can mix engines. So everything that plays calls
// these instead: FreeBSD's msun (fdlibm) in plain arithmetic, using no engine function but sqrt, abs and floor (exact
// by IEEE 754 everywhere), the same to the bit in any engine. As exact as the native ones to an ulp or two, which no
// balance number can see. `**` stays where it's exact (squares and powers of 2 and 10: tests/headlessHarness.test.ts).

/**
 * sin, cos, atan, atan2, exp, log, pow and hypot, made afresh. Self-contained, as the harness sends its source into a
 * page: tools/harness/seed.ts --pin-math puts them in Math's place, and headless/mathprobe.ts probes them in Chrome.
 */
export function fdlibm() {
  const f64 = new Float64Array(1);
  const u32 = new Uint32Array(f64.buffer);
  f64[0] = 1;
  const HI = u32[1] === 0x3ff00000 ? 1 : 0;
  const LO = 1 - HI;
  /** The high word of x, signed, as fdlibm's GET_HIGH_WORD. */
  const high = (x: number) => {
    f64[0] = x;
    return u32[HI] | 0;
  };
  const low = (x: number) => {
    f64[0] = x;
    return u32[LO];
  };
  /** x with its high word set to h (SET_HIGH_WORD). */
  const withHigh = (x: number, h: number) => {
    f64[0] = x;
    u32[HI] = h >>> 0;
    return f64[0];
  };
  // k_sin.c, k_cos.c: on [-pi/4, pi/4], x + y the argument with its tail.
  const kSin = (x: number, y: number, iy: number) => {
    const z = x * x;
    const w = z * z;
    const r = 8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * 2.75573137070700676789e-6) + z * w * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10);
    const v = z * x;
    if (iy === 0) return x + v * (-1.66666666666666324348e-1 + z * r);
    return x - (z * (0.5 * y - v * r) - y - v * -1.66666666666666324348e-1);
  };
  const kCos = (x: number, y: number) => {
    const z = x * x;
    let w = z * z;
    const r = z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * 2.48015872894767294178e-5)) + w * w * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11));
    const hz = 0.5 * z;
    w = 1 - hz;
    return w + (1 - w - hz + (z * r - x * y));
  };
  // e_rem_pio2.c's Cody-Waite reduction, exact to |x| ~ 2^20 pi/2: x - n pi/2 as y0 + y1, and n mod 4. Further out
  // (no angle of the game's), x is first taken modulo the double nearest 2 pi: % is exact in any engine.
  let y0 = 0;
  let y1 = 0;
  const remPio2 = (x: number, ix: number) => {
    if (ix > 0x413921fb) {
      x %= 6.283185307179586;
      ix = high(x) & 0x7fffffff;
    }
    const fn = x * 6.36619772367581382433e-1 + 6755399441055744 - 6755399441055744;
    let r = x - fn * 1.57079632673412561417;
    let w = fn * 6.07710050650619224932e-11;
    const j = ix >> 20;
    y0 = r - w;
    let i = j - ((high(y0) >> 20) & 0x7ff);
    if (i > 16) {
      let t = r;
      w = fn * 6.07710050630396597660e-11;
      r = t - w;
      w = fn * 2.02226624879595063154e-21 - (t - r - w);
      y0 = r - w;
      i = j - ((high(y0) >> 20) & 0x7ff);
      if (i > 49) {
        t = r;
        w = fn * 2.02226624871116645580e-21;
        r = t - w;
        w = fn * 8.47842766036889956997e-32 - (t - r - w);
        y0 = r - w;
      }
    }
    y1 = r - y0 - w;
    return fn - 4 * Math.floor(fn / 4);
  };
  const sin = (x: number) => {
    const ix = high(x) & 0x7fffffff;
    if (ix <= 0x3fe921fb) return ix < 0x3e500000 ? x : kSin(x, 0, 0);
    if (ix >= 0x7ff00000) return NaN;
    const n = remPio2(x, ix);
    return n === 0 ? kSin(y0, y1, 1) : n === 1 ? kCos(y0, y1) : n === 2 ? -kSin(y0, y1, 1) : -kCos(y0, y1);
  };
  const cos = (x: number) => {
    const ix = high(x) & 0x7fffffff;
    if (ix <= 0x3fe921fb) return ix < 0x3e46a09e ? 1 : kCos(x, 0);
    if (ix >= 0x7ff00000) return NaN;
    const n = remPio2(x, ix);
    return n === 0 ? kCos(y0, y1) : n === 1 ? -kSin(y0, y1, 1) : n === 2 ? -kCos(y0, y1) : kSin(y0, y1, 1);
  };
  // s_atan.c.
  const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.5707963267948965580];
  const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
  const atan = (x: number) => {
    const hx = high(x);
    const ix = hx & 0x7fffffff;
    let id: number;
    if (ix >= 0x44100000) {
      if (x !== x) return NaN;
      return hx > 0 ? ATAN_HI[3] + ATAN_LO[3] : -ATAN_HI[3] - ATAN_LO[3];
    }
    if (ix < 0x3fdc0000) {
      if (ix < 0x3e400000) return x;
      id = -1;
    } else {
      x = Math.abs(x);
      if (ix < 0x3ff30000) {
        if (ix < 0x3fe60000) {
          id = 0;
          x = (2 * x - 1) / (2 + x);
        } else {
          id = 1;
          x = (x - 1) / (x + 1);
        }
      } else if (ix < 0x40038000) {
        id = 2;
        x = (x - 1.5) / (1 + 1.5 * x);
      } else {
        id = 3;
        x = -1 / x;
      }
    }
    const z = x * x;
    const w = z * z;
    const s1 = z * (3.33333333333329318027e-1 + w * (1.42857142725034663711e-1 + w * (9.09088713343650656196e-2 + w * (6.66107313738753120669e-2 + w * (4.97687799461593236017e-2 + w * 1.62858201153657823623e-2)))));
    const s2 = w * (-1.99999999998764832476e-1 + w * (-1.11111104054623557880e-1 + w * (-7.69187620504482999495e-2 + w * (-5.83357013379057348645e-2 + w * -3.65315727442169155270e-2))));
    if (id < 0) return x - x * (s1 + s2);
    const out = ATAN_HI[id] - (x * (s1 + s2) - ATAN_LO[id] - x);
    return hx < 0 ? -out : out;
  };
  // e_atan2.c.
  const PI = 3.1415926535897931160;
  const PI_LO = 1.2246467991473531772e-16;
  const atan2 = (y: number, x: number) => {
    if (x !== x || y !== y) return NaN;
    if (x === 1) return atan(y);
    const hx = high(x);
    const hy = high(y);
    const ix = hx & 0x7fffffff;
    const iy = hy & 0x7fffffff;
    let m = ((hy >> 31) & 1) | ((hx >> 30) & 2);
    if (y === 0) return m <= 1 ? y : m === 2 ? PI : -PI;
    if (x === 0) return hy < 0 ? -PI / 2 : PI / 2;
    if (ix === 0x7ff00000) {
      if (iy === 0x7ff00000) return [PI / 4, -PI / 4, (3 * PI) / 4, (-3 * PI) / 4][m];
      return [0, -0, PI, -PI][m];
    }
    if (iy === 0x7ff00000) return hy < 0 ? -PI / 2 : PI / 2;
    const k = (iy - ix) >> 20;
    let z: number;
    if (k > 60) {
      z = PI / 2 + 0.5 * PI_LO;
      m &= 1;
    } else if (hx < 0 && k < -60) z = 0;
    else z = atan(Math.abs(y / x));
    return m === 0 ? z : m === 1 ? -z : m === 2 ? PI - (z - PI_LO) : z - PI_LO - PI;
  };
  // e_exp.c.
  const LN2_HI = 6.93147180369123816490e-1;
  const LN2_LO = 1.90821492927058770002e-10;
  const exp = (x: number) => {
    let hx = high(x);
    const sign = (hx >>> 31) & 1;
    hx &= 0x7fffffff;
    if (hx >= 0x40862e42) {
      if (hx >= 0x7ff00000) return x !== x ? NaN : sign === 0 ? x : 0;
      if (x > 7.09782712893383973096e2) return Infinity;
      if (x < -7.45133219101941108420e2) return 0;
    }
    let hi = 0;
    let lo = 0;
    let k = 0;
    if (hx > 0x3fd62e42) {
      if (hx < 0x3ff0a2b2) {
        hi = x - (sign ? -LN2_HI : LN2_HI);
        lo = sign ? -LN2_LO : LN2_LO;
        k = 1 - sign - sign;
      } else {
        k = (1.44269504088896338700 * x + (sign ? -0.5 : 0.5)) | 0;
        hi = x - k * LN2_HI;
        lo = k * LN2_LO;
      }
      x = hi - lo;
    } else if (hx < 0x3e300000) return 1 + x;
    const t = x * x;
    const c = x - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8))));
    if (k === 0) return 1 - ((x * c) / (c - 2) - x);
    const y = 1 - (lo - (x * c) / (2 - c) - hi);
    if (k >= -1021) return withHigh(y, high(y) + (k << 20));
    return withHigh(y, high(y) + ((k + 1000) << 20)) * 9.33263618503218878990e-302;
  };
  // e_log.c.
  const log = (x: number) => {
    let hx = high(x);
    const lx = low(x);
    let k = 0;
    if (hx < 0x00100000) {
      if (((hx & 0x7fffffff) | lx) === 0) return -Infinity;
      if (hx < 0) return NaN;
      k -= 54;
      x *= 1.80143985094819840000e16;
      hx = high(x);
    }
    if (hx >= 0x7ff00000) return x + x;
    k += (hx >> 20) - 1023;
    hx &= 0x000fffff;
    let i = (hx + 0x95f64) & 0x100000;
    x = withHigh(x, hx | (i ^ 0x3ff00000));
    k += i >> 20;
    const f = x - 1;
    const dk = k;
    if ((0x000fffff & (2 + hx)) < 3) {
      if (f === 0) return k === 0 ? 0 : dk * LN2_HI + dk * LN2_LO;
      const R = f * f * (0.5 - 0.33333333333333333 * f);
      return k === 0 ? f - R : dk * LN2_HI - (R - dk * LN2_LO - f);
    }
    const s = f / (2 + f);
    const z = s * s;
    i = hx - 0x6147a;
    const w = z * z;
    const j = 0x6b851 - hx;
    const t1 = w * (3.999999999940941908e-1 + w * (2.222219843214978396e-1 + w * 1.531383769920937332e-1));
    const t2 = z * (6.666666666666735130e-1 + w * (2.857142874366239149e-1 + w * (1.818357216161805012e-1 + w * 1.479819860511658591e-1)));
    i |= j;
    const R = t2 + t1;
    if (i > 0) {
      const hfsq = 0.5 * f * f;
      return k === 0 ? f - (hfsq - s * (hfsq + R)) : dk * LN2_HI - (hfsq - (s * (hfsq + R) + dk * LN2_LO) - f);
    }
    return k === 0 ? f - s * (f - R) : dk * LN2_HI - (s * (f - R) - dk * LN2_LO - f);
  };
  const nativePow = Math.pow;
  const pow = (x: number, y: number) => {
    if (Number.isInteger(y) && Math.abs(y) <= 1024) {
      let base = y < 0 ? 1 / x : x;
      let n = Math.abs(y);
      let out = 1;
      while (n) {
        if (n & 1) out *= base;
        base *= base;
        n >>= 1;
      }
      return out;
    }
    // The rest, x > 0, through the pinned exp and log; zeros, negatives and infinities are exact in any engine.
    return x > 0 && Number.isFinite(x) && Number.isFinite(y) ? exp(y * log(x)) : nativePow(x, y);
  };
  // hypot agrees today, but it's the engine's own sum: the root of the squares' sum, scaled by the largest only where
  // that would overflow or underflow. Two numbers (every call the game makes) take the same steps without `arguments`.
  const hypot = function (a: number, b: number): number {
    if (arguments.length === 2) {
      const x = Math.abs(a);
      const y = Math.abs(b);
      if (x === Infinity || y === Infinity) return Infinity;
      if (x !== x || y !== y) return NaN;
      const sum = 0 + x * x + y * y;
      const max = x > y ? x : y;
      if (sum < Infinity && (sum > 1e-290 || max === 0)) return Math.sqrt(sum);
      const p = a / max;
      const q = b / max;
      return Math.sqrt(0 + p * p + q * q) * max;
    }
    let sum = 0;
    let max = 0;
    let nan = false;
    for (let i = 0; i < arguments.length; i++) {
      const v = Math.abs(+arguments[i]);
      if (v === Infinity) return Infinity;
      if (v !== v) nan = true;
      else {
        sum += v * v;
        if (v > max) max = v;
      }
    }
    if (nan) return NaN;
    if (sum < Infinity && (sum > 1e-290 || max === 0)) return Math.sqrt(sum);
    sum = 0;
    for (let i = 0; i < arguments.length; i++) {
      const v = +arguments[i] / max;
      sum += v * v;
    }
    return Math.sqrt(sum) * max;
  } as (...values: number[]) => number;
  return { sin, cos, atan, atan2, exp, log, pow, hypot };
}

/** The simulation's sin, cos, atan, atan2, exp, log, pow and hypot: `SimMath.hypot(dx, dy)` where play once called Math's. */
export const SimMath = /* @__PURE__ */ fdlibm();
