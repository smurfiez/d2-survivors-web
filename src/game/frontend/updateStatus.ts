// The desktop app's update line (HOR-396): in the screen's bottom-left corner, in D2's small font, only while the
// updater is doing something: "Checking for updates...", "Downloading update 43%", "Update ready: click to restart"
// (which restarts into it), and a short "Up to date" that fades. The menus show every state; a run shows only the
// ready one (updateLine.ts). It's in D2's 800×600 frame as the screen shows it: the front end's, centred in the window,
// or the run's HUD, which stands on the window's bottom edge. The website has no updater: its line says only that the
// site serves a new build, "A new build is ready: click to reload", on the menus and in the camp (webBuild.ts, HOR-2079).
import { TOUCH } from '../config.ts';
import { isPortrait } from '../portrait.ts';
import { safeArea } from '../safeArea.ts';
import type { UiArt } from '../ui.ts';
import { updateLine, type UpdateLine } from './updateLine.ts';
import { updates } from './updates.ts';
import { atRest } from './webBuild.ts';
import './frontend.css';

const WIDTH = 800;
const HEIGHT = 600;
/**
 * The line's left edge and top in D2's frame: on the menus along the bottom edge, under the campfire's EXIT and the
 * main menu's build number.
 */
const LEFT = 8;
const MENU_TOP = 586;
/** In a run, over the control panel's left end (its art starts at y 496), clear of the life globe. */
const RUN_TOP = 478;
/** On touch, font8 at this scale at least: about 12 px tall. */
const TOUCH_SCALE = 1.5;
/** Upright on touch: in from the left edge, and under the top buttons (from the safe area's top). */
const PORTRAIT_INSET = 8;
const PORTRAIT_TOP = 104;

export function mountUpdateStatus(ui: UiArt) {
  const font = ui.fonts.font8;
  if (!font || (!updates.available && !updates.web && !import.meta.env.DEV)) return;
  const root = document.createElement('div');
  root.id = 'update-status';
  root.className = 'hidden';
  root.setAttribute('role', 'status');
  document.body.append(root);
  root.addEventListener('pointerdown', (e) => {
    // The game under it never sees the click (it would walk the hero there).
    e.stopPropagation();
    if (shown?.restart) updates.restart();
  });

  let shown: UpdateLine | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let fading = 0;

  const inRun = () => {
    const body = document.body.classList;
    return !body.contains('no-run') && !body.contains('frontend-open');
  };

  const render = () => {
    const run = inRun();
    const line = updateLine(updates.status, run, Date.now(), atRest(document.body.classList), TOUCH);
    if (!line) {
      root.classList.add('hidden');
      shown = null;
      return;
    }
    if (!canvas || shown?.text !== line.text || shown.color !== line.color) {
      canvas = font.canvas(line.text, { color: ui.colors[line.color], align: 'left' });
      root.replaceChildren(canvas);
      root.setAttribute('aria-label', line.text);
    }
    shown = line;
    root.classList.remove('hidden');
    root.classList.toggle('restart', line.restart);
    root.style.opacity = String(line.alpha);
    // D2's frame as the window shows it: the front end's centred, a run's HUD on the bottom edge.
    const scale = Math.min(innerWidth / WIDTH, innerHeight / HEIGHT);
    const frameLeft = (innerWidth - WIDTH * scale) / 2;
    const frameTop = run ? innerHeight - HEIGHT * scale : (innerHeight - HEIGHT * scale) / 2;
    // On a phone (HOR-2443) a size a finger reads, not the frame's 6-7 px; upright, where the frame's bottom edge is
    // mid-screen, under the top buttons (the camp's, the main menu's), on a dark band over whatever is there.
    const size = TOUCH ? Math.max(scale, TOUCH_SCALE) : scale;
    canvas.style.width = `${canvas.width * size}px`;
    canvas.style.height = `${canvas.height * size}px`;
    root.classList.toggle('banded', TOUCH && isPortrait());
    if (TOUCH && isPortrait()) {
      const safe = safeArea();
      root.style.left = `${Math.round(safe.left + PORTRAIT_INSET)}px`;
      root.style.top = `${Math.round(safe.top + PORTRAIT_TOP)}px`;
    } else {
      root.style.left = `${Math.round(frameLeft + LEFT * scale)}px`;
      root.style.top = `${Math.round(frameTop + (run ? RUN_TOP : MENU_TOP) * scale)}px`;
    }
    // "Up to date" fades: drawn each frame until it has gone.
    if (updates.status.kind === 'current') {
      cancelAnimationFrame(fading);
      fading = requestAnimationFrame(render);
    }
  };

  updates.onStatus(render);
  addEventListener('resize', render);
  // The menus open and close, and runs start and end, by the body's classes (surface.ts, Game.ts).
  new MutationObserver(render).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  render();
  updates.watchSite();
  if (import.meta.env.DEV) Object.assign(window, { updateStatus: (status: Parameters<typeof updates.play>[0]) => updates.play(status) });
}
