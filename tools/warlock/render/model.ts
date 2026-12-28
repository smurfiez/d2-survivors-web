// The D2R Warlock's HD model as the bake poses it: skeleton, one light-armour loadout with a broad sword and an open
// grimoire, their albedos, and the clips the eight D2 modes play, all read from the install by CASC name.
import { decodeTexture, type Texture } from './bc3.ts';
import { curveFromGr2, decodeCurve, sampleCurve, type Curve } from './curves.ts';
import {
  grList,
  grNumber,
  grNumbers,
  grObject,
  grRaw,
  grString,
  grTransform,
  rawColumn,
  readGr2,
  type GrObject,
} from './gr2.ts';
import { fromRotationTranslation, identity, multiply, normalizeQuat, type Mat4 } from './math.ts';

/** Reads a file from the install by its CASC name (data:data/hd/...), or null when it isn't there. */
export type ReadFile = (path: string) => Uint8Array | null;

const WARLOCK = 'hd/character/player/warlock/';
const SWORD = 'hd/items/weapon/sword/broad_sword/';
const BOOK = 'hd/items/armor/grimoires/grimoire/';

export function readRequired(read: ReadFile, path: string): Uint8Array {
  const name = 'data:data/' + path;
  const bytes = read(name);
  if (!bytes) throw new Error(`The D2R install has no ${name}: the Warlock's HD model needs it`);
  return bytes;
}

export interface Bone {
  name: string;
  parent: number;
  position: number[];
  orientation: number[];
  scaleShear: number[];
  inverseWorld: ArrayLike<number>;
}

/** A clip: per bone name, its position, orientation and scale-shear curves. */
export interface Clip {
  duration: number;
  tracks: Map<string, [Curve, Curve, Curve]>;
}

/** Which texture a triangle range draws with, and how the rasterizer treats it. */
export interface TextureSlot extends Texture {
  key: string;
}

export interface Mesh {
  count: number;
  /** Rest positions, normals (3 per vertex) and texture coordinates (2 per vertex). */
  position: Float64Array;
  normal: Float64Array;
  uv: Float64Array;
  /** Up to four [bone, weight] per vertex; empty for an attached mesh. */
  weights: [number, number][][];
  /** A weapon or book: rigid, carried by this bone's world matrix. */
  attach: number | null;
  /** Vertex indices, three per triangle. */
  triangles: Uint16Array;
  groups: { start: number; end: number; texture: TextureSlot }[];
  /** The posed position and normal (6 per vertex), float32 as the prototype's were. */
  posed: Float32Array;
  /** Screen x, y, depth, light, u, v per vertex for the current shot. */
  screen: Float32Array;
}

export interface WarlockModel {
  bones: Bone[];
  meshes: Mesh[];
  clips: Map<string, Clip>;
}

/** The body parts of one light-armour loadout. Helmet meshes are left out to keep the hair. */
const PARTS = ['head', 'special1_lit', 'special2_lit', 'torso_lit', 'legs_lit', 'larm_lit', 'rarm_lit'];
const SKIPPED_MESH = /^(half|full)_helm|closedShape/;

function loadBones(read: ReadFile): Bone[] {
  const root = readGr2(readRequired(read, WARLOCK + 'skeleton/warlock.skeleton')).root;
  const skeleton = grObject(grList(root.Skeletons, 'Skeletons')[0], 'skeleton');
  return grList(skeleton.Bones, 'Bones').map((value, i) => {
    const bone = grObject(value, 'bone ' + i);
    const transform = grTransform(bone.Transform, 'bone transform');
    return {
      name: grString(bone.Name, 'bone name'),
      parent: grNumber(bone.ParentIndex, 'bone parent'),
      position: transform.position,
      orientation: transform.orientation,
      scaleShear: transform.scaleShear,
      inverseWorld: grNumbers(bone.InverseWorldTransform, 'bone inverse world transform'),
    };
  });
}

function loadClips(read: ReadFile, names: readonly string[]): Map<string, Clip> {
  const root = readGr2(readRequired(read, WARLOCK + 'animation/combined.animations')).root;
  const clips = new Map<string, Clip>();
  for (const value of grList(root.Animations, 'Animations')) {
    const animation = grObject(value, 'animation');
    const name = grString(animation.Name, 'animation name');
    if (!names.includes(name)) continue;
    // The rig moves in the track group named root; the others place meshes.
    const group = grList(animation.TrackGroups, 'track groups')
      .map((g) => grObject(g, 'track group'))
      .find((g) => g.Name === 'root');
    if (!group) throw new Error(`The Warlock's ${name} animation has no root track group`);
    const tracks = new Map<string, [Curve, Curve, Curve]>();
    for (const t of grList(group.TransformTracks, 'transform tracks')) {
      const track = grObject(t, 'transform track');
      const curve = (key: string, dimension: number) =>
        decodeCurve(curveFromGr2(grObject(grObject(track[key], key).CurveData, key + ' data')), dimension);
      tracks.set(grString(track.Name, 'track name'), [curve('PositionCurve', 3), curve('OrientationCurve', 4), curve('ScaleShearCurve', 9)]);
    }
    clips.set(name, { duration: grNumber(animation.Duration, 'animation duration'), tracks });
  }
  for (const name of names) if (!clips.has(name)) throw new Error(`The Warlock's animations have no ${name}`);
  return clips;
}

function textureKey(material: string) {
  const k = material.toLowerCase();
  if (k.includes('armor')) return 'armor';
  if (k.includes('body')) return 'body';
  if (k.includes('grey')) return 'hair_grey';
  if (k.includes('hair')) return 'hair';
  return 'head';
}

function loadMeshes(read: ReadFile, bones: Bone[]): Mesh[] {
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  const texture = (key: string, path: string): TextureSlot => ({
    key,
    ...decodeTexture(readRequired(read, path + '_alb.texture'), path),
  });
  const textures = new Map<string, TextureSlot>();
  for (const k of ['armor', 'body', 'head', 'hair', 'hair_grey']) textures.set(k, texture(k, WARLOCK + 'textures/warlock_' + k));
  const sword = texture('sword', SWORD + 'weapon_broad_sword');
  const book = texture('book', BOOK + 'grimoire');
  const attachBone = (name: string) => {
    const i = boneIndex.get(name);
    if (i === undefined) throw new Error(`The Warlock's skeleton has no ${name}`);
    return i;
  };

  const files: { path: string; attach: number | null; texture: TextureSlot | null }[] = [
    ...PARTS.map((p) => ({ path: WARLOCK + p, attach: null, texture: null })),
    { path: SWORD + 'broad_sword', attach: attachBone('R_weapon_attach'), texture: sword },
    { path: BOOK + 'grimoire', attach: attachBone('L_weapon_attach'), texture: book },
  ];
  const meshes: Mesh[] = [];
  for (const file of files) {
    const root = readGr2(readRequired(read, file.path + '_lod0.model')).root;
    for (const value of grList(root.Meshes, 'Meshes')) {
      const mesh = grObject(value, 'mesh');
      const name = grString(mesh.Name, 'mesh name');
      if (SKIPPED_MESH.test(name)) continue;
      meshes.push(loadMesh(mesh, name, file.attach, file.texture, textures, boneIndex));
    }
  }
  return meshes;
}

function loadMesh(
  mesh: GrObject,
  name: string,
  attach: number | null,
  fixed: TextureSlot | null,
  textures: Map<string, TextureSlot>,
  boneIndex: Map<string, number>,
): Mesh {
  const bindings = grList(mesh.BoneBindings, 'bone bindings').map((b) => boneIndex.get(grString(grObject(b, 'bone binding').BoneName, 'bone name')));
  if (attach === null && bindings.includes(undefined)) throw new Error('Unbound Warlock bone in ' + name);
  const vertices = grRaw(grObject(mesh.PrimaryVertexData, 'vertex data').Vertices, name + ' vertices');
  const count = vertices.count;
  // Positions are BinormalInt16 scaled by the mesh's VertexScale; normals BinormalInt8.
  const scale = grNumber(grObject(mesh.ExtendedData, name + ' extended data').VertexScale, name + ' vertex scale');
  const pos = rawColumn(vertices, 'Position');
  const nor = rawColumn(vertices, 'Normal');
  const tex = rawColumn(vertices, 'TextureCoordinates0');
  const position = new Float64Array(count * 3);
  const normal = new Float64Array(count * 3);
  const uv = new Float64Array(count * 2);
  const weights: [number, number][][] = [];
  const boneWeights = attach === null ? rawColumn(vertices, 'BoneWeights') : null;
  const boneIndices = attach === null ? rawColumn(vertices, 'BoneIndices') : null;
  for (let v = 0; v < count; v++) {
    for (let j = 0; j < 3; j++) {
      position[v * 3 + j] = (pos.values[v * pos.width + j] * scale) / 32767;
      normal[v * 3 + j] = nor.values[v * nor.width + j] / 127;
    }
    uv[v * 2] = tex.values[v * tex.width];
    uv[v * 2 + 1] = tex.values[v * tex.width + 1];
    const list: [number, number][] = [];
    if (boneWeights && boneIndices)
      for (let j = 0; j < boneWeights.width; j++) {
        const w = boneWeights.values[v * boneWeights.width + j] / 255;
        if (w) list.push([bindings[boneIndices.values[v * boneIndices.width + j]]!, w]);
      }
    weights.push(list);
  }
  const topology = grObject(mesh.PrimaryTopology, name + ' topology');
  const indices = grNumbers(topology.Indices16, name + ' indices');
  if (!indices.length) throw new Error('Expected an indexed mesh: ' + name);
  const triangles = Uint16Array.from(indices, (i) => i & 65535);
  const materials = grList(mesh.MaterialBindings, name + ' materials');
  const groups = grList(topology.Groups, name + ' groups').map((value) => {
    const group = grObject(value, 'triangle group');
    const first = grNumber(group.TriFirst, 'TriFirst');
    let texture = fixed;
    if (!texture) {
      const binding = grObject(materials[grNumber(group.MaterialIndex, 'material index')], name + ' material');
      texture = textures.get(textureKey(grString(grObject(binding.Material, 'material').Name, 'material name')))!;
    }
    return { start: 3 * first, end: 3 * (first + grNumber(group.TriCount, 'TriCount')), texture };
  });
  return {
    count,
    position,
    normal,
    uv,
    weights,
    attach,
    triangles,
    groups,
    posed: new Float32Array(count * 6),
    screen: new Float32Array(count * 6),
  };
}

/** The model, decoding only the named clips of the 300-odd. */
export function loadWarlock(read: ReadFile, clips: readonly string[]): WarlockModel {
  const bones = loadBones(read);
  return { bones, meshes: loadMeshes(read, bones), clips: loadClips(read, clips) };
}

/**
 * The world matrix of each bone and its skinning matrix (world times inverse bind) at `phase` (0 to 1) through a
 * clip. A bone the clip doesn't move keeps its bind transform.
 */
export function pose(model: WarlockModel, clipName: string, phase: number): { world: Mat4[]; skin: Mat4[] } {
  const clip = model.clips.get(clipName);
  if (!clip) throw new Error('Missing animation ' + clipName);
  const time = phase * clip.duration;
  const world: Mat4[] = [];
  const skin: Mat4[] = [];
  for (const bone of model.bones) {
    const track = clip.tracks.get(bone.name);
    let p: ArrayLike<number> = bone.position;
    let q: ArrayLike<number> = bone.orientation;
    let s: ArrayLike<number> = bone.scaleShear;
    if (track) {
      p = sampleCurve(new Float32Array(track[0].dimension), track[0], time);
      q = normalizeQuat(sampleCurve(new Float32Array(track[1].dimension), track[1], time));
      s = sampleCurve(new Float32Array(track[2].dimension), track[2], time);
    }
    const m = fromRotationTranslation(identity(), q, p);
    const shear = identity();
    for (let j = 0; j < 9; j++) shear[j + Math.floor(j / 3)] = s[j];
    multiply(m, m, shear);
    if (bone.parent >= 0) multiply(m, world[bone.parent], m);
    // Attachments use the world matrix; only the skinned body needs the inverse bind transform.
    world.push(m);
    skin.push(multiply(identity(), m, bone.inverseWorld));
  }
  return { world, skin };
}

/** Skins every mesh into its `posed` positions and normals for a clip at `phase`. */
export function animate(model: WarlockModel, clipName: string, phase: number) {
  const { world, skin } = pose(model, clipName, phase);
  for (const mesh of model.meshes) {
    const a = mesh.posed;
    for (let v = 0; v < mesh.count; v++) {
      const x = mesh.position[v * 3], y = mesh.position[v * 3 + 1], z = mesh.position[v * 3 + 2];
      const nx = mesh.normal[v * 3], ny = mesh.normal[v * 3 + 1], nz = mesh.normal[v * 3 + 2];
      const o = v * 6;
      a.fill(0, o, o + 6);
      const weights: [number, number][] = mesh.attach === null ? mesh.weights[v] : [[mesh.attach, 1]];
      for (const [bone, w] of weights) {
        const r = mesh.attach === null ? skin[bone] : world[bone];
        for (let j = 0; j < 3; j++) {
          a[o + j] += (r[j] * x + r[j + 4] * y + r[j + 8] * z + r[j + 12]) * w;
          a[o + j + 3] += (r[j] * nx + r[j + 4] * ny + r[j + 8] * nz) * w;
        }
      }
    }
  }
}
