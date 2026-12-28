// The field's size and makeup (HOR-208): the floor the Director keeps up, the share of it that may fight from afar, what
// becomes of monsters left behind, and the probe's census of it.
import { describe, expect, test } from 'vitest';
import { census } from '../src/game/balanceProbe.ts';
import type { Behaviour, MonsterType } from '../src/game/bestiary.ts';
import { keepsDistance } from '../src/game/bestiary.ts';
import { MAX_ENEMIES } from '../src/game/config.ts';
import {
  countField,
  fieldMinimum,
  CONTINUED_FROM,
  FLOORS,
  FIRST_FLOOR,
  FIRST_RANGED,
  fromAfar,
  leftBehind,
  OPENING,
  openingBatch,
  openingFloor,
  openingRangedCap,
  opensThick,
  RANGED_FLOOR,
  rangedCap,
  rangedFull,
} from '../src/game/field.ts';
import type { Enemy } from '../src/game/types.ts';

const type = (behaviour: Behaviour, melee = 1) => ({ behaviour, melee: Array(melee).fill({}) }) as unknown as MonsterType;
const stormCaster = type('ranged');
const oblivionKnight = type('knight');
const doomKnight = type('melee');
const venomLord = type('breather');
const monster = (t: MonsterType, o: Partial<Enemy> = {}) => ({ type: t, dead: false, rank: 'normal', retiring: false, ...o }) as Enemy;

describe('who keeps its distance', () => {
  test('archers, casters, Oblivion Knights; not what walks up and hits', () => {
    expect(keepsDistance(stormCaster)).toBe(true);
    expect(keepsDistance(oblivionKnight)).toBe(true);
    expect(keepsDistance(type('shaman'))).toBe(true);
    expect(keepsDistance(type('imp'))).toBe(true);
    expect(keepsDistance(doomKnight)).toBe(false);
    expect(keepsDistance(venomLord)).toBe(false);
    expect(keepsDistance(type('spitter'))).toBe(false);
    // An Ancient keeps its distance only when it has no swing.
    expect(keepsDistance(type('ancient', 0))).toBe(true);
    expect(keepsDistance(type('ancient'))).toBe(false);
  });
});

describe("the field's floor", () => {
  const actI = { act: 0 };
  test('each act opens thicker than the last and climbs to its peak by 5:00 (HOR-454)', () => {
    const byMinute = (act: number) => [0, 1, 2, 3, 4, 5, 6].map((m) => fieldMinimum(m, { act }));
    // Act I: HOR-452's first two minutes (openingFloor brings 8 up to these), then on to 80.
    expect(byMinute(0)).toEqual([25, 38, 51, 61, 70, 80, 80]);
    expect(byMinute(1)).toEqual([45, 54, 63, 72, 81, 90, 90]);
    expect(byMinute(2)).toEqual([60, 70, 80, 90, 100, 110, 110]);
    expect(byMinute(3)).toEqual([70, 79, 88, 97, 106, 115, 115]);
    expect(byMinute(4)).toEqual([80, 89, 98, 107, 116, 125, 125]);
    expect(FLOORS[0][0]).toBe(FIRST_FLOOR);
    for (let act = 1; act < FLOORS.length; act++) expect(FLOORS[act][0]).toBeGreaterThan(FLOORS[act - 1][0]);
    expect(Math.max(...FLOORS.map(([, peak]) => peak))).toBeLessThan(MAX_ENEMIES - 60);
  });

  test("a continued difficulty's acts open at Act III's floor", () => {
    expect(fieldMinimum(0, { act: 0, continued: true })).toBe(60);
    expect(fieldMinimum(5, { act: 1, continued: true })).toBe(110);
    expect(fieldMinimum(0, { act: 3, continued: true })).toBe(70);
  });

  test('25 in a lair; the Cow Level as before: 25, 13 more a minute, short of the cap', () => {
    expect(fieldMinimum(5, actI, true)).toBe(OPENING);
    expect(fieldMinimum(5, { act: 4 }, true)).toBe(OPENING);
    expect(fieldMinimum(0, { act: 2, farm: true })).toBe(OPENING);
    expect(fieldMinimum(5, { act: 0, farm: true })).toBe(90);
    expect(fieldMinimum(60, { act: 0, farm: true })).toBe(MAX_ENEMIES - 60);
  });
});

describe("Act I's gentle first minute (HOR-452)", () => {
  const floor = (s: number) => openingFloor(s, fieldMinimum(Math.floor(s / 60), { act: 0 }));
  const cap = (s: number) => openingRangedCap(s, rangedCap(floor(s)));

  test('a handful of walkers for the first minute, the floor climbing to its own by 2:00', () => {
    expect(FIRST_FLOOR).toBe(8);
    expect(floor(0)).toBe(8);
    expect(floor(59)).toBe(8);
    // At 1:00 the floor would be 38; it climbs there from 8 over the second minute.
    expect(floor(90)).toBe(Math.round(8 + (38 - 8) / 2));
    expect(floor(120)).toBe(fieldMinimum(2, { act: 0 }));
    expect(floor(300)).toBe(fieldMinimum(5, { act: 0 }));
  });

  test('nothing that fights from afar for 30 s, two until 1:00, the whole cap by 2:00', () => {
    expect(cap(0)).toBe(0);
    expect(cap(29)).toBe(0);
    expect(cap(30)).toBe(FIRST_RANGED);
    expect(cap(59)).toBe(2);
    expect(cap(90)).toBe(Math.round(2 + (RANGED_FLOOR - 2) / 2));
    expect(cap(120)).toBe(RANGED_FLOOR);
  });

  test('no batches on top of the floor until 1:00', () => {
    expect(openingBatch(0, 1)).toBe(0);
    expect(openingBatch(59, 1)).toBe(0);
    expect(openingBatch(60, 1)).toBe(1);
  });

  test('any other act, or the Cow Level, is left as it was', () => {
    expect(openingFloor(Infinity, OPENING)).toBe(OPENING);
    expect(openingRangedCap(Infinity, RANGED_FLOOR)).toBe(RANGED_FLOOR);
    expect(openingBatch(Infinity, 2)).toBe(2);
  });
});

describe('the share of the field that may keep its distance', () => {
  test('a third of the floor, never under 30: Act V up to 42', () => {
    expect(rangedCap(fieldMinimum(0, { act: 0 }))).toBe(RANGED_FLOOR);
    expect(rangedCap(fieldMinimum(5, { act: 1 }))).toBe(30);
    expect(rangedCap(fieldMinimum(5, { act: 3 }))).toBe(38);
    expect(rangedCap(fieldMinimum(5, { act: 4 }))).toBe(42);
    // The Cow Level's floor climbs on by its clock: its casters scale with it.
    expect(rangedCap(fieldMinimum(60, { act: 0, farm: true }))).toBe(130);
  });

  test('counts the standing monsters, and those fighting from afar unless backing off', () => {
    const field = [
      monster(stormCaster),
      monster(stormCaster, { retiring: true }),
      monster(stormCaster, { dead: true }),
      monster(oblivionKnight, { rank: 'champion' }),
      monster(doomKnight),
      monster(venomLord),
      monster(type('prop', 0), { rank: 'breakable' }),
    ];
    expect(countField(field)).toEqual({ alive: 5, ranged: 3 });
  });

  test('the cap counts the Megademons too: they breathe their Inferno from afar', () => {
    expect(fromAfar(venomLord)).toBe(true);
    expect(fromAfar(stormCaster)).toBe(true);
    expect(fromAfar(doomKnight)).toBe(false);
    expect(countField([monster(venomLord), monster(doomKnight)])).toEqual({ alive: 2, ranged: 1 });
  });

  test('a caster pick waits while the field holds its cap; one that walks up still comes', () => {
    expect(rangedFull(stormCaster, 29, 30)).toBe(false);
    expect(rangedFull(stormCaster, 30, 30)).toBe(true);
    expect(rangedFull(oblivionKnight, 31, 30)).toBe(true);
    expect(rangedFull(venomLord, 30, 30)).toBe(true);
    expect(rangedFull(doomKnight, 80, 30)).toBe(false);
    expect(rangedFull(type('spitter'), 80, 30)).toBe(false);
  });
});

describe('monsters left behind', () => {
  // An 800×600 view: 500 px from its centre to a corner.
  const view = 500;
  const at = (t: MonsterType, o: Partial<Enemy> = {}) => ({ type: t, rank: 'normal', heading: null, ...o }) as Enemy;

  test('within two view radii, nothing happens', () => {
    expect(leftBehind(at(stormCaster), 999, view)).toBeNull();
    expect(leftBehind(at(type('prop', 0), { rank: 'breakable' }), 600, view)).toBeNull();
  });

  test('past them, walking up or keeping its distance alike, it comes back in on the far side of the hero', () => {
    expect(leftBehind(at(doomKnight), 1001, view)).toBe('return');
    expect(leftBehind(at(stormCaster), 1001, view)).toBe('return');
    expect(leftBehind(at(oblivionKnight, { rank: 'boss' }), 1500, view)).toBe('return');
    // A unique's nest (Coldworm) follows; ordinary nests and eggs don't.
    expect(leftBehind(at(type('nest', 0), { rank: 'boss' }), 1500, view)).toBe('return');
  });

  test('a monster put to flight, blinded or confused walks along a heading but comes back, unlike a swarm (HOR-713)', () => {
    expect(leftBehind(at(doomKnight, { heading: { x: 1, y: 0 } }), 1001, view)).toBe('return');
    expect(leftBehind(at(doomKnight, { heading: { x: 1, y: 0 }, rank: 'champion' }), 1500, view)).toBe('return');
  });

  test('props, swarms, and ordinary nests and eggs are dropped', () => {
    expect(leftBehind(at(type('prop', 0), { rank: 'breakable' }), 1001, view)).toBe('drop');
    expect(leftBehind(at(type('hawk'), { heading: { x: 1, y: 0 }, swarm: true }), 1001, view)).toBe('drop');
    expect(leftBehind(at(type('nest', 0)), 1001, view)).toBe('drop');
    expect(leftBehind(at(type('egg', 0)), 1001, view)).toBe('drop');
  });
});

describe("the probe's census of the field", () => {
  test('counts by monster, ranged or not, in view or out; not props, the dead or those backing off', () => {
    const named = (t: MonsterType, name: string) => ({ ...t, name }) as MonsterType;
    const caster = named(stormCaster, 'Storm Caster');
    const knight = named(doomKnight, 'Doom Knight');
    const enemies = [
      monster(caster, { x: 100, y: 0 }),
      monster(caster, { x: 900, y: 0 }),
      monster(caster, { x: 0, y: 350 }),
      monster(knight, { x: -50, y: 50 }),
      monster(knight, { x: 50, y: 0, retiring: true }),
      monster(knight, { x: 50, y: 0, dead: true }),
      monster(named(type('prop', 0), 'Barrel'), { x: 10, y: 0, rank: 'breakable' }),
    ];
    const s = census({ enemies, player: { x: 0, y: 0 }, view: { halfW: 400, halfH: 300 }, time: 125.4, act: 3, actStart: 60 } as never);
    expect(s).toEqual({ t: 125, act: 4, at: 65, alive: 4, ranged: 3, on: 2, rangedOn: 1, kinds: { 'Storm Caster': [1, 2], 'Doom Knight': [1, 0] } });
  });
});

describe("HOR-875: only Normal's fresh Act I opens gently", () => {
  test('a fresh Nightmare or Hell run opens thick, as a run past Baal does; a fresh Normal run gently', () => {
    expect(opensThick('normal', false)).toBe(false);
    expect(opensThick('normal', true)).toBe(true);
    expect(opensThick('nightmare', false)).toBe(true);
    expect(opensThick('hell', false)).toBe(true);
    // Its Act I opens at Act III's floor, with no gentle minute on top (openingFloor at Infinity).
    expect(openingFloor(Infinity, fieldMinimum(0, { act: 0, continued: opensThick('hell', false) }))).toBe(FLOORS[CONTINUED_FROM][0]);
    expect(fieldMinimum(0, { act: 0, continued: opensThick('normal', false) })).toBeLessThan(FLOORS[CONTINUED_FROM][0]);
  });
});
