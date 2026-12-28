// HOR-2939: the Horadric Codex (HOR-2581) was a quest item like Cain's rewards, which Charsi won't buy and which never
// drop. A hero with every point read kept finding 2×2 books she couldn't use or get rid of, and they filled her
// inventory. The Codex is any hero's already (isBound); now Charsi buys it as a unique, it drops to a run's ground, and
// between runs it's let go of, gone, as Wirt's Leg is.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { heldDrop } from '../src/game/dropGuard.ts';
import { sellPrice } from '../src/game/items.ts';
import { charsiPays, loadSave, sellHeld, soldItems } from '../src/game/meta.ts';
import { codexItem, QUEST_ITEMS, questItem } from '../src/game/questItems.ts';

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

describe('the Horadric Codex can be sold, dropped or let go of (HOR-2939)', () => {
  test("Charsi buys it as a unique, onto her Buy Back page; Cain's own quest items she still refuses", () => {
    const codex = codexItem();
    expect(sellPrice(codex)).toBe(200);
    const save = loadSave('sorceress');
    save.cursor = { item: codex, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    const price = charsiPays(save, codex);
    expect(sellHeld(save)).toEqual({ item: codex, cls: 'sorceress', price });
    expect(save.cursor).toBeUndefined();
    expect(save.gold).toBe(price);
    expect(soldItems(save)[0].item).toBe(codex);

    const tome = questItem('N4');
    expect(sellPrice(tome)).toBe(0);
    save.cursor = { item: tome, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    expect(sellHeld(save)).toBe('refused');
    expect(save.cursor?.item).toBe(tome);
    expect(QUEST_ITEMS.codex.unbound).toBe(true);
  });

  test("it falls on a run's ground, and between runs (the camp, the stash) it's let go of, gone", () => {
    expect(heldDrop(true, true)).toBe('ground');
    expect(heldDrop(false, true)).toBe('discard');
    const start = game.indexOf('\n  private dropAction(');
    const drop = game.slice(start, game.indexOf('\n  }\n', start));
    expect(drop).toContain("if (held && heldBound(this.save, held.cls, held.item)) return { cantDrop: () => speak(cls, 'impossible') };");
    expect(drop).toContain('heldDrop(!stash && !this.camp, !!held && (isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(this.save, held.cls, held.item)))');
    // The character screen's Sell (a Shift-click, or a touch screen's button) asks the same.
    // The rule is the sell action's (HOR-7088, saveActions.ts), the screen saying her refusal.
    expect(readFileSync('src/game/saveActions.ts', 'utf8')).toContain("if (isWirtsLeg(item) || heldBound(save, cls, item)) return no('sale');");
    expect(game).toContain("if (!r.ok) return r.error === 'sale' ? this.refuseSale(cls) : undefined;");
  });
});
