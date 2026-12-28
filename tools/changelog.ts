/**
 * Changelog fragments (HOR-512). A ticket doesn't edit public/changelog.json, where every branch's lines met at its top
 * and nearly every merge conflicted: it writes its player-facing lines (the main menu's NEWS, src/game/frontend/
 * whatsNew.ts) to a file of its own, and the release folds them all into one new top entry for the build it ships in.
 *
 *   changes/HOR-512.json    { "lines": [{ "kind": "new", "text": "..." }, { "kind": "fix", "text": "..." }] }
 *
 * "new" is a feature (gold on the NEWS page), "fix" anything else; one short line per visible change. A ticket that makes
 * heroes weaker (a nerf) adds "balance": true beside its lines: its release becomes a balance release, and Terror runs
 * from older builds played after it stop counting on the leaderboard (src/leaderboard/legit.ts terrorBuildFits,
 * HOR-3851). A ticket whose release starts what Terror runs need to rank (HOR-5971's checkpoints) adds "checks": true:
 * its release names itself so in build.json (vite.config.ts), and older tabs and apps say their Terror runs won't rank.
 * It changes nothing `balance` does. Every entry the release writes has its moment, "at", the time that rule counts from. Each line's
 * Korean goes in src/game/lang/ko.json, its Simplified Chinese in zh.json and its Traditional in zh-TW.json, as for any of the
 * game's text (tests/koreanCoverage.test.ts, tests/chineseCoverage.test.ts, HOR-8561, tests/traditionalCoverage.test.ts,
 * HOR-8586). Each line reads as
 * docs/writing.md's changelog checklist asks (the owner, 24 Oct: "changelog is so hard to understand"), and the check
 * holds what it can (lineStyle): one sentence, at most LINE_CAP characters, no fragments joined by a colon or a
 * semicolon, no code names or jargon.
 *
 * Usage:
 *   node tools/changelog.ts check
 *       every fragment well formed, each line within docs/writing.md's checklist (lineStyle), and in Korean and both Chinese
 *   node tools/changelog.ts release <build> [--date YYYY-MM-DD] [--commit] [--dry-run] [--out file]
 *       folds the fragments, in ticket order, into a new top entry of public/changelog.json for <build> (into the top
 *       entry when it's already <build>'s: a build deployed again), and deletes them. A changelog still topped by a
 *       ticket branch's old "PENDING" entry has its lines folded in too. Fails, changing nothing, when a fragment is
 *       malformed or a line has no Korean or no Chinese (Simplified or Traditional).
 *       --commit   commits the changelog and the deleted fragments ("Release <build>: the changelog")
 *       --dry-run  prints the entry and changes nothing
 *       --out      writes the folded changelog to that file and keeps the fragments (a preview's dist/changelog.json)
 *       <build> may be --next: tools/build-id.ts --next's number, the one the next deploy gives this commit.
 * deploy/deploy.sh runs `release <build> --commit` before it builds (docs/release.md).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { fileURLToPath } from 'node:url';

export type Kind = 'new' | 'fix';
export interface Line {
  kind: Kind;
  text: string;
}
export interface Entry {
  build: string;
  date?: string;
  /** When it was released, as an ISO time (HOR-3851); entries from before have their date alone. */
  at?: string;
  /** A release that made heroes weaker: Terror runs from older builds played after it stop counting (HOR-3851). */
  balance?: true;
  /** A release from which Terror runs need its build to rank (HOR-5971): older tabs and apps are told. */
  checks?: true;
  lines: Line[];
}
export interface Fragment {
  /** The ticket it's named for: HOR-512. */
  ticket: string;
  lines: Line[];
  /** Its ticket makes heroes weaker (HOR-3851). */
  balance?: true;
  /** Its ticket starts what Terror runs need to rank (HOR-5971). */
  checks?: true;
}

/** A fragment's file name: its ticket's identifier. */
export const FRAGMENT_NAME = /^([A-Z]+-\d+)\.json$/;
const BUILD = /^\d{8}\.\d+$/;
/** The build a ticket branch used to top changelog.json with until its merge numbered it (before HOR-512). */
export const PENDING = 'PENDING';

/** The longest a changelog line may be: one change a player reads at a glance on the NEWS page. */
export const LINE_CAP = 140;
/** A colon or semicolon between two words: two fragments joined ("...one blow: it names the blow"). */
const JOINED = /\w\s*[:;]\s+\S/;
/** A second sentence: a full stop, then a capital ("...mods. Runs like these..."). */
const SECOND_SENTENCE = /\.\s+[A-Z]/;
/** Words a player isn't told the meaning of, as tests/gameTextStyle.test.ts holds the game's own text to. */
const JARGON = /\b(procs?|ticks?|dot|aoe|crits?|cd|cooldowns?|buffs?|debuffs?|nerf(?:ed|s)?|dps|par\d|calc|txt)\b/i;
/** A code name, a file or a ticket: camelCase, a dotted file name, backticks or HOR-123. */
const CODE = /\b[a-z]+[A-Z][a-zA-Z]*\b|\b\w+\.(?:ts|js|json|txt)\b|`|\b[A-Z]{2,}-\d+\b/;

/** What breaks docs/writing.md's changelog checklist in `text`, as far as a check can tell; none when it reads well. */
export function lineStyle(text: string): string[] {
  const out: string[] = [];
  // D2's own titles carry a colon that joins nothing.
  const plain = text.replace(/Diablo II: (Resurrected|Lord of Destruction)/g, 'Diablo II');
  if (text.length > LINE_CAP) out.push(`${text.length} characters, over ${LINE_CAP}: one change, said shorter`);
  if (JOINED.test(plain)) out.push('joins fragments with a colon or semicolon: one plain sentence');
  if (SECOND_SENTENCE.test(plain)) out.push('two sentences: two changes are two lines');
  const jargon = text.match(JARGON);
  if (jargon) out.push(`"${jargon[0]}" is no word the game shows a player`);
  const code = text.match(CODE);
  if (code) out.push(`"${code[0]}" is a code name, file or ticket: say what the player sees`);
  return out;
}

const root = fileURLToPath(new URL('..', import.meta.url));
/** A file's text (the tests' Node typings know readFileSync's bytes alone). */
const readText = (path: string) => new TextDecoder().decode(readFileSync(path));
export const CHANGES = join(root, 'changes');
export const CHANGELOG = join(root, 'public/changelog.json');

/** The lines of `json`, a fragment's contents, checked; or the reasons they don't do (none when they do). */
export function parseLines(json: unknown, where: string): { lines: Line[]; problems: string[] } {
  const problems: string[] = [];
  const raw = (json as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(raw) || !raw.length) return { lines: [], problems: [`${where}: needs { "lines": [{ "kind": "new" | "fix", "text": "..." }] }, at least one`] };
  const lines: Line[] = [];
  raw.forEach((line: any, i) => {
    const at = `${where} line ${i + 1}`;
    if (line?.kind !== 'new' && line?.kind !== 'fix') problems.push(`${at}: kind must be "new" or "fix"`);
    else if (typeof line.text !== 'string' || !line.text.trim()) problems.push(`${at}: no text`);
    else if (line.text !== line.text.trim()) problems.push(`${at}: text has spaces around it`);
    else if (Object.keys(line).some((key) => key !== 'kind' && key !== 'text')) problems.push(`${at}: only kind and text`);
    else if (lineStyle(line.text).length) problems.push(...lineStyle(line.text).map((why) => `${at}: ${why} (docs/writing.md, changelog lines)`));
    else lines.push({ kind: line.kind, text: line.text });
  });
  return { lines, problems };
}

/** The fragments in `dir`, in ticket order, each checked; and what's wrong with any of them. */
export function readFragments(dir = CHANGES): { fragments: Fragment[]; files: string[]; problems: string[] } {
  if (!existsSync(dir)) return { fragments: [], files: [], problems: [] };
  const problems: string[] = [];
  const fragments: Fragment[] = [];
  const files: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true }).map((entry) => entry.name).sort()) {
    if (name.startsWith('.')) continue;
    const match = FRAGMENT_NAME.exec(name);
    if (!match) {
      problems.push(`changes/${name}: name it for its ticket, as changes/HOR-512.json`);
      continue;
    }
    files.push(join(dir, name));
    let json: unknown;
    try {
      json = JSON.parse(readText(join(dir, name)));
    } catch (error) {
      problems.push(`changes/${name}: not JSON (${(error as Error).message})`);
      continue;
    }
    const { lines, problems: wrong } = parseLines(json, `changes/${name}`);
    const balance = (json as { balance?: unknown } | null)?.balance;
    if (balance !== undefined && balance !== true) wrong.push(`changes/${name}: "balance" is true or left out`);
    const checks = (json as { checks?: unknown } | null)?.checks;
    if (checks !== undefined && checks !== true) wrong.push(`changes/${name}: "checks" is true or left out`);
    const extra = json && typeof json === 'object' && !Array.isArray(json) ? Object.keys(json).filter((key) => key !== 'lines' && key !== 'balance' && key !== 'checks') : [];
    if (extra.length) wrong.push(`changes/${name}: only "lines", "balance" and "checks", not ${extra.join(', ')}`);
    problems.push(...wrong);
    if (!wrong.length) fragments.push({ ticket: match[1], lines, ...(balance === true && { balance }), ...(checks === true && { checks }) });
  }
  const number = (ticket: string) => Number(ticket.slice(ticket.lastIndexOf('-') + 1));
  fragments.sort((a, b) => a.ticket.localeCompare(b.ticket, 'en', { numeric: true }) || number(a.ticket) - number(b.ticket));
  return { fragments, files, problems };
}

/** The date a build was made, from its number: 20261017.4 → 2026-10-17. */
export const buildDate = (build: string) => `${build.slice(0, 4)}-${build.slice(4, 6)}-${build.slice(6, 8)}`;

/**
 * `changelog` with the fragments' lines in a new top entry for `build` released `at`, or added to its top entry when
 * that's already `build`'s (or a ticket branch's old PENDING one, which becomes `build`'s): a build deployed again keeps
 * its first moment. A line already in the entry isn't added twice. A fragment's `balance` makes it a balance release,
 * and its `checks` the release Terror runs need (HOR-5971), each apart from the other.
 */
export function fold(changelog: Entry[], fragments: Fragment[], build: string, date = buildDate(build), at = new Date().toISOString()): Entry[] {
  if (!BUILD.test(build)) throw new Error(`${build} isn't a build number (20261017.4)`);
  const [top, ...rest] = changelog;
  const into = top && (top.build === build || top.build === PENDING);
  const same = into && top.build === build;
  const entry: Entry = {
    build,
    date: same && top.date ? top.date : date,
    at: same && top.at ? top.at : at,
    ...((same && top.balance) || fragments.some((f) => f.balance) ? { balance: true as const } : {}),
    ...((same && top.checks) || fragments.some((f) => f.checks) ? { checks: true as const } : {}),
    lines: into ? [...top.lines] : [],
  };
  for (const line of fragments.flatMap((f) => f.lines)) if (!entry.lines.some((l) => l.kind === line.kind && l.text === line.text)) entry.lines.push(line);
  // New lines first, then the fixes, each in ticket order: NEWS and the Discord post lead with what's new.
  entry.lines = [...entry.lines.filter((l) => l.kind === 'new'), ...entry.lines.filter((l) => l.kind !== 'new')];
  return [entry, ...(into ? rest : changelog)];
}

/** changelog.json as the repo writes it: an entry's single line on its own row, several a row each. */
export function formatChangelog(changelog: Entry[]) {
  const line = (l: Line) => `{ "kind": ${JSON.stringify(l.kind)}, "text": ${JSON.stringify(l.text)} }`;
  const entry = (e: Entry) =>
    [
      '  {',
      `    "build": ${JSON.stringify(e.build)},`,
      ...(e.date ? [`    "date": ${JSON.stringify(e.date)},`] : []),
      ...(e.at ? [`    "at": ${JSON.stringify(e.at)},`] : []),
      ...(e.balance ? ['    "balance": true,'] : []),
      ...(e.checks ? ['    "checks": true,'] : []),
      e.lines.length === 1 ? `    "lines": [${line(e.lines[0])}]` : `    "lines": [\n${e.lines.map((l) => `      ${line(l)}`).join(',\n')}\n    ]`,
      '  }',
    ].join('\n');
  return `[\n${changelog.map(entry).join(',\n')}\n]\n`;
}

/**
 * The lines among `lines` that don't read in Chinese yet, each with what it reads as: Simplified by default (zh.json,
 * HOR-8561), Traditional given zh-TW.json's table (HOR-8586).
 */
export function missingChinese(lines: Line[], zh: Record<string, string> = JSON.parse(readText(join(root, 'src/game/lang/zh.json')))) {
  const translator = new Translator([zh]);
  return lines.flatMap((l) => {
    const chinese = untranslatedChinese(translator, l.text);
    return chinese === null ? [] : [`${l.text}
      reads: ${chinese}`];
  });
}

/** The lines among `lines` that don't read in Korean yet (ko.json), each with what it reads as. */
export function missingKorean(lines: Line[], ko: Record<string, string> = JSON.parse(readText(join(root, 'src/game/lang/ko.json')))) {
  const translator = new Translator([ko]);
  return lines.flatMap((l) => {
    const korean = untranslated(translator, l.text);
    return korean === null ? [] : [`${l.text}\n      reads: ${korean}`];
  });
}

function main(argv: string[]) {
  const opt = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const flag = (name: string) => argv.includes(`--${name}`);
  const fail = (lines: string[]) => {
    console.error(lines.join('\n'));
    process.exit(1);
  };
  const [command] = argv;
  const { fragments, files, problems } = readFragments();
  const changelog = JSON.parse(readText(CHANGELOG)) as Entry[];
  const pending = changelog[0]?.build === PENDING ? [{ ticket: PENDING, lines: changelog[0].lines }] : [];
  const lines = [...pending, ...fragments].flatMap((f) => f.lines);
  const korean = missingKorean(lines);
  const chinese = missingChinese(lines);
  const traditional = missingChinese(lines, JSON.parse(readText(join(root, 'src/game/lang/zh-TW.json'))));
  const wrong = [
    ...problems,
    ...korean.map((k) => `no Korean (add it to src/game/lang/ko.json): ${k}`),
    ...chinese.map((c) => `no Chinese (add it to src/game/lang/zh.json): ${c}`),
    ...traditional.map((c) => `no Traditional Chinese (add it to src/game/lang/zh-TW.json): ${c}`),
  ];

  if (command === 'check') {
    if (wrong.length) fail(wrong);
    console.log(`${fragments.length} fragment${fragments.length === 1 ? '' : 's'}, ${lines.length} line${lines.length === 1 ? '' : 's'}, all in Korean and both Chinese`);
    return;
  }
  if (command !== 'release') fail(['Usage: node tools/changelog.ts check | release <build>|--next [--date YYYY-MM-DD] [--commit] [--dry-run] [--out file]']);
  let build = argv[1];
  if (build === '--next') build = execFileSync(process.execPath, [join(root, 'tools/build-id.ts'), '--next'], { encoding: 'utf8' }).trim();
  if (!build || !BUILD.test(build)) fail([`release needs a build number (20261017.4), not ${build ?? 'nothing'}`]);
  if (wrong.length) fail([`Nothing folded:`, ...wrong]);
  if (!lines.length) {
    console.log('No changelog fragments to fold.');
    if (opt('out')) writeFileSync(opt('out')!, formatChangelog(changelog));
    return;
  }
  const folded = fold(changelog, [...pending, ...fragments], build, opt('date'));
  const text = formatChangelog(folded);
  const tickets = [...pending.map(() => 'the PENDING entry'), ...fragments.map((f) => f.ticket)].join(', ');
  if (flag('dry-run')) {
    console.log(`Would fold ${tickets} into build ${build}:\n${formatChangelog(folded.slice(0, 1)).trim()}`);
    return;
  }
  if (opt('out')) {
    writeFileSync(opt('out')!, text);
    console.log(`Folded ${tickets} into build ${build} in ${opt('out')} (fragments kept)`);
    return;
  }
  writeFileSync(CHANGELOG, text);
  for (const file of files) rmSync(file);
  console.log(`Folded ${tickets} into build ${build}: ${folded[0].lines.length} line${folded[0].lines.length === 1 ? '' : 's'}`);
  if (flag('commit')) {
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    git('add', '--all', '--', 'public/changelog.json', 'changes');
    git('commit', '-q', '-m', `Release ${build}: the changelog from ${tickets}`, '--', 'public/changelog.json', 'changes');
    console.log(`Committed ${git('rev-parse', '--short', 'HEAD').trim()}`);
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) main(process.argv.slice(2));
