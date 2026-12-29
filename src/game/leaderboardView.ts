// The leaderboard's window as data (HOR-2716, docs/design/2026-10-24-leaderboards.md#in-the-game): what each of its tabs
// shows from the API's answers (src/leaderboard/api.ts), as rows of a table across D2's ladder window
// (leaderboardPanel.ts draws them): Normal, Nightmare and Hell's boards, Terror's board of one tier with its strip of
// tiers in the window's head, each of every class or of one (HOR-3520, the row of classes under the head), and the
// player's own settings. The book opens on the camp's mode (HOR-3541): Hardcore's camp reads Hardcore's boards
// (`hc-normal`... `hc-tier-N`) and has one tab more, the Hardcore ladder (D2's Battle.net ladder by experience, the dead
// in red, the unranked apart with why), of every class or of one as the boards are. The Find tab (HOR-4132): a player
// found by name, and her runs in the camp's mode. Pure, for the tests; the run inspected is its own
// (leaderboardInspect.ts).
import { wholeNumber } from './numberText.ts';
import type { BoardResponse, BoardRow, FindResponse, FoundPlayer, LadderResponse, LadderRow, PlayerResponse, TiersResponse } from '../leaderboard/api.ts';
import type { Why } from '../leaderboard/climb.ts';
import type { LifeWhy } from '../leaderboard/life.ts';
import { HC_PREFIX, plainBoard, type Flag } from '../leaderboard/record.ts';
import type { LbClass } from '../leaderboard/rules.ts';
import { graveLines } from './campGraves.ts';
import { ROSTER, type ClassName } from './classes/index.ts';
import type { Standing } from './saveCheck.ts';
import { formatTime } from './hud.ts';
import { isChinese, language, tr } from './lang/index.ts';

/**
 * Its tabs, along the table's top as D2's ladder's: the tiers, a player found by name (HOR-4132) and the player's own.
 * The boards are Terror's alone (HOR-5970): the difficulties' tabs are gone, and The Siege's (HOR-8155) too, unranked
 * since HOR-8821 (the owner's 30 Nov: "i specifically asked you to have lb only for TZ").
 */
export const LB_TABS = ['terror', 'find', 'you'] as const;
/** Hardcore's (HOR-3541): its boards, and its ladder before the search and the player's own. */
export const HC_TABS = ['terror', 'ladder', 'find', 'you'] as const;
export type LbTab = (typeof HC_TABS)[number];
export const TAB_NAMES: Record<LbTab, string> = { terror: 'Terror', ladder: 'By level', find: 'Find', you: 'You' };
/** A difficulty's name, for a run from before the boards were Terror's alone. */
const DIFFICULTY_NAMES = { normal: 'Normal', nightmare: 'Nightmare', hell: 'Hell' } as const;
/** The book's tabs in a mode's camp. */
export const tabsOf = (hc: boolean | undefined): readonly LbTab[] => (hc ? HC_TABS : LB_TABS);

/** The table's headings, as D2's ladder heads its columns. */
export const HEADINGS = { name: 'Name', class: 'Class', level: 'Level', build: 'Build', time: 'Time', date: 'Date' } as const;
/** The Hardcore ladder's (HOR-3541), in the build's, time's and date's places: her experience, deepest tier, and death. */
export const LADDER_HEADINGS = { xp: 'Experience', deep: 'Terror', date: 'Fell' } as const;

/**
 * The boards' classes (HOR-3520): every class, as D2's ladder's Overall tab, then each class, as its class tabs; in the
 * camp's order. The Warlock's where his D2R is installed (ROSTER has him only there), as the server ranks his runs
 * (HOR-9511).
 */
export const LB_CLASSES: (LbClass | null)[] = [null, ...ROSTER.map((c) => c.id as LbClass)];

/** Tiers a strip: Terror's ten, as the replay panel groups them (HOR-1333). */
export const TIERS_A_STRIP = 10;

export type LbColor = 'white' | 'gold' | 'grey' | 'red' | 'blue';
export type HoverText = { text: string; color: LbColor };

/** A run's cells across the table. */
export interface RunCells {
  rank: string;
  name: string;
  nameColor: LbColor;
  /** Her class's name, in the game's language. */
  cls: string;
  classId: LbClass;
  level: string;
  time: string;
  date: string;
  /** Her build at a glance: her skills' icons, the highest first, each named on hover. */
  build: { id: string; name: string; level: number }[];
  /**
   * A hero on the Hardcore ladder (HOR-3541), in the build's and time's places: her experience and her deepest Terror
   * tier (the date's is the day she fell, for the dead).
   */
  ladder?: { xp: string; deep: string };
}

/** One row of the table: a run's cells, or a line that says something (a setting, a note). */
export interface LbRow {
  /** What a click does. */
  act:
    | { kind: 'run'; id: string }
    | { kind: 'name' }
    | { kind: 'retry' }
    // The Find tab's (HOR-4132): its field, a player found, back to what was found.
    | { kind: 'find' }
    | { kind: 'player'; id: string }
    | { kind: 'unfind' }
    | { kind: 'none' };
  run: RunCells | null;
  /** A line's words (a run's: her name, for its label). */
  label: string;
  labelColor: LbColor;
  /** What a setting is set to, or a note's second line. */
  line: HoverText | null;
  /** D2's red mark at a flagged run's end; its hover says why. */
  marked?: boolean;
  hover: HoverText[];
}

/** Where the window stands. */
export interface LbState {
  tab: LbTab;
  /** The board's page, from 0. */
  page: number;
  /** Terror's tier, or null before the tiers are known. */
  tier: number | null;
  /** The strip of tiers shown, from 0 (tiers 1-10), or null: the strip with the tier. */
  strip: number | null;
  /** The class the boards show, or null for every class (HOR-3520). */
  cls: LbClass | null;
  /** The name row being typed into. */
  naming: boolean;
  /** The camp's mode (HOR-3541): Hardcore's boards and its ladder. */
  hc?: boolean;
  /** The ladder's filter: the living alone. */
  living?: boolean;
  /** The Find tab's (HOR-4132): its field being typed into, the name searched (name.ts findKey's) and the player opened. */
  finding?: boolean;
  search?: string | null;
  found?: string | null;
}

/** What the window shows, as far as it's loaded. */
export interface LbData {
  boards: Map<string, BoardResponse>;
  tiers: TiersResponse | null;
  /** A request that got no answer: the window says it can't reach the server. */
  offline: boolean;
  /** The player's own public id (her rows in gold), or null before she has sent a run. */
  me: string | null;
  /** The Hardcore ladder (HOR-3541), by its filter (`all`, `living`), as it loads. */
  ladder?: Map<string, LadderResponse>;
  /** The Find tab's (HOR-4132): the players found by each name searched, and each player's runs opened, by her id. */
  finds?: Map<string, FindResponse>;
  players?: Map<string, PlayerResponse>;
}

/** What the You tab shows (HOR-7091): the account's name. The book is an online page's alone (HOR-7493), so nothing of
 * the device's (SEND MY RUNS, what waited to be sent, whether her runs ranked) is shown since HOR-7529. Under it, the
 * account's clears not proven yet, newest first (HOR-7811: GET /players/<own id>'s `checking` runs), as they load. */
export interface LbSettings {
  name: string | null;
  pending?: (BoardRow & { board: string })[];
}

export const className = (cls: ClassName) => ROSTER.find((c) => c.id === cls)?.name ?? cls;

/**
 * The board's key the window's state reads: a difficulty's, or Terror's tier's, in Hardcore's camp its own (HOR-3541),
 * and its class's query with one picked (HOR-3520).
 */
export function boardOf(state: Pick<LbState, 'tab' | 'tier' | 'hc'> & { cls?: LbClass | null }): string | null {
  const mode = state.hc ? HC_PREFIX : '';
  const board = state.tab === 'terror' ? (state.tier ? `${mode}tier-${state.tier}` : null) : state.tab === 'you' || state.tab === 'ladder' || state.tab === 'find' ? null : `${mode}${state.tab}`;
  return board && state.cls ? `${board}?class=${state.cls}` : board;
}

/**
 * The API path for a board: its runs, never a flagged one (HOR-2866: the service leaves them out); a class's are each
 * player's best with it, ranked among that class's alone.
 */
export const boardPath = (key: string) => `/boards/${key}`;
/** The tiers with runs, the camp's mode's (HOR-3541). */
export const tiersPath = (hc: boolean | undefined) => (hc ? '/tiers?mode=hc' : '/tiers');
/** The Hardcore ladder (HOR-3541), all of it or the living alone. */
export function ladderPath(state: Pick<LbState, 'living'> & { cls?: LbClass | null }) {
  const query = [state.living && 'living=1', state.cls && `class=${state.cls}`].filter(Boolean).join('&');
  return query ? `/hc/ladder?${query}` : '/hc/ladder';
}
/** The ladder's answer the window's filter and class read: 'all' or 'living', ':<class>' after with one picked (HOR-3520). */
export const ladderOf = (state: Pick<LbState, 'living'> & { cls?: LbClass | null }): string => `${state.living ? 'living' : 'all'}${state.cls ? `:${state.cls}` : ''}`;

/** The players with a name that holds `key` (HOR-4132), in the camp's mode. */
export const findPath = (key: string, hc: boolean | undefined) => `/players?name=${encodeURIComponent(key)}${hc ? '&mode=hc' : ''}`;
/** A player's runs, in the camp's mode. */
export const playerPath = (id: string, hc: boolean | undefined) => `/players/${encodeURIComponent(id)}${hc ? '?mode=hc' : ''}`;

/** A run's date, short, in the game's language: "24 Oct", "10월 24일", "10月24日". */
export function shortDate(iso: string, lang = language()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  if (isChinese(lang)) return `${date.getMonth() + 1}月${date.getDate()}日`;
  return lang === 'ko' ? `${date.getMonth() + 1}월 ${date.getDate()}일` : `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A flag in a few words, for the mark's hover and the inspected hero's marks (integrity.ts FLAG_TEXT has the long ones). */
export const FLAG_SHORT: Record<Flag, string> = {
  points: "More stat points than D2 gives at the hero's level",
  attributes: "Attributes that don't add up",
  level: 'A level no hero can have',
  time: 'Faster than the bosses come',
  gear: "Gear this hero can't wear",
  skills: "Skills this hero can't have",
  merc: 'A mercenary no hire can be',
};

/**
 * Why a run is on its tier's unverified list (HOR-3060, climb.ts WHYS), in a few words: its row's hover, and the inspected
 * hero's marks.
 */
export const WHY_SHORT: Record<Why, string> = {
  chain: 'Sent without its climb record',
  gap: 'The tier below was never recorded',
  hash: 'Climb record changed outside the game',
  clock: "Play time doesn't match the climb",
  date: 'Cleared faster than the tiers can be played',
  band: 'Far stronger than any other of its class',
  items: "Wears an item the save couldn't have had yet",
  restored: 'Played from an older copy of the save',
  // A Hardcore hero's, for good (HOR-3540, life.ts LIFE_WHYS).
  offline: 'A run started without reaching the leaderboard',
  edited: "This hero's save was changed outside the game",
  dead: 'Played after this hero died',
  unseen: 'Not seen as it was played',
  chase: "Wears or used an uber item the leaderboard never saw found",
};

/**
 * The line over why a run isn't ranked: its Terror tier's climb (HOR-3060); a Hardcore run's (HOR-3541) its hero's life or
 * climb, as the service keeps either on every one of Hardcore's boards. The reasons under it say which (HOR-3905).
 */
export const notRanked = (hc: boolean) => (hc ? 'Not ranked' : 'Not ranked on this tier');

/** The line over the unranked runs and heroes: what each one's mark holds (HOR-3905). */
const UNRANKED_NOTE = "Each one's mark says why";

/**
 * The online boards show proven clears alone (HOR-7811, the owner's call after the beta of 12 Nov: "the whole current
 * messaging is impossible to understand"). A clear whose replay hasn't agreed yet shows nowhere public; its own player
 * sees it on the You tab with one word, PENDING, and no rank. A refused run is never told apart (shadow hiding,
 * online/src/boards.ts): to its player it ranks as a proven one would.
 */
export const PENDING = 'Pending';

/** A run's row: her rank, name (or class), class, level, build, time and date. */
export function runRow(row: BoardRow, me: string | null, hc = false): LbRow {
  const who = row.name ?? className(row.class);
  const mine = !!me && row.player === me;
  const flagged = row.flags.length > 0;
  return {
    act: { kind: 'run', id: row.id },
    run: {
      rank: String(row.rank),
      name: who,
      nameColor: mine ? 'gold' : 'white',
      cls: tr(className(row.class)),
      classId: row.class,
      level: String(row.level),
      time: formatTime(row.time),
      date: shortDate(row.endedAt),
      build: row.build ?? [],
    },
    label: who,
    labelColor: mine ? 'gold' : 'white',
    line: null,
    ...((flagged || row.why) && { marked: true }),
    hover: [
      ...(row.why ? [{ text: notRanked(hc), color: 'red' as const }, ...row.why.map((w) => ({ text: WHY_SHORT[w], color: 'red' as const }))] : []),
      ...(row.glow ? [{ text: 'Restarted at 99', color: 'gold' as const }] : []),
      ...(row.replay ? [{ text: 'A replay of a cleared tier', color: 'white' as const }] : []),
      ...row.flags.map((f) => ({ text: FLAG_SHORT[f], color: 'red' as const })),
    ],
  };
}

/** An unverified run's row (HOR-3060): as a run's, with no rank, and why on its hover. */
function unverifiedRow(row: BoardRow, me: string | null, hc = false): LbRow {
  const out = runRow(row, me, hc);
  return { ...out, run: out.run && { ...out.run, rank: '' } };
}

/** A skill's hover on a row's build: its name and level, as the skill bar names a slot. */
export const buildHover = (skill: { name: string; level: number }): HoverText[] => [
  { text: skill.name, color: 'blue' },
  { text: `Level ${skill.level}`, color: 'white' },
];

/** "1 run", "12 runs". */
const runs = (n: number) => (n === 1 ? '1 run' : `${n} runs`);

/** A row that says something and does nothing (or tries again). */
const note = (label: string, line: string | null, act: LbRow['act'] = { kind: 'none' }): LbRow => ({ act, run: null, label, labelColor: 'grey', line: line ? { text: line, color: 'grey' } : null, hover: [] });

/**
 * The rows of the board on screen, `per` a page: its page of runs, or why there are none; with the Find tab's head row
 * on every page, `per` the runs a page holds, for its page line (HOR-4760).
 */
export function boardRows(state: LbState, data: LbData, per: number): { rows: LbRow[]; pages: number; total: number; per?: number } {
  if (state.tab === 'ladder') return ladderRows(state, data, per);
  if (state.tab === 'find') return findRows(state, data, per);
  const key = boardOf(state);
  if (state.tab === 'terror' && data.tiers && data.tiers.highest === 0) return { rows: [note('No tier cleared yet', 'The first clear comes here')], pages: 1, total: 0 };
  const board = key ? data.boards.get(key) : undefined;
  if (!board) {
    if (data.offline) return { rows: [note("Can't reach the leaderboard", 'Click to try again', { kind: 'retry' })], pages: 1, total: 0 };
    return { rows: [note('Loading…', null)], pages: 1, total: 0 };
  }
  // A tier's unverified runs (HOR-3060) after its board's, under a line that says what they are. The online boards'
  // runs being checked (`checking`) aren't shown (HOR-7811): proven clears alone, the player's own pending on the You tab.
  const unverified = board.unverified ?? [];
  const all = [
    ...board.rows.map((r) => runRow(r, data.me, state.hc)),
    // Hardcore's on every board (HOR-3540): a hero the leaderboard didn't see whole, or a tier her climb doesn't earn.
    ...(unverified.length ? [state.hc ? note('Unranked runs', UNRANKED_NOTE) : note('Unverified runs', UNRANKED_NOTE)] : []),
    ...unverified.map((r) => unverifiedRow(r, data.me, state.hc)),
  ];
  const pages = Math.max(1, Math.ceil(all.length / per));
  const page = Math.min(state.page, pages - 1);
  const shown = all.slice(page * per, (page + 1) * per);
  if (!shown.length) return { rows: [note('No runs yet', 'The first clear comes here')], pages, total: 0 };
  return { rows: shown, pages, total: board.rows.length + unverified.length };
}

/** A hero's experience as D2's ladder writes it: 1,234,567. */
export const xpText = (xp: number) => wholeNumber(Math.floor(xp));

/**
 * Why a Hardcore hero isn't ranked (HOR-3541, life.ts LIFE_WHYS), in a few words: her unranked row's hover. WHY_SHORT's
 * words, which fit the hero as well as the run (HOR-3905).
 */
export const HERO_WHY: Record<LifeWhy, string> = {
  offline: WHY_SHORT.offline,
  restored: WHY_SHORT.restored,
  edited: WHY_SHORT.edited,
  dead: WHY_SHORT.dead,
};

/** A ladder level past what her seen acts could give (HOR-3706, LadderRow.odd), on her row's hover. */
export const ODD_LINE = 'A higher level than the runs the leaderboard saw can give';

/** Where a dead hero fell, as her grave says it (campGraves.ts graveLines): the place, what slew her, the day. */
export const fellLines = (row: Pick<LadderRow, 'class' | 'level' | 'dead'>): string[] =>
  row.dead ? graveLines({ ...row.dead, cls: row.class, level: row.level }).slice(1) : [];

/**
 * A hero's row on the Hardcore ladder (HOR-3541): her rank, name, class, level, experience and deepest tier; the dead
 * in red as D2's Hardcore ladder shows them, where she fell and what killed her on its hover, the day in the date's
 * place; an unranked hero with no rank and why on its hover. A click opens her latest clear on the character screen.
 */
export function ladderRow(row: LadderRow, me: string | null): LbRow {
  const who = row.name ?? className(row.class);
  const mine = !!me && row.player === me;
  const color: LbColor = row.dead ? 'red' : mine ? 'gold' : 'white';
  return {
    act: row.run ? { kind: 'run', id: row.run } : { kind: 'none' },
    run: {
      rank: row.why ? '' : String(row.rank),
      name: who,
      nameColor: color,
      cls: tr(className(row.class)),
      classId: row.class,
      level: String(row.level),
      time: '',
      date: row.dead ? shortDate(new Date(row.dead.at * 1000).toISOString()) : '',
      build: [],
      ladder: { xp: xpText(row.xp), deep: row.deep ? String(row.deep) : '-' },
    },
    label: who,
    labelColor: color,
    line: null,
    ...((row.why || row.odd) && { marked: true }),
    hover: [
      ...(row.why ? [{ text: 'Not ranked', color: 'red' as const }, { text: HERO_WHY[row.why], color: 'red' as const }] : []),
      // Past what the acts the leaderboard saw her play could give (HOR-3706): ranked as she said it, marked.
      ...(row.odd ? [{ text: 'Possibly odd', color: 'gold' as const }, { text: ODD_LINE, color: 'gold' as const }] : []),
      ...(row.dead ? [{ text: 'Dead', color: 'red' as const }, ...fellLines(row).map((text) => ({ text, color: 'white' as const }))] : []),
      ...(row.deep ? [{ text: `Deepest: Terror ${row.deep}`, color: 'white' as const }] : []),
      ...(row.run ? [] : [{ text: 'No clear yet to open', color: 'grey' as const }]),
    ],
  };
}

/** The ladder's rows on screen, `per` a page: the ranked, then the unranked under a line that says what they are. */
export function ladderRows(state: LbState, data: LbData, per: number): { rows: LbRow[]; pages: number; total: number } {
  const ladder = data.ladder?.get(ladderOf(state));
  if (!ladder) {
    if (data.offline) return { rows: [note("Can't reach the leaderboard", 'Click to try again', { kind: 'retry' })], pages: 1, total: 0 };
    return { rows: [note('Loading…', null)], pages: 1, total: 0 };
  }
  const all = [
    ...ladder.rows.map((r) => ladderRow(r, data.me)),
    ...(ladder.unranked.length ? [note('Unranked heroes', UNRANKED_NOTE)] : []),
    ...ladder.unranked.map((r) => ladderRow(r, data.me)),
  ];
  if (!all.length) return { rows: [note(state.living ? 'No living hero yet' : 'No hero yet', 'The first Hardcore run comes here')], pages: 1, total: 0 };
  const pages = Math.max(1, Math.ceil(all.length / per));
  const page = Math.min(state.page, pages - 1);
  return { rows: all.slice(page * per, (page + 1) * per), pages, total: ladder.rows.length + ladder.unranked.length };
}

/**
 * A page `per` rows long of `head` over `rest` (HOR-4760): the head on every page, the rest `per - 1` a page; its rows,
 * how many pages, and that `per - 1`, the rows the page line counts by.
 */
function headed(head: LbRow, rest: LbRow[], page: number, per: number) {
  const each = Math.max(1, per - 1);
  const pages = Math.max(1, Math.ceil(rest.length / each));
  const at = Math.min(page, pages - 1) * each;
  return { rows: [head, ...rest.slice(at, at + each)], pages, per: each };
}

/** The Find tab's field (HOR-4132): what was searched, or what to do. */
export function findField(state: Pick<LbState, 'search'>): LbRow {
  return {
    act: { kind: 'find' },
    run: null,
    label: 'Find a player',
    labelColor: 'white',
    line: state.search ? { text: state.search, color: 'gold' } : { text: 'Type a name', color: 'grey' },
    hover: [{ text: 'A name or part of one, 2 letters or more', color: 'white' }],
  };
}

/** A player found (HOR-4132): her name, gold if she's the player; her classes, highest level and runs on its line. */
export function foundRow(p: FoundPlayer, me: string | null): LbRow {
  const color: LbColor = me && p.player === me ? 'gold' : 'white';
  return {
    act: { kind: 'player', id: p.player },
    run: null,
    label: p.name,
    labelColor: color,
    line: { text: [p.classes.map((c) => tr(className(c))).join(', '), tr(`Level ${p.level}`), tr(runs(p.runs))].join(' · '), color: 'grey' },
    hover: [{ text: "Click to see this player's runs", color: 'white' }],
  };
}

/**
 * The Find tab's rows (HOR-4132), `per` a page: its field and the players found; or with one opened, a line back to them
 * and her runs, newest first, each opening its hero as a board's row does, its board on its hover. The field or the line
 * back heads every page (HOR-4760).
 */
export function findRows(state: LbState, data: LbData, per: number): { rows: LbRow[]; pages: number; total: number; per?: number } {
  const waiting = (first: LbRow) =>
    data.offline ? [first, note("Can't reach the leaderboard", 'Click to try again', { kind: 'retry' })] : [first, note('Loading…', null)];
  if (state.found) {
    const back = note('Back to the players found', state.search ?? null, { kind: 'unfind' });
    const player = data.players?.get(state.found);
    if (!player) return { rows: waiting(back), pages: 1, total: 0 };
    // Proven clears alone (HOR-7811): one being checked is its own player's, on the You tab. Newest first.
    const shown = player.runs.filter(shownRun);
    if (!shown.length) return { rows: [back, note('No runs yet', null)], pages: 1, total: 0 };
    const all = shown
      .map((r) => {
        const row = runRow(r, data.me, state.hc);
        return { at: r.endedAt, row: { ...row, run: row.run && { ...row.run, rank: '' }, hover: [{ text: boardName(r.board), color: 'gold' as const }, ...row.hover] } };
      })
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .map((r) => r.row);
    return { ...headed(back, all, state.page, per), total: all.length };
  }
  const field = findField(state);
  if (!state.search) return { rows: [field], pages: 1, total: 0 };
  const answer = data.finds?.get(state.search);
  if (!answer) return { rows: waiting(field), pages: 1, total: 0 };
  if (!answer.players.length) return { rows: [field, note('No player found', 'Try fewer letters')], pages: 1, total: 0 };
  return { ...headed(field, answer.players.map((p) => foundRow(p, data.me)), state.page, per), total: answer.players.length };
}

/** A found player's run the Find tab lists: not flagged, and not waiting for its replay (HOR-7811). */
const shownRun = (r: BoardRow) => !r.flags.length && !r.checking;

/** A board's name on a found player's run (HOR-4132): "Hell", "Terror 12". */
export function boardName(board: string) {
  const plain = plainBoard(board);
  return plain.startsWith('tier-') ? `Terror ${plain.slice(5)}` : DIFFICULTY_NAMES[plain as keyof typeof DIFFICULTY_NAMES];
}

/** The ladder's filter in the window's head: what it shows, and what a click shows instead. */
export const livingFilter = (state: Pick<LbState, 'living'>) => (state.living ? { label: 'Living only', other: 'Show the dead too' } : { label: 'All heroes', other: 'Show the living alone' });

/** "1-10 of 100", the board's place, by its foot. */
export function pageLine(page: number, per: number, total: number) {
  if (!total) return '';
  const first = page * per + 1;
  return `${first}-${Math.min(total, first + per - 1)} of ${total}`;
}

/**
 * The window's head: the board's name, and a line under it (Terror's tier's runs and best; a class's, its heroes and
 * best); in Hardcore's camp, "Hardcore" beside it in D2's red (`mode`, HOR-3541).
 */
export function boardTitle(state: LbState, data: LbData): { title: string; line: string | null; mode?: string } {
  return { ...titleOf(state, data), ...(state.hc && { mode: 'Hardcore' }) };
}

function titleOf(state: LbState, data: LbData): { title: string; line: string | null } {
  if (state.tab === 'you') return { title: TAB_NAMES.you, line: null };
  if (state.tab === 'find') {
    // A player opened (HOR-4132): her name and her runs; else what was found.
    const player = state.found ? data.players?.get(state.found) : undefined;
    if (state.found) {
      const name = player?.runs.find((r) => r.name)?.name;
      return { title: name ?? 'Find a player', line: player ? tr(runs(player.runs.filter(shownRun).length)) : null };
    }
    const answer = state.search ? data.finds?.get(state.search) : undefined;
    return { title: 'Find a player', line: answer ? tr(answer.players.length === 1 ? '1 player' : `${answer.players.length} players`) : null };
  }
  if (state.tab === 'ladder') {
    const ladder = data.ladder?.get(ladderOf(state));
    return { title: TAB_NAMES.ladder, line: ladder ? tr(heroes(ladder.total)) : null };
  }
  const key = boardOf(state);
  const board = key ? data.boards.get(key) : undefined;
  if (state.tab !== 'terror') return { title: TAB_NAMES[state.tab], line: board ? tr(heroes(board.total)) : null };
  if (!state.tier) return { title: 'Terror', line: null };
  const title = `Terror ${state.tier}`;
  // The tiers' list counts every class's runs: a class's line is its board's.
  if (state.cls) return { title, line: board?.rows[0] ? `${tr(heroes(board.total))} · best ${formatTime(board.rows[0].time)}` : board ? tr(heroes(0)) : null };
  const entry = data.tiers?.tiers.find((t) => t.tier === state.tier);
  return { title, line: entry ? `${tr(runs(entry.runs))} · best ${formatTime(entry.best.time)}` : null };
}

/** "1 hero", "60 heroes": a board's rows, each player's best with each class. */
const heroes = (n: number) => (n === 1 ? '1 hero' : `${n} heroes`);

/** The row of classes under the head (HOR-3520): All, then each class, the one shown lit. */
export const classPicks = (shown: LbClass | null) => LB_CLASSES.map((cls) => ({ cls, name: cls ? className(cls) : 'All', shown: cls === shown }));

/** The strip the tier is on (0 for 1-10). */
export const stripOf = (tier: number) => Math.floor((Math.max(1, tier) - 1) / TIERS_A_STRIP);

/**
 * Terror's strip of tiers in the window's head: the strip's ten (a tier no one has cleared greyed), the tier shown
 * lit, and whether there are tiers lower or higher to page to. Strips run to the highest tier with runs, its own last.
 */
export function tierStrip(state: Pick<LbState, 'tier' | 'strip'>, tiers: TiersResponse | null) {
  const highest = tiers?.highest ?? 0;
  const last = stripOf(Math.max(1, highest));
  const strip = Math.min(last, Math.max(0, state.strip ?? stripOf(state.tier ?? Math.max(1, highest))));
  const cells = Array.from({ length: TIERS_A_STRIP }, (_, i) => {
    const tier = strip * TIERS_A_STRIP + i + 1;
    const entry = tiers?.tiers.find((t) => t.tier === tier);
    return { tier, runs: entry?.runs ?? 0, shown: tier === state.tier, usable: !!entry };
  }).filter((c) => c.tier <= highest);
  return { strip, cells, lower: strip > 0, higher: strip < last };
}

/** A tier's hover in the strip: its runs and best. */
export function tierHover(tier: number, tiers: TiersResponse | null): HoverText[] {
  const entry = tiers?.tiers.find((t) => t.tier === tier);
  if (!entry) return [{ text: `Terror ${tier}`, color: 'gold' }, { text: 'No runs yet', color: 'grey' }];
  return [
    { text: `Terror ${tier}`, color: 'gold' },
    { text: tr(runs(entry.runs)), color: 'white' },
    { text: `best ${formatTime(entry.best.time)} · ${entry.best.name ?? tr(className(entry.best.class))}`, color: 'white' },
  ];
}

/** A Hardcore hero's mark (HOR-3539): there's no fixing it, only a new hero. */
const HARDCORE_FOR_GOOD = 'This hero can never rank again, but a new Hardcore hero can';

/**
 * Whether her runs count (HOR-2926), in a player's words: the You tab's line, why not, how to fix it, and the
 * character screen's short form of why.
 */
export function standingText(standing: Standing, cls: LbClass): { counts: boolean; why: string; fix: string | null; short: string | null } {
  const name = className(cls);
  const redraft = 'A re-draft at Akara makes this hero legit';
  if (standing.counts) return { counts: true, why: `Your ${name}'s clears go to the leaderboard`, fix: null, short: null };
  switch (standing.why) {
    case 'gear':
      return {
        counts: false,
        why: standing.merc
          ? `Your mercenary's ${standing.item.name} is not legit`
          : standing.charm
            ? `The ${standing.item.name} in your Charms window is not legit`
            : `Your ${standing.item.name} is not legit`,
        // A charm (HOR-1367) counts from her Charms window: out of it, it counts for nothing.
        fix: standing.charm ? 'Take the red-bordered charm out of the Charms window' : 'Take off the red-bordered item',
        short: 'Wearing a not legit item',
      };
    case 'points':
      // Free while she's over (meta.ts pointsOver, HOR-3128): only an older build gave them.
      return { counts: false, why: `${standing.points} stat points, where D2 gives ${standing.most} at level ${standing.level}`, fix: 'A free re-draft at Akara makes this hero legit', short: 'Too many stat points' };
    case 'build':
      return { counts: false, why: 'More skill and passive levels than play gives', fix: redraft, short: 'Too many skill points' };
    case 'other':
      return standing.retired
        ? { counts: false, why: `An earlier ${className(standing.cls)}'s build is not legit`, fix: 'Swap the earlier hero back in, then re-draft at Akara', short: 'An earlier hero is not legit' }
        : { counts: false, why: `Your ${className(standing.cls)}'s build or gear is not legit`, fix: `Re-draft your ${className(standing.cls)} at Akara, or take off the red-bordered gear`, short: 'Another hero is not legit' };
    case 'edited':
      return { counts: false, why: 'This save was changed outside the game', fix: 'A re-draft at Akara, or a change of gear, checks it again', short: 'Save edited outside the game' };
    // Hardcore's mark on her (HOR-3539): for good, nothing to fix; a hero made afterwards is clean.
    case 'unranked':
      if (standing.mark === 'edited') return { counts: false, why: "This hero's save was changed outside the game", fix: HARDCORE_FOR_GOOD, short: 'Save edited outside the game' };
      if (standing.mark === 'restored') return { counts: false, why: 'This hero was played from an older copy of the save', fix: HARDCORE_FOR_GOOD, short: 'Save copied back' };
      // The service's word on her (HOR-3540, hcLife.ts SavedLife.why).
      if (standing.mark === 'offline') return { counts: false, why: 'A run started offline or with Send my runs off, so the leaderboard missed it', fix: HARDCORE_FOR_GOOD, short: 'A run never reached the leaderboard' };
      return { counts: false, why: 'The leaderboard knows this hero died, so this copy never ranks', fix: HARDCORE_FOR_GOOD, short: 'Already dead on the leaderboard' };
  }
}

/** The character screen's lines (HOR-2926): nothing while her runs count, else that they don't and why, in red. */
export function standingMarks(standing: Standing, cls: ClassName): HoverText[] {
  if (cls === 'warlock') return [];
  const text = standingText(standing, cls);
  return text.counts || !text.short ? [] : [{ text: "This hero's runs don't rank", color: 'red' }, { text: text.short, color: 'red' }];
}

/**
 * The You tab's rows (HOR-7091): the account's name, then each clear of its own not proven yet (HOR-7811), newest first
 * and `most` at most: its tier and class, and one word, PENDING, with no rank (its time on the hero a click opens). A click opens the hero as a board's row
 * does. Once proven it ranks on its board and leaves this list; none pending, the name alone.
 */
export function youRows(settings: LbSettings, most = Infinity): LbRow[] {
  const name: LbRow = {
    act: { kind: 'name' },
    run: null,
    label: 'Your name',
    labelColor: 'white',
    line: settings.name ? { text: settings.name, color: 'gold' } : { text: 'None, so your rows show your class', color: 'grey' },
    hover: [{ text: '2 to 15 characters: letters, numbers, and - or _ inside', color: 'white' }],
  };
  // Her Terror clears being checked, newest first.
  const pending = (settings.pending ?? [])
    .filter((r) => r.checking && !r.flags.length)
    .sort((a, b) => (a.endedAt < b.endedAt ? 1 : a.endedAt > b.endedAt ? -1 : 0))
    .slice(0, Math.max(0, most - 1));
  return [name, ...pending.map(pendingRow)];
}

/** A clear of the player's own not proven yet (HOR-7811): "Terror 12 · Barbarian", and PENDING. */
export function pendingRow(r: BoardRow & { board: string }): LbRow {
  return {
    act: { kind: 'run', id: r.id },
    run: null,
    label: [tr(boardName(r.board) ?? ''), tr(className(r.class))].filter(Boolean).join(' · '),
    labelColor: 'white',
    line: { text: PENDING, color: 'grey' },
    hover: [],
  };
}
