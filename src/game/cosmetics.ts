// The world's cosmetic effects (HOR-4951): what D2 draws on a monster by its own rules rather than a skill's, as it
// flinches, is knocked back or dies (the element of the blow), while it burns, the blood it sprays (HOR-4952) and the
// ice it shatters into (HOR-4953), and the deaths some monsters have of their own (HOR-4954). They play from a pool of their own,
// each kind capped (COSMETIC_CAP), apart from the skills' missiles (effects.ts MAX_MISSILES): a horde dying in a Frozen
// Orb never starves a skill's own art, nor the reverse. Their sprites are kept and used again, not made and destroyed
// one by one, as hundreds of monsters die a minute. Nothing here touches a rule of the game: no damage, no roll of the
// run's (cosmeticRandom), and with no art (the balance harness in Node) nothing plays at all.
import { isChilled } from './chill.ts';
import { Sprite } from 'pixi.js';
import { isFrozen } from './afflictions.ts';
import { play } from './audio.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { isDrawless } from './drawless.ts';
import { effectAlpha } from './effects.ts';
import { missileDirection, missileFrame, missileOpacity, type MissileAnim } from './missiles.ts';
import type { Element, Enemy, World } from './types.ts';

export type CosmeticKind = 'hit' | 'burning' | 'blood' | 'shatter' | 'death';

/** Effects of each kind playing at once at most; past it a new one is skipped, unseen in the horde. */
export const COSMETIC_CAP: Record<CosmeticKind, number> = { hit: 40, burning: 20, blood: 30, shatter: 20, death: 30 };

/**
 * The classes of a monster's last hit that D2 1.14d draws an overlay for as it flinches, is knocked back or dies (its
 * client's hit-mode overlay, by the unit's last hit class): the blow's element, or failing one a Crushing Blow's, or the
 * thorns' a monster takes for striking. Poison and magic draw none, and nor does a plain blow.
 */
export type HitClass = 'fire' | 'cold' | 'lightning' | 'crush' | 'thorns';

/** overlay.txt's overlay for each (FireHit, IceExplode, ShockHitSm, impacting01, AuraThornsHit). */
export const HIT_OVERLAY: Record<HitClass, string> = {
  fire: 'fire_hit',
  cold: 'ice_explode',
  lightning: 'lightning',
  crush: 'doubledamage1',
  thorns: 'hit_thorns',
};

/** overlay.txt's On_Fire, which D2 draws on a unit in its burning state. */
export const BURNING = 'burning';

/**
 * D2's blood sprays by monstats2 Bleed (HOR-4952): it picks one of Bleed × 2 missiles from blood1 on, so a monster of 1
 * sprays BloodSmall's two, one of 2 BloodLarge's as well. Each has a green copy (`<name>-green`) for localBlood 2.
 */
export const BLOOD: Record<1 | 2, readonly string[]> = { 1: ['blood1', 'blood2'], 2: ['blood1', 'blood2', 'bigblood1', 'bigblood2'] };
const greenOf = (name: string) => `${name}-green`;

/**
 * The share of hits on a bleeding monster that spray. D2 sprays on every hit that takes its life but one in three while
 * it runs, and a horde is always on the run.
 */
export const BLEED_CHANCE = 0.25;

/**
 * The ice a monster shatters into by monstats2 Height (HOR-4953): D2 takes the missile Height rows on from the Glacial
 * Spike, so its 4 is the smoke alone. The smoke (ICE_SMOKE) comes with each.
 */
export const SHATTER_ICE: readonly string[] = ['monglacialspike', 'icebreaksmall', 'icebreakmedium', 'icebreaklarge', 'icebreaksmoke'];
const ICE_SMOKE = 'icebreaksmoke';

/**
 * The chance a cold hit leaves a monster to shatter as it dies while the chill lasts. D2 rolls it on each cold hit,
 * the last roll standing, so a monster dying chilled shatters this often.
 */
export const SHATTER_CHANCE = 0.2;

/** The sheets the world draws on any monster: loaded with the act's monsters, whatever they are (stage.ts). */
export const COSMETIC_SHEETS: readonly string[] = [...Object.values(HIT_OVERLAY), BURNING, ...BLOOD[2], ...BLOOD[2].map(greenOf), ...SHATTER_ICE];

/**
 * Seconds a monster keeps burning after the last tick of the fire it stands in (effects.ts ZONE_TICK is 0.25): it
 * burns while it stands in one, and a moment after it walks out.
 */
export const BURN_LINGER = 0.5;

/** What deals as thorns: the Paladin's (and a desert mercenary's) Thorns, and gear's Attacker Takes Damage. */
const THORNS: ReadonlySet<string> = new Set(['thorns', 'thorns (gear)']);

/**
 * The hit class of a blow of `element` dealt by `source`, `crush` when a Crushing Blow came with it. D2 sets the
 * thorns' class itself and takes the element from the damage otherwise: a thorns blow of lightning (gear's Lightning
 * Damage on striking) draws lightning's.
 */
export function hitClassOf(element: Element | null, source: string | null | undefined, crush: boolean): HitClass | null {
  if (element === 'fire' || element === 'cold' || element === 'lightning') return element;
  if (element && element !== 'physical') return null;
  if (source && THORNS.has(source)) return 'thorns';
  return crush ? 'crush' : null;
}

interface Cosmetic {
  kind: CosmeticKind;
  anim: MissileAnim;
  sprite: Sprite;
  direction: number;
  /** Seconds since it began. */
  time: number;
  /** Seconds one play takes. */
  duration: number;
  x: number;
  y: number;
  /** The monster it's drawn on, moving with it. */
  on: Enemy | null;
  /** A lasting one's end, in the world's time; NaN for one that plays once. */
  until: number;
  done: boolean;
}

/** A run's effects playing, and the sprites of those done, kept to use again. */
interface Pool {
  live: Cosmetic[];
  spare: Sprite[];
  count: Record<CosmeticKind, number>;
}

/** Sprites kept for use again at most; the rest are destroyed as they're done. */
const SPARE = 64;

const pools = new WeakMap<World, Pool>();
/** Each burning monster's flames (burn). */
const burns = new WeakMap<Enemy, Cosmetic>();

function poolOf(world: World) {
  let pool = pools.get(world);
  if (!pool) pools.set(world, (pool = { live: [], spare: [], count: { hit: 0, burning: 0, blood: 0, shatter: 0, death: 0 } }));
  return pool;
}

/** How many of the world's effects are playing (the frame-time harness's count). */
export function cosmeticCount(world: World) {
  return pools.get(world)?.live.length ?? 0;
}

/** How many of `kind` are playing. */
export function playing(world: World, kind: CosmeticKind) {
  return pools.get(world)?.count[kind] ?? 0;
}

/**
 * Plays overlay or missile `name` at (x, y), on monster `on` as it moves, once or until `until` (the world's time).
 * Null when its art isn't in, or its kind is at its cap; and on a page that's never drawn (a replay's, drawless.ts,
 * HOR-8012), as if no art were in.
 */
export function spawnCosmetic(world: World, kind: CosmeticKind, name: string, x: number, y: number, o: { on?: Enemy; until?: number; direction?: number } = {}) {
  const anim = world.art.missiles[name];
  if (!anim || isDrawless()) return null;
  const pool = poolOf(world);
  if (pool.count[kind] >= COSMETIC_CAP[kind]) return null;
  let sprite = pool.spare.pop();
  while (sprite?.destroyed) sprite = pool.spare.pop();
  sprite ??= new Sprite();
  const direction = (o.direction ?? 0) % anim.directions;
  sprite.texture = anim.frames[direction][0];
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.blendMode = anim.blend;
  sprite.alpha = effectAlpha(world) * missileOpacity(name);
  sprite.position.set(x, y);
  sprite.zIndex = y + 1;
  world.layer.addChild(sprite);
  const c: Cosmetic = { kind, anim, sprite, direction, time: 0, duration: anim.framesPerDirection / anim.fps, x, y, on: o.on ?? null, until: o.until ?? NaN, done: false };
  pool.live.push(c);
  pool.count[kind]++;
  return c;
}

/** The overlay of `cls` on `e` as it flinches, is knocked back or dies (D2's hit-mode overlay). */
export function hitOverlay(world: World, e: Enemy, cls: HitClass | null | undefined) {
  if (cls) spawnCosmetic(world, 'hit', HIT_OVERLAY[cls], e.x, e.y, { on: e });
}

/** `e` stands in a fire: it burns (D2's burning state's overlay) for BURN_LINGER more. */
export function burn(world: World, e: Enemy) {
  const until = world.time + BURN_LINGER;
  const flames = burns.get(e);
  if (flames && !flames.done) {
    flames.until = until;
    return;
  }
  const lit = spawnCosmetic(world, 'burning', BURNING, e.x, e.y, { on: e, until });
  if (lit) burns.set(e, lit);
}

/**
 * A hit on `e` from (fromX, fromY) that took its life: if its kind bleeds (monstats2 Bleed), one spray in BLEED_CHANCE
 * flies away from the blow, red or green. True when it sprayed.
 */
export function bleed(world: World, e: Enemy, fromX: number, fromY: number) {
  const kinds = e.type.bleed && BLOOD[e.type.bleed];
  if (!kinds || cosmeticRandom() >= BLEED_CHANCE) return false;
  const name = kinds[Math.floor(cosmeticRandom() * kinds.length)];
  const key = e.type.greenBlood ? greenOf(name) : name;
  const anim = world.art.missiles[key];
  if (!anim) return false;
  return !!spawnCosmetic(world, 'blood', key, e.x, e.y, { direction: missileDirection(e.x - fromX, e.y - fromY, anim.directions) });
}

/**
 * Whether `e`, dying now, shatters (HOR-4953): chilled or frozen, on SHATTER_CHANCE; a Cold Enchanted champion or unique
 * always. Never a monster whose body blocks the way (monstats2 deadCol), nor a prop.
 */
export function shatters(world: World, e: Enemy) {
  if (e.type.deadCol || e.rank === 'breakable') return false;
  if (e.rank !== 'normal' && e.mods.includes('cold')) return true;
  return (isChilled(e) || isFrozen(world, e)) && cosmeticRandom() < SHATTER_CHANCE;
}

/**
 * `e` bursts into ice as it dies, with its sound: its body isn't drawn (combat.ts kill), though its corpse is still
 * there to raise, explode or eat. False when the ice's art isn't in or the bursts are at their cap: it dies as any.
 */
export function shatter(world: World, e: Enemy) {
  const ice = SHATTER_ICE[Math.min(e.type.height ?? 0, SHATTER_ICE.length - 1)];
  if (!spawnCosmetic(world, 'shatter', ice, e.x, e.y)) return false;
  if (ice !== ICE_SMOKE) spawnCosmetic(world, 'shatter', ICE_SMOKE, e.x, e.y);
  // D2 sounds a missile's TravelSound as it makes it: the ice's impact_shatter.
  play(`missile.${ice}.travel`);
  return true;
}

/** `e` dies under its kind's own overlays, as D2's (monsterDeaths.ts, HOR-4954). */
export function deathEffect(world: World, e: Enemy) {
  for (const name of e.type.death ?? []) spawnCosmetic(world, 'death', name, e.x, e.y, { on: e });
}

/** Plays every effect on, letting go of those done: played through, past their time, or their monster gone. */
export function updateCosmetics(world: World, dt: number) {
  const pool = pools.get(world);
  if (!pool?.live.length) return;
  let kept = 0;
  for (const c of pool.live) {
    c.time += dt;
    const lasting = !Number.isNaN(c.until);
    const over = c.sprite.destroyed || (lasting ? world.time >= c.until || !!c.on?.dead : c.time >= c.duration);
    if (over) {
      retire(pool, c);
      continue;
    }
    const at = c.on ?? c;
    c.sprite.position.set(at.x, at.y);
    c.sprite.zIndex = at.y + 1;
    const { anim } = c;
    c.sprite.texture = lasting ? anim.frames[c.direction][Math.floor(c.time * anim.fps) % anim.framesPerDirection] : missileFrame(anim, c.direction, c.time);
    pool.live[kept++] = c;
  }
  pool.live.length = kept;
}

function retire(pool: Pool, c: Cosmetic) {
  c.done = true;
  pool.count[c.kind]--;
  if (c.sprite.destroyed) return;
  c.sprite.removeFromParent();
  if (pool.spare.length < SPARE) pool.spare.push(c.sprite);
  else c.sprite.destroy();
}
