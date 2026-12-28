// PLAY OFFLINE calls no server (HOR-7493): an offline session played in Node (tools/harness/headless/offline.ts), every
// request its page makes recorded, fails on any but the game's own static files. Softcore and Hardcore: the main menu, the camp, a
// Forge try, the stash, SAVE AND EXIT and CONTINUE, a death (in Hardcore, for good). Before HOR-7493 the Softcore one
// made 6 calls to the old leaderboard's service (the Forge's), the Hardcore one 17 (her heroes, the Forge's, her check-ins, her death).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ownFile } from '../tools/harness/headless/ownFile.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const extracted = existsSync(`${root}public/d2/monsters.json`);

describe('which requests are the game\'s own', () => {
  const origin = 'http://localhost';
  const own = (href: string) => ownFile(new URL(href, origin), origin);
  test("its files are: D2's under d2/, its build, its switches, its changelog, its fonts and icons", () => {
    for (const href of ['/d2/manifest.json', '/d2/act1/town.png', '/next/d2/x.json', '/build.json', '/site.json', '/changelog.json', '/fonts/exocet.woff2', '/favicon.ico'])
      expect([href, own(href)]).toEqual([href, true]);
  });
  test('the old leaderboard, the online API, another host: not', () => {
    for (const href of ['/api/leaderboard/runs', '/api/leaderboard/hc/checkin', '/api/leaderboard/forge', '/api/online/me', '/v1/runs', 'https://example.com/d2/manifest.json', 'https://another-site.example/build.json'])
      expect([href, own(href)]).toEqual([href, false]);
  });
});

// What the session can't reach: the page's start (main.ts isn't booted in Node) and the game's own imports of the old
// leaderboard's modules, which may stay only for what sends nothing (a run's id) till they're deleted.
describe("the game's start and the Game keep no call of the old leaderboard's", () => {
  const source = (path: string) => readFileSync(`${root}${path}`, 'utf8');
  test('main.ts installs no queue of runs to send', () => {
    expect(source('src/main.ts')).not.toMatch(/installLeaderboardQueue|leaderboardSend|forgeSend/);
  });
  test("the game holds none of them (HOR-7529): no runs, checks, deaths, check-ins or Forge syncs to send", () => {
    for (const gone of ['src/game/leaderboardSend.ts', 'src/game/forgeSend.ts', 'desktop/leaderboard.ts']) expect([gone, existsSync(`${root}${gone}`)]).toEqual([gone, false]);
    const game = source('src/game/Game.ts');
    expect(game).not.toMatch(/leaderboardSend|forgeSend/);
    expect(game.match(/import \{([^}]*)\} from '\.\/hcLife\.ts'/)?.[1].split(',').map((n) => n.trim()).sort()).toEqual(['lifeAct', 'lifeCheckIn', 'lifeEnd']);
    // The life record's half alone: nothing in it reaches a network.
    expect(source('src/game/hcLife.ts')).not.toMatch(/fetch|sendBeacon|lbRequest|keepalive|\/hc\//);
  });
});

/** The session in a process of its own (it boots a whole page on the harness's globals), its report as JSON. */
function session(mode: 'softcore' | 'hardcore') {
  const run = spawnSync(process.execPath, ['tools/harness/headless/offline.ts', '--mode', mode, '--json'], { cwd: root, encoding: 'utf8', timeout: 15 * 60_000 });
  const line = run.stdout.trim().split('\n').pop() ?? '';
  expect(line.startsWith('{'), `${run.stderr}\n${run.stdout}`).toBe(true);
  return { code: run.status, ...JSON.parse(line) } as { code: number; steps: string[]; requests: number; foreign: { how: string; url: string }[] };
}

describe.skipIf(!extracted)('an offline session (needs public/d2)', () => {
  for (const mode of ['softcore', 'hardcore'] as const)
    test(`${mode}: every request is the game's own file, and the session played through to her death`, () => {
      const out = session(mode);
      expect(out.foreign).toEqual([]);
      expect(out.code).toBe(0);
      expect(out.requests).toBeGreaterThan(0);
      expect(out.steps.some((s) => /^a run: she fell/.test(s))).toBe(true);
      expect(out.steps.some((s) => /^CONTINUE/.test(s))).toBe(true);
    }, 16 * 60_000);
});
