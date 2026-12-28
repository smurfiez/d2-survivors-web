// A hero standing in a horde (the 2026-10-19 skills audit): castWorld's still dummies (castWorld.ts) can't tell a skill
// that clears a pack from one that shoots every bolt into one immortal monster. Here the monsters walk in, push each
// other apart as the game's do, die when their life runs out and are swept away, and the horde is kept at its count;
// an act boss stands apart, unmoved by knockback. Skills cast through updateSkills, as the game casts them.
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import type { Enemy, Player, SkillState, World } from '../src/game/types.ts';
import type { MercSpec } from '../src/game/hire.ts';
import { bringMerc, castMercGear, updateMerc, type Worn } from '../src/game/merc.ts';
import { mercJewels } from '../src/game/mercKit.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import { castWorld, dummy, slain } from './castWorld.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

export { SKILLS };

/** Life the horde has lost, overkill not counted: what a clear is made of. */
const lost = { total: 0 };

/**
 * What a build's blows did in the horde (HOR-1156's Barbarian probe), filled when HordeOptions.probe is given: each
 * source's hits, the life they took and what they dealt past a monster's death, and the hero's idle time and walk.
 */
export interface Probe {
  /** By skill (world.source; 'other' for what none names): hits, life taken, damage past death, kills. */
  sources: Record<string, { hits: number; taken: number; overkill: number; kills: number }>;
  /** Seconds no live horde monster stood within `reach` px of his body's edge (its own edge counted). */
  idle: number;
  /** The reach idle is measured at (default 60: his axes' 48 and a little). */
  reach: number;
  /** Pixels he moved. */
  walked: number;
  seconds: number;
  /** Monsters within 70 px of him (Whirlwind's spin), summed over frames: by seconds, the crowd he stands in. */
  crowd: number;
}

export const newProbe = (reach = 60): Probe => ({ sources: {}, idle: 0, reach, walked: 0, seconds: 0, crowd: 0 });
const probing: { probe: Probe | null; world: World | null; on: boolean } = { probe: null, world: null, on: false };

/**
 * A monster of `life` that dies; summoned, so its death skips the gem and the drops (combat.ts kill). `toughness`: the
 * run's /players life in it (Enemy.toughness), which a corpse's D2 life leaves out (Corpse Explosion's, a Death Sentry's).
 */
function mortal(x: number, y: number, life: number, toughness = 1): Enemy {
  const e = dummy(x, y) as unknown as Enemy;
  let left = life;
  Object.defineProperty(e, 'life', {
    get: () => left,
    set: (v: number) => {
      if (v < left) lost.total += Math.min(Math.max(left, 0), left - v);
      const p = probing.probe;
      if (p && probing.on && v < left && left > 0) {
        const src = probing.world?.source ?? 'other';
        const s = (p.sources[src] ??= { hits: 0, taken: 0, overkill: 0, kills: 0 });
        s.hits++;
        s.taken += Math.min(left, left - v);
        s.overkill += Math.max(0, -v);
        if (v <= 0) s.kills++;
      }
      left = v;
    },
    configurable: true,
  });
  return Object.assign(e, { maxLife: life, summoned: true, toughness });
}

export interface HordeOptions {
  /** Seconds counted, after `warm` seconds for summons and sentries to come up. */
  seconds?: number;
  warm?: number;
  /** A horde kept at `count` monsters of `life`, walking in from 80-320 px at 60 px a second. */
  horde?: { count: number; life: number } | null;
  /** An act boss `at` px in front of the hero (radius 24), which takes what's aimed at it. */
  boss?: { at: number } | null;
  /** A fresh body falls among the horde every so many seconds: what the rest of a build slays, for corpse skills. */
  bodies?: number;
  player?: Player;
  seed?: number;
  /** Dresses each monster as it comes (and the boss, `boss` true): its resistances, a D2 kind's (tests/classArena.ts). */
  dress?: (e: Enemy, boss: boolean) => void;
  /** The /players share of the horde's life (Enemy.toughness, enemies.ts lifeScale): 1 when left out. */
  toughness?: number;
  /** The world's difficulty, for what reads it (chill lengths): Normal's when left out. */
  difficulty?: World['difficulty'];
  /** Filled with what the build's blows did over the counted seconds (Probe). */
  probe?: Probe;
  /** A mercenary fights beside the hero (HOR-1680, merc.ts), at her level, with his picks and what he wears (HOR-8680): the ladder's merc column. */
  merc?: MercSpec & { worn?: Worn };
  /** A Terror tier's run (World.terror): its skills' shares on what she deals. */
  terror?: World['terror'];
}

export interface HordeResult {
  /** The horde's life lost a second, overkill not counted. */
  horde: number;
  /** Monsters of the horde slain a second. */
  kills: number;
  /** What the boss took a second. */
  boss: number;
}

const DT = 1 / 60;
const PRESS = 60;

/** Plays `learned` for its seconds in the horde, the boss or both, every skill cast as its recharge lets it. */
export function inHorde(cls: ClassName, learned: Learned, o: HordeOptions = {}): HordeResult {
  seedRandom(o.seed ?? 7);
  const player = o.player ?? newPlayer(cls, {} as HeroView);
  const world = castWorld(cls, [], player);
  const { seconds = 12, warm = 3, horde = null } = o;
  const spawn = () => {
    const a = simRandom() * Math.PI * 2;
    const r = 80 + simRandom() * 240;
    const e = mortal(player.x + Math.cos(a) * r, player.y + Math.sin(a) * r, horde!.life, o.toughness);
    o.dress?.(e, false);
    world.enemies.push(e);
  };
  // An act boss: knockback, stuns and charges barely move him, as in the game (barbarian.ts steadiness).
  const boss = o.boss ? (Object.assign(dummy(o.boss.at, 0, 24), { rank: 'actBoss' }) as ReturnType<typeof dummy>) : null;
  if (boss) o.dress?.(boss, true);
  if (boss) world.enemies.push(boss);
  if (o.difficulty) world.difficulty = o.difficulty;
  if (o.terror) world.terror = o.terror;
  if (horde) for (let i = 0; i < horde.count; i++) spawn();
  // The merc column's jewellery loadout (HOR-8679, hire.ts MercSpec.jewels) dressed in mercKit.ts's rings and amulet, over
  // any gear the arm gives him (HOR-8680's endgame and runeword kits).
  const worn = o.merc && (o.merc.jewels ? { ...(o.merc.worn ?? {}), ...mercJewels() } : o.merc.worn);
  if (o.merc) bringMerc(world, { type: o.merc.type, name: 0, picks: o.merc.picks, ...(worn && { worn }), onDeath: () => {} });
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor(cls)?.update;
  const tookBoss = () => (boss ? boss.hits.reduce((a, b) => a + b, 0) : 0);
  let [kills, lostAt, bossAt, nextBody] = [0, 0, 0, o.bodies ?? Infinity];
  lost.total = 0;
  Object.assign(probing, { probe: o.probe ?? null, world, on: false });
  let [px, py] = [player.x, player.y];
  for (let t = 0; t < seconds + warm; t += DT) {
    if (t - DT < warm && t >= warm) [kills, lostAt, bossAt, probing.on] = [0, lost.total, tookBoss(), true];
    if (o.probe && probing.on) {
      const p = o.probe;
      p.seconds += DT;
      p.walked += Math.hypot(player.x - px, player.y - py);
      const near = world.enemies.filter((e) => !e.dead && e !== boss && Math.hypot(e.x - player.x, e.y - player.y) <= player.radius + p.reach + e.radius);
      if (!near.length) p.idle += DT;
      p.crowd += DT * world.enemies.filter((e) => !e.dead && e !== boss && Math.hypot(e.x - player.x, e.y - player.y) <= 70 + e.radius).length;
    }
    [px, py] = [player.x, player.y];
    // The horde walks in to the hero's side and pushes itself apart.
    const live = world.enemies.filter((e) => !e.dead && e !== boss);
    for (const e of live) {
      const [dx, dy] = [player.x - e.x, player.y - e.y];
      const d = Math.hypot(dx, dy);
      const stop = player.radius + e.radius + 4;
      if (d > stop) {
        const step = Math.min(d - stop, PRESS * DT);
        e.x += (dx / d) * step;
        e.y += (dy / d) * step;
      }
    }
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const [a, b] = [live[i], live[j]];
        const [ox, oy] = [a.x - b.x, a.y - b.y];
        const d2 = ox * ox + oy * oy;
        const min = a.radius + b.radius;
        if (d2 >= min * min || d2 === 0) continue;
        const push = ((min - Math.sqrt(d2)) / Math.sqrt(d2)) * 0.5;
        a.x += ox * push;
        a.y += oy * push;
        b.x -= ox * push;
        b.y -= oy * push;
      }
    }
    if (t >= nextBody && live.length) {
      nextBody += o.bodies!;
      const near = live[Math.floor(simRandom() * live.length)];
      world.enemies.push(Object.assign(slain(near.x + (simRandom() - 0.5) * 30, near.y + (simRandom() - 0.5) * 30, horde?.life ?? 1000), { body: true, toughness: o.toughness ?? 1 }));
    }
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update?.(world, DT);
    // Her gear's skills after it, as the game runs them every frame (gearSkills.ts updateGearSkills): its auras, procs
    // and charges, and the poison and curses no Paladin's or Sorceress's kit ticks (her gear's poison too, HOR-3566).
    updateGearSkills(world, DT);
    if (o.merc) {
      updateMerc(world, DT);
      // And his gear's procs, cast from him as the game casts them (Game.ts castMercGear, HOR-3552): the arena rolled
      // them on his blows and never cast them, so the ladder's merc column fought with none (HOR-9193).
      castMercGear(world);
    }
    // What an aura lifts on her (Player.auraLifts), her gear's or his, takes hold through her passives, as the game syncs
    // them every frame: synced only beside a mercenary, gear's Might and Fanaticism did nothing here (HOR-180).
    syncPassives(player, learned.passives);
    world.time += DT;
    runTimers(world);
    // The game sweeps the slain away once the class's update has seen them (its corpses noted), and sends more.
    const died = world.enemies.filter((e) => e.dead && !(e as { body?: boolean }).body).length;
    world.enemies = world.enemies.filter((e) => !e.dead);
    if (t >= warm) kills += died;
    if (horde) for (let i = 0; i < died; i++) spawn();
  }
  Object.assign(probing, { probe: null, world: null, on: false });
  return { horde: (lost.total - lostAt) / seconds, kills: kills / seconds, boss: (tookBoss() - bossAt) / seconds };
}

/** A build holding `skills` at their levels, and `passives`. */
export function holding(skills: Partial<Record<SkillId, number>>, passives: Learned['passives'] = {}): Learned {
  return { skills: (Object.entries(skills) as [SkillId, number][]).map(([id, level]) => ({ id, level })), passives };
}

/** Mid-act density with Act III's life (the field sampled in Node: 27 within 200 px in Act IV, 200-2,400 life). */
export const HORDE = { horde: { count: 30, life: 1000 }, bodies: 0.25 } as const;
/** An act boss at a caster's distance, and at a fighter's. */
export const BOSS_FAR = { boss: { at: 160 } } as const;
export const BOSS_NEAR = { boss: { at: 50 } } as const;
