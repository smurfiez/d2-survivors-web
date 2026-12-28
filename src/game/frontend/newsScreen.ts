// The NEWS page (HOR-378), opened from the main menu's NEWS stone: on the credits' backdrop like the download page, an
// Exocet heading, then changelog.json's builds, each under a small date line, its new features in gold and its fixes
// in white, in font24. The builds since the last visit come first; the older ones, two weeks back at most, follow
// under "Earlier", faded. It scrolls (wheel, drag, arrows, Page Up/Down) and closes with D2's BACK stone or Esc.
import type { Rgb } from '../ui.ts';
import { buttonScreen, dim, fadeIn, type Context } from './screens.ts';
import { Button, WIDTH, type Screen, type View } from './surface.ts';
import { dateLine, type ChangelogEntry, type News } from './whatsNew.ts';

/** The older builds' strength: there, but behind the new ones. */
const FADED = 0.55;

/** How far a change's wrapped lines sit in from its first. */
const INDENT = 16;

/**
 * font24's carved letters are dark inside, and a plain tint keeps them so: on the dimmed backdrop D2's gold and white
 * come out beige and grey, hard to tell apart. Lifted past full (each channel clamps at 255), the mid-tones brighten
 * and the two read apart while keeping the font's edges.
 */
const lift = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k];

/** One row of the page, rendered: a canvas, its left edge, the gap above it, and how strongly it's drawn. */
interface Row {
  text: HTMLCanvasElement;
  x: number;
  gap: number;
  alpha: number;
}

export function newsScreen(c: Context, news: News): Screen {
  const { surface, manifest, nav } = c;
  const back = new Button('medium', manifest.buttons.medium, 33, 543, 'BACK', nav.menu);
  let scroll = 0;
  let room = 0;
  let length = 0;
  let drag: { y: number; scroll: number } | null = null;
  const scrollTo = (to: number) => (scroll = Math.max(0, Math.min(length - room, to)));
  const font24 = surface.ui.fonts.font24;
  const lineHeight = font24?.lineHeight ?? 32;
  const GOLD = lift(surface.color('gold'), 1.45);
  const WHITE = lift(surface.color('white'), 1.3);
  // The date lines quieter than either: a light grey.
  const DATE = lift(surface.color('grey'), 1.6);

  /** The page's rows for a column `left`..`left + width` wide (portrait's crop, or landscape's middle). */
  const rows = (left: number, width: number): Row[] => {
    const out: Row[] = [];
    const centre = (text: HTMLCanvasElement) => Math.round(left + width / 2 - text.width / 2);
    // Headings as the credits page has them: font16 in a plain D2 colour (Exocet's carved stone letters fringe when tinted).
    const heading = (label: string, color: Rgb, gap: number, alpha = 1) => {
      const text = surface.text(label, { font: 'font16', color, maxWidth: width });
      out.push({ text, x: centre(text), gap, alpha });
    };
    const builds = (entries: ChangelogEntry[], alpha: number) => {
      entries.forEach((entry, i) => {
        const date = surface.text(dateLine(entry.build), { font: 'font16', color: DATE, align: 'left', maxWidth: width });
        out.push({ text: date, x: left, gap: i ? 22 : 14, alpha });
        entry.lines.forEach((line, j) => {
          const color = line.kind === 'new' ? GOLD : WHITE;
          // Wrapped about evenly, each line its own row: a wrapped line follows close and indented, so where one
          // change ends and the next begins shows (font24's own line spacing is as wide as the gap between them).
          const parts = font24 ? font24.balance(line.text, width - INDENT) : [line.text];
          parts.forEach((part, k) => {
            const text = surface.text(part, { font: 'font24', color, align: 'left', shadow: true });
            out.push({ text, x: left + (k ? INDENT : 0), gap: k ? 1 : j ? 12 : 8, alpha });
          });
        });
      });
    };
    const gold = surface.color('gold');
    if (news.fresh.length) {
      heading(news.returning ? 'Since your last visit' : 'Latest', gold, 0);
      builds(news.fresh, 1);
      if (news.older.length) {
        heading('Earlier', surface.color('tan'), 34);
        builds(news.older, FADED);
      }
    } else {
      // Nothing new: the older builds read in full, as there's nothing to set them apart from.
      heading('Nothing new since your last visit', surface.color('grey'), 0);
      builds(news.older, 1);
    }
    return out;
  };

  /**
   * The rows for a column, built once and kept while the column stays the same (HOR-5036): two weeks of builds are
   * about 1,200 changes, and rebuilding them every frame, each change wrapped again, lagged the page as it scrolled.
   */
  let built: { key: string; list: Row[]; length: number } | null = null;
  const column = (left: number, width: number) => {
    const key = `${left}|${width}`;
    if (built?.key !== key) {
      const list = rows(left, width);
      built = { key, list, length: list.reduce((sum, row) => sum + row.gap + row.text.height, 0) + lineHeight / 2 };
    }
    return built;
  };

  /** The rows between `top` and `bottom`, scrolled, with dark edges where there's more and a thin bar for where. */
  const drawRows = (g: CanvasRenderingContext2D, v: View, { list, length: height }: { list: Row[]; length: number }, top: number, bottom: number, barX: number) => {
    room = bottom - top;
    length = height;
    scrollTo(scroll);
    g.save();
    g.beginPath();
    g.rect(v.x, top, v.width, room);
    g.clip();
    let y = top - scroll;
    for (const row of list) {
      y += row.gap;
      if (y + row.text.height > top && y < bottom) {
        g.globalAlpha = row.alpha;
        g.drawImage(row.text, row.x, Math.round(y));
      }
      y += row.text.height;
    }
    g.restore();
    if (length <= room) return;
    const edge = (at: number, down: boolean) => {
      const shade = g.createLinearGradient(0, at, 0, at + (down ? -24 : 24));
      shade.addColorStop(0, 'rgb(0 0 0 / 0.9)');
      shade.addColorStop(1, 'rgb(0 0 0 / 0)');
      g.fillStyle = shade;
      g.fillRect(v.x, down ? at - 24 : at, v.width, 24);
    };
    if (scroll > 0) edge(top, false);
    if (scroll < length - room) edge(bottom, true);
    const bar = Math.max(20, (room * room) / length);
    const at = top + ((room - bar) * scroll) / (length - room);
    g.fillStyle = 'rgb(120 100 62 / 0.9)';
    g.fillRect(barX, Math.round(at), 2, Math.round(bar));
  };

  const screen = buttonScreen(
    surface,
    [back],
    (g, t) => {
      const v = surface.view;
      surface.picture(g, manifest.credits);
      dim(v, g, 0.8);
      if (v.portrait) {
        back.x = WIDTH / 2 - back.width / 2;
        back.y = Math.round(v.bottom - back.height - 10);
        const titleY = v.top + 8;
        const title = surface.printFit(g, 'NEWS', WIDTH / 2, titleY, { font: 'font42' }, v.width - 16);
        const left = v.x + 14;
        drawRows(g, v, column(left, v.width - 28), Math.round(titleY + title + 10), back.y - 10, v.x + v.width - 7);
      } else {
        back.x = 33;
        back.y = 543;
        surface.print(g, 'NEWS', WIDTH / 2, 28, { font: 'font42' });
        drawRows(g, v, column(120, WIDTH - 240), 84, 528, WIDTH - 104);
      }
      fadeIn(v, g, t);
    },
    nav.menu,
  );
  const page = () => Math.max(lineHeight, room - lineHeight * 2);
  return {
    ...screen,
    pointerDown(x, y, t) {
      screen.pointerDown?.(x, y, t);
      if (!back.contains(x, y)) drag = { y, scroll };
    },
    pointerMove(x, y, t) {
      screen.pointerMove?.(x, y, t);
      // The drag in D2's pixels, so the finger (or mouse) keeps its place on the text.
      if (drag) scrollTo(drag.scroll + drag.y - y);
    },
    pointerUp(x, y, t) {
      screen.pointerUp?.(x, y, t);
      drag = null;
    },
    wheel(dy) {
      const v = surface.view;
      scrollTo(scroll + (v.portrait ? dy / v.scale : dy));
    },
    key(e, t) {
      const step = { ArrowDown: lineHeight, KeyS: lineHeight, ArrowUp: -lineHeight, KeyW: -lineHeight, PageDown: page(), Space: page(), PageUp: -page() }[e.code];
      if (step !== undefined) {
        scrollTo(scroll + step);
        return true;
      }
      if (e.code === 'Home' || e.code === 'End') {
        scrollTo(e.code === 'Home' ? 0 : length);
        return true;
      }
      return screen.key?.(e, t) ?? false;
    },
  };
}
