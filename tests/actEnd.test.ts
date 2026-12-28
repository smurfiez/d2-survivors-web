// HOR-489: the act's end is a breather. As the act boss falls the Director sends nothing more, and the field falls in a
// short wave that leaves only its experience gems; the floor holds only his loot. The Director and the kill are played
// here on a stub world: enemies.ts's spawns and pickups.ts's drops are stood in for, so what they're asked is what's
// checked.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

const spawned = vi.hoisted(() => ({ count: 0 }));
const drops = vi.hoisted(() => ({ gems: 0, items: 0, pickups: [] as string[] }));

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number) => {
    spawned.count++;
    const e = monster(kind === 'barrel' || kind === 'urn' ? 'breakable' : 'normal', x, y);
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: () => void drops.items++,
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => void drops.gems++,
  spawnPickup: (_world: unknown, kind: string) => void drops.pickups.push(kind),
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { Director } = await import('../src/game/stage.ts');
const { damageEnemy, fallAtActEnd } = await import('../src/game/combat.ts');
const { WAVE_SECONDS } = await import('../src/game/actPortal.ts');

function monster(rank: Enemy['rank'], x = 0, y = 0, extra: Partial<Enemy> = {}): Enemy {
  return {
    kind: 'fallen1',
    type: { level: 1, immune: [], name: 'Fallen', art: 'skeleton', melee: [], ranged: [] },
    rank,
    name: null,
    mods: [],
    x,
    y,
    radius: 10,
    life: 100,
    maxLife: 100,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
    ...extra,
  } as unknown as Enemy;
}

function world(): World {
  return {
    difficulty: 'normal',
    element: null,
    time: 300,
    act: 0,
    actStart: 0,
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 20, life: 100, maxLife: 100, cls: 'sorceress' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {} },
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true },
  } as unknown as World;
}

/** A frame of the Director's at `dt` seconds. */
function frames(director: InstanceType<typeof Director>, w: World, seconds: number, dt = 1 / 30) {
  for (let t = 0; t < seconds; t += dt) {
    w.time += dt;
    director.update(w, dt);
  }
}

beforeEach(() => {
  spawned.count = 0;
  drops.gems = 0;
  drops.items = 0;
  drops.pickups = [];
});

describe("the Director stops at the act boss's death (HOR-489)", () => {
  test('it fills the field while the act goes on, and sends nothing more once he has fallen', () => {
    const w = world();
    const director = new Director(w);
    director.ready(w);
    frames(director, w, 3);
    expect(spawned.count).toBeGreaterThan(0);
    director.clear(w, { x: 0, y: 0 });
    expect(director.done).toBe(true);
    const before = spawned.count;
    // A minute and more of the portal's wait: no spawns, packs, events or props, whatever the act's clock says.
    frames(director, w, 70);
    expect(spawned.count).toBe(before);
  });

  test('the next act starts the Director again', () => {
    const w = world();
    const director = new Director(w);
    director.ready(w);
    director.clear(w, { x: 0, y: 0 });
    director.nextAct(w);
    expect(director.done).toBe(false);
  });
});

describe('the field falls in a short wave, leaving only its experience (HOR-489)', () => {
  test('every monster left falls within the wave, elites too; the act boss and the props stand', () => {
    const w = world();
    const director = new Director(w);
    director.ready(w);
    w.enemies.length = 0;
    const near = monster('normal', 20, 0);
    const far = monster('normal', 450, 200);
    const champion = monster('champion', 200, 50);
    const unique = monster('boss', -150, 80);
    const boss = monster('actBoss', 0, 0, { dead: true });
    const barrel = monster('breakable', 60, 60);
    w.enemies.push(near, far, champion, unique, boss, barrel);
    director.clear(w, { x: 0, y: 0 });
    // They back off as they wait their turn, and the nearest falls first.
    expect(near.retiring && far.retiring).toBe(true);
    expect(near.fallsAt!).toBeLessThan(far.fallsAt!);
    frames(director, w, WAVE_SECONDS + 0.1);
    for (const e of [near, far, champion, unique]) expect(e.dead).toBe(true);
    expect(barrel.dead).toBe(false);
    expect(w.kills).toBe(4);
  });

  test('each leaves its gem, and no item, gold or chest', () => {
    const w = world();
    // A champion's pack's last (its chest), a super unique (gold, an item) and the horde: all fall bare.
    for (const rank of ['normal', 'champion', 'boss', 'normal'] as const) fallAtActEnd(w, monster(rank));
    expect(drops.gems).toBe(4);
    expect(drops.items).toBe(0);
    expect(drops.pickups).toEqual([]);
  });

  test("a kill in the fight still drops what it always did (the wave's is its own way down)", () => {
    const w = world();
    const unique = monster('boss');
    drawFrom(() => 0);
    damageEnemy(w, unique, 1e6);
    expect(unique.dead).toBe(true);
    expect(drops.pickups).toContain('gold');
  });

  test('what comes after him falls too: a raised or hatched monster never holds the field', () => {
    const w = world();
    const director = new Director(w);
    director.ready(w);
    w.enemies.length = 0;
    director.clear(w, { x: 0, y: 0 });
    frames(director, w, WAVE_SECONDS + 0.1);
    const hatchling = monster('normal', 30, 30);
    w.enemies.push(hatchling);
    frames(director, w, WAVE_SECONDS + 0.1);
    expect(hatchling.dead).toBe(true);
  });
});
