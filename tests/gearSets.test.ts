// HOR-8608: gear sets. A player (es) of several heroes moved every item by hand through the stash each time another
// hero played. Each hero keeps three sets of what she wears, by the items' ids, and one press puts one on: each item
// from where it lies (the stash, the Uniques tab, another hero's doll), what she wore put away. Both are save actions
// (saveActions.ts saveGearSet, wearGearSet), so the server runs the same steps; the action names no item.
import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearSetLines, gearSetsOf, readGearSets } from '../src/game/gearSets.ts';
import type { Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { loadSave, readSaveCode, saveCode, upgradeSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { forbidden } from '../src/game/online/runPatch.ts';
import { apply, commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { stableJson } from '../online/src/saveHash.ts';

const CLS: ClassName = 'sorceress';
const OTHER: ClassName = 'necromancer';
const KEY = 'd2-survivors/save/v1';

let ids = 0;
const item = (base: string, type: Item['type'], extra: Partial<Item> = {}): Item => ({ id: `g${++ids}`, base, type, rarity: 'magic', name: base, level: 30, mods: [], ...extra }) as Item;
const ring = () => item('Ring', 'ring');
const cap = () => item('Cap', 'head');
const amulet = () => item('Amulet', 'amulet');
const sword = () => item('Short Sword', 'weapon');
const buckler = () => item('Buckler', 'shield');
const charm = () => item('Small Charm', 'charm');

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

let seed = 1;
const act = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seed++ });
const saveSet = (index: number): ActionBody => ({ kind: 'saveGearSet', cls: CLS, index });
const wearSet = (index: number, cls: ClassName = CLS): ActionBody => ({ kind: 'wearGearSet', cls, index });

/** Every item the save holds, by id, with where it lies: no item ever in two places, none ever lost. */
function placesOf(save: Save): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const add = (it: Item | undefined, where: string) => it && found.set(it.id, [...(found.get(it.id) ?? []), where]);
  for (const [cls, list] of Object.entries(save.inventoryByClass)) for (const it of list ?? []) add(it, `inventory:${cls}`);
  for (const [cls, list] of Object.entries(save.charmsByClass ?? {})) for (const it of list ?? []) add(it, `charms:${cls}`);
  for (const [tab, list] of Object.entries(save.stashTabs)) for (const it of list ?? []) add(it, `stash:${tab}`);
  for (const it of save.uniques ?? []) add(it, 'uniques');
  for (const [cls, worn] of Object.entries(save.equippedByClass)) for (const [slot, it] of Object.entries(worn ?? {})) add(it, `worn:${cls}:${slot}`);
  for (const [cls, sets] of Object.entries(save.weaponSets ?? {})) for (const slot of ['weapon', 'shield'] as const) add(sets?.[slot], `away:${cls}:${slot}`);
  add(save.cursor?.item, 'hand');
  return found;
}
const ids$ = (save: Save) => [...placesOf(save).keys()].sort();
const where = (save: Save, it: Item) => placesOf(save).get(it.id);

/** A Sorceress dressed in `worn`, with `charms` in her Charms window. */
function dressed(worn: Partial<Record<string, Item>>, charms: Item[] = []): Save {
  const save = freshSave();
  save.equippedByClass[CLS] = { ...worn } as Save['equippedByClass'][typeof CLS];
  if (charms.length) save.charmsByClass = { [CLS]: charms.map((c, i) => Object.assign(c, { at: { x: i, y: 0 } })) };
  return save;
}

describe('saving a gear set (saveActions.ts saveGearSet)', () => {
  test('stores the ids of what she wears, her weapon set put away and which is on, and her charms, from the save', () => {
    const [a, b, c, d] = [cap(), sword(), buckler(), charm()];
    const save = dressed({ head: a, weapon: b }, [d]);
    save.weaponSets = { [CLS]: { active: 2, shield: c } };
    const r = act(save, saveSet(1));
    expect(r.ok && r.done.gearSet).toEqual({ saved: 'saved' });
    expect(gearSetsOf(save, CLS)).toEqual([null, { worn: { head: a.id, weapon: b.id }, away: { shield: c.id }, active: 2, charms: [d.id] }, null]);
  });

  test('with nothing on it clears the set, and the field goes once no set is left', () => {
    const save = dressed({ head: cap() });
    act(save, saveSet(0));
    save.equippedByClass[CLS] = {};
    const r = act(save, saveSet(0));
    expect(r.ok && r.done.gearSet).toEqual({ saved: 'cleared' });
    expect(save.gearSets).toBeUndefined();
  });

  test('refused with an item in her hand, or a place past the third set', () => {
    const save = dressed({ head: cap() });
    save.cursor = { item: ring(), cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
    expect(act(save, saveSet(0))).toMatchObject({ ok: false, error: 'busy' });
    delete save.cursor;
    expect(act(save, saveSet(3))).toMatchObject({ ok: false, error: 'rule' });
    expect(save.gearSets).toBeUndefined();
  });
});

describe('wearing a gear set (saveActions.ts wearGearSet)', () => {
  test('takes each item from the stash and the Uniques tab, and puts what she wore in her personal tab', () => {
    const [hat, amu, r1, old] = [cap(), amulet(), ring(), cap()];
    const save = dressed({ head: hat, amulet: amu, ring1: r1 });
    act(save, saveSet(0));
    // She takes them off by hand into the shared tab, and wears an old cap.
    save.equippedByClass[CLS] = { head: old };
    save.stashTabs.shared2 = [Object.assign(hat, { at: { x: 0, y: 0 } }), Object.assign(amu, { at: { x: 3, y: 0 } })];
    save.inventoryByClass[CLS] = [Object.assign(r1, { at: { x: 5, y: 1 } })];
    const before = ids$(save);
    const r = act(save, wearSet(0));
    expect(r.ok).toBe(true);
    expect(r.ok && r.done.gearSet).toEqual({ moved: 3, off: 1, missing: 0, from: [] });
    expect(save.equippedByClass[CLS]).toEqual({ head: hat, amulet: amu, ring1: r1 });
    expect(hat.at).toBeUndefined();
    expect(where(save, old)).toEqual([`stash:${CLS}`]);
    expect(ids$(save)).toEqual(before);
  });

  test("takes what another hero wears off her, and says whose; that hero's own inventory stays hers", () => {
    const [hat, r1, kept] = [cap(), ring(), ring()];
    const save = dressed({ head: hat, ring1: r1 });
    act(save, saveSet(0));
    save.equippedByClass[CLS] = {};
    save.equippedByClass[OTHER] = { head: hat };
    save.inventoryByClass[OTHER] = [Object.assign(r1, { at: { x: 0, y: 0 } })];
    save.stashTabs[OTHER] = [Object.assign(kept, { at: { x: 0, y: 0 } })];
    const r = act(save, wearSet(0));
    expect(r.ok && r.done.gearSet).toEqual({ moved: 1, off: 0, missing: 1, from: [OTHER] });
    expect(r.ok && r.done.gear).toEqual([
      { cls: CLS, owner: 'hero' },
      { cls: OTHER, owner: 'hero' },
    ]);
    expect(save.equippedByClass[CLS]).toEqual({ head: hat });
    expect(save.equippedByClass[OTHER]).toEqual({});
    expect(where(save, r1)).toEqual([`inventory:${OTHER}`]);
    expect(gearSetLines(1, r.ok ? r.done.gearSet! : 'same', () => 'Necromancer')).toEqual(['Gear set 1 on', '1 item of the set was not found', 'Taken from your Necromancer']);
  });

  test('puts the weapon set put away back and the set that was on, and the charms on free cells, the kept ones staying put', () => {
    const [w1, s2, keep, add, drop] = [sword(), buckler(), charm(), charm(), charm()];
    const save = dressed({ weapon: w1 }, [keep, add]);
    save.weaponSets = { [CLS]: { active: 1, shield: s2 } };
    act(save, saveSet(2));
    // She swaps to set II, puts a charm away and another in.
    save.equippedByClass[CLS] = { shield: s2 };
    save.weaponSets = { [CLS]: { active: 2, weapon: w1 } };
    save.charmsByClass![CLS] = [keep, Object.assign(drop, { at: { x: 1, y: 0 } })];
    save.stashTabs.shared1 = [Object.assign(add, { at: { x: 0, y: 0 } })];
    const keepAt = { ...keep.at! };
    const r = act(save, wearSet(2));
    expect(r.ok).toBe(true);
    expect(save.equippedByClass[CLS]).toEqual({ weapon: w1 });
    expect(save.weaponSets).toEqual({ [CLS]: { active: 1, shield: s2 } });
    expect(save.charmsByClass![CLS].map((c) => c.id).sort()).toEqual([keep.id, add.id].sort());
    expect(keep.at).toEqual(keepAt);
    expect(where(save, drop)).toEqual([`stash:${CLS}`]);
  });

  test('a unique that comes off goes to its free place on the Uniques tab, as Collect would put it', () => {
    const shako = item('Shako', 'head', { rarity: 'unique', name: 'Harlequin Crest' });
    const plain = cap();
    const save = dressed({ head: plain });
    act(save, saveSet(0));
    save.equippedByClass[CLS] = { head: shako };
    save.stashTabs.shared1 = [Object.assign(plain, { at: { x: 0, y: 0 } })];
    expect(act(save, wearSet(0)).ok).toBe(true);
    // The Uniques tab keeps D2's own uniques alone: where its tables are here, Harlequin Crest goes there.
    expect([['uniques'], [`stash:${CLS}`]]).toContainEqual(where(save, shako));
  });

  test('says so and changes nothing when she wears it already', () => {
    const save = dressed({ head: cap(), ring2: ring() });
    act(save, saveSet(0));
    const before = stableJson(save);
    const r = act(save, wearSet(0));
    expect(r.ok && r.done.same).toBe(true);
    expect(stableJson(save)).toBe(before);
  });

  test('with no room for what comes off, is refused whole: the save as it was, by apply and by commit', () => {
    const want = cap();
    const save = dressed({ head: want });
    act(save, saveSet(0));
    save.equippedByClass[CLS] = { head: cap(), amulet: amulet() };
    // Every tab and her inventory full of rings; the cap she wants on the Uniques tab's other heroes' reach: the first
    // shared tab, on a ring's cell.
    const full = () => Array.from({ length: 120 }, (_, i) => Object.assign(ring(), { at: { x: i % 10, y: Math.floor(i / 10) } }));
    for (const tab of [CLS, 'shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6']) save.stashTabs[tab as 'shared1'] = full();
    save.inventoryByClass[CLS] = Array.from({ length: 40 }, (_, i) => Object.assign(ring(), { at: { x: i % 10, y: Math.floor(i / 10) } }));
    save.equippedByClass[OTHER] = { head: want };
    const before = stableJson(save);
    const pure = apply(save, { ...wearSet(0), seed: 5 });
    expect(pure).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(pure.save).toBe(save);
    expect(act(save, wearSet(0))).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(stableJson(save)).toBe(before);
  });

  test('an id that names two items is refused before anything moves', () => {
    const hat = cap();
    const save = dressed({ head: hat });
    act(save, saveSet(0));
    save.equippedByClass[CLS] = { amulet: amulet() };
    save.stashTabs.shared1 = [Object.assign(hat, { at: { x: 0, y: 0 } }), Object.assign({ ...hat }, { at: { x: 3, y: 0 } })];
    const before = stableJson(save);
    expect(act(save, wearSet(0))).toMatchObject({ ok: false, error: 'ambiguous' });
    expect(stableJson(save)).toBe(before);
  });

  test('refused with no set saved there, or an item in her hand', () => {
    const save = dressed({ head: cap() });
    expect(act(save, wearSet(1))).toMatchObject({ ok: false, error: 'nothing' });
    act(save, saveSet(1));
    save.cursor = { item: ring(), cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } };
    expect(act(save, wearSet(1))).toMatchObject({ ok: false, error: 'busy' });
  });

  test('never loses an item nor puts one in two places, over random camps of sets saved and worn by two heroes', () => {
    let state = 7;
    const rand = (n: number) => ((state = (state * 1103515245 + 12345) >>> 0) % n);
    const makers = [ring, cap, amulet, sword, buckler, charm];
    for (let camp = 0; camp < 60; camp++) {
      const save = freshSave();
      const loose = Array.from({ length: 14 }, () => makers[rand(makers.length)]());
      save.stashTabs.shared1 = loose.map((it, i) => Object.assign(it, { at: { x: (i * 2) % 10, y: Math.floor((i * 2) / 10) * 3 } }));
      const before = ids$(save);
      for (let step = 0; step < 25; step++) {
        const cls = rand(2) ? CLS : OTHER;
        const n = rand(3);
        const roll = rand(4);
        if (roll === 0) act(save, { kind: 'saveGearSet', cls, index: n });
        else if (roll === 1) act(save, wearSet(n, cls));
        else {
          // A hand moves one item from the shared tab onto her, or off her into the tab, as the screen would.
          const tab = save.stashTabs.shared1 ?? [];
          const pick = tab[rand(Math.max(1, tab.length))];
          if (pick) act(save, { kind: 'equip', cls, owner: 'hero', item: pick.id, stash: true });
        }
        const places = placesOf(save);
        for (const [id, at] of places) expect(at, `item ${id} at step ${step}`).toHaveLength(1);
        expect(ids$(save)).toEqual(before);
      }
    }
  });
});

describe('gear sets in the save', () => {
  test('a save from before them loads with none, and as it was', () => {
    const save = dressed({ head: cap() });
    const raw = JSON.parse(JSON.stringify(save));
    const read = upgradeSave(raw, { lastClass: CLS, hc: false }).save;
    expect(read.gearSets).toBeUndefined();
    expect(stableJson(read)).toBe(stableJson(upgradeSave(JSON.parse(JSON.stringify(save)), { lastClass: CLS, hc: false }).save));
  });

  test('a stored save and a save code carry them; what makes no sense is dropped, never the save', async () => {
    const save = dressed({ head: cap(), ring1: ring() });
    act(save, saveSet(0));
    act(save, saveSet(2));
    const read = upgradeSave(JSON.parse(JSON.stringify(save)), { lastClass: CLS, hc: false }).save;
    expect(read.gearSets).toEqual(save.gearSets);
    const code = await readSaveCode(await saveCode(save));
    expect('save' in code && code.save.gearSets).toEqual(save.gearSets);
    expect(readGearSets({ sorceress: [{ worn: { head: 'a b', ring1: 'ok1', ring2: 'ok1' }, charms: ['c1', 7] }, 'x', null, { worn: {} }], nobody: [{ worn: { head: 'h' } }] })).toEqual({
      sorceress: [{ worn: { ring1: 'ok1' }, charms: ['c1'] }],
    });
  });

  test("the server's reader takes the hero and the set's place alone: an item list sent with it goes, a place past three is no action", () => {
    expect(readAction({ kind: 'wearGearSet', cls: CLS, index: 2, items: [{ id: 'x', base: 'Ring' }] })).toEqual({ kind: 'wearGearSet', cls: CLS, index: 2 });
    expect(readAction({ kind: 'saveGearSet', cls: CLS, index: 0, set: { worn: { head: 'forged' } } })).toEqual({ kind: 'saveGearSet', cls: CLS, index: 0 });
    expect(readAction({ kind: 'wearGearSet', cls: CLS, index: 3 })).toBeNull();
    expect(readAction({ kind: 'saveGearSet', cls: 'nobody', index: 0 })).toBeNull();
  });

  test("a run's batch may never write them: only the camp's actions do", () => {
    expect(forbidden({ path: ['gearSets', CLS], value: [{ worn: { head: 'x' } }] }, CLS)).toBe('gearSets');
    expect(forbidden({ path: ['gearSets'] }, CLS)).toBe('gearSets');
  });

  test('every line a player reads in Korean, Simplified and Traditional Chinese', () => {
    const lines = [
      ...gearSetLines(2, 'same', () => 'Necromancer'),
      ...gearSetLines(2, { saved: 'saved' }, () => ''),
      ...gearSetLines(2, { saved: 'cleared' }, () => ''),
      ...gearSetLines(2, { moved: 1, off: 1, missing: 2, from: ['necromancer'] }, () => 'Necromancer'),
      ...gearSetLines(2, { moved: 1, off: 1, missing: 1, from: [] }, () => ''),
    ];
    for (const [dict, check] of [
      [ko, untranslated],
      [zh, untranslatedChinese],
      [zhTW, untranslatedChinese],
    ] as const) {
      const t = new Translator([dict as Record<string, string>]);
      expect(lines.filter((line) => check(t, line) !== null)).toEqual([]);
    }
  });
});
