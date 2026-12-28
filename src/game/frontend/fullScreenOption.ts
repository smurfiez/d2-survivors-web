// The desktop app's FULL SCREEN line in VIDEO OPTIONS (HOR-4486): a player who went full screen (F11, Ctrl+Cmd+F, the
// View menu) found no way back to a window in the game, and the app reopens as it was left (desktop/fullScreen.ts,
// HOR-2294). The line flips the window through the preload's window.d2app, and follows F11 and the View menu as they
// change it. On the website, or an app whose preload has no such calls, there is no bridge and no line.

/** desktop/api.ts's AppApi, as far as full screen goes. */
export interface FullScreenBridge {
  fullScreen(): Promise<boolean>;
  setFullScreen(on: boolean): Promise<void>;
  onFullScreen(listener: (on: boolean) => void): void;
}

export interface FullScreenOption {
  /** Whether the line is offered: the desktop app only. */
  readonly available: boolean;
  /** Whether the window is full screen now, as the line reads. */
  readonly on: boolean;
  /** Full screen to a window, or back. */
  toggle(): Promise<void>;
}

/** The line's state over `bridge`; with none (or an older one), a line never offered. */
export function desktopFullScreen(bridge: FullScreenBridge | null): FullScreenOption {
  const usable = !!bridge && typeof bridge.fullScreen === 'function' && typeof bridge.setFullScreen === 'function';
  let on = false;
  if (usable) {
    bridge.onFullScreen?.((next) => void (on = next));
    void bridge.fullScreen().then((now) => void (on = now), () => {});
  }
  return {
    available: usable,
    get on() {
      return on;
    },
    async toggle() {
      if (!usable) return;
      const next = !on;
      await bridge.setFullScreen(next);
      // The main process's own event says so too; this keeps the line right should it come late.
      on = next;
    },
  };
}

/** The game page's: preload.ts's d2app in the desktop app, nothing on the website. */
export const fullScreenOption = desktopFullScreen((globalThis as { d2app?: FullScreenBridge }).d2app ?? null);
