// The touch Sell button in a run (HOR-1266): a mouse sells an item in a run's inventory with Shift-click, but a finger
// has no Shift, and the Sell button stood only at Charsi's (HOR-393, HOR-692), so on a touch screen nothing sold in
// a run. The character screen's actions offer sellHeld in a run too.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));

describe('the touch Sell button in a run', () => {
  test("sellHeld is offered in a run, not only with the stash between runs (Game.ts gearActions)", () => {
    const game = source('src/game/Game.ts');
    const start = game.indexOf('private gearActions(');
    const body = game.slice(start, game.indexOf('\n  }\n', start));
    const stashOnly = body.slice(body.indexOf('...(stash && {'), body.indexOf('\n      }),\n', body.indexOf('...(stash && {')));
    expect(body).toContain('sellHeld: () => {');
    expect(stashOnly).not.toContain('sellHeld');
    // The in-run drop is still a run's alone: between runs there's no ground, and only Wirt's Leg is let go of
    // (HOR-1271); nor in the camp, whose floor holds no items (HOR-1301, Game's dropAction).
    expect(body).toContain('...this.dropAction(stash, refresh, cls),');
    // A Codex and a spent quest copy are let go of too (HOR-2939, HOR-2982).
    expect(game).toContain('const kind = heldDrop(!stash && !this.camp, !!held && (isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(this.save, held.cls, held.item)));');
  });
});
