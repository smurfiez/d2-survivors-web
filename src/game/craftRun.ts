// Tools of the Trade's run (HOR-8111, docs/design/2026-11-16-tools-of-the-trade.md; its rules are craft.ts's): a Terror
// tier run of the class's banked hero on the River of Flame's floor, its every wave a pick's.
//
// - **The waves:** one at a time, each a tier's last wave's machinery (terrorWaves.ts, `of` 1) sized to about 70 s:
//   CRAFT_WAVE_SHARE of tier 100's waves, more with the handicap's +% monsters. The first at Terror 100's strength,
//   each after WAVE_STEP tiers deeper (craftTier): the tier's monster level, /players and caps, as a tier run's.
// - **Between waves** the field lulls and the run pauses on the pick (craftView.ts; Game.ts craftPick).
// - **The handicaps** play as the run's: the hero's side as gear mods put on her (craft.ts handicapMods), the monsters'
//   at their spawn (enemies.ts craftLife, craftMight), the elites' Terror affixes and the uniques' auras as a tier's
//   affixes, the shut belt as a tier's No Potions in the Belt, more elite packs on the field's pack rate.
// - **The lava pools** (lavaPools): ellipses on the floor no body steps into, in D2's own lava (PoolView); the hero, her mercenary and the monsters go
//   round them, a monster sliding along a pool's edge toward her rather than piling against it. Missiles fly over. None
//   near where the run begins.
// - **The final fight:** after the last pick, or a leave at any pick, The Smith (D2's super unique of Act I) comes, at a
//   Terror boss's strength for the tier the waves reached (enemies.ts statsAs 'actBoss', sized as Act IV's boss, as
//   Uber Tristram's three are, SMITH_LIFE times), with Griswold and Hephasto where a handicap brought them, all at once.
//   With the last of them down the run is won: the item is made (saveActions.ts craftClaim).
// - **No experience and no gold:** a kill drops its potion as ever and very rarely an item. The run's essences (the
//   mode's two and Larzuk's) come from its waves' ends and its smiths alone (WAVE_DROPS, SMITH_DROPS: the endgame
//   economy's, decided 17 Nov; the smiths' by the waves played, HOR-9023), Magic Find raising none of them. No Burning
//   Essence of Terror: only Terror pays those.
import { Container, Graphics, Sprite } from 'pixi.js';
import { missileManifest, takeMissile, type MissileAnim } from './missiles.ts';
import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { ACTS } from './acts/index.ts';
import { CRAFT_PICKS, CRAFT_UNLOCK, craftHandicaps, type CraftState, type Handicaps, noHandicaps } from './craft.ts';
import { spawnEnemy } from './enemies.ts';
import { makeEssence, type EssenceBase } from './items.ts';
import { emptyDemand, demandType, type Demand } from './monsterBank.ts';
import { layItem, MAX_ITEM_LEVEL } from './pickups.ts';
import { tierBossLevel, tierItemLevel, tierLevel } from './terror.ts';
import { startWaves, tierMonsters, WAVE_FIELD, WAVE_FIELD_FROM, WAVES, type Waves } from './terrorWaves.ts';
import type { Enemy, World } from './types.ts';

/** Its act: Act IV, whose River of Flame its stage is (acts/craft.ts). */
export const CRAFT_ACT = 3;
export { CRAFT_NAME, CRAFT_STAGE, CRAFT_ZONE } from './acts/craft.ts';

/**
 * How many tiers deeper each wave plays than the last (the design's step, measured with the balance harness:
 * docs/balance/2026-11-17-tools-of-the-trade.md): the seventh wave at Terror 100 + 6 steps.
 */
export const WAVE_STEP = 25;
/** The tier wave `wave` (0 the first) plays at. */
export const craftTier = (wave: number) => CRAFT_UNLOCK + Math.max(0, wave) * stepNow();

/** WAVE_STEP, or in a dev build the balance harness's step to measure (tools/harness/depth.ts --craft-step). */
const stepNow = () => (import.meta.env.DEV ? ((globalThis as { __craftStep?: number }).__craftStep ?? WAVE_STEP) : WAVE_STEP);

/** A wave's monsters as tier 100's waves (tierMonsters / WAVES, 470 each): two of them, about 70 s for a hero there. */
export const CRAFT_WAVE_SHARE = 2;

/** Wave `wave`'s monsters with `monsters` percent more (the handicap's). */
export const craftWaveSize = (monsters: number) => Math.round(((CRAFT_WAVE_SHARE * tierMonsters(CRAFT_UNLOCK)) / WAVES) * (1 + Math.max(0, monsters) / 100));

/**
 * The longest a wave holds its pick back (terrorWaves.ts Waves.most): its monsters all come in about 20 s, and a hero at
 * Terror 100's pace clears the 940 in about 70; one far slower moves on with its leftovers standing, as a tier's first
 * eight waves do, rather than waiting on a straggler.
 */
export const CRAFT_WAVE_MOST = 150;

/** The most standing for wave `wave`'s batches: a tier's first wave's, climbing to its ninth's by the seventh. */
export const craftField = (wave: number) => Math.round(WAVE_FIELD_FROM + ((WAVE_FIELD - WAVE_FIELD_FROM) * Math.min(wave, CRAFT_PICKS - 1)) / (CRAFT_PICKS - 1));

/** The Smith's life over a tier act boss's at his level (measured with the harness: the design leaves it to it). */
export const SMITH_LIFE = 1;
/** Griswold's and Hephasto's, beside him. */
export const SMITHS_LIFE = 0.6;

/** The three smiths, as the final fight brings them: D2's super uniques, their monstats rows. */
export const SMITHS = [
  { name: 'The Smith', monster: 'smith' },
  { name: 'Griswold', monster: 'griswold' },
  { name: 'Hephasto the Armorer', monster: 'hephasto' },
] as const;

/** A lava pool: its centre on the floor and its radius (on the floor, whose y is half its x on screen). */
export interface Pool {
  x: number;
  y: number;
  r: number;
}

/** The run's craft as the world holds it (World.craft). */
export interface CraftWorld {
  state: CraftState;
  /** The wave playing (0 the first), or the last one played once the picks are done. */
  wave: number;
  /** A wave has just ended: the pick waits (Game.ts opens it). */
  between: boolean;
  /** The handicaps the picks have brought, stacked. */
  handicaps: Handicaps;
  /** The hero-side mods put on her, as they stand: what the next pick takes off before it puts the new ones on. */
  onHero: { stat: string; value: number }[];
  /** The final fight has begun: its smiths once they've come. */
  final: boolean;
  smiths?: Enemy[];
  /** When the smiths came (world time). */
  smithsAt?: number;
  /** The waves whose end came (craftWaveLoot), one ended on its clock too: what the smiths' drops scale by (smithDropChance). */
  ended: number;
  /** The run's essences dropped so far, by name: what the harness measures their rates by. */
  found: Record<string, number>;
  /** All the smiths are down: the item is the hero's. */
  won?: true;
  /** Where the run began: no pool near it. Set where she stands as its first frame plays (`placed`). */
  origin: { x: number; y: number };
  placed?: true;
}

/** A new run's craft (Game.ts enterTier), the hero at `origin`. */
export function craftWorld(state: CraftState, origin: { x: number; y: number }): CraftWorld {
  return { state, wave: 0, between: false, handicaps: noHandicaps(), onHero: [], final: false, ended: 0, origin: { ...origin }, found: {} };
}

/** Wave `craft.wave`'s waves (stage.ts startAct, nextCraftWave): one wave, sized and fielded as the craft's. */
export function craftWaves(craft: CraftWorld, tier: number, kills: number, now: number): Waves {
  const size = craftWaveSize(craft.handicaps.monsters);
  return { ...startWaves(tier, kills, now), size, of: 1, overlap: true, most: CRAFT_WAVE_MOST, field: craftField(craft.wave), label: { wave: craft.wave + 1, of: CRAFT_PICKS } };
}

/**
 * The act's clock for wave `wave` (stage.ts): a minute of Act IV's a wave, so each wave plays the act's next phase's
 * monsters as a tier's clock walks them (the Outer Steppes' first, the Chaos Sanctuary's last).
 */
export const craftClock = (wave: number) => 60 * Math.max(0, wave) + 30;

/** The tier run's tier and monster level for the craft's wave (Game.ts on each new wave). */
export function waveTier(world: World) {
  if (!world.craft || !world.terror) return;
  const tier = craftTier(world.craft.wave);
  world.terror.tier = tier;
  world.terror.level = tierLevel(tier);
}

/** The run's Terror affixes as its handicaps make them: the elites' mods, the uniques' auras, the shut belt. */
export function craftAffixes(h: Handicaps): string[] {
  return [...h.affixes, ...h.auras, ...(h.noBelt ? ['nobelt'] : [])];
}

/** The handicaps the craft's picks have brought, stacked onto the world: its affixes too. */
export function takeHandicaps(world: World) {
  const craft = world.craft;
  if (!craft) return;
  craft.handicaps = craftHandicaps(craft.state);
  if (world.terror) world.terror.affixes = craftAffixes(craft.handicaps);
}

/** What a monster's life is times in the run (enemies.ts spawnEnemy): the handicap's +% life. */
export const craftLife = (world: Pick<World, 'craft'>) => 1 + (world.craft?.handicaps.monsterLife ?? 0) / 100;
/** What its damage is times: the handicap's +% damage. */
export const craftMight = (world: Pick<World, 'craft'>) => 1 + (world.craft?.handicaps.monsterDamage ?? 0) / 100;
/** What the field's elite packs come at, times: the handicap's +% packs. */
export const craftPacks = (world: Pick<World, 'craft'>) => 1 + (world.craft?.handicaps.packs ?? 0) / 100;
/** What a heal is worth (a potion, Replenish Life): the handicap's -% Healing. */
export const craftHealing = (world: Pick<World, 'craft'>) => Math.max(0, 1 + (world.craft?.handicaps.healing ?? 0) / 100);

/** The aura a unique of the run bears in place of its own: one of the handicaps' auras, drawn, or null for none. */
export function craftAura(world: Pick<World, 'craft'>): string | null {
  const auras = world.craft?.handicaps.auras ?? [];
  if (!auras.length) return null;
  return auras[auras.length === 1 ? 0 : Math.min(auras.length - 1, Math.floor(simRandom() * auras.length))];
}

// ——— The lava pools ———

/** A cell of the floor that may hold one pool, its side on the floor. */
const POOL_CELL = 720;
/** A cell's chance of a pool, and a pool's radius. */
const POOL_CHANCE = 0.45;
const POOL_RADIUS: [number, number] = [70, 150];
/** No pool's edge within this of where the run began: the hero arrives on open ground. */
const POOL_CLEAR = 320;
/** The floor's y is half its x on screen (scenery.ts FLOOR_Y). */
const FLOOR_Y = 2;
/** How fast a monster slides along a pool's edge, of its speed (scenery.ts SLIDE's way). */
const SLIDE = 1;

/** murmur3's finaliser. */
function mix(h: number) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A cell's number in [0, 1) from the craft's seed, its column and row, and `salt`. */
const cellDraw = (seed: number, cx: number, cy: number, salt: number) => mix(seed ^ mix(Math.imul(cx, 0x9e3779b1) ^ mix(Math.imul(cy, 0x7feb352d) ^ salt))) / 4294967296;

/** The pool of cell (cx, cy), or null: the same for every page, from the craft's seed. */
export function poolOf(seed: number, origin: { x: number; y: number }, cx: number, cy: number): Pool | null {
  if (cellDraw(seed, cx, cy, 1) >= POOL_CHANCE) return null;
  const r = POOL_RADIUS[0] + cellDraw(seed, cx, cy, 2) * (POOL_RADIUS[1] - POOL_RADIUS[0]);
  const x = origin.x + (cx + 0.2 + cellDraw(seed, cx, cy, 3) * 0.6) * POOL_CELL;
  const y = origin.y + ((cy + 0.2 + cellDraw(seed, cx, cy, 4) * 0.6) * POOL_CELL) / FLOOR_Y;
  if (SimMath.hypot(x - origin.x, (y - origin.y) * FLOOR_Y) < POOL_CLEAR + r) return null;
  return { x, y, r };
}

/** The pools within `reach` (on the floor) of (x, y). */
export function poolsNear(craft: Pick<CraftWorld, 'state' | 'origin'>, x: number, y: number, reach: number): Pool[] {
  const out: Pool[] = [];
  const { origin } = craft;
  const c0 = Math.floor((x - origin.x - reach) / POOL_CELL);
  const c1 = Math.floor((x - origin.x + reach) / POOL_CELL);
  const r0 = Math.floor(((y - origin.y) * FLOOR_Y - reach) / POOL_CELL);
  const r1 = Math.floor(((y - origin.y) * FLOOR_Y + reach) / POOL_CELL);
  for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) {
    const pool = poolOf(craft.state.seed, origin, cx, cy);
    if (pool) out.push(pool);
  }
  return out;
}

/** Whether (x, y) lies in a pool, `room` from its edge counted in. */
export function inPool(craft: Pick<CraftWorld, 'state' | 'origin'>, x: number, y: number, room = 0): boolean {
  return poolsNear(craft, x, y, POOL_RADIUS[1] + room).some((p) => SimMath.hypot(x - p.x, (y - p.y) * FLOOR_Y) < p.r + room);
}

/**
 * `spot` moved out of every pool, `room` past its edge, each straight out from the pool's centre (HOR-8808: the blue
 * portal where The Smith fell could stand in the lava, the hero stopped at its edge). A few passes, as pools may lie
 * close; from the craft's seed and the spot alone, so the same on every page and in its replay.
 */
export function offPools(craft: Pick<CraftWorld, 'state' | 'origin'>, spot: { x: number; y: number }, room: number): { x: number; y: number } {
  const out = { ...spot };
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const p of poolsNear(craft, out.x, out.y, POOL_RADIUS[1] + room)) if (pushOut(out, p, p.r + room)) moved = true;
    if (!moved) break;
  }
  return out;
}

/** Moves `body` out of `pool` to `min` past its centre, on the floor; the floor normal if it had to. */
function pushOut(body: { x: number; y: number }, pool: Pool, min: number) {
  const dx = body.x - pool.x;
  const dy = (body.y - pool.y) * FLOOR_Y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return null;
  const d = Math.sqrt(d2) || 1;
  const n = d2 ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
  body.x = pool.x + n.x * min;
  body.y = pool.y + (n.y * min) / FLOOR_Y;
  return n;
}

/**
 * Keeps every body out of the pools near the hero, each frame after they move (Game.ts): the hero, her mercenary and the
 * walking monsters pushed out, a monster sliding along the edge whichever way round is shorter to her, so it steers round
 * rather than piles against the edge. A monster whose way to her crosses a pool turns aside before it reaches it.
 */
export function keepOutOfPools(world: World, dt: number) {
  const craft = world.craft;
  if (!craft) return;
  const { player } = world;
  if (!craft.placed) {
    craft.origin = { x: player.x, y: player.y };
    craft.placed = true;
  }
  const near = poolsNear(craft, player.x, player.y, 1800);
  if (!near.length) return;
  for (const p of near) pushOut(player, p, p.r + player.radius);
  // Her mercenary too, standing.
  const merc = world.merc?.standing ? world.merc.player : null;
  if (merc) for (const p of near) pushOut(merc, p, p.r + merc.radius);
  for (const e of world.enemies) {
    if (e.dead || e.rank === 'breakable' || e.retiring || e.heading) continue;
    for (const p of near) {
      // Too far from the pool to be pushed out of it or to turn aside at its edge (both want it nearer than its radius,
      // its own and 40 more), with room to spare for rounding: nothing to work out (HOR-9403: every monster against
      // every pool near her was a sixth of a craft's replay).
      const fx = e.x - p.x;
      const fy = (e.y - p.y) * FLOOR_Y;
      const far = p.r + e.radius + 41;
      if (fx * fx + fy * fy > far * far) continue;
      // Turning aside ahead of it: its way to her passes within the pool, and it's near the pool's edge.
      const dx = player.x - e.x;
      const dy = (player.y - e.y) * FLOOR_Y;
      const along = ((p.x - e.x) * dx + (p.y - e.y) * FLOOR_Y * dy) / (dx * dx + dy * dy || 1);
      const cx = e.x + dx * along - p.x;
      const cy = (e.y - p.y) * FLOOR_Y + dy * along;
      const ahead = along > 0 && along < 1 && cx * cx + cy * cy < (p.r + e.radius) ** 2;
      const edge = SimMath.hypot(e.x - p.x, (e.y - p.y) * FLOOR_Y) - p.r - e.radius;
      const n = pushOut(e, p, p.r + e.radius * 0.7) ?? (ahead && edge < 40 ? { x: (e.x - p.x) / (p.r + edge + e.radius), y: ((e.y - p.y) * FLOOR_Y) / (p.r + edge + e.radius) } : null);
      if (!n) continue;
      const side = Math.sign(-n.y * dx + n.x * dy) || 1;
      const step = e.speed * SLIDE * dt;
      e.x += -n.y * side * step;
      e.y += (n.x * side * step) / FLOOR_Y;
      e.sprite.position.set(e.x, e.y);
      e.sprite.zIndex = e.y;
    }
  }
}

/** D2's molten lava as its Volcano leaves it (missiles.json "volcano small fire", rock_lava_pool): a pool is made of it. */
export const POOL_ART = 'volcano small fire';
/** Its frames still whole (the rest are the lava cooling away), one a splat. */
const POOL_FRAMES = 4;
/** A splat's size on the floor, of D2's: 80×39 at this. */
const SPLAT_SCALE = 1.4;
/** The splats' spacing across and down the pool, in screen pixels: close enough that no floor shows between them. */
const SPLAT_STEP: [number, number] = [50, 22];

/**
 * Where a pool's splats lie, round its centre in screen pixels, each with its frame and whether it's mirrored: rows
 * across the pool's ellipse (its floor radius `r`, half as tall), staggered and a little jittered, none past its edge
 * less part of a splat's reach, so the lava fills the ground no body steps on and no more. The same pool always lies the same.
 */
export function poolSplats(pool: Pool): { x: number; y: number; frame: number; flip: boolean }[] {
  const seed = mix(Math.round(pool.x) ^ mix(Math.round(pool.y)));
  const draw = (i: number, salt: number) => mix(seed ^ mix(i * 0x9e3779b1 + salt)) / 4294967296;
  const [sx, sy] = SPLAT_STEP;
  // A splat's middle no nearer the edge than this, so its lava reaches the edge and barely past it.
  const rx = Math.max(0, pool.r - sx * 0.4);
  const ry = Math.max(0, pool.r / FLOOR_Y - sy * 0.4);
  const out: { x: number; y: number; frame: number; flip: boolean }[] = [];
  let i = 0;
  const rows = Math.max(0, Math.ceil(ry / sy));
  for (let row = -rows; row <= rows; row++) {
    // Each row as wide as the ellipse is there, its splats spread evenly from end to end, so its ends are lava too.
    const y = rows === 0 ? 0 : (row / rows) * ry;
    const half = rx * Math.sqrt(Math.max(0, 1 - (y / (ry || 1)) ** 2));
    const n = Math.max(1, Math.ceil((2 * half) / sx) + 1);
    for (let k = 0; k < n; k++, i++) {
      const x = n === 1 ? 0 : -half + (2 * half * k) / (n - 1);
      // Jittered inward only, so none goes past the edge.
      const jx = (draw(i, 1) - 0.5) * sx * 0.3;
      const jy = (draw(i, 2) - 0.5) * sy * 0.3;
      const inside = ((x + jx) / (rx || 1)) ** 2 + ((y + jy) / (ry || 1)) ** 2 <= 1;
      out.push({ x: inside ? x + jx : x, y: inside ? y + jy : y, frame: Math.floor(draw(i, 3) * POOL_FRAMES), flip: draw(i, 4) < 0.5 });
    }
  }
  // The back rows first, as D2 draws what lies further up the screen first.
  return out.sort((a, b) => a.y - b.y);
}

/**
 * The pools as drawn (HOR-8682: they were flat vector ellipses): each a cluster of D2's own molten lava, laid under the
 * bodies near the hero and taken up far from her. Until its art is in, none shows; an extraction without it keeps the
 * plain ellipses.
 */
export class PoolView {
  private drawn = new Map<string, Container>();
  private readonly layer: Container;
  private art: MissileAnim | null = null;
  private artState: 'none' | 'loading' | 'in' | 'missing' = 'none';

  constructor(layer: Container) {
    this.layer = layer;
  }

  private loadArt() {
    this.artState = 'loading';
    void missileManifest()
      .then((manifest) => manifest?.[POOL_ART])
      .then((info) => (info ? takeMissile(info) : null))
      .then((anim) => {
        this.art = anim;
        this.artState = anim ? 'in' : 'missing';
      })
      .catch(() => (this.artState = 'missing'));
  }

  update(world: World) {
    const craft = world.craft;
    if (!craft) return this.clear();
    if (this.artState === 'none') this.loadArt();
    if (this.artState === 'loading') return;
    const { player } = world;
    const near = poolsNear(craft, player.x, player.y, 2400);
    const keys = new Set<string>();
    for (const p of near) {
      const key = `${Math.round(p.x)},${Math.round(p.y)}`;
      keys.add(key);
      if (this.drawn.has(key)) continue;
      const pool = this.art ? this.lava(p, this.art) : plainPool(p);
      pool.position.set(p.x, p.y);
      pool.zIndex = -1e7;
      this.layer.addChild(pool);
      this.drawn.set(key, pool);
    }
    for (const [key, g] of this.drawn) {
      if (keys.has(key)) continue;
      g.destroy({ children: true });
      this.drawn.delete(key);
    }
  }

  /** A pool of D2's lava splats (poolSplats). */
  private lava(p: Pool, art: MissileAnim) {
    const pool = new Container();
    const frames = art.frames[0];
    for (const splat of poolSplats(p)) {
      const sprite = new Sprite(frames[Math.min(frames.length - 1, splat.frame)]);
      sprite.anchor.set(art.anchorX, art.anchorY);
      sprite.scale.set(splat.flip ? -SPLAT_SCALE : SPLAT_SCALE, SPLAT_SCALE);
      sprite.position.set(splat.x, splat.y);
      pool.addChild(sprite);
    }
    return pool;
  }

  clear() {
    for (const g of this.drawn.values()) g.destroy({ children: true });
    this.drawn.clear();
  }
}

/** A pool without D2's art (an extraction from before it): molten rock as plain ellipses. */
function plainPool(p: Pool) {
  const g = new Graphics();
  g.ellipse(0, 0, p.r + 10, (p.r + 10) / FLOOR_Y).fill({ color: 0x2a0d05, alpha: 0.9 });
  g.ellipse(0, 0, p.r, p.r / FLOOR_Y).fill({ color: 0xc23a00, alpha: 0.95 });
  g.ellipse(0, -2, p.r * 0.7, (p.r * 0.7) / FLOOR_Y).fill({ color: 0xff7a10, alpha: 0.85 });
  return g;
}

// ——— The final fight ———

/** The smiths the craft's handicaps bring: The Smith, Griswold at 1, Hephasto too at 2. */
export const smithsFor = (h: Pick<Handicaps, 'smiths'>) => SMITHS.slice(0, 1 + Math.max(0, Math.min(2, h.smiths)));

/** What the final fight's art needs (stage.ts requestAssets). */
export function smithsDemand(world: Pick<World, 'craft'>): Demand {
  const demand = emptyDemand();
  for (const s of smithsFor(world.craft?.handicaps ?? noHandicaps())) demandType(demand, s.monster, { leads: 'alone' });
  return demand;
}

/** How far from the hero they come, and how far apart. */
const SMITH_REACH = 260;
const SMITH_SPREAD = 70;

/**
 * The smiths come (the Director, once the final fight begins): at a Terror boss's strength for the tier the waves
 * reached, sized as Act IV's boss, each where no pool lies, ahead of the hero.
 */
export function smithsCome(world: World) {
  const craft = world.craft;
  if (!craft || !world.terror || craft.smiths) return;
  const tier = world.terror.tier;
  const angle = simRandom() * Math.PI * 2;
  craft.smiths = smithsFor(craft.handicaps).map((def, i) => {
    let spot = { x: world.player.x + SimMath.cos(angle + i * 0.6) * SMITH_REACH, y: world.player.y + (SimMath.sin(angle + i * 0.6) * SMITH_REACH) / FLOOR_Y };
    for (let k = 0; k < 12 && inPool(craft, spot.x, spot.y, 40); k++) spot = { x: spot.x + SMITH_SPREAD, y: spot.y };
    const e = spawnEnemy(world, def.monster, spot.x, spot.y, { rank: 'boss', name: def.name, superUnique: true, statsAs: 'actBoss', sizedAs: ACTS[CRAFT_ACT].boss.monster, tierLevel: tierBossLevel(tier), balanceAct: CRAFT_ACT });
    e.life = e.maxLife *= i === 0 ? SMITH_LIFE : SMITHS_LIFE;
    e.smith = true;
    return e;
  });
  world.events.push({ type: 'banner', text: craft.smiths.length > 1 ? 'The smiths have come' : 'The Smith has come', key: 'craft-smith' });
}

/** Whether the final fight is won: every smith down. */
export const smithsSlain = (world: Pick<World, 'craft'>) => !!world.craft?.smiths?.length && world.craft.smiths.every((e) => e.dead && e.life <= 0);

// ——— The run's drops ———

/** The run's three essences: the mode's two and Larzuk's Essence. */
export type CraftEssence = Exclude<EssenceBase, 'Burning Essence of Terror'>;

// By their names written out (items.ts HATRED_ESSENCE, DESTRUCTION_ESSENCE, ESSENCE; tests/craftRun.test.ts holds them
// alike): read as this module loads, before a test's stand-in for items.ts has them.
/**
 * A wave's end drops each essence on its own roll (docs/balance/2026-11-17-endgame-economy.md, "Tools of the Trade's
 * currency", decided 17 Nov): `perWave` times the wave's number (1 the first) plus `flat`. A Festering Essence of
 * Destruction and a Charged Essence of Hatred at the wave's number × 4% each (the seventh's 28%), Larzuk's Essence at 3%
 * each wave. Magic Find raises the cards' tier only, never these. The Festering's was × 2.5% and the Charged's × 3% (× 1.5%
 * till the owner's call of 18 Nov, docs/balance/2026-11-18-craft-economy.md) till HOR-9023, the owner's call of 3 Dec
 * ("yes, make waves pay off more"): a run left after one wave for The Smith's sure Festering paid more an hour than
 * the seven waves (docs/balance/2026-12-03-tot-wave-payout.md).
 */
export const WAVE_DROPS: Record<CraftEssence, { perWave: number; flat: number }> = {
  'Festering Essence of Destruction': { perWave: 0.04, flat: 0 },
  'Charged Essence of Hatred': { perWave: 0.04, flat: 0 },
  "Larzuk's Essence": { perWave: 0, flat: 0.03 },
};
/** Wave `wave`'s (1 the first) chance of `base`. */
export const waveDropChance = (base: CraftEssence, wave: number) => Math.min(1, WAVE_DROPS[base].perWave * Math.max(0, wave) + WAVE_DROPS[base].flat);

/**
 * Each smith's drops as he falls, in SMITHS' order, a chance each (1 a sure one) after all CRAFT_PICKS waves: The Smith
 * a Festering Essence always, a Charged Essence 1 in 4 and Larzuk's Essence 1 in 4; Griswold and Hephasto, whom a
 * handicap brings, one of each of the mode's two (the economy's, decided 17 Nov). Faced sooner, every chance is
 * scaled by the waves the run played (smithDropChance, HOR-9023, the owner's call of 3 Dec): after one wave The Smith's
 * Festering is 1 in 7.
 */
export const SMITH_DROPS: readonly Record<CraftEssence, number>[] = [
  { 'Festering Essence of Destruction': 1, 'Charged Essence of Hatred': 0.25, "Larzuk's Essence": 0.25 },
  { 'Festering Essence of Destruction': 1, 'Charged Essence of Hatred': 1, "Larzuk's Essence": 0 },
  { 'Festering Essence of Destruction': 1, 'Charged Essence of Hatred': 1, "Larzuk's Essence": 0 },
];

/**
 * A smith's (`smith`, in SMITHS' order) chance of `base` as he falls, the run's waves `played` before the final fight
 * (CraftWorld.ended): SMITH_DROPS' times the waves played over CRAFT_PICKS (HOR-9023, the owner, 3 Dec: "yes, make
 * waves pay off more"). Facing The Smith after a wave or two paid his sure Festering a minute, where the seven waves
 * paid 1.7 in nine and a half (docs/balance/2026-12-03-tot-wave-payout.md).
 */
export const smithDropChance = (smith: number, base: CraftEssence, played: number) =>
  ((SMITH_DROPS[smith]?.[base] ?? 0) * Math.min(CRAFT_PICKS, Math.max(0, played))) / CRAFT_PICKS;

/**
 * The most of `base` a run can find: one a wave that drops it (CRAFT_PICKS waves) and one a smith who does, each drop
 * a single essence. The server's bound on a craft run's essences (online/itemCheck.ts essencesMost).
 */
export const craftDropsMost = (base: CraftEssence) =>
  (WAVE_DROPS[base].perWave > 0 || WAVE_DROPS[base].flat > 0 ? CRAFT_PICKS : 0) + SMITH_DROPS.filter((drops) => drops[base] > 0).length;

/** An elite's chance of an item over a horde monster's. */
export const ELITE_DROPS = 5;
/** An item's chance on a kill: very rare (the design: "in this mode is very rare to get item drops"). */
export const CRAFT_ITEM = 1 / 3000;

/** Lays one essence of `base` at (x, y), counted in the run's tally. */
function dropCraftEssence(world: World, base: CraftEssence, x: number, y: number, level: number) {
  if (world.craft) world.craft.found[base] = (world.craft.found[base] ?? 0) + 1;
  layItem(world, makeEssence(level, 1, base), x, y, false, 'essence');
}

/**
 * Wave `wave`'s (0 the first) end (stage.ts, as the pick waits): counted (CraftWorld.ended), and its essences, each on
 * its own roll (WAVE_DROPS), at the hero's feet, so the next step picks them up.
 */
export function craftWaveLoot(world: World, wave: number) {
  const { player } = world;
  if (world.craft) world.craft.ended++;
  const level = tierItemLevel(world.terror?.level ?? MAX_ITEM_LEVEL);
  for (const base of Object.keys(WAVE_DROPS) as CraftEssence[]) {
    if (simRandom() >= waveDropChance(base, wave + 1)) continue;
    const angle = simRandom() * Math.PI * 2;
    dropCraftEssence(world, base, player.x + SimMath.cos(angle) * 12, player.y + (SimMath.sin(angle) * 12) / FLOOR_Y, level);
  }
}

/**
 * What a kill in the run drops (combat.ts kill, in place of a run's gold, experience and items): very rarely an item
 * (`item`, the run's own drop), an elite's ELITE_DROPS times as often; and a smith's essences as he falls
 * (SMITH_DROPS, by the waves the run played: smithDropChance). No other kill drops an essence: the waves' ends pay them
 * (craftWaveLoot).
 */
export function craftLoot(world: World, e: Enemy, spot: () => { x: number; y: number }, level: number, item: (at: { x: number; y: number }) => void) {
  const smith = e.smith ? (world.craft?.smiths?.indexOf(e) ?? -1) : -1;
  for (const base of Object.keys(SMITH_DROPS[smith] ?? {}) as CraftEssence[]) {
    const chance = smithDropChance(smith, base, world.craft?.ended ?? 0);
    if (chance <= 0 || (chance < 1 && simRandom() >= chance)) continue;
    const at = spot();
    dropCraftEssence(world, base, at.x, at.y, level);
  }
  const elite = e.rank === 'champion' || e.rank === 'boss' ? ELITE_DROPS : 1;
  if (simRandom() < CRAFT_ITEM * elite) item(spot());
}
