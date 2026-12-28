// HOR-9279: on a Mac whose GPU Chromium can't use, Pixi's canvas renderer drew the hero and the camp's people see-through
// and the corner map black. Pixi remembers the blend it last set; a Graphics or a mask restores the canvas to the one
// before it, and Pixi doesn't see. canvasBlend.ts sets it whenever the canvas's own differs.
import { CanvasContextSystem, type Renderer } from 'pixi.js';
import { expect, test } from 'vitest';
import { fixCanvasBlends } from '../src/game/canvasBlend.ts';

/** A 2D context's blend, with save() and restore() as a canvas keeps it. */
function context() {
  const saved: string[] = [];
  const c = {
    globalCompositeOperation: 'source-over',
    save: () => void saved.push(c.globalCompositeOperation),
    restore: () => void (c.globalCompositeOperation = saved.pop()!),
  };
  return c;
}

/** Pixi's own context system drawing on `on`; `fixed` as the game has it. */
function canvasRenderer(on: ReturnType<typeof context>, fixed: boolean) {
  const system = new CanvasContextSystem({} as never);
  system.activeContext = on as never;
  // Node has no canvas for Pixi's probe of the blends: as a browser has them.
  system.blendModes.multiply = 'multiply';
  const renderer = { name: 'canvas', canvasContext: system } as unknown as Renderer;
  if (fixed) expect(fixCanvasBlends(renderer)).toBe(true);
  /** What a sprite in `mode` is drawn with. */
  const sprite = (mode: string) => {
    system.setBlendMode(mode as never);
    return on.globalCompositeOperation;
  };
  /** A Graphics in `mode`, as CanvasGraphicsAdaptor draws one. */
  const graphics = (mode: string) => {
    on.save();
    system.setBlendMode(mode as never);
    on.restore();
  };
  return { system, sprite, graphics };
}

test("Pixi's own canvas renderer still needs the fix", () => {
  const { sprite, graphics } = canvasRenderer(context(), false);
  sprite('add');
  graphics('normal');
  // The hero after a flame and a health bar, added onto the ground. When Pixi draws him 'source-over', drop the fix.
  expect(sprite('normal')).toBe('lighter');
});

test('a unit after a flame and a shape is drawn solid', () => {
  const { sprite, graphics } = canvasRenderer(context(), true);
  sprite('add');
  graphics('normal');
  expect(sprite('normal')).toBe('source-over');
});

test('the corner map after the light map is not multiplied into black', () => {
  const { sprite, graphics } = canvasRenderer(context(), true);
  sprite('multiply');
  graphics('normal');
  expect(sprite('normal')).toBe('source-over');
});

test("each canvas has its own blend: the light map's leaves the screen's alone", () => {
  const screen = context();
  const { system, sprite } = canvasRenderer(screen, true);
  sprite('multiply');
  const map = context();
  system.activeContext = map as never;
  system.setBlendMode('normal');
  system.activeContext = screen as never;
  expect(sprite('normal')).toBe('source-over');
});

test("the lights' 'max' is drawn as 'lighten' where the browser has it", () => {
  expect(canvasRenderer(context(), true).sprite('max')).toBe('lighten');
});

test('a WebGL or WebGPU renderer is left alone', () => {
  for (const name of ['webgl', 'webgpu']) {
    const renderer = { name } as unknown as Renderer;
    expect(fixCanvasBlends(renderer)).toBe(false);
    expect(Object.keys(renderer)).toEqual(['name']);
  }
});
