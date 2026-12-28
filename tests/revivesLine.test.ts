// HOR-2164: the HUD shows how many of Charsi's Resurrects the run has left, a row under the kills, only for a hero
// Resurrect gives any: none for a save with no ranks, nor in Hardcore, where Charsi sells none (HOR-3537).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { revivesLine, type Save } from '../src/game/meta.ts';

const save = (resurrect: number, mode?: 'hc') => ({ ranks: { resurrect }, ...(mode && { mode }) }) as unknown as Save;

test("a hero with Resurrect ranks sees what's left, down to 0", () => {
  expect(revivesLine(save(2), 2)).toBe('Resurrects left: 2');
  expect(revivesLine(save(2), 1)).toBe('Resurrects left: 1');
  expect(revivesLine(save(2), 0)).toBe('Resurrects left: 0');
});

test('no ranks, or Hardcore, shows no row', () => {
  expect(revivesLine(save(0), 0)).toBe('');
  expect(revivesLine(save(3, 'hc'), 0)).toBe('');
});

test('the run hands it to the HUD, out of the camp, and both HUDs print it under the kills', () => {
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/revives: this\.camp \|\| this\.world\.training \? '' : revivesLine\(this\.save, player\.revives\)/);
  const html = readFileSync('play/index.html', 'utf8');
  expect(html.indexOf('id="revives"')).toBeGreaterThan(html.indexOf('id="kills"'));
  expect(readFileSync('src/game/d2hud.ts', 'utf8')).toMatch(/row\(this\.revives, revives, 'white'\)/);
  expect(readFileSync('src/game/hud.ts', 'utf8')).toMatch(/setText\(this\.revives, s\.revives \?\? ''\)/);
});
