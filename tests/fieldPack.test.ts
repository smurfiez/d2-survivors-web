// A field pack as D2 spawns it (HOR-323): every member of its group brings its party, more of its own kind included (a
// Flayer's Flayers), and the Fallen and Scarabs come as one with their party. The Director cuts it to its budget a
// member at a time, never a member's party (HOR-202), and gets back from its next batches what a party of the pack's own
// kind brought past it. Hand-written catalog rows; the last check reads the extracted catalog under public/d2 and skips
// without it (CI).
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { fieldPack, monsterType, packDebt, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { fileURLToPath } from 'node:url';

afterEach(() => useMonsterData(null));

const row = (base: string, group: [number, number], minions: string[] = [], party?: [number, number]): CatalogMonster =>
  ({
    name: base,
    base,
    type: '',
    token: base,
    weaponClass: 'HTH',
    level: [1, 1, 1],
    ai: 'Zombie',
    flags: [],
    hp: [10, 10],
    damage: { A1: [1, 2] },
    exp: 10,
    speed: [5, 5],
    group,
    ...(party && { party }),
    size: 2,
    skills: [],
    missiles: {},
    minions,
    sprite: null,
  }) as CatalogMonster;

/** monstats rows in the shape of D2 1.14d's: Flayers, a Fallen and a Scarab, a Flayer Shaman, an Oblivion Knight, a Zombie. */
function fixture(): D2MonsterData {
  return {
    catalog: {
      acts: [],
      sounds: {},
      superUniques: {},
      monsters: {
        fetish3: row('fetish1', [1, 3], ['fetish3'], [1, 3]),
        fallen2: row('fallen1', [2, 4], ['fallen2'], [2, 4]),
        scarab2: row('scarab1', [3, 4], ['scarab2'], [3, 4]),
        fetishshaman3: row('fetishshaman1', [1, 1], ['fetish3', 'fetishblow3'], [2, 7]),
        fetishblow3: row('fetishblow1', [2, 2], ['fetishblow3'], [2, 2]),
        doomknight3: row('doomknight3', [1, 2], ['doomknight1'], [2, 4]),
        doomknight1: row('doomknight1', [1, 1]),
        zombie1: row('zombie1', [2, 4]),
      },
    },
    index: {},
    missiles: {},
  } as unknown as D2MonsterData;
}

const most = ([, max]: [number, number]) => max;
const least = ([min]: [number, number]) => min;
const size = (pack: string[][]) => pack.reduce((n, party) => n + 1 + party.length, 0);

describe('a field pack, D2 1.14d', () => {
  test("each Flayer brings its party of Flayers: a group of 1-3, 1-3 more each (D2's 2 to 12)", () => {
    useMonsterData(fixture());
    const type = monsterType('fetish3');
    expect(fieldPack(type, 99, true, most)).toEqual([
      ['fetish3', 'fetish3', 'fetish3'],
      ['fetish3', 'fetish3', 'fetish3'],
      ['fetish3', 'fetish3', 'fetish3'],
    ]);
    expect(size(fieldPack(type, 99, true, least))).toBe(2);
  });

  test('the Fallen and Scarabs come as one and its party, whatever their MinGrp-MaxGrp (D2GAME_PopulateRoom_6FC67190)', () => {
    useMonsterData(fixture());
    expect(monsterType('fallen2').group).toEqual([1, 1]);
    expect(fieldPack(monsterType('fallen2'), 99, true, most)).toEqual([['fallen2', 'fallen2', 'fallen2', 'fallen2']]);
    expect(fieldPack(monsterType('fallen2'), 99, true, least)).toEqual([['fallen2', 'fallen2']]);
    expect(size(fieldPack(monsterType('scarab2'), 99, true, most))).toBe(5);
    // Others keep their group: two blowgun Flayers, two more each.
    expect(monsterType('fetishblow3').group).toEqual([2, 2]);
    expect(size(fieldPack(monsterType('fetishblow3'), 99, true, most))).toBe(6);
  });

  test('a leader of a group brings a party for each of it; two minion types take turns in each party', () => {
    useMonsterData(fixture());
    expect(fieldPack(monsterType('doomknight3'), 99, true, most)).toEqual([Array(4).fill('doomknight1'), Array(4).fill('doomknight1')]);
    expect(fieldPack(monsterType('fetishshaman3'), 99, true, least)).toEqual([['fetish3', 'fetishblow3']]);
  });

  test("the Director's budget cuts the pack a member at a time, never a member's party", () => {
    useMonsterData(fixture());
    // A second's batch of two: the first Flayer and its whole party, no more.
    expect(fieldPack(monsterType('fetish3'), 2, true, most)).toEqual([['fetish3', 'fetish3', 'fetish3']]);
    // Room for a second member: it comes with its party too.
    expect(fieldPack(monsterType('fetish3'), 5, true, most)).toHaveLength(2);
    // The first always comes, party and all (an Oblivion Knight with his Doom Knights, HOR-202).
    expect(size(fieldPack(monsterType('doomknight3'), 1, true, most))).toBe(5);
    // Without a party, the group is cut to the budget as it always was.
    expect(fieldPack(monsterType('zombie1'), 3, true, most)).toEqual([[], [], []]);
    expect(fieldPack(monsterType('zombie1'), 99, true, most)).toHaveLength(4);
  });

  test('what a party of its own kind brings past the budget is owed; a party of another kind runs over unpaid (HOR-202)', () => {
    useMonsterData(fixture());
    const fallen = monsterType('fallen2');
    // A batch of two brings a Fallen and four more: three past it, all Fallen.
    expect(packDebt(fallen, fieldPack(fallen, 2, true, most), 2)).toBe(3);
    // A top-up of eight has room for the whole pack.
    expect(packDebt(fallen, fieldPack(fallen, 8, true, most), 8)).toBe(0);
    // A Flayer Shaman's Flayers and an Oblivion Knight's Doom Knights are as tuned: nothing owed.
    expect(packDebt(monsterType('fetishshaman3'), fieldPack(monsterType('fetishshaman3'), 1, true, most), 1)).toBe(0);
    expect(packDebt(monsterType('doomknight3'), fieldPack(monsterType('doomknight3'), 1, true, most), 1)).toBe(0);
    // Without its party, nothing past the budget.
    expect(packDebt(monsterType('fetish3'), fieldPack(monsterType('fetish3'), 2, false, most), 2)).toBe(0);
  });

  test("a party whose looks aren't in yet stays behind; the group comes alone, cut to the budget", () => {
    useMonsterData(fixture());
    expect(fieldPack(monsterType('fetishshaman3'), 3, false, most)).toEqual([[]]);
    expect(fieldPack(monsterType('fetish3'), 2, false, most)).toEqual([[], []]);
  });
});

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = existsSync(`${D2}monster-catalog.json`) && existsSync(`${D2}monsters.json`);
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

describe.skipIf(!extracted)('from the extracted catalog', () => {
  test('the Act I Fallen come as one and 2-3 more, the Flayer Jungle Flayers as 1-3 with 1-3 more each', () => {
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    expect(size(fieldPack(monsterType('fallen1'), 99, true, least))).toBe(3);
    expect(size(fieldPack(monsterType('fallen1'), 99, true, most))).toBe(4);
    expect(size(fieldPack(monsterType('scarab1'), 99, true, most))).toBe(5);
    expect(size(fieldPack(monsterType('fetish3'), 99, true, least))).toBe(2);
    expect(size(fieldPack(monsterType('fetish3'), 99, true, most))).toBe(12);
    // A Fallen Shaman's group is one: his party alone, as before.
    expect(size(fieldPack(monsterType('fallenshaman1'), 99, true, most))).toBe(7);
  });
});
