// HOR-4429: the Siege's boons for and from the Warlock, in his playtest. As tests/siegeBoonsArt.test.ts: a boon skill
// plays on another class's body, the same frames with its art or without (HOR-8157's rule), and it does something.
import { Texture } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { castFor, castWorld, dummy, build } from './castWorld.ts';
import { checksum } from '../src/game/checksum.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { applyGear, gearTotals } from '../src/game/items.ts';
import { minionsOf } from '../src/game/minions.ts';
import { SimRandom, useSimRandom } from '../src/game/simRandom.ts';
import { boonCharm, boonPool, boonValue, newBoons, ownerClass, pickBoon, VETTED_PASSIVES, VETTED_SKILLS } from '../src/game/siege/boons.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

vi.hoisted(() => void (process.env.D2S_WARLOCK = '1'));

const CLASSIC: ClassName[] = ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
afterEach(() => timeLockstep(false));

const anim = () => ({
  frames: Array.from({ length: 32 }, () => Array.from({ length: 16 }, () => Texture.WHITE)),
  directions: 32,
  framesPerDirection: 16,
  anchorX: 0.5,
  anchorY: 0.8,
  fps: 25,
  blend: 'normal',
});
const everything = () => new Proxy({} as Record<string, unknown>, { get: (_, key) => (typeof key === 'string' ? anim() : undefined), has: () => true });

function boonWorld(cls: ClassName, held: Record<string, number>, withArt: boolean): World {
  useSimRandom(new SimRandom(17));
  const world = castWorld(cls, [dummy(60, 0), dummy(90, 30), dummy(90, -30), dummy(140, 10), dummy(-80, 40)]);
  for (const e of world.enemies) e.life = e.maxLife = 1e6;
  if (withArt) {
    world.art.missiles = everything() as never;
    world.art.summons = everything() as never;
    world.art.anims = everything() as never;
  }
  const boons = newBoons(cls);
  for (const [id, value] of Object.entries(held))
    pickBoon(boons, { boon: { kind: VETTED_PASSIVES.includes(id as PassiveId) ? 'passive' : 'skill', id, cls: ownerClass(id)! } as never, rarity: 'rare', value });
  const charm = boonCharm(boons);
  if (charm) applyGear(world.player, gearTotals({}, [charm]), 1);
  return world;
}

function played(world: World, seconds: number) {
  const sums: string[] = [];
  castFor(world, build({}), seconds, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, 1 / 60);
    sums.push(JSON.stringify(checksum(w, { allies: minionsOf(w) })));
  });
  return sums;
}

describe('the Siege for the Warlock (HOR-4429)', () => {
  test('his skills and passives are his, found by the roster', () => {
    expect(ownerClass('abyss')).toBe('warlock');
    expect(ownerClass('teleport')).toBe('sorceress');
  });

  test('he is dealt every classic boon, and Abyss never; a classic hero is dealt Abyss', () => {
    const his = boonPool('warlock');
    for (const id of VETTED_SKILLS.filter((s) => s !== 'abyss')) expect(his.some((b) => b.kind === 'skill' && b.id === id), id).toBe(true);
    for (const id of VETTED_PASSIVES) expect(his.some((b) => b.kind === 'passive' && b.id === id), id).toBe(true);
    expect(his.some((b) => b.kind === 'skill' && b.id === 'abyss')).toBe(false);
    for (const cls of CLASSIC) expect(boonPool(cls).some((b) => b.kind === 'skill' && b.id === 'abyss'), cls).toBe(true);
  });

  test('Faster Cast Rate reaches his own D2R breakpoints', () => {
    const state = newBoons('warlock');
    expect(boonValue(state, { kind: 'fcr' }, 'normal', { fcr: 0 })).toBe(9);
    expect(boonValue(state, { kind: 'fcr' }, 'unique', { fcr: 20 })).toBe(125 - 20);
    expect(boonValue(state, { kind: 'fcr' }, 'normal', { fcr: 125 })).toBe(0);
  });

  test('Abyss on every classic body: the same frames with its art or without, and it plays', () => {
    for (const cls of CLASSIC) {
      timeLockstep(true);
      const without = played(boonWorld(cls, { abyss: 3 }, false), 4);
      expect(played(boonWorld(cls, { abyss: 3 }, true), 4), `abyss on the ${cls}`).toEqual(without);
      expect(without, `abyss does something on the ${cls}`).not.toEqual(played(boonWorld(cls, {}, false), 4));
    }
  });

  test('every classic boon skill plays on his body, the same with its art or without', () => {
    for (const id of VETTED_SKILLS.filter((s) => s !== 'abyss')) {
      timeLockstep(true);
      const without = played(boonWorld('warlock', { [id]: 3 }, false), 4);
      expect(played(boonWorld('warlock', { [id]: 3 }, true), 4), `${id} on the warlock`).toEqual(without);
      expect(without, `${id} does something on the warlock`).not.toEqual(played(boonWorld('warlock', {}, false), 4));
    }
  });

  test('every classic boon passive is held at its levels on his body', () => {
    for (const id of VETTED_PASSIVES) {
      const world = boonWorld('warlock', { [id]: 2, ...(id === 'feralRage' || id === 'shapeShifting' ? { wearwolf: 3 } : {}) }, false);
      played(world, 0.5);
      expect(world.player.passiveLevels?.[id as PassiveId], id).toBeGreaterThanOrEqual(2);
    }
  });
});
