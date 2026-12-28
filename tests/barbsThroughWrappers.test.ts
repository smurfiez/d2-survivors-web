// HOR-6514: gear Spirit of Barbs (a ring of Barbs, Wisp Projector) sent nothing back on a Necromancer or a Sorceress
// struck in melee. Its thorns answer a melee blow alone, read from Player.avoidHit's third argument, and the two
// classes' own hooks on it (necromancer.ts ironMaiden, sorceress.ts guard) called the one before them without it; and
// the Amazon's Dodge, Avoid and Evade and the Assassin's Weapon Block took its place, so a passive taken after the ring
// lost it.
import { drawFrom } from './random.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
/** A ring of Barbs: Wisp Projector's level 7 Spirit of Barbs alone. */
const BARBS_RING = { 'charge:spiritOfBarbs:7': 11 };

/** A hero of `cls` wearing a ring of Barbs and holding `skills`, played a while as a run plays her, a monster beside her. */
function wear(cls: ClassName, skills: Parameters<typeof build>[0] = {}, passives: Partial<Record<PassiveId, number>> = {}) {
  const striker = dummy(20, 0);
  const world = castWorld(cls, [striker]);
  world.player.gearSkills = { ...BARBS_RING };
  castFor(world, build(skills), 3, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
  });
  // A passive taken after the ring went on, as a level-up mid-run takes one.
  syncPassives(world.player, passives);
  return { world, striker };
}

/** What a melee blow of 100 on her from `striker` sends back, every roll held off. */
function thorns(world: World, striker: Dummy) {
  const before = striker.hits.length;
  const roll = drawFrom(Math.random).mockReturnValue(0.999999);
  try {
    world.player.avoidHit!(world, 100, striker as never);
  } finally {
    roll.mockRestore();
  }
  return striker.hits.slice(before).reduce((a, b) => a + b, 0);
}

describe('a ring of Barbs sends thorns back on every class (HOR-6514)', () => {
  test.each([
    ['necromancer', {}, {}],
    ['sorceress', { frozenArmor: 1 }, {}],
    ['amazon', {}, { dodge: 1, avoid: 1, evade: 1 }],
    ['assassin', {}, { weaponBlock: 1 }],
  ] as [ClassName, Parameters<typeof build>[0], Partial<Record<PassiveId, number>>][])('%s: as on a Paladin', (cls, skills, passives) => {
    const her = wear(cls, skills, passives);
    const paladin = wear('paladin');
    const back = thorns(her.world, her.striker);
    expect(back).toBeGreaterThan(0);
    expect(back).toBeCloseTo(thorns(paladin.world, paladin.striker), 6);
  });
});
