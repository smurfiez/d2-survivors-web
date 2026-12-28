// The pad's cursor over the game's HTML screens (HOR-511): the level-up cards, Charsi's and the smiths' windows, the
// character screen with its inventory and stash, the pause, death and town cards, Transfer Save. A focus that steps
// between whatever a click would press (padNav.ts), drawn as a gold frame, and presses it as the mouse does: it moves
// a virtual mouse there (hover boxes, the item in hand and its tint follow it) and clicks, right-clicks or Shift- and
// Ctrl-clicks where it is. Every screen keeps its own mouse handling; on a grid, the cursor steps cell by cell, as
// D2R's controller inventory does, and an item under it is what a click there picks up.
import type { Direction } from './gamepad.ts';
import { nearestTarget, nextTarget, type Rect } from './padNav.ts';

/**
 * What can take focus: buttons, an inventory or stash cell, a slot of any paper doll (the hero's, a merc's: HOR-1690),
 * and anything with a click handler.
 */
const PRESSABLE = 'button, a[href], input, .cell, [data-doll] .slot, [data-pad]';

/** A grid of cells (the inventory, the stash): its cells take focus, not the grid, and nor do the items over them. */
function isGrid(node: Element) {
  return node.firstElementChild?.classList.contains('cell') ?? false;
}

function shows(node: HTMLElement) {
  const box = node.getBoundingClientRect();
  if (box.width < 2 || box.height < 2) return false;
  if (box.right <= 0 || box.bottom <= 0 || box.left >= innerWidth || box.top >= innerHeight) return false;
  const check = (node as HTMLElement & { checkVisibility?: (o: object) => boolean }).checkVisibility;
  if (check && !check.call(node, { checkOpacity: true, checkVisibilityCSS: true })) return false;
  return getComputedStyle(node).pointerEvents !== 'none';
}

/** The targets on `layer` now, in the page's order. */
export function padTargets(layer: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  const all = layer.querySelectorAll<HTMLElement>('*');
  const taken = new Set<Element>();
  for (const node of all) {
    const pressable = node.matches(PRESSABLE) || node.onclick !== null;
    if (!pressable || (node as HTMLButtonElement).disabled || isGrid(node)) continue;
    // An item on a grid is reached through its cells; anything inside a target is pressed with it.
    if (node.classList.contains('item') && node.parentElement && isGrid(node.parentElement)) continue;
    let inside = false;
    for (let up = node.parentElement; up && up !== layer; up = up.parentElement) {
      if (taken.has(up)) {
        inside = true;
        break;
      }
    }
    if (inside || !shows(node)) continue;
    taken.add(node);
    found.push(node);
  }
  return found;
}

function rectOf(node: Element): Rect {
  const { left, top, width, height } = node.getBoundingClientRect();
  return { left, top, width, height };
}

/** The ancestors of `node` up to the document, itself first. */
function chain(node: Element | null) {
  const nodes: Element[] = [];
  for (let at = node; at; at = at.parentElement) nodes.push(at);
  return nodes;
}

export class PadCursor {
  private layer: HTMLElement | null = null;
  private target: HTMLElement | null = null;
  /** The virtual mouse, in client pixels. */
  private point = { x: -1, y: -1 };
  /** What the virtual mouse is over, innermost first, for its enter and leave events. */
  private over: Element[] = [];
  private ring: HTMLElement | null = null;

  /** The screen focus is on, or null with none. */
  get on() {
    return this.layer;
  }

  get focused() {
    return this.target;
  }

  /**
   * Puts focus on `layer`, or keeps it there: a new screen starts on the first of `preferred` it has (its cards, the
   * inventory's first cell), else its first target. Called every frame: a target redrawn away (a sale, a page turned)
   * gives way to whatever now lies nearest where it was.
   */
  use(layer: HTMLElement, preferred: readonly string[] = []) {
    if (layer !== this.layer) {
      this.leave();
      this.layer = layer;
      this.target = null;
      this.point = { x: -1, y: -1 };
    }
    const target = this.target;
    if (target && target.isConnected && layer.contains(target) && shows(target)) return this.draw();
    const targets = padTargets(layer);
    if (targets.length === 0) {
      this.target = null;
      return this.draw();
    }
    let pick: HTMLElement | undefined;
    if (this.point.x >= 0) pick = targets[nearestTarget(targets.map(rectOf), this.point.x, this.point.y)];
    for (const selector of preferred) {
      if (pick) break;
      pick = targets.find((t) => t.matches(selector));
    }
    this.focus(pick ?? targets[0]);
  }

  /** One step of the D-pad or stick; false when nothing lies that way. */
  move(direction: Direction) {
    if (!this.layer) return false;
    const targets = padTargets(this.layer);
    if (!this.target) {
      if (targets[0]) this.focus(targets[0]);
      return !!targets[0];
    }
    // Off an item, not just off a cell: the step goes on past the cells the same item covers, as D2R's cursor jumps
    // from item to item.
    const item = this.itemUnder();
    let from = this.target;
    for (let tries = 0; tries < 8; tries++) {
      const others = targets.filter((t) => t !== from);
      const i = nextTarget(others.map(rectOf), rectOf(from), direction);
      if (i < 0) return false;
      from = others[i];
      const box = from.getBoundingClientRect();
      if (!item || this.itemAt(box.left + box.width / 2, box.top + box.height / 2) !== item) break;
    }
    this.focus(from);
    return true;
  }

  /** The item tile under the cursor, if any. */
  private itemUnder() {
    return this.itemAt(this.point.x, this.point.y);
  }

  private itemAt(x: number, y: number) {
    if (!this.layer) return null;
    return document.elementsFromPoint(x, y).find((node) => node.classList.contains('item') && this.layer!.contains(node)) ?? null;
  }

  /** Focus on `node`, and the virtual mouse onto its centre. */
  focus(node: HTMLElement) {
    this.target = node;
    const box = node.getBoundingClientRect();
    this.hover(box.left + box.width / 2, box.top + box.height / 2);
    this.draw();
  }

  /** A click where the cursor is (A), with Shift or Ctrl held as D2's sell and move-across clicks are. */
  click(keys: { shiftKey?: boolean; ctrlKey?: boolean } = {}) {
    const hit = this.hit();
    if (!hit) return;
    const at = { clientX: this.point.x, clientY: this.point.y, bubbles: true, cancelable: true, composed: true, view: window, ...keys };
    const pointer = { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 };
    hit.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
    hit.dispatchEvent(new PointerEvent('pointerup', { ...pointer, buttons: 0 }));
    hit.dispatchEvent(new MouseEvent('click', { ...at, button: 0, detail: 1 }));
  }

  /** A right-click where the cursor is: an item put on or taken off, a held skill rested. */
  secondary() {
    const hit = this.hit();
    if (!hit) return;
    hit.dispatchEvent(new MouseEvent('contextmenu', { clientX: this.point.x, clientY: this.point.y, bubbles: true, cancelable: true, button: 2, view: window }));
  }

  /** Focus off: the virtual mouse leaves what it was over and the frame goes. */
  release() {
    this.leave();
    this.layer = null;
    this.target = null;
    this.ring?.classList.add('hidden');
  }

  /**
   * What a mouse at the cursor would press: the topmost element there on this screen (an item over its cell), past
   * boxes drawn over it, or the target itself.
   */
  private hit(): HTMLElement | null {
    const target = this.target;
    if (!target || !this.layer) return null;
    const under = document.elementsFromPoint(this.point.x, this.point.y).find((node) => this.layer!.contains(node) && !(node instanceof HTMLCanvasElement && !target.contains(node)));
    return (under as HTMLElement | undefined) ?? target;
  }

  /** The virtual mouse to (x, y): leaves and enters what it moves off and onto, then moves there, as a real one does. */
  private hover(x: number, y: number) {
    this.point = { x, y };
    const hit = this.hit();
    const now = chain(hit);
    const at = { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window };
    for (const node of this.over) if (!now.includes(node)) node.dispatchEvent(new PointerEvent('pointerleave', at));
    for (const node of [...now].reverse()) if (!this.over.includes(node)) node.dispatchEvent(new PointerEvent('pointerenter', at));
    this.mark(now);
    this.over = now;
    (hit ?? document.body).dispatchEvent(new PointerEvent('pointermove', { ...at, bubbles: true, composed: true }));
  }

  private leave() {
    const at = { clientX: this.point.x, clientY: this.point.y, pointerId: 1, pointerType: 'mouse', isPrimary: true, view: window };
    for (const node of this.over) node.dispatchEvent(new PointerEvent('pointerleave', at));
    this.mark([]);
    this.over = [];
  }

  /**
   * CSS's :hover follows only a real mouse, never these synthetic events, so the item the virtual mouse is over carries
   * `pad-over` instead: style.css shows its sockets and runes on it as on a hovered one (HOR-6454).
   */
  private mark(now: Element[]) {
    for (const node of this.over) if (!now.includes(node) && node.classList.contains('item')) node.classList.remove('pad-over');
    for (const node of now) if (node.classList.contains('item')) node.classList.add('pad-over');
  }

  /** The gold frame round what's focused: the item under the cursor where there is one, as D2R frames it. */
  private draw() {
    const ring = (this.ring ??= Object.assign(document.createElement('div'), { id: 'pad-focus' }));
    if (!ring.isConnected) document.body.append(ring);
    const target = this.target;
    if (!target) return ring.classList.add('hidden');
    const hit = this.hit();
    const item = hit?.closest<HTMLElement>('.item');
    const box = (item && target.parentElement?.contains(item) ? item : target).getBoundingClientRect();
    ring.classList.remove('hidden');
    ring.style.left = `${box.left}px`;
    ring.style.top = `${box.top}px`;
    ring.style.width = `${box.width}px`;
    ring.style.height = `${box.height}px`;
  }
}
