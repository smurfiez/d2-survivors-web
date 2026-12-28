// The Ko-fi panel on PLAY (HOR-7852, the owner's call, 13 Nov): a visitor who clicks the website's PLAY (the landing's
// PLAY IN THE BROWSER, the header bar's gold PLAY) sees a short panel before the game opens, at most once every 7 days
// per browser, and never within 7 days of clicking any Ko-fi link on the site. Its two buttons both go on to the game:
// Ko-fi opens in a new tab as this one goes to play/. Never in the desktop app, and never on the game's own pages under
// play/ (the setup page wears the site's bar but is the game's). Anything that fails (storage, the dialog) lets PLAY
// go on as a plain link: the panel is checked before the click is held, and a held click always ends in the game.
import { KOFI } from './siteText.ts';

/** When the panel was last shown or Ko-fi last clicked, in ms since 1970. */
export const KOFI_KEY = 'd2s:kofiAsked';
/** How long the panel stays away after it's shown or Ko-fi is clicked. */
export const KOFI_GAP_MS = 7 * 24 * 60 * 60 * 1000;

/** The website's PLAY links: the header bar's and the landing's. */
const PLAY_LINKS = 'a.site-play, a.cta-play';

/** Whether the panel is due: never shown, or shown (or Ko-fi clicked) 7 days ago or more. A moment in the future
 *  (the clock moved back) counts as now, so the panel never hides for longer than 7 days of the clock. */
export function kofiDue(stored: string | null, now: number): boolean {
  if (stored === null) return true;
  const at = Number(stored);
  if (!Number.isFinite(at) || at <= 0) return true;
  return now - Math.min(at, now) >= KOFI_GAP_MS;
}

/** Whether this page may show the panel: a page of the website, not the desktop app, not under play/. */
export function kofiPage(pathname: string, desktop: boolean): boolean {
  if (desktop) return false;
  return !pathname.split('/').includes('play');
}

/** Whether a click on PLAY is a plain one the panel may hold: the main button, no key that opens a tab or window. */
export function plainClick(click: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }) {
  return click.button === 0 && !click.ctrlKey && !click.metaKey && !click.shiftKey && !click.altKey && !click.defaultPrevented;
}

/** The desktop app's window (desktop/preload.ts gives it d2desktop and d2app, and Electron names itself). */
function inDesktopApp() {
  return 'd2desktop' in window || 'd2app' in window || /\bElectron\//.test(navigator.userAgent);
}

function stamp() {
  try {
    localStorage.setItem(KOFI_KEY, String(Date.now()));
  } catch {
    // No storage: the panel may show again next time.
  }
}

function due() {
  try {
    return kofiDue(localStorage.getItem(KOFI_KEY), Date.now());
  } catch {
    // Storage refused: no panel, PLAY plays.
    return false;
  }
}

let panel: HTMLDialogElement | null = null;
let target = '';

/** Writes the panel's lines in the page's language, each "Ko-fi" kept whole on its line. The lines are data-k, not
 *  data-t, so site.ts's redraw never writes over the kept name. */
function fill(dialog: HTMLDialogElement, line: (key: string) => string) {
  for (const element of dialog.querySelectorAll<HTMLElement>('[data-k]')) {
    element.replaceChildren(
      ...line(element.dataset.k!)
        .split(/(Ko-fi)/)
        .filter(Boolean)
        .map((part) => {
          if (part !== 'Ko-fi') return document.createTextNode(part);
          const name = document.createElement('span');
          name.className = 'kofi-panel-name';
          name.textContent = part;
          return name;
        }),
    );
  }
}

/** The panel, built on its first showing; `fill` writes its lines. */
function build() {
  const dialog = document.createElement('dialog');
  dialog.className = 'kofi-panel';
  dialog.setAttribute('aria-labelledby', 'kofi-panel-text');
  dialog.innerHTML = `<p class="kofi-panel-text" id="kofi-panel-text"><span data-k="kofiFree"></span> <span data-k="kofiCost"></span> <span data-k="kofiAsk"></span> <span data-k="kofiTip"></span></p>
    <div class="kofi-panel-buttons">
      <a class="kofi-panel-kofi" href="${KOFI}" target="_blank" rel="noopener"><svg class="kofi-panel-cup" aria-hidden="true"><use href="#i-kofi" /></svg><span data-k="kofiGo"></span></a>
      <button type="button" class="kofi-panel-play" data-k="kofiPlay"></button>
    </div>`;
  const play = () => {
    dialog.close();
    location.assign(target);
  };
  dialog.querySelector('.kofi-panel-play')!.addEventListener('click', play);
  // Ko-fi opens in its own tab (the link's own default), then this one goes on to the game.
  dialog.querySelector('.kofi-panel-kofi')!.addEventListener('click', () => setTimeout(play, 50));
  // Esc, or a click on the dark around it, plays as well: the visitor asked to play.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    play();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) play();
  });
  document.body.append(dialog);
  return dialog;
}

/** Holds the website's PLAY for the panel when it's due; records every Ko-fi click on the page. */
export function startKofiPanel(line: (key: string) => string) {
  try {
    if (!kofiPage(location.pathname, inDesktopApp()) || typeof HTMLDialogElement === 'undefined') return;
  } catch {
    return;
  }
  // Any Ko-fi link (the bar's mark, the landing's band, the footer, the panel's own) keeps the panel away 7 days.
  const kofiClick = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (link?.href.startsWith(KOFI)) stamp();
  };
  addEventListener('click', kofiClick, true);
  addEventListener('auxclick', kofiClick, true);

  for (const link of document.querySelectorAll<HTMLAnchorElement>(PLAY_LINKS)) {
    link.addEventListener('click', (event) => {
      if (!plainClick(event) || !due()) return;
      try {
        target = link.href;
        panel ??= build();
        // In the page's language now, which may have changed since it was built.
        fill(panel, line);
        panel.showModal();
        event.preventDefault();
        stamp();
        panel.querySelector<HTMLButtonElement>('.kofi-panel-play')!.focus();
      } catch {
        // The link goes on as it is.
      }
    });
  }
  // Back from the game through the browser's history: the page comes back as it was left, panel and all.
  addEventListener('pageshow', (event) => {
    if (event.persisted && panel?.open) panel.close();
  });
}
