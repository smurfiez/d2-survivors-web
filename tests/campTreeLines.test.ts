// HOR-9327: an Assassin wearing Mosaic (+1 to Cobra Strike, Assassin only) looked at her skill tree in the camp, and
// Cobra Strike stayed grey. HOR-9296 (the owner, 9 Dec: "if you 'have' the skill it should 'be blue'") lit a line's
// skill from the strip's gear casts, which the camp sends empty: the camp's tree never lit one. The tree now reads her
// lines (gearSkills.ts treeLines), which the HUD gets in the camp as in a run.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { build, castWorld } from './castWorld.ts';
import { treeLines } from '../src/game/gearSkills.ts';
import type { SkillState } from '../src/game/types.ts';

/** An Assassin who learned none of `skillLevels` and wears its lines, with `gear`'s procs or charges. */
function assassin(skillLevels: Record<string, number>, gear: Record<string, number> = {}) {
  const world = castWorld('assassin');
  world.player.skillLevels = { ...skillLevels } as never;
  world.player.gearSkills = { ...gear };
  world.held = build({}, {}).skills as SkillState[];
  return world;
}

describe("her own class's line lights its skill in the tree, the camp's too (HOR-9327)", () => {
  test("Mosaic's +1 to Cobra Strike, unlearned: the tree's lines hold Cobra Strike at the line's level", () => {
    expect(treeLines(assassin({ cobraStrike: 1 })).map((cast) => cast.id)).toEqual(['cobraStrike']);
    expect(treeLines(assassin({ cobraStrike: 1 }))[0]).toMatchObject({ line: true, lent: false });
  });

  test('a charge of the same skill is no line: it stays the strip\'s, never lit in the tree', () => {
    expect(treeLines(assassin({}, { 'charge:cobraStrike:5': 20 }))).toEqual([]);
  });

  test('the HUD gets the lines in the camp as in a run, and the tree lights from them, not from the strip\'s gear casts', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/\n\s*treeLines: treeLines\(this\.world\),/);
    const hud = readFileSync('src/game/d2hud.ts', 'utf8');
    expect(hud).toMatch(/const lined = owned \|\| build \? undefined : this\.last\?\.treeLines\?\.find\(/);
  });
});
