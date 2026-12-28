// HOR-3915: a skill that deals damage casts at its card level (HOR-901), and gear's +skills reach its damage alone;
// the parts of one that aren't damage and are meant to grow with them read cast()'s `gear`, the level with gear's
// +skills, as its hover does: the evolved armors' miss chance, the Carrion Vine's meals, the Solar Creeper's haste.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { evolvedArmorMiss } from '../src/game/classes/sorceress.ts';
import { evolvedBoost } from '../src/game/classes/kit.ts';
import { build, castFor, castOnce, castWorld, dummy, slain } from './castWorld.ts';

afterEach(() => vi.restoreAllMocks());

const DT = 1 / 60;
const PLUS = 4;

describe("the evolved armors' miss chance grows with gear's +skills as they cast", () => {
  /** Whether a blow from beside her misses under `id` cast with `plus` +skills, every roll at `roll`. */
  const misses = (id: 'shiverArmor' | 'chillingArmor', plus: number, roll: number) => {
    const e = dummy(20, 0);
    const w = castWorld('sorceress', [e]);
    w.player.allSkills = plus;
    castOnce(w, build({ [id]: 1 }), id, DT * 2);
    e.mode = 'attack';
    drawFrom(Math.random).mockReturnValue(roll);
    return w.player.avoidHit!(w, 100);
  };

  test.each(['shiverArmor', 'chillingArmor'] as const)('%s', (id) => {
    const card = evolvedArmorMiss(id, 1);
    const raised = evolvedArmorMiss(id, 1 + PLUS);
    expect(raised).toBeGreaterThan(card);
    // A roll between the two: it lands on the card's chance, and misses on the raised one.
    const roll = (card + raised) / 2;
    expect(misses(id, 0, roll)).toBe(false);
    expect(misses(id, PLUS, roll)).toBe(true);
    // The hover says the raised one (d2hud.ts: describe at the level with gear's).
    expect(SKILLS[id].describe(1 + PLUS, 1)).toContain(`${Math.round(raised * 100)}%`);
  });
});

describe("the Druid's vines' meals grow with gear's +skills as they cast", () => {
  /** What one meal of the Carrion Vine heals him, cast with `plus` +skills. */
  const healed = (plus: number) => {
    const w = castWorld('druid', [dummy(2000, 0)]);
    w.player.allSkills = plus;
    w.player.maxLife = 1000;
    w.player.life = 1;
    let fed = false;
    castFor(w, build({ cycleOfLife: 1 }), 6, (world) => {
      // A body by him once the vine stands.
      if (!fed && world.time > 1) {
        world.enemies.push(slain(world.player.x + 40, world.player.y, 100));
        fed = true;
      }
    });
    return w.player.life - 1;
  };

  test("the Carrion Vine's heal, and its hover", () => {
    const card = healed(0);
    expect(card).toBeGreaterThan(0);
    expect(healed(PLUS) / card).toBeCloseTo(evolvedBoost(1 + PLUS), 3);
    const heal = (4 + 0.04 * 1000) * evolvedBoost(1 + PLUS);
    expect(healed(PLUS)).toBeCloseTo(heal, 3);
    expect(SKILLS.cycleOfLife.describe(1 + PLUS, 1)).toContain(`healing ${+(4 * evolvedBoost(1 + PLUS)).toFixed(1)} life plus ${+(4 * evolvedBoost(1 + PLUS)).toFixed(1)}% of maximum`);
    expect(SKILLS.cycleOfLife.describe(1)).toContain('healing 4 life plus 4% of maximum');
  });

  /** His cast speed after the Solar Creeper eats a meal, cast with `plus` +skills. */
  const hasted = (plus: number) => {
    const w = castWorld('druid', [dummy(2000, 0)]);
    w.player.allSkills = plus;
    let fed = false;
    castFor(w, build({ vines: 1 }), 6, (world) => {
      if (!fed && world.time > 1) {
        world.enemies.push(slain(world.player.x + 40, world.player.y, 100));
        fed = true;
      }
    });
    return 1 - w.player.castSpeed;
  };

  test("the Solar Creeper's haste, and its hover", () => {
    const card = hasted(0);
    expect(card).toBeGreaterThan(0);
    expect(hasted(PLUS) / card).toBeCloseTo(evolvedBoost(1 + PLUS), 3);
    expect(SKILLS.vines.describe(1 + PLUS, 1)).toContain(`speeds recharge ${+(6 * evolvedBoost(1 + PLUS)).toFixed(1)}%`);
    expect(SKILLS.vines.describe(1)).toContain('speeds recharge 6% for 5s, up to 30%');
    // All five meals' haste never past the Solar Creeper's 50%.
    expect(SKILLS.vines.describe(1 + 12, 1)).toContain('up to 50%');
  });
});
