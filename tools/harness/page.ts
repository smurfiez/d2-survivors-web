/**
 * Driving the game's page over the DevTools protocol, for the scripts that play it through its screens: the HUD check
 * after Baal (after-baal.ts, HOR-468) and the deploy's smoke gate (tools/smoke.ts, HOR-512). The page's `game` is the
 * running game (a dev build, or any build with ?smoke on a local server: site.ts exposesGame).
 */
import { sleep, type Cdp } from '../video/browser.ts';
import { CardWait } from './look.ts';

/** The keys the scripts press, as the game's handlers read them (code) and Chrome sends them (vk). */
export const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13 },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  T: { key: 't', code: 'KeyT', vk: 84 },
  I: { key: 'i', code: 'KeyI', vk: 73 },
  Q: { key: 'q', code: 'KeyQ', vk: 81 },
  '1': { key: '1', code: 'Digit1', vk: 49 },
  // The moves' default keys (HOR-5672: W is weapon swap, and WASD moves only once a player binds it).
  Up: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  Left: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  Down: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  Right: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
} as const;
export type KeyName = keyof typeof KEYS;

export const keyDown = (cdp: Cdp, name: KeyName) => {
  const { key, code, vk } = KEYS[name];
  return cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
};
export const keyUp = (cdp: Cdp, name: KeyName) => {
  const { key, code, vk } = KEYS[name];
  return cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
};

/** A key pressed and let go, then `settle` ms for the screens to take it. */
export async function press(cdp: Cdp, name: KeyName, settle = 700) {
  await keyDown(cdp, name);
  await sleep(80);
  // The front end takes a line as the key lifts.
  await keyUp(cdp, name);
  await sleep(settle);
}

/**
 * Waits up to `ms` for `test` (an expression in the page) to hold once `game` is up; whether it did. `abort` gives up
 * sooner (the smoke gate's: an error came meanwhile).
 */
export async function waitFor(cdp: Cdp, test: string, ms: number, abort: () => boolean = () => false) {
  const end = Date.now() + ms;
  while (Date.now() < end && !abort()) {
    if (await cdp.evaluate<boolean>(`!!(window.game && (${test}))`).catch(() => false)) return true;
    await sleep(250);
  }
  return false;
}

/** The game's state, or "none" before it's up. */
export const stateOf = (cdp: Cdp) => cdp.evaluate<string>('window.game ? game.state : "none"').catch(() => 'none');

/**
 * The run in play: through the loading screen, its level-ups each taken with 1 (a continued run opens with 8 or more).
 * `cards` counts the cards taken. Whether it got there within `ms` (`abort` gives up sooner).
 */
export async function untilPlaying(cdp: Cdp, ms = 120_000, cards = { taken: 0 }, abort: () => boolean = () => false) {
  const wait = new CardWait(ms);
  while (!wait.over && !abort()) {
    const at = Date.now();
    const state = await stateOf(cdp);
    if (state === 'playing') return true;
    if (state === 'levelUp') {
      await press(cdp, '1');
      cards.taken++;
      // The run stood behind the card: no time of the wait's, its grace refusing the key included (CardWait).
      wait.stood(at);
    } else await sleep(250);
  }
  return false;
}

export interface HudState {
  state: string;
  noRun: boolean;
  hud: string;
  ctrlpnl: string;
  difficulty: string;
}

/** The game's state and whether its HUD (#hud) and D2's control panel (#ctrlpnl) are there to see. */
export const readHud = (cdp: Cdp) =>
  cdp.evaluate<HudState>(`(() => {
    const vis = (sel) => { const el = document.querySelector(sel); if (!el) return 'missing'; const cs = getComputedStyle(el); return cs.display === 'none' ? 'none' : cs.visibility; };
    return { state: game.state, noRun: document.body.classList.contains('no-run'), hud: vis('#hud'), ctrlpnl: vis('#ctrlpnl'), difficulty: game.difficulty };
  })()`);

/** What's wrong with the HUD: `no-run` on the page while a run lies under the screens, and in play the HUD unseen. */
export function hudProblems(s: HudState, inPlay: boolean) {
  return [
    s.noRun && 'no-run is on',
    inPlay && s.state !== 'playing' && `state ${s.state}`,
    inPlay && s.hud !== 'visible' && `#hud ${s.hud}`,
    inPlay && s.ctrlpnl !== 'visible' && `#ctrlpnl ${s.ctrlpnl}`,
  ].filter((p): p is string => !!p);
}
