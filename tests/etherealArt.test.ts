// HOR-5972 (a player: asked for ethereal items to be marked as they drop): an ethereal item looked like any other on
// the floor and in the grids; only its box said "Ethereal (Cannot be Repaired)". D2 1.14 draws an ethereal item's art
// see-through wherever it lies (the floor, the inventory, the stash, the paper doll, the cursor), and its name keeps its
// rarity's colour with no tag. So the floor sprite and the grid's icon are drawn at ETHEREAL_ALPHA, and the rest whole.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { ETHEREAL_ALPHA, itemAlpha } from '../src/game/itemArt.ts';
import type { Item } from '../src/game/items.ts';
import { layItem } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: () => new Sprite(Texture.WHITE),
}));

function world() {
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  return {
    difficulty: 'normal',
    time: 0,
    player: newPlayer('paladin', {} as HeroView),
    pickups: [],
    events: [],
    layer: new Container(),
    art: { gems: [], pickups: { item: placeholder() }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

const item = (name: string, rarity: string, base: string, ethereal?: boolean) =>
  ({ id: name, base, type: 'weapon', rarity, name, level: 30, mods: [], ...(ethereal && { ethereal }) }) as unknown as Item;

const runeword = item('Insight', 'runeword', 'Thresher', true);
const unique = item('Ghostflame', 'unique', 'Legend Spike');
const plain = [item('Insight', 'runeword', 'Thresher'), item('Lightsabre', 'unique', 'Phase Blade'), item('Jagged Thresher', 'magic', 'Thresher')];

describe("an ethereal item's art is drawn see-through, as D2's (HOR-5972)", () => {
  test('see-through, not hidden', () => {
    expect(ETHEREAL_ALPHA).toBeGreaterThan(0.3);
    expect(ETHEREAL_ALPHA).toBeLessThan(0.8);
  });

  test('an ethereal runeword and an ethereal unique lie on the floor see-through', () => {
    const w = world();
    layItem(w, runeword, 0, 0);
    layItem(w, unique, 40, 0);
    expect(w.pickups.map((p) => p.sprite.alpha)).toEqual([ETHEREAL_ALPHA, ETHEREAL_ALPHA]);
  });

  test('the rest lie on the floor whole', () => {
    const w = world();
    plain.forEach((it, i) => layItem(w, it, i * 40, 0));
    expect(w.pickups.map((p) => p.sprite.alpha)).toEqual([1, 1, 1]);
  });

  test("the grids' icon (inventory, stash, paper doll, cursor) takes the same alpha", () => {
    expect([runeword, unique].map(itemAlpha)).toEqual([ETHEREAL_ALPHA, ETHEREAL_ALPHA]);
    expect(plain.map(itemAlpha)).toEqual([1, 1, 1]);
  });

  // Node has no DOM to draw a tile in: the grids' wiring is read from the source. character.ts's itemTile (the
  // inventory, the stash, the paper doll, a kept card on the Uniques tab) and holdItem (the hand) each set --item-alpha
  // from itemAlpha, and style.css draws each of their pictures at it.
  const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
  const body = (code: string, fn: string) => code.slice(code.indexOf(`function ${fn}(`), code.indexOf('\n}\n', code.indexOf(`function ${fn}(`)));

  test("a grid's tile and the hand carry the item's alpha", () => {
    const character = source('../src/game/character.ts');
    for (const fn of ['itemTile', 'holdItem']) expect(body(character, fn)).toMatch(/setProperty\('--item-alpha', `\$\{itemAlpha\(/);
    // A kept item's card on the Uniques tab is made by itemTile, its picture put in .uq-art by cardParts.
    expect(body(character, 'keptCard')).toContain('itemTile(');
    expect(body(character, 'fitArt')).toContain("createElement('img')");
  });

  test("style.css draws a tile's, the hand's and a kept card's picture at that alpha", () => {
    const css = source('../src/style.css');
    const rule = css.match(/([^{}]*)\{\s*opacity: var\(--item-alpha, 1\);\s*\}/);
    expect(rule).not.toBeNull();
    const selectors = rule![1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim());
    expect(selectors).toEqual(expect.arrayContaining(['.item > img', '.hand > img', '.item .uq-art > img']));
  });
});
