// The desktop app's EXIT on the main menu (HOR-526, back with HOR-7714): the owner, 11 Nov, "on desktop it's needed to
// close the electron app". The app quits (desktop/main.ts app:quit; its window's pagehide saves first, as File > Quit's
// does). The website has none (HOR-7616): a browser can't close its own tab, and the tab closes with the browser.

/** EXIT asks first (HOR-2313), as a misclick there closed the game: CANCEL, Enter or Esc stay. */
export const QUIT_NOTE = { title: 'Exit the game?', text: 'Your heroes, items and gold are saved.' };

/** The desktop app's quit, from preload.ts's d2app; null on the website, which shows no EXIT. */
export function desktopQuit(): (() => Promise<void>) | null {
  const app = (globalThis as { d2app?: { quit?(): Promise<void> } }).d2app;
  return app?.quit ? () => app.quit!() : null;
}
