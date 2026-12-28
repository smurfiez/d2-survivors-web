// HOR-3437 (Korean player): a Druid with a spear equipped wasn't
// holding it. A spear, a trident or a pike is D2's two-handed thrust (weapons.txt wclass 2HT), and the Druid's layers
// were extracted for his club (1HS), a staff and his bare hands alone (tools/extract-gear.ts HELD): a weapon class the
// class can't draw is drawn as its starting weapon (classes/gear.ts dress), so he stood with his club. D2 draws his
// spear on his 2HT layers; now they're extracted too.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { HELD } from '../tools/extract-gear.ts';
import { CLASSES } from '../tools/extract-classes.ts';

const CLASS_NAMES = Object.keys(CLASSES);

describe("the Druid's spear (HOR-3437)", () => {
  test("his layers are extracted for D2's two-handed thrust, so a spear is drawn in his hands", () => {
    expect(HELD.druid).toContain('2HT');
  });
});

// HOR-2249: a Barbarian holding a javelin, a Winged Harpoon (Gargoyle's Bite) or a throwing knife was drawn with his
// hand axe: those are D2's one-handed thrust (1HT), which his layers weren't extracted for, as the Druid's spear wasn't.
describe("the Barbarian's javelin (HOR-2249)", () => {
  test("his layers are extracted for D2's one-handed thrust, so a javelin is drawn in his hand", () => {
    expect(HELD.barbarian).toContain('1HT');
  });
});

// HOR-6470: a Necromancer with a two-handed sword or a bow was drawn with a wand.
// His layers were extracted for his wand (1HS), his staff and a dagger alone, so a bow (BOW) or a two-handed sword (2HS)
// was drawn as his starting wand, and every class had such gaps. D2 draws every class with every weapon a drop gives it,
// each on its own layers: now every class's layers are extracted for each of them.
describe('every class holds every weapon as D2 draws it (HOR-6470)', () => {
  const WEAPONS = ['1HS', '2HS', '1HT', '2HT', 'STF', 'BOW', 'XBW'];
  test("the Necromancer's layers are extracted for a bow and a two-handed sword", () => {
    expect(HELD.necromancer).toEqual(expect.arrayContaining(['BOW', '2HS']));
  });
  test.each(CLASS_NAMES)("the %s's for a one- and two-handed sword, a dagger, a spear, a staff, a bow and a crossbow", (cls) => {
    expect(HELD[cls]).toEqual(expect.arrayContaining(WEAPONS));
  });
  // The extracted bases' weapon classes (weapons.txt wclass, 2handedwclass), where this checkout has D2's files.
  const gear = join(import.meta.dirname, '..', 'public', 'd2', 'gear.json');
  test.skipIf(!existsSync(gear))('those are every weapon class a base calls for, but the Assassin\'s claws', () => {
    const items: Record<string, { weaponClass?: string; twoHandedClass?: string }> = JSON.parse(readFileSync(gear, 'utf8')).items;
    const called = new Set(Object.values(items).flatMap((look) => [look.weaponClass, look.twoHandedClass].filter((wc): wc is string => !!wc && wc !== 'HT1')));
    expect([...called].sort()).toEqual([...WEAPONS].sort());
  });
});
