// HOR-5878: D2's StaffMods, the +1 to +3 to its class's single skills a class base rolls on a normal, magic or rare drop
// and on the normal item a runeword's runes go in (items.ts staffMods), from the class itemtypes.txt names for its type:
// D2 1.14d's counts (none 31 in 100, one 40, two 20, three 9), tiers by item level and numbers (+1 60, +2 30, +3 10);
// none a helm can't use (Bash asks a melee weapon), none on a sword, a unique or without the tables. Their box line is
// D2's ("+3 to Battle Orders (Barbarian Only)", red for another class), their skill's level counts in Required Level, a
// save keeps them, an old runeword gets those its seed rolls, and the checks (saveCheck's baseRollProblem, the
// leaderboard's rolls.ts) take them and refuse edited ones.
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  baseRollProblem,
  describeItem,
  makeRuneword,
  MAX_STAFF_MODS,
  readItem,
  requiredLevel,
  rollBase,
  rollMatches,
  ROLL_VERSION,
  STAFF_MOST,
  upgradeItem,
  type Item,
} from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { RUNES, RUNEWORDS } from '../src/game/runewordList.ts';
import { packItem, unpackItem } from '../src/leaderboard/pack.ts';
import { rollProblem, STAFF_MOD_MOST, STAFF_MODS_MOST } from '../src/leaderboard/rolls.ts';
import { WITH_STAFF_MODS, ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const one = (stat: string, min: number, max = min) => ({ stats: [{ stat, func: 1 }], min, max });
// Delirium's row cut to one property, its runes with none, and the helms' sockets.
const TABLES: ItemStatData = {
  ...WITH_STAFF_MODS,
  runewords: { Delirium: { name: 'Delirium', props: [one('item_allskills', 2)] } },
  runes: Object.fromEntries(RUNES.map((r) => [r.name, { weapon: [], helm: [], shield: [] }])),
  bases: { ...WITH_STAFF_MODS.bases, 'Fury Visor': { defense: [105, 150], sockets: [2, 3, 3] }, 'Shako': { defense: [98, 141], sockets: [2, 3, 3] } },
};
const DELIRIUM = RUNEWORDS.find((d) => d.name === 'Delirium')!;
const staffOf = (item: Item) => item.mods.filter((m) => m.staff);
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const seeds = (on: boolean) => ((globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = on);
/** Each share within 3 points of D2's. */
const near = (got: number[], want: number[]) => got.forEach((share, i) => expect(Math.abs(share - want[i]), `${got.map(Math.round)} for ${want}`).toBeLessThanOrEqual(3));
const MELEE = ['bash', 'doubleSwing', 'stun', 'leapAttack', 'concentrate', 'frenzy', 'whirlwind', 'berserk'];

beforeEach(() => useItemStats(TABLES));
afterEach(() => seeds(false));
afterAll(() => useItemStats(null));

describe("a class base's StaffMods, as D2 rolls them", () => {
  test("a Primal Helm's: D2's counts and numbers, its tier's skills, none a helm can't use", () => {
    seedRandom(5878);
    const counts = [0, 0, 0, 0];
    const values = [0, 0, 0, 0];
    const skills = new Set<string>();
    let melee = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const item = rollBase('Fury Visor', 'normal', 60, 85);
      const staff = staffOf(item);
      counts[staff.length]++;
      for (const mod of staff) {
        values[mod.value]++;
        skills.add(mod.stat.slice('skill:'.length));
        if (MELEE.includes(mod.stat.slice('skill:'.length))) melee++;
        expect(mod.value).toBeLessThanOrEqual(STAFF_MOST);
      }
      expect(baseRollProblem(item)).toBeNull();
    }
    near(counts.map((n) => (n / N) * 100), [31, 40, 20, 9]);
    const all = values[1] + values[2] + values[3];
    near([values[1], values[2], values[3]].map((n) => (n / all) * 100), [60, 30, 10]);
    // Item level 85 is the fifth tier: its skills from the third block of five (skills.txt's Ids 136-140, from Spear
    // Mastery, with Taunt) to the sixth, none of the first ten.
    for (const low of ['howl', 'findPotion', 'leap']) expect(skills).not.toContain(low);
    expect(skills).toContain('taunt');
    expect(skills).toContain('battleOrders');
    expect(skills).toContain('warCry');
    // A melee skill only when six draws in a row all found one, as D2 keeps the last: a Leap Attack now and then (two of
    // its block's five), well under one skill in a hundred.
    const drawn = values[1] + values[2] + values[3];
    expect(melee / drawn).toBeLessThan(0.01);
  });

  test('a low item level draws the first tiers', () => {
    seedRandom(7);
    const skills = new Set(Array.from({ length: 2000 }, () => rollBase('Jawbone Cap', 'normal', 1, 5)).flatMap((item) => staffOf(item).map((m) => m.stat)));
    expect(skills).toContain('skill:howl');
    for (const late of ['battleOrders', 'warCry', 'battleCommand', 'naturalResistance']) expect(skills).not.toContain(`skill:${late}`);
  });

  test('magic and rare too, after their affixes; a staff or orb takes the Sorceress\'s', () => {
    seedRandom(11);
    for (const rarity of ['magic', 'rare'] as const) {
      const rolled = Array.from({ length: 300 }, () => rollBase('Dimensional Shard', rarity, 60, 85, 'sorceress'));
      expect(rolled.some((item) => staffOf(item).length > 0)).toBe(true);
      for (const item of rolled) {
        // Drawn last: they close the mods.
        const n = staffOf(item).length;
        expect(item.mods.slice(item.mods.length - n).every((m) => m.staff)).toBe(true);
        expect(baseRollProblem(item)).toBeNull();
      }
    }
  });

  test('none on a base whose type has no StaffMods, nor without the tables', () => {
    seedRandom(3);
    for (const base of ['Long Sword', 'Matriarchal Bow', 'Shako']) for (let i = 0; i < 200; i++) expect(staffOf(rollBase(base, 'normal', 60, 85))).toEqual([]);
    useItemStats(ITEM_STATS);
    for (let i = 0; i < 200; i++) expect(staffOf(rollBase('Fury Visor', 'normal', 60, 85))).toEqual([]);
  });
});

describe('what a player sees', () => {
  const helm = (mods: Item['mods']): Item => ({ id: 'staff-helm', base: 'Fury Visor', type: 'head', rarity: 'normal', name: 'Fury Visor', level: 60, mods });

  test("D2's line, red for another class, and its skill's Required Level", () => {
    const item = helm([{ stat: 'skill:battleOrders', value: 3, staff: true }]);
    const line = (cls: 'barbarian' | 'sorceress') => describeItem(item, cls, 90).lines.find((l) => l.text.includes('Battle Orders'));
    expect(line('barbarian')).toMatchObject({ text: '+3 to Battle Orders (Barbarian Only)', unusable: false });
    expect(line('sorceress')?.unusable).toBe(true);
    // Battle Orders asks level 24; the Fury Visor's own levelreq isn't in these tables.
    expect(requiredLevel(item)).toBe(24);
  });

  test("a runeword's box lists them beside its own lines", () => {
    seeds(true);
    seedRandom(21);
    const rolled = Array.from({ length: 60 }, () => makeRuneword(DELIRIUM, 'Fury Visor', false, 60, 85));
    const with3 = rolled.find((item) => staffOf(item).length > 0)!;
    expect(with3).toBeDefined();
    const lines = describeItem(with3, 'barbarian', 90).lines.map((l) => l.text);
    for (const mod of staffOf(with3)) expect(lines.some((text) => text.startsWith(`+${mod.value} to `) && text.endsWith('(Barbarian Only)'))).toBe(true);
    expect(rollMatches(with3)).toBe(true);
    // An edited StaffMods number on it isn't what its roll makes.
    const edited = copy(with3);
    staffOf(edited)[0].value = staffOf(edited)[0].value === 3 ? 2 : 3;
    expect(rollMatches(edited)).toBe(false);
  });
});

describe('saves and the checks', () => {
  test('a save keeps them; a StaffMods mod that is no single skill, or too many, is refused', () => {
    const item: Item = { id: 'staff-save', base: 'Fury Visor', type: 'head', rarity: 'normal', name: 'Fury Visor', level: 60, mods: [{ stat: 'skill:battleOrders', value: 2, staff: true }] };
    expect(readItem(copy(item))).toEqual(item);
    expect(readItem({ ...copy(item), mods: [{ stat: 'life', value: 20, staff: true }] })).toBeNull();
    expect(readItem({ ...copy(item), mods: [{ stat: 'skill:battleOrders', value: 2 }] })).toBeNull();
    const four = ['battleOrders', 'warCry', 'battleCommand', 'grimWard'].map((id) => ({ stat: `skill:${id}`, value: 1, staff: true }));
    expect(MAX_STAFF_MODS).toBe(3);
    expect(readItem({ ...copy(item), mods: four })).toBeNull();
  });

  test("baseRollProblem takes its class's skills up to +3, and no other", () => {
    const helm = (mods: Item['mods']): Item => ({ id: 'staff-check', base: 'Fury Visor', type: 'head', rarity: 'normal', name: 'Fury Visor', level: 60, mods });
    expect(baseRollProblem(helm([{ stat: 'skill:battleOrders', value: 3, staff: true }]))).toBeNull();
    expect(baseRollProblem(helm([{ stat: 'skill:battleOrders', value: 4, staff: true }]))?.fault).toBe('range');
    expect(baseRollProblem(helm([{ stat: 'skill:fireBall', value: 1, staff: true }]))?.fault).toBe('stat');
    expect(baseRollProblem({ ...helm([{ stat: 'skill:fireBall', value: 1, staff: true }]), base: 'Long Sword', type: 'weapon', name: 'Long Sword' })?.fault).toBe('stat');
  });

  test("the leaderboard's packed item keeps them, and its rolls take +3 at most, three at most", () => {
    seeds(true);
    seedRandom(31);
    const item = Array.from({ length: 50 }, () => rollBase('Fury Visor', 'magic', 60, 85)).find((i) => staffOf(i).length > 0)!;
    const packed = packItem(item)!;
    expect(rollProblem(packed, null)).toBeNull();
    expect(readItem(unpackItem(packed))?.mods).toEqual(item.mods);
    const bad = (mods: [string, number, number][]) => rollProblem({ ...packed, m: mods }, null);
    expect(bad([['skill:battleOrders', 4, 4]])).toMatch(/past its StaffMods most/);
    expect(bad([['skill:a', 1, 4], ['skill:b', 1, 4], ['skill:c', 1, 4], ['skill:d', 1, 4]])).toMatch(/more than 3 StaffMods/);
    expect(bad([['life', 1, 4]])).toMatch(/no single skill/);
    expect([STAFF_MOD_MOST, STAFF_MODS_MOST]).toEqual([STAFF_MOST, MAX_STAFF_MODS]);
  });

  test('a runeword saved before StaffMods gets those its seed rolls, once, and is stamped as having them', () => {
    seeds(true);
    seedRandom(41);
    const fresh = Array.from({ length: 40 }, () => makeRuneword(DELIRIUM, 'Fury Visor', false, 60, 85)).find((i) => staffOf(i).length > 0)!;
    const old: Item = { ...copy(fresh), mods: copy(fresh.mods.filter((m) => !m.staff)), roll: [1, fresh.roll![1], fresh.roll![2]] };
    expect(rollMatches(old)).toBe(true);
    // Read from a save, it's brought up to date (upgradeItem).
    const loaded = readItem(copy(old))!;
    expect(staffOf(loaded)).toEqual(staffOf(fresh));
    expect(loaded.roll![0]).toBe(ROLL_VERSION);
    expect(rollMatches(loaded)).toBe(true);
    expect(upgradeItem(copy(old))).toBe(true);
    // Read again, it keeps them and rolls nothing more.
    const again = readItem(copy(loaded))!;
    expect(upgradeItem(copy(again))).toBe(false);
    expect(staffOf(again)).toEqual(staffOf(fresh));
  });
});
