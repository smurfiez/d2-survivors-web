// The merc core's hooks for the Iron Wolf (HOR-1684), kept by every type: the art bank lent only his picks', and no
// hireling blocking. A kind's `swing` and `reach` are played by the types that set them (tests/mercIronWolf.test.ts).
import { describe, expect, test } from 'vitest';
import { actAs, bringMerc, mercSkillKits } from '../src/game/merc.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { blockChance, blockHit } from '../src/game/combat.ts';
import { castWorld } from './castWorld.ts';

describe('the merc core’s hooks (HOR-1684)', () => {
  test('the art bank is lent only the picks he holds; with none given, all his type casts', () => {
    expect(mercSkillKits('rogue', ['innerSight', 'fireArrow']).map(([, id]) => id)).toEqual(['fireArrow']);
    expect(mercSkillKits('rogue', ['innerSight'])).toEqual([]);
    expect(mercSkillKits('rogue').map(([, id]) => id)).toEqual(['fireArrow', 'coldArrow', 'explodingArrow', 'freezingArrow']);
    expect(mercSkillKits('rogue', ['innerSight', 'freezingArrow']).map(([, id]) => id)).toEqual(['freezingArrow']);
  });

  test('no hireling blocks, as in D2, whatever his shield', () => {
    const hero = newPlayer('paladin', {} as HeroView);
    const world = castWorld('paladin', [], hero);
    const merc = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    merc.player.block = 60;
    merc.player.stillFor = 1;
    expect(blockChance(merc.player)).toBeGreaterThan(0);
    expect(actAs(world, merc.player, () => blockHit(world))).toBe(false);
  });
});
