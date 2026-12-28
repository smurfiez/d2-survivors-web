// SAVES: progress carried to another browser, another device or the desktop app by hand (HOR-82, HOR-718). Export shows
// the save as a code to copy and saves it as a file; Import reads a pasted code or a chosen file, compares it with this
// browser's save, and replaces that only once confirmed. A file holds the code as text, so either way in is the same
// strictly checked readSaveCode (meta.ts), and a file is size-capped before it's read. Plain DOM over the offline screen, the
// plain class select or the plain page (ownFiles/plain.ts), so it works with or without game files; nothing leaves
// the browser.
import { wholeNumber } from './numberText.ts';
import { keyLabel } from './config.ts';
import { formatTime } from './hud.ts';
import { noteExported, savesHint } from './keepSave.ts';
import { MAX_CODE_LENGTH, readSaveCode, saveCode, saveSummary, type Save } from './meta.ts';
import { NO_CODES_LINE } from './modeSwitch.ts';
import { hardcore } from './saveMode.ts';
import './saveTransfer.css';

export interface TransferActions {
  /** This browser's save. */
  current(): Save;
  /**
   * Puts `save` in place of this browser's and writes it: false where storage refused it (meta.ts importSave), and SAVES
   * says so rather than "Save imported." (HOR-8266: on a full iPhone's store the import played until the page closed,
   * and every reload went back to the save it had replaced).
   */
  replace(save: Save): boolean | void | 'warlock';
  /** Whether the player is due a reminder to export the save (keepSave.ts, HOR-1255, HOR-2929): SAVES says why. */
  exportDue?(): boolean;
  /**
   * START OVER (HOR-7547: the owner moved it here from GAME OPTIONS, all offline save management in one place): SAVES
   * closes and D2's two questions take it from there (frontend withStartOver). Absent where SAVES has no front end to
   * ask with (the plain class select, the plain page), and never online: an online page has no SAVES.
   */
  startOver?(): void;
}

/** What SAVES says of an import storage refused (HOR-8266): it plays until the page closes, and how to keep it. */
/** What SAVES says of a Replace refused for D2R's Warlock (HOR-4429, meta.ts warlockKept): nothing replaced. */
export const IMPORT_WARLOCK =
  "Your save has Diablo II: Resurrected's Warlock or items, and these game files are from Diablo II without them, so it can't be replaced here. Your save is as it was. Extract your game files from Diablo II: Resurrected to replace it.";

export const IMPORT_REFUSED =
  'This browser would not store the imported save: its storage is full, or turned off. It plays only until this page is closed. Free up space, or allow this site to keep data, then import it again.';

// How long "Copied" shows on the copy button.
const COPIED_MS = 2000;
/** The most a save file may be: a code's most (MAX_CODE_LENGTH) and room for a mail app's line breaks in it (HOR-2987). */
export const MAX_SAVE_FILE_BYTES = 2 * MAX_CODE_LENGTH;

/**
 * A save file's name: the game's, the day's and the minute's, as text anything opens. The day alone gave a second
 * export that day the first one's name, which the browser saved as "(1)" or over it (HOR-1469).
 */
export function saveFileName(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `D2-Survivors-save-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.txt`;
}

/**
 * A save code as its text file, downloaded (in the desktop app, saved where the player picks): SAVES' export, and the
 * hosted version's end page's (ownFiles/plain.ts, HOR-5702). Import reads it back as a pasted code.
 */
export function downloadSaveFile(code: string) {
  const url = URL.createObjectURL(new Blob([`${code}\n`], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = saveFileName();
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export class SaveTransfer {
  private actions: TransferActions;
  private root = div('overlay hidden', 'save-transfer');
  private main = div('transfer-view');
  private confirmView = div('transfer-view hidden');
  /** Hardcore's SAVES: why there's nothing to export or import (HOR-3532). */
  private hardcoreView = div('transfer-view hidden');
  private summary = tag('p', 'summary');
  /** The reminder to export the save (HOR-1255, HOR-2929), shown while it's due. */
  private keepHint = tag('p', 'warning keep-save hidden', savesHint());
  private exportBox = textBox('Making the code…');
  private copyButton = button('Copy code', () => void this.copy());
  private downloadButton = button('Save as a file', () => this.download());
  private importBox = textBox('Paste a save code here');
  private message = tag('p', 'message');
  private importButton = button('Import', () => void this.import(this.importBox.value));
  private fileInput = document.createElement('input');
  private fileButton = button('Open a save file', () => this.fileInput.click());
  private compare = document.createElement('table');
  /** A newer build's code (HOR-3572): what this one may leave behind, said before Replace. */
  private newerNote = tag('p', 'warning');
  private code = '';
  /** The save read from a pasted code, waiting on Replace. */
  private pending: Save | null = null;
  /** Bumped on every open and replace, so a code made for an older save never shows. */
  private version = 0;
  private copiedTimer = 0;
  private onClose: (() => void) | null = null;
  private keys = (e: KeyboardEvent) => this.key(e);

  constructor(actions: TransferActions) {
    this.actions = actions;
    this.exportBox.readOnly = true;
    // One tap or click takes the whole code, for copying by hand where the clipboard is off limits.
    this.exportBox.onfocus = () => this.exportBox.select();
    this.fileInput.type = 'file';
    this.fileInput.accept = '.txt,text/plain';
    this.fileInput.hidden = true;
    this.fileInput.onchange = () => void this.importFile();
    this.newerNote.classList.add('hidden');
    this.main.append(
      tag('h2', '', 'Saves'),
      tag('p', 'hint', "Keep your gold, Charsi's upgrades and gear, or carry them to the desktop app, another browser or another device."),
      tag('h3', '', 'Export'),
      this.keepHint,
      this.summary,
      this.exportBox,
      actionRow(this.copyButton, this.downloadButton),
      tag('h3', '', 'Import'),
      tag('p', 'hint', "A save file or code from the desktop app or another browser replaces this browser's save."),
      this.importBox,
      this.message,
      actionRow(this.fileButton, this.importButton),
      ...this.startOverPart(),
      actionRow(button(keyLabel('Close', 'Esc'), () => this.close())),
    );
    this.confirmView.append(
      tag('h2', '', 'Replace Your Save?'),
      this.compare,
      this.newerNote,
      tag('p', 'warning', "This browser's gold, upgrades and gear give way to the code's. Export them first to keep a copy."),
      actionRow(button('Replace', () => this.replace()), button(keyLabel('Cancel', 'Esc'), () => this.showMain())),
    );
    // Hardcore's SAVES (HOR-3532): no export, no import, only why.
    this.hardcoreView.append(
      tag('h2', '', 'Saves'),
      tag('p', 'hint', NO_CODES_LINE),
      ...this.startOverPart(),
      actionRow(button(keyLabel('Close', 'Esc'), () => this.close())),
    );
    this.root.append(this.main, this.confirmView, this.hardcoreView, this.fileInput);
    document.body.append(this.root);
  }

  /**
   * Opens on Export with this browser's save; `onClose` runs once it's closed. In Hardcore it says only that its saves
   * stay where they're played (HOR-3532): SAVES is Softcore's alone, and no code is made of Hardcore's.
   */
  open(onClose?: () => void) {
    this.onClose = onClose ?? null;
    if (hardcore()) {
      this.main.classList.add('hidden');
      this.confirmView.classList.add('hidden');
      this.hardcoreView.classList.remove('hidden');
      this.root.classList.remove('hidden');
      addEventListener('keydown', this.keys, true);
      return;
    }
    this.importBox.value = '';
    this.setMessage('', '');
    this.showMain();
    this.refreshExport();
    this.keepHint.classList.toggle('hidden', !this.actions.exportDue?.());
    this.root.classList.remove('hidden');
    // Capture phase, ahead of every screen's own keys: typing M mustn't mute the game, nor Enter start a run behind it.
    addEventListener('keydown', this.keys, true);
  }

  /**
   * START OVER under Import (HOR-7547), in each mode's SAVES: Hardcore's wipes its own save alone and buries its living
   * heroes first, as its questions say. SAVES closes before they ask.
   */
  private startOverPart(): HTMLElement[] {
    const startOver = this.actions.startOver;
    if (!startOver) return [];
    return [
      tag('h3', '', 'Start over'),
      tag('p', 'hint', 'Wipes your progress for good'),
      actionRow(
        button('Start over', () => {
          this.close();
          startOver();
        }),
      ),
    ];
  }

  close() {
    this.root.classList.add('hidden');
    removeEventListener('keydown', this.keys, true);
    this.pending = null;
    const onClose = this.onClose;
    this.onClose = null;
    onClose?.();
  }

  private key(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.code === 'Escape') {
      e.preventDefault();
      if (this.pending) this.showMain();
      else this.close();
    } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && e.target === this.importBox) {
      e.preventDefault();
      void this.import(this.importBox.value);
    }
  }

  private refreshExport() {
    const version = ++this.version;
    const save = this.actions.current();
    this.summary.textContent = describe(save);
    this.code = '';
    this.exportBox.value = '';
    this.copyButton.disabled = true;
    this.downloadButton.disabled = true;
    saveCode(save).then(
      (code) => {
        if (version !== this.version) return;
        this.code = code;
        this.exportBox.value = code;
        this.copyButton.disabled = false;
        this.downloadButton.disabled = false;
      },
      () => {
        if (version === this.version) this.exportBox.placeholder = "This browser can't make a save code.";
      },
    );
  }

  private async copy() {
    if (!this.code) return;
    try {
      await navigator.clipboard.writeText(this.code);
    } catch {
      // No clipboard access (an http page, or permission refused): the old way, from the selected box.
      this.exportBox.focus();
      this.exportBox.select();
      if (!document.execCommand('copy')) {
        this.copyButton.textContent = 'Select the code and copy it';
        return;
      }
    }
    noteExported(this.actions.current());
    this.copyButton.textContent = 'Copied';
    clearTimeout(this.copiedTimer);
    this.copiedTimer = window.setTimeout(() => (this.copyButton.textContent = 'Copy code'), COPIED_MS);
  }

  /** The code as a text file, downloaded (in the desktop app, saved where the player picks). */
  private download() {
    if (!this.code) return;
    downloadSaveFile(this.code);
    noteExported(this.actions.current());
  }

  /** The chosen file's code, read only if it's small enough to be one, then imported as a pasted one is. */
  private async importFile() {
    const file = this.fileInput.files?.[0];
    // Cleared, so choosing the same file again is a change too.
    this.fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_SAVE_FILE_BYTES) return this.setMessage("That file is too big to be a save.", 'error');
    let text: string;
    try {
      text = await file.text();
    } catch {
      return this.setMessage("That file couldn't be read.", 'error');
    }
    await this.import(text);
  }

  private async import(code: string) {
    if (this.importButton.disabled) return;
    this.importButton.disabled = true;
    this.fileButton.disabled = true;
    this.setMessage('', '');
    const read = await readSaveCode(code);
    this.importButton.disabled = false;
    this.fileButton.disabled = false;
    if (this.root.classList.contains('hidden')) return;
    if ('error' in read) return this.setMessage(read.error, 'error');
    this.pending = read.save;
    this.newerNote.textContent = read.newer ? newerNote(read.newer) : '';
    this.newerNote.classList.toggle('hidden', !read.newer);
    this.compare.replaceChildren(
      row('th', ['', 'Gold', 'Upgrades', 'Items', 'Best time']),
      row('td', ['This browser', ...cells(this.actions.current())]),
      row('td', ['The code', ...cells(read.save)]),
    );
    this.main.classList.add('hidden');
    this.confirmView.classList.remove('hidden');
  }

  private replace() {
    if (!this.pending) return;
    const answer = this.actions.replace(this.pending);
    this.importBox.value = '';
    this.showMain();
    this.refreshExport();
    if (answer === 'warlock') this.setMessage(IMPORT_WARLOCK, 'error');
    else if (answer !== false) this.setMessage('Save imported.', 'done');
    else this.setMessage(IMPORT_REFUSED, 'error');
  }

  private showMain() {
    this.pending = null;
    this.confirmView.classList.add('hidden');
    this.main.classList.remove('hidden');
  }

  private setMessage(text: string, kind: '' | 'error' | 'done') {
    this.message.textContent = text;
    this.message.className = kind ? `message ${kind}` : 'message';
  }
}

/**
 * What Replace says of a newer build's code (HOR-3572): this build reads what it knows of it and leaves out the rest,
 * which goes when the save goes back.
 */
function newerNote(build: string) {
  return location.protocol === 'app:'
    ? `This code comes from build ${build}, newer than this app. Update the app first: what this build doesn't know is left out.`
    : `This code comes from build ${build}, newer than this page. Reload the page first: what this build doesn't know is left out.`;
}

/** "1240 gold · 7 upgrades · 23 items · best 24:10" */
function describe(save: Save) {
  const s = saveSummary(save);
  const best = s.bestTime > 0 ? `best ${formatTime(s.bestTime)}` : 'no best time';
  return [`${wholeNumber(s.gold)} gold`, plural(s.upgrades, 'upgrade'), plural(s.gear, 'item'), best].join(' · ');
}

/** The comparison's row for a save, under Gold, Upgrades, Items and Best time. */
function cells(save: Save) {
  const s = saveSummary(save);
  return [String(s.gold), String(s.upgrades), String(s.gear), s.bestTime > 0 ? formatTime(s.bestTime) : '-'];
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function row(cell: 'th' | 'td', texts: string[]) {
  const tr = document.createElement('tr');
  tr.append(...texts.map((text) => tag(cell, '', text)));
  return tr;
}

function actionRow(...buttons: HTMLButtonElement[]) {
  const node = div('actions');
  node.append(...buttons);
  return node;
}

function button(label: string, onClick: () => void) {
  const node = document.createElement('button');
  node.textContent = label;
  node.onclick = onClick;
  return node;
}

function textBox(placeholder: string) {
  const box = document.createElement('textarea');
  box.placeholder = placeholder;
  box.spellcheck = false;
  box.autocomplete = 'off';
  box.rows = 4;
  return box;
}

function div(className: string, id?: string) {
  const node = document.createElement('div');
  node.className = className;
  if (id) node.id = id;
  return node;
}

function tag(name: string, className: string, text = '') {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
