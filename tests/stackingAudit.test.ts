// HOR-755: the combat audit's three small stacking rows (docs/design/2026-10-18-combat-audit.md, summary row 17),
// checked against D2 1.14d's tables by hand:
// - skills.txt Battle Orders aurastat2 item_maxhp_percent (ln34: Param3 35, Param4 3), and itemstatcost.txt's
//   item_maxhp_percent op 11, op stat1 maxhp: a share of maxhp's base value and every item's maxhp, gear's +Life with
//   it (HOR-5832, from D2 1.14d's stat list: HOR-755 read the tables alone and left +Life out).
// - shrines.txt Combat Boost: Arg0 200 ("+200% to hit, +200% min and max damage"), +% damage that adds to the rest.
// - skills.txt Resist Fire aurastat2 maxfireresist = skill('Resist Fire'.blvl): the hard points, no +skills.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { power } from '../src/game/combat.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { applyGear, gearTotals, type Mod } from '../src/game/items.ts';
import { baseLife, lendLife } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { Shrines, type ShrineTypes } from '../src/game/shrines.ts';
import type { Player, World } from '../src/game/types.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
const ring = (mods: Mod[]) => gearTotals({ ring1: { id: 'r', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Test', level: 1, mods } });

describe("Battle Orders' life is a share of her base life and gear's +Life (op 11), never of what's lent", () => {
  test('a Barbarian on 110 life with +50 Life gear: Battle Orders at 1 (+35%) adds 74, of the 210', () => {
    const p = hero('barbarian');
    expect(p.maxLife).toBe(110); // charstats.txt: (25 Vitality + 30 hpadd) × LIFE_SCALE 2
    applyGear(p, ring([{ stat: 'life', value: 50 }]), 1);
    expect(p.maxLife).toBe(210);
    expect(baseLife(p)).toBe(210);
    expect(lendLife(p, 'barbarian', 0.35)).toBe(74); // 210 × 0.35 = 73.5
    expect(p.maxLife).toBe(284);
  });

  test("gear coming and going takes its +Life's share with it; the lent life is never part of it", () => {
    const p = hero('barbarian');
    const gear = ring([{ stat: 'life', value: 50 }]);
    applyGear(p, gear, 1);
    lendLife(p, 'barbarian', 0.35);
    lendLife(p, 'druid', 0.25);
    expect(baseLife(p)).toBe(210);
    applyGear(p, gear, -1);
    expect(p.gearLife).toBe(0);
    // Each lends afresh, as their upkeep does every frame.
    expect(lendLife(p, 'barbarian', 0.35)).toBe(39);
    expect(lendLife(p, 'druid', 0.25)).toBe(28);
    expect(p.maxLife).toBe(110 + 39 + 28);
  });
});

describe("the Combat Shrine's +200% damage adds to the pool", () => {
  const types: ShrineTypes = { combat: { name: 'Combat Shrine', message: '', sound: '', duration: 96, arg: 200, rarity: 2 } };
  function shrine(p: Player) {
    const world = { player: p, time: 0, missiles: [], art: { missiles: {} } } as unknown as World;
    // No HUD in Node: the shrine's line has nowhere to go.
    (globalThis as { document?: unknown }).document ??= { getElementById: () => null };
    const s = new Shrines(types, () => false);
    (s as unknown as { startBuff(w: World, id: string): void }).startBuff(world, 'combat');
    return s;
  }

  test("a blow's pool gains 2 (it was ×2), and gear's +50% Damage adds beside it", () => {
    const p = hero('barbarian');
    applyGear(p, ring([{ stat: 'damage', value: 50 }]), 1);
    const before = power({ player: p }, 'physical');
    const s = shrine(p);
    expect(power({ player: p }, 'physical')).toBeCloseTo(before + 2, 10);
    expect(p.might).toBeCloseTo(3.5, 10);
    (s as unknown as { endBuff(): void }).endBuff();
    expect(p.might).toBeCloseTo(1.5, 10);
  });

  test("gear changing under the shrine moves only gear's share", () => {
    const p = hero('sorceress');
    const s = shrine(p);
    const gear = ring([{ stat: 'damage', value: 50 }]);
    applyGear(p, gear, 1);
    expect(p.might).toBeCloseTo(3.5, 10);
    (s as unknown as { endBuff(): void }).endBuff();
    applyGear(p, gear, -1);
    expect(p.might).toBeCloseTo(1, 10);
  });
});

describe("the resist auras' maximum resistance comes from hard points alone", () => {
  test('Resist Fire learned at 1 with +2 skills: 118% fire resistance (dm34 35-150 at 12) and +4% maximum (blvl 4), not +12%', () => {
    const p = hero('paladin');
    p.allSkills = 2;
    PASSIVES.resistFire.apply(p, 3, 0);
    expect(p.resist?.fire).toBe(118);
    expect(p.maxResist?.fire).toBe(4);
  });

  test('learning a level adds 4; +skills coming and going leave it', () => {
    const p = hero('paladin');
    PASSIVES.resistCold.apply(p, 2, 0);
    expect(p.maxResist?.cold).toBe(8);
    p.allSkills = 3;
    PASSIVES.resistCold.apply(p, 5, 2);
    expect(p.maxResist?.cold).toBe(8);
    expect(p.resist?.cold).toBe(131); // dm34 at D2 level 20: 35 + 115 × 84%
    p.allSkills = 0;
    PASSIVES.resistCold.apply(p, 2, 5);
    expect(p.maxResist?.cold).toBe(8);
    PASSIVES.resistCold.apply(p, 0, 2);
    expect(p.maxResist?.cold).toBe(0);
    expect(p.resist?.cold).toBe(0);
  });
});
