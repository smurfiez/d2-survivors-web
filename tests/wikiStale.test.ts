// The wiki's release gate (HOR-3882): which written pages are stale (tools/wiki/stale.ts), the commit hook's question
// (tools/wiki/ask.ts, HOR-4598), and what changed since the last release (src/wiki/snapshot.ts).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { CLASS_NOTES } from '../src/wiki/pages/classes/index.ts';
import { WRITTEN } from '../src/wiki/pages/index.ts';
import * as skillsPage from '../src/wiki/pages/skills.ts';
import * as terrorPage from '../src/wiki/pages/terror.ts';
import { wikiData } from '../src/wiki/data.ts';
import { changesSince, snapshotOf } from '../src/wiki/snapshot.ts';
import { formatWikiAsk, wikiAsk } from '../tools/wiki/ask.ts';
import { pageFiles, readChecked } from '../tools/wiki/stale.ts';

describe('the stale check', () => {
  test('reads each page file as its module says', async () => {
    const modules: { covers: string[]; checked: string }[] = [skillsPage, terrorPage, ...WRITTEN, ...Object.values(CLASS_NOTES).map((n) => n!)];
    const read = pageFiles().map((file) => readChecked(file, readFileSync(file, 'utf8')));
    expect(read.every(Boolean)).toBe(true);
    const key = (x: { covers: string[]; checked: string }) => `${x.checked} ${[...x.covers].sort().join(',')}`;
    expect(read.map((r) => key(r!)).sort()).toEqual(modules.map(key).sort());
  });

  test('takes either way a page writes them', () => {
    expect(readChecked('a.ts', "export const covers = ['src/game/a.ts',\n 'src/game/b.ts'];\nexport const checked = 'abc1234';")).toEqual({ file: 'a.ts', covers: ['src/game/a.ts', 'src/game/b.ts'], checked: 'abc1234' });
    expect(readChecked('b.ts', "  covers: ['src/x.ts'],\n  checked: 'deadbeef',")).toEqual({ file: 'b.ts', covers: ['src/x.ts'], checked: 'deadbeef' });
    expect(readChecked('c.ts', 'nothing here')).toBeNull();
  });
});

describe("the commit hook's wiki question (HOR-4598)", () => {
  const root = `${mkdtempSync(join(tmpdir(), 'd2s-wiki-ask-'))}/`;
  mkdirSync(`${root}src/wiki/pages/classes`, { recursive: true });
  mkdirSync(`${root}changes`, { recursive: true });
  writeFileSync(`${root}src/wiki/pages/camp.ts`, "  covers: ['src/game/campView.ts', 'src/game/acts/'],\n  checked: 'abc1234',");
  writeFileSync(`${root}src/wiki/pages/classes/amazon.ts`, "export const covers = ['src/game/classes/amazon.ts'];\nexport const checked = 'abc1234';");
  writeFileSync(`${root}changes/HOR-1.json`, '{ "lines": [] }');
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test('a changelog line with no written page names the pages its code feeds, or none', () => {
    expect(wikiAsk(['changes/HOR-1.json', 'src/game/campView.ts', 'src/game/acts/act1.ts', 'src/game/x.ts'], root)).toEqual({
      fragments: ['changes/HOR-1.json'],
      pages: [{ file: 'src/wiki/pages/camp.ts', files: ['src/game/campView.ts', 'src/game/acts/act1.ts'] }],
    });
    const none = wikiAsk(['changes/HOR-1.json', 'src/game/missiles.ts'], root)!;
    expect(none.pages).toEqual([]);
    expect(formatWikiAsk(none)).toMatch(/No written page covers/);
  });

  test('no question without a changelog line, with a written page in the commit, or for the fold that removes the lines', () => {
    expect(wikiAsk(['src/game/campView.ts'], root)).toBeNull();
    expect(wikiAsk(['changes/HOR-1.json', 'src/game/campView.ts', 'src/wiki/pages/camp.ts'], root)).toBeNull();
    expect(wikiAsk(['changes/HOR-2.json', 'public/changelog.json'], root)).toBeNull();
  });
});

describe('what changed since the last release', () => {
  const now = snapshotOf(wikiData());

  test('names every skill level, Terror tier and rule', () => {
    expect(now['Sorceress · Fire Bolt · level 1']).toMatch(/bolt/);
    expect(now['Terror tiers · tier 1 · monsters']).toBe('2565');
    expect(Object.keys(now).some((k) => k.startsWith('Skills · How skills work · rule'))).toBe(true);
  });

  test('lists the lines added, changed and gone', () => {
    const published = { build: '20261027.3', lines: { ...now, 'Sorceress · Fire Bolt · level 1': 'old', 'Gone · thing · what': 'x' } };
    delete (published.lines as Record<string, string>)['Terror tiers · tier 1 · monsters'];
    const changes = changesSince(published, now);
    expect(changes).toHaveLength(3);
    expect(changes).toContainEqual({ group: 'Sorceress', what: 'Fire Bolt · level 1', was: 'old', now: now['Sorceress · Fire Bolt · level 1'] });
    expect(changes).toContainEqual({ group: 'Gone', what: 'thing · what', was: 'x', now: null });
    expect(changes).toContainEqual({ group: 'Terror tiers', what: 'tier 1 · monsters', was: null, now: '2565' });
    expect(changesSince({ build: 'x', lines: now }, now)).toEqual([]);
  });
});
