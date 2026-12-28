// Stacking the names of gear on the floor so none prints over another (HOR-236).
//
// D2 draws every ground label as its own box on the screen: D2Client keeps one rect per item for its alt text
// (D2AltDrawStrc, with the item, its name and the box's left, top, right and bottom, in The Phrozen Keep's D2MOO
// headers, source/D2CommonDefinitions/include/D2Structs.OtherDLLs.h), the same box the cursor highlights and clicks. Where
// two items' boxes would cover each other, one box moves straight up or down, never sideways, so the names of a pile
// read as a column over it. D2R kept the rule: its bug report "Item labels rapidly flicker back and forth between A/B
// and B/A ordering" (us.forums.blizzard.com/en/d2r/t/7613) shows two "vertically overlapping" labels resolved one above
// the other. D2Client's routine itself isn't published, so the order is ours: the name lowest on the screen (then the
// leftmost) keeps its place over its item, and each one above it climbs to the lowest free line at or over its own. The
// order follows only where the items lie, so a pile reads the same every time (unlike D2R's flicker), and taking one
// item lets the names above it each drop a line, in the same order.

/** A name over an item: centred on `x`, its bottom at `bottom` where it would sit alone, `width` by `height`. */
export interface LabelBox {
  x: number;
  bottom: number;
  width: number;
  height: number;
}

/** What keeps two names apart, in world units: across (between their ends) and up and down (between their lines). */
export interface LabelGaps {
  across: number;
  down: number;
}

// Slack for the sums of floats: a box set right against another doesn't count as covering it.
const EPS = 1e-6;

/**
 * Where each label's bottom goes so none covers another, in the order given. A label only moves up, to the lowest free
 * spot at or over its own; the lowest on screen (then the leftmost, then the first given) is placed first and stays.
 * Labels that don't come near each other keep their places, so this can run on the whole floor at once. `fixed` are
 * names that stay where they are (a portal's): a label in the way of one climbs over it.
 */
export function stackLabels(boxes: readonly LabelBox[], gaps: LabelGaps, fixed: readonly LabelBox[] = []): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].bottom - boxes[a].bottom || boxes[a].x - boxes[b].x || a - b);
  // Names that never move (the end's portals', HOR-8682) are in place before any: the others climb over them.
  const placed: { left: number; right: number; top: number; bottom: number }[] = fixed.map((box) => ({
    left: box.x - box.width / 2 - gaps.across / 2,
    right: box.x + box.width / 2 + gaps.across / 2,
    top: box.bottom - box.height - gaps.down,
    bottom: box.bottom,
  }));
  const bottoms = boxes.map((box) => box.bottom);
  for (const i of order) {
    const box = boxes[i];
    const left = box.x - box.width / 2 - gaps.across / 2;
    const right = box.x + box.width / 2 + gaps.across / 2;
    // The labels it could run into: those it shares some width with.
    const beside = placed.filter((p) => p.left < right - EPS && left < p.right - EPS);
    const free = (bottom: number) => {
      const top = bottom - box.height - gaps.down;
      return beside.every((p) => p.bottom <= top + EPS || bottom <= p.top + EPS);
    };
    // Its own line, or just over one in the way: the lowest that's free. Over the highest is always free.
    let best = box.bottom;
    if (!free(best)) {
      const spots = beside.map((p) => p.top).filter((top) => top < box.bottom);
      spots.sort((a, b) => b - a);
      best = spots.find(free)!;
    }
    bottoms[i] = best;
    // Its box keeps the gap over the name, so the next label's line sits clear of this one's.
    placed.push({ left, right, top: best - box.height - gaps.down, bottom: best });
  }
  return bottoms;
}
