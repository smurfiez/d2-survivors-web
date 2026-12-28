// Chests on the field as D2's (HOR-4958): each outdoor set's levels.txt level rolls its object groups in each 8×8-tile
// room at ObjPrb + 1 in 100 and picks a group's object by PROB; its chests (OperateFn 4) come at that chance a room,
// kicked open as the other containers are for D2's chests' treasure class.
import { existsSync, readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number) => {
    const e = { kind, x, y, radius: 10, life: 1, maxLife: 1, rank: 'breakable', dead: false, sprite: { visible: true, destroy() {} } } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
}));

const { FIELD_LEVELS, isChest, levelChests, SETS } = await import('../tools/extract-scenery.ts');
const { Scenery } = await import('../src/game/scenery.ts');
type SceneryAssets = import('../src/game/scenery.ts').SceneryAssets;

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

/** objects.txt rows as levelChests reads them. */
const object = (Id: string, Token: string, Name: string, OperateFn: string) => ({ Id, Token, Name, OperateFn });
const OBJECTS = [
  object('5', 'q1', 'chest', '4'),
  object('6', 'q2', 'chest', '4'),
  object('7', 'q6', 'chest', '4'),
  object('8', 'c7', 'hidden stash', '14'),
  object('9', 'ys', 'healthshrine', '2'),
  object('10', 'ys', 'burialchestR', '4'),
];
const group = (Offset: string, members: [string, number][]) => ({
  Offset,
  ...Object.fromEntries(members.flatMap(([id, prob], k) => [[`ID${k}`, id], [`PROB${k}`, String(prob)]])),
});

describe("a level's chests (HOR-4958)", () => {
  test("D2's chests are the objects it opens as a chest and names one", () => {
    expect(isChest(OBJECTS[0])).toBe(true);
    expect(isChest(OBJECTS[3])).toBe(false);
    expect(isChest(OBJECTS[4])).toBe(false);
  });

  test('each at its group roll (ObjPrb + 1 in 100) times its share of the group (PROB in 100), summed over its groups', () => {
    // The Blood Moor's: groups 33 (q1 25, q2 50, q6 25) and 34 (q1 50, a stash 50), each at ObjPrb 17.
    const groups = [group('33', [['5', 25], ['6', 50], ['7', 25]]), group('34', [['5', 50], ['8', 50]])];
    const level = { ObjGrp0: '33', ObjPrb0: '17', ObjGrp1: '34', ObjPrb1: '17', ObjGrp2: '0', ObjPrb2: '0' };
    const chests = Object.fromEntries(levelChests(level, groups, OBJECTS).map((c) => [c.row.Token, c.chance]));
    expect(chests.q1).toBeCloseTo(0.18 * 0.25 + 0.18 * 0.5);
    expect(chests.q2).toBeCloseTo(0.18 * 0.5);
    expect(chests.q6).toBeCloseTo(0.18 * 0.25);
    expect(chests.c7).toBeUndefined();
  });

  test("a D2R install's groups, keyed by *ID rather than 1.14's Offset, lay the same chests (HOR-7941)", () => {
    // Read as Offset alone, a D2R install's levels found no group: its scenery had no chests, wells or critters, and its
    // data hash (dataHash.ts) another than 1.14's, which the server had no simulation for.
    const d2r = ({ Offset, ...rest }: ReturnType<typeof group>) => ({ '*ID': Offset, ...rest });
    const groups = [group('33', [['5', 25], ['6', 50], ['7', 25]]), group('34', [['5', 50], ['8', 50]])];
    const level = { ObjGrp0: '33', ObjPrb0: '17', ObjGrp1: '34', ObjPrb1: '17' };
    expect(levelChests(level, groups.map(d2r), OBJECTS)).toEqual(levelChests(level, groups, OBJECTS));
    expect(levelChests(level, groups.map(d2r), OBJECTS)).toHaveLength(3);
  });

  test('a chest whose Token another object shares is left out: D2 draws it as that one', () => {
    const level = { ObjGrp0: '100', ObjPrb0: '25' };
    expect(levelChests(level, [group('100', [['10', 100]])], OBJECTS)).toEqual([]);
  });

  test('every outdoor set with chests is a set, Act IV none', () => {
    for (const name of Object.keys(FIELD_LEVELS)) expect(SETS[name]).toBeDefined();
    expect(Object.keys(FIELD_LEVELS).filter((name) => SETS[name].act === 4)).toEqual([]);
  });

  // The extraction's, where this checkout has it: the Blood Moor's 36% a room, the Tamoe Highland's 72%.
  const SCENERY = 'public/d2/scenery.json';
  const sets = existsSync(SCENERY) ? (JSON.parse(readFileSync(SCENERY, 'utf8')).sets as Record<string, { chests?: { chance: number }[] }>) : null;
  test.skipIf(!sets?.moor?.chests)('the extraction: D2 1.14d chances a room, rising through Act I', () => {
    const room = (name: string) => sets![name].chests!.reduce((n, c) => n + c.chance, 0);
    expect(room('moor')).toBeCloseTo(0.36);
    expect(room('highland')).toBeCloseTo(0.72);
    expect(room('desert')).toBeCloseTo(0.31);
  });
});

describe('on the field', () => {
  test('a chest now and then in a cell, kicked open as a container is, never at the start', async () => {
    const art = (frames = 1) => ({ frames: Array.from({ length: frames }, () => new Texture()), anchorX: 0.5, anchorY: 1, width: 30, height: 30, fps: frames > 1 ? 10 : 0, glow: null, light: null });
    const chest = { ...art(), opens: { fn: 4, art: art(3) } };
    const set = {
      seed: 11,
      density: 0,
      kinds: [],
      cumulative: [],
      plan: null,
      rooms: [],
      stamps: null,
      // A chest in half the cells.
      chests: { chance: 0.5, cumulative: [1], props: [chest] },
      textures: [],
    };
    const assets = {
      manifest: { gap: 0, acts: {}, sets: { a: { pages: [] } }, shrineTypes: {} },
      sounds: {},
      acts: new Map(),
      sets: new Map([['a', Promise.resolve(set)]]),
      ready: new Map([['a', set]]),
    } as unknown as SceneryAssets;
    const world = {
      act: 0,
      time: 0,
      timers: [],
      element: null,
      source: null,
      enemies: [] as Enemy[],
      corpses: [],
      pickups: [],
      player: { x: 0, y: 0, radius: 10, facingX: 0, facingY: 1 },
      view: { halfW: 640, halfH: 360 },
      layer: new Container(),
    } as unknown as World;
    const s = new Scenery(assets);
    await s.setAct(world, 'a');
    s.update(world, 0.016);
    const props = world.enemies.filter((e) => e.kind === 'container');
    expect(props.length).toBeGreaterThan(5);
    // None lies in the run's opening clearing, and none stands in the way: she walks into one to kick it open.
    expect(props.every((e) => Math.hypot(e.x, e.y) >= 320)).toBe(true);
    expect(s.landmarks()).toEqual([]);
  });
});
