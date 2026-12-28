// tools/merge.ts: two branches' Korean lines merge key by key, and a real clash stops the merge.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { merge, mergeJson } from '../tools/merge.ts';

describe('the JSON merge', () => {
  test("both sides' new keys are kept, a change on one side wins, a removal on one side goes", () => {
    const base = { a: '1', b: '2', gone: 'x' };
    const ours = { a: '1', b: '2', gone: 'x', mine: 'm' };
    const theirs = { a: '1 changed', b: '2', yours: 'y' };
    expect(mergeJson(base, ours, theirs)).toEqual({ merged: { a: '1 changed', b: '2', mine: 'm', yours: 'y' }, clashes: [] });
  });

  test('a key both sides added or changed differently is a clash; the same line on both sides is not', () => {
    expect(mergeJson({}, { k: 'ours', same: 's' }, { k: 'theirs', same: 's' }).clashes).toEqual(['k']);
    expect(mergeJson({ k: '0' }, { k: 'ours' }, { k: 'theirs' }).clashes).toEqual(['k']);
  });

  test('arrays: the union, less what either side removed', () => {
    expect(mergeJson(['a', 'b'], ['a', 'b', 'c'], ['b', 'd', 'c'])).toEqual({ merged: ['b', 'c', 'd'], clashes: [] });
  });
});

describe('merging a branch', () => {
  const roots: string[] = [];
  afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
  const repo = () => {
    const root = mkdtempSync(join(tmpdir(), 'd2s-merge-'));
    roots.push(root);
    const run = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    run('init', '-q', '-b', 'main');
    run('config', 'user.email', 't@t');
    run('config', 'user.name', 't');
    mkdirSync(join(root, 'src/game/lang'), { recursive: true });
    const write = (file: string, text: string) => writeFileSync(join(root, file), text);
    const ko = (o: object) => write('src/game/lang/ko.json', `${JSON.stringify(o, null, 1)}\n`);
    const commit = (m: string) => (run('add', '-A'), run('commit', '-q', '-m', m));
    ko({ base: '기본' });
    write('a.txt', 'a\n');
    commit('base');
    return { root, run, write, ko, commit };
  };

  test("two branches' Korean lines at the file's end merge on their own", () => {
    const { root, run, ko, commit } = repo();
    run('checkout', '-q', '-b', 'claude/hor-7-x');
    ko({ base: '기본', theirs: '그쪽' });
    commit('theirs');
    run('checkout', '-q', 'main');
    ko({ base: '기본', ours: '이쪽' });
    commit('ours');
    expect(merge('claude/hor-7-x', root)).toEqual({ ok: true, say: 'merged claude/hor-7-x (union: src/game/lang/ko.json)' });
    expect(JSON.parse(readFileSync(join(root, 'src/game/lang/ko.json'), 'utf8'))).toEqual({ base: '기본', ours: '이쪽', theirs: '그쪽' });
    expect(run('log', '-1', '--format=%p').trim().split(' ')).toHaveLength(2); // a merge commit
  });

  test('any other conflict stops, with the merge left in progress', () => {
    const { root, run, write, commit } = repo();
    run('checkout', '-q', '-b', 'hor-8');
    write('a.txt', 'theirs\n');
    commit('theirs');
    run('checkout', '-q', 'main');
    write('a.txt', 'ours\n');
    commit('ours');
    const result = merge('hor-8', root);
    expect(result.ok).toBe(false);
    expect(result.say).toContain('a.txt');
    expect(run('rev-parse', '-q', '--verify', 'MERGE_HEAD').trim()).not.toBe('');
  });

  test('a checkout with uncommitted changes is refused', () => {
    const { root, write } = repo();
    write('a.txt', 'edited\n');
    expect(merge('main', root).say).toMatch(/^STOP: uncommitted/);
  });
});
