// The website's leaderboard (HOR-8691): live's online boards (boards.ts, online/src/boards.ts), the same answers the
// camp's book reads in the desktop app, drawn in the site's own look: a ranked list with each class's colour, a shield
// for each Terror tier, the first three lit. A hero opens in a sheet as text alone: class, level, tier, time, skills, the
// character screen's rows and the gear by name. No sprite, no item picture, no frame of the game's. Nothing is signed
// in. Player names are other people's text: always set with textContent, never as HTML.
import type { BoardResponse, BoardRow, FindResponse, LadderResponse, PlayerResponse, StoredRun, TiersResponse, TopClass, TopItem, TopResponse, TopRun, TopSkill } from '../leaderboard/api.ts';
import { CLASSES, MERC_SLOTS, SKILL_MOD_NAMES, type LbClass } from '../leaderboard/rules.ts';
import { EVERY_CLASS_TREES } from '../game/classes/everyClassTrees.ts';
import type { ClassName } from '../game/classes/kit.ts';
import type { ItemWords } from '../../tools/site/words.ts';
import { heldByLine, joinedLines, packedCapLines, packedRecipe, temperCap, TEMPER_MOST, type RawLine } from '../leaderboard/forge.ts';
import { temperedPacked } from '../leaderboard/pack.ts';
import { markOrigin } from '../provenance.ts';
import { startSite, type Lang } from './site.ts';
import './site.css';
import './leaderboard.css';

type Both = { en: string; ko: string };

const HC_PREFIX = 'hc-';

export const CLASS_NAMES: Record<LbClass, Both> = {
  amazon: { en: 'Amazon', ko: '아마존' },
  assassin: { en: 'Assassin', ko: '어쌔신' },
  barbarian: { en: 'Barbarian', ko: '바바리안' },
  druid: { en: 'Druid', ko: '드루이드' },
  necromancer: { en: 'Necromancer', ko: '네크로맨서' },
  paladin: { en: 'Paladin', ko: '팔라딘' },
  sorceress: { en: 'Sorceress', ko: '소서리스' },
  warlock: { en: 'Warlock', ko: '악마술사' },
};

/** The boards API origin: the deploy's window.__d2ApiBase, else the page's own origin, then /v1/lb. */
export function boardsBase(origin = globalThis.location?.origin ?? '', apiBase = (globalThis as { __d2ApiBase?: string }).__d2ApiBase ?? ''): string {
  const base = String(apiBase || origin || '').replace(/\/+$/, '');
  return `${base}/v1/lb`;
}

export function boardsUrl(path: string, origin?: string, apiBase?: string): string {
  return `${boardsBase(origin, apiBase)}${path.startsWith('/') ? path : `/${path}`}`;
}

/** A public read of the boards, or null when the server doesn't answer 200. */
async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(boardsUrl(path), { credentials: 'omit' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Seconds as m:ss.s, as the game shows a run's time. */
export function runTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** A tier's shield, burning redder the deeper it is; a small one is a bare mark with the number beside it. */
export function tierShield(tier: number, size: '' | 'big' | 'small' = '', bare = false): HTMLElement {
  const el = document.createElement('span');
  const mark = bare || size === 'small';
  el.className = `tier${size ? ` ${size}` : ''}${tier >= 1000 ? ' long' : ''}${mark ? ' bare' : ''}`;
  el.textContent = mark ? '' : String(tier);
  el.style.setProperty('--heat', String(Math.min(1, Math.log10(Math.max(1, tier)) / 3.3)));
  el.setAttribute('aria-hidden', 'true');
  if (bare || !mark) return el;
  const tag = document.createElement('span');
  tag.className = 'tier-tag';
  const n = document.createElement('b');
  n.textContent = String(tier);
  tag.append(el, n);
  return tag;
}

const PER = 25;

const L = {
  softcore: { en: 'Softcore', ko: '소프트코어' },
  hardcore: { en: 'Hardcore', ko: '하드코어' },
  terror: { en: 'Terror tiers', ko: '공포 영역' },
  ladder: { en: 'By level', ko: '레벨순' },
  find: { en: 'Find a player', ko: '플레이어 찾기' },
  findHint: { en: 'A name, two letters or more', ko: '이름 두 글자 이상' },
  tier: { en: 'Tier', ko: '단계' },
  terrorTier: { en: 'Terror tier', ko: '공포 영역 단계' },
  allClasses: { en: 'All classes', ko: '모든 직업' },
  rank: { en: 'Rank', ko: '순위' },
  hero: { en: 'Hero', ko: '영웅' },
  class: { en: 'Class', ko: '직업' },
  level: { en: 'Level', ko: '레벨' },
  build: { en: 'Build', ko: '빌드' },
  time: { en: 'Time', ko: '시간' },
  date: { en: 'Date', ko: '날짜' },
  deepest: { en: 'Deepest tier', ko: '최고 단계' },
  runs: { en: 'clears', ko: '클리어' },
  run: { en: 'clear', ko: '클리어' },
  players: { en: 'players', ko: '플레이어' },
  player: { en: 'player', ko: '플레이어' },
  ladderTitle: { en: 'Hardcore heroes by level', ko: '레벨순 하드코어 영웅' },
  ladderSub: { en: 'The living and the fallen, highest first.', ko: '살아 있는 영웅과 쓰러진 영웅, 높은 순서로.' },
  loading: { en: 'Reading the boards…', ko: '순위표를 불러오는 중…' },
  none: { en: 'No clears here yet.', ko: '아직 클리어가 없습니다.' },
  noPlayers: { en: 'No player by that name. Check the spelling, or try part of it.', ko: '그 이름의 플레이어가 없습니다. 철자를 확인하거나 일부만 입력해 보세요.' },
  down: { en: 'The online server did not answer. Try again in a minute.', ko: '온라인 서버가 응답하지 않습니다. 잠시 후 다시 시도하세요.' },
  gone: { en: 'This run has left the boards, so its hero is no longer kept.', ko: '이 기록은 순위표에서 밀려나 영웅 정보가 더 이상 보관되지 않습니다.' },
  prev: { en: 'Previous', ko: '이전' },
  next: { en: 'Next', ko: '다음' },
  page: { en: 'Page', ko: '페이지' },
  stats: { en: 'Character', ko: '캐릭터' },
  skills: { en: 'Skills', ko: '기술' },
  gear: { en: 'Gear', ko: '장비' },
  merc: { en: 'Mercenary', ko: '용병' },
  affixes: { en: 'Affixes', ko: '속성' },
  act: { en: 'Act', ko: '막' },
  dead: { en: 'Fallen', ko: '사망' },
  close: { en: 'Close', ko: '닫기' },
  lastSeen: { en: 'Last seen', ko: '최근' },
  gameBuild: { en: 'Game build', ko: '게임 빌드' },
  fallenTab: { en: 'Hall of the fallen', ko: '전사자의 전당' },
  fallenTitle: { en: 'Hall of the fallen', ko: '전사자의 전당' },
  fallenSub: { en: 'Hardcore heroes who died, deepest first, with the run they fell in.', ko: '쓰러진 하드코어 영웅들을 가장 깊은 순서로, 쓰러진 기록과 함께.' },
  fellAt: { en: 'Fell at', ko: '쓰러진 곳' },
  lastRun: { en: 'See the last clear', ko: '마지막 클리어 보기' },
  topOfClass: { en: 'Top of each class', ko: '직업별 1위' },
  noClear: { en: 'No clear yet', ko: '아직 클리어 없음' },
  latest200: { en: 'their latest 200 clears', ko: '최근 클리어 200개' },
  tapToFind: { en: 'Tap for its deepest', ko: '눌러서 최고 기록 보기' },
  heroes: { en: 'Heroes', ko: '영웅' },
  bestTier: { en: 'Deepest tier', ko: '최고 단계' },
  allRuns: { en: 'All clears', ko: '모든 클리어' },
  share: { en: 'Copy link', ko: '링크 복사' },
  copied: { en: 'Link copied', ko: '링크를 복사했습니다' },
  playerPage: { en: 'Player page', ko: '플레이어 페이지' },
  top: { en: 'What the top 20 use', ko: '상위 20명의 선택' },
  topSub: {
    en: 'Each player’s best clear with the class: the deepest tier, then the fastest there. Open a line for the clears that use it.',
    ko: '플레이어마다 이 직업의 최고 클리어: 가장 깊은 단계, 그다음 그 단계의 가장 빠른 기록. 줄을 열면 그것을 쓴 클리어가 보입니다.',
  },
  topOne: { en: 'Only one player has a clear with this class so far.', ko: '아직 이 직업으로 클리어한 플레이어는 1명뿐입니다.' },
  topFew: { en: 'Only {n} players have a clear with this class so far.', ko: '아직 이 직업으로 클리어한 플레이어는 {n}명뿐입니다.' },
  topSoon: { en: 'This view opens with the online server’s next update.', ko: '이 화면은 온라인 서버의 다음 업데이트와 함께 열립니다.' },
  topPlayers: { en: 'The players counted', ko: '집계된 플레이어' },
  noEvo: { en: 'No evolution', ko: '진화 없음' },
  best: { en: 'Ladder', ko: '래더' },
  bestAll: { en: 'all classes', ko: '모든 직업' },
  bestSub: {
    en: 'Each player’s best clear with the class: the deepest tier, then the fastest there.',
    ko: '플레이어마다 이 직업의 최고 클리어: 가장 깊은 단계, 그다음 그 단계의 가장 빠른 기록.',
  },
  bestAllSub: {
    en: 'The best clears of every class together: the deepest tier, then the fastest there. Pick a class for its own ladder.',
    ko: '모든 직업의 최고 클리어를 함께: 가장 깊은 단계, 그다음 그 단계의 가장 빠른 기록. 직업을 고르면 그 직업의 래더가 보입니다.',
  },
  updatedNow: { en: 'Updated just now.', ko: '방금 갱신되었습니다.' },
  updated: { en: 'Updated {n} min ago.', ko: '{n}분 전에 갱신되었습니다.' },
} satisfies Record<string, Both>;

const SLOT_NAMES: Record<string, Both> = {
  weapon: { en: 'Weapon', ko: '무기' },
  shield: { en: 'Off hand', ko: '보조' },
  head: { en: 'Head', ko: '머리' },
  body: { en: 'Body', ko: '갑옷' },
  gloves: { en: 'Gloves', ko: '장갑' },
  belt: { en: 'Belt', ko: '허리띠' },
  boots: { en: 'Boots', ko: '장화' },
  amulet: { en: 'Amulet', ko: '목걸이' },
  ring1: { en: 'Ring', ko: '반지' },
  ring2: { en: 'Ring', ko: '반지' },
};

const RARITY: Record<string, { cls: string; name: Both }> = {
  u: { cls: 'q-unique', name: { en: 'Unique', ko: '고유' } },
  s: { cls: 'q-set', name: { en: 'Set', ko: '세트' } },
  w: { cls: 'q-runeword', name: { en: 'Runeword', ko: '룬워드' } },
  r: { cls: 'q-rare', name: { en: 'Rare', ko: '희귀' } },
  c: { cls: 'q-rare', name: { en: 'Crafted', ko: '제작' } },
  m: { cls: 'q-magic', name: { en: 'Magic', ko: '마법' } },
  n: { cls: '', name: { en: 'Normal', ko: '일반' } },
};

// ——— State ———

type Tab = 'best' | 'terror' | 'top' | 'ladder' | 'fallen' | 'find';
interface State {
  hc: boolean;
  tab: Tab;
  tier: number;
  cls: LbClass | null;
  page: number;
  find: string;
}
const state: State = { hc: false, tab: 'best', tier: 0, cls: null, page: 0, find: '' };
let tiers: TiersResponse | null = null;
let lang: Lang = 'en';

const say = (line: Both) => line[lang];
const count = (n: number, one: Both, many: Both) => `${n.toLocaleString('en-US')} ${say(n === 1 ? one : many)}`;
const className = (cls: LbClass) => say(CLASS_NAMES[cls]);

// ——— Little DOM helpers ———

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: { class?: string; text?: string } = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = props.text;
  for (const c of children) if (c !== null) node.append(c);
  return node;
}

function seg<T extends string>(options: { value: T; label: string }[], current: T, pick: (value: T) => void, extra = '') {
  const box = el('div', { class: `seg${extra ? ` ${extra}` : ''}` });
  box.setAttribute('role', 'group');
  for (const o of options) {
    const b = el('button', { text: o.label });
    b.type = 'button';
    b.dataset.v = o.value;
    b.setAttribute('aria-pressed', String(o.value === current));
    b.addEventListener('click', () => pick(o.value));
    box.append(b);
  }
  return box;
}

function select(label: string, options: { value: string; label: string }[], current: string, pick: (value: string) => void) {
  const s = el('select');
  s.setAttribute('aria-label', label);
  for (const o of options) {
    const opt = el('option', { text: o.label });
    opt.value = o.value;
    s.append(opt);
  }
  s.value = current;
  s.addEventListener('change', () => pick(s.value));
  return el('label', { class: 'pick' }, s);
}

function shortDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-GB', { day: 'numeric', month: 'short' });
}

const xpText = (xp: number) => Math.floor(xp).toLocaleString('en-US');

// ——— The boards ———

/** The leaderboard's page itself (not a test rendering a run): its start-up runs only here. */
const PAGE = typeof document !== 'undefined' && !!document.getElementById?.('boards');
const boardsBox = (PAGE ? document.getElementById('boards') : null)!;
const sheet = (PAGE ? document.getElementById('hero') : null) as HTMLDialogElement;

function controls(): HTMLElement {
  const bar = el('div', { class: 'slab lb-controls' });
  bar.append(
    seg(
      [
        { value: 'sc', label: say(L.softcore) },
        { value: 'hc', label: say(L.hardcore) },
      ],
      state.hc ? 'hc' : 'sc',
      (v) => {
        state.hc = v === 'hc';
        if (!state.hc && (state.tab === 'ladder' || state.tab === 'fallen')) state.tab = 'best';
        state.tier = 0;
        state.page = 0;
        tiers = null;
        void draw();
      },
      'hc',
    ),
  );
  const tabs: { value: Tab; label: string }[] = [
    { value: 'best', label: say(L.best) },
    { value: 'terror', label: say(L.terror) },
    { value: 'top', label: say(L.top) },
  ];
  if (state.hc) tabs.push({ value: 'ladder', label: say(L.ladder) }, { value: 'fallen', label: say(L.fallenTab) });
  tabs.push({ value: 'find', label: say(L.find) });
  bar.append(
    seg(tabs, state.tab, (v) => {
      state.tab = v;
      state.page = 0;
      // What the top 20 use is a class's (HOR-8750): the first class where none is picked.
      if (v === 'top') state.cls ??= CLASSES[0];
      void draw();
    }),
  );
  if (state.tab !== 'find') {
    const classes = CLASSES.map((c) => ({ value: c, label: className(c) }));
    bar.append(
      select(say(L.class), state.tab === 'top' ? classes : [{ value: '', label: say(L.allClasses) }, ...classes], state.cls ?? '', (v) => {
        state.cls = (v || null) as LbClass | null;
        state.page = 0;
        if (state.tab === 'terror') state.tier = 0;
        void draw();
      }),
    );
  }
  if (state.tab === 'terror' && tiers?.tiers.length) {
    const options = [...tiers.tiers]
      .sort((a, b) => b.tier - a.tier)
      .filter((t) => !state.cls || !t.classes || t.classes.includes(state.cls))
      .map((t) => ({ value: String(t.tier), label: `${say(L.tier)} ${t.tier}` }));
    bar.append(
      select(say(L.tier), options, String(state.tier), (v) => {
        state.tier = Number(v);
        state.page = 0;
        void draw();
      }),
    );
  }
  return bar;
}

/** Each class's deepest tier in a mode, once found (`deepestOf`): Softcore's under 'sc:<class>', Hardcore's 'hc:<class>'. */
const deepest = new Map<string, number>();

/**
 * A class's deepest tier with a proven clear (0 for none). The tier list says which classes each tier holds (HOR-8311);
 * a server before it doesn't, and then the class's boards are searched, halving the tiers each time (a hero climbs
 * the tiers in order, so a class with a clear on a tier has clears on the tiers below it): a dozen light reads of one
 * row each, asked only when a visitor picks the class, and kept.
 */
async function deepestOf(t: TiersResponse, cls: LbClass, hc: boolean): Promise<number> {
  const key = `${hc ? 'hc' : 'sc'}:${cls}`;
  if (deepest.has(key)) return deepest.get(key)!;
  let found = 0;
  if (t.tiers.some((x) => x.classes)) found = t.tiers.reduce((top, x) => (x.classes?.includes(cls) ? Math.max(top, x.tier) : top), 0);
  else {
    // No class list from this server: halve the tiers to a clear of the class, then read that hero's own page for their
    // deepest with it, and try a few leaps above that for anyone deeper; gaps (a tier no hero of the class kept) are
    // stepped over. Exact once the server sends the list.
    const list = t.tiers.map((x) => x.tier).sort((x, y) => x - y);
    const board = (tier: number) => get<BoardResponse>(`/boards/${hc ? HC_PREFIX : ''}tier-${tier}?class=${cls}&limit=1`);
    const has = async (tier: number) => ((await board(tier))?.total ?? 0) > 0;
    let lo = 0;
    let hi = list.length - 1;
    if (list.length && (await has(list[0]))) {
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (await has(list[mid])) lo = mid;
        else hi = mid - 1;
      }
      found = list[lo];
      for (let round = 0; round < 4; round++) {
        const top = (await board(found))?.rows[0];
        if (top) {
          const page = await get<PlayerResponse>(`/players/${encodeURIComponent(top.player)}${hc ? '?mode=hc' : ''}`);
          for (const r of page?.runs ?? []) if (r.class === cls) found = Math.max(found, Number(r.board.replace(HC_PREFIX, '').replace('tier-', '')) || 0);
        }
        let leapt = false;
        for (const step of [1, 2, 4, 8, 16, 32, 64, 128]) {
          const at = list.find((x) => x >= found + step);
          if (at === undefined) break;
          if (await has(at)) {
            found = at;
            leapt = true;
            break;
          }
        }
        if (!leapt) break;
      }
    }
  }
  deepest.set(key, found);
  return found;
}

/** The tier a board opens on: the deepest with a clear of the class picked, else the deepest of all. */
async function topTier(t: TiersResponse, cls: LbClass | null, hc: boolean) {
  if (!cls) return t.highest;
  return (await deepestOf(t, cls, hc)) || t.highest;
}

/** A row that opens something: a button, so a keyboard and a screen reader reach it. */
function rowButton(cls: LbClass, rank: number | null, open: (() => void) | null) {
  const b = el('button', { class: `row c-${cls}${rank !== null && rank <= 3 ? ` r${rank}` : ''}` });
  b.type = 'button';
  if (open) b.addEventListener('click', open);
  else b.disabled = true;
  return b;
}

function who(name: string | null, cls: LbClass, sub: string, mark?: string) {
  const b = el('b', { text: name ?? className(cls) });
  if (mark) b.append(el('span', { class: 'mark', text: mark }));
  return el('span', { class: 'who' }, b, el('small', { text: sub }));
}

function head(cells: string[]) {
  const h = el('li', { class: 'row row-head' });
  h.setAttribute('aria-hidden', 'true');
  for (const [i, c] of cells.entries()) h.append(el('span', { class: ['rank', 'who', 'build', 'time', 'date'][i], text: c }));
  return h;
}

function runList(rows: (BoardRow & { board?: string })[], withTier: boolean) {
  const list = el('ol', { class: 'board' });
  list.append(head([withTier ? say(L.tier) : say(L.rank), say(L.hero), say(L.build), say(L.time), say(L.date)]));
  for (const r of rows) {
    const tier = withTier && r.board ? Number(r.board.replace(HC_PREFIX, '').replace('tier-', '')) : null;
    const b = rowButton(r.class, withTier ? null : r.rank, r.kept === false ? null : () => void openRun(r.id, r.board ? r.board.startsWith(HC_PREFIX) : state.hc));
    b.append(
      tier !== null && Number.isFinite(tier) ? el('span', { class: 'rank' }, tierShield(tier, 'small')) : el('span', { class: 'rank', text: String(r.rank) }),
      who(r.name, r.class, `${className(r.class)}, ${say(L.level)} ${r.level}`),
      el('span', { class: 'build', text: (r.build ?? []).slice(0, 4).map((s) => `${s.name} ${s.level}`).join(', ') }),
      el('span', { class: 'time', text: runTime(r.time) }),
      el('span', { class: 'date', text: shortDate(r.endedAt) }),
    );
    list.append(el('li', {}, b));
  }
  return list;
}

function pager(total: number) {
  const pages = Math.max(1, Math.ceil(total / PER));
  if (pages < 2) return null;
  const prev = el('button', { class: 'btn btn-quiet', text: say(L.prev) });
  const next = el('button', { class: 'btn btn-quiet', text: say(L.next) });
  prev.type = next.type = 'button';
  prev.disabled = state.page === 0;
  next.disabled = state.page >= pages - 1;
  const go = (step: number) => {
    state.page += step;
    void draw().then(() => boardsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  return el('div', { class: 'pager' }, prev, el('span', { text: `${say(L.page)} ${state.page + 1} / ${pages}` }), next);
}

const message = (text: string) => el('p', { class: 'lb-note', text });
/** The board's slab: its rows run nearly to its edges on a narrow screen. */
const slab = (...children: (Node | null)[]) => el('div', { class: 'slab lb-slab' }, ...children);

function show(nodes: Node[]) {
  boardsBox.replaceChildren(...nodes);
  keepAddress();
}

// ——— The address: the view in it, so a link opens the same list (HOR-9054) ———

/** Each tab's name in the address; the Ladder, the page's first view, has none. */
const VIEWS: Record<Tab, string> = { best: '', terror: 'tiers', top: 'top', ladder: 'level', fallen: 'fallen', find: 'find' };

/** The state an address asks for (`?mode=hc&view=tiers&class=barbarian&tier=1327`); what it doesn't name stays the first view's. */
export function fromAddress(search: string): Pick<State, 'hc' | 'tab' | 'cls' | 'tier'> {
  const q = new URLSearchParams(search);
  const hc = q.get('mode') === 'hc';
  const view = q.get('view') ?? '';
  let tab = ((Object.keys(VIEWS) as Tab[]).find((t) => VIEWS[t] === view) ?? 'best') as Tab;
  // By level and the hall of the fallen are Hardcore's alone.
  if (!hc && (tab === 'ladder' || tab === 'fallen')) tab = 'best';
  const asked = (q.get('class') ?? '').toLowerCase();
  const cls = (CLASSES as readonly string[]).includes(asked) ? (asked as LbClass) : null;
  const tier = tab === 'terror' ? Math.max(0, Math.floor(Number(q.get('tier')) || 0)) : 0;
  return { hc, tab, cls: tab === 'top' ? (cls ?? CLASSES[0]) : tab === 'find' ? null : cls, tier };
}

/** The address for a state, its search part alone ('' for the first view). */
export function addressOf(s: Pick<State, 'hc' | 'tab' | 'cls' | 'tier'>): string {
  const q = new URLSearchParams();
  if (s.hc) q.set('mode', 'hc');
  if (VIEWS[s.tab]) q.set('view', VIEWS[s.tab]);
  if (s.cls && s.tab !== 'find') q.set('class', s.cls);
  if (s.tab === 'terror' && s.tier) q.set('tier', String(s.tier));
  const text = q.toString();
  return text ? `?${text}` : '';
}

/** The page's address follows what it shows; an open sheet's #run= or #player= stays. */
function keepAddress() {
  const search = addressOf(state);
  if (search !== location.search) history.replaceState(null, '', `${location.pathname}${search}${location.hash}`);
}

let drawing = 0;
async function draw() {
  const ticket = ++drawing;
  if (state.tab === 'terror') {
    tiers ??= await get<TiersResponse>(state.hc ? '/tiers?mode=hc' : '/tiers');
    if (ticket !== drawing) return;
    if (!tiers) return show([controls(), message(say(L.down))]);
    if (!state.tier) {
      show([classStrip(), controls(), message(say(L.loading))]);
      const tier = await topTier(tiers, state.cls, state.hc);
      if (ticket !== drawing) return;
      state.tier = tier;
    }
    if (!state.tier) return show([controls(), message(say(L.none))]);
    show([controls(), message(say(L.loading))]);
    const key = `${state.hc ? HC_PREFIX : ''}tier-${state.tier}${state.cls ? `?class=${state.cls}` : ''}`;
    const board = await get<BoardResponse>(`/boards/${key}`);
    if (ticket !== drawing) return;
    if (!board) return show([controls(), message(say(L.down))]);
    const info = tiers.tiers.find((t) => t.tier === state.tier);
    const heading = el(
      'div',
      { class: 'lb-head' },
      tierShield(state.tier, 'big', true),
      el(
        'p',
        { class: 'lb-head-text' },
        el('b', { text: `${say(L.terrorTier)} ${state.tier}` }),
        // A class picked: its own heroes on the tier (the board's rows, each player's best with it); else the tier's.
        state.cls ? `${className(state.cls)}: ${count(board.total, L.player, L.players)}` : info ? `${count(info.runs, L.run, L.runs)}, ${count(info.players, L.player, L.players)}` : '',
      ),
    );
    const rows = board.rows.slice(state.page * PER, (state.page + 1) * PER);
    return show([classStrip(), controls(), slab(heading, rows.length ? runList(rows, false) : message(say(L.none)), pager(board.rows.length))]);
  }
  if (state.tab === 'best') {
    const cls = state.cls;
    const hc = state.hc;
    show([classStrip(), controls(), message(say(L.loading))]);
    // The class cards need the tiers; the ladder itself is the top 20 summary (/top), read once a page.
    const [top, t] = await Promise.all([topOf(hc), tiers ? Promise.resolve(tiers) : get<TiersResponse>(hc ? '/tiers?mode=hc' : '/tiers')]);
    if (ticket !== drawing) return;
    tiers ??= t;
    const sub = `${say(cls ? L.bestSub : L.bestAllSub)}${top ? ` ${updatedText(top.computed)}` : ''}`;
    const heading = el('div', { class: 'lb-head' }, el('p', { class: 'lb-head-text' }, el('b', { text: `${say(L.best)}: ${cls ? className(cls) : say(L.bestAll)}` }), sub));
    if (!top) return show([classStrip(), controls(), slab(heading, message(say(L.down)))]);
    const rows = ladderRows(top, cls);
    const few = cls && rows.length && rows.length < top.most ? message(rows.length === 1 ? say(L.topOne) : say(L.topFew).replace('{n}', String(rows.length))) : null;
    return show([classStrip(), controls(), slab(heading, few, rows.length ? ladderList(rows, hc) : message(say(L.none)))]);
  }
  if (state.tab === 'top') {
    const cls = (state.cls ??= CLASSES[0]);
    const hc = state.hc;
    show([controls(), message(say(L.loading))]);
    const top = await topOf(hc);
    if (ticket !== drawing) return;
    const heading = el('div', { class: 'lb-head' }, el('p', { class: 'lb-head-text' }, el('b', { text: `${say(L.top)}: ${className(cls)}` }), say(L.topSub)));
    // A server before HOR-8750 has no /top: it answers 404, and the tab says when it comes.
    if (!top) return show([controls(), slab(heading, message(say(L.topSoon)))]);
    const c = top.classes[cls];
    if (!c?.runs.length) return show([controls(), slab(heading, message(say(L.none)))]);
    return show([controls(), slab(heading, ...topView(c, top.most, cls, hc))]);
  }
  if (state.tab === 'fallen') {
    show([controls(), message(say(L.loading))]);
    const ladder = await get<LadderResponse>(`/hc/ladder${state.cls ? `?class=${state.cls}` : ''}`);
    if (ticket !== drawing) return;
    if (!ladder) return show([controls(), message(say(L.down))]);
    const heading = el('div', { class: 'lb-head' }, el('p', { class: 'lb-head-text' }, el('b', { text: say(L.fallenTitle) }), say(L.fallenSub)));
    const dead = fallen(ladder);
    return show([controls(), slab(heading, dead.length ? graves(dead) : message(say(L.none)))]);
  }
  if (state.tab === 'ladder') {
    show([controls(), message(say(L.loading))]);
    const ladder = await get<LadderResponse>(`/hc/ladder${state.cls ? `?class=${state.cls}` : ''}`);
    if (ticket !== drawing) return;
    if (!ladder) return show([controls(), message(say(L.down))]);
    const list = el('ol', { class: 'board' });
    list.append(head([say(L.rank), say(L.hero), say(L.level), say(L.deepest), '']));
    for (const r of ladder.rows.slice(state.page * PER, (state.page + 1) * PER)) {
      const b = rowButton(r.class, r.rank, () => void openPlayer(r.player, r.name ?? className(r.class), true));
      b.append(
        el('span', { class: 'rank', text: String(r.rank) }),
        who(r.name, r.class, className(r.class), r.dead ? say(L.dead) : undefined),
        el('span', { class: 'build', text: `${say(L.level)} ${r.level} (${xpText(r.xp)})` }),
        r.deep ? el('span', { class: 'time' }, tierShield(r.deep, 'small')) : el('span', { class: 'time', text: '—' }),
        el('span', { class: 'date' }),
      );
      list.append(el('li', {}, b));
    }
    const heading = el('div', { class: 'lb-head' }, el('p', { class: 'lb-head-text' }, el('b', { text: say(L.ladderTitle) }), say(L.ladderSub)));
    return show([controls(), slab(heading, ladder.rows.length ? list : message(say(L.none)), pager(ladder.rows.length))]);
  }
  const form = el('form', { class: 'lb-find' });
  form.setAttribute('role', 'search');
  const input = el('input');
  input.type = 'search';
  input.maxLength = 15;
  input.value = state.find;
  input.placeholder = say(L.findHint);
  input.setAttribute('aria-label', say(L.find));
  form.append(input);
  const found = el('div');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    state.find = input.value.trim();
    void find(found);
  });
  show([controls(), slab(form, found)]);
  if (state.find) void find(found);
  input.focus();
}

async function find(box: HTMLElement) {
  if (state.find.length < 2) return box.replaceChildren(message(say(L.findHint)));
  box.replaceChildren(message(say(L.loading)));
  const answer = await get<FindResponse>(`/players?name=${encodeURIComponent(state.find)}${state.hc ? '&mode=hc' : ''}`);
  if (!answer) return box.replaceChildren(message(say(L.down)));
  if (!answer.players.length) return box.replaceChildren(message(say(L.noPlayers)));
  const list = el('ol', { class: 'board' });
  for (const p of answer.players) {
    const first = (p.classes[0] ?? 'amazon') as LbClass;
    const b = rowButton(first, null, () => void openPlayer(p.player, p.name ?? '—'));
    b.append(
      el('span', { class: 'rank', text: String(p.level) }),
      who(p.name, first, p.classes.map(className).join(', ')),
      el('span', { class: 'build', text: count(p.runs, L.run, L.runs) }),
      el('span', { class: 'time' }),
      el('span', { class: 'date', text: `${say(L.lastSeen)} ${shortDate(p.last)}` }),
    );
    list.append(el('li', {}, b));
  }
  box.replaceChildren(list);
}

// ——— A player's runs, and a run's hero, in the sheet ———

function openSheet(cls: LbClass | null, title: string, sub: string, ...body: Node[]) {
  const close = el('button', { class: 'sheet-close', text: '×' });
  close.type = 'button';
  close.setAttribute('aria-label', say(L.close));
  close.addEventListener('click', () => sheet.close());
  const h = el('h2', { text: title });
  h.id = 'hero-name';
  if (sub) h.append(el('small', { text: sub }));
  // The run's view draws its own card (openRun): the sheet keeps only its close button over it.
  const top = title ? el('div', { class: `sheet-head${cls ? ` c-${cls}` : ''}` }, h, close) : el('div', { class: 'sheet-float' }, close);
  sheet.replaceChildren(top, el('div', { class: `sheet-body${cls ? ` c-${cls}` : ''}` }, ...body));
  if (!sheet.open) sheet.showModal();
}

if (PAGE) {
  // A click on the backdrop (the dialog itself, outside its content) closes it.
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.close();
  });
  // A sheet open is in the address (#run=… or #player=…), so it can be shared; closing it takes it away.
  sheet.addEventListener('scroll', () => hideTip(), { passive: true });
  sheet.addEventListener('close', () => {
    hideTip();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  });
}
/** The address the page itself last set (setHash), so a change to it isn't taken for a link followed. */
let opened = '';
const setHash = (hash: string) => {
  history.replaceState(null, '', `${location.pathname}${location.search}#${hash}`);
  opened = location.hash;
};

/**
 * A player's page: every hero (class) they play with their deepest tier, best time there and level, then their clears,
 * deepest first; a hero's card shows that class's alone.
 */
async function openPlayer(id: string, name: string, hc = state.hc) {
  setHash(`player=${encodeURIComponent(id)}${hc ? '&hc=1' : ''}`);
  openSheet(null, name, '', message(say(L.loading)));
  const answer = await get<PlayerResponse>(`/players/${encodeURIComponent(id)}${hc ? '?mode=hc' : ''}`);
  if (!answer) return openSheet(null, name, '', message(say(L.down)));
  const tierOf = (r: { board: string }) => Number(r.board.replace(HC_PREFIX, '').replace('tier-', '')) || 0;
  const runs = [...answer.runs].sort((x, y) => tierOf(y) - tierOf(x) || x.time - y.time);
  const shown = runs[0]?.name ?? name;
  const byClass = new Map<LbClass, typeof runs>();
  for (const r of runs) byClass.set(r.class, [...(byClass.get(r.class) ?? []), r]);
  const list = el('div');
  const showRuns = (cls: LbClass | null) => list.replaceChildren(runList((cls ? runs.filter((r) => r.class === cls) : runs).slice(0, 50), true));
  const cards = el('div', { class: 'heroes' });
  for (const [cls, own] of byClass) {
    const best = own[0];
    const card = el('button', { class: `hero-card c-${cls}` });
    card.type = 'button';
    card.append(
      tierShield(tierOf(best), 'big'),
      el('span', { class: 'hero-card-t' }, el('b', { text: className(cls) }), el('small', { text: `${say(L.level)} ${Math.max(...own.map((r) => r.level))}, ${runTime(best.time)}` }), el('small', { text: count(own.length, L.run, L.runs) })),
    );
    card.addEventListener('click', () => {
      const on = card.classList.toggle('on');
      for (const other of cards.children) if (other !== card) other.classList.remove('on');
      showRuns(on ? cls : null);
    });
    cards.append(card);
  }
  showRuns(null);
  // The server sends a player's newest 200 clears (online/src/boards.ts player): said so when it's that many.
  const many = answer.runs.length >= 200 ? say(L.latest200) : count(answer.runs.length, L.run, L.runs);
  openSheet(runs[0]?.class ?? null, shown, `${say(hc ? R.hardcoreHero : R.softcoreHero)}, ${many}`, el('h3', { class: 'sheet-h3', text: say(L.heroes) }), cards, el('h3', { class: 'sheet-h3', text: say(L.allRuns) }), list);
}

// ——— What each class's top 20 use (HOR-8750) ———

/** Each mode's summary, read once a page (the server computes it again every few minutes). */
const tops = new Map<boolean, Promise<TopResponse | null>>();
function topOf(hc: boolean) {
  if (!tops.has(hc)) tops.set(hc, get<TopResponse>(hc ? '/top?mode=hc' : '/top'));
  return tops.get(hc)!;
}

/**
 * A class's top players and what they use (online/src/topUse.ts): how many players it counts where fewer than `most`,
 * its skills (with their evolutions), passives and named gear, each a line with how many use it, that opens on the
 * clears that do; then the players counted, each a link to their clear.
 */
export function topView(c: TopClass, most: number, cls: LbClass, hc: boolean): Node[] {
  const nodes: Node[] = [];
  const of = c.runs.length;
  if (of < most) nodes.push(message(of === 1 ? say(L.topOne) : say(L.topFew).replace('{n}', String(of))));
  const link = (i: number) => {
    const r = c.runs[i];
    const a = el('a', { class: 'top-run' }, el('span', { class: 'top-rank', text: String(i + 1) }), el('span', { class: 'top-who', text: r.name ?? className(cls) }), tierShield(r.tier, 'small'), el('span', { class: 'top-time', text: runTime(r.time) }));
    a.href = `#run=${encodeURIComponent(r.id)}${hc ? '&hc=1' : ''}`;
    // Opened here (the link stays a link, to copy or open in a tab): the address may already hold it, closed since.
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      void openRun(r.id, hc);
    });
    return a;
  };
  const runs = (indexes: number[], label?: string) => el('div', { class: 'top-group' }, label ? el('h4', { text: `${label} (${indexes.length})` }) : null, ...indexes.map(link));
  const section = (heading: string, lines: (TopSkill | TopItem)[]) => {
    if (!lines.length) return null;
    const ul = el('ul', { class: 'top-lines' });
    for (const line of lines) {
      const rarity = 'r' in line ? RARITY[line.r] : undefined;
      const mods = 'mods' in line ? line.mods : [];
      const name = el('span', { class: `top-n${rarity ? ` ${rarity.cls}` : ''}`, text: line.name });
      name.title = line.name;
      const what = el('span', { class: 'top-what' }, name, mods.length ? el('small', { class: 'top-mods', text: mods.map((m) => `${m.name} ${m.runs.length}`).join(' · ') }) : null);
      const fill = el('i');
      fill.style.width = `${Math.round((line.runs.length / Math.max(1, of)) * 100)}%`;
      const summary = el('summary', {}, what, el('span', { class: 'top-bar' }, fill), el('b', { class: 'top-count', text: `${line.runs.length}/${of}` }));
      const body = el('div', { class: 'top-runs' });
      if (mods.length) {
        const on = new Set(mods.flatMap((m) => m.runs));
        for (const m of mods) body.append(runs(m.runs, m.name));
        const none = line.runs.filter((i) => !on.has(i));
        if (none.length) body.append(runs(none, say(L.noEvo)));
      } else body.append(runs(line.runs));
      ul.append(el('li', {}, el('details', { class: 'top-line' }, summary, body)));
    }
    return el('section', { class: 'top-sec' }, el('h3', { class: 'sheet-h3', text: heading }), ul);
  };
  nodes.push(
    el('div', { class: `top-grid c-${cls}` }, section(say(L.skills), c.skills), section(say(R.passives), c.passives), section(say(L.gear), c.items)),
    el('section', { class: 'top-sec top-who-sec' }, el('h3', { class: 'sheet-h3', text: say(L.topPlayers) }), el('div', { class: 'top-players' }, ...c.runs.map((_, i) => link(i)))),
  );
  return nodes;
}

// ——— The Ladder: each class's best players, ranked (HOR-9054) ———

/** A player's best clear with a class, and the class. */
export type LadderRow = TopRun & { cls: LbClass };

/**
 * The Ladder's rows: a class's top players as the summary ranks them (each player's best clear with the class), or,
 * with no class, every class's together, deepest tier first, then the fastest there, the first `most` (20). Every row
 * of the whole top 20 is in its own class's top 20, so the classes' lists together hold it.
 */
export function ladderRows(top: TopResponse, cls: LbClass | null): LadderRow[] {
  const of = (c: LbClass) => (top.classes[c]?.runs ?? []).map((r) => ({ ...r, cls: c }));
  if (cls) return of(cls);
  return CLASSES.flatMap(of)
    .sort((x, y) => y.tier - x.tier || x.time - y.time)
    .slice(0, top.most);
}

/** How fresh the summary is (the server makes it again every five minutes). */
function updatedText(computed: string | null) {
  const at = computed ? Date.parse(computed) : NaN;
  if (!Number.isFinite(at)) return '';
  const minutes = Math.floor((Date.now() - at) / 60_000);
  return minutes < 1 ? say(L.updatedNow) : say(L.updated).replace('{n}', String(minutes));
}

function ladderList(rows: LadderRow[], hc: boolean) {
  const list = el('ol', { class: 'board' });
  list.append(head([say(L.rank), say(L.hero), say(L.deepest), say(L.time), '']));
  for (const [i, r] of rows.entries()) {
    const b = rowButton(r.cls, i + 1, () => void openRun(r.id, hc));
    // The shield is drawn small, so the tier is said beside it in figures a glance reads.
    const tier = el('span', { class: 'build lb-tier' }, tierShield(r.tier, 'small', true), el('b', { text: String(r.tier) }));
    b.append(el('span', { class: 'rank', text: String(i + 1) }), who(r.name, r.cls, `${className(r.cls)}, ${say(L.level)} ${r.level}`), tier, el('span', { class: 'time', text: runTime(r.time) }), el('span', { class: 'date' }));
    list.append(el('li', {}, b));
  }
  return list;
}

// ——— Top of each class, and the hall of the fallen ———

/**
 * Each class's deepest proven tier in a mode and who holds it. With the tier list's classes (HOR-8311), every class at
 * once; without them, the classes a visitor has picked (`deepestOf`), the others asked for with a tap.
 */
const holders = new Map<string, Promise<BoardRow | undefined>>();
function holder(cls: LbClass, tier: number, hc: boolean) {
  const key = `${hc ? 'hc' : 'sc'}:${cls}:${tier}`;
  if (!holders.has(key)) holders.set(key, get<BoardResponse>(`/boards/${hc ? HC_PREFIX : ''}tier-${tier}?class=${cls}&limit=1`).then((b) => b?.rows[0]));
  return holders.get(key)!;
}
async function classTops(hc: boolean, t: TiersResponse) {
  const known = t.tiers.some((x) => x.classes);
  return Promise.all(
    CLASSES.map(async (cls) => {
      const key = `${hc ? 'hc' : 'sc'}:${cls}`;
      if (!known && !deepest.has(key)) return { cls, tier: -1, row: undefined };
      const tier = await deepestOf(t, cls, hc);
      return tier ? { cls, tier, row: await holder(cls, tier, hc) } : null;
    }),
  );
}

/** The strip over the board: a card per class, its deepest tier and its holder; a tap shows that class's board. */
function classStrip(): HTMLElement {
  const box = el('div', { class: 'class-strip', 'aria-label': '' } as never);
  box.setAttribute('aria-label', say(L.topOfClass));
  if (!tiers) return box;
  const hc = state.hc;
  void classTops(hc, tiers).then((all) => {
    box.replaceChildren(
      ...CLASSES.map((cls, i) => {
        const top = all[i];
        const b = el('button', { class: `class-top c-${cls}${state.cls === cls ? ' on' : ''}` });
        b.type = 'button';
        b.append(el('span', { class: 'class-top-n', text: className(cls) }));
        if (top && top.tier > 0) b.append(tierShield(top.tier, 'small'), el('span', { class: 'class-top-who', text: top.row?.name ?? className(cls) }), el('span', { class: 'class-top-t', text: top.row ? runTime(top.row.time) : '' }));
        else if (top) b.append(el('span', { class: 'class-top-who quiet', text: say(L.tapToFind) }));
        else b.append(el('span', { class: 'class-top-who', text: say(L.noClear) }));
        b.addEventListener('click', () => {
          state.cls = state.cls === cls ? null : cls;
          state.tier = 0;
          state.page = 0;
          void draw();
        });
        return b;
      }),
    );
  });
  return box;
}

type Fallen = LadderResponse['rows'][number] & { dead: NonNullable<LadderResponse['rows'][number]['dead']> };
/** The dead of Hardcore's ladder, deepest first (the tier they fell on, then the level). */
function fallen(ladder: LadderResponse): Fallen[] {
  return ladder.rows.filter((r): r is Fallen => !!r.dead).sort((x, y) => (y.dead.tier ?? 0) - (x.dead.tier ?? 0) || y.level - x.level);
}

function graves(dead: Fallen[]) {
  const box = el('div', { class: 'graves' });
  for (const r of dead) {
    const d = r.dead as { difficulty?: string; tier?: number; act?: number | string; at?: number };
    const where = d.tier ? `${say(L.terrorTier)} ${d.tier}${typeof d.act === 'number' ? `, ${say(L.act)} ${d.act}` : ''}` : (d.difficulty ?? '');
    const card = el('article', { class: `grave c-${r.class}` });
    card.append(
      el('div', { class: 'grave-top' }, d.tier ? tierShield(d.tier, 'small') : null, el('span', {}, el('b', { class: 'grave-n', text: r.name ?? className(r.class) }), el('small', { text: `${className(r.class)}, ${say(L.level)} ${r.level}` }))),
      el('p', { class: 'grave-where', text: `${say(L.fellAt)} ${where}` }),
      el('p', { class: 'grave-when', text: d.at ? shortDate(new Date(d.at * 1000).toISOString()) : '' }),
    );
    const actions = el('div', { class: 'grave-act' });
    const run = (r as { run?: string }).run;
    if (run) {
      const go = el('button', { class: 'btn btn-quiet', text: say(L.lastRun) });
      go.type = 'button';
      go.addEventListener('click', () => void openRun(run, true));
      actions.append(go);
    }
    const page = el('button', { class: 'btn btn-quiet', text: say(L.playerPage) });
    page.type = 'button';
    page.addEventListener('click', () => void openPlayer(r.player, r.name ?? className(r.class), true));
    actions.append(page);
    card.append(actions);
    box.append(card);
  }
  return box;
}

function list(heading: string, rows: [string, Node | string][]) {
  const ul = el('ul', { class: 'hero-list' });
  for (const [k, v] of rows) ul.append(el('li', {}, el('span', { class: 'k', text: k }), typeof v === 'string' ? el('span', { class: 'v', text: v }) : v));
  return heading ? el('div', {}, el('h3', { text: heading }), ul) : ul;
}

// ——— A run's hero, drawn: a card for who, a paper doll for the gear, chips for the skills, bars for the numbers ———

type Item = StoredRun['hero']['gear'][number]['item'];

const R = {
  softcoreHero: { en: 'Softcore', ko: '소프트코어' },
  hardcoreHero: { en: 'Hardcore', ko: '하드코어' },
  attributes: { en: 'Attributes', ko: '능력치' },
  resist: { en: 'Resistances', ko: '저항' },
  fire: { en: 'Fire', ko: '화염' },
  cold: { en: 'Cold', ko: '냉기' },
  lightning: { en: 'Lightning', ko: '번개' },
  poison: { en: 'Poison', ko: '독' },
  strength: { en: 'Strength', ko: '힘' },
  dexterity: { en: 'Dexterity', ko: '민첩' },
  vitality: { en: 'Vitality', ko: '활력' },
  energy: { en: 'Energy', ko: '에너지' },
  life: { en: 'Life', ko: '생명력' },
  mana: { en: 'Mana', ko: '마나' },
  damage: { en: 'Damage', ko: '피해' },
  magicFind: { en: 'Magic find', ko: '매직 찾기' },
  passives: { en: 'Passives', ko: '패시브' },
  charms: { en: 'Charms', ko: '부적' },
  empty: { en: 'Empty', ko: '비어 있음' },
  itemLevel: { en: 'Item level', ko: '아이템 레벨' },
  sockets: { en: 'Sockets', ko: '홈' },
  ethereal: { en: 'Ethereal', ko: '에테리얼' },
  socketed: { en: 'In its sockets', ko: '홈에 박힌 것' },
  tapItem: { en: 'Tap an item for its properties.', ko: '아이템을 누르면 속성을 볼 수 있습니다.' },
  allRows: { en: 'Every row of the character screen', ko: '캐릭터 화면의 모든 항목' },
  alive: { en: 'Alive', ko: '생존' },
  fallen: { en: 'Fallen', ko: '사망' },
  defense: { en: 'Defense', ko: '방어' },
  spent: { en: 'spent', ko: '투자' },
  trees: { en: 'Skill tree picks', ko: '기술 트리 선택' },
  charsi: { en: 'Charsi’s wares', ko: '차시의 상품' },
  swap: { en: 'Weapon set II', ko: '무기 세트 II' },
  setBonus: { en: 'Set bonus', ko: '세트 보너스' },
  more: { en: 'more in the game, worded from your own files', ko: '개는 게임에서 플레이어 파일로 표시' },
  player: { en: 'Player', ko: '플레이어' },
  slots: { en: 'Skill slots', ko: '기술 슬롯' },
  tempered: { en: 'Tempered', ko: '담금질' },
  hfGod: { en: 'Hellforged: tempers doubled', ko: '지옥 단조: 담금질 두 배' },
  upOnce: { en: 'Upgraded once', ko: '한 번 업그레이드' },
  upTwice: { en: 'Upgraded twice', ko: '두 번 업그레이드' },
  hoverItem: { en: 'Point at an item for its properties; click to keep it here.', ko: '아이템에 마우스를 올리면 속성이 보입니다. 클릭하면 여기에 고정됩니다.' },
} satisfies Record<string, Both>;

/** Charsi's wares by their key, in our words. */
const WARE_NAMES: Record<string, Both> = {
  strength: R.strength,
  dexterity: R.dexterity,
  vitality: R.vitality,
  energy: R.energy,
  magicFind: { en: 'Magic find', ko: '매직 찾기' },
  goldFind: { en: 'Gold find', ko: '골드 찾기' },
  damageReduced: { en: 'Damage reduced', ko: '피해 감소' },
  replenish: { en: 'Replenish life', ko: '생명력 회복' },
  rerolls: { en: 'Rerolls', ko: '다시 굴리기' },
  skips: { en: 'Skips', ko: '건너뛰기' },
  banishes: { en: 'Banishes', ko: '추방' },
  resurrect: { en: 'Resurrect', ko: '부활' },
  frw: { en: 'Run speed', ko: '달리기 속도' },
  fcr: { en: 'Cast rate', ko: '시전 속도' },
  sellPrice: { en: 'Sell price', ko: '판매 가격' },
  potions: { en: 'Potions', ko: '물약' },
  experience: { en: 'Experience', ko: '경험치' },
  firePierce: { en: 'Fire pierce', ko: '화염 관통' },
  coldPierce: { en: 'Cold pierce', ko: '냉기 관통' },
  lightningPierce: { en: 'Lightning pierce', ko: '번개 관통' },
  poisonPierce: { en: 'Poison pierce', ko: '독 관통' },
  physicalPierce: { en: 'Physical pierce', ko: '물리 관통' },
  mercLife: { en: 'Mercenary life', ko: '용병 생명력' },
  mercResist: { en: 'Mercenary resistances', ko: '용병 저항' },
  mercDefense: { en: 'Mercenary defense', ko: '용병 방어' },
};

/**
 * The mercenary's slots in his order with what each holds: D2's four, then the amulet and two rings a record of a build
 * since HOR-8679 carries (rules.ts MERC_SLOTS); a record from before has only the four, and shows those.
 */
function mercSlots(gear: NonNullable<StoredRun['merc']>['gear']): [string, Item | undefined][] {
  const by = new Map(gear.map((g) => [g.slot as string, g.item]));
  const slots = (MERC_SLOTS as readonly string[]).filter((slot, i) => i < 4 || by.size > 4 || by.has(slot));
  return slots.map((slot) => [slot, by.get(slot)]);
}

/** The paper doll's slots, where each sits (site.css .doll's grid areas). */
const DOLL = ['head', 'amulet', 'weapon', 'body', 'shield', 'ring1', 'belt', 'ring2', 'gloves', 'boots'] as const;

/** A row of the character screen by its English label, or ''. */
const statRow = (h: StoredRun['hero'], label: string) => h.stats.find((s) => s.label === label)?.value ?? '';

// ——— An item's properties in words (tools/site/words.ts, from our game's own item box) ———

let words: Promise<ItemWords | null> | null = null;
const loadWords = () =>
  (words ??= sheet.dataset.words
    ? fetch(sheet.dataset.words)
        .then((r) => (r.ok ? (r.json() as Promise<ItemWords>) : null))
        .catch(() => null)
    : Promise.resolve(null));

/** "fireBolt" → "Fire Bolt", as the item box names a skill. */
const skillName = (id: string) => id.replace(/^./, (c) => c.toUpperCase()).replace(/([A-Z])/g, ' $1').trim();
const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(Math.abs(v) < 10 ? 2 : 1).replace(/\.?0+$/, ''));
const PROC: Record<string, string> = { hit: 'on striking', attack: 'on attack', struck: 'when struck', kill: 'when you kill an enemy' };

/** One of this game's mods in words, or null: the item box's own patterns for skills, procs, charges and auras. */
function modWords(w: ItemWords, key: string, value: number): string | null {
  const [kind, a, b, c] = key.split(':');
  if (kind === 'skill' || kind === 'oskill') return `+${num(value)} to ${skillName(a)}`;
  if (kind === 'proc') return `${num(value)}% chance to cast level ${c} ${skillName(b)} ${PROC[a] ?? ''}`.trim();
  if (kind === 'charge') return `Level ${b} ${skillName(a)} (${num(value)} charges)`;
  if (kind === 'aura') return `Level ${num(value)} ${skillName(a)} aura when equipped`;
  const words = w.mods[key];
  if (!words) return null;
  const v = value * (words.f ?? 1);
  // A negative value where the words say "+" (Andariel's Visage's Fire Resist): its own sign, as the box shows it.
  return v < 0 ? words.t.replace('+{v}', num(v)).replace('{v}', num(v)) : words.t.replace('{v}', num(v));
}

/** A line in words, and the tempers on it (Charsi's Forge, HOR-6256): 0 for none. */
export interface ItemLine {
  text: string;
  tempers: number;
}

/**
 * Each of a packed item's places holding tempers, in its D2 stats and its mods, and how many (forge.ts: the item's
 * tempers by the line holding them; a runeword's automagic its D2 stat line holds, HOR-9415, holds that line's).
 */
function temperedAt(stats: RawLine[] | undefined, mods: RawLine[], item: Item): { s: Map<number, number>; m: Map<number, number> } {
  const at = { s: new Map<number, number>(), m: new Map<number, number>() };
  if (!item.f?.t) return at;
  const lines = joinedLines(stats, mods, packedRecipe(item));
  const held = heldByLine(lines, item.f);
  for (const line of lines) {
    const n = held[line.key];
    if (!n) continue;
    for (const i of line.at) (line.key[0] === 's' ? at.s : at.m).set(i, n);
    for (const i of line.mods ?? []) at.m.set(i, n);
  }
  return at;
}

/**
 * An item's lines as its box shows them: its tempers on (pack.ts temperedPacked, the game's own rule), each tempered line
 * with how many it holds, alike mods summed; its set's bonuses; how many of its properties have no words here.
 */
export function itemLines(w: ItemWords, item: Item): { lines: ItemLine[]; set: string[][]; unknown: number; tempers: number } {
  const tempered = temperedPacked(item);
  const { s: sAt, m: mAt } = temperedAt(
    item.s && item.s.map(([stat, value, param, level]) => ({ stat, value, param, level }) as RawLine),
    (item.m ?? []).map(([stat, value, flags]) => ({ stat, value, ...(flags && flags & 1 && { implicit: true }) }) as RawLine),
    item,
  );
  const sums = new Map<string, number>();
  const marks = new Map<string, number>();
  let unknown = 0;
  const add = (key: string, value: number, held = 0) => {
    sums.set(key, (sums.get(key) ?? 0) + value);
    if (held) marks.set(key, Math.max(marks.get(key) ?? 0, held));
  };
  const d2 = (stats: NonNullable<Item['s']>, into: (key: string, value: number, i: number) => void) => {
    (stats as [string, number, number?][]).forEach(([stat, value, param], i) => {
      const to = (param !== undefined && w.stats[`${stat}#${param}`]) || w.stats[stat];
      if (!to) {
        unknown++;
        return;
      }
      for (const m of to) into(m.key, value * m.f, i);
    });
  };
  ((tempered.m ?? []) as [string, number][]).forEach(([stat, value], i) => add(stat, value, mAt.get(i)));
  if (tempered.s) d2(tempered.s, (key, value, i) => add(key, value, sAt.get(i)));
  const lines: ItemLine[] = [];
  const seen = new Set<string>();
  for (const [key, value] of sums) {
    const text = modWords(w, key, value);
    if (!text) unknown++;
    else if (!seen.has(text)) {
      seen.add(text);
      lines.push({ text, tempers: marks.get(key) ?? 0 });
    }
  }
  const set = (item.g ?? []).map((group) => {
    const own = new Map<string, number>();
    d2(group, (key, value) => own.set(key, (own.get(key) ?? 0) + value));
    return [...own].map(([key, value]) => modWords(w, key, value)).filter((l): l is string => !!l);
  });
  const tempers = Object.values(item.f?.t ?? {}).reduce((n, x) => n + x, 0);
  return { lines, set: set.filter((g) => g.length), unknown, tempers };
}

function itemCard(item: Item | undefined, slot: string, pick: Picker | null, label?: string, row = false) {
  const rarity = item ? (RARITY[item.r] ?? RARITY.n) : null;
  const card = el('button', { class: `slot ${row ? 'slot-row' : `slot-${slot}`}${rarity ? ` ${rarity.cls}` : ' slot-empty'}` });
  card.type = 'button';
  card.append(el('span', { class: 'slot-k', text: label ?? say(SLOT_NAMES[slot] ?? { en: slot, ko: slot }) }));
  if (!item) {
    card.disabled = true;
    card.append(el('span', { class: 'slot-n', text: say(R.empty) }));
    return card;
  }
  const named = item.n && item.n !== item.b;
  card.append(el('span', { class: 'slot-n', text: named ? item.n : item.b }));
  if (named) card.append(el('span', { class: 'slot-b', text: item.b }));
  if (item.k) card.append(el('span', { class: 'slot-os', text: '◆'.repeat(item.k) }));
  if (item.f?.t) card.append(el('span', { class: 'slot-forge', text: hellforgeDoubled(item) ? '✦' : '+' }));
  pick?.attach(card, item);
  return card;
}

/**
 * The item holds a Hellforge's doubling: a god tier is marked (`g`), or on a record from before the mark holds more than
 * its own cap (forge.ts temperCap of the lines its cap counts, as the game's hellforgeDone reads it: a ring of 2 lines
 * doubled holds 8 against a cap of 4; an item whose lines the page can't count is held to the most Temper gives any).
 * The one thing the page says of the Hellforge: a failed one leaves no mark and no
 * chip, as in the game (HOR-9247; the owner, 8 Dec: "Remove it: the item shows nothing after a failure", and of this
 * page's "Hellforged: tempers lost" chip, "Yes, remove it").
 */
export function hellforgeDoubled(item: Item): boolean {
  const forge = item.f;
  const total = Object.values(forge?.t ?? {}).reduce((n, x) => n + x, 0);
  // The larger of its caps now and before HOR-9415, which counted a runeword's automagic apart: one tempered to the old
  // cap holds more than today's, and is no god tier.
  const cap = Math.max(temperCap(packedCapLines(item)), temperCap(packedCapLines(item, true)));
  return !!forge?.hf && ((!!forge.g && total > 0) || total > (cap || TEMPER_MOST));
}

/** An item opened: its name, kind and level, then its properties in words, its set's bonuses and its jewels. */
async function itemDetail(item: Item) {
  const rarity = RARITY[item.r] ?? RARITY.n;
  const named = item.n && item.n !== item.b;
  const box = el('div', { class: `item-detail ${rarity.cls}` });
  box.append(el('b', { class: 'item-detail-n', text: named ? item.n : item.b }));
  const facts = [named ? item.b : null, say(rarity.name), item.e ? say(R.ethereal) : null, `${say(R.itemLevel)} ${item.l}`, item.k ? `${say(R.sockets)} ${item.k}` : null].filter(Boolean).join(', ');
  box.append(el('span', { class: 'item-detail-f', text: facts }));
  const w = await loadWords();
  const forge = item.f;
  const total = Object.values(forge?.t ?? {}).reduce((n, x) => n + x, 0);
  const doubled = hellforgeDoubled(item);
  if (forge && (total || doubled || forge.up)) {
    const chips = el('div', { class: 'forge-chips' });
    if (total) chips.append(el('span', { class: 'forge-chip', text: `${say(R.tempered)} ${total}×` }));
    if (doubled) chips.append(el('span', { class: 'forge-chip hf', text: say(R.hfGod) }));
    if (forge.up) chips.append(el('span', { class: 'forge-chip', text: say(forge.up > 1 ? R.upTwice : R.upOnce) }));
    box.append(chips);
  }
  if (w) {
    const { lines, set, unknown } = itemLines(w, item);
    if (lines.length)
      box.append(
        el(
          'ul',
          { class: 'item-lines' },
          ...lines.map((l) => {
            const li = el('li', { text: l.text });
            if (l.tempers) {
              li.className = 'tempered';
              li.append(el('span', { class: 'temper-n', text: ` +${l.tempers}` }));
              li.title = `${say(R.tempered)} ${l.tempers}×`;
            }
            return li;
          }),
        ),
      );
    for (const group of set) box.append(el('p', { class: 'item-set-k', text: say(R.setBonus) }), el('ul', { class: 'item-lines set' }, ...group.map((l) => el('li', { text: l }))));
    if (unknown) box.append(el('p', { class: 'item-more', text: lang === 'ko' ? `${unknown}${say(R.more)}` : `${unknown} ${say(R.more)}` }));
  }
  // What's in its sockets, each with its own lines, as the item box lists them under the item's (HOR-4663: a jewel is
  // packed as an item of its own; a rune or a gem the same).
  if (item.j?.length) {
    const socketed = el('div', { class: 'socketed' }, el('p', { class: 'item-set-k', text: say(R.socketed) }));
    for (const jewel of item.j) {
      const rarity = RARITY[jewel.r] ?? RARITY.n;
      const one = el('div', { class: `socket-one ${rarity.cls}` }, el('b', { class: 'socket-n', text: jewel.n || jewel.b }));
      if (w) {
        const own = itemLines(w, jewel);
        if (own.lines.length) one.append(el('ul', { class: 'item-lines' }, ...own.lines.map((l) => el('li', { text: l.text }))));
        if (own.unknown) one.append(el('p', { class: 'item-more', text: lang === 'ko' ? `${own.unknown}${say(R.more)}` : `${own.unknown} ${say(R.more)}` }));
      }
      socketed.append(one);
    }
    box.append(socketed);
  }
  return box;
}

/** Whether this screen points and hovers (a mouse), so an item opens on hover; a touch screen taps. */
const HOVER = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

/** The floating item box a mouse opens beside an item (one for the sheet, in its top layer). */
let tip: HTMLElement | null = null;
function showTip(card: HTMLElement, item: Item) {
  tip ??= el('div', { class: 'item-tip' });
  if (tip.parentElement !== sheet) sheet.append(tip);
  tip.hidden = false;
  tip.dataset.for = item.i;
  void itemDetail(item).then((box) => {
    if (!tip || tip.dataset.for !== item.i || tip.hidden) return;
    tip.replaceChildren(box);
    // Beside the item: right of it where it fits, else left; its top level with the item's, kept on the screen.
    const r = card.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = r.right + 12 + w < innerWidth ? r.right + 12 : Math.max(8, r.left - 12 - w);
    const top = Math.min(Math.max(8, r.top), innerHeight - h - 8);
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  });
}
function hideTip() {
  if (tip) tip.hidden = true;
}

/** How a row of item cards opens an item: on hover with a mouse (a floating box), on a tap below them on a touch screen. */
interface Picker {
  detail: HTMLElement;
  attach(card: HTMLElement, item: Item): void;
}

function picker(): Picker {
  const detail = el('div', { class: 'item-detail-box' }, el('p', { class: 'quiet', text: say(HOVER ? R.hoverItem : R.tapItem) }));
  detail.setAttribute('aria-live', 'polite');
  let picked: HTMLElement | null = null;
  const pin = (item: Item, card: HTMLElement) => {
    picked?.classList.remove('on');
    card.classList.add('on');
    picked = card;
    void itemDetail(item).then((box) => {
      if (picked === card) detail.replaceChildren(box);
    });
  };
  return {
    detail,
    attach(card, item) {
      card.addEventListener('click', () => {
        hideTip();
        pin(item, card);
      });
      if (!HOVER) return;
      card.addEventListener('mouseenter', () => showTip(card, item));
      card.addEventListener('mouseleave', hideTip);
      card.addEventListener('focus', () => showTip(card, item));
      card.addEventListener('blur', hideTip);
    },
  };
}

function doll(h: StoredRun['hero'], pick: Picker) {
  const by = new Map(h.gear.map((g) => [g.slot as string, g.item]));
  const grid = el('div', { class: 'doll' });
  for (const slot of DOLL) grid.append(itemCard(by.get(slot), slot, pick));
  return grid;
}

function bar(label: string, value: number, max: number, cls: string, shown = String(Math.round(value))) {
  const b = el('div', { class: `bar ${cls}` });
  b.style.setProperty('--fill', `${Math.max(0, Math.min(100, (value / max) * 100))}%`);
  b.append(el('span', { class: 'bar-k', text: label }), el('span', { class: 'bar-v', text: shown }), el('span', { class: 'bar-track' }, el('span', { class: 'bar-fill' })));
  return b;
}

function panel(title: string, ...children: (Node | null)[]) {
  return el('section', { class: 'rv-panel' }, el('h3', { text: title }), ...children);
}

function chips(skills: { name: string; level: number; evo?: string }[], top = 0) {
  const box = el('div', { class: 'chips' });
  for (const [i, s] of skills.entries()) {
    const name = el('span', { class: 'chip-n', text: s.name });
    if (s.evo) name.append(el('small', { class: 'chip-evo', text: s.evo }));
    box.append(el('span', { class: `chip${i < top ? ' chip-top' : ''}` }, name, el('span', { class: 'chip-l', text: String(s.level) })));
  }
  return box;
}

async function openRun(id: string, hc = state.hc) {
  setHash(`run=${encodeURIComponent(id)}${hc ? '&hc=1' : ''}`);
  openSheet(null, '…', '', message(say(L.loading)));
  void loadWords();
  const run = await get<StoredRun>(`/runs/${encodeURIComponent(id)}`);
  if (!run) return openSheet(null, '—', '', message(say(L.gone)));
  openSheet(run.hero.class, '', '', ...runBody(id, run, hc));
}

/**
 * A run drawn (the sheet's body): the hero's card, the gear, the character, the skills and the mercenary. It reads a
 * record of live's build and of the builds after it alike (HOR-8679's mercenary with seven slots, crafted items,
 * evolutions renamed since a record was made). Exported for tests/plainSite.test.ts, which renders one.
 */
export function runBody(id: string, run: StoredRun, hc: boolean): Node[] {
  const h = run.hero;
  const n = h.numbers;

  // The hero's card: its class's colour, its player's name large, level, tier, time, mode.
  const card = el('div', { class: `rv-card c-${h.class}` });
  const level = el('span', { class: 'rv-level' }, el('b', { text: String(h.level) }), el('small', { text: say(L.level) }));
  const nameEl = el('h2', { class: 'rv-name' });
  nameEl.id = 'hero-name';
  const toPlayer = el('button', { class: 'rv-player', text: run.name ?? className(h.class) });
  toPlayer.type = 'button';
  toPlayer.title = say(L.playerPage);
  toPlayer.addEventListener('click', () => void openPlayer(run.player, run.name ?? className(h.class), hc));
  nameEl.append(toPlayer);
  const ident = el('div', { class: 'rv-ident' }, el('span', { class: 'rv-class', text: `${className(h.class)}${run.name ? '' : ''}` }), nameEl);
  const facts = el('div', { class: 'rv-facts' });
  if (run.board.kind === 'tier') facts.append(el('span', { class: 'rv-fact' }, tierShield(run.board.tier, 'small', true), el('span', {}, el('b', { text: String(run.board.tier) }), el('small', { text: say(L.terrorTier) }))));
  facts.append(el('span', { class: 'rv-fact' }, el('span', {}, el('b', { text: runTime(run.time) }), el('small', { text: say(L.time) }))));
  facts.append(el('span', { class: `rv-fact rv-mode${hc ? ' hc' : ''}` }, el('span', {}, el('b', { text: say(hc ? R.hardcoreHero : R.softcoreHero) }), el('small', { text: `${typeof run.act === 'number' ? `${say(L.act)} ${run.act}, ` : ''}${shortDate(run.endedAt)}` }))));
  // Its link (deploy/site.md, "Run links"): /run/<id> answers Discord with the run's own preview, then opens it here.
  const share = el('button', { class: 'btn btn-quiet rv-share', text: say(L.share) });
  share.type = 'button';
  share.addEventListener('click', () => {
    const link = `${location.origin}/run/${encodeURIComponent(id)}${hc ? '?hc=1' : ''}`;
    void navigator.clipboard?.writeText(link).then(() => (share.textContent = say(L.copied)));
  });
  facts.append(share);
  card.append(el('div', { class: 'rv-top' }, level, ident), facts);
  if (run.affixes?.length) card.append(el('div', { class: 'rv-affixes' }, ...run.affixes.map((a) => el('span', { class: 'affix', text: a }))));

  // The numbers that tell a hero: life, mana, damage, magic find; then attributes (and the points spent) and resistances.
  const life = statRow(h, 'Life').split('/')[0].trim() || String(n.life);
  const mana = statRow(h, 'Mana').split('/')[0].trim();
  const damage = statRow(h, 'Damage');
  const big = el('div', { class: 'rv-big' });
  const grouped = (value: string) => (/^\d+$/.test(value) ? Number(value).toLocaleString('en-US') : value);
  const bigOne = (label: Both, value: string, cls: string) => value && big.append(el('span', { class: `rv-big-one ${cls}` }, el('b', { text: grouped(value) }), el('small', { text: say(label) })));
  bigOne(R.life, life, 'life');
  bigOne(R.mana, mana, 'mana');
  bigOne(R.damage, damage, 'dmg');
  bigOne(R.magicFind, `${Math.round(n.magicFind)}%`, 'mf');
  const most = Math.max(n.strength, n.dexterity, n.vitality, n.energy, 1);
  const attr = (label: Both, total: number, spent: number | undefined, cls: string) => bar(say(label), total, most, cls, spent ? `${total} (${spent} ${say(R.spent)})` : String(total));
  const a = h.attributes;
  const attrs = el('div', { class: 'bars' }, attr(R.strength, n.strength, a.strength, 'b-str'), attr(R.dexterity, n.dexterity, a.dexterity, 'b-dex'), attr(R.vitality, n.vitality, a.vitality, 'b-vit'), attr(R.energy, n.energy, a.energy, 'b-ene'));
  // Resistances against 100, the usual cap of 75 marked on each track.
  const res = (label: Both, v: number, cls: string) => bar(say(label), v, 100, `${cls} capped`, `${v}%`);
  const resists = el('div', { class: 'bars' }, res(R.fire, n.fireResist, 'b-fire'), res(R.cold, n.coldResist, 'b-cold'), res(R.lightning, n.lightningResist, 'b-light'), res(R.poison, n.poisonResist, 'b-pois'));
  const allRows = el('details', { class: 'rv-all' }, el('summary', { text: say(R.allRows) }), list('', h.stats.map((s) => [s.label, s.value])));

  // The skills, highest first, each with its evolution (the modifier option it had on); the passives; the tree picks.
  // An evolution by this build's name, or, renamed since the record was made, its own id in words.
  const evo = (id: string, mod?: string) => (mod ? (SKILL_MOD_NAMES[id]?.[mod] ?? skillName(mod)) : undefined);
  const skills = h.skills.filter((s) => s.level > 0).sort((x, y) => y.level - x.level).map((s) => ({ name: s.name, level: s.level, evo: evo(s.id, s.mod) }));
  const passives = h.passives.filter((s) => s.level > 0).sort((x, y) => y.level - x.level).map((s) => ({ name: s.name, level: s.level, evo: evo(s.id, s.mod) }));
  // Every class's, the Warlock's too: a run of his has its trees whatever this page could load (HOR-9496).
  const trees = EVERY_CLASS_TREES[h.class as ClassName]?.trees ?? [];
  const treeChips = h.trees.some((t) => t > 0) ? chips(h.trees.map((t, i) => ({ name: trees[i]?.name ?? `${i + 1}`, level: t })).filter((t) => t.level > 0)) : null;

  // Charsi's wares the hero holds ranks of: the ranks to the maximum, then past it.
  const wares = Object.entries(h.charsiRanks ?? (h.findRanks ? { magicFind: h.findRanks.magicFind, goldFind: h.findRanks.goldFind } : {}))
    .filter((e): e is [string, [number, number]] => !!e[1] && e[1][0] + e[1][1] > 0)
    .map(([key, [whole, extra]]) => el('span', { class: 'ware' }, el('span', { class: 'ware-n', text: say(WARE_NAMES[key] ?? { en: skillName(key), ko: skillName(key) }) }), el('b', { text: extra ? `${whole}+${extra}` : String(whole) })));

  // The doll's picks open under it; the second weapon set's and the charms' under them.
  const gearPick = picker();
  const gearPanel = panel(say(L.gear), doll(h, gearPick), gearPick.detail);
  const charms = h.charms ?? [];
  if (h.swap?.length || charms.length) {
    const more = picker();
    if (h.swap?.length) gearPanel.append(el('h4', { text: say(R.swap) }), el('div', { class: 'item-row' }, ...h.swap.map((g) => itemCard(g.item, g.slot, more, undefined, true))));
    if (charms.length) gearPanel.append(el('h4', { text: `${say(R.charms)} (${charms.length})` }), el('div', { class: 'item-row charms' }, ...charms.map((c) => itemCard(c.item, 'charm', more, ' ', true))));
    gearPanel.append(more.detail);
  }

  const charPanel = panel(say(L.stats), big, el('h4', { text: say(R.attributes) }), attrs, el('h4', { text: say(R.resist) }), resists);
  if (wares.length) charPanel.append(el('h4', { text: say(R.charsi) }), el('div', { class: 'wares' }, ...wares));
  charPanel.append(allRows);

  const body: Node[] = [
    card,
    el('div', { class: 'rv-grid' }, gearPanel, charPanel, panel(say(L.skills), chips(skills, 3), passives.length ? el('h4', { text: say(R.passives) }) : null, passives.length ? chips(passives) : null, treeChips ? el('h4', { text: say(R.trees) }) : null, treeChips)),
  ];

  if (run.merc) {
    const m = run.merc;
    const mercPick = picker();
    const mc = el('section', { class: 'rv-panel rv-merc' });
    mc.append(
      el('h3', { text: say(L.merc) }),
      el('div', { class: 'merc-top' }, el('span', { class: 'rv-level small' }, el('b', { text: String(m.level) }), el('small', { text: say(L.level) })), el('div', {}, el('b', { class: 'merc-name', text: m.name }), el('span', { class: 'merc-type', text: m.typeName }), el('span', { class: `merc-state${m.dead ? ' dead' : ''}`, text: say(m.dead ? R.fallen : R.alive) }))),
      el(
        'div',
        { class: 'merc-nums' },
        el('span', {}, el('b', { text: m.stats.lifeMax.toLocaleString('en-US') }), say(R.life)),
        el('span', {}, el('b', { text: `${m.stats.damage[0].toLocaleString('en-US')}-${m.stats.damage[1].toLocaleString('en-US')}` }), say(R.damage)),
        el('span', {}, el('b', { text: m.stats.defense.toLocaleString('en-US') }), say(R.defense)),
        el('span', {}, el('b', { text: String(m.stats.strength) }), say(R.strength)),
        el('span', {}, el('b', { text: String(m.stats.dexterity) }), say(R.dexterity)),
      ),
      el('div', { class: 'bars merc-res' }, res(R.fire, m.stats.resist.fire, 'b-fire'), res(R.cold, m.stats.resist.cold, 'b-cold'), res(R.lightning, m.stats.resist.lightning, 'b-light'), res(R.poison, m.stats.resist.poison, 'b-pois')),
      chips(m.picks.map((p) => ({ name: p.name, level: p.level }))),
      el('div', { class: 'merc-gear' }, ...mercSlots(m.gear).map(([slot, item]) => itemCard(item, slot, mercPick, undefined, true))),
      mercPick.detail,
    );
    body.push(mc);
  }
  body.push(el('p', { class: 'sheet-foot', text: `${say(L.gameBuild)} ${run.build}` }));
  return body;
}

if (PAGE) {
  // The view the address asks for (?mode=, ?view=, ?class=, ?tier=), else the Ladder, Softcore, every class.
  markOrigin();
  Object.assign(state, fromAddress(location.search));
  startSite({
    onApply: (next) => {
      lang = next;
      const title = document.body.dataset[next === 'ko' ? 'titleKo' : 'titleEn'];
      if (title) document.title = title;
      if (sheet.open) sheet.close();
      void draw();
    },
  });

  // A shared address opens its run or its player (#run=<id>, #player=<id>, &hc=1 for Hardcore's), as the page loads or
  // when the address changes under an open page (a link followed, a pasted address).
  function openFromHash() {
    if (location.hash === opened) return;
    const asked = new URLSearchParams(location.hash.slice(1));
    const hc = asked.get('hc') === '1';
    const run = asked.get('run');
    const player = asked.get('player');
    if (run) void openRun(run, hc);
    else if (player) void openPlayer(player, '…', hc);
  }
  openFromHash();
  addEventListener('hashchange', openFromHash);
}
