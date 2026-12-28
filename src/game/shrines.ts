import { SimMath } from './simMath.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { simRandom } from './simRandom.ts';
import { asReduced } from './defense.ts';
import { Sprite } from 'pixi.js';
import { play } from './audio.ts';
import { damageArea, isTarget } from './combat.ts';
import { FORTUNE_MAGIC_FIND, MAX_LEVEL, MAX_RADIUS } from './config.ts';
import { schedule, spawnMissile } from './effects.ts';
import { offscreenPoint, spawnEnemy } from './enemies.ts';
import { formatTime } from './hud.ts';
import type { PlacedLight } from './lighting.ts';
import { tr } from './lang/index.ts';
import { missileDirection, type MissileAnim } from './missiles.ts';
import { dropShrineJewel, refillMana, spawnGem } from './pickups.ts';
import type { PropArt } from './scenery.ts';
import { coversHero, seeStep } from './seeThrough.ts';
import { phaseAt, stageOf } from './acts/index.ts';
import { fieldRadius, spawnReach } from './reach.ts';
import { monsterType } from './bestiary.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';
import type { EnemyKind, Missile, World } from './types.ts';
import './shrines.css';
import { artIn } from './monsterBank.ts';

/**
 * D2's shrines as VS power-ups. A few appear each act just past the screen edge, ahead of where the player is
 * heading; walking into one activates it: D2's activation animation, sound and message, then its "used" look.
 * Timed ones work like D2's shrine states: one at a time, its icon over the head, its countdown in the HUD.
 */

type Mode = 'NU' | 'OP' | 'ON';
export type ShrineArt = Record<Mode, PropArt>;

/** shrines.txt rows the game uses, by effect: D2's name, message, duration (s) and Arg0. */
export type ShrineTypes = Record<string, { name: string; message: string; sound: string; duration: number; arg: number; rarity: number }>;

type ShrineId = 'refill' | 'armor' | 'combat' | 'skill' | 'experience' | 'gem' | 'fire' | 'monster' | 'exploding';

// The first shrine of each act comes this far in, then one every SHRINE_EVERY seconds while fewer than MAX are up.
const FIRST_SHRINE = 20;
const SHRINE_EVERY: [number, number] = [55, 80];
const MAX_SHRINES = 2;
// Walking this close (plus the player's body) to a shrine's feet activates it.
const TOUCH = 30;
// Floor room a shrine needs from standing scenery.
const ROOM = 70;
// Shrines left behind this many view radii away are gone.
const FORGET = 2.4;
// D2's shrine states last 96-144 s; a six-minute act wants them shorter.
const SHRINE_TIME = 1 / 3;
// Armor Shrine: Damage Reduced's points (its Defense, physical, HOR-747). Combat Shrine: +% damage, shrines.txt 1.14d's
// Arg0 ("+200% min and max damage"), added to gear's +% Damage (Player.might) and so to a blow's one pool (combat.ts
// power, HOR-748), as D2's adds to the other +% damage; it multiplied all her damage by 2 (HOR-755). Skill Shrine: +
// levels to every skill, its row's Arg0: shrines.txt 1.14d's 2, as D2MOO's SKILLS_GetBonusSkillLevel adds 2 while
// STATE_SHRINE_SKILL holds (HOR-1063). It was 1.
const ARMOR = 40;
/** The Armor Shrine's +% Defense: shrines.txt 1.14d's Arg0, 100 (HOR-5089). */
const ARMOR_DEFENSE = 100;
const COMBAT = 2;
const SKILL = 2;

/**
 * A level 99 hero's Experience Shrine (HOR-7050, the owner, 8 Nov): experience does nothing for her any more, so it
 * gives FORTUNE_MAGIC_FIND Magic Find for its time instead (the owner: "+200", over the +50 of its experience bonus),
 * with its own line and its own name on the timer.
 */
export const FORTUNE_LINE = 'Your experience brings you fortune.';
export const FORTUNE_NAME = 'Magic Find';
/** Whether a hero this level takes the Experience Shrine as Magic Find (HOR-7050). */
export const fortuneShrine = (level: number) => level >= MAX_LEVEL;
// Fire and Exploding Shrines' blasts, before scaling with the run like monster life does.
const BLAST = 60;
const FIREBALLS = 16;
const FIREBALL_SPEED = 300;
const FIREBALL_LIFE = 1.4;
const FIREBALL_FPS = 20;
const MONSTER_PACK = 4;
const TOP_Z = 100_000;
// A click this close around a shrine's art or name is on it, as one on gear is (pickups.ts).
const CLICK_SLACK = 3;

interface Shrine {
  x: number;
  y: number;
  type: ShrineId;
  art: ShrineArt;
  mode: Mode;
  /** Seconds into the current mode. */
  time: number;
  phase: number;
  sprite: Sprite;
  glow: Sprite;
  label: WorldLabel;
  /** Its see-through while it covers the hero (seeThrough.ts, HOR-1258), else 1. */
  see: number;
}

interface Buff {
  id: ShrineId;
  name: string;
  until: number;
  overlay: Missile | null;
  revert: () => void;
}

interface Fireball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  time: number;
  direction: number;
  damage: number;
  sprite: Sprite;
}

export class Shrines {
  /** Experience Shrine's bonus on XP picked up. */
  xpMultiplier = 1;
  private types: ShrineTypes;
  private blocked: (x: number, y: number, r: number) => boolean;
  /**
   * Where a body of `body` can stand near (x, y) and walk to from `from` (scenery.ts reachableSpot, HOR-2814): a shrine
   * goes where the hero can touch it, as a chest does. Absent (tests, tools), where it falls.
   */
  private reachable?: (x: number, y: number, from: { x: number; y: number }, body: number) => { x: number; y: number };
  private shrines: Shrine[] = [];
  private buff: Buff | null = null;
  private fireballs: Fireball[] = [];
  private timer = FIRST_SHRINE;
  private hud: HTMLElement | null = null;
  private hudText = '';

  constructor(
    types: ShrineTypes,
    blocked: (x: number, y: number, r: number) => boolean,
    reachable?: (x: number, y: number, from: { x: number; y: number }, body: number) => { x: number; y: number },
  ) {
    this.types = types;
    this.blocked = blocked;
    this.reachable = reachable;
    // The run summary's next row, under the gold (HOR-1248): in its column, it follows however many rows it has.
    const hud = document.getElementById('run-info') ?? document.getElementById('hud');
    if (hud) {
      this.hud = document.createElement('div');
      this.hud.id = 'shrine-buffs';
      this.hud.className = 'magic';
      hud.append(this.hud);
    }
  }

  /** Where the act's unused shrines stand, for the automap (automap.ts): a used one is marked no more (HOR-967). */
  get standing(): readonly { x: number; y: number }[] {
    return this.shrines.filter((s) => s.mode === 'NU');
  }

  /**
   * The unused shrine a click at (x, y) is on: its art, or its name over it (HOR-1400). D2's shrines are clicked, and
   * a click on the tall standing stone of Act I's walked her to the top of it, out of reach of its feet. Its feet are
   * where the click walks her (Game.steer), as a click on gear walks her to the gear.
   */
  at(x: number, y: number): { x: number; y: number } | null {
    return this.spotOf(this.indexAt(x, y));
  }

  /** The shrine `at` finds, as its index among those laid (Intent.hit, HOR-7757); -1 for none. */
  indexAt(x: number, y: number): number {
    let best: Shrine | null = null;
    for (const s of this.shrines) {
      // One whose art or name has gone with its layer is clicked no more (HOR-1934): a freed name has no place to read.
      if (s.mode !== 'NU' || s.sprite.destroyed || s.label.destroyed) continue;
      const art = s.art.NU;
      const left = s.x - art.width * art.anchorX - CLICK_SLACK;
      const top = s.y - art.height * art.anchorY - CLICK_SLACK;
      const onArt = x >= left && x <= left + art.width + 2 * CLICK_SLACK && y >= top && y <= s.y + art.height * (1 - art.anchorY) + CLICK_SLACK;
      const { label } = s;
      const onName = !!label.visible && Math.abs(x - label.x) <= label.width / 2 + CLICK_SLACK && y <= label.y + CLICK_SLACK && y >= label.y - label.height - CLICK_SLACK;
      if ((onArt || onName) && (!best || SimMath.hypot(x - s.x, y - s.y) < SimMath.hypot(x - best.x, y - best.y))) best = s;
    }
    return best ? this.shrines.indexOf(best) : -1;
  }

  /** The feet of the shrine at `index` among those laid, unused and standing; null otherwise (a replay's hit, HOR-7757). */
  spotOf(index: number): { x: number; y: number } | null {
    const s = index >= 0 ? this.shrines[index] : undefined;
    return s && s.mode === 'NU' && !s.sprite.destroyed ? { x: s.x, y: s.y } : null;
  }

  /**
   * Each shrine's light in its mode (HOR-4915, scenery.ts fieldLights): objects.txt's, so most light the floor only as
   * they're used, as D2's do; one of Act I's (objects.txt AF) in every mode.
   */
  addLights(out: PlacedLight[]) {
    for (const s of this.shrines) {
      const light = s.art[s.mode].light;
      if (light && !s.sprite.destroyed) out.push({ x: s.x, y: s.y, light });
    }
  }

  /** Whether an unused shrine still stands at (x, y): the one a click sent her to, until it's used or gone. */
  standingAt(x: number, y: number) {
    return this.shrines.some((s) => s.mode === 'NU' && !s.sprite.destroyed && s.x === x && s.y === y);
  }

  /** A new run: everything was on the old world and the old player. */
  reset(world: World) {
    this.shrines = [];
    this.fireballs = [];
    this.buff = null;
    this.xpMultiplier = 1;
    this.timer = FIRST_SHRINE;
    this.showBuff(world);
  }

  /** A new act: its shrines go, but a shrine's blessing carries on. */
  clearAct() {
    for (const s of this.shrines) remove(s);
    this.shrines = [];
    this.timer = FIRST_SHRINE;
  }

  update(world: World, dt: number, arts: ShrineArt[]) {
    if (arts.length > 0 && Object.keys(this.types).length > 0) {
      this.timer -= dt;
      const waiting = this.shrines.filter((s) => s.mode === 'NU').length;
      if (this.timer <= 0 && waiting < MAX_SHRINES) {
        this.timer = SHRINE_EVERY[0] + simRandom() * (SHRINE_EVERY[1] - SHRINE_EVERY[0]);
        // No room ahead (a thick grove): try again shortly.
        if (!this.spawn(world, arts)) this.timer = 5;
      }
    }
    const { player } = world;
    const forget = fieldRadius(world.view) * FORGET;
    for (const s of this.shrines) {
      const d = SimMath.hypot(player.x - s.x, player.y - s.y);
      if (d > forget) {
        remove(s);
        continue;
      }
      if (s.mode === 'NU' && d < TOUCH + player.radius) this.activate(world, s);
      this.animate(world, s, dt);
      // Walked behind, it goes see-through as the scenery does.
      const see = seeStep(s.see, coversHero(s.art[s.mode], s.x, s.y, s.sprite.zIndex, player));
      if (see !== s.see) {
        s.see = see;
        s.sprite.alpha = see;
        s.glow.alpha = see;
      }
    }
    this.shrines = this.shrines.filter((s) => !s.sprite.destroyed);
    if (this.buff && world.time >= this.buff.until) this.endBuff();
    this.updateFireballs(world, dt);
    this.showBuff(world);
  }

  /** Puts a shrine just off-screen ahead of the player (any type, or the one asked for). */
  spawn(world: World, arts: ShrineArt[], type?: ShrineId) {
    const { player } = world;
    const heading = SimMath.atan2(player.facingY, player.facingX);
    for (let attempt = 0; attempt < 10; attempt++) {
      const angle = heading + (simRandom() - 0.5) * 1.8 + (attempt >= 5 ? Math.PI : 0);
      // On the field's ring, the same on every screen (reach.ts, HOR-3421).
      const r = spawnReach(world.view, angle) + 40;
      let x = player.x + SimMath.cos(angle) * r;
      let y = player.y + SimMath.sin(angle) * r;
      if (this.blocked(x, y, ROOM)) continue;
      // Out of a pocket of rocks too close for her to pass between, as a chest is (HOR-2814).
      ({ x, y } = this.reachableFor(x, y, player));
      const art = arts[Math.floor(simRandom() * arts.length)];
      const id = type ?? this.rollType();
      const sprite = new Sprite(art.NU.frames[0]);
      sprite.position.set(x, y);
      sprite.zIndex = y;
      const glow = new Sprite();
      glow.position.set(x, y);
      glow.zIndex = y + 0.5;
      glow.blendMode = 'add';
      // Its name floats over it, the way D2 names a shrine when you point at it.
      const label = worldLabel(this.types[id].name);
      label.position.set(x, y - art.NU.height * art.NU.anchorY - 4);
      label.zIndex = TOP_Z;
      world.layer.addChild(sprite, glow, label);
      const shrine: Shrine = { x, y, type: id, art, mode: 'NU', time: 0, phase: cosmeticRandom() * 10, sprite, glow, label, see: 1 };
      this.setMode(shrine, 'NU');
      this.shrines.push(shrine);
      return shrine;
    }
    return null;
  }

  /** Where a shrine at (x, y) can stand that the hero reaches from `from`: (x, y) itself where nothing walls it in. */
  private reachableFor(x: number, y: number, from: { x: number; y: number }) {
    return this.reachable?.(x, y, from, ROOM) ?? { x, y };
  }

  /**
   * Scenery laid since (scenery.ts takeLaidBlocks: a cell come into the laid window, or the next area's as its border
   * passes) near a shrine still to be used: it moves where the hero can reach it, its art and name with it (HOR-2814),
   * as a chest or gear on the floor does (pickups.ts resettleFloor). The rocks swept over one hid it out of reach.
   */
  resettle(blocks: readonly { x: number; y: number; block: number }[], world: Pick<World, 'player'>) {
    if (blocks.length === 0 || !this.reachable) return;
    for (const s of this.shrines) {
      if (s.mode !== 'NU' || s.sprite.destroyed) continue;
      if (!blocks.some((b) => SimMath.hypot(s.x - b.x, s.y - b.y) < b.block + ROOM)) continue;
      const spot = this.reachableFor(s.x, s.y, world.player);
      if (spot.x === s.x && spot.y === s.y) continue;
      const dx = spot.x - s.x;
      const dy = spot.y - s.y;
      s.x = spot.x;
      s.y = spot.y;
      s.sprite.position.set(s.x, s.y);
      s.sprite.zIndex = s.y;
      s.glow.position.set(s.x, s.y);
      s.glow.zIndex = s.y + 0.5;
      s.label.position.set(s.label.x + dx, s.label.y + dy);
    }
  }

  /** D2 picks shrine types by shrines.txt rarity: 1 common, 3 rare. */
  private rollType(): ShrineId {
    const ids = Object.keys(this.types) as ShrineId[];
    const weights = ids.map((id) => Math.max(1, 4 - this.types[id].rarity));
    let roll = simRandom() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ids.length; i++) if ((roll -= weights[i]) < 0) return ids[i];
    return ids[ids.length - 1];
  }

  private setMode(s: Shrine, mode: Mode) {
    s.mode = mode;
    s.time = 0;
    const art = s.art[mode];
    s.sprite.texture = art.frames[0];
    s.sprite.anchor.set(art.anchorX, art.anchorY);
    s.glow.visible = !!art.glow;
    if (art.glow) {
      s.glow.texture = art.glow.frames[0];
      s.glow.anchor.set(art.glow.anchorX, art.glow.anchorY);
    }
  }

  /** NU loops, OP plays once into ON, D2's "used" frame. */
  private animate(world: World, s: Shrine, dt: number) {
    s.time += dt;
    const art = s.art[s.mode];
    let frame = 0;
    if (s.mode === 'NU' && art.fps > 0) frame = Math.floor((world.time + s.phase) * art.fps) % art.frames.length;
    if (s.mode === 'OP') {
      frame = Math.floor(s.time * (art.fps || 20));
      if (frame >= art.frames.length) return this.setMode(s, 'ON');
    }
    s.sprite.texture = art.frames[frame];
    if (art.glow) s.glow.texture = art.glow.frames[frame % art.glow.frames.length];
  }

  private activate(world: World, s: Shrine) {
    const type = this.types[s.type];
    this.setMode(s, 'OP');
    s.label.visible = false;
    play(type.sound, { at: s });
    const { player } = world;
    this.say(world, s.type === 'experience' && fortuneShrine(player.level) ? FORTUNE_LINE : type.message);
    switch (s.type) {
      case 'refill':
        // D2's refills life and mana (HOR-3743): Energy Shield's mana with it.
        player.life = player.maxLife;
        refillMana(world);
        break;
      case 'armor':
      case 'combat':
      case 'skill':
      case 'experience':
        this.startBuff(world, s.type);
        break;
      case 'gem':
        // A marvelous gem: a perfect one's experience, worth more each act; and beside it a jewel for a socket
        // (HOR-6686), rare now and then.
        spawnGem(world, s.x, s.y + 24, 20 + 40 * (world.act + 1));
        dropShrineJewel(world, s.x + 20, s.y + 24);
        break;
      case 'fire':
        this.shootFireballs(world, s.x, s.y);
        break;
      case 'monster':
        this.summonChampions(world);
        break;
      case 'exploding':
        this.explode(world, s.x, s.y, type.arg);
        break;
    }
  }

  /** D2 keeps one shrine state at a time: a new one replaces the last. */
  private startBuff(world: World, id: ShrineId) {
    this.endBuff();
    const { player } = world;
    const type = this.types[id];
    let revert = () => {};
    if (id === 'armor') {
      // Its Defense as Damage Reduced, in her one physical pool (HOR-747).
      player.damageReduced = (player.damageReduced ?? 0) + asReduced(ARMOR);
      // And D2's +100% Defense, which monsters' attack rating rolls against (defense.ts, HOR-5089).
      player.defensePercent = (player.defensePercent ?? 0) + ARMOR_DEFENSE;
      revert = () => {
        player.damageReduced = (player.damageReduced ?? 0) - asReduced(ARMOR);
        player.defensePercent = (player.defensePercent ?? 0) - ARMOR_DEFENSE;
      };
    } else if (id === 'combat') {
      player.might += COMBAT;
      revert = () => (player.might -= COMBAT);
    } else if (id === 'skill') {
      const levels = type.arg || SKILL;
      player.allSkills += levels;
      revert = () => (player.allSkills -= levels);
    } else if (id === 'experience' && fortuneShrine(player.level)) {
      // At 99 its bonus as Magic Find (HOR-7050), on the drops' rolls (dropFind.ts), never on her own Magic Find: the
      // leaderboard reads that row as her ranks' and gear's alone (leaderboard/find.ts).
      world.shrineMagicFind = FORTUNE_MAGIC_FIND;
      revert = () => void delete world.shrineMagicFind;
    } else if (id === 'experience') {
      this.xpMultiplier = 1 + type.arg / 100;
      revert = () => (this.xpMultiplier = 1);
    }
    const duration = type.duration * SHRINE_TIME;
    // The state's icon over the head (states.txt overlay1), for as long as it lasts.
    let overlay: Missile | null = null;
    const anim: MissileAnim | undefined = world.art.missiles[`shrine_${id}`];
    if (anim && spawnMissile(world, `shrine_${id}`, player.x, player.y, { follow: player, duration })) {
      const last = world.missiles[world.missiles.length - 1];
      if (last?.anim === anim) overlay = last;
    }
    const name = id === 'experience' && fortuneShrine(player.level) ? FORTUNE_NAME : type.name;
    this.buff = { id, name, until: world.time + duration, overlay, revert };
  }

  /** The timed shrine on her now (HOR-8235, the HUD's buff row): which, its name and the seconds left; null for none. */
  active(world: World): { id: string; name: string; left: number } | null {
    const buff = this.buff;
    return buff && buff.until > world.time ? { id: buff.id, name: buff.name, left: buff.until - world.time } : null;
  }

  private endBuff() {
    const buff = this.buff;
    if (!buff) return;
    buff.revert();
    if (buff.overlay && !buff.overlay.dead) buff.overlay.duration = Math.min(buff.overlay.duration, buff.overlay.time);
    this.buff = null;
  }

  /** The timed shrine's name and seconds left, under the gold. */
  private showBuff(world: World) {
    if (!this.hud) return;
    const buff = this.buff;
    const text = buff ? `${tr(buff.name)} ${formatTime(Math.max(0, buff.until - world.time) + 0.999)}` : '';
    if (text === this.hudText) return;
    this.hudText = text;
    this.hud.textContent = text;
  }

  /** Fire Shrine: a ring of fireballs that burst on the first monster they meet. */
  private shootFireballs(world: World, x: number, y: number) {
    const anim = world.art.missiles.fireball;
    const damage = blastDamage(world);
    for (let i = 0; i < FIREBALLS; i++) {
      const angle = (i / FIREBALLS) * Math.PI * 2;
      // The isometric floor: the ring is half as tall as it is wide on screen.
      const vx = SimMath.cos(angle) * FIREBALL_SPEED;
      const vy = SimMath.sin(angle) * FIREBALL_SPEED * 0.6;
      const direction = anim ? missileDirection(vx, vy, anim.directions) : 0;
      const sprite = new Sprite(anim ? anim.frames[direction][0] : undefined);
      if (anim) {
        sprite.anchor.set(anim.anchorX, anim.anchorY);
        sprite.blendMode = anim.blend;
      }
      sprite.position.set(x, y);
      sprite.visible = !!anim;
      world.layer.addChild(sprite);
      this.fireballs.push({ x, y, vx, vy, time: 0, direction, damage, sprite });
    }
    play('shrine.fireball', { at: { x, y } });
  }

  private updateFireballs(world: World, dt: number) {
    if (this.fireballs.length === 0) return;
    const anim = world.art.missiles.fireball;
    for (const f of this.fireballs) {
      f.time += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.sprite.position.set(f.x, f.y);
      f.sprite.zIndex = f.y + 1;
      if (anim) f.sprite.texture = anim.frames[f.direction][Math.floor(f.time * FIREBALL_FPS) % anim.framesPerDirection];
      let hit = false;
      world.grid.query(f.x, f.y, 10 + MAX_RADIUS, (e) => {
        if (hit || !isTarget(e)) return;
        const r = 10 + e.radius;
        if ((e.x - f.x) ** 2 + (e.y - f.y) ** 2 <= r * r) hit = true;
      });
      if (hit) {
        damageArea(world, f.x, f.y, 60, f.damage);
        spawnMissile(world, 'explodingarrowexp', f.x, f.y);
        play('shrine.fireball.hit', { at: f });
      }
      if (hit || f.time >= FIREBALL_LIFE) f.sprite.destroy();
    }
    this.fireballs = this.fireballs.filter((f) => !f.sprite.destroyed);
  }

  /** Monster Shrine: death's advocate, a champion pack of the act's monsters, closing in from off-screen. */
  private summonChampions(world: World) {
    const phase = phaseAt(stageOf(world), world.time - world.actStart);
    // The phase's fighters whose art is in (not its nests).
    const kinds = phase.monsters
      .map((m) => (typeof m === 'string' ? m : m.id))
      .filter((id) => monsterType(id).behaviour !== 'nest' && artIn(world, monsterType(id).look));
    if (!kinds.length) return;
    const kind: EnemyKind = kinds[Math.floor(simRandom() * kinds.length)];
    const centre = offscreenPoint(world);
    for (let i = 0; i < MONSTER_PACK; i++) {
      const angle = (i / MONSTER_PACK) * Math.PI * 2;
      spawnEnemy(world, kind, centre.x + SimMath.cos(angle) * 30, centre.y + SimMath.sin(angle) * 20, { rank: 'champion' });
    }

  }

  /** Exploding Shrine: D2 tosses out 5-10 exploding potions; they burst around the shrine one after another. */
  private explode(world: World, x: number, y: number, min: number) {
    const count = Math.max(1, min) + Math.floor(simRandom() * (min + 1));
    const damage = blastDamage(world);
    for (let i = 0; i < count; i++) {
      const angle = simRandom() * Math.PI * 2;
      const r = 60 + simRandom() * 180;
      const px = x + SimMath.cos(angle) * r;
      const py = y + SimMath.sin(angle) * r * 0.6;
      schedule(world, 0.15 + i * 0.12 + simRandom() * 0.1, () => {
        spawnMissile(world, 'explosivepotionexp', px, py);
        damageArea(world, px, py, 80, damage);
        play('shrine.explosion', { at: { x: px, y: py } });
      });
    }
  }

  /**
   * D2's overhead message over the player, fading out: printed at the foot of the HUD's centre column, just above the
   * hero's head, so a banner or the act's title card showing at the same time never draws over it (HOR-156).
   */
  private say(world: World, text: string) {
    if (text) world.events.push({ type: 'banner', text, overhead: true });
  }
}

/** Shrine blasts hit like monsters toughen: enough to clear the field around, if not elites. */
function blastDamage(world: World) {
  return BLAST * (1 + world.time / 200);
}

function remove(s: Shrine) {
  if (s.sprite.destroyed) return;
  s.sprite.destroy();
  s.glow.destroy();
  s.label.destroy();
}
