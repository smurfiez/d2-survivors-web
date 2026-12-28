// D2's front end: the title and main-menu screens with the burning logo, the campfire hero select with every
// class's D2Launch animations, the loading screen, buttons and options widgets, the credits backdrop, the
// hero-select sounds and the title music → public/d2/frontend.json + frontend/**
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { decodeDc6, type Dc6, type Dc6Frame } from '../src/d2/dc6.ts';
import type { FrontendAnim, FrontendHero, FrontendManifest } from '../src/game/frontend/manifest.ts';
import { writeAudio } from './encode.ts';
import { dc6Sheet, decodedOrSkip, writePng, type Context, type Palette } from './lib.ts';
import { decodeWav } from './wav.ts';

const FRONTEND = 'data\\global\\ui\\FrontEnd';
// D2 animates at 25 frames a second; the front end's walks and fires play at that rate.
const D2_FPS = 25;
// Widest sheet we write; frames wrap onto more rows past it.
const MAX_SHEET_WIDTH = 4096;

// The palettes D2Launch draws each screen with, checked against the original by eye: the LoD screens in Sky,
// the campfire scene and its heroes in FeChar, the loading door in Loading, buttons and widgets in Units.
const SKY = 'sky';
const CAMPFIRE = 'fechar';
const UNITS = 'units';
const LOADING = 'loading';

// The logo's draw point on the 800×600 screen: dark letters first, then both fire halves added over them.
const LOGO = { x: 400, y: 120 };
// Where LoD's title and menu backdrops paint their "Expansion Set / Lord of Destruction" subtitle.
const SUBTITLE = { x: 232, y: 176, width: 340, height: 60 };
const LOGO_LAYERS: [file: string, blend?: 'add'][] = [
  ['D2logoBlackLeft'],
  ['D2logoBlackRight'],
  ['D2logoFireLeft', 'add'],
  ['D2logoFireRight', 'add'],
];
const CAMPFIRE_AT = { x: 380, y: 335 };

/**
 * Each class's file prefix under FrontEnd\<class>\ and its draw point around the fire, in LoD's left-to-right
 * order. `overlay` is how its *s.dc6 layers draw: the Sorceress's lightning and the Necromancer's spirit fire glow
 * (additive), the others are weapons drawn over the body. Idle and picked-pose loops are in seconds, matched by eye
 * to the original; the walks play at D2's 25 fps.
 */
const HEROES: Record<string, { prefix: string; x: number; y: number; overlay: 'add' | 'normal'; idle: number; selected: number }> = {
  amazon: { prefix: 'AM', x: 100, y: 339, overlay: 'normal', idle: 1.3, selected: 1.35 },
  assassin: { prefix: 'AS', x: 231, y: 365, overlay: 'normal', idle: 1.5, selected: 2.5 },
  necromancer: { prefix: 'NE', x: 300, y: 335, overlay: 'add', idle: 1.2, selected: 1.2 },
  barbarian: { prefix: 'BA', x: 400, y: 330, overlay: 'normal', idle: 2.5, selected: 1 },
  paladin: { prefix: 'PA', x: 521, y: 338, overlay: 'normal', idle: 2.5, selected: 0.65 },
  sorceress: { prefix: 'SO', x: 626, y: 352, overlay: 'add', idle: 2.5, selected: 0.45 },
  druid: { prefix: 'DZ', x: 720, y: 370, overlay: 'normal', idle: 1.5, selected: 1.5 },
};

// D2Launch's strings by table position (the keys are all "x"): the screen title and each class's description.
const HEADING = { table: 'string', index: 5127 };
const DESCRIPTIONS: Record<string, { table: string; index: number }> = {
  amazon: { table: 'string', index: 5128 },
  necromancer: { table: 'string', index: 5129 },
  barbarian: { table: 'string', index: 5130 },
  sorceress: { table: 'string', index: 5131 },
  paladin: { table: 'string', index: 5132 },
  druid: { table: 'expansionstring', index: 2518 },
  assassin: { table: 'expansionstring', index: 2519 },
};

// The LoD title theme; D2 hardcodes it rather than listing it in sounds.txt.
const TITLE_MUSIC = 'data\\global\\music\\introedit.wav';
// sounds.txt gives the game's music 110 of 255; the title track plays at the same level.
const MUSIC_VOLUME = 110 / 255;

interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

export function extractFrontend(ctx: Context) {
  const root = join(ctx.out, 'frontend');
  rmSync(root, { recursive: true, force: true });
  const dc6 = (path: string): Dc6 | null => {
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data) : null;
    });
  };
  const save = (file: string, image: Image) => {
    writePng(join(root, file), image.width, image.height, image.rgba);
    return `frontend/${file}`;
  };
  /** A whole DC6 as a grid sheet; null when the file is missing. */
  const anim = (path: string, file: string, palette: string, fps: number, blend?: 'add'): FrontendAnim | null => {
    const sheet = dc6(path);
    return sheet ? writeAnim(root, file, sheet, ctx.palette(palette), fps, blend) : null;
  };
  const screen = (path: string, palette: string, file: string, edit?: (image: Image) => void) => {
    const sheet = dc6(path);
    if (!sheet) return null;
    const image = tiled(sheet.frames[0], ctx.palette(palette));
    edit?.(image);
    return save(file, image);
  };

  const title = screen(`${FRONTEND}\\trademarkscreenEXP.dc6`, SKY, 'title.png', eraseSubtitle);
  const menu = screen(`${FRONTEND}\\gameselectscreenEXP.dc6`, SKY, 'menu.png', eraseSubtitle);
  const credits = screen('data\\global\\ui\\CharSelect\\creditsbckgexpand.dc6', SKY, 'credits.png');
  const campfireScene = screen(`${FRONTEND}\\charactercreationscreenEXP.dc6`, CAMPFIRE, 'heroselect.png');
  const logo = LOGO_LAYERS.map(([name, blend]) => anim(`${FRONTEND}\\${name}.dc6`, `logo-${name.toLowerCase()}.png`, UNITS, D2_FPS, blend));
  const fire = anim(`${FRONTEND}\\fire.dc6`, 'campfire.png', CAMPFIRE, D2_FPS, 'add');
  const loading = anim('data\\global\\ui\\Loading\\loadingscreen.dc6', 'loading.png', LOADING, D2_FPS);
  const wide = dc6(`${FRONTEND}\\WideButtonBlank.dc6`);
  const medium = dc6(`${FRONTEND}\\MediumButtonBlank.dc6`);
  const bar = dc6('data\\global\\ui\\WIDGETS\\optbar.dc6');
  const skull = dc6('data\\global\\ui\\WIDGETS\\optskull.dc6');
  const pentagram = anim('data\\global\\ui\\CURSOR\\pentspin.dc6', 'pentspin.png', UNITS, 20);
  // The Normal / Nightmare / Hell popup's panel, two frames side by side.
  const popup = dc6(`${FRONTEND}\\PopUp_340x224.dc6`);
  if (!title || !menu || !credits || !campfireScene || !fire || !loading || !wide || !medium || !bar || !skull || !pentagram || logo.some((l) => !l)) {
    console.warn('skip frontend: FrontEnd art not found (needs the LoD expansion files)');
    return;
  }

  const units = ctx.palette(UNITS);
  const strings = (table: string) => stringTable(ctx, table);
  const heading = strings(HEADING.table)[HEADING.index];
  // Positions shift between patches; only trust them if the title lands where 1.14 has it.
  const trusted = heading === 'Select Hero Class';

  const heroes: Record<string, FrontendHero> = {};
  for (const [id, spec] of Object.entries(HEROES)) {
    const path = (mode: string) => `${FRONTEND}\\${id}\\${spec.prefix}${mode}.dc6`;
    const file = (mode: string) => `heroes/${id}-${mode.toLowerCase()}.png`;
    const loop = (seconds: number) => (frames: number) => Math.min(D2_FPS, frames / seconds);
    const sheet = (mode: string, fps: number | ((frames: number) => number), blend?: 'add') => {
      const art = dc6(path(mode));
      if (!art) return undefined;
      const rate = typeof fps === 'number' ? fps : fps(art.framesPerDirection);
      return writeAnim(root, file(mode), art, ctx.palette(CAMPFIRE), rate, blend);
    };
    const overlayBlend = spec.overlay === 'add' ? 'add' : undefined;
    const idle = sheet('NU1', loop(spec.idle));
    const hover = sheet('NU2', loop(spec.idle));
    const forward = sheet('FW', D2_FPS);
    const selected = sheet('NU3', loop(spec.selected));
    const back = sheet('BW', D2_FPS);
    const idleArt = dc6(path('NU1'));
    if (!idle || !hover || !forward || !selected || !back || !idleArt) {
      console.warn(`frontend: no hero-select art for ${id}`);
      continue;
    }
    const description = trusted ? strings(DESCRIPTIONS[id].table)[DESCRIPTIONS[id].index] : undefined;
    heroes[id] = {
      x: spec.x,
      y: spec.y,
      idle,
      hover,
      forward,
      forwardOverlay: sheet('FWs', D2_FPS, overlayBlend),
      selected,
      selectedOverlay: sheet('NU3s', loop(spec.selected), overlayBlend),
      back,
      backOverlay: sheet('BWs', D2_FPS, overlayBlend),
      hit: hitBox(idleArt.frames[0][0], spec.x, spec.y),
      ...(description ? { description } : {}),
    };
  }

  const manifest: FrontendManifest = {
    title,
    menu,
    credits,
    logo: { ...LOGO, layers: logo as FrontendAnim[] },
    heroSelect: {
      background: campfireScene,
      fire: { ...fire, ...CAMPFIRE_AT },
      heroes,
      ...(trusted ? { heading } : {}),
    },
    loading,
    buttons: {
      wide: [save('button-wide.png', row(wide.frames[0].slice(0, 2), units)), save('button-wide-down.png', row(wide.frames[0].slice(2, 4), units))],
      medium: [save('button-medium.png', row([medium.frames[0][0]], units)), save('button-medium-down.png', row([medium.frames[0][1]], units))],
    },
    options: {
      bar: save('optbar.png', row(bar.frames[0], units)),
      skull: save('optskull.png', row(skull.frames[0], units)),
      pentagram,
    },
    ...(popup ? { popup: save('popup.png', row(popup.frames[0], units)) } : {}),
    audio: frontendAudio(ctx, root),
  };
  ctx.writeManifest('frontend', manifest);
  console.log(
    'frontend: %d heroes, %d sounds, %s',
    Object.keys(heroes).length,
    Object.keys(manifest.audio.sounds).length,
    manifest.audio.music.title ? 'title music' : 'no title music',
  );
}

/** Each class's select and deselect sound (cursor\intro\) and the title music, as AAC (encode.ts). */
function frontendAudio(ctx: Context, root: string): FrontendManifest['audio'] {
  const audio: FrontendManifest['audio'] = { sounds: {}, music: {} };
  /** Writes `from` as `base` plus the encoder's extension; returns its path under public/d2. */
  const write = (from: string, base: string, kind: 'music' | 'sound') => {
    // D2R's are FLAC, decoded as they're read: one that doesn't decode is left out (HOR-3089).
    const data = decodedOrSkip(from, () => ctx.archives.read(from));
    if (!data) return null;
    try {
      mkdirSync(dirname(join(root, base)), { recursive: true });
      return `frontend/${base}.${writeAudio(decodeWav(data), join(root, base), kind)}`;
    } catch (e) {
      console.warn(`frontend: skip ${from}: ${(e as Error).message}`);
      return null;
    }
  };
  for (const id of Object.keys(HEROES)) {
    for (const action of ['select', 'deselect']) {
      const file = write(`data\\global\\sfx\\cursor\\intro\\${id} ${action}.wav`, `sounds/${id}-${action}`, 'sound');
      if (file) audio.sounds[`${action}.${id}`] = { volume: 1, variants: [{ file }] };
    }
  }
  const title = write(TITLE_MUSIC, 'title', 'music');
  if (title) audio.music.title = { file: title, volume: MUSIC_VOLUME };
  return audio;
}

/** A DC6 as a grid sheet over its frames' shared box, with its draw point. */
function writeAnim(root: string, file: string, dc6: Dc6, palette: Palette, fps: number, blend?: 'add'): FrontendAnim {
  const sheet = dc6Sheet(dc6);
  const { box } = sheet;
  const frames = sheet.frames.flat();
  const columns = Math.max(1, Math.min(frames.length, Math.floor(MAX_SHEET_WIDTH / box.width)));
  const rows = Math.ceil(frames.length / columns);
  const image = blank(columns * box.width, rows * box.height);
  frames.forEach((pixels, i) => {
    const x0 = (i % columns) * box.width;
    const y0 = Math.floor(i / columns) * box.height;
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const index = pixels[x + y * box.width];
        if (index) image.rgba.set(palette[index], ((y0 + y) * image.width + x0 + x) * 4);
      }
    }
  });
  writePng(join(root, file), image.width, image.height, image.rgba);
  return {
    file: `frontend/${file}`,
    frames: frames.length,
    columns,
    width: box.width,
    height: box.height,
    originX: -box.left,
    originY: -box.top,
    fps: Math.round(fps * 100) / 100,
    ...(blend ? { blend } : {}),
  };
}

/**
 * Where a hero is picked: the columns of its idle frame that are mostly body (at least a tenth of the frame tall),
 * so a spear or staff sticking out doesn't steal the click from a neighbour.
 */
function hitBox(frame: Dc6Frame, x: number, y: number): [number, number, number, number] {
  const counts = new Array<number>(frame.width).fill(0);
  let top = frame.height;
  for (let j = 0; j < frame.pixels.length; j++) {
    if (!frame.pixels[j]) continue;
    counts[j % frame.width]++;
    top = Math.min(top, Math.floor(j / frame.width));
  }
  const solid = counts.map((n) => n >= frame.height / 10);
  const left = Math.max(0, solid.indexOf(true));
  const right = solid.lastIndexOf(true) + 1 || frame.width;
  return [x + frame.box.left + left, y + frame.box.top + top, right - left, frame.height - top];
}

/** A screen stored as tiles (256×256, the last column 32 wide, the last row 88 tall): rows until 800 wide. */
function tiled(frames: Dc6Frame[], palette: Palette) {
  const width = 800;
  const height = 600;
  const image = blank(width, height);
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const frame of frames) {
    if (x >= width) {
      x = 0;
      y += rowHeight;
    }
    blit(image, frame, x, y, palette);
    x += frame.width;
    rowHeight = frame.height;
  }
  return image;
}

/**
 * LoD paints "Expansion Set / Lord of Destruction" under the logo into its title and menu backdrops. The game
 * draws its own subtitle there (frontend/screens.ts), so the painted letters and their dark outlines come out and
 * the sky behind them is grown back in from the surrounding pixels.
 */
function eraseSubtitle(image: Image) {
  const { x: left, y: top, width, height } = SUBTITLE;
  const at = (x: number, y: number) => ((top + y) * image.width + left + x) * 4;
  // The letters glow gold to deep red against grey sky and snow; 2 px around them takes their outline too.
  const letter = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = image.rgba.subarray(at(x, y), at(x, y) + 3);
      if (r > 24 && r >= g && r > b + 12) letter[y * width + x] = 1;
    }
  }
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!letter[y * width + x]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx > 0 && ny > 0 && nx < width - 1 && ny < height - 1) hole[ny * width + nx] = 1;
        }
      }
    }
  }
  // Fill the hole from its edge inwards, each pixel the average of its known neighbours, with a little grain.
  let random = 1;
  const grain = () => ((random = (random * 16807) % 2147483647) / 2147483647 - 0.5) * 6;
  for (let left = hole.reduce((n, h) => n + h, 0); left > 0; ) {
    const filled: number[] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (!hole[y * width + x]) continue;
        const sum = [0, 0, 0];
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (hole[(y + dy) * width + x + dx]) continue;
            const i = at(x + dx, y + dy);
            for (let k = 0; k < 3; k++) sum[k] += image.rgba[i + k];
            n++;
          }
        }
        if (!n) continue;
        const i = at(x, y);
        const noise = grain();
        for (let k = 0; k < 3; k++) image.rgba[i + k] = Math.max(0, Math.min(255, Math.round(sum[k] / n + noise)));
        filled.push(y * width + x);
      }
    }
    if (!filled.length) break;
    for (const f of filled) hole[f] = 0;
    left -= filled.length;
  }
}

/** Frames side by side: a button's left and right halves, the slider bar's two pieces. */
function row(frames: Dc6Frame[], palette: Palette) {
  const image = blank(
    frames.reduce((w, f) => w + f.width, 0),
    Math.max(...frames.map((f) => f.height)),
  );
  let x = 0;
  for (const frame of frames) {
    blit(image, frame, x, 0, palette);
    x += frame.width;
  }
  return image;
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

/** A string table's values in table order (D2Launch looks its strings up by position; their keys are all "x"). */
function stringTable(ctx: Context, name: string): string[] {
  const data = ctx.archives.read(`data\\local\\lng\\eng\\${name}.tbl`);
  if (!data) return [];
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint16(2, true);
  const nodes = 21 + count * 2;
  const text = (at: number) => {
    let end = at;
    while (end < data.length && data[end] !== 0) end++;
    return new TextDecoder('latin1').decode(data.subarray(at, end));
  };
  // A uint16 per string pointing at its 17-byte hash node, whose value offset is at +11.
  return Array.from({ length: count }, (_, i) => text(view.getUint32(nodes + view.getUint16(21 + i * 2, true) * 17 + 11, true)));
}
