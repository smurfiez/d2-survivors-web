// The display going away (HOR-197). A GPU under pressure can take the page's WebGL context away (a driver reset, the
// browser reclaiming memory); everything Pixi draws then comes out black while the HTML over it (the HUD, the menus)
// stays, which players report as "just a black screen". Pixi 8 asks for the context back and, once it's restored,
// uploads every texture again from what it still holds (the atlases, the monster bank's sheets, canvases); what it
// can't is a texture drawn on the GPU alone, art.ts's baked stand-ins, which are drawn again here. While it's gone the
// run holds and, after NOTICE_WAIT, a notice says the display was lost and is awaited (HOR-4230: a phone's comes back
// 5 to 40 s later, and an unexplained black screen read as the game frozen); if it isn't back within RESTORE_WAIT, a
// click on the notice reloads the page, straight back into the run when the hero has one saved (HOR-314: as the act it's
// in began), as CONTINUE would.
//
// Restored, a browser that lost its GPU process may also have lost what it kept there, the decoded bitmaps and canvases
// Pixi uploads again: each is made again from its file or drawn again (textureOrigins.ts, HOR-694). And a phone's
// browser doesn't always say: the context can be gone with no event (isContextLost, checked every frame), or every
// texture drawn blank though the context reads as up; coming back to the page, and after every restore, the next frame
// draws one known texture into a texture and onto the screen to check (HOR-4230: players' REPORT screenshots, read
// back from a texture, showed the field while they saw it black). Wrong in a texture, Pixi takes the context afresh and
// uploads everything again; wrong on the screen alone, the canvas gets a fresh backbuffer; still wrong, it's lost.
//
// A run the display held comes back paused behind the back screen (showDisplayBack), plain HTML like the notice: the
// field drawn again under it, and a tap anywhere takes the run up again. Neither depends on the GPU or on the menus'
// canvas, and the tap is the gesture iOS wants before its sound plays again (HOR-4185).
//
// It also keeps the renderer from taking the game loop down: Pixi's ticker stops for good when anything in a frame
// throws, freezing the screen on whatever it showed last (black, behind the veil between acts). A frame that fails
// to draw is noted and the next one tried; one that keeps failing counts as a lost display.
import { canvasUtils, RenderTexture, Sprite, Texture, TexturePool, UPDATE_PRIORITY, type Application, type Renderer, type TextureSource } from 'pixi.js';
import { DEBUG, PHONE, TOUCH } from './config.ts';
import { attempt, diagnostics, isSoftwareRenderer, noteError } from './diagnostics.ts';
import { fixCanvasBlends } from './canvasBlend.ts';
import { canvasReadback, compositeSupported, restoreBlends } from './readback.ts';
import { fitAssets, fitted, gpuTextureLimit, refused, refuseTextures, setTextureLimit } from './textureLimit.ts';
import { closedOnUpload, remade, remakeOnRestore } from './textureOrigins.ts';
import { leaveOnPurpose } from './leaveGuard.ts';
import { batchStage, rebatch, unbindFilterInput } from './rebatch.ts';
import { explainFreed } from './freedTextures.ts';

/** Seconds a lost context gets before the notice says so: a blink passes unremarked. */
const NOTICE_WAIT = 1;
/** Seconds a lost context gets to come back on its own before the notice offers the reload. */
const RESTORE_WAIT = 4;
/** Seconds after the page is shown again in which a loss is the page's coming back's, not the display's own. */
const SHOWN_SETTLE = 2;
/** Frames in a row that may fail to draw before the display counts as lost. */
const RENDER_FAILS = 120;
/**
 * Losses this many within LOOP_SECONDS are a loop, not a loss (HOR-790): Safari on a Mac, after a window was made
 * larger, lost and restored the context 1606 times in a few seconds, and each restore cleared the notice's wait, so
 * the game flashed black for good and the run stayed held. A loop shows the notice and keeps it.
 */
const LOOP_LOSSES = 5;
const LOOP_SECONDS = 10;
/**
 * Or this many within SLOW_LOOP_SECONDS (HOR-4230): an M2 Pro Mac lost it every 2 to 6 s and its field came back garbled
 * each time, and an Android phone three times in 90 s, never five in 10. A display that goes that often keeps the notice
 * too, and the reload draws lighter.
 */
const SLOW_LOOP_LOSSES = 3;
const SLOW_LOOP_SECONDS = 120;
/** This tab's display looped: the page draws at one pixel per CSS pixel after the reload (sessionStorage). */
const LOOPED_KEY = 'd2s:display-looped';

/**
 * Counts losses by the time they come (seconds): whether the latest makes a loop (LOOP_LOSSES within LOOP_SECONDS, or
 * SLOW_LOOP_LOSSES within SLOW_LOOP_SECONDS). `shown`: the page was on screen, and had been a moment; a phone takes the
 * display from a page it sends to the background, as often as the player switches apps, and those never make a slow loop.
 */
export class LossLoop {
  private times: number[] = [];
  private shownTimes: number[] = [];
  lost(now: number, shown = true) {
    this.times.push(now);
    this.times = this.times.filter((t) => now - t < LOOP_SECONDS);
    if (shown) this.shownTimes.push(now);
    this.shownTimes = this.shownTimes.filter((t) => now - t < SLOW_LOOP_SECONDS);
    return this.times.length >= LOOP_LOSSES || this.shownTimes.length >= SLOW_LOOP_LOSSES;
  }
}

/**
 * The run in play, held by a lost display (HOR-900). The run is held without the Esc menu, and goes on once the display
 * is back. The menu used to come up over it. On a phone the player's next tap to steer, often below the hero, landed on
 * the menu's lines, which a tap anywhere across them takes: SAVE AND EXIT left the run for the main menu as Duriel
 * fell (a context lost as the next act loaded). Back after RESTORE_WAIT, once the reload notice has been up, the run
 * stays held behind the back screen instead (HOR-4230; the Esc menu until then, which phones reported as a pause with no
 * menu: it's drawn on a canvas the GPU's loss can take too), so a player waiting at the notice comes back to it held and
 * takes it up with a tap anywhere; so too back while the page is hidden. A pause of the player's own or of a hidden page
 * (`claim`) puts the menu up as ever, and the back screen goes over it once the display is back (Game.ts holdForDisplay).
 */
export class DisplayHold {
  /** When (seconds) the display took the run, or null while it holds none. */
  private since: number | null = null;
  /** Whether the display holds the run now, with no menu up over it. */
  get quiet() {
    return this.since !== null;
  }

  /** The display is gone: true when the run is in play and is to be held, quietly. */
  hold(inPlay: boolean, now: number) {
    if (!inPlay) return false;
    this.since ??= now;
    return true;
  }

  /**
   * The display is back: 'resume' when it took the run and gave it back within RESTORE_WAIT (a moment's black) to a page
   * on screen, 'back' when it was gone longer or the page is hidden and the run waits on the back screen, null when it
   * held none.
   */
  release(now: number, hidden = false): 'resume' | 'back' | null {
    if (this.since === null) return null;
    const quick = now - this.since < RESTORE_WAIT;
    this.since = null;
    return quick && !hidden ? 'resume' : 'back';
  }

  /** The player pauses (or the page hides) a run the display holds: it's theirs now, the menu up and no resume by itself. */
  claim() {
    const held = this.since !== null;
    this.since = null;
    return held;
  }
}

/** Whether this tab's display looped before its last reload (HOR-790): main.ts then caps the resolution at 1. */
export function displayLooped() {
  try {
    return sessionStorage.getItem(LOOPED_KEY) === '1';
  } catch {
    return false;
  }
}

export interface DisplayHooks {
  /** The context is gone: hold the run. */
  lost(): void;
  /** It's back and the textures will follow. */
  restored(): void;
  /** Whether the notice's reload goes back into the run: one is under way and saved to resume (HOR-314). */
  resumable(): boolean;
  /** The notice is reloading the page: the run it goes back into, if `resumable`, is marked for the reload. */
  reloading(): void;
}

/** The GPU as WebGL names it ("ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 Direct3D11 ...)"), read while the context is up. */
function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext | undefined): string {
  if (!gl) return 'no WebGL context';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const vendor = info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
  const version = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'WebGL2' : 'WebGL1';
  return `${renderer} (${vendor}, ${version}, max texture ${gl.getParameter(gl.MAX_TEXTURE_SIZE)})`;
}

/** The largest texture side the renderer's GPU takes (HOR-408); Infinity for the canvas renderer, null if unknown. */
function maxTextureSide(renderer: Renderer, gl: WebGLRenderingContext | WebGL2RenderingContext | undefined): number | null {
  if (renderer.name === 'canvas') return Infinity;
  if (gl) return Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || null;
  const device = (renderer as { gpu?: { device?: GPUDevice } }).gpu?.device;
  return device?.limits.maxTextureDimension2D ?? null;
}

/**
 * Pixi's canvas renderer as it would be could it trust its readback probe (HOR-408, readback.ts): the composite
 * operations the browser has, and tints by 'multiply' compositing rather than a readback per tinted texture. Under
 * Brave's Shields its probe reads back wrong, 'multiply' draws as 'normal', and the light map covers the world. What
 * it changed, or null.
 */
export function fixCanvasRenderer(renderer: Renderer): string | null {
  if (renderer.name !== 'canvas') return null;
  const context = (renderer as unknown as { canvasContext?: { blendModes?: Record<string, string> } }).canvasContext;
  const g = document.createElement('canvas').getContext('2d');
  if (!context?.blendModes || !g) return null;
  const changed = restoreBlends(context.blendModes, (op) => compositeSupported(g, op));
  const tint = compositeSupported(g, 'multiply') && canvasUtils.tintMethod !== canvasUtils.tintWithMultiply;
  if (tint) {
    canvasUtils.canUseMultiply = true;
    canvasUtils.tintMethod = canvasUtils.tintWithMultiply;
  }
  if (!changed.length && !tint) return null;
  return `canvas renderer's readback probe was wrong: ${changed.length} blend modes restored${tint ? ', tints by multiply' : ''}`;
}

/**
 * Textures drawn on the GPU (renderer.generateTexture: art.ts's stand-ins) are gone with the context: Pixi restores
 * the textures it can upload again, not these. What made each is kept so it can be drawn again into the same texture.
 *
 * Each is drawn again onto a new source, and the old one freed only once every render group lays its batches out again
 * (rebatch.ts, HOR-3442): a batch laid out before the loss still binds the old source, and its next frame failed on it
 * ("addressModeU of null") with no sprite drawing it, an iPhone's REPORT just after its display came back.
 */
export function keepBaked(renderer: Renderer) {
  const baked: { args: Parameters<Renderer['generateTexture']>; texture: Texture }[] = [];
  const generate = renderer.generateTexture.bind(renderer);
  renderer.generateTexture = (...args: Parameters<Renderer['generateTexture']>) => {
    const texture = generate(...args);
    baked.push({ args, texture });
    return texture;
  };
  return () => {
    const old: TextureSource[] = [];
    for (const b of baked) {
      if (b.texture.destroyed) continue;
      attempt('rebake', () => {
        const was = b.texture.source;
        b.texture.source = generate(...b.args).source;
        old.push(was);
      });
    }
    if (!old.length) return;
    rebatch();
    for (const source of old) attempt('rebake', () => source.destroy());
  };
}

/** Pixi's filter stack as a frame leaves it: the entries pushed and not popped, each with its pooled texture. */
interface FilterStack {
  _filterStack?: { skip?: boolean; inputTexture?: Texture | null }[];
  _filterStackIndex?: number;
  _activeFilterData?: unknown;
}

/**
 * Puts back what a frame that threw left half done (HOR-994). Pixi's FilterSystem pushes a filter's entry before it
 * draws the container and pops it after, and never resets its stack between frames: a frame that throws in between
 * (a sprite of a freed texture under the hero's shadow, whose AlphaFilter darkens it) leaves the entry on, and from then
 * on every filter is laid out against it. The hero's shadow then drew as a dark box over the field for the rest of the
 * session, long after the frame's error had stopped. Each leaked entry's texture goes back to the pool.
 */
export function recoverRenderer(renderer: unknown) {
  const filter = (renderer as { filter?: FilterStack }).filter;
  if (!filter || typeof filter._filterStackIndex !== 'number' || filter._filterStackIndex <= 0) return;
  for (let i = 0; i < filter._filterStackIndex; i++) {
    const entry = filter._filterStack?.[i];
    if (entry && !entry.skip && entry.inputTexture && entry.inputTexture !== Texture.EMPTY) {
      attempt('render recovery', () => TexturePool.returnTexture(entry.inputTexture!));
      entry.inputTexture = null;
    }
  }
  diagnostics.note('warn', `render: ${filter._filterStackIndex} filters left open by a failed draw, closed`);
  filter._filterStackIndex = 0;
  filter._activeFilterData = null;
}

let probe: { target: RenderTexture; dot: Sprite } | null = null;

/** Pixi's white texture on a 2-pixel sprite, made once. */
function probeDot() {
  probe ??= { target: RenderTexture.create({ width: 2, height: 2 }), dot: new Sprite({ texture: Texture.WHITE, width: 2, height: 2 }) };
  return probe;
}

/**
 * Whether the GPU still draws a texture uploaded long ago: Pixi's white one, drawn into a tiny render texture over black
 * and read back. Null when it can't tell (no WebGL, or the read failed).
 */
export function drawsTexture(renderer: Renderer): boolean | null {
  if (renderer.name !== 'webgl') return null;
  return (
    attempt('display probe', () => {
      const { target, dot } = probeDot();
      renderer.render({ container: dot, target, clear: true, clearColor: [0, 0, 0, 1] });
      const { pixels } = renderer.extract.pixels(target);
      return pixels[0] > 200 && pixels[1] > 200 && pixels[2] > 200;
    }) ?? null
  );
}

/**
 * Whether what the GPU draws reaches the screen: the same white texture drawn onto the canvas itself, over black, and its
 * top-left pixel read back before the frame is shown (the frame drawn next covers it). drawsTexture can pass while the
 * canvas shows nothing: REPORT's screenshot, read from a texture, had the field where the player saw black (HOR-4230).
 * Null when it can't tell.
 */
export function drawsToScreen(renderer: Renderer): boolean | null {
  const gl = (renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext }).gl;
  if (renderer.name !== 'webgl' || !gl) return null;
  return (
    attempt('display screen probe', () => {
      renderer.render({ container: probeDot().dot, clear: true, clearColor: [0, 0, 0, 1] });
      const pixel = new Uint8Array(4);
      gl.readPixels(0, gl.drawingBufferHeight - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[0] > 200 && pixel[1] > 200 && pixel[2] > 200;
    }) ?? null
  );
}

/** A line in pale gold under the title, the notice's and the back screen's. */
function hintLine(text: string) {
  const hint = document.createElement('div');
  hint.textContent = text;
  Object.assign(hint.style, { color: 'rgb(208 194 125)', fontSize: '15px' });
  return hint;
}

/** D2's plain black over the whole page, a line in gold over a line in pale gold, and the pointer's: the notice's look. */
function overlay(id: string, background: string, lines: [title: string, hint: string]) {
  const root = document.createElement('div');
  root.id = id;
  Object.assign(root.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '1000',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '14px',
    padding: '16px',
    background,
    cursor: 'pointer',
    textAlign: 'center',
    fontFamily: 'var(--title-font)',
    userSelect: 'none',
    touchAction: 'none',
  });
  const title = document.createElement('div');
  title.textContent = lines[0];
  Object.assign(title.style, { color: 'var(--unique)', fontSize: 'clamp(20px, 4vw, 30px)' });
  // The lines on a box of black, legible over whatever is under a veil (the Esc menu's lines over a paused run).
  const box = document.createElement('div');
  Object.assign(box.style, { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px', padding: '18px 28px', background: 'rgb(0 0 0 / 85%)' });
  box.append(title, hintLine(lines[1]));
  root.append(box);
  document.body.append(root);
  return { root, box };
}

let notice: { root: HTMLElement; box: HTMLElement; reloads: boolean } | null = null;

/**
 * D2's plain black with a line in gold: the display is gone and awaited, and once `reload` (after RESTORE_WAIT; at once in
 * a loop) a click or tap reloads (into the run, if it can). Never at once: a player tapping to steer as the screen went
 * black would have thrown the act away. `looped`: the reload draws at one pixel per CSS pixel, a smaller backbuffer for
 * the GPU (HOR-790).
 */
function showNotice(hooks: DisplayHooks | null, looped = false, reload = true) {
  notice ??= { ...overlay('display-lost', '#000', ['The display was lost', looped ? 'It keeps going and coming back' : 'Waiting for it to come back']), reloads: false };
  if (!reload || notice.reloads) return;
  notice.reloads = true;
  diagnostics.note('error', 'display lost: reload notice shown');
  const resumable = attempt('display resumable', () => hooks?.resumable()) ?? false;
  const run = resumable ? ' and continue the run' : '';
  notice.box.append(hintLine(looped ? `${TOUCH ? 'Tap' : 'Click'} to reload${run}` : `or ${TOUCH ? 'tap' : 'click'} to reload${run}`));
  notice.root.addEventListener('click', () => {
    attempt('display reloading', () => hooks?.reloading());
    if (looped) attempt('display looped', () => sessionStorage.setItem(LOOPED_KEY, '1'));
    leaveOnPurpose(() => location.reload());
  });
}

function hideNotice() {
  notice?.root.remove();
  notice = null;
}

let back: { root: HTMLElement; keys: (e: KeyboardEvent) => void } | null = null;

/**
 * The run the lost display held, back and paused (HOR-4230): the field drawn again under a veil, and a tap or click
 * anywhere, Enter, Space or Esc, calls `resume` (Game.ts holdForDisplay). Plain HTML over everything, so it shows
 * whatever else the GPU's loss took (the menus' canvas); the notice, if the display goes again, covers it.
 */
export function showDisplayBack(resume: () => void) {
  if (back) return;
  diagnostics.note('note', 'display back: the run waits on a tap');
  const go = () => {
    hideDisplayBack();
    attempt('display back: resume', resume);
  };
  const { root } = overlay('display-back', 'rgb(0 0 0 / 40%)', ['The display is back', `${TOUCH ? 'Tap' : 'Click'} to continue the run`]);
  root.addEventListener('click', go);
  const keys = (e: KeyboardEvent) => {
    if (e.code !== 'Enter' && e.code !== 'Space' && e.code !== 'Escape' && e.code !== 'NumpadEnter') return;
    e.preventDefault();
    go();
  };
  // Before the game's own keys (Esc would pause a run that's paused already, and do nothing).
  addEventListener('keydown', keys, true);
  back = { root, keys };
}

/** Takes the back screen down: the run taken up by its tap, or by any other way (Game.ts resume). */
export function hideDisplayBack() {
  if (!back) return;
  back.root.remove();
  removeEventListener('keydown', back.keys, true);
  back = null;
}

/**
 * Watches `app`'s canvas for its context going and coming back, draws each frame without letting a failure stop the
 * ticker, and adds the GPU to the diagnostics. main.ts calls it once Pixi is up, before the game bakes its art;
 * `hooks` reach the game once it's in.
 */
export function guardDisplay(app: Application, hooks: () => DisplayHooks | null) {
  const renderer = app.renderer;
  // What frees a texture lays the stage's batches out again (rebatch.ts, HOR-2167).
  batchStage(app.stage);
  // And a resize, which has Pixi's texture pool free the textures sized for the old screen, first takes the last
  // filter's input off the filter system's bind group (rebatch.ts unbindFilterInput, HOR-8044).
  const resize = renderer.resize.bind(renderer);
  renderer.resize = ((...args: Parameters<Renderer['resize']>) => {
    attempt('filter input', () => unbindFilterInput(renderer));
    resize(...args);
  }) as Renderer['resize'];
  const gl = (renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext }).gl;
  const gpu = attempt('gpu name', () => gpuName(gl)) ?? 'unknown';
  let losses = 0;
  let lost = false;
  /** Lost and restored over and over (LossLoop): the notice stays up and the run held, whatever comes back. */
  let looped = false;
  const loop = new LossLoop();
  if (displayLooped()) diagnostics.note('note', 'display looped before this reload: drawn at resolution 1');
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let early: ReturnType<typeof setTimeout> | undefined;
  /** When (seconds) the page was last shown: a loss within SHOWN_SETTLE of it came with the page's coming back. */
  let shownAt = 0;
  // No working GPU driver: WebGL drawn on the CPU, or no WebGL at all and Pixi's canvas renderer (Chromium turns the GPU
  // off after its process has crashed a few times), the likeliest cause of lag on a PC that should run the game well
  // (HOR-306). Said first thing on the report's renderer line, in its log, and on the Options screen.
  diagnostics.software = renderer.name === 'canvas' || isSoftwareRenderer(gpu);
  if (diagnostics.software) diagnostics.note('warn', `software rendering: ${gpu}`);
  diagnostics.fact('renderer', () => `${diagnostics.software ? 'SOFTWARE RENDERING, ' : ''}${renderer.name}: ${gpu}`);
  // What the GPU and the browser allow (HOR-408): the largest texture (a page past it is scaled down to fit), and
  // whether canvas readback is what was drawn (Brave's Shields farble it; blockers garble it).
  const maxTexture = attempt('gpu limits', () => maxTextureSide(renderer, gl)) ?? null;
  // ?texturelimit plays as on a GPU with that limit (HOR-1001): fitted to it, and what's past it left empty.
  const forced = DEBUG.textureLimit;
  setTextureLimit(forced ? Math.min(forced, maxTexture ?? forced) : maxTexture);
  if (forced) refuseTextures(renderer, forced);
  fitAssets();
  const canvasFix = attempt('canvas renderer', () => fixCanvasRenderer(renderer)) ?? null;
  if (canvasFix) diagnostics.note('note', canvasFix);
  // Each sprite in its own blend on the canvas renderer, not the last one's (canvasBlend.ts, HOR-9279).
  attempt('canvas renderer', () => fixCanvasBlends(renderer));
  const readback = attempt('readback', () => canvasReadback()) ?? 'garbled';
  if (readback !== 'exact') diagnostics.note('note', `canvas readback is ${readback}: fonts decoded without it`);
  diagnostics.fact('gpu limits', () => {
    const side = gpuTextureLimit();
    const max = maxTexture === null ? 'unknown' : Number.isFinite(side) ? String(side) : 'none';
    const fit = fitted.images ? ` (${fitted.images} images scaled down to fit, largest ${fitted.largest})` : '';
    const left = forced ? `, forced by ?texturelimit, ${refused.textures} textures left empty${refused.textures ? `, largest ${refused.largest}` : ''}` : '';
    return `${renderer.name}, max texture ${max}${fit}${left}, canvas readback ${readback === 'exact' ? 'OK' : `NO (${readback})`}${canvasFix ? ', canvas blends fixed' : ''}`;
  });
  let blanks = 0;
  /** Restores whose screen came back drawing nothing though the GPU drew (drawsToScreen), and 2D canvases lost. */
  let unseen = 0;
  let canvases = 0;
  const times = (n: number) => `${n} time${n === 1 ? '' : 's'}`;
  diagnostics.fact('display', () => {
    const again = remade.sources || remade.failed ? `, ${remade.sources} textures made again${remade.failed ? ` (${remade.failed} failed)` : ''}` : '';
    const blank = blanks ? `, came back blank ${times(blanks)}` : '';
    const screen = unseen ? `, drew nothing to the screen ${times(unseen)}` : '';
    const twoD = canvases ? `, ${canvases} 2D canvases lost` : '';
    const closed = closedOnUpload.bitmaps ? `, ${closedOnUpload.bitmaps} bitmaps closed once uploaded (${Math.round(closedOnUpload.bytes / 1e6)} MB)` : '';
    return `${lost ? 'LOST' : 'up'}, lost ${times(losses)}${blank}${screen}${twoD}${again}${closed}, ${app.screen.width}x${app.screen.height} @${renderer.resolution}`;
  });
  // The GPU's loss can take a page's 2D canvases with it (Chrome's accelerated ones: the menus', HOR-4230). Each comes
  // back blank by itself; said in the log, so a report shows it.
  const canvasName = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    return el?.id || el?.parentElement?.id || el?.className || 'a canvas';
  };
  document.addEventListener(
    'contextlost',
    (e) => {
      canvases++;
      diagnostics.note('warn', `2D canvas lost (${canvasName(e.target)})`);
    },
    true,
  );
  document.addEventListener('contextrestored', (e) => diagnostics.note('note', `2D canvas restored (${canvasName(e.target)})`), true);
  const rebake = keepBaked(renderer);
  // A phone holds its art once, on the GPU: each image's bitmap is closed once uploaded (HOR-1249). On 20261020.3 that
  // drew black floors and lost sprites and the automap (HOR-1455): a closed texture Pixi's GC had taken back and drew
  // again was allocated into whichever texture was bound before it (textureOrigins.ts allocateEmpty has the fix). Back
  // on from 1 Nov: headless Chrome and iOS Simulator Safari played Duriel, Diablo and Baal with nothing drawn blank,
  // textures the GC took back made again from their files.
  const remakes = remakeOnRestore(renderer, { closeUploaded: PHONE });
  /** After the page is shown again: check the GPU still draws (drawsTexture) before the next frame. */
  let check = false;
  /** Lost with no event: Pixi doesn't know, and no event will say it's back. */
  let silent = false;

  const goneFor = (why: string) => {
    if (!lost) {
      losses++;
      // What Pixi holds on the GPU, to make again once it's back.
      remakes.lost();
      const now = performance.now() / 1000;
      if (!looped && loop.lost(now, !document.hidden && now - shownAt > SHOWN_SETTLE)) {
        looped = true;
        diagnostics.note('error', `display lost ${LOOP_LOSSES} times in ${LOOP_SECONDS} s or ${SLOW_LOOP_LOSSES} in ${SLOW_LOOP_SECONDS} s: a loop, reload notice kept`);
      }
    }
    lost = true;
    diagnostics.note('warn', why);
    attempt('display lost', () => hooks()?.lost());
    clearTimeout(timer);
    clearTimeout(early);
    if (looped) showNotice(hooks(), true);
    else {
      early = setTimeout(() => lost && showNotice(hooks(), false, false), NOTICE_WAIT * 1000);
      timer = setTimeout(() => lost && showNotice(hooks()), RESTORE_WAIT * 1000);
    }
  };
  /** Back: the notice down and the game told, and the next frame checks it draws, onto the screen too. */
  const back = () => {
    clearTimeout(timer);
    clearTimeout(early);
    // In a loop the notice stays and the run stays held: the next loss is a moment away.
    if (looped) return;
    hideNotice();
    attempt('display restored', () => hooks()?.restored());
    check = true;
  };

  // Pixi prevents the default too (which lets the browser give the context back); here the run holds meanwhile.
  app.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    goneFor('WebGL context lost');
    // Said after all (the frame before it may have found the context gone): its restore will be said too.
    silent = false;
  });
  app.canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    silent = false;
    fails = 0;
    diagnostics.note('note', 'WebGL context restored');
    // After Pixi's own handler (added first), which has the renderer take the new context.
    afresh();
    back();
  });
  /** Everything made before now is made again as it's next drawn, and what was drawn on the GPU drawn again. */
  const afresh = () => {
    remakes.restored();
    rebake();
  };

  const glNow = () => (renderer as { gl?: WebGLRenderingContext | WebGL2RenderingContext }).gl;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    shownAt = performance.now() / 1000;
    if (glNow()) check = true;
  });
  /**
   * Pixi takes the context afresh, as a restore would have it: every GL object made again, every texture uploaded
   * again, and each made again from its origin. Then whether it draws; if not, it's lost.
   */
  const takeAfresh = (gl: WebGLRenderingContext | WebGL2RenderingContext) => {
    attempt('display afresh', () => {
      if (!lost) remakes.lost();
      (renderer as unknown as { runners: { contextChange: { emit(gl: unknown): void } } }).runners.contextChange.emit(gl);
      afresh();
    });
    if (drawsTexture(renderer) === false) {
      goneFor('display still blank after uploading everything again');
      return;
    }
    lost = silent = false;
    fails = 0;
    back();
  };
  /**
   * Back on the page or after a restore, the context up: whether it still draws, and if not, it's taken afresh; and
   * whether that reaches the screen, and if not, the canvas gets a fresh backbuffer (Pixi's resize sets its size again).
   * A screen that still shows nothing is a lost display: the notice, rather than a run going on unseen.
   */
  const checkDrawing = () => {
    check = false;
    const gl = glNow();
    if (!gl) return;
    if (drawsTexture(renderer) === false) {
      blanks++;
      diagnostics.note('warn', 'display came back blank: every texture uploaded again');
      takeAfresh(gl);
      return;
    }
    if (drawsToScreen(renderer) !== false) return;
    unseen++;
    diagnostics.note('warn', 'display drew nothing to the screen: the canvas made again');
    attempt('display resize', () => renderer.resize(app.screen.width, app.screen.height, renderer.resolution));
    if (drawsToScreen(renderer) !== false) return;
    goneFor('display still draws nothing to the screen');
    showNotice(hooks());
  };

  // Pixi's ticker draws with app.render (TickerPlugin); this draws instead, so a throw can't stop the ticker.
  app.ticker.remove(app.render, app);
  app.ticker.add(
    () => {
      const gl = glNow();
      if (lost) {
        // Back as silently as it went.
        if (silent && gl && !gl.isContextLost()) {
          diagnostics.note('note', 'WebGL context back, with no event');
          takeAfresh(gl);
        }
        if (lost) return;
      }
      // Gone with no webglcontextlost (seen on phones): the run holds and the notice follows as for any loss, unless
      // the context comes back meanwhile.
      if (gl?.isContextLost()) {
        goneFor('WebGL context lost, with no event');
        silent = true;
        return;
      }
      if (check) {
        attempt('display check', checkDrawing);
        if (lost) return;
      }
      // The page is backgrounded (the Android shell keeps the simulation running): skip drawing the frame.
      if ((globalThis as { __d2sBackgroundRenderSkip?: boolean }).__d2sBackgroundRenderSkip === true) return;
      // Whatever drew last (the game's own renders into textures, the lighting's) left the filter stack as it found it.
      recoverRenderer(renderer);
      try {
        app.render();
        fails = 0;
      } catch (error) {
        recoverRenderer(renderer);
        // A freed texture only a batch still binds (HOR-3442): laid out again from what the sprites draw, the next
        // frame draws without it.
        rebatch();
        if (fails++ === 0) {
          noteError('render', error);
          // Who freed what it drew, for REPORT (HOR-3621): the stage walked once.
          attempt('render: freed texture', () => explainFreed(app.stage));
        }
        if (fails === RENDER_FAILS) {
          goneFor(`render failed ${RENDER_FAILS} frames in a row`);
          showNotice(hooks());
        }
      }
    },
    null,
    UPDATE_PRIORITY.LOW,
  );
}

/**
 * What the renderer holds on the GPU, in bytes: its textures' pixels (HOR-1249), the one memory figure an iPhone's report
 * can carry, where performance.memory is Chromium's. Null where Pixi's texture system doesn't say.
 */
export function gpuTextureBytes(renderer: unknown): number | null {
  type Source = { pixelWidth: number; pixelHeight: number } | null;
  const items = (renderer as { texture?: { _managedTextures?: { items?: Record<string, Source> | Source[] } } }).texture?._managedTextures?.items;
  if (!items) return null;
  let bytes = 0;
  for (const source of Object.values(items)) if (source) bytes += source.pixelWidth * source.pixelHeight * 4;
  return bytes;
}
