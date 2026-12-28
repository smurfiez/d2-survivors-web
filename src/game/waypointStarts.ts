// The camp's waypoint as the way into a run (HOR-1131, HOR-843): what D2's waypoint panel lists, an act tab each, as
// every start the campfire offers. Pure, for the tests; waypointPanel.ts draws it, Game.ts starts what's picked.
//
// A row is a start, under the act it starts in, as D2 lists a waypoint under its act: Act I has the new runs (Normal,
// and Nightmare and Hell where the class has them open, each saying who starts it, as the campfire's popup does,
// HOR-465, HOR-532), a saved run's CONTINUE is under the act it was saved in (HOR-314), and the Terror tiers' three
// offers (HOR-558) each under its own act, the Moo Moo Farm under Act I, whose camp it's reached from in D2. A tab with
// nothing to start is dark, as D2's are for acts not reached. The panel opens on the saved run's act; with none,
// on the first act with a tier's offer (HOR-6026), else Act I.
//
// Beside the offers, once the hero has cleared a tier, ONE row replays a cleared tier (HOR-1333, the user's design of
// 22 Oct, then his option A): "Replay a cleared tier", which opens a second panel, D2's waypoint panel again, whose five
// tabs are tiers ten at a time ("1-10" ... "41-49", the last ending at her best) and whose rows are the tiers, each a
// destination as D2 lists a waypoint, the one she last replayed lit as D2 lights the waypoint she stands at (Save's
// TerrorRecord.pick). Past fifty tiers the tabs are the five groups nearest her best, and the page arrows go back five
// groups at a time (replayPanel). Never a row a tier in the first panel.
import { FARM_NAME } from './acts/cows.ts';
import { DIFFICULTIES, DIFFICULTY_NAMES, type Difficulty } from './difficulty.ts';
import { keyHolderLine, UBER_COST } from './pandemonium.ts';
import { tierLevel } from './terror.ts';
import { PIT } from './pit.ts';

/**
 * What a row starts: the hero's saved run (or with `whose` a retired copy's playing out, HOR-2275), a difficulty's Act I,
 * a tier's offer, a replay of a cleared tier (HOR-1333), or the replay panel itself (`replays`, which starts nothing).
 */
export type WaypointStart =
  | { kind: 'continue'; whose?: number }
  | { kind: 'new'; difficulty: Difficulty }
  | { kind: 'terror'; offer: number }
  | { kind: 'replay'; tier: number }
  | { kind: 'replays' }
  | { kind: 'training' }
  | { kind: 'craft' }
  | { kind: 'siege'; infernal: boolean };

/** The replay row's tiers (HOR-1333): 1 to the highest her climb has cleared (HOR-2512: her best but after a restart), the one last replayed, and a tier's hover box's lines. */
export interface ReplayPicker {
  max: number;
  last?: number;
  hover: (tier: number) => string[];
}

/** The replay panel's tiers a tab, and its tabs (HOR-1333): ten, and the waypoint panel's five. */
export const REPLAY_GROUP = 10;
export const REPLAY_TABS = 5;

/** Where the replay panel stands: its page of tabs (0 the newest, nearest her best) and the tab open on it. */
export interface ReplayAt {
  page: number;
  tab: number;
}

/** The tier groups of ten up to `best`, oldest first: 1-10, 11-20, ..., the last ending at `best` (41-49). */
export function replayGroups(best: number): { first: number; last: number }[] {
  return Array.from({ length: Math.ceil(Math.max(0, best) / REPLAY_GROUP) }, (_, i) => ({ first: i * REPLAY_GROUP + 1, last: Math.min(best, (i + 1) * REPLAY_GROUP) }));
}

/** How many pages of five tabs the groups make: one up to fifty tiers. */
export const replayPages = (best: number) => Math.max(1, Math.ceil(replayGroups(best).length / REPLAY_TABS));

/**
 * Page `page`'s groups, in the tabs' order: page 0 the five nearest `best`, each page past it the five before, the
 * oldest page what's left (1-10 to 31-40 for a best of 87, its fifth tab dark).
 */
export function replayPage(best: number, page: number) {
  const groups = replayGroups(best);
  const end = groups.length - page * REPLAY_TABS;
  return groups.slice(Math.max(0, end - REPLAY_TABS), Math.max(0, end));
}

/** Where tier `tier` is: its page and tab. */
export function replayAt(best: number, tier: number): ReplayAt {
  const groups = replayGroups(best);
  const group = Math.max(0, Math.min(groups.length - 1, Math.ceil(tier / REPLAY_GROUP) - 1));
  const page = Math.floor((groups.length - 1 - group) / REPLAY_TABS);
  const first = group * REPLAY_GROUP + 1;
  return { page, tab: Math.max(0, replayPage(best, page).findIndex((g) => g.first === first)) };
}

/** Where the replay panel opens: on the tier she last replayed, else on her best's group (the newest tab). */
export const replayOpens = (picker: ReplayPicker) => replayAt(picker.max, picker.last !== undefined && picker.last <= picker.max ? picker.last : picker.max);

export interface ReplayPanel {
  /** Its five tabs: a group's name ("41-49") and its tiers as rows, each a destination; a tab past the groups is dark. */
  tabs: { label: string; rows: WaypointRow[] }[];
  /** Whether the page arrows go to older groups, and back to newer ones. */
  older: boolean;
  newer: boolean;
}

/** The replay panel at `at` (HOR-1333): its page's groups as tabs, each tier a row, the last replayed lit (`current`). */
export function replayPanel(picker: ReplayPicker, at: ReplayAt): ReplayPanel {
  const groups = replayPage(picker.max, at.page);
  const tabs = Array.from({ length: REPLAY_TABS }, (_, i) => {
    const group = groups[i];
    if (!group) return { label: '', rows: [] };
    const rows: WaypointRow[] = [];
    for (let tier = group.first; tier <= group.last; tier++) {
      rows.push({ start: { kind: 'replay', tier }, label: `Terror ${tier}`, line: null, hover: picker.hover(tier), open: true, ...(tier === picker.last && { current: true }) });
    }
    return { label: group.first === group.last ? `${group.first}` : `${group.first}-${group.last}`, rows };
  });
  return { tabs, older: at.page < replayPages(picker.max) - 1, newer: at.page > 0 };
}

export type RowColor = 'white' | 'gold' | 'blue' | 'grey';

export interface WaypointRow {
  start: WaypointStart;
  /** Its name, as D2 names a waypoint: "Normal", "Continue", "Terror 7". */
  label: string;
  /** One line under it, or null: who starts it, where the run was saved, an offer's affixes. */
  line: { text: string; color: RowColor } | null;
  /** Its hover box's lines (a tier's monster level and pay): a mouse's only. */
  hover: string[];
  /** False for a difficulty the class hasn't opened yet: greyed, crossed out, not to be taken. */
  open: boolean;
  /** The replay row's tiers (HOR-1333): a click opens the replay panel on them. */
  replay?: ReplayPicker;
  /** The replay panel's last replayed tier (HOR-1333): lit, as D2 lights the waypoint she stands at. */
  current?: true;
}

export interface WaypointTab {
  /** 0-4, Act I to Act V. */
  act: number;
  rows: WaypointRow[];
}

export interface WaypointView {
  /** All five acts' tabs, Act I first; a tab with no rows is dark. */
  tabs: WaypointTab[];
  /** The tab it opens on. */
  first: number;
  /**
   * Whether a new start ends the hero's saved run (the campfire's NEW RUN, HOR-314): then a new run's row asks for a
   * second click first.
   */
  replaces: boolean;
  /**
   * What ending it costs, said on that second click (HOR-2243): a tier run's end is a tier death, her level kept
   * (HOR-2607); a Normal to Hell run's sends her back to her bank's level where it stands above it, or on a first climb,
   * with no Baal yet to bank her at, to level 1 (`backTo`, HOR-7682). Null where it costs only its place, or none saved.
   */
  cost: { tier: true; spent?: 'organs' | 'keys' } | { backTo: number } | null;
  /**
   * Hardcore's (HOR-3540, hcLife.ts rankWarning): why a start now would leave her unranked for good (the leaderboard
   * can't be reached, or SEND MY RUNS is off), asked as a row is clicked; null when it wouldn't. Then the row asks a
   * second click. Unset in Softcore.
   */
  unranked?: () => string | null;
}

export interface WaypointInput {
  /** 'terror': open on the first tab with a tier's offer (back from a tier, HOR-558), not the saved run's; with no saved run it does anyway (HOR-6026). */
  focus?: 'terror' | null;
  /** The class's name, for who starts a difficulty: "your level-48 Sorceress". */
  name: string;
  /**
   * The hero's saved run: the act it was saved at (0-4), its difficulty's or tier's name, the hero's level; whether it's
   * a tier's, and the level its end sends her back to (`back`, meta.ts runEndBack: 1 on a first climb, before her first
   * Baal; her bank's for a Normal to Hell run above it, HOR-7682), null or unset where it costs no level.
   */
  saved: { act: number; difficulty: string; level: number; tier?: boolean; back?: number | null; spent?: 'organs' | 'keys' } | null;
  /** Retired copies' saved runs that play out once (HOR-2275), as `saved`, each with its place among the retired. */
  others?: { act: number; difficulty: string; level: number; whose: number }[];
  /** The difficulties the class has open. */
  open: readonly Difficulty[];
  /**
   * The level the class's hero starts `difficulty` at (HOR-2240: her bank's, with a saved tier run the start ends banked
   * over it, HOR-2607, HOR-7682), or null where she starts afresh at level 1.
   */
  kept: (difficulty: Difficulty) => number | null;
  /** The class's Terror tiers, while they're open: the tier, its lines, and its three offers. */
  terror: {
    tier: number;
    /** "Terror tier 7: monster level 92", and what the offers pay. */
    hover: string[];
    /**
     * Each offer: its act, the farm, or a Pandemonium level (HOR-6176) or Uber Tristram (HOR-6185) by its name, with what
     * it takes, and its affixes.
     */
    offers: {
      /** The row it starts by (cowLevel.ts offersShown: a set's past the three offers, HOR-8160); unset, its place. */
      row?: number;
      act: number;
      cow: boolean;
      uber?: string;
      cost?: string;
      affixes: string;
      /** The tier it plays at, where not the open one: an uber's past terror.ts UBER_TIER_CAP (HOR-6485), with its own hover box. */
      tier?: number;
      hover?: string[];
    }[];
    /** The replay row's picker, once she has cleared a tier (HOR-1333); null before. */
    replay?: ReplayPicker | null;
  } | null;
  /**
   * The training ground (HOR-3185, trainingGround.ts): the hero's level as she stands and her open tier, once the Terror
   * tiers are open; null before, when its row is greyed and says what opens it. Unset, no row (a page without it).
   */
  training?: { level: number; tier: number } | null;
  /**
   * The Siege (HOR-8155, siege/siege.ts), once Hell's Baal has opened it as he opens the tiers: the hero's level, each
   * row's best run said as its line ("Best: Terror 87 · 52:10"), and whether The Infernal Siege is open (Terror 300 cleared, HOR-8728; till then 25 minutes
   * survived). Null before, when its rows are greyed and say what opens them. Unset, no rows (a page without it).
   */
  siege?: { level: number; best: string | null; infernal: boolean; tierBest?: number } | null;
}

/** The Pit's rules in a plain tier offer's hover (HOR-8740; pit.ts pitTier). */
export const PIT_RULES = 'Only the boss drops items and gold · a death costs a tier';

/** The replay row's name (HOR-1333). */
export const REPLAY_LABEL = 'Replay a cleared tier';

/** What opens a closed difficulty, under its greyed row (HOR-2393): the Baal of the one below it. */
export const OPENS: Record<Difficulty, string> = {
  normal: '',
  nightmare: "Beat Normal's Baal to open",
  hell: "Beat Nightmare's Baal to open",
};

/** The training ground's row (HOR-3185), on Act V's tab, the Arreat Summit's. */
export const TRAINING_LABEL = 'Training Ground';

/** What opens it, under its greyed row: the Terror tiers, which Hell's Baal opens (the owner, 29 Oct). */
export const TRAINING_OPENS = "Beat Hell's Baal to open";

/** The Siege's rows (HOR-8155), on Act V's tab under the Worldstone Keep, and what opens them. */
export const SIEGE_LABEL = 'The Siege';
export const INFERNAL_LABEL = 'The Infernal Siege';
export const SIEGE_OPENS = "Beat Hell's Baal to open";
export const INFERNAL_ROW_OPENS = 'Clear Terror 300 to open';

/** Five acts. */
const ACTS = 5;

/** The waypoint's panel for a hero: every start the campfire offers, each under the act it starts in. */
export function waypointStarts(input: WaypointInput): WaypointView {
  const tabs: WaypointTab[] = Array.from({ length: ACTS }, (_, act) => ({ act, rows: [] }));
  const { saved, terror } = input;
  if (saved) {
    tabs[clampAct(saved.act)].rows.push({
      start: { kind: 'continue' },
      label: 'Continue',
      line: { text: `${saved.difficulty}, level ${saved.level}`, color: 'gold' },
      hover: [],
      open: true,
    });
  }
  for (const other of input.others ?? []) {
    tabs[clampAct(other.act)].rows.push({
      start: { kind: 'continue', whose: other.whose },
      label: 'Continue',
      line: { text: `Your other ${input.name}, level ${other.level}, once`, color: 'gold' },
      hover: [`${other.difficulty}, level ${other.level}`],
      open: true,
    });
  }
  for (const difficulty of DIFFICULTIES) {
    const open = input.open.includes(difficulty);
    // Every row takes the one hero (HOR-2240), from her bank; a new hero at level 1 on Normal says nothing.
    const level = open ? input.kept(difficulty) : null;
    // A closed one says what opens it (HOR-2393): a restart shut it, or she hasn't got there yet.
    const line = !open ? { text: OPENS[difficulty], color: 'grey' as const } : level !== null ? { text: `Your level-${level} ${input.name}`, color: 'gold' as const } : difficulty === 'normal' ? null : { text: 'A new hero at level 1', color: 'white' as const };
    tabs[0].rows.push({ start: { kind: 'new', difficulty }, label: DIFFICULTY_NAMES[difficulty], line, hover: [], open });
  }
  terror?.offers.forEach((offer, i) => {
    // A Pandemonium level's (HOR-6176) under its uber's act, by its name, what it takes in its hover box; Uber
    // Tristram's (HOR-6185) under Act I's.
    tabs[offer.cow ? 0 : clampAct(offer.act)].rows.push({
      start: { kind: 'terror', offer: offer.row ?? i },
      label: offer.cow ? FARM_NAME : offer.uber ? `${offer.uber} · Terror ${offer.tier ?? terror.tier}` : `Terror ${terror.tier}`,
      line: offer.affixes ? { text: offer.affixes, color: 'blue' } : null,
      // A tier's own act's key holder (HOR-6490): "The Countess may drop a Key of Terror" on Acts I, II and V.
      // A plain tier's the Pit's rules too (HOR-8740: no line anywhere said them; a returning player took drops for broken),
      // while they hold (pit.ts PIT: off since HOR-8852, a tier drops loot all run again).
      hover: offer.uber ? [...(offer.hover ?? terror.hover), offer.cost ?? UBER_COST] : [...terror.hover, ...(offer.cow ? [] : [PIT.on ? PIT_RULES : null, keyHolderLine(offer.act)].filter((line): line is string => !!line))],
      open: true,
    });
  });
  // The replay row (HOR-1333): one, under the offers on the first tab that has one, where the panel opens back from a tier.
  const replay = terror?.replay;
  if (replay && replay.max >= 1) {
    const tab = tabs.find((t) => t.rows.some((row) => row.start.kind === 'terror')) ?? tabs[0];
    tab.rows.push({ start: { kind: 'replays' }, label: REPLAY_LABEL, line: { text: replay.max > 1 ? `Terror 1-${replay.max}` : 'Terror 1', color: 'white' }, hover: [], open: true, replay });
  }
  // The Siege (HOR-8155): on Act V's tab, under the Worldstone Keep, as the owner placed it; The Infernal Siege under it,
  // greyed till the class's hero has cleared Terror 300 (HOR-8728). A start of either ends a saved run as any row does.
  if (input.siege !== undefined) {
    const siege = input.siege;
    const yours = siege ? `Your level-${siege.level} ${input.name}` : null;
    tabs[ACTS - 1].rows.push({
      start: { kind: 'siege', infernal: false },
      label: SIEGE_LABEL,
      line: siege ? { text: siege.best ?? `${yours} · from Terror 1`, color: 'gold' } : { text: SIEGE_OPENS, color: 'grey' },
      hover: siege
        ? [
            'One long run from Terror 1, its tier climbing with the clock',
            'Loot, gold and keys drop all run, and each act boss opens a portal home',
            // What a run holds that the row never said (HOR-8740, HOR-8626).
            'Each act boss opens three ways on, and a stash chest in Softcore',
            'Kills fill a bar of boons for the run',
            // What ends a run, said plainly (HOR-9026: players took the gate's fall for a bug or a server kick).
            'If monsters fill the field for a minute, the gate falls and the run ends',
            ...(siege.infernal ? [] : ['Clear Terror 300 to open The Infernal Siege']),
          ]
        : [],
      open: !!siege,
    });
    tabs[ACTS - 1].rows.push({
      start: { kind: 'siege', infernal: true },
      label: INFERNAL_LABEL,
      // Closed, how far the hero is toward it (HOR-8740): "Clear Terror 300 to open · best Terror 187".
      line: siege?.infernal
        ? { text: `${yours} · Terror 300`, color: 'gold' }
        : { text: siege ? (siege.tierBest ? `Clear Terror 300 to open · best Terror ${siege.tierBest}` : INFERNAL_ROW_OPENS) : SIEGE_OPENS, color: 'grey' },
      hover: siege ? ['The Siege from Terror 300, harder at every minute', 'Better items and more keys', ...(siege.infernal ? [] : [INFERNAL_ROW_OPENS])] : [],
      open: !!siege?.infernal,
    });
  }
  // The training ground (HOR-3185): last on Act V's tab, not a run, so it ends no saved run and asks no second click.
  if (input.training !== undefined) {
    const training = input.training;
    tabs[ACTS - 1].rows.push({
      start: { kind: 'training' },
      label: TRAINING_LABEL,
      line: training ? { text: `Your level-${training.level} ${input.name} · Terror ${training.tier}`, color: 'gold' } : { text: TRAINING_OPENS, color: 'grey' },
      hover: training ? ['Target dummies that never attack, to measure your damage', 'No experience, drops or deaths, and nothing for the ladder'] : [],
      open: !!training,
    });
  }
  // It opens on the tiers' offers back from a tier, and with no saved run to go back to (HOR-6026: after Hell's Baal it
  // opened on Act I, where the offers, 3 of the 5 acts, often have no row, and a player found no Terror run at all).
  const tiers = input.focus === 'terror' || !saved ? tabs.findIndex((tab) => tab.rows.some((row) => row.start.kind === 'terror')) : -1;
  // A saved Uber Tristram or Pandemonium run holds the organs or keys spent on it (HOR-8176): ending it loses them.
  const cost = saved?.tier ? { tier: true as const, ...(saved.spent && { spent: saved.spent }) } : saved?.back != null ? { backTo: saved.back } : null;
  return { tabs, first: tiers >= 0 ? tiers : saved ? clampAct(saved.act) : 0, replaces: !!saved, cost };
}

/**
 * The one-time notice as Hell's Baal first opens the tiers for a class: where they start, and what one is. It names the
 * camp's waypoint (HOR-6026), where terror.ts terrorNote still names the campfire HOR-1131 replaced; terror.ts is a
 * tuning file, so that one stays till the owner's session retires it.
 */
export function terrorOpenNote(name: string, level: number) {
  return {
    title: 'The Terror tiers are open',
    text: `The camp's waypoint now lists Terror tier 1 for your level-${level} ${name}, under the act it starts in: one act of Hell at monster level ${tierLevel(1)}. Clear it to open the next. The Siege waits on Act V's tab.`,
  };
}

/** Whether a tab has anything to start: a dark one can't be opened. */
export const tabOpen = (tab: WaypointTab) => tab.rows.some((row) => row.open);

function clampAct(act: number) {
  return Math.max(0, Math.min(ACTS - 1, Math.floor(act)));
}
