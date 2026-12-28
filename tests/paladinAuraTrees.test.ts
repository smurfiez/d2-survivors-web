// HOR-2172: a full Paladin build was never offered +1 to his Offensive or Defensive Auras, only to Combat Skills: a
// tree's +1 was offered for a skill held on it, and his auras are passives. D2's +tree raises every skill of the tab,
// auras too, and here a tree's +1 raises its passives (upgrades.ts passiveBonus), so an aura on a tree opens its +1.
import { describe, expect, test } from 'vitest';
import { kitFor } from '../src/game/classes/index.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { SKILLS } from '../src/game/skills.ts';
import { applyChoice, heldOnTree, newBuild, passiveBonus, passiveTree, redraftRoom, sinkChoices, type Build } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

/** A Paladin holding Zeal (Combat Skills), Might (Offensive Auras) and Vigor (Defensive Auras). */
function paladin(): Build {
  const build = newBuild(kitFor('paladin')!);
  build.skills = [{ id: 'zeal', level: 8 }] as Build['skills'];
  build.passives = { might: 5, vigor: 5 };
  return build;
}

const trees = (build: Build) => sinkChoices(build).flatMap((c) => (c.type === 'tree' ? [c.name] : []));

describe("a Paladin's aura trees", () => {
  test('the auras sit on his second and third trees, and Zeal on his first', () => {
    expect(SKILLS.zeal.tree).toBe(1);
    expect(passiveTree('paladin', 'might')).toBe(2);
    expect(passiveTree('paladin', 'vigor')).toBe(3);
  });

  test('a full build is offered +1 to each tree it holds a skill or an aura on', () => {
    expect(trees(paladin())).toEqual(['Combat Skills', 'Offensive Auras', 'Defensive Auras']);
    const build = paladin();
    build.passives = { might: 5 };
    expect(trees(build)).toEqual(['Combat Skills', 'Offensive Auras']);
    // The card wears the aura's icon.
    expect(sinkChoices(build).find((c) => c.type === 'tree' && c.tree === 2)).toMatchObject({ icon: 'might' });
  });

  test('a shared passive (no tree of his) opens none', () => {
    const build = paladin();
    build.passives = { vitality: 5 } as Build['passives'];
    expect(heldOnTree(build, 2)).toBeNull();
    expect(trees(build)).toEqual(['Combat Skills']);
  });

  test('the +1 raises the aura', () => {
    const build = paladin();
    const player = newPlayer('paladin', {} as HeroView);
    const world = { player, events: [] } as unknown as World;
    const pick = sinkChoices(build).find((c) => c.type === 'tree' && c.tree === 2)!;
    const before = passiveBonus(player, 'might');
    applyChoice(build, world, pick);
    expect(passiveBonus(player, 'might')).toBe(before + 1);
  });

  test("a re-draft counts the aura trees' +1s as room", () => {
    // The same build with its aura trees' +1s all taken has three fewer picks left a tree.
    const open = paladin();
    const taken = paladin();
    taken.trees = [0, 3, 3];
    expect(redraftRoom(open) - redraftRoom(taken)).toBe(6);
  });
});
