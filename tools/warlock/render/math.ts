// The few 4x4 matrix and quaternion operations the skinning needs, column-major in Float32Array as gl-matrix keeps
// them (the prototype used gl-matrix 3.4, MIT; see NOTICES): the same operations in the same order, so a pose rounds
// to float32 where the prototype's did and the baked sheets match it.

export type Mat4 = Float32Array;

export function identity(): Mat4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

/** out = a * b. `out` may be `a` or `b`. */
export function multiply(out: Mat4, a: ArrayLike<number>, b: ArrayLike<number>): Mat4 {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  // Each column of b is read before its column of out is written.
  for (let c = 0; c < 16; c += 4) {
    const b0 = b[c], b1 = b[c + 1], b2 = b[c + 2], b3 = b[c + 3];
    out[c] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    out[c + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    out[c + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    out[c + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  }
  return out;
}

/** The rotation of unit quaternion q (x, y, z, w) followed by translation v. */
export function fromRotationTranslation(out: Mat4, q: ArrayLike<number>, v: ArrayLike<number>): Mat4 {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  out[0] = 1 - (yy + zz);
  out[1] = xy + wz;
  out[2] = xz - wy;
  out[3] = 0;
  out[4] = xy - wz;
  out[5] = 1 - (xx + zz);
  out[6] = yz + wx;
  out[7] = 0;
  out[8] = xz + wy;
  out[9] = yz - wx;
  out[10] = 1 - (xx + yy);
  out[11] = 0;
  out[12] = v[0];
  out[13] = v[1];
  out[14] = v[2];
  out[15] = 1;
  return out;
}

/** Scales a quaternion to unit length in place; a zero quaternion stays zero. */
export function normalizeQuat(q: Float32Array): Float32Array {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  let len = x * x + y * y + z * z + w * w;
  if (len > 0) len = 1 / Math.sqrt(len);
  q[0] = x * len;
  q[1] = y * len;
  q[2] = z * len;
  q[3] = w * len;
  return q;
}
