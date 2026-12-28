// A page that's never drawn (HOR-8012): a replay's, in Node on the replay box, where no frame is ever rendered and no
// one looks. What only the drawing needs is left out, and what plays never reads it: a sprite's texture, tint, position,
// visibility and end are kept as ever (what plays reads some of them: a body's position, `destroyed`, a monster
// missile's `visible`, a texture's anchor as a fallback), only Pixi's bookkeeping for a render that never comes is cut.
// The live game never calls stopDrawing: replay.md, "The cost of one replay".
import { Container, RenderGroup, UPDATE_COLOR } from 'pixi.js';

/** Pixi's container as this file works on it: its internals beside its public face. */
type Inner = Container & { localColor: number; _updateFlags: number; _onUpdate(): void; _didViewChangeTick: number; parentRenderLayer?: { detach(c: Container): void } | null };

/**
 * Pixi's own, as they were before any page stopped drawing, and whether they're cut now. The process's, not a page's:
 * Pixi is one module for the process, while a replay's every page evaluates the game's modules afresh (boot.ts), this
 * one too, so a page after the first finds Pixi already cut and must not take the cut for Pixi's own.
 */
interface Held {
  cut: boolean;
  onChildUpdate: RenderGroup['onChildUpdate'];
  onChildViewUpdate: RenderGroup['onChildViewUpdate'];
  removeChild: Container['removeChild'];
  tint: PropertyDescriptor;
}
const HELD = Symbol.for('d2s.drawless');
const holder = globalThis as { [HELD]?: Held };
const pixi: Held = (holder[HELD] ??= {
  cut: false,
  onChildUpdate: RenderGroup.prototype.onChildUpdate,
  onChildViewUpdate: RenderGroup.prototype.onChildViewUpdate,
  removeChild: Container.prototype.removeChild,
  tint: Object.getOwnPropertyDescriptor(Container.prototype, 'tint')!,
});

/** Whether this page is never drawn (stopDrawing). */
export const isDrawless = () => pixi.cut;

/**
 * A tint as Pixi keeps it (Container.localColor, blue-green-red), for a plain number: what `Color.shared.setValue(v)
 * .toBgrNumber()` makes of it, without parsing a colour each time a monster's tint is set, every tick.
 */
export function bgrOf(rgb: number) {
  return ((rgb & 0xff) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 0xff);
}

/**
 * This page is never drawn, from now on (a replay's: tools/replay/play.ts, before its game is built). For the process:
 * the replay worker plays only replays.
 *
 * - **Pixi's render queues** are never filled: a render group lists each container that moved or changed for the next
 *   render, and with none ever coming the list kept every container a replay ever showed, destroyed or not (83,429 at the
 *   end of a 4-minute Terror run, HOR-8012).
 * - **A tint** that's a plain number is kept as Pixi keeps it, without parsing a colour.
 * - **removeChild** looks for the child from the end of its parent's children: the world's layer holds thousands, and
 *   what goes (a missile, an effect) came last.
 * - **Cosmetics** (cosmetics.ts) never play, **the UI's text** (ui.ts BitmapFont.canvas) is measured and laid out
 *   but never painted, and **the scenery's props** keep their frame and see-through as they are (scenery.ts animate,
 *   HOR-8382): isDrawless.
 */
export function stopDrawing() {
  if (pixi.cut) return;
  pixi.cut = true;
  RenderGroup.prototype.onChildUpdate = function () {};
  RenderGroup.prototype.onChildViewUpdate = function () {};
  Object.defineProperty(Container.prototype, 'tint', {
    ...pixi.tint,
    set(this: Inner, value: unknown) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 0xffffff) {
        pixi.tint.set!.call(this, value);
        return;
      }
      const bgr = bgrOf(value);
      if (bgr === this.localColor) return;
      this.localColor = bgr;
      this._updateFlags |= UPDATE_COLOR;
      this._onUpdate();
    },
  });
  Container.prototype.removeChild = function <U extends Container[]>(this: Inner, ...children: U): U[0] {
    if (children.length !== 1) return pixi.removeChild.apply(this, children) as U[0];
    const child = children[0] as Inner;
    const index = this.children.lastIndexOf(child);
    if (index < 0) return child;
    // Pixi's own (Container.removeChild) from here, the child found.
    this._didViewChangeTick++;
    this.children.splice(index, 1);
    if (this.renderGroup) this.renderGroup.removeChild(child);
    else if (this.parentRenderGroup) this.parentRenderGroup.removeChild(child);
    if (child.parentRenderLayer) child.parentRenderLayer.detach(child);
    child.parent = null;
    this.emit('childRemoved', child, this, index);
    child.emit('removed', this);
    return child;
  };
}

/** The drawing back as Pixi has it (a test's, after stopDrawing). */
export function drawAgain() {
  if (!pixi.cut) return;
  pixi.cut = false;
  RenderGroup.prototype.onChildUpdate = pixi.onChildUpdate;
  RenderGroup.prototype.onChildViewUpdate = pixi.onChildViewUpdate;
  Container.prototype.removeChild = pixi.removeChild;
  Object.defineProperty(Container.prototype, 'tint', pixi.tint);
}
