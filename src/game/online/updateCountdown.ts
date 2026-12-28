// The online update's countdown line (HOR-9147; the owner, 5 Dec: two players lost a craft they were finishing when the
// hold hit, and one read "update in 1 minute" in the Siege's menu for 5 minutes): from the update's announcement until
// online opens again, one line at the top centre of every screen, over the camp, a run, every menu and panel (Charsi,
// Tools of the Trade, the stash, the Siege, the character screen), the main menu and the loading screen. What it reads
// is the notice board's (notice.ts countdown): "ONLINE UPDATE IN 7:42", red in the last 2 minutes, then "ONLINE IS
// UPDATING · back at about 13:30". In D2's font8, the run's info rows' (d2hud.ts INFO_FONT), with the banners' shadow,
// in the warning's yellow as the update's banners: font16's 5 reads as a 6 at this size ("7:53" read "7:63"), and
// font8's digits read right. In D2's 800×600 frame as the screen shows it (frontend/updateStatus.ts): the front end's
// centred in the window (the line under the main menu's top row), the camp's and a run's HUD with its top along the
// window's top, where a run's line stands under its clock, the Esc menu over a run's too. Only an online page makes one.
import type { UiArt } from '../ui.ts';
import type { Countdown } from './notice.ts';
import '../frontend/frontend.css';

const WIDTH = 800;
const HEIGHT = 600;
/** The line's top in D2's frame: along the camp's top edge. */
const TOP = 4;
/** On the front end, under the main menu's row of WIKI, WEBSITE, DISCORD and NEWS (frontend/screens.ts) and over its logo. */
const MENU_TOP = 48;
/** In a run, under its clock (style.css .d2ui #clock: top 6, font30) and over the elite's bar (.d2ui #boss: top 54). */
const RUN_TOP = 36;
/** How often it reads the time left: a second's change shows within a quarter of one. */
const READ_MS = 250;

export class UpdateCountdown {
  private root: HTMLElement | null = null;
  private shown: Countdown | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ui: () => UiArt | null;
  private read: (local: number) => Countdown | null;

  /** `ui`: the HUD's art, for D2's font; `read`: what the line reads at a moment of this device's clock, or null. */
  constructor(ui: () => UiArt | null, read: (local: number) => Countdown | null) {
    this.ui = ui;
    this.read = read;
  }

  /** Reads the board again (a notice heard, or its tick): shows the line, ticking each second, or takes it down. */
  refresh() {
    const line = this.read(Date.now());
    if (!line) return this.hide();
    const root = this.mount();
    if (this.shown?.text !== line.text || this.shown.red !== line.red || !root.firstChild) this.draw(root, line);
    this.shown = line;
    root.classList.remove('hidden');
    this.place();
    this.timer ??= setInterval(() => this.refresh(), READ_MS);
  }

  private hide() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.shown = null;
    this.root?.classList.add('hidden');
  }

  private mount(): HTMLElement {
    if (this.root) return this.root;
    const root = document.createElement('div');
    root.id = 'update-countdown';
    root.className = 'hidden';
    root.setAttribute('role', 'timer');
    document.body.append(root);
    addEventListener('resize', () => this.place());
    // The menus open and close, and runs start and end, by the body's classes (surface.ts, Game.ts).
    new MutationObserver(() => this.place()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    this.root = root;
    return root;
  }

  private draw(root: HTMLElement, line: Countdown) {
    const ui = this.ui();
    const font = ui?.fonts.font8;
    root.setAttribute('aria-label', line.text);
    root.classList.toggle('red', line.red);
    if (!ui || !font) {
      // No D2 art (a page without its fonts): the words alone, in the fallback's colours (frontend.css).
      const span = document.createElement('span');
      span.className = 'd2-text-fallback';
      span.textContent = line.text;
      root.replaceChildren(span);
      return;
    }
    root.replaceChildren(font.canvas(line.text, { color: ui.colors[line.red ? 'red' : 'yellow'], shadow: true }));
  }

  /** The line at the frame's top as the window shows it, at the frame's scale. */
  private place() {
    const root = this.root;
    if (!root || root.classList.contains('hidden')) return;
    const body = document.body.classList;
    // The Esc menu over a run (surface.ts frontend-over-run) leaves the run's clock where it was, under it.
    const overRun = body.contains('frontend-over-run');
    const menus = !overRun && (body.contains('no-run') || body.contains('frontend-open'));
    const run = !menus && !body.contains('in-camp');
    const scale = Math.min(innerWidth / WIDTH, innerHeight / HEIGHT);
    // The front end's frame centred in the window; the HUD's top along the window's top (style.css --ui-tall).
    const frameTop = menus ? (innerHeight - HEIGHT * scale) / 2 : 0;
    root.style.top = `${Math.round(frameTop + (menus ? MENU_TOP : run ? RUN_TOP : TOP) * scale)}px`;
    const canvas = root.querySelector('canvas');
    if (canvas) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
  }
}
