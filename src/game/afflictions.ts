// Poison and curses on monsters, the D2 way. Poison is damage over time that turns its victim green (D2's poison
// palette shift) and never flashes or makes a hit sound until it kills; a curse hangs its overlay over the monster's
// head (overlay.txt: curseamplifydamage...) and makes it take more damage (Enemy.damageTaken, a lowered guard that never
// breaks an immunity) or lowers its resistances (Enemy.lowered, combat.ts resistance) until it runs out. Unlike D2's,
// a monster holds each different curse at once (HOR-1110, the user's call): their guards add up, and each curse's own
// overlay shows over its head in turn, one D2 loop of it at a time, the newest laid first (HOR-5980).
// Any class can use them: poison() and curse() from its skills, updateAfflictions() from its ClassDef.update.
// What gear's blows do to a monster (HOR-171, strikes.ts) runs here too: freeze(), blind(), slow() and scare().
import { sumState } from './checksum.ts';
import { mill, newMill, type Mill } from './mill.ts';
import { SimMath } from './simMath.ts';
import { coldTakes } from './chill.ts';
import { Sprite } from 'pixi.js';
import { PROBE, probeDealt } from './balanceProbe.ts';
import { meterDealt } from './damageMeter.ts';
import { damageEnemy, damageShare, isImmune } from './combat.ts';
import { missileFrame, type MissileAnim } from './missiles.ts';
import { thiefTick } from './thief.ts';
import type { Enemy, World } from './types.ts';
import { worldSounds } from './worldSounds.ts';

/** D2's poisoned green. */
export const POISON_TINT = 0x72e85a;
/** D2's frozen blue, deeper than a chill's. */
const FROZEN_TINT = 0x5a8cff;
/**
 * D2's Slows Target: at most 90% off a normal monster's (or a minion's) pace and attacks, 50% off a champion's, a
 * unique's or an act boss's.
 */
const MAX_SLOW = 0.9;
const MAX_SLOW_ELITE = 0.5;
/** A blinded monster sees the hero only this close: further off it mills about (mill.ts), and it neither shoots nor casts. */
const BLIND_SIGHT = 60;
/** What a monster under these is kept from doing (attacks, skills) for a moment at a time, as the kits' stuns are. */
const HELD = 0.25;

interface Poison {
  /** Damage per second, already multiplied by the caster's power. */
  dps: number;
  left: number;
  /** What laid it (World.source), for the balance probe. */
  source?: string | null;
  /** Whether an ally of hers laid it (World.ally): its killing tick is the ally's kill. */
  ally?: boolean;
}

/** One curse on a monster, by what laid it (its overlay's name, or the caller's key). */
interface Curse {
  /** Extra share of damage taken (0.5 is +50%). */
  amplify: number;
  left: number;
  /**
   * Its overlay over the monster's head (an overlay.txt name, World.art.missiles), null for none of its own. Looked up
   * as it's drawn, not as it's laid (HOR-5980): a gear proc's curse laid before its lent art was in showed nothing on
   * that monster for as long as it held.
   */
  overlay: string | null;
  /** When it was laid (not renewed): the order its overlay takes its turn in. */
  laid: number;
}

interface Affliction {
  poison: Poison | null;
  /** Its curses, each held at once (HOR-1110). */
  curses: Map<string, Curse>;
  /** The one overlay drawn over its head: each of its curses' with art in turn (HOR-5980). */
  sprite: Sprite | null;
  shown: Curse | null;
  /** Seconds the shown curse's overlay has played this turn. */
  showing: number;
  /** Frozen solid where it stood, on the frame it froze on (HOR-3004). */
  frozen?: { x: number; y: number; animTime: number; until: number } | null;
  /** Blinded: it loses the hero past BLIND_SIGHT and mills about where it was blinded (HOR-8995, mill.ts). */
  blind?: { until: number; mill: Mill } | null;
  /** Slowed by `share` (its pace and its attacks). */
  slow?: { share: number; until: number } | null;
  /** Put to flight, running this way. */
  flee?: { until: number; away: { x: number; y: number } } | null;
}

const worlds = new WeakMap<World, Map<Enemy, Affliction>>();
// The checksum's (HOR-7090): each monster's curses, freeze, blinding, slowing and flight.
sumState('curses', (world) => worlds.get(world));

function afflictions(world: World) {
  let map = worlds.get(world);
  if (!map) worlds.set(world, (map = new Map()));
  return map;
}

function entry(world: World, e: Enemy) {
  const map = afflictions(world);
  let a = map.get(e);
  if (!a) map.set(e, (a = { poison: null, curses: new Map(), sprite: null, shown: null, showing: 0 }));
  return a;
}

/** Poisons a monster for `duration` seconds at `dps`. Poison doesn't stack: the stronger dose and the longer timer win. */
export function poison(world: World, e: Enemy, dps: number, duration: number) {
  if (e.dead || e.rank === 'breakable' || dps <= 0 || isImmune(world, e, 'poison')) return;
  const a = entry(world, e);
  a.poison = a.poison
    ? dps >= a.poison.dps
      ? { dps, left: Math.max(a.poison.left, duration), source: world.source, ally: world.ally }
      : { ...a.poison, left: Math.max(a.poison.left, duration) }
    : { dps, left: duration, source: world.source, ally: world.ally };
}

export function isPoisoned(world: World, e: Enemy) {
  return !!worlds.get(world)?.get(e)?.poison;
}

/**
 * The curses laid in each world so far (Curse.laid counts them): the world's own, never the page's, since the checksum
 * reads `laid`. Counted by the page, a run after another in it (the Training Ground, a hero switched in) counted on from
 * the curses the last one laid, where its replay's fresh page counts from none, and parted from it (HOR-7457).
 */
const laidIn = new WeakMap<World, number>();
const nextLaid = (world: World) => {
  const n = (laidIn.get(world) ?? 0) + 1;
  laidIn.set(world, n);
  return n;
};

/**
 * D2's floor on a monster's blows (HOR-3357): D2 1.14d stops a unit's damage% at −90 however much takes it down, so
 * whatever cuts them, its blows keep a tenth. Here every cut together: Weaken's, Decrepify's and Taunt's multiply.
 */
export const BLUNT_FLOOR = 0.1;

/**
 * Cuts a monster's blows (its might, and what it deals its own and his summons) to `by` of them, or gives a cut back
 * with its inverse. The cuts multiply (Enemy.blunted), and what its blows carry of them never goes under BLUNT_FLOOR.
 */
export function bluntBlows(e: Enemy, by: number) {
  const before = Math.max(BLUNT_FLOOR, e.blunted ?? 1);
  e.blunted = (e.blunted ?? 1) * by;
  const ratio = Math.max(BLUNT_FLOOR, e.blunted) / before;
  e.might *= ratio;
  e.damage *= ratio;
}

/**
 * Curses a monster: it takes `amplify` more damage for `duration` seconds, with `overlay` (an overlay.txt name) over
 * its head. Each different curse holds at once (HOR-1110: D2 holds one, a new one replacing the last), told apart by
 * `key` (its overlay's name by default): the same one again renews it, the stronger and the longer winning, and the
 * guards of different ones add up. Each one's overlay shows in turn (HOR-5980), one laid now at once.
 */
export function curse(world: World, e: Enemy, amplify: number, duration: number, overlay?: string, key = overlay ?? 'curse') {
  // A Possessed champion takes it as any (HOR-9019): D2 sets MONTYPEFLAG_POSSESSED and no curse reads it.
  if (e.dead || e.rank === 'breakable') return;
  const a = entry(world, e);
  const had = a.curses.get(key);
  if (had) {
    had.amplify = Math.max(had.amplify, amplify);
    had.left = Math.max(had.left, duration);
  } else {
    const c: Curse = { amplify, left: duration, overlay: overlay ?? null, laid: nextLaid(world) };
    a.curses.set(key, c);
    if (overlayOf(world, c)) show(world, a, e, c);
  }
  guard(e, a);
}

/** Lifts curse `key` from a monster before its time (a curse its line's other replaces: Decrepify, Amplify Damage). */
export function uncurse(world: World, e: Enemy, key: string) {
  const a = worlds.get(world)?.get(e);
  const c = a?.curses.get(key);
  if (!a || !c) return;
  a.curses.delete(key);
  guard(e, a);
  if (a.shown === c) show(world, a, e, nextShown(world, a, c));
}

/** What the monster's curses make it take: their guards added up. */
function guard(e: Enemy, a: Affliction) {
  let amplify = 0;
  for (const c of a.curses.values()) amplify += c.amplify;
  e.damageTaken = 1 + amplify;
}

/** A curse's overlay art, if it has one and it's in (World.art.missiles: a class's, lent to gear, or the monsters'). */
function overlayOf(world: World, c: Curse): MissileAnim | null {
  return (c.overlay && world.art.missiles[c.overlay]) || null;
}

/** Seconds one play of an overlay takes: D2 plays a curse's once, and this game loops it while the curse holds. */
const loopOf = (anim: MissileAnim) => anim.framesPerDirection / anim.fps;

/**
 * The curse whose overlay takes its turn after `after` (HOR-5980): the next laid of the monster's curses whose art is
 * in, round to the first; `after` itself again when it's the only one; null when none has art. Before, only the newest
 * laid showed, and renewing an older one never brought it back: a Necromancer holding Decrepify, Weaken, Life Tap and
 * Iron Maiden showed Iron Maiden's on every monster, the other three held and never seen.
 */
function nextShown(world: World, a: Affliction, after: Curse | null): Curse | null {
  let first: Curse | null = null;
  let next: Curse | null = null;
  for (const c of a.curses.values()) {
    if (!overlayOf(world, c)) continue;
    if (!first || c.laid < first.laid) first = c;
    if (after && c.laid > after.laid && (!next || c.laid < next.laid)) next = c;
  }
  return next ?? first;
}

/** Hangs `c`'s overlay over the monster's head from its first frame, in place of the one there; none for null. */
function show(world: World, a: Affliction, e: Enemy, c: Curse | null) {
  a.shown = c;
  a.showing = 0;
  const anim = c && overlayOf(world, c);
  if (!anim) {
    a.shown = null;
    a.sprite?.destroy();
    a.sprite = null;
    return;
  }
  if (!a.sprite) {
    a.sprite = new Sprite(anim.frames[0][0]);
    world.layer.addChild(a.sprite);
  }
  a.sprite.texture = anim.frames[0][0];
  a.sprite.anchor.set(anim.anchorX, anim.anchorY);
  a.sprite.blendMode = anim.blend;
  a.sprite.position.set(e.x, e.y);
  a.sprite.zIndex = e.y + 2;
}

export function isCursed(world: World, e: Enemy) {
  return !!worlds.get(world)?.get(e)?.curses.size;
}

/**
 * Whether a monster carries the curse named `key` (its overlay's name: 'battlecry'). Read alone, as afflictionCounts is:
 * it never makes the monster's entry, so a page that reads it (Game.ts autoSwapTurn, HOR-6746) plays on as one that doesn't.
 */
export function cursedWith(world: World, e: Enemy, key: string) {
  return !!worlds.get(world)?.get(e)?.curses.has(key);
}

/**
 * How many of the field's monsters carry each affliction now (HOR-8019, fineCheck.ts): a batch's finer numbers. Read
 * alone: it never makes a monster's entry (`entry`) nor the world's map, so a page that reads it plays on as one that
 * doesn't (the gearCasts lesson, HOR-8019). Each counts an affliction held, as the checksum's 'curses' holds it.
 */
export function afflictionCounts(world: World) {
  const n = { cursed: 0, slowed: 0, frozen: 0, blind: 0, fleeing: 0, poisoned: 0 };
  const map = worlds.get(world);
  if (!map) return n;
  for (const e of world.enemies) {
    const a = map.get(e);
    if (!a) continue;
    if (a.curses.size) n.cursed++;
    if (a.slow) n.slowed++;
    if (a.frozen) n.frozen++;
    if (a.blind) n.blind++;
    if (a.flee) n.fleeing++;
    if (a.poison) n.poisoned++;
  }
  return n;
}

/**
 * How long an act boss stands free after a freeze, for each second it was held (HOR-1482): frozen a third of the time
 * at most, on every difficulty. D2's act bosses keep fighting a hero who stands beside them; here Blades of Ice's
 * cubes, touching every tenth of a second, froze Mephisto again before he'd thawed, 18 seconds in 20, and he never
 * struck back. Ours: a survivors boss resists crowd control.
 */
export const ACT_BOSS_THAW = 2;
/** Each act boss's freeze (the one it's in, or its last): when it took it and when it ends. */
const bossFreezes = new WeakMap<Enemy, { from: number; ends: number }>();

/**
 * Until when a freeze till `until` holds `e`, or null if it's refused: an act boss's freeze isn't renewed while it
 * holds, and none takes it till it has stood free ACT_BOSS_THAW times as long as it was held (HOR-1482). Every other
 * monster's is `until`. For each class's freezes (here, the Sorceress's own); the chill they leave isn't held back.
 */
export function freezeUntil(world: World, e: Enemy, until: number): number | null {
  if (e.rank !== 'actBoss') return until;
  const last = bossFreezes.get(e);
  if (last && world.time < last.ends) return last.ends;
  if (last && world.time < last.ends + ACT_BOSS_THAW * (last.ends - last.from)) return null;
  bossFreezes.set(e, { from: world.time, ends: until });
  return until;
}

/**
 * Gear's Freezes Target: the monster stands frozen solid for `time` seconds, unless it's immune to cold or, as D2's
 * freeze skips it, cold takes it not (chill.ts coldTakes: its ColdEffect 0 or more, HOR-4942).
 */
export function freeze(world: World, e: Enemy, time: number) {
  if (e.dead || time <= 0 || isImmune(world, e, 'cold') || !coldTakes(e)) return;
  const until = freezeUntil(world, e, world.time + time);
  if (until === null) return;
  const a = entry(world, e);
  if (a.frozen) a.frozen.until = Math.max(a.frozen.until, until);
  else a.frozen = { x: e.x, y: e.y, animTime: e.animTime, until };
}

/** Whether gear's Freezes Target holds the monster frozen solid. */
export function isFrozen(world: World, e: Enemy) {
  const frozen = worlds.get(world)?.get(e)?.frozen;
  return !!frozen && world.time < frozen.until;
}

/** Gear's Hit Blinds Target (D2's Dim Vision on it): for `time` seconds the monster loses the hero unless he's close. */
export function blind(world: World, e: Enemy, time: number) {
  if (e.dead || time <= 0) return;
  const a = entry(world, e);
  const until = world.time + time;
  if (a.blind) a.blind.until = Math.max(a.blind.until, until);
  else gearSteers.add((a.blind = { until, mill: newMill(world.time) }).mill.heading);
}

/** Gear's Slows Target by `share`: the monster walks and attacks that much slower for `seconds`; the most slowing holds. */
export function slow(world: World, e: Enemy, share: number, seconds: number) {
  if (e.dead || share <= 0) return;
  const a = entry(world, e);
  const s = Math.min(share, e.rank === 'normal' ? MAX_SLOW : MAX_SLOW_ELITE);
  const was = a.slow?.share ?? 0;
  if (s > was) {
    e.speed *= (1 - s) / (1 - was);
    e.haste *= (1 - s) / (1 - was);
  }
  a.slow = { share: Math.max(s, was), until: Math.max(a.slow?.until ?? 0, world.time + seconds) };
}

/** Gear's Hit Causes Monster to Flee: the monster runs from `from` for `time` seconds, striking at nothing. */
export function scare(world: World, e: Enemy, from: { x: number; y: number }, time: number) {
  if (e.dead || time <= 0) return;
  const a = entry(world, e);
  const d = SimMath.hypot(e.x - from.x, e.y - from.y) || 1;
  const away = { x: (e.x - from.x) / d, y: (e.y - from.y) / d };
  if (!(a.flee && world.time < a.flee.until)) worldSounds.fled(world, e);
  a.flee = { until: Math.max(a.flee?.until ?? 0, world.time + time), away: a.flee?.away ?? away };
  Object.assign(a.flee.away, away);
  gearSteers.add(a.flee.away);
}

/** The headings gear's flee and blindness steer monsters by (scare, blind). */
const gearSteers = new WeakSet<object>();

/**
 * The heading a skill that took a monster over (Howl's fear, Cloak of Shadows' blindness) gives back as it ends: the one
 * it saved, unless that was gear's flee or blindness and it has run out meanwhile, when the monster comes back at her
 * (null), as D2's monster resumes its seek once its timed states end (HOR-1040). Given back, the dead steer's heading
 * had nothing left to lift it, and the monster walked off for the rest of the run.
 */
export function headingBack(world: World, e: Enemy, saved: { x: number; y: number } | null) {
  if (!saved || !gearSteers.has(saved)) return saved;
  const a = worlds.get(world)?.get(e);
  const live = (o: { until: number } | null | undefined) => !!o && world.time < o.until;
  if ((live(a?.flee) && a!.flee!.away === saved) || (live(a?.blind) && a!.blind!.mill.heading === saved)) return saved;
  return null;
}

/** Steers a monster along `heading` while nothing else steers it (a swarm's flight, a curse's); false if something does. */
function steer(e: Enemy, heading: { x: number; y: number }) {
  if (e.heading && e.heading !== heading) return false;
  e.heading = heading;
  return true;
}

/** Lets go of a heading steer() gave it, if it's still that one. */
function unsteer(e: Enemy, heading: { x: number; y: number } | undefined) {
  if (heading && e.heading === heading) e.heading = null;
}

/** Runs gear's freeze, blindness, slow and flight on a monster; true while any of them lasts. */
function holdOn(world: World, e: Enemy, a: Affliction) {
  const { player } = world;
  const held = (o: { until: number } | null | undefined) => !!o && !e.dead && world.time < o.until;
  if (a.slow && !held(a.slow)) {
    if (!e.dead) {
      e.speed /= 1 - a.slow.share;
      e.haste /= 1 - a.slow.share;
    }
    a.slow = null;
  }
  if (a.flee && !held(a.flee)) {
    unsteer(e, a.flee.away);
    a.flee = null;
  }
  if (a.blind && !held(a.blind)) {
    unsteer(e, a.blind.mill.heading);
    a.blind = null;
  }
  if (a.frozen && !held(a.frozen)) a.frozen = null;
  if (e.dead) return false;
  if (a.flee && steer(e, a.flee.away)) {
    e.attackCooldown = Math.max(e.attackCooldown, HELD);
    e.skillCooldown = Math.max(e.skillCooldown, HELD);
  }
  if (a.blind) {
    // Right by the hero it still swings at him; further off it has lost him, and mills about (HOR-8995).
    const near = SimMath.hypot(e.x - player.x, e.y - player.y) < BLIND_SIGHT + e.radius + player.radius;
    if (near) unsteer(e, a.blind.mill.heading);
    else steer(e, mill(a.blind.mill, e, world.time));
    e.skillCooldown = Math.max(e.skillCooldown, HELD);
  }
  if (a.frozen) {
    e.x = a.frozen.x;
    e.y = a.frozen.y;
    // Its frame too, as D2 stops a frozen monster's animation (HOR-3004): it walked in place.
    e.animTime = a.frozen.animTime;
    e.attackCooldown = Math.max(e.attackCooldown, HELD);
    e.skillCooldown = Math.max(e.skillCooldown, HELD);
    e.sprite.position.set(e.x, e.y);
    if (e.hitFlash <= 0) e.sprite.tint = FROZEN_TINT;
  }
  return !!(a.slow || a.flee || a.blind || a.frozen);
}

/**
 * Keeps a cursed monster's overlay going (HOR-5980): the shown curse's plays one D2 loop, then the next held curse's
 * takes its turn (nextShown), so each curse it holds shows its own; one alone loops for as long as it lasts. One that
 * ended, or whose art was let go, hands over at once; one whose art came in after it was laid joins the turns.
 */
function overlayTurn(world: World, a: Affliction, e: Enemy, dt: number) {
  if (e.dead) return show(world, a, e, null);
  let c = a.shown && holds(a, a.shown) ? a.shown : null;
  let anim = c && overlayOf(world, c);
  if (!c || !anim) {
    show(world, a, e, nextShown(world, a, a.shown));
    c = a.shown;
    anim = c && overlayOf(world, c);
    if (!c || !anim) return;
  } else {
    a.showing += dt;
    if (a.showing >= loopOf(anim)) {
      const next = nextShown(world, a, c);
      if (next && next !== c) {
        show(world, a, e, next);
        c = next;
        anim = overlayOf(world, c)!;
      } else a.showing %= loopOf(anim);
    }
  }
  // Curse overlays play once in D2's files; loop them for as long as the curse lasts.
  a.sprite!.texture = missileFrame(anim, 0, a.showing);
  a.sprite!.position.set(e.x, e.y);
  a.sprite!.zIndex = e.y + 2;
}

/** Whether the monster still holds curse `c` (every frame, for each one cursed: no array made). */
function holds(a: Affliction, c: Curse) {
  for (const held of a.curses.values()) if (held === c) return true;
  return false;
}

/** The world time updateAfflictions last ran at, per run. */
const ticked = new WeakMap<World, number>();

/**
 * Ticks poison, runs curses out, and keeps their looks on the monsters. Call after updateEnemies, which resets tints.
 * Several callers may run it in a frame (a class's update, and gear's skills of other classes, gearSkills.ts); only the
 * first does anything.
 */
export function updateAfflictions(world: World, dt: number) {
  if (ticked.get(world) === world.time) return;
  ticked.set(world, world.time);
  const map = worlds.get(world);
  if (!map) return;
  for (const [e, a] of map) {
    const holding = holdOn(world, e, a);
    if (!e.dead && a.poison) {
      const amount = a.poison.dps * dt;
      // Its poison resistance takes its share off each tick, lowered as it is now (Lower Resist, HOR-449).
      const share = amount * damageShare(world, e, 'poison') * (e.damageTaken ?? 1) * (e.doom ?? 1);
      // The treasure thief's a second at most of THIEF_HIT_CAP (HOR-2552).
      const taken = e.thief ? thiefTick(e, share, dt) : share;
      const { source, element, ally } = world;
      world.source = a.poison.source;
      world.ally = a.poison.ally;
      world.element = 'poison';
      // Only the killing tick goes through damageEnemy, so poison doesn't flash monsters or spam their hit sounds.
      if (taken > 0 && e.life - taken <= 0) damageEnemy(world, e, amount);
      else if (taken > 0) {
        meterDealt(world, e, taken);
        if (PROBE) probeDealt(world, e, taken);
        e.life -= taken;
      }
      world.source = source;
      world.element = element;
      world.ally = ally;
      a.poison.left -= dt;
      if (a.poison.left <= 0) a.poison = null;
      else if (!e.dead && e.hitFlash <= 0) e.sprite.tint = POISON_TINT;
    }
    if (a.curses.size || a.sprite) {
      let ended = false;
      for (const [key, c] of a.curses) {
        c.left -= dt;
        if (e.dead || c.left <= 0) {
          a.curses.delete(key);
          ended = true;
        }
      }
      if (ended && !e.dead) guard(e, a);
      overlayTurn(world, a, e, dt);
    }
    if (e.dead || (!a.poison && !a.curses.size && !holding)) {
      a.sprite?.destroy();
      map.delete(e);
    }
  }
}
