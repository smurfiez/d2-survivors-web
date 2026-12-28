// One way to leave an endgame level (HOR-8286, the owner's 19 Nov; The Siege's doors first, HOR-8155,
// docs/design/2026-11-17-pit-and-endless.md): D2's two kinds of portal by where the level's end fell. The blue Town
// Portal leaves for the camp with everything carried; it opens nearest the hero, so a Hardcore hero's way out is the
// closest. One to four red portals go on, in a row, each its label over it: The Siege's three acts, the Pit's next tier
// by each of its three offers (HOR-9240) and its replay, Tools of the Trade's "Again". A click, a tap or the pad takes
// one, never a step into it: Game.ts takes it through the `exitPortal` command, which the act's log keeps, so a replay
// takes the same.
//
// The portals are the act's red portal's pieces (portal.ts), so a lockstep run counts them in its checksum alike; where
// they stand is the world's (where the end fell, the hero, the run's view), never this page's art, and a click's hit is
// the gate's sheet's.
import { SimMath } from './simMath.ts';
import { Portal, PORTAL_MARGIN, portalInView, type Keep } from './portal.ts';
import { worldLabel, worldTextScale, type WorldLabel } from './worldText.ts';
import { TOWN_PORTAL_LABEL } from './actPortal.ts';
import type { World } from './types.ts';
import { blockLabels } from './pickups.ts';
/** The red portals' widest spacing across the screen (world units): room for the longest label on one line. */
export const ROW_GAP = 320;
/** Their narrowest: two gates and a finger's slack round each (portal.ts TAP_SLACK) never touch. */
const MIN_GAP = 80;
/** How far down or up the screen the red row stands from the hero at most (world units): past the loot pulled round her. */
export const RED_FAR = 190;
/**
 * What the row keeps clear of the screen's top and bottom (world units): a red gate's label over it in view, two lines
 * of it at a small phone's text scale (worldText.ts: up to about 1.9 world units a font pixel on a 320-pixel-high
 * screen). From the run's view alone, never this page's text scale, so a replay lays the row alike.
 */
const ROW_MARGIN = 156;
/** How far the blue one stands from the hero, on her other side (world units): nearer her than any red one. */
export const BLUE_NEAR = 100;
/** The labels' height over a portal's foot (world units): over its gate's top. */
export const LABEL_RISE = 92;
/** A label's box narrower than its portal's share of the row (world units): a gap between neighbours' words. */
export const LABEL_SPARE = 12;
/** The blue portal's label at its widest (world units): the line on one row where the screen has room. */
export const BLUE_LABEL = 320;
/** From the edge of the blue portal's label to the smith's feet beside it (world units): her picture's half and some. */
export const SMITH_CLEAR = 40;
/**
 * A label's height the portals keep apart by where the ground moves them (world units): two lines at a small phone's
 * text scale, as ROW_MARGIN keeps over the row. From the run's view alone, never this page's text, as a replay lays them.
 */
const LABEL_HIGH = ROW_MARGIN - LABEL_RISE;
/** Its one line at that scale, where two lines' room is nowhere on the street: a label wraps on a phone alone. */
const LINE_HIGH = LABEL_HIGH / 2;
/** A gate's box round its foot (world units): the red gate's sheet (46 × 90, its foot at 23, 85) and a finger's slack. */
const GATE_BOX = { half: 35, up: 97, down: 17 };
/** Over everything on the field, the floor's item names too (a shrine's name stands at 100,000: shrines.ts TOP_Z). */
const TOP_Z = 200_000;

type Point = { x: number; y: number };

/** A portal's label and its colour: the blue one's blue, a red one's white, gold where it holds a treat. */
export interface ExitLabel {
  text: string;
  color: 'blue' | 'gold' | 'white';
}

/** Where the portals stand, and how wide each label may be (world units). */
export interface ExitLayout {
  blue: Point;
  red: Point[];
  /** The red row's spacing, each red label's room with LABEL_SPARE. */
  gap: number;
  /** The blue label's room. */
  blueWidth: number;
  /** Where the smith stands, beside the blue one, where one comes (the Pit's). */
  smith: Point | null;
}

/**
 * Where the portals stand (pure), laid out by the screen (`view`, its half sizes in world units): the `reds` red ones
 * (1-4) in a row across it on the side of the hero `at` is on (the spot away from the end's loot), as far from her as
 * the screen allows up to RED_FAR, spaced to fit its width (`gap`, what each label may take) inside the margin a portal
 * keeps from the screen's sides (portal.ts PORTAL_MARGIN: the row and the portals keep the same, so none is pulled in
 * over its neighbour); the blue on her other side, BLUE_NEAR from her, nearer her than any red one. With `smith`, the
 * smith beside the blue one, clear of its label, on the side away from `at`.
 */
export function exitSpots(at: Point, hero: Point, view: { halfW: number; halfH: number }, reds: number, smith = false): ExitLayout {
  const side = at.y < hero.y ? -1 : 1;
  // Past the blue one at the least, so it stays the nearest: on a short screen portal.ts keeps each gate in view.
  const dy = side * Math.max(BLUE_NEAR + 20, Math.min(RED_FAR, view.halfH - ROW_MARGIN));
  // Half the row's width, inside the portals' own margin from the screen's sides.
  const room = view.halfW - PORTAL_MARGIN.x;
  const count = Math.max(1, reds);
  const gap = Math.max(MIN_GAP, Math.min(ROW_GAP, (2 * room) / count));
  const red = Array.from({ length: count }, (_, i) => portalInView({ x: hero.x + (i - (count - 1) / 2) * gap, y: hero.y + dy }, hero, view));
  const blue = portalInView({ x: hero.x, y: hero.y - side * BLUE_NEAR }, hero, view);
  const blueWidth = Math.min(BLUE_LABEL, 2 * (room - (smith ? SMITH_CLEAR : 0)));
  const toward = at.x > hero.x ? -1 : 1;
  return { blue, red, gap, blueWidth, smith: smith ? { x: blue.x + toward * (blueWidth / 2 + SMITH_CLEAR), y: blue.y } : null };
}

export type Box = { left: number; right: number; top: number; bottom: number };
const gateBox = (p: Point): Box => ({ left: p.x - GATE_BOX.half, right: p.x + GATE_BOX.half, top: p.y - GATE_BOX.up, bottom: p.y + GATE_BOX.down });
const labelBox = (p: Point, width: number, high: number): Box => ({ left: p.x - width / 2, right: p.x + width / 2, top: p.y - LABEL_RISE - high, bottom: p.y - LABEL_RISE });
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * How strictly two portals keep apart (standsApart), strictest first: labels of two lines, of one, their gates alone,
 * and in a pocket of street too small for two gates side by side, their feet half a gate apart, never on one point.
 */
export const APART = ['labels', 'line', 'gates', 'feet'] as const;

/**
 * Whether a portal at `p`, its label `width` wide, stands clear of one at `q` (its label `qWidth`) (pure, HOR-9068):
 * neither's gate nor label over the other's, by `how` (APART). exitSpots' row keeps the strictest; on Tristram's map
 * each portal's move to the street (portal.ts openInView) keeps the strictest it can from those open before it.
 */
export function standsApart(p: Point, width: number, q: Point, qWidth: number, how: (typeof APART)[number] = 'labels'): boolean {
  if (how === 'feet') return SimMath.hypot(p.x - q.x, p.y - q.y) >= GATE_BOX.half;
  const [gate, other] = [gateBox(p), gateBox(q)];
  if (overlap(gate, other)) return false;
  if (how === 'gates') return true;
  const high = how === 'labels' ? LABEL_HIGH : LINE_HIGH;
  const [label, otherLabel] = [labelBox(p, width, high), labelBox(q, qWidth, high)];
  return !overlap(label, otherLabel) && !overlap(label, other) && !overlap(gate, otherLabel);
}

/** The armed portal's "Click again to enter" stands this far over its label (world units). */
const CONFIRM_GAP = 4;
/** A name put under its portal (labelSide) stands this far below the portal's foot (world units): clear of its gate. */
export const LABEL_DROP = GATE_BOX.down + 6;

/** Where a portal's name stands: over it, as D2 names what stands on the ground, or under it where that's covered. */
export type LabelSide = 'above' | 'below';

/**
 * Where portal `p`'s name, `width` by `height`, stands (pure, HOR-9240): over it, unless one of the HUD's panels over
 * the field (`panels`, in world units: the skill grid, the clock, the run's rows) covers it there and not under it.
 * Drawing alone: the portal stands where it stood, so a replay and the world's checksum never see it.
 */
export function labelSide(p: Point, width: number, height: number, panels: readonly Box[]): LabelSide {
  const above: Box = { left: p.x - width / 2, right: p.x + width / 2, top: p.y - LABEL_RISE - height, bottom: p.y - LABEL_RISE };
  const below: Box = { ...above, top: p.y + LABEL_DROP, bottom: p.y + LABEL_DROP + height };
  return panels.some((panel) => overlap(above, panel)) && !panels.some((panel) => overlap(below, panel)) ? 'below' : 'above';
}

export class ExitPortalsView {
  readonly portals: Portal[];
  /** Where the smith stands beside them, where one was asked for (before `spot` keeps it clear). */
  readonly smithAt: Point | null;
  /** Each portal's label, in the portals' order. */
  readonly labels: WorldLabel[];
  /** The "Click again to enter" over the portal a first press armed (arm), or null. */
  private confirm: WorldLabel | null = null;
  /** The portal armed and its words, for its line to follow its name (clearOf). */
  private armed: number | null = null;
  private armedText = '';
  /** Each label's side of its portal (clearOf), in the portals' order. */
  private sides: LabelSide[] = [];
  /** Other names by the portals the pile's names keep clear of too (keepClear). */
  private readonly others: WorldLabel[] = [];
  private readonly world: World;

  /** `reds` the red portals' labels in the row's order; `spot` keeps a point clear of walls and the screen's edge (Game.clearSpot). */
  constructor(world: World, reds: readonly ExitLabel[], at: Point, spot: (p: Point) => Point, smith = false) {
    this.world = world;
    const spots = exitSpots(at, world.player, world.view, reds.length, smith);
    this.smithAt = spots.smith;
    // Each label as wide as its share of the row, wrapped where a narrow screen gives less.
    const widths = [spots.blueWidth, ...reds.map(() => spots.gap - LABEL_SPARE)];
    const wanted = [spots.blue, ...reds.map((_, i) => spots.red[i])];
    // In the order they open, the blue one first, so it stays the nearest: on Tristram's map each keeps clear of those
    // open before it (HOR-9068), labels and all where the street has room, else gates at least, as its move to the street
    // can bring two together.
    const portals: Portal[] = [];
    wanted.forEach((want, i) => {
      const p = spot(want);
      const apart = APART.map((how): Keep => (q) => portals.every((o, j) => standsApart(q, widths[i], o, widths[j], how)));
      portals.push(new Portal(world, p.x, p.y, false, i === 0 ? { blue: true } : {}, i === 0 ? [] : apart));
    });
    this.portals = portals;
    const texts: ExitLabel[] = [{ text: TOWN_PORTAL_LABEL, color: 'blue' }, ...reds];
    this.labels = this.portals.map((portal, i) => {
      const { text, color } = texts[i];
      // In the font's pixels.
      const width = widths[i];
      const label = worldLabel(text, color, Math.floor(width / worldTextScale()));
      label.position.set(portal.x, portal.y - LABEL_RISE);
      label.zIndex = TOP_Z;
      world.layer.addChild(label);
      return label;
    });
    this.sides = this.labels.map(() => 'above');
    // The end's pile's names stack clear of these (HOR-8682), never under them.
    this.block();
  }

  /**
   * Each name clear of the HUD's panels over the field as the screen stands (HOR-9240, the lead's review: with a portal
   * by each act, a name under the skill grid or the run's rows left her not knowing where it led): under its portal
   * where a panel covers it over it (labelSide). `panels` in world units, each frame (Game.ts render). Drawing alone.
   */
  clearOf(panels: readonly Box[]) {
    let moved = false;
    this.labels.forEach((label, i) => {
      const portal = this.portals[i];
      const side = labelSide(portal, label.width, label.height, panels);
      if (side === this.sides[i]) return;
      this.sides[i] = side;
      label.position.set(portal.x, side === 'above' ? portal.y - LABEL_RISE : portal.y + LABEL_DROP + label.height);
      moved = true;
    });
    if (!moved) return;
    this.block();
    if (this.armed !== null) this.arm(this.armed, this.armedText);
  }

  /** A name standing by the portals that the end's pile's names keep clear of as of theirs: the Siege's stash chest's (HOR-8700). */
  keepClear(label: WorldLabel) {
    this.others.push(label);
    this.block();
  }

  /**
   * The names and gates the end's pile's names stack clear of (pickups.ts blockLabels): the portals' and the others'
   * names (HOR-8682), and each portal's gate (HOR-8967: the pile's names climbed over the REPLAY portal's gate, and a
   * click on a name is the loot's, HOR-8738, so only a click on its label went through).
   */
  private block() {
    const names = [...this.labels, ...this.others].map((label) => ({ x: label.x, bottom: label.y, width: label.width, height: label.height }));
    const gates = this.portals.map((p) => ({ x: p.x, bottom: p.y + GATE_BOX.down, width: 2 * GATE_BOX.half, height: GATE_BOX.up + GATE_BOX.down }));
    blockLabels(this.world, [...names, ...gates]);
  }

  /** Which portal a press at (x, y) lands on, its gate or its label: its index (0 the blue), or -1. */
  under(x: number, y: number, touch = false): number {
    const gate = this.portals.findIndex((p) => p.under(x, y, touch));
    if (gate >= 0) return gate;
    return this.labels.findIndex((label) => {
      const w = label.width / 2;
      return x >= label.x - w && x <= label.x + w && y >= label.y - label.height && y <= label.y;
    });
  }

  /**
   * The portals as one gate for the end's pile (actPortal.ts offThePile): the floor's gear and chests pulled round her
   * keep off every portal's picture.
   */
  gate(): { x: number; y: number; under(x: number, y: number, touch?: boolean): boolean } {
    const [blue] = this.portals;
    return { x: blue.x, y: blue.y, under: (x, y, touch) => this.portals.some((p) => p.under(x, y, touch)) };
  }

  /** The nearest portal to (x, y): the pad's interact takes it. */
  nearest(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    this.portals.forEach((p, i) => {
      const d = SimMath.hypot(p.x - x, p.y - y);
      if (d < bestD) [best, bestD] = [i, d];
    });
    return best;
  }

  /**
   * The portal a first press armed (HOR-8738, a player on the beta: a click on loot lying by a portal took the portal),
   * its "Click again to enter" in gold over its label, or none (`index` null); the second press goes through
   * (Game.ts pressExit). Its words are the page's: a touch screen's "Tap again to enter".
   */
  arm(index: number | null, text: string) {
    if (this.confirm && !this.confirm.destroyed) this.confirm.destroy();
    this.confirm = null;
    this.armed = index;
    this.armedText = text;
    const label = index === null ? undefined : this.labels[index];
    if (!label) return;
    const confirm = worldLabel(text, 'gold');
    // Over its name, or under it where the name stands under its portal (clearOf).
    confirm.position.set(label.x, this.sides[index!] === 'below' ? label.y + CONFIRM_GAP + confirm.height : label.y - label.height - CONFIRM_GAP);
    confirm.zIndex = TOP_Z;
    this.world.layer.addChild(confirm);
    this.confirm = confirm;
  }

  remove() {
    this.arm(null, '');
    for (const portal of this.portals) portal.remove();
    for (const label of this.labels) if (!label.destroyed) label.destroy();
    this.labels.length = 0;
    this.others.length = 0;
    blockLabels(this.world, []);
  }
}
