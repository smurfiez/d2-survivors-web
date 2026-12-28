// The Druid's power against D2's rules (HOR-2253): his pelts take no +skills, the Vitality passive's life is an
// item's +Life (counted with gear's: since HOR-5832 every skill's +% maximum life takes its share of it, as D2's op 11
// does of an item's maxhp, lifeBase.test.ts), and Heart of Wolverine's damage joins a blow's pool.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld } from './castWorld.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { baseLife, lendLife } from '../src/game/life.ts';
import { PASSIVES, passiveBonus, syncPassives } from '../src/game/upgrades.ts';
import { physicalPool } from '../src/game/combat.ts';
import { GRIZZLY_MIGHT, spiritBoon } from '../src/game/classes/druid.ts';
import { shownDamage } from '../src/game/skillDamage.ts';

const hero = (cls: 'druid' | 'barbarian' = 'druid') => newPlayer(cls, {} as HeroView);

describe("gear's +skills never reach the Druid's pelts", () => {
  test('Ravenlore and Spirit Keeper stay at their learned level; Lycanthropy takes them', () => {
    const p = hero();
    p.allSkills = 9;
    p.treeSkills = [3, 3, 3];
    expect(passiveBonus(p, 'ravenlore')).toBe(0);
    expect(passiveBonus(p, 'spiritKeeper')).toBe(0);
    expect(passiveBonus(p, 'shapeShifting')).toBe(12);
  });

  test("a Spirit Keeper at 5 makes his spirit's boon 1.6 times, whatever +skills he wears", () => {
    const p = hero();
    p.allSkills = 12;
    syncPassives(p, { spiritKeeper: 5 });
    const plain = spiritBoon({ player: hero(), synergy: 1 }, { spirit: { kind: 'oakSage', level: 8 } }).life;
    expect(spiritBoon({ player: p, synergy: 1 }, { spirit: { kind: 'oakSage', level: 8 } }).life).toBeCloseTo(plain * 1.6, 9);
  });
});

describe("the Vitality passive's life is an item's +Life", () => {
  test("counted with gear's (Player.gearLife), and as gear's +Life a form, a spirit or Battle Orders takes its share of it", () => {
    for (const cls of ['druid', 'barbarian'] as const) {
      const p = hero(cls);
      const own = p.maxLife;
      PASSIVES.vitality.apply(p, 5, 0);
      expect(p.maxLife).toBe(own + 100);
      expect(p.gearLife).toBe(100);
      expect(baseLife(p)).toBe(own + 100);
      expect(lendLife(p, cls, 1)).toBe(own + 100);
      lendLife(p, cls, 0);
      PASSIVES.vitality.apply(p, 0, 5);
      expect(baseLife(p)).toBe(own);
    }
  });
});

describe("Heart of Wolverine's damage is Enhanced Damage in the blow's pool", () => {
  test("it adds its share to his physical pool, and his Attack Damage stays the weapon's", () => {
    const p = hero();
    const world = castWorld('druid', [], p);
    const pool = physicalPool(p);
    expect(castOnce(world, build({ heartOfWolverine: 1 }), 'heartOfWolverine', 0.2)).toBe(true);
    const boon = spiritBoon(world, { spirit: { kind: 'heartOfWolverine', level: 1 } }).damage;
    expect(boon).toBeGreaterThan(1);
    expect(p.weaponDamage).toBe(1);
    expect(physicalPool(p)).toBeCloseTo(pool + boon, 9);
  });
});

describe("Heart of Wolverine's damage adds to Summon Grizzly's on the pack", () => {
  // D2 1.14's skills.txt: Wolverine Aura's aurastat2 and Summon Grizzly's passivestat1 (on the wolves, Summon Spirit
  // Wolf's passivestat3, Grizzly's ln12) are both damagepercent, one stat on the beast: they add, as a blow's pool does.
  test.each([
    ['summonGrizzly', GRIZZLY_MIGHT],
    ['summonFenris', 0],
    ['raven', 0],
  ] as const)("%s's blow: 1 + Grizzly's + the spirit's", (id, might) => {
    const p = hero();
    const learned = build({ [id]: 1, heartOfWolverine: 1 });
    const alone = shownDamage(p, learned, { id, level: 1 })!.min;
    const world = castWorld('druid', [], p);
    expect(castOnce(world, learned, 'heartOfWolverine', 0.2)).toBe(true);
    const boon = spiritBoon(world, { spirit: { kind: 'heartOfWolverine', level: 1 } }).damage;
    expect(shownDamage(p, learned, { id, level: 1 })!.min / alone).toBeCloseTo((1 + might + boon) / (1 + might), 9);
  });
});
