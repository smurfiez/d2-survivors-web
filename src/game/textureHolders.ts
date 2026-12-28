// What on the stage draws which textures (HOR-994), for ?texturecheck (textureCheck.ts) and for the art banks, which
// let an animation's sheets go only once nothing draws them (classes/art.ts, monsterBank.ts). Not only a Sprite's own
// texture (a TilingSprite's and a Mesh's too, the same field): a Graphics draws the textures of its fills, strokes and
// images (the automap's cels), and a ParticleContainer its particles'. Text draws Pixi's own.
import { Texture, type Container } from 'pixi.js';

interface GraphicsLike {
  context?: { instructions?: { action?: string; data?: { style?: { texture?: unknown }; image?: unknown } }[] };
}
interface ParticlesLike {
  particleChildren?: { texture?: unknown }[];
}

/** Every texture `node` itself draws (not its children's). */
export function texturesOf(node: Container): Texture[] {
  const out: Texture[] = [];
  const add = (texture: unknown) => {
    if (texture instanceof Texture && texture !== Texture.EMPTY && texture !== Texture.WHITE) out.push(texture);
  };
  add((node as { texture?: unknown }).texture);
  for (const instruction of (node as GraphicsLike).context?.instructions ?? []) {
    add(instruction.data?.style?.texture);
    add(instruction.data?.image);
  }
  for (const particle of (node as ParticlesLike).particleChildren ?? []) add(particle.texture);
  return out;
}

/**
 * Every texture drawn under `root`, shown or not (a node hidden this frame may show next with what it holds), each node
 * by texturesOf. The banks walk the whole stage with it: the hero's shadow and the units' (shadows.ts) are drawn
 * outside the world layer, from the units' own frames.
 */
export function heldTextures(root: Container, into = new Set<Texture>()): Set<Texture> {
  const visit = (node: Container) => {
    for (const texture of texturesOf(node)) into.add(texture);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return into;
}
