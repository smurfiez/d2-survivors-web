// Items and breakable props → public/d2/items.json + items/*.png, and the uniques' and set items' D2 properties →
// itemstats.json
// Inventory icons (inv*.dc6), floor drop animations ("flippies", flp*.dc6), and barrel, urn and chest objects.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { decodeDc6 } from '../src/d2/dc6.ts';
import { extractItemStats, SET_ITEM_ROWS } from './item-stats.ts';
import { RUNES, RUNEWORDS as RUNEWORD_LIST } from '../src/game/runewordList.ts';
import { D2R_SET_ITEMS, D2R_SHARED_UNIQUES } from '../src/game/d2rItems.ts';
import { D2R_SET_ITEM_ROWS, D2R_UNIQUE_ROWS } from './d2r-items.ts';
import { CHARM_BASES, CHARM_UNIQUES, FORGE_BASES, QUIVER_BASES, SOCKET_BASES, UBER_CHARMS } from './charm-codes.ts';
import { BASES as GEAR_BASES, RUNEWORDS, SET_ITEMS, SETS, UNIQUES as GEAR_UNIQUES } from './item-codes.ts';
import { composite, dc6Sheet, decodedOrSkip, writePng, writeSheet, type Context, type Palette, type Sheet, type SheetInfo } from './lib.ts';

type Row = Record<string, string>;

// Floor pickup kind → misc.txt code: Gold, Healing Potion, Full Rejuvenation Potion, Mana Potion (HOR-5265: the
// Sorceress's, mp3's invmp3 and flpbps, as the healing potions show hp3's), Scroll of Town Portal; and the Secret Cow
// Level's (HOR-215) Wirt's Leg (weapons.txt leg: invleg, flpleg) and Tome of Town Portal (misc.txt tbk: invbbk,
// flpbbk), the leg's floor art in a run and the Tome's in Charsi's window.
const PICKUPS: Record<string, string> = { gold: 'gld', potion: 'hp3', rejuvenation: 'rvl', mana: 'mp3', scroll: 'tsc', leg: 'leg', tome: 'tbk' };

/**
 * The Search for Cain's and Cain's quests' items (HOR-1632), by misc.txt code (the Malus is weapons.txt's): the Scroll
 * of Inifuss and the Key to the Cairn Stones (both invscb), the Book of Skill, Lam Esen's Tome, the Potion of Life, the
 * Scroll of Resistance (invscb too), the Token of Absolution, the Horadric Scroll and the Horadric Malus. Apart from
 * the pickups, which every run loads.
 */
export const QUEST_ITEMS: Record<string, string> = {
  scrollOfInifuss: 'bks',
  keyToTheCairnStones: 'bkd',
  bookOfSkill: 'ass',
  lamEsensTome: 'bbb',
  potionOfLife: 'xyz',
  scrollOfResistance: 'tr2',
  tokenOfAbsolution: 'toa',
  horadricScroll: 'tr1',
  horadricMalus: 'hdm',
  // HOR-6135: Uber Tristram's trophy, misc.txt's Standard.
  standardOfHeroes: 'std',
  // HOR-6157: the Pandemonium Event's three keys (one art, invmph) and three organs.
  keyOfTerror: 'pk1',
  keyOfHate: 'pk2',
  keyOfDestruction: 'pk3',
  mephistosBrain: 'mbr',
  diablosHorn: 'dhn',
  baalsEye: 'bey',
};

// XP gem tiers, smallest first: Chipped Sapphire, Flawed Emerald, Ruby, Perfect Diamond, then D2's other perfect gems
// (HOR-893): Perfect Amethyst, Topaz, Emerald, Ruby and Skull. The game caps a gem's tier at the last one extracted,
// so an extraction from before HOR-893, with the first four only, still works.
const GEMS = ['gcb', 'gfg', 'gsr', 'gpw', 'gpv', 'gpy', 'gpg', 'gpr', 'skz'];

// Game prop → objects.txt Token: the Act 1 barrel, the Act 2 urn, the large chest, and the sparkly chest (row 397,
// "sparklychest", HOR-388), D2's one chest that glows (Lit0 12), for the act bosses' chests.
const OBJECTS: Record<string, string> = { barrel: 'B1', urn: 'U2', chest: 'L1', sparklyChest: 'yf' };
// objects.txt FrameCnt0-2 / Start0-2 / Mode0-2 describe these modes: neutral, operating (breaking), opened.
const OBJECT_MODES = ['NU', 'OP', 'ON'];

// The gear's bases and uniques, the charms' (HOR-1367, tools/charm-codes.ts), the jewel and Larzuk's Essence (HOR-4663).
const BASES: Record<string, string> = { ...GEAR_BASES, ...CHARM_BASES, ...SOCKET_BASES };
const UNIQUES: Record<string, [index: string, base: string]> = { ...GEAR_UNIQUES, ...CHARM_UNIQUES };

// Rings and amulets come in several looks; D2 appends the item's graphic number to the invfile.
const VARIANTS: Record<string, number> = { rin: 5, amu: 3 };
// HOR-1367: a charm's looks are its item type's (itemtypes.txt VarInvGfx and InvGfx1-6: a Small Charm's invch1, invch4
// and invch7, a Large's invch2, 5 and 8, a Grand's invch3, 6 and 9), not misc.txt's invfile. A jewel's too (HOR-4663:
// invjw1-6).
const TYPE_LOOKS = new Set(['scha', 'mcha', 'lcha', 'jewl']);

// armor.txt / weapons.txt InvTrans (and Transform, for the character graphic) → the colour-map file that recolours
// uniques and magic items (one 256-byte map per colors.txt row).
export const COLOR_MAPS = ['', 'grey', 'grey2', 'gold', 'brown', 'greybrown', 'invgrey', 'invgrey2', 'invgreybrown'];

interface Icon {
  file: string;
  width: number;
  height: number;
}

interface Flippy extends SheetInfo {
  /** Top of the item once it has landed (the last frame), relative to where it lies. */
  restTop: number;
}

interface ItemEntry {
  /** Inventory icons; rings and amulets have one per look. */
  inv: Icon[];
  /**
   * The floor drop animation; gold has one direction per pile size, smallest first. A unique has one only when its
   * colour changes its base's, or D2 gives it its own (HOR-6135).
   */
  flippy?: Flippy;
  dropSound?: string;
}

/**
 * The item art D2's tables give, drawn into `folder`: the Items part's items/, and the Warlock part's warlock/items/ for
 * D2R's uniques with his skills (HOR-9458), so a classic part's files stay as they are. A row's icons and floor
 * art (`entry`), and a unique's or set item's (`unique`, `setItem`): its own art, else its base's unique or set art, else
 * the base's, in its invtransform colour.
 */
export function itemArt(ctx: Context, folder: string) {
  // Item art only uses the colours every act palette shares, which is all the units palette keeps.
  const palette = ctx.palette('units');
  const items = new Map<string, Row>();
  for (const table of ['armor', 'weapons', 'misc']) {
    for (const row of ctx.readTable(`data\\global\\excel\\${table}.txt`)) if (!items.has(row.code)) items.set(row.code, row);
  }
  const colors = ctx.readTable('data\\global\\excel\\colors.txt').map((r) => r.Code);
  // Each charm type's looks (TYPE_LOOKS), by misc.txt code.
  const typeLooks = new Map<string, string[]>();
  for (const row of ctx.readTable('data\\global\\excel\\itemtypes.txt')) {
    if (!TYPE_LOOKS.has(row.Code)) continue;
    const looks = Array.from({ length: Number(row.VarInvGfx) || 0 }, (_, i) => row[`InvGfx${i + 1}`]).filter(Boolean);
    for (const item of items.values()) if (item.type === row.Code && looks.length) typeLooks.set(item.code, looks);
  }
  const invfiles = (invfile: string, code: string) => typeLooks.get(code) ?? variantFiles(invfile, code);
  const written = new Map<string, Icon | null>();
  const flippies = new Map<string, Flippy | null>();

  const icon = (invfile: string, recolor?: { file: string; color: number }) => {
    const suffix = recolor ? `-${colors[recolor.color]}` : '';
    const key = invfile + suffix;
    if (!written.has(key)) {
      const map = recolor && ctx.archives.read(`data\\global\\items\\Palette\\${recolor.file}.dat`)?.subarray(recolor.color * 256);
      written.set(key, writeIcon(ctx, invfile, `${folder}/${key}.png`, palette, map));
    }
    return written.get(key) ?? null;
  };
  const flippy = (flippyfile: string, recolor?: { file: string; color: number }) => {
    const key = flippyfile + (recolor ? `-${colors[recolor.color]}` : '');
    if (!flippies.has(key)) {
      const map = recolor && ctx.archives.read(`data\\global\\items\\Palette\\${recolor.file}.dat`)?.subarray(recolor.color * 256);
      flippies.set(key, writeFlippy(ctx, flippyfile, key, palette, map, folder));
    }
    return flippies.get(key) ?? undefined;
  };
  const entry = (row: Row): ItemEntry => ({
    inv: invfiles(row.invfile, row.code).flatMap((f) => icon(f) ?? []),
    flippy: flippy(row.flippyfile),
    dropSound: row.dropsound || undefined,
  });
  // Rings and amulets of one base take its looks in turn, uniques' and set items' together.
  const looks = new Map<string, number>();
  const recolorOf = (invtransform: string, base: Row) => {
    const color = colors.indexOf(invtransform);
    const map = COLOR_MAPS[Number(base.InvTrans)];
    return color >= 0 && map ? { file: map, color } : undefined;
  };
  const lookOf = (baseName: string) => {
    const look = looks.get(baseName) ?? 0;
    looks.set(baseName, look + 1);
    return look;
  };
  /** A unique's art, `row` its uniqueitems.txt row on `base` (named `baseName`): null where its icon doesn't decode. */
  const unique = (row: Row, base: Row, baseName: string): ItemEntry | null => {
    // A unique's own art, else the base's unique art, else the base's. Unique rings and amulets each keep their own look.
    const files = row.invfile ? [row.invfile] : invfiles(base.uniqueinvfile || base.invfile, base.code);
    const file = files[lookOf(baseName) % files.length];
    const recolor = recolorOf(row.invtransform, base);
    const art = icon(file, recolor);
    // A unique lies as its base does, in the colour it has in the inventory, but for the few with floor art of their own
    // (uniqueitems.txt flippyfile: the Hellfire Torch's flptrch, Annihilus's flpmss, HOR-6135).
    const floor = row.flippyfile ? flippy(row.flippyfile) : recolor && flippy(base.flippyfile, recolor);
    return art ? { inv: [art], ...(floor && { flippy: floor }) } : null;
  };
  /** A set item's art, as a unique's: `row` its setitems.txt row. */
  const setItem = (row: Row, base: Row, baseName: string): ItemEntry | null => {
    const files = row.invfile ? [row.invfile] : invfiles(base.setinvfile || base.invfile, base.code);
    const look = lookOf(baseName);
    const recolor = recolorOf(row.invtransform, base);
    const art = icon(files[look % files.length], recolor);
    return art ? { inv: [art], ...(recolor && { flippy: flippy(base.flippyfile, recolor) }) } : null;
  };
  return { palette, items, written, entry, unique, setItem };
}

export function extractItems(ctx: Context) {
  rmSync(join(ctx.out, 'items'), { recursive: true, force: true });
  const { palette, items, written, entry, unique: uniqueArt, setItem: setArt } = itemArt(ctx, 'items');

  const bases: Record<string, ItemEntry> = {};
  // Charsi's Burning Essence of Terror (HOR-6256) and the quivers (HOR-715) beside the rest, here rather than in BASES,
  // which the Gear part's code holds.
  for (const [name, code] of Object.entries({ ...BASES, ...FORGE_BASES, ...QUIVER_BASES })) {
    const row = items.get(code);
    if (row) bases[name] = entry(row);
    else console.warn(`skip ${name}: no item ${code}`);
  }

  const uniqueRows = ctx.readTable('data\\global\\excel\\uniqueitems.txt');
  const uniques: Record<string, ItemEntry> = {};
  // The ubers' charms (HOR-6135) beside the rest, here rather than in UNIQUES, which the Gear part's code holds.
  const allUniques = { ...UNIQUES, ...UBER_CHARMS };
  for (const [name, [index, baseName]] of Object.entries(allUniques)) {
    // The enabled row: 1.14 keeps a disabled Azurewrath on a Crystal Sword beside the Phase Blade one.
    const unique = uniqueRows.find((r) => r.index === index && r.enabled === '1');
    const base = items.get(BASES[baseName]);
    if (!unique || !base) {
      console.warn(`skip ${name}: no unique ${index} on ${baseName}`);
      continue;
    }
    // Each unique drops as its own D2 base, so it has that base's art, size and look on the character.
    if (unique.code !== base.code) console.warn(`${name} is a ${unique.code} in D2, not a ${base.code}`);
    const art = uniqueArt(unique, base, baseName);
    if (art) uniques[name] = art;
  }

  // HOR-174: the set items, as the uniques: a set item's own art (setitems.txt invfile, the amulets'), else its base's
  // set art (setinvfile), else the base's, in its invtransform colour. Only 1.14's rows (item-stats.ts SET_ITEM_ROWS).
  const setRows = ctx.readTable('data\\global\\excel\\setitems.txt').slice(0, SET_ITEM_ROWS);
  const sets: Record<string, ItemEntry> = {};
  for (const [name, [index, baseName]] of Object.entries(SET_ITEMS)) {
    // Trimmed, as item-stats.ts's: 1.14 names Immortal King's Soul Cage with a space after it (HOR-2987).
    const row = setRows.find((r) => r.index.trim() === index);
    const base = items.get(BASES[baseName]);
    if (!row || !base) {
      console.warn(`skip ${name}: no set item ${index} on ${baseName}`);
      continue;
    }
    if (row.item !== base.code) console.warn(`${name} is a ${row.item} in D2, not a ${base.code}`);
    const art = setArt(row, base, baseName);
    if (art) sets[name] = art;
  }

  // HOR-9458: D2R's new drops that need nothing of the Warlock's, on either install: their looks are the repo's rows
  // (d2r-items.ts), drawn from 1.14's art in D2R's tints, after 1.14's so no classic item's look moves.
  for (const { name, base: baseName } of D2R_SHARED_UNIQUES) {
    const row = D2R_UNIQUE_ROWS[name];
    const found = items.get(BASES[baseName]);
    const base = found && row?.baseInvTrans ? { ...found, InvTrans: row.baseInvTrans } : found;
    const art = row && base && uniqueArt(row as unknown as Row, base, baseName);
    if (art) uniques[name] = art;
    else console.warn(`skip ${name}: no art on ${baseName}`);
  }
  for (const { name, base: baseName } of D2R_SET_ITEMS) {
    const row = D2R_SET_ITEM_ROWS[name];
    const base = items.get(BASES[baseName]);
    const art = row && base && setArt({ ...row, item: row.code } as unknown as Row, base, baseName);
    if (art) sets[name] = art;
    else console.warn(`skip ${name}: no art on ${baseName}`);
  }

  const pickups: Record<string, ItemEntry> = {};
  for (const [kind, code] of Object.entries(PICKUPS)) {
    const row = items.get(code);
    if (row) pickups[kind] = entry(row);
  }
  const quest: Record<string, ItemEntry> = {};
  for (const [kind, code] of Object.entries(QUEST_ITEMS)) {
    const row = items.get(code);
    if (row) quest[kind] = entry(row);
    else console.warn(`skip ${kind}: no item ${code}`);
  }
  const gems = GEMS.flatMap((code) => {
    const row = items.get(code);
    return row ? [entry(row)] : [];
  });

  // HOR-180: the runes' own pictures (misc.txt r01-r33), for the Uniques tab's runeword stone: no rune is an item.
  const runes: Record<string, ItemEntry> = {};
  for (const rune of RUNES) {
    const row = items.get(rune.code);
    if (row) runes[rune.name] = entry(row);
  }

  // HOR-4663: D2's empty socket (Panel\\GemSocket), drawn over an item with sockets under the mouse.
  const gemSocket = writeIcon(ctx, 'gemsocket', 'items/gemsocket.png', palette, undefined, 'data\\global\\ui\\PANEL') ?? undefined;

  const objectRows = ctx.readTable('data\\global\\excel\\objects.txt');
  const objects: Record<string, Record<string, SheetInfo>> = {};
  for (const [name, token] of Object.entries(OBJECTS)) {
    const row = objectRows.find((r) => r.Token === token);
    if (row) objects[name] = extractObject(ctx, name, row);
  }

  ctx.writeManifest('items', { bases, uniques, sets, pickups, gems, objects, quest, runes, ...(gemSocket && { gemSocket }) });
  console.log(
    `items: ${Object.keys(bases).length} bases, ${Object.keys(uniques).length} uniques, ${Object.keys(sets).length} set items, ${Object.keys(pickups).length} pickups, ${Object.keys(quest).length} quest items,`,
    `${gems.length} gems, ${Object.keys(runes).length} runes, ${Object.keys(objects).length} objects, ${[...written.values()].filter(Boolean).length} icons`,
  );
  extractItemStats(
    ctx,
    { ...allUniques, ...Object.fromEntries(D2R_SHARED_UNIQUES.map(({ name, base }): [string, [string, string]] => [name, [D2R_UNIQUE_ROWS[name].index, base]])) },
    BASES,
    { ...SET_ITEMS, ...Object.fromEntries(D2R_SET_ITEMS.map(({ name, base }): [string, [string, string]] => [name, [name, base]])) },
    { ...SETS, ...Object.fromEntries(D2R_SET_ITEMS.map(({ set }) => [set, set])) },
    RUNEWORDS,
    Object.fromEntries(RUNES.map((rune) => [rune.name, rune.code])),
    Object.fromEntries(RUNEWORD_LIST.map((def) => [def.name, def.runes])),
  );
}

function variantFiles(invfile: string, code: string) {
  const variants = VARIANTS[code];
  return variants ? Array.from({ length: variants }, (_, i) => `${invfile}${i + 1}`) : [invfile];
}

function writeIcon(ctx: Context, invfile: string, file: string, palette: Palette, colorMap?: Uint8Array, dir = 'data\\global\\items'): Icon | null {
  const path = `${dir}\\${invfile}.dc6`;
  // One that doesn't decode is left out, as one the install lacks (HOR-2747).
  const frame = decodedOrSkip(path, () => {
    const data = ctx.archives.read(path);
    return data && decodeDc6(data).frames[0][0];
  });
  if (!frame) {
    console.warn('missing icon', invfile);
    return null;
  }
  const { width, height } = frame.box;
  const rgba = new Uint8Array(width * height * 4);
  frame.pixels.forEach((index, i) => {
    const mapped = colorMap ? colorMap[index] : index;
    if (index && mapped) rgba.set(palette[mapped], i * 4);
  });
  writePng(join(ctx.out, file), width, height, rgba);
  return { file, width, height };
}

function writeFlippy(ctx: Context, flippyfile: string, file: string, palette: Palette, colorMap?: Uint8Array, folder = 'items'): Flippy | null {
  const path = `data\\global\\items\\${flippyfile}.dc6`;
  const dc6 = flippyfile
    ? decodedOrSkip(path, () => {
        const data = ctx.archives.read(path);
        return data && decodeDc6(data);
      })
    : null;
  if (!dc6) return null;
  const sheet = dc6Sheet(dc6);
  // Recoloured through the colour map, as the inventory icon is; a pixel it maps to 0 stays see-through.
  if (colorMap) sheet.frames = sheet.frames.map((row) => row.map((pixels) => pixels.map((index) => (index ? colorMap[index] : 0))));
  const info = writeSheet(ctx.out, `${folder}/${file}.png`, sheet, palette);
  return { ...info, restTop: Math.min(...dc6.frames.map((row) => row[row.length - 1].box.top)) };
}

/**
 * An object's modes, trimmed to the frames objects.txt plays (they often share one DCC across modes), each with the
 * light objects.txt gives it in that mode (Lit0-2 in missiles.txt's subtiles, Red/Green/Blue), if any.
 */
function extractObject(ctx: Context, name: string, row: Row) {
  // Act is a bitmask of the acts the object appears in; draw it with the first one's palette.
  const act = Math.max(0, Math.log2(Number(row.Act) & -Number(row.Act)));
  const palette = ctx.palette(`act${act + 1}`);
  const modes: Record<string, SheetInfo & { light?: { radius: number; color: number } }> = {};
  OBJECT_MODES.forEach((mode, i) => {
    const count = Number(row[`FrameCnt${i}`]);
    if (row[`Mode${i}`] !== '1' || !count) return;
    const sheet = composite(ctx.archives, `data\\global\\objects\\${row.Token}`, row.Token, mode, 'HTH', () => 'LIT');
    const trimmed = sheet && cropSheet(sheet, Number(row[`Start${i}`]), count);
    if (!trimmed) return;
    const radius = Number(row[`Lit${i}`]) || 0;
    const light = radius > 0 ? { radius, color: (Number(row.Red) << 16) | (Number(row.Green) << 8) | Number(row.Blue) } : undefined;
    modes[mode] = { ...writeSheet(ctx.out, `items/${name}-${mode}.png`, trimmed, palette), ...(light && { light }) };
  });
  return modes;
}

/** Keeps frames [start, start + count) of every direction, cropped to the pixels they draw. */
function cropSheet(sheet: Sheet, start: number, count: number): Sheet | null {
  const frames = sheet.frames.map((row) => row.slice(start, start + count));
  const { width } = sheet.box;
  let left = Infinity;
  let top = Infinity;
  let right = -1;
  let bottom = -1;
  for (const pixels of frames.flat()) {
    pixels.forEach((index, i) => {
      if (!index) return;
      const x = i % width;
      const y = Math.floor(i / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    });
  }
  if (right < 0) return null;
  const box = { left: sheet.box.left + left, top: sheet.box.top + top, width: right - left + 1, height: bottom - top + 1 };
  const cropped = frames.map((row) =>
    row.map((pixels) => {
      const out = new Uint8Array(box.width * box.height);
      for (let y = 0; y < box.height; y++) {
        const from = (top + y) * width + left;
        out.set(pixels.subarray(from, from + box.width), y * box.width);
      }
      return out;
    }),
  );
  return { directions: sheet.directions, framesPerDirection: frames[0].length, box, frames: cropped };
}
