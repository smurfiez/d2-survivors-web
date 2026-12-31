// The front end's drawing surface: one 800×600 canvas, D2's own resolution, scaled to fit the window over a black
// backdrop, with the pointer mapped back to D2's pixels. Screens draw onto it every animation frame.
//
// On a portrait screen (HOR-92) the letterboxed frame would leave D2's 35 px buttons about 17 px tall on a phone, so
// the canvas fills the screen instead and shows a crop of the 800×600 frame around its centre (the menus' button
// column, x 264–536), scaled up until a button is at least 44 px tall. Screens keep drawing in D2's pixels and read
// `view` to fit what falls outside the crop (the logo, footers, sliders) into it. Portrait is portrait.ts's gate, an
// upright phone or tablet, shared with the in-run HUD; desktop and phones held sideways keep the letterboxed frame.
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { currentKeydown, watchKeydowns } from '../keyRoute.ts';
import { inputMode, promptKey } from '../padPrompts.ts';
import { isPortrait, isSidewaysPhone } from '../portrait.ts';

/**
 * A line a player must read, in `font` (HOR-2444): on a phone held sideways, which shows the whole frame at about 0.65×,
 * the next of D2's fonts up, about the line's own size at 1× there. font16 printed about 10 px.
 */
export function readFont(font: 'font16'): 'font16' | 'font24' {
  return isSidewaysPhone() && !isPortrait() ? 'font24' : font;
}
import { asset, type FontName, type Rgb, type TextOptions, type UiArt } from '../ui.ts';
import type { FrontendAnim } from './manifest.ts';
import './frontend.css';

export const WIDTH = 800;
export const HEIGHT = 600;

/** Portrait: CSS pixels per D2 pixel at least, so a 35 px D2 button is 44 px tall, the smallest tap target iOS asks for. */
const MIN_SCALE = 44 / 35;
/** Portrait: the crop's width in D2 pixels, D2's 272 px button column with a margin; narrower only when the scale needs it. */
const CROP = 300;
/** Portrait: never narrower than the buttons themselves and a few pixels, on the smallest phones. */
const MIN_CROP = 280;
/**
 * A phone held sideways (HOR-2269) shows the whole frame at about 0.65×, a 35 px stone about 23 px tall: a press this
 * near a target, in CSS pixels, counts as on it, up to a 44 px box round it and never past a nearer one.
 */
const REACH = 44;

/**
 * The part of D2's 800×600 frame on screen, in its pixels. Landscape: the whole frame. Portrait: a crop around the
 * centre (or where a screen pans it), which can run past the frame's top and bottom on a tall phone.
 */
export interface View {
  portrait: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  /** CSS pixels per D2 pixel (portrait only). */
  scale: number;
  /**
   * Where the safe area starts and ends, clear of the notch and the home bar, in D2's y. Over a run in portrait the
   * bottom is also clear of the HUD's control panel, which stays on screen under the menu (HOR-214).
   */
  top: number;
  bottom: number;
}

const LANDSCAPE: View = { portrait: false, x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1, top: 0, bottom: HEIGHT };

/** One screen of the front end. Times are seconds since it opened. */
export interface Screen {
  draw(g: CanvasRenderingContext2D, t: number): void;
  pointerMove?(x: number, y: number, t: number): void;
  pointerDown?(x: number, y: number, t: number): void;
  pointerUp?(x: number, y: number, t: number): void;
  /** True when the screen used the key. */
  key?(e: KeyboardEvent, t: number): boolean;
  /** The mouse wheel, in CSS pixels down. */
  wheel?(dy: number): void;
  /** Drawn under a DOM window (Charsi's from the menu) rather than as a screen of its own: no input, behind the page. */
  backdrop?: boolean;
}

export interface TextStyle extends TextOptions {
  font: FontName;
}

export class Surface {
  readonly ui: UiArt;
  private root = document.createElement('div');
  private canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private screen: Screen | null = null;
  private overRun = false;
  private opened = 0;
  /** The keydown being dispatched as it opened (keyRoute.ts currentKeydown): never this screen's. */
  private openedBy: object | null = null;
  private frame = 0;
  private images = new Map<string, HTMLImageElement>();
  private decoded = new Map<string, Promise<void>>();
  private texts = new Map<string, HTMLCanvasElement>();
  /** What's showing of D2's frame; replaced whenever the screen's shape changes. */
  view: View = LANDSCAPE;
  /** The screen size `view` was laid out for ('' in landscape, which never touches the canvas). */
  private sized = '';
  /** Portrait: the D2 x the crop centres on, where the screen pans it (the campfire follows the lit hero). */
  private panX = WIDTH / 2;
  /** Reads the safe-area insets, which only CSS knows. */
  private safe = document.createElement('div');
  /** When a finger last pressed the canvas, until the click that follows it. */
  private tapped: number | null = null;
  /** Whether the press being handled is a finger's (or a pen's) rather than the mouse's. */
  finger = false;
  /** The tap targets drawn this frame: a sideways phone's reach (`reach`), and tests' (window.frontend, dev builds). */
  private targets: { label: string; x: number; y: number; width: number; height: number; disabled: boolean }[] = [];

  constructor(ui: UiArt) {
    this.ui = ui;
    this.root.id = 'frontend';
    this.root.className = 'hidden';
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.safe.className = 'frontend-safe';
    this.root.append(this.canvas, this.safe);
    document.body.append(this.root);
    this.g = this.canvas.getContext('2d')!;
    this.g.imageSmoothingEnabled = false;
    // A 2D context the GPU's loss took comes back blank and as new (HOR-4230): its frames draw again by themselves, but
    // D2's pixels would come out smoothed.
    this.canvas.addEventListener('contextrestored', () => (this.g.imageSmoothingEnabled = false));

    this.canvas.addEventListener('pointermove', (e) => this.pointer(e, 'pointerMove'));
    this.canvas.addEventListener('pointerdown', (e) => {
      this.finger = e.pointerType !== 'mouse';
      if (this.finger) this.tapped = e.timeStamp;
      this.pointer(e, 'pointerDown');
    });
    // A tap's click comes after the finger lifts, where it was: when the press already opened a page dialog there
    // (Transfer Save), the click would land on the dialog's button under the finger and close it again. Swallow it.
    addEventListener(
      'click',
      (e) => {
        if (this.tapped !== null && e.target !== this.canvas && e.timeStamp - this.tapped < 1000) {
          e.preventDefault();
          e.stopPropagation();
        }
        this.tapped = null;
      },
      true,
    );
    addEventListener('pointerdown', (e) => e.target !== this.canvas && (this.tapped = null), true);
    addEventListener('pointerup', (e) => this.pointer(e, 'pointerUp'));
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.screen?.wheel) return;
        e.preventDefault();
        this.screen.wheel(e.deltaY);
      },
      { passive: false },
    );
    watchKeydowns();
    addEventListener('keydown', (e) => {
      // Skip keys another screen already used, and the very key that opened this one (Enter leaving Charsi).
      // By the event itself, never its timeStamp, which Windows can stamp behind the page's clock (keyRoute.ts, HOR-8385).
      if (!this.screen || e.defaultPrevented || e.repeat || e === this.openedBy) return;
      if (this.screen.key?.(e, this.time())) e.preventDefault();
    });
    if (import.meta.env.DEV) {
      Object.assign(window, {
        frontend: {
          view: () => ({ ...this.view }),
          targets: () => this.targets.map((t) => ({ ...t, client: this.toClient(t.x, t.y, t.width, t.height) })),
          /** Where a point in D2's pixels shows on the page, for tests to tap what isn't a target (a hero at the fire). */
          client: (x: number, y: number) => this.toClient(x, y, 0, 0),
        },
      });
    }
  }

  get open() {
    return this.screen !== null;
  }

  /**
   * Puts a screen up (replacing the one showing) and keeps drawing it until hide(). `overRun` draws it over the paused
   * game, dimmed, as D2 draws its in-game menus, instead of on black; `ending` dims it darker, a death's or victory's
   * screen (HOR-3126).
   */
  show(screen: Screen, overRun = false, ending = false) {
    this.screen = screen;
    this.overRun = overRun;
    this.opened = performance.now();
    this.openedBy = currentKeydown();
    this.panX = WIDTH / 2;
    this.root.classList.remove('hidden');
    this.root.classList.toggle('over-run', overRun);
    this.root.classList.toggle('ending', overRun && ending);
    document.body.classList.add('frontend-open');
    document.body.classList.toggle('frontend-over-run', overRun);
    document.body.classList.toggle('frontend-backdrop', !!screen.backdrop);
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  hide() {
    this.screen = null;
    this.root.classList.add('hidden');
    document.body.classList.remove('frontend-open', 'frontend-over-run', 'frontend-backdrop');
    cancelAnimationFrame(this.frame);
  }

  /** An image from public/d2, loading in the background; draw() skips it until it has arrived. */
  image(file: string) {
    let image = this.images.get(file);
    if (!image) {
      image = new Image();
      image.src = asset(file);
      this.images.set(file, image);
    }
    return image;
  }

  /** Resolves once these images are decoded (or failed: a missing image just doesn't draw). */
  ready(files: string[]) {
    return Promise.all(
      files.map((file) => {
        let done = this.decoded.get(file);
        if (!done) {
          done = this.image(file)
            .decode()
            .catch(() => {});
          this.decoded.set(file, done);
        }
        return done;
      }),
    ).then(() => {});
  }

  /** Draws `frame` of an animation with its draw point at (x, y); additive layers add light like D2's. */
  anim(g: CanvasRenderingContext2D, anim: FrontendAnim, frame: number, x: number, y: number, alpha = 1) {
    const image = this.image(anim.file);
    if (!image.complete || !image.naturalWidth || frame < 0 || frame >= anim.frames) return;
    const sx = (frame % anim.columns) * anim.width;
    const sy = Math.floor(frame / anim.columns) * anim.height;
    g.save();
    g.globalAlpha = alpha;
    if (anim.blend === 'add') g.globalCompositeOperation = 'lighter';
    g.drawImage(image, sx, sy, anim.width, anim.height, Math.round(x - anim.originX), Math.round(y - anim.originY), anim.width, anim.height);
    g.restore();
  }

  /** An image drawn at its own size with its top-left at (x, y). */
  picture(g: CanvasRenderingContext2D, file: string, x = 0, y = 0) {
    const image = this.image(file);
    if (image.complete && image.naturalWidth) g.drawImage(image, Math.round(x), Math.round(y));
  }

  /** Text in one of D2's bitmap fonts, rendered once and cached. */
  text(text: string, style: TextStyle) {
    const { font, color = null, align = 'center', maxWidth, balance = false, shadow = false } = style;
    const key = `${font}|${color?.join(',')}|${align}|${maxWidth}|${balance}|${shadow}|${promptKey()}|${text}`;
    let canvas = this.texts.get(key);
    if (!canvas) {
      const bitmap = this.ui.fonts[font];
      canvas = bitmap ? bitmap.canvas(text, { color, align, maxWidth, balance, shadow }) : document.createElement('canvas');
      this.texts.set(key, canvas);
    }
    return canvas;
  }

  /** Draws text with `x` at its left, centre or right edge per `align`, and `y` at its top. */
  print(g: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle, alpha = 1) {
    const canvas = this.text(text, style);
    const align = style.align ?? 'center';
    const left = align === 'center' ? x - canvas.width / 2 : align === 'right' ? x - canvas.width : x;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(canvas, Math.round(left), Math.round(y));
    g.restore();
  }

  /**
   * Text squeezed to fit `maxWidth` when it's wider (portrait's narrow crop), drawn like print(); returns its height
   * as drawn.
   */
  printFit(g: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle, maxWidth: number, alpha = 1) {
    const canvas = this.text(text, style);
    const scale = Math.min(1, maxWidth / canvas.width);
    const width = canvas.width * scale;
    const align = style.align ?? 'center';
    const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(canvas, left, y, width, canvas.height * scale);
    g.restore();
    return canvas.height * scale;
  }

  /** Portrait: centres the crop on D2's `x`, kept inside the frame. Nothing in landscape. */
  pan(x: number) {
    this.panX = x;
    if (!this.view.portrait) return;
    this.view.x = Math.min(WIDTH - this.view.width, Math.max(0, x - this.view.width / 2));
    this.transform();
  }

  /** Notes a tap target drawn this frame, for a sideways phone's reach and for tests to find and measure. */
  target(label: string, x: number, y: number, width: number, height: number, disabled = false) {
    this.targets.push({ label, x, y, width, height, disabled });
  }

  /** One of D2's text colours (Pal.PL2). */
  color(name: keyof UiArt['colors']): Rgb {
    return this.ui.colors[name];
  }

  private time() {
    return (performance.now() - this.opened) / 1000;
  }

  /**
   * Fits the canvas to the screen's shape. Landscape leaves it alone: D2's 800×600, letterboxed by frontend.css.
   * Portrait sizes it to the screen in device pixels and lays out the crop.
   */
  private layout() {
    const portrait = isPortrait();
    const width = this.root.clientWidth || innerWidth;
    const height = this.root.clientHeight || innerHeight;
    const ratio = Math.min(devicePixelRatio || 1, 3);
    // Over a run, portrait's control panel stays on screen under the menu: what's drawn keeps above it (HOR-214).
    const hud = portrait && this.overRun ? parseFloat(document.documentElement.style.getPropertyValue('--pt-ctrl-h')) || 0 : 0;
    const key = portrait ? `${width}x${height}@${ratio}/${hud}` : '';
    if (key === this.sized) return;
    this.sized = key;
    if (portrait) {
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
      // As wide as the button column allows, unless the screen's height (or the 44 px floor) wants it bigger; on a
      // tall phone the art then fills the height too.
      const scale = Math.min(width / MIN_CROP, Math.max(MIN_SCALE, Math.min(width / CROP, height / HEIGHT)));
      const safe = getComputedStyle(this.safe);
      const w = width / scale;
      const h = height / scale;
      const y = (HEIGHT - h) / 2;
      this.view = {
        portrait: true,
        x: (WIDTH - w) / 2,
        y,
        width: w,
        height: h,
        scale,
        top: y + (parseFloat(safe.paddingTop) || 0) / scale,
        bottom: y + h - ((parseFloat(safe.paddingBottom) || 0) + hud) / scale,
      };
    } else {
      this.canvas.width = WIDTH;
      this.canvas.height = HEIGHT;
      this.canvas.style.width = '';
      this.canvas.style.height = '';
      this.view = LANDSCAPE;
    }
    this.g.imageSmoothingEnabled = false;
  }

  /** Portrait: D2's pixels onto the canvas's device pixels, with the crop's top-left in the corner. */
  private transform() {
    const v = this.view;
    const k = (this.canvas.width / (this.canvas.clientWidth || this.canvas.width)) * v.scale;
    this.g.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
  }

  private draw() {
    if (!this.screen) return;
    this.layout();
    this.targets.length = 0;
    const g = this.g;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (this.view.portrait) g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.overRun) g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    else {
      g.fillStyle = '#000';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    // Portrait: the crop where the screen last panned it.
    this.pan(this.panX);
    this.screen.draw(g, this.time());
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private pointer(e: PointerEvent, kind: 'pointerMove' | 'pointerDown' | 'pointerUp') {
    if (!this.screen || (kind === 'pointerDown' && e.button !== 0)) return;
    const rect = this.canvas.getBoundingClientRect();
    const v = this.view;
    // Portrait: through the crop, at its scale. Landscape: the whole frame over the letterboxed canvas.
    const x = v.portrait ? v.x + (e.clientX - rect.left) / v.scale : ((e.clientX - rect.left) * WIDTH) / rect.width;
    const y = v.portrait ? v.y + (e.clientY - rect.top) / v.scale : ((e.clientY - rect.top) * HEIGHT) / rect.height;
    const [px, py] = !v.portrait && isSidewaysPhone() ? reach(this.targets, x, y, REACH / (rect.height / HEIGHT)) : [x, y];
    this.screen[kind]?.(px, py, this.time());
  }

  /** Where a rectangle in D2's pixels shows on the page, in CSS pixels (for tests). */
  /**
   * `el`, a page element over the canvas (PLAY ONLINE's field, HOR-7088), placed on D2's pixels x, y, `width`×`height`
   * as the canvas shows them now, its font scaled with them.
   */
  place(el: HTMLElement, x: number, y: number, width: number, height: number) {
    const at = this.toClient(x, y, width, height);
    // A touch field stays at 16 px or more so iOS and Android never zoom the page when it takes focus.
    const fontSize = Math.max(TOUCH ? 16 : 0, Math.round(at.height * 0.62));
    Object.assign(el.style, { position: 'fixed', left: `${at.x}px`, top: `${at.y}px`, width: `${at.width}px`, height: `${at.height}px`, fontSize: `${fontSize}px` });
  }

  private toClient(x: number, y: number, width: number, height: number) {
    const rect = this.canvas.getBoundingClientRect();
    const v = this.view;
    const sx = v.portrait ? v.scale : rect.width / WIDTH;
    const sy = v.portrait ? v.scale : rect.height / HEIGHT;
    return { x: rect.left + (x - v.x) * sx, y: rect.top + (y - v.y) * sy, width: width * sx, height: height * sy };
  }
}

/**
 * A press at (x, y) in D2's pixels, moved onto the target it's beside (HOR-2269): one it's outside of but within `size`
 * (a finger's box, in D2's pixels) of, centred on the target, the nearest when two reach it. Elsewhere, and on a target
 * already, it stays where it is. Greyed targets take nothing.
 */
export function reach(targets: readonly { x: number; y: number; width: number; height: number; disabled: boolean }[], x: number, y: number, size: number): [number, number] {
  const inside = (t: (typeof targets)[number]) => x >= t.x && x < t.x + t.width && y >= t.y && y < t.y + t.height;
  if (targets.some(inside)) return [x, y];
  let best: (typeof targets)[number] | null = null;
  let nearest = Infinity;
  for (const t of targets) {
    if (t.disabled) continue;
    const dx = Math.max(t.x - x, 0, x - (t.x + t.width));
    const dy = Math.max(t.y - y, 0, y - (t.y + t.height));
    if (dx > Math.max(0, (size - t.width) / 2) || dy > Math.max(0, (size - t.height) / 2)) continue;
    const d = Math.hypot(dx, dy);
    if (d < nearest) {
      nearest = d;
      best = t;
    }
  }
  if (!best) return [x, y];
  return [Math.min(best.x + best.width - 1, Math.max(best.x + 1, x)), Math.min(best.y + best.height - 1, Math.max(best.y + 1, y))];
}

/** From a stone button's end to where its face starts, inside the gem in its end (a 5×5 jewel centred 8.3 in) and its setting. */
const FACE_INSET = 17;

/** D2's 272×35 and 128×35 stone buttons: pressed while held, clicked on release, labels in Exocet. */
/**
 * The menus' rule (the owner, 10 Nov, docs/reference/menus-and-controls.md#the-menus-rules): a column's last stone, its
 * way back (BACK, CANCEL) or the main menu's OPTIONS, stands this much lower than the column's step of 40, as D2's main
 * menu sets EXIT DIABLO II apart.
 */
export const BACK_GAP = 20;

export class Button {
  x: number;
  y: number;
  label: string;
  disabled = false;
  /** Picked with the keyboard: the label lights up, since D2's buttons have no hover state. */
  focused = false;
  /** Asking to be pressed (the menu's NEWS with something new): the stone's two blue gems glow gold, pulsing slowly. */
  lit = false;
  private kind: 'wide' | 'medium';
  private files: [string, string];
  private action: () => void;
  private held = false;
  private over = false;

  constructor(kind: 'wide' | 'medium', files: [string, string], x: number, y: number, label: string, action: () => void) {
    this.kind = kind;
    this.files = files;
    this.x = x;
    this.y = y;
    this.label = label;
    this.action = action;
  }

  get width() {
    return this.kind === 'wide' ? 272 : 128;
  }

  get height() {
    return 35;
  }

  contains(x: number, y: number) {
    return x >= this.x && x < this.x + this.width && y >= this.y && y < this.y + this.height;
  }

  /** Returns whether the press landed on the button. */
  down(x: number, y: number) {
    if (this.disabled || !this.contains(x, y)) return false;
    this.held = true;
    this.over = true;
    play('click');
    return true;
  }

  move(x: number, y: number) {
    this.over = this.contains(x, y);
  }

  up(x: number, y: number) {
    const clicked = this.held && this.contains(x, y);
    this.held = false;
    if (clicked) this.action();
    return clicked;
  }

  /** The keyboard's press: click sound, then the action. */
  press() {
    if (this.disabled) return;
    play('click');
    this.action();
  }

  /**
   * Lit: each of the stone's blue gems (a 5×5 jewel in its end, at 8.3 and 119.7 across a medium stone, 17.4 down,
   * measured from button-medium.png, the stone NEWS stands on) turns gold and gives off a soft light, feathered to
   * nothing, breathing every 2.4 s. The label stays as every other stone's.
   */
  private glowGems(g: CanvasRenderingContext2D) {
    const pulse = 0.5 - 0.5 * Math.cos((performance.now() / 1000) * ((2 * Math.PI) / 2.4));
    const y = this.y + 17.4;
    for (const x of [this.x + 8.3, this.x + this.width - 8.3]) {
      // The light first, added over the stone so it warms what it falls on and never draws an edge.
      const radius = 9 + 4 * pulse;
      const light = g.createRadialGradient(x, y, 0, x, y, radius);
      light.addColorStop(0, `rgb(255 190 80 / ${0.55 + 0.35 * pulse})`);
      light.addColorStop(0.4, `rgb(220 140 40 / ${0.25 + 0.2 * pulse})`);
      light.addColorStop(1, 'rgb(200 120 30 / 0)');
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = light;
      g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      g.restore();
      // Then the jewel itself in gold, its blue covered from the middle out.
      const jewel = g.createRadialGradient(x, y, 0, x, y, 3.2);
      jewel.addColorStop(0, `rgb(255 235 160 / ${0.85 + 0.15 * pulse})`);
      jewel.addColorStop(0.6, `rgb(230 170 60 / ${0.8 + 0.2 * pulse})`);
      jewel.addColorStop(1, 'rgb(180 110 30 / 0)');
      g.fillStyle = jewel;
      g.fillRect(x - 3.2, y - 3.2, 6.4, 6.4);
    }
  }

  draw(g: CanvasRenderingContext2D, surface: Surface) {
    const pressed = this.held && this.over;
    surface.target(this.label, this.x, this.y, this.width, this.height, this.disabled);
    g.save();
    if (this.disabled) g.globalAlpha = 0.45;
    surface.picture(g, this.files[pressed ? 1 : 0], this.x, this.y);
    // D2's button labels are dark grey Exocet, nudged down and left while the button is held. One picked with the keys
    // (D2's have no lit state) goes a dull gold: white would wash out the font's carved shading.
    const color: Rgb = this.focused ? [150, 120, 50] : [100, 100, 100];
    const label = surface.text(this.label, { font: 'fontexocet10', color });
    // A label wider than the face between the stone's end gems (INVENTORY on a medium stone, HOR-507) is narrowed to fit.
    const width = Math.min(label.width, this.width - 2 * FACE_INSET);
    const lx = this.x + Math.floor((this.width - width) / 2) - (pressed ? 2 : 0);
    const ly = this.y + Math.floor((this.height - label.height) / 2) + (pressed ? 2 : 0);
    g.drawImage(label, lx, ly, width, label.height);
    // The pad's focus (HOR-511) lights the gems too, as the mouse's hover does: the gold label alone is hard to see.
    if ((this.lit || (this.focused && inputMode() === 'pad')) && !pressed) this.glowGems(g);
    g.restore();
  }
}

/** Keyboard focus over a column of buttons: arrows move it, Enter presses. Returns whether the key was used. */
export function buttonKeys(e: KeyboardEvent, buttons: Button[]) {
  const live = buttons.filter((b) => !b.disabled);
  if (live.length === 0) return false;
  const at = live.findIndex((b) => b.focused);
  const step = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
  if (step) {
    for (const b of buttons) b.focused = false;
    live[at < 0 ? (step > 0 ? 0 : live.length - 1) : (at + step + live.length) % live.length].focused = true;
    return true;
  }
  if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') && at >= 0) {
    live[at].press();
    return true;
  }
  return false;
}
