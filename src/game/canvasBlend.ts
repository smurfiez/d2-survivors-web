// Pixi's canvas renderer (a page with no WebGL and no WebGPU: HOR-9279's 2015 iMac, whose GPU Chromium 152 can't use)
// draws each blend as it was asked, not as the one before it left the canvas.
//
// Pixi 8.22 remembers the last blend it set (CanvasContextSystem._activeBlendMode) and sets none when the next draw wants
// the same. But a Graphics, a tiled sprite and a mask each draw between the context's save() and restore(), and restore()
// puts back the operation from before them, which Pixi doesn't see; and the light maps draw on canvases of their own,
// each with its own operation. So a normal Graphics (a health bar, a shape on the floor) after a flame left the canvas
// adding while Pixi thought it normal: the hero and the camp's people were added onto the ground, see-through. After the
// light map it was left multiplying, and the corner map came out black.
import type { Renderer } from 'pixi.js';

interface BlendContext {
  activeContext: { globalCompositeOperation: string };
  blendModes: Record<string, string>;
  _activeBlendMode: string;
  setBlendMode(mode: string): void;
}

/**
 * Has the canvas renderer set a blend whenever the canvas's own isn't the one wanted, whatever Pixi remembers; and the
 * lights' 'max' (the brightest of the two), which Canvas2D has no name for, drawn with its nearest, 'lighten', where
 * `lighten` says the browser has it. False for any other renderer, which it leaves alone.
 */
export function fixCanvasBlends(renderer: Renderer, lighten = true): boolean {
  if (renderer.name !== 'canvas') return false;
  const system = (renderer as unknown as { canvasContext?: BlendContext }).canvasContext;
  if (!system?.blendModes) return false;
  if (lighten) system.blendModes.max = 'lighten';
  const set = system.setBlendMode.bind(system);
  system.setBlendMode = (mode) => {
    const wanted = system.blendModes[mode] ?? 'source-over';
    // Pixi's own first: it says once which blends the canvas can't do.
    set(mode);
    if (system.activeContext.globalCompositeOperation !== wanted) system.activeContext.globalCompositeOperation = wanted;
  };
  return true;
}
