// A throw while the game boots (HOR-1253): main.ts's awaits had no catch, so a module or the Game constructor that threw
// left the title up with buttons waiting on a game that never came, and nothing said why. The boot's failure is noted
// in the diagnostics and covers the page in D2's plain black, as the display-lost notice does (display.ts), with RELOAD
// and COPY DIAGNOSTICS: there's no Options to copy them from before the game is up.
import { copyDiagnostics, noteError } from './diagnostics.ts';

/** The notice's words. */
export const BOOT_TITLE = 'The game could not start';
export const BOOT_HINT = 'Reload to try again. If it happens again, copy the diagnostics and send them on Discord.';

let shown = false;

/** Notes `error` as the boot's and shows the notice, once. */
export function showBootFailure(error: unknown) {
  noteError('boot', error);
  if (shown) return;
  shown = true;
  const notice = document.createElement('div');
  notice.id = 'boot-failed';
  Object.assign(notice.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '1000',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '14px',
    padding: '16px',
    background: '#000',
    textAlign: 'center',
    fontFamily: 'var(--title-font)',
  });
  const title = document.createElement('div');
  title.textContent = BOOT_TITLE;
  Object.assign(title.style, { color: 'var(--unique)', fontSize: 'clamp(20px, 4vw, 30px)' });
  const hint = document.createElement('div');
  hint.textContent = BOOT_HINT;
  Object.assign(hint.style, { color: 'rgb(208 194 125)', fontSize: '15px', maxWidth: '520px' });
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' });
  const reload = button('RELOAD', () => location.reload());
  const copy = button('COPY DIAGNOSTICS', () => {
    void copyDiagnostics().then((ok) => (copy.textContent = ok ? 'COPIED' : 'COPY FAILED'));
  });
  row.append(reload, copy);
  notice.append(title, hint, row);
  document.body.append(notice);
}

function button(label: string, action: () => void) {
  const element = document.createElement('button');
  element.type = 'button';
  element.textContent = label;
  Object.assign(element.style, {
    font: 'inherit',
    fontSize: '15px',
    padding: '8px 16px',
    color: 'rgb(208 194 125)',
    background: '#111',
    border: '1px solid rgb(120 104 60)',
    cursor: 'pointer',
  });
  element.addEventListener('click', action);
  return element;
}

/** For tests: the page as it opened. */
export function resetBootFailure() {
  shown = false;
  document.getElementById('boot-failed')?.remove();
}
