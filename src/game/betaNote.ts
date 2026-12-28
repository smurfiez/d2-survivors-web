// The offer of a fresh start (HOR-1053), in place of the first visit's notes (HOR-514's developer note and HOR-718's
// move to the player's own files, gone): once, the first time the main menu shows to a player whose save is from before
// it and holds progress (meta.ts hasProgress), D2's popup says the game has moved on and asks whether to start over. NO
// closes it for good (Save.freshStartOffered); YES asks again, and its START OVER wipes the save (meta.ts startOver) and
// reloads. Enter and Esc take the safe way each time. Never over a run or a ?class= link (it waits for the menu), and
// never for the balance harness, the video and perf tools or other automation (freshStartDue). The front end draws it
// on its canvas (frontend/betaNote.ts); without D2's front end it's plain DOM over the class select
// (showPlainFreshStart). The rest here are the menu's links, and the kept hero's notice (HOR-532).
import type { Save } from './meta.ts';
import { SITE_HOME } from './site.ts';
import './betaNote.css';

/** The offer's words and its confirmation's, here alone, so their wording changes in one place. Korean is ko.json's. */
export const FRESH_START = {
  title: 'A fresh start?',
  text: "The game has evolved a lot since its release. As it's still in beta, the developer encourages a wipe and a fresh start: a new taste of the game as it is now, and feedback based on that. Would you like to start over?",
  yes: 'YES',
  no: 'NO',
} as const;

export const FRESH_START_CONFIRM = {
  title: 'Start over?',
  text: "Every hero, item, gold piece, Charsi's rank and Terror tier is deleted, for good. Your settings stay.",
  yes: 'START OVER',
  no: 'CANCEL',
} as const;

/**
 * START OVER (HOR-1220; SAVES' since HOR-7547, GAME OPTIONS' before), offline only: the same wipe as the offer's (meta.ts startOver), asked twice
 * in the same popup. First what is lost and that SAVES' export keeps a copy, then D2's own "Are you sure?" (its delete
 * character's). Settings are this browser's, not the save's, so they stay.
 */
export const START_OVER = {
  title: 'Start over?',
  text: "Every hero, item, gold piece, Charsi's rank, Terror tier and best time is deleted. To keep a copy, export a save code from SAVES first.",
  yes: 'YES',
  no: 'NO',
} as const;

/**
 * START OVER's question in Hardcore (HOR-3532): its own save alone, and no code to keep a copy in. Its living heroes die
 * first (HOR-3537), and its fallen stay.
 */
export const HARDCORE_START_OVER = {
  title: 'Start over?',
  text: "Every living Hardcore hero dies, with everything worn and carried, and every item, gold piece, Charsi's rank, Terror tier and best time is deleted. Your fallen are remembered, and your Softcore save stays as it is.",
  yes: 'YES',
  no: 'NO',
} as const;

export const START_OVER_CONFIRM = {
  title: 'Are you sure?',
  text: "This can't be undone. Your settings stay.",
  yes: 'START OVER',
  no: 'CANCEL',
} as const;

/** The game's Discord server (HOR-752): a permanent invite, which the main menu's DISCORD opens. */
export const DISCORD_INVITE = 'https://discord.gg/YOUR-INVITE';

/** Opens the Discord invite in a new tab (in the desktop app, the system's browser). */
export function openDiscord() {
  window.open(DISCORD_INVITE, '_blank', 'noopener');
}

/**
 * The game's website, which the main menu's WEBSITE opens (HOR-497): the credits, the legal notice (LEGAL.md) and the
 * project's links live there now, in place of the game's own credits screen. The menu keeps its one-line notice.
 */
export const WEBSITE = SITE_HOME;

/** Opens the website in a new tab (in the desktop app, the system's browser: desktop/main.ts). */
export function openWebsite() {
  window.open(WEBSITE, '_blank', 'noopener');
}

/**
 * The wiki (HOR-8613), beside the game's page: on the website the site's wiki/ in a new tab (the preview's at /next/),
 * in the desktop app its own copy of the wiki, built into it, in a window of its own (desktop/wiki.ts).
 */
export function wikiUrl(page = globalThis.location?.href ?? '') {
  return new URL('../wiki/', page).href;
}

/** Opens the wiki: the main menu's WIKI. */
export function openWiki() {
  window.open(wikiUrl(), '_blank', 'noopener');
}

/**
 * The page is driven by a tool, not a player: a browser under automation (`navigator.webdriver`, which headless Chrome
 * sets, as every harness, video and perf tool runs it: tools/video/browser.ts), or the tools' own knobs in the URL
 * (?god, which every one of them passes, the desktop app's D2S_QUERY too, and the harness's ?carry and ?replay).
 */
export function automated(nav: { webdriver?: boolean } | undefined = globalThis.navigator, search = globalThis.location?.search ?? ''): boolean {
  if (nav?.webdriver === true) return true;
  const params = new URLSearchParams(search);
  return params.has('god') || params.has('carry') || params.has('replay');
}

/**
 * Whether the main menu showing now is the offer's moment. Never since HOR-1409: START OVER (HOR-1220, in SAVES) wipes
 * when the player asks, and an offer nobody asked for only invited a wipe by mistake. A save's freshStartOffered is
 * still read and written, so saves from either side of it load alike.
 */
export function freshStartDue(_save: Save, _auto = automated()): boolean {
  return false;
}

/** The offer is turned down (NO, or CANCEL on its confirmation): marked in `save`, which the caller writes. */
export function freshStartDeclined(save: Save) {
  save.freshStartOffered = true;
}

/**
 * The same popup's other note (HOR-532, difficulty.ts keptNote): the first time Baal's death keeps a hero to start
 * the next difficulty, over Baal's screen, once a save. Whether it's due now; if so it's marked shown in `save`, which
 * the caller writes. Never on a page a tool drives, as the fresh start's offer: the smoke gate and the harness go on past
 * Baal's screen.
 */
export function keptNoteDue(save: Save, auto = automated()): boolean {
  if (save.keptNoted === true || auto) return false;
  save.keptNoted = true;
  return true;
}

/**
 * The offer as plain DOM, for the class select without D2's front end: its popup in CSS (betaNote.css), the title, the
 * paragraph, NO and YES; YES puts the confirmation in its place, CANCEL and START OVER. Keys go to it alone while it's up;
 * Enter or Esc is NO (CANCEL), unless YES (START OVER) has the focus. `no` runs as NO or CANCEL closes it, `yes` on
 * START OVER.
 */
export function showPlainFreshStart({ no, yes }: { no: () => void; yes: () => void }) {
  const root = document.createElement('div');
  root.id = 'beta-note';
  root.className = 'overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  const panel = document.createElement('div');
  panel.className = 'beta-note-panel';
  const title = document.createElement('h2');
  const text = document.createElement('p');
  const yesButton = document.createElement('button');
  const noButton = document.createElement('button');
  noButton.className = 'ok';
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(yesButton, noButton);
  panel.append(title, text, actions);
  root.append(panel);
  let confirming = false;
  const words = (note: typeof FRESH_START | typeof FRESH_START_CONFIRM) => {
    title.textContent = note.title;
    text.textContent = note.text;
    yesButton.textContent = note.yes;
    noButton.textContent = note.no;
    noButton.focus();
  };
  document.body.append(root);
  // Capture phase, ahead of the class select's own keys: Enter mustn't start a run behind it.
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    if (!enter && e.code !== 'Escape') return;
    // Enter presses the focused button here rather than as its click, so it can't press twice.
    e.preventDefault();
    if (enter && e.target === yesButton) yesButton.click();
    else close();
  };
  let closed = false;
  const end = () => {
    closed = true;
    removeEventListener('keydown', keys, true);
    root.remove();
  };
  const close = () => {
    if (closed) return;
    end();
    no();
  };
  yesButton.onclick = () => {
    if (closed) return;
    if (!confirming) {
      confirming = true;
      words(FRESH_START_CONFIRM);
      return;
    }
    end();
    yes();
  };
  noButton.onclick = close;
  addEventListener('keydown', keys, true);
  words(FRESH_START);
}
