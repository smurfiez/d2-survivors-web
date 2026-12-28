// The run's damage by source (HOR-2583) on the death and victory screens, in D2's font as the screens'
// own lines: each source's damage over the run, its share of it and its damage a second over the run's time, the most
// first. damageMeter.ts counts it, damageLines.ts names it; the HUD's panel (dpsPanel.ts) shows the last few seconds'.
import type { NamedLine } from '../damageLines.ts';
import { shortNumber } from '../numberText.ts';
import type { FontName, TextColor } from '../ui.ts';
import type { Surface } from './surface.ts';

/** One source's row: its name and colour, its damage over the run, its share of the run's, its damage a second. */
export type TableLine = Pick<NamedLine, 'name' | 'color' | 'damage' | 'share' | 'dps'>;

/** The header's words, in the screens' gold. */
const HEADER = ['This run', 'Damage', 'Share', 'Per second'];
/** The run's peak DPS row's name (HOR-9422), under the sources: its number in the Per second column. */
export const PEAK_ROW = 'Peak DPS';

/** Between columns, in D2's pixels. */
const GAP = 14;

/**
 * `lines` cut to their `rows` biggest, each by name; the rest unsaid, their shares left out of the sum. Folded into one
 * Other line they read as one source: with room for two rows, "Other 66%" under the top skill hid the next two
 * (HOR-3126).
 */
export function tableRows(lines: TableLine[], rows: number): TableLine[] {
  return rows <= 0 ? [] : lines.slice(0, rows);
}

/** A row's cells as printed: the numbers short (12.7k, 1.5M, 4.2T), the share in whole percent (under 1% as "<1%"). */
export function cells(line: TableLine): string[] {
  const share = line.share * 100;
  return [line.name, shortNumber(line.damage), share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`, shortNumber(line.dps)];
}

/** The peak's row's cells (HOR-9422): its name, and its number under the sources' damage a second. */
export const peakCells = (peak: number) => [PEAK_ROW, '', '', shortNumber(peak)];

/** How tall the table stands with `rows` rows under its header, in `font`. */
export function tableHeight(surface: Surface, rows: number, font: FontName = 'font16') {
  const line = surface.text('0', { font }).height + 2;
  return rows > 0 ? (rows + 1) * line : 0;
}

/**
 * The table centred on `x` from `y` down, `width` wide at most: the header in gold, then a row each, the names at the
 * left in their colour (gear's procs blue) and the numbers at the right, and the run's `peak` DPS last in gold when
 * given (HOR-9422). font16 where it fits, else font8. Returns where it ends.
 */
export function drawTable(surface: Surface, g: CanvasRenderingContext2D, lines: TableLine[], x: number, y: number, width: number, peak?: number) {
  if (!lines.length) return y;
  const shown = peak !== undefined && peak > 0;
  const rows = [HEADER, ...lines.map(cells), ...(shown ? [peakCells(peak)] : [])];
  const colors: TextColor[] = ['gold', ...lines.map((line) => line.color), ...(shown ? ['gold' as const] : [])];
  const widthsIn = (font: FontName) => HEADER.map((_, col) => Math.max(...rows.map((row) => surface.text(row[col], { font }).width)));
  const total = (widths: number[]) => widths.reduce((sum, w) => sum + w, 0) + GAP * (widths.length - 1);
  let font: FontName = 'font16';
  let widths = widthsIn(font);
  if (total(widths) > width) {
    font = 'font8';
    widths = widthsIn(font);
  }
  // Names too long for what's left are squeezed (printFit), the numbers never.
  widths[0] = Math.max(40, Math.min(widths[0], width - (total(widths) - widths[0])));
  const left = Math.round(x - total(widths) / 2);
  const step = surface.text('0', { font }).height + 2;
  rows.forEach((row, i) => {
    const color = surface.color(colors[i]);
    let at = left;
    row.forEach((cell, col) => {
      const style = { font, color, shadow: true, align: col === 0 ? ('left' as const) : ('right' as const) };
      if (col === 0) surface.printFit(g, cell, at, y, style, widths[0]);
      else surface.print(g, cell, at + widths[col], y, style);
      at += widths[col] + GAP;
    });
    y += step;
  });
  return y;
}
