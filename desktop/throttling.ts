// The game window's background throttling (HOR-306). Off whenever the window is on screen, focused or not, so the run
// keeps its timers and frames, and Windows wrongly taking it for covered can't hide the page. On while it's minimized
// or hidden, so the page goes hidden there: the run pauses (Game.ts, visibilitychange) and the frames stop. Apart from
// Electron, for tests.
//
// Read from the window's state at each of its state events, not from which event came (HOR-9229): on Windows a window
// brought back from minimized in full screen fires 'enter-full-screen' alone, and one maximized 'restore' then
// 'maximize' (Electron's native_window_views_win.cc HandleSizeEvent). Followed by 'restore' and 'show' only, a full
// screen minimized once stayed throttled for the rest of the session: the run paused on every switch of windows, and
// could stand frozen on screen, its page hidden, till the app was restarted.

/** The window's state events this follows. */
const STATE_EVENTS = ['minimize', 'hide', 'restore', 'show', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'] as const;

/** The window as Electron's BrowserWindow is: its state events, and whether it's minimized or shown. */
export interface ThrottledWindow {
  on(event: (typeof STATE_EVENTS)[number], listener: () => void): unknown;
  isMinimized(): boolean;
  isVisible(): boolean;
}

/** Whether the page is throttled: while the window is minimized or hidden. */
export const throttledNow = (win: ThrottledWindow) => win.isMinimized() || !win.isVisible();

/** Sets the page's background throttling as the window's state is at each of its state events. */
export function followThrottling(win: ThrottledWindow, set: (on: boolean) => void) {
  for (const event of STATE_EVENTS) win.on(event, () => set(throttledNow(win)));
}
