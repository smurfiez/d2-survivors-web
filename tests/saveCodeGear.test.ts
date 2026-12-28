// HOR-693 (HOR-594, HOR-619): a save code from one device didn't import on another. readItem held an item from a code
// to 12 mods in all, but a rare Paladin shield rolls 13: its implicit, its automagic res-all (four) and its affixes'.
// One such shield anywhere in the save refused the whole code ("gear this version doesn't know"), and a stored stash
// tab dropped it. The import stays as strict as before, each kind of mod held to what the game can roll.
import { describe, expect, test } from 'vitest';
import { readItem, rollItem, type Item, type Mod } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { seedRandom } from './random.ts';

/** A rare Rondache as the game rolls one (seeded): 13 mods. */
function paladinShield(): Item {
  return {
    id: 'shield13',
    base: 'Rondache',
    type: 'shield',
    rarity: 'rare',
    name: 'Wraith Guard',
    level: 83,
    mods: [
      { stat: 'damageReduction', value: 4, implicit: true },
      { stat: 'fireResist', value: 33, auto: true },
      { stat: 'coldResist', value: 33, auto: true },
      { stat: 'lightningResist', value: 33, auto: true },
      { stat: 'poisonResist', value: 33, auto: true },
      { stat: 'skilltab11', value: 1 },
      { stat: 'block', value: 20 },
      { stat: 'fireResist', value: 20 },
      { stat: 'life', value: 40 },
      { stat: 'fcr', value: 5 },
      { stat: 'coldResist', value: 15 },
      { stat: 'replenishLife', value: 5 },
      { stat: 'damageReduced', value: 4 },
    ] as Mod[],
  };
}

describe('gear in a save code (HOR-693)', () => {
  test('a rare Paladin shield with 13 mods comes through, and the save with it', async () => {
    const shield = paladinShield();
    expect(readItem(JSON.parse(JSON.stringify(shield)))).toEqual(shield);
    const save = loadSave('paladin');
    save.inventoryByClass.paladin = [{ ...shield, at: { x: 0, y: 0 } }];
    const read = await readSaveCode(await saveCode(save));
    expect('error' in read ? read.error : null).toBeNull();
    if (!('error' in read)) expect(read.save.inventoryByClass.paladin).toEqual([{ ...shield, at: { x: 0, y: 0 } }]);
  });

  test("a stored save keeps it in the stash through a reload", () => {
    const save = loadSave('paladin');
    save.stashTabs.shared1 = [{ ...paladinShield(), at: { x: 0, y: 0 } }];
    writeSave(save);
    expect(loadSave('paladin').stashTabs.shared1).toEqual([{ ...paladinShield(), at: { x: 0, y: 0 } }]);
  });

  test('every item the game rolls reads back as it was', () => {
    seedRandom(693);
    for (let i = 0; i < 20000; i++) {
      const item = rollItem(1 + (i % 99), 500);
      expect(readItem(JSON.parse(JSON.stringify(item))), item.name).toEqual(item);
    }
  });

  test('still refused: more mods of a kind than the game rolls', () => {
    const shield = paladinShield();
    const more = (mod: Mod, n: number) => ({ ...shield, mods: [...shield.mods, ...Array.from({ length: n }, () => ({ ...mod }))] });
    // A fifth automagic mod, a second implicit, or past 14 affix mods.
    expect(readItem(more({ stat: 'fireResist', value: 1, auto: true }, 1))).toBeNull();
    expect(readItem(more({ stat: 'damageReduction', value: 1, implicit: true }, 1))).toBeNull();
    expect(readItem(more({ stat: 'life', value: 1 }, 7))).toBeNull();
    expect(readItem(more({ stat: 'life', value: 1 }, 6))).not.toBeNull();
  });
});
