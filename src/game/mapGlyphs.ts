// The automap's marks as small pixel pictures (HOR-7273, the owner, 9 Nov: "shapes should mean something"): the shape
// says what a thing is, the colour (automap.ts MARK_STYLE) says which kind, in D2's own colours. Monsters are skulls,
// a quest's or a key's named one crowned (HOR-8316), the act's boss a bigger horned one; gear on the floor is a glint, large for unique, set and uncollected gear, small
// for rares and loot-filter keeps; a charm, a jewel, an essence, a key, a chest, a shrine, a portal and a quest's goal
// each look like themselves. Drawn white and tinted, so one picture serves every colour; the wiki's legend draws the
// same masks (wiki/pages/gettingStarted.ts), so the two can't drift apart.

/** A glyph's pixels, top row first: `#` is lit, anything else is clear (no letters, so the Korean check never reads them as text). */
export const GLYPHS = {
  skull: ['.#####.', '#######', '#..#..#', '#..#..#', '#######', '.##.##.', '.#.#.#.'],
  // A named one's (HOR-8316): the skull under a three-pointed crown, a pixel clear between them.
  crownSkull: ['#..#..#', '##.#.##', '#######', '.......', '.#####.', '#######', '#..#..#', '#..#..#', '#######', '.##.##.', '.#.#.#.'],
  bossSkull: ['#.......#', '##.....##', '.#######.', '#########', '##..#..##', '##..#..##', '#########', '.##.#.##.', '.#.#.#.#.'],
  lootBag: ['..#.#..', '...#...', '..###..', '.#####.', '#######', '#######', '.#####.'],
  glint: ['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...'],
  smallGlint: ['..#..', '.###.', '#####', '.###.', '..#..'],
  charm: ['.#####.', '#######', '##.#.##', '###.###', '##.#.##', '#######', '.#####.'],
  jewel: ['.#######.', '##.#.#.##', '#########', '.#######.', '..#####..', '...###...', '....#....'],
  flame: ['..#..', '.##..', '.###.', '#####', '##.##', '.###.'],
  key: ['.###.....', '#...#####', '#...#.#.#', '.###.....'],
  chest: ['.#######.', '#.......#', '#########', '#...#...#', '#..###..#', '#.......#', '#########'],
  tower: ['..#..', '.###.', '#####', '.#.#.', '.###.', '.#.#.', '.###.', '.###.', '#####'],
  portal: ['..###..', '.#...#.', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '.#...#.', '..###..'],
  exclaim: ['#', '#', '#', '#', '#', '.', '#'],
} as const satisfies Record<string, readonly string[]>;

export type GlyphName = keyof typeof GLYPHS;

/** A glyph's size in its own pixels. */
export function glyphSize(name: GlyphName) {
  const rows = GLYPHS[name];
  return { w: Math.max(...rows.map((row) => row.length)), h: rows.length };
}

/** A glyph's lit pixels, as [column, row]. */
export function glyphCells(name: GlyphName): [number, number][] {
  const cells: [number, number][] = [];
  GLYPHS[name].forEach((row, y) => [...row].forEach((c, x) => c === '#' && cells.push([x, y])));
  return cells;
}

/** How dark the one-pixel edge round each glyph is, so it reads on Act V's snow as well as on Act IV's lava. */
export const EDGE_ALPHA = 0.45;

/** Canvas pixels per glyph pixel: drawn at one screen pixel each, the map's render scale (up to 2 on a phone) still has whole pixels to sample. */
export const GLYPH_RES = 4;

/**
 * A glyph as a canvas, its pixels white inside a one-pixel dark edge (EDGE_ALPHA), a pixel of room each side, each
 * pixel GLYPH_RES canvas pixels across: tinted by its mark's colour, the white takes the colour and the edge stays dark.
 */
export function glyphCanvas(name: GlyphName): HTMLCanvasElement {
  const { w, h } = glyphSize(name);
  const canvas = document.createElement('canvas');
  canvas.width = (w + 2) * GLYPH_RES;
  canvas.height = (h + 2) * GLYPH_RES;
  const g = canvas.getContext('2d')!;
  g.scale(GLYPH_RES, GLYPH_RES);
  const cells = glyphCells(name);
  // Each pixel of the edge once: overlapping fills would stack darker where pixels meet.
  const lit = new Set(cells.map(([x, y]) => `${x + 1},${y + 1}`));
  const edge = new Set<string>();
  for (const [x, y] of cells) for (let dy = 0; dy <= 2; dy++) for (let dx = 0; dx <= 2; dx++) if (!lit.has(`${x + dx},${y + dy}`)) edge.add(`${x + dx},${y + dy}`);
  g.fillStyle = `rgba(0,0,0,${EDGE_ALPHA})`;
  for (const at of edge) {
    const [x, y] = at.split(',').map(Number);
    g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = '#ffffff';
  for (const [x, y] of cells) g.fillRect(x + 1, y + 1, 1, 1);
  return canvas;
}
