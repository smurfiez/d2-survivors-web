// Opening day's switches (HOR-7540; the online design, section 10; docs/release.md, "Opening day"): PLAY ONLINE's in the
// release build, read by deploy/deploy.sh as written; the build's simulation put into live's buckets before the site goes
// live; the boards' in site.json, which the website reads and every site.json the docs have the owner write keeps; and
// the camp's book, an online page's alone, which follows PLAY ONLINE; and, opened, the privacy and legal pages dated
// (HOR-7092).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseSite } from '../src/game/site.ts';
import { boardsOnline } from '../src/landing/lbSource.ts';

const read = (path: string) => readFileSync(path, 'utf8');

describe("PLAY ONLINE's switch", () => {
  test('one line deploy/deploy.sh reads as it is written', () => {
    const line = /^export const ONLINE_OPEN: boolean = (true|false);$/m;
    expect(read('src/game/online/opening.ts')).toMatch(line);
    for (const script of ['deploy/deploy.sh']) expect(read(script)).toContain("grep -Eq '^export const ONLINE_OPEN: boolean = true;' src/game/online/opening.ts");
  });

  test("a release refuses a rehearsal's VITE_ONLINE, and checks its build.json says what the switch says", () => {
    const deploy = read('deploy/deploy.sh');
    expect(deploy).toContain('VITE_ONLINE is set');
    expect(deploy).toContain(`dist/build.json's PLAY ONLINE isn't the switch's`);
    expect(read('vite.config.ts')).toContain('...(onlineLive && { online: true })');
  });

  test("the build's simulation goes into live's buckets after the tag and before the site goes live (HOR-7464)", () => {
    const deploy = read('deploy/deploy.sh');
    const tag = deploy.indexOf('node tools/build-id.ts --tag');
    const put = deploy.indexOf('node tools/replay/bundle.ts put live --id "$build"');
    const stage = deploy.indexOf('remote stage "$build"');
    const swap = deploy.indexOf('remote activate "$build"');
    expect(tag).toBeGreaterThan(0);
    expect(put).toBeGreaterThan(tag);
    expect(stage).toBeGreaterThan(put);
    expect(swap).toBeGreaterThan(stage);
  });

  test("opened, the privacy and legal pages carry the opening day's date, not HOR-7092's placeholder", () => {
    const placeholder = /\[OPENING DAY\]|\[개장일\]/;
    /** The pages still waiting for their date: none may, once the switch is on. */
    const undated = (open: boolean, pages: Record<string, string>) => (open ? Object.keys(pages).filter((page) => placeholder.test(pages[page])) : []);
    expect(undated(true, { 'privacy/index.html': 'Last updated: [OPENING DAY]', 'legal/index.html': '최종 수정: [개장일]' })).toEqual(['privacy/index.html', 'legal/index.html']);
    expect(undated(false, { 'privacy/index.html': 'Last updated: [OPENING DAY]' })).toEqual([]);
    const open = /^export const ONLINE_OPEN: boolean = true;$/m.test(read('src/game/online/opening.ts'));
    expect(undated(open, { 'privacy/index.html': read('privacy/index.html'), 'legal/index.html': read('legal/index.html') })).toEqual([]);
  });
});

describe("the boards' switch", () => {
  /** Every site.json the release doc has the owner write on the server, as JSON. */
  const written = () =>
    [...read('docs/release.md').matchAll(/echo '(\{[^']*\})' > \/home\/deploy\/d2survivors\.example\/site\.json/g)].map((m) => m[1].replaceAll('\\"', '"'));

  test("each reads the same in the game's reader and the website's boards", () => {
    const files = written();
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const text of files) {
      const raw = JSON.parse(text) as { hostedFiles: boolean; boards?: string };
      expect(typeof raw.hostedFiles).toBe('boolean');
      expect(parseSite(text).hostedFiles).toBe(raw.hostedFiles);
      expect(boardsOnline('', text)).toBe(raw.boards === 'online');
    }
  });

  test("no file has the hosted files on; one turns the boards online", () => {
    const files = written().map((text) => JSON.parse(text) as { hostedFiles: boolean; boards?: string });
    for (const file of files) expect(file.hostedFiles).toBe(false);
    expect(files).toContainEqual({ hostedFiles: false, boards: 'online' });
    // The release's own default is the old boards: the switch is the server's file, flipped on the day, never a build.
    expect(boardsOnline('', read('public/site.json'))).toBe(false);
  });
});

describe("the camp's book", () => {
  test("an online page's alone, so it opens with PLAY ONLINE: offline lays none, and it reads the online boards only", () => {
    const game = read('src/game/Game.ts');
    const open = game.slice(game.indexOf('private openLeaderboard()'));
    expect(open.slice(0, 400)).toContain('const online = onlineHere();');
    expect(open.slice(0, 400)).toContain('if (!camp || !online) return;');
    expect(open.slice(0, 1600)).toContain('online: onlineBook(online),');
    const screen = read('src/game/leaderboardScreen.ts');
    expect(screen).not.toMatch(/\bfetch\(|API_BASE|lbRequest|lbGet/);
  });
});
