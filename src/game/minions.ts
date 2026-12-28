// Summons that fight beside the hero: the Necromancer's skeletons, mages, golems and revives, and whatever another
// class raises. A class spawns them with spawnMinion() and runs updateMinions() from its ClassDef.update; gearSkills.ts
// runs it too every frame, so what another class's gear raised fights on once the gear's off (HOR-7679). They keep
// close to the hero, pick fights with the monsters near him, body-block the horde, are gone for and struck by it as she
// is (each a body of its own, summonBodies.ts, HOR-5200), and play their D2 animations throughout: S1 rising, NU idle, WL walking, A1 attacking, DT dying (classes.json units,
// loaded with the skill that raises them into Art.summons, classes/art.ts; revived monsters bring their own).
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { Sprite } from 'pixi.js';
import { play } from './audio.ts';
import { damageEnemy, dealAs, isImmune, isTarget, physicalTaken, power } from './combat.ts';
import { spiritThorns, summonAuras, summonWolverine } from './summonAuras.ts';
import { MAX_RADIUS, VIEW_WIDTH } from './config.ts';
import { bodyZ } from './effects.ts';
import { runFrames } from './heroView.ts';
import { animFrame, d2Direction, walkRate, type Anim, type AnimSet } from './sprites.ts';
import { dropBody, standBody, summonClimb } from './summonBodies.ts';
import type { Blow, Element, Enemy, Player, World } from './types.ts';
import { summonOpacity } from './unitFade.ts';

// D2 plays each unit's mode at its animdata.d2 rate (Anim.fps: a skeleton's idle at 12.5, a Clay Golem's at 3.9); these
// stand in for an extract without it. The walk goes by the floor covered, as the monsters' does (sprites.ts walkRate).
const D2_FPS = 25;
const WALK_FPS = 14;
const IDLE_FPS = 10;
const DEATH_FPS = 20;
const rate = (anim: Anim | undefined, fallback: number) => anim?.fps ?? fallback;
const CORPSE_LINGER = 1;
const CORPSE_FADE = 0.5;
// The attack lands this far into its swing.
const IMPACT = 0.5;
const HIT_FLASH = 0.08;
// They look for fights this far from themselves, but no farther than LEASH from the hero.
const AGGRO = 260;
const LEASH = 380;
const RETARGET = 0.25;
// Past CATCH_UP from the hero they hurry; past PET_WARP they appear at her side, as D2's summons do.
const CATCH_UP = 220;

// Where they stand with nothing to fight (HOR-8959). Their places spread over a disc from PACK_INNER out, its room
// PACK_ROOM a summon (about three times a revived monster's footprint: a loose crowd, not a wall round her), to
// PACK_SPREAD_TOP, which keeps the whole pack on the screen.
const PACK_INNER = 46;
const PACK_ROOM = 22;
const PACK_SPREAD_TOP = 250;
// The disc is flattened down the screen, as the floor is: a ring of places 0.6 as deep as it's wide.
const PACK_FLAT = 0.6;
// This near its place, it's there.
const AT_PLACE = 12;
// How much farther than the places' disc a summon at rest may be left before it walks back. D2 1.14d's pets idle while
// within 7 subtiles of their owner and half a subtile more for each pet she has, 36 at most, standing where they
// stopped rather than shuffling to a spot; ours walk to a place once left, so their reach is the disc and this slack.
const PACK_SLACK = 40;
// A summon walking to its place that gains less than this share of its step for STALL_TIME is held off it by the pack.
const STALL_HEADWAY = 0.25;
const STALL_TIME = 0.3;
// The R2 sequence's two steps (the plastic number's inverse and its square): places spread evenly over the disc for
// any run of consecutive slots, as the golden angle alone did over twelve rings.
const R2_A = 0.7548776662466927;
const R2_B = 0.5698402909980532;

/** How far out the places of a `pack` of summons standing round her spread (HOR-8959): wider as the pack grows. */
export const packSpread = (pack: number) => Math.min(PACK_INNER + PACK_ROOM * Math.sqrt(Math.max(1, pack)), PACK_SPREAD_TOP);

/**
 * How far from her a summon of a `pack` with nothing to fight may stand still (HOR-8959): past it, it walks back to
 * its place. It grows with the pack, as D2 1.14d's pets' does, to a top that keeps them on the screen.
 */
export const packReach = (pack: number) => packSpread(pack) + PACK_SLACK;

/**
 * Past this far from the hero a summon, her mercenary (merc.ts) or an ally (companions.ts) is at her side again, as
 * D2's pets are once they fall off their owner's screen (HOR-8323): half the view's width (D2's 800-wide screen,
 * VIEW_WIDTH) and a body (MAX_RADIUS), so it's off the screen before it moves. It was 900 for summons and the mercenary
 * and 640 for allies, a screen and more behind her: they trailed after a Teleport or a fast hero for seconds. One
 * distance for every pet and every device (not the run's own view, World.view), so a replay agrees.
 */
export const PET_WARP = VIEW_WIDTH / 2 + MAX_RADIUS;

type Mode = 'S1' | 'NU' | 'WL' | 'A1' | 'DT';

export interface MinionDef {
  /** Groups minions for caps and lookups ('skeleton', 'mage', 'golem', 'revive'). */
  group: string;
  /**
   * The damage meter's source for what it deals, where its group's several kinds read apart (HOR-8543: a golem's is its
   * skill's id, so a Fire Golem's blows read Fire Golem, not the first golem the build holds). Its group where unset.
   */
  meter?: string;
  /**
   * The skill modifier option it was raised under (HOR-2581), null for none: what it does is fixed as it rises, so one
   * raised under another than the skill has on now is sent back for the next cast to raise anew (retireStale).
   */
  mod?: string | null;
  /** Raised by a gear's charge or proc (gearSkills.ts), not the hero's own skill (HOR-3341). */
  gear?: boolean;
  /** Its D2 animations (NU, WL, A1, S1, DT); missing modes fall back to walking or standing. Null draws a placeholder. */
  anims: AnimSet | null;
  life: number;
  speed: number;
  radius: number;
  /** Damage per hit; a ranged minion's `strike` passes it on to its missile. */
  damage: number;
  /** Seconds between attacks. */
  attackRate: number;
  /** How close it gets before it swings, or how far it shoots from. */
  reach: number;
  /** What its attack does when it lands; defaults to a melee hit for its damage. */
  strike?: (world: World, m: Minion, target: Enemy) => void;
  /**
   * What its blow and its aura deal as (monstats' attack, missiles.txt's element): physical by default. A monster
   * immune to it is passed by (pickTarget) and shrugs it off (HOR-449, HOR-1029).
   */
  element?: Element;
  /** Its damage holds Heart of Wolverine's already (a Druid's beast, druid.ts beastHit), so wolverineBlow adds none (HOR-6161). */
  wolverine?: boolean;
  /**
   * What it does with a blow landing on it (HOR-5200), after Defiance: returns what of `damage` its life takes (the
   * Necromancer's Summon Resist), and may answer `by` (Iron Maiden, the Iron Golem's Thorns). Its life takes all of it by
   * default.
   */
  struck?: (world: World, m: Minion, damage: number, element: Element | null, by: Enemy | null, kind: Blow['kind'] | null) => number;
  /**
   * Its life is a monster's of this run (a revived or converted one), which the Terror tier has grown already: none of
   * the tier's climb on a summon's (summonBodies.ts summonClimb).
   */
  ownLife?: boolean;
  /** Runs every frame it stands and fights (a golem's aura). */
  aura?: (world: World, m: Minion, dt: number) => void;
  /** Seconds it lasts; forever by default. */
  lifetime?: number;
  /** Attacks it has before it leaves, its last played out (D2's Raven: skills.txt ln56); unlimited by default. */
  hits?: number;
  /** Goes for the act boss whenever it's near the hero, rather than the nearest of the horde (the Necromancer's dead). */
  bossFirst?: boolean;
  /** Picks its own fight instead of the nearest (a skill modifier's Stalker, HOR-2581): null for none. */
  pick?: (world: World, m: Minion) => Enemy | null;
  /** What it does as it's slain (a skill modifier's Martyr, HOR-2581); not as its time runs out. */
  onDeath?: (world: World, m: Minion) => void;
  tint?: number;
  /** How solid it draws at full SUMMONS (a Shadow's smoky 0.85), 1 by default; the slider fades it on top (HOR-8666). */
  alpha?: number;
  scale?: number;
  /** Audio key prefix of its `.attack`, `.hit`, `.death` and `.spawn` (its classes.json unit: skeleton, clayGolem). */
  sound?: string;
  /**
   * The D2 velocity its walk plays its rate at (monstats Velocity), for a monster's sheets (a revived or converted one);
   * a summon's own come in its classes.json sheet (Anim.velocity).
   */
  velocity?: number;
  /** A hero's run drawn as its walk (the Assassin's shadow): how far its planted foot slides a frame (heroView.ts RUN_STRIDE). */
  stride?: number;
  /**
   * Walks through the hero, not around her (the Assassin's shadow, HOR-2964). Raised behind her, it walked into her
   * back on its way to what she faced and stood there, held off her as the raised dead are (spread): with her standing
   * at an act boss, it never struck him.
   */
  passesHero?: boolean;
}

export interface Minion {
  def: MinionDef;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  damage: number;
  speed: number;
  /** Seconds it has left; Infinity for good. */
  left: number;
  /** Attacks it has left (MinionDef.hits); Infinity for good. */
  hitsLeft: number;
  target: Enemy | null;
  retarget: number;
  attackCooldown: number;
  struck: boolean;
  hitFlash: number;
  /** What its life is grown by on this Terror tier (summonBodies.ts summonClimb, HOR-5200): 1 below tier 2 or with its own. */
  climb: number;
  /** Its body, which monsters go for and their blows land on (summonBodies.ts); null once it falls. */
  body: Player | null;
  mode: Mode;
  modeTime: number;
  /** How far into its walk cycle it is, in frames: it moves on with the floor covered (step). */
  walkFrames: number;
  /** Where it faces; each sheet picks its own D2 direction from it (a raven's walk has 16, its peck 8). */
  facingX: number;
  facingY: number;
  /** Where it stands around the hero when there's nothing to fight. */
  slot: number;
  /**
   * Walking to its place with nothing to fight, how far it was from it last frame, and how long it has gone without
   * closing on it, held back by the pack (spread): near enough the hero, it stops where it is (HOR-8959).
   */
  spotGap: number;
  stalled: number;
  /** Per-minion clock for auras and such. */
  timer: number;
  /** The auras lifting it now, by the sources whose reach it stands in (classes/paladin.ts liftsAt, HOR-3581). */
  auras: Partial<Record<string, number>>;
  dying: boolean;
  dead: boolean;
  sprite: Sprite;
}

const worlds = new WeakMap<World, Minion[]>();
/**
 * Each world's next slot (Minion.slot): its own, so a run's minions stand where they would on a fresh page whatever ran
 * before it on this one (HOR-7086: a replay starts on a fresh page).
 */
const slots = new WeakMap<World, number>();

function nextSlot(world: World) {
  const slot = slots.get(world) ?? 0;
  slots.set(world, slot + 1);
  return slot;
}

function all(world: World) {
  let list = worlds.get(world);
  if (!list) worlds.set(world, (list = []));
  return list;
}

/** The living minions, of one group or all of them; with `dying`, those falling too (still on the field). */
export function minionsOf(world: World, group?: string, dying = false) {
  return all(world).filter((m) => (dying || !m.dying) && (!group || m.def.group === group));
}

/**
 * How many living minions of `groups` stand (HOR-6746: AUTO SWAP's summons, Game.ts autoSwapTurn). Read alone: it never
 * makes the world's list, so a page that reads it plays on as one that doesn't.
 */
export function minionsStanding(world: World, groups: readonly string[]) {
  let n = 0;
  for (const m of worlds.get(world) ?? []) if (!m.dying && groups.includes(m.def.group)) n++;
  return n;
}

/** How many of the hero's minions stand, of any group (HOR-9432: the training ground's kept result). Read alone, as minionsStanding. */
export function minionsUp(world: World) {
  let n = 0;
  for (const m of worlds.get(world) ?? []) if (!m.dying) n++;
  return n;
}

/** Raises a minion at (x, y); it plays its rising animation (S1) first when it has one. */
export function spawnMinion(world: World, def: MinionDef, x: number, y: number) {
  const pose = def.anims?.S1 ?? def.anims?.NU ?? def.anims?.WL ?? null;
  const sprite = new Sprite(pose ? pose.frames[0][0] : world.art.projectiles.default);
  if (pose) sprite.anchor.set(pose.anchorX, pose.anchorY);
  else {
    sprite.anchor.set(0.5);
    sprite.scale.set(def.radius / 4);
  }
  if (pose && def.scale) sprite.scale.set(def.scale);
  sprite.tint = def.tint ?? 0xffffff;
  sprite.position.set(x, y);
  sprite.zIndex = y;
  world.layer.addChild(sprite);
  const toPlayer = { x: world.player.x - x, y: world.player.y - y };
  const climb = def.ownLife ? 1 : summonClimb(world);
  const minion: Minion = {
    def,
    x,
    y,
    life: def.life * climb,
    maxLife: def.life * climb,
    damage: def.damage,
    speed: def.speed,
    left: def.lifetime ?? Infinity,
    hitsLeft: def.hits ?? Infinity,
    target: null,
    retarget: 0,
    attackCooldown: 0,
    struck: false,
    hitFlash: 0,
    climb,
    body: null,
    mode: def.anims?.S1 ? 'S1' : 'NU',
    modeTime: 0,
    walkFrames: 0,
    facingX: toPlayer.x,
    facingY: toPlayer.y,
    slot: nextSlot(world),
    spotGap: Infinity,
    stalled: 0,
    timer: 0,
    auras: {},
    dying: false,
    dead: false,
    sprite,
  };
  minion.body = standBody(world, minion, def.radius, def.sound ?? def.group, (w, amount, physical, element, by, kind) => struck(w, minion, amount, physical, element, by, kind));
  all(world).push(minion);
  if (def.sound) play(`${def.sound}.spawn`, { at: minion });
  return minion;
}

/**
 * Brings a minion's stats up to date (a skill or mastery level gained) without healing what it has lost; its life takes
 * the tier's climb it rose with (Minion.climb).
 */
export function refreshMinion(m: Minion, stats: { life: number; damage: number; speed?: number }) {
  const life = stats.life * m.climb;
  if (life !== m.maxLife) {
    m.life = Math.max(1, (m.life / m.maxLife) * life);
    m.maxLife = life;
  }
  m.damage = stats.damage;
  if (stats.speed !== undefined) m.speed = stats.speed;
}

/**
 * Sends back the minions of `group` raised under another skill modifier option than `mod` (HOR-2581, MinionDef.mod),
 * with no death of theirs to answer (no Martyr's burst): a change in the skill window reaches what's already standing
 * as the next cast raises them under the option on now. Returns how many went.
 */
export function retireStale(world: World, group: string, mod: string | null | undefined) {
  const stale = minionsOf(world, group).filter((m) => (m.def.mod ?? null) !== (mod ?? null));
  for (const m of stale) killMinion(m);
  return stale.length;
}

/** Ends a minion now, playing its death. */
export function killMinion(m: Minion) {
  if (m.dying) return;
  m.dying = true;
  m.target = null;
  setMode(m, 'DT');
  if (m.def.sound) play(`${m.def.sound}.death`, { at: m });
}

/**
 * Takes a minion off the field at once, with no death of its own (Conversion's turned monster turning back): no sprite,
 * and no body for monsters to go for (HOR-5729: a converted one let go this way stayed an unseen target).
 */
export function dismissMinion(world: World, m: Minion) {
  m.dead = true;
  m.sprite.destroy();
  if (m.body) dropBody(world, m.body);
  m.body = null;
}

/** The world time updateMinions last ran at, per run. */
const ticked = new WeakMap<World, number>();

/**
 * Moves, fights and buries every minion. Several callers may run it in a frame (a class's update, and gear's skills of
 * other classes, gearSkills.ts); only the first does anything.
 */
export function updateMinions(world: World, dt: number) {
  if (ticked.get(world) === world.time) return;
  ticked.set(world, world.time);
  const list = all(world);
  const { source, ally } = world;
  // The pack standing round her: how far apart they stand and how far off she may leave them (packReach).
  let pack = 0;
  for (const m of list) if (!m.dead && !m.dying) pack++;
  // What they deal is theirs, not the hero's (World.ally): what they kill doesn't fire her gear's kill events.
  world.ally = true;
  for (const m of list) {
    if (m.dead) continue;
    // What it deals is its own, for the balance probe: a skeleton's, a golem's, a raven's.
    world.source = m.def.meter ?? m.def.group;
    m.modeTime += dt;
    m.hitFlash = Math.max(0, m.hitFlash - dt);
    if (m.dying) {
      // Fallen, it's no more a body to go for.
      if (m.body) dropBody(world, m.body);
      m.body = null;
      dyingFrame(m);
      continue;
    }
    m.left -= dt;
    if (m.left <= 0 || m.life <= 0) {
      if (m.life <= 0) m.def.onDeath?.(world, m);
      killMinion(m);
      continue;
    }
    // Rising out of the ground: nothing else until it's up.
    if (m.mode === 'S1' && m.modeTime < duration(m.def.anims?.S1, rate(m.def.anims?.S1, D2_FPS))) {
      draw(m, m.def.anims?.S1, rate(m.def.anims?.S1, D2_FPS), false);
      m.sprite.alpha = (m.def.alpha ?? 1) * summonOpacity();
      continue;
    }
    if (m.mode === 'S1') setMode(m, 'NU');
    lifted(world, m, dt);
    act(world, m, dt, pack);
    crowd(world, m);
    spread(world, m, list);
    if (m.body) {
      m.body.x = m.x;
      m.body.y = m.y;
      m.body.life = m.life;
      m.body.maxLife = m.maxLife;
    }
    if (m.def.aura) dealAs(world, elementOf(m), () => m.def.aura!(world, m, dt));
    show(m);
  }
  world.source = source;
  world.ally = ally;
  let kept = 0;
  for (const m of list) if (!m.dead) list[kept++] = m;
  list.length = kept;
}

/**
 * What a summon deals is its element (MinionDef.element), physical by default, as D2's: the monster's resistance to it
 * takes its share, Amplify Damage and Decrepify lower a physical one, and an immune shrugs it off (combat.ts resistance,
 * HOR-449). A blow of its own (MinionDef.strike) took every hit whole until HOR-1029.
 */
const elementOf = (m: Minion): Element => m.def.element ?? 'physical';

// ——— Auras from her side (HOR-3581) ———
// D2's party auras lift every unit allied to their bearer within reach, a summon counted as its owner: her mercenary's
// Prayer heals her skeletons, his Defiance hardens them. Each summon takes the auras whose D2 radius it stands in
// (classes/paladin.ts liftsAt, summonAuras.ts), the strongest of each, read every frame as it and their bearer move. What
// each does here:
//  - Defiance: a physical blow on it, less by the Damage Reduced it gives her (D2's +% Defense on the summon).
//  - Prayer: its life a second, as much as it heals her (D2's hitpoints on each unit alike).
//  - Thorns: a monster that hurts it in melee takes back its share of the blow, at her physical power, as his Thorns
//    on her does.
//  - Fanaticism: its attacks come that much faster (D2's attackrate on the party).
// Might's, Concentration's and Fanaticism's +% damage reach it through her power already: what a summon deals is her
// power times its own (necromancer.ts skeletonHit, druid.ts beastHit), read as she raises it and at every cast after,
// and she stands in her mercenary's reach whenever it does. Blessed Aim's is D2's Attack Rating, and a summon's every
// blow lands here. The resist auras, Salvation and Cleansing are left out: a summon's resistances are its own.

/**
 * Runs a summon's blow `run` with her gear's Heart of Wolverine on it (HOR-6161, summonAuras.ts summonWolverine), as
 * D2's Wolverine Aura lifts allied monsters: its +% damage on each physical hit the blow lands (World.summonPhysical,
 * combat.ts damageEnemy; strikes.ts strike puts it on before Crushing Blow's share), as its damagepercent is Enhanced
 * Damage; a fire, cold, lightning, poison or magic hit takes none. Her minions' blows and her allies' (companions.ts:
 * the Valkyrie's) take it; one whose damage holds it already (`holds`: MinionDef.wolverine, a Druid's beast, druid.ts
 * beastHit) takes none.
 */
export function wolverineBlow(world: World, run: () => void, holds = false) {
  const boost = holds ? 0 : summonWolverine(world);
  if (boost <= 0) return run();
  const was = world.summonPhysical;
  world.summonPhysical = boost;
  try {
    run();
  } finally {
    world.summonPhysical = was;
  }
}

/** The auras on it now, and Prayer's heal. */
function lifted(world: World, m: Minion, dt: number) {
  const auras = summonAuras();
  m.auras = auras?.at(world, m) ?? {};
  const prayer = m.auras.prayer ?? 0;
  if (auras && prayer > 0) m.life = Math.min(m.maxLife, m.life + auras.prayer(prayer) * dt);
}

/**
 * Picks a fight near the hero and moves or attacks; with nothing to fight, stands near her, one of a `pack` of her
 * summons standing.
 */
function act(world: World, m: Minion, dt: number, pack: number) {
  const { player } = world;
  m.attackCooldown -= dt;
  m.timer += dt;

  if (SimMath.hypot(player.x - m.x, player.y - m.y) > PET_WARP) {
    const spot = slotPoint(world, m, pack);
    m.x = spot.x;
    m.y = spot.y;
    m.target = null;
  }

  // An attack in progress plays out; it lands halfway through the swing.
  if (m.mode === 'A1') {
    const swing = attackTime(m);
    if (!m.struck && m.modeTime >= swing * IMPACT) {
      m.struck = true;
      const t = m.target;
      if (t && !t.dead) {
        dealAs(world, elementOf(m), () => wolverineBlow(world, () => (m.def.strike ? m.def.strike(world, m, t) : damageEnemy(world, t, m.damage)), m.def.wolverine));
        if (m.def.sound) play(`${m.def.sound}.attack`, { at: m });
        m.hitsLeft--;
      }
    }
    if (m.modeTime < swing) return;
    if (m.hitsLeft <= 0) {
      killMinion(m);
      return;
    }
    setMode(m, 'NU');
  }

  m.retarget -= dt;
  if (!valid(world, m.target) || m.retarget <= 0) {
    m.retarget = RETARGET;
    m.target = pickTarget(world, m);
  }

  const t = m.target;
  if (t) {
    // Off to a fight: no walk to its place under way.
    settle(m);
    const dx = t.x - m.x;
    const dy = t.y - m.y;
    const d = SimMath.hypot(dx, dy) || 1;
    face(m, dx, dy);
    if (d <= m.def.reach + t.radius + m.def.radius) {
      if (m.attackCooldown <= 0) {
        m.attackCooldown = attackRate(m);
        m.struck = false;
        setMode(m, 'A1');
      } else if (m.mode !== 'NU') {
        setMode(m, 'NU');
      }
      return;
    }
    step(m, dx / d, dy / d, m.speed * (SimMath.hypot(player.x - m.x, player.y - m.y) > CATCH_UP ? 1.5 : 1), dt);
    return;
  }

  // Nothing to fight (HOR-8959). Standing near enough her, it stays standing, as D2 1.14d's pets idle within their
  // reach of their owner; only once she has left it farther does it walk, to its place round her. One standing on her
  // (inside the places' inner ring, flattened as they are, by more than AT_PLACE) walks off her to its place, so the
  // pack never hides her: D2's pet standing where its owner stands steps away from her once it touches another.
  const onHer = SimMath.hypot(player.x - m.x, (player.y - m.y) / PACK_FLAT) < PACK_INNER - AT_PLACE;
  const near = SimMath.hypot(player.x - m.x, player.y - m.y) <= packReach(pack);
  if (m.mode === 'NU' && near && !onHer) return settle(m);
  const spot = slotPoint(world, m, pack);
  const dx = spot.x - m.x;
  const dy = spot.y - m.y;
  const d = SimMath.hypot(dx, dy);
  if (d < AT_PLACE) {
    setMode(m, 'NU');
    return settle(m);
  }
  const hurry = d > CATCH_UP ? 1.6 : d > 60 ? 1.15 : 0.8;
  const speed = Math.min(m.speed * hurry, d / dt);
  // Pushed back off the pack (spread) as fast as it walks, it would walk on the spot for good: near enough her, it
  // stops where it stands, as D2's pets step off one another and idle.
  if (near && !onHer && stalledOn(m, d, speed, dt)) {
    setMode(m, 'NU');
    return;
  }
  face(m, dx, dy);
  step(m, dx / d, dy / d, speed, dt);
}

/** At rest round her, or off to a fight: no walk to its place under way to judge. */
function settle(m: Minion) {
  m.spotGap = Infinity;
  m.stalled = 0;
}

/**
 * Whether it has walked STALL_TIME, `gap` from where it's going, gaining under STALL_HEADWAY of a frame's walk at `speed`:
 * held back by the pack (spread). Settles it once it has.
 */
function stalledOn(m: Minion, gap: number, speed: number, dt: number) {
  m.stalled = m.spotGap - gap < speed * dt * STALL_HEADWAY ? m.stalled + dt : 0;
  m.spotGap = gap;
  if (m.stalled < STALL_TIME) return false;
  settle(m);
  return true;
}

function step(m: Minion, nx: number, ny: number, speed: number, dt: number) {
  if (m.mode !== 'WL') setMode(m, 'WL');
  m.x += nx * speed * dt;
  m.y += ny * speed * dt;
  const walk = m.def.anims?.WL ?? m.def.anims?.NU;
  if (!walk) return;
  m.walkFrames += m.def.stride ? runFrames(nx * speed, ny * speed, dt, m.def.stride) : dt * walkRate(walk, nx * speed, ny * speed, m.def.velocity, WALK_FPS);
}

/**
 * Monsters overlapping it get shoved back: summons hold the line. What hurts it is what goes for it (HOR-5200,
 * struck); till then the crowd pressed on it took a third of its blows off it every 0.8 s, and nothing went for it.
 */
function crowd(world: World, m: Minion) {
  world.grid.query(m.x, m.y, m.def.radius + MAX_RADIUS, (e) => {
    if (e.dead || e.rank === 'breakable') return;
    const ox = e.x - m.x;
    const oy = e.y - m.y;
    const min = m.def.radius + e.radius;
    const d2 = ox * ox + oy * oy;
    // Act bosses shove through anything.
    if (d2 >= min * min || e.rank === 'actBoss' || d2 === 0) return;
    const d = Math.sqrt(d2);
    const push = (min - d) / d;
    e.x += ox * push * 0.7;
    e.y += oy * push * 0.7;
    m.x -= ox * push * 0.15;
    m.y -= oy * push * 0.15;
  });
}

/**
 * A monster's blow or missile landing on it (HOR-5200, summonBodies.ts), with the hero in world.player: a physical one
 * less under Defiance, what's left by its own rules (MinionDef.struck), and Thorns sends a melee striker its share back.
 * None of the difficulty's penalty to resistances, which is a hero's: a summon's are its own, as D2's monsters'.
 */
function struck(world: World, m: Minion, amount: number, physical: boolean, element: Element | null, by: Enemy | null, kind: Blow['kind'] | null) {
  if (m.dying || m.dead) return;
  let taken = defiedBlow(m.auras, amount, physical);
  if (m.def.struck) taken = m.def.struck(world, m, taken, element, by, kind);
  if (taken <= 0) return;
  m.life -= taken;
  if (m.body) m.body.life = m.life;
  m.hitFlash = HIT_FLASH;
  if (m.def.sound) play(`${m.def.sound}.hit`, { at: m });
  thornsOnStruck(world, m.auras, taken, by, kind);
}

/**
 * What's left of a blow of `amount` on one of her summons under the auras `lifted` (summonAuras at): a physical one
 * less by Defiance's Damage Reduced, points as the hero's, a percent of the blow capped as hers (combat.ts
 * physicalTaken). The Decoy's too (companions.ts spawnLure, HOR-6150).
 */
export function defiedBlow(lifted: Partial<Record<string, number>>, amount: number, physical: boolean) {
  const auras = summonAuras();
  return amount * (physical ? physicalTaken({ damageReduced: auras?.defiance(lifted.defiance ?? 0) ?? 0 }) : 1);
}

/**
 * Thorns on one of her summons under `lifted`, struck for `taken`: a melee striker `by` takes its share back, from a
 * Paladin's Thorns aura and from Spirit of Barbs (summonAuras.ts spiritThorns), whose D2 aura reaches allied monsters (HOR-6270).
 */
export function thornsOnStruck(world: World, lifted: Partial<Record<string, number>>, taken: number, by: Enemy | null, kind: Blow['kind'] | null) {
  if (!by || kind !== 'melee') return;
  const auras = summonAuras();
  const thorns = lifted.thorns ?? 0;
  if (auras && thorns > 0) thornsBack(world, by, taken * auras.thorns(thorns));
  if (!by.dead) spiritThorns()?.(world, by, taken);
}


/** Thorns on a summon: the monster whose blow hurt it takes back `back`, physical, as Thorns' own (HOR-3581). */
function thornsBack(world: World, e: Enemy, back: number) {
  const source = world.source;
  world.source = 'thorns';
  // Her power alone, not the synergy of whatever cast last (World.synergy).
  const strength = power({ player: world.player }, 'physical');
  dealAs(world, 'physical', () => {
    if (!e.dead) damageEnemy(world, e, back * strength);
  });
  world.source = source;
}

/** Keeps it off the hero and out of the other minions, so the raised dead stand around him rather than on him. */
function spread(world: World, m: Minion, list: Minion[]) {
  const { player } = world;
  const push = (x: number, y: number, min: number, share: number) => {
    const ox = m.x - x;
    const oy = m.y - y;
    const d2 = ox * ox + oy * oy;
    if (d2 >= min * min) return;
    if (d2 === 0) {
      m.x += simRandom() - 0.5;
      return;
    }
    const d = Math.sqrt(d2);
    m.x += (ox / d) * (min - d) * share;
    m.y += (oy / d) * (min - d) * share;
  };
  if (!m.def.passesHero) push(player.x, player.y, m.def.radius + player.radius + 4, 0.3);
  for (const o of list) if (o !== m && !o.dying && !o.dead) push(o.x, o.y, (m.def.radius + o.def.radius) * 0.8, 0.15);
}

/**
 * The nearest monster to fight, or the act boss first for those that go for it. Each passes by what is immune to its
 * element (HOR-449, HOR-1029), as the hero's skills aim past their immunes (combat.ts nearestEnemies, HOR-359).
 */
function pickTarget(world: World, m: Minion) {
  const { player } = world;
  if (m.def.pick) return m.def.pick(world, m);
  if (m.def.bossFirst && valid(world, world.actBoss)) return world.actBoss;
  let best: Enemy | null = null;
  let bestD = AGGRO * AGGRO;
  world.grid.query(m.x, m.y, AGGRO, (e) => {
    if (!isTarget(e) || isImmune(world, e, elementOf(m))) return;
    const d = (e.x - m.x) ** 2 + (e.y - m.y) ** 2;
    if (d >= bestD || (e.x - player.x) ** 2 + (e.y - player.y) ** 2 > LEASH * LEASH) return;
    best = e;
    bestD = d;
  });
  return best as Enemy | null;
}

function valid(world: World, e: Enemy | null): e is Enemy {
  const { player } = world;
  return !!e && isTarget(e) && (e.x - player.x) ** 2 + (e.y - player.y) ** 2 <= LEASH * LEASH;
}

/**
 * Its place in a loose crowd around the hero, one of a `pack` standing (HOR-8959): spread evenly over a disc that holds
 * the pack at the same room a summon however many stand, from 46 out (clear of her) to packSpread. The places came
 * from twelve rings 46 to 119 out whatever the pack, so past about thirty they overlapped, and each summon, pushed off
 * its own by its neighbours (spread), walked back at it every frame: its walk played on the spot. Each summon's place
 * keeps its own direction and share of the disc (Minion.slot, the R2 sequence: even at any count) as the pack grows.
 */
function slotPoint(world: World, m: Minion, pack: number) {
  const angle = 2 * Math.PI * frac(m.slot * R2_A);
  const r = PACK_INNER + (packSpread(pack) - PACK_INNER) * Math.sqrt(frac(m.slot * R2_B));
  return { x: world.player.x + SimMath.cos(angle) * r, y: world.player.y + SimMath.sin(angle) * r * PACK_FLAT };
}

const frac = (v: number) => v - Math.floor(v);

function face(m: Minion, dx: number, dy: number) {
  if (!dx && !dy) return;
  m.facingX = dx;
  m.facingY = dy;
}

function setMode(m: Minion, mode: Mode) {
  m.mode = mode;
  m.modeTime = 0;
}

/** Seconds between its attacks: its own, hastened by a Fanaticism on it (HOR-3581). */
const attackRate = (m: Minion) => m.def.attackRate / (summonAuras()?.haste(m.auras.fanaticism ?? 0) ?? 1);

function attackTime(m: Minion) {
  return Math.min(attackRate(m), duration(m.def.anims?.A1, rate(m.def.anims?.A1, D2_FPS)) || 0.5);
}

function duration(anim: Anim | undefined, fps: number) {
  return anim ? anim.framesPerDirection / fps : 0;
}

function show(m: Minion) {
  const anims = m.def.anims;
  if (m.mode === 'A1' && anims?.A1) draw(m, anims.A1, anims.A1.framesPerDirection / attackTime(m), false);
  else if (m.mode === 'WL' || m.mode === 'A1') draw(m, anims?.WL ?? anims?.NU, 1, true, m.walkFrames);
  else draw(m, anims?.NU ?? anims?.WL, anims?.NU ? rate(anims.NU, IDLE_FPS) : 0);
  m.sprite.position.set(m.x, m.y);
  m.sprite.zIndex = m.y;
  m.sprite.tint = m.hitFlash > 0 ? 0xff7070 : (m.def.tint ?? 0xffffff);
  // VIDEO OPTIONS' SUMMONS (HOR-8666): the page's setting, drawn each frame, never the world's.
  m.sprite.alpha = (m.def.alpha ?? 1) * summonOpacity();
}

function draw(m: Minion, anim: Anim | undefined, fps: number, loop = true, time = m.modeTime) {
  if (!anim) return;
  // One-direction sheets (a golem rising, a golem's death) face every way.
  const direction = d2Direction(m.facingX, m.facingY, anim.directions) % anim.directions;
  m.sprite.texture = animFrame(anim, direction, time, fps, loop);
  m.sprite.anchor.set(anim.anchorX, anim.anchorY);
  // Its own size, not the placeholder disc's radius-wide one it rose as before its art was in (HOR-6551).
  m.sprite.scale.set(m.def.scale ?? 1);
}

/** Its death animation, then a moment on the floor, then it fades. */
function dyingFrame(m: Minion) {
  const anim = m.def.anims?.DT;
  const played = duration(anim, rate(anim, DEATH_FPS));
  const fade = (m.modeTime - played - CORPSE_LINGER) / CORPSE_FADE;
  if (fade >= 1 || (!anim && m.modeTime > 0.3)) {
    m.dead = true;
    m.sprite.destroy();
    return;
  }
  draw(m, anim, rate(anim, DEATH_FPS), false);
  // Among the living while it falls, then on the floor under them, as monsters' bodies lie (effects.ts bodyZ).
  m.sprite.zIndex = m.modeTime >= played ? bodyZ(m.y) : m.y - 1;
  m.sprite.tint = m.def.tint ?? 0xffffff;
  m.sprite.alpha = (anim ? 1 - Math.max(0, fade) : 1 - m.modeTime / 0.3) * (m.def.alpha ?? 1) * summonOpacity();
}
