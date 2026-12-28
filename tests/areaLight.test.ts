// HOR-4915: the field lights as D2 1.14d does. Each area takes levels.txt's Intensity in its Red/Green/Blue where they
// aren't all 0, held to about two fifths of full (the dungeons, the City of the Damned); else its act's day, Act V's held to 170
// and the Arreat Summit at 200. Monsters light the floor at monstats2 Light, every unique at 7 in its colour; the field's
// braziers, torches and shrines at half objects.txt's Lit (docs/reference/runs.md).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { actStretches } from '../src/game/terrain.ts';
import { areaAmbient, DUNGEON_FLOOR, lightOf, monsterLight, type AreaLights } from '../src/game/lighting.ts';
import type { MonsterType } from '../src/game/bestiary.ts';

const white = (intensity: number) => ({ intensity, red: 255, green: 255, blue: 255 });
// levels.txt's own rows for these areas, as tools/extract-scenery.ts files them.
const LIGHTS: AreaLights = [
  { catacombs: white(0), 'catacombs level 1': white(0) },
  { 'arcane sanctuary': white(128), "tal rasha's tomb": white(0) },
  { 'durance of hate': white(0) },
  { 'outer steppes': white(120), 'plains of despair': white(80), 'city of the damned': white(40), 'river of flame': white(120), 'chaos sanctuary': white(80) },
  { 'worldstone keep': white(0), 'crystalline passage': white(30) },
];
const grey = (level: number) => level * 0x010101;
// D2's day at its brightest (HOR-4919): an area left to it shows its own cap.
const BRIGHTEST = 90;

describe("each area's light (levels.txt)", () => {
  test('Act IV steps down from the Steppes to the City of the Damned, held to the floor', () => {
    expect(areaAmbient(3, 'Outer Steppes', LIGHTS, BRIGHTEST)).toBe(grey(120));
    expect(areaAmbient(3, 'Plains of Despair', LIGHTS, BRIGHTEST)).toBe(grey(DUNGEON_FLOOR));
    expect(areaAmbient(3, 'City of the Damned', LIGHTS, BRIGHTEST)).toBe(grey(DUNGEON_FLOOR));
    expect(areaAmbient(3, 'River of Flame', LIGHTS, BRIGHTEST)).toBe(grey(120));
    expect(areaAmbient(3, 'Chaos Sanctuary', LIGHTS, BRIGHTEST)).toBe(grey(DUNGEON_FLOOR));
  });

  test("the dungeons, D2's black, at about two fifths of full; the Arcane Sanctuary at its own 128", () => {
    expect(DUNGEON_FLOOR / 255).toBeCloseTo(2 / 5, 1);
    for (const [act, name] of [
      [0, 'Catacombs'],
      [1, "Tal Rasha's Tomb"],
      [2, 'Durance of Hate'],
      [4, 'Worldstone Keep'],
      [4, 'Crystalline Passage'],
    ] as const)
      expect(areaAmbient(act, name, LIGHTS, BRIGHTEST), name).toBe(grey(DUNGEON_FLOOR));
    expect(areaAmbient(1, 'Arcane Sanctuary', LIGHTS, BRIGHTEST)).toBe(grey(128));
  });

  test("the outdoors by its act's day: Act V held to 170, the Arreat Summit at 200", () => {
    expect(areaAmbient(0, 'Blood Moor', LIGHTS, BRIGHTEST)).toBe(0xffffff);
    expect(areaAmbient(1, 'Rocky Waste', LIGHTS, BRIGHTEST)).toBe(0xffffff);
    expect(areaAmbient(2, 'Spider Forest', LIGHTS, BRIGHTEST)).toBe(0xffffff);
    expect(areaAmbient(4, 'Bloody Foothills', LIGHTS, BRIGHTEST)).toBe(grey(170));
    expect(areaAmbient(4, 'Arreat Summit', LIGHTS, BRIGHTEST)).toBe(grey(200));
  });

  test('an area another act files (Tristram, the farm) is found there; an extraction without the table keeps the act’s old light', () => {
    expect(areaAmbient(0, 'Plains of Despair', LIGHTS, BRIGHTEST)).toBe(grey(DUNGEON_FLOOR));
    expect(areaAmbient(3, 'Outer Steppes', undefined, BRIGHTEST)).toBe(0x7e625a);
  });

  test('the darker the area, the stronger the fires’ glow and the hero’s own light', () => {
    expect(lightOf(0xd6d6d6)).toEqual({ ambient: 0xd6d6d6, glow: 0.3, player: 0.15 });
    const dark = lightOf(grey(DUNGEON_FLOOR));
    expect(dark.glow).toBeGreaterThan(lightOf(grey(120)).glow);
    expect(dark.player).toBeGreaterThanOrEqual(0.22);
    expect(dark.glow).toBeLessThan(0.5);
  });

  const scenery = 'public/d2/scenery.json';
  const extracted = existsSync(scenery) ? (JSON.parse(readFileSync(scenery, 'utf8')).areaLights as AreaLights | undefined) : undefined;
  test.skipIf(!extracted)("every area an act walks through takes the extracted table's light", () => {
    const shown = new Map<string, number>();
    for (let act = 0; act < 5; act++) for (const s of actStretches(act)) shown.set(s.area.name, areaAmbient(act, s.area.name, extracted, BRIGHTEST));
    expect(shown.get('Outer Steppes')).toBe(grey(120));
    expect(shown.get('River of Flame')).toBe(grey(120));
    expect(shown.get('City of the Damned')).toBe(grey(DUNGEON_FLOOR));
    expect(shown.get('Chaos Sanctuary')).toBe(grey(DUNGEON_FLOOR));
    expect(shown.get('Arcane Sanctuary')).toBe(grey(128));
    // Act V's Crystalline Passage, Frozen River, Glacial Trail and Ancients' Way are D2's ice caves (levels.txt 30).
    for (const dungeon of ['Catacombs', 'Claw Viper Temple', "Tal Rasha's Tomb", 'Durance of Hate', 'Crystalline Passage', 'Frozen River', 'Glacial Trail', "Ancients' Way", "Nihlathak's Temple", 'Halls of Vaught', 'Worldstone Keep', 'Throne of Destruction'])
      expect(shown.get(dungeon), dungeon).toBe(grey(DUNGEON_FLOOR));
    for (const outdoors of ['Blood Moor', 'Tamoe Highland', 'Monastery Gate', 'Rocky Waste', 'Lost City', 'Spider Forest', 'Travincal'])
      expect(shown.get(outdoors), outdoors).toBe(0xffffff);
    for (const act5 of ['Bloody Foothills', 'Frigid Highlands', 'Arreat Plateau', 'Frozen Tundra']) expect(shown.get(act5), act5).toBe(grey(170));
    expect(shown.get('Arreat Summit')).toBe(grey(200));
  });
});

describe("monsters' lights (monstats2)", () => {
  const type = (light?: { radius: number; color: number }) => ({ light }) as MonsterType;
  test('a monster lights at its own Light, or not at all', () => {
    const shaman = type({ radius: 5, color: 0xffffff });
    expect(monsterLight({ rank: 'normal', type: shaman })).toBe(shaman.light);
    expect(monsterLight({ rank: 'champion', type: shaman })).toBe(shaman.light);
    expect(monsterLight({ rank: 'normal', type: type() })).toBeNull();
    expect(monsterLight({ rank: 'normal', type: type({ radius: 0, color: 0xfa0000 }) })).toBeNull();
    expect(monsterLight({ rank: 'actBoss', type: type({ radius: 9, color: 0xffffff }) })).toEqual({ radius: 9, color: 0xffffff });
  });

  test('every unique lights at 7 in its colour, whatever its own', () => {
    expect(monsterLight({ rank: 'boss', type: type() })).toEqual({ radius: 7, color: 0xffffff });
    expect(monsterLight({ rank: 'boss', type: type({ radius: 0, color: 0xfa0000 }) })).toEqual({ radius: 7, color: 0xfa0000 });
    expect(monsterLight({ rank: 'boss', type: type({ radius: 5, color: 0xe6a8ff }) })).toEqual({ radius: 7, color: 0xe6a8ff });
  });

  const file = 'public/d2/monster-catalog.json';
  const catalog = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
  test.skipIf(!catalog?.monsters?.fallenshaman1?.light)('the extraction brings monstats2 Light and its colour', () => {
    const m = catalog.monsters;
    expect(m.fallenshaman1.light).toEqual({ radius: 5, color: 0xe6a8ff });
    expect(m.andariel.light.radius).toBe(8);
    expect(m.zombie1?.light).toBeUndefined();
  });
});

describe("the field's lights (objects.txt)", () => {
  const source = (file: string) => readFileSync(file, 'utf8');
  test('braziers and torches light at half their Lit, as D2 lights objects; shrines in their mode; Game feeds them in', () => {
    expect(source('src/game/scenery.ts')).toContain('light: sheet.light ? { radius: sheet.light.radius / 2, color: sheet.light.color } : null');
    expect(source('src/game/shrines.ts')).toContain('const light = s.art[s.mode].light;');
    const game = source('src/game/Game.ts');
    expect(game).toContain('this.lighting.objects = () => this.scenery.fieldLights();');
    expect(game).toContain('this.lightArea(stretch, true);');
    expect(game).toContain('this.lightArea(stretch);');
  });
});
