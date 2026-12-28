// The Esc menu's pause allowance (HOR-8155, call 3 of the endgame's wiki pass): "This run may pause N more minutes and
// still rank" shows only in a run that can rank, the Pit's tiers (a replay too). Tools of the Trade, a Pandemonium
// level, Uber Tristram, the training ground and The Siege (unranked since HOR-8821) carry `world.terror` but never place
// on a board.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { pauseShown } from '../src/game/online/lines.ts';
import { tierRun } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';

type Run = Parameters<typeof pauseShown>[0];
const world = (changes: Partial<Pick<World, 'terror' | 'training' | 'craft' | 'siege'>>): Run => changes as Run;

describe("the Esc menu's pause line", () => {
  test('shows in the runs that rank: a Pit tier, its replay, a farm already offered there', () => {
    expect(pauseShown(world({ terror: tierRun(12) }))).toBe(true);
    expect(pauseShown(world({ terror: tierRun(12, [], false, true) }))).toBe(true);
    expect(pauseShown(world({ terror: tierRun(12, [], true) }))).toBe(true);
  });

  test("never where the run can't rank: The Siege (HOR-8821), Tools of the Trade, the ubers, the training ground, or no tier at all", () => {
    expect(pauseShown(world({ terror: tierRun(3), siege: {} as World['siege'] }))).toBe(false);
    expect(pauseShown(world({ terror: tierRun(100), craft: {} as World['craft'] }))).toBe(false);
    expect(pauseShown(world({ terror: tierRun(40, [], false, false, 'matron') }))).toBe(false);
    expect(pauseShown(world({ terror: tierRun(40, [], false, false, undefined, true) }))).toBe(false);
    expect(pauseShown(world({ terror: tierRun(8), training: {} as World['training'] }))).toBe(false);
    expect(pauseShown(world({}))).toBe(false);
  });

  test('the Esc menu and the 2-minute banner both ask it', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const menu = game.slice(game.indexOf('private onlineMenuLines('), game.indexOf('/** What a start asks the server for'));
    expect(menu.match(/pauseShown\(this\.world\)/g)?.length).toBe(2);
  });
});
