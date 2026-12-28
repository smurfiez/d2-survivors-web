// HOR-9544: a Warlock wore "+N to Demonic Mastery" and "+N to Blood Oath". The passives worked (three Goatmen out at
// once), but the skill tree drew their icons grey and their hovers said "Not learned" at level 1. HOR-9296 lit a line's
// skill in blue from the HUD's tree lines (gearSkills.ts treeLines), which hold skills alone: a line's passive never
// reached the tree. The tree now also reads her lines' passives (treePassives), at the level she has them, and lights
// each as a passive she holds, its level all gear's. The Barbarian's here: the Warlock's kit needs his D2R files, and
// the lines' passives are read the same for every class.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { build, castWorld } from './castWorld.ts';
import * as gearSkills from '../src/game/gearSkills.ts';
import type { SkillState } from '../src/game/types.ts';

/** A Barbarian who learned no passive and wears `skillLevels`' lines, with +`all` to all skills. */
function barbarian(skillLevels: Record<string, number>, all = 0, gear: Record<string, number> = {}) {
  const world = castWorld('barbarian');
  world.player.skillLevels = { ...skillLevels } as never;
  world.player.gearSkills = { ...gear };
  world.player.allSkills = all;
  world.held = build({}, {}).skills as SkillState[];
  return world;
}

/** Her lines' passives as the tree gets them, or none where the game has no such list. */
function treePassives(world: ReturnType<typeof barbarian>) {
  const read = (gearSkills as Record<string, unknown>).treePassives as ((world: unknown) => unknown[]) | undefined;
  return read ? read(world) : [];
}

describe("her own class's line lights its passive in the tree, at the level it works at (HOR-9544)", () => {
  test('+10 to Iron Skin and +5 to Increased Speed, unlearned: the tree gets both, every level of each from gear', () => {
    expect(treePassives(barbarian({ ironSkin: 10, increasedSpeed: 5 }))).toEqual([
      { id: 'ironSkin', level: 0, bonus: 10 },
      { id: 'increasedSpeed', level: 0, bonus: 5 },
    ]);
  });

  test('her +all skills raise it, as they raise the passive she has from the line', () => {
    expect(treePassives(barbarian({ ironSkin: 3 }, 2))).toEqual([{ id: 'ironSkin', level: 0, bonus: 5 }]);
  });

  test("another class's passive from an oskill isn't on her tree, so the tree gets none", () => {
    expect(treePassives(barbarian({}, 0, { 'oskill:dodge': 3 }))).toEqual([]);
  });

  test('the HUD gets them in the camp as in a run, and the tree takes one as held where she has not learned it', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/\n\s*treePassives: treePassives\(this\.world\)/);
    const hud = readFileSync('src/game/d2hud.ts', 'utf8');
    expect(hud).toMatch(/const owned = loadout\.find\(\(slot\) => slot\.id === id\) \?\? \(build \? undefined : this\.last\?\.treePassives\?\.find\(/);
  });
});
