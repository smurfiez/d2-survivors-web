// HOR-3541 (docs/design/2026-10-26-hardcore.md "The Hardcore board"): Hardcore's boards shown, in the camp's book and on
// the website. The book opens on the camp's mode (Hardcore's own boards, and its ladder as a sixth tab); the ladder in
// D2's order, its dead in red with where they fell, its unranked heroes apart with why; the You tab's reasons a hero's
// runs don't rank; and the website's Softcore/Hardcore switch, its ladder's words and a player's page in both modes.
// The old service's side went with it (retired 19 Dec 2026).
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { LadderResponse, LadderRow, PlayerResponse } from '../src/leaderboard/api.ts';
import { LeaderboardScreen } from '../src/game/leaderboardScreen.ts';
import { NARROW, tabWidth, WIDE } from '../src/game/leaderboardArt.ts';
import { buildMarks } from '../src/game/leaderboardInspect.ts';
import { boardOf, boardRows, boardTitle, HC_TABS, HERO_WHY, LB_TABS, ladderPath, ladderRow, notRanked, ODD_LINE, runRow, tabsOf, tiersPath, type LbData, type LbState } from '../src/game/leaderboardView.ts';
import type { Save } from '../src/game/meta.ts';
import { boardKeyOf, fellWords, playerModes, readState, tabOf, tabsOf as siteTabs, writeState } from '../src/landing/lbShape.ts';
import { LB_TEXT } from '../src/landing/lbText.ts';

afterEach(() => vi.unstubAllGlobals());

const state = (over: Partial<LbState> = {}): LbState => ({ tab: 'terror', page: 0, tier: null, strip: null, cls: null, naming: false, ...over });
const data = (over: Partial<LbData> = {}): LbData => ({ boards: new Map(), tiers: null, offline: false, me: null, ladder: new Map(), ...over });
const day = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** A ladder as the service answers it: ranked by level and experience, the dead among them, the unranked apart. */
const LADDER: LadderResponse = {
  total: 3,
  rows: [
    { rank: 1, player: 'aaaaaaaaaaaaaaaa', name: 'Fallen', class: 'sorceress', level: 88, xp: 2_400_000_000, deep: 12, dead: { difficulty: 'hell', tier: 12, act: 2, at: day('2026-10-26T21:00:00Z'), by: 'Venom Lord' }, run: 'RRRRRRRRRRRRRRRRRRRRR1' },
    { rank: 2, player: 'bbbbbbbbbbbbbbbb', name: 'Living', class: 'barbarian', level: 80, xp: 1_500_000_000, deep: 4, run: 'RRRRRRRRRRRRRRRRRRRRR2' },
    { rank: 3, player: 'cccccccccccccccc', name: null, class: 'amazon', level: 12, xp: 90_000, deep: 0 },
  ],
  unranked: [{ rank: 0, player: 'dddddddddddddddd', name: 'Copied', class: 'paladin', level: 70, xp: 900_000_000, deep: 0, why: 'restored', run: 'RRRRRRRRRRRRRRRRRRRRR3' }],
};

describe("the camp's book opens on the camp's mode", () => {
  test("Hardcore's camp reads Hardcore's own boards and tiers, and has the ladder; Softcore's as it was", () => {
    expect(tabsOf(false)).toEqual(LB_TABS);
    expect(tabsOf(true)).toEqual(HC_TABS);
    // The boards are Terror's alone (HOR-5970); The Siege's left with HOR-8821.
    expect(LB_TABS).toEqual(['terror', 'find', 'you']);
    expect(HC_TABS).toEqual(['terror', 'ladder', 'find', 'you']);
    expect([boardOf(state({ tab: 'terror', tier: 7 })), boardOf(state({ tab: 'you' }))]).toEqual(['tier-7', null]);
    expect([boardOf(state({ tab: 'terror', tier: 7, hc: true })), boardOf(state({ tab: 'ladder', hc: true }))]).toEqual(['hc-tier-7', null]);
    expect([tiersPath(false), tiersPath(true), ladderPath({ living: false }), ladderPath({ living: true })]).toEqual(['/tiers', '/tiers?mode=hc', '/hc/ladder', '/hc/ladder?living=1']);
    // The row of classes (HOR-3520) picks the ladder's class too.
    expect([ladderPath({ living: false, cls: 'druid' }), ladderPath({ living: true, cls: 'druid' })]).toEqual(['/hc/ladder?class=druid', '/hc/ladder?living=1&class=druid']);
    // "Hardcore" in D2's red beside the board's name, its board's count read from Hardcore's board.
    const board = { board: 'hc-tier-7', total: 3, rows: [] };
    expect(boardTitle(state({ tab: 'terror', tier: 7, cls: 'amazon', hc: true }), data({ boards: new Map([['hc-tier-7?class=amazon', board]]) }))).toEqual({ title: 'Terror 7', line: '0 heroes', mode: 'Hardcore' });
    expect(boardTitle(state({ tab: 'terror', tier: 7, cls: 'amazon' }), data({ boards: new Map([['tier-7?class=amazon', { ...board, board: 'tier-7' }]]) }))).toEqual({ title: 'Terror 7', line: '0 heroes' });
    expect(boardTitle(state({ tab: 'ladder', hc: true }), data({ ladder: new Map([['all', LADDER]]) }))).toEqual({ title: 'By level', line: '3 heroes', mode: 'Hardcore' });
  });

  test("six tabs fit the window's table in both layouts, and five keep D2's own width", () => {
    for (const layout of [WIDE, NARROW]) {
      expect(tabWidth(layout, 5)).toBe(layout.tabs.width);
      expect(layout.table.left + 1 + 6 * tabWidth(layout, 6)).toBeLessThanOrEqual(layout.table.trough);
    }
  });

  test("opened in Hardcore's camp, it asks for Hardcore's boards, and the ladder's tab for the ladder", async () => {
    // The online boards (HOR-7091), the book's alone (HOR-7493: offline play has none).
    const asked: string[] = [];
    let save = { mode: 'hc' } as Save;
    const screen = new LeaderboardScreen(
      {
        save: () => save,
        writeSave: () => {},
        show: () => ({ redraw: () => {}, open: () => true, close: () => {} }),
        inspect: () => {},
        closed: () => {},
        online: {
          get: async <T,>(path: string) => {
            asked.push(path);
            return (path.includes('/hc/ladder') ? LADDER : { highest: 0, tiers: [] }) as T;
          },
          me: async () => null,
          name: () => null,
          rename: async () => {},
        },
      },
      { background: 'x', tab: ['a', 'b'] },
    );
    expect(screen.open()).toBe(true);
    // It opens on Terror's tab (HOR-5970): the tiers first.
    await vi.waitFor(() => expect(asked).toContain('/tiers?mode=hc'));
    // Softcore's camp, the same book: Softcore's boards.
    save = { mode: undefined } as unknown as Save;
    screen.open();
    await vi.waitFor(() => expect(asked).toContain('/tiers'));
    expect(asked.filter((u) => u.includes('/hc/'))).toEqual([]);
  });
});

describe("the Hardcore ladder: D2's by experience, the dead in red, the unranked apart", () => {
  test('its order is the service\'s, ranks kept; the dead in red with where she fell and to what on its hover', () => {
    const { rows, total } = boardRows(state({ tab: 'ladder', hc: true }), data({ ladder: new Map([['all', LADDER]]) }), 10);
    expect(total).toBe(4);
    expect(rows.map((r) => [r.run?.rank ?? null, r.label, r.run?.nameColor ?? r.labelColor])).toEqual([
      ['1', 'Fallen', 'red'],
      ['2', 'Living', 'white'],
      ['3', 'Amazon', 'white'],
      [null, 'Unranked heroes', 'grey'],
      ['', 'Copied', 'white'],
    ]);
    const [fallen, living, amazon, , copied] = rows;
    expect(fallen.run!.ladder).toEqual({ xp: '2,400,000,000', deep: '12' });
    expect(fallen.run!.date).not.toBe('');
    const fallenAt = new Date(day('2026-10-26T21:00:00Z') * 1000);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const fallenDay = `${fallenAt.getDate()} ${months[fallenAt.getMonth()]} ${fallenAt.getFullYear()}`;
    expect(fallen.hover.map((l) => l.text)).toEqual(['Dead', 'Fell in Terror 12, Act II', 'Slain by Venom Lord', fallenDay, 'Deepest: Terror 12']);
    expect(fallen.hover[0].color).toBe('red');
    expect(living.run!.date).toBe('');
    // A row opens her latest clear on the character screen; one with none opens nothing.
    expect([fallen.act, amazon.act]).toEqual([{ kind: 'run', id: 'RRRRRRRRRRRRRRRRRRRRR1' }, { kind: 'none' }]);
    expect(amazon.run!.ladder!.deep).toBe('-');
    // The unranked: no rank, marked, why on the hover in the hero's words.
    expect(copied.marked).toBe(true);
    expect(copied.hover.slice(0, 2).map((l) => l.text)).toEqual(['Not ranked', HERO_WHY.restored]);
  });

  test("a level past what her seen acts give (HOR-3706): ranked as she said it, D2's mark and why on the hover", () => {
    const odd = { ...LADDER.rows[1], odd: true as const };
    const row = ladderRow(odd, null);
    expect([row.run!.rank, row.run!.level, row.marked]).toEqual(['2', String(odd.level), true]);
    expect(row.hover.slice(0, 2)).toEqual([
      { text: 'Possibly odd', color: 'gold' },
      { text: ODD_LINE, color: 'gold' },
    ]);
    expect(ladderRow(LADDER.rows[1], null).marked).toBeUndefined();
  });

  test('online, a hero whose newer runs wait for their replay (HOR-7484): her proven level, and nothing said of the wait (HOR-7811)', () => {
    const checking = { ...LADDER.rows[1], checking: true as const };
    const row = ladderRow(checking, null);
    expect([row.run!.rank, row.run!.level, row.marked]).toEqual(['2', String(checking.level), undefined]);
    expect(row.hover).toEqual(ladderRow(LADDER.rows[1], null).hover);
    for (const lang of ['en', 'ko'] as const) expect(Object.keys(LB_TEXT[lang]).filter((k) => /checking/i.test(k))).toEqual([]);
  });

  test('the filter reads the living alone; loading and an unreachable service say so', () => {
    const living: LadderResponse = { ...LADDER, rows: LADDER.rows.slice(1).map((r, i) => ({ ...r, rank: i + 1 })), total: 2 };
    const both = data({ ladder: new Map([['all', LADDER], ['living', living]]) });
    expect(boardRows(state({ tab: 'ladder', hc: true, living: true }), both, 10).rows.map((r) => r.label).slice(0, 2)).toEqual(['Living', 'Amazon']);
    expect(boardRows(state({ tab: 'ladder', hc: true, living: true }), data(), 10).rows[0].label).toBe('Loading…');
    expect(boardRows(state({ tab: 'ladder', hc: true }), data({ offline: true }), 10).rows[0].act).toEqual({ kind: 'retry' });
    expect(boardRows(state({ tab: 'ladder', hc: true, living: true }), data({ ladder: new Map([['living', { total: 0, rows: [], unranked: [] }]]) }), 10).rows[0].label).toBe('No living hero yet');
  });

  test("a Hardcore board's unranked runs, and a run's not-ranked line in a hero's life's words or a climb's", () => {
    const run = { rank: 0, id: 'x', player: 'p', name: 'A', class: 'amazon' as const, level: 1, time: 60, endedAt: '2026-10-26T00:00:00Z', flags: [], continued: false, glow: false };
    const board = { board: 'hc-tier-2', total: 0, rows: [], unverified: [{ ...run, why: ['offline' as const] }] };
    const rows = boardRows(state({ tier: 2, hc: true }), data({ boards: new Map([['hc-tier-2', board]]) }), 10).rows;
    expect(rows[0].label).toBe('Unranked runs');
    expect(rows[1].hover.map((l) => l.text)).toEqual(['Not ranked', 'A run started without reaching the leaderboard']);
    // Softcore's as it was, `restored` too (a climb's reason there).
    expect(runRow({ ...run, why: ['restored'] }, null).hover[0].text).toBe('Not ranked on this tier');
    expect([notRanked(false), notRanked(true)]).toEqual(['Not ranked on this tier', 'Not ranked']);
    // Her character screen marks a Hardcore hero in red, first.
    expect(buildMarks({ flags: [], notes: [], mode: 'hc', unverified: ['edited'] }).map((m) => m.text)).toEqual(['Hardcore', 'Not ranked', "This hero's save was changed outside the game"]);
    expect(buildMarks({ flags: [], notes: [] }).map((m) => m.text)).toEqual([]);
  });
});

describe("the website's Softcore/Hardcore switch", () => {
  test('the mode in the query: Hardcore\'s boards, its ladder and its filter; the ladder never Softcore\'s', () => {
    expect(readState('?mode=hc&board=ladder&living=1')).toMatchObject({ mode: 'hc', tab: 'ladder', living: true });
    expect(readState('?board=ladder&living=1')).toMatchObject({ mode: 'sc', tab: 'terror', living: false });
    expect(readState('?mode=xx')).toMatchObject({ mode: 'sc' });
    for (const q of ['?mode=hc&board=ladder&living=1', '?mode=hc&board=tier-3', '?mode=hc', '?board=tier-1']) expect(writeState(readState(q))).toBe(q);
    // The filter is the ladder's alone.
    expect(writeState({ ...readState('?mode=hc&board=tier-4'), living: true })).toBe('?mode=hc&board=tier-4');
    expect(siteTabs('sc')).toEqual(['terror']);
    expect(siteTabs('hc')).toEqual(['terror', 'ladder']);
    expect([boardKeyOf('hell', 1), boardKeyOf('hell', 1, 'hc'), boardKeyOf('terror', 9, 'hc')]).toEqual(['hell', 'hc-hell', 'hc-tier-9']);
    expect([tabOf('hc-tier-9'), tabOf('hc-nightmare'), tabOf('tier-2')]).toEqual([
      { tab: 'terror', tier: 9 },
      { tab: 'nightmare', tier: null },
      { tab: 'terror', tier: 2 },
    ]);
  });

  test("a player's page in both modes, each hero marked, her best by its plain board", () => {
    const run = (board: string, cls: 'amazon' | 'sorceress', time: number, endedAt: string, name: string | null = null) => ({ rank: 0, id: `${board}${time}`, player: 'p', name, class: cls, level: 50, time, endedAt, flags: [], continued: false, glow: false, board });
    const sc: PlayerResponse = { player: 'p', runs: [run('hell', 'amazon', 2000, '2026-10-20T00:00:00Z', 'Old')] };
    const hc: PlayerResponse = { player: 'p', runs: [run('hc-hell', 'sorceress', 2100, '2026-10-26T00:00:00Z', 'New'), run('hc-hell', 'sorceress', 1900, '2026-10-25T00:00:00Z'), run('hc-tier-3', 'sorceress', 500, '2026-10-24T00:00:00Z')] };
    const page = playerModes(sc, hc);
    expect(page.groups.map((g) => [g.mode, g.cls, g.runs.length])).toEqual([
      ['sc', 'amazon', 1],
      ['hc', 'sorceress', 3],
    ]);
    expect([...page.groups[1].best.keys()].sort()).toEqual(['hell', 'tier-3']);
    expect(page.groups[1].best.get('hell')!.time).toBe(1900);
    expect([page.name, page.runs]).toEqual(['New', 4]);
    expect(playerModes(null, null)).toEqual({ groups: [], name: null, runs: 0 });
  });

  test('where a dead hero fell, in the page\'s words', () => {
    const t = (key: string, v?: string | number) => LB_TEXT.en[key].replace('{0}', String(v));
    const words = { difficulty: (d: string) => t(d), tier: (n: number) => t('terrorTier', n), act: (n: string) => t('act', n), cows: t('cows'), tristram: t('tristram'), fell: (p: string) => t('fellIn', p), slain: (b: string) => t('slainBy', b), laid: t('laidToRest') };
    const dead = (over: Partial<NonNullable<LadderRow['dead']>>) => ({ difficulty: 'hell' as const, act: 4, at: 0, ...over });
    expect(fellWords(dead({ by: 'Venom Lord' }), words)).toEqual({ place: 'Fell in Hell, Act IV', by: 'Slain by Venom Lord' });
    expect(fellWords(dead({ tier: 12, act: 1, side: 'cows' }), words)).toEqual({ place: 'Fell in Terror tier 12, The Moo Moo Farm', by: null });
    expect(fellWords(dead({ difficulty: 'nightmare', act: 1, side: 'tristram' }), words).place).toBe('Fell in Nightmare, Tristram');
    expect(fellWords(dead({ end: 'startOver' }), words)).toEqual({ place: 'Laid to rest by START OVER', by: null });
  });
});
