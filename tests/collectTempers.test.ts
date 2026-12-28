// HOR-8400: the stash's Collect never takes a copy Charsi's Forge worked on. A player online had two Mara's
// Kaleidoscopes in the inventory, a fresh 20 res one and a 30 res one tempered before, set the fresh one apart and
// pressed Collect all: the tempered one was the copy that went into the Uniques tab, out of the inventory, its tempers
// with it. The owner, 21 Nov: "tempers shouldn't be lost". A copy holding tempers or an upgrade stays where it lies,
// offline (commit, as Game.act runs it) and on the server (serverRules.apply, the account object's), and the copy the
// tab keeps is never swapped for it; one put in by hand keeps its tempers on the tab, and through the save read back.
import { describe, expect, test } from 'vitest';
import { makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { loadSave, writeSave, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { collectAll, forged, toCollect } from '../src/game/uniquesTab.ts';
import type { ForgeState } from '../src/leaderboard/forge.ts';

const CLS = 'sorceress' as const;
const KEY = 'd2-survivors/save/v1';
const MARA = uniqueList().find((u) => u.name === "Mara's Kaleidoscope")!;
/** Three tempers on its resistances' line, as the player's had. */
const TEMPERED: ForgeState = { t: { s1: 3 } };

/** A Mara's Kaleidoscope of `res` to every resistance, with `forge`'s work on it, lying at `x`. */
function mara(res: number, forge?: ForgeState, x = 0): Item {
  const item = makeUnique(MARA, 60, 85);
  item.stats = [
    { stat: 'item_allskills', value: 2 },
    ...['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value: res })),
    ...['strength', 'dexterity', 'vitality', 'energy'].map((stat) => ({ stat, value: 5 })),
  ];
  if (forge) item.forge = structuredClone(forge);
  item.at = { x, y: 0 };
  return item;
}

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

let seed = 1;
/** `body` as offline play commits it (Game.act). */
const offline = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seed++ });
/** `body` as the account object applies it online: read as sent, on the stored save's JSON. */
function online(save: Save, body: ActionBody) {
  const action = serverRules.readAction(JSON.parse(JSON.stringify(body)));
  expect(action).not.toBeNull();
  const r = serverRules.apply(JSON.parse(JSON.stringify(save)), action!, seed, seed++);
  return r.ok ? { ok: true as const, save: r.save as unknown as Save } : r;
}
const ids = (items: readonly Item[] | undefined) => (items ?? []).map((item) => item.id);

describe('what Collect takes (uniquesTab.ts toCollect, collectAll)', () => {
  test("the player's case: the fresh copy set apart in a stash tab goes in, the tempered one stays in the inventory", () => {
    const save = freshSave();
    const fresh = mara(20);
    const tempered = mara(30, TEMPERED, 2);
    const inventory = [tempered];
    const shared = [fresh];
    expect(toCollect(save, [...inventory, ...shared])).toEqual([fresh]);
    expect(collectAll(save, [inventory, shared])).toEqual([fresh]);
    expect(save.uniques).toEqual([fresh]);
    expect(inventory).toEqual([tempered]);
    expect(tempered.forge).toEqual(TEMPERED);
    expect(tempered.at).toEqual({ x: 2, y: 0 });
  });

  test('the fresh copy put in the Uniques tab by hand: Collect takes nothing, and the kept copy is never swapped', () => {
    const save = freshSave();
    const fresh = mara(20);
    save.uniques = [fresh];
    const inventory = [mara(30, TEMPERED)];
    expect(toCollect(save, inventory)).toEqual([]);
    expect(collectAll(save, [inventory])).toEqual([]);
    expect(save.uniques).toEqual([fresh]);
    expect(save.uniques[0]).toBe(fresh);
    expect(inventory[0].forge).toEqual(TEMPERED);
  });

  test('a tempered or upgraded only copy stays where it lies; a plain one, or one the Forge left nothing on, goes in', () => {
    for (const forge of [TEMPERED, { up: 1 }, { t: { s1: 1 }, up: 2 }] as ForgeState[]) {
      const item = mara(25, forge);
      expect(forged(item), JSON.stringify(forge)).toBe(true);
      expect(toCollect(freshSave(), [item]), JSON.stringify(forge)).toEqual([]);
    }
    // A Hellforge that bricked leaves the item as it rolled, nothing on it to lose (leaderboard/forge.ts hellforged).
    for (const forge of [undefined, { hf: 1 }] as (ForgeState | undefined)[]) {
      const item = mara(25, forge);
      expect(forged(item), JSON.stringify(forge)).toBe(false);
      expect(toCollect(freshSave(), [item]), JSON.stringify(forge)).toEqual([item]);
    }
  });
});

describe('the Collect save action, offline and on the server (saveActions.ts collectAll)', () => {
  /**
   * The player's camp: the tempered copy in the inventory, and `fresh` beside it, if any. Collect takes from the
   * inventory alone since HOR-8407, so the fresh copy lies there too.
   */
  function camp(fresh: Item | null) {
    const save = freshSave();
    const tempered = mara(30, TEMPERED, 2);
    save.inventoryByClass[CLS] = fresh ? [fresh, tempered] : [tempered];
    save.stashTabs = {};
    return { save, tempered };
  }

  for (const [how, act] of [
    ['offline', offline],
    ['on the server', online],
  ] as const) {
    test(`${how}: the fresh copy goes in, the tempered one stays in the inventory with its tempers`, () => {
      const fresh = mara(20);
      const { save, tempered } = camp(fresh);
      const r = act(save, { kind: 'collectAll', cls: CLS });
      expect(r.ok).toBe(true);
      const after = 'save' in r && r.ok ? r.save : save;
      expect(ids(after.uniques)).toEqual([fresh.id]);
      expect(after.inventoryByClass[CLS]).toHaveLength(1);
      expect(after.inventoryByClass[CLS]![0]).toMatchObject({ id: tempered.id, forge: TEMPERED, at: { x: 2, y: 0 } });
    });

    test(`${how}: with only the tempered copy, nothing to put in, and nothing moves`, () => {
      const { save, tempered } = camp(null);
      const r = act(save, { kind: 'collectAll', cls: CLS });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe('nothing');
      expect(save.uniques).toBeUndefined();
      expect(save.inventoryByClass[CLS]).toEqual([tempered]);
      expect(tempered.forge).toEqual(TEMPERED);
    });
  }
});

describe('a tempered copy put on the Uniques tab by hand keeps its tempers there', () => {
  test('offline, and through the save written and read back', () => {
    const save = freshSave();
    const tempered = mara(30, TEMPERED);
    save.inventoryByClass[CLS] = [tempered];
    expect(offline(save, { kind: 'toStash', cls: CLS, item: tempered.id, page: 'uniques' }).ok).toBe(true);
    expect(save.uniques).toEqual([tempered]);
    expect(tempered.forge).toEqual(TEMPERED);
    expect(writeSave(save)).toBe(true);
    expect(loadSave(CLS).uniques?.[0]).toMatchObject({ id: tempered.id, forge: TEMPERED });
  });

  test("on the server, and through its read of the stored save", () => {
    const save = freshSave();
    const tempered = mara(30, TEMPERED);
    save.inventoryByClass[CLS] = [tempered];
    const r = online(save, { kind: 'toStash', cls: CLS, item: tempered.id, page: 'uniques' });
    expect(r.ok).toBe(true);
    const after = (r as { save: Save }).save;
    expect(after.uniques?.[0]).toMatchObject({ id: tempered.id, forge: TEMPERED });
    const read = serverRules.upgrade(JSON.parse(JSON.stringify(after)), new Map()) as unknown as Save;
    expect(read.uniques?.[0]).toMatchObject({ id: tempered.id, forge: TEMPERED });
  });
});
