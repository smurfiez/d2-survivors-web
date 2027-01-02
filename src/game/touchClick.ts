// One thumb on the movement stick while the other taps the HUD or a panel: mobile browsers give the second finger's
// pointerdown and pointerup, but withhold the compatibility `click` once the touch is a multi-touch gesture, so the
// button's onclick never ran. The belt already acts on pointerdown for that reason (HOR-3925, d2hud.ts); this restores
// the click for every other click-driven control at once: a touch press that overlapped another finger and lifted
// where it pressed (within the drag slop, as character.ts DRAG_PX) gets one click, unless the browser sent its own.
import { SimMath } from './simMath.ts';

/** The same 10 px slop a finger may wander and still be a tap (character.ts DRAG_PX, hover's DRAG_PX). */
const TAP_SLOP = 10;
/** A target that handles a finger's press itself, and must not also get a synthesized click. */
const OPT_OUT = '[data-no-touch-click]';
/** The game view and the front-end canvas act on pointer events themselves. */
const OWN_POINTERS = '#stage, #frontend';

interface Press {
  target: EventTarget | null;
  x: number;
  y: number;
  moved: boolean;
  cancelled: boolean;
  /** Another touch pointer was down at some point during this press: the browser may withhold its click. */
  multi: boolean;
}

interface Pending {
  target: EventTarget;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout>;
}

/** Installs the multi-touch click fallback once on the page (or a test's event target). */
export function installTouchClicks(host: EventTarget = window) {
  const active = new Map<number, Press>();
  const pending = new Set<Pending>();
  let synthetic = false;

  const closest = (target: EventTarget | null, selector: string) => {
    const el = target as (Element & { closest?: (selector: string) => unknown }) | null;
    if (typeof el?.closest !== 'function') return null;
    try {
      return el.closest(selector);
    } catch {
      return null;
    }
  };

  /** The nearest common ancestor of where the finger came down and lifted, as the browser's own click is targeted. */
  const clickTarget = (down: EventTarget | null, up: EventTarget | null): EventTarget | null => {
    if (!down && !up) return null;
    if (closest(down, OWN_POINTERS) || closest(up, OWN_POINTERS)) return null;
    if (closest(down, OPT_OUT) || closest(up, OPT_OUT)) return null;
    let node = up;
    while (node) {
      if (node === down) return node;
      if (typeof (node as Node).contains === 'function' && (node as Node).contains(down as Node)) return node;
      node = (node as Element).parentElement ?? null;
    }
    return down ?? up;
  };

  const queue = (target: EventTarget, x: number, y: number) => {
    const entry: Pending = {
      target,
      x,
      y,
      timer: setTimeout(() => {
        pending.delete(entry);
        synthetic = true;
        try {
          target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 0, detail: 1 }));
        } finally {
          synthetic = false;
        }
      }, 0),
    };
    pending.add(entry);
  };

  const onDown = (e: Event) => {
    const p = e as PointerEvent;
    if (p.pointerType !== 'touch') return;
    const multi = active.size > 0;
    for (const other of active.values()) other.multi = true;
    active.set(p.pointerId, { target: p.target, x: p.clientX, y: p.clientY, moved: false, cancelled: false, multi });
  };

  const onMove = (e: Event) => {
    const p = e as PointerEvent;
    if (p.pointerType !== 'touch') return;
    const press = active.get(p.pointerId);
    if (press && SimMath.hypot(p.clientX - press.x, p.clientY - press.y) >= TAP_SLOP) press.moved = true;
  };

  const onUp = (e: Event) => {
    const p = e as PointerEvent;
    if (p.pointerType !== 'touch') return;
    const press = active.get(p.pointerId);
    if (!press) return;
    active.delete(p.pointerId);
    if (press.cancelled || press.moved || !press.multi) return;
    if (SimMath.hypot(p.clientX - press.x, p.clientY - press.y) >= TAP_SLOP) return;
    const target = clickTarget(press.target, p.target);
    if (target) queue(target, p.clientX, p.clientY);
  };

  const onCancel = (e: Event) => {
    const p = e as PointerEvent;
    if (p.pointerType !== 'touch') return;
    const press = active.get(p.pointerId);
    if (press) press.cancelled = true;
    active.delete(p.pointerId);
  };

  // A click the browser did send (a newer browser or one that counts the second finger as a tap) cancels the queued
  // copy at the same spot, so the handler runs once. Our own synthesized click returns through here and is ignored.
  const onClick = (e: Event) => {
    if (synthetic) return;
    const c = e as MouseEvent;
    for (const entry of [...pending]) {
      if (Math.abs(entry.x - c.clientX) <= 2 && Math.abs(entry.y - c.clientY) <= 2) {
        clearTimeout(entry.timer);
        pending.delete(entry);
      }
    }
  };

  const clear = () => {
    active.clear();
    for (const entry of pending) clearTimeout(entry.timer);
    pending.clear();
  };

  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener('pointermove', onMove, true);
  host.addEventListener('pointerup', onUp, true);
  host.addEventListener('pointercancel', onCancel, true);
  host.addEventListener('click', onClick, true);
  host.addEventListener('blur', clear, true);
}
