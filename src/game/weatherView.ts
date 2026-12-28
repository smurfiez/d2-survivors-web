// D2's weather on screen and heard (HOR-4916): weather.ts's rules drawn as D2 draws them. The rain and snow are lines
// in screen space over the world and under the HUD, one ParticleContainer of POOL quads (one draw call); the splashes
// lie on the floor under everything standing, on the floor tiles tiles.json marks as water. The rain's loop plays at
// the storm's strength. Off with VIDEO OPTIONS' WEATHER (weatherOption.ts).
import { Assets, Particle, ParticleContainer, Rectangle, Texture } from 'pixi.js';
import { addAudio, playRain, RAIN_SOUND } from './audio.ts';
import { d2Url } from './d2url.ts';
import { christmasSky, POOL, RAIN_ALPHA, RAIN_SHADES, SNOW_ALPHA, skyAt, Splashes, Weather, type SplashFrame, type WeatherManifest, type Wind } from './weather.ts';
import { weatherOption } from './weatherOption.ts';

/** A flake's size, far to near: D2's two short lines of a pixel or two, its shape picked by depth. */
const FLAKE = 2;
/** A camera move further than this in a frame is a jump (a new act, a portal): the drops stay where they are. */
const JUMP = 400;
/** Bounds wide enough that the containers are never culled. */
const EVERYWHERE = new Rectangle(-1e6, -1e6, 2e6, 2e6);

/** What the view needs from the game each frame. */
export interface WeatherFrame {
  /** Seconds the world moved on since the last frame: 0 while it's held. */
  dt: number;
  /** The D2 area the hero stands in and its act (0-based), or null where nothing falls (the menus); `christmas`: the camp's Christmas snow (weather.ts christmasSky). */
  place: { area: string; act: number; christmas?: boolean } | null;
  /** The view's centre and half size in world units, and the world's scale on screen. */
  eye: { x: number; y: number };
  halfW: number;
  halfH: number;
  scale: number;
  /** Where world (0, 0) is on screen. */
  origin: { x: number; y: number };
  /** The floor tile laid on tile (tx, ty), by its area and index in tiles.json; null where the floor isn't the run's. */
  floorAt: ((tx: number, ty: number) => { area: string; tile: number } | null) | null;
}

export class WeatherView {
  /** Rain and snow, in screen space: over the world, under the HUD. */
  readonly sky = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, vertex: true, color: true, uvs: false }, roundPixels: false });
  /** The splashes, on the floor, moved with the world. */
  readonly floor = new ParticleContainer({ dynamicProperties: { position: true, rotation: false, vertex: true, color: false, uvs: true } });
  private manifest: WeatherManifest | null = null;
  private loading: Promise<void> | null = null;
  private weather = new Weather();
  private splashes: Splashes | null = null;
  private frames: SplashFrame[][] = [];
  private textures: Texture[][] = [];
  private drops: Particle[] = [];
  /** tiles.json's water tiles: by area, the indexes of its tiles that are water. Empty: nothing to splash on. */
  private water = new Map<string, Set<number>>();
  private lastEye: { x: number; y: number } | null = null;

  constructor() {
    this.sky.boundsArea = EVERYWHERE;
    this.floor.boundsArea = EVERYWHERE;
    this.floor.blendMode = 'add';
    for (let i = 0; i < POOL; i++) {
      const drop = new Particle({ texture: Texture.WHITE, anchorX: 0, anchorY: 0.5, alpha: 0 });
      this.drops.push(drop);
      this.sky.addParticle(drop);
    }
    this.sky.visible = false;
  }

  /** The floor's tiles.json areas, whose tiles with `water` take splashes. */
  useFloors(areas: Record<string, { tiles: readonly object[] }> | undefined) {
    this.water.clear();
    for (const [area, info] of Object.entries(areas ?? {})) {
      const tiles = new Set(info.tiles.flatMap((tile, i) => ((tile as { water?: boolean }).water ? [i] : [])));
      if (tiles.size) this.water.set(area, tiles);
    }
  }

  render(frame: WeatherFrame) {
    const sky = frame.place && weatherOption() ? this.skyOf(frame.place) : null;
    const { weather } = this;
    if (!sky) {
      weather.step(0, null, { width: 0, height: 0, dx: 0, dy: 0 });
      this.calm();
      this.lastEye = null;
      return;
    }
    const last = this.lastEye ?? frame.eye;
    let dx = frame.eye.x - last.x;
    let dy = frame.eye.y - last.y;
    if (Math.hypot(dx, dy) > JUMP) dx = dy = 0;
    this.lastEye = { x: frame.eye.x, y: frame.eye.y };
    const dt = Math.min(frame.dt, 0.25);
    weather.step(dt, sky, { width: frame.halfW * 2, height: frame.halfH * 2, dx, dy });
    this.drawFall(frame.scale, weather.wind);
    playRain(weather.rain);
    const splashes = this.splashes;
    if (splashes) {
      const floorAt = frame.floorAt;
      splashes.step(dt, this.water.size && floorAt ? weather.rain : 0, () => this.waterTiles(frame, floorAt!));
      this.drawSplashes(frame);
    }
  }

  /** Nothing falls: the drops and splashes go and the rain fades out; the storm's clock holds. */
  private calm() {
    this.sky.visible = false;
    if (this.splashes?.live.length) {
      this.splashes.clear();
      this.floor.particleChildren.length = 0;
      this.floor.update();
    }
    playRain(0);
  }

  private skyOf(place: { area: string; act: number; christmas?: boolean }) {
    if (place.christmas) return christmasSky();
    if (!this.manifest) {
      this.loading ??= this.load();
      return null;
    }
    return skyAt(this.manifest, place.area, place.act);
  }

  /** weather.json, the splashes' atlas and the rain's loop, once something might fall. Without them, nothing does. */
  private async load() {
    let manifest: WeatherManifest | null = null;
    try {
      const response = await fetch(d2Url('weather.json'));
      manifest = response.ok ? ((await response.json()) as WeatherManifest) : null;
    } catch {
      // An extraction from before the weather: none.
    }
    if (!manifest?.levels) return;
    if (manifest.rain) addAudio({ sounds: { [RAIN_SOUND]: { volume: 1, variants: [{ file: manifest.rain.file, loop: manifest.rain.loop, volume: manifest.rain.volume }] } }, music: {} });
    const splashes = manifest.splashes;
    if (splashes?.sprites.length) {
      try {
        const atlas = await Assets.load<Texture>(d2Url(splashes.file));
        this.frames = splashes.sprites;
        this.textures = splashes.sprites.map((frames) => frames.map((f) => new Texture({ source: atlas.source, frame: new Rectangle(f.x, f.y, f.w, f.h) })));
        this.splashes = new Splashes(splashes.sprites.map((frames) => frames.length));
      } catch {
        // No splashes, the rest as it is.
      }
    }
    this.manifest = manifest;
  }

  private drawFall(scale: number, wind: Wind) {
    const { drops } = this;
    const { fall } = this.weather;
    this.sky.visible = fall.count > 0;
    if (!this.sky.visible) return;
    this.sky.scale.set(scale);
    const { x: wx, y: wy } = wind.direction();
    const angle = Math.atan2(wy, wx);
    for (let i = 0; i < POOL; i++) {
      const drop = drops[i];
      if (i >= fall.count) {
        if (drop.alpha !== 0) drop.alpha = 0;
        continue;
      }
      drop.x = fall.x[i];
      drop.y = fall.y[i];
      if (fall.snow) {
        const grey = fall.shade[i];
        drop.tint = (grey << 16) | (grey << 8) | grey;
        drop.alpha = SNOW_ALPHA;
        drop.rotation = 0;
        drop.scaleX = drop.scaleY = FLAKE + fall.depth[i];
        continue;
      }
      drop.tint = RAIN_SHADES[fall.shade[i]];
      drop.alpha = RAIN_ALPHA;
      drop.scaleY = 1;
      // A landed drop is a dot where it fell.
      if (fall.dot[i] >= 0) {
        drop.rotation = 0;
        drop.scaleX = 1;
      } else {
        drop.rotation = angle;
        drop.scaleX = Math.max(1, fall.line(i, wind));
      }
    }
  }

  /** The centres of the water tiles on screen. */
  private *waterTiles(frame: WeatherFrame, floorAt: (tx: number, ty: number) => { area: string; tile: number } | null) {
    const { eye, halfW, halfH } = frame;
    // Every diamond overlapping the view, by its centre's lattice cell, as the floor lays them (ground.ts).
    const left = Math.floor((eye.x - halfW) / 80) - 1;
    const right = Math.ceil((eye.x + halfW) / 80) + 1;
    const top = Math.floor((eye.y - halfH) / 40) - 1;
    const bottom = Math.ceil((eye.y + halfH) / 40) + 1;
    for (let row = top; row <= bottom; row++) {
      for (let col = left + (((left + row) % 2) + 2) % 2; col <= right; col += 2) {
        const tile = floorAt((col + row) / 2, (row - col) / 2);
        if (tile && this.water.get(tile.area)?.has(tile.tile)) yield { x: col * 80, y: row * 40 };
      }
    }
  }

  private drawSplashes(frame: WeatherFrame) {
    const live = this.splashes!.live;
    const children = this.floor.particleChildren;
    const resized = children.length !== live.length;
    while (children.length < live.length) children.push(new Particle({ texture: this.textures[0][0] }));
    children.length = live.length;
    for (let i = 0; i < live.length; i++) {
      const s = live[i];
      const f = this.frames[s.sprite][Math.min(s.frame, this.frames[s.sprite].length - 1)];
      const p = children[i];
      p.texture = this.textures[s.sprite][Math.min(s.frame, this.textures[s.sprite].length - 1)];
      p.x = s.x + f.ox;
      p.y = s.y + f.oy;
    }
    if (resized) this.floor.update();
    this.floor.position.set(frame.origin.x, frame.origin.y);
    this.floor.scale.set(frame.scale);
  }
}
