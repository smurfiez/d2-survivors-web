// HOR-9428: what the LOOT FILTER hides is never picked up, a click on it as well as a walk over it. HIDDEN's look stayed
// on the floor and a click on it took it into the bag (HOR-1641), so a stray click while walking by clicking picked up
// what the player had set the filter to leave (a suggestion on Discord, 14 Dec, much
// voted for). The gold is HIDE AND SELL's (HOR-6683), and HIDDEN's hint names it (another
// suggestion). A save's HIDDEN reads as it did: the
// filter's lines don't change, only what a click on a hidden drop does, and the floor runs alike on the page, on the
// server's replay of the run and on any replay, as the decision is the sim's (pickups.ts updatePickups).
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { decodeArgs, encodeArgs, type ItemIndex } from '../src/game/commands.ts';
import { suitsClass, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { filterKeeps, lineActions, lootAction, OUTCOME_VERBS, readLootFilter, type LootFilter } from '../src/game/lootFilter.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { floorItemAt, layItem, updatePickups } from '../src/game/pickups.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import { commit } from '../src/game/saveActions.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';
import { saveHash, stableJson } from '../online/src/saveHash.ts';

// A floor label draws its text on a canvas, which Node hasn't got (lootFilter.test.ts).
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

const DT = 1 / 60;
const boots = (name = 'magic boots'): Item => ({ id: name, base: 'Heavy Boots', type: 'boots', rarity: 'magic', name, level: 30, mods: [] });

/** A paladin's floor under `filter`, as lootFilter.test.ts has it: what she carries and what Charsi buys. */
function makeWorld(filter: LootFilter) {
  const carried: Item[] = [];
  const sold: Item[] = [];
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  const world = {
    difficulty: 'normal',
    time: 0,
    player: newPlayer('paladin', {} as HeroView),
    pickups: [],
    events: [],
    carry: (item: Item) => carried.push(item) > 0,
    loot: (item: Item) => lootAction(filter, item, suitsClass(item, 'paladin')),
    keeps: (item: Item) => filterKeeps(filter, item, suitsClass(item, 'paladin')),
    sell: (item: Item) => void sold.push(item),
    reaching: null,
    layer: new Container(),
    art: { gems: [], pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
  return { world, carried, sold };
}

/** Walks the hero to (x, y) at her pace, the floor running each frame. */
function walk(world: World, x: number, y: number) {
  const { player } = world;
  for (let i = 0; i < 600; i++) {
    const d = Math.hypot(x - player.x, y - player.y);
    if (d < 0.5) break;
    const step = Math.min(d, BASE_SPEED * DT);
    player.x += ((x - player.x) / d) * step;
    player.y += ((y - player.y) / d) * step;
    world.time += DT;
    updatePickups(world, DT);
    world.pickups = world.pickups.filter((p) => !p.dead);
  }
}

const onFloor = (world: World) => world.pickups.filter((p) => !p.dead && p.item);

describe('HIDDEN is never picked up (HOR-9428)', () => {
  test('a click on a hidden drop leaves it where it lies, never into the bag nor sold, and lets go of it', () => {
    const { world, carried, sold } = makeWorld({ magic: 'hide' });
    const item = boots();
    layItem(world, item, 60, 0);
    // As a press that named it would have it: a logged turn's hit, or a page of an older build.
    world.reaching = onFloor(world)[0];
    walk(world, 60, 0);
    walk(world, 120, 0);
    expect(carried).toEqual([]);
    expect(sold).toEqual([]);
    expect(onFloor(world).map((p) => p.item)).toEqual([item]);
    expect(world.reaching).toBeNull();
  });

  test("a press on a hidden drop's look finds nothing, so it's a walk there; a drawn drop's look still takes the press", () => {
    const { world } = makeWorld({ magic: 'hide', rare: 'sell' });
    layItem(world, boots(), 60, 0);
    layItem(world, { ...boots('rare boots'), rarity: 'rare' }, 200, 0);
    const [hidden, sold] = onFloor(world);
    expect(hidden.loot).toBe('hide');
    for (const touch of [false, true]) expect(floorItemAt(world, hidden.x, hidden.y - 2, touch), `touch ${touch}`).toBeNull();
    expect(floorItemAt(world, sold.x, sold.y - 2, false)).toBe(sold);
  });

  test('HIDE AND SELL still sells what it hides, walked onto or clicked: the line for the gold', () => {
    const { world, carried, sold } = makeWorld({ magic: 'hidesell' });
    const item = boots();
    layItem(world, item, 60, 0);
    world.reaching = onFloor(world)[0];
    walk(world, 60, 0);
    expect(sold).toEqual([item]);
    expect(carried).toEqual([]);
  });

  test("the panel says HIDDEN's items are never picked up, with HIDE AND SELL beside it on the chosen line for the gold (HOR-9429), in Korean and Chinese too", () => {
    expect(OUTCOME_VERBS.hide).toContain('never picked up');
    for (const rule of ['magic', 'rare', 'boots', 'codex'] as const) expect(lineActions(rule)).toEqual(expect.arrayContaining(['hide', 'hidesell']));
    for (const lang of [ko, zh, zhTW] as Record<string, string>[]) expect(lang[OUTCOME_VERBS.hide], OUTCOME_VERBS.hide).toBeTruthy();
  });
});

describe('an old save at HIDDEN: the page, the server and the replay agree (HOR-9428)', () => {
  test('HIDDEN reads as it did, the same filter on each copy, and each floor leaves the clicked drop', async () => {
    localStorage.removeItem('d2-survivors/save/v1');
    const page = loadSave('paladin') as Save;
    // A save from before HOR-9428, its MAGIC ITEMS at HIDDEN: read as it was saved.
    page.lootFilter = readLootFilter(JSON.parse(JSON.stringify({ magic: 'hide', rare: 'sell' })));
    expect(page.lootFilter).toEqual({ magic: 'hide', rare: 'sell' });
    const server = JSON.parse(JSON.stringify(page)) as Save;
    const filter: LootFilter = { magic: 'hide', rare: 'hidesell' };
    expect(commit(page, { kind: 'lootFilter', filter, seed: 1 }).ok).toBe(true);

    const sent = serverRules.readAction(JSON.parse(JSON.stringify({ kind: 'lootFilter', filter })));
    expect(sent).not.toBeNull();
    const applied = serverRules.apply(server as never, sent!, 7, 1_700_000_000_000);
    expect(applied.ok).toBe(true);
    const serverSave = (applied.ok ? applied.save : server) as unknown as Save;
    expect(await saveHash(serverSave)).toBe(await saveHash(page));

    const index: ItemIndex = { refOf: () => null, find: () => null };
    const logged = JSON.parse(JSON.stringify({ game: 'lootFilter', args: encodeArgs([filter], index) }));
    const [replayed] = decodeArgs(logged.args, index) as [LootFilter];
    expect(stableJson(readAction({ kind: 'lootFilter', filter: replayed }))).toBe(stableJson(readAction({ kind: 'lootFilter', filter })));

    // Each copy's floor, the same clicks on the same drops: the hidden one stays, the hidden and sold one is sold.
    const runs = [page.lootFilter!, serverSave.lootFilter!, replayed].map((f) => {
      const { world, carried, sold } = makeWorld(f);
      layItem(world, boots(), 60, 0);
      layItem(world, { ...boots('rare boots'), rarity: 'rare' }, 120, 0);
      for (const p of onFloor(world)) {
        world.reaching = p;
        walk(world, p.x, p.y);
      }
      return { carried: carried.map((i) => i.name), sold: sold.map((i) => i.name), left: onFloor(world).map((p) => p.item!.name) };
    });
    expect(runs[0]).toEqual({ carried: [], sold: ['rare boots'], left: ['magic boots'] });
    expect(runs[1]).toEqual(runs[0]);
    expect(runs[2]).toEqual(runs[0]);
  });
});
