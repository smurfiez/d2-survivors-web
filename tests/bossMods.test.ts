// HOR-5083: on a 1210×698 touch screen a monster's enchantments under its bar ran into a Terror tier's rows at the top
// right, and on a 4:3 one over them. Their width counted the rows' 8 px margin as the gap between them.
import { describe, expect, test } from 'vitest';
import { bossModsWidth } from '../src/game/d2hud.ts';

// The frame's pixels: D2's 800 wide, the run's rows at most 150 wide, ending at their right edge.
const ROWS = 150;
const modsRight = (rowsRight: number) => 400 + bossModsWidth(rowsRight) / 2;

/** Where style.css puts the rows' right edge on a touch screen, `width`×`height` CSS px, in the frame. */
function touchRowsRight(width: number, height: number) {
  const scale = Math.min(width / 800, height / 600);
  return 800 - Math.max(8, 400 - (width / 2 - 148) / scale);
}

describe("a monster's enchantments", () => {
  test('end clear of the rows at their widest, on a desktop', () => {
    expect(800 - 8 - ROWS - modsRight(800 - 8)).toBeGreaterThanOrEqual(12);
  });

  test('end clear of them on touch screens, 1210×698 and 4:3 ones', () => {
    for (const [w, h] of [[1210, 698], [1024, 768], [1180, 820], [1366, 1024], [1133, 744]]) {
      const right = touchRowsRight(w, h);
      expect(right - ROWS - modsRight(right), `${w}×${h}`).toBeGreaterThanOrEqual(12);
    }
  });

  test('keep the monster bar column at the least, centred in the frame', () => {
    expect(bossModsWidth(500)).toBe(200);
    expect(bossModsWidth(800 - 8)).toBe(460);
  });
});
