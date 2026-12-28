// HOR-3574 (Discord, the owner's call: orange): a magic charm's name on the floor was D2's magic blue, lost among the
// magic gear a run leaves lying, and players picked charms up only by accident. Its floor name and its automap ring are
// now in the orange D2 names crafted items and runes in, neither of which this game has. Its box keeps D2's blue, and a
// unique charm its gold.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { COLORS, MARK_STYLE } from '../src/game/automap.ts';
import type { Item } from '../src/game/items.ts';
import { layItem } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws on a canvas, which Node hasn't got: each label's name and colour are noted instead.
const labels: { text: string; color: string | undefined }[] = [];
vi.mock('../src/game/worldText.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/game/worldText.ts')>();
  const { RARITY_COLORS } = await import('../src/game/ui.ts');
  return {
    ...real,
    itemLabel: (text: string, rarity: keyof typeof RARITY_COLORS, _base?: string, _missing?: boolean, color = RARITY_COLORS[rarity]) => {
      labels.push({ text, color });
      return new Sprite(Texture.WHITE);
    },
  };
});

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

const item = (name: string, type: string, rarity: string, base: string) => ({ id: name, base, type, rarity, name, level: 30, mods: [] }) as unknown as Item;

describe("a magic charm's floor name and automap mark in D2's orange (HOR-3574)", () => {
  test('a magic charm reads orange on the floor; a unique charm stays gold, other magic gear blue', () => {
    const w = world();
    layItem(w, item('Shimmering Small Charm', 'charm', 'magic', 'Small Charm'), 0, 0);
    layItem(w, item('Annihilus', 'charm', 'unique', 'Small Charm'), 30, 0);
    layItem(w, item('Shimmering Ring', 'ring', 'magic', 'Ring'), 60, 0);
    expect(labels).toEqual([
      { text: 'Shimmering Small Charm', color: 'orange' },
      { text: 'Annihilus', color: 'gold' },
      { text: 'Shimmering Ring', color: 'blue' },
    ]);
  });

  test("its automap mark is orange, a carved tablet apart from a chest's orange chest (HOR-7273)", () => {
    expect(MARK_STYLE.charmItem).toEqual({ color: COLORS.orange, glyph: 'charm' });
    expect(MARK_STYLE.chest.glyph).not.toBe(MARK_STYLE.charmItem.glyph);
  });
});
