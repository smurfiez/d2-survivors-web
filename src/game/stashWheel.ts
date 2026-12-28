// The mouse wheel over the open stash steps through its tabs (HOR-8671): down to the next tab, up to the one before,
// personal, the six shared, then the Uniques tab, stopping at either end. D2 and D2R have no such thing; players asked
// for it (+8 on Discord, 26 Nov) to skip clicking along nine tabs. A wheel over what already scrolls with it, the
// Uniques tab's list, scrolls that and never a tab (character.ts stashWheel). Pure, for the tests: character.ts acts.
import { STASH_PAGES, type StashPage } from './itemGrid.ts';

/** The wheel's state between its events: how far it has turned since the last step, and when it last moved and stepped. */
export interface WheelState {
  turned: number;
  at: number;
  stepped: number;
}

export const WHEEL_START: WheelState = { turned: 0, at: -Infinity, stepped: -Infinity };

/** A pause this long (ms) ends a turn of the wheel: the next notch steps at once. */
export const WHEEL_PAUSE = 200;
/** Within one turn, how far (CSS pixels) the wheel goes for each further step, and the least time (ms) between steps. */
export const WHEEL_STEP = 120;
export const WHEEL_EVERY = 150;

/** A wheel event's turn down in CSS pixels: lines and pages as the browser counts them (WheelEvent deltaMode 1 and 2). */
const pixels = (e: Pick<WheelEvent, 'deltaY' | 'deltaMode'>) => e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);

/**
 * What a wheel event at `now` (ms) does: one tab on (1), back (-1) or none (0), and the state after it. The first notch
 * of a turn steps at once; a long turn, a spun wheel or a touchpad's swipe and its glide, steps again each WHEEL_STEP
 * further and at most every WHEEL_EVERY, so a swipe never runs through every tab. A sideways scroll and a pinch (Ctrl
 * with the wheel, the browser's zoom) step none.
 */
export function wheelStep(state: WheelState, e: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey'>, now: number): { step: -1 | 0 | 1; state: WheelState } {
  const dy = pixels(e);
  if (e.ctrlKey || dy === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return { step: 0, state };
  const down = dy > 0 ? 1 : -1;
  if (now - state.at > WHEEL_PAUSE) return { step: down, state: { turned: 0, at: now, stepped: now } };
  // A turn the other way starts its count again.
  const turned = Math.sign(state.turned) === -down ? dy : state.turned + dy;
  if (Math.abs(turned) >= WHEEL_STEP && now - state.stepped >= WHEEL_EVERY) return { step: down, state: { turned: 0, at: now, stepped: now } };
  return { step: 0, state: { turned, at: now, stepped: state.stepped } };
}

/** The tab `step` on from `open` in the stash's order (STASH_PAGES), or null past either end: the wheel doesn't wrap. */
export function stepTab(open: StashPage, step: number): StashPage | null {
  const at = STASH_PAGES.indexOf(open) + step;
  return step !== 0 && at >= 0 && at < STASH_PAGES.length ? STASH_PAGES[at] : null;
}
