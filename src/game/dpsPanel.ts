// The HUD's damage a second (HOR-2583): what it lists under the run's rows at the top right. d2hud.ts prints it in D2's
// small font as the run's rows are printed; damageMeter.ts counts it.
import { shortNumber } from './numberText.ts';
import type { TextColor } from './ui.ts';

/** The most sources DETAILED lists, the most damage a second first: a few quiet lines. */
export const DPS_LINES = 5;

/**
 * What the HUD shows: the damage a second over the meter's window (the last few seconds) in all, and with DETAILED the
 * sources dealing the most, each with its own and its share of the window's.
 */
export interface DpsView {
  total: number;
  /** The run's peak DPS (HOR-9422, damageMeter.ts meterPeak): the highest the total has read over a full window, under it. */
  peak?: number;
  /** The training ground's (HOR-3185): the damage a second since the meter started, over every second since. */
  average?: number;
  /** The training ground's kept result (HOR-9432, trainingCompare.ts compareRows): A, and B or why there's no percentage. */
  versus?: { name: string; value: string; color: TextColor }[];
  lines: { name: string; color: TextColor; dps: number; share: number }[];
}

/** A damage a second as the HUD prints it: short past a thousand, 12.7k, 1.5M, 4.2T (numberText.ts, HOR-9160). */
export const dpsText = (dps: number) => shortNumber(dps);

/** The total's row's name, its number at the right as a source's. */
export const DPS_TOTAL = 'DPS';

/** The peak's row's name (HOR-9422), under the total. */
export const DPS_PEAK = 'Peak';

/** The training ground's average row's name (HOR-3185), under the total. */
export const DPS_AVERAGE = 'Since reset';

/** A source's number, its share of the window's after it: "756 (48%)". */
export const dpsLineText = (line: DpsView['lines'][number]) => `${dpsText(line.dps)} (${Math.round(line.share * 100)}%)`;
