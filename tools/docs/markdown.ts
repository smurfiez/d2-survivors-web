// A Markdown file read the way the docs checks need it: its headings' anchors as GitHub makes them, its links, its code
// spans, which lines are fenced code, and the `covers` line a living doc names its code with. Lines count from 1.

export interface Heading {
  line: number;
  text: string;
  anchor: string;
}

export interface Link {
  line: number;
  target: string;
}

export interface Span {
  line: number;
  /** What's between the backticks, trimmed. */
  text: string;
  /** The line's text before the span and after it. */
  before: string;
  after: string;
}

export interface Markdown {
  lines: string[];
  /** Per line: inside a fenced code block (the fences included). */
  fenced: boolean[];
  headings: Heading[];
  /** Every anchor a link can name: the headings' and any `<a id>`/`<a name>`. */
  anchors: Set<string>;
  links: Link[];
  spans: Span[];
  /** The globs of the doc's `<!-- covers: ... -->` comment, or null without one. */
  covers: string[] | null;
  coversLine: number;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const SPAN = /(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g;
const LINK = /!?\[((?:[^\][]|\[[^\]]*\])*)\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
const DEFINITION = /^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/;
const HTML_ANCHOR = /<a\s[^>]*\b(?:id|name)\s*=\s*["']([^"']+)["']/gi;
const COVERS = /<!--\s*covers:([\s\S]*?)-->/;

/** The anchor GitHub gives a heading: its text lowercased, punctuation dropped, each space a hyphen. */
export function slug(heading: string): string {
  return heading
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__|\*|\b_|_\b)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/** The line with its code spans blanked out, so a link or path written as code isn't read as one. */
export const withoutSpans = (line: string) => line.replace(SPAN, (span) => ' '.repeat(span.length));

export function parseMarkdown(text: string): Markdown {
  const lines = text.split(/\r?\n/);
  const fenced: boolean[] = [];
  const headings: Heading[] = [];
  const anchors = new Set<string>();
  const links: Link[] = [];
  const spans: Span[] = [];
  const counts = new Map<string, number>();
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const n = i + 1;
    const opens = FENCE.exec(line);
    if (fence) {
      fenced.push(true);
      if (opens && opens[1][0] === fence[0] && opens[1].length >= fence.length && !line.slice(opens[0].length).trim()) fence = null;
      return;
    }
    if (opens) {
      fence = opens[1];
      fenced.push(true);
      return;
    }
    fenced.push(false);
    for (const m of line.matchAll(SPAN)) {
      const at = m.index ?? 0;
      spans.push({ line: n, text: m[2].trim(), before: line.slice(0, at), after: line.slice(at + m[0].length) });
    }
    for (const m of line.matchAll(HTML_ANCHOR)) anchors.add(m[1]);
    const heading = HEADING.exec(line);
    if (heading) {
      const base = slug(heading[1]);
      const seen = counts.get(base) ?? 0;
      counts.set(base, seen + 1);
      const anchor = seen ? `${base}-${seen}` : base;
      headings.push({ line: n, text: heading[1], anchor });
      anchors.add(anchor);
    }
    const plain = withoutSpans(line);
    for (const m of plain.matchAll(LINK)) links.push({ line: n, target: unbracket(m[2]) });
    const definition = DEFINITION.exec(plain);
    if (definition) links.push({ line: n, target: unbracket(definition[1]) });
  });
  const covered = COVERS.exec(text);
  return {
    lines,
    fenced,
    headings,
    anchors,
    links,
    spans,
    // Globs apart by space or a line each; a comma between them is let go, a {a,b} glob's kept.
    covers: covered ? covered[1].split(/\s+/).map((glob) => glob.replace(/,$/, '')).filter(Boolean) : null,
    coversLine: covered ? text.slice(0, covered.index).split('\n').length : 0,
  };
}

const unbracket = (target: string) => (target.startsWith('<') ? target.slice(1, -1) : target);
