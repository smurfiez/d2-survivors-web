// D2's weather (HOR-4916): rain over Act I's town and wilderness and Act III, snow over Act V's outdoors, on D2's storm
// cycle. The rules here, which weatherView.ts draws and hears. All of it is cosmetic: it draws from cosmeticRandom,
// never the run's numbers, so the balance harness plays a seed in Node as the browser does.
//
// What D2 1.14d does (its client's weather code, read in the owner's reference/ folder):
// - levels.txt Rain is the only switch; the table's Act says rain (Acts I and III) or snow (Act V).
// - A storm cycle: clear 5-10 minutes, rising 10-20 s, full 2-4 minutes (6-8 in Acts III and V), falling 5-7 s. It
//   starts rising, so the first storm comes as the hero first enters a rain area, and its clock runs only there.
// - A storm rolls its drops at full, 32-255 from a pool of 256; its strength is that count over 256.
// - Rain: screen-space lines 4-12 px long, falling 375-750 px a second, nearer (lower on the screen) longer and faster,
//   each landing on a line of its own and showing a dot there for 3 frames. A wind turns slowly within 25° of vertical.
// - Snow: Harrogath, the Bloody Foothills, Frigid Highlands and the Arreat Plateau snow 3 storms in 4 (the 4th rains),
//   32-87 flakes at full; the Frozen Tundra always, 32-143, blown left; the Arreat Summit and Nihlathak's Temple a
//   blizzard of 256 that never stops, almost sideways. Flakes fall slowly straight down, fast in gusts, and sway.
// - Splashes (Rain3, Rain4) on floor tiles whose DT1 marks them as water, every 4th frame at the storm's strength.
// - The rain's loop (scene_rain) at the storm's strength; snow is silent.
// Out (the ticket): the Sorceress's Blizzard's lightning flashes (photosensitivity, HOR-3794), Act III's mud bubbles.
import { areaKey } from './areas.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';

/** public/d2/weather.json (tools/extract-weather.ts). */
export interface WeatherManifest {
  /** By levels.txt Act (0-4): areaKey(D2 area name) → the area's row, for every area whose Rain is 1. */
  levels: Record<string, WeatherLevel>[];
  /** Rain3 and Rain4, each a row of frames in one atlas; absent when the install lacked them. */
  splashes?: { file: string; sprites: SplashFrame[][] };
  /** ambient\scene\rain2.wav, looped whole, at sounds.txt's volume; absent without it. */
  rain?: { file: string; volume: number; loop: [number, number] };
}

export interface WeatherLevel {
  /** levels.txt Id: D2 picks Act V's kinds of snow by it. */
  id: number;
  /** levels.txt Mud (Act III): D2's mud bubbles, left out here. */
  mud?: true;
}

/** A splash's frame in the atlas, and its top-left from the point it splashes at. */
export interface SplashFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

/** D2's frames a second, which its weather counts in. */
export const TICKS = 25;
/** The drops (or flakes) there can be at once: D2's pool. */
export const POOL = 256;
/** D2's sine table's turn, which its wind's angle counts in: 128 falls straight down, 0 blows right. */
const TURN = 512;

/** The weather where the hero stands: what falls, and how. */
export interface Sky {
  /** levels.txt Id and Act (0-based). */
  id: number;
  act: number;
  /** Act V's: flakes, unless the storm rolls rain (`snowShare`). */
  snow: boolean;
  /** The chance each storm snows rather than rains, in an area that snows. */
  snowShare: number;
  /** The drops at full: rolled per storm in [min, min + range), else D2's rain's. */
  full: [number, number];
  /** The wind's angle, in 512ths of a turn: each new aim rolled in [min, min + range). */
  wind: [number, number];
  /** Snow that never stops at POOL: the Arreat Summit and Nihlathak's Temple. */
  blizzard: boolean;
  /** Act III's and Act V's full storms last three times as long. */
  long: boolean;
  /** Snow that never stops at this many flakes: the camp's at Christmas (christmasSky). */
  steady?: number;
}

const RAIN_FULL: [number, number] = [32, 224];
const RAIN_WIND: [number, number] = [92, 71];
/** Act V's areas by levels.txt Id: Harrogath, the Bloody Foothills, Frigid Highlands and the Arreat Plateau. */
const SNOW_LOW = new Set([109, 110, 111, 112]);
const FROZEN_TUNDRA = 117;
/** The Arreat Summit and Nihlathak's Temple. */
const BLIZZARDS = new Set([120, 121]);
const SNOW_ACT = 4;

/**
 * The sky over D2 area `area` (a zone's name, terrain.ts) in act `act` (0-based): its row in that act's levels, else
 * in any act's (the Secret Cow Level, D2's Moo Moo Farm, entered from any act, is Act I's); null where levels.txt doesn't rain.
 */
export function skyAt(manifest: WeatherManifest | null, area: string, act: number): Sky | null {
  if (!manifest) return null;
  const key = areaKey(area);
  let at = manifest.levels[act]?.[key] ? act : manifest.levels.findIndex((areas) => areas?.[key]);
  if (at < 0) return null;
  const { id } = manifest.levels[at][key];
  const sky: Sky = { id, act: at, snow: false, snowShare: 0, full: RAIN_FULL, wind: RAIN_WIND, blizzard: false, long: at === 2 || at === SNOW_ACT };
  if (at !== SNOW_ACT) return sky;
  if (BLIZZARDS.has(id)) return { ...sky, snow: true, snowShare: 1, full: [POOL, 0], wind: [28, 0], blizzard: true };
  if (id === FROZEN_TUNDRA) return { ...sky, snow: true, snowShare: 1, full: [32, 112], wind: [170, 56] };
  if (SNOW_LOW.has(id)) return { ...sky, snow: true, snowShare: 0.75, full: [32, 56], wind: [42, 170] };
  // Another of Act V's (D2's Pandemonium Finale): snow, on the storm's own count.
  return { ...sky, snow: true, snowShare: 1, wind: [42, 170] };
}

/**
 * The Rogue Encampment's sky at Christmas (HOR-9087): Harrogath's snow, flakes swaying in its wind, but steady at
 * CHRISTMAS_FLAKES, with no storm cycle, so the camp is always snowing while the event runs. D2's Act I town only rains.
 */
export const CHRISTMAS_FLAKES = 96;
export const christmasSky = (): Sky => ({ id: 1, act: 0, snow: true, snowShare: 1, full: [CHRISTMAS_FLAKES, 0], wind: [42, 170], blizzard: false, long: false, steady: CHRISTMAS_FLAKES });

export type Phase = 'clear' | 'rising' | 'full' | 'falling';

/** Each phase's length in seconds, [min, min + range). */
const PHASES: Record<Phase, [number, number]> = {
  clear: [300, 300],
  rising: [10, 10],
  full: [120, 120],
  falling: [5, 2],
};
/** A long full storm's (Acts III and V). */
const LONG_FULL: [number, number] = [360, 120];
const NEXT: Record<Phase, Phase> = { clear: 'rising', rising: 'full', full: 'falling', falling: 'clear' };

const roll = ([min, range]: [number, number], random: () => number) => min + Math.floor(random() * range);

/**
 * D2's storm cycle. One for the page: its clock runs only while the hero stands where it rains (step is given a sky),
 * so a storm carries on where it was when she comes back.
 */
export class Storm {
  /** Starts at the end of a clear spell, so the first rain area's storm begins rising at once. */
  phase: Phase = 'clear';
  /** Seconds left in the phase, and its rolled length. */
  left = 0;
  length = 1;
  /** The drops this storm reaches at full. */
  peak = 0;
  /** Whether this storm snows (in an area that can). */
  snowing = true;

  private random: () => number;

  constructor(random: () => number = cosmeticRandom) {
    this.random = random;
  }

  /** Moves the cycle on `dt` seconds under `sky`. A blizzard holds it where it is. */
  step(dt: number, sky: Sky) {
    if (sky.blizzard || sky.steady) return;
    this.left -= dt;
    while (this.left <= 0) {
      const phase = NEXT[this.phase];
      const length = phase === 'full' && sky.long ? roll(LONG_FULL, this.random) : roll(PHASES[phase], this.random);
      this.phase = phase;
      this.length = length;
      this.left += length;
      if (phase === 'rising') {
        this.peak = Math.min(POOL, roll(sky.full, this.random));
        this.snowing = this.random() < sky.snowShare;
      }
    }
  }

  /** The drops falling now under `sky`. */
  count(sky: Sky) {
    if (sky.blizzard) return POOL;
    if (sky.steady) return sky.steady;
    const into = Math.min(1, Math.max(0, 1 - this.left / this.length));
    if (this.phase === 'rising') return Math.round(this.peak * into);
    if (this.phase === 'full') return this.peak;
    if (this.phase === 'falling') return Math.round(this.peak * (1 - into));
    return 0;
  }

  /** Whether what falls under `sky` now is snow. */
  snows(sky: Sky) {
    return sky.snow && (sky.blizzard || !!sky.steady || this.snowing);
  }
}

/** The strength the rain's loop and the splashes follow: the drops over the pool. */
export const strengthOf = (count: number) => Math.min(1, count / POOL);

/**
 * D2's wind: an angle that turns toward an aim, a new aim every so often. Rain turns 2/512 a frame and re-aims every
 * 5-20 s; snow 1/512 a frame, every 10-45 s.
 */
export class Wind {
  angle: number;
  aim: number;
  /** Seconds to the next aim. */
  next = 0;

  private random: () => number;

  constructor(random: () => number = cosmeticRandom) {
    this.random = random;
    this.angle = this.aim = roll(RAIN_WIND, random);
  }

  step(dt: number, sky: Sky, snow: boolean) {
    if (sky.wind[1] === 0) {
      this.angle = this.aim = sky.wind[0];
      return;
    }
    this.next -= dt;
    if (this.next <= 0) {
      this.next = snow ? (250 + this.random() * 875) / TICKS : (125 + this.random() * 375) / TICKS;
      this.aim = roll(snow ? sky.wind : RAIN_WIND, this.random);
    }
    const turn = (snow ? 1 : 2) * TICKS * dt;
    this.angle += Math.max(-turn, Math.min(turn, this.aim - this.angle));
  }

  /** The way it blows, a unit vector on the screen (y down). */
  direction() {
    const a = (this.angle / TURN) * Math.PI * 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  }
}

/** How long a landed drop shows its dot: 3 frames. */
const DOT = 3 / TICKS;
/** The screen's rows drops land on: from 40 px down to 47 above its foot (D2's, above its control panel). */
const LAND_TOP = 40;
const LAND_FOOT = 47;
/** Rain's colours by day: 12 shades of a green-grey at half alpha (D2's), darker the further down the list. */
export const RAIN_SHADES = Array.from({ length: 12 }, (_, i) => {
  const step = Math.floor((i * 80) / 12);
  return ((98 - step) << 16) | ((123 - step) << 8) | (98 - step);
});
export const RAIN_ALPHA = 127 / 255;
/** The farthest flake's grey; nearer ones are up to 63 lighter. */
const SNOW_GREY = 170;
export const SNOW_ALPHA = 200 / 255;

/** What falls on the screen: a drop or flake per slot, the first `count` alive. */
export class Fall {
  /** In world units from the view's top-left (one world unit is one of D2's pixels). */
  readonly x = new Float32Array(POOL);
  readonly y = new Float32Array(POOL);
  /** The row it lands on. */
  readonly land = new Float32Array(POOL);
  /** 0 far (high on the screen) to 1 near. */
  readonly depth = new Float32Array(POOL);
  /** Its shade: an index into RAIN_SHADES, or a flake's grey. */
  readonly shade = new Uint32Array(POOL);
  /** Seconds left showing its dot once it has landed; -1 while it falls. */
  readonly dot = new Float32Array(POOL);
  /** A flake's sway, a turn's fraction it starts at. */
  readonly sway = new Float32Array(POOL);
  count = 0;
  /** What falls: snow, or rain. */
  snow = false;
  private clock = 0;
  private random: () => number;

  constructor(random: () => number = cosmeticRandom) {
    this.random = random;
  }

  /** Lets everything go. */
  clear() {
    this.count = 0;
  }

  /**
   * Moves it all `dt` seconds on, each landed drop replaced while there are fewer than `wanted`: as a storm falls, its
   * drops land and aren't replaced.
   * `width` × `height` is the view in world units, and (`dx`, `dy`) how far the camera moved, which the drops keep to:
   * they fall over the world, not the glass.
   */
  step(dt: number, opts: { wanted: number; snow: boolean; strength: number; wind: Wind; width: number; height: number; dx: number; dy: number }) {
    const { wanted, snow, width, height } = opts;
    if (snow !== this.snow) {
      this.snow = snow;
      this.count = 0;
    }
    const { x: wx, y: wy } = opts.wind.direction();
    // Rain falls a little faster in a full storm; snow slows to a quarter falling straight, and is fast in a gust.
    const pace = snow ? Math.max(0.25, Math.abs(wx)) : 0.85 + 0.15 * opts.strength;
    this.clock += dt;
    const swayAt = this.clock;
    for (let i = 0; i < this.count; i++) {
      let dx = -opts.dx;
      let dy = -opts.dy;
      if (this.dot[i] >= 0) {
        this.dot[i] -= dt;
        if (this.dot[i] < 0) {
          this.remove(i--);
          continue;
        }
      } else {
        const speed = (snow ? 8 + 28 * this.depth[i] : 15 + 15 * this.depth[i]) * pace * TICKS;
        dx += wx * speed * dt;
        dy += wy * speed * dt;
        // A flake sways, a turn a second.
        if (snow) dx += 2 * TICKS * dt * Math.sin((swayAt + this.sway[i]) * Math.PI * 2);
      }
      this.x[i] = wrap(this.x[i] + dx, width);
      this.y[i] += dy;
      if (this.dot[i] < 0 && this.y[i] > this.land[i]) {
        // Rain lands with a dot; a flake just goes.
        if (snow) this.remove(i--);
        else this.dot[i] = DOT;
      }
    }
    while (this.count < wanted) this.spawn(width, height);
  }

  /** A falling drop's line: from (x, y), `length` world units along the wind, cut short at the row it lands on. */
  line(i: number, wind: Wind) {
    const wy = wind.direction().y;
    let length = 4 + Math.floor(8 * this.depth[i]);
    if (wy > 0 && this.y[i] + wy * length > this.land[i]) length = Math.max(0, (this.land[i] - this.y[i]) / wy);
    return length;
  }

  private spawn(width: number, height: number) {
    const i = this.count++;
    const span = Math.max(1, height - LAND_TOP - LAND_FOOT);
    this.x[i] = this.random() * width;
    this.land[i] = LAND_TOP + this.random() * span;
    // Anywhere from just above the screen down to where it lands, so a storm rising fills the screen at once.
    this.y[i] = -20 + this.random() * (this.land[i] + 20);
    this.depth[i] = (this.land[i] - LAND_TOP) / span;
    this.dot[i] = -1;
    this.sway[i] = this.random();
    // Rain: one of 12 shades at random. Snow: nearer flakes brighter, D2's software renderer's greys of 170-233 (its
    // Direct3D's, 120-183, vanish on the snow).
    this.shade[i] = this.snow ? SNOW_GREY + Math.floor((Math.floor(this.depth[i] * 7) * 12) / 8) * 7 : Math.floor(this.random() * RAIN_SHADES.length);
  }

  private remove(i: number) {
    const last = --this.count;
    if (i === last) return;
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.land[i] = this.land[last];
    this.depth[i] = this.depth[last];
    this.shade[i] = this.shade[last];
    this.dot[i] = this.dot[last];
    this.sway[i] = this.sway[last];
  }
}

const wrap = (x: number, width: number) => (width > 0 ? ((x % width) + width) % width : x);

/** The weather as the hero meets it: the page's one storm, its wind, and what falls on the screen. */
export class Weather {
  readonly storm: Storm;
  readonly wind: Wind;
  readonly fall: Fall;
  /** The storm's strength now (0 to 1), and whether what falls is snow. */
  strength = 0;
  snow = false;

  constructor(random: () => number = cosmeticRandom) {
    this.storm = new Storm(random);
    this.wind = new Wind(random);
    this.fall = new Fall(random);
  }

  /**
   * Moves it on `dt` seconds under `sky`, over a view `width` × `height` whose camera moved (`dx`, `dy`), all in world
   * units. Null, where levels.txt doesn't rain: nothing falls, and the storm's clock holds until the hero is back.
   */
  step(dt: number, sky: Sky | null, view: { width: number; height: number; dx: number; dy: number }) {
    if (!sky) {
      this.fall.clear();
      this.strength = 0;
      return;
    }
    this.storm.step(dt, sky);
    const count = this.storm.count(sky);
    this.snow = this.storm.snows(sky);
    this.strength = strengthOf(count);
    this.wind.step(dt, sky, this.snow);
    this.fall.step(dt, { wanted: count, snow: this.snow, strength: this.strength, wind: this.wind, ...view });
  }

  /** The rain's strength, which its loop and the splashes follow: none while it snows. */
  get rain() {
    return this.snow ? 0 : this.strength;
  }
}

/** How often D2 rolls splashes, and moves a splash on a frame: every 4th and 2nd of its frames. */
export const SPLASH_ROLL = 4 / TICKS;
export const SPLASH_FRAME = 2 / TICKS;
/** D2's splash pool. */
export const SPLASH_POOL = 512;

/** One splash on the floor: where (world units), which sprite, its frame and the time to its next. */
export interface Splash {
  x: number;
  y: number;
  sprite: number;
  frame: number;
  wait: number;
}

/** The splashes on water tiles: a roll every SPLASH_ROLL, each frame SPLASH_FRAME. */
export class Splashes {
  readonly live: Splash[] = [];
  private due = 0;
  /** Each sprite's frame count. */
  private frames: number[];
  private random: () => number;

  constructor(frames: number[], random: () => number = cosmeticRandom) {
    this.frames = frames;
    this.random = random;
  }

  /**
   * Moves the splashes on `dt` seconds and, when a roll is due, splashes each water tile among `tiles` (their centres,
   * in world units) at the storm's `strength`: anywhere on its diamond, 160 × 80.
   */
  step(dt: number, strength: number, tiles: () => Iterable<{ x: number; y: number }>) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i];
      s.wait -= dt;
      while (s.wait <= 0 && s.frame < this.frames[s.sprite]) {
        s.frame++;
        s.wait += SPLASH_FRAME;
      }
      if (s.frame >= this.frames[s.sprite]) this.live.splice(i, 1);
    }
    this.due -= dt;
    if (this.due > 0) return;
    this.due += SPLASH_ROLL;
    if (this.due <= 0) this.due = SPLASH_ROLL;
    if (strength <= 0 || this.frames.length === 0) return;
    for (const tile of tiles()) {
      if (this.live.length >= SPLASH_POOL) break;
      if (this.random() >= strength) continue;
      const dy = Math.floor(this.random() * 80) - 40;
      const half = 80 - 2 * Math.abs(dy);
      const dx = -half + Math.floor(this.random() * 2 * half);
      this.live.push({ x: tile.x + dx, y: tile.y + dy, sprite: Math.floor(this.random() * this.frames.length), frame: 0, wait: SPLASH_FRAME });
    }
  }

  clear() {
    this.live.length = 0;
  }
}
