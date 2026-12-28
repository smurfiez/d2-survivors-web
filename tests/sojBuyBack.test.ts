// HOR-6410: a player said a Stone of Jordan sold to Charsi, bought back from her Buy Back page and sold again calls the
// Diablo Clone again and again. One Stone counts once (clone.ts sojSold, Save.sojSold by its id). HOR-9205 (the owner,
// 7 Dec: "you should not be able to rebuy it"): a Stone that counted is spent, never on her page (meta.ts soldItems).
// Played here as the game does it (Game.ts sold: the sale, the save written, then the Stone's count; autoSell: soldOff,
// then the count), across a save written and read back.
import { describe, expect, test } from 'vitest';
import { cloneFor, cloneSlain, sojSold, WALKS_LINE } from '../src/game/clone.ts';
import { readItem, type Item } from '../src/game/items.ts';
import { buyBack, loadSave, sellTo, soldItems, soldOff, writeSave, type Save } from '../src/game/meta.ts';
import { commit } from '../src/game/saveActions.ts';

const CLS = 'paladin' as const;

const stone = (id = 'soj00001mhj2k000') =>
  readItem({ id, base: 'Ring', type: 'ring', rarity: 'unique', name: 'The Stone of Jordan', level: 50, mods: [{ stat: 'allSkills', value: 1 }] })!;
const ring = (id: string) => readItem({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 30, mods: [{ stat: 'life', value: 10 }] })!;

/** The stored save, as the game reads it on its next start. */
const reloaded = (): Save => loadSave(CLS);

/** Her sale at Charsi's window, as Game.ts sells: the gold and Buy Back, the save written, then the Stone counted. */
function sell(save: Save, item: Item) {
  sellTo(save, CLS, item);
  writeSave(save);
  return sojSold(save, CLS, item);
}

function start(tiers: boolean): Save {
  localStorage.clear();
  const save = loadSave(CLS);
  if (tiers) save.terror = { [CLS]: { open: 5, best: 4, cleared: 4, offers: [], waves: true } };
  save.gold = 1e9;
  writeSave(save);
  return save;
}

const onPage = (save: Save, item: Item) => soldItems(save).some((s) => s.item.id === item.id);

describe('a Stone of Jordan whose sale counted for the Diablo Clone (HOR-9205)', () => {
  test("is spent: never on Charsi's page, and not bought back, across the save read back", () => {
    let save = start(true);
    const soj = stone();
    expect(sell(save, soj)).toContain(WALKS_LINE);
    expect(onPage(save, soj)).toBe(false);
    // The raw entry the save still holds, as a forged or stale call would pass it: refused, the gold kept.
    const entry = save.sold!.find((s) => s.item.id === soj.id)!;
    const gold = save.gold;
    expect(buyBack(save, entry, CLS)).toBeNull();
    expect(save.gold).toBe(gold);
    writeSave(save);
    save = reloaded();
    expect(onPage(save, soj)).toBe(false);
    expect(commit(save, { kind: 'buyBack', buyer: CLS, item: soj.id, seed: 1 }).ok).toBe(false);
    expect(commit(save, { kind: 'buyBack', buyer: null, item: soj.id, seed: 1 }).ok).toBe(false);
  });

  test("AUTO SELL's sale in a run counts it, and spends it alike", () => {
    const save = start(true);
    const soj = stone();
    soldOff(save, CLS, soj);
    expect(sojSold(save, CLS, soj)).toContain(WALKS_LINE);
    expect(onPage(save, soj)).toBe(false);
  });

  test("a Stone sold while the Clone waits only counts, and is spent too; the hero's other sales stay on her page", () => {
    const save = start(true);
    const first = stone('soj00001mhj2k000');
    const second = stone('soj00002mhj2k000');
    const other = ring('ring0001mhj2k000');
    sell(save, first);
    expect(sell(save, second)).not.toContain(WALKS_LINE);
    sell(save, other);
    expect(soldItems(save).map((s) => s.item.id)).toEqual([other.id]);
    expect(buyBack(save, soldItems(save)[0], CLS)?.id).toBe(other.id);
  });

  test('a counted Stone bought back before HOR-9205 and sold again calls no one, and is gone from her page', () => {
    let save = start(true);
    const soj = stone();
    // The save as the build before left it: the Stone counted, then bought back into her bag.
    save.sojSold = [soj.id];
    save.clones = { [CLS]: { soj: soj.id } };
    cloneSlain(save, CLS);
    writeSave(save);
    save = reloaded();
    expect(sell(save, readItem(JSON.parse(JSON.stringify(soj)))!)).toBeNull();
    expect(cloneFor(save, CLS)).toBeNull();
    expect(onPage(save, soj)).toBe(false);
  });
});

describe('a Stone of Jordan sold with no Terror tiers open', () => {
  test('counts nothing, and is bought back as any sale', () => {
    let save = start(false);
    const soj = stone();
    expect(sell(save, soj)).toBeNull();
    writeSave(save);
    save = reloaded();
    expect(onPage(save, soj)).toBe(true);
    const back = buyBack(save, soldItems(save).find((s) => s.item.id === soj.id)!, CLS);
    expect(back?.id).toBe(soj.id);
  });
});
