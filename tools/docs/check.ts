/**
 * The docs' green gate: what a doc says about the code still names code that's there. `node tools/docs.ts check` runs it
 * and `tests/docs.test.ts` runs it in `npx vitest run`, so CI holds every push to it.
 *
 * Living docs (every tracked .md that isn't a record) are held to all of it:
 *  - links: a relative link's file is there, and its #anchor is one of that file's headings;
 *  - paths: a path the text names (`src/game/camp.ts`, `tools/casc/`, a bare `camp.ts`) is a file or folder of the
 *    checkout, or one git ignores (`public/d2/`, an extraction's; `dist/`, a build's);
 *  - symbols: a name written beside its file (`upgrades.ts` `AUTO_SPLIT`, `camp.ts` CLOSED, `LAIRS` in `areas.ts`) is
 *    still in that file;
 *  - scripts: `npm run x` is one of package.json's scripts;
 *  - covers: each glob of the doc's `<!-- covers: ... -->` still names a file;
 *  - headings: `docs/release.md, "Who does what"` names a heading that's there;
 *  - the index: docs/README.md links every living doc;
 *  - the code map: docs/reference/code-map.md links every source file (MAPPED). A missing line is a note (NOTES), not a
 *    failure: a new module shouldn't fail the suite while the map catches up.
 * Records (RECORDS: a day's audit, measurement or decision) stay as they were written: only their links are checked.
 * The code's own comments are held to the docs they name: `docs/takedown.md`, `docs/release.md#the-gates`,
 * `docs/reference/adding-a-class.md, "Register it"`.
 */
import { extname, posix } from 'node:path';
import { parseMarkdown, slug, type Markdown } from './markdown.ts';
import type { Repo } from './repo.ts';

/** Dated records: what a day found, measured or decided. They stay as written; only their links are checked. */
export const RECORDS = [
  'docs/audits/',
  'docs/balance/',
  'docs/design/',
  'docs/items/',
  'docs/perf/',
  'docs/rough-edges/',
  'docs/visuals/',
  'tools/harness/reports/',
];
/** The docs' index: every living doc is linked from it. */
export const INDEX = 'docs/README.md';
/** The code map: every source file is linked from it. */
export const CODE_MAP = 'docs/reference/code-map.md';
/** The source the code map names file by file: not online/'s tests, which are named for what they test as tests/'s are. */
export const mapped = (file: string) =>
  /^(src|tools|desktop|server|online)\/.*\.(ts|tsx|js|mjs|cjs)$/.test(file) && !file.endsWith('.d.ts') && !file.endsWith('.test.ts') && !isRecord(file);
/** The docs at the top of the checkout, which the code names bare. */
const ROOT_DOCS = new Set(['README.md', 'LEGAL.md', 'AGENTS.md']);
/** Living docs the index needn't list: the ones a reader finds first anyway. */
const UNINDEXED = new Set(['README.md', 'AGENTS.md', INDEX]);
/** The docs checks' own code, whose docs and headings are examples and fixtures. */
const EXAMPLES = /^(tools\/docs\/|tools\/docs\.ts$|tests\/docs\.test\.ts$)/;
/** Files the code's own comments may name a doc in. */
const CODE = /\.(ts|tsx|js|mjs|cjs|sh|ya?ml|py|html|css|nsh)$/;
/**
 * Kinds of file that are ours whenever a doc names one bare (`camp.ts`, `release.md`). Other names (`skills.txt`,
 * `sw.js`, `audio.json`, `d2data.mpq`) may be D2's, a build's or an extraction's, so a bare one isn't checked.
 */
const OURS = new Set(['.ts', '.tsx', '.css', '.html', '.md', '.sh', '.nsh', '.plist', '.py', '.service']);

export type Kind = 'link' | 'anchor' | 'path' | 'symbol' | 'script' | 'covers' | 'heading' | 'index' | 'code-map';

/** Kinds that are printed but never fail the check. */
export const NOTES: ReadonlySet<Kind> = new Set(['code-map']);

export interface Problem {
  file: string;
  line: number;
  kind: Kind;
  message: string;
}

export const isRecord = (file: string) => RECORDS.some((dir) => file.startsWith(dir));
/** Fork-owned docs that predate this source tree and are not part of upstream's living-docs contract. */
export const FORK_DOCS = ['d2builds.md', 'docs/future.md', 'docs/game-inventory/', 'docs/notes/', 'docs/plans/', 'docs/superpowers/', 'docs/working/', '.opencode/', 'reddit/', 'tools/browser/', 'tools/electrobun/', 'tools/deminify/', 'tools/leaderboard/'];
const isForkDoc = (file: string) => FORK_DOCS.some((prefix) => file === prefix || file.startsWith(prefix));
export const isDoc = (file: string) => file.endsWith('.md') && !file.startsWith('node_modules/');
export const livingDocs = (repo: Repo) => repo.files.filter((file) => isDoc(file) && !isRecord(file) && !isForkDoc(file));

/** Every problem in the checkout's docs, and in the code's references to them. */
export function checkDocs(repo: Repo): Problem[] {
  const docs = new Docs(repo);
  const problems: Problem[] = [];
  for (const file of repo.files.filter(isDoc)) {
    const living = !isRecord(file) && !isForkDoc(file);
    if (!isForkDoc(file)) problems.push(...docs.links(file));
    if (!living) continue;
    problems.push(...docs.paths(file), ...docs.scripts(file), ...docs.covers(file), ...docs.headingRefs(file, docs.parsed(file).lines));
  }
  for (const file of repo.files.filter((f) => CODE.test(f) && !isRecord(f) && !f.startsWith('public/') && !EXAMPLES.test(f))) {
    problems.push(...docs.headingRefs(file, repo.read(file).split('\n')));
  }
  problems.push(...docs.index(), ...docs.codeMap());
  return problems.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

class Docs {
  private cache = new Map<string, Markdown>();
  private scriptNames: Set<string>;
  /** A path in prose: one that starts with a top folder of the checkout. */
  private rooted: RegExp;

  private repo: Repo;

  constructor(repo: Repo) {
    this.repo = repo;
    this.scriptNames = new Set(Object.keys(JSON.parse(repo.read('package.json')).scripts ?? {}));
    const roots = [...repo.roots].map((r) => r.replace(/[.]/g, '\\.')).join('|');
    this.rooted = new RegExp(`(?<![\\w./:~@$%\\\\-])(?:${roots})/[\\w@.*/-]*`, 'g');
  }

  parsed(file: string): Markdown {
    let md = this.cache.get(file);
    if (!md) {
      md = parseMarkdown(this.repo.read(file));
      this.cache.set(file, md);
    }
    return md;
  }

  links(file: string): Problem[] {
    const problems: Problem[] = [];
    const md = this.parsed(file);
    for (const { line, target } of md.links) {
      const repoPath = /^https:\/\/github\.com\/smurfiez\/d2-survivors-web\/(?:blob|tree)\/main\/([^#?]+)(#.*)?$/.exec(target);
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) && !repoPath) continue;
      if (target.startsWith('/') || target.startsWith('?')) continue;
      const [rawPath, anchor] = repoPath ? [repoPath[1], repoPath[2]?.slice(1)] : splitAnchor(target);
      let path: string;
      try {
        path = repoPath ? decodeURIComponent(rawPath) : rawPath ? posix.normalize(posix.join(posix.dirname(file), decodeURIComponent(rawPath))) : file;
      } catch {
        problems.push({ file, line, kind: 'link', message: `${target}: not a valid link` });
        continue;
      }
      path = path.replace(/\/$/, '');
      if (!this.repo.fileSet.has(path) && !this.repo.dirs.has(path)) {
        problems.push({ file, line, kind: 'link', message: `${target}: no such file or folder${this.repo.ignored(path) ? ' in the repo (git ignores it)' : ''}` });
        continue;
      }
      if (anchor && path.endsWith('.md') && this.repo.fileSet.has(path) && !this.parsed(path).anchors.has(decodeURIComponent(anchor))) {
        problems.push({ file, line, kind: 'anchor', message: `${target}: ${path} has no heading #${anchor}` });
      }
    }
    return problems;
  }

  paths(file: string): Problem[] {
    const problems: Problem[] = [];
    const md = this.parsed(file);
    const seen = new Set<string>();
    const report = (line: number, kind: Kind, message: string) => {
      const key = `${line}:${message}`;
      if (!seen.has(key)) problems.push({ file, line, kind, message });
      seen.add(key);
    };
    const checkPath = (line: number, token: string): string[] | null => {
      const resolved = this.resolve(token);
      if (resolved === null) report(line, 'path', `\`${token}\`: no such file or folder`);
      return resolved === 'skip' ? null : resolved;
    };
    const checkSymbols = (line: number, path: string, files: string[] | null, symbols: string[]) => {
      if (!files?.length) return;
      for (const symbol of symbols) {
        if (!files.some((f) => hasSymbol(this.repo.read(f), symbol))) report(line, 'symbol', `\`${symbol}\` isn't in ${path}`);
      }
    };
    // Code spans: a path alone, a path with the names it holds (`upgrades.ts firstChoices`, `meta.ts` `resetKept`), or a
    // name in a path (`LAIRS` in `src/game/areas.ts`).
    const inSpans = new Set<string>();
    for (const span of md.spans) {
      const pathish = PATHISH.exec(span.text);
      if (pathish && looksLikePath(pathish[1])) {
        const files = checkPath(span.line, pathish[1]);
        inSpans.add(`${span.line}:${pathish[1]}`);
        checkSymbols(span.line, pathish[1], files, [...(pathish[2]?.match(IDENT_G) ?? []), ...namesAfter(span.after)]);
        continue;
      }
      const named = IN_PATH.exec(span.after);
      if (IDENT.test(span.text) && named && PATHISH.test(named[1])) {
        const path = PATHISH.exec(named[1])![1];
        if (looksLikePath(path)) checkSymbols(span.line, path, this.resolveQuietly(path), [span.text.replace(/\(\)$/, '')]);
      }
    }
    // Paths in the prose and in code blocks, by their top folder: `node tools/extract.ts`, docs/perf/2026-10-15-act4.md.
    md.lines.forEach((text, i) => {
      const line = i + 1;
      const plain = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, (url) => ' '.repeat(url.length));
      for (const m of plain.matchAll(this.rooted)) {
        const end = (m.index ?? 0) + m[0].length;
        if (/^[<{$…]/.test(plain.slice(end))) continue;
        const token = m[0].replace(/[.]+$/, '');
        if (!inSpans.has(`${line}:${token}`)) checkPath(line, token);
      }
    });
    return problems;
  }

  scripts(file: string): Problem[] {
    const problems: Problem[] = [];
    this.parsed(file).lines.forEach((text, i) => {
      for (const m of text.matchAll(/\bnpm run ([\w:.-]+)/g)) {
        if (!this.scriptNames.has(m[1])) problems.push({ file, line: i + 1, kind: 'script', message: `npm run ${m[1]}: package.json has no such script` });
      }
    });
    return problems;
  }

  covers(file: string): Problem[] {
    const md = this.parsed(file);
    return (md.covers ?? [])
      .filter((glob) => !this.repo.glob(glob).length)
      .map((glob) => ({ file, line: md.coversLine, kind: 'covers' as const, message: `covers ${glob}: no file matches it` }));
  }

  /** A doc named with a heading of it, in a doc or in the code: `docs/release.md, "Who does what"`, `README.md#run`. */
  headingRefs(file: string, lines: string[]): Problem[] {
    const problems: Problem[] = [];
    lines.forEach((text, i) => {
      for (const m of text.matchAll(DOC_REF)) {
        const [, rawDoc, anchor, quoted] = m;
        // A link's target is the links check's.
        if (rawDoc.includes('<') || rawDoc.includes('*') || text.slice(0, m.index).endsWith('](')) continue;
        const doc = this.repo.fileSet.has(rawDoc) ? rawDoc : this.repo.byName.get(rawDoc)?.length === 1 ? this.repo.byName.get(rawDoc)![0] : null;
        const line = i + 1;
        if (!doc) {
          // A bare name in a doc is a path the paths check reads. The code names a doc by its path (docs/release.md) or
          // as one of the top three (README.md); a bare name there is a file it writes (findings.md, out.md).
          if (!isDoc(file) && (rawDoc.includes('/') || ROOT_DOCS.has(rawDoc))) {
            problems.push({ file, line, kind: 'link', message: `${rawDoc}: no such doc` });
          }
          continue;
        }
        const anchors = this.parsed(doc).anchors;
        if (anchor && !anchors.has(anchor.slice(1))) problems.push({ file, line, kind: 'anchor', message: `${rawDoc}${anchor}: ${doc} has no such heading` });
        // A heading may be quoted short of its end: "The cut-off: the server steps" for its "(HOR-497)" too.
        if (quoted && ![...anchors].some((a) => a.startsWith(slug(quoted)))) problems.push({ file, line, kind: 'heading', message: `${rawDoc}, "${quoted}": ${doc} has no such heading` });
      }
    });
    return problems;
  }

  index(): Problem[] {
    if (!this.repo.fileSet.has(INDEX)) return [{ file: INDEX, line: 0, kind: 'index', message: 'the docs index is missing' }];
    const linked = this.linkedFrom(INDEX).files;
    return livingDocs(this.repo)
      .filter((doc) => !UNINDEXED.has(doc) && !linked.has(doc))
      .map((doc) => ({ file: INDEX, line: 0, kind: 'index' as const, message: `${doc} is a living doc the index doesn't list` }));
  }

  codeMap(): Problem[] {
    if (!this.repo.fileSet.has(CODE_MAP)) return [{ file: CODE_MAP, line: 0, kind: 'code-map', message: 'the code map is missing' }];
    const { files, dirs } = this.linkedFrom(CODE_MAP);
    return this.repo.files
      .filter((file) => mapped(file) && !files.has(file) && ![...dirs].some((dir) => file.startsWith(`${dir}/`)))
      .map((file) => ({ file: CODE_MAP, line: 0, kind: 'code-map' as const, message: `${file} isn't in the code map: add its line` }));
  }

  /** The files and folders a doc links to. */
  private linkedFrom(doc: string) {
    const files = new Set<string>();
    const dirs = new Set<string>();
    for (const { target } of this.parsed(doc).links) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const [path] = splitAnchor(target);
      if (!path) continue;
      const resolved = posix.normalize(posix.join(posix.dirname(doc), decodeURIComponent(path))).replace(/\/$/, '');
      if (this.repo.fileSet.has(resolved)) files.add(resolved);
      else if (this.repo.dirs.has(resolved)) dirs.add(resolved);
    }
    return { files, dirs };
  }

  /**
   * The files a path names: a file or a folder's files; or 'skip' for one that can't be checked (a placeholder, an
   * extraction's or a build's, a name that may be D2's); or null for one that isn't there.
   */
  private resolve(token: string): string[] | 'skip' | null {
    if (/[<>{}$…]|\.\.\./.test(token)) return 'skip';
    const path = token.replace(/:\d+(?:-\d+)?$/, '').replace(/^\.\//, '').replace(/\/+$/, '');
    if (!path) return 'skip';
    const top = path.split('/')[0];
    const rooted = path.includes('/') ? this.repo.roots.has(top) : this.repo.fileSet.has(path);
    if (path.includes('*')) {
      const files = this.repo.glob(rooted ? path : `**/${path}`);
      // One that matches nothing is a build's or a run's (`server/dist/*.js`), or not a path of ours (`claude/hor-*`).
      if (files.length) return files;
      return !rooted || this.repo.ignored(path.replace(/\*+/g, 'x')) ? 'skip' : null;
    }
    if (rooted) {
      if (this.repo.fileSet.has(path)) return [path];
      if (this.repo.dirs.has(path)) return this.repo.glob(`${path}/**`);
      return this.repo.ignored(path) ? 'skip' : null;
    }
    const files = this.repo.files.filter((f) => f === path || f.endsWith(`/${path}`));
    if (files.length) return files;
    if ([...this.repo.dirs].some((d) => d === path || d.endsWith(`/${path}`))) return 'skip';
    return OURS.has(extname(path)) && path.split('/').every((part) => part && !part.startsWith('.')) ? null : 'skip';
  }

  private resolveQuietly(token: string): string[] | null {
    const resolved = this.resolve(token);
    return Array.isArray(resolved) ? resolved : null;
  }
}

/** A code span that's a path, maybe with a line (`:42`) and names after it: `upgrades.ts firstChoices`. */
const PATHISH = /^(?:\.\/)?([\w@.*-]+(?:\/[\w@.*-]+)*\/?)(?::\d+(?:-\d+)?)?((?:[ \t]+[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\(\))?,?)*)$/;
const IDENT = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\(\))?$/;
const IDENT_G = /[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*/g;
/** `` `LAIRS` in `src/game/areas.ts` ``: the text after the name's span. */
const IN_PATH = /^[ \t]+in[ \t]+`([^`]+)`/;
/** A doc named in text, with an anchor or a quoted heading after it. */
const DOC_REF = /(?<![\w/.-])((?:[\w-]+\/)*[\w-][\w.-]*\.md)(?![\w])(#[\w-]+)?(?:`?,?[ \t]+"([^"]+)")?/g;

/** A name that's a file's: `meta.ts`, `ko.json`. */
const FILE_NAME = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|sh|txt|ya?ml)$/;
/** A span that names a file or folder rather than a value: it has a folder in it, or a file's extension. */
const looksLikePath = (text: string) => text.includes('/') || /\.[A-Za-z][A-Za-z0-9]{0,5}$/.test(text);

/**
 * The names right after a path's span: a span of code (`` `resetKept` ``, and any more after a comma) or one bare name
 * that reads as code, not prose: CAPITALS (CLOSED, MON_U) or camelCase (loadIdleLook).
 */
function namesAfter(after: string): string[] {
  const names: string[] = [];
  let rest = after;
  let m = /^[ \t]+`([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\(\))?`/.exec(rest);
  if (!m) {
    const bare = /^[ \t]+([A-Z][A-Z0-9]*_[A-Z0-9_]+|[A-Z][A-Z0-9]{2,}|[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*)(?=$|[\s,.;:)])/.exec(rest);
    return bare ? [bare[1]] : [];
  }
  // A span that's a file starts a pair of its own: `items.ts` `GAMBLE_RARE`, `meta.ts` `gambleOn`.
  while (m && !FILE_NAME.test(m[1])) {
    names.push(m[1]);
    rest = rest.slice(m[0].length);
    m = /^,[ \t]*`([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\(\))?`/.exec(rest);
    // `meta.ts` `a`, `B` in `stage.ts`: B is stage.ts's.
    if (m && IN_PATH.test(rest.slice(m[0].length))) break;
  }
  return names;
}

/** Whether a file's text has every part of a (dotted) name as a whole word. */
function hasSymbol(text: string, symbol: string): boolean {
  return symbol.split('.').every((part) => new RegExp(`(?<![\\w$])${part.replace(/\$/g, '\\$')}(?![\\w$])`).test(text));
}

function splitAnchor(target: string): [string, string | undefined] {
  const at = target.indexOf('#');
  return at < 0 ? [target, undefined] : [target.slice(0, at), target.slice(at + 1)];
}

/** Problems as the CLI prints them: `docs/x.md:12  path  ...`. */
export function formatProblems(problems: Problem[]): string {
  return problems.map((p) => `${p.file}${p.line ? `:${p.line}` : ''}  ${p.kind}  ${p.message}`).join('\n');
}

export const _test = { namesAfter, hasSymbol };
