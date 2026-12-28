// HOR-1301: in the Rogue Encampment, the character screen (I or C), Charsi's and Gheed's windows offered a run's Drop.
// It laid the item on the camp's world, whose floor shows no items and picks none up, so one stray click outside the
// panels lost any item, a unique as soon as one, with no word. The camp is between runs: the item stays in the hand,
// as at the stash chest, and the hero says D2's "I can't"; Wirt's Leg alone is let go of (HOR-1271).
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { heldDrop } from '../src/game/dropGuard.ts';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));
const game = source('src/game/Game.ts');

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = game.indexOf(`\n  private ${name}(`);
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe('what a drop outside the panels does (HOR-1301)', () => {
  test("on a run's ground it falls there, leg or not", () => {
    expect(heldDrop(true, false)).toBe('ground');
    expect(heldDrop(true, true)).toBe('ground');
  });

  test('with no ground the leg is let go of, anything else stays in the hand', () => {
    expect(heldDrop(false, true)).toBe('discard');
    expect(heldDrop(false, false)).toBeNull();
  });

  test("the camp is no run's ground: every window over it (C, Charsi's, Gheed's) keeps the item in hand", () => {
    const drop = method('dropAction');
    expect(drop).toContain('heldDrop(!stash && !this.camp,');
    expect(drop).toContain("return this.camp ? { cantDrop: () => speak(cls, 'impossible') } : {};");
    // Every character screen and trade window takes its drop from there.
    expect(method('gearActions')).toContain('...this.dropAction(stash, refresh, cls),');
    expect(game.match(/drop: \(\) => this\.dropHeld\(/g)).toHaveLength(1);
  });

  test("dropHeld itself never lays an item on the camp's floor", () => {
    expect(method('dropHeld')).toContain("if (!held || this.state !== 'character' || this.camp ||");
  });

  test('a click outside with no drop asks cantDrop, and still never drops', () => {
    const screen = source('src/game/character.ts');
    expect(screen).toContain('if (!drop) return void screen.actions.cantDrop?.();');
  });
});
