// HOR-2982: a Book of Skill whose gift the hero already has (a spent copy, "Its gift is already yours, so it does
// nothing") could never leave her: Charsi refused it and it never dropped, as a quest item Cain gave her is kept from
// loss (HOR-1636). A player had 12 cells of them across a Barbarian and a Paladin. A spent copy is let go of now,
// dropped, sold or discarded; one she can still use, or one Cain still owes her, stays bound. A gift is marked on her
// quests, never on the item, so letting a copy go gives nothing back.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { handOver, heldBound, spentCopy, useQuestItem } from '../src/game/cainRewards.ts';
import { buybackRoom, loadSave, sellHeld, soldItems, type Save } from '../src/game/meta.ts';
import { codexItem, questItem, searchItem } from '../src/game/questItems.ts';
import type { Item } from '../src/game/items.ts';

/** The amazon's save, Cain free, with Book N6 handed over to her and `read` on its tree 1 if asked. */
function withBook(read: boolean): { save: Save; book: Item } {
  const save = loadSave('amazon');
  save.cain = { freed: 'amazon', quests: { amazon: { N6: 'o' } } } as Save['cain'];
  const book = handOver(save, 'amazon').given[0];
  if (read) {
    // Read once; the same book, kept somewhere (a set-aside copy's bag), is the spent copy the player held.
    const copy = { ...book };
    expect(useQuestItem(save, 'amazon', book, 1).kind).toBe('used');
    save.inventoryByClass.amazon = [copy];
    return { save, book: copy };
  }
  return { save, book };
}

const hold = (save: Save, item: Item) => (save.cursor = { item, cls: 'amazon', from: { grid: 'inventory', x: 0, y: 0 } });

describe('a spent quest item can be let go of (HOR-2982)', () => {
  test('a Book whose tree she has read is spent, and no longer bound', () => {
    const { save, book } = withBook(true);
    expect(spentCopy(save, 'amazon', book)).toBe(true);
    expect(heldBound(save, 'amazon', book)).toBe(false);
  });

  test('the Book she can still read stays bound, and so does one Cain still owes her', () => {
    const { save, book } = withBook(false);
    expect(spentCopy(save, 'amazon', book)).toBe(false);
    expect(heldBound(save, 'amazon', book)).toBe(true);
    hold(save, book);
    expect(sellHeld(save)).toBe('refused');
    const owed = questItem('M6');
    save.cain!.quests!.amazon!.M6 = 'o';
    expect(heldBound(save, 'amazon', owed)).toBe(true);
    // The Search for Cain's items carry no quest: bound as before. The Codex never was.
    expect(heldBound(save, 'amazon', searchItem('key'))).toBe(true);
    expect(heldBound(save, 'amazon', codexItem())).toBe(false);
  });

  test("Charsi takes a spent copy, and her Buy Back gives it only to an inventory or a personal tab", () => {
    const { save, book } = withBook(true);
    hold(save, book);
    const sale = sellHeld(save);
    expect(sale).not.toBe('refused');
    expect(save.cursor).toBeUndefined();
    const sold = soldItems(save)[0];
    expect(sold.item).toBe(book);
    // Bought back from the menu with her bag full: never onto a shared tab.
    save.inventoryByClass.amazon = Array.from({ length: 40 }, (_, i) => ({ ...questItem('N6'), id: `x${i}`, at: { x: i % 10, y: Math.floor(i / 10) } }));
    save.stashTabs = { amazon: Array.from({ length: 100 }, (_, i) => ({ ...questItem('N6'), id: `p${i}`, at: { x: i % 10, y: Math.floor(i / 10) } })) } as Save['stashTabs'];
    expect(buybackRoom(save, sold, null)).toBeNull();
  });

  test('her drop takes a spent copy: to a run\'s ground, or let go of between runs', () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const start = game.indexOf('\n  private dropAction(');
    const drop = game.slice(start, game.indexOf('\n  }\n', start));
    expect(drop).toContain("if (held && heldBound(this.save, held.cls, held.item)) return { cantDrop: () => speak(cls, 'impossible') };");
    expect(drop).toContain('isCodex(held.item) || spentCopy(this.save, held.cls, held.item)');
    // The rule is the sell action's (HOR-7088, saveActions.ts), the screen saying her refusal.
    expect(readFileSync('src/game/saveActions.ts', 'utf8')).toContain("if (isWirtsLeg(item) || heldBound(save, cls, item)) return no('sale');");
    expect(game).toContain("if (!r.ok) return r.error === 'sale' ? this.refuseSale(cls) : undefined;");
  });
});
