// A level-up card's lines and how tall they stand in D2's font16 (HOR-188): the lines D2Hud draws, and the measure it
// lays the cards out by, so three cards always fit their column, and tests/cards.test.ts holds every card to it.
import { evolutionText, shortEvolutionLine, type ChoiceView, type EvolutionLine } from './upgrades.ts';
import { tr } from './lang/index.ts';
import { RARITY_COLORS, type BitmapFont, type TextColor } from './ui.ts';

export interface HoverLine {
  text: string;
  color: TextColor;
  /** A line in several colours (an evolution's needs, HOR-167), wrapping between its parts; `text` is all of it. */
  parts?: { text: string; color: TextColor }[];
  /** A row of item pictures with their counts in `text`'s place (the keys' box's organs, HOR-6490, pandemonium.ts keyRow). */
  icons?: { code: string; count: number }[];
}

/** The gap between a card's lines (style.css's .d2-choice .lines). */
export const CARD_LINE_GAP = 2;

/** A desktop card's text column: style.css's 372px column less the card's border, padding, key, icon and gaps. */
export const CARD_TEXT_WIDTH = 278;

/** The level-up's column on desktop (style.css's .d2ui #level-up .choose), in the 800×600 frame's pixels. */
export const LEVEL_UP_COLUMN = 372;

/** The slot bar's icons at their most (style.css's .d2ui #level-up-slots .slot-row, HOR-352). */
export const SLOT_ROW_ZOOM = 0.45;

/** A slot across, before the zoom: a 48 px icon and the row's 2 px gap. */
const SLOT_STEP = 50;

/** A filled slot's 1 px border each side, which the zoom doesn't take below a pixel. */
const SLOT_BORDERS = 2;

/** The bar's gaps between a count and its row, and between the two rows (style.css: 6 px each). */
const SLOT_BAR_GAPS = 3 * 6;

/**
 * The zoom of the level-up's slot rows on desktop (HOR-1080): D2's icons at under half size while both rows and their
 * counts fit the cards' column on one line, as 6/6 do; smaller with Nightmare's 8/8 and Hell's 10/10, so the counts
 * stay in the column and out from under the skill tree. A portrait phone wraps the rows instead (style.css). `slots`
 * is the skill and passive slots together, `counts` the two counts' width in font16.
 */
export function slotBarZoom(slots: number, counts: number, column = LEVEL_UP_COLUMN) {
  // The rows' width is zoom × (SLOT_STEP × slots - 4), the last slot of each without its gap, and the borders unzoomed;
  // 2 px to spare for the zoom's rounding.
  const fit = (column - 2 - counts - SLOT_BAR_GAPS - SLOT_BORDERS * slots) / (SLOT_STEP * slots - 4);
  return Math.max(0.2, Math.min(SLOT_ROW_ZOOM, Math.floor(fit * 1000) / 1000));
}

/** The slot bar's width at `zoom` with every slot filled: what slotBarZoom fits to the column. */
export function slotBarWidth(slots: number, counts: number, zoom: number) {
  return counts + SLOT_BAR_GAPS + SLOT_BORDERS * slots + zoom * (SLOT_STEP * slots - 4);
}

/**
 * How much the level-up screen leaves out when three cards don't fit their column (HOR-188), each step on top of the
 * last: 0 everything; 1 no synergy line (the skill tree's hover keeps it); 2 the evolution line in fewer words
 * (shortEvolutionLine); 3 the name and its level on one line ("Blaze - Level 3"), where that fits; 4 the screen's
 * "Level Up" title, for the column to take its place (D2Hud.fitChoices).
 */
export type Compact = 0 | 1 | 2 | 3 | 4;
export const MOST_COMPACT: Compact = 4;

/**
 * A choice's lines on a card `width` wide, `compact` as short of room as its column is; its synergies in the one
 * wording that fits on a line. A null width is a hover box's, which has no synergy line (it lists them in full) and
 * leaves nothing out. `font` is font16, to measure by (without it, the fullest wordings).
 */
export function choiceLines(view: ChoiceView, width: number | null, font: BitmapFont | undefined, compact: Compact = 0): HoverLine[] {
  const title: HoverLine = { text: view.title, color: RARITY_COLORS[view.rarity] };
  const subtitle: HoverLine = { text: view.subtitle, color: 'white' };
  // On one line, in its subtitle's full words or its brief ones (HOR-352), whichever fits first.
  const heads = [subtitle, ...(view.brief ? [{ text: view.brief, color: 'white' as TextColor }] : [])];
  const fits = compact >= 3 && width !== null && !!font ? heads.find((sub) => font.width(`${title.text} - ${sub.text}`) <= width) : undefined;
  const lines: HoverLine[] = fits ? [{ text: `${title.text} - ${fits.text}`, color: title.color, parts: [title, { text: '-', color: 'white' }, fits] }] : [title, subtitle];
  lines.push(view.caveat ? caveatHover(view.text, view.caveat) : { text: view.text, color: 'white' });
  if (compact < 1 && width !== null && view.synergy?.length) lines.push({ text: fitting(view.synergy, width, font), color: 'green' });
  for (const line of [view.evolution, ...(view.alsoEvolves ?? [])]) if (line) lines.push(evolutionHover(compact >= 2 ? shortEvolutionLine(line) : line));
  if (view.hint) lines.push({ text: view.hint, color: 'gold' });
  return lines;
}

/**
 * A skill's description with what holding it costs after it, in red (SkillDef.caveat, HOR-498), wrapping between
 * their words as one line, so the card stands no taller for it.
 */
export function caveatHover(text: string, caveat: string): HoverLine {
  // Translated whole before they're split into words (HOR-404).
  const words = (line: string, color: TextColor) => tr(line).split(' ').map((word) => ({ text: word, color }));
  return { text: `${text} - ${caveat}`, color: 'white', parts: [...words(text, 'white'), { text: '-', color: 'white' }, ...words(caveat, 'red')] };
}

/** The first of `wordings` that fits on one line of `font` `width` wide, else the last. */
export function fitting(wordings: string[], width: number, font: BitmapFont | undefined) {
  return wordings.find((text) => !font || font.width(text) <= width) ?? wordings.at(-1) ?? '';
}

/**
 * An evolution's line in a hover box or card (HOR-167): its head in gold, then each need, white once met, red until.
 * The head wraps between its words; a need ("max 4/8", "Faster Cast Rate") stays whole.
 */
export function evolutionHover(line: EvolutionLine): HoverLine {
  // Translated whole before it's split into words (HOR-404).
  const head = tr(line.head)
    .split(' ')
    .map((word) => ({ text: word, color: 'gold' as TextColor }));
  const needs = line.needs.map((need, i) => ({
    text: i < line.needs.length - 1 ? `${need.text},` : need.text,
    color: (need.met ? 'white' : 'red') as TextColor,
  }));
  return { text: evolutionText(line), color: 'gold', parts: [...head, ...needs] };
}

/** A canvas's height for `rows` lines of `font` (BitmapFont.canvas). */
function rowsHeight(font: BitmapFont, rows: number) {
  return rows * font.lineHeight - (font.lineHeight - font.info.height);
}

/** How many rows `line` takes at `maxWidth`, as D2Hud.line draws it: balanced, or its parts wrapped as flex wraps them. */
export function lineRows(line: HoverLine, maxWidth: number, font: BitmapFont): number {
  if (!line.parts) return font.balance(line.text, maxWidth).length;
  // .d2-parts: each part a canvas (wrapped itself if it's wider than the line), a space apart, wrapping onto a new row
  // at `maxWidth`. A part is one row but for one wider than the line, which wraps alone.
  const space = font.width(' ');
  let rows = 0;
  let x = 0;
  let tall = 0;
  for (const part of line.parts) {
    const wrapped = font.wrap(part.text, maxWidth);
    const width = Math.max(1, ...wrapped.map((text) => font.width(text)));
    if (x > 0 && x + space + width <= maxWidth) {
      x += space + width;
      tall = Math.max(tall, wrapped.length);
    } else {
      rows += tall;
      x = width;
      tall = wrapped.length;
    }
  }
  return rows + tall;
}

/** The height of a card's lines, `maxWidth` wide: each line's rows, CARD_LINE_GAP apart. */
export function linesHeight(lines: HoverLine[], maxWidth: number, font: BitmapFont) {
  // A line of parts spaces its rows as a canvas spaces its lines.
  const heights = lines.map((line) => rowsHeight(font, lineRows(line, maxWidth, font)));
  return heights.reduce((sum, h) => sum + h, 0) + CARD_LINE_GAP * Math.max(0, lines.length - 1);
}
