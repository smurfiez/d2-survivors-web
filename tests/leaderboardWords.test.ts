// HOR-3905 (the owner, 27 Oct): the leaderboard's standing, unranked and refusal lines name the hero "this hero", "your
// <class>" or the hero's name, never "her" or "she": a hero is any class, played by anyone (docs/writing.md).
import { describe, expect, test } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { buildMarks } from '../src/game/leaderboardInspect.ts';
import { FLAG_SHORT, HERO_WHY, notRanked, PENDING, ODD_LINE, standingMarks, standingText, WHY_SHORT, youRows } from '../src/game/leaderboardView.ts';
import type { Standing } from '../src/game/saveCheck.ts';
import { UNRANKED_AGAIN } from '../src/game/waypointPanel.ts';
import { FLAG_TEXT as WEB_FLAGS, LB_TEXT, WHY_TEXT } from '../src/landing/lbText.ts';
import { FLAG_TEXT } from '../src/leaderboard/integrity.ts';
import { REASON_TEXT } from '../src/leaderboard/legit.ts';

const ring = { name: 'Ring of Strength' } as Item;
const STANDINGS: Standing[] = [
  { counts: true },
  { counts: false, why: 'gear', item: ring, merc: false },
  { counts: false, why: 'gear', item: ring, merc: true },
  { counts: false, why: 'gear', item: ring, merc: false, charm: true },
  { counts: false, why: 'points', points: 4300, most: 315, level: 60 },
  { counts: false, why: 'build' },
  { counts: false, why: 'other', cls: 'amazon', retired: true },
  { counts: false, why: 'other', cls: 'amazon', retired: false },
  { counts: false, why: 'edited' },
  ...(['edited', 'restored', 'offline', 'dead'] as const).map((mark): Standing => ({ counts: false, why: 'unranked', mark })),
];

/** Every line the game and the website say of a hero's standing, a run's flags and why a run or hero isn't ranked. */
function lines(): string[] {
  const out = [...Object.values(FLAG_SHORT), ...Object.values(WHY_SHORT), ...Object.values(HERO_WHY), ODD_LINE, PENDING, notRanked(true), notRanked(false), UNRANKED_AGAIN];
  for (const of of STANDINGS) {
    const text = standingText(of, 'sorceress');
    out.push(text.why, text.fix ?? '', text.short ?? '', ...standingMarks(of, 'sorceress').map((l) => l.text));
  }
  for (const row of youRows({ name: null })) out.push(row.label, row.line?.text ?? '', ...row.hover.map((l) => l.text));
  out.push(...buildMarks({ flags: ['points'], notes: ['imported'], mode: 'hc', unverified: ['offline'] }).map((m) => m.text));
  out.push(...Object.values(WEB_FLAGS.en), ...Object.values(WHY_TEXT.en), ...Object.values(LB_TEXT.en), ...Object.values(FLAG_TEXT), ...Object.values(REASON_TEXT));
  return out;
}

describe('the leaderboard names the hero, never "her" (HOR-3905)', () => {
  test('in English', () => {
    expect(lines().filter((l) => /\b(she|her|hers|herself)\b/i.test(l))).toEqual([]);
  });

  test('in Korean, on the website', () => {
    const ko = [...Object.values(WEB_FLAGS.ko), ...Object.values(WHY_TEXT.ko), ...Object.values(LB_TEXT.ko)];
    expect(ko.filter((l) => l.includes('그녀'))).toEqual([]);
  });
});
