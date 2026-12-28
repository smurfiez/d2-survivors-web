// The Siege's end screen (HOR-8155): how deep the run got, in font30, then its time and what it opened, then one line of
// the run and the items taken, as a tier's cleared screen reads (endLines.ts). A death's screen is deathScreen.ts's, with
// the run's place as its tier line.
import { wholeNumber } from '../numberText.ts';
import type { TextPart } from '../ending.ts';
import type { GameOverView } from '../hud.ts';
import { clockText, siegePlace } from './siege.ts';

type Lines = GameOverView['lines'];

export interface SiegeEnd {
  name: string;
  tier: number;
  time: number;
  kills: number;
  level: number;
  earned: number;
  /** The class's best run now. */
  best: boolean;
  /** The gate fell (HOR-8740): its screen says why. */
  gate?: boolean;
  taken: TextPart[] | null;
}

/** "Terror 87 reached", "52:10 survived · a new best", The Infernal Siege's line, the run, the items taken. */
export function siegeEndLines(e: SiegeEnd): Lines {
  return [
    { text: `Terror ${e.tier} reached`, color: 'white', big: true },
    { text: `${clockText(e.time)} survived${e.best ? ' · your best' : ''}`, color: 'gold' },
    // Why the gate fell (HOR-8740): it ended with no warning or reason.
    ...(e.gate ? [{ text: GATE_REASON, color: 'grey' as const }] : []),
    { text: [e.name, `Level ${e.level}`, `${wholeNumber(e.kills)} monsters slain`, e.earned > 0 ? `+${wholeNumber(e.earned)} gold` : null].filter(Boolean).join(' · '), color: 'tan', gap: true },
    ...(e.taken?.length ? [{ text: e.taken.map((p) => p.text).join(''), color: 'white' as const, parts: e.taken }] : []),
  ];
}

/**
 * Why the gate fell, on its screen (HOR-8740; siege.ts SIEGE_RULES.gateFalls), said plainly (HOR-9026: "The field stood
 * full for a minute" read as a bug, a server kick or a bad translation, "What gate?").
 */
export const GATE_REASON = 'Monsters filled the field for a minute, so the gate fell, with your hero alive';

/** A death's tier line on its screen (deathScreen.ts tierLine): the run's place. */
export const siegeDeathLine = (place: { tier: number; time: number }, best: boolean) => `${siegePlace(place)}${best ? ' · your best' : ''}`;

/**
 * The run's place said in the camp as the blue portal brings the hero home (HOR-8735: it went there with no word of how
 * deep she got): "Terror 87 reached · 52:10 survived", " · your best" where it is.
 */
export const siegeArrivalLine = (place: { tier: number; time: number }, best: boolean) => `Terror ${place.tier} reached · ${clockText(place.time)} survived${best ? ' · your best' : ''}`;
