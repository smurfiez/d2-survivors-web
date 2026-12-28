// The victory lines (HOR-3126, the user's of 25 Oct: "there's a lot of info"): Baal's two screens, read at a glance over
// the dimmed run, each leading with its one result in font30 (the five acts' time), then what it opened, then one short
// line of the run, and the items taken. A Terror tier's clear has no screen since its portals (HOR-8286): its time and
// what it opened in one gold line as they open (tierClearBanner), a fast clear's tiers ahead (HOR-2134, rules.ts
// FAST_CLEARS) said there. The death screen's are deathScreen.ts's.
import { wholeNumber } from './numberText.ts';
import { formatTime, type GameOverView } from './hud.ts';
import { FAST_CLEARS } from '../leaderboard/rules.ts';
import type { TextPart } from './ending.ts';

type Lines = GameOverView['lines'];

/** The run's line in tan: its parts joined by " · ", none empty. */
const runLine = (parts: (string | null)[]): Lines[number] => ({ text: parts.filter(Boolean).join(' · '), color: 'tan' });

/** The items taken (ending.ts), a line in their colours; none with none. */
const takenLine = (taken: TextPart[] | null): Lines => (taken?.length ? [{ text: taken.map((p) => p.text).join(''), color: 'white', parts: taken }] : []);

const gold = (earned: number) => (earned > 0 ? `+${wholeNumber(earned)} gold` : null);

/** What a tier's clear opened: "Terror 8 is open.", a fast one's "Terror 9 is open, 2 tiers ahead.", a replay's "Terror 50 stays open." and an uber's below the tier open "Terror 200 stays open." (HOR-6485) */
export function openedLine(done: { tier: number; open: number; replay?: true; below?: true }) {
  if (done.replay) return `A replay opens no tier. Terror ${done.open} stays open.`;
  // An uber's run past terror.ts UBER_TIER_CAP (HOR-6485), below the tier open.
  if (done.below) return `Terror ${done.open} stays open.`;
  const ahead = done.open - done.tier;
  return ahead > 1 ? `Terror ${done.open} is open, ${ahead} tiers ahead.` : `Terror ${done.open} is open.`;
}

/**
 * A Terror tier's clear as its portals open (HOR-8286, Game.ts openExits), its cleared screen's two first lines in one,
 * with why it opened what it did (HOR-8735, a player on the beta couldn't tell why two tiers had opened): a fast clear names the time it beat, "Cleared in 4:12, under 5:00 · Terror 10 is open,
 * 2 tiers ahead."; a climb's slow one the time it missed, "Cleared in 5:40 · Terror 9 is open. Under 5:00 opens 2
 * tiers." (rules.ts FAST_CLEARS). A replay, an uber's (`noJump`: his clear opens the next tier alone, HOR-6643) or one
 * below the tier open says no time.
 */
export function tierClearBanner(c: { tier: number; open: number; replay?: true; below?: true; time: number; noJump?: boolean }) {
  const time = formatTime(c.time);
  if (c.replay || c.below || c.noJump) return `Cleared in ${time} · ${openedLine(c)}`;
  const ahead = c.open - c.tier;
  const beat = FAST_CLEARS.find((f) => f.jump === ahead);
  if (beat) return `Cleared in ${time}, under ${formatTime(beat.under)} · Terror ${c.open} is open, ${ahead} tiers ahead.`;
  const slowest = FAST_CLEARS.reduce((a, b) => (b.under > a.under ? b : a));
  return `Cleared in ${time} · Terror ${c.open} is open. Under ${formatTime(slowest.under)} opens ${slowest.jump} tiers.`;
}

/**
 * The fast clear still in reach `seconds` into a tier, a row under the HUD's clock (HOR-8735): "Clear by 3:30: +3
 * tiers", then "Clear by 5:00: +2 tiers", then none. In whole seconds, as the clear is held to them (rules.ts
 * tierJump).
 */
export function fastClearRow(seconds: number): string | null {
  const next = FAST_CLEARS.find((f) => Math.floor(seconds) < f.under);
  return next ? `Clear by ${formatTime(next.under)}: +${next.jump} tiers` : null;
}

export interface BaalClear {
  time: number;
  /** The difficulty's name: "Normal", "Nightmare", "Hell". */
  difficulty: string;
  level: number;
  /** Through the portal, past the way on: the run's kills and gold; unset on the screen at his fall. */
  kills?: number;
  earned?: number;
  /** What opened, in gold: the hero kept for the next difficulty, or the difficulty itself. */
  opened: string | null;
  taken: TextPart[] | null;
}

/** Baal's screens: "All five acts in 28:40", what opened, the run, the items taken. */
export function baalLines(b: BaalClear): Lines {
  return [
    { text: `All five acts in ${formatTime(b.time)}`, color: 'white', big: true },
    ...(b.opened ? [{ text: b.opened, color: 'gold' as const }] : []),
    { ...runLine([b.difficulty, `Level ${b.level}`, b.kills !== undefined ? `${wholeNumber(b.kills)} monsters slain` : null, b.earned !== undefined ? gold(b.earned) : null]), gap: true },
    ...takenLine(b.taken),
  ];
}

/** The plain card's text (hud.ts showGameOver): the lines in a row. */
export const summaryOf = (lines: Lines) => lines.map((l) => l.text).join(' ');
