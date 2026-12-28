// HOR-3832: the life globe fills in D2's poisoned green while a monster's poison is on the hero, and red again the
// moment it ends: the HUD reads playerPoisoned, and D2's green frame comes from the extraction.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newPlayerAfflictions, playerPoisoned, updatePlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { World } from '../src/game/types.ts';

const world = () => ({ afflictions: newPlayerAfflictions(), player: { x: 0, y: 0 }, missiles: [] }) as unknown as World;

test('poisoned turns the globe green; worn off, it is red again', () => {
  const w = world();
  expect(playerPoisoned(w)).toBe(false);
  w.afflictions.poison = { dps: 10, left: 2 };
  expect(playerPoisoned(w)).toBe(true);
  updatePlayerAfflictions(w, 1);
  expect(playerPoisoned(w)).toBe(true);
  updatePlayerAfflictions(w, 1.5);
  expect(playerPoisoned(w)).toBe(false);
});

test('the run hands the HUD its poison, and both HUDs draw it', () => {
  expect(readFileSync('src/game/Game.ts', 'utf8')).toMatch(/poisoned: playerPoisoned\(this\.world\)/);
  for (const file of ['src/game/d2hud.ts', 'src/game/hud.ts']) {
    expect(readFileSync(file, 'utf8')).toMatch(/lifeFill\.classList\.toggle\('poisoned', !!s\.poisoned\)/);
  }
  const css = readFileSync('src/style.css', 'utf8');
  expect(css).toMatch(/#d2-life \.fill\.poisoned \{\s*background-image: var\(--d2-life-poison\);/);
  expect(css).toMatch(/#life-fill\.poisoned \{/);
  // hlthmana.dc6's third frame, as D2 1.14d fills the globe while its hero is poisoned.
  expect(readFileSync('tools/extract-ui.ts', 'utf8')).toMatch(/lifePoison: globes\.frames\[0\]\[2\]/);
});

// HOR-7960: the green globe's image was fetched the first time she was poisoned, and the globe drew nothing until it
// came: her life flashed empty as Andariel's poison landed. The HUD loads it with the panel's other images now.
test("the poisoned globe's image is loaded with the panel, not on its first showing", async () => {
  const { warmImages } = await import('../src/game/d2hud.ts');
  const made: { src: string; decoded: boolean }[] = [];
  const images = warmImages(['https://example.test/d2/ui/life-poison.png'], () => {
    const image = { src: '', decoded: false, decode: () => ((image.decoded = true), Promise.resolve()) };
    made.push(image);
    return image as unknown as HTMLImageElement;
  });
  expect(images).toHaveLength(1);
  expect(made).toEqual([{ src: 'https://example.test/d2/ui/life-poison.png', decoded: true, decode: expect.any(Function) }]);
  // setImages warms the green globe it sets the CSS variable from.
  expect(readFileSync('src/game/d2hud.ts', 'utf8')).toMatch(/this\.warm = warmImages\(\[href\(images\['life-poison'\]\)\]\)/);
});
