// Tools of the Trade's pick (HOR-8111): the screen a wave's end pauses the run on, laid out as the level-up's (the owner,
// 26 Nov, HOR-8682: "more in line with the game ... like choosing a skill when leveling"). In D2's 800×600 frame as the
// level-up screen is (style.css .d2ui .frame): on the left, its title in D2's font42 ("Wave 2 of 7"), what this wave's
// pick is, the four cards as the level-up's (the key, a base's inventory art or an empty icon's room as an attribute
// card has, the card's lines in D2's font16: its tier's word, the line in its tier's colour, its handicap in red, what
// raising it costs), and under them D2's panel buttons as Reroll, Skip and Banish are: Reroll (a Charged Essence of
// Hatred: the three dealt again), Face The Smith (leaves for the final fight), Raise (as Banish: pressed, the next card
// picked goes a tier up, for 1, 2 or 3 Festering Essences of Destruction by its tier). On the right, where the
// level-up has the skill tree, the item so far as D2's box shows a crafted one, and under it the lines it has closed
// (HOR-8999). 1-3 pick a card, R rerolls, F faces The Smith, E raises. Plain DOM over the run (craftView.css); Game.ts
// passes its buttons through the command door, so a replay presses them again.
import type { ItemIcon } from './itemArt.ts';
import { keyLabel, TOUCH } from './config.ts';
import { isPortrait } from './portrait.ts';
import { tr } from './lang/index.ts';
import type { FontName, TextColor } from './ui.ts';
import './craftView.css';

/** A line in D2's bitmap font (hud.ts d2Printer), or null without D2's interface: then plain text in its colour. */
export type CraftPrinter = (text: string, font: FontName, color: TextColor | null, maxWidth?: number) => HTMLElement;

/** A line of words in a colour. */
export interface CraftLineView {
  text: string;
  color: TextColor;
}

/** One card as the screen draws it. */
export interface CraftCardView {
  /** Its tier's word and colour: Normal, Magic, Rare, Unique, as D2's item qualities; a base's card says "Base". */
  tier: string;
  tone: 'normal' | 'magic' | 'rare' | 'unique';
  /** The card's lines: a base's name and its D2 box lines, or the line's words in its tier's colour. */
  lines: CraftLineView[];
  /** Its inventory art (a base's), or null: the icon's room left empty, as an attribute card's on the level-up. */
  icon: ItemIcon | null;
  /** Its handicap's words, or null (the base's card has none). */
  handicap: string | null;
  /** Raise can take it a tier up (not past Unique). */
  raise: boolean;
  /** What Raise costs from its tier, in Festering Essences of Destruction (craft.ts raiseCost). */
  cost: number;
}

export interface CraftPickView {
  /** The wave, as the level-up's title: "Wave 2 of 7". */
  title: string;
  /** What this wave's pick is: "Pick a line for your item", "Pick the item's base". */
  subtitle: string;
  /** The item so far: its name, its base, its lines and what comes next, each in its colour (none on the base's pick). */
  item: CraftLineView[];
  /** The handicaps taken so far, each pick's words: listed in red under the item's box, never in it (HOR-8805). */
  handicaps: string[];
  /**
   * The lines the item's lines have closed, each as its Unique card says it (craft.ts closedLines): one grey line under
   * the item's box, out of it (HOR-8999: players rerolled for a line that could no longer come).
   */
  closed?: string[];
  cards: CraftCardView[];
  hatred: number;
  destruction: number;
  /** Reroll and Face The Smith, as the craft allows them. */
  reroll: boolean;
  leave: boolean;
}

/** The screen's buttons: Game.ts's, through the command door. */
export interface CraftPickActions {
  pick(index: number): void;
  reroll(): void;
  raise(index: number): void;
  leave(): void;
}

/** What a line's pick reminds of on the right, over the handicaps taken (none on the base's pick: a base brings none). */
export const CRAFT_HANDICAP_HINT = "Each line's red handicap lasts until the run ends";
/** What each button spends, under them (HOR-8682: the screen never named the essences). */
export const CRAFT_SPEND_HINT = 'Reroll spends Charged Essences, Raise Festering Essences';
/** Raise's hint while it's pressed, as Banish's on the level-up. */
export const CRAFT_RAISE_HINT = 'Pick a card to raise it a tier';

/** The colour of a tier's word and line. */
export const TONE_COLOR: Record<CraftCardView['tone'], TextColor> = { normal: 'white', magic: 'blue', rare: 'yellow', unique: 'gold' };

/** A card's lines wrap at this many of D2's pixels: the level-up column's 372 less the key, the icon and the padding. */
const CARD_TEXT = 280;
/** The column's own lines, and the item box's on the right. */
const COLUMN_TEXT = 360;

/** The side's top in D2's frame (craftView.css .craft-side): under the run's rows at the top right (area, act, kills, gold). */
export const SIDE_TOP = 130;
/** The lowest the side's foot goes, in the frame's pixels: its 600 less a margin. */
const SIDE_FOOT = 600 - 8;

/**
 * Where the side stands in the frame (HOR-9272): under the run's rows at the top right, whose bottom the HUD measures
 * (d2hud.ts runRows, --info-bottom, in the HUD's pixels, drawn `uiTall` higher in a window taller than 4:3). A Terror
 * tier's affixes and DETAILED's damage a second reach well past SIDE_TOP, and the item's opaque box covered them. Never
 * higher than SIDE_TOP, and never so low its foot leaves the frame: a box too tall for the room left keeps its lines.
 */
export function craftSideTop(infoBottom: number, uiTall: number, height: number) {
  const under = Math.ceil(infoBottom - uiTall) + 8;
  return Math.max(SIDE_TOP, Math.min(under, SIDE_FOOT - height));
}

/** A card's line saying what raising it costs, in Festering Essences of Destruction, named (HOR-8682). */
export const raiseCostLine = (cost: number) => (cost === 1 ? tr('Raise costs 1 Festering Essence') : tr(`Raise costs ${cost} Festering Essences`));

/**
 * The line under the item's box naming the lines that can't come any more (HOR-8999), each once and none the box
 * already shows, or null when none is closed.
 */
export function closedLine(closed: readonly string[], item: readonly string[] = []): string | null {
  const words = [...new Set(closed)].filter((w) => !item.includes(w));
  return words.length ? `Can't come any more: ${words.join(' · ')}` : null;
}

/** The pick's screen, made once and shown over the run at each wave's end. */
export class CraftPicks {
  private root: HTMLDivElement | null = null;
  private onKey: ((e: KeyboardEvent) => void) | null = null;

  /** Whether it shows. */
  get open() {
    return !!this.root;
  }

  show(view: CraftPickView, actions: CraftPickActions, print: CraftPrinter | null = null) {
    this.hide();
    const text = (words: string, font: FontName, color: TextColor | null, width?: number) =>
      print ? print(words, font, color, width) : el('span', `craft-text ${font} tone-${color ?? 'gold'}`, words);
    const root = el('div', print ? 'craft-pick d2' : 'craft-pick');
    // Its id names it to the pad's prompt strip, which goes over the item's side, off the title (craftView.css, HOR-9269).
    root.id = 'craft-pick';
    const frame = el('div', 'craft-frame');
    const choose = el('div', 'craft-choose');
    // The level-up's title in D2's font42 in its own gold (d2hud.ts buildLevelUp), and under it what the pick is.
    choose.append(row('craft-title', text(tr(view.title), 'font42', null, COLUMN_TEXT)), row('craft-subtitle', text(tr(view.subtitle), 'font16', 'white', COLUMN_TEXT)));
    const hint = row('craft-hint', text(tr(CRAFT_RAISE_HINT), 'font16', 'gold', COLUMN_TEXT));
    choose.append(hint);
    let raising = false;
    const cards = el('div', 'craft-cards');
    const boxes = view.cards.map((card, i) => {
      const box = el('button', `craft-card ${card.tone}`);
      box.type = 'button';
      const art = el('div', 'craft-art');
      if (card.icon) {
        const img = el('img', '');
        img.src = card.icon.url;
        img.width = card.icon.width;
        img.height = card.icon.height;
        img.alt = '';
        art.append(img);
      }
      const lines = el('div', 'craft-lines');
      // A base's card has no tier: the title says it's the base's pick (four with their art left no room for "Base").
      if (card.tier !== 'Base') lines.append(row('craft-tier', text(tr(card.tier), 'font16', TONE_COLOR[card.tone], CARD_TEXT)));
      for (const line of card.lines) lines.append(row('craft-line', text(tr(line.text), 'font16', line.color, CARD_TEXT)));
      if (card.handicap) lines.append(row('craft-handicap', text(tr(card.handicap), 'font16', 'red', CARD_TEXT)));
      if (card.raise) lines.append(row('craft-cost', text(raiseCostLine(card.cost), 'font16', 'grey', CARD_TEXT)));
      box.append(row('craft-key', text(String(i + 1), 'font16', 'gold')), art, lines);
      box.onclick = () => choose_(i);
      return box;
    });
    cards.append(...boxes);
    // A line's pick has no art on any card: its lines take the icon's room (HOR-8682's review).
    if (view.cards.every((card) => !card.icon)) cards.classList.add('no-art');
    choose.append(cards);
    const canRaise = (i: number) => view.cards[i].raise && view.destruction >= view.cards[i].cost;
    const setRaising = (on: boolean) => {
      raising = on;
      root.classList.toggle('raising', on);
      boxes.forEach((box, i) => (box.disabled = on && !canRaise(i)));
    };
    const choose_ = (i: number) => {
      if (!raising) return actions.pick(i);
      if (canRaise(i)) actions.raise(i);
    };
    // D2's panel buttons, as the level-up's Reroll, Skip and Banish.
    const buttons = el('div', 'craft-buttons actions');
    // No keys on a touch screen or held upright, as the level-up's buttons (hud.ts showLevelUp's keyless).
    const keyless = TOUCH || isPortrait();
    const named = (label: string, key: string) => keyLabel(tr(label), key, keyless);
    const reroll = el('button', 'craft-reroll', `${named('Reroll', 'R')} · ${view.hatred}`);
    reroll.type = 'button';
    reroll.disabled = !view.reroll || view.hatred < 1;
    reroll.onclick = () => actions.reroll();
    const leave = el('button', 'craft-leave', named('Face The Smith', 'F'));
    leave.type = 'button';
    leave.disabled = !view.leave;
    leave.onclick = () => actions.leave();
    const raise = el('button', 'craft-raise', `${named('Raise', 'E')} · ${view.destruction}`);
    raise.type = 'button';
    const raisable = view.cards.some((_, i) => canRaise(i));
    raise.disabled = !raisable;
    raise.onclick = () => setRaising(!raising);
    buttons.append(reroll, leave, raise);
    choose.append(buttons);
    frame.append(choose);
    // On the right, where the level-up has the skill tree: the item so far as D2's box shows a crafted one, and under it,
    // on a line's pick, the handicap's reminder with the handicaps taken listed under it in red, out of the box so they
    // never read as the item's own lines (HOR-8805), then what the buttons spend (four cards left these no room under
    // the buttons above the control panel). A phone held upright lays the side out under the buttons.
    const side = el('div', 'craft-side');
    if (view.item.length) {
      const item = el('div', 'craft-item');
      for (const line of view.item) item.append(row('craft-item-line', text(tr(line.text), 'font16', line.color, COLUMN_TEXT)));
      side.append(item);
    }
    // The lines the item's have closed, under its box and out of it (HOR-8999).
    const closed = closedLine(view.closed ?? [], view.item.map((line) => line.text));
    if (closed) side.append(row('craft-note', text(tr(closed), 'font16', 'grey', COLUMN_TEXT)));
    // A line's handicap: a base brings none, and its pick has no leave either. The handicaps taken right under it, before
    // what the buttons spend, so a phone held upright shows them above the control panel without scrolling.
    if (view.leave || view.handicaps.length) side.append(row('craft-note', text(tr(CRAFT_HANDICAP_HINT), 'font16', 'tan', COLUMN_TEXT)));
    if (view.handicaps.length) {
      const taken = el('div', 'craft-taken');
      for (const words of view.handicaps) taken.append(row('craft-taken-line', text(tr(words), 'font16', 'red', COLUMN_TEXT)));
      side.append(taken);
    }
    side.append(row('craft-note', text(tr(CRAFT_SPEND_HINT), 'font16', 'grey', COLUMN_TEXT)));
    frame.append(side);
    root.append(frame);
    document.body.append(root);
    // Under the run's rows and the damage a second, once laid out (HOR-9272). A phone held upright lays the side out in
    // the column (craftView.css), and without D2's interface the column is centred: neither has rows beside it.
    if (print && !isPortrait()) {
      const px = (value: unknown) => Number.parseFloat(String(value ?? '')) || 0;
      const infoBottom = px(document.getElementById('hud')?.style.getPropertyValue('--info-bottom'));
      const uiTall = px(document.documentElement.style.getPropertyValue('--ui-tall'));
      side.style.top = `${craftSideTop(infoBottom, uiTall, side.offsetHeight)}px`;
    }
    this.root = root;
    setRaising(false);
    this.onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= view.cards.length) choose_(n - 1);
      else if ((e.key === 'r' || e.key === 'R') && view.reroll && view.hatred > 0) actions.reroll();
      else if ((e.key === 'f' || e.key === 'F') && view.leave) actions.leave();
      else if ((e.key === 'e' || e.key === 'E') && raisable) setRaising(!raising);
      else if (e.key === 'Escape' && raising) setRaising(false);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', this.onKey, true);
  }

  hide() {
    if (this.onKey) window.removeEventListener('keydown', this.onKey, true);
    this.onKey = null;
    this.root?.remove();
    this.root = null;
  }
}

/** `node` in a block of class `className`, a row of its own. */
function row(className: string, node: HTMLElement) {
  const block = el('div', className);
  block.append(node);
  return block;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
