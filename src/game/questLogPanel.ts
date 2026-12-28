// D2's Quest Log panel (HOR-1637, questLog.ts lays it out): the Town part's art (tools/extract-town.ts questLog), its
// five tabs along the top (I-IV the tiers, V dark), each tab's quests in D2's 3×2 grid of icons in their sockets, the
// picked one's socket in gold; under the grid, in the band between the panes, the picked quest's name in gold, and in
// the lower pane its condition, its state and its reward, whose item box shows on hover. On touch, where no hover names
// a tab, the open tab's tier stands on the stone at the panel's foot (HOR-2471). Laid where D2's left panels go, as the
// waypoint's panel is (style.css). Esc, Q or its close button shuts it.
import { TOUCH } from './config.ts';
import type { D2Hud } from './d2hud.ts';
import { d2Url } from './d2url.ts';
import { COMPLETING_FRAMES, ICON_FRAMES, type QuestEntryView, type QuestLogView } from './questLog.ts';
import type { SheetInfo } from './sprites.ts';
import { asset } from './ui.ts';

/** The Town part's Quest Log art (town.json questLog). */
export interface QuestLogArt {
  background: string;
  tabs: [lit: string, dark: string][];
  /** Each D2 quest's icon by its file (a1q4): all 27 frames in a row. */
  icons: Record<string, SheetInfo>;
  /** The socket round an icon: plain, then picked. */
  sockets: string[];
}

type Rect = [x: number, y: number, width: number, height: number];

/** The tabs along the panel's top, 63 × 31 each, edge to edge, as the waypoint's. */
const TABS = { x: 2, y: 0, width: 63, height: 31 };
/** The grid's sockets (80 × 95), three across the upper pane and two down. */
const GRID = { x: 22, y: 33, stepX: 98, stepY: 97, width: 80, height: 95, columns: 3 };
/** An icon inside its socket. */
const ICON_INSET = { x: 4, y: 5 };
/** The band between the panes, for the name; the lower pane, for the rest. */
const NAME_BAND: Rect = [30, 230, 260, 20];
const TEXT_PANE: Rect = [12, 258, 296, 124];
/** The close button in the right of the two sockets at the panel's foot. */
const CLOSE: Rect = [278, 390, 32, 32];
/** The stone at the panel's foot, left of its two sockets: the open tab's tier, on touch. */
const TIER_BAND: Rect = [12, 392, 208, 28];
/** D2's icons play at 25 frames a second. */
const ICON_FPS = 25;

/** The panel's actions. */
export interface QuestLogActions {
  close(): void;
}

/** What the panel shows now: the tab open and the quest picked on it. */
export interface QuestLogState {
  tab: number;
  quest: number;
}

/**
 * Draws `view` on `panel` (the overlay's #quest-log-panel), tab `state.tab` open and its quest `state.quest` picked.
 * Every click redraws through `redraw`; a quest just handed over plays its completing once, on the first drawing.
 */
export function drawQuestLog(hud: D2Hud, panel: HTMLElement, art: QuestLogArt, view: QuestLogView, state: QuestLogState, redraw: () => void, first = false) {
  panel.style.backgroundImage = url(art.background);
  const tabs = [0, 1, 2, 3, 4].map((i) => {
    const tab = view.tabs[i];
    const button = document.createElement('button');
    const shown = i === state.tab;
    const usable = !!tab?.open;
    button.className = `ql-tab${shown ? ' open' : ''}`;
    place(button, [TABS.x + i * TABS.width, TABS.y, TABS.width, TABS.height]);
    const [lit, dark] = art.tabs[i] ?? [];
    button.style.backgroundImage = url(shown ? lit : dark);
    button.disabled = !usable;
    button.setAttribute('aria-label', tab?.name ?? `Act ${['I', 'II', 'III', 'IV', 'V'][i]}`);
    button.setAttribute('aria-pressed', String(shown));
    // Its name in a mouse's hover box; a finger's tap opens it at once, as the waypoint's tabs do.
    if (tab && !TOUCH) hud.hover(button, () => [{ text: tab.name, color: usable ? 'white' : 'grey' }]);
    button.onclick = () => {
      if (!usable || shown) return;
      hud.hideHover();
      state.tab = i;
      state.quest = firstPick(view, i);
      redraw();
    };
    return button;
  });
  const quests = view.tabs[state.tab]?.quests ?? [];
  const icons = quests.map((quest, i) => {
    const button = document.createElement('button');
    const picked = i === state.quest;
    button.className = `ql-quest${picked ? ' picked' : ''}`;
    place(button, [GRID.x + (i % GRID.columns) * GRID.stepX, GRID.y + Math.floor(i / GRID.columns) * GRID.stepY, GRID.width, GRID.height]);
    button.style.backgroundImage = url(art.sockets[picked ? 1 : 0] ?? art.sockets[0]);
    button.setAttribute('aria-label', quest.name);
    button.setAttribute('aria-pressed', String(picked));
    button.dataset.quest = quest.id;
    button.dataset.state = quest.state;
    const sheet = art.icons[quest.icon];
    if (sheet) button.append(icon(sheet, quest, first));
    button.onclick = () => {
      if (picked) return;
      hud.hideHover();
      state.quest = i;
      redraw();
    };
    return button;
  });
  const quest = quests[state.quest];
  // The tabs are D2's Act I-V art: a finger has no hover to say tab II is Nightmare, not Act II (HOR-2464).
  const tier = TOUCH && view.tabs[state.tab] ? [tierName(hud, view.tabs[state.tab].name)] : [];
  panel.replaceChildren(...tabs, ...icons, ...(quest ? details(hud, quest) : []), ...tier, hud.closeButton(CLOSE));
}

/** The quest a tab opens on: its first with a reward owed, else its first not done, else its first. */
export function firstPick(view: QuestLogView, tab: number) {
  const quests = view.tabs[tab]?.quests ?? [];
  const owed = quests.findIndex((q) => q.state === 'owed');
  if (owed >= 0) return owed;
  return Math.max(0, quests.findIndex((q) => q.state !== 'done'));
}

/** A quest's icon in its frame: its state's, or its completing played once to done. */
function icon(sheet: SheetInfo, quest: QuestEntryView, first: boolean) {
  const node = document.createElement('div');
  node.className = 'ql-icon';
  node.style.left = `${ICON_INSET.x}px`;
  node.style.top = `${ICON_INSET.y}px`;
  node.style.width = `${sheet.frameWidth}px`;
  node.style.height = `${sheet.frameHeight}px`;
  node.style.backgroundImage = url(sheet.file);
  node.style.setProperty('--frame-width', `${sheet.frameWidth}px`);
  const frame = ICON_FRAMES[quest.state];
  node.style.backgroundPositionX = `${-frame * sheet.frameWidth}px`;
  if (first && quest.fresh) {
    node.classList.add('completing');
    node.style.setProperty('--completing-to', `${-COMPLETING_FRAMES * sheet.frameWidth}px`);
    node.style.animationDuration = `${COMPLETING_FRAMES / ICON_FPS}s`;
  }
  return node;
}

/** Under the grid: the name in the band, then the condition, the state and the reward in the lower pane. */
function details(hud: D2Hud, quest: QuestEntryView): HTMLElement[] {
  const name = box(NAME_BAND, 'ql-name');
  name.append(hud.canvas(quest.name, 'font16', 'gold', { maxWidth: NAME_BAND[2] }));
  const pane = box(TEXT_PANE, 'ql-text');
  const width = TEXT_PANE[2] - 8;
  const line = (text: string, color: Parameters<D2Hud['canvas']>[2], className: string) => {
    const node = document.createElement('div');
    node.className = className;
    node.append(hud.canvas(text, 'font16', color, { maxWidth: width, align: 'center', balance: true }));
    return node;
  };
  pane.append(line(quest.condition, 'white', 'ql-condition'));
  if (quest.status) pane.append(line(quest.status, 'white', 'ql-status'));
  const reward = line(quest.reward.text, quest.reward.color, 'ql-reward');
  if (quest.box.length) hud.hover(reward, () => quest.box);
  pane.append(reward);
  return [name, pane];
}

/** The open tab's tier on the foot's stone, in D2's font: Normal, Nightmare, Hell or Terror. */
function tierName(hud: D2Hud, name: string) {
  const node = box(TIER_BAND, 'ql-tier');
  node.append(hud.canvas(name, 'font16', 'gold', { maxWidth: TIER_BAND[2] }));
  return node;
}

function box(rect: Rect, className: string) {
  const node = document.createElement('div');
  node.className = className;
  place(node, rect);
  return node;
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

let art: Promise<QuestLogArt | null> | null = null;

/**
 * The Quest Log's art from the Town part, once, for a run that hasn't been through the camp (whose own town.json has it):
 * null for a Town part from before HOR-1632. Its few small pictures start loading with it.
 */
export function loadQuestLogArt(): Promise<QuestLogArt | null> {
  art ??= fetch(d2Url('town.json'))
    .then((response) => (response.ok ? (response.json() as Promise<{ questLog?: QuestLogArt }>) : null))
    .then((manifest) => {
      const log = manifest?.questLog ?? null;
      if (log) preloadQuestLog(log);
      return log;
    })
    .catch(() => null);
  return art;
}

/** The panel's pictures, ahead of its first opening. */
export function preloadQuestLog(log: QuestLogArt) {
  for (const file of [log.background, ...log.tabs.flat(), ...log.sockets, ...Object.values(log.icons).map((sheet) => sheet.file)]) new Image().src = asset(file);
}
