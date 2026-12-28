// The mercenary against each stage's monsters (HOR-2224): his life, Damage Reduced and resistances at the stage's level,
// with and without gear, against one blow of the stage's monsters (D2's kinds of every act's roster, as the act sends
// them, made by spawnEnemy as a run makes them), and the hero's the same way, for scale. Plus his own damage a second on
// a still target, alone, against the stage's monster life. Played through Vitest (tests/mercStagesRun.test.ts), which
// loads the game's modules as the tests do:
//   MERC_STAGES=1 npx vitest run tests/mercStagesRun.test.ts --silent=false
// MERC_RANKS=5 gives him Charsi's three wares for him at that many ranks each (HOR-2544; past 5, ranks past the maximum).
// Needs the extracted catalog and tables under public/d2.
//
// A blow is what strike() and a monster missile deal him (enemies.ts): its physical part through his Damage Reduced, an
// Enchanted mod's element and an aura's through his resistance after the difficulty's penalty. A pack's time to kill
// him: PACK monsters of the kind swinging at him, each a blow every SWING seconds, his regeneration ignored.
import { Container, Texture } from 'pixi.js';
import { ACTS, ACT_LENGTH } from '../../src/game/acts/index.ts';
import { heroResistance, physicalTaken } from '../../src/game/combat.ts';
import { DIFFICULTY } from '../../src/game/difficulty.ts';
import { ENCHANT_SHARE, spawnEnemy } from '../../src/game/enemies.ts';
import { HIRE_LEVEL, type MercType } from '../../src/game/hire.ts';
import type { Item } from '../../src/game/items.ts';
import { mercLifeShare, mercPlayer, NO_WARES, type MercWares, type Worn } from '../../src/game/merc.ts';
import { debugMercRanks, mercWares, type Save } from '../../src/game/meta.ts';
import { auraBlow } from '../../src/game/monsterAuras.ts';
import { monsterType } from '../../src/game/bestiary.ts';
import { randomUniqueMods } from '../../src/game/randomUniques.ts';
import { tierRun } from '../../src/game/terror.ts';
import { eliteMods, hordeMods, rollAffixes } from '../../src/game/terrorAffixes.ts';
import type { Element, Enemy, Player, World } from '../../src/game/types.ts';
import { castWorld } from '../../tests/castWorld.ts';
import { gearOf, loadD2, roster } from '../../tests/classArena.ts';
import { holding, inHorde } from '../../tests/hordeArena.ts';
import { ARCHETYPES, heroAt, STAGES as LADDER_STAGES } from './ladder.ts';
import { seedRandom } from '../../tests/random.ts';

export interface MercStage {
  id: string;
  name: string;
  difficulty: World['difficulty'];
  /** The hero's level there, and so his. */
  level: number;
  /** A Terror tier, else a run continued past Baal on Nightmare and Hell (a fresh one on Normal). */
  tier?: number;
  /** The ladder stage whose heroes stand for the hero's side. */
  ladder: string;
  acts: number[];
}

export const MERC_STAGES: MercStage[] = [
  { id: 'normal5', name: 'Normal Act V', difficulty: 'normal', level: 50, ladder: 'normal5', acts: [4] },
  { id: 'nightmare', name: 'Nightmare', difficulty: 'nightmare', level: 74, ladder: 'nightmare', acts: [0, 1, 2, 3, 4] },
  { id: 'hell', name: 'Hell', difficulty: 'hell', level: 86, ladder: 'hell', acts: [0, 1, 2, 3, 4] },
  { id: 'terror1', name: 'Terror 1', difficulty: 'hell', level: 90, tier: 1, ladder: 'terror1', acts: [0, 1, 2, 3, 4] },
  { id: 'terror5', name: 'Terror 5', difficulty: 'hell', level: 92, tier: 5, ladder: 'terror4', acts: [0, 1, 2, 3, 4] },
  { id: 'terror10', name: 'Terror 10', difficulty: 'hell', level: 94, tier: 10, ladder: 'terror4', acts: [0, 1, 2, 3, 4] },
  { id: 'terror20', name: 'Terror 20', difficulty: 'hell', level: 96, tier: 20, ladder: 'terror4', acts: [0, 1, 2, 3, 4] },
  { id: 'terror30', name: 'Terror 30', difficulty: 'hell', level: 98, tier: 30, ladder: 'terror4', acts: [0, 1, 2, 3, 4] },
];

/** Monsters swinging at him at once in a pack, and the seconds between one's blows (a swing and enemies.ts ATTACK_REST). */
export const PACK = 4;
export const SWING = 1.4;

/** What a player gives him by a stage: a helm and a body armor of the stage's uniques, and a weapon of his kind. */
const GEAR: Record<'normal' | 'nightmare' | 'hell', Partial<Record<'head' | 'body', [string, string]>>> = {
  normal: { head: ['Tarnhelm', 'Skull Cap'], body: ["Blinkbat's Form", 'Leather Armor'] },
  nightmare: { head: ["Rockstopper", 'Sallet'], body: ['Shaftstop', 'Mesh Armor'] },
  hell: { head: ["Vampire Gaze", 'Grim Helm'], body: ['Shaftstop', 'Mesh Armor'] },
};

/** A world of `stage` in act `act` for spawnEnemy: halfway into the act (a fresh Normal one's /players ramp). */
export function stageWorld(stage: MercStage, act: number): World {
  loadD2(stage.difficulty);
  const w = castWorld('sorceress', []);
  const continued = stage.difficulty !== 'normal';
  return Object.assign(w, {
    difficulty: stage.difficulty,
    act,
    time: 5000 + ACT_LENGTH / 2,
    actStart: 5000,
    ...(continued && { pastBaal: stage.difficulty === 'hell' ? 2 : 1 }),
    terror: stage.tier ? tierRun(stage.tier, []) : null,
    layer: new Container(),
    monsters: { anims: () => null, hold() {}, raisedArt: () => null, missileInfo: () => null },
    art: { ...w.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

/** A body's defences as a blow reads them. */
interface Guard {
  life: number;
  /** What's left of a physical blow (combat.ts physicalTaken). */
  physical: number;
  /** What's left of each element after the difficulty's penalty. */
  left: (element: Element) => number;
}

export function guardOf(player: Player, difficulty: World['difficulty']): Guard {
  const penalty = DIFFICULTY[difficulty].resistPenalty;
  return {
    life: player.maxLife,
    physical: physicalTaken(player) * (player.damageTaken ?? 1) * (player.meleeTaken ?? 1),
    left: (element) => 1 - heroResistance(player, element, penalty) / 100,
  };
}

/** One blow of `e` on `g`: its biggest attack, melee or missile, its Enchanted element and its aura's. */
export function blowOn(e: Enemy, g: Guard, difficulty: World['difficulty']) {
  let most = 0;
  for (const attack of [...e.type.melee, ...e.type.ranged]) {
    const own = attack.ownDamage;
    const physical = own === undefined ? attack.damage * e.might : 0;
    const effect = own !== undefined ? own * (e.might / (e.boost ?? 1)) : 0;
    most = Math.max(most, physical * g.physical + effect * g.left('magic'));
  }
  const swing = e.type.melee[0]?.damage ?? e.type.ranged[0]?.damage ?? 0;
  const elemental = e.might / (e.boost ?? 1);
  const share = e.rank === 'normal' ? ENCHANT_SHARE.minion[difficulty] : ENCHANT_SHARE.unique;
  const ENCHANTED: Record<string, Element> = { fire: 'fire', cold: 'cold', lightning: 'lightning' };
  for (const mod of e.mods) if (ENCHANTED[mod]) most += swing * elemental * share * g.left(ENCHANTED[mod]);
  const aura = e.aura && auraBlow(e.aura);
  if (aura) most += aura.damage * g.left(aura.element);
  return most;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};
const percentile = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
};

/** A Terror tier's affixes: the harness arms' typical rolls (targets.ts TERROR_AFFIXES) to tier 4, else a seeded roll. */
function stageAffixes(stage: MercStage, roll: number): string[] {
  if (!stage.tier) return [];
  if (stage.tier < 3) return ['fire'];
  if (stage.tier < 5) return ['fast', 'fire'];
  seedRandom(1000 * stage.tier + roll);
  return rollAffixes(stage.tier);
}

/** Rolls of a Terror tier's affixes the blows are taken over. */
const ROLLS = 4;

/**
 * The stage's blows, by rank: every kind of every act's roster, with the mods a run gives each rank (a champion pack's
 * flavour, a random unique's D2 mods, a tier's affixes on its elites and, from tier 6, its horde), and each act's boss.
 */
export function stageBlows(stage: MercStage, seed = 7) {
  const out: Record<'normal' | 'champion' | 'boss' | 'actBoss', { e: Enemy; weight: number }[]> = { normal: [], champion: [], boss: [], actBoss: [] };
  const difficulty = stage.difficulty;
  for (let roll = 0; roll < (stage.tier ? ROLLS : 1); roll++) {
    const affixes = stageAffixes(stage, roll);
    seedRandom(seed + roll);
    for (const act of stage.acts) {
      const w = stageWorld(stage, act);
      if (w.terror) w.terror.affixes = affixes;
      for (const kind of roster(act, difficulty)) {
        let type;
        try {
          type = monsterType(kind.id);
        } catch {
          continue;
        }
        const flavour = affixes.includes('possessed') ? 'possessed' : weighted(DIFFICULTY[difficulty].champions);
        const mods = {
          normal: hordeMods(affixes, stage.tier ?? 0, type),
          champion: eliteMods(affixes, [flavour], false, type),
          boss: eliteMods(affixes, randomUniqueMods(difficulty, type), true, type),
        };
        for (const rank of ['normal', 'champion', 'boss'] as const) out[rank].push({ e: spawnEnemy(w, kind.id, 0, 0, { rank, mods: mods[rank] }), weight: kind.weight });
      }
      if (roll === 0) out.actBoss.push({ e: spawnEnemy(w, ACTS[act].boss.monster, 0, 0, { rank: 'actBoss' }), weight: 1 });
    }
  }
  return out;
}

/** One of `table` by its weights. */
function weighted(table: [string, number][]) {
  const total = table.reduce((n, [, w]) => n + w, 0);
  let r = Math.random() * total;
  for (const [id, w] of table) if ((r -= w) <= 0) return id;
  return table[table.length - 1][0];
}

export interface StageRow {
  stage: string;
  who: string;
  life: number;
  reduced: number;
  resist: number;
  /** One blow of each rank, as a share of his life: the median kind's and the 90th percentile's. */
  normal: [number, number];
  champion: [number, number];
  boss: [number, number];
  actBoss: number;
  /** Seconds a pack of PACK of the median normal kind (a champion pack's) takes to kill him. */
  packNormal: number;
  packChampion: number;
}

function rowOf(stage: MercStage, who: string, player: Player, blows: ReturnType<typeof stageBlows>): StageRow {
  const g = guardOf(player, stage.difficulty);
  const of = (rank: keyof typeof blows) => blows[rank].map(({ e }) => blowOn(e, g, stage.difficulty) / g.life);
  const n = of('normal');
  const c = of('champion');
  const b = of('boss');
  return {
    stage: stage.id,
    who,
    life: Math.round(g.life),
    reduced: Math.round((1 - g.physical) * 100),
    resist: Math.round((1 - g.left('fire')) * 100),
    normal: [median(n), percentile(n, 0.9)],
    champion: [median(c), percentile(c, 0.9)],
    boss: [median(b), percentile(b, 0.9)],
    actBoss: Math.max(...of('actBoss')),
    packNormal: SWING / PACK / median(n),
    packChampion: SWING / PACK / median(c),
  };
}

/** His gear at `stage`, each piece a unique rolled at item level 99 (classArena.ts gearOf). */
export function stageGear(stage: MercStage): Worn {
  const tier = stage.difficulty;
  return gearOf(GEAR[tier]) as Partial<Record<'head' | 'body', Item>>;
}

/** Charsi's wares for him (HOR-2544) at `ranks` ranks of each, past 5 as ranks past the maximum, as a save that bought them has. */
export function waresAt(ranks: number): MercWares {
  const save = { ranks: {}, extraRanks: {} } as unknown as Save;
  debugMercRanks(save, ranks);
  return mercWares(save);
}

/**
 * Every type at `stage`, bare and in the stage's gear, with Charsi's `wares` for him (HOR-2544), and the stage's ladder
 * heroes (their median), as share of life a blow takes.
 */
export function stageRows(stage: MercStage, types: MercType[] = ['rogue', 'desert', 'ironWolf', 'barbarian'], wares: MercWares = NO_WARES): StageRow[] {
  const blows = stageBlows(stage);
  const rows: StageRow[] = [];
  for (const type of types) {
    const level = Math.max(HIRE_LEVEL[type], stage.level);
    const scale = mercLifeShare(stageWorld(stage, stage.acts[0]));
    rows.push(rowOf(stage, `${type}`, mercPlayer(type, level, undefined, {}, scale, wares), blows));
    rows.push(rowOf(stage, `${type}+gear`, mercPlayer(type, level, undefined, stageGear(stage), scale, wares), blows));
  }
  const ladder = LADDER_STAGES.find((s) => s.id === stage.ladder)!;
  const heroes = ARCHETYPES.map((a) => rowOf(stage, a.id, heroAt(a, { ...ladder, level: stage.level }), blows));
  const mid = (pick: (r: StageRow) => number) => median(heroes.map(pick));
  rows.push({
    stage: stage.id,
    who: 'hero (median)',
    life: mid((r) => r.life),
    reduced: mid((r) => r.reduced),
    resist: mid((r) => r.resist),
    normal: [mid((r) => r.normal[0]), mid((r) => r.normal[1])],
    champion: [mid((r) => r.champion[0]), mid((r) => r.champion[1])],
    boss: [mid((r) => r.boss[0]), mid((r) => r.boss[1])],
    actBoss: mid((r) => r.actBoss),
    packNormal: mid((r) => r.packNormal),
    packChampion: mid((r) => r.packChampion),
  });
  return rows;
}

/** His own damage a second alone on a still target near him (the hero beside him casting nothing), over `seconds`. */
export function mercDps(type: MercType, stage: MercStage, picks?: readonly string[], seconds = 15) {
  const level = Math.max(HIRE_LEVEL[type], stage.level);
  const ladder = LADDER_STAGES.find((s) => s.id === stage.ladder)!;
  const hero = heroAt(ARCHETYPES[0], { ...ladder, level });
  // Her gear's "+N to <skill>" casts her class's skill she doesn't hold (HOR-4537), and she holds none here: what she
  // casts would count as his.
  hero.skillLevels = undefined;
  return inHorde(hero.cls, holding({}), { boss: { at: 120 }, player: hero, seconds, difficulty: stage.difficulty, merc: { type, ...(picks && { picks: [...picks] }) } }).boss;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const blows = (x: number) => (x > 0 ? (1 / x).toFixed(1) : '∞');

/** The report's table: per stage and body, his life and guard and the blows each rank takes to kill him. */
export function stageReport(rows: StageRow[]) {
  const out = [
    '| Stage | Body | Life | DR | Fire res | Normal: blows (90th) | Champion | Unique | Act boss | Pack of 4, s | Champion pack, s |',
    '| -- | -- | --: | --: | --: | --: | --: | --: | --: | --: | --: |',
  ];
  for (const r of rows)
    out.push(
      `| ${r.stage} | ${r.who} | ${r.life} | ${r.reduced}% | ${r.resist}% | ${blows(r.normal[0])} (${blows(r.normal[1])}) | ${blows(r.champion[0])} (${blows(r.champion[1])}) | ${blows(r.boss[0])} (${blows(r.boss[1])}) | ${blows(r.actBoss)} | ${r.packNormal.toFixed(1)} | ${r.packChampion.toFixed(1)} |`,
    );
  return out.join('\n');
}

export { pct };

/** The stage's median horde monster's life, as spawnEnemy makes it there (its /players and tier in). */
export function stageLife(stage: MercStage) {
  return median(stageBlows(stage).normal.map(({ e }) => e.maxLife));
}
