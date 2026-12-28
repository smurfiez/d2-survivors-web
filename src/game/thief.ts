// The treasure thief (HOR-2552): Diablo III's treasure goblin, kept simple. D2 has no treasure carrier; the user chose
// to add one. Now and then a run has one: at a random moment of a random act he appears at the screen's edge with his
// escape portal open far across the field, and weaves his way to it, a little faster than the hero walks. Caught, he
// pays on the spot in gold, in item rolls at a champion's draw with a large Magic Find boost (the loot model's own
// knob, HOR-993) and in Burning Essences of Terror (HOR-8313); escaped, "The thief got away." Nothing goes back to town.
//
// The roll is the run's (RunCounters.thief), made as it first plays, so Save and Exit and CONTINUE can't farm him: the
// saved run carries it, and once he has come it says so (runSave.ts capture). Its chance grows with each run that had
// none and resets when one does (Save.thiefDry), so he averages about one in ten runs and keeps to no schedule.
//
// He runs his own course: the field's monster loop leaves him to this module (enemies.ts updateEnemies), so no skill,
// stun, freeze or shove stops him for longer than a stumble. Anything that moved him off his course since the last frame
// (a class's stun or freeze holding him where he stood, a knockback) becomes a stumble and he takes up his course again;
// a slow or a chill works at half strength. No hit takes more than THIEF_HIT_CAP of his life (combat.ts damageEnemy),
// nor a second of poison or bleeding (afflictions.ts, strikes.ts), so every class gets a real chase.
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { chillPace } from './chill.ts';
import { ColorMatrixFilter, Graphics, Sprite, type Filter } from 'pixi.js';
import { play } from './audio.ts';
import { BASE_SPEED } from './config.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { flash } from './effects.ts';
import { GLOW_OVERLAY } from './glow.ts';
import { spawnEnemy } from './enemies.ts';
import { dropItem, layItem, spawnPickup } from './pickups.ts';
import { Portal } from './portal.ts';
import { animFrame, d2Direction } from './sprites.ts';
import { makeEssence, TERROR_ESSENCE, thiefEssences, type DropOptions } from './items.ts';
import type { Enemy, World } from './types.ts';

/** The run's thief, as rolled at its start: the act (0-4) and the act's second he comes at, and whether he has come. */
export interface ThiefRoll {
  act: number;
  at: number;
  /** He has come: the saved run says so, so CONTINUE never brings him again. */
  met?: true;
}

/**
 * A run's chance of a thief, by the runs before it that had none (Save.thiefDry): 2%, and 1.4% more for each, so about
 * one run in ten has one (9.9 on average), fewer than one player in thirty waits past twenty, and never on a schedule.
 */
export const THIEF_CHANCE = { base: 0.02, step: 0.014 };

/** The chance a run has a thief after `dry` runs without one. */
export function thiefChance(dry: number) {
  return Math.min(1, THIEF_CHANCE.base + THIEF_CHANCE.step * Math.max(0, dry));
}

/**
 * The act's seconds he comes between: past Act I's gentle first minute's worst (field.ts GENTLE), and with his chase
 * over (THIEF_TIME) well before the act boss comes at 6:00.
 */
export const THIEF_WINDOW: readonly [number, number] = [45, 300];

/**
 * The run's roll, as it starts: a thief or none, by `dry` runs without one, in one of `acts` (the acts the run plays: a
 * fresh run's five, a Terror tier's one, none on the Moo Moo Farm) at a second of THIEF_WINDOW. Returns the roll and
 * the count after it: reset by a thief, one more without.
 */
export function rollThief(dry: number, acts: readonly number[], random: () => number = simRandom): { roll: ThiefRoll | null; dry: number } {
  if (!acts.length) return { roll: null, dry };
  if (random() >= thiefChance(dry)) return { roll: null, dry: dry + 1 };
  const act = acts[Math.min(acts.length - 1, Math.floor(random() * acts.length))];
  const at = Math.round(THIEF_WINDOW[0] + random() * (THIEF_WINDOW[1] - THIEF_WINDOW[0]));
  return { roll: { act, at }, dry: 0 };
}

/** Whether the run's thief is due: his act, past his second, not come yet, on the act's own field. */
export function thiefDue(roll: ThiefRoll | undefined, world: Pick<World, 'act' | 'time' | 'actStart' | 'farm'>) {
  return !!roll && !roll.met && !world.farm && world.act === roll.act && world.time - world.actStart >= roll.at;
}

/**
 * The monster he's drawn as: a Fallen (the thief-art study on HOR-2552: of a Fallen, a Fetish, an Imp and a Quill Rat
 * drawn gold, only the Fallen reads as a little character carrying something, his round shield a big coin).
 */
export const THIEF_KIND = 'fallen1';
/** Seconds past his second he waits for his look at most, then comes as its stand-in (as stage.ts BOSS_ART_WAIT). */
export const THIEF_ART_WAIT = 5;
/**
 * His gold (the study's ramp): each colour by its luminance L (.3r + .59g + .11b) through black, (120, 72, 0) at .18,
 * (255, 184, 16) at .45 and (255, 252, 190) at 1. None of D2's colormaps of these monsters comes out gold, so it's
 * drawn as a colour matrix on his sprite, the same ramp as a palette of his pages would be, with no look of its own in
 * the monster bank: red 2.6 L, green 1.6 L, blue 1.2 L - .45, each clamped. A placeholder shape takes THIEF_TINT.
 */
const GOLD_RAMP = { r: 2.6, g: 1.6, b: 1.2, bBias: -0.45 };
export const THIEF_TINT = 0xffcf40;
let gold: ColorMatrixFilter | null = null;

/** The filters his sprite draws through: his gold, shared by every thief. */
export function thiefFilters() {
  if (!gold) {
    gold = new ColorMatrixFilter();
    const [lr, lg, lb] = [0.3, 0.59, 0.11];
    const { r, g, b, bBias } = GOLD_RAMP;
    gold.matrix = [lr * r, lg * r, lb * r, 0, 0, lr * g, lg * g, lb * g, 0, 0, lr * b, lg * b, lb * b, 0, bBias, 0, 0, 0, 1, 0];
  }
  return [gold];
}

/**
 * D2's full-set glow (glow.ts GLOW_OVERLAY, aura_fanatic: additive, behind him) at its full strength and larger than
 * D2's, the study's pick: the hero's restarted-at-99 glow is a soft pool (0.55, 0.8); his has to be hard to miss in a
 * horde on a phone. Game.ts loads its art as he comes.
 */
export const THIEF_GLOW = { alpha: 1, scale: 1.2 };
/** And a little larger than the horde he runs through. */
const THIEF_SIZE = 1.15;
/** His name on the monster bar, a champion's (rank 'champion'). */
export const THIEF_NAME = 'Treasure Thief';
export const THIEF_ARRIVES = 'A thief flees with stolen treasure!';
export const THIEF_ESCAPED = 'The thief got away.';

/**
 * His life, in the ordinary monsters' lives on the field round him: the run's own measure of what a build fells, so
 * he's as much of a chase in Act I on Normal as in a Terror tier. About two and a half champions' (ELITE.d2's 8).
 */
export const THIEF_LIFE = 20;

/** A champion's life over its monster's (enemies.ts ELITE.d2.champion.life). */
const CHAMPION_LIFE = 8;

/**
 * His life by the ordinary monsters' on the field (`lives`), or on an empty one by `champion`, the life his kind has as
 * a champion where he comes: THIEF_LIFE of his kind's either way.
 */
export function thiefLife(lives: readonly number[], champion: number) {
  const mean = lives.length ? lives.reduce((n, l) => n + l, 0) / lives.length : champion / CHAMPION_LIFE;
  return Math.max(1, mean * THIEF_LIFE);
}

/** No hit takes more than this share of his life: at least 13 to fell him, with any skill. */
export const THIEF_HIT_CAP = 0.08;
/** A hit of this share of his life or more is a big one: he stumbles and spills coins (THIEF_SPILL). */
export const THIEF_BIG_HIT = 0.06;

/** What a hit of `amount` takes off him: at most THIEF_HIT_CAP of his life. */
export function thiefHit(e: Pick<Enemy, 'maxLife'>, amount: number) {
  return Math.min(amount, e.maxLife * THIEF_HIT_CAP);
}

/**
 * What a hit of `amount` takes off him (thiefHit), struck: a big one (THIEF_BIG_HIT) makes him stumble (ThiefChase).
 * combat.ts damageEnemy's, after his resistances.
 */
export function thiefTakes(world: World, e: Enemy, amount: number) {
  if (amount >= e.maxLife * THIEF_BIG_HIT) chases.get(e)?.stumble(world);
  return thiefHit(e, amount);
}

/** What a tick of poison or bleeding takes off him over `dt` seconds: at most THIEF_HIT_CAP of his life a second. */
export function thiefTick(e: Pick<Enemy, 'maxLife'>, taken: number, dt: number) {
  return Math.min(taken, e.maxLife * THIEF_HIT_CAP * dt);
}

/** How fast he runs: a little faster than the hero's base pace, so she cuts him off rather than runs him down. */
export const THIEF_PACE = 1.1 * BASE_SPEED;
/**
 * Seconds his weaving course takes him unhindered, and the most his chase lasts: at THIEF_TIME he's through his portal
 * wherever he is. Both on the world's clock, which stands still under the cards and the menus.
 */
export const THIEF_TRIP = 16;
export const THIEF_TIME = 20;
/** His weave across his way: how far to either side, and about how long one sway is, in world units. */
export const THIEF_WEAVE = { amplitude: 120, period: 520 };
/** How far inside the screen's edge he appears. */
const EDGE_INSET = 24;

/** A stumble: how long he stands, and the least time between two. */
export const THIEF_STUMBLE = { time: 0.6, rest: 1.2 };
/**
 * Coins he spills as he stumbles: each spill a share of what he'd pay caught, at most `most` spills, so a good attempt
 * pays something even if he escapes.
 */
export const THIEF_SPILL = { share: 0.04, most: 6 };
/**
 * How far to his side the `n`th spill lies, within 10 units either way: spread by the golden ratio's steps, so no two
 * of his spills share a spot. By the run alone, never the cosmetic generator (HOR-7499): the coins are on the floor the
 * checksum reads, and the run's replay draws that generator anew; nor the world's (simRandom), so no roll after moves.
 */
export const spillSide = (n: number) => (((n * 0.6180339887498949) % 1) - 0.5) * 20;

/** His gold caught, before the difficulty's (spawnPickup) and her Gold Find: several times a champion's chest's 25-50. */
export const THIEF_GOLD = { base: 150, perAct: 75 };
/** In this many piles, round where he falls. */
const GOLD_PILES = 8;
/** His item rolls, each at a champion's draw (combat.ts DROPS.champion) with this Magic Find on top of hers. */
export const THIEF_ITEMS = 4;
export const THIEF_MAGIC_FIND = 300;

/** His gold caught in act `act` (0-4; a Terror tier's as Act V's). */
export function thiefGold(act: number) {
  return THIEF_GOLD.base + THIEF_GOLD.perAct * Math.max(0, Math.min(4, act));
}

/** One of his item rolls: a champion's (`champion`, combat.ts DROPS) with his Magic Find, logged as his. */
export function thiefDrop(champion: DropOptions): DropOptions {
  return { ...champion, source: 'thief', magicFind: (champion.magicFind ?? 0) + THIEF_MAGIC_FIND };
}

/** His way: the straight line from where he appears to his portal, and the weave across it. */
export interface ThiefCourse {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The straight line's length, and its unit along and across. */
  length: number;
  along: { x: number; y: number };
  across: { x: number; y: number };
  amplitude: number;
  /** One sway's length along the line: a whole number of them fits it, so he sets off from and ends at the line. */
  period: number;
}

/** How much longer a sway of `amplitude` across over `period` along is than the straight line under it. */
export function weaveFactor(amplitude: number, period: number) {
  const k = (2 * Math.PI * amplitude) / period;
  const steps = 64;
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += Math.sqrt(1 + (k * SimMath.cos(((i + 0.5) / steps) * 2 * Math.PI)) ** 2);
  return sum / steps;
}

/**
 * His course from the screen's edge at `angle` round the hero (the view `halfW` × `halfH` round `eye`), across the field
 * past her, to his portal that far off that his weave takes THIEF_TRIP at THIEF_PACE.
 */
export function thiefCourse(eye: { x: number; y: number }, view: { halfW: number; halfH: number }, angle: number): ThiefCourse {
  const cos = SimMath.cos(angle);
  const sin = SimMath.sin(angle);
  const reach = Math.min(Math.abs(cos) > 1e-6 ? view.halfW / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? view.halfH / Math.abs(sin) : Infinity) - EDGE_INSET;
  const from = { x: eye.x + cos * reach, y: eye.y + sin * reach };
  const along = { x: -cos, y: -sin };
  const across = { x: sin, y: -cos };
  const arc = THIEF_PACE * THIEF_TRIP;
  const { amplitude } = THIEF_WEAVE;
  let length = arc / weaveFactor(amplitude, THIEF_WEAVE.period);
  const sways = Math.max(1, Math.round(length / THIEF_WEAVE.period));
  // The whole number of sways shifts the period a little, and the length with it: a few more rounds settle it.
  for (let i = 0; i < 8; i++) length = arc / weaveFactor(amplitude, length / sways);
  const period = length / sways;
  return { from, to: { x: from.x + along.x * length, y: from.y + along.y * length }, length, along, across, amplitude, period };
}

/** Where he stands `s` along his course's line, and the way he faces there. */
export function courseAt(c: ThiefCourse, s: number) {
  const phase = (2 * Math.PI * s) / c.period;
  const side = c.amplitude * SimMath.sin(phase);
  const slope = ((2 * Math.PI * c.amplitude) / c.period) * SimMath.cos(phase);
  const norm = SimMath.hypot(1, slope);
  return {
    x: c.from.x + c.along.x * s + c.across.x * side,
    y: c.from.y + c.along.y * s + c.across.y * side,
    dx: (c.along.x + c.across.x * slope) / norm,
    dy: (c.along.y + c.across.y * slope) / norm,
    /** World units of the weave for each along the line here. */
    stretch: norm,
  };
}

/**
 * His pace under what slows him, at half its strength: a slow's share of his own pace (afflictions.ts slow takes it off
 * Enemy.speed) and a chill's half.
 */
export function thiefPace(e: Pick<Enemy, 'speed' | 'chilledFor' | 'type'>, own: number) {
  const left = Math.max(0, Math.min(1, e.speed / own)) * chillPace(e);
  return THIEF_PACE * (1 - (1 - left) / 2);
}

/** The world's thief on the field: how his chase goes, frame by frame. */
export type ThiefEnd = 'caught' | 'escaped' | 'gone';

/** How far monsters are moved out of his way beyond touching him: the horde parts for him, never for the hero. */
const PART_SLACK = 6;
/** Coins glinting along his trail: one every this many seconds. */
const SPARKLE_EVERY = 0.12;
/** How near his portal takes him. */
const PORTAL_REACH = 20;
/** Each thief's chase, for his hits (thiefTakes). */
const chases = new WeakMap<Enemy, ThiefChase>();

export class ThiefChase {
  readonly e: Enemy;
  readonly course: ThiefCourse;
  readonly portal: Portal;
  /** How far along his course's line he is. */
  private s = 0;
  /** His chase's clock, on the world's (THIEF_TIME). */
  private age = 0;
  /** Where his course left him last frame: anything that moved him since held or shoved him. */
  private lastX: number;
  private lastY: number;
  /** Till when he stands stumbling, and since when he may stumble again. */
  private stumbling = 0;
  private stumbledAt = -Infinity;
  private spills = 0;
  private sparkle = 0;
  /** His D2 sprite is drawn gold (gild). */
  private gilded = false;
  /** His glow (THIEF_GLOW), once its art is in. */
  private glow: Sprite | null = null;
  private glowTime = 0;
  /** His pace before any slow (Enemy.speed as he came). */
  private readonly own: number;
  /** How it ended, once it has. */
  end: ThiefEnd | null = null;

  constructor(world: World, e: Enemy, course: ThiefCourse) {
    this.e = e;
    this.course = course;
    this.own = e.speed;
    this.lastX = e.x;
    this.lastY = e.y;
    this.portal = new Portal(world, course.to.x, course.to.y, true);
    chases.set(e, this);
  }

  /** The chase's frame: his run along his course, his stumbles, and his way out. Call after every system has hit him. */
  update(world: World, dt: number) {
    const { e } = this;
    if (this.end) return this.end;
    if (e.dead) return this.finish(e.life <= 0 ? 'caught' : 'gone');
    this.age += dt;
    e.chilledFor = Math.max(0, e.chilledFor - dt);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    // Held where he stood or shoved since his last step: a stumble, and he's back on his course.
    if (SimMath.hypot(e.x - this.lastX, e.y - this.lastY) > 0.5) this.stumble(world);
    const stumbling = world.time < this.stumbling;
    if (!stumbling) {
      const at = courseAt(this.course, this.s);
      this.s = Math.min(this.course.length, this.s + (thiefPace(e, this.own) * dt) / at.stretch);
    }
    const at = courseAt(this.course, this.s);
    e.x = at.x;
    e.y = at.y;
    this.part(world);
    this.lastX = e.x;
    this.lastY = e.y;
    this.draw(world, at, stumbling, dt);
    const out = this.s >= this.course.length || SimMath.hypot(e.x - this.portal.x, e.y - this.portal.y) < PORTAL_REACH;
    if (out || this.age >= THIEF_TIME) return this.finish('escaped');
    return null;
  }

  /** A big hit's or a hold's stumble: he stands a moment and spills a few coins, at most once in THIEF_STUMBLE.rest. */
  stumble(world: World) {
    if (world.time - this.stumbledAt < THIEF_STUMBLE.rest || this.end) return;
    this.stumbledAt = world.time;
    this.stumbling = world.time + THIEF_STUMBLE.time;
    if (this.spills >= THIEF_SPILL.most) return;
    this.spills++;
    const gold = Math.max(1, Math.round(thiefGold(world.terror ? 4 : world.act) * THIEF_SPILL.share));
    spawnPickup(world, 'gold', this.e.x + spillSide(this.spills), this.e.y + 8, gold);
  }

  /** Moves the monsters he runs into out of his way: the horde parts for him. */
  private part(world: World) {
    const { e } = this;
    for (const o of world.enemies) {
      if (o === e || o.dead || o.rank === 'actBoss') continue;
      const dx = o.x - e.x;
      const dy = o.y - e.y;
      const min = e.radius + o.radius + PART_SLACK;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1;
      o.x = e.x + (dx / d) * min;
      o.y = e.y + (dy / d) * min;
    }
  }

  /** His frame: running (or stumbling in his recoil), gold, and his trail of glinting coins. */
  private draw(world: World, at: { dx: number; dy: number }, stumbling: boolean, dt: number) {
    const { e } = this;
    this.gild();
    const run = e.anims?.RN ?? e.anims?.WL;
    const anim = stumbling ? (e.anims?.GH ?? run) : run;
    if (anim) {
      e.direction = d2Direction(at.dx, at.dy, anim.directions);
      e.animTime += dt * (anim.fps ? anim.fps * 1.5 : 18);
      e.sprite.texture = animFrame(anim, e.direction, e.animTime, 1, !stumbling);
    }
    e.sprite.position.set(e.x, e.y);
    e.sprite.zIndex = e.y;
    e.sprite.tint = e.hitFlash > 0 ? 0xffffff : e.tint;
    this.drawGlow(world, dt);
    this.sparkle -= dt;
    if (this.sparkle > 0 || stumbling) return;
    this.sparkle = SPARKLE_EVERY;
    const ox = (cosmeticRandom() - 0.5) * 14;
    flash(world, 0.7, e.x + ox, e.y - 4 - cosmeticRandom() * 10, (g) => g.star(0, 0, 4, 3, 1.2).fill({ color: 0xffe080, alpha: 0.9 }), e.y - 1);
  }

  /**
   * His D2 sprite in gold through his filter (thiefFilters), untinted, once he wears it: at once, or once the bank has
   * dressed a stand-in in it (enemies.ts dress), which tints a champion blue. The monster bar's light stays over it.
   */
  private gild() {
    const { e } = this;
    if (this.gilded || !e.anims || e.sprite.destroyed) return;
    this.gilded = true;
    e.tint = 0xffffff;
    const gold: Filter[] = thiefFilters();
    e.sprite.filters = [...gold, ...(e.sprite.filters ?? []).filter((f) => !gold.includes(f))];
  }

  /** His glow behind him, looping, once its art is in (Game.ts loads it as he comes). */
  private drawGlow(world: World, dt: number) {
    const anim = world.art.missiles[GLOW_OVERLAY];
    if (!anim) return;
    if (!this.glow) {
      this.glow = new Sprite(anim.frames[0][0]);
      this.glow.anchor.set(anim.anchorX, anim.anchorY);
      this.glow.blendMode = anim.blend;
      this.glow.alpha = THIEF_GLOW.alpha;
      this.glow.scale.set(THIEF_GLOW.scale);
      world.layer.addChild(this.glow);
    }
    this.glowTime += dt;
    this.glow.texture = anim.frames[0][Math.floor(this.glowTime * anim.fps) % anim.framesPerDirection];
    this.glow.position.set(this.e.x, this.e.y);
    this.glow.zIndex = this.e.y - 0.5;
  }

  /** The chase ends: caught (his pay fell with him, payThief), escaped through his portal, or gone with the field. */
  private finish(end: ThiefEnd) {
    this.end = end;
    if (end === 'escaped') {
      this.e.dead = true;
      this.e.sprite.destroy();
      play('portal.enter');
    }
    this.portal.remove();
    this.glow?.destroy();
    this.glow = null;
    return end;
  }
}

/**
 * The thief comes (Game.ts, from his second): at the screen's edge at `angle` round `eye` (where the camera looks), a
 * champion of THIEF_KIND in gold with his name, no resistances, THIEF_LIFE, and his chase with its portal open.
 */
export function spawnThiefInto(world: World, eye: { x: number; y: number }, angle: number) {
  const course = thiefCourse(eye, world.view, angle);
  const lives = world.enemies.filter((o) => !o.dead && o.rank === 'normal' && !o.summoned).map((o) => o.maxLife);
  const e = spawnEnemy(world, THIEF_KIND, course.from.x, course.from.y, { rank: 'champion', name: THIEF_NAME });
  e.thief = true;
  e.resists = {};
  e.life = e.maxLife = thiefLife(lives, e.maxLife);
  // A placeholder shape tinted; his D2 sprite gilds as his chase draws it (ThiefChase.gild).
  e.tint = e.sprite.tint = THIEF_TINT;
  e.sprite.scale.set(e.sprite.scale.x * THIEF_SIZE);
  e.radius *= THIEF_SIZE;
  return new ThiefChase(world, e, course);
}

/**
 * Gold, his item rolls and his Burning Essences of Terror where he falls, caught (combat.ts kill): `champion` is a
 * champion's drop (DROPS.champion). The essences (items.ts thiefEssences: a tier's boss's own count at the tier he's
 * caught in, one outside the tiers; HOR-8313) lie as one stack below him at his first item's price level, laid after his
 * rolls and drawing nothing from the run's generator, so every roll before and after is the one it was.
 */
export function payThief(world: World, e: Enemy, champion: DropOptions, levels: number) {
  const gold = thiefGold(world.terror ? 4 : world.act);
  for (let i = 0; i < GOLD_PILES; i++) {
    const angle = (i / GOLD_PILES) * Math.PI * 2;
    spawnPickup(world, 'gold', e.x + SimMath.cos(angle) * 26, e.y + SimMath.sin(angle) * 14, Math.round(gold / GOLD_PILES));
  }
  let level: number | undefined;
  for (let i = 0; i < THIEF_ITEMS; i++) {
    const item = dropItem(world, e.x - 24 + i * 16, e.y - 10 + (i % 2) * 18, thiefDrop(champion), levels);
    level ??= item?.level;
  }
  layItem(world, makeEssence(level ?? 1, thiefEssences(world.terror?.tier), TERROR_ESSENCE), e.x, e.y + 22, false, 'essence');
  play('item.unique');
}

/** Where a world point lies on the screen: the layer's offset and scale. */
export interface ScreenFrame {
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
}

/**
 * The arrows' room inside the screen's edges, in screen pixels: clear of the HUD's top row and its control panel, and
 * held upright, of the belt and the inventory's row above the panel.
 */
export function arrowInsets(width: number, height: number) {
  return { left: 28, right: 28, top: Math.max(48, height * 0.11), bottom: Math.max(64, height * (height > width ? 0.27 : 0.18)) };
}

/**
 * Where the arrow pointing at a world point off the screen stands, and its angle: on the edge of the screen's room
 * (`inset`, arrowInsets by default) along the line from the screen's middle to the point. Null while the point is on the
 * screen.
 */
export function edgeArrow(frame: ScreenFrame, point: { x: number; y: number }, inset = arrowInsets(frame.width, frame.height)) {
  const sx = frame.x + point.x * frame.scale;
  const sy = frame.y + point.y * frame.scale;
  if (sx >= 0 && sx <= frame.width && sy >= 0 && sy <= frame.height) return null;
  const cx = frame.width / 2;
  const cy = frame.height / 2;
  const dx = sx - cx;
  const dy = sy - cy;
  const tx = dx > 0 ? (frame.width - inset.right - cx) / dx : dx < 0 ? (inset.left - cx) / dx : Infinity;
  const ty = dy > 0 ? (frame.height - inset.bottom - cy) / dy : dy < 0 ? (inset.top - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t, angle: SimMath.atan2(dy, dx) };
}

/** The arrows at the screen's edge: gold to him, red to his portal, each while it's off the screen. */
export class ThiefArrows {
  readonly view = new Graphics();

  draw(frame: ScreenFrame, chase: ThiefChase | null) {
    const g = this.view.clear();
    if (!chase || chase.end) return;
    const pulse = 0.75 + 0.25 * SimMath.sin(performance.now() / 160);
    arrow(g, edgeArrow(frame, chase.e), 15, 0xffcf40, pulse);
    arrow(g, edgeArrow(frame, chase.portal), 11, 0xff4d4d, 0.85);
  }
}

/** An arrowhead at `at`, pointing along its angle, `size` from its middle to its point (the camp's way out's too: campCue.ts). */
export function arrow(g: Graphics, at: { x: number; y: number; angle: number } | null, size: number, color: number, alpha: number) {
  if (!at) return;
  const { x, y, angle } = at;
  const point = (along: number, across: number) => [x + SimMath.cos(angle) * along - SimMath.sin(angle) * across, y + SimMath.sin(angle) * along + SimMath.cos(angle) * across];
  g.poly([...point(size, 0), ...point(-size * 0.6, size * 0.7), ...point(-size * 0.25, 0), ...point(-size * 0.6, -size * 0.7)])
    .fill({ color, alpha })
    .stroke({ color: 0x000000, width: 2, alpha: 0.6 * alpha });
}
