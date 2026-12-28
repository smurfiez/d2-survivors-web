import { Container, RenderTexture, Sprite, Texture, type Renderer } from 'pixi.js';
import { rememberOrigin } from './textureOrigins.ts';
import { DEBUG } from './config.ts';
import type { MissileLight } from './missiles.ts';
import type { Enemy, Missile, World } from './types.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { areaKey } from './areas.ts';
import type { MonsterType } from './bestiary.ts';

// D2 measures light radii in subtiles (a fifth of a floor tile): the player's is 13 at base, a Fire Bolt's 7.
// A circle on the isometric floor shows on screen as a 2:1 ellipse, a subtile 16√2 px across it sideways.
const SUBTILE = 16 * Math.SQRT2;
const PLAYER_LIGHT: MissileLight = { radius: 13, color: 0xffffff };
// What the stand-in shapes cast when no D2 art is extracted: missiles.txt's lights for the same spells.
// By projectile kind; kinds without an entry cast no stand-in light.
const PLACEHOLDER_LIGHTS: Partial<Record<string, MissileLight>> = {
  fireBolt: { radius: 7, color: 0xffb240 },
  iceBolt: { radius: 7, color: 0x5151ff },
  chargedBolt: { radius: 3, color: 0xffffff, flicker: 4 },
  frozenOrb: { radius: 6, color: 0x5151ff },
  iceShard: { radius: 4, color: 0x5151ff },
};
const FIRE_LIGHT: MissileLight = { radius: 5, color: 0xffb240, flicker: 4 };
/**
 * A chest's glow on the floor, relative to a missile's (HOR-388): a lamp's, not a fire's. The field's braziers, torches
 * and shrines and the monsters' lights glow as much (HOR-4915).
 */
const CHEST_GLOW = 0.5;
/** D2 gives every unique (a random one or a super unique) a light of 7 subtiles, in its monstats2 colour. */
const UNIQUE_LIGHT = 7;
const MAX_LIGHTS = 64;
// Both maps are drawn at a quarter of the screen's size: they're all soft gradients.
const MAP_DOWNSCALE = 4;
// Flicker: how fast the light wavers, and how far each point of missiles.txt Flicker dims and shrinks it.
const FLICKER_RATE = 9;
const FLICKER_DIM = 0.07;
const FLICKER_SHRINK = 0.03;
// One-shot missiles (explosions, hits) fade their light out over the last part of their animation.
const FADE_SHARE = 0.4;
// A zone's flames burn out over its last moments (effects.ts fades them the same way).
const ZONE_FADE = 0.4;

export interface ActLight {
  /** What the light map holds where no light reaches: 0xffffff is D2's fully lit outdoors. */
  ambient: number;
  /** How much the glow map brightens the floor where it's fully lit: overlapping fires saturate at this. */
  glow: number;
  /** The player's own glow, relative to a missile's. */
  player: number;
  /** A colour the whole light map is multiplied by, lights included (Hardcore's night's red); white where unset. */
  tint?: number;
}

// Each act's light before areas had their own (HOR-4915): an extraction without levels.txt's (areaAmbient), and the
// camp's (campLight).
const ACTS: ActLight[] = [
  { ambient: 0xd6d6d6, glow: 0.3, player: 0.15 },
  { ambient: 0xdedad2, glow: 0.26, player: 0.12 },
  { ambient: 0xb4bab0, glow: 0.34, player: 0.18 },
  { ambient: 0x7e625a, glow: 0.42, player: 0.22 },
  { ambient: 0xd8dbe4, glow: 0.3, player: 0.15 },
];
/**
 * An outdoor area at night (HOR-3538: Hardcore's camp), as D2's outdoors have day and night: dark past the lights, the
 * hero's light radius and the fires', glowing as Act IV's. Its dark is a deep red and a faint red lies over the lit
 * ground too (`tint`), so Hardcore's camp reads grim at a glance (the owner, 27 Oct: subtle, not aggressive).
 */
export const NIGHT: ActLight = { ambient: 0x36222a, glow: 0.42, player: 0.22, tint: 0xffe8e4 };

/**
 * The camp's light (HOR-3672): Act I's, its town by day, the bonfire and torches lighting the floor about them and the
 * hero carrying her glow. `ambient` darkens it, for Hardcore's grim camp (HOR-3538).
 */
export const campLight = (ambient = ACTS[0].ambient): ActLight => ({ ...ACTS[0], ambient });

/** A light something on the map gives off where it stands: a map's fires, the field's braziers and shrines, a beacon. */
export interface PlacedLight {
  x: number;
  y: number;
  light: MissileLight;
}

/** levels.txt's light for each act's areas (SceneryManifest areaLights): by act, areaKey(name) → Intensity and colour. */
export type AreaLights = Record<string, { intensity: number; red: number; green: number; blue: number }>[];

/**
 * The outdoors' light before day and night (HOR-4915), of 255: D2's afternoon. The fires' glow and the hero's own light
 * are at their day's below an area this lit (lightOf).
 */
const DAY = 214;
/** D2 holds Act V's day to 170 of 255, and lights the Arreat Summit at a fixed 200 (its colour still turns). */
const ACT5_DAY = 170;
const SUMMIT = 200;

// D2's day (HOR-4919), where levels.txt leaves an area's light to it (all three colours 0): an angle round 360 degrees,
// 0 the day's start, 180 sunset. It steps 128 ticks a degree at 25 frames a second; from NIGHT_FROM to NIGHT_TO it steps
// twice as fast (ten times in Act III), and Act IV's sixteen times all day. About 13.7 minutes of day, 3.4 of dusk, 5.1
// of night (1 in Act III) and 3.4 of dawn: 25.6 minutes a day.
const DAY_RATE = 25 / 128;
const NIGHT_FROM = 200;
const NIGHT_TO = 320;
/** D2's day's colours by angle, lerped between in turn: noon (the day's start), afternoon, sunset, night, sunrise, morning. */
const DAY_KEYS: [number, number][] = [
  [0, 0xffffff],
  [160, 0xffffff],
  [180, 0xc298c1],
  [200, 0x7d90f3],
  [320, 0x7d90f3],
  [340, 0xd0b883],
  // D2 snaps from the morning's orange to noon's white as the angle comes round to 0; this eases into it.
  [360, 0xffffff],
];
/**
 * The deepest night, of 255 (HOR-4919): D2's day goes as dark as 64 in its blue (lum 37), which would hide a horde. Its
 * light below DAY_KNEE (Act V's day) is squeezed into NIGHT_FLOOR-DAY_KNEE, so its night is a bluer dusk. 110 at first;
 * a fight at night on the preview read too dark (the owner, 30 Oct).
 */
export const NIGHT_FLOOR = 145;
const DAY_KNEE = ACT5_DAY;
const D2_DEEPEST = (lum(0x7d90f3) * 64) / 255;
/**
 * The least an area is lit, of 255 (HOR-4915): D2's dungeons are 0, black past the lights, and the City of the Damned 40.
 * A horde is read across the whole screen, so they're held to about two fifths of full: 85 (a third) at first read too
 * dark on the preview (the owner, 30 Oct).
 */
export const DUNGEON_FLOOR = 105;
/** Seconds the light takes to ease most of the way (to 1/e) into a new area's as she crosses into it. */
const AREA_EASE = 1.5;
// How the glow and the hero's own light strengthen as an area darkens: as the day's outdoors at DAY, as Act IV's old
// light (lum 105) at DARK, and on past it for the dungeons.
const DARK = 105;
const GLOW_DAY = 0.3;
const GLOW_DARK = 0.42;
const PLAYER_DAY = 0.15;
const PLAYER_DARK = 0.22;

/**
 * The light an area is lit by where no light reaches (HOR-4915), as a 0xRRGGBB ambient: levels.txt's Intensity in its
 * Red/Green/Blue for an area that sets one (Act IV's flat white by area, the Arcane Sanctuary's, the dungeons'), held
 * to DUNGEON_FLOOR; else its act's day at `angle` (dayAmbient, HOR-4919). `act` is 0-based; `lights` absent (an
 * extraction from before) is the act's old light.
 */
export function areaAmbient(act: number, name: string, lights: AreaLights | undefined, angle: number): number {
  if (!lights) return (ACTS[act] ?? ACTS[0]).ambient;
  const key = areaKey(name);
  const level = lights[act]?.[key] ?? lights.find((areas) => areas?.[key])?.[key];
  if (!level) return dayAmbient(angle, act, name);
  const intensity = Math.max(level.intensity, DUNGEON_FLOOR);
  const channel = (c: number) => Math.round((c * intensity) / 255);
  return (channel(level.red) << 16) | (channel(level.green) << 8) | channel(level.blue);
}

/**
 * The outdoors at `angle` of D2's day (HOR-4919), as a 0xRRGGBB ambient: D2's brightness, 128 + 128·sin(angle) by day
 * and half that swing by night (128-255, then 64-128), Act V's held to 170 and the Arreat Summit's at 200, in the day's
 * colour (DAY_KEYS); then its dark lifted to NIGHT_FLOOR.
 */
export function dayAmbient(angle: number, act: number, name: string): number {
  const sin = Math.sin((angle * Math.PI) / 180);
  const cap = act === 4 ? ACT5_DAY : 255;
  const intensity = areaKey(name) === 'arreat summit' ? SUMMIT : Math.min(cap, Math.max(0, Math.round(128 + (angle < 180 ? 128 : 64) * sin)));
  const shown = channels(dayColour(angle)).map((c) => (c * intensity) / 255);
  const level = lum(rgb(shown));
  if (level >= DAY_KNEE || level <= 0) return rgb(shown);
  const lifted = NIGHT_FLOOR + ((Math.max(level, D2_DEEPEST) - D2_DEEPEST) * (DAY_KNEE - NIGHT_FLOOR)) / (DAY_KNEE - D2_DEEPEST);
  return rgb(shown.map((c) => Math.min(255, (c * lifted) / level)));
}

/** D2's day's colour at `angle`, lerped between its keys. */
export function dayColour(angle: number): number {
  const a = ((angle % 360) + 360) % 360;
  let i = 0;
  while (DAY_KEYS[i + 1][0] <= a) i++;
  const [from, a0] = [channels(DAY_KEYS[i][1]), DAY_KEYS[i][0]];
  const [to, a1] = [channels(DAY_KEYS[i + 1][1]), DAY_KEYS[i + 1][0]];
  const k = (a - a0) / (a1 - a0);
  return rgb(from.map((c, j) => c + (to[j] - c) * k));
}

/** Where a run's day starts (HOR-4919): an angle hashed from its cosmetic seed (World.light), never the run's random. */
export function dayStart(seed: number): number {
  let h = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) % 360;
}

/** D2's day `seconds` of game time on from `angle`, in `act` (0-based): its night steps faster, Act III's and IV's more. */
export function turnDay(angle: number, seconds: number, act: number): number {
  let a = angle;
  let left = seconds;
  while (left > 0) {
    const night = a >= NIGHT_FROM && a < NIGHT_TO;
    const rate = DAY_RATE * (act === 3 ? 16 : !night ? 1 : act === 2 ? 10 : 2);
    const edge = a < NIGHT_FROM ? NIGHT_FROM : a < NIGHT_TO ? NIGHT_TO : 360;
    const toEdge = (edge - a) / rate;
    if (left < toEdge) return a + left * rate;
    left -= toEdge;
    a = edge % 360;
  }
  return a;
}

/** An ambient's ActLight: the darker the area, the stronger the fires' glow and the hero's own. */
export function lightOf(ambient: number): ActLight {
  const dark = Math.max(0, (DAY - Math.round(lum(ambient))) / (DAY - DARK));
  return { ambient, glow: GLOW_DAY + (GLOW_DARK - GLOW_DAY) * dark, player: PLAYER_DAY + (PLAYER_DARK - PLAYER_DAY) * dark };
}

const uniqueLights = new WeakMap<MonsterType, MissileLight>();
const WHITE_UNIQUE: MissileLight = { radius: UNIQUE_LIGHT, color: 0xffffff };

/**
 * The light a monster gives off (HOR-4915), as D2's: its monstats2 Light in its colour, and every unique (a random one
 * or a super unique) 7 subtiles in that colour, whatever its own.
 */
export function monsterLight(enemy: Pick<Enemy, 'rank' | 'type'>): MissileLight | null {
  const own = enemy.type.light;
  if (enemy.rank !== 'boss') return own && own.radius > 0 ? own : null;
  if (!own) return WHITE_UNIQUE;
  let light = uniqueLights.get(enemy.type);
  if (!light) uniqueLights.set(enemy.type, (light = { radius: UNIQUE_LIGHT, color: own.color }));
  return light;
}

/**
 * D2-style lights. Lit missiles (Fire Bolt, fire walls, Meteor, lightning) glow on the floor in their
 * missiles.txt colour and radius, flickering where D2 flickers, and the player carries a faint glow of
 * their light radius. The field's braziers, torches and shrines and the monsters with a light (every unique among
 * them) light the floor about them as a chest does. A light map then shades everything outside the lights by the
 * area's ambient light (areaAmbient): outdoors by D2's day as it turns (angle, HOR-4919), barely at all by day and blue
 * by night, deeply in Act IV and the dungeons, easing from one area's to the next as she crosses. Toggle with ?nolights
 * or `game.lighting.enabled`.
 *
 * Both are drawn into small render textures and stretched over the screen. In the glow map overlapping
 * lights merge (each point keeps its brightest light), so a fire wall glows the colour of fire rather than
 * piling up to white; it's added to the floor. In the light map lights add up over the ambient, saturating at
 * fully lit; it multiplies everything, units included.
 */
export class Lighting {
  /**
   * Adds the glow map to the floor: goes between the shadows and the world layer, in screen space; or in the world layer
   * over a map's own floor (the camp's, HOR-3672), which lies there under the scene's place for it.
   */
  readonly glow: Sprite;
  /** Multiplies the scene by the light map: goes over the world layer, in screen space. */
  readonly shade: Sprite;
  enabled = DEBUG.lights;
  /** Night over the act's own light (HOR-3538: Hardcore's camp): NIGHT's dark past the lights. */
  night = false;
  /** Lights a fixed map gives off where it's laid (HOR-2032: Tristram's fires, tristramView.ts), after the missiles'. */
  fixed: readonly { x: number; y: number; light: MissileLight }[] = [];
  /** Lit by this in place of the world's act (the camp's, campLight, HOR-3672); null in a run. */
  setting: ActLight | null = null;
  /** Lights the run's quest things give off this frame (HOR-3194: a Worldstone Shard, Tyrael), before the missiles'. */
  beacons: () => readonly PlacedLight[] = () => [];
  /** The field's lights this frame (HOR-4915: scenery.ts fieldLights, its braziers, torches and shrines), in a run. */
  objects: () => readonly PlacedLight[] = () => [];
  private glowTexture = radial([
    [0, 1],
    [0.2, 0.7],
    [0.45, 0.33],
    [0.7, 0.1],
    [1, 0],
  ]);
  // A light's reach in the light map: fully lit near it, easing off to the ambient at its radius.
  private reachTexture = radial([
    [0, 1],
    [0.4, 0.95],
    [0.7, 0.55],
    [0.88, 0.18],
    [1, 0],
  ]);
  private glowMap = RenderTexture.create({ width: 1, height: 1, resolution: 1, scaleMode: 'linear' });
  private glowWorld = new Container();
  private glowRoot = new Container({ children: [this.glowWorld] });
  private map = RenderTexture.create({ width: 1, height: 1, resolution: 1, scaleMode: 'linear' });
  private mapWorld = new Container();
  private mapRoot = new Container({ children: [this.mapWorld] });
  private glows: Sprite[] = [];
  private reaches: Sprite[] = [];
  private used = 0;
  private seeds = new WeakMap<object, number>();
  /**
   * Where D2's day stands (HOR-4919), in degrees (dayAmbient): from the run's own start (dayStart), turned by game time.
   * Set it to see another time of day (`game.lighting.angle = 270`, the deepest night); it turns on from there.
   */
  angle = 0;
  /** The run the day turns for (its World.light); a new one starts its own day. */
  private daySeed: number | undefined;
  private act: ActLight = ACTS[0];
  /**
   * The area's ambient she's in at the day's angle (enter), and the one the light has eased to so far, as 0-255
   * channels; null before one. `snap` takes it at once at the next frame, once the day has its angle.
   */
  private target: ((angle: number) => number) | null = null;
  private snap = false;
  private eased = [0, 0, 0];
  private time = 0;
  /** What the screen shows, in world units: lights that can't reach it aren't drawn, nor counted against MAX_LIGHTS. */
  private left = 0;
  private right = 0;
  private top = 0;
  private bottom = 0;

  constructor() {
    this.glow = new Sprite(this.glowMap);
    this.glow.blendMode = 'add';
    this.shade = new Sprite(this.map);
    this.shade.blendMode = 'multiply';
  }

  render(world: World, camera: Container, renderer: Renderer, width: number, height: number) {
    this.glow.visible = this.shade.visible = this.enabled;
    if (!this.enabled) return;
    const dt = world.time - this.time;
    // The Moo Moo Farm and Tristram turn as Act I's day.
    const dayAct = world.farm || world.tristram ? 0 : world.act;
    // A new run (or a run's clock run backwards) starts its day where its seed says, as far on as its time.
    if (world.light !== this.daySeed || dt < 0) {
      this.daySeed = world.light;
      this.angle = turnDay(dayStart(world.light ?? 0), world.time, dayAct);
    } else this.angle = turnDay(this.angle, dt, dayAct);
    this.easeArea(dt);
    // Before Game has said which area she's in, the act's old light: the Moo Moo Farm (HOR-215) an Act I wilderness.
    const area = this.target === null ? (ACTS[world.farm ? 0 : world.act] ?? ACTS[0]) : lightOf(rgb(this.eased));
    this.act = this.night ? NIGHT : (this.setting ?? area);
    this.time = world.time;

    const previous = this.used;
    this.used = 0;
    // The screen in world units (the camera scales the world layer evenly).
    const scale = camera.scale.x || 1;
    this.left = -camera.x / scale;
    this.top = -camera.y / scale;
    this.right = this.left + width / scale;
    this.bottom = this.top + height / scale;
    const { player } = world;
    // Gear's +/- to Light Radius widens or narrows her light, as D2's does, never below a subtile.
    const radius = Math.max(1, PLAYER_LIGHT.radius + (player.lightRadius ?? 0));
    this.add(player.x, player.y, radius === PLAYER_LIGHT.radius ? PLAYER_LIGHT : { ...PLAYER_LIGHT, radius }, 1, this.act.player);
    // Chests next, so a busy fight's missiles never take their lights (HOR-388): a closed chest glows, an opened one doesn't.
    for (const p of world.pickups) if (p.light && !p.dead) this.add(seenX(p, p.sprite), seenY(p, p.sprite), p.light, 1, CHEST_GLOW);
    // The field's braziers, torches and shrines: few, and they stand still, so a fight never puts them out.
    if (!this.setting) for (const o of this.objects()) this.add(o.x, o.y, o.light, 1, CHEST_GLOW);
    // The run's quest things (a Worldstone Shard, Tyrael) before the missiles too, so a busy fight never puts out the
    // shard's light, the cue that it's there (HOR-4928).
    for (const b of this.beacons()) this.add(b.x, b.y, b.light, 1, CHEST_GLOW);
    // And the act's red portal, the way on (HOR-5775): a screen of Blessed Hammers put its light out frame by frame.
    for (const m of world.missiles) if (m.cue) this.addMissile(m);
    for (const p of world.projectiles) {
      if (p.dead) continue;
      const light = p.anim ? p.anim.light : PLACEHOLDER_LIGHTS[p.kind];
      // The hero's skills light the floor at VIDEO OPTIONS' SKILL EFFECTS, as they draw (HOR-4732); a monster's in full.
      if (light) this.add(seenX(p, p.sprite), seenY(p, p.sprite), light, p.alpha ?? 1, 1, p);
    }
    for (const z of world.zones) {
      // One under a newer copy of its art lights nothing either (effects.ts spawnZone): riding a unit (HOR-7351), or a
      // sigil laid again on it (HOR-9524).
      if (z.dead || z.gfx?.visible === false) continue;
      const light = z.anim ? z.anim.light : FIRE_LIGHT;
      // A big fire is many flames: its light reaches past its edge.
      if (light) this.add(seenX(z, z.gfx), seenY(z, z.gfx), light, Math.min(1, z.life / ZONE_FADE) * (z.alpha ?? 1), 1, z, z.radius / SUBTILE);
    }
    for (const m of world.missiles) if (!m.cue) this.addMissile(m);
    // A map's fires light the floor about them as a chest does (CHEST_GLOW): its streets lit, not washed out.
    for (const f of this.fixed) this.add(f.x, f.y, f.light, 1, CHEST_GLOW, f);
    // Monsters last: a horde's many lights take only what the rest leave of MAX_LIGHTS.
    for (const e of world.enemies) {
      if (e.dead) continue;
      const light = monsterLight(e);
      if (light) this.add(seenX(e, e.sprite), seenY(e, e.sprite), light, 1, CHEST_GLOW);
    }
    for (let i = this.used; i < previous; i++) this.glows[i].visible = this.reaches[i].visible = false;

    const w = Math.ceil(width / MAP_DOWNSCALE);
    const h = Math.ceil(height / MAP_DOWNSCALE);
    this.renderMap(renderer, this.glow, this.glowMap, this.glowRoot, this.glowWorld, camera, w, h, 0x000000);
    this.renderMap(renderer, this.shade, this.map, this.mapRoot, this.mapWorld, camera, w, h, this.act.ambient);
    // In the world layer, it's held over the screen against the camera's move and scale.
    const inWorld = this.glow.parent === camera;
    this.glow.position.set(inWorld ? this.left : 0, inWorld ? this.top : 0);
    this.glow.setSize((w * MAP_DOWNSCALE) / (inWorld ? scale : 1), (h * MAP_DOWNSCALE) / (inWorld ? scale : 1));
    this.glow.alpha = this.act.glow;
    this.shade.setSize(w * MAP_DOWNSCALE, h * MAP_DOWNSCALE);
    this.shade.tint = this.act.tint ?? 0xffffff;
    // Pixi's canvas renderer keeps a tinted copy of a texture until its source changes, which a render texture drawn
    // again never says: the camp's tinted light map stood still at its first frame (HOR-9279).
    if (renderer.name === 'canvas') staleTints(this.map);
  }

  /**
   * The area she stands in now (Game.enterAct, Game.cross): its ambient at the day's angle (areaAmbient), which the
   * light eases into over AREA_EASE as she crosses its border, or takes at once with `snap` (a new act, a run's start).
   */
  enter(ambient: (angle: number) => number, snap = false) {
    this.target = ambient;
    if (snap) this.snap = true;
  }

  /** Eases the ambient `dt` seconds of game time on toward the area's, as the day stands. */
  private easeArea(dt: number) {
    if (this.target === null) return;
    const to = channels(this.target(this.angle));
    if (this.snap) {
      this.snap = false;
      this.eased = to;
      return;
    }
    // Time run backwards (a new run's clock): there's nothing to ease from.
    const k = dt < 0 ? 1 : 1 - Math.exp(-dt / AREA_EASE);
    for (let i = 0; i < 3; i++) this.eased[i] += (to[i] - this.eased[i]) * k;
  }

  /** A missile's light where it's drawn, fading out over the end of a one-shot's animation. */
  private addMissile(m: Missile) {
    const light = m.anim.light;
    if (!light || m.dead || m.time < 0) return;
    const fade = m.anim.loop ? 1 : Math.min(1, (m.duration - m.time) / (m.duration * FADE_SHARE));
    // Where it's drawn (HOR-7085): moved as its sprite is between the last two ticks (interpolate.ts).
    const at = m.follow ?? m;
    const sprite = m.follow ? (m.follow as { sprite?: Placed }).sprite : m.sprite;
    this.add(seenX(at, sprite), seenY(at, sprite), light, fade * (m.alpha ?? 1), 1, m);
  }

  /**
   * Lights the floor around (x, y) at `strength` (0-1): its colour into the glow map, `weight` times a
   * missile's, and its reach into the light map. `extra` widens the radius, in subtiles.
   */
  private add(x: number, y: number, light: MissileLight, strength: number, weight: number, source?: object, extra = 0) {
    if (this.used >= MAX_LIGHTS || strength <= 0) return;
    let radius = light.radius + extra;
    // Off screen (a missile past the edge of a wide view): it would take a light from one on screen once MAX_LIGHTS
    // are out. Its ellipse reaches radius subtiles sideways and half that up and down.
    const across = radius * SUBTILE;
    if (x + across < this.left || x - across > this.right || y + across / 2 < this.top || y - across / 2 > this.bottom) return;
    if (light.flicker && source) {
      const wobble = noise(this.time * FLICKER_RATE, this.seed(source));
      strength *= 1 - light.flicker * FLICKER_DIM * wobble;
      radius *= 1 - light.flicker * FLICKER_SHRINK * wobble;
    }
    const i = this.used++;
    const glow = this.glows[i] ?? this.addSprite(this.glows, this.glowTexture, this.glowWorld, 'max');
    const reach = this.reaches[i] ?? this.addSprite(this.reaches, this.reachTexture, this.mapWorld, 'add');
    place(glow, x, y, radius, light.color, weight * strength);
    place(reach, x, y, radius, light.color, strength);
  }

  /**
   * Draws one map's lights over `clearColor`, at a quarter of the screen's size, seen through the camera. `shown` is the
   * sprite that stretches it over the screen.
   */
  private renderMap(renderer: Renderer, shown: Sprite, target: RenderTexture, root: Container, lights: Container, camera: Container, w: number, h: number, clearColor: number) {
    if (target.width !== w || target.height !== h) {
      target.resize(w, h);
      // A sprite drawn while its render texture was another size (the stage is drawn, menus and loading, before a run's
      // first frame sizes the maps) keeps drawing nothing (Pixi 8): pointed at it again, it draws the resized map.
      // Without this neither map ever showed (found in HOR-388).
      shown.texture = Texture.EMPTY;
      shown.texture = target;
    }
    lights.position.set(camera.x / MAP_DOWNSCALE, camera.y / MAP_DOWNSCALE);
    lights.scale.set(camera.scale.x / MAP_DOWNSCALE, camera.scale.y / MAP_DOWNSCALE);
    // As an RGBA array: Pixi's render() converts a number for WebGL, but not 0 (black is falsy), which WebGPU, the
    // renderer a browser without WebGL gets, refuses every frame (HOR-408).
    renderer.render({ container: root, target, clear: true, clearColor: rgba(clearColor) });
  }

  private addSprite(pool: Sprite[], texture: Texture, parent: Container, blendMode: 'add' | 'max') {
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.blendMode = blendMode;
    pool.push(sprite);
    parent.addChild(sprite);
    return sprite;
  }

  /** A stable random offset per light source, so neighbouring fires don't flicker in step. */
  private seed(source: object) {
    let seed = this.seeds.get(source);
    if (seed === undefined) this.seeds.set(source, (seed = cosmeticRandom() * 1000));
    return seed;
  }
}

/** Has the canvas renderer tint `texture` again at its next draw, onto the same canvases (canvasUtils.getTintedCanvas). */
export function staleTints(texture: Texture) {
  const tinted = (texture as unknown as { tintCache?: Record<string, { tintId?: number }> }).tintCache;
  for (const copy of Object.values(tinted ?? {})) copy.tintId = undefined;
}

/** Centres a light sprite on (x, y), spanning `radius` subtiles as a 2:1 ellipse on the floor. */
function place(sprite: Sprite, x: number, y: number, radius: number, color: number, alpha: number) {
  // The textures' gradients reach 64 px from their centre.
  const scale = (radius * SUBTILE) / 64;
  sprite.position.set(x, y);
  sprite.scale.set(scale, scale / 2);
  sprite.tint = color;
  sprite.alpha = alpha;
  sprite.visible = true;
}

/** A white disc fading out by `stops` ([distance from the centre 0-1, opacity]), 128 px across, smoothly filtered. */
function radial(stops: [number, number][]) {
  const size = 128;
  const draw = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(255, 255, 255, ${alpha})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  };
  const texture = Texture.from(draw());
  texture.source.scaleMode = 'linear';
  // Drawn again after a lost display (textureOrigins.ts).
  rememberOrigin(texture.source, { draw });
  return texture;
}

/** A 0xRRGGBB colour as its [r, g, b] in 0-255. */
function channels(color: number) {
  return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
}

/** [r, g, b] in 0-255 as a 0xRRGGBB colour. */
function rgb([r, g, b]: number[]) {
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** A 0xRRGGBB colour's brightness, 0-255. */
function lum(color: number) {
  return ((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11;
}

/** A 0xRRGGBB colour as opaque [r, g, b, a] in 0-1. */
export function rgba(color: number): [number, number, number, number] {
  return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 1];
}

/** Smooth value noise in [0, 1]. */
function noise(t: number, seed: number) {
  const i = Math.floor(t);
  const f = t - i;
  const a = hash(i + seed);
  const b = hash(i + 1 + seed);
  return a + (b - a) * f * f * (3 - 2 * f);
}

function hash(n: number) {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** What has a place on the screen: a sprite or a container. */
interface Placed {
  position: { x: number; y: number };
  destroyed?: boolean;
}

/**
 * How far the drawing has moved a sprite from where the last tick left it (interpolate.ts Interpolation.shiftOf):
 * Game hands it in. Lights move with their sources by it (HOR-7085), rather than a tick ahead of them.
 */
let shifted: (sprite: Placed) => { x: number; y: number } | null = () => null;
export function useDrawnShift(shift: typeof shifted) {
  shifted = shift;
}

/** Where a light's source is drawn: where the simulation has it, moved as the drawing moved its sprite between ticks. */
const seenX = (at: { x: number }, sprite: Placed | null | undefined) => at.x + ((sprite && !sprite.destroyed && shifted(sprite)?.x) || 0);
const seenY = (at: { y: number }, sprite: Placed | null | undefined) => at.y + ((sprite && !sprite.destroyed && shifted(sprite)?.y) || 0);
