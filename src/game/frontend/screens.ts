// The title, main menu, options, download and loading screens, drawn like D2 1.14's front end on its own art.
import { BUILD } from '../build.ts';
import { audioSettings, canMixMusic, play, setMuted, setOtherMusic, setVolumes } from '../audio.ts';
import { autoStats, setAutoStats } from '../autoStats.ts';
import { endPull, setEndPull } from '../endPull.ts';
import { openChests, setOpenChests } from '../openChests.ts';
import { autoSwap, setAutoSwap } from '../autoSwap.ts';
import { AUTO_POTION_LABELS, autoPotion, nextAutoPotion, setAutoPotion } from '../autoPotion.ts';
import { setShowItemsOption, showItemsOption } from '../showItems.ts';
import { setStatRangesOption, statRangesOption } from '../statRanges.ts';
import { setWeatherOption, weatherOption } from '../weatherOption.ts';
import { DPS_MODE_NAMES, dpsOption, nextDpsMode, setDpsOption } from '../dpsOption.ts';
import { drawTable, tableHeight, tableRows } from './damageTable.ts';
import type { LootFilter } from '../lootFilter.ts';
import { effectSlider, setEffectSlider } from '../effectOpacity.ts';
import { setUnitSlider, unitSlider } from '../unitFade.ts';
import { openDiscord, openWebsite, openWiki } from '../betaNote.ts';
import { LANGUAGE_NAMES, LANGUAGES, language, setLanguage } from '../lang/index.ts';
import { TOUCH } from '../config.ts';
import { copyDiagnostics, diagnostics } from '../diagnostics.ts';
import type { ClassName } from '../classes/kit.ts';
import { flowParts } from '../ending.ts';
import type { EndingWay, GameOverView } from '../hud.ts';
import type { FrontendAnim, FrontendManifest } from './manifest.ts';
import { drawSubtitle } from './subtitle.ts';
import { BACK_GAP, Button, buttonKeys, HEIGHT, readFont, WIDTH, type Screen, type Surface, type View } from './surface.ts';
import { updates } from './updates.ts';
import { fullScreenOption } from './fullScreenOption.ts';
import { onlineClosed } from '../online/closing.ts';
import { canImport } from '../ownFiles/importer.ts';
import { controllerScreen } from './controllerScreen.ts';
import { keyboardScreen } from './keyboardScreen.ts';
import { lootFilterScreen, overRunBottom } from './lootFilterScreen.ts';
import { inputMode } from '../padPrompts.ts';
import { optionRows, type OptionRow, type OptionsPage, type Slider } from './optionRows.ts';
import { IN_APP, IN_ELECTROBUN } from '../ownFiles/moved.ts';
import type { TextColor } from '../ui.ts';
import type { News } from './whatsNew.ts';
import { OFFICIAL_LINE, playingElsewhere } from '../official.ts';
import { leaveOnPurpose } from '../leaveGuard.ts';
import { savesLine } from '../keepSave.ts';
import { isHandheld } from '../device.ts';

/** Where the front end goes next; index.ts wires these to the screens and the game. */
export interface Nav {
  title(): void;
  menu(): void;
  heroSelect(): void;
  /** PLAY ONLINE's screens (HOR-7088, onlineScreen.ts). */
  online(): void;
  /** The main menu's PLAY ONLINE: in the desktop app, now and then the Ko-fi ask first (HOR-8775, kofiAsk.ts). */
  playOnline?(): void;
  /**
   * PLAY OFFLINE (PLAY where the build has no server): the offline screen, START, SAVES and BACK, between the main menu
   * and the camp (HOR-7547); from an online page, back to offline play.
   */
  offline(): void;
  /** The campfire's INVENTORY: `cls`'s trade window, coming back to the campfire with it lit (and `standing` out in the light). */
  gear(cls: ClassName, standing: boolean): void;
  /** OPTIONS, or straight to one of its pages. */
  options(page?: OptionsPage): void;
  /**
   * START OVER, once both its confirmations are past (HOR-1220; SAVES' since HOR-7547): the save wiped, the old one kept
   * aside (meta.ts startOver), and the page loaded again as for a first visit.
   */
  startOver(): void;
  /** The NEWS page (HOR-378), from the main menu's NEWS stone. */
  news(): void;
  /** Options' GAME FILES, and the move's notice: the website's setup screen for this browser's own files (HOR-491). */
  ownFiles(): void;
  /** PLAY ON MOBILE: the site's LAN sync page (`/shim/sync.html?mode=send&from=play`). */
  mobile(): void;
  /** SAVES (HOR-718): export and import, a DOM dialog over the screen showing; the offline screen's (HOR-7547). */
  saves(): void;
  /** REPORT (HOR-510), a DOM form over the screen showing, with what it showed captured first. */
  report(): void;
  /** The desktop app's EXIT (HOR-7714, exit.ts): asks, then the app quits. Absent on the website, which has no EXIT. */
  exit?(): void;
}

export interface Context {
  surface: Surface;
  manifest: FrontendManifest;
  nav: Nav;
  /** changelog.json's builds for the NEWS page (HOR-378), once it has come; the menu shows its stone from then. */
  news?: News;
  /**
   * Whether the player is due a reminder to export the save (keepSave.ts, HOR-1255, HOR-2929): the offline screen says
   * why over its column (HOR-7547).
   */
  exportDue?: () => boolean;
  /** The LOOT FILTER (HOR-1641, lootFilter.ts): the save's filter, and a new one kept on it. */
  lootFilter?: { get(): LootFilter; set(filter: LootFilter): void };
  /** PLAY ONLINE, where this build has a server (HOR-7088): `here`, this page plays online. */
  online?: { here: boolean };
}

/** A line under the Esc menu's rows (online's, HOR-7092), in D2's colour for what it is. */
export interface MenuLine {
  text: string;
  color?: TextColor;
}

/**
 * Whose game it isn't (HOR-496), quiet at the foot of the title, the main menu and the pause card, and on the download
 * page; the desktop app's setup screen says it too (desktop/setup). LEGAL.md's notice in a line.
 */
export const FOOTER =
  'Unofficial fan project, not affiliated with Blizzard Entertainment. Diablo II® is a trademark of Blizzard Entertainment, Inc.';

/**
 * Whose game it is (HOR-1315): Blizzard's copyright notice for Diablo II (©2000), Lord of Destruction (©2001) and
 * Diablo II: Resurrected (©2021), in the one line its wording allows. LoD's trademark screen (the title) prints it
 * under FOOTER, where D2 prints its own, and so does the desktop app's setup screen; the legal page has each game's
 * notice in full.
 */
export const COPYRIGHT = '©2000, 2001, 2021 Blizzard Entertainment, Inc. All rights reserved.';

/** The fork's author credit, shown on the title screen and linked to the project's source. */
export const AUTHOR = 'D2 Survivors by framara';
export const AUTHOR_URL = 'https://github.com/framara';
export const AUTHOR_CREDIT = `${AUTHOR} — ${AUTHOR_URL}`;

/** Landscape: the notice wraps at this width, as the old footer did (font16 needs two lines for it at any width D2 has). */
const FOOTER_WIDTH = 700;
/** The most sources the run's table lists on the end screens (HOR-2583): the top three (HOR-3126), the rest unsaid. */
const TABLE_ROWS = 3;
/** The death and victory menu's steps between lines, the first that leaves room for the run's table (HOR-7297). */
const MENU_STEPS = [52, 46, 40] as const;
/**
 * Landscape: where the notice ends, as the two-line notice always did: above the desktop app's update line in the
 * corner (y 586). The main menu's build number (y 572) sits beside FOOTER's short second line there.
 */
const NOTICE_BOTTOM = 584;
/** Between the notice's lines: a font16 line's (20 px a line, 16 px letters). */
const LINE_GAP = 4;

/** How the notice reads: D2's font16, as the footer always had it (its font8 reads D2 as "Dz"). */
export function footerStyle(surface: Surface) {
  return { font: 'font16' as const, color: surface.color('white') };
}

/**
 * Landscape: the notice where D2 prints its copyright, on the trademark screen with Blizzard's copyright line under it,
 * and on another site the official line under them. Returns the notice's top.
 */
function printFooter(surface: Surface, g: CanvasRenderingContext2D, copyright = false) {
  const style = { ...footerStyle(surface), maxWidth: FOOTER_WIDTH };
  const lines = [surface.text(FOOTER, style), ...(copyright ? [surface.text(COPYRIGHT, style)] : [])];
  const official = officialLine(surface, surface.view);
  const height = lines.reduce((sum, line) => sum + line.height, 0) + LINE_GAP * (lines.length - 1);
  // The notice moves up for the line where they wouldn't both fit under it.
  const top = (official ? Math.min(NOTICE_BOTTOM, HEIGHT - 6 - official.height - 3) : NOTICE_BOTTOM) - height;
  let y = top;
  for (const line of lines) {
    g.drawImage(line, Math.round(WIDTH / 2 - line.width / 2), y);
    y += line.height + LINE_GAP;
  }
  if (official) g.drawImage(official, Math.round(WIDTH / 2 - official.width / 2), y - LINE_GAP + 3);
  return top;
}

/**
 * On another site only (HOR-1121, ../official.ts): where the official game is, one quiet line under the notice on the
 * title and the main menu: the line rendered, or null where it isn't drawn.
 */
function officialLine(surface: Surface, v: View) {
  return playingElsewhere() ? wrapped(surface, v, OFFICIAL_LINE, { font: 'font16', color: surface.color('gold') }) : null;
}

const FADE_IN = 0.6;

/** Frame `t` seconds into a looping animation. */
export function loopFrame(anim: FrontendAnim, t: number) {
  return Math.floor(t * anim.fps) % anim.frames;
}

/** Where portrait draws the logo: its top edge in D2's y, and how much it's shrunk to fit. */
interface LogoPlace {
  top: number;
  scale: number;
}

/** The burning Diablo II logo (the dark letters, then both fire halves added over them, every layer looping) over SURVIVORS. */
export function drawLogo(c: Context, g: CanvasRenderingContext2D, t: number, place?: LogoPlace | null) {
  const { logo } = c.manifest;
  if (place) {
    g.save();
    g.translate(WIDTH / 2, place.top);
    g.scale(place.scale, place.scale);
    g.translate(-WIDTH / 2, -logoBox(c).top);
  }
  for (const layer of logo.layers) c.surface.anim(g, layer, loopFrame(layer, t), logo.x, logo.y);
  drawSubtitle(g, t, (fire, at) => {
    for (const layer of logo.layers) if (layer.blend === 'add') c.surface.anim(fire, layer, loopFrame(layer, at), logo.x, logo.y);
  }, c.surface.ui.fonts.font42);
  if (place) g.restore();
}

/** The logo with SURVIVORS under it, in D2's frame: the fire's cells, down to the subtitle's letters. */
function logoBox(c: Context) {
  const { logo } = c.manifest;
  const left = Math.min(...logo.layers.map((l) => logo.x - l.originX));
  const right = Math.max(...logo.layers.map((l) => logo.x - l.originX + l.width));
  const top = Math.min(...logo.layers.map((l) => logo.y - l.originY));
  return { top, width: right - left, height: SUBTITLE_BOTTOM - top };
}

const SUBTITLE_BOTTOM = 230;

/**
 * Portrait: the logo from `top`, as big as the crop's width and `room` (the height the screen leaves it) allow, or
 * none when that would shrink it past reading.
 */
export function portraitLogo(c: Context, v: View, top: number, room: number): LogoPlace | null {
  const box = logoBox(c);
  const scale = Math.min(1, (v.width - 12) / box.width, room / box.height);
  return scale < 0.3 ? null : { top, scale };
}

/** Draws rendered text centred on `x` at `scale`; returns its width as drawn. */
function drawScaled(g: CanvasRenderingContext2D, text: HTMLCanvasElement, x: number, y: number, scale: number) {
  const width = text.width * scale;
  g.drawImage(text, x - width / 2, y, width, text.height * scale);
  return width;
}

/** Portrait: a text block wrapped to the crop's width. */
export function wrapped(surface: Surface, v: View, text: string, style: Parameters<Surface['text']>[1], margin = 16) {
  return surface.text(text, { ...style, maxWidth: Math.floor(v.width - margin) });
}

/** D2 screens open out of black. */
export function fadeIn(v: View, g: CanvasRenderingContext2D, t: number, seconds = FADE_IN) {
  if (t >= seconds) return;
  g.fillStyle = `rgb(0 0 0 / ${1 - t / seconds})`;
  g.fillRect(v.x, v.y, v.width, v.height);
}

export function dim(v: View, g: CanvasRenderingContext2D, amount: number) {
  g.fillStyle = `rgb(0 0 0 / ${amount})`;
  g.fillRect(v.x, v.y, v.width, v.height);
}

/**
 * A column of D2 buttons with mouse and keyboard handling, for the menus; Esc runs `escape`, and Enter with no stone
 * picked by the arrows presses the first (the menus' rules, HOR-7616).
 */
export function buttonScreen(surface: Surface, buttons: Button[], draw: (g: CanvasRenderingContext2D, t: number) => void, escape?: () => void): Screen {
  return {
    draw(g, t) {
      draw(g, t);
      // On the pad (HOR-511) a button is always focused, as D2R's menus have one: the first, until a step moves it.
      if (inputMode() === 'pad' && !buttons.some((b) => b.focused)) {
        const first = buttons.find((b) => !b.disabled);
        if (first) first.focused = true;
      }
      for (const b of buttons) b.draw(g, surface);
    },
    pointerMove(x, y) {
      for (const b of buttons) b.move(x, y);
    },
    pointerDown(x, y) {
      for (const b of buttons) {
        b.focused = false;
        b.down(x, y);
      }
    },
    pointerUp(x, y) {
      for (const b of buttons) b.up(x, y);
    },
    key(e) {
      if (e.code === 'Escape' && escape) {
        play('click');
        escape();
        return true;
      }
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !buttons.some((b) => b.focused && !b.disabled)) {
        const first = buttons.find((b) => !b.disabled);
        first?.press();
        return !!first;
      }
      return buttonKeys(e, buttons);
    },
  };
}

/**
 * LoD's trademark screen: Harrogath's gate under the burning logo, the legal lines (whose game it isn't, then
 * Blizzard's copyright, HOR-1315), and any key to go on.
 */
export function titleScreen(c: Context): Screen {
  const { surface, manifest } = c;
  let left = false;
  let credit: { x: number; y: number; width: number; height: number } | null = null;
  const next = () => {
    if (left) return;
    left = true;
    c.nav.menu();
  };
  const drawCredit = (g: CanvasRenderingContext2D, v: View, y: number) => {
    const line = wrapped(surface, v, AUTHOR_CREDIT, { font: 'font16', color: surface.color('gold') });
    const x = Math.round(WIDTH / 2 - line.width / 2);
    g.drawImage(line, x, y);
    credit = { x, y, width: line.width, height: line.height };
  };
  return {
    draw(g, t) {
      const v = surface.view;
      // A slow pulse, so it's clear the screen is waiting (browsers also need this click before any sound).
      const pulse = 0.55 + 0.45 * Math.sin(t * 2.4);
      if (v.portrait) {
        // The gate cropped to its middle, the logo across the top, the author credit, the notice and the copyright wrapped
        // at the foot and the prompt over them.
        const footer = wrapped(surface, v, FOOTER, footerStyle(surface));
        const copyright = wrapped(surface, v, COPYRIGHT, footerStyle(surface));
        const official = officialLine(surface, v);
        const footerY = Math.round(v.bottom - footer.height - LINE_GAP - copyright.height - 10 - (official ? official.height + 2 : 0));
        const copyrightY = footerY + footer.height + LINE_GAP;
        const author = wrapped(surface, v, AUTHOR_CREDIT, { font: 'font16', color: surface.color('gold') });
        const creditY = footerY - 8 - author.height;
        const promptY = creditY - 34;
        surface.picture(g, manifest.title);
        drawLogo(c, g, t, portraitLogo(c, v, v.top + 8, promptY - 16 - (v.top + 8)));
        drawCredit(g, v, creditY);
        g.drawImage(footer, Math.round(WIDTH / 2 - footer.width / 2), footerY);
        g.drawImage(copyright, Math.round(WIDTH / 2 - copyright.width / 2), copyrightY);
        if (official) g.drawImage(official, Math.round(WIDTH / 2 - official.width / 2), copyrightY + copyright.height + 2);
        const prompt = TOUCH ? 'Tap to continue' : 'Click or press any key';
        if (t > 1.2) surface.printFit(g, prompt, WIDTH / 2, promptY, { font: 'font16', color: surface.color('gold') }, v.width - 16, pulse);
        fadeIn(v, g, t, 1.2);
        return;
      }
      surface.picture(g, manifest.title);
      drawLogo(c, g, t);
      // D2 prints its copyright here: this prints whose game it isn't, and Blizzard's copyright under it (HOR-1315).
      const top = printFooter(surface, g, true);
      drawCredit(g, v, top - 22);
      // The prompt where D2 has it, or higher, clear of the notice as portrait keeps it.
      if (t > 1.2) surface.print(g, TOUCH ? 'Tap to continue' : 'Click or press any key', WIDTH / 2, Math.min(488, top - 52), { font: 'font16', color: surface.color('gold') }, pulse);
      fadeIn(v, g, t, 1.2);
    },
    pointerDown(x, y) {
      const box = credit;
      if (box && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) {
        window.open(AUTHOR_URL, '_blank', 'noopener');
        return;
      }
      next();
    },
    key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      next();
      return true;
    },
  };
}

/**
 * D2's column of wide stones over the menu's town, as the main menu and the offline screen (HOR-7547) draw it: `above`,
 * a line over the column, where the eye starts; `corner`, the bottom of the small stones in a corner (none: the logo
 * from the top).
 */
function drawColumn(c: Context, g: CanvasRenderingContext2D, t: number, buttons: Button[], rows: number[], above: { text: string; color: TextColor } | null, corner?: (v: View) => number) {
  const { surface, manifest } = c;
  const v = surface.view;
  const COLUMN = rows[rows.length - 1] + 35 - rows[0];
  const placeCorner = (view: View) => (corner ? corner(view) : Math.round(Math.max(view.top + 6, 4)) - 6);
  if (v.portrait) {
    // The column where D2 has it when the screen is tall enough, else pushed up clear of the notice; the logo
    // takes what's left above (and above the line, when there's one). The build sits in the crop's corner.
    const footer = wrapped(surface, v, FOOTER, footerStyle(surface));
    const official = officialLine(surface, v);
    const buildY = Math.round(v.bottom - 14);
    const officialY = buildY - 4 - (official?.height ?? 0);
    const footerY = official ? officialY - 2 - footer.height : buildY - 4 - footer.height;
    const text = above ? wrapped(surface, v, above.text, { font: 'font16', color: surface.color(above.color) }) : null;
    const top = Math.round(Math.min(rows[0], footerY - 12 - COLUMN));
    buttons.forEach((b, i) => (b.y = top + rows[i] - rows[0]));
    const lineY = text ? top - 8 - text.height : top;
    surface.picture(g, manifest.menu);
    // The corner's stones take the top: the logo starts under them.
    const logoTop = placeCorner(v) + 6;
    drawLogo(c, g, t, portraitLogo(c, v, logoTop, lineY - 6 - logoTop));
    if (text) g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), lineY);
    g.drawImage(footer, Math.round(WIDTH / 2 - footer.width / 2), footerY);
    if (official) g.drawImage(official, Math.round(WIDTH / 2 - official.width / 2), officialY);
    surface.print(g, BUILD, v.x + 6, buildY, { font: 'font8', color: surface.color('grey'), align: 'left' });
    return;
  }
  buttons.forEach((b, i) => (b.y = rows[i]));
  surface.picture(g, manifest.menu);
  // The logo a little lower than D2's when the corner's row would cover its flames' tips: the column, shorter, has
  // the room.
  const box = logoBox(c);
  const drop = Math.max(0, placeCorner(v) + 2 - box.top);
  drawLogo(c, g, t, drop ? { top: box.top + drop, scale: 1 } : null);
  // Between SURVIVORS and the column, where the eye starts. On a phone held sideways larger (HOR-2444), wrapped under
  // the column, where it has the room: as one line it ran off both sides of the screen, over SURVIVORS.
  if (above && readFont('font16') === 'font16') surface.print(g, above.text, WIDTH / 2, rows[0] - 24, { font: 'font16', color: surface.color(above.color) });
  else if (above) {
    const text = surface.text(above.text, { font: readFont('font16'), color: surface.color(above.color), maxWidth: 600 });
    g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), rows[rows.length - 1] + 35 + 14);
  }
  printFooter(surface, g);
  // Where D2 prints its version on this screen, a line up from the corner, which the desktop app's update line takes
  // as it checks and downloads (updateStatus.ts).
  surface.print(g, BUILD, 8, 572, { font: 'font8', color: surface.color('grey'), align: 'left' });
}

/**
 * LoD's game-select screen (HOR-719, HOR-497): D2's column of wide stones, short and spaced as D2 spaces its own: PLAY
 * (PLAY ONLINE, then PLAY OFFLINE, where the build has a server, HOR-7088), then OPTIONS set apart (the owner, 10 Nov,
 * HOR-7616). The website has no EXIT, a tab closing with the browser; the desktop app has EXIT set apart again under
 * OPTIONS (the owner, 11 Nov, HOR-7714: it's how the app is closed). The main menu has no way back, so Esc does nothing
 * there. PLAY opens the offline screen (offlineScreen), where SAVES is:
 * saves belong to offline play (the owner's play-test, HOR-7547). Charsi's wares are the campfire's
 * INVENTORY's (her upgrades with the lit hero's gear). In the top right corner, out of the column (the pointer's, not
 * the keys'), D2's small stones: WIKI (HOR-8613: the site's wiki in a new tab, the desktop app's own in a window of its
 * own), WEBSITE (d2s.smurfiez.com in a new tab, where the credits, the legal notice and the desktop app's download
 * live), DISCORD (HOR-752) and NEWS (HOR-378), which keeps the corner. The one-line notice
 * (FOOTER) stays under the column. In the desktop app, once a newer build has downloaded (updates.ts), "Build … is
 * ready" shows under SURVIVORS and RESTART TO UPDATE stands under PLAY's stones, above OPTIONS. Nothing else is said
 * over the column: an online page's "Online: name, mode" went (the owner, 11 Nov, HOR-7714); the Esc menu still says it.
 */
/** Seconds between the offline screen's reads of whether the player is due a reminder to export the save. */
const EXPORT_READ_EVERY = 2;

export function menuScreen(c: Context): Screen {
  const { surface, manifest, nav } = c;
  const wide = manifest.buttons.wide;
  const x = 264;
  const stone = (label: string, action: () => void) => new Button('wide', wide, x, 0, label, action);
  // PLAY ONLINE first where this build has a server (HOR-7088; the owner, 10 Nov, HOR-7616), PLAY OFFLINE under it:
  // PLAY as it was, the offline screen with SAVES on the way to the camp (HOR-7547). Online play closed (HOR-9749),
  // PLAY OFFLINE comes first, and PLAY ONLINE under it copies the online save.
  const online = stone('PLAY ONLINE', nav.playOnline ?? nav.online);
  const offline = stone(c.online ? 'PLAY OFFLINE' : 'PLAY', nav.offline);
  const mobile = isHandheld() ? null : stone('PLAY ON MOBILE', nav.mobile);
  const play: Button[] = (
    !c.online ? [offline, mobile] : onlineClosed() ? [offline, online, mobile] : [online, offline, mobile]
  ).filter((stone): stone is Button => stone !== null);
  const restart = stone('RESTART TO UPDATE', () => updates.restart());
  const options = stone('OPTIONS', () => nav.options());
  const exit = nav.exit ? stone('EXIT', nav.exit) : null;
  const buttons: Button[] = [];
  let rows: number[] = [];
  let ready: string | null | undefined;
  // D2's own column: its first stone at 290, a stone every 40, OPTIONS set apart under the last (BACK_GAP), and the
  // desktop app's EXIT set apart again under OPTIONS.
  const TOP = 290;
  const STEP = 40;
  /** The column for what's ready now: buttonScreen keeps this same array, so it's refilled in place. */
  const arrange = () => {
    ready = updates.ready;
    const extra = IN_APP && ready ? restart : null;
    buttons.splice(0, buttons.length, ...play, ...(extra ? [extra] : []), options, ...(exit ? [exit] : []));
    // A longer column (PLAY ONLINE's, HOR-7088, with the app's update) starts higher, clear of the notice under it.
    const top = TOP - Math.max(0, buttons.length - 5) * (STEP / 2);
    const apart = buttons.indexOf(options);
    rows = buttons.map((_, i) => top + i * STEP + (i >= apart ? BACK_GAP : 0) + (i > apart ? BACK_GAP : 0));
  };
  arrange();
  /**
   * The line over the column: the waiting build's, in the app, and nothing else (HOR-7714). The reminder to export the
   * save is the offline screen's, with SAVES (HOR-7547).
   */
  const line = () => (ready ? { text: `Build ${ready} is ready`, color: 'gold' as const } : null);
  const screen = buttonScreen(surface, buttons, (g, t) => {
    if (updates.ready !== ready) arrange();
    drawColumn(c, g, t, buttons, rows, line(), placeCorner);
  });
  // The corner's small stones, right to left from the corner: NEWS (lit while there's something new; it shows once
  // changelog.json has come), DISCORD, WEBSITE, WIKI (HOR-8613). Where the crop is too narrow for the four in a row (a
  // portrait phone), WEBSITE and WIKI go under DISCORD and NEWS.
  const medium = manifest.buttons.medium;
  const newsStone = new Button('medium', medium, 0, 0, 'NEWS', nav.news);
  const discordStone = new Button('medium', medium, 0, 0, 'DISCORD', openDiscord);
  const websiteStone = new Button('medium', medium, 0, 0, 'WEBSITE', openWebsite);
  const wikiStone = new Button('medium', medium, 0, 0, 'WIKI', openWiki);
  const GAP = 6;
  /** Places the corner's stones for `v`; returns the bottom of the lowest. */
  const placeCorner = (v: View) => {
    const right = v.portrait ? Math.round(v.x + v.width - 6) : WIDTH - 12;
    const top = v.portrait ? Math.round(Math.max(v.top + 6, 4)) : 12;
    const width = newsStone.width;
    newsStone.x = right - width;
    newsStone.y = top;
    discordStone.x = newsStone.x - width - GAP;
    discordStone.y = top;
    const row = !v.portrait || 4 * width + 3 * GAP <= v.width - 12;
    websiteStone.x = row ? discordStone.x - width - GAP : newsStone.x;
    websiteStone.y = row ? top : top + newsStone.height + GAP;
    wikiStone.x = row ? websiteStone.x - width - GAP : discordStone.x;
    wikiStone.y = websiteStone.y;
    return websiteStone.y + websiteStone.height;
  };
  const corner = () => [wikiStone, websiteStone, discordStone, ...(c.news ? [newsStone] : [])];
  return {
    ...screen,
    draw(g, t) {
      screen.draw(g, t);
      placeCorner(surface.view);
      newsStone.lit = !!c.news?.unread;
      for (const stone of corner()) stone.draw(g, surface);
    },
    pointerDown(x, y, t) {
      if (corner().map((stone) => stone.down(x, y)).some(Boolean)) return;
      screen.pointerDown?.(x, y, t);
    },
    pointerMove(x, y, t) {
      for (const stone of corner()) stone.move(x, y);
      screen.pointerMove?.(x, y, t);
    },
    pointerUp(x, y, t) {
      if (corner().map((stone) => stone.up(x, y)).some(Boolean)) return;
      screen.pointerUp?.(x, y, t);
    },
  };
}

/**
 * PLAY OFFLINE's screen (HOR-7547, the owner's play-test of 9 Nov: "PLAY OFFLINE > [START, SAVES] > CAMP"), between the
 * main menu and the camp, in the main menu's look: D2's column of wide stones, START (into the camp, PLAY's way as it
 * was), SAVES (export and import, saveTransfer.ts) and BACK set lower, as the main menu sets OPTIONS. Saves belong to
 * offline play, so SAVES left the main menu for here, and so did the reminder to export the save (keepSave.ts): in gold
 * over the column while it's due, read again every few seconds as an export quiets it. SAVES is a stone as the others,
 * never lit. Esc goes back to the main menu.
 */
export function offlineScreen(c: Context): Screen {
  const { surface, manifest, nav } = c;
  const stone = (label: string, action: () => void) => new Button('wide', manifest.buttons.wide, 264, 0, label, action);
  const buttons = [stone('START', nav.heroSelect), stone('SAVES', nav.saves), stone('BACK', nav.menu)];
  // The main menu's spacing: a stone every 40 from 290, BACK set apart under the last (BACK_GAP), as the main menu's OPTIONS is.
  const rows = buttons.map((_, i) => 290 + i * 40 + (i === buttons.length - 1 ? BACK_GAP : 0));
  let exportDue = false;
  let exportRead = -Infinity;
  return buttonScreen(
    surface,
    buttons,
    (g, t) => {
      if (t - exportRead > EXPORT_READ_EVERY) {
        exportRead = t;
        exportDue = !!c.exportDue?.();
      }
      drawColumn(c, g, t, buttons, rows, exportDue ? { text: savesLine(), color: 'gold' } : null);
    },
    nav.menu,
  );
}

export type { OptionsPage } from './optionRows.ts';

/** The line Options opens on, coming back from one of its pages: that page's line, KEYBOARD's or CONTROLLER's. */
export type OptionsLine = Exclude<OptionsPage, 'main'> | 'keyboard' | 'controller' | 'lootFilter';

/** The widest Options' hint stands in the 800-pixel frame before it wraps, there to two lines at most. */
export const HINT_MAX_WIDTH = WIDTH - 60;

/**
 * Options' hint while WebGL draws on the CPU (HOR-306). A player with a graphics card has a browser with its hardware
 * acceleration off, most often (three reports read "Update its driver" as the game saying they had none, HOR-3727):
 * Chrome's and Edge's switch is "Use graphics acceleration when available", under System (Edge's System and
 * performance). The desktop app and the Electrobun shell have no such switch, so there it's the driver.
 */
export const SOFTWARE_HINT = IN_APP || IN_ELECTROBUN
  ? 'The game is drawn without your graphics card. Update its driver'
  : "Your browser isn't using your graphics card. In Chrome or Edge, turn on graphics acceleration in Settings, System, then restart it";

/**
 * D2's options menu in place of the main menu's buttons: Exocet lines, the slider bar with its skull, and the
 * pentagrams spinning on either side of the chosen line. Its pages are optionRows.ts's (HOR-719, HOR-1221): the first
 * is SOUND OPTIONS (D2's own name for the page), VIDEO OPTIONS, GAME OPTIONS, KEYBOARD, CONTROLLER and PREVIOUS MENU, each a page
 * of its own. SOUND OPTIONS holds the sound and music sliders, MUTE and on an iPhone OTHER MUSIC (audio.ts); VIDEO OPTIONS the SKILL EFFECTS
 * slider, how solid the hero's own skills draw (HOR-842, effectOpacity.ts), SUMMONS and MERCENARY, how solid her summons
 * and her mercenary draw (HOR-8666, unitFade.ts), and SHOW ITEMS: ON / OFF, every item's name
 * on the floor (HOR-726), and in the desktop app FULL SCREEN (HOR-4486, fullScreenOption.ts); GAME OPTIONS the game's own: AUTO STATS, LANGUAGE, the desktop app's AUTO UPDATE (updates.ts),
 * and GAME FILES (START OVER is SAVES' since HOR-7547). KEYBOARD is the keys'
 * (keyboardScreen.ts, HOR-5672), CONTROLLER the pad's (controllerScreen.ts). A line whose label doesn't say what it does says it under the lines while it's chosen.
 * `inGame` opens it from D2's Esc menu over the paused run: no backdrop or logo, none of GAME OPTIONS' lines that leave
 * or reload the page, and PREVIOUS MENU goes back to that menu. Under the hint, small, COPY DIAGNOSTICS puts the last
 * errors and the machine's particulars on the clipboard for a bug report (diagnostics.ts, HOR-197), and REPORT opens
 * the report form (HOR-510). Saves are the main menu's SAVES.
 */
export function optionsScreen(c: Context, inGame?: { back: () => void }, startOn?: OptionsLine, page: OptionsPage = 'main'): Screen {
  const { surface, manifest, nav } = c;
  const { bar, skull, pentagram } = manifest.options;
  type Row = OptionRow;
  const shimOrAndroid = Boolean(
    (globalThis as { __d2ShimActive?: boolean; __d2sAndroid?: unknown }).__d2ShimActive === true ||
      (globalThis as { __d2sAndroid?: unknown }).__d2sAndroid,
  );
  const rows = optionRows(page, { inGame: !!inGame, updates: updates.available, files: canImport() || shimOrAndroid, fullScreen: fullScreenOption.available, otherMusic: canMixMusic() });
  // Five lines between SURVIVORS (to y 230 or so) and the hint, six a little closer and higher, seven closer still,
  // eight the closest; in a run, centred on the screen.
  const STEP = rows.length > 8 ? 32 : rows.length > 7 ? 36 : rows.length > 6 ? 41 : rows.length > 5 ? 46 : 52;
  const TOP = inGame ? HEIGHT / 2 - (rows.length * STEP) / 2 : rows.length > 8 ? 228 : rows.length > 7 ? 234 : rows.length > 6 ? 240 : rows.length > 5 ? 250 : 266;
  const HINT_Y = inGame ? TOP + rows.length * STEP + 20 : 536;
  const BAR = { x: 400, width: 290 };
  // The skull rides inside the bar's border.
  const TRACK = { left: BAR.x + 6, right: BAR.x + BAR.width - 6 - 28, skull: 14 };
  let chosen = Math.max(
    0,
    startOn === 'keyboard' ? rows.findIndex((row) => row.keyboard) : startOn === 'controller' ? rows.findIndex((row) => row.controller) : startOn === 'lootFilter' ? rows.findIndex((row) => row.lootFilter) : startOn ? rows.findIndex((row) => row.page === startOn) : 0,
  );
  let dragging: { which: Slider; track: typeof TRACK } | null = null;
  /** How the last COPY DIAGNOSTICS went (and when). */
  let copied: { ok: boolean; at: number } | null = null;
  const COPY_ROOM = 22;
  const copyLabel = () => (copied && performance.now() - copied.at < 2500 ? (copied.ok ? 'COPIED' : 'COPY FAILED') : 'COPY DIAGNOSTICS');
  // COPY DIAGNOSTICS and REPORT (HOR-510), small under the hint.
  const links = linkRow(surface, [
    { label: copyLabel, target: 'COPY DIAGNOSTICS' },
    { label: () => 'REPORT', target: 'REPORT' },
  ]);
  const drawCopy = (g: CanvasRenderingContext2D, y: number) => links.draw(g, y);
  // The hint under the lines, unless WebGL is drawing on the CPU: then that, the one thing a player can fix (HOR-306).
  // On a line whose label doesn't say it all, what it does (HOR-799, HOR-1221).
  const hintLine = () =>
    diagnostics.software
      ? SOFTWARE_HINT
      : rows[chosen]?.hint
        ? rows[chosen].hint!
        : page === 'main'
        ? TOUCH
          ? 'Tap a line to choose'
          : 'Enter to choose - Esc to go back'
        : TOUCH
          ? 'Drag a slider to adjust'
          : 'Arrows or drag to adjust - Esc to go back';

  /**
   * Portrait: each line centred, a slider's bar under its label (both shrunk to the crop's width where they must),
   * the lines in a column under the logo, or centred over a run. Laid out every frame; taps read the last layout.
   */
  type Placed = { top: number; bottom: number; labelY: number; labelScale: number; bar?: { x: number; y: number; scale: number } };
  const BAR_HEIGHT = 33;
  let placed: Placed[] = [];
  const layout = (v: View) => {
    const measured = (row: Row) => (row.toggle === 'lang' ? labelOf(row) : row.toggle === 'potion' ? `${row.label}: 75%` : row.toggle ? `${row.label}: OFF` : row.label);
    const labels = rows.map((row) => surface.text(measured(row), { font: 'font42' }));
    const labelScale = Math.min(1, (v.width - 16) / Math.max(...labels.map((l) => l.width)));
    const barScale = Math.min(1, (v.width - 10) / BAR.width);
    const labelHeight = labels[0].height * labelScale;
    const GAP = 14;
    const heights = rows.map((row) => labelHeight + (row.slider ? 6 + BAR_HEIGHT * barScale : 0));
    const total = heights.reduce((a, b) => a + b, 0) + GAP * (rows.length - 1);
    const hint = wrapped(surface, v, hintLine(), { font: 'font16', color: surface.color(diagnostics.software ? 'red' : 'tan') });
    const hintY = inGame ? 0 : Math.round(v.bottom - hint.height - 12 - COPY_ROOM);
    let y = inGame ? HEIGHT / 2 - total / 2 : Math.min(266, hintY - 18 - total);
    const top = y;
    placed = rows.map((row, i) => {
      const p: Placed = { top: y - GAP / 2, bottom: y + heights[i] + GAP / 2, labelY: y, labelScale };
      if (row.slider) p.bar = { x: WIDTH / 2 - (BAR.width * barScale) / 2, y: y + labelHeight + 6, scale: barScale };
      y += heights[i] + GAP;
      return p;
    });
    return { hint, hintY: inGame ? y + 8 : hintY, top };
  };
  const trackOf = (bar: { x: number; scale: number }) => ({
    left: bar.x + 6 * bar.scale,
    right: bar.x + (BAR.width - 6 - 28) * bar.scale,
    skull: 14 * bar.scale,
  });

  const rowAt = (y: number) => {
    if (surface.view.portrait) return placed.findIndex((p) => y >= p.top && y < p.bottom);
    const i = Math.floor((y - TOP + 12) / STEP);
    return i >= 0 && i < rows.length ? i : -1;
  };
  const value = (which: Slider) => (which === 'effects' ? effectSlider() : which === 'summons' || which === 'merc' ? unitSlider(which) : audioSettings()[which]);
  const setValue = (which: Slider, v: number) =>
    which === 'effects' ? setEffectSlider(v) : which === 'summons' || which === 'merc' ? setUnitSlider(which, v) : setVolumes({ [which]: v });
  const setFromX = (which: Slider, x: number, track = TRACK) => {
    const v = Math.min(1, Math.max(0, (x - track.left - track.skull) / (track.right - track.left)));
    setValue(which, Math.round(v * 20) / 20);
  };
  /** A toggle's line as it reads now: MUTE: OFF, AUTO UPDATE: ON. */
  const labelOf = (row: Row) => {
    if (row.toggle === 'mute') return `MUTE: ${audioSettings().muted ? 'ON' : 'OFF'}`;
    if (row.toggle === 'otherMusic') return `OTHER MUSIC: ${audioSettings().otherMusic ? 'ON' : 'OFF'}`;
    if (row.toggle === 'updates') return `AUTO UPDATE: ${updates.check ? 'ON' : 'OFF'}`;
    if (row.toggle === 'stats') return `AUTO STATS: ${autoStats() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'pull') return `PULL LOOT: ${endPull() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'chests') return `AUTO OPEN CHESTS: ${openChests() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'swap') return `AUTO SWAP: ${autoSwap() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'potion') return `AUTO POTION: ${AUTO_POTION_LABELS[autoPotion()]}`;
    if (row.toggle === 'items') return `SHOW ITEMS: ${showItemsOption() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'ranges') return `STAT RANGES: ${statRangesOption() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'weather') return `WEATHER: ${weatherOption() ? 'ON' : 'OFF'}`;
    if (row.toggle === 'fullScreen') return `FULL SCREEN: ${fullScreenOption.on ? 'ON' : 'OFF'}`;
    if (row.toggle === 'damage') return `SHOW DAMAGE: ${DPS_MODE_NAMES[dpsOption()]}`;
    if (row.toggle === 'lang') return `LANGUAGE: ${LANGUAGE_NAMES[language()]}`;
    return row.label;
  };
  const activate = (row: Row) => {
    play('click');
    if (row.toggle === 'mute') setMuted(!audioSettings().muted);
    if (row.toggle === 'otherMusic') setOtherMusic(!audioSettings().otherMusic);
    if (row.toggle === 'updates') updates.setCheck(!updates.check);
    if (row.toggle === 'stats') setAutoStats(!autoStats());
    if (row.toggle === 'pull') setEndPull(!endPull());
    if (row.toggle === 'chests') setOpenChests(!openChests());
    if (row.toggle === 'swap') setAutoSwap(!autoSwap());
    if (row.toggle === 'potion') setAutoPotion(nextAutoPotion());
    if (row.toggle === 'items') setShowItemsOption(!showItemsOption());
    if (row.toggle === 'ranges') setStatRangesOption(!statRangesOption());
    if (row.toggle === 'weather') setWeatherOption(!weatherOption());
    if (row.toggle === 'fullScreen') void fullScreenOption.toggle().catch(() => {});
    // OFF, SIMPLE, DETAILED, then OFF again (HOR-2583).
    if (row.toggle === 'damage') setDpsOption(nextDpsMode());
    if (row.toggle === 'lang') setLanguage(LANGUAGES[(LANGUAGES.indexOf(language()) + 1) % LANGUAGES.length]);
    if (row.page) surface.show(optionsScreen(c, inGame, undefined, row.page), !!inGame);
    if (row.files) leaveOnPurpose(() => location.assign(new URL('/setup', location.origin)));
    // The keyboard's keys (HOR-5672), coming back to its line.
    if (row.keyboard) surface.show(keyboardScreen(c, () => surface.show(optionsScreen(c, inGame, 'keyboard'), !!inGame), !!inGame), !!inGame);
    if (row.controller) surface.show(controllerScreen(c, () => surface.show(optionsScreen(c, inGame, 'controller'), !!inGame), !!inGame), !!inGame);
    // GAME OPTIONS' LOOT FILTER (HOR-1641), coming back to its line.
    if (row.lootFilter) surface.show(lootFilterScreen(c, () => surface.show(optionsScreen(c, inGame, 'lootFilter', page), !!inGame), !!inGame), !!inGame);
    if (row.back && page !== 'main') surface.show(optionsScreen(c, inGame, page), !!inGame);
    else if (row.back) (inGame?.back ?? nav.menu)();
  };
  const nudge = (row: Row, step: number) => {
    if (row.slider) {
      setValue(row.slider, Math.min(1, Math.max(0, Math.round((value(row.slider) + step * 0.1) * 10) / 10)));
      play('click');
    } else if (row.toggle === 'potion') {
      setAutoPotion(nextAutoPotion(autoPotion(), step < 0 ? -1 : 1));
      play('click');
    } else if (row.toggle) activate(row);
  };

  const drawPortrait = (g: CanvasRenderingContext2D, t: number, v: View) => {
    const { hint, hintY, top } = layout(v);
    if (!inGame) {
      surface.picture(g, manifest.menu);
      dim(v, g, 0.6);
      drawLogo(c, g, t, portraitLogo(c, v, v.top + 6, top - 12 - (v.top + 6)));
    }
    rows.forEach((row, i) => {
      const p = placed[i];
      const label = labelOf(row);
      // The whole column shares one scale, the widest line's.
      const width = drawScaled(g, surface.text(label, { font: 'font42' }), WIDTH / 2, p.labelY, p.labelScale);
      if (p.bar) {
        const track = trackOf(p.bar);
        const bar = surface.image(manifest.options.bar);
        const skull = surface.image(manifest.options.skull);
        if (bar.complete && bar.naturalWidth) g.drawImage(bar, p.bar.x, p.bar.y, bar.naturalWidth * p.bar.scale, bar.naturalHeight * p.bar.scale);
        if (skull.complete && skull.naturalWidth) {
          const sx = track.left + value(row.slider!) * (track.right - track.left);
          g.drawImage(skull, sx, p.bar.y + 3 * p.bar.scale, skull.naturalWidth * p.bar.scale, skull.naturalHeight * p.bar.scale);
        }
        surface.target(row.label, p.bar.x, p.top, BAR.width * p.bar.scale, p.bottom - p.top);
      } else surface.target(label, WIDTH / 2 - width / 2, p.top, width, p.bottom - p.top);
      // The pentagrams, where the crop has room for them beside the line.
      const left = WIDTH / 2 - width / 2;
      if (i === chosen && left - 58 >= v.x && left + width + 60 <= v.x + v.width) {
        const frame = loopFrame(pentagram, t);
        const y = p.labelY + 48 * p.labelScale;
        surface.anim(g, pentagram, frame, left - 58, y);
        surface.anim(g, pentagram, frame, left + width + 8, y);
      }
    });
    g.drawImage(hint, Math.round(WIDTH / 2 - hint.width / 2), Math.round(hintY));
    drawCopy(g, hintY + hint.height + 6);
  };

  const screen: Screen = {
    draw(g, t) {
      const v = surface.view;
      if (v.portrait) return drawPortrait(g, t, v);
      if (!inGame) {
        surface.picture(g, manifest.menu);
        // The town behind the lines darkens; the logo keeps burning above them.
        dim(v, g, 0.6);
        drawLogo(c, g, t);
      }
      rows.forEach((row, i) => {
        const y = TOP + i * STEP;
        const label = labelOf(row);
        const width = surface.text(label, { font: 'font42' }).width;
        // Sliders: the label right-aligned before the bar. The rest: centred.
        const left = row.slider ? BAR.x - 24 - width : WIDTH / 2 - width / 2;
        const right = row.slider ? BAR.x + BAR.width : WIDTH / 2 + width / 2;
        // A sideways phone's reach finds each row as a target, sliders on their bar alone.
        if (row.slider) surface.target(row.label, BAR.x, y - 12, BAR.width, STEP);
        else surface.target(row.label, left, y - 12, width, STEP);
        surface.print(g, label, left, y, { font: 'font42', align: 'left' });
        if (row.slider) {
          surface.picture(g, bar, BAR.x, y + 2);
          surface.picture(g, skull, TRACK.left + value(row.slider) * (TRACK.right - TRACK.left), y + 5);
        }
        if (i === chosen) {
          // D2's pentagrams spin on both sides of the line under the cursor.
          const frame = loopFrame(pentagram, t);
          surface.anim(g, pentagram, frame, left - 58, y + 48);
          surface.anim(g, pentagram, frame, right + 8, y + 48);
        }
      });
      // Two even lines where it needs them (the software hint, HINT_MAX_WIDTH), the links under it.
      const hint = surface.text(hintLine(), { font: 'font16', color: surface.color(diagnostics.software ? 'red' : 'tan'), maxWidth: HINT_MAX_WIDTH, balance: true });
      g.drawImage(hint, Math.round(WIDTH / 2 - hint.width / 2), HINT_Y);
      drawCopy(g, HINT_Y + Math.max(26, hint.height + 6));
    },
    pointerMove(x, y) {
      if (dragging) return setFromX(dragging.which, x, dragging.track);
      links.move(x, y);
      const i = rowAt(y);
      if (i >= 0) chosen = i;
    },
    pointerDown(x, y) {
      const link = links.at(x, y);
      if (link === 0) {
        play('click');
        void copyDiagnostics().then((ok) => (copied = { ok, at: performance.now() }));
        return;
      }
      if (link === 1) {
        play('click');
        nav.report();
        return;
      }
      const i = rowAt(y);
      if (i < 0) return;
      chosen = i;
      const row = rows[i];
      // Portrait: a finger anywhere along the bar's line takes the skull, the full width of the crop.
      const bar = surface.view.portrait ? placed[i]?.bar : undefined;
      if (row.slider && bar) {
        if (y < bar.y - 12) return;
        dragging = { which: row.slider, track: trackOf(bar) };
        setFromX(row.slider, x, dragging.track);
      } else if (row.slider && x >= BAR.x && x < BAR.x + BAR.width) {
        dragging = { which: row.slider, track: TRACK };
        setFromX(row.slider, x);
      } else if (!row.slider) activate(row);
    },
    pointerUp() {
      if (dragging) play('click');
      dragging = null;
    },
    key(e) {
      const row = rows[chosen];
      if (e.code === 'ArrowDown' || e.code === 'KeyS') chosen = (chosen + 1) % rows.length;
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') chosen = (chosen + rows.length - 1) % rows.length;
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') nudge(row, -1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') nudge(row, 1);
      else if (e.code === 'Enter' || e.code === 'Space') activate(row);
      else if (e.code === 'Escape') activate(rows[rows.length - 1]);
      else return false;
      return true;
    },
  };
  return screen;
}

/**
 * D2's single-player Esc menu over the paused run (HOR-97), in the order a player reaches for it (HOR-719): RESUME,
 * OPTIONS, LOOT FILTER (HOR-1641, with `lootFilter`), REPORT (HOR-510) and SAVE AND EXIT in font42, the pentagrams spinning beside the chosen line, RESUME's to
 * start with. Esc resumes, as in D2. Under the lines in gold, `saved`: what SAVE AND EXIT keeps of the run (HOR-529,
 * Game.saveNote), as CONTINUE starts the act over.
 */
export function gameMenuScreen(c: Context, actions: { options: () => void; lootFilter?: () => void; exit: () => void; resume: () => void }, saved: string | null = null, lines: MenuLine[] = []): Screen {
  const { surface, manifest } = c;
  const { pentagram } = manifest.options;
  const rows: [string, () => void][] = [
    ['RESUME', actions.resume],
    ['OPTIONS', actions.options],
    // The LOOT FILTER's panel (HOR-1641), one press from the run, as its players asked: GAME OPTIONS has it too.
    ...(actions.lootFilter ? [['LOOT FILTER', actions.lootFilter] as [string, () => void]] : []),
    // A bug, balance note or idea with the run attached (HOR-510): the run, paused, is what the screenshot shows.
    ['REPORT', c.nav.report],
    ['SAVE AND EXIT', actions.exit],
  ];
  const STEP = 52;
  // Online's lines under the rows (HOR-7092) raise the rows by about their height, so the notice under them stays
  // clear of the control panel.
  const TOP = HEIGHT / 2 - (rows.length * STEP) / 2 - 20 - lines.length * 16;
  let chosen = 0;
  const rowAt = (y: number) => {
    const i = Math.floor((y - TOP + 12) / STEP);
    return i >= 0 && i < rows.length ? i : -1;
  };
  const activate = (i: number) => {
    play('click');
    rows[i][1]();
  };
  return {
    draw(g, t) {
      const v = surface.view;
      if (v.portrait) {
        // The same lines, shrunk together to the crop's width, each in the middle of its old line.
        const texts = rows.map(([label]) => surface.text(label, { font: 'font42' }));
        const scale = Math.min(1, (v.width - 16) / Math.max(...texts.map((text) => text.width)));
        texts.forEach((text, i) => {
          const y = TOP + i * STEP + (text.height * (1 - scale)) / 2;
          const width = drawScaled(g, text, WIDTH / 2, y, scale);
          const left = WIDTH / 2 - width / 2;
          surface.target(rows[i][0], left, TOP + i * STEP - 12, width, STEP);
          if (i === chosen && left - 58 >= v.x && left + width + 60 <= v.x + v.width) {
            const frame = loopFrame(pentagram, t);
            surface.anim(g, pentagram, frame, left - 58, y + 48 * scale);
            surface.anim(g, pentagram, frame, left + width + 8, y + 48 * scale);
          }
        });
        // What Save and Exit keeps (HOR-529), the notice and the build under the lines, kept above the control panel
        // (HOR-214): moved up to sit on it. Where the lines leave no room for all (a phone held upright) the notice goes
        // first and the build sits at the bottom; the note stays, wrapped to the crop, as leaving may cost the act's
        // levels (HOR-2392).
        const footer = wrapped(surface, v, FOOTER, footerStyle(surface));
        const note = saved ? wrapped(surface, v, saved, { font: 'font16', color: surface.color('gold') }) : null;
        // Online's lines under the note (HOR-7092), wrapped to the crop as it is.
        const extra = lines.map((line) => wrapped(surface, v, line.text, { font: 'font16', color: surface.color(line.color ?? 'grey') }));
        const extraHeight = extra.reduce((sum, image) => sum + image.height + 6, 0);
        const noteHeight = (note ? note.height + 10 : 0) + extraHeight;
        const drawNote = (y: number) => {
          if (note) g.drawImage(note, Math.round(WIDTH / 2 - note.width / 2), y);
          let at = y + (note ? note.height + 10 : 0);
          for (const image of extra) {
            g.drawImage(image, Math.round(WIDTH / 2 - image.width / 2), at);
            at += image.height + 6;
          }
        };
        const rowsEnd = TOP + rows.length * STEP - 6;
        const buildY = Math.round(v.bottom - 14);
        const under = TOP + rows.length * STEP + 24;
        const below = Math.min(under, buildY - 6 - footer.height - noteHeight);
        if (below >= rowsEnd) {
          drawNote(below);
          g.drawImage(footer, Math.round(WIDTH / 2 - footer.width / 2), below + noteHeight);
          surface.print(g, BUILD, WIDTH / 2, below + noteHeight + footer.height + 10, { font: 'font8', color: surface.color('grey') });
          return;
        }
        // The note alone, between the lines and the build, as far down as fits; under the last line at worst.
        drawNote(Math.max(rowsEnd, Math.min(under, buildY - 6 - noteHeight)));
        surface.print(g, BUILD, WIDTH / 2, buildY, { font: 'font8', color: surface.color('grey') });
        return;
      }
      rows.forEach(([label], i) => {
        const y = TOP + i * STEP;
        const width = surface.text(label, { font: 'font42' }).width;
        const left = WIDTH / 2 - width / 2;
        surface.print(g, label, left, y, { font: 'font42', align: 'left' });
        if (i === chosen) {
          const frame = loopFrame(pentagram, t);
          surface.anim(g, pentagram, frame, left - 58, y + 48);
          surface.anim(g, pentagram, frame, left + width + 8, y + 48);
        }
      });
      // What Save and Exit keeps (HOR-529), then the pause card's notice and build, under the lines and clear of the
      // control panel.
      let below = TOP + rows.length * STEP + 24;
      if (saved) {
        // On a phone held sideways, larger and over the lines (HOR-2444), where the frame has the room: under them,
        // two lines of it ran the notice down onto the control panel.
        const font = readFont('font16');
        const note = surface.text(saved, { font, color: surface.color('gold'), maxWidth: FOOTER_WIDTH });
        if (font === 'font16') {
          g.drawImage(note, Math.round(WIDTH / 2 - note.width / 2), below);
          below += note.height + 10;
        } else g.drawImage(note, Math.round(WIDTH / 2 - note.width / 2), TOP - 16 - note.height);
      }
      // Online's lines (HOR-7092): the pause a ranked run has left, then who's online.
      for (const line of lines) {
        const image = surface.text(line.text, { font: readFont('font16'), color: surface.color(line.color ?? 'grey'), maxWidth: FOOTER_WIDTH });
        g.drawImage(image, Math.round(WIDTH / 2 - image.width / 2), below);
        below += image.height + 6;
      }
      if (lines.length) below += 4;
      const footer = surface.text(FOOTER, { ...footerStyle(surface), maxWidth: FOOTER_WIDTH });
      g.drawImage(footer, Math.round(WIDTH / 2 - footer.width / 2), below);
      surface.print(g, BUILD, WIDTH / 2, below + footer.height + 10, { font: 'font8', color: surface.color('grey') });
    },
    pointerMove(_x, y) {
      const i = rowAt(y);
      if (i >= 0) chosen = i;
    },
    pointerDown(_x, y) {
      const i = rowAt(y);
      if (i < 0) return;
      chosen = i;
      activate(i);
    },
    key(e) {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') chosen = (chosen + 1) % rows.length;
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') chosen = (chosen + rows.length - 1) % rows.length;
      else if (e.code === 'Enter' || e.code === 'Space') activate(chosen);
      else if (e.code === 'Escape' || e.code === 'KeyP') activate(0);
      else return false;
      return true;
    },
  };
}

/**
 * The death and victory screens over the run (HOR-88), in D2's in-game menu (HOR-186): the world stays behind, dimmed,
 * with the hero in its death pose; the title in font42 (D2's red for a death, Baal's in its own gold) and the run in
 * font16 above the menu's gold font42 lines, D2's pentagrams spinning beside the chosen one. D2 1.14 says "You have
 * died" and waits for Esc, which brings its in-game menu; here the menu comes up at once with the run's ways on. Enter
 * takes the chosen line (PLAY AGAIN to start with), T opens Charsi's, Esc goes to the main menu, R replays a Terror tier
 * (HOR-2527), and the arrows move the pentagrams. A press takes its line as it lifts there, so a tap already under way as the run ends doesn't count.
 */
export function endingScreen(c: Context, view: GameOverView, actions: { restart: () => void; town: () => void; menu: () => void }): Screen {
  const { surface, manifest } = c;
  const { pentagram } = manifest.options;
  // Baal's ways on (HOR-375), or the usual three.
  const ways: EndingWay[] = view.ways ?? [
    { label: 'PLAY AGAIN', run: actions.restart },
    { label: "CHARSI'S WARES", run: actions.town, key: 'town' },
    { label: view.menuLine ?? 'MAIN MENU', run: actions.menu, key: 'menu' },
  ];
  const rows: [string, () => void][] = ways.map((way) => [way.label, way.run]);
  const keyed = (key: EndingWay['key']) => ways.findIndex((way) => way.key === key);
  const hintText = view.hint ?? "Enter: play again - T: Charsi's wares - Esc: main menu";
  const STEP = 52;
  // A line set apart (a death's run under what killed her, HOR-964): this much more room above it.
  const LINE_GAP = 10;
  const title = view.victory ? { font: 'font42' as const, shadow: true } : { font: 'font42' as const, color: surface.color('red'), shadow: true };
  let chosen = 0;
  let pressed = -1;
  // REPORT (HOR-510), small under the menu: how the run went, with its screen behind.
  const links = linkRow(surface, [{ label: () => 'REPORT', target: 'REPORT' }]);
  let linkPressed = false;
  // Where the last frame drew the menu, for the pointer: the top of its first line's row and the step between rows.
  let menu = { top: HEIGHT, step: STEP };
  const rowAt = (y: number) => {
    const i = Math.floor((y - menu.top) / menu.step);
    return i >= 0 && i < rows.length ? i : -1;
  };
  const activate = (i: number) => {
    play('click');
    rows[i][1]();
  };
  /** The run's lines from `y` down, centred and `width` wide at most; returns where they end. */
  const printLines = (g: CanvasRenderingContext2D, y: number, width: number) => {
    for (const line of view.lines) {
      if (line.gap) y += LINE_GAP;
      if (!line.parts) {
        // A victory's result (HOR-3126) in font30, the rest in font16.
        const text = surface.text(line.text, { font: line.big ? 'font30' : 'font16', color: surface.color(line.color), maxWidth: Math.floor(width), shadow: true });
        g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), Math.round(y));
        y += text.height + 6;
        continue;
      }
      // A line in several colours (the items taken): each part rendered alone, in rows that break between them.
      const texts = line.parts.map((part) => surface.text(part.text, { font: 'font16', color: surface.color(part.color), shadow: true }));
      for (const row of flowParts(texts.map((text) => text.width), width)) {
        let x = Math.round(WIDTH / 2 - row.reduce((sum, i) => sum + texts[i].width, 0) / 2);
        for (const i of row) {
          g.drawImage(texts[i], x, Math.round(y));
          x += texts[i].width;
        }
        y += texts[0].height + 6;
      }
    }
    return y;
  };
  return {
    draw(g, t) {
      const v = surface.view;
      // The run behind is darker than a menu over it (HOR-3126), across the whole window: frontend.css
      // #frontend.ending, as index.ts ending shows it, not this canvas's 4:3.
      let y = v.portrait ? Math.max(80, v.top + 12) : 80;
      y += surface.printFit(g, view.title, WIDTH / 2, y, title, v.width - 16) + 18;
      y = printLines(g, y, v.portrait ? v.width - 16 : 560);
      // The lines and their pentagrams shrunk together until both pentagrams fit beside the widest (portrait's crop).
      const texts = rows.map(([label]) => surface.text(label, { font: 'font42' }));
      const scale = Math.min(1, (v.width - 8) / (Math.max(...texts.map((text) => text.width)) + 2 * 60));
      // The run's damage by source (HOR-2583) under its lines: as many rows as leave the menu, its hint and REPORT room
      // above the foot, none at all for fewer than two. A Terror tier's death (HOR-7297) has a fourth line, REPLAY
      // TERROR, and a "Lost: Terror N" line that wraps, which left no room for it: the menu's lines close up (as the
      // options' longer menus do) until its rows fit, as far as MENU_STEPS goes.
      // Its foot clear of D2's control panel in landscape (HOR-8682: the keys and REPORT sat on the belt).
      // The run's peak DPS (HOR-9422) is a row more under the sources, and where room is short takes the last one's place.
      const foot = overRunBottom(v);
      const peak = view.damage?.length && view.peak ? 1 : 0;
      const fitAt = (step: number) => {
        const under = 20 + rows.length * step + 14 + (TOUCH ? 0 : 22) + 12 + 24;
        return Math.min(TABLE_ROWS + peak, Math.floor((foot - under - y - 10) / (tableHeight(surface, 1) / 2)) - 1);
      };
      // Its rows, and two at least: fewer draw no table.
      const want = Math.max(2, Math.min(TABLE_ROWS, view.damage?.length ?? 0) + peak);
      const step = (view.damage?.length ? (MENU_STEPS.find((s) => fitAt(s * scale) >= want) ?? MENU_STEPS.at(-1)!) : STEP) * scale;
      if (view.damage?.length) {
        const fit = fitAt(step);
        if (fit >= 2) y = drawTable(surface, g, tableRows(view.damage, fit - peak), WIDTH / 2, y + 10, v.portrait ? v.width - 16 : 560, peak ? view.peak : undefined);
      }
      // Under the run's lines, and no higher than the middle of the screen, where D2 centres its menu.
      const top = Math.round(Math.max(y + 20, v.portrait ? 0 : HEIGHT / 2 - step));
      menu = { top: top - 12 * scale, step };
      texts.forEach((text, i) => {
        const ly = top + i * step;
        const width = drawScaled(g, text, WIDTH / 2, ly, scale);
        const left = WIDTH / 2 - width / 2;
        surface.target(rows[i][0], left, ly - 12 * scale, width, step);
        if (i !== chosen) return;
        const frame = loopFrame(pentagram, t);
        g.save();
        g.translate(left, ly);
        g.scale(scale, scale);
        surface.anim(g, pentagram, frame, -58, 48);
        surface.anim(g, pentagram, frame, text.width + 8, 48);
        g.restore();
      });
      let below = top + rows.length * step + 14;
      if (!TOUCH) {
        const hint = wrapped(surface, v, hintText, { font: 'font16', color: surface.color('tan'), shadow: true });
        g.drawImage(hint, Math.round(WIDTH / 2 - hint.width / 2), Math.round(below));
        below += hint.height;
      }
      links.draw(g, Math.min(below + 12, foot - 24));
    },
    pointerMove(x, y) {
      if (links.move(x, y)) return;
      const i = rowAt(y);
      if (i >= 0) chosen = i;
    },
    pointerDown(x, y) {
      linkPressed = links.at(x, y) === 0;
      pressed = linkPressed ? -1 : rowAt(y);
      if (pressed >= 0) chosen = pressed;
    },
    pointerUp(x, y) {
      if (linkPressed && links.at(x, y) === 0) {
        play('click');
        c.nav.report();
      }
      linkPressed = false;
      const i = rowAt(y);
      if (i >= 0 && i === pressed) activate(i);
      pressed = -1;
    },
    key(e) {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') chosen = (chosen + 1) % rows.length;
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') chosen = (chosen + rows.length - 1) % rows.length;
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') activate(chosen);
      else if (e.code === 'KeyT' && keyed('town') >= 0) activate(keyed('town'));
      // A Terror tier's replay (HOR-2527).
      else if (e.code === 'KeyR' && keyed('again') >= 0) activate(keyed('again'));
      else if (e.code === 'Escape' && keyed('menu') >= 0) activate(keyed('menu'));
      else return false;
      return true;
    },
  };
}

/**
 * D2's loading screen: the door to the next area opening frame by frame as the load goes. It runs at least
 * `minimum` seconds so the door is seen; the last frame waits for the load, then holds a moment before the game.
 */
export function loadingScreen(c: Context, work: Promise<unknown>, onDone: () => void, minimum = 0.9): Screen {
  const { surface, manifest } = c;
  const anim = manifest.loading;
  let finished: number | null = null;
  let started = 0;
  let called = false;
  void work.then(
    () => (finished = performance.now()),
    () => (finished = performance.now()),
  );
  return {
    draw(g, t) {
      if (!started) started = performance.now() - t * 1000;
      const last = anim.frames - 1;
      const done = finished !== null && t >= minimum;
      // Up to the second-to-last frame by time; the light floods in once the load is done.
      const frame = done ? last : Math.min(last - 1, Math.floor((t / minimum) * (last - 1)));
      const x = (WIDTH - anim.width) / 2;
      const y = (HEIGHT - anim.height) / 2;
      surface.anim(g, anim, frame, x + anim.originX, y + anim.originY);
      if (done && !called && (performance.now() - Math.max(finished!, started + minimum * 1000)) / 1000 > 0.25) {
        called = true;
        onDone();
      }
    },
  };
}

/** A small link: its text as it reads now, and the tap target's name for tests. */
interface Link {
  label: () => string;
  target: string;
}

/**
 * Small font16 links in a row, centred under a screen's lines (Options' COPY DIAGNOSTICS and REPORT, the death
 * screen's REPORT): grey, gold under the pointer. Drawn every frame; the pointer reads where the last frame put them.
 */
function linkRow(surface: Surface, links: Link[]) {
  const GAP = 28;
  let boxes: { x: number; y: number; width: number; height: number }[] = [];
  let lit = -1;
  const at = (x: number, y: number) => boxes.findIndex((b) => x >= b.x - 8 && x < b.x + b.width + 8 && y >= b.y - 6 && y < b.y + b.height + 6);
  return {
    draw(g: CanvasRenderingContext2D, y: number) {
      const texts = links.map((link, i) => surface.text(link.label(), { font: 'font16', color: surface.color(i === lit ? 'gold' : 'grey') }));
      const total = texts.reduce((sum, text) => sum + text.width, 0) + GAP * (texts.length - 1);
      let x = Math.round(WIDTH / 2 - total / 2);
      boxes = texts.map((text, i) => {
        const box = { x, y: Math.round(y), width: text.width, height: text.height };
        g.drawImage(text, box.x, box.y);
        surface.target(links[i].target, box.x, box.y, box.width, box.height);
        x += text.width + GAP;
        return box;
      });
    },
    /** Lights the link under the pointer; whether there is one. */
    move(x: number, y: number) {
      lit = at(x, y);
      return lit >= 0;
    },
    /** The link at a point, or -1. */
    at,
  };
}
