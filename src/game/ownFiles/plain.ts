// The game's page when it can't play (HOR-718, HOR-497, HOR-5702): the website serves none of Diablo II's files, so a
// browser without the player's own says so here, in plain DOM, with nothing of Blizzard's on it. Our own icon,
// Metamorphous (SIL OFL, as the setup screen) and D2's colours. No way into the game from it: only to the setup, which
// brings the player's own files in, or to the desktop app.
//   - 'ended': the hosted version is no longer available (the cut-off, gate.ts): USE MY OWN FILES… (the setup) where
//     this browser can bring them in, else why not (a phone, a browser that can't); the desktop app; and Softcore's
//     save to download as a file or copy as a code, the same code SAVES exports (endedSave.ts). Hardcore's save is
//     never exported (the owner's line, HOR-3532): the page says it stays where it's played. Nothing here writes a save.
//   - 'saves': SAVES alone, opened from the setup screen (setup.html's SAVES, ?saves), which it goes back to.
import { FOOTER } from '../frontend/screens.ts';
import { noteExported } from '../keepSave.ts';
import type { Save } from '../meta.ts';
import { NO_CODES_LINE } from '../modeSwitch.ts';
import { downloadSaveFile } from '../saveTransfer.ts';
import { endedExport, savesHeld } from './endedSave.ts';
import { DOWNLOAD_PAGE, movedNoticeShown } from './moved.ts';
import './plain.css';

export type PlainKind = 'ended' | 'saves';

/** What this browser can do about the player's own files: bring them in, or why not (gate.ts). */
export type Reach = 'import' | 'phone' | 'browser';

/** The page's words, here alone; Korean is ko.json's. */
export const PLAIN = {
  ended: 'The hosted version is no longer available',
  import: 'D2 Survivors now plays from your own Diablo II or Diablo II: Resurrected files, in this browser or in the desktop app.',
  phone: 'Play on a computer: here on the website, or in the desktop app.',
  browser: "This browser can't read a Diablo II install. Play in a recent Chrome, Edge, Firefox or Safari, or in the desktop app.",
  save: 'Your Softcore heroes are safe in this browser. Download your save to import it in the desktop app or another browser.',
  saves: 'Your heroes stay in this browser, with or without game files. Export them to keep a copy, or to carry them to the desktop app or another browser.',
} as const;

// How long "COPIED" shows on the copy stone, as SAVES' does.
const COPIED_MS = 2000;

/**
 * Shows the page over the empty game page; `saves` opens SAVES over it (and, given `closed`, says when it closes).
 * Returns the page's root.
 */
export function showPlainPage(kind: PlainKind, reach: Reach, saves: (closed?: () => void) => void) {
  const root = document.createElement('div');
  root.id = 'own-files-plain';
  root.className = `overlay ${kind}`;
  const panel = document.createElement('main');
  panel.className = 'plain-panel';
  const icon = document.createElement('img');
  icon.className = 'icon';
  // The site's icon, beside the game's folder (play/index.html's own link to it).
  icon.src = new URL('../icon-512.png', document.baseURI).href;
  icon.alt = '';
  panel.append(icon, tag('h1', '', 'D2 SURVIVORS'), tag('div', 'rule'));
  const footer = tag('p', 'footer', FOOTER);

  if (kind === 'saves') {
    const back = () => location.assign(new URL('setup.html', document.baseURI));
    const savesButton = stone('SAVES', () => {
      savesButton.blur();
      saves(back);
    });
    panel.append(tag('h2', '', 'SAVES'), tag('p', '', PLAIN.saves), actions(savesButton, stone('BACK', back)));
    root.append(panel, footer);
    document.body.append(root);
    savesButton.focus();
    // From the setup screen, SAVES is the whole errand: open at once.
    saves(back);
    return root;
  }

  panel.append(tag('h2', '', PLAIN.ended), tag('p', '', PLAIN[reach]));
  const desktop = document.createElement('a');
  desktop.className = 'stone';
  desktop.href = DOWNLOAD_PAGE;
  desktop.textContent = 'GET THE DESKTOP APP';
  // The setup brings the player's own files in: the one way on to the game from here. A ?hosted= the page was opened
  // with goes along, so a test of the cut-off (site.ts) sees the setup's cut-off too.
  const hosted = new URLSearchParams(location.search).get('hosted');
  const setup = new URL(`setup.html${hosted ? `?hosted=${encodeURIComponent(hosted)}` : ''}`, document.baseURI);
  const own = reach === 'import' ? stone('USE MY OWN FILES…', () => location.assign(setup)) : null;
  panel.append(actions(...(own ? [own] : []), desktop));
  const held = savesHeld();
  if (held.softcore || held.hardcore) panel.append(tag('div', 'rule'), savePart(held.softcore, held.hardcore));
  root.append(panel, footer);
  document.body.append(root);
  (own ?? desktop).focus();
  // This page says what the setup's one-time notice would (moved.ts): the setup opens on its own first page.
  movedNoticeShown();
  return root;
}

/** The save's part: Softcore's to download or copy (when it's held), and Hardcore's line (when that's held). */
function savePart(softcore: boolean, hardcore: boolean) {
  const part = tag('section', 'save');
  if (softcore) {
    const message = tag('p', 'message');
    message.hidden = true;
    // The code to copy by hand where the clipboard is off limits; a text box, so it's never translated.
    const box = document.createElement('textarea');
    box.readOnly = true;
    box.rows = 3;
    box.hidden = true;
    box.onfocus = () => box.select();
    let made: { save: Save; code: string } | null = null;
    let copiedTimer = 0;
    const download = stone('DOWNLOAD MY SAVE', () => {
      if (!made) return;
      downloadSaveFile(made.code);
      noteExported(made.save);
    });
    const copy = stone('COPY AS A CODE', () => void copyCode());
    const copyCode = async () => {
      if (!made) return;
      try {
        await navigator.clipboard.writeText(made.code);
      } catch {
        // No clipboard access (an http page, or permission refused): the code shown, selected, to copy by hand.
        box.value = made.code;
        box.hidden = false;
        box.focus();
        box.select();
        if (!document.execCommand('copy')) {
          copy.textContent = 'Select the code and copy it';
          return;
        }
      }
      noteExported(made.save);
      copy.textContent = 'COPIED';
      clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => (copy.textContent = 'COPY AS A CODE'), COPIED_MS);
    };
    download.disabled = true;
    copy.disabled = true;
    const failed = () => {
      message.textContent = "This browser can't make a save code.";
      message.hidden = false;
    };
    endedExport().then((result) => {
      made = result;
      download.disabled = copy.disabled = !result;
      if (!result) failed();
    }, failed);
    part.append(tag('p', '', PLAIN.save), actions(download, copy), message, box);
  }
  if (hardcore) part.append(tag('p', 'dim', NO_CODES_LINE));
  return part;
}

function stone(label: string, onClick: () => void) {
  const node = document.createElement('button');
  node.className = 'stone';
  node.textContent = label;
  node.onclick = onClick;
  return node;
}

function actions(...stones: HTMLElement[]) {
  const node = tag('div', 'actions');
  node.append(...stones);
  return node;
}

function tag(name: string, className: string, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
