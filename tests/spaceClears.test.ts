// HOR-3379: D2's Space shuts every open panel at once, its "clear screen" (the inventory, the character screen, the skill
// tree, the Quest Log, a trade window, the waypoint), and a player missed it. Space did nothing in a run or the camp, so
// it breaks nothing there; the death and victory screen keeps its Space (another run), and the cards and the Esc menu
// aren't panels.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clearsScreen, KeyRoute } from '../src/game/keyRoute.ts';

const hud = new TextDecoder().decode(readFileSync('src/game/hud.ts'));
const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

/** Each `this.open(<overlay>, ...)` in hud.ts with its key handler's text, by overlay. */
function handlers(): [string, string][] {
  const found: [string, string][] = [];
  for (const m of hud.matchAll(/this\.open\(([\w.]+), \(e\) => \{/g)) {
    const end = hud.indexOf('\n    });', m.index);
    found.push([m[1], hud.slice(m.index, end)]);
  }
  return found;
}

describe('Space shuts the open panels, as D2 does (HOR-3379)', () => {
  test('Space is the key, and the open screen gets it', () => {
    expect(clearsScreen({ code: 'Space' })).toBe(true);
    expect(clearsScreen({ code: 'Escape' })).toBe(false);
    const route = new KeyRoute(() => null);
    const seen: string[] = [];
    route.open((e) => seen.push(e.code));
    route.key({ code: 'Space', repeat: false, timeStamp: 1 } as KeyboardEvent);
    expect(seen).toEqual(['Space']);
  });

  test("every panel's keys shut it on Space; the cards, the Esc menu and the death screen keep theirs", () => {
    const all = handlers();
    const panels = ['this.town', 'this.character', 'this.waypoint', 'this.leaderboard', 'this.questLog', 'menu'];
    for (const [overlay, handler] of all) {
      if (panels.includes(overlay)) expect(handler, overlay).toContain('clearsScreen(e)');
      else expect(handler, overlay).not.toContain('clearsScreen(e)');
    }
    // Both character screens (the trade window's and the hero's own), and every panel found.
    expect(all.filter(([o]) => o === 'this.character')).toHaveLength(2);
    for (const panel of panels) expect(all.some(([o]) => o === panel), panel).toBe(true);
  });

  test('the skill tree, which the game shuts, on Space too', () => {
    expect(game).toContain("if ((e.code === 'Escape' || clearsScreen(e)) && (this.state === 'playing' || this.state === 'camp') && this.hud.skillsOpen) {");
  });
});
