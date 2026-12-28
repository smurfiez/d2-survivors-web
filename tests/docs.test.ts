// The docs stay true to the code (docs/README.md, "How the docs stay alive"): every living doc's links, paths, names,
// scripts and covers resolve and the index lists every living doc (tools/docs/check.ts). The code map's missing lines
// are notes, not failures (NOTES). A failure names the doc, the line and what's gone; `node tools/docs.ts check` prints the same.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { affected } from '../tools/docs/affected.ts';
import { checkDocs, formatProblems, type Kind, type Problem } from '../tools/docs/check.ts';
import { commitRoot, commitsWorkingTree, review } from '../tools/docs/hook.ts';
import { parseMarkdown, slug } from '../tools/docs/markdown.ts';
import { globRegex, Repo } from '../tools/docs/repo.ts';

describe('the docs are green', () => {
  const repo = Repo.open();
  const problems = repo ? checkDocs(repo) : [];
  const of = (...kinds: Kind[]) => formatProblems(problems.filter((p) => kinds.includes(p.kind)));

  test.skipIf(!repo)('links and anchors resolve', () => expect(of('link', 'anchor', 'heading')).toBe(''));
  test.skipIf(!repo)('the paths, names and scripts a living doc gives are there', () => expect(of('path', 'symbol', 'script')).toBe(''));
  test.skipIf(!repo)("each living doc's covers still names its code", () => expect(of('covers')).toBe(''));
  test.skipIf(!repo)('the index lists every living doc', () => expect(of('index')).toBe(''));
});

/** A checkout of the given files in a scratch folder (no git: nothing is ignored). */
function fixture(files: Record<string, string>): Repo {
  const root = mkdtempSync(join(tmpdir(), 'd2s-docs-'));
  roots.push(root);
  const all = { 'package.json': '{ "scripts": { "dev": "vite" } }', 'docs/README.md': '# Docs\n', 'docs/reference/code-map.md': '# Map\n', ...files };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return new Repo(root, Object.keys(all).sort());
}
const roots: string[] = [];
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));
const messages = (problems: Problem[], kind: Kind) => problems.filter((p) => p.kind === kind).map((p) => `${p.file}:${p.line} ${p.message}`);

describe('the docs checks', () => {
  test("headings' anchors are GitHub's", () => {
    expect(slug("The site's pages")).toBe('the-sites-pages');
    expect(slug('Signing, notarization and updates (Mac)')).toBe('signing-notarization-and-updates-mac');
    expect(slug("The numbers: 1.14 or D2R's?")).toBe('the-numbers-114-or-d2rs');
    expect(slug('The `MON_U` table')).toBe('the-mon_u-table');
    const md = parseMarkdown('# A\n## Run\n## Run\n```\n## Not a heading\n```\n<a id="kept"></a>\n');
    expect([...md.anchors]).toEqual(['a', 'run', 'run-1', 'kept']);
  });

  test('a link to a file or heading that is gone is a problem; one that is there is not', () => {
    const repo = fixture({
      'docs/a.md': '# A\n\n## Here\n\n[ok](b.md#there) [gone](c.md) [no anchor](b.md#nowhere) [self](#here) [code](../src/x.ts) `[not](a link)`\n',
      'docs/b.md': '# B\n\n## There\n',
      'src/x.ts': '',
    });
    expect(messages(checkDocs(repo), 'link')).toEqual(['docs/a.md:5 c.md: no such file or folder']);
    expect(messages(checkDocs(repo), 'anchor')).toEqual(['docs/a.md:5 b.md#nowhere: docs/b.md has no heading #nowhere']);
  });

  test('a living doc names paths, names and scripts that exist; a record is left as written', () => {
    const repo = fixture({
      'src/game/camp.ts': 'export const CLOSED = 1;\nexport function enterCamp() {}\n',
      'src/game/areas.ts': 'export const LAIRS = {};\n',
      'docs/reference/camp.md': [
        '# Camp',
        '`src/game/camp.ts` and `camp.ts` CLOSED and (`camp.ts` `enterCamp`) and `LAIRS` in `src/game/areas.ts`',
        '`src/game/gone.ts`, `gone.ts`, (`camp.ts` OPENED), `camp.ts` `leaveCamp`, `WILDS` in `src/game/areas.ts`',
        '(`camp.ts` `CLOSED`, `areas.ts` `LAIRS`) and (`camp.ts` `areas.ts`)',
        'Run `npm run dev`, not `npm run nope`; `public/d2/` and `skills.txt` are not ours to check; `src/game/<class>.ts` is a placeholder.',
      ].join('\n'),
      'docs/perf/2026-10-15-old.md': '# Old\n`src/game/renamed.ts` `camp.ts` GONE_SINCE\n',
    });
    const problems = checkDocs(repo);
    expect(messages(problems, 'path')).toEqual([
      'docs/reference/camp.md:3 `src/game/gone.ts`: no such file or folder',
      'docs/reference/camp.md:3 `gone.ts`: no such file or folder',
    ]);
    expect(messages(problems, 'symbol')).toEqual([
      'docs/reference/camp.md:3 `OPENED` isn\'t in camp.ts',
      'docs/reference/camp.md:3 `leaveCamp` isn\'t in camp.ts',
      'docs/reference/camp.md:3 `WILDS` isn\'t in src/game/areas.ts',
    ]);
    expect(messages(problems, 'script')).toEqual(['docs/reference/camp.md:5 npm run nope: package.json has no such script']);
  });

  test('covers globs, the index and the code map are held to the checkout', () => {
    const repo = fixture({
      'docs/README.md': '# Docs\n[Camp](reference/camp.md) [Map](reference/code-map.md)\n',
      'docs/reference/camp.md': '# Camp\n<!-- covers:\n  src/game/camp*.ts, src/game/{camp,town}View.ts\n  src/game/town.ts\n-->\n',
      'docs/reference/items.md': '# Items\n',
      'docs/reference/code-map.md': '# Map\n[camp.ts](../../src/game/camp.ts) [tools/](../../tools/)\n',
      'src/game/camp.ts': '',
      'src/game/campView.ts': '',
      'tools/x.ts': '',
      'src/types.d.ts': '',
    });
    const problems = checkDocs(repo);
    expect(messages(problems, 'covers')).toEqual(['docs/reference/camp.md:2 covers src/game/town.ts: no file matches it']);
    expect(messages(problems, 'index')).toEqual(["docs/README.md:0 docs/reference/items.md is a living doc the index doesn't list"]);
    expect(messages(problems, 'code-map')).toEqual(["docs/reference/code-map.md:0 src/game/campView.ts isn't in the code map: add its line"]);
  });

  test("the code names docs and their headings that are there", () => {
    const repo = fixture({
      'docs/release.md': '# Releasing\n\n## Who does what\n\n## The cut-off: the server steps (HOR-497)\n',
      'src/a.ts': [
        '// docs/release.md, "Who does what"; docs/release.md, "The cut-off: the server steps"; docs/release.md#who-does-what',
        '// docs/release.md, "Who decides"; docs/gone.md; docs/release.md#nowhere; writes findings.md',
      ].join('\n'),
    });
    expect(checkDocs(repo).filter((p) => p.file === 'src/a.ts').map((p) => p.message)).toEqual([
      'docs/release.md, "Who decides": docs/release.md has no such heading',
      'docs/gone.md: no such doc',
      'docs/release.md#nowhere: docs/release.md has no such heading',
    ]);
  });

  test('globs', () => {
    expect(globRegex('src/game/camp*.ts').test('src/game/campView.ts')).toBe(true);
    expect(globRegex('src/game/camp*.ts').test('src/game/acts/camp.ts')).toBe(false);
    expect(globRegex('src/**/*.ts').test('src/game/acts/act1.ts')).toBe(true);
    expect(globRegex('src/**').test('src/main.ts')).toBe(true);
    expect(globRegex('tools/{casc,web}/*.ts').test('tools/web/sw.ts')).toBe(true);
  });
});

describe('the docs a change touches', () => {
  const repo = fixture({
    'docs/reference/camp.md': '# Camp\n<!-- covers: src/game/camp*.ts -->\n',
    'docs/reference/items.md': '# Items\n<!-- covers:\n  src/game/items.ts\n-->\n',
    'src/game/camp.ts': '',
    'src/game/items.ts': '',
  });

  test('a doc whose code changes is named, and whether the change updates it', () => {
    expect(affected(repo, ['src/game/campView.ts', 'src/game/stage.ts'])).toEqual([{ doc: 'docs/reference/camp.md', files: ['src/game/campView.ts'], updated: false }]);
    expect(affected(repo, ['docs/reference/items.md', 'src/game/items.ts'])).toEqual([{ doc: 'docs/reference/items.md', files: ['src/game/items.ts'], updated: true }]);
    expect(affected(repo, ['tools/x.ts'])).toEqual([]);
  });

  test('the commit hook reads what a command commits, and lets anything but a commit go', () => {
    expect(commitsWorkingTree('git commit -m "x"')).toBe(false);
    expect(commitsWorkingTree('git commit -am "x"')).toBe(true);
    expect(commitsWorkingTree('git add -A && git commit -m "x"')).toBe(true);
    expect(commitsWorkingTree('git commit --amend --no-edit')).toBe(false);
    expect(review('git status')).toBeNull();
    expect(review('git log --grep commit')).toBeNull();
    expect(review('git commit -m "$(cat <<EOF\nTidy\n\nDocs: camp.md still holds\nWiki: none\nEOF\n)"')).toBeNull();
  });

  test("the commit hook reads the commit in its own checkout: a worktree's, not the hook's", () => {
    const top = realpathSync(mkdtempSync(join(tmpdir(), 'd2s-hook-')));
    roots.push(top);
    for (const dir of ['a/sub', 'b']) mkdirSync(join(top, dir), { recursive: true });
    for (const repo of ['a', 'b']) execFileSync('git', ['init', '-q'], { cwd: join(top, repo) });
    const [a, b] = [join(top, 'a'), join(top, 'b')];
    expect(commitRoot('git commit -m x', join(a, 'sub'))).toBe(a);
    expect(commitRoot(`cd ${b} && git add -A && git commit -m x`, a)).toBe(b);
    expect(commitRoot(`cd "${b}" && cd ../a/sub && git commit -m x`, a)).toBe(a);
    expect(commitRoot(`git -C ${b} commit -m x`, a)).toBe(b);
    expect(commitRoot('git commit -m "cd elsewhere"', b)).toBe(b);
    expect(commitRoot('git commit -m x', top)).toBeNull();
  });
});
