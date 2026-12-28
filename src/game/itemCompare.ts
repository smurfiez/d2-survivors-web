// D2R's compare (HOR-1605), pure: which worn gear an item is held up against, and where its box and theirs go on the
// screen, clear of the stats panel where there's room (HOR-5017) and never over a touch screen's Drop and Sell buttons
// (HOR-7671). D2 1.14 has none; D2R shows the worn item's box beside the hovered one while Shift is held. character.ts
// draws the boxes and says when.
import { SimMath } from './simMath.ts';
import { isWirtsLeg, offhandWeapon, wornSlot, type EquipSlot, type Item } from './items.ts';
import { isQuestItem } from './questItems.ts';
import { keepKey, slotKey, uniqueSlot } from './uniquesTab.ts';

/**
 * The worn gear `item` is compared with: what's worn where it would go. Rings show both worn rings; a weapon the one in
 * hand (the right's, or a dual wielder's left alone); a shield or a quiver whatever the left hand holds. Wirt's Leg, Cain's quest
 * items, charms, jewels and Larzuk's Essence are worn by no one: none.
 */
export function wornToCompare(item: Item, equipped: Partial<Record<EquipSlot, Item>>): Item[] {
  if (isWirtsLeg(item) || isQuestItem(item) || item.type === 'quest' || item.type === 'charm' || item.type === 'jewel' || item.type === 'essence') return [];
  const worn = item.type === 'ring' ? [equipped.ring1, equipped.ring2] : item.type === 'weapon' ? [equipped.weapon ?? offhandWeapon(equipped)] : [equipped[wornSlot(item.type)]];
  return worn.filter((w): w is Item => !!w && w !== item);
}

/**
 * The copy of `item` the stash's Uniques tab keeps (HOR-3326), to hold a new one up against before it's put in or
 * sold: a unique or a set item of a name the tab keeps one of (`kept`, the tab's by place: the stash open), a runeword
 * on its kind of base (HOR-6356, keepKey), never the kept one itself. D2R's side-by-side compare, with the collection
 * where D2R has the worn gear.
 */
export function collectionToCompare(item: Item, kept: ReadonlyMap<string, readonly Item[]> | null): Item | null {
  if (!kept || !uniqueSlot(item)) return null;
  const copy = kept.get(slotKey(item))?.find((other) => keepKey(other) === keepKey(item));
  return copy && copy !== item ? copy : null;
}

export interface Size {
  width: number;
  height: number;
}

/** A box on the screen, in client pixels. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CompareLayout {
  /** Each box's top-left, in the order given: the hovered item's first, then the worn ones. */
  at: { left: number; top: number }[];
  /** How much each box is drawn at, below 1 only where even the best arrangement doesn't fit `room`. */
  scale: number;
  /** One above another (a phone held upright), not side by side. */
  stacked: boolean;
}

/**
 * Where the hovered item's box (`boxes[0]`) and the worn boxes after it (one or more) go round `anchor`, inside `room` (the screen less its
 * safe area and edge). Side by side where there's room, the worn ones on the side that keeps the item's box nearest
 * its item; else one above another (a phone held upright), the item's box nearest its item. Above the anchor where
 * they fit, else below, else as near as they fit. Whichever arrangement needs less shrinking wins, side by side on a
 * tie; where neither fits, every box shrinks alike. With `avoid` (the stats panel, HOR-5017) under any of them, they're
 * laid out in the room on the item's side of it instead, unless that would shrink them below CLEAR_SHRINK of the rest.
 */
export function layoutCompare(anchor: Area, boxes: Size[], room: Area, gap: number, avoid: Area | null = null): CompareLayout {
  const full = layoutIn(anchor, boxes, room, gap);
  if (!avoid || overlaps(anchor, avoid) || !full.at.some((at, i) => overlaps(areaOf(at, boxes[i], full.scale), avoid))) return full;
  // Clear of the stats panel (HOR-5017) in the room on the item's side of it, unless that shrinks them a lot more.
  const clear = roomsBeside(anchor, room, avoid, gap)
    .map((side) => layoutIn(anchor, boxes, side, gap))
    .sort((a, b) => b.scale - a.scale)[0];
  return clear && clear.scale >= full.scale * CLEAR_SHRINK ? clear : full;
}

/**
 * How small the compare boxes may get, against what the whole screen would draw them at, to keep clear of the stats
 * panel (HOR-5017): a ring's three boxes go a quarter smaller beside it on a 1080p screen, still easily read; past
 * that they'd be harder to read than the numbers they keep clear of, and go over the panel as before.
 */
export const CLEAR_SHRINK = 0.75;

/**
 * Where an item's own box goes by `anchor`, its item, inside `room` (HOR-5017): centred above the item as D2's, else
 * below it, else as near as it fits. With `avoid` on the screen (the stats panel, whose numbers preview what the item
 * changes, HOR-222) and that over it, the box goes in the room on the item's side of the panel instead: above the item
 * where it fits there, else below, else beside the item away from the panel, else as near as it fits; where that room
 * is too narrow for it, where D2's would.
 *
 * `keepClear` (HOR-7671) is what the box must never hide: a touch screen's Drop and Sell buttons, which act on the item
 * in hand while its box is up. Where the place above keeps on them (a long unique's box off a tall item in the bag's
 * top row fits neither above nor below it, and went to the screen's bottom, over the buttons), the box goes in the
 * room clear of them instead: as little over its item and the stats panel as it can be, then as near its item, which
 * on a phone held upright is over the paper doll. A box taller than the screen (a phone held sideways draws it at 1×)
 * goes in a room beside them that spans the screen's height, from its top, as it went before. Only where no room clear
 * of them holds it does it stay where it was.
 */
export function placeItemBox(anchor: Area, box: Size, room: Area, gap: number, avoid: Area | null = null, keepClear: readonly Area[] = []): { left: number; top: number } {
  const placed = placeOffPanel(anchor, box, room, gap, avoid);
  // A button the anchor is on (the Drop button's own "Drop <name>?") isn't one to keep clear of.
  const buttons = keepClear.filter((area) => !overlaps(anchor, area));
  const hides = (at: { left: number; top: number }) => buttons.some((area) => overlaps(areaOf(at, box), area));
  if (!hides(placed)) return placed;
  const over = (at: { left: number; top: number }, area: Area | null) => (area ? overlapArea(areaOf(at, box), area) : 0);
  const centre = (area: Area) => ({ x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 });
  const from = centre(anchor);
  const far = (at: { left: number; top: number }) => {
    const c = centre(areaOf(at, box));
    return SimMath.hypot(c.x - from.x, c.y - from.y);
  };
  const best = roomsClear(room, buttons, gap)
    .filter((side) => side.right - side.left >= box.width && (side.bottom - side.top >= box.height || (side.top <= room.top && side.bottom >= room.bottom)))
    .flatMap((side) => placesIn(anchor, box, side, gap, avoid))
    .filter((at) => !hides(at))
    .map((at) => ({ at, item: over(at, anchor), panel: over(at, avoid), far: far(at) }))
    .sort((a, b) => a.item - b.item || a.panel - b.panel || a.far - b.far)[0];
  return best?.at ?? placed;
}

/** placeItemBox's place before HOR-7671: D2's, else clear of the stats panel (HOR-5017). */
function placeOffPanel(anchor: Area, box: Size, room: Area, gap: number, avoid: Area | null): { left: number; top: number } {
  const d2 = nearItem(anchor, box, room, gap);
  if (!avoid || overlaps(anchor, avoid) || !overlaps(areaOf(d2.at, box), avoid)) return d2.at;
  const sides = roomsBeside(anchor, room, avoid, gap).filter((side) => side.right - side.left >= box.width && side.bottom - side.top >= box.height);
  const centre = (anchor.top + anchor.bottom) / 2;
  const beside = (side: Area) => {
    const left = side.left >= anchor.right ? anchor.right + gap : anchor.left - gap - box.width;
    if (left < side.left || left + box.width > side.right) return null;
    return { left, top: clamp(centre - box.height / 2, side.top, side.bottom - box.height) };
  };
  const placed = sides.map((side) => nearItem(anchor, box, side, gap));
  return (
    placed.find((p) => p.fits)?.at ??
    sides.map(beside).find((at) => at && !overlaps(areaOf(at, box), avoid)) ??
    placed[0]?.at ??
    d2.at
  );
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/**
 * The parts of `room` a gap clear of every one of `areas` (HOR-7671): above them, below, left of and right of them all,
 * taken together (Drop and Sell stand side by side).
 */
function roomsClear(room: Area, areas: readonly Area[], gap: number): Area[] {
  const left = Math.min(...areas.map((a) => a.left));
  const right = Math.max(...areas.map((a) => a.right));
  const top = Math.min(...areas.map((a) => a.top));
  const bottom = Math.max(...areas.map((a) => a.bottom));
  return [
    { ...room, bottom: Math.min(room.bottom, top - gap) },
    { ...room, top: Math.max(room.top, bottom + gap) },
    { ...room, right: Math.min(room.right, left - gap) },
    { ...room, left: Math.max(room.left, right + gap) },
  ];
}

/**
 * The places a box may go inside `side`, a room it fits in (HOR-7671): where placeItemBox's would go there, clear of the
 * stats panel or not; beside its item, left or right; and the room's top and its bottom, centred on its item. A box
 * taller than the room goes from its top.
 */
function placesIn(anchor: Area, box: Size, side: Area, gap: number, avoid: Area | null) {
  const x = clamp((anchor.left + anchor.right) / 2 - box.width / 2, side.left, side.right - box.width);
  const y = clamp((anchor.top + anchor.bottom) / 2 - box.height / 2, side.top, side.bottom - box.height);
  const places = [
    placeOffPanel(anchor, box, side, gap, avoid),
    nearItem(anchor, box, side, gap).at,
    { left: anchor.right + gap, top: y },
    { left: anchor.left - gap - box.width, top: y },
    { left: x, top: side.top },
    { left: x, top: side.bottom - box.height },
  ];
  const tall = box.height > side.bottom - side.top;
  return places.filter((at) => at.left >= side.left - 1e-6 && at.left + box.width <= side.right + 1e-6 && (tall ? Math.abs(at.top - side.top) < 1e-6 : at.top >= side.top - 1e-6 && at.top + box.height <= side.bottom + 1e-6));
}

/** How much of the screen two areas share, in square pixels. */
function overlapArea(a: Area, b: Area) {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

/** Whether two areas share any of the screen (touching edges don't). */
export function overlaps(a: Area, b: Area) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function areaOf(at: { left: number; top: number }, size: Size, scale = 1): Area {
  return { left: at.left, top: at.top, right: at.left + size.width * scale, bottom: at.top + size.height * scale };
}

/** D2's place for one box: centred above `anchor`, else below, else as near below as `room` allows; `fits` if not the last. */
function nearItem(anchor: Area, box: Size, room: Area, gap: number) {
  const left = clamp((anchor.left + anchor.right) / 2 - box.width / 2, room.left, room.right - box.width);
  if (anchor.top - gap - box.height >= room.top) return { at: { left, top: anchor.top - gap - box.height }, fits: true };
  if (anchor.bottom + gap + box.height <= room.bottom) return { at: { left, top: anchor.bottom + gap }, fits: true };
  return { at: { left, top: clamp(anchor.bottom + gap, room.top, room.bottom - box.height) }, fits: false };
}

/**
 * The parts of `room` clear of `avoid`, a gap off it, on the anchor's side of it: right of it for an item right of the
 * stats panel, and so on (two where the item is off a corner).
 */
function roomsBeside(anchor: Area, room: Area, avoid: Area, gap: number): Area[] {
  const x = (anchor.left + anchor.right) / 2;
  const y = (anchor.top + anchor.bottom) / 2;
  const sides: Area[] = [];
  if (x >= avoid.right) sides.push({ ...room, left: Math.max(room.left, avoid.right + gap) });
  if (x <= avoid.left) sides.push({ ...room, right: Math.min(room.right, avoid.left - gap) });
  if (y >= avoid.bottom) sides.push({ ...room, top: Math.max(room.top, avoid.bottom + gap) });
  if (y <= avoid.top) sides.push({ ...room, bottom: Math.min(room.bottom, avoid.top - gap) });
  return sides;
}

function layoutIn(anchor: Area, boxes: Size[], room: Area, gap: number): CompareLayout {
  const roomWidth = room.right - room.left;
  const roomHeight = room.bottom - room.top;
  const sum = (sizes: number[]) => sizes.reduce((a, b) => a + b, 0) + gap * (sizes.length - 1);
  const rowSize = { width: sum(boxes.map((b) => b.width)), height: Math.max(...boxes.map((b) => b.height)) };
  const columnSize = { width: Math.max(...boxes.map((b) => b.width)), height: sum(boxes.map((b) => b.height)) };
  const fit = (size: Size) => Math.min(1, roomWidth / size.width, roomHeight / size.height);
  const stacked = fit(columnSize) > fit(rowSize);
  const scale = fit(stacked ? columnSize : rowSize);
  const scaled = boxes.map((b) => ({ width: b.width * scale, height: b.height * scale }));
  const space = gap * scale;
  const size = { width: (stacked ? columnSize : rowSize).width * scale, height: (stacked ? columnSize : rowSize).height * scale };
  const centre = (anchor.left + anchor.right) / 2;
  // Above where it fits, else below, else as near below as the room allows (character.ts's box does the same).
  const above = anchor.top - gap - size.height >= room.top;
  const below = !above && anchor.bottom + gap + size.height <= room.bottom;
  const top = above ? anchor.top - gap - size.height : clamp(anchor.bottom + gap, room.top, room.bottom - size.height);

  const at = boxes.map(() => ({ left: 0, top: 0 }));
  if (stacked) {
    // The item's box nearest its item: at the bottom above it, at the top below it.
    const order = above || (!below && top + size.height <= anchor.top) ? [...boxes.keys()].slice(1).concat(0) : [...boxes.keys()];
    const middle = clamp(centre, room.left + size.width / 2, room.right - size.width / 2);
    let y = top;
    for (const i of order) {
      at[i] = { left: middle - scaled[i].width / 2, top: y };
      y += scaled[i].height + space;
    }
    return { at, scale, stacked };
  }
  // The worn boxes left of the item's, or right of it where that keeps the item's box nearer its item.
  const worn = scaled.slice(1).reduce((width, b) => width + b.width, 0) + space * Math.max(0, boxes.length - 2);
  const rowAt = (wornLeft: boolean) => {
    const itemLeft = centre - scaled[0].width / 2;
    const left = clamp(wornLeft ? itemLeft - worn - space : itemLeft, room.left, room.right - size.width);
    const itemAt = wornLeft ? left + worn + space : left;
    return { left, itemAt, off: Math.abs(itemAt + scaled[0].width / 2 - centre) };
  };
  const leftSide = rowAt(true);
  const rightSide = rowAt(false);
  const wornLeft = leftSide.off <= rightSide.off;
  const row = wornLeft ? leftSide : rightSide;
  // Lined up along the edge nearest the item: their bottoms above it, their tops below it.
  const y = (i: number) => (above ? top + size.height - scaled[i].height : top);
  at[0] = { left: row.itemAt, top: y(0) };
  let x = wornLeft ? row.left : row.itemAt + scaled[0].width + space;
  for (let i = 1; i < boxes.length; i++) {
    at[i] = { left: x, top: y(i) };
    x += scaled[i].width + space;
  }
  return { at, scale, stacked };
}
