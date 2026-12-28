// HOR-6454: an item the pad's cursor is on shows its sockets, and a runeword's runes in them, as one under the mouse
// does. The mouse's come from CSS's :hover, which the pad's virtual mouse (padFocus.ts, synthetic pointer events) never
// sets, so the cursor marks the item it's over and style.css shows the sockets on that mark too.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { PadCursor } from "../src/game/padFocus.ts";

/** Just enough of an element for the cursor: a box, a parent, classes, events. */
class Node {
  parentElement: Node | null = null;
  children: Node[] = [];
  classes = new Set<string>();
  style: Record<string, string> = {};
  isConnected = true;
  onclick = null;
  box: { left: number; top: number; width: number; height: number };
  constructor(
    box = { left: 0, top: 0, width: 0, height: 0 },
    names: string[] = [],
  ) {
    this.box = box;
    for (const name of names) this.classes.add(name);
  }
  classList = {
    contains: (name: string) => this.classes.has(name),
    add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]) =>
      names.forEach((n) => this.classes.delete(n)),
    toggle: (name: string, on?: boolean) => {
      const want = on ?? !this.classes.has(name);
      if (want) this.classes.add(name);
      else this.classes.delete(name);
      return want;
    },
  };
  append(...nodes: Node[]) {
    for (const node of nodes) {
      node.parentElement = this;
      this.children.push(node);
    }
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  contains(node: Node | null): boolean {
    for (let at = node; at; at = at.parentElement) if (at === this) return true;
    return false;
  }
  closest(selector: string): Node | null {
    const name = selector.replace(/^\./, "");
    for (let at: Node | null = this; at; at = at.parentElement)
      if (at.classes.has(name)) return at;
    return null;
  }
  getBoundingClientRect() {
    const { left, top, width, height } = this.box;
    return {
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    };
  }
  dispatchEvent() {
    return true;
  }
}

const cellBox = (x: number) => ({
  left: x * 29,
  top: 0,
  width: 29,
  height: 29,
});

let layer: Node;
let grid: Node;
let cells: Node[];
let sword: Node;
const saved: Record<string, unknown> = {};

beforeEach(() => {
  // An inventory row of three cells, a socketed sword over the first, nothing over the others.
  layer = new Node({ left: 0, top: 0, width: 300, height: 100 });
  grid = new Node({ left: 0, top: 0, width: 87, height: 29 });
  cells = [0, 1, 2].map((x) => new Node(cellBox(x), ["cell"]));
  sword = new Node(cellBox(0), ["item"]);
  grid.append(...cells, sword);
  layer.append(grid);
  const body = new Node();
  const g = globalThis as Record<string, unknown>;
  for (const key of ["document", "PointerEvent", "window", "HTMLCanvasElement"])
    saved[key] = g[key];
  g.window = g;
  g.HTMLCanvasElement = class {};
  g.PointerEvent = class {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
  g.document = {
    body,
    createElement: () => new Node(),
    elementsFromPoint: (x: number, y: number) => {
      const under = (n: Node) => {
        const b = n.box;
        return (
          x >= b.left &&
          x < b.left + b.width &&
          y >= b.top &&
          y < b.top + b.height
        );
      };
      // Topmost first: the item over its cell.
      return [sword, ...cells].filter(under);
    },
  };
});

afterEach(() => {
  const g = globalThis as Record<string, unknown>;
  for (const [key, value] of Object.entries(saved)) g[key] = value;
});

describe("the pad’s cursor on an item shows its sockets (HOR-6454)", () => {
  test("the item under the cursor is marked while it is there, and unmarked when the cursor moves off or lets go", () => {
    const pad = new PadCursor();
    (pad as unknown as { layer: Node }).layer = layer;
    pad.focus(cells[0] as unknown as HTMLElement);
    expect(sword.classes.has("pad-over")).toBe(true);
    pad.focus(cells[2] as unknown as HTMLElement);
    expect(sword.classes.has("pad-over")).toBe(false);
    pad.focus(cells[0] as unknown as HTMLElement);
    expect(sword.classes.has("pad-over")).toBe(true);
    pad.release();
    expect(sword.classes.has("pad-over")).toBe(false);
  });

  test("style.css shows an item’s sockets under the pad’s mark as it does under the mouse", () => {
    const css = readFileSync("src/style.css", "utf8");
    const rule = css
      .match(/([^{}]*)\{\s*display: grid;\s*\}/g)
      ?.find((r) => r.includes(".item:hover .sockets"));
    expect(rule).toBeDefined();
    expect(rule).toContain(".item.pad-over .sockets");
  });
});
