// D2's preset rooms carry their objects (HOR-4956): a DS1 names each by an index into D2's per-act table, written into
// the extraction by hand (tools/room-objects.ts) for the indexes our rooms use. The field lays them with their room, lit
// and animated, a container among them kicked open as a scattered one is, and a room's lights as one, so the burning
// cottage's fifteen fires don't take a quarter of the lights a screen draws. The Cairn Stones stand on their own room.
import { Container, Sprite, Texture } from 'pixi.js';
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

const { PRESET_TABLE, ROOM_OBJECTS, roomObject } = await import('../tools/room-objects.ts');
const { oneLight, ROOM_LIGHTS, roomLights } = await import('../tools/extract-scenery.ts');
const { OBJECTS: TRISTRAM_OBJECTS } = await import('../tools/extract-tristram.ts');
const { CairnStones, stoneSpots } = await import('../src/game/cainSearch.ts');
const { Scenery } = await import('../src/game/scenery.ts');
type SceneryAssets = import('../src/game/scenery.ts').SceneryAssets;

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

describe("D2's preset table, by hand (HOR-4956)", () => {
  test("an index names objects.txt's row through its act's table; past 150, the row 150 below it", () => {
    // The Fallen camps' Torch1 Tiki, the burning cottage's FireLarge, Act V's houses' FireSmall.
    expect(roomObject(1, 1)).toEqual({ id: 37, mode: 'ON' });
    expect(roomObject(1, 45)).toEqual({ id: 162, mode: 'ON' });
    expect(roomObject(5, 112)).toEqual({ id: 160, mode: 'ON' });
    // The same index is another object in another act: Act III's 0 is the jungle torch.
    expect(roomObject(3, 0)).toEqual({ id: 117, mode: 'ON' });
    expect(roomObject(2, 0)).toBeUndefined();
    // D2's own table names a row past objects.txt's last: it lays nothing there.
    expect(roomObject(1, 38)).toBeNull();
    expect(PRESET_TABLE).toBe(150);
    expect(roomObject(4, 151)).toEqual({ id: 1, mode: 'NU' });
  });

  test("Tristram's fires are the burning cottage's: one table", () => {
    for (const index of [43, 44, 45]) expect(roomObject(1, index)?.id).toBe(TRISTRAM_OBJECTS[index].id);
  });

  test('only the torches and fires D2 lights as it lays them stand lit (ON)', () => {
    const lit = new Set(Object.values(ROOM_OBJECTS).flatMap((act) => Object.values(act).flatMap((o) => (o?.mode === 'ON' ? [o.id] : []))));
    // Torch1 Tiki, the fire brazier, the jungle torch, FireSmall, FireMedium, FireLarge.
    expect([...lit].sort((a, b) => a - b)).toEqual([37, 102, 117, 160, 161, 162]);
  });
});

describe("a room's lights", () => {
  test('each its own up to four; past that, all as one', () => {
    const torch = (x: number) => ({ x, y: 0, radius: 19, color: 0xffecb0 });
    expect(ROOM_LIGHTS).toBe(4);
    expect(roomLights([1, 2, 3, 4].map((i) => torch(i * 100)))).toHaveLength(4);
    expect(roomLights([1, 2, 3, 4, 5].map((i) => torch(i * 100)))).toEqual([oneLight([1, 2, 3, 4, 5].map((i) => torch(i * 100)))]);
  });

  test('none, one as it is, several at their middle reaching over the farthest', () => {
    expect(oneLight([])).toBeUndefined();
    expect(oneLight([{ x: 10, y: 20, radius: 19, color: 0xffecb0 }])).toEqual({ x: 10, y: 20, radius: 19, color: 0xffecb0 });
    // Two fires 160 apart across the floor: the middle, each 80 off (3.5 subtiles), so 17 + 7 in Lit, the larger's colour.
    expect(
      oneLight([
        { x: -80, y: 0, radius: 16, color: 0xff0000 },
        { x: 80, y: 0, radius: 17, color: 0x00ff00 },
      ]),
    ).toEqual({ x: 0, y: 0, radius: 24, color: 0x00ff00 });
  });
});

describe('the Cairn Stones on their own room', () => {
  test("they stand where the room has them; without it, on the ring", () => {
    const layout = [
      { x: 6, y: -99 },
      { x: 134, y: -35 },
      { x: 86, y: 85 },
      { x: -106, y: 85 },
      { x: -122, y: -35 },
      { x: -394, y: 21 },
    ];
    expect(new CairnStones(1000, 500, layout).spots).toEqual(layout.map((s) => ({ x: 1000 + s.x, y: 500 + s.y })));
    expect(new CairnStones(1000, 500).spots).toEqual(stoneSpots(1000, 500));
    expect(new CairnStones(1000, 500, layout.slice(0, 3)).spots).toEqual(stoneSpots(1000, 500));
  });
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A set whose every plot holds one room: a wall, a two-frame fire, a chest D2 opens, and the room's light. */
function field() {
  const art = (frames = 1) => ({ frames: Array.from({ length: frames }, () => new Texture()), anchorX: 0.5, anchorY: 1, width: 40, height: 60, fps: frames > 1 ? 25 : 0, glow: null, light: null });
  const fire = art(2);
  const chest = { ...art(), opens: { fn: 4, art: art(3) } };
  const def = { file: 'Act1/Outdoors/Cott7.ds1', width: 4, height: 4, weight: 1, pages: ['scenery/room.png'], pieces: [], lights: [{ x: 40, y: 20, radius: 30, color: 0xffecb0 }] };
  const room = {
    def,
    pieces: [{ layer: 'wall', x: 0, y: 0, prop: art() }],
    objects: [
      { x: 80, y: 40, prop: fire, kind: { name: 'object', block: 0, flat: false, cluster: null, props: [] } },
      { x: -80, y: 40, prop: chest, kind: { name: 'object', block: 13, flat: false, cluster: null, props: [] } },
    ],
    textures: [],
    loading: null,
    dropped: false,
    used: 0,
  };
  const set = { seed: 7, density: 0, kinds: [], cumulative: [], plan: { chance: 1, seed: 7, rooms: [def] }, rooms: [room], stamps: null, textures: [] };
  const assets = {
    manifest: { gap: 0, acts: {}, sets: { a: { pages: ['scenery/a.png'] } }, shrineTypes: {} },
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
    enemies: [],
    corpses: [],
    pickups: [],
    player: { x: 0, y: 4000, radius: 10, facingX: 0, facingY: 1 },
    view: { halfW: 640, halfH: 360 },
    layer: new Container(),
  } as unknown as World;
  return { scenery: new Scenery(assets), world, fire };
}

describe('the field lays a room with its objects', () => {
  test('drawn and animated, a container kickable, and its lights at half their Lit', async () => {
    const { scenery: s, world, fire } = field();
    await s.setAct(world, 'a');
    s.update(world, 0.016);
    await tick();
    const laid = s.rooms().length;
    expect(laid).toBeGreaterThan(0);
    const fires = () => world.layer.children.filter((c) => c instanceof Sprite && !c.destroyed && fire.frames.includes(c.texture));
    expect(fires().length).toBe(laid);
    // The fire plays its frames (each fire from its own phase): a frame on at 25 a second, each shows the other.
    const before = fires().map((c) => (c as Sprite).texture);
    world.time += 0.04;
    s.update(world, 0.016);
    expect(fires().every((c, i) => (c as Sprite).texture !== before[i])).toBe(true);
    // Each room's chest near her gets a kickable prop, as a scattered container does.
    expect(world.enemies.filter((e) => e.kind === 'container').length).toBeGreaterThan(0);
    // Its lights, as the extraction gave them.
    const lights = s.fieldLights();
    expect(lights.length).toBe(laid);
    expect(lights.every((l) => l.light.radius === 15 && l.light.color === 0xffecb0)).toBe(true);
  });
});
