import { load } from './source.mjs';
import { decodeCurve, sampleDecodedCurve } from '../../.playwright-mcp/warlock-deps/reader/curves.js';

import glm from '../../.playwright-mcp/warlock-deps/package/cjs/index.js';
const { mat4: M, quat: Q } = glm;
export const bones = load('skeleton/warlock.skeleton').fileInfo.Skeletons[0].Bones;
export const idx = Object.fromEntries(bones.map((b, i) => [b.Name, i]));
function curve({ CurveData: c }, d) {
  // Granny stores an encoding-specific header and wraps values in typed members.
  let h = Object.values(c)[0],
    o = { format: h.Format, degree: h.Degree };
  for (let [k, v] of Object.entries(c))
    o[k[0].toLowerCase() + k.slice(1)] = Array.isArray(v) ? v.map((y) => (typeof y === 'number' ? y : Object.values(y)[0])) : v;
  return decodeCurve(o, d);
}
export const clips = {};
// The main track group contains the rig. The other groups are mesh placements.
for (let a of load('animation/combined.animations').fileInfo.Animations) {
  if (!/^(1hs_(cast|neutral|run|attack1|gethit|kick|block)|hth_death)$/.test(a.Name)) continue;
  let tracks = a.TrackGroups.find((g) => g.Name === 'root').TransformTracks;
  clips[a.Name] = {
    duration: a.Duration,
    tracks: Object.fromEntries(
      tracks.map((t) => [t.Name, [curve(t.PositionCurve, 3), curve(t.OrientationCurve, 4), curve(t.ScaleShearCurve, 9)]]),
    ),
  };
}
export function pose(name, f) {
  let a = clips[name];
  if (!a) throw Error('Missing animation ' + name);
  let time = f * a.duration,
    world = [],
    skin = [];
  for (let [i, b] of bones.entries()) {
    let tr = a.tracks[b.Name],
      { position: p, orientation: q, scaleShear: s } = b.Transform;
    if (tr) {
      [p, q, s] = tr.map((c) => sampleDecodedCurve(new Float32Array(c.dimension), c, time));
      Q.normalize(q, q);
    }
    let m = M.fromRotationTranslation(M.create(), q, p),
      h = M.create();
    for (let j = 0; j < 9; j++) h[j + Math.floor(j / 3)] = s[j];
    M.multiply(m, m, h);
    if (b.ParentIndex >= 0) M.multiply(m, world[b.ParentIndex], m);
    // The attachment points use world space. Only the body needs the inverse bind transform.
    world.push(m);
    skin.push(M.multiply(M.create(), m, b.InverseWorldTransform));
  }
  return { world, skin };
}
