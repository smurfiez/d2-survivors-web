// HOR-4132: a player found by name. The match and its order (src/leaderboard/name.ts findKey, findPlayers), the index's
// players kept as runs come and go (src/leaderboard/board.ts find), the website's list of both modes' finds as one
// (src/landing/lbShape.ts foundPlayers) and the camp book's Find tab (src/game/leaderboardView.ts findRows). The
// old service's route went with it (retired 19 Dec 2026).
//
// "the search's rules" is the spec any store answers (HOR-4117's parity check runs it against a new one): any case, a
// substring; the name itself, then those starting with it, then the rest, each by runs, then name by code point, then
// player id; at most 20; flagged runs left out; Softcore and Hardcore apart; a player found by her latest named run's
// name only.
import { describe, expect, test } from 'vitest';
import type { BoardRow, FindResponse, FoundPlayer, PlayerResponse } from '../src/leaderboard/api.ts';
import { LeaderboardIndex, ROLL_DAYS, type Summary } from '../src/leaderboard/board.ts';
import { boardOf, boardRows, boardTitle, findPath, pageLine, playerPath, type LbData, type LbState } from '../src/game/leaderboardView.ts';
import { FIND_MOST, findKey, findPlayers } from '../src/leaderboard/name.ts';
import { foundPlayers } from '../src/landing/lbShape.ts';

const player = (name: string, runs: number, extra: Partial<FoundPlayer> = {}): FoundPlayer => ({ player: `id-${name}`, name, classes: ['amazon'], level: 50, runs, last: '2026-10-28T10:00:00.000Z', ...extra });

describe('findKey', () => {
  test('trimmed, lowercase and NFC; a name rule length or null', () => {
    expect(findKey('  KaShYa ')).toBe('kashya');
    expect(findKey('하늘')).toBe('하늘');
    expect(findKey('하늘')).toBe('하늘');
    for (const raw of [null, 3, '', 'a', ' a ', 'a'.repeat(16)]) expect(findKey(raw)).toBeNull();
  });
});

describe('findPlayers', () => {
  test('the name itself, then those starting with it, then the rest, each by runs', () => {
    const players = [player('Xakara', 50), player('Akarana', 3), player('Akara', 1), player('AkaraBest', 9), player('Kashya', 99)];
    expect(findPlayers(players, 'akara').map((p) => p.name)).toEqual(['Akara', 'AkaraBest', 'Akarana', 'Xakara']);
  });

  test('at most FIND_MOST', () => {
    const many = Array.from({ length: 40 }, (_, i) => player(`Rogue${String.fromCharCode(97 + (i % 26))}${i}`, i));
    expect(findPlayers(many, 'rogue')).toHaveLength(FIND_MOST);
    expect(findPlayers(many, 'rogue')[0].runs).toBe(39);
  });
});

describe('foundPlayers', () => {
  test("one entry a player, both modes' runs added up, her latest name kept", () => {
    const sc: FindResponse = { name: 'aka', players: [player('Akara', 4, { player: 'p1', classes: ['sorceress'], level: 80, last: '2026-10-27T00:00:00.000Z' }), player('Akaro', 1, { player: 'p2' })] };
    const hc: FindResponse = { name: 'aka', players: [player('AkaraHC', 2, { player: 'p1', classes: ['paladin', 'sorceress'], level: 60, last: '2026-10-28T00:00:00.000Z' })] };
    const found = foundPlayers('aka', sc, hc);
    expect(found.map((p) => [p.player, p.name, p.classes, p.level, p.runs, p.modes])).toEqual([
      ['p1', 'AkaraHC', ['sorceress', 'paladin'], 80, 6, ['sc', 'hc']],
      ['p2', 'Akaro', ['amazon'], 50, 1, ['sc']],
    ]);
    expect(foundPlayers('aka', null, null)).toEqual([]);
    expect(foundPlayers('aka', null, hc).map((p) => p.modes)).toEqual([['hc']]);
  });
});

describe("the camp book's Find tab", () => {
  const state = (over: Partial<LbState> = {}): LbState => ({ tab: 'find', page: 0, tier: null, strip: null, cls: null, naming: false, ...over });
  const data = (over: Partial<LbData> = {}): LbData => ({ boards: new Map(), tiers: null, offline: false, me: null, ...over });
  const run = (id: string, board: string, flags: BoardRow['flags'] = []): PlayerResponse['runs'][number] => ({
    rank: 0, id, player: 'p1', name: 'Akara', class: 'sorceress', level: 80, time: 600, endedAt: '2026-10-28T10:00:00.000Z', flags, continued: false, glow: false, board,
  });

  test('its paths, in the camp\'s mode; no board of its own', () => {
    expect([findPath('ak a', false), findPath('akara', true), playerPath('p/1', false), playerPath('p1', true)]).toEqual(['/players?name=ak%20a', '/players?name=akara&mode=hc', '/players/p%2F1', '/players/p1?mode=hc']);
    expect(boardOf(state())).toBeNull();
  });

  test('the field alone, then Loading, then the players found, hers in gold', () => {
    expect(boardRows(state(), data(), 10).rows.map((r) => [r.label, r.line?.text])).toEqual([['Find a player', 'Type a name']]);
    expect(boardRows(state({ search: 'aka' }), data(), 10).rows.map((r) => r.label)).toEqual(['Find a player', 'Loading…']);
    expect(boardRows(state({ search: 'aka' }), data({ offline: true }), 10).rows[1].act).toEqual({ kind: 'retry' });
    const finds = new Map([['aka', { name: 'aka', players: [player('Akara', 4, { player: 'p1', classes: ['sorceress', 'paladin'], level: 80 }), player('Akaro', 1, { player: 'p2' })] }]]);
    const { rows, total } = boardRows(state({ search: 'aka' }), data({ finds, me: 'p2' }), 10);
    expect(total).toBe(2);
    expect(rows.map((r) => [r.label, r.labelColor, r.line?.text, r.act])).toEqual([
      ['Find a player', 'white', 'aka', { kind: 'find' }],
      ['Akara', 'white', 'Sorceress, Paladin · Level 80 · 4 runs', { kind: 'player', id: 'p1' }],
      ['Akaro', 'gold', 'Amazon · Level 50 · 1 run', { kind: 'player', id: 'p2' }],
    ]);
    expect(boardTitle(state({ search: 'aka' }), data({ finds }))).toEqual({ title: 'Find a player', line: '2 players' });
    const none = new Map([['zzz', { name: 'zzz', players: [] }]]);
    expect(boardRows(state({ search: 'zzz' }), data({ finds: none }), 10).rows.map((r) => r.label)).toEqual(['Find a player', 'No player found']);
  });

  test("a player opened: back to the players found, then her runs that count, each opening its hero, its board on its hover", () => {
    const players = new Map([['p1', { player: 'p1', runs: [run('r1', 'hell'), run('r2', 'tier-12', ['points']), run('r3', 'hc-tier-7')] }]]);
    const { rows, total } = boardRows(state({ search: 'aka', found: 'p1' }), data({ players }), 10);
    expect(total).toBe(2);
    expect(rows.map((r) => [r.act, r.run?.rank ?? null, r.hover[0]?.text])).toEqual([
      [{ kind: 'unfind' }, null, undefined],
      [{ kind: 'run', id: 'r1' }, '', 'Hell'],
      [{ kind: 'run', id: 'r3' }, '', 'Terror 7'],
    ]);
    expect(boardTitle(state({ found: 'p1' }), data({ players }))).toEqual({ title: 'Akara', line: '2 runs' });
    expect(boardRows(state({ found: 'p9' }), data({ players }), 10).rows.map((r) => r.label)).toEqual(['Back to the players found', 'Loading…']);
  });

  test('HOR-4760: its head row on every page, the rest 9 a page of 10, and the page line counting them', () => {
    const many = Array.from({ length: 20 }, (_, i) => run(`r${i}`, 'hell'));
    const players = new Map([['p1', { player: 'p1', runs: many }]]);
    const pageOf = (page: number) => boardRows(state({ search: 'aka', found: 'p1', page }), data({ players }), 10);
    expect([pageOf(0).pages, pageOf(0).per, pageOf(0).total]).toEqual([3, 9, 20]);
    expect(pageOf(0).rows.map((r) => r.act)).toEqual([{ kind: 'unfind' }, ...many.slice(0, 9).map((r) => ({ kind: 'run', id: r.id }))]);
    expect(pageOf(1).rows.map((r) => r.act)).toEqual([{ kind: 'unfind' }, ...many.slice(9, 18).map((r) => ({ kind: 'run', id: r.id }))]);
    expect(pageOf(2).rows.map((r) => r.act)).toEqual([{ kind: 'unfind' }, { kind: 'run', id: 'r18' }, { kind: 'run', id: 'r19' }]);
    expect([0, 1, 2].map((p) => pageLine(p, pageOf(p).per ?? 10, 20))).toEqual(['1-9 of 20', '10-18 of 20', '19-20 of 20']);
    const finds = new Map([['aka', { name: 'aka', players: Array.from({ length: 10 }, (_, i) => player(`Akara${i}`, 1)) }]]);
    const found = (page: number) => boardRows(state({ search: 'aka', page }), data({ finds }), 10);
    expect([found(0).pages, found(0).per, found(1).rows.map((r) => r.label)]).toEqual([2, 9, ['Find a player', 'Akara9']]);
  });
});

/** A summary as the index keeps it: `day` days into 2026, at `hour`. */
let n = 0;
function summary(player: string, name: string | null, over: Partial<Summary> & { day?: number } = {}): Summary {
  const { day = 300, ...rest } = over;
  const at = day * 86_400 + n;
  return { id: `r${String(++n).padStart(20, '0')}`, player, name, class: 'amazon', level: 50, time10: 6000, ended: at, received: at, board: 'hell', tier: 0, flags: 0, marks: 0, act: 0, build: '', merc: null, uv: 0, dp: 0, kp: 0, ...rest };
}

describe("the search's rules (any store's: the index's here)", () => {
  const names = (index: LeaderboardIndex, key: string, hc = false) => index.find(key, hc).players.map((p) => p.name);

  test('any case, a substring; the name, then those starting with it, then the rest; then runs, name by code point, id', () => {
    const index = new LeaderboardIndex();
    for (const [player, name, runs] of [
      ['p1', 'Xakara', 5],
      ['p2', 'Akarana', 1],
      ['p3', 'AKARA', 1],
      ['p4', 'akarab', 3],
      ['p5', 'Akarac', 3],
      ['p6', 'Kashya', 9],
      ['p8', 'Akaraz', 1],
      ['p7', 'Akaraz', 1],
    ] as const)
      for (let i = 0; i < runs; i++) index.add(summary(player, name));
    expect(names(index, 'akara')).toEqual(['AKARA', 'Akarac', 'akarab', 'Akarana', 'Akaraz', 'Akaraz', 'Xakara']);
    // Two players alike: by their ids.
    expect(index.find('akaraz', false).players.map((p) => p.player)).toEqual(['p7', 'p8']);
    expect(names(index, 'ash')).toEqual(['Kashya']);
  });

  test('at most 20', () => {
    const index = new LeaderboardIndex();
    for (let i = 0; i < 30; i++) index.add(summary(`p${i}`, `Rogue${String.fromCharCode(97 + i)}`));
    expect(index.find('rogue', false).players).toHaveLength(20);
  });

  test("one entry a player: her latest named run's name, her classes the most first, highest level, runs, latest run", () => {
    const index = new LeaderboardIndex();
    index.add(summary('p1', 'Old', { class: 'paladin', level: 60, day: 100 }));
    index.add(summary('p1', 'Newer', { class: 'sorceress', level: 40, day: 200 }));
    index.add(summary('p1', null, { class: 'sorceress', level: 45, day: 250 }));
    // A run sent later with an earlier end doesn't take the name back.
    index.add(summary('p1', 'Old', { class: 'paladin', day: 150 }));
    expect(names(index, 'old')).toEqual([]);
    const [p] = index.find('newer', false).players;
    expect(p).toMatchObject({ player: 'p1', name: 'Newer', classes: ['paladin', 'sorceress'], level: 60, runs: 4 });
    expect(p.last.slice(0, 10)).toBe('2026-09-08');
  });

  test('flagged runs left out; Softcore and Hardcore apart', () => {
    const index = new LeaderboardIndex();
    index.add(summary('p1', 'Charsi', { flags: 1 }));
    index.add(summary('p2', 'Gheed', { board: 'hc-hell' }));
    index.add(summary('p3', 'Gheedo'));
    expect(names(index, 'charsi')).toEqual([]);
    expect(names(index, 'gheed')).toEqual(['Gheedo']);
    expect(names(index, 'gheed', true)).toEqual(['Gheed']);
    // A player flagged in one run is still found by her others.
    index.add(summary('p1', 'Charsi'));
    expect(index.find('charsi', false).players.map((p) => p.runs)).toEqual([1]);
  });

  test('runs removed or rolled up: her entry made again from those left, gone with the last', () => {
    const index = new LeaderboardIndex();
    const old = summary('p1', 'Elzix', { day: 10, level: 90 });
    index.add(old, false);
    const later = summary('p1', 'Elzixx', { day: 20, level: 30 });
    index.add(later);
    expect(index.find('elzix', false).players).toMatchObject([{ name: 'Elzixx', level: 90, runs: 2 }]);
    index.remove([later.id]);
    expect(index.find('elzix', false).players).toMatchObject([{ name: 'Elzix', level: 90, runs: 1 }]);
    // Past ROLL_DAYS and not kept: rolled into its day, and its player found no more.
    index.rollUp(Date.UTC(2026, 0, 1) + (10 + ROLL_DAYS + 1) * 86_400_000);
    expect(index.find('elzix', false).players).toEqual([]);
  });

  test('a search reads the players, never their runs: 50,000 players with 20 runs each, well under 50 ms', () => {
    const index = new LeaderboardIndex();
    const word = (i: number) => i.toString(36).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]);
    for (let p = 0; p < 50_000; p++) for (let r = 0; r < 20; r++) index.add(summary(`p${p}`, `Hero-${word(p)}`, { class: r % 2 ? 'amazon' : 'druid' }), false);
    expect(index.size).toBe(1_000_000);
    index.find('hero', false);
    const at = performance.now();
    for (const key of ['hero', 'ab', 'zz', 'hero-bcd', 'nobody']) index.find(key, false);
    const each = (performance.now() - at) / 5;
    expect(each).toBeLessThan(50);
  }, 60_000);
});
