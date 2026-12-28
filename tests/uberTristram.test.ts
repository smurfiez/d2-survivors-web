// Uber Tristram's fight (HOR-6185, src/game/uberTristram.ts; step 5 of HOR-2136's ubers), played by the Director on a
// stub world as diabloClone.test.ts plays it: no field and no waves; the three Prime Evils come where the gibbet stands,
// each his own act's boss's numbers at level 110 at the least, his life times D2's ratio; each raises his minions by
// D2's rules, Mephisto many more when he's alone; their minions give no experience; and only the last one's fall
// clears the tier, none dropping an item of his own.
import { describe, expect, test, vi } from 'vitest';
import type { Enemy, World } from '../src/game/types.ts';

const spawned = vi.hoisted(() => [] as { kind: string; o: Record<string, unknown>; e: Enemy }[]);
vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number, o: { rank?: Enemy['rank']; name?: string } = {}) => {
    const e = monster(kind, kind === 'barrel' || kind === 'urn' ? 'breakable' : (o.rank ?? 'normal'), x, y, o.name ?? null);
    spawned.push({ kind, o, e });
    world.enemies.push(e);
    return e;
  },
  offscreenPoint: (world: World) => ({ x: world.player.x + 500, y: world.player.y }),
}));
const dropped = vi.hoisted(() => ({ items: 0 }));
vi.mock('../src/game/pickups.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/pickups.ts')>()),
  dropItem: () => {
    dropped.items++;
    return { level: 1 };
  },
  dropEssence: () => false,
  // And Charsi's Burning Essence of Terror (HOR-6256), its own roll too.
  dropTerrorEssences: () => 0,
  dropLoot: () => {},
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { Director } = await import('../src/game/stage.ts');
const { damageEnemy } = await import('../src/game/combat.ts');
const { PRIME_MINIONS, PRIMES } = await import('../src/game/acts/pandemonium.ts');
const { primesSlain } = await import('../src/game/uberTristram.ts');
const { seedRandom } = await import('./random.ts');

const LIFE = 1e9;

function monster(kind: string, rank: Enemy['rank'], x: number, y: number, name: string | null): Enemy {
  return {
    kind,
    type: { id: kind, level: 1, immune: [], name: kind, art: 'skeleton', melee: [], ranged: [], minions: [], party: [1, 1] },
    rank,
    name,
    mods: [],
    x,
    y,
    radius: 10,
    life: LIFE,
    maxLife: LIFE,
    resist: 1,
    xp: 10,
    retiring: false,
    born: 0,
    dead: false,
    sprite: { destroy() {}, alpha: 1, position: { set() {} } },
  } as unknown as Enemy;
}

/** Uber Tristram's run at tier `tierNo`, its gibbet at (0, -300), the hero at the map's way in. */
function finale(tierNo = 10): World {
  return {
    difficulty: 'hell',
    element: null,
    time: 0,
    act: 0,
    actStart: 0,
    pastBaal: 2,
    terror: { tier: tierNo, level: 85 + tierNo, act: 0, affixes: [], finale: true },
    finaleAt: { x: 0, y: -300 },
    kills: 0,
    gold: 0,
    player: { x: 0, y: 0, level: 90, life: 2000, maxLife: 2000, cls: 'barbarian' },
    enemies: [],
    corpses: [],
    remains: [],
    hostiles: [],
    pickups: [],
    events: [],
    timers: [],
    view: { halfW: 400, halfH: 300 },
    art: { anims: {}, missiles: {} },
    monsters: { request() {}, collect() {}, anims: () => ({}), has: () => true, settled: true, warm() {}, wants: () => true },
  } as unknown as World;
}

function run(w: World, director: InstanceType<typeof Director>, seconds: number) {
  const until = w.time + seconds;
  while (w.time < until) {
    w.time += 0.1;
    director.update(w, 0.1);
    w.events.length = 0;
  }
}

describe('Uber Tristram', () => {
  test('the three come where the gibbet stands, each his own act boss sized at level 110, his life times D2\'s ratio; no field, no waves', () => {
    seedRandom(7);
    spawned.length = 0;
    const w = finale();
    const director = new Director(w);
    director.ready(w);
    run(w, director, 0.2);
    expect(w.primes).toHaveLength(3);
    for (const [i, def] of PRIMES.entries()) {
      const at = spawned.find((s) => s.kind === def.monster)!;
      expect(at.o).toMatchObject({ rank: 'boss', name: def.name, statsAs: 'actBoss', tierLevel: 110, balanceAct: def.act });
      expect(at.o.sizedAs).toBe(['mephisto', 'diablo', 'baalcrab'][i]);
      expect(at.e.life).toBeCloseTo(LIFE * def.life * (def.act === 2 ? 0.6 : 1));
      expect(at.e.prime).toBe(true);
      expect(Math.hypot(at.e.x - 0, at.e.y + 300)).toBeLessThan(60);
    }
    // Its barrels and urns aside (breakables, as any field's), all that comes is theirs.
    const kinds = new Set(spawned.filter((s) => s.e.rank !== 'breakable').map((s) => s.kind));
    const theirs = new Set([...PRIMES.map((p) => p.monster), ...PRIME_MINIONS.mephisto, ...PRIME_MINIONS.baal, PRIME_MINIONS.hole]);
    expect([...kinds].filter((kind) => !theirs.has(kind))).toEqual([]);
    expect(director.waveState).toBeNull();
  });

  test('together by her, Mephisto raises minions till 15 others stand near; alone, till 30', () => {
    seedRandom(7);
    spawned.length = 0;
    const w = finale();
    w.player.x = 0;
    w.player.y = -300;
    const director = new Director(w);
    director.ready(w);
    run(w, director, 30);
    const others = (kinds: readonly string[]) => w.enemies.filter((e) => !e.dead && kinds.includes(e.kind)).length;
    const mephisto = others(PRIME_MINIONS.mephisto);
    expect(mephisto).toBeGreaterThanOrEqual(15);
    expect(mephisto).toBeLessThan(18);
    // Their minions give no experience.
    expect(w.enemies.filter((e) => e.uberMinion).every((e) => e.xp === 0)).toBe(true);
    // Diablo's and Baal's away from her: Mephisto alone by her swarms.
    const [, diablo, baal] = w.primes!;
    for (const e of [diablo, baal]) e.x = e.y = 5000;
    run(w, director, 30);
    expect(others(PRIME_MINIONS.mephisto)).toBeGreaterThanOrEqual(25);
  });

  test("only the last one's fall clears it; none drops an item of his own", () => {
    seedRandom(7);
    const w = finale();
    const director = new Director(w);
    director.ready(w);
    run(w, director, 0.2);
    dropped.items = 0;
    const slain: string[] = [];
    for (const prime of w.primes!) {
      prime.life = 1;
      damageEnemy(w, prime, Infinity);
      slain.push(...w.events.filter((e) => e.type === 'primeSlain').map(() => prime.name!));
      w.events.length = 0;
      expect(primesSlain(w)).toBe(slain.length === 3);
    }
    expect(slain).toEqual(['Mephisto', 'Diablo', 'Baal']);
    expect(dropped.items).toBe(0);
  });
});
