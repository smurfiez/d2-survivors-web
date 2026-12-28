// A texture freed must leave Pixi's batches too (HOR-2167). Pixi 8 lays out a render group's batches, each with the
// list of textures it binds, when what the group draws changes in structure, and keeps them while it doesn't: a sprite
// that turns to a frame on a page the batch already binds is updated in place (SpritePipe.validateRenderable,
// Batcher.checkAndUpdateTexture), and the page it showed before stays on the batch's list, bound every frame though
// nothing draws it any more. Free that page, and the next frame binds a destroyed texture: Tristram's Carvers falling
// once Cain was freed left fallen1-WL (their walk, on the Fallen's pages) on a batch for the frame after the monster bank
// let it go, and ?texturecheck failed the smoke gate. Neither the stage walk (textureCheck.ts) nor the banks' own check
// (textureHolders.ts) can see such a page, as no sprite holds it.
//
// So what frees art a sprite may have drawn (sprites.ts's pages and sheets, the hero's gear, the floor's, the items')
// calls rebatch(): every render group on the stage lays its batches out again at the next frame, from what its sprites
// draw now. Once for each free, a second at most apart (the banks collect once a second), not every frame.
import { Texture, type BindGroup, type Container, type Renderer, type RenderGroup } from 'pixi.js';

let stage: Container | null = null;

/** The stage whose batches a free lays out again (display.ts guardDisplay, at start-up). */
export function batchStage(root: Container | null) {
  stage = root;
}

/** Has every render group on the stage lay out its batches again before it next draws. */
export function rebatch() {
  const group = stage?.renderGroup;
  if (group) relayout(group);
}

function relayout(group: RenderGroup) {
  group.structureDidChange = true;
  for (const child of group.renderGroupChildren) relayout(child);
}

/**
 * Takes the last filter's input off Pixi's filter bind group (HOR-8044). Pixi's FilterSystem binds every filter's input
 * (a texture from its TexturePool, at 1, its sampler at 2, a blend's back texture at 3) on one bind group, and leaves
 * the last one there after the frame. A renderer resize (the window's, or RenderScale stepping the resolution as frames
 * slow down) has the pool destroy the idle textures sized for the old screen, that one among them, and Pixi warns "a
 * 'textureSource' was destroyed while still bound to a shader" (and its 'textureSampler'): a Windows player's Cow Level
 * report, the trip's hue filter on the field every frame. The next filter binds its own input again, so EMPTY in its
 * place costs nothing; display.ts guardDisplay does this before every resize.
 */
export function unbindFilterInput(renderer: Renderer) {
  const group = (renderer as unknown as { filter?: { _globalFilterBindGroup?: BindGroup } }).filter?._globalFilterBindGroup;
  const resources = group?.resources;
  if (!group || !resources) return;
  const empty = Texture.EMPTY.source;
  if (resources[1]) group.setResource(empty, 1);
  if (resources[2]) group.setResource(empty.style, 2);
  if (resources[3]) group.setResource(empty, 3);
}
