// The Chaos Sanctuary's seal bosses fight in a lull, as an act boss does in his lair (HOR-210), and monsters close in at
// the pace their D2 AI moves at: their walk, unless the AI runs up (HOR-211).
import { describe, expect, test } from 'vitest';
import { act4 } from '../src/game/acts/act4.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { approachVelocity } from '../src/game/bestiary.ts';
import { fieldMinimum, lull, OPENING } from '../src/game/field.ts';
import type { Enemy } from '../src/game/types.ts';

const boss = (o: Partial<Enemy> = {}) => ({ dead: false, retiring: false, ...o }) as Enemy;

describe('the seal bosses fight in a lull (HOR-210)', () => {
  test("the Sanctuary's three seal bosses, and no other event, are seals", () => {
    const seals = act4.events.filter((e) => e.type === 'superUnique' && e.seal).map((e) => e.type === 'superUnique' && e.id);
    expect(seals).toEqual(['infector-of-souls', 'lord-de-seis', 'grand-vizier-of-chaos']);
    for (const act of ACTS) if (act !== act4) expect(act.events.some((e) => e.type === 'superUnique' && e.seal)).toBe(false);
  });

  test('while a seal boss stands the field is topped up only to the opening 25, as in a lair', () => {
    expect(lull(false, [])).toBe(false);
    expect(lull(false, [boss()])).toBe(true);
    expect(fieldMinimum(5, { act: 3 }, lull(false, [boss()]))).toBe(OPENING);
    // The Infector has fallen, Lord De Seis stands.
    expect(lull(false, [boss({ dead: true }), boss()])).toBe(true);
  });

  test('then resumes once each is dead or backing off', () => {
    expect(lull(false, [boss({ dead: true }), boss({ dead: true }), boss({ retiring: true })])).toBe(false);
    expect(fieldMinimum(5, { act: 3 }, lull(false, [boss({ dead: true })]))).toBe(115);
  });

  test("the act boss's lair as before, on every difficulty (HOR-178)", () => {
    expect(lull(true, [])).toBe(true);
    expect(lull(true, [boss({ dead: true })])).toBe(true);
  });
});

describe("monsters close in at their D2 AI's pace (HOR-211)", () => {
  test('AIs that only walk up come on at their Velocity', () => {
    // Storm Casters (FingerMage): Velocity 10, Run 16. Their Run/Velocity ratio speeds up only a hurt one's escape.
    expect(approachVelocity('FingerMage', 10, 16)).toEqual({ walk: 10, chase: 10 });
    expect(approachVelocity('Megademon', 10, 16)).toEqual({ walk: 10, chase: 10 });
    expect(approachVelocity('DoomKnight', 6, 7)).toEqual({ walk: 6, chase: 6 });
    expect(approachVelocity('Regurgitator', 7, 12)).toEqual({ walk: 7, chase: 7 });
    expect(approachVelocity('VileDog', 9, 11)).toEqual({ walk: 9, chase: 9 });
    expect(approachVelocity('Minion', 7, 10)).toEqual({ walk: 7, chase: 7 });
    expect(approachVelocity('Baboon', 7, 13)).toEqual({ walk: 7, chase: 7 });
    expect(approachVelocity('HighPriest', 8, 12)).toEqual({ walk: 8, chase: 8 });
  });

  test('AIs that run at their target walk at their Velocity and chase at their Run (HOR-458)', () => {
    expect(approachVelocity('ZakarumZealot', 6, 11)).toEqual({ walk: 6, chase: 11 });
    expect(approachVelocity('CorruptArcher', 6, 9)).toEqual({ walk: 6, chase: 9 });
    expect(approachVelocity('CorruptRogue', 8, 12)).toEqual({ walk: 8, chase: 12 });
    expect(approachVelocity('Zombie', 1, 5)).toEqual({ walk: 1, chase: 5 });
  });

  test('chargers walk at their walk (their Run is their charge)', () => {
    expect(approachVelocity('Duriel', 10, 15, true)).toEqual({ walk: 10, chase: 10 });
    expect(approachVelocity('SiegeBeast', 3, 8, true)).toEqual({ walk: 3, chase: 3 });
  });

  test('Panther Women and Mosquitoes walk up with the speed-up their AI sets', () => {
    expect(approachVelocity('PantherWoman', 5, 10)).toEqual({ walk: 8.75, chase: 8.75 });
    expect(approachVelocity('Mosquito', 6, 12)).toEqual({ walk: 12, chase: 12 });
  });

  test('a monster without a Run above its walk walks', () => {
    expect(approachVelocity('Fallen', 6, 6)).toEqual({ walk: 6, chase: 6 });
    expect(approachVelocity('OblivionKnight', 8, 7)).toEqual({ walk: 8, chase: 8 });
  });
});
