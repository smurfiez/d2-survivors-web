// The seven player classes in every D2 mode holding fitting gear, plus the Druid's shapeshift forms and
// the Necromancer's and Druid's summons → public/d2/classes.json + sprites/classes/*.png
import { createHash } from 'node:crypto';
import { clockwise, parseCof } from '../src/d2/cof.ts';
import { animFps, column, composite, decodedOrSkip, layerEffects, readAnimData, writeSheet, type Context, type Palette, type Sheet, type SheetInfo } from './lib.ts';

// plrmode.txt (monmode.txt is a subset). Sequences (SQ) such as Whirlwind and knockback (KB) replay
// these frames, so they have no COFs of their own.
const MODES = ['NU', 'WL', 'RN', 'GH', 'TN', 'TW', 'A1', 'A2', 'BL', 'SC', 'TH', 'KK', 'S1', 'S2', 'S3', 'S4'];
// A player's death is one whole-body layer that only exists empty-handed, whatever they hold.
const DEATH_MODES = ['DT', 'DD'];
const ARMOR_LAYERS = ['TR', 'LG', 'RA', 'LA', 'S1', 'S2'];

export interface Loadout {
  /** weaponclass.txt code the items are held with (2HS for a two-handed grip, 1SS/HT2 for one in each hand). */
  weaponClass: string;
  /** weapons.txt / armor.txt item codes by layer: RH right hand, LH left hand (bows, a second weapon), SH shield. */
  items: Partial<Record<'RH' | 'LH' | 'SH', string>>;
}

// By plrtype.txt name. Mostly each class's starting gear; the first loadout is the class's default look.
export const CLASSES: Record<string, Loadout[]> = {
  amazon: [
    { weaponClass: 'BOW', items: { LH: 'sbw' } },
    { weaponClass: '1HT', items: { RH: 'jav', SH: 'buc' } },
  ],
  assassin: [
    { weaponClass: 'HT1', items: { RH: 'ktr' } },
    { weaponClass: 'HT2', items: { RH: 'ktr', LH: 'ktr' } },
  ],
  // Whirlwind is a sequence over A1, classically with a two-handed sword; only dual wielding has S3/S4.
  barbarian: [
    { weaponClass: '1HS', items: { RH: 'hax', SH: 'buc' } },
    { weaponClass: '2HS', items: { RH: 'gsd' } },
    { weaponClass: '1SS', items: { RH: 'hax', LH: 'hax' } },
  ],
  druid: [{ weaponClass: '1HS', items: { RH: 'clb', SH: 'buc' } }],
  necromancer: [
    { weaponClass: '1HS', items: { RH: 'wnd' } },
    { weaponClass: 'STF', items: { RH: 'bst' } },
  ],
  paladin: [{ weaponClass: '1HS', items: { RH: 'ssd', SH: 'buc' } }],
  sorceress: [
    { weaponClass: 'STF', items: { RH: 'sst' } },
    { weaponClass: 'HTH', items: {} },
  ],
};

// The Druid's shapeshift forms and the Necromancer's and Druid's summons, by monstats.txt Id.
export const SUMMONS: Record<string, string> = {
  // The Sorceress's Hydra: a turret her own module draws from its D2 modes (NU, its spit A1, DT).
  hydra: 'hydra1',
  valkyrie: 'valkyrie', // the Amazon's; only her DT sheet (a spear salute) has a body, the rest are D2 placeholders
  werewolf: 'wolf',
  werebear: 'bear',
  raven: 'druidhawk',
  poisonCreeper: 'plaguepoppy',
  carrionVine: 'cycleoflife', // skills.txt Cycle of Life's summon
  solarCreeper: 'vinecreature', // skills.txt Vines' summon
  spiritWolf: 'spiritwolf',
  direWolf: 'fenris',
  grizzly: 'druidbear',
  oakSage: 'oaksage',
  heartOfWolverine: 'heartofwolverine',
  spiritOfBarbs: 'spiritofbarbs',
  skeleton: 'necroskeleton',
  skeletalMage: 'necromage',
  clayGolem: 'claygolem',
  bloodGolem: 'bloodgolem',
  ironGolem: 'irongolem',
  fireGolem: 'firegolem',
  // The Necromancer's Bone Prison: D2 raises its four pieces of bone wall as monsters (Diablo's prison is made of the
  // same), so they're his units, drawn by his module rising (S1), standing (NU) and crumbling (DT).
  bonePrison1: 'boneprison1',
  bonePrison2: 'boneprison2',
  bonePrison3: 'boneprison3',
  bonePrison4: 'boneprison4',
  // The Assassin's traps. Lightning and Death Sentry wear Charged Bolt Sentry's art (all three are monstats code LG),
  // Wake of Inferno Wake of Fire's (E9), so only one of each is extracted. D2 draws the sentries' metal bodies 50%
  // see-through (COF draw effect 1) under additive orbs; the blade creeper is solid.
  chargeBoltSentry: 'chargeboltsentry',
  wakeOfDestruction: 'wakeofdestruction',
  bladeCreeper: 'bladecreeper',
};

/**
 * Monsters a skill raises beside its skills.txt summon, extracted as SUMMONS are (HOR-1284): the Hydra's other two
 * heads. D2's cast raises three monsters (D2MOO SkillSor.cpp SKILLS_SrvDo144_Hydra: hcIdx summon + 0, 1, 2), monstats
 * hydra1, hydra2 and hydra3, each its own art (Code HX, 21, HZ). Apart from SUMMONS, which the sounds read too
 * (extract-audio.ts: a summon's by the skill naming it, and none names these two), so that part extracts as before.
 */
export const SUMMONED_ALONGSIDE: Record<string, string> = {
  hydra2: 'hydra2',
  hydra3: 'hydra3',
};

/**
 * Summons that wear their element (HOR-879): the Necromancer's skeletal mages show it on their hands, monstats2
 * necromage's S4 and S5 (S4v/S5v "pos,cld,fir,lht"), additive light over the bones, the parts the hostile Returned,
 * Bone, Burning Dead and Horror Mages wear one each of (skmage_pois/cld/fir/lht). D2 sets the part's variant by the
 * element the mage is raised with, so each element is a look of its own, by the game's Element; the summon's own
 * name keeps the first listed (poison), for a game from before HOR-879. The parts are see-through, but these keep
 * them: they're the look (a solid body leaves its other see-through extras out, below).
 */
export const SUMMON_ELEMENTS: Record<string, { parts: string[]; looks: Record<string, string> }> = {
  skeletalMage: {
    parts: ['S4', 'S5'],
    looks: { fire: 'fir', cold: 'cld', lightning: 'lht', poison: 'pos' },
  },
};

/** The classes.json unit of a summon's look in `element` (SUMMON_ELEMENTS): skeletalMage → skeletalMageFire. */
export const elementLook = (summon: string, element: string) => `${summon}${element[0].toUpperCase()}${element.slice(1)}`;

type Anims = Record<string, SheetInfo>;

export function extractClasses(ctx: Context) {
  const palette = ctx.palette('act1');
  const write = sheetWriter(ctx, palette);
  // Each sheet plays at its COF's animdata.d2 speed (a player's idle at half D2's 25 fps, a Clay Golem's idle at 3.9);
  // a COF animdata.d2 has no record of keeps the game's own rate. Monster codes are lowercase (fg), the records not.
  const animData = readAnimData(ctx.archives);
  const rate = (cof: string) => {
    const record = animData.get(cof.toUpperCase());
    return record ? { fps: animFps(record) } : {};
  };
  const manifest: Record<string, Anims> = {};

  const tokens = new Map(ctx.readTable('data\\global\\excel\\plrtype.txt').map((r) => [r.Name.toLowerCase(), r.Token]));
  const itemGraphics = new Map(
    [...ctx.readTable('data\\global\\excel\\weapons.txt'), ...ctx.readTable('data\\global\\excel\\armor.txt')].map((r) => [
      r.code,
      (r.alternategfx || r.code).toUpperCase(),
    ]),
  );

  for (const [name, loadouts] of Object.entries(CLASSES)) {
    const token = tokens.get(name);
    if (!token) throw new Error(`${name} is not in plrtype.txt`);
    const folder = `data\\global\\chars\\${token}`;
    // The Assassin's empty hands are layers of their own (claws replace them); everyone else's are part of the arms.
    const bareHand = ctx.archives.read(`${folder}\\LH\\${token}LHLITNUHTH.dcc`) ? 'LIT' : null;
    const anims: Anims = {};
    const draw = (mode: string, loadout: Loadout) => {
      const items: Record<string, string | undefined> = Object.fromEntries(
        Object.entries(loadout.items).map(([layer, code]) => [layer, itemGraphics.get(code)]),
      );
      // LIT armor and no helm: each class's plain look.
      const variant = (component: string) => {
        if (component === 'HD' || ARMOR_LAYERS.includes(component)) return 'LIT';
        if (component === 'RH' || component === 'LH') return items[component] ?? bareHand;
        return items[component] ?? null;
      };
      const sheet = sameAsNeighbours(composite(ctx.archives, folder, token, mode, loadout.weaponClass, variant));
      const key = `${loadout.weaponClass}-${mode}`;
      if (sheet) anims[key] = { ...write(`sprites/classes/${name}-${key}.png`, sheet), ...rate(`${token}${mode}${loadout.weaponClass}`) };
    };

    for (const loadout of loadouts) for (const mode of MODES) draw(mode, loadout);
    for (const mode of DEATH_MODES) draw(mode, { weaponClass: 'HTH', items: {} });
    manifest[name] = withDefaults(anims, loadouts[0].weaponClass);
  }

  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  for (const [name, id] of Object.entries({ ...SUMMONS, ...SUMMONED_ALONGSIDE })) {
    const stats = monstats.find((r) => r.Id === id);
    const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
    if (!stats || !looks) {
      console.warn(`skip ${name}: ${id} not in monstats`);
      continue;
    }
    const token = stats.Code;
    const weaponClass = looks.BaseW.toUpperCase();
    // monstats2 lists the variants each layer can use (none listed means LIT); take the first that draws something.
    const variant = (component: string) => {
      if (looks[component] !== '1') return null;
      const list = column(looks, `${component}v`).replace(/"/g, '').split(',');
      return list.find((v) => v && v !== 'nil') ?? (list[0] ? null : 'LIT');
    };
    const folder = `data\\global\\monsters\\${token}`;
    const elements = SUMMON_ELEMENTS[name];
    /** The summon's modes as `unit`, its element parts (SUMMON_ELEMENTS) in `part` variant when given. */
    const drawUnit = (unit: string, part?: string) => {
      const anims: Anims = {};
      const kept = (component: string) => !!elements?.parts.includes(component);
      const pick = (component: string) => (part && kept(component) && looks[component] === '1' ? part : variant(component));
      for (const mode of [...MODES, ...DEATH_MODES]) {
        const cofPath = `${folder}\\COF\\${token}${mode}${weaponClass}.cof`;
        const cof = ctx.archives.read(cofPath);
        // One that doesn't decode is left out, as one the install lacks (HOR-2747).
        if (!cof || !decodedOrSkip(cofPath, () => parseCof(cof))) continue;
        // Units that are nothing but see-through layers (the Assassin's sentries, half-transparent bodies under additive
        // orbs; the Druid's spirits and the Fire Golem, all additive light) draw each by its D2 draw effect (lib.ts
        // drawEffect). A solid body leaves its see-through extras (auras, orbs) out: they'd grow those sheets several
        // times over (the Grizzly's S1 to near the 4096 px limit). A summon's element parts stay (SUMMON_ELEMENTS).
        const effects = layerEffects(cof);
        const solid = parseCof(cof).layers.some((l) => effects.get(l.component) === null && variant(l.component));
        const sheet = sameAsNeighbours(
          composite(ctx.archives, folder, token, mode, weaponClass, (c) => (solid && effects.get(c) !== null && !kept(c) ? null : pick(c)), palette),
        );
        const key = `${weaponClass}-${mode}`;
        // A walk or run plays its rate at the summon's own pace (monstats Velocity, Run), which the game scales by the
        // floor it covers (sprites.ts walkRate).
        const pace = Number(stats[mode === 'RN' ? 'Run' : 'Velocity']) || 0;
        const velocity = (mode === 'WL' || mode === 'RN') && pace ? { velocity: pace } : {};
        if (sheet) anims[key] = { ...write(`sprites/classes/${unit}-${key}.png`, sheet), ...rate(`${token}${mode}${weaponClass}`), ...velocity };
      }
      manifest[unit] = withDefaults(anims, weaponClass);
    };
    drawUnit(name);
    for (const [element, part] of Object.entries(elements?.looks ?? {})) drawUnit(elementLook(name, element), part);
  }

  ctx.writeManifest('classes', manifest);
  const files = new Set(Object.values(manifest).flatMap((anims) => Object.values(anims).map((info) => info.file)));
  console.log('classes:', Object.keys(manifest).length, 'units,', files.size, 'sheets');
}

/**
 * Draws a direction its DCCs hold no art for as the nearest one they do (HOR-7986). A COF can list more directions than
 * its DCCs draw: the Raven's idle and flight (druidhawk, hk NU and WL) list 16 over DCCs of 8, as do the spirit wolves'
 * block and corpse (wf BL, DD) and Mephisto's spirit, and composite() draws one of those directions from the DCC
 * direction of its own number, which they don't have. Those eight came out empty, so a raven vanished whenever it flew
 * one of the in-between ways, SSW or WNW, and came back as it turned. D2 turns a unit's facing into each DCC's own count
 * of directions, so it draws the in-between ones as the next way round (clockwise() order), which is what's copied here.
 * Here and not in composite(), which every part's extraction runs: only Heroes' fingerprint moves, so players re-extract
 * that part alone.
 */
export function sameAsNeighbours(sheet: Sheet | null): Sheet | null {
  if (!sheet) return sheet;
  const blank = (d: number) => sheet.frames[d].every((frame) => !frame.some((index) => index));
  const order = clockwise(sheet.directions);
  if (order.length !== sheet.directions || order.every(blank)) return sheet;
  const fill = order.map((d, at) => {
    if (!blank(d)) return d;
    for (let step = 1; step < order.length; step++) {
      for (const way of [step, -step]) {
        const near = order[(at + way + order.length) % order.length];
        if (!blank(near)) return near;
      }
    }
    return d;
  });
  if (fill.every((d, at) => d === order[at])) return sheet;
  // Each direction's rows, by the direction whose art it takes.
  const source = Array.from({ length: sheet.directions }, (_, d) => fill[order.indexOf(d)]);
  const copy = <T>(rows: T[]) => source.map((d) => rows[d]);
  const filled: Sheet = { ...sheet, frames: copy(sheet.frames) };
  if (sheet.shadow) filled.shadow = copy(sheet.shadow);
  if (sheet.rgba) filled.rgba = copy(sheet.rgba);
  return filled;
}

/** Adds bare mode keys (NU, WL, DT, ...) for the default weapon class, plus the empty-handed death. */
function withDefaults(anims: Anims, weaponClass: string): Anims {
  const defaults: Anims = {};
  for (const mode of MODES) if (anims[`${weaponClass}-${mode}`]) defaults[mode] = anims[`${weaponClass}-${mode}`];
  for (const mode of DEATH_MODES) {
    const info = anims[`${weaponClass}-${mode}`] ?? anims[`HTH-${mode}`];
    if (info) defaults[mode] = info;
  }
  return { ...defaults, ...anims };
}

/** Writes each distinct sheet once, so identical animations (the Dire Wolf is a Spirit Wolf) share one PNG. */
function sheetWriter(ctx: Context, palette: Palette) {
  const written = new Map<string, SheetInfo>();
  return (file: string, sheet: Sheet) => {
    const hash = createHash('sha1').update(JSON.stringify([sheet.box, sheet.directions, sheet.framesPerDirection, !!sheet.rgba]));
    for (const row of sheet.rgba ?? sheet.frames) for (const pixels of row) hash.update(pixels);
    const key = hash.digest('hex');
    let info = written.get(key);
    if (!info) written.set(key, (info = writeSheet(ctx.out, file, sheet, palette)));
    return info;
  };
}

/** monstats2.txt spells some columns oddly (Rav, Lav), so match them case-insensitively. */
