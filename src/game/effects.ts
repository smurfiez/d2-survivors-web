import { SimMath } from './simMath.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { Container, Graphics, Sprite } from 'pixi.js';
import { play } from './audio.ts';
import { GROUND_Z, MAX_RADIUS } from './config.ts';
import { damageArea, damageEnemy, groundTick } from './combat.ts';
import { effectOpacity } from './effectOpacity.ts';
import { missileDirection, missileDuration, missileFrame, missileOpacity, type MissileAnim } from './missiles.ts';
import { actingMod, areaRadius, modOf } from './skillMods.ts';
import { animFrame, type Anim } from './sprites.ts';
import type { Corpse, Enemy, Flash, Projectile, World, Zone } from './types.ts';
import { lockstepTimed, timedAnim } from './timings.ts';
import { playedObject } from './itemStandIns.ts';

const RING_SPEED = 480;
/** Seconds between a burning zone's hits on what stands in it. */
export const ZONE_TICK = 0.25;
const TOP_Z = 100_000;
const DEATH_FPS = 20;
// D2 leaves its dead lying where they fell until the room they're in is let go, far behind the hero; here a body lies
// until it's that far out of view, or the oldest of more than MAX_CORPSES, or CORPSE_STAY has passed, then fades.
/** Seconds after its death has played that a body still counts as a corpse to the game's rules (Corpse.spent). */
export const CORPSE_FRESH = 2;
/** Seconds a body lies at most once its death has played: what the monster bank keeps a look's death in memory for. */
const CORPSE_STAY = 30;
const CORPSE_FADE = 0.75;
/** Px beyond the view's corner past which a body is left behind and fades, as D2 lets go of rooms out of reach. */
const CORPSE_LEFT_BEHIND = 240;
/** Bodies lying at once; past it, the oldest fades to make room. Fading ones draw on top, up to a hard cap. */
export const MAX_CORPSES = 120;
const CORPSE_CAP = 160;

// Nova missiles making up one ring, and how far apart Chain Lightning's LightningStrike pieces sit.
const NOVA_SPOKES = 48;
const LIGHTNING_PIECE = 64;
const LIGHTNING_SPEED = 4000;
// Thunder Storm stacks LightningboltBig pieces into a bolt from the sky.
const THUNDER_PIECES = 4;
const THUNDER_PIECE = 100;
// Meteors drop along their tail art's slant, landing with the rock (drawn 44px up) on the target.
const METEOR_DROP = { x: 140, y: 400 };
const METEOR_ROCK_Y = 44;
// Fire trails and walls pile many additive flames onto each other; this keeps them from burning white.
const FLAME_ALPHA = 0.6;
const MAX_MISSILES = 400;
/** A skill modifier's Split fans its pieces this far apart (radians), on ahead of the shot that split. */
const SPLIT_SPREAD = 0.35;
/** Seconds a Split's piece or a Ricochet's flies: a short way on from the hit. */
const FORK_LIFE = 0.45;
/** How far a Ricochet looks for the next monster. */
const RICOCHET_REACH = 220;

/** Whose an effect is: the hero's side's draws at VIDEO OPTIONS' SKILL EFFECTS, a monster's always in full (HOR-842). */
export type Side = 'hero' | 'foe';

/**
 * The opacity a new effect draws at (HOR-842). Unless `side` says, it's the hero's side's while World.source names one
 * of hers acting (a skill, her gear's, a summon's, an upkeep's, and what they leave flying or scheduled), a shrine's
 * aside; what monsters do runs with no source, so it draws in full. A monster's death bursts from her blow say 'foe'.
 */
export function effectAlpha(world: World, side?: Side) {
  if (side === 'foe') return 1;
  if (side === 'hero' || (world.source && world.source !== 'shrine')) return effectOpacity();
  return 1;
}

export interface ShotOptions {
  damage: number;
  life: number;
  radius: number;
  pierce?: number;
  chill?: number;
  childDamage?: number;
  /** The D2 missiles.txt art it flies as (firebolt, arrow, bonespear); a placeholder shape when that isn't extracted. */
  missile?: string;
  /** Audio key prefix for its hit sound (`${sound}.hit`); defaults to `kind`. */
  sound?: string;
  /** Runs every frame before it moves: steer it, or spawn more from it. */
  onFly?: Projectile['onFly'];
  /** Runs when its time runs out (not when a hit uses it up). */
  onExpire?: Projectile['onExpire'];
  /** Runs on each monster it hits, after the hit. */
  onHit?: Projectile['onHit'];
  /** fire()'s hit, kept on the projectile (Projectile.strike). */
  strike?: number;
  /** What it adds against an undead and against a demon (Projectile.bane). */
  bane?: number;
}

/** A skill modifier's Fan is firing its extra shots (shoot): they fan no further. */
let fanning = false;

/** Fires a projectile that hits the monsters it touches. `kind` names it for its placeholder shape and hit sound. */
export function shoot(world: World, kind: string, x: number, y: number, angle: number, speed: number, o: ShotOptions) {
  // The acting skill's modifier (HOR-2581, skillMods.ts): faster or slower shots keep their range, bigger or smaller
  // ones hit wider or narrower, Pierce passes more, Fan fires more alongside.
  const mod = actingMod(world);
  const pace = mod?.speed ?? 1;
  speed *= pace;
  const anim = (o.missile && world.art.missiles[o.missile]) || null;
  const sprite = anim ? missileSprite(anim) : new Sprite(world.art.projectiles[kind] ?? world.art.projectiles.default);
  if (!anim) sprite.anchor.set(0.5);
  sprite.position.set(x, y);
  const alpha = effectAlpha(world);
  sprite.alpha = alpha;
  world.layer.addChild(sprite);
  const projectile: Projectile = {
    kind,
    sound: o.sound ?? kind,
    x,
    y,
    vx: SimMath.cos(angle) * speed,
    vy: SimMath.sin(angle) * speed,
    radius: o.radius * (mod?.size ?? 1),
    damage: o.damage,
    life: o.life / pace,
    pierce: (o.pierce ?? 0) + (mod?.pierce ?? 0),
    chill: o.chill ?? 0,
    timer: 0,
    childDamage: o.childDamage ?? 0,
    hits: new Set(),
    dead: false,
    sprite,
    anim,
    age: 0,
    onFly: o.onFly ?? null,
    onExpire: o.onExpire ?? null,
    ...(o.onHit && { onHit: o.onHit }),
    element: world.element,
    source: world.source,
    ally: world.ally,
    ...(world.acting && { caster: world.acting }),
    ...(o.strike !== undefined && { strike: o.strike }),
    ...(o.bane && { bane: o.bane }),
    ...(world.share !== undefined && { share: world.share }),
    ...(alpha < 1 && { alpha }),
  };
  world.projectiles.push(projectile);
  if (mod?.fan && !fanning) {
    fanning = true;
    for (let i = 1; i <= mod.fan.extra; i++) {
      const side = i % 2 ? 1 : -1;
      shoot(world, kind, x, y, angle + side * Math.ceil(i / 2) * mod.fan.spread, speed / pace, o);
    }
    fanning = false;
  }
  return projectile;
}

/**
 * What a skill modifier does as one of its skill's projectiles hits `e` (HOR-2581, skillMods.ts): Split sends pieces
 * on ahead, Ricochet one at the nearest monster it hasn't hit. Called by both hit tests (hitEnemy, strikes.ts hitTest).
 */
export function onShotHit(world: World, p: Projectile, e: Enemy) {
  const mod = modOf(world.player, p.source)?.effects;
  if (!mod) return;
  const heading = SimMath.atan2(p.vy, p.vx);
  if (mod.split && !p.fork) {
    const { into, share } = mod.split;
    for (let i = 0; i < into; i++) forkShot(world, p, heading + (i - (into - 1) / 2) * SPLIT_SPREAD, share);
    // Its pieces fly on in its place: a piercing shot (the Amazon's Pierce) split again at every monster it passed.
    spend(p);
    return;
  }
  if (mod.ricochet) {
    const left = p.bounces ?? mod.ricochet.bounces;
    if (left <= 0) return;
    let next: Enemy | null = null;
    let best = RICOCHET_REACH * RICOCHET_REACH;
    world.grid.query(e.x, e.y, RICOCHET_REACH + MAX_RADIUS, (o) => {
      if (o.dead || o === e || p.hits.has(o)) return;
      const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
      if (d < best) [best, next] = [d, o];
    });
    const to = next as Enemy | null;
    if (!to) return;
    const bounce = forkShot(world, p, SimMath.atan2(to.y - e.y, to.x - e.x), mod.ricochet.falloff);
    bounce.bounces = left - 1;
    // The bounce flies on in its place, as a split's pieces do.
    spend(p);
  }
}

/** A shot done flying: it goes as its life runs out this frame, quietly (no onExpire: it hit something). */
function spend(p: Projectile) {
  p.pierce = 0;
  p.life = 0;
  p.onExpire = null;
}

/** A piece of `p` flying on at `angle` from where it hit, dealing `share` of what it does, never hitting what it hit. */
function forkShot(world: World, p: Projectile, angle: number, share: number) {
  const speed = SimMath.hypot(p.vx, p.vy);
  const sprite = p.anim ? missileSprite(p.anim) : new Sprite(world.art.projectiles[p.kind] ?? world.art.projectiles.default);
  if (!p.anim) sprite.anchor.set(0.5);
  sprite.position.set(p.x, p.y);
  sprite.alpha = p.sprite.alpha;
  world.layer.addChild(sprite);
  const fork: Projectile = {
    ...p,
    vx: SimMath.cos(angle) * speed,
    vy: SimMath.sin(angle) * speed,
    life: FORK_LIFE,
    pierce: 0,
    timer: 0,
    hits: new Set(p.hits),
    dead: false,
    sprite,
    age: 0,
    onExpire: null,
    share: (p.share ?? 1) * share,
    fork: true,
  };
  world.projectiles.push(fork);
  return fork;
}

/** The longest move a missile makes before it's tested against what it meets: a 60 Hz frame's (HOR-1649). */
const SWEEP_DT = 1 / 60;

/**
 * The moves a missile makes in a step of `dt`, each tested against what it meets (HOR-1649): a tick of 1/30 s
 * (config.ts TICK) in two halves is the move it made at 60 frames a second.
 */
export const sweeps = (dt: number) => Math.max(1, Math.ceil(dt / SWEEP_DT - 1e-9));

export function updateProjectiles(world: World, dt: number) {
  const hero = world.player;
  // Projectiles spawned mid-loop (Frozen Orb's shards) are appended and move on the same frame.
  for (const p of world.projectiles) {
    if (p.dead) continue;
    // Whatever it does, it does as its skill's element (immunities); the shards it sheds inherit it. A mercenary's
    // lands as his (HOR-1680): his crits, his leech, none of her gear's procs.
    world.element = p.element ?? null;
    world.source = p.source;
    world.ally = p.ally;
    world.player = p.caster ?? hero;
    world.share = p.share;
    p.life -= dt;
    p.timer -= dt;
    p.age += dt;
    p.onFly?.(world, p, dt);

    if (p.life <= 0) {
      p.onExpire?.(world, p);
      removeProjectile(p);
      continue;
    }

    // In moves of a 60 Hz frame's, each met by what it passes (HOR-1649): at 30 ticks a second a fast missile would
    // step past a small monster it touches between two of them, so it's tested as often as at 60.
    const n = sweeps(dt);
    for (let i = 0; i < n && !p.dead; i++) {
      p.x += (p.vx * dt) / n;
      p.y += (p.vy * dt) / n;
      if (p.damage > 0) hitEnemies(world, p);
    }
    if (p.dead) continue;
    p.sprite.position.set(p.x, p.y);
    if (p.anim) p.sprite.texture = missileFrame(p.anim, missileDirection(p.vx, p.vy, p.anim.directions), p.age);
    else p.sprite.rotation = SimMath.atan2(p.vy, p.vx);
    p.sprite.zIndex = p.y;
  }
  world.player = hero;
  world.element = null;
  world.source = null;
  world.ally = false;
  world.share = undefined;
}

/** `missile` names the D2 art the ring is made of; without it extracted, a plain circle of `color`. */
export function spawnRing(world: World, x: number, y: number, maxRadius: number, damage: number, color: number, missile = 'nova') {
  maxRadius *= areaRadius(actingMod(world));
  const anim = world.art.missiles[missile] ?? null;
  const gfx = anim ? spokes(anim) : new Graphics();
  gfx.position.set(x, y);
  gfx.zIndex = GROUND_Z + 2;
  gfx.alpha = effectAlpha(world);
  world.layer.addChild(gfx);
  world.rings.push({ x, y, radius: 0, maxRadius, damage, color, hits: new Set(), dead: false, gfx, anim, element: world.element, source: world.source, ally: world.ally, ...(world.acting && { caster: world.acting }), ...(world.share !== undefined && { share: world.share }) });
}

export function updateRings(world: World, dt: number) {
  for (const ring of world.rings) {
    ring.radius += RING_SPEED * dt;
    // Keep the hit front at full speed. Only the artwork eases through the outer third.
    const over = ring.radius - ring.maxRadius;
    if (ring.coast && ring.anim && over < RING_SPEED * ring.coast.seconds) {
      const tail = RING_SPEED * ring.coast.seconds;
      const edge = ring.maxRadius / 3;
      // Match the incoming speed at the join and reach zero speed at the rim.
      const shown = over < -edge ? ring.radius
        : ring.maxRadius - edge * SimMath.pow((tail - over) / (tail + edge), 1 + tail / edge);
      layoutSpokes(ring.gfx, ring.anim, shown, shown / ring.maxRadius);
      if (over >= 0) {
        const t = over / tail;
        ring.gfx.alpha = ring.coast.alpha * (1 - t * t * (3 - 2 * t));
        continue; // Fading flames cannot hit late arrivals.
      }
    }
    if (over >= 0) {
      ring.dead = true;
      ring.gfx.destroy();
      continue;
    }
    world.grid.query(ring.x, ring.y, ring.radius + MAX_RADIUS, (e) => {
      if (e.dead || ring.hits.has(e)) return;
      if (SimMath.hypot(e.x - ring.x, e.y - ring.y) > ring.radius + e.radius) return;
      ring.hits.add(e);
      const hero = world.player;
      world.element = ring.element ?? null;
      world.source = ring.source;
      world.ally = ring.ally;
      world.player = ring.caster ?? hero;
      world.share = ring.share;
      damageEnemy(world, e, ring.damage);
      world.player = hero;
      world.element = null;
      world.source = null;
      world.ally = false;
      world.share = undefined;
      if (ring.anim?.overlay) spawnMissile(world, ring.anim.overlay, e.x, e.y, { follow: e });
    });
    if (ring.gfx instanceof Graphics) {
      ring.gfx
        .clear()
        .circle(0, 0, ring.radius)
        .stroke({ width: 4, color: ring.color, alpha: 1 - ring.radius / ring.maxRadius });
    } else if (ring.anim && !ring.coast) {
      layoutSpokes(ring.gfx, ring.anim, ring.radius, ring.radius / ring.maxRadius);
    }
  }
}

/** One nova missile per spoke, each flying outward. */
function spokes(anim: MissileAnim) {
  const ring = new Container();
  for (let i = 0; i < NOVA_SPOKES; i++) ring.addChild(missileSprite(anim));
  return ring;
}

/** Spreads the spokes round the ring, playing the nova animation over the ring's growth so it always finishes. */
function layoutSpokes(ring: Container, anim: MissileAnim, radius: number, progress: number) {
  const frame = Math.min(anim.framesPerDirection - 1, Math.floor(progress * anim.framesPerDirection));
  ring.children.forEach((spoke, i) => {
    const angle = (i / NOVA_SPOKES) * Math.PI * 2;
    const dx = SimMath.cos(angle);
    const dy = SimMath.sin(angle);
    spoke.position.set(dx * radius, dy * radius);
    (spoke as Sprite).texture = anim.frames[missileDirection(dx, dy, anim.directions)][frame];
  });
}

/** `missile` names the D2 fire burning on it (or the ground's own art, `fit`, `flat`); without it extracted, a glowing disc. */
export function spawnZone(world: World, x: number, y: number, radius: number, damage: number, life: number, missile?: string, ground: ZoneGround = {}) {
  // The setting skill's modifier (HOR-2581): a wider or narrower fire, burning longer or shorter.
  const mod = actingMod(world);
  radius *= areaRadius(mod);
  life *= mod?.linger ?? 1;
  const anim = (missile && world.art.missiles[missile]) || null;
  const gfx = anim
    ? ground.fit
      ? fitted(anim, radius, ground.fit)
      : flames(anim, radius)
    : new Graphics()
        .circle(0, 0, radius)
        .fill({ color: ground.color ?? 0xff5a14, alpha: 0.3 })
        .circle(0, 0, radius * 0.55)
        .fill({ color: ground.color ?? 0xffc04a, alpha: 0.35 });
  gfx.position.set(x, y);
  // Flames stand up, so they sort with the units around them; flat ground art lies under them.
  gfx.zIndex = anim && !ground.flat ? y : GROUND_Z + 1;
  world.layer.addChild(gfx);
  const phase = Math.floor(cosmeticRandom() * 25);
  const { touch, color: _color, fit: _fit, flat: _flat, ...moves } = ground;
  // A skill modifier's ground art (fit or flat): an aura's or a field's, round and round as D2 loops an aura.
  const cycle = !!(anim && (ground.fit || ground.flat) && !anim.loop);
  const zone: Zone = { x, y, radius, damage, life, tick: 0, dead: false, gfx, anim, age: 0, phase, ...(cycle && { cycle: true as const }), ...(!anim && ground.color !== undefined && { color: ground.color }), alpha: effectAlpha(world), element: world.element, source: world.source, ally: world.ally, ...(world.acting && { caster: world.acting }), ...(world.share !== undefined && { share: world.share }), ...moves, ...(touch && { touch: { run: touch, touched: new Set<Enemy>() } }) };
  // Ground art riding on a unit shows one copy at a time (HOR-7351), as an overlay on a unit is (spawnMissile): a gear
  // line's Static Ground cast several times a second laid its additive field under her again and again, a white blot.
  // The ones under it still touch and burn as before; only their art is hidden. A coloured disc riding on her too
  // (HOR-9379): Shroud's darkness, cast again before the last ran out, laid a second and drew twice as dark as SKILL
  // EFFECTS set it. Still ground laid `once` on top of its own art the same (HOR-9524): a gear line's Sigil: Death, laid
  // every 3 s under a pack that hardly moves, put its additive glyph on the one still lying there, which flared at every
  // cast.
  if (ground.follow || ground.once) for (const z of world.zones) if (z !== zone && drawnTogether(z, zone)) z.gfx.visible = false;
  world.zones.push(zone);
  return zone;
}

/** The same art: the same D2 animation, or the same coloured disc (HOR-9379). */
const sameArt = (a: Zone, b: Zone) => (a.anim ? a.anim === b.anim : !b.anim && a.color !== undefined && a.color === b.color);

/**
 * Two live zones of which one copy of their art is drawn, the newest: art riding on the same unit (HOR-7351), or still
 * ground laid `once` within half its width of the other (HOR-9524).
 */
const drawnTogether = (a: Zone, b: Zone) =>
  !a.dead &&
  sameArt(a, b) &&
  (a.follow ? a.follow === b.follow : !!a.once && !!b.once && SimMath.hypot(a.x - b.x, a.y - b.y) <= Math.min(a.radius, b.radius) / 2);

/** As a zone drawn with others (drawnTogether) burns out, the newest one under it shows in its place. */
function showNextRiding(world: World, gone: Zone) {
  if (!(gone.follow || gone.once) || !gone.gfx.visible) return;
  let next: Zone | null = null;
  for (const z of world.zones) if (z !== gone && drawnTogether(z, gone)) next = z;
  if (next) next.gfx.visible = true;
}

/**
 * What makes a piece of ground more than a fire that ticks (HOR-2581): `follow`, a unit it stays on; `vx`, `vy`, a
 * speed it moves at; `touch`, what it does to each monster the first time one stands in it (its ticks too, unless its
 * damage is 0).
 */
export interface ZoneGround {
  follow?: { x: number; y: number };
  vx?: number;
  vy?: number;
  touch?: (world: World, e: Enemy) => void;
  /** Its glowing disc's colour where it has no D2 art (a fire's orange by default). */
  color?: number;
  /**
   * One sprite of its art sized to the ground, `fit` times as wide (HOR-2581): an aura's or a field's ring (Holy Freeze's
   * frost, Shock Web's field, a curse's glyph), where flames would ring it with copies.
   */
  fit?: number;
  /** Its art lies on the floor under the units (cracks, glyphs), not standing among them as flames do. */
  flat?: true;
  /**
   * Still ground whose art is drawn once where another of it lies within half its width, the newest (HOR-9524): a sigil
   * a gear line lays again on the same pack before the last ran out. Each still does what it does; only its art is hidden.
   */
  once?: true;
}

/** Ground's touch (HOR-2581, ZoneGround): each monster standing in it now that it hasn't touched yet, once. */
function touchZone(world: World, zone: Zone) {
  const { touch } = zone;
  if (!touch) return;
  const fresh: Enemy[] = [];
  world.grid.query(zone.x, zone.y, zone.radius + MAX_RADIUS, (e) => {
    if (e.dead || touch.touched.has(e)) return;
    if ((e.x - zone.x) ** 2 + (e.y - zone.y) ** 2 <= (zone.radius + e.radius) ** 2) fresh.push(e);
  });
  if (!fresh.length) return;
  const hero = world.player;
  world.element = zone.element ?? null;
  world.source = zone.source;
  world.ally = zone.ally;
  world.player = zone.caster ?? hero;
  for (const e of fresh) {
    touch.touched.add(e);
    touch.run(world, e);
  }
  world.player = hero;
  world.element = null;
  world.source = null;
  world.ally = false;
}

/** One flame for a small fire; a big one gets a ring of them around a centre flame. */
/** `anim` once, scaled so its frame is `fit` times the ground's width (spawnZone's ZoneGround.fit). */
function fitted(anim: MissileAnim, radius: number, fit: number) {
  const ground = new Container();
  const sprite = ground.addChild(missileSprite(anim));
  sprite.scale.set((radius * 2 * fit) / anim.frames[0][0].width);
  return ground;
}

function flames(anim: MissileAnim, radius: number) {
  const fire = new Container({ sortableChildren: true });
  fire.addChild(missileSprite(anim));
  if (radius < 30) return fire;
  const ring = Math.round((Math.PI * 2 * radius * 0.6) / 30);
  for (let i = 0; i < ring; i++) {
    const angle = (i / ring) * Math.PI * 2;
    const flame = fire.addChild(missileSprite(anim));
    flame.position.set(SimMath.cos(angle) * radius * 0.6, SimMath.sin(angle) * radius * 0.6);
    flame.zIndex = flame.y;
  }
  return fire;
}

export function updateZones(world: World, dt: number) {
  for (const zone of world.zones) {
    zone.life -= dt;
    if (zone.life <= 0) {
      zone.dead = true;
      showNextRiding(world, zone);
      zone.gfx.destroy();
      continue;
    }
    // Ground that moves (HOR-2581): on the unit it stays with, or on at its own speed.
    if (zone.follow) {
      zone.x = zone.follow.x;
      zone.y = zone.follow.y;
    } else if (zone.vx || zone.vy) {
      zone.x += (zone.vx ?? 0) * dt;
      zone.y += (zone.vy ?? 0) * dt;
    }
    if (zone.follow || zone.vx || zone.vy) zone.gfx.position.set(zone.x, zone.y);
    if (zone.touch) touchZone(world, zone);
    zone.tick -= dt;
    if (zone.tick <= 0 && zone.damage > 0) {
      zone.tick = ZONE_TICK;
      const hero = world.player;
      world.element = zone.element ?? null;
      world.source = zone.source;
      world.ally = zone.ally;
      world.player = zone.caster ?? hero;
      world.share = zone.share;
      // A tick, not a hit: no Lightning Enchanted bolts (combat.ts groundTick, HOR-4167).
      groundTick(() => damageArea(world, zone.x, zone.y, zone.radius, zone.damage, 0, false));
      world.player = hero;
      world.element = null;
      world.source = null;
      world.ally = false;
      world.share = undefined;
    }
    zone.age += dt;
    const fade = Math.min(1, zone.life / 0.4);
    if (zone.anim) {
      const { anim, age, phase } = zone;
      zone.gfx.children.forEach(
        (flame, i) => ((flame as Sprite).texture = zone.cycle ? anim.frames[0][(Math.floor(age * anim.fps) + phase + i * 7) % anim.framesPerDirection] : missileFrame(anim, 0, age, phase + i * 7)),
      );
      zone.gfx.alpha = fade * FLAME_ALPHA * (zone.alpha ?? 1);
    } else {
      zone.gfx.alpha = fade * (0.8 + cosmeticRandom() * 0.2) * (zone.alpha ?? 1);
    }
  }
}

/** A drawing that fades out over `duration` (lightning, warnings, blasts). Draw in coordinates relative to (x, y). */
export function flash(world: World, duration: number, x: number, y: number, draw: (g: Graphics) => void, z = TOP_Z, side?: Side) {
  const gfx = new Graphics();
  draw(gfx);
  gfx.position.set(x, y);
  gfx.zIndex = z;
  world.layer.addChild(gfx);
  const alpha = effectAlpha(world, side);
  gfx.alpha = alpha;
  const shown: Flash = { life: duration, maxLife: duration, dead: false, gfx, alpha };
  world.flashes.push(shown);
  return shown;
}

const marks = new WeakMap<World, Map<string, Flash>>();

/**
 * A flash that marks the same thing each time it's made (`mark`: Static Field's reach about her), shown one at a time:
 * the new one takes the place of the last, still fading (HOR-7351). A gear line's Static Field cast several times a
 * second, each pale disc over the last, and the screen went white.
 */
export function flashOnce(world: World, mark: string, duration: number, x: number, y: number, draw: (g: Graphics) => void, z = TOP_Z, side?: Side) {
  let shown = marks.get(world);
  if (!shown) marks.set(world, (shown = new Map()));
  const last = shown.get(mark);
  if (last && !last.dead) {
    // updateFlashes takes it away this frame.
    last.life = 0;
    last.gfx.visible = false;
  }
  const next = flash(world, duration, x, y, draw, z, side);
  shown.set(mark, next);
  return next;
}

export function updateFlashes(world: World, dt: number) {
  for (const f of world.flashes) {
    f.life -= dt;
    if (f.life <= 0) {
      f.dead = true;
      f.gfx.destroy();
      continue;
    }
    f.gfx.alpha = (f.life / f.maxLife) * (f.alpha ?? 1);
  }
}

export interface MissileOptions {
  direction?: number;
  /** Seconds before it shows up. */
  delay?: number;
  /** Seconds it lasts; defaults to one play of the animation. */
  duration?: number;
  /** Rides along with this monster or the player. */
  follow?: { x: number; y: number };
  vx?: number;
  vy?: number;
  /** zIndex; defaults to just in front of whatever stands at (x, y). */
  z?: number;
  /**
   * The art itself, where `name` in World.art.missiles is another's (HOR-3978): D2's missiles.txt and overlay.txt both
   * have a `cursedecrepify`, the curse's cast and its overlay, and the monsters' pack holds the cast under that name.
   */
  anim?: MissileAnim;
  /** Whose it is, where World.source can't tell (effectAlpha). */
  side?: Side;
  /**
   * Circles (x, y) at `speed` px a second, counterclockwise, `lift` px above the floor, as D2's Hurricane debris does
   * (missiles.txt pCltDoFunc 60: steered at right angles to its pivot): on the floor's ellipse, half as tall as wide.
   */
  orbit?: { x: number; y: number; speed: number; lift: number };
}

/** The floor's ellipse: a subtile is 16 px across the screen and 8 down (actPortal.ts SUBTILE_AXIS). */
const FLOOR_SQUASH = 0.5;

/**
 * The overlays D2 lets a unit wear twice (HOR-7351): 1.14d's GFX_AddOverlayToUnit takes any other off the unit before it
 * puts the same one on again, all but overlay.txt's rows 140-142 (Bone Armor's) and Hand of God's.
 */
const STACKING_OVERLAYS: ReadonlySet<string> = new Set(['bonearmor_cast', 'bonearmor_front', 'bonearmor_back', 'handofgod']);

/**
 * The copy of `anim` already riding on `unit`, ended as D2 ends it when the same overlay goes on the unit again
 * (STACKING_OVERLAYS, HOR-7351): Static Field's shock on each of a horde's monsters at every cast, piled up additive
 * copy on copy, washed the screen white.
 */
function endRiding(world: World, anim: MissileAnim, unit: { x: number; y: number }) {
  for (const m of world.missiles) {
    if (m.follow !== unit || m.anim !== anim || m.dead || m.time < 0 || m.time >= m.duration) continue;
    // updateMissiles takes it away this frame, as one that has played out.
    m.time = m.duration;
    m.sprite.visible = false;
  }
}

/** Plays a D2 missile or overlay animation. False when it wasn't extracted, so callers can draw a shape instead. */
export function spawnMissile(world: World, name: string, x: number, y: number, o: MissileOptions = {}) {
  const anim = o.anim ?? world.art.missiles[name];
  if (!anim) return false;
  // An overlay on a unit is one at a time, as D2's: the new one starts it again. One that waits (`delay`) is left be.
  if (o.follow && !o.orbit && !o.delay && !STACKING_OVERLAYS.has(name)) endRiding(world, anim, o.follow);
  if (world.missiles.length >= MAX_MISSILES) return true;
  const sprite = missileSprite(anim);
  sprite.position.set(x, y - (o.orbit?.lift ?? 0));
  sprite.zIndex = o.z ?? y + 1;
  sprite.visible = !o.delay;
  const alpha = effectAlpha(world, o.side);
  sprite.alpha = alpha * missileOpacity(name);
  world.layer.addChild(sprite);
  world.missiles.push({
    anim,
    direction: o.direction ?? 0,
    time: -(o.delay ?? 0),
    duration: o.duration ?? missileDuration(anim),
    x,
    y,
    vx: o.vx ?? 0,
    vy: o.vy ?? 0,
    follow: o.follow ?? null,
    orbit: o.orbit ? orbitOf(o.orbit, x, y) : null,
    dead: false,
    sprite,
    ...(alpha < 1 && { alpha }),
  });
  return true;
}

/** Where an orbiting missile starting at (x, y) is on its circle, and how fast it turns (negative: counterclockwise). */
function orbitOf({ x: cx, y: cy, speed, lift }: NonNullable<MissileOptions['orbit']>, x: number, y: number) {
  const dx = x - cx;
  const dy = (y - cy) / FLOOR_SQUASH;
  const radius = Math.max(1, SimMath.hypot(dx, dy));
  return { x: cx, y: cy, radius, angle: SimMath.atan2(dy, dx), spin: -speed / radius, lift };
}

export function updateMissiles(world: World, dt: number) {
  for (const m of world.missiles) {
    m.time += dt;
    if (m.time >= m.duration) {
      m.dead = true;
      m.sprite.destroy();
      continue;
    }
    if (m.time < 0) continue;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const orbit = m.orbit;
    if (orbit) {
      orbit.angle += orbit.spin * dt;
      const cos = SimMath.cos(orbit.angle);
      const sin = SimMath.sin(orbit.angle);
      m.x = orbit.x + cos * orbit.radius;
      m.y = orbit.y + sin * orbit.radius * FLOOR_SQUASH;
      if (m.anim.directions > 1) m.direction = missileDirection(-sin * orbit.spin, cos * FLOOR_SQUASH * orbit.spin, m.anim.directions);
      m.sprite.position.set(m.x, m.y - orbit.lift);
      m.sprite.zIndex = m.y + 1;
    } else if (m.follow) {
      m.sprite.position.set(m.follow.x, m.follow.y);
      m.sprite.zIndex = m.follow.y + 1;
    } else {
      m.sprite.position.set(m.x, m.y);
    }
    m.sprite.visible = true;
    m.sprite.texture = missileFrame(m.anim, m.direction, m.time);
  }
}

/**
 * Chain Lightning's D2 bolt from (x1, y1) to (x2, y2), crackling along it after `delay`, drawn in `piece`'s art (a
 * monster's Lightning is drawn in lightninghit's, `side` 'foe'). False when not extracted.
 */
export function spawnLightning(world: World, x1: number, y1: number, x2: number, y2: number, delay = 0, piece = 'chainlightning', side?: Side) {
  const anim = world.art.missiles[piece];
  if (!anim) return false;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = SimMath.hypot(dx, dy);
  const pieces = Math.max(1, Math.ceil(length / LIGHTNING_PIECE));
  const direction = missileDirection(dx, dy, anim.directions);
  for (let i = 0; i < pieces; i++) {
    const t = (i + 0.5) / pieces;
    spawnMissile(world, piece, x1 + dx * t, y1 + dy * t, { direction, delay: delay + (length * t) / LIGHTNING_SPEED, z: TOP_Z, side });
  }
  return true;
}

/** Thunder Storm's bolt from the sky onto (x, y). False when not extracted. */
export function spawnThunderbolt(world: World, x: number, y: number) {
  if (!world.art.missiles.thunderstorm1) return false;
  for (let i = 0; i < THUNDER_PIECES; i++) {
    const jitter = i === 0 ? 0 : (cosmeticRandom() - 0.5) * 12;
    spawnMissile(world, 'thunderstorm1', x + jitter, y - i * THUNDER_PIECE, { delay: (THUNDER_PIECES - 1 - i) * 0.02, z: TOP_Z });
  }
  return true;
}

/** Meteor's target marker and the rock falling onto (x, y) over `fall` seconds. False when not extracted. */
export function spawnMeteor(world: World, x: number, y: number, fall: number) {
  if (!world.art.missiles.meteorcenter) return false;
  spawnMissile(world, 'meteorcenter', x, y, { z: GROUND_Z + 3 });
  const vx = METEOR_DROP.x / fall;
  const vy = METEOR_DROP.y / fall;
  const startX = x - METEOR_DROP.x;
  const startY = y + METEOR_ROCK_Y - METEOR_DROP.y;
  for (const name of ['meteortail', 'meteor']) spawnMissile(world, name, startX, startY, { duration: fall, vx, vy, z: TOP_Z });
  return true;
}

/**
 * Where a body lies in the draw order once its death has played: on the floor layer, over the ground's decals and under
 * every living thing and the drops (GROUND_Z + 10), as D2 draws its dead under the living. Among themselves bodies still
 * sort by their feet, the nearer over the farther.
 */
export function bodyZ(y: number) {
  return GROUND_Z + 5 + SimMath.atan(y / 4096) / Math.PI;
}

/**
 * Plays the monster's D2 death animation (a barrel's or urn's breaking one) where it fell. Among the living while it
 * falls (it sorts by its feet as they do), it then lies on the floor (bodyZ). With MAX_CORPSES lying, the oldest starts
 * to fade; null only past a hard cap of fading ones too. `body`: another kind's death to play in its place (a Fetish
 * Shaman's Fetish, HOR-4954).
 */
export function spawnCorpse(world: World, e: Enemy, body?: Anim | null): Corpse | null {
  const code = e.rank === 'breakable' ? 'OP' : 'DT';
  // A barrel's or urn's breaking in a lockstep run is items.json's where its picture failed (HOR-8157, itemArt.ts
  // playedObject): the body it leaves is counted by the checksum and makes room among the others.
  const anims = e.anims ?? world.art.anims[e.type.art] ?? (e.rank === 'breakable' && lockstepTimed() ? playedObject(world.art.items, e.type.art) : undefined);
  // The bank's own death, as on main (its keeping and cutting of bodies' stills sees it); in a lockstep run, one timed
  // by the look's timings where its art isn't in (timings.ts timedAnim, HOR-1650), so the body falls and lies the same.
  const anim =
    body ??
    timedAnim(e.look ?? e.dressAs ?? e.type.look, code, anims?.[code], e, () => ({ frames: [[e.sprite.texture]], directions: 1, framesPerDirection: 1, anchorX: e.sprite.anchor.x, anchorY: e.sprite.anchor.y }));
  if (!anim || world.corpses.length >= CORPSE_CAP) return null;
  makeRoom(world.corpses);
  const direction = e.direction % anim.directions;
  const sprite = new Sprite(anim.frames[direction][0]);
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.scale.copyFrom(e.sprite.scale);
  sprite.tint = e.tint;
  sprite.position.set(e.x, e.y);
  sprite.zIndex = e.y - 1;
  world.layer.addChild(sprite);
  // Once its death has played it lies in D2's dead mode, DD (HOR-3018), where its art has it: for most monsters DT's
  // last frame again, for a ghost a small remnant where DT ends on a tall column of mist.
  const lying = !body && e.rank !== 'breakable' ? anims?.DD : undefined;
  const corpse: Corpse = { anim, direction, time: 0, dead: false, floor: true, sprite, ...(lying && { lying }) };
  world.corpses.push(corpse);
  return corpse;
}

/** Whether a body still counts as a corpse to the game's rules (raised, exploded, eaten): not spent nor gone. */
export function fresh(c: Corpse) {
  return !c.dead && !c.spent;
}

/**
 * A corpse a hero's skill used up (Corpse Explosion, Raise Skeleton, Revive, Death Sentry): its remains are spent too, so
 * no Fallen Shaman, Greater Mummy or Corpse Spitter can raise or eat it, as D2's used corpse fails every later corpse
 * check (HOR-1044). Matched on its body, or on where it fell without one, as the Druid's vines match theirs.
 */
export function spendRemains(world: Pick<World, 'remains'>, c: { x: number; y: number; body: Corpse | null }) {
  for (const r of world.remains) {
    if (c.body ? r.corpse === c.body : r.x === c.x && r.y === c.y) r.taken = true;
  }
}

/** With MAX_CORPSES or more lying (not yet fading), the oldest of them starts to fade and is no corpse any more. */
export function makeRoom(corpses: Corpse[]) {
  let lying = 0;
  let oldest: Corpse | null = null;
  for (const c of corpses) {
    if (c.dead || c.fadeFrom !== undefined) continue;
    lying++;
    oldest ??= c;
  }
  if (lying < MAX_CORPSES || !oldest) return;
  oldest.fadeFrom = oldest.time;
  oldest.spent = true;
}

/** Seconds its death (or a barrel's breaking) takes to play. */
function deathTime(c: Corpse) {
  return c.played ?? c.anim.framesPerDirection / (c.anim.fps ?? DEATH_FPS);
}

/**
 * Plays each body's death, then leaves it lying (bodyZ) until it's left behind out of view, or has lain CORPSE_STAY;
 * then it fades. It stops counting as a corpse CORPSE_FRESH after its death has played (Corpse.spent).
 */
export function updateCorpses(world: World, dt: number) {
  const { player, view } = world;
  const behind = SimMath.hypot(view.halfW, view.halfH) + CORPSE_LEFT_BEHIND;
  for (const c of world.corpses) {
    if (c.dead) continue;
    c.time += dt;
    const played = deathTime(c);
    if (c.time >= played + CORPSE_FRESH) c.spent = true;
    if (c.fadeFrom === undefined && c.time >= played) {
      const far = SimMath.hypot(c.sprite.x - player.x, c.sprite.y - player.y) > behind;
      if (far || c.time >= played + CORPSE_STAY) c.fadeFrom = c.time;
    }
    // A body something took (hidden, its time set past the end: necromancer.ts takeCorpse) goes at once.
    const fade = !Number.isFinite(c.time) ? 1 : c.fadeFrom === undefined ? 0 : (c.time - c.fadeFrom) / CORPSE_FADE;
    if (fade >= 1) {
      c.dead = c.spent = true;
      c.sprite.destroy();
      continue;
    }
    if (c.lying && c.time >= played) {
      // It lies in DD from now on: DD becomes its animation (monsterBank.ts holds it, not DT, from here, and cuts its
      // still as it does DT's last frame), with its own sheet's anchor and its direction among DD's (a sheet may hold
      // fewer than DT's). Its death's time stays what DT took, which its freshness and fade count from.
      c.played = played;
      c.direction = Math.floor((c.direction * c.lying.directions) / c.anim.directions);
      c.anim = c.lying;
      delete c.lying;
      c.sprite.anchor.set(c.anim.anchorX, c.anim.anchorY);
    }
    c.sprite.texture = animFrame(c.anim, c.direction, c.time, c.anim.fps ?? DEATH_FPS, false);
    c.sprite.alpha = 1 - fade;
    if (c.floor && c.time >= played) c.sprite.zIndex = bodyZ(c.sprite.y);
  }
}

/** Runs `run` after `delay` seconds of game time, so it pauses with the game. */
export function schedule(world: World, delay: number, run: () => void) {
  world.timers.push({ at: world.time + delay, run, element: world.element, source: world.source, ally: world.ally, ...(world.acting && { caster: world.acting }) });
}

export function runTimers(world: World) {
  if (!world.timers.some((t) => t.at <= world.time)) return;
  const due = world.timers.filter((t) => t.at <= world.time);
  world.timers = world.timers.filter((t) => t.at > world.time);
  const hero = world.player;
  for (const t of due) {
    world.element = t.element ?? null;
    world.source = t.source;
    world.ally = t.ally;
    world.player = t.caster ?? hero;
    t.run();
  }
  world.player = hero;
  world.element = null;
  world.source = null;
  world.ally = false;
}

/** A jagged lightning line from (x1, y1) to (x2, y2). */
export function drawBolt(g: Graphics, x1: number, y1: number, x2: number, y2: number, color = 0xcfe8ff) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = SimMath.hypot(dx, dy) || 1;
  const steps = Math.max(2, Math.round(len / 16));
  const nx = -dy / len;
  const ny = dx / len;
  g.moveTo(x1, y1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const offset = (cosmeticRandom() - 0.5) * 14;
    g.lineTo(x1 + dx * t + nx * offset, y1 + dy * t + ny * offset);
  }
  g.lineTo(x2, y2).stroke({ width: 2, color });
}

// The projectile hitEnemies is testing, for its one query callback, where each test made a closure: one for every
// projectile every frame (HOR-527). Only updateProjectiles tests, one projectile at a time.
let hittingWorld: World | null = null;
let hitting: Projectile | null = null;

function hitEnemies(world: World, p: Projectile) {
  hittingWorld = world;
  hitting = p;
  world.grid.query(p.x, p.y, p.radius + MAX_RADIUS, hitEnemy);
  hittingWorld = hitting = null;
}

/** A missile's share on `e` with its `bane` added once for an undead and once for a demon (Projectile.bane). */
export const baneOf = (bane: number, e: Pick<Enemy, 'type'>) => 1 + bane * (Number(!!e.type.undead) + Number(!!e.type.demon));

function hitEnemy(e: Enemy) {
  const world = hittingWorld!;
  const p = hitting!;
  if (p.dead || e.dead || p.hits.has(e)) return;
  const r = p.radius + e.radius;
  if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > r * r) return;
  p.hits.add(e);
  damageEnemy(world, e, p.bane ? p.damage * baneOf(p.bane, e) : p.damage, p.chill);
  if (p.anim?.explosion) spawnMissile(world, p.anim.explosion, p.x, p.y);
  if (p.anim?.overlay) spawnMissile(world, p.anim.overlay, e.x, e.y, { follow: e });
  play(`${p.sound}.hit`, { at: p });
  p.onHit?.(world, p, e);
  onShotHit(world, p, e);
  if (p.pierce-- <= 0) removeProjectile(p);
}

function missileSprite(anim: MissileAnim) {
  const sprite = new Sprite(anim.frames[0][0]);
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.blendMode = anim.blend;
  return sprite;
}

function removeProjectile(p: Projectile) {
  p.dead = true;
  p.sprite.destroy();
}

/** Turns a projectile's heading by `by` radians, keeping its speed. */
export function rotateVelocity(p: Projectile, by: number) {
  const cos = SimMath.cos(by);
  const sin = SimMath.sin(by);
  const vx = p.vx * cos - p.vy * sin;
  p.vy = p.vx * sin + p.vy * cos;
  p.vx = vx;
}
