// Allies that fight beside the hero (the Amazon's Valkyrie) and stand-ins monsters chase instead of her (her Decoy).
//
// They need no hooks in Game: each runs on a per-frame timer (everyFrame) and draws its own sprite into world.layer,
// so a new run (a new World, a cleared layer) drops them with everything else. One given life is a body monsters go for
// and strike, as her summons are (summonBodies.ts, HOR-5200), and falls when it's spent: till then monsters never
// attacked them. An ally lasts till then (destroy its sprite to dismiss it), a lure till then or its time is up.
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { chillPace } from './chill.ts';
import { AlphaFilter, Sprite, type Filter } from 'pixi.js';
import { enemiesWithin, isTarget, nearestEnemies } from './combat.ts';
import { MAX_RADIUS } from './config.ts';
import { schedule } from './effects.ts';
import { defiedBlow, PET_WARP, thornsOnStruck, wolverineBlow } from './minions.ts';
import { dropBody, standBody } from './summonBodies.ts';
import { summonAuras } from './summonAuras.ts';
import { heroFps, HeroView, runFrames } from './heroView.ts';
import type { HeroAnim } from './classes/gear.ts';
import { animFrame, d2Direction, type Anim } from './sprites.ts';
import type { Enemy, Player, World } from './types.ts';
import { summonOpacity } from './unitFade.ts';

/** An idle without D2's rate (an older extract): a hero's idle, animdata.d2's 12.5 frames a second. */
const IDLE_FPS = 12.5;
// Allies fight within LEASH of the hero, and past PET_WARP (minions.ts's) they reappear beside her, as D2's pets do.
const LEASH = 280;
// With nothing to fight, an ally stays where it stands within ALLY_FOLLOW of the hero, D2's pet walk radius (7
// subtiles, AI_Pet_EvaluateMovementPriority); one that strayed past it walks back to a random spot within it, as D2's
// does, but never nearer her than ALLY_HEEL (HOR-1310: it heeled 56 behind her, on her back).
export const ALLY_FOLLOW = 7 * 16 * Math.SQRT2;
export const ALLY_HEEL = 56;
// Monsters stay drawn to a lure from this far, and stop this close to it.
const LURE_HOLD = 14;

/** Runs `tick(dt)` on every frame of game time (so it pauses with the game) for as long as it returns true. */
export function everyFrame(world: World, tick: (dt: number) => boolean) {
  let last = world.time;
  const run = () => {
    const dt = world.time - last;
    last = world.time;
    if (tick(dt)) schedule(world, 0, run);
  };
  schedule(world, 0, run);
}

/** Where an animation faces along (dx, dy); 4-direction sheets (D2 numbers them SW, NW, NE, SE) pick a diagonal. */
export function facing(anim: Anim, dx: number, dy: number) {
  if (anim.directions === 4) return dx < 0 ? (dy > 0 ? 0 : 1) : dy < 0 ? 2 : 3;
  return d2Direction(dx, dy, anim.directions) % anim.directions;
}

export interface AllyLook {
  idle: Anim;
  run: Anim;
  attack: Anim;
  /** How far a planted foot slides a frame of `run` (a hero's run: heroView.ts RUN_STRIDE), so its feet keep to the floor. */
  stride?: number;
  tint?: number;
  scale?: number;
  /** Recolours it (the Valkyrie's gold armour over the Amazon's art). */
  filters?: Filter[];
}

export interface AllyOptions {
  look: AllyLook;
  speed: number;
  /** How far from her it picks fights. */
  reach: number;
  /** Seconds one attack takes; it lands halfway through. */
  attackTime: () => number;
  /** The attack landing on its target. */
  hit: (world: World, target: Enemy) => void;
  /** Picks its own fight near her instead of the nearest (the Valkyrie's Huntress, HOR-2581): null for none. */
  pick?: (world: World, near: readonly Enemy[]) => Enemy | null;
  /** Its life (HOR-5200): monsters go for it and strike it, and it falls when it's spent. Unset, they never do. */
  life?: number;
  /** Audio key prefix of its cries. */
  sound?: string;
}

export interface Ally {
  x: number;
  y: number;
  sprite: Sprite;
  target: Enemy | null;
  /** Seconds into the attack playing, or null. */
  attack: number | null;
  struck: boolean;
  animTime: number;
  /** How far into its run cycle it is, in frames: it moves on with the floor covered. */
  stride: number;
  facingX: number;
  facingY: number;
  /** Seconds it stands still before it starts acting (while an arrival plays). */
  hold: number;
  /** Where it's walking back to, from the hero, having strayed past ALLY_FOLLOW; null while it stays where it is. */
  home: { x: number; y: number } | null;
  /** What's left of its life (AllyOptions.life); Infinity with none. */
  life: number;
  /** Its whole life (AllyOptions.life), for the bar under its portrait (petPortraits.ts, HOR-7678); Infinity with none. */
  maxLife: number;
  /** Its body, which monsters go for (summonBodies.ts); null with no life, or once it falls. */
  body: Player | null;
  /** The auras from her side lifting it where it stands, by id (summonAuras.ts at, HOR-6423). */
  auras: Partial<Record<string, number>>;
}

/** An ally at (x, y) that seeks the monsters near the hero, runs up and attacks them, and otherwise keeps to her heel. */
export function spawnAlly(world: World, x: number, y: number, o: AllyOptions): Ally {
  const { look } = o;
  const sprite = new Sprite(look.idle.frames[0][0]);
  sprite.tint = look.tint ?? 0xffffff;
  sprite.scale.set(look.scale ?? 1);
  if (look.filters) sprite.filters = look.filters;
  world.layer.addChild(sprite);
  const ally: Ally = { x, y, sprite, target: null, attack: null, struck: false, animTime: 0, stride: 0, facingX: 0, facingY: 1, hold: 0, home: null, life: o.life ?? Infinity, maxLife: o.life ?? Infinity, body: null, auras: {} };
  // A blow on her: her life, none of the hero's defenses, but the auras from her side (HOR-6423): Defiance hardens her
  // and Thorns sends a melee striker's blow back, as on her other summons (minions.ts, HOR-3581). Spent, she falls (her
  // sprite gone, her skill's next cast brings her back).
  if (o.life !== undefined)
    ally.body = standBody(world, ally, 16, o.sound ?? 'ally', (w, amount, physical, _element, by, kind) => {
      const taken = defiedBlow(ally.auras, amount, physical);
      if (taken <= 0) return;
      ally.life -= taken;
      thornsOnStruck(w, ally.auras, taken, by, kind);
      if (ally.life <= 0 && !sprite.destroyed) sprite.destroy();
    });
  // What she deals is hers, not the hero's (World.ally): her frames run as an ally's, so her kills don't fire his gear's
  // kill events (HOR-1196).
  const was = world.ally;
  world.ally = true;
  everyFrame(world, (dt) => {
    if (sprite.destroyed) {
      if (ally.body) dropBody(world, ally.body);
      ally.body = null;
      return false;
    }
    // The auras from her side where she stands (HOR-6423), as D2 1.14d's party auras reach every unit allied to their
    // bearer: Prayer heals her to her life, Fanaticism hastens her thrusts (updateAlly).
    const auras = summonAuras();
    if (auras) {
      ally.auras = auras.at(world, ally);
      const prayer = ally.auras.prayer ?? 0;
      if (prayer > 0 && o.life !== undefined) ally.life = Math.min(o.life, ally.life + auras.prayer(prayer) * dt);
    }
    updateAlly(world, ally, o, dt);
    if (ally.body) {
      ally.body.x = ally.x;
      ally.body.y = ally.y;
      ally.body.life = ally.life;
    }
    return true;
  });
  world.ally = was;
  return ally;
}

function updateAlly(world: World, ally: Ally, o: AllyOptions, dt: number) {
  const { player } = world;
  const { look } = o;
  ally.animTime += dt;
  if (ally.hold > 0) {
    ally.hold -= dt;
    draw(ally, look.idle, 0);
    return;
  }
  const fromHero = SimMath.hypot(player.x - ally.x, player.y - ally.y);
  if (fromHero > PET_WARP) {
    const spot = allySpot();
    ally.x = player.x + spot.x;
    ally.y = player.y + spot.y;
    ally.attack = null;
    ally.home = null;
  }

  let anim = look.idle;
  let frame: number;
  if (ally.attack !== null) {
    // Mid-thrust: finish it, landing the hit halfway.
    ally.attack += dt;
    // Fanaticism's attack speed from her side's auras (HOR-6423), as on her other summons (minions.ts attackRate).
    const duration = o.attackTime() / (summonAuras()?.haste(ally.auras.fanaticism ?? 0) ?? 1);
    const t = ally.target;
    if (!ally.struck && ally.attack >= duration / 2) {
      ally.struck = true;
      // Her gear's Heart of Wolverine on it, as on her minions' blows (HOR-6161): D2's Wolverine Aura lifts every ally.
      if (t && !t.dead && SimMath.hypot(t.x - ally.x, t.y - ally.y) <= t.radius + o.reach + 16) wolverineBlow(world, () => o.hit(world, t));
    }
    anim = look.attack;
    frame = Math.min(anim.framesPerDirection - 1, Math.floor((ally.attack / duration) * anim.framesPerDirection));
    if (ally.attack >= duration) ally.attack = null;
  } else {
    const target = o.pick ? pickOwn(world, fromHero, o.pick) : pickTarget(world, ally, fromHero);
    ally.target = target;
    let goal: { x: number; y: number } | null = null;
    if (target) ally.home = null;
    else if (fromHero > ALLY_FOLLOW) ally.home ??= allySpot();
    if (target) {
      const d = SimMath.hypot(target.x - ally.x, target.y - ally.y);
      if (d <= target.radius + o.reach) {
        ally.attack = 0;
        ally.struck = false;
        face(ally, target.x - ally.x, target.y - ally.y);
      } else {
        goal = target;
      }
    } else if (ally.home) {
      goal = { x: player.x + ally.home.x, y: player.y + ally.home.y };
      if (SimMath.hypot(goal.x - ally.x, goal.y - ally.y) < 1) {
        ally.home = null;
        goal = null;
      }
    }
    if (goal) {
      const dx = goal.x - ally.x;
      const dy = goal.y - ally.y;
      const d = SimMath.hypot(dx, dy) || 1;
      const step = Math.min(d, o.speed * (fromHero > LEASH ? 1.5 : 1) * dt);
      ally.x += (dx / d) * step;
      ally.y += (dy / d) * step;
      face(ally, dx, dy);
      anim = look.run;
      // Its run by the floor it covers, as the hero's (Game.ts), so its feet keep to the ground.
      ally.stride += runFrames((dx / d) * step, (dy / d) * step, 1, look.stride);
    }
    const n = anim.framesPerDirection;
    frame = anim === look.run ? Math.floor(ally.stride) % n : Math.floor(ally.animTime * (anim.fps ?? IDLE_FPS)) % n;
  }

  draw(ally, anim, frame);
}

/** A random spot round the hero (from her) between ALLY_HEEL and ALLY_FOLLOW off, where an ally stands. */
export function allySpot() {
  const angle = simRandom() * Math.PI * 2;
  const r = ALLY_HEEL + simRandom() * (ALLY_FOLLOW - ALLY_HEEL);
  return { x: SimMath.cos(angle) * r, y: SimMath.sin(angle) * r };
}

function draw(ally: Ally, anim: Anim, frame: number) {
  const { sprite } = ally;
  sprite.texture = anim.frames[facing(anim, ally.facingX, ally.facingY)][frame];
  sprite.anchor.set(anim.anchorX, anim.anchorY);
  sprite.position.set(ally.x, ally.y);
  sprite.zIndex = ally.y;
  // VIDEO OPTIONS' SUMMONS (HOR-8666): the page's setting, drawn each frame, never the world's.
  sprite.alpha = summonOpacity();
}

/** Its current target while it's still worth chasing, else the monster nearest it within reach of the hero. */
function pickTarget(world: World, ally: Ally, fromHero: number) {
  if (fromHero > LEASH) return null;
  const { player } = world;
  const near = (e: Enemy) => SimMath.hypot(e.x - player.x, e.y - player.y) < LEASH;
  if (ally.target && isTarget(ally.target) && near(ally.target)) return ally.target;
  const [found] = nearestEnemies(world, 1, LEASH, ally);
  return found && near(found) ? found : null;
}

/** An ally's own choice among the monsters near her (AllyOptions.pick). */
function pickOwn(world: World, fromHero: number, pick: NonNullable<AllyOptions['pick']>) {
  if (fromHero > LEASH) return null;
  const { player } = world;
  return pick(world, enemiesWithin(world, player.x, player.y, LEASH).filter(isTarget));
}

function face(ally: Ally, dx: number, dy: number) {
  const d = SimMath.hypot(dx, dy) || 1;
  ally.facingX = dx / d;
  ally.facingY = dy / d;
}

export interface LureOptions {
  look: Anim | null;
  /**
   * The hero's own idle in the layers she wears now, asked each frame, drawn in `look`'s place: a double of her (the
   * Decoy, HOR-6149). Asked afresh so a swap or a re-dress while it stands shows her new look, never the layers gear.ts
   * freed (keepOnly).
   */
  worn?: () => HeroAnim | null;
  /** Seconds it stands there. */
  duration: number;
  /** Monsters this close turn from the hero to it. */
  radius: number;
  alpha?: number;
  tint?: number;
  /** Its life (HOR-5200): monsters go for it and strike it, and it's gone when it's spent. Unset, they never do. */
  life?: number;
}

/** Each world's standing doubles of the hero, each dressed again at once by redressDoubles. Drawing only. */
const doubles = new WeakMap<World, Set<() => void>>();

/**
 * Dresses every double of the hero standing in `world` in her look now (HOR-8066), the moment it changes: the game sets
 * her new look and frees the old one's layers (gear.ts keepOnly) between frames, and a double that waited for its own
 * tick (in the game's update) drew the freed layers first. A weapon swap with Decoys out failed that frame's draw (a
 * flicker of the whole screen), and every frame while the game was paused. Moves nothing the run plays.
 */
export function redressDoubles(world: World | undefined) {
  if (world) for (const redress of doubles.get(world) ?? []) redress();
}

/**
 * A stand-in at (x, y) that monsters near it go after instead of the hero, for `duration`. Bosses aren't fooled.
 * enemies.ts walks every monster at the hero; each frame after that, a lured one's step is turned toward the lure.
 */
export function spawnLure(world: World, x: number, y: number, o: LureOptions) {
  const first = o.worn?.() ?? null;
  const double = first ? new HeroView() : null;
  // The double fades as one picture, as the plain sheet did: its layers' own alpha would show her bow through her torso.
  const fade = double ? wholeFade(o.alpha ?? 1) : null;
  const sprite = double ?? (o.look ? new Sprite(o.look.frames[0][0]) : null);
  if (double && first) {
    double.show(first, 0, 0);
    if (fade) {
      double.filters = [fade];
      // A container's destroy leaves its filters: the fade goes with the double, however it ends (its time, its life,
      // or the run's layer torn down).
      double.once('destroyed', () => fade.destroy());
    } else double.alpha = o.alpha ?? 1;
  } else if (sprite instanceof Sprite && o.look) {
    sprite.anchor.set(o.look.anchorX, o.look.anchorY);
    sprite.tint = o.tint ?? 0xffffff;
    sprite.alpha = o.alpha ?? 1;
  }
  if (sprite) {
    sprite.position.set(x, y);
    sprite.zIndex = y;
    world.layer.addChild(sprite);
  }
  // Where the double faces and which frame it shows, kept for redressDoubles.
  let shown = { d: 0, frame: 0 };
  const dress = (worn: HeroAnim | null | undefined) => {
    if (!double) return;
    // Her own idle in the layers she wears now; hidden any frame her look has no idle.
    double.visible = !!worn;
    if (worn) double.show(worn, shown.d % worn.directions, shown.frame % worn.framesPerDirection);
  };
  if (double) {
    let set = doubles.get(world);
    if (!set) doubles.set(world, (set = new Set()));
    const redress = () => !double.destroyed && dress(o.worn?.());
    set.add(redress);
    double.once('destroyed', () => set.delete(redress));
  }
  let age = 0;
  let life = o.life ?? Infinity;
  // The auras from her side on it (HOR-6150), as on her other summons (minions.ts, HOR-3581): D2 1.14d's party auras
  // reach every unit allied to their bearer, the Decoy too. Defiance hardens it, Thorns sends a striker's blow back and
  // Prayer heals it; it never attacks, so Fanaticism has nothing to hasten.
  let lifted: Partial<Record<string, number>> = {};
  const body =
    o.life === undefined
      ? null
      : standBody(world, { x, y }, 12, 'lure', (w, amount, physical, _element, by, kind) => {
          const taken = defiedBlow(lifted, amount, physical);
          if (taken <= 0) return;
          life -= taken;
          thornsOnStruck(w, lifted, taken, by, kind);
        });
  everyFrame(world, (dt) => {
    if (sprite?.destroyed) {
      if (body) dropBody(world, body);
      return false;
    }
    age += dt;
    if (age >= o.duration || life <= 0) {
      sprite?.destroy();
      if (body) dropBody(world, body);
      return false;
    }
    // Only once it's still standing: a blow that took it to 0 isn't healed back (minions.ts falls before it's lifted).
    const auras = summonAuras();
    if (body && auras) {
      lifted = auras.at(world, { x, y });
      const prayer = lifted.prayer ?? 0;
      if (prayer > 0) life = Math.min(o.life!, life + auras.prayer(prayer) * dt);
    }
    let toward: Enemy | null = null;
    world.grid.query(x, y, o.radius + MAX_RADIUS, (e) => {
      // Only monsters walking at the hero are fooled; one mid-swing, holding its distance or backing off isn't.
      if (e.dead || e.heading || e.anim || e.retiring || (e.rank !== 'normal' && e.rank !== 'champion')) return;
      if (e.type.behaviour !== 'melee' && e.type.behaviour !== 'hawk') return;
      if (SimMath.hypot(e.x - x, e.y - y) > o.radius) return;
      pull(world, e, x, y, dt);
      toward ??= e;
    });
    const target = toward as Enemy | null;
    // Fades in and out like D2's Decoy flickering into being.
    // VIDEO OPTIONS' SUMMONS fades it with her other summons (HOR-8666).
    const alpha = (o.alpha ?? 1) * Math.min(1, age / 0.25, (o.duration - age) / 0.4) * summonOpacity();
    const worn = double ? o.worn?.() : null;
    if (double) {
      // Facing what it holds, at her idle's pace (heroView.ts heroFps).
      if (worn) shown = { d: target ? d2Direction(target.x - x, target.y - y, worn.directions) : 0, frame: Math.floor(age * heroFps(worn, true)) };
      dress(worn);
      if (fade) fade.alpha = alpha;
      else double.alpha = alpha;
    } else if (sprite instanceof Sprite && o.look) {
      const anim = o.look;
      const d = target ? facing(anim, target.x - x, target.y - y) : 0;
      sprite.texture = animFrame(anim, d, age, anim.fps ?? IDLE_FPS);
      sprite.alpha = alpha;
    }
    return true;
  });
}

/** A filter fading a layered double as one picture, or null where filters can't be made (no canvas: the Node harness). */
function wholeFade(alpha: number): AlphaFilter | null {
  try {
    return new AlphaFilter({ alpha });
  } catch {
    return null;
  }
}

/** Undoes this frame's step toward the hero and takes it toward (x, y) instead, facing that way. */
function pull(world: World, e: Enemy, x: number, y: number, dt: number) {
  const { player } = world;
  const step = e.speed * chillPace(e) * dt;
  const hx = player.x - e.x;
  const hy = player.y - e.y;
  const hd = SimMath.hypot(hx, hy) || 1;
  e.x -= (hx / hd) * step;
  e.y -= (hy / hd) * step;
  const lx = x - e.x;
  const ly = y - e.y;
  const ld = SimMath.hypot(lx, ly) || 1;
  if (ld > e.radius + LURE_HOLD) {
    e.x += (lx / ld) * step;
    e.y += (ly / ld) * step;
  }
  const walk = e.anims?.WL;
  if (walk) {
    e.direction = d2Direction(lx, ly, walk.directions);
    // Its walk's frames went on with the step it took toward the hero (enemies.ts walk counts animTime in frames).
    e.sprite.texture = animFrame(walk, e.direction, e.animTime, 1);
  }
  e.sprite.position.set(e.x, e.y);
  e.sprite.zIndex = e.y;
}
