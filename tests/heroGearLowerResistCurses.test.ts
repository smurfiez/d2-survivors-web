// HOR-9471: an Amazon's gear "chance to cast Lower Resist when you hit" lowered every monster's resistances (her passive,
// HOR-1028) but laid no curse on any monster: no D2 Lower Resist overlay, and its art never loaded for her run, so a bow
// Amazon never saw it land. D2 1.14d casts the curse on the one struck and every monster within its reach (skills.txt
// Lower Resist aurarangecalc ln12, srvdofunc 30), with its overlay (overlay.txt curselowerresist), for its length; her
// hireling's does (HOR-9193, HOR-5980).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy } from './castWorld.ts';
import { cursedWith } from '../src/game/afflictions.ts';
import { lowerResistD2, lowerResistRadius } from '../src/game/classes/necromancer.ts';
import { resistance } from '../src/game/combat.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { gearCurseOverlays, updateGearSkills } from '../src/game/gearSkills.ts';
import { applyGear, gearTotals, type Item, type StatId } from '../src/game/items.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** An Amazon wearing a bow with `stat` at 100%, monsters at `xs` along a line; she strikes the first. */
function strike(stat: string, xs: number[]) {
  const hero = newPlayer('amazon', {} as HeroView);
  hero.level = 60;
  const weapon: Item = { id: 'w', base: 'Long Bow', type: 'weapon', rarity: 'unique', name: 'Test', level: 60, mods: [{ stat: stat as StatId, value: 100 }] };
  applyGear(hero, gearTotals({ weapon }), 1);
  const monsters = xs.map((x) => dummy(x, 0));
  const world = castWorld('amazon', monsters, hero);
  for (const e of monsters) world.grid.insert(e);
  rollProcs(world, 'hit', monsters[0]);
  updateGearSkills(world, DT);
  syncPassives(world.player, {});
  return { world, monsters, hero };
}

describe("an Amazon's gear Lower Resist on striking", () => {
  test("level 7: D2's curse and overlay on the one struck and its neighbours within D2's reach, none beyond", () => {
    const reach = lowerResistRadius(7);
    const { world, monsters, hero } = strike('proc:hit:lowerResist:7', [0, reach - 20, reach + 40]);
    // Her passive still lowers every monster's resistances, as before (no balance change).
    expect(hero.lowerResist).toBe(lowerResistD2(7));
    expect(monsters.map((e) => cursedWith(world, e, 'curselowerresist'))).toEqual([true, true, false]);
    // Her passive stays what lowers them: the cursed and the uncursed resist alike, and the curse notes no lowering of
    // its own for combat.ts canHurt, which takes her own Lower Resist off already (it would count twice).
    expect(resistance(world, monsters[0], 'fire')).toBe(resistance(world, monsters[2], 'fire'));
    expect(monsters.map((e) => e.lowered?.resist)).toEqual([undefined, undefined, undefined]);
    expect(world.dealt?.curse.fire ?? 0).toBe(0);
  });

  test('a charge of it curses the nearest and its neighbours as it casts', () => {
    const { world, monsters } = strike('charge:lowerResist:7', [40, 120, lowerResistRadius(7) + 200]);
    expect(monsters.map((e) => cursedWith(world, e, 'curselowerresist'))).toEqual([true, true, false]);
  });

  test("its overlay's art is lent to her run for a proc or a charge of it, and none for other gear", () => {
    const hero = newPlayer('amazon', {} as HeroView);
    const wear = (stat: string) => {
      const weapon: Item = { id: 'w', base: 'Long Bow', type: 'weapon', rarity: 'unique', name: 'Test', level: 60, mods: [{ stat: stat as StatId, value: 10 }] };
      applyGear(hero, gearTotals({ weapon }), 1);
      const art = gearCurseOverlays(hero);
      applyGear(hero, gearTotals({ weapon }), -1);
      return art;
    };
    expect(wear('proc:hit:lowerResist:7')).toEqual(['curselowerresist']);
    expect(wear('charge:lowerResist:7')).toEqual(['curselowerresist']);
    expect(wear('proc:hit:frostNova:7')).toEqual([]);
  });
});
