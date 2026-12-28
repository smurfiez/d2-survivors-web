// Resting a skill (HOR-373): a held skill the player rests keeps its level and slot and doesn't cast until it's taken
// up again; and Howl waits until the Barbarian is in trouble, not just in a crowd.
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, SKILLS } from './castWorld.ts';
import { updateSkills } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { runTimers } from '../src/game/effects.ts';
import { applyChoice, newBuild, offerStatus } from '../src/game/upgrades.ts';
import type { SkillState, World } from '../src/game/types.ts';

void SKILLS;
const DT = 1 / 60;

/** Plays `seconds` of the world's skills (no monsters moving), returning the skills cast. */
function play(world: World, skills: SkillState[], seconds: number) {
  const cast: string[] = [];
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    world.grid.clear();
    for (const e of world.enemies) if (!e.dead) world.grid.insert(e);
    const def = updateSkills(world, { skills, passives: {} }, DT);
    if (def) cast.push(def.name);
    runTimers(world);
  }
  return cast;
}

describe('a rested skill (HOR-373)', () => {
  test("doesn't cast, keeps its level, and casts again once it's taken up", () => {
    const world = castWorld('sorceress', [dummy(120, 0)]);
    const skills: SkillState[] = [{ id: 'fireBolt', level: 3, cooldown: 0, rested: true }];
    expect(play(world, skills, 2)).toEqual([]);
    expect(skills[0].level).toBe(3);
    delete skills[0].rested;
    // Its cooldown ran out meanwhile: it casts at once.
    expect(play(world, skills, DT)).toEqual(['Fire Bolt']);
  });

  test('the others cast on as before', () => {
    const world = castWorld('sorceress', [dummy(120, 0)]);
    const skills: SkillState[] = [
      { id: 'fireBolt', level: 3, cooldown: 0, rested: true },
      { id: 'iceBolt', level: 3, cooldown: 0 },
    ];
    const cast = play(world, skills, 2);
    expect(cast).toContain('Ice Bolt');
    expect(cast).not.toContain('Fire Bolt');
  });

  test('the level-up slot row shows which are rested', () => {
    const build = newBuild(kitFor('sorceress')!);
    build.skills.push({ id: 'iceBolt', level: 1, cooldown: 0, rested: true });
    expect(offerStatus(build, []).rested).toEqual(build.skills.map((s) => s.id === 'iceBolt'));
  });

  test("a respec's new skill takes the slot but not the rest", () => {
    const build = newBuild(kitFor('sorceress')!);
    const slot = { id: 'fireBolt' as const, level: 1, cooldown: 0, rested: true };
    build.skills.push(slot);
    applyChoice(build, castWorld('sorceress', []), { type: 'respec', id: 'meteor', replaces: slot.id, level: 1, banked: 0 });
    expect(build.skills[0]).toMatchObject({ id: 'meteor' });
    expect(build.skills[0].rested).toBeFalsy();
  });
});

describe("Howl, only when he's in trouble (HOR-373)", () => {
  /** A Barbarian at `life` of his life with ten monsters round him. */
  function mobbed(life: number) {
    const ring = Array.from({ length: 10 }, (_, i) => dummy(Math.cos(i * 0.63) * 60, Math.sin(i * 0.63) * 60));
    const world = castWorld('barbarian', ring);
    world.player.life = world.player.maxLife * life;
    return world;
  }
  const howl = (): SkillState[] => [{ id: 'howl', level: 3, cooldown: 0 }];

  test('a healthy Barbarian in a crowd cuts it down: no howl', () => {
    expect(play(mobbed(1), howl(), 3)).toEqual([]);
  });

  test('mobbed and under half his life, he howls', () => {
    expect(play(mobbed(0.45), howl(), 0.1)).toEqual(['Howl']);
  });

  test("mobbed and losing life fast, he howls before he's low", () => {
    const world = mobbed(1);
    const skills = howl();
    expect(play(world, skills, 0.5)).toEqual([]);
    // A fifth of his life in a moment, still well over half.
    world.player.life = world.player.maxLife * 0.8;
    expect(play(world, skills, 0.1)).toEqual(['Howl']);
  });

  test('what he lost a while ago is forgotten', () => {
    const world = mobbed(1);
    const skills = howl();
    play(world, skills, 0.5);
    world.player.life = world.player.maxLife * 0.8;
    // No crowd as he's hurt...
    const ring = world.enemies;
    world.enemies = [];
    play(world, skills, 8);
    // ...and by the time one comes, he's no longer in trouble.
    world.enemies = ring;
    expect(play(world, skills, 0.5)).toEqual([]);
  });

  test('not mobbed, never, however hurt', () => {
    const world = castWorld('barbarian', [dummy(60, 0), dummy(-60, 0)]);
    world.player.life = world.player.maxLife * 0.2;
    expect(play(world, howl(), 2)).toEqual([]);
  });
});
