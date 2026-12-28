// The main menu's NEWS (HOR-378): changelog.json read and split into the builds since the viewer's last visit and the
// older ones (two weeks back at most), the stone's lit state, and the seen build kept in localStorage, with storage
// that throws and a changelog that doesn't parse.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { readFragments } from '../tools/changelog.ts';
import { compareBuilds, dateLine, loadNews, markSeen, newsSince, openNews, parseChangelog, readSeen, type ChangelogEntry } from '../src/game/frontend/whatsNew.ts';
import { fileURLToPath } from 'node:url';

const CHANGELOG = [
  { build: '20261016.3', date: '2026-10-16', lines: [{ kind: 'fix', text: 'Third fix' }, { kind: 'new', text: 'Third new' }] },
  { build: '20261016.1', date: '2026-10-16', lines: [{ kind: 'new', text: 'Second new' }] },
  { build: '20261015.10', date: '2026-10-15', lines: [{ kind: 'fix', text: 'First fix' }] },
];

const respond = (body: string, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => JSON.parse(body) })));
const builds = (entries: ChangelogEntry[]) => entries.map((e) => e.build);

describe('news', () => {
  test('builds order by day, then by count as a number', () => {
    expect(compareBuilds('20261015.10', '20261015.9')).toBeGreaterThan(0);
    expect(compareBuilds('20261015.49', '20261016.1')).toBeLessThan(0);
    expect(compareBuilds('20261016.2', '20261016.2')).toBe(0);
  });

  test('a returning viewer: the builds since first, each with its new features before its fixes, then the older ones', () => {
    const news = newsSince(parseChangelog(CHANGELOG), '20261015.10')!;
    expect(builds(news.fresh)).toEqual(['20261016.3', '20261016.1']);
    expect(news.fresh[0].lines).toEqual([
      { kind: 'new', text: 'Third new' },
      { kind: 'fix', text: 'Third fix' },
    ]);
    expect(builds(news.older)).toEqual(['20261015.10']);
    expect(news).toMatchObject({ returning: true, latest: '20261016.3', unread: true });
  });

  test('a first visit counts the newest build as new, the rest as older', () => {
    const news = newsSince(parseChangelog(CHANGELOG), null)!;
    expect(news.returning).toBe(false);
    expect(builds(news.fresh)).toEqual(['20261016.3']);
    expect(builds(news.older)).toEqual(['20261016.1', '20261015.10']);
    expect(news.unread).toBe(true);
  });

  test('nothing since the last visit: the stone is plain, and the page still lists the builds', () => {
    for (const seen of ['20261016.3', '20261017.1']) {
      const news = newsSince(parseChangelog(CHANGELOG), seen)!;
      expect(news.fresh).toEqual([]);
      expect(builds(news.older)).toEqual(['20261016.3', '20261016.1', '20261015.10']);
      expect(news.unread).toBe(false);
    }
    expect(newsSince([], null)).toBeNull();
  });

  test('the page goes two weeks back from the newest build, across a month', () => {
    const entries = parseChangelog([
      { build: '20261103.1', lines: [{ kind: 'new', text: 'Newest' }] },
      { build: '20261020.2', lines: [{ kind: 'new', text: 'Exactly two weeks before' }] },
      { build: '20261019.9', lines: [{ kind: 'fix', text: 'A day too old' }] },
    ]);
    const news = newsSince(entries, '20261001.1')!;
    expect(builds(news.fresh)).toEqual(['20261103.1', '20261020.2']);
    expect(news.older).toEqual([]);
  });

  test('opening the page marks the newest build seen and puts the stone out', () => {
    const news = newsSince(parseChangelog(CHANGELOG), '20261015.10')!;
    openNews(news);
    expect(news.unread).toBe(false);
    expect(readSeen()).toBe('20261016.3');
    // What the page shows stays as it was read: the builds since stay first for the rest of the visit.
    expect(builds(news.fresh)).toEqual(['20261016.3', '20261016.1']);
    expect(newsSince(parseChangelog(CHANGELOG), readSeen())?.unread).toBe(false);
  });

  test("a build's date line", () => {
    expect(dateLine('20261016.5')).toBe('16 October · Build 20261016.5');
    expect(dateLine('20270101.12')).toBe('1 January · Build 20270101.12');
  });

  test('the seen build is kept per viewer and read back; anything unreadable counts as a first visit', () => {
    localStorage.clear();
    expect(readSeen()).toBeNull();
    markSeen('20261016.3');
    expect(readSeen()).toBe('20261016.3');
    localStorage.setItem('d2-survivors/whats-new/seen', 'garbage');
    expect(readSeen()).toBeNull();
  });

  test('storage that throws: a first visit each time, and marking seen is harmless', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(readSeen()).toBeNull();
    expect(() => markSeen('20261016.3')).not.toThrow();
    respond(JSON.stringify(CHANGELOG));
    const news = await loadNews();
    expect(news?.returning).toBe(false);
    expect(builds(news!.fresh)).toEqual(['20261016.3']);
    vi.unstubAllGlobals();
  });

  test('a malformed changelog shows nothing, and bad entries or lines are dropped', async () => {
    respond('{ not json');
    expect(await loadNews()).toBeNull();
    respond('{"build": "20261016.1"}');
    expect(await loadNews()).toBeNull();
    respond('[]', false);
    expect(await loadNews()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await loadNews()).toBeNull();
    const entries = parseChangelog([
      null,
      { build: 'dev', lines: [{ kind: 'new', text: 'No build number' }] },
      { build: '20261016.2', lines: 'not a list' },
      { build: '20261016.1', lines: [{ kind: 'tweak', text: 'Odd kind' }, { kind: 'fix', text: '  ' }, { kind: 'fix', text: ' Kept ' }, 7] },
      { build: '20261015.3', lines: [] },
    ]);
    expect(entries).toEqual([{ build: '20261016.1', lines: [{ kind: 'fix', text: 'Kept' }] }]);
  });

  test("the repo's changelog.json reads whole: every entry and line kept, newest first", () => {
    const json = JSON.parse(new TextDecoder().decode(readFileSync(fileURLToPath(new URL('../public/changelog.json', import.meta.url))))) as { build: string; lines: unknown[] }[];
    const entries = parseChangelog(json);
    expect(entries.map((e) => e.build)).toEqual(json.map((e) => e.build));
    expect(entries.flatMap((e) => e.lines).length).toBe(json.flatMap((e) => e.lines).length);
    // Every entry is a deployed build's: a ticket's lines wait in changes/ until the release folds them (HOR-512).
    expect(json.filter((e) => !/^\d{8}\.\d+$/.test(e.build)).map((e) => e.build), 'a ticket writes changes/<ticket>.json, not a changelog.json entry').toEqual([]);
  });

  test("the lines waiting in changes/ (HOR-512) read as the NEWS page's lines, each fragment named for its ticket", () => {
    const { fragments, problems } = readFragments();
    expect(problems).toEqual([]);
    for (const fragment of fragments) expect(parseChangelog([{ build: '20261017.1', lines: fragment.lines }])[0]?.lines.length, fragment.ticket).toBe(fragment.lines.length);
  });
});
