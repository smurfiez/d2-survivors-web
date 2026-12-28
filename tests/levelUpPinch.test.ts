// HOR-4926: on a touch screen a pinch on the level-up's cards zoomed the page (their touch-action, manipulation,
// lets a pinch through), and the run under them takes none (#stage canvas, touch-action none), so after the pick the
// game stayed zoomed until another screen came up, and for good at level 99. The cards and all in them pan, never zoom.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = new TextDecoder().decode(readFileSync('src/style.css'));

/** The rule for `selector` inside the touch screens' block, `@media (pointer: coarse)`. */
function coarseRule(selector: string) {
  const block = css.slice(css.indexOf('@media (pointer: coarse) {'));
  const at = block.indexOf(`${selector} {`);
  return at < 0 ? '' : block.slice(at, block.indexOf('}', at));
}

test("a pinch on the level-up's cards zooms nothing, and a finger still pans them", () => {
  expect(coarseRule('#level-up,\n  #level-up *')).toContain('touch-action: pan-x pan-y;');
});

test('the run under the cards takes no pinch or pan', () => {
  expect(css).toMatch(/#stage canvas \{\s*touch-action: none;/);
});
