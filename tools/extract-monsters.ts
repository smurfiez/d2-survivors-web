// Every regular monster, super unique and act boss of the five acts (the JSON contract is in src/game/catalog.ts):
//   public/d2/monster-catalog.json          who appears in which act, with the stats, skills, sounds and missiles the game needs
//   public/d2/monsters.json                 look key → mode → decoded bytes: a small index
//   public/d2/sprites/monsters/<key>.json   that look's modes as PackedSheets
//   public/d2/sprites/monsters/<key>-<mode>[-<page>].png
// Frames are trimmed to their own pixels and packed into atlases of at most 4096 px: a uniform cell per frame wastes
// most of its area (a Corrupt Rogue's death is 116×212 per frame for a body that's mostly 60×40). A page of the same
// pixels as one already written is written once, under the first look's name, and every look whose page it is names
// that file (HOR-366): a look's sheet may list another look's pages.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENTS, cofDirection, parseCof, type Cof } from '../src/d2/cof.ts';
import { decodeDcc, unionBox, type Box, type Dcc } from '../src/d2/dcc.ts';
import { DEATH_OVERLAYS } from '../src/game/monsterDeaths.ts';
import type {
  CatalogAct,
  CatalogArea,
  CatalogMonster,
  CatalogSuperUnique,
  DifficultyStats,
  MonsterIndex,
  MonsterSkill,
  MonsterSounds,
  PackedSheet,
  RosterEntry,
  SequenceStep,
} from '../src/game/catalog.ts';
import { GameDataError } from './game-tables.ts';
import { elementalOf } from './monster-elements.ts';
import { animFps, decodedOrSkip, drawEffect, packedFrameList, packFrames, readAnimData, type AnimRecord, type Bounds, type Context, type Palette } from './lib.ts';
import { writeIndexedPngFile, writePngFile } from './png-workers.ts';

type Row = Record<string, string>;

const ACT_BOSSES = ['andariel', 'duriel', 'mephisto', 'diablo', 'baalcrab'];
const ACT_NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
/**
 * Monsters D2 spawns from code, which no table links to their act: Baal's Festering Appendages (Baal Tentacle), the
 * Diablo Clone (HOR-406), whom selling a Stone of Jordan calls into a Terror tier, Diablo's act's, and the Pandemonium
 * levels' ubers (HOR-6176, src/game/acts/pandemonium.ts), each in the act whose boss he stands in for: Lilith Andariel's,
 * Duriel Duriel's, Izual the Chaos Sanctuary's; and Uber Tristram's three Prime Evils (HOR-6185) in their own acts, with
 * what they raise there (Tristram's, Act I's): Mephisto's skeletons, archers and mages, Diablo's demon hole (whose pit
 * lords are the catalog's already) and Baal's wraiths and vampires.
 */
const CODE_SPAWNS: Record<string, number> = {
  baaltentacle1: 5,
  diabloclone: 4,
  uberandariel: 1,
  uberduriel: 2,
  uberizual: 4,
  ubermephisto: 3,
  uberdiablo: 4,
  uberbaal: 5,
  skeleton8: 1,
  sk_archer11: 1,
  skmage_fire7: 1,
  skmage_ltng7: 1,
  skmage_cold6: 1,
  skmage_pois7: 1,
  demonhole: 1,
  wraith9: 1,
  vampire9: 1,
};
/**
 * The modes a survivors game animates, and DD, the body D2 leaves lying once DT has played (HOR-3018: a ghost's DT ends
 * on a tall column of mist, its DD a small remnant). Kick, block and sequence modes are left out.
 */
const MODES = ['NU', 'WL', 'RN', 'A1', 'A2', 'S1', 'S2', 'S3', 'S4', 'SC', 'GH', 'DT', 'DD'];
const MISSILE_COLUMNS: Record<string, string> = { A1: 'MissA1', A2: 'MissA2', S1: 'MissS1', S2: 'MissS2', S3: 'MissS3', S4: 'MissS4', SC: 'MissC', SQ: 'MissSQ' };
/** Monster skills that bring more monsters into the fight (monstats' spawn column covers nests and eggs). */
const SUMMON_SKILLS = new Set(['Resurrect', 'Resurrect2', 'Nest', 'MagottLay', 'SpiderLay', 'MinionSpawner', 'Impregnate']);
/** Skills whose code raises a set of monsters rather than skills.txt's one summon: Diablo's Bone Prison rises in four pieces. */
const SUMMON_SETS: Record<string, string[]> = { DiabPrison: ['boneprison1', 'boneprison2', 'boneprison3', 'boneprison4'] };
/** states.txt columns naming the overlays a state draws. */
const AURA_OVERLAYS = ['overlay1', 'overlay2', 'overlay3', 'overlay4'];
/** Fallbacks when a mode has no COF for the monster's base weapon class. */
const WEAPON_CLASSES = ['HTH', '1HS', '1HT', '2HS', '2HT', 'BOW', 'XBW', 'STF', 'HT1', 'HT2'];
/** Unique colour shifts 8–37 index RandTransforms.dat's 30 colormaps; 0–7 are the monster's own palshift.dat ones. */
const RAND_TRANSFORM_BASE = 8;

/** What makes monsters draw the same: their shape (token, weapon class, layer variants) and colormap. */
export interface Look {
  key: string;
  token: string;
  weaponClass: string;
  /** Per layer, the variants monstats2 lists, in order of preference. */
  variants: Record<string, string[]>;
  modes: string[];
  /** monstats TransLvl: which palshift.dat colormap the variant uses. */
  transLvl: number;
  /** A super unique's utrans colour shift, which replaces TransLvl's; 0 for none. */
  utrans: number;
}

export function extractMonsters(ctx: Context) {
  const started = performance.now();
  const table = (name: string) => ctx.readTable(`data\\global\\excel\\${name}.txt`);
  const monstats = new Map(table('monstats').filter((r) => r.Code).map((r) => [r.Id, r]));
  const monstats2 = new Map(table('monstats2').map((r) => [r.Id, r]));
  const presets = table('monpreset');
  const strings = readStrings(ctx);
  const name = (key: string) => strings.get(key) ?? strings.get(key.toLowerCase()) ?? key;

  const levels = table('levels');
  const acts: CatalogAct[] = ACT_BOSSES.map((boss, i) => ({
    act: i + 1,
    monsters: rosterOf(levels, monstats, i),
    superUniques: [],
    uniques: [],
    boss,
    areas: areasOf(levels, monstats, i, name),
  }));
  // Every act of D2 has its monsters. An install whose levels.txt gives one none (a mod's, a mixed one) wrote a catalog
  // of the bosses' minions alone, and the game drew every other monster as a stand-in circle (HOR-5115): stop here, for
  // the setup to say the install's tables need updating or repairing.
  const bare = acts.find((a) => !a.monsters.length);
  if (bare) {
    const path = 'data\\global\\excel\\levels.txt';
    throw new GameDataError(`This install's levels.txt gives Act ${ACT_NUMERALS[bare.act - 1]} no monsters: its Diablo II tables are damaged, or a mod's. Update Diablo II to patch 1.14 (or repair Diablo II: Resurrected), or pick a copy without mods.`, path, 'this install');
  }
  const superUniques = readSuperUniques(table('superuniques'), presets, monstats, new Map(table('monumod').map((r) => [r.id, r.uniquemod])), name);
  for (const [key, su] of Object.entries(superUniques)) acts[su.act - 1].superUniques.push(key);
  const superUniqueMonsters = new Set(Object.values(superUniques).map((su) => su.monster));
  for (const row of presets) {
    const id = row.Place.replace(/^place_/, '');
    const { uniques } = acts[Number(row.Act) - 1];
    if (monstats.get(id)?.boss === '1' && !ACT_BOSSES.includes(id) && !superUniqueMonsters.has(id) && !uniques.includes(id)) uniques.push(id);
  }

  // Everything the acts reference plus their minions and spawns (and what the act bosses' skills raise: Diablo's Bone
  // Prison), with the first act each appears in.
  const skills = new Map(table('skills').map((r) => [r.skill, r]));
  const firstAct = new Map<string, number>();
  const reference = (id: string | undefined, act: number) => {
    if (!id || !monstats.has(id) || firstAct.has(id)) return;
    const stats = monstats.get(id)!;
    firstAct.set(id, act);
    for (const next of [stats.minion1, stats.minion2, stats.spawn]) reference(next, act);
    if (ACT_BOSSES.includes(id)) for (let i = 1; i <= 8; i++) for (const next of summonsOf(stats[`Skill${i}`], skills)) reference(next, act);
  };
  for (const a of acts) {
    for (const entry of a.monsters) for (const id of entry.variants) reference(id, a.act);
    for (const key of a.superUniques) reference(superUniques[key].monster, a.act);
    for (const id of [...a.uniques, a.boss]) reference(id, a.act);
  }
  for (const [id, act] of Object.entries(CODE_SPAWNS)) reference(id, act);

  const looks = new Map<string, Look>();
  /** The look a monster draws with, in its own TransLvl colours or a super unique's utrans ones. */
  const lookOf = (id: string, unique?: { key: string; utrans: number }): Look | null => {
    const stats = monstats.get(id)!;
    const shape = monstats2.get(stats.MonStatsEx);
    if (!shape) return null;
    const variants: Record<string, string[]> = {};
    for (const component of COMPONENTS) {
      // The arms' variant columns are spelled Rav and Lav.
      const column = Object.keys(shape).find((c) => c.toUpperCase() === `${component}V`)!;
      const listed = (shape[column] ?? '').replace(/"/g, '').split(',').filter((v) => v && v !== 'nil');
      if (shape[component] === '1' && listed.length) variants[component] = [...new Set(listed)];
    }
    const modes = MODES.filter((mode) => shape[`m${mode}`] === '1');
    // Andariel, Blood Raven and a few others keep their colours as super uniques (monstats2 noUniqueShift).
    const utrans = unique && shape.noUniqueShift !== '1' ? unique.utrans : 0;
    const look: Look = {
      key: utrans ? `su-${unique!.key}` : id,
      token: stats.Code,
      weaponClass: shape.BaseW.toUpperCase(),
      variants,
      modes,
      transLvl: utrans ? 0 : Number(stats.TransLvl) || 0,
      utrans,
    };
    const signature = JSON.stringify({ ...look, key: null });
    if (!looks.has(signature)) looks.set(signature, look);
    return looks.get(signature)!;
  };

  // Every variant draws its own look, as D2 does: a Dark One is a Fallen through a darker palshift colormap. Variants
  // sharing a shape composite once, and opaque ones share their packed pixels, so a variant costs a palette on disk.
  const sprites: [{ sprite: string | null }, Look | null][] = [];
  for (const a of acts) for (const entry of a.monsters) sprites.push([entry, lookOf(entry.id)]);

  const sequences = readSequences(table('monseq'));
  const states = new Map(table('states').map((r) => [r.state, r]));
  const monlvl = new Map(table('monlvl').map((r) => [r.Level, r]));
  const anchors = nightmareAnchors(levels, monstats);
  const monsters: Record<string, CatalogMonster> = {};
  for (const id of firstAct.keys()) {
    const stats = monstats.get(id)!;
    monsters[id] = describe(stats, monstats2.get(stats.MonStatsEx), monlvl, anchors.get(id), skills, states, sequences, name);
    sprites.push([monsters[id], lookOf(id)]);
  }
  for (const [key, su] of Object.entries(superUniques)) sprites.push([su, lookOf(su.monster, { key, utrans: su.utrans })]);

  const soundIds = new Set(Object.values(monsters).flatMap((m) => [m.sound, m.uniqueSound].filter((s): s is string => !!s)));
  const sounds = readSounds(table('monsounds').filter((row) => soundIds.has(row.Id)));
  // The missile and audio steps read the catalog for what monsters fire and sound like, never their sprites: running
  // beside this one, they have it now rather than once the sprites are drawn.
  ctx.share('monster-catalog', { acts, superUniques, monsters, sounds });

  const index = renderLooks(ctx, [...looks.values()], readAnimData(ctx.archives));
  for (const [entry, look] of sprites) entry.sprite = look && index[look.key] ? look.key : null;
  ctx.writeManifest('monster-catalog', { acts, superUniques, monsters, sounds });
  ctx.writeManifest('monsters', index);

  const sheets = Object.values(index).flatMap((modes) => Object.values(modes));
  const megabytes = (sheets.reduce((n, bytes) => n + bytes, 0) / 1e6).toFixed(0);
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `monsters: ${firstAct.size} monsters, ${Object.keys(superUniques).length} super uniques, ${Object.keys(index).length} looks, ${sheets.length} sheets (${megabytes} MB decoded) in ${seconds}s`,
  );
}

/** An act's regular monsters from levels.txt's mon (Normal), nmon (Nightmare/Hell) and umon (uniques) columns, one entry per base type. */
function rosterOf(levels: Row[], monstats: Map<string, Row>, act: number): RosterEntry[] {
  const columns = new Map<string, Set<string>>();
  for (const level of levels.filter((l) => l.Act === String(act))) {
    for (const column of ['mon', 'nmon', 'umon']) {
      for (let i = 1; i <= 10; i++) {
        const id = level[`${column}${i}`];
        if (monstats.get(id)?.killable !== '1') continue;
        (columns.get(id) ?? columns.set(id, new Set()).get(id)!).add(column);
      }
    }
  }
  const byBase = new Map<string, string[]>();
  for (const id of columns.keys()) {
    const base = monstats.get(id)!.BaseId;
    (byBase.get(base) ?? byBase.set(base, []).get(base)!).push(id);
  }
  const level = (id: string) => Number(monstats.get(id)!.Level) || 0;
  const entries = [...byBase].map(([base, ids]): RosterEntry => {
    ids.sort((a, b) => level(a) - level(b) || a.localeCompare(b));
    const normal = ids.filter((id) => columns.get(id)!.has('mon') || columns.get(id)!.has('umon'));
    const id = normal[0] ?? ids[0];
    return { base, id, level: level(id), variants: ids, ...(normal.length ? {} : { nightmareOnly: true }), sprite: null };
  });
  return entries.sort((a, b) => Number(!!a.nightmareOnly) - Number(!!b.nightmareOnly) || a.level - b.level || a.id.localeCompare(b.id));
}

/** An act's areas that have monsters, with their levels.txt monster levels and Normal and Nightmare/Hell rosters. */
function areasOf(levels: Row[], monstats: Map<string, Row>, act: number, name: (key: string) => string): CatalogArea[] {
  const list = (level: Row, column: string) =>
    Array.from({ length: 10 }, (_, i) => level[`${column}${i + 1}`]).filter((id) => monstats.get(id)?.killable === '1');
  return levels
    .filter((l) => l.Act === String(act) && list(l, 'mon').length)
    .map((l) => ({
      name: name(l.LevelName),
      levels: [Number(l.MonLvl1Ex) || 0, Number(l.MonLvl2Ex) || 0, Number(l.MonLvl3Ex) || 0] as [number, number, number],
      mon: [...new Set(list(l, 'mon'))],
      nmon: [...new Set(list(l, 'nmon'))],
    }));
}

/**
 * Monsters only on LoD's Nightmare/Hell roster (the nmon columns, never mon or umon), and those they lead or spawn,
 * with the Normal level of the first area listing them (its Normal monsters' average level): their own monstats Level
 * is often far off the act's (a Dark Archer variant at 5 in Act V), and the game scales them up to Nightmare and Hell
 * from their Normal numbers.
 */
function nightmareAnchors(levels: Row[], monstats: Map<string, Row>) {
  const normal = new Set<string>();
  const anchors = new Map<string, number>();
  for (const level of levels) {
    for (let i = 1; i <= 10; i++) for (const column of ['mon', 'umon']) if (level[`${column}${i}`]) normal.add(level[`${column}${i}`]);
  }
  const anchor = (id: string | undefined, at: number) => {
    if (!id || normal.has(id) || !monstats.has(id) || (anchors.get(id) ?? Infinity) <= at) return;
    anchors.set(id, at);
    const stats = monstats.get(id)!;
    for (const next of [stats.minion1, stats.minion2, stats.spawn]) anchor(next, at);
  };
  for (const level of levels) {
    const own = Array.from({ length: 10 }, (_, i) => Number(monstats.get(level[`mon${i + 1}`])?.Level) || 0).filter(Boolean);
    const at = own.length ? Math.round(own.reduce((a, b) => a + b, 0) / own.length) : Number(level.MonLvl1Ex) || 1;
    for (let i = 1; i <= 10; i++) anchor(level[`nmon${i}`], at);
  }
  return anchors;
}

function readSuperUniques(rows: Row[], presets: Row[], monstats: Map<string, Row>, mods: Map<string, string>, name: (key: string) => string) {
  const out: Record<string, CatalogSuperUnique> = {};
  let expansion = false;
  for (const row of rows) {
    if (!row.Class) {
      expansion ||= row.Superunique === 'Expansion';
      continue;
    }
    // monpreset.txt places most of them by name or monster; the rest are all Lord of Destruction's, in Act 5.
    const preset = presets.find((p) => p.Place === row.Superunique) ?? presets.find((p) => p.Place === row.Class);
    const act = preset ? Number(preset.Act) : expansion ? 5 : 0;
    if (!act || !monstats.has(row.Class)) {
      console.warn('skip super unique', row.Superunique);
      continue;
    }
    out[slug(row.Superunique)] = {
      name: name(row.Name),
      monster: row.Class,
      act,
      mods: [row.Mod1, row.Mod2, row.Mod3].filter((m) => m && m !== '0').map((m) => mods.get(m) ?? m),
      minions: [Number(row.MinGrp) || 0, Number(row.MaxGrp) || 0],
      utrans: Number(row.Utrans) || 0,
      sprite: null,
    };
  }
  return out;
}

/** monstats' and monlvl's column suffix per difficulty, and the Res columns' elements. */
const DIFFICULTY_SUFFIX = ['', '(N)', '(H)'];
const RESISTS: Record<string, string> = { ResDm: 'physical', ResMa: 'magic', ResFi: 'fire', ResLi: 'lightning', ResCo: 'cold', ResPo: 'poison' };

function describe(
  stats: Row,
  shape: Row | undefined,
  monlvl: Map<string, Row>,
  /** The Normal level to take its Normal numbers at, for a Nightmare/Hell-only monster (nightmareAnchors). */
  anchor: number | undefined,
  skills: Map<string, Row>,
  states: Map<string, Row>,
  sequences: Map<string, SequenceStep[]>,
  name: (key: string) => string,
): CatalogMonster {
  const num = (column: string) => Number(stats[column]) || 0;
  // monlvl's L- columns are Lord of Destruction's, which a 1.14 game plays by. Nightmare's and Hell's are its (N) and
  // (H) columns at the monster's (N)/(H) level, with monstats' (N)/(H) percentages (whose HP columns are MinHP/MaxHP).
  const levelOf = (d: number) => (d === 0 ? (anchor ?? num('Level')) : num(`Level${DIFFICULTY_SUFFIX[d]}`));
  const scaledAt = (d: number) => {
    const levelStats = monlvl.get(String(levelOf(d)));
    const suffix = DIFFICULTY_SUFFIX[d];
    return (column: string, base: string) => Math.floor((num(`${column}${suffix}`) * (Number(levelStats?.[`L-${base}${suffix}`]) || 0)) / 100);
  };
  const scaled = scaledAt(0);
  const damageAt = (d: number) => {
    const at = scaledAt(d);
    return Object.fromEntries(['A1', 'A2', 'S1'].flatMap((m) => (num(`${m}MaxD`) ? [[m, [at(`${m}MinD`, 'DM'), at(`${m}MaxD`, 'DM')]]] : []))) as Record<
      string,
      [number, number]
    >;
  };
  const elementalAt = (d: number) => elementalOf(stats, monlvl.get(String(levelOf(d))), d);
  // Its AI's parameters (aip1–aip8: what each means is the AI's, monai.txt), as its numbers are, per difficulty.
  const aipAt = (d: number) => Array.from({ length: 8 }, (_, i) => num(`aip${i + 1}${DIFFICULTY_SUFFIX[d]}`));
  // Its Res columns on a difficulty, by element, the blank and zero ones left out.
  const resistAt = (d: number): Record<string, number> =>
    Object.fromEntries(
      Object.entries(RESISTS).flatMap(([column, element]) => (num(`${column}${DIFFICULTY_SUFFIX[d]}`) ? [[element, num(`${column}${DIFFICULTY_SUFFIX[d]}`)]] : [])),
    );
  const difficulty = (d: number): DifficultyStats => {
    const at = scaledAt(d);
    const elemental = elementalAt(d);
    const resist = resistAt(d);
    return {
      hp: [at('MinHP', 'HP'), at('MaxHP', 'HP')],
      damage: damageAt(d),
      ...(elemental.length ? { elemental } : {}),
      exp: at('Exp', 'XP'),
      ...(Object.keys(resist).length ? { resist } : {}),
      aip: aipAt(d),
      drain: num(`Drain${DIFFICULTY_SUFFIX[d]}`),
      coldEffect: num(`coldeffect${DIFFICULTY_SUFFIX[d]}`),
    };
  };
  const monsterSkills: MonsterSkill[] = [];
  for (let i = 1; i <= 8; i++) {
    const skill = stats[`Skill${i}`];
    if (!skill) continue;
    const mode = stats[`Sk${i}mode`];
    const row = skills.get(skill);
    const missiles = row ? [...new Set(['srvmissile', 'srvmissilea', 'srvmissileb', 'srvmissilec', 'cltmissile', 'cltmissilea'].map((c) => row[c]).filter(Boolean))] : [];
    // An aura's state draws an overlay on its bearer while it lasts (Duriel's Holy Freeze: holywind → holyfreeze).
    const aura = row?.aurastate ? states.get(row.aurastate) : undefined;
    const overlays = aura ? AURA_OVERLAYS.map((c) => aura[c]).filter((o) => o && o !== 'null') : [];
    const sequence = sequences.get(mode);
    const summons = summonsOf(skill, skills);
    monsterSkills.push({
      skill,
      mode,
      level: num(`Sk${i}lvl`),
      ...(sequence ? { sequence } : {}),
      ...(missiles.length ? { missiles } : {}),
      ...(overlays.length ? { overlays } : {}),
      ...(summons.length ? { summons } : {}),
    });
  }
  const missiles = Object.fromEntries(Object.entries(MISSILE_COLUMNS).flatMap(([mode, column]) => (stats[column] ? [[mode, stats[column]]] : [])));
  const damage = damageAt(0);
  const elemental = elementalAt(0);
  const resist = resistAt(0);
  const flags = Object.entries({
    ranged: stats.rangedtype === '1' || Object.keys(missiles).length > 0,
    melee: stats.isMelee === '1',
    flying: stats.flying === '1',
    summoner: !!stats.spawn || monsterSkills.some((s) => SUMMON_SKILLS.has(s.skill)),
    stationary: num('Velocity') === 0 && num('Run') === 0,
    undead: stats.lUndead === '1' || stats.hUndead === '1',
    demon: stats.demon === '1',
    boss: stats.boss === '1',
    primeEvil: stats.primeevil === '1',
  }).flatMap(([flag, on]) => (on ? [flag] : []));
  return {
    name: name(stats.NameStr),
    base: stats.BaseId,
    type: stats.MonType,
    token: stats.Code,
    weaponClass: shape?.BaseW.toUpperCase() ?? '',
    level: [num('Level'), num('Level(N)'), num('Level(H)')],
    ai: stats.AI,
    aip: aipAt(0),
    // The share of Life and Mana Stolen that works on it, per difficulty; a blank cell is D2's 0 (no leech).
    drain: num('Drain'),
    // Whether cold takes it at all (0 or more: no chill, freeze nor Holy Freeze, HOR-5422), per difficulty.
    coldEffect: num('coldeffect'),
    flags,
    hp: [scaled('minHP', 'HP'), scaled('maxHP', 'HP')],
    damage,
    ...(elemental.length ? { elemental } : {}),
    exp: scaled('Exp', 'XP'),
    // Normal's resistances, as Nightmare's and Hell's (HOR-449).
    ...(Object.keys(resist).length ? { resist } : {}),
    speed: [num('Velocity'), num('Run')],
    group: [num('MinGrp'), num('MaxGrp')],
    ...(num('PartyMax') ? { party: [num('PartyMin'), num('PartyMax')] as [number, number] } : {}),
    size: Number(shape?.SizeX) || 2,
    knock: shape?.mKB !== '1' ? 'none' : shape.large === '1' ? 'large' : shape.small === '1' ? 'small' : 'medium',
    skills: monsterSkills,
    missiles,
    minions: [stats.minion1, stats.minion2].filter(Boolean),
    ...(stats.spawn ? { spawns: stats.spawn } : {}),
    ...(stats.MonSound ? { sound: stats.MonSound } : {}),
    ...(stats.UMonSound ? { uniqueSound: stats.UMonSound } : {}),
    ...(shape?.noUniqueShift === '1' ? { noUniqueShift: true } : {}),
    ...lightOf(shape),
    ...bloodOf(shape),
    ...iceOf(shape),
    // Its own death (HOR-4954): D2's overlays for its base, and the minion whose body a Fetish Shaman leaves (SplEndDeath).
    ...(DEATH_OVERLAYS[stats.BaseId] ? { death: [...DEATH_OVERLAYS[stats.BaseId]] } : {}),
    ...(stats.SplEndDeath === '1' && stats.minion1 ? { endDeath: stats.minion1 } : {}),
    sprite: null,
    nightmare: difficulty(1),
    hell: difficulty(2),
  };
}

/**
 * monstats2's light (HOR-4915): Light, the radius in subtiles it lights the floor about it, and light-r/g/b, its colour,
 * which its uniques light in too. Left out where it gives none and its colour is D2's default white.
 */
function lightOf(shape: Row | undefined): { light?: { radius: number; color: number } } {
  if (!shape) return {};
  const radius = Number(shape.Light) || 0;
  const [r, g, b] = ['light-r', 'light-g', 'light-b'].map((c) => (shape[c] === undefined || shape[c] === '' ? 255 : Number(shape[c]) || 0));
  const color = (r << 16) | (g << 8) | b;
  return radius > 0 || color !== 0xffffff ? { light: { radius, color } } : {};
}

/** monstats2's Bleed and localBlood (HOR-4952): the sprays it bleeds as it's hit, and whether they're green. */
function bloodOf(shape: Row | undefined): { bleed?: 1 | 2; greenBlood?: true } {
  const bleed = Number(shape?.Bleed) || 0;
  return { ...(bleed === 1 || bleed === 2 ? { bleed } : {}), ...(shape?.localBlood === '2' ? { greenBlood: true as const } : {}) };
}

/**
 * monstats2's Height and deadCol (HOR-4953): how big an ice burst it shatters into (0-4), and whether its body blocks
 * the way, which D2 never shatters. Left out for none.
 */
function iceOf(shape: Row | undefined): { height?: number; deadCol?: true } {
  const height = Number(shape?.Height) || 0;
  return { ...(height ? { height } : {}), ...(shape?.deadCol === '1' ? { deadCol: true as const } : {}) };
}

/** The monsters a skill raises: skills.txt's summon, or the set its code raises (SUMMON_SETS). */
function summonsOf(skill: string | undefined, skills: Map<string, Row>) {
  if (!skill) return [];
  return SUMMON_SETS[skill] ?? (skills.get(skill)?.summon ? [skills.get(skill)!.summon] : []);
}

/** monsounds.txt's timing per sound set; tools/extract-audio.ts writes the files themselves. */
function readSounds(rows: Row[]) {
  const sounds: Record<string, MonsterSounds> = {};
  for (const row of rows) {
    const num = (column: string) => Number(row[column]) || 0;
    const attack = (i: number) => (row[`Attack${i}`] ? { [`attack${i}`]: { delay: num(`Att${i}Del`), chance: num(`Att${i}Prb`) || 100 } } : {});
    const weapon = (i: number) => (row[`Weapon${i}`] ? { [`weapon${i}`]: { delay: num(`Wea${i}Del`), volume: (num(`Wea${i}Vol`) || 255) / 255 } } : {});
    sounds[row.Id] = {
      ...attack(1),
      ...weapon(1),
      ...attack(2),
      ...weapon(2),
      hitDelay: num('HitDelay'),
      deathDelay: num('DeaDelay'),
      ...(row.Neutral ? { neutralTime: num('NeuTime') } : {}),
    };
  }
  return sounds;
}

/** monseq.txt: each sequence as runs of frames per mode, with their events. */
function readSequences(rows: Row[]) {
  const sequences = new Map<string, SequenceStep[]>();
  for (const row of rows) {
    if (!row.sequence) continue;
    const steps = sequences.get(row.sequence) ?? sequences.set(row.sequence, []).get(row.sequence)!;
    let step = steps.at(-1);
    if (step?.mode !== row.mode) steps.push((step = { mode: row.mode, frames: [] }));
    const frame = Number(row.frame);
    step.frames.push(frame);
    if (Number(row.event)) (step.events ??= {})[frame] = Number(row.event);
  }
  return sequences;
}

/** D2's .tbl string tables, later ones overriding earlier ones (patch over expansion over classic). */
function readStrings(ctx: Context) {
  const strings = new Map<string, string>();
  const decoder = new TextDecoder('windows-1252');
  for (const file of ['string', 'expansionstring', 'patchstring']) {
    const data = ctx.archives.read(`data\\local\\lng\\eng\\${file}.tbl`);
    if (!data) continue;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const text = (offset: number) => decoder.decode(data.subarray(offset, data.indexOf(0, offset)));
    // A 21-byte header, a u16 index per string, then 17-byte hash entries: used, index, hash, key offset, string offset, length.
    const count = view.getUint16(2, true);
    const hashSize = view.getUint32(4, true);
    for (let i = 0, p = 21 + count * 2; i < hashSize; i++, p += 17) {
      if (!data[p]) continue;
      const key = text(view.getUint32(p + 7, true));
      const value = text(view.getUint32(p + 11, true)).replace(/ÿc./g, '').trim();
      strings.set(key, value);
      strings.set(key.toLowerCase(), value);
    }
  }
  return strings;
}

function slug(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Writes every look's modes as tightly packed atlases, plus sprites/monsters/<key>.json with their PackedSheets, and
 * returns the index (look → mode → decoded bytes). Looks sharing a shape composite and pack once; opaque ones even share
 * their drawn palette indices, differing only in palette.
 *
 * A page is written once for all the looks and modes it's the same pixels of (HOR-366): D2's variants of a monster
 * that differ only in level and name are the same colours (Sand Maggots 1-3, Scarabs 1-3, the Fallen 1-3, the council
 * and Wyand Voidbringer), and a Swarm's walk is its idle. That was 659 of 2225 pages, 93 of 311 MB as WebP, each its own
 * download. The rest name the first one's file. What's in the folder that this run didn't write (those copies, from an
 * extraction before, or a look gone since) is removed, as the desktop app re-extracts the Monsters part in place.
 */
function renderLooks(ctx: Context, looks: Look[], animData: Map<string, AnimRecord>): MonsterIndex {
  const index: MonsterIndex = {};
  const sheets = new Map<string, Record<string, PackedSheet>>();
  const shapes = new Map<string, Look[]>();
  for (const look of looks) {
    const shape = JSON.stringify([look.token, look.weaponClass, look.variants, look.modes]);
    (shapes.get(shape) ?? shapes.set(shape, []).get(shape)!).push(look);
  }
  const palshifts = new Map<string, Uint8Array | null>();
  const randTransforms = ctx.archives.read('data\\global\\monsters\\RandTransforms.dat');
  // Monster sprites and their colormaps never reach the act-specific palette entries (225-254), so one palette serves every act.
  const base = ctx.palette('act1');
  const folder = join(ctx.out, 'sprites', 'monsters');
  mkdirSync(folder, { recursive: true });
  /** The file written for each page's pixels: its size, then its palette indices and palette, or its RGBA. */
  const byContent = new Map<string, string>();
  const written = new Set<string>();
  for (const group of shapes.values()) {
    const { token } = group[0];
    if (!palshifts.has(token)) palshifts.set(token, ctx.archives.read(`data\\global\\monsters\\${token}\\COF\\palshift.dat`));
    const palettes = group.map((look) =>
      look.utrans
        ? uniquePalette(base, palshifts.get(token)!, randTransforms, look.utrans)
        : shiftedPalette(base, palshifts.get(token)!, look.transLvl),
    );
    for (const mode of group[0].modes) {
      const anim = loadAnimation(ctx, group[0], mode);
      if (!anim) continue;
      const { cof, box } = anim;
      const frames = Array.from({ length: cof.directions * cof.framesPerDirection }, (_, i) =>
        trimmedBounds(anim, Math.floor(i / cof.framesPerDirection), i % cof.framesPerDirection),
      );
      const { pages, places } = packFrames(frames);
      const record = animData.get(`${token}${mode}${anim.weaponClass}`.toUpperCase());
      const events = record && Object.keys(record.events).length ? { events: record.events } : {};
      const layout = {
        directions: cof.directions,
        framesPerDirection: cof.framesPerDirection,
        frameWidth: box.width,
        frameHeight: box.height,
        originX: -box.left,
        originY: -box.top,
        frames: packedFrameList(frames, places),
        fps: animFps(record),
        ...events,
      };
      const bytes = pages.reduce((n, p) => n + p.width * p.height * 4, 0);
      const draw = (page: number, put: (at: number, index: number, layer: Layer) => void) => {
        const { width } = pages[page];
        frames.forEach((f, i) => {
          if (!f || places[i].page !== page) return;
          const left = places[i].x - f.x;
          const top = places[i].y - f.y;
          eachPixel(anim, Math.floor(i / cof.framesPerDirection), i % cof.framesPerDirection, (x, y, index, layer) =>
            put(left + x + (top + y) * width, index, layer),
          );
        });
      };
      // Opaque pages are drawn once per shape, then written with each look's palette (as palette PNGs).
      const indexed = anim.translucent
        ? null
        : pages.map((page, p) => {
            const pixels = new Uint8Array(page.width * page.height);
            frames.forEach((f, i) => {
              if (!f || places[i].page !== p) return;
              paintIndices(anim, Math.floor(i / cof.framesPerDirection), i % cof.framesPerDirection, pixels, page.width, places[i].x - f.x, places[i].y - f.y);
            });
            return pixels;
          });
      const indexHashes = indexed?.map((pixels) => createHash('sha256').update(pixels).digest('hex'));
      group.forEach((look, i) => {
        const palette = palettes[i].map((color, index) => (index ? color : [0, 0, 0, 0]));
        const files = pages.map((page, p) => {
          const file = `sprites/monsters/${look.key}-${mode}${p ? `-${p}` : ''}.png`;
          const content = createHash('sha256').update(`${page.width}x${page.height}\0`);
          let rgba: Uint8Array | null = null;
          if (indexed) content.update(`${indexHashes![p]}\0${JSON.stringify(palette)}`);
          else {
            // Blended sheets stay a palette PNG while they use 256 colours or fewer (a lone see-through layer does).
            rgba = new Uint8Array(page.width * page.height * 4);
            draw(p, (at, index, layer) => drawEffect(rgba!, at * 4, palettes[i][index], layer.blend));
            content.update(rgba);
          }
          const key = content.digest('hex');
          const same = byContent.get(key);
          if (same) return same;
          byContent.set(key, file);
          written.add(file);
          const path = join(ctx.out, file);
          if (rgba) writePngFile(path, page.width, page.height, rgba);
          else writeIndexedPngFile(path, page.width, page.height, indexed![p], palette);
          return file;
        });
        (sheets.get(look.key) ?? sheets.set(look.key, {}).get(look.key)!)[mode] = { pages: files, ...layout };
        (index[look.key] ??= {})[mode] = bytes;
      });
    }
  }
  for (const [key, modes] of sheets) {
    writeFileSync(join(folder, `${key}.json`), JSON.stringify(modes));
    written.add(`sprites/monsters/${key}.json`);
  }
  // A page's WebP twin (tools/webp.ts) goes with it.
  for (const name of readdirSync(folder)) {
    const file = `sprites/monsters/${name}`;
    if (!written.has(file.endsWith('.webp') ? `${file.slice(0, -5)}.png` : file)) rmSync(join(folder, name), { force: true });
  }
  return index;
}

/** The palette through one of palshift.dat's colormaps: D2 remaps a monster's palette indices by its TransLvl before the palette lookup. */
export function shiftedPalette(palette: Palette, colormaps: Uint8Array | null, transLvl: number): Palette {
  const offset = transLvl * 256;
  if (!colormaps || offset + 256 > colormaps.length) return palette;
  return palette.map((color, i) => (i ? palette[colormaps[offset + i]] : color));
}

/** A super unique's colours: utrans 0–7 picks one of the monster's palshift.dat colormaps, 8–37 one of RandTransforms.dat's. */
function uniquePalette(palette: Palette, palshift: Uint8Array | null, randTransforms: Uint8Array | null, utrans: number): Palette {
  if (utrans < RAND_TRANSFORM_BASE) return shiftedPalette(palette, palshift, utrans);
  return shiftedPalette(palette, randTransforms, utrans - RAND_TRANSFORM_BASE);
}

export interface Layer {
  dcc: Dcc;
  /** The COF draw effect of a see-through layer (0-2 alpha, 3 additive light, 6 2× modulate), or null when opaque. */
  blend: number | null;
}

export interface Animation {
  cof: Cof;
  /** The weapon class whose COF it is (animdata.d2 is keyed by it). */
  weaponClass: string;
  layers: Map<string, Layer>;
  /** Every frame's cell: the union of the layers' boxes. */
  box: Box;
  translucent: boolean;
}

/** One mode's COF and the layers its look draws, from the first listed variant that exists. */
export function loadAnimation(ctx: Context, look: Look, mode: string): Animation | null {
  const folder = `data\\global\\monsters\\${look.token}`;
  let cofData: Uint8Array | null = null;
  let weaponClass = look.weaponClass;
  for (const candidate of new Set([look.weaponClass, ...WEAPON_CLASSES])) {
    cofData = ctx.archives.read(`${folder}\\COF\\${look.token}${mode}${candidate}.cof`);
    weaponClass = candidate;
    if (cofData) break;
  }
  if (!cofData) return null;
  // One that doesn't decode is left out, as one the install lacks (HOR-2747).
  const read = cofData;
  const cof = decodedOrSkip(`${folder}\\COF\\${look.token}${mode}${weaponClass}.cof`, () => parseCof(read));
  if (!cof) return null;
  const layers = new Map<string, Layer>();
  cof.layers.forEach(({ component, weaponClass }, i) => {
    const variants = look.variants[component];
    if (!variants) return;
    for (const variant of variants) {
      const dcc = readLayer(ctx, `${folder}\\${component}\\${look.token}${component}${variant}${mode}${weaponClass}`);
      if (!dcc) continue;
      // Each 9-byte COF layer record holds a see-through flag at byte 3 and its draw effect at byte 4.
      const record = 28 + i * 9;
      layers.set(component, { dcc, blend: cofData[record + 3] ? cofData[record + 4] : null });
      return;
    }
    console.warn(`missing ${look.key} ${mode} layer ${component} (${variants.join(',')})`);
  });
  if (layers.size === 0) return null;
  const box = unionBox([...layers.values()].flatMap((layer) => layer.dcc.directions.map((d) => d.box)));
  const translucent = [...layers.values()].some((layer) => layer.blend !== null);
  return { cof, weaponClass, layers, box, translucent };
}

/**
 * The layers one frame draws, in the COF's order for the way DCC direction d faces (cofDirection, HOR-959), each with
 * where its direction's box sits in the cell.
 */
function frameLayers(anim: Animation, d: number, f: number) {
  const drawn: { layer: Layer; box: Box; pixels: Uint8Array; left: number; top: number }[] = [];
  for (const component of anim.cof.order[cofDirection(d, anim.cof.directions)][f]) {
    const layer = anim.layers.get(component);
    const dir = layer?.dcc.directions[d];
    const frame = dir?.frames[f];
    if (!layer || !dir || !frame) continue;
    drawn.push({ layer, box: dir.box, pixels: frame.pixels, left: dir.box.left - anim.box.left, top: dir.box.top - anim.box.top });
  }
  return drawn;
}

/** Calls draw(x, y, paletteIndex, layer) for each pixel of one frame, in cell coordinates and the COF's layer order. */
export function eachPixel(anim: Animation, d: number, f: number, draw: (x: number, y: number, index: number, layer: Layer) => void) {
  for (const { layer, box, pixels, left, top } of frameLayers(anim, d, f)) {
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const index = pixels[x + y * box.width];
        if (index) draw(left + x, top + y, index, layer);
      }
    }
  }
}

/** One frame's palette indices drawn solid into `out` (rows `width` wide), its cell's corner at (dx, dy): eachPixel without a call a pixel. */
export function paintIndices(anim: Animation, d: number, f: number, out: Uint8Array, width: number, dx: number, dy: number) {
  for (const { box, pixels, left, top } of frameLayers(anim, d, f)) {
    for (let y = 0; y < box.height; y++) {
      const from = y * box.width;
      const to = dx + left + (dy + top + y) * width;
      for (let x = 0; x < box.width; x++) {
        const index = pixels[from + x];
        if (index) out[to + x] = index;
      }
    }
  }
}

/** Where a frame's pixels are inside its cell, or null when it draws nothing. */
export function trimmedBounds(anim: Animation, d: number, f: number): Bounds | null {
  let left = Infinity;
  let top = Infinity;
  let right = -1;
  let bottom = -1;
  for (const layer of frameLayers(anim, d, f)) {
    const { width, height } = layer.box;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        if (!layer.pixels[row + x]) continue;
        if (layer.left + x < left) left = layer.left + x;
        if (layer.left + x > right) right = layer.left + x;
        if (layer.top + y < top) top = layer.top + y;
        if (layer.top + y > bottom) bottom = layer.top + y;
      }
    }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

/** A layer's animation, from its DCC or (Mephisto, Diablo's and Baal's deaths) its DC6. */
function readLayer(ctx: Context, path: string): Dcc | null {
  try {
    const dcc = ctx.archives.read(`${path}.dcc`);
    if (dcc) return decodeDcc(dcc);
    const dc6 = ctx.archives.read(`${path}.dc6`);
    return dc6 ? decodeDc6(dc6) : null;
  } catch (error) {
    console.warn(`can't decode ${path}: ${(error as Error).message}`);
    return null;
  }
}

/** DC6: run-length encoded frames, bottom row first, laid out here like a DCC (each frame over its direction's box). */
function decodeDc6(data: Uint8Array): Dcc | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const directionCount = view.getUint32(16, true);
  const framesPerDirection = view.getUint32(20, true);
  const directions = [];
  for (let d = 0; d < directionCount; d++) {
    const frames: { box: Box; pixels: Uint8Array }[] = [];
    for (let f = 0; f < framesPerDirection; f++) {
      let p = view.getUint32(24 + (d * framesPerDirection + f) * 4, true);
      const flipped = view.getUint32(p, true);
      const width = view.getUint32(p + 4, true);
      const height = view.getUint32(p + 8, true);
      const box = { left: view.getInt32(p + 12, true), top: view.getInt32(p + 16, true) - height + 1, width, height };
      const end = p + 32 + view.getUint32(p + 28, true);
      const pixels = new Uint8Array(width * height);
      let x = 0;
      let y = flipped ? 0 : height - 1;
      for (p += 32; p < end; ) {
        const b = data[p++];
        if (b === 0x80) {
          x = 0;
          y += flipped ? 1 : -1;
        } else if (b & 0x80) x += b & 0x7f;
        else {
          if (y >= 0 && y < height) pixels.set(data.subarray(p, p + Math.min(b, width - x)), x + y * width);
          p += b;
          x += b;
        }
      }
      frames.push({ box, pixels });
    }
    const drawn = frames.filter((frame) => frame.box.width && frame.box.height);
    if (!drawn.length) return null;
    const box = unionBox(drawn.map((frame) => frame.box));
    directions.push({
      box,
      frames: frames.map((frame) => {
        const pixels = new Uint8Array(box.width * box.height);
        for (let y = 0; y < frame.box.height; y++) {
          pixels.set(frame.pixels.subarray(y * frame.box.width, (y + 1) * frame.box.width), frame.box.left - box.left + (frame.box.top - box.top + y) * box.width);
        }
        return { pixels };
      }),
    });
  }
  return { framesPerDirection, directions };
}
