// HOR-3277: on a leaderboard run's hero, inspected (HOR-2716), a finger's tap on a charm in her Charms window showed
// nothing: a tap on a grid's item picks it up (its box then shows by the hand), which the inspected screen's actions
// don't (leaderboardInspect.ts inspectActions), and only worn gear's first tap shows its box (HOR-2448's `peek`). Her
// charms now peek there as her worn gear does, so a tap shows a charm's box; a mouse's hover always did.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const character = new TextDecoder().decode(readFileSync('src/game/character.ts'));

describe("an inspected hero's charms show their box on a tap (HOR-3277)", () => {
  test("the Charms window's tiles peek on the inspected screen, as worn gear's do", () => {
    const charms = character.slice(character.indexOf("gridView(nodes.charms, 'charms', CHARMS, view.charms"), character.indexOf('} else nodes.charms?.replaceChildren();'));
    expect(charms).toContain('peek: !!view.inspect,');
  });

  test("a tile that peeks shows its box on a finger's first tap, and acts on the next", () => {
    expect(character).toContain('if (touch && acts.peek && !tooltip.shows(tile)) return tooltip.arm(item, tile);');
  });
});
