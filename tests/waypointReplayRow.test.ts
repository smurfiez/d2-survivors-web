// The waypoint's "Replay a cleared tier" row (HOR-1333) is always drawn once a tier is cleared (HOR-7006): it goes on
// the first tab with an offer, Act I's whenever an offer there, the farm or Uber Tristram is, and that tab also holds
// CONTINUE and the three difficulties, so a tier's two-line offers filled its nine slots and the row wasn't drawn.
import { describe, expect, test } from 'vitest';
import { fitRows, packRows, ROWS_ROOM, shortLine } from '../src/game/waypointPanel.ts';
import { REPLAY_LABEL, waypointStarts, type WaypointInput } from '../src/game/waypointStarts.ts';

const AFFIXES = 'Extra Strong, Extra Fast, Cursed, Fire Enchanted, Mana Burn';
const crowded: WaypointInput = {
  name: 'Assassin',
  saved: { act: 0, difficulty: 'Terror tier 41', level: 97, tier: true, back: null },
  open: ['normal', 'nightmare', 'hell'],
  kept: () => 97,
  terror: {
    tier: 41,
    hover: [],
    offers: [
      { act: 0, cow: false, affixes: AFFIXES },
      { act: 2, cow: true, affixes: AFFIXES },
      { act: 0, cow: false, uber: 'Uber Tristram', affixes: AFFIXES },
    ],
    replay: { max: 40, hover: () => [] },
  },
};

/** The slots a row takes: a tier's five affixes run to a second line, as waypointPanel measures them. */
const slotsOf = (line: string | undefined): number => (line === AFFIXES ? 2 : 1);

describe('the waypoint’s replay row on a crowded tab (HOR-7006)', () => {
  test('a hero who cleared 40 tiers, her offers, farm and Uber Tristram on Act I: the replay row is drawn above the close button', () => {
    const rows = waypointStarts(crowded).tabs[0].rows;
    const replay = rows.findIndex((row) => row.label === REPLAY_LABEL);
    expect(replay).toBe(rows.length - 1);
    const slots = rows.map((row) => slotsOf(row.line?.text));
    const { tops, step } = fitRows(slots);
    expect(tops).toHaveLength(rows.length);
    expect(tops[replay] + step).toBeLessThanOrEqual(ROWS_ROOM);
  });

  test('every row is drawn, none over another, the last two-line one above the close button too', () => {
    const rows = waypointStarts(crowded).tabs[0].rows;
    const slots = rows.map((row) => slotsOf(row.line?.text));
    expect(slots.reduce((a, b) => a + b)).toBeGreaterThan(9);
    const { tops, step } = fitRows(slots);
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBe(tops[i - 1] + slots[i - 1] * step);
    expect(tops[tops.length - 1] + slots[slots.length - 1] * step).toBeLessThanOrEqual(ROWS_ROOM);
    // Still tall enough for a row's 32 px icon to stand clear of the next's, near enough.
    expect(step).toBeGreaterThanOrEqual(28);
  });

  test('a tab with room keeps D2’s 36 px between rows', () => {
    const rows = waypointStarts({ ...crowded, saved: null, terror: { ...crowded.terror!, offers: [{ act: 1, cow: false, affixes: AFFIXES }] } }).tabs[1].rows;
    expect(fitRows(rows.map((row) => slotsOf(row.line?.text)))).toEqual({ tops: [0, 72], step: 36 });
  });
});

// HOR-8160: a key set's Pandemonium level and an organ set's Uber Tristram are rows beside the three offers, so Act I's
// tab may hold its offer, the farm, Matron's Den and Uber Tristram, each with up to three lines of affixes: more than the
// room, squeezed alike, printed one row's last line over the next row's name.
describe('a tab past its room (HOR-8160)', () => {
  test('rows that fit packed by their own height stand clear of each other, the last above the close button', () => {
    const needs = [33, 33, 33, 57, 75, 33];
    const { tops } = packRows(needs);
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThanOrEqual(tops[i - 1] + needs[i - 1]);
    expect(tops[tops.length - 1] + needs[needs.length - 1]).toBeLessThanOrEqual(ROWS_ROOM);
  });

  test('a line cut to fit keeps whole affixes and ends "...", the whole line kept where it fits', () => {
    const line = 'Extra Strong · Extra Fast · Mana Burn · Possessed Champions · Conviction Aura';
    expect(shortLine(line, () => true)).toBe(line);
    expect(shortLine(line, (text) => text.length <= 45)).toBe('Extra Strong · Extra Fast · Mana Burn · ...');
    expect(shortLine(line, () => false)).toBe('Extra Strong · ...');
  });
});
