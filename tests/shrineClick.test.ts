// A click on a shrine walks her to its feet (HOR-1400). Walking into its feet uses it, but a click on the tall standing
// stone of Act I (D2's own art, 134 pixels high) walked her to the spot clicked, near the top of the stone and out of
// reach of its feet, so the shrine seemed impossible to click.
import { beforeEach, expect, test, vi } from 'vitest';
import { Shrines } from '../src/game/shrines.ts';

beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

// Act I's standing stone with its candles: 71×121, its feet 97 pixels down (scenery.json's third Act I shrine).
const STONE = { width: 71, height: 121, anchorX: 32 / 71, anchorY: 97 / 121 };
const label = (x: number, y: number) => ({ x, y, width: 80, height: 12, visible: true });

function shrines(...placed: { x: number; y: number; mode: 'NU' | 'OP' | 'ON' }[]) {
  const s = new Shrines({}, () => false);
  const list = (s as unknown as { shrines: unknown[] }).shrines;
  for (const p of placed) list.push({ ...p, art: { NU: STONE }, sprite: { destroyed: false }, label: label(p.x, p.y - 101) });
  return s;
}

test('a click on the top of the stone or on its name is on the shrine, and takes her to its feet', () => {
  const s = shrines({ x: 500, y: 300, mode: 'NU' });
  // The stone's top, 90 pixels over its feet: more than its reach (30 and her body's 12) away.
  expect(s.at(505, 210)).toEqual({ x: 500, y: 300 });
  expect(s.at(500, 195)).toEqual({ x: 500, y: 300 });
  expect(s.standingAt(500, 300)).toBe(true);
});

test('a click beside it, or on a used one, is not', () => {
  const s = shrines({ x: 500, y: 300, mode: 'NU' }, { x: 900, y: 300, mode: 'ON' });
  expect(s.at(600, 210)).toBeNull();
  expect(s.at(900, 250)).toBeNull();
  expect(s.standingAt(900, 300)).toBe(false);
});
