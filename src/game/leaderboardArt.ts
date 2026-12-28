// The leaderboard's window (HOR-2716): D2's own ladder screen, Battle.net's (town.json ladder, BIGMENU\
// HardcoreLadderBckg.dc6, 373×373), made as wide and as tall as the board wants by repeating its middle: a column of its
// stone and table between the ornamented sides, a band of stone above the table for the board's title and Terror's
// tiers, and a band of the table's body for its rows. Its edges, its heading bar, its scroll trough and the socket at
// its foot stay D2's. The tab is D2's Overall tab, shortened the same way where five don't fit (a phone held upright).
// Pure geometry here, for the tests; `drawStretched` paints it on a canvas.

/** Where the ladder art has its parts, in its own pixels (measured off the DC6). */
export const LADDER_ART = {
  size: 373,
  /** The table's gold lines: its top, under its heading bar, its foot; its left, the scroll trough's left, its right. */
  tableTop: 71,
  headBottom: 94,
  tableBottom: 317,
  left: 14,
  trough: 338,
  right: 354,
  /** The dark socket at its foot, left: a button's place. */
  socket: { x: 16, y: 329, width: 96, height: 32 },
  /** The ladder tab (overalltab.dc6). Its shut frame's line along its foot is 3 px over its bottom. */
  tab: { width: 85, height: 29, foot: 26 },
} as const;

/** A piece of one axis: source pixels [from, to) copied once, or repeated until `length` is filled. */
export interface Piece {
  from: number;
  to: number;
  length: number;
}

/** The pieces across: the left side, its stone and table repeated, the right side with the trough. */
const COLUMN = { from: 120, to: 250 };
/** The pieces down: the top's ornaments, a band of stone (repeated, for the title), the heading, the body (repeated). */
const BAND = { from: 46, to: 70 };
const BODY = { from: 110, to: 290 };

/** The window's two layouts: a wide screen's (and a phone held sideways), and a phone held upright's. */
export interface LadderLayout {
  width: number;
  height: number;
  across: Piece[];
  down: Piece[];
  /** The table, in the window's pixels: its gold lines as LADDER_ART names them. */
  table: { top: number; headBottom: number; bottom: number; left: number; trough: number; right: number };
  rows: { top: number; height: number; count: number };
  socket: { x: number; y: number; width: number; height: number };
  tabs: { y: number; width: number; count: number };
}

/**
 * The window `width` wide, with `count` rows of `rowHeight` in its table and `band` more pixels of stone above it than
 * D2's (the ladder's own 24 are its tabs').
 */
export function ladderLayout(width: number, count: number, rowHeight: number, band: number): LadderLayout {
  const art = LADDER_ART;
  const across: Piece[] = [
    { from: 0, to: COLUMN.from, length: COLUMN.from },
    { from: COLUMN.from, to: COLUMN.to, length: width - COLUMN.from - (art.size - COLUMN.to) },
    { from: COLUMN.to, to: art.size, length: art.size - COLUMN.to },
  ];
  const shiftX = width - art.size;
  const bandLength = BAND.to - BAND.from + band;
  const top = art.tableTop + band;
  const headBottom = art.headBottom + band;
  // The body from under the heading's line to over the foot's, the rows in it.
  const bodyTop = headBottom + 1;
  const bottom = bodyTop + count * rowHeight + 1;
  const bodyLength = BODY.to - BODY.from + (bottom - (art.tableBottom + band));
  const down: Piece[] = [
    { from: 0, to: BAND.from, length: BAND.from },
    { from: BAND.from, to: BAND.to, length: bandLength },
    { from: BAND.to, to: BODY.from, length: BODY.from - BAND.to },
    { from: BODY.from, to: BODY.to, length: bodyLength },
    { from: BODY.to, to: art.size, length: art.size - BODY.to },
  ];
  const height = down.reduce((sum, p) => sum + p.length, 0);
  const shiftY = height - art.size;
  return {
    width,
    height,
    across,
    down,
    table: { top, headBottom, bottom, left: art.left, trough: art.trough + shiftX, right: art.right + shiftX },
    rows: { top: bodyTop, height: rowHeight, count },
    socket: { ...art.socket, y: art.socket.y + shiftY },
    tabs: { y: top - art.tab.foot, width: Math.min(art.tab.width, Math.floor((art.trough + shiftX - art.left - 2) / 5)), count: 5 },
  };
}

/**
 * A tab's width for `count` tabs along the table's top: D2's own where they fit, else shortened alike (`layout.tabs` is
 * five's; Hardcore's camp has six, its ladder's, HOR-3541).
 */
export const tabWidth = (layout: LadderLayout, count: number) => Math.min(LADDER_ART.tab.width, Math.floor((layout.table.trough - layout.table.left - 2) / count));

/** A wide screen's window: 680 × 462, ten rows, its band of stone over the table holding the row of classes too. */
export const WIDE = ladderLayout(680, 10, 26, 50);
/** A phone held upright's: 360 × 574, eleven rows of two lines, and the classes in two rows of four over the table. */
export const NARROW = ladderLayout(360, 11, 32, 70);

/** Paints `image` on `canvas` as `across` × `down` lay it out. */
export function drawStretched(canvas: HTMLCanvasElement, image: CanvasImageSource, across: Piece[], down: Piece[]) {
  const width = across.reduce((sum, p) => sum + p.length, 0);
  const height = down.reduce((sum, p) => sum + p.length, 0);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  let y = 0;
  for (const row of down) {
    let x = 0;
    for (const column of across) {
      for (let dy = 0; dy < row.length; dy += row.to - row.from) {
        const h = Math.min(row.to - row.from, row.length - dy);
        for (let dx = 0; dx < column.length; dx += column.to - column.from) {
          const w = Math.min(column.to - column.from, column.length - dx);
          ctx.drawImage(image, column.from, row.from, w, h, x + dx, y + dy, w, h);
        }
      }
      x += column.length;
    }
    y += row.length;
  }
}

/** The tab `width` wide: its ends as D2 drew them, the stone between repeated. */
export function tabPieces(width: number): { across: Piece[]; down: Piece[] } {
  const { tab } = LADDER_ART;
  const end = 8;
  return {
    across: [
      { from: 0, to: end, length: end },
      { from: end, to: tab.width - end, length: width - 2 * end },
      { from: tab.width - end, to: tab.width, length: end },
    ],
    down: [{ from: 0, to: tab.height, length: tab.height }],
  };
}
