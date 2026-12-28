// HOR-3333: Raise Skeleton takes no option once Skeleton Mastery is held. Skeleton Mastery evolves Raise Skeleton into Revive, which
// keeps its pack and raises it on, but Revive raised its skeletons with no option: a point left on Raise Skeleton did
// nothing. The owner's call (27 Oct): Revive's skeletons take Raise Skeleton's option, as its own did (Legion's half
// again as many, Champion's three, Burning Dead's fire); Revive's own options stay its revived monsters'.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { ARMY_SKELETONS } from '../src/game/classes/necromancer.ts';
import { minionsOf } from '../src/game/minions.ts';
import { MOD_CARRIED } from '../src/game/skillMods.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

/** Revive cast for 20 seconds, Raise Skeleton's option `mod` on: its skeletons, their count, blow and option. */
function revived(mod: string | null) {
  const world = castWorld('necromancer', [dummy(400, 0)]);
  world.player.skillMods = mod ? { raiseSkeleton: mod } : {};
  castFor(world, build({ revive: 1 }), 20);
  const skeletons = minionsOf(world, 'skeleton');
  return { count: skeletons.length, damage: skeletons[0]?.def.damage ?? 0, mods: [...new Set(skeletons.map((m) => m.def.mod))] };
}

describe("Revive's skeletons take Raise Skeleton's option (HOR-3333)", () => {
  const plain = revived(null);

  test('with none, his whole army, no option on them', () => {
    expect(plain.count).toBe(ARMY_SKELETONS);
    expect(plain.mods).toEqual([null]);
  });

  test("Legion: half again as many, each weaker", () => {
    const legion = revived('legion');
    expect(legion.count).toBe(Math.round(ARMY_SKELETONS * 1.5));
    expect(legion.mods).toEqual(['legion']);
    expect(legion.damage).toBeLessThan(plain.damage);
  });

  test('Champion: three, each stronger', () => {
    const champion = revived('champion');
    expect(champion.count).toBe(3);
    expect(champion.mods).toEqual(['champion']);
    expect(champion.damage).toBeGreaterThan(plain.damage);
  });

  test('Burning Dead: the whole army, half its blow fire', () => {
    const burning = revived('burningDead');
    expect(burning.count).toBe(ARMY_SKELETONS);
    expect(burning.mods).toEqual(['burningDead']);
  });

  test("Revive's own options are still its revived monsters': they don't touch its skeletons", () => {
    const world = castWorld('necromancer', [dummy(400, 0)]);
    world.player.skillMods = { revive: 'champion' };
    castFor(world, build({ revive: 1 }), 20);
    expect(minionsOf(world, 'skeleton')).toHaveLength(ARMY_SKELETONS);
  });

  test("the options' box says so once Revive is held, in English and Korean", () => {
    expect(MOD_CARRIED.raiseSkeleton).toBe("Evolved: Revive's skeletons take this option");
    expect(new Translator([ko as Record<string, string>]).translate(MOD_CARRIED.raiseSkeleton!)).toBe('진화함: 부활의 해골이 이 변형을 받습니다');
    // d2hud.ts can't run under Node: its box is read as written.
    const hud = readFileSync('src/game/d2hud.ts', 'utf8');
    expect(hud).toContain("if (carried && into && this.last?.loadout.some((s) => s.kind === 'skill' && s.id === into))");
  });
});
