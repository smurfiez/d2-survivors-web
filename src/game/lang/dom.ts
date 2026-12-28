// The HTML's text in the game's language (HOR-404): every text node and title the page has or gets, as it gets it.
// The canvases' text goes through the bitmap fonts instead (ui.ts BitmapFont).
import { tr } from './index.ts';

/** What isn't the game's words: what the player types or pastes (a save code), and code. */
const SKIP = 'script,style,textarea,input,code,pre,canvas,[data-no-translate]';
/**
 * A text box: what's typed or pasted in it is the player's, but its placeholder, title and label are the game's words
 * (HOR-1081: the SAVES window's "Paste a save code here").
 */
const TEXT_BOX = 'textarea,input';
const ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt'];

/** The text each node was last given here, so the change it makes isn't taken for a new one. */
const given = new WeakMap<Node, string>();

export function translateNode(node: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP)) return;
    const text = node.nodeValue ?? '';
    if (given.get(node) === text) return;
    const translated = tr(text);
    given.set(node, translated);
    if (translated !== text) node.nodeValue = translated;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as Element;
  const box = element.matches(TEXT_BOX) && !element.closest('[data-no-translate]');
  if (element.matches(SKIP) && !box) return;
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name);
    if (!value) continue;
    const translated = tr(value);
    if (translated !== value) element.setAttribute(name, translated);
  }
  // Never a text box's value or what it holds.
  if (box) return;
  for (const child of element.childNodes) translateNode(child);
}

/** Translates the page now and whatever it shows from now on. */
export function translatePage() {
  const start = () => {
    translateNode(document.body);
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') record.addedNodes.forEach(translateNode);
        else translateNode(record.target);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
