// HOR-4429. The Warlock's files, made from a D2R install that has him: his body (render/, drawn from the HD model), his
// demons and missiles (D2's own DCCs), his interface (hdUi.ts), his private spell colours and drawn effects
// (warlockColors.ts, effects.ts) and his class items' properties (D2R's own tables, read as an extraction reads
// 1.14's), with his rows of the five classic manifests in warlock.json (rows.ts). What the extraction's Warlock part
// (tools/extract-warlock.ts) writes and the local preview serves. Never a classic file: classic installs are untouched.
import { inflateSync } from 'node:zlib';
import { decodeDc6 } from '../../src/d2/dc6.ts';
import { decodeDcc } from '../../src/d2/dcc.ts';
import { colorSpell, privateName, spellSheets, type SpellSheet } from '../../src/game/classes/warlockSpellSheets.ts';
import { D2R_UNIQUES, GRIMOIRE_UNIQUES, GRIMOIRES, WARLOCK_RUNEWORDS, WARLOCK_SET_ITEMS } from '../../src/game/classes/warlockItems.ts';
import { decodePng } from '../../src/game/png.ts';
import { RUNES } from '../../src/game/runewordList.ts';
import type { Archives } from '../archives.ts';
import { adaptTable, parseTable, serializeTable, TABLES } from '../casc/tables.ts';
import type { itemArt } from '../extract-items.ts';
import { tiles } from '../extract-ui.ts';
import { extractItemStats } from '../item-stats.ts';
import { composite, createContext, dccSheet, type Sheet } from '../lib.ts';
import { encodePng } from '../png.ts';
import { abyssFloor, sigil, warlockEffects } from './effects.ts';
import { warlockUI } from './hdUi.ts';
import type { BodySheet } from './render/index.ts';
import { rowsOver } from './rows.ts';
import type { CampfireSheet } from './render/campfire.ts';

/** His HD model's skeleton: an install without it hasn't him. */
export const WARLOCK_SKELETON = 'data:data/hd/character/player/warlock/skeleton/warlock.skeleton';

export interface WarlockSource {
  /** The install's archives, as the extraction reads them (1.14's paths and formats: casc/archives.ts). */
  archives: Archives;
  /** A file of D2R's storage by its own name (data:data/...), as it is: his HD art and D2R's full tables. */
  raw(name: string): Uint8Array | null;
  /** The classic manifest `name` (classes, ui, missiles, items, itemstats), a fresh copy to add his rows to. */
  base(name: string): any;
  /** A classic file of the extraction (a missile's sheet he recolours), by its path under d2/. */
  classicFile(path: string): Uint8Array;
  /** His body, drawn from the HD model (render/index.ts renderWarlockBody). */
  body: BodySheet[];
  /** His five parts at the campfire's hero select, drawn from the HD model (render/campfire.ts renderWarlockCampfire). */
  campfire: CampfireSheet[];
  /**
   * The art writer D2R's other new uniques and set items are drawn with, into warlock/items/ (HOR-9458: extract-items.ts
   * itemArt, D2's own inventory art for them, as D2R's legacy look has it). None leaves them out (a test's build).
   */
  itemArt?: ReturnType<typeof itemArt>;
}

/**
 * Where he stands at the campfire (D2's draw point on the 800 × 600 screen): in front of the ring, left of the fire, on
 * the open ground the seven leave. His hit box is his whole idle frame; where it overlaps the Assassin's, behind him, he
 * wins as the one in front (heroSelect.ts heroAt).
 */
const CAMPFIRE_SPOT = { x: 215, y: 530 };

/** Every file of his by its path under d2/: warlock/*.png and warlock.json. */
export async function buildWarlock({ archives: archive, raw, base, classicFile, body, campfire, itemArt: art }: WarlockSource): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  const palette = createContext(archive, '').palette('ACT1');
  // Encode in memory so that the input folders remain read-only.
  function image(key: string, sheet: Sheet) {
    const { directions, framesPerDirection, box, frames } = sheet;
    const { width, height } = box;
    const stride = width * framesPerDirection;
    const rgba = new Uint8Array(stride * height * directions * 4);
    frames.forEach((row, d) =>
      row.forEach((frame, f) => {
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const index = frame[y * width + x];
            if (index) rgba.set(palette[index], 4 * ((d * height + y) * stride + f * width + x));
          }
      }),
    );
    const file = 'warlock/' + key + '.png';
    files.set(file, encodePng(stride, height * directions, rgba));
    return { file, directions, framesPerDirection, frameWidth: width, frameHeight: height, originX: -box.left, originY: -box.top };
  }
  function read(path: string) {
    const bytes = raw('data:data/global/' + path);
    if (!bytes) throw Error('Missing D2R art: ' + path);
    return bytes;
  }
  const classes = base('classes'),
    ui = base('ui'),
    missiles = base('missiles');
  classes.warlock = {};
  for (const [mode, key, fps] of [
    ['NU', 'neutral', 15],
    ['RN', 'run', 24],
    ['SC', 'cast', 24],
    ['A1', 'attack1', 25],
    ['DT', 'death', 22],
    ['GH', 'gethit', 25],
    ['KK', 'kick', 25],
    ['BL', 'block', 25],
  ] as const) {
    const sheet = body.find((b) => b.mode === mode);
    if (!sheet || sheet.directions !== 16) throw Error('Missing 16-direction HD body for ' + mode);
    const { rgba, mode: _, ...meta } = sheet;
    const file = 'warlock/' + key + '.png';
    files.set(file, encodePng(meta.frameWidth * meta.framesPerDirection, meta.frameHeight * 16, rgba));
    classes.warlock[mode] = { ...meta, fps, file };
  }
  classes.warGoatman = {};
  for (const mode of ['NU', 'WL', 'A1', 'DT']) {
    const sheet = composite(archive, 'data/global/monsters/GM', 'GM', mode, mode === 'DT' ? 'HTH' : '2HS', (part) => (part === 'RH' ? 'BTX' : 'LIT'), palette);
    if (!sheet) throw Error('Missing Goatman ' + mode);
    const key = 'goat-' + mode;
    classes.warGoatman[mode] = { ...image(key, sheet), fps: mode === 'NU' ? 10 : 20 };
  }
  // His Tainted and Defiler: monstats.txt's warbighead (BH) and warputriddefiler (45), D2's own looks.
  for (const [unit, token] of [['warTainted', 'BH'], ['warDefiler', '45']] as const) {
    classes[unit] = {};
    for (const mode of ['NU', 'WL', 'A1', 'DT']) {
      const sheet = composite(archive, 'data/global/monsters/' + token, token, mode, 'HTH', () => 'LIT', palette);
      if (!sheet) throw Error('Missing ' + unit + ' ' + mode);
      classes[unit][mode] = { ...image(unit + '-' + mode, sheet), fps: mode === 'NU' ? 10 : 20 };
    }
  }
  for (const [id, path] of Object.entries({
    miasmabolt: 'missiles/HolyBoltMissile',
    miasmapuff: 'missiles/PoisonSmokePuff',
    ringoffire: 'missiles/fireball',
    warlock_fire_cast_1: 'overlays/warlock_fire_cast_1',
    warlock_shadow_cast_1: 'overlays/warlock_shadow_cast_1',
    warlockdemonground: 'overlays/warlockdemonground',
  })) {
    const sheet = image(id, dccSheet(decodeDcc(read(path + '.dcc'))));
    missiles[id] = { ...sheet, fps: 25, blend: 'add', classes: ['warlock'], loopStart: 0, loopEnd: sheet.framesPerDirection - 1 };
  }
  const items = base('items');
  const tree = decodeDc6(read('ui/spells/skltree_w_back.dc6')).frames[0];
  const frames = [4, 8, 12].map((i) => tiles(tree.slice(i, i + 4), palette).rgba);
  const pages = warlockUI(
    (path) => {
      const b = raw('data:data/' + path);
      if (!b) throw Error('Missing D2R art ' + path);
      return b;
    },
    palette,
    files,
    items,
    missiles,
    frames,
  );
  ui.skillIcons.sheets.war = { file: 'warlock/icons.png', columns: 10, count: 60 };
  for (const [name, frame, page, row, column] of [
    ['Summon Goatman', 2, 1, 1, 3],
    ['Demonic Mastery', 0, 1, 1, 1],
    ['Blood Oath', 4, 1, 2, 1],
    ['Death Mark', 6, 1, 2, 2],
    ['Summon Tainted', 8, 1, 3, 3],
    ['Blood Boil', 14, 1, 4, 2],
    ['Summon Defiler', 10, 1, 4, 3],
    ['Engorge', 12, 1, 5, 2],
    ['Consume', 16, 1, 6, 1],
    ['Bind Demon', 18, 1, 6, 3],
    ['Cleave', 36, 2, 2, 2],
    ['Miasma Bolt', 46, 3, 1, 3],
    ['Ring of Fire', 42, 3, 2, 1],
    ['Levitation Mastery', 20, 2, 1, 1],
    ['Hex: Bane', 24, 2, 1, 3],
    ['Echoing Strike', 30, 2, 3, 1],
    ['Hex: Purge', 32, 2, 3, 3],
    ['Blade Warp', 34, 2, 4, 1],
    ['Psychic Ward', 22, 2, 4, 2],
    ['Eldritch Blast', 28, 2, 5, 2],
    ['Hex: Siphon', 26, 2, 5, 3],
    ['Mirrored Blades', 38, 2, 6, 2],
    ['Sigil: Lethargy', 40, 3, 2, 2],
    ['Miasma Chain', 52, 3, 3, 3],
    ['Sigil: Rancor', 44, 3, 3, 2],
    ['Flame Wave', 50, 3, 4, 1],
    ['Sigil: Death', 48, 3, 5, 2],
    ['Enhanced Entropy', 54, 3, 5, 3],
    ['Apocalypse', 56, 3, 6, 1],
    ['Abyss', 58, 3, 6, 3],
  ] as const) {
    ui.skillIcons.skills[name] = { sheet: 'war', frame, page, row, column };
  }
  const tabs = 'warlock/tabs.png';
  const { width, height, rgba } = tiles(tree.slice(0, 4), palette);
  files.set(tabs, encodePng(width, height, rgba));
  ui.classTrees.warlock = { tabs, pages, labels: ['Demon', 'Eldritch', 'Chaos'] };
  // His class items' properties (warlockItems.ts), read from D2R's tables as an extraction reads 1.14's, and laid over
  // the served itemstats.json: the classic rows win where both have one, so nothing classic changes. D2R's excel\base\
  // copies (what cascArchives reads first) hold his items disabled, so these come from its full tables, his rows alone
  // where the extractor reads 1.14's count (setitems, sets) or needs no others.
  const itemstats = base('itemstats');
  {
    // His, with the uniques that carry his skills (HOR-9458), which the extractor reads alone from D2R's full tables.
    const uniques = [...GRIMOIRE_UNIQUES, ...D2R_UNIQUES];
    const setItems = WARLOCK_SET_ITEMS;
    const sets = [...new Set(WARLOCK_SET_ITEMS.map((item) => item.set))];
    const own: Record<string, (row: Record<string, string>) => boolean> = {
      uniqueitems: (row) => uniques.some((g) => (g.index ?? g.name) === row.index),
      setitems: (row) => setItems.some((s) => s.name === row.index?.trim()),
      sets: (row) => sets.includes(row.index),
      runes: (row) => WARLOCK_RUNEWORDS.some((r) => r.key === row.Name),
    };
    const full = new Set(['armor', 'weapons', 'misc', 'itemstatcost', 'properties', 'skills', 'skilldesc', 'itemtypes', 'charstats']);
    // A D2R table whole: past the row count a 1.14 table's rule keeps (TABLES rows), each row by its columns.
    const fullTable = (name: string) => {
      const rule = TABLES[name];
      const rows = rule?.rows;
      if (rule) delete rule.rows;
      try {
        return parseTable(adaptTable(name, raw(`data:data/global/excel/${name}.txt`)!, archive));
      } finally {
        if (rule && rows !== undefined) rule.rows = rows;
      }
    };
    const rowsOf = (table: ReturnType<typeof fullTable>) => table.rows.map((row) => Object.fromEntries(table.columns.map((column, i) => [column, row[i]])));
    const reading = {
      ...archive,
      read(path: string) {
        const name = /^data\\global\\excel\\([^\\]+)\.txt$/i.exec(path)?.[1].toLowerCase();
        if (!name || !(name in own || full.has(name))) return archive.read(path);
        const table = fullTable(name);
        const keep = own[name];
        if (keep) table.rows = table.rows.filter((row) => keep(Object.fromEntries(table.columns.map((column, i) => [column, row[i]]))));
        return serializeTable(table);
      },
    };
    let read: Record<string, unknown> | null = null;
    const reader = { ...createContext(reading, ''), writeManifest: (_name: string, data: unknown) => void (read = data as Record<string, unknown>) };
    // Horazon's other four pieces, and the uniques with his skills, are on classic bases.
    const classicBases: Record<string, string> = {
      Demonhead: 'usk',
      'Russet Armor': 'xpl',
      'Demonhide Gloves': 'xlg',
      'Legend Sword': '72h',
      'Mithril Point': '7di',
      Ring: 'rin',
      Amulet: 'amu',
    };
    extractItemStats(
      reader,
      Object.fromEntries(uniques.map((g): [string, [string, string]] => [g.name, [g.index ?? g.name, g.base]])),
      { ...Object.fromEntries(GRIMOIRES.map((g) => [g.name, g.code])), ...classicBases },
      Object.fromEntries(setItems.map((s): [string, [string, string]] => [s.name, [s.name, s.base]])),
      Object.fromEntries(sets.map((set) => [set, set])),
      Object.fromEntries(WARLOCK_RUNEWORDS.map((r) => [r.name, r.key])),
      Object.fromEntries(RUNES.map((rune) => [rune.name, rune.code])),
      Object.fromEntries(WARLOCK_RUNEWORDS.map((r) => [r.name, r.runes])),
    );
    // The stats his items add that 1.14 lacks (magic pierce and mastery): their words are D2R's string table's
    // (item-modifiers.json), which the 1.14 reader doesn't read, so it left them blank. Taken here, in D2's form; a stat
    // the served itemstats.json describes already (the Sunders', tools/d2r-items.ts) keeps its words.
    const added = (read as { stats?: Record<string, { pos: string; neg: string }> } | null)?.stats ?? {};
    const words = Object.fromEntries(
      (JSON.parse(new TextDecoder().decode(raw('data:data/local/lng/strings/item-modifiers.json')!).replace(/^\uFEFF/, '')) as { Key: string; enUS: string }[]).map((row) => [row.Key, row.enUS]),
    );
    const costRows = rowsOf(fullTable('itemstatcost'));
    for (const [stat, desc] of Object.entries(added)) {
      if (itemstats.stats?.[stat]) continue;
      const row = costRows.find((r) => r.Stat === stat);
      if (row && words[row.descstrpos]) desc.pos = words[row.descstrpos];
      if (row && words[row.descstrneg]) desc.neg = words[row.descstrneg];
    }
    for (const [key, value] of Object.entries(read ?? {}))
      if (value && typeof value === 'object' && !Array.isArray(value)) itemstats[key] = { ...value, ...(itemstats[key] ?? {}) };
    // The uniques with his skills in D2's own inventory art (HOR-9458): each its row's invfile or its base's, in its
    // invtransform colour, as a classic unique's (extract-items.ts itemArt), into warlock/items/.
    if (art) {
      const uniqueRows = rowsOf(fullTable('uniqueitems')).filter((row) => row.enabled === '1');
      for (const item of D2R_UNIQUES) {
        const row = uniqueRows.find((r) => r.index === (item.index ?? item.name));
        const base = art.items.get(classicBases[item.base]);
        const entry = row && base && art.unique(row, base, item.base);
        if (!entry) throw new Error(`D2R's ${item.name}: no art (${item.index ?? item.name} on ${item.base})`);
        items.uniques[item.name] = entry;
      }
    }
    // His class row, eighth as D2R's charstats.txt has it (itemStats.ts D2_CLASSES): its words are in D2R's string
    // tables, which the 1.14 reader doesn't read, so they're written here, in D2's form.
    type ClassRow = { code: string; allSkills: string; tabs: string[]; only: string };
    const warlock = ((read as { classes?: ClassRow[] } | null)?.classes ?? []).find((row) => row.code === 'war');
    if (warlock && !itemstats.classes.some((row: ClassRow) => row.code === 'war'))
      itemstats.classes.push({
        ...warlock,
        allSkills: 'to Warlock Skill Levels',
        tabs: ['+%d to Demon Skills', '+%d to Eldritch Skills', '+%d to Chaos Skills'],
        only: '(Warlock Only)',
      });
  }

  // Never recolor a shared sheet or its manifest row. Only the local Warlock
  // loads these private names, even when both heroes use the same source file.
  for (const key of Object.keys(spellSheets) as SpellSheet[]) {
    const name = privateName(key);
    const file = 'warlock/' + name + '.png';
    if (key === 'tear' || key === 'lethargy' || key === 'rancor' || key === 'death') {
      const { pixels, ...sheet } = key === 'tear' ? abyssFloor() : sigil(key);
      files.set(file, encodePng(sheet.frameWidth * sheet.framesPerDirection, sheet.frameHeight, pixels));
      missiles[name] = { ...sheet, file, classes: ['warlock'] };
      continue;
    }
    const source = missiles[spellSheets[key][0]];
    if (!source) continue;
    const { width, height, data } = await decodePng(files.get(source.file) ?? classicFile(source.file), async (zipped) => inflateSync(zipped));
    files.set(file, encodePng(width, height, colorSpell(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), key)));
    missiles[name] = { ...source, file, classes: ['warlock'] };
  }

  for (const [key, { pixels, ...sheet }] of Object.entries(warlockEffects())) {
    const name = 'warlock-' + key;
    const file = 'warlock/' + name + '.png';
    files.set(file, encodePng(sheet.frameWidth * sheet.framesPerDirection, sheet.frameHeight, pixels));
    missiles[name] = { ...sheet, file, directions: 1, fps: 30, blend: 'add', classes: ['warlock'] };
  }

  // His place at the campfire (HOR-4429): LoD's hero select reads each hero's five parts from frontend.json; his come from
  // D2R's own campfire clips. D2R's own line for him under it, from the install's strings, as the seven's come from D2's.
  const frontend = base('frontend');
  const part = (mode: CampfireSheet['mode']) => {
    const sheet = campfire.find((c) => c.mode === mode);
    if (!sheet) throw Error('Missing campfire part ' + mode);
    const file = 'warlock/campfire-' + mode + '.png';
    files.set(file, encodePng(sheet.width * sheet.frames, sheet.height, sheet.rgba));
    const { frames, fps, width, height, originX, originY } = sheet;
    return { file, frames, columns: frames, width, height, originX, originY, fps };
  };
  const idle = part('idle');
  const { x, y } = CAMPFIRE_SPOT;
  frontend.heroSelect.heroes.warlock = {
    x,
    y,
    idle,
    hover: part('hover'),
    forward: part('forward'),
    selected: part('selected'),
    back: part('back'),
    hit: [x - idle.originX, y - idle.originY, idle.width, idle.height],
    ...(warlockDescription(raw) && { description: warlockDescription(raw) }),
  };

  // His rows of each classic manifest, which the game lays back over it: a classic value changed throws (rowsOver).
  const rows = Object.fromEntries(Object.entries({ classes, ui, missiles, items, itemstats, frontend }).map(([name, data]) => [name, rowsOver(base(name), data, name)]));
  files.set('warlock.json', new TextEncoder().encode(JSON.stringify({ installed: true, rows })));
  return files;
}

/** D2R's line for him at its hero select (strWarlockDesc), in English as the seven's are, or null where it lacks it. */
function warlockDescription(raw: (name: string) => Uint8Array | null): string | null {
  const bytes = raw('data:data/local/lng/strings/ui.json');
  if (!bytes) return null;
  const rows = JSON.parse(new TextDecoder().decode(bytes).replace(/^\uFEFF/, '')) as { Key: string; enUS?: string }[];
  const line = rows.find((row) => row.Key === 'strWarlockDesc')?.enUS;
  return typeof line === 'string' && line.trim() ? line.trim() : null;
}
