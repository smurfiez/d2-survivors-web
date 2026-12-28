// A leaderboard name (HOR-2716): optional, set in the board's panel, checked by the game and again by the server.
// D2's rule for a character's name (2-15 letters, one hyphen or underscore, never at either end), with Korean syllables
// allowed as D2R's Korean client allows them, and a short list of slurs refused. No name, or one refused: the row shows
// the hero's class.

/** D2's: 2 to 15 characters. */
export const NAME_MIN = 2;
export const NAME_MAX = 15;

const LETTER = 'A-Za-z가-힣';
const SHAPE = new RegExp(`^[${LETTER}]+(?:[-_][${LETTER}]+)?$`);

/**
 * Slurs no name may hold anywhere, folded as `fold` folds a name (lowercase, the separator gone). Kept short on purpose:
 * slurs, not swearing. Long enough that no ordinary word holds one.
 */
const BLOCKED_ANYWHERE = ['nigger', 'nigga', 'faggot', 'retard', 'tranny', 'wetback', 'hitler', 'rapist', '병신', '장애인', '틀딱', '한남충', '김치녀'];
/** Short ones, refused only as a whole name or one of its two parts: "Grapes" and "Torpedo" are fine. */
const BLOCKED_WHOLE = ['kike', 'spic', 'chink', 'gook', 'nazi', 'rape', 'pedo', 'paedo', 'fag', 'nigr'];

/** A name folded for the list: lowercase, runs of a letter as one (so "niiigger" folds as "niger" folds). */
const squeeze = (text: string) => text.toLowerCase().replace(/(.)\1+/g, '$1');

/** Whether a name holds a blocked word. */
export function blockedName(name: string) {
  const parts = name.split(/[-_]/).map(squeeze);
  const whole = squeeze(name.replace(/[-_]/g, ''));
  if (BLOCKED_ANYWHERE.some((word) => whole.includes(squeeze(word)))) return true;
  return [whole, ...parts].some((part) => BLOCKED_WHOLE.some((word) => part === squeeze(word) || part === `${squeeze(word)}s`));
}

/** The name as it may be shown, trimmed and NFC, or null: empty, the wrong shape or length, or blocked. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFC').trim();
  const length = [...name].length;
  if (length < NAME_MIN || length > NAME_MAX || !SHAPE.test(name)) return null;
  return blockedName(name) ? null : name;
}

/** A name search's most players (HOR-4132). */
export const FIND_MOST = 20;

/** Text as a name search compares it: NFC, trimmed, lowercase. Null when it's too short or long to be any part of a name. */
export function findKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const key = raw.normalize('NFC').trim().toLowerCase();
  const length = [...key].length;
  return length < NAME_MIN || length > NAME_MAX ? null : key;
}

/**
 * The players a name search finds, from each one's name and how many runs she sent (HOR-4132): those whose name holds
 * `key` (findKey's), the name itself first, then those starting with it, then the rest; each by her runs, then her name
 * as written, then her public id; at most `most`. Any case: a substring, not only a prefix. The index and any store share it.
 */
export function findPlayers<T extends { name: string; runs: number; player?: string }>(players: Iterable<T>, key: string, most = FIND_MOST): T[] {
  // Names and ids by code point, as a database orders them, not by locale; her public id last, so two players alike
  // always come in the same order.
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const place = (name: string) => (name === key ? 0 : name.startsWith(key) ? 1 : 2);
  const found: { p: T; place: number }[] = [];
  for (const p of players) {
    const name = p.name.toLowerCase();
    if (name.includes(key)) found.push({ p, place: place(name) });
  }
  return found
    .sort((a, b) => a.place - b.place || b.p.runs - a.p.runs || cmp(a.p.name, b.p.name) || cmp(a.p.player ?? '', b.p.player ?? ''))
    .slice(0, most)
    .map((f) => f.p);
}

/** Why a name the player typed is refused, for the panel's line, or null when it's fine. */
export function nameProblem(raw: string): 'length' | 'letters' | 'blocked' | null {
  const name = raw.normalize('NFC').trim();
  const length = [...name].length;
  if (length < NAME_MIN || length > NAME_MAX) return 'length';
  if (!SHAPE.test(name)) return 'letters';
  return blockedName(name) ? 'blocked' : null;
}
