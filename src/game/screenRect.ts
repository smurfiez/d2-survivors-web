/**
 * An element's box on the screen in the pixels pointer events report (HOR-3701). The panels held upright are drawn at
 * the screen's size with CSS zoom (style.css `--pt-panel`), and WebKit before late 2025 (iOS 18's Safari, and iOS
 * 26.2's, under which every iPhone browser runs) answered getBoundingClientRect inside a zoom unscaled by it: at 0.74
 * the inventory measured 290 px wide from x 149 where it showed 215 px wide from x 110, so a tap took a cell up and to
 * the left of the finger's, or none. Where the browser answers that way, the box is scaled back by the zoom it's under.
 */
export type ScreenBox = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** A box measured unscaled by `zoom`, as it shows: every length and position times the zoom. */
export function scaledBox(box: Pick<ScreenBox, 'left' | 'top' | 'width' | 'height'>, zoom: number): ScreenBox {
  const left = box.left * zoom;
  const top = box.top * zoom;
  const width = box.width * zoom;
  const height = box.height * zoom;
  return { left, top, right: left + width, bottom: top + height, width, height };
}

let unscaled: boolean | null = null;

/** Whether this browser answers getBoundingClientRect inside a CSS zoom unscaled by it, measured once. */
export function zoomUnscaled() {
  if (unscaled !== null) return unscaled;
  const outer = document.createElement('div');
  outer.style.cssText = 'position:fixed;left:0;top:0;zoom:2;visibility:hidden;pointer-events:none';
  const inner = document.createElement('div');
  inner.style.cssText = 'width:10px;height:10px';
  outer.append(inner);
  document.body.append(outer);
  const width = inner.getBoundingClientRect().width;
  outer.remove();
  // 20 where the zoom is counted; 10 where it isn't. Nothing laid out (0) says nothing: asked again next time.
  if (width > 0) unscaled = width < 15;
  return !!unscaled;
}

/**
 * The zoom an element is drawn at: its own and its ancestors' together, short of the root. Chrome before 128 (the old
 * zoom, which the probe finds unscaled) gives the root the screen's own scale as its zoom, 1.25 at Windows' 125%, though
 * it scales no box: counted, every box came out 1.25 times too big and too far right and down, and an item put down
 * went up and left of the cursor (HOR-4399, Chrome 109). The game sets no zoom on the root.
 */
export function zoomOf(node: Element) {
  let zoom = 1;
  for (let at: Element | null = node; at && at !== document.documentElement; at = at.parentElement) zoom *= parseFloat(getComputedStyle(at).zoom) || 1;
  return zoom;
}

/** `node`'s box on the screen, as pointer events' clientX and clientY see it. */
export function screenRect(node: Element): ScreenBox {
  const box = node.getBoundingClientRect();
  const zoom = zoomUnscaled() ? zoomOf(node) : 1;
  return zoom === 1 ? box : scaledBox(box, zoom);
}
