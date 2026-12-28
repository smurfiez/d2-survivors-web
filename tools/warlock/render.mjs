import { load, dir, read } from './source.mjs';
import { pose, idx } from './pose.mjs';

import sharp from 'sharp';
const tex = {};
// D2R's largest BC3 mip. Each block contains 16 alpha and colour selectors.
function decode(k, path) {
  let b = read(path + '_alb.texture'),
    w = b.readUInt32LE(8),
    h = b.readUInt32LE(12),
    p = 40 + b.readUInt32LE(40),
    out = Buffer.alloc(w * h * 4);
  if (b[4] !== 62 || w & (w - 1) || h & (h - 1) || p + w * h > b.length) throw Error('Unsupported albedo ' + path);
  let rgb = (n) => [((n >> 11) * 255) / 31, (((n >> 5) & 63) * 255) / 63, ((n & 31) * 255) / 31];
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, p += 16) {
      let a = b[p],
        d = b[p + 1],
        A = b.readUIntLE(p + 2, 6),
        C = b.readUInt32LE(p + 12),
        r = rgb(b.readUInt16LE(p + 8)),
        s = rgb(b.readUInt16LE(p + 10));
      for (let j = 0; j < 16; j++) {
        let i = 4 * ((y + (j >> 2)) * w + x + (j & 3)),
          q = [0, 1, 1 / 3, 2 / 3][C & 3],
          v = A & 7;
        A = Math.floor(A / 8);
        C >>>= 2;
        for (let l = 0; l < 3; l++) out[i + l] = r[l] * (1 - q) + s[l] * q;
        out[i + 3] =
          v === 0
            ? a
            : v === 1
              ? d
              : a > d
                ? a + ((d - a) * (v - 1)) / 7
                : v < 6
                  ? a + ((d - a) * (v - 1)) / 5
                  : v === 6
                    ? 0
                    : 255;
      }
    }
  tex[k] = { out, w, h, k };
}
for (let k of ['armor', 'body', 'head', 'hair', 'hair_grey']) decode(k, dir + 'textures/warlock_' + k);
const sword = 'hd/items/weapon/sword/broad_sword/',
  book = 'hd/items/armor/grimoires/grimoire/';
decode('sword', sword + 'weapon_broad_sword');
decode('book', book + 'grimoire');
// One fixed light-armour loadout. Keep the unhelmeted hair and the open book.
const meshes = [];
for (let p of [
  'head',
  'special1_lit',
  'special2_lit',
  'torso_lit',
  'legs_lit',
  'larm_lit',
  'rarm_lit',
  sword + 'broad_sword',
  book + 'grimoire',
]) {
  for (let m of load(p + '_lod0.model').fileInfo.Meshes) {
    if (/^(half|full)_helm|closedShape/.test(m.Name)) continue;
    let attach = p.startsWith(sword) ? 'R_weapon_attach' : p.startsWith(book) ? 'L_weapon_attach' : null;
    let bones = m.BoneBindings.map((b) => idx[b.BoneName]);
    if (!attach && bones.includes(undefined)) throw Error('Unbound Warlock bone in ' + m.Name);
    let verts = m.PrimaryVertexData.Vertices.map((v) => ({
      p: v.Position.slice(0, 3).map((x) => (x * m.ExtendedData.VertexScale) / 32767),
      n: v.Normal.map((x) => x / 127),
      uv: v.TextureCoordinates0,
      weights: attach ? [] : v.BoneWeights.map((a, i) => [bones[v.BoneIndices[i]], a / 255]).filter((x) => x[1]),
      pos: new Float32Array(6),
      screen: new Float32Array(6),
    }));
    if (!m.PrimaryTopology.Indices16.length) throw Error('Expected indexed mesh: ' + m.Name);
    let triangles = m.PrimaryTopology.Indices16.map((x) => verts[x.Int16 & 65535]);
    let groups = m.PrimaryTopology.Groups.map((g) => {
      let k = m.MaterialBindings[g.MaterialIndex].Material.Name.toLowerCase();
      return {
        start: 3 * g.TriFirst,
        end: 3 * (g.TriFirst + g.TriCount),
        tex: tex[
          attach
            ? p.startsWith(book)
              ? 'book'
              : 'sword'
            : k.includes('armor')
              ? 'armor'
              : k.includes('body')
                ? 'body'
                : k.includes('grey')
                  ? 'hair_grey'
                  : k.includes('hair')
                    ? 'hair'
                    : 'head'
        ],
      };
    });
    meshes.push({ verts, triangles, groups, attach });
  }
}
export function animate(name, f) {
  let { skin, world } = pose(name, f);
  for (let m of meshes)
    for (let v of m.verts) {
      let a = v.pos,
        [x, y, z] = v.p,
        [nx, ny, nz] = v.n;
      a.fill(0);
      for (let [bi, w] of m.attach ? [[0, 1]] : v.weights) {
        let r = m.attach ? world[idx[m.attach]] : skin[bi];
        for (let j = 0; j < 3; j++) {
          a[j] += (r[j] * x + r[j + 4] * y + r[j + 8] * z + r[j + 12]) * w;
          a[j + 3] += (r[j] * nx + r[j + 4] * ny + r[j + 8] * nz) * w;
        }
      }
    }
}
// Orthographic 30-degree camera. Use a depth buffer for sword, hair, cloth and armour overlap.
export function shot(angle, scale = 45, W = 640, H = 640, ox = W / 2, oy = H * 0.75) {
  let pixels = Buffer.alloc(W * H * 4),
    Z = new Float32Array(W * H).fill(-1000),
    c = Math.cos(angle),
    s = Math.sin(angle);
  for (let m of meshes) {
    for (let v of m.verts) {
      let [x, y, z, nx, ny, nz] = v.pos,
        h = v.screen,
        a = z * c - x * s,
        b = nz * c - nx * s;
      h[0] = ox + scale * (x * c + z * s);
      h[1] = oy - scale * (0.8660254 * y - 0.5 * a);
      h[2] = 0.8660254 * a + 0.5 * y;
      h[3] = 0.51 + 0.89 * Math.max(0, ny * 0.76 - (nx * c + nz * s) * 0.43 + b * 0.48) + 0.33 * Math.max(0, -b);
      h[4] = v.uv[0];
      h[5] = v.uv[1];
    }
    for (let {
      start,
      end,
      tex: { out, w, h, k },
    } of m.groups) {
      let hair = k.startsWith('hair');
      for (let j = start; j < end; j += 3) {
        let A = m.triangles[j].screen,
          B = m.triangles[j + 1].screen,
          C = m.triangles[j + 2].screen;
        let x0 = A[0],
          y0 = A[1],
          bx = B[0] - x0,
          by = B[1] - y0,
          cx = C[0] - x0,
          cy = C[1] - y0,
          D = bx * cy - cx * by;
        if (Math.abs(D) < 0.00001) continue;
        // Rasterize one projected triangle, interpolating depth, UV and light.
        let l = Math.max(0, Math.ceil(Math.min(x0, B[0], C[0]))),
          r = Math.min(W - 1, Math.floor(Math.max(x0, B[0], C[0]))),
          top = Math.max(0, Math.ceil(Math.min(y0, B[1], C[1]))),
          bot = Math.min(H - 1, Math.floor(Math.max(y0, B[1], C[1])));
        for (let y = top; y <= bot; y++)
          for (let x = l; x <= r; x++) {
            let b = ((x - x0) * cy - (y - y0) * cx) / D;
            if (b < 0 || b > 1) continue;
            let d = ((y - y0) * bx - (x - x0) * by) / D,
              a = 1 - b - d;
            if (d < 0 || a < 0) continue;
            let id = y * W + x,
              z = a * A[2] + b * B[2] + d * C[2];
            if (z < Z[id]) continue;
            let u = (a * A[4] + b * B[4] + d * C[4]) * w,
              v = (a * A[5] + b * B[5] + d * C[5]) * h;
            let at = 4 * ((Math.floor(u) & (w - 1)) + (Math.floor(v) & (h - 1)) * w);
            if (hair && out[at + 3] < 70) continue;
            Z[id] = z;
            let light = (a * A[3] + b * B[3] + d * C[3]) * (hair ? 1.05 : k === 'book' ? 0.79 : 1);
            for (let t = 0; t < 3; t++) pixels[id * 4 + t] = Math.min(255, out[at + t] * light);
            pixels[id * 4 + 3] = 255;
          }
      }
    }
  }
  return sharp(pixels, { raw: { width: W, height: H, channels: 4 } });
}
