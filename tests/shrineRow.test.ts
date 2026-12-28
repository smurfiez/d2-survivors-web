// The active shrine's countdown (HOR-1248) was pinned at a fixed 38px from the top, under the gold of the one-line run
// summary. HOR-1025 put the summary in rows (area, act and difficulty, kills, a Terror tier's affixes, gold), and 38px
// became the kills row, so the countdown was drawn over it. It's the summary's own last row now, under the gold, in its
// column, so it follows however many rows the summary has, at every layout.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));

describe("the shrine's countdown", () => {
  test('goes into the run summary, after its gold', () => {
    expect(source('src/game/shrines.ts')).toContain("const hud = document.getElementById('run-info') ?? document.getElementById('hud');");
    const page = source('play/index.html');
    const info = page.slice(page.indexOf('<div id="run-info">'), page.indexOf('</div>\n      <div id="boss"'));
    // The summary's rows in order, the gold last: the countdown, appended, comes under it.
    expect(info.indexOf('id="gold"')).toBeGreaterThan(info.indexOf('id="tier-affixes"'));
  });

  test('has no fixed offset of its own, and a line of its own in D2\'s rows (whose line-height is 0)', () => {
    const css = source('src/game/shrines.css');
    const rule = css.slice(css.indexOf('#shrine-buffs {'), css.indexOf('}', css.indexOf('#shrine-buffs {')));
    expect(rule).not.toMatch(/position:|top:|right:/);
    expect(rule).toContain('line-height: 1.35;');
  });

  test('hides in the camp with the run\'s other rows', () => {
    expect(source('src/style.css')).toContain('.in-camp #run-info > #shrine-buffs,');
  });
});
