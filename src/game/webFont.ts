// D2's bitmap fonts as web fonts for the HTML text (HOR-161). D2 draws its text from DC6 glyph sheets, which the
// canvas screens use as they are; the HTML text needs a real font, so this traces each glyph's pixels into TrueType
// outlines and registers the result with the FontFace API. It's built in memory from the player's own install each
// time the game loads: no font file of D2's is ever written or served.

import type { BitmapFont, UiArt } from './ui.ts';

/** The family style.css puts first in --title-font. */
export const EXOCET = 'D2 Exocet';

/** Outline units a font pixel. */
const UNIT = 64;
/**
 * D2's letters drop a dark outline and shadow around their faces, all under a fifth of the font's peak light (a clean
 * gap in font42's histogram; see subtitle.ts's unshadow). A web font is one colour, so only the faces become outlines.
 */
const FACE = 0.2;
/** Cap height over the em, about Cinzel's (the stand-in until these load), so text keeps its size when they swap in. */
const CAP_HEIGHT = 0.7;
/** D2's .tbl code points are Latin-1; the typographic ones D2 lacks borrow its plain glyphs, as the canvas text does. */
const BORROWED: Record<number, number> = { 0x2018: 39, 0x2019: 39, 0x201c: 34, 0x201d: 34, 0x2013: 45, 0x2014: 45 };
const MIDDLE_DOT = 0xb7;

interface Glyph {
  advance: number;
  /** Closed rectilinear contours in font units, y up, clockwise around ink. */
  contours: [number, number][][];
}

let worn = false;

/**
 * D2's big Exocet (font42, its title font) as the HTML text's font. At the HTML's sizes (up to 32 px) it's only ever
 * drawn smaller than its glyphs are, so it never steps into blocks; its lowercase is D2's small capitals, as Cinzel's is.
 * A D2R install ships Exocet itself (HOR-494): `otf`, the player's own copy among their extracted files, is worn then.
 */
export function wearD2Exocet(fonts: UiArt['fonts'], otf: string | null = null) {
  if (worn || typeof FontFace === 'undefined') return;
  if (otf) {
    worn = true;
    new FontFace(EXOCET, `url(${otf})`)
      .load()
      .then((face) => document.fonts.add(face))
      .catch((e) => {
        // A bad copy: the traced one, as from a classic install.
        console.warn("D2R's Exocet didn't load", e);
        worn = false;
        wearD2Exocet(fonts);
      });
    return;
  }
  if (!fonts.font42) return;
  worn = true;
  registerWebFont(EXOCET, fonts.font42).catch((e) => console.warn("D2's Exocet didn't build", e));
}

/**
 * Builds `font` into a TrueType font and adds it to the page as `family`. Lowercase is whatever the D2 font draws
 * there (small capitals in most). Characters D2's font has no glyph for fall through to the next font in the CSS list.
 */
async function registerWebFont(family: string, font: BitmapFont, floor = FACE) {
  const face = new FontFace(family, buildTrueType(family, font, floor));
  document.fonts.add(await face.load());
}

/** `font`'s glyphs as a TrueType file. */
function buildTrueType(family: string, font: BitmapFont, face = FACE): ArrayBuffer {
  const { cellWidth, height, advance } = font.info;
  const blank = font.ink(0, face).join('');
  const capital = font.ink(72, face); // 'H'
  const rows = inkedRows(capital, cellWidth, height);
  const baseline = rows.bottom + 1;
  const capPx = baseline - rows.top;
  const unitsPerEm = Math.round((capPx * UNIT) / CAP_HEIGHT);

  const glyphs = new Map<number, Glyph>();
  for (let code = 32; code < 256; code++) {
    if (code >= 127 && code < 160) continue;
    const ink = font.ink(code, face);
    // D2 fills its empty code points with a placeholder glyph (code 0's).
    if (!advance[code] || (code !== 32 && ink.join('') === blank)) continue;
    glyphs.set(code, { advance: advance[code] * UNIT, contours: code === 32 ? [] : trace(ink, cellWidth, height, baseline) });
  }
  // D2's fonts have no middle dot (its canvas text draws '-'): a square of the capitals' stroke, at their middle.
  const stem = stroke(capital, cellWidth, height);
  const dot = stem * UNIT;
  const middle = Math.round((capPx * UNIT) / 2 - dot / 2);
  glyphs.set(MIDDLE_DOT, {
    advance: (stem * 3 + 2) * UNIT,
    contours: [
      [
        [stem * UNIT, middle],
        [stem * UNIT, middle + dot],
        [stem * 2 * UNIT, middle + dot],
        [stem * 2 * UNIT, middle],
      ],
    ],
  });
  for (const [code, from] of Object.entries(BORROWED)) {
    const glyph = glyphs.get(from);
    if (glyph) glyphs.set(Number(code), glyph);
  }

  return writeTrueType(family, {
    unitsPerEm,
    ascender: baseline * UNIT,
    descender: -(height - baseline) * UNIT,
    capHeight: capPx * UNIT,
    xHeight: lowercaseHeight(font, face, cellWidth, height, baseline) * UNIT,
    glyphs,
  });
}

function inkedRows(ink: Uint8Array, width: number, height: number) {
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!ink[y * width + x]) continue;
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return bottom < 0 ? { top: 0, bottom: height - 1 } : { top, bottom };
}

/** The x-height: the top of 'x', a small capital in most of D2's fonts. */
function lowercaseHeight(font: BitmapFont, face: number, width: number, height: number, baseline: number) {
  return baseline - inkedRows(font.ink(120, face), width, height).top;
}

/** The capitals' stem width: the narrowest run across the middle row of 'H'. */
function stroke(capital: Uint8Array, width: number, height: number) {
  const { top, bottom } = inkedRows(capital, width, height);
  const y = Math.round((top + bottom) / 2) - 2;
  let best = width;
  let run = 0;
  for (let x = 0; x <= width; x++) {
    if (x < width && capital[y * width + x]) run++;
    else if (run) {
      best = Math.min(best, run);
      run = 0;
    }
  }
  return Math.max(1, Math.min(best, 4));
}

/**
 * The ink's outline: every pixel edge between ink and no ink, chained into closed contours. Each edge runs with the
 * ink on its right once y points up (TrueType's clockwise outer contours, anticlockwise holes), so contours never
 * overlap; where two pixels touch only at a corner, the walk turns away and keeps them apart.
 */
function trace(ink: Uint8Array, width: number, height: number, baseline: number): [number, number][][] {
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && ink[y * width + x] === 1;
  // Edges in pixel corners (y down), keyed by their start corner.
  const stride = width + 1;
  const edges: { from: number; to: number; dx: number; dy: number; used: boolean }[] = [];
  const out = new Map<number, number[]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const from = y0 * stride + x0;
    edges.push({ from, to: y1 * stride + x1, dx: x1 - x0, dy: y1 - y0, used: false });
    const list = out.get(from);
    if (list) list.push(edges.length - 1);
    else out.set(from, [edges.length - 1]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!filled(x, y)) continue;
      // Anticlockwise on screen (y down), so clockwise once flipped.
      if (!filled(x, y - 1)) add(x + 1, y, x, y);
      if (!filled(x - 1, y)) add(x, y, x, y + 1);
      if (!filled(x, y + 1)) add(x, y + 1, x + 1, y + 1);
      if (!filled(x + 1, y)) add(x + 1, y + 1, x + 1, y);
    }
  }
  const contours: [number, number][][] = [];
  for (let i = 0; i < edges.length; i++) {
    if (edges[i].used) continue;
    const corners: number[] = [];
    let edge = edges[i];
    while (!edge.used) {
      edge.used = true;
      corners.push(edge.from);
      const next = (out.get(edge.to) ?? []).filter((j) => !edges[j].used);
      if (!next.length) break;
      // At a corner two pixels share diagonally, take the turn that stays with this pixel.
      const current = edge;
      const turn = (j: number) => current.dx * edges[j].dy - current.dy * edges[j].dx;
      edge = edges[next.length > 1 ? next.reduce((a, b) => (turn(a) < turn(b) ? a : b)) : next[0]];
    }
    const points = corners.map((c): [number, number] => [(c % stride) * UNIT, (baseline - Math.floor(c / stride)) * UNIT]);
    contours.push(straighten(points));
  }
  return contours;
}

/** Drops the corners in the middle of straight runs. */
function straighten(points: [number, number][]) {
  return points.filter((p, i) => {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[(i + 1) % points.length];
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
}

interface FontData {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  /** By code point. */
  glyphs: Map<number, Glyph>;
}

/** A minimal TrueType file: .notdef plus the glyphs, all on-curve straight lines, no hinting. */
function writeTrueType(family: string, font: FontData): ArrayBuffer {
  // One glyph per distinct Glyph, in code order; .notdef (empty) first.
  const order: Glyph[] = [{ advance: font.unitsPerEm / 2, contours: [] }];
  const ids = new Map<Glyph, number>();
  const cmap: [number, number][] = [];
  for (const code of [...font.glyphs.keys()].sort((a, b) => a - b)) {
    const glyph = font.glyphs.get(code)!;
    if (!ids.has(glyph)) {
      ids.set(glyph, order.length);
      order.push(glyph);
    }
    cmap.push([code, ids.get(glyph)!]);
  }

  // glyf and loca
  const glyf = new Writer();
  const loca: number[] = [];
  const box = { xMin: 0x7fff, yMin: 0x7fff, xMax: -0x8000, yMax: -0x8000 };
  const bounds: { xMin: number; xMax: number }[] = [];
  let maxPoints = 0;
  let maxContours = 0;
  for (const glyph of order) {
    loca.push(glyf.length);
    const points = glyph.contours.flat();
    if (!points.length) {
      bounds.push({ xMin: 0, xMax: 0 });
      continue;
    }
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const b = { xMin: Math.min(...xs), yMin: Math.min(...ys), xMax: Math.max(...xs), yMax: Math.max(...ys) };
    bounds.push(b);
    box.xMin = Math.min(box.xMin, b.xMin);
    box.yMin = Math.min(box.yMin, b.yMin);
    box.xMax = Math.max(box.xMax, b.xMax);
    box.yMax = Math.max(box.yMax, b.yMax);
    maxPoints = Math.max(maxPoints, points.length);
    maxContours = Math.max(maxContours, glyph.contours.length);
    glyf.i16(glyph.contours.length).i16(b.xMin).i16(b.yMin).i16(b.xMax).i16(b.yMax);
    let end = -1;
    for (const contour of glyph.contours) glyf.u16((end += contour.length));
    glyf.u16(0); // no instructions
    for (let i = 0; i < points.length; i++) glyf.u8(1); // on-curve, 16-bit deltas
    let last = 0;
    for (const [x] of points) glyf.i16(x - last), (last = x);
    last = 0;
    for (const [, y] of points) glyf.i16(y - last), (last = y);
    glyf.align(4);
  }
  loca.push(glyf.length);
  if (box.xMin > box.xMax) Object.assign(box, { xMin: 0, yMin: 0, xMax: 0, yMax: 0 });

  const advanceMax = Math.max(...order.map((g) => g.advance));
  const head = new Writer()
    .u32(0x00010000)
    .u32(0x00010000)
    .u32(0) // checkSumAdjustment, set below
    .u32(0x5f0f3cf5)
    .u16(0b1011) // baseline and left sidebearing at 0, integer scaling
    .u16(font.unitsPerEm)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
    .i16(box.xMin)
    .i16(box.yMin)
    .i16(box.xMax)
    .i16(box.yMax)
    .u16(0)
    .u16(8)
    .i16(2)
    .i16(1) // long loca
    .i16(0);
  const hhea = new Writer()
    .u32(0x00010000)
    .i16(font.ascender)
    .i16(font.descender)
    .i16(0)
    .u16(advanceMax)
    .i16(Math.min(0, ...bounds.map((b) => b.xMin)))
    .i16(Math.min(...order.map((g, i) => g.advance - bounds[i].xMax)))
    .i16(box.xMax)
    .i16(1)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .i16(0)
    .u16(order.length);
  const maxp = new Writer().u32(0x00010000).u16(order.length).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2);
  for (let i = 0; i < 8; i++) maxp.u16(0);
  const codes = cmap.map(([c]) => c);
  const os2 = new Writer()
    .u16(4)
    .i16(Math.round(order.reduce((s, g) => s + g.advance, 0) / order.length))
    .u16(400)
    .u16(5)
    .u16(0) // installable
    .i16(font.unitsPerEm / 2)
    .i16(font.unitsPerEm / 2)
    .i16(0)
    .i16(font.unitsPerEm / 8)
    .i16(font.unitsPerEm / 2)
    .i16(font.unitsPerEm / 2)
    .i16(0)
    .i16(font.unitsPerEm / 3)
    .i16(UNIT)
    .i16(Math.round(font.capHeight / 2))
    .i16(0);
  for (let i = 0; i < 10; i++) os2.u8(0); // panose
  os2
    .u32(0b11) // Basic Latin, Latin-1 Supplement
    .u32(0)
    .u32(0)
    .u32(0)
    .tag('D2SV')
    .u16(0x40 | 0x80) // regular; line metrics from the typo values
    .u16(Math.min(...codes))
    .u16(Math.min(0xffff, Math.max(...codes)))
    .i16(font.ascender)
    .i16(font.descender)
    .i16(0)
    .u16(font.ascender)
    .u16(-font.descender)
    .u32(1) // Latin 1
    .u32(0)
    .i16(font.xHeight)
    .i16(font.capHeight)
    .u16(0)
    .u16(32)
    .u16(0);
  const hmtx = new Writer();
  order.forEach((g, i) => hmtx.u16(g.advance).i16(bounds[i].xMin));
  const post = new Writer().u32(0x00030000).u32(0).i16(-UNIT).i16(UNIT).u32(0).u32(0).u32(0).u32(0).u32(0);

  const tables: [string, Writer][] = [
    ['OS/2', os2],
    ['cmap', cmapTable(cmap)],
    ['glyf', glyf],
    ['head', head],
    ['hhea', hhea],
    ['hmtx', hmtx],
    ['loca', loca.reduce((w, offset) => w.u32(offset), new Writer())],
    ['maxp', maxp],
    ['name', nameTable(family)],
    ['post', post],
  ];
  const file = new Writer();
  const log2 = Math.floor(Math.log2(tables.length));
  file
    .u32(0x00010000)
    .u16(tables.length)
    .u16(16 << log2)
    .u16(log2)
    .u16(tables.length * 16 - (16 << log2));
  let offset = 12 + tables.length * 16;
  for (const [tag, table] of tables) {
    table.align(4);
    file.tag(tag).u32(checksum(table.bytes())).u32(offset).u32(table.length);
    offset += table.length;
  }
  for (const [, table] of tables) file.append(table);
  const bytes = file.bytes();
  const headAt = 12 + tables.length * 16 + tables.slice(0, 3).reduce((s, [, t]) => s + t.length, 0);
  new DataView(bytes.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(bytes)) >>> 0);
  return bytes.buffer as ArrayBuffer;
}

/** A format 4 cmap: one segment per run of codes whose glyphs run alongside. */
function cmapTable(map: [number, number][]) {
  const segments: { start: number; end: number; delta: number }[] = [];
  for (const [code, id] of map) {
    const last = segments.at(-1);
    if (last && code === last.end + 1 && id - code === last.delta) last.end = code;
    else segments.push({ start: code, end: code, delta: id - code });
  }
  segments.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segments.length;
  const log2 = Math.floor(Math.log2(n));
  const sub = new Writer()
    .u16(4)
    .u16(16 + n * 8)
    .u16(0)
    .u16(n * 2)
    .u16(2 << log2)
    .u16(log2)
    .u16(n * 2 - (2 << log2));
  for (const s of segments) sub.u16(s.end);
  sub.u16(0);
  for (const s of segments) sub.u16(s.start);
  for (const s of segments) sub.u16((s.delta + 0x10000) & 0xffff);
  for (let i = 0; i < n; i++) sub.u16(0);
  return new Writer().u16(0).u16(1).u16(3).u16(1).u32(12).append(sub);
}

/** The family, style, full and PostScript names, for Windows (UTF-16BE). */
function nameTable(family: string) {
  const names: [number, string][] = [
    [1, family],
    [2, 'Regular'],
    [3, `${family} Regular`],
    [4, family],
    [6, family.replace(/[^A-Za-z0-9]/g, '')],
  ];
  const table = new Writer().u16(0).u16(names.length).u16(6 + names.length * 12);
  const strings = new Writer();
  for (const [id, text] of names) {
    table.u16(3).u16(1).u16(0x409).u16(id).u16(text.length * 2).u16(strings.length);
    for (const ch of text) strings.u16(ch.charCodeAt(0));
  }
  return table.append(strings);
}

function checksum(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sum = 0;
  for (let i = 0; i + 4 <= bytes.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  return sum;
}

/** Big-endian bytes, growing as written. */
class Writer {
  private buffer = new Uint8Array(256);
  private view = new DataView(this.buffer.buffer);
  length = 0;

  private room(n: number) {
    if (this.length + n <= this.buffer.length) return;
    const bigger = new Uint8Array(Math.max(this.buffer.length * 2, this.length + n));
    bigger.set(this.buffer);
    this.buffer = bigger;
    this.view = new DataView(bigger.buffer);
  }
  u8(v: number) {
    this.room(1);
    this.view.setUint8(this.length, v);
    this.length += 1;
    return this;
  }
  u16(v: number) {
    this.room(2);
    this.view.setUint16(this.length, v);
    this.length += 2;
    return this;
  }
  i16(v: number) {
    this.room(2);
    this.view.setInt16(this.length, v);
    this.length += 2;
    return this;
  }
  u32(v: number) {
    this.room(4);
    this.view.setUint32(this.length, v >>> 0);
    this.length += 4;
    return this;
  }
  tag(tag: string) {
    for (const ch of tag) this.u8(ch.charCodeAt(0));
    return this;
  }
  align(n: number) {
    while (this.length % n) this.u8(0);
    return this;
  }
  append(other: Writer) {
    const bytes = other.bytes();
    this.room(bytes.length);
    this.buffer.set(bytes, this.length);
    this.length += bytes.length;
    return this;
  }
  bytes() {
    return this.buffer.slice(0, this.length);
  }
}
