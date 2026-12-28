// A CPU rasterizer for the posed Warlock: D2's orthographic camera, a fixed light, a depth buffer for sword, hair,
// cloth and armour overlap, and nearest texel sampling (the downscale that follows smooths it).
import type { WarlockModel } from './model.ts';

/** D2's camera looks down at 30 degrees: in the game, its default. */
const D2_PITCH = Math.PI / 6;

export interface Shot {
  /** Turn about the vertical axis, radians. */
  angle: number;
  /** Pixels per model unit. */
  scale: number;
  width: number;
  height: number;
  /** Where the model's origin (between the feet) lands. */
  originX: number;
  originY: number;
  /** How far the camera looks down, radians: D2's 30 degrees in the game, lower at the campfire (campfire.ts). */
  pitch?: number;
}

/** Buffers a run of same-sized shots can share: a bake's two thousand would otherwise churn gigabytes. */
export interface ShotBuffers {
  pixels: Uint8Array;
  depth: Float32Array;
}

/** Draws the model's current pose into RGBA (opaque where drawn, clear elsewhere), into `into` when given. */
export function rasterize(model: WarlockModel, shot: Shot, into?: ShotBuffers): Uint8Array {
  const { width: W, height: H, scale, originX: ox, originY: oy } = shot;
  const pixels = into?.pixels.fill(0) ?? new Uint8Array(W * H * 4);
  const depth = (into?.depth ?? new Float32Array(W * H)).fill(-1000);
  if (pixels.length !== W * H * 4 || depth.length !== W * H) throw new Error('Shot buffers of the wrong size');
  const c = Math.cos(shot.angle);
  const s = Math.sin(shot.angle);
  const cosPitch = Math.cos(shot.pitch ?? D2_PITCH);
  const sinPitch = Math.sin(shot.pitch ?? D2_PITCH);
  for (const mesh of model.meshes) {
    const h = mesh.screen;
    const p = mesh.posed;
    for (let v = 0; v < mesh.count; v++) {
      const x = p[v * 6], y = p[v * 6 + 1], z = p[v * 6 + 2];
      const nx = p[v * 6 + 3], ny = p[v * 6 + 4], nz = p[v * 6 + 5];
      // a: depth along the ground toward the camera; b: the normal's share facing the camera.
      const a = z * c - x * s;
      const b = nz * c - nx * s;
      const o = v * 6;
      h[o] = ox + scale * (x * c + z * s);
      h[o + 1] = oy - scale * (cosPitch * y - sinPitch * a);
      h[o + 2] = cosPitch * a + sinPitch * y;
      // A key light from above, front and left, and a rim from behind, over a high ambient: D2's sprites are lit flat.
      h[o + 3] = 0.51 + 0.89 * Math.max(0, ny * 0.76 - (nx * c + nz * s) * 0.43 + b * 0.48) + 0.33 * Math.max(0, -b);
      h[o + 4] = mesh.uv[v * 2];
      h[o + 5] = mesh.uv[v * 2 + 1];
    }
    for (const { start, end, texture } of mesh.groups) {
      const { rgba: tex, width: tw, height: th, key } = texture;
      const hair = key.startsWith('hair');
      const tint = hair ? 1.05 : key === 'book' ? 0.79 : 1;
      for (let j = start; j < end; j += 3) {
        const A = mesh.triangles[j] * 6, B = mesh.triangles[j + 1] * 6, C = mesh.triangles[j + 2] * 6;
        const x0 = h[A], y0 = h[A + 1];
        const bx = h[B] - x0, by = h[B + 1] - y0;
        const cx = h[C] - x0, cy = h[C + 1] - y0;
        const D = bx * cy - cx * by;
        if (Math.abs(D) < 0.00001) continue;
        const left = Math.max(0, Math.ceil(Math.min(x0, h[B], h[C])));
        const right = Math.min(W - 1, Math.floor(Math.max(x0, h[B], h[C])));
        const top = Math.max(0, Math.ceil(Math.min(y0, h[B + 1], h[C + 1])));
        const bottom = Math.min(H - 1, Math.floor(Math.max(y0, h[B + 1], h[C + 1])));
        for (let y = top; y <= bottom; y++)
          for (let x = left; x <= right; x++) {
            // Barycentric weights: wb for B, wc for C, wa for A. Both faces draw (the cloth is single-sided).
            const wb = ((x - x0) * cy - (y - y0) * cx) / D;
            if (wb < 0 || wb > 1) continue;
            const wc = ((y - y0) * bx - (x - x0) * by) / D;
            const wa = 1 - wb - wc;
            if (wc < 0 || wa < 0) continue;
            const id = y * W + x;
            const zz = wa * h[A + 2] + wb * h[B + 2] + wc * h[C + 2];
            if (zz < depth[id]) continue;
            const u = (wa * h[A + 4] + wb * h[B + 4] + wc * h[C + 4]) * tw;
            const t = (wa * h[A + 5] + wb * h[B + 5] + wc * h[C + 5]) * th;
            const at = 4 * ((Math.floor(u) & (tw - 1)) + (Math.floor(t) & (th - 1)) * tw);
            // Hair cards cut out their strands by alpha.
            if (hair && tex[at + 3] < 70) continue;
            depth[id] = zz;
            const light = (wa * h[A + 3] + wb * h[B + 3] + wc * h[C + 3]) * tint;
            for (let k = 0; k < 3; k++) pixels[id * 4 + k] = Math.min(255, tex[at + k] * light);
            pixels[id * 4 + 3] = 255;
          }
      }
    }
  }
  return pixels;
}
