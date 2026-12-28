// The main menu's NEWS (HOR-378): public/changelog.json's player-facing lines, newest build first, and the newest build
// of them this viewer has been shown, kept in localStorage. The menu's NEWS stone is lit while there are builds after
// that one (a first visit: the newest build); its page lists those first and the older ones under them, faded, two
// weeks back at most, and opening it marks the newest build seen. The file ships at the site's root, beside the game's
// play/ (../), on the website and in the desktop app (app://game/).

export type NoteKind = 'new' | 'fix';

export interface NoteLine {
  kind: NoteKind;
  text: string;
}

/** One build's lines in changelog.json: { build: "20261016.3", date: "2026-10-16", lines: [...] }. */
export interface ChangelogEntry {
  build: string;
  date?: string;
  lines: NoteLine[];
}

/** What the NEWS page shows, as of when changelog.json was read: the builds since the last visit, then the rest. */
export interface News {
  /** The builds since the last visit (a first visit: the newest one), newest first. */
  fresh: ChangelogEntry[];
  /** The builds before those, within the window, newest first: the page fades them. */
  older: ChangelogEntry[];
  /** False on a first visit, which counts the newest build alone as new. */
  returning: boolean;
  /** The newest build in the changelog, marked seen when the page opens. */
  latest: string;
  /** Whether the menu's NEWS stone is lit: something is fresh, and the page hasn't been opened since it was read. */
  unread: boolean;
}

/** How far back the page goes, in days before the newest build's. */
export const WINDOW_DAYS = 14;

const SEEN_KEY = 'd2-survivors/whats-new/seen';

/** A build number, 20261016.3, as [day, count]; null for anything else. */
function parseBuild(build: unknown): [number, number] | null {
  const match = typeof build === 'string' ? /^(\d{8})\.(\d+)$/.exec(build) : null;
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** Orders build numbers: negative when `a` is older than `b`. */
export function compareBuilds(a: string, b: string) {
  const [x, y] = [parseBuild(a)!, parseBuild(b)!];
  return x[0] - y[0] || x[1] - y[1];
}

/** A build's day as [year, month 1-12, day of the month]. */
function buildDay(build: string): [number, number, number] {
  const day = parseBuild(build)![0];
  return [Math.floor(day / 10000), Math.floor(day / 100) % 100, day % 100];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "16 October · Build 20261016.5": the date line over a build's lines (" · " is drawn as D2's dash). */
export function dateLine(build: string) {
  const [, month, day] = buildDay(build);
  return `${day} ${MONTHS[month - 1]} · Build ${build}`;
}

/** A build's day as a count of days, for the window. */
function dayNumber(build: string) {
  const [year, month, day] = buildDay(build);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/**
 * changelog.json's entries, newest first, keeping only what reads right: an entry needs a build number and at least
 * one line, a line a kind of "new" or "fix" and some text. Anything else (not an array, a stray field) is dropped.
 */
export function parseChangelog(json: unknown): ChangelogEntry[] {
  if (!Array.isArray(json)) return [];
  const entries: ChangelogEntry[] = [];
  for (const entry of json) {
    if (!entry || typeof entry !== 'object' || !parseBuild(entry.build) || !Array.isArray(entry.lines)) continue;
    const lines = (entry.lines as unknown[]).flatMap((line): NoteLine[] => {
      if (!line || typeof line !== 'object') return [];
      const { kind, text } = line as Record<string, unknown>;
      if ((kind !== 'new' && kind !== 'fix') || typeof text !== 'string' || !text.trim()) return [];
      return [{ kind, text: text.trim() }];
    });
    if (lines.length) entries.push({ build: entry.build, ...(typeof entry.date === 'string' ? { date: entry.date } : {}), lines });
  }
  return entries.sort((a, b) => compareBuilds(b.build, a.build));
}

/** A build's lines with its new features first, then its fixes, each kind in the changelog's order. */
function featuresFirst(entry: ChangelogEntry): ChangelogEntry {
  return { ...entry, lines: [...entry.lines.filter((l) => l.kind === 'new'), ...entry.lines.filter((l) => l.kind === 'fix')] };
}

/**
 * The page for a viewer who last saw `seen` (null: never, or unreadable): the builds after it, then the older ones,
 * all within `days` of the newest build's day. A first visit counts the newest build as the new one. Null with no
 * builds at all.
 */
export function newsSince(entries: ChangelogEntry[], seen: string | null, days = WINDOW_DAYS): News | null {
  if (!entries.length) return null;
  const latest = entries[0].build;
  const returning = seen !== null && parseBuild(seen) !== null;
  const recent = entries.filter((entry) => dayNumber(latest) - dayNumber(entry.build) <= days).map(featuresFirst);
  const isFresh = (entry: ChangelogEntry, i: number) => (returning ? compareBuilds(entry.build, seen) > 0 : i === 0);
  const fresh = recent.filter(isFresh);
  return { fresh, older: recent.filter((entry, i) => !isFresh(entry, i)), returning, latest, unread: fresh.length > 0 };
}

/** The newest build this viewer has been shown, or null (none yet, or storage off). */
export function readSeen(): string | null {
  try {
    const seen = localStorage.getItem(SEEN_KEY);
    return parseBuild(seen) ? seen : null;
  } catch {
    return null;
  }
}

/** Notes `build` as shown. Without storage (private mode, blocked) the stone is just lit again next time. */
export function markSeen(build: string) {
  try {
    localStorage.setItem(SEEN_KEY, build);
  } catch {
    // Nothing to keep it in.
  }
}

/** Opening the page: the newest build is seen, and the stone goes out for the rest of this visit. */
export function openNews(news: News) {
  markSeen(news.latest);
  news.unread = false;
}

/** Fetches changelog.json beside the page and works out this viewer's page; null on any failure or no builds. */
export async function loadNews(url = '../changelog.json'): Promise<News | null> {
  try {
    // Asked of the server every time: a deploy replaces it under the same name.
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) return null;
    return newsSince(parseChangelog(await response.json()), readSeen());
  } catch {
    return null;
  }
}
