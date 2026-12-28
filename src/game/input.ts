import { heldKey, isKey, keyBindings } from './keys.ts';

/** The moves, by their keys on Options' KEYBOARD (keys.ts, HOR-5672): the arrows unless the player rebinds them. */
const MOVES = ['up', 'down', 'left', 'right'] as const;

// A finger on the game view is a floating thumbstick: it steers once it has moved this many pixels from where it
// touched down; one that lifts before that is a tap, which walks to the spot like D2's click.
const STICK_DEAD_ZONE = 12;
// The stick's reach: past it the base follows the thumb, so turning back answers at once.
const STICK_RADIUS = 44;

/** The steering finger, in client pixels: where the stick's base is and where the finger is. */
interface Stick {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  /** Past the dead zone at some point: no longer a tap. */
  moved: boolean;
}

export class Input {
  private held = new Set<string>();
  /**
   * Keys pressed since the last moveVector (HOR-7085): one pressed and let go between two of the run's ticks still
   * steers her for the tick after, as it steered a frame when every frame was a step.
   */
  private tapped = new Set<string>();
  /**
   * Left mouse button (or a finger's tap) on the game view, in canvas pixels. `pressed` stays set until the game reads
   * it, so a click that starts and ends between two frames still counts.
   */
  readonly pointer = { x: 0, y: 0, down: false, pressed: false };
  /** The mouse over the game view, in canvas pixels, or null when it's elsewhere: what it points at (monsterBar.ts). */
  hover: { x: number; y: number } | null = null;
  private stick: Stick | null = null;
  private stickView: HTMLElement | null = null;
  /**
   * The pad's left stick past its dead zone (HOR-511, padControl.ts sets it each frame): a direction whose length is the
   * speed, so a stick pushed half way walks her at half pace.
   */
  pad = { x: 0, y: 0 };
  /** The pad's SHOW ITEMS button held in a run (HOR-726, padControl.ts sets it each frame). */
  padItems = false;
  /** What steered her in the last moveVector: the keys, the touch stick or the pad, or nothing (steerWatch.ts, HOR-4307). */
  steeredBy: 'keys' | 'touch' | 'pad' | null = null;

  constructor() {
    addEventListener('keydown', (e) => {
      this.held.add(e.code);
      this.tapped.add(e.code);
      // Alt alone is D2's show-items key (HOR-726): the browser's own use of it (Firefox's menu bar, the desktop app's)
      // would take the keyboard as it lifts.
      if (e.key === 'Alt' && isKey(e, 'showItems')) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      if (e.key === 'Alt' && isKey(e, 'showItems')) e.preventDefault();
    });
    addEventListener('blur', () => {
      this.held.clear();
      this.tapped.clear();
    });
    // A right-click nothing claimed opens the browser's own menu, which takes the keyboard: the keys let go under it
    // never come up here, and Firefox blurs nothing (HOR-829). Bubbling, so the page's own handlers have had their say.
    addEventListener('contextmenu', (e) => {
      if (!e.defaultPrevented) {
        this.held.clear();
        this.tapped.clear();
      }
    });
    // A mouse's back and forward buttons (3 and 4) are the browser's history keys: a side button pressed by accident
    // left the run for the page before, the setup screen in the desktop app or whatever led to the website's play/
    // (HOR-1113). Chromium goes back on the mouseup unless it's cancelled. Capturing, so no handler can stop it first.
    const sideButton = (e: Event) => {
      const button = (e as MouseEvent).button;
      if (button === 3 || button === 4) e.preventDefault();
    };
    for (const type of ['mousedown', 'mouseup', 'auxclick']) addEventListener(type, sideButton, true);
  }

  /**
   * SHOW ITEMS' key held (Alt, unless rebound): every item's name on the floor showing, as D2's Alt shows them
   * (HOR-726). Alt-Tab away lets go (blur).
   */
  get altHeld() {
    return heldKey(this.held, 'showItems');
  }

  /**
   * Lets go of all movement: the keys, the touch stick and the left button. Whatever takes the input from the run (a
   * level-up's cards, a panel, a menu) calls it as it opens, as D2 stops the hero when a panel opens: the release that
   * ends a press may land on the card or never come at all (HOR-521, HOR-829). A key still down walks again on its next
   * repeat; a finger still down steers nothing until it lifts and touches again.
   */
  release() {
    this.held.clear();
    this.tapped.clear();
    this.pointer.down = false;
    this.pointer.pressed = false;
    this.dropStick();
  }

  /** Tracks the left button and fingers on the game view only, so presses on the HUD and panels never move the hero. */
  attachPointer(view: HTMLElement) {
    const at = (e: PointerEvent) => {
      const box = view.getBoundingClientRect();
      this.pointer.x = e.clientX - box.left;
      this.pointer.y = e.clientY - box.top;
    };
    // A held button drags the view as an image in Firefox (HOR-2128), which cancels the pointer and the steering with
    // it: the view is never dragged, whatever its element.
    view.draggable = false;
    view.addEventListener('dragstart', (e) => e.preventDefault());
    view.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        // One steering finger; a second one changes nothing.
        if (this.stick) return;
        this.stick = { id: e.pointerId, baseX: e.clientX, baseY: e.clientY, x: e.clientX, y: e.clientY, moved: false };
        view.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;
      at(e);
      this.pointer.down = true;
      this.pointer.pressed = true;
      view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove', (e) => {
      const stick = this.stick;
      if (stick?.id === e.pointerId) this.steerStick(stick, e.clientX, e.clientY);
      else if (e.pointerType !== 'touch') {
        at(e);
        this.hover = { x: this.pointer.x, y: this.pointer.y };
      }
    });
    view.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') this.hover = null;
    });
    const release = (e: PointerEvent) => {
      const stick = this.stick;
      if (stick?.id !== e.pointerId) {
        if (e.pointerType !== 'touch') this.pointer.down = false;
        return;
      }
      if (!stick.moved && e.type === 'pointerup') {
        at(e);
        this.pointer.pressed = true;
      }
      this.dropStick();
    };
    view.addEventListener('pointerup', release);
    view.addEventListener('pointercancel', release);
    // The steering finger's lift wherever it lands: a card or panel opened under it may take it from the view, the
    // capture with it (HOR-521). Capturing, so no handler on the way can stop it.
    const lifted = (e: PointerEvent) => {
      if (this.stick?.id === e.pointerId && e.target !== view) this.dropStick();
    };
    addEventListener('pointerup', lifted, true);
    addEventListener('pointercancel', lifted, true);
    view.addEventListener('lostpointercapture', (e) => {
      if (this.stick?.id === e.pointerId) this.dropStick();
    });
    // No finger left on the screen, then no stick, whatever became of its pointer events (iOS's in-app browsers).
    // After a turn, so a pointerup still on its way counts the tap first.
    const untouched = (e: TouchEvent) => {
      const stick = this.stick;
      if (stick && !e.touches.length) setTimeout(() => this.stick === stick && this.dropStick());
    };
    addEventListener('touchend', untouched, true);
    addEventListener('touchcancel', untouched, true);
    addEventListener('blur', () => {
      this.pointer.down = false;
      this.dropStick();
    });
  }

  /** Movement direction: the move keys or the touch thumbstick at unit length, else the pad's stick (up to 1), or zero. */
  moveVector() {
    const keys = keyBindings();
    const down = this.tapped.size ? new Set([...this.held, ...this.tapped]) : this.held;
    this.tapped.clear();
    const x = Number(heldKey(down, 'right', keys)) - Number(heldKey(down, 'left', keys));
    const y = Number(heldKey(down, 'down', keys)) - Number(heldKey(down, 'up', keys));
    if (x || y) {
      const len = Math.hypot(x, y);
      this.steeredBy = 'keys';
      return { x: x / len, y: y / len };
    }
    const stick = this.stick;
    if (stick?.moved) {
      const dx = stick.x - stick.baseX;
      const dy = stick.y - stick.baseY;
      const d = Math.hypot(dx, dy);
      // Back inside the dead zone the hero stops, as a thumbstick at rest.
      if (d > STICK_DEAD_ZONE) {
        this.steeredBy = 'touch';
        return { x: dx / d, y: dy / d };
      }
    }
    if (this.pad.x || this.pad.y) {
      this.steeredBy = 'pad';
      return { x: this.pad.x, y: this.pad.y };
    }
    this.steeredBy = null;
    return { x: 0, y: 0 };
  }

  /**
   * What the input is doing now, for the diagnostics (HOR-4307): the movement keys held, the touch stick (none, a
   * finger down that hasn't steered, or the finger's offset from its base in pixels), the pad's stick and the left button.
   */
  describe() {
    const bound = keyBindings();
    const keys = MOVES.flatMap((move) => bound[move]).filter((code): code is string => !!code && this.held.has(code));
    const stick = this.stick;
    const touch = !stick ? 'none' : stick.moved ? `${Math.round(stick.x - stick.baseX)},${Math.round(stick.y - stick.baseY)} px` : 'down';
    const pad = this.pad.x || this.pad.y ? `${this.pad.x.toFixed(2)},${this.pad.y.toFixed(2)}` : 'none';
    return `keys ${keys.join('+') || 'none'}, stick ${touch}, pad ${pad}${this.pointer.down ? ', button down' : ''}`;
  }

  private steerStick(stick: Stick, x: number, y: number) {
    stick.x = x;
    stick.y = y;
    const dx = x - stick.baseX;
    const dy = y - stick.baseY;
    const d = Math.hypot(dx, dy);
    if (d > STICK_DEAD_ZONE) stick.moved = true;
    if (d > STICK_RADIUS) {
      stick.baseX += (dx / d) * (d - STICK_RADIUS);
      stick.baseY += (dy / d) * (d - STICK_RADIUS);
    }
    if (stick.moved) this.drawStick(stick);
  }

  private dropStick() {
    this.stick = null;
    this.stickView?.classList.add('hidden');
  }

  /** The stick under the thumb: its base ring where it is now, the knob toward the finger (style.css #stick). */
  private drawStick(stick: Stick) {
    if (!this.stickView) {
      this.stickView = document.createElement('div');
      this.stickView.id = 'stick';
      this.stickView.append(document.createElement('div'));
      document.body.append(this.stickView);
    }
    const view = this.stickView;
    view.classList.remove('hidden');
    view.style.left = `${stick.baseX}px`;
    view.style.top = `${stick.baseY}px`;
    const knob = view.firstElementChild as HTMLElement;
    knob.style.transform = `translate(${stick.x - stick.baseX}px, ${stick.y - stick.baseY}px)`;
  }
}
