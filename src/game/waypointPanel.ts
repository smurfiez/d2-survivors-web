// D2's waypoint panel over the camp (HOR-1131): the Town part's art (tools/extract-town.ts waypoint), its five act
// tabs along the top and its nine rows down the left, each a start (waypointStarts.ts) with D2's waypoint icon, its
// name in font16 and its one line under it in font8. A dark tab is an act with nothing to start; a row shut (a
// difficulty not yet opened) is crossed out and greyed. Laid on D2's 800×600 like the other side panels (style.css),
// the camp to its right, as D2's waypoint panel leaves the town in view. Esc or its close button shuts it.
//
// Its "Replay a cleared tier" row (HOR-1333) opens the replay panel in its place: the same panel, its tabs the tiers ten
// at a time, named over the tab art ("41-49"), its rows the tiers as destinations, the last replayed lit; buysellbtn's
// page arrows at its foot past fifty tiers. Its close button and Esc go back to the first panel.
import { TOUCH } from './config.ts';
import type { D2Hud, HoverLine } from './d2hud.ts';
import { tr } from './lang/index.ts';
import { asset } from './ui.ts';
import { replayAt, replayOpens, replayPanel, tabOpen, type ReplayAt, type ReplayPicker, type WaypointRow, type WaypointStart, type WaypointView } from './waypointStarts.ts';
import { loadPinnedTiers, parseDirectTier, togglePinTier, visiblePinnedTiers } from './waypointPrefs.ts';

/** The waypoint view with the hero it belongs to and whether her training ground is open (QoL suite #5/#6). */
export type WaypointPanelView = WaypointView & { cls: string; hasTraining: boolean };
type WaypointPanelInput = WaypointView & { cls?: string; hasTraining?: boolean };

/** The Town part's waypoint art (town.json waypoint). */
export interface WaypointArt {
  background: string;
  tabs: [lit: string, dark: string][];
  icons: string[];
}

type Rect = [x: number, y: number, width: number, height: number];

/** The act tabs along the panel's top, 63 × 31 each, edge to edge. */
const TABS = { x: 2, y: 0, width: 63, height: 31 };
/**
 * Where a replay tab's name goes over its art (HOR-1333): the act tabs' art has Act I's numeral drawn in, so a patch of
 * the tab's own blank stone, from its left, covers it, and the group's name is printed over that.
 */
const TAB_PATCH = { x: 19, y: 5, width: 25, height: 21, from: 4 };
/** The rows: the icon slots down the left (32 px a side, 36 apart), the name and line beside each. */
const ROWS = { x: 16, y: 58, step: 36, height: 33, width: 288, slots: 9 };
/** The icon in its slot, and the text beside it. */
const ICON_INSET = 1;
const TEXT_X = 42;
/** A row's line's top (style.css .wp-line). */
const LINE_TOP = 21;
/** The close button's socket at the panel's foot, right. */
const CLOSE: Rect = [273, 386, 32, 32];
/** The replay panel's page arrows at the foot, left (HOR-1333): older groups, then newer. */
const OLDER: Rect = [16, 386, 32, 32];
const NEWER: Rect = [52, 386, 32, 32];
/** The main panel's 1-click Training Ground button (QoL suite #5), in its foot left of CLOSE. */
const TRAINING: Rect = [120, 386, 112, 32];
/** The replay panel's direct tier number and Go button (QoL suite #6), between the arrows and CLOSE. */
const TIER_INPUT: Rect = [92, 388, 96, 28];
const TIER_GO: Rect = [190, 388, 56, 28];
/** The pinned tiers bar over the replay rows (QoL suite #6): up to four chips, 52 px each. */
const PINS_BAR: Rect = [10, 32, 300, 24];
const PIN_CHIP = { x: 16, y: 33, width: 52, height: 22, step: 56 };
/** waygateicons.dc6: lit, lit and pressed (hovered), stood at, crossed out (twice). */
const ICON = { open: 0, hover: 1, shut: 3 };

/** The panel's actions: a row's start taken, or the panel shut; and a warning said as a row asks its second click. */
export interface WaypointActions {
  start(start: WaypointStart): void;
  close(): void;
  /** A Hardcore start's warning (HOR-3540, hcLife.ts rankWarning), said in full as its row asks the second click. */
  warned?(text: string): void;
}

/** A Hardcore start's second click, where it leaves her unranked for good (HOR-3540): the warning is said in full beside it. */
export const UNRANKED_AGAIN = TOUCH ? 'This hero will never rank again. Tap again' : 'This hero will never rank again. Click again';

/**
 * What a row's click does: `warn` arms it under a Hardcore start's warning (HOR-3540), `replace` arms it under what the
 * start ends (`replaces`: the hero's saved run), `start` starts. Each asks its own click, the warning first: a row armed
 * under the warning (`warned`) still says what the start ends before it starts.
 */
export function rowClick(c: { armed: boolean; warned: boolean; warning: string | null; replaces: boolean }): 'warn' | 'replace' | 'start' {
  if (c.warning && !c.armed) return 'warn';
  if (c.replaces && (!c.armed || c.warned)) return 'replace';
  return 'start';
}

/** What a new run's second click is for, where it ends the hero's saved run (the campfire's NEW RUN, HOR-314). */
export const ENDS_SAVED_RUN = TOUCH ? 'This ends your saved run. Tap again' : 'This ends your saved run. Click again';

/**
 * What that second click costs, said in its place (HOR-2243): a saved tier run's end counts as a tier death, the hero
 * banked as it stands (HOR-2607); a Normal to Hell run's sends her back to her bank's level, or on a first climb, with no
 * Baal yet to bank her at, to level 1 (HOR-7682). A run no higher than her bank costs only its place.
 */
export function endsRunLine(cost: WaypointView['cost']): string {
  if (!cost) return ENDS_SAVED_RUN;
  // Its organs or keys go with it (HOR-8176, the owner's 17 Nov): said before they're lost.
  if ('tier' in cost && cost.spent === 'organs') return TOUCH ? 'This ends your Uber Tristram run: its organs are lost. Tap again' : 'This ends your Uber Tristram run: its organs are lost. Click again';
  if ('tier' in cost && cost.spent === 'keys') return TOUCH ? 'This ends your Pandemonium run: its keys are lost. Tap again' : 'This ends your Pandemonium run: its keys are lost. Click again';
  if ('tier' in cost) return TOUCH ? 'This counts as a death. Tap again' : 'This counts as a death. Click again';
  return TOUCH ? `Your hero goes back to level ${cost.backTo}. Tap again` : `Your hero goes back to level ${cost.backTo}. Click again`;
}

/** The panel's state while it's open: its tab, the row asking for a second click, and the replay panel's place (HOR-1333). */
export interface WaypointState {
  tab: number;
  armed: WaypointRow | null;
  /** The armed row's Hardcore warning (HOR-3540), or none. */
  warning?: string | null;
  replay?: ReplayAt | null;
  /** The direct tier field's text (QoL suite #6), kept while the replay panel redraws. */
  tierInput?: string;
}

/** The replay row's tiers in `view` (HOR-1333), or null before she has cleared a tier. */
export const replayPicker = (view: WaypointView): ReplayPicker | null => view.tabs.flatMap((tab) => tab.rows).find((row) => row.replay)?.replay ?? null;

/**
 * Draws `view` on `panel` (the overlay's #waypoint-panel), its tab `tab` open; `armed` is the new run asking for its
 * second click; with `replay` set, the replay panel in its place (HOR-1333). Returns nothing: every click redraws
 * through `redraw`.
 */
export function drawWaypoint(
  hud: D2Hud,
  panel: HTMLElement,
  art: WaypointArt,
  view: WaypointPanelInput,
  state: WaypointState,
  actions: WaypointActions,
  redraw: () => void,
) {
  panel.style.backgroundImage = url(art.background);
  const picker = state.replay ? replayPicker(view) : null;
  if (state.replay && picker) return drawReplay(hud, panel, art, view, picker, state, state.replay, actions, redraw);
  const tabs = view.tabs.map((tab, act) => {
    const shown = act === state.tab;
    const usable = tabOpen(tab);
    const button = tabButton(art, act, shown, usable);
    button.setAttribute('aria-label', `Act ${['I', 'II', 'III', 'IV', 'V'][act]}`);
    button.onclick = () => {
      if (!usable || shown) return;
      state.tab = act;
      state.armed = null;
      redraw();
    };
    return button;
  });
  // Down the slots, a row whose line runs to a second line (a tier's five affixes) taking the slot under it too, so the
  // next row doesn't print over it; past nine, every row a little closer (fitRows).
  const probe = hud.canvas('A', 'font8', null);
  const oneLine = probe instanceof HTMLCanvasElement ? probe.height : 0;
  const shown = view.tabs[state.tab]?.rows ?? [];
  const rows = [...shown];
  const make = (row: WaypointRow) => rowButton(hud, art, view, state, row, 0, ROWS.height, actions, redraw);
  const nodes = rows.map(make);
  const lineOf = (node: HTMLElement) => {
    const under = node.querySelector('.wp-line');
    return under instanceof HTMLCanvasElement ? under : null;
  };
  // The slots each row's line runs down into, past its own (a line starts 21 px down a 36 px slot).
  const slotsOf = () =>
    nodes.map((node) => {
      const under = lineOf(node);
      const runs = oneLine > 0 && under && under.height > oneLine ? Math.ceil((LINE_TOP + under.height - ROWS.step) / ROWS.step) : 0;
      return 1 + Math.max(0, runs);
    });
  // The px each row's name and line take (HOR-8160: Act I's tab may hold its offer, the farm, a Pandemonium level and
  // Uber Tristram, each with up to three lines of affixes, which nine slots squeezed alike printed over each other).
  const needsOf = () =>
    nodes.map((node) => {
      const under = lineOf(node);
      return under && oneLine > 0 ? Math.max(ROWS.height, LINE_TOP + under.height) : ROWS.height;
    });
  const fits = () => needsOf().reduce((sum, n) => sum + n, 0) <= ROWS_ROOM;
  // Past nine slots with more than the room holds: a Terror row's affixes cut to two lines, then one, from the last row
  // up, whole affixes and "..." (shortLine), the whole line in its hover box.
  if (oneLine > 0 && slotsOf().reduce((sum, n) => sum + n, 0) > ROWS.slots && !fits()) {
    for (const most of [2, 1]) {
      for (let i = rows.length - 1; i >= 0 && !fits(); i--) {
        const row = rows[i];
        const under = lineOf(nodes[i]);
        if (row.start.kind !== 'terror' || !row.line || !under || under.height <= most * oneLine) continue;
        const full = row.line.text;
        const text = shortLine(full, (cut) => {
          const tried = hud.canvas(cut, 'font8', row.line!.color, { maxWidth: ROWS.width - TEXT_X - 4, balance: true });
          return tried instanceof HTMLCanvasElement ? tried.height <= most * oneLine : true;
        });
        rows[i] = { ...row, line: { ...row.line, text }, hover: [...row.hover, full] };
        nodes[i] = make(rows[i]);
      }
      if (fits()) break;
    }
  }
  const slots = slotsOf();
  const needs = needsOf();
  const { tops, heights } = slots.reduce((sum, n) => sum + n, 0) > ROWS.slots && fits() ? packRows(needs) : stepRows(slots);
  nodes.forEach((node, i) => {
    node.style.top = `${ROWS.y + tops[i]}px`;
    node.style.height = `${heights[i]}px`;
  });
  // 1-click Training Ground (QoL suite #5): a stone button in the panel's foot, no saved-run confirmation needed.
  const training =
    view.hasTraining === true
      ? [
          hud.textButton(
            TRAINING,
            'Training',
            () => [
              { text: 'Training Ground', color: 'white' },
              { text: 'Target dummies that never attack, to measure your damage', color: 'grey' },
            ],
            () => actions.start({ kind: 'training' }),
          ),
        ]
      : [];
  panel.replaceChildren(...tabs, ...nodes, ...training, hud.closeButton(CLOSE));
}

/** fitRows' tops, each row's button a slot tall at most. */
function stepRows(slots: readonly number[]) {
  const { tops, step } = fitRows(slots);
  return { tops, heights: slots.map(() => Math.min(ROWS.height, step)) };
}

/**
 * Rows `needs` px tall each (their name and every line of their line), packed down the room with what's spare shared
 * out between them (HOR-8160): past nine slots, where they fit, so no row prints over the next as fitRows' even squeeze
 * of every slot does to a row of three lines.
 */
export function packRows(needs: readonly number[]): { tops: number[]; heights: number[] } {
  const spare = Math.max(0, ROWS_ROOM - needs.reduce((sum, n) => sum + n, 0));
  const gap = needs.length > 1 ? Math.floor(spare / needs.length) : 0;
  const tops: number[] = [];
  let at = 0;
  for (const need of needs) {
    tops.push(at);
    at += need + gap;
  }
  return { tops, heights: needs.map(() => ROWS.height) };
}

/**
 * `text`, a Terror row's affixes ("Extra Strong · Cursed · Mana Burn"), cut to the most whole affixes `fits`, then
 * " · ..." (HOR-8160: a tab too full for every line; D2's fonts have no "…"); the text as it is where it fits, the first
 * affix alone at the least.
 */
export function shortLine(text: string, fits: (text: string) => boolean): string {
  if (fits(text)) return text;
  const parts = text.split(' · ');
  for (let n = parts.length - 1; n >= 1; n--) {
    const cut = `${parts.slice(0, n).join(' · ')} · ...`;
    if (fits(cut)) return cut;
  }
  return `${parts[0]} · ...`;
}

/** The room the rows have, from the first's top to the close button's socket. */
export const ROWS_ROOM = CLOSE[1] - ROWS.y;

/**
 * Where a tab's rows go, each `slots` slots tall (two for a line that runs to a second): D2's 36 px apart while they
 * fit its nine, else closer, as the replay panel draws its ten, so every row is drawn above the close button
 * (HOR-7006: Act I's CONTINUE, three difficulties and two-line offers filled the nine, and the "Replay a cleared tier"
 * row under them wasn't drawn). Each row's top in px from the first's, and the step.
 */
export function fitRows(slots: readonly number[]): { tops: number[]; step: number } {
  const total = slots.reduce((sum, n) => sum + n, 0);
  const step = total > ROWS.slots ? Math.floor(ROWS_ROOM / total) : ROWS.step;
  const tops: number[] = [];
  let at = 0;
  for (const n of slots) {
    tops.push(at * step);
    at += n;
  }
  return { tops, step };
}

/**
 * The replay panel (HOR-1333): D2's waypoint panel again, its five tabs the groups of ten tiers on its page (named over
 * the tab art), the open one's tiers down the left as destinations, the last replayed lit; ten rows a little closer
 * than D2's nine, to fit. Past five groups, buysellbtn's arrows at its foot page to older groups and back.
 */
function drawReplay(
  hud: D2Hud,
  panel: HTMLElement,
  art: WaypointArt,
  view: WaypointPanelInput,
  picker: ReplayPicker,
  state: WaypointState,
  at: ReplayAt,
  actions: WaypointActions,
  redraw: () => void,
) {
  const shownPanel = replayPanel(picker, at);
  const tabs = shownPanel.tabs.map((tab, i) => {
    const shown = i === at.tab;
    const usable = tab.rows.length > 0;
    const button = tabButton(art, i, shown, usable, usable ? hud.canvas(tab.label, 'font16', shown ? 'white' : 'grey') : 'blank');
    button.setAttribute('aria-label', tab.label ? `Terror ${tab.label}` : '');
    button.onclick = () => {
      if (!usable || shown) return;
      state.replay = { ...at, tab: i };
      state.armed = null;
      redraw();
    };
    return button;
  });
  const rows = shownPanel.tabs[at.tab]?.rows ?? [];
  const cls = view.cls ?? '';
  const pinned = cls ? loadPinnedTiers(cls) : [];
  // D2's nine slots 36 apart; ten tiers 32 apart, down to the close button's row.
  const step = rows.length > ROWS.slots ? Math.floor((CLOSE[1] - ROWS.y) / rows.length) : ROWS.step;
  const rowPins: HTMLElement[] = [];
  const nodes = rows.map((row, i) => {
    const top = ROWS.y + i * step;
    const height = Math.min(ROWS.height, step);
    const node = rowButton(hud, art, view, state, row, top, height, actions, redraw);
    if (row.start.kind === 'replay' && cls) {
      const tier = row.start.tier;
      // The pin is a sibling of the row, not nested in its button: an interactive span inside a button is invalid.
      const pin = document.createElement('span');
      pin.className = 'wp-pin';
      if (pinned.includes(tier)) pin.classList.add('on');
      pin.setAttribute('role', 'button');
      pin.setAttribute('aria-label', tr('Pin tier'));
      pin.tabIndex = 0;
      // Over the row's right edge, matching what the CSS right: 5px drew inside the 288 px row.
      pin.style.left = `${ROWS.x + ROWS.width - 21}px`;
      pin.style.right = 'auto';
      pin.style.top = `${top + height / 2}px`;
      const togglePin = () => {
        hud.hideHover();
        togglePinTier(cls, tier);
        state.armed = null;
        state.warning = null;
        redraw();
      };
      pin.onclick = (e) => {
        e.stopPropagation();
        e.preventDefault();
        togglePin();
      };
      pin.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.stopPropagation();
        e.preventDefault();
        togglePin();
      });
      rowPins.push(pin);
    }
    return node;
  });
  // Pinned tiers (QoL suite #6): up to four chips in a compact bar at the top, each a 1-click replay.
  const chips = cls ? visiblePinnedTiers(cls, picker.max) : [];
  const pinsBar = document.createElement('div');
  pinsBar.className = 'wp-pins';
  place(pinsBar, PINS_BAR);
  // A tier from the input or a pinned chip asks the same second click as its row (Hardcore's warning, a saved run).
  const startOrConfirmTier = (tier: number) => {
    hud.hideHover();
    const row: WaypointRow = { start: { kind: 'replay', tier }, label: `Terror ${tier}`, line: null, hover: picker.hover(tier), open: true };
    const already = state.armed?.start.kind === 'replay' && state.armed.start.tier === tier;
    const warning = view.unranked?.() ?? null;
    const click = rowClick({ armed: already, warned: already && !!state.warning, warning, replaces: !!view.replaces });
    if (click === 'warn') {
      // Move to the page and tab that hold the tier so the armed row's red warning line is on screen.
      state.replay = replayAt(picker.max, tier);
      state.armed = row;
      state.warning = warning;
      actions.warned?.(warning!);
      return redraw();
    }
    if (click === 'replace') {
      state.replay = replayAt(picker.max, tier);
      state.armed = row;
      state.warning = null;
      return redraw();
    }
    actions.start(row.start);
  };
  const pins = chips.length
    ? [
        pinsBar,
        ...chips.map((tier, i) =>
          hud.textButton(
            [PIN_CHIP.x + i * PIN_CHIP.step, PIN_CHIP.y, PIN_CHIP.width, PIN_CHIP.height],
            `T${tier}`,
            () => [{ text: `Terror ${tier}`, color: 'white' }],
            () => startOrConfirmTier(tier),
          ),
        ),
      ]
    : [];
  // Direct tier input (QoL suite #6): a numeric field and Go between the arrows and CLOSE.
  const input = document.createElement('input');
  input.className = 'wp-tier-input';
  input.type = 'number';
  input.min = '1';
  input.max = String(picker.max);
  input.step = '1';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.value = state.tierInput ?? '';
  input.setAttribute('aria-label', tr('Tier'));
  place(input, TIER_INPUT);
  input.addEventListener('input', () => {
    state.tierInput = input.value;
    input.classList.remove('invalid');
  });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      input.blur();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      go();
    }
  });
  const go = () => {
    const tier = parseDirectTier(input.value, picker.max);
    if (tier === null) {
      input.classList.add('invalid');
      return;
    }
    input.classList.remove('invalid');
    startOrConfirmTier(tier);
  };
  const goButton = hud.textButton(TIER_GO, 'Go', () => [{ text: 'Go', color: 'white' }], go);
  // The page arrows, only where there's more than one page: the left goes to older groups, the right back.
  const page = (by: number) => () => {
    const groups = replayPanel(picker, { page: at.page + by, tab: 0 }).tabs.filter((tab) => tab.rows.length).length;
    // Older: its newest tab, beside the one left; newer: its oldest.
    state.replay = { page: at.page + by, tab: by > 0 ? groups - 1 : 0 };
    state.armed = null;
    state.warning = null;
    redraw();
  };
  const arrows =
    shownPanel.older || shownPanel.newer
      ? [hud.pageButton(OLDER, 'left', 'Older tiers', !shownPanel.older, page(1)), hud.pageButton(NEWER, 'right', 'Newer tiers', !shownPanel.newer, page(-1))].filter((b): b is HTMLButtonElement => !!b)
      : [];
  panel.replaceChildren(...tabs, ...pins, ...nodes, ...rowPins, ...arrows, input, goButton, hud.closeButton(CLOSE, 'Back'));
}

/** A tab along the top: the act tab's art lit or dark; with `name`, a replay tab's, its numeral patched over (TAB_PATCH), and its group's name unless it's `blank` (a tab past the groups). */
function tabButton(art: WaypointArt, index: number, shown: boolean, usable: boolean, name: HTMLElement | 'blank' | null = null) {
  const button = document.createElement('button');
  button.className = `wp-tab${shown ? ' open' : ''}`;
  place(button, [TABS.x + index * TABS.width, TABS.y, TABS.width, TABS.height]);
  // A replay tab wears Act I's tab, the narrowest numeral to patch over.
  const [lit, dark] = art.tabs[name ? 0 : index] ?? [];
  const file = shown ? lit : dark;
  button.style.backgroundImage = url(file);
  button.disabled = !usable;
  button.setAttribute('aria-pressed', String(shown));
  if (name) {
    const patch = document.createElement('div');
    patch.className = 'wp-tab-patch';
    place(patch, [TAB_PATCH.x, TAB_PATCH.y, TAB_PATCH.width, TAB_PATCH.height]);
    patch.style.backgroundImage = url(file);
    patch.style.backgroundPositionX = `${-TAB_PATCH.from}px`;
    patch.style.backgroundPositionY = `${-TAB_PATCH.y}px`;
    button.append(patch);
    if (name !== 'blank') {
      name.classList.add('wp-tab-name');
      button.append(name);
    }
  }
  return button;
}

/**
 * A row: a start, with D2's waypoint icon, its name and its line, at `top`. A replay destination last played (HOR-1333)
 * is lit, its icon as hovered and its name gold. The replay row opens the replay panel; any other start where the hero
 * has a run saved asks for a second click first.
 */
function rowButton(hud: D2Hud, art: WaypointArt, view: WaypointPanelInput, state: WaypointState, row: WaypointRow, top: number, height: number, actions: WaypointActions, redraw: () => void) {
  const button = document.createElement('button');
  button.className = `wp-row${row.open ? '' : ' shut'}${row.current ? ' current' : ''}`;
  place(button, [ROWS.x, top, ROWS.width, height]);
  const icon = document.createElement('div');
  icon.className = 'wp-icon';
  const iconFile = (hovered: boolean) => art.icons[row.open ? (hovered || row.current ? ICON.hover : ICON.open) : ICON.shut] ?? art.icons[0];
  icon.style.backgroundImage = url(iconFile(false));
  icon.style.left = icon.style.top = `${ICON_INSET}px`;
  const label = hud.canvas(row.label, 'font16', !row.open ? 'grey' : row.current ? 'gold' : 'white');
  label.classList.add('wp-label');
  label.style.left = `${TEXT_X}px`;
  const armed = state.armed === row || (state.armed?.start.kind === 'replay' && row.start.kind === 'replay' && state.armed.start.tier === row.start.tier);
  const line = armed ? { text: endsRunLine(view.cost), color: 'red' as const } : row.line;
  if (armed && state.warning) line!.text = UNRANKED_AGAIN;
  button.append(icon, label);
  if (line) {
    // Wrapped about even (HOR-8682: "Your level-1 Sorceress · from Terror" left "100" alone on its row), leaving room for
    // the replay tier's pin at the row's right edge.
    const pinRoom = row.start.kind === 'replay' && !!view.cls ? 20 : 0;
    const under = hud.canvas(line.text, 'font8', line.color, { maxWidth: ROWS.width - TEXT_X - 4 - pinRoom, balance: true });
    under.classList.add('wp-line');
    under.style.left = `${TEXT_X}px`;
    button.append(under);
  } else button.classList.add('one-line');
  button.disabled = !row.open;
  button.setAttribute('aria-label', [row.label, line?.text].filter(Boolean).join(': '));
  button.addEventListener('pointerenter', () => (icon.style.backgroundImage = url(iconFile(true))));
  button.addEventListener('pointerleave', () => (icon.style.backgroundImage = url(iconFile(false))));
  // A finger's first tap starts the row (or asks its second tap); the box is the mouse's hover alone.
  if (row.hover.length) hud.hover(button, (): HoverLine[] => row.hover.map((text, n) => ({ text, color: n === 0 ? 'gold' : 'white' })), 'Tap again', undefined, true);
  button.onclick = () => {
    if (!row.open) return;
    hud.hideHover();
    // The replay row (HOR-1333): the replay panel, on the tier she last replayed, else her best's group.
    if (row.replay) {
      state.replay = replayOpens(row.replay);
      state.armed = null;
      return redraw();
    }
    const warning = row.start.kind === 'replays' || row.start.kind === 'training' ? null : (view.unranked?.() ?? null);
    const click = rowClick({ armed, warned: armed && !!state.warning, warning, replaces: !!view.replaces && row.start.kind !== 'continue' && row.start.kind !== 'training' });
    // A Hardcore start that would leave her unranked for good (HOR-3540): a second click, the warning said in full.
    if (click === 'warn') {
      state.armed = row;
      state.warning = warning;
      actions.warned?.(warning!);
      return redraw();
    }
    // A new run where the hero has a saved one ends it: a second click on the row, as the campfire's NEW RUN asks.
    if (click === 'replace') {
      state.armed = row;
      state.warning = null;
      return redraw();
    }
    actions.start(row.start);
  };
  return button;
}

function place(node: HTMLElement, [x, y, width, height]: Rect) {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.width = `${width}px`;
  node.style.height = `${height}px`;
}

function url(file: string | undefined) {
  return file ? `url("${new URL(asset(file), location.href).href}")` : 'none';
}
