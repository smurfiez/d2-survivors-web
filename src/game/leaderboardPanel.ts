// The leaderboard's window in the camp (HOR-2716): D2's own ladder screen, Battle.net's, widened into a landscape window
// in the middle of the screen (leaderboardArt.ts). Its tabs along the table's top are Normal, Nightmare, Hell, Terror,
// Find (a player by name, HOR-4132) and You, on D2's ladder tab; its head names the board and, on Terror, holds the
// strip of tiers (ten at a time on buysellbtn's blank stone, its arrows paging further), and under it the row of classes, All and each class, as D2's
// ladder has a tab for each (HOR-3520); its heading bar heads the columns; its rows are runs across the
// width: rank, name, class, level, the build at a glance (her skills' D2 icons, each named on hover), time, date and
// D2's red mark on a flagged run. A phone held upright gets a narrower window with fewer columns, the icons kept. The
// foot pages the board with buysellbtn's arrows in the ladder's socket. Data from leaderboardView.ts; every click
// redraws through the screen (leaderboardScreen.ts). In Hardcore's camp (HOR-3541) "Hardcore" stands in D2's red by the
// board's name, a sixth tab holds the Hardcore ladder, whose rows put her experience and deepest tier in the build's
// and time's places and the day she fell in the date's, the dead in red; its head holds the filter for the living.
import { findKey, NAME_MAX } from '../leaderboard/name.ts';
import type { LbClass } from '../leaderboard/rules.ts';
import type { ClassName } from './classes/kit.ts';
import type { D2Hud, HoverLine } from './d2hud.ts';
import type { FontName } from './ui.ts';
import { drawStretched, NARROW, tabPieces, tabWidth, WIDE, type LadderLayout } from './leaderboardArt.ts';
import { boardRows, boardTitle, buildHover, classPicks, HEADINGS, LADDER_HEADINGS, LB_TABS, livingFilter, pageLine, TAB_NAMES, tabsOf, tierHover, tierStrip, youRows, type LbColor, type LbData, type LbRow, type LbSettings, type LbState, type LbTab } from './leaderboardView.ts';
import { asset } from './ui.ts';

type Rect = [x: number, y: number, width: number, height: number];

/** town.json's ladder (tools/extract-town.ts extractLadder). */
export interface LadderArt {
  background: string;
  tab: [open: string, shut: string];
}

export interface LeaderboardActions {
  tab(tab: LbTab): void;
  page(by: number): void;
  row(row: LbRow): void;
  /** Terror's tier picked in the strip. */
  tier(tier: number): void;
  /** The strip paged: lower tiers (-1) or higher (+1). */
  strip(by: number): void;
  /** A class picked in the row of classes, or null for every class. */
  cls(cls: LbClass | null): void;
  /** The name typed, or null to leave it as it was. */
  named(name: string | null): void;
  /** The Find tab's name typed (HOR-4132), or null to leave the search as it was. */
  searched(text: string | null): void;
  /** The Hardcore ladder's filter flipped: the living alone, or the living and the dead (HOR-3541). */
  living(): void;
}

/** A column: its left and width in the window, and how its text sits. */
interface Column {
  x: number;
  width: number;
  align: 'left' | 'center' | 'right';
}

/** What a layout shows across its table. */
interface Columns {
  rank: Column;
  name: Column;
  /** The class and level have columns of their own on a wide screen; upright, they're the name's second line. */
  class: Column | null;
  level: Column | null;
  build: Column & { icons: number };
  time: Column;
  /** Upright, the date is the time's second line. */
  date: Column | null;
  mark: Column;
}

const ICON = 24;
const ICON_STEP = 26;

const WIDE_COLUMNS: Columns = {
  rank: { x: 16, width: 32, align: 'right' },
  name: { x: 56, width: 140, align: 'left' },
  class: { x: 200, width: 96, align: 'left' },
  level: { x: 298, width: 38, align: 'center' },
  build: { x: 342, width: 6 * ICON_STEP, align: 'left', icons: 6 },
  time: { x: 500, width: 62, align: 'right' },
  date: { x: 572, width: 56, align: 'left' },
  mark: { x: 630, width: 12, align: 'center' },
};

const NARROW_COLUMNS: Columns = {
  rank: { x: 16, width: 24, align: 'right' },
  name: { x: 46, width: 112, align: 'left' },
  class: null,
  level: null,
  build: { x: 160, width: 4 * ICON_STEP, align: 'left', icons: 4 },
  time: { x: 264, width: 48, align: 'right' },
  date: null,
  mark: { x: 313, width: 10, align: 'center' },
};

/**
 * The row of classes under the head: its top, its rows (upright, two: of four, or five and four with the Warlock,
 * HOR-9511) and their height. Each row's cells are the picks over its rows, so his ninth narrows the cells, never adds a row.
 */
const WIDE_CLASSES = { y: 66, rows: 1, height: 24 };
const NARROW_CLASSES = { y: 70, rows: 2, height: 20 };

/** The layout for the screen: upright on a phone, the narrow one. */
export const layoutFor = (narrow: boolean): { layout: LadderLayout; columns: Columns } => (narrow ? { layout: NARROW, columns: NARROW_COLUMNS } : { layout: WIDE, columns: WIDE_COLUMNS });

/** Draws the window on `panel` (the overlay's #leaderboard-panel). */
export function drawLeaderboard(hud: D2Hud, panel: HTMLElement, art: LadderArt, narrow: boolean, state: LbState, data: LbData, settings: LbSettings, actions: LeaderboardActions, nameProblem: (name: string) => string | null) {
  const { layout, columns } = layoutFor(narrow);
  panel.classList.toggle('narrow', narrow);
  panel.style.width = `${layout.width}px`;
  panel.style.height = `${layout.height}px`;
  if (narrow) fitUpright(panel, layout);
  const nodes: HTMLElement[] = [background(art, layout)];
  nodes.push(...tabs(hud, art, layout, state, actions));
  nodes.push(...head(hud, layout, narrow, state, data, actions));
  const rowAt = (i: number): Rect => [layout.table.left + 1, layout.rows.top + i * layout.rows.height, layout.table.trough - layout.table.left - 1, layout.rows.height];
  if (state.tab === 'you') {
    youRows(settings, layout.rows.count).forEach((row, i) => {
      if (row.act.kind === 'name' && state.naming) nodes.push(nameInput(hud, rowAt(i), narrow, settings.name, actions, nameProblem));
      else nodes.push(lineRow(hud, row, rowAt(i), narrow, actions));
    });
    nodes.push(hud.closeButton(closeSocket(layout)));
    panel.replaceChildren(...nodes);
    return;
  }
  // The Find tab (HOR-4132) heads its columns only once a player's runs are shown.
  if (state.tab !== 'find' || state.found) nodes.push(headings(hud, layout, columns, state.tab === 'ladder' ? 'ladder' : 'runs'));
  const per = layout.rows.count;
  const { rows, pages, total, per: counted = per } = boardRows(state, data, per);
  rows.forEach((row, i) =>
    nodes.push(
      row.act.kind === 'find' && state.finding
        ? findInput(hud, rowAt(i), narrow, state.search ?? null, actions)
        : row.run
          ? runRow(hud, row, rowAt(i), narrow, columns, actions)
          : lineRow(hud, row, rowAt(i), narrow, actions),
    ),
  );
  const page = Math.min(state.page, pages - 1);
  const { socket } = layout;
  if (pages > 1) {
    const left: Rect = [socket.x + 8, socket.y, 32, 32];
    const right: Rect = [socket.x + socket.width - 40, socket.y, 32, 32];
    nodes.push(...[hud.pageButton(left, 'left', 'Higher ranks', page === 0, () => actions.page(-1)), hud.pageButton(right, 'right', 'Lower ranks', page >= pages - 1, () => actions.page(1))].filter((b): b is HTMLButtonElement => !!b));
  }
  const line = pageLine(page, counted, total);
  if (line) nodes.push(text(hud, line, 'font16', 'grey', [socket.x + socket.width + 10, socket.y + 8, 160, 16], 'left'));
  nodes.push(hud.closeButton(closeSocket(layout)));
  panel.replaceChildren(...nodes);
}

/**
 * Upright, the window as large as the phone lets it between its top and the control panel (style.css --lb-fit), at most
 * the side panels' scale.
 */
function fitUpright(panel: HTMLElement, layout: LadderLayout) {
  const root = getComputedStyle(document.documentElement);
  const control = parseFloat(root.getPropertyValue('--pt-ctrl-h')) || 0;
  const most = parseFloat(root.getPropertyValue('--pt-panel')) || 1;
  const fit = Math.min((innerWidth - 8) / layout.width, (innerHeight - control - 16) / layout.height);
  panel.parentElement?.style.setProperty('--lb-fit', String(Math.max(0.5, Math.min(fit, Math.max(most, 1.25)))));
}

/** Its close: on the stone at the foot's right, level with the socket. */
const closeSocket = (layout: LadderLayout): Rect => [layout.table.right - 36, layout.socket.y, 32, 32];

/** The ladder's art at the layout's size, drawn once a layout and kept. */
const backgrounds = new Map<string, HTMLCanvasElement>();
function background(art: LadderArt, layout: LadderLayout) {
  const key = `${art.background}@${layout.width}×${layout.height}`;
  let canvas = backgrounds.get(key);
  if (!canvas) {
    const made = document.createElement('canvas');
    made.className = 'lb-back';
    const draw = () => void loadImage(art.background).then((image) => drawStretched(made, image, layout.across, layout.down));
    draw();
    // Drawn again should the GPU's loss take its pixels (HOR-4230).
    made.addEventListener('contextrestored', draw);
    backgrounds.set(key, made);
    canvas = made;
  }
  return canvas;
}

/** The tab's art `width` wide: D2's own at its size, else shortened (leaderboardArt.ts tabPieces). */
const tabArt = new Map<string, Promise<string>>();
function tabUrl(file: string, width: number): Promise<string> {
  const full = new URL(asset(file), location.href).href;
  if (width >= 85) return Promise.resolve(full);
  const key = `${file}@${width}`;
  let made = tabArt.get(key);
  if (!made) {
    made = loadImage(file).then((image) => {
      const canvas = document.createElement('canvas');
      const { across, down } = tabPieces(width);
      drawStretched(canvas, image, across, down);
      return canvas.toDataURL();
    });
    tabArt.set(key, made);
  }
  return made;
}

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(file: string) {
  let image = images.get(file);
  if (!image) {
    image = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = new URL(asset(file), location.href).href;
    });
    images.set(file, image);
  }
  return image;
}

/**
 * The tabs along the table's top, five, or six in Hardcore's camp (its ladder, HOR-3541): the open one D2's open tab,
 * its name in white; the others shut, in grey.
 */
function tabs(hud: D2Hud, art: LadderArt, layout: LadderLayout, state: LbState, actions: LeaderboardActions) {
  const all = tabsOf(state.hc);
  const width = tabWidth(layout, all.length);
  return all.map((tab, i) => {
    const shown = tab === state.tab;
    const button = document.createElement('button');
    button.className = `lb-tab${shown ? ' open' : ''}`;
    place(button, [layout.table.left + 1 + i * width, layout.tabs.y, width, 29]);
    void tabUrl(art.tab[shown ? 0 : 1], width).then((src) => (button.style.backgroundImage = `url("${src}")`));
    const name = TAB_NAMES[tab];
    // Six tabs (Hardcore's) are narrower upright: their names get the tab's whole stone but its ends.
    const label = fitted(hud, name, width - (all.length > LB_TABS.length ? 4 : 8), ['font16', 'font8', 'font6'], shown ? 'white' : 'grey');
    label.classList.add('lb-tab-name');
    button.append(label);
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', String(shown));
    button.onclick = () => {
      hud.hideHover();
      if (!shown) actions.tab(tab);
    };
    return button;
  });
}

/** The window's head: the board's name and its line, and on Terror the strip of tiers. */
function head(hud: D2Hud, layout: LadderLayout, narrow: boolean, state: LbState, data: LbData, actions: LeaderboardActions) {
  const { title, line, mode } = boardTitle(state, data);
  const nodes: HTMLElement[] = [];
  const strip = state.tab === 'terror' && data.tiers && data.tiers.highest > 0 ? tierStrip(state, data.tiers) : null;
  // "Hardcore" in D2's red after the board's name (HOR-3541), as D2 writes it under a Hardcore character's.
  const titleWidth = hud.textWidth(title, narrow ? 'font16' : 'font30') ?? 0;
  if (narrow) {
    nodes.push(text(hud, title, 'font16', 'gold', [20, 12, 200, 18], 'left'));
    if (mode) nodes.push(text(hud, mode, 'font8', 'red', [20 + titleWidth + 8, 15, 100, 14], 'left'));
    if (line) nodes.push(text(hud, line, 'font8', 'grey', [130, 15, layout.width - 150, 14], 'right'));
  } else {
    nodes.push(text(hud, title, 'font30', 'gold', [24, 16, 220, 30], 'left'));
    if (mode) nodes.push(text(hud, mode, 'font16', 'red', [24 + titleWidth + 12, 24, 120, 16], 'left'));
    if (line) nodes.push(text(hud, line, 'font8', 'grey', [26, 48, 220, 14], 'left'));
  }
  if (state.tab !== 'you' && state.tab !== 'find') nodes.push(...classRow(hud, layout, narrow, state, actions));
  // The ladder's filter (HOR-3541): D2's stone button saying what it shows, its hover what a click shows instead.
  if (state.tab === 'ladder') {
    const filter = livingFilter(state);
    const socket: Rect = narrow ? [Math.round((layout.width - 128) / 2), 36, 128, 28] : [layout.table.right - 150, 24, 140, 32];
    nodes.push(hud.textButton(socket, filter.label, () => [{ text: filter.other, color: 'white' }], () => actions.living()));
  }
  if (!strip) return nodes;
  // The strip: the arrows either side, the tiers between on D2's blank stone.
  const cell = narrow ? 24 : 32;
  const gap = 2;
  const arrows = 32;
  const width = arrows * 2 + strip.cells.length * (cell + gap) + gap;
  const x0 = narrow ? Math.round((layout.width - width) / 2) : layout.table.right - width - 6;
  const y = narrow ? 34 : 22;
  const lower = hud.pageButton([x0, y, 32, 32], 'left', 'Lower tiers', !strip.lower, () => actions.strip(-1));
  if (lower) nodes.push(lower);
  strip.cells.forEach((c, i) => {
    const button = document.createElement('button');
    button.className = `lb-tier${c.shown ? ' open' : ''}${c.usable ? '' : ' greyed'}`;
    place(button, [x0 + arrows + gap + i * (cell + gap), y + (c.shown ? 1 : 3), cell, c.shown ? 30 : 26]);
    button.append(fitted(hud, String(c.tier), cell - 4, ['font16', 'font8'], c.shown ? 'gold' : c.usable ? 'white' : 'grey'));
    button.setAttribute('aria-label', `Terror ${c.tier}`);
    button.setAttribute('aria-pressed', String(c.shown));
    button.disabled = !c.usable;
    // First tap picks the tier; the box is the mouse's hover alone.
    hud.hover(button, () => tierHover(c.tier, data.tiers), 'Tap again', undefined, true);
    button.onclick = () => {
      hud.hideHover();
      if (c.usable && !c.shown) actions.tier(c.tier);
    };
    nodes.push(button);
  });
  const higher = hud.pageButton([x0 + width - arrows, y, 32, 32], 'right', 'Higher tiers', !strip.higher, () => actions.strip(1));
  if (higher) nodes.push(higher);
  return nodes;
}

/** The row of classes (HOR-3520) across the table's width, on the tiers' blank stone: the class shown raised and lit. */
function classRow(hud: D2Hud, layout: LadderLayout, narrow: boolean, state: LbState, actions: LeaderboardActions) {
  const { y, rows, height } = narrow ? NARROW_CLASSES : WIDE_CLASSES;
  const picks = classPicks(state.cls);
  const perRow = Math.ceil(picks.length / rows);
  const gap = 2;
  const left = layout.table.left + 1;
  const width = Math.floor((layout.table.trough - left - (perRow - 1) * gap) / perRow);
  // Each name in font8, or font6 where it's too long, as drawn (the font's measure runs short of a word's shadow).
  const drawn = (name: string, color: LbColor) => {
    const word = hud.canvas(name, 'font8', color);
    return word instanceof HTMLCanvasElement && word.width > width - 8 ? hud.canvas(name, 'font6', color) : word;
  };
  const words = picks.map((p) => drawn(p.name, p.shown ? 'gold' : 'white'));
  return picks.map((p, i) => {
    const button = document.createElement('button');
    button.className = `lb-tier${p.shown ? ' open' : ''}`;
    place(button, [left + (i % perRow) * (width + gap), y + Math.floor(i / perRow) * (height + gap), width, height]);
    button.append(words[i]);
    button.setAttribute('aria-label', p.name);
    button.setAttribute('aria-pressed', String(p.shown));
    button.onclick = () => {
      hud.hideHover();
      if (!p.shown) actions.cls(p.cls);
    };
    return button;
  });
}

/**
 * The heading bar's words over their columns; the ladder's (HOR-3541) its experience, deepest tier and the day she fell.
 */
function headings(hud: D2Hud, layout: LadderLayout, columns: Columns, kind: 'runs' | 'ladder') {
  const ladder = kind === 'ladder';
  const bar = document.createElement('div');
  bar.className = 'lb-headings';
  const y = layout.table.top + 3;
  const words: [Column | null, string][] = [
    [columns.rank, '#'],
    [columns.name, HEADINGS.name],
    [columns.class, HEADINGS.class],
    [columns.level, HEADINGS.level],
    [columns.build, ladder ? LADDER_HEADINGS.xp : HEADINGS.build],
    [columns.time, ladder ? LADDER_HEADINGS.deep : HEADINGS.time],
    [columns.date, ladder ? LADDER_HEADINGS.date : HEADINGS.date],
  ];
  for (const [column, word] of words) if (column) bar.append(fitted(hud, word, column.width, ['font16', 'font8'], 'gold', [column.x, y, column.width, 18], column.align));
  return bar;
}

/** A run's row: its cells across the table, her build's icons, the red mark. A click opens her hero. */
function runRow(hud: D2Hud, row: LbRow, rect: Rect, narrow: boolean, columns: Columns, actions: LeaderboardActions) {
  const run = row.run!;
  const button = document.createElement('button');
  button.className = 'lb-row run';
  place(button, rect);
  const [left, , , height] = rect;
  // Cells are placed in the window's coordinates, less the row's corner.
  const cell = (column: Column, y: number, h: number): Rect => [column.x - left, y, column.width, h];
  const one = Math.round((height - 16) / 2);
  const upper = narrow ? 2 : one;
  button.append(text(hud, run.rank, run.rank.length > 2 ? 'font8' : 'font16', 'gold', cell(columns.rank, narrow ? one : upper, 16), 'right'));
  button.append(fitted(hud, run.name, columns.name.width, ['font16', 'font8'], run.nameColor, cell(columns.name, upper, 16), 'left'));
  if (columns.class) button.append(fitted(hud, run.cls, columns.class.width, ['font16', 'font8'], 'white', cell(columns.class, upper, 16), 'left'));
  if (columns.level) button.append(text(hud, run.level, 'font16', 'white', cell(columns.level, upper, 16), 'center'));
  if (narrow) button.append(fitted(hud, `${run.cls} · ${run.level}`, columns.name.width, ['font8', 'font6'], 'grey', cell(columns.name, 19, 11), 'left'));
  // A ladder's hero (HOR-3541): her experience in the build's place, her deepest tier in the time's, the day she fell
  // in the date's, in red.
  const { ladder } = run;
  if (ladder) {
    button.append(fitted(hud, ladder.xp, columns.build.width, ['font16', 'font8'], 'white', cell(columns.build, upper, 16), 'right'));
    button.append(text(hud, ladder.deep, 'font16', 'white', cell(columns.time, upper, 16), 'right'));
  } else button.append(text(hud, run.time, 'font16', 'white', cell(columns.time, upper, 16), 'right'));
  if (columns.date) button.append(fitted(hud, run.date, columns.date.width, ['font16', 'font8'], ladder ? 'red' : 'white', cell(columns.date, upper, 16), 'left'));
  else button.append(fitted(hud, run.date, columns.time.width, ['font8', 'font6'], ladder ? 'red' : 'grey', cell(columns.time, 19, 11), 'right'));
  // Her build: her skills' icons at half D2's size, each its own hover.
  const iconTop = Math.round((height - ICON) / 2);
  run.build.slice(0, columns.build.icons).forEach((skill, i) => {
    const slot = document.createElement('div');
    slot.className = 'lb-skill';
    place(slot, [columns.build.x - left + i * ICON_STEP, iconTop, ICON, ICON]);
    slot.append(hud.buildIcon(skill.id, run.classId as ClassName));
    hud.hover(slot, (): HoverLine[] => buildHover(skill), 'Tap again', undefined, true);
    slot.setAttribute('aria-label', `${skill.name} ${skill.level}`);
    button.append(slot);
  });
  // The ladder's dead and unranked (HOR-3541): the row's hover says where she fell and to what, or why she isn't ranked.
  if (ladder && row.hover.length) hud.hover(button, (): HoverLine[] => row.hover, 'Tap again', undefined, true);
  if (row.marked) {
    // D2's red for what's wrong: a mark at the row's end, its hover the reasons.
    const mark = text(hud, '!', 'font16', 'red', cell(columns.mark, one, 16), 'center');
    mark.classList.add('lb-mark');
    hud.hover(mark, (): HoverLine[] => row.hover, 'Tap again', undefined, true);
    button.append(mark);
  }
  button.setAttribute('aria-label', [run.rank, run.name, run.cls, `Level ${run.level}`, ...(ladder ? [ladder.xp, ladder.deep] : [run.time]), run.date].filter(Boolean).join(', '));
  button.onclick = () => {
    hud.hideHover();
    if (row.act.kind !== 'none') actions.row(row);
  };
  return button;
}

/** A line across the table: a setting and what it's set to, or a note (Loading…, No runs yet). */
function lineRow(hud: D2Hud, row: LbRow, rect: Rect, narrow: boolean, actions: LeaderboardActions) {
  const acts = row.act.kind !== 'none';
  const button = document.createElement('button');
  button.className = `lb-row line${acts ? '' : ' shut'}`;
  place(button, rect);
  const height = rect[3];
  const width = rect[2];
  const labelX = 40;
  if (narrow || !row.line) {
    const twoLines = !!row.line && narrow;
    button.append(fitted(hud, row.label, width - labelX - 8, ['font16', 'font8'], row.labelColor, [labelX, twoLines ? 2 : Math.round((height - 16) / 2), width - labelX - 8, 16], 'left'));
    if (row.line) button.append(fitted(hud, row.line.text, width - labelX - 8, ['font8', 'font6'], row.line.color, [labelX, 19, width - labelX - 8, 11], 'left'));
  } else {
    const split = 250;
    button.append(fitted(hud, row.label, split - labelX - 8, ['font16', 'font8'], row.labelColor, [labelX, Math.round((height - 16) / 2), split - labelX - 8, 16], 'left'));
    button.append(fitted(hud, row.line.text, width - split - 8, ['font16', 'font8', 'font6'], row.line.color, [split, Math.round((height - 16) / 2), width - split - 8, 16], 'left'));
  }
  button.setAttribute('aria-label', [row.label, row.line?.text].filter(Boolean).join(': '));
  if (row.hover.length) hud.hover(button, (): HoverLine[] => row.hover, 'Tap again', undefined, true);
  button.onclick = () => {
    hud.hideHover();
    if (acts) actions.row(row);
  };
  return button;
}

/** The You tab's name row while it's typed into: a field where the name goes, Enter to keep, Esc to leave. */
function nameInput(hud: D2Hud, rect: Rect, narrow: boolean, name: string | null, actions: LeaderboardActions, problem: (name: string) => string | null) {
  const row = document.createElement('div');
  row.className = `lb-row lb-naming${narrow ? '' : ' inline'}`;
  place(row, [rect[0], rect[1], rect[2], rect[3] * (narrow ? 1.5 : 2)]);
  row.append(text(hud, 'Your name', 'font16', 'white', [40, 4, 200, 16], 'left'));
  const input = document.createElement('input');
  input.className = 'lb-name';
  input.type = 'text';
  input.maxLength = 15;
  input.value = name ?? '';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Your name');
  const why = document.createElement('div');
  why.className = 'lb-why';
  const say = (words: string | null) => why.replaceChildren(...(words ? [hud.canvas(words, 'font8', 'red', { maxWidth: 260 })] : []));
  const keep = () => {
    const typed = input.value.trim();
    if (!typed) return actions.named('');
    const wrong = problem(typed);
    if (wrong) return say(wrong);
    actions.named(typed);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') keep();
    if (e.key === 'Escape') actions.named(null);
  });
  input.enterKeyHint = 'done';
  // A tap elsewhere keeps it too, as a phone's keyboard closes with no Enter.
  input.addEventListener('blur', () => {
    if (input.isConnected) keep();
  });
  row.append(input, why);
  queueMicrotask(() => input.focus());
  return row;
}

/**
 * The Find tab's field while it's typed into (HOR-4132), as the name's is: Enter searches, Esc leaves the search as it
 * was, a tap elsewhere searches too.
 */
function findInput(hud: D2Hud, rect: Rect, narrow: boolean, search: string | null, actions: LeaderboardActions) {
  const row = document.createElement('div');
  row.className = `lb-row lb-naming${narrow ? '' : ' inline'}`;
  place(row, [rect[0], rect[1], rect[2], rect[3] * (narrow ? 1.5 : 2)]);
  row.append(text(hud, 'Find a player', 'font16', 'white', [40, 4, 200, 16], 'left'));
  const input = document.createElement('input');
  input.className = 'lb-name';
  input.type = 'search';
  input.maxLength = NAME_MAX;
  input.value = search ?? '';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Find a player');
  const why = document.createElement('div');
  why.className = 'lb-why';
  const go = () => {
    const typed = input.value.trim();
    if (!typed) return actions.searched(null);
    if (!findKey(typed)) return why.replaceChildren(hud.canvas('2 letters or more', 'font8', 'red', { maxWidth: 260 }));
    actions.searched(typed);
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
    if (e.key === 'Escape') actions.searched(null);
  });
  input.enterKeyHint = 'search';
  input.addEventListener('blur', () => {
    if (input.isConnected) go();
  });
  row.append(input, why);
  queueMicrotask(() => input.focus());
  return row;
}

/** `words` in `font`, placed in `rect` and set to its side. */
function text(hud: D2Hud, words: string, font: FontName, color: LbColor, rect: Rect, align: Column['align']) {
  const box = document.createElement('div');
  box.className = `lb-cell ${align}`;
  place(box, rect);
  box.append(hud.canvas(words, font, color));
  return box;
}

/** `words` in the largest of `fonts` that fits `room`, in `rect` if given (else bare, for a tab's middle). */
function fitted(hud: D2Hud, words: string, room: number, fonts: FontName[], color: LbColor, rect?: Rect, align: Column['align'] = 'left') {
  const font = fonts.find((f) => (hud.textWidth(words, f) ?? 0) <= room) ?? fonts.at(-1)!;
  if (rect) return text(hud, words, font, color, rect, align);
  return hud.canvas(words, font, color);
}

function place(node: HTMLElement, [x, y, width, height]: Rect) {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
}
