// HOR-3187 (Discord): the summons' portraits after the mercenary's in D2's top-left corner, as D2's Hireables.cpp draws
// them from pettype.txt: one for each of the many's types with their count, one for each single one with a life bar.
import { describe, expect, test } from 'vitest';
import type { PetTypeArt } from '../src/game/hirelingArt.ts';
import { PET_TYPE_OF_GROUP, petPortraits, type Summon } from '../src/game/petPortraits.ts';

// pettype.txt 1.14's rows as the Hirelings part writes them (tools/extract-hirelings.ts).
const pet = (order: number, icon: string, counted: boolean, byClass?: Record<string, string>): PetTypeArt => ({ order, icon: `hirelings/pets/${icon}.png`, counted, life: true, ...(byClass && { byClass }) });
const PETS: Record<string, PetTypeArt> = {
  valkyrie: pet(2, 'valkarieicon', false),
  golem: pet(3, 'earthgolumicon', false, { bloodgolem: 'hirelings/pets/bloodgolumicon.png', irongolem: 'hirelings/pets/metalgolumicon.png', firegolem: 'hirelings/pets/firegolumicon.png' }),
  skeleton: pet(4, 'skeletonicon', true),
  skeletonmage: pet(5, 'skeletonmageicon', true),
  revive: pet(6, 'revivedicon', true),
  raven: { ...pet(10, 'raven', true), life: false },
  spiritwolf: pet(11, 'wolf', true),
  fenris: pet(12, 'wolf', true),
  vine: pet(14, 'plaguepoppy', false),
  grizzly: pet(15, 'bear', false),
  shadowwarrior: pet(16, 'shadowassassin', false),
};

describe("the summons' portraits (HOR-3187)", () => {
  test("the many share one portrait with their count, in pettype.txt's order; a single one has its life", () => {
    const summons: Summon[] = [
      { group: 'mage', life: 30, maxLife: 60 },
      { group: 'skeleton', life: 10, maxLife: 40 },
      { group: 'skeleton', life: 40, maxLife: 40 },
      { group: 'golem', unit: 'bloodGolem', life: 150, maxLife: 200 },
      { group: 'skeleton', life: 5, maxLife: 40 },
    ];
    expect(petPortraits(summons, PETS)).toEqual([
      { type: 'golem', icon: 'hirelings/pets/bloodgolumicon.png', count: 1, life: 0.75 },
      { type: 'skeleton', icon: 'hirelings/pets/skeletonicon.png', count: 3, life: null },
      { type: 'skeletonmage', icon: 'hirelings/pets/skeletonmageicon.png', count: 1, life: null },
    ]);
  });

  test("a Clay Golem takes the type's own icon; two Grizzlies are two portraits; each Valkyrie has her own bar (HOR-7678)", () => {
    const shown = petPortraits(
      [
        { group: 'golem', unit: 'clayGolem', life: 1, maxLife: 1 },
        { group: 'grizzly', life: 50, maxLife: 100 },
        { group: 'grizzly', life: 100, maxLife: 100 },
        { group: 'valkyrie', life: 300, maxLife: 400 },
        { group: 'valkyrie', life: 400, maxLife: 400 },
      ],
      PETS,
    );
    expect(shown.map((p) => [p.type, p.icon.split('/').pop(), p.count, p.life])).toEqual([
      ['valkyrie', 'valkarieicon.png', 1, 0.75],
      ['valkyrie', 'valkarieicon.png', 1, 1],
      ['golem', 'earthgolumicon.png', 1, 1],
      ['grizzly', 'bear.png', 1, 0.5],
      ['grizzly', 'bear.png', 1, 1],
    ]);
  });

  // HOR-7678: pettype.txt 1.14 gives spiritwolf and fenris drawhp 1 but icontype 2, as it does the skeletons, mages and
  // revives: they share one counted portrait, which stands for several units and carries no one unit's bar.
  test('the wolves share one counted portrait with no bar, as the skeletons do', () => {
    const wolves: Summon[] = [
      { group: 'spiritWolf', life: 20, maxLife: 80 },
      { group: 'spiritWolf', life: 80, maxLife: 80 },
      { group: 'direWolf', life: 100, maxLife: 200 },
    ];
    expect(petPortraits(wolves, PETS)).toEqual([
      { type: 'spiritwolf', icon: 'hirelings/pets/wolf.png', count: 2, life: null },
      { type: 'fenris', icon: 'hirelings/pets/wolf.png', count: 1, life: null },
    ]);
  });

  test('a summon with no pet type, or an extraction without the pets, shows none', () => {
    expect(petPortraits([{ group: 'conversion' }, { group: 'skeleton' }], undefined)).toEqual([]);
    expect(petPortraits([{ group: 'conversion' }], PETS)).toEqual([]);
  });

  test('every group a class raises that D2 has a pet type for maps to one the table has', () => {
    for (const type of Object.values(PET_TYPE_OF_GROUP)) expect(PETS[type], type).toBeDefined();
  });
});
