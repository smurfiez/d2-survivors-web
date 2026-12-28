// The leaderboards page's data, shaped for drawing (HOR-2716): times and days as the page writes them, the Terror tier
// picker's pages, the statistics' headline facts and each chart's rows and answer from the API's statistics
// (src/leaderboard/api.ts StatsResponse), a player's runs by class, and the page's state in its query. Softcore and
// Hardcore apart (HOR-3541): the page's mode is in its query, Hardcore's boards are its own (`hc-...`) with its ladder
// beside them, and a player's page has each mode's heroes marked. A name search's players, both modes' as one
// (HOR-4132). Pure: no DOM, so tests hold it.
import type { BoardRow, FindResponse, FoundPlayer, LadderRow, ModMedians, ModOptionStat, ModSkillStat, PlayerResponse, StatsResponse, TiersResponse } from '../leaderboard/api.ts';
import { findPlayers } from '../leaderboard/name.ts';
import { HC_PREFIX, plainBoard } from '../leaderboard/record.ts';
import { CLASSES, DIFFICULTIES, SKILL_MOD_NAMES, type LbClass, type LbDifficulty } from '../leaderboard/rules.ts';
import { WARES, type CharsiRanks } from '../leaderboard/wares.ts';

/**
 * Each class's colour in the charts, the same everywhere on the page: eight hues stepped for the page's dark stone,
 * checked for colour-blind separation in this order (CLASSES'), so a stack or a set of lines keeps them apart.
 */
export const CLASS_COLOR: Record<LbClass, string> = {
  amazon: '#3987e5',
  assassin: '#d95926',
  barbarian: '#199e70',
  druid: '#c98500',
  necromancer: '#d55181',
  paladin: '#008300',
  sorceress: '#9085e9',
  // The Warlock (HOR-4429): the eighth, a teal off the others' hues.
  warlock: '#1fa5b0',
};

/** D2's item colours by rarity, and its line colours (record.ts GearLine). */
export const RARITY_COLOR = { normal: '#ffffff', magic: '#6969ff', rare: '#ffff64', set: '#00ff00', runeword: '#c7b377', unique: '#c7b377', crafted: '#ffa800' } as const;
export const LINE_COLOR = { white: '#ffffff', blue: '#6969ff', red: '#ff4d4d', grey: '#8a8a8a', green: '#00ff00', gold: '#c7b377' } as const;

/**
 * The page's tabs: Terror's, the boards' only ones since HOR-5970; Hardcore's ladder too (HOR-3541). The Siege's
 * (HOR-8155) went with its board (HOR-8821).
 */
export type Tab = LbDifficulty | 'terror' | 'ladder';
export const TABS: Tab[] = ['terror'];
/** Hardcore's tabs: its boards, and its ladder. */
export const HC_TABS: Tab[] = [...TABS, 'ladder'];

/** Which game's boards the page shows (HOR-3541): Softcore's, or Hardcore's, never the two together. */
export type Mode = 'sc' | 'hc';
export const tabsOf = (mode: Mode): Tab[] => (mode === 'hc' ? HC_TABS : TABS);

/** Seconds as a clock: 28:05, or 1:02:09 past the hour. Tenths are dropped (a time is never rounded up to a faster one). */
export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day (ISO date or timestamp) as a short date in UTC: "23 Oct" / "10월 23일", with the year when it isn't `thisYear`. */
export function formatDay(iso: string, lang: 'en' | 'ko', thisYear = new Date().getUTCFullYear()) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '';
  if (lang === 'ko') return `${y !== thisYear ? `${y}년 ` : ''}${m}월 ${d}일`;
  return `${d} ${MONTHS[m - 1]}${y !== thisYear ? ` ${y}` : ''}`;
}

/** A share, 0-1, as a percentage: 42%, or 0.4% under one. */
export function formatShare(share: number) {
  const p = share * 100;
  return p > 0 && p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

/** The API's board key for a tab: `normal`, `nightmare`, `hell`, or `tier-<N>` for Terror; Hardcore's with `hc-` (HOR-3541). */
export const boardKeyOf = (tab: Tab, tier: number, mode: Mode = 'sc') => `${mode === 'hc' ? HC_PREFIX : ''}${tab === 'terror' ? `tier-${tier}` : tab}`;

/** A board key back to its tab and tier (a Hardcore board's as its Softcore twin's). */
export function tabOf(board: string): { tab: Tab; tier: number | null } {
  const plain = plainBoard(board);
  const m = /^tier-(\d+)$/.exec(plain);
  return m ? { tab: 'terror', tier: Number(m[1]) } : { tab: plain as LbDifficulty, tier: null };
}

/** A query's mode for the API (HOR-3541): Hardcore's `mode=hc`, Softcore's none. */
export const modeQuery = (mode: Mode) => (mode === 'hc' ? 'hc' : null);

/** Ten tiers on a page of the picker, as the game's replay panel pages them. */
export const TIERS_A_PAGE = 10;
/** How many of those pages the picker shows at once, the arrows paging further. */
export const PAGES_SHOWN = 5;

export interface TierPage {
  /** 0 for tiers 1-10, 1 for 11-20… */
  page: number;
  from: number;
  to: number;
  /** Runs on the page's tiers together. */
  runs: number;
  tiers: { tier: number; runs: number }[];
}

/**
 * The picker's pages: only those with a run (so the tail past a gap is a page away, not fifty), each with its ten
 * tiers and how many runs each has (0: none yet, shown but quiet).
 */
export function tierPages(tiers: TiersResponse['tiers']): TierPage[] {
  const pages = new Map<number, TierPage>();
  for (const { tier, runs } of tiers) {
    const page = Math.floor((tier - 1) / TIERS_A_PAGE);
    let entry = pages.get(page);
    if (!entry) {
      const from = page * TIERS_A_PAGE + 1;
      entry = { page, from, to: from + TIERS_A_PAGE - 1, runs: 0, tiers: Array.from({ length: TIERS_A_PAGE }, (_, i) => ({ tier: from + i, runs: 0 })) };
      pages.set(page, entry);
    }
    entry.runs += runs;
    entry.tiers[tier - entry.from].runs = runs;
  }
  return [...pages.values()].sort((a, b) => a.page - b.page);
}

/** The pages the picker shows around `tier`'s: up to PAGES_SHOWN of them, the tier's among them, and whether more lie either side. */
export function pageWindow(pages: TierPage[], tier: number, shown = PAGES_SHOWN) {
  const page = Math.floor((tier - 1) / TIERS_A_PAGE);
  let at = pages.findIndex((p) => p.page >= page);
  if (at < 0) at = pages.length - 1;
  const start = Math.max(0, Math.min(at - Math.floor(shown / 2), pages.length - shown));
  const window = pages.slice(start, start + shown);
  return { pages: window, before: start > 0 ? pages[start - 1] : null, after: start + shown < pages.length ? pages[start + shown] : null };
}

/** The tier a "go to tier" asks for, held to 1-9999, or null for anything else. */
export function parseTier(text: string): number | null {
  const n = Number(text.trim());
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : null;
}

/** Each class's part of the clears, most first. */
export function classShares(stats: StatsResponse) {
  const total = stats.classes.reduce((sum, c) => sum + c.runs, 0);
  return [...stats.classes]
    .sort((a, b) => b.runs - a.runs || CLASSES.indexOf(a.class) - CLASSES.indexOf(b.class))
    .map((c) => ({ cls: c.class, runs: c.runs, players: c.players, share: total ? c.runs / total : 0 }));
}

/**
 * Each class's most hired mercenary (HOR-2716): his type and the share of the class's runs he fights in, the classes by
 * that share; and the type most hired over every class's runs. Empty from a service from before him.
 */
export function mercHires(stats: StatsResponse) {
  const rows: { cls: LbClass; type: string; name: string; share: number; runs: number }[] = [];
  const all = new Map<string, { type: string; name: string; runs: number }>();
  for (const c of stats.classes) {
    const m = stats.mercs?.[c.class];
    const top = m?.types[0];
    if (top) rows.push({ cls: c.class, type: top.id, name: top.name, share: top.share, runs: top.runs });
    for (const t of m?.types ?? []) {
      const a = all.get(t.id) ?? { type: t.id, name: t.name, runs: 0 };
      a.runs += t.runs;
      all.set(t.id, a);
    }
  }
  rows.sort((a, b) => b.share - a.share || CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls));
  const most = [...all.values()].sort((a, b) => b.runs - a.runs || a.type.localeCompare(b.type))[0] ?? null;
  return { rows, most };
}

type Build = NonNullable<StatsResponse['builds'][LbClass]>[number];

/**
 * A build in a few words: its `n` skills the class holds most (the build's core, the names a player would call it by),
 * and how many more it holds. The API sends a set's skills by id; this orders them by the class's own shares.
 */
export function buildWords(build: Pick<Build, 'skills' | 'names'>, classSkills: { id: string }[], n = 3) {
  const rank = (id: string) => {
    const at = classSkills.findIndex((s) => s.id === id);
    return at < 0 ? Infinity : at;
  };
  const order = build.skills.map((id, i) => ({ id, name: build.names[i] ?? id })).sort((a, b) => rank(a.id) - rank(b.id));
  return { names: order.slice(0, n).map((s) => s.name), all: order.map((s) => s.name), more: Math.max(0, order.length - n) };
}

/**
 * The headline facts the statistics alone answer: the most played class and its share of runs, each class's most held
 * build in a few words with its share of that class's runs, and the most worn unique. The fastest Hell clear and the
 * highest tier, with who, come from the boards (a row has the name).
 */
export function headlines(stats: StatsResponse) {
  const played = classShares(stats)[0] ?? null;
  const builds = CLASSES.flatMap((cls) => {
    const top = stats.builds[cls]?.[0];
    if (!top) return [];
    const runs = stats.classes.find((c) => c.class === cls)?.runs ?? 0;
    return [{ cls, ...buildWords(top, stats.skills[cls] ?? []), share: top.share, runs: top.runs, of: runs }];
  });
  const unique = stats.items.overall[0] ?? null;
  return { played, builds, unique };
}

/** A median's board kind (api.ts ModMedians): a difficulty's, or the Terror tiers'. */
export type ModBoard = keyof ModMedians;
export const MOD_BOARDS: ModBoard[] = [...DIFFICULTIES, 'tier'];

/** A skill modifier option's English name (rules.ts SKILL_MOD_NAMES), or its id when this page's table hasn't it. */
export const modName = (skill: string, option: string) => (Object.hasOwn(SKILL_MOD_NAMES, skill) && Object.hasOwn(SKILL_MOD_NAMES[skill], option) ? SKILL_MOD_NAMES[skill][option] : option);

/**
 * Where an option is furthest behind its skill's other runs (HOR-3048): the board kind, both medians and how far, as a
 * fraction (0.2 is 20% slower, or a tier 20% lower); null where no median is there on both sides.
 */
export function modGap(option: Pick<ModOptionStat, 'median' | 'others'>) {
  let worst: { board: ModBoard; mine: number; others: number; gap: number } | null = null;
  for (const board of MOD_BOARDS) {
    const mine = option.median[board];
    const others = option.others[board];
    if (mine === undefined || others === undefined || !others) continue;
    const gap = board === 'tier' ? (others - mine) / others : (mine - others) / others;
    if (!worst || gap > worst.gap) worst = { board, mine, others, gap };
  }
  return worst;
}

export interface ModFinding {
  skill: ModSkillStat;
  option: ModOptionStat;
  name: string;
}

/**
 * A class's skill modifiers to look at for a rework (HOR-3048, the owner's): the options rarely picked (board.ts
 * MOD_RARE), the least picked first, and those well behind their skill's other runs (MOD_BEHIND), the furthest behind
 * first. Each counts only the skills of at least `minRuns` runs, so one run's pick says nothing.
 */
export function modFindings(skills: readonly ModSkillStat[], minRuns = 1) {
  const all = skills.filter((s) => s.runs >= minRuns).flatMap((skill) => skill.options.map((option): ModFinding => ({ skill, option, name: modName(skill.id, option.id) })));
  const rare = all.filter((f) => f.option.rare).sort((a, b) => a.option.share - b.option.share || b.skill.runs - a.skill.runs);
  const behind = all.filter((f) => f.option.behind).sort((a, b) => (modGap(b.option)?.gap ?? 0) - (modGap(a.option)?.gap ?? 0));
  return { rare, behind };
}

/** Each class's furthest tier, highest first (classes with none left out). */
export function highestTiers(stats: StatsResponse) {
  return stats.classes
    .filter((c) => c.highestTier > 0)
    .map((c) => ({ cls: c.class, tier: c.highestTier }))
    .sort((a, b) => b.tier - a.tier || CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls));
}

/**
 * Round ticks for an axis from `min` to `max`, about `count` of them: steps of 1, 2 or 5 times a power of ten, or of
 * 1, 2, 5, 10, 15 or 30 minutes (and hours) for `time` in seconds.
 */
export function niceTicks(min: number, max: number, count = 4, time = false): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / Math.max(1, count);
  let step: number;
  if (time) {
    const steps = [10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10_800, 21_600];
    step = steps.find((s) => s >= raw) ?? Math.ceil(raw / 3600) * 3600;
  } else {
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    step = ([1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p);
    if (step < 1) step = 1;
  }
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/**
 * A player's runs by class: each class's runs (newest first, as the API sends them), its best on each board (a Hardcore
 * board's by its plain key, `hell`, HOR-3541), its name. Proven runs alone (HOR-7811): one still being checked (online,
 * `checking`) is shown nowhere public.
 */
export function playerClasses(player: PlayerResponse) {
  type Run = PlayerResponse['runs'][number];
  const out = new Map<LbClass, { cls: LbClass; runs: Run[]; best: Map<string, Run>; level: number }>();
  const entryOf = (cls: LbClass) => out.get(cls) ?? { cls, runs: [] as Run[], best: new Map<string, Run>(), level: 0 };
  for (const run of player.runs.filter((r) => !r.checking)) {
    const entry = entryOf(run.class);
    entry.runs.push(run);
    entry.level = Math.max(entry.level, run.level);
    const board = plainBoard(run.board);
    const held = entry.best.get(board);
    if (!held || run.time < held.time) entry.best.set(board, run);
    out.set(run.class, entry);
  }
  return [...out.values()].sort((a, b) => b.runs.length - a.runs.length || CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls));
}

/** The name a player goes by: the newest run's that has one. */
export function playerName(player: PlayerResponse) {
  return player.runs.find((r) => r.name)?.name ?? null;
}

/**
 * A player's page in both modes (HOR-3541): her heroes of each by class, Softcore's first, each group marked with its
 * mode, and her name the newest run's of either.
 */
export function playerModes(sc: PlayerResponse | null, hc: PlayerResponse | null) {
  const groups = [...(sc ? playerClasses(sc).map((g) => ({ ...g, mode: 'sc' as Mode })) : []), ...(hc ? playerClasses(hc).map((g) => ({ ...g, mode: 'hc' as Mode })) : [])];
  const runs = [...(sc?.runs ?? []), ...(hc?.runs ?? [])].filter((r) => !r.checking).sort((a, b) => b.endedAt.localeCompare(a.endedAt));
  return { groups, name: runs.find((r) => r.name)?.name ?? null, runs: runs.length };
}

/** A player a name search found (HOR-4132), both modes' answers as one: her player page shows both. */
export type Found = Omit<FoundPlayer, 'classes'> & { classes: LbClass[]; modes: Mode[] };

/**
 * Softcore's and Hardcore's finds as one list (HOR-4132): one entry a player, her name her latest run's of either, her
 * classes Softcore's first, her runs added up; in findPlayers' order again.
 */
export function foundPlayers(key: string, sc: FindResponse | null, hc: FindResponse | null): Found[] {
  const out = new Map<string, Found>();
  for (const [mode, answer] of [['sc', sc], ['hc', hc]] as const) {
    for (const p of answer?.players ?? []) {
      const held = out.get(p.player);
      if (!held) {
        out.set(p.player, { ...p, classes: [...p.classes], modes: [mode] });
        continue;
      }
      if (p.last > held.last) Object.assign(held, { name: p.name, last: p.last });
      for (const cls of p.classes) if (!held.classes.includes(cls)) held.classes.push(cls);
      held.level = Math.max(held.level, p.level);
      held.runs += p.runs;
      held.modes.push(mode);
    }
  }
  return findPlayers(out.values(), key);
}

/**
 * The Hardcore ladder's rows (HOR-3541), as the page shows them: the ranked, the living alone with the filter (the
 * service answers so, `living=1`), the dead in red; and apart the unranked heroes, each with why.
 */
export function ladderGroups(ladder: { rows: LadderRow[]; unranked: LadderRow[] }) {
  return { ranked: ladder.rows, unranked: ladder.unranked, dead: ladder.rows.filter((r) => r.dead).length };
}

/** Roman numerals for the acts, as D2 writes "Act IV". */
const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

/**
 * Where a dead hero fell, as her grave says it in the game (campGraves.ts graveLines), in the page's words: the place
 * (her difficulty or Terror tier, her act or side area), what slew her, and the day. `words` are the page's lines.
 */
export function fellWords(dead: NonNullable<LadderRow['dead']>, words: { difficulty: (d: LbDifficulty) => string; tier: (n: number) => string; act: (numeral: string) => string; cows: string; tristram: string; fell: (place: string) => string; slain: (by: string) => string; laid: string }) {
  if (dead.end === 'startOver') return { place: words.laid, by: null };
  const on = dead.tier ? words.tier(dead.tier) : words.difficulty(dead.difficulty);
  const where = dead.side ? words[dead.side] : words.act(NUMERALS[dead.act - 1] ?? String(dead.act));
  return { place: words.fell(`${on}, ${where}`), by: dead.by ? words.slain(dead.by) : null };
}

/** Boards in the page's order: the difficulties, then the tiers up. */
export function compareBoards(a: string, b: string) {
  const rank = (k: string) => {
    const at = (DIFFICULTIES as readonly string[]).indexOf(k);
    return at >= 0 ? at : 10 + Number(k.slice(5));
  };
  return rank(a) - rank(b);
}

/** What the page shows, as its query keeps it: `?board=tier-12&class=paladin&flagged=hide&run=<id>` or `?player=<id>`. */
export interface PageState {
  tab: Tab;
  tier: number | null;
  cls: LbClass | null;
  flagged: 'show' | 'hide' | 'only';
  run: string | null;
  player: string | null;
  /** Softcore's boards or Hardcore's (HOR-3541): `?mode=hc`. */
  mode: Mode;
  /** Hardcore's ladder, the living alone: `?living=1`. */
  living: boolean;
}

const ID = /^[A-Za-z0-9_-]{1,40}$/;

export function readState(search: string): PageState {
  const q = new URLSearchParams(search);
  const board = q.get('board') ?? '';
  // A difficulty's board (a link from before HOR-5970) opens Terror's.
  const { tab, tier } = /^tier-[1-9]\d{0,3}$/.test(board) ? tabOf(board) : { tab: 'terror' as Tab, tier: null };
  const cls = q.get('class');
  const flagged = q.get('flagged');
  const mode: Mode = q.get('mode') === 'hc' ? 'hc' : 'sc';
  const id = (key: string) => {
    const v = q.get(key);
    return v && ID.test(v) ? v : null;
  };
  return {
    // The ladder is Hardcore's alone; a link to The Siege's board, gone (HOR-8821), opens Terror's.
    tab: board === 'ladder' && mode === 'hc' ? 'ladder' : tab,
    tier,
    cls: cls && (CLASSES as readonly string[]).includes(cls) ? (cls as LbClass) : null,
    flagged: flagged === 'hide' || flagged === 'only' ? flagged : 'show',
    run: id('run'),
    player: id('player'),
    mode,
    living: mode === 'hc' && q.get('living') === '1',
  };
}

export function writeState(state: PageState): string {
  const q = new URLSearchParams();
  if (state.player) q.set('player', state.player);
  else {
    if (state.mode === 'hc') q.set('mode', 'hc');
    if (state.tab !== 'terror' || state.tier) q.set('board', state.tab === 'terror' ? `tier-${state.tier}` : state.tab);
    if (state.cls) q.set('class', state.cls);
    if (state.flagged !== 'show') q.set('flagged', state.flagged);
    if (state.mode === 'hc' && state.tab === 'ladder' && state.living) q.set('living', '1');
  }
  if (state.run) q.set('run', state.run);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** A row's name, or her class's when she has none. */
export const rowName = (row: Pick<BoardRow, 'name' | 'class'>, classNames: Record<LbClass, string>) => row.name ?? classNames[row.class];

/**
 * Charsi's wares by the game's names (meta.ts POWER_UPS, tests/leaderboardsPage.test.ts holds them equal), in her
 * window's order (wares.ts WARES'), for the run page's list of her ranks (HOR-5895).
 */
export const CHARSI_WARE_NAMES: Readonly<Record<string, string>> = {
  strength: 'Strength',
  dexterity: 'Dexterity',
  vitality: 'Vitality',
  energy: 'Energy',
  goldFind: 'Gold Find',
  magicFind: 'Magic Find',
  damageReduced: 'Damage Reduced',
  replenish: 'Replenish Life',
  rerolls: 'Reroll',
  skips: 'Skip',
  banishes: 'Banish',
  resurrect: 'Resurrect',
  frw: 'Faster Run/Walk',
  fcr: 'Faster Cast Rate',
  sellPrice: 'Sell Price',
  potions: 'Potion Healing',
  experience: 'Experience',
  firePierce: 'Fire Pierce',
  coldPierce: 'Cold Pierce',
  lightningPierce: 'Lightning Pierce',
  poisonPierce: 'Poison Pierce',
  physicalPierce: 'Physical Pierce',
  mercLife: 'Mercenary Life',
  mercResist: 'Mercenary Resistances',
  mercDefense: 'Mercenary Defense',
};

/** A ware's ranks as Charsi's window counts them: "7", or "10 + 40" past its maximum. */
export const ranksText = ([whole, extra]: readonly [number, number]) => (extra > 0 ? `${whole} + ${extra}` : String(whole));

/**
 * Every rank of Charsi's a run's record names (HOR-5895, record.ts HeroRecord.charsiRanks, HOR-5357), as the run page
 * lists them: each ware she holds a rank of, in her window's order, by the game's name, its ranks as her window counts
 * them. A ware this page doesn't know (a later build's) by its id, after the rest. Null for a record from before, which
 * names none: the page shows what it did.
 */
export function charsiRankRows(ranks: CharsiRanks | undefined): { id: string; name: string; ranks: string }[] | null {
  if (!ranks) return null;
  const known = Object.keys(WARES);
  const ids = [...known.filter((id) => ranks[id]), ...Object.keys(ranks).filter((id) => !known.includes(id) && ranks[id])];
  return ids.flatMap((id) => {
    const r = ranks[id]!;
    return r[0] > 0 || r[1] > 0 ? [{ id, name: CHARSI_WARE_NAMES[id] ?? id, ranks: ranksText(r) }] : [];
  });
}
