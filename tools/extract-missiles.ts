// Spell art → public/d2/missiles.json + sprites/missiles/*.png, sprites/overlays/*.png
// Missiles come from missiles.txt (data\global\missiles\<CelFile>.dcc), overlays from overlay.txt
// (data\global\overlays\<Filename>.dcc); the manifest keys both by their row name.
// Monster missiles → public/d2/monster-missiles.json + sprites/monster-missiles/*.png: everything the monster catalog's
// monsters fire (extract-monsters.ts), packed tight, with the numbers the game flies them by. The game loads
// those per act.
import { decodeDcc } from '../src/d2/dcc.ts';
import type { MonsterCatalog, MonsterMissileInfo } from '../src/game/catalog.ts';
import { CHAR_CLASSES, dccSheet, decodedOrSkip, writePackedSheet, writeSheet, type Context, type Sheet, type SheetInfo } from './lib.ts';

export type MissileInfo = SheetInfo & MissilePlayback;

/** How a missile or overlay plays, whatever its sheet's layout. */
interface MissilePlayback {
  /** D2 plays missiles at 25 frames a second, scaled by AnimSpeed (overlays: AnimRate) over 16. */
  fps: number;
  /** D2 draws Trans missiles and overlays blended over the scene; additive is the closest match. */
  blend: 'add' | 'normal';
  /** Frames a lasting missile cycles through (LoopAnim, SubLoop/SubStart/SubStop); absent for one-shots. */
  loopStart?: number;
  loopEnd?: number;
  /** The missile it bursts into on impact (ExplosionMissile). */
  explosion?: string;
  /** The overlay it leaves on whatever it hits (ProgOverlay). */
  overlay?: string;
  /** The classes whose skills reach it; the game loads it with those classes (src/game/classes/skillArt.ts). Absent: untagged. */
  classes?: string[];
  /** The light it casts on the ground around it (missiles.txt Light/Flicker/Red/Green/Blue, overlay.txt Radius). */
  light?: MissileLight;
}

export interface MissileLight {
  /** D2 light radius: subtiles, the units of the player's light radius (13 at base). */
  radius: number;
  /** 0xRRGGBB. */
  color: number;
  /** How much the light wavers (missiles.txt Flicker); absent for a steady light. */
  flicker?: number;
}

// Left untagged: the Sorceress's skills from before per-class loading, and whatever no skills.txt column reaches. A
// class loads the untagged art its code draws (src/game/classes/skillArt.ts, `shared` and `skills`). The sub-missiles
// and explosions they link to come along.
const ROOTS = [
  'firebolt', // Fire Bolt
  'icebolt', // Ice Bolt
  'chargedbolt', // Charged Bolt
  'nova', // Nova
  'blaze', // Blaze, with its smaller client flames
  'firesmall',
  'firemedium',
  'firewallmaker', // Fire Wall
  'meteorcenter', // Meteor
  'frozenorb', // Frozen Orb
  'frozenorbexplode', // the orb's burst, which no column links to
  'chainlightning', // Chain Lightning
  'thunderstorm1', // Thunder Storm
];
const LINKS = [
  'ExplosionMissile',
  'SubMissile1',
  'SubMissile2',
  'SubMissile3',
  'HitSubMissile1',
  'HitSubMissile2',
  'HitSubMissile3',
  'HitSubMissile4',
  'CltSubMissile1',
  'CltSubMissile2',
  'CltSubMissile3',
  'CltHitSubMissile1',
  'CltHitSubMissile2',
  'CltHitSubMissile3',
  'CltHitSubMissile4',
];
// Static Field has no missile; its cast overlay (skills.txt castoverlay) is all the art it has.
// Holy Fire's hit and Charge's dash overlays: D2 draws them from code, so no skills.txt column reaches them; nor any
// reaches the full-set glow (states.txt fullsetgeneric's), which a hero restarted from level 99 wears (HOR-2278,
// src/game/glow.ts GLOW_OVERLAY).
const OVERLAYS = ['light_cast_1', 'hit_holyfire', 'charge', 'aura_fanatic'];
// Art a class's skills show that no skills.txt column reaches, tagged with that class: the Barbarian's thrown axes
// (Double Throw throws weapons, whose missile weapons.txt names) and the stun he leaves with War Cry. The Assassin's
// sentries fire through their own monster skills (BoltSentry, sentry lightning, mon inferno sentry...), which no class
// row names; her charge-ups' second and third charges, her Shadow Warrior's coming and going, the corpse her Death
// Sentry blows up and the stun of her Mind Blast are drawn from code. The Sorceress's Hydra spits its bolts through the
// summoned hydra's own skill, and her Chilling Armor fires its bolt from code when she's shot.
const CLASS_ROOTS: Record<string, { missiles: string[]; overlays: string[] }> = {
  sorceress: { missiles: ['hydra', 'chillingarmorbolt'], overlays: [] },
  barbarian: { missiles: ['throwaxe'], overlays: ['stun'] },
  // The Druid's vines (Poison Creeper, Carrion Vine, Solar Creeper): D2 hides their own empty bodies (states.txt
  // vine_beast) and its client draws these pods over them, walking, idle, biting and dying (HOR-2645). Only the vines'
  // monster skill CorpseCycler names one, and it isn't the Druid's row.
  druid: { missiles: ['vine beast walk 1', 'vine beast neutral', 'vine beast attack', 'vine beast death'], overlays: [] },
  assassin: {
    missiles: [
      'sentrychargedbolt',
      'sentrylightninghit',
      'wake of destruction maker',
      'inferno sentry 1',
      'inferno sentry 2',
      'deathsentryexplode',
      'corpseexplosion',
    ],
    overlays: [
      ...['damage', 'steal', 'other', 'fire', 'cold', 'lightning'].flatMap((kind) => [2, 3].map((n) => `progressive_${kind}_${n}`)),
      'death_sentry',
      'shadowwarriorappear',
      'assassinfistimpact',
      'stun',
    ],
  },
};

// Every class skill's missiles and overlays come too, tagged with the class, so a class module can use any of them.
const SKILL_MISSILES = ['srvmissile', 'srvmissilea', 'srvmissileb', 'srvmissilec', 'cltmissile', 'cltmissilea', 'cltmissileb', 'cltmissilec', 'cltmissiled'];
const SKILL_OVERLAYS = ['srvoverlay', 'tgtoverlay', 'castoverlay', 'cltoverlaya', 'cltoverlayb'];
// States a skill puts on (auras, curses, armors, war cries) and the states.txt overlays drawn while they last.
const SKILL_STATES = ['aurastate', 'auratargetstate', 'passivestate', 'State1', 'State2', 'State3'];
const STATE_OVERLAYS = ['overlay1', 'overlay2', 'overlay3', 'overlay4', 'castoverlay', 'removerlay', 'pgsvoverlay'];

// What D2's unique monster mods throw around, which no monster row names: Cold Enchanted's death nova, Lightning
// Enchanted's bolts when hit, Fire Enchanted's death blast, and Cursed's Amplify Damage on the player.
const MONSTER_MOD_MISSILES = ['coldunique', 'lightunique', 'explodingarrowexp'];
const MONSTER_MOD_OVERLAYS = ['curseamplifydamage', 'curse_hit'];
// Monster art D2 draws from code, which no monstats or skills.txt column the catalog reads names: Baal's teleport flash
// (Baal Teleport's cltmissileb), his clone's vanishing, and the summoning bolts that bring his Throne waves in; and the
// Diablo Clone's Armageddon's falling rock and its blast (HOR-406: Diablogeddon names its control and tail alone).
const MONSTER_CODE_MISSILES = ['baalteleport', 'baalclonedeath', 'baal spawn monsters', 'baal spawn monsters exp', 'diablogeddonrock', 'diablogeddonexplosion'];
/**
 * What D2 draws on any monster from code (src/game/cosmetics.ts COSMETIC_SHEETS, HOR-4951): its hit-mode overlays by
 * the class of its last hit (fire, cold, lightning, a Crushing Blow's, thorns'), and its burning state's flames. Packed
 * with the monsters' missiles, which the act loads with its monsters.
 */
export const WORLD_OVERLAYS = ['fire_hit', 'ice_explode', 'lightning', 'doubledamage1', 'hit_thorns', 'burning'];
/**
 * The blood D2 sprays from a monster as it's hit (HOR-4952), by monstats2 Bleed: BloodSmall and BloodLarge. Each comes
 * twice, as D2 draws it and green (`<name>-green`) for a monster whose localBlood is 2: D2 swaps the sprite's reds for
 * greens through its palette as it draws one, so the green copy is drawn with the act palette's red and green swapped.
 */
export const WORLD_BLOOD = ['blood1', 'blood2', 'bigblood1', 'bigblood2'];
/**
 * What D2 draws from code as a monster shatters (HOR-4953): the ice it bursts into, by monstats2 Height from the
 * Glacial Spike on (IceBreakSmall, IceBreakLarge twice, IceBreakSmoke), and the smoke.
 */
export const WORLD_ICE = ['monglacialspike', 'icebreaksmall', 'icebreakmedium', 'icebreaklarge', 'icebreaksmoke'];
/** The missiles the world draws on any monster, packed with theirs (src/game/cosmetics.ts COSMETIC_SHEETS). */
export const WORLD_MISSILES = [...WORLD_BLOOD, ...WORLD_ICE];

const D2_FPS = 25;

/**
 * missiles.txt rows an overlay.txt row shares the name of, which the manifest keys apart (the overlay keeps the name):
 * War Cry's shockwave (missile warcry, WarcryShockwave.dcc) beside its cast overlay (overlay warcry, WarcryHit.dcc).
 */
const MISSILE_KEYS: Record<string, string> = { warcry: 'warcryshockwave' };

interface Wanted {
  name: string;
  /** missiles or overlays */
  folder: string;
  cel: string;
  length: number;
  row: Record<string, string>;
  classes?: string[];
}

export async function extractMissiles(ctx: Context) {
  const palette = ctx.palette('act1');
  const missiles = new Map(ctx.readTable('data\\global\\excel\\missiles.txt').map((r) => [r.Missile, r]));
  const overlays = new Map(ctx.readTable('data\\global\\excel\\overlay.txt').map((r) => [r.overlay, r]));

  /** The missiles reachable from `roots` through their links, and the overlays they and `overlayRoots` show. */
  const reach = (roots: string[], overlayRoots: string[]) => {
    const found = new Set<string>();
    const shown = new Set(overlayRoots);
    const queue = [...roots];
    for (let name = queue.shift(); name; name = queue.shift()) {
      const row = missiles.get(name);
      if (!row || found.has(name)) continue;
      found.add(name);
      for (const link of LINKS) if (row[link]) queue.push(row[link]);
      if (row.ProgOverlay) shown.add(row.ProgOverlay);
    }
    return { missiles: found, overlays: shown };
  };

  // Shared roots stay untagged; everything else is tagged with the classes whose skills reach it.
  const shared = reach(ROOTS, OVERLAYS);
  const states = new Map(ctx.readTable('data\\global\\excel\\states.txt').map((r) => [r.state, r]));
  const skills = ctx.readTable('data\\global\\excel\\skills.txt');
  const perClass = new Map<string, ReturnType<typeof reach>>();
  for (const cls of Object.values(CHAR_CLASSES)) {
    const rows = skills.filter((s) => CHAR_CLASSES[s.charclass] === cls);
    const roots = [...rows.flatMap((s) => SKILL_MISSILES.map((c) => s[c])), ...(CLASS_ROOTS[cls]?.missiles ?? [])];
    const overlayRoots = [
      ...rows.flatMap((s) => [
        ...SKILL_OVERLAYS.map((c) => s[c]),
        ...SKILL_STATES.flatMap((c) => STATE_OVERLAYS.map((o) => states.get(s[c])?.[o])),
      ]),
      ...(CLASS_ROOTS[cls]?.overlays ?? []),
    ];
    perClass.set(cls, reach(roots.filter(Boolean), overlayRoots.filter((o): o is string => !!o && o !== 'null')));
  }
  const owners = (name: string, kind: 'missiles' | 'overlays') =>
    shared[kind].has(name) ? undefined : [...perClass].filter(([, r]) => r[kind].has(name)).map(([cls]) => cls);

  const wanted: Wanted[] = [];
  const missileNames = new Set([...shared.missiles, ...[...perClass.values()].flatMap((r) => [...r.missiles])]);
  const overlayNames = new Set([...shared.overlays, ...[...perClass.values()].flatMap((r) => [...r.overlays])]);
  for (const name of missileNames) {
    const row = missiles.get(name)!;
    if (row.CelFile && row.CelFile !== 'null') {
      wanted.push({ name: MISSILE_KEYS[name] ?? name, folder: 'missiles', cel: row.CelFile, length: Number(row.AnimLen), row, classes: owners(name, 'missiles') });
    }
  }
  for (const name of overlayNames) {
    const row = overlays.get(name);
    if (row?.Filename && row.Filename !== 'null') {
      wanted.push({ name, folder: 'overlays', cel: row.Filename, length: Number(row.Frames), row, classes: owners(name, 'overlays') });
    }
  }

  const manifest = writeArt(ctx, wanted, (key, sheet) => writeSheet(ctx.out, `sprites/${key.replace(/\\(.*\\)?/, '/')}.png`, sheet, palette));
  ctx.writeManifest('missiles', manifest);
  console.log('missiles:', Object.keys(manifest).length);
  await extractMonsterMissiles(ctx, missiles, overlays, reach);
}

/**
 * Writes the art of `wanted` with `write` (one sheet per DCC however many rows share it, cut to the longest animation
 * any of them plays) and returns their manifest entries.
 */
function writeArt<Art extends { framesPerDirection: number }>(ctx: Context, wanted: Wanted[], write: (key: string, sheet: Sheet) => Art) {
  const fileKey = (w: Wanted) => `${w.folder}\\${w.cel}`.toLowerCase();
  const lengths = new Map<string, number>();
  for (const w of wanted) lengths.set(fileKey(w), Math.max(lengths.get(fileKey(w)) ?? 0, w.length || Infinity));
  const sheets = new Map<string, Art | null>();
  for (const [key, length] of lengths) {
    const path = `data\\global\\${key}.dcc`;
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    const sheet = decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data && trimFrames(dccSheet(decodeDcc(data)), length);
    });
    sheets.set(key, sheet ? write(key, sheet) : null);
    if (!sheet) console.warn(`missing ${key}.dcc`);
  }

  const manifest: Record<string, Art & MissilePlayback> = {};
  for (const w of wanted) {
    const sheet = sheets.get(fileKey(w));
    if (!sheet) continue;
    const { row } = w;
    const classes = w.classes && { classes: w.classes };
    if (w.folder === 'overlays') {
      manifest[w.name] = { ...sheet, fps: fps(row.AnimRate), blend: blend(row.Trans), ...classes, ...light(row.Radius, row) };
      continue;
    }
    const last = Math.min(w.length || Infinity, sheet.framesPerDirection) - 1;
    const subLoop = row.SubLoop === '1';
    manifest[w.name] = {
      ...sheet,
      fps: fps(row.AnimSpeed),
      blend: blend(row.Trans),
      ...(row.LoopAnim === '1' && {
        loopStart: subLoop ? Number(row.SubStart) || 0 : 0,
        loopEnd: subLoop ? Math.min(Number(row.SubStop), last) : last,
      }),
      ...(row.ExplosionMissile && { explosion: row.ExplosionMissile }),
      ...(row.ProgOverlay && { overlay: row.ProgOverlay }),
      ...classes,
      ...light(row.Light, row),
    };
  }

  return manifest;
}

/** Everything the catalog's monsters fire, packed like monster sheets: Andariel's poison nova alone is 107 MB as uniform cells. */
async function extractMonsterMissiles(
  ctx: Context,
  missiles: Map<string, Record<string, string>>,
  overlays: Map<string, Record<string, string>>,
  reach: (roots: string[], overlayRoots: string[]) => { missiles: Set<string>; overlays: Set<string> },
) {
  const catalog = await ctx.input<MonsterCatalog>('monster-catalog');
  if (!catalog) return;
  const roots = new Set([...MONSTER_MOD_MISSILES, ...MONSTER_CODE_MISSILES, ...WORLD_MISSILES]);
  for (const monster of Object.values(catalog.monsters)) {
    for (const name of Object.values(monster.missiles)) roots.add(name);
    for (const skill of monster.skills) for (const name of skill.missiles ?? []) roots.add(name);
  }
  // Aura overlays monsters wear (Duriel's Holy Freeze), alongside the mods' overlays, and those of their own deaths.
  const overlayRoots = new Set([...MONSTER_MOD_OVERLAYS, ...WORLD_OVERLAYS]);
  for (const monster of Object.values(catalog.monsters)) {
    for (const skill of monster.skills) for (const name of skill.overlays ?? []) overlayRoots.add(name);
    for (const name of monster.death ?? []) overlayRoots.add(name);
  }
  const reached = reach([...roots], [...overlayRoots]);
  const wanted: Wanted[] = [];
  for (const name of reached.missiles) {
    const row = missiles.get(name)!;
    if (row.CelFile && row.CelFile !== 'null') wanted.push({ name, folder: 'missiles', cel: row.CelFile, length: Number(row.AnimLen), row });
  }
  for (const name of reached.overlays) {
    const row = overlays.get(name);
    if (row?.Filename && row.Filename !== 'null') wanted.push({ name, folder: 'overlays', cel: row.Filename, length: Number(row.Frames), row });
  }
  let bytes = 0;
  const art = writeArt(ctx, wanted, (key, sheet) => {
    const packed = writePackedSheet(ctx.out, `sprites/monster-missiles/${key.replace(/\\(.*\\)?/, '-')}`, sheet, ctx.palette('act1'));
    bytes += packed.bytes;
    return packed.layout;
  });

  const manifest: Record<string, MonsterMissileInfo> = {};
  for (const name of reached.missiles) {
    const row = missiles.get(name)!;
    const num = (column: string) => Number(row[column]) || 0;
    const links = LINKS.map((link) => row[link]).filter((m) => m && missiles.has(m));
    if (row.ProgOverlay && art[row.ProgOverlay]) links.push(row.ProgOverlay);
    const sound = (column: string, key: string) => (row[column] && row[column] !== 'none' ? { [key]: `missile.${name}.${key.replace('Sound', '')}` } : {});
    const invisible = { pages: [], directions: 1, framesPerDirection: 1, frameWidth: 1, frameHeight: 1, originX: 0, originY: 0, frames: [], fps: D2_FPS, blend: 'normal' as const };
    manifest[name] = {
      ...(art[name] ?? invisible),
      velocity: num('Vel'),
      range: num('Range'),
      ...(row.EType ? { element: row.EType } : {}),
      ...(num('MaxDamage') ? { damage: [num('MinDamage'), num('MaxDamage')] as [number, number] } : {}),
      // Its element's EMin–Emax (missiles.txt spells it Emax: read as EMax, every element was its minimum, HOR-169).
      ...(num('EMin') || num('Emax') ? { elementDamage: [num('EMin'), num('Emax') || num('EMin')] as [number, number] } : {}),
      ...(num('ELen') ? { elementLength: num('ELen') } : {}),
      // The share of the firing monster's own damage it carries, in 128ths (an arrow's 128): none for most skill missiles.
      srcDamage: num('SrcDamage'),
      // Magic (a Bone Spirit's, an Unholy Bolt's): EMin–Emax at the skill's first level, and what each level up to the
      // eighth adds (MinELev1/MaxELev1).
      ...(row.EType === 'mag' ? { magic: [num('EMin'), num('Emax'), num('MinELev1'), num('MaxELev1')] as [number, number, number, number] } : {}),
      ...(links.length ? { links } : {}),
      ...sound('TravelSound', 'travelSound'),
      ...sound('HitSound', 'hitSound'),
    };
  }
  for (const name of reached.overlays) if (art[name]) manifest[name] = { ...art[name], velocity: 0, range: 0 };
  // The green blood: the same sprays drawn with red and green swapped (WORLD_BLOOD).
  const green = ctx.palette('act1').map(([r, g, b]) => [g, r, b]);
  const greens = writeArt(
    ctx,
    WORLD_BLOOD.flatMap((name) => wanted.filter((w) => w.name === name)),
    (key, sheet) => {
      const packed = writePackedSheet(ctx.out, `sprites/monster-missiles/green-${key.replace(/\\(.*\\)?/, '-')}`, sheet, green);
      bytes += packed.bytes;
      return packed.layout;
    },
  );
  for (const name of WORLD_BLOOD) if (greens[name] && manifest[name]) manifest[`${name}-green`] = { ...manifest[name], ...greens[name] };
  ctx.writeManifest('monster-missiles', manifest);
  console.log(`monster missiles: ${Object.keys(manifest).length} (${(bytes / 1e6).toFixed(0)} MB decoded)`);
}

/** A row's light, if it casts one: missiles.txt and overlay.txt both colour it with Red/Green/Blue. */
function light(radius: string, row: Record<string, string>): { light?: MissileLight } {
  if (!(Number(radius) > 0)) return {};
  const channel = (name: string) => Math.min(255, Math.max(0, Number(row[name]) || 0));
  const color = (channel('Red') << 16) | (channel('Green') << 8) | channel('Blue');
  const flicker = Number(row.Flicker) || 0;
  return { light: { radius: Number(radius), color, ...(flicker > 0 && { flicker }) } };
}

const fps = (speed: string) => (D2_FPS * (Number(speed) || 16)) / 16;
const blend = (trans: string): MissileInfo['blend'] => (trans && trans !== '0' ? 'add' : 'normal');

/** Drops frames past the animation's length (AnimLen can be shorter than the DCC). */
function trimFrames(sheet: Sheet, length: number): Sheet {
  if (length >= sheet.framesPerDirection) return sheet;
  return { ...sheet, framesPerDirection: length, frames: sheet.frames.map((row) => row.slice(0, length)) };
}
