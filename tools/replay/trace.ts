/**
 * A tick's world in detail, for finding where a live game and its replay part (HOR-7090: D2S_TRACE_SUMS, onlinePlay.ts
 * and play.ts each write one a tick). Beside the checksum's sections: every plain number, string and flag of the hero,
 * of her build's skills, of each monster and of each of her summons (two levels down, nothing drawn), so the first field to differ is named,
 * not only the section whose hash it reaches later.
 */

import { appendFileSync, writeFileSync } from 'node:fs';
import { detail, lineOf } from './traceDetail.ts';

export { detail, detailHash, DRAWN, firstField, plain } from './traceDetail.ts';

/**
 * A tick's trace line, as JSON: the checksum and each of its sections (a parting names its section, HOR-7457), the
 * state, and the detail as one number; with D2S_TRACE_FULL the turn and
 * the detail too, each monster as one number (enough to name the first to part; a run's every field would be GBs), and
 * each system's state the checksum's `systems` section reads (`states`, checksum.ts sumStates: the page's own, which the
 * caller hands in), each as one number, so a parting there names its system (HOR-7457); D2S_TRACE_STATES=a,b spells
 * those systems' fields out too. D2S_TRACE_FLOOR: each pickup on the floor as one number (its kind, place, value,
 * whether it's gone, its run id), so a parting on the floor names which pickup parted (HOR-7457).
 */
export function traceLine(game: any, sum: Record<string, number>, turn: unknown, allies: readonly unknown[] = [], states: readonly (readonly [string, unknown])[] = []): string {
  return lineOf(game, sum, turn, allies, states, { floor: !!process.env.D2S_TRACE_FLOOR, full: !!process.env.D2S_TRACE_FULL, spelled: (process.env.D2S_TRACE_STATES ?? '').split(',').filter(Boolean) });
}

/** A trace written as lines, read back. */
export const readTrace = (text: string) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown> & { all: number; dh: number; state: string; turn?: string; detail?: ReturnType<typeof detail> });

/** A trace's lines into `file`, a thousand at a time: a long run's full trace is past what one string holds. */
export function writeTrace(file: string, lines: readonly string[]) {
  writeFileSync(file, '');
  for (let i = 0; i < lines.length; i += 1000) appendFileSync(file, (i ? '\n' : '') + lines.slice(i, i + 1000).join('\n'));
}
