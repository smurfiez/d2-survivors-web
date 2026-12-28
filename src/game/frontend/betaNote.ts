// D2's popup for the game's notes: the panel the difficulty and CONTINUE popups stand on (manifest.popup), drawn out
// to the note's size, its title in font30, the words in font16, and OK in the panel's own slot at its foot, where
// those popups have Cancel. Portrait fits the panel to the crop and puts OK on a stone of its own, finger-sized, as the
// popups' Cancel there. A choice puts its two ways on D2's wide stones instead: the fresh start's offer over the main
// menu (HOR-1053, ../betaNote.ts) and SAVES' START OVER (HOR-1220, HOR-7547), each asked twice, and SAVE AND EXIT's popup. The first kept hero's notice over Baal's screen (HOR-532) is
// the popup with OK alone.
import { play } from '../audio.ts';
import { FRESH_START, FRESH_START_CONFIRM, HARDCORE_START_OVER, START_OVER, START_OVER_CONFIRM } from '../betaNote.ts';
import { hardcore } from '../saveMode.ts';
import type { Context } from './screens.ts';
import { Button, buttonKeys, HEIGHT, WIDTH, type Screen, type Surface } from './surface.ts';
import type { TextColor } from '../ui.ts';

/** D2's popup panel, 340×224: its gold frame's width, and the OK (Cancel) slot painted into its foot. */
const PANEL = { width: 340, height: 224, edge: 6 };
const SLOT = { x: 109, y: 181, width: 124, height: 31 };
/** Under the slot, to the panel's bottom edge. */
const SLOT_FOOT = PANEL.height - SLOT.y - SLOT.height;
/** Landscape: the panel's width, and the room between its frame and the words. */
const WIDE = 480;
const PAD = 26;
/** Portrait: the room between the crop's edge and the panel, and the panel's frame and the words. */
const CROP_MARGIN = 4;
const PORTRAIT_PAD = 12;

/**
 * Draws D2's popup panel at any size (`w`×`h` from x, y): its corners as they are, its gold edges drawn out along their
 * length, and its dark face (above the slot) drawn out to fill the middle. Without the panel (an older extract), a dark
 * panel in a thin gold frame stands in.
 */
export function drawPanel(g: CanvasRenderingContext2D, surface: Surface, file: string | undefined, x: number, y: number, w: number, h: number) {
  const image = file ? surface.image(file) : null;
  if (!image?.complete || !image.naturalWidth) {
    g.fillStyle = 'rgb(12 12 12 / 0.95)';
    g.fillRect(x, y, w, h);
    g.strokeStyle = '#ac9c64';
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
    return;
  }
  const e = PANEL.edge;
  const sw = PANEL.width - 2 * e;
  const sh = PANEL.height - 2 * e;
  // The face from above the slot, so the slot isn't drawn out with it.
  g.drawImage(image, e, e, sw, SLOT.y - 6 - e, x + e, y + e, w - 2 * e, h - 2 * e);
  g.drawImage(image, e, 0, sw, e, x + e, y, w - 2 * e, e);
  g.drawImage(image, e, PANEL.height - e, sw, e, x + e, y + h - e, w - 2 * e, e);
  g.drawImage(image, 0, e, e, sh, x, y + e, e, h - 2 * e);
  g.drawImage(image, PANEL.width - e, e, e, sh, x + w - e, y + e, e, h - 2 * e);
  for (const [sx, sy, dx, dy] of [
    [0, 0, x, y],
    [PANEL.width - e, 0, x + w - e, y],
    [0, PANEL.height - e, x, y + h - e],
    [PANEL.width - e, PANEL.height - e, x + w - e, y + h - e],
  ]) {
    g.drawImage(image, sx, sy, e, e, dx, dy, e, e);
  }
}

/** A question in the popup, with its two ways: `yes` goes on, `no` is the safe way (Enter's and Esc's). */
type Ask = Note & { yes: string; no: string };

/**
 * `under` with `ask` over it, then `confirm` in its place, each a choice on two wide stones: NO (CANCEL), the safe way
 * and Enter's or Esc's at either step, runs `no` and gives `under` back (`show`); YES shows the confirmation, whose own
 * yes runs `yes`. Nothing happens before that second yes.
 */
function withTwoSteps(c: Context, under: Screen, ask: Ask, confirm: Ask, { no, yes }: { no: () => void; yes: () => void }, show: (screen: Screen) => void): Screen {
  const decline = () => {
    no();
    show(under);
  };
  const second = () => withNote(c, under, confirm, yes, { label: confirm.no, press: decline }, undefined, confirm.yes);
  return withNote(c, under, ask, () => {}, { label: ask.no, press: decline }, () => show(second()), ask.yes);
}

/**
 * `under` (the main menu) with the fresh start's offer over it (HOR-1053): NO, the safe way and Enter's or Esc's, runs
 * `no` and gives the menu back (`show`); YES shows its confirmation in its place, where CANCEL is NO and START OVER runs
 * `yes`.
 */
export function withFreshStart(c: Context, under: Screen, ways: { no: () => void; yes: () => void }, show: (screen: Screen) => void): Screen {
  return withTwoSteps(c, under, FRESH_START, FRESH_START_CONFIRM, ways, show);
}

/**
 * `under` (PLAY OFFLINE's screen, where SAVES opened, HOR-7547) with START OVER's question over it (HOR-1220), the same two steps as the offer's: what is lost
 * and that a save code keeps a copy, YES or NO; then D2's "Are you sure?", START OVER or CANCEL. NO and CANCEL run `no`
 * and give `under` back as it was; START OVER runs `yes` (meta.ts startOver, and the page loaded again).
 */
export function withStartOver(c: Context, under: Screen, ways: { no: () => void; yes: () => void }, show: (screen: Screen) => void): Screen {
  // Hardcore's START OVER is its own save's alone (HOR-3532), and no code keeps a copy of it.
  return withTwoSteps(c, under, hardcore() ? HARDCORE_START_OVER : START_OVER, START_OVER_CONFIRM, ways, show);
}

/**
 * A note's words: its title in font30, its text in font16 under it, and lines of their own under that, each in D2's
 * colour for what it is (online play's popups, HOR-7092: the gold of what's yours, the grey of what's quiet, the red of
 * a warning), `gap` the room above each.
 */
export interface Note {
  title: string;
  text: string;
  lines?: { text: string; color?: TextColor; font?: 'font16' | 'font30'; gap?: number }[];
}

/**
 * `under` with `note` over it, in the same popup, until OK (`read` runs then): the first kept hero's over Baal's
 * screen (HOR-532, difficulty.ts keptNote), which has OK alone. `link`, when given, is a wide stone between the words
 * and OK, the arrows' to pick. A pad's A is Enter (padControl.ts), so it takes OK. `closed` runs once OK has closed it
 * (after `read`), for a note to follow it (the fresh start's confirmation).
 */
export function withNote(c: Context, under: Screen, note: Note, read: () => void, link?: { label: string; press: () => void }, closed?: () => void, okLabel?: string): Screen {
  const { surface, manifest } = c;
  // A choice, not a notice (HOR-591's exit): OK as a stone of its own, the same wide one as `link` and named for what it
  // does, under it; Enter and Esc take `link` (the safe way), so leaving is always a deliberate pick.
  const choice = !!okLabel && !!link;
  let open = true;
  const ok = () => {
    if (!open) return;
    open = false;
    read();
    closed?.();
  };
  const x = link ? new Button('wide', manifest.buttons.wide, 0, 0, link.label, link.press) : null;
  // Portrait's OK, and landscape's where there's no panel (an older extract) to have the slot.
  // A notice's one way is OK, or named for what it does where it's given a name (online's RELOAD, HOR-7092).
  const okText = okLabel ?? 'OK';
  const okStone = choice ? new Button('wide', manifest.buttons.wide, 0, 0, okLabel!, ok) : new Button('medium', manifest.buttons.medium, 0, 0, okText, ok);
  /** Landscape's OK: the panel's slot, pressed while the mouse holds it there; where it was drawn last. */
  let slot: { x: number; y: number } | null = null;
  let slotHeld = false;
  const onSlot = (px: number, py: number) => !!slot && px >= slot.x && px < slot.x + SLOT.width && py >= slot.y && py < slot.y + SLOT.height;
  const stones = () => [...(x ? [x] : []), ...(slot ? [] : [okStone])];

  const drawNote = (g: CanvasRenderingContext2D) => {
    const v = surface.view;
    const useSlot = !v.portrait && !!manifest.popup && !choice;
    const width = Math.round(v.portrait ? Math.min(WIDE, v.width - 2 * CROP_MARGIN) : WIDE);
    const pad = v.portrait ? PORTRAIT_PAD : PAD;
    const inner = width - 2 * pad;
    const title = surface.text(note.title, { font: 'font30' });
    const titleScale = Math.min(1, inner / title.width);
    const text = surface.text(note.text, { font: 'font16', color: surface.color('white'), maxWidth: inner });
    const lines = (note.lines ?? []).map((line) => ({ gap: line.gap ?? 8, image: surface.text(line.text, { font: line.font ?? 'font16', color: surface.color(line.color ?? 'white'), maxWidth: inner }) }));
    const linesHeight = lines.reduce((sum, line) => sum + line.gap + line.image.height, 0);
    const okHeight = useSlot ? SLOT.height + SLOT_FOOT : okStone.height + 12;
    const height = Math.round(18 + title.height * titleScale + 12 + text.height + linesHeight + 16 + (x ? x.height + 10 : 0) + okHeight);
    const cx = v.portrait ? v.x + v.width / 2 : WIDTH / 2;
    const left = Math.round(cx - width / 2);
    const middle = v.portrait ? (v.top + v.bottom) / 2 : HEIGHT / 2;
    const top = Math.round(Math.max(v.portrait ? v.top + 4 : 0, middle - height / 2));

    // The menu darkens behind it, as behind the campfire's popups.
    g.fillStyle = 'rgb(0 0 0 / 0.6)';
    g.fillRect(v.x, v.y, v.width, v.height);
    drawPanel(g, surface, manifest.popup, left, top, width, height);
    let y = top + 18;
    const titleWidth = title.width * titleScale;
    g.drawImage(title, Math.round(cx - titleWidth / 2), y, titleWidth, title.height * titleScale);
    y += Math.round(title.height * titleScale) + 12;
    g.drawImage(text, Math.round(cx - text.width / 2), y);
    y += text.height;
    for (const line of lines) {
      y += line.gap;
      g.drawImage(line.image, Math.round(cx - line.image.width / 2), y);
      y += line.image.height;
    }
    y += 16;
    if (x) {
      x.x = Math.round(cx - x.width / 2);
      x.y = y;
      x.draw(g, surface);
      y += x.height + 10;
    }
    if (useSlot) {
      slot = { x: Math.round(cx - SLOT.width / 2), y };
      const image = surface.image(manifest.popup!);
      if (image.complete && image.naturalWidth) g.drawImage(image, SLOT.x, SLOT.y, SLOT.width, SLOT.height, slot.x, slot.y, SLOT.width, SLOT.height);
      // OK on the slot as the popups' Cancel: grey Exocet, pressed down and left while held.
      const label = surface.text(okText, { font: 'fontexocet10', color: [100, 100, 100] });
      const pressed = slotHeld && onSlot(lastX, lastY) ? 2 : 0;
      g.drawImage(label, Math.round(slot.x + (SLOT.width - label.width) / 2) - pressed, Math.round(slot.y + (SLOT.height - label.height) / 2) + pressed);
      surface.target(okText, slot.x, slot.y, SLOT.width, SLOT.height);
    } else {
      slot = null;
      okStone.x = Math.round(cx - okStone.width / 2);
      okStone.y = y + 2;
      okStone.draw(g, surface);
    }
  };
  let lastX = -1;
  let lastY = -1;

  return {
    draw(g, t) {
      under.draw(g, t);
      if (open) drawNote(g);
    },
    pointerMove(px, py, t) {
      if (!open) return under.pointerMove?.(px, py, t);
      lastX = px;
      lastY = py;
      for (const b of stones()) b.move(px, py);
    },
    pointerDown(px, py, t) {
      if (!open) return under.pointerDown?.(px, py, t);
      lastX = px;
      lastY = py;
      for (const b of stones()) b.focused = false;
      if (stones().some((b) => b.down(px, py))) return;
      if (onSlot(px, py)) {
        slotHeld = true;
        play('click');
      }
    },
    pointerUp(px, py, t) {
      if (!open) return under.pointerUp?.(px, py, t);
      if (slotHeld) {
        slotHeld = false;
        if (onSlot(px, py)) ok();
        return;
      }
      for (const b of stones()) b.up(px, py);
    },
    key(e, t) {
      if (!open) return under.key?.(e, t) ?? false;
      if (buttonKeys(e, stones())) return true;
      if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space' || e.code === 'Escape') {
        play('click');
        if (choice) {
          open = false;
          link!.press();
        } else ok();
        return true;
      }
      return false;
    },
    wheel(dy) {
      if (!open) under.wheel?.(dy);
    },
  };
}
