// Options' CONTROLLER (HOR-511): whether the game reads a pad at all (HOR-7156), the pad's rumble on or off, the stick's
// dead zone, and which button does what in a run (gamepad.ts), each rebound by choosing its line and pressing the button. The menus keep their own buttons (the D-pad
// or stick, confirm and back), as D2R's do. Drawn in D2's font16 lines, the chosen one gold, centred in the view on a
// desktop and a portrait phone alike.
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { bindAction, buttonName, DEAD_ZONE, PAD_ACTION_LABELS, PAD_ACTIONS, padSettings, resetPadSettings, setDeadZone, setPadEnabled, setRumble, type PadAction } from '../gamepad.ts';
import { activePad } from '../padControl.ts';
import { padFamilyNow } from '../padPrompts.ts';
import type { Context } from './screens.ts';
import { dim } from './screens.ts';
import { WIDTH, type Screen } from './surface.ts';

type Row = { kind: 'enabled' } | { kind: 'rumble' } | { kind: 'deadZone' } | { kind: 'action'; action: PadAction } | { kind: 'reset' } | { kind: 'back' };

const STEP = 22;
const TITLE_ROOM = 44;
/** A rebinding not answered by a button press in this long gives up. */
const LISTEN_MS = 6000;

export function controllerScreen(c: Context, back: () => void, overRun: boolean): Screen {
  const { surface } = c;
  // CONTROLLER ON/OFF first (HOR-7156): with it off no pad works here, so it's turned back on by the mouse, keys or a finger.
  const rows: Row[] = [{ kind: 'enabled' }, { kind: 'rumble' }, { kind: 'deadZone' }, ...PAD_ACTIONS.map((action) => ({ kind: 'action', action }) as const), { kind: 'reset' }, { kind: 'back' }];
  let chosen = 0;
  let listening: { action: PadAction; until: number } | null = null;
  let top = 0;

  const stopListening = () => {
    listening = null;
    activePad()?.captureNext(null);
  };
  const leave = () => {
    stopListening();
    play('click');
    back();
  };
  const label = (row: Row) => {
    if (row.kind === 'enabled') return 'CONTROLLER';
    if (row.kind === 'rumble') return 'RUMBLE';
    if (row.kind === 'deadZone') return 'STICK DEAD ZONE';
    if (row.kind === 'action') return PAD_ACTION_LABELS[row.action];
    if (row.kind === 'reset') return 'RESET TO DEFAULTS';
    return 'PREVIOUS MENU';
  };
  const value = (row: Row) => {
    const settings = padSettings();
    if (row.kind === 'enabled') return settings.enabled ? 'ON' : 'OFF';
    if (row.kind === 'rumble') return settings.rumble ? 'ON' : 'OFF';
    if (row.kind === 'deadZone') return `${Math.round(settings.deadZone * 100)}%`;
    if (row.kind === 'action') return listening?.action === row.action ? 'PRESS A BUTTON' : buttonName(settings.bindings[row.action], padFamilyNow());
    return null;
  };
  const activate = (row: Row) => {
    play('click');
    if (row.kind === 'enabled') setPadEnabled(!padSettings().enabled);
    else if (row.kind === 'rumble') setRumble(!padSettings().rumble);
    else if (row.kind === 'deadZone') nudge(row, 1);
    else if (row.kind === 'reset') resetPadSettings();
    else if (row.kind === 'back') leave();
    else {
      const action = row.action;
      listening = { action, until: performance.now() + LISTEN_MS };
      activePad()?.captureNext((button) => {
        bindAction(action, button);
        listening = null;
        play('click');
      });
    }
  };
  const nudge = (row: Row, step: number) => {
    if (row.kind === 'deadZone') {
      setDeadZone(Math.min(DEAD_ZONE.max, Math.max(DEAD_ZONE.min, padSettings().deadZone + step * DEAD_ZONE.step)));
      play('click');
    } else if (row.kind === 'rumble' || row.kind === 'enabled') activate(row);
  };
  const rowAt = (y: number) => {
    const i = Math.floor((y - top + 3) / STEP);
    return i >= 0 && i < rows.length ? i : -1;
  };

  return {
    draw(g) {
      const v = surface.view;
      if (listening && performance.now() > listening.until) stopListening();
      if (!overRun) {
        surface.picture(g, c.manifest.menu);
        dim(v, g, 0.75);
      }
      const height = TITLE_ROOM + rows.length * STEP + 40;
      const first = Math.round(Math.max(v.top + 8, (v.top + v.bottom) / 2 - height / 2));
      surface.printFit(g, 'CONTROLLER', WIDTH / 2, first, { font: 'font30' }, v.width - 16);
      top = first + TITLE_ROOM;
      const gold = surface.color('gold');
      const white = surface.color('white');
      const grey = surface.color('grey');
      rows.forEach((row, i) => {
        const y = top + i * STEP;
        const lit = i === chosen;
        const shown = value(row);
        surface.target(label(row), 8, y - 3, WIDTH - 16, STEP, !!listening);
        if (shown === null) {
          surface.print(g, label(row), WIDTH / 2, y, { font: 'font16', color: lit ? gold : white });
          return;
        }
        // The label right of centre and its value left of it, or (a portrait phone's narrow crop) the pair centred and
        // shrunk to fit.
        const listen = row.kind === 'action' && listening?.action === row.action;
        const name = surface.text(label(row), { font: 'font16', color: lit ? gold : grey });
        const setting = surface.text(shown, { font: 'font16', color: listen ? surface.color('red') : lit ? gold : white });
        const room = v.width - 32;
        let left = WIDTH / 2 - 8 - name.width;
        let scale = 1;
        if (left < v.x + 16 || WIDTH / 2 + 8 + setting.width > v.x + v.width - 16) {
          scale = Math.min(1, room / (name.width + 16 + setting.width));
          left = WIDTH / 2 - ((name.width + 16 + setting.width) * scale) / 2;
        }
        g.drawImage(name, Math.round(left), y, name.width * scale, name.height * scale);
        g.drawImage(setting, Math.round(left + (name.width + 16) * scale), y, setting.width * scale, setting.height * scale);
      });
      const hint = listening ? 'Press the button for it' : TOUCH ? 'Tap a line to choose' : 'Enter to choose, then press a button - Esc to go back';
      surface.printFit(g, hint, WIDTH / 2, top + rows.length * STEP + 14, { font: 'font16', color: surface.color('tan') }, v.width - 16);
    },
    pointerMove(_x, y) {
      const i = rowAt(y);
      if (i >= 0 && !listening) chosen = i;
    },
    pointerDown(x, y) {
      const i = rowAt(y);
      if (i < 0 || listening) return;
      chosen = i;
      const row = rows[i];
      // The dead zone by halves: left of centre less, right of it more.
      if (row.kind === 'deadZone') nudge(row, x < WIDTH / 2 ? -1 : 1);
      else activate(row);
    },
    key(e) {
      if (listening) {
        if (e.code === 'Escape') {
          play('click');
          stopListening();
        }
        return true;
      }
      const row = rows[chosen];
      if (e.code === 'ArrowDown' || e.code === 'KeyS') chosen = (chosen + 1) % rows.length;
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') chosen = (chosen + rows.length - 1) % rows.length;
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') nudge(row, -1);
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') nudge(row, 1);
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') activate(row);
      else if (e.code === 'Escape') leave();
      else return false;
      return true;
    },
  };
}
