// The online boards on the game's and the website's side (HOR-7091): the website's switch and where it reads, the
// camp's book's rows (proven clears alone, HOR-7811) and its You tab online with the account's PENDING clears, the book's reads through the online client, and the
// moderator's tool's calls. The server's side: online/test/boards.test.ts.
import { describe, expect, test } from 'vitest';
import type { BoardResponse, BoardRow } from '../src/leaderboard/api.ts';
import { boardRows, boardTitle, findRows, PENDING, tabsOf, youRows, type LbData, type LbState } from '../src/game/leaderboardView.ts';
import { playerClasses, playerModes, readState, tabsOf as pageTabs } from '../src/landing/lbShape.ts';
import { onlineBook } from '../src/game/online/book.ts';
import { OnlineClient, type Answer, type Method } from '../src/game/online/api.ts';
import { boardsOnline, readBoardsSource, sourceOf } from '../src/landing/lbSource.ts';
import { playerOf } from '../online/src/player.ts';
import { boardResetText, callFor, readArgs, readSet, repairText } from '../tools/online-mod.ts';

const row = (id: string, extra: Partial<BoardRow> = {}): BoardRow => ({ rank: 1, id, player: 'p1', name: 'Akara', class: 'sorceress', level: 80, time: 120, endedAt: '2026-11-08T12:00:00.000Z', flags: [], continued: true, glow: false, ...extra });
const state = (extra: Partial<LbState> = {}): LbState => ({ tab: 'terror', page: 0, tier: 3, strip: null, cls: null, naming: false, ...extra });
const data = (board: BoardResponse): LbData => ({ boards: new Map([['tier-3', board]]), tiers: { highest: 3, tiers: [] }, offline: false, me: null });

describe("the website's switch", () => {
  test('the old boards by default; the online ones by the query or the site file', () => {
    expect(boardsOnline('', null)).toBe(false);
    expect(boardsOnline('', '{ "hostedFiles": true }')).toBe(false);
    expect(boardsOnline('', '{ "hostedFiles": true, "boards": "online" }')).toBe(true);
    expect(boardsOnline('', 'not json')).toBe(false);
    expect(boardsOnline('?boards=online', null)).toBe(true);
    expect(boardsOnline('?boards=old', '{ "boards": "online" }')).toBe(false);
  });

  test("reads the old leaderboard's API, or the online server's /v1/lb", async () => {
    expect(sourceOf(false)).toEqual({ base: '/api/leaderboard', online: false });
    expect(sourceOf(true, 'https://api-staging.d2survivors.example')).toEqual({ base: 'https://api-staging.d2survivors.example/v1/lb', online: true });
    expect(sourceOf(true, null)).toEqual({ base: 'https://api.d2survivors.example/v1/lb', online: true });
    const site = (text: string | null) => (async () => (text === null ? new Response('', { status: 404 }) : new Response(text))) as unknown as typeof fetch;
    expect((await readBoardsSource('', site('{"boards":"online"}'))).online).toBe(true);
    expect((await readBoardsSource('', site(null))).online).toBe(false);
    expect((await readBoardsSource('?boards=old', site('{"boards":"online"}'))).online).toBe(false);
  });

  test('asks the switch at the site root, never beside the leaderboards page (20 Nov: /leaderboards/site.json 404 kept the old boards)', async () => {
    const asked: string[] = [];
    const get = (async (url: string) => (asked.push(String(url)), new Response('{"boards":"online"}'))) as unknown as typeof fetch;
    expect((await readBoardsSource('', get)).online).toBe(true);
    expect(asked).toEqual(['/site.json']);
  });
});

describe("the camp's book online", () => {
  test("a board shows its proven clears alone: the runs being checked aren't shown, nor counted (HOR-7811)", () => {
    const board: BoardResponse = { board: 'tier-3', total: 1, rows: [row('r1')], checking: [row('r2', { rank: 0, checking: true, time: 90 })] };
    const { rows, total } = boardRows(state(), data(board), 10);
    expect(total).toBe(1);
    expect(rows.map((r) => [r.label, r.run?.rank])).toEqual([['Akara', '1']]);
    expect(rows[0].hover).toEqual([]);
    // Her own run being checked too: the board is the same for her (`me` is p1).
    expect(boardRows(state(), { ...data(board), me: 'p1' }, 10).rows.map((r) => r.run?.rank)).toEqual(['1']);
    // Nothing but runs being checked: no runs yet.
    expect(boardRows(state(), data({ board: 'tier-3', total: 0, rows: [], checking: [row('r2', { checking: true })] }), 10).rows.map((r) => r.label)).toEqual(['No runs yet']);
  });

  test('a player found shows her proven runs alone (HOR-7811)', () => {
    const runs = [{ ...row('r1'), board: 'tier-3' }, { ...row('r2', { checking: true }), board: 'tier-4' }];
    const found = findRows(state({ tab: 'find', search: 'aka', found: 'p1' }), { ...data({ board: 'tier-3', total: 0, rows: [] }), players: new Map([['p1', { player: 'p1', runs }]]) }, 10);
    expect(found.rows.filter((r) => r.run).map((r) => r.act)).toEqual([{ kind: 'run', id: 'r1' }]);
    // The website's player page the same.
    expect(playerClasses({ player: 'p1', runs }).flatMap((g) => g.runs.map((r) => r.id))).toEqual(['r1']);
    expect(playerModes({ player: 'p1', runs }, null).runs).toBe(1);
  });

  test('its You tab names the account, then its clears not proven yet, newest first: tier, class and PENDING, no rank', () => {
    expect(youRows({ name: 'Akara' }).map((r) => r.act.kind)).toEqual(['name']);
    const pending = [
      { ...row('r3', { checking: true, time: 271 }), board: 'tier-12' },
      { ...row('r2'), board: 'tier-11' },
      { ...row('r1', { checking: true, class: 'barbarian', time: 95 }), board: 'hc-tier-2' },
    ];
    const rows = youRows({ name: 'Akara', pending });
    expect(rows.map((r) => [r.label, r.line?.text, r.act])).toEqual([
      ['Your name', 'Akara', { kind: 'name' }],
      ['Terror 12 · Sorceress', PENDING, { kind: 'run', id: 'r3' }],
      ['Terror 2 · Barbarian', PENDING, { kind: 'run', id: 'r1' }],
    ]);
    expect(rows.every((r) => r.run === null)).toBe(true);
    expect(PENDING).toBe('Pending');
    // No more than the window's rows.
    expect(youRows({ name: 'Akara', pending }, 2)).toHaveLength(2);
  });

  test("reads the online boards through the page's client; its rows gold by the account's public id; renamed by the server", async () => {
    const asked: [Method, string, unknown][] = [];
    const client = new OnlineClient({
      async call(method: Method, path: string, body?: unknown): Promise<Answer> {
        asked.push([method, path, body]);
        if (path === '/v1/me/name') return { status: 200, body: { account: { id: 'aX', name: (body as { name: string }).name, created: 1, state: 'active', claimed: false } } };
        if (path.startsWith('/v1/lb/boards/')) return { status: 200, body: { board: 'tier-3', total: 0, rows: [] } };
        return { status: 503, body: {} };
      },
    });
    const page = { account: { id: 'aX', name: 'Akara', created: 1, state: 'active' as const, claimed: false }, client };
    const book = onlineBook(page);
    expect(await book.get('/boards/tier-3?class=sorceress')).toEqual({ board: 'tier-3', total: 0, rows: [] });
    expect(await book.get('/tiers')).toBeNull();
    expect(asked.slice(0, 2).map(([m, p]) => [m, p])).toEqual([
      ['GET', '/v1/lb/boards/tier-3?class=sorceress'],
      ['GET', '/v1/lb/tiers'],
    ]);
    expect(await book.me()).toBe(await playerOf('aX'));
    expect(await book.me()).toMatch(/^[0-9a-f]{16}$/);
    expect(book.name()).toBe('Akara');
    await book.rename('Kashya');
    expect(book.name()).toBe('Kashya');
    expect(asked.at(-1)).toEqual(['POST', '/v1/me/name', { name: 'Kashya' }]);
  });
});

describe("the moderator's tool", () => {
  test('each command its call; a change carries its reason and who made it', () => {
    expect(readArgs(['ban', 'aXYZ', '--reason', 'bot', '--env', 'live'])).toEqual({ command: 'ban', target: 'aXYZ', value: null, options: { reason: 'bot', env: 'live' } });
    expect(callFor('log', null, {}, 'owner')).toEqual({ method: 'GET', path: '/log?limit=50' });
    // HOR-9128's repair: a dry run unless --apply (online/test/playersBack.test.ts sends these bodies).
    expect(callFor('players-back', null, { reason: 'HOR-9128' }, 'owner')).toEqual({ method: 'POST', path: '/players-back', body: { actor: 'owner', reason: 'HOR-9128', apply: false } });
    expect(callFor('players-back', null, { reason: 'HOR-9128', apply: true }, 'owner')).toEqual({ method: 'POST', path: '/players-back', body: { actor: 'owner', reason: 'HOR-9128', apply: true } });
    expect(callFor('look', null, { name: 'Akara Two' }, 'owner')).toEqual({ method: 'GET', path: '/account?name=Akara%20Two' });
    // HOR-8460: a run as its account object holds it, its account and mode from its facts unless named.
    expect(callFor('run', 'rBoardRowRun00001', {}, 'owner')).toEqual({ method: 'GET', path: '/run?run=rBoardRowRun00001' });
    expect(callFor('run', 'rBoardRowRun00001', { account: 'aBC123456789', mode: 'hardcore' }, 'owner')).toEqual({ method: 'GET', path: '/run?run=rBoardRowRun00001&account=aBC123456789&mode=hardcore' });
    expect(callFor('run', null, {}, 'owner')).toBeNull();
    expect(callFor('hide-run', 'rAAAA', { reason: 'dupe' }, 'owner')).toEqual({ method: 'POST', path: '/run/hide', body: { actor: 'owner', reason: 'dupe', run: 'rAAAA' } });
    expect(callFor('unban', 'aXYZ', { reason: 'appeal' }, 'owner')).toEqual({ method: 'POST', path: '/account/unban', body: { actor: 'owner', reason: 'appeal', account: 'aXYZ' } });
    expect(callFor('waves', null, {}, 'owner')).toEqual({ method: 'GET', path: '/waves' });
    expect(callFor('waves', null, { apply: true, reason: 'weekly' }, 'owner')).toEqual({ method: 'POST', path: '/waves/apply', body: { actor: 'owner', reason: 'weekly' } });
    expect(callFor('ban', null, { reason: 'x' }, 'owner')).toBeNull();
    // A name reset (HOR-7092): the account's, with its reason.
    expect(callFor('reset-name', 'aXYZ', { reason: 'slur' }, 'owner')).toEqual({ method: 'POST', path: '/account/reset-name', body: { actor: 'owner', reason: 'slur', account: 'aXYZ' } });
    expect(callFor('reset-name', null, { reason: 'slur' }, 'owner')).toBeNull();
    expect(callFor('drop-table', 'x', {}, 'owner')).toBeNull();
    // The boards started over past a tier (the owner's 17 Nov): a dry run unless --apply, the tier a whole number.
    expect(callFor('board-reset', null, { above: '100', reason: 'T100' }, 'owner')).toEqual({ method: 'POST', path: '/board-reset', body: { actor: 'owner', reason: 'T100', above: 100, apply: false } });
    expect(callFor('board-reset', null, { above: '100', reason: 'T100', apply: true }, 'owner')).toEqual({ method: 'POST', path: '/board-reset', body: { actor: 'owner', reason: 'T100', above: 100, apply: true } });
    expect(callFor('board-reset', null, { above: 'x', reason: 'T100' }, 'owner')).toBeNull();
    expect(callFor('board-reset', null, { reason: 'T100' }, 'owner')).toBeNull();
    const text = boardResetText('board-reset', { apply: false, above: 100, at: Date.UTC(2026, 10, 18, 9), runs: { total: 3, byMode: { softcore: { '201-300': 1, '101-150': 2 } }, byProof: { proven: 3 } }, heroes: [{ player: 'p1', class: 'paladin', life: 1, deep: 250, run: 'rB', toDeep: 100, toRun: 'rA' }] })!;
    expect(text.split('\n')).toEqual([
      'Dry run (nothing changed; --apply to do it): the boards past tier 100, as of 2026-11-18 09:00 UTC.',
      '3 clears to archive and take off the boards:',
      '  softcore:',
      '    tiers 101-150: 2',
      '    tiers 201-300: 1',
      '  by proof: proven 3',
      "1 Hardcore heroes whose deepest tier moves:",
      '  p1 paladin (life 1): 250 -> 100, latest clear rB -> rA',
      `BOARD RESET {"apply":false,"undone":false,"at":${Date.UTC(2026, 10, 18, 9)},"above":100,"runs":3,"heroes":1}`,
    ]);
    expect(boardResetText('log', {})).toBeNull();
    // Undone (the rollback): the reset at its time, a whole number of ms.
    expect(callFor('board-reset', null, { undo: '1794967200000', reason: 'rolled back' }, 'owner')).toEqual({ method: 'POST', path: '/board-reset', body: { actor: 'owner', reason: 'rolled back', undo: 1794967200000 } });
    expect(callFor('board-reset', null, { undo: 'x', reason: 'rolled back' }, 'owner')).toBeNull();
    expect(boardResetText('board-reset', { undone: true, at: Date.UTC(2026, 10, 18, 9), above: 100, runs: 3, heroes: 1 })!.split('\n')).toEqual([
      "Undone: the reset of 2026-11-18 09:00 UTC past tier 100: 3 clears back on the boards, 1 Hardcore heroes' deepest given back.",
      `BOARD RESET {"apply":false,"undone":true,"at":${Date.UTC(2026, 10, 18, 9)},"above":100,"runs":3,"heroes":1}`,
    ]);
    // The Siege's board on its own (HOR-8155): past a tier, or the whole board without one.
    expect(readArgs(['board-reset', '--siege', '--reason', 'curve']).options).toEqual({ siege: true, reason: 'curve' });
    expect(callFor('board-reset', null, { siege: true, reason: 'curve' }, 'owner')).toEqual({ method: 'POST', path: '/board-reset', body: { actor: 'owner', reason: 'curve', board: 'siege', above: 0, apply: false } });
    expect(callFor('board-reset', null, { siege: true, above: '300', reason: 'curve', apply: true }, 'owner')).toEqual({ method: 'POST', path: '/board-reset', body: { actor: 'owner', reason: 'curve', board: 'siege', above: 300, apply: true } });
    expect(callFor('board-reset', null, { siege: true, above: '-1', reason: 'curve' }, 'owner')).toBeNull();
    expect(boardResetText('board-reset', { board: 'siege', apply: true, above: 0, at: Date.UTC(2026, 10, 18, 9), runs: { total: 2, byMode: { softcore: 2 }, byProof: { proven: 1, refused: 1 } } })!.split('\n')).toEqual([
      "Done: The Siege's board, all of it, as of 2026-11-18 09:00 UTC.",
      '2 runs archived and taken off its board:',
      '  softcore: 2',
      '  by proof: proven 1, refused 1',
    ]);
    // The cap on players online at once (HOR-7092): the count, and the cap set or back to the default.
    expect(callFor('players', null, {}, 'owner')).toEqual({ method: 'GET', path: '/players' });
    // Runs proven and refused by the page's engine family, a day at a time (HOR-8091): the last 7 days, or --days.
    expect(callFor('engines', null, {}, 'owner')).toEqual({ method: 'GET', path: '/engines?days=7' });
    expect(callFor('engines', null, { days: '1' }, 'owner')).toEqual({ method: 'GET', path: '/engines?days=1' });
    expect(callFor('players-most', '200', { reason: 'staging check' }, 'owner')).toEqual({ method: 'POST', path: '/players-most', body: { actor: 'owner', reason: 'staging check', most: 200 } });
    expect(callFor('players-most', 'default', { reason: 'done' }, 'owner')).toEqual({ method: 'POST', path: '/players-most', body: { actor: 'owner', reason: 'done', most: null } });
    expect(callFor('players-most', 'lots', { reason: 'x' }, 'owner')).toBeNull();
    expect(callFor('players-most', null, { reason: 'x' }, 'owner')).toBeNull();
    // The replays' dials (HOR-7090): the day's use, a dial set or back to its setting.
    expect(readArgs(['replays', 'container-seconds', '200000', '--reason', 'launch week'])).toMatchObject({ command: 'replays', target: 'container-seconds', value: '200000' });
    expect(callFor('replays', null, {}, 'owner')).toEqual({ method: 'GET', path: '/replays' });
    expect(callFor('replays', 'sample-new', { reason: 'r' }, 'owner', '0.004')).toEqual({ method: 'POST', path: '/replays', body: { actor: 'owner', reason: 'r', dial: 'sample-new', value: 0.004 } });
    expect(callFor('replays', 'hero-acts', { reason: 'r' }, 'owner', 'default')).toEqual({ method: 'POST', path: '/replays', body: { actor: 'owner', reason: 'r', dial: 'hero-acts', value: null } });
    // Online play shut and its line (HOR-7092, the owner's decision 3).
    expect(callFor('shut', null, { reason: 'deploy' }, 'owner')).toEqual({ method: 'POST', path: '/shut', body: { actor: 'owner', reason: 'deploy', shut: true } });
    expect(callFor('open', null, { reason: 'back' }, 'owner')).toEqual({ method: 'POST', path: '/shut', body: { actor: 'owner', reason: 'back', shut: false } });
    expect(callFor('shut-line', null, { en: 'Back soon', ko: '곧 돌아옵니다' }, 'owner')).toEqual({ method: 'POST', path: '/shut-line', body: { actor: 'owner', reason: 'set', line: { en: 'Back soon', ko: '곧 돌아옵니다' } } });
    expect(callFor('shut-line', 'clear', {}, 'owner')).toEqual({ method: 'POST', path: '/shut-line', body: { actor: 'owner', reason: 'cleared', line: null } });
    expect(callFor('shut-line', null, {}, 'owner')).toEqual({ method: 'GET', path: '/shut' });
    expect(callFor('shut-line', null, { en: 'English only' }, 'owner')).toBeNull();
    expect(callFor('replays', 'hero-acts', { reason: 'r' }, 'owner')).toBeNull();
    expect(callFor('replays', 'hero-acts', { reason: 'r' }, 'owner', 'many')).toBeNull();
    // The accounts the replays flagged, and a moderator's way out of a replay that can't run (HOR-7464, HOR-7468).
    expect(callFor('flagged', null, {}, 'owner')).toEqual({ method: 'GET', path: '/flagged?limit=50' });
    expect(callFor('flagged', null, { days: '7', limit: '20' }, 'owner')).toEqual({ method: 'GET', path: '/flagged?limit=20&days=7' });
    expect(callFor('replay-again', 'aXYZ', { reason: 'mended' }, 'owner')).toEqual({ method: 'POST', path: '/replay-again', body: { actor: 'owner', reason: 'mended', account: 'aXYZ' } });
    expect(callFor('settle-run', 'rAAAA', { reason: 'honest' }, 'owner')).toEqual({ method: 'POST', path: '/run/settle', body: { actor: 'owner', reason: 'honest', run: 'rAAAA' } });
    // Past a refused or unproven run in her chain only when told to (HOR-7772): --past-refused takes no value.
    expect(callFor('settle-run', 'rAAAA', readArgs(['settle-run', 'rAAAA', '--past-refused', '--reason', 'honest']).options, 'owner')).toEqual({ method: 'POST', path: '/run/settle', body: { actor: 'owner', reason: 'honest', run: 'rAAAA', pastChain: true } });
    // A run no replay plays only when told to (round 5b): --unplayable takes no value either.
    expect(callFor('settle-run', 'rAAAA', readArgs(['settle-run', 'rAAAA', '--unplayable', '--reason', 'its claims looked at']).options, 'owner')).toEqual({ method: 'POST', path: '/run/settle', body: { actor: 'owner', reason: 'its claims looked at', run: 'rAAAA', unplayable: true } });
    expect(callFor('held', null, {}, 'owner')).toEqual({ method: 'GET', path: '/held' });
    expect(callFor('backups', 'aB', {}, 'owner')).toEqual({ method: 'GET', path: '/backups?id=aB' });
    expect(callFor('restore-save', 'aB', { from: '2026-11-12', reason: 'bug' }, 'owner', 'hardcore')).toEqual({ method: 'POST', path: '/account/restore-save', body: { actor: 'owner', reason: 'bug', account: 'aB', mode: 'hardcore', from: '2026-11-12', apply: false } });
    expect(callFor('restore-save', 'aB', { from: '2026-11-12', reason: 'bug', apply: true }, 'owner', 'softcore')?.body).toMatchObject({ apply: true, mode: 'softcore' });
    expect(callFor('restore-save', 'aB', { reason: 'bug' }, 'owner', 'softcore')).toBeNull();
    expect(callFor('drop-held-run', 'rAAAA', { reason: 'wrong' }, 'owner')).toEqual({ method: 'POST', path: '/run/drop-held', body: { actor: 'owner', reason: 'wrong', run: 'rAAAA' } });
    expect(callFor('replay-run', 'rAAAA', { reason: 'fixed', account: 'aB', mode: 'hardcore' }, 'owner')).toEqual({ method: 'POST', path: '/run/replay-again', body: { actor: 'owner', reason: 'fixed', run: 'rAAAA', account: 'aB', mode: 'hardcore' } });
    // A locked Hardcore hero freed (HOR-8446): a run's command, found by its account and mode.
    expect(callFor('free-locked', 'rAAAA', { reason: 'tail lost', account: 'aB', mode: 'hardcore' }, 'owner')).toEqual({ method: 'POST', path: '/run/free-locked', body: { actor: 'owner', reason: 'tail lost', run: 'rAAAA', account: 'aB', mode: 'hardcore' } });
    expect(callFor('replays', 'silent-ends', { reason: 'r' }, 'owner', '5')).toEqual({ method: 'POST', path: '/replays', body: { actor: 'owner', reason: 'r', dial: 'silent-ends', value: 5 } });
  });

  test("asks for a moderator's repairs with no deploy (online/src/repair.ts): a run's state, its fields, one hero", () => {
    expect(callFor('run-state', 'rAAAA', { account: 'aB', mode: 'hardcore' }, 'owner')).toEqual({ method: 'GET', path: '/run/state?run=rAAAA&account=aB&mode=hardcore' });
    expect(callFor('run-state', null, {}, 'owner')).toBeNull();
    // repair-run: a dry run unless --apply, the fields as written.
    expect(readArgs(['repair-run', 'rAAAA', '--account', 'aB', '--mode', 'hardcore', '--set', 'locked=0,replay=alive', '--reason', 'PC died']).options.set).toBe('locked=0,replay=alive');
    expect(callFor('repair-run', 'rAAAA', { account: 'aB', mode: 'hardcore', set: 'locked=0,replay=alive', reason: 'PC died' }, 'owner')).toEqual({
      method: 'POST',
      path: '/run/repair',
      body: { actor: 'owner', reason: 'PC died', run: 'rAAAA', account: 'aB', mode: 'hardcore', set: { locked: '0', replay: 'alive' }, apply: false },
    });
    expect(callFor('repair-run', 'rAAAA', { set: 'locked=0,replay=alive', reason: 'r', apply: true }, 'owner')?.body).toMatchObject({ apply: true });
    expect(callFor('repair-run', 'rAAAA', { reason: 'r' }, 'owner')).toBeNull();
    expect(readSet('locked=0, replay=alive')).toEqual({ locked: '0', replay: 'alive' });
    expect(readSet('locked')).toBeNull();
    expect(readSet('locked=0,locked=1')).toBeNull();
    // restore-hero: one class's hero, a dry run unless --apply; her items elsewhere left there only when told.
    expect(readArgs(['restore-hero', 'aB', 'softcore', '--hero', 'sorceress', '--from', '2026-11-27', '--leave-elsewhere']).options['leave-elsewhere']).toBe(true);
    expect(callFor('restore-hero', 'aB', { hero: 'sorceress', from: '2026-11-27', reason: 'bug' }, 'owner', 'softcore')).toEqual({
      method: 'POST',
      path: '/account/restore-hero',
      body: { actor: 'owner', reason: 'bug', account: 'aB', mode: 'softcore', hero: 'sorceress', from: '2026-11-27', apply: false, leaveElsewhere: false },
    });
    expect(callFor('restore-hero', 'aB', { from: '2026-11-27', reason: 'bug' }, 'owner', 'softcore')).toBeNull();
    expect(callFor('restore-hero', 'aB', { hero: 'sorceress', from: '2026-11-27', reason: 'bug' }, 'owner', 'hc')).toBeNull();
    // restore-records (HOR-8934): HOR-8921's lost places, a dry run unless --apply; --take-back takes them back.
    expect(callFor('restore-records', 'aB', { reason: 'HOR-8921' }, 'owner', 'softcore')).toEqual({
      method: 'POST',
      path: '/account/restore-records',
      body: { actor: 'owner', reason: 'HOR-8921', account: 'aB', mode: 'softcore', apply: false, undo: false },
    });
    const takeBack = readArgs(['restore-records', 'aB', 'softcore', '--take-back', '--apply']);
    expect(takeBack.options).toMatchObject({ 'take-back': true, apply: true });
    expect(callFor('restore-records', 'aB', { ...takeBack.options, reason: 'r' }, 'owner', 'softcore')?.body).toMatchObject({ apply: true, undo: true });
    expect(callFor('restore-records', 'aB', { reason: 'r' }, 'owner', 'hc')).toBeNull();
    // Their answers as lines to read.
    expect(repairText('repair-run', { run: 'rAAAA', cls: 'sorceress', applied: false, from: { locked: 1, replay: 'waiting' }, to: { locked: 0, replay: 'alive' } })).toBe(
      'Dry run (nothing changed; --apply to do it): run rAAAA (sorceress)\n  locked: 1 -> 0\n  replay: waiting -> alive',
    );
    const hero = repairText('restore-hero', { hero: 'sorceress', applied: false, from: { day: '2026-11-27' }, level: { now: 1, backup: 88 }, gear: { now: {}, backup: { weapon: 'The Oculus' } }, items: { now: 1, backup: 12, lost: [{ id: 'x1', name: 'Short Sword' }], back: [], elsewhere: [] }, changed: ['heroes'], shared: { gold: 5 }, others: ['necromancer'], blockers: [{ error: 'run_open', message: 'A run is under way.' }] })!;
    expect(hero).toContain('level: 1 -> 88');
    expect(hero).toContain('weapon: - -> The Oculus');
    expect(hero).toContain('lost (on her now, nowhere in the backup) (1): Short Sword x1');
    expect(hero).toContain('run_open: A run is under way.');
    expect(repairText('restore-save', {})).toBeNull();
  });
});

describe("The Siege has no board (HOR-8821, the owner's 30 Nov: boards for the Terror tiers and Hardcore's ladder alone)", () => {
  test("the camp's book has no Siege tab in either camp, and a found player's page and the You tab are her Terror clears alone", () => {
    expect(tabsOf(false)).toEqual(['terror', 'find', 'you']);
    expect(tabsOf(true)).toEqual(['terror', 'ladder', 'find', 'you']);
    // A server that still sends runs of The Siege (its board's dial on): the book shows none of them.
    const siege = { rank: 0, id: 's1', player: 'p1', name: 'Akara', class: 'sorceress' as const, tier: 87, kills: 1204, time: 1930, level: 82, endedAt: '2026-11-18T12:00:00.000Z' };
    const runs = [{ ...row('t1', { endedAt: '2026-11-18T10:00:00.000Z' }), board: 'tier-3' }];
    const players = new Map([['p1', { player: 'p1', runs, siege: [siege, { ...siege, id: 's2', checking: true as const }] }]]);
    const found = state({ tab: 'find', search: 'aka', found: 'p1' });
    const view = findRows(found, { ...data({ board: 'tier-3', total: 0, rows: [] }), players }, 10);
    expect(view.rows.map((r) => [r.label, r.hover[0]?.text])).toEqual([
      ['Back to the players found', undefined],
      ['Akara', 'Terror 3'],
    ]);
    expect(boardTitle(found, { ...data({ board: 'tier-3', total: 0, rows: [] }), players })).toMatchObject({ title: 'Akara', line: '1 run' });
    const you = youRows({ name: 'Akara', pending: [{ ...row('t2', { checking: true, endedAt: '2026-11-18T13:00:00.000Z' }), board: 'tier-9' }] });
    expect(you.map((r) => [r.label, r.line?.text])).toEqual([
      ['Your name', 'Akara'],
      ['Terror 9 · Sorceress', PENDING],
    ]);
  });

  test("the website's leaderboards page has no Siege tab, an old link to it opens Terror's, and a player's page is her clears alone", () => {
    expect(pageTabs('sc')).toEqual(['terror']);
    expect(pageTabs('hc')).toEqual(['terror', 'ladder']);
    expect(readState('?board=siege&mode=hc&class=paladin')).toMatchObject({ tab: 'terror', mode: 'hc', cls: 'paladin' });
    const siege = { rank: 0, id: 's2', player: 'p1', name: 'Akara', class: 'paladin' as const, tier: 87, kills: 1204, time: 1930, level: 90, endedAt: '2026-11-18T12:00:00.000Z' };
    const groups = playerClasses({ player: 'p1', runs: [{ ...row('t1'), board: 'tier-3' }], siege: [siege] });
    expect(groups.map((g) => [g.cls, g.runs.map((r) => r.id), g.level])).toEqual([['sorceress', ['t1'], 80]]);
    expect(playerModes({ player: 'p1', runs: [], siege: [siege] }, null)).toMatchObject({ runs: 0, groups: [] });
  });
});
