// Options' KEYBOARD (HOR-5672): every key the game reads in a run, the camp and the level-up's cards, one font16 line an
// action with its key and its second key (keys.ts), as D2's Configure Controls lists them. Choose a key and press
// another to rebind it; Delete or Backspace takes it off. A key another action had leaves it, and that action's line
// is red while it has no key. MOVE WITH WASD puts the moves on W, A, S and D beside the arrows; RESET TO DEFAULTS
// puts every key back. Esc is fixed: it backs out of every screen, this one too.
//
// Drawn as CONTROLLER's (controllerScreen.ts), the chosen key gold, centred in the view on a desktop and a phone alike;
// the lines scroll (the wheel, a drag, or the chosen line kept in view), as D2's list of keys does. PREVIOUS MENU stands
// under the scrolling lines, always in view: a phone held upright shows about half of them and has no Esc (HOR-6012).
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { bindKey, clearKey, FIXED_KEYS, KEY_ACTION_LABELS, KEY_ACTIONS, keyBindings, keyName, movesWithWasd, moveWithWasd, resetKeys, unbound, type KeyAction } from '../keys.ts';
import type { Context } from './screens.ts';
import { dim } from './screens.ts';
import { WIDTH, type Screen } from './surface.ts';

type Row = { kind: 'action'; action: KeyAction } | { kind: 'wasd' } | { kind: 'reset' } | { kind: 'back' };

const STEP = 22;
const TITLE_ROOM = 44;
/** Two lines of hint under the list. */
const HINT_ROOM = 48;
/** Over a run in landscape, the list and its hints end above D2's control panel. */
const PANEL_TOP = 540;
/** A rebinding not answered by a key in this long gives up (a phone with no keyboard). */
const LISTEN_MS = 6000;
/** How long "Taken from ..." stays under the lines after a key moved from another action. */
const TAKEN_MS = 4000;
/** A finger moved this far is a drag that scrolls, not a tap. */
const DRAG = 8;

// A line's columns in D2's 800-pixel frame: the label right-aligned, then the key and the second key.
const LABEL_WIDTH = 190;
const SLOT_WIDTH = 130;
const GAPS = 16 + 8;
const ROW_WIDTH = LABEL_WIDTH + GAPS + 2 * SLOT_WIDTH;
const LABEL_RIGHT = WIDTH / 2 - ROW_WIDTH / 2 + LABEL_WIDTH;
const SLOT_CENTRES = [LABEL_RIGHT + 16 + SLOT_WIDTH / 2, LABEL_RIGHT + 16 + SLOT_WIDTH + 8 + SLOT_WIDTH / 2];

export function keyboardScreen(c: Context, back: () => void, overRun: boolean): Screen {
  const { surface } = c;
  const rows: Row[] = [...KEY_ACTIONS.map((action) => ({ kind: 'action', action }) as const), { kind: 'wasd' }, { kind: 'reset' }, { kind: 'back' }];
  /** The lines that scroll: every one but PREVIOUS MENU, the last, which stays under them. */
  const listed = rows.length - 1;
  const BACK = listed;
  let chosen = 0;
  let slot: 0 | 1 = 0;
  let listening: { action: KeyAction; slot: 0 | 1; until: number } | null = null;
  let taken: { action: KeyAction; at: number } | null = null;
  /** The first line in view, and how many fit. */
  let first = 0;
  let shown = 1;
  let top = 0;
  let scale = 1;
  /** A finger or the mouse held on the list: where it went down, and whether it has scrolled since. */
  let press: { y: number; first: number; dragged: boolean } | null = null;

  const leave = () => {
    listening = null;
    play('click');
    back();
  };
  const label = (row: Row) => (row.kind === 'action' ? KEY_ACTION_LABELS[row.action] : row.kind === 'wasd' ? 'MOVE WITH WASD' : row.kind === 'reset' ? 'RESET TO DEFAULTS' : 'PREVIOUS MENU');
  const keep = () => {
    first = Math.max(0, Math.min(first, listed - shown));
    if (chosen === BACK) return;
    if (chosen < first) first = chosen;
    else if (chosen >= first + shown) first = chosen - shown + 1;
  };
  const choose = (i: number) => {
    chosen = (i + rows.length) % rows.length;
    keep();
  };
  const activate = (row: Row) => {
    play('click');
    taken = null;
    if (row.kind === 'action') listening = { action: row.action, slot, until: performance.now() + LISTEN_MS };
    else if (row.kind === 'wasd') moveWithWasd();
    else if (row.kind === 'reset') resetKeys();
    else leave();
  };
  /** The line under `y` and the key column under `x`, in D2's pixels. */
  const at = (x: number, y: number) => {
    const line = Math.floor((y - top + 3) / STEP);
    if (line === Math.min(listed, shown)) return { i: BACK, column: 0 as const };
    const i = first + line;
    if (i < first || i >= Math.min(listed, first + shown)) return null;
    const centre = surface.view.x + surface.view.width / 2;
    const column: 0 | 1 = x < centre + (SLOT_CENTRES[0] + SLOT_WIDTH / 2 + 4 - WIDTH / 2) * scale ? 0 : 1;
    return { i, column };
  };
  const hint = (): { text: string; color: 'tan' | 'red' } => {
    if (listening) return { text: 'Press the key for it - Esc to cancel', color: 'tan' };
    if (taken && performance.now() - taken.at < TAKEN_MS) return { text: `Taken from ${KEY_ACTION_LABELS[taken.action]}`, color: 'red' };
    const row = rows[chosen];
    if (row.kind === 'wasd') return { text: 'Moves with W, A, S and D as well as the arrows, and swaps weapons with E', color: 'tan' };
    if (row.kind === 'action') return { text: TOUCH ? 'Tap a key, then press the new one' : 'Enter to change a key, Delete to clear it - Esc to go back', color: 'tan' };
    return { text: TOUCH ? 'Tap a line to choose' : 'Enter to choose - Esc to go back', color: 'tan' };
  };

  return {
    draw(g) {
      const v = surface.view;
      if (listening && performance.now() > listening.until) listening = null;
      if (!overRun) {
        surface.picture(g, c.manifest.menu);
        dim(v, g, 0.75);
      }
      const bottom = overRun && !v.portrait ? Math.min(v.bottom, PANEL_TOP) : v.bottom - 8;
      const titleY = Math.round(v.top + 8);
      surface.printFit(g, 'KEYBOARD', WIDTH / 2, titleY, { font: 'font30' }, v.width - 16);
      top = titleY + TITLE_ROOM;
      shown = Math.max(3, Math.floor((bottom - HINT_ROOM - STEP - top) / STEP));
      keep();
      scale = Math.min(1, (v.width - 16) / ROW_WIDTH);
      const centre = v.x + v.width / 2;
      const x = (frameX: number) => centre + (frameX - WIDTH / 2) * scale;
      const colors = { gold: surface.color('gold'), white: surface.color('white'), grey: surface.color('grey'), red: surface.color('red') };
      const bindings = keyBindings();
      const draw = (text: string, color: keyof typeof colors, left: number, y: number) => {
        const canvas = surface.text(text, { font: 'font16', color: colors[color] });
        g.drawImage(canvas, Math.round(left), y, canvas.width * scale, canvas.height * scale);
        return canvas.width * scale;
      };
      const lines = [...Array(Math.max(0, Math.min(listed, first + shown) - first)).keys()].map((n) => first + n);
      lines.push(BACK);
      lines.forEach((i, n) => {
        const row = rows[i];
        const y = top + n * STEP;
        const lit = i === chosen;
        if (row.kind !== 'action') {
          const text = row.kind === 'wasd' && movesWithWasd(bindings) ? 'MOVE WITH WASD: ON' : label(row);
          const canvas = surface.text(text, { font: 'font16', color: lit ? colors.gold : colors.white });
          g.drawImage(canvas, Math.round(centre - (canvas.width * scale) / 2), y, canvas.width * scale, canvas.height * scale);
          surface.target(text, centre - (canvas.width * scale) / 2, y, canvas.width * scale, STEP);
          return;
        }
        const name = surface.text(label(row), { font: 'font16', color: colors[lit ? 'gold' : unbound(row.action, bindings) ? 'red' : 'grey'] });
        g.drawImage(name, Math.round(x(LABEL_RIGHT) - name.width * scale), y, name.width * scale, name.height * scale);
        ([0, 1] as const).forEach((s) => {
          const code = bindings[row.action][s];
          const listen = listening?.action === row.action && listening.slot === s;
          const text = listen ? 'PRESS A KEY' : code ? keyName(code).toUpperCase() : '-';
          const color = listen ? 'red' : lit && s === slot ? 'gold' : code ? 'white' : 'grey';
          const width = surface.text(text, { font: 'font16', color: colors[color] }).width * scale;
          const left = x(SLOT_CENTRES[s]) - width / 2;
          draw(text, color, left, y);
          surface.target(`${label(row)} ${s + 1}`, x(SLOT_CENTRES[s] - SLOT_WIDTH / 2), y, SLOT_WIDTH * scale, STEP);
        });
      });
      const listEnd = top + lines.length * STEP;
      const { text, color } = hint();
      surface.printFit(g, text, WIDTH / 2, listEnd + 8, { font: 'font16', color: surface.color(color) }, v.width - 16);
      // Under it, in grey: why a line is red, else that Esc stays Esc.
      const anyUnbound = KEY_ACTIONS.some((action) => unbound(action, bindings));
      surface.printFit(g, anyUnbound ? 'Lines in red have no key' : 'Esc always opens the game menu and goes back', WIDTH / 2, listEnd + 28, { font: 'font16', color: surface.color('grey') }, v.width - 16);
    },
    pointerMove(x, y) {
      if (press) {
        if (Math.abs(y - press.y) > DRAG) press.dragged = true;
        if (press.dragged) {
          first = Math.max(0, Math.min(listed - shown, press.first - Math.round((y - press.y) / STEP)));
          return;
        }
      }
      if (listening || surface.finger) return;
      const hit = at(x, y);
      if (!hit) return;
      chosen = hit.i;
      slot = hit.column;
    },
    pointerDown(x, y) {
      if (listening) return;
      press = { y, first, dragged: false };
      // The mouse takes a line as it goes down, as CONTROLLER's; a finger as it lifts, unless it dragged the list.
      if (surface.finger) return;
      const hit = at(x, y);
      if (!hit) return;
      chosen = hit.i;
      slot = hit.column;
      activate(rows[hit.i]);
    },
    pointerUp(x, y) {
      const was = press;
      press = null;
      if (!was || was.dragged || !surface.finger || listening) return;
      const hit = at(x, y);
      if (!hit) return;
      chosen = hit.i;
      slot = hit.column;
      activate(rows[hit.i]);
    },
    wheel(dy) {
      if (listening) return;
      first = Math.max(0, Math.min(listed - shown, first + Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 40))));
      // The chosen line stays where the pointer leaves it; the keys bring it back into view. PREVIOUS MENU is always in it.
      if (chosen !== BACK && (chosen < first || chosen >= first + shown)) chosen = Math.min(listed - 1, Math.max(first, Math.min(chosen, first + shown - 1)));
    },
    key(e) {
      if (listening) {
        if (e.code === 'Escape') play('click');
        else if (!FIXED_KEYS.has(e.code)) {
          const lost = bindKey(listening.action, listening.slot, e.code);
          if (lost) taken = { action: lost, at: performance.now() };
          play('click');
        } else return true;
        listening = null;
        return true;
      }
      const row = rows[chosen];
      if (e.code === 'ArrowDown' || e.code === 'KeyS') choose(chosen + 1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') choose(chosen - 1);
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') slot = 0;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') slot = 1;
      else if (e.code === 'PageDown') choose(Math.min(rows.length - 1, chosen + shown));
      else if (e.code === 'PageUp') choose(Math.max(0, chosen - shown));
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') activate(row);
      else if ((e.code === 'Delete' || e.code === 'Backspace') && row.kind === 'action') {
        play('click');
        clearKey(row.action, slot);
      } else if (e.code === 'Escape') leave();
      else return false;
      return true;
    },
  };
}
