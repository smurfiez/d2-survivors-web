// The animation gallery (?gallery, dev builds only; HOR-195): any hero, unit, monster or missile animation on its own
// on a neutral floor, to hold up against D2. Pick it on the left; it plays at D2's own rate (animdata.d2, missiles.txt)
// or the game's, at any speed or a frame at a time, facing one way or every way at once, over a floor that can scroll
// by at a running pace to show whether the feet keep to it. Everything is in the URL too, for scripted screenshots:
//   ?gallery&kind=hero&id=sorceress&wc=STF&mode=RN&dir=7&ground=150&rate=game
// and window.gallery.set({...}) / window.gallery.ready() / window.gallery.info() drive it from a DevTools session.
import { warlockInstalled } from './classes/warlockInstalled.ts';
import { AlphaFilter, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js';
import { classManifest } from './classes/art.ts';
import { galleryGear, loadGalleryLook, type ClassGear, type HeroAnim, type HeroLook } from './classes/gear.ts';
import { loadMonsterData, type D2MonsterData, type PackedSheet } from './catalog.ts';
import { heroFps, HeroView, RUN_STRIDE, runFrames } from './heroView.ts';
import { loadMonsterMissile, missileManifest, takeMissile, type MissileAnim, type MissileInfo } from './missiles.ts';
import { floorSpeed, loadAnim, loadPackedAnim, shadowFrame, type Anim, type SheetInfo } from './sprites.ts';

type Kind = 'hero' | 'unit' | 'monster' | 'missile' | 'monsterMissile';
type Rate = 'd2' | 'game' | 'custom';

interface State {
  kind: Kind;
  id: string;
  /** Hero: weapon class, and the variants of the armour, helm, hand and shield layers. */
  wc: string;
  armor: string;
  helm: string;
  hand: string;
  shield: string;
  mode: string;
  /** D2 direction index, or -1 for all of them in a ring. */
  dir: number;
  rate: Rate;
  fps: number;
  speed: number;
  playing: boolean;
  frame: number;
  loop: boolean;
  /** Screen px a second the floor scrolls past, against the facing (the game's base run is 150). */
  ground: number;
  zoom: number;
  shadow: boolean;
  light: boolean;
}

const DEFAULTS: State = {
  kind: 'hero',
  id: 'sorceress',
  wc: '',
  armor: 'LIT',
  helm: 'LIT',
  hand: '',
  shield: '',
  mode: 'NU',
  dir: 4,
  rate: 'd2',
  fps: 25,
  speed: 1,
  playing: true,
  frame: 0,
  loop: true,
  ground: 0,
  zoom: 2,
  shadow: true,
  light: true,
};

// As shadows.ts casts them: half height, leaned left, half-dark.
const SHADOW_SKEW = Math.atan2(0.55, 0.5);
const SHADOW_SCALE = Math.hypot(0.55, 0.5);
// A subtile on screen: 32×16, a fifth of a 160×80 tile (lighting.ts measures light radii in them).
const SUBTILE_W = 32;
const SUBTILE_H = 16;
// A light radius is in subtiles across the floor: 16√2 px sideways on screen, half that down (lighting.ts).
const LIGHT_SUBTILE = 16 * Math.SQRT2;
const D2_FPS = 25;
const MONSTER_WALK_FALLBACK = 14;

/** One animation as the gallery draws it, in whatever form it came. */
interface Shown {
  directions: number;
  framesPerDirection: number;
  /** D2's own rate. */
  fps: number;
  /** What the game plays it at, where that differs from D2's (by ground speed for a run or walk). */
  gameFps?: (vx: number, vy: number) => number;
  events?: Record<number, number>;
  blend: 'add' | 'normal';
  light: { radius: number; color: number } | null;
  /** A fresh view of it, and how to point that view at a direction and frame. */
  view(): { node: Container; shadow: Container | null; set(direction: number, frame: number): void };
  /** Lines for the info box about frame `frame` facing `direction`. */
  describe(direction: number, frame: number): string[];
}

// D2's direction indices clockwise on screen from facing the camera (sprites.ts d2Direction).
function clockwise(directions: number): number[] {
  if (directions <= 8) return [4, 0, 5, 1, 6, 2, 7, 3];
  const half = clockwise(directions / 2);
  return half.flatMap((d, i) => [d, directions / 2 + i]);
}

/** The screen heading (unit length) of D2 direction `direction` of `directions`, spaced evenly on the floor. */
function heading(direction: number, directions: number) {
  if (directions < 8) return { x: 0, y: 1 };
  const at = clockwise(directions).indexOf(direction);
  const angle = (at / directions) * Math.PI * 2 + Math.PI / 4;
  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  const x = fx - fy;
  const y = (fx + fy) / 2;
  const length = Math.hypot(x, y);
  return { x: x / length, y: y / length };
}

export async function startGallery(app: Application) {
  document.body.classList.add('gallery');
  const style = document.createElement('style');
  style.textContent = `
    body.gallery #hud, body.gallery #build-label { display: none !important; }
    #gallery { position: fixed; left: 0; top: 0; bottom: 0; width: 260px; overflow: auto; z-index: 10; padding: 8px;
      background: #111c; color: #ddd; font: 12px/1.4 ui-monospace, Menlo, monospace; }
    #gallery label { display: block; margin: 4px 0 0; color: #999; }
    #gallery select, #gallery input[type=number] { width: 100%; background: #222; color: #eee; border: 1px solid #444; }
    #gallery .row { display: flex; gap: 4px; margin-top: 6px; }
    #gallery button { flex: 1; background: #333; color: #eee; border: 1px solid #555; cursor: pointer; }
    #gallery .dirs { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; margin-top: 4px; }
    #gallery .dirs button.on { background: #865; }
    #gallery pre { white-space: pre-wrap; color: #cfc; margin: 8px 0 0; }
  `;
  document.head.appendChild(style);
  const panel = document.createElement('div');
  panel.id = 'gallery';
  document.body.appendChild(panel);

  const state: State = { ...DEFAULTS, ...fromUrl() };
  const floor = new Graphics();
  const lights = new Container();
  const shadows = new Container();
  const units = new Container({ sortableChildren: true });
  const world = new Container();
  world.addChild(floor, lights, shadows, units);
  app.stage.addChild(world);

  let shown: Shown | null = null;
  /** The hero or other animation shown, for feet(). */
  let hero: HeroAnim | null = null;
  let sprite: Anim | null = null;
  let views: { node: Container; shadow: Container | null; set(direction: number, frame: number): void; direction: number }[] = [];
  let time = 0;
  let scroll = { x: 0, y: 0 };
  let loading: Promise<void> = Promise.resolve();
  let error = '';

  // ——— Sources ———
  const heroes = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', ...(warlockInstalled ? ['warlock'] : [])];
  // The preview hero is a single baked sheet per mode, like a unit in classes.json.
  const bakedHero = () => warlockInstalled && state.kind === 'hero' && state.id === 'warlock';
  const units_ = (await classManifest()) ?? {};
  const monsters = await loadMonsterData();
  const missiles = (await missileManifest()) ?? {};
  const gear = new Map<string, ClassGear | null>();
  const gearOf = async (id: string) => {
    if (!gear.has(id)) gear.set(id, await galleryGear(id));
    return gear.get(id) ?? null;
  };

  function ids(kind: Kind): [string, string][] {
    if (kind === 'hero') return heroes.map((id) => [id, id]);
    if (kind === 'unit') return Object.keys(units_).map((id) => [id, id]);
    if (kind === 'monster') return monsterLooks(monsters);
    if (kind === 'missile') return Object.keys(missiles).sort().map((id) => [id, id]);
    return Object.keys(monsters?.missiles ?? {}).sort().map((id) => [id, id]);
  }

  // ——— Loading what's picked ———
  async function load() {
    error = '';
    try {
      shown = await build();
    } catch (e) {
      shown = null;
      error = String(e);
    }
    time = 0;
    state.frame = 0;
    rebuildViews();
    render();
  }

  async function build(): Promise<Shown | null> {
    const { kind, id } = state;
    if (kind === 'hero' && !bakedHero()) {
      const cls = await gearOf(id);
      if (!cls) throw new Error(`${id} has no layered gear extract`);
      const wcs = weaponClasses(cls);
      if (!wcs.includes(state.wc)) state.wc = cls.loadouts[0]?.weaponClass ?? wcs[0];
      const variants = layerVariants(cls);
      const loadout = cls.loadouts.find((l) => l.weaponClass === state.wc);
      const hands = variants.hand(state.wc);
      if (state.hand && !hands.includes(state.hand)) state.hand = '';
      if (!state.hand) state.hand = loadout?.layers.RH ?? loadout?.layers.LH ?? hands[0] ?? '';
      const wear: Record<string, string> = { HD: state.helm };
      for (const layer of ['TR', 'LG', 'RA', 'LA', 'S1', 'S2']) wear[layer] = state.armor;
      const handLayer = state.wc === 'BOW' || state.wc === 'XBW' ? 'LH' : 'RH';
      if (state.hand) wear[handLayer] = state.hand;
      if (state.wc === 'HT2' || state.wc === '1SS' || state.wc === '1JS' || state.wc === '1ST' || state.wc === '1JT') wear.LH = state.hand;
      if (cls.bareHands) {
        wear.RH ??= 'LIT';
        wear.LH ??= 'LIT';
      }
      if (state.shield) wear.SH = state.shield;
      wear.S3 = 'LIT';
      const look = await loadGalleryLook(id, state.wc, wear);
      if (!look) return null;
      const modes = Object.keys(look.anims);
      if (!modes.includes(state.mode)) state.mode = modes.includes('NU') ? 'NU' : modes[0];
      const anim = look.anims[state.mode as keyof HeroLook['anims']]!;
      const info = cls.anims[`${state.wc}-${state.mode}`] ?? cls.anims[`HTH-${state.mode}`];
      return heroShown(anim, state.mode, info?.events, `${state.wc}-${state.mode}${cls.anims[`${state.wc}-${state.mode}`] ? '' : ' (HTH)'}`);
    }
    if (kind === 'unit' || bakedHero()) {
      const sheets = units_[id] ?? {};
      const modes = Object.keys(sheets).filter((m) => !m.includes('-'));
      if (!modes.includes(state.mode)) state.mode = modes.includes('NU') ? 'NU' : modes[0];
      const info: SheetInfo = sheets[state.mode];
      // A wereform's run as Game.ts plays it, by its own stride.
      const run = state.mode === 'RN' && RUN_STRIDE[id] ? (vx: number, vy: number) => runFrames(vx, vy, 1, RUN_STRIDE[id]) : undefined;
      return spriteShown(await loadAnim(info), info.fps ?? D2_FPS, 'normal', null, undefined, [`file ${info.file}`], run);
    }
    if (kind === 'monster') {
      const sheets = (await (await fetch(`../d2/sprites/monsters/${id}.json`)).json()) as Record<string, PackedSheet>;
      const modes = Object.keys(sheets);
      if (!modes.includes(state.mode)) state.mode = modes.includes('NU') ? 'NU' : modes[0];
      const sheet = sheets[state.mode];
      const anim = await loadPackedAnim(sheet);
      const velocity = monsterVelocity(monsters, id);
      const walk = state.mode === 'WL' && velocity ? (vx: number, vy: number) => monsterWalkFps(anim, velocity, vx, vy) : undefined;
      const names = monsterNames(monsters, id);
      return spriteShown(anim, sheet.fps, 'normal', null, sheet.events, [`monsters ${names.join(', ')}`, `velocity ${velocity ?? '?'}`], walk);
    }
    if (kind === 'missile') {
      const info: MissileInfo = missiles[id];
      const anim = await takeMissile(info);
      return missileShown(anim, [`file ${info.file}`, info.explosion ? `explodes ${info.explosion}` : '', info.overlay ? `overlay ${info.overlay}` : '']);
    }
    const info = monsters?.missiles[id];
    if (!info) return null;
    const anim = await loadMonsterMissile(info);
    if (!anim) throw new Error(`${id} is invisible`);
    return missileShown(anim, [`velocity ${info.velocity}/frame, range ${info.range} frames`]);
  }

  function heroShown(anim: HeroAnim, mode: string, events: Record<number, number> | undefined, label: string): Shown {
    const idle = mode === 'NU';
    hero = anim;
    return {
      directions: anim.directions,
      framesPerDirection: anim.framesPerDirection,
      fps: heroFps(anim, idle),
      // The run as Game.ts plays it: its stride moves on with the floor covered.
      gameFps: mode === 'RN' ? (vx, vy) => runFrames(vx, vy, 1, RUN_STRIDE[state.id]) : undefined,
      events,
      blend: 'normal',
      light: null,
      view() {
        const hero = new HeroView();
        // Cast from its shadow-flagged layers, as shadows.ts castHero: one flattened, darkened picture.
        const shadow = hero.shadow;
        shadow.tint = 0x000000;
        shadow.skew.set(SHADOW_SKEW, 0);
        shadow.scale.set(1, SHADOW_SCALE);
        shadow.filters = [new AlphaFilter({ alpha: 0.5 })];
        return { node: hero, shadow, set: (d, f) => hero.show(anim, d, f) };
      },
      describe(direction, frame) {
        const index = direction * anim.framesPerDirection + frame;
        const order = [...anim.order[index]].map((i) => {
          const layer = anim.layers[i];
          const drawn = layer.frames[index] ? '' : '·';
          const blend = layer.blend === undefined ? '' : `~${layer.blend}`;
          return `${layer.component}${blend}${layer.shadow ? '' : '°'}${drawn}`;
        });
        return [`cof ${label}`, `fps D2 ${anim.fps ?? '? (old extract)'}`, `order ${order.join(' ')}`, '(~n draw effect, ° no shadow, · empty)'];
      },
    };
  }

  function spriteShown(
    anim: Anim,
    fps: number,
    blend: 'add' | 'normal',
    light: Shown['light'],
    events: Record<number, number> | undefined,
    lines: string[],
    gameFps?: Shown['gameFps'],
  ): Shown {
    sprite = anim;
    return {
      directions: anim.directions,
      framesPerDirection: anim.framesPerDirection,
      fps,
      gameFps,
      events,
      blend,
      light,
      view() {
        const sprite = new Sprite();
        sprite.anchor.set(anim.anchorX, anim.anchorY);
        sprite.blendMode = blend;
        const shadow = new Sprite();
        shadow.anchor.set(anim.anchorX, anim.anchorY);
        shadow.tint = 0x000000;
        shadow.alpha = 0.5;
        shadow.skew.set(SHADOW_SKEW, 0);
        shadow.scale.set(1, SHADOW_SCALE);
        return {
          node: sprite,
          // D2 shadows units, not missiles.
          shadow: blend === 'add' || light ? null : shadow,
          set(d, f) {
            const texture: Texture = anim.frames[d % anim.directions][f];
            sprite.texture = texture;
            const cast = shadowFrame(texture);
            shadow.visible = !!cast;
            if (cast) shadow.texture = cast;
          },
        };
      },
      describe: () => lines.filter(Boolean),
    };
  }

  function missileShown(anim: MissileAnim, lines: string[]): Shown {
    const loop = anim.loop ? `loop ${anim.loop[0]}-${anim.loop[1]}` : 'one-shot';
    const light = anim.light ? `light r${anim.light.radius} #${anim.light.color.toString(16).padStart(6, '0')}${anim.light.flicker ? ` flicker ${anim.light.flicker}` : ''}` : 'no light';
    return spriteShown(anim, anim.fps, anim.blend, anim.light, undefined, [...lines, `blend ${anim.blend}`, loop, light]);
  }

  // ——— Drawing ———
  function rebuildViews() {
    // A hero's shadow goes with it (HeroView.destroy).
    shadows.removeChildren();
    units.removeChildren().forEach((c) => c.destroy());
    lights.removeChildren().forEach((c) => c.destroy());
    views = [];
    if (!shown) return;
    const all = state.dir < 0;
    const directions = all ? clockwise(shown.directions >= 8 ? shown.directions : 8).filter((d) => d < shown!.directions || shown!.directions < 8) : [state.dir % Math.max(1, shown.directions)];
    const ring = all ? 120 + shown.directions * 4 : 0;
    for (const direction of directions) {
      const view = shown.view();
      // Clockwise from the bottom, each standing where it faces, the nearer in front.
      const at = all ? heading(direction, shown.directions >= 8 ? shown.directions : 8) : { x: 0, y: 0 };
      view.node.position.set(at.x * ring, at.y * ring * 0.75);
      view.node.zIndex = view.node.y;
      units.addChild(view.node);
      if (view.shadow) {
        view.shadow.position.copyFrom(view.node.position);
        shadows.addChild(view.shadow);
      }
      if (shown.light) {
        const glow = new Graphics();
        const rx = shown.light.radius * LIGHT_SUBTILE;
        for (let k = 4; k >= 1; k--) glow.ellipse(0, 0, (rx * k) / 4, (rx * k) / 8).fill({ color: shown.light.color, alpha: 0.08 });
        glow.blendMode = 'add';
        glow.position.copyFrom(view.node.position);
        lights.addChild(glow);
      }
      views.push({ ...view, direction });
    }
  }

  function drawFloor() {
    const { width, height } = app.screen;
    floor.clear();
    floor.rect(-width, -height, width * 2, height * 2).fill(0x34312c);
    const span = Math.ceil(Math.max(width, height) / state.zoom) + SUBTILE_W * 10;
    // The floor's two axes: lines 2:1, a subtile apart, every fifth (a tile's edge) brighter.
    const ox = ((scroll.x % (SUBTILE_W * 5)) + SUBTILE_W * 5) % (SUBTILE_W * 5);
    const oy = ((scroll.y % (SUBTILE_H * 5)) + SUBTILE_H * 5) % (SUBTILE_H * 5);
    for (let i = -span / SUBTILE_H; i <= span / SUBTILE_H; i++) {
      const strong = ((i % 5) + 5) % 5 === 0;
      const c = i * SUBTILE_H + oy - ox / 2;
      floor.moveTo(-span, c - span / 2).lineTo(span, c + span / 2);
      floor.stroke({ width: 1, color: strong ? 0x5a554c : 0x423e37 });
      const d = i * SUBTILE_H + oy + ox / 2;
      floor.moveTo(-span, d + span / 2).lineTo(span, d - span / 2);
      floor.stroke({ width: 1, color: strong ? 0x5a554c : 0x423e37 });
    }
    // Where the feet go.
    floor.moveTo(-6, 0).lineTo(6, 0).moveTo(0, -3).lineTo(0, 3).stroke({ width: 1, color: 0xa08040 });
  }

  function currentFps() {
    if (!shown) return D2_FPS;
    if (state.rate === 'custom') return state.fps;
    if (state.rate === 'game' && shown.gameFps) {
      const h = heading(Math.max(0, state.dir), shown.directions);
      return shown.gameFps(h.x * state.ground, h.y * state.ground);
    }
    return shown.fps;
  }

  function render() {
    const { width, height } = app.screen;
    // The floor goes by as far as the frames shown take at this rate, so stepping a frame moves it a frame's worth.
    if (shown) {
      const h = heading(Math.max(0, state.dir), shown.directions);
      const seconds = state.frame / Math.max(0.01, currentFps());
      scroll = { x: -h.x * state.ground * seconds, y: -h.y * state.ground * seconds };
    }
    world.scale.set(state.zoom);
    world.position.set(Math.round(130 + width / 2), Math.round(height / 2 + 40 * state.zoom));
    drawFloor();
    shadows.visible = state.shadow;
    lights.visible = state.light;
    if (shown) {
      const n = shown.framesPerDirection;
      const frame = shownFrame(n);
      for (const view of views) view.set(view.direction, frame);
    }
    const box = panel.querySelector('pre');
    if (box) box.textContent = info().join('\n');
  }

  /** The frame shown of `n`: looping round, or held on the last. */
  function shownFrame(n: number) {
    return state.loop ? ((state.frame % n) + n) % n : Math.max(0, Math.min(n - 1, state.frame));
  }

  function info() {
    if (error) return [`error: ${error}`];
    if (!shown) return ['nothing to show'];
    const n = shown.framesPerDirection;
    const frame = shownFrame(n);
    const fps = currentFps();
    const h = heading(Math.max(0, state.dir), shown.directions);
    const floorPace = floorSpeed(h.x * state.ground, h.y * state.ground);
    const events = shown.events ? Object.entries(shown.events).map(([f, e]) => `${f}:${['', 'hit', 'missile', 'sound', 'skill'][e] ?? e}`).join(' ') : 'none';
    return [
      `${state.kind} ${state.id}${state.kind.endsWith('issile') ? '' : ` ${state.mode}`}`,
      `dirs ${shown.directions} × frames ${n}`,
      `frame ${frame + 1}/${n}  dir ${state.dir < 0 ? 'all' : state.dir}`,
      `fps D2 ${round(shown.fps)}  playing ${round(fps)}${state.rate === 'game' && shown.gameFps ? ' (game)' : ''}`,
      `cycle ${round(n / fps)} s`,
      `ground ${state.ground} px/s = ${round(floorPace)} subtiles/s`,
      `events ${events}`,
      ...shown.describe(Math.max(0, state.dir) % Math.max(1, shown.directions), frame),
    ];
  }

  // ——— The panel ———
  async function buildPanel() {
    const cls = state.kind === 'hero' && !bakedHero() ? await gearOf(state.id) : null;
    const variants = cls ? layerVariants(cls) : null;
    const options = (list: [string, string][], value: string) =>
      list.map(([v, label]) => `<option value="${v}"${v === value ? ' selected' : ''}>${label}</option>`).join('');
    const field = (key: string, label: string, list: [string, string][]) =>
      `<label>${label}</label><select data-key="${key}">${options(list, String(state[key as keyof State]))}</select>`;
    const kinds: [string, string][] = [
      ['hero', 'Hero (layers)'],
      ['unit', 'Unit (classes.json)'],
      ['monster', 'Monster look'],
      ['missile', 'Class missile / overlay'],
      ['monsterMissile', 'Monster missile'],
    ];
    const modes: [string, string][] = shownModes().map((m) => [m, m]);
    const directions = shown?.directions ?? 8;
    let html = field('kind', 'kind', kinds) + field('id', 'what', ids(state.kind));
    if (cls && variants) {
      html += field('wc', 'weapon class', weaponClasses(cls).map((w) => [w, w]));
      html += field('armor', 'body armour', ['LIT', 'MED', 'HVY'].map((v) => [v, v]));
      html += field('helm', 'helm', variants.helm.map((v) => [v, v]));
      html += field('hand', 'weapon', variants.hand(state.wc).map((v) => [v, v]));
      html += field('shield', 'shield', [['', 'none'], ...variants.shield.map((v): [string, string] => [v, v])]);
    }
    html += field('mode', 'mode', modes);
    html += `<label>direction (D2 index; clockwise from S)</label><div class="dirs">`;
    html += `<button data-dir="-1" class="${state.dir < 0 ? 'on' : ''}" style="grid-column: span 8">all</button>`;
    for (const d of clockwise(directions >= 8 ? directions : 8)) {
      if (d >= directions && directions >= 8) continue;
      html += `<button data-dir="${d}" class="${state.dir === d ? 'on' : ''}">${d}</button>`;
    }
    html += `</div>`;
    html += field('rate', 'rate', [
      ['d2', "D2's (animdata / missiles.txt)"],
      ['game', "the game's (by ground speed)"],
      ['custom', 'custom fps'],
    ]);
    html += `<label>custom fps</label><input type="number" data-key="fps" value="${state.fps}" step="0.5">`;
    html += field('speed', 'speed', ['0.1', '0.25', '0.5', '1', '2'].map((v) => [v, `${v}×`]));
    html += `<label>ground px/s (game run 150)</label><input type="number" data-key="ground" value="${state.ground}" step="10">`;
    html += field('zoom', 'zoom', ['1', '2', '3', '4'].map((v) => [v, `${v}×`]));
    html += `<div class="row"><button data-act="back">◀ frame</button><button data-act="play">${state.playing ? 'pause' : 'play'}</button><button data-act="next">frame ▶</button></div>`;
    html += `<div class="row"><button data-act="loop">${state.loop ? 'loop: on' : 'loop: off'}</button><button data-act="shadow">shadow ${state.shadow ? 'on' : 'off'}</button><button data-act="light">light ${state.light ? 'on' : 'off'}</button></div>`;
    html += `<pre></pre>`;
    panel.innerHTML = html;
    for (const select of panel.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-key]')) {
      select.addEventListener('change', () => {
        const key = select.dataset.key as keyof State;
        const value = typeof DEFAULTS[key] === 'number' ? Number(select.value) : select.value;
        void set({ [key]: value } as Partial<State>);
      });
    }
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-dir]')) {
      button.addEventListener('click', () => void set({ dir: Number(button.dataset.dir) }));
    }
    for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-act]')) {
      button.addEventListener('click', () => {
        const act = button.dataset.act;
        if (act === 'play') void set({ playing: !state.playing });
        if (act === 'back') void set({ playing: false, frame: state.frame - 1 });
        if (act === 'next') void set({ playing: false, frame: state.frame + 1 });
        if (act === 'loop') void set({ loop: !state.loop });
        if (act === 'shadow') void set({ shadow: !state.shadow });
        if (act === 'light') void set({ light: !state.light });
      });
    }
  }

  function shownModes(): string[] {
    if (state.kind === 'hero' && !bakedHero()) {
      const cls = gear.get(state.id);
      if (!cls) return [state.mode];
      return [...new Set(Object.keys(cls.anims).flatMap((k) => (k.startsWith(`${state.wc}-`) || k.startsWith('HTH-') ? [k.split('-')[1]] : [])))];
    }
    if (state.kind === 'unit' || bakedHero()) return Object.keys(units_[state.id] ?? {}).filter((m) => !m.includes('-'));
    if (state.kind === 'monster') return Object.keys(monsters?.index[state.id] ?? {});
    return [state.mode];
  }

  /** Changes what's shown; reloads when the animation itself changes. */
  async function set(change: Partial<State>) {
    const reload = ['kind', 'id', 'wc', 'armor', 'helm', 'hand', 'shield', 'mode'].some(
      (key) => key in change && change[key as keyof State] !== state[key as keyof State],
    );
    const relayout = 'dir' in change && change.dir !== state.dir;
    if (change.kind && change.kind !== state.kind) {
      change.id ??= ids(change.kind)[0]?.[0] ?? '';
      change.mode ??= '';
    }
    if (change.id && change.id !== state.id) change.mode ??= state.mode;
    Object.assign(state, change);
    if ('frame' in change || 'playing' in change) time = state.frame / Math.max(1, currentFps());
    history.replaceState(null, '', `?gallery&${new URLSearchParams(toUrl(state))}`);
    if (reload) {
      loading = load();
      await loading;
      // A frame asked for with the change still holds once the new animation is in.
      if (change.frame !== undefined) {
        state.frame = change.frame;
        time = state.frame / Math.max(1, currentFps());
      }
    } else if (relayout) rebuildViews();
    await buildPanel();
    render();
  }

  app.ticker.add((ticker) => {
    const dt = Math.min(0.1, ticker.deltaMS / 1000) * state.speed;
    if (state.playing && shown) {
      time += dt;
      state.frame = Math.floor(time * currentFps());
      if (!state.loop && state.frame >= shown.framesPerDirection) state.frame = shown.framesPerDirection - 1;
    }
    render();
  });

  const api = {
    set: (change: Partial<State>) => set(change),
    ready: () => loading,
    info: () => info(),
    state: () => ({ ...state }),
    ids: (kind: Kind) => ids(kind).map(([id]) => id),
    modes: () => shownModes(),
    /** Where the hero's feet are (the lowest pixels of her legs, LG) in each frame facing `direction`: to measure her stride. */
    feet: (direction: number) => (state.kind === 'hero' && !bakedHero() ? hero && heroFeet(hero, direction) : sprite && spriteFeet(sprite, direction)),
  };
  (window as unknown as { gallery: typeof api }).gallery = api;

  loading = load();
  await loading;
  await buildPanel();
  render();
}

// ——— Helpers ———

/** heroFeet for a one-picture animation (a monster's walk): its lowest pixels, split into blobs, relative to its feet. */
function spriteFeet(anim: Anim, direction: number) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return anim.frames[direction].map((texture) => {
    const { frame, orig, trim } = texture;
    canvas.width = frame.width;
    canvas.height = frame.height;
    context.clearRect(0, 0, frame.width, frame.height);
    context.drawImage(texture.source.resource as CanvasImageSource, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
    const data = context.getImageData(0, 0, frame.width, frame.height).data;
    const opaque = (x: number, y: number) => data[(y * frame.width + x) * 4 + 3] > 0;
    const left = (trim?.x ?? 0) - anim.anchorX * orig.width;
    const top = (trim?.y ?? 0) - anim.anchorY * orig.height;
    return blobsAt(frame.width, frame.height, opaque, left, top);
  });
}

/** The lowest opaque rows of a w×h picture placed at (left, top), as blobs of columns. */
function blobsAt(width: number, height: number, opaque: (x: number, y: number) => boolean, left: number, top: number) {
  let bottom = -1;
  for (let y = height - 1; y >= 0 && bottom < 0; y--) for (let x = 0; x < width; x++) if (opaque(x, y)) bottom = y;
  const columns: number[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = Math.max(0, bottom - 3); y <= bottom; y++) {
      if (!opaque(x, y)) continue;
      columns.push(x);
      break;
    }
  }
  const blobs: { x: number; y: number }[] = [];
  let start = columns[0];
  for (let i = 1; i <= columns.length; i++) {
    if (i < columns.length && columns[i] - columns[i - 1] <= 3) continue;
    blobs.push({ x: left + (start + columns[i - 1]) / 2, y: top + bottom });
    start = columns[i];
  }
  return blobs;
}

/**
 * The feet in each frame of `anim` facing `direction`: the legs layer's (LG) pixels within a few rows of its lowest,
 * split into blobs where they're apart, each blob's centre relative to the hero's feet point.
 */
function heroFeet(anim: HeroAnim, direction: number) {
  const legs = anim.layers.find((l) => l.component === 'LG');
  if (!legs) return null;
  return Array.from({ length: anim.framesPerDirection }, (_, f) => {
    const frame = legs.frames[direction * anim.framesPerDirection + f];
    if (!frame) return [];
    const { texture } = frame;
    const source = texture.source;
    const data = source.resource as Uint8Array;
    const { x: fx, y: fy, width, height } = texture.frame;
    const opaque = (x: number, y: number) => data[((fy + y) * source.pixelWidth + fx + x) * 4 + 3] > 0;
    return blobsAt(width, height, opaque, frame.x, frame.y);
  });
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function fromUrl(): Partial<State> {
  const params = new URLSearchParams(location.search);
  const out: Record<string, unknown> = {};
  for (const [key, value] of params) {
    if (!(key in DEFAULTS)) continue;
    const d = DEFAULTS[key as keyof State];
    out[key] = typeof d === 'number' ? Number(value) : typeof d === 'boolean' ? value !== '0' && value !== 'false' : value;
  }
  return out as Partial<State>;
}

function toUrl(state: State): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(state)) if (value !== DEFAULTS[key as keyof State] && key !== 'frame') out[key] = String(value);
  return out;
}

function weaponClasses(cls: ClassGear) {
  return [...new Set(Object.keys(cls.anims).map((k) => k.split('-')[0]))];
}

/** Every variant extracted for the helm, a weapon class's hands and the shield. */
function layerVariants(cls: ClassGear) {
  const by = new Map<string, Set<string>>();
  for (const key of Object.keys(cls.sheets)) {
    const [layer, variant, , wc] = key.split('-');
    const k = layer === 'RH' || layer === 'LH' ? `${layer}-${wc}` : layer;
    if (!by.has(k)) by.set(k, new Set());
    by.get(k)!.add(variant);
  }
  const list = (k: string) => [...(by.get(k) ?? [])].sort();
  return {
    helm: list('HD'),
    shield: list('SH'),
    hand: (wc: string) => [...new Set([...list(`RH-${wc}`), ...list(`LH-${wc}`)])],
  };
}

/** Monster looks with the monsters that wear them, for the picker. */
function monsterLooks(data: D2MonsterData | null): [string, string][] {
  if (!data) return [];
  return Object.keys(data.index).map((look) => {
    const names = monsterNames(data, look);
    return [look, `${look}${names.length ? ` — ${names.slice(0, 2).join(', ')}` : ''}`];
  });
}

function monsterNames(data: D2MonsterData | null, look: string) {
  if (!data) return [];
  const names = Object.values(data.catalog.monsters).filter((m) => m.sprite === look).map((m) => m.name);
  const uniques = Object.values(data.catalog.superUniques).filter((s) => s.sprite === look).map((s) => s.name);
  return [...new Set([...uniques, ...names])];
}

function monsterVelocity(data: D2MonsterData | null, look: string) {
  if (!data) return null;
  const monster = Object.values(data.catalog.monsters).find((m) => m.sprite === look);
  return monster?.speed[0] ?? null;
}

/** enemies.ts walkFps: the walk at D2's rate at its monstats Velocity, scaled by the floor it covers. */
function monsterWalkFps(anim: Anim, velocity: number, vx: number, vy: number) {
  if (!anim.fps) return MONSTER_WALK_FALLBACK;
  return Math.min(anim.fps * 2, Math.max(8, (anim.fps * floorSpeed(vx, vy)) / velocity));
}
