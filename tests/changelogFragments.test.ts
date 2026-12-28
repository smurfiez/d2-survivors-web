// Changelog fragments (HOR-512, tools/changelog.ts): a ticket's lines in changes/<ticket>.json, checked as strictly as
// the NEWS page reads them, folded by the release into one new top entry for its build, and never twice.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildDate, fold, formatChangelog, lineStyle, missingKorean, parseLines, readFragments, type Entry } from '../tools/changelog.ts';

/** A release's moment in the tests. */
const AT = '2026-10-18T09:30:00.000Z';

const LIVE: Entry[] = [
  { build: '20261017.14', date: '2026-10-17', lines: [{ kind: 'fix', text: 'Older fix' }] },
  { build: '20261016.2', date: '2026-10-16', lines: [{ kind: 'new', text: 'Older new' }] },
];

function fragmentsIn(files: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'd2s-changes-'));
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), typeof body === 'string' ? body : JSON.stringify(body));
  try {
    return readFragments(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One fragment, HOR-1.json, read: its fragments, and its problems. */
const parseFragment = (body: unknown) => fragmentsIn({ 'HOR-1.json': body }).fragments;
const problemsOf = (body: unknown) => fragmentsIn({ 'HOR-1.json': body }).problems;

describe('changelog fragments', () => {
  test('fragments are read in ticket order, by number', () => {
    const { fragments, problems } = fragmentsIn({
      'HOR-90.json': { lines: [{ kind: 'fix', text: 'Ninety' }] },
      'HOR-512.json': { lines: [{ kind: 'new', text: 'Five twelve' }] },
      'HOR-100.json': { lines: [{ kind: 'fix', text: 'One hundred' }] },
      '.gitkeep': '',
    });
    expect(problems).toEqual([]);
    expect(fragments.map((f) => f.ticket)).toEqual(['HOR-90', 'HOR-100', 'HOR-512']);
  });

  test('a malformed fragment or line is refused, with where and why', () => {
    const { fragments, problems } = fragmentsIn({
      'notes.json': { lines: [{ kind: 'fix', text: 'Badly named' }] },
      'HOR-1.json': '{ not json',
      'HOR-2.json': { lines: [] },
      'HOR-3.json': [{ kind: 'fix', text: 'A bare list' }],
      'HOR-4.json': { lines: [{ kind: 'tweak', text: 'Odd kind' }, { kind: 'fix', text: '  ' }, { kind: 'fix', text: ' Padded ' }, { kind: 'new', text: 'Extra', build: 'x' }] },
    });
    expect(fragments).toEqual([]);
    expect(problems).toHaveLength(8);
    expect(problems[0]).toMatch(/^changes\/HOR-1\.json: not JSON/);
    expect(problems.join('\n')).toMatch(/notes\.json: name it for its ticket/);
    expect(problems.join('\n')).toMatch(/HOR-4\.json line 1: kind must be/);
    expect(parseLines({ lines: [{ kind: 'new', text: 'Fine' }] }, 'x')).toEqual({ lines: [{ kind: 'new', text: 'Fine' }], problems: [] });
  });

  test('a line breaking the changelog checklist is refused, with why (docs/writing.md)', () => {
    expect(lineStyle('Healing potions heal 2 to 4 times as much as before, by class, as in Diablo II')).toEqual([]);
    expect(lineStyle('The desktop app opens more Diablo II: Resurrected installs from Steam')).toEqual([]);
    expect(lineStyle('The death screen no longer counts hits as one blow: it names the blow that killed you')).toEqual([expect.stringMatching(/colon or semicolon/)]);
    expect(lineStyle('Red borders mark items no play gives. Take them off to send runs again')).toEqual([expect.stringMatching(/two sentences/)]);
    expect(lineStyle(`Fire Ball ${'burns longer and '.repeat(10)}hits harder`)).toEqual([expect.stringMatching(/over 140/)]);
    expect(lineStyle('Gear procs fire as often as the tooltip says')).toEqual([expect.stringMatching(/"procs"/)]);
    expect(lineStyle('The resetHero call keeps her gear (HOR-2926)')).toHaveLength(1);
    expect(parseLines({ lines: [{ kind: 'fix', text: 'One thing: and another' }] }, 'x').problems).toEqual([expect.stringMatching(/^x line 1: joins fragments/)]);
  });

  test('a release folds every fragment into one new top entry for its build, dated by it, new lines first', () => {
    const fragments = [
      { ticket: 'HOR-500', lines: [{ kind: 'fix' as const, text: 'A fix' }] },
      { ticket: 'HOR-501', lines: [{ kind: 'new' as const, text: 'A feature' }, { kind: 'fix' as const, text: 'Another fix' }] },
    ];
    const folded = fold(LIVE, fragments, '20261018.1', undefined, AT);
    const [fix, feature, anotherFix] = [fragments[0].lines[0], ...fragments[1].lines];
    expect(folded[0]).toEqual({ build: '20261018.1', date: '2026-10-18', at: AT, lines: [feature, fix, anotherFix] });
    expect(folded.slice(1)).toEqual(LIVE);
    expect(buildDate('20270101.12')).toBe('2027-01-01');
  });

  test('a build deployed again adds its new lines to its own entry, never one twice', () => {
    const again = fold(LIVE, [{ ticket: 'HOR-9', lines: [{ kind: 'fix', text: 'Older fix' }, { kind: 'fix', text: 'Hotfix' }] }], '20261017.14', undefined, AT);
    expect(again).toHaveLength(2);
    expect(again[0]).toEqual({ build: '20261017.14', date: '2026-10-17', at: AT, lines: [{ kind: 'fix', text: 'Older fix' }, { kind: 'fix', text: 'Hotfix' }] });
  });

  // HOR-3851: a nerf's fragment makes its release a balance release, and every release has its moment.
  test('a fragment with "balance" makes its release a balance release; a build deployed again keeps its first moment', () => {
    const folded = fold(LIVE, [{ ticket: 'HOR-3851', lines: [{ kind: 'fix', text: 'Weaker' }], balance: true }], '20261018.1', undefined, AT);
    expect(folded[0]).toMatchObject({ build: '20261018.1', at: AT, balance: true });
    const again = fold(folded, [{ ticket: 'HOR-3852', lines: [{ kind: 'fix', text: 'A hotfix' }] }], '20261018.1', undefined, '2026-10-18T20:00:00.000Z');
    expect(again[0]).toMatchObject({ at: AT, balance: true });
    expect(fold(LIVE, [{ ticket: 'HOR-1', lines: [{ kind: 'fix', text: 'A fix' }] }], '20261018.1', undefined, AT)[0].balance).toBeUndefined();
    expect(formatChangelog(folded.slice(0, 1))).toContain(`"at": "${AT}",\n    "balance": true,`);
    expect(parseFragment({ balance: true, lines: [{ kind: 'fix', text: 'Weaker' }] })).toEqual([{ ticket: 'HOR-1', lines: [{ kind: 'fix', text: 'Weaker' }], balance: true }]);
    expect(problemsOf({ balance: 'yes', lines: [{ kind: 'fix', text: 'Weaker' }] })).toEqual([expect.stringMatching(/"balance" is true or left out/)]);
    expect(problemsOf({ nerf: true, lines: [{ kind: 'fix', text: 'Weaker' }] })).toEqual([expect.stringMatching(/only "lines", "balance" and "checks"/)]);
    // HOR-5971: "checks" names the release Terror runs need, apart from "balance", which it never sets.
    const checked = fold(LIVE, [{ ticket: 'HOR-5971', lines: [{ kind: 'fix', text: 'Safer' }], checks: true }], '20261018.1', undefined, AT);
    expect(checked[0]).toMatchObject({ build: '20261018.1', checks: true });
    expect(checked[0].balance).toBeUndefined();
    expect(formatChangelog(checked.slice(0, 1))).toContain(`"at": "${AT}",\n    "checks": true,`);
    expect(parseFragment({ checks: true, lines: [{ kind: 'fix', text: 'Safer' }] })).toEqual([{ ticket: 'HOR-1', lines: [{ kind: 'fix', text: 'Safer' }], checks: true }]);
  });

  test("a branch's old PENDING entry is numbered and folded with the fragments", () => {
    const pending: Entry[] = [{ build: 'PENDING', lines: [{ kind: 'new', text: 'From before fragments' }] }, ...LIVE];
    const folded = fold(pending, [{ ticket: 'HOR-7', lines: [{ kind: 'fix', text: 'From a fragment' }] }], '20261018.2');
    expect(folded.map((e) => e.build)).toEqual(['20261018.2', '20261017.14', '20261016.2']);
    expect(folded[0].lines.map((l) => l.text)).toEqual(['From before fragments', 'From a fragment']);
    expect(() => fold(LIVE, [], 'PENDING')).toThrow(/build number/);
  });

  test("changelog.json is written as the repo writes it: one line inline, several a row each", () => {
    expect(formatChangelog(LIVE.slice(0, 1))).toBe('[\n  {\n    "build": "20261017.14",\n    "date": "2026-10-17",\n    "lines": [{ "kind": "fix", "text": "Older fix" }]\n  }\n]\n');
    expect(formatChangelog([{ build: '20261018.1', date: '2026-10-18', lines: [{ kind: 'new', text: 'A "quoted" one' }, { kind: 'fix', text: 'B' }] }])).toBe(
      '[\n  {\n    "build": "20261018.1",\n    "date": "2026-10-18",\n    "lines": [\n      { "kind": "new", "text": "A \\"quoted\\" one" },\n      { "kind": "fix", "text": "B" }\n    ]\n  }\n]\n',
    );
  });

  test('a line without its Korean holds the release back', () => {
    const ko = { 'A translated line': '번역된 줄' };
    expect(missingKorean([{ kind: 'fix', text: 'A translated line' }], ko)).toEqual([]);
    expect(missingKorean([{ kind: 'fix', text: 'Not in ko.json yet' }], ko)).toHaveLength(1);
  });
});
