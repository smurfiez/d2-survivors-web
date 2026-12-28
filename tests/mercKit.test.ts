// The harness's endgame kit for the mercenary (HOR-2609, mercKit.ts): real uniques, each one he can wear in its slot
// and meets at level 90, and only the merc fighting for the class is dressed.
import { describe, expect, test } from 'vitest';
import { MERC_TYPES } from '../src/game/hire.ts';
import { mercStats } from '../src/game/merc.ts';
import { mercActiveGear, mercFits } from '../src/game/mercGear.ts';
import { debugMercGear, mercKit } from '../src/game/mercKit.ts';
import { makeUnique, type Item } from '../src/game/items.ts';

const LOADOUTS: Record<string, string[][]> = {
  rogue: [['innerSight', 'explodingArrow']],
  desert: [['jab', 'might']],
  ironWolf: [['fireBall', 'enchant']],
  barbarian: [['frenzy', 'battleCry'], ['bash', 'taunt']],
  frostGrump: [['arcticBlast', 'maul']],
};

describe('the endgame kit (mercKit)', () => {
  for (const type of MERC_TYPES) {
    for (const picks of LOADOUTS[type]) {
      test(`a ${type} with ${picks.join(' and ')}: every piece fits its slot and works on him at 90`, () => {
        const kit = mercKit(type, picks);
        const worn = Object.fromEntries(Object.entries(kit).map(([slot, piece]) => [slot, makeUnique(piece, 99, 99)])) as Record<string, Item>;
        expect(Object.keys(worn)).toEqual(expect.arrayContaining(['weapon', 'head', 'body']));
        for (const [slot, item] of Object.entries(worn)) expect(mercFits(type, item, slot as never), `${item.name} in ${slot}`).toBe(true);
        const s = mercStats(type, 90);
        const active = mercActiveGear(worn, { level: s.level, strength: s.strength, dexterity: s.dexterity });
        expect(Object.keys(active).sort()).toEqual(Object.keys(worn).sort());
      });
    }
  }
});

describe('?mercgear=endgame (debugMercGear)', () => {
  test('dresses the class’s fighting merc over what he wore, and leaves the one waiting with Kashya alone', () => {
    const save = {
      mercs: {
        paladin: {
          active: 'rogue' as const,
          hired: { rogue: { picks: ['innerSight', 'explodingArrow'], worn: {} }, desert: { picks: ['jab', 'might'], worn: {} } },
        },
      },
    };
    expect(debugMercGear(save, 'paladin')).toBe(true);
    expect(save.mercs.paladin.hired.rogue.worn).toMatchObject({ weapon: { name: 'Windforce' }, head: { name: "Andariel's Visage" }, body: { name: 'Shaftstop' } });
    expect(save.mercs.paladin.hired.desert.worn).toEqual({});
  });

  test('with no merc hired for the class, nothing', () => {
    expect(debugMercGear({ mercs: {} }, 'sorceress')).toBe(false);
  });
});
