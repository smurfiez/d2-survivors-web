// A run's world cut down to a hero and still monsters (HOR-222): a skill is cast through updateSkills, as the game
// casts it, and its projectiles, rings, fires and timers run until they land, so a test can read every hit a monster
// took. No art: everything flies as the placeholder shapes.
import { Container, Texture } from 'pixi.js';
import { expect } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, updateSkills, type Learned } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { updateAttack } from '../src/game/attack.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { runTimers, updateProjectiles, updateRings, updateZones } from '../src/game/effects.ts';
import { SpatialGrid } from '../src/game/grid.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { Enemy, Player, SkillState, World } from '../src/game/types.ts';
import { shownDamage } from '../src/game/skillDamage.ts';

/** A monster that stands still and never dies, logging every hit it takes. */
export interface Dummy extends Enemy {
  hits: number[];
}

export function dummy(x: number, y: number, radius = 14): Dummy {
  let life = 1e7;
  const hits: number[] = [];
  const e = {
    kind: 'zombie',
    type: { immune: [], art: 'zombie', size: 2, knockback: 0.5, melee: [], ranged: [], undead: false, demon: false },
    rank: 'normal',
    name: null,
    mods: [],
    look: null,
    x,
    y,
    radius,
    maxLife: 1e7,
    toughness: 1,
    speed: 0,
    might: 1,
    damage: 0,
    resist: 1,
    haste: 1,
    xp: 0,
    heading: null,
    tint: 0xffffff,
    anims: null,
    mode: 'walk',
    anim: null,
    modeTime: 0,
    attack: null,
    skill: null,
    frame: 0,
    direction: 0,
    animTime: 0,
    attackCooldown: 99,
    skillCooldown: 99,
    aiTime: 0,
    leader: null,
    retiring: false,
    born: 0,
    chilledFor: 0,
    hitFlash: 0,
    dead: false,
    sprite: { destroy() {}, position: { set() {} } },
    hits,
  } as unknown as Dummy;
  // Every hit takes its damage off in one go (combat.ts damageEnemy): log each.
  Object.defineProperty(e, 'life', {
    get: () => life,
    set: (v: number) => {
      if (v < life) hits.push(life - v);
      life = v;
    },
    configurable: true,
  });
  return e;
}

/** A monster of `maxLife` slain at (x, y) this frame: a body for the skills that use corpses to find. */
export function slain(x: number, y: number, maxLife: number): Enemy {
  const e = dummy(x, y);
  Object.defineProperty(e, 'life', { value: 0, writable: true });
  return Object.assign(e, { dead: true, maxLife });
}

/** A level-1 hero of `cls` at the origin facing right, in a world with `enemies` and nothing else. */
export function castWorld(cls: ClassName, enemies: Enemy[] = [dummy(120, 0)], player: Player = newPlayer(cls, {} as HeroView)): World {
  return {
    difficulty: 'normal',
    element: null,
    source: null,
    synergy: 1,
    time: 0,
    kills: 0,
    gold: 0,
    player,
    enemies,
    projectiles: [],
    rings: [],
    zones: [],
    flashes: [],
    missiles: [],
    corpses: [],
    hostiles: [],
    remains: [],
    afflictions: newPlayerAfflictions(),
    timers: [],
    pickups: [],
    belt: null,
    gemCount: 0,
    act: 0,
    actStart: 0,
    boss: null,
    actBoss: null,
    events: [],
    carry: () => true,
    grid: new SpatialGrid<Enemy>(48),
    layer: new Container(),
    // A kill can roll a drop (combat.ts hordeItem): every pickup lies as a blank (HOR-2965: a longer-lived creeper's
    // bites moved the shared random sequence, and a Barbarian's kill later in the file rolled an item and crashed).
    art: { missiles: {}, projectiles: { default: Texture.EMPTY }, summons: {}, anims: {}, pickups: new Proxy({}, { get: () => Texture.EMPTY }) },
    monsters: { hold() {}, raisedArt: () => null },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

const DT = 1 / 60;

/**
 * Casts the build's skill `id` once, as updateSkills does (its gear levels and synergies with it), and runs the world
 * for `seconds` without casting again: what it flies, rings, burns and schedules lands on the monsters. Returns false
 * if it found nothing to cast at.
 */
export function castOnce(world: World, learned: Learned, id: SkillId, seconds = 3, everyFrame?: (world: World) => void) {
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: s.id === id ? 0 : Infinity }));
  const update = kitFor(world.player.cls)?.update;
  let cast = false;
  for (let t = 0; t < seconds; t += DT) {
    everyFrame?.(world);
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    if (!cast) cast = updateSkills(world, { skills, passives: learned.passives }, DT) !== null;
    // Never again once it's cast (one cast's hits are what's measured); until then, ready every frame.
    for (const s of skills) s.cooldown = cast || s.id !== id ? Infinity : 0;
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update?.(world, DT);
    world.time += DT;
    runTimers(world);
  }
  return cast;
}

/**
 * Plays the build for `seconds` as a run does (HOR-391): every skill cast as its recharge lets it, and what each leaves
 * (a summon, a sentry, a storm) going on as more are cast. For what a long-lived skill deals, where one cast's isn't.
 * `everyFrame` returning true stops it there, before that frame plays.
 */
export function castFor(world: World, learned: Learned, seconds: number, everyFrame?: (world: World) => boolean | void) {
  const skills: SkillState[] = learned.skills.map((s) => ({ ...s, cooldown: 0 }));
  const update = kitFor(world.player.cls)?.update;
  for (let t = 0; t < seconds; t += DT) {
    if (everyFrame?.(world) === true) return;
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateSkills(world, { skills, passives: learned.passives }, DT);
    updateProjectiles(world, DT);
    updateRings(world, DT);
    updateZones(world, DT);
    update?.(world, DT);
    world.time += DT;
    runTimers(world);
  }
}

/** Plays the hero's plain Attack alone (attack.ts) for `seconds`: one blow or arrow, and what it lands, in the default. */
export function attackFor(world: World, seconds = 0.4) {
  for (let t = 0; t < seconds; t += DT) {
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    updateAttack(world, [], DT);
    updateProjectiles(world, DT);
    world.time += DT;
    runTimers(world);
  }
}

/** A build holding `skills` at their levels, and `passives`. */
export function build(skills: Partial<Record<SkillId, number>>, passives: Learned['passives'] = {}): Learned {
  return { skills: (Object.entries(skills) as [SkillId, number][]).map(([id, level]) => ({ id, level })), passives };
}

/** The hits one cast of `id` deals to a monster in front of the hero, and what the screen shows for it. */
export function measure(cls: ClassName, learned: Learned, id: SkillId, o: { player?: Player; at?: [number, number]; seconds?: number } = {}) {
  const player = o.player ?? newPlayer(cls, {} as HeroView);
  const target = dummy(...(o.at ?? [120, 0]));
  const world = castWorld(cls, [target], player);
  const level = learned.skills.find((s) => s.id === id)!.level;
  const shown = shownDamage(player, learned, { id, level });
  const cast = castOnce(world, learned, id, o.seconds);
  return { cast, hits: target.hits, shown };
}

/** Each hit the monster took is the shown hit, within the shown range. */
export function expectHits(hits: number[], shown: { min: number; max: number } | null) {
  expect(shown).not.toBeNull();
  expect(hits.length).toBeGreaterThan(0);
  for (const hit of hits) {
    expect(hit).toBeGreaterThanOrEqual(shown!.min - 1e-6);
    expect(hit).toBeLessThanOrEqual(shown!.max + 1e-6);
  }
}

export { SKILLS };
