// The leaderboards page (HOR-2716, leaderboards/index.html): the boards (Normal, Nightmare, Hell and Terror's tiers,
// with a row of classes to filter by, HOR-3520, and the flagged runs shown, hidden or alone), a run's hero opened from its row, a player's runs
// by class (?player=<publicId>) and the statistics as charts (lbCharts.ts), all from /api/leaderboard (src/leaderboard/
// api.ts's answers). The page's state is its query (lbShape.ts readState), so a board, a run or a player can be linked.
// In Korean, the game's own words on a run (skills, items, stat rows) go through the game's table (ko.json), loaded only
// then. Text from the API is written as text, never as HTML. Softcore and Hardcore apart (HOR-3541): a switch over the
// boards reads one mode's (?mode=hc Hardcore's: its own boards, its ladder by experience with the dead in red and its
// unranked heroes apart, and its own statistics), and a player's page lists her heroes of both, each marked.
// A box over the boards finds a player by name (HOR-4132) and opens her page.
import '../game/previewStorage.ts';
import { Translator } from '../game/lang/translate.ts';
import { itemName, type PackedItem } from '../leaderboard/pack.ts';
import type { GearRecord } from '../leaderboard/record.ts';
import { classTopTier, type BoardResponse, type BoardRow, type FindResponse, type LadderResponse, type LadderRow, type ModOptionStat, type ModSkillStat, type PlayerResponse, type StatsResponse, type StoredRun, type TiersResponse } from '../leaderboard/api.ts';
import { MOD_MIN_RUNS } from '../leaderboard/board.ts';
import { findKey } from '../leaderboard/name.ts';
import { ATTRS, CLASSES, xpForLevel, type LbClass, type LbSlot } from '../leaderboard/rules.ts';
import { EVERY_CLASS_TREES } from '../game/classes/trees.ts';
import { withWarlockRows } from '../game/classes/warlockInstalled.ts';
import { d2Url, probeWebp } from '../game/d2url.ts';
import { ownFilesInUse } from '../game/ownFiles/choice.ts';
import { readSite } from '../game/site.ts';
import { shortNumber } from '../game/wareText.ts';
import { barChart, lineChart, type Tip } from './lbCharts.ts';
import {
  characterSheet,
  D2_COLORS,
  iconSpot,
  charmCells,
  CHARM_FRAME,
  itemPicture,
  paperDoll,
  passiveRow,
  SHEET_HEADER,
  sheetNumber,
  TREE,
  TREE_TABS,
  treePages,
  type ItemsManifest,
  type Rect,
  type SkillIcons,
  NPC,
  mercDoll,
  mercRows,
  mercPickIcon,
} from './lbHero.ts';
import {
  boardKeyOf,
  charsiRankRows,
  CLASS_COLOR,
  classShares,
  fellWords,
  formatDay,
  formatShare,
  formatTime,
  foundPlayers,
  headlines,
  highestTiers,
  LINE_COLOR,
  mercHires,
  MOD_BOARDS,
  modeQuery,
  modFindings,
  modGap,
  modName,
  pageWindow,
  parseTier,
  playerModes,
  ranksText,
  RARITY_COLOR,
  readState,
  rowName,
  tabOf,
  tabsOf,
  tierPages,
  writeState,
  type Found,
  type Mode,
  type ModBoard,
  type PageState,
} from './lbShape.ts';
import { CLASS_NAMES, fill, FLAG_TEXT, LB_TEXT, WHY_TEXT } from './lbText.ts';
import { startSite, type Lang } from './site.ts';
import { readBoardsSource } from './lbSource.ts';
import './site.css';
import './leaderboards.css';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};

let lang: Lang = 'en';
/** The page's line `key`, filled in; its `…One` form for a count of one where the language has one ("1 run"). */
const t = (key: string, ...values: (string | number)[]) => {
  const one = values[0] === 1 ? LB_TEXT[lang][`${key}One`] : undefined;
  return fill(one ?? LB_TEXT[lang][key] ?? LB_TEXT.en[key] ?? key, ...values);
};
const className = (cls: LbClass) => CLASS_NAMES[lang][cls];
const boardName = (board: string) => {
  const { tab, tier } = tabOf(board);
  return tab === 'terror' ? t('terrorTier', tier!) : t(tab);
};

// ---- The game's words in Korean ----------------------------------------------------------------------------------

let translator: Translator | null = null;
let koreanLoading: Promise<void> | null = null;

/** The game's table, once the page is Korean: skills, items and stat rows as the game words them in D2R's Korean. */
function loadKorean() {
  koreanLoading ??= import('../game/lang/ko.json').then(
    (m) => {
      translator = new Translator([m.default as Record<string, string>]);
    },
    () => {},
  );
  return koreanLoading;
}

/** The game's English as the page's language: Korean by the game's table, else as it is. */
const game = (text: string) => (lang === 'ko' && translator ? translator.translate(text) : text);
function gameItem(name: string, rarity: 'normal' | 'magic' | 'rare' | 'set' | 'runeword' | 'unique' | 'crafted', base?: string | null) {
  if (lang !== 'ko' || !translator) return name;
  // A rare's name is D2's rare-name words, which the plain table has, and a crafted item's (HOR-8111).
  if (rarity === 'rare' || rarity === 'crafted') return translator.translate(name);
  if (rarity === 'magic') return base ? translator.translateMagic(name, base) : name;
  return translator.translateAs('item', name);
}

// ---- The API ---------------------------------------------------------------------------------------------------

const cache = new Map<string, Promise<unknown>>();
/** The old leaderboard's API, or the online boards' behind the switch (HOR-7091, lbSource.ts), read once. */
const source = readBoardsSource();

/**
 * A GET of the API, kept for the page's life (the server keeps answers 30 seconds anyway); a failure is forgotten. The
 * online boards' carries the session's cookie: a signed-in player's own runs show to her as the game shows them.
 */
function api<T>(path: string): Promise<T> {
  let hit = cache.get(path) as Promise<T> | undefined;
  if (!hit) {
    hit = source.then(({ base, online }) => fetch(`${base}${path}`, { headers: { Accept: 'application/json' }, credentials: online ? 'include' : 'same-origin' })).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<T>;
    });
    hit.catch(() => cache.delete(path));
    cache.set(path, hit);
  }
  return hit;
}

const query = (params: Record<string, string | null | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
};

// ---- The state -------------------------------------------------------------------------------------------------

let state: PageState = readState(location.search);
let tiers: TiersResponse | null = null;

function go(next: Partial<PageState>, push = true) {
  state = { ...state, ...next };
  const url = `${location.pathname}${writeState(state)}`;
  if (push) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}

addEventListener('popstate', () => {
  const mode = state.mode;
  state = readState(location.search);
  // Back or forward across the Softcore/Hardcore switch (HOR-3541): the other mode's tiers and statistics.
  if (state.mode !== mode) forgetMode();
  void drawAll();
});

/** What the page holds of one mode's (its tiers, statistics and headline leaders), dropped as the mode changes. */
function forgetMode() {
  tiers = null;
  stats = null;
  leaders = null;
}

// ---- The boards ------------------------------------------------------------------------------------------------

/**
 * Softcore or Hardcore (HOR-3541): the switch over the boards. Each mode's boards, tiers and statistics are its own;
 * a tab the other mode lacks (the ladder) gives way to Normal.
 */
function drawModes() {
  const box = $('modes');
  box.setAttribute('aria-label', t('modes'));
  box.replaceChildren(
    ...(['sc', 'hc'] as Mode[]).map((mode) => {
      const b = h('button', `lb-mode lb-mode-${mode}`, t(mode === 'hc' ? 'hardcore' : 'softcore'));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.mode === mode));
      b.addEventListener('click', () => {
        if (state.mode === mode) return;
        go({ mode, tab: tabsOf(mode).includes(state.tab) ? state.tab : 'terror', tier: null, run: null, living: false });
        forgetMode();
        void drawAll();
      });
      return b;
    }),
  );
  $('mode-sub').hidden = state.mode !== 'hc';
}

function drawTabs() {
  const box = $('tabs');
  box.replaceChildren(
    ...tabsOf(state.mode).map((tab) => {
      const b = h('button', 'lb-tab', t(tab));
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(state.tab === tab));
      b.addEventListener('click', () => {
        if (state.tab === tab) return;
        go({ tab, tier: tab === 'terror' ? state.tier : null, run: null });
        void drawBoards();
      });
      return b;
    }),
  );
}

/** The classes as a row of chips, All first (HOR-3520: a select read as no filter at all). */
function drawFilters() {
  $('class').replaceChildren(
    classPicker([...CLASSES], state.cls, true, (cls) => {
      if (cls === state.cls) return;
      // Terror shows the class's own highest tier (HOR-8311), never an empty one past its deepest clear.
      if (state.tab === 'terror' && tiers) {
        go({ cls, tier: classTopTier(tiers, cls) || null, run: null });
        return void drawBoards();
      }
      go({ cls });
      drawFilters();
      void drawBoard();
    }),
  );
  // The ladder's filter (HOR-3541): the living alone.
  $('living-box').hidden = state.tab !== 'ladder';
  $<HTMLInputElement>('living').checked = state.living;
}

$<HTMLInputElement>('living').addEventListener('change', (e) => {
  go({ living: (e.target as HTMLInputElement).checked });
  void drawBoard();
});

/** The tier the Terror tab shows: the one asked for, else the class's highest with runs (HOR-8311), else 1. */
const currentTier = () => state.tier ?? ((tiers && classTopTier(tiers, state.cls)) || 1);

async function drawTiers() {
  const box = $('tiers');
  box.hidden = state.tab !== 'terror';
  if (box.hidden) return;
  try {
    tiers ??= await api<TiersResponse>(`/tiers${query({ flagged: state.flagged === 'show' ? null : state.flagged, mode: modeQuery(state.mode) })}`);
  } catch {
    tiers = { highest: 0, tiers: [] };
  }
  const tier = currentTier();
  const pages = tierPages(tiers.tiers);
  const { pages: shown, before, after } = pageWindow(pages, tier);
  const page = Math.floor((tier - 1) / 10);
  const current = pages.find((p) => p.page === page);
  const pick = (n: number) => {
    go({ tier: n, run: null });
    void drawBoards();
  };
  const arrow = (dir: 'prev' | 'next', to: (typeof pages)[number] | null) => {
    const b = h('button', `lb-arrow lb-${dir}`, dir === 'prev' ? '‹' : '›');
    b.type = 'button';
    b.setAttribute('aria-label', t(dir === 'prev' ? 'earlierTiers' : 'laterTiers'));
    b.disabled = !to;
    if (to) b.addEventListener('click', () => pick(to.tiers.filter((x) => x.runs).at(dir === 'prev' ? -1 : 0)!.tier));
    return b;
  };
  const pageRow = h('div', 'lb-pages');
  pageRow.setAttribute('aria-label', t('tierPicker'));
  pageRow.append(
    arrow('prev', before),
    ...shown.map((p) => {
      const b = h('button', 'lb-page', `${p.from}-${p.to}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(p.page === page));
      b.title = t('runsN', p.runs);
      b.addEventListener('click', () => pick(p.tiers.filter((x) => x.runs).at(-1)!.tier));
      return b;
    }),
    arrow('next', after),
  );
  const tierRow = h('div', 'lb-tier-row');
  const ten = current?.tiers ?? Array.from({ length: 10 }, (_, i) => ({ tier: page * 10 + 1 + i, runs: 0 }));
  tierRow.append(
    ...ten.map(({ tier: n, runs }) => {
      const b = h('button', 'lb-tier');
      b.type = 'button';
      b.append(h('span', 'lb-tier-n', String(n)), h('span', 'lb-tier-runs', runs ? String(runs) : '·'));
      b.setAttribute('aria-pressed', String(n === tier));
      b.setAttribute('aria-label', `${t('terrorTier', n)}: ${t('runsN', runs)}`);
      b.disabled = !runs && n !== tier;
      b.addEventListener('click', () => pick(n));
      return b;
    }),
  );
  const jump = h('form', 'lb-jump') as HTMLFormElement;
  const input = h('input') as HTMLInputElement;
  input.type = 'number';
  input.min = '1';
  input.max = '9999';
  input.inputMode = 'numeric';
  input.placeholder = String(tier);
  input.setAttribute('aria-label', t('goTier'));
  const goButton = h('button', 'lb-go', t('go'));
  (goButton as HTMLButtonElement).type = 'submit';
  jump.append(h('span', 'lb-jump-label', t('goTier')), input, goButton);
  jump.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = parseTier(input.value);
    if (n) pick(n);
  });
  const head = h('div', 'lb-tiers-head');
  head.append(h('span', 'lb-tiers-title', t('terrorTier', tier)), jump);
  box.replaceChildren(head, pageRow, tierRow);
}

let boardToken = 0;
/** The first rows a board shows; the rest of its hundred are a click away, so the statistics stay near. */
const FIRST_ROWS = 25;

async function drawBoard() {
  const token = ++boardToken;
  const box = $('board');
  const count = $('count');
  box.setAttribute('aria-busy', 'true');
  if (!box.firstChild) box.replaceChildren(h('p', 'lb-quiet', t('loading')));
  if (state.tab === 'ladder') return drawLadder(token);
  const board = boardKeyOf(state.tab, currentTier(), state.mode);
  let data: BoardResponse;
  try {
    data = await api<BoardResponse>(`/boards/${board}${query({ class: state.cls, flagged: state.flagged === 'show' ? null : state.flagged })}`);
  } catch {
    if (token !== boardToken) return;
    count.textContent = '';
    box.replaceChildren(h('p', 'lb-quiet lb-offline', t('offline')));
    box.removeAttribute('aria-busy');
    return;
  }
  if (token !== boardToken) return;
  box.removeAttribute('aria-busy');
  count.textContent = data.total ? `${data.total > data.rows.length ? t('boardTop', data.rows.length, data.total) : t('boardTotal', data.total)} · ${t('boardNote')}` : '';
  // A tier's unverified runs (HOR-3060) under its board, apart: shown with why, never ranked. Hardcore's on every
  // board (HOR-3540): a hero whose life or climb the leaderboard didn't see whole.
  const hc = state.mode === 'hc';
  const unverified = data.unverified?.length ? [h('h3', 'lb-unverified-title', t(hc ? 'unrankedRuns' : 'unverified')), h('p', 'lb-quiet', t(hc ? 'unrankedRunsNote' : 'unverifiedNote')), boardTable(data.unverified, false)] : [];
  // The online boards' runs being checked (`checking`) aren't shown (HOR-7811): proven clears alone.
  if (!data.rows.length) {
    box.replaceChildren(h('p', 'lb-quiet', state.cls || state.flagged !== 'show' ? t('emptyFiltered') : state.tab === 'terror' ? t('noTier', currentTier()) : t('empty')), ...unverified);
    return;
  }
  const table = boardTable(data.rows.slice(0, FIRST_ROWS), false);
  if (data.rows.length <= FIRST_ROWS) return box.replaceChildren(table, ...unverified);
  const more = h('button', 'lb-more', t('moreRows', data.rows.length));
  more.type = 'button';
  more.addEventListener('click', () => {
    box.replaceChildren(boardTable(data.rows, false), ...unverified);
  });
  box.replaceChildren(table, more, ...unverified);
}

/** Rows as a table: rank, name (and class under it on a narrow screen), class, level, time, date. */
function boardTable(rows: (BoardRow & { board?: string })[], withBoard: boolean) {
  const table = h('table', 'lb-table');
  const head = h('tr');
  const cols: [string, string][] = withBoard
    ? [
        ['board', 'c-board'],
        ['level', 'c-level'],
        ['time', 'c-time'],
        ['date', 'c-date'],
      ]
    : [
        ['rank', 'c-rank'],
        ['name', 'c-name'],
        ['class', 'c-class'],
        ['level', 'c-level'],
        ['time', 'c-time'],
        ['date', 'c-date'],
      ];
  for (const [key, cls] of cols) {
    const th = h('th', cls, t(key));
    th.scope = 'col';
    head.append(th);
  }
  table.append(h('thead'));
  table.tHead!.append(head);
  const body = h('tbody');
  for (const row of rows) {
    const tr = h('tr', row.flags.length ? 'flagged' : '');
    tr.dataset.id = row.id;
    const link = h('a', 'lb-row-link') as HTMLAnchorElement;
    link.href = `${location.pathname}${writeState({ ...state, run: row.id })}`;
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      go({ run: row.id });
      void openRun(row.id);
    });
    const marks = h('span', 'lb-marks');
    if (row.flags.length) {
      const m = h('span', 'flag-mark', '!');
      m.title = `${t('flaggedMark')}: ${row.flags.join(', ')}`;
      m.setAttribute('aria-label', t('flaggedMark'));
      marks.append(m);
    }
    if (row.why) marks.append(Object.assign(h('span', 'lb-tag lb-unverified', t('unverifiedMark')), { title: row.why.map((w) => WHY_TEXT[lang][w]).join(' ') }));
    if (row.replay) marks.append(Object.assign(h('span', 'lb-tag', t('replayMark')), { title: t('replay') }));
    if (row.continued) marks.append(Object.assign(h('span', 'lb-tag', '+'), { title: t('continued') }));
    const nameCell = () => {
      const td = h('td', 'c-name');
      link.append(h('span', `lb-name${row.glow ? ' glow' : ''}`, rowName(row, CLASS_NAMES[lang])));
      td.append(link, marks, h('span', 'lb-sub-class', className(row.class)));
      return td;
    };
    const time = h('td', 'c-time', formatTime(row.time));
    const level = h('td', 'c-level', String(row.level));
    const date = h('td', 'c-date', formatDay(row.endedAt, lang));
    if (withBoard) {
      const td = h('td', 'c-board');
      link.textContent = boardName(row.board!);
      td.append(link, marks);
      tr.append(td, level, time, date);
    } else {
      const rank = h('td', 'c-rank', row.why ? '' : String(row.rank));
      const cls = h('td', 'c-class');
      cls.append(Object.assign(h('span', 'dot'), { style: `background:${CLASS_COLOR[row.class]}` }), document.createTextNode(className(row.class)));
      tr.append(rank, nameCell(), cls, level, time, date);
    }
    tr.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      link.click();
    });
    body.append(tr);
  }
  table.append(body);
  return table;
}

// ---- The Hardcore ladder (HOR-3541) ---------------------------------------------------------------------------

/** Where a dead hero fell and what slew her, in the page's words, as her grave says it in the game. */
function fellText(dead: NonNullable<LadderRow['dead']>) {
  const words = fellWords(dead, {
    difficulty: (d) => t(d),
    tier: (n) => t('terrorTier', n),
    act: (numeral) => t('act', numeral),
    cows: t('cows'),
    tristram: t('tristram'),
    fell: (place) => t('fellIn', place),
    slain: (by) => t('slainBy', game(by)),
    laid: t('laidToRest'),
  });
  return [words.place, words.by, formatDay(new Date(dead.at * 1000).toISOString(), lang)].filter(Boolean).join(' · ');
}

/**
 * D2's Battle.net ladder for Hardcore: every hero the leaderboard ranks, by level and experience, then her deepest tier,
 * the living and the dead together (the living alone under the filter), the dead in red with where they fell and to
 * what on the row's hover; and apart, the unranked heroes, each with why. A row opens her latest clear.
 */
async function drawLadder(token: number) {
  const box = $('board');
  const count = $('count');
  let data: LadderResponse;
  try {
    data = await api<LadderResponse>(`/hc/ladder${query({ class: state.cls, living: state.living ? '1' : null })}`);
  } catch {
    if (token !== boardToken) return;
    count.textContent = '';
    box.replaceChildren(h('p', 'lb-quiet lb-offline', t('offline')));
    box.removeAttribute('aria-busy');
    return;
  }
  if (token !== boardToken) return;
  box.removeAttribute('aria-busy');
  count.textContent = data.total ? `${t('ladderTotal', data.total)} · ${t('ladderNote')}` : '';
  const unranked = data.unranked.length ? [h('h3', 'lb-unverified-title', t('unrankedHeroes')), h('p', 'lb-quiet', t('unrankedHeroesNote')), ladderTable(data.unranked)] : [];
  if (!data.rows.length) {
    box.replaceChildren(h('p', 'lb-quiet', state.cls ? t('emptyFiltered') : t(state.living ? 'ladderEmptyLiving' : 'ladderEmpty')), ...unranked);
    return;
  }
  box.replaceChildren(ladderTable(data.rows), ...unranked);
}

/** The ladder's heroes as a table: rank, name (her class under it on a narrow screen), class, level, experience, deepest tier, the day she fell. */
function ladderTable(rows: LadderRow[]) {
  const table = h('table', 'lb-table lb-ladder');
  const head = h('tr');
  const cols: [string, string][] = [
    ['rank', 'c-rank'],
    ['name', 'c-name'],
    ['class', 'c-class'],
    ['level', 'c-level'],
    ['experience', 'c-xp'],
    ['deepest', 'c-deep'],
    ['fell', 'c-date'],
  ];
  for (const [key, cls] of cols) {
    const th = h('th', cls, t(key));
    th.scope = 'col';
    head.append(th);
  }
  table.append(h('thead'));
  table.tHead!.append(head);
  const body = h('tbody');
  const number = (n: number) => Math.floor(n).toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-GB');
  for (const row of rows) {
    const tr = h('tr', row.dead ? 'dead' : '');
    const fell = row.dead ? fellText(row.dead) : '';
    const why = row.why ? WHY_TEXT[lang][row.why] : '';
    tr.title = [row.dead ? `${t('dead')}: ${fell}` : '', why].filter(Boolean).join('\n') || (row.run ? '' : t('noClear'));
    const nameCell = h('td', 'c-name');
    const label = h('span', 'lb-name', rowName(row, CLASS_NAMES[lang]));
    if (row.run) {
      const id = row.run;
      const link = h('a', 'lb-row-link') as HTMLAnchorElement;
      link.href = `${location.pathname}${writeState({ ...state, run: id })}`;
      link.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go({ run: id });
        void openRun(id);
      });
      link.append(label);
      nameCell.append(link);
      tr.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('a')) return;
        link.click();
      });
    } else {
      nameCell.append(label);
      tr.classList.add('no-run');
    }
    const marks = h('span', 'lb-marks');
    if (row.why) marks.append(Object.assign(h('span', 'lb-tag lb-unverified', t('unrankedMark')), { title: why }));
    // Past what the acts the leaderboard saw her play could give (HOR-3706): ranked as she said it, marked.
    if (row.odd) {
      const m = h('span', 'flag-mark odd-mark', '?');
      m.title = `${t('oddMark')}: ${t('oddNote')}`;
      m.setAttribute('aria-label', t('oddMark'));
      marks.append(m);
    }
    // Online, her level is her latest proven run's (HOR-7484); a newer one waiting for its replay isn't said (HOR-7811).
    // On a narrow screen, under her name: her class, her deepest tier, and where she fell.
    nameCell.append(marks, h('span', 'lb-sub-class', [className(row.class), row.deep ? t('tier', row.deep) : '', fell].filter(Boolean).join(' · ')));
    const cls = h('td', 'c-class');
    cls.append(Object.assign(h('span', 'dot'), { style: `background:${CLASS_COLOR[row.class]}` }), document.createTextNode(className(row.class)));
    tr.append(
      h('td', 'c-rank', row.why ? '' : String(row.rank)),
      nameCell,
      cls,
      h('td', 'c-level', String(row.level)),
      h('td', 'c-xp', number(row.xp)),
      h('td', 'c-deep', row.deep ? String(row.deep) : '-'),
      h('td', 'c-date', row.dead ? formatDay(new Date(row.dead.at * 1000).toISOString(), lang) : ''),
    );
    body.append(tr);
  }
  table.append(body);
  return table;
}

async function drawBoards() {
  drawModes();
  drawTabs();
  drawFilters();
  await drawTiers();
  await drawBoard();
}

// ---- A run opened ----------------------------------------------------------------------------------------------

const dialog = $<HTMLDialogElement>('run');
dialog.addEventListener('close', () => {
  hideBox();
  if (state.run) go({ run: null });
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});

/** The hosted D2 files a run's panels are drawn with: ui.json (the panels, the skill icons) and items.json (the pictures). */
interface Art {
  ui: {
    inventoryPanel?: string;
    statsPanel?: string;
    inventory?: { slots: Record<string, Rect> } | null;
    classTrees?: Record<string, { tabs: string; pages: string[]; labels: string[] }>;
    skillIcons?: SkillIcons;
    itemIcons?: Record<string, string>;
  } | null;
  items: ItemsManifest | null;
  /** The game's item boxes (src/game/itemBoxLines.ts) with the hosted item tables, loaded as a run opens. */
  boxes: Boxes | null;
  /** hirelings.json: D2's hireling panel, his slots on it and each type's portrait. */
  hirelings: { panel?: { file: string }; slots?: Record<string, { x: number; y: number; width: number; height: number }>; types?: Record<string, { portrait?: string }> } | null;
}

type Boxes = typeof import('../game/itemBoxLines.ts');

/**
 * The game's own item boxes (HOR-2716, storage revised 24 Oct): a run keeps each item as the game's data, so its box is
 * worded as the game words it, by the game's code in a chunk of its own and the hosted item tables (itemstats.json),
 * both only once a run opens. Null when either won't come: the boxes then name the item.
 */
function loadBoxes(json: (file: string) => Promise<any>): Promise<Boxes | null> {
  return Promise.all([import('../game/itemBoxLines.ts'), json('itemstats.json')]).then(
    ([boxes, tables]) => {
      if (!tables) return null;
      boxes.useItemStats(tables);
      return boxes;
    },
    () => null,
  );
}

let artLoading: Promise<Art> | null = null;
/**
 * The site's d2/ manifests, once: while the site's switch has its hosted files on (site.ts readSite), or from the
 * player's own files where this browser plays with them. Without either, or when a file won't come, the page asks d2/
 * for nothing more and draws D2's boxes without the art, the items by name.
 */
function loadArt(): Promise<Art> {
  const json = (file: string) =>
    fetch(d2Url(file))
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
      .catch(() => null);
  artLoading ??= readSite()
    .then((site) => (site.hostedFiles || ownFilesInUse() ? probeWebp().catch(() => {}) : Promise.reject(new Error('no files'))))
    .then(() => Promise.all([json('ui.json'), json('items.json'), json('hirelings.json'), loadBoxes(json)]))
    .then(
      // His rows over them where the site's d2/ has the Warlock's part (HOR-4429), as the game lays them.
      ([ui, items, hirelings, boxes]) => ({ ui: withWarlockRows('ui', ui), items: withWarlockRows('items', items), hirelings, boxes }),
      () => ({ ui: null, items: null, hirelings: null, boxes: null }),
    );
  return artLoading;
}

async function openRun(id: string) {
  dialog.replaceChildren(h('p', 'lb-quiet', t('loading')));
  if (!dialog.open) dialog.showModal();
  let run: StoredRun;
  let art: Art;
  try {
    [run, art] = await Promise.all([api<StoredRun>(`/runs/${encodeURIComponent(id)}`), loadArt()]);
  } catch (error) {
    // 410: the run left every board's first 100, and only its summary is kept (storage revised 24 Oct).
    const gone = (error as Error).message === '410';
    dialog.replaceChildren(closeButton(), h('p', gone ? 'lb-quiet' : 'lb-quiet lb-offline', t(gone ? 'runGone' : 'offline')));
    return;
  }
  if (state.run !== id) return;
  if (lang === 'ko') await loadKorean();
  dialog.replaceChildren(...runView(run, art));
  void document.fonts.ready.then(() => fitText(dialog.querySelectorAll<HTMLElement>('.lb-sheet-box, .lb-tree-tab'), 7));
}

/** Each element's text shrunk until it fits its box, as the game's screens pick a smaller font for a long line. */
function fitText(els: Iterable<HTMLElement>, min: number) {
  for (const el of els) {
    el.style.fontSize = '';
    let size = parseFloat(getComputedStyle(el).fontSize);
    while ((el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) && size > min) {
      size -= 0.5;
      el.style.fontSize = `${size}px`;
    }
  }
}

function closeButton() {
  const b = h('button', 'lb-close', '×') as HTMLButtonElement;
  b.type = 'button';
  b.setAttribute('aria-label', t('close'));
  b.addEventListener('click', () => dialog.close());
  return b;
}

function section(title: string, ...children: Node[]) {
  const s = h('section', 'lb-run-part');
  s.append(h('h3', '', title), ...children);
  return s;
}

/** A find ware's ranks (record.ts FindRanks) as Charsi's window counts them: "7", or "10 + 40" past his maximum. */
const findRanksText = ranksText;

/** Charsi's ranks as the record names them (HOR-5895): a ware a row, its ranks as her window counts them; none held says so. */
function charsiRanksView(rows: { name: string; ranks: string }[]) {
  const table = h('table', 'lb-points lb-charsi-ranks');
  const head = h('tr');
  head.append(h('th', '', t('charsi')), h('th', ''));
  table.append(head);
  for (const row of rows) {
    const tr = h('tr');
    tr.append(h('th', '', game(row.name)), h('td', '', row.ranks));
    table.append(tr);
  }
  if (rows.length === 0) {
    const tr = h('tr');
    tr.append(h('th', '', t('none')), h('td', '', ''));
    table.append(tr);
  }
  return table;
}

function facts(rows: [string, string][]) {
  const dl = h('dl', 'lb-facts');
  for (const [k, v] of rows) dl.append(h('dt', '', k), h('dd', '', v));
  return dl;
}

/** A part folded shut, its title the summary. */
function more(title: string, ...children: Node[]) {
  const d = h('details', 'lb-more-part');
  d.append(h('summary', '', title), ...children);
  return d;
}

/** A box on a D2 panel, at its place in the panel's 320-pixel art. */
function placed<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, [x, y, w, ht]: Rect) {
  const el = h(tag, cls);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${w}px`;
  el.style.height = `${ht}px`;
  return el;
}

const artUrl = (file: string | undefined) => (file ? `url("${d2Url(file)}")` : '');

function runView(run: StoredRun, art: Art): Node[] {
  const hero = run.hero;
  const head = h('header', 'lb-run-head');
  const title = h('h2', `lb-run-title${hero.glow ? ' glow' : ''}`, run.name ?? className(hero.class));
  title.id = 'run-title';
  const board = `${run.board.kind === 'tier' ? t('terrorTier', run.board.tier) : t(run.board.difficulty)}${run.mode === 'hc' ? ` · ${t('hardcore')}` : ''}`;
  // The farm or a Pandemonium level (HOR-6176) by its name, an act by its number.
  const where = [board, typeof run.act === 'string' ? t(run.act) : run.act ? t('act', run.act) : null].filter(Boolean).join(' · ');
  // The time, the board, the day and what's worth knowing about the run, in plain words at the top.
  const marks = h('p', 'lb-run-marks');
  const mark = (text: string, cls = '') => marks.append(h('span', `lb-mark${cls}`, text));
  // A Hardcore hero's (HOR-3541), in D2's red.
  if (run.mode === 'hc') mark(t('hardcore'), ' bad');
  if (run.flags.length) mark(t('flaggedMark'), ' bad');
  if (run.unverified) mark(t(run.mode === 'hc' ? 'unrankedMark' : 'unverifiedMark'), ' bad');
  // A run not proven yet (HOR-7811), reached by its link alone: the one word its player's You tab says.
  if (run.checking) mark(t('pendingMark'));
  if (run.replay) mark(t('replay'));
  if (run.continued) mark(t('continued'));
  if (hero.glow) mark(`✦ ${t('glow')}`, ' gold');
  if (run.notes.includes('imported')) mark(t('importedMark'));
  head.append(
    title,
    h('p', 'lb-run-time', formatTime(run.time)),
    h('p', 'lb-run-line', `${className(hero.class)} · ${t('level')} ${hero.level} · ${where} · ${formatDay(run.endedAt, lang)}`),
  );
  if (marks.firstChild) head.append(marks);
  // The close button first, held at the panel's top as it scrolls (on a narrow screen the panel is the whole screen).
  const out: Node[] = [closeButton(), head];
  if (run.flags.length) {
    const ul = h('ul', 'lb-flags');
    for (const f of run.flags) ul.append(h('li', '', FLAG_TEXT[lang][f] ?? f));
    out.push(section(t('flags'), ul));
  }
  if (run.unverified) {
    const ul = h('ul', 'lb-flags');
    for (const w of run.unverified) ul.append(h('li', '', WHY_TEXT[lang][w] ?? w));
    out.push(section(t(run.mode === 'hc' ? 'whyUnranked' : 'whyUnverified'), ul));
  }
  if (run.notes.includes('imported')) out.push(h('p', 'lb-note', t('imported')));

  // D2's inventory, character screen and her passives side by side; then the three skill trees under them.
  const hold = h('div', 'lb-hero');
  // Her Charms window (HOR-1367) under her paper doll, as a version 3 record has it.
  const gear = section(t('gear'), paperDollView(hero, art));
  if (hero.charms?.length) gear.append(charmsView(hero, art));
  hold.append(gear, section(t('stats'), ...sheetView(run, art)), section(t('passives'), passivesView(hero, art)));
  out.push(hold, section(t('skills'), treesView(hero, art)));
  // Her mercenary under her, on D2's hireling panel (HOR-2716).
  const merc = mercView(run, art);
  if (merc) out.push(merc);

  // Where her points came from, and the run's own facts, for whoever asks.
  const charsiRows = charsiRankRows(hero.charsiRanks);
  const table = h('table', 'lb-points');
  const th = h('tr');
  for (const k of ['', 'attributes', 'cards', 'spent', 'charsi']) th.append(h('th', '', k ? t(k) : ''));
  table.append(th);
  for (const a of ATTRS) {
    const tr = h('tr');
    tr.append(h('th', '', t(a)), h('td', '', String(hero.attributes[a])), h('td', '', String(hero.points.cards[a])), h('td', '', String(hero.points.spent[a])), h('td', '', String(hero.points.charsi[a])));
    table.append(tr);
  }
  const about: [string, string][] = [
    [t('unspent'), String(hero.points.unspent)],
    [t('tomes'), String(hero.points.tomes)],
    // Charsi's find ranks (HOR-4797), as his window counts them: "10 + 40" past his maximum. A record naming every rank
    // (HOR-5895) has them in its list of her ranks instead.
    ...(hero.findRanks && !charsiRows ? ([[t('charsiMagicFind'), findRanksText(hero.findRanks.magicFind)], [t('charsiGoldFind'), findRanksText(hero.findRanks.goldFind)]] as [string, string][]) : []),
    [t('trees'), hero.trees.map((n) => `+${n}`).join(' / ')],
    [t('build'), run.build],
    [t('sent'), run.platform === 'desktop' ? t('platformDesktop') : t('platformWeb')],
  ];
  if (run.affixes?.length) about.push([t('affixes'), run.affixes.map(game).join(', ')]);
  // Every rank of Charsi's the record names (HOR-5895, HOR-5357), beside the points: a record from before has none.
  const charsiTable = charsiRows ? charsiRanksView(charsiRows) : null;
  const tables = charsiTable ? h('div', 'lb-points-pair') : null;
  tables?.append(table, charsiTable!);
  out.push(more(t('points'), tables ?? table, facts(about)));

  const player = h('a', 'lb-player-link', t('playerRuns')) as HTMLAnchorElement;
  player.href = `${location.pathname}${writeState({ ...state, player: run.player, run: null })}`;
  player.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    state.run = null;
    dialog.close();
    go({ player: run.player, run: null });
    void drawAll();
    scrollTo({ top: 0 });
  });
  out.push(h('p', 'lb-run-foot'));
  (out.at(-1) as HTMLElement).append(player);
  return out;
}

/** Her gear on D2's paper doll: each slot its item's inventory picture, or its name in its colour; hover or tap for D2's box. */
function paperDollView(hero: StoredRun['hero'], art: Art) {
  const doll = h('div', 'lb-doll lb-panel-art');
  if (art.ui?.inventoryPanel) {
    doll.classList.add('art');
    doll.style.backgroundImage = artUrl(art.ui.inventoryPanel);
  }
  const worn = hero.gear.map((g) => g.item);
  for (const { slot, rect, gear } of paperDoll(hero.gear, art.ui?.inventory?.slots ?? undefined)) {
    doll.append(slotView(slot, rect, gear, art, { cls: hero.class, level: hero.level, worn }));
  }
  return doll;
}

/**
 * Her Charms window (HOR-1367): the 8×4 grid in the inventory's own art (lbHero.ts CHARM_FRAME), each charm its picture
 * on its cells, D2's box on hover or tap; without the art, the same cells drawn plain.
 */
function charmsView(hero: StoredRun['hero'], art: Art) {
  const frame = h('div', 'lb-charms');
  frame.style.width = `${CHARM_FRAME.width}px`;
  frame.style.height = `${CHARM_FRAME.height}px`;
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', game('Charms'));
  if (art.ui?.inventoryPanel) {
    frame.classList.add('art');
    for (const { at, from } of CHARM_FRAME.pieces) {
      const piece = placed('div', 'lb-charms-art', [at[0], at[1], from[2], from[3]]);
      piece.style.backgroundImage = artUrl(art.ui.inventoryPanel);
      piece.style.backgroundPosition = `-${from[0]}px -${from[1]}px`;
      frame.append(piece);
    }
  }
  const worn = hero.gear.map((g) => g.item);
  const where = game('Charms');
  for (const { charm, rect } of charmCells(hero.charms ?? [])) {
    const shown = itemName(charm.item);
    const box = placed('button', `lb-doll-slot lb-charm ${shown.rarity}`, rect) as HTMLButtonElement;
    box.type = 'button';
    const name = gameItem(shown.name, shown.rarity, shown.base);
    box.setAttribute('aria-label', `${where}: ${name}`);
    const picture = itemPicture(charm.item, art.items);
    const label = h('span', 'lb-doll-name', name);
    label.style.color = RARITY_COLOR[shown.rarity];
    if (picture) {
      const img = h('img');
      img.alt = '';
      img.width = picture.width;
      img.height = picture.height;
      img.decoding = 'async';
      img.src = d2Url(picture.file);
      img.addEventListener('error', () => img.replaceWith(label));
      box.append(img);
    } else box.append(label);
    boxOn(box, () => itemLines({ slot: 'head', item: charm.item }, where, art, { cls: hero.class, level: hero.level, worn }));
    frame.append(box);
  }
  return frame;
}

/**
 * Whose an item is, for its box: her class and level, or his level and Strength and Dexterity; and what they wear, for a
 * set item's set (HOR-174).
 */
type Owner = { cls?: LbClass; level: number; wearer?: { level: number; strength: number; dexterity: number }; worn?: PackedItem[] };

/** One slot of a paper doll: its item's picture (or its name in its colour), D2's box on hover or tap; empty, its name. */
function slotView(slot: LbSlot, rect: Rect, gear: GearRecord | null, art: Art, owner: Owner) {
  const shown = gear && itemName(gear.item);
  const box = placed('button', `lb-doll-slot${shown ? ` ${shown.rarity}` : ' empty'}`, rect) as HTMLButtonElement;
  box.type = 'button';
  const where = game(SLOT_NAMES[slot]);
  if (!gear || !shown) {
    box.setAttribute('aria-label', `${where}: ${t('none')}`);
    box.append(h('span', 'lb-doll-empty', where));
    box.disabled = true;
    return box;
  }
  const name = gameItem(shown.name, shown.rarity, shown.base);
  box.setAttribute('aria-label', `${where}: ${name}`);
  const picture = itemPicture(gear.item, art.items);
  const label = h('span', 'lb-doll-name', name);
  label.style.color = RARITY_COLOR[shown.rarity];
  if (picture) {
    const img = h('img');
    img.alt = '';
    img.width = picture.width;
    img.height = picture.height;
    img.decoding = 'async';
    img.src = d2Url(picture.file);
    img.addEventListener('error', () => img.replaceWith(label));
    box.append(img);
  } else box.append(label);
  boxOn(box, () => itemLines(gear, where, art, owner));
  return box;
}

/**
 * D2's item box: the slot, the name and base in the item's colour, then its lines in theirs, as the game words them
 * from the item's data (src/game/itemBoxLines.ts, loaded with the hosted item tables as a run opens). Without them, its
 * name and base alone.
 */
function itemLines(g: GearRecord, where: string, art: Art, owner: Owner): BoxLine[] {
  const shown = itemName(g.item);
  const box = art.boxes?.boxLines(g.item, owner.cls, owner.level, owner.wearer, owner.worn) ?? null;
  const name = box?.name ?? shown.name;
  const base = box ? box.base : shown.rarity === 'unique' || shown.rarity === 'runeword' || shown.rarity === 'set' || shown.rarity === 'rare' ? shown.base : null;
  const lines: BoxLine[] = [
    { text: where, color: D2_COLORS.grey, small: true },
    { text: gameItem(name, shown.rarity, shown.base), color: RARITY_COLOR[shown.rarity] },
  ];
  if (base && base !== name) lines.push({ text: gameItem(base, 'normal'), color: shown.rarity === 'runeword' ? D2_COLORS.grey : RARITY_COLOR[shown.rarity] });
  for (const line of box?.lines ?? []) lines.push({ text: game(line.text), color: LINE_COLOR[line.color] });
  return lines;
}

/** A D2 skill icon (48 square), from its sheet when the files have it; `dim` is D2's pressed frame. */
function skillIconView(icon: string, art: Art, dim: boolean, fallback: string) {
  const spot = iconSpot(art.ui?.skillIcons ?? null, icon, dim);
  const el = h('span', 'lb-skill-icon');
  if (spot) {
    el.style.backgroundImage = artUrl(spot.file);
    el.style.backgroundPosition = `${spot.x}px ${spot.y}px`;
  } else el.append(h('span', 'lb-skill-icon-name', fallback));
  return el;
}

/** The class's three tree pages side by side, each as D2's skill window shows it: her skills at their slots with their levels. */
function treesView(hero: StoredRun['hero'], art: Art) {
  const box = h('div', 'lb-trees');
  const { pages, extra } = treePages(hero.class, hero);
  const trees = art.ui?.classTrees?.[hero.class];
  const labels = ([1, 2, 3] as const).map((p) => game((trees?.labels[p - 1] ?? TREE_NAMES[hero.class][p - 1]).replace(/\s*\n\s*/g, ' ')));
  for (const { page, slots } of pages) {
    const fig = h('figure', 'lb-tree lb-panel-art');
    fig.setAttribute('aria-label', labels[page - 1]);
    if (trees) {
      fig.classList.add('art');
      fig.style.backgroundImage = `${artUrl(trees.tabs)}, ${artUrl(trees.pages[page - 1])}`;
    }
    // The three tabs, this page's open (white), as D2 shows the window on it.
    for (const p of [3, 2, 1] as const) {
      const tab = placed('span', `lb-tree-tab${p === page ? ' open' : ''}`, [232, TREE_TABS[p], 84, 106]);
      tab.textContent = labels[p - 1];
      tab.setAttribute('aria-hidden', 'true');
      fig.append(tab);
    }
    for (const s of slots) {
      const slot = placed('button', `lb-tree-slot${s.level === null ? ' unlearned' : ''}`, [s.x, s.y, TREE.icon, TREE.icon]);
      (slot as HTMLButtonElement).type = 'button';
      const name = game(s.name);
      const level = s.level === null ? t('notLearned') : t('levelN', s.level);
      slot.setAttribute('aria-label', `${name}: ${level}`);
      slot.append(skillIconView(s.icon, art, s.level === null, name));
      if (s.level !== null) slot.append(h('span', 'lb-tree-level', String(s.level)));
      // The option she ran with (HOR-3048): a gold corner and its name under the icon, as the game's own tree marks it.
      const mod = s.level !== null && s.mod ? game(s.mod) : null;
      if (mod) {
        slot.classList.add('modded');
        slot.append(h('span', 'lb-tree-mod', mod));
        slot.setAttribute('aria-label', `${name}: ${level}, ${game(`Modifier: ${s.mod}`)}`);
      }
      const color = s.level === null ? D2_COLORS.grey : D2_COLORS.white;
      boxOn(slot, () => [
        { text: name, color },
        { text: level, color, small: true },
        ...(s.mod && s.level !== null ? [{ text: game(`Modifier: ${s.mod}`), color: D2_COLORS.gold, small: true }] : []),
      ]);
      fig.append(slot);
    }
    box.append(fig);
  }
  if (extra.length) box.append(h('p', 'lb-quiet', extra.map((s) => `${game(s.name)} ${s.level}`).join(' · ')));
  return box;
}

/** Her passives in their own block, as the game's passive row: each with its icon, its name and her level. */
function passivesView(hero: StoredRun['hero'], art: Art) {
  const held = passiveRow(hero.class, hero).filter((p) => p.level !== null);
  if (!held.length) return h('p', 'lb-quiet', t('none'));
  const list = h('ul', 'lb-passives');
  for (const p of held) {
    const li = h('li');
    const name = game(p.name);
    let icon: HTMLElement;
    if ('item' in p.icon) {
      icon = h('span', 'lb-skill-icon lb-item-icon');
      const file = art.ui?.itemIcons?.[p.icon.item];
      if (file) icon.style.backgroundImage = artUrl(file);
      else icon.append(h('span', 'lb-skill-icon-name', name));
    } else icon = skillIconView(p.icon.skill, art, false, name);
    li.append(icon, h('span', 'lb-passive-name', name), h('span', 'lb-passive-level', String(p.level)));
    // An aura's option she ran with (HOR-3048).
    if (p.mod) li.append(h('span', 'lb-passive-mod', game(p.mod)));
    list.append(li);
  }
  return list;
}

/** Her numbers on D2's character screen, the rows it has no box for folded under it. */
function sheetView(run: StoredRun, art: Art): Node[] {
  const hero = run.hero;
  const sheet = h('div', 'lb-sheet lb-panel-art');
  if (art.ui?.statsPanel) {
    sheet.classList.add('art');
    sheet.style.backgroundImage = artUrl(art.ui.statsPanel);
  }
  const text = (rect: Rect, value: string, cls: string, color: string = D2_COLORS.white) => {
    const el = placed('span', cls, rect);
    el.textContent = value;
    el.style.color = color;
    sheet.append(el);
    return el;
  };
  text(SHEET_HEADER.name, run.name ?? className(hero.class), 'lb-sheet-box');
  text(SHEET_HEADER.class, className(hero.class), 'lb-sheet-box');
  for (const [key, label, value] of [
    ['level', game('Level'), String(hero.level)],
    ['experience', game('Experience'), sheetNumber(hero.xp)],
    ['next', t('nextLevel'), String(xpForLevel(hero.level))],
  ] as const) {
    const el = placed('span', 'lb-sheet-box lb-sheet-pair', SHEET_HEADER[key]);
    el.append(h('span', 'lb-sheet-label', label), h('span', '', value));
    sheet.append(el);
  }
  const { boxes, rest } = characterSheet(hero.stats);
  for (const b of boxes) {
    const el = text(b.rect, b.kind === 'label' ? game(b.text) : b.text, `lb-sheet-box ${b.kind === 'label' ? 'lb-sheet-label' : 'lb-sheet-value'}`, D2_COLORS[b.color]);
    // The row's whole line on its hover, as the game's screen has it.
    boxOn(el, () => [{ text: `${game(b.stat)}: ${b.value}`, color: D2_COLORS.white }]);
  }
  const out: Node[] = [sheet];
  if (rest.length) {
    const dl = h('dl', 'lb-stats-rows');
    for (const row of rest) dl.append(h('dt', '', game(row.label)), h('dd', '', row.value));
    out.push(more(t('allStats'), dl));
  }
  return out;
}

/**
 * Her mercenary as D2's hireling panel shows him (HOR-2716): his portrait, his slots with their pictures and D2's boxes,
 * his name, type and level (the hero's experience his), his eight rows, his two picks with their icons and levels, his
 * life; beside it, his picks by name and Charsi's wares for him. Null when the run carries none.
 */
function mercView(run: StoredRun, art: Art): Node | null {
  const merc = run.merc;
  if (!merc) return null;
  const hero = run.hero;
  const panel = h('div', 'lb-npc lb-panel-art');
  if (art.hirelings?.panel?.file) {
    panel.classList.add('art');
    panel.style.backgroundImage = artUrl(art.hirelings.panel.file);
  }
  const portrait = art.hirelings?.types?.[merc.type]?.portrait;
  if (portrait) {
    const face = placed('img', 'lb-npc-face', NPC.face) as HTMLImageElement;
    face.alt = '';
    face.src = d2Url(portrait);
    face.addEventListener('error', () => face.remove());
    panel.append(face);
  }
  const dollGear = mercDoll(merc, art.hirelings?.slots);
  const worn = dollGear.flatMap(({ gear }) => (gear ? [gear.item] : []));
  for (const { slot, rect, gear } of dollGear) {
    panel.append(slotView(slot, rect, gear, art, { level: merc.level, wearer: { level: merc.level, strength: merc.stats.strength, dexterity: merc.stats.dexterity }, worn }));
  }
  const text = (rect: Rect, value: string, cls: string, color: string = D2_COLORS.white) => {
    const el = placed('span', cls, rect);
    el.textContent = value;
    el.style.color = color;
    panel.append(el);
    return el;
  };
  text(NPC.header.name, merc.name, 'lb-sheet-box');
  text(NPC.header.type, game(merc.typeName), 'lb-sheet-box');
  for (const [key, label, value, color] of [
    ['experience', game('Experience'), sheetNumber(hero.xp), D2_COLORS.white],
    ['level', game('Level'), String(merc.level), D2_COLORS.white],
    ['next', t('nextLevel'), String(xpForLevel(hero.level)), D2_COLORS.white],
  ] as const) {
    const el = placed('span', 'lb-sheet-box lb-sheet-pair', NPC.header[key]);
    el.append(h('span', 'lb-sheet-label', label), h('span', '', value));
    el.style.color = color;
    panel.append(el);
  }
  for (const row of mercRows(merc)) {
    text(row.labelRect, game(row.label), 'lb-sheet-box lb-sheet-label', D2_COLORS[row.labelColor]);
    const value = text(row.valueRect, row.value, 'lb-sheet-box lb-sheet-value', D2_COLORS[row.color]);
    const whole = 'whole' in row ? row.whole : row.value;
    boxOn(value, () => [{ text: `${game(row.label)}: ${whole}`, color: D2_COLORS.white }]);
  }
  const life = placed('span', 'lb-sheet-box lb-sheet-pair', NPC.life);
  life.append(h('span', 'lb-sheet-label', game('Life')), h('span', '', merc.dead ? '0' : `${merc.stats.life} / ${merc.stats.lifeMax}`));
  panel.append(life);
  merc.picks.forEach((pick, i) => {
    const rect = NPC.picks[i];
    if (!rect) return;
    const open = merc.level >= pick.opensAt;
    const slot = placed('button', `lb-tree-slot${open ? '' : ' unlearned'}`, rect) as HTMLButtonElement;
    slot.type = 'button';
    const name = game(pick.name);
    const level = open ? t('levelN', pick.level) : t('mercOpensAt', pick.opensAt);
    slot.setAttribute('aria-label', `${name}: ${level}`);
    slot.append(skillIconView(mercPickIcon(merc, pick.id) ?? '', art, !open, name));
    boxOn(slot, () => [
      { text: name, color: D2_COLORS.white },
      { text: level, color: open ? D2_COLORS.white : D2_COLORS.red, small: true },
    ]);
    panel.append(slot);
    if (open) text([rect[0] + NPC.pickLevel.dx, rect[1] + NPC.pickLevel.dy, NPC.pickLevel.width, NPC.pickLevel.height], String(pick.level), 'lb-sheet-box lb-sheet-value');
  });
  // Beside the panel: what a reader asks first, in plain words.
  const about: [string, string][] = [
    [t('mercType'), game(merc.typeName)],
    [t('mercPicks'), merc.picks.map((p) => `${game(p.name)} ${p.level}`).join(' · ') || t('none')],
  ];
  const w = merc.wares;
  // Rounded as Charsi's box writes them (HOR-4801): the record keeps them unrounded, +104.12326318636997% life.
  if (w.life || w.resist || w.defense) about.push([t('mercWares'), t('mercWaresLine', ...[w.life, w.resist, w.defense].map(shortNumber))]);
  const side = h('div', 'lb-npc-side');
  if (merc.dead) {
    const marks = h('p', 'lb-run-marks');
    marks.append(h('span', 'lb-mark bad', t('mercFallen')));
    side.append(marks);
  }
  side.append(facts(about));
  const hold = h('div', 'lb-hero lb-merc');
  hold.append(panel, side);
  return section(t('merc'), hold);
}

/** CLASS_TREES' tree names, for a page whose files have no tab labels. */
const TREE_NAMES = Object.fromEntries(CLASSES.map((cls) => [cls, EVERY_CLASS_TREES[cls].trees.map((tr) => tr.name)])) as Record<LbClass, string[]>;

const SLOT_NAMES: Record<LbSlot, string> = {
  weapon: 'Weapon',
  shield: 'Shield',
  head: 'Helm',
  body: 'Armor',
  gloves: 'Gloves',
  belt: 'Belt',
  boots: 'Boots',
  amulet: 'Amulet',
  ring1: 'Ring',
  ring2: 'Ring',
};

// ---- D2's hover box on a doll's or a tree's slot: shown on hover or focus, and on a tap --------------------------

interface BoxLine {
  text: string;
  color: string;
  small?: boolean;
}

const itemBox = h('div', 'lb-itembox');
itemBox.setAttribute('role', 'tooltip');
itemBox.hidden = true;
let boxFor: HTMLElement | null = null;

function showBox(target: HTMLElement, lines: BoxLine[]) {
  boxFor = target;
  itemBox.replaceChildren(
    ...lines.map((l) => {
      const line = h('div', l.small ? 'lb-itembox-line small' : 'lb-itembox-line', l.text);
      line.style.color = l.color;
      return line;
    }),
  );
  // In the dialog, which is the top layer: a box outside it would be under its backdrop.
  if (itemBox.parentNode !== dialog) dialog.append(itemBox);
  itemBox.hidden = false;
  // Above the slot where it fits, as D2's, else under it; held inside the window.
  const r = target.getBoundingClientRect();
  const w = itemBox.offsetWidth;
  const ht = itemBox.offsetHeight;
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  let top = r.top - ht - 6;
  if (top < 8) top = Math.min(innerHeight - ht - 8, r.bottom + 6);
  itemBox.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(8, top))}px)`;
}

function hideBox() {
  itemBox.hidden = true;
  boxFor = null;
}

function boxOn(target: HTMLElement, lines: () => BoxLine[]) {
  let touched = false;
  target.addEventListener('pointerdown', (e) => {
    touched = e.pointerType !== 'mouse';
  });
  target.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') showBox(target, lines());
  });
  target.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && boxFor === target) hideBox();
  });
  target.addEventListener('focus', () => {
    if (!touched) showBox(target, lines());
  });
  target.addEventListener('blur', () => boxFor === target && hideBox());
  // A tap shows it, a second tap on it (or one elsewhere) puts it away.
  target.addEventListener('click', (e) => {
    e.stopPropagation();
    if (touched && boxFor === target && !itemBox.hidden) hideBox();
    else showBox(target, lines());
    touched = false;
  });
}
dialog.addEventListener('click', () => boxFor && hideBox());
dialog.addEventListener('scroll', () => boxFor && hideBox(), { passive: true });

// ---- A player's runs -------------------------------------------------------------------------------------------

/**
 * A player's page: her heroes of both modes by class (HOR-3541), Softcore's first, a Hardcore hero's card marked in D2's
 * red; each mode's runs come from its own call, and either failing leaves the other.
 */
async function drawPlayer() {
  const box = $('player');
  box.replaceChildren(h('p', 'lb-quiet', t('loading')));
  const id = encodeURIComponent(state.player!);
  const [sc, hc] = await Promise.all([api<PlayerResponse>(`/players/${id}`).catch(() => null), api<PlayerResponse>(`/players/${id}?mode=hc`).catch(() => null)]);
  if (!sc && !hc) {
    box.replaceChildren(backLink(), h('p', 'lb-quiet lb-offline', t('offline')));
    return;
  }
  const { groups: heroes, name, runs } = playerModes(sc, hc);
  const head = h('div', 'lb-player-head');
  head.append(backLink(), h('h2', 'lb-player-title', name ? t('playerTitle', name) : t('unnamed')), h('p', 'lb-quiet', t('playerSub')));
  if (!runs) {
    box.replaceChildren(head, h('p', 'lb-quiet', t('playerEmpty')));
    return;
  }
  charts.clear();
  const groups = heroes.map((g) => {
    const card = h('article', `lb-class-card${g.mode === 'hc' ? ' hc' : ''}`);
    const title = h('h3');
    title.append(Object.assign(h('span', 'dot'), { style: `background:${CLASS_COLOR[g.cls]}` }), document.createTextNode(`${className(g.cls)} · ${t('level')} ${g.level}`));
    title.append(h('span', `lb-tag lb-mode-tag${g.mode === 'hc' ? ' hc' : ''}`, t(g.mode === 'hc' ? 'hardcore' : 'softcore')));
    // Her furthest tier, as a tile; the tiers' own times are in her rows.
    const best = h('div', 'lb-tiles lb-best');
    const tiers = [...g.best.keys()].filter((k) => k.startsWith('tier-')).map((k) => Number(k.slice(5)));
    if (tiers.length) {
      const tile = h('div', 'lb-tile');
      tile.append(h('span', 'lb-tile-n', String(Math.max(...tiers))), h('span', 'lb-tile-k', t('tileHighest')));
      best.append(tile);
    }
    const rows = h('div');
    const table = boardTable(g.runs.slice(0, 10), true);
    if (g.runs.length) rows.append(table);
    if (g.runs.length > 10) {
      const more = h('button', 'lb-more', t('moreRows', g.runs.length));
      more.type = 'button';
      more.addEventListener('click', () => rows.replaceChildren(boardTable(g.runs, true)));
      rows.append(more);
    }
    card.append(title, h('p', 'lb-quiet', `${t('runsN', g.runs.length)} · ${t('bestOn')}`), best);
    // Her climb up Terror: her best time on each tier she has cleared, tier by tier.
    const climb = tiers.sort((a, b) => a - b);
    if (climb.length > 1) {
      const box = question(t('climb'), t('climbRead'), null, (width) =>
        lineChart({
          width,
          height: 200,
          labels: climb.map((n) => t('tierN', n)),
          series: [{ id: g.cls, name: className(g.cls), color: CLASS_COLOR[g.cls], values: climb.map((n) => g.best.get(`tier-${n}`)!.time) }],
          format: formatTime,
          time: true,
          label: t('climb'),
        }),
      );
      box.classList.add('lb-climb');
      card.append(box);
    }
    card.append(rows);
    return card;
  });
  box.replaceChildren(head, ...groups);
  redrawCharts();
}

function backLink() {
  const a = h('a', 'lb-back', `‹ ${t('back')}`) as HTMLAnchorElement;
  a.href = location.pathname;
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go({ player: null, run: null });
    void drawAll();
  });
  return a;
}

// ---- A player found by name (HOR-4132) -------------------------------------------------------------------------

const findBox = $<HTMLInputElement>('find-name');
const found = $<HTMLUListElement>('found');
/** The latest search's number: an older answer arriving late draws nothing. */
let finding = 0;
let findTimer = 0;

/** The players whose name holds what's typed, both modes' (her page shows both), as a list under the box. */
async function find(openFirst = false) {
  const key = findKey(findBox.value);
  const token = ++finding;
  if (!key) {
    found.hidden = true;
    return;
  }
  found.hidden = false;
  found.replaceChildren(h('li', 'lb-quiet', t('loading')));
  const name = encodeURIComponent(key);
  const [sc, hc] = await Promise.all([api<FindResponse>(`/players?name=${name}`).catch(() => null), api<FindResponse>(`/players?name=${name}&mode=hc`).catch(() => null)]);
  if (token !== finding) return;
  if (!sc && !hc) {
    found.replaceChildren(h('li', 'lb-quiet lb-offline', t('offline')));
    return;
  }
  const players = foundPlayers(key, sc, hc);
  if (!players.length) {
    found.replaceChildren(h('li', 'lb-quiet', t('findNone', findBox.value.trim())));
    return;
  }
  if (openFirst) return openFound(players[0]);
  found.replaceChildren(...players.map(foundRow));
}

function foundRow(p: Found) {
  const li = h('li');
  const a = h('a', 'lb-found-row') as HTMLAnchorElement;
  a.href = `${location.pathname}${writeState({ ...state, player: p.player, run: null })}`;
  const classes = h('span', 'lb-found-classes');
  for (const cls of p.classes) classes.append(Object.assign(h('span', 'dot'), { style: `background:${CLASS_COLOR[cls]}`, title: className(cls) }));
  a.append(h('span', 'lb-found-name', p.name), classes, h('span', 'lb-quiet', `${t('level')} ${p.level} · ${t('runsN', p.runs)}`));
  if (p.modes.includes('hc')) a.append(h('span', 'lb-tag lb-mode-tag hc', t('hardcore')));
  a.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    openFound(p);
  });
  li.append(a);
  return li;
}

function openFound(p: Found) {
  findBox.value = '';
  found.hidden = true;
  go({ player: p.player, run: null });
  void drawAll();
  scrollTo({ top: 0 });
}

findBox.addEventListener('input', () => {
  clearTimeout(findTimer);
  findTimer = window.setTimeout(() => void find(), 300);
});
findBox.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') found.hidden = true;
});
// Enter opens the first player found.
$('find').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(findTimer);
  void find(true);
});
document.addEventListener('click', (e) => {
  if (!$('find').contains(e.target as Node)) found.hidden = true;
});

// ---- The statistics --------------------------------------------------------------------------------------------

let stats: StatsResponse | null = null;
let skillClass: LbClass | null = null;
let itemClass: LbClass | null = null;
let modClass: LbClass | null = null;
/** Each chart's drawing at its box's width, run again when the width changes. */
const charts = new Map<HTMLElement, () => string>();

/** The headline fact only a board's first row has: who holds the highest tier. */
interface Leaders {
  tier: { tier: number; row: BoardRow | null } | null;
}
let leaders: Leaders | null = null;

/** The headline leaders of the page's mode (HOR-3541): Hardcore's from its own boards. */
async function loadLeaders(): Promise<Leaders> {
  const mode = state.mode;
  const first = (board: string) =>
    api<BoardResponse>(`/boards/${board}${query({ limit: '1' })}`).then(
      (b) => b.rows[0] ?? null,
      () => null,
    );
  const tierList = await api<TiersResponse>(`/tiers${query({ mode: modeQuery(mode) })}`).catch(() => null);
  const highest = tierList?.highest ?? 0;
  return { tier: highest ? { tier: highest, row: await first(boardKeyOf('terror', highest, mode)) } : null };
}

async function drawStats(refetch = false) {
  const body = $('stats-body');
  const lead = $('stats-lead');
  if (refetch || !stats) {
    if (!body.firstChild) body.replaceChildren(h('p', 'lb-quiet', t('loading')));
    try {
      // One mode's (HOR-3541): Hardcore's statistics apart from Softcore's.
      [stats, leaders] = await Promise.all([api<StatsResponse>(`/stats${query({ mode: modeQuery(state.mode) })}`), loadLeaders()]);
    } catch {
      stats = null;
      lead.textContent = '';
      body.replaceChildren(h('p', 'lb-quiet lb-offline', t('offline')));
      return;
    }
  }
  const s = stats;
  charts.clear();
  const number = (n: number) => n.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-GB');
  // Every run counted is legit (HOR-2866): the service refuses the rest. Hardcore's say they're its own (HOR-3541).
  const hc = state.mode === 'hc';
  $('stats-title').textContent = t(hc ? 'hcStatsTitle' : 'statsTitle');
  const legit = `${t('legitOnly')}${hc ? ` ${t('hcLegitOnly')}` : ''}`;
  lead.textContent = s.totals.runs
    ? `${t(s.totals.runs === 1 ? 'statsLeadOne' : 'statsLead', number(s.totals.runs), number(s.totals.players))}${s.totals.flagged ? ` ${t('statsLeadFlagged', number(s.totals.flagged))}` : ''} ${legit}`
    : legit;
  if (!s.totals.runs) {
    body.replaceChildren(h('p', 'lb-quiet', t(hc ? 'hcEmpty' : 'noData')));
    return;
  }
  const { played, builds, unique } = headlines(s);
  const who = (row: BoardRow) => (row.name ? `${row.name} · ${className(row.class)}` : className(row.class));

  // The headline facts: each a big number or name, a line saying what it is, a line saying whose.
  const strip = h('div', 'lb-heads');
  const head = (value: string, label: string, sub: string, color?: string) => {
    const tile = h('div', 'lb-head');
    const v = h('span', 'lb-head-n', value);
    if (color) v.style.color = color;
    tile.append(v, h('span', 'lb-head-k', label), h('span', 'lb-head-sub', sub));
    strip.append(tile);
  };
  if (leaders?.tier) head(t('tier', leaders.tier.tier), t('headTier'), leaders.tier.row ? who(leaders.tier.row) : '');
  if (played) head(className(played.cls), t('headPlayed'), t('ofRuns', formatShare(played.share)), CLASS_COLOR[played.cls]);
  if (unique) head(gameItem(unique.name, 'unique'), t('headUnique'), t('inRuns', formatShare(unique.share)), RARITY_COLOR.unique);

  // Each class's most held build, in a few words; its every skill a tap away.
  const buildBox = h('section', 'lb-builds');
  buildBox.append(h('h3', 'lb-builds-title', t('buildsHead')));
  const list = h('ul', 'lb-builds-list');
  for (const b of builds) {
    const li = h('li', 'lb-build-card');
    li.style.setProperty('--cls', CLASS_COLOR[b.cls]);
    const words = b.names.map(game).join(', ');
    const d = h('details');
    const summary = h('summary');
    summary.append(h('span', 'lb-build-class', className(b.cls)), h('span', 'lb-build-words', b.more ? `${words} ${t('buildMore', b.more)}` : words), h('span', 'lb-build-share', t('buildShare', formatShare(b.share), className(b.cls))));
    d.append(summary, h('p', 'lb-build-all', b.all.map(game).join(' · ')));
    li.append(d);
    list.append(li);
  }
  buildBox.append(list);

  // The charts: each a question for a title, its answer under it, labels on the bars.
  const grid = h('div', 'lb-questions');

  const tierRows = highestTiers(s);
  if (tierRows.length) {
    grid.append(
      question(t('qTier'), t('aTier', className(tierRows[0].cls), tierRows[0].tier), null, (width) =>
        barChart({
          width,
          label: t('qTier'),
          rows: tierRows.map((r) => ({ label: className(r.cls), value: r.tier, text: t('tier', r.tier), color: CLASS_COLOR[r.cls], tip: tipOf(className(r.cls), [t('terrorTier', r.tier)]) })),
        }),
      ),
    );
  }
  const shares = classShares(s);
  if (played) {
    grid.append(
      question(t('qPlayed'), t('aPlayed', className(played.cls), formatShare(played.share)), null, (width) =>
        barChart({
          width,
          label: t('qPlayed'),
          rows: shares.map((c) => ({ label: className(c.cls), value: c.share, text: `${formatShare(c.share)} · ${t('runsN', number(c.runs))}`, color: CLASS_COLOR[c.cls], tip: tipOf(className(c.cls), [t('runsN', c.runs), t('playersN', c.players)]) })),
        }),
      ),
    );
  }
  // Which mercenary each class hires (HOR-2716): a bar a class, his type on it.
  const hires = mercHires(s);
  if (hires.rows.length && hires.most) {
    grid.append(
      question(t('qMerc'), t('aMerc', game(hires.most.name)), null, (width) =>
        barChart({
          width,
          label: t('qMerc'),
          rows: hires.rows.map((r) => ({ label: className(r.cls), value: r.share, text: `${game(r.name)} · ${formatShare(r.share)}`, color: CLASS_COLOR[r.cls], tip: tipOf(className(r.cls), [t('mercOf', game(r.name), formatShare(r.share))]) })),
        }),
      ),
    );
  }
  const withRuns = s.classes.map((c) => c.class);
  if (!skillClass || !withRuns.includes(skillClass)) skillClass = shares[0]?.cls ?? null;
  if (skillClass) {
    const cls = skillClass;
    const skills = s.skills[cls] ?? [];
    const picker = classPicker(withRuns, cls, false, (c) => {
      skillClass = c;
      void drawStats();
    });
    grid.append(
      question(t('qSkills'), skills[0] ? t('aSkills', game(skills[0].name), formatShare(skills[0].share), className(cls)) : t('noData'), picker, (width) =>
        barChart({
          width,
          label: t('qSkills'),
          max: 1,
          rows: skills.slice(0, 8).map((r) => ({ label: game(r.name), value: r.share, text: formatShare(r.share), color: CLASS_COLOR[cls], tip: tipOf(game(r.name), [t('runsN', r.runs)]) })),
        }),
      ),
    );
  }
  if (itemClass && !withRuns.includes(itemClass)) itemClass = null;
  const uniques = itemClass ? (s.items.byClass[itemClass] ?? []) : s.items.overall;
  const picker = classPicker(withRuns, itemClass, true, (c) => {
    itemClass = c;
    void drawStats();
  });
  const topUnique = uniques[0];
  grid.append(
    question(
      t('qUniques'),
      topUnique ? (itemClass ? t('aUniquesClass', gameItem(topUnique.name, 'unique'), formatShare(topUnique.share), className(itemClass)) : t('aUniques', gameItem(topUnique.name, 'unique'), formatShare(topUnique.share))) : t('noData'),
      picker,
      uniques.length
        ? (width) =>
            barChart({
              width,
              label: t('qUniques'),
              rows: uniques.slice(0, 8).map((u) => ({
                label: gameItem(u.name, 'unique'),
                sub: u.base ? gameItem(u.base, 'normal') : undefined,
                value: u.share,
                text: formatShare(u.share),
                color: itemClass ? CLASS_COLOR[itemClass] : RARITY_COLOR.unique,
                tip: tipOf(gameItem(u.name, 'unique'), [t('runsN', u.runs)]),
              })),
            })
        : null,
    ),
  );

  // Skill modifiers (HOR-3048): each class's rarely picked and well behind, every skill's a click away.
  const modClasses = withRuns.filter((c) => s.mods?.[c]?.length);
  if (modClasses.length) {
    if (!modClass || !modClasses.includes(modClass)) modClass = skillClass && modClasses.includes(skillClass) ? skillClass : modClasses[0];
    grid.append(modsBox(s.mods![modClass]!, modClass, modClasses));
  }

  body.replaceChildren(...(strip.firstChild ? [strip] : []), ...(builds.length ? [buildBox] : []), grid);
  redrawCharts();
  void document.fonts.ready.then(() => fitText(strip.querySelectorAll<HTMLElement>('.lb-head-n'), 16));
}

/** A median as the statistics write it: a clear's time, or a Terror tier. */
const modMedian = (board: ModBoard, value: number) => (board === 'tier' ? t('tierN', Math.round(value)) : formatTime(value));
const modBoardName = (board: ModBoard) => t(board === 'tier' ? 'terror' : board);

/**
 * One class's skill modifiers (HOR-3048), plainly: how many are rarely picked or well behind, the two short lists (the
 * skills of MOD_MIN_RUNS runs or more), and every skill's options with their shares and medians folded under them.
 */
function modsBox(skills: ModSkillStat[], cls: LbClass, classes: LbClass[]) {
  const { rare, behind } = modFindings(skills, MOD_MIN_RUNS);
  const picker = classPicker(classes, cls, false, (c) => {
    modClass = c;
    void drawStats();
  });
  const box = question(t('qMods'), rare.length || behind.length ? t('aMods', rare.length, behind.length) : t('aModsNone'), picker, null);
  box.classList.add('lb-mods');
  const skillName = (skill: ModSkillStat) => game(skill.name);
  const shortList = (title: string, lines: string[]) => {
    if (!lines.length) return;
    const list = h('ul', 'lb-mods-list');
    for (const line of lines.slice(0, 6)) list.append(h('li', '', line));
    box.append(h('h4', 'lb-mods-head', title), list);
  };
  shortList(
    t('modsRare'),
    rare.map((f) => t('modsRareLine', skillName(f.skill), game(f.name), formatShare(f.option.share))),
  );
  shortList(
    t('modsBehind'),
    behind.map((f) => {
      const gap = modGap(f.option)!;
      return t('modsBehindLine', skillName(f.skill), game(f.name), modBoardName(gap.board), modMedian(gap.board, gap.mine), modMedian(gap.board, gap.others));
    }),
  );
  const all = h('details', 'lb-mods-all');
  all.append(h('summary', '', t('modsAll')));
  // The medians it has; "too few runs" once, for an option with runs but none.
  const medians = (o: ModOptionStat) => {
    const read = MOD_BOARDS.flatMap((board) => {
      const mine = o.median[board];
      const others = o.others[board];
      if (mine === undefined) return [];
      return [`${modBoardName(board)} ${modMedian(board, mine)}${others === undefined ? '' : ` (${t('modsOthers', modMedian(board, others))})`}`];
    });
    return read.length ? read.join(' · ') : o.runs ? t('modsTooFew') : '';
  };
  for (const skill of skills) {
    const block = h('section', 'lb-mods-skill');
    block.append(h('h4', 'lb-mods-head', `${skillName(skill)} · ${t('runsN', skill.runs)}`));
    const list = h('ul', 'lb-mods-list');
    const rows: [string, ModOptionStat][] = [...skill.options.map((o): [string, ModOptionStat] => [game(modName(skill.id, o.id)), o]), [t('modsNone'), skill.none]];
    for (const [name, o] of rows) {
      const li = h('li', o.rare || o.behind ? 'marked' : '');
      li.append(h('span', 'lb-mods-name', name), h('span', 'lb-mods-share', formatShare(o.share)));
      const marks = [o.rare && t('modsRare'), o.behind && t('modsBehind')].filter(Boolean).join(' · ');
      if (marks) li.append(h('span', 'lb-mods-mark', marks));
      const line = medians(o);
      if (line) li.append(h('span', 'lb-mods-medians', line));
      list.append(li);
    }
    block.append(list);
    all.append(block);
  }
  all.append(h('p', 'lb-quiet', t('modsNote')));
  box.append(all);
  return box;
}

const tipOf = (head: string, lines: string[]): Tip => ({ head, rows: lines.map((value) => ({ label: '', value })) });

/** A chart's box: its question for a title, its controls, the answer in one sentence, and the figure at the box's width. */
function question(title: string, answer: string, controls: Node | null, draw: ((width: number) => string) | null) {
  const box = h('article', 'lb-chart');
  box.append(h('h3', 'lb-chart-title', title));
  if (controls) box.append(controls);
  box.append(h('p', 'lb-answer', answer));
  if (draw) {
    const fig = h('div', 'lb-fig');
    charts.set(fig, () => draw(fig.clientWidth));
    box.append(fig);
  }
  return box;
}

function classPicker(classes: LbClass[], current: LbClass | null, withAll: boolean, pick: (c: LbClass | null) => void) {
  const box = h('div', 'lb-picker');
  const options: (LbClass | null)[] = [...(withAll ? [null] : []), ...CLASSES.filter((c) => classes.includes(c))];
  for (const c of options) {
    const b = h('button', 'lb-chip');
    b.type = 'button';
    if (c) {
      const key = h('span', 'lb-key');
      key.style.background = CLASS_COLOR[c];
      b.append(key);
    }
    b.append(h('span', '', c ? className(c) : t('allClasses')));
    b.setAttribute('aria-pressed', String(c === current));
    b.addEventListener('click', () => pick(c));
    box.append(b);
  }
  return box;
}

function redrawCharts() {
  for (const [fig, draw] of charts) {
    if (!fig.isConnected) continue;
    fig.innerHTML = draw();
    const focus = (fig.closest('.lb-chart') as HTMLElement | null)?.dataset.focus;
    if (focus) for (const el of fig.querySelectorAll<SVGElement>('[data-s]')) el.classList.toggle('dim', el.dataset.s !== focus);
  }
}

let lastWidth = 0;
new ResizeObserver(() => {
  const width = document.querySelector<HTMLElement>('main.lb')!.clientWidth;
  if (Math.abs(width - lastWidth) < 4) return;
  lastWidth = width;
  redrawCharts();
}).observe(document.querySelector('main.lb')!);

// ---- The tooltip: every mark's data-tip, written as text -------------------------------------------------------

const tip = $('tip');
let tipFor: Element | null = null;

function showTip(target: Element, x: number, y: number) {
  if (target !== tipFor) {
    tipFor = target;
    let data: Tip;
    try {
      data = JSON.parse(target.getAttribute('data-tip')!) as Tip;
    } catch {
      return;
    }
    const rows = data.rows.map((r) => {
      const row = h('div', 'lb-tip-row');
      if (r.color) {
        const key = h('span', 'lb-tip-key');
        key.style.background = r.color;
        row.append(key);
      }
      row.append(h('strong', '', r.value));
      if (r.label) row.append(h('span', '', r.label));
      return row;
    });
    tip.replaceChildren(h('div', 'lb-tip-head', data.head), ...rows);
    for (const el of document.querySelectorAll('.lb-fig .on')) el.classList.remove('on');
    target.classList.add('on');
  }
  tip.hidden = false;
  const pad = 14;
  const w = tip.offsetWidth;
  const ht = tip.offsetHeight;
  let left = x + pad;
  if (left + w > innerWidth - 8) left = Math.max(8, x - pad - w);
  let top = y - ht - pad;
  if (top < 8) top = y + pad;
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function hideTip() {
  tip.hidden = true;
  tipFor?.classList.remove('on');
  tipFor = null;
}

document.addEventListener('pointermove', (e) => {
  const target = (e.target as Element | null)?.closest?.('.lb-fig [data-tip]');
  if (target) showTip(target, e.clientX, e.clientY);
  else if (tipFor) hideTip();
});
document.addEventListener('pointerdown', (e) => {
  const target = (e.target as Element | null)?.closest?.('.lb-fig [data-tip]');
  if (target) showTip(target, e.clientX, e.clientY);
  else hideTip();
});
addEventListener('scroll', () => tipFor && hideTip(), { passive: true });

// ---- The page --------------------------------------------------------------------------------------------------

async function drawAll() {
  const onPlayer = !!state.player;
  $('boards').hidden = onPlayer;
  $('player').hidden = !onPlayer;
  $('stats').hidden = onPlayer;
  if (lang === 'ko') void loadKorean().then(() => (onPlayer ? undefined : drawStats()));
  if (onPlayer) await drawPlayer();
  else {
    await Promise.all([drawBoards(), drawStats()]);
  }
  if (state.run) void openRun(state.run);
  else if (dialog.open) dialog.close();
}

let started = false;
startSite({
  text: LB_TEXT,
  onApply: (next) => {
    lang = next;
    document.title = lang === 'ko' ? '래더 · D2 Survivors' : 'Ladder · D2 Survivors';
    findBox.placeholder = t('findPlaceholder');
    if (!started) return;
    void (lang === 'ko' ? loadKorean() : Promise.resolve()).then(() => {
      void drawAll();
    });
  },
});
started = true;
void drawAll();
