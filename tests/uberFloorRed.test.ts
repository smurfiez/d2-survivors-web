// HOR-6490 (the owner, 4 Nov: "make them red"): players read a dropped key as a unique, as keys and organs are uniques by
// rarity and their names lay on the floor in a unique's gold. Now the three keys' and three organs' floor names are red,
// as the Horadric Codex's is, and a unique's stays gold. Their pickup, the loot filter and the save are as before.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { layItem, redOnFloor } from '../src/game/pickups.ts';
import { pandemoniumItem } from '../src/game/pandemonium.ts';
import { codexItem } from '../src/game/questItems.ts';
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
    worldLabel: (text: string, color?: string) => {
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

describe("the uber keys' and organs' floor names are red, as the Codex's (HOR-6490)", () => {
  test('a key and an organ read red on the floor; a unique stays gold', () => {
    labels.length = 0;
    const w = world();
    layItem(w, pandemoniumItem('pk1', 'key0000100000001'), 0, 0);
    layItem(w, pandemoniumItem('bey', 'eye0000100000001'), 30, 0);
    layItem(w, { id: 'u1', base: 'Ring', type: 'ring', rarity: 'unique', name: 'Nagelring', level: 30, mods: [] } as unknown as Item, 60, 0);
    expect(labels).toEqual([
      { text: 'Key of Terror', color: 'red' },
      { text: "Baal's Eye", color: 'red' },
      { text: 'Nagelring', color: 'gold' },
    ]);
  });

  test('every key and organ, and the Codex, and nothing else of theirs', () => {
    for (const code of ['pk1', 'pk2', 'pk3', 'mbr', 'dhn', 'bey'] as const) expect(redOnFloor(pandemoniumItem(code, 'x')), code).toBe(true);
    expect(redOnFloor(codexItem())).toBe(true);
    expect(redOnFloor({ id: 's', base: 'std', type: 'quest', rarity: 'unique', name: 'Standard of Heroes', level: 0, mods: [] } as unknown as Item)).toBe(false);
  });
});
