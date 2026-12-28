// D2's own HUD, panels, skill icons, bitmap fonts and cursor → public/d2/ui.json + ui/*.png
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDc6, type Dc6, type Dc6Frame } from '../src/d2/dc6.ts';
import { CHAR_CLASSES, decodedOrSkip, writePng, type Context, type Palette } from './lib.ts';
import { readStrings } from './tbl.ts';

const UI = 'data\\global\\ui';
/**
 * Exocet itself, as a D2R install ships it (HOR-494): the HTML text's font from the player's own files, where a classic
 * install has only D2's bitmap fonts to trace one from (src/game/webFont.ts). Never hosted (vite.config.ts).
 */
export const D2R_EXOCET = 'data\\hd\\ui\\fonts\\exocetblizzardot-medium.otf';
/**
 * Where D2 keeps its bitmap fonts: latin's, else (HOR-2524) the same font in another of the install's font folders,
 * which hold the same Latin letters (D2R has latin2, kor and chi; Polish, Korean and Chinese add their own to them).
 */
const FONT_FOLDERS = ['data\\local\\font\\latin', 'data\\local\\font\\latin2', 'data\\local\\font\\kor', 'data\\local\\font\\chi'];
const ICON = 48;
const ICON_COLUMNS = 10;

// The 800×600 control panel: [800ctrlpnl7 frame, x]. The two 48px gaps hold the left and right skill buttons.
const CONTROL_PANEL = [
  [0, 0],
  [1, 165],
  [2, 293],
  [3, 421],
  [4, 549],
  [5, 683],
];
const CONTROL_PANEL_HEIGHT = 104;

// Skill icon sheets by skills.txt charclass ('' for the generic ones: attack, throw, scrolls...).
const ICON_SHEETS: Record<string, string> = {
  '': 'Skillicon',
  ama: 'AmSkillicon',
  sor: 'SoSkillicon',
  nec: 'NeSkillicon',
  pal: 'PaSkillicon',
  bar: 'BaSkillicon',
  dru: 'DrSkillicon',
  ass: 'AsSkillicon',
};

// Each class's skill tree panel, SPELLS\skltree_<letter>_back.dc6 by skills.txt charclass: frames 0-3 are the tab strip,
// then one tree per tab with D2's arrows drawn in, SkillPage 1-3 (page 1 is the bottom tab).
const TREE_LETTERS: Record<string, string> = { ama: 'a', sor: 's', nec: 'n', pal: 'p', bar: 'b', dru: 'd', ass: 'i' };

// The tab labels, put together from string.tbl's StrSklTree words the way D2 does, by SkillPage 1-3.
const TREE_LABELS: Record<string, number[][]> = {
  ama: [[10, 11, 4], [8, 9, 4], [6, 7, 4]], // Bow and Crossbow Skills, Passive and Magic Skills, Javelin and Spear Skills
  sor: [[25, 5], [24, 5], [23, 5]], // Fire, Lightning and Cold Spells
  nec: [[19], [17, 18, 5], [16, 5]], // Curses, Poison and Bone Spells, Summoning Spells
  pal: [[15, 4], [14, 13], [12, 13]], // Combat Skills, Offensive Auras, Defensive Auras
  bar: [[15, 4], [21, 22], [20]], // Combat Skills, Combat Masteries, Warcries
  dru: [[26], [27, 28], [29]], // Summoning, Shape Shifting, Elemental
  ass: [[30], [31, 32], [33, 34]], // Traps, Shadow Disciplines, Martial Arts
};

// D2's mini panel (800×600), opened by the arrow button in the control panel's middle socket: its eight buttons'
// string.tbl names, left to right, in minipanelbtn.dc6's normal/pressed pairs (a ninth pair the row doesn't use
// follows them), and the arrow button's own names as it opens and closes the panel.
const MINI_PANEL_STRINGS = ['minipanelchar', 'minipanelinv', 'minipaneltree', 'minipanelparty', 'minipanelautomap', 'minipanelmessage', 'minipanelquest', 'minipanelmenubtn'];

const FONT_NAMES = ['font6', 'font8', 'font16', 'font24', 'font30', 'font42', 'fontexocet10', 'fontformal12'];

// inventory.txt rows for the 800×600 Sorceress, and the slot columns in it.
const INVENTORY_ROW = 'Sorceress2';
// inventory.txt's row for the expansion's 6×8 stash.
const STASH_ROW = 'Big Bank Page 1';
const BODY_LOCS = ['rArm', 'torso', 'lArm', 'head', 'neck', 'rHand', 'lHand', 'belt', 'feet', 'gloves'];

// Pal.PL2 keeps D2's text colours after the base palette and its blend tables, in this order.
const PL2_TEXT_COLORS = 439808;
const TEXT_COLORS = ['white', 'red', 'green', 'blue', 'gold', 'grey', 'black', 'tan', 'orange', 'yellow', 'darkGreen', 'purple'];

type Rect = [x: number, y: number, width: number, height: number];

export interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export function extractUi(ctx: Context) {
  rmSync(join(ctx.out, 'ui'), { recursive: true, force: true });
  const palette = ctx.palette('act1');
  const dc6 = (path: string) => {
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data) : null;
    });
  };
  const save = (file: string, image: Image) => {
    writePng(join(ctx.out, 'ui', file), image.width, image.height, image.rgba);
    return `ui/${file}`;
  };

  const ctrl = dc6(`${UI}\\PANEL\\800ctrlpnl7.dc6`);
  const globes = dc6(`${UI}\\PANEL\\hlthmana.dc6`);
  const glass = dc6(`${UI}\\PANEL\\overlap.dc6`);
  const level = dc6(`${UI}\\PANEL\\level.dc6`);
  const panels = dc6(`${UI}\\PANEL\\invchar6.dc6`);
  const border = dc6(`${UI}\\PANEL\\800BorderFrame.dc6`);
  const hand = dc6(`${UI}\\CURSOR\\ohand.dc6`);
  const button = dc6(`${UI}\\PANEL\\mediumbuttonblank.dc6`);
  // An NPC's store panel and its buttons (buy, sell, repair, cancel...).
  const store = dc6(`${UI}\\PANEL\\buysell.dc6`);
  const storeButtons = dc6(`${UI}\\PANEL\\buysellbtn.dc6`);
  // D2's anvil (HOR-6256): the panel Charsi's Imbue and Larzuk's sockets open beside the inventory, its two squares
  // for buysellbtn.dc6's check and cancel. Charsi's Forge draws on it.
  const anvil = dc6(`${UI}\\MENU\\upgrade.dc6`);
  // The expansion's stash (the 6×8 one D2 1.14 gives every character), a left panel like the store.
  const stash = dc6(`${UI}\\PANEL\\TradeStash.dc6`);
  // The mini panel, its buttons, and the arrow button that opens it (menubutton.dc6: up, then down, each pressed after).
  const miniPanel = dc6(`${UI}\\PANEL\\minipanel.dc6`);
  const miniButtons = dc6(`${UI}\\PANEL\\minipanelbtn.dc6`);
  const menuButton = dc6(`${UI}\\PANEL\\menubutton.dc6`);
  if (!ctrl || !globes || !glass || !level || !panels || !border || !hand || !button) {
    console.warn('skip ui: panel art not found');
    return;
  }

  const controlPanel = blank(800, CONTROL_PANEL_HEIGHT);
  for (const [frame, x] of CONTROL_PANEL) {
    const f = ctrl.frames[0][frame];
    blit(controlPanel, f, x, CONTROL_PANEL_HEIGHT - f.height, palette);
  }

  const cursor = frameImage(hand.frames[0][0], palette);
  const cursorFrame = hand.frames[0][0];

  const manifest = {
    controlPanel: save('ctrlpnl.png', controlPanel),
    life: save('life.png', frameImage(globes.frames[0][0], palette)),
    mana: save('mana.png', frameImage(globes.frames[0][1], palette)),
    // The red globe's poisoned twin, which D2 fills while the hero is poisoned (HOR-3832).
    lifePoison: globes.frames[0][2] ? save('life-poison.png', frameImage(globes.frames[0][2], palette)) : null,
    lifeGlass: save('life-glass.png', frameImage(glass.frames[0][0], palette)),
    manaGlass: save('mana-glass.png', frameImage(glass.frames[0][1], palette)),
    levelButton: level.frames[0].map((f, i) => save(`level-${i}.png`, frameImage(f, palette))),
    statsPanel: save('stats.png', tiles(panels.frames[0].slice(0, 4), palette)),
    inventoryPanel: save('inventory.png', tiles(panels.frames[0].slice(4, 8), palette)),
    classTrees: classTrees(ctx, dc6, save, palette),
    borderLeft: save('border-left.png', borderImage(border.frames[0].slice(0, 5), palette)),
    borderRight: save('border-right.png', borderImage(border.frames[0].slice(5, 10), palette, true)),
    button: button.frames[0].map((f, i) => save(`button-${i}.png`, frameImage(f, palette))),
    storePanel: store ? save('store.png', tiles(store.frames[0].slice(0, 4), palette)) : null,
    storeButtons: storeButtons ? storeButtons.frames[0].map((f, i) => save(`storebtn-${i}.png`, frameImage(f, palette))) : [],
    anvilPanel: anvil ? save('anvil.png', frameImage(anvil.frames[0][0], palette)) : null,
    stashPanel: stash ? save('stash.png', tiles(stash.frames[0].slice(0, 4), palette)) : null,
    stash: stashLayout(ctx),
    miniPanel:
      miniPanel && miniButtons && menuButton
        ? miniPanelArt(ctx, miniPanel, miniButtons, menuButton, save, palette)
        : null,
    cursor: save('cursor.png', cursor),
    cursor2x: save('cursor-2x.png', upscale(cursor, 2)),
    cursor4x: save('cursor-4x.png', upscale(cursor, 4)),
    cursorHotspot: [-cursorFrame.offsetX, cursorFrame.height - cursorFrame.offsetY],
    inventory: inventoryLayout(ctx),
    skillIcons: skillIcons(ctx, dc6, save, palette),
    itemIcons: itemIcons(dc6, save, palette),
    ...fonts(ctx, dc6, save, palette),
    textColors: textColors(ctx),
    exocet: exocet(ctx),
  };
  ctx.writeManifest('ui', manifest);
  console.log('ui: %d skill icons, %d fonts', Object.keys(manifest.skillIcons.skills).length, Object.keys(manifest.fonts).length);
  // The fonts it couldn't read, said: D2's menus draw with them (HOR-2524), and the game says why when they're missing.
  for (const [name, why] of Object.entries(manifest.fontsMissing ?? {})) console.warn(`ui: no ${name}: ${why}`);
}

/** D2R's Exocet into fonts/exocet.otf, when the install has it; its path, or null. */
function exocet(ctx: Context) {
  rmSync(join(ctx.out, 'fonts', 'exocet.otf'), { force: true });
  const font = ctx.archives.read(D2R_EXOCET);
  if (!font) return null;
  mkdirSync(join(ctx.out, 'fonts'), { recursive: true });
  writeFileSync(join(ctx.out, 'fonts', 'exocet.otf'), font);
  return 'fonts/exocet.otf';
}

/** Every class's skill tree panel: the tab strip, the three trees and their tab labels, by class id (sorceress...). */
function classTrees(ctx: Context, dc6: (path: string) => Dc6 | null, save: (file: string, image: Image) => string, palette: Palette) {
  const strings = readStrings(ctx.archives);
  const trees: Record<string, { tabs: string; pages: string[]; labels: string[] }> = {};
  for (const [charclass, letter] of Object.entries(TREE_LETTERS)) {
    const sheet = dc6(`${UI}\\SPELLS\\skltree_${letter}_back.dc6`);
    if (!sheet || sheet.frames[0].length < 16) continue;
    const frames = sheet.frames[0];
    trees[CHAR_CLASSES[charclass]] = {
      tabs: save(`skilltabs-${charclass}.png`, tiles(frames.slice(0, 4), palette)),
      pages: [1, 2, 3].map((page) => save(`skilltree-${charclass}-${page}.png`, tiles(frames.slice(page * 4, page * 4 + 4), palette))),
      labels: TREE_LABELS[charclass].map((keys) => keys.map((n) => strings.get(`StrSklTree${n}`) ?? '').join('\n')),
    };
  }
  return trees;
}

/** D2's mini panel, its buttons by the row's order in normal/pressed pairs, its arrow button, and their names. */
function miniPanelArt(ctx: Context, panel: Dc6, buttons: Dc6, toggle: Dc6, save: (file: string, image: Image) => string, palette: Palette) {
  const strings = readStrings(ctx.archives);
  return {
    panel: save('minipanel.png', frameImage(panel.frames[0][0], palette)),
    buttons: buttons.frames[0].slice(0, MINI_PANEL_STRINGS.length * 2).map((f, i) => save(`minipanelbtn-${i}.png`, frameImage(f, palette))),
    toggle: toggle.frames[0].map((f, i) => save(`menubutton-${i}.png`, frameImage(f, palette))),
    labels: MINI_PANEL_STRINGS.map((key) => strings.get(key) ?? ''),
    open: strings.get('panelmini') ?? 'Open Mini Panel',
    close: strings.get('panelcmini') ?? 'Close Mini Panel',
  };
}

/** Panel slots and the grid, relative to the panel's top-left, from inventory.txt. */
function inventoryLayout(ctx: Context) {
  const row = ctx.readTable('data\\global\\excel\\inventory.txt').find((r) => r.class === INVENTORY_ROW);
  if (!row) return null;
  const n = (key: string) => Number(row[key]);
  const left = n('invLeft');
  const top = n('invTop');
  const slots: Record<string, Rect> = {};
  for (const loc of BODY_LOCS) slots[loc] = [n(`${loc}Left`) - left, n(`${loc}Top`) - top, n(`${loc}Width`), n(`${loc}Height`)];
  return {
    panel: [left, top] as [number, number],
    grid: { x: n('gridLeft') - left, y: n('gridTop') - top, columns: n('gridX'), rows: n('gridY'), cell: n('gridBoxWidth') },
    slots,
  };
}

/**
 * The stash's grid, relative to its panel's top-left, from inventory.txt's 640×480 "Big Bank Page 1" (its panel at the
 * screen's corner, so its grid numbers are the panel's own; the 800×600 row's invTop is off).
 */
function stashLayout(ctx: Context) {
  const row = ctx.readTable('data\\global\\excel\\inventory.txt').find((r) => r.class === STASH_ROW);
  if (!row) return null;
  const n = (key: string) => Number(row[key]);
  return { grid: { x: n('gridLeft') - n('invLeft'), y: n('gridTop'), columns: n('gridX'), rows: n('gridY'), cell: n('gridBoxWidth') } };
}

/** Every class's icon sheet, plus each skill's frame and skill-tree position from skills.txt and skilldesc.txt. */
function skillIcons(ctx: Context, dc6: (path: string) => Dc6 | null, save: (file: string, image: Image) => string, palette: Palette) {
  const sheets: Record<string, { file: string; columns: number; count: number }> = {};
  for (const [charclass, name] of Object.entries(ICON_SHEETS)) {
    const sheet = dc6(`${UI}\\SPELLS\\${name}.dc6`);
    if (!sheet) continue;
    const frames = sheet.frames[0];
    const image = blank(ICON * ICON_COLUMNS, ICON * Math.ceil(frames.length / ICON_COLUMNS));
    frames.forEach((f, i) => blit(image, f, (i % ICON_COLUMNS) * ICON, Math.floor(i / ICON_COLUMNS) * ICON, palette));
    sheets[charclass || 'generic'] = { file: save(`skillicons-${charclass || 'generic'}.png`, image), columns: ICON_COLUMNS, count: frames.length };
  }

  const descs = new Map(ctx.readTable('data\\global\\excel\\skilldesc.txt').map((r) => [r.skilldesc, r]));
  const skills: Record<string, { sheet: string; frame: number; page: number; row: number; column: number }> = {};
  for (const skill of ctx.readTable('data\\global\\excel\\skills.txt')) {
    const desc = descs.get(skill.skilldesc);
    const sheet = skill.charclass || 'generic';
    if (!desc || !desc.IconCel || !sheets[sheet] || skills[skill.skill]) continue;
    skills[skill.skill] = {
      sheet,
      frame: Number(desc.IconCel),
      page: Number(desc.SkillPage) || 0,
      row: Number(desc.SkillRow) || 0,
      column: Number(desc.SkillColumn) || 0,
    };
  }
  return { size: ICON, sheets, skills };
}

/**
 * Inventory art for the level-up screen's fallback choices, and for the shared passives outside the Sorceress's
 * tree: a Small Charm (Vitality), an Amulet (Faster Cast Rate), Boots (Faster Run/Walk), a Ring (Replenish Life) and
 * Leather Gloves (Telekinesis). And Akara's potions (HOR-3298), by misc.txt's invfile: her Healing Potion's three
 * grades (hp3, hp4, hp5), the Antidote Potion (yps, whose picture is invnps) and the Thawing Potion (wms, invyps).
 */
function itemIcons(dc6: (path: string) => Dc6 | null, save: (file: string, image: Image) => string, palette: Palette) {
  const icons: Record<string, string> = {};
  const wanted: Record<string, string[]> = {
    potion: ['invvpl', 'invvps'],
    gold: ['invgld'],
    charm: ['invch1'],
    amulet: ['invamu1'],
    boots: ['invlbt'],
    ring: ['invrin1'],
    gloves: ['invlgl'],
    healing: ['invhp3'],
    greaterHealing: ['invhp4'],
    superHealing: ['invhp5'],
    antidote: ['invnps'],
    thawing: ['invyps'],
  };
  for (const [name, files] of Object.entries(wanted)) {
    for (const file of files) {
      const sheet = dc6(`data\\global\\items\\${file}.dc6`);
      if (!sheet) continue;
      icons[name] = save(`${name}.png`, frameImage(sheet.frames[0].at(-1)!, palette));
      break;
    }
  }
  return icons;
}

/**
 * Each font as a 16×16 grid of glyph cells by character code, with advances from the font's .tbl. `peak` is the
 * brightest glyph pixel, so the game can tint the grey fonts into D2's text colours.
 */
function fonts(ctx: Context, dc6: (path: string) => Dc6 | null, save: (file: string, image: Image) => string, palette: Palette) {
  const out: Record<string, { file: string; cellWidth: number; cellHeight: number; top: number; height: number; peak: number; advance: number[] }> = {};
  const missing: Record<string, string> = {};
  for (const name of FONT_NAMES) {
    const found = fontIn(ctx, dc6, name);
    if (typeof found === 'string') {
      missing[name] = found;
      continue;
    }
    const { sheet, tbl } = found;
    const frames = sheet.frames[0];
    const glyphs = new Map<number, { frame: Dc6Frame; advance: number }>();
    const view = new DataView(tbl.buffer, tbl.byteOffset, tbl.byteLength);
    // A 12-byte header, then 14 bytes per character: code, advance at +3, DC6 frame at +8.
    for (let i = 12; i + 14 <= tbl.length; i += 14) {
      const code = view.getUint16(i, true);
      const frame = frames[view.getUint16(i + 8, true)];
      if (code < 256 && frame) glyphs.set(code, { frame, advance: tbl[i + 3] });
    }
    const cellWidth = Math.max(...[...glyphs.values()].map((g) => g.frame.width));
    const cellHeight = Math.max(...[...glyphs.values()].map((g) => g.frame.height));
    const atlas = blank(cellWidth * 16, cellHeight * 16);
    // Glyphs share a baseline at the bottom of their frames; track the inked rows to trim the line.
    let top = cellHeight;
    let bottom = 0;
    let peak = 0;
    const advance = new Array<number>(256).fill(0);
    for (const [code, { frame, advance: width }] of glyphs) {
      advance[code] = width;
      const y0 = cellHeight - frame.height;
      blit(atlas, frame, (code % 16) * cellWidth, Math.floor(code / 16) * cellHeight + y0, palette);
      frame.pixels.forEach((index, j) => {
        if (!index) return;
        const y = y0 + Math.floor(j / frame.width);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
        peak = Math.max(peak, ...palette[index].slice(0, 3));
      });
    }
    out[name] = { file: save(`font-${name}.png`, atlas), cellWidth, cellHeight, top, height: bottom - top, peak, advance };
  }
  return { fonts: out, ...(Object.keys(missing).length ? { fontsMissing: missing } : {}) };
}

/**
 * Font `name`'s sheet and table from the first of FONT_FOLDERS that has both; or why latin's doesn't read (HOR-2524).
 */
function fontIn(ctx: Context, dc6: (path: string) => Dc6 | null, name: string): { sheet: Dc6; tbl: Uint8Array } | string {
  for (const folder of FONT_FOLDERS) {
    const sheet = dc6(`${folder}\\${name}.dc6`);
    const tbl = ctx.archives.read(`${folder}\\${name}.tbl`);
    if (sheet && tbl && String.fromCharCode(...tbl.subarray(0, 4)) === 'Woo!') return { sheet, tbl };
  }
  const [latin] = FONT_FOLDERS;
  const why = (file: string) => {
    const path = `${latin}\\${file}`;
    if (ctx.archives.read(path)) return file.endsWith('.tbl') ? `${file} isn't a font table` : null;
    return `no ${file}`;
  };
  return [why(`${name}.dc6`), why(`${name}.tbl`)].filter(Boolean).join(', ') || `${name} doesn't read`;
}

/** D2's text colours, as RGB, from the act palette's Pal.PL2. */
function textColors(ctx: Context) {
  const pl2 = ctx.archives.read('data\\global\\palette\\act1\\pal.pl2');
  if (!pl2 || pl2.length < PL2_TEXT_COLORS + TEXT_COLORS.length * 3) return null;
  return Object.fromEntries(TEXT_COLORS.map((name, i) => [name, [...pl2.subarray(PL2_TEXT_COLORS + i * 3, PL2_TEXT_COLORS + i * 3 + 3)]]));
}

function blank(width: number, height: number): Image {
  return { width, height, rgba: new Uint8Array(width * height * 4) };
}

function blit(image: Image, frame: Dc6Frame, x: number, y: number, palette: Palette) {
  for (let j = 0; j < frame.pixels.length; j++) {
    const index = frame.pixels[j];
    if (!index) continue;
    const px = x + (j % frame.width);
    const py = y + Math.floor(j / frame.width);
    if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
    image.rgba.set(palette[index], (py * image.width + px) * 4);
  }
}

export function frameImage(frame: Dc6Frame, palette: Palette) {
  const image = blank(frame.width, frame.height);
  blit(image, frame, 0, 0, palette);
  return image;
}

/** Stitches a 320×432 panel from its four tiles: 256 + 64 wide, 256 + 176 tall. */
export function tiles(frames: Dc6Frame[], palette: Palette) {
  const [topLeft, topRight, bottomLeft, bottomRight] = frames;
  const image = blank(topLeft.width + topRight.width, topLeft.height + bottomLeft.height);
  blit(image, topLeft, 0, 0, palette);
  blit(image, topRight, topLeft.width, 0, palette);
  blit(image, bottomLeft, 0, topLeft.height, palette);
  blit(image, bottomRight, bottomLeft.width, topLeft.height, palette);
  return image;
}

/**
 * The 800×600 frame around an open side panel: an outer corner, the top bar, the outer bar and the bottom bar. The
 * left frame lists its pieces from the screen edge inwards, the right one from the middle of the screen outwards.
 */
function borderImage(frames: Dc6Frame[], palette: Palette, right = false) {
  const [corner, top, side, bottom, bottomEnd] = right
    ? [frames[1], frames[0], frames[2], frames[3], frames[4]]
    : frames;
  const width = Math.max(corner.width + top.width, bottom.width + bottomEnd.width);
  const height = corner.height + side.height + bottom.height;
  const image = blank(width, height);
  const x = (inner: number, w: number) => (right ? width - inner - w : inner);
  blit(image, corner, x(0, corner.width), 0, palette);
  blit(image, top, x(corner.width, top.width), 0, palette);
  blit(image, side, x(0, side.width), corner.height, palette);
  blit(image, bottom, x(0, bottom.width), corner.height + side.height, palette);
  blit(image, bottomEnd, x(bottom.width, bottomEnd.width), corner.height + side.height, palette);
  return image;
}

function upscale(image: Image, factor: number): Image {
  const out = blank(image.width * factor, image.height * factor);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const from = (Math.floor(y / factor) * image.width + Math.floor(x / factor)) * 4;
      out.rgba.set(image.rgba.subarray(from, from + 4), (y * out.width + x) * 4);
    }
  }
  return out;
}
