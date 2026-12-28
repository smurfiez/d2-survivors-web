// Dodge, Avoid and Evade's words in a Terror tier run (HOR-8195): the rolls there reach Terror's 82.5% and 87.5%
// (terrorCaps.ts, HOR-5902), so the skill tree's hover and the level-up card say those numbers, where they said D2's
// 65% and 75% whatever the run. A player at Dodge's top in Terror 115 read 65% and took the cap for D2's.
import { describe, expect, test } from 'vitest';
import { kitFor } from '../src/game/classes/index.ts';
import { describeChoice, newBuild, PASSIVES } from '../src/game/upgrades.ts';

// Far up each curve: gear's +skills put a deep Amazon there.
const TOP = 60;

describe("Dodge, Avoid and Evade's text in a Terror tier run (HOR-8195)", () => {
  test("a Terror tier run's text gives Terror's tops", () => {
    expect(PASSIVES.dodge.at!(TOP, true)).toBe('You have a 82.5% chance to dodge a melee attack when attacking or standing still.');
    expect(PASSIVES.avoid.at!(TOP, true)).toBe('You have a 87.5% chance to dodge monster missiles when attacking or standing still.');
    expect(PASSIVES.evade.at!(TOP, true)).toBe('You have a 82.5% chance to dodge a melee or missile attack when walking or running.');
  });

  test("any other run's text keeps D2's tops", () => {
    expect(PASSIVES.dodge.at!(TOP)).toMatch(/ 65% /);
    expect(PASSIVES.avoid.at!(TOP)).toMatch(/ 75% /);
    expect(PASSIVES.evade.at!(TOP, false)).toMatch(/ 65% /);
  });

  test("a level-up card in a Terror tier run says Terror's number", () => {
    const build = newBuild(kitFor('amazon')!);
    expect(describeChoice({ type: 'passive', id: 'dodge', level: TOP }, build, undefined, true).text).toMatch(/ 82\.5% /);
    expect(describeChoice({ type: 'passive', id: 'dodge', level: TOP }, build).text).toMatch(/ 65% /);
  });
});
