// How the game writes a number a player reads (HOR-9160): one rule for every screen, the HUD's, the boxes' and the
// website's. Late Terror tiers deal and hold billions and trillions, which "4164931m" and "12636248k" ran past.

/** The short form's units, each a thousand times the last, and never past T (the owner, 5 Dec: "never go above T"). */
const UNITS = ['', 'k', 'M', 'B', 'T'];
/** Each unit's worth, written out: the game's math never uses `**` or Math.log10 (simMath.ts, tools/harness seed.ts --pin-math). */
const WORTH = [1, 1e3, 1e6, 1e9, 1e12];

/** The digits a short number keeps after its point (the owner, 5 Dec: "lets show 2 decimals"), a trailing 0 dropped. */
const DECIMALS = 2;

/** How the player's region writes a number: the decimal mark and the thousands mark. */
interface Marks {
  decimal: '.' | ',';
  group: '.' | ',';
}

const ENGLISH: Marks = { decimal: '.', group: ',' };

/**
 * The marks of a locale (the owner, 5 Dec: dot or comma "according to pc regional settings"): its decimal mark, and
 * for thousands the other one. Regions that group with a space or an apostrophe (French, Swiss) take the dot or comma
 * too, as D2's fonts have those two and the translator reads them (lang/translate.ts NUMBER).
 */
export function marksOf(locale: string | undefined): Marks {
  try {
    const decimal = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal')?.value;
    return decimal === ',' ? { decimal: ',', group: '.' } : ENGLISH;
  } catch {
    return ENGLISH;
  }
}

/**
 * The player's region: the desktop app's system locale, the computer's regional format (preload.ts systemLocale,
 * the desktop shell's system locale), else the browser's language, the closest a web page gets.
 */
function regionLocale(): string | undefined {
  try {
    const app = (globalThis as { d2app?: { systemLocale?(): string | null } }).d2app;
    const system = app?.systemLocale?.();
    if (system) return system;
  } catch {
    // An older app without it: the browser's.
  }
  return typeof navigator === 'undefined' ? undefined : (navigator.languages?.[0] ?? navigator.language);
}

let marks: Marks | null = null;

/** The marks numbers are written with, read once from the player's region. */
const current = () => (marks ??= marksOf(regionLocale()));

/** Writes numbers with `locale`'s marks from now on, or the player's region's again with null: tests pin English. */
export function setNumberLocale(locale: string | null) {
  marks = locale === null ? null : marksOf(locale);
}

/** Thousands marks on a whole number's digits: 1,670,606, or 1.670.606 where the region writes so. */
const grouped = (digits: string, m: Marks) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, m.group);

/** A non-negative value with up to DECIMALS digits after the region's decimal mark, trailing zeros dropped. */
function decimals(value: number, m: Marks) {
  const [whole, fraction = ''] = value.toFixed(DECIMALS).split('.');
  const kept = fraction.replace(/0+$/, '');
  return grouped(whole, m) + (kept ? m.decimal + kept : '');
}

/**
 * A number short (the owner, 23 Oct and 5 Dec, HOR-9160): whole under a thousand, then k, M, B or T with up to two
 * decimals and no trailing zeros: 950, 1.23k, 12.74k, 345.4k, 1.5M, 12.64B, 4.16T. A value that rounds up to a thousand
 * of its unit takes the next one (999,999 is 1M, not 1000k). T is the last: past it the trillions grow, 4,164.93T.
 */
export function shortNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const m = current();
  if (n < 0) return Math.round(n) === 0 ? '0' : `-${shortNumber(-n)}`;
  if (Math.round(n) < 1000) return String(Math.round(n));
  let unit = 1;
  while (unit < UNITS.length - 1 && n >= WORTH[unit + 1]) unit++;
  const shown = (u: number) => Number((n / WORTH[u]).toFixed(DECIMALS));
  // The rounding can reach 1000 of a unit (999,999 as 1000k): the next one.
  if (shown(unit) >= 1000 && unit < UNITS.length - 1) unit++;
  return `${decimals(shown(unit), m)}${UNITS[unit]}`;
}

/** A number whole, with the region's thousands marks: 1,280, 1,670,606 (1.670.606). Past what it holds exactly, short. */
export function wholeNumber(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e21) return shortNumber(n);
  const whole = Math.round(n);
  return whole < 0 ? `-${grouped(String(-whole), current())}` : grouped(String(whole), current());
}

/**
 * A number whole with its marks while it has at most `digits` digits, short past that: a narrow box's number, whole
 * as long as it fits (9,876 with 4) and short when it wouldn't (12.35k).
 */
export function fitNumber(n: number, digits: number): string {
  return String(Math.round(Math.abs(n))).length <= digits ? wholeNumber(n) : shortNumber(n);
}

/**
 * A number as any of these wrote it, back to a number, in either region's marks: "1,670,606" and "1.670.606",
 * "12.64B" and "12,64B", "4.16T", and the older "6505k", "6,505k" and "1.5m" (a lowercase m was a million before
 * HOR-9160). A mark followed by exactly three digits groups thousands; one followed by one or two is the decimal mark,
 * as a short number keeps two at most. The run records keep the player's text, so the leaderboard's checks read it so
 * (leaderboard/legit.ts shownDamage). Null when it doesn't lead with a number.
 */
export function readNumber(text: string): number | null {
  const m = /^\s*(-?\d+(?:[.,]\d+)*)\s*([kKmMbBtT])?/.exec(text);
  if (!m) return null;
  const digits = m[1].replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.');
  return Number(digits) * WORTH[m[2] === undefined ? 0 : 'kmbt'.indexOf(m[2].toLowerCase()) + 1];
}
