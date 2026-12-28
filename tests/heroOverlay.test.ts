// The campfire draws a hero's *s.dc6 layer frame for frame over its walk or pose, only when the two line up (HOR-908):
// the Amazon's spear layer (AMFWs, 44 frames) over her 54-frame walk out twirled a second spear out of step.
import { describe, expect, test } from 'vitest';
import { matchedOverlay, type FrontendAnim } from '../src/game/frontend/manifest.ts';

const anim = (frames: number): FrontendAnim => ({ file: 'f.png', frames, columns: 8, width: 100, height: 100, originX: 50, originY: 90, fps: 25 });

describe('a hero walk overlay', () => {
  test("the Amazon's spear layer, ten frames short of her walk, is left out", () => {
    expect(matchedOverlay(anim(54), anim(44))).toBeUndefined();
  });

  test("a layer with its walk's frames is drawn (the Barbarian's axe, the Sorceress's lightning)", () => {
    const axe = anim(64);
    expect(matchedOverlay(anim(64), axe)).toBe(axe);
  });

  test('no layer, none drawn', () => {
    expect(matchedOverlay(anim(38), undefined)).toBeUndefined();
  });
});
