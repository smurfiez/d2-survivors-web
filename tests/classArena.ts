// The classes at Hell and Terror in a Node arena (HOR-1155): a level-90 hero in her endgame gear, her build cast as the
// game casts it (tests/hordeArena.ts), against a horde of a Terror tier's life and Hell's resistances, each monster a D2
// kind of the act's roster drawn by its weight (difficulty.ts phaseMonsters), and the act's boss with his own. Needs the
// extracted catalog and item tables under public/d2 (`extracted`); without them (CI) a test that uses it skips.
import type { MercType } from '../src/game/hire.ts';
import { mercKit } from '../src/game/mercKit.ts';
import type { Worn } from '../src/game/merc.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, type Learned } from '../src/game/skills.ts';
import { kitFor, type PassiveId, type SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { monsterData, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import { CONTINUED_PLAYERS, phaseMonsters, playersLife } from '../src/game/difficulty.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { layRows, warlockInstalled } from '../src/game/classes/warlockInstalled.ts';
import { activeGear, applyGear, gearTotals, makeKrampusHide, makeKrampusLash, makeKrampusMask, makeRuneword, makeSetItem, makeUnique, type EquipSlot, type Item } from '../src/game/items.ts';
import { WARLOCK_RUNEWORDS } from '../src/game/classes/warlockItems.ts';
import { newPlayer } from '../src/game/player.ts';
import { replayHero } from '../src/game/resume.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Element, Enemy, Player } from '../src/game/types.ts';
import type { Difficulty } from '../src/game/items.ts';
import { castWorld } from './castWorld.ts';
import { inHorde, type HordeOptions, type HordeResult, type Probe } from './hordeArena.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

export { SKILLS };

export type { Difficulty };
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
export const extracted = ['monster-catalog.json', 'monsters.json', 'monster-missiles.json', 'itemstats.json'].every((f) => existsSync(`${D2}${f}`));
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

let loaded = false;
/** The extracted monsters and the uniques' D2 properties, the monsters on `difficulty` of a run continued past Baal. */
export function loadD2(difficulty: Difficulty = 'hell') {
  if (!loaded) {
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    // The Warlock's item rows (HOR-4429) where the process has him (D2S_WARLOCK=1) and the extraction is a D2R one with
    // him: his grimoires' uniques, Horazon's Splendor and his runewords, as a page on that extraction lays them.
    const his = warlockInstalled && existsSync(`${D2}warlock.json`) ? read('warlock.json') : null;
    useItemStats(his?.installed ? layRows(read('itemstats.json'), his.rows.itemstats) : read('itemstats.json'));
    loaded = true;
  }
  useDifficulty(difficulty, true);
}

interface Kind {
  id: string;
  weight: number;
  resists: Partial<Record<Element, number>>;
  undead: boolean;
  demon: boolean;
}

const rosters = new Map<string, Kind[]>();
/** Act `act`'s (0-4) roster on `difficulty` as its phases send it, each kind by its weight and its phase's minutes. */
export function roster(act: number, difficulty: Difficulty = 'hell'): Kind[] {
  const key = `${act}:${difficulty}`;
  const known = rosters.get(key);
  if (known) return known;
  loadD2(difficulty);
  const stage = ACTS[act];
  const catalogAct = monsterData()!.catalog.acts[act];
  const kinds = new Map<string, Kind>();
  let from = 0;
  for (const phase of stage.phases) {
    const minutes = Math.max(0, Math.min(phase.until, 6) - from);
    from = Math.min(phase.until, 6);
    const picks = phaseMonsters(phase, catalogAct, difficulty).map((m) => (typeof m === 'string' ? { id: m, weight: 1 } : m));
    const total = picks.reduce((n, p) => n + p.weight, 0);
    for (const p of picks) {
      let type;
      try {
        type = monsterType(p.id);
      } catch {
        continue;
      }
      if (type.behaviour === 'prop' || type.behaviour === 'nest' || type.behaviour === 'egg') continue;
      const resists = type.resists ?? Object.fromEntries(type.immune.map((e) => [e, 100]));
      const kind = kinds.get(p.id) ?? { id: p.id, weight: 0, resists, undead: type.undead, demon: type.demon };
      kind.weight += (minutes * p.weight) / total;
      kinds.set(p.id, kind);
    }
  }
  const list = [...kinds.values()].filter((k) => k.weight > 0);
  rosters.set(key, list);
  return list;
}

/** The act boss's resistances on `difficulty`. */
export function bossKind(act: number, difficulty: Difficulty = 'hell'): Kind {
  loadD2(difficulty);
  const type = monsterType(ACTS[act].boss.monster);
  return { id: type.id, weight: 1, resists: type.resists ?? {}, undead: type.undead, demon: type.demon };
}

function dressAs(e: Enemy, kind: Kind) {
  (e as { resists?: Kind['resists'] }).resists = kind.resists;
  e.type = { ...e.type, undead: kind.undead, demon: kind.demon, immune: (Object.entries(kind.resists) as [Element, number][]).filter(([, r]) => r >= 100).map(([el]) => el) };
}

/**
 * The boss's life: `life`, never below 1, so he stands the whole fight (an act boss outlasts any arena's seconds) while
 * what takes a share of his life (Static Field) finds it falling as it would.
 */
function standing(e: Enemy, life: number) {
  const hits = (e as unknown as { hits: number[] }).hits;
  let left = life;
  Object.defineProperty(e, 'life', {
    get: () => left,
    set: (v: number) => {
      if (v < left) hits.push(left - v);
      left = Math.max(1, v);
    },
    configurable: true,
  });
  e.maxLife = life;
}

/**
 * A dress for inHorde: each monster a kind of `act`'s roster on `difficulty` by weight, the boss the act's with `boss`
 * life. `plain`: no resistances.
 */
export function dressFor(act: number, difficulty: Difficulty = 'hell', boss = 1e7, plain = false) {
  const kinds = roster(act, difficulty);
  const total = kinds.reduce((n, k) => n + k.weight, 0);
  const bossOf = bossKind(act, difficulty);
  return (e: Enemy, isBoss: boolean) => {
    if (isBoss) standing(e, boss);
    if (plain) return;
    if (isBoss) return dressAs(e, bossOf);
    let r = simRandom() * total;
    for (const k of kinds) if ((r -= k.weight) <= 0) return dressAs(e, k);
    dressAs(e, kinds[kinds.length - 1]);
  };
}

/** A hero as the game rebuilds one from a saved run (resume.ts restoreRun): her history replayed, then her gear at her level. */
export function heroOf(cls: ClassName, level: number, history: string[], passives: Partial<Record<PassiveId, number>>, equipped: Partial<Record<EquipSlot, Item>>): Player {
  const player = newPlayer(cls, {} as HeroView);
  const first = activeGear(equipped, 1, cls);
  applyGear(player, gearTotals(first), 1);
  replayHero(player, history, gearTotals(first));
  player.level = level;
  const now = activeGear(equipped, level, cls);
  applyGear(player, gearTotals(first), -1);
  applyGear(player, gearTotals(now), 1);
  syncPassives(player, passives);
  player.life = player.maxLife;
  // What the class's upkeep gives on a run's first frame (the Barbarian's Strength from his level).
  kitFor(cls)!.setUp?.(castWorld(cls, [], player));
  return player;
}

/** A harness checkpoint's hero (tools/harness/checkpoints.ts): her build, history and worn gear. */
export function checkpointHero(file: string) {
  const cp = JSON.parse(readFileSync(file, 'utf8')).checkpoint;
  const b = cp.hero.build;
  const cls = cp.hero.cls as ClassName;
  const player = heroOf(cls, b.level, b.history, b.passives, cp.equipped);
  const learned: Learned = { skills: b.skills.map((s: { id: SkillId; level: number }) => ({ id: s.id, level: s.level })), passives: b.passives };
  return { cls, player, learned, build: b, equipped: cp.equipped as Partial<Record<EquipSlot, Item>> };
}

/** A history of `levels` level-ups and `points` stat points spent by `split` (its first, then its second for one in four). */
export function historyOf(levels: number, points: Partial<Record<'strength' | 'dexterity' | 'vitality' | 'energy', number>>) {
  const h: string[] = [];
  for (let i = 0; i < levels; i++) h.push('level');
  for (const [a, n] of Object.entries(points)) for (let i = 0; i < (n ?? 0); i++) h.push(`point:${a}`);
  return h;
}

/** Uniques by [name, base], rolled at item level 99 (their D2 properties' upper half on average). */
export function gearOf(items: Partial<Record<EquipSlot, [string, string]>>, seed = 11): Partial<Record<EquipSlot, Item>> {
  if (!loaded) loadD2();
  seedRandom(seed);
  const out: Partial<Record<EquipSlot, Item>> = {};
  for (const [slot, [name, base]] of Object.entries(items) as [EquipSlot, [string, string]][]) out[slot] = pieceOf(name, base);
  return out;
}

/**
 * A piece of gearOf's: a unique by name, or `Runeword:<name>` (D2's runewords and the Warlock's, HOR-4429) or
 * `Set:<name>` (a set item, Horazon's Splendor's pieces among them) on `base`, all rolled at item level 99.
 */
function pieceOf(name: string, base: string): Item {
  if (name.startsWith('Set:')) return makeSetItem({ name: name.slice(4), base }, 1, 99);
  if (!name.startsWith('Runeword:')) return makeUnique({ name, base }, 1, 99);
  const rw = name.slice(9);
  const his = WARLOCK_RUNEWORDS.find((d) => d.name === rw);
  const def = RUNEWORDS.find((d) => d.name === rw) ?? (his && { name: his.name, runes: his.runes, types: his.types, lvl: 1 });
  if (!def) throw new Error(`gearOf: no runeword ${rw}`);
  return makeRuneword(def as (typeof RUNEWORDS)[number], base, false, 1, 99);
}

/**
 * A hireling's endgame gear (HOR-8680): mercKit.ts's uniques for his type and picks, rolled at item level 99, with the
 * Desert Mercenary's Infinity (an ethereal Thresher) in his weapon's place, as 158 of the 166 deep heroes sampled on the
 * live boards gave him (26 Nov). The ladder's merc column wears it with --merc-gear endgame, the depth test's too.
 * `runeword` (--merc-gear runeword) also gives the Iron Wolf and the Rogue the aura runeword D2's players give each in
 * that slot: Last Wish (Might) on a Crystal Sword, Faith (Fanaticism) on a Hydra Bow, as Infinity is the Desert
 * Mercenary's. `christmas` (--merc-gear christmas, HOR-9184) puts the Frost Grump in Krampus's gifts for him instead:
 * Krampus's Lash in his hand, Krampus's Mask on his head and Krampus's Hide on him (HOR-9188); every other type as
 * `endgame`. `christmas-two` (HOR-9179) is `christmas` with a second weapon in his left hand: Last Wish (Might) on a
 * Berserker Axe, the strongest aura a one-handed axe, mace or club carries for the hero beside the Lash's Conviction.
 */
export function mercEndgame(type: MercType, picks: readonly string[], seed = 11, kit: 'endgame' | 'runeword' | 'christmas' | 'christmas-two' = 'endgame'): Worn {
  if (!loaded) loadD2();
  seedRandom(seed);
  const worn: Worn = Object.fromEntries(Object.entries(mercKit(type, picks)).map(([slot, piece]) => [slot, makeUnique(piece, 99, 99)]));
  const runeword = (name: string, base: string, ethereal = false) => makeRuneword(RUNEWORDS.find((d) => d.name === name)!, base, ethereal, 99, 99);
  if (type === 'desert') worn.weapon = runeword('Infinity', 'Thresher', true);
  if (kit === 'runeword' && type === 'ironWolf') worn.weapon = runeword('Last Wish', 'Crystal Sword');
  if (kit === 'runeword' && type === 'rogue') worn.weapon = runeword('Faith', 'Hydra Bow');
  if ((kit === 'christmas' || kit === 'christmas-two') && type === 'frostGrump') Object.assign(worn, { weapon: makeKrampusLash(), head: makeKrampusMask(), body: makeKrampusHide() });
  if (kit === 'christmas-two' && type === 'frostGrump') worn.shield = runeword('Last Wish', 'Berserker Axe');
  return worn;
}

/** An act boss's life in horde monsters' (the arena's default): a long fight's worth for what takes a share of it. */
export const BOSS_LIVES = 100;

export interface Arena {
  /** The act (0-4) whose roster and boss it takes. */
  act: number;
  difficulty?: Difficulty;
  /** The act boss's life (dressFor). */
  bossLife?: number;
  /** A horde monster's life: a Terror tier's (the harness's records: about 100,000 a monster arriving at tiers 1-4). */
  life?: number;
  count?: number;
  seconds?: number;
  /** No resistances: what the build deals before Hell's. */
  plain?: boolean;
  seed?: number;
  /** D2's /players in the horde's life (difficulty.ts playersAt): 8 in a run continued past Baal and on a tier. */
  players?: number;
  /** A body falls among the horde every so many seconds besides those the build slays (hordeArena.ts): none by default. */
  bodies?: number;
  /** Filled with what the horde's blows did (hordeArena.ts Probe). */
  probe?: Probe;
  /** A mercenary beside the hero (HOR-1680), with his picks (HOR-1683) and what he wears (HOR-8680): the ladder's merc column. */
  merc?: HordeOptions['merc'];
  /** Played as a Terror tier's run (hordeArena.ts): its class's and skills' shares on what she deals. */
  terror?: HordeOptions['terror'];
}

/** What `learned` deals in the arena's horde, and on its boss (at a fighter's or caster's distance). */
export function terror(cls: ClassName, learned: Learned, player: () => Player, a: Arena): { horde: HordeResult; boss: number } {
  const difficulty = a.difficulty ?? 'hell';
  const life = a.life ?? 100_000;
  const dress = dressFor(a.act, difficulty, a.bossLife ?? life * BOSS_LIVES, a.plain);
  const seconds = a.seconds ?? 20;
  const toughness = playersLife(a.players ?? CONTINUED_PLAYERS);
  const { merc, terror: tier } = a;
  const horde = inHorde(cls, learned, { horde: { count: a.count ?? 30, life }, bodies: a.bodies, toughness, player: player(), dress, seconds, seed: a.seed, difficulty, probe: a.probe, merc, terror: tier });
  const near = inHorde(cls, learned, { boss: { at: 50 }, player: player(), dress, seconds: 15, seed: a.seed, difficulty, merc, terror: tier }).boss;
  const far = inHorde(cls, learned, { boss: { at: 160 }, player: player(), dress, seconds: 15, seed: a.seed, difficulty, merc, terror: tier }).boss;
  return { horde, boss: Math.max(near, far) };
}
