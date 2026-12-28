// The leaderboards page's charts (HOR-2716) as inline SVG, no chart library: rows of bars, each with its value written
// at its end (the statistics' medians, tiers, shares, skills and uniques), and a line (a player's climb up Terror). Each is drawn at its box's own width in pixels, so its text stays the page's size on a narrow screen, and
// redrawn when the box changes (leaderboards.ts). Grid and axes stay quiet; the data's marks carry the colour; every
// mark, and every day of a line chart, carries a tooltip (data-tip: JSON of a heading and its rows, which the page
// writes as text). Pure strings: no DOM, so tests hold them.
import { niceTicks } from './lbShape.ts';

/** Text for an SVG or an attribute: &, <, >, " and ' escaped. */
export const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** A tooltip: a heading, then rows of a value and what it is, each with its series' colour. */
export interface Tip {
  head: string;
  rows: { color?: string; label: string; value: string }[];
}

const tipAttr = (tip: Tip) => `data-tip="${esc(JSON.stringify(tip))}"`;
const r1 = (n: number) => Math.round(n * 10) / 10;

const FONT = 13;

/** `text` cut to about `px` pixels of the page's text at 14px, an ellipsis where it's cut (its tooltip has it whole). */
export function fit(text: string, px: number, charWidth = 7.4) {
  const chars = [...text];
  const room = Math.max(3, Math.floor(px / charWidth));
  return chars.length <= room ? text : `${chars.slice(0, room - 1).join('').trimEnd()}…`;
}
const AXIS = 'class="axis"';

/** The x labels that fit: the first and the last, and evenly between at about `every` pixels. */
export function xLabelIndexes(count: number, plotWidth: number, every = 96): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const fit = Math.max(2, Math.floor(plotWidth / every) + 1);
  if (count <= fit) return Array.from({ length: count }, (_, i) => i);
  const out = new Set<number>();
  for (let k = 0; k < fit; k++) out.add(Math.round((k * (count - 1)) / (fit - 1)));
  return [...out].sort((a, b) => a - b);
}

export interface LineSeries {
  /** What the legend's chip names it by, to pick it out (data-s). */
  id: string;
  name: string;
  color: string;
  values: (number | null)[];
}

export interface LineChartOptions {
  width: number;
  height?: number;
  /** One label a point, the axis's. */
  labels: string[];
  series: LineSeries[];
  format: (v: number) => string;
  /** The values are seconds: ticks on whole minutes. */
  time?: boolean;
  /** A step line (a record holds until it falls) rather than straight segments. */
  step?: boolean;
  /** The values are counts: the axis starts at 0 and ticks are whole. */
  fromZero?: boolean;
  label: string;
}

/** Lines over days: each series a line, the record or the furthest tier as it stood on each. */
export function lineChart(o: LineChartOptions): string {
  const width = Math.max(240, Math.round(o.width));
  const height = o.height ?? (width < 520 ? 220 : 280);
  const values = o.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const n = o.labels.length;
  if (!values.length || !n) return '';
  let lo = o.fromZero ? 0 : Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) {
    hi += o.time ? 60 : 1;
    if (!o.fromZero) lo = Math.max(0, lo - (o.time ? 60 : 1));
  }
  const pad = (hi - lo) * 0.08;
  if (!o.fromZero) lo = Math.max(0, lo - pad);
  hi += pad;
  const ticks = niceTicks(lo, hi, height < 240 ? 3 : 4, o.time).filter((t) => t >= lo && t <= hi);
  const left = Math.max(28, ...ticks.map((t) => o.format(t).length * 7.4 + 10));
  const right = 12;
  const top = 10;
  const bottom = 26;
  const pw = width - left - right;
  const ph = height - top - bottom;
  const x = (i: number) => left + (n === 1 ? pw / 2 : (i * pw) / (n - 1));
  const y = (v: number) => top + ph - ((v - lo) / (hi - lo)) * ph;
  const parts: string[] = [];
  for (const t of ticks) {
    parts.push(`<line class="grid" x1="${left}" x2="${width - right}" y1="${r1(y(t))}" y2="${r1(y(t))}"/>`);
    parts.push(`<text ${AXIS} x="${left - 8}" y="${r1(y(t) + 4)}" text-anchor="end">${esc(o.format(t))}</text>`);
  }
  for (const i of xLabelIndexes(n, pw)) {
    const anchor = n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle';
    parts.push(`<text ${AXIS} x="${r1(x(i))}" y="${height - 8}" text-anchor="${anchor}">${esc(o.labels[i])}</text>`);
  }
  for (const s of o.series) {
    let d = '';
    let prev: [number, number] | null = null;
    s.values.forEach((v, i) => {
      if (v === null) {
        prev = null;
        return;
      }
      const px = r1(x(i));
      const py = r1(y(v));
      if (!prev) d += `M${px} ${py}`;
      else if (o.step) d += `H${px}V${py}`;
      else d += `L${px} ${py}`;
      prev = [px, py];
    });
    parts.push(`<path class="line" data-s="${esc(s.id)}" d="${d}" stroke="${s.color}"/>`);
    const last = s.values.length - 1 - [...s.values].reverse().findIndex((v) => v !== null);
    const lv = s.values[last];
    if (lv !== null && lv !== undefined) parts.push(`<circle class="end" data-s="${esc(s.id)}" cx="${r1(x(last))}" cy="${r1(y(lv))}" r="4" fill="${s.color}"/>`);
  }
  // A column a day to point at: its hairline lights, and its tooltip lists every class that day.
  const colW = n === 1 ? pw : pw / (n - 1);
  for (let i = 0; i < n; i++) {
    const rows = o.series
      .map((s) => ({ s, v: s.values[i] }))
      .filter((r): r is { s: LineSeries; v: number } => r.v !== null)
      .sort((a, b) => (o.time ? a.v - b.v : b.v - a.v))
      .map(({ s, v }) => ({ color: s.color, label: s.name, value: o.format(v) }));
    if (!rows.length) continue;
    const cx = x(i);
    parts.push(
      `<g class="col" ${tipAttr({ head: o.labels[i], rows })}><rect class="hit" x="${r1(Math.max(left, cx - colW / 2))}" y="${top}" width="${r1(Math.min(colW, pw))}" height="${ph}"/><line class="hair" x1="${r1(cx)}" x2="${r1(cx)}" y1="${top}" y2="${top + ph}"/></g>`,
    );
  }
  return svg(width, height, o.label, parts);
}

export interface BarRow {
  label: string;
  /** A second, quieter line under the label (a unique's base, a build's tier). */
  sub?: string;
  value: number;
  /** The value as written at the bar's end. */
  text: string;
  color: string;
  tip: Tip;
}

export interface BarChartOptions {
  width: number;
  rows: BarRow[];
  /** The scale's end (the rows' highest by default), so small multiples share one. */
  max?: number;
  label: string;
}

/** Rows of bars, a label to the left (or above, on a narrow screen), the value written at the bar's end. */
export function barChart(o: BarChartOptions): string {
  const width = Math.max(240, Math.round(o.width));
  if (!o.rows.length) return '';
  const narrow = width < 460;
  const longest = Math.max(...o.rows.map((r) => [...r.label].length));
  const labelW = narrow ? 0 : Math.min(Math.round(width * 0.42), Math.max(70, longest * 7.6 + 14));
  const valueW = Math.max(...o.rows.map((r) => r.text.length)) * 7.4 + 12;
  const rowH = (narrow ? 42 : 30) + (o.rows.some((r) => r.sub) ? 14 : 0);
  const barH = 12;
  const height = o.rows.length * rowH + 4;
  const max = o.max ?? Math.max(...o.rows.map((r) => r.value));
  const pw = Math.max(20, width - labelW - valueW - 4);
  const parts: string[] = [];
  o.rows.forEach((r, i) => {
    const y0 = i * rowH;
    const barY = narrow ? y0 + rowH - barH - 8 - (r.sub ? 12 : 0) : y0 + (rowH - barH) / 2 - (r.sub ? 4 : 0);
    const w = max > 0 ? Math.max(r.value > 0 ? 3 : 0, (r.value / max) * pw) : 0;
    const x0 = labelW;
    const labelY = narrow ? y0 + 16 : barY + barH / 2 + 4.5;
    const label = `<text class="label" x="${narrow ? 0 : labelW - 10}" y="${r1(labelY)}" text-anchor="${narrow ? 'start' : 'end'}">${esc(fit(r.label, narrow ? width - 8 : labelW - 14))}</text>`;
    const sub = r.sub
      ? `<text class="sub" x="${narrow ? 0 : labelW - 10}" y="${r1(narrow ? labelY + 14 : labelY + 15)}" text-anchor="${narrow ? 'start' : 'end'}">${esc(r.sub)}</text>`
      : '';
    const subShift = narrow && r.sub ? 12 : 0;
    const by = barY + subShift;
    const bar = w > 0 ? `<rect x="${x0}" y="${r1(by)}" width="${r1(w)}" height="${barH}" rx="3" fill="${r.color}"/>` : '';
    const value = `<text class="value" x="${r1(x0 + w + 8)}" y="${r1(by + barH / 2 + 4.5)}">${esc(r.text)}</text>`;
    parts.push(`<g class="bar" ${tipAttr(r.tip)}><rect class="hit" x="0" y="${y0}" width="${width}" height="${rowH}"/>${label}${sub}${bar}${value}</g>`);
  });
  return svg(width, height, o.label, parts);
}

function svg(width: number, height: number, label: string, parts: string[]) {
  return `<svg class="chart-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}" font-size="${FONT}">${parts.join('')}</svg>`;
}
