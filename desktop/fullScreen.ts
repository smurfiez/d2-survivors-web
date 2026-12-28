// Full screen across launches (HOR-2294): the app opened windowed after every update or restart, however it was left,
// and a player took it for full screen gone. The window's own full screen (the View menu, F11, Ctrl+Cmd+F) is written
// to desktop.json as it changes, and the next launch opens the window that way. Apart from Electron, for tests.

/** The window's events it follows: Electron's BrowserWindow. */
export interface FullScreenWindow {
  on(event: 'enter-full-screen' | 'leave-full-screen', listener: () => void): unknown;
}

/** Whether the window opens in full screen: as it was last left. */
export const startsFullScreen = (saved: { fullScreen?: boolean }) => saved.fullScreen === true;

/**
 * Writes the window's full screen through `save` each time it enters or leaves it, but not while the app quits
 * (`quitting`): a window closing in full screen may leave it on its way out, and the next launch should still have it.
 */
export function rememberFullScreen(win: FullScreenWindow, save: (fullScreen: boolean) => void, quitting: () => boolean) {
  win.on('enter-full-screen', () => save(true));
  win.on('leave-full-screen', () => {
    if (!quitting()) save(false);
  });
}
