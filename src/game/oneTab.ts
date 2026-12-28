// One tab plays at a time (HOR-326). Game keeps the save in memory and writes all of it back (meta.ts writeSave), so
// two tabs of the game undid each other's gold, gear and saved runs, the last to write winning: a tab that had sat at
// the menu since before another banked its gold put the bank back as it was. Merging every field another tab may have
// changed (gold, the stash, each hero's bag, Charsi's stock, saved runs) is more than the problem needs; instead, as D2
// lets a character into one game at a time, the page that plays holds a Web Lock for as long as it's open. Another tab of
// the game waits on D2's plain black with a line in gold until the first is closed, then starts, reading the save as
// that one left it (its pagehide banks the run's gold before the lock lets go). A reload's new page waits a moment for
// its old one to let go before saying anything. Without Web Locks (an old browser) every tab plays, as before.
import { leaveOnPurpose } from './leaveGuard.ts';

/** The lock the playing page holds. */
export const PLAY_LOCK = 'd2-survivors/play';
/** Seconds to wait for the lock before the notice says another tab has it. */
export const NOTICE_DELAY = 0.5;

/** The part of the Web Locks API this needs. */
type Locks = Pick<LockManager, 'request'>;

/**
 * Resolves once this page holds the play lock, which it keeps till it's closed; meanwhile, past NOTICE_DELAY, the notice
 * says the game is open in another tab. At once without Web Locks. True when it holds the lock: Hardcore opens only then
 * (modeSwitch.ts, HOR-3532), as two tabs could each hold her otherwise.
 */
export function holdPlay(locks: Locks | undefined = globalThis.navigator?.locks): Promise<boolean> {
  if (!locks) return Promise.resolve(false);
  return new Promise((resolve) => {
    let notice: HTMLElement | null = null;
    const timer = setTimeout(() => (notice = showNotice()), NOTICE_DELAY * 1000);
    const held = locks.request(PLAY_LOCK, () => {
      clearTimeout(timer);
      notice?.remove();
      resolve(true);
      return new Promise<void>((release) => {
        // A page kept for Back (the back/forward cache) lets go, so another tab can play; shown again, it reloads, as
        // its save may be stale by then, and waits its turn as any new page does.
        addEventListener('pagehide', (e) => e.persisted && release());
        addEventListener('pageshow', (e) => e.persisted && leaveOnPurpose(() => location.reload()));
      });
    });
    // A lock that can't be had (a sandboxed frame) plays without one, as an old browser does.
    held.catch(() => {
      clearTimeout(timer);
      notice?.remove();
      resolve(false);
    });
  });
}

/** D2's plain black with a line in gold, as display.ts's notice: the game is open in another tab. */
function showNotice() {
  const notice = document.createElement('div');
  notice.id = 'other-tab';
  Object.assign(notice.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '1000',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    background: '#000',
    textAlign: 'center',
    fontFamily: 'var(--title-font)',
    color: 'var(--unique)',
    fontSize: 'clamp(20px, 4vw, 30px)',
    userSelect: 'none',
  });
  notice.textContent = 'D2 Survivors is open in another tab';
  document.body.append(notice);
  return notice;
}
