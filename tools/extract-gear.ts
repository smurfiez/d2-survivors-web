// Every player class as D2 draws it: one layer per body part and piece of gear (HD, TR, LG, RA, LA, RH, LH, SH,
// S1-S8), each in every look the game's items map to, so the in-world hero wears what's equipped.
//   public/d2/gear.json            palette, colour maps, and each game item's look (armor.txt / weapons.txt)
//   public/d2/gear/<class>.json    the class's animations (COF layers and per-frame draw order) and its layer sheets
//   public/d2/sprites/gear/<class>/<layer>-<variant>-<mode>-<weapon class>.bin   one layer sheet (format below)
// Sheets keep D2's palette indices rather than colours, so the game recolours gear (unique and magic tints) as it loads.
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCof } from '../src/d2/cof.ts';
import { decodeDcc } from '../src/d2/dcc.ts';
import { CLASSES, type Loadout } from './extract-classes.ts';
import { COLOR_MAPS } from './extract-items.ts';
import { BASES, UNIQUES } from './item-codes.ts';
import { animFps, column, decodedOrSkip, readAnimData, type AnimRecord, type Context } from './lib.ts';
import { FAST, FAST_LEVEL } from './png.ts';
import { writeDeflatedFile } from './png-workers.ts';

// The modes the game plays: idle, run, cast and death, the attacks, throws, kicks and specials class skills use, the
// block and the get-hit (GH, a flinch played over the run: combat.ts hitRecovery). Walking and town modes never show.
const MODES = ['NU', 'RN', 'SC', 'DT', 'A1', 'A2', 'TH', 'KK', 'S1', 'S2', 'S3', 'S4', 'BL', 'GH'];
const ARMOR_LAYERS = ['TR', 'LG', 'RA', 'LA', 'S1', 'S2'];
// armor.txt's per-component columns, in ARMOR_LAYERS order: 0 lit, 1 medium, 2 heavy.
const ARMOR_COLUMNS = ['Torso', 'Legs', 'rArm', 'lArm', 'rSPad', 'lSPad'];
const ARMOR_VARIANTS = ['LIT', 'MED', 'HVY'];
/**
 * armor.txt / weapons.txt `component`: the layer an item draws on (helms 0 HD, body 1 TR, weapons 5 RH or 6 LH,
 * shields 7 SH, the Necromancer's voodoo heads 10 S3, in place of his shrunken head).
 */
const ITEM_LAYERS: Record<string, string> = { 0: 'HD', 1: 'TR', 5: 'RH', 6: 'LH', 7: 'SH', 10: 'S3' };
/**
 * Every weapon class D2 draws a class holding that a weapon the game drops calls for (weapons.txt wclass and
 * 2handedwclass): a sword, axe, mace, wand or scepter (1HS), a two-handed sword (2HS), a dagger, javelin or throwing
 * knife (1HT), a spear or polearm (2HT), a staff (STF), a bow (BOW) and a crossbow (XBW). Any class equips any of them,
 * as in D2, and D2 draws each on its own layers. Beyond its starting loadouts (extract-classes.ts) a class had only the
 * weapon classes its drops favour (src/game/items.ts WIELDS), and one it couldn't draw was drawn as its starting
 * weapon: a Necromancer's bow or two-handed sword was held as his wand (HOR-6470), as the Druid's spear was his club
 * (HOR-3437) and the Barbarian's javelin his hand axe (HOR-2249). Claws (HT1) are the Assassin's own.
 */
const WEAPON_CLASSES = ['1HS', '2HS', '1HT', '2HT', 'STF', 'BOW', 'XBW'];
export const HELD: Record<string, string[]> = {
  amazon: WEAPON_CLASSES,
  assassin: WEAPON_CLASSES,
  barbarian: WEAPON_CLASSES,
  druid: WEAPON_CLASSES,
  necromancer: WEAPON_CLASSES,
  paladin: WEAPON_CLASSES,
  sorceress: WEAPON_CLASSES,
};
/**
 * Weapon classes with a weapon in each hand each class is drawn in beyond its starting one (HOR-3898): the Barbarian's
 * weaponclass.txt 1JS, 1ST and 1JT (left jab or swing, right swing or thrust) beside his starting 1SS, so a dagger or a
 * javelin in a hand is drawn as itself, not as his hand axe. Each hand's weapons are those its COF layer's weapon class
 * draws (extractClass).
 */
export const DUAL: Record<string, string[]> = {
  barbarian: ['1JS', '1ST', '1JT'],
};
/** Largest page side; every WebGL GPU takes 4096, and smaller pages pack tighter. */
const MAX_PAGE = 2048;
/** Empty texels around each frame, so neighbours never bleed in when the camera scales. */
const GAP = 1;

/** What an item looks like on a character, by game base name. */
export interface ItemLook {
  /** Layer variants it sets (HD: 'CAP'; body armour sets all six armour layers; RH: 'OB1'). */
  layers: Record<string, string>;
  /** weapons.txt wclass: the animation set the hero switches to (1HS, STF, BOW...). */
  weaponClass?: string;
  /** weapons.txt 2handedwclass where it differs: a two-handed sword's 2HS, which the Barbarian swaps for 1HS beside a shield. */
  twoHandedClass?: string;
  /** Its Transform column: which colour map (COLOR_MAPS) tints it when the item has a colour. */
  transform?: string;
}

interface Anim {
  directions: number;
  frames: number;
  /** COF layers in COF order: component, the weapon class of its DCC, and D2's flags. */
  layers: { component: string; weaponClass: string; shadow?: 1; blend?: number }[];
  /** Draw order for each [direction][frame], as one hex digit per layer index, layer count digits per frame. */
  order: string;
  /** Frames a second D2 plays it at (animdata.d2): a player's idle mostly 12.5, most modes 25, the Barbarian's run 21. */
  fps: number;
  /** Frame → animdata.d2 event (1 the attack lands, 2 the missile leaves), when it has any. */
  events?: Record<number, number>;
}

interface ClassGear {
  token: string;
  /** The class's starting looks (extract-classes.ts loadouts): weapon class and the RH/LH/SH variants drawn. */
  loadouts: { weaponClass: string; layers: Record<string, string> }[];
  /** The Assassin's empty hands are layers of their own (LIT RH/LH); everyone else's are part of the arms. */
  bareHands?: true;
  /** `<weapon class>-<mode>` → its COF. */
  anims: Record<string, Anim>;
  /**
   * Every layer sheet extracted, `<layer>-<variant>-<mode>-<DCC weapon class>`, and its file sprites/gear/<class>/<file>.bin:
   * itself, or an identical sheet's (D2 reuses some frames, e.g. a leg layer between two attacks), which loads once.
   */
  sheets: Record<string, string>;
}

export function extractGear(ctx: Context) {
  rmSync(join(ctx.out, 'gear'), { recursive: true, force: true });
  rmSync(join(ctx.out, 'sprites', 'gear'), { recursive: true, force: true });
  mkdirSync(join(ctx.out, 'gear'), { recursive: true });
  const rows = new Map<string, Record<string, string>>();
  for (const table of ['armor', 'weapons']) {
    for (const row of ctx.readTable(`data\\global\\excel\\${table}.txt`)) if (!rows.has(row.code)) rows.set(row.code, row);
  }
  const looks: Record<string, ItemLook> = {};
  for (const [name, code] of Object.entries(BASES)) {
    const row = rows.get(code);
    const look = row && itemLook(row);
    if (look) looks[name] = look;
  }

  const tokens = new Map(ctx.readTable('data\\global\\excel\\plrtype.txt').map((r) => [r.Name.toLowerCase(), r.Token]));
  const gearClasses: string[] = [];
  let totalBytes = 0;
  let totalSheets = 0;
  const animData = readAnimData(ctx.archives);
  for (const [name, loadouts] of Object.entries(CLASSES)) {
    const token = tokens.get(name);
    if (!token) throw new Error(`${name} is not in plrtype.txt`);
    const gear = extractClass(ctx, name, token, loadouts, looks, rows, animData);
    // Compact: it's mostly draw orders, and the game fetches it whenever this class is picked.
    writeFileSync(join(ctx.out, 'gear', `${name}.json`), JSON.stringify(gear.manifest));
    gearClasses.push(name);
    totalBytes += gear.bytes;
    totalSheets += gear.files;
  }

  const colors = ctx.readTable('data\\global\\excel\\colors.txt').map((r) => r.Code);
  const colorMaps: Record<string, string> = {};
  for (const map of COLOR_MAPS.filter(Boolean)) {
    const data = ctx.archives.read(`data\\global\\items\\Palette\\${map}.dat`);
    if (data) colorMaps[map] = Buffer.from(data).toString('base64');
  }
  const palette = Buffer.from(ctx.palette('act1').flatMap(([r, g, b]) => [r, g, b])).toString('base64');

  ctx.writeManifest('gear', {
    classes: gearClasses,
    palette,
    colors,
    colorMaps,
    items: looks,
    uniques: uniqueColors(ctx),
    affixes: affixColors(ctx),
  });
  console.log(`gear: ${gearClasses.length} classes, ${Object.keys(looks).length} item looks, ${totalSheets} layer sheets, ${(totalBytes / 1e6).toFixed(1)} MB decoded`);
}

/** An armor.txt / weapons.txt row's look on a character, or null for gear D2 doesn't draw (gloves, belts, boots, jewellery). */
function itemLook(row: Record<string, string>): ItemLook | null {
  const layer = ITEM_LAYERS[row.component];
  if (!layer) return null;
  // Helms, weapons and shields are drawn by their alternate graphic (a Shako looks like a Cap); D2 falls back to the code.
  const variant = (column(row, 'alternategfx') || row.code).toUpperCase();
  const transform = COLOR_MAPS[Number(row.Transform)] || undefined;
  if (layer === 'TR') {
    const layers = Object.fromEntries(ARMOR_LAYERS.map((l, i) => [l, ARMOR_VARIANTS[Number(row[ARMOR_COLUMNS[i]]) || 0]]));
    return { layers, transform };
  }
  if (layer === 'RH' || layer === 'LH') {
    const weaponClass = row.wclass.toUpperCase();
    const twoHanded = row['2handedwclass'].toUpperCase();
    return { layers: { [layer]: variant }, weaponClass, ...(twoHanded !== weaponClass && { twoHandedClass: twoHanded }), transform };
  }
  return { layers: { [layer]: variant }, transform };
}

function extractClass(
  ctx: Context,
  name: string,
  token: string,
  loadouts: Loadout[],
  looks: Record<string, ItemLook>,
  rows: Map<string, Record<string, string>>,
  animData: Map<string, AnimRecord>,
) {
  const folder = `data\\global\\chars\\${token}`;
  const outDir = join(ctx.out, 'sprites', 'gear', name);
  mkdirSync(outDir, { recursive: true });
  const bareHands = !!ctx.archives.read(`${folder}\\LH\\${token}LHLITNUHTH.dcc`);

  // The class's starting looks, by layer variant.
  const starting = loadouts.map((loadout) => ({
    weaponClass: loadout.weaponClass,
    layers: Object.fromEntries(
      Object.entries(loadout.items).flatMap(([layer, code]) => {
        const row = code && rows.get(code);
        return row ? [[layer, (column(row, 'alternategfx') || row.code).toUpperCase()]] : [];
      }),
    ) as Record<string, string>,
  }));

  // Which weapon classes to extract and which hand-held variants each can show.
  const handVariants = new Map<string, Map<string, Set<string>>>(); // weapon class → layer → variants
  const addHand = (weaponClass: string, layer: string, variant: string) => {
    let layers = handVariants.get(weaponClass);
    if (!layers) handVariants.set(weaponClass, (layers = new Map()));
    let set = layers.get(layer);
    if (!set) layers.set(layer, (set = new Set()));
    set.add(variant);
  };
  handVariants.set('HTH', new Map());
  for (const loadout of starting) {
    handVariants.set(loadout.weaponClass, handVariants.get(loadout.weaponClass) ?? new Map());
    for (const [layer, variant] of Object.entries(loadout.layers)) addHand(loadout.weaponClass, layer, variant);
  }
  const shields = new Set<string>(starting.flatMap((l) => (l.layers.SH ? [l.layers.SH] : [])));
  const helms = new Set<string>(['LIT']);
  const extras = new Set<string>(['LIT']);
  // Only the weapon classes it's drawn with (HELD), and in them the weapons it can hold.
  const drawn = new Set([...starting.map((l) => l.weaponClass), ...(HELD[name] ?? [])]);
  const holds = (weaponClass: string, layer: string, variant: string) =>
    drawn.has(weaponClass) && !!ctx.archives.read(`${folder}\\${layer}\\${token}${layer}${variant}NU${weaponClass}.dcc`);
  for (const look of Object.values(looks)) {
    for (const weaponClass of [look.weaponClass, look.twoHandedClass]) {
      if (weaponClass && Object.entries(look.layers).every(([layer, variant]) => holds(weaponClass, layer, variant))) {
        for (const [layer, variant] of Object.entries(look.layers)) addHand(weaponClass, layer, variant);
      }
    }
    if (look.layers.SH) shields.add(look.layers.SH);
    if (look.layers.HD) helms.add(look.layers.HD);
    if (look.layers.S3) extras.add(look.layers.S3);
  }
  // A weapon in each hand (HOR-374): a loadout holding one in either hand (the Barbarian's 1SS, the Assassin's HT2), and
  // the class's other dual classes (DUAL, HOR-3898: his 1JS, 1ST and 1JT), hold in the right hand every weapon the
  // one-weapon class its COF's RH layer comes from holds (1HS, 1HT, HT1), and in the left each weapon the class holds
  // that D2 draws in its COF's LH layer's class (an axe, a sword or a mace in his 1SS, a dagger or a javelin in his 1JS,
  // which his 1JT's left hand is drawn from too, a claw in her HT2).
  const wielded = new Set([...handVariants.values()].flatMap((layers) => [...(layers.get('RH') ?? [])]));
  const duals = new Set([...starting.filter((l) => l.layers.RH && l.layers.LH).map((l) => l.weaponClass), ...(DUAL[name] ?? [])]);
  for (const dual of duals) {
    const cofPath = `${folder}\\COF\\${token}NU${dual}.cof`;
    const cof = ctx.archives.read(cofPath);
    const hands = cof && decodedOrSkip(cofPath, () => parseCof(cof).layers);
    const handClass = (component: string) => hands?.find((l) => l.component === component)?.weaponClass.toUpperCase();
    const right = handClass('RH');
    const left = handClass('LH');
    if (!right || !left) continue;
    handVariants.set(dual, handVariants.get(dual) ?? new Map());
    for (const variant of handVariants.get(right)?.get('RH') ?? []) addHand(dual, 'RH', variant);
    for (const variant of wielded) if (ctx.archives.read(`${folder}\\LH\\${token}LH${variant}NU${left}.dcc`)) addHand(dual, 'LH', variant);
  }
  const variantsOf = (weaponClass: string, component: string): string[] => {
    if (component === 'HD') return [...helms];
    if (ARMOR_LAYERS.includes(component)) return ARMOR_VARIANTS;
    if (component === 'SH') return [...shields];
    if (component === 'RH' || component === 'LH') {
      const held = [...(handVariants.get(weaponClass)?.get(component) ?? [])];
      return bareHands ? [...held, 'LIT'] : held;
    }
    // S3-S8: class extras come in one look, but for the Necromancer's shrunken head, which a voodoo head replaces.
    return component === 'S3' ? [...extras] : ['LIT'];
  };

  const anims: Record<string, Anim> = {};
  const sheets = new Map<string, string | null>(); // key → its file (null: missing or draws nothing)
  const written = new Map<string, string>(); // content hash → file
  let bytes = 0;
  for (const weaponClass of handVariants.keys()) {
    for (const mode of MODES) {
      const cofPath = `${folder}\\COF\\${token}${mode}${weaponClass}.cof`;
      const data = ctx.archives.read(cofPath);
      const cof = data && decodedOrSkip(cofPath, () => parseCof(data));
      if (!data || !cof) continue;
      const index = new Map(cof.layers.map((l, i) => [l.component, i]));
      const layers: Anim['layers'] = cof.layers.map((layer, i) => {
        const record = 28 + i * 9;
        const entry: Anim['layers'][number] = { component: layer.component, weaponClass: layer.weaponClass.toUpperCase() };
        if (data[record + 1]) entry.shadow = 1;
        // A transparent layer blends by its draw effect (D2's 25/50/75% alpha, modulate, burn...).
        if (data[record + 3]) entry.blend = data[record + 4];
        return entry;
      });
      const order = cof.order.flatMap((frames) => frames.map((frame) => frame.map((c) => index.get(c)!.toString(16)).join(''))).join('');
      const record = animData.get(`${token}${mode}${weaponClass}`.toUpperCase());
      const events = record && Object.keys(record.events).length ? { events: record.events } : {};
      anims[`${weaponClass}-${mode}`] = { directions: cof.directions, frames: cof.framesPerDirection, layers, order, fps: animFps(record), ...events };

      for (const layer of layers) {
        for (const variant of variantsOf(weaponClass, layer.component)) {
          const key = `${layer.component}-${variant}-${mode}-${layer.weaponClass}`;
          if (sheets.has(key)) continue;
          const path = `${folder}\\${layer.component}\\${token}${layer.component}${variant}${mode}${layer.weaponClass}.dcc`;
          // One that doesn't decode is left out, as one the install lacks (HOR-2747).
          const sheet = decodedOrSkip(path, () => {
            const dcc = ctx.archives.read(path);
            return dcc && packSheet(decodeDcc(dcc));
          });
          if (!sheet) {
            sheets.set(key, null);
            continue;
          }
          const hash = createHash('sha1').update(sheet).digest('hex');
          const file = written.get(hash);
          sheets.set(key, file ?? key);
          if (file) continue;
          written.set(hash, key);
          // Deflated and written on a PNG worker (png-workers.ts) when there are some.
          writeDeflatedFile(join(outDir, `${key}.bin`), sheet, FAST ? FAST_LEVEL : 9);
          bytes += sheet.length;
        }
      }
    }
  }

  const manifest: ClassGear = {
    token,
    loadouts: starting,
    anims,
    sheets: Object.fromEntries([...sheets].flatMap(([key, file]) => (file ? [[key, file]] : []))),
  };
  if (bareHands) manifest.bareHands = true;
  return { manifest, bytes, files: written.size };
}

/**
 * One layer's frames, each cropped to the pixels it draws and shelf-packed into pages of palette indices, to deflate:
 *   u8 directions, u16 frames per direction, u8 pages, then per page u16 width, u16 height;
 *   per [direction][frame] u8 page, u16 x, u16 y, u16 width, u16 height (0: draws nothing), i16 left, i16 top
 *   (where the crop sits relative to the unit's feet); then each page's indices, row by row (0 is transparent).
 * Null when the layer draws nothing at all.
 */
function packSheet(dcc: ReturnType<typeof decodeDcc>): Uint8Array | null {
  interface Frame {
    pixels: Uint8Array;
    stride: number;
    sx: number;
    sy: number;
    w: number;
    h: number;
    left: number;
    top: number;
    page: number;
    x: number;
    y: number;
  }
  const frames: (Frame | null)[] = [];
  for (const dir of dcc.directions) {
    const { width, height } = dir.box;
    for (const frame of dir.frames) {
      let x0 = width;
      let y0 = height;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!frame.pixels[x + y * width]) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      frames.push(
        x1 < 0
          ? null
          : {
              pixels: frame.pixels,
              stride: width,
              sx: x0,
              sy: y0,
              w: x1 - x0 + 1,
              h: y1 - y0 + 1,
              left: dir.box.left + x0,
              top: dir.box.top + y0,
              page: 0,
              x: 0,
              y: 0,
            },
      );
    }
  }
  const drawn = frames.filter((f): f is Frame => !!f);
  if (drawn.length === 0) return null;

  // Shelves, tallest frames first, on pages about as wide as they are tall.
  const area = drawn.reduce((sum, f) => sum + (f.w + GAP) * (f.h + GAP), 0);
  const widest = Math.max(...drawn.map((f) => f.w + GAP));
  const pageWidth = Math.min(MAX_PAGE, Math.max(widest, Math.ceil(Math.sqrt(area * 1.1))));
  const sorted = [...drawn].sort((a, b) => b.h - a.h || b.w - a.w);
  const pages: { w: number; h: number }[] = [{ w: 0, h: 0 }];
  let x = 0;
  let y = 0;
  let shelf = 0;
  for (const f of sorted) {
    if (x + f.w > pageWidth) {
      y += shelf + GAP;
      x = 0;
      shelf = 0;
    }
    if (y + f.h > MAX_PAGE) {
      pages.push({ w: 0, h: 0 });
      x = 0;
      y = 0;
      shelf = 0;
    }
    f.page = pages.length - 1;
    f.x = x;
    f.y = y;
    const page = pages[f.page];
    page.w = Math.max(page.w, x + f.w);
    page.h = Math.max(page.h, y + f.h);
    x += f.w + GAP;
    shelf = Math.max(shelf, f.h);
  }

  const headerSize = 4 + pages.length * 4 + frames.length * 13;
  const pixelSize = pages.reduce((sum, p) => sum + p.w * p.h, 0);
  const out = new Uint8Array(headerSize + pixelSize);
  const view = new DataView(out.buffer);
  view.setUint8(0, dcc.directions.length);
  view.setUint16(1, dcc.framesPerDirection, true);
  view.setUint8(3, pages.length);
  let p = 4;
  for (const page of pages) {
    view.setUint16(p, page.w, true);
    view.setUint16(p + 2, page.h, true);
    p += 4;
  }
  for (const f of frames) {
    if (f) {
      view.setUint8(p, f.page);
      view.setUint16(p + 1, f.x, true);
      view.setUint16(p + 3, f.y, true);
      view.setUint16(p + 5, f.w, true);
      view.setUint16(p + 7, f.h, true);
      view.setInt16(p + 9, f.left, true);
      view.setInt16(p + 11, f.top, true);
    }
    p += 13;
  }
  const pageStart: number[] = [];
  for (const page of pages) {
    pageStart.push(p);
    p += page.w * page.h;
  }
  for (const f of drawn) {
    const { w: width } = pages[f.page];
    for (let row = 0; row < f.h; row++) {
      const from = f.sx + (f.sy + row) * f.stride;
      out.set(f.pixels.subarray(from, from + f.w), pageStart[f.page] + f.x + (f.y + row) * width);
    }
  }
  return out;
}

/**
 * uniqueitems.txt chrtransform (the colour a unique tints its wearer's gear), by normalised name (see gearName): the
 * index's, and the game's own name where it reads differently ("The Chieftan" is the game's The Chieftain).
 */
function uniqueColors(ctx: Context) {
  const colors: Record<string, string> = {};
  const rows = ctx.readTable('data\\global\\excel\\uniqueitems.txt');
  for (const row of rows) {
    if (row.index && row.chrtransform) colors[gearName(row.index)] = row.chrtransform;
  }
  for (const [name, [index]] of Object.entries(UNIQUES)) {
    const color = rows.find((r) => r.index === index)?.chrtransform;
    if (color) colors[gearName(name)] = color;
  }
  return colors;
}

/** MagicPrefix/MagicSuffix.txt transformcolor by affix name; an affix listed several times keeps its first colour. */
function affixColors(ctx: Context) {
  const colors: Record<string, string> = {};
  for (const table of ['MagicPrefix', 'MagicSuffix']) {
    for (const row of ctx.readTable(`data\\global\\excel\\${table}.txt`)) {
      if (row.Name && row.transform === '1' && row.transformcolor && !colors[row.Name]) colors[row.Name] = row.transformcolor;
    }
  }
  return colors;
}

/** "The Stone of Jordan" and "Stone of Jordan", "Wartraveler" and "War Traveler" all become "stoneofjordan", "wartraveler". */
export function gearName(name: string) {
  return name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}
