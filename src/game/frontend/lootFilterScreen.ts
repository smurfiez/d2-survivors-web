// The LOOT FILTER's panel (HOR-1641, lootFilter.ts), from GAME OPTIONS and from the Esc menu over a run, as HOR-9429
// laid it out: a PRESET line stepping through the ready-made filters, then one line a rule, each with an action, IN MY
// COLLECTION and RUNEWORDS each with an ethereal switch under it (HOR-6684, HOR-6787), PER ITEM (the Uniques tab's
// cards at KEEP and SELL, read only), BY KIND (the gear kinds' lines, WEAPONS to AMULETS, on a page of their own),
// CHARMS, JEWELS with CHASED JEWELS (HOR-9009), the Codex's, and PREVIOUS MENU. The chosen line shows every action it
// has as words, the one set in its colour and the rest grey, as D2 greys what isn't picked (the Uniques tab's All, Kept,
// Missing); a click or tap on a word sets it. Under the lines one live sentence (lootFilter.ts outcome) says what the
// chosen line's items really get and which line wins, red where it takes what the player probably meant to keep, then
// what the filter never touches.
// Drawn in D2's font16 lines as CONTROLLER's (controllerScreen.ts), the chosen one gold, centred in the view on a
// desktop, a phone held sideways and one upright alike; where the action words don't fit beside the names (a phone held
// upright), they wrap, and the lines under them make room. A click or tap on a line chooses it, on the chosen one steps
// it on; the arrows, the D-pad or the stick step either way, and Esc or the pad's back leaves (page 2: back to page 1).
// PRESET from CUSTOM asks first: a preset sets every line.
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { tr } from '../lang/index.ts';
import { isSidewaysPhone } from '../portrait.ts';
import {
  ACTION_NAMES,
  BY_KIND_HINT,
  BY_KIND_NAME,
  CHASED_JEWELS_NAME,
  chasesJewels,
  ETH_ONLY_NAMES,
  ETH_ONLY_STATES,
  ETH_RULES,
  ethOnly,
  KIND_PAGE,
  kindsSet,
  lineActions,
  LOOT_PRESETS,
  LOOT_RULES,
  outcome,
  outcomeLines,
  PER_ITEM_HINT,
  PER_ITEM_NAME,
  perItem,
  PRESET_ASK,
  presetHint,
  presetName,
  RULE_NAMES,
  ruleAction,
  stepPreset,
  stepRule,
  withChaseJewels,
  withEthOnly,
  withRule,
  type EthRule,
  type LineAction,
  type LootFilter,
  type LootRule,
} from '../lootFilter.ts';
import type { Context } from './screens.ts';
import { dim, wrapped } from './screens.ts';
import { HEIGHT, WIDTH, type Screen, type View } from './surface.ts';

/** A line: PRESET, a rule's, a rule's ethereal switch under it (HOR-6684), CHASED JEWELS, PER ITEM, BY KIND or PREVIOUS MENU. */
type Row = { kind: 'preset' } | { kind: 'rule'; rule: LootRule } | { kind: 'eth'; rule: EthRule } | { kind: 'chase' } | { kind: 'items' } | { kind: 'kinds' } | { kind: 'back' };

/** The main page's lines (HOR-9429): the rarities, the collection's, PER ITEM, NOT FOR MY CLASS, BY KIND, the rest. */
const MAIN_ROWS: readonly Row[] = [
  { kind: 'preset' },
  ...LOOT_RULES.filter((rule) => !KIND_PAGE.includes(rule)).flatMap((rule): Row[] => [
    // NOT FOR MY CLASS's page-2 lines after it, as BY KIND.
    { kind: 'rule', rule },
    ...ETH_RULES.filter((line) => line === rule).map((line) => ({ kind: 'eth', rule: line }) as const),
    ...(rule === 'runeword' ? [{ kind: 'items' } as const] : []),
    ...(rule === 'other' ? [{ kind: 'kinds' } as const] : []),
    ...(rule === 'jewel' ? [{ kind: 'chase' } as const] : []),
  ]),
  { kind: 'back' },
];
/** The second page (HOR-9429): the gear kinds' lines, and PREVIOUS MENU back to the first. */
const KIND_ROWS: readonly Row[] = [...KIND_PAGE.map((rule) => ({ kind: 'rule', rule }) as const), { kind: 'back' }];

/** The steps between lines, as the view's height allows: CONTROLLER's 22 where it's short, up to 31, for a finger on a phone. */
const STEP = { min: 18, max: 31 };
const TITLE_ROOM = 40;
/** Where D2's control panel starts over a run, in landscape: the life and mana numbers sit just above it. */
const PANEL_TOP = 548;
/**
 * Where the control panel starts on a phone held sideways, which draws it larger than the frame (style.css --sp-ctrl
 * over --ui-scale, HOR-2269): the hints under the lines ran onto it (HOR-3738).
 */
function sidewaysPanelTop() {
  const root = document.documentElement.style;
  const larger = (parseFloat(root.getPropertyValue('--sp-ctrl')) || 1) / (parseFloat(root.getPropertyValue('--ui-scale')) || 1);
  return HEIGHT - (HEIGHT - PANEL_TOP) * Math.max(1, larger);
}

/**
 * The foot of a screen drawn over a run (this one, the run's end screen: HOR-8682): clear of D2's control panel in
 * landscape, the view's own bottom upright (portrait's view already ends above it).
 */
export function overRunBottom(v: View) {
  return v.portrait ? v.bottom : Math.min(v.bottom, isSidewaysPhone() ? sidewaysPanelTop() : PANEL_TOP);
}

/** A half line between PRESET and the rules, and between the rules and PREVIOUS MENU. */
const GAP = 0.5;
/** Between two action words on the chosen line. */
const WORD_GAP = 14;

/**
 * Each action's colour on its line: PICK UP plain, KEEP a set item's green, HIDDEN D2's red, SELL and BETTER ONLY gold,
 * HIDE AND SELL D2's crafted orange (HOR-9429), so it no longer reads as SELL.
 */
const ACTION_COLORS: Record<LineAction, 'white' | 'green' | 'red' | 'gold' | 'orange'> = { pick: 'white', keep: 'green', hide: 'red', sell: 'gold', hidesell: 'orange', better: 'gold' };

/** The ethereal switches' hint (HOR-6684), under IN MY COLLECTION and RUNEWORDS alike. */
const ETH_ONLY_HINT = 'At ON, ethereal copies are always picked up and the line above acts on the rest';
/** CHASED JEWELS's hint (HOR-9009, lootFilter.ts CHASED_JEWEL_STATS). */
const CHASE_HINT = 'At ON, jewels with Skill Damage, Enemy Resistance, Attack Speed or Enhanced Damage are always picked up';
/** PRESET's hint where the panel's lines are no preset's. */
const CUSTOM_HINT = 'You set each line below';
// The three chase charms are always picked up (HOR-7178, lootFilter.ts ALWAYS_PICKED).
const NEVER_HINT = "Never hides or sells new uniques, Annihilus, Torches, Gheed's Fortunes, quest items or your drops. Buy Back keeps sales";

/** PER ITEM's value: the cards at KEEP and at SELL, or NONE. */
function perItemValue(filter: LootFilter) {
  const { keep, sell } = perItem(filter);
  return keep || sell ? `${keep} KEEP · ${sell} SELL` : 'NONE';
}
/** BY KIND's value: how many of its lines are set, or PICK UP while every one is. */
const kindsValue = (filter: LootFilter) => {
  const set = kindsSet(filter);
  return set ? `${set} SET` : ACTION_NAMES.pick;
};

export function lootFilterScreen(c: Context, back: () => void, overRun: boolean): Screen {
  const { surface } = c;
  let page: 1 | 2 = 1;
  let chosen = 0;
  /** PRESET pressed once from CUSTOM, asking before it replaces every line (HOR-9429): the way it would step. */
  let asking: number | null = null;
  /** Where each line was drawn last, for the pointer; and the chosen line's action words. */
  let placed: { left: number; right: number; top: number; bottom: number }[] = [];
  let words: { left: number; right: number; top: number; bottom: number; set: () => void }[] = [];

  const rows = () => (page === 1 ? MAIN_ROWS : KIND_ROWS);
  const filter = (): LootFilter => c.lootFilter?.get() ?? {};
  const set = (next: LootFilter) => c.lootFilter?.set(next);
  const choose = (i: number) => {
    if (i !== chosen) asking = null;
    chosen = i;
  };
  const turn = (to: 1 | 2) => {
    play('click');
    // Back on the first page, BY KIND is chosen again; on the second, its first line.
    chosen = to === 1 ? MAIN_ROWS.findIndex((row) => row.kind === 'kinds') : 0;
    page = to;
    asking = null;
  };
  const leave = () => {
    if (page === 2) return turn(1);
    play('click');
    back();
  };
  const label = (row: Row) =>
    row.kind === 'preset'
      ? 'PRESET'
      : row.kind === 'rule'
        ? RULE_NAMES[row.rule]
        : row.kind === 'eth'
          ? ETH_ONLY_NAMES[row.rule]
          : row.kind === 'chase'
            ? CHASED_JEWELS_NAME
            : row.kind === 'items'
              ? PER_ITEM_NAME
              : row.kind === 'kinds'
                ? BY_KIND_NAME
                : 'PREVIOUS MENU';
  /** A switch's setting (an ethereal switch, CHASED JEWELS): ON or OFF. */
  const switched = (row: Row) => (row.kind === 'eth' ? ethOnly(filter(), row.rule) : row.kind === 'chase' ? chasesJewels(filter()) : null);
  const value = (row: Row) =>
    row.kind === 'preset'
      ? presetName(filter())
      : row.kind === 'rule'
        ? ACTION_NAMES[ruleAction(filter(), row.rule)]
        : row.kind === 'eth' || row.kind === 'chase'
          ? ETH_ONLY_STATES[switched(row) ? 'on' : 'off']
          : row.kind === 'items'
            ? perItemValue(filter())
            : row.kind === 'kinds'
              ? kindsValue(filter())
              : null;
  /** The words a chosen line shows (HOR-9429): a rule's every action, a switch's ON and OFF; each with what it sets and its colour. */
  const choices = (row: Row): { word: string; lit: boolean; color: 'white' | 'green' | 'red' | 'gold' | 'orange'; set: () => LootFilter }[] | null => {
    const now = filter();
    if (row.kind === 'rule') {
      const at = ruleAction(now, row.rule);
      return lineActions(row.rule).map((action) => ({ word: ACTION_NAMES[action], lit: action === at, color: ACTION_COLORS[action], set: () => withRule(filter(), row.rule, action) }));
    }
    if (row.kind === 'eth' || row.kind === 'chase') {
      const on = !!switched(row);
      const flip = (to: boolean) => () => (row.kind === 'eth' ? withEthOnly(filter(), row.rule, to) : withChaseJewels(filter(), to));
      return [
        { word: ETH_ONLY_STATES.on, lit: on, color: 'gold', set: flip(true) },
        { word: ETH_ONLY_STATES.off, lit: !on, color: 'white', set: flip(false) },
      ];
    }
    return null;
  };
  const step = (row: Row, by: number) => {
    if (row.kind === 'back') return leave();
    if (row.kind === 'kinds') return turn(2);
    // PER ITEM is read only: its cards are set on the Uniques tab.
    if (row.kind === 'items') return;
    play('click');
    if (row.kind === 'preset') {
      // From CUSTOM, the first press asks and the second, the same way, replaces every line (HOR-9429).
      if (presetName(filter()) === 'CUSTOM' && asking !== by) return void (asking = by);
      asking = null;
      return set(stepPreset(filter(), by));
    }
    // A switch has two settings, so either way flips it.
    set(row.kind === 'eth' ? withEthOnly(filter(), row.rule, !ethOnly(filter(), row.rule)) : row.kind === 'chase' ? withChaseJewels(filter(), !chasesJewels(filter())) : stepRule(filter(), row.rule, by));
  };
  /** The chosen line's sentence (lootFilter.ts outcome), in the player's language; red where it warns. */
  const said = (row: Row): { text: string; red: boolean } => {
    const now = filter();
    if (row.kind === 'rule') {
      const o = outcome(now, row.rule);
      return { text: outcomeLines(o, tr).join(' '), red: o.warn };
    }
    if (row.kind === 'preset') return asking !== null ? { text: TOUCH ? PRESET_ASK.tap : PRESET_ASK.click, red: true } : { text: presetHint(now) ?? CUSTOM_HINT, red: false };
    if (row.kind === 'eth') return { text: ETH_ONLY_HINT, red: false };
    if (row.kind === 'chase') return { text: CHASE_HINT, red: false };
    if (row.kind === 'items') return { text: TOUCH ? PER_ITEM_HINT.tap : PER_ITEM_HINT.click, red: false };
    if (row.kind === 'kinds') return { text: BY_KIND_HINT, red: false };
    return { text: TOUCH ? 'Tap a line to change it' : 'Enter or arrows to change - Esc to go back', red: false };
  };
  const inside = (p: { left: number; right: number; top: number; bottom: number }, x: number, y: number) => x >= p.left && x < p.right && y >= p.top && y < p.bottom;
  const rowAt = (x: number, y: number) => placed.findIndex((p) => inside(p, x, y));

  return {
    draw(g) {
      const v = surface.view;
      const lines = rows();
      // Over a run, the run darkened more than the Esc menu's: font16's lines over the floor's names must still read.
      if (!overRun) surface.picture(g, c.manifest.menu);
      dim(v, g, overRun ? 0.6 : 0.75);
      // Over a run in landscape, clear of D2's control panel along the bottom (portrait's view already ends above it).
      const bottom = overRun ? overRunBottom(v) : v.bottom;
      const tan = surface.color('tan');
      const grey = surface.color('grey');
      const gold = surface.color('gold');
      const white = surface.color('white');
      // Under the lines, the chosen one's sentence and what the filter never touches, wrapped to the view (a phone held
      // upright wraps each to two or three rows). Room for the tallest any line of the page says, so the lines never
      // move as the choice does.
      const now = said(lines[chosen]);
      const sentence = wrapped(surface, v, now.text, { font: 'font16', color: now.red ? surface.color('red') : tan });
      const never = wrapped(surface, v, NEVER_HINT, { font: 'font8', color: grey });
      const tallest = Math.max(sentence.height, ...lines.map((row) => wrapped(surface, v, said(row).text, { font: 'font16', color: tan }).height));
      const hintRoom = 8 + tallest + 4 + never.height + 4;
      // One column, names right of the split and values left of it, shrunk together where the view is narrow (a phone
      // held upright): the widest name and the widest value fit either side.
      const width = (text: string) => surface.text(text, { font: 'font16' }).width;
      const widest = Math.max(...[...MAIN_ROWS, ...KIND_ROWS].map((row) => width(label(row))));
      const values = [...LOOT_PRESETS.map((preset) => preset.name), 'CUSTOM', ...Object.values(ACTION_NAMES), ...Object.values(ETH_ONLY_STATES), perItemValue(filter()), kindsValue(filter())];
      const longest = Math.max(...values.map(width));
      const scale = Math.min(1, (v.width - 32 - 16) / (widest + longest));
      // The widest row of action words (IN MY COLLECTION's six): beside the names where the view has the room, and the
      // whole block centred on it; wrapped under itself where it hasn't.
      const rowWidth = (row: Row) => (choices(row) ?? []).reduce((sum, choice, i) => sum + (i ? WORD_GAP : 0) + width(choice.word), 0);
      const widestRow = Math.max(...[...MAIN_ROWS, ...KIND_ROWS].map(rowWidth));
      const block = (widest + 16 + widestRow) * scale;
      const fits = block <= v.width - 32;
      const split = fits
        ? Math.round(v.x + (v.width - block) / 2 + widest * scale + 8)
        : Math.min(Math.max(WIDTH / 2, v.x + 16 + widest * scale + 8), v.x + v.width - 16 - longest * scale - 8);
      const right = v.x + v.width - 16;
      /** The chosen line's words laid out from the split, wrapping where they reach the view's edge: each word's place and row. */
      const layout = (row: Row) => {
        const placedWords: { x: number; line: number }[] = [];
        let x = split + 8;
        let line = 0;
        for (const choice of choices(row) ?? []) {
          const w = width(choice.word) * scale;
          if (x > split + 8 && x + w > right) {
            line++;
            x = split + 8;
          }
          placedWords.push({ x, line });
          x += w + WORD_GAP * scale;
        }
        return { placedWords, rows: 1 + (placedWords.at(-1)?.line ?? 0) };
      };
      // Room for the most rows a chosen line's words take on this page, wherever it is.
      const extra = Math.max(0, ...lines.map((row) => layout(row).rows - 1));
      const room = bottom - v.top - 16 - TITLE_ROOM - hintRoom;
      const ruled = lines.filter((row) => row.kind !== 'preset' && row.kind !== 'back').length;
      // PRESET (the first page's), the rules, PREVIOUS MENU, the half lines between, and the chosen line's wrapped words.
      const spans = (page === 1 ? 1 + 2 * GAP : GAP) + ruled + 1 + extra;
      const lineStep = Math.max(STEP.min, Math.min(STEP.max, Math.floor(room / spans)));
      const height = TITLE_ROOM + spans * lineStep + hintRoom;
      const first = Math.round(Math.max(v.top + 8, (v.top + bottom) / 2 - height / 2));
      surface.printFit(g, 'LOOT FILTER', WIDTH / 2, first, { font: 'font30' }, v.width - 16);
      // Each line's row, PRESET's half a line above the rules and PREVIOUS MENU's half a line under them, and the chosen
      // line's wrapped words taking the rows under it.
      let y = first + TITLE_ROOM;
      words = [];
      placed = lines.map((row, i) => {
        if (row.kind === 'back') y += GAP * lineStep;
        const top = y - (lineStep - 16) / 2;
        const lit = i === chosen;
        const shown = value(row);
        const wordsOf = lit ? choices(row) : null;
        const laid = wordsOf ? layout(row) : null;
        const tall = (laid?.rows ?? 1) * lineStep;
        let spot: { left: number; right: number; top: number; bottom: number };
        if (shown === null) {
          const text = surface.text(label(row), { font: 'font16', color: lit ? gold : white });
          g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), y);
          surface.target(label(row), WIDTH / 2 - text.width / 2, top, text.width, lineStep);
          spot = { left: -Infinity, right: Infinity, top, bottom: top + lineStep };
        } else {
          const name = surface.text(label(row), { font: 'font16', color: lit ? gold : grey });
          g.drawImage(name, Math.round(split - 8 - name.width * scale), y, name.width * scale, name.height * scale);
          if (wordsOf && laid) {
            // Every action as a word (HOR-9429): the one set in its colour, the rest grey; each takes its own press.
            wordsOf.forEach((choice, n) => {
              const at = laid.placedWords[n];
              const text = surface.text(choice.word, { font: 'font16', color: choice.lit ? surface.color(choice.color) : grey });
              const wy = y + at.line * lineStep;
              g.drawImage(text, Math.round(at.x), wy, text.width * scale, text.height * scale);
              const wTop = wy - (lineStep - 16) / 2;
              surface.target(`${label(row)}: ${choice.word}`, at.x - WORD_GAP / 2, wTop, text.width * scale + WORD_GAP, lineStep);
              words.push({
                left: at.x - (WORD_GAP * scale) / 2,
                right: at.x + text.width * scale + (WORD_GAP * scale) / 2,
                top: wTop,
                bottom: wTop + lineStep,
                set: () => {
                  play('click');
                  set(choice.set());
                },
              });
            });
          } else {
            const action = row.kind === 'rule' ? ruleAction(filter(), row.rule) : null;
            // A switch at ON in gold, as the actions that take a drop are; OFF plain, as PICK UP. PER ITEM and BY KIND
            // plain, the preset gold while chosen.
            const on = !!switched(row);
            const color = action ? surface.color(ACTION_COLORS[action]) : on ? gold : switched(row) === false ? white : lit && row.kind === 'preset' ? gold : white;
            const setting = surface.text(shown, { font: 'font16', color });
            g.drawImage(setting, Math.round(split + 8), y, setting.width * scale, setting.height * scale);
          }
          // The whole line takes a press, its name and its action alike.
          surface.target(label(row), split - 8 - widest * scale, top, widest * scale + 16 + longest * scale, lineStep);
          spot = { left: -Infinity, right: Infinity, top, bottom: top + tall };
        }
        y += tall;
        if (row.kind === 'preset') y += GAP * lineStep;
        return spot;
      });
      g.drawImage(sentence, Math.round(WIDTH / 2 - sentence.width / 2), y + 8);
      g.drawImage(never, Math.round(WIDTH / 2 - never.width / 2), y + 12 + tallest);
    },
    pointerMove(x, y) {
      const i = rowAt(x, y);
      if (i >= 0) choose(i);
    },
    pointerDown(x, y) {
      // A word on the chosen line sets its action.
      const word = words.find((w) => inside(w, x, y));
      if (word) return word.set();
      const i = rowAt(x, y);
      if (i < 0) return;
      // A line with words not yet chosen (a finger's first tap) is chosen, its words shown; the chosen one steps on, as
      // before. One without words (PRESET, PER ITEM, BY KIND, PREVIOUS MENU) acts on the first tap, as it always did.
      if (i !== chosen && TOUCH && choices(rows()[i])) return choose(i);
      choose(i);
      step(rows()[i], 1);
    },
    key(e) {
      const lines = rows();
      const row = lines[chosen];
      if (e.code === 'ArrowDown' || e.code === 'KeyS') choose((chosen + 1) % lines.length);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') choose((chosen + lines.length - 1) % lines.length);
      else if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && row.kind !== 'back' && row.kind !== 'kinds') step(row, -1);
      else if ((e.code === 'ArrowRight' || e.code === 'KeyD') && row.kind !== 'back') step(row, 1);
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') step(row, 1);
      else if (e.code === 'Escape') leave();
      else return false;
      return true;
    },
  };
}
