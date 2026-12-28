// What the screens tell the player to press (HOR-511), on the pad while it's the one in use and on the keys again once
// the keyboard or mouse is: the keys' names in the game's hints ("Return to game (Esc)", "New Run (Enter)") become the
// pad's buttons, and a strip of the pad's buttons, drawn here as simple glyphs (D2R's own aren't in the player's D2 files),
// says what each does on the screen up. Pure but for the strip and the page's text, so tests read padText().
import { buttonName, BUTTON, type PadFamily } from './gamepad.ts';
import { tr } from './lang/index.ts';

export type InputMode = 'keys' | 'pad';

let mode: InputMode = 'keys';
let family: PadFamily = 'xbox';
const listeners = new Set<() => void>();

export function inputMode() {
  return mode;
}

export function padFamilyNow() {
  return family;
}

/** The pad or the keys, and whose pad: the page's prompts follow at once. */
export function setInputMode(next: InputMode, nextFamily: PadFamily = family) {
  if (next === mode && nextFamily === family) return;
  mode = next;
  family = nextFamily;
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('pad-mode', mode === 'pad');
    relabelPage();
  }
  for (const listener of listeners) listener();
}

export function onInputMode(listener: () => void) {
  listeners.add(listener);
}

/** A button's name as the hints print it, in the game's language. */
export function shownButton(button: number, f: PadFamily = family) {
  return tr(buttonName(button, f));
}

/**
 * The hints' keys as the pad's buttons, in text already in the game's language: Esc is the back button (B, Circle),
 * Enter the confirm (A, Cross). The keys' names are the same in English and Korean, so one pass serves both. `on`,
 * a button for the one key a hint names in its brackets (the level-up's "Reroll (R)"), where the screen says which.
 */
export function padText(text: string, f: PadFamily = family, on?: number) {
  let out = text;
  if (on !== undefined) out = out.replace(/\(([^()]{1,5})\)(?![^]*\([^()]{1,5}\))/, `(${shownButton(on, f)})`);
  return out
    .replace(/\(Esc\)/g, `(${shownButton(BUTTON.east, f)})`)
    .replace(/\(Enter\)/g, `(${shownButton(BUTTON.south, f)})`)
    .replace(/\bEsc(?=:| to )/g, shownButton(BUTTON.east, f))
    .replace(/\bEnter(?=:| to )/g, shownButton(BUTTON.south, f))
    .replace(/\bT(?=: (Charsi|찰시))/g, shownButton(BUTTON.west, f));
}

/** Text drawn on a canvas (ui.ts BitmapFont): the pad's version while the pad is in use. */
export function promptText(text: string) {
  return mode === 'pad' ? padText(text) : text;
}

/** What canvas text caches key on besides the text: the pad's family while it's in use. */
export function promptKey() {
  return mode === 'pad' ? family : '';
}

// ——— The page's text ———

/** Each text node's text as the game wrote it, for the keys' version when the keyboard comes back. */
const written = new WeakMap<Text, string>();
/** What this file last made each node's text, so its own change isn't taken for the game's. */
const made = new WeakMap<Text, string>();
let watching = false;

/** The button a node's hint names, from its element's data-pad-key (the level-up's Reroll, Skip and Banish). */
function keyButton(node: Text) {
  const key = node.parentElement?.closest<HTMLElement>('[data-pad-key]')?.dataset.padKey;
  return key === undefined ? undefined : Number(key);
}

function relabel(node: Text) {
  const text = node.nodeValue ?? '';
  if (made.get(node) !== text) written.set(node, text);
  const source = written.get(node) ?? text;
  const shown = mode === 'pad' ? padText(source, family, keyButton(node)) : source;
  made.set(node, shown);
  if (shown !== text) node.nodeValue = shown;
}

function relabelUnder(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return relabel(root as Text);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) relabel(node as Text);
}

/** Every hint on the page in the mode's names, and from now on what the page shows next. */
function relabelPage() {
  if (!document.body) return;
  relabelUnder(document.body);
  if (watching) return;
  watching = true;
  new MutationObserver((records) => {
    if (mode !== 'pad') return;
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(relabelUnder);
      else if (record.target.nodeType === Node.TEXT_NODE) relabel(record.target as Text);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
}

// ——— The strip of buttons ———

/** One prompt: a button and what it does on this screen. */
export type Prompt = [button: number, label: string];

const XBOX_COLORS = ['#5cb030', '#d8382c', '#2f6fd0', '#e8b818'];
const PS_COLORS = ['#7aa8e8', '#e86870', '#d890d0', '#40c0a0'];

/** A button drawn small: a face button's disc, a shoulder's tab, the D-pad's cross, Start and View's pill. */
export function glyph(button: number, f: PadFamily = family): string {
  const face = button <= BUTTON.north;
  if (face && f === 'playstation') {
    const c = PS_COLORS[button];
    const shape = [
      `<path d="M7 7l8 8M15 7l-8 8" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`,
      `<circle cx="11" cy="11" r="4.6" fill="none" stroke="${c}" stroke-width="2"/>`,
      `<rect x="6.6" y="6.6" width="8.8" height="8.8" fill="none" stroke="${c}" stroke-width="2"/>`,
      `<path d="M11 5.8l5.2 9H5.8z" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>`,
    ][button];
    return `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#1c1c22" stroke="#555"/>${shape}</svg>`;
  }
  if (face) {
    const letter = buttonName(button, f);
    const c = f === 'xbox' ? XBOX_COLORS[button] : '#ddd';
    return `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#1c1c22" stroke="${c}" stroke-width="1.5"/><text x="11" y="15.5" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="12" fill="${c}">${letter}</text></svg>`;
  }
  if (button >= BUTTON.up) {
    const arm = { [BUTTON.up]: 'M9 2h4v6H9z', [BUTTON.down]: 'M9 14h4v6H9z', [BUTTON.left]: 'M2 9h6v4H2z', [BUTTON.right]: 'M14 9h6v4h-6z' }[button];
    return `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><path d="M9 2h4v7h7v4h-7v7H9v-7H2V9h7z" fill="#2a2a30" stroke="#777"/><path d="${arm}" fill="#e8d8a0"/></svg>`;
  }
  const label = shortName(button, f);
  const width = Math.max(26, 8 + label.length * 7);
  return `<svg viewBox="0 0 ${width} 22" width="${width}" height="22" aria-hidden="true"><rect x="0.5" y="3.5" width="${width - 1}" height="15" rx="${button >= BUTTON.select ? 7.5 : 3}" fill="#1c1c22" stroke="#888"/><text x="${width / 2}" y="15" text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold" font-size="10" fill="#ddd">${label}</text></svg>`;
}

/** A shoulder's or Start's few letters for its glyph. */
function shortName(button: number, f: PadFamily) {
  if (button === BUTTON.select) return f === 'playstation' ? '▭' : f === 'switch' ? '−' : '⧉';
  if (button === BUTTON.start) return f === 'switch' ? '+' : '≡';
  return buttonName(button, f);
}

let strip: HTMLElement | null = null;
let shownKey = '';

/**
 * The strip of prompts for the screen up, or none: drawn while the pad is in use, gone with the keys. At the top of
 * the screen, the foot in portrait (style.css); `layer` names the screen's element (data-layer), so the level-up's
 * strip moves off its title (HOR-1079).
 */
export function showPrompts(prompts: Prompt[] | null, layer = '') {
  const list = mode === 'pad' ? prompts : null;
  const key = list ? `${family}|${layer}|${list.map(([b, l]) => `${b}:${l}`).join('|')}` : '';
  if (key === shownKey) return;
  shownKey = key;
  strip ??= Object.assign(document.createElement('div'), { id: 'pad-prompts' });
  if (!strip.isConnected) document.body.append(strip);
  strip.classList.toggle('hidden', !list);
  strip.dataset.layer = list ? layer : '';
  strip.replaceChildren(
    ...(list ?? []).map(([button, label]) => {
      const item = document.createElement('span');
      item.className = 'pad-prompt';
      const art = document.createElement('span');
      art.className = 'pad-glyph';
      art.innerHTML = glyph(button);
      const text = document.createElement('span');
      text.textContent = label;
      item.append(art, text);
      return item;
    }),
  );
}
