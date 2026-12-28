// HOR-7077: the Paladin's resist auras' and Salvation's Absorb option heals him a share of the element's damage he
// takes (paladin.ts struckAuras), and the character screen's Defense page lists it beside gear's Absorb.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld } from './castWorld.ts';
import { takeHit } from '../src/game/combat.ts';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { PageLine, StatPage } from '../src/game/statPages.ts';
import { CLASS_ATTRIBUTES, PASSIVES } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

/** A Paladin's world, his auras at their levels and `mods` on, after a frame of his upkeep. */
function paladin(auras: Partial<Record<keyof typeof PASSIVES, number>>, mods: Record<string, string>) {
  const world = castWorld('paladin', []);
  Object.assign(world.player, { life: 1000, maxLife: 1000 });
  for (const [id, level] of Object.entries(auras)) PASSIVES[id as keyof typeof PASSIVES].apply(world.player, level!, 0);
  world.player.skillMods = mods;
  castFor(world, build({}), 0.05);
  return world;
}

const defense = (world: World) => {
  const start = CLASS_ATTRIBUTES.paladin;
  const pages: StatPage[] = heroNumbers(world.player, { skills: [], passives: {} }, { attributes: start, start, gear: [], gold: 0 }).pages!;
  return pages.find((page) => page.title === 'Defense')!.lines.filter((l): l is Extract<PageLine, { label: string }> => 'label' in l);
};
const value = (world: World, label: string) => defense(world).find((l) => l.label === label)?.value;

describe("the Defense page lists the auras' Absorb (HOR-7077)", () => {
  test("Resist Fire's Absorb: 10% of the fire he takes, on the page", () => {
    const world = paladin({ resistFire: 5 }, { resistFire: 'absorb' });
    expect(value(world, 'Fire Absorb from Auras')).toBe('10%');
    expect(value(world, 'Cold Absorb from Auras')).toBeUndefined();
  });

  test("Salvation's Absorb adds 6% to each element, and the resist aura's on top", () => {
    const world = paladin({ salvation: 5, resistCold: 5 }, { salvation: 'absorb', resistCold: 'absorb' });
    expect(value(world, 'Fire Absorb from Auras')).toBe('6%');
    expect(value(world, 'Cold Absorb from Auras')).toBe('16%');
    expect(value(world, 'Lightning Absorb from Auras')).toBe('6%');
  });

  test('Retort, or no option, lists none', () => {
    expect(defense(paladin({ resistFire: 5 }, { resistFire: 'retort' })).some((l) => l.label.endsWith('from Auras'))).toBe(false);
    expect(defense(paladin({ resistFire: 5 }, {})).some((l) => l.label.endsWith('from Auras'))).toBe(false);
  });

  test('the page shows what a hit heals: 16% of a cold hit comes back', () => {
    const world = paladin({ salvation: 5, resistCold: 5 }, { salvation: 'absorb', resistCold: 'absorb' });
    const { player } = world;
    player.life = 500;
    const before = player.life;
    // What the hit takes before the heal, off a twin under Retort: its resistance is Absorb's (both give up 20 points),
    // and Salvation with no option gives what its Absorb does.
    const twin = paladin({ salvation: 5, resistCold: 5 }, { resistCold: 'retort' });
    twin.player.life = 500;
    takeHit(world, 100, false, 'cold');
    takeHit(twin, 100, false, 'cold');
    const lostPlain = 500 - twin.player.life;
    expect(before - player.life).toBeCloseTo(lostPlain * (1 - 0.16), 6);
  });
});
