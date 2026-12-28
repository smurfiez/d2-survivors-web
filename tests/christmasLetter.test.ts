// The letter to Diablo (HOR-9204, christmasLetter.ts): once a save, once all 48 presents are back, while the event runs;
// each of its six wishes as the game already makes it, and the server's reads and guards.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { GIFT_LEVEL } from '../src/game/christmasGift.ts';
import { isSkillerOfTree, LETTER_CRAFT, LETTER_ESSENCES, WISHES } from '../src/game/christmasLetter.ts';
import { essenceCount } from '../src/game/essences.ts';
import { itemTemperLines } from '../src/game/forge.ts';
import { DESTRUCTION_ESSENCE, HATRED_ESSENCE, JEWEL, rollBase, rollMatches, STACK_MOST, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { INVENTORY, put } from '../src/game/itemGrid.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { ruleFault } from '../src/game/online/runPatch.ts';
import { readChristmas, type ChristmasRecord } from '../src/game/quests.ts';
import { apply, type ActionBody } from '../src/game/saveActions.ts';
import { itemProblem } from '../src/game/saveCheck.ts';
import { seedRandom } from './random.ts';

/** Every present back: the four rounds' 48, the Hide given. */
const ALL_BACK: ChristmasRecord = { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, lashGiven: true, hide: 12, hideGiven: true };
/** A stamp inside the event, and one outside it. */
const IN = Date.UTC(2026, 11, 20, 12);
const OUT = Date.UTC(2027, 0, 5, 12);

const ready = (christmas: ChristmasRecord = ALL_BACK): Save => {
  const save = loadSave('sorceress');
  save.christmas = { ...christmas };
  return save;
};

const send = (save: Save, body: Omit<Extract<ActionBody, { kind: 'christmasLetter' }>, 'kind' | 'cls'>, seed = 1, stamp: number | undefined = IN) =>
  apply(save, { kind: 'christmasLetter', cls: 'sorceress', ...body, seed, ...(stamp !== undefined && { stamp }) });

/** A rare ring worn, with lines the Forge tempers. */
function wornRing(save: Save): Item {
  seedRandom(9204);
  let ring = rollBase('Ring', 'rare', GIFT_LEVEL, GIFT_LEVEL, 'sorceress');
  for (let i = 0; itemTemperLines(ring).length < 2 && i < 50; i++) ring = rollBase('Ring', 'rare', GIFT_LEVEL, GIFT_LEVEL, 'sorceress');
  save.equippedByClass.sorceress = { ...save.equippedByClass.sorceress, ring1: ring };
  return ring;
}

describe('who may write it', () => {
  test('only once Krampus’s Hide is given, only inside the event by the server’s stamp, and once', () => {
    expect(send(ready({ ...ALL_BACK, hideGiven: undefined }), { wish: 'keys' })).toMatchObject({ ok: false, error: 'rule' });
    expect(send(ready(), { wish: 'keys' }, 1, OUT)).toMatchObject({ ok: false, error: 'rule' });
    const first = send(ready(), { wish: 'keys' });
    if (!first.ok) throw new Error(first.error);
    expect(first.save.christmas?.letter).toBe('keys');
    for (const wish of WISHES) expect(send(first.save, { wish, ...(wish === 'skiller' && { page: 1 as const }) }, 2)).toMatchObject({ ok: false, error: 'rule' });
  });

  test("the save's record read strictly: a wish on the list, only with the Hide given", () => {
    expect(readChristmas({ ...ALL_BACK, letter: 'soj' })?.letter).toBe('soj');
    expect(readChristmas({ ...ALL_BACK, letter: 'anything' })?.letter).toBeUndefined();
    expect(readChristmas({ ...ALL_BACK, hideGiven: undefined, letter: 'soj' })?.letter).toBeUndefined();
  });
});

describe('each wish', () => {
  test('99 Burning Essences of Terror into the count', () => {
    const r = send(ready(), { wish: 'essences' });
    if (!r.ok) throw new Error(r.error);
    expect(essenceCount(r.save, TERROR_ESSENCE)).toBe(LETTER_ESSENCES);
    expect(LETTER_ESSENCES).toBe(STACK_MOST);
  });

  test('15 Festering and 15 Charged Essences into the count', () => {
    const r = send(ready(), { wish: 'craft' });
    if (!r.ok) throw new Error(r.error);
    expect(essenceCount(r.save, DESTRUCTION_ESSENCE)).toBe(LETTER_CRAFT);
    expect(essenceCount(r.save, HATRED_ESSENCE)).toBe(LETTER_CRAFT);
    expect(LETTER_CRAFT).toBe(15);
  });

  test('the three Pandemonium keys, one of each, into the save’s own counts', () => {
    const save = ready();
    save.pandemonium = { pk1: ['aaaaaaaaaaaaaaaa'] };
    const r = send(save, { wish: 'keys' });
    if (!r.ok) throw new Error(r.error);
    expect(r.save.pandemonium?.pk1).toHaveLength(2);
    expect(r.save.pandemonium?.pk2).toHaveLength(1);
    expect(r.save.pandemonium?.pk3).toHaveLength(1);
  });

  test('The Stone of Jordan, and a skiller of the tree picked: real rolls into the inventory', () => {
    // Rolls keep their seeds, as the leaderboard's check rolls them again (christmasGift.test.ts).
    (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
    const soj = send(ready(), { wish: 'soj' });
    if (!soj.ok) throw new Error(soj.error);
    expect(soj.done.item?.name).toBe('The Stone of Jordan');
    expect(soj.save.inventoryByClass.sorceress?.map((it) => it.id)).toEqual([soj.done.item!.id]);
    for (const page of [1, 2, 3] as const) {
      for (let seed = 1; seed <= 4; seed++) {
        const r = send(ready(), { wish: 'skiller', page }, seed);
        if (!r.ok) throw new Error(r.error);
        const item = r.done.item!;
        expect(item.base).toBe('Grand Charm');
        expect(isSkillerOfTree(item, 'sorceress', page)).toBe(true);
        expect(item.roll?.[2]).toBe(GIFT_LEVEL);
        expect(rollMatches(item)).toBe(true);
        expect(itemProblem(item)).toBeNull();
      }
    }
    expect(send(ready(), { wish: 'skiller' })).toMatchObject({ ok: false, error: 'rule' });
  });

  test('no room for a Grand Charm: refused before the roll, the letter still unwritten', () => {
    const save = ready();
    const bag: Item[] = (save.inventoryByClass.sorceress = []);
    for (let x = 0; x < INVENTORY.columns; x++) {
      for (let y = 0; y < INVENTORY.rows; y++) if (x + y > 0) put(bag, { id: `j${x}-${y}`, base: JEWEL, type: 'jewel', rarity: 'normal', name: JEWEL, level: 1, mods: [] }, { x, y });
    }
    expect(send(save, { wish: 'skiller', page: 2 })).toMatchObject({ ok: false, error: 'room' });
    expect(send(save, { wish: 'soj' })).toMatchObject({ ok: false, error: 'room' });
    expect(save.christmas?.letter).toBeUndefined();
  });

  test('a sure temper on the line picked, every line, as the Forge’s own temper leaves it', () => {
    const save = ready();
    const ring = wornRing(save);
    const lines = itemTemperLines(ring);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      for (let seed = 1; seed <= 3; seed++) {
        const r = send(save, { wish: 'temper', item: ring.id, line: line.key }, seed);
        if (!r.ok) throw new Error(r.error);
        const after = r.save.equippedByClass.sorceress!.ring1!;
        expect(after.forge?.t).toEqual({ [line.key]: 1 });
        expect(after.forgeLast).toBeUndefined();
        expect(r.done.gear).toBeDefined();
      }
    }
    expect(send(save, { wish: 'temper', item: ring.id, line: 'm99' })).toMatchObject({ ok: false, error: 'rule' });
    expect(send(save, { wish: 'temper', item: 'nothere0000000000', line: lines[0].key })).toMatchObject({ ok: false, error: 'gone' });
  });

  test('a temper refused where the Forge’s is: at its cap, or a magic item', () => {
    const save = ready();
    const ring = wornRing(save);
    const lines = itemTemperLines(ring);
    ring.forge = { t: { [lines[0].key]: 2 * lines.length } };
    expect(send(save, { wish: 'temper', item: ring.id, line: lines[0].key })).toMatchObject({ ok: false, error: 'forge:full' });
    delete ring.forge;
    ring.rarity = 'magic';
    expect(send(save, { wish: 'temper', item: ring.id, line: lines[0].key })).toMatchObject({ ok: false, error: 'forge:magic' });
    expect(save.christmas?.letter).toBeUndefined();
  });
});

describe('online', () => {
  test('the server reads a letter strictly: a wish on the list, and only what it picks', () => {
    expect(readAction({ kind: 'christmasLetter', cls: 'sorceress', wish: 'keys' })).toEqual({ kind: 'christmasLetter', cls: 'sorceress', wish: 'keys' });
    expect(readAction({ kind: 'christmasLetter', cls: 'sorceress', wish: 'skiller', page: 3 })).toEqual({ kind: 'christmasLetter', cls: 'sorceress', wish: 'skiller', page: 3 });
    expect(readAction({ kind: 'christmasLetter', cls: 'sorceress', wish: 'temper', item: 'abc123', line: 's2' })).toEqual({ kind: 'christmasLetter', cls: 'sorceress', wish: 'temper', item: 'abc123', line: 's2' });
    for (const bad of [
      { wish: 'torch' },
      { wish: 'keys', page: 1 },
      { wish: 'skiller' },
      { wish: 'skiller', page: 4 },
      { wish: 'temper', item: 'abc123' },
      { wish: 'temper', item: 'abc123', line: '__proto__' },
      { wish: 'soj', count: 2 },
    ]) {
      expect(readAction({ kind: 'christmasLetter', cls: 'sorceress', ...bad })).toBeNull();
    }
  });

  test('a run never writes the letter, nor takes it back', () => {
    const before = ready();
    const after = { ...ready(), christmas: { ...ALL_BACK, letter: 'soj' as const } };
    expect(ruleFault(before, after, 'sorceress')).toBe('christmas.letter');
    expect(ruleFault(after, before, 'sorceress')).toBe('christmas.letter');
  });
});
