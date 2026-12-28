// HOR-6256: Charsi's anvil's view of an item (forgeView.ts): its lines as its box words them, the ones a temper raises
// lit with their tempers and the rest grey, the chance, and which services the Forge takes it for.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { anvilView, itemTempersOn, upgradeRefusal } from '../src/game/forgeView.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { describeItem, makeEssence, makeUnique, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { essencesOf, spendEssences } from '../src/game/forgeAnvil.ts';
import { loadSave } from '../src/game/meta.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

describe("Charsi's anvil (HOR-6256)", () => {
  beforeAll(() => useItemStats(tables));
  afterAll(() => useItemStats(null));

  test.skipIf(!tables)("a unique's lines as its box words them, the tempered one raised and lit with its count", () => {
    const shako = makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99);
    const line = itemTemperLines(shako).find((l) => shako.stats![l.at[0]].stat === 'item_allskills')!;
    const view = anvilView({ ...shako, forge: { t: { [line.key]: 2 } } }, 7, 'sorceress', 99);
    expect(view.lines.find((l) => l.text === '+4 to All Skills')).toEqual({ text: '+4 to All Skills', lit: true, held: 2, key: line.key });
    expect(view.lines.every((l) => l.text)).toBe(true);
    expect(view).toMatchObject({ held: 2, chance: 2 / 3, essences: 7, temper: { open: true }, clean: { open: true }, hellforge: { open: false } });
  });

  test.skipIf(!tables)("the anvil's item words its tempers once, as the item's own box does", () => {
    const shako = makeUnique({ name: 'Harlequin Crest', base: 'Shako' }, 99, 99);
    const line = itemTemperLines(shako).find((l) => shako.stats![l.at[0]].stat === 'item_allskills')!;
    const tempered = { ...shako, forge: { t: { [line.key]: 2 } } };
    const box = (item: Item) => describeItem(item, 'sorceress', 99).lines.map((l) => l.text);
    expect(box(anvilView(tempered, 0, 'sorceress', 99).item)).toEqual(box(tempered));
    expect(box(tempered)).toContain('+4 to All Skills');
  });

  test.skipIf(!tables)('a runeword shows every line, the yes/no ones grey', () => {
    const lw = makeUnique({ name: 'Arachnid Mesh', base: 'Spiderweb Sash' }, 99, 99);
    const view = anvilView(lw, 0, 'sorceress', 99);
    expect(view.lines.some((l) => l.lit)).toBe(true);
  });

  test("a rare's mods, the Hellforge open from 10 tempers, nothing on a charm", () => {
    const rare: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'cannotBeFrozen', value: 1 }] };
    const view = anvilView({ ...rare, forge: { t: { m0: 1 } } }, 3, 'sorceress', 99);
    expect(view.lines[0]).toEqual({ text: '+21 to Strength', lit: true, held: 1, key: 'm0' });
    expect(view.lines[1].lit).toBe(false);
    expect(view).toMatchObject({ temper: { open: true }, clean: { open: true }, hellforge: { open: false } });
    expect(anvilView({ ...rare, forge: { t: { m0: 10 } } }, 3).hellforge.open).toBe(true);
    const charm: Item = { id: 'c', base: 'Grand Charm', type: 'charm', rarity: 'magic', name: 'Grand Charm of Life', level: 40, mods: [{ stat: 'life', value: 40 }] };
    expect(anvilView(charm, 3)).toMatchObject({ temper: { open: false }, clean: { open: false }, hellforge: { open: false } });
  });

  test('Upgrade takes a magic, rare or runeword item, never a unique or a set item (the owner, 5 Nov)', () => {
    const cap = (rarity: Item['rarity']): Item => ({ id: rarity, base: 'Cap', type: 'head', rarity, name: 'Cap', level: 40, mods: [{ stat: 'strength', value: 5 }] });
    for (const rarity of ['magic', 'rare', 'runeword'] as const) expect(anvilView(cap(rarity), 3).upgrade, rarity).toMatchObject({ open: true, cost: 3, to: 'War Hat', kept: false });
    for (const rarity of ['normal', 'unique', 'set'] as const) expect(anvilView(cap(rarity), 3).upgrade, rarity).toMatchObject({ open: false, kept: true });
  });

  // HOR-6655: "No stronger base" read as no base anywhere being stronger (an Enigma on an elite, asking for Archon Plate).
  test("Upgrade on an item already at its chain's elite says it's on its elite base and names it", () => {
    const armor = (base: string, up?: number): Item => ({ id: base, base, type: 'body', rarity: 'runeword', name: 'Enigma', level: 65, mods: [], ...(up && { forge: { up } }) });
    expect(anvilView(armor('Dusk Shroud'), 9).upgrade).toMatchObject({ open: false, elite: 'Dusk Shroud' });
    expect(upgradeRefusal(armor('Dusk Shroud'))).toBe('Already on its elite base: Dusk Shroud');
    // One the Forge took there names the base it's on now, not the one it dropped on.
    expect(upgradeRefusal(armor('Quilted Armor', 2))).toBe('Already on its elite base: Dusk Shroud');
    // An exceptional is still offered the step up; a base with no chain keeps the old words; a unique keeps its own.
    expect(anvilView(armor('Ghost Armor'), 9).upgrade).toMatchObject({ open: true, to: 'Dusk Shroud', elite: null });
    expect(upgradeRefusal(armor('Ghost Armor'))).toBeNull();
    expect(upgradeRefusal({ ...armor('Ring'), rarity: 'rare' })).toBe('No stronger base for this item');
    expect(upgradeRefusal({ ...armor('Dusk Shroud'), rarity: 'unique' })).toBe("Uniques and set items can't be upgraded");
  });

  test.skipIf(!tables)("a box line's tempers by its words, D2's one line for four alike stats holding its parts' most", () => {
    const rare: Item = { id: 'r', base: 'Ring', type: 'ring', rarity: 'rare', name: 'Rune Loop', level: 40, mods: [{ stat: 'strength', value: 15 }, { stat: 'dexterity', value: 5 }], forge: { t: { m0: 3 } } };
    const on = itemTempersOn(rare, 'sorceress', 99);
    expect(on('+33 to Strength')).toBe(3);
    expect(on('+5 to Dexterity')).toBe(0);
    expect(itemTempersOn({ ...rare, forge: undefined })('+15 to Strength')).toBe(0);
  });
});

describe("the Forge's price (HOR-6256)", () => {
  test("is paid from the save's essences' count (HOR-8315), its first stack first, an emptied stack taken away, and given back exactly as it was", () => {
    const save = loadSave('barbarian');
    const a = makeEssence(90, 2, TERROR_ESSENCE);
    const b = makeEssence(90, 5, TERROR_ESSENCE);
    save.essences = [a, b];
    expect(essencesOf(save, 'barbarian')).toBe(7);
    expect(spendEssences(save, 'barbarian', 8)).toBeNull();
    const refund = spendEssences(save, 'barbarian', 3)!;
    expect(essencesOf(save, 'barbarian')).toBe(4);
    expect(save.essences!.includes(a)).toBe(false);
    refund();
    expect(essencesOf(save, 'barbarian')).toBe(7);
    expect([a.count, b.count]).toEqual([2, 5]);
  });
});
