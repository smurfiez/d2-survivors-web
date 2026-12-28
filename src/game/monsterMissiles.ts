import { Sprite } from 'pixi.js';
import { afflict, burnMana, cursePlayer, hitElement } from './playerAfflictions.ts';
import { PROBE, takenFrom } from './balanceProbe.ts';
import { missileSkill, struckBy } from './deathCause.ts';
import { play } from './audio.ts';
import { missilePoints, type HitEffect } from './bestiary.ts';
import { asBlow, blockHit, hurtPlayer } from './combat.ts';
import { monsterHits } from './defense.ts';
import { spawnLightning, spawnMissile, sweeps } from './effects.ts';
import { missileDirection, missileFrame } from './missiles.ts';
import { floorSpeed } from './sprites.ts';
import { bodyMet } from './summonBodies.ts';
import type { Enemy, HostileMissile, World } from './types.ts';
import { simRandom } from './simRandom.ts';
import { SimMath } from './simMath.ts';

/**
 * Missiles monsters fire at the player, with their missiles.txt art, speed, range and sounds: Dark Rangers' arrows,
 * Fallen Shaman fire, Quill Rat spikes, Andariel's poison, Lightning Enchanted bolts. They fly straight (charged bolts
 * wander), hit only the player, and burst into their ExplosionMissile.
 */

/** D2 missile Vel is per 25 fps frame; this many world units per second per point keeps D2's speeds relative. */
const SPEED_PER_VELOCITY = 16;
const D2_FPS = 25;
const HIT_RADIUS = 6;
const MAX_HOSTILES = 300;
/** Shown when a missile isn't extracted: a plain dot. */
const PLACEHOLDER_TINT = 0xffc070;
/** A lightning bolt with no art of its own (monsterlight) is drawn in lightninghit pieces, at most this long and this far past you. */
const BOLT_DRAWN = 480;
const BOLT_PIECE = 'lightninghit';
const BOLT_PAST = 60;
/**
 * Missiles D2 guides at their target (missiles.txt pSrvDoFunc 7, Guided Arrow's and Bone Spirit's; D2Game's SrvDo07):
 * every Param1 frames (its Retarget Frame, 5 for a Bone Spirit) it turns straight at its target, but only while that is
 * more than `near` and less than `far` subtiles off (3 < distance < 25). Nearer it flies on as it was; farther, straight:
 * outrun past 25 subtiles, it loses you. It dies with its caster (the same function ends it once its owner is dead), and
 * at the end of its Range (128 frames, 5.1 s), so a hero running straight away from one fired from 10 subtiles off keeps
 * ahead of it until it fades. It used to turn 2.4 radians a second toward the player all its life, from anywhere, and
 * outlived the Oblivion Knight that cast it: 66% of what god-mode runs took in Act IV (HOR-202).
 */
export const GUIDED: Record<string, { every: number; near: number; far: number }> = {
  monbonespirit: { every: 5 / D2_FPS, near: 3, far: 25 },
};

/**
 * missiles.txt's NextHit missiles the monsters fire, and their NextDelay, in frames (1.14d): one that reaches her puts
 * D2's JUSTHIT state on her for that long, and while it's on no NextHit missile can (D2MOO MissMode.cpp: the unit-find
 * callbacks skip a unit in JUSTHIT for a missile with nNextHit; the hit handler sets it, landed or missed). So a nova
 * strikes her once, not with every shard over her: a Cold Enchanted unique's 16-shard death nova at her feet took 16
 * shards' cold in one frame (HOR-1449, 11,979 on a level 95 Barbarian), where D2's takes one. The rings (HOR-1449), and
 * D2's other NextHit missiles here (HOR-1507): Baal's Mana Rift stream (baal inferno), a Gloam's or Burning Soul's Chain
 * Lightning, the Death Mauler's maul and a viper's fire cloud. Charged bolts, Lightning Enchanted's included, have no
 * NextHit: they still strike her each, as D2's do.
 */
export const NEXT_HIT: Record<string, number> = {
  coldunique: 3,
  frostnova: 4,
  mephfrostnova: 4,
  diabfire: 4,
  'baal nova': 4,
  'baal cold maker': 4,
  'baal inferno': 4,
  chainlightning: 4,
  'death mauler': 10,
  viper_firecloud: 4,
};
/** Until when the hero is in D2's JUSTHIT state (NEXT_HIT), per run. */
const justHit = new WeakMap<World, number>();

export interface FireOptions {
  /** Speed multiplier (Andariel's nova fans out slower than a shot). */
  speed?: number;
  /** Seconds it flies instead of its Range. */
  life?: number;
  mods?: string[];
  /** How wide it hits, instead of a shot's (a blizzard shard falling on the ground). */
  radius?: number;
  /** Who fired it: a guided missile dies with it. */
  owner?: Enemy;
  /** Whose it is when it has no owner (a nova's, an Enchanted's burst): what it's put down to as it hits (HOR-963). */
  by?: Enemy;
  /** Its damage is magic, whatever its missiles.txt row says (Baal's Mana Rift: its skill's EType mag). */
  magic?: boolean;
}

/** Fires missile `name` from (x, y) along `angle`. Returns false when there's nothing to fire (not extracted). */
export function fireMissile(world: World, name: string, x: number, y: number, angle: number, damage: number, effect: HitEffect | null, o: FireOptions = {}) {
  const info = world.monsters.missileInfo(name);
  if (!info || world.hostiles.length >= MAX_HOSTILES) return false;
  const anim = world.art.missiles[name] ?? null;
  const sprite = new Sprite(anim ? anim.frames[0][0] : (world.art.projectiles.chargedBolt ?? world.art.projectiles.default));
  if (anim) {
    sprite.anchor.set(anim.anchorX, anim.anchorY);
    sprite.blendMode = anim.blend;
  } else {
    sprite.anchor.set(0.5);
    sprite.tint = PLACEHOLDER_TINT;
  }
  sprite.position.set(x, y);
  world.layer.addChild(sprite);
  const speed = Math.max(4, info.velocity) * SPEED_PER_VELOCITY * (o.speed ?? 1);
  const life = o.life ?? Math.max(0.3, info.range / D2_FPS);
  // missiles.txt draws nothing for some (a monster's Lightning, a Gloam's bolt): D2 draws the bolt they link to.
  if (!info.pages.length) {
    sprite.visible = false;
    if (info.links?.includes(BOLT_PIECE)) {
      // Drawn as far as it can go, but not much past you.
      const length = Math.min(BOLT_DRAWN, speed * life, SimMath.hypot(world.player.x - x, world.player.y - y) + BOLT_PAST);
      spawnLightning(world, x, y, x + SimMath.cos(angle) * length, y + SimMath.sin(angle) * length, 0, BOLT_PIECE, 'foe');
    }
  }
  world.hostiles.push({
    name,
    x,
    y,
    vx: SimMath.cos(angle) * speed,
    vy: SimMath.sin(angle) * speed,
    radius: o.radius ?? HIT_RADIUS,
    damage,
    effect,
    life,
    age: 0,
    jitter: /chargedbolt/i.test(info.pages[0] ?? ''),
    guided: GUIDED[name] ?? null,
    retarget: GUIDED[name]?.every ?? 0,
    owner: o.owner ?? null,
    shooter: o.owner ?? o.by ?? null,
    mods: o.mods ?? [],
    // A Bone Spirit carries only its own magic (missiles.txt EType mag, no SrcDamage).
    magic: o.magic ?? (info.element === 'mag' && info.srcDamage === 0),
    anim,
    dead: false,
    sprite,
  });
  if (info.travelSound) play(info.travelSound, { at: world.hostiles.at(-1) });
  return true;
}

/** One missile's damage: its own missiles.txt damage (in 256ths, as monster missiles list it) or the attack's. */
export function missileDamage(world: World, name: string, attackDamage: number) {
  const own = world.monsters.missileInfo(name)?.damage;
  if (!own) return attackDamage;
  // 1792 means 7: D2 lists most monster missile damage in 256ths, a few at a HitShift under 8 (bestiary.ts missilePoints).
  return Math.max(attackDamage * 0.5, missilePoints(name, (own[0] + own[1]) / 2) * 3);
}

export function updateHostileMissiles(world: World, dt: number) {
  const { player } = world;
  for (const m of world.hostiles) {
    if (m.dead) continue;
    m.life -= dt;
    m.age += dt;
    if (m.life <= 0) {
      burst(world, m, false);
      continue;
    }
    if (m.jitter) {
      // Charged bolts wander like the Sorceress's.
      const turn = (simRandom() - 0.5) * 6 * dt;
      const cos = SimMath.cos(turn);
      const sin = SimMath.sin(turn);
      const vx = m.vx * cos - m.vy * sin;
      m.vy = m.vx * sin + m.vy * cos;
      m.vx = vx;
    }
    if (m.guided) {
      // A guided missile is gone once its caster is (D2's SrvDo07).
      if (m.owner?.dead) {
        burst(world, m, false);
        continue;
      }
      guide(m, player, dt);
    }
    // In moves of a 60 Hz frame's, each met by what it passes, as effects.ts sweeps (HOR-1649).
    const n = sweeps(dt);
    for (let i = 0; i < n && !m.dead; i++) {
      m.x += (m.vx * dt) / n;
      m.y += (m.vy * dt) / n;
      const r = m.radius + player.radius;
      if ((player.x - m.x) ** 2 + (player.y - m.y) ** 2 <= r * r) strikeWith(world, m, player);
      // One that meets her mercenary's body or a summon's strikes it instead (HOR-1680, HOR-5200), as D2's missiles hit
      // whatever they meet.
      else {
        const body = bodyMet(world, m.x, m.y, m.radius, world.merc?.standing ? world.merc.player : null, m.shooter);
        if (body) {
          world.player = body;
          strikeWith(world, m, body);
          world.player = player;
        }
      }
    }
    if (m.dead) continue;
    m.sprite.position.set(m.x, m.y);
    m.sprite.zIndex = m.y + 1;
    if (m.anim) m.sprite.texture = missileFrame(m.anim, missileDirection(m.vx, m.vy, m.anim.directions), m.age);
  }
}

/** A missile meeting `target`, world.player while it lands: the hero, or her mercenary or a summon (who take no afflictions). */
function strikeWith(world: World, m: HostileMissile, target: World['player']) {
  // A NextHit missile passes over her while she's just been hit by one.
  const nextHit = NEXT_HIT[m.name];
  if (nextHit !== undefined && !target.hireling) {
    if (world.time < (justHit.get(world) ?? -Infinity)) return;
    justHit.set(world, world.time + nextHit / D2_FPS);
  }
  // A shield turns it aside whole, as D2 blocks missiles (combat.ts blockHit), but only one with physical damage: D2MOO
  // MissMode.cpp passes bBlock = dwPhysDamage != 0, so a bolt of pure lightning, a nova's cold shard or a Bone Spirit's
  // magic is never blocked (HOR-1555).
  // And D2's chance to hit before that (defense.ts, HOR-5089, off for now), on the same missiles: its attack rating against
  // her Defense, a miss spent on her as a block is.
  if (m.damage > 0 && !m.magic && ((m.shooter && !monsterHits(world, m.shooter)) || blockHit(world))) {
    burst(world, m);
    return;
  }
  // What struck her, for the death screen and the balance probe: never what struck him.
  if (!target.hireling) {
    struckBy(m.shooter, missileSkill(m.name));
    if (PROBE) takenFrom(`${m.name} (missile)`, m.owner);
  }
  // Its element, with what it carries (a poison, a chill, a freeze); a mercenary takes none of it.
  const effect = target.hireling ? null : m.effect;
  // Some monsters' elements come with only a share of their shots (HitEffect.chance), rolled once here.
  const carried = effect && (effect.chance === undefined || simRandom() < effect.chance) ? { ...effect, chance: undefined } : null;
  // Gear's Defense vs. Missile cuts its blow; a Bone Spirit's is magic, which Magic Damage Reduced cuts.
  // One blow, its parts with it (combat.ts asBlow, HOR-2581).
  const blow = m.damage * (m.magic ? 1 : (target.missileTaken ?? 1));
  let landed = false;
  // Whether she avoided the missile (Avoid, Evade, the Sorceress's armors): D2 rolls a missile's hit once, and one that
  // misses her does nothing to her, its poison, chill and curse with it (HOR-2833). The first part to land decides it:
  // the blow, or the element on a missile without one.
  let avoided = false;
  asBlow('missile', () => {
    if (blow > 0) {
      landed = hurtPlayer(world, blow, !m.magic, m.magic ? 'magic' : null);
      avoided = !landed;
    }
    if (!carried) {
      // Nothing of its own to land: a missile that is only its curse or its chill asks her avoid once.
      if (blow <= 0 && !target.hireling && m.mods.length) avoided = !!target.avoidHit?.(world, 0);
      return;
    }
    // The element asks her avoid on its own, as it always has: the Assassin's Weapon Block rolls for it again, and Iron
    // Maiden and Spirit of Barbs answer it again (kept: one roll would take from her, the no-nerfs rule in docs/working.md).
    const extra = carried.type === 'pois' ? 0 : carried.damage;
    const struck = extra > 0 ? hurtPlayer(world, extra, false, hitElement(carried)) : blow > 0 ? landed : !target.avoidHit?.(world, 0);
    if (blow <= 0) avoided = !struck;
    // Its poison, chill or freeze only on a missile that reached her.
    if (!avoided) afflict(world, carried);
  });
  if (!target.hireling) {
    // A Mana Burn archer's arrows drain as its blows do (HOR-455).
    if (landed && m.owner?.manaBurn) burnMana(world, m.owner.manaBurn);
    if (!avoided) hitMods(world, m.mods);
  }
  const info = world.monsters.missileInfo(m.name);
  if (info?.hitSound) play(info.hitSound, { at: target });
  if (info?.overlay) spawnMissile(world, info.overlay, target.x, target.y, { follow: target, side: 'foe' });
  burst(world, m);
}

/**
 * Guides a missile D2's way (GUIDED): each time its retarget comes round, it turns straight at the player if she's
 * between its near and far subtiles off (on D2's floor: a subtile is twice as far down the screen as across it).
 */
export function guide(m: Pick<HostileMissile, 'x' | 'y' | 'vx' | 'vy' | 'guided' | 'retarget'>, player: { x: number; y: number }, dt: number) {
  if (!m.guided) return;
  m.retarget -= dt;
  if (m.retarget > 0) return;
  m.retarget += m.guided.every;
  const dx = player.x - m.x;
  const dy = player.y - m.y;
  const subtiles = floorSpeed(dx, dy);
  if (subtiles <= m.guided.near || subtiles >= m.guided.far) return;
  const speed = SimMath.hypot(m.vx, m.vy);
  const d = SimMath.hypot(dx, dy) || 1;
  m.vx = (dx / d) * speed;
  m.vy = (dy / d) * speed;
}

/** What a hit from a monster with these mods adds: Cold Enchanted chills, Cursed curses, Poison Strike poisons, the rest add their element. */
export function hitMods(world: World, mods: string[]) {
  for (const mod of mods) {
    if (mod === 'curse') cursePlayer(world);
    else if (mod === 'cold' || mod === 'ghostly') afflict(world, { type: 'cold', damage: 0, duration: 2 });
    else if (mod === 'spectralhit' && simRandom() < 0.33) afflict(world, { type: 'cold', damage: 0, duration: 1.5 });
    // Achmel the Cursed's Poison Strike.
    else if (mod === 'poisonhit') afflict(world, { type: 'pois', damage: 6, duration: 3 });
  }
}

function burst(world: World, m: HostileMissile, explode = true) {
  m.dead = true;
  m.sprite.destroy();
  if (explode && m.anim?.explosion) spawnMissile(world, m.anim.explosion, m.x, m.y, { side: 'foe' });
}

/** Clears every monster missile (a new act). */
export function clearHostileMissiles(world: World) {
  for (const m of world.hostiles) if (!m.dead) burst(world, m, false);
}
