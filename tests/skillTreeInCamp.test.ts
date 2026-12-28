// The skill tree in the Rogue Encampment (HOR-1276): T opened it only in a run (state 'playing'), so in the camp a kept
// hero's build couldn't be looked at before a run. T, the mini panel's Skill Tree and the pad's skills button (which
// presses T) open it in the camp too, read-only as in a run; not while the heroes swap at the bonfire, and a swap
// closes it. Esc closes it there first, and the hero stands while it's open, as a run holds for it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

/** The body of Game.ts's method `name`. */
function method(name: string) {
  const start = Math.max(game.indexOf(`\n  private ${name}(`), game.indexOf(`\n  private async ${name}(`));
  expect(start).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe('the skill tree in the camp', () => {
  test('opens in a run and in the camp, not while the heroes swap; closes from either', () => {
    expect(method('toggleSkillTree')).toContain("this.state === 'playing' || (this.state === 'camp' && (this.hud.skillsOpen || !this.swapping))");
  });

  test('T and the mini panel go through it (the pad presses T)', () => {
    expect(game).toContain("else if (isKey(e, 'skills')) this.toggleSkillTree();");
    expect(game).toContain('skills: () => this.toggleSkillTree(),');
  });

  test('Esc closes it in the camp before the menu, and Space too (HOR-3379)', () => {
    expect(game).toContain("if ((e.code === 'Escape' || clearsScreen(e)) && (this.state === 'playing' || this.state === 'camp') && this.hud.skillsOpen) {");
    expect(game).toContain('this.hud.toggleSkills(this.kit);\n      }\n      else if (e.code === \'Escape\' || isKey(e, \'menu\')) {');
  });

  test('a swap closes it, and the hero stands while it is open', () => {
    const swap = method('swapHero');
    expect(swap.indexOf('if (this.hud.skillsOpen) this.hud.toggleSkills(this.kit);')).toBeGreaterThan(swap.indexOf('this.swapping = true;'));
    // Online, a popup over the camp holds her too (HOR-7092, onlineCampPopup.test.ts).
    expect(method('updateCamp')).toContain('if (this.swapping || this.hud.skillsOpen || this.hud.questLogOpen || this.onlinePopupUp) {');
  });
});
